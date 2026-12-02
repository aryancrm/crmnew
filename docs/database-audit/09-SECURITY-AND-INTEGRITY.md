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
