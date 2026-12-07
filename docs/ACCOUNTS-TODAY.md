# Accounts and users today: the present setup and its problems

Written 1 Dec 2026 on the `hr` branch, to hand the context to anyone working on accounts. It describes the
system **as it is now**, not as it should be. The proposed fix is in [ACCOUNTS-DESIGN.md](ACCOUNTS-DESIGN.md)
(plan section 36).

## 1. The system in one paragraph

Bishnoi One (the new CRM for 2MG / GetMeds) is a pnpm monorepo: `apps/api` (Hono, Zod, Drizzle, Postgres; PGlite
locally) and `apps/web` (React, Vite, TanStack Query). The database is built by hand-written SQL migrations in
`apps/api/migrations/`, applied in order on start. It has **201 tables**. The tables about people and logins are
listed below; the rest hold the business (orders, stock, books, HR pay, field visits, tenders…).

## 2. Who does what (the rules in force)

| Who | Does | Where it is written |
|---|---|---|
| **Admin** | Makes and manages **accounts** (logins): create, password reset, sessions, two-step. Can view as anyone (read only) and act through any account after typing its own password again (logged). Sees everything it views (1 Dec). | PLAN 34, 35, change log 359 |
| **HR** | Keeps **people's records** and the **org chart**: places people in seats, positions, joining, leave, payroll. Never makes anyone CEO or Admin. | PLAN 34, 35 |
| **CEO** | Approves salary changes and payroll releases; reads the people overview. Outside HR's day (no leave, attendance, payslip). | PLAN 34, change log 353 |

## 3. The tables involved today

### `person`: the user, the login and the job, all in one row

| Column | Meaning | Who writes it |
|---|---|---|
| id | Every link in the database points here (255 foreign keys) | |
| name, email (unique), phone | Who the person is | Admin, HR |
| **role** | **One role only**: medrep, team_lead, manager, management, finance, dispatch, inventory, online, hr, regulatory, staff, ceo, admin | Admin at creation, then **overwritten by the seat** |
| title, channel_id, area_id, reports_to | Their job | **Copied from the seat** by the system |
| schedule_id, approves | Working hours; what they sign off | HR |
| password_hash, must_change_password, password_pending, failed_logins, locked_until, last_sign_in_at | The login | Sign-in, Admin |
| active | Works here and can sign in (one flag for both) | HR, Admin |
| created_at | | |

### Tables hanging off `person`

| Table | What it holds |
|---|---|
| `session` | Each signed-in browser: person_id, expiry, `viewed_by` (Admin/CEO viewing as this person), `acting_since` (Admin acting), `workspace` (the department page signed in on) |
| `person_two_step` | The 6-digit sign-in code: secret, recovery codes, wrong tries |
| `sign_in_ticket` | A short step between password and two-step code |
| `account_event` | The login's history ("made by the Admin", "password reset"…) |
| `person_photo`, `person_signature` | Photo, signature for papers |
| `sign_up` | People who asked to join, before an account exists |
| `employee` | HR's record, one per person: company (2mg/gpi), employee_code, status, classification, position, department, hire date, salary, allowance, bank, SSS, PhilHealth, Pag-IBIG, TIN, personal details |

### The org chart

| Table | What it holds |
|---|---|
| `org_unit` | The boxes of the chart (departments, teams), with parent and business |
| `seat` | A position: unit, title, **module** (the role it gives), lead, area, **login** (a login ID such as `hos1` or `tl2@2mginc.com`), office or field |
| `seat_holder` | Who holds which seat, from when to when, why, who set it, and the kind of move (transfer, promotion…) |
| `hr_position` | HR's list of position names |
| `channel`, `area` | The businesses (Hospital, B2B…) and sales areas |

## 4. How it works today

**The Admin makes an account** (`apps/api/src/account/admin-accounts.ts`): inserts a `person` row with name, email,
a one-time password, and role `staff` (or `hr` or `ceo` if the Admin picks a starting role); writes an
`account_event`.

**HR places the person in a seat** (`apps/api/src/org/service.ts`, `fillSeatIn`): inserts a `seat_holder` row. Then
`projectOrg` (`org/service.ts` around line 284) **copies the seat onto `person`**: role from `seat.module`, title,
business, area and boss. It never gives or takes CEO or Admin (PLAN 35).

**Sign-in** (`apps/api/src/app.ts`, `/api/auth/login`):
1. The typed login ID is first looked up as a **seat's login** (`personOfSeatLogin`): whoever holds that seat today
   signs in with it. Otherwise it is looked up as the person's **email**.
2. The password is checked against `person.password_hash` (wrong tries lock the login).
3. The department page signed in on must match `person.role` (`auth/workspaces.ts`), else "This login has no access
   to … Sign in on the … page."
4. Two-step code if on; then a `session` row.

**Every check of who may do what** reads `me.role`, which comes from `person.role`: **367 places** in the server
(239 `allow(...)` calls), plus about 115 SQL queries reading `p.role`. The web's menus read the same role.

## 5. The problems

1. **One row, three owners.** `person` is the user (HR), the login (Admin) and the job (the org chart) at once. There
   is no boundary between what the Admin owns and what HR owns; both write the same row.
2. **One role per person.** `person.role` is a single value. A person who has two jobs (HR who is also the Admin, a
   team lead who also does HR work) needs **two accounts**, which goes against "one account per person".
3. **The seat silently overwrites the role.** Whatever the Admin sets, the next org chart change copies the seat's
   role over it, with no record of who gave which role or when.
4. **The login ID belongs to the seat, not the person.** `seat.login` (e.g. `hos1`) signs in "whoever holds the seat
   today". If a person moves seat, their login ID changes; when the seat changes hands, the next holder takes over
   that login ID; a person with no seat can only sign in by email.
5. **The role list is kept in several places.** It is a `check` constraint redefined in four migrations on
   `person.role`, and again on `seat.module`, and a list in the code (`apps/api/src/people/roles.ts`). They can drift.
6. **"Active" means two things.** `person.active` is both "works here" (HR) and "can sign in" (Admin). Blocking a
   login without marking the person as left, or the other way round, isn't possible.
7. **History is thin.** Role changes are not recorded as grants; only the current value exists on `person`.

## 6. Numbers to keep in mind for any fix

| What | Count |
|---|---|
| Tables in the database | 201 |
| Foreign keys pointing at `person (id)` | 255 |
| SQL statements naming the `person` table | about 1,040 |
| Server checks reading `me.role` | 367 (239 of them `allow(...)`) |
| SQL reading a person's role (`p.role`) | about 115 |

Any fix must keep everyone's login ID and password working, and must not change who may do what by accident.

## 7. Files to read

| File | Why |
|---|---|
| `apps/api/src/db/schema.ts` | `person` and `session` in Drizzle |
| `apps/api/migrations/0001_people.sql` | `person` as first made |
| `apps/api/migrations/0026_org.sql`, `0027_seat_logins.sql` | `org_unit`, `seat`, `seat_holder`, `seat.login` |
| `apps/api/migrations/0037_hr_people_and_joining.sql` | `employee` |
| `apps/api/migrations/0143_profile_and_two_step.sql` | `person_two_step`, `account_event`, `sign_in_ticket`, photos |
| `apps/api/src/app.ts` (`/api/auth/login`) | Sign-in |
| `apps/api/src/auth/sessions.ts`, `auth/workspaces.ts` | Sessions, viewing and acting, departments per role |
| `apps/api/src/account/admin-accounts.ts` | The Admin's Accounts page |
| `apps/api/src/org/service.ts` (`projectOrg`, `fillSeatIn`, `personOfSeatLogin`) | Seats copying onto `person`; seat login IDs |
| `apps/api/src/http.ts` (`allow`, `lookingOnly`, `privateShut`) | Role checks; viewing rules |
| `apps/api/src/people/roles.ts` | The role list in code |
| `docs/PLAN.md` sections 34, 35, 36 | The decisions so far |
| `docs/ACCOUNTS-DESIGN.md` | The proposed fix |
