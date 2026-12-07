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
