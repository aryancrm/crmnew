# 11 · Proposed architecture

Status: **Proposed**. Nothing here exists in the audited code (`origin/main` at `e0b570ad`). The staging `iam` schema is
**Observed / Unverified**: the brief reports it, but it is in no branch of the repository. Section 3 therefore treats it
as a target to reconcile against, not as a known shape. Every proposal below cites the findings it answers, by their
IDs in documents 01–09.

Design rules applied: 3NF where facts are current state; deliberate snapshots where facts are historical (invoices,
sales credit, payroll); single writer per fact; expand → migrate → contract; no destructive step without the dependency
evidence in 02, 04 and 07.

---

## 1. Target domain map

```mermaid
flowchart LR
  subgraph control["bishnoi_control (one per server)"]
    CO[company registry]
    LD[login_directory\nalias → org_id\n(derived, rebuildable)]
  end
  subgraph tenant["each company database"]
    ID[Identity\nperson]
    IAM[IAM\naccount · role · account_role\naccount_login_alias · session]
    ORG[Organization\norg_unit · seat · seat_holder\n+ seat_version]
    HR[HR\nemployee · pay · leave · docs]
    CRM[CRM\ncustomer · lead · places]
    SAL[Sales / Orders\nsales_order · order_item · credit snapshot]
    FIN[Finance & Books\nbook_* · invoice snapshot]
    INV[Inventory\nbatch · stock_move]
    DIS[Dispatch]
    REG[Regulatory]
    AUD[Audit\nactivity_log · account_event (append-only)]
    INT[Integrations\nzoho · channels · webhooks]
    ANA[Analytics\nscore_month · read models]
  end
  IAM --> ID
  ORG --> ID
  HR --> ID
  IAM -. grants from seats .-> ORG
  SAL --> ORG
  SAL --> CRM
  FIN --> SAL
  INV --> SAL
  DIS --> SAL
  AUD --> IAM
  ANA --> SAL
  LD -. built from .-> IAM
```

**Recommendation on Postgres schemas.** Put only **new** domains in their own schemas: `iam` (already started on staging)
and later `audit`. Do **not** move the 203 existing `public` tables. About 1,040 raw SQL statements name tables without
a schema (document 08 §3; document 04 §4), and only 4 tables are in Drizzle (SCH-01). A move would touch all of them and
buy little. Record domain ownership in a table catalogue (`docs/database-audit/02` §domain grouping) and enforce it in
code review. A table can move later behind a `search_path` once typed access exists.

## 2. Identity: `person` stays the user

| Decision | Reason |
|---|---|
| Keep `public.person` and every existing `person.id` | 256 FKs from 143 tables (DEP, 01 §1); renaming buys nothing |
| `person` keeps only who the person is (name, contact, photo) | Removes the three-owner row (HR-*, AUTHZ-*) |
| Job copies on `person` (`role`, `title`, `channel_id`, `area_id`, `reports_to`) become **derived** | 06 §1: `projectOrg` already treats them as copies, but 66 recursive queries read them as truth (07 §1) |
| Phase-out path: a view `person_job_now` computes them from the seat tree; reads move to the view; the columns are dropped only after `pg_stat_statements` shows no reader | No silent behaviour change |
| `person.active` = "works here" (HR); sign-in ability = `iam.account.status` | Splits the double meaning (ACCOUNTS-TODAY problem 6) |

## 3. IAM

### 3.1 Tables (target, to reconcile with staging)

```sql
create schema if not exists iam;

create table iam.role (
  code        text primary key check (code ~ '^[a-z_]+$'),
  label       text not null,
  admin_only  boolean not null default false,   -- ceo, admin: never granted by a seat
  sort        integer not null default 0
);

create table iam.account (
  id                    bigint generated always as identity primary key,
  person_id             bigint not null unique references public.person (id),
  password_hash         text not null,
  hash_params           text,                    -- AUTH-16: cost stored with the hash
  must_change_password  boolean not null default false,
  password_pending      boolean not null default false,
  failed_logins         integer not null default 0 check (failed_logins >= 0),
  locked_until          timestamptz,
  status                text not null default 'active' check (status in ('active','blocked','closed')),
  status_reason         text,
  last_sign_in_at       timestamptz,
  created_at timestamptz not null default now(), created_by bigint references public.person (id),
  updated_at timestamptz,                         updated_by bigint references public.person (id),
  check (status = 'active' or status_reason is not null)
);

-- Every string that can sign someone in. One live owner per string, enforced by the database.
create table iam.account_login_alias (
  id          bigint generated always as identity primary key,
  account_id  bigint not null references iam.account (id),
  alias       text not null check (alias = lower(btrim(alias)) and alias ~ '^[a-z0-9._@+-]{2,128}$'),
  kind        text not null check (kind in ('email','seat','username')),
  seat_id     bigint references public.seat (id),          -- kind = seat: the seat it came from
  valid_from  timestamptz not null default now(),
  valid_to    timestamptz,
  set_by      bigint references public.person (id),
  end_reason  text,
  check ((kind = 'seat') = (seat_id is not null)),
  check (valid_to is null or valid_to >= valid_from)
);
create unique index account_login_alias_live on iam.account_login_alias (alias) where valid_to is null;
create index account_login_alias_account on iam.account_login_alias (account_id) where valid_to is null;

create table iam.account_role (
  id          bigint generated always as identity primary key,
  account_id  bigint not null references iam.account (id),
  role        text not null references iam.role (code),
  source      text not null check (source in ('seat','admin')),
  seat_id     bigint references public.seat (id),
  granted_at  timestamptz not null default now(), granted_by bigint references public.person (id),
  ended_at    timestamptz,                          ended_by   bigint references public.person (id),
  end_reason  text,
  check ((source = 'seat') = (seat_id is not null)),
  check (ended_at is null or ended_at >= granted_at)
);
create unique index account_role_live on iam.account_role (account_id, role) where ended_at is null;

-- Pairs one account must never hold at the same time (AUTHZ-07, M5, M6 in 04 §7).
create table iam.role_conflict (
  role_a text not null references iam.role (code),
  role_b text not null references iam.role (code),
  reason text not null,
  primary key (role_a, role_b),
  check (role_a < role_b)
);
```

Triggers: refuse a `seat` grant of an `admin_only` role, and refuse a grant that would complete a `role_conflict` pair.

`public.session` gains `account_id` and `role` (the one active role), both nullable during the transition and
`not null` for new sessions after cut-over.

### 3.2 Login resolution (answers AUTH-01, AUTH-02, AUTH-03, AUTH-05, AUTH-13 and the `fin1` collision)

1. Normalise: `lower(btrim(input))`. A bare ID gets no domain appended; it is looked up as typed.
2. Find **one** live row in `iam.account_login_alias` by `alias`. The partial unique index guarantees zero or one
   match. There is no precedence order between seat and email, so ambiguity cannot exist by construction.
3. Check the password against `iam.account`, then status, lock-out, role/workspace and two-step.

A **seat alias moves with the seat.** `fillSeatIn` and `personLeaves` end the outgoing holder's `seat` alias and create
the incoming holder's alias **in the same transaction** as the `seat_holder` row. The string stays the seat's, as it is
today, but the database now proves who owns it at any moment, and history is kept (`valid_from`/`valid_to`).

**Collisions are refused at write time, not resolved at sign-in.** In today's `fin1@2mginc.com` case (seat alias
held by person 5, personal email of person 116), the backfill must **not** guess. The migration produces a
collision report (13 §IAM-3). A person decides each case, for example by giving person 116 a distinct email alias.
Data is changed only by that decision, on Aryan's word, after a backup.

**Cross-company routing** (MC-06, AUTH-03): `bishnoi_control.login_directory (alias primary key, org_id)` replaces
"query `person.email` in every company database". It is derived from each company's live aliases by an idempotent
rebuild plus a write-through on alias changes. An integrity check compares it with the source. A global unique alias
means one string can never route to two companies.

### 3.3 Authorization

Adopt the **session-scoped active role** (full analysis in 04 §7.2):

- `whoIs` reads `session.role` and joins the live grant on every request. A revoked grant ends access at once.
- Switching role issues a **new session token**. Switching into `admin` or `ceo` asks for the password (and two-step)
  again.
- The ~750 TypeScript role checks keep their meaning. About 60 SQL sites, 2 trigger functions and the role-set helpers
  (`peopleIn`, approvers, "the MedRep of an area") move to a `iam.person_role_now` view or to seat-based logic.
  The inventory is M1–M27 in 04 §7.1.
- Separation of duties moves into the data: `sales_order.approved_by <> raised_by`, `pay_change.decided_by <> asked_by`,
  enforced by check or trigger, plus `iam.role_conflict`.
- `activity_log` and `account_event` record `role` and `account_id` (AUTHZ-04, AUTHZ-12, M23).

## 4. Organization and HR (answers HR-01…HR-18, BIZ-01, BIZ-02)

| Change | Why |
|---|---|
| `seat_version (seat_id, valid_from, valid_to, title, unit_id, module, lead, reports_to_seat_id, area_id)` written by the chart editor; `seat` keeps the current row | Past titles, units and reporting lines can't be rebuilt today (06 §6) |
| Exclusion constraint on `seat_holder` (`btree_gist`): no two `holder` periods overlap on one seat | HR-05 / AUTH-13. Requires `btree_gist`, so verify the extension is allowed on the host first |
| One lead seat per unit: partial unique index `(unit_id) where lead and active` | HR-06 |
| `person.title` single writer (the seat). HR's position stays on `employee.position` | HR-01 |
| `projectOrg` stops writing job copies once readers use `person_job_now`. While it still writes, it also clears copies for people with no seat | HR-04, AUTHZ-02 |
| `ensureRecords` only creates employee records explicitly, never as a side effect of viewing a page | HR-03 |
| `employee.company` read-only in the HR API unless explicitly changed; GPI tag preserved | MC-03 |

## 5. Sales attribution and documents (deliberate snapshots)

| Change | Why |
|---|---|
| `sales_order.credit_seat_id` and `credit_person_id` frozen when the order is placed, from **one** function used by both the trigger and `fillOrderSeats` | BIZ-01, HR-02: two rules, and credit follows today's holder |
| Reports read the frozen credit. "Credit to today's holder" becomes an explicit, separately named report if the business wants it | BIZ-02 |
| `invoice_snapshot` (buyer name, address, TIN, seller name, terms) written once at issue | BIZ-05 (BIR) |
| Ledger accounts referenced by `book_account.id`, not by name; name kept as a display snapshot | DEP-09 |
| Remaining 26 `integer` money columns → `bigint` centavos; `numeric(18,2)` centavo columns corrected | DEP-08 |

## 6. Platform

| Change | Answers |
|---|---|
| Migration runner: `pg_advisory_lock` around the run, a checksum column on `schema_migration`, refuse edited files | DEP-17, MC-08, PERF-11 |
| Indexes on the FK columns that are used in filters and joins (start with the hot list in 08 §17, 07 §5), built `concurrently`, outside migrations that run at start | DEP-01, PERF-09 |
| `statement_timeout`, `idle_in_transaction_session_timeout` per pool; map 23505, 23514, 40P01 and 40001 to 409 or retry | PERF-06, PERF-07 |
| Move desk share-out off the request path (a queue or a timer with a single leader) and fix the lock order | PERF-01, PERF-02 |
| Recursive queries get `cycle` clauses (PG14+ `CYCLE … SET`) | DEP-03, PERF-14 |
| Session purge job; retention or partitioning for `activity_log`, `notification`, `order_event` | PERF-10 |
| Control panel: second factor and IP restriction; never echo a new password | MC-01 |
| Staging: separate `SECRETS_KEY`, bucket and `CHANNEL_JOBS=off`; neutralise sessions and channel tokens after each restore | MC-02 |

## 7. What is intentionally **not** normalised

- Order and invoice copies of buyer and seller details (legal snapshot).
- `score_month` (the frozen monthly scorecard).
- `order_step` and `order_event` beside `sales_order` stamps. Keep the event log, and reduce the 18 stamp columns only
  after every reader is moved (DEP-05). This is low priority.
- `person` job copies until the readers move (section 2). Dropping them earlier would break 66 recursive queries.
