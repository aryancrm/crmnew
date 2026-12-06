# 17 · Multi-tenant authorization (RBAC + scopes + policies): assessment and plan, for approval

| | |
|---|---|
| Status | **Phase A built** (5 Dec 2026, branch `structure`; practice databases only). Phases B–D approved, not built. |
| Date | 5 Dec 2026, branch `structure` |
| Builds on | `00`–`09` (central identity in `bishnoi_control.iam`, company `authz`), `16-PHASE3-PLAN.md` (central sign-in cut-over), the access catalogue built on 5 Dec (`apps/api/src/access/`) |
| Inspected | `apps/api/src` (auth, http `allow`, org, hr, companies router, control panel), migrations 0001–0191 and control 0001–0005, the practice databases `crmnew_v2` and `bishnoi_control`, `apps/web/src` (menus, shell, admin pages) |

## 1. Verdict

Possible, and the right direction. About half of it exists or is designed already: tenant databases,
the central identity design, an org model, a permission catalogue enforced at one choke point, and
audit logs. What is missing is the authorization **model** in data (permission sets, custom roles,
scoped multi-assignments, policies) and the move of record-level rules from code into scopes.
It is an evolution with parity tests at every step, not a rewrite.

## 2. What exists today

### 2.1 Tenancy
- **One database per company**, listed in `bishnoi_control.company`; `companies/router.ts` picks the
  database by login email, domain or Org ID; `asCompany()` carries the company through a request.
  Isolation is physical. Good.
- **GPI is not separated yet.** Its people sit in the 2MG database (`employee.company = 'gpi'`); the
  move to its own database is decided in principle (V2 decision "GPI move") but not done. Until then
  "GPI vs 2MG isolation" is a column, not a database. **Prerequisite.**

### 2.2 Authentication (who you are)
- Each company database: `person` (email, password, lock-out), `session`, two-step sign-in, view-as and
  acting (logged), desk shared screens.
- The platform's own team: `bishnoi_control.control_person` (Super Admin, Platform Support): a
  separate plane. Keep it separate.
- **Central identity is designed and rehearsed, not applied** (`00`–`09`, `execution/01`–`15`):
  `iam.identity`, `account`, `login_alias`, `company_membership`, `session`, `mfa`; a staged backfill
  job (`apps/api/src/iam/`). Cut-over is `16-PHASE3-PLAN.md`. Neither `iam` nor `authz` exists in the
  practice databases.

### 2.3 Authorization (what you may do)
| Piece | Where | State |
|---|---|---|
| One role per person | `person.role`, CHECK of 13 codes (migration 0068) | Hard-coded list |
| Role comes from the seat | `seat.module` → `person.role` (`org/service.ts` sync) | **Position and access are one thing** |
| Action checks | `allow(me, roles, what)`, 247 calls | Since 5 Dec all read the **access catalogue** (256 actions, 19 modules, kind View/Create/Edit/Delete/Approve) and a per-company override table `public.access_rule` |
| Other role checks | 368 server, 177 screen `role ===` / `includes(me.role)` | Hard-coded |
| Menus and homes | `menus.ts`, `home.tsx` by role | Hard-coded |
| Record-level (who sees which rows) | 137 "own record" filters (`medrep_id = me.id`…), 20 team/area helpers (`org/scope.ts`), `person.approves` divisions, area holders, channel | Correct, but in code |

### 2.4 Organization
`org_unit` tree (company → business → department → line → team), `seat` (title = position, `module` =
role, lead, reports-to seat, area, office/field), `seat_holder` history, `channel` with `division`,
`area`, HR's list of positions, `employee` (classification, department text). A solid base for
scopes; it must stay the single source of the structure.

### 2.5 Audit
`activity_log` (append-only, who through whom), `hr_event`, `account_event`, `control_event`.

## 3. Conflicts and risks found

| # | Finding | Impact | Resolution |
|---|---|---|---|
| C1 | Today's `public.access_rule` (migration **0191**) overlaps the designed `authz.role_permission`, and took the number `02` reserved for `0191_authz_company.sql`. | Two places for "who may do what" if left. | Fold it into `authz` in phase A. It is empty everywhere and not live; renumber the authz migration. |
| C2 | `me.role` is read in ~436 places and means "the one role". The design (`02` §4) keeps one *active* role per request; this request asks for **several scoped assignments** at once. | Multi-role touches every role read. | Decide: union of permissions across assignments (recommended) with a *primary* role kept only for the home screen and menus during the transition. |
| C3 | Access is derived from the seat (`seat.module`). | Can't give a person a second role or a custom role without editing their seat. | Seat gives a **default assignment** (`source = seat`); others are added beside it. Position stays HR's; access stays the Admin's. |
| C4 | 545 role-name checks and 137 ownership filters live in code. | Data scopes don't apply until each is moved. | Move area by area behind parity tests; a lint rule forbids new role literals. |
| C5 | GPI shares 2MG's database. | Tenant isolation isn't physical for GPI. | Do the GPI move (decided) before turning on per-company custom roles for GPI. |
| C6 | CHECK lists on `person.role` and `seat.module`; `ROLE_LABEL`; menus keyed by role. | Custom roles can't be stored or shown. | Expand-contract: add `authz.role`, backfill, then replace CHECKs with FKs; menus by permission. |
| C7 | Business codes used as logic (`channel.code = 'ONLINE'` makes an office MedRep; classifications). | Not everything "hard-coded" is access. | Keep business codes as **attributes** policies can read; don't turn business rules into roles. |
| C8 | `allow()` must answer synchronously, per request, per company. | Performance and staleness. | In-memory resolution per company and person with a version number bumped in the same transaction as any change; cache rebuilt on mismatch. |

## 4. Target model

Layers, each with one owner:

| Layer | What | Where | Owner |
|---|---|---|---|
| Identity | a human, their account, logins, MFA, sessions | `bishnoi_control.iam` (designed `01`) | Platform |
| Membership | which companies an account may enter | `iam.company_membership` | Platform + company Admin |
| Organization | units, seats, positions, channels, areas | existing tables, company DB | HR |
| Employment | the person's HR record | `employee` | HR |
| Permission | `application.resource.action`, e.g. `sales.order.approve`, `finance.journal.post`, `hr.payroll.release` | `authz.permission` (generated from the catalogue) | Code |
| Permission set | reusable bundle ("Collections clerk") | `authz.permission_set`, `authz.permission_set_item` | Company Admin |
| Role | named job access, system (the 13) or custom | `authz.role`, `authz.role_permission_set` | Company Admin |
| Group | people together (by hand, later by unit/position) | `authz.group`, `authz.group_member` | Company Admin |
| Data scope | which records: company, unit subtree, channel, area, own records | `authz.scope` (designed `02` §3.4, plus `subtree` and `own`) | Company Admin |
| Assignment | principal (person or group) × role × scope, from–to, source, reason | `authz.assignment` (the designed `account_role`, generalized) | Company Admin |
| Policy | attribute conditions, allow or deny (deny wins); separation of duties | `authz.policy`, `authz.role_conflict` | Company Admin |
| Review | periodic re-certification of assignments | `authz.access_review`, `authz.access_review_item` | Company Admin |
| Audit | every change, in the same transaction | `authz.change_log` + `activity_log` | System |

**The engine** (`apps/api/src/access/engine.ts`, one place):

- `authorize(me, permission, resource?)` → `{ allowed, reasons[] }`. Default deny. Assignments → roles → sets →
  permissions, each within its scope; policies after (deny overrides); separation of duties at assignment time.
- `scopeFilter(me, permission)` → a SQL condition for list queries (record-level).
- `explain(person, permission, resource?)` → the reasons, for the "why" preview.
- `allow(me, roles, what)` stays as a thin adapter: the catalogue maps `what` to a permission, then `authorize`.
  Every one of the 247 checks moves at once, as on 5 Dec.

## 5. Administration screens

| Section | Built from |
|---|---|
| Overview | Admin's Overview (exists) + access health: unused roles, people with conflicting roles, reviews due |
| Users | Accounts (exists): status, logins, sessions, their assignments |
| Organization | HR's org chart, positions, channels, areas (exist): read here, edited by HR |
| Groups | new |
| Roles | new **directory**: search, filter (system/custom, module, in use); replaces the role tabs |
| Permission Sets | new editor; today's module × View/Create/Edit/Delete/Approve grid moves here, with app-specific actions |
| Data Access | scopes: whole company, a unit and below, a channel, an area, own records |
| Access Policies | conditions and separation-of-duties rules |
| Access Assignments | who has which role where, from–to; **effective access preview**: "why can Fiona post a journal?" |
| Access Reviews | campaigns: each manager confirms or removes their people's access |
| Audit Logs | Audit (exists), filtered to access changes |

Same design system (Panel, Tabs, Status, RowMenu, Dialog); explicit states ("Allowed", "Allowed in NCR 1
and below", "Denied by policy: separation of duties"); search and filters before long lists (Hick);
large targets for the frequent actions (Fitts); grouped by layer (Gestalt).

## 6. Migration strategy

Expand → shadow → enforce → contract, **per company**, with a switch like `auth_source`
(`authz_mode: legacy | shadow | enforce`). Nothing destructive; every step reversible.

1. **Expand**: create `authz` tables beside today's; nothing reads them.
2. **Backfill**: each active person's `person.role` becomes one assignment (scope = company; `source = seat`
   when a held seat gives it, else `legacy_backfill`); the 13 roles become system roles; each role's
   catalogue actions become one permission set; `access_rule` rows (none) carried over.
3. **Shadow**: `allow()` decides the old way; the engine decides too and logs any difference. A parity test
   runs every endpoint × role (`09` T-AZ-3).
4. **Enforce**: the company's switch to `enforce`; the old path stays for fallback.
5. **Contract**: CHECK lists → FKs, role literals removed, `access_rule` dropped, only after weeks clean.

## 7. Phases

| Phase | Delivers | Size |
|---|---|---|
| A · Foundation | Decisions below; fold `access_rule` into `authz`; permissions named `application.resource.action` from the catalogue; permission sets; system roles; assignments backfilled; engine in **shadow** with parity tests | ~1 week |
| B · Enforce + admin core | Engine enforces `allow()`; Roles directory, Permission Sets editor, Users, Access Assignments with the effective-access preview, Audit; custom roles; tests for tenant isolation, escalation (no one grants more than they hold; locked Admin security) | 1–2 weeks |
| C · Data scopes | Multiple scoped assignments; `scopeFilter` replaces ownership and team filters area by area (orders, customers, visits, HR records, finance), each behind parity tests | 2–4 weeks |
| D · Policies and governance | Groups, ABAC policies, separation of duties, access reviews; menus and screens by permission; lint rule against role literals; contract step | ~2 weeks |
| E · Central identity cut-over | `16-PHASE3-PLAN.md`, its own track; independent of A–D because authorization stays in each company | per that plan |
| Prerequisite | GPI's own database (decided, not done) before GPI gets custom roles | separate |

## 8. Decisions needed

1. **Multi-role:** union of permissions across assignments (recommended), or switch between roles one at a time (`02`'s design)?
2. **GPI separation:** before phase B for GPI, or GPI stays on 2MG's roles until moved?
3. **Ownership:** HR owns Organization and positions; the company Admin owns access. Agreed?
4. **Today's Roles & permissions page:** fold it into phase A (recommended); it stays usable until then.
5. **Approve phases A–D** (E is already planned separately).

## 9. Phase A as built (5 Dec 2026)

| Piece | Where |
|---|---|
| Schema `authz` as an **app migration** (every company database gets it on start: 2MG, GPI, any added) | `apps/api/migrations/0196_authz.sql`; supersedes `execution/04-TENANT-AUTHZ.sql`, which must not be run (it refuses once `authz` exists) |
| 256 permissions named `application.resource.action` (`sales.order.approve`, `books.journal.publish`), each with its kind and module | `apps/api/src/access/catalogue.ts` (the code is their source) |
| Written into each company on start; each of the 13 system roles gets its own permission set (`role:finance`) holding the code's defaults; a permission new in a deploy joins the sets of the roles the code gives it; the 5 Dec page's `public.access_rule` carried over once | `apps/api/src/access/sync.ts` |
| The engine: roles → permission sets → permissions, plus roles given on top of the seat's (`authz.account_role`), default deny, kept in memory per company, read again when `authz.state.version` moved; `AUTHZ_MODE=shadow` lets the code's roles decide and logs differences | `apps/api/src/access/rules.ts`; `allow()` in `http.ts` |
| Roles & permissions page now edits the role's own set, in one transaction with `authz.change_log` (append-only) and the version | `apps/api/src/access/routes.ts`, `apps/web/src/admin/access.tsx` |
| Tests: parity (256 × 13), codes, sync again changes nothing, combined roles, seat can't give CEO/Admin, tenant isolation across two databases, another server's change seen after the version moved, change log append-only, carry-over | `apps/api/src/access/engine.test.ts`, `access.test.ts` |

Deviations from `02`, decided here:

- A person's **first role stays `person.role`** (from their seat, as today); `authz.account_role` holds only the roles
  given on top. No backfill copies `person.role` into grants, so the two can't drift; the seat stays the one writer of
  the first role.
- Roles get permissions **through sets** (`role_permission_set` → `permission_set_item`), not `role_permission`, so a
  set is reusable across roles (the presets of phase B).
- `public.access_rule` stays (empty, unused) until the contract step; nothing is dropped in phase A.
- Shadow mode is a server switch (`AUTHZ_MODE=shadow`) for the first start on the live companies; the practice copies
  run the engine.
