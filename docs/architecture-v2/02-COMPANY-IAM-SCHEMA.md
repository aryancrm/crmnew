# 02 · Company-level IAM schema (each company database, schema `authz`)

Status: **Proposed**. The DDL is PART B of `10-PROPOSED-MIGRATIONS.sql`, with target file
`apps/api/migrations/0191_authz_company.sql`. The number follows main's last migration, `0190_finance_automations.sql`;
renumber it if main moves on first (`db/migrate.ts` `RENAMED` handles a later rename).

## 1. Why a new schema name (`authz`), not `iam`

The staging company databases reportedly already contain a schema **`iam`** (`iam.account`, `iam.role`,
`iam.account_role`, `iam.account_login_alias`). Its shape is unknown to the repository. The brief says not to assume it
is compatible. Using `authz`:

- never collides with it;
- leaves it untouched for inspection (11 §P2) and a separately approved retirement (06 step 0.3);
- matches the split of responsibilities: **central `iam` = who you are and how you sign in; local `authz` = what you may
  do here**.

PART B begins with a guard. If a schema `authz` exists without `authz.schema_marker`, it stops with an error instead of
silently skipping `if not exists` objects.

## 2. Objects

| Object | Purpose |
|---|---|
| `authz.schema_marker` | Proves this schema was made by this design |
| `authz.identity_link` | Maps local `person.id` to central identity, account and membership |
| `authz.role` | Role definitions, stored once per company (13 codes seeded, as today) |
| `authz.permission` | Permission catalogue |
| `authz.role_permission` | Which permissions each role carries |
| `authz.scope` | Which part of the company a grant covers |
| `authz.role_conflict` | Role pairs one person may not hold together |
| `authz.account_role` | A person's grants in this company |
| `authz.outbox` | Local facts the central IAM must learn |
| `authz.person_role_now` (view) | Live grants with their scope |
| `authz.account_role_guard()` (trigger) | No CEO/Admin from a seat; no conflicting pairs |
| `public.session` + `central_session_id uuid`, `active_role text → authz.role` | Additive, nullable; legacy code ignores them |

## 3. Tables

### 3.1 `authz.identity_link`

| Column | Rules |
|---|---|
| person_id | **PK**, FK `public.person(id)`. The existing ID, unchanged. |
| identity_id, account_id, membership_id | Central UUIDs. No FK, because they live in another database. |
| status | `active` · `unlinked` (`unlinked_at` set iff unlinked) |
| linked_at, central_event_id | Reconciliation watermark (`iam.account_event.id`) |

Unique where active: `account_id`, `membership_id` and `identity_id`. One local person per account, and per identity,
in this company.

**This is a replica.** The source of truth is `iam.company_membership`. It exists so that:

- local SQL can join `person` to an account without leaving the database;
- local FKs protect it (a person can't be removed while linked);
- a company database restored on its own still knows who its people are.

Reconciliation is described in 03 §5.

### 3.2 `authz.role`

`code` PK (`^[a-z_]+$`), `label`, `admin_only`, `sort`, `retired_at`. It is seeded with today's 13 codes, the same list
as the `person_role_check` constraint in `0068_regulatory.sql`. `ceo` and `admin` are `admin_only`.

The CHECK lists on `person.role` and `seat.module` stay as they are in this phase, because no behaviour may change. A
later migration replaces them with FKs to `authz.role` once preflight P3.8 is clean (06 step 7).

### 3.3 `authz.permission` and `authz.role_permission`

`permission.code` follows `module.action` (`^[a-z_]+(\.[a-z_]+)+$`). `sensitive = true` means step-up is required
(08 §5).

**Seeded now (identity administration only):**

| Permission | Granted to |
|---|---|
| `account.view` | Admin |
| `account.create` | Admin |
| `account.reset_password` | Admin |
| `account.block` | Admin |
| `role.grant` | Admin |
| `link.approve` | Admin |
| `act_as.write` | Admin |
| `view_as.read` | Admin, CEO, team lead, manager |

These grants mirror today's rules exactly: `ACCOUNT_ROLES = ["admin"]` (`org/service.ts:65`), and view-as for CEO, Admin
and leads (`app.ts:696-735`).

**Business permissions are not invented here.** Today the API has 286 `allow()` calls, 21 `may()` calls and 163 role
literals (audit 04 §4). They will be turned into permissions by a generator over that inventory, in a later migration.
A **parity test** must prove that every endpoint × role gives the same answer before and after (09 T-AZ-3). Until
then, `allow()` keeps checking role codes. `authz` only changes where the role comes from (the session's active role,
re-validated against grants).

### 3.4 `authz.scope`

`kind` is one of `company`, `channel`, `area` or `org_unit`. There is one nullable FK column per kind, and a CHECK
requires exactly the matching column. There are no polymorphic IDs, so every scope is a real FK. The table is unique
per target. The migration seeds one `company` scope.

Today's scoping (team trees from `reports_to`, MedRep areas, `person.approves` divisions) stays in code during this
phase. Scopes are the target for moving it into data (audit 04 M22; 06 step 7).

### 3.5 `authz.account_role`

| Column | Rules |
|---|---|
| person_id | FK `person`. The account is reached through `identity_link`, so no `account_id` is duplicated (3NF). |
| role | FK `authz.role` |
| scope_id | FK `authz.scope`, not null (the company-wide scope by default) |
| source | `seat` (requires `seat_id`) · `admin` · `legacy_backfill` |
| seat_id | FK `public.seat` |
| granted_at, granted_by, ended_at, ended_by, end_reason | Ending requires a reason; grants are never deleted |

Unique live grant: `(person_id, role, scope_id) where ended_at is null`.

Trigger `account_role_guard`:

- refuses a seat granting an `admin_only` role (PLAN 35: HR never makes anyone CEO or Admin);
- refuses a grant that completes a pair in `authz.role_conflict`. The conflict table starts **empty**. Its contents are
  a business decision (audit 12 A7), and seeding it is the precondition for multi-role (06 step 6).

**Backfill (PART C, explicit data step):** each active person's current `person.role` becomes one live grant.

- It is `source = seat` with the seat that gives it, when a seat held today has that module.
- Otherwise it is `legacy_backfill`.
- It is idempotent, verified by running it twice on PGlite (09 §2).

### 3.6 `authz.role_conflict`

`(role_a, role_b)` PK with `role_a < role_b`, plus a `reason`. It is seeded by decision, not by this migration.

### 3.7 `authz.outbox`

The transactional outbox for facts the centre must learn:

| Topic | Written by (future refactor) | Central effect |
|---|---|---|
| `person.left` | `org/service.ts personLeaves` | Membership becomes `ended`; sessions in that company are revoked |
| `person.returned` | `hr/people.ts` (re-activation) | An Admin-confirmed new or re-opened membership |
| `person.email_requested` | `hr/people.ts` email edit | A pending, **unverified** email alias; verified by a code |
| `seat.login_changed` | `org/service.ts fillSeatLogins`, seat edit | The seat alias is ended or created (conflict-checked centrally) |
| `role.changed` | grants | An `account_event` line only (roles stay local) |

Rows are written **in the same transaction** as the local change. A relay delivers them in `id` order, idempotently: the
central side records the outbox id it applied. Failures retry with back-off, and `last_error` is kept. Delivery is
at-least-once, and the central handlers are idempotent.

### 3.8 `public.session` additions

| Column | Meaning |
|---|---|
| `central_session_id uuid` | The `iam.session.id` this company context belongs to. Null for legacy sessions. |
| `active_role text → authz.role` | The one role this context works as (audit 04 §7.2). Null during the legacy phase. |

Both are nullable and additive. No current query selects `*` from `session` into a fixed shape that would break. That
is checked with `rg "from session"` during implementation (06 §5 checklist).

## 4. How `me.role` is produced after cut-over

```mermaid
flowchart LR
  T[cookie token] --> CS[iam.session live?<br/>credential_version ok?<br/>membership active?]
  CS --> LS[public.session where central_session_id = …]
  LS --> AR{active_role still a live grant<br/>in authz.person_role_now?}
  AR -- yes --> ME[Me.role = active_role<br/>Me.personId = identity_link.person_id]
  AR -- no --> X[401: sign in to a role you still hold]
```

All 436 `me.role` reads keep their meaning, because each request still has exactly one role (audit 04 §7.2).
