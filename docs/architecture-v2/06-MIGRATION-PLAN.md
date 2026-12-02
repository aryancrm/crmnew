# 06 · Migration plan

Status: **Proposed**. Nothing in this plan has been executed. Every database change needs Aryan's word and a fresh
backup first (CLAUDE.md, PLAN). Each step names:

- its precondition;
- what it does;
- its **acceptance criteria**, which must all pass before the next step;
- its way back (detail in 07).

## 0. Invariants (every step)

| # | Invariant | Proof |
|---|---|---|
| I1 | Every `person.id`, `employee.person_id`, `employee.employee_code` and business FK unchanged | 11 §P5.3 fingerprints are equal before and after |
| I2 | Every password works unchanged: the hash is copied byte for byte | Central vs local hash equality, compared inside each database as digests, never exported (09 T-PAR-2) |
| I3 | Every login string that works today reaches the same person, until a recorded conflict decision says otherwise | Shadow resolver: zero unexplained mismatches (step 4) |
| I4 | Each person's effective role per request is unchanged | `authz` live grants = `{person.role}` for every active person (09 T-PAR-3) |
| I5 | No cross-company access exists that did not exist before | No membership with `source <> 'legacy_backfill'` without an applied link request (T-SEC-4) |
| I6 | Company isolation | No step reads one company DB and writes another; central holds only IDs |
| I7 | Reversible until step 7 | 07 |

## 1. Overview

```mermaid
flowchart TD
  S0[0 · Preflight and decisions] --> S1[1 · Schema: PART A on control, PART B on companies]
  S1 --> S2[2 · Backfill: dry run → conflicts → decisions → apply]
  S2 --> S3[3 · Forward sync: legacy writes mirrored to central]
  S3 --> S4[4 · Shadow sign-in per company]
  S4 --> S5[5 · Cut-over per company: auth_source = central]
  S5 --> S6[6 · Seat grants + session role; multi-company switching on]
  S6 --> S7[7 · Contract: legacy credential columns retired]
```

## Step 0 · Preflight and decisions (read-only)

- **0.1** Run `11-PREFLIGHT-VALIDATION.sql` on staging (`bishnoi_control`, `bishnoi_staging`, `co_749607`), then on
  production, read-only, outside office hours. Archive the outputs (no secrets in them).
- **0.2** Confirm staging isolation (audit 12 E7): its own `SECRETS_KEY`, bucket, `CHANNEL_JOBS=off`, and sessions and
  channel tokens neutralised. **No staging sign-in test may run before this.**
- **0.3** The staging `iam` schema in company DBs: record its shape (P2). The default is to **leave it untouched**. This
  design uses `authz` locally and `iam` only in `bishnoi_control`. If P1.3 shows an `iam` schema in staging
  `bishnoi_control`, PART A's guard will stop. The owner then decides between:
  - (a) renaming it with a separately approved `alter schema iam rename to iam_staging_<date>`, after archiving P1.3;
  - (b) restoring `bishnoi_control` from the production backup.

  Nothing is dropped.
- **0.4** Decisions needed (audit 12): A3 (who keeps each colliding string), A5 (login IDs kept: recommended yes), A6/A7
  (role switching, conflicts; needed by step 6 only), B2 (Admin resets of Admins/CEO), C8 (GPI model; informational).

**Acceptance criteria:**

- P0 has `version_num ≥ 130000` and `gen_random_uuid` present;
- P1.1 `home_rows = 1`;
- P3.1 `unknown_hash_scheme = 0`;
- P3.8 shows no unknown roles;
- P3.6 has no multi-holder seats, or each is listed for decision;
- decisions A3 and A5 are recorded in PLAN.

## Step 1 · Schema (no behaviour change)

- PART A → `apps/api/migrations-control/0003_iam_central.sql`.
- PART B → `apps/api/migrations/0191_authz_company.sql`.
- PART C is **not** a migration. It becomes a named data step (`db/data-steps.ts` pattern) that runs only when invoked.

Both files are applied by the existing runner at start (`db/migrate.ts`; control via `registry` and `migrate(control,
CONTROL_DIR)`). New companies get PART B automatically, because `registry.add()` calls `migrate(db)`
(`companies/registry.ts` `add`).

Prerequisite (audit DEP-17, MC-08) is a small runner hardening in its own release, before step 1:

- a `pg_advisory_lock` around `migrate()`;
- a checksum column, so that an edited migration is refused.

**Acceptance criteria:**

- both migrations recorded in `schema_migration` on every database;
- `iam.schema_marker` and `authz.schema_marker` hold version 1;
- the full API and web test suites pass unchanged, including `checks/scale.test.ts`;
- 11 §P5 fingerprints are unchanged;
- legacy sign-in works for a sample of every role.

**Way back:** the objects are unused. Leave them, or drop them (07 §2).

## Step 2 · Backfill (per company; dry run first)

> **Implemented (phase 2, 2 Dec 2026).** See `execution/14-BACKFILL-GUIDE.md` and `execution/15-BACKFILL-RESULTS.md`. Where this section differs, those files win:
> - **Commands.** The script is `apps/api/scripts/iam-backfill.ts`, with commands `plan` / `apply --plan-digest` / `reconcile` / `rollback` (not `--dry-run` / `--apply`).
> - **Blocking conflicts.** People with blocking conflicts are **written** (staged) and **blocked from activation**, not skipped.
> - **Email ownership.** The owner is chosen by the live router's rule.
> - **Audit.** No per-person `account_event`; the run is recorded in `iam.migration_run` plus durable `v2_migration.iam_run` and provenance.

New module `apps/api/src/iam/backfill.ts`, run from a script (`apps/api/scripts/iam-backfill.ts --company <orgId>
--dry-run|--apply`), **never at start-up**.

For each company DB, in batches of 200 people ordered by `person.id`:

1. **Read local, in one read-only transaction:**
   - `person`: id, name, email, password fields, active;
   - the seat aliases resolved today (the `personOfSeatLogin` predicate);
   - `person_two_step`;
   - `employee.status`.
2. **Detect conflicts** into `iam.credential_migration_conflict`, as idempotent upserts:
   - `alias_email_seat_shadow`: an email equal to `<seat login>@<company domain>` held by someone else (11 §P3.5; the
     fin1 case);
   - `email_in_several_companies`: the same `lower(email)` already backfilled from another company. This is checked
     against the central alias table, so **company order doesn't matter**;
   - `no_email`, `no_password`, `password_pending`;
   - `mfa_unreadable`: unseal fails under `SECRETS_KEY`;
   - `person_inactive_with_sessions`.
3. **Apply (only with `--apply`), per person, in one control transaction:**
   - Skip the person if any **open** conflict of a blocking kind names them (`alias_*`, `email_in_several_companies`):
     they stay legacy-only until decided.
   - Upsert `identity` and `account`, keyed by `(company_id, company_person_id)` through the membership:
     - `account.password_hash := person.password_hash` (byte copy);
     - `must_change_password` and `password_pending` copied;
     - `status := 'staged'` with reason "migrated, awaiting activation" (*corrected 2 Dec*: never activated automatically; activation is a separate approved step per company at cut-over). Inactive people get membership `suspended`, not `ended`;
     - `credential_version := 1`.
   - Insert the email alias (verified, `legacy_backfill`) when present and unique. Set `primary_alias_id`.
   - Insert the seat aliases (owned by the seat, `company_seat_id`) for every active seat with a login. This is per
     company, once, not per person.
   - Insert the membership: `source = legacy_backfill`; `status := active` if `person.active`, else `ended`, with the
     reason "inactive at migration".
   - MFA: copy `secret_sealed` as is, with `binding = 'legacy:<org_id>:<person_id>'`, `last_step`, `on_at` →
     `confirmed_at`, and status `active`/`pending`. Recovery hashes are copied into `mfa_recovery_code` rows.
   - `account_event` `migration.backfilled` (IDs only).
4. **Apply locally, in one company transaction per batch:**
   - upsert `authz.identity_link` (person_id → identity, account, membership);
   - run PART C (the `authz.account_role` backfill).
5. Write the `iam.migration_run` counts: people, accounts, aliases, memberships, MFA, conflicts by kind, skipped.

**Never:**

- merge two people because their emails match;
- create a membership in a company the person row does not live in;
- change any `public.*` business data.

**Conflict decisions** (step 2.4) are made by people in the Admin panel, one by one. For `fin1@2mginc.com` the
recommended decision keeps today's behaviour (audit 03 §9): the seat alias `fin1` stays with seat fin1 (person 5 while
holding it), and person 116 gets **no** `fin1@2mginc.com` alias. HR issues them their own email, verified by code. The
decision is recorded (`resolution`, `resolved_by`), and the next `--apply` run picks the person up.

**Acceptance criteria:**

- dry-run counts equal apply counts;
- re-running `--apply` creates 0 new rows (idempotent);
- every active person is either backfilled or named by an open blocking conflict;
- T-PAR-1…4 pass (09);
- no membership `source <> 'legacy_backfill'`;
- 11 §P5 fingerprints are unchanged.

**Way back:** truncate nothing; set `company_auth_state` to `legacy` (it already is). The central rows are inert until
step 4.

## Step 3 · Forward sync (legacy stays authoritative)

While a company is `legacy` or `shadow`, every legacy write of a credential or identity fact is mirrored to the centre
**after** the local commit. A failed mirror is queued in `authz.outbox` and retried. Reconciliation catches anything
missed.

| Legacy write (file:line in audited main) | Mirrored as |
|---|---|
| Own password change, `app.ts:814` | `account.password_hash`, `credential_version+1` |
| Admin reset, `org/service.ts:1217 resetPassword` | same + `must_change_password` |
| Two-step on/off/recovery, `account/routes.ts:105-148`, `auth/two-step.ts:175-253` | `iam.mfa` / codes |
| Lock-out counters, `auth/guard.ts:46` | **Not mirrored** (central keeps its own; reset at cut-over) |
| New person, `org/service.ts:716 addPerson`, `account/admin-accounts.ts:57 makeAccount`, `account/sign-up.ts:215 acceptSignUp` | Pending account + membership `company_invite` (+ conflict checks) |
| Email edit, `hr/people.ts` (profile/contact save, `account/profile.ts:229 saveContact`) | Unverified email alias; old alias ended only after verification |
| Leaver, `org/service.ts:1169 personLeaves` | Membership `ended` |
| Seat login set or changed, `org/service.ts:331 fillSeatLogins`, seat edits | Seat alias ended/created; a clash → conflict, and the local change is **not** blocked in this phase (legacy behaviour unchanged) |

**Acceptance criteria:**

- reconciliation R1–R7 clean for 7 consecutive days;
- the T-PAR-2 hash digest equality holds after a password change on staging.

## Step 4 · Shadow sign-in (per company; `auth_source = 'shadow'`)

The legacy path decides. The central resolver and password check run in parallel and log differences as
`account_event sign_in.shadow_mismatch` (IDs and a reason code only). Requests aren't slowed: the shadow check runs
after the response is sent.

**Acceptance criteria:**

- 14 consecutive days including a month-end;
- zero unexplained mismatches;
- every mismatch is explained by a recorded conflict decision.

**Way back:** set the company to `legacy`.

## Step 5 · Cut-over (per company; `auth_source = 'central'`)

GPI (`co_749607`) goes first, then 2MG (`postgres`). For each:

1. Backup (all three DBs), Aryan's word, a quiet hour.
2. Reset central lock-out counters. Revoke legacy sessions of that company only if the owner prefers a clean start.
   The default is to keep them: they expire naturally, and central sessions start at next sign-in.
3. Flip `company_auth_state.auth_source := 'central'` (one row, logged in `account_event`).
4. Reverse sync is on: central credential writes also update `person.password_hash` in each company where the account
   has a live membership (07 depends on it).

**Acceptance criteria (first 24 h):**

- sign-in success rate ≥ the 7-day legacy baseline;
- zero 5xx on `/api/auth/*`;
- a sample of 10 people per role signs in with the same string and sees the same menus (T-E2E-1);
- the account switcher still works.

**Way back:** flip to `legacy` (07 §3). It takes minutes.

## Step 6 · Seat grants, session role, company switching

- `projectOrg` (`org/service.ts:196`) grants and ends `authz.account_role` (source `seat`) for **every** held seat.
  `person.role` is kept as a compatibility column equal to the primary grant. An integrity check proves it.
- `whoIs` reads `public.session.active_role` and re-validates it against `authz.person_role_now`.
- The role-set SQL (audit 04 M13–M21; trigger `0024` bell, `0186 order_seat()`) moves to `authz.person_role_now` or to
  seat logic. Each is changed in its own commit, with a parity test.
- Company switching (05) is switched on.
- Multi-role in one company is switched on **only after**:
  - `authz.role_conflict` is seeded (decision A7);
  - the separation-of-duties data rules are live (audit 04 M5/M6);
  - role step-up is in place (08 §5).

**Acceptance criteria:**

- T-AZ-1…3 pass;
- T-PAR-3 passes for people with one role;
- the scale test passes;
- no endpoint × role answer changed (the parity harness).

## Step 7 · Contract (much later)

Only after `pg_stat_statements` (audit 12 E3) and code search show **no readers** for 30 days, in this order, one per
release, each with a backup:

1. stop the reverse sync;
2. `person.password_hash`, `must_change_password`, `password_pending`, `failed_logins`, `locked_until`, `pin_*` become
   unused, then are dropped;
3. `public.sign_in_ticket` and `public.person_two_step` are dropped;
4. `person.role` and `seat.module` CHECK lists are replaced by FKs to `authz.role`;
5. `seat.login` stays as the seat's own attribute (the central seat alias mirrors it).

Each drop has its own approval.

## 5. Backend files requiring refactoring (no change in this phase)

Line numbers are in the audited `origin/main` at `e0b570ad`.

| File | Symbols / lines | Change | Step |
|---|---|---|---|
| `apps/api/src/companies/router.ts` | `typedEmail` :37, `BY_EMAIL`/`SIGN_IN` sets :29-32, `router.all("*")` :135-183, `ORG_COOKIE` | Resolve the central session first. Route by `iam.session.active_company_id`; the `org` cookie becomes a pre-sign-in hint. Remove the per-company email scan. New `POST /api/auth/company`. Check the `X-Company` header. | 5, 6 |
| `apps/api/src/companies/registry.ts` | `byLoginEmail` :291-299, `adminOf` :272, `add` :305+, `postgresPlaces/folderPlaces/memoryPlaces` | `byLoginEmail` → central alias lookup. `add` also creates the first Admin centrally (identity, account, alias, membership `company_created`). Expose `control()` to the `iam` services. | 1, 5 |
| `apps/api/src/companies/context.ts` | `asCompany`, `setOtherCompanies` | Carry `{accountId, membershipId, centralSessionId}` with the company ref | 5 |
| `apps/api/src/companies/start.ts` | `readyCompany` :82, `companyTick` :138 | Add the reconciliation and outbox relay to the tick | 3 |
| `apps/api/src/companies/control-routes.ts` | Admin reset :279-283 | Reset through the central account; stop echoing the new password (audit MC-01) | 5 |
| `apps/api/src/app.ts` | `/api/auth/desk` :413-460 (unchanged); `/api/auth/login` :464; `/login/code` :534; `/logout` :555; `/leave-company` :576; `/accounts` :602; `/accounts/remove` :625; `/switch` :651; `/api/me` :664; view and act :668-812; `/password` :814; cross-company `whoIs` :336 | Branch on `company_auth_state`: legacy handlers untouched; central handlers call `iam/*`. Use the central session in place of the `sid_more` cross-company look-up. | 4, 5 |
| `apps/api/src/auth/sessions.ts` | `startSession` :34, `sessionOf` :58, `endSession` :67, `endOtherSessions` :72, `whoIs` :115 | Local context bound to `central_session_id`. `whoIs` validates `active_role` against grants. | 5, 6 |
| `apps/api/src/auth/guard.ts` | `deviceMark` :27, `passwordGuard` :46 | Device mark keyed by `account.id` + `credential_version`, not the hash. Lock-out counters central (and in the database, not process memory). | 5 |
| `apps/api/src/auth/password.ts` | `hashPassword` :15, `passwordMatches` :21 | Dispatch on `password_scheme`; unchanged for `scrypt-v1` | 2 |
| `apps/api/src/auth/two-step.ts` | `twoStepOn` :56, `useCode` :109, `startSetup` :175, `confirmSetup` :190, `renewRecovery` :216, `turnOff` :226, tickets :255-289 | Central `iam.mfa`; binding-aware seal and hash | 3, 5 |
| `apps/api/src/auth/workspaces.ts` | role → workspace map :28-55 | Pick the active role from the account's grants (05 §3) | 6 |
| `apps/api/src/auth/local-open.ts` | `localOpenRoutes` :26 | Central session for the dev Admin (dev only) | 5 |
| `apps/api/src/http.ts` | `Me`, `allow` :128, `signedInWith` :56, `lookingOnly`, `privateShut` | `Me` gains `accountId`, `membershipId`, `activeRole`. `allow` unchanged in meaning. | 6 |
| `apps/api/src/types.ts` | `Me` | As above | 6 |
| `apps/api/src/org/service.ts` | `personOfSeatLogin` :137, `projectOrg` :196, `fillSeatLogins` :331, `change` :489, `addPerson` :716, `fillSeatIn` :1019, `personLeaves` :1169, `resetPassword` :1217 | Holder-today predicate shared with the central resolver. Seat changes write `authz.outbox` and `authz.account_role`. Leaver → outbox. Reset → central. | 3, 6 |
| `apps/api/src/hr/people.ts` | `loginIdOf` :102-103, people lists :131, :251, joiner form :390, email edits | Login shown from the central aliases; email edit becomes an alias request | 3 |
| `apps/api/src/account/admin-accounts.ts` | `listAccounts` :18, `makeAccount` :57, `endAccountSessions` :87 | Central account and membership; per-company block = membership `suspended` | 3, 5 |
| `apps/api/src/account/profile.ts` | `profileOf` :46, `saveContact` :229 | Aliases, MFA and sessions read from central | 5 |
| `apps/api/src/account/sign-up.ts` | `acceptSignUp` :215, `setFirstPassword` :334 | Pending account plus invited membership; the first password is set centrally | 3, 5 |
| `apps/api/src/account/events.ts` | `accountEvent` :30 | Also write `iam.account_event` (central) | 3 |
| `apps/api/src/account/routes.ts` | two-step routes :105-163 | Central MFA | 5 |
| `apps/api/src/first-admin.ts` | `makeFirstAdmin` :13 | Central identity, account, membership for the home company's first Admin | 1 |
| `apps/api/src/checks/integrity.ts` | — | Reconciliation results R1–R8 as data checks | 3 |
| `apps/api/src/db/migrate.ts` | `migrate` :41 | Advisory lock and checksum (prerequisite) | 1 |
| `apps/api/scripts/give-passwords.ts`, `list-logins.ts`, `align-companies.ts`, `onboard-company.ts` | — | Through `iam/*`; `align-companies` must stop writing emails that shadow seat logins (audit AUTH-02) | 3 |
| **New** `apps/api/src/iam/` | `resolve.ts`, `authenticate.ts`, `sessions.ts`, `memberships.ts`, `link-requests.ts`, `mfa.ts`, `backfill.ts`, `reconcile.ts`, `outbox-relay.ts` | Central services, all taking the control `Database` | 2–6 |
| **Web, later** (no UI change now) | `apps/web/src/auth.ts`, `account/login.tsx`, `account/two-step.tsx`, `account/choose-system.tsx`, `account/profile-security.tsx`, `account/welcome.tsx`, `shell.tsx` (switcher) | Company picker, role picker, step-up prompts, the `X-Company` header, cache clear on switch | 6 |

### Implementation checklist

- [ ] `rg -n "from session|session\." apps/api/src` reviewed for the two new columns.
- [ ] `rg -n "password_hash" apps/api/src apps/api/scripts` covered by forward and reverse sync.
- [ ] `rg -n "person_two_step|sign_in_ticket" apps/api/src` all routed through `iam/mfa.ts`.
- [ ] Every new central write has an `account_event`.
- [ ] Every new write path has a PGlite test (09).
