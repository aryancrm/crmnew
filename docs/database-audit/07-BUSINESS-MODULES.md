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
