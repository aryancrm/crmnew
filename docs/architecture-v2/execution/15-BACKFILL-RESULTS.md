# Phase 2 · Identity backfill · Implementation report and results

> **Status: REHEARSAL-COMPLETE (2 Dec 2026).** PostgreSQL 17.12 rehearsal B1–B9 passed on the staging copy (§3.3); results pushed to `origin/hr` `34e5ba08`. Not applied to production; no account activated; every company `legacy`. Next: Phase 3 plan, `../16-PHASE3-PLAN.md` (awaiting approval).

Date: 2 Dec 2026. Branch `hr`, after merging `origin/main` (`aeb6a0b7`); see §6 for the commit. **Nothing was run against production or shared staging. Nothing was deployed. Branch `hr` was pushed (no merge into `main`, no PR) after the full suite passed.**

## 1. What was built

| Part | Files | Responsibility |
|---|---|---|
| Stable ids | `apps/api/src/iam/ids.ts` | UUIDs derived from (kind, Org ID, person ID): deterministic and resumable across databases |
| Legacy rules and snapshot | `src/iam/legacy.ts` | Reads a company read-only. The router and in-company rules reuse the live code (`seatLoginOf`, `inForce`) and were proven equal to the live `registry.byLoginEmail` by a test |
| Two-step check | `src/iam/mfa.ts` | Opens the sealed key (never prints it), checks the person binding and the recovery-code form; binding-aware verifiers for the tests |
| Planner | `src/iam/plan.ts` | Pure: snapshot to plan, digest, conflicts, activation blocks |
| Guards | `src/iam/guard.ts` | Schema and ledger readiness, legacy `auth_source`, the three-way write authorisation, read-only transactions |
| Writers | `src/iam/store.ts` | Idempotent inserts with provenance; company links |
| Job | `src/iam/backfill.ts` | `dryRun`, `apply` (batches, source-change detection, resume) |
| Central resolver and parity | `src/iam/resolve.ts` | The central answer to "who does this string reach"; parity against legacy. Not used by sign-in. |
| Reconciliation | `src/iam/reconcile.ts` | R1–R7: report, or complete decided links (authorised) |
| Rollback | `src/iam/rollback.ts` | One run of one company, by provenance, guarded |
| Command | `apps/api/scripts/iam-backfill.ts`, `package.json` script `iam-backfill` | `plan`, `parity`, `apply`, `reconcile`, `rollback` |
| Test support | `src/iam/testing.ts` | Schemas from the **approved execution SQL** (BEGIN-DDL/END-DDL bodies, ledger, real sha256); worlds cloned from one migrated template |
| Tests | `src/iam/backfill.test.ts`, `recovery.test.ts`, `rollback.test.ts`, `legacy-auth.test.ts` | §3 |
| Support SQL | `execution/10-BACKFILL-CONTROL.sql`, `11-BACKFILL-TENANT.sql` | Durable evidence, provenance, environment allow-list, activation guard, one-running-apply index |
| Validation SQL | `execution/12-BACKFILL-VALIDATION.sql`, `13-BACKFILL-ROLLBACK-VALIDATION.sql` | Phase 2 checks; Phase 1's `06` is unchanged |
| Guide | `execution/14-BACKFILL-GUIDE.md` | PostgreSQL 17.12 rehearsal commands for `v2iam-rehearsal` |

**Not changed:** sign-in (`app.ts`, `auth/*`, `companies/router.ts`), sessions, the web app, migrations (no startup migration was added), Phase 1 SQL 01–08 (same checksums), legacy columns, experimental `iam` schemas, `auth_source`.

## 2. Decisions (approved revisions 1–6, and how each is met)

1. **Merge.** The tree was checked: no migration number clashes (`main` added 0189–0190). `origin/main` was merged into `hr` (`7cd02159`). The only conflict was the PLAN change log, and both sides were kept.
2. **Schema source of truth.** The job never makes a schema; it refuses unless the ledger shows 03, 04, 10 and 11 applied. Tests build the schemas by executing the approved files' own DDL bodies. No startup migration exists for them.
3. **Rollback.** Explicit provenance per row (`v2_migration.iam_provenance`, `iam_link_provenance`).
   - **Refused** if any account is not `staged`, or has a session, a sign-in ticket or a link request.
   - **Shared rows kept:** accounts, identities, email aliases and factors that another company's membership uses.
   - **Durable evidence:** run records, provenance (marked removed), reconcile records and cleared blocks, in `v2_migration`. They can't be deleted or truncated (triggers) and survive `07`/`08`.
   - **Sanitised:** no hash, key or code is exported; the reports hold IDs, counts and digests.
4. **Audit.** `iam.migration_run` carries the operational run (apply or reconcile, with counts). Its durable twin is `v2_migration.iam_run` (environment, plan digest, code version, operator, counts, sanitised error). Reconciliation writes `v2_migration.iam_reconcile_record`.
5. **Cross-company email.** The owner is whoever the **live router** reaches. `legacy.ts legacyCompany` reproduces `router.ts` and `registry.byLoginEmail`: an active person's email, the domain's own company first, then the registry's order; else the domain's company; else the remembered or home company. A test runs the real `openCompanies(...).byLoginEmail` against it for every email. The other people with that email get their own accounts and no alias, and are **blocked from activation**. Legacy sign-in is untouched.
6. **Two-step.** A factor moves only after unseal, the person prefix and the recovery-code form are all verified. The binding is `legacy:<Org>:<person>`. A test sets up two-step with the real `startSetup`/`confirmSetup`, migrates it, and verifies a TOTP code and an unused recovery code against the central row. Unconfirmed setups go to `pendingTwoStepSetups`, not migrated. A key sealed for someone else gives `mfa_unreadable` plus a block.

Additional requirements:

| Requirement | Met by |
|---|---|
| **Dry run strictly read-only** | `SET TRANSACTION READ ONLY` throughout. Whole-database fingerprints are equal before and after (test). |
| **Allow-listed disposable environment** | Label allow-list + `IAM_BACKFILL_AUTHORIZED` + the `v2_migration.environment` row (disposable, allowed; inserted by hand only) + `--confirm-database` equal to the real name; never under `NODE_ENV=production`. |
| **Concurrency, deterministic idempotency** | Unique running apply per company; advisory transaction locks; stable ids; insert-or-nothing with verification. |
| **Source changes between plan and apply** | Plan digest required. Under `FOR SHARE` per batch, person digests are compared again and changed people are skipped and blocked. |
| **Resumable cross-database writes** | Central first, then company. `--resume`. `reconcile --apply` completes decided links only. |
| **Activation blocked by unresolved conflicts** | `iam.account_activation_guard` (from `10`) refuses `status = 'active'` while a block is open. |
| **Staged and legacy kept** | The job writes `staged` only and never touches `company_auth_state`. Validation `12` checks both. |

## 3. Test results

### 3.1 Automated tests (vitest, PGlite: two companies + control, schemas from the execution SQL)

| File | Tests | Result |
|---|---|---|
| `src/iam/backfill.test.ts` | 14 | **14 passed** |
| `src/iam/recovery.test.ts` | 6 | **6 passed** |
| `src/iam/rollback.test.ts` | 6 | **6 passed** |
| `src/iam/legacy-auth.test.ts` | 1 | **1 passed** |

The 27 tests cover:

- **Dry run:** read-only; stable digest; refuses without the schemas.
- **Authorisation:** 6 refusal paths, including production.
- **Legacy only:** refuses a company not on legacy sign-in.
- **Apply:** IDs, hashes and restrictions copied; staged; `legacy`; no sessions; company data, grants, experimental `iam` and control panel unchanged.
- **fin1:** coexistence and the block.
- **Activation:** refused for a blocked account.
- **Idempotency** and **concurrency**.
- **Isolation** between companies; **no cross-company merge**.
- **Parity:** every string × every remembered company, plus named cases.
- **Live router equivalence.**
- **Two-step:** carried over, verified, pending and unreadable cases.
- **Source changes:** before apply and during apply.
- **Crash recovery:** by resume and by reconcile; refusal while a run is marked running.
- **Rollback:** dry run; exact removal; evidence kept and protected; re-apply with the same IDs; refusals; shared accounts kept; the other company untouched.
- **Activation blocks never affect existing sign-in** (`legacy-auth.test.ts`). Through the real `POST /api/auth/login` (`createApp`), these login strings get identical answers before and after the backfill (200, 401, 200, 200, 200, 200, 401) while their people are blocked in the new IAM:
  - the fin1 seat (person 5, 200);
  - the fin1 email's owner 116 (401, as today);
  - an email also used in GPI (34);
  - a seat-shadowed email (36);
  - both holders of one seat (13, 14);
  - an inactive person (26, 401).

  Every account stays staged, there are 0 central sessions, and every company is still on `legacy`.

**Full API suite and typecheck:** see §6.

### 3.2 Rehearsal on a disposable local PostgreSQL (19.0) cluster

Databases built from the 190 real migrations (203 tables, 492 FKs), with synthetic data shaped like staging: 2MG 127 people (123 active, 4 inactive, 13 without email), GPI 3. The run used real `psql` for the SQL and the real job over the real Postgres driver. **51/51 passed** (`C:\tmp\v2pg\phase2-rehearsal.sh`):

- **Schema scripts:** 03, 04, 10, 11 applied. 10 refused on a company database, and safe to re-run.
- **Phase 1 validation:** `06` (unchanged) still passes after 10 and 11.
- **Dry runs:** read-only, with digests.
- **Authorisation:** four refusals (no variable, no marker, wrong database, other digest).
- **Apply:** 2MG 127 accounts, 127 memberships, 126 aliases (114 email + 12 seat), 127 links, 5 blocked. GPI 3 accounts, 2 aliases, 3 links.
- **Validation:** `12` PASS on all four sides; `diff` of central memberships against company links is empty.
- **Parity:** **1,182** string × remembered-company cases, **0 differences**.
- **Idempotency:** a second apply creates 0 rows. Reconcile finds nothing.
- **Activation:** refused for the fin1 email owner. All accounts still staged.
- **Rollback:** 2MG, with `13` PASS on both sides; GPI still valid; then GPI rolled back. Evidence can't be deleted.
- **Phase 1 rollback** (08, 08, 07) possible afterwards. Durable evidence survived (5 runs).
- **Full re-apply:** same digest, apply, parity and `12` all pass again.
- **Log check:** no email, hash or seal text appears in any job output.

### 3.3 Rehearsal on PostgreSQL 17.12 with the staging copy (2 Dec 2026): passed

**Setup.**

- **Where:** server `bishnoi-one-server`, container `v2iam-rehearsal`: PostgreSQL 17.12 Alpine (musl), x86_64, `NetworkMode=none`, no published ports, loopback only.
- **Data:** a clone of the staging databases `bishnoi_control`, `bishnoi_staging` (2MG) and `co_749607` (GPI).
- **Phase 1 already there:** ledger 03 apply → rollback → apply, with all Phase 1 validation passed (B0).
- **Source:** `origin/hr` `6ef177e4`, exported with `git archive` without switching any branch. Archive SHA-256 `8b54908f…41b839c69`.
- **SQL:** all 12 files matched the manifests on the workstation and again on the server.
- **How the job ran:** **inside** the container (Node v24.23.0 musl, copied in by `docker cp`), over its loopback. Nothing ever contacted shared staging or production, and the credential lived only in a mode-600 file inside the container, removed at the end (B9). The container is kept.

| Step | Result |
|---|---|
| B3 support schema | `10` applied on control; `11` on both companies. Phase 1 `06` (unchanged) still **PASS ×3**. |
| B5 dry run | 2MG: 127 people (123 active, 4 suspended), 114 email aliases, 136 seat aliases, 0 two-step factors, conflicts `no_email` 13 and `alias_email_seat_shadow` 1, **blocked: 116 only**. GPI: 3 people, 3 email aliases, 1 seat alias, no conflicts. Digests `14c1dd02…f3bfa605b` and `baf5b176…9fcc17b7`. **0 rows written.** |
| B6 apply | 2MG: 127 accounts, 127 memberships, 250 aliases, 127 links, 1 open block, 0 source changes. GPI: 3 / 3 / 4 / 3. |
| B7 validation | `12` **PASS ×4**. Memberships and links identical (127, 3). **Parity 2,649 / 2,649, 0 differences.** A second apply created 0 rows. Reconcile found nothing (both companies). Seat `fin1` still signs in person 5. 0 non-staged accounts, 0 sessions, 0 non-legacy companies. Activating 116's staged account was **refused** by the guard. |
| B8 rollback | 2MG run removed exactly 127 identities, 127 accounts, 127 memberships, 250 aliases and 14 conflicts, with 1 block cleared and 0 shared rows kept. `13` **PASS ×2**; GPI still `12` PASS. GPI run removed 3 / 3 / 4. Deleting evidence refused. |
| B8 Phase 1 rollback | `08`, `08`, `07` clean. Durable evidence kept: apply/rolled_back ×2, apply/done (the second, empty apply), rollback/done ×2. |
| B8 re-application | `03`, `10`, `04` ×2 applied. **Plan digests identical** to before. Apply: 127/127/1 and 3/3/0. `12` **PASS ×4**. Parity 2,649 / 2,649. |
| B9 | Credential files removed; still `network=none published={}`, running. |

**State left in the rehearsal clone:** Phase 1 and 2 applied, the backfill applied (staged accounts only), every company still `legacy`.

**Discrepancies found during the rehearsal (resolved, and the guide corrected):**

1. The guide built the runtime from `node:24-bookworm` (glibc), but the container is **Alpine (musl)**. Built from `node:24-alpine` instead; the container already had `libstdc++` and `libgcc_s`.
2. `docker cp` stopped half-way: files written by root inside the build container weren't readable by the operator. Fixed with a `chown` in a throwaway container, a fresh copy, and a check that file counts match on both sides (20,607 = 20,607). The guide now includes both steps.
3. Operational: the SSH alias logs in as `root` while the operator's terminal is `bishnoi`; the files went through `/tmp`. They are source code only, with no secrets.

## 4. Discrepancies found in the earlier documents (documented first, then corrected)

| Document | Said | Approved execution schema / revisions say | Now |
|---|---|---|---|
| `09-TEST-PLAN` T-BF-2 | Person 116 is **skipped** with a conflict | 116 gets an account and a membership; their email alias **coexists** with seat `fin1` (seat wins, as today); 116 is blocked from activation | Test expectations updated (`backfill.test.ts`) |
| `09` T-BF-4 | Inactive: account **active**, membership **ended** | Account `staged`; membership `suspended` | Updated |
| `09` T-BF-3 | Same email in two DBs, "in both orders" | Owner = the live router's choice (not processing order) | Updated, plus a live-router equivalence test |
| `09` T-MIG-1/T-MIG-4 | 0003/0191 as app migrations at start | Schemas by psql from `execution/`; no startup migration | Tests load the execution SQL |
| `06-MIGRATION-PLAN` step 2 | Skip people with blocking conflicts; script flags `--dry-run`/`--apply` | Write them staged, block activation; commands `plan`/`apply` with digest and authorisation | Corrected |
| `07-ROLLBACK-PLAN` step 2 | "Ended, not deleted" | `07`/`08` refuse while rows exist, and `account_event` is append-only, so ending would make schema rollback impossible. Provenance deletion of never-activated staged copies, with durable evidence (revision 3) | Corrected |
| `01-CENTRAL-IAM-SCHEMA` §3.8 | An `account_event migration.backfilled` per person | Not written (append-only events would block rollback); the run is in `migration_run` + `v2_migration.iam_run` (revision 4) | Corrected |
| `03-IDENTITY-MAPPING` §5 | R1–R8, R8 revokes sessions | No central sessions exist in phase 2; R1–R7 implemented, R7 = account vs person drift | Corrected |
| `execution/05` dry-run SQL | Cross-company owner not decided; two-step pending not shown | Done by the job (`plan`) | `05` unchanged (Phase 1 file); the job's `plan` supersedes it for these two points |

## 5. Unresolved conflicts (need a person's decision before any activation)

| Conflict | Who (synthetic rehearsal data) | Effect today | Effect in phase 2 |
|---|---|---|---|
| `alias_email_seat_shadow`: fin1 | 2MG person 116 (email) vs seat `fin1` held by person 5 | `fin1@2mginc.com` signs in person 5 | Same; 116 blocked from activation |
| `alias_email_seat_shadow`: other shadows | 2MG: seat `hos9` with an inactive holder → email owner signs in; seat `p30` held by 31 | As today | Same; owners blocked |
| `email_in_several_companies` | Same email in 2MG and GPI | The router sends it to 2MG | Alias with 2MG's person; both blocked |
| `mfa_unreadable` | A factor that doesn't open with `SECRETS_KEY` or isn't the person's | Unchanged | Not migrated; blocked |
| `seat_multiple_holders` | Overlapping holders | The earliest signs in | Same; holders blocked |
| `no_email`, `password_pending`, `person_inactive_with_sessions` | Informational | — | Not blocking |

**On the staging copy (17.12 rehearsal, B5):** the only blocking conflict is **fin1**: person 116's email `fin1@2mginc.com` and seat `fin1`, held by person 5. Today the string signs in person 5, and so would the plan. 116 is blocked from activation: **recorded, not decided**. There are 13 people with no email (information only: they sign in by seat ID as today). There is no cross-company email, no seat with two holders, no unreadable or pending two-step. **A person must decide on fin1 before any activation.**

## 6. Commit, full suite, typecheck, review

| Check | Result |
|---|---|
| Typecheck (`tsc --noEmit`, whole API) on `hr` after the merge | **Clean** |
| Full API suite (vitest, PGlite, one worker), `hr` at the phase 2 commit | **198 files, 1,196 tests: 1,196 passed, 0 failed, 0 skipped** (2,205 s). Plus `legacy-auth.test.ts`, added after it: 1 passed. |
| Phase 2 tests | 27 passed |
| Rehearsal (disposable local PostgreSQL 19) | 51/51 |
| PostgreSQL 17.12, staging copy | **Passed**, B1–B9 (§3.3) |

**Review of commit `531ac07b`** (and its follow-up):

| Area | Finding |
|---|---|
| Unintended changes | **None.** 62 files: `apps/api/src/iam/*` (new), `apps/api/scripts/iam-backfill.ts` (new), one script line in `apps/api/package.json`, one change-log line in `docs/PLAN.md`, `docs/architecture-v2/**` and `docs/database-audit/**` (documents). No change to `apps/web`, `apps/api/src/auth`, `app.ts`, `companies/*`, `db/*` or any migration. |
| Migration conflicts | **None.** No file added to `apps/api/migrations` or `migrations-control` (the last is still `0190`). The new SQL lives in `docs/architecture-v2/execution/` and is run by hand with its own ledger. |
| Live code reading the new schemas | **None** outside `src/iam` (searched for `iam.`, `authz.` and `v2_migration`). Sign-in, sessions and the router are untouched. |
| SQL safety | All values are bound parameters through drizzle `sql`. `sql.raw` appears only in `testing.ts` (tests), on catalogue names. |
| Secrets and personal data | None. Test hashes are made-up scrypt-shaped strings; emails are synthetic test addresses. Job output prints only Postgres error messages (never their DETAIL, which can contain key values), IDs, counts and digests. |
| Privilege | The job writes only with the three-way authorisation; dry runs are read-only transactions; `NODE_ENV=production` is refused. |
| Known limits | `src/iam/testing.ts` lives in `src/` but is imported only by tests. Reconciliation runs on command, not on a timer (cut-over work). |
