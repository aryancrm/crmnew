# Bishnoi One · Database architecture audit · Complete

Audited code: `origin/main` @ `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`. Written on branch `hr` @ `635b68e4`. 2 Dec 2026. Read-only audit.

This file is documents 00 to 13 in order, unchanged, so an external architect can review the system without the repository.

## Contents

1. Bishnoi One · Database architecture audit · Executive summary (00-EXECUTIVE-SUMMARY.md)
2. 01 - Database schema (reconstructed) (01-DATABASE-SCHEMA.md)
3. 02 - Table dependencies and structural findings (02-TABLE-DEPENDENCIES.md)
4. 03 · Authentication flow (read-only audit) (03-AUTHENTICATION-FLOW.md)
5. 04 — Identity, access and authorization (IAM) audit (04-IAM-AND-AUTHORIZATION.md)
6. 05 · Multi-company architecture (Bishnoi One) (05-MULTI-COMPANY-ARCHITECTURE.md)
7. 06 · HR and organization: database architecture audit (06-HR-AND-ORGANIZATION.md)
8. 07 · Business modules and how they hang on people, seats and the org tree (07-BUSINESS-MODULES.md)
9. 08 · Backend structure and performance (read-only audit) (08-BACKEND-AND-PERFORMANCE.md)
10. 09 · Security and data integrity (read-only audit) (09-SECURITY-AND-INTEGRITY.md)
11. 10 · Migration strategy (10-MIGRATION-STRATEGY.md)
12. 11 · Proposed architecture (11-PROPOSED-ARCHITECTURE.md)
13. 12 · Unresolved questions (12-UNRESOLVED-QUESTIONS.md)
14. 13 · Required read-only SQL (13-REQUIRED-READONLY-SQL.md)

<!-- ===== 00-EXECUTIVE-SUMMARY.md ===== -->

# Bishnoi One · Database architecture audit · Executive summary

| | |
|---|---|
| Audited code | `origin/main` at **`e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`** (production line; 190 migrations). Exported read-only to a scratch folder. |
| Documents written on | branch `hr` at `635b68e4e2fe580e96417bce06d0321d6b94ae52`. That branch is 2 migrations behind main (`0189_bigint_money`, `0190_finance_automations`), so main was audited instead. |
| Date | 2 Dec 2026 |
| Method | Static reading of every migration, the API (`apps/api/src`, about 100k lines), the scripts and the web client. The schema was rebuilt by replaying the 190 migrations' SQL text. No database was opened, nothing was run, no source was changed. |
| Live state | Taken from the brief only (**Observed**). Every fact that needs the live database has a query in document 13. |

## Evidence labels used throughout

- **Verified**: read in the code at the commit above, with `file:line`.
- **Observed**: stated in the brief about production or staging (backups, restores, the `iam` schema, the 203/492 counts).
- **Proposed**: documents 10 and 11 only.
- **Assumption / Unverified**: marked where used. Each has a query in 13 or a question in 12.

## The system in numbers (Verified; reconciled with the Observed counts)

| | |
|---|---|
| Tables per company database (`public`) | **203**, matching live. The rebuild has 2,344 columns, of which 160 are identity columns. |
| Foreign keys | **492**, matching live. 491 are `NO ACTION`, 1 is `SET NULL`, **none cascade**. |
| FKs pointing at `person` | 256, from 143 tables |
| FKs pointing at `employee` | 0 |
| FKs pointing at `seat` | 19 |
| FKs with no supporting index | **311** of 492 (doc 02 App. A) |
| Check constraints / explicit indexes / views / functions / triggers | 389 / 239 / 4 / 20 / 9 |
| Tables defined in Drizzle | 4 of 203. Everything else is raw SQL; about 2,146 `rows<T>` calls assert their own types. |
| Role checks in the API | 436 `me.role` reads, 286 `allow()` calls, 163 role literals, 102 SQL lines filtering on a role, role logic inside 2 trigger functions |
| `iam` schema in the repository | **None, on any branch.** The staging `iam.*` objects are Observed / Unverified. |

## The ten findings that matter most

| # | Finding | Severity | Docs |
|---|---|---|---|
| 1 | **Sign-in strings are not unique.** A seat's login (`fin1`) and a person's email (`fin1@2mginc.com`) share one space with no database rule. The seat silently wins. **`fin1@2mginc.com` resolves to person 5**, the seat holder in force today. Person 116 can never sign in with it while person 5 holds the seat. Wrong passwords meant for 116 lock out and are logged against person 5. The Admin's reset screen can show 116 a login that signs in someone else. | High | 03 §9, AUTH-01/02/04/05, SEC-08 |
| 2 | **One `person` row has three owners.** Identity (HR), credentials (Admin) and the job are all on one row. The job part (`role`, `title`, `channel_id`, `area_id`, `reports_to`) is copied from the seat tree by `projectOrg` every 15 minutes and on each chart change, yet read as truth in 66 recursive queries. HR edits to `title` are overwritten. People with no seat keep stale role, area and boss, and with them their access. | High | 06 HR-01/04, 04 AUTHZ-02, 07 §1 |
| 3 | **Single role per person is built into code and data.** The role is a CHECK list repeated across migrations on `person.role` and `seat.module`, read through `me.role`, and is the basis of separation of duties: placer vs approver, HR asks vs CEO approves. Allowing a *union* of roles would quietly widen access. Only a **session-scoped active role**, plus data-level SoD rules, is safe. | High | 04 §7, DEP-06 |
| 4 | **Sales credit is not a historical fact.** Two different rules (a trigger and a start-up backfill) pick an order's seat. Most reports credit **today's** seat holder, so moving a person re-states closed months. Invoices don't copy the buyer's name, address or TIN when issued, which is a BIR risk. | High | 06 HR-02, 07 BIZ-01/02/05 |
| 5 | **Shared desk password and wrong attribution.** One password opens the Management, Finance and Dispatch screens, and the caller picks which. Their actions are recorded against the assigned person or the lead seat, not the human who acted. | High | 09 SEC-01/02, 04 AUTHZ-04 |
| 6 | **Concentrated power with no second approval.** HR alone can grant Finance or Management by seating someone, including themselves. An Admin can reset the CEO's or another Admin's password or email and act as them. Since 1 Dec the Admin reads pay records while only viewing. Nothing protects the last Admin from being marked as left. | High / Medium | 09 SEC-03/04, 04 AUTHZ-01/03 |
| 7 | **Control panel is a master key.** It is on the public site, password-only (the second factor was removed), can reset any company's Admin, shows the new password in its reply, and prints its setup key in the server log. | High | 05 MC-01, 09 SEC-07 |
| 8 | **Staging may touch production systems.** The restored databases hold sealed channel tokens, mailbox credentials, sessions and file keys. If staging shares `SECRETS_KEY` or the bucket, or doesn't set `CHANNEL_JOBS=off`, it can read real mailboxes and pages and production files. | High (conditional) | 05 MC-02 |
| 9 | **Request path does heavy, deadlock-prone work.** Every successful POST reshuffles all desk queues, taking row locks in opposite orders in two functions, with no deadlock retry. Each company has a 10-connection pool with no statement or idle timeouts. All jobs and counters assume a single process. | High / Medium | 08 PERF-01/02/06/11 |
| 10 | **Schema hygiene.** 311 FKs have no index. Ledger accounts are linked by **name text**. 26 money columns are still `integer`. The migration runner has no lock and no checksum, after four manual renumberings. Recursive trees have no cycle guard. HR's API silently re-tags GPI employees as 2MG. | Medium | 02 DEP-01/09/08/17/03, 05 MC-03/08 |

Good practice found and worth keeping:

- no cascading deletes;
- gapless document numbers assigned inside the transaction;
- a database check that stock never goes below zero;
- no unsafe SQL (52 `sql.raw` uses, all from constants);
- hashed session tokens scoped to their company database;
- an append-only trigger on `activity_log`;
- integrity checks and a 130-person scale test.

## Readiness for the overhaul

| Domain split | Feasible now? | Precondition |
|---|---|---|
| Identity (`person` kept) | Yes | Move job copies behind a view before dropping them |
| IAM (`iam` schema) | Yes. Started on staging | One-way sync trigger to stop credential drift; collision decisions; shadow sign-in |
| Organization / HR | Partly | Seat history table; holder-overlap constraint, after cleaning existing overlaps |
| CRM, Finance, Inventory, Dispatch, Regulatory | Logical ownership yes; physical schema move **no** | About 1,040 unqualified raw SQL statements; only 4 typed tables |
| Audit | Yes | Add role and account to `activity_log`; block TRUNCATE; give it a separate owner |
| Integrations, Analytics | Yes, as read models | Frozen attribution first (finding 4) |

**Recommended path** (document 10): verify, platform safety, IAM shadow sync, login aliases with human collision
decisions, shadow sign-in, per-company cut-over behind a flag, seat grants with session role, multi-role, then contract.
Indexes, snapshots, security quick wins, org history and money types run as parallel tracks.

Every phase keeps the following and has a way back until the final contract step:

- existing person and employee IDs;
- password hashes, byte for byte;
- every login string's current owner;
- each person's effective role.

## Do first (no schema change needed)

1. Run document 13 §IAM, §AUTH and §SCHEMA Q6 on staging, then production, read-only.
2. Confirm staging isolation (E7 in document 12) before anyone signs in on staging.
3. Answer the blocking decisions in document 12: A3, A5, A7, B1, C1 and C8.
4. Put a second factor back on the control panel, and stop echoing new passwords.

## Document map

| Doc | Contents |
|---|---|
| 01 | Full rebuilt schema: every table, column, constraint and index; how migrations run |
| 02 | FK dependency map, ERDs, cycles, cascade risk, unindexed FKs, normalisation |
| 03 | Sign-in lifecycle, sequence diagrams, the `fin1` collision |
| 04 | Roles, `allow()`, scopes, approvals, multi-role readiness (M1–M27) |
| 05 | Multi-company registry, routing, pools, isolation, identifier scope |
| 06 | Org units, seats, holders, employees, projection, attribution, responsibility matrix |
| 07 | Business modules × identity/org dependencies |
| 08 | Backend structure and performance |
| 09 | Security and integrity |
| 10 | Phased, backward-compatible migration strategy |
| 11 | Proposed target architecture (IAM DDL, login resolution, org history, snapshots) |
| 12 | Unresolved questions, de-duplicated and marked |
| 13 | All read-only verification SQL |
| DATABASE-AUDIT-COMPLETE | Everything above in one file, for an external architect |


---

<!-- ===== 01-DATABASE-SCHEMA.md ===== -->

# 01 - Database schema (reconstructed)

Part of the read-only database architecture audit of Bishnoi One. Written 2 December 2026.

| Item | Value |
|---|---|
| Audited code | `origin/main`, commit `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`, exported snapshot (not the working copy) |
| Source of truth read | `apps/api/migrations/*.sql` (190 files, `0001_people.sql` to `0190_finance_automations.sql`), `apps/api/src/db/migrate.ts`, `apps/api/src/db/data-steps.ts`, `apps/api/src/db/schema.ts`, `apps/api/migrations-control/*.sql` (2 files) |
| Method | A throwaway parser (Python, reads text only) split every file into statements (respecting quotes, `$$` bodies and comments), then replayed them in file-name order against an in-memory model: `create table [if not exists]`, `alter table` (add/drop/rename column, alter column type/default/not null, add/drop constraint), `drop table`, `create [unique] index [if not exists]`, `drop index`, views, functions, triggers, and the four `do $$` blocks (three drop CHECK constraints found by text pattern; the fourth only deletes data). Postgres default constraint names (`<table>_<col>_fkey`, `_key`, `_check`, `_pkey`, numbered on clash) were reproduced so that later `drop constraint` statements could be matched. |
| Result of the replay | Every `drop constraint`, `drop index` and `alter column` found its target, except one `drop constraint if exists seat_works_medrep` (`0163_seat_office_or_field.sql:36`), which is a no-op by design (it makes the file safe to run again). No statement was left unparsed. |
| Not done | No database was started or connected to. Nothing was run. |

**Evidence labels used in this audit.** *Verified* = read in the code at the given file and line. *Observed* = a live fact stated to the auditor, not checked here. *Proposed* = the auditor's recommendation. *Assumption* = taken as true without proof. *Unverified* = could not be checked from the code.

## Limits of text parsing

- Data statements (`insert`, `update`, `delete`) were not executed, so row contents (settings, counters, seeded holidays, tax rates) are not described. Only their effect on structure is (none).
- Constraint names are reconstructed. Where a migration wrote the constraint name, it is exact. Where Postgres chose the name, it is the name Postgres would choose by its documented rule; the fact that all later `drop constraint` statements (57 drops) matched supports this, but the live names should still be checked with query Q4 below.
- CHECK constraints dropped by the `do $$` blocks in `0051_file_store.sql:17` and `0129_field_work.sql:55` and `:327` were matched by turning their `like` patterns into text searches on the stored expression. Six constraints matched (listed in section 3). Postgres matches the same patterns against `pg_get_constraintdef`, whose text differs (`= ANY (ARRAY[...])`), so this is an *Assumption* with good support, not a proof.
- Column types are shown as written (`timestamptz`, `numeric(14, 6)`). Postgres shows `timestamp with time zone`, `numeric(14,6)`.
- Views and function bodies are summarised, not reproduced.
- A database that ran a migration under its old file name (see `RENAMED` in `migrate.ts:15-31`) or that ran migrations from another branch before they were renumbered may differ. Files written with `if not exists` (0167, 0179, 0187, 0190) were made safe for that case; others were not.
- The Drizzle file `apps/api/src/db/schema.ts` describes only 4 of the 203 tables (`channel`, `area`, `person`, `session`) and only some of their columns; it was not used as a source.

## 1. Summary counts

Counts for one company database, `public` schema, after all 190 migrations plus the bookkeeping table made by `migrate.ts`.

| Object | Count | Note |
|---|---:|---|
| Tables | 203 | 203 `create table` statements in migrations (8 of them `if not exists`), minus `incoming` (made in `0002_inventory.sql`, dropped in `0003_purchasing.sql:12`), plus `schema_migration` (made by `migrate.ts:35`). Two `create temporary table` statements in `0177_delete_test_items.sql` are dropped at commit and not counted. |
| Columns | 2344 | 160 are `generated always as identity` |
| Primary keys | 202 | Every table has one except `book_ledger` |
| Foreign keys | 492 | 491 `on delete no action` (the default), 1 `on delete set null`, 0 `cascade`. 256 point at `person` |
| Unique constraints | 61 | plus 48 unique indexes = 109 uniqueness rules |
| CHECK constraints | 389 | not counting NOT NULL (which Postgres 17 does not store in `pg_constraint`) |
| Indexes created by `create index` | 239 | 48 unique, 95 partial (`where ...`), 24 on an expression |
| Indexes in total (as `pg_indexes` will show) | 502 | 239 explicit + 202 for primary keys + 61 for unique constraints |
| Views | 4 | `sale_invoice`, `book_entry`, `book_entry_calc`, `crm_entry` |
| Functions | 20 | all in `public`, PL/pgSQL or SQL |
| Triggers | 9 | all row-level |
| Sequences | 0 explicit | each identity column owns one implicit sequence (Postgres creates them) |
| Extensions, enum types, domains, schemas | 0 | none created; enumerations are `text` columns with CHECK lists |

### Reconciliation with the live databases (*Observed*)

The live fact given to the auditor is: each company database has **203 tables and 492 foreign keys** in `public`.

- Tables: the reconstruction gives **203**, an exact match. The 203 are 202 tables made by migrations plus `schema_migration`.
- Foreign keys: the reconstruction gives **492**, an exact match.
- This suggests that no table or foreign key was added by hand on the live servers and none is missing. It is an *Assumption*: equal totals do not prove equal names, columns or definitions; queries Q1 to Q6 in section 9 prove it.
- `person` is referenced by 256 foreign keys. The figure of "about 255" quoted to the auditor matches if the self-reference `person.reports_to` is left out: 255 from other tables, from 143 distinct tables.
- The control database (`bishnoi_control`, `apps/api/migrations-control/`) is separate: 4 tables (`company`, `control_person`, `control_session`, `control_event`) plus its own `schema_migration`, 3 foreign keys, 1 index. It is described in section 7.

## 2. How migrations run (*Verified*, `apps/api/src/db/migrate.ts`)

| Aspect | Behaviour | Where |
|---|---|---|
| Tracking table | `schema_migration (name text primary key, applied_at timestamptz not null default now())`, made with `create table if not exists` on every start | `migrate.ts:34-36` |
| Order | Every `*.sql` file in the folder, sorted by file name (plain string sort). The four-digit prefix makes this the numeric order up to 9999 | `migrate.ts:46-48` |
| Once only | A file whose name is in `schema_migration` is skipped. There is no checksum: a file edited after it ran is not run again and the change is silently missed on that database | `migrate.ts:41-45,51` |
| Renamed files | `RENAMED` maps 11 old names to new ones (branches had used the same numbers). On start, an old name in `schema_migration` is changed to the new one unless the new one is there already, so nothing runs twice | `migrate.ts:15-31,37-40` |
| Statements | A file is cut at the marker `--> statement-breakpoint`; parts that are only comments are dropped; each part runs with `tx.execute(sql.raw(...))`. Every part in the 190 files holds exactly one statement (checked) | `migrate.ts:9,52-55` |
| Transactions | One transaction per file: all its statements and the `insert into schema_migration` commit together or not at all | `migrate.ts:56-59` |
| Failure | The error is not caught in `migrate()`. The file's transaction rolls back, later files do not run, and the error goes up to `readyCompany` (`companies/start.ts:84`). For the first ("home") company this stops the server (`server.ts:39`, and `companies/registry.ts:221` re-throws for the home database). For any other company the server keeps running, the company is marked broken and its people are refused (`companies/registry.ts:217-224`) | as cited |
| Concurrency | No advisory lock. Two processes starting together could both try the same file; the second would fail on the `schema_migration` primary key (or on a duplicate object) and its transaction would roll back. Safe for data, but it stops that process | `migrate.ts:33-63` |
| Per company | With `COMPANIES=on`, `migrate()` runs on every company database at start (`companies/start.ts:84`), and on a new company's database when it is added (`companies/registry.ts:325`). The control database runs the separate folder `migrations-control` (`companies/registry.ts:187`) | as cited |
| Down migrations | None. There is no way back except a new file | - |

### Data steps (*Verified*, `apps/api/src/db/data-steps.ts`)

- One-time changes to data (not structure), run after the migrations on every start by `runDataSteps` (`companies/start.ts:98`).
- Recorded in table `data_step` (made by `0179_data_steps.sql:6`): `name` primary key, `outcome` (`done` or `failed: ...`), `log`, `ran_at`.
- A step marked `done` never runs again. A failed step is recorded with its message and is tried again at the next start; a failure never stops the server (`data-steps.ts:98-108`).
- Six steps exist (`data-steps.ts:22-88`): `2026-11-28 hq-phase1` (deletes old organisation boxes and six people with no seat), `2026-11-30 follow-the-map`, `2026-12-01 places-given`, `2026-12-01 demo-for-the-ceo`, `2026-12-01 december-person-targets`, `2026-12-01 demo-for-the-ceo beside orders`. The last three write demonstration data into the live company database (see DEP findings in document 02).
- Each step runs on its own; there is no transaction around a whole step unless the step opens one itself (two of them do: `data-steps.ts:48,77`).

## 3. Structural history worth knowing

These are the places where the final shape differs from what the first migration of a table says.

**Tables dropped**

- `incoming`: made in `0002_inventory.sql`, dropped at `0003_purchasing.sql:12`.

**Indexes dropped**

- `visit_once` on `visit` (person_id, customer_id, day): made at `0039_leave_and_visits.sql:50`, dropped at `0129_field_work.sql:71`.
- `hr_form_once` on `hr_form` (person_id, kind, day): made at `0043_hr_forms.sql:26`, dropped at `0154_leave_and_forms_rules.sql:98`.

**CHECK constraints dropped by pattern inside `do $$` blocks**

- `field_expense.field_expense_check1` (`kind = 'fare' or receipt_data is not null`, made by Postgres-chosen or written name) dropped by the block at `0051_file_store.sql:17`.
- `visit.visit_status_check` (`status in ('planned', 'done', 'skipped')`, made by Postgres-chosen or written name) dropped by the block at `0129_field_work.sql:55`.
- `field_expense.field_expense_amount_check` (`amount > 0`, made by Postgres-chosen or written name) dropped by the block at `0129_field_work.sql:327`.
- `field_expense.field_expense_status_check` (`status in ('pending', 'approved', 'sent_back')`, made by Postgres-chosen or written name) dropped by the block at `0129_field_work.sql:327`.
- `field_expense.field_expense_check` (`kind <> 'other' or note is not null`, made by Postgres-chosen or written name) dropped by the block at `0129_field_work.sql:327`.
- `field_expense.field_expense_receipt` (`kind = 'fare' or receipt_data is not null or receipt_key is not null`, made by Postgres-chosen or written name) dropped by the block at `0129_field_work.sql:327`.

**Constraints replaced again and again** (dropped and re-added with a longer list; the final text is in the catalog)

| Table | Constraint | Times replaced | Final version at |
|---|---|---:|---|
| `hr_event` | `hr_event_kind_check` | 5 | `0160_hr_documents.sql:49` |
| `person` | `person_role_check` | 4 | `0068_regulatory.sql:7` |
| `payment` | `payment_method_check` | 4 | `0099_deductions.sql:9` |
| `order_file` | `order_file_kind_check` | 3 | `0169_order_papers_to_customer.sql:8` |
| `seat` | `seat_module_check` | 3 | `0068_regulatory.sql:13` |
| `payment` | `payment_deduction_kind_check` | 2 | `0168_finance_uat_capture.sql:15` |
| `lead_file` | `lead_file_kind_check` | 2 | `0048_pap_cases.sql:20` |
| `attendance` | `attendance_in_source_check` | 2 | `0153_timekeeping_import.sql:86` |
| `attendance` | `attendance_out_source_check` | 2 | `0153_timekeeping_import.sql:91` |
| `person_leave` | `person_leave_status_check` | 2 | `0154_leave_and_forms_rules.sql:45` |
| `customer_file` | `customer_file_kind_check` | 2 | `0169_order_papers_to_customer.sql:14` |
| `stock_move` | `stock_move_kind_check` | 1 | `0097_samples.sql:11` |
| `sales_order` | `sales_order_status_check` | 1 | `0012_finance.sql:9` |
| `sales_order` | `sales_order_no_proof_reason_check` | 1 | `0084_order_source.sql:11` |
| `sales_order` | `sales_order_invoice_from_check` | 1 | `0159_company_codes.sql:15` |
| `invoice` | `invoice_invoice_from_check` | 1 | `0159_company_codes.sql:17` |
| `refund` | `refund_method_check` | 1 | `0092_customer_credit.sql:16` |
| `order_pick` | `order_pick_order_item_id_fkey` | 1 | `0131_pick_survives_revise.sql:9` |
| `lead` | `lead_source_check` | 1 | `0016_websites.sql:15` |
| `channel_account` | `channel_account_kind_check` | 1 | `0016_websites.sql:7` |
| `web_order` | `web_order_push_status_check` | 1 | `0121_web_letter.sql:9` |
| `visit` | `visit_status_check` | 1 | dropped, not re-added |
| `field_expense` | `field_expense_check1` | 1 | dropped, not re-added |
| `field_expense` | `field_expense_amount_check` | 1 | dropped, not re-added |
| `field_expense` | `field_expense_status_check` | 1 | dropped, not re-added |
| `field_expense` | `field_expense_check` | 1 | dropped, not re-added |
| `field_expense` | `field_expense_receipt` | 1 | `0129_field_work.sql:348` |
| `hr_form` | `hr_form_kind_check` | 1 | `0154_leave_and_forms_rules.sql:64` |
| `hr_form` | `hr_form_status_check` | 1 | `0154_leave_and_forms_rules.sql:69` |
| `hr_form` | `hr_form_check` | 1 | dropped, not re-added |
| `sales_return` | `sales_return_status_check` | 1 | `0091_returns_hub_way.sql:7` |
| `sales_return_line` | `sales_return_line_outcome_check` | 1 | `0091_returns_hub_way.sql:19` |
| `score_month` | `score_month_pkey` | 1 | `0130_field_and_lead_cards.sql:5` |
| `book_doc` | `book_doc_kind_check` | 1 | `0077_ledger.sql:25` |
| `desk_shift` | `desk_shift_desk_check` | 1 | `0110_desk_screens.sql:9` |
| `order_assignment` | `order_assignment_desk_check` | 1 | `0110_desk_screens.sql:13` |
| `order_check` | `order_check_check_key_check` | 1 | `0117_finance_checks.sql:7` |

**Column types changed after creation**

| Table.column | Change |
|---|---|
| `batch.unit_cost` | type integer->bigint (0189_bigint_money.sql) |
| `stock_move.unit_cost` | type integer->bigint (0189_bigint_money.sql) |
| `purchase.goods_total` | type integer->bigint (0189_bigint_money.sql) |
| `purchase.extras_total` | type integer->bigint (0189_bigint_money.sql) |
| `purchase_line.goods` | type integer->bigint (0189_bigint_money.sql) |
| `purchase_line.extras` | type integer->bigint (0189_bigint_money.sql) |
| `purchase_line.landed_unit` | type integer->bigint (0189_bigint_money.sql) |
| `purchase_cost.amount` | type integer->bigint (0189_bigint_money.sql) |
| `customer.credit_limit` | type integer->bigint (0189_bigint_money.sql) |
| `sales_order.total` | type integer->bigint (0189_bigint_money.sql) |
| `sales_order.delivery_fee` | type integer->bigint (0189_bigint_money.sql) |
| `sales_order.points_used` | type integer->bigint (0189_bigint_money.sql) |
| `sales_order.cod_collected` | type integer->bigint (0189_bigint_money.sql) |
| `sales_order.gl_amount` | type integer->bigint (0189_bigint_money.sql) |
| `order_item.list_price` | type integer->bigint (0189_bigint_money.sql) |
| `order_item.unit_price` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.total` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.vatable` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.vat` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.exempt` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.zero_rated` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.paid` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.refunded` | type integer->bigint (0189_bigint_money.sql) |
| `invoice.credited` | type integer->bigint (0189_bigint_money.sql) |
| `payment.amount` | type integer->bigint (0189_bigint_money.sql) |
| `payment.bank_charges` | type integer->bigint (0189_bigint_money.sql) |
| `refund.amount` | type integer->bigint (0189_bigint_money.sql) |
| `order_pick.unit_cost` | type integer->bigint (0189_bigint_money.sql) |
| `lead.gl_amount` | type integer->bigint (0189_bigint_money.sql) |
| `lead.points_to_use` | type integer->bigint (0189_bigint_money.sql) |
| `sales_return.credit` | type integer->bigint (0189_bigint_money.sql) |
| `batch_cost_change.was` | type integer->bigint (0189_bigint_money.sql) |
| `batch_cost_change.now` | type integer->bigint (0189_bigint_money.sql) |
| `gl_money_mark.amount` | type integer->bigint (0189_bigint_money.sql) |

**Nullability or default changed after creation**

| Table.column | Change |
|---|---|
| `person.email` | drop not null (0027_seat_logins.sql) |
| `person.password_pending` | default set (0142_own_passwords.sql) |
| `sales_order.status_since` | default set (0023_step_times.sql) |
| `sales_order.status_since` | set not null (0023_step_times.sql) |
| `order_file.data` | drop not null (0051_file_store.sql) |
| `order_pick.order_item_id` | drop not null (0131_pick_survives_revise.sql) |
| `lead.created_by` | drop not null (0015_conversations.sql) |
| `lead_file.data` | drop not null (0051_file_store.sql) |
| `lead_file.by_person` | drop not null (0015_conversations.sql) |
| `lead_event.by_person` | drop not null (0015_conversations.sql) |
| `seat_request.module` | drop not null (0031_region_and_area_requests.sql) |
| `work_schedule.days` | default set (0035_company_hours.sql) |
| `work_schedule.starts` | default set (0035_company_hours.sql) |
| `work_schedule.ends` | default set (0035_company_hours.sql) |
| `work_schedule.grace_minutes` | default set (0035_company_hours.sql) |
| `field_expense.kind` | drop not null (0129_field_work.sql) |
| `account_call.customer_id` | drop not null (0103_sales_calls_performance.sql) |
| `book_doc.company` | default set (0168_finance_uat_capture.sql) |
| `offer.ends_on` | drop not null (0087_offers_open_ended.sql) |

## 4. Table catalog by domain

For each table: where it was made, its primary key, how many foreign keys point at it ("in") and out of it ("out"), then its columns. In the column table, **Null** is `no` when the column is NOT NULL; **Keys** shows PK, FK target (with the ON DELETE action when it is not the default NO ACTION), and single-column UNIQUE; **Added** is filled only when the column came in a later file than the table. Multi-column keys, CHECK constraints and indexes follow each column table. File references are `file:line` in `apps/api/migrations/`.

Domains (the grouping is the auditor's, by table purpose):

- [Identity and authentication](#41-identity-and-authentication) (9 tables)
- [Organisation and HR](#42-organisation-and-hr) (28 tables)
- [Payroll](#43-payroll) (10 tables)
- [CRM and customers](#44-crm-and-customers) (20 tables)
- [Orders and sales](#45-orders-and-sales) (24 tables)
- [Finance (CRM invoices and money)](#46-finance-crm-invoices-and-money) (8 tables)
- [Books (accounting ledger) and tax](#47-books-accounting-ledger-and-tax) (19 tables)
- [Inventory and purchasing](#48-inventory-and-purchasing) (18 tables)
- [Dispatch](#49-dispatch) (1 tables)
- [Regulatory](#410-regulatory) (3 tables)
- [Online sales, websites and inbox](#411-online-sales-websites-and-inbox) (20 tables)
- [Field work (MedRep)](#412-field-work-medrep) (16 tables)
- [Tenders](#413-tenders) (13 tables)
- [Notifications and messages](#414-notifications-and-messages) (4 tables)
- [Legacy imports (Zoho history)](#415-legacy-imports-zoho-history) (6 tables)
- [Audit and logs](#416-audit-and-logs) (1 tables)
- [Settings and system](#417-settings-and-system) (3 tables)

### 4.1 Identity and authentication

#### `person`

Made at `0001_people.sql:23` · PK `id` · 27 columns · FKs in: 256 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| email | text |  |  |  |  |
| phone | text |  |  |  |  |
| title | text |  |  |  |  |
| role | text | no |  |  |  |
| channel_id | bigint |  |  | FK→channel |  |
| area_id | bigint |  |  | FK→area |  |
| reports_to | bigint |  |  | FK→person |  |
| password_hash | text | no |  |  |  |
| must_change_password | boolean | no | false |  |  |
| failed_logins | integer | no | 0 |  |  |
| locked_until | timestamptz |  |  |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |
| schedule_id | bigint |  |  | FK→work_schedule | 0034_work_hours_attendance.sql:24 |
| last_sign_in_at | timestamptz |  |  |  | 0038_person_last_sign_in.sql:3 |
| approves | text[] |  |  |  | 0094_approval_scope.sql:4 |
| pin_hash | text |  |  |  | 0141_person_pin.sql:5 |
| pin_set_at | timestamptz |  |  |  | 0141_person_pin.sql:6 |
| pin_failed | integer | no | 0 |  | 0141_person_pin.sql:7 |
| pin_locked_until | timestamptz |  |  |  | 0141_person_pin.sql:8 |
| password_pending | boolean | no | false |  | 0142_own_passwords.sql:5 |
| first_name | text |  |  |  | 0143_profile_and_two_step.sql:6 |
| middle_name | text |  |  |  | 0143_profile_and_two_step.sql:7 |
| last_name | text |  |  |  | 0143_profile_and_two_step.sql:8 |
| name_suffix | text |  |  |  | 0143_profile_and_two_step.sql:9 |

- CHECK `person_check`: `reports_to is null or reports_to <> id` - `0001_people.sql:23`
- CHECK `person_role_check`: `role in ('medrep', 'team_lead', 'manager', 'management', 'finance', 'dispatch', 'inventory', 'ceo', 'online', 'admin', 'hr', 'staff', 'regulatory')` - `0068_regulatory.sql:7`
- UNIQUE INDEX `person_email_once` (lower(email)) - `0001_people.sql:44`
- INDEX `person_reports_to` (reports_to) - `0001_people.sql:46`
- INDEX `person_area` (area_id) - `0001_people.sql:48`

#### `session`

Made at `0001_people.sql:52` · PK `id` · 11 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| token_hash | text | no |  | UQ |  |
| person_id | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| last_seen_at | timestamptz | no | now() |  |  |
| expires_at | timestamptz | no |  |  |  |
| viewed_by | bigint |  |  | FK→person | 0029_requests_and_viewing.sql:28 |
| desk | text |  |  |  | 0110_desk_screens.sql:5 |
| workspace | text |  |  |  | 0140_session_workspace.sql:3 |
| acting_since | timestamptz |  |  |  | 0187_acting_and_activity_log.sql:5 |
| acting_seen | timestamptz |  |  |  | 0187_acting_and_activity_log.sql:7 |

- CHECK `session_desk_check`: `desk in ('management', 'finance', 'dispatch')` - `0110_desk_screens.sql:5`
- INDEX `session_person` (person_id) - `0001_people.sql:61`

#### `person_photo`

Made at `0143_profile_and_two_step.sql:12` · PK `id` · 8 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| store_key | text |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| archived_at | timestamptz |  |  |  |  |

- CHECK `person_photo_has_bytes`: `data is not null or store_key is not null` - `0143_profile_and_two_step.sql:12`
- UNIQUE INDEX `person_photo_one_shown` (person_id) where archived_at is null - `0143_profile_and_two_step.sql:24`

#### `person_two_step`

Made at `0143_profile_and_two_step.sql:26` · PK `person_id` · 9 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | PK FK→person |  |
| secret | text |  |  |  |  |
| pending | text |  |  |  |  |
| pending_at | timestamptz |  |  |  |  |
| on_at | timestamptz |  |  |  |  |
| recovery | text[] | no | '{}' |  |  |
| last_step | bigint |  |  |  |  |
| failed | integer | no | 0 |  |  |
| locked_until | timestamptz |  |  |  |  |

- CHECK `person_two_step_on_has_secret`: `on_at is null or secret is not null` - `0143_profile_and_two_step.sql:26`

#### `sign_in_ticket`

Made at `0143_profile_and_two_step.sql:44` · PK `token_hash` · 5 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| token_hash | text | no |  | PK |  |
| person_id | bigint | no |  | FK→person |  |
| password_hash | text | no |  |  |  |
| workspace | text |  |  |  |  |
| expires_at | timestamptz | no |  |  |  |

- INDEX `sign_in_ticket_person` (person_id) - `0143_profile_and_two_step.sql:53`

#### `account_event`

Made at `0143_profile_and_two_step.sql:56` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| by_person | bigint |  |  | FK→person |  |
| kind | text | no |  |  |  |
| detail | text |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |

- INDEX `account_event_person` (person_id, id desc) - `0143_profile_and_two_step.sql:65`

#### `sign_up`

Made at `0144_sign_ups.sql:4` · PK `id` · 20 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| first_name | text | no |  |  |  |
| middle_name | text |  |  |  |  |
| last_name | text | no |  |  |  |
| name_suffix | text |  |  |  |  |
| email | text | no |  |  |  |
| phone | text | no |  |  |  |
| department | text | no |  |  |  |
| status | text | no | 'pending' |  |  |
| created_at | timestamptz | no | now() |  |  |
| decided_at | timestamptz |  |  |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decline_reason | text |  |  |  |  |
| person_id | bigint |  |  | UQ FK→person |  |
| link_hash | text |  |  | UQ |  |
| link_password | text |  |  |  |  |
| link_expires_at | timestamptz |  |  |  |  |
| link_used_at | timestamptz |  |  |  |  |
| emailed_at | timestamptz |  |  |  |  |
| email_problem | text |  |  |  |  |

- CHECK `sign_up_status_check`: `status in ('pending', 'accepted', 'declined')` - `0144_sign_ups.sql:4`
- CHECK `sign_up_accepted_has_person`: `status <> 'accepted' or person_id is not null` - `0144_sign_ups.sql:4`
- UNIQUE INDEX `sign_up_one_waiting` (email) where status = 'pending' - `0144_sign_ups.sql:31`
- INDEX `sign_up_created` (created_at) - `0144_sign_ups.sql:33`

#### `person_signature`

Made at `0154_leave_and_forms_rules.sql:104` · PK `id` · 9 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| key | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |
| archived_at | timestamptz |  |  |  |  |

- UNIQUE INDEX `person_signature_current` (person_id) where archived_at is null - `0154_leave_and_forms_rules.sql:116`

#### `slow_request`

Made at `0138_slow_request.sql:4` · PK `id` · 7 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| at | timestamptz | no | now() |  |  |
| method | text | no |  |  |  |
| path | text | no |  |  |  |
| ms | integer | no |  |  |  |
| queries | integer | no | 0 |  |  |
| role | text |  |  |  |  |

- INDEX `slow_request_at` (at desc) - `0138_slow_request.sql:14`

### 4.2 Organisation and HR

#### `channel`

Made at `0001_people.sql:4` · PK `id` · 7 columns · FKs in: 4 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| name | text | no |  |  |  |
| sort | integer | no | 0 |  |  |
| head_id | bigint |  |  | FK→person | 0007_channel_head.sql:3 |
| division | text |  |  |  | 0032_channel_setup.sql:3 |
| active | boolean | no | true |  | 0032_channel_setup.sql:5 |

#### `area`

Made at `0001_people.sql:13` · PK `id` · 4 columns · FKs in: 9 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| channel_id | bigint | no |  | FK→channel |  |
| name | text | no |  |  |  |
| cities | text[] | no | '{}' |  |  |

- UNIQUE `area_channel_id_name_key` (channel_id, name) - `0001_people.sql:13`

#### `org_unit`

Made at `0026_org.sql:8` · PK `id` · 9 columns · FKs in: 6 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| kind | text | no |  |  |  |
| parent_id | bigint |  |  | FK→org_unit |  |
| channel_id | bigint |  |  | FK→channel |  |
| sort | integer | no | 0 |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |
| report_channel | text |  |  |  | 0103_sales_calls_performance.sql:33 |

- CHECK `org_unit_kind_check`: `kind in ('company', 'business', 'line', 'team', 'department')` - `0026_org.sql:8`
- CHECK `org_unit_check`: `parent_id is null or parent_id <> id` - `0026_org.sql:8`
- CHECK `org_unit_check1`: `(kind = 'company') = (parent_id is null)` - `0026_org.sql:8`
- UNIQUE INDEX `org_unit_one_company` ((true)) where kind = 'company' - `0026_org.sql:21`
- INDEX `org_unit_parent` (parent_id) - `0026_org.sql:23`
- UNIQUE INDEX `org_unit_name_once` (parent_id, lower(name)) where active - `0026_org.sql:25`

#### `seat`

Made at `0026_org.sql:28` · PK `id` · 14 columns · FKs in: 19 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| unit_id | bigint | no |  | FK→org_unit |  |
| title | text | no |  |  |  |
| module | text | no |  |  |  |
| lead | boolean | no | false |  |  |
| reports_to_seat_id | bigint |  |  | FK→seat |  |
| area_id | bigint |  |  | FK→area |  |
| sort | integer | no | 0 |  |  |
| active | boolean | no | true |  |  |
| boss_id | bigint |  |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| closed_at | timestamptz |  |  |  |  |
| login | text |  |  |  | 0027_seat_logins.sql:4 |
| works | text |  |  |  | 0163_seat_office_or_field.sql:32 |

- CHECK `seat_check`: `reports_to_seat_id is null or reports_to_seat_id <> id` - `0026_org.sql:28`
- CHECK `seat_module_check`: `module in ('medrep', 'team_lead', 'manager', 'management', 'finance', 'dispatch', 'inventory', 'ceo', 'online', 'admin', 'hr', 'staff', 'regulatory')` - `0068_regulatory.sql:13`
- CHECK `seat_works_check`: `works in ('office', 'field')` - `0163_seat_office_or_field.sql:32`
- CHECK `seat_works_medrep`: `works is null or module = 'medrep'` - `0163_seat_office_or_field.sql:38`
- INDEX `seat_unit` (unit_id) - `0026_org.sql:50`
- INDEX `seat_boss` (boss_id) - `0026_org.sql:52`
- UNIQUE INDEX `seat_area_once` (area_id) where active and area_id is not null - `0026_org.sql:55`
- UNIQUE INDEX `seat_login_once` (lower(login)) where active and login is not null - `0027_seat_logins.sql:6`

#### `seat_holder`

Made at `0026_org.sql:58` · PK `id` · 12 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| seat_id | bigint | no |  | FK→seat |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no | 'holder' |  |  |
| starts_on | date | no |  |  |  |
| ends_on | date |  |  |  |  |
| reason | text |  |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| ended_by | bigint |  |  | FK→person |  |
| end_reason | text |  |  |  |  |
| move_kind | text |  |  |  | 0156_moves_and_vacant_seats.sql:82 |

- CHECK `seat_holder_kind_check`: `kind in ('holder', 'acting')` - `0026_org.sql:58`
- CHECK `seat_holder_check`: `ends_on is null or ends_on >= starts_on - 1` - `0026_org.sql:58`
- CHECK `seat_holder_move_kind_check`: `move_kind in ('transfer', 'promotion', 'demotion', 'lateral')` - `0156_moves_and_vacant_seats.sql:82`
- INDEX `seat_holder_seat` (seat_id) - `0026_org.sql:74`
- INDEX `seat_holder_person` (person_id) - `0026_org.sql:76`
- UNIQUE INDEX `seat_holder_one` (seat_id) where ends_on is null and kind = 'holder' - `0026_org.sql:79`

#### `seat_request`

Made at `0029_requests_and_viewing.sql:5` · PK `id` · 23 columns · FKs in: 0 · out: 10

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| unit_id | bigint | no |  | FK→org_unit |  |
| module | text |  |  |  |  |
| title | text | no |  |  |  |
| area_id | bigint |  |  | FK→area |  |
| new_area_name | text |  |  |  |  |
| new_area_cities | text[] |  |  |  |  |
| person_name | text |  |  |  |  |
| person_phone | text |  |  |  |  |
| reason | text |  |  |  |  |
| status | text | no | 'open' |  |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_at | timestamptz | no | now() |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| answer | text |  |  |  |  |
| seat_id | bigint |  |  | FK→seat |  |
| person_id | bigint |  |  | FK→person |  |
| kind | text | no | 'seat' |  | 0031_region_and_area_requests.sql:4 |
| lead_person_id | bigint |  |  | FK→person | 0031_region_and_area_requests.sql:8 |
| for_seat_id | bigint |  |  | FK→seat | 0031_region_and_area_requests.sql:10 |
| made_unit_id | bigint |  |  | FK→org_unit | 0031_region_and_area_requests.sql:12 |
| made_area_id | bigint |  |  | FK→area | 0031_region_and_area_requests.sql:14 |

- CHECK `seat_request_module_check`: `module in ('medrep', 'team_lead')` - `0029_requests_and_viewing.sql:5`
- CHECK `seat_request_status_check`: `status in ('open', 'approved', 'declined')` - `0029_requests_and_viewing.sql:5`
- CHECK `seat_request_kind_check`: `kind in ('seat', 'region', 'area')` - `0031_region_and_area_requests.sql:4`
- INDEX `seat_request_open` (status, asked_at) - `0029_requests_and_viewing.sql:26`

#### `work_schedule`

Made at `0034_work_hours_attendance.sql:5` · PK `id` · 13 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| days | integer[] | no | '{1,2,3,4,5,6}' |  |  |
| starts | time | no | '07:00' |  |  |
| ends | time | no | '16:00' |  |  |
| grace_minutes | integer | no | 0 |  |  |
| break_minutes | integer | no | 60 |  |  |
| is_default | boolean | no | false |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz |  |  |  | 0152_attendance_fixes_and_schedules.sql:48 |
| created_by | bigint |  |  | FK→person | 0152_attendance_fixes_and_schedules.sql:49 |
| archived_at | timestamptz |  |  |  | 0152_attendance_fixes_and_schedules.sql:50 |
| archived_by | bigint |  |  | FK→person | 0152_attendance_fixes_and_schedules.sql:51 |

- CHECK `work_schedule_grace_minutes_check`: `grace_minutes between 0 and 120` - `0034_work_hours_attendance.sql:5`
- CHECK `work_schedule_break_minutes_check`: `break_minutes between 0 and 240` - `0034_work_hours_attendance.sql:5`
- CHECK `work_schedule_check`: `ends > starts` - `0034_work_hours_attendance.sql:5`
- UNIQUE INDEX `work_schedule_one_default` ((true)) where is_default and active - `0034_work_hours_attendance.sql:19`
- UNIQUE INDEX `work_schedule_name` (lower(name)) where active - `0152_attendance_fixes_and_schedules.sql:53`

#### `holiday`

Made at `0034_work_hours_attendance.sql:26` · PK `id` · 11 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| day | date | no |  |  |  |
| name | text | no |  |  |  |
| kind | text | no | 'regular' |  |  |
| active | boolean | no | true |  |  |
| proclamation | text |  |  |  | 0155_holidays_by_town_and_register.sql:6 |
| made_by | bigint |  |  | FK→person | 0155_holidays_by_town_and_register.sql:7 |
| made_at | timestamptz |  |  |  | 0155_holidays_by_town_and_register.sql:8 |
| archived_by | bigint |  |  | FK→person | 0155_holidays_by_town_and_register.sql:9 |
| archived_at | timestamptz |  |  |  | 0155_holidays_by_town_and_register.sql:10 |
| archive_note | text |  |  |  | 0155_holidays_by_town_and_register.sql:11 |

- CHECK `holiday_kind_check`: `kind in ('regular', 'special')` - `0034_work_hours_attendance.sql:26`
- UNIQUE INDEX `holiday_day_once` (day) where active - `0034_work_hours_attendance.sql:34`

#### `local_holiday`

Made at `0155_holidays_by_town_and_register.sql:18` · PK `id` · 13 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| day | date | no |  |  |  |
| name | text | no |  |  |  |
| kind | text | no | 'special' |  |  |
| province | text | no |  |  |  |
| town | text |  |  |  |  |
| proclamation | text |  |  |  |  |
| made_by | bigint |  |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| archived_by | bigint |  |  | FK→person |  |
| archived_at | timestamptz |  |  |  |  |
| archive_note | text |  |  |  |  |

- CHECK `local_holiday_kind_check`: `kind in ('regular', 'special')` - `0155_holidays_by_town_and_register.sql:18`
- UNIQUE INDEX `local_holiday_once` (day, lower(province), lower(coalesce (town, ''))) where active - `0155_holidays_by_town_and_register.sql:34`
- INDEX `local_holiday_day` (day) where active - `0155_holidays_by_town_and_register.sql:36`

#### `attendance`

Made at `0034_work_hours_attendance.sql:36` · PK `id` · 12 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| time_in | timestamptz | no |  |  |  |
| in_source | text | no |  |  |  |
| time_out | timestamptz |  |  |  |  |
| out_source | text |  |  |  |  |
| last_seen | timestamptz | no |  |  |  |
| in_place | text |  |  |  |  |
| out_place | text |  |  |  |  |
| note | text |  |  |  |  |
| changed_by | bigint |  |  | FK→person |  |

- CHECK `attendance_check`: `time_out is null or time_out >= time_in` - `0034_work_hours_attendance.sql:36`
- CHECK `attendance_in_source_check`: `in_source in ('sign_in', 'button', 'field', 'hr', 'request', 'biometric')` - `0153_timekeeping_import.sql:86`
- CHECK `attendance_out_source_check`: `out_source in ('button', 'last_seen', 'field', 'hr', 'request', 'biometric')` - `0153_timekeeping_import.sql:91`
- UNIQUE INDEX `attendance_once_a_day` (person_id, day) - `0034_work_hours_attendance.sql:55`
- INDEX `attendance_day` (day) - `0034_work_hours_attendance.sql:57`

#### `attendance_fix`

Made at `0152_attendance_fixes_and_schedules.sql:5` · PK `id` · 14 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| time_in | time | no |  |  |  |
| time_out | time |  |  |  |  |
| reason | text | no |  |  |  |
| status | text | no | 'asked' |  |  |
| approver_id | bigint |  |  | FK→person |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| decision_note | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |
| cancelled_by | bigint |  |  | FK→person |  |
| cancelled_at | timestamptz |  |  |  |  |

- CHECK `attendance_fix_status_check`: `status in ('asked', 'approved', 'refused', 'cancelled')` - `0152_attendance_fixes_and_schedules.sql:5`
- CHECK `attendance_fix_check`: `time_out is null or time_out > time_in` - `0152_attendance_fixes_and_schedules.sql:5`
- UNIQUE INDEX `attendance_fix_once` (person_id, day) where status = 'asked' - `0152_attendance_fixes_and_schedules.sql:24`
- INDEX `attendance_fix_waiting` (approver_id) where status = 'asked' - `0152_attendance_fixes_and_schedules.sql:26`

#### `employee`

Made at `0037_hr_people_and_joining.sql:16` · PK `person_id` · 51 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | PK FK→person |  |
| company | text | no | '2mg' |  |  |
| employee_code | text |  |  |  |  |
| status | text | no | 'active' |  |  |
| classification | text | no | 'probationary' |  |  |
| position | text |  |  |  |  |
| department | text |  |  |  |  |
| hire_date | date | no |  |  |  |
| regularized_on | date |  |  |  |  |
| left_on | date |  |  |  |  |
| left_reason | text |  |  |  |  |
| mobile | text |  |  |  |  |
| personal_email | text |  |  |  |  |
| birth_date | date |  |  |  |  |
| address | text |  |  |  |  |
| emergency_name | text |  |  |  |  |
| emergency_phone | text |  |  |  |  |
| emergency_relation | text |  |  |  |  |
| salary | integer |  |  |  |  |
| allowance | integer |  |  |  |  |
| bank_name | text |  |  |  |  |
| bank_account | text |  |  |  |  |
| sss | text |  |  |  |  |
| philhealth | text |  |  |  |  |
| pagibig | text |  |  |  |  |
| tin | text |  |  |  |  |
| profile_done_at | timestamptz |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| created_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz |  |  |  |  |
| updated_by | bigint |  |  | FK→person |  |
| no_sss | boolean | no | false |  | 0044_payroll.sql:8 |
| no_philhealth | boolean | no | false |  | 0044_payroll.sql:10 |
| no_pagibig | boolean | no | false |  | 0044_payroll.sql:12 |
| no_tax | boolean | no | false |  | 0044_payroll.sql:14 |
| gender | text |  |  |  | 0151_hr_fields_and_positions.sql:4 |
| civil_status | text |  |  |  | 0151_hr_fields_and_positions.sql:5 |
| citizenship | text |  |  |  | 0151_hr_fields_and_positions.sql:6 |
| spouse_name | text |  |  |  | 0151_hr_fields_and_positions.sql:7 |
| father_name | text |  |  |  | 0151_hr_fields_and_positions.sql:8 |
| mother_name | text |  |  |  | 0151_hr_fields_and_positions.sql:9 |
| education | text |  |  |  | 0151_hr_fields_and_positions.sql:10 |
| school | text |  |  |  | 0151_hr_fields_and_positions.sql:11 |
| course | text |  |  |  | 0151_hr_fields_and_positions.sql:12 |
| work_arrangement | text |  |  |  | 0151_hr_fields_and_positions.sql:13 |
| company_phone | text |  |  |  | 0151_hr_fields_and_positions.sql:14 |
| issued_equipment | text |  |  |  | 0151_hr_fields_and_positions.sql:15 |
| job_description | text |  |  |  | 0151_hr_fields_and_positions.sql:16 |
| second_approver_id | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:58 |
| work_town | text |  |  |  | 0155_holidays_by_town_and_register.sql:40 |
| work_province | text |  |  |  | 0155_holidays_by_town_and_register.sql:41 |

- CHECK `employee_company_check`: `company in ('2mg', 'gpi')` - `0037_hr_people_and_joining.sql:16`
- CHECK `employee_status_check`: `status in ('active', 'left')` - `0037_hr_people_and_joining.sql:16`
- CHECK `employee_classification_check`: `classification in ('probationary', 'regular', 'part_time', 'intern')` - `0037_hr_people_and_joining.sql:16`
- CHECK `employee_salary_check`: `salary is null or salary >= 0` - `0037_hr_people_and_joining.sql:16`
- CHECK `employee_allowance_check`: `allowance is null or allowance >= 0` - `0037_hr_people_and_joining.sql:16`
- CHECK `employee_gender_check`: `gender in ('female', 'male')` - `0151_hr_fields_and_positions.sql:3`
- CHECK `employee_civil_status_check`: `civil_status in ('single', 'married', 'widowed', 'separated')` - `0151_hr_fields_and_positions.sql:3`
- CHECK `employee_work_arrangement_check`: `work_arrangement in ('office', 'field', 'hybrid', 'remote')` - `0151_hr_fields_and_positions.sql:3`
- CHECK `employee_work_town`: `(work_town is null) = (work_province is null)` - `0155_holidays_by_town_and_register.sql:39`
- UNIQUE INDEX `employee_code_once` (company, upper(employee_code)) where employee_code is not null - `0037_hr_people_and_joining.sql:54`

#### `person_leave`

Made at `0039_leave_and_visits.sql:4` · PK `id` · 24 columns · FKs in: 1 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| from_day | date | no |  |  |  |
| to_day | date | no |  |  |  |
| half_day | boolean | no | false |  |  |
| reason | text |  |  |  |  |
| status | text | no | 'approved' |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |
| cancelled_by | bigint |  |  | FK→person |  |
| cancelled_at | timestamptz |  |  |  |  |
| approver_id | bigint |  |  | FK→person | 0041_leave_requests.sql:10 |
| decided_by | bigint |  |  | FK→person | 0041_leave_requests.sql:12 |
| decided_at | timestamptz |  |  |  | 0041_leave_requests.sql:14 |
| decision_note | text |  |  |  | 0041_leave_requests.sql:16 |
| file_name | text |  |  |  | 0041_leave_requests.sql:18 |
| file_mime | text |  |  |  | 0041_leave_requests.sql:20 |
| file_data | bytea |  |  |  | 0041_leave_requests.sql:22 |
| file_key | text |  |  |  | 0051_file_store.sql:31 |
| second_approver_id | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:49 |
| revoked_by | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:50 |
| revoked_at | timestamptz |  |  |  | 0154_leave_and_forms_rules.sql:51 |
| revoke_reason | text |  |  |  | 0154_leave_and_forms_rules.sql:52 |

- CHECK `person_leave_kind_check`: `kind in ('vl', 'sl', 'lwop', 'other')` - `0039_leave_and_visits.sql:4`
- CHECK `person_leave_check`: `to_day >= from_day` - `0039_leave_and_visits.sql:4`
- CHECK `person_leave_check1`: `not half_day or from_day = to_day` - `0039_leave_and_visits.sql:4`
- CHECK `person_leave_status_check`: `status in ('asked', 'approved', 'refused', 'cancelled', 'revoked')` - `0154_leave_and_forms_rules.sql:45`
- INDEX `person_leave_days` (person_id, from_day, to_day) where status = 'approved' - `0039_leave_and_visits.sql:21`
- INDEX `person_leave_waiting` (approver_id) where status = 'asked' - `0041_leave_requests.sql:27`
- INDEX `person_leave_second` (second_approver_id) where status = 'asked' - `0154_leave_and_forms_rules.sql:54`

#### `leave_credit`

Made at `0154_leave_and_forms_rules.sql:9` · PK `id` · 9 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| year | integer | no |  |  |  |
| kind | text | no |  |  |  |
| half_days | integer | no |  |  |  |
| reason | text | no |  |  |  |
| reverses | bigint |  |  | FK→leave_credit |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `leave_credit_year_check`: `year between 2000 and 2100` - `0154_leave_and_forms_rules.sql:9`
- CHECK `leave_credit_kind_check`: `kind in ('vl', 'sl')` - `0154_leave_and_forms_rules.sql:9`
- CHECK `leave_credit_half_days_check`: `half_days <> 0 and half_days between - 200 and 200` - `0154_leave_and_forms_rules.sql:9`
- INDEX `leave_credit_person` (person_id, year) - `0154_leave_and_forms_rules.sql:21`
- UNIQUE INDEX `leave_credit_reversed_once` (reverses) where reverses is not null - `0154_leave_and_forms_rules.sql:24`

#### `leave_file`

Made at `0154_leave_and_forms_rules.sql:28` · PK `id` · 8 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| leave_id | bigint | no |  | FK→person_leave |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| key | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |

- INDEX `leave_file_leave` (leave_id) - `0154_leave_and_forms_rules.sql:39`

#### `hr_form`

Made at `0043_hr_forms.sql:4` · PK `id` · 29 columns · FKs in: 0 · out: 8

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| day | date | no |  |  |  |
| from_time | time |  |  |  |  |
| to_time | time |  |  |  |  |
| place | text |  |  |  |  |
| reason | text | no |  |  |  |
| status | text | no | 'asked' |  |  |
| approver_id | bigint |  |  | FK→person |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| decision_note | text |  |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |
| cancelled_by | bigint |  |  | FK→person |  |
| cancelled_at | timestamptz |  |  |  |  |
| ot_type | text |  |  |  | 0154_leave_and_forms_rules.sql:82 |
| ot_minutes | integer |  |  |  | 0154_leave_and_forms_rules.sql:83 |
| ot_night_minutes | integer |  |  |  | 0154_leave_and_forms_rules.sql:84 |
| head_by | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:86 |
| details | jsonb |  |  |  | 0154_leave_and_forms_rules.sql:88 |
| returned_by | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:89 |
| returned_at | timestamptz |  |  |  | 0154_leave_and_forms_rules.sql:90 |
| return_note | text |  |  |  | 0154_leave_and_forms_rules.sql:91 |
| revoked_by | bigint |  |  | FK→person | 0154_leave_and_forms_rules.sql:92 |
| revoked_at | timestamptz |  |  |  | 0154_leave_and_forms_rules.sql:93 |
| revoked_from | text |  |  |  | 0154_leave_and_forms_rules.sql:95 |
| revoked_stage | text |  |  |  | 0154_leave_and_forms_rules.sql:96 |

- CHECK `hr_form_kind_check`: `kind in ('ob', 'wfh', 'ot', 'eod', 'incident')` - `0154_leave_and_forms_rules.sql:64`
- CHECK `hr_form_status_check`: `status in ('asked', 'approved', 'refused', 'cancelled', 'returned', 'revoked')` - `0154_leave_and_forms_rules.sql:69`
- CHECK `hr_form_times_check`: `kind in ('wfh', 'eod', 'incident') or (from_time is not null and to_time is not null and (kind = 'ot' or to_time > from_time))` - `0154_leave_and_forms_rules.sql:75`
- CHECK `hr_form_ot_type_check`: `ot_type in ('regular', 'rest', 'legal', 'special', 'rest_legal', 'rest_special', 'broken')` - `0154_leave_and_forms_rules.sql:79`
- CHECK `hr_form_ot_minutes_check`: `ot_minutes >= 0` - `0154_leave_and_forms_rules.sql:79`
- CHECK `hr_form_ot_night_minutes_check`: `ot_night_minutes >= 0` - `0154_leave_and_forms_rules.sql:79`
- CHECK `hr_form_revoked_stage_check`: `revoked_stage in ('approver', 'hr')` - `0154_leave_and_forms_rules.sql:79`
- INDEX `hr_form_waiting` (approver_id) where status = 'asked' - `0043_hr_forms.sql:28`
- UNIQUE INDEX `hr_form_once` (person_id, kind, day) where status in ('asked', 'approved', 'returned') - `0154_leave_and_forms_rules.sql:100`

#### `hr_event`

Made at `0149_hr_event.sql:5` · PK `id` · 7 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| kind | text | no |  |  |  |
| what | text | no |  |  |  |
| changes | jsonb | no | '[]' |  |  |

- CHECK `hr_event_kind_check`: `kind in ('joined', 'record', 'login', 'left', 'back', 'paper', 'attendance', 'leave', 'move', 'document')` - `0160_hr_documents.sql:49`
- INDEX `hr_event_person` (person_id, at desc) - `0149_hr_event.sql:16`

#### `hr_paper`

Made at `0150_hr_paper.sql:5` · PK `id` · 15 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| title | text | no |  |  |  |
| expires_on | date |  |  |  |  |
| file_name | text | no |  |  |  |
| file_mime | text | no |  |  |  |
| file_size | integer | no |  |  |  |
| file_data | bytea |  |  |  |  |
| file_key | text |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |
| archived_at | timestamptz |  |  |  |  |
| archived_by | bigint |  |  | FK→person |  |
| archived_reason | text |  |  |  |  |

- CHECK `hr_paper_kind_check`: `kind in ('contract', 'government_id', 'certificate', 'clearance', 'medical', 'other')` - `0150_hr_paper.sql:5`
- CHECK `hr_paper_has_bytes`: `file_data is not null or file_key is not null` - `0150_hr_paper.sql:5`
- CHECK `hr_paper_archived_whole`: `(archived_at is null and archived_by is null and archived_reason is null) or (archived_at is not null and archived_by is not null and archived_reason is not null)` - `0150_hr_paper.sql:5`
- INDEX `hr_paper_person` (person_id, added_at desc) - `0150_hr_paper.sql:29`

#### `hr_position`

Made at `0151_hr_fields_and_positions.sql:20` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| created_by | bigint |  |  | FK→person |  |
| archived_at | timestamptz |  |  |  |  |
| archived_by | bigint |  |  | FK→person |  |

- UNIQUE INDEX `hr_position_name` (lower(name)) - `0151_hr_fields_and_positions.sql:29`

#### `hr_document`

Made at `0160_hr_documents.sql:13` · PK `id` · 17 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| kind | text | no |  |  |  |
| person_id | bigint | no |  | FK→person |  |
| company | text | no |  |  |  |
| subject | text |  |  |  |  |
| body | text |  |  |  |  |
| reply_by | date |  |  |  |  |
| content | jsonb | no | '{}' |  |  |
| issued_by | bigint | no |  | FK→person |  |
| issued_at | timestamptz | no | now() |  |  |
| acknowledged_at | timestamptz |  |  |  |  |
| reply | text |  |  |  |  |
| replied_at | timestamptz |  |  |  |  |
| voided_at | timestamptz |  |  |  |  |
| voided_by | bigint |  |  | FK→person |  |
| void_reason | text |  |  |  |  |

- CHECK `hr_document_kind_check`: `kind in ('coe', 'coe_pay', 'clearance', 'memo', 'nte')` - `0160_hr_documents.sql:13`
- CHECK `hr_document_company_check`: `company in ('2mg', 'gpi')` - `0160_hr_documents.sql:13`
- INDEX `hr_document_person` (person_id, issued_at desc) - `0160_hr_documents.sql:35`

#### `hr_clearance_sign`

Made at `0160_hr_documents.sql:37` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| document_id | bigint | no |  | FK→hr_document |  |
| desk | text | no |  |  |  |
| signed_by | bigint |  |  | FK→person |  |
| signed_at | timestamptz |  |  |  |  |
| note | text |  |  |  |  |

- UNIQUE `hr_clearance_sign_document_id_desk_key` (document_id, desk) - `0160_hr_documents.sql:37`
- CHECK `hr_clearance_sign_desk_check`: `desk in ('lead', 'finance', 'inventory', 'admin', 'hr')` - `0160_hr_documents.sql:37`

#### `timekeeping_device`

Made at `0153_timekeeping_import.sql:7` · PK `id` · 8 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| device_id | text | no |  |  |  |
| person_id | bigint | no |  | FK→person |  |
| name_on_sheet | text |  |  |  |  |
| set_by | bigint | no |  | FK→person |  |
| set_at | timestamptz | no | now() |  |  |
| archived_at | timestamptz |  |  |  |  |
| archived_by | bigint |  |  | FK→person |  |

- CHECK `timekeeping_device_device_id_check`: `device_id <> '' and device_id = upper(device_id)` - `0153_timekeeping_import.sql:7`
- CHECK `timekeeping_device_archived_whole`: `(archived_at is null) = (archived_by is null)` - `0153_timekeeping_import.sql:7`
- UNIQUE INDEX `timekeeping_device_current` (device_id) where archived_at is null - `0153_timekeeping_import.sql:21`

#### `timekeeping_import`

Made at `0153_timekeeping_import.sql:24` · PK `id` · 15 columns · FKs in: 2 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| from_day | date | no |  |  |  |
| to_day | date | no |  |  |  |
| sheet | text | no |  |  |  |
| file_name | text | no |  |  |  |
| file_mime | text | no |  |  |  |
| file_size | integer | no |  |  |  |
| file_data | bytea |  |  |  |  |
| file_key | text |  |  |  |  |
| people | integer | no |  |  |  |
| days | integer | no |  |  |  |
| needs_review | integer | no |  |  |  |
| skipped | integer | no |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `timekeeping_import_people_check`: `people >= 0` - `0153_timekeeping_import.sql:24`
- CHECK `timekeeping_import_days_check`: `days >= 0` - `0153_timekeeping_import.sql:24`
- CHECK `timekeeping_import_needs_review_check`: `needs_review >= 0` - `0153_timekeeping_import.sql:24`
- CHECK `timekeeping_import_skipped_check`: `skipped >= 0` - `0153_timekeeping_import.sql:24`
- CHECK `timekeeping_import_has_bytes`: `file_data is not null or file_key is not null` - `0153_timekeeping_import.sql:24`
- CHECK `timekeeping_import_check`: `to_day >= from_day` - `0153_timekeeping_import.sql:24`

#### `biometric_day`

Made at `0153_timekeeping_import.sql:47` · PK `id` · 18 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| import_id | bigint | no |  | FK→timekeeping_import |  |
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| device_id | text | no |  |  |  |
| sheet_column | text | no |  |  |  |
| raw | text | no |  |  |  |
| kind | text | no |  |  |  |
| code | text |  |  |  |  |
| first_in | time |  |  |  |  |
| last_out | time |  |  |  |  |
| punches | integer | no | 0 |  |  |
| review_reason | text |  |  |  |  |
| superseded_by | bigint |  |  | FK→timekeeping_import |  |
| resolution | text |  |  |  |  |
| resolved_by | bigint |  |  | FK→person |  |
| resolved_at | timestamptz |  |  |  |  |
| resolved_note | text |  |  |  |  |

- CHECK `biometric_day_kind_check`: `kind in ('punch', 'code', 'empty', 'unreadable')` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_punches_check`: `punches >= 0` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_resolution_check`: `resolution in ('applied', 'dismissed')` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_check`: `(kind = 'punch') = (first_in is not null)` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_check1`: `last_out is null or last_out > first_in` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_check2`: `superseded_by is null or superseded_by > import_id` - `0153_timekeeping_import.sql:47`
- CHECK `biometric_day_resolved_whole`: `(resolution is null and resolved_by is null and resolved_at is null) or (resolution is not null and resolved_by is not null and resolved_at is not null)` - `0153_timekeeping_import.sql:47`
- UNIQUE INDEX `biometric_day_current` (person_id, day) where superseded_by is null - `0153_timekeeping_import.sql:77`
- INDEX `biometric_day_import` (import_id) - `0153_timekeeping_import.sql:79`
- INDEX `biometric_day_range` (day) where superseded_by is null - `0153_timekeeping_import.sql:81`

#### `desk_shift`

Made at `0106_desk_shift.sql:6` · PK `id` · 8 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| desk | text | no |  |  |  |
| started_at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| started_by | bigint |  |  | FK→person |  |
| ended_by | bigint |  |  | FK→person |  |
| end_reason | text |  |  |  |  |

- CHECK `desk_shift_desk_check`: `desk in ('management', 'finance', 'dispatch')` - `0110_desk_screens.sql:9`
- INDEX `desk_shift_open` (desk, person_id) where ended_at is null - `0106_desk_shift.sql:17`

#### `work_log`

Made at `0067_office_staff_and_work_log.sql:17` · PK `person_id, day` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| done | text |  |  |  |  |
| today | text |  |  |  |  |
| tomorrow | text |  |  |  |  |
| updated_at | timestamptz | no | now() |  |  |

- PK `work_log_pkey` (person_id, day)

#### `place_grant`

Made at `0182_place_holders.sql:11` · PK `id` · 7 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| place_code | text | no |  |  |  |
| unit_id | bigint | no |  | FK→org_unit |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| ended_by | bigint |  |  | FK→person |  |

- CHECK `place_grant_place_code_check`: `place_code ~ '^[0-9]{10}$'` - `0182_place_holders.sql:11`
- UNIQUE INDEX `place_grant_open` (place_code) where ended_at is null - `0182_place_holders.sql:21`

#### `place_seat`

Made at `0182_place_holders.sql:23` · PK `id` · 7 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| place_code | text | no |  |  |  |
| seat_id | bigint | no |  | FK→seat |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| ended_by | bigint |  |  | FK→person |  |

- CHECK `place_seat_place_code_check`: `place_code ~ '^[0-9]{10}$'` - `0182_place_holders.sql:23`
- UNIQUE INDEX `place_seat_open` (place_code) where ended_at is null - `0182_place_holders.sql:33`

### 4.3 Payroll

#### `pay_rule`

Made at `0044_payroll.sql:16` · PK `id` · 6 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| kind | text | no |  |  |  |
| starts_on | date | no |  |  |  |
| rule | jsonb | no |  |  |  |
| source | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `pay_rule_kind_check`: `kind in ('sss', 'philhealth', 'pagibig', 'tax')` - `0044_payroll.sql:16`
- UNIQUE INDEX `pay_rule_once` (kind, starts_on) - `0044_payroll.sql:26`

#### `pay_adjustment`

Made at `0044_payroll.sql:43` · PK `id` · 12 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| month | text | no |  |  |  |
| person_id | bigint | no |  | FK→person |  |
| label | text | no |  |  |  |
| kind | text | no |  |  |  |
| taxable | boolean | no | true |  |  |
| amount | integer | no |  |  |  |
| note | text |  |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |
| removed_by | bigint |  |  | FK→person |  |
| removed_at | timestamptz |  |  |  |  |

- CHECK `pay_adjustment_month_check`: `month ~ '^[0-9]{4}-[0-9]{2}$'` - `0044_payroll.sql:43`
- CHECK `pay_adjustment_kind_check`: `kind in ('earning', 'deduction')` - `0044_payroll.sql:43`
- CHECK `pay_adjustment_amount_check`: `amount > 0` - `0044_payroll.sql:43`
- INDEX `pay_adjustment_month` (month) where removed_at is null - `0044_payroll.sql:58`

#### `pay_run`

Made at `0044_payroll.sql:61` · PK `id` · 13 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| month | text | no |  | UQ |  |
| period_from | date | no |  |  |  |
| period_to | date | no |  |  |  |
| pay_day | date | no |  |  |  |
| people | integer | no |  |  |  |
| gross | bigint | no |  |  |  |
| deductions | bigint | no |  |  |  |
| net | bigint | no |  |  |  |
| employer | bigint | no |  |  |  |
| released_by | bigint | no |  | FK→person |  |
| released_at | timestamptz | no | now() |  |  |
| journal_doc_id | bigint |  |  | FK→book_doc | 0190_finance_automations.sql:22 |

- CHECK `pay_run_month_check`: `month ~ '^[0-9]{4}-[0-9]{2}$'` - `0044_payroll.sql:61`

#### `payslip`

Made at `0044_payroll.sql:76` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| run_id | bigint | no |  | FK→pay_run |  |
| month | text | no |  |  |  |
| person_id | bigint | no |  | FK→person |  |
| company | text | no |  |  |  |
| gross | integer | no |  |  |  |
| net | integer | no |  |  |  |
| tax | integer | no |  |  |  |
| slip | jsonb | no |  |  |  |

- UNIQUE `payslip_run_id_person_id_key` (run_id, person_id) - `0044_payroll.sql:76`
- INDEX `payslip_person` (person_id, month) - `0044_payroll.sql:89`

#### `pay_register_map`

Made at `0155_holidays_by_town_and_register.sql:46` · PK `id` · 6 columns · FKs in: 1 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| sheet | text | no |  |  |  |
| header_row | integer | no |  |  |  |
| columns | jsonb | no |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `pay_register_map_header_row_check`: `header_row between 1 and 200` - `0155_holidays_by_town_and_register.sql:46`

#### `pay_register`

Made at `0155_holidays_by_town_and_register.sql:57` · PK `id` · 9 columns · FKs in: 2 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| month | text | no |  |  |  |
| file_name | text | no |  |  |  |
| file_mime | text | no |  |  |  |
| file_size | integer | no |  |  |  |
| file_data | bytea |  |  |  |  |
| file_key | text |  |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `pay_register_month_check`: `month ~ '^\d{4}-\d{2}$'` - `0155_holidays_by_town_and_register.sql:57`
- CHECK `pay_register_has_bytes`: `file_data is not null or file_key is not null` - `0155_holidays_by_town_and_register.sql:57`
- INDEX `pay_register_month` (month, id) - `0155_holidays_by_town_and_register.sql:70`

#### `pay_register_match`

Made at `0155_holidays_by_town_and_register.sql:73` · PK `id` · 6 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| register_id | bigint | no |  | FK→pay_register |  |
| row_number | integer | no |  |  |  |
| person_id | bigint | no |  | FK→person |  |
| confirmed_by | bigint | no |  | FK→person |  |
| confirmed_at | timestamptz | no | now() |  |  |

- UNIQUE `pay_register_match_register_id_row_number_key` (register_id, row_number) - `0155_holidays_by_town_and_register.sql:73`

#### `pay_register_compare`

Made at `0155_holidays_by_town_and_register.sql:84` · PK `id` · 8 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| register_id | bigint | no |  | FK→pay_register |  |
| map_id | bigint | no |  | FK→pay_register_map |  |
| crm_status | text | no |  |  |  |
| result | jsonb | no |  |  |  |
| differences | integer | no |  |  |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `pay_register_compare_crm_status_check`: `crm_status in ('released', 'draft')` - `0155_holidays_by_town_and_register.sql:84`
- CHECK `pay_register_compare_differences_check`: `differences >= 0` - `0155_holidays_by_town_and_register.sql:84`
- INDEX `pay_register_compare_register` (register_id, id) - `0155_holidays_by_town_and_register.sql:96`

#### `pay_change`

Made at `0188_pay_approvals.sql:4` · PK `id` · 15 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| changes_salary | boolean | no | false |  |  |
| changes_allowance | boolean | no | false |  |  |
| salary_from | integer |  |  |  |  |
| salary_to | integer |  |  |  |  |
| allowance_from | integer |  |  |  |  |
| allowance_to | integer |  |  |  |  |
| why | text |  |  |  |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_at | timestamptz | no | now() |  |  |
| status | text | no | 'waiting' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| answer | text |  |  |  |  |

- CHECK `pay_change_salary_to_check`: `salary_to is null or salary_to >= 0` - `0188_pay_approvals.sql:4`
- CHECK `pay_change_allowance_to_check`: `allowance_to is null or allowance_to >= 0` - `0188_pay_approvals.sql:4`
- CHECK `pay_change_status_check`: `status in ('waiting', 'approved', 'sent_back', 'withdrawn')` - `0188_pay_approvals.sql:4`
- UNIQUE INDEX `pay_change_one_waiting` (person_id) where status = 'waiting' - `0188_pay_approvals.sql:23`

#### `pay_release_ask`

Made at `0188_pay_approvals.sql:25` · PK `id` · 10 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| month | text | no |  |  |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_at | timestamptz | no | now() |  |  |
| people | integer | no |  |  |  |
| net | bigint | no |  |  |  |
| status | text | no | 'waiting' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| answer | text |  |  |  |  |

- CHECK `pay_release_ask_status_check`: `status in ('waiting', 'approved', 'sent_back', 'withdrawn')` - `0188_pay_approvals.sql:25`
- UNIQUE INDEX `pay_release_ask_one_waiting` (month) where status = 'waiting' - `0188_pay_approvals.sql:38`

### 4.4 CRM and customers

#### `customer`

Made at `0006_customers.sql:3` · PK `id` · 44 columns · FKs in: 38 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| kind | text | no |  |  |  |
| name | text | no |  |  |  |
| phone | text |  |  |  |  |
| phone_key | text |  |  |  |  |
| email | text |  |  |  |  |
| address | text |  |  |  |  |
| city | text |  |  |  |  |
| area_id | bigint |  |  | FK→area |  |
| specialty | text |  |  |  |  |
| works_at | bigint |  |  | FK→customer |  |
| licence_no | text |  |  |  |  |
| licence_expires | date |  |  |  |  |
| tin | text |  |  |  |  |
| payment_terms | text | no | 'advance' |  |  |
| payment_days | integer |  |  |  |  |
| credit_limit | bigint |  |  |  |  |
| note | text |  |  |  |  |
| review | text | no | 'ok' |  |  |
| reviewed_by | bigint |  |  | FK→person |  |
| reviewed_at | timestamptz |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |
| visit_class | text |  |  |  | 0040_field_plan_and_expenses.sql:5 |
| pin | text |  |  |  | 0040_field_plan_and_expenses.sql:8 |
| pinned_by | bigint |  |  | FK→person | 0040_field_plan_and_expenses.sql:10 |
| zoho_id | text |  |  |  | 0054_zoho_history.sql:7 |
| permit_no | text |  |  |  | 0061_b2b_accounts.sql:3 |
| permit_expires | date |  |  |  | 0061_b2b_accounts.sql:5 |
| zoho_fields | jsonb | no | '{}'::jsonb |  | 0073_customer_zoho_fields.sql:5 |
| opening_receivables | bigint | no | 0 |  | 0073_customer_zoho_fields.sql:7 |
| opening_credits | bigint | no | 0 |  | 0073_customer_zoho_fields.sql:9 |
| licence_owner | text |  |  |  | 0085_customer_papers.sql:4 |
| lto_type | text |  |  |  | 0085_customer_papers.sql:6 |
| licence_issued | date |  |  |  | 0085_customer_papers.sql:8 |
| next_refill_on | date |  |  |  | 0112_refill_date.sql:5 |
| refill_note | text |  |  |  | 0112_refill_date.sql:7 |
| refill_set_by | bigint |  |  | FK→person | 0112_refill_date.sql:9 |
| refill_set_at | timestamptz |  |  |  | 0112_refill_date.sql:11 |
| town_code | text |  |  |  | 0184_customer_place.sql:7 |
| barangay_code | text |  |  |  | 0184_customer_place.sql:9 |
| map_seat_id | bigint |  |  | FK→seat | 0186_follow_the_map.sql:9 |

- CHECK `customer_kind_check`: `kind in ('hospital', 'doctor', 'patient', 'drugstore', 'distributor', 'government')` - `0006_customers.sql:3`
- CHECK `customer_payment_terms_check`: `payment_terms in ('advance', 'cod', 'days')` - `0006_customers.sql:3`
- CHECK `customer_payment_days_check`: `payment_days between 1 and 365` - `0006_customers.sql:3`
- CHECK `customer_credit_limit_check`: `credit_limit >= 0` - `0006_customers.sql:3`
- CHECK `customer_review_check`: `review in ('ok', 'to_review')` - `0006_customers.sql:3`
- CHECK `customer_check`: `works_at is null or works_at <> id` - `0006_customers.sql:3`
- CHECK `customer_check1`: `(payment_terms = 'days') = (payment_days is not null)` - `0006_customers.sql:3`
- CHECK `customer_visit_class_check`: `visit_class in ('A', 'B', 'C', 'D')` - `0040_field_plan_and_expenses.sql:5`
- CHECK `customer_opening_receivables_check`: `opening_receivables >= 0` - `0073_customer_zoho_fields.sql:7`
- CHECK `customer_opening_credits_check`: `opening_credits >= 0` - `0073_customer_zoho_fields.sql:9`
- CHECK `customer_town_code_check`: `town_code ~ '^[0-9]{10}$'` - `0184_customer_place.sql:7`
- CHECK `customer_barangay_code_check`: `barangay_code ~ '^[0-9]{10}$'` - `0184_customer_place.sql:9`
- CHECK `customer_barangay_in_town`: `barangay_code is null or town_code is not null` - `0184_customer_place.sql:11`
- UNIQUE INDEX `customer_once` (kind, lower(name), lower(coalesce (city, ''))) where kind <> 'patient' - `0006_customers.sql:41`
- INDEX `customer_phone` (phone_key) where phone_key is not null - `0006_customers.sql:43`
- INDEX `customer_area` (area_id, kind) - `0006_customers.sql:45`
- INDEX `customer_kind_name` (kind, lower(name)) - `0006_customers.sql:47`
- INDEX `customer_added_by` (added_by) - `0006_customers.sql:49`
- INDEX `customer_works_at` (works_at) where works_at is not null - `0006_customers.sql:51`
- UNIQUE INDEX `customer_zoho_once` (zoho_id) where zoho_id is not null - `0054_zoho_history.sql:9`
- INDEX `customer_classed` (area_id) where visit_class is not null - `0139_speed_classed_customers.sql:4`

#### `customer_person`

Made at `0073_customer_zoho_fields.sql:11` · PK `id` · 9 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| zoho_id | text |  |  | UQ |  |
| name | text | no |  |  |  |
| email | text |  |  |  |  |
| phone | text |  |  |  |  |
| mobile | text |  |  |  |  |
| designation | text |  |  |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |

- INDEX `customer_person_customer` (customer_id) - `0073_customer_zoho_fields.sql:23`

#### `customer_file`

Made at `0085_customer_papers.sql:12` · PK `id` · 12 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| kind | text | no |  |  |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| store_key | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| order_file_id | bigint |  |  | FK→order_file | 0169_order_papers_to_customer.sql:17 |

- CHECK `customer_file_size_check`: `size > 0` - `0085_customer_papers.sql:12`
- CHECK `customer_file_check`: `data is not null or store_key is not null` - `0085_customer_papers.sql:12`
- CHECK `customer_file_kind_check`: `kind in ('bir_2303', 'lto_permit', 'business_permit', 'prescription', 'valid_id', 'senior_id', 'other')` - `0169_order_papers_to_customer.sql:14`
- INDEX `customer_file_customer` (customer_id) where active - `0085_customer_papers.sql:27`
- UNIQUE INDEX `customer_file_from_order` (order_file_id) where order_file_id is not null - `0169_order_papers_to_customer.sql:19`

#### `customer_field`

Made at `0129_field_work.sql:165` · PK `customer_id` · 19 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| customer_id | bigint | no |  | PK FK→customer |  |
| dispensing | boolean |  |  |  |  |
| qualification | text |  |  |  |  |
| gender | text |  |  |  |  |
| hospital_type | text |  |  |  |  |
| hospital_class | text |  |  |  |  |
| firm_type | text |  |  |  |  |
| contact_person | text |  |  |  |  |
| zone | text |  |  |  |  |
| pref_days | text[] | no | '{}' |  |  |
| pref_time | text |  |  |  |  |
| firm_id | bigint |  |  | FK→customer |  |
| visits_a_month | smallint |  |  |  |  |
| off_list | boolean | no | false |  |  |
| off_asked_by | bigint |  |  | FK→person |  |
| off_asked_at | timestamptz |  |  |  |  |
| off_why | text |  |  |  |  |
| changed_by | bigint |  |  | FK→person |  |
| changed_at | timestamptz | no | now() |  |  |

- CHECK `customer_field_gender_check`: `gender in ('male', 'female', 'other')` - `0129_field_work.sql:165`
- CHECK `customer_field_hospital_type_check`: `hospital_type in ('government', 'private')` - `0129_field_work.sql:165`
- CHECK `customer_field_hospital_class_check`: `hospital_class in ('general', 'specialty')` - `0129_field_work.sql:165`
- CHECK `customer_field_firm_type_check`: `firm_type in ('super_stockist', 'distributor', 'sub_distributor', 'stockist', 'retailer')` - `0129_field_work.sql:165`
- CHECK `customer_field_visits_a_month_check`: `visits_a_month between 0 and 31` - `0129_field_work.sql:165`
- CHECK `customer_field_check`: `firm_id is null or firm_id <> customer_id` - `0129_field_work.sql:165`

#### `customer_hq`

Made at `0180_doctor_hq_rule.sql:13` · PK `id` · 6 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| area_id | bigint | no |  | FK→area |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |

- UNIQUE `customer_hq_customer_id_area_id_key` (customer_id, area_id) - `0180_doctor_hq_rule.sql:13`
- INDEX `customer_hq_customer` (customer_id) where active - `0180_doctor_hq_rule.sql:23`

#### `customer_move`

Made at `0186_follow_the_map.sql:11` · PK `id` · 8 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| from_area | bigint |  |  | FK→area |  |
| to_area | bigint |  |  | FK→area |  |
| place_code | text |  |  |  |  |
| why | text | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `customer_move_why_check`: `why in ('map', 'town')` - `0186_follow_the_map.sql:11`
- INDEX `customer_move_customer` (customer_id, at desc) - `0186_follow_the_map.sql:23`

#### `hospital_join`

Made at `0183_hospital_join.sql:6` · PK `id` · 7 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| registry_code | text | no |  |  |  |
| customer_id | bigint | no |  | FK→customer |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| ended_by | bigint |  |  | FK→person |  |

- CHECK `hospital_join_registry_code_check`: `registry_code ~ '^[0-9]+$'` - `0183_hospital_join.sql:6`
- UNIQUE INDEX `hospital_join_open_code` (registry_code) where ended_at is null - `0183_hospital_join.sql:16`
- UNIQUE INDEX `hospital_join_open_customer` (customer_id) where ended_at is null - `0183_hospital_join.sql:18`

#### `hospital_accreditation`

Made at `0128_hospital_standing.sql:6` · PK `id` · 8 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| status | text | no |  |  |  |
| on_day | date | no |  |  |  |
| valid_until | date |  |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `hospital_accreditation_status_check`: `status in ('applied', 'accredited', 'refused')` - `0128_hospital_standing.sql:6`
- INDEX `hospital_accreditation_customer` (customer_id, id) - `0128_hospital_standing.sql:17`

#### `hospital_formulary`

Made at `0128_hospital_standing.sql:19` · PK `id` · 9 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| status | text | no |  |  |  |
| on_day | date | no |  |  |  |
| doctor | text |  |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `hospital_formulary_status_check`: `status in ('requested', 'approved', 'not_approved', 'removed')` - `0128_hospital_standing.sql:19`
- INDEX `hospital_formulary_customer` (customer_id, medicine_id, id) - `0128_hospital_standing.sql:32`

#### `care_group`

Made at `0060_care_groups.sql:7` · PK `id` · 15 columns · FKs in: 0 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| doctor_id | bigint | no |  | FK→customer |  |
| name | text | no |  |  |  |
| enrolled_by | bigint | no |  | FK→person |  |
| seat_id | bigint |  |  | FK→seat |  |
| consent | boolean | no |  |  |  |
| patients | integer | no | 0 |  |  |
| note | text |  |  |  |  |
| enrolled_at | timestamptz | no | now() |  |  |
| telesales_id | bigint |  |  | FK→person |  |
| first_contact_at | timestamptz |  |  |  |  |
| last_activity_at | timestamptz |  |  |  |  |
| closed_at | timestamptz |  |  |  |  |
| closed_by | bigint |  |  | FK→person |  |
| close_reason | text |  |  |  |  |

- CHECK `care_group_consent_check`: `consent` - `0060_care_groups.sql:7`
- CHECK `care_group_patients_check`: `patients >= 0` - `0060_care_groups.sql:7`
- INDEX `care_group_open` (enrolled_at desc) where closed_at is null - `0060_care_groups.sql:27`
- INDEX `care_group_doctor` (doctor_id) - `0060_care_groups.sql:29`

#### `doctor_list`

Made at `0059_doctor_list.sql:4` · PK `id` · 8 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| seat_id | bigint | no |  | FK→seat |  |
| customer_id | bigint | no |  | FK→customer |  |
| tier | smallint | no |  |  |  |
| set_by | bigint | no |  | FK→person |  |
| set_at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| ended_by | bigint |  |  | FK→person |  |

- CHECK `doctor_list_tier_check`: `tier in (1, 2, 3)` - `0059_doctor_list.sql:4`
- UNIQUE INDEX `doctor_list_open` (seat_id, customer_id) where ended_at is null - `0059_doctor_list.sql:15`

#### `b2b_account`

Made at `0061_b2b_accounts.sql:10` · PK `customer_id` · 9 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| customer_id | bigint | no |  | PK FK→customer |  |
| nbd_id | bigint |  |  | FK→person |  |
| crr_id | bigint |  |  | FK→person |  |
| next_call_on | date |  |  |  |  |
| handed_over_at | timestamptz |  |  |  |  |
| handed_over_by | bigint |  |  | FK→person |  |
| dropped_at | timestamptz |  |  |  |  |
| dropped_reason | text |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |

- INDEX `b2b_account_nbd` (nbd_id) where handed_over_at is null and dropped_at is null - `0061_b2b_accounts.sql:22`
- INDEX `b2b_account_crr` (crr_id) - `0061_b2b_accounts.sql:24`

#### `account_call`

Made at `0061_b2b_accounts.sql:27` · PK `id` · 9 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint |  |  | FK→customer |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| outcome | text | no |  |  |  |
| note | text |  |  |  |  |
| next_on | date |  |  |  |  |
| customer_text | text |  |  |  | 0103_sales_calls_performance.sql:9 |
| seat_id | bigint |  |  | FK→seat | 0103_sales_calls_performance.sql:11 |

- CHECK `account_call_outcome_check`: `outcome in ('reached', 'no_answer', 'call_back', 'ordered', 'not_interested', 'won_back')` - `0061_b2b_accounts.sql:27`
- CHECK `account_call_whom`: `customer_id is not null or customer_text is not null` - `0103_sales_calls_performance.sql:13`
- INDEX `account_call_customer` (customer_id, at desc) - `0061_b2b_accounts.sql:37`
- INDEX `account_call_person` (by_person, at desc) - `0103_sales_calls_performance.sql:15`
- INDEX `account_call_at` (at) - `0103_sales_calls_performance.sql:17`

#### `clidp_listing`

Made at `0063_clidp_listing.sql:4` · PK `id` · 8 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| brand | text | no |  |  |  |
| certificate_no | text |  |  |  |  |
| valid_until | date |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |

- INDEX `clidp_listing_customer` (customer_id) - `0063_clidp_listing.sql:15`

#### `clidp_account`

Made at `0127_clidp_road.sql:7` · PK `id` · 17 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | UQ FK→customer |  |
| coach_id | bigint | no |  | FK→person |  |
| stage | text | no | 'approached' |  |  |
| approached_on | date | no |  |  |  |
| interested_on | date |  |  |  |  |
| agreed_on | date |  |  |  |  |
| filed_on | date |  |  |  |  |
| listed_on | date |  |  |  |  |
| declined_on | date |  |  |  |  |
| declined_reason | text |  |  |  |  |
| agreement_until | date |  |  |  |  |
| next_step | text |  |  |  |  |
| next_on | date |  |  |  |  |
| note | text |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| updated_at | timestamptz | no | now() |  |  |

- CHECK `clidp_account_stage_check`: `stage in ('approached', 'interested', 'agreed', 'filed', 'listed', 'ordering', 'declined')` - `0127_clidp_road.sql:7`
- INDEX `clidp_account_coach` (coach_id, stage) - `0127_clidp_road.sql:30`

#### `clidp_account_event`

Made at `0127_clidp_road.sql:32` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint | no |  | FK→clidp_account |  |
| stage | text | no |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `clidp_account_event_account` (account_id, at) - `0127_clidp_road.sql:41`

#### `clidp_rate`

Made at `0127_clidp_road.sql:45` · PK `id` · 9 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| unit_price | bigint | no |  |  |  |
| moq | integer |  |  |  |  |
| agreed_on | date | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| replaced_at | timestamptz |  |  |  |  |

- CHECK `clidp_rate_unit_price_check`: `unit_price >= 0` - `0127_clidp_road.sql:45`
- CHECK `clidp_rate_moq_check`: `moq > 0` - `0127_clidp_road.sql:45`
- INDEX `clidp_rate_customer` (customer_id) - `0127_clidp_road.sql:57`

#### `mt_listing`

Made at `0066_mt_listing.sql:3` · PK `id` · 8 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| branches | integer | no | 0 |  |  |
| listed | boolean | no | true |  |  |
| note | text |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |

- CHECK `mt_listing_branches_check`: `branches >= 0` - `0066_mt_listing.sql:3`
- INDEX `mt_listing_customer` (customer_id) - `0066_mt_listing.sql:14`

#### `complaint`

Made at `0100_complaints.sql:6` · PK `id` · 20 columns · FKs in: 1 · out: 6

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| kind | text | no |  |  |  |
| serious | boolean | no | false |  |  |
| customer_id | bigint |  |  | FK→customer |  |
| patient_name | text |  |  |  |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| batch_no | text |  |  |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| description | text | no |  |  |  |
| received_on | date | no |  |  |  |
| due_on | date | no |  |  |  |
| status | text | no | 'open' |  |  |
| owner_id | bigint |  |  | FK→person |  |
| fda_ref | text |  |  |  |  |
| outcome | text |  |  |  |  |
| reported_by | bigint | no |  | FK→person |  |
| reported_at | timestamptz | no | now() |  |  |
| closed_by | bigint |  |  | FK→person |  |
| closed_at | timestamptz |  |  |  |  |

- CHECK `complaint_kind_check`: `kind in ('quality', 'side_effect', 'delivery', 'service', 'other')` - `0100_complaints.sql:6`
- CHECK `complaint_status_check`: `status in ('open', 'investigating', 'closed')` - `0100_complaints.sql:6`
- INDEX `complaint_open` (status, due_on) where status <> 'closed' - `0100_complaints.sql:29`

#### `complaint_event`

Made at `0100_complaints.sql:31` · PK `id` · 5 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| complaint_id | bigint | no |  | FK→complaint |  |
| message | text | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `complaint_event_complaint` (complaint_id, at) - `0100_complaints.sql:39`

### 4.5 Orders and sales

#### `sales_order`

Made at `0008_orders.sql:4` · PK `id` · 96 columns · FKs in: 20 · out: 24

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| customer_id | bigint | no |  | FK→customer |  |
| medrep_id | bigint | no |  | FK→person |  |
| raised_by | bigint | no |  | FK→person |  |
| channel_id | bigint |  |  | FK→channel |  |
| status | text | no |  |  |  |
| held_from | text |  |  |  |  |
| flag_reason | text |  |  |  |  |
| payment_terms | text | no |  |  |  |
| payment_days | integer |  |  |  |  |
| delivery_address | text |  |  |  |  |
| receiver | text |  |  |  |  |
| receiver_phone | text |  |  |  |  |
| note | text |  |  |  |  |
| expected_on | date |  |  |  |  |
| warehouse_id | bigint |  |  | FK→warehouse |  |
| total | bigint | no | 0 |  |  |
| created_at | timestamptz | no | now() |  |  |
| submitted_at | timestamptz |  |  |  |  |
| approved_at | timestamptz |  |  |  |  |
| approved_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |
| customer_po | text |  |  |  | 0010_order_po.sql:2 |
| invoice_from | text | no | '2mg' |  | 0011_order_papers_targets.sql:4 |
| doctor_id | bigint |  |  | FK→customer | 0011_order_papers_targets.sql:6 |
| finance_checked_at | timestamptz |  |  |  | 0012_finance.sql:17 |
| finance_checked_by | bigint |  |  | FK→person | 0012_finance.sql:19 |
| packed_at | timestamptz |  |  |  | 0013_dispatch.sql:25 |
| packed_by | bigint |  |  | FK→person | 0013_dispatch.sql:27 |
| delivery_method | text |  |  |  | 0013_dispatch.sql:30 |
| courier | text |  |  |  | 0013_dispatch.sql:32 |
| tracking | text |  |  |  | 0013_dispatch.sql:34 |
| rider | text |  |  |  | 0013_dispatch.sql:36 |
| shipped_at | timestamptz |  |  |  | 0013_dispatch.sql:38 |
| shipped_by | bigint |  |  | FK→person | 0013_dispatch.sql:40 |
| delivered_on | date |  |  |  | 0013_dispatch.sql:42 |
| delivered_at | timestamptz |  |  |  | 0013_dispatch.sql:44 |
| delivered_by | bigint |  |  | FK→person | 0013_dispatch.sql:46 |
| received_by | text |  |  |  | 0013_dispatch.sql:49 |
| held_role | text |  |  |  | 0013_dispatch.sql:52 |
| lead_id | bigint |  |  | FK→lead | 0014_online.sql:95 |
| delivery_fee | bigint | no | 0 |  | 0016_websites.sql:26 |
| points_used | bigint | no | 0 |  | 0017_points_quotation.sql:30 |
| finance_check | boolean | no | true |  | 0019_order_checks.sql:4 |
| division | text |  |  |  | 0020_field_orders.sql:4 |
| sub_division | text |  |  |  | 0020_field_orders.sql:6 |
| payment_term | text |  |  |  | 0020_field_orders.sql:8 |
| sent_back_count | integer | no | 0 |  | 0022_send_back_and_requests.sql:3 |
| sent_back_reason | text |  |  |  | 0022_send_back_and_requests.sql:5 |
| sent_back_at | timestamptz |  |  |  | 0022_send_back_and_requests.sql:7 |
| sent_back_by | bigint |  |  | FK→person | 0022_send_back_and_requests.sql:9 |
| reply | text |  |  |  | 0022_send_back_and_requests.sql:11 |
| status_since | timestamptz | no | now() |  | 0023_step_times.sql:6 |
| dispatch_by | bigint |  |  | FK→person | 0024_dispatch_and_bell.sql:3 |
| dispatch_by_at | timestamptz |  |  |  | 0024_dispatch_and_bell.sql:5 |
| came_back_count | integer | no | 0 |  | 0024_dispatch_and_bell.sql:7 |
| came_back_reason | text |  |  |  | 0024_dispatch_and_bell.sql:9 |
| came_back_at | timestamptz |  |  |  | 0024_dispatch_and_bell.sql:11 |
| seat_id | bigint |  |  | FK→seat | 0026_org.sql:83 |
| waiting_stock_at | timestamptz |  |  |  | 0045_wait_for_stock.sql:3 |
| waiting_stock_by | bigint |  |  | FK→person | 0045_wait_for_stock.sql:5 |
| manage_by | bigint |  |  | FK→person | 0046_management_handles.sql:3 |
| manage_by_at | timestamptz |  |  |  | 0046_management_handles.sql:5 |
| no_proof_reason | text |  |  |  | 0047_finance_extras.sql:4 |
| no_proof_note | text |  |  |  | 0047_finance_extras.sql:7 |
| patient_order | boolean | no | false |  | 0049_order_papers.sql:11 |
| patient_name | text |  |  |  | 0049_order_papers.sql:13 |
| relief_kind | text |  |  |  | 0083_order_versions_and_relief.sql:39 |
| relief_id_no | text |  |  |  | 0083_order_versions_and_relief.sql:41 |
| relief_name | text |  |  |  | 0083_order_versions_and_relief.sql:43 |
| source | text |  |  |  | 0084_order_source.sql:5 |
| stock_reason | text |  |  |  | 0084_order_source.sql:7 |
| tracking_wait | text |  |  |  | 0089_dispatch_checks.sql:4 |
| address_checked_at | timestamptz |  |  |  | 0089_dispatch_checks.sql:6 |
| address_checked_by | bigint |  |  | FK→person | 0089_dispatch_checks.sql:8 |
| finance_by | bigint |  |  | FK→person | 0105_order_owners.sql:3 |
| finance_by_at | timestamptz |  |  |  | 0105_order_owners.sql:5 |
| pay_by | date |  |  |  | 0108_pay_by_date.sql:4 |
| papers_checked_by | bigint |  |  | FK→person | 0111_papers_checked.sql:4 |
| papers_checked_at | timestamptz |  |  |  | 0111_papers_checked.sql:6 |
| cod_collected | bigint |  |  |  | 0115_cod_cash.sql:5 |
| cod_collected_by | text |  |  |  | 0115_cod_cash.sql:7 |
| cod_noted_by | bigint |  |  | FK→person | 0115_cod_cash.sql:9 |
| cod_noted_at | timestamptz |  |  |  | 0115_cod_cash.sql:11 |
| order_type | text |  |  |  | 0118_order_type.sql:6 |
| headquarter | text |  |  |  | 0122_order_headquarter.sql:5 |
| no_rx_reason | text |  |  |  | 0122_order_headquarter.sql:7 |
| gl_number | text |  |  |  | 0123_order_gl.sql:5 |
| gl_amount | bigint |  |  |  | 0123_order_gl.sql:7 |
| gl_set_by | bigint |  |  | FK→person | 0123_order_gl.sql:9 |
| gl_set_at | timestamptz |  |  |  | 0123_order_gl.sql:11 |
| sold_as | text |  |  |  | 0156_moves_and_vacant_seats.sql:13 |
| covered | boolean | no | false |  | 0156_moves_and_vacant_seats.sql:15 |
| cover_lead_id | bigint |  |  | FK→person | 0156_moves_and_vacant_seats.sql:17 |
| doctor_area_id | bigint |  |  | FK→area | 0180_doctor_hq_rule.sql:25 |

- CHECK `sales_order_payment_terms_check`: `payment_terms in ('advance', 'cod', 'days')` - `0008_orders.sql:4`
- CHECK `sales_order_total_check`: `total >= 0` - `0008_orders.sql:4`
- CHECK `sales_order_status_check`: `status in ('draft', 'pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing', 'shipped', 'completed', 'on_hold', 'exception', 'cancelled')` - `0012_finance.sql:9`
- CHECK `sales_order_delivery_method_check`: `delivery_method in ('courier', 'rider', 'pickup')` - `0013_dispatch.sql:30`
- CHECK `sales_order_delivery_fee_check`: `delivery_fee >= 0` - `0016_websites.sql:26`
- CHECK `sales_order_points_used_check`: `points_used >= 0` - `0017_points_quotation.sql:30`
- CHECK `sales_order_relief_kind_check`: `relief_kind in ('senior', 'pwd')` - `0083_order_versions_and_relief.sql:39`
- CHECK `sales_order_no_proof_reason_check`: `no_proof_reason in ('on_terms', 'payment_to_follow', 'paid_no_slip', 'other')` - `0084_order_source.sql:11`
- CHECK `sales_order_cod_collected_check`: `cod_collected > 0` - `0115_cod_cash.sql:5`
- CHECK `sales_order_order_type_check`: `order_type in ('patient', 'senior_pwd', 'gl', 'po', 'no_po')` - `0118_order_type.sql:6`
- CHECK `sales_order_gl_amount_check`: `gl_amount >= 0` - `0123_order_gl.sql:7`
- CHECK `sales_order_invoice_from_check`: `invoice_from in ('2mg', 'gpi')` - `0159_company_codes.sql:15`
- INDEX `sales_order_status` (status, updated_at) - `0008_orders.sql:39`
- INDEX `sales_order_medrep` (medrep_id, created_at desc) - `0008_orders.sql:41`
- INDEX `sales_order_customer` (customer_id, created_at desc) - `0008_orders.sql:43`
- INDEX `sales_order_shipped` (shipped_at desc) where shipped_at is not null - `0013_dispatch.sql:63`
- INDEX `sales_order_lead` (lead_id) where lead_id is not null - `0021_customer_history.sql:7`
- INDEX `sales_order_seat` (seat_id) - `0026_org.sql:85`

#### `order_item`

Made at `0008_orders.sql:46` · PK `id` · 15 columns · FKs in: 2 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| qty | integer | no |  |  |  |
| price_kind | text | no |  |  |  |
| list_price | bigint | no |  |  |  |
| unit_price | bigint | no |  |  |  |
| price_reason | text |  |  |  |  |
| relief | boolean | no | false |  | 0014_online.sql:97 |
| free | boolean | no | false |  | 0020_field_orders.sql:10 |
| offer_id | bigint |  |  | FK→offer | 0086_offers.sql:29 |
| name_then | text |  |  |  | 0095_lines_as_billed.sql:5 |
| strength_then | text |  |  |  | 0095_lines_as_billed.sql:7 |
| form_then | text |  |  |  | 0095_lines_as_billed.sql:9 |
| vat_then | text |  |  |  | 0095_lines_as_billed.sql:11 |

- CHECK `order_item_qty_check`: `qty > 0` - `0008_orders.sql:46`
- CHECK `order_item_list_price_check`: `list_price >= 0` - `0008_orders.sql:46`
- CHECK `order_item_unit_price_check`: `unit_price >= 0` - `0008_orders.sql:46`
- INDEX `order_item_order` (order_id) - `0008_orders.sql:60`

#### `order_event`

Made at `0008_orders.sql:66` · PK `id` · 7 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| kind | text | no |  |  |  |
| stage | text |  |  |  |  |
| message | text | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `order_event_order` (order_id, at) - `0008_orders.sql:76`

#### `order_file`

Made at `0011_order_papers_targets.sql:11` · PK `id` · 12 columns · FKs in: 3 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| kind | text | no |  |  |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| hold_event_id | bigint |  |  | FK→order_event | 0047_finance_extras.sql:9 |
| store_key | text |  |  |  | 0051_file_store.sql:9 |

- CHECK `order_file_size_check`: `size > 0` - `0011_order_papers_targets.sql:11`
- CHECK `order_file_has_bytes`: `data is not null or store_key is not null` - `0051_file_store.sql:13`
- CHECK `order_file_kind_check`: `kind in ('po', 'hospital_doc', 'bir_2303', 'lto_permit', 'business_permit', 'payment_proof', 'prescription', 'valid_id', 'senior_id', 'med_cert', 'gl', 'dr', 'other')` - `0169_order_papers_to_customer.sql:8`
- INDEX `order_file_order` (order_id) where active - `0011_order_papers_targets.sql:24`

#### `order_step`

Made at `0023_step_times.sql:14` · PK `id` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| status | text | no |  |  |  |
| entered_at | timestamptz | no | now() |  |  |
| left_at | timestamptz |  |  |  |  |
| how | text |  |  |  | 0025_step_how.sql:3 |

- INDEX `order_step_order` (order_id, entered_at) - `0023_step_times.sql:22`
- INDEX `order_step_open` (status) where left_at is null - `0023_step_times.sql:24`

#### `order_version`

Made at `0083_order_versions_and_relief.sql:6` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| n | integer | no |  |  |  |
| kind | text | no |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| why | text |  |  |  |  |
| lines | jsonb | no |  |  |  |
| total | bigint | no |  |  |  |

- UNIQUE `order_version_order_id_n_key` (order_id, n) - `0083_order_versions_and_relief.sql:6`
- CHECK `order_version_kind_check`: `kind in ('placed', 'fixed', 'changed')` - `0083_order_versions_and_relief.sql:6`
- INDEX `order_version_order` (order_id, n desc) - `0083_order_versions_and_relief.sql:21`

#### `order_ask`

Made at `0093_order_ask.sql:6` · PK `id` · 11 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_to | bigint | no |  | FK→person |  |
| as_who | text | no |  |  |  |
| question | text | no |  |  |  |
| asked_at | timestamptz | no | now() |  |  |
| answer | boolean |  |  |  |  |
| answer_note | text |  |  |  |  |
| answered_at | timestamptz |  |  |  |  |
| withdrawn_at | timestamptz |  |  |  |  |

- CHECK `order_ask_as_who_check`: `as_who in ('team_lead', 'business_mentor')` - `0093_order_ask.sql:6`
- INDEX `order_ask_order` (order_id) - `0093_order_ask.sql:20`
- INDEX `order_ask_open` (asked_to) where answer is null and withdrawn_at is null - `0093_order_ask.sql:22`

#### `order_assignment`

Made at `0107_order_assignment.sql:4` · PK `id` · 7 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| desk | text | no |  |  |  |
| person_id | bigint |  |  | FK→person |  |
| how | text | no |  |  |  |
| at | timestamptz | no | now() |  |  |
| by_person | bigint |  |  | FK→person |  |

- CHECK `order_assignment_how_check`: `how in ('given', 'took', 'released', 'stopped')` - `0107_order_assignment.sql:4`
- CHECK `order_assignment_desk_check`: `desk in ('management', 'finance', 'dispatch')` - `0110_desk_screens.sql:13`
- INDEX `order_assignment_order` (order_id, desk, at) - `0107_order_assignment.sql:16`
- INDEX `order_assignment_person` (person_id, at) - `0107_order_assignment.sql:18`

#### `order_check`

Made at `0116_order_checks.sql:6` · PK `order_id, check_key` · 4 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| order_id | bigint | no |  | FK→sales_order |  |
| check_key | text | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- PK `order_check_pkey` (order_id, check_key)
- CHECK `order_check_check_key_check`: `check_key in ('papers', 'price', 'stock', 'customer', 'finance_papers', 'finance_dues', 'finance_credit')` - `0117_finance_checks.sql:7`

#### `counter`

Made at `0011_order_papers_targets.sql:29` · PK `name` · 2 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| name | text | no |  | PK |  |
| value | bigint | no |  |  |  |

#### `sales_target`

Made at `0011_order_papers_targets.sql:38` · PK `person_id, month` · 7 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| month | date | no |  |  |  |
| amount | bigint | no |  |  |  |
| set_by | bigint | no |  | FK→person |  |
| set_at | timestamptz | no | now() |  |  |
| tlb | integer |  |  |  | 0103_sales_calls_performance.sql:22 |
| billed | integer |  |  |  | 0103_sales_calls_performance.sql:24 |

- PK `sales_target_pkey` (person_id, month)
- CHECK `sales_target_month_check`: `extract(day from month) = 1` - `0011_order_papers_targets.sql:38`
- CHECK `sales_target_amount_check`: `amount >= 0` - `0011_order_papers_targets.sql:38`
- CHECK `sales_target_tlb_check`: `tlb >= 0` - `0103_sales_calls_performance.sql:22`
- CHECK `sales_target_billed_check`: `billed >= 0` - `0103_sales_calls_performance.sql:24`

#### `seat_target`

Made at `0056_seat_target.sql:5` · PK `seat_id, month` · 7 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| seat_id | bigint | no |  | FK→seat |  |
| month | date | no |  |  |  |
| amount | bigint | no |  |  |  |
| set_by | bigint | no |  | FK→person |  |
| set_at | timestamptz | no | now() |  |  |
| tlb | integer |  |  |  | 0103_sales_calls_performance.sql:26 |
| billed | integer |  |  |  | 0103_sales_calls_performance.sql:28 |

- PK `seat_target_pkey` (seat_id, month)
- CHECK `seat_target_month_check`: `extract(day from month) = 1` - `0056_seat_target.sql:5`
- CHECK `seat_target_amount_check`: `amount >= 0` - `0056_seat_target.sql:5`
- CHECK `seat_target_tlb_check`: `tlb >= 0` - `0103_sales_calls_performance.sql:26`
- CHECK `seat_target_billed_check`: `billed >= 0` - `0103_sales_calls_performance.sql:28`

#### `target_sheet_row`

Made at `0109_target_sheet.sql:5` · PK `id` · 13 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| month | date | no |  |  |  |
| sort | integer | no |  |  |  |
| head | text | no |  |  |  |
| channel | text | no |  |  |  |
| manager | text | no |  |  |  |
| salesperson | text | no |  |  |  |
| zoho_names | text[] | no | '{}' |  |  |
| hq | text |  |  |  |  |
| target | bigint | no | 0 |  |  |
| seat_id | bigint |  |  | FK→seat |  |
| set_by | bigint |  |  | FK→person |  |
| set_at | timestamptz | no | now() |  |  |

- UNIQUE `target_sheet_row_month_sort_key` (month, sort) - `0109_target_sheet.sql:5`
- CHECK `target_sheet_row_month_check`: `extract(day from month) = 1` - `0109_target_sheet.sql:5`
- CHECK `target_sheet_row_target_check`: `target >= 0` - `0109_target_sheet.sql:5`

#### `score_month`

Made at `0057_scores.sql:4` · PK `person_id, month, recipe` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| month | date | no |  |  |  |
| recipe | text | no |  |  |  |
| seat_id | bigint |  |  | FK→seat |  |
| total | integer | no |  |  |  |
| max | integer | no |  |  |  |
| capped | boolean | no | false |  |  |
| kpis | jsonb | no |  |  |  |
| locked_at | timestamptz | no | now() |  |  |

- PK `score_month_pkey` (person_id, month, recipe)
- CHECK `score_month_month_check`: `extract(day from month) = 1` - `0057_scores.sql:4`
- CHECK `score_month_total_check`: `total >= 0` - `0057_scores.sql:4`
- CHECK `score_month_max_check`: `max >= 0` - `0057_scores.sql:4`

#### `score_dispute`

Made at `0057_scores.sql:24` · PK `id` · 10 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| month | date | no |  |  |  |
| kpi | text | no |  |  |  |
| note | text | no |  |  |  |
| raised_at | timestamptz | no | now() |  |  |
| state | text | no | 'open' |  |  |
| answer | text |  |  |  |  |
| answered_by | bigint |  |  | FK→person |  |
| answered_at | timestamptz |  |  |  |  |

- CHECK `score_dispute_month_check`: `extract(day from month) = 1` - `0057_scores.sql:24`
- CHECK `score_dispute_state_check`: `state in ('open', 'upheld', 'turned_down')` - `0057_scores.sql:24`
- INDEX `score_dispute_person` (person_id, month) - `0057_scores.sql:37`

#### `huddle`

Made at `0058_huddle.sql:5` · PK `person_id, day` · 10 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| seat_id | bigint |  |  | FK→seat |  |
| sales | bigint | no | 0 |  |  |
| collected | bigint | no | 0 |  |  |
| visits | integer | no | 0 |  |  |
| invoiced | boolean | no | false |  |  |
| blocker | text |  |  |  |  |
| tomorrow | text |  |  |  |  |
| declared_at | timestamptz | no | now() |  |  |

- PK `huddle_pkey` (person_id, day)
- CHECK `huddle_sales_check`: `sales >= 0` - `0058_huddle.sql:5`
- CHECK `huddle_collected_check`: `collected >= 0` - `0058_huddle.sql:5`
- CHECK `huddle_visits_check`: `visits >= 0` - `0058_huddle.sql:5`

#### `sales_return`

Made at `0050_returns.sql:5` · PK `id` · 17 columns · FKs in: 1 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| order_id | bigint | no |  | FK→sales_order |  |
| status | text | no | 'requested' |  |  |
| reason | text | no |  |  |  |
| note | text |  |  |  |  |
| requested_by | bigint | no |  | FK→person |  |
| requested_at | timestamptz | no | now() |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| decided_note | text |  |  |  |  |
| received_by | bigint |  |  | FK→person |  |
| received_at | timestamptz |  |  |  |  |
| credit | bigint | no | 0 |  |  |
| goods | text | no | 'coming_back' |  | 0091_returns_hub_way.sql:10 |
| credited_by | bigint |  |  | FK→person | 0091_returns_hub_way.sql:13 |
| credited_at | timestamptz |  |  |  | 0091_returns_hub_way.sql:15 |

- CHECK `sales_return_reason_check`: `reason in ('expired', 'damaged', 'wrong_item', 'not_needed', 'other')` - `0050_returns.sql:5`
- CHECK `sales_return_credit_check`: `credit >= 0` - `0050_returns.sql:5`
- CHECK `sales_return_status_check`: `status in ('requested', 'approved', 'checked', 'received', 'rejected', 'cancelled')` - `0091_returns_hub_way.sql:7`
- CHECK `sales_return_goods_check`: `goods in ('coming_back', 'customer_keeps', 'not_shipped')` - `0091_returns_hub_way.sql:10`
- INDEX `sales_return_order` (order_id) - `0050_returns.sql:23`
- INDEX `sales_return_status` (status, requested_at) - `0050_returns.sql:25`

#### `sales_return_line`

Made at `0050_returns.sql:27` · PK `id` · 9 columns · FKs in: 0 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| return_id | bigint | no |  | FK→sales_return |  |
| order_item_id | bigint | no |  | FK→order_item |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| qty | integer | no |  |  |  |
| unit_price | integer | no |  |  |  |
| outcome | text |  |  |  |  |
| batch_id | bigint |  |  | FK→batch |  |
| warehouse_id | bigint |  |  | FK→warehouse |  |

- CHECK `sales_return_line_qty_check`: `qty > 0` - `0050_returns.sql:27`
- CHECK `sales_return_line_unit_price_check`: `unit_price >= 0` - `0050_returns.sql:27`
- CHECK `sales_return_line_outcome_check`: `outcome in ('restocked', 'damaged', 'missing', 'kept')` - `0091_returns_hub_way.sql:19`
- INDEX `sales_return_line_return` (return_id) - `0050_returns.sql:40`

#### `offer`

Made at `0086_offers.sql:5` · PK `id` · 14 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| buyer_kind | text |  |  |  |  |
| buy | integer | no | 1 |  |  |
| take | integer | no | 0 |  |  |
| price | integer |  |  |  |  |
| name | text | no |  |  |  |
| note | text |  |  |  |  |
| starts_on | date | no |  |  |  |
| ends_on | date |  |  |  |  |
| created_by | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| ended_at | timestamptz |  |  |  |  |
| ended_by | bigint |  |  | FK→person |  |

- CHECK `offer_buyer_kind_check`: `buyer_kind in ('hospital', 'doctor', 'patient', 'drugstore', 'distributor', 'government')` - `0086_offers.sql:5`
- CHECK `offer_buy_check`: `buy >= 1` - `0086_offers.sql:5`
- CHECK `offer_take_check`: `take >= 0` - `0086_offers.sql:5`
- CHECK `offer_price_check`: `price >= 0` - `0086_offers.sql:5`
- CHECK `offer_check`: `ends_on >= starts_on` - `0086_offers.sql:5`
- CHECK `offer_check1`: `take > 0 or price is not null` - `0086_offers.sql:5`
- INDEX `offer_medicine` (medicine_id, ends_on) where ended_at is null - `0086_offers.sql:26`

#### `promo`

Made at `0002_inventory.sql:46` · PK `id` · 8 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| name | text | no |  |  |  |
| amount | integer | no |  |  |  |
| starts_on | date | no |  |  |  |
| ends_on | date | no |  |  |  |
| created_by | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |

- CHECK `promo_amount_check`: `amount >= 0` - `0002_inventory.sql:46`
- CHECK `promo_check`: `ends_on >= starts_on` - `0002_inventory.sql:46`
- INDEX `promo_medicine` (medicine_id, ends_on) - `0002_inventory.sql:58`

#### `medicine_request`

Made at `0022_send_back_and_requests.sql:21` · PK `id` · 14 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  |  |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| name | text | no |  |  |  |
| strength | text |  |  |  |  |
| times | integer | no | 1 |  |  |
| qty | integer | no | 0 |  |  |
| status | text | no | 'open' |  |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_at | timestamptz | no | now() |  |  |
| last_asked_at | timestamptz | no | now() |  |  |
| answer | text |  |  |  |  |
| answered_by | bigint |  |  | FK→person |  |
| answered_at | timestamptz |  |  |  |  |

- CHECK `medicine_request_status_check`: `status in ('open', 'ordered', 'added', 'declined')` - `0022_send_back_and_requests.sql:21`
- UNIQUE INDEX `medicine_request_open_once` (lower(name), lower(coalesce (strength, ''))) where status = 'open' - `0022_send_back_and_requests.sql:38`
- INDEX `medicine_request_status` (status, last_asked_at desc) - `0022_send_back_and_requests.sql:41`

#### `medicine_request_ask`

Made at `0022_send_back_and_requests.sql:43` · PK `id` · 7 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| request_id | bigint | no |  | FK→medicine_request |  |
| person_id | bigint | no |  | FK→person |  |
| customer_id | bigint |  |  | FK→customer |  |
| qty | integer |  |  |  |  |
| note | text |  |  |  |  |
| at | timestamptz | no | now() |  |  |

- INDEX `medicine_request_ask_request` (request_id, at desc) - `0022_send_back_and_requests.sql:53`
- INDEX `medicine_request_ask_person` (person_id, at desc) - `0022_send_back_and_requests.sql:55`

#### `quotation_link`

Made at `0017_points_quotation.sql:80` · PK `id` · 8 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| lead_id | bigint | no |  | FK→lead |  |
| token_hash | text | no |  | UQ |  |
| snapshot | jsonb | no |  |  |  |
| expires_at | timestamptz | no |  |  |  |
| created_by | bigint |  |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| opened_at | timestamptz |  |  |  |  |

#### `gl_money_mark`

Made at `0162_gl_money_marks.sql:7` · PK `id` · 15 columns · FKs in: 0 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| payer | text | no |  |  |  |
| amount | bigint | no |  |  |  |
| paid_on | date | no |  |  |  |
| reference | text |  |  |  |  |
| note | text |  |  |  |  |
| proof_id | bigint |  |  | FK→order_file |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| state | text | no | 'waiting' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| reason | text |  |  |  |  |
| payment_id | bigint |  |  | FK→payment |  |

- CHECK `gl_money_mark_payer_check`: `payer in ('agency', 'patient')` - `0162_gl_money_marks.sql:7`
- CHECK `gl_money_mark_amount_check`: `amount > 0` - `0162_gl_money_marks.sql:7`
- CHECK `gl_money_mark_state_check`: `state in ('waiting', 'confirmed', 'refused')` - `0162_gl_money_marks.sql:7`
- INDEX `gl_money_mark_order` (order_id) - `0162_gl_money_marks.sql:26`
- INDEX `gl_money_mark_waiting` (order_id) where state = 'waiting' - `0162_gl_money_marks.sql:28`

### 4.6 Finance (CRM invoices and money)

#### `invoice`

Made at `0012_finance.sql:24` · PK `id` · 21 columns · FKs in: 2 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| order_id | bigint | no |  | UQ FK→sales_order |  |
| customer_id | bigint | no |  | FK→customer |  |
| invoice_from | text | no |  |  |  |
| terms | text | no |  |  |  |
| issued_on | date | no |  |  |  |
| due_on | date | no |  |  |  |
| total | bigint | no |  |  |  |
| vatable | bigint | no | 0 |  |  |
| vat | bigint | no | 0 |  |  |
| exempt | bigint | no | 0 |  |  |
| zero_rated | bigint | no | 0 |  |  |
| paid | bigint | no | 0 |  |  |
| refunded | bigint | no | 0 |  |  |
| status | text | no | 'open' |  |  |
| cancelled_reason | text |  |  |  |  |
| cancelled_at | timestamptz |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| credited | bigint | no | 0 |  | 0050_returns.sql:44 |

- CHECK `invoice_terms_check`: `terms in ('advance', 'cod', 'days')` - `0012_finance.sql:24`
- CHECK `invoice_total_check`: `total >= 0` - `0012_finance.sql:24`
- CHECK `invoice_vatable_check`: `vatable >= 0` - `0012_finance.sql:24`
- CHECK `invoice_vat_check`: `vat >= 0` - `0012_finance.sql:24`
- CHECK `invoice_exempt_check`: `exempt >= 0` - `0012_finance.sql:24`
- CHECK `invoice_zero_rated_check`: `zero_rated >= 0` - `0012_finance.sql:24`
- CHECK `invoice_paid_check`: `paid >= 0` - `0012_finance.sql:24`
- CHECK `invoice_refunded_check`: `refunded >= 0` - `0012_finance.sql:24`
- CHECK `invoice_status_check`: `status in ('open', 'paid', 'cancelled')` - `0012_finance.sql:24`
- CHECK `invoice_credited_check`: `credited >= 0` - `0050_returns.sql:44`
- CHECK `invoice_invoice_from_check`: `invoice_from in ('2mg', 'gpi')` - `0159_company_codes.sql:17`
- INDEX `invoice_status` (status, due_on) - `0012_finance.sql:49`
- INDEX `invoice_customer` (customer_id, status) - `0012_finance.sql:51`

#### `payment`

Made at `0012_finance.sql:56` · PK `id` · 24 columns · FKs in: 1 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| invoice_id | bigint | no |  | FK→invoice |  |
| customer_id | bigint | no |  | FK→customer |  |
| amount | bigint | no |  |  |  |
| method | text | no |  |  |  |
| reference | text |  |  |  |  |
| paid_on | date | no |  |  |  |
| proof_id | bigint |  |  | FK→order_file |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| removed_reason | text |  |  |  |  |
| removed_by | bigint |  |  | FK→person |  |
| removed_at | timestamptz |  |  |  |  |
| payer | text | no | 'customer' |  | 0017_points_quotation.sql:26 |
| credit_doc_id | bigint |  |  | FK→book_doc | 0092_customer_credit.sql:10 |
| credit_refund_id | bigint |  |  | FK→refund | 0092_customer_credit.sql:12 |
| money_account | text |  |  |  | 0096_crm_ledger.sql:18 |
| deduction_kind | text |  |  |  | 0099_deductions.sql:12 |
| tax_atc | text |  |  |  | 0167_bir_foundation.sql:149 |
| sawt_form | text |  |  |  | 0167_bir_foundation.sql:151 |
| payment_group_id | text |  |  |  | 0167_bir_foundation.sql:153 |
| bank_charges | bigint | no | 0 |  | 0168_finance_uat_capture.sql:11 |

- CHECK `payment_amount_check`: `amount > 0` - `0012_finance.sql:56`
- CHECK `payment_payer_check`: `payer in ('customer', 'agency')` - `0017_points_quotation.sql:26`
- CHECK `payment_method_check`: `method in ('cash', 'bank', 'check', 'ewallet', 'other', 'points', 'withholding', 'credit', 'deduction')` - `0099_deductions.sql:9`
- CHECK `payment_sawt_form_check`: `sawt_form in ('1702Q', '2550Q')` - `0167_bir_foundation.sql:151`
- CHECK `payment_bank_charges_check`: `bank_charges >= 0` - `0168_finance_uat_capture.sql:11`
- CHECK `payment_deduction_kind_check`: `deduction_kind in ('near_expiry', 'listing_fee', 'promo', 'penalty', 'other', 'gl_waived', 'retention')` - `0168_finance_uat_capture.sql:15`
- INDEX `payment_invoice` (invoice_id) where active - `0012_finance.sql:75`
- INDEX `payment_day` (paid_on desc, id desc) where active - `0012_finance.sql:77`
- INDEX `payment_customer` (customer_id, paid_on desc) where active - `0021_customer_history.sql:5`
- INDEX `payment_group_idx` (payment_group_id) where payment_group_id is not null - `0167_bir_foundation.sql:155`

#### `refund`

Made at `0012_finance.sql:81` · PK `id` · 10 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| invoice_id | bigint | no |  | FK→invoice |  |
| amount | bigint | no |  |  |  |
| method | text | no |  |  |  |
| reference | text |  |  |  |  |
| refunded_on | date | no |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| money_account | text |  |  |  | 0096_crm_ledger.sql:20 |

- CHECK `refund_amount_check`: `amount > 0` - `0012_finance.sql:81`
- CHECK `refund_method_check`: `method in ('cash', 'bank', 'check', 'ewallet', 'other', 'credit')` - `0092_customer_credit.sql:16`
- INDEX `refund_invoice` (invoice_id) - `0012_finance.sql:93`

#### `bank_import`

Made at `0102_bank_statements.sql:8` · PK `id` · 6 columns · FKs in: 1 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account | text | no |  |  |  |
| file_name | text |  |  |  |  |
| lines | integer | no | 0 |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

#### `bank_line`

Made at `0102_bank_statements.sql:17` · PK `id` · 14 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account | text | no |  |  |  |
| on_date | date | no |  |  |  |
| description | text |  |  |  |  |
| reference | text |  |  |  |  |
| amount | bigint | no |  |  |  |
| fingerprint | text | no |  | UQ |  |
| status | text | no | 'uncategorized' |  |  |
| entry_key | text |  |  |  |  |
| import_id | bigint |  |  | FK→bank_import |  |
| zoho_id | text |  |  | UQ |  |
| done_by | bigint |  |  | FK→person |  |
| done_at | timestamptz |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |

- CHECK `bank_line_amount_check`: `amount <> 0` - `0102_bank_statements.sql:17`
- CHECK `bank_line_status_check`: `status in ('uncategorized', 'matched', 'categorized', 'excluded')` - `0102_bank_statements.sql:17`
- INDEX `bank_line_account` (lower(account), status, on_date) - `0102_bank_statements.sql:38`
- UNIQUE INDEX `bank_line_entry` (entry_key) where entry_key is not null and status in ('matched', 'categorized') - `0102_bank_statements.sql:40`

#### `bank_reconciliation`

Made at `0102_bank_statements.sql:42` · PK `id` · 11 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account | text | no |  |  |  |
| start_date | date | no |  |  |  |
| end_date | date | no |  |  |  |
| opening | bigint | no |  |  |  |
| closing | bigint | no |  |  |  |
| status | text | no | 'done' |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| undone_by | bigint |  |  | FK→person |  |
| undone_at | timestamptz |  |  |  |  |

- CHECK `bank_reconciliation_status_check`: `status in ('done', 'undone')` - `0102_bank_statements.sql:42`

#### `bank_cleared`

Made at `0102_bank_statements.sql:56` · PK `reconciliation_id, entry_key` · 3 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| reconciliation_id | bigint | no |  | FK→bank_reconciliation |  |
| entry_key | text | no |  |  |  |
| amount | bigint | no |  |  |  |

- PK `bank_cleared_pkey` (reconciliation_id, entry_key)
- INDEX `bank_cleared_key` (entry_key) - `0102_bank_statements.sql:63`

#### `bank_rule`

Made at `0190_finance_automations.sql:25` (if not exists) · PK `id` · 9 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| pattern | text | no |  |  |  |
| direction | text | no |  |  |  |
| account_name | text | no |  |  |  |
| note | text |  |  |  |  |
| active | boolean | no | true |  |  |
| created_by | bigint |  |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |

- CHECK `bank_rule_direction_check`: `direction in ('out', 'in')` - `0190_finance_automations.sql:25`

### 4.7 Books (accounting ledger) and tax

#### `book_doc`

Made at `0069_books.sql:50` · PK `id` · 37 columns · FKs in: 10 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| kind | text | no |  |  |  |
| zoho_id | text |  |  |  |  |
| number | text | no |  |  |  |
| reference | text |  |  |  |  |
| doc_date | date | no |  |  |  |
| due_date | date |  |  |  |  |
| status | text | no |  |  |  |
| supplier_id | bigint |  |  | FK→supplier |  |
| customer_id | bigint |  |  | FK→customer |  |
| party_name | text |  |  |  |  |
| currency | text | no | 'PHP' |  |  |
| fx_rate | numeric(14, 6) | no | 1 |  |  |
| sub_total | bigint |  |  |  |  |
| total | bigint | no | 0 |  |  |
| balance | bigint | no | 0 |  |  |
| payment_terms | text |  |  |  |  |
| notes | text |  |  |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |
| purchase_id | bigint |  |  | FK→purchase |  |
| created_by | bigint |  |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| zoho_created | timestamptz |  |  |  |  |
| zoho_modified | timestamptz |  |  |  |  |
| warehouse_id | bigint |  |  | FK→warehouse | 0072_book_actions.sql:4 |
| voided_by | bigint |  |  | FK→person | 0072_book_actions.sql:6 |
| voided_at | timestamptz |  |  |  | 0072_book_actions.sql:8 |
| void_reason | text |  |  |  | 0072_book_actions.sql:10 |
| money_account | text |  |  |  | 0078_ledger_columns.sql:4 |
| from_account | text |  |  |  | 0078_ledger_columns.sql:6 |
| party_account | text |  |  |  | 0078_ledger_columns.sql:8 |
| bank_charges | numeric(18, 2) |  |  |  | 0080_bank_charges.sql:4 |
| withheld | numeric(18, 2) |  |  |  | 0082_withheld_tax.sql:5 |
| tax_account | text |  |  |  | 0082_withheld_tax.sql:7 |
| reverse_on | date |  |  |  | 0101_books_writes.sql:65 |
| reversal_of | bigint |  |  | FK→book_doc | 0101_books_writes.sql:67 |
| company | text |  | '2mg' |  | 0167_bir_foundation.sql:137 |

- CHECK `book_doc_currency_check`: `currency ~ '^[A-Z]{3}$'` - `0069_books.sql:50`
- CHECK `book_doc_fx_rate_check`: `fx_rate > 0` - `0069_books.sql:50`
- CHECK `book_doc_kind_check`: `kind in ('purchase_order', 'purchase_receive', 'bill', 'vendor_payment', 'vendor_credit', 'sales_order', 'invoice', 'customer_payment', 'sales_return', 'credit_note', 'package', 'shipment', 'transfer_order', 'adjustment', 'expense', 'journal', 'transfer_fund', 'deposit', 'refund', 'recurring_bill', 'recurring_expens...` - `0077_ledger.sql:25`
- CHECK `book_doc_company_check`: `company in ('2mg', 'gpi')` - `0167_bir_foundation.sql:137`
- UNIQUE INDEX `book_doc_zoho` (kind, zoho_id) where zoho_id is not null - `0069_books.sql:84`
- INDEX `book_doc_list` (kind, doc_date desc, id desc) - `0069_books.sql:86`
- INDEX `book_doc_number` (kind, lower(number)) - `0069_books.sql:88`
- INDEX `book_doc_supplier` (supplier_id, kind) - `0069_books.sql:90`
- INDEX `book_doc_customer` (customer_id, kind) - `0069_books.sql:92`
- INDEX `book_doc_money` (lower(money_account)) where money_account is not null - `0078_ledger_columns.sql:39`
- INDEX `book_doc_invoice_seller` ((coalesce (fields ->> 'Sales Person', fields ->> 'salesperson_name'))) where kind = 'invoice' and zoho_id is not null - `0136_speed_seller_indexes.sql:5`
- INDEX `book_doc_open` (kind, customer_id, due_date) where balance > 0 - `0137_speed_open_documents.sql:5`
- INDEX `book_doc_company_date` (company, doc_date desc) where company is not null - `0167_bir_foundation.sql:147`

#### `book_line`

Made at `0069_books.sql:98` · PK `id` · 21 columns · FKs in: 1 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| doc_id | bigint | no |  | FK→book_doc |  |
| n | integer | no |  |  |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| item_name | text |  |  |  |  |
| sku | text |  |  |  |  |
| description | text |  |  |  |  |
| account | text |  |  |  |  |
| warehouse | text |  |  |  |  |
| unit | text |  |  |  |  |
| qty | numeric(16, 3) |  |  |  |  |
| rate | numeric(18, 4) |  |  |  |  |
| tax_name | text |  |  |  |  |
| tax_pct | numeric(7, 3) |  |  |  |  |
| tax_amount | bigint |  |  |  |  |
| amount | bigint |  |  |  |  |
| qty_done | jsonb | no | '{}'::jsonb |  |  |
| batches | jsonb | no | '[]'::jsonb |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |
| from_line | bigint |  |  | FK→book_line | 0072_book_actions.sql:12 |
| batch_id | bigint |  |  | FK→batch | 0072_book_actions.sql:16 |

- INDEX `book_line_doc` (doc_id, n) - `0069_books.sql:121`
- INDEX `book_line_medicine` (medicine_id) - `0069_books.sql:123`
- INDEX `book_line_from` (from_line) - `0072_book_actions.sql:14`

#### `book_link`

Made at `0069_books.sql:128` · PK `id` · 5 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| from_doc | bigint | no |  | FK→book_doc |  |
| to_doc | bigint | no |  | FK→book_doc |  |
| amount | bigint |  |  |  |  |
| on_date | date |  |  |  |  |

- UNIQUE `book_link_from_doc_to_doc_key` (from_doc, to_doc) - `0069_books.sql:128`
- INDEX `book_link_to` (to_doc) - `0069_books.sql:137`

#### `book_item`

Made at `0074_book_items.sql:4` · PK `id` · 16 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text | no |  | UQ |  |
| name | text | no |  |  |  |
| sku | text |  |  |  |  |
| status | text | no | 'active' |  |  |
| item_type | text |  |  |  |  |
| unit | text |  |  |  |  |
| rate | bigint |  |  |  |  |
| purchase_rate | bigint |  |  |  |  |
| reorder_level | numeric(16, 3) |  |  |  |  |
| zoho_stock | jsonb | no | '{}'::jsonb |  |  |
| batches | jsonb | no | '[]'::jsonb |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| zoho_created | timestamptz |  |  |  |  |
| zoho_modified | timestamptz |  |  |  |  |

- INDEX `book_item_sku` (lower(sku)) - `0074_book_items.sql:25`
- INDEX `book_item_medicine` (medicine_id) - `0074_book_items.sql:27`

#### `book_price_list`

Made at `0074_book_items.sql:30` · PK `id` · 10 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text | no |  | UQ |  |
| name | text | no |  |  |  |
| currency | text |  |  |  |  |
| kind | text |  |  |  |  |
| details | text |  |  |  |  |
| scheme | text |  |  |  |  |
| rounding | text |  |  |  |  |
| status | text |  |  |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |

#### `book_file`

Made at `0075_book_files.sql:4` · PK `id` · 11 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| doc_id | bigint | no |  | FK→book_doc |  |
| zoho_id | text |  |  | UQ |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| key | text |  |  |  |  |
| uploaded_by | text |  |  |  |  |
| uploaded_on | text |  |  |  |  |
| added_at | timestamptz | no | now() |  |  |

- INDEX `book_file_doc` (doc_id) - `0075_book_files.sql:18`

#### `book_account`

Made at `0077_ledger.sql:6` · PK `id` · 13 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text |  |  | UQ |  |
| name | text | no |  |  |  |
| code | text |  |  |  |  |
| type | text | no |  |  |  |
| parent_id | bigint |  |  | FK→book_account |  |
| description | text |  |  |  |  |
| currency | text | no | 'PHP' |  |  |
| active | boolean | no | true |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |
| created_by | bigint |  |  | FK→person | 0101_books_writes.sql:71 |
| created_at | timestamptz |  |  |  | 0101_books_writes.sql:73 |
| owner_company | text |  |  |  | 0167_bir_foundation.sql:135 |

- CHECK `book_account_owner_company_check`: `owner_company in ('2mg', 'gpi')` - `0167_bir_foundation.sql:135`
- UNIQUE INDEX `book_account_name` (lower(name)) - `0077_ledger.sql:20`

#### `book_activity`

Made at `0077_ledger.sql:35` · PK `id` · 12 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text |  |  | UQ |  |
| at | timestamptz |  |  |  |  |
| user_name | text |  |  |  |  |
| role_name | text |  |  |  |  |
| operation | text |  |  |  |  |
| transaction_type | text |  |  |  |  |
| transaction_id | text |  |  |  |  |
| transaction_name | text |  |  |  |  |
| customer_name | text |  |  |  |  |
| description | text |  |  |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |

- INDEX `book_activity_at` (at desc) - `0077_ledger.sql:50`
- INDEX `book_activity_doc` (transaction_id) - `0077_ledger.sql:52`

#### `book_ledger`

Made at `0079_book_ledger.sql:106` · PK `**none**` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| doc_id | bigint | no |  | FK→book_doc |  |
| kind | text | no |  |  |  |
| on_date | date | no |  |  |  |
| account | text |  |  |  |  |
| debit | bigint | no | 0 |  |  |
| credit | bigint | no | 0 |  |  |

- INDEX `book_ledger_account` (lower(account), on_date desc) - `0079_book_ledger.sql:115`
- INDEX `book_ledger_doc` (doc_id) - `0079_book_ledger.sql:117`

#### `book_option`

Made at `0101_books_writes.sql:8` · PK `field, value` · 4 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| field | text | no |  |  |  |
| value | text | no |  |  |  |
| sort | integer | no | 0 |  |  |
| active | boolean | no | true |  |  |

- PK `book_option_pkey` (field, value)

#### `book_tax`

Made at `0101_books_writes.sql:29` · PK `id` · 5 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  | UQ |  |
| pct | numeric(7, 3) | no |  |  |  |
| kind | text | no |  |  |  |
| active | boolean | no | true |  |  |

- CHECK `book_tax_kind_check`: `kind in ('vat', 'withholding', 'other')` - `0101_books_writes.sql:29`

#### `book_lock`

Made at `0101_books_writes.sql:44` · PK `module` · 5 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| module | text | no |  | PK |  |
| lock_date | date | no |  |  |  |
| reason | text |  |  |  |  |
| locked_by | bigint |  |  | FK→person |  |
| locked_at | timestamptz | no | now() |  |  |

- CHECK `book_lock_module_check`: `module in ('all', 'sales', 'purchases', 'banking', 'accountant')` - `0101_books_writes.sql:44`

#### `book_lock_event`

Made at `0101_books_writes.sql:52` · PK `id` · 7 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| module | text | no |  |  |  |
| action | text | no |  |  |  |
| lock_date | date |  |  |  |  |
| reason | text |  |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `book_lock_event_action_check`: `action in ('lock', 'unlock')` - `0101_books_writes.sql:52`

#### `supplier_person`

Made at `0069_books.sql:37` · PK `id` · 9 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| supplier_id | bigint | no |  | FK→supplier |  |
| zoho_id | text |  |  | UQ |  |
| name | text | no |  |  |  |
| email | text |  |  |  |  |
| phone | text |  |  |  |  |
| mobile | text |  |  |  |  |
| designation | text |  |  |  |  |
| fields | jsonb | no | '{}'::jsonb |  |  |

#### `bir_taxpayer_profile`

Made at `0167_bir_foundation.sql:7` (if not exists) · PK `company` · 12 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| company | text | no |  | PK |  |
| registered_name | text | no |  |  |  |
| trade_name | text | no |  |  |  |
| tin | text |  |  |  |  |
| branch_code | text | no | '00000' |  |  |
| rdo_code | text |  |  |  |  |
| registered_address | text |  |  |  |  |
| regime | text | no | 'vat' |  |  |
| fiscal_month_end | integer | no | 12 |  |  |
| is_tamp | boolean | no | true |  |  |
| updated_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |

- CHECK `bir_taxpayer_profile_company_check`: `company in ('2mg', 'gpi')` - `0167_bir_foundation.sql:7`
- CHECK `bir_taxpayer_profile_regime_check`: `regime in ('vat', 'non_vat')` - `0167_bir_foundation.sql:7`
- CHECK `bir_taxpayer_profile_fiscal_month_end_check`: `fiscal_month_end between 1 and 12` - `0167_bir_foundation.sql:7`

#### `bir_atc_rate`

Made at `0167_bir_foundation.sql:29` (if not exists) · PK `code` · 6 columns · FKs in: 1 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| code | text | no |  | PK |  |
| description | text | no |  |  |  |
| rate_bps | integer | no |  |  |  |
| category | text | no |  |  |  |
| bir_form | text | no |  |  |  |
| active | boolean | no | true |  |  |

- CHECK `bir_atc_rate_rate_bps_check`: `rate_bps >= 0` - `0167_bir_foundation.sql:29`
- CHECK `bir_atc_rate_category_check`: `category in ('ewt', 'vat_withholding', 'final')` - `0167_bir_foundation.sql:29`
- CHECK `bir_atc_rate_bir_form_check`: `bir_form in ('1601-EQ', '2550Q', '1601-FQ')` - `0167_bir_foundation.sql:29`

#### `finance_account_map`

Made at `0167_bir_foundation.sql:61` (if not exists) · PK `company, role_key` · 5 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| company | text | no |  |  |  |
| role_key | text | no |  |  |  |
| account_name | text | no |  |  |  |
| updated_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |

- PK `finance_account_map_pkey` (company, role_key)
- CHECK `finance_account_map_company_check`: `company in ('2mg', 'gpi')` - `0167_bir_foundation.sql:61`

#### `book_doc_tax_meta`

Made at `0167_bir_foundation.sql:95` (if not exists) · PK `doc_id` · 16 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| doc_id | bigint | no |  | PK FK→book_doc |  |
| supplier_origin | text |  |  |  |  |
| vat_kind | text |  |  |  |  |
| purchase_type | text |  |  |  |  |
| atc_code | text |  |  | FK→bir_atc_rate.code |  |
| ewt_base_centavos | bigint | no | 0 |  |  |
| ewt_centavos | bigint | no | 0 |  |  |
| no_withholding_reason | text |  |  |  |  |
| no_withholding_note | text |  |  |  |  |
| import_ieird_no | text |  |  |  |  |
| import_assessment_date | date |  |  |  |  |
| import_dutiable_centavos | bigint |  |  |  |  |
| import_vat_centavos | bigint |  |  |  |  |
| updated_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |
| manual_vat_centavos | bigint |  |  |  | 0168_finance_uat_capture.sql:9 |

- CHECK `book_doc_tax_meta_supplier_origin_check`: `supplier_origin in ('local', 'foreign')` - `0167_bir_foundation.sql:95`
- CHECK `book_doc_tax_meta_vat_kind_check`: `vat_kind in ('vat', 'zero', 'exempt', 'none')` - `0167_bir_foundation.sql:95`
- CHECK `book_doc_tax_meta_purchase_type_check`: `purchase_type in ('services', 'capital_goods', 'other_goods', 'importation')` - `0167_bir_foundation.sql:95`
- CHECK `book_doc_tax_meta_no_withholding_reason_check`: `no_withholding_reason in ('foreign', 'not_covered', 'government', 'exempt_charge', 'other')` - `0167_bir_foundation.sql:95`
- CHECK `book_doc_tax_meta_manual_vat_centavos_check`: `manual_vat_centavos is null or manual_vat_centavos >= 0` - `0168_finance_uat_capture.sql:9`

#### `bir_filing_log`

Made at `0167_bir_foundation.sql:115` (if not exists) · PK `id` · 13 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| company | text | no |  |  |  |
| form_code | text | no |  |  |  |
| period_label | text | no |  |  |  |
| period_from | date | no |  |  |  |
| period_to | date | no |  |  |  |
| filed_on | date |  |  |  |  |
| reference_no | text |  |  |  |  |
| amount_due_centavos | bigint |  |  |  |  |
| status | text | no | 'draft' |  |  |
| notes | text |  |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `bir_filing_log_company_check`: `company in ('2mg', 'gpi')` - `0167_bir_foundation.sql:115`
- CHECK `bir_filing_log_status_check`: `status in ('draft', 'filed', 'paid', 'amended')` - `0167_bir_foundation.sql:115`
- INDEX `bir_filing_log_company_period` (company, period_from desc, form_code) - `0167_bir_foundation.sql:131`

### 4.8 Inventory and purchasing

#### `warehouse`

Made at `0002_inventory.sql:3` · PK `id` · 5 columns · FKs in: 8 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| name | text | no |  |  |  |
| is_default | boolean | no | false |  |  |
| active | boolean | no | true |  |  |

- UNIQUE INDEX `warehouse_one_default` (is_default) where is_default - `0002_inventory.sql:12`

#### `medicine`

Made at `0002_inventory.sql:15` · PK `id` · 26 columns · FKs in: 26 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| name | text | no |  |  |  |
| generic | text |  |  |  |  |
| strength | text |  |  |  |  |
| form | text |  |  |  |  |
| pack | text |  |  |  |  |
| rx | boolean | no | true |  |  |
| vat | text | no | 'exempt' |  |  |
| reorder_level | integer | no | 0 |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |
| sku | text |  |  |  | 0004_medicine_details.sql:4 |
| unit | text |  |  |  | 0004_medicine_details.sql:6 |
| manufacturer | text |  |  |  | 0004_medicine_details.sql:8 |
| brand | text |  |  |  | 0004_medicine_details.sql:10 |
| category | text |  |  |  | 0004_medicine_details.sql:12 |
| pack_size | integer | no | 1 |  | 0005_pieces.sql:6 |
| srp | integer |  |  |  | 0055_medicine_list_and_receivables.sql:6 |
| srp_pack | integer |  |  |  | 0055_medicine_list_and_receivables.sql:8 |
| shelf_life_months | integer |  |  |  | 0055_medicine_list_and_receivables.sql:11 |
| list_note | text |  |  |  | 0055_medicine_list_and_receivables.sql:14 |
| cold_chain | boolean | no | false |  | 0055_medicine_list_and_receivables.sql:17 |
| cold_box | boolean | no | false |  | 0090_cold_box.sql:5 |
| no_samples | boolean | no | false |  | 0097_samples.sql:7 |
| web_id | uuid |  |  | UQ | 0120_web_catalog.sql:5 |

- CHECK `medicine_vat_check`: `vat in ('exempt', 'vat12', 'zero')` - `0002_inventory.sql:15`
- CHECK `medicine_reorder_level_check`: `reorder_level >= 0` - `0002_inventory.sql:15`
- CHECK `medicine_pack_size_check`: `pack_size >= 1` - `0005_pieces.sql:6`
- CHECK `medicine_srp_check`: `srp >= 0` - `0055_medicine_list_and_receivables.sql:6`
- CHECK `medicine_srp_pack_check`: `srp_pack >= 0` - `0055_medicine_list_and_receivables.sql:8`
- CHECK `medicine_shelf_life_months_check`: `shelf_life_months between 1 and 240` - `0055_medicine_list_and_receivables.sql:11`
- UNIQUE INDEX `medicine_once` (lower(name), lower(coalesce (strength, ''))) - `0002_inventory.sql:31`
- UNIQUE INDEX `medicine_sku_once` (lower(sku)) where sku is not null - `0004_medicine_details.sql:15`

#### `medicine_price`

Made at `0002_inventory.sql:35` · PK `medicine_id, buyer_type` · 4 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| medicine_id | bigint | no |  | FK→medicine |  |
| buyer_type | text | no |  |  |  |
| amount | integer | no |  |  |  |
| pack_amount | integer |  |  |  | 0005_pieces.sql:8 |

- PK `medicine_price_pkey` (medicine_id, buyer_type)
- CHECK `medicine_price_buyer_type_check`: `buyer_type in ('patient', 'hospital', 'doctor', 'distributor', 'drugstore', 'bidding')` - `0002_inventory.sql:35`
- CHECK `medicine_price_amount_check`: `amount >= 0` - `0002_inventory.sql:35`
- CHECK `medicine_price_pack_amount_check`: `pack_amount >= 0` - `0005_pieces.sql:8`

#### `medicine_sku`

Made at `0055_medicine_list_and_receivables.sql:23` · PK `id` · 3 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| sku | text | no |  |  |  |

- UNIQUE INDEX `medicine_sku_any_once` (lower(sku)) - `0055_medicine_list_and_receivables.sql:29`
- INDEX `medicine_sku_medicine` (medicine_id) - `0055_medicine_list_and_receivables.sql:31`

#### `price_change`

Made at `0002_inventory.sql:62` · PK `id` · 7 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| what | text | no |  |  |  |
| old_amount | integer |  |  |  |  |
| new_amount | integer |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `price_change_medicine` (medicine_id, at desc) - `0002_inventory.sql:72`

#### `batch`

Made at `0002_inventory.sql:75` · PK `id` · 7 columns · FKs in: 9 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| batch_no | text | no |  |  |  |
| expires_on | date | no |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| unit_cost | bigint |  |  |  | 0003_purchasing.sql:86 |
| purchase_line_id | bigint |  |  | FK→purchase_line | 0003_purchasing.sql:88 |

- UNIQUE `batch_medicine_id_batch_no_key` (medicine_id, batch_no) - `0002_inventory.sql:75`
- CHECK `batch_unit_cost_check`: `unit_cost >= 0` - `0003_purchasing.sql:86`
- INDEX `batch_expiry` (expires_on) - `0002_inventory.sql:84`

#### `batch_cost_change`

Made at `0133_cost_kept.sql:20` · PK `id` · 7 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| batch_id | bigint | no |  | FK→batch |  |
| at | timestamptz | no | now() |  |  |
| was | bigint | no |  |  |  |
| now | bigint | no |  |  |  |
| out_qty | integer | no |  |  |  |
| sample_qty | integer | no |  |  |  |

- INDEX `batch_cost_change_batch` (batch_id) - `0133_cost_kept.sql:31`

#### `stock`

Made at `0002_inventory.sql:88` · PK `batch_id, warehouse_id` · 3 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| batch_id | bigint | no |  | FK→batch |  |
| warehouse_id | bigint | no |  | FK→warehouse |  |
| qty | integer | no |  |  |  |

- PK `stock_pkey` (batch_id, warehouse_id)
- CHECK `stock_qty_check`: `qty >= 0` - `0002_inventory.sql:88`
- INDEX `stock_warehouse` (warehouse_id) - `0002_inventory.sql:95`

#### `stock_move`

Made at `0002_inventory.sql:99` · PK `id` · 11 columns · FKs in: 0 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| batch_id | bigint | no |  | FK→batch |  |
| warehouse_id | bigint | no |  | FK→warehouse |  |
| qty | integer | no |  |  |  |
| kind | text | no |  |  |  |
| ref | text |  |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| unit_cost | bigint |  |  |  | 0133_cost_kept.sql:5 |

- CHECK `stock_move_qty_check`: `qty <> 0` - `0002_inventory.sql:99`
- CHECK `stock_move_kind_check`: `kind in ('receive', 'move_out', 'move_in', 'count', 'deliver', 'return', 'sample_out')` - `0097_samples.sql:11`
- INDEX `stock_move_medicine` (medicine_id, at desc) - `0002_inventory.sql:112`

#### `stock_news`

Made at `0002_inventory.sql:135` · PK `id` · 7 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| kind | text | no |  |  |  |
| message | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| closed_at | timestamptz |  |  |  |  |

- CHECK `stock_news_kind_check`: `kind in ('out', 'low', 'back', 'note')` - `0002_inventory.sql:135`
- INDEX `stock_news_open` (created_at desc) where closed_at is null - `0002_inventory.sql:145`

#### `supplier`

Made at `0003_purchasing.sql:15` · PK `id` · 21 columns · FKs in: 3 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| country | text |  |  |  |  |
| currency | text | no | 'USD' |  |  |
| contact | text |  |  |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |
| zoho_id | text |  |  |  | 0069_books.sql:9 |
| company_name | text |  |  |  | 0069_books.sql:13 |
| email | text |  |  |  | 0069_books.sql:15 |
| phone | text |  |  |  | 0069_books.sql:17 |
| mobile | text |  |  |  | 0069_books.sql:19 |
| website | text |  |  |  | 0069_books.sql:21 |
| payment_terms | text |  |  |  | 0069_books.sql:23 |
| tin | text |  |  |  | 0069_books.sql:25 |
| billing_address | text |  |  |  | 0069_books.sql:27 |
| shipping_address | text |  |  |  | 0069_books.sql:29 |
| fields | jsonb | no | '{}'::jsonb |  | 0069_books.sql:31 |
| zoho_created | timestamptz |  |  |  | 0069_books.sql:33 |
| opening_credits | bigint | no | 0 |  | 0070_supplier_opening_credits.sql:4 |
| opening_payables | bigint | no | 0 |  | 0071_supplier_opening_payables.sql:3 |

- CHECK `supplier_currency_check`: `currency ~ '^[A-Z]{3}$'` - `0003_purchasing.sql:15`
- CHECK `supplier_opening_credits_check`: `opening_credits >= 0` - `0070_supplier_opening_credits.sql:4`
- CHECK `supplier_opening_payables_check`: `opening_payables >= 0` - `0071_supplier_opening_payables.sql:3`
- UNIQUE INDEX `supplier_once` (lower(name)) - `0003_purchasing.sql:25`
- UNIQUE INDEX `supplier_zoho` (zoho_id) where zoho_id is not null - `0069_books.sql:11`

#### `purchase`

Made at `0003_purchasing.sql:30` · PK `id` · 17 columns · FKs in: 3 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| supplier_id | bigint | no |  | FK→supplier |  |
| warehouse_id | bigint | no |  | FK→warehouse |  |
| state | text | no | 'ordered' |  |  |
| ordered_on | date | no |  |  |  |
| expected_on | date | no |  |  |  |
| currency | text | no |  |  |  |
| fx_rate | numeric(14, 6) | no |  |  |  |
| supplier_ref | text |  |  |  |  |
| note | text |  |  |  |  |
| goods_total | bigint | no | 0 |  |  |
| extras_total | bigint | no | 0 |  |  |
| created_by | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| received_by | bigint |  |  | FK→person |  |
| received_at | timestamptz |  |  |  |  |

- CHECK `purchase_state_check`: `state in ('ordered', 'received', 'cancelled')` - `0003_purchasing.sql:30`
- CHECK `purchase_currency_check`: `currency ~ '^[A-Z]{3}$'` - `0003_purchasing.sql:30`
- CHECK `purchase_fx_rate_check`: `fx_rate > 0` - `0003_purchasing.sql:30`
- CHECK `purchase_goods_total_check`: `goods_total >= 0` - `0003_purchasing.sql:30`
- CHECK `purchase_extras_total_check`: `extras_total >= 0` - `0003_purchasing.sql:30`
- INDEX `purchase_state` (state, expected_on) - `0003_purchasing.sql:50`

#### `purchase_line`

Made at `0003_purchasing.sql:55` · PK `id` · 12 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| purchase_id | bigint | no |  | FK→purchase |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| qty | integer | no |  |  |  |
| unit_cost | numeric(14, 4) | no |  |  |  |
| received_qty | integer |  |  |  |  |
| batch_id | bigint |  |  | FK→batch |  |
| goods | bigint | no | 0 |  |  |
| extras | bigint | no | 0 |  |  |
| landed_unit | bigint | no | 0 |  |  |
| shelf_before | integer |  |  |  | 0033_batch_cost_replay.sql:4 |
| cost_before | integer |  |  |  | 0033_batch_cost_replay.sql:6 |

- UNIQUE `purchase_line_purchase_id_medicine_id_key` (purchase_id, medicine_id) - `0003_purchasing.sql:55`
- CHECK `purchase_line_qty_check`: `qty > 0` - `0003_purchasing.sql:55`
- CHECK `purchase_line_unit_cost_check`: `unit_cost >= 0` - `0003_purchasing.sql:55`
- CHECK `purchase_line_received_qty_check`: `received_qty >= 0` - `0003_purchasing.sql:55`
- CHECK `purchase_line_goods_check`: `goods >= 0` - `0003_purchasing.sql:55`
- CHECK `purchase_line_extras_check`: `extras >= 0` - `0003_purchasing.sql:55`
- CHECK `purchase_line_landed_unit_check`: `landed_unit >= 0` - `0003_purchasing.sql:55`
- INDEX `purchase_line_medicine` (medicine_id) - `0003_purchasing.sql:69`

#### `purchase_cost`

Made at `0003_purchasing.sql:73` · PK `id` · 5 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| purchase_id | bigint | no |  | FK→purchase |  |
| kind | text | no |  |  |  |
| amount | bigint | no |  |  |  |
| note | text |  |  |  |  |

- CHECK `purchase_cost_kind_check`: `kind in ('freight', 'packaging', 'customs', 'insurance', 'transport', 'other')` - `0003_purchasing.sql:73`
- CHECK `purchase_cost_amount_check`: `amount >= 0` - `0003_purchasing.sql:73`
- INDEX `purchase_cost_purchase` (purchase_id) - `0003_purchasing.sql:81`

#### `sample_request`

Made at `0097_samples.sql:14` · PK `id` · 17 columns · FKs in: 1 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| lines | jsonb | no |  |  |  |
| note | text |  |  |  |  |
| status | text | no | 'submitted' |  |  |
| asked_by | bigint | no |  | FK→person |  |
| asked_at | timestamptz | no | now() |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| reject_reason | text |  |  |  |  |
| issued_by | bigint |  |  | FK→person |  |
| issued_at | timestamptz |  |  |  |  |
| issued_from | bigint |  |  | FK→warehouse |  |
| issued_lines | jsonb |  |  |  |  |
| received_at | timestamptz |  |  |  |  |

- CHECK `sample_request_kind_check`: `kind in ('samples', 'gifts')` - `0097_samples.sql:14`
- CHECK `sample_request_status_check`: `status in ('submitted', 'approved', 'rejected', 'withdrawn', 'issued', 'received')` - `0097_samples.sql:14`
- INDEX `sample_request_person` (person_id, status) - `0097_samples.sql:36`

#### `sample_stock`

Made at `0097_samples.sql:39` · PK `person_id, kind, batch_id` · 4 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| batch_id | bigint | no |  | FK→batch |  |
| qty | integer | no |  |  |  |

- PK `sample_stock_pkey` (person_id, kind, batch_id)
- CHECK `sample_stock_kind_check`: `kind in ('samples', 'gifts')` - `0097_samples.sql:39`
- CHECK `sample_stock_qty_check`: `qty >= 0` - `0097_samples.sql:39`

#### `sample_move`

Made at `0097_samples.sql:49` · PK `id` · 17 columns · FKs in: 0 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| batch_id | bigint |  |  | FK→batch |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| qty | integer | no |  |  |  |
| what | text | no |  |  |  |
| request_id | bigint |  |  | FK→sample_request |  |
| visit_id | bigint |  |  | FK→visit |  |
| customer_id | bigint |  |  | FK→customer |  |
| reason | text |  |  |  |  |
| ack_key | text |  |  |  |  |
| ack_data | bytea |  |  |  |  |
| ack_name | text |  |  |  |  |
| ack_mime | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `sample_move_kind_check`: `kind in ('samples', 'gifts')` - `0097_samples.sql:49`
- CHECK `sample_move_what_check`: `what in ('received', 'given', 'counted')` - `0097_samples.sql:49`
- CHECK `sample_move_check`: `qty <> 0 or what = 'counted'` - `0097_samples.sql:49`
- INDEX `sample_move_person` (person_id, at) - `0097_samples.sql:72`
- INDEX `sample_move_customer` (customer_id) where customer_id is not null - `0097_samples.sql:74`

#### `medicine_canvass`

Made at `0161_pcso_canvass.sql:7` · PK `medicine_id, slot` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| medicine_id | bigint | no |  | FK→medicine |  |
| slot | smallint | no |  |  |  |
| vendor | text | no |  |  |  |
| amount | integer | no |  |  |  |
| updated_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |

- PK `medicine_canvass_pkey` (medicine_id, slot)
- CHECK `medicine_canvass_slot_check`: `slot in (2, 3)` - `0161_pcso_canvass.sql:7`
- CHECK `medicine_canvass_vendor_check`: `length(btrim (vendor)) between 1 and 120` - `0161_pcso_canvass.sql:7`
- CHECK `medicine_canvass_amount_check`: `amount > 0` - `0161_pcso_canvass.sql:7`

### 4.9 Dispatch

#### `order_pick`

Made at `0013_dispatch.sql:8` · PK `id` · 11 columns · FKs in: 0 · out: 5

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| order_id | bigint | no |  | FK→sales_order |  |
| order_item_id | bigint |  |  | FK→order_item (set null) |  |
| batch_id | bigint | no |  | FK→batch |  |
| warehouse_id | bigint | no |  | FK→warehouse |  |
| qty | integer | no |  |  |  |
| unit_cost | bigint |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| returned_at | timestamptz |  |  |  |  |

- CHECK `order_pick_qty_check`: `qty > 0` - `0013_dispatch.sql:8`
- CHECK `order_pick_unit_cost_check`: `unit_cost >= 0` - `0013_dispatch.sql:8`
- CHECK `order_pick_active_has_line`: `not active or order_item_id is not null` - `0131_pick_survives_revise.sql:13`
- INDEX `order_pick_order` (order_id) where active - `0013_dispatch.sql:22`

### 4.10 Regulatory

#### `pipeline_product`

Made at `0068_regulatory.sql:18` · PK `id` · 14 columns · FKs in: 2 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| generic | text |  |  |  |  |
| strength | text |  |  |  |  |
| partner | text |  |  |  |  |
| country | text |  |  |  |  |
| stage | text | no | 'identified' |  |  |
| handled_by | bigint |  |  | FK→person |  |
| next_step | text |  |  |  |  |
| next_on | date |  |  |  |  |
| note | text |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |
| updated_at | timestamptz | no | now() |  |  |

- CHECK `pipeline_product_stage_check`: `stage in ('identified', 'talks', 'agreement', 'dossier', 'filed', 'registered', 'launched', 'dropped')` - `0068_regulatory.sql:18`

#### `product_registration`

Made at `0068_regulatory.sql:38` · PK `id` · 13 columns · FKs in: 1 · out: 4

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| pipeline_id | bigint |  |  | FK→pipeline_product |  |
| product | text | no |  |  |  |
| number | text |  |  |  |  |
| status | text | no | 'preparing' |  |  |
| filed_on | date |  |  |  |  |
| valid_until | date |  |  |  |  |
| handled_by | bigint |  |  | FK→person |  |
| note | text |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |
| updated_at | timestamptz | no | now() |  |  |

- CHECK `product_registration_status_check`: `status in ('preparing', 'filed', 'approved', 'renewal_filed', 'expired', 'withdrawn')` - `0068_regulatory.sql:38`

#### `reg_event`

Made at `0068_regulatory.sql:56` · PK `id` · 6 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| pipeline_id | bigint |  |  | FK→pipeline_product |  |
| registration_id | bigint |  |  | FK→product_registration |  |
| what | text | no |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `reg_event_check`: `pipeline_id is not null or registration_id is not null` - `0068_regulatory.sql:56`

### 4.11 Online sales, websites and inbox

#### `lead`

Made at `0014_online.sql:5` · PK `id` · 60 columns · FKs in: 7 · out: 9

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text |  |  | UQ |  |
| source | text | no |  |  |  |
| name | text | no |  |  |  |
| relation | text |  |  |  |  |
| patient_name | text |  |  |  |  |
| phone | text |  |  |  |  |
| phone_key | text |  |  |  |  |
| email | text |  |  |  |  |
| city | text |  |  |  |  |
| address | text |  |  |  |  |
| customer_id | bigint |  |  | FK→customer |  |
| assigned_to | bigint |  |  | FK→person |  |
| road | text | no | 'regular' |  |  |
| agency | text |  |  |  |  |
| request | text |  |  |  |  |
| quote_lines | jsonb | no | '[]'::jsonb |  |  |
| quote_road | text |  |  |  |  |
| quote_agency | text |  |  |  |  |
| quote_saved_at | timestamptz |  |  |  |  |
| quote_sent_via | text |  |  |  |  |
| quote_sent_at | timestamptz |  |  |  |  |
| gl_applied_on | date |  |  |  |  |
| gl_letter_no | text |  |  |  |  |
| gl_amount | bigint |  |  |  |  |
| gl_letter_on | date |  |  |  |  |
| gl_verified_at | timestamptz |  |  |  |  |
| gl_verified_by | bigint |  |  | FK→person |  |
| state | text | no | 'open' |  |  |
| lost_reason | text |  |  |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| first_contact_at | timestamptz | no | now() |  |  |
| last_activity_at | timestamptz | no | now() |  |  |
| opened_at | timestamptz |  |  |  |  |
| created_by | bigint |  |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| chat_channel | text |  |  |  | 0015_conversations.sql:26 |
| chat_account_id | bigint |  |  | FK→channel_account | 0015_conversations.sql:28 |
| chat_key | text |  |  |  | 0015_conversations.sql:31 |
| awaiting_reply | boolean | no | false |  | 0015_conversations.sql:33 |
| last_message | text |  |  |  | 0015_conversations.sql:35 |
| last_message_at | timestamptz |  |  |  | 0015_conversations.sql:37 |
| last_inbound_at | timestamptz |  |  |  | 0015_conversations.sql:39 |
| read_at | timestamptz |  |  |  | 0015_conversations.sql:42 |
| seen_at | timestamptz |  |  |  | 0015_conversations.sql:45 |
| site_account_id | bigint |  |  | FK→channel_account | 0016_websites.sql:19 |
| case_type | text | no | 'enquiry' |  | 0016_websites.sql:22 |
| points_to_use | bigint | no | 0 |  | 0017_points_quotation.sql:33 |
| desk | text | no | 'online' |  | 0048_pap_cases.sql:3 |
| gl_expires_on | date |  |  |  | 0048_pap_cases.sql:8 |
| claim_sent_on | date |  |  |  | 0048_pap_cases.sql:11 |
| claim_ref | text |  |  |  | 0048_pap_cases.sql:13 |
| canvass | jsonb | no | '[]'::jsonb |  | 0048_pap_cases.sql:16 |
| legacy_id | text |  |  |  | 0052_lead_legacy.sql:3 |
| buyer_kind | text |  |  |  | 0113_case_buyer.sql:5 |
| quote_buyer | text |  |  |  | 0113_case_buyer.sql:7 |
| origin_person_id | bigint |  |  | FK→person | 0134_gl_to_pap.sql:5 |
| doctor_id | bigint |  |  | FK→customer | 0172_lead_doctor.sql:4 |
| town_code | text |  |  |  | 0185_lead_place.sql:5 |
| barangay_code | text |  |  |  | 0185_lead_place.sql:7 |

- CHECK `lead_road_check`: `road in ('regular', 'senior', 'pwd', 'gl')` - `0014_online.sql:5`
- CHECK `lead_agency_check`: `agency in ('dswd', 'pcso', 'ovp', 'op')` - `0014_online.sql:5`
- CHECK `lead_gl_amount_check`: `gl_amount >= 0` - `0014_online.sql:5`
- CHECK `lead_state_check`: `state in ('open', 'lost')` - `0014_online.sql:5`
- CHECK `lead_chat_channel_check`: `chat_channel in ('messenger', 'email')` - `0015_conversations.sql:26`
- CHECK `lead_source_check`: `source in ('messenger', 'facebook', 'instagram', 'website', 'website_2mg', 'website_capsandpills', 'phone', 'walk_in', 'referral', 'email', 'other')` - `0016_websites.sql:15`
- CHECK `lead_case_type_check`: `case_type in ('enquiry', 'website_order')` - `0016_websites.sql:22`
- CHECK `lead_points_to_use_check`: `points_to_use >= 0` - `0017_points_quotation.sql:33`
- CHECK `lead_desk_check`: `desk in ('online', 'pap')` - `0048_pap_cases.sql:3`
- CHECK `lead_buyer_kind_check`: `buyer_kind in ('hospital', 'doctor', 'drugstore', 'distributor', 'government')` - `0113_case_buyer.sql:5`
- CHECK `lead_town_code_check`: `town_code ~ '^[0-9]{10}$'` - `0185_lead_place.sql:5`
- CHECK `lead_barangay_code_check`: `barangay_code ~ '^[0-9]{10}$'` - `0185_lead_place.sql:7`
- CHECK `lead_barangay_in_town`: `barangay_code is null or town_code is not null` - `0185_lead_place.sql:9`
- INDEX `lead_desk` (state, first_contact_at desc) - `0014_online.sql:53`
- INDEX `lead_phone` (phone_key) where phone_key is not null - `0014_online.sql:55`
- INDEX `lead_assigned` (assigned_to) - `0014_online.sql:57`
- INDEX `lead_order` (order_id) where order_id is not null - `0014_online.sql:59`
- INDEX `lead_chat` (chat_account_id, chat_key) where chat_key is not null - `0015_conversations.sql:47`
- INDEX `lead_last_message` (last_message_at desc) where chat_key is not null - `0015_conversations.sql:49`
- INDEX `lead_customer` (customer_id) where customer_id is not null - `0021_customer_history.sql:3`
- INDEX `lead_by_desk` (desk, assigned_to) - `0048_pap_cases.sql:5`
- UNIQUE INDEX `lead_legacy_once` (legacy_id) where legacy_id is not null - `0052_lead_legacy.sql:5`
- INDEX `lead_origin` (origin_person_id) where origin_person_id is not null - `0134_gl_to_pap.sql:7`

#### `lead_file`

Made at `0014_online.sql:64` · PK `id` · 12 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| lead_id | bigint | no |  | FK→lead |  |
| kind | text | no |  |  |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| active | boolean | no | true |  |  |
| store_key | text |  |  |  | 0051_file_store.sql:3 |
| legacy_id | text |  |  |  | 0053_lead_file_legacy.sql:2 |

- CHECK `lead_file_size_check`: `size > 0` - `0014_online.sql:64`
- CHECK `lead_file_kind_check`: `kind in ('rx', 'osca_id', 'pwd_id', 'pwd_booklet', 'valid_id', 'med_cert', 'gl_letter', 'pickup_photo', 'other', 'unsorted')` - `0048_pap_cases.sql:20`
- CHECK `lead_file_has_bytes`: `data is not null or store_key is not null` - `0051_file_store.sql:7`
- INDEX `lead_file_lead` (lead_id) where active - `0014_online.sql:77`
- UNIQUE INDEX `lead_file_legacy_once` (legacy_id) where legacy_id is not null - `0053_lead_file_legacy.sql:4`

#### `lead_event`

Made at `0014_online.sql:81` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| lead_id | bigint | no |  | FK→lead |  |
| kind | text | no |  |  |  |
| message | text | no |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `lead_event_lead` (lead_id, at) - `0014_online.sql:90`

#### `lead_message`

Made at `0015_conversations.sql:67` · PK `id` · 13 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| lead_id | bigint | no |  | FK→lead |  |
| channel | text | no |  |  |  |
| account_id | bigint | no |  | FK→channel_account |  |
| direction | text | no |  |  |  |
| external_id | text |  |  |  |  |
| subject | text |  |  |  |  |
| text | text | no | '' |  |  |
| files | jsonb | no | '[]'::jsonb |  |  |
| reaction | text |  |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no |  |  |  |
| created_at | timestamptz | no | now() |  |  |

- CHECK `lead_message_channel_check`: `channel in ('messenger', 'email')` - `0015_conversations.sql:67`
- CHECK `lead_message_direction_check`: `direction in ('in', 'out')` - `0015_conversations.sql:67`
- UNIQUE INDEX `lead_message_once` (account_id, external_id) where external_id is not null - `0015_conversations.sql:87`
- INDEX `lead_message_lead` (lead_id, at) - `0015_conversations.sql:89`

#### `channel_account`

Made at `0015_conversations.sql:6` · PK `id` · 13 columns · FKs in: 10 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| kind | text | no |  |  |  |
| key | text | no |  |  |  |
| name | text | no |  |  |  |
| secret | text | no |  |  |  |
| intake | text | no | 'screen' |  |  |
| cursor | jsonb |  |  |  |  |
| synced_at | timestamptz |  |  |  |  |
| sync_error | text |  |  |  |  |
| active | boolean | no | true |  |  |
| connected_by | bigint |  |  | FK→person |  |
| connected_at | timestamptz | no | now() |  |  |
| config | jsonb | no | '{}'::jsonb |  | 0016_websites.sql:10 |

- UNIQUE `channel_account_kind_key_key` (kind, key) - `0015_conversations.sql:6`
- CHECK `channel_account_intake_check`: `intake in ('screen', 'all')` - `0015_conversations.sql:6`
- CHECK `channel_account_kind_check`: `kind in ('messenger', 'email', 'website')` - `0016_websites.sql:7`

#### `inbox_event`

Made at `0015_conversations.sql:94` · PK `id` · 11 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| page_key | text | no |  |  |  |
| account_id | bigint |  |  | FK→channel_account |  |
| event_key | text | no |  |  |  |
| payload | jsonb | no |  |  |  |
| state | text | no | 'pending' |  |  |
| attempts | integer | no | 0 |  |  |
| next_at | timestamptz | no | now() |  |  |
| error | text |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| done_at | timestamptz |  |  |  |  |

- UNIQUE `inbox_event_page_key_event_key_key` (page_key, event_key) - `0015_conversations.sql:94`
- CHECK `inbox_event_state_check`: `state in ('pending', 'done', 'failed', 'skipped', 'unrouted')` - `0015_conversations.sql:94`
- INDEX `inbox_event_due` (next_at) where state = 'pending' - `0015_conversations.sql:109`

#### `email_held`

Made at `0015_conversations.sql:113` · PK `id` · 14 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint | no |  | FK→channel_account |  |
| address | text | no |  |  |  |
| name | text |  |  |  |  |
| subject | text | no | '' |  |  |
| snippet | text | no | '' |  |  |
| files | integer | no | 0 |  |  |
| message_id | text | no |  |  |  |
| source | bytea | no |  |  |  |
| at | timestamptz | no |  |  |  |
| state | text | no | 'held' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |

- UNIQUE `email_held_account_id_message_id_key` (account_id, message_id) - `0015_conversations.sql:113`
- CHECK `email_held_state_check`: `state in ('held', 'let_in', 'ignored')` - `0015_conversations.sql:113`
- INDEX `email_held_open` (account_id, address) where state = 'held' - `0015_conversations.sql:131`

#### `email_sender`

Made at `0015_conversations.sql:135` · PK `account_id, address` · 5 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| account_id | bigint | no |  | FK→channel_account |  |
| address | text | no |  |  |  |
| verdict | text | no |  |  |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- PK `email_sender_pkey` (account_id, address)
- CHECK `email_sender_verdict_check`: `verdict in ('allowed', 'ignored')` - `0015_conversations.sql:135`

#### `web_order`

Made at `0016_websites.sql:31` · PK `id` · 32 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint | no |  | FK→channel_account |  |
| ref | text | no |  |  |  |
| status | text | no |  |  |  |
| placed_at | timestamptz |  |  |  |  |
| source_at | timestamptz |  |  |  |  |
| customer | jsonb | no | '{}'::jsonb |  |  |
| items | jsonb | no | '[]'::jsonb |  |  |
| money | jsonb | no | '{}'::jsonb |  |  |
| payment_method | text |  |  |  |  |
| benefit | text |  |  |  |  |
| assistance | text |  |  |  |  |
| is_b2b | boolean | no | false |  |  |
| account_ref | text |  |  |  |  |
| account_phone | text |  |  |  |  |
| admin_url | text |  |  |  |  |
| status_url | text |  |  |  |  |
| files | jsonb | no | '[]'::jsonb |  |  |
| lead_id | bigint |  |  | FK→lead |  |
| card_note | text |  |  |  |  |
| push_status | text |  |  |  |  |
| push_reason | text |  |  |  |  |
| push_error | text |  |  |  |  |
| push_attempts | integer | no | 0 |  |  |
| push_next_at | timestamptz |  |  |  |  |
| pushed_at | timestamptz |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |
| updated_at | timestamptz | no | now() |  |  |
| points_reservation | uuid |  |  |  | 0018_website_points.sql:61 |
| points_redeemed | integer | no | 0 |  | 0018_website_points.sql:63 |
| pushed_tracking | text |  |  |  | 0119_web_tracking.sql:4 |
| letter | text |  |  |  | 0121_web_letter.sql:5 |

- UNIQUE `web_order_account_id_ref_key` (account_id, ref) - `0016_websites.sql:31`
- CHECK `web_order_points_redeemed_check`: `points_redeemed >= 0` - `0018_website_points.sql:63`
- CHECK `web_order_letter_check`: `letter in ('needed', 'quoted')` - `0121_web_letter.sql:5`
- CHECK `web_order_push_status_check`: `push_status in ('confirmed', 'shipped', 'delivered', 'cancelled', 'quotation_sent')` - `0121_web_letter.sql:9`
- INDEX `web_order_lead` (lead_id) where lead_id is not null - `0016_websites.sql:67`
- INDEX `web_order_push` (push_next_at) where push_status is not null - `0016_websites.sql:69`

#### `web_request`

Made at `0016_websites.sql:73` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint | no |  | FK→channel_account |  |
| kind | text | no |  |  |  |
| ref | text | no |  |  |  |
| customer | jsonb | no | '{}'::jsonb |  |  |
| message | text |  |  |  |  |
| file | jsonb |  |  |  |  |
| lead_id | bigint |  |  | FK→lead |  |
| created_at | timestamptz | no | now() |  |  |

- UNIQUE `web_request_account_id_kind_ref_key` (account_id, kind, ref) - `0016_websites.sql:73`
- CHECK `web_request_kind_check`: `kind in ('prescription', 'enquiry')` - `0016_websites.sql:73`

#### `web_call`

Made at `0016_websites.sql:88` · PK `id` · 8 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint |  |  | FK→channel_account |  |
| site | text | no |  |  |  |
| event | text | no |  |  |  |
| ref | text |  |  |  |  |
| outcome | text | no |  |  |  |
| error | text |  |  |  |  |
| at | timestamptz | no | now() |  |  |

- INDEX `web_call_account` (account_id, at desc) - `0016_websites.sql:99`

#### `web_catalog_sent`

Made at `0120_web_catalog.sql:7` · PK `account_id, medicine_id` · 4 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| account_id | bigint | no |  | FK→channel_account |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| hash | text | no |  |  |  |
| sent_at | timestamptz | no | now() |  |  |

- PK `web_catalog_sent_pkey` (account_id, medicine_id)

#### `web_retired_product`

Made at `0120_web_catalog.sql:18` · PK `web_id` · 5 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| web_id | uuid | no |  | PK |  |
| code | text |  |  |  |  |
| name | text | no |  |  |  |
| strength | text |  |  |  |  |
| sent_to | bigint[] | no | '{}' |  |  |

#### `points_account`

Made at `0017_points_quotation.sql:37` · PK `id` · 8 columns · FKs in: 5 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| phone_key | text | no |  | UQ |  |
| customer_id | bigint |  |  | FK→customer |  |
| name | text | no |  |  |  |
| balance | integer | no | 0 |  |  |
| earned | integer | no | 0 |  |  |
| spent | integer | no | 0 |  |  |
| created_at | timestamptz | no | now() |  |  |

#### `points_entry`

Made at `0017_points_quotation.sql:50` · PK `id` · 10 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| account_id | bigint | no |  | FK→points_account |  |
| kind | text | no |  |  |  |
| points | integer | no |  |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| reference | text |  |  |  |  |
| note | text |  |  |  |  |
| origin | text | no |  | UQ |  |
| by_person | bigint |  |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `points_entry_kind_check`: `kind in ('earn', 'spend', 'release', 'adjust')` - `0017_points_quotation.sql:50`
- INDEX `points_entry_account` (account_id, at desc) - `0017_points_quotation.sql:64`

#### `points_settlement`

Made at `0017_points_quotation.sql:69` · PK `order_id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| order_id | bigint | no |  | PK FK→sales_order |  |
| account_id | bigint | no |  | FK→points_account |  |
| rate_bps | integer | no |  |  |  |
| paid | integer | no | 0 |  |  |
| credited | integer | no | 0 |  |  |
| revision | integer | no | 0 |  |  |

#### `points_login`

Made at `0018_website_points.sql:5` · PK `id` · 10 columns · FKs in: 1 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| phone_key | text | no |  | UQ |  |
| name | text | no |  |  |  |
| password_hash | text | no |  |  |  |
| account_id | bigint |  |  | FK→points_account |  |
| failures | integer | no | 0 |  |  |
| blocked_until | timestamptz |  |  |  |  |
| quiet_failures | integer | no | 0 |  |  |
| quiet_blocked_until | timestamptz |  |  |  |  |
| created_at | timestamptz | no | now() |  |  |

#### `points_session`

Made at `0018_website_points.sql:20` · PK `id` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| login_id | bigint | no |  | FK→points_login |  |
| token_hash | text | no |  | UQ |  |
| expires_at | timestamptz | no |  |  |  |
| active | boolean | no | true |  |  |
| created_at | timestamptz | no | now() |  |  |

#### `points_web_account`

Made at `0018_website_points.sql:32` · PK `site, account_ref` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| site | text | no |  |  |  |
| account_ref | text | no |  |  |  |
| phone_key | text | no |  |  |  |
| account_id | bigint | no |  | FK→points_account |  |
| order_ref | text |  |  |  |  |
| bound_at | timestamptz | no | now() |  |  |

- PK `points_web_account_pkey` (site, account_ref)

#### `points_reservation`

Made at `0018_website_points.sql:44` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | PK |  |
| account_id | bigint | no |  | FK→points_account |  |
| site | text | no |  |  |  |
| request_key | text | no |  |  |  |
| reference | text | no |  |  |  |
| points | integer | no |  |  |  |
| state | text | no | 'reserved' |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| created_at | timestamptz | no | now() |  |  |

- UNIQUE `points_reservation_account_id_request_key_key` (account_id, request_key) - `0018_website_points.sql:44`
- CHECK `points_reservation_points_check`: `points > 0` - `0018_website_points.sql:44`
- CHECK `points_reservation_state_check`: `state in ('reserved', 'spent', 'released')` - `0018_website_points.sql:44`
- INDEX `points_reservation_site` (site, request_key) - `0018_website_points.sql:57`

### 4.12 Field work (MedRep)

#### `visit`

Made at `0039_leave_and_visits.sql:23` · PK `id` · 38 columns · FKs in: 8 · out: 6

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| seat_id | bigint |  |  | FK→seat |  |
| customer_id | bigint | no |  | FK→customer |  |
| day | date | no |  |  |  |
| status | text | no | 'planned' |  |  |
| checked_in_at | timestamptz |  |  |  |  |
| check_in_place | text |  |  |  |  |
| done_at | timestamptz |  |  |  |  |
| objective | text |  |  |  |  |
| detailed | jsonb | no | '[]'::jsonb |  |  |
| notes | text |  |  |  |  |
| next_day | date |  |  |  |  |
| skip_reason | text |  |  |  |  |
| from_visit | bigint |  |  | FK→visit |  |
| made_by | bigint | no |  | FK→person |  |
| made_at | timestamptz | no | now() |  |  |
| distance_m | integer |  |  |  | 0040_field_plan_and_expenses.sql:13 |
| objectives | text[] | no | '{}' |  | 0129_field_work.sql:76 |
| objective_note | text |  |  |  | 0129_field_work.sql:78 |
| working_with | bigint[] | no | '{}' |  | 0129_field_work.sql:80 |
| priority | smallint |  |  |  | 0129_field_work.sql:82 |
| unplanned | boolean | no | false |  | 0129_field_work.sql:85 |
| added_why | text |  |  |  | 0129_field_work.sql:87 |
| meeting | text |  |  |  | 0129_field_work.sql:91 |
| nature | text |  |  |  | 0129_field_work.sql:93 |
| outcome | text |  |  |  | 0129_field_work.sql:95 |
| productive | text |  |  |  | 0129_field_work.sql:97 |
| judged_by | bigint |  |  | FK→person | 0129_field_work.sql:99 |
| judged_at | timestamptz |  |  |  | 0129_field_work.sql:101 |
| judge_note | text |  |  |  | 0129_field_work.sql:103 |
| feedback | text |  |  |  | 0129_field_work.sql:105 |
| chance_amount | bigint |  |  |  | 0129_field_work.sql:108 |
| chance_on | date |  |  |  | 0129_field_work.sql:110 |
| call | jsonb | no | '{}'::jsonb |  | 0129_field_work.sql:115 |
| closed_place | text |  |  |  | 0129_field_work.sql:117 |
| closed_distance_m | integer |  |  |  | 0129_field_work.sql:119 |
| draft | jsonb |  |  |  | 0129_field_work.sql:122 |

- CHECK `visit_check`: `status <> 'done' or (checked_in_at is not null and done_at is not null)` - `0039_leave_and_visits.sql:23`
- CHECK `visit_check1`: `status <> 'skipped' or skip_reason is not null` - `0039_leave_and_visits.sql:23`
- CHECK `visit_status`: `status in ('planned', 'done', 'skipped', 'missed')` - `0129_field_work.sql:67`
- CHECK `visit_missed_reason`: `status <> 'missed' or skip_reason is not null` - `0129_field_work.sql:69`
- CHECK `visit_priority_check`: `priority between 1 and 3` - `0129_field_work.sql:82`
- CHECK `visit_meeting_check`: `meeting in ('met', 'not_met', 'unavailable', 'cancelled')` - `0129_field_work.sql:91`
- CHECK `visit_nature_check`: `nature in ('promotional', 'business', 'both')` - `0129_field_work.sql:93`
- CHECK `visit_outcome_check`: `outcome in ('business', 'opportunity', 'follow_up', 'none')` - `0129_field_work.sql:95`
- CHECK `visit_productive_check`: `productive in ('yes', 'no', 'pending')` - `0129_field_work.sql:97`
- CHECK `visit_chance_amount_check`: `chance_amount is null or chance_amount > 0` - `0129_field_work.sql:108`
- INDEX `visit_person_day` (person_id, day) - `0039_leave_and_visits.sql:52`
- INDEX `visit_customer_day` (customer_id, day desc) - `0039_leave_and_visits.sql:54`
- UNIQUE INDEX `visit_once` (person_id, customer_id, day) where status in ('planned', 'done') - `0129_field_work.sql:73`

#### `visit_plan`

Made at `0040_field_plan_and_expenses.sql:15` · PK `id` · 9 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| month | date | no |  |  |  |
| status | text | no | 'draft' |  |  |
| sent_at | timestamptz |  |  |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| note | text |  |  |  |  |
| revision | integer | no | 0 |  | 0129_field_work.sql:222 |

- UNIQUE `visit_plan_person_id_month_key` (person_id, month) - `0040_field_plan_and_expenses.sql:15`
- CHECK `visit_plan_status_check`: `status in ('draft', 'sent', 'approved', 'sent_back')` - `0040_field_plan_and_expenses.sql:15`
- CHECK `visit_plan_month_check`: `extract(day from month) = 1` - `0040_field_plan_and_expenses.sql:15`

#### `visit_change`

Made at `0129_field_work.sql:125` · PK `id` · 8 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| visit_id | bigint | no |  | FK→visit |  |
| what | text | no |  |  |  |
| from_day | date |  |  |  |  |
| to_day | date |  |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `visit_change_what_check`: `what in ('added', 'moved', 'skipped', 'missed', 'closed', 'reopened', 'judged')` - `0129_field_work.sql:125`
- INDEX `visit_change_visit` (visit_id, at) - `0129_field_work.sql:136`

#### `visit_file`

Made at `0129_field_work.sql:139` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| visit_id | bigint | no |  | FK→visit |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| store_key | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `visit_file_size_check`: `size > 0` - `0129_field_work.sql:139`
- CHECK `visit_file_check`: `data is not null or store_key is not null` - `0129_field_work.sql:139`
- INDEX `visit_file_visit` (visit_id) - `0129_field_work.sql:152`

#### `visit_order`

Made at `0129_field_work.sql:155` · PK `order_id` · 3 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| order_id | bigint | no |  | PK FK→sales_order |  |
| visit_id | bigint | no |  | FK→visit |  |
| at | timestamptz | no | now() |  |  |

- INDEX `visit_order_visit` (visit_id) - `0129_field_work.sql:161`

#### `field_day`

Made at `0129_field_work.sql:10` · PK `id` · 20 columns · FKs in: 1 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| seat_id | bigint |  |  | FK→seat |  |
| day | date | no |  |  |  |
| work_type | text | no |  |  |  |
| work_note | text |  |  |  |  |
| cities | text[] | no | '{}' |  |  |
| working_with | bigint[] | no | '{}' |  |  |
| started_at | timestamptz | no | now() |  |  |
| start_place | text |  |  |  |  |
| start_accuracy_m | integer |  |  |  |  |
| ended_at | timestamptz |  |  |  |  |
| end_place | text |  |  |  |  |
| report_status | text | no | 'open' |  |  |
| report_note | text |  |  |  |  |
| sent_at | timestamptz |  |  |  |  |
| seen_by | bigint |  |  | FK→person |  |
| seen_at | timestamptz |  |  |  |  |
| seen_note | text |  |  |  |  |
| ended_by_itself | boolean | no | false |  | 0178_day_ends_by_itself.sql:6 |

- UNIQUE `field_day_person_id_day_key` (person_id, day) - `0129_field_work.sql:10`
- CHECK `field_day_work_type_check`: `work_type in ('hq', 'ex_station', 'out_station', 'transit', 'other')` - `0129_field_work.sql:10`
- CHECK `field_day_report_status_check`: `report_status in ('open', 'sent', 'seen')` - `0129_field_work.sql:10`
- CHECK `field_day_check`: `work_type <> 'other' or work_note is not null` - `0129_field_work.sql:10`
- CHECK `field_day_check1`: `report_status = 'open' or (sent_at is not null and ended_at is not null)` - `0129_field_work.sql:10`
- CHECK `field_day_check2`: `report_status <> 'seen' or (seen_by is not null and seen_at is not null)` - `0129_field_work.sql:10`
- CHECK `field_day_ended_by_itself_check`: `not ended_by_itself or ended_at is not null` - `0178_day_ends_by_itself.sql:8`
- INDEX `field_day_report` (report_status, day) - `0129_field_work.sql:39`

#### `field_day_event`

Made at `0129_field_work.sql:41` · PK `id` · 8 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| day_id | bigint | no |  | FK→field_day |  |
| kind | text | no |  |  |  |
| at | timestamptz | no | now() |  |  |
| place | text |  |  |  |  |
| work_type | text |  |  |  |  |
| cities | text[] |  |  |  |  |
| note | text |  |  |  |  |

- CHECK `field_day_event_kind_check`: `kind in ('start', 'place', 'break', 'resume', 'stop')` - `0129_field_work.sql:41`
- INDEX `field_day_event_day` (day_id, at) - `0129_field_work.sql:52`

#### `field_expense`

Made at `0040_field_plan_and_expenses.sql:32` · PK `id` · 26 columns · FKs in: 0 · out: 7

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| seat_id | bigint |  |  | FK→seat |  |
| day | date | no |  |  |  |
| kind | text |  |  |  |  |
| amount | integer | no |  |  |  |
| km | integer |  |  |  |  |
| visit_id | bigint |  |  | FK→visit |  |
| note | text |  |  |  |  |
| receipt_name | text |  |  |  |  |
| receipt_mime | text |  |  |  |  |
| receipt_size | integer |  |  |  |  |
| receipt_data | bytea |  |  |  |  |
| status | text | no | 'pending' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| decision_note | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |
| receipt_key | text |  |  |  | 0051_file_store.sql:15 |
| head | text |  |  | FK→field_expense_head.code | 0129_field_work.sql:317 |
| auto | boolean | no | false |  | 0129_field_work.sql:319 |
| generated | bigint | no | 0 |  | 0129_field_work.sql:321 |
| approved_amount | bigint |  |  |  | 0129_field_work.sql:323 |
| reimbursed_doc_id | bigint |  |  | FK→book_doc | 0190_finance_automations.sql:11 |
| reimbursed_at | timestamptz |  |  |  | 0190_finance_automations.sql:12 |
| reimbursed_by | bigint |  |  | FK→person | 0190_finance_automations.sql:13 |

- CHECK `field_expense_kind_check`: `kind in ('petrol', 'fare', 'parking', 'toll', 'food', 'lodging', 'other')` - `0040_field_plan_and_expenses.sql:32`
- CHECK `field_expense_km_check`: `km is null or km > 0` - `0040_field_plan_and_expenses.sql:32`
- CHECK `field_expense_receipt_size_check`: `receipt_size is null or receipt_size > 0` - `0040_field_plan_and_expenses.sql:32`
- CHECK `field_expense_generated_check`: `generated >= 0` - `0129_field_work.sql:321`
- CHECK `field_expense_approved_amount_check`: `approved_amount is null or approved_amount >= 0` - `0129_field_work.sql:323`
- CHECK `field_expense_status`: `status in ('open', 'pending', 'approved', 'sent_back')` - `0129_field_work.sql:342`
- CHECK `field_expense_what`: `kind is not null or head is not null` - `0129_field_work.sql:344`
- CHECK `field_expense_other_note`: `kind is null or kind <> 'other' or note is not null` - `0129_field_work.sql:346`
- CHECK `field_expense_receipt`: `head is not null or kind = 'fare' or receipt_data is not null or receipt_key is not null` - `0129_field_work.sql:348`
- CHECK `field_expense_amount`: `amount >= 0 and (amount > 0 or status = 'open')` - `0129_field_work.sql:351`
- INDEX `field_expense_person_day` (person_id, day) - `0040_field_plan_and_expenses.sql:58`
- UNIQUE INDEX `field_expense_auto` (person_id, day, head) where auto - `0129_field_work.sql:353`
- INDEX `field_expense_reimburse_idx` (status, reimbursed_doc_id) where status = 'approved' and reimbursed_doc_id is null - `0190_finance_automations.sql:16`

#### `field_expense_head`

Made at `0129_field_work.sql:268` · PK `code` · 8 columns · FKs in: 1 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| code | text | no |  | PK |  |
| name | text | no |  |  |  |
| allowance | text |  |  |  |  |
| needs_bill | boolean | no | true |  |  |
| active | boolean | no | true |  |  |
| sort | integer | no |  |  |  |
| for_medreps | boolean | no | true |  | 0175_test_items_samples_mentor_head.sql:32 |
| account_name | text |  |  |  | 0190_finance_automations.sql:7 |

- CHECK `field_expense_head_allowance_check`: `allowance in ('per_diem', 'ta')` - `0129_field_work.sql:268`

#### `field_allowance`

Made at `0129_field_work.sql:304` · PK `work_type` · 5 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| work_type | text | no |  | PK |  |
| per_diem | bigint | no | 0 |  |  |
| ta | bigint | no | 0 |  |  |
| set_by | bigint |  |  | FK→person |  |
| set_at | timestamptz |  |  |  |  |

- CHECK `field_allowance_work_type_check`: `work_type in ('hq', 'ex_station', 'out_station', 'transit', 'other')` - `0129_field_work.sql:304`
- CHECK `field_allowance_per_diem_check`: `per_diem >= 0` - `0129_field_work.sql:304`
- CHECK `field_allowance_ta_check`: `ta >= 0` - `0129_field_work.sql:304`

#### `field_prescribing`

Made at `0129_field_work.sql:191` · PK `customer_id, medicine_id` · 6 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| customer_id | bigint | no |  | FK→customer |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| prescribing | boolean | no | true |  |  |
| top5 | boolean | no | false |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- PK `field_prescribing_pkey` (customer_id, medicine_id)

#### `field_follow_up`

Made at `0129_field_work.sql:202` · PK `id` · 11 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| customer_id | bigint | no |  | FK→customer |  |
| visit_id | bigint |  |  | FK→visit |  |
| due_on | date | no |  |  |  |
| kind | text | no |  |  |  |
| what | text | no |  |  |  |
| status | text | no | 'open' |  |  |
| done_at | timestamptz |  |  |  |  |
| done_note | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `field_follow_up_kind_check`: `kind in ('visit', 'order', 'payment', 'product', 'opportunity', 'other')` - `0129_field_work.sql:202`
- CHECK `field_follow_up_status_check`: `status in ('open', 'done', 'dropped')` - `0129_field_work.sql:202`
- CHECK `field_follow_up_check`: `status = 'open' or done_at is not null` - `0129_field_work.sql:202`
- INDEX `field_follow_up_person` (person_id, status, due_on) - `0129_field_work.sql:217`

#### `plan_day`

Made at `0129_field_work.sql:224` · PK `person_id, day` · 6 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| work_type | text | no |  |  |  |
| cities | text[] | no | '{}' |  |  |
| working_with | bigint[] | no | '{}' |  |  |
| note | text |  |  |  |  |

- PK `plan_day_pkey` (person_id, day)
- CHECK `plan_day_work_type_check`: `work_type in ('hq', 'ex_station', 'out_station', 'transit', 'other')` - `0129_field_work.sql:224`

#### `plan_revision`

Made at `0129_field_work.sql:234` · PK `id` · 9 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| plan_id | bigint | no |  | FK→visit_plan |  |
| revision | integer | no |  |  |  |
| status | text | no |  |  |  |
| decided_by | bigint | no |  | FK→person |  |
| decided_at | timestamptz | no | now() |  |  |
| note | text |  |  |  |  |
| days | jsonb | no |  |  |  |
| visits | jsonb | no |  |  |  |

- UNIQUE `plan_revision_plan_id_revision_key` (plan_id, revision) - `0129_field_work.sql:234`
- CHECK `plan_revision_status_check`: `status in ('approved', 'sent_back')` - `0129_field_work.sql:234`

#### `plan_deviation`

Made at `0129_field_work.sql:248` · PK `id` · 13 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| day | date | no |  |  |  |
| kind | text | no |  |  |  |
| visit_id | bigint |  |  | FK→visit |  |
| from_day | date |  |  |  |  |
| to_day | date |  |  |  |  |
| note | text | no |  |  |  |
| status | text | no | 'waiting' |  |  |
| decided_by | bigint |  |  | FK→person |  |
| decided_at | timestamptz |  |  |  |  |
| decision_note | text |  |  |  |  |
| made_at | timestamptz | no | now() |  |  |

- CHECK `plan_deviation_kind_check`: `kind in ('moved', 'added', 'dropped', 'place')` - `0129_field_work.sql:248`
- CHECK `plan_deviation_status_check`: `status in ('waiting', 'approved', 'rejected')` - `0129_field_work.sql:248`
- INDEX `plan_deviation_status` (status, person_id) - `0129_field_work.sql:264`

#### `live_location`

Made at `0042_live_location.sql:3` · PK `person_id` · 4 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| person_id | bigint | no |  | PK FK→person |  |
| place | text | no |  |  |  |
| accuracy_m | integer |  |  |  |  |
| at | timestamptz | no | now() |  |  |

### 4.13 Tenders

#### `tender`

Made at `0064_tenders.sql:6` · PK `id` · 41 columns · FKs in: 4 · out: 6

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| code | text | no |  | UQ |  |
| agency_id | bigint | no |  | FK→customer |  |
| title | text | no |  |  |  |
| philgeps_ref | text |  |  |  |  |
| mode | text | no | 'competitive_bidding' |  |  |
| abc | bigint |  |  |  |  |
| owner_id | bigint | no |  | FK→person |  |
| seat_id | bigint |  |  | FK→seat |  |
| step | text | no | 'found' |  |  |
| posted_on | date |  |  |  |  |
| prebid_on | date |  |  |  |  |
| deadline_at | timestamptz |  |  |  |  |
| opening_on | date |  |  |  |  |
| our_bid | bigint |  |  |  |  |
| winning_bid | bigint |  |  |  |  |
| result_note | text |  |  |  |  |
| noa_on | date |  |  |  |  |
| ntp_on | date |  |  |  |  |
| deliver_by | date |  |  |  |  |
| delivered_on | date |  |  |  |  |
| accepted_on | date |  |  |  |  |
| billed_on | date |  |  |  |  |
| paid_on | date |  |  |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| bid_security_form | text |  |  |  |  |
| bid_security_amount | bigint |  |  |  |  |
| bid_security_back_on | date |  |  |  |  |
| price_approved_by | bigint |  |  | FK→person |  |
| papers | jsonb | no | '[]'::jsonb |  |  |
| dropped_reason | text |  |  |  |  |
| created_by | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| updated_at | timestamptz | no | now() |  |  |
| result_reason | text |  |  |  | 0126_bid_report.sql:25 |
| result_on | date |  |  |  | 0126_bid_report.sql:28 |
| performance_security_form | text |  |  |  | 0126_bid_report.sql:30 |
| performance_security_amount | bigint |  |  |  | 0126_bid_report.sql:32 |
| performance_security_back_on | date |  |  |  | 0126_bid_report.sql:34 |
| retention_amount | bigint |  |  |  | 0126_bid_report.sql:36 |
| retention_back_on | date |  |  |  | 0126_bid_report.sql:38 |

- CHECK `tender_mode_check`: `mode in ('competitive_bidding', 'limited_source', 'direct_contracting', 'direct_acquisition', 'repeat_order', 'small_value', 'negotiated', 'direct_sales', 'other')` - `0064_tenders.sql:6`
- CHECK `tender_abc_check`: `abc >= 0` - `0064_tenders.sql:6`
- CHECK `tender_step_check`: `step in ('found', 'preparing', 'price_approved', 'submitted', 'won', 'lost', 'contract', 'delivered', 'accepted', 'billed', 'paid', 'dropped')` - `0064_tenders.sql:6`
- CHECK `tender_our_bid_check`: `our_bid >= 0` - `0064_tenders.sql:6`
- CHECK `tender_winning_bid_check`: `winning_bid >= 0` - `0064_tenders.sql:6`
- CHECK `tender_bid_security_amount_check`: `bid_security_amount >= 0` - `0064_tenders.sql:6`
- CHECK `tender_result_reason_check`: `result_reason in ('lowest', 'lower_price', 'above_abc', 'documents', 'post_disqualified', 'failed_bidding', 'other')` - `0126_bid_report.sql:25`
- CHECK `tender_performance_security_amount_check`: `performance_security_amount >= 0` - `0126_bid_report.sql:32`
- CHECK `tender_retention_amount_check`: `retention_amount >= 0` - `0126_bid_report.sql:36`
- INDEX `tender_step` (step, deadline_at) - `0064_tenders.sql:52`
- INDEX `tender_owner` (owner_id) - `0064_tenders.sql:54`

#### `tender_line`

Made at `0064_tenders.sql:57` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| tender_id | bigint | no |  | FK→tender |  |
| medicine_id | bigint | no |  | FK→medicine |  |
| qty | integer | no |  |  |  |
| unit_price | integer | no |  |  |  |
| replaced_at | timestamptz |  |  |  | 0065_tender_line_replaced.sql:3 |

- CHECK `tender_line_qty_check`: `qty > 0` - `0064_tenders.sql:57`
- CHECK `tender_line_unit_price_check`: `unit_price >= 0` - `0064_tenders.sql:57`
- INDEX `tender_line_tender` (tender_id) - `0064_tenders.sql:66`

#### `tender_event`

Made at `0064_tenders.sql:69` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| tender_id | bigint | no |  | FK→tender |  |
| step | text | no |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- INDEX `tender_event_tender` (tender_id, at) - `0064_tenders.sql:78`

#### `tender_bidder`

Made at `0126_bid_report.sql:6` · PK `id` · 10 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| tender_id | bigint | no |  | FK→tender |  |
| name | text | no |  |  |  |
| price | bigint |  |  |  |  |
| lines | jsonb | no | '[]'::jsonb |  |  |
| disqualified | boolean | no | false |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |
| replaced_at | timestamptz |  |  |  |  |

- CHECK `tender_bidder_price_check`: `price >= 0` - `0126_bid_report.sql:6`
- INDEX `tender_bidder_tender` (tender_id) - `0126_bid_report.sql:23`

#### `company_paper`

Made at `0064_tenders.sql:82` · PK `id` · 7 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| name | text | no |  |  |  |
| number | text |  |  |  |  |
| expires_on | date |  |  |  |  |
| note | text |  |  |  |  |
| added_by | bigint | no |  | FK→person |  |
| added_at | timestamptz | no | now() |  |  |

#### `tender_found`

Made at `0145_tender_finder.sql:8` · PK `id` · 23 columns · FKs in: 3 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| source | text | no |  |  |  |
| ref_no | text | no |  |  |  |
| title | text | no |  |  |  |
| agency_name | text |  |  |  |  |
| agency_key | text |  |  |  |  |
| agency_id | bigint |  |  | FK→customer |  |
| notice_type | text |  |  |  |  |
| procurement_mode | text |  |  |  |  |
| abc | bigint |  |  |  |  |
| published_on | date |  |  |  |  |
| closing_at | timestamptz |  |  |  |  |
| link | text |  |  |  |  |
| items_text | text |  |  |  |  |
| details | jsonb | no | '{}'::jsonb |  |  |
| molecules | text[] | no | '{}' |  |  |
| lines_key | text |  |  |  |  |
| first_seen_at | timestamptz | no | now() |  |  |
| seen_at | timestamptz | no | now() |  |  |
| screened_at | timestamptz |  |  |  |  |
| screened_by | bigint |  |  | FK→person |  |
| tender_id | bigint |  |  | UQ FK→tender |  |
| screened_as | text |  |  |  | 0147_tender_feed.sql:4 |

- UNIQUE `tender_found_source_ref_no_key` (source, ref_no) - `0145_tender_finder.sql:8`
- CHECK `tender_found_source_check`: `source in ('philgeps', 'ps')` - `0145_tender_finder.sql:8`
- CHECK `tender_found_abc_check`: `abc >= 0` - `0145_tender_finder.sql:8`
- INDEX `tender_found_closing` (closing_at) - `0145_tender_finder.sql:47`
- INDEX `tender_found_agency` (agency_key) - `0145_tender_finder.sql:49`
- INDEX `tender_found_screened` (screened_at) where screened_at is not null - `0145_tender_finder.sql:51`

#### `tender_found_line`

Made at `0145_tender_finder.sql:54` · PK `id` · 14 columns · FKs in: 0 · out: 3

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| found_id | bigint | no |  | FK→tender_found |  |
| position | integer | no |  |  |  |
| origin | text | no |  |  |  |
| item_no | text |  |  |  |  |
| description | text | no |  |  |  |
| qty | numeric |  |  |  |  |
| unit | text |  |  |  |  |
| abc_unit | bigint |  |  |  |  |
| abc_total | bigint |  |  |  |  |
| molecules | text[] | no | '{}' |  |  |
| medicine_id | bigint |  |  | FK→medicine |  |
| picked_by | bigint |  |  | FK→person |  |
| replaced_at | timestamptz |  |  |  |  |

- CHECK `tender_found_line_origin_check`: `origin in ('notice', 'papers')` - `0145_tender_finder.sql:54`
- CHECK `tender_found_line_qty_check`: `qty >= 0` - `0145_tender_finder.sql:54`
- CHECK `tender_found_line_abc_unit_check`: `abc_unit >= 0` - `0145_tender_finder.sql:54`
- CHECK `tender_found_line_abc_total_check`: `abc_total >= 0` - `0145_tender_finder.sql:54`
- INDEX `tender_found_line_found` (found_id) where replaced_at is null - `0145_tender_finder.sql:74`

#### `tender_found_event`

Made at `0145_tender_finder.sql:77` · PK `id` · 6 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| found_id | bigint | no |  | FK→tender_found |  |
| what | text | no |  |  |  |
| note | text |  |  |  |  |
| by_person | bigint | no |  | FK→person |  |
| at | timestamptz | no | now() |  |  |

- CHECK `tender_found_event_what_check`: `what in ('screened', 'unscreened', 'agency', 'tender')` - `0145_tender_finder.sql:77`
- INDEX `tender_found_event_found` (found_id, at) - `0145_tender_finder.sql:86`

#### `tender_find_run`

Made at `0145_tender_finder.sql:89` · PK `id` · 9 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| source | text | no |  |  |  |
| trigger | text |  |  |  |  |
| status | text | no |  |  |  |
| summary | text |  |  |  |  |
| found | integer | no | 0 |  |  |
| matched | integer | no | 0 |  |  |
| fresh | integer | no | 0 |  |  |
| at | timestamptz | no | now() |  |  |

- CHECK `tender_find_run_source_check`: `source in ('philgeps', 'ps')` - `0145_tender_finder.sql:89`
- CHECK `tender_find_run_status_check`: `status in ('success', 'failed')` - `0145_tender_finder.sql:89`
- INDEX `tender_find_run_at` (at desc) - `0145_tender_finder.sql:102`

#### `tender_found_file`

Made at `0146_tender_papers.sql:5` · PK `id` · 10 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| found_id | bigint | no |  | FK→tender_found |  |
| kind | text | no | 'paper' |  |  |
| path | text | no |  |  |  |
| name | text | no |  |  |  |
| mime | text | no |  |  |  |
| size | integer | no |  |  |  |
| data | bytea |  |  |  |  |
| store_key | text |  |  |  |  |
| at | timestamptz | no | now() |  |  |

- UNIQUE `tender_found_file_found_id_path_key` (found_id, path) - `0146_tender_papers.sql:5`
- CHECK `tender_found_file_kind_check`: `kind in ('paper', 'bulletin')` - `0146_tender_papers.sql:5`
- CHECK `tender_found_file_size_check`: `size > 0` - `0146_tender_papers.sql:5`
- CHECK `tender_found_file_check`: `data is not null or store_key is not null` - `0146_tender_papers.sql:5`

#### `tender_find_login`

Made at `0146_tender_papers.sql:26` · PK `id` · 6 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| site | text | no |  |  |  |
| outcome | text | no |  |  |  |
| detail | text |  |  |  |  |
| source | text |  |  |  |  |
| at | timestamptz | no | now() |  |  |

- INDEX `tender_find_login_site` (site, at desc) - `0146_tender_papers.sql:35`

#### `tender_robot_row`

Made at `0148_tender_robot_store.sql:5` · PK `tbl, key` · 5 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| tbl | text | no |  |  |  |
| key | text | no |  |  |  |
| value | jsonb |  |  |  |  |
| sealed | text |  |  |  |  |
| updated_at | timestamptz | no | now() |  |  |

- PK `tender_robot_row_pkey` (tbl, key)
- CHECK `tender_robot_row_check`: `value is not null or sealed is not null` - `0148_tender_robot_store.sql:5`

#### `tender_find_ask`

Made at `0157_tender_find_ask.sql:4` · PK `id` · 7 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| by_person | bigint | no |  | FK→person |  |
| via | text | no |  |  |  |
| status | text | no | 'asked' |  |  |
| note | text |  |  |  |  |
| at | timestamptz | no | now() |  |  |
| portal | text | no | 'both' |  | 0158_tender_find_ask_portal.sql:4 |

- CHECK `tender_find_ask_via_check`: `via in ('github', 'local')` - `0157_tender_find_ask.sql:4`
- CHECK `tender_find_ask_status_check`: `status in ('asked', 'failed')` - `0157_tender_find_ask.sql:4`
- CHECK `tender_find_ask_portal_check`: `portal in ('philgeps', 'ps', 'both')` - `0158_tender_find_ask_portal.sql:4`
- INDEX `tender_find_ask_at` (at desc) - `0157_tender_find_ask.sql:16`

### 4.14 Notifications and messages

#### `notification`

Made at `0024_dispatch_and_bell.sql:16` · PK `id` · 10 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| person_id | bigint | no |  | FK→person |  |
| kind | text | no |  |  |  |
| title | text | no |  |  |  |
| body | text |  |  |  |  |
| link | text |  |  |  |  |
| order_id | bigint |  |  | FK→sales_order |  |
| key | text | no |  |  |  |
| at | timestamptz | no | now() |  |  |
| read_at | timestamptz |  |  |  |  |

- UNIQUE INDEX `notification_once` (person_id, key) - `0024_dispatch_and_bell.sql:29`
- INDEX `notification_person` (person_id, at desc) - `0024_dispatch_and_bell.sql:31`
- INDEX `notification_unread` (person_id) where read_at is null - `0024_dispatch_and_bell.sql:33`

#### `message_thread`

Made at `0028_messages.sql:5` · PK `id` · 9 columns · FKs in: 2 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| kind | text | no |  |  |  |
| title | text |  |  |  |  |
| unit_id | bigint |  |  | FK→org_unit |  |
| everyone | boolean | no | false |  |  |
| direct_key | text |  |  | UQ |  |
| created_by | bigint | no |  | FK→person |  |
| created_at | timestamptz | no | now() |  |  |
| last_at | timestamptz | no | now() |  |  |

- CHECK `message_thread_kind_check`: `kind in ('direct', 'group', 'announcement')` - `0028_messages.sql:5`

#### `message_member`

Made at `0028_messages.sql:19` · PK `thread_id, person_id` · 3 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| thread_id | bigint | no |  | FK→message_thread |  |
| person_id | bigint | no |  | FK→person |  |
| read_at | timestamptz |  |  |  |  |

- PK `message_member_pkey` (thread_id, person_id)
- INDEX `message_member_person` (person_id) - `0028_messages.sql:26`

#### `message`

Made at `0028_messages.sql:28` · PK `id` · 5 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| thread_id | bigint | no |  | FK→message_thread |  |
| by_person | bigint | no |  | FK→person |  |
| body | text | no |  |  |  |
| at | timestamptz | no | now() |  |  |

- INDEX `message_thread_at` (thread_id, at) - `0028_messages.sql:36`

### 4.15 Legacy imports (Zoho history)

#### `zoho_contact`

Made at `0054_zoho_history.sql:14` · PK `zoho_id` · 7 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| zoho_id | text | no |  | PK |  |
| customer_id | bigint | no |  | FK→customer |  |
| seller | text |  |  |  | 0055_medicine_list_and_receivables.sql:93 |
| seller_on | date |  |  |  | 0055_medicine_list_and_receivables.sql:95 |
| division | text |  |  |  | 0055_medicine_list_and_receivables.sql:97 |
| sub_division | text |  |  |  | 0055_medicine_list_and_receivables.sql:99 |
| headquarter | text |  |  |  | 0055_medicine_list_and_receivables.sql:101 |

- INDEX `zoho_contact_customer` (customer_id) - `0054_zoho_history.sql:19`
- INDEX `zoho_contact_seller` (seller) where seller is not null - `0055_medicine_list_and_receivables.sql:103`

#### `zoho_seller`

Made at `0055_medicine_list_and_receivables.sql:108` · PK `name` · 4 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| name | text | no |  | PK |  |
| seat_id | bigint |  |  | FK→seat |  |
| set_by | bigint |  |  | FK→person |  |
| set_at | timestamptz |  |  |  |  |

- INDEX `zoho_seller_seat` (seat_id) where seat_id is not null - `0136_speed_seller_indexes.sql:11`

#### `past_order`

Made at `0054_zoho_history.sql:22` · PK `id` · 15 columns · FKs in: 2 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text | no |  | UQ |  |
| code | text | no |  |  |  |
| customer_id | bigint | no |  | FK→customer |  |
| ordered_on | date | no |  |  |  |
| status | text | no |  |  |  |
| total | bigint | no | 0 |  |  |
| seller | text |  |  |  |  |
| division | text |  |  |  |  |
| source | text |  |  |  |  |
| invoiced_from | text |  |  |  |  |
| reference | text |  |  |  |  |
| customer_name | text |  |  |  | 0055_medicine_list_and_receivables.sql:118 |
| doctor | text |  |  |  | 0055_medicine_list_and_receivables.sql:120 |
| patient | text |  |  |  | 0055_medicine_list_and_receivables.sql:122 |

- CHECK `past_order_total_check`: `total >= 0` - `0054_zoho_history.sql:22`
- INDEX `past_order_customer` (customer_id, ordered_on desc) - `0054_zoho_history.sql:42`
- INDEX `past_order_code` (code) - `0055_medicine_list_and_receivables.sql:63`
- INDEX `past_order_seller` (seller) - `0136_speed_seller_indexes.sql:9`

#### `past_order_item`

Made at `0054_zoho_history.sql:45` · PK `id` · 8 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| past_order_id | bigint | no |  | FK→past_order |  |
| sku | text |  |  |  |  |
| name | text | no |  |  |  |
| unit | text |  |  |  |  |
| qty | integer | no |  |  |  |
| unit_price | integer | no |  |  |  |
| free | boolean | no | false |  |  |

- CHECK `past_order_item_qty_check`: `qty > 0` - `0054_zoho_history.sql:45`
- CHECK `past_order_item_unit_price_check`: `unit_price >= 0` - `0054_zoho_history.sql:45`
- INDEX `past_order_item_order` (past_order_id) - `0054_zoho_history.sql:57`
- INDEX `past_order_item_sku` (lower(sku)) where sku is not null - `0054_zoho_history.sql:59`

#### `past_invoice`

Made at `0055_medicine_list_and_receivables.sql:39` · PK `id` · 14 columns · FKs in: 1 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text | no |  | UQ |  |
| code | text | no |  |  |  |
| customer_id | bigint | no |  | FK→customer |  |
| past_order_id | bigint |  |  | FK→past_order |  |
| order_code | text |  |  |  |  |
| issued_on | date | no |  |  |  |
| due_on | date |  |  |  |  |
| status | text | no |  |  |  |
| total | bigint | no | 0 |  |  |
| balance | bigint | no | 0 |  |  |
| terms | text |  |  |  |  |
| seller | text |  |  |  |  |
| invoiced_from | text |  |  |  |  |

- CHECK `past_invoice_total_check`: `total >= 0` - `0055_medicine_list_and_receivables.sql:39`
- CHECK `past_invoice_balance_check`: `balance >= 0` - `0055_medicine_list_and_receivables.sql:39`
- INDEX `past_invoice_customer` (customer_id, issued_on desc) - `0055_medicine_list_and_receivables.sql:59`
- INDEX `past_invoice_code` (code) - `0055_medicine_list_and_receivables.sql:61`
- INDEX `past_invoice_owed` (customer_id) where balance > 0 and status not in ('void', 'draft') - `0055_medicine_list_and_receivables.sql:65`

#### `past_payment`

Made at `0055_medicine_list_and_receivables.sql:69` · PK `id` · 11 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| zoho_id | text | no |  | UQ |  |
| payment_no | text |  |  |  |  |
| customer_id | bigint | no |  | FK→customer |  |
| past_invoice_id | bigint |  |  | FK→past_invoice |  |
| invoice_code | text |  |  |  |  |
| paid_on | date | no |  |  |  |
| mode | text |  |  |  |  |
| reference | text |  |  |  |  |
| amount | bigint | no |  |  |  |
| payment_total | bigint | no |  |  |  |

- CHECK `past_payment_amount_check`: `amount >= 0` - `0055_medicine_list_and_receivables.sql:69`
- CHECK `past_payment_payment_total_check`: `payment_total >= 0` - `0055_medicine_list_and_receivables.sql:69`
- INDEX `past_payment_customer` (customer_id, paid_on desc) - `0055_medicine_list_and_receivables.sql:85`
- INDEX `past_payment_invoice` (past_invoice_id) where past_invoice_id is not null - `0055_medicine_list_and_receivables.sql:87`

### 4.16 Audit and logs

#### `activity_log`

Made at `0187_acting_and_activity_log.sql:9` (if not exists) · PK `id` · 12 columns · FKs in: 0 · out: 2

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| id | bigint | no | identity (always) | PK |  |
| at | timestamptz | no | now() |  |  |
| doer_id | bigint |  |  | FK→person |  |
| through_id | bigint |  |  | FK→person |  |
| session_id | bigint |  |  |  |  |
| kind | text | no |  |  |  |
| what | text | no |  |  |  |
| method | text |  |  |  |  |
| path | text |  |  |  |  |
| status | integer |  |  |  |  |
| ip | text |  |  |  |  |
| device | text |  |  |  |  |

- INDEX `activity_log_at` (at desc) - `0187_acting_and_activity_log.sql:27`
- INDEX `activity_log_doer` (doer_id, at desc) - `0187_acting_and_activity_log.sql:29`
- INDEX `activity_log_through` (through_id, at desc) where through_id is not null - `0187_acting_and_activity_log.sql:31`

### 4.17 Settings and system

#### `setting`

Made at `0017_points_quotation.sql:9` · PK `key` · 4 columns · FKs in: 0 · out: 1

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| key | text | no |  | PK |  |
| value | jsonb | no |  |  |  |
| updated_by | bigint |  |  | FK→person |  |
| updated_at | timestamptz | no | now() |  |  |

#### `data_step`

Made at `0179_data_steps.sql:6` (if not exists) · PK `name` · 4 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| name | text | no |  | PK |  |
| outcome | text | no |  |  |  |
| log | text |  |  |  |  |
| ran_at | timestamptz | no | now() |  |  |

#### `schema_migration`

Made at `apps/api/src/db/migrate.ts:35` (if not exists) · PK `name` · 2 columns · FKs in: 0 · out: 0

| Column | Type | Null | Default | Keys | Added |
|---|---|---|---|---|---|
| name | text | no |  | PK |  |
| applied_at | timestamptz | no | now() |  |  |

## 5. Views (*Verified*)

| View | First made | Last (re)defined | Reads from | Purpose |
|---|---|---|---|---|
| `sale_invoice` | `0076_sale_invoice.sql:14` | `0189_bigint_money.sql:74` (4 definitions) | `book_doc`, `book_line`, `invoice`, `medicine`, `order_item`, `sales_order`, `sales_return`, `sales_return_line`, `zoho_seller` | One list of sales invoices from the CRM (`invoice`) and from the Books (`book_doc`), with net totals. |
| `book_entry` | `0077_ledger.sql:60` | `0189_bigint_money.sql:207` (5 definitions) | `book_entry_calc`, `book_ledger`, `crm_entry` | The ledger as read by reports: the stored `book_ledger` rows plus the CRM's own entries (`crm_entry`). |
| `book_entry_calc` | `0079_book_ledger.sql:7` | `0168_finance_uat_capture.sql:44` (5 definitions) | `book_doc`, `book_line` | Computes the double-entry lines (account, debit, credit) for every Books document from `book_doc` and `book_line`. |
| `crm_entry` | `0096_crm_ledger.sql:22` | `0189_bigint_money.sql:92` (6 definitions) | `batch`, `batch_cost_change`, `invoice`, `medicine`, `order_item`, `payment`, `refund`, `sales_order`, `sales_return`, `sales_return_line`, `sample_request`, `stock_move` | Double-entry lines for CRM-side money (invoices, payments, refunds, returns, samples, deductions) computed on the fly. |

`book_ledger` is a stored copy of `book_entry_calc`, rewritten in full by the function `refresh_book_ledger()` (`0079_book_ledger.sql:119`), which first deletes every row (`0079_book_ledger.sql:124`).

## 6. Functions and triggers (*Verified*)

| Function | Arguments | Returns | Language | Volatility | First made | Last redefined | Times defined |
|---|---|---|---|---|---|---|---:|
| `order_status_since` | - | trigger | plpgsql | volatile (default) | `0023_step_times.sql:29` | `0023_step_times.sql:29` | 1 |
| `order_step_moved` | - | trigger | plpgsql | volatile (default) | `0023_step_times.sql:41` | `0024_dispatch_and_bell.sql:39` | 2 |
| `order_step_how` | - | trigger | plpgsql | volatile (default) | `0025_step_how.sql:5` | `0025_step_how.sql:5` | 1 |
| `order_seat` | - | trigger | plpgsql | volatile (default) | `0026_org.sql:87` | `0186_follow_the_map.sql:25` | 6 |
| `work_minutes` | a timestamptz, b timestamptz | integer | plpgsql | stable | `0034_work_hours_attendance.sql:61` | `0035_company_hours.sql:16` | 2 |
| `seat_business_channel` | p_seat bigint | text | sql | stable | `0062_seat_business.sql:5` | `0062_seat_business.sql:5` | 1 |
| `seat_channel_id` | p_seat bigint | bigint | sql | stable | `0076_sale_invoice.sql:4` | `0076_sale_invoice.sql:4` | 1 |
| `book_doc_accounts` | - | trigger | plpgsql | volatile (default) | `0078_ledger_columns.sql:10` | `0168_finance_uat_capture.sql:25` | 4 |
| `refresh_book_ledger` | - | integer | plpgsql | volatile (default) | `0079_book_ledger.sql:119` | `0079_book_ledger.sql:119` | 1 |
| `seat_report_channel` | p_seat bigint | text | sql | stable | `0103_sales_calls_performance.sql:39` | `0103_sales_calls_performance.sql:39` | 1 |
| `seat_division` | p_seat bigint | text | sql | stable | `0114_seat_division.sql:6` | `0124_divisions_tracker.sql:44` | 2 |
| `unit_division` | p_unit bigint | text | sql | stable | `0125_unit_division.sql:6` | `0125_unit_division.sql:6` | 1 |
| `stock_move_cost` | - | trigger | plpgsql | volatile (default) | `0133_cost_kept.sql:10` | `0133_cost_kept.sql:10` | 1 |
| `batch_cost_changed` | - | trigger | plpgsql | volatile (default) | `0133_cost_kept.sql:33` | `0133_cost_kept.sql:33` | 1 |
| `works_of_channel` | p_code text | text | sql | immutable | `0163_seat_office_or_field.sql:9` | `0163_seat_office_or_field.sql:9` | 1 |
| `seat_channel` | p_seat bigint | text | sql | stable | `0163_seat_office_or_field.sql:19` | `0163_seat_office_or_field.sql:19` | 1 |
| `person_works` | p_person bigint | text | sql | stable | `0163_seat_office_or_field.sql:51` | `0163_seat_office_or_field.sql:51` | 1 |
| `customer_code_default` | - | trigger | plpgsql | volatile (default) | `0164_customer_codes.sql:7` | `0164_customer_codes.sql:7` | 1 |
| `medicine_label` | name text, strength text | text | plpgsql | immutable | `0176_case_patients_and_medicine_label.sql:11` | `0176_case_patients_and_medicine_label.sql:11` | 1 |
| `activity_log_kept` | - | trigger | plpgsql | volatile (default) | `0187_acting_and_activity_log.sql:33` | `0187_acting_and_activity_log.sql:33` | 1 |

| Trigger | Table | Timing and event | Function | Made at |
|---|---|---|---|---|
| `order_status_since` | `sales_order` | before update of status (row) | `order_status_since()` | `0023_step_times.sql:38` |
| `order_step_moved` | `sales_order` | after insert or update of status (row) | `order_step_moved()` | `0023_step_times.sql:53` |
| `order_step_how` | `order_step` | before insert (row) | `order_step_how()` | `0025_step_how.sql:17` |
| `order_seat` | `sales_order` | before insert (row) | `order_seat()` | `0026_org.sql:107` |
| `book_doc_accounts` | `book_doc` | before insert or update of fields (row) | `book_doc_accounts()` | `0078_ledger_columns.sql:23` |
| `stock_move_cost` | `stock_move` | before insert (row) | `stock_move_cost()` | `0133_cost_kept.sql:18` |
| `customer_code_default` | `customer` | before insert (row) | `customer_code_default()` | `0164_customer_codes.sql:19` |
| `activity_log_kept` | `activity_log` | before update or delete (row) | `activity_log_kept()` | `0187_acting_and_activity_log.sql:40` |
| `batch_cost_changed` | `batch` | after update of unit_cost (row) | `batch_cost_changed()` | `0189_bigint_money.sql:52` |

What the triggers do, in short (read from the function bodies):

- `order_status_since`, `order_step_moved`: stamp `sales_order.status_since` and write one `order_step` row per status change (who and how is filled by `order_step_how`).
- `order_seat`: on a new order, fills `sales_order.seat_id` (and related territory fields) from the MedRep's seat or the doctor's territory; redefined 6 times, last in `0186_follow_the_map.sql:25`.
- `book_doc_accounts`: copies account names and money out of the `fields` JSON into real columns (`money_account`, `from_account`, `party_account`, `bank_charges`, `withheld`, `tax_account`).
- `stock_move_cost`: fills `stock_move.unit_cost` from the batch when it is not given. `batch_cost_changed`: when a batch's cost changes, writes `batch_cost_change` and updates the unit cost of its moves.
- `customer_code_default`: gives a new customer a code when none is given.
- `activity_log_kept`: refuses every UPDATE and DELETE on `activity_log`. It does not stop `TRUNCATE` (a statement-level event) or a superuser disabling the trigger.

## 7. The control database (`bishnoi_control`)

Made by `apps/api/migrations-control/0001_companies.sql` and `0002_no_phone_code.sql`, run by the same `migrate()` with its own `schema_migration` (`companies/registry.ts:187`). *Verified*.

| Table | Purpose | Keys |
|---|---|---|
| `company` | One row per company: six-digit `org_id` (unique), name, `code` (unique), `login_domain` (unique), `database` (unique; null = the server's own database), `paused_at` | PK `id`; CHECKs on `org_id`, `name`, `code`, `login_domain` formats |
| `control_person` | The people who may use the control panel | PK `id`; `login_id` unique; `totp_sealed` made nullable by `0002_no_phone_code.sql` |
| `control_session` | Signed-in control-panel browsers (hash of token only) | PK `id`; `token_hash` unique; FK `person_id` → `control_person` |
| `control_event` | What was done in the panel, never changed | PK `id`; FKs `person_id` → `control_person`, `company_id` → `company`; index `control_event_company (company_id, at desc)` |

## 8. Schema findings

Findings about the dependency graph, indexes, money types and normalisation are in [02-TABLE-DEPENDENCIES.md](02-TABLE-DEPENDENCIES.md) (DEP-01 to DEP-18). The findings below are about the schema as a whole and how it is made.

| ID | Severity | Finding |
|---|---|---|
| [SCH-01](#sch-01) | Medium | The Drizzle schema describes 4 of 203 tables |
| [SCH-02](#sch-02) | Medium | Most constraint names are chosen by Postgres, and some depend on creation order |
| [SCH-03](#sch-03) | Medium | Structure is identical by count on live, but not proven identical by content |
| [SCH-04](#sch-04) | Low | The activity log can still be emptied |
| [SCH-05](#sch-05) | Low | Time zone written into functions |
| [SCH-06](#sch-06) | Low | Identity columns are `generated always` |

### SCH-01

**The Drizzle schema describes 4 of 203 tables. Severity: Medium.** *Verified.* `apps/api/src/db/schema.ts` defines `channel`, `area`, `person` and `session` only; `person` there has 17 of its 27 columns (no `schedule_id`, `approves`, `pin_*`, name parts). Every other table is reached through raw SQL (`sql\`...\``), so the TypeScript compiler cannot catch a renamed or retyped column, and the file's own comment ("keep the two in step", `schema.ts:1-2`) is not followed. The tests run against the migrated database, which catches some of this at test time. *Proposed:* either generate types from the live schema (for example `drizzle-kit pull` or `kysely-codegen`) as a build step, or delete `schema.ts` so nobody trusts it.

### SCH-02

**Most constraint names are chosen by Postgres, and some depend on creation order. Severity: Medium.** *Verified.* 335 of 389 CHECK constraints, all 61 unique constraints and 491 of 492 foreign keys have no name written in the migrations; Postgres named them. Nine CHECK names carry a number that depends on the order the checks were written (`customer_check1`, `org_unit_check1`, `person_leave_check1`, `visit_check1`, `offer_check1`, `field_day_check1`, `field_day_check2`, `biometric_day_check1`, `biometric_day_check2`). Because the names were not known, three `do $$` blocks had to find checks by matching their text (`0051_file_store.sql:17`, `0129_field_work.sql:55,327`), which breaks silently if Postgres prints the expression differently in a later version. *Proposed:* name every new constraint in the migration (`constraint <table>_<rule> check (...)`); run Q4 once and record the live names.

### SCH-03

**Structure is identical by count on live, but not proven identical by content. Severity: Medium.** *Observed* (203 tables, 492 foreign keys) and *Verified* (the reconstruction gives the same). Equal counts do not prove equal columns, types or constraint texts across the company databases. A company database made after a file was edited (see DEP-17) would differ. *Proposed:* run Q6 (structure fingerprint) on every company database; all results must be the same.

### SCH-04

**The activity log can still be emptied. Severity: Low.** *Verified.* The trigger `activity_log_kept` (`0187_acting_and_activity_log.sql:40`) stops row UPDATE and DELETE, but not `TRUNCATE` and not a superuser or table owner who disables the trigger. The application connects as the owner of the tables (*Assumption*: migrations run with the same login as the app, `migrate.ts` uses the app's `db`). *Proposed:* a separate database login for the app without TRUNCATE on `activity_log`, or a `before truncate` statement trigger that raises.

### SCH-05

**Time zone written into functions. Severity: Low.** *Verified.* Day boundaries are computed as `(now() at time zone 'Asia/Manila')::date` inside `order_seat()` (`0186_follow_the_map.sql:27`) and in the views (`crm_entry`, `0189_bigint_money.sql:92`). All stored times are `timestamptz` (no `timestamp without time zone` columns), which is correct. A company outside the Philippines on the same server would get Manila days. Acceptable today; note it for the multi-company plan.

### SCH-06

**Identity columns are `generated always`. Severity: Low.** *Verified.* 160 columns are `generated always as identity`. Copying rows between company databases or restoring a table by `insert` needs `overriding system value`, and the identity sequence must then be moved past the copied ids (`setval`). `copyStock` (`apps/api/src/companies/copy-stock.ts`) is the one place that copies between companies; *Unverified* whether it copies ids or lets new ones be made.

## 9. Read-only queries to verify this reconstruction on a live database

Run each on every company database (and Q1 on the control database). None of them changes anything.

```sql
-- Q1. Headline counts (expected on a company database: 203 tables, 2344 columns, 492 FKs, 202 PKs, 61 unique
--     constraints, 389 CHECKs, 502 indexes, 4 views, 20 functions, 9 triggers).
select
  (select count(*) from pg_tables where schemaname = 'public')                                        as tables,
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name in (select tablename from pg_tables where schemaname = 'public'))                  as columns,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'f')                                                    as foreign_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'p')                                                    as primary_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'u')                                                    as unique_constraints,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'c')                                                    as check_constraints,
  (select count(*) from pg_indexes where schemaname = 'public')                                        as indexes,
  (select count(*) from pg_views where schemaname = 'public')                                          as views,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') as functions,
  (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and not t.tgisinternal)                                                 as triggers,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S')                                                    as sequences;

-- Q2. Migrations applied: expect 190 rows, newest 0190_finance_automations.sql, and no old names
--     from migrate.ts RENAMED (0131_session_workspace.sql ... 0181_finance_automations.sql).
select count(*) as applied, min(name) as first, max(name) as last, max(applied_at) as last_at
from schema_migration;
select name from schema_migration
where name not in (select name from schema_migration where name ~ '^[0-9]{4}_')   -- odd names
   or name in ('0131_session_workspace.sql','0132_person_pin.sql','0133_own_passwords.sql',
               '0134_profile_and_two_step.sql','0135_sign_ups.sql','0149_tender_find_ask.sql',
               '0150_tender_find_ask_portal.sql','0177_acting_and_activity_log.sql',
               '0180_bigint_money.sql','0181_finance_automations.sql');

-- Q3. Every column, to diff against document 01 section 4.
select table_name, ordinal_position, column_name, data_type, udt_name,
       character_maximum_length, numeric_precision, numeric_scale,
       is_nullable, column_default, is_identity, identity_generation, is_generated
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- Q4. Every constraint with its definition (names prove the reconstructed default names).
select c.conrelid::regclass as table_name, c.conname, c.contype,
       pg_get_constraintdef(c.oid) as definition,
       case c.confdeltype when 'a' then 'no action' when 'r' then 'restrict' when 'c' then 'cascade'
                          when 'n' then 'set null' when 'd' then 'set default' end as on_delete
from pg_constraint c join pg_namespace n on n.oid = c.connamespace
where n.nspname = 'public'
order by 1, 3, 2;

-- Q5. Every index with its definition.
select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2;

-- Q6. A fingerprint of the whole structure: run on every company database; all must be equal.
select md5(string_agg(x, '|' order by x)) as structure_md5, count(*) as items from (
  select 'col:' || table_name || '.' || column_name || ':' || udt_name || ':' || is_nullable || ':' || coalesce(column_default, '') as x
    from information_schema.columns where table_schema = 'public'
  union all
  select 'con:' || conrelid::regclass || '.' || conname || ':' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'idx:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
) s;

-- Q7. Foreign keys whose referencing columns are not the leading columns of any index
--     (partial indexes count as covering here; expected: 311 rows, document 02 Appendix A parts 1-2).
select c.conrelid::regclass as child, c.conname,
       array_agg(a.attname order by k.ord) as fk_columns, c.confrelid::regclass as parent
from pg_constraint c
cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
where c.contype = 'f' and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] @> c.conkey
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] <@ c.conkey)
group by c.conrelid, c.conname, c.confrelid
order by 1, 2;

-- Q8. Foreign keys with an ON DELETE action other than NO ACTION (expected: one, order_pick -> order_item, SET NULL).
select conrelid::regclass, conname, pg_get_constraintdef(oid)
from pg_constraint
where contype = 'f' and connamespace = 'public'::regnamespace and confdeltype <> 'a';

-- Q9. Tables without a primary key (expected: book_ledger only).
select c.relname from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and not exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p');

-- Q10. Views, functions and triggers.
select viewname from pg_views where schemaname = 'public' order by 1;
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.provolatile, l.lanname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
where n.nspname = 'public' order by 1;
select tgrelid::regclass as table_name, tgname, pg_get_triggerdef(oid) as definition
from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
order by 1, 2;

-- Q11. Data steps: which ran and how.
select name, outcome, ran_at from data_step order by ran_at;

-- Q12. Size and use: rows (estimate), size, sequential vs index scans, to rank the missing-index work.
select s.relname, c.reltuples::bigint as est_rows, pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       s.seq_scan, s.seq_tup_read, s.idx_scan, s.n_tup_ins, s.n_tup_upd, s.n_tup_del
from pg_stat_user_tables s join pg_class c on c.oid = s.relid
where s.schemaname = 'public'
order by pg_total_relation_size(c.oid) desc;

-- Q13. Indexes never used since statistics were last reset (candidates for removal, check first).
select s.relname as table_name, s.indexrelname as index_name, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) as size, i.indisunique
from pg_stat_user_indexes s join pg_index i on i.indexrelid = s.indexrelid
where s.schemaname = 'public' and s.idx_scan = 0
order by pg_relation_size(s.indexrelid) desc;

-- Q14. Money columns still 32-bit integer (centavos overflow at 2,147,483,647 = PHP 21.47 million).
select table_name, column_name, data_type from information_schema.columns
where table_schema = 'public' and data_type = 'integer'
  and column_name ~ '(amount|price|total|salary|allowance|gross|net|tax|paid|credited|balance|points)'
order by 1, 2;

-- Q15. Rows deleted so far from tables that hold history (non-zero means hard deletes happen).
select relname, n_tup_del from pg_stat_user_tables
where schemaname = 'public' and n_tup_del > 0 order by n_tup_del desc;
```



---

<!-- ===== 02-TABLE-DEPENDENCIES.md ===== -->

# 02 - Table dependencies and structural findings

Part of the read-only database architecture audit of Bishnoi One. Written 2 December 2026. Source: `origin/main` at `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`, reconstructed from the 190 migration files as described in [01-DATABASE-SCHEMA.md](01-DATABASE-SCHEMA.md). File references are `file:line` in `apps/api/migrations/` unless a path is given.

Evidence labels: *Verified* (read in the code), *Observed* (live fact stated to the auditor), *Proposed* (recommendation), *Assumption*, *Unverified*. Severity: **High** (risk to data or to running the business), **Medium** (cost, speed or upkeep that will grow), **Low** (tidiness).

Headline: 203 tables, 492 foreign keys, 239 explicit indexes. 311 of the 492 foreign keys (63%) have no index that starts with their column(s). No foreign key cascades; one sets null. Three groups of tables reference each other in a circle, and nine tables reference themselves.

## 1. Which tables are most depended on

*Verified.* 54 of the 203 tables are referenced by at least one foreign key. Ranking by the number of foreign keys pointing at the table ("FKs in"), with the number of distinct tables those keys come from:

| Rank | Table | FKs in | From tables | Domain |
|---:|---|---:|---:|---|
| 1 | `person` | 256 | 144 | Identity and authentication |
| 2 | `customer` | 38 | 35 | CRM and customers |
| 3 | `medicine` | 26 | 26 | Inventory and purchasing |
| 4 | `sales_order` | 20 | 20 | Orders and sales |
| 5 | `seat` | 19 | 18 | Organisation and HR |
| 6 | `book_doc` | 10 | 9 | Books (accounting ledger) and tax |
| 7 | `channel_account` | 10 | 9 | Online sales, websites and inbox |
| 8 | `area` | 9 | 7 | Organisation and HR |
| 9 | `batch` | 9 | 9 | Inventory and purchasing |
| 10 | `warehouse` | 8 | 8 | Inventory and purchasing |
| 11 | `visit` | 8 | 8 | Field work (MedRep) |
| 12 | `lead` | 7 | 7 | Online sales, websites and inbox |
| 13 | `org_unit` | 6 | 5 | Organisation and HR |
| 14 | `points_account` | 5 | 5 | Online sales, websites and inbox |
| 15 | `channel` | 4 | 4 | Organisation and HR |
| 16 | `tender` | 4 | 4 | Tenders |
| 17 | `supplier` | 3 | 3 | Inventory and purchasing |
| 18 | `purchase` | 3 | 3 | Inventory and purchasing |
| 19 | `order_file` | 3 | 3 | Orders and sales |
| 20 | `tender_found` | 3 | 3 | Tenders |
| 21 | `invoice` | 2 | 2 | Finance (CRM invoices and money) |
| 22 | `order_item` | 2 | 2 | Orders and sales |
| 23 | `message_thread` | 2 | 2 | Notifications and messages |
| 24 | `past_order` | 2 | 2 | Legacy imports (Zoho history) |
| 25 | `pipeline_product` | 2 | 2 | Regulatory |
| 26 | `timekeeping_import` | 2 | 1 | Organisation and HR |
| 27 | `pay_register` | 2 | 2 | Payroll |
| 28 | `work_schedule` | 1 | 1 | Organisation and HR |
| 29 | `purchase_line` | 1 | 1 | Inventory and purchasing |
| 30 | `offer` | 1 | 1 | Orders and sales |
| 31 | `order_event` | 1 | 1 | Orders and sales |
| 32 | `refund` | 1 | 1 | Finance (CRM invoices and money) |
| 33 | `points_login` | 1 | 1 | Online sales, websites and inbox |
| 34 | `medicine_request` | 1 | 1 | Orders and sales |
| 35 | `field_expense_head` | 1 | 1 | Field work (MedRep) |
| 36 | `pay_run` | 1 | 1 | Payroll |
| 37 | `sales_return` | 1 | 1 | Orders and sales |
| 38 | `past_invoice` | 1 | 1 | Legacy imports (Zoho history) |
| 39 | `product_registration` | 1 | 1 | Regulatory |
| 40 | `book_line` | 1 | 1 | Books (accounting ledger) and tax |
| 41 | `book_account` | 1 | 1 | Books (accounting ledger) and tax |
| 42 | `sample_request` | 1 | 1 | Inventory and purchasing |
| 43 | `complaint` | 1 | 1 | CRM and customers |
| 44 | `bank_import` | 1 | 1 | Finance (CRM invoices and money) |
| 45 | `bank_reconciliation` | 1 | 1 | Finance (CRM invoices and money) |
| 46 | `clidp_account` | 1 | 1 | CRM and customers |
| 47 | `field_day` | 1 | 1 | Field work (MedRep) |
| 48 | `visit_plan` | 1 | 1 | Field work (MedRep) |
| 49 | `leave_credit` | 1 | 1 | Organisation and HR |
| 50 | `person_leave` | 1 | 1 | Organisation and HR |
| 51 | `pay_register_map` | 1 | 1 | Payroll |
| 52 | `hr_document` | 1 | 1 | Organisation and HR |
| 53 | `payment` | 1 | 1 | Finance (CRM invoices and money) |
| 54 | `bir_atc_rate` | 1 | 1 | Books (accounting ledger) and tax |

`person` alone receives 256 of the 492 foreign keys (52%): 255 from 143 other tables plus its own `reports_to`. Most are "who did it" stamps (`created_by`, `approved_by`, `by_person` and the like): 189 of them end in `_by` or start with `by_`.

Tables with the most foreign keys going out:

| Table | FKs out | of which to `person` |
|---|---:|---:|
| `sales_order` | 24 | 17 |
| `seat_request` | 10 | 4 |
| `lead` | 9 | 4 |
| `hr_form` | 8 | 8 |
| `customer` | 7 | 4 |
| `payment` | 7 | 2 |
| `person_leave` | 7 | 7 |
| `field_expense` | 7 | 3 |
| `book_doc` | 7 | 2 |
| `sample_move` | 7 | 2 |
| `visit` | 6 | 3 |
| `tender` | 6 | 3 |
| `complaint` | 6 | 3 |
| `order_pick` | 5 | 1 |
| `sales_return` | 5 | 4 |

## 2. Entity-relationship diagrams by domain

Each diagram shows at most 25 tables and only the foreign keys between the tables in it. Several keys from one table to the same parent are drawn as one line with the count. `||--o{` = required (NOT NULL) key; `|o--o{` = optional key. Columns are left out; see document 01 for them.

### 2.1 Core: identity and organisation (mandatory view)

```mermaid
erDiagram
    area |o--o{ customer : "area_id"
    area ||--o{ customer_hq : "area_id"
    area |o--o{ customer_move : "from_area, to_area"
    area |o--o{ person : "area_id"
    area |o--o{ seat : "area_id"
    area |o--o{ seat_request : "area_id, made_area_id"
    channel ||--o{ area : "channel_id"
    channel |o--o{ org_unit : "channel_id"
    channel |o--o{ person : "channel_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ customer_hq : "customer_id"
    customer ||--o{ customer_move : "customer_id"
    org_unit |o--o{ org_unit : "parent_id"
    org_unit ||--o{ place_grant : "unit_id"
    org_unit ||--o{ seat : "unit_id"
    org_unit ||--o{ seat_request : "unit_id, made_unit_id"
    person ||--o{ account_event : "person_id, by_person"
    person |o--o{ activity_log : "doer_id, through_id"
    person |o--o{ channel : "head_id"
    person ||--o{ customer : "4 keys"
    person ||--o{ customer_hq : "by_person"
    person ||--o{ customer_move : "by_person"
    person ||--o{ employee : "4 keys"
    person |o--o{ hr_position : "created_by, archived_by"
    person |o--o{ person : "reports_to"
    person ||--o{ person_photo : "person_id"
    person ||--o{ person_signature : "person_id"
    person ||--o{ person_two_step : "person_id"
    person ||--o{ place_grant : "by_person, ended_by"
    person ||--o{ place_seat : "by_person, ended_by"
    person |o--o{ seat : "boss_id"
    person ||--o{ seat_holder : "3 keys"
    person ||--o{ seat_request : "4 keys"
    person ||--o{ session : "person_id, viewed_by"
    person ||--o{ sign_in_ticket : "person_id"
    person |o--o{ sign_up : "decided_by, person_id"
    person |o--o{ work_schedule : "created_by, archived_by"
    seat |o--o{ customer : "map_seat_id"
    seat ||--o{ place_seat : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    seat ||--o{ seat_holder : "seat_id"
    seat |o--o{ seat_request : "seat_id, for_seat_id"
    work_schedule |o--o{ person : "schedule_id"
```

### 2.2 HR, attendance and leave

```mermaid
erDiagram
    hr_document ||--o{ hr_clearance_sign : "document_id"
    leave_credit |o--o{ leave_credit : "reverses"
    person ||--o{ attendance : "person_id, changed_by"
    person ||--o{ attendance_fix : "4 keys"
    person ||--o{ biometric_day : "person_id, resolved_by"
    person ||--o{ desk_shift : "3 keys"
    person ||--o{ employee : "4 keys"
    person |o--o{ holiday : "made_by, archived_by"
    person |o--o{ hr_clearance_sign : "signed_by"
    person ||--o{ hr_document : "3 keys"
    person ||--o{ hr_event : "person_id, by_person"
    person ||--o{ hr_form : "8 keys"
    person ||--o{ hr_paper : "3 keys"
    person ||--o{ leave_credit : "person_id, made_by"
    person |o--o{ local_holiday : "made_by, archived_by"
    person |o--o{ person : "reports_to"
    person ||--o{ person_leave : "7 keys"
    person |o--o{ seat : "boss_id"
    person ||--o{ timekeeping_device : "3 keys"
    person ||--o{ timekeeping_import : "made_by"
    person ||--o{ work_log : "person_id"
    person |o--o{ work_schedule : "created_by, archived_by"
    person_leave ||--o{ leave_file : "leave_id"
    seat |o--o{ seat : "reports_to_seat_id"
    timekeeping_import ||--o{ biometric_day : "import_id, superseded_by"
    work_schedule |o--o{ person : "schedule_id"
```

### 2.3 Payroll

```mermaid
erDiagram
    book_doc |o--o{ book_doc : "reversal_of"
    book_doc |o--o{ pay_run : "journal_doc_id"
    pay_register ||--o{ pay_register_compare : "register_id"
    pay_register ||--o{ pay_register_match : "register_id"
    pay_register_map ||--o{ pay_register_compare : "map_id"
    pay_run ||--o{ payslip : "run_id"
    person |o--o{ book_doc : "created_by, voided_by"
    person ||--o{ employee : "4 keys"
    person ||--o{ pay_adjustment : "3 keys"
    person ||--o{ pay_change : "3 keys"
    person ||--o{ pay_register : "made_by"
    person ||--o{ pay_register_compare : "made_by"
    person ||--o{ pay_register_map : "made_by"
    person ||--o{ pay_register_match : "person_id, confirmed_by"
    person ||--o{ pay_release_ask : "asked_by, decided_by"
    person ||--o{ pay_run : "released_by"
    person ||--o{ payslip : "person_id"
    person |o--o{ person : "reports_to"
    pay_rule { bigint id }
```

### 2.4 CRM and customers

```mermaid
erDiagram
    area |o--o{ customer : "area_id"
    area ||--o{ customer_hq : "area_id"
    area |o--o{ customer_move : "from_area, to_area"
    area |o--o{ person : "area_id"
    area |o--o{ seat : "area_id"
    clidp_account ||--o{ clidp_account_event : "account_id"
    complaint ||--o{ complaint_event : "complaint_id"
    customer |o--o{ account_call : "customer_id"
    customer ||--o{ b2b_account : "customer_id"
    customer ||--o{ care_group : "doctor_id"
    customer ||--o{ clidp_account : "customer_id"
    customer ||--o{ clidp_listing : "customer_id"
    customer ||--o{ clidp_rate : "customer_id"
    customer |o--o{ complaint : "customer_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ customer_field : "customer_id, firm_id"
    customer ||--o{ customer_file : "customer_id"
    customer ||--o{ customer_hq : "customer_id"
    customer ||--o{ customer_move : "customer_id"
    customer ||--o{ customer_person : "customer_id"
    customer ||--o{ doctor_list : "customer_id"
    customer ||--o{ hospital_accreditation : "customer_id"
    customer ||--o{ hospital_formulary : "customer_id"
    customer ||--o{ hospital_join : "customer_id"
    customer ||--o{ mt_listing : "customer_id"
    medicine ||--o{ clidp_listing : "medicine_id"
    medicine ||--o{ clidp_rate : "medicine_id"
    medicine |o--o{ complaint : "medicine_id"
    medicine ||--o{ hospital_formulary : "medicine_id"
    medicine ||--o{ mt_listing : "medicine_id"
    order_file |o--o{ customer_file : "order_file_id"
    person ||--o{ account_call : "by_person"
    person |o--o{ b2b_account : "3 keys"
    person ||--o{ care_group : "3 keys"
    person ||--o{ clidp_account : "coach_id"
    person ||--o{ clidp_account_event : "by_person"
    person ||--o{ clidp_listing : "added_by"
    person ||--o{ clidp_rate : "by_person"
    person ||--o{ complaint : "3 keys"
    person ||--o{ complaint_event : "by_person"
    person ||--o{ customer : "4 keys"
    person |o--o{ customer_field : "off_asked_by, changed_by"
    person ||--o{ customer_file : "by_person"
    person ||--o{ customer_hq : "by_person"
    person ||--o{ customer_move : "by_person"
    person ||--o{ doctor_list : "set_by, ended_by"
    person ||--o{ hospital_accreditation : "by_person"
    person ||--o{ hospital_formulary : "by_person"
    person ||--o{ hospital_join : "by_person, ended_by"
    person ||--o{ mt_listing : "added_by"
    person ||--o{ order_file : "by_person"
    person |o--o{ person : "reports_to"
    person |o--o{ seat : "boss_id"
    seat |o--o{ account_call : "seat_id"
    seat |o--o{ care_group : "seat_id"
    seat |o--o{ customer : "map_seat_id"
    seat ||--o{ doctor_list : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
```

### 2.5 Order lifecycle and CRM money

```mermaid
erDiagram
    batch ||--o{ order_pick : "batch_id"
    batch |o--o{ sales_return_line : "batch_id"
    book_doc |o--o{ book_doc : "reversal_of"
    book_doc |o--o{ payment : "credit_doc_id"
    customer |o--o{ book_doc : "customer_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ invoice : "customer_id"
    customer |o--o{ lead : "customer_id, doctor_id"
    customer ||--o{ payment : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    invoice ||--o{ payment : "invoice_id"
    invoice ||--o{ refund : "invoice_id"
    lead |o--o{ sales_order : "lead_id"
    medicine ||--o{ batch : "medicine_id"
    medicine ||--o{ offer : "medicine_id"
    medicine ||--o{ order_item : "medicine_id"
    medicine ||--o{ sales_return_line : "medicine_id"
    offer |o--o{ order_item : "offer_id"
    order_event |o--o{ order_file : "hold_event_id"
    order_file |o--o{ gl_money_mark : "proof_id"
    order_file |o--o{ payment : "proof_id"
    order_item |o--o{ order_pick : "order_item_id"
    order_item ||--o{ sales_return_line : "order_item_id"
    payment |o--o{ gl_money_mark : "payment_id"
    person |o--o{ book_doc : "created_by, voided_by"
    person ||--o{ customer : "4 keys"
    person ||--o{ gl_money_mark : "by_person, decided_by"
    person ||--o{ invoice : "by_person"
    person |o--o{ lead : "4 keys"
    person ||--o{ offer : "created_by, ended_by"
    person ||--o{ order_ask : "asked_by, asked_to"
    person |o--o{ order_assignment : "person_id, by_person"
    person ||--o{ order_check : "by_person"
    person ||--o{ order_event : "by_person"
    person ||--o{ order_file : "by_person"
    person ||--o{ order_pick : "by_person"
    person |o--o{ order_version : "by_person"
    person ||--o{ payment : "by_person, removed_by"
    person |o--o{ person : "reports_to"
    person ||--o{ refund : "by_person"
    person ||--o{ sales_order : "17 keys"
    person ||--o{ sales_return : "4 keys"
    person |o--o{ seat : "boss_id"
    refund |o--o{ payment : "credit_refund_id"
    sales_order ||--o{ gl_money_mark : "order_id"
    sales_order ||--o{ invoice : "order_id"
    sales_order |o--o{ lead : "order_id"
    sales_order ||--o{ order_ask : "order_id"
    sales_order ||--o{ order_assignment : "order_id"
    sales_order ||--o{ order_check : "order_id"
    sales_order ||--o{ order_event : "order_id"
    sales_order ||--o{ order_file : "order_id"
    sales_order ||--o{ order_item : "order_id"
    sales_order ||--o{ order_pick : "order_id"
    sales_order ||--o{ order_step : "order_id"
    sales_order ||--o{ order_version : "order_id"
    sales_order ||--o{ sales_return : "order_id"
    sales_return ||--o{ sales_return_line : "return_id"
    seat |o--o{ customer : "map_seat_id"
    seat |o--o{ sales_order : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    warehouse |o--o{ book_doc : "warehouse_id"
    warehouse ||--o{ order_pick : "warehouse_id"
    warehouse |o--o{ sales_order : "warehouse_id"
    warehouse |o--o{ sales_return_line : "warehouse_id"
```

### 2.6 Targets, scores and requests

```mermaid
erDiagram
    customer |o--o{ customer : "works_at"
    customer |o--o{ lead : "customer_id, doctor_id"
    customer |o--o{ medicine_request_ask : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    lead ||--o{ quotation_link : "lead_id"
    lead |o--o{ sales_order : "lead_id"
    medicine |o--o{ medicine_request : "medicine_id"
    medicine ||--o{ promo : "medicine_id"
    medicine_request ||--o{ medicine_request_ask : "request_id"
    person ||--o{ customer : "4 keys"
    person ||--o{ huddle : "person_id"
    person |o--o{ lead : "4 keys"
    person ||--o{ medicine_request : "asked_by, answered_by"
    person ||--o{ medicine_request_ask : "person_id"
    person |o--o{ person : "reports_to"
    person ||--o{ promo : "created_by"
    person |o--o{ quotation_link : "created_by"
    person ||--o{ sales_order : "17 keys"
    person ||--o{ sales_target : "person_id, set_by"
    person ||--o{ score_dispute : "person_id, answered_by"
    person ||--o{ score_month : "person_id"
    person |o--o{ seat : "boss_id"
    person ||--o{ seat_target : "set_by"
    person |o--o{ target_sheet_row : "set_by"
    sales_order |o--o{ lead : "order_id"
    seat |o--o{ customer : "map_seat_id"
    seat |o--o{ huddle : "seat_id"
    seat |o--o{ sales_order : "seat_id"
    seat |o--o{ score_month : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    seat ||--o{ seat_target : "seat_id"
    seat |o--o{ target_sheet_row : "seat_id"
```

### 2.7 Books (ledger) and tax

```mermaid
erDiagram
    bir_atc_rate |o--o{ book_doc_tax_meta : "atc_code"
    book_account |o--o{ book_account : "parent_id"
    book_doc |o--o{ book_doc : "reversal_of"
    book_doc ||--o{ book_doc_tax_meta : "doc_id"
    book_doc ||--o{ book_file : "doc_id"
    book_doc ||--o{ book_ledger : "doc_id"
    book_doc ||--o{ book_line : "doc_id"
    book_doc ||--o{ book_link : "from_doc, to_doc"
    book_line |o--o{ book_line : "from_line"
    customer |o--o{ book_doc : "customer_id"
    customer |o--o{ customer : "works_at"
    medicine |o--o{ book_item : "medicine_id"
    medicine |o--o{ book_line : "medicine_id"
    person |o--o{ bir_filing_log : "by_person"
    person |o--o{ bir_taxpayer_profile : "updated_by"
    person |o--o{ book_account : "created_by"
    person |o--o{ book_doc : "created_by, voided_by"
    person |o--o{ book_doc_tax_meta : "updated_by"
    person |o--o{ book_lock : "locked_by"
    person |o--o{ book_lock_event : "by_person"
    person ||--o{ customer : "4 keys"
    person |o--o{ finance_account_map : "updated_by"
    person |o--o{ person : "reports_to"
    person ||--o{ purchase : "created_by, received_by"
    purchase |o--o{ book_doc : "purchase_id"
    supplier |o--o{ book_doc : "supplier_id"
    supplier ||--o{ purchase : "supplier_id"
    supplier ||--o{ supplier_person : "supplier_id"
    warehouse |o--o{ book_doc : "warehouse_id"
    warehouse ||--o{ purchase : "warehouse_id"
    book_price_list { bigint id }
    book_activity { bigint id }
    book_option { bigint id }
    book_tax { bigint id }
```

### 2.8 Bank and payments

```mermaid
erDiagram
    bank_import |o--o{ bank_line : "import_id"
    bank_reconciliation ||--o{ bank_cleared : "reconciliation_id"
    book_doc |o--o{ book_doc : "reversal_of"
    book_doc |o--o{ field_expense : "reimbursed_doc_id"
    book_doc |o--o{ pay_run : "journal_doc_id"
    book_doc |o--o{ payment : "credit_doc_id"
    customer |o--o{ book_doc : "customer_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ invoice : "customer_id"
    customer ||--o{ payment : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    invoice ||--o{ payment : "invoice_id"
    invoice ||--o{ refund : "invoice_id"
    order_file |o--o{ payment : "proof_id"
    person |o--o{ bank_import : "by_person"
    person |o--o{ bank_line : "done_by"
    person |o--o{ bank_reconciliation : "by_person, undone_by"
    person |o--o{ bank_rule : "created_by"
    person |o--o{ book_doc : "created_by, voided_by"
    person ||--o{ customer : "4 keys"
    person ||--o{ field_expense : "3 keys"
    person ||--o{ invoice : "by_person"
    person ||--o{ order_file : "by_person"
    person ||--o{ pay_run : "released_by"
    person ||--o{ payment : "by_person, removed_by"
    person |o--o{ person : "reports_to"
    person ||--o{ refund : "by_person"
    person ||--o{ sales_order : "17 keys"
    refund |o--o{ payment : "credit_refund_id"
    sales_order ||--o{ invoice : "order_id"
    sales_order ||--o{ order_file : "order_id"
```

### 2.9 Inventory, purchasing and samples

```mermaid
erDiagram
    batch ||--o{ batch_cost_change : "batch_id"
    batch ||--o{ order_pick : "batch_id"
    batch |o--o{ purchase_line : "batch_id"
    batch |o--o{ sample_move : "batch_id"
    batch ||--o{ sample_stock : "batch_id"
    batch ||--o{ stock : "batch_id"
    batch ||--o{ stock_move : "batch_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    customer |o--o{ sample_move : "customer_id"
    customer ||--o{ visit : "customer_id"
    medicine ||--o{ batch : "medicine_id"
    medicine ||--o{ medicine_canvass : "medicine_id"
    medicine ||--o{ medicine_price : "medicine_id"
    medicine ||--o{ medicine_sku : "medicine_id"
    medicine ||--o{ price_change : "medicine_id"
    medicine ||--o{ purchase_line : "medicine_id"
    medicine ||--o{ sample_move : "medicine_id"
    medicine ||--o{ stock_move : "medicine_id"
    medicine ||--o{ stock_news : "medicine_id"
    person ||--o{ customer : "4 keys"
    person |o--o{ medicine_canvass : "updated_by"
    person ||--o{ order_pick : "by_person"
    person |o--o{ person : "reports_to"
    person ||--o{ price_change : "by_person"
    person ||--o{ purchase : "created_by, received_by"
    person ||--o{ sales_order : "17 keys"
    person ||--o{ sample_move : "person_id, by_person"
    person ||--o{ sample_request : "4 keys"
    person ||--o{ sample_stock : "person_id"
    person ||--o{ stock_move : "by_person"
    person ||--o{ stock_news : "by_person"
    person ||--o{ visit : "3 keys"
    purchase ||--o{ purchase_cost : "purchase_id"
    purchase ||--o{ purchase_line : "purchase_id"
    purchase_line |o--o{ batch : "purchase_line_id"
    sales_order ||--o{ order_pick : "order_id"
    sample_request |o--o{ sample_move : "request_id"
    supplier ||--o{ purchase : "supplier_id"
    visit |o--o{ sample_move : "visit_id"
    visit |o--o{ visit : "from_visit"
    warehouse ||--o{ order_pick : "warehouse_id"
    warehouse ||--o{ purchase : "warehouse_id"
    warehouse |o--o{ sales_order : "warehouse_id"
    warehouse |o--o{ sample_request : "issued_from"
    warehouse ||--o{ stock : "warehouse_id"
    warehouse ||--o{ stock_move : "warehouse_id"
```

### 2.10 Online sales, websites and inbox

```mermaid
erDiagram
    channel_account ||--o{ email_held : "account_id"
    channel_account ||--o{ email_sender : "account_id"
    channel_account |o--o{ inbox_event : "account_id"
    channel_account |o--o{ lead : "chat_account_id, site_account_id"
    channel_account ||--o{ lead_message : "account_id"
    channel_account |o--o{ web_call : "account_id"
    channel_account ||--o{ web_catalog_sent : "account_id"
    channel_account ||--o{ web_order : "account_id"
    channel_account ||--o{ web_request : "account_id"
    customer |o--o{ customer : "works_at"
    customer |o--o{ lead : "customer_id, doctor_id"
    customer |o--o{ points_account : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    lead ||--o{ lead_event : "lead_id"
    lead ||--o{ lead_file : "lead_id"
    lead ||--o{ lead_message : "lead_id"
    lead |o--o{ sales_order : "lead_id"
    lead |o--o{ web_order : "lead_id"
    lead |o--o{ web_request : "lead_id"
    medicine ||--o{ web_catalog_sent : "medicine_id"
    person |o--o{ channel_account : "connected_by"
    person ||--o{ customer : "4 keys"
    person |o--o{ email_held : "decided_by"
    person |o--o{ email_sender : "by_person"
    person |o--o{ lead : "4 keys"
    person |o--o{ lead_event : "by_person"
    person |o--o{ lead_file : "by_person"
    person |o--o{ lead_message : "by_person"
    person |o--o{ person : "reports_to"
    person |o--o{ points_entry : "by_person"
    person ||--o{ sales_order : "17 keys"
    points_account ||--o{ points_entry : "account_id"
    points_account |o--o{ points_login : "account_id"
    points_account ||--o{ points_reservation : "account_id"
    points_account ||--o{ points_settlement : "account_id"
    points_account ||--o{ points_web_account : "account_id"
    points_login ||--o{ points_session : "login_id"
    sales_order |o--o{ lead : "order_id"
    sales_order |o--o{ points_entry : "order_id"
    sales_order |o--o{ points_reservation : "order_id"
    sales_order ||--o{ points_settlement : "order_id"
    web_retired_product { bigint id }
```

### 2.11 Field work (MedRep)

```mermaid
erDiagram
    book_doc |o--o{ book_doc : "reversal_of"
    book_doc |o--o{ field_expense : "reimbursed_doc_id"
    customer |o--o{ book_doc : "customer_id"
    customer |o--o{ customer : "works_at"
    customer ||--o{ field_follow_up : "customer_id"
    customer ||--o{ field_prescribing : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    customer |o--o{ sample_move : "customer_id"
    customer ||--o{ visit : "customer_id"
    field_day ||--o{ field_day_event : "day_id"
    field_expense_head |o--o{ field_expense : "head"
    medicine ||--o{ field_prescribing : "medicine_id"
    medicine ||--o{ sample_move : "medicine_id"
    person |o--o{ book_doc : "created_by, voided_by"
    person ||--o{ customer : "4 keys"
    person |o--o{ field_allowance : "set_by"
    person ||--o{ field_day : "person_id, seen_by"
    person ||--o{ field_expense : "3 keys"
    person ||--o{ field_follow_up : "person_id"
    person ||--o{ field_prescribing : "by_person"
    person ||--o{ live_location : "person_id"
    person |o--o{ person : "reports_to"
    person ||--o{ plan_day : "person_id"
    person ||--o{ plan_deviation : "person_id, decided_by"
    person ||--o{ plan_revision : "decided_by"
    person ||--o{ sales_order : "17 keys"
    person ||--o{ sample_move : "person_id, by_person"
    person |o--o{ seat : "boss_id"
    person ||--o{ visit : "3 keys"
    person ||--o{ visit_change : "by_person"
    person ||--o{ visit_file : "by_person"
    person ||--o{ visit_plan : "person_id, decided_by"
    sales_order ||--o{ visit_order : "order_id"
    seat |o--o{ customer : "map_seat_id"
    seat |o--o{ field_day : "seat_id"
    seat |o--o{ field_expense : "seat_id"
    seat |o--o{ sales_order : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    seat |o--o{ visit : "seat_id"
    visit |o--o{ field_expense : "visit_id"
    visit |o--o{ field_follow_up : "visit_id"
    visit |o--o{ plan_deviation : "visit_id"
    visit |o--o{ sample_move : "visit_id"
    visit |o--o{ visit : "from_visit"
    visit ||--o{ visit_change : "visit_id"
    visit ||--o{ visit_file : "visit_id"
    visit ||--o{ visit_order : "visit_id"
    visit_plan ||--o{ plan_revision : "plan_id"
```

### 2.12 Tenders and regulatory

```mermaid
erDiagram
    customer |o--o{ customer : "works_at"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    customer ||--o{ tender : "agency_id"
    customer |o--o{ tender_found : "agency_id"
    medicine |o--o{ product_registration : "medicine_id"
    medicine |o--o{ tender_found_line : "medicine_id"
    medicine ||--o{ tender_line : "medicine_id"
    person ||--o{ company_paper : "added_by"
    person ||--o{ customer : "4 keys"
    person |o--o{ person : "reports_to"
    person ||--o{ pipeline_product : "handled_by, added_by"
    person ||--o{ product_registration : "handled_by, added_by"
    person ||--o{ reg_event : "by_person"
    person ||--o{ sales_order : "17 keys"
    person |o--o{ seat : "boss_id"
    person ||--o{ tender : "3 keys"
    person ||--o{ tender_bidder : "by_person"
    person ||--o{ tender_event : "by_person"
    person ||--o{ tender_find_ask : "by_person"
    person |o--o{ tender_found : "screened_by"
    person ||--o{ tender_found_event : "by_person"
    person |o--o{ tender_found_line : "picked_by"
    pipeline_product |o--o{ product_registration : "pipeline_id"
    pipeline_product |o--o{ reg_event : "pipeline_id"
    product_registration |o--o{ reg_event : "registration_id"
    sales_order |o--o{ tender : "order_id"
    seat |o--o{ customer : "map_seat_id"
    seat |o--o{ sales_order : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    seat |o--o{ tender : "seat_id"
    tender ||--o{ tender_bidder : "tender_id"
    tender ||--o{ tender_event : "tender_id"
    tender |o--o{ tender_found : "tender_id"
    tender ||--o{ tender_line : "tender_id"
    tender_found ||--o{ tender_found_event : "found_id"
    tender_found ||--o{ tender_found_file : "found_id"
    tender_found ||--o{ tender_found_line : "found_id"
    tender_find_run { bigint id }
    tender_find_login { bigint id }
    tender_robot_row { bigint id }
```

### 2.13 Messages, notifications and Zoho history

```mermaid
erDiagram
    customer |o--o{ customer : "works_at"
    customer ||--o{ past_invoice : "customer_id"
    customer ||--o{ past_order : "customer_id"
    customer ||--o{ past_payment : "customer_id"
    customer ||--o{ sales_order : "customer_id, doctor_id"
    customer ||--o{ zoho_contact : "customer_id"
    medicine ||--o{ medicine_sku : "medicine_id"
    message_thread ||--o{ message : "thread_id"
    message_thread ||--o{ message_member : "thread_id"
    org_unit |o--o{ message_thread : "unit_id"
    org_unit |o--o{ org_unit : "parent_id"
    org_unit ||--o{ seat : "unit_id"
    past_invoice |o--o{ past_payment : "past_invoice_id"
    past_order |o--o{ past_invoice : "past_order_id"
    past_order ||--o{ past_order_item : "past_order_id"
    person ||--o{ customer : "4 keys"
    person ||--o{ message : "by_person"
    person ||--o{ message_member : "person_id"
    person ||--o{ message_thread : "created_by"
    person ||--o{ notification : "person_id"
    person |o--o{ person : "reports_to"
    person ||--o{ sales_order : "17 keys"
    person |o--o{ seat : "boss_id"
    person |o--o{ zoho_seller : "set_by"
    sales_order |o--o{ notification : "order_id"
    seat |o--o{ customer : "map_seat_id"
    seat |o--o{ sales_order : "seat_id"
    seat |o--o{ seat : "reports_to_seat_id"
    seat |o--o{ zoho_seller : "seat_id"
```

Tables in no diagram (they have no foreign keys at all, or only to tables drawn elsewhere): `counter`, `setting`, `slow_request`, `data_step`, `schema_migration`.

## 3. Findings

### Index of findings

| ID | Severity | Finding |
|---|---|---|
| [DEP-01](#dep-01---311-foreign-keys-have-no-supporting-index) | High | 311 foreign keys have no supporting index |
| [DEP-02](#dep-02---three-circular-dependencies-two-of-them-duplicated-links) | Medium | Three circular dependencies, two of them duplicated links |
| [DEP-03](#dep-03---nine-self-references-none-protected-against-loops-longer-than-one-step) | Medium | Nine self-references, none protected against loops longer than one step |
| [DEP-04](#dep-04---delete-behaviour-no-cascades-one-set-null-and-some-deletes-in-code-that-lose-history) | Medium | Delete behaviour: no cascades, one SET NULL, and some deletes in code that lose history |
| [DEP-05](#dep-05---sales_order-is-one-very-wide-table-carrying-the-whole-workflow) | Medium | `sales_order` is one very wide table carrying the whole workflow |
| [DEP-06](#dep-06---the-role-list-is-written-twice-and-has-been-changed-four-times-three-of-them-in-both-places) | Medium | The role list is written twice and has been changed four times, three of them in both places |
| [DEP-07](#dep-07---enumerations-as-repeated-text-check-lists) | Low | Enumerations as repeated text CHECK lists |
| [DEP-08](#dep-08---money-columns-mixed-integer-bigint-and-numeric) | Medium | Money columns: mixed integer, bigint and numeric |
| [DEP-09](#dep-09---ledger-accounts-are-linked-by-their-name-not-by-a-key) | High | Ledger accounts are linked by their name, not by a key |
| [DEP-10](#dep-10---48-json-columns-some-holding-data-the-database-should-check) | Medium | 48 JSON columns, some holding data the database should check |
| [DEP-11](#dep-11---lists-of-person-ids-in-arrays-cannot-be-checked) | Medium | Lists of person ids in arrays cannot be checked |
| [DEP-12](#dep-12---parallel-models-of-the-same-thing) | Medium | Parallel models of the same thing |
| [DEP-13](#dep-13---copied-names-and-phone-numbers-beside-keys) | Low | Copied names and phone numbers beside keys |
| [DEP-14](#dep-14---file-bytes-still-have-columns-in-16-tables) | Low | File bytes still have columns in 16 tables |
| [DEP-15](#dep-15---one-table-without-a-primary-key-13-tables-with-no-foreign-keys-at-all) | Low | One table without a primary key, 13 tables with no foreign keys at all |
| [DEP-16](#dep-16---duplicate-and-overlapping-indexes) | Low | Duplicate and overlapping indexes |
| [DEP-17](#dep-17---migration-runner-no-checksum-no-lock-renumbering-by-hand) | Medium | Migration runner: no checksum, no lock, renumbering by hand |
| [DEP-18](#dep-18---place-codes-and-skus-are-text-without-a-reference-table) | Low | Place codes and SKUs are text without a reference table |


### DEP-01 - 311 foreign keys have no supporting index

**Severity: High.** *Verified.* Postgres does not index the referencing side of a foreign key by itself. Of the 492 foreign keys, 311 are not the leading column(s) of any index, primary key or unique constraint, and 26 more are covered only by a partial index whose condition is not just `<column> is not null` (an index `where col is not null` was counted as covering, since a foreign-key lookup implies it), which helps only queries with the same condition. 199 of the 311 point at `person` (mostly "who did it" stamps, rarely searched by); the other 112 are structural links that screens and reports join on (for example `stock_move.batch_id`, `order_item.medicine_id`, `sales_order.channel_id`, `purchase.supplier_id`, `complaint.order_id`). Effects: (1) every join or filter from the parent side ("all moves of this batch", "all orders of this channel") reads the whole child table; (2) a DELETE of a parent row, or an UPDATE of its key, makes Postgres scan every child table that has no index, holding locks; with `person` referenced from 143 other tables, deleting a person (as data step `2026-11-28 hq-phase1` does, `apps/api/src/db/data-steps.ts:20-29`) means 256 foreign-key checks, 199 of them on columns with no index (a full scan each). Severity is High for the structural group on tables that grow (stock, orders, visits, books); Medium for the person stamps. *Proposed:* index the structural group first (list in Appendix A, part 1), then measure with Q12 and Q13 (document 01, section 9) before indexing stamps. Every index slows writes slightly; do not add all 311 blindly.

### DEP-02 - Three circular dependencies, two of them duplicated links

**Severity: Medium.** *Verified.* Strongly connected groups in the table graph (self-references left out):

- `area`, `channel`, `person`, `work_schedule`
- `batch`, `purchase_line`
- `lead`, `sales_order`

The foreign keys that close the circles:

| From | Column | To | NOT NULL | Defined at |
|---|---|---|---|---|
| `channel` | `head_id` | `person` | no | `0007_channel_head.sql:3` |
| `area` | `channel_id` | `channel` | yes | `0001_people.sql:15` |
| `person` | `channel_id` | `channel` | no | `0001_people.sql:32` |
| `person` | `area_id` | `area` | no | `0001_people.sql:33` |
| `person` | `schedule_id` | `work_schedule` | no | `0034_work_hours_attendance.sql:24` |
| `work_schedule` | `created_by` | `person` | no | `0152_attendance_fixes_and_schedules.sql:49` |
| `work_schedule` | `archived_by` | `person` | no | `0152_attendance_fixes_and_schedules.sql:51` |
| `batch` | `purchase_line_id` | `purchase_line` | no | `0003_purchasing.sql:88` |
| `purchase_line` | `batch_id` | `batch` | no | `0003_purchasing.sql:62` |
| `sales_order` | `lead_id` | `lead` | no | `0014_online.sql:95` |
| `lead` | `order_id` | `sales_order` | no | `0014_online.sql:44` |

Every circle has at least one optional (nullable) key, so rows can always be inserted (insert one side with null, then update) and none needs a deferrable constraint. The circles still matter: (1) `channel.head_id` → `person` and `person.channel_id` → `channel` make the organisation tables impossible to load or copy in a simple parent-first order; a copy tool (backups by table, `copyStock` for a new company, `apps/api/src/companies/copy-stock.ts`, called at `apps/api/src/companies/registry.ts:341`) must break the circle by hand. (2) `lead.order_id` and `sales_order.lead_id` store the same link twice, in both directions, and nothing makes them agree (a lead can point at an order whose `lead_id` is another lead). (3) `batch.purchase_line_id` and `purchase_line.batch_id` are the same: two copies of a one-to-one link. *Proposed:* keep one direction of each pair (the child side) and drop the other after checking the data agrees, or add a check job in `src/checks/integrity.ts`.

### DEP-03 - Nine self-references, none protected against loops longer than one step

**Severity: Medium.** *Verified.* Nine tables reference themselves:

| Table | Column | Defined at |
|---|---|---|
| `person` | `reports_to` | `0001_people.sql:34` |
| `customer` | `works_at` | `0006_customers.sql:18` |
| `org_unit` | `parent_id` | `0026_org.sql:12` |
| `seat` | `reports_to_seat_id` | `0026_org.sql:39` |
| `visit` | `from_visit` | `0039_leave_and_visits.sql:42` |
| `book_doc` | `reversal_of` | `0101_books_writes.sql:67` |
| `book_line` | `from_line` | `0072_book_actions.sql:12` |
| `book_account` | `parent_id` | `0077_ledger.sql:13` |
| `leave_credit` | `reverses` | `0154_leave_and_forms_rules.sql:16` |

Only `person` has a check that a row does not point at itself (`person_check`, `0001_people.sql:41`). None of the trees (`org_unit.parent_id`, `seat.reports_to_seat_id`, `person.reports_to`, `book_account.parent_id`, `customer.works_at`) is protected against a longer loop (A → B → A); the recursive functions that walk them (`seat_division`, `unit_division`, `seat_channel` and others, document 01 section 6) use `with recursive` and would loop until stopped if such a loop were saved. *Unverified* whether the API refuses such loops before writing. *Proposed:* a check in `src/checks/integrity.ts` for loops in each tree, and `cycle` detection (`... cycle id set is_cycle using path`, available in Postgres 14+) in the recursive functions. `seat.reports_to_seat_id` and `book_doc.reversal_of` have no index (DEP-01).

### DEP-04 - Delete behaviour: no cascades, one SET NULL, and some deletes in code that lose history

**Severity: Medium.** *Verified.* No foreign key uses `on delete cascade`. Exactly one uses another action: `order_pick.order_item_id` → `order_item` `on delete set null` (`0131_pick_survives_revise.sql:9`). The other 491 are `no action`: a parent row that is still referenced cannot be deleted. This fits the rule "nothing with history is deleted", and the database itself enforces it, which is good.

What the one SET NULL would wipe: when an order is revised the code deletes all its lines and writes them again (`apps/api/src/orders/service.ts:3433`, `delete from order_item where order_id = ...`); old lines survive only as JSON in `order_version.lines`. A pick that was put back (`active = false`) then loses which line it was for; the check `order_pick_active_has_line` (`0131_pick_survives_revise.sql:13`) only keeps the link for active picks. `sales_return_line.order_item_id` (`0050_returns.sql:27`) is `no action`, so a revise of an order with a return fails rather than losing the link (*Assumption*: the API stops a revise after a return earlier).

Hard deletes that do happen despite the rule (*Verified* in code, not counting tests and the control database):

| Where | What is deleted | History lost? |
|---|---|---|
| `apps/api/src/orders/service.ts:3433` | `order_item` rows of an order being revised | Lines kept only as JSON in `order_version`; picks lose their line (SET NULL) |
| `apps/api/src/purchases/service.ts:160,280` | `purchase_cost`, `purchase_line` of a purchase being re-saved | Yes, unless the purchase is still a draft (*Unverified*) |
| `apps/api/src/inventory/service.ts:646` | `medicine_price` rows | Partly; `price_change` keeps old and new amounts |
| `apps/api/src/targets/service.ts:167-168,220`, `apps/api/src/scores/service.ts:637` | `sales_target`, `seat_target`, `score_month` rows | Yes, earlier targets and unlocked scores are overwritten |
| `apps/api/src/db/data-steps.ts:20-29` (step `hq-phase1`) | Old organisation boxes and six people with no seat | Yes; possible only because nothing referenced them |
| `0177_delete_test_items.sql:53-80` | Test medicines with their prices, batches, stock, SKUs, offers | Intended; each one stays archived if anything real points at it |
| `0171_old_chart_uro_channel.sql:6` | The URO `channel` row if unused | Intended |
| `0079_book_ledger.sql:124` (`refresh_book_ledger`) | All of `book_ledger`, rebuilt | No: it is a derived copy |
| `0166_desk_password.sql:5` and session code | `session`, `sign_in_ticket` rows | No: short-lived by nature |

Deletes of `attendance`, `customer`, `lead`, `hr_form` and `stock_move` found in `apps/api/src` are all in test files (`*.test.ts`), not in live paths. Only the code was read; run Q15 on live to see which tables have actually had deletes. *Proposed:* treat revisions as new versions (keep old `order_item` rows with an `ended_at`, as `seat_holder` does) instead of delete-and-rewrite; make targets versioned the same way.

### DEP-05 - `sales_order` is one very wide table carrying the whole workflow

**Severity: Medium.** *Verified.* `sales_order` has 96 columns, added by 30 different migrations, with 24 foreign keys out (17 to `person`). 18 columns are "who did step X" (`approved_by`, `packed_by`, `shipped_by`, `finance_checked_by`, `papers_checked_by`, `cod_noted_by`, `gl_set_by` ...), most paired with a `..._at` time. The same history is also written row by row: a trigger adds an `order_step` row on every status change (`0023_step_times.sql:41-53`), and the API adds `order_event` rows through `apps/api/src/orders/events.ts:17`; so a step can be recorded two or three times. Text copies live beside keys: `received_by` and `cod_collected_by` are free text while every other `_by` is a person key; `payment_terms` (checked list, `0008_orders.sql`) and `payment_term` (free text, `0020_field_orders.sql:8`) both exist. Effects: every status change rewrites a wide row (more dead tuples and bigger WAL), and each new step means a new migration on the busiest table. Similar but smaller: `lead` (60 columns), `employee` (51), `customer` (44), `tender` (41). *Proposed:* keep the step stamps only in `order_step` (one row per step, with person and time), read the latest from there or from a view, and merge `payment_term` into `payment_terms` after checking the data.

### DEP-06 - The role list is written twice and has been changed four times, three of them in both places

**Severity: Medium.** *Verified.* `person.role` and `seat.module` carry the same 13-value CHECK list: `person_role_check` (`0068_regulatory.sql:7`) and `seat_module_check` (`0068_regulatory.sql:13`). The person list was replaced in `0003_purchasing.sql:4-6`, and both lists together in `0037_hr_people_and_joining.sql:4-12`, `0067_office_staff_and_work_log.sql:3-11` and `0068_regulatory.sql:5-13`; the role list also lives in the API code. The narrower `desk` list (`dispatch`, `finance`, `management`) is repeated in `session.desk`, `desk_shift.desk`, `order_assignment.desk` (`0110_desk_screens.sql:5,9,13`). Effects: adding a role needs a migration that drops and re-adds two constraints (each re-add scans the whole table under an exclusive lock), and a migration that changes one list but not the other would let a seat hold a module no person may have. The accounts design already planned (docs/ACCOUNTS-DESIGN.md, plan section 36) moves to several roles per person, which this shape cannot hold. *Proposed:* a `role` lookup table (code primary key, label, active) referenced by `person.role`, `seat.module` and the desk columns; or, at the least, one shared definition generated into both constraints.

### DEP-07 - Enumerations as repeated text CHECK lists

**Severity: Low.** *Verified.* There are no enum types; 176 CHECK constraints hold a fixed list of text values. Lists repeated across tables:

| Values | Where |
|---|---|
| 2mg, gpi | `sales_order.invoice_from`, `invoice.invoice_from`, `employee.company`, `book_doc.company`, `book_account.owner_company`, `hr_document.company`, `bir_taxpayer_profile.company`, `finance_account_map.company`, `bir_filing_log.company` |
| dispatch, finance, management | `session.desk`, `desk_shift.desk`, `order_assignment.desk` |
| advance, cod, days | `customer.payment_terms`, `sales_order.payment_terms`, `invoice.terms` |
| gifts, samples | `sample_request.kind`, `sample_stock.kind`, `sample_move.kind` |
| ex_station, hq, other, out_station, transit | `field_day.work_type`, `plan_day.work_type`, `field_allowance.work_type` |
| admin, ceo, dispatch, finance, hr, inventory, management, manager, medrep, online, regu... | `person.role`, `seat.module` |
| distributor, doctor, drugstore, government, hospital, patient | `customer.kind`, `offer.buyer_kind` |
| email, messenger | `lead.chat_channel`, `lead_message.channel` |
| in, out | `lead_message.direction`, `bank_rule.direction` |
| regular, special | `holiday.kind`, `local_holiday.kind` |
| philgeps, ps | `tender_found.source`, `tender_find_run.source` |
| approved, sent_back, waiting, withdrawn | `pay_change.status`, `pay_release_ask.status` |

The most-changed lists (document 01 section 3) are `hr_event.kind` (replaced 5 times), `payment.method` (4), `order_file.kind` (3). The `company` list (`2mg`, `gpi`) is in nine tables although each company now has its own database (PLAN 28): inside one database the value names the legal entity that issues the paper, which is not the same as the tenant, and a third entity would need nine constraint changes. *Proposed:* small lookup tables for lists that change (roles, document kinds, payment methods, HR event kinds, issuing entity) and keep CHECK lists only for values that never change (`in`/`out`, `asc`/`desc`).

### DEP-08 - Money columns: mixed integer, bigint and numeric

**Severity: Medium.** *Verified.* The rule is "money is whole centavos". `0189_bigint_money.sql` widened 34 columns from `integer` to `bigint` because `integer` stops at 2,147,483,647 centavos (PHP 21.47 million). Columns still `integer` that hold money or money-like amounts:

| Column | Made at |
|---|---|
| `medicine_price.amount` | `0002_inventory.sql:40` |
| `medicine_price.pack_amount` | `0005_pieces.sql:8` |
| `promo.amount` | `0002_inventory.sql:50` |
| `price_change.old_amount` | `0002_inventory.sql:66` |
| `price_change.new_amount` | `0002_inventory.sql:67` |
| `purchase_line.cost_before` | `0033_batch_cost_replay.sql:6` |
| `points_account.balance` | `0017_points_quotation.sql:42` |
| `points_entry.points` | `0017_points_quotation.sql:54` |
| `points_settlement.paid` | `0017_points_quotation.sql:73` |
| `points_settlement.credited` | `0017_points_quotation.sql:74` |
| `employee.salary` | `0037_hr_people_and_joining.sql:38` |
| `employee.allowance` | `0037_hr_people_and_joining.sql:39` |
| `field_expense.amount` | `0040_field_plan_and_expenses.sql:39` |
| `pay_adjustment.amount` | `0044_payroll.sql:50` |
| `payslip.gross` | `0044_payroll.sql:82` |
| `payslip.net` | `0044_payroll.sql:83` |
| `payslip.tax` | `0044_payroll.sql:84` |
| `sales_return_line.unit_price` | `0050_returns.sql:33` |
| `past_order_item.unit_price` | `0054_zoho_history.sql:53` |
| `tender_line.unit_price` | `0064_tenders.sql:63` |
| `offer.price` | `0086_offers.sql:13` |
| `medicine_canvass.amount` | `0161_pcso_canvass.sql:12` |
| `pay_change.salary_from` | `0188_pay_approvals.sql:10` |
| `pay_change.salary_to` | `0188_pay_approvals.sql:11` |
| `pay_change.allowance_from` | `0188_pay_approvals.sql:12` |
| `pay_change.allowance_to` | `0188_pay_approvals.sql:13` |

A single price or salary will not reach PHP 21 million, so most are safe today; the risk is in sums done in SQL over these columns (Postgres widens `sum(integer)` to `bigint`, so plain sums are safe; `integer * integer` products, such as `unit_price * qty`, are not and overflow at the same limit). `tender_line.unit_price` and `sales_return_line.unit_price` are multiplied by quantities. Three more columns break the centavo rule in another way: `book_doc.bank_charges` and `book_doc.withheld` are `numeric(18, 2)` but are filled with centavos (`round(... * 100)`, `0080_bank_charges.sql:17`, `0082_withheld_tax.sql:24`), so the declared two decimals are never used and a reader would take the value for pesos; `purchase_line.unit_cost` is `numeric(14, 4)` (`0003_purchasing.sql`). Foreign-currency rates (`fx_rate numeric(14, 6)`) and quantities (`book_line.qty numeric(16, 3)`) are fine as numeric. *Proposed:* one more widening migration for the integer money columns that are multiplied (at least `tender_line`, `sales_return_line`, `offer`, `medicine_price`, `promo`), and change `bank_charges`, `withheld` to `bigint` (the values are already whole centavos).

### DEP-09 - Ledger accounts are linked by their name, not by a key

**Severity: High.** *Verified.* `book_account` has an `id` and a unique index on `lower(name)` (`0077_ledger.sql:20`), but nothing references it by key except its own `parent_id`. The ledger refers to accounts by name text: `book_line.account` (`0069_books.sql`), `book_ledger.account` (`0079_book_ledger.sql:110`), `book_doc.money_account`, `from_account`, `party_account`, `tax_account` (filled by the trigger `book_doc_accounts` from the `fields` JSON, `0078_ledger_columns.sql:10`), `finance_account_map.account_name` (`0167_bir_foundation.sql:64`), `bank_rule.account_name` (`0190_finance_automations.sql:30`) and `field_expense_head.account_name` (`0190_finance_automations.sql:7`). The views `book_entry_calc` and `crm_entry` also write account names as text literals (`'Accounts Receivable'`, `'Advance Tax'`, `0082_withheld_tax.sql:53-72`). Effects: renaming an account in `book_account` silently splits its history in two; a typing difference ("Bank Fees and Charges" vs "Bank fees & charges") creates a new account in reports that no chart holds; nothing stops a line from naming an account that does not exist. In accounting this is the most important link to keep exact. *Proposed:* add `account_id bigint references book_account (id)` beside each name column, fill it by matching `lower(name)`, report the names that match nothing, then make reports read the key. Keep the text for the Zoho import trail.

### DEP-10 - 48 JSON columns, some holding data the database should check

**Severity: Medium.** *Verified.* JSON columns: `supplier.fields`, `customer.zoho_fields`, `lead.quote_lines`, `lead.canvass`, `channel_account.cursor`, `channel_account.config`, `lead_message.files`, `inbox_event.payload`, `web_order.customer`, `web_order.items`, `web_order.money`, `web_order.files`, `web_request.customer`, `web_request.file`, `setting.value`, `quotation_link.snapshot`, `visit.detailed`, `visit.call`, `visit.draft`, `hr_form.details`, `pay_rule.rule`, `payslip.slip`, `score_month.kpis`, `tender.papers`, `supplier_person.fields`, `book_doc.fields`, `book_line.qty_done`, `book_line.batches`, `book_line.fields`, `customer_person.fields`, `book_item.zoho_stock`, `book_item.batches`, `book_item.fields`, `book_price_list.fields`, `book_account.fields`, `book_activity.fields`, `order_version.lines`, `sample_request.lines`, `sample_request.issued_lines`, `tender_bidder.lines`, `plan_revision.days`, `plan_revision.visits`, `tender_found.details`, `tender_robot_row.value`, `hr_event.changes`, `pay_register_map.columns`, `pay_register_compare.result`, `hr_document.content`. Most are fair uses (raw payloads from Facebook, email and websites; snapshots such as `order_version.lines`, `quotation_link.snapshot`; Zoho's extra fields kept as-is). Three patterns are not: (1) **money inside JSON**: `web_order.money`, `lead.quote_lines`, `tender_bidder.lines`, `sample_request.lines` hold amounts no constraint checks and no index can sum; (2) **the trigger reads the ledger accounts and amounts out of `book_doc.fields`** (`0078_ledger_columns.sql:10`, `0082_withheld_tax.sql:9`), so the source of truth for postings is a JSON key spelled as in Zoho (`fields->>'Bank Charges'`, `'Withholding Tax Amount (BCY)'`); a key spelled differently gives a null without error; (3) **lists of rows**: `book_line.batches`, `book_item.batches` (batch numbers and quantities as JSON instead of links to `batch`), `visit.detailed`. *Proposed:* for (2) move the import mapping into the API (write the real columns on import and on edit) and keep `fields` as an untouched copy; for (3) child tables with foreign keys to `batch`.

### DEP-11 - Lists of person ids in arrays cannot be checked

**Severity: Medium.** *Verified.* `visit.working_with bigint[]` (`0129_field_work.sql:80`), `field_day.working_with bigint[]` (`0129_field_work.sql:19`), `plan_day.working_with bigint[]` (`0129_field_work.sql:229`) and `web_retired_product.sent_to bigint[]` (`0120_web_catalog.sql:23`) hold ids of other rows with no foreign key possible; `activity_log.session_id` (`0187_acting_and_activity_log.sql:17`) is a plain bigint with no foreign key, on purpose (sessions are deleted). A deleted or merged person leaves a dangling id that nothing reports, and "all visits where X went along" cannot use a normal index (a GIN index would be needed). *Proposed:* a join table (`visit_companion (visit_id, person_id)`) for the `working_with` lists, or at least a GIN index and a check in `src/checks/integrity.ts`.

### DEP-12 - Parallel models of the same thing

**Severity: Medium.** *Verified.* Several facts are stored in two places with no key between them, kept together only by code or views: (1) **two sets of sales money**: the CRM's `invoice`, `payment`, `refund` (`0012_finance.sql`) and the Books' `book_doc`, `book_line` (`0069_books.sql`), merged for reading only by the views `sale_invoice` and `book_entry` (document 01 section 5); `payment.credit_doc_id` → `book_doc` is the only key across. (2) **Zoho history**: `zoho_contact`, `zoho_seller`, `past_order`, `past_order_item`, `past_invoice`, `past_payment` (`0054_zoho_history.sql`, `0055_medicine_list_and_receivables.sql`) duplicate customers, sellers and invoices from before go-live, linked to `customer` by `zoho_contact.customer_id`; `book_doc.zoho_id`, `book_item.zoho_stock`, `customer.zoho_fields` carry a second copy of Zoho data. (3) **targets** in `sales_target` (per person) and `seat_target` (per seat) and `target_sheet_row` (an imported sheet). (4) **holidays** in `holiday` and `local_holiday` with the same kind list. (5) **attendance** in `attendance` and `biometric_day`. (6) **who works where**: `person.channel_id`, `person.area_id`, `person.reports_to` (the first model, `0001_people.sql`) beside `seat`, `seat_holder`, `org_unit` (the newer model, `0026_org.sql`), so a person's place can be read two ways that may disagree. *Proposed:* for (6), decide which model is the truth (the seat model, by the code since 0026) and stop writing the old columns; for (1) document which reports read which side; the others are acceptable if each has a named owner.

### DEP-13 - Copied names and phone numbers beside keys

**Severity: Low.** *Verified.* Text copies of facts that also exist by key: `book_doc.party_name` (with `customer_id`/`supplier_id`), `book_line.item_name` (with `medicine_id`), `book_activity.user_name` and `role_name`, `past_order.customer_name`, `seat_request.person_name` and `person_phone`, `sales_order.held_role`, `employee.company_phone`, and `person.first_name`, `middle_name`, `last_name` added in `0143_profile_and_two_step.sql:6-9` beside the older `person.name`. Some are deliberate snapshots (what the paper said on the day; the Zoho import), which is correct for documents. `person.name` beside the three name parts is not: one can change without the other. *Proposed:* make `person.name` a generated column from the parts, or document which is the source; leave document snapshots as they are.

### DEP-14 - File bytes still have columns in 16 tables

**Severity: Low.** *Verified.* `bytea` columns: `order_file.data`, `lead_file.data`, `email_held.source`, `person_leave.file_data`, `field_expense.receipt_data`, `book_file.data`, `customer_file.data`, `sample_move.ack_data`, `visit_file.data`, `person_photo.data`, `tender_found_file.data`, `hr_paper.file_data`, `timekeeping_import.file_data`, `leave_file.data`, `person_signature.data`, `pay_register.file_data`. The project rule sends every file through `apps/api/src/files/store.ts` (to the bucket online); `0051_file_store.sql` made the byte columns nullable and added `*_key` columns, so online the bytes should be null. *Unverified:* how many rows still hold bytes on live. *Proposed:* run `select count(*) from <table> where <col> is not null` per column and size them (Q12); if empty, keep the columns for local use only.

### DEP-15 - One table without a primary key, 13 tables with no foreign keys at all

**Severity: Low.** *Verified.* `book_ledger` (`0079_book_ledger.sql:106`) has no primary key: it is a derived copy rebuilt in full by `refresh_book_ledger()`, so this is acceptable, but logical replication and some backup tools need a key or `replica identity full`. Tables with no foreign key in or out: `counter`, `pay_rule`, `book_price_list`, `book_activity`, `book_option`, `book_tax`, `web_retired_product`, `slow_request`, `tender_find_run`, `tender_find_login`, `tender_robot_row`, `data_step`, `schema_migration`. Most are fine by nature (settings, counters, the migration and data-step records, robot logs, slow-request log). Three are not: `book_activity` keeps `user_name` as text instead of a person key; `pay_rule` and `book_tax` are rules read by name; `tender_find_login` is a log of the robot's sign-in attempts to outside sites (site, outcome, detail; no secrets, `0146_tender_papers.sql`) and could carry a key to `tender_find_run`. *Proposed:* a primary key on `book_ledger` (an identity column) if replication is ever planned.

### DEP-16 - Duplicate and overlapping indexes

**Severity: Low.** *Verified.* Only one index repeats another: `order_version_order` on `order_version (order_id, n)` (`0083_order_versions_and_relief.sql:21`) is `(order_id, n desc)`, and the unique constraint `order_version_order_id_n_key` in the same file is `(order_id, n)`. With `order_id` given, Postgres can read the unique index backwards to get `n` in descending order, so the plain index adds nothing but write cost; it can be dropped (check its use with Q13 first). No index is a strict left-prefix of another on the same table with the same condition (checked over all 502 indexes). Separately, 26 foreign keys are covered only by partial indexes (for example `payment.invoice_id` by `payment_invoice`, `person_leave.person_id` by `person_leave_days`), so they still scan on parent delete; they are listed in Appendix A part 3. *Proposed:* drop `order_version_order`; check Q13 (unused indexes) on live after a few weeks of statistics before removing anything else.

### DEP-17 - Migration runner: no checksum, no lock, renumbering by hand

**Severity: Medium.** *Verified* (`apps/api/src/db/migrate.ts`). (1) Applied files are known by name only (`migrate.ts:41-51`); an edited old file is silently not re-run, so two databases can have different shapes under the same list of names. Q6 (document 01, section 9) gives a structure fingerprint to compare databases. (2) No advisory lock (`pg_advisory_lock`) around the run; two server processes starting together race (one fails). (3) Four renumberings by hand in nine days (`RENAMED`, `migrate.ts:15-31`) show that parallel branches pick the same numbers; files made safe with `if not exists` (0167, 0179, 0187, 0190) can hide a real difference: `create table if not exists` skips silently if a table of the same name but another shape exists. (4) The control database and every company database run the same runner at start; a failing file stops the first company's server and marks other companies broken (`apps/api/src/companies/registry.ts:217-224`). (5) Data steps that put demonstration data into live company databases (`data-steps.ts:70-88`) mix test data with real data in tables that keep history forever. *Proposed:* store a checksum with each name and refuse to start on a mismatch; take `pg_advisory_lock` for the run; a CI check that refuses two files with the same number; mark demonstration rows (a `demo` flag or a separate company) so they can be removed without breaking the "nothing deleted" rule.

### DEP-18 - Place codes and SKUs are text without a reference table

**Severity: Low.** *Verified.* `customer.town_code`, `customer.barangay_code` (`0184_customer_place.sql:7,9`), `lead.town_code`, `lead.barangay_code` (`0185_lead_place.sql:5,7`), `place_grant.place_code`, `place_seat.place_code` (`0182_place_holders.sql:13,25`), `customer_move.place_code` hold 10-digit Philippine place codes (PSGC); a CHECK proves only the shape (`^[0-9]{10}$`), and there is no table to check them against. `area.cities text[]`, `local_holiday.province` and `local_holiday.town` hold place names as free text (the list lives in the code, `apps/api/src/places/`, *Assumption* from the folder name). Medicine SKUs are matched by text (`medicine.sku`, `medicine_sku`, `book_line.sku`, `past_order_item`). A wrong code is accepted silently. *Proposed:* a `place` table loaded from the official list, referenced by the code columns.

## Appendix A - Foreign keys without a supporting index

### Part 1: structural links (112) - index these first

| Child table | Column(s) | Parent | Defined at |
|---|---|---|---|
| `person` | `channel_id` | `channel` | `0001_people.sql:32` |
| `person` | `schedule_id` | `work_schedule` | `0034_work_hours_attendance.sql:24` |
| `batch` | `purchase_line_id` | `purchase_line` | `0003_purchasing.sql:88` |
| `stock_move` | `batch_id` | `batch` | `0002_inventory.sql:102` |
| `stock_move` | `warehouse_id` | `warehouse` | `0002_inventory.sql:103` |
| `stock_news` | `medicine_id` | `medicine` | `0002_inventory.sql:137` |
| `purchase` | `supplier_id` | `supplier` | `0003_purchasing.sql:33` |
| `purchase` | `warehouse_id` | `warehouse` | `0003_purchasing.sql:34` |
| `purchase_line` | `batch_id` | `batch` | `0003_purchasing.sql:62` |
| `customer` | `map_seat_id` | `seat` | `0186_follow_the_map.sql:9` |
| `sales_order` | `channel_id` | `channel` | `0008_orders.sql:11` |
| `sales_order` | `warehouse_id` | `warehouse` | `0008_orders.sql:30` |
| `sales_order` | `doctor_id` | `customer` | `0011_order_papers_targets.sql:6` |
| `sales_order` | `doctor_area_id` | `area` | `0180_doctor_hq_rule.sql:25` |
| `order_item` | `medicine_id` | `medicine` | `0008_orders.sql:49` |
| `order_item` | `offer_id` | `offer` | `0086_offers.sql:29` |
| `order_file` | `hold_event_id` | `order_event` | `0047_finance_extras.sql:9` |
| `payment` | `proof_id` | `order_file` | `0012_finance.sql:65` |
| `payment` | `credit_doc_id` | `book_doc` | `0092_customer_credit.sql:10` |
| `payment` | `credit_refund_id` | `refund` | `0092_customer_credit.sql:12` |
| `order_pick` | `batch_id` | `batch` | `0013_dispatch.sql:12` |
| `order_pick` | `warehouse_id` | `warehouse` | `0013_dispatch.sql:13` |
| `order_pick` | `order_item_id` | `order_item` | `0131_pick_survives_revise.sql:9` |
| `lead` | `site_account_id` | `channel_account` | `0016_websites.sql:19` |
| `lead` | `doctor_id` | `customer` | `0172_lead_doctor.sql:4` |
| `inbox_event` | `account_id` | `channel_account` | `0015_conversations.sql:97` |
| `web_request` | `lead_id` | `lead` | `0016_websites.sql:81` |
| `points_account` | `customer_id` | `customer` | `0017_points_quotation.sql:40` |
| `points_entry` | `order_id` | `sales_order` | `0017_points_quotation.sql:55` |
| `points_settlement` | `account_id` | `points_account` | `0017_points_quotation.sql:71` |
| `quotation_link` | `lead_id` | `lead` | `0017_points_quotation.sql:82` |
| `points_login` | `account_id` | `points_account` | `0018_website_points.sql:11` |
| `points_session` | `login_id` | `points_login` | `0018_website_points.sql:22` |
| `points_web_account` | `account_id` | `points_account` | `0018_website_points.sql:36` |
| `points_reservation` | `order_id` | `sales_order` | `0018_website_points.sql:52` |
| `medicine_request` | `medicine_id` | `medicine` | `0022_send_back_and_requests.sql:24` |
| `medicine_request_ask` | `customer_id` | `customer` | `0022_send_back_and_requests.sql:47` |
| `notification` | `order_id` | `sales_order` | `0024_dispatch_and_bell.sql:23` |
| `org_unit` | `channel_id` | `channel` | `0026_org.sql:13` |
| `seat` | `reports_to_seat_id` | `seat` | `0026_org.sql:39` |
| `message_thread` | `unit_id` | `org_unit` | `0028_messages.sql:10` |
| `seat_request` | `unit_id` | `org_unit` | `0029_requests_and_viewing.sql:7` |
| `seat_request` | `area_id` | `area` | `0029_requests_and_viewing.sql:10` |
| `seat_request` | `seat_id` | `seat` | `0029_requests_and_viewing.sql:22` |
| `seat_request` | `for_seat_id` | `seat` | `0031_region_and_area_requests.sql:10` |
| `seat_request` | `made_unit_id` | `org_unit` | `0031_region_and_area_requests.sql:12` |
| `seat_request` | `made_area_id` | `area` | `0031_region_and_area_requests.sql:14` |
| `visit` | `seat_id` | `seat` | `0039_leave_and_visits.sql:27` |
| `visit` | `from_visit` | `visit` | `0039_leave_and_visits.sql:42` |
| `field_expense` | `seat_id` | `seat` | `0040_field_plan_and_expenses.sql:35` |
| `field_expense` | `visit_id` | `visit` | `0040_field_plan_and_expenses.sql:42` |
| `field_expense` | `head` | `field_expense_head` | `0129_field_work.sql:317` |
| `field_expense` | `reimbursed_doc_id` | `book_doc` | `0190_finance_automations.sql:11` |
| `pay_run` | `journal_doc_id` | `book_doc` | `0190_finance_automations.sql:22` |
| `sales_return_line` | `order_item_id` | `order_item` | `0050_returns.sql:30` |
| `sales_return_line` | `medicine_id` | `medicine` | `0050_returns.sql:31` |
| `sales_return_line` | `batch_id` | `batch` | `0050_returns.sql:36` |
| `sales_return_line` | `warehouse_id` | `warehouse` | `0050_returns.sql:37` |
| `past_invoice` | `past_order_id` | `past_order` | `0055_medicine_list_and_receivables.sql:45` |
| `score_month` | `seat_id` | `seat` | `0057_scores.sql:10` |
| `huddle` | `seat_id` | `seat` | `0058_huddle.sql:8` |
| `doctor_list` | `customer_id` | `customer` | `0059_doctor_list.sql:7` |
| `care_group` | `seat_id` | `seat` | `0060_care_groups.sql:13` |
| `account_call` | `seat_id` | `seat` | `0103_sales_calls_performance.sql:11` |
| `clidp_listing` | `medicine_id` | `medicine` | `0063_clidp_listing.sql:7` |
| `tender` | `agency_id` | `customer` | `0064_tenders.sql:10` |
| `tender` | `seat_id` | `seat` | `0064_tenders.sql:19` |
| `tender` | `order_id` | `sales_order` | `0064_tenders.sql:39` |
| `tender_line` | `medicine_id` | `medicine` | `0064_tenders.sql:60` |
| `mt_listing` | `medicine_id` | `medicine` | `0066_mt_listing.sql:6` |
| `product_registration` | `medicine_id` | `medicine` | `0068_regulatory.sql:40` |
| `product_registration` | `pipeline_id` | `pipeline_product` | `0068_regulatory.sql:41` |
| `reg_event` | `pipeline_id` | `pipeline_product` | `0068_regulatory.sql:58` |
| `reg_event` | `registration_id` | `product_registration` | `0068_regulatory.sql:59` |
| `supplier_person` | `supplier_id` | `supplier` | `0069_books.sql:39` |
| `book_doc` | `purchase_id` | `purchase` | `0069_books.sql:77` |
| `book_doc` | `warehouse_id` | `warehouse` | `0072_book_actions.sql:4` |
| `book_doc` | `reversal_of` | `book_doc` | `0101_books_writes.sql:67` |
| `book_line` | `batch_id` | `batch` | `0072_book_actions.sql:16` |
| `book_account` | `parent_id` | `book_account` | `0077_ledger.sql:13` |
| `sample_request` | `issued_from` | `warehouse` | `0097_samples.sql:31` |
| `sample_stock` | `batch_id` | `batch` | `0097_samples.sql:42` |
| `sample_move` | `batch_id` | `batch` | `0097_samples.sql:53` |
| `sample_move` | `medicine_id` | `medicine` | `0097_samples.sql:54` |
| `sample_move` | `request_id` | `sample_request` | `0097_samples.sql:57` |
| `sample_move` | `visit_id` | `visit` | `0097_samples.sql:58` |
| `complaint` | `customer_id` | `customer` | `0100_complaints.sql:11` |
| `complaint` | `medicine_id` | `medicine` | `0100_complaints.sql:13` |
| `complaint` | `order_id` | `sales_order` | `0100_complaints.sql:15` |
| `bank_line` | `import_id` | `bank_import` | `0102_bank_statements.sql:31` |
| `target_sheet_row` | `seat_id` | `seat` | `0109_target_sheet.sql:17` |
| `web_catalog_sent` | `medicine_id` | `medicine` | `0120_web_catalog.sql:9` |
| `clidp_rate` | `medicine_id` | `medicine` | `0127_clidp_road.sql:48` |
| `hospital_formulary` | `medicine_id` | `medicine` | `0128_hospital_standing.sql:22` |
| `field_day` | `seat_id` | `seat` | `0129_field_work.sql:13` |
| `customer_field` | `firm_id` | `customer` | `0129_field_work.sql:178` |
| `field_prescribing` | `medicine_id` | `medicine` | `0129_field_work.sql:193` |
| `field_follow_up` | `customer_id` | `customer` | `0129_field_work.sql:205` |
| `field_follow_up` | `visit_id` | `visit` | `0129_field_work.sql:206` |
| `plan_deviation` | `visit_id` | `visit` | `0129_field_work.sql:253` |
| `tender_found` | `agency_id` | `customer` | `0145_tender_finder.sql:20` |
| `tender_found_line` | `medicine_id` | `medicine` | `0145_tender_finder.sql:68` |
| `biometric_day` | `superseded_by` | `timekeeping_import` | `0153_timekeeping_import.sql:62` |
| `pay_register_compare` | `map_id` | `pay_register_map` | `0155_holidays_by_town_and_register.sql:87` |
| `gl_money_mark` | `proof_id` | `order_file` | `0162_gl_money_marks.sql:16` |
| `gl_money_mark` | `payment_id` | `payment` | `0162_gl_money_marks.sql:23` |
| `book_doc_tax_meta` | `atc_code` | `bir_atc_rate` | `0167_bir_foundation.sql:100` |
| `customer_hq` | `area_id` | `area` | `0180_doctor_hq_rule.sql:16` |
| `place_grant` | `unit_id` | `org_unit` | `0182_place_holders.sql:14` |
| `place_seat` | `seat_id` | `seat` | `0182_place_holders.sql:26` |
| `customer_move` | `from_area` | `area` | `0186_follow_the_map.sql:14` |
| `customer_move` | `to_area` | `area` | `0186_follow_the_map.sql:15` |

### Part 2: links to `person` (199)

| Child table | Columns pointing at `person` without an index |
|---|---|
| `channel` | `head_id` |
| `session` | `viewed_by` |
| `promo` | `created_by` |
| `price_change` | `by_person` |
| `stock_move` | `by_person` |
| `stock_news` | `by_person` |
| `purchase` | `created_by`, `received_by` |
| `customer` | `reviewed_by`, `pinned_by`, `refill_set_by` |
| `sales_order` | `raised_by`, `approved_by`, `finance_checked_by`, `packed_by`, `shipped_by`, `delivered_by`, `sent_back_by`, `dispatch_by`, `waiting_stock_by`, `manage_by`, `address_checked_by`, `finance_by`, `papers_checked_by`, `cod_noted_by`, `gl_set_by`, `cover_lead_id` |
| `order_event` | `by_person` |
| `order_file` | `by_person` |
| `sales_target` | `set_by` |
| `invoice` | `by_person` |
| `payment` | `by_person`, `removed_by` |
| `refund` | `by_person` |
| `order_pick` | `by_person` |
| `lead` | `gl_verified_by`, `created_by` |
| `lead_file` | `by_person` |
| `lead_event` | `by_person` |
| `channel_account` | `connected_by` |
| `lead_message` | `by_person` |
| `email_held` | `decided_by` |
| `email_sender` | `by_person` |
| `setting` | `updated_by` |
| `points_entry` | `by_person` |
| `quotation_link` | `created_by` |
| `medicine_request` | `asked_by`, `answered_by` |
| `seat_holder` | `by_person`, `ended_by` |
| `message_thread` | `created_by` |
| `message` | `by_person` |
| `seat_request` | `asked_by`, `decided_by`, `person_id`, `lead_person_id` |
| `work_schedule` | `created_by`, `archived_by` |
| `holiday` | `made_by`, `archived_by` |
| `attendance` | `changed_by` |
| `employee` | `created_by`, `updated_by`, `second_approver_id` |
| `person_leave` | `made_by`, `cancelled_by`, `decided_by`, `revoked_by` |
| `visit` | `made_by`, `judged_by` |
| `visit_plan` | `decided_by` |
| `field_expense` | `decided_by`, `reimbursed_by` |
| `hr_form` | `decided_by`, `made_by`, `cancelled_by`, `head_by`, `returned_by`, `revoked_by` |
| `pay_adjustment` | `person_id`, `made_by`, `removed_by` |
| `pay_run` | `released_by` |
| `sales_return` | `requested_by`, `decided_by`, `received_by`, `credited_by` |
| `zoho_seller` | `set_by` |
| `seat_target` | `set_by` |
| `score_dispute` | `answered_by` |
| `doctor_list` | `set_by`, `ended_by` |
| `care_group` | `enrolled_by`, `telesales_id`, `closed_by` |
| `b2b_account` | `handed_over_by` |
| `clidp_listing` | `added_by` |
| `tender` | `price_approved_by`, `created_by` |
| `tender_event` | `by_person` |
| `company_paper` | `added_by` |
| `mt_listing` | `added_by` |
| `pipeline_product` | `handled_by`, `added_by` |
| `product_registration` | `handled_by`, `added_by` |
| `reg_event` | `by_person` |
| `book_doc` | `created_by`, `voided_by` |
| `book_account` | `created_by` |
| `order_version` | `by_person` |
| `customer_file` | `by_person` |
| `offer` | `created_by`, `ended_by` |
| `order_ask` | `asked_by` |
| `sample_request` | `asked_by`, `decided_by`, `issued_by` |
| `sample_move` | `by_person` |
| `complaint` | `owner_id`, `reported_by`, `closed_by` |
| `complaint_event` | `by_person` |
| `book_lock` | `locked_by` |
| `book_lock_event` | `by_person` |
| `bank_import` | `by_person` |
| `bank_line` | `done_by` |
| `bank_reconciliation` | `by_person`, `undone_by` |
| `desk_shift` | `person_id`, `started_by`, `ended_by` |
| `order_assignment` | `by_person` |
| `target_sheet_row` | `set_by` |
| `order_check` | `by_person` |
| `tender_bidder` | `by_person` |
| `clidp_account_event` | `by_person` |
| `clidp_rate` | `by_person` |
| `hospital_accreditation` | `by_person` |
| `hospital_formulary` | `by_person` |
| `field_day` | `seen_by` |
| `visit_change` | `by_person` |
| `visit_file` | `by_person` |
| `customer_field` | `off_asked_by`, `changed_by` |
| `field_prescribing` | `by_person` |
| `plan_revision` | `decided_by` |
| `plan_deviation` | `person_id`, `decided_by` |
| `field_allowance` | `set_by` |
| `account_event` | `by_person` |
| `sign_up` | `decided_by` |
| `tender_found` | `screened_by` |
| `tender_found_line` | `picked_by` |
| `tender_found_event` | `by_person` |
| `hr_event` | `by_person` |
| `hr_paper` | `added_by`, `archived_by` |
| `hr_position` | `created_by`, `archived_by` |
| `attendance_fix` | `decided_by`, `cancelled_by` |
| `timekeeping_device` | `person_id`, `set_by`, `archived_by` |
| `timekeeping_import` | `made_by` |
| `biometric_day` | `resolved_by` |
| `leave_credit` | `made_by` |
| `local_holiday` | `made_by`, `archived_by` |
| `pay_register_map` | `made_by` |
| `pay_register` | `made_by` |
| `pay_register_match` | `person_id`, `confirmed_by` |
| `pay_register_compare` | `made_by` |
| `tender_find_ask` | `by_person` |
| `hr_document` | `issued_by`, `voided_by` |
| `hr_clearance_sign` | `signed_by` |
| `medicine_canvass` | `updated_by` |
| `gl_money_mark` | `by_person`, `decided_by` |
| `bir_taxpayer_profile` | `updated_by` |
| `finance_account_map` | `updated_by` |
| `book_doc_tax_meta` | `updated_by` |
| `bir_filing_log` | `by_person` |
| `customer_hq` | `by_person` |
| `place_grant` | `by_person`, `ended_by` |
| `place_seat` | `by_person`, `ended_by` |
| `hospital_join` | `by_person`, `ended_by` |
| `customer_move` | `by_person` |
| `pay_change` | `asked_by`, `decided_by` |
| `pay_release_ask` | `asked_by`, `decided_by` |
| `bank_rule` | `created_by` |

### Part 3: covered only by a partial index (26)

| Child table | Column(s) | Parent | Partial index |
|---|---|---|---|
| `order_file` | `order_id` | `sales_order` | `order_file_order` where active |
| `payment` | `invoice_id` | `invoice` | `payment_invoice` where active |
| `payment` | `customer_id` | `customer` | `payment_customer` where active |
| `order_pick` | `order_id` | `sales_order` | `order_pick_order` where active |
| `lead` | `chat_account_id` | `channel_account` | `lead_chat` where chat_key is not null |
| `lead_file` | `lead_id` | `lead` | `lead_file_lead` where active |
| `lead_message` | `account_id` | `channel_account` | `lead_message_once` where external_id is not null |
| `seat` | `area_id` | `area` | `seat_area_once` where active and area_id is not null |
| `person_leave` | `person_id` | `person` | `person_leave_days` where status = 'approved' |
| `person_leave` | `approver_id` | `person` | `person_leave_waiting` where status = 'asked' |
| `person_leave` | `second_approver_id` | `person` | `person_leave_second` where status = 'asked' |
| `hr_form` | `person_id` | `person` | `hr_form_once` where status in ('asked', 'approved', 'returned') |
| `hr_form` | `approver_id` | `person` | `hr_form_waiting` where status = 'asked' |
| `doctor_list` | `seat_id` | `seat` | `doctor_list_open` where ended_at is null |
| `b2b_account` | `nbd_id` | `person` | `b2b_account_nbd` where handed_over_at is null and dropped_at is null |
| `customer_file` | `customer_id` | `customer` | `customer_file_customer` where active |
| `offer` | `medicine_id` | `medicine` | `offer_medicine` where ended_at is null |
| `order_ask` | `asked_to` | `person` | `order_ask_open` where answer is null and withdrawn_at is null |
| `person_photo` | `person_id` | `person` | `person_photo_one_shown` where archived_at is null |
| `tender_found_line` | `found_id` | `tender_found` | `tender_found_line_found` where replaced_at is null |
| `attendance_fix` | `person_id` | `person` | `attendance_fix_once` where status = 'asked' |
| `attendance_fix` | `approver_id` | `person` | `attendance_fix_waiting` where status = 'asked' |
| `biometric_day` | `person_id` | `person` | `biometric_day_current` where superseded_by is null |
| `person_signature` | `person_id` | `person` | `person_signature_current` where archived_at is null |
| `hospital_join` | `customer_id` | `customer` | `hospital_join_open_customer` where ended_at is null |
| `pay_change` | `person_id` | `person` | `pay_change_one_waiting` where status = 'waiting' |

## Appendix B - Foreign keys to `person` by table

| Table | Keys to `person` | Columns |
|---|---:|---|
| `sales_order` | 17 | `medrep_id`, `raised_by`, `approved_by`, `finance_checked_by`, `packed_by`, `shipped_by`, `delivered_by`, `sent_back_by`, `dispatch_by`, `waiting_stock_by`, `manage_by`, `address_checked_by`, `finance_by`, `papers_checked_by`, `cod_noted_by`, `gl_set_by`, `cover_lead_id` |
| `hr_form` | 8 | `person_id`, `approver_id`, `decided_by`, `made_by`, `cancelled_by`, `head_by`, `returned_by`, `revoked_by` |
| `person_leave` | 7 | `person_id`, `made_by`, `cancelled_by`, `approver_id`, `decided_by`, `second_approver_id`, `revoked_by` |
| `customer` | 4 | `reviewed_by`, `added_by`, `pinned_by`, `refill_set_by` |
| `lead` | 4 | `assigned_to`, `gl_verified_by`, `created_by`, `origin_person_id` |
| `seat_request` | 4 | `asked_by`, `decided_by`, `person_id`, `lead_person_id` |
| `employee` | 4 | `person_id`, `created_by`, `updated_by`, `second_approver_id` |
| `sales_return` | 4 | `requested_by`, `decided_by`, `received_by`, `credited_by` |
| `sample_request` | 4 | `person_id`, `asked_by`, `decided_by`, `issued_by` |
| `attendance_fix` | 4 | `person_id`, `approver_id`, `decided_by`, `cancelled_by` |
| `seat_holder` | 3 | `person_id`, `by_person`, `ended_by` |
| `visit` | 3 | `person_id`, `made_by`, `judged_by` |
| `field_expense` | 3 | `person_id`, `decided_by`, `reimbursed_by` |
| `pay_adjustment` | 3 | `person_id`, `made_by`, `removed_by` |
| `care_group` | 3 | `enrolled_by`, `telesales_id`, `closed_by` |
| `b2b_account` | 3 | `nbd_id`, `crr_id`, `handed_over_by` |
| `tender` | 3 | `owner_id`, `price_approved_by`, `created_by` |
| `complaint` | 3 | `owner_id`, `reported_by`, `closed_by` |
| `desk_shift` | 3 | `person_id`, `started_by`, `ended_by` |
| `hr_paper` | 3 | `person_id`, `added_by`, `archived_by` |
| `timekeeping_device` | 3 | `person_id`, `set_by`, `archived_by` |
| `hr_document` | 3 | `person_id`, `issued_by`, `voided_by` |
| `pay_change` | 3 | `person_id`, `asked_by`, `decided_by` |
| `session` | 2 | `person_id`, `viewed_by` |
| `purchase` | 2 | `created_by`, `received_by` |
| `sales_target` | 2 | `person_id`, `set_by` |
| `payment` | 2 | `by_person`, `removed_by` |
| `medicine_request` | 2 | `asked_by`, `answered_by` |
| `work_schedule` | 2 | `created_by`, `archived_by` |
| `holiday` | 2 | `made_by`, `archived_by` |
| `attendance` | 2 | `person_id`, `changed_by` |
| `visit_plan` | 2 | `person_id`, `decided_by` |
| `score_dispute` | 2 | `person_id`, `answered_by` |
| `doctor_list` | 2 | `set_by`, `ended_by` |
| `pipeline_product` | 2 | `handled_by`, `added_by` |
| `product_registration` | 2 | `handled_by`, `added_by` |
| `book_doc` | 2 | `created_by`, `voided_by` |
| `offer` | 2 | `created_by`, `ended_by` |
| `order_ask` | 2 | `asked_by`, `asked_to` |
| `sample_move` | 2 | `person_id`, `by_person` |
| `bank_reconciliation` | 2 | `by_person`, `undone_by` |
| `order_assignment` | 2 | `person_id`, `by_person` |
| `field_day` | 2 | `person_id`, `seen_by` |
| `customer_field` | 2 | `off_asked_by`, `changed_by` |
| `plan_deviation` | 2 | `person_id`, `decided_by` |
| `account_event` | 2 | `person_id`, `by_person` |
| `sign_up` | 2 | `decided_by`, `person_id` |
| `hr_event` | 2 | `person_id`, `by_person` |
| `hr_position` | 2 | `created_by`, `archived_by` |
| `biometric_day` | 2 | `person_id`, `resolved_by` |
| `leave_credit` | 2 | `person_id`, `made_by` |
| `local_holiday` | 2 | `made_by`, `archived_by` |
| `pay_register_match` | 2 | `person_id`, `confirmed_by` |
| `gl_money_mark` | 2 | `by_person`, `decided_by` |
| `place_grant` | 2 | `by_person`, `ended_by` |
| `place_seat` | 2 | `by_person`, `ended_by` |
| `hospital_join` | 2 | `by_person`, `ended_by` |
| `activity_log` | 2 | `doer_id`, `through_id` |
| `pay_release_ask` | 2 | `asked_by`, `decided_by` |
| `channel` | 1 | `head_id` |
| `person` | 1 | `reports_to` |
| `promo` | 1 | `created_by` |
| `price_change` | 1 | `by_person` |
| `stock_move` | 1 | `by_person` |
| `stock_news` | 1 | `by_person` |
| `order_event` | 1 | `by_person` |
| `order_file` | 1 | `by_person` |
| `invoice` | 1 | `by_person` |
| `refund` | 1 | `by_person` |
| `order_pick` | 1 | `by_person` |
| `lead_file` | 1 | `by_person` |
| `lead_event` | 1 | `by_person` |
| `channel_account` | 1 | `connected_by` |
| `lead_message` | 1 | `by_person` |
| `email_held` | 1 | `decided_by` |
| `email_sender` | 1 | `by_person` |
| `setting` | 1 | `updated_by` |
| `points_entry` | 1 | `by_person` |
| `quotation_link` | 1 | `created_by` |
| `medicine_request_ask` | 1 | `person_id` |
| `notification` | 1 | `person_id` |
| `seat` | 1 | `boss_id` |
| `message_thread` | 1 | `created_by` |
| `message_member` | 1 | `person_id` |
| `message` | 1 | `by_person` |
| `live_location` | 1 | `person_id` |
| `pay_run` | 1 | `released_by` |
| `payslip` | 1 | `person_id` |
| `zoho_seller` | 1 | `set_by` |
| `seat_target` | 1 | `set_by` |
| `score_month` | 1 | `person_id` |
| `huddle` | 1 | `person_id` |
| `account_call` | 1 | `by_person` |
| `clidp_listing` | 1 | `added_by` |
| `tender_event` | 1 | `by_person` |
| `company_paper` | 1 | `added_by` |
| `mt_listing` | 1 | `added_by` |
| `work_log` | 1 | `person_id` |
| `reg_event` | 1 | `by_person` |
| `book_account` | 1 | `created_by` |
| `order_version` | 1 | `by_person` |
| `customer_file` | 1 | `by_person` |
| `sample_stock` | 1 | `person_id` |
| `complaint_event` | 1 | `by_person` |
| `book_lock` | 1 | `locked_by` |
| `book_lock_event` | 1 | `by_person` |
| `bank_import` | 1 | `by_person` |
| `bank_line` | 1 | `done_by` |
| `target_sheet_row` | 1 | `set_by` |
| `order_check` | 1 | `by_person` |
| `tender_bidder` | 1 | `by_person` |
| `clidp_account` | 1 | `coach_id` |
| `clidp_account_event` | 1 | `by_person` |
| `clidp_rate` | 1 | `by_person` |
| `hospital_accreditation` | 1 | `by_person` |
| `hospital_formulary` | 1 | `by_person` |
| `visit_change` | 1 | `by_person` |
| `visit_file` | 1 | `by_person` |
| `field_prescribing` | 1 | `by_person` |
| `field_follow_up` | 1 | `person_id` |
| `plan_day` | 1 | `person_id` |
| `plan_revision` | 1 | `decided_by` |
| `field_allowance` | 1 | `set_by` |
| `person_photo` | 1 | `person_id` |
| `person_two_step` | 1 | `person_id` |
| `sign_in_ticket` | 1 | `person_id` |
| `tender_found` | 1 | `screened_by` |
| `tender_found_line` | 1 | `picked_by` |
| `tender_found_event` | 1 | `by_person` |
| `timekeeping_import` | 1 | `made_by` |
| `person_signature` | 1 | `person_id` |
| `pay_register_map` | 1 | `made_by` |
| `pay_register` | 1 | `made_by` |
| `pay_register_compare` | 1 | `made_by` |
| `tender_find_ask` | 1 | `by_person` |
| `hr_clearance_sign` | 1 | `signed_by` |
| `medicine_canvass` | 1 | `updated_by` |
| `bir_taxpayer_profile` | 1 | `updated_by` |
| `finance_account_map` | 1 | `updated_by` |
| `book_doc_tax_meta` | 1 | `updated_by` |
| `bir_filing_log` | 1 | `by_person` |
| `customer_hq` | 1 | `by_person` |
| `customer_move` | 1 | `by_person` |
| `bank_rule` | 1 | `created_by` |



---

<!-- ===== 03-AUTHENTICATION-FLOW.md ===== -->

# 03 · Authentication flow (read-only audit)

Source audited: production snapshot `origin/main` at commit `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`,
exported to `C:\tmp\audit-main`. Every reference below is `path:line` inside that snapshot. Paths
are relative to `apps/api/src/` unless they start with `apps/`, `migrations/` or `scripts/`. Only
code was read. Nothing was run, no database was opened, and the docs were not taken as evidence.

Contents

1. [Building blocks: tables, cookies, constants](#1-building-blocks)
2. [Middleware order](#2-middleware-order)
3. [End-to-end lifecycle, with sequence diagrams](#3-end-to-end-lifecycle)
4. [How a login string becomes a person (company routing and identifier precedence)](#4-how-a-login-string-becomes-a-person)
5. [Passwords, lockouts, resets, desk password, local-open](#5-passwords-lockouts-resets)
6. [Two-step sign-in (TOTP) and recovery codes](#6-two-step-sign-in)
7. [Sessions: creation, expiry, revocation, rotation, cookies](#7-sessions)
8. [Workspaces (departments)](#8-workspaces)
9. [The known collision: `fin1@2mginc.com`](#9-the-known-collision-fin12mgincom)
10. [Findings AUTH-01 to AUTH-17](#10-findings)
11. [Read-only SQL for verification](#11-read-only-sql-for-verification)
12. [Open questions](#12-open-questions)

---

## 1. Building blocks

### 1.1 Tables (per-company database unless noted)

| Table / column | Created / changed in | Role in authentication |
|---|---|---|
| `person.email` | `migrations/0001_people.sql:26`, made nullable `0027_seat_logins.sql:8` | Login by email. Unique index `person_email_once on person (lower(email))` (`0001:44`), which covers inactive people too. |
| `person.password_hash` | `0001:35` | `scrypt$<salt>$<hash>` (`auth/password.ts:18`). |
| `person.must_change_password` | `0001:36` | A one-time password. Only `/api/me` and `/api/auth/password` work until it is changed (`http.ts:81-82`). |
| `person.failed_logins`, `person.locked_until` | `0001:37-38` | Password lockout in the database (`auth/guard.ts:61-69`). |
| `person.active` | `0001:39` | Off means no sign-in, and every existing session stops at once (`auth/sessions.ts:169`). |
| `person.password_pending` | `0142_own_passwords.sql:13-15` | No password yet. The sign-in is refused before the password is checked (`app.ts:496-502`). |
| `person.last_sign_in_at` | `0038` | Written by `letIn` (`app.ts:349-351`). |
| `person.pin_hash`, `pin_set_at`, `pin_failed`, `pin_locked_until` | `0141_person_pin.sql:4-8` | **Not used anywhere in `src/`** (see AUTH-15). |
| `seat.login` | `0027_seat_logins.sql:4` | Seat login ID, stored **without** a domain (`hos1`, `fin1`). Partial unique index `seat_login_once on seat (lower(login)) where active and login is not null` (`0027:6`). |
| `seat_holder` (`kind` = `holder` or `acting`, `starts_on`, `ends_on`) | `0026_org.sql:58`, `seat_holder_one` unique (seat) where open holder (`0026:79`) | Decides who "holds the seat today". |
| `session` | `0001:52-61`, `viewed_by` (`0029:28`), `desk` (`0110:5`), `workspace` (`0140:3`), `acting_since` and `acting_seen` (`0187:5,7`) | One row per signed-in browser account. It keeps only `token_hash` (sha256), which is unique. |
| `person_two_step` | `0143_profile_and_two_step.sql:26-41` | Sealed TOTP secret, recovery-code hashes, `last_step`, `failed`, `locked_until`. |
| `sign_in_ticket` | `0143:44-53` | The step between password and code: `token_hash` primary key, `person_id`, `password_hash`, `workspace`, `expires_at`. |
| `account_event` | `0143:56-65` | Account history the person sees on Profile > Security. |
| `activity_log` | `0187:9-40` | Append-only (a trigger refuses update and delete). Holds `sign_in`, `sign_in_failed`, `sign_out`, `look_*`, `act_*`, `change`. |
| `setting` key `desk_password` | `0166_desk_password.sql`, `auth/desk-password.ts:18` | `{hash}` of the desks' shared password, as scrypt. |
| `bishnoi_control.company` (`org_id`, `code`, `login_domain` unique, `database`, `paused_at`) | `migrations-control/0001_companies.sql:5-17` | The company registry. `login_domain` decides which login domain a company owns. |

### 1.2 Cookies

| Cookie | Set at | Flags | Contents and lifetime |
|---|---|---|---|
| `sid` (`SESSION_COOKIE`) | `app.ts:387-393`, `455`, `687-693`, `725-731`, `780`; `useSession` `app.ts:325-326` | HttpOnly, SameSite=Lax, Path=/, Secure when `WEB_URL` is https (`app.ts:126`) | Random 32-byte base64url token (`auth/sessions.ts:44`). Max-Age 30 days, or `Expires` = 11 pm Manila for day roles and desk screens. 2 h while looking as someone. 24 h while acting. |
| `sid_back` (`BACK_COOKIE`) | `app.ts:718-724`, `779` | HttpOnly, Lax, Path=/ | The viewer's own token while they look as someone. Max-Age 3 h (24 h while acting). |
| `sid_more` (`MORE_COOKIE`) | `keepMore` `app.ts:315-324` | HttpOnly, Lax, **Path=/api/auth** | The other accounts on this browser: `"<orgId>~<token>"` joined by commas, at most `MAX_ACCOUNTS - 1` = 4 (`auth/sessions.ts:21`). 30 days. |
| `dev_<personId>` (device mark) | `rememberDevice` `app.ts:289-296` | HttpOnly, Lax, Path=/api/auth | `nonce.HMAC_SHA256(key = password_hash, "<id>.<nonce>")` (`auth/guard.ts:23-30`). 365 days. A new password makes every old mark invalid. |
| `org` (`ORG_COOKIE`) | `companies/router.ts:174-180`; `useOrg` `app.ts:328-330` | HttpOnly, Lax, Path=/, Secure when https | The company's 6-digit Org ID. Set after a successful `/api/auth/login`, `/login/code` or `/desk` that returns 200. 365 days. |

### 1.3 Constants

| Constant | Value | Where |
|---|---|---|
| `SESSION_DAYS` | 30 (sliding) | `auth/sessions.ts:22` |
| Look-as session | 2 h | `auth/sessions.ts:51` |
| `ACT_MAX_HOURS`, `ACT_IDLE_MINUTES` | 24 h, 15 min | `audit/activity.ts:15,13` |
| `DAY_SESSION_ROLES` | management, finance, dispatch. Ends at 11 pm Manila (`endOfWorkingDay`) and is never extended | `auth/sessions.ts:30, 249-253` |
| Password lock | 5 tries, then 15 min | `auth/guard.ts:15-17` |
| Desk-screen lock | 5 tries, then 15 min (in memory, per company and desk) | `app.ts:412, 425-436` |
| Two-step lock | every 5 wrong codes: 15·2^k min, up to 1440 min | `auth/two-step.ts:21, 86-103` |
| Sign-in ticket | 5 min, used once | `auth/two-step.ts:19, 255-289` |
| Two-step setup window | 15 min | `auth/two-step.ts:20` |
| Recovery codes | 10 codes of 16 hex characters (64 bits each) | `auth/two-step.ts:22, 64-70` |
| Body limit on `/api/auth/*` | 16 KB | `app.ts:150` |

---

## 2. Middleware order

**With several companies (`COMPANIES=on`, `server.ts:36-78`):** `companyRouter` (`companies/router.ts:98-185`) answers first.

1. `/api/control/*` goes to the control panel app (`router.ts:115`).
2. `POST /webhooks/messenger` goes to every company that owns the page (`router.ts:123-133`).
3. The catch-all (`router.ts:135-183`) picks the company in this order:
   - `/webhooks/store/<org>`, then other `/webhooks/*`.
   - **`POST /api/auth/login` and `POST /api/auth/sign-up`: the body's `email`** (step 1 in §4.1).
   - `/api/public/*` and `/api/auth/welcome*`: `?org=`.
   - Otherwise the `org` cookie, else the home company.

   It then refuses a paused company (403 `company_paused`), runs the company's app inside `asCompany(ref)` (AsyncLocalStorage, `companies/context.ts:42`), and sets the `org` cookie on a 200 from a sign-in.

**Inside each company app (`app.ts createApp`):**

1. Timing and slow-request logger (`app.ts:130-146`)
2. `secureHeaders()` (`app.ts:148`)
3. `cors({ origin: WEB_URL, credentials: true })` on `/api/*` (`app.ts:149`)
4. Body limits: 16 KB on `/api/auth/*`, 50 MB on `/api/*`, and webhook limits (`app.ts:150-157`)
5. `keepAreaNames` (`app.ts:217-220`). After the handler, `shareOutAll` runs on a successful POST (`app.ts:221-226`).
6. **Per route:** `signedIn` = `signedInWith` (`http.ts:56-108`) plus the desk-screen limits and the `?unit=` choice (`app.ts:188-207`). In order, `signedInWith`:
   1. reads the `sid` cookie and runs `whoIs` (one SQL query, `auth/sessions.ts:115-246`). Missing or invalid gives 401 `signed_out`.
   2. refuses a write while looking as someone (403 `viewing`), unless the path is leaving or `/api/auth/act*`, or acting is on (`http.ts:66-76`).
   3. keeps acting alive (`http.ts:78-79`).
   4. allows only `/api/me` and `/api/auth/password` while `must_change_password` is set (`http.ts:81-82`).
   5. sets `me` and `token`, then marks attendance in the background (`http.ts:83-88`).
   6. runs the handler, which checks the role itself with `allow()` (`http.ts:128-132`).
   7. writes an `activity_log` `change` line for every non-GET (`http.ts:92-106`).
7. **Unauthenticated routes:** `/api/auth/login`, `/login/code`, `/logout`, `/leave-company`, `/desk` (GET and POST), `/sign-up`, `/welcome`, `/welcome/password`, `/api/company`, `/api/portal/departments/:key`, `/api/health`, and on a developer computer `/api/local/people`.

---

## 3. End-to-end lifecycle

### 3.1 What the web form sends

`apps/web/src/account/login.tsx`. The sign-in form is the same on every department tile. The field is
labelled "Login ID" but is named `email`.

- `POST /api/auth/login` with JSON `{ email, password, workspace?: <tile key>, add?: true }`
  (`login.tsx:226-228`). `add=1` in the URL means "Add another account" (`login.tsx:41`).
- The answer is either `{ me }` (signed in) or `{ twoStep: true, ticket }`. In the second case the password is
  cleared from the screen and the code form appears (`login.tsx:229-234`).
- `POST /api/auth/login/code` with `{ ticket, code, add? }` (`login.tsx:412`).
- Desk screen: `POST /api/auth/desk` with `{ desk, password }` (`account/desk-sign-in.tsx:60`).
- Every call uses `fetch(path, { credentials: "include", content-type: application/json })`
  (`apps/web/src/api.ts:49-59`). These are same-origin relative paths. Cookies are HttpOnly, so the
  web code never sees a token.
- Account switcher: `GET /api/auth/accounts`, `POST /api/auth/switch {key}`,
  `POST /api/auth/accounts/remove {key}` (`apps/web/src/shell.tsx:1084-1108`).

### 3.2 Password sign-in, including company resolution

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (login.tsx)
    participant R as companyRouter (router.ts)
    participant C as bishnoi_control and every company DB
    participant A as Company app (app.ts)
    participant D as Company DB
    B->>R: POST /api/auth/login {email, password, workspace, add}
    R->>R: typedEmail() clones the body, then trim and lowercase (router.ts:39-47,145)
    alt login has a domain
        R->>C: byLoginEmail - select 1 from person where lower(email)=typed and active, the domain owner first (registry.ts:291-299)
        C-->>R: first company whose PERSON.EMAIL matches (seat logins are not looked at)
        R->>R: else byDomain(domain) - company.login_domain (registry.ts:287)
    else bare login such as hos1
        R->>R: org cookie company, else the home company (router.ts:163-166)
    end
    R->>R: paused gives 403 company_paused (router.ts:168)
    R->>A: forward inside asCompany(ref)
    A->>A: zod trims email, lengths 1-200 (app.ts:465-476)
    A->>D: personOfSeatLogin - seat join seat_holder (holder, in force) join person (active) (org/service.ts:137-151)
    alt seat found
        A->>D: select * from person where id = seatHolder
    else no seat
        A->>D: select * from person where lower(email) = lower(typed) limit 1 (app.ts:482-490)
    end
    alt missing or inactive
        A->>D: activity_log sign_in_failed (doer null)
        A-->>B: 401 wrong_login
    else password_pending
        A-->>B: 403 password_pending (before any password check)
    end
    A->>D: passwordGuard counts the try first (guard.ts:46-80)
    alt wrong password
        A->>D: activity_log sign_in_failed (doer = found.id)
        A-->>B: 401 wrong_login (or 429 locked)
    end
    A->>A: workspaceAllows(workspace, role), else 403 wrong_department (app.ts:510-522)
    alt two-step on
        A->>D: insert sign_in_ticket (5 min) (two-step.ts:255-268)
        A-->>R: 200 {twoStep, ticket}
    else
        A->>D: letIn - update person set last_sign_in_at where id, hash, active, not pending (app.ts:347-363)
        A->>D: openFor - end the earlier sessions on this browser or keep them (add), then insert session (app.ts:366-401)
        A-->>R: 200 {me} plus Set-Cookie sid, sid_more, dev_id, and sid_back deleted
    end
    R-->>B: and Set-Cookie org=<orgId> when it changed (router.ts:174-180)
```

### 3.3 Sign-in with the two-step code

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as companyRouter
    participant A as Company app
    participant D as Company DB
    Note over B,R: step 1 returned {twoStep, ticket} and the router has already set the org cookie
    B->>R: POST /api/auth/login/code {ticket, code, add}
    R->>A: routed by the org cookie (login/code is not in BY_EMAIL)
    A->>D: readTicket - ticket join person where hash matches, not expired, active, not pending, same password_hash (two-step.ts:273-283)
    A->>D: useCode - countTry first, update person_two_step failed+1 and maybe locked_until (two-step.ts:86-103)
    alt six digits
        A->>A: stepOfCode with a window of plus or minus 1 step (totp.ts:57-65)
        A->>D: update person_two_step set last_step where last_step is below the step (replay guard)
    else 16 hex recovery code
        A->>D: update person_two_step set recovery = array_remove(...) where the hash is in recovery
        A->>D: account_event recovery_used plus a notification
    end
    A->>D: spendTicket - delete from sign_in_ticket returning (two-step.ts:286-289)
    A->>D: re-read person, refuse if password_hash changed or the role no longer fits the workspace (app.ts:546-550)
    A->>D: letIn and openFor, as for a password sign-in
    A-->>B: 200 {me} plus cookies
```

A wrong code leaves the ticket in place, so the same ticket can be tried again until the lock or
its 5 minutes run out. Five wrong codes notify the person (`two-step.ts:154-164`).

### 3.4 Session check on every request

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as companyRouter
    participant M as signedInWith (http.ts)
    participant D as Company DB
    B->>R: any /api request with the sid and org cookies
    R->>M: the org cookie company (home when it is missing)
    M->>D: whoIs - session join person, left join channel, area, boss, viewer (sessions.ts:118-178)
    Note right of D: where token_hash = sha256(token) and expires_at > now() and person.active and (desk not null or coalesce(viewer.password_pending, person.password_pending) = false) and coalesce(viewer.active, true) and (desk null or person.role = desk)
    alt no row
        M-->>B: 401 signed_out
    end
    M->>D: when 1 day of sliding has passed, update session set expires_at = now()+30d (not for look-as or day roles), or last_seen_at at most once a minute
    M->>M: look-as and not acting and a write gives 403 viewing
    M->>M: must_change_password and another path gives 403 password_change
    M->>M: desk screen and a private path gives 403 desk_screen (app.ts:197-199)
    M->>M: the handler checks the role with allow()
    M->>D: activity_log change for each non-GET
```

### 3.5 Look-as (CEO, Admin, team leads, heads; read only) and acting (Admin only, with the Admin's own password again)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app
    participant D as Company DB
    B->>A: POST /api/auth/view/:id
    A->>A: allow ceo, admin, team_lead, manager. A team lead or head may look only inside their team (app.ts:700-716)
    A->>D: startSession(target, viewedBy = me) with 2 h expiry
    A-->>B: Set-Cookie sid_back = own token (3 h) and sid = look token (2 h)
    A->>D: activity_log look_start
    Note over B,A: every write is now refused with 403 viewing (http.ts:69-76)
    B->>A: POST /api/auth/act {password, code?} (Admin only, app.ts:749-783)
    A->>D: passwordGuard on the VIEWER (Admin) row, then useCode when the Admin has two-step on
    A->>D: update session set acting_since = now(), acting_seen = now(), expires_at = now()+24h
    A-->>B: sid and sid_back Max-Age 24 h
    loop each press, or a write
        B->>A: POST /api/auth/act/alive, or any write
        A->>D: update session set acting_seen = now()
    end
    Note over A: actingOf() ends acting after 15 min idle or 24 h, and acting needs viewer.role = admin live (sessions.ts:101-112)
    B->>A: POST /api/auth/view/back
    A->>D: activity_log look_end or act_end, then endSession(look token)
    A->>D: sessionOf(sid_back) must belong to the viewer
    A-->>B: sid = the back token, sid_back deleted
```

### 3.6 Sign-out and leaving the company

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app
    participant D as Company DB
    participant O as Other company DBs
    B->>A: POST /api/auth/logout (no signedIn guard)
    A->>D: whoIs(sid), then activity_log sign_out
    A->>D: delete from session where token_hash = sha256(sid)
    loop each entry in sid_more
        A->>D: endSession when it belongs to this company
        A->>O: otherCompanies().end(org, token) for another company
    end
    A-->>B: delete the sid and sid_more cookies
    Note over A,D: sid_back is NOT ended or cleared (AUTH-07)
    B->>A: POST /api/auth/leave-company
    A->>D: the same, without the activity line, and the org cookie is deleted too
```

### 3.7 Account switcher (several sessions in one browser)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app (signedIn)
    participant D as This company DB
    participant O as Other company DB
    B->>A: POST /api/auth/login {..., add: true}
    Note over A: refused while sid_back exists. A workspace the role cannot open quietly becomes the role's own (app.ts:478,515)
    A->>A: openFor - currentKept() plus moreOf(). Keep each one that is still valid, not a look session, a different person, with room (max 5)
    A-->>B: new sid, sid_more = earlier accounts as orgId~token
    B->>A: GET /api/auth/accounts
    A->>D: whoIs for each kept token of this company
    A->>O: whoIs for each kept token of another company
    B->>A: POST /api/auth/switch {key: "orgId:personId"}
    A-->>B: sid = the chosen token, sid_more = the rest plus the current one, org = the chosen org
    B->>A: POST /api/auth/accounts/remove {key}
    A->>D: endSession (or O.end), then use the next kept account or sign out
```

---

## 4. How a login string becomes a person

### 4.1 Company routing precedence (only with `COMPANIES=on`)

For `POST /api/auth/login` (`companies/router.ts:144-154`):

1. `typed = body.email.trim().toLowerCase()`. The body is read from a clone, and only when
   `content-length` is 16 KB or less (`router.ts:39-47`).
2. **With an `@`:**
   1. `list.byLoginEmail(typed)` (`registry.ts:291-299`) goes through every running company. The company whose
      `login_domain` equals the typed domain is asked first, the rest in map order. In each it runs
      ```sql
      select 1 as one from person where lower(email) = $typed and active limit 1
      ```
      The first company with a match wins, **including a paused one**. **`seat.login` is never checked here.**
   2. Otherwise `list.byDomain(domain)`: the company whose `login_domain` equals the domain.
   3. Otherwise a broken company's domain gives 503 `company_unreachable`.
3. **No `@`** (for example `hos1`), or nothing found: the **`org` cookie's** company, else the home
   company (`router.ts:163-166`). Host name and subdomain play no part.
4. A paused company gives 403 `company_paused`, which reveals that the email belongs to that company.
5. On a 200 from a sign-in, `org=<orgId>` is set (`router.ts:174-180`). `/api/auth/login/code` and
   `/api/auth/desk` are routed by that cookie alone.

The `org` cookie only chooses which database is asked. A token is valid only in its own database
(`router.ts:16-17`).

`POST /api/auth/sign-up` is routed by the email's domain alone: `byLoginEmail` is skipped for sign-up (`router.ts:150`).

With one company (`COMPANIES` off) there is no routing. `loginDomain()` comes from
`process.env.LOGIN_DOMAIN ?? "2mginc.com"`, lowercased (`companies/context.ts:45-46`).

### 4.2 Inside the company app: identifier precedence (`app.ts:480-490`)

```ts
const seatHolder = await personOfSeatLogin(db, input.email);
const [found] = await db.select().from(person).where(
  seatHolder ? eq(person.id, seatHolder)
             : eq(sql`lower(${person.email})`, input.email.toLowerCase()),
).limit(1);
```

**1. Seat login first** (`org/service.ts:129-151`):

```ts
export function seatLoginOf(typed) {           // org/service.ts:129
  const id = typed.trim().toLowerCase();
  if (!id.includes("@")) return id || null;     // "hos1"  -> "hos1"
  const domain = loginDomain();                 // THIS company's login_domain
  return id.endsWith(`@${domain}`) ? id.slice(0, -(domain.length + 1)) : null;
}
```

```sql
-- personOfSeatLogin, org/service.ts:146-148  ($login = seatLoginOf(typed), $today = Manila date)
select p.id::int as id
from seat s
join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
     and (h.starts_on <= $today::date and (h.ends_on is null or h.ends_on >= $today::date))
join person p on p.id = h.person_id and p.active
where s.active and lower(s.login) = $login
order by h.starts_on, h.id
limit 1
```

**2. Email second**, and only when step 1 returned nothing:

```sql
select * from person where lower(email) = lower($typed) limit 1   -- app.ts:482-490
```

There is **no** `active` filter here. An inactive match is refused afterwards (`app.ts:491`).

**3. Only one candidate is ever checked.** After a person is chosen, the code never tries the other
identifier, even if the password is wrong.

### 4.3 Each kind of login

| Typed | Router (several companies) | App resolution |
|---|---|---|
| `hos1` (bare seat ID) | `org` cookie, else home | Seat `hos1` in that company. Otherwise an email lookup for `"hos1"`, which never matches because emails must contain `@`. |
| `hos1@2mginc.com` (seat ID on the company's domain) | `byLoginEmail` (person emails only), else `byDomain` gives 2MG | The seat in force, else a person whose email is exactly that. |
| `name@2mginc.com` (personal email on the home domain) | the same | No seat matches, so the email lookup runs. |
| `name@getmeds.ph` held by a 2MG person (cross-domain employee email) | `byLoginEmail` asks GetMeds first (domain owner). With no active person there, 2MG is asked, and 2MG is chosen. | Inside 2MG, `seatLoginOf` returns null because the domain is not 2MG's, so the email lookup runs. |
| `name@gmail.com` | `byLoginEmail`, else `byDomain` gives nothing, so the cookie company or home | email |
| A seat ID with another company's domain, e.g. `fin1@getmeds.ph` | `byDomain` gives GetMeds | GetMeds seat `fin1` |

**Normalisation:** zod `.trim()` (`app.ts:468`), then `toLowerCase()` on both sides. Lookups use `lower(email)`
and `lower(s.login)`. There is no Unicode normalisation of the login (the password gets NFKC,
`password.ts:9`). Inner whitespace and look-alike characters are compared as typed.

---

## 5. Passwords, lockouts, resets

### 5.1 Hashing (`auth/password.ts`)

- `scrypt(password.normalize("NFKC"), salt16, keylen 64)` uses Node's default cost: **N=16384, r=8, p=1,
  maxmem 32 MB**. The stored form is `scrypt$<salt b64url>$<key b64url>` (`password.ts:7-19`). The cost
  parameters are not stored, so they cannot be raised one hash at a time later (AUTH-16).
- The check uses `timingSafeEqual` after a length check (`password.ts:21-27`).
- Rules: 8 to 200 characters, nothing else. Old common passwords are allowed again on purpose (`password.ts:30-35`).
- Generated one-time passwords are 12 characters from a 43-character alphabet without look-alikes (`org/service.ts:154-161`, about 65 bits).

### 5.2 Failed-login counting and lockout (`auth/guard.ts:46-80`)

- **Known device** (a valid `dev_<id>` mark signed with the current `password_hash`): the tries are kept in an
  **in-process `Map`**. 5 tries lock it for 15 min. A right password deletes the entry. Nothing is written to the database.
- **Any other browser:** the try is counted in the database **before** the password is checked:
  ```sql
  update person set
    failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
    locked_until  = case when failed_logins + 1 >= 5 then now() + make_interval(mins => 15) end
  where id = $id and (locked_until is null or locked_until <= now())
  returning id
  ```
  No row back means locked, and the answer is 429 `locked` with the minutes left.
- A right password runs `update person set failed_logins = 0, locked_until = null` (`guard.ts:77`).
- The same guard checks the current password for `/api/auth/password`, `/api/auth/act` and the
  two-step routes (`account/routes.ts:33-39`).
- There is no IP or global throttle. An unknown login is never counted (`app.ts:491-494`).
- The lock does not grow: it resets to 0 when it locks (AUTH-11).

### 5.3 Resets

| Path | Who | Effect |
|---|---|---|
| `POST /api/org/people/:id/password` and `resetPassword` (`org/service.ts:1217-1243`) | `ACCOUNT_ROLES = ["admin"]` (`org/service.ts:65`) | A generated password. `password_hash`, `must_change_password=true`, `password_pending=false`, `failed_logins=0`, `locked_until=null`, `where id and active`. `delete from session where person_id = $id or viewed_by = $id`. Two-step stays on. Returns `login: seat.login@domain ?? person.email`. |
| `setLogin` (`hr/people.ts:565-614`), also `POST /api/admin/accounts/:id/email` | admin | A new email, checked by `checkLoginEmail`, and/or a password typed by the Admin. Same reset, and sessions end. |
| `POST /api/auth/password` (`app.ts:814-842`) | self | Current password through the guard. New password differs from the old. Optimistic `where password_hash = old`. `endOtherSessions`. New device mark. Clears `must_change_password`. |
| Welcome link `setFirstPassword` (`account/sign-up.ts:334+`) | the new person | Only while `password_pending`, and only when `lower(p.email) = sign_up.email` (`sign-up.ts:305-316`). |
| `scripts/give-passwords.ts` | operator | Out-of-band one-time passwords. |
| `makeAccount` (`account/admin-accounts.ts:57-84`) | admin | A new empty account with `must_change_password=true`. Email checked by `checkLoginEmail`. |

There is no self-service "forgot password". The screen says "ask your administrator" (`login.tsx:377`).

### 5.4 Desk shared password (`auth/desk-password.ts`, `app.ts:412-459`)

- The hash is kept in `setting.desk_password.value->>'hash'`. Only the Admin sets it, and saving it deletes every desk session (`desk-password.ts:32-44`).
- `POST /api/auth/desk {desk, password}` with an in-memory counter keyed `orgId:desk:<desk>`. 5 wrong tries close
  **that desk's screen for everyone** for 15 min. A right password opens a session **as a real person**,
  chosen like this:
  ```sql
  select p.id from person p
  left join seat_holder h on h.person_id = p.id and h.kind='holder' and <in force today>
  left join seat s on s.id = h.seat_id and s.active and s.module = $desk
  where p.active and p.role = $desk
  order by (s.id is not null) desc, s.lead desc nulls last, s.sort nulls last, s.id nulls last, p.id limit 1
  ```
  The session has `desk=$desk` and lasts until 11 pm Manila. `whoIs` shows it as "<Desk> desk"
  (`sessions.ts:194-216`), `DESK_SCREEN_REFUSES` blocks private paths (`app.ts:121-122`), and `deskStandIn` signs work in the name of the person it was handed to.

### 5.5 Local-open (developer computers only)

`auth/local-open.ts`. It is turned on only when there is no `DATABASE_URL`, `NODE_ENV` is not production, `LOCAL_OPEN` is not off, and
`WEB_URL` is http://localhost (`local-open.ts:16-20`). Each call also checks the `Host` header (`:13,22-24`). It
**only lists** people with their email and seat login, so the sign-in form can be filled in. It opens no session.
The earlier no-password opening was removed on 1 Dec.

### 5.6 PIN

`migrations/0141_person_pin.sql` adds four PIN columns. No code in `apps/api/src` reads or writes them. **There is no PIN
sign-in** (AUTH-15).

### 5.7 Activation and deactivation

`person.active = false` blocks a new sign-in (`app.ts:491`, `letIn` `app.ts:356`, `readTicket`) and
**ends every existing session at once**, because `whoIs` requires `person.active` (`sessions.ts:169`) and
`coalesce(viewer.active, true)`. Session rows stay until they expire or are deleted.
`password_pending = true` gives the same effect for non-desk sessions (`sessions.ts:172`).

---

## 6. Two-step sign-in

- **TOTP:** RFC 6238 with SHA-1, 6 digits, 30 s steps and a window of plus or minus 1 step (`auth/totp.ts:6-7,57-65`). The key is 160 bits (`totp.ts:44`).
- **Secret storage:** `seal("<personId>:<key>")` with AES-256-GCM under `SECRETS_KEY` (`two-step.ts:27`, comment `0143:28`).
  `openFor` refuses a secret sealed for another person (`two-step.ts:30-44`). `canSeal` refuses setup when `SECRETS_KEY` is
  missing in production or when `DATABASE_URL` is set (`two-step.ts:47-54`).
- **Replay:** `update person_two_step set last_step = $step where last_step is null or last_step < $step` (`two-step.ts:121-124`).
- **Recovery codes:** 10 codes of 8 random bytes, shown as hex, stored as `sha256("<personId>:<CODE>")` in `recovery text[]`.
  A code is used once through `array_remove` (`two-step.ts:132-150`). Using one notifies the person. They are renewed with password and code (`account/routes.ts:136-145`).
- **Attempt limit:** `failed` and `locked_until` are kept apart from the password counter. 5 wrong codes lock for 15 min,
  the next 5 for 30, and so on up to 24 h. A right code resets it (`two-step.ts:86-106`). The counter is also used during setup confirmation.
- **Ticket:** `sign_in_ticket` holds a sha256 token, the `password_hash` at the time, the workspace, and expires in 5 min. Expired tickets are deleted each time a ticket is made.
  A ticket is valid only while the person is active, not pending, and has the same password hash (`two-step.ts:273-283`). It is deleted once used (`:286-289`).
- **Turning it off:** by the person (password and code), or by the Admin's reset with the Admin's own password and code
  (`account/routes.ts:126-161`). The Admin's reset also deletes all of the person's sessions and tickets (`two-step.ts:226-251`).
- A new password **does not** turn two-step off (`two-step.ts` header, `resetPassword` comment).

---

## 7. Sessions

- **Created** by `startSession` (`auth/sessions.ts:34-55`): a 32-byte random token, of which only `sha256(token)` is stored, plus
  `person_id`, `desk`, `workspace`, `viewed_by` and `expires_at`.
- **Expiry:** 30 days, sliding. `whoIs` moves `expires_at` to now()+30 d when less than 29 days are left (`sessions.ts:184-190`),
  so a session used daily **never reaches a hard end** (AUTH-09). Management, Finance and Dispatch end at 11 pm Manila
  (`app.ts:385`, `sessions.ts:249-253`). Look-as lasts 2 h. Acting sets `expires_at` to now()+24 h (`app.ts:774-776`).
- **Revocation:** sign-out deletes the row (`sessions.ts:67-69`). Changing the password or turning on two-step
  deletes the person's other sessions, including look sessions where they are the viewer (`sessions.ts:72-80`). The Admin's
  "sign out everywhere" (`admin-accounts.ts:87-96`), a password reset, and the Admin's two-step reset delete them too.
  Deactivation and `password_pending` stop them at once through `whoIs`.
- **Rotation:** every sign-in makes a new token, and a plain sign-in deletes this browser's earlier sessions
  (`app.ts:370-384`). Tokens are not rotated during use. Role and active state are read live on every request, so a
  role change takes effect at once. `session.workspace` is not checked again when the role changes.
- **Look-as guard:** writes are refused unless acting. `privateShut` hides private records from everyone looking except the Admin
  (`http.ts:120-125`).

---

## 8. Workspaces

`auth/workspaces.ts:28-55`: sales=[medrep], leads=[team_lead], heads=[manager], management, finance,
dispatch, inventory, online, hr, regulatory, office=[staff], ceo, admin=[admin],
books=[finance, ceo, admin]. `ownWorkspace(role)` is the first entry that lists the role.

At sign-in (`app.ts:510-522`), after the password is right:

- with `add`, a workspace the role may not open is quietly replaced by the role's own;
- otherwise it is refused with 403 `wrong_department`:
  **"This login has no access to {label}. Sign in on the {own label} page."** (field `email`).
- The session keeps `workspace ?? ownWorkspace(role).key` (`app.ts:386`).
- The two-step step checks it again against the current role (`app.ts:549`).

---

## 9. The known collision: `fin1@2mginc.com`

Facts given: `seat.login = 'fin1'` is held by person **5**, and person **116**'s `person.email` is
`fin1@2mginc.com`. The two are in the same company database, which needs checking with Q2 in §11.

### 9.1 Resolution order for the exact string `fin1@2mginc.com`

```mermaid
flowchart TD
    T["typed: fin1@2mginc.com (trim, lowercase)"] --> R{"COMPANIES=on?"}
    R -- no --> APP
    R -- yes --> BLE["byLoginEmail: an ACTIVE person with that email?<br/>2mginc.com's company first, then the others"]
    BLE -- "2MG has person 116 active" --> C2MG["company = 2MG"]
    BLE -- "116 inactive or not in 2MG, another company has it" --> COTHER["company = that other company"]
    BLE -- none --> BD["byDomain(2mginc.com) = 2MG"] --> C2MG
    C2MG --> APP["app: seatLoginOf gives 'fin1' (loginDomain = 2mginc.com)"]
    COTHER --> APPO["app: seatLoginOf gives null (domain is not that company's)"] --> EMO["email lookup in that company"]
    APP --> SEAT{"active seat 'fin1' with a holder in force today,<br/>kind='holder', and the person active?"}
    SEAT -- yes --> P5["person 5 chosen, the ONLY candidate"]
    SEAT -- no --> EM["select * from person where lower(email) = 'fin1@2mginc.com'"] --> P116["person 116 (refused if inactive)"]
    P5 --> PW{"password right for person 5?"}
    PW -- no --> FAIL["401 wrong_login. Counted on PERSON 5, logged as doer 5. No fallback to 116"]
    PW -- yes --> IN5["signed in as person 5"]
```

### 9.2 Verdict

- **The string signs in person 5.** The seat lookup runs first (`app.ts:481`, `org/service.ts:137-151`). If
  it finds an active seat holder, that person is the only candidate (`app.ts:486-487`). A wrong password ends
  with 401. **There is no fallback to the email match** (`app.ts:503-506`).
- **Person 116 is reached only when the seat lookup returns nothing:**
  1. seat `fin1` is inactive, renamed, or has no login;
  2. no `seat_holder` row with `kind='holder'` is in force today: the seat is vacant, the holder
     ended (`ends_on < today`), or the holder starts in the future (moves can be planned up to 92 days ahead, `org/service.ts:703`);
  3. the seat is covered only by `kind='acting'`, because an acting cover never matches a seat login;
  4. person 5 is inactive, because the join requires `p.active` and the lookup then falls through to the email;
  5. the request is answered by a company whose `login_domain` is not `2mginc.com`. This happens when 2MG has
     no active person with that email but another company does (`registry.ts:291-299`), or when
     a single-company server sets `LOGIN_DOMAIN` to another domain.

  Upper or lower case changes nothing, because both sides are lowercased. Leading and trailing spaces are trimmed.
- **Can person 116 ever sign in with that string?** Only in cases 1 to 5 above. While person 5 holds seat `fin1`,
  **never**. Person 116 would need another identifier: the login of a seat *they* hold, if any (Q3), or a
  different email. Typing person 5's password would sign in as person 5, not as 116.

### 9.3 Side effects and other paths

| Path | What happens with the collision |
|---|---|
| Wrong-password counting | Person 116's tries are counted on **person 5** (`guard.ts:61-69`, database counter, because 116's browser has no `dev_5` mark). Five tries lock person 5 for 15 min on any browser person 5 has not signed in on before. Person 5's own known browser is not affected. |
| Audit trail | `activity_log` writes `sign_in_failed`, doer **5**, "Wrong password (login "fin1@2mginc.com")" (`app.ts:404-405, 504`). It points at the wrong person. |
| Admin "Give a new password" to 116 | Person 116's sessions end and they get a one-time password. The dialog returns `login = seat.login@domain ?? person.email` (`org/service.ts:1238`). If 116 holds no seat, it shows `fin1@2mginc.com`, a login that **reaches person 5**. 116 then fails, which adds to person 5's counter. |
| HR and profile showing the "login ID" | `loginIdOf` = `email ?? seat login` (`hr/people.ts:102-103`), and profile `loginId` = `seat ? seat@domain : email` (`account/profile.ts:123`). Both can show `fin1@2mginc.com` as 116's login. The two use opposite precedence (email first in HR, seat first in profile). |
| Two-step for 116 | It cannot be reached at sign-in, because the ticket is made only after a right password for the chosen person. The authenticator label for 116 would read `fin1@2mginc.com` (`account/routes.ts:110`). If person 5 has two-step on, 116's tries never get that far. |
| Sign-up or welcome link | `acceptSignUp` refuses an email shaped like another seat's login (`sign-up.ts:244-251`), so a new collision cannot come from sign-up. An accepted sign-up whose welcome page shows the email (when there is no seat) would point at the seat holder. |
| Account switcher (add) | It resolves the same way, so person 116 cannot be added either. |
| Company routing | `byLoginEmail` routes by **116's email** (`registry.ts:291-299`), not by the seat. Within 2MG this agrees by luck. If 116 were in another company's database, the string would route there and **person 5 could not sign in** with the full string (only with bare `fin1`, and only on a browser whose `org` cookie is 2MG or unset). |
| Admin changing 116's email | `checkLoginEmail` now refuses `fin1@2mginc.com` because seat `fin1` is not 116's seat (`hr/people.ts:454-466`). The existing collision is not caught when the record is merely shown or kept. |

### 9.4 How the collision could be created (code paths without the cross-check)

1. **`scripts/align-companies.ts:276-307`** writes `person.email` from HR's sheet (the Zoho or company email).
   It checks only against other people's emails (`used` map, `:257-271`) and **never against seat logins**. A
   shared mailbox such as a finance address in HR's sheet would produce exactly this. The 27 Nov live alignment
   ran this script, so it is the most likely origin, but this is not confirmed (Q6).
2. **`fillSeatLogins`** (`org/service.ts:331-358`) gives the next free login using only other seats' logins
   (`taken`). It never checks `person.email`. A seat that gets `fin1` *after* someone's email already is
   `fin1@2mginc.com` creates the collision.
3. **`addPerson`** (`org/service.ts:724-759`) checks the email against other people only. The seat check exists only
   in the sign-up wrapper (`sign-up.ts:244-251`).
4. **`checkLoginEmail`**'s own-seat exception (`hr/people.ts:460`): a person may have an email equal to their **own**
   seat's login. When they move seat, or someone else takes the seat, it becomes a collision and nothing checks again.
5. **`seat_login_once`** is partial (`where active`, `0027:6`). An inactive seat's login can be reissued or
   reactivated without any check.
6. The control panel's company login change (`registry.ts:366-378`) checks person emails only.
7. No data check: `checks/integrity.ts` has nothing on logins or emails.

### 9.5 Code-level options (no data change)

- **A. Fail closed on ambiguity (smallest change).** In `/api/auth/login`, run both lookups. When both give
  different people, refuse with a clear message (or 409 `ambiguous_login`) **before counting a password try**. Write an
  `activity_log` line that names neither person, and raise an Admin alert. Nobody is signed in as the wrong person, and person 5's
  counter stays clean. The cost is that person 5 cannot use the full string until the data is fixed (bare `fin1` still works).
- **B. Try the password against both candidates.** Not recommended. It doubles the guessing surface, leaves the lock attribution unclear, and gives
  a timing oracle.
- **C. One identifier namespace.** A single `login_identifier(lower(id) unique, person_id | seat_id)` table, or a
  trigger on `person` (email) and `seat` (login) that refuses `lower(email) = lower(login)||'@'||<company domain>` for active
  rows. `fillSeatLogins` should skip a candidate that equals an existing email. One shared `loginTaken(tx, id)` should be used by
  `fillSeatLogins`, `addPerson`, `setLogin`, `makeAccount`, `registry.update`, `align-companies` and sign-up. (`docs/ACCOUNTS-DESIGN.md` on the
  `hr` branch proposes a design along these lines. It was not taken as evidence here.)
- **D. Make routing match resolution.** `byLoginEmail` should also look for `seat.login || '@' || login_domain` in each
  company, with the same precedence as the app, so the router and the app never disagree.
- **E. Show the real login.** `resetPassword`, `loginIdOf` and profile should show the identifier that actually
  resolves to the person. If their email is shadowed by a seat, say so instead of showing it.
- **F. Data check.** Add the §11 Q1 query to `checks/integrity.ts` as an error-level check.

---

## 10. Findings

| ID | Severity | Finding | Where |
|---|---|---|---|
| AUTH-01 | **High** | Seat logins and emails share one login namespace with no uniqueness across the two. The seat match silently hides an email match, there is no fallback and no ambiguity check. The `fin1@2mginc.com` case is one instance (§9). | `app.ts:481-490`, `org/service.ts:129-151` |
| AUTH-02 | **High** | Write paths that can create seat-login/email collisions without checking: `fillSeatLogins` (seats only), `addPerson` (people only), `align-companies.ts` (people only), the control-panel login change, `checkLoginEmail`'s own-seat exception that goes stale after a seat move, and the partial `seat_login_once` index. No integrity check exists. | `org/service.ts:331-358, 724-759`; `scripts/align-companies.ts:257-307`; `companies/registry.ts:366-378`; `hr/people.ts:454-466`; `migrations/0027_seat_logins.sql:6`; `checks/integrity.ts` |
| AUTH-03 | **Medium** | The company router decides by **person.email only** (`byLoginEmail`), while the app decides **seat first**. A seat login in company A that equals an active email in company B is routed to B, so A's seat holder cannot sign in with the full ID. `byLoginEmail` also picks a paused company and reveals it (403 `company_paused`). | `companies/registry.ts:291-299`; `companies/router.ts:144-154,168-169` |
| AUTH-04 | **Medium** | Failed tries are charged to the resolved account. A shadowed person, or anyone, can lock the seat holder for 15 min on every browser the holder has not used before, and `activity_log` records the holder as the doer. | `auth/guard.ts:56-70`; `app.ts:404-405,503-505` |
| AUTH-05 | **Medium** | The Admin's "Give a new password" and the HR and profile screens can show a login ID that resolves to someone else (person.email when there is no seat). HR uses email-first precedence and profile uses seat-first, so the two can disagree. | `org/service.ts:1238`; `hr/people.ts:102-103`; `account/profile.ts:123` |
| AUTH-06 | **Medium** | Adding an account of **another company** when it has two-step on: step 1's 200 sets `org` to the new company (`router.ts:174`). Step 2's `currentKept()` then labels the account in use as the new company's (`app.ts:339-344`). `sessionOf` returns null and `endKept` deletes nothing in the wrong database, so the earlier account is dropped from the browser while its session **stays valid for up to 30 days**, out of reach of this browser's sign-out. Found by reading the code, not tested. | `companies/router.ts:174-180`; `app.ts:339-344,370-384` |
| AUTH-07 | Low | Sign-out and leave-company never end or clear the `sid_back` session. A CEO's or Admin's own session stays valid on the server (up to 30 days) and in the browser cookie (3 h, or 24 h after acting). | `app.ts:555-584` |
| AUTH-08 | Low | Acting stretches the look session to 24 h (`expires_at`, cookie Max-Age), and stopping acting does not bring it back to 2 h, so a read-only look session can live 24 h. | `app.ts:774-780, 805-812` |
| AUTH-09 | Low | Sliding 30-day sessions have no hard end and are refreshed by any request. Tokens are not rotated during use, and `session.workspace` is not checked again when the role changes. | `auth/sessions.ts:184-190` |
| AUTH-10 | Low | Enumeration: an unknown login returns without running scrypt, which is a timing oracle. `password_pending` answers 403 with its own message before the password is checked. The router reveals paused companies. | `app.ts:491-502`; `companies/router.ts:168` |
| AUTH-11 | Low | Throttling: the password lock does not grow (5 tries / 15 min, about 480 a day for each account). There is no IP or global limit, and unknown logins are not limited at all. Device and desk counters live in process memory: lost on restart, not shared between instances, never cleaned up. One person's wrong tries lock a desk screen for everyone. | `auth/guard.ts:15-17,47-70`; `app.ts:412-436` |
| AUTH-12 | Low | A bare login (`hos1`) goes to the company in the `org` cookie, else home. Each company numbers its seat logins from 1, so the same bare ID exists in several companies. A shared browser can sign into the wrong company's seat and charge failed tries there. | `companies/router.ts:163-166`; `org/service.ts:331-358` |
| AUTH-13 | Low | `personOfSeatLogin` orders by `h.starts_on` **ascending**, so when holder rows overlap the *older* holder signs in. `creditedTo` documents the opposite ("on a handover day the one who starts", `starts_on desc`). Moves normally set `ends_on = start - 1`, but `hq-phase1` and `personLeaves` can overlap. | `org/service.ts:148` vs `:79-81`; `org/hq-phase1.ts:202`; `org/service.ts:1191` |
| AUTH-14 | Low | A look session does not check the viewer's current role again, so a demoted CEO or lead keeps looking for up to 2 h. Acting does check `viewer.role = 'admin'` live. | `auth/sessions.ts:107, 164-176` |
| AUTH-15 | Info | Unused schema: `person.pin_hash`, `pin_set_at`, `pin_failed`, `pin_locked_until`. There is no PIN sign-in. | `migrations/0141_person_pin.sql:4-8` |
| AUTH-16 | Info | scrypt with Node defaults (N=2^14, r=8, p=1), a 16-byte salt and a 64-byte key. The stored string has no cost parameters or version, and there is no pepper. The only password rule is length (8-200). | `auth/password.ts:5-35` |
| AUTH-17 | Info | The two-step secret is safe only if `SECRETS_KEY` is set. `canSeal` checks it at setup but not at sign-in, where an unreadable secret gives 409 `two_step_unreadable`. Recovery-code hashes are unsalted sha256 with the person ID, which is fine for 64-bit random codes. | `auth/two-step.ts:30-54, 25` |

---

## 11. Read-only SQL for verification

All of these are `SELECT` only. Run them as a read-only role, or inside `begin transaction read only; … rollback;`.
None of them returns emails or password hashes.

**Q0 – control registry** (database `bishnoi_control`):
```sql
select org_id, code, login_domain, database is null as is_home, paused_at is not null as paused
from company order by id;
```

**Q1 – every seat login equal to a person's email, in the same company.** Run in **each** company database,
with `:dom` set to that company's `login_domain` from Q0 (`\set dom '2mginc.com'` for the home company):
```sql
select s.id as seat_id, lower(s.login) as seat_login, s.active as seat_active,
       p.id as email_person_id, p.active as email_person_active,
       (select h.person_id from seat_holder h
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_today,
       (select hp.active from seat_holder h join person hp on hp.id = h.person_id
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_active
from seat s
join person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
where s.login is not null
order by s.active desc, s.id;
-- Rows where holder_today <> email_person_id and seat_active and holder_active are SHADOWED emails.
```

**Q1b – cross-company variant (AUTH-03).** In company B, find active people whose email is on company A's domain:
```sql
select lower(split_part(email, '@', 1)) as local_part, id, active
from person where lower(email) like '%@' || lower(:'dom_a');
```
Then in company A, check whether any of those local parts is an active seat login:
```sql
select lower(login) from seat where active and lower(login) = any(:'local_parts'::text[]);
```

**Q1c – other anomalies in the namespace** (each company database):
```sql
select id, login from seat where login like '%@%';                                  -- can never match a seat lookup
select lower(login) as login, count(*) from seat where login is not null group by 1 having count(*) > 1;  -- reuse across inactive seats
select count(*) as people_without_email_or_seat from person p
 where p.active and p.email is null
   and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active and s.login is not null
                   where h.person_id = p.id and h.kind = 'holder'
                     and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                     and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));
```

**Q2 – which database holds person 116's email** (each company database):
```sql
select current_database() as db,
       exists (select 1 from person where lower(email) = 'fin1@2mginc.com') as has_email,
       (select id from person where lower(email) = 'fin1@2mginc.com') as person_id,
       (select active from person where lower(email) = 'fin1@2mginc.com') as active;
```

**Q3 – seat `fin1` and the two people** (the 2MG database):
```sql
select s.id as seat_id, s.active as seat_active, s.module, h.id as holder_row, h.person_id, h.kind,
       h.starts_on, h.ends_on
from seat s left join seat_holder h on h.seat_id = s.id
where lower(s.login) = 'fin1' order by s.id, h.starts_on, h.id;

select id, role, active, password_pending, must_change_password, failed_logins, locked_until,
       last_sign_in_at, lower(email) = 'fin1@2mginc.com' as email_is_fin1
from person where id in (5, 116);

select h.person_id, h.seat_id, s.login as seat_login, s.active as seat_active, h.kind, h.starts_on, h.ends_on
from seat_holder h join seat s on s.id = h.seat_id
where h.person_id in (5, 116) order by h.person_id, h.starts_on;

select person_id, on_at is not null as two_step_on, failed, locked_until
from person_two_step where person_id in (5, 116);
```

**Q4 – evidence of the effect** (the 2MG database):
```sql
select at, kind, doer_id, through_id, ip is not null as has_ip
from activity_log
where kind in ('sign_in', 'sign_in_failed') and doer_id in (5, 116)
order by at desc limit 100;

select count(*) as failed_tries_typed_as_fin1
from activity_log where kind = 'sign_in_failed' and what like '%(login "fin1@2mginc.com")%';
```

**Q5 – how the email was set** (the 2MG database). Only `what` and the time are shown. The `changes` JSON is left out because it holds emails.
```sql
select at, by_person, kind, what from hr_event where person_id in (5, 116) and kind in ('login', 'joined') order by at;
select created_at, by_person, kind, detail from account_event where person_id in (5, 116) order by id;
```

**Q6 – session hygiene (AUTH-07, AUTH-08, AUTH-09)** (each company database):
```sql
select count(*) filter (where viewed_by is not null and acting_since is null
                         and expires_at > created_at + interval '2 hours 5 minutes') as long_look_sessions,
       count(*) filter (where viewed_by is null and created_at < now() - interval '60 days') as sessions_older_than_60d,
       count(*) filter (where desk is not null) as desk_sessions
from session where expires_at > now();
```

---

## 12. Open questions

1. Are persons 5 and 116 in the **same** company database (Q2)? If 116 is in another company's database, AUTH-03 applies
   and person 5 cannot sign in with the full ID today.
2. Does person 116 hold a seat with its own login (Q3)? If not, they have **no** working login at all.
3. Has person 5 been locked out by tries meant for 116 (Q3 `locked_until`, Q4)?
4. Is `COMPANIES=on` live, and is `LOGIN_DOMAIN` set on the live server? That decides which branch of §4.1 applies.
5. Is the API run as more than one process or instance? If so, the in-memory device and desk lock counters (AUTH-11) are not shared.
6. Was the email written by `scripts/align-companies.ts` on 27 Nov (Q5 shows no `hr_event` `login` line if a script wrote it
   directly), by `fillSeatLogins` handing out `fin1` after the email existed, or by an older path?
7. Is `SECRETS_KEY` set on every live company server (two-step readability, AUTH-17)?


---

<!-- ===== 04-IAM-AND-AUTHORIZATION.md ===== -->

# 04 — Identity, access and authorization (IAM) audit

Scope: read-only review of the exported production snapshot (`origin/main`, commit
`e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`), read from `C:\tmp\audit-main`. All `file:line` references are
to that snapshot (API paths relative to `apps/api/`, web paths relative to `apps/web/`). No code, test or
database was run.

Evidence labels used below:

- **Observed (repo)**: read in the snapshot's code or migrations.
- **Observed / Unverified**: reported about the staging databases, not in the repo (the `iam` schema).
- **Proposed**: `docs/ACCOUNTS-DESIGN.md` (on the `hr` branch, not in the snapshot; status "proposed, nothing built").

---

## 1. Summary

| Area | State |
|---|---|
| Identity model | One table, `person`, is identity, login and job at once. Exactly one `person.role` text value per person. |
| Role source | `person.role` is written by `projectOrg` from the person's main seat's `seat.module` (`src/org/service.ts:285-305`), except CEO/Admin, which only the Admin sets (`src/account/admin-accounts.ts:52-72`, `src/first-admin.ts:29-36`). |
| Per-request identity | `whoIs()` joins `session → person` and returns a `Me` with a single `role` (`src/auth/sessions.ts:115-246`). |
| Authorization style | Role checks in application code (`allow()`, `X_ROLES.includes(me.role)`, `me.role === "…"`), plus record scope in SQL (own id, `reports_to` chains, seat/unit trees, area). No database row-level security. |
| Role list | 13 roles in `src/people/roles.ts:3-19`; the same list repeated in 5 `person_role_check` and 4 `seat_module_check` migrations; ~75 role-list constants across modules; web copies some lists. |
| Size of the role surface (API, non-test) | 436 `me.role` reads, 286 `allow()` calls, 286 `includes(me.role)` checks, 163 hard-coded literal comparisons, 102 SQL lines filtering by a person's role, 24 `peopleIn()` role-targeted notifications, 9 SQL role filters inside migration-defined functions/triggers. |
| Multi-role readiness | Not ready. The code assumes one role everywhere; the safe path is a **session-scoped active role** (one role per session, validated on every request) plus explicit separation-of-duties guards that today come "for free" from disjoint single roles. |

---

## 2. Role catalogue

### 2.1 The 13 roles and where each list lives

| Role | `roles.ts` label (`src/people/roles.ts:23-39`) | Own workspace (`src/auth/workspaces.ts:28-43`) | Notes |
|---|---|---|---|
| `medrep` | MedRep | `sales` | Field seller. An Online-channel MedRep also gets Online-desk powers (`src/http.ts:112-116`). |
| `team_lead` | Team lead | `leads` | Must sit in a lead seat (`src/org/service.ts:648-658`). |
| `manager` | Head | `heads` | Legacy "Head/Mentor"; web no longer offers it for new seats (`apps/web/src/org/dialogs.tsx:76-89`). |
| `management` | Management | `management` | Approves orders; scoped by `person.approves` divisions. Shared desk screen. |
| `finance` | Finance | `finance`, `books` | Shared desk screen. |
| `dispatch` | Dispatch | `dispatch` | Shared desk screen. |
| `inventory` | Inventory | `inventory` | |
| `online` | Online desk | `online` | |
| `hr` | HR | `hr` | Sole writer of the org chart (`ORG_CHANGE_ROLES`, `src/org/service.ts:40`). |
| `staff` | Office staff | `office` | Default role of an Admin-made empty account (`src/account/admin-accounts.ts:63`). |
| `regulatory` | In-licensing & Regulatory | `regulatory` | |
| `ceo` | CEO | `ceo`, `books` | "Top" role, never granted by a seat (`src/org/service.ts:52-63, 289`). |
| `admin` | Admin | `admin`, `books` | "Top" role; accounts/passwords (`ACCOUNT_ROLES`, `src/org/service.ts:65`). |

### 2.2 Database check constraints, version by version

`person.role` (`person_role_check`):

| Migration | Values | Added |
|---|---|---|
| `migrations/0001_people.sql:29-31` | medrep, team_lead, manager, management, finance, dispatch, ceo, online, admin (9) | — |
| `migrations/0003_purchasing.sql:4-8` | + inventory (10) | inventory |
| `migrations/0037_hr_people_and_joining.sql:4-8` | + hr (11) | hr |
| `migrations/0067_office_staff_and_work_log.sql:3-7` | + staff (12) | staff |
| `migrations/0068_regulatory.sql:5-9` | + regulatory (13) — **current** | regulatory |

`seat.module` (`seat_module_check`):

| Migration | Values |
|---|---|
| `migrations/0026_org.sql:32-34` | the 10 roles as of 0003 (incl. inventory) |
| `migrations/0037_hr_people_and_joining.sql:10-14` | + hr (11) |
| `migrations/0067_office_staff_and_work_log.sql:9-13` | + staff (12) |
| `migrations/0068_regulatory.sql:11-15` | + regulatory (13) — **current** |

Other role-shaped columns:

| Column | Constraint | Ref |
|---|---|---|
| `seat_request.module` | `in ('medrep','team_lead')` (intentional subset) | `migrations/0029_requests_and_viewing.sql:8` |
| `session.desk` | `in ('management','finance','dispatch')` | `migrations/0110_desk_screens.sql:5` |
| `seat.works` | only when `module = 'medrep'` | `migrations/0163_seat_office_or_field.sql:38` |
| `sales_order.held_role` | **no check** (values `finance`/`management`/…) | `migrations/0013_dispatch.sql:52-54` |
| `slow_request.role` | **no check**, free text copy of `me.role` | `migrations/0138_slow_request.sql:11`; written at `src/app.ts:140-142` |
| `session.workspace` | **no check**, validated only in code | `migrations/0140_session_workspace.sql:3` |
| `person.role` (Drizzle) | plain `text` | `src/db/schema.ts:34` |

### 2.3 Drift between lists

| # | Drift | Refs | Impact |
|---|---|---|---|
| D1 | The same 13-value list is kept in `roles.ts`, the latest `person_role_check`, the latest `seat_module_check`, and the Zod enums built from `ROLES` (`src/org/routes.ts:34`, `src/account/sign-up-routes.ts:28`). Currently **in sync** (13 = 13 = 13). | above | Adding a role needs 3 coordinated edits plus every role-list constant that should include it. |
| D2 | Web `TRAIL_ROLES = ["hr","ceo","admin"]` (`apps/web/src/hr/people.tsx:1339`) vs API `TRAIL_ROLES = ["hr","ceo"]` (`src/hr/events.ts:15`, used at `:175`). The web comment says "the API checks the same" — it does not. | | Admin is shown the HR trail panel and gets a 403. UI drift only. |
| D3 | Label of `manager`: API "Head" (`src/people/roles.ts:28`), web seat dialog "Team lead" (`apps/web/src/org/dialogs.tsx:31-35`). | | Cosmetic. |
| D4 | Web `WORK_ORDER` lists 12 roles, omits `manager` (`apps/web/src/org/dialogs.tsx:76-89`). | | Intentional (legacy role), but the API still accepts `manager` for new seats (`src/org/routes.ts:34`). |
| D5 | Web duplicates of API lists: `SHARED_COMPUTER_ROLES` (`apps/web/src/account/idle.ts:9`) = API `DAY_SESSION_ROLES` (`src/auth/sessions.ts:30`); web `LEDGER_ROLES` (`apps/web/src/books/kinds.ts:54`), `BOOK_ROLES` (`apps/web/src/books/shell.tsx:12`), `CALL_ROLES` (`apps/web/src/customers/customer-work.tsx:24`, `to-call.tsx:28`, `menus.ts:887`), `COST_ROLES` (`apps/web/src/menus.ts:188`), `FIELD_ROLES` (`apps/web/src/field/live-sender.tsx:12`). Currently equal to the API's; kept by hand. | | Future drift risk. Workspaces are shared correctly (`apps/web/src/workspaces.ts:8` imports `@2mg/api/workspaces`). |
| D6 | Role sets are also embedded in SQL inside migrations (triggers/functions, §5.4). | | Invisible to a TypeScript search. |

---

## 3. How `me.role` is derived, and every place a role is set

### 3.1 Per request

1. **Cookie → session.** `signedInWith()` reads cookie `sid` and calls `whoIs()` (`src/http.ts:56-63`).
2. **Session → person.** `whoIs()` (`src/auth/sessions.ts:115-178`) selects `person.role` (`:127`) for `session.person_id`,
   and the viewer (`session.viewed_by`, `:137-139`, `:164`). Conditions: token hash matches and not expired (`:167-168`),
   `person.active` (`:169`), the keyboard user has a real password unless it is a desk session (`:172`), the viewer is active
   (`:173`), and a desk session's person still has `role = session.desk` (`:175`). An unknown role returns null (`:179`).
3. **Shape of `Me`.** One `role`, `roleLabel`; plus `channel`, `area`, `business` (main seat's channel, `:149-151`),
   `divisions` (`:155-157`), `workspace` (`:142`, `:228`), `viewedBy {id,name,role}` (`:242`), `acting` (`:243`, computed
   by `actingOf`, `:101-112`, only when the viewer's role is `admin`), `deskScreen` (`:196-216`).
4. **Desk screen.** A desk session returns a synthetic "Management/Finance/Dispatch desk" identity whose `id` and `role`
   are the real lead-seat person's (`src/auth/sessions.ts:196-216`). On an order POST, `deskStandIn` swaps `me.id/name`
   to the order's assigned desk person (`src/desks/service.ts:245-257`, called from `src/app.ts:197-201`).
   Desk screens are refused personal paths by regex (`src/app.ts:121-122`, `:198-199`).
5. **Team switch.** `?unit=` on a GET sets `me.unit` after `pickedUnit()` (`src/app.ts:205-206`; `src/org/scope.ts:59-65`:
   CEO/Admin any box, others only a box they lead).
6. **Viewing / acting guard.** Non-GET requests while viewing are refused unless the Admin is acting (`src/http.ts:64-76`);
   a one-time password forces the password change first (`:81-82`). Every non-GET is written to `activity_log` with
   `doer_id` (the viewer if any) and `through_id` (`:90-106`). **The role in force is not logged.**
7. **Workspace.** Checked only at sign-in (`src/app.ts:510-521`; two-step re-check `:547-551`). No route reads
   `me.workspace` for authorization (search: only `src/app.ts:515,547` and `src/auth/sessions.ts:142,208,228`).

### 3.2 Every place a role is set or changed

| Writer | What it does | Ref |
|---|---|---|
| `projectOrg` (system, after every org change via `change()`) | For each person **currently holding** a seat, sets `role = seat.module` of their main seat (lead seat over non-lead, else first given), unless the seat or the person is CEO/Admin. Acting covers never set a role. | `src/org/service.ts:196-243` (holds, `firstSeatOf` `:229-239`), `:285-305` (update at `:304`); called from `change()` `:489-496` |
| `addPerson` (sign-up acceptance only; route `POST /api/org/people` is gone, test `src/org/org.test.ts:443-444`) | Inserts `person.role = seat.module` directly. **No top-role guard inside**; the only caller guards CEO/Admin in its callback. | `src/org/service.ts:716-790`; guard `src/account/sign-up.ts:39, 240-242` |
| `makeAccount` (Admin) | New empty account with role `staff`, or starting role `hr`/`ceo`. | `src/account/admin-accounts.ts:52-72`; route enum `src/account/routes.ts:180` |
| `ensureFirstAdmin` (boot, empty DB only) | Inserts the first `admin`. | `src/first-admin.ts:19-36` |
| Seed / demo | One person per role for tests and local. | `src/seed.ts:52-61`, module seeds via `asHr(ceo)` (e.g. `src/b2b/seed.ts:34`) |
| HR seat moves | `fillSeat`/`updateSeat`/`coverSeat` change seats; the role follows through `projectOrg`. CEO/Admin seats guarded: `refuseTopSeat` (`src/org/service.ts:55-63`, used `:1032`), module switch guard (`:853`). | |
| Scripts (`apps/api/scripts`) | No script writes `person.role` directly. Scripts build a synthetic `Me` with `role: "admin"` and call services through `asHr()` (which rewrites the role to `hr`, `src/org/service.ts:48`): `align-companies.ts:254`, `align-org-to-sheet.ts:39,111-112,151,205,233,279-285`, two dated one-off people scripts (`*-left-17nov.ts`, `*-back-19nov.ts`), `fix-chart-17nov.ts:26,64`, `load-target-sheet.ts:32`, `clear-test-data.ts:42`, `close-demo.ts:41`, `onboard-company.ts:24`. ~20 scripts locate "the Admin" by `where role = 'admin' … limit 1`. `give-passwords.ts:35,89` filters by role. | |
| Only SQL `update person set role` in the code base | `src/org/service.ts:304` | |

There is no record of who granted a role or when (no grant table); `account_event` records account creation text only
(`src/account/admin-accounts.ts:74-81`).

---

## 4. Decision primitives and counts

### 4.1 Semantics

| Primitive | Semantics | Ref |
|---|---|---|
| `may(me, roles)` | `roles.includes(me.role)`, **or** the list contains `online` and the person is an Online-channel MedRep (`officeMedrep`). | `src/http.ts:115-116`, `:112` |
| `allow(me, roles, what)` | `may()` or throw `Refusal(403,"not_allowed","Only <labels> can <what>.")`. Pure role check: no record, no look-only check. | `src/http.ts:128-132` |
| `onlineDesk(me)` | `role === "online"` or `officeMedrep`. | `src/http.ts:114` |
| `lookingOnly(me)` | Viewing someone and not acting. Must be called explicitly by each write path (89 call sites). The middleware also refuses every non-GET while viewing (`src/http.ts:69-76`). | `src/http.ts:120` |
| `privateShut(me)` | `lookingOnly` and the viewer is **not** the Admin. Used in 2 places. | `src/http.ts:125`; `src/hr/routes.ts:124-146`, `src/hr/credits.ts:211` |
| `Refusal` | Typed error (400/401/403/404/409/429). | `src/http.ts:15-26` |

### 4.2 Counts (API `apps/api/src`, 320 non-test `.ts` files)

| Pattern (regex used) | Count | Files |
|---|---|---|
| `me.role` reads (`\bme\.role\b`) | 436 | 92 |
| `allow(` calls (excl. the definition) | 286 | 82 |
| `may(` calls (excl. definition) | 21 | |
| `X.includes(me.role)` / `includes(role)` | 286 | |
| …of which negated `!X.includes(me.role)` | 70 | |
| Literal comparisons `role ===/!== "x"` | 163 (ceo 23, admin 22, medrep 35, management 21, manager 20, team_lead 17, online 11, finance 5, regulatory 4, dispatch 3, hr 1, inventory 1, staff 0) | |
| …of which negative `!==` | 32 | |
| `switch (me.role)` | 0 | |
| Role-list constants (`Role[] = [...]`) | 75 | |
| SQL lines filtering by a person's role (`p.role = 'x'`, `in (...)`, `not in (...)`, `role = ${…}`) | 102 (excl. seeds) | ~45 |
| `peopleIn(db, [roles])` notification targeting | 24 | 11 |
| `lookingOnly(` / `privateShut(` | 89 / 2 | |
| `viewedBy` reads outside auth/http/app | 14 | |
| Synthetic role override `asHr(` | 13 in `src` (1 production: `src/account/sign-up.ts:240`), plus scripts | |
| SQL role filters inside migration functions/triggers | 9 lines in 6 migrations (§5.4) | |

Web (`apps/web/src`, 319 files): 202 `me.role` reads (menus.ts 39, orders 28, team 21, customers 19, seat-words.ts 18,
sellers 16, home 14…), 173 literal comparisons, 38 `includes(role)`, one `switch (me.role)` (`apps/web/src/menus.ts:968`).

Note: `docs/ACCOUNTS-TODAY.md` (hr branch) quotes "367 role checks, 239 `allow()`"; on `main` the figures are higher
(436 / 286). The design doc's sizing should be refreshed.

### 4.3 By module (API)

Columns: `me.role` reads · `allow()` · `may()` · literal `role ===/!==` · `includes(me.role)` · SQL role-filter lines ·
`lookingOnly/privateShut` · `peopleIn`.

| Module | me.role | allow | may | literal | includes | SQL | look | peopleIn |
|---|---|---|---|---|---|---|---|---|
| hr | 64 | 59 | 0 | 13 | 53 | 26 | 48 | 7 |
| orders | 56 | 4 | 0 | 28 | 32 | 7 | 0 | 0 |
| field | 34 | 0 | 0 | 8 | 26 | 5 | 16 | 0 |
| customers | 31 | 9 | 3 | 24 | 7 | 13 | 2 | 0 |
| mr | 28 | 0 | 0 | 7 | 19 | 5 | 16 | 0 |
| org | 19 | 20 | 0 | 8 | 11 | 3 | 0 | 0 |
| team | 17 | 0 | 1 | 6 | 11 | 1 | 0 | 0 |
| online | 13 | 24 | 11 | 11 | 2 | 7 | 0 | 0 |
| places | 13 | 8 | 0 | 12 | 1 | 0 | 0 | 0 |
| rx | 13 | 0 | 0 | 7 | 6 | 0 | 0 | 0 |
| samples | 12 | 2 | 0 | 0 | 12 | 2 | 1 | 0 |
| sellers | 11 | 0 | 0 | 1 | 10 | 0 | 0 | 0 |
| returns | 10 | 3 | 0 | 0 | 10 | 0 | 0 | 0 |
| inventory | 9 | 15 | 1 | 0 | 9 | 3 | 0 | 1 |
| sales | 9 | 3 | 0 | 2 | 9 | 5 | 0 | 0 |
| overview | 8 | 2 | 2 | 10 | 1 | 3 | 0 | 0 |
| calls | 7 | 1 | 0 | 0 | 7 | 0 | 2 | 0 |
| messages | 7 | 0 | 0 | 0 | 7 | 0 | 0 | 0 |
| regulatory | 7 | 0 | 0 | 4 | 3 | 2 | 0 | 0 |
| targets | 6 | 0 | 0 | 0 | 6 | 0 | 0 | 0 |
| finance | 5 | 28 | 2 | 0 | 5 | 0 | 0 | 0 |
| decisions | 5 | 0 | 0 | 1 | 4 | 0 | 0 | 0 |
| desks | 5 | 0 | 1 | 1 | 2 | 0 | 0 | 0 |
| scores | 5 | 0 | 0 | 3 | 2 | 0 | 0 | 0 |
| tenders | 5 | 0 | 0 | 3 | 2 | 0 | 0 | 0 |
| b2b | 4 | 0 | 0 | 1 | 3 | 0 | 0 | 0 |
| clidp | 4 | 0 | 0 | 0 | 4 | 0 | 1 | 0 |
| hospitals | 4 | 0 | 0 | 2 | 2 | 0 | 3 | 0 |
| http.ts | 3 | 1 (def) | 1 | 4 | 1 | 0 | 1 | 0 |
| points | 3 | 5 | 0 | 0 | 3 | 0 | 0 | 0 |
| telesales | 3 | 0 | 0 | 2 | 1 | 0 | 0 | 0 |
| books | 2 | 52 | 0 | 1 | 1 | 0 | 0 | 0 |
| dispatch | 2 | 13 | 0 | 0 | 2 | 0 | 0 | 0 |
| complaints | 2 | 1 | 0 | 0 | 2 | 0 | 1 | 3 |
| app.ts | 2 | 1 | 0 | 3 | 1 | 0 | 0 | 0 |
| mt, speed, worklog | 2 each | 0 | 0 | ≤1 | ≤2 | 0 | 0 | 0 |
| b2c, kpis | 1 each | 0 | 0 | 0 | 1 | ≤1 | 0 | 0 |
| purchases | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 |
| account | 0 | 6 | 0 | 0 | 0 | 3 | 0 | 2 |
| checks | 0 | 6 | 0 | 0 | 0 | 1 | 0 | 0 |
| settings | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 |
| ocr | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |
| notify | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 8 (incl. def) |
| automations | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 4 |
| audit, auth, reports, zoho | 0 | 1 each | 0 | 0 | ≤2 | ≤2 | 0 | 0 |
| portal, demo, db, first-admin, companies, testing | 0 | 0 | 0 | 0 | 0 | 1-3 each | 0 | 0 |

### 4.4 Distinct authorization patterns

| ID | Pattern | Example |
|---|---|---|
| P1 | Gate: `allow(me, LIST, what)` | `src/org/approvers.ts:82` |
| P2 | Capability flag: `can: { x: LIST.includes(me.role) && !lookingOnly(me) }` | `src/hr/approvals.ts:130-131`, `src/hr/payroll.ts:373` |
| P3 | Branch by literal: `if (me.role === "ceo" \|\| me.role === "admin")` | `src/org/scope.ts:62`, `src/org/service.ts:1596` |
| P4 | Precedence chain choosing one scope (first match wins) | `seen()` `src/orders/service.ts:156-171`; `accessOf()` `src/mr/access.ts:21-26` |
| P5 | Negative check: `me.role !== "x"` / `!LIST.includes(me.role)` (102 sites) | `src/desks/service.ts:261`, `src/org/service.ts:1180` |
| P6 | Role → SQL scope fragment | `inTeamSql` `src/orders/service.ts:141-145`, `inApprovalScopeSql` `:149-152`, `ownOrderSql` `:177-181`, `visiblePeople` `src/calls/service.ts:41-49`, `inTeam` `src/mr/access.ts:71-74` |
| P7 | Record ownership by person id (`o.medrep_id = me.id`, `raised_by`, `person_id`) | `src/orders/service.ts:170-171`, `src/hr/payroll.ts:525,546` |
| P8 | Hierarchy: recursive `reports_to` CTE / seat-unit trees | `src/org/scope.ts:17-50`, `src/org/service.ts:1576-1587` |
| P9 | Named approver on the record (`approver_id`, `second_approver_id`, order `approverId`, seat `boss_id`) | `src/hr/leave.ts:193-200`, `src/orders/rules.ts:181-183` |
| P10 | "People in role X" set query: `peopleIn()`, `where p.role = 'x'` | `src/notify/service.ts:39-45`, `src/org/approvers.ts:88` |
| P11 | Exclusion of top accounts from HR/people lists: `p.role not in ('admin','ceo')` (≈25 lines) | `src/hr/payroll.ts:123`, `src/hr/overview.ts:14` |
| P12 | "The X of an area": `area_id = … and role = 'medrep' limit 1` | `src/customers/service.ts:265,271`, `src/orders/service.ts:2576`, `src/sales/service.ts:739`, `src/mr/cards.ts:22` |
| P13 | Implicit second role from channel (`officeMedrep`) in TS and SQL | `src/http.ts:112-116`; `src/online/desk.ts:17`; `src/online/service.ts:340,1300,1483` |
| P14 | Synthetic identity: `asHr()`, scripts' `{ role: "admin" } as Me`, desk stand-in | `src/org/service.ts:48`; `src/desks/service.ts:245-257` |
| P15 | Role-keyed records / maps (`ROLE_LABEL`, `WORKSPACE_ACCESS`, `INSIGHTS[k].roles`) | `src/books/insights.ts:530`, `src/books/ledger-reports.ts:307` |
| P16 | Role-based session policy (day sessions) | `src/auth/sessions.ts:30,185`; `src/app.ts:385` |
| P17 | Role logic inside DB functions/triggers | §5.4 |

---

## 5. Access layers

### 5.1 Workspaces (department sign-in pages)

`WORKSPACE_ACCESS` (`src/auth/workspaces.ts:28-43`): 14 workspaces, each role in exactly one own workspace, plus `books`
for `finance`, `ceo`, `admin`. `ownWorkspace(role)` returns the **first** match (`:51-52`); `workspaceAllows` (`:54-55`).
Sign-in refuses a workspace the role isn't in (`src/app.ts:510-521`), the session stores it (`src/auth/sessions.ts:49`),
but **nothing checks it afterwards**: signing in on "Books" grants exactly the role's full API. The comment "the token
is the source of truth for access" (`src/auth/workspaces.ts:1-5`) holds only for the role, not the workspace.

### 5.2 Department-level (role lists per module)

Representative lists (all `src/…`): `books/accounts.ts:13,16`; `books/actions.ts:26-29`; `books/insights.ts:16-18`;
`calls/service.ts:20,22`; `complaints/service.ts:14,16`; `customers/service.ts:94,103,106`; `dispatch/rules.ts:7,9`;
`field/visits.ts:32-36`; `finance/rules.ts:9,11`; `hr/approvals.ts:22`; `hr/attendance.ts:43,46,49`;
`hr/people.ts:51,54`; `inventory/rules.ts:20-30`; `inventory/trace.ts:13`; `online/rules.ts:21,27,31`;
`orders/rules.ts:74-91`; `org/service.ts:40-65`. 75 such constants exist; several modules redefine `LEAD_ROLES`
(`field/visits.ts:34`, `hr/attendance.ts:49`, `hr/corrections.ts:20`, `hr/leave.ts:57`).

### 5.3 Record-level access

| Mechanism | Ref | Notes |
|---|---|---|
| Own records by `person_id` / `medrep_id` / `raised_by` | `src/orders/service.ts:170-181`, `src/hr/payroll.ts:525,546` | Person-scoped, role-independent. |
| Seat-based: orders sold from a seat the person holds **or covers** | `src/orders/service.ts:166-171` | Covers (`kind='acting'`) widen scope without changing role. |
| Lead's team: `reports_to` recursion | `src/org/scope.ts:37-50`; `src/orders/service.ts:141-145,162-164`; `src/calls/service.ts:44-48` | Gated by `me.role in (team_lead, manager)`. |
| Box (unit) tree with `?unit=` | `src/org/scope.ts:17-33,59-65`; `src/org/service.ts:1576-1587` (lead seats held, covers excluded) | CEO/Admin any box. |
| Whole company | `ORDER_ALL_ROLES` (`src/orders/rules.ts:84-91`), `WHOLE` (`src/calls/service.ts:22`), `FIELD_READ_ROLES` (`src/field/visits.ts:36`) | |
| Area/channel | `me.area`, `me.channel` from `person.area_id/channel_id` (projected from seat) | e.g. `src/customers/service.ts:265-323` |
| Management division scope | `person.approves` (`null` = all) | `src/orders/service.ts:149-152, 1328-1332`; set by HR `src/org/approvers.ts:93-119` |

### 5.4 Role logic inside the database (migration-defined)

| Object | Role use | Ref |
|---|---|---|
| `order_step_moved()` trigger on `sales_order` | Inserts bell notifications to **every active `role='finance'`** (finance steps) and **every `role='dispatch'`** (ready to dispatch). Still installed (trigger created `0023_step_times.sql:53`, function last redefined `0024`). | `migrations/0024_dispatch_and_bell.sql:62,68` |
| `person_works(p)` | Null unless `p.role = 'medrep'`; used by `whoIs` (`src/auth/sessions.ts:153`). | `migrations/0163_seat_office_or_field.sql:53` |
| `order_seat()` trigger | Skips seat attribution when the seller's `role = 'online'`. | `migrations/0186_follow_the_map.sql:33,51` (supersedes `0180:35`, `0181:13`) |
| One-off data fix | `role in ('team_lead','manager')` | `migrations/0174_own_line_customers.sql:23` |

### 5.5 Approval permissions

| Approval | Who | Guard | Ref |
|---|---|---|---|
| Order approval | `management` (or the order's named `approverId`, e.g. PAP head), within `person.approves` | `orderActions` `decides` (`src/orders/rules.ts:179-183`); service re-check (`src/orders/service.ts:2859`, `:3754`). **No "not your own order" check**; safe today only because `ORDER_PLACE_ROLES ∩ ORDER_MANAGE_ROLES = ∅` (`src/orders/rules.ts:74,79`). | |
| Who-approves-what setting | HR sets, HR/CEO read | `src/org/approvers.ts:78-79,82,99`; target must be `role='management'` (`:88,116`) | |
| Pay changes / payroll release | HR asks, `ceo` decides | `src/hr/approvals.ts:22,70-71,93,142-143,198-199`. No self-approval check on `pay_change.person_id`. | |
| Leave / forms / corrections | Named approver(s) on the record, HR any; never self, never while looking | `src/hr/leave.ts:191-200`; `src/hr/forms.ts:435` | |
| Field plans/expenses | Lead up the line, Management stands in; never self or while viewing | `src/mr/access.ts:42-46` | |
| Seat requests | `ORG_DECIDE_ROLES = ["ceo","hr"]` | `src/org/service.ts:45` | |
| Sign-ups | `hr` only | `src/account/sign-up.ts:99-101` | |

### 5.6 Admin and CEO restrictions; viewing and acting

- **Viewing** (`POST /api/auth/view/:id`, `src/app.ts:696-747`): `ceo`, `admin` view anyone; `team_lead`/`manager`
  view people in their `reports_to` tree or in a box they lead (`:706-716`). A new session for the **target** person is
  opened with `viewed_by` = viewer (`src/auth/sessions.ts:34-53`), max 2 h. While viewing, `me` **is the target with the
  target's role**; writes are blocked by the middleware (`src/http.ts:69-76`).
- **Acting** (`POST /api/auth/act`, `src/app.ts:749-783`): only when the viewer's role is `admin`; re-enter own password
  (+ two-step); max `ACT_MAX_HOURS`, idle `ACT_IDLE_MINUTES` (`src/auth/sessions.ts:101-112`). The Admin then has the
  target's full role, including CEO-only and HR-only actions. Logged with doer/through (`src/http.ts:90-106`).
- **Private records**: `privateShut` blocks pay/personal HR paths for viewers **except the Admin** (`src/http.ts:122-125`);
  the HR route comment still says "the CEO and the Admin neither" (`src/hr/routes.ts:119-122`).
- **Top roles**: seats never grant or remove CEO/Admin (`src/org/service.ts:289`); HR may create a CEO/Admin seat but not
  fill it (`:55-63,1032`) nor convert a filled seat (`:853`); only the CEO may mark the CEO as left (`:1180`).
- **CEO** "reads, decides little": e.g. `mayDecideFor` excludes CEO (`src/mr/access.ts:42-46`); `ORG_CHANGE_ROLES` excludes
  CEO. Many lists still give CEO read-everything (`ORDER_ALL_ROLES`, `WHOLE`, `FIELD_READ_ROLES`).
- **Admin** does not place or approve orders in its own name (`src/orders/rules.ts:72-79`) but can by acting.

### 5.7 Desk shared logins

`POST /api/auth/desk` (`src/app.ts:414-460`): one company-wide desk password (Admin-set, `src/auth/desk-password.ts`)
opens Management/Finance/Dispatch. The session is opened **as a real person** — the desk's lead seat holder, else any
`role = desk` person (`:441-448`) — with `session.desk` set; it lasts until 23:00 Manila (`src/auth/sessions.ts:249-253`).
It skips the "password pending" condition (`src/auth/sessions.ts:172`) and is refused personal paths (`src/app.ts:121-122`).
Order actions on it are re-attributed to the order's assigned desk person (`src/desks/service.ts:245-257`). Attempts are
limited in memory per process (`src/app.ts:412-436`).

---

## 6. Authorization decision path

```mermaid
flowchart TD
  A[HTTP request] --> B{cookie sid?}
  B -- no --> R401[401 signed_out]
  B -- yes --> C[whoIs: session ⋈ person ⋈ viewer<br/>expiry, person.active, password set,<br/>viewer active, desk ⇒ person.role = session.desk]
  C -- null --> R401
  C --> D{viewing? viewed_by set}
  D -- yes, non-GET, not acting --> R403v[403 viewing]
  D -- no / GET / Admin acting --> E{must change password?}
  E -- yes, other path --> R403p[403 password_change]
  E -- no --> F{desk screen?}
  F -- yes --> F1{personal path regex?}
  F1 -- yes --> R403d[403 desk_screen]
  F1 -- no --> F2[order POST: deskStandIn swaps me.id to order's desk person]
  F -- no --> G
  F2 --> G{GET with ?unit=}
  G -- yes --> G1[pickedUnit: CEO/Admin any; else led box or 403]
  G -- no --> H
  G1 --> H[Route handler]
  H --> I{role gate<br/>allow / may / includes / literal}
  I -- no --> R403r[403 not_allowed]
  I -- yes --> J{lookingOnly / privateShut where coded}
  J -- refused --> R403l[403]
  J -- ok --> K[record scope in SQL:<br/>own ids, reports_to CTE, seat/unit tree,<br/>area, approves divisions, named approver]
  K --> L[(Postgres: triggers may<br/>fan out by person.role)]
  L --> M[non-GET: activity_log<br/>doer, through, session — no role]
```

---

## 7. Multi-role readiness

Goal stated by the team (Proposed, `docs/ACCOUNTS-DESIGN.md` §2): one account per person, several roles, and "a sign-in
works as exactly one of the account's roles at a time". Staging reportedly has `iam.account`, `iam.role`,
`iam.account_role`, `iam.account_login_alias`, backfilled but not read by code (**Observed / Unverified**; note the schema
name `iam` differs from the design's `public.account`/`account_role`).

Classification: **S** = safe if the session carries one active role validated per request · **C** = needs change under
either model · **R** = risky (would widen access or break separation of duties if handled naively).

### 7.1 Dependency inventory

| # | Dependency | Refs | Class | Why |
|---|---|---|---|---|
| M1 | `Me.role` single value read from `person.role` in `whoIs` | `src/auth/sessions.ts:127,179,203,223`; `src/types.ts` (`Me`) | C | Must come from `session.role`, and be re-validated against current grants on every request (not only at sign-in), so a revoked grant takes effect at once. |
| M2 | 286 `allow()`, 21 `may()`, 216 positive `includes(me.role)` | §4.2 | S | Semantics unchanged with one active role. Under a union they all widen. |
| M3 | 32 negative literals + 70 `!LIST.includes(me.role)` | e.g. `src/desks/service.ts:261`, `src/org/service.ts:1180` | S / R | Correct with one active role; with a union, "not X" is ambiguous. |
| M4 | Precedence chains (first matching branch wins) | `seen()` `src/orders/service.ts:156-171`; `accessOf()` `src/mr/access.ts:21-26`; `menus.ts:968` switch | S / R | With union the order of `if`s silently decides scope (e.g. `management` + `medrep` takes ORDER_ALL; `team_lead` + `medrep` takes lead). |
| M5 | Separation of duties that relies on disjoint roles: order place vs approve | `src/orders/rules.ts:74,79,179-183` | **R (both models)** | One person could place an order as MedRep, switch, and approve it as Management. Needs a data-level rule (`approved_by` ≠ `raised_by`/`medrep_id`), not only role separation. |
| M6 | HR asks pay change, CEO approves | `src/hr/approvals.ts:22,70,142` | **R (both models)** | `hr`+`ceo` on one account closes the loop; also no self-approval check today. Needs incompatible-role rule or `decided_by ≠ asked_by`. |
| M7 | Admin + any role; Admin acting | `src/app.ts:749-783`; `src/http.ts:125` | R | Design open decision 4. Admin-as-second-role makes `viewer.role === "admin"` (`src/auth/sessions.ts:107`, `src/http.ts:73,125`, `src/app.ts:753`) depend on which role the viewer's session holds; must read the viewer's **session** role. |
| M8 | Viewing as someone: target's role | `src/app.ts:706-735`; `src/auth/sessions.ts:34-53` | C | Which of the target's roles is viewed? Needs a role on the view session, chosen and checked against the target's grants. |
| M9 | `projectOrg` writes `person.role` from the main seat (only one) | `src/org/service.ts:229-239,285-305` | C | Becomes "sync seat grants into account_role" for **every** held seat; covers stay non-granting. Top-role logic `isTop(person.role)` (`:289`), `refuseTopSeat` (`:55-63`), `:853`, `:1180` must become "holds role". |
| M10 | Workspace ↔ role mapping; `ownWorkspace` first match | `src/auth/workspaces.ts:28-55`; `src/app.ts:510-521,547-551` | C | Workspace becomes the role picker; `books` maps to finance/ceo/admin — the session must carry the underlying role, and the workspace should be enforced or dropped. |
| M11 | Desk screens: `person.role = session.desk`; desk login picks `p.role = desk` | `src/auth/sessions.ts:175`; `src/app.ts:441-448`; `src/desks/service.ts:252` | C | Must become "holds the desk role". |
| M12 | Day-session policy by role | `src/auth/sessions.ts:30,185`; `src/app.ts:385`; web `account/idle.ts:9` | S | Per session role. |
| M13 | "Everyone in role X" set queries: `peopleIn()` ×24, notification trigger | `src/notify/service.ts:39-45`; `migrations/0024_dispatch_and_bell.sql:62,68` | C | Must read current grants, else people whose desk role is a second role are never told; and the bell is per person, so a notification for a role not active in the session needs a role tag/filter. |
| M14 | Exclusion filters `p.role not in ('admin','ceo')` / `<> 'admin'` (≈25 lines: payroll, attendance, credits, timekeeping, HR reports, search) | `src/hr/payroll.ts:123`; `src/hr/overview.ts:14,40-44`; `src/hr/credits.ts:30,60,177,222`; `src/hr/timekeeping.ts:112,323`; `src/hr/attendance.ts:446,758`; `src/hr/reports.ts:77-499`; `src/overview/service.ts:284,336`; `src/orders/service.ts:401,1408` | **R** | Under grants, a regular employee given Admin as a second role drops out of payroll/attendance, or an Admin with a staff seat enters it. Needs an explicit "is employee / on payroll" attribute instead of role exclusion. |
| M15 | "The MedRep of an area" lookups (`role='medrep' … limit 1`) | `src/customers/service.ts:265,271,306`; `src/customers/page.ts:237,310`; `src/orders/service.ts:2340,2363,2374,2576`; `src/sales/service.ts:739`; `src/mr/cards.ts:22` | R | A lead with a `medrep` grant (cover-like) could become "the area's MedRep" and be credited orders. Should be seat-based (`seat.module='medrep' and seat.area_id`). |
| M16 | Field people sets `role in ('medrep','team_lead','manager')` | `src/mr/access.ts:77`; `src/field/calendar.ts:40,182`; `src/field/visits.ts:478-491`; `src/samples/service.ts:457`; `src/sales/performance.ts:131`; `src/portal/service.ts:82-94` | C | Union of grants changes counts and lists. |
| M17 | `order_seat()` trigger `role='online'` | `migrations/0186_follow_the_map.sql:33,51` | R | Sales credit attribution would flip for an online+medrep person. Should test the seat the order is sold from, not the person's role. |
| M18 | `person_works()` `role <> 'medrep'` | `migrations/0163_seat_office_or_field.sql:53` | C | |
| M19 | Implicit dual role `officeMedrep` (TS + SQL) | `src/http.ts:112-116`; `src/online/desk.ts:17`; `src/online/service.ts:340,1300,1483`; `src/orders/service.ts:165-168` (uses `role==='online'` only) | C | Already a de-facto second role, applied inconsistently (orders use MedRep scope, leads use Online scope). Replace with an explicit `online` grant. |
| M20 | Approver lists `role='management'` | `src/org/approvers.ts:88,116`; `src/orders/service.ts:149-152` | C | Approver = holds management grant; `approves` stays on person or moves to the grant. |
| M21 | Single-person pickers by role (`role='ceo'`, `'admin' limit 1`) | `src/hr/approvals.ts:28`; `src/db/data-steps.ts:36,52`; `src/companies/registry.ts:278`; `src/first-admin.ts:56,72`; ~20 scripts | C | |
| M22 | Scope helpers keyed on role (`inTeamSql`, `inApprovalScopeSql`, `visiblePeople`, `inTeam`, `pickedUnit`, `menuUnits`) | `src/orders/service.ts:141-152`; `src/calls/service.ts:41-49`; `src/mr/access.ts:71-74`; `src/org/scope.ts:62`; `src/org/service.ts:1596` | S | Correct with one active role. Person-based scope (`reports_to`, seats, own ids) stays person-wide across roles — acceptable but must be stated. |
| M23 | Audit: `activity_log` has no role; `slow_request.role` free text | `migrations/0187_acting_and_activity_log.sql:9-24`; `migrations/0138_slow_request.sql:11` | C | Add the session's active role to every activity line (and to `account_event` grants). |
| M24 | Web menus and screens: `switch (me.role)`, 202 reads, 173 literals | `apps/web/src/menus.ts:968`, `seat-words.ts`, `orders/`, `team/` | S | Per active role. Union would require merged menus (large). Query cache must be cleared on role switch. |
| M25 | Multi-account browser switching (`sid_more`, max 5) | `src/auth/sessions.ts:17-21`; `src/app.ts:602-666` | C | Today's workaround for two jobs is two `person` rows. Migration must merge such duplicates or they keep separate identities, payroll and history. |
| M26 | Synthetic identity (`asHr`, scripts' `role:"admin"`) | `src/org/service.ts:48`; `src/account/sign-up.ts:240` | C | Must set the active role, not overwrite a union. |
| M27 | Integrity checks / 130-person scale test | `src/checks/integrity.ts:134`; `src/checks/scale.test.ts` | C | Add: every grant from a seat matches a seat held today; no session role outside current grants; no incompatible pairs. |

### 7.2 Session-scoped active role vs union of roles

| Criterion | Session-scoped active role (recommended) | Union of roles |
|---|---|---|
| Code change | M1, M8-M11, M13-M21, M23, M25-M27 (≈ 60 SQL sites + auth + triggers). The ~750 TS role checks (M2-M4, M22, M24) keep their meaning. | All of the above **plus** a review of every one of the ~750 TS checks and 102 SQL lines for widening. |
| Access expansion | None by construction: each request has exactly today's single-role power. | Systematic: precedence chains (M4), negative checks (M3), SoD collapse (M5, M6), exclusion filters (M14), "area MedRep" pickers (M15). |
| Least privilege | Yes; the person consciously works as one role. | No. |
| Audit clarity | Each change logged with the role in force (after M23). | Ambiguous which hat was used. |
| UX | Role picker / switch (design open decision 3). | Merged menus; no switching. |
| Residual risks | (a) SoD across a switch (M5, M6) — needs data rules; (b) person-wide data (own orders, notifications, reports_to scope) visible in every role; (c) several tabs share one cookie: a switch in one tab changes the others mid-task; (d) stale grants if not re-validated per request. | All of the left, plus widening. |

Recommendation:

1. Adopt the **session-scoped active role**: `session.role NOT NULL` for new sessions; `whoIs` joins the current grant
   (`ended_at is null`, account active) and returns null if the grant is gone. Switching role = **new session token**
   (rotate the cookie) and an activity line; require password (and two-step) again to switch into `admin` or `ceo`.
2. Make the client declare the role it expects (header) and refuse with 409 when it differs from the session's, to
   handle multi-tab switches.
3. Add explicit SoD rules that today depend on disjoint roles: `sales_order.approved_by` ≠ `raised_by` and ≠ `medrep_id`;
   `pay_change.decided_by` ≠ `asked_by` and ≠ `person_id`; an incompatible-pairs table checked by a trigger on
   `account_role` (at least management × medrep/team_lead/manager/online, hr × ceo, admin × anything the business owner decides).
4. Replace role-based set queries with a single view (e.g. `person_role_now(person_id, role)`) and move triggers
   (§5.4) and the "area MedRep" pickers to seat-based logic.
5. Replace `p.role not in ('admin','ceo')` payroll/HR exclusions with an employee attribute.
6. Keep `person.role` as a read-only compatibility column (= primary role) only during the transition, and make an
   integrity check prove `person.role` ∈ current grants.

---

## 8. Findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| AUTHZ-01 | High | **The Admin is an unrestricted superuser and can complete two-person controls alone.** By viewing then acting (own password only) the Admin gets the full role of any account, including CEO (pay approvals, payroll release) and HR (org chart, approver settings). Admin can also reset the CEO's or another Admin's password (`resetPassword` has no top-role guard). Since 1 Dec the Admin also reads pay/personal records while only *looking*. Everything is logged, nothing is prevented. | `src/app.ts:696-783`; `src/hr/approvals.ts:22,142,198`; `src/org/service.ts:1217-1245`; `src/http.ts:122-125` vs comment `src/hr/routes.ts:119-122` |
| AUTHZ-02 | Medium | **Stale role after a seat ends.** `projectOrg` only touches people who hold a seat today (`people` query `src/org/service.ts:218`, `if (!seat) continue` `:285-286`). Ending someone's seat without a new one (end cover/holding, move out) leaves their last role (e.g. `finance`) and all its API access in place while they stay `active`. | `src/org/service.ts:194,218,285-286` |
| AUTHZ-03 | Medium | **HR can deactivate the Admin.** `personLeaves` protects only the CEO (`person.role === "ceo" && me.role !== "ceo"`); HR (via `/api/hr/people/:id/leave` with `HR_WRITE_ROLES`) can mark the only Admin as left, deleting its sessions. `ensureFirstAdmin` will not recreate an Admin because `person` is not empty. | `src/org/service.ts:1169-1185`; `src/hr/people.ts:864`; `src/first-admin.ts:19-20` |
| AUTHZ-04 | Medium | **Desk shared password: weak attribution.** One company-wide password opens a session *as a real person* (lead seat holder); changes are logged with that person's id; order actions are re-attributed to another person (`deskStandIn`). `session` rows are hard-deleted at sign-out and `activity_log.session_id` has no foreign key, so later one cannot tell a desk-screen action from the individual's own. Desk sessions also bypass the "password pending" check. | `src/app.ts:414-460`; `src/desks/service.ts:245-257`; `src/http.ts:95-99`; `src/auth/sessions.ts:67-69,172`; `migrations/0187_acting_and_activity_log.sql:17` |
| AUTHZ-05 | Medium | **Viewing as someone grants the target's whole role (read).** A team lead may view anyone in a box they lead, whatever that person's role; the view session carries the target's role. A lead box containing an office seat (HR, Finance, Management) lets the lead read that department's screens; only listed pay/personal paths are shut. The CEO can likewise read the Admin panel by viewing the Admin. | `src/app.ts:700-716`; `src/auth/sessions.ts:218-245`; `src/hr/routes.ts:124-146` |
| AUTHZ-06 | Medium | **Role logic hidden in database triggers/functions.** Bell notifications to all `role='finance'`/`'dispatch'` people, `person_works`, and `order_seat`'s `role='online'` exclusion live in SQL functions. They are invisible to TypeScript searches and will silently misbehave when role storage changes. | `migrations/0024_dispatch_and_bell.sql:62,68` (trigger `0023_step_times.sql:53`); `migrations/0163_seat_office_or_field.sql:53`; `migrations/0186_follow_the_map.sql:33,51` |
| AUTHZ-07 | Medium | **Separation of duties is implicit.** No rule stops an order's raiser from approving it, or the CEO from approving his own pay change; it holds only because roles are single and disjoint. Any multi-role model breaks it (M5, M6). | `src/orders/rules.ts:74,79,179-183`; `src/hr/approvals.ts:138-160` |
| AUTHZ-08 | Low | **Workspace in the session is not enforced.** Checked once at sign-in, stored, never read for authorization; "Books" sign-in gives the role's full API. | `src/app.ts:510-521`; `src/auth/sessions.ts:142,228`; `src/auth/workspaces.ts:1-5` |
| AUTHZ-09 | Low | **`addPerson` has no CEO/Admin guard of its own.** It inserts `role = seat.module`; only the sign-up callback refuses top modules. A future caller (or a script) can mint a CEO/Admin through a seat. | `src/org/service.ts:716-790`; `src/account/sign-up.ts:39,240-242`; scripts `onboard-company.ts:24`, `align-companies.ts:48` |
| AUTHZ-10 | Low | **Role list kept in many places; web drift.** 5 + 4 check-constraint copies, `roles.ts`, 75 module lists, web copies; web `TRAIL_ROLES` includes `admin`, API does not; `manager` label differs. | §2.2, §2.3 (D2-D5) |
| AUTHZ-11 | Low | **Fail-open approver scope.** `person.approves = null` means "every division"; a new Management person approves everything until HR narrows it. | `src/orders/service.ts:149-152`; `src/org/approvers.ts:103-116` |
| AUTHZ-12 | Low | **Audit lacks the role in force; role grants have no history.** `activity_log` stores doer/through/session only; role changes by `projectOrg` leave no record. | `migrations/0187_acting_and_activity_log.sql:9-24`; `src/org/service.ts:300-305` |
| AUTHZ-13 | Low | **Implicit second role from channel (`officeMedrep`) applied inconsistently.** `may()` grants Online powers; order scope uses `role === "online"` only. | `src/http.ts:112-116`; `src/orders/service.ts:165-171`; `src/online/desk.ts:17` |
| AUTHZ-14 | Info | **Login ID is a seat pointer.** `personOfSeatLogin` signs in "whoever holds the seat today"; when a seat changes hands the login ID moves with it (password stays personal). | `src/org/service.ts:136-151`; `src/app.ts:479-489` |
| AUTHZ-15 | Info | **Desk wrong-password counter is per process memory**, so it resets on restart and is not shared between instances. | `src/app.ts:412-436` |

---

## 9. Read-only SQL to verify on live

All statements are `select`-only. They return ids, roles and counts — no names, emails or pay. Run inside
`begin transaction read only; … rollback;`.

```sql
-- V1. Role constraints as installed
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conname in ('person_role_check','seat_module_check','seat_request_module_check','session_desk_check',
                  'desk_shift_desk_check','order_assignment_desk_check')
order by 1, 2;

-- V2. Role distribution
select role, active, count(*) from person group by role, active order by role, active;

-- V3. person.role differs from the main seat's module (projectOrg drift; top roles excluded)
with today as (select (now() at time zone 'Asia/Manila')::date d),
main as (
  select distinct on (h.person_id) h.person_id, s.module
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, m.module
from person p join main m on m.person_id = p.id
where p.active and p.role <> m.module and p.role not in ('ceo','admin') and m.module not in ('ceo','admin');

-- V4. Active people with a working role but no current seat (AUTHZ-02)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select p.role, count(*) as people
from person p, today
where p.active and p.role not in ('ceo','admin')
  and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active
                  where h.person_id = p.id and h.kind = 'holder'
                    and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d))
group by p.role order by 2 desc;

-- V5. People holding seats of different modules today (multi-role candidates)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select h.person_id, array_agg(distinct s.module order by s.module) as modules
from seat_holder h join seat s on s.id = h.seat_id and s.active, today
where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
group by h.person_id having count(distinct s.module) > 1;

-- V6. Possible duplicate person rows used as "second accounts" (counts only)
select count(*) as names_with_more_than_one_active_row
from (select lower(trim(name)) from person where active group by 1 having count(*) > 1) x;

-- V7. Live sessions by role, workspace, desk, viewing, acting
select p.role, s.workspace, s.desk, (s.viewed_by is not null) as viewing,
       (s.acting_since is not null) as acting, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now()
group by 1,2,3,4,5 order by 1,2;

-- V8. Sessions whose workspace does not belong to the person's role
select s.workspace, p.role, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now() and s.workspace is not null
  and not (s.workspace = case p.role when 'medrep' then 'sales' when 'team_lead' then 'leads'
        when 'manager' then 'heads' when 'staff' then 'office' else p.role end
       or (s.workspace = 'books' and p.role in ('finance','ceo','admin')))
group by 1,2;

-- V9. Management approver scope (null = all divisions, AUTHZ-11)
select (approves is null) as approves_all, cardinality(approves) as n_divisions, count(*)
from person where active and role = 'management' group by 1,2;

-- V10. Self-approval evidence (AUTHZ-07)
select count(*) filter (where approved_by = raised_by)  as approved_own_raised,
       count(*) filter (where approved_by = medrep_id)  as approved_own_sale
from sales_order where approved_by is not null;
select count(*) as pay_changes_decided_on_own_pay from pay_change where decided_by = person_id;
select count(*) as pay_changes_decided_by_asker  from pay_change where decided_by = asked_by;

-- V11. Top accounts and who holds them (ids only)
select id, role, active from person where role in ('ceo','admin','hr') order by role, id;

-- V12. Admin acting / viewing volume in the activity log (last 30 days)
select kind, count(*) from activity_log
where at > now() - interval '30 days' and kind in ('act_start','act_end','act_refused','look_start','look_end')
group by kind;
select count(*) as changes_through_another_account
from activity_log where at > now() - interval '30 days' and kind = 'change' and through_id is not null;

-- V13. Activity lines whose session row no longer exists (AUTHZ-04 attribution loss)
select count(*) from activity_log a
where a.session_id is not null and not exists (select 1 from session s where s.id = a.session_id);

-- V14. Database functions that read a role (AUTHZ-06)
select n.nspname, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog','information_schema')
  and p.prosrc ~* '\m(p|person|q|b|dp)\.role\M|\mrole\s*(=|in|<>)'
order by 1,2;
select tgrelid::regclass, tgname, tgfoid::regproc from pg_trigger
where not tgisinternal and tgname in ('order_step_moved','order_seat','order_status_since');

-- V15. IAM foundation on staging (Observed / Unverified)
select table_schema, table_name from information_schema.tables where table_schema = 'iam' order by 2;
select table_name, column_name, data_type, is_nullable from information_schema.columns
where table_schema = 'iam' order by table_name, ordinal_position;
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint
where connamespace = 'iam'::regnamespace order by 1, 2;
-- Only after V15 confirms the columns (names below are the design's, not verified):
-- select count(*) from person p where p.active and not exists (select 1 from iam.account a where a.person_id = p.id);
-- select a.person_id, count(*) from iam.account_role r join iam.account a on a.id = r.account_id
--   where r.ended_at is null group by 1 having count(*) > 1;
-- select count(*) from iam.account_role r join iam.account a on a.id = r.account_id join person p on p.id = a.person_id
--   where r.ended_at is null and r.role <> p.role;   -- grants that differ from today's person.role
```

---

## 10. Unresolved questions

1. Does Hono's `app.use("/api/hr/people/*", …)` also match the bare list path `/api/hr/people` (and the same for the other
   15 `privateShut` paths, `src/hr/routes.ts:124-146`)? If not, list endpoints are open to viewers. Needs a test.
2. Is the Admin meant to complete CEO and HR approvals by acting (AUTHZ-01), or should acting be refused for
   decisions reserved to a role (pay, approver settings)?
3. Should `personLeaves` protect Admin accounts as it protects the CEO (AUTHZ-03)?
4. Staging `iam` schema: exact columns, constraints, whether `iam.role` is seeded with the 13 codes, whether
   `account_login_alias` replaces `seat.login`, and what "blocked" means (no code reads it, or a feature flag). The
   design doc names tables in `public`, not `iam`.
5. Which role pairs are incompatible (design open decision 4)? At minimum management × seller roles and hr × ceo.
6. Should a role switch need a password again (design open decision 3), at least into `admin`/`ceo`?
7. Notifications: should a person see bells for roles not active in the current session?
8. Do any people today hold two `person` rows to cover two jobs (V6)? If so, how are they merged (history, payroll,
   orders credited)?
9. Is `manager` still a live role on production seats (V2/V3), or can it be retired from the constraint and Zod enum?
10. Is the workspace meant to restrict access (AUTHZ-08), or is it only the landing page?


---

<!-- ===== 05-MULTI-COMPANY-ARCHITECTURE.md ===== -->

# 05 · Multi-company architecture (Bishnoi One)

Read-only audit. Source: exported production snapshot `origin/main` at commit
`e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5` (read from `C:\tmp\audit-main`). All `file:line` refs are
relative to that tree; `api/` means `apps/api/`. Nothing was run against any database. No secret,
connection string or env value is quoted; env variables are named only.

Evidence labels: **Code** = read in source at the given line. **Observed** = live state as stated in
the audit brief (not re-checked here). **Inferred** = reasoning from code, to be confirmed with the
SQL in section 13. **Doc claim** = written in docs, not proven.

---

## 1. Summary

- The server runs in one of two modes picked by `COMPANIES` (`api/src/server.ts:311`). Without it:
  one database, one app, no company context. With `COMPANIES=on`: a registry database
  (`bishnoi_control`), one Postgres database per company (home = the server's own `DATABASE_URL`
  database, every other one `co_<OrgID>`), one Hono app instance per company, and a front router that
  picks the company per request (`api/src/companies/router.ts:135-183`).
- Isolation is **database-per-tenant**: every company app is built with its own `Database` handle
  (`api/src/server.ts:335-342`), so ordinary query code never names a company. A small
  `AsyncLocalStorage` (`api/src/companies/context.ts:208-227`) carries the company's *identity*
  (Org ID, name, code, login domain, home flag) for the few things outside the database (login domain,
  in-memory cache keys, labels, home-only work).
- The design is sound for its core purpose (a session or row of one company cannot be read through
  another company's app). The real risks are at the edges: the control panel is a single
  password-only key to every company; the "together" HR alignment contradicts the "one company per
  database" model and is silently undone by the HR form; a `'2mg'` sentinel inside GPI's database
  points at 2MG's tax profile row; anything run without a company context behaves as the home company;
  migrations have no lock and the connection budget grows with every company.

---

## 2. Deployment topology

```mermaid
flowchart LR
  subgraph Internet
    B[Browsers]
    META[Meta webhooks]
    WEB[Company websites]
    GH[GitHub Actions<br/>tender-finder robot]
  end
  subgraph Coolify["Coolify server (bishnoi-one)"]
    NGINX["crmnew-web (nginx :80)<br/>/api/* and /webhooks/* proxied"]
    API["crmnew-api (Node :4100)<br/>ONE container (doc: channel jobs not shared)"]
    subgraph PG["crmnew-db (Postgres 17)"]
      HOME[("postgres<br/>home company 2MG<br/>DATABASE_URL")]
      GPI[("co_749607<br/>GPI")]
      CTRL[("bishnoi_control<br/>registry + panel logins")]
    end
  end
  S3[(S3-compatible bucket<br/>STORAGE_DRIVER=s3<br/>one bucket, no company prefix)]
  B --> NGINX
  META --> NGINX
  WEB --> NGINX
  GH --> NGINX
  NGINX --> API
  API -- "pool max DATABASE_POOL (default 10)" --> HOME
  API -- "pool max DATABASE_POOL" --> GPI
  API -- "pool max DATABASE_POOL" --> CTRL
  API --> S3
  subgraph Staging["Staging (Observed: restored copies)"]
    SAPI[staging API]
    SPG[("bishnoi_staging / co_749607 / bishnoi_control")]
  end
  SAPI --> SPG
```

- Topology per `docs/DEPLOY-COOLIFY.md:1-13` (Doc claim) and `apps/web/docker/nginx.conf.template:19,35`
  (Code: `/api/` and `/webhooks/` locations, no restriction on `/api/control`).
- Database names: `co_` + Org ID made at `api/src/companies/registry.ts:94-97`; control DB name
  `bishnoi_control` at `registry.ts:101-102` unless `CONTROL_DATABASE_URL` is set (`registry.ts:84,100`).
- Staging holds a database named `co_749607` too (Observed), so staging and production cannot share
  one Postgres server without a name clash; they are separate instances (Inferred).
- `docs/DEPLOY-COOLIFY.md` says nothing of `COMPANIES`, `CONTROL_DATABASE_URL`, `HOME_COMPANY_*`, or of
  backing up the extra databases; its backup step (`DEPLOY-COOLIFY.md:21`) is written for one
  database (see MC-18).

---

## 3. Company registry schema (`bishnoi_control`)

Migrations: `api/migrations-control/0001_companies.sql`, `0002_no_phone_code.sql`, applied by the same
runner as company DBs (`api/src/db/migrate.ts:244-275`, dir `CONTROL_DIR` at `migrate.ts:221`) from
`openCompanies` (`registry.ts:187`). Tracking table `schema_migration(name pk, applied_at)` in each DB
(`migrate.ts:245-247`).

### 3.1 `company` (`0001_companies.sql:5-22`)

```sql
create table company (
  id bigint generated always as identity primary key,
  org_id text not null unique check (org_id ~ '^[1-9][0-9]{5}$'),
  name text not null check (length(btrim(name)) between 1 and 120),
  code text not null unique check (code ~ '^[A-Z0-9]{2,8}$'),
  login_domain text not null unique
    check (login_domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  database text unique,
  paused_at timestamptz,
  paused_reason text,
  created_at timestamptz not null default now()
);
```

| Column | Meaning | Notes |
|---|---|---|
| `id` | surrogate, identity | used only for FKs from `control_event` |
| `org_id` | public tenant id, 6 random digits | `freshOrgId` (`registry.ts:164-171`): `randomInt(100000, 1000000)`, retried up to 100 times against `company` only |
| `code` | short code for documents (2MG, GPI) | upper-cased in code (`registry.ts:315`) |
| `login_domain` | the e-mail domain the company's people type | unique; free-mail domains refused in code (`registry.ts:61,260`) |
| `database` | `NULL` = the server's own DB (home); else DB name | `unique` allows **many NULLs** (MC-10). Code validates `^co[_-][1-9][0-9]{5}$` only when *creating* (`registry.ts:55,87`), never when opening an existing row |
| `paused_at/paused_reason` | pause switch | enforced only in the router (`router.ts:168`) |

No column records the Postgres server/host, schema version, or a soft "archived" state. There is no
DB-level link between `org_id` and `database` (the name `co_<org_id>` is a convention, `registry.ts:95`).

### 3.2 `control_person`, `control_session`, `control_event` (`0001_companies.sql:24-60`)

```sql
create table control_person (
  id bigint generated always as identity primary key,
  login_id text not null unique check (login_id ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  password_hash text not null,
  totp_sealed text not null,          -- made nullable and wiped by 0002
  totp_step bigint,
  active boolean not null default false,
  failed_tries integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz
);
create table control_session (
  id bigint generated always as identity primary key,
  token_hash text not null unique,
  person_id bigint not null references control_person (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table control_event (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id bigint references control_person (id),
  company_id bigint references company (id),
  what text not null,
  detail jsonb not null default '{}'
);
create index control_event_company on control_event (company_id, at desc);
```

`0002_no_phone_code.sql:5-7`:

```sql
alter table control_person alter column totp_sealed drop not null;
update control_person set totp_sealed = null, totp_step = null;
```

Notes: no index on `control_session(expires_at)` or `(person_id)`; expired control sessions are never
deleted (only on logout, `control-routes.ts:197`). `control_event.detail` stores the company login
e-mail on add/change (`registry.ts:349,387,430`): personal data in an append-only table.

---

## 4. Company identifiers

| Identifier | Where | Scope | Ref |
|---|---|---|---|
| Org ID (6 digits, random) | `company.org_id` | global (registry) | `0001_companies.sql:8`, `registry.ts:164-171` |
| Database name `co_<OrgID>` | `company.database` | global (Postgres server) | `registry.ts:94-97`; local PGlite uses `co-<OrgID>` folders (`registry.ts:113-115`) |
| Company code (2MG, GPI) | `company.code` | global, mutable from panel | `registry.ts:356-389` |
| Login domain | `company.login_domain` | global, mutable (changes with the admin login ID) | `registry.ts:366,382` |
| `'2mg'`/`'gpi'` in-row codes | `employee.company`, `sales_order.invoice_from`, `invoice.invoice_from`, `bir_*`, `book_doc.company`, `hr_document.company` | **inside each DB**; since 26 Nov `'2mg'` means "this company" (`OWN`) | `api/src/companies.ts:1-15`, `migrations/0037...:19`, `0159_company_codes.sql:15-17`, `0167_bir_foundation.sql:8,62,117,135,137` |
| Home flag | `CompanyRef.home` = `database IS NULL` | derived | `registry.ts:141-147` |

---

## 5. Request routing and company context

### 5.1 Per-request context propagation

- `CompanyRef` held in `AsyncLocalStorage` `current` (`context.ts:208`); `asCompany(ref, work)` =
  `current.run` (`context.ts:227`).
- Every company request is answered as `asCompany(one.ref, () => one.app.fetch(request))`
  (`router.ts:118-119`).
- Start-up work, the quarter-hour tick and channel timers run inside `asCompany`
  (`server.ts:335-342`, `346-350`); timers created inside `current.run` keep the context (Node ALS
  semantics; comment at `server.ts:338-339`).
- A second ALS (`counter`, `api/src/db/index.ts:120`) counts queries and holds a per-request memo
  (`db/index.ts:145-153`), entered per request by `app.ts:132`.
- Readers of the context: `loginDomain()` (`context.ts:230-231`), `companyKey()` for in-memory caches
  (`context.ts:234-237`), `isHomeCompany()` (`context.ts:241`), `ownCompanyName()/Code()`,
  `homeInvoiceSeries()` (`context.ts:247-252`). Fallbacks when there is no context: domain from
  `LOGIN_DOMAIN`, name "2MG Inc.", **home = true** (see MC-05).

### 5.2 Routing precedence (`router.ts:135-183`)

1. `/api/control/*` → control panel app, no company (`router.ts:115`).
2. `POST /webhooks/messenger` → every company that connected one of the pages in the body, else home
   (`router.ts:123-133`; page owners read from every company DB, cached 60 s, `router.ts:56-86`).
3. `/webhooks/store/<OrgID>` → that company, else home (`router.ts:140-142`).
4. Any other `/webhooks/*` (tender finder) → home (`router.ts:143`).
5. `POST /api/auth/login` and `POST /api/auth/sign-up` with an e-mail containing `@` in a JSON body
   ≤16 KB (`router.ts:39-47,144-154`):
   - login: `list.byLoginEmail(email)` — **queries `person` in every running company DB**, the
     domain's own company first, then registry order (`registry.ts:291-299`);
   - then `list.byDomain(domain)` (`registry.ts:287`);
   - registry company with that domain but broken → 503 (`router.ts:152-153`).
6. `/api/public/*`, `/api/auth/welcome*` with `?org=<OrgID>` → that company (`router.ts:155-162`).
7. Otherwise the `org` cookie (`router.ts:137,163-167`), else **home**.
8. Paused company → 403 except webhooks (`router.ts:168-169`).
9. After a 200 from `/api/auth/login`, `/api/auth/login/code` or `/api/auth/desk`, the router sets
   `org=<OrgID>; Path=/; Max-Age=1y; HttpOnly; SameSite=Lax[; Secure]` (`router.ts:173-180`).

There is **no host-based routing** (no `Host` header read anywhere in `router.ts`); all companies share
one origin, one `sid` cookie name and one `org` cookie.

```mermaid
sequenceDiagram
  autonumber
  participant Br as Browser
  participant NG as nginx (crmnew-web)
  participant R as companyRouter (router.ts)
  participant REG as CompanyList (registry.ts)
  participant DBs as All company DBs
  participant App as Company app (app.ts, own Database)
  participant DB as That company's DB
  Br->>NG: POST /api/auth/login {email, password} (cookies sid, org)
  NG->>R: proxied
  R->>R: typedEmail(): clone body, read email (<=16 KB)
  alt email has a domain
    R->>REG: byLoginEmail(email)
    REG->>DBs: select 1 from person where lower(email)=? and active (each DB in turn)
    DBs-->>REG: first hit (domain's company asked first)
    R->>REG: else byDomain(domain)
  else bare login id ("hos1")
    R->>R: org cookie company, else HOME
  end
  R->>R: paused? -> 403
  R->>App: asCompany(ref) { app.fetch(request) }
  App->>DB: seat login / person lookup, password guard, insert session(token_hash)
  App-->>R: 200 + Set-Cookie sid (Path=/), sid_more, dev_<personId>
  R-->>Br: + Set-Cookie org=<OrgID> (1 year)
  Note over Br,DB: Later requests: org cookie picks the company; sid is looked up only in that DB (sha256 hash)
```

### 5.3 Sessions per company

- Session cookie `sid`, `Path=/` (`api/src/auth/sessions.ts:14`, `app.ts:387-393`); token = 32 random
  bytes (`sessions.ts:44`); stored as SHA-256 (`sessions.ts:32,46`); looked up in the chosen
  company's DB only (`sessions.ts:115-167`).
- **Replay of A's session on B**: changing `org` to B sends A's token to B's DB, where its hash is
  unknown → signed out. The tests assert it (`companies.test.ts:141`). No cryptographic binding to the
  Org ID exists in the session row; isolation rests on separate tables. Restored copies (staging) do
  carry production session rows, so a production token is also valid against a staging copy until it
  expires (MC-02).
- Multi-account across companies: `sid_more` holds `<OrgID>~<token>` entries (`app.ts:303-324`); a
  kept session of another company is checked/ended through `otherCompanies()`, which re-enters that
  company's context and DB (`router.ts:102-112`, `context.ts:215-224`, `app.ts:331-336`).
- Device cookie `dev_<personId>` (`api/src/auth/guard.ts:21`, set `app.ts:289-296`, read `app.ts:503`)
  is **not** company-scoped (MC-13).
- Control panel cookie `bo_control`, `Path=/api/control`, `SameSite=Strict`, 12 h
  (`control-routes.ts:22-23,80-86`).

---

## 6. Connection management

- `openDatabase({url})` → one `postgres-js` pool per DB: `max = Number(DATABASE_POOL ?? 10)`,
  `idle_timeout 120 s`, `connect_timeout 15 s`, `max_lifetime 30 min`, `prepare` off behind a pooler
  (`db/index.ts:191-202`).
- Pools are cached per DB name for the process lifetime (`registry.ts:64-75,85`); never closed (not
  on pause, not on failure).
- The control DB gets its own pool (`registry.ts:99-103`), not via the cache.
- `CREATE DATABASE` and `pg_database` checks run on the **home** pool (`registry.ts:86-91`), so the
  application role needs `CREATEDB` (or superuser).
- Worst-case connections from one API process = `(companies + 1) × DATABASE_POOL` → 30 today at the
  default, plus any script (`align-companies.ts`, `onboard-company.ts`) run against live at the same
  time, plus staging if it shares the server (Inferred no). With Postgres' default
  `max_connections = 100` this caps at about 8 companies at pool 10 before exhaustion (MC-07).
- PGlite (local only) is single-process per folder; production refuses to start without
  `DATABASE_URL` (`db/index.ts:204-205`).

---

## 7. Company creation and initialisation

`POST /api/control/companies` (`control-routes.ts:234-253`) → `list.add` (`registry.ts:313-352`):

1. Validate name/code/login e-mail; domain unique, no free-mail domain (`registry.ts:246-268`).
2. `freshOrgId` (`registry.ts:322`).
3. `places.make` → `CREATE DATABASE "co_<OrgID>"` if missing (`registry.ts:86-97`).
4. `migrate(db)` — the full company migration chain, which seeds 2MG's details via old migration 0017;
   immediately overwritten with blank details (`registry.ts:325-332`, `context.ts:255-267`).
5. In `asCompany(ref)`: `makeFirstAdmin(db, login, freshPassword())` (refuses if any person exists),
   `ensureCompanyTree`, optional `copyStock` from another company (`registry.ts:336-342`;
   `api/src/first-admin.ts:13-40,48-...`; `copy-stock.ts:13-18`).
6. Only then `insert into company (...)` in the control DB and a `control_event` (`registry.ts:344-349`).
7. `start(row)` → `readyCompany` (migrate again, data steps, tree, scores) and the company's own app
   (`registry.ts:202-210`, `server.ts:335-342`).
8. The one-time admin password is returned in the HTTP response (`control-routes.ts:246-252`).

Not atomic across the two databases (MC-11): a failure after step 3 leaves an orphan `co_` database
the registry does not know.

Home company on first registry start: inserted from `HOME_COMPANY_NAME`/`HOME_COMPANY_CODE`/
`LOGIN_DOMAIN` with `database = null` (`server.ts:328-334`, `registry.ts:189-196`); its admin login set
once from `HOME_COMPANY_LOGIN` (`registry.ts:437-441`). Home-only on every start: `makeFirstAdmin`
from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, tender cleanup, demo seeding when `SEED_DEMO=1`
(`start.ts:358-394`).

---

## 8. Migrations across all company databases

- Order at start: control DB first (`registry.ts:187`), then every company in `order by id`
  (`registry.ts:212,216-225`) — home is id 1 in practice; each `readyCompany` runs to completion
  before the next (`start.ts:349-402`), and the HTTP server listens only after all
  (`server.ts:351-353`).
- Each migration file runs in its own transaction and is recorded in `schema_migration`
  (`migrate.ts:262-273`); renamed files are mapped (`migrate.ts:226-252`).
- **No advisory lock**: two processes migrating one DB (API restart overlapping a script that calls
  `openCompanies`, e.g. `scripts/align-companies.ts:74`) can both try the same file (MC-08).
- Failure handling: home failure throws and the process exits (`registry.ts:221`); another company's
  failure is caught, put in `broken`, logged, and its users get 503 (`registry.ts:217-224`,
  `router.ts:152-165`). A broken company is **never retried** until the next process start, gets no
  tick and no channel jobs.
- After schema migrations, `runDataSteps` runs one-time data changes on **every** company DB
  (`start.ts:365`, `api/src/db/data-steps.ts:19-86,89-112`); some are company-specific by intent but
  gate on data, not on the company context (MC-09).

---

## 9. Background work per company

| Job | Where scheduled | Companies | Ref |
|---|---|---|---|
| `companyTick` (org projection, score lock, end open days, planner analyse, automations) every 15 min | `server.ts:346-350` | every running, **non-paused** company, inside `asCompany` | `start.ts:405-411` |
| Channel jobs (Messenger pull, mailbox pull, website push, catalog push, inbox cleanup) | `server.ts:340` per company at start | every running company; skipped while paused (`working()`), off with `CHANNEL_JOBS=off` | `api/src/online/inbox.ts:318-363` |
| Messenger webhook | router fan-out | companies that connected the page; unknown pages kept at home only (`messenger.ts:105`) | `router.ts:123-133` |
| Website webhooks | `/webhooks/store/<OrgID>`; home keeps `/webhooks/store/2mg` | per company | `router.ts:140-142`, `online/inbox.ts:248` |
| Tender finder webhook, robot leftovers | home only | `router.ts:143`, `start.ts:359-362` |
| Keep-awake | process; hits `/api/me` with no cookie → home | `api/src/keep-awake.ts:43-60` |
| Automations (`automations/daily.ts`) | inside the tick, per company | `start.ts:340-346` |

No live Zoho API integration exists in `api/src` (Zoho data comes in through `scripts/import-zoho*.ts`,
which target `DATABASE_URL`, falling back to `.env.live`'s `DATABASE_URL`:
`scripts/zoho-files.ts:106-118`), so Zoho is effectively home-only and script-driven (MC-05).

Server-wide (not per company) secrets/config: `SECRETS_KEY` seals every company's page tokens and
mailbox passwords (`api/src/online/secrets.ts:1-12`); `MESSENGER_APP_SECRET(S)`/`MESSENGER_VERIFY_TOKEN`
(`messenger.ts:63-73`); the S3 bucket (`files/store.ts:135-155`).

---

## 10. Tenant isolation analysis

### 10.1 What holds

- Each company app closes over its own `db` (`server.ts:341`); all routes use that handle. The only
  code that touches several company DBs is `registry.ts` (`byLoginEmail`, `adminOf`), `router.ts`
  (`pageOwners`), `control-routes.ts:207-215` (counts), and `otherCompanies` (session check/end).
- In-memory caches that outlive a request are keyed with `companyKey()`:
  `hr/attendance.ts:53,107-108,143`, `places/area-names.ts:19,51-74`, `portal/service.ts:230,237,264`,
  `scores/service.ts:784,792,834`, the desk lockout `app.ts:412,425`. The password guard map and other
  per-app maps live inside `createApp`/`passwordGuard(db)` (`app.ts:127`, `guard.ts:46-47`), one per
  company. `messenger.ts:134` keys by the `Database` object.
- Module-level state that is not company-keyed was reviewed and is company-neutral: transports
  (`online/email.ts:304`, `online/graph.ts:146`), static reference data (`hr/holidays.ts:35`,
  `places/*`), tender robot state (home only), test helpers (`testing/approve.ts:13`).

### 10.2 Where code could hit the wrong company

| # | Place | Risk | Ref |
|---|---|---|---|
| a | Any code run without `asCompany` (scripts, a future timer started outside `ready`) | `isHomeCompany()` true, 2MG name, `2MG-SI-` series, `LOGIN_DOMAIN` used against whatever DB it holds | `context.ts:230-252`; `first-admin.ts:48` |
| b | `'2mg'` = OWN inside GPI's DB | GPI reads the row seeded as 2MG Incorporated's BIR profile | `companies.ts:15`; `0167_bir_foundation.sql:22-25`; `bir/doc-tax.ts:56-58`; `ocr/ground.ts:469-472` |
| c | Login by bare seat ID / no cookie | sent to the home company | `router.ts:163-166`; `org/service.ts:128-133` |
| d | Same e-mail active in 2 companies | first match wins by order | `registry.ts:291-299` |
| e | Files in bucket | one global key space `folder/hh/<sha256>.<ext>`, deduplicated across companies | `files/store.ts:185-188`; LRU `files/store.ts:193-206` keyed by that key |
| f | `requestMemo` keys | not company-prefixed; safe only because the memo is per request and the cross-company calls do not memo | `db/index.ts:145-153`; keys at `scores/service.ts:102,559`, `rx/doctors.ts:118`, `kpis/invoices.ts:75` |
| g | `dev_<personId>` cookie | same name for person N of every company; one overwrites the other | `guard.ts:21`; `app.ts:289-296,503` |
| h | Data steps / demo | run on every DB; company decided by `setting.company.name` regex | `data-steps.ts:19-86`; `demo/ceo-demo.ts:95-97` |
| i | Process-global `setOtherCompanies` | last router wins (fine with one router) | `context.ts:220-223` |

---

## 11. Identifier scope

- Every company table uses `bigint generated always as identity` per database, so `person.id`,
  `employee.id`, `seat.id`, `session.id`, order/invoice ids are **per company**; the same number names
  different people in 2MG and GPI. The code acknowledges this in account keys `"<OrgID>:<personId>"`
  (`app.ts:589`) and in `companyKey` (comment `hr/attendance.ts:52`).
- Login identifiers, unique **per database only**:
  - `person_email_once on person (lower(email))` (`migrations/0001_people.sql:44`);
  - `seat_login_once on seat (lower(login)) where active and login is not null`
    (`migrations/0027_seat_logins.sql:6`); seat prefixes are generated from channel codes
    (`org/service.ts:121-125`), so `hos1` exists independently in each company;
  - employee code: `employee_code_once on employee (company, upper(employee_code))`
    (`migrations/0037_hr_people_and_joining.sql:54`);
  - `channel_account unique (kind, key)` per DB (`migrations/0015_conversations.sql:21`): the same
    Facebook page can be connected in two companies (the router then fans out to both).
- Nothing in `bishnoi_control` lists people or logins, so global uniqueness of an e-mail across
  companies is not enforced anywhere; only the router's lookup order resolves clashes.
- **2MG vs GPI inside one DB vs separate DBs.** Two models coexist:
  1. "One company per database" (26 Nov night): every row carries `OWN = '2mg'` meaning "this
     company" (`companies.ts:1-15`); the HR API forces it: `company = z.unknown().optional().transform(() => OWN)`
     (`hr/routes.ts:112-113`, used at `:583` and `:671`).
  2. "Together" alignment (27 Nov): GPI employees stay in **2MG's database** with
     `employee.company = 'gpi'` from their Employee ID (`scripts/align-companies.ts:20-24,306,323`);
     GPI's own DB holds its admin and little else (Observed brief: "test data cleared").
  The web HR form always sends `company` (`apps/web/src/hr/people.tsx:1489,1529`), so any HR edit of a
  GPI-tagged person in 2MG's DB writes `'2mg'` back (MC-03).
- Implications for a future cross-company identity (see `docs/ACCOUNTS-DESIGN.md`, plan section 36):
  an identity spanning companies needs a global key that does not exist today (candidates: a
  registry-level `account` table in `bishnoi_control` keyed by a UUID, with per-company
  `(org_id, person_id)` links). Person ids cannot be merged across DBs without remapping, and the
  same e-mail may legitimately exist in both DBs right now. Any move of GPI employees from 2MG's DB
  into `co_749607` is a data migration with id remapping (orders, seats, attendance, payroll rows
  reference `person.id`).

---

## 12. Findings

Severity: High = can expose/alter more than one company or corrupt legal/financial data;
Medium = wrong-company behaviour or outage under plausible conditions; Low = hygiene/latent.

**MC-01 · High · Control panel is a single password-only key to every company.**
`/api/control/*` is reachable on the public site (router mounts it for every host,
`router.ts:114-115`; nginx forwards all `/api/`, `nginx.conf.template:19`). The phone code was removed
(`migrations-control/0002_no_phone_code.sql:1-7`; `control-routes.ts:164-193`). A panel login can add
companies (creating databases), pause any company, and reset any company's System admin password and
read it back in the response (`control-routes.ts:279-283`, `registry.ts:414-432`). First login is made
with a setup key printed to the server log (`control-routes.ts:59-69`). Per-login lockout exists
(5 tries/15 min, `control-routes.ts:179-188`) but no IP limit, no MFA, no network restriction.
Fix: restore TOTP or WebAuthn, restrict `/api/control` at nginx (IP allow-list / separate host), and
alert on `control_event` `admin_password`.

**MC-02 · High (conditional, verify) · Restored staging copies carry live secrets' reach.**
Staging holds restored copies of all three DBs (Observed). Those copies include sealed Facebook page
tokens and mailbox passwords (opened with the server-wide `SECRETS_KEY`, `online/secrets.ts:1-12`),
live `session` rows, password hashes and bucket keys. If staging runs with the same `SECRETS_KEY` and
`CHANNEL_JOBS` not `off`, its channel jobs (`server.ts:340`, `online/inbox.ts:318-363`) pull real
mailboxes and pages and its automations run on copies of real data; with the same bucket credentials it
reads production files. A production `sid` is also valid against the staging copy. Fix: on restore,
purge `session`, `control_session`, deactivate `channel_account`, set `CHANNEL_JOBS=off` and a
different `SECRETS_KEY`/bucket on staging.

**MC-03 · High · The employer tag of "together" mode is undone by the HR form.**
`align-companies.ts:306,323` writes `employee.company = 'gpi'` in 2MG's DB; `hr/routes.ts:113`
transforms any supplied `company` to `OWN ('2mg')`, and the web form always supplies it
(`apps/web/src/hr/people.tsx:1529`). Every HR save of a GPI employee silently flips them to 2MG, with
payroll/letterhead consequences (`migrations/0160_hr_documents.sql:18`). Decide one model; until then,
make the route keep the stored value when the field is unchanged.

**MC-04 · Medium · `OWN = '2mg'` in GPI's database reads 2MG's BIR profile row.**
Migration 0167 seeds both `('2mg','2MG Incorporated',...)` and `('gpi','Getmeds Philippines Incorporated',...)`
into **every** company DB (`0167_bir_foundation.sql:22-25`). Code always reads
`where company = ${OWN}` (`bir/doc-tax.ts:56-58`, `ocr/ground.ts:469-472`), so in `co_749607` GPI's
TIN/TAMP flag come from the row labelled 2MG Incorporated (and `ocr/ground.ts:472` falls back to a
hard-coded TIN when blank). Same pattern for `finance_account_map` (`0167:62-91`) and the invoice
counter `invoice:2mg` (`finance/service.ts:351-354`). Fix: one profile row per DB keyed by a constant
`'own'`, or rename GPI's row, and drop the hard-coded fallback.

**MC-05 · Medium · No company context means "home company".**
`isHomeCompany()` returns true, `ownCompanyName()` "2MG Inc.", `homeInvoiceSeries()` "2MG-SI-" when
the ALS is empty (`context.ts:241-252`); `ensureCompanyTree` defaults to "2MG Inc." (`first-admin.ts:48`).
Any script pointed at `co_749607` without `asCompany` (most scripts use `openTarget`, which also falls
back to `.env.live`'s `DATABASE_URL`, `scripts/zoho-files.ts:106-118`) acts as 2MG on GPI's data.
Fix: fail closed when `COMPANIES=on` and no context; make scripts take an Org ID.

**MC-06 · Medium · Login routing ambiguity and fan-out.**
`byLoginEmail` probes `person` in every running DB on every e-mail login (`registry.ts:291-299`,
`router.ts:150`) with no router-level rate limit: N queries per attempt, and a timing oracle for
"exists in some company". Same active e-mail in two DBs → domain's company, else registry order.
Bare seat IDs (`hos1`) go to the `org` cookie's company or home (`router.ts:163-166`) though seat IDs
repeat across companies. Fix: a registry-level login directory (unique e-mail → Org ID) or require the
domain.

**MC-07 · Medium · Connection budget grows linearly with companies.**
One pool of `DATABASE_POOL` (default 10) per company plus one for control (`db/index.ts:195-201`,
`registry.ts:85,100-102`), never closed, plus scripts. Exceeding `max_connections` fails sign-ins for
all companies at once. Fix: lower per-company pool, PgBouncer, or `max` = budget / companies.

**MC-08 · Medium · Start-up migrations: no lock, serial, partial failure handling.**
`migrate()` has no `pg_advisory_lock` (`migrate.ts:244-275`); live scripts call `openCompanies`
(→ `migrate`) while the API runs (`align-companies.ts:74`). All companies migrate serially before
`serve()` (`server.ts:324-353`), so one slow company delays every company. Home failure exits; other
failures leave the company `broken` until restart with no retry (`registry.ts:198-225`).

**MC-09 · Medium · Data steps run on every company and decide by data.**
`runDataSteps` runs on every DB (`start.ts:365`); `hq-phase1` deletes boxes/people by name
(`data-steps.ts:19-27`); `ceoDemo` puts demo data into any DB whose `setting.company.name` starts with
"2MG" (`demo/ceo-demo.ts:96-97`), i.e. into the **production** home company (`data-steps.ts:70-85`).
Gate company-specific steps on `companyNow().orgId` and keep demo data out of production.

**MC-10 · Medium · Registry allows several "home" companies; DB name unchecked on open.**
`database text unique` permits many NULLs (`0001_companies.sql:17`); home = `database IS NULL`
(`registry.ts:146`), first found wins (`registry.ts:226`). Names read back are opened without the
`DB_NAME` check (`registry.ts:85,203`). Add
`create unique index company_one_home on company ((database is null)) where database is null;` and a
check `database ~ '^co_[1-9][0-9]{5}$'`.

**MC-11 · Low · Company creation is not atomic; app role can create databases.**
DB created, migrated and seeded before the registry row exists (`registry.ts:322-350`): failures
leave orphan `co_` DBs. `create database` (`registry.ts:90`) needs `CREATEDB`/superuser on the role
the whole app uses.

**MC-12 · Low · One bucket key space for all companies.**
Keys `folder/hh/sha256.ext` with no Org ID (`files/store.ts:185-188`): the same bytes in two companies
share one object; per-company export, retention or offboarding cannot delete objects safely; staging
on the same bucket reads production files (MC-02). Prefix keys with the Org ID for new files.

**MC-13 · Low · `dev_<personId>` cookie collides across companies** (`guard.ts:21`, `app.ts:289-296`):
signing in to person 7 of GPI replaces person 7 of 2MG's known-device mark, weakening that person's
lockout protection. Include the Org ID in the name.

**MC-14 · Low · `requestMemo` keys are not company-scoped** (`db/index.ts:145-153`). Safe today;
latent if a GET handler ever reads another company's data through a memoised helper.

**MC-15 · Low · Pause is a router gate only.** Sessions stay valid (`registry.ts:392-400` ends none),
webhooks still write into a paused company (`router.ts:168`), and a paused company's sessions remain
visible through another company's account list (`app.ts:335-336`).

**MC-16 · Low · Control tables hygiene.** `control_session` never purged, no index on `expires_at`;
`control_event.detail` holds login e-mails forever (`registry.ts:349,387,430`).

**MC-17 · Info · Cross-company session replay is blocked** by per-DB hashed tokens
(`sessions.ts:32,115-167`; test `companies.test.ts:141-166`). Positive control.

**MC-18 · Low · Deployment doc out of date for several databases.** `DEPLOY-COOLIFY.md` has no
`COMPANIES`, `CONTROL_DATABASE_URL`, `HOME_COMPANY_*`, `DATABASE_POOL` sizing, or per-database
backup note (`DEPLOY-COOLIFY.md:21`); whether Coolify's scheduled backup includes `co_749607` and
`bishnoi_control` is unverified.

**MC-19 · Low · Silent single-company fallback.** If `COMPANIES` is ever unset on redeploy, the API
starts in single mode (`server.ts:311-318`): GPI and the panel disappear without an error and every
login goes to the home DB.

---

## 13. Read-only SQL to verify on live

Run each block on the database named. All statements are `select`/`show`; none print secrets.
Where personal data would show, the queries return hashes or counts only.

### 13.1 Server level (any DB, e.g. `postgres`)

```sql
show max_connections;
select datname, pg_size_pretty(pg_database_size(datname)) as size
  from pg_database where not datistemplate order by 1;
select datname from pg_database where datname ~ '^co_' order by 1;   -- compare with company.database
select rolname, rolsuper, rolcreatedb, rolcanlogin from pg_roles where rolname = current_user;
select datname, usename, application_name, state, count(*)
  from pg_stat_activity group by 1,2,3,4 order by 1,2;
select datname, count(*) as connections from pg_stat_activity group by 1 order by 2 desc;
```

### 13.2 `bishnoi_control`

```sql
select name, applied_at from schema_migration order by name;
select id, org_id, code, login_domain, database, paused_at is not null as paused, created_at
  from company order by id;
select count(*) filter (where database is null) as home_rows,
       count(*) filter (where database is not null and database !~ '^co_[1-9][0-9]{5}$') as odd_names
  from company;
select id, login_id, active, failed_tries, locked_until, totp_sealed is not null as has_totp,
       last_sign_in_at, created_at
  from control_person order by id;
select count(*) as sessions, count(*) filter (where expires_at < now()) as expired,
       max(created_at) as newest from control_session;
select what, count(*), max(at) from control_event group by 1 order by 3 desc;
select e.at, e.what, co.code from control_event e left join company co on co.id = e.company_id
  where e.what in ('added','changed','paused','resumed','admin_password','panel_login_made')
  order by e.at desc limit 50;
```

### 13.3 Each company DB (`postgres` and `co_749607`; staging: `bishnoi_staging`, `co_749607`)

```sql
-- schema parity: compare the two results between DBs
select count(*) as migrations, max(name) as last from schema_migration;
select name from schema_migration order by name;
select name, outcome, ran_at from data_step order by ran_at;

-- the company's own identity in its DB
select key, value->>'name' as name, updated_by is not null as saved from setting where key = 'company';
select company, registered_name, tin is not null as has_tin, is_tamp from bir_taxpayer_profile order by 1;
select company, count(*) from finance_account_map group by 1 order by 1;
select name, value from counter where name like 'invoice:%' order by 1;

-- in-row company codes (MC-03, MC-04)
select company, count(*) as employees, count(*) filter (where employee_code is not null) as with_code
  from employee group by 1 order by 1;
select company, left(upper(employee_code), 4) as prefix, count(*)
  from employee where employee_code is not null group by 1,2 order by 1,2;
select invoice_from, count(*) from sales_order group by 1 order by 1;
select invoice_from, count(*) from invoice group by 1 order by 1;
select company, count(*) from book_doc group by 1 order by 1;
select company, count(*) from hr_document group by 1 order by 1;

-- identifiers for cross-company clash checks (hashes only; compare lists between DBs offline)
select md5(lower(email)) as email_hash from person where active and email is not null order by 1;
select md5(lower(login)) as seat_login_hash from seat where active and login is not null order by 1;
select kind, md5(key) as account_hash, active from channel_account order by 1,2;

-- people and sessions
select role, active, count(*) from person group by 1,2 order by 1,2;
select count(*) as sessions, count(*) filter (where expires_at > now()) as live from session;

-- demo data present (MC-09)
select count(*) as demo_customers from customer where note like 'Demo · 1 Dec%';  -- DEMO_MARK, demo/ceo-demo.ts:28

-- files held as bucket keys vs bytes (MC-12)
select table_name from information_schema.columns
  where table_schema = 'public' and column_name = 'key' and data_type = 'text' order by 1;
```

For the clash check, the same `email_hash` or `seat_login_hash` appearing in both company outputs
confirms MC-06 in practice.

---

## 14. Unresolved questions

1. Does Coolify's scheduled backup of `crmnew-db` dump all databases (`postgres`, `co_749607`,
   `bishnoi_control`) or only the default one? Is a restore of all three, together, tested?
2. Is `CONTROL_DATABASE_URL` set in production, or is the control DB derived from `DATABASE_URL`?
3. What are `DATABASE_POOL` and `max_connections` in production and staging; does any pooler sit in
   front?
4. Staging: which `SECRETS_KEY`, `CHANNEL_JOBS`, `STORAGE_DRIVER`/bucket and `WEB_URL` does it use?
   Were `session`, `control_session`, `channel_account` neutralised after the restore?
5. Which HR model is authoritative now: GPI employees inside 2MG's DB with `employee.company = 'gpi'`
   ("together"), or GPI people in `co_749607` with `'2mg'` meaning "own"? When will they move?
6. Is GPI's BIR profile maintained on the `'2mg'` or the `'gpi'` row in `co_749607`?
7. Is the app's Postgres role a superuser? (Needed only for `create database`; a narrower role plus a
   separate provisioning role would be safer.)
8. Should `/api/control` be reachable from the public internet at all, and should MFA come back?
9. Is the production 2MG DB meant to hold the CEO demo data from the 1 Dec data steps?
10. Is there a plan for a global login directory (e-mail → Org ID) in `bishnoi_control` as part of the
    accounts redesign (`docs/ACCOUNTS-DESIGN.md`)?


---

<!-- ===== 06-HR-AND-ORGANIZATION.md ===== -->

# 06 · HR and organization: database architecture audit

Read-only audit of the production snapshot `origin/main` @ `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`
(exported to `C:\tmp\audit-main`). All paths below are relative to `apps/api/`. Nothing was run, no
database was opened, and no personal data is quoted. (One data-step file, `src/org/hq-phase1.ts`,
names real staff in its source. It is cited by line number only.)

Scope: org units, positions, seats, seat holders (holder, acting, moves), the reporting line,
employee records, the employment lifecycle, the role projection (`projectOrg`), the approval line,
history and sales credit.

---

## 1. The model in one page

| Table | Defined in | What it is | Key constraints |
|---|---|---|---|
| `org_unit` | `migrations/0026_org.sql:8-19` (+ `report_channel` in `0103:33`) | A box on the chart. `kind in ('company','business','line','team','department')`, `parent_id` self-FK, optional `channel_id`. | One company: `org_unit_one_company` (`0026:21`). Name unique per active parent (`0026:25`). `check ((kind='company') = (parent_id is null))`. **No cycle check in the database.** Code checks for cycles only in `updateUnit` (`src/org/service.ts:1382-1389`). |
| `seat` | `0026:28-48`, `+login` (`0027:4`), `+works` (`0163:32-38`) | One job inside a unit. It survives its people. `module` is the role the seat gives. `lead` marks the unit's lead. `reports_to_seat_id` is an optional side link. `area_id` is the territory. `boss_id` is **derived** (written by `projectOrg`). | `seat_area_once`: one active seat per area (`0026:54`). `seat_login_once` (`0027:6`). `seat_works_medrep` (`0163:38`). **No unique "one lead per unit" index.** That rule lives only in the code (`service.ts:667-679, 862-874`). |
| `seat_holder` | `0026:58-73`, `+move_kind` (`0156:82`) | Who sits in a seat from a day to a day. `kind in ('holder','acting')`, `starts_on`, `ends_on` (inclusive, null = open), `reason`, `by_person`, `ended_by`, `end_reason`, `move_kind in ('transfer','promotion','demotion','lateral')`. | `seat_holder_one`: `unique (seat_id) where ends_on is null and kind = 'holder'` (`0026:79`). `check (ends_on is null or ends_on >= starts_on - 1)`. A "cancelled" future holding is stored as `ends_on = starts_on - 1`. **No exclusion constraint on overlapping date ranges. No rule of one acting cover per seat.** |
| `hr_position` | `0151:20-29` | HR's list of position names. Archived, never deleted. | `unique lower(name)`. **Nothing references it by FK.** `employee.position`, `person.title` and `seat.title` are free text checked against it in code (`src/hr/people.ts:673-684`). |
| `employee` | `0037:16-52`, `+0044:8-14`, `+0151:3-16`, `+0154:58`, `+0155:39-42` | HR's record, **1:1 with `person`** (`person_id` is the PK). It holds company, code, status, classification, position, department, hire, regularized and left dates, contact details, pay, bank and government IDs, work town, second approver. | `employee_code_once (company, upper(employee_code))` (`0037:54`). `status in ('active','left')`. |
| `person` | `0001:22-41` and many later `alter`s | The login and the identity. It also carries the **projected** org facts `role`, `title`, `channel_id`, `area_id`, `reports_to`, plus `approves[]` (`0094:4`) and `schedule_id` (`0034:24`). | `person_role_check` (last in `0068:7-9`). `check (reports_to <> id)`. |
| `channel` | `0001:4-9`, `+head_id` (`0007:3`), `+division, active` (`0032`) | A sales channel. `head_id` is **derived** by `projectOrg`. | |
| `area` | `0001:13-19` | A territory of a channel with its cities. | `unique (channel_id, name)`. |
| `seat_target` / `sales_target` | `0056:5-13`, `+tlb/billed` (`0103:22-28`) | The monthly target is stored twice: on the seat and on the person. | PK `(seat_id, month)` and `(person_id, month)`. |
| `hr_event` | `0149:5-16` (kinds widened in `0156:75-78`, `0160:47-49`) | HR's change trail: free-text `what` plus `changes` jsonb. | Append-only by convention only. **No trigger** (compare `activity_log`, `0187:33-41`). |
| `place_seat`, `customer.map_seat_id` | `0182:23-33`, `0186:9` | Map places split to seats (territories). | `place_seat_open` unique open place. |

### Where the reporting line lives (the source of truth)

There are three representations:

1. **`org_unit.parent_id` plus `seat.lead` plus `seat.reports_to_seat_id`.** This is the *structural*
   truth, edited by HR (`ORG_CHANGE_ROLES = ["hr"]`, `src/org/service.ts:40`).
2. **`seat.boss_id`.** This is a *derived cache*: whom the seat reports to today, skipping vacant
   lead seats and treating an acting cover as the occupant except on a lead seat
   (`service.ts:241-267, 279-283`).
3. **`person.reports_to`.** This is also a *derived cache*. It holds the `boss_id` of the person's
   "first seat" (`service.ts:284-307`).

`projectOrg` keeps (2) and (3) in step with (1). Most readers use **(3)**: leave approvers
(`src/hr/leave.ts:91-95`), lead team trees (`src/org/scope.ts:37-50`), order visibility
(`src/orders/service.ts:136-163`), notifications (`src/notify/service.ts:56`), MR access
(`src/mr/access.ts:130-166`), and others. Unit-picked pages read (1) through `seat_holder`
(`scope.ts:23-29`). **So two hierarchies are queried at run time, and they agree only as far as the
last `projectOrg` run.**

### When `projectOrg` runs (`src/org/service.ts:196-328`)

- Inside every tree change, in the same transaction: `change()` (`service.ts:489-499`). That covers
  `addPerson`, `addSeat`, `updateSeat`, `closeSeat`, `fillSeat`, `coverSeat`, `endHolding`,
  `personLeaves`, `addChannel`, `updateChannel`, `addUnit`, `updateUnit`, `closeUnit`,
  `addJoiner` (`hr/people.ts:514`) and the HQ changes (`src/team/hq-change.ts:203,275,300,311,331`).
- At company start: `src/companies/start.ts:130-131` (with `fillOrderSeats`).
- **Every 15 minutes:** `companyTick` at `src/companies/start.ts:138-139`, outside any transaction,
  with errors only logged. This tick is what makes future-dated moves and joiners take effect, and
  what ends expired covers.
- Chart import (`src/org/chart-import.ts:115-119`) and the seeds.

**What it writes, exactly:**

| Target | Column(s) | Rule |
|---|---|---|
| `seat` | `login` (through `fillSeatLogins`, `service.ts:331-358`) | Next free `<prefix><n>` for seats without a login. |
| `seat` | `boss_id` | `bossOf(seat)`, written only when it changed (`:279-283`). |
| `person` | `role`, `title`, `channel_id`, `area_id`, `reports_to` | For each person holding a seat today (as `holder`, not `acting`). The deciding seat is the first lead seat, else the first given (`:230-239`). `role` = `seat.module`, **unless the seat module or the person's current role is `ceo` or `admin`; then the role is kept** (`:288-289`). `title` = `seat.title`. `channel_id` = the nearest unit with a channel. `area_id` = `seat.area_id`. `reports_to` = `bossOf(seat)`, null if it would be themself (`:295`). Written only when something differs (`:296-306`). |
| `channel` | `head_id` | Occupant of the lead seat of the shallowest unit that names the channel (`:309-327`). |

**What it does not do:** people with no seat in force are skipped (`:285-286`, "People with no seat
are left as they are"). Their `role`, `title`, `channel_id`, `area_id` and `reports_to` stay frozen
at whatever the last seat gave them. Inactive people are excluded from the holdings (`:213`).

**Guards against top roles:** `TOP_ROLES = ['ceo','admin']` (`:52`). `refuseTopSeat` stops HR putting
anyone but an existing CEO or Admin account into a CEO or Admin seat (`:55-63`, used in `fillSeatIn`
at `:1032`). `updateSeat` refuses to turn a *filled* seat into or out of a top module (`:853-859`).
`addJoiner` refuses CEO and Admin seats (`hr/people.ts:519-520`). Sign-up refuses them too
(`src/account/sign-up.ts:241-242`). **`coverSeat` (`:1077-1125`) and `addPerson` (`:716-823`) do not
call `refuseTopSeat`.** For `addPerson` the only caller outside the seeds is sign-up, which guards
itself. A cover never changes the role, because only holder seats feed the projection.

**Conflicts with direct edits:**

- `person.title` has three writers (see HR-01).
- `person.area_id` is also nulled by `updateSeat` (`:901-902`). The next projection rewrites it.
- `person.role` is also written by `addJoiner` (`hr/people.ts:541`) and `makeAccount`
  (`src/account/admin-accounts.ts:71`). Both agree with the projection while a seat is in force.
- `person.approves` is written only by `setApproves` (`src/org/approvers.ts:39-51`). It is **not**
  cleared when the person stops being Management.

---

## 2. Employment lifecycle: what each step writes

| Step | Code | Tables written | `person.active` | Sessions | Seats |
|---|---|---|---|---|---|
| Admin makes a shell account | `src/account/admin-accounts.ts:56-84` | `person` (role `staff`, or `hr`/`ceo`), `account_event` | true | none | none |
| HR adds a joiner on the shell | `src/hr/people.ts:481-561` | `person` (name, phone, title = position or seat title, role = `seat.module`), `seat_holder` (`holder`, reason 'Joined', `starts_on` up to +90 days or −31 days), `seat.login` (`fillSeatLogins`), `employee` (insert), `pay_change` (if pay given), `hr_event` ('joined'), then `projectOrg` | unchanged (true) | untouched | new holding |
| Sign-up accepted / seeds | `service.ts:716-823` (`addPerson`) | `person` (insert), maybe `seat` and `area` (`makeSeat`), `seat_holder`, `employee` (company defaults to `2mg`), `seat.login`, then `projectOrg` | true | n/a | new holding |
| Move (HR) | `hr/people.ts:832-853` → `fillSeat` → `fillSeatIn` (`service.ts:1019-1074`) | `seat_holder` (ends other holder rows at `starts-1` unless `keepOther`; ends own acting cover on the target seat; inserts new holder with `move_kind`), `hr_event` ('move'), `sales_target` (copied from `seat_target`, `on conflict do nothing`), then `projectOrg`. **Afterwards, in a separate statement outside the transaction:** `employee.position = null` (`hr/people.ts:849-852`) | unchanged | **untouched** | old ended, new opened |
| Cover | `service.ts:1077-1125`, `src/org/vacancies.ts:121-137` | `seat_holder` (ends any acting row on the seat, inserts `acting` until a day), `hr_event` | unchanged | untouched | acting row |
| Step out / end a cover | `service.ts:1140-1166` | `seat_holder.ends_on/ended_by/end_reason`, `hr_event` | unchanged | untouched | ended, **no replacement; the person's projected org fields are frozen** |
| Seat changed under its holder | `service.ts:835-915` | `seat` (unit, title, module, lead, area, works, reports_to_seat_id), `person.area_id = null` for the lost area, `hr_event` ('move') | n/a | n/a | holding unchanged, **seat attributes overwritten in place** |
| Leaves | `service.ts:1169-1214` (also `hr/people.ts:855-865`) | `seat_holder` (all rows, holder and acting, ended at `lastDay`), `person.active=false`, **delete** `session where person_id=…`, `hr_event` ('left'), `employee.status='left', left_on, left_reason`, then `projectOrg` | false | deleted (not `viewed_by` rows) | all ended |
| Back / rehired | `hr/people.ts:813-829` | `person.active=true, password_pending=true`, delete sessions, `employee.status='active', left_on=null, left_reason=null`, `hr_event` ('back'). **Not inside `change()`. No `projectOrg`.** | true | deleted | none (shows "no seat") |
| Data step `2026-11-28 hq-phase1` | `src/db/data-steps.ts:25-26` → `src/org/hq-phase1.ts:172-241` | **Hard delete** of seats with their `seat_holder` and `doctor_list` rows (`:172`), areas (`:173`), people without history (`:206`) and org units (`:241`). People it keeps get `active=false`, sessions deleted, open holdings ended, `reports_to` nulled (`:199-204`). **`employee.status` is not touched.** | false | deleted | deleted or ended |

There is no "promotion" or "transfer" entity. A move is a `seat_holder` row with `move_kind` plus an
`hr_event` line. There is no employment-episode table. A rehire reuses the same `employee` row and
**overwrites** `left_on` and `left_reason`, so the first separation survives only as `hr_event`
text.

---

## 3. Sales attribution

| Fact on `sales_order` | How it is set | Snapshot or live |
|---|---|---|
| `medrep_id`, `raised_by` | Order insert (`src/orders/service.ts:2703-2709`) | Snapshot |
| `channel_id` | Copied from the seller's **projected** `person.channel_id` (`orders/service.ts:2563, 2580`) | Snapshot (of a cache) |
| `division`, `sub_division` | Order insert, from `seat_division()`, which matches **unit names by regex** (`migrations/0124:44-62`) | Snapshot |
| `seat_id` | Trigger `order_seat` (latest in `migrations/0186:25-102`): doctor's HQ → map seat → acting cover of the customer's area → seller's own area seat → customer's area seat → any seat the seller holds | Snapshot |
| `covered`, `cover_lead_id` | Same trigger. `cover_lead_id = seat.boss_id`, a projected cache (`0186:43,58,70`) | Snapshot (of a cache) |
| `sold_as` | Same trigger: the seller's seat login that day (`0186:92-99`) | Snapshot |
| **Whom the order is credited to** | `creditedTo(today)` (`src/org/service.ts:79-81`): `coalesce(holder of o.seat_id on TODAY, soldFor(o))` | **Live: today's holder** |
| Whom an invoice is credited to | `invoicesSql` (`src/kpis/invoices.ts:33-37`): holder of the seat **on the invoice day**, else the first holder after, else `soldFor` | Live, but date-effective |
| Locked monthly scorecard | `score_month` (`migrations/0057:4-19`), locked on the 1st (`src/companies/start.ts:58-61`) | Snapshot |

`creditedTo(today)` is used by Targets (`src/targets/service.ts:59-62`, both "placed" **and
"sold"**), KPIs order tests (`src/kpis/service.ts:53,59`), My KPIs (`src/orders/my-kpis.ts:222`),
company KPIs (`src/orders/company-kpis.ts:105`), sales lists (`src/sales/service.ts:93,213,832`),
order scope (`src/orders/service.ts:180`), B2C (`src/b2c/service.ts:87`) and reorders
(`src/customers/reorders.ts:129`).

**What breaks when someone moves seat.** Every past order of the seat they leave, in every month,
moves to the new holder of that seat on Targets, My KPIs and the sales lists. The mover's own
history drops to zero unless the old seat stays vacant (then `soldFor` falls back to `medrep_id`).
Invoice-based KPIs keep date-effective credit, so after a move the **Targets "sold" column and the
KPI "sales" figure for the same person and month disagree**. Unit-level history follows the seat's
*current* `unit_id` (`src/org/scope.ts:23-24`), so moving a seat to another box moves its whole
past into that box.

---

## 4. Responsibility matrix

Classes: **ID** = Identity · **EMP** = Employment · **ORG** = Organizational assignment ·
**AUTH** = Authorization · **BIZ** = Business ownership. A ⚠ marks the same fact stored twice or
written by two owners.

### `person`

| Column | Class | Writer(s) | Overlap |
|---|---|---|---|
| `id`, `created_at` | ID | `makeAccount`, `addPerson` | |
| `name`, `first_name`…`name_suffix` | ID | `profile.ts:206`, `addJoiner` (`people.ts:541`), `makeAccount` (label) | |
| `email` | ID/AUTH | `makeAccount`, `setLogin` (`people.ts:595`), `addPerson`, company registry | Seat `login` is a second sign-in ID ⚠ |
| `phone` | ID | `profile.ts:257`, `updateRecord` (`people.ts:799`), `addJoiner`, `addPerson` | ⚠ duplicates `employee.mobile` (kept in step by hand at two sites) |
| `password_hash`, `must_change_password`, `password_pending`, `failed_logins`, `locked_until`, `pin_*`, `last_sign_in_at` | AUTH | auth, account, `resetPassword`, `personBack` | |
| `active` | EMP/AUTH | `personLeaves`, `personBack`, `hq-phase1` | ⚠ duplicates `employee.status`; `hq-phase1` writes only one of the two |
| `role` | AUTH (derived from ORG) | `projectOrg`, `addJoiner`, `makeAccount` | ⚠ copy of `seat.module`; frozen for people with no seat |
| `title` | ORG | `projectOrg` (= `seat.title`), `updateRecord` (= position), `addJoiner` (= position) | ⚠⚠ three writers, two meanings (HR-01) |
| `channel_id` | ORG/BIZ | `projectOrg` | ⚠ derivable from `seat → org_unit` |
| `area_id` | ORG/BIZ (drives customer visibility) | `projectOrg`, `updateSeat` (null) | ⚠ copy of `seat.area_id`; stale after stepping out (HR-04) |
| `reports_to` | ORG/AUTH (approvals) | `projectOrg`, `hq-phase1` | ⚠ copy of `seat.boss_id` |
| `approves[]` | AUTH | `setApproves` (HR) | person-level, not seat-level; null means "all divisions" (HR-09) |
| `schedule_id` | EMP | `hr/schedules.ts:134` | |

### `employee`

| Column | Class | Writer(s) | Overlap |
|---|---|---|---|
| `person_id` (PK) | ID | `addJoiner`, `addPerson`, `ensureRecords`, migration 0037 backfill | 1:1, so rehire episodes are lost |
| `company` | EMP | `addJoiner`, `updateRecord`; defaults to `2mg` in `addPerson` | |
| `employee_code` | ID/EMP | `addJoiner`, `addPerson`, `updateRecord` | Uniqueness is checked company-blind in `addPerson` (`service.ts:803-807`) but per company in the index and in `addJoiner` |
| `status`, `left_on`, `left_reason` | EMP | `personLeaves`, `personBack`, `ensureRecords` | ⚠ `person.active`; ⚠ `max(seat_holder.ends_on)` |
| `classification`, `regularized_on` | EMP | `addJoiner`, `updateRecord` | |
| `hire_date` | EMP | `addJoiner`, `addPerson`, `updateRecord`, `ensureRecords` | ⚠ `min(seat_holder.starts_on)`; no check that they agree |
| `position` | ORG (HR label) | `addJoiner`, `addPerson`, `updateRecord`; nulled by `movePerson` | ⚠⚠ `seat.title`, `person.title`, `hr_position` (no FK) |
| `department` | ORG | `updateRecord` (free text) | ⚠ the org unit the seat sits in |
| `work_arrangement` | EMP/ORG | `updateRecord` | ⚠ `seat.works` (office or field) decides screens; this one decides nothing |
| `work_town`, `work_province` | EMP (holidays) | `updateRecord` | |
| `second_approver_id` | AUTH | `hr/credits.ts:188` | Second approval line beside `reports_to` |
| `mobile`, `personal_email`, `address`, `emergency_*`, `birth_date`, family, education fields | ID (PII) | `updateRecord`, `profile.ts:210,251` | ⚠ `mobile` = `person.phone` |
| `salary`, `allowance` | EMP (pay) | `updateRecord` through `pay_change` approval | Not effective-dated |
| `bank_*`, `sss`, `philhealth`, `pagibig`, `tin`, `no_*` | EMP (pay) | `updateRecord` | |
| `company_phone`, `issued_equipment`, `job_description` | EMP | `updateRecord` | |
| `profile_done_at`, `created_*`, `updated_*` | audit | various | |

### `seat`

| Column | Class | Writer(s) | Overlap |
|---|---|---|---|
| `unit_id` | ORG | `makeSeat`, `updateSeat`, HQ reopen (`team/hq-change.ts:238`), chart import | Mutated in place, no history |
| `title` | ORG | same | ⚠ `person.title`, `employee.position`, `hr_position` |
| `module` | AUTH | same | ⚠ `person.role` |
| `lead`, `reports_to_seat_id` | ORG | same | `boss_id` derived from them |
| `area_id` | BIZ | `makeSeat`, `updateSeat`, HQ code | ⚠ `person.area_id`; `place_seat` and `customer.map_seat_id` also tie territory to seats |
| `works` | ORG/AUTH (screens) | `makeSeat`, `updateSeat`, HQ code | ⚠ `employee.work_arrangement` |
| `login` | AUTH | `fillSeatLogins`, HQ reopen | ⚠ second sign-in identity beside `person.email` |
| `boss_id` | ORG (derived) | `projectOrg` | ⚠ cache of the tree |
| `active`, `closed_at` | ORG | `closeSeatIn`, HQ reopen | A reopened seat loses its first `closed_at` |
| `sort`, `created_at` | — | | |

### `seat_holder`

| Column | Class | Writer(s) | Notes |
|---|---|---|---|
| `seat_id`, `person_id`, `kind` | ORG | `addPerson`, `addJoiner`, `fillSeatIn`, `coverSeat` | The real assignment fact |
| `starts_on`, `ends_on` | ORG (temporal) | the above plus `closeSeatIn`, `endHoldingIn`, `personLeaves`, `hq-phase1` | `ends_on` is rewritten retroactively (`lastDay` and `startsOn` have no lower bound) |
| `reason`, `by_person`, `at`, `ended_by`, `end_reason`, `move_kind` | audit | same | Good provenance |

---

## 5. Diagrams

### 5.1 ERD of the org and HR core

```mermaid
erDiagram
  org_unit ||--o{ org_unit : "parent_id"
  channel  ||--o{ org_unit : "channel_id (nullable)"
  org_unit ||--o{ seat : "unit_id"
  seat     ||--o{ seat : "reports_to_seat_id"
  area     ||--o| seat : "area_id (one active seat per area)"
  channel  ||--o{ area : "channel_id"
  seat     ||--o{ seat_holder : "seat_id"
  person   ||--o{ seat_holder : "person_id"
  person   ||--|| employee : "person_id PK"
  person   ||--o{ person : "reports_to (derived)"
  person   ||--o{ seat : "boss_id (derived)"
  person   ||--o{ channel : "head_id (derived)"
  channel  ||--o{ person : "channel_id (derived)"
  area     ||--o{ person : "area_id (derived)"
  seat     ||--o{ seat_target : "seat_id"
  person   ||--o{ sales_target : "person_id"
  person   ||--o{ hr_event : "person_id"
  seat     ||--o{ sales_order : "seat_id (trigger snapshot)"
  person   ||--o{ sales_order : "medrep_id / cover_lead_id"
  employee }o--o| person : "second_approver_id"
  hr_position }o..o{ employee : "position (text, no FK)"
  hr_position }o..o{ seat : "title (text, no FK)"

  org_unit { bigint id PK  text kind  bigint parent_id  bigint channel_id  bool active  text report_channel }
  seat { bigint id PK  bigint unit_id  text title  text module  bool lead  bigint reports_to_seat_id  bigint area_id  text works  text login  bigint boss_id  bool active  timestamptz closed_at }
  seat_holder { bigint id PK  bigint seat_id  bigint person_id  text kind  date starts_on  date ends_on  text move_kind  text reason  text end_reason }
  person { bigint id PK  text name  text email  text role  text title  bigint channel_id  bigint area_id  bigint reports_to  text_arr approves  bool active }
  employee { bigint person_id PK  text company  text employee_code  text status  text classification  text position  text department  date hire_date  date left_on  int salary }
  hr_position { bigint id PK  text name  timestamptz archived_at }
```

### 5.2 Sequence: "HR places a person in a seat" (move through `movePerson`)

```mermaid
sequenceDiagram
  actor HR
  participant API as hr/people.ts movePerson
  participant FS as org/service.ts fillSeat/fillSeatIn
  participant PO as projectOrg
  participant DB as Postgres
  HR->>API: POST move {seatId, kind, startsOn, keepOther, reason}
  API->>FS: fillSeat(..., HR_WRITE_ROLES)
  FS->>DB: BEGIN
  FS->>DB: SELECT seat + today's holder (seatRow)
  FS->>DB: SELECT future holder (refuseIfPromised)
  FS->>DB: SELECT person (activePerson); refuseTopSeat
  alt not keepOther
    FS->>DB: UPDATE seat_holder SET ends_on=starts-1, end_reason, ended_by (person's holder rows)
  end
  FS->>DB: UPDATE seat_holder (person's acting row on this seat) SET ends_on
  FS->>DB: INSERT seat_holder (holder, starts_on, reason, by_person, move_kind)
  FS->>DB: INSERT hr_event (kind 'move', changes jsonb)
  FS->>DB: INSERT sales_target SELECT FROM seat_target ... ON CONFLICT DO NOTHING
  FS->>PO: projectOrg(tx, today)
  PO->>DB: UPDATE seat SET login (fillSeatLogins, seats with none)
  PO->>DB: UPDATE seat SET boss_id (changed seats)
  PO->>DB: UPDATE person SET role,title,channel_id,area_id,reports_to (changed people with a seat in force TODAY)
  PO->>DB: UPDATE channel SET head_id (changed)
  FS->>DB: COMMIT
  API->>DB: UPDATE employee SET position=NULL (separate statement, NOT in the transaction)
  Note over PO,DB: A future-dated move changes person.* only when the 15-minute companyTick first runs on starts_on
```

---

## 6. Temporal modeling assessment

| Question | Answer |
|---|---|
| Who held seat S on date X? | **Mostly answerable** from `seat_holder` (`starts_on <= X and (ends_on is null or ends_on >= X)`, `kind='holder'`). It breaks when (a) holdings overlap (nothing in the database stops it; see HR-05), (b) `ends_on` was rewritten by a later back-dated leave or move, or (c) rows were hard-deleted by the `hq-phase1` data step (HR-10). |
| What was S (its title, unit, module, area, boss) on date X? | **Not answerable.** `seat` is overwritten in place by `updateSeat` (`service.ts:889-894`) and HQ reopen (`team/hq-change.ts:238-242`). Only `hr_event` free text remains. `boss_id` holds today's value only. |
| What was the tree (unit parents and names) on date X? | **Not answerable.** `org_unit.parent_id` and `name` are overwritten (`service.ts:1397-1403`). Division is derived from unit **names** by regex (`migrations/0124:44-62`), so a rename re-divides the seat (order rows keep their snapshot `division`). |
| Whom did P report to on date X? | **Not answerable.** `person.reports_to` and `seat.boss_id` are current-state caches. |
| P's role or title on date X? | **Not stored.** It can be inferred from `seat_holder` plus the *current* seat, which is wrong if the seat changed. |
| Employment periods of P? | One `hire_date` and one `left_on`. A rehire overwrites `left_on` (`hr/people.ts:821-824`). Episodes exist only in `hr_event`. |
| Salary on date X? | Not effective-dated. `pay_change` keeps from, to and the decision time; released `payslip` rows are snapshots. Unreleased months use the current `employee.salary` (`hr/payroll.ts:114-127`). |
| Schedule on date X? | `person.schedule_id` is current only. |
| Sales credit on date X? | Orders: credited to **today's** holder (live). Invoices: holder on the invoice day. Scorecards: locked monthly snapshot. Three different time rules. |
| Effective-dating of future changes | Holdings support future `starts_on` (up to +90 or +92 days). The projection applies them only when the 15-minute tick runs, and nothing tracks that a projection is pending. |

Overall: **assignments are bitemporal-lite** (valid-time on `seat_holder`, transaction-time partly through
`at`, `ended_by` and `hr_event`). **Everything else is current-state.**

---

## 7. Findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| **HR-01** | High | **`person.title` has three writers with different meanings and flaps.** `updateRecord` sets `person.title = employee.position` (`src/hr/people.ts:800-803`), and so does `addJoiner` (`:541`). `projectOrg` overwrites it with `seat.title` whenever they differ (`src/org/service.ts:290, 296-306`), within 15 minutes (`src/companies/start.ts:139`). HR's typed position survives only in `employee.position`. Screens read `coalesce(e.position, p.title)`, while the session, approvers and targets read `p.title`. | as cited |
| **HR-02** | High | **Order credit follows today's seat holder, not the seller at the time of sale.** `creditedTo(today)` (`service.ts:79-81`) drives Targets placed **and sold** (`src/targets/service.ts:59-62`), My KPIs orders, company KPIs, the sales lists and order scope. A move re-assigns a seat's entire order history, including closed months, to the new holder. Invoice KPIs use the invoice-day holder (`src/kpis/invoices.ts:34-37`), so the same person and month shows different "sold" numbers on Targets and on KPIs. Only `score_month` is a true snapshot. | as cited |
| **HR-03** | High (likely; verify) | **`ensureRecords` consumes the Admin's unassigned shell accounts.** `ensureRecords` inserts an `employee` row for *every* person without one (`hr/people.ts:73-82`). It runs on every HR People list load (`:111`) and profile load (`src/account/profile.ts:48,174,248`). `OPEN_ACCOUNT` requires `not exists employee` (`hr/people.ts:411-413`). So once HR opens the list, a fresh shell account (`makeAccount`, `src/account/admin-accounts.ts:56-84`) drops out of the joiner form. It also appears as an "active" employee (role `staff`, hire date = account creation day). If `addJoiner` were reached, its plain `insert into employee` (`:549-553`) would hit the PK. No test combines `makeAccount` with `hrPeople`. | as cited |
| **HR-04** | Medium-High | **Projected org fields freeze for anyone without a seat in force.** `projectOrg` skips people with no current holder seat (`service.ts:285-286`). After `endHoldingIn` ("stepped out", `:1140-1166`), a gap between moves, or `personBack` (no `projectOrg`, `hr/people.ts:813-829`), the person keeps `role`, `area_id`, `channel_id` and `reports_to`. `person.area_id` drives customer visibility (`src/customers/service.ts:165, 874`). `reports_to` drives leave approval (`src/hr/leave.ts:91-95`) and order scope. A rehired person signs in with their **old role and area**. | as cited |
| **HR-05** | Medium | **Holder intervals can overlap; the database enforces only "one open holder".** `seat_holder_one` covers only `ends_on is null` (`migrations/0026_org.sql:79`). `startDay` has no lower bound (`service.ts:708-713`), so `fillSeatIn` can back-date over a holder who ended after that date (it checks only today's holder, `:1020-1030`). `personLeaves.lastDay` also has no lower bound (`:1182-1194`) and retroactively shortens holdings. Readers resolve overlaps with `order by starts_on desc` (`:80-81`), `order by starts_on, id` (`:148`) and others, so different screens can pick different people. Missing: `exclude using gist (seat_id with =, daterange(starts_on, ends_on, '[]') with &&) where (kind='holder')`. | as cited |
| **HR-06** | Medium | **No "one lead seat per unit" constraint.** It is enforced only in `makeSeat` and `updateSeat` (`service.ts:667-679, 862-874`). Chart import inserts seats straight in and skips the check and `checkLeadWork` (`src/org/chart-import.ts:102-107`), as does the HQ reopen (`team/hq-change.ts:238`). `projectOrg` silently takes the first lead by `sort, id` (`service.ts:224-226`). Missing: `unique (unit_id) where lead and active`. | as cited |
| **HR-07** | Medium | **`movePerson` is not atomic.** `fillSeat` commits, and then `employee.position = null` runs as a separate statement (`hr/people.ts:842-852`). A failure in between leaves the old HR position on the record. For a **future-dated** move the position is cleared at once, before the move takes effect. | as cited |
| **HR-08** | Medium | **The seat's targets carry over incompletely.** `fillSeatIn` copies only `amount` from `seat_target` (`service.ts:1068-1073`), dropping `tlb` and `billed` (added in `migrations/0103:22-28`). `on conflict do nothing` keeps any target the mover already had for the same month, including future months copied from the **old** seat, so the new seat's targets are ignored. Targets are also hard-deleted on reset (`src/targets/service.ts:167-168, 220`), against the "nothing with history is deleted" rule. | as cited |
| **HR-09** | Medium | **The approval scope sits on the person, and null means "approve every division".** `person.approves` (`migrations/0094:4`) is written only by `setApproves` (`src/org/approvers.ts:39-51`). It defaults to null, which means *all* divisions, so a new Management seat holder gets the widest scope by default. It is not cleared when the person moves out of Management. The approvers list picks a unit from the latest holding **without an in-force filter** (`approvers.ts:21-22`). | as cited |
| **HR-10** | Medium | **A data step hard-deletes org history.** `hq-phase1` (run once on every server through `src/db/data-steps.ts:25-26`) deletes seats with their `seat_holder` and `doctor_list` rows, areas, people and org units (`src/org/hq-phase1.ts:73-94, 172-173, 206, 241`). It sets `person.active=false` but leaves `employee.status` (`:199-204`). This contradicts the project rule in `CLAUDE.md` ("Nothing with history is deleted"). | as cited |
| **HR-11** | Medium | **Seats and units are mutable without versioning.** `updateSeat` rewrites unit, title, module, area and lead in place (`service.ts:889-894`). `updateUnit` rewrites name and parent (`:1397-1403`). HQ reopen rewrites a closed seat (`team/hq-change.ts:238-242`). Because team scopes resolve seats through the *current* `unit_id` (`src/org/scope.ts:23-24`) and divisions through current unit *names* (`migrations/0124:44-62`), past team and division figures change when the chart is edited. | as cited |
| **HR-12** | Medium | **Three hierarchies are read at run time.** `person.reports_to` recursion (`scope.ts:37-50`, `hr/leave.ts:120-123, 660-663`, `orders/service.ts:136-163`, `mr/access.ts:130-142`, `notify/service.ts:56`), `seat.boss_id` (`orders/service.ts:163`, `customers/service.ts:160`) and unit containment through `seat_holder` (`scope.ts:23-29`, `ledUnits` `service.ts:1576-1587`). They agree only right after a successful `projectOrg`. The tick's failures are only logged (`start.ts:139`). `integrity.ts`'s `chart_boss` check ignores people with two seats (`src/checks/integrity.ts:144-151`). | as cited |
| **HR-13** | Low-Medium | **The same fact is stored twice: active and status, mobile and phone, hire and first holding.** `person.active` vs `employee.status` (desynced by HR-10). `person.phone` vs `employee.mobile`, kept in step at two code sites (`hr/people.ts:799`, `account/profile.ts:251-257`). `employee.hire_date` vs `min(seat_holder.starts_on)`. `employee.department` and `work_arrangement` vs the org unit and `seat.works`. Positions in four places (`hr_position`, `seat.title`, `employee.position`, `person.title`) with no FK. | as cited |
| **HR-14** | Low-Medium | **Rehire loses the previous employment period.** `employee` is keyed by `person_id` (`migrations/0037:17`). `personBack` nulls `left_on` and `left_reason` (`hr/people.ts:821-824`). Payroll's "employed this month" test reads only the current `hire_date`, `left_on` and `status` (`hr/payroll.ts:122-124`). | as cited |
| **HR-15** | Low | **Employee-code uniqueness checks disagree.** The index is `(company, upper(code))` (`0037:54`). `addJoiner` checks per company and ignores active (`hr/people.ts:529-535`). `addPerson` checks across companies and only among active people (`service.ts:803-807`). | as cited |
| **HR-16** | Low | **Several holding writes are guarded only in code.** `coverSeat` lacks `refuseTopSeat` (`service.ts:1077-1125`; harmless for role, but `businessCode` and `seatDivisions` in `src/auth/sessions.ts:149-159` do read acting seats). "One acting cover per seat" is enforced only by `coverSeat` ending the previous one (`:1106-1109`). `personLeaves` deletes only `session.person_id` rows (`:1196`), not `viewed_by`. That is mitigated by the `viewer.active` check in `sessions.ts`. | as cited |
| **HR-17** | Low | **The projection depends on a 15-minute tick.** Planned moves, joiner start dates and cover ends affect `person.role`, `area_id` and `reports_to` only on the first `companyTick` after midnight Manila (`start.ts:138-139`). Login resolution (`personOfSeatLogin`, `service.ts:137-151`) is date-correct immediately. So for up to 15 minutes, a new holder can sign in with their previous role. | as cited |
| **HR-18** | Low | **`hr_event` is append-only by convention only.** It has no trigger, unlike `activity_log` (`migrations/0187:33-41`). It is the only history of seat attribute changes and rehires. | `migrations/0149:1-16` |

---

## 8. Read-only verification SQL (live)

```sql
-- V1. person.role differs from the module of their deciding seat today (excluding top roles)
with today as (select (now() at time zone 'Asia/Manila')::date d),
seat_now as (
  select distinct on (h.person_id) h.person_id, s.id seat_id, s.module, s.title, s.area_id, s.boss_id
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind='holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, sn.module, p.title, sn.title as seat_title,
       p.area_id, sn.area_id as seat_area, p.reports_to, sn.boss_id
from person p join seat_now sn on sn.person_id = p.id
where p.active and (
  (p.role <> sn.module and p.role not in ('ceo','admin') and sn.module not in ('ceo','admin'))
  or p.title is distinct from sn.title
  or p.area_id is distinct from sn.area_id
  or (p.reports_to is distinct from sn.boss_id and sn.boss_id is distinct from p.id));

-- V2. Seats with more than one holder in force today, and overlapping holder intervals at any time
select seat_id, count(*) from seat_holder
where kind='holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

select a.seat_id, a.id, b.id, a.starts_on, a.ends_on, b.starts_on, b.ends_on
from seat_holder a join seat_holder b on a.seat_id = b.seat_id and a.id < b.id
 and a.kind='holder' and b.kind='holder'
 and daterange(a.starts_on, a.ends_on, '[]') && daterange(b.starts_on, b.ends_on, '[]')
where coalesce(a.ends_on, 'infinity') >= a.starts_on and coalesce(b.ends_on, 'infinity') >= b.starts_on;

-- V3. More than one acting cover in force on a seat; more than one active lead seat per unit
select seat_id, count(*) from seat_holder
where kind='acting' and starts_on <= current_date and (ends_on is null or ends_on >= current_date)
group by seat_id having count(*) > 1;
select unit_id, count(*) from seat where active and lead group by unit_id having count(*) > 1;

-- V4. Active people with no seat in force who still carry org fields (frozen projection, HR-04)
select p.id, p.role, p.area_id, p.channel_id, p.reports_to
from person p
where p.active and p.role not in ('ceo','admin','hr')
  and not exists (select 1 from seat_holder h where h.person_id = p.id and h.kind='holder'
                  and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))
  and (p.area_id is not null or p.reports_to is not null or p.channel_id is not null);

-- V5. Two or more active people sharing one area (stale area_id)
select area_id, count(*) from person where active and area_id is not null group by area_id having count(*) > 1;

-- V6. person.active vs employee.status; persons without employee; employee without person row is impossible (FK)
select p.id, p.active, e.status from person p join employee e on e.person_id = p.id
where (p.active and e.status = 'left') or (not p.active and e.status = 'active');
select p.id, p.role, p.active from person p
where not exists (select 1 from employee e where e.person_id = p.id) and p.role <> 'admin';

-- V7. Shell accounts swallowed by ensureRecords (HR-03): employee rows with no creator, no seat ever, role staff
select p.id, p.role, e.created_by, e.hire_date, p.created_at
from person p join employee e on e.person_id = p.id
where p.active and p.role = 'staff' and e.created_by is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id);

-- V8. hire_date disagreeing with the first holding; left_on disagreeing with the last
select e.person_id, e.hire_date, min(h.starts_on) first_seat, e.left_on, max(h.ends_on) last_end
from employee e left join seat_holder h on h.person_id = e.person_id and h.kind='holder'
group by e.person_id, e.hire_date, e.left_on
having e.hire_date is distinct from min(h.starts_on)
    or (e.left_on is not null and e.left_on is distinct from max(h.ends_on));

-- V9. Leave approver snapshot disagreeing with the current reporting line (pending requests)
select l.id, l.person_id, l.approver_id, p.reports_to
from person_leave l join person p on p.id = l.person_id
where l.status = 'asked' and l.approver_id is distinct from p.reports_to;

-- V10. Management people with null "approves" (= every division) and stale approves on non-Management
select id, role, approves from person where active and role = 'management' and approves is null;
select id, role, approves from person where approves is not null and role <> 'management';

-- V11. Orders whose credited person today differs from the seller who held the seat on the order day (HR-02 size)
select count(*) from sales_order o
where o.seat_id is not null and o.status not in ('draft','cancelled')
  and (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
         order by h.starts_on desc, h.id desc limit 1)
   is distinct from
      (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= (o.created_at at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (o.created_at at time zone 'Asia/Manila')::date)
         order by h.starts_on desc, h.id desc limit 1);

-- V12. sales_target vs seat_target for the current holder this month (HR-08)
select h.person_id, s.id seat_id, st.amount seat_amt, pt.amount person_amt, st.tlb, pt.tlb, st.billed, pt.billed
from seat_holder h join seat s on s.id=h.seat_id and s.active
join seat_target st on st.seat_id=s.id and st.month=date_trunc('month', current_date)::date
left join sales_target pt on pt.person_id=h.person_id and pt.month=st.month
where h.kind='holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
  and (pt.amount is distinct from st.amount or pt.tlb is distinct from st.tlb or pt.billed is distinct from st.billed);

-- V13. person.title differing from employee.position (HR-01) and positions not on HR's list
select p.id, p.title, e.position from person p join employee e on e.person_id=p.id
where p.active and e.position is not null and e.position <> coalesce(p.title,'');
select distinct s.title from seat s where s.active
  and not exists (select 1 from hr_position hp where lower(hp.name)=lower(trim(s.title)) and hp.archived_at is null);

-- V14. Org-unit cycles (no database check) and channel heads that disagree with the projection
with recursive up(start, id, depth) as (
  select id, parent_id, 1 from org_unit where parent_id is not null
  union all select up.start, u.parent_id, up.depth+1 from up join org_unit u on u.id=up.id
  where u.parent_id is not null and up.depth < 60)
select distinct start from up where id = start;

-- V15. Duplicate employee codes across companies (index is per company)
select upper(employee_code), count(*), array_agg(distinct company)
from employee where employee_code is not null group by 1 having count(*) > 1;
```

---

## 9. Open questions

1. **Order credit.** Is credit by *today's* holder (HR-02) an intended business rule ("the seat's
   next person sees its history") for Targets and KPIs too, or should credit be the holder on the
   order or invoice day, as `invoicesSql` does?
2. **Unseated people.** Should a person with no seat in force keep their role, area and boss (HR-04),
   or fall to a neutral role? What should a rehire see before HR seats them?
3. **Shell accounts.** Is HR-03 seen in production? (V7.) Was `ensureRecords` meant to skip
   Admin-made shell accounts?
4. **Leave approvals after a move.** On a lead change, should pending leave keep the snapshot
   approver (`person_leave.approver_id`) or follow the new `reports_to`? Both decide today
   (`hr/leave.ts:664-666`).
5. **Where positions live.** Which is authoritative for "position" in payroll, BIR and government
   forms: `employee.position`, `seat.title` or `hr_position`?
6. **Data-step deletion.** Was the hard deletion in `hq-phase1` (HR-10) accepted as an exception
   to "nothing with history is deleted", and does a backup of the deleted holdings exist?
7. **Tick failures.** Is the 15-minute `projectOrg` tick monitored? Its failures are only
   `console.error`.


---

<!-- ===== 07-BUSINESS-MODULES.md ===== -->

# 07 · Business modules and how they hang on people, seats and the org tree

Read-only audit of the production snapshot `origin/main` at `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`
(exported to `C:\tmp\audit-main`). Nothing was run against any database; every statement below comes
from reading `apps/api/src/**` and `apps/api/migrations/*.sql` (190 files, 203 tables).
File references are `path:line` relative to `apps/api/`.

---

## 0. Method (how the numbers were made)

| What | How |
|---|---|
| Table list | `grep -i "create table"` over `migrations/*.sql` → 203 table names. |
| Identity foreign keys | Every column with `references person|seat|org_unit|area|channel`, from `create table` bodies and `alter table … add column … references …` one-liners. **295 columns**: 257 → `person`, 19 → `seat`, 9 → `area`, 6 → `org_unit`, 4 → `channel`. 0 → `employee` (nothing references `employee`; it is keyed by `person_id`). |
| Tables a module *writes* | `insert into|update|delete from <table>` in the module folder's non-test `.ts`, **seed/demo files left out**, matched against the 203 table names. Raw SQL only; Drizzle ORM writes exist only for `person`/`session`/`channel` (`auth/*`, `app.ts`, `first-admin.ts`). Writes through another module's helper (e.g. `logEvent`) count for the helper's module. |
| Tables a module *reads* | `from|join <table>` in the same files. |
| "Person FK cols" in the matrix | Distinct `→ person` columns on the tables the business module writes (union over its folders). Shared tables (e.g. `sales_order`, 23 person columns) count in every module that writes them. |
| Seat refs | Lines matching `seat_holder|seat_id|join seat|from seat|seat <alias>`. |
| Role refs in SQL | Lines matching `role = '<x>'`, `role <> '<x>'`, `role in ('…`. |
| Role checks in TS | Lines matching `allow(`, `may(`, `.role ===/!==`, `includes(me.role)`. |
| Org scope | Lines matching `area_id|reports_to|boss_id|org_unit|unit_id|channel_id`. |
| Company-specific | Lines with hard-coded channel/division codes (`"HOSP"`, `'RX'`, `"MD Telesales"`, `'PAP'`…) or `2MG`/`GetMeds`. |

Counts are line counts, so they show weight, not exact use. Approximate by design.

---

## 1. The identity and org core every module leans on

| Table | Role in the model | Notes |
|---|---|---|
| `person` (0001) | The account **and** the employee's identity **and** the projected org position. One `role` (text, 13 values in `src/people/roles.ts`), `channel_id`, `area_id`, `reports_to`, `approves text[]` (0094), `title`. | `role/title/channel_id/area_id/reports_to` are **written by `projectOrg`** from the seat tree (`src/org/service.ts:196`, update at `:304`), every 15 minutes (`src/companies/start.ts:138`) and in every tree change transaction (`src/org/service.ts:496`). They are a cache of the tree, read directly by most modules. |
| `org_unit` (0026) | Boxes: company/business/line/team/department, `parent_id`, `channel_id`. | Division is derived from unit **names** by regex (`migrations/0124_divisions_tracker.sql:44`). |
| `seat` (0026) | A job in a box; `module` (= the role it gives), `lead`, `area_id` (one seat per area), `reports_to_seat_id`, computed `boss_id → person`, `login`. | `boss_id` is a cache written by `projectOrg`. |
| `seat_holder` (0026) | Who sits in a seat, dated (`starts_on/ends_on`), `kind holder|acting`. | The only dated (history-keeping) piece of the org model. |
| `area` (0001) | A territory, `channel_id`, `cities[]`. Names often embed the holder's **person name** (`"B2C | <person>"`; see `src/team/hq-name.ts:22`). | |
| `channel` (0001) | 8 sales channels (`HOSP RX B2B BID PAP TS MT ONLINE`), `division` text, `head_id → person` (written by `projectOrg`). | |
| `employee` (0037) | HR record, `person_id` PK, `company in ('2mg','gpi')`, free-text `position`, `department`. | Second org vocabulary beside seats (covered in the HR doc). |
| `session`, `account_event`, `activity_log` | Sign-in and audit; `activity_log.doer_id/through_id` written for every non-GET request by middleware (`src/http.ts` `signedInWith`). | Every module therefore writes `activity_log` indirectly. |

**Company context.** There is no `company_id` anywhere in the 203 business tables. Tenancy is one
database per company (`src/companies/*`, control DB `migrations-control/0001_companies.sql` with its
own `company`, `control_person`, `control_session`). Inside a company database, however, a second
company notion exists: `invoice_from`/`company in ('2mg','gpi')` on `sales_order`, `invoice`,
`employee`, `hr_document`, `book_doc`, `book_account.owner_company`, the BIR tables
(`migrations/0159_company_codes.sql`, `0167_bir_foundation.sql:8,62,117,135,137`). See BIZ-09.

**Three scoping mechanisms coexist** (counts over all non-test, non-seed code):

| Mechanism | Source of truth | Lines |
|---|---|---|
| Reporting line: recursive CTE over `person.reports_to` | cache written by `projectOrg` | 82 `reports_to` lines, **66 `with recursive`** CTEs in ~37 files |
| Seat/box: `seat_holder` in force today, `seat.boss_id`, `seatsUnder(unit)` (`src/org/scope.ts`) | tree (dated) | 140 `s.area_id` lines; `teamCte` switches between the two (`src/org/scope.ts` `teamCte`) |
| Person's own area/channel: `p.area_id`, `p.channel_id`, `me.area` | cache | 36 + 28 lines |
| Division derived from tree via SQL functions `seat_division`, `unit_division`, `seat_channel_id`, `seat_channel`, `person_works`… | unit names + `channel.division` | 33 call sites |

---

## 2. Module by module

Folder lists are under `apps/api/src/`. "Writes"/"reads" exclude seed and demo files.

### 2.1 CRM (customers and field work)

- **Folders:** `customers`, `b2b`, `hospitals`, `rx`, `mt`, `clidp`, `calls`, `field`, `mr`, `places`, `complaints` (+ `samples`, counted under Inventory).
- **Writes (39 tables):** `customer`, `customer_file`, `customer_hq`, `customer_move`, `customer_field`, `b2b_account`, `account_call`, `care_group`, `doctor_list`, `clidp_account(+_event)`, `clidp_listing`, `clidp_rate`, `mt_listing`, `hospital_accreditation`, `hospital_formulary`, `hospital_join`, `place_grant`, `place_seat`, `visit`, `visit_plan`, `visit_change`, `visit_file`, `visit_order`, `field_day(+_event)`, `field_expense`, `field_allowance`, `field_follow_up`, `field_prescribing`, `plan_day`, `plan_revision`, `plan_deviation`, `live_location`, `desk_shift` (mr), `complaint(+_event)`, `counter`, `setting`.
- **Reads:** all of the above plus `sales_order`, `order_item`, `invoice`, `payment`, `past_order*`, `book_doc`, `lead`, `tender`, `zoho_contact`, `zoho_seller`, `seat`, `seat_holder`, `org_unit`, `area`, `person`, `employee`, `person_leave`, `attendance`, `holiday`.
- **Person columns (59 on written tables):** `customer.added_by` (NOT NULL, also a **visibility key**), `reviewed_by`, `pinned_by`, `refill_set_by`; `b2b_account.nbd_id/crr_id/handed_over_by` (account ownership by person, not seat); `care_group.telesales_id/enrolled_by/closed_by`; `clidp_account.coach_id`; `visit.person_id/made_by/judged_by`; `field_expense.person_id/decided_by/reimbursed_by`; `complaint.owner_id/reported_by/closed_by`; `live_location.person_id`; `doctor_list.set_by/ended_by`.
- **Seats:** `visit.seat_id`, `field_day.seat_id`, `field_expense.seat_id`, `account_call.seat_id`, `care_group.seat_id`, `doctor_list.seat_id`, `huddle.seat_id`, `place_seat.seat_id`, `customer.map_seat_id` (0186). Customer ownership is **by area**: `customer.area_id → seat.area_id → seat_holder` (`src/customers/service.ts` `areaSeat`, `areaSeatHolder`).
- **Roles:** visibility switches on `me.role` (`src/customers/service.ts:163` `seen`): medrep, team_lead/manager, online desk, else everything. 13 SQL role literals, 33 TS role checks in `customers`.
- **Org hierarchy:** `seen()` mixes four sources at once: `c.added_by = me`, `c.area_id = me.area` (person cache), seat areas in force today, `b2b_account` person columns, `lead.assigned_to` for PAP, care-group doctors, and for leads the recursive `reports_to` team plus `seat.boss_id` (`src/customers/service.ts:146-181`).
- **Snapshot vs live:** `customer_move` keeps area history (from/to). `visit`, `field_expense`, `account_call` store `seat_id` at the time (snapshot). "Who looks after this customer" is computed live from today's holder of the area seat. Field expense approval goes to the person's **current** lead by `reports_to`.
- **Company-specific:** `CHANNEL_KINDS` maps channel codes to customer kinds in code (`src/org/service.ts:1444`); `rx/groups.ts` names units ("RX Business"…) 9 times.

### 2.2 Sales (orders, targets, sellers)

- **Folders:** `orders`, `sales`, `targets`, `sellers`, `team`, `telesales`.
- **Writes (18):** `sales_order`, `order_item`, `order_event`, `order_file`, `order_version`, `order_ask`, `order_check`, `order_assignment`, `customer`, `customer_file`, `tender`, `tender_event`, `sales_target`, `seat_target`, `huddle`, `area`, `seat` (team), `counter`.
- **Reads:** additionally `seat_holder`, `org_unit`, `channel`, `zoho_seller`, `target_sheet_row`, `book_doc/book_line`, `past_order`, `invoice`, `payment`, `sales_return*`, `stock`, `medicine*`, `promo`, `offer`, `lead`.
- **Person columns (39):** `sales_order` alone has **23** person FKs: `medrep_id`, `raised_by`, `approved_by`, `finance_checked_by`, `packed_by`, `shipped_by`, `delivered_by`, `sent_back_by`, `dispatch_by`, `waiting_stock_by`, `manage_by`, `address_checked_by`, `finance_by`, `papers_checked_by`, `cod_noted_by`, `gl_set_by`, `cover_lead_id`, + `seat_id`, `channel_id`, `doctor_area_id`. `order_assignment.person_id/by_person`; `order_ask.asked_by/asked_to`; `sales_target.person_id/set_by`; `seat_target.set_by`.
- **Seats:** `sales_order.seat_id` set by the `order_seat()` trigger (latest `migrations/0186_follow_the_map.sql:25`), back-filled by `fillOrderSeats` (`src/org/service.ts:1428`). `seat_target(seat_id, month)`, `target_sheet_row.seat_id`.
- **Roles:** order visibility (`src/orders/service.ts:156`) by role; `ORDER_ALL_ROLES` (`src/orders/rules.ts:84`); Management approval scope via `person.approves text[]` (`src/orders/service.ts:149`); hold routing stores a role name in `sales_order.held_role` (`'management'|'finance'|'dispatch'`, `src/orders/service.ts:3027-3067`).
- **Org hierarchy:** leads see `medrep_id/raised_by in team` (recursive `reports_to`) **or** `seat_id` whose `boss_id` is in team; a box picked on the switch uses `seatsUnder(unit)`.
- **Snapshot vs live (mixed):**
  - Snapshot at insert (`src/orders/service.ts:2703`): `channel_id` (the seller's channel then, `:2639`), `division`, `sub_division`, `headquarter` (text built from area name + holder name, `:2693`), `seat_id`, `sold_as` (seat login or e-mail, trigger), prices (`list_price`, `unit_price`, `vat_then`), `delivery_address`.
  - Live joins on read: seller name (`rep.name`), customer name/kind/city, **area = customer's current area** (`src/orders/service.ts:981`), board grouping by the rep's **current** channel/area and **today's** seat division (`:1413-1415`), PAP case owner name.
- **Targets: three stores.** `sales_target(person_id, month)` (0011), `seat_target(seat_id, month)` (0056), `target_sheet_row` with `head`, `manager`, `salesperson` as **text names** plus `seat_id` (0109). See BIZ-07.
- **Company-specific:** `orders` 37 lines, `sales` 29: `DIVISIONS` constant (`src/orders/divisions.ts:9`), `HUB_DIVISIONS`, `SHOWN_CHANNEL` special-cases `'PAP'` (`src/orders/service.ts:291`), `target-sheet-2026-11.ts` (a month's sheet in code).

### 2.3 Finance & Books

- **Folders:** `finance`, `books`, `bir`, `finance-hub` (no imports from outside its folder: not wired in).
- **Writes (38):** `invoice`, `payment`, `refund`, `gl_money_mark`, `pay_run` (release), `field_expense` (reimburse), `order_event`, `order_file`, `order_item`, `sales_order`, `counter`; books: `book_doc`, `book_line`, `book_link`, `book_account`, `book_item`, `book_price_list`, `book_file`, `book_activity`, `book_ledger`, `book_lock(+_event)`, `bank_import`, `bank_line`, `bank_reconciliation`, `bank_cleared`, `bank_rule`, `supplier`, `supplier_person`, `customer`, `customer_person`, `batch`; bir: `bir_taxpayer_profile`, `bir_filing_log`, `book_doc_tax_meta`, `book_option`, `book_tax`, `finance_account_map`.
- **Person columns (47):** `invoice.by_person`, `payment.by_person/removed_by`, `refund.by_person`, `gl_money_mark.by_person/decided_by`, `book_doc.created_by/voided_by`, `book_lock.locked_by`, `bank_*.by_person/done_by/undone_by`, `bank_rule.created_by`, `bir_*.updated_by/by_person`, `pay_run.released_by`. `customer_person`/`supplier_person` are **contacts**, not staff.
- **Seats:** only through reads: `sale_invoice` view takes `o.seat_id` for CRM invoices and `zoho_seller.seat_id` for Zoho invoices (`migrations/0189_bigint_money.sql:74-88`); `books/insights.ts:77` groups sales by seat → box.
- **Roles:** `FINANCE_READ_ROLES = finance, admin, ceo, management` (`src/finance/rules.ts:11`); 35 TS role checks in `finance`, 54 in `books`. Finance work arrives by **role fan-out** (BIZ-03).
- **Org:** almost none (18 org lines, mostly `books` reading channel/area for analysis).
- **Snapshot vs live:** `invoice` stores money, terms, dates and `invoice_from` but **not** customer name, address or TIN; the invoice detail joins them live, plus the salesperson's live name and channel (`src/finance/service.ts:1296-1300`). See BIZ-05. Zoho books keep the salesperson as a **name inside `book_doc.fields` JSON**, mapped to a seat through `zoho_seller` at read time.
- **Company-specific:** `('2mg','gpi')` checks and seeded GL account names "Advances to GPI/2MG" (`migrations/0167_bir_foundation.sql:71-90`); `finance-hub/intercompany.ts` hard-codes the two legal entities.

### 2.4 Inventory (with purchases and samples)

- **Folders:** `inventory`, `purchases`, `samples`.
- **Writes (22):** `medicine`, `medicine_price`, `medicine_sku`, `medicine_canvass`, `medicine_request(+_ask)`, `price_change`, `promo`, `offer`, `batch`, `stock`, `stock_move`, `stock_news`, `warehouse`, `purchase`, `purchase_line`, `purchase_cost`, `supplier`, `sample_request`, `sample_stock`, `sample_move`, `counter`.
- **Person columns (19):** `stock_move.by_person`, `price_change.by_person`, `promo/offer.created_by`, `purchase.created_by/received_by`, `incoming.created_by`, `medicine_request.asked_by/answered_by`, `sample_request.person_id/asked_by/decided_by/issued_by`, `sample_stock.person_id` (a MedRep's home stock is keyed by **person**, not seat), `sample_move.person_id/by_person`.
- **Seats:** none (0 seat lines in `inventory`/`purchases`/`samples`).
- **Roles:** 53 TS role checks; `inventory` role. Warehouses are **not** linked to people or seats.
- **Snapshot:** prices on `order_item` and costs on `batch`/`batch_cost_change` are stored; stock moves are append-only.
- **Company-specific:** minimal.

### 2.5 Dispatch (with returns)

- **Folders:** `dispatch`, `returns`.
- **Writes:** `sales_order` (pack/ship/deliver columns), `order_pick`, `invoice`, `sales_return`, `sales_return_line`, `counter`.
- **Person columns (23, mostly `sales_order`):** `packed_by`, `shipped_by`, `delivered_by`, `dispatch_by`, `order_pick.by_person`, `sales_return.requested_by/decided_by/received_by/credited_by`.
- **Seats / org:** none. **Roles:** work queue = status + `held_role = 'dispatch'` (`src/dispatch/board.ts:76`, `src/dispatch/service.ts:747`); bell = every active `person.role = 'dispatch'` (trigger, BIZ-03). `delivery`'s rider/courier are **free text** on the order (`rider`, `courier`), not people.
- **Snapshot vs live:** delivery address/receiver stored on the order; falls back to the customer's live address when empty (`src/dispatch/service.ts:481`).

### 2.6 HR (brief; covered by its own document)

- **Folder:** `hr` (28 files, 10.9k lines). Writes 32 tables (`employee`, `attendance*`, `biometric_day`, `hr_form`, `person_leave`, `leave_credit`, `pay_*`, `payslip`, `hr_document`, `hr_event`, `hr_paper`, `hr_position`, `work_schedule`, `timekeeping_*`, `person_signature`, plus `person`, `seat_holder`, `session`).
- **72 person FK columns**, the most of any module (`hr_form` 8, `person_leave` 7, `attendance_fix` 4, `pay_change` 3…). 26 SQL role literals, 119 TS role checks. Approvers are picked from `reports_to`/`employee.second_approver_id`, not from seats.
- Writes `seat_holder` (HR can end a holding when someone leaves): one of three writers of the org tree (with `org` and the Admin panel).

### 2.7 Regulatory

- **Folder:** `regulatory` (251 lines). **Writes:** `pipeline_product`, `product_registration`, `reg_event`. **Reads:** `medicine`, `person`, `org_unit`.
- **Person columns (5):** `pipeline_product.added_by/handled_by`, `product_registration.added_by/handled_by`, `reg_event.by_person`. "Handled by" is a person, so the work list does not follow a seat when someone leaves.
- Role `regulatory` (2 SQL literals). No seats, no area/channel scope.

### 2.8 Online Desk (B2C, websites, Messenger, points)

- **Folders:** `online` (21 files, 10k lines), `b2c`, `points`.
- **Writes (27):** `lead`, `lead_event`, `lead_file`, `lead_message`, `inbox_event`, `channel_account`, `email_held`, `email_sender`, `quotation_link`, `web_order`, `web_request`, `web_call`, `web_catalog_sent`, `web_retired_product`, `customer`, `medicine`, `order_event`, `order_file`, `sales_order` (points), `points_*` (account, entry, login, session, web_account, reservation, settlement), `counter`.
- **Person columns (35):** `lead.assigned_to/created_by/origin_person_id/gl_verified_by`, `lead_event/lead_file/lead_message.by_person`, `channel_account.connected_by`, `email_held.decided_by`, `email_sender.by_person`, `quotation_link.created_by`, `points_entry.by_person`. Automated writes (Messenger, website webhooks) put **NULL** in these columns (`src/online/conversation.ts:104`, `src/online/websites.ts:1019`): no system principal.
- **Customers' own identity:** `points_login`, `points_session`, `points_web_account` (a second, customer-side login store).
- **Roles / org:** "the desk" is defined in SQL by the person's **current** role/channel: `role in ('online','admin') or (role = 'medrep' and channel = ONLINE)` (`src/online/desk.ts:15`), and enquiry credit by `assigned_to`/`origin_person_id` (`:25`). Agent picker at `src/online/service.ts:1300`.
- **Snapshot vs live:** an enquiry's owner is a person id (snapshot), but whether it counts as the desk's is decided live (BIZ-06).
- **Company-specific:** 14 lines (`ONLINE`, `PAP`, agencies `dswd/pcso/ovp/op` as CHECK values in `migrations/0014_online.sql:25`).

### 2.9 PAP (patient assistance / guarantee letters)

PAP has **no folder of its own**. Per PLAN (Aryan, 22 Nov) "PAP is not a department or a channel, it
is a process one person looks after", yet the code still models it as channel `PAP`.

| Piece | Where |
|---|---|
| Case | `lead` with `desk = 'pap'` (`migrations/0048_pap_cases.sql:3`), `road = 'gl'`, `agency`, `gl_verified_by`; list `src/online/service.ts:426`; access `:1764` (`assigned_to = me`). |
| Who is "the PAP person" | `person.role = 'medrep' and channel_id = (channel code 'PAP')` (`src/online/rules.ts:23-25`); hand-over picks the PAP MedRep with fewest open cases (`src/online/service.ts:1310-1318`). |
| Order | `sales_order.order_type = 'gl'`, `gl_number`, `gl_amount`, `gl_set_by`, `source` (agency); `papSql` (`src/orders/service.ts:273`); channel shown as `PAP` (`:291`); approver hook `approverSql = null` (`:946`, PAP head approval retired). |
| Money | `gl_money_mark` (`migrations/0162`), `src/finance/gl.ts`, `finance/dues.ts` `gl_waiting`. |
| Customer view | `letterWay`/`letterAgencySql` in `src/customers/service.ts`. |
| Credit | Sale stays with `origin_person_id` (`src/online/desk.ts:25`). |

Person columns: `lead.assigned_to/origin_person_id/gl_verified_by`, `sales_order.gl_set_by`,
`gl_money_mark.by_person/decided_by`. No seat columns. Routing is role+channel code (BIZ-04).

### 2.10 Management

- **Folders:** `desks` (who has each order at Management/Finance), `decisions` (inbox of decisions), `overview` (Home, search), `settings`, `automations`; plus the Admin panel in `org`.
- **Writes:** `desk_shift`, `order_assignment`, `sales_order` (`manage_by`, `finance_by`), `setting`.
- **Routing:** the pool of a desk is `person.active and person.role = <desk>` with a `desk_shift` started today (`src/desks/service.ts:48-55,130`); orders are auto-given to the person with the fewest open ones. A Management person's approval scope is `person.approves` (division names, text array).
- **Reads:** `decisions` reads 11 approval tables (`attendance_fix`, `complaint`, `field_expense`, `hr_form`, `order_ask`, `person_leave`, `sales_order`, `sales_return`, `sample_request`, `visit_plan`) applying each owner module's own rules: tight coupling to every approval schema.
- **Snapshot vs live:** live.

### 2.11 Reporting & Analytics

- **Folders:** `reports`, `kpis`, `scores`, `speed`, `audit`, `worklog`, `portal`, `checks` (plus `sales/performance*.ts`, `books/insights.ts`, `overview/company.ts`).
- **Writes:** only `score_month`, `score_dispute`, `work_log`, `activity_log` (audit). Everything else is read.
- **Reads:** the widest fan-in in the system (`audit` 21 tables; `kpis` 18; `scores` 25; `overview` 27).
- **Attribution keys used:** `sales_order.seat_id` (CRM) and `zoho_seller.seat_id` (Zoho) through the `sale_invoice` view; `seat_division(seat)` computed **now**; targets from `seat_target`, `sales_target` and `target_sheet_row`.
- **Snapshot vs live:** `score_month` is locked monthly with `person_id`, `seat_id`, `kpis jsonb` (snapshot, PK `(person_id, month)`, `migrations/0057`); everything else is recomputed live against today's tree, so moving a box or renaming a unit re-states history (BIZ-02).
- **Company-specific:** `scores` 17 lines (recipes per channel), `portal` counts per department name.

### 2.12 Notifications

- **Folders:** `notify` (bell), `messages` (team threads); e-mail to customers in `online/tell.ts`, `online/case-mail.ts`, `online/mail-relay.ts`; daily digest in `automations/daily.ts`.
- **Writes:** `notification(person_id, key)`, `message_thread(unit_id → org_unit, created_by)`, `message_member(person_id)`, `message(by_person)`.
- **Routing:** (a) DB trigger `order_step_moved` fans out to **every active person with `role = 'finance'`** or **`role = 'dispatch'`** on status change (`migrations/0024_dispatch_and_bell.sql:56-69`); (b) `peopleIn(roles)` (`src/notify/service.ts:39`); (c) the seller's lead = first `team_lead|manager` up `reports_to` (`src/notify/service.ts:50`). Messages scope by `org_unit` and seat holders.
- **Snapshot:** a notification row is materialised per recipient at the time of the event (a person who joins Finance later does not see older arrivals; one who leaves keeps them).

### 2.13 Integrations

| Integration | Code | Tables written | Identity coupling |
|---|---|---|---|
| Zoho (Books/CRM import) | `zoho/import.ts`, `zoho/sellers.ts`, `zoho/medicines.ts` | `zoho_contact`, `zoho_seller`, `past_order*`, `past_invoice`, `past_payment`, `customer`, `medicine*`, `price_change`, `batch`, `warehouse` | Salesperson is a **text name**: `zoho_seller(name PK, seat_id, set_by)`, `zoho_contact.seller/division/sub_division/headquarter` text, `past_order.seller` text. Attribution resolved at read time. |
| Tender finder webhook | `tenders/routes.ts:222-254` (`/webhooks/tender-finder/*`), `tenders/finder.ts`, `robot-store.ts`; robot in `workers/tender-finder` | `tender_found*`, `tender_find_run`, `tender_find_login`, `tender_robot_row` | Robot writes have no person; screening sets `tender_found.screened_by`, `tender_found_line.picked_by`; a kept tender gets `tender.owner_id`, `seat_id`, `created_by`, `price_approved_by`. |
| OCR | `ocr/vision.ts`, `ocr/ground.ts` | none (reads `book_doc`, `customer`, `supplier`, `invoice`, `payment`, BIR profile) | Role-gated only. |
| Maps / places | `places/*` (PSGC JSON, `customers-on-map.ts`, `sales-on-map.ts`, `follow.ts`), `field` `live_location` | `customer` (town/barangay codes, `map_seat_id`), `customer_move`, `place_grant(unit_id, by_person)`, `place_seat(seat_id)`, `hospital_join`, `setting` (map mode) | Territory = seat ↔ places. Map mode changes how `hqOf` names an HQ (`src/team/hq-name.ts:13`). |
| Messenger / websites / store webhooks | `online/channel-routes.ts:63-110`, `companies/router.ts:123`, `online/messenger.ts`, `online/websites.ts` | `lead*`, `inbox_event`, `web_*`, `points_*` | NULL actor. |
| E-mail | `online/email.ts`, `mail-relay.ts`, `case-mail.ts`, `account/sign-up.ts`, `hr/forms.ts` | `email_held`, `email_sender`, `lead_event` | `email_sender.by_person`. |
| SMS | No SMS gateway found (grep for semaphore/twilio/itexmo/movider: none). | | |
| Files | `files/store.ts` (bucket) | none directly | — |

---

## 3. Matrix

Business module × coupling (method in section 0; seed/demo files excluded).

| Module | Folders | Lines of code | Tables written | Person FK cols on written tables | Seat FK cols on written tables | Seat-ref lines | Role refs in SQL | Role checks in TS | Org-scope lines | Company-specific lines |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| CRM | 11 | 13,828 | 39 | 59 (+3 `b2b_account`) | 8 | 169 | 23 | 131 | 168 | 30 |
| Sales | 6 | 12,778 | 18 | 39 | 6 | 246 | 17 | 100 | 189 | 71 |
| Finance & Books | 4 | 14,260 | 38 | 47 | 3 | 18 | 1 | 89 | 26 | 25 |
| Inventory | 3 | 3,961 | 22 | 19 | 0 | 0 | 5 | 53 | 2 | 1 |
| Dispatch | 2 | 2,113 | 6 | 23 | 1 | 0 | 2 | 28 | 0 | 0 |
| HR | 1 | 10,895 | 32 | 72 | 1 | 22 | 26 | 119 | 27 | 5 |
| Regulatory | 1 | 251 | 3 | 5 | 0 | 0 | 2 | 4 | 0 | 1 |
| Online Desk (incl. PAP) | 3 | 12,004 | 27 | 35 | 2 | 2 | 7 | 52 | 9 | 17 |
| PAP (subset, no folder) | — | — | (lead, sales_order, gl_money_mark) | 6 | 0 | 0 | 3 (`role='medrep'` + channel) | — | channel code | yes (`'PAP'`) |
| Management | 5 | 1,633 | 4 | 23 | 1 | 23 | 4 | 26 | 25 | 4 |
| Reporting & Analytics | 8 | 3,456 | 4 | 6 | 1 | 42 | 4 | 17 | 24 | 18 |
| Notifications | 2 | 762 | 4 | 4 | 0 | 6 | 1 (+4 in trigger 0024) | 6 | 20 | 1 |
| Integrations | 4 | 5,802 | 26 | 16 | 3 | 11 | 2 | 7 | 11 | 12 |
| Identity/Org core (`org`, `account`, `auth`, `companies`) | 5 | 6,132 | 21 | 49 | 7 | 110 | 7 | 41 | 118 | 53 |

Per-folder figures behind this table: `team` alone has 159 seat-ref lines and 75 org lines; `org`
97 and 117; `customers` 39 and 76; `rx` 38 and 16; `sales` 31 and 41; `places` 29 and 34; `hr` 119 TS
role checks. Whole code base: 106 SQL role-literal lines, 66 recursive CTEs.

---

## 4. Dependency map

```mermaid
flowchart LR
  subgraph CORE[Identity and org core]
    PERSON[(person<br/>role, channel_id, area_id,<br/>reports_to, approves)]
    SEAT[(seat<br/>module, area_id, boss_id)]
    HOLDER[(seat_holder<br/>dated)]
    UNIT[(org_unit)]
    AREA[(area)]
    CHANNEL[(channel<br/>division, head_id)]
    EMP[(employee<br/>company 2mg/gpi)]
  end
  PROJ{{projectOrg every 15 min<br/>writes person.role/area/channel/reports_to,<br/>seat.boss_id, channel.head_id}}
  UNIT --> SEAT --> HOLDER --> PERSON
  SEAT --> AREA --> CHANNEL
  UNIT --> CHANNEL
  HOLDER -.-> PROJ -.-> PERSON
  PROJ -.-> SEAT
  PROJ -.-> CHANNEL

  CRM[CRM<br/>customer, visit, b2b_account...] -->|added_by, area_id, seat_id,<br/>nbd_id/crr_id| PERSON
  CRM -->|area seat holder today| SEAT
  SALES[Sales<br/>sales_order, targets] -->|medrep_id + 22 actor cols| PERSON
  SALES -->|seat_id via trigger order_seat| SEAT
  SALES -->|division by unit-name regex| UNIT
  SALES -->|target_sheet_row names as text| PERSON
  FIN[Finance & Books] -->|by_person cols| PERSON
  FIN -->|sale_invoice view: seat_id / zoho_seller| SEAT
  INV[Inventory] -->|by_person, sample_stock.person_id| PERSON
  DISP[Dispatch] -->|packed/shipped/delivered_by| PERSON
  HR[HR] -->|72 person cols, ends holdings| PERSON
  HR --> HOLDER
  HR --> EMP
  REG[Regulatory] -->|handled_by| PERSON
  ONL[Online Desk] -->|assigned_to, origin_person_id;<br/>desk = live role+channel| PERSON
  PAP[PAP process] -->|role medrep + channel 'PAP'| PERSON
  PAP --> ONL
  PAP --> SALES
  PAP --> FIN
  MGMT[Management desks] -->|pool = person.role, approves[]| PERSON
  REP[Reporting] -->|seat_division today, reports_to team| SEAT
  REP --> UNIT
  REP -->|score_month snapshot| PERSON
  NOTIF[Notifications] -->|trigger: all role=finance/dispatch;<br/>lead via reports_to| PERSON
  NOTIF -->|message_thread.unit_id| UNIT
  INTEG[Integrations: Zoho, tender robot,<br/>maps, webhooks] -->|zoho_seller name -> seat| SEAT
  INTEG -->|NULL actor| PERSON

  SALES --> FIN --> DISP
  SALES --> INV
  ONL --> SALES
  CRM --> SALES
  REP --> SALES
  REP --> FIN
  MGMT --> SALES
```

---

## 5. Coupling hotspots

### 5.1 Tables written by several modules (seed/demo excluded)

| Table | Writers | Count |
|---|---|---:|
| `customer` | b2b, books, customers, field, mr, online, orders, org, places, zoho | **10** |
| `counter` (one row per sequence, `update … set value = value + 1`) | complaints, finance, hr, online, orders, returns, samples | 7 |
| `sales_order` | desks, dispatch, finance, orders, org (`fillOrderSeats`), points | **6** |
| `person` | account, auth, companies, hr, org (+ `app.ts`) | 5 |
| `session` | account, auth, companies, hr, org | 5 |
| `stock` | companies, inventory, samples (+ testing) | 4 |
| `setting` | auth, companies, places, settings | 4 |
| `batch` | books, inventory, purchases, zoho | 4 |
| `stock_move` | companies, inventory, samples | 3 |
| `order_file`, `order_event` | finance, online, orders / b2c, finance, orders | 3 |
| `medicine` | inventory, online, zoho | 3 |
| `invoice` | dispatch, finance, returns | 3 |
| `field_expense` | field, finance, mr | 3 |
| `employee` | account, hr, org | 3 |
| `seat_holder` | hr, org (+ Admin panel routes) | 2 |
| `activity_log` | every module, through `signedInWith` middleware | all |

### 5.2 Read hotspots

Of the 57 code folders (seed/demo files left out), `person` is read by 52, `sales_order` by 38,
`customer` by 38, `seat` by 37 and `seat_holder` by 36. `sales_order` with 23 person columns is the
widest join surface in the schema.

### 5.3 Logic duplicated across modules

- The reporting-line CTE (`with recursive team … p.reports_to`) is re-typed in ~37 files (66 CTEs), alongside the seat-based `teamCte`/`seatsUnder` in `src/org/scope.ts`.
- "Is this person on the Online desk" is re-typed as SQL in `online/desk.ts:15` and `online/service.ts:1300`, and as TS in `http.ts` (`officeMedrep`, `onlineDesk`).
- Division for a seat: SQL `seat_division` (0124), TS `divisionOf`/`DIVISIONS`/`HUB_DIVISIONS` (`orders/divisions.ts`), `channel.division`, plus `seat_report_channel`, `seat_business_channel`, `seat_channel`, `unit_division`, `works_of_channel`, `person_works` SQL functions.
- Seat for an order: trigger `order_seat()` (6 rules, 0186) vs `fillOrderSeats` (3 rules, different order).

---

## 6. Findings

Severity: **High** = can mis-state money, sales credit or access; **Medium** = drift or wrong routing likely as the org changes; **Low** = hygiene.

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| BIZ-01 | **High** | Two different rules give an order its seat. The trigger tries doctor's HQ seat, hospital `map_seat_id`, acting cover, **then the MedRep's own area seat, then the customer's area seat**. `fillOrderSeats` (runs at every start-up) tries **the MedRep's area seat first, then the customer's area seat**, and uses the holder **of today**, not of the order date. An order inserted with a null seat (or older orders) can be credited to a different seat than a fresh order would be, and to whoever sits there when the back-fill runs. | `migrations/0186_follow_the_map.sql:25-100`; `src/org/service.ts:1428-1438`; `src/companies/start.ts:131` |
| BIZ-02 | **High** | Reports re-state history against today's tree. Zoho invoices get their seat from `zoho_seller` by salesperson **name** at read time; division comes from `seat_division()` which walks **current** unit parents and regex-matches unit **names**; the orders board groups by the seller's **current** channel/area. Renaming a box, moving a seat, or remapping a Zoho name silently changes past months' sales, division totals and scorecards (only `score_month` is frozen). | `migrations/0189_bigint_money.sql:74-88`; `migrations/0124_divisions_tracker.sql:44-60`; `src/orders/service.ts:1413-1415`; `src/sales/service.ts:58` |
| BIZ-03 | **High** | Work routing by a single text role. The DB trigger notifies **every active `person.role = 'finance'`** / **`'dispatch'`** on each status change; desk pools are `person.role = <desk>`; Management scope is `person.approves`. `person.role` is one value projected from the person's first/lead seat, so someone holding two seats (or the planned multi-role accounts) is routed by one role only; there is no warehouse or company-unit filter for Dispatch. | `migrations/0024_dispatch_and_bell.sql:56-69`; `src/desks/service.ts:55,130`; `src/notify/service.ts:39`; `src/org/service.ts:285-306` |
| BIZ-04 | Medium | PAP is a process in the plan but a **channel + role** in data: the PAP person is `role = 'medrep' and channel = 'PAP'`; with nobody matching, cases silently stay on the Online desk; if two people match, the one with fewer open cases gets it (no seat, no cover/acting handling). | `src/online/rules.ts:23-25`; `src/online/service.ts:1310-1332`; `docs/PLAN.md:1937` |
| BIZ-05 | **High** | Invoices and their prints do not keep the buyer as invoiced. `invoice` stores no customer name, address or TIN; `invoiceDetail` joins the customer's **current** name/address/TIN and the salesperson's current name. Editing a customer changes reprinted past invoices (a BIR/audit risk). | `migrations/0012_finance.sql` (invoice); `src/finance/service.ts:1294-1300` |
| BIZ-06 | Medium | Online-desk credit depends on the agent's **current** role/channel: `deskPersonSql` checks `role in ('online','admin')` or ONLINE MedRep now. When an agent moves off the desk, the PAP-handed enquiries they originated stop counting for the desk in past periods. | `src/online/desk.ts:15-23` |
| BIZ-07 | Medium | Three target stores: `sales_target` (person, month), `seat_target` (seat, month) and `target_sheet_row` (names as text + seat). Nothing enforces they agree; `target_sheet_row.head/manager/salesperson` are names, so a renamed person or a second person with the same name breaks the link. | `migrations/0011_order_papers_targets.sql:39`; `0056_seat_target.sql:6`; `0109_target_sheet.sql:5-21` |
| BIZ-08 | Medium | Person names live inside org data. Area names embed the holder's name ("B2C \| <name>") and `hqOf` strips the holder's name to find the HQ; `sales_order.headquarter` is stored from that text. A name change, or a new holder, changes HQ labels and leaves stale names in `area.name` and past orders. | `src/team/hq-name.ts:13-30`; `src/orders/service.ts:2693-2697` |
| BIZ-09 | Medium | Two company models at once: one database per company (control DB) **and** `('2mg','gpi')` columns inside each company DB (`sales_order.invoice_from`, `invoice.invoice_from`, `employee.company`, `hr_document.company`, `book_doc.company`, BIR tables, GL names "Advances to GPI"). A third company cannot be added without migrations; `finance-hub/intercompany.ts` hard-codes both and is not wired in. | `migrations/0037_hr_people_and_joining.sql:19`; `0159_company_codes.sql:11-17`; `0167_bir_foundation.sql:8-90,135-137`; `src/finance-hub/intercompany.ts:1-8` |
| BIZ-10 | Medium | `person` columns `role`, `channel_id`, `area_id`, `reports_to` (and `seat.boss_id`, `channel.head_id`) are a cache recomputed every 15 minutes and on tree edits, but ~64 code lines and 66 recursive CTEs read them as truth. Between a dated hand-over (`starts_on` = tomorrow) and the next tick, scopes and routing use the old line. `projectOrg` also only looks at **today**, so it cannot answer "who reported to whom on date X". | `src/org/service.ts:196-330`; `src/companies/start.ts:138-140`; `src/org/scope.ts` `teamCte` |
| BIZ-11 | Medium | Customer visibility for MedReps includes `customer.added_by = me` permanently: whoever first typed a customer keeps seeing it after leaving the area/seat, independent of the seat model. | `src/customers/service.ts:164-170` |
| BIZ-12 | Medium | Ownership keyed by person where the plan says seat: `b2b_account.nbd_id/crr_id`, `sample_stock.person_id`, `product_registration.handled_by`, `lead.assigned_to`, `complaint.owner_id`, `tender.owner_id`. When a person leaves, these need manual reassignment; seats do not carry them. | `migrations/0061_b2b_accounts.sql`; `0097_samples.sql`; `0068_regulatory.sql`; `0014_online.sql:22` |
| BIZ-13 | Medium | Order state is written by six modules (`orders`, `desks`, `dispatch`, `finance`, `points`, `org`) with role names stored in `sales_order.held_role`; the allowed transitions live in TS in several places, and the trigger in 0024 also writes `order_step` and notifications on every status change. | `src/orders/service.ts:3027-3098`; `src/finance/service.ts:681,768,814,2148`; `migrations/0024_dispatch_and_bell.sql:39-90` |
| BIZ-14 | Medium | Company structure hard-coded in SQL and TS: `seat_division` regex on unit names (`CLIDP`, `MD Telesales`, `RX Business`, `Uro & Onco Care`, `Blood & Bone Care`), `DIVISIONS`/`HUB_DIVISIONS`, `CHANNEL_KINDS`, `target-sheet-2026-11.ts`, `org/chart-2026.ts`. Renaming a box in the Admin panel changes division results; another company would need code changes. | `migrations/0124_divisions_tracker.sql:44-60`; `src/orders/divisions.ts:9-22`; `src/org/service.ts:1444` |
| BIZ-15 | Low | Automated writes (Messenger, website, tender robot) record a NULL actor; `lead.created_by` was relaxed to allow it. There is no system principal, so "who did it" cannot tell a robot from a missing value. | `src/online/conversation.ts:104,114`; `src/online/websites.ts:691,1019` |
| BIZ-16 | Low | About 230 of 276 person/seat FK columns have no index led by that column (regex over single-line `create index`; approximate). Includes columns used in visibility filters: `sales_order.raised_by`, `manage_by`, `finance_by`, `dispatch_by`, `invoice.by_person`, `payment.by_person`, `lead.created_by`, `visit.seat_id`, `tender.seat_id`. Joins and person deactivation/merge checks will scan. | grep of `migrations/*.sql`; `src/orders/service.ts:162,167` |
| BIZ-17 | Low | `score_month` key is `(person_id, month)`: someone holding two scored seats in a month gets one card; `seat_id` is nullable and informational. | `migrations/0057_scores.sql` |
| BIZ-18 | Low | `counter` is one shared row-per-sequence table updated by 7 modules inside their transactions (row lock on e.g. `name = 'order'`): a serialisation point under load. | `src/orders/service.ts:2722`; `complaints`, `finance`, `hr`, `online`, `returns`, `samples` |
| BIZ-19 | Low | `decisions` reads 11 modules' approval tables directly, re-implementing their "who decides" rules; any change in an owner module's approver rule must be repeated here or counts disagree. | `src/decisions/service.ts` |
| BIZ-20 | Low | Order card "area" is the customer's **current** area, while the sale is credited to the order's stored `seat_id`; after a customer move the card and the sales report name different territories for the same order. | `src/orders/service.ts:981,1370,1763`; `migrations/0186_follow_the_map.sql` |

---

## 7. Read-only SQL to verify on live

All `select` only. Run per company database.

```sql
-- V1 (BIZ-01) Orders whose stored seat differs from what fillOrderSeats' first rule would pick today.
select o.id, o.code, o.seat_id,
  (select h.seat_id from seat_holder h join seat s on s.id = h.seat_id and s.active and s.area_id is not null
    where h.person_id = o.medrep_id and h.kind = 'holder'
      and h.starts_on <= (now() at time zone 'Asia/Manila')::date
      and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    order by h.starts_on, h.id limit 1) as medrep_seat_today
from sales_order o where o.status <> 'cancelled' limit 200;
select count(*) filter (where seat_id is null) as no_seat, count(*) from sales_order;

-- V2 (BIZ-02) Zoho invoices without a seat, and Zoho names not mapped.
select coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name') as name, count(*), sum(d.total)
from book_doc d left join zoho_seller zs on zs.name = coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')
where d.kind = 'invoice' and d.zoho_id is not null and zs.seat_id is null group by 1 order by 3 desc nulls last;

-- V3 (BIZ-02/BIZ-14) Orders whose stored division differs from what their seat gives today.
select o.division, seat_division(o.seat_id) as today, count(*)
from sales_order o where o.seat_id is not null and o.status <> 'cancelled'
group by 1, 2 having o.division is distinct from seat_division(o.seat_id);

-- V4 (BIZ-03/BIZ-10) People holding more than one seat today, and their single projected role.
select p.id, p.role, array_agg(s.module order by s.id) as seat_modules, count(*)
from seat_holder h join seat s on s.id = h.seat_id and s.active join person p on p.id = h.person_id
where h.starts_on <= (now() at time zone 'Asia/Manila')::date
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
group by p.id, p.role having count(*) > 1;

-- V5 (BIZ-03) Who receives Finance/Dispatch bells today.
select role, count(*) from person where active and role in ('finance', 'dispatch', 'management') group by role;

-- V6 (BIZ-04) Who counts as "the PAP person", and open PAP cases per person.
select p.id, p.active, (select count(*) from lead l where l.assigned_to = p.id and l.desk = 'pap' and l.state = 'open') as open_cases
from person p where p.role = 'medrep' and p.channel_id = (select id from channel where code = 'PAP');
select count(*) from lead l join person p on p.id = l.assigned_to where l.desk = 'pap' and l.state = 'open' and not p.active;

-- V7 (BIZ-05) Customers edited after their invoices were issued (name/TIN may differ on reprint).
-- (no updated_at on customer: check the activity log for customer changes after invoice dates)
select count(*) from activity_log a where a.path like '/api/customers/%' and a.method in ('PUT', 'PATCH', 'POST');

-- V8 (BIZ-06) Enquiries handed to PAP whose origin agent is no longer on the desk.
select count(*) from lead l join person p on p.id = l.origin_person_id
where l.desk = 'pap' and not (p.role in ('online', 'admin')
  or (p.role = 'medrep' and p.channel_id = (select id from channel where code = 'ONLINE')));

-- V9 (BIZ-07) Months where the three target stores disagree.
select t.month, sum(t.amount) as seat_targets,
  (select sum(amount) from sales_target st where st.month = t.month) as person_targets,
  (select sum(target) from target_sheet_row r where r.month = t.month) as sheet_targets
from seat_target t group by t.month order by t.month;

-- V10 (BIZ-08) Area names that contain a current holder's name.
select a.id, a.name, p.name as holder
from area a join seat s on s.area_id = a.id and s.active
join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null
join person p on p.id = h.person_id where position(lower(p.name) in lower(a.name)) > 0;

-- V11 (BIZ-09) In-database company codes in use.
select invoice_from, count(*) from sales_order group by 1;
select company, count(*) from employee group by 1;
select company, count(*) from book_doc group by 1;

-- V12 (BIZ-10) Projection drift: person.reports_to/area_id vs seats today (run just before a tick).
select p.id, p.area_id, s.area_id as seat_area
from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
join seat s on s.id = h.seat_id and s.active where p.area_id is distinct from s.area_id;

-- V13 (BIZ-12) Person-owned work held by inactive people.
select 'b2b_nbd' k, count(*) from b2b_account b join person p on p.id = b.nbd_id where not p.active and b.dropped_at is null
union all select 'b2b_crr', count(*) from b2b_account b join person p on p.id = b.crr_id where not p.active and b.dropped_at is null
union all select 'lead', count(*) from lead l join person p on p.id = l.assigned_to where not p.active and l.state = 'open'
union all select 'sample_stock', count(*) from sample_stock x join person p on p.id = x.person_id where not p.active
union all select 'complaint', count(*) from complaint c join person p on p.id = c.owner_id where not p.active
union all select 'tender', count(*) from tender t join person p on p.id = t.owner_id where not p.active;

-- V14 (BIZ-16) Index coverage on person/seat FK columns, from the catalogue.
select c.conrelid::regclass as tbl, a.attname as col
from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and c.confrelid in ('person'::regclass, 'seat'::regclass)
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- V15 (BIZ-17) People with more than one scored seat in a month (by visits/orders per seat).
select o.medrep_id, date_trunc('month', o.created_at) m, count(distinct o.seat_id)
from sales_order o where o.status <> 'cancelled' group by 1, 2 having count(distinct o.seat_id) > 1;
```

---

## 8. Open questions

1. Is PAP to stay a channel (`channel.code = 'PAP'`) or become a seat/flag on a person, as the 22 Nov rule says? Today routing needs a MedRep in channel PAP.
2. Should past sales follow the seat at the time (freeze division/channel/box on the order and on Zoho invoices) or always follow today's tree? The code does both in different reports.
3. Which target store is authoritative: `seat_target`, `sales_target` or `target_sheet_row`?
4. Is the in-database `2mg/gpi` split meant to survive the one-database-per-company model, or is it the legal-entity dimension inside one operating company (in which case it needs a table, not a CHECK)?
5. Should Dispatch and Finance bells be limited by warehouse/company/desk shift instead of "everyone with the role"?
6. With several roles per account (local `docs/ACCOUNTS-DESIGN.md` on the `hr` branch), which of the 106 SQL role literals and the trigger in 0024 should read a role table instead of `person.role`?
7. Should invoices snapshot the buyer's name, address and TIN at issue (BIR)?
8. Who owns the order state machine: should `points`, `org` and `desks` write `sales_order` directly?
9. Is `finance-hub/intercompany.ts` planned to be wired in, and against which database when each company has its own?


---

<!-- ===== 08-BACKEND-AND-PERFORMANCE.md ===== -->

# 08 · Backend structure and performance (read-only audit)

Source audited: production snapshot `origin/main` at commit `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`,
exported to `C:\tmp\audit-main`. Every reference below is `path:line` in that snapshot. Paths are
relative to `apps/api/src/` unless they start with `apps/`, `migrations/` or `scripts/`. Only code was
read. Nothing was run, no database was opened, and no measurement was taken. Each finding is tagged:

- **Confirmed**: the problem is visible in the code as written.
- **Potential**: the code allows it; whether it hurts needs measurement on the live database (section 17
  gives the read-only SQL).

Counts come from `grep` over non-test `.ts` files in `apps/api/src` (320 files, about 101,700 lines).
They are approximate where a pattern can span lines.

Contents

1. [Repository and folder structure](#1-repository-and-folder-structure)
2. [Shared services](#2-shared-services)
3. [Database access patterns](#3-database-access-patterns)
4. [Repeated SQL](#4-repeated-sql)
5. [N+1 patterns](#5-n1-patterns)
6. [Transaction boundaries](#6-transaction-boundaries)
7. [Connection pooling](#7-connection-pooling)
8. [Concurrency and race conditions](#8-concurrency-and-race-conditions)
9. [Large queries, unbounded selects, pagination](#9-large-queries-unbounded-selects-pagination)
10. [Caching](#10-caching)
11. [Background processing](#11-background-processing)
12. [Work done on every request](#12-work-done-on-every-request)
13. [DRY violations](#13-dry-violations)
14. [Validation](#14-validation)
15. [Error handling](#15-error-handling)
16. [Findings PERF-01 to PERF-18](#16-findings)
17. [Read-only SQL to measure on live](#17-read-only-sql-to-measure-on-live)
18. [Open questions](#18-open-questions)

---

## 1. Repository and folder structure

| Path | What it holds |
|---|---|
| `apps/api/src/` | 58 feature folders (orders, finance, dispatch, online, hr, org, books, bir, mr, field, tenders, points, …) plus shared files (`app.ts`, `http.ts`, `server.ts`, `types.ts`, `db/`). Each folder is normally `routes.ts` (HTTP) + `service.ts` (rules and SQL) + tests beside them (195 test files). |
| `apps/api/src/types.ts` | 9,279 lines: every API response type in one file. |
| `apps/api/migrations/` | 190 hand-written SQL files, applied in name order on each start (`db/migrate.ts`). 203 `create table` statements. |
| `apps/api/migrations-control/` | The control database (`bishnoi_control`): companies, panel logins, panel sessions, events. |
| `apps/api/scripts/` | ~45 one-off data scripts (imports from Zoho and the old CRM, data fixes, password handouts). |
| `apps/api/src/companies/` | Multi-company: registry (one database per company), router (which company answers a request), control panel routes. |
| `apps/api/src/checks/` | `integrity.ts` (data checks the Admin can run) and `scale.test.ts` (130-person visibility test). |

Largest service files (non-test): `orders/service.ts` 4,063 lines; `online/service.ts` 2,236;
`finance/service.ts` 2,200; `bir/reports.ts` 1,687; `online/websites.ts` 1,646; `org/service.ts`
1,640; `customers/service.ts` 1,229. Business rules, SQL and authorisation live together in these
files; there is no repository/data-access layer between routes and SQL.

Route count: about 760 `app.get/post/patch/...` registrations. 287 `allow(...)` calls plus many
folder-specific guards (`mayReadLedger`, `writer`, `leadGate`, `visibleOrder`, `mustSee`, …).

## 2. Shared services

| Service | Where | What every module relies on |
|---|---|---|
| `Refusal`, `readBody`, `idParam`, `allow`, `may`, `signedInWith` | `http.ts:15-132` | The error type, Zod body parsing, role checks, the signed-in middleware that also writes the activity log. |
| `rows()`, `countQueries()`, `requestMemo()`, `uncounted()`, `openDatabase()` | `db/index.ts:12-106` | Raw SQL runner, per-request query counter (sent as `Server-Timing`), per-GET memo, driver selection. |
| `change()` | `org/service.ts:489-499` | A transaction that re-projects the whole org chart onto `person` after the work (`projectOrg`). Used 22 times (org and HR writes). |
| `teamCte`, `teamIds`, `boxesUnder`, `peopleUnder` | `org/scope.ts:16-50` | "Who is this person's team" (reporting line or a picked unit). |
| `inForce()` | `org/service.ts:70` | The "seat holding is valid today" predicate (119 uses). |
| `logEvent` | `orders/events.ts` | The order timeline. |
| `notify` | `notify/service.ts:16-35` | Bell notifications (one insert per recipient). |
| `logActivity`, `whereFrom` | `audit/activity.ts:44-64` | Append-only activity log. |
| `keepFile`, `bytesOf` | `files/store.ts:178-228` | Photo shrinking, bucket or row storage, 40 MB in-memory LRU. |
| `companyNow`, `companyKey`, `asCompany` | `companies/context.ts` | AsyncLocalStorage company context; cache keys per company. |
| Desk share-out | `desks/service.ts:62-108` | Gives waiting orders to started desk people; run after every POST (`app.ts:221-226`). |

## 3. Database access patterns

Driver: `postgres` (postgres.js) through `drizzle-orm/postgres-js` online, PGlite locally
(`db/index.ts:85-106`). Drizzle is used almost only as a driver and a `sql` template builder.

| Pattern | Count (non-test `src`) |
|---|---|
| `sql\`` template tags | 4,618 |
| `rows<T>(db, sql\`…\`)` calls (raw SQL with a hand-written row type) | 2,146 |
| `db.execute(` / `tx.execute(` | 765 |
| Drizzle query builder `.select(` / `.insert(` / `.update(table)` / `.delete(table)` | 11 / 6 / 30 / 14 |
| `sql.join(` (composed lists, IN lists, SET clauses) | 204 |
| `sql.raw(` | 46 in `src`, 6 in `scripts` (all listed in 09, section 9) |
| `Promise.all` (parallel queries) | 205 |
| Tables declared in the Drizzle schema (`db/schema.ts`) | 4 (`channel`, `area`, `person`, `session`) of ~203 |

How SQL is composed: fragments are `SQL` values built by small functions (`teamCte(me)`,
`inForce("h", today)`, `AT_DESK[desk]`, `startedSql(desk, …)`) and spliced into larger templates.
Values are always bound parameters through the template. Identifiers that vary come from constant maps
passed through `sql.raw` (for example `desks/service.ts:38-43`, `hr/people.ts:718-774`). Row types are
asserted by generics (`rows<{ id: number }>`), so a renamed or dropped column is not caught by the
compiler: only by tests.

## 4. Repeated SQL

| Repeated logic | Copies | Where (examples) |
|---|---|---|
| "Person and everyone under them" recursive CTE over `person.reports_to` (`union all select p.id from person p join team t on p.reports_to = t.id`) | ~26 inline copies in 21 files, plus 3 helpers that do the same (`org/scope.ts:37-50`, `customers/service.ts:145-150`, `mr/access.ts:72-74`) | `orders/service.ts`, `sales/service.ts`, `team/service.ts`, `hr/leave.ts`, `hr/forms.ts`, `hr/attendance.ts`, `field/*.ts`, `samples/service.ts`, `targets/service.ts`, `speed/service.ts`, `worklog/service.ts`, `notify/service.ts`, `decisions/service.ts`, `calls/service.ts`, `automations/daily.ts` |
| "Seat holding in force today" written out instead of `inForce()` (`h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or …)`) | 26 inline in 16 files | `auth/sessions.ts:140-146`, `auth/local-open.ts:35-36`, `app.ts:442-443`, `app.ts:709-710`, `org/scope.ts:28-29` |
| Same predicate with `current_date` (server time zone, not Manila) | 2 files | `account/admin-accounts.ts:27`, `hr/sheets.ts:135-136` |
| "Main seat of a person" (`order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id limit 1`) | at least 5 | `auth/sessions.ts:140-147`, `auth/local-open.ts:33-37`, `org/service.ts:1233-1236`, `account/admin-accounts.ts:26-28`, `app.ts:440-445` |
| ISO timestamp formatting `to_char(… at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` | 39 literal copies; 4 separate helper functions doing the same (`inventory/service.ts:42`, `hr/papers.ts:53`, `online/websites.ts:1284`, `tenders/fetch-now.ts:148`) | |
| Manila date `(now() at time zone 'Asia/Manila')::date` | 82 | everywhere |
| Role lists as string literals in SQL (`role in ('team_lead', 'manager')`, `role not in ('ceo','admin','hr')`) | 26 | `account/admin-accounts.ts:24`, `account/admin-dashboard.ts:26`, `org/service.ts:1460` … |
| Desk "done today" counters | 3 near-identical subqueries | `desks/service.ts:116-121` |
| Lead-number counter `with next as (update counter set value = value + 1 where name = 'lead' …)` | 6 copies | `online/conversation.ts:110`, `online/legacy-import.ts:200`, `online/service.ts:1389,1439`, `online/websites.ts:859,1026` |

## 5. N+1 patterns

A heuristic scan found 64 loops that `await` a query on each turn. Most are bounded write loops
(the lines of one order). The ones that matter, because they run often or over a whole table:

| file:line | Loop | Per turn | Runs |
|---|---|---|---|
| `desks/service.ts:76-100` (`shareOut`) | every waiting, unassigned order at a desk | update order, insert assignment, `logEvent`, `notify` (4+ queries) | after **every** successful POST, for all 3 desks (`app.ts:221-226`) |
| `desks/service.ts:176-182` (`startPerson`) | the person's open orders | update, event, insert | on Stop |
| `org/service.ts:279-283` and `284-306` (`projectOrg`) | every seat, then every person | an `update` when something differs | inside every `change()` (22 callers: every HR record edit, seat change, move) and on each start |
| `org/service.ts:321-326` (`projectOrg`) | every channel | `update channel` | same |
| `places/follow.ts:88-100` (`followMap`) | every active doctor and hospital with a town | update customer, insert move | when a map place moves (all customers) |
| `places/follow.ts:63-66` (`endStaleSplits`) | each stale split | update | map changes |
| `notify/service.ts:29-35` (`notify`) | each recipient | insert | on most workflow steps; payroll release notifies every slip holder |
| `hr/payroll.ts:503-508` | each payslip | insert | payroll release |
| `mr/day.ts:79-90` (`allowanceLines`) | each allowance head | insert | each field day |
| `scores/service.ts:625-641` (`lockMonth`) | each person × recipe | count, delete, insert, plus `measure()` queries | on start (`companies/start.ts`, `lockDue` up to 12 months back) |
| `orders/service.ts:2728-2732`, `3434` | order lines | insert | order create / revise (bounded) |
| `companies/router.ts:59-66` (`pageOwners`) | every company | one query | at most each minute, on Messenger webhooks |
| `companies/registry.ts:294-297` (`byLoginEmail`) | every company | one query | **every sign-in** with a full email when several companies run |
| `app.ts:365-376` (`openFor`), `app.ts:604-611` (`keptWithWho`) | each account kept on the browser (max 5) | `sessionOf` / `whoIs` | sign-in, account list |

Reading paths are mostly single set-based queries with correlated subqueries; the code comments
themselves record one page that made 1,562 queries before `requestMemo` (`db/index.ts:33-37`).

## 6. Transaction boundaries

- 253 `db.transaction(` call sites, plus 22 `change()` calls (each a transaction). 114 `for update`
  row locks, 11 `pg_advisory_xact_lock` uses (`account/profile.ts:177`, `account/sign-up.ts:69`,
  `customers/service.ts:940,969`, `hr/timekeeping.ts:256`, `online/conversation.ts:40`,
  `online/websites.ts:559,996`, `org/service.ts:745`, `points/website.ts:105,163`).
- No isolation level is set anywhere (`serializable`/`repeatable read`: 0 hits): everything runs at
  READ COMMITTED, so correctness relies on the explicit locks above.
- Files are stored before the transaction by design (`files/store.ts:173-176`), so a rolled-back
  transaction leaves an orphan object in the bucket (by design; no sweeper).
- Multi-step writes **outside** a transaction (heuristic: two or more writes on `db`, no
  `transaction` in the function): 29 functions. Those touching people, money or history:

| file:line | Function | Writes |
|---|---|---|
| `hr/people.ts:813-825` | `personBack` | reactivate person, delete sessions, reactivate employee, HR event |
| `org/service.ts:1217-1230` | `resetPassword` | update password, delete sessions, account event |
| `scores/service.ts:637-641` | `lockMonth` | delete then insert a month's score card |
| `auth/desk-password.ts:39-44` | `saveDeskPassword` | upsert setting, delete desk sessions |
| `targets/service.ts:220` | `setSeatTarget` | delete then insert |
| `tenders/service.ts:340` | `moveTender` | two updates |
| `b2b/service.ts:221` | `logCall` | two inserts |
| `auth/two-step.ts:261` | `makeTicket` | delete expired, insert |
| `online/websites.ts:1192`, `1130`; `online/catalog.ts:168` | website pushes | several |
| `books/zoho.ts:677,763,908,952,1035`; `books/ledger.ts:242` | Zoho imports | several |

## 7. Connection pooling

- `db/index.ts:85-95`: one postgres.js pool per database, `max = DATABASE_POOL` (default **10**),
  `idle_timeout` 120 s, `connect_timeout` 15 s, `max_lifetime` 30 min, prepared statements off when
  the URL looks like a pooler.
- Multi-company (`companies/registry.ts:84-99`): `open(name)` caches one pool per company database,
  plus one for the maintenance connection (`open(null)`, used for `create database`) and one for
  `bishnoi_control`. Worst case connections from one API process: `10 × (companies + 2)`.
- No `statement_timeout`, `lock_timeout` or `idle_in_transaction_session_timeout` is set in code or
  migrations (0 hits). A stuck query or a transaction waiting on a row lock waits without limit.
- PGlite locally is single-connection; tests and local runs cannot show pool contention.

## 8. Concurrency and race conditions

What is safe (Confirmed in code):
- Numbering: order, return, lead, complaint, sample, HR document and invoice numbers come from the
  `counter` table updated inside the same transaction (`orders/service.ts:2724-2727`,
  `finance/service.ts:347-356`, `returns/service.ts:180`, `online/service.ts:1389`). Row lock on
  `counter` serialises them; numbers are gapless. Cost: every order creation in a company serialises
  on one row (`counter.name = 'order'`) until its transaction commits.
- Stock: `stock.qty integer not null check (qty >= 0)` (`migrations/0002_inventory.sql:91`) plus
  `for update` (`inventory/service.ts:895`): a decrement below zero fails in the database.
- Points: `lockAccount` then balance check (`points/service.ts:228-238`, `372-381`).
- Login tries: counted in the database before checking (`auth/guard.ts:60-73`).
- Customer phone and PRC duplicates on the manual path: advisory lock then check
  (`customers/service.ts:938-985`).

Races and lock-order problems:
- **Desk share-out locks every waiting order on each POST** (`desks/service.ts:68-74`, `for update of o`
  ordered by `status_since, id`), while `evenOut` locks the same rows in the **opposite** order
  (`desks/service.ts:199-205`, `order by o.status_since desc, o.id desc`) and `startPerson` locks a
  subset (`desks/service.ts:172-175`). Two requests running these at once can deadlock; there is no
  retry on `40P01` anywhere (PERF-02).
- **Online case → patient**: select by phone, then insert, without the advisory lock the manual path
  uses (`online/service.ts:2038-2071`); business buyers are inserted with no duplicate check at all
  (`online/service.ts:2021-2027`). No unique index on `customer.phone_key`
  (`migrations/0006_customers.sql:43`). See SEC-09.
- **Score cards**: `lockMonth` reads "is it locked?", deletes and inserts without a transaction or lock
  (`scores/service.ts:630-641`); two processes starting together (or the Admin's "lock again" during a
  start) can write duplicates.
- **Migrations**: no advisory lock around `migrate()` (`db/migrate.ts:33-64`); two instances starting
  together race (the second fails its transaction on `schema_migration`'s primary key).
- **In-memory counters**: per-device login tries (`auth/guard.ts:47`) and desk-password tries
  (`app.ts:412`) live in process memory; with two processes, or after a restart, the limits reset.
- **Sort order of seat holders**: `personOfSeatLogin` takes the earliest holder when two holdings
  overlap (`org/service.ts:146-148`); only open-ended holdings are unique
  (`migrations/0026_org.sql:79`).

## 9. Large queries, unbounded selects, pagination

- Fixed caps instead of paging: `limit 200` ×22, `limit 100` ×11, `limit 500` ×10, `limit 5000` ×9,
  `limit 300` ×9, `limit 400` ×6, `limit 1000` ×3. Lists beyond the cap are silently cut (for example
  Admin accounts `account/admin-accounts.ts:37` limit 500; points accounts
  `points/service.ts:293` limit 200; message threads `messages/service.ts:184` limit 200).
- Offset paging in 14 places (`orders/service.ts:389,1568`, `customers/service.ts:500`,
  `finance/service.ts:1244,1442`, `dispatch/service.ts:790`, `audit/trail.ts:102`, `books/*.ts`,
  `overview/service.ts:57`, `tenders/finder.ts:640`). Keyset paging: none. `page` is not capped, so a
  large page number makes Postgres walk and discard rows.
- Whole-table reads on growing tables (no limit, by design for reports): `books/crm.ts:35-38,116`
  (`stock_move`), `bir/reports.ts:1471` (`stock_move`), `b2c/service.ts:58-64` (`lead_message` with a
  correlated `min()` per message), `account/admin-dashboard.ts:45,82-95` (`activity_log`),
  `checks/integrity.ts:70` (`stock` ∪ `stock_move`), `places/follow.ts:80-86` (all doctors/hospitals).
- Desk counters run a correlated `count(*)` over `sales_order` per desk person
  (`desks/service.ts:116-130`); `sales_order.manage_by`, `finance_by`, `dispatch_by`, `approved_by`,
  `finance_checked_by`, `packed_by` have no index (section 17 query 1 verifies).
- Foreign keys without a leading-column index: about 315 of 493 by a static scan of the migrations
  (approximate: inline `unique` is not always parsed). Hot ones: most `sales_order.*_by` columns,
  `sales_order.channel_id`, `warehouse_id`, `doctor_id`; `order_item.medicine_id`;
  `stock_move.batch_id`, `warehouse_id`, `by_person`; `payment.*`; `lead.created_by`, `doctor_id`;
  `notification.order_id`; `points_entry.order_id`. Runtime impact is Potential.

## 10. Caching

| Cache | Where | Keyed per company | Lifetime |
|---|---|---|---|
| Per-GET memo | `db/index.ts:38-47` | per request | request |
| Department portal stats | `portal/service.ts:230-236` | yes (`companyKey`) | 5 min |
| Company score cards | `scores/service.ts:784` | yes | timed |
| Area names | `places/area-names.ts:19` | yes | 60 s, refreshed on every `/api/*` request |
| Attendance "last seen" | `hr/attendance.ts:53` | yes | 2 min |
| Messenger page owners | `companies/router.ts:52-81` | n/a | 60 s |
| File bytes LRU | `files/store.ts:193-206` | content hash | 40 MB |
| Logo bytes | `online/quotation.ts:193-200` | **no**: one 2MG logo for every company | process |
| Login device tries, desk tries | `auth/guard.ts:47`, `app.ts:412` | per app instance | process; never pruned |

There is no shared cache (no Redis); everything is per process.

## 11. Background processing

All in the API process, started from `server.ts`:
- `companyTick` every 15 min for each company (`server.ts:42,73-78`): planner analysis (PGlite only),
  score locking, ending open days, daily automations.
- Channel jobs every 30 s per company (`online/inbox.ts:361-365`): Messenger pages and mailboxes,
  webhook event draining, deletion of old `inbox_event` rows.
- Keep-awake self-visits (`keep-awake.ts:44-64`).
- `readyCompany` on each start (`companies/start.ts`): migrations, `projectOrg`, `fillOrderSeats`,
  `lockDue`, `endDaysLeftOpen`, automations; sequential per company before the server listens.
- The tender finder runs outside the API (GitHub workflow, `workers/tender-finder`).

No job queue, no leader election, no record of a job run besides log lines. Running two API
instances would run every job twice.

## 12. Work done on every request

| Step | Where | Writes? |
|---|---|---|
| Query counter and slow-request note (≥ 800 ms inserts into `slow_request`; 2% of those also delete old rows) | `app.ts:130-146` | yes, sometimes |
| `keepAreaNames` (refresh at most each 60 s) | `app.ts:217-220` | no |
| `whoIs`: one query joining session, person, channel, area, boss, viewer, with 5 correlated subqueries and 3 SQL function calls | `auth/sessions.ts:111-161` | no |
| Session `last_seen_at` / `expires_at` update (≤ once a minute, or once a day for expiry) | `auth/sessions.ts:166-173` | yes |
| `markSeen` attendance (≤ every 2 min per person) | `app.ts:188`, `hr/attendance.ts` | yes |
| `pickedUnit` when `?unit=` | `app.ts:203-204` | no |
| Activity log insert for every non-GET with status < 400 or 403 | `http.ts:91-107` | yes |
| `shareOutAll`: 3 transactions locking waiting orders, after every POST with status < 300 | `app.ts:221-226` | yes |

## 13. DRY violations

- Authorisation helpers are named per folder (`allow`, `mayReadLedger`, `writer`, `leadGate`,
  `visibleOrder`, `mustSee`, `approvesBids`, `mayWork`, `privateShut`, …); a heuristic found 191
  exported service functions taking `me` with none of these names in their body (many delegate or are
  guarded at the route, so most are false positives, but nothing central can list who may call what).
- Team recursion, seat-in-force, main-seat, timestamp and counter SQL repeated (section 4).
- Role sets are declared per module (`ORG_CHANGE_ROLES`, `HR_WRITE_ROLES`, `ACCOUNT_ROLES`,
  `POINTS_WRITE_ROLES`, `STOCK_ROLES`, `LEAD_WORK_ROLES`, …) and repeated as SQL literals.
- Upload handling is copied in 16 route handlers (`parseBody` + size check + `instanceof File`), each
  with its own MIME list (`orders/service.ts:3639`, `customers/service.ts:720`, `mr/visits.ts:73`,
  `mr/expenses.ts:25`, `hr/leave.ts:64`, `hr/papers.ts:25`, `field/expenses.ts:25`,
  `books/actions.ts:824`, `online/service.ts:76`).
- Order code prefix and logo are hard-coded to 2MG (`orders/service.ts:2726`,
  `online/quotation.ts:197`) although numbering per company exists for invoices.

## 14. Validation

- 310 `readBody(c, schema)` calls (Zod). Unknown keys are stripped (Zod default), so request bodies
  cannot add columns. Only two handlers read JSON without Zod: `/dev/website-status`
  (`online/channel-routes.ts:286`, developer-only) and `/api/ps-philgeps/laptop`
  (`tenders/routes.ts:194`, its own checks in `laptopStep`).
- Loose shapes: `z.record(z.string(), z.unknown())` for imports and robot data
  (`checks/routes.ts:41-61`, `customers/routes.ts:169`, `mr/routes.ts:190`, `tenders/routes.ts:243,293`).
- Multipart bodies are read with `parseBody()` and checked by hand.
- Query-string parameters are mostly read raw (`c.req.query()`), then mapped through constant maps.
  `sorts[asked.sort]` (`books/items.ts:50`, `books/customers.ts:48`) is an object lookup with a user
  key; a prototype key falls back to a non-SQL value and becomes a 500, not an injection.

## 15. Error handling

- `app.onError` (`app.ts:159-183`): `Refusal` becomes a JSON 4xx; anything else is logged with a short
  reference and answered as a generic 500.
- No mapping of Postgres errors: unique violations (23505), check violations (23514), deadlocks (40P01)
  and serialisation failures become 500s (0 hits for these codes).
- `logActivity` and several background steps swallow errors by design (`audit/activity.ts:52-63`,
  `app.ts:218,225`).
- `console.error(..., error)` prints whole error objects; Postgres errors carry `detail` with the
  conflicting values (see SEC-18).

---

## 16. Findings

| ID | Severity | Status | Finding | Where |
|---|---|---|---|---|
| PERF-01 | High | Confirmed (runtime cost Potential) | **Desk share-out on every POST.** After any successful POST by anyone, `shareOutAll` runs three transactions, each `SELECT … FOR UPDATE` over every order waiting at that desk, then 4+ queries per order given out. This adds locks and writes to unrelated requests (a MedRep saving a visit) and makes every POST wait on desk rows held by other requests. The events and notifications are also written "by" whoever posted. | `app.ts:221-226`; `desks/service.ts:62-108` |
| PERF-02 | High | Confirmed (lock order) / Potential (frequency) | **Deadlock-prone lock order, no retry.** `shareOut` locks waiting orders ascending, `evenOut` descending, `startPerson` a subset; all can run concurrently (PERF-01). No handling of 40P01 anywhere, so a deadlock is a 500 for the user. | `desks/service.ts:73`, `:205`, `:174`; `app.ts:159-183` |
| PERF-03 | Medium | Confirmed | **Fixed per-request overhead, writes on GET.** Every signed-in request runs the large `whoIs` query (5 correlated subqueries, 3 SQL functions), may update `session`, may write attendance, refreshes area names, and (for changes) inserts an activity line. `GET /api/desk/:desk/team` also shares out orders (writes). | `auth/sessions.ts:111-173`; `app.ts:188,217-235`; `http.ts:91-107` |
| PERF-04 | Medium | Confirmed | **Whole-chart re-projection on each org/HR change.** `change()` runs `projectOrg` (reads all units, seats, people; updates rows one by one) inside every HR record edit, seat change and move, holding the transaction open meanwhile. | `org/service.ts:196-327,489-499`; `hr/people.ts:514,764` |
| PERF-05 | Medium | Confirmed | **Row-by-row territory moves.** `followMap` loads every active doctor/hospital and updates each one with its own statement (plus a move row). | `places/follow.ts:74-100` |
| PERF-06 | Medium | Confirmed | **Connection budget and no timeouts.** 10 connections per company database plus control and maintenance pools per process; no statement, lock or idle-in-transaction timeout. A slow report or a held lock can exhaust a company's pool. | `db/index.ts:85-95`; `companies/registry.ts:84-99` |
| PERF-07 | Medium | Confirmed | **Database errors are 500s.** Unique, check, deadlock and serialisation errors are not mapped to 409/retry. | `app.ts:159-183` |
| PERF-08 | Medium | Confirmed | **Silent truncation and offset paging.** About 70 fixed `limit` caps, 14 offset pagers, no keyset paging, uncapped `page`. | section 9 |
| PERF-09 | Medium | Potential | **Unindexed foreign keys on hot tables** (about 315 of 493 by static scan), notably `sales_order` desk-owner and actor columns used in per-person counts. | `migrations/0008_orders.sql:39-43`; `desks/service.ts:116-130` |
| PERF-10 | Medium | Confirmed | **Unbounded growth.** Expired `session` rows are never purged (only explicit deletes); `activity_log` grows by one row per change and sign-in, append-only, unpartitioned; `notification`, `order_event`, `lead_message` have no retention. | `auth/sessions.ts`; `audit/activity.ts`; `migrations/0187_acting_and_activity_log.sql` |
| PERF-11 | Medium | Confirmed | **Single-instance assumptions.** Timers, channel polling, migrations, login and desk try-counters and caches are per process with no leader election or migration lock. A second instance (Coolify scale or a rolling deploy overlap) would double-run jobs and race migrations. | `server.ts:38-79`; `online/inbox.ts:361-365`; `db/migrate.ts:33-64`; `auth/guard.ts:47`; `app.ts:412` |
| PERF-12 | Low | Confirmed | **No typed schema.** 4 of ~203 tables are declared in Drizzle; 2,146 `rows<T>` calls assert their own row types. Column renames are invisible to the compiler. | `db/schema.ts`; section 3 |
| PERF-13 | Low | Confirmed | **Repeated SQL and a time-zone slip.** ~26 inline team CTEs, 26 inline seat-in-force predicates, 39 timestamp formats, 6 lead counters. Two places use `current_date` (server time zone) instead of Manila, so "today's seat" is wrong between 00:00 and 08:00 Manila if the server runs in UTC. | section 4; `account/admin-accounts.ts:27`; `hr/sheets.ts:135-136` |
| PERF-14 | Low | Potential | **Recursive team queries have no cycle guard.** `union all` over `reports_to` loops forever if a reporting cycle appears; cycles are only detected after the fact by a data check. | `org/scope.ts:40-50`; `customers/service.ts:145-150`; `checks/integrity.ts:121` |
| PERF-15 | Low | Confirmed | **Multi-step writes outside transactions** (29 functions; key ones listed in section 6): partial failure leaves a reactivated person without employee status, a password changed with old sessions alive, a score card deleted but not rewritten. | `hr/people.ts:813-825`; `org/service.ts:1217-1230`; `scores/service.ts:637-641` |
| PERF-16 | Low | Confirmed | **Heavy, sequential start-up per company** (migrate, projectOrg, fillOrderSeats, lockDue over 12 months, endDaysLeftOpen) before the server listens; with several companies start time grows linearly. | `companies/start.ts`; `server.ts:46-77` |
| PERF-17 | Low | Confirmed | **Large in-memory bodies.** 50 MB limit for every `/api/*` request, parsed whole; xlsx entries capped at 64 MB each but not in total. | `app.ts:151`; `reports/xlsx-read.ts:9,38` |
| PERF-18 | Info | Confirmed | Good practice worth keeping: in-transaction gapless counters, DB check on stock, explicit row locks (114), advisory locks for duplicate checks, query count in `Server-Timing`, slow-request log, `requestMemo`. | section 8 |

---

## 17. Read-only SQL to measure on live

Run per company database (`co_<orgId>` and the home database) with a read-only role. All are SELECT
or SHOW. None prints personal data.

```sql
-- 1. Foreign keys without an index whose first column is the FK column
select c.conrelid::regclass as table_name, a.attname as column_name
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and array_length(c.conkey, 1) = 1
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- 2. Biggest tables and their growth candidates
select relname, n_live_tup, n_dead_tup, pg_size_pretty(pg_total_relation_size(relid)) as total_size,
       seq_scan, idx_scan, last_autovacuum, last_autoanalyze
from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 30;

-- 3. Tables read mostly by sequential scans
select relname, seq_scan, seq_tup_read, idx_scan, n_live_tup
from pg_stat_user_tables where seq_scan > 0 order by seq_tup_read desc limit 20;

-- 4. Expired sessions never cleaned
select count(*) filter (where expires_at <= now()) as expired,
       count(*) filter (where expires_at > now()) as live,
       count(*) filter (where desk is not null and expires_at > now()) as live_desk_screens
from session;

-- 5. Activity log volume per day (last 30 days)
select (at at time zone 'Asia/Manila')::date as day, kind, count(*)
from activity_log where at > now() - interval '30 days' group by 1, 2 order by 1 desc, 3 desc;

-- 6. Slow screens recorded by the app itself
select method, path, count(*) as slow_calls,
       percentile_cont(0.5) within group (order by ms) as p50_ms, max(ms) as max_ms,
       round(avg(queries)) as avg_queries
from slow_request where at > now() - interval '14 days'
group by 1, 2 order by slow_calls desc limit 30;

-- 7. Deadlocks and conflicts since stats reset
select datname, deadlocks, conflicts, xact_commit, xact_rollback, stats_reset
from pg_stat_database where datname = current_database();

-- 8. Connections now (run on the server, any database)
select datname, usename, state, count(*) from pg_stat_activity group by 1, 2, 3 order by 4 desc;
show max_connections;

-- 9. Timeouts in force for the app's role
select name, setting from pg_settings
where name in ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout', 'deadlock_timeout');

-- 10. Orders waiting at each desk (size of the share-out lock set); adjust the status list to AT_DESK
select status, count(*) from sales_order group by status order by 2 desc;

-- 11. Reporting-line cycles (should be zero rows)
with recursive up as (
  select id as start, reports_to as at, 1 as depth, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.depth + 1, u.path || p.id
  from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and u.depth < 50)
select start, depth from up where at = start limit 20;

-- 12. Score-card duplicates (lockMonth race)
select person_id, month, (recipe = 'field') as field, count(*)
from score_month group by 1, 2, 3 having count(*) > 1;

-- 13. Most expensive statements, if pg_stat_statements is installed
select calls, round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms,
       left(regexp_replace(query, '\s+', ' ', 'g'), 160) as query
from pg_stat_statements order by total_exec_time desc limit 25;
```

## 18. Open questions

1. How many API instances run in Coolify, and can a deploy overlap two of them? (PERF-11)
2. What is `DATABASE_POOL` online, how many company databases exist, and what is the server's
   `max_connections`? Is a pooler (pgBouncer/Supavisor) in front? (PERF-06)
3. Is `pg_stat_statements` enabled on the live server? Without it, PERF-01/03/09 cannot be sized.
4. What time zone does the live Postgres use (`show timezone`)? (PERF-13)
5. Is the desk share-out on every POST intended, or was it meant only for order-changing routes? (PERF-01)
6. Is there any backup/retention policy for `activity_log`, `session`, `notification`? (PERF-10)


---

<!-- ===== 09-SECURITY-AND-INTEGRITY.md ===== -->

# 09 · Security and data integrity (read-only audit)

Source audited: production snapshot `origin/main` at commit `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`,
exported to `C:\tmp\audit-main`. Every reference below is `path:line` in that snapshot. Paths are
relative to `apps/api/src/` unless they start with `apps/`, `migrations/` or `scripts/`. Only code was
read. Nothing was run, no database was opened, no secret or environment value was read. Each finding is
tagged:

- **Confirmed**: visible in the code as written.
- **Potential**: the code allows it; whether it has happened needs the live data (section 16).

Exploit detail is limited to one line per finding. Authentication internals are covered in depth in
`03-AUTHENTICATION-FLOW.md`; this file covers what that one does not, and cross-references it.

Contents

1. [Privilege escalation](#1-privilege-escalation)
2. [Authentication ambiguity](#2-authentication-ambiguity)
3. [Cross-company access](#3-cross-company-access)
4. [Orphaned records (FK coverage)](#4-orphaned-records)
5. [Duplicate identities](#5-duplicate-identities)
6. [Credential copies and synchronisation](#6-credential-copies-and-synchronisation)
7. [Missing database constraints](#7-missing-database-constraints)
8. [Unsafe SQL construction: every `sql.raw`](#8-unsafe-sql-construction)
9. [Sensitive information exposure](#9-sensitive-information-exposure)
10. [File uploads](#10-file-uploads)
11. [Cookies and CSRF](#11-cookies-and-csrf)
12. [Rate limiting](#12-rate-limiting)
13. [Audit trail](#13-audit-trail)
14. [Unauthenticated routes](#14-unauthenticated-routes)
15. [Findings SEC-01 to SEC-20](#15-findings)
16. [Read-only SQL to verify on live](#16-read-only-sql-to-verify-on-live)
17. [Open questions](#17-open-questions)

---

## 1. Privilege escalation

How a role is decided: `person.role` is written by `projectOrg` from the person's main seat's
`module` (`org/service.ts:284-306`, line 289), except that `ceo`/`admin` are kept and never given by
a seat (`TOP_ROLES`, `org/service.ts:52-63`). `whoIs` reads `person.role` on each request
(`auth/sessions.ts:118-131`). Every route checks the role in code (`allow`, `http.ts:126-132`, or a
folder-specific guard).

| Path to more power | Who | Guard | Where |
|---|---|---|---|
| Make a seat with any non-top `module` (finance, management, dispatch, hr, …) and fill it with a person | HR (`ORG_CHANGE_ROLES = ["hr"]`) | `allow`; top roles refused (`refuseTopSeat`, filled seat can't change to/from top) | `org/service.ts:40,52-63,831-880,1007-1016` |
| HR fills a seat with **themselves** | HR | no self-check found in `fillSeatIn` | `org/service.ts:1018-1030` (Potential) |
| Reset any account's password or change its login email, including the CEO and other Admins | Admin (`ACCOUNT_ROLES = ["admin"]`) | only "not yourself" | `org/service.ts:1217-1245`; `hr/people.ts:565-612` |
| Act through any account after re-typing own password | Admin | password (+ TOTP if on); logged | `app.ts:749-782` |
| Look (read-only) as anyone | CEO, Admin | logged at start/end only | `app.ts:696-745` |
| Look as people under them | team lead, manager | team check | `app.ts:700-713` |
| Open the Management, Finance or Dispatch desk screen | anyone holding the **one** desk password | password, 5 tries / 15 min per desk | `auth/desk-password.ts:18,47-51`; `app.ts:414-457` |
| Reset a company's System admin password | control-panel login | panel session | `companies/registry.ts:412-431` |

Mass assignment: request bodies are Zod objects (unknown keys stripped) and updates name their
columns explicitly; the one dynamic `SET` builder (`hr/people.ts:707-760`) iterates a fixed column map
(`RECORD_COLUMNS`, `hr/people.ts:615`). No mass-assignment path was found.

Routes missing a signed-in guard: computed over all ~760 routes (section 14). All non-public routes are
behind `signedIn` (directly or by a folder `app.use`). Role checks happen in services; a heuristic
listed 191 exported service functions with no recognisable check in their own body. Spot checks
(books statements, payroll register, prices, stock, papers, lead files) found a check in a helper each
time, but `companyPapers` (`tenders/service.ts`, read of the company's licence papers) has none: any
signed-in person can list them.

## 2. Authentication ambiguity

Sign-in order (`app.ts:464-533`): `personOfSeatLogin` first (seat login, with or without the
company's login domain, `org/service.ts:129-151`), else `lower(person.email) = lower(typed)`.

- A person can sign in with up to three strings: the bare seat login (`hos1`), the seat login with the
  domain, and their own email. A desk screen opens as the desk's lead seat holder with a fourth secret.
- An email whose local part equals an active seat login **and** whose domain is the company's login
  domain is always taken as the seat: its owner cannot sign in by email (the known `fin1@…` case in
  03, section 9).
- Seat login uniqueness: `seat_login_once` on `lower(login)` for active seats
  (`migrations/0027_seat_logins.sql:6`). Email uniqueness: `person_email_once` on `lower(email)`
  (`migrations/0001_people.sql:44`). Nothing stops `person.email = 'x@<domain>'` and a seat login `x`
  from coexisting.
- Two holdings of one seat that overlap in dates are allowed (`seat_holder_one` covers only
  open-ended holdings, `migrations/0026_org.sql:79`); the seat login then signs in the earliest one
  (`org/service.ts:146-148`).
- Several companies: a full email picks the company that has that email first, the login-domain
  company tried first, others in list order (`companies/registry.ts:291-298`,
  `companies/router.ts:146-153`). The same email in two companies is resolved silently.
- Enumeration: a login with no password yet gets a distinct 403 `password_pending` before any password
  is checked (`app.ts:495-503`); an unknown login skips scrypt, so it answers faster than a known one
  (`app.ts:491-494`). The control panel does burn a dummy scrypt (`companies/control-routes.ts:175-178`);
  the main login does not.

## 3. Cross-company access

Design: one database per company; the router picks the database from the email at sign-in, else the
`org` cookie (`companies/router.ts:136-185`). A session token exists only in its company's database,
so changing the cookie opens nothing (`companies/router.ts:16-17`). Kept accounts of other companies
are checked in their own database (`app.ts:335-336`, `companies/router.ts:97-108`).

Checked and fine: caches use `companyKey` (`portal/service.ts:230`, `scores/service.ts:784`,
`places/area-names.ts:19`, `hr/attendance.ts:53`, desk tries `app.ts:425`); `createApp` is built per
company so `passwordGuard`'s device map is per company (`app.ts:127`).

Leaks across companies (data integrity rather than access):
- Order codes are `'2MG-' || (500000 + n)` in every company (`orders/service.ts:2726`).
- Quotation PDFs embed the 2MG logo for every company (`online/quotation.ts:193-200`).
- All companies' files share one bucket with content-hash keys and no company prefix
  (`files/store.ts:135-155,185-186`): a company's files cannot be listed, exported or erased alone.
- One `SECRETS_KEY` seals every company's channel secrets and TOTP secrets (`online/secrets.ts:8-14`).
- The control panel can reset any company's System admin (`companies/registry.ts:412-431`).

## 4. Orphaned records

FK discipline is strong: 493 `references` across the migrations and **0** `on delete cascade`. A
static scan of every `*_id`, `*_by`, `by_person` column of type bigint/integer found only one without a
foreign key: `activity_log.session_id` (`migrations/0187_acting_and_activity_log.sql:17`), deliberate
because sessions are deleted.

Places where an id lives without a foreign key:
- JSON: `lead_message.files` holds `fileId` values (`online/conversation.ts:120-133`); `returns.lines`,
  `payslip.slip`, `score_month.kpis` are JSON documents.
- Text references: `stock_move.ref` (order/receipt code, `migrations/0002_inventory.sql:106`),
  `points_entry.reference`, `book_link`-style links by code (`books/statements.ts:344`
  `o.code = x.ref`).
- Arrays: `person.approves` (division codes), `area.cities`.
- Files: bucket objects referenced by `store_key` have no reverse check; a failed transaction after
  `keepFile` leaves an unreferenced object (`files/store.ts:173-176`).

## 5. Duplicate identities

People:
- `person.email` is nullable; uniqueness only on non-null `lower(email)`. Seat logins carry identity
  for most staff, so two `person` rows for one human are possible: e.g. the Admin's "empty shell"
  account (`account/admin-accounts.ts:58-81`) plus an accepted sign-up (`account/sign-up.ts`), or a
  leaver re-added as new instead of `personBack` (`hr/people.ts:813`).
- `employee_code` is unique per company only when set (`migrations/0037_hr_people_and_joining.sql:54`).
- Name duplicates are serialised only on the profile path (`account/profile.ts:177`).

Customers:
- No unique constraint on `customer.phone_key` (`migrations/0006_customers.sql:43`, plain index).
- Manual add: advisory lock on phone/PRC then check (`customers/service.ts:938-985`). Correct.
- Online case → customer: select by phone, then insert, **without** that lock
  (`online/service.ts:2038-2071`); business buyers inserted with no duplicate check
  (`online/service.ts:2021-2027`); Zoho import inserts directly (`zoho/import.ts:332`). Shared family
  phones are knowingly merged into one customer with a note (`online/service.ts:2045-2056`).

## 6. Credential copies and synchronisation

| Secret | Kept where | Notes |
|---|---|---|
| Person password | `person.password_hash` (scrypt, `auth/password.ts`) | The source of truth. |
| Copy of the password hash | `sign_in_ticket.password_hash` (`migrations/0143_profile_and_two_step.sql:44-48`) | Binds a TOTP step to the password; compared by equality (`app.ts:549`). |
| Password hash used as an HMAC key | "known device" cookie signature (`auth/guard.ts:22-38`) | A leaked hash lets someone forge device cookies (more login tries); a new password voids them. |
| Password hash as a concurrency token | `letIn` and password change update `where password_hash = <old>` (`app.ts:347-362`, `app.ts:834-837`) | Any second copy of the hash breaks this check. |
| Desk password | `setting.value->>'hash'` under key `desk_password` (`auth/desk-password.ts:18,39-44`) | **One** hash for all three desks. |
| Person PIN | `person.pin_hash` (`migrations/0141_person_pin.sql:4-8`) | Introduced 21 Nov; no code reads or writes it now (verify on live whether values remain). |
| Sign-up link | `sign_up` token hash and `link_password` (`migrations/0144_sign_ups.sql:20-23`) | Tied to the password at creation. |
| Control-panel logins | `bishnoi_control.control_person.password_hash` | Separate system, no 2FA. |
| Website customers' points logins | `points_account`/website table `password_hash` (`migrations/0018_website_points.sql:9`) | Customer credentials, not staff. |
| TOTP secrets, page tokens, mailbox passwords | sealed with `SECRETS_KEY` (`online/secrets.ts`) | Dev fallback key when not production. |

A planned `iam.account` copy of credentials (docs/ACCOUNTS-DESIGN.md) would drift unless
`person.password_hash` is removed or becomes a view: today six code paths write it
(`app.ts:834`, `org/service.ts:1223`, `hr/people.ts:603`, `account/admin-accounts.ts:71`,
`account/sign-up.ts`, `first-admin.ts`) and three compare it (`app.ts:355,549`, `auth/guard.ts:22`).

## 7. Missing database constraints

| Rule | Enforced in the database? | Where |
|---|---|---|
| Stock never below zero | yes, `check (qty >= 0)` | `migrations/0002_inventory.sql:91` |
| Points balance never below zero | **no** (code check only) | `migrations/0017_points_quotation.sql:42`; `points/service.ts:231-238` |
| Books document totals/balances | **no** check | `migrations/0069_books.sql:70-72,113-114,132` |
| BIR amounts | **no** check | `migrations/0167_bir_foundation.sql:101-124` |
| Bank statement line amount | none (signed by design) | `migrations/0102_bank_statements.sql:59` |
| Status enums | yes on 37 tables (`check (status in (…))`); several without: `0016_websites.sql:35`, `0023_step_times.sql:17`, `0054_zoho_history.sql:31`, `0055_…:50`, `0069_books.sql:63`, `0074_book_items.sql:9,39` | |
| One holder per seat | only for open-ended holdings | `migrations/0026_org.sql:79` |
| No reporting cycles | **no** (detected afterwards by a data check) | `checks/integrity.ts:121` |
| Customer phone unique | **no** | `migrations/0006_customers.sql:43` |
| Seat login vs person email disjoint | **no** | section 2 |
| Activity log append-only | trigger on UPDATE/DELETE only, not TRUNCATE | `migrations/0187_acting_and_activity_log.sql:33-42` |

Hard deletes against the "nothing with history is deleted" rule: `score_month`
(`scores/service.ts:637`), `sales_target`/`seat_target` (`targets/service.ts:167-168,220`),
`order_check`, `purchase_line`, `purchase_cost`, `medicine_canvass`, `order_item` on revise
(`orders/service.ts:3433`, history kept in order versions), `medicine_price` (logged in
`price_change`, `inventory/service.ts:644-655`). Sessions and tickets are deleted by design.

## 8. Unsafe SQL construction

All values are bound parameters. Every `sql.raw` (46 in `src`, 6 in `scripts`), and whether the
request can reach the text:

| file:line | What is raw | Input-controlled? |
|---|---|---|
| `account/admin-dashboard.ts:21` | column name in a date cast | no (literal callers) |
| `books/crm.ts:11-12` | column in `to_char` | no |
| `clidp/road.ts:335` | column from a constant stage→column map | no (key is a Zod enum) |
| `companies/copy-stock.ts:43,55,61` | table from `TABLES` constant, columns from `information_schema` | no |
| `companies/registry.ts:90` | `create database "co_<6 digits>"` | no (regex-checked name) |
| `customers/service.ts:249` | alias | no |
| `db/index.ts:81` | `analyze` list of table names from `pg_class`, quoted | no |
| `db/migrate.ts:58` | migration file text | no (files in the image) |
| `demo/ceo-demo.ts:405-406` | table/column from code | no (demo only) |
| `desks/service.ts:38-43` | owner columns per desk | no (desk param checked against `DUTY_DESKS`) |
| `hr/holidays.ts:353` | `holiday` or `local_holiday` | no |
| `hr/papers.ts:53`, `inventory/service.ts:43-44`, `online/websites.ts:1284`, `tenders/fetch-now.ts:148` | column in `to_char` | no |
| `hr/people.ts:718,759-760,773-774` | columns and aliases from `RECORD_COLUMNS` | no (fixed map; request keys only select entries) |
| `mr/access.ts:73-74` | column name passed by code | no |
| `mr/day-end.ts:21`, `mr/team.ts:61` | constant SQL text | no |
| `online/desk.ts:21,27,36,46`; `online/service.ts:1107`; `org/service.ts:70-71,89` | table alias | no |
| `online/service.ts:2197`, `org/service.ts:1462`, `orders/service.ts:266`, `regulatory/service.ts:18` | `case` text built from constant maps | no |
| `orders/service.ts:1378` | column alias from the board tab list | no (constant `keys`) |
| `portal/service.ts:243` | alias `s<index>` | no |
| `zoho/split.ts:604` | table from a constant list | no |
| `scripts/demo-live.ts:373-374`, `scripts/empty-data.ts:103,130`, `scripts/onboard-company.ts:271,291` | tables/ids in scripts | operator-run only |

No input-controlled identifier was found. Minor: `ILIKE '%…%'` patterns are not escaped
(`account/admin-accounts.ts:20` and similar), so `%`/`_` act as wildcards; `sorts[asked.sort]`
(`books/items.ts:50`, `books/customers.ts:48`) can resolve a prototype key and fail with a 500.

## 9. Sensitive information exposure

- No response returns `password_hash`, token hashes or TOTP secrets: every `password_hash` reference is
  internal (13 files), and `admin-dashboard.ts:26` uses `p.*` only inside an aggregate.
- `whoIs` returns email, title, boss name, area to the signed-in person only.
- Logs: the control panel's first-login setup key is printed in plain text
  (`companies/control-routes.ts:65-67`); the generic error handler prints whole error objects
  (`app.ts:175-176`), and Postgres constraint errors include the conflicting values (emails, phones) in
  `detail`; failed sign-ins store the typed login (up to 120 chars) in `activity_log.what`
  (`app.ts:404-405`), so a password typed in the login box by mistake is kept.
- Public: `/api/portal/departments/:key` returns head counts and seat structure before login
  (`app.ts:284-286`, `portal/service.ts:154-220`); `/api/company` returns the company name/code.
- View-as: a team lead or manager looking as a subordinate can read that person's private message
  threads (`messages/service.ts:180-205`; only `read_at` is skipped) and other screens not wrapped in
  `privateShut`; reads are not logged.

## 10. File uploads

- Size: checked from `content-length` and again on bytes (10 MB for papers/receipts), global body limit
  50 MB (`app.ts:151`).
- Type: a MIME allow-list per module (images and PDF), but the MIME is the one the client declares
  (`file.type`), with no check of the file's magic bytes (`orders/service.ts:3874`,
  `customers/service.ts:720`, `mr/visits.ts:73`, …). Inbound email/Messenger/website files are also
  filtered by declared type (`online/email.ts:328`, `online/messenger.ts:291`, `online/websites.ts:906`).
- Images are re-encoded by sharp when larger than thresholds (`files/store.ts:30-53`); small JPEG/WebP
  without EXIF and all PDFs are kept as sent.
- Served back `inline` with the stored MIME and `x-content-type-options: nosniff`
  (`orders/routes.ts:404-412`, `online/routes.ts:310-318`, and 11 more); tender robot files as
  `attachment` (`tenders/routes.ts:71-79`). PDFs open inline on the API's origin.
- Filenames are URI-encoded in `content-disposition`.
- xlsx uploads are unzipped by own code with a 64 MB per-entry cap (`reports/xlsx-read.ts:9,38`).

## 11. Cookies and CSRF

- Session cookie `sid`: HttpOnly, SameSite=Lax, Secure when `WEB_URL` is https, 30 days (or the end of
  the working day for Management/Finance/Dispatch) (`app.ts:387-393`). Other cookies (`sid_back`,
  `sid_more` on `/api/auth`, `dev_<id>` on `/api/auth`, `org`) have the same flags. Control panel
  cookie is SameSite=Strict on `/api/control` (`companies/control-routes.ts:80-86`).
- CORS: one origin, credentials allowed (`app.ts:149`).
- No CSRF token. Protection rests on SameSite=Lax. `readBody` parses JSON whatever the
  `Content-Type` (`http.ts:31-32`), so a form posted as `text/plain` from a **same-site** origin (a
  sibling subdomain such as a company website on the same registrable domain) would be accepted.
- `GET /api/desk/:desk/team` changes data (shares out orders, `app.ts:227-235`); Lax cookies are sent
  on cross-site top-level GET navigations.
- `secureHeaders()` defaults are applied (`app.ts:148`); no Content-Security-Policy is set by the API.

## 12. Rate limiting

- No per-IP or global rate limiter on any route.
- Per account: 5 wrong passwords lock the account 15 minutes (`auth/guard.ts:56-73`); a browser with a
  valid device cookie has its own 5 tries in process memory (`auth/guard.ts:46-55`). Seat logins are
  guessable (`hos1`, `fin2`…), so anyone can keep a person without a device cookie locked out.
- Desk screen: 5 wrong tries per desk per process, then 15 minutes for everyone (`app.ts:412-436`):
  one stranger can close a desk screen for the whole company.
- TOTP: counted per person (`auth/two-step.ts:81`).
- Public sign-up: a company-wide cap per hour and on pending requests (`account/sign-up.ts:66-77`):
  filling it blocks real applicants.
- In-memory counters reset on restart and are not shared between processes.

## 13. Audit trail

| Log | Append-only? | What it captures | Gaps |
|---|---|---|---|
| `activity_log` | trigger blocks UPDATE/DELETE (`migrations/0187…:33-42`) | sign-in, failed sign-in, sign-out, look/act start/end, and every non-GET request with status < 400 or 403: method and path, doer, "through" account, session id, IP, user agent (`http.ts:91-107`, `audit/activity.ts`) | no body, no target record, no before/after; 400/404/409/500 attempts not logged; GET reads of pay, personal records, messages and files not logged; write failures swallowed (`audit/activity.ts:62`); IP taken from the first `X-Forwarded-For` value (`audit/activity.ts:45`), which the client can set unless the proxy overwrites it; TRUNCATE not blocked; the app's database user runs migrations, so it owns the table and can disable the trigger |
| `order_event` | no protection; updated in code (`orders/service.ts:3086,3122`, `finance/service.ts:2112` set `stage = null`) | order timeline in words | rewritten on undo |
| `account_event` | no trigger | password given/changed, two-step, devices | |
| `hr_event` | no trigger | HR record changes with field before/after (`hr/people.ts:589-610`, `hr/events.ts`) | hidden fields by design |
| `price_change`, `stock_move`, `points_entry`, `customer_move` | no trigger; code never updates | | |
| `control_event` | control DB | panel actions | |

Desk screens break attribution: the desk session runs as the desk's lead seat holder; the activity line
names that person (`http.ts:62,95-106`), while `deskStandIn` rewrites `me` so order events name the
person the order was assigned to (`desks/service.ts:245-257`, `app.ts:196-201`). Neither is the human
who pressed the button, and nothing records who that was.

## 14. Unauthenticated routes

Computed by matching every route against the `signedIn` middleware registrations. Public by design:

| Route | Guard |
|---|---|
| `GET /api/health`, `GET /api/company` | none (no data beyond name/commit) |
| `GET /api/portal/departments/:key` | none; counts only (`app.ts:284`) |
| `POST /api/auth/login`, `/login/code`, `/desk`, `GET /api/auth/desk`, `/logout`, `/leave-company` | password / ticket |
| `POST /api/auth/sign-up`, `/welcome`, `/welcome/password` | sign-up cap / one-time token |
| `GET /api/public/quotation/:token` | 24-byte token |
| `GET /api/local/people` | only when no `DATABASE_URL`, not production, localhost web and Host header (`auth/local-open.ts:17-31`) |
| `/api/control/me`, `/setup`, `/login`, `/logout` | setup key / panel password |
| `/webhooks/messenger` | Meta signature (timing-safe, `online/messenger.ts:59`) |
| `/webhooks/store/:company/*` | per-website HMAC (timing-safe, `online/websites.ts:262`) |
| `/webhooks/tender-finder/*` | GitHub OIDC or `TENDER_FINDER_KEY` (timing-safe, `tenders/robot-caller.ts:95`) |
| `POST/GET /api/ps-philgeps/laptop` | one-time code (`tenders/laptop-login.ts:55`) |
| `POST /dev/website-status` | only when a dev sink is on (`online/channel-routes.ts:285`) |

No business route was found outside `signedIn`.

---

## 15. Findings

| ID | Severity | Status | Finding (one line on misuse) | Where |
|---|---|---|---|---|
| SEC-01 | High | Confirmed | **One shared password opens Management, Finance and Dispatch.** The desk password is a single hash; the caller picks the desk. Anyone who knows it for Dispatch can open Finance or Management and act with that desk's role (approve orders, confirm payments) except the few paths in `DESK_SCREEN_REFUSES`. | `auth/desk-password.ts:18,47-51`; `app.ts:121-122,414-457` |
| SEC-02 | High | Confirmed | **Desk actions are recorded against the wrong people.** Order events name the person the order was assigned to; the activity log names the desk's lead seat holder; the real operator is never recorded. Approvals and payment confirmations cannot be traced to a human. | `desks/service.ts:245-257`; `app.ts:196-201`; `http.ts:62,95-106` |
| SEC-03 | High | Confirmed | **HR alone can grant any non-top role.** Creating or changing a seat's `module` and filling it changes `person.role` (finance, management, dispatch, hr…) with no second approval; the log line is just `POST /api/org/seats/:id/fill`. HR filling a seat with themselves is not refused (Potential). | `org/service.ts:40,289,835-880,1007-1030` |
| SEC-04 | Medium | Confirmed | **Any Admin can take over the CEO or another Admin.** Admin may reset the password or change the login email of any account but its own; the email change does not end sessions. One compromised Admin login = every account. | `org/service.ts:1217-1245`; `hr/people.ts:565-612`; `app.ts:749-782` |
| SEC-05 | Medium | Confirmed | **View-as reads private messages.** Team leads and managers (and CEO/Admin) looking as a subordinate see their message threads and any screen not guarded by `privateShut`; only the start and end of looking are logged. | `app.ts:696-745`; `messages/service.ts:180-205`; `http.ts:125` |
| SEC-06 | Medium | Confirmed | **Activity log is thin and bypassable.** Method+path only, no target or before/after; failed (4xx except 403) and read actions not logged; insert failures swallowed; IP from the client-settable first `X-Forwarded-For`; TRUNCATE not blocked; app user owns the table. | `http.ts:91-107`; `audit/activity.ts:44-64`; `migrations/0187_acting_and_activity_log.sql:33-42` |
| SEC-07 | Medium | Confirmed | **Control panel = master key, weakly guarded.** Its first-login setup key is written to the server log in clear and compared with `!==`; panel logins are password-only (8 chars, no 2FA) and can reset any company's System admin. | `companies/control-routes.ts:58-69,128-161,164-193`; `companies/registry.ts:412-431` |
| SEC-08 | Medium | Confirmed | **Login identifier ambiguity and enumeration.** Seat login wins over email; an email shaped like a seat login on the company domain can never sign in; overlapping seat holdings pick the earliest; the same email in two companies resolves to the first found; `password_pending` and missing scrypt on unknown logins reveal which logins exist. | `app.ts:481-503`; `org/service.ts:129-151`; `companies/registry.ts:291-298`; `migrations/0026_org.sql:79` |
| SEC-09 | Medium | Confirmed (race) / Potential (occurrence) | **Duplicate customers from online cases and imports.** Online conversion checks phone without the advisory lock the manual path uses; business buyers and Zoho imports insert without a duplicate check; no unique index on phone. | `online/service.ts:2021-2071`; `customers/service.ts:938-985`; `zoho/import.ts:332`; `migrations/0006_customers.sql:43` |
| SEC-10 | Medium | Potential | **Duplicate people.** `person.email` nullable and not the identity for seat users; an Admin shell account plus an accepted sign-up, or a re-added leaver, gives one human two `person` rows, two histories and two credential sets. | `account/admin-accounts.ts:58-81`; `account/sign-up.ts`; `hr/people.ts:813` |
| SEC-11 | Medium | Confirmed | **Password hash reused as key and as version token.** It signs device cookies and guards updates by equality; a planned second credential store would desynchronise these checks. | `auth/guard.ts:22-38`; `app.ts:347-362,549,834-837`; `migrations/0143_profile_and_two_step.sql:44-48` |
| SEC-12 | Medium | Confirmed | **No rate limiting; lockout as a weapon.** Guessable seat logins can be locked by anyone; one stranger can close a desk screen for 15 minutes; the sign-up cap can be filled. Counters are per process. | `auth/guard.ts:46-73`; `app.ts:412-436`; `account/sign-up.ts:66-77` |
| SEC-13 | Low | Confirmed | **CSRF depends only on SameSite=Lax.** JSON is accepted regardless of Content-Type, and one GET writes. A same-site page could submit changes as the signed-in user. | `http.ts:31-32`; `app.ts:227-235,387-393` |
| SEC-14 | Low | Confirmed | **Uploads trust the declared MIME** and serve PDFs inline on the API origin; no magic-byte check. | `orders/service.ts:3874`; `orders/routes.ts:404-412`; `files/store.ts:30-53` |
| SEC-15 | Low | Confirmed | **Tenant data mixed in storage and keys.** One bucket, content-hash keys without company prefix; one `SECRETS_KEY` for all companies, with a hard-coded fallback when `NODE_ENV` is not `production`. | `files/store.ts:135-155,185-186`; `online/secrets.ts:6-14` |
| SEC-16 | Low | Confirmed | **Constraints only in code**: points balance ≥ 0, books totals, customer phone uniqueness, reporting acyclicity, one holder per seat for dated holdings, seat login vs email. | section 7 |
| SEC-17 | Low | Confirmed | **History deleted or rewritten** despite the house rule: score cards, targets, order checks, `order_event.stage` nulled on undo. | `scores/service.ts:637`; `targets/service.ts:167-168,220`; `orders/service.ts:3086,3122`; `finance/service.ts:2112` |
| SEC-18 | Low | Confirmed | **Personal data and secrets in logs.** Full error objects (with Postgres `detail` values) printed; typed login text kept in failed sign-in lines; setup key printed. | `app.ts:175-176,404-405`; `companies/control-routes.ts:65-67` |
| SEC-19 | Low | Confirmed | **Cross-company branding and numbering.** Every company's orders are coded `2MG-…` and quotations carry the 2MG logo. | `orders/service.ts:2726`; `online/quotation.ts:193-200` |
| SEC-20 | Info | Confirmed | **No unsafe SQL found.** 52 `sql.raw` uses, all from constants, fixed maps or catalog names; all values parameterised; webhooks verify signatures with timing-safe compares; tokens stored hashed; 0 cascading deletes; 493 FKs. | section 8, 14 |

---

## 16. Read-only SQL to verify on live

Run in each company database unless marked. All are SELECT/SHOW. Results are counts or ids, not
personal values.

```sql
-- 1. Seat logins that shadow a person's email local part (sign-in ambiguity, SEC-08)
select s.id as seat_id, p.id as person_id
from seat s join person p on split_part(lower(p.email), '@', 1) = lower(s.login)
where s.active and s.login is not null and p.active;

-- 2. Seats with more than one holder in force today (SEC-08, SEC-16)
select seat_id, count(*) as holders
from seat_holder
where kind = 'holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

-- 3. Possible duplicate people: same normalised name, both active (ids only)
select array_agg(id order by id) as person_ids
from person where active
group by lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) having count(*) > 1;

-- 4. Active people with no email and no seat (orphan accounts)
select count(*) from person p
where p.active and p.email is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));

-- 5. Duplicate customers by phone (SEC-09)
select kind, count(*) as groups, sum(n) as rows_in_groups from (
  select kind, phone_key, count(*) as n from customer
  where active and phone_key is not null group by kind, phone_key having count(*) > 1) d
group by kind;

-- 6. Points balances below zero or out of line with entries (SEC-16)
select count(*) filter (where a.balance < 0) as negative,
       count(*) filter (where a.balance <> coalesce(e.sum, 0)) as mismatched
from points_account a left join (select account_id, sum(points) as sum from points_entry group by 1) e on e.account_id = a.id;

-- 7. Role holders by role, and how many Admins/CEOs exist (SEC-03, SEC-04)
select role, count(*) from person where active group by role order by 2 desc;

-- 8. Seat modules that grant sensitive roles, and who holds them today
select s.module, count(distinct h.person_id) as holders
from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
where s.active and s.module in ('finance', 'management', 'dispatch', 'hr', 'inventory')
group by s.module;

-- 9. Desk-screen sessions and activity attributed to desk lead seats (SEC-01, SEC-02)
select desk, count(*) as live_sessions from session where desk is not null and expires_at > now() group by desk;

-- 10. Activity-log protection still in place (SEC-06)
select tgname, tgenabled from pg_trigger where tgrelid = 'activity_log'::regclass and not tgisinternal;
select tableowner, count(*) from pg_tables where schemaname = 'public' group by tableowner;
select rolname, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user;

-- 11. Activity lines whose IP differs inside one session (X-Forwarded-For spoofing signal)
select session_id, count(distinct ip) as ips from activity_log
where session_id is not null and at > now() - interval '30 days'
group by session_id having count(distinct ip) > 3 order by 2 desc limit 20;

-- 12. Admin resets and email changes of top accounts (SEC-04)
select e.kind, count(*) from account_event e join person p on p.id = e.person_id
where p.role in ('ceo', 'admin') group by e.kind;

-- 13. Order codes per prefix (SEC-19)
select split_part(code, '-', 1) as prefix, count(*) from sales_order where code is not null group by 1;

-- 14. Reporting cycles (SEC-16; zero rows expected)
with recursive up as (
  select id as start, reports_to as at, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.path || p.id from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and array_length(u.path, 1) < 50)
select start from up where at = start limit 20;

-- 15. Leftover PINs (credential copy that should be gone)
select count(*) from person where pin_hash is not null;

-- 16. Same login email in two companies: run in each company DB and compare the hashes, not the emails
select md5(lower(email)) as email_hash from person where active and email is not null;
```

## 17. Open questions

1. Is a single desk password for all three desks intended, or should each desk have its own (SEC-01)?
2. Who must be recorded for a desk-screen action: the person the order is assigned to, the lead seat,
   or the human (needs a per-person PIN or badge) (SEC-02)?
3. Should HR's seat changes that grant Finance/Management roles need a second approval (CEO/Admin)
   (SEC-03)?
4. Should an Admin be able to reset another Admin's or the CEO's password (SEC-04)?
5. Does the Coolify proxy overwrite `X-Forwarded-For`, or append to it (SEC-06)?
6. What database role does the API connect as online: owner/superuser, or a limited role (SEC-06)?
7. Is any company website served on the same registrable domain as the CRM (SEC-13)?
8. Is `person.pin_hash` still populated, and can it be dropped (section 6)?
9. Are team leads meant to read their people's private messages when looking as them (SEC-05)?


---

<!-- ===== 10-MIGRATION-STRATEGY.md ===== -->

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


---

<!-- ===== 11-PROPOSED-ARCHITECTURE.md ===== -->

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


---

<!-- ===== 12-UNRESOLVED-QUESTIONS.md ===== -->

# 12 · Unresolved questions

This document merges and de-duplicates the open questions from documents 03–09. Each question carries its source IDs.

Marks used below:

- **B**: blocks a phase of the migration strategy (document 10), which is named.
- **F**: a fact that can be checked with the read-only SQL (document 13, section named).
- **D**: a business decision for the owner (Aryan).
- **O**: an operational fact. Coolify, environment and hosting settings are not visible from the repository.

## A. Identity, sign-in and IAM

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| A1 | What is the exact shape of the staging `iam` schema: columns, constraints, seeded roles, what "blocked" means, and whether `account_login_alias` is meant to replace `seat.login`? The design names tables in `public`; staging uses `iam`. | F (§IAM-1) | Phase 2 | 04 Q4 |
| A2 | Are persons 5 and 116 in the same company database? Does 116 hold any seat with its own login, i.e. does 116 have any working login at all? Has 5 been locked out by attempts meant for 116? | F (§AUTH, §IAM-3) | Phase 3 | 03 Q1–Q3 |
| A3 | For each login-string collision, who keeps the string? The default proposal keeps today's behaviour: the seat holder keeps it and the other person gets a new alias. | D | Phase 3 | 03, 10 §Phase 3 |
| A4 | What wrote person 116's email: the 27 Nov HR-sheet script, `fillSeatLogins` assigning `fin1` later, or an older path? | F (§AUTH) | — | 03 Q6 |
| A5 | Does each person keep today's login ID for good, or move to employee IDs? | D | Phase 3 | ACCOUNTS-DESIGN decision 2 |
| A6 | Does switching role ask for the password again, at least into `admin` or `ceo`? | D | Phase 6b | 04 Q6 |
| A7 | Which role pairs are incompatible on one account? At minimum management × seller roles and hr × ceo. May the Admin or CEO hold a second role? | D | Phase 6b | 04 Q5; ACCOUNTS-DESIGN decision 4 |
| A8 | Do some people have two `person` rows today to cover two jobs? If so, should they be merged or linked? | F (§AUTHZ V6) + D | Phase 6b | 04 Q8; 09 SEC-10 |
| A9 | Is the workspace meant to restrict access, or only to choose the landing page? It is checked only at sign-in. | D | Phase 6 | 04 Q10; AUTHZ-08 |
| A10 | Should a person see notification bells for roles that are not active in the current session? | D | Phase 6 | 04 Q7 |
| A11 | Is `manager` still used on live seats, or can it be retired? | F (§AUTHZ V2/V3) | — | 04 Q9 |
| A12 | Can the unused `person.pin_hash` column be dropped? | D | Phase 7 | 09 Q9; AUTH-15 |
| A13 | Is `SECRETS_KEY` set on every live server? Two-step sign-in can't be read without it. | O | Phase 5 | 03 Q7; AUTH-17 |

## B. Authorization and separation of duties

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| B1 | Should the Admin be able to complete CEO and HR approvals by acting through their accounts? | D | Phase 6b | 04 Q2; AUTHZ-01 |
| B2 | Should one Admin be able to reset another Admin's or the CEO's password or login email? | D | — | 09 Q6; SEC-04 |
| B3 | Should Admin accounts be protected from being marked as left, as the CEO is? Should the last Admin always be protected? | D | — | 04 Q3; AUTHZ-03 |
| B4 | Should HR's seat changes that grant the Finance, Management or Dispatch role need a second approval? | D | Phase 6 | 09 Q6; SEC-03 |
| B5 | Should the three desks keep one shared password, or have one each? Whose name should a desk-screen action be recorded under? | D | — | 09 Q1–Q2; SEC-01, SEC-02 |
| B6 | Should team leads read their people's private messages when viewing as them? | D | — | 09 Q6; SEC-05 |
| B7 | Does `app.use("/api/hr/people/*")` also guard the bare list path `/api/hr/people` and the other 15 private paths? This needs a test. | F (test) | — | 04 Q1 |

## C. HR and organization

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| C1 | Sales credit: should it go to the seat holder on the order or invoice day, or to today's holder? The code does both. | D | Track B | 06 Q1; 07 Q2; HR-02, BIZ-01/02 |
| C2 | What should a person with no seat, or a rehire before being seated, see? Should they fall back to a neutral role? | D | Phase 6 | 06 Q2; HR-04, AUTHZ-02 |
| C3 | Is HR-03 happening on live, i.e. are empty accounts being turned into employee records? | F (§HR V7) | — | 06 Q3 |
| C4 | After a lead changes, which approver decides pending leave? | D | — | 06 Q4 |
| C5 | Which "position" is authoritative for payroll and government forms: `employee.position`, `seat.title` or `hr_position`? | D | Track D | 06 Q5 |
| C6 | Was the hard deletion in `hq-phase1` accepted as an exception, and does a backup of the deleted rows exist? | D + O | — | 06 Q6; HR-10, DEP-04 |
| C7 | Is anyone watching for failures of the 15-minute `projectOrg` timer? | O | — | 06 Q7 |
| C8 | Which HR model is authoritative: GPI employees inside 2MG's database ("together", `employee.company='gpi'`), or GPI's own database? | D | Phase 2 | 05 Q5; 07 Q4; MC-03 |

## D. Business modules

| # | Question | Type | Source |
|---|---|---|---|
| D1 | Should PAP stay a channel, or become a seat or flag? | D | 07 Q1 |
| D2 | Which target store is authoritative: `seat_target`, `sales_target` or `target_sheet_row`? | D | 07 Q3 |
| D3 | Should the Finance and Dispatch bells be limited by warehouse, company or shift? | D | 07 Q5 |
| D4 | Should invoices keep a copy of the buyer's name, address and TIN at issue, for BIR? | D | 07 Q7; BIZ-05 |
| D5 | Who owns the order's status changes? Six modules write them directly. | D | 07 Q8 |
| D6 | Is `finance-hub/intercompany.ts` going to be connected, and against which database? | D | 07 Q9 |
| D7 | Is GPI's BIR profile kept on the `'2mg'` row or the `'gpi'` row in `co_749607`? | F (§MC) | 05 Q6; MC-04 |
| D8 | Should the CEO demo data stay in production 2MG? | D | 05 Q9; 01 |

## E. Platform and operations

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| E1 | How many API instances run, and can a deploy overlap two of them? | O | Phase 1 | 08 Q1; 03 Q5; PERF-11 |
| E2 | What are `DATABASE_POOL` and `max_connections`, and is a connection pooler in use? | O + F (§MC, §PERF) | Phase 1 | 05 Q3; 08 Q2 |
| E3 | Is `pg_stat_statements` enabled? It is needed to size PERF-01/03/09 and to prove "no readers" before phase 7. | O | Phase 7 | 08 Q3 |
| E4 | What is the live database's time zone? | F (§PERF) | — | 08 Q4; PERF-13 |
| E5 | Do the backups cover all three databases, and has restoring them together been tested? | O | Phase 0 | 05 Q1 |
| E6 | Is `CONTROL_DATABASE_URL` set separately? Is the app's database role a superuser and the table owner? | O + F (§SEC) | Phase 1 | 05 Q2, Q7; 09 Q3 |
| E7 | What `SECRETS_KEY`, `CHANNEL_JOBS`, bucket and `WEB_URL` does staging use? Were sessions and channel tokens neutralised after the restore? | O | **Any staging sign-in test** | 05 Q4; MC-02 |
| E8 | Should `/api/control` be public, and should its second factor come back? | D | — | 05 Q8; MC-01, SEC-07 |
| E9 | Does the proxy overwrite `X-Forwarded-For`, or add to it? | O | — | 09 Q4 |
| E10 | Is any company website on the same site as the CRM? Cross-site request protection relies on SameSite only. | O | — | 09 Q8 |
| E11 | Should the desk reshuffle run after every POST, or only on order changes? | D | — | 08 Q5; 09 Q7; PERF-01 |
| E12 | What retention applies to `activity_log`, `session` and `notification`? | D | — | 08 Q6 |
| E13 | Are all company databases structurally identical, by fingerprint and not only by count? Did any database run an edited or renumbered migration? | F (§SCHEMA Q2, Q6) | Phase 0 | 01 |
| E14 | Are the `LOGIN_DOMAIN` and `COMPANIES` settings live? | O | Phase 3 | 03 Q4 |


---

<!-- ===== 13-REQUIRED-READONLY-SQL.md ===== -->

# 13 · Required read-only SQL

Every query here is **read-only**. Run each block inside:

```sql
begin transaction read only;
set local statement_timeout = '30s';
set local lock_timeout = '2s';
-- query
rollback;
```

Rules for whoever runs these queries:
- Run on **staging first**. On production, run outside office hours, one database at a time.
- Company databases:
  - production: `postgres` (2MG) and `co_749607` (GPI);
  - staging: `bishnoi_staging` and `co_749607`;
  - control: `bishnoi_control`.
- No query returns a password hash. Where hashes are compared, the comparison happens **inside** the database
  (`md5(a) = md5(b)` gives a boolean), and the hash is never selected.
- Some queries return person IDs. Do not paste their output into tickets or chat next to names.
- The section names (`§SCHEMA`, `§AUTH`, …) are the anchors cited from documents 10 and 11.

Contents
- §IAM: the staging `iam` schema (new; not in the repository)
- §PARITY: invariants I1–I5 of document 10
- §SCHEMA: structure reconstruction checks (from 01 §9)
- §AUTH: sign-in and the `fin1` collision (from 03 §11)
- §AUTHZ: roles and permissions (from 04 §9)
- §MC: multi-company and control database (from 05 §13)
- §HR: HR and org chart (from 06 §8)
- §BIZ: business modules (from 07 §7)
- §PERF: runtime measurements (from 08 §17)
- §SEC: security and integrity (from 09 §16)

---

## §IAM: staging `iam` schema (Observed, not in the repository)

The `iam` objects are reported on staging only. The repository has no migration for them. These queries establish the
facts that documents 10 and 11 assume, so run them first.

### IAM-1 · Shape
```sql
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns where table_schema = 'iam' order by 1, 2;

select c.conrelid::regclass, c.conname, c.contype, pg_get_constraintdef(c.oid)
from pg_constraint c where c.connamespace = 'iam'::regnamespace order by 1, 3, 2;

select tablename, indexname, indexdef from pg_indexes where schemaname = 'iam' order by 1, 2;

select tgrelid::regclass, tgname, pg_get_triggerdef(oid) from pg_trigger
where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'iam'::regnamespace);

select p.proname, pg_get_function_identity_arguments(p.oid) from pg_proc p where p.pronamespace = 'iam'::regnamespace;

-- Foreign keys between iam and public, in either direction
select conrelid::regclass child, confrelid::regclass parent, conname from pg_constraint
where contype = 'f' and (connamespace = 'iam'::regnamespace
   or confrelid in (select oid from pg_class where relnamespace = 'iam'::regnamespace));

select grantee, table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'iam' order by 1, 2, 3;
```

### IAM-2 · Backfill parity (I1, I2, I4)
Adjust the column names to the shape IAM-1 finds. The names below follow document 11 §3.1.
```sql
select (select count(*) from person) persons,
       (select count(*) from iam.account) accounts,
       (select count(*) from iam.account a left join person p on p.id = a.person_id where p.id is null) orphan_accounts,
       (select count(*) from person p where not exists (select 1 from iam.account a where a.person_id = p.id)) persons_without_account,
       (select count(*) from (select person_id from iam.account group by 1 having count(*) > 1) d) persons_with_2plus_accounts;

-- Credential drift since the backfill (booleans only; no hash leaves the database)
select count(*) filter (where md5(coalesce(p.password_hash,'')) =  md5(coalesce(a.password_hash,''))) same_hash,
       count(*) filter (where md5(coalesce(p.password_hash,'')) <> md5(coalesce(a.password_hash,''))) drifted_hash,
       count(*) filter (where p.must_change_password is distinct from a.must_change_password) drifted_must_change,
       count(*) filter (where p.locked_until is distinct from a.locked_until) drifted_lock
from person p join iam.account a on a.person_id = p.id;

-- Role parity: the legacy role must be exactly the one live grant
select p.id person_id, p.role legacy_role,
       array_agg(r.role order by r.role) filter (where r.ended_at is null) live_grants
from person p join iam.account a on a.person_id = p.id
left join iam.account_role r on r.account_id = a.id
group by p.id, p.role
having (array_agg(r.role) filter (where r.ended_at is null)) is distinct from array[p.role];

select code from iam.role order by 1;
select pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'person'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%';

select status, count(*) from iam.account group by 1;   -- what "blocked" means today
```

### IAM-3 · Login-string collision report (input to phase 3 decisions)
Run once per company database. Set `:dom` to that company's `bishnoi_control.company.login_domain`.
```sql
with seat_now as (
  select s.id seat_id, lower(s.login) login,
         (select h.person_id from seat_holder h
           where h.seat_id = s.id and h.kind = 'holder'
             and h.starts_on <= (now() at time zone 'Asia/Manila')::date
             and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
           order by h.starts_on, h.id limit 1) holder_id
  from seat s where s.login is not null and s.active),
candidates as (
  select login alias, 'seat' kind, holder_id person_id from seat_now where holder_id is not null
  union all
  select login || '@' || lower(:'dom'), 'seat_full', holder_id from seat_now
   where holder_id is not null and position('@' in login) = 0
  union all
  select lower(btrim(email)), 'email', id from person where email is not null)
select alias, array_agg(distinct kind) kinds, array_agg(distinct person_id) person_ids
from candidates group by alias having count(distinct person_id) > 1 order by alias;
```
Expected on production 2MG: at least the `fin1@2mginc.com` row, with person IDs 5 and 116.

### IAM-4 · Shadow resolver (invariant I3)
This approximates the legacy order: the seat holder first, then the email (`app.ts:481-490`; `org/service.ts:129-151`).
It runs for every known login string and compares the result with the alias table that phase 3 builds.
```sql
with strings as (
  select lower(s.login) typed from seat s where s.login is not null
  union select lower(email) from person where email is not null),
legacy as (
  select t.typed,
    coalesce(
      (select h.person_id from seat s join seat_holder h on h.seat_id = s.id
        where s.active and lower(s.login) in (t.typed, split_part(t.typed, '@', 1))
          and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by h.starts_on, h.id limit 1),
      (select p.id from person p where lower(p.email) = t.typed limit 1)) legacy_person
  from strings t)
select l.typed, l.legacy_person, a.person_id new_person
from legacy l
left join iam.account_login_alias x on x.alias = l.typed and x.valid_to is null
left join iam.account a on a.id = x.account_id
where l.legacy_person is distinct from a.person_id
order by 1;
```
Caveat: the domain match (`split_part`) is a simplification. Align it with `personOfSeatLogin`'s exact rule (03 §4)
before relying on it. Zero rows is the exit criterion for phase 4.

## §PARITY: invariants for every migration step

Take a snapshot before and after each step, then compare the two.
```sql
select 'person' t, count(*), md5(string_agg(id::text, ',' order by id)) from person
union all select 'employee', count(*), md5(string_agg(person_id::text || ':' || coalesce(employee_code,''), ',' order by person_id)) from employee
union all select 'seat_holder', count(*), md5(string_agg(id::text, ',' order by id)) from seat_holder
union all select 'sales_order', count(*), md5(string_agg(id::text, ',' order by id)) from sales_order;

-- I5: compare before and after
select relname, n_tup_del from pg_stat_user_tables where schemaname = 'public' and n_tup_del > 0 order by 2 desc;

-- I2 fingerprint (a digest of digests, never the hashes)
select md5(string_agg(id::text || ':' || md5(coalesce(password_hash,'')), ',' order by id)) from person;
```

---

## §SCHEMA: copied from 01-DATABASE-SCHEMA.md (9. Read-only queries to verify this reconstruction on a live database)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run each on every company database (and Q1 on the control database). None of them changes anything.

```sql
-- Q1. Headline counts (expected on a company database: 203 tables, 2344 columns, 492 FKs, 202 PKs, 61 unique
--     constraints, 389 CHECKs, 502 indexes, 4 views, 20 functions, 9 triggers).
select
  (select count(*) from pg_tables where schemaname = 'public')                                        as tables,
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name in (select tablename from pg_tables where schemaname = 'public'))                  as columns,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'f')                                                    as foreign_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'p')                                                    as primary_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'u')                                                    as unique_constraints,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'c')                                                    as check_constraints,
  (select count(*) from pg_indexes where schemaname = 'public')                                        as indexes,
  (select count(*) from pg_views where schemaname = 'public')                                          as views,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') as functions,
  (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and not t.tgisinternal)                                                 as triggers,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S')                                                    as sequences;

-- Q2. Migrations applied: expect 190 rows, newest 0190_finance_automations.sql, and no old names
--     from migrate.ts RENAMED (0131_session_workspace.sql ... 0181_finance_automations.sql).
select count(*) as applied, min(name) as first, max(name) as last, max(applied_at) as last_at
from schema_migration;
select name from schema_migration
where name not in (select name from schema_migration where name ~ '^[0-9]{4}_')   -- odd names
   or name in ('0131_session_workspace.sql','0132_person_pin.sql','0133_own_passwords.sql',
               '0134_profile_and_two_step.sql','0135_sign_ups.sql','0149_tender_find_ask.sql',
               '0150_tender_find_ask_portal.sql','0177_acting_and_activity_log.sql',
               '0180_bigint_money.sql','0181_finance_automations.sql');

-- Q3. Every column, to diff against document 01 section 4.
select table_name, ordinal_position, column_name, data_type, udt_name,
       character_maximum_length, numeric_precision, numeric_scale,
       is_nullable, column_default, is_identity, identity_generation, is_generated
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- Q4. Every constraint with its definition (names prove the reconstructed default names).
select c.conrelid::regclass as table_name, c.conname, c.contype,
       pg_get_constraintdef(c.oid) as definition,
       case c.confdeltype when 'a' then 'no action' when 'r' then 'restrict' when 'c' then 'cascade'
                          when 'n' then 'set null' when 'd' then 'set default' end as on_delete
from pg_constraint c join pg_namespace n on n.oid = c.connamespace
where n.nspname = 'public'
order by 1, 3, 2;

-- Q5. Every index with its definition.
select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2;

-- Q6. A fingerprint of the whole structure: run on every company database; all must be equal.
select md5(string_agg(x, '|' order by x)) as structure_md5, count(*) as items from (
  select 'col:' || table_name || '.' || column_name || ':' || udt_name || ':' || is_nullable || ':' || coalesce(column_default, '') as x
    from information_schema.columns where table_schema = 'public'
  union all
  select 'con:' || conrelid::regclass || '.' || conname || ':' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'idx:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
) s;

-- Q7. Foreign keys whose referencing columns are not the leading columns of any index
--     (partial indexes count as covering here; expected: 311 rows, document 02 Appendix A parts 1-2).
select c.conrelid::regclass as child, c.conname,
       array_agg(a.attname order by k.ord) as fk_columns, c.confrelid::regclass as parent
from pg_constraint c
cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
where c.contype = 'f' and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] @> c.conkey
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] <@ c.conkey)
group by c.conrelid, c.conname, c.confrelid
order by 1, 2;

-- Q8. Foreign keys with an ON DELETE action other than NO ACTION (expected: one, order_pick -> order_item, SET NULL).
select conrelid::regclass, conname, pg_get_constraintdef(oid)
from pg_constraint
where contype = 'f' and connamespace = 'public'::regnamespace and confdeltype <> 'a';

-- Q9. Tables without a primary key (expected: book_ledger only).
select c.relname from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and not exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p');

-- Q10. Views, functions and triggers.
select viewname from pg_views where schemaname = 'public' order by 1;
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.provolatile, l.lanname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
where n.nspname = 'public' order by 1;
select tgrelid::regclass as table_name, tgname, pg_get_triggerdef(oid) as definition
from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
order by 1, 2;

-- Q11. Data steps: which ran and how.
select name, outcome, ran_at from data_step order by ran_at;

-- Q12. Size and use: rows (estimate), size, sequential vs index scans, to rank the missing-index work.
select s.relname, c.reltuples::bigint as est_rows, pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       s.seq_scan, s.seq_tup_read, s.idx_scan, s.n_tup_ins, s.n_tup_upd, s.n_tup_del
from pg_stat_user_tables s join pg_class c on c.oid = s.relid
where s.schemaname = 'public'
order by pg_total_relation_size(c.oid) desc;

-- Q13. Indexes never used since statistics were last reset (candidates for removal, check first).
select s.relname as table_name, s.indexrelname as index_name, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) as size, i.indisunique
from pg_stat_user_indexes s join pg_index i on i.indexrelid = s.indexrelid
where s.schemaname = 'public' and s.idx_scan = 0
order by pg_relation_size(s.indexrelid) desc;

-- Q14. Money columns still 32-bit integer (centavos overflow at 2,147,483,647 = PHP 21.47 million).
select table_name, column_name, data_type from information_schema.columns
where table_schema = 'public' and data_type = 'integer'
  and column_name ~ '(amount|price|total|salary|allowance|gross|net|tax|paid|credited|balance|points)'
order by 1, 2;

-- Q15. Rows deleted so far from tables that hold history (non-zero means hard deletes happen).
select relname, n_tup_del from pg_stat_user_tables
where schemaname = 'public' and n_tup_del > 0 order by n_tup_del desc;
```

---

## §AUTH: copied from 03-AUTHENTICATION-FLOW.md (11. Read-only SQL for verification)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All of these are `SELECT` only. Run them as a read-only role, or inside `begin transaction read only; … rollback;`.
None of them returns emails or password hashes.

**Q0 – control registry** (database `bishnoi_control`):
```sql
select org_id, code, login_domain, database is null as is_home, paused_at is not null as paused
from company order by id;
```

**Q1 – every seat login equal to a person's email, in the same company.** Run in **each** company database,
with `:dom` set to that company's `login_domain` from Q0 (`\set dom '2mginc.com'` for the home company):
```sql
select s.id as seat_id, lower(s.login) as seat_login, s.active as seat_active,
       p.id as email_person_id, p.active as email_person_active,
       (select h.person_id from seat_holder h
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_today,
       (select hp.active from seat_holder h join person hp on hp.id = h.person_id
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_active
from seat s
join person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
where s.login is not null
order by s.active desc, s.id;
-- Rows where holder_today <> email_person_id and seat_active and holder_active are SHADOWED emails.
```

**Q1b – cross-company variant (AUTH-03).** In company B, find active people whose email is on company A's domain:
```sql
select lower(split_part(email, '@', 1)) as local_part, id, active
from person where lower(email) like '%@' || lower(:'dom_a');
```
Then in company A, check whether any of those local parts is an active seat login:
```sql
select lower(login) from seat where active and lower(login) = any(:'local_parts'::text[]);
```

**Q1c – other anomalies in the namespace** (each company database):
```sql
select id, login from seat where login like '%@%';                                  -- can never match a seat lookup
select lower(login) as login, count(*) from seat where login is not null group by 1 having count(*) > 1;  -- reuse across inactive seats
select count(*) as people_without_email_or_seat from person p
 where p.active and p.email is null
   and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active and s.login is not null
                   where h.person_id = p.id and h.kind = 'holder'
                     and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                     and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));
```

**Q2 – which database holds person 116's email** (each company database):
```sql
select current_database() as db,
       exists (select 1 from person where lower(email) = 'fin1@2mginc.com') as has_email,
       (select id from person where lower(email) = 'fin1@2mginc.com') as person_id,
       (select active from person where lower(email) = 'fin1@2mginc.com') as active;
```

**Q3 – seat `fin1` and the two people** (the 2MG database):
```sql
select s.id as seat_id, s.active as seat_active, s.module, h.id as holder_row, h.person_id, h.kind,
       h.starts_on, h.ends_on
from seat s left join seat_holder h on h.seat_id = s.id
where lower(s.login) = 'fin1' order by s.id, h.starts_on, h.id;

select id, role, active, password_pending, must_change_password, failed_logins, locked_until,
       last_sign_in_at, lower(email) = 'fin1@2mginc.com' as email_is_fin1
from person where id in (5, 116);

select h.person_id, h.seat_id, s.login as seat_login, s.active as seat_active, h.kind, h.starts_on, h.ends_on
from seat_holder h join seat s on s.id = h.seat_id
where h.person_id in (5, 116) order by h.person_id, h.starts_on;

select person_id, on_at is not null as two_step_on, failed, locked_until
from person_two_step where person_id in (5, 116);
```

**Q4 – evidence of the effect** (the 2MG database):
```sql
select at, kind, doer_id, through_id, ip is not null as has_ip
from activity_log
where kind in ('sign_in', 'sign_in_failed') and doer_id in (5, 116)
order by at desc limit 100;

select count(*) as failed_tries_typed_as_fin1
from activity_log where kind = 'sign_in_failed' and what like '%(login "fin1@2mginc.com")%';
```

**Q5 – how the email was set** (the 2MG database). Only `what` and the time are shown. The `changes` JSON is left out because it holds emails.
```sql
select at, by_person, kind, what from hr_event where person_id in (5, 116) and kind in ('login', 'joined') order by at;
select created_at, by_person, kind, detail from account_event where person_id in (5, 116) order by id;
```

**Q6 – session hygiene (AUTH-07, AUTH-08, AUTH-09)** (each company database):
```sql
select count(*) filter (where viewed_by is not null and acting_since is null
                         and expires_at > created_at + interval '2 hours 5 minutes') as long_look_sessions,
       count(*) filter (where viewed_by is null and created_at < now() - interval '60 days') as sessions_older_than_60d,
       count(*) filter (where desk is not null) as desk_sessions
from session where expires_at > now();
```

---

---

## §AUTHZ: copied from 04-IAM-AND-AUTHORIZATION.md (9. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All statements are `select`-only. They return ids, roles and counts — no names, emails or pay. Run inside
`begin transaction read only; … rollback;`.

```sql
-- V1. Role constraints as installed
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conname in ('person_role_check','seat_module_check','seat_request_module_check','session_desk_check',
                  'desk_shift_desk_check','order_assignment_desk_check')
order by 1, 2;

-- V2. Role distribution
select role, active, count(*) from person group by role, active order by role, active;

-- V3. person.role differs from the main seat's module (projectOrg drift; top roles excluded)
with today as (select (now() at time zone 'Asia/Manila')::date d),
main as (
  select distinct on (h.person_id) h.person_id, s.module
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, m.module
from person p join main m on m.person_id = p.id
where p.active and p.role <> m.module and p.role not in ('ceo','admin') and m.module not in ('ceo','admin');

-- V4. Active people with a working role but no current seat (AUTHZ-02)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select p.role, count(*) as people
from person p, today
where p.active and p.role not in ('ceo','admin')
  and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active
                  where h.person_id = p.id and h.kind = 'holder'
                    and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d))
group by p.role order by 2 desc;

-- V5. People holding seats of different modules today (multi-role candidates)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select h.person_id, array_agg(distinct s.module order by s.module) as modules
from seat_holder h join seat s on s.id = h.seat_id and s.active, today
where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
group by h.person_id having count(distinct s.module) > 1;

-- V6. Possible duplicate person rows used as "second accounts" (counts only)
select count(*) as names_with_more_than_one_active_row
from (select lower(trim(name)) from person where active group by 1 having count(*) > 1) x;

-- V7. Live sessions by role, workspace, desk, viewing, acting
select p.role, s.workspace, s.desk, (s.viewed_by is not null) as viewing,
       (s.acting_since is not null) as acting, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now()
group by 1,2,3,4,5 order by 1,2;

-- V8. Sessions whose workspace does not belong to the person's role
select s.workspace, p.role, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now() and s.workspace is not null
  and not (s.workspace = case p.role when 'medrep' then 'sales' when 'team_lead' then 'leads'
        when 'manager' then 'heads' when 'staff' then 'office' else p.role end
       or (s.workspace = 'books' and p.role in ('finance','ceo','admin')))
group by 1,2;

-- V9. Management approver scope (null = all divisions, AUTHZ-11)
select (approves is null) as approves_all, cardinality(approves) as n_divisions, count(*)
from person where active and role = 'management' group by 1,2;

-- V10. Self-approval evidence (AUTHZ-07)
select count(*) filter (where approved_by = raised_by)  as approved_own_raised,
       count(*) filter (where approved_by = medrep_id)  as approved_own_sale
from sales_order where approved_by is not null;
select count(*) as pay_changes_decided_on_own_pay from pay_change where decided_by = person_id;
select count(*) as pay_changes_decided_by_asker  from pay_change where decided_by = asked_by;

-- V11. Top accounts and who holds them (ids only)
select id, role, active from person where role in ('ceo','admin','hr') order by role, id;

-- V12. Admin acting / viewing volume in the activity log (last 30 days)
select kind, count(*) from activity_log
where at > now() - interval '30 days' and kind in ('act_start','act_end','act_refused','look_start','look_end')
group by kind;
select count(*) as changes_through_another_account
from activity_log where at > now() - interval '30 days' and kind = 'change' and through_id is not null;

-- V13. Activity lines whose session row no longer exists (AUTHZ-04 attribution loss)
select count(*) from activity_log a
where a.session_id is not null and not exists (select 1 from session s where s.id = a.session_id);

-- V14. Database functions that read a role (AUTHZ-06)
select n.nspname, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog','information_schema')
  and p.prosrc ~* '\m(p|person|q|b|dp)\.role\M|\mrole\s*(=|in|<>)'
order by 1,2;
select tgrelid::regclass, tgname, tgfoid::regproc from pg_trigger
where not tgisinternal and tgname in ('order_step_moved','order_seat','order_status_since');

-- V15. IAM foundation on staging (Observed / Unverified)
select table_schema, table_name from information_schema.tables where table_schema = 'iam' order by 2;
select table_name, column_name, data_type, is_nullable from information_schema.columns
where table_schema = 'iam' order by table_name, ordinal_position;
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint
where connamespace = 'iam'::regnamespace order by 1, 2;
-- Only after V15 confirms the columns (names below are the design's, not verified):
-- select count(*) from person p where p.active and not exists (select 1 from iam.account a where a.person_id = p.id);
-- select a.person_id, count(*) from iam.account_role r join iam.account a on a.id = r.account_id
--   where r.ended_at is null group by 1 having count(*) > 1;
-- select count(*) from iam.account_role r join iam.account a on a.id = r.account_id join person p on p.id = a.person_id
--   where r.ended_at is null and r.role <> p.role;   -- grants that differ from today's person.role
```

---

---

## §MC: copied from 05-MULTI-COMPANY-ARCHITECTURE.md (13. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run each block on the database named. All statements are `select`/`show`; none print secrets.
Where personal data would show, the queries return hashes or counts only.

#### 13.1 Server level (any DB, e.g. `postgres`)

```sql
show max_connections;
select datname, pg_size_pretty(pg_database_size(datname)) as size
  from pg_database where not datistemplate order by 1;
select datname from pg_database where datname ~ '^co_' order by 1;   -- compare with company.database
select rolname, rolsuper, rolcreatedb, rolcanlogin from pg_roles where rolname = current_user;
select datname, usename, application_name, state, count(*)
  from pg_stat_activity group by 1,2,3,4 order by 1,2;
select datname, count(*) as connections from pg_stat_activity group by 1 order by 2 desc;
```

#### 13.2 `bishnoi_control`

```sql
select name, applied_at from schema_migration order by name;
select id, org_id, code, login_domain, database, paused_at is not null as paused, created_at
  from company order by id;
select count(*) filter (where database is null) as home_rows,
       count(*) filter (where database is not null and database !~ '^co_[1-9][0-9]{5}$') as odd_names
  from company;
select id, login_id, active, failed_tries, locked_until, totp_sealed is not null as has_totp,
       last_sign_in_at, created_at
  from control_person order by id;
select count(*) as sessions, count(*) filter (where expires_at < now()) as expired,
       max(created_at) as newest from control_session;
select what, count(*), max(at) from control_event group by 1 order by 3 desc;
select e.at, e.what, co.code from control_event e left join company co on co.id = e.company_id
  where e.what in ('added','changed','paused','resumed','admin_password','panel_login_made')
  order by e.at desc limit 50;
```

#### 13.3 Each company DB (`postgres` and `co_749607`; staging: `bishnoi_staging`, `co_749607`)

```sql
-- schema parity: compare the two results between DBs
select count(*) as migrations, max(name) as last from schema_migration;
select name from schema_migration order by name;
select name, outcome, ran_at from data_step order by ran_at;

-- the company's own identity in its DB
select key, value->>'name' as name, updated_by is not null as saved from setting where key = 'company';
select company, registered_name, tin is not null as has_tin, is_tamp from bir_taxpayer_profile order by 1;
select company, count(*) from finance_account_map group by 1 order by 1;
select name, value from counter where name like 'invoice:%' order by 1;

-- in-row company codes (MC-03, MC-04)
select company, count(*) as employees, count(*) filter (where employee_code is not null) as with_code
  from employee group by 1 order by 1;
select company, left(upper(employee_code), 4) as prefix, count(*)
  from employee where employee_code is not null group by 1,2 order by 1,2;
select invoice_from, count(*) from sales_order group by 1 order by 1;
select invoice_from, count(*) from invoice group by 1 order by 1;
select company, count(*) from book_doc group by 1 order by 1;
select company, count(*) from hr_document group by 1 order by 1;

-- identifiers for cross-company clash checks (hashes only; compare lists between DBs offline)
select md5(lower(email)) as email_hash from person where active and email is not null order by 1;
select md5(lower(login)) as seat_login_hash from seat where active and login is not null order by 1;
select kind, md5(key) as account_hash, active from channel_account order by 1,2;

-- people and sessions
select role, active, count(*) from person group by 1,2 order by 1,2;
select count(*) as sessions, count(*) filter (where expires_at > now()) as live from session;

-- demo data present (MC-09)
select count(*) as demo_customers from customer where note like 'Demo · 1 Dec%';  -- DEMO_MARK, demo/ceo-demo.ts:28

-- files held as bucket keys vs bytes (MC-12)
select table_name from information_schema.columns
  where table_schema = 'public' and column_name = 'key' and data_type = 'text' order by 1;
```

For the clash check, the same `email_hash` or `seat_login_hash` appearing in both company outputs
confirms MC-06 in practice.

---

---

## §HR: copied from 06-HR-AND-ORGANIZATION.md (8. Read-only verification SQL (live))

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

```sql
-- V1. person.role differs from the module of their deciding seat today (excluding top roles)
with today as (select (now() at time zone 'Asia/Manila')::date d),
seat_now as (
  select distinct on (h.person_id) h.person_id, s.id seat_id, s.module, s.title, s.area_id, s.boss_id
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind='holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, sn.module, p.title, sn.title as seat_title,
       p.area_id, sn.area_id as seat_area, p.reports_to, sn.boss_id
from person p join seat_now sn on sn.person_id = p.id
where p.active and (
  (p.role <> sn.module and p.role not in ('ceo','admin') and sn.module not in ('ceo','admin'))
  or p.title is distinct from sn.title
  or p.area_id is distinct from sn.area_id
  or (p.reports_to is distinct from sn.boss_id and sn.boss_id is distinct from p.id));

-- V2. Seats with more than one holder in force today, and overlapping holder intervals at any time
select seat_id, count(*) from seat_holder
where kind='holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

select a.seat_id, a.id, b.id, a.starts_on, a.ends_on, b.starts_on, b.ends_on
from seat_holder a join seat_holder b on a.seat_id = b.seat_id and a.id < b.id
 and a.kind='holder' and b.kind='holder'
 and daterange(a.starts_on, a.ends_on, '[]') && daterange(b.starts_on, b.ends_on, '[]')
where coalesce(a.ends_on, 'infinity') >= a.starts_on and coalesce(b.ends_on, 'infinity') >= b.starts_on;

-- V3. More than one acting cover in force on a seat; more than one active lead seat per unit
select seat_id, count(*) from seat_holder
where kind='acting' and starts_on <= current_date and (ends_on is null or ends_on >= current_date)
group by seat_id having count(*) > 1;
select unit_id, count(*) from seat where active and lead group by unit_id having count(*) > 1;

-- V4. Active people with no seat in force who still carry org fields (frozen projection, HR-04)
select p.id, p.role, p.area_id, p.channel_id, p.reports_to
from person p
where p.active and p.role not in ('ceo','admin','hr')
  and not exists (select 1 from seat_holder h where h.person_id = p.id and h.kind='holder'
                  and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))
  and (p.area_id is not null or p.reports_to is not null or p.channel_id is not null);

-- V5. Two or more active people sharing one area (stale area_id)
select area_id, count(*) from person where active and area_id is not null group by area_id having count(*) > 1;

-- V6. person.active vs employee.status; persons without employee; employee without person row is impossible (FK)
select p.id, p.active, e.status from person p join employee e on e.person_id = p.id
where (p.active and e.status = 'left') or (not p.active and e.status = 'active');
select p.id, p.role, p.active from person p
where not exists (select 1 from employee e where e.person_id = p.id) and p.role <> 'admin';

-- V7. Shell accounts swallowed by ensureRecords (HR-03): employee rows with no creator, no seat ever, role staff
select p.id, p.role, e.created_by, e.hire_date, p.created_at
from person p join employee e on e.person_id = p.id
where p.active and p.role = 'staff' and e.created_by is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id);

-- V8. hire_date disagreeing with the first holding; left_on disagreeing with the last
select e.person_id, e.hire_date, min(h.starts_on) first_seat, e.left_on, max(h.ends_on) last_end
from employee e left join seat_holder h on h.person_id = e.person_id and h.kind='holder'
group by e.person_id, e.hire_date, e.left_on
having e.hire_date is distinct from min(h.starts_on)
    or (e.left_on is not null and e.left_on is distinct from max(h.ends_on));

-- V9. Leave approver snapshot disagreeing with the current reporting line (pending requests)
select l.id, l.person_id, l.approver_id, p.reports_to
from person_leave l join person p on p.id = l.person_id
where l.status = 'asked' and l.approver_id is distinct from p.reports_to;

-- V10. Management people with null "approves" (= every division) and stale approves on non-Management
select id, role, approves from person where active and role = 'management' and approves is null;
select id, role, approves from person where approves is not null and role <> 'management';

-- V11. Orders whose credited person today differs from the seller who held the seat on the order day (HR-02 size)
select count(*) from sales_order o
where o.seat_id is not null and o.status not in ('draft','cancelled')
  and (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
         order by h.starts_on desc, h.id desc limit 1)
   is distinct from
      (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= (o.created_at at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (o.created_at at time zone 'Asia/Manila')::date)
         order by h.starts_on desc, h.id desc limit 1);

-- V12. sales_target vs seat_target for the current holder this month (HR-08)
select h.person_id, s.id seat_id, st.amount seat_amt, pt.amount person_amt, st.tlb, pt.tlb, st.billed, pt.billed
from seat_holder h join seat s on s.id=h.seat_id and s.active
join seat_target st on st.seat_id=s.id and st.month=date_trunc('month', current_date)::date
left join sales_target pt on pt.person_id=h.person_id and pt.month=st.month
where h.kind='holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
  and (pt.amount is distinct from st.amount or pt.tlb is distinct from st.tlb or pt.billed is distinct from st.billed);

-- V13. person.title differing from employee.position (HR-01) and positions not on HR's list
select p.id, p.title, e.position from person p join employee e on e.person_id=p.id
where p.active and e.position is not null and e.position <> coalesce(p.title,'');
select distinct s.title from seat s where s.active
  and not exists (select 1 from hr_position hp where lower(hp.name)=lower(trim(s.title)) and hp.archived_at is null);

-- V14. Org-unit cycles (no database check) and channel heads that disagree with the projection
with recursive up(start, id, depth) as (
  select id, parent_id, 1 from org_unit where parent_id is not null
  union all select up.start, u.parent_id, up.depth+1 from up join org_unit u on u.id=up.id
  where u.parent_id is not null and up.depth < 60)
select distinct start from up where id = start;

-- V15. Duplicate employee codes across companies (index is per company)
select upper(employee_code), count(*), array_agg(distinct company)
from employee where employee_code is not null group by 1 having count(*) > 1;
```

---

---

## §BIZ: copied from 07-BUSINESS-MODULES.md (7. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All `select` only. Run per company database.

```sql
-- V1 (BIZ-01) Orders whose stored seat differs from what fillOrderSeats' first rule would pick today.
select o.id, o.code, o.seat_id,
  (select h.seat_id from seat_holder h join seat s on s.id = h.seat_id and s.active and s.area_id is not null
    where h.person_id = o.medrep_id and h.kind = 'holder'
      and h.starts_on <= (now() at time zone 'Asia/Manila')::date
      and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    order by h.starts_on, h.id limit 1) as medrep_seat_today
from sales_order o where o.status <> 'cancelled' limit 200;
select count(*) filter (where seat_id is null) as no_seat, count(*) from sales_order;

-- V2 (BIZ-02) Zoho invoices without a seat, and Zoho names not mapped.
select coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name') as name, count(*), sum(d.total)
from book_doc d left join zoho_seller zs on zs.name = coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')
where d.kind = 'invoice' and d.zoho_id is not null and zs.seat_id is null group by 1 order by 3 desc nulls last;

-- V3 (BIZ-02/BIZ-14) Orders whose stored division differs from what their seat gives today.
select o.division, seat_division(o.seat_id) as today, count(*)
from sales_order o where o.seat_id is not null and o.status <> 'cancelled'
group by 1, 2 having o.division is distinct from seat_division(o.seat_id);

-- V4 (BIZ-03/BIZ-10) People holding more than one seat today, and their single projected role.
select p.id, p.role, array_agg(s.module order by s.id) as seat_modules, count(*)
from seat_holder h join seat s on s.id = h.seat_id and s.active join person p on p.id = h.person_id
where h.starts_on <= (now() at time zone 'Asia/Manila')::date
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
group by p.id, p.role having count(*) > 1;

-- V5 (BIZ-03) Who receives Finance/Dispatch bells today.
select role, count(*) from person where active and role in ('finance', 'dispatch', 'management') group by role;

-- V6 (BIZ-04) Who counts as "the PAP person", and open PAP cases per person.
select p.id, p.active, (select count(*) from lead l where l.assigned_to = p.id and l.desk = 'pap' and l.state = 'open') as open_cases
from person p where p.role = 'medrep' and p.channel_id = (select id from channel where code = 'PAP');
select count(*) from lead l join person p on p.id = l.assigned_to where l.desk = 'pap' and l.state = 'open' and not p.active;

-- V7 (BIZ-05) Customers edited after their invoices were issued (name/TIN may differ on reprint).
-- (no updated_at on customer: check the activity log for customer changes after invoice dates)
select count(*) from activity_log a where a.path like '/api/customers/%' and a.method in ('PUT', 'PATCH', 'POST');

-- V8 (BIZ-06) Enquiries handed to PAP whose origin agent is no longer on the desk.
select count(*) from lead l join person p on p.id = l.origin_person_id
where l.desk = 'pap' and not (p.role in ('online', 'admin')
  or (p.role = 'medrep' and p.channel_id = (select id from channel where code = 'ONLINE')));

-- V9 (BIZ-07) Months where the three target stores disagree.
select t.month, sum(t.amount) as seat_targets,
  (select sum(amount) from sales_target st where st.month = t.month) as person_targets,
  (select sum(target) from target_sheet_row r where r.month = t.month) as sheet_targets
from seat_target t group by t.month order by t.month;

-- V10 (BIZ-08) Area names that contain a current holder's name.
select a.id, a.name, p.name as holder
from area a join seat s on s.area_id = a.id and s.active
join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null
join person p on p.id = h.person_id where position(lower(p.name) in lower(a.name)) > 0;

-- V11 (BIZ-09) In-database company codes in use.
select invoice_from, count(*) from sales_order group by 1;
select company, count(*) from employee group by 1;
select company, count(*) from book_doc group by 1;

-- V12 (BIZ-10) Projection drift: person.reports_to/area_id vs seats today (run just before a tick).
select p.id, p.area_id, s.area_id as seat_area
from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
join seat s on s.id = h.seat_id and s.active where p.area_id is distinct from s.area_id;

-- V13 (BIZ-12) Person-owned work held by inactive people.
select 'b2b_nbd' k, count(*) from b2b_account b join person p on p.id = b.nbd_id where not p.active and b.dropped_at is null
union all select 'b2b_crr', count(*) from b2b_account b join person p on p.id = b.crr_id where not p.active and b.dropped_at is null
union all select 'lead', count(*) from lead l join person p on p.id = l.assigned_to where not p.active and l.state = 'open'
union all select 'sample_stock', count(*) from sample_stock x join person p on p.id = x.person_id where not p.active
union all select 'complaint', count(*) from complaint c join person p on p.id = c.owner_id where not p.active
union all select 'tender', count(*) from tender t join person p on p.id = t.owner_id where not p.active;

-- V14 (BIZ-16) Index coverage on person/seat FK columns, from the catalogue.
select c.conrelid::regclass as tbl, a.attname as col
from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and c.confrelid in ('person'::regclass, 'seat'::regclass)
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- V15 (BIZ-17) People with more than one scored seat in a month (by visits/orders per seat).
select o.medrep_id, date_trunc('month', o.created_at) m, count(distinct o.seat_id)
from sales_order o where o.status <> 'cancelled' group by 1, 2 having count(distinct o.seat_id) > 1;
```

---

---

## §PERF: copied from 08-BACKEND-AND-PERFORMANCE.md (17. Read-only SQL to measure on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run per company database (`co_<orgId>` and the home database) with a read-only role. All are SELECT
or SHOW. None prints personal data.

```sql
-- 1. Foreign keys without an index whose first column is the FK column
select c.conrelid::regclass as table_name, a.attname as column_name
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and array_length(c.conkey, 1) = 1
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- 2. Biggest tables and their growth candidates
select relname, n_live_tup, n_dead_tup, pg_size_pretty(pg_total_relation_size(relid)) as total_size,
       seq_scan, idx_scan, last_autovacuum, last_autoanalyze
from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 30;

-- 3. Tables read mostly by sequential scans
select relname, seq_scan, seq_tup_read, idx_scan, n_live_tup
from pg_stat_user_tables where seq_scan > 0 order by seq_tup_read desc limit 20;

-- 4. Expired sessions never cleaned
select count(*) filter (where expires_at <= now()) as expired,
       count(*) filter (where expires_at > now()) as live,
       count(*) filter (where desk is not null and expires_at > now()) as live_desk_screens
from session;

-- 5. Activity log volume per day (last 30 days)
select (at at time zone 'Asia/Manila')::date as day, kind, count(*)
from activity_log where at > now() - interval '30 days' group by 1, 2 order by 1 desc, 3 desc;

-- 6. Slow screens recorded by the app itself
select method, path, count(*) as slow_calls,
       percentile_cont(0.5) within group (order by ms) as p50_ms, max(ms) as max_ms,
       round(avg(queries)) as avg_queries
from slow_request where at > now() - interval '14 days'
group by 1, 2 order by slow_calls desc limit 30;

-- 7. Deadlocks and conflicts since stats reset
select datname, deadlocks, conflicts, xact_commit, xact_rollback, stats_reset
from pg_stat_database where datname = current_database();

-- 8. Connections now (run on the server, any database)
select datname, usename, state, count(*) from pg_stat_activity group by 1, 2, 3 order by 4 desc;
show max_connections;

-- 9. Timeouts in force for the app's role
select name, setting from pg_settings
where name in ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout', 'deadlock_timeout');

-- 10. Orders waiting at each desk (size of the share-out lock set); adjust the status list to AT_DESK
select status, count(*) from sales_order group by status order by 2 desc;

-- 11. Reporting-line cycles (should be zero rows)
with recursive up as (
  select id as start, reports_to as at, 1 as depth, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.depth + 1, u.path || p.id
  from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and u.depth < 50)
select start, depth from up where at = start limit 20;

-- 12. Score-card duplicates (lockMonth race)
select person_id, month, (recipe = 'field') as field, count(*)
from score_month group by 1, 2, 3 having count(*) > 1;

-- 13. Most expensive statements, if pg_stat_statements is installed
select calls, round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms,
       left(regexp_replace(query, '\s+', ' ', 'g'), 160) as query
from pg_stat_statements order by total_exec_time desc limit 25;
```

---

## §SEC: copied from 09-SECURITY-AND-INTEGRITY.md (16. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run in each company database unless marked. All are SELECT/SHOW. Results are counts or ids, not
personal values.

```sql
-- 1. Seat logins that shadow a person's email local part (sign-in ambiguity, SEC-08)
select s.id as seat_id, p.id as person_id
from seat s join person p on split_part(lower(p.email), '@', 1) = lower(s.login)
where s.active and s.login is not null and p.active;

-- 2. Seats with more than one holder in force today (SEC-08, SEC-16)
select seat_id, count(*) as holders
from seat_holder
where kind = 'holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

-- 3. Possible duplicate people: same normalised name, both active (ids only)
select array_agg(id order by id) as person_ids
from person where active
group by lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) having count(*) > 1;

-- 4. Active people with no email and no seat (orphan accounts)
select count(*) from person p
where p.active and p.email is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));

-- 5. Duplicate customers by phone (SEC-09)
select kind, count(*) as groups, sum(n) as rows_in_groups from (
  select kind, phone_key, count(*) as n from customer
  where active and phone_key is not null group by kind, phone_key having count(*) > 1) d
group by kind;

-- 6. Points balances below zero or out of line with entries (SEC-16)
select count(*) filter (where a.balance < 0) as negative,
       count(*) filter (where a.balance <> coalesce(e.sum, 0)) as mismatched
from points_account a left join (select account_id, sum(points) as sum from points_entry group by 1) e on e.account_id = a.id;

-- 7. Role holders by role, and how many Admins/CEOs exist (SEC-03, SEC-04)
select role, count(*) from person where active group by role order by 2 desc;

-- 8. Seat modules that grant sensitive roles, and who holds them today
select s.module, count(distinct h.person_id) as holders
from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
where s.active and s.module in ('finance', 'management', 'dispatch', 'hr', 'inventory')
group by s.module;

-- 9. Desk-screen sessions and activity attributed to desk lead seats (SEC-01, SEC-02)
select desk, count(*) as live_sessions from session where desk is not null and expires_at > now() group by desk;

-- 10. Activity-log protection still in place (SEC-06)
select tgname, tgenabled from pg_trigger where tgrelid = 'activity_log'::regclass and not tgisinternal;
select tableowner, count(*) from pg_tables where schemaname = 'public' group by tableowner;
select rolname, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user;

-- 11. Activity lines whose IP differs inside one session (X-Forwarded-For spoofing signal)
select session_id, count(distinct ip) as ips from activity_log
where session_id is not null and at > now() - interval '30 days'
group by session_id having count(distinct ip) > 3 order by 2 desc limit 20;

-- 12. Admin resets and email changes of top accounts (SEC-04)
select e.kind, count(*) from account_event e join person p on p.id = e.person_id
where p.role in ('ceo', 'admin') group by e.kind;

-- 13. Order codes per prefix (SEC-19)
select split_part(code, '-', 1) as prefix, count(*) from sales_order where code is not null group by 1;

-- 14. Reporting cycles (SEC-16; zero rows expected)
with recursive up as (
  select id as start, reports_to as at, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.path || p.id from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and array_length(u.path, 1) < 50)
select start from up where at = start limit 20;

-- 15. Leftover PINs (credential copy that should be gone)
select count(*) from person where pin_hash is not null;

-- 16. Same login email in two companies: run in each company DB and compare the hashes, not the emails
select md5(lower(email)) as email_hash from person where active and email is not null;
```

---
