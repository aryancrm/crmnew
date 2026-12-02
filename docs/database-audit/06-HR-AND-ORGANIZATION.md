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
