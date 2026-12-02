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

