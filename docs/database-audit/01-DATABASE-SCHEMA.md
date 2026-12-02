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

