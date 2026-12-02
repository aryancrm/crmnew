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
