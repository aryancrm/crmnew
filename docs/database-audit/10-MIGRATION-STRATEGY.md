# 10 · Migration strategy

Status: **Proposed**. It builds on the state the brief reports (**Observed**, not verifiable from the repository):

- production backed up;
- all three databases restored to staging;
- an `iam` foundation in both staging company databases, with credentials and roles backfilled and accounts
  deliberately blocked;
- production sign-in unchanged;
- the login-alias migration not yet done.

Target shape: document 11.

## 0. Invariants: every phase must keep these true

| # | Invariant | How it is proven |
|---|---|---|
| I1 | Every existing `person.id`, `employee.id` and `employee.employee_code` unchanged | Row-count and id-set comparison before and after (13 §PARITY) |
| I2 | Every password hash byte-identical; nobody is asked for a new password | `md5(password_hash)` comparison between `person` and `iam.account`, run only inside the database, never exported |
| I3 | Every person who can sign in today can sign in afterwards **with the same string** and lands on the same workspace | A *shadow resolver*: the old and new resolution computed side by side for every known login string (13 §IAM-4); zero mismatches except the listed collisions |
| I4 | Effective permissions identical: for every person, the role used per request is unchanged | `person.role` = the single live `account_role` for every account until multi-role is switched on (13 §IAM-2) |
| I5 | No business row deleted or re-pointed | `pg_stat_user_tables.n_tup_del` deltas on business tables = 0 during migration windows |
| I6 | Company isolation | Each step is run per company database; no step reads one company and writes another; `login_directory` is derived only |
| I7 | Reversible until the contract phase | Each phase lists its way back; old columns stay until phase 7 |

## 1. Phases

```mermaid
flowchart TD
  P0[0 · Verify & freeze facts] --> P1[1 · Platform safety]
  P1 --> P2[2 · IAM shadow sync]
  P2 --> P3[3 · Login aliases + collision decisions]
  P3 --> P4[4 · Shadow sign-in]
  P4 --> P5[5 · Cut-over sign-in per company]
  P5 --> P6[6 · Seat grants + session role]
  P6 --> P6b[6b · Multi-role switched on]
  P6b --> P7[7 · Contract: drop legacy columns]
  P1 -.parallel.-> T1[Track A · FK indexes, timeouts]
  P1 -.parallel.-> T2[Track B · Attribution & invoice snapshots]
  P1 -.parallel.-> T3[Track C · Security quick wins]
```

### Phase 0: verify and freeze facts (read-only)
- Run every query in document 13 on **staging** first, then on production in a `read only` transaction, outside office
  hours.
- Confirm:
  - the schema fingerprint is equal on all company databases (13 §SCHEMA Q6);
  - the `iam` schema's actual shape (13 §IAM-1);
  - the list of seat-login/email collisions (13 §AUTH-1);
  - multiple-holder seats (13 §HR V2);
  - people whose role differs from their seat (13 §HR V1).
- Output: a signed-off fact sheet, plus decisions on the open questions in 12 that block later phases. These are marked **B**
  there.
- Way back: none needed.

### Phase 1: platform safety (code only, no data change)
- Migration runner: advisory lock plus checksum (DEP-17, MC-08).
- `statement_timeout` and `idle_in_transaction_session_timeout`. Map database errors to 409 (PERF-06, PERF-07).
- Separate staging secrets, bucket and jobs (MC-02). This **must precede** any staging sign-in test.
- Way back: revert the release.

### Phase 2: IAM shadow sync (staging, then production)
- Reconcile the staging `iam` tables with document 11 §3.1. Add any missing columns (`hash_params`, `status_reason`,
  temporal columns on aliases and roles). Do this with additive migrations only.
- Problem: the staging backfill is a **point-in-time copy**. Every password change, lock-out or role change on
  production since the backup makes it stale (credential drift, SEC/AUTH findings). Fix it with a one-way sync:
  - a trigger on `public.person` (`after update of password_hash, must_change_password, password_pending, failed_logins,
    locked_until, active, role`) upserts `iam.account` and `iam.account_role`;
  - the trigger writes only to `iam`, so the legacy path stays the sole source of truth;
  - re-run the backfill as an idempotent upsert immediately before enabling the trigger.
- Parity checks (13 §IAM-2) run daily and appear in Admin → Data checks (`checks/integrity.ts`).
- Accounts stay `blocked` for sign-in purposes. Nothing reads `iam` yet.
- Way back: drop the trigger, then the `iam` schema. Nothing depends on it.

### Phase 3: login aliases and collision decisions
- Backfill `iam.account_login_alias`:
  - `email` aliases from `lower(person.email)`;
  - `seat` aliases from the **holder in force today** (the same predicate as `personOfSeatLogin`, `org/service.ts:129-151`),
    with `valid_from` = the holder's `starts_on`;
  - in a multi-company setup, a bare seat login is stored bare, exactly as typed today.
- The partial unique index **will reject** collisions. Run the collision report first (13 §AUTH-1). For each row a
  person decides who keeps the string. For `fin1@2mginc.com`, today's behaviour is that person 5 (the seat) wins and
  person 116 cannot sign in with it. Preserving today's behaviour (I3) means the seat alias goes to person 5, and person
  116 gets **no** alias with that string until HR and the Admin give them their own. Record each decision in
  `account_event`.
- From now on, `fillSeatIn`, `personLeaves`, `addPerson`, `fillSeatLogins` and the HR email edit write aliases in the
  same transaction. A clash becomes a 409 at write time (AUTH-02).
- Way back: stop writing aliases; truncate the alias table (nothing reads it).

### Phase 4: shadow sign-in (production, no behaviour change)
- On every sign-in attempt, compute the new resolution (alias → account) beside the old one and log mismatches to a
  table, without hashes or passwords. Run it for at least two weeks, including a month-end.
- Exit criterion: zero unexplained mismatches.

### Phase 5: cut-over sign-in, per company, behind a flag
- `AUTH_SOURCE=iam` per company:
  - sign-in reads `iam.account`, `iam.account_login_alias` and `iam.account.status`;
  - unblock the accounts at cut-over (`status='active'` where `person.active`);
  - password changes now write `iam.account` first, and the **reverse** sync trigger keeps `person.password_hash` filled
    for the way back.
- Control: `login_directory` built and verified, so the router stops scanning every company database (MC-06).
- Order: GPI (`co_749607`, smaller) first, then 2MG.
- Way back: flip the flag. `person` still has current hashes thanks to the reverse sync.

### Phase 6: seat grants and session role
- `projectOrg` writes `iam.account_role` (source `seat`, every held seat) instead of `person.role`. `person.role` is
  kept as a compatibility column equal to the primary grant, and an integrity check proves it.
- `session.role` is set at sign-in from the chosen workspace. `whoIs` validates it against live grants on every
  request.
- Move the role-set SQL (M13–M21 in 04 §7.1), the `0024` notification trigger and `0186 order_seat()` to
  `iam.person_role_now` or to seat logic.
- Way back: `whoIs` reads `person.role` again; grants keep syncing.

### Phase 6b: switch on multi-role
- Preconditions:
  - the separation-of-duties data rules are live (`approved_by <> raised_by`, `decided_by <> asked_by`);
  - `iam.role_conflict` is seeded and approved by the business owner;
  - the role-switch UI is built;
  - the Admin re-authenticates to switch into `admin` or `ceo`.
- Merge known duplicate people, where one human has two `person` rows for two jobs (04 M25), only case by case, each
  with a written decision. Merging re-points FKs, so it is a **data change** needing Aryan's approval and a backup.
  Default: don't merge; link them instead.

### Phase 7: contract
- Wait until `pg_stat_statements` and code search show zero readers for each legacy column. Then drop, in this order:
  - `person.password_hash` and the lock-out columns;
  - `person.role`;
  - `seat.login`, which is kept as a pattern only if still needed.
- One column per release, with a backup before each.

## 2. Parallel tracks (independent of IAM)

| Track | Steps | Risk |
|---|---|---|
| A · Indexes and timeouts | `create index concurrently` on hot FK columns (08 §17, 07 §5), outside start-up migrations | Low; watch disk and write cost |
| B · Snapshots | Add `credit_seat_id`/`credit_person_id` and `invoice_snapshot`. Backfill **only from data as it is** (today's rules). Mark the backfilled rows `source='backfill'` so nobody mistakes them for true history | Medium: past months can't be recovered exactly (06 §6) |
| C · Security quick wins | Control-panel second factor (MC-01); stop echoing new passwords; protect the last Admin from being marked as left (AUTHZ-03); HR API keeps `employee.company` (MC-03) | Low |
| D · Org temporal | `seat_version`; `seat_holder` exclusion constraint, after cleaning existing overlaps (13 §HR V2) under a recorded decision | Medium |
| E · Money types | The 26 remaining `integer` money columns → `bigint`. `alter type` rewrites the table, so do it in a maintenance window | Medium (lock time) |

## 3. Release discipline for every step

1. Staging restore from the latest production backup.
2. Apply the step, then run 13's parity queries and the full API and web tests, including `checks/scale.test.ts`.
3. Run a try-out on a copy of production data: every person signs in with the same string and sees the same menus.
4. Production: backup, Aryan's word, apply, parity queries, watch for 24 hours.
5. Keep the way back available until the next phase starts.
