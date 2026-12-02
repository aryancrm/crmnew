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
