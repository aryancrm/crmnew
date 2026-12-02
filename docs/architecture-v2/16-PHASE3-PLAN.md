# Phase 3 · Central authentication integration and controlled cut-over: plan (for approval)

| | |
|---|---|
| Status | **Plan only.** Nothing implemented, migrated, deployed or activated. No company's `auth_source` changed. |
| Builds on | Phase 1 (`execution/01`–`08`) and Phase 2 (`execution/10`–`15`, rehearsal-complete on PostgreSQL 17.12, 2 Dec 2026), on `hr` at `34e5ba08` |
| Design source | `00`–`09` of this folder, as corrected by `execution/15` §4 |
| Out of scope | Multi-role per account and role switching (Phase 4); cross-company account linking (Phase 4); UI beyond error texts; retiring legacy columns (Phase 5) |

## 1. Principles

1. **`legacy` stays the default, per company.** A company signs in centrally only after an explicit, logged switch of its row in `iam.company_auth_state`. A missing row, an unreadable control database, or the break-glass variable all mean `legacy`.
2. **One writer per mode** (SSOT):
   - In `legacy` and `shadow`, `public.person` is the truth. Central rows are staged copies, refreshed by a sync job.
   - In `central`, `iam.account` is the truth for credentials, and every write is mirrored back into `person` in the same request, so falling back loses nothing.
3. **The company session stays what it is.** View-as, acting, desks, workspaces and `whoIs` keep working on `public.session`. Central sign-in creates that same row and links it to a central session. **No column is added to `public`**: the link lives in `authz.session_link`.
4. **Same login IDs, same passwords, same person IDs, same roles, same records.** `me.role` still comes from `person.role` in Phase 3. `authz.account_role` is checked for parity, not yet used.
5. **Fail safe, fail back.** Any doubt on the central path falls back to the unchanged legacy path for that request (§4.4). The company switch back to `legacy` takes ≤ 30 s and needs no deploy.

## 2. Architecture

```mermaid
flowchart LR
  B[Browser: same login form] --> R[companies/router.ts]
  R -->|auth_source for the company<br/>cached 30 s, fail-safe legacy| S{source}
  S -- legacy --> L[app.ts legacy login<br/>unchanged]
  S -- shadow --> L
  L -. after the response .-> SH[iam/shadow.ts<br/>compare only, no effect]
  S -- central --> C[iam/central-auth.ts<br/>alias → account → password → MFA]
  C -->|account not active, or any doubt| L
  C --> CS[iam/sessions.ts<br/>iam.session + authz.session_link]
  CS --> LS[same public.session row<br/>as today: letIn]
  L --> LS
  LS --> W[auth/sessions.ts whoIs<br/>+ central validity check when linked]
```

### 2.1 Modes per company

| `auth_source` | Who decides sign-in | Central data | Writes of credentials |
|---|---|---|---|
| `legacy` (all companies today) | legacy code | staged copies, kept current by `iam/sync.ts` | `person` only (as today) |
| `shadow` | legacy code | staged copies + **shadow comparison** of every sign-in (§3) | `person` only |
| `central` | central path; per-account legacy bridge (§4.4) | **active** accounts (those without open blocks) | `iam/credentials.ts`: central first, mirrored to `person` in the same request |

### 2.2 Sign-in in `central` mode

1. **Company.** The router picks the company with `resolve.ts centralSignIn` rules, which equal legacy (parity 2,649/2,649 on the staging copy). For an email, the alias owner's active membership wins, then the domain, then the remembered company, then home. A bare seat ID uses the remembered company, then home. This replaces `registry.byLoginEmail`'s scan of every company **only** when that company is `central`.
2. **Person.** The seat alias goes to the holder today (resolved in the company database, as today), else the email alias goes to its account and membership.
3. **Account checks.**
   - The account must be `active`, its membership `active`, and it must have no lock-out (`iam.account.failed_logins` / `locked_until`, in the database, not in process memory).
   - The password is verified against `iam.account.password_hash`, the same scrypt bytes as today.
   - `must_change_password` and `password_pending` behave exactly as today.
4. **Two-step,** if on: an `iam.sign_in_ticket`, then `iam.mfa` verified with the legacy binding (`mfa.ts`). Recovery codes are used once.
5. **Session.** `iam.session` (absolute end, `credential_version`), then the existing `letIn` makes the company `public.session` row, linked in `authz.session_link`. Same cookies (`sid`, `sid_more`, `sid_back`), same workspace checks.
6. **Event.** One `iam.account_event` (`sign_in.ok` / `sign_in.failed`, IDs only).

### 2.3 Every request

`whoIs` is unchanged for unlinked sessions. For a linked one it also checks the central session:

- not revoked, not past its absolute end;
- `credential_version` current;
- account active and membership active.

The check is cached for 30 s per token hash. If it fails, the request gets 401, the same as an expired session today.

### 2.4 Company switching

The `POST /api/auth/company` endpoint and its checks are built (`05-COMPANY-SWITCHING`), but they are **inert**: no account has two memberships until cross-company linking exists (Phase 4). The existing account switcher (`sid_more`) is unchanged.

### 2.5 RBAC

**No change to authorisation in Phase 3.** `me.role` still comes from `person.role`, and the 436 role checks are untouched. A data check proves `authz.account_role` equals `person.role` for every person, in every mode. Multi-role and the session's active role are Phase 4.

### 2.6 Tenant isolation

- Central rows hold only company ids and company person ids.
- Every company-side read and write runs in that company's own database, through the existing registry.
- The router never resolves a central alias into a company where the account has no live membership.
- Tests prove that one company's switch, sync and shadow never write another company's database.

## 3. Shadow authentication (comparison only, never decides)

In `shadow` mode, after the legacy response is sent (it is never awaited by the user), `iam/shadow.ts` works out the central answer for the same typed string:

- the company;
- the person;
- `wrong_login`, `password_pending` or `password`.

For a successful legacy sign-in, it also compares the credentials **without hashing again**: `iam.account.password_hash` must be byte-equal to `person.password_hash`, and the flags and the account status must agree.

| Recorded per attempt | Never recorded |
|---|---|
| company, `person_id` (legacy and central), outcome on both sides, a reason code for any difference, a digest of the typed string | the typed string, password, hash, code, IP in clear |

**Where it is recorded:** `v2_migration.iam_shadow_event`, which is durable and outside `iam`, so it never blocks a rollback.

**Exit criterion:** at least 14 days including a month-end, with 0 unexplained differences. A daily report goes to Admin → Data checks.

## 4. Activation and cut-over (per company: GPI first, then 2MG)

### 4.1 Sync (always on, every mode before `central`)

`iam/sync.ts` keeps the staged copies equal to the company data. It runs every 5 min, on the company tick, and on demand.

- **Changed passwords, restrictions and active flags** are copied into staged accounts. These are safe to overwrite because they are copies.
- **New people** (HR, sign-up, Admin) get staged accounts by the same code as the backfill (`plan.ts`, `store.ts`; DRY).
- **Leavers** get their membership suspended.
- **Seat login changes** end or create the seat alias.

It never writes an `active` account. Phase 2's R7 drift becomes "refreshed" instead of "blocked" for staged accounts.

### 4.2 Activation (operator command, logged, guarded)

`iam-auth activate --company=<org>`:

- sets `staged` → `active` for every account of the company **without an open activation block**, in one transaction;
- records the run in `v2_migration.iam_run` (kind `activate`) with provenance;
- refuses unless the company is in `shadow` and the shadow exit criterion is met.

Blocked accounts **stay staged** (fin1/116 included). The database guard from `10` refuses any of them.

### 4.3 Switching the source (operator command)

`iam-auth source --company=<org> --to=shadow|central|legacy` changes one row, with an event and a reason.

- **Into `central`**, it requires:
  - a successful `activate` for that company;
  - a final sync with no drift;
  - parity at 0 differences;
  - a backup taken within the last hour.
- **Back to `legacy`** is always allowed: it is the emergency path.

### 4.4 Per-account legacy bridge (fail-safe inside `central`)

If the typed string resolves to an account that is **not active** (staged, blocked) or has **no central row**, or the central path errors or times out (configurable, about 2 s), **that request is answered by the unchanged legacy code**. The result is logged as `sign_in.legacy_bridge`. So:

- people blocked by conflicts sign in exactly as today;
- the 13 people without email keep signing in with their seat ID (central seat aliases, or the bridge);
- an outage of the control database means legacy, not lock-out.

### 4.5 Emergency fallback

| Situation | Action | Effect |
|---|---|---|
| Anything wrong in one company | `iam-auth source --company=<org> --to=legacy` | ≤ 30 s. Legacy sessions were never removed, and legacy columns are current through the reverse sync, so people stay signed in or sign in with the same password. |
| Control database down or misbehaving | `IAM_FORCE_LEGACY=1` in the API environment, then restart | Every company is legacy; the control database is not needed for sign-in. |
| A bad deploy | Redeploy the previous image | Phase 3 changes nothing in `public`, so no schema has to go back. |

## 5. fin1 collision (persons 5 and 116): resolution plan, no automatic action

**Today:**

- `fin1@2mginc.com` signs in **person 5**, who holds seat `fin1`.
- Person 116's own email is that same string, so **116 cannot sign in with it**. Unless HR finds another login of theirs, 116 effectively has no working login today.

**Phase 2:** 116 has a staged account, an email alias that coexists with the seat, and an activation block. **Phase 3 keeps exactly this:** 116 stays staged, and the bridge gives 116 exactly today's behaviour.

**Resolution (people decide; the tooling only records):**

1. **HR confirms the facts:**
   - Are 5 and 116 two different people?
   - Is 116 active and supposed to sign in?
   - Which string does 116 actually use today?

   A read-only report (`iam-auth conflict show --company=237227 --person=116`) shows IDs, the seat, the holder and the last sign-ins. No emails are printed.
2. **Aryan decides one option:**
   - **A (recommended):** the seat keeps `fin1` and `fin1@2mginc.com` for whoever holds it. HR gives 116 a **different work email** in the HR record, through HR's normal edit. The next sync ends 116's old alias, makes the new one (verified by a code sent to it), and the shadow conflict disappears. The block is cleared by `iam-auth conflict resolve`, with a reason and approver, kept as evidence.
   - **B:** if 116 should hold a seat, HR seats 116, and 116 signs in by that seat's login. Then the same as A.
   - **C:** if 5 and 116 turn out to be the **same human**: no merge in Phase 3. 116 stays staged, and a verified `merge_accounts` request is a Phase 4 decision.
3. **Then:** 116 is activated by `activate` at the next run, or stays staged.

At no point does any tool rename, merge or reassign person 5, 116, the seat or the email by itself.

## 6. Production procedure (each step needs Aryan's word; none in this plan is run)

| Step | What | Validation | Way back |
|---|---|---|---|
| P0 | **Backup:** `pg_dump -Fc` of `postgres`, `co_749607` and `bishnoi_control`, checksummed, plus a test restore into an isolated container like `v2iam-rehearsal` | The restore runs 01/02 preflight GO | — |
| P1 | Phase 1 schema (`03`, `04`) and Phase 2 support (`10`, `11`) via psql with the ledger | `06` PASS, then `12` structure checks | `08`/`07` |
| P2 | **Production backfill authorisation** (decision D5), then `plan`, a review of the conflicts by HR and Aryan, then `apply` | `12` PASS ×4, parity 0 differences, reconcile clean | rollback by run, `13` |
| P3 | **Deploy the Phase 3 code** with every company `legacy` | The full API suite; the 130-person scale test; smoke sign-in of a few people per role; no `iam` writes except sync | Redeploy the previous image |
| P4 | GPI → `shadow` | Daily shadow report; sync drift 0 | → `legacy` |
| P5 | After ≥ 14 days including a month-end: GPI `activate`, then `central` | Smoke sign-in of every GPI person (only 3); monitoring 48 h | → `legacy` |
| P6 | 2MG → `shadow`, then after ≥ 14 days `activate` and `central` in a quiet hour | As P4/P5; Finance, Dispatch and Management desks checked on the first morning | → `legacy` |
| P7 | Two weeks stable, then a decision on Phase 4 (multi-role, linking) | — | — |

### Monitoring (Admin → Data checks and logs)

| Signal | Alert when |
|---|---|
| Sign-in success rate per company | Below the 7-day legacy baseline by more than 5 points |
| `sign_in.legacy_bridge` count | Any unexpected one; expected only for blocked people |
| Shadow differences | Any |
| Sync drift and reconcile findings | Any not explained by a pending HR change |
| Central session check failures, control database latency | Above 1 % of requests, or above 200 ms p95 |
| Lock-outs | A spike compared with legacy |

## 7. Affected files (when implemented)

**New**

| File | Responsibility |
|---|---|
| `apps/api/src/iam/auth-source.ts` | Read `company_auth_state` (30 s cache, fail-safe legacy, `IAM_FORCE_LEGACY`) |
| `apps/api/src/iam/central-auth.ts` | Central sign-in: resolve (reuses `resolve.ts`), password (reuses `auth/password.ts`), lock-out, ticket, MFA (`mfa.ts`) |
| `apps/api/src/iam/credentials.ts` | **The only writer** of credentials in central mode: password change, Admin reset, first password, must-change, lock-out, two-step on/off/recovery. Central first, then mirrored to `person` / `person_two_step` |
| `apps/api/src/iam/sessions.ts` | Central session create, validate (cached), revoke; `authz.session_link` |
| `apps/api/src/iam/shadow.ts` | Comparison and its record |
| `apps/api/src/iam/sync.ts` | Refresh of staged copies, new people, leavers, seat-alias changes (reuses `plan.ts`/`store.ts`) |
| `apps/api/src/iam/activation.ts` | `activate`, `source`, `conflict show/resolve` |
| `apps/api/scripts/iam-auth.ts` | Operator command for the above, with the same authorisation model as `iam-backfill` |
| Tests | `iam/central-auth.test.ts`, `shadow.test.ts`, `sync.test.ts`, `cutover.test.ts`, `fallback.test.ts` |
| `docs/architecture-v2/execution/16-CUTOVER-CONTROL.sql` | `v2_migration.iam_shadow_event`, production authorisation marker (D5); psql, ledger |
| `docs/architecture-v2/execution/17-CUTOVER-TENANT.sql` | `authz.session_link (session_id → public.session on delete cascade, central_session_id)`; psql, ledger |
| `docs/architecture-v2/execution/18-CUTOVER-VALIDATION.sql`, `19-CUTOVER-GUIDE.md` | Validation and runbook |

**Changed (smallest possible edits, each behind `auth_source`)**

| File | Change |
|---|---|
| `apps/api/src/companies/router.ts` (`router.all` 135–183) | For a company in `shadow`/`central`, choose by central aliases; otherwise unchanged |
| `apps/api/src/app.ts` | `/api/auth/login` (464) and `/login/code` (534): if `central`, call `central-auth`, else unchanged, then schedule shadow if `shadow`. `/logout` (555) also revokes the linked central session. `/password` (814) goes through `credentials.ts` in `central` |
| `apps/api/src/auth/sessions.ts` | `whoIs` (115): the central validity check for linked sessions; `startSession` (34) gains an optional link |
| `apps/api/src/auth/two-step.ts` | `useCode`, `confirmSetup`, `turnOff`, `renewRecovery`: through `credentials.ts` when `central` |
| `apps/api/src/org/service.ts` | `resetPassword` (1217) through `credentials.ts`; `personLeaves` (1169) and seat changes notify `sync` (no new logic there) |
| `apps/api/src/account/sign-up.ts` | `setFirstPassword` (334) through `credentials.ts` |
| `apps/api/src/companies/start.ts` | Add sync and the shadow report to the company tick |
| `apps/api/src/checks/integrity.ts` | Data checks: grants equal `person.role`, staged copies equal the person, no active account with an open block, links equal memberships |
| `apps/web/src/account/login.tsx` | **Error text only**, if a new refusal code appears. No new screens. |

**Not changed:** the 436 role checks, `http.ts allow`, menus, any business module, any `public` table, migrations.

## 8. Implementation sequence (each step separately tested; nothing live)

1. `auth-source.ts`, plus the fail-safe tests.
2. `sync.ts` (reusing the backfill), plus tests for drift, new people and leavers.
3. `shadow.ts`, its record SQL (`16`), plus tests: a shadow never changes a response, and a difference is recorded.
4. `credentials.ts`, plus tests: a central write is mirrored to `person`, and a fallback keeps the same password.
5. `central-auth.ts` and `sessions.ts`, with `authz.session_link` (`17`), plus tests: parity with legacy for every login string through the **real** `/api/auth/login`; MFA with the legacy binding; lock-outs; tickets.
6. Router and `app.ts` wiring behind `auth_source`, plus the full API suite unchanged with all companies `legacy`.
7. The bridge and fallback, plus tests: blocked people, the 13 without email, control-database outage, `IAM_FORCE_LEGACY`.
8. `activation.ts` and the `iam-auth` command, plus refusal tests.
9. Data checks and the 130-person scale test.
10. Rehearsal in `v2iam-rehearsal`: shadow then central for GPI, then 2MG. A mock-client script replays every login string, and a fallback drill is run.

## 9. Risks

| Risk | Mitigation |
|---|---|
| A central sign-in reaches someone else | Parity tests on every login string; shadow ≥ 14 days with 0 differences; bridge on any doubt |
| Credentials drift between `person` and `iam.account` | One writer per mode; sync in legacy/shadow; reverse mirror in central; drift data check |
| Fallback loses sessions or passwords | Legacy sessions are never deleted; `person` is kept current; fallback rehearsed |
| The control database becomes a single point of failure | Fail-safe legacy, 30 s cache, `IAM_FORCE_LEGACY` |
| An unexpected UI change | The same form and cookies; error texts only |
| Lock-out behaviour changes (memory → database) | Same thresholds (5 tries / 15 min); tested; the device marks from `guard.ts` are kept |
| Performance of the extra check per request | One indexed query per token, cached 30 s; Server-Timing watched |
| The rollback of Phase 2 gets blocked | Shadow and evidence live in `v2_migration`; central `account_event` only from `central` onward; documented |

## 10. Acceptance criteria (for the Phase 3 code, before any production step)

1. **With every company `legacy`:** the full API suite (≥ 1,196) and web tests are unchanged and pass; nothing in `iam` is written except by sync; the sign-in timing is unchanged within noise.
2. **Parity through the real endpoint:** for every login string and every remembered company, `central` gives the same HTTP status and the same person as `legacy` (all accounts active except the blocked ones, which take the bridge).
3. **Shadow:** it never changes a response or its timing (the work happens after the response). Differences are recorded without secrets.
4. **Sessions:** view-as, acting, desks, workspaces, the account switcher and sign-out behave the same in `central`. Revoking a central session ends its company session within 30 s.
5. **Fallback:** after `central` → `legacy`, every person signs in with the same password, and sessions made under `legacy` remain. `IAM_FORCE_LEGACY` works with the control database stopped.
6. **Blocked accounts:** 116 and anyone else blocked can't be activated, and keep exactly today's legacy behaviour. The 13 without email sign in by seat ID in every mode.
7. **No change** to `public` structure, person rows, roles or grants (fingerprints), or to business records.
8. **Isolation:** one company's mode, sync and shadow never touch another company's database.
9. **Rehearsal** in `v2iam-rehearsal` passes the full sequence of §8 step 10.

## 11. Decisions needing your approval

| # | Decision | Recommended |
|---|---|---|
| D1 | One writer per mode: sync of staged copies in `legacy`/`shadow`; central with a reverse mirror in `central` | **Yes** |
| D2 | Per-account legacy bridge in `central` for non-active accounts and on any error or timeout | **Yes** |
| D3 | Keep the company `public.session` and link it through `authz.session_link` (no `public` change) | **Yes** |
| D4 | Shadow records in `v2_migration.iam_shadow_event` (outside `iam`); central `account_event` only from `central` | **Yes** |
| D5 | **Production authorisation for backfill and activation.** Today the job refuses anything but disposable labels and `NODE_ENV=production`. Proposal: a separate label `production-<org>`, a marker row that is **not** disposable, written per run by an operator, plus a second approver's token recorded in the run | **Needs your design call** |
| D6 | Order and timing: GPI first; shadow ≥ 14 days including a month-end; 2MG cut-over in a quiet hour | **Yes** |
| D7 | fin1: option A (seat keeps `fin1`; HR gives 116 a distinct email), after HR confirms the facts; no automatic action | **A, pending HR facts** |
| D8 | Multi-role, role switching and cross-company linking deferred to Phase 4; the company-switch endpoint built but inert | **Yes** |
| D9 | Break-glass `IAM_FORCE_LEGACY=1` (environment, restart) beside the per-company switch | **Yes** |
| D10 | Lock-out counters move from process memory to `iam.account` in `central` (fixes audit AUTH-11), same thresholds | **Yes** |
