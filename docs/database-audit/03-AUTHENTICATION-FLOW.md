# 03 · Authentication flow (read-only audit)

Source audited: production snapshot `origin/main` at commit `e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`,
exported to `C:\tmp\audit-main`. Every reference below is `path:line` inside that snapshot. Paths
are relative to `apps/api/src/` unless they start with `apps/`, `migrations/` or `scripts/`. Only
code was read. Nothing was run, no database was opened, and the docs were not taken as evidence.

Contents

1. [Building blocks: tables, cookies, constants](#1-building-blocks)
2. [Middleware order](#2-middleware-order)
3. [End-to-end lifecycle, with sequence diagrams](#3-end-to-end-lifecycle)
4. [How a login string becomes a person (company routing and identifier precedence)](#4-how-a-login-string-becomes-a-person)
5. [Passwords, lockouts, resets, desk password, local-open](#5-passwords-lockouts-resets)
6. [Two-step sign-in (TOTP) and recovery codes](#6-two-step-sign-in)
7. [Sessions: creation, expiry, revocation, rotation, cookies](#7-sessions)
8. [Workspaces (departments)](#8-workspaces)
9. [The known collision: `fin1@2mginc.com`](#9-the-known-collision-fin12mgincom)
10. [Findings AUTH-01 to AUTH-17](#10-findings)
11. [Read-only SQL for verification](#11-read-only-sql-for-verification)
12. [Open questions](#12-open-questions)

---

## 1. Building blocks

### 1.1 Tables (per-company database unless noted)

| Table / column | Created / changed in | Role in authentication |
|---|---|---|
| `person.email` | `migrations/0001_people.sql:26`, made nullable `0027_seat_logins.sql:8` | Login by email. Unique index `person_email_once on person (lower(email))` (`0001:44`), which covers inactive people too. |
| `person.password_hash` | `0001:35` | `scrypt$<salt>$<hash>` (`auth/password.ts:18`). |
| `person.must_change_password` | `0001:36` | A one-time password. Only `/api/me` and `/api/auth/password` work until it is changed (`http.ts:81-82`). |
| `person.failed_logins`, `person.locked_until` | `0001:37-38` | Password lockout in the database (`auth/guard.ts:61-69`). |
| `person.active` | `0001:39` | Off means no sign-in, and every existing session stops at once (`auth/sessions.ts:169`). |
| `person.password_pending` | `0142_own_passwords.sql:13-15` | No password yet. The sign-in is refused before the password is checked (`app.ts:496-502`). |
| `person.last_sign_in_at` | `0038` | Written by `letIn` (`app.ts:349-351`). |
| `person.pin_hash`, `pin_set_at`, `pin_failed`, `pin_locked_until` | `0141_person_pin.sql:4-8` | **Not used anywhere in `src/`** (see AUTH-15). |
| `seat.login` | `0027_seat_logins.sql:4` | Seat login ID, stored **without** a domain (`hos1`, `fin1`). Partial unique index `seat_login_once on seat (lower(login)) where active and login is not null` (`0027:6`). |
| `seat_holder` (`kind` = `holder` or `acting`, `starts_on`, `ends_on`) | `0026_org.sql:58`, `seat_holder_one` unique (seat) where open holder (`0026:79`) | Decides who "holds the seat today". |
| `session` | `0001:52-61`, `viewed_by` (`0029:28`), `desk` (`0110:5`), `workspace` (`0140:3`), `acting_since` and `acting_seen` (`0187:5,7`) | One row per signed-in browser account. It keeps only `token_hash` (sha256), which is unique. |
| `person_two_step` | `0143_profile_and_two_step.sql:26-41` | Sealed TOTP secret, recovery-code hashes, `last_step`, `failed`, `locked_until`. |
| `sign_in_ticket` | `0143:44-53` | The step between password and code: `token_hash` primary key, `person_id`, `password_hash`, `workspace`, `expires_at`. |
| `account_event` | `0143:56-65` | Account history the person sees on Profile > Security. |
| `activity_log` | `0187:9-40` | Append-only (a trigger refuses update and delete). Holds `sign_in`, `sign_in_failed`, `sign_out`, `look_*`, `act_*`, `change`. |
| `setting` key `desk_password` | `0166_desk_password.sql`, `auth/desk-password.ts:18` | `{hash}` of the desks' shared password, as scrypt. |
| `bishnoi_control.company` (`org_id`, `code`, `login_domain` unique, `database`, `paused_at`) | `migrations-control/0001_companies.sql:5-17` | The company registry. `login_domain` decides which login domain a company owns. |

### 1.2 Cookies

| Cookie | Set at | Flags | Contents and lifetime |
|---|---|---|---|
| `sid` (`SESSION_COOKIE`) | `app.ts:387-393`, `455`, `687-693`, `725-731`, `780`; `useSession` `app.ts:325-326` | HttpOnly, SameSite=Lax, Path=/, Secure when `WEB_URL` is https (`app.ts:126`) | Random 32-byte base64url token (`auth/sessions.ts:44`). Max-Age 30 days, or `Expires` = 11 pm Manila for day roles and desk screens. 2 h while looking as someone. 24 h while acting. |
| `sid_back` (`BACK_COOKIE`) | `app.ts:718-724`, `779` | HttpOnly, Lax, Path=/ | The viewer's own token while they look as someone. Max-Age 3 h (24 h while acting). |
| `sid_more` (`MORE_COOKIE`) | `keepMore` `app.ts:315-324` | HttpOnly, Lax, **Path=/api/auth** | The other accounts on this browser: `"<orgId>~<token>"` joined by commas, at most `MAX_ACCOUNTS - 1` = 4 (`auth/sessions.ts:21`). 30 days. |
| `dev_<personId>` (device mark) | `rememberDevice` `app.ts:289-296` | HttpOnly, Lax, Path=/api/auth | `nonce.HMAC_SHA256(key = password_hash, "<id>.<nonce>")` (`auth/guard.ts:23-30`). 365 days. A new password makes every old mark invalid. |
| `org` (`ORG_COOKIE`) | `companies/router.ts:174-180`; `useOrg` `app.ts:328-330` | HttpOnly, Lax, Path=/, Secure when https | The company's 6-digit Org ID. Set after a successful `/api/auth/login`, `/login/code` or `/desk` that returns 200. 365 days. |

### 1.3 Constants

| Constant | Value | Where |
|---|---|---|
| `SESSION_DAYS` | 30 (sliding) | `auth/sessions.ts:22` |
| Look-as session | 2 h | `auth/sessions.ts:51` |
| `ACT_MAX_HOURS`, `ACT_IDLE_MINUTES` | 24 h, 15 min | `audit/activity.ts:15,13` |
| `DAY_SESSION_ROLES` | management, finance, dispatch. Ends at 11 pm Manila (`endOfWorkingDay`) and is never extended | `auth/sessions.ts:30, 249-253` |
| Password lock | 5 tries, then 15 min | `auth/guard.ts:15-17` |
| Desk-screen lock | 5 tries, then 15 min (in memory, per company and desk) | `app.ts:412, 425-436` |
| Two-step lock | every 5 wrong codes: 15·2^k min, up to 1440 min | `auth/two-step.ts:21, 86-103` |
| Sign-in ticket | 5 min, used once | `auth/two-step.ts:19, 255-289` |
| Two-step setup window | 15 min | `auth/two-step.ts:20` |
| Recovery codes | 10 codes of 16 hex characters (64 bits each) | `auth/two-step.ts:22, 64-70` |
| Body limit on `/api/auth/*` | 16 KB | `app.ts:150` |

---

## 2. Middleware order

**With several companies (`COMPANIES=on`, `server.ts:36-78`):** `companyRouter` (`companies/router.ts:98-185`) answers first.

1. `/api/control/*` goes to the control panel app (`router.ts:115`).
2. `POST /webhooks/messenger` goes to every company that owns the page (`router.ts:123-133`).
3. The catch-all (`router.ts:135-183`) picks the company in this order:
   - `/webhooks/store/<org>`, then other `/webhooks/*`.
   - **`POST /api/auth/login` and `POST /api/auth/sign-up`: the body's `email`** (step 1 in §4.1).
   - `/api/public/*` and `/api/auth/welcome*`: `?org=`.
   - Otherwise the `org` cookie, else the home company.

   It then refuses a paused company (403 `company_paused`), runs the company's app inside `asCompany(ref)` (AsyncLocalStorage, `companies/context.ts:42`), and sets the `org` cookie on a 200 from a sign-in.

**Inside each company app (`app.ts createApp`):**

1. Timing and slow-request logger (`app.ts:130-146`)
2. `secureHeaders()` (`app.ts:148`)
3. `cors({ origin: WEB_URL, credentials: true })` on `/api/*` (`app.ts:149`)
4. Body limits: 16 KB on `/api/auth/*`, 50 MB on `/api/*`, and webhook limits (`app.ts:150-157`)
5. `keepAreaNames` (`app.ts:217-220`). After the handler, `shareOutAll` runs on a successful POST (`app.ts:221-226`).
6. **Per route:** `signedIn` = `signedInWith` (`http.ts:56-108`) plus the desk-screen limits and the `?unit=` choice (`app.ts:188-207`). In order, `signedInWith`:
   1. reads the `sid` cookie and runs `whoIs` (one SQL query, `auth/sessions.ts:115-246`). Missing or invalid gives 401 `signed_out`.
   2. refuses a write while looking as someone (403 `viewing`), unless the path is leaving or `/api/auth/act*`, or acting is on (`http.ts:66-76`).
   3. keeps acting alive (`http.ts:78-79`).
   4. allows only `/api/me` and `/api/auth/password` while `must_change_password` is set (`http.ts:81-82`).
   5. sets `me` and `token`, then marks attendance in the background (`http.ts:83-88`).
   6. runs the handler, which checks the role itself with `allow()` (`http.ts:128-132`).
   7. writes an `activity_log` `change` line for every non-GET (`http.ts:92-106`).
7. **Unauthenticated routes:** `/api/auth/login`, `/login/code`, `/logout`, `/leave-company`, `/desk` (GET and POST), `/sign-up`, `/welcome`, `/welcome/password`, `/api/company`, `/api/portal/departments/:key`, `/api/health`, and on a developer computer `/api/local/people`.

---

## 3. End-to-end lifecycle

### 3.1 What the web form sends

`apps/web/src/account/login.tsx`. The sign-in form is the same on every department tile. The field is
labelled "Login ID" but is named `email`.

- `POST /api/auth/login` with JSON `{ email, password, workspace?: <tile key>, add?: true }`
  (`login.tsx:226-228`). `add=1` in the URL means "Add another account" (`login.tsx:41`).
- The answer is either `{ me }` (signed in) or `{ twoStep: true, ticket }`. In the second case the password is
  cleared from the screen and the code form appears (`login.tsx:229-234`).
- `POST /api/auth/login/code` with `{ ticket, code, add? }` (`login.tsx:412`).
- Desk screen: `POST /api/auth/desk` with `{ desk, password }` (`account/desk-sign-in.tsx:60`).
- Every call uses `fetch(path, { credentials: "include", content-type: application/json })`
  (`apps/web/src/api.ts:49-59`). These are same-origin relative paths. Cookies are HttpOnly, so the
  web code never sees a token.
- Account switcher: `GET /api/auth/accounts`, `POST /api/auth/switch {key}`,
  `POST /api/auth/accounts/remove {key}` (`apps/web/src/shell.tsx:1084-1108`).

### 3.2 Password sign-in, including company resolution

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (login.tsx)
    participant R as companyRouter (router.ts)
    participant C as bishnoi_control and every company DB
    participant A as Company app (app.ts)
    participant D as Company DB
    B->>R: POST /api/auth/login {email, password, workspace, add}
    R->>R: typedEmail() clones the body, then trim and lowercase (router.ts:39-47,145)
    alt login has a domain
        R->>C: byLoginEmail - select 1 from person where lower(email)=typed and active, the domain owner first (registry.ts:291-299)
        C-->>R: first company whose PERSON.EMAIL matches (seat logins are not looked at)
        R->>R: else byDomain(domain) - company.login_domain (registry.ts:287)
    else bare login such as hos1
        R->>R: org cookie company, else the home company (router.ts:163-166)
    end
    R->>R: paused gives 403 company_paused (router.ts:168)
    R->>A: forward inside asCompany(ref)
    A->>A: zod trims email, lengths 1-200 (app.ts:465-476)
    A->>D: personOfSeatLogin - seat join seat_holder (holder, in force) join person (active) (org/service.ts:137-151)
    alt seat found
        A->>D: select * from person where id = seatHolder
    else no seat
        A->>D: select * from person where lower(email) = lower(typed) limit 1 (app.ts:482-490)
    end
    alt missing or inactive
        A->>D: activity_log sign_in_failed (doer null)
        A-->>B: 401 wrong_login
    else password_pending
        A-->>B: 403 password_pending (before any password check)
    end
    A->>D: passwordGuard counts the try first (guard.ts:46-80)
    alt wrong password
        A->>D: activity_log sign_in_failed (doer = found.id)
        A-->>B: 401 wrong_login (or 429 locked)
    end
    A->>A: workspaceAllows(workspace, role), else 403 wrong_department (app.ts:510-522)
    alt two-step on
        A->>D: insert sign_in_ticket (5 min) (two-step.ts:255-268)
        A-->>R: 200 {twoStep, ticket}
    else
        A->>D: letIn - update person set last_sign_in_at where id, hash, active, not pending (app.ts:347-363)
        A->>D: openFor - end the earlier sessions on this browser or keep them (add), then insert session (app.ts:366-401)
        A-->>R: 200 {me} plus Set-Cookie sid, sid_more, dev_id, and sid_back deleted
    end
    R-->>B: and Set-Cookie org=<orgId> when it changed (router.ts:174-180)
```

### 3.3 Sign-in with the two-step code

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as companyRouter
    participant A as Company app
    participant D as Company DB
    Note over B,R: step 1 returned {twoStep, ticket} and the router has already set the org cookie
    B->>R: POST /api/auth/login/code {ticket, code, add}
    R->>A: routed by the org cookie (login/code is not in BY_EMAIL)
    A->>D: readTicket - ticket join person where hash matches, not expired, active, not pending, same password_hash (two-step.ts:273-283)
    A->>D: useCode - countTry first, update person_two_step failed+1 and maybe locked_until (two-step.ts:86-103)
    alt six digits
        A->>A: stepOfCode with a window of plus or minus 1 step (totp.ts:57-65)
        A->>D: update person_two_step set last_step where last_step is below the step (replay guard)
    else 16 hex recovery code
        A->>D: update person_two_step set recovery = array_remove(...) where the hash is in recovery
        A->>D: account_event recovery_used plus a notification
    end
    A->>D: spendTicket - delete from sign_in_ticket returning (two-step.ts:286-289)
    A->>D: re-read person, refuse if password_hash changed or the role no longer fits the workspace (app.ts:546-550)
    A->>D: letIn and openFor, as for a password sign-in
    A-->>B: 200 {me} plus cookies
```

A wrong code leaves the ticket in place, so the same ticket can be tried again until the lock or
its 5 minutes run out. Five wrong codes notify the person (`two-step.ts:154-164`).

### 3.4 Session check on every request

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as companyRouter
    participant M as signedInWith (http.ts)
    participant D as Company DB
    B->>R: any /api request with the sid and org cookies
    R->>M: the org cookie company (home when it is missing)
    M->>D: whoIs - session join person, left join channel, area, boss, viewer (sessions.ts:118-178)
    Note right of D: where token_hash = sha256(token) and expires_at > now() and person.active and (desk not null or coalesce(viewer.password_pending, person.password_pending) = false) and coalesce(viewer.active, true) and (desk null or person.role = desk)
    alt no row
        M-->>B: 401 signed_out
    end
    M->>D: when 1 day of sliding has passed, update session set expires_at = now()+30d (not for look-as or day roles), or last_seen_at at most once a minute
    M->>M: look-as and not acting and a write gives 403 viewing
    M->>M: must_change_password and another path gives 403 password_change
    M->>M: desk screen and a private path gives 403 desk_screen (app.ts:197-199)
    M->>M: the handler checks the role with allow()
    M->>D: activity_log change for each non-GET
```

### 3.5 Look-as (CEO, Admin, team leads, heads; read only) and acting (Admin only, with the Admin's own password again)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app
    participant D as Company DB
    B->>A: POST /api/auth/view/:id
    A->>A: allow ceo, admin, team_lead, manager. A team lead or head may look only inside their team (app.ts:700-716)
    A->>D: startSession(target, viewedBy = me) with 2 h expiry
    A-->>B: Set-Cookie sid_back = own token (3 h) and sid = look token (2 h)
    A->>D: activity_log look_start
    Note over B,A: every write is now refused with 403 viewing (http.ts:69-76)
    B->>A: POST /api/auth/act {password, code?} (Admin only, app.ts:749-783)
    A->>D: passwordGuard on the VIEWER (Admin) row, then useCode when the Admin has two-step on
    A->>D: update session set acting_since = now(), acting_seen = now(), expires_at = now()+24h
    A-->>B: sid and sid_back Max-Age 24 h
    loop each press, or a write
        B->>A: POST /api/auth/act/alive, or any write
        A->>D: update session set acting_seen = now()
    end
    Note over A: actingOf() ends acting after 15 min idle or 24 h, and acting needs viewer.role = admin live (sessions.ts:101-112)
    B->>A: POST /api/auth/view/back
    A->>D: activity_log look_end or act_end, then endSession(look token)
    A->>D: sessionOf(sid_back) must belong to the viewer
    A-->>B: sid = the back token, sid_back deleted
```

### 3.6 Sign-out and leaving the company

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app
    participant D as Company DB
    participant O as Other company DBs
    B->>A: POST /api/auth/logout (no signedIn guard)
    A->>D: whoIs(sid), then activity_log sign_out
    A->>D: delete from session where token_hash = sha256(sid)
    loop each entry in sid_more
        A->>D: endSession when it belongs to this company
        A->>O: otherCompanies().end(org, token) for another company
    end
    A-->>B: delete the sid and sid_more cookies
    Note over A,D: sid_back is NOT ended or cleared (AUTH-07)
    B->>A: POST /api/auth/leave-company
    A->>D: the same, without the activity line, and the org cookie is deleted too
```

### 3.7 Account switcher (several sessions in one browser)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Company app (signedIn)
    participant D as This company DB
    participant O as Other company DB
    B->>A: POST /api/auth/login {..., add: true}
    Note over A: refused while sid_back exists. A workspace the role cannot open quietly becomes the role's own (app.ts:478,515)
    A->>A: openFor - currentKept() plus moreOf(). Keep each one that is still valid, not a look session, a different person, with room (max 5)
    A-->>B: new sid, sid_more = earlier accounts as orgId~token
    B->>A: GET /api/auth/accounts
    A->>D: whoIs for each kept token of this company
    A->>O: whoIs for each kept token of another company
    B->>A: POST /api/auth/switch {key: "orgId:personId"}
    A-->>B: sid = the chosen token, sid_more = the rest plus the current one, org = the chosen org
    B->>A: POST /api/auth/accounts/remove {key}
    A->>D: endSession (or O.end), then use the next kept account or sign out
```

---

## 4. How a login string becomes a person

### 4.1 Company routing precedence (only with `COMPANIES=on`)

For `POST /api/auth/login` (`companies/router.ts:144-154`):

1. `typed = body.email.trim().toLowerCase()`. The body is read from a clone, and only when
   `content-length` is 16 KB or less (`router.ts:39-47`).
2. **With an `@`:**
   1. `list.byLoginEmail(typed)` (`registry.ts:291-299`) goes through every running company. The company whose
      `login_domain` equals the typed domain is asked first, the rest in map order. In each it runs
      ```sql
      select 1 as one from person where lower(email) = $typed and active limit 1
      ```
      The first company with a match wins, **including a paused one**. **`seat.login` is never checked here.**
   2. Otherwise `list.byDomain(domain)`: the company whose `login_domain` equals the domain.
   3. Otherwise a broken company's domain gives 503 `company_unreachable`.
3. **No `@`** (for example `hos1`), or nothing found: the **`org` cookie's** company, else the home
   company (`router.ts:163-166`). Host name and subdomain play no part.
4. A paused company gives 403 `company_paused`, which reveals that the email belongs to that company.
5. On a 200 from a sign-in, `org=<orgId>` is set (`router.ts:174-180`). `/api/auth/login/code` and
   `/api/auth/desk` are routed by that cookie alone.

The `org` cookie only chooses which database is asked. A token is valid only in its own database
(`router.ts:16-17`).

`POST /api/auth/sign-up` is routed by the email's domain alone: `byLoginEmail` is skipped for sign-up (`router.ts:150`).

With one company (`COMPANIES` off) there is no routing. `loginDomain()` comes from
`process.env.LOGIN_DOMAIN ?? "2mginc.com"`, lowercased (`companies/context.ts:45-46`).

### 4.2 Inside the company app: identifier precedence (`app.ts:480-490`)

```ts
const seatHolder = await personOfSeatLogin(db, input.email);
const [found] = await db.select().from(person).where(
  seatHolder ? eq(person.id, seatHolder)
             : eq(sql`lower(${person.email})`, input.email.toLowerCase()),
).limit(1);
```

**1. Seat login first** (`org/service.ts:129-151`):

```ts
export function seatLoginOf(typed) {           // org/service.ts:129
  const id = typed.trim().toLowerCase();
  if (!id.includes("@")) return id || null;     // "hos1"  -> "hos1"
  const domain = loginDomain();                 // THIS company's login_domain
  return id.endsWith(`@${domain}`) ? id.slice(0, -(domain.length + 1)) : null;
}
```

```sql
-- personOfSeatLogin, org/service.ts:146-148  ($login = seatLoginOf(typed), $today = Manila date)
select p.id::int as id
from seat s
join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
     and (h.starts_on <= $today::date and (h.ends_on is null or h.ends_on >= $today::date))
join person p on p.id = h.person_id and p.active
where s.active and lower(s.login) = $login
order by h.starts_on, h.id
limit 1
```

**2. Email second**, and only when step 1 returned nothing:

```sql
select * from person where lower(email) = lower($typed) limit 1   -- app.ts:482-490
```

There is **no** `active` filter here. An inactive match is refused afterwards (`app.ts:491`).

**3. Only one candidate is ever checked.** After a person is chosen, the code never tries the other
identifier, even if the password is wrong.

### 4.3 Each kind of login

| Typed | Router (several companies) | App resolution |
|---|---|---|
| `hos1` (bare seat ID) | `org` cookie, else home | Seat `hos1` in that company. Otherwise an email lookup for `"hos1"`, which never matches because emails must contain `@`. |
| `hos1@2mginc.com` (seat ID on the company's domain) | `byLoginEmail` (person emails only), else `byDomain` gives 2MG | The seat in force, else a person whose email is exactly that. |
| `name@2mginc.com` (personal email on the home domain) | the same | No seat matches, so the email lookup runs. |
| `name@getmeds.ph` held by a 2MG person (cross-domain employee email) | `byLoginEmail` asks GetMeds first (domain owner). With no active person there, 2MG is asked, and 2MG is chosen. | Inside 2MG, `seatLoginOf` returns null because the domain is not 2MG's, so the email lookup runs. |
| `name@gmail.com` | `byLoginEmail`, else `byDomain` gives nothing, so the cookie company or home | email |
| A seat ID with another company's domain, e.g. `fin1@getmeds.ph` | `byDomain` gives GetMeds | GetMeds seat `fin1` |

**Normalisation:** zod `.trim()` (`app.ts:468`), then `toLowerCase()` on both sides. Lookups use `lower(email)`
and `lower(s.login)`. There is no Unicode normalisation of the login (the password gets NFKC,
`password.ts:9`). Inner whitespace and look-alike characters are compared as typed.

---

## 5. Passwords, lockouts, resets

### 5.1 Hashing (`auth/password.ts`)

- `scrypt(password.normalize("NFKC"), salt16, keylen 64)` uses Node's default cost: **N=16384, r=8, p=1,
  maxmem 32 MB**. The stored form is `scrypt$<salt b64url>$<key b64url>` (`password.ts:7-19`). The cost
  parameters are not stored, so they cannot be raised one hash at a time later (AUTH-16).
- The check uses `timingSafeEqual` after a length check (`password.ts:21-27`).
- Rules: 8 to 200 characters, nothing else. Old common passwords are allowed again on purpose (`password.ts:30-35`).
- Generated one-time passwords are 12 characters from a 43-character alphabet without look-alikes (`org/service.ts:154-161`, about 65 bits).

### 5.2 Failed-login counting and lockout (`auth/guard.ts:46-80`)

- **Known device** (a valid `dev_<id>` mark signed with the current `password_hash`): the tries are kept in an
  **in-process `Map`**. 5 tries lock it for 15 min. A right password deletes the entry. Nothing is written to the database.
- **Any other browser:** the try is counted in the database **before** the password is checked:
  ```sql
  update person set
    failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
    locked_until  = case when failed_logins + 1 >= 5 then now() + make_interval(mins => 15) end
  where id = $id and (locked_until is null or locked_until <= now())
  returning id
  ```
  No row back means locked, and the answer is 429 `locked` with the minutes left.
- A right password runs `update person set failed_logins = 0, locked_until = null` (`guard.ts:77`).
- The same guard checks the current password for `/api/auth/password`, `/api/auth/act` and the
  two-step routes (`account/routes.ts:33-39`).
- There is no IP or global throttle. An unknown login is never counted (`app.ts:491-494`).
- The lock does not grow: it resets to 0 when it locks (AUTH-11).

### 5.3 Resets

| Path | Who | Effect |
|---|---|---|
| `POST /api/org/people/:id/password` and `resetPassword` (`org/service.ts:1217-1243`) | `ACCOUNT_ROLES = ["admin"]` (`org/service.ts:65`) | A generated password. `password_hash`, `must_change_password=true`, `password_pending=false`, `failed_logins=0`, `locked_until=null`, `where id and active`. `delete from session where person_id = $id or viewed_by = $id`. Two-step stays on. Returns `login: seat.login@domain ?? person.email`. |
| `setLogin` (`hr/people.ts:565-614`), also `POST /api/admin/accounts/:id/email` | admin | A new email, checked by `checkLoginEmail`, and/or a password typed by the Admin. Same reset, and sessions end. |
| `POST /api/auth/password` (`app.ts:814-842`) | self | Current password through the guard. New password differs from the old. Optimistic `where password_hash = old`. `endOtherSessions`. New device mark. Clears `must_change_password`. |
| Welcome link `setFirstPassword` (`account/sign-up.ts:334+`) | the new person | Only while `password_pending`, and only when `lower(p.email) = sign_up.email` (`sign-up.ts:305-316`). |
| `scripts/give-passwords.ts` | operator | Out-of-band one-time passwords. |
| `makeAccount` (`account/admin-accounts.ts:57-84`) | admin | A new empty account with `must_change_password=true`. Email checked by `checkLoginEmail`. |

There is no self-service "forgot password". The screen says "ask your administrator" (`login.tsx:377`).

### 5.4 Desk shared password (`auth/desk-password.ts`, `app.ts:412-459`)

- The hash is kept in `setting.desk_password.value->>'hash'`. Only the Admin sets it, and saving it deletes every desk session (`desk-password.ts:32-44`).
- `POST /api/auth/desk {desk, password}` with an in-memory counter keyed `orgId:desk:<desk>`. 5 wrong tries close
  **that desk's screen for everyone** for 15 min. A right password opens a session **as a real person**,
  chosen like this:
  ```sql
  select p.id from person p
  left join seat_holder h on h.person_id = p.id and h.kind='holder' and <in force today>
  left join seat s on s.id = h.seat_id and s.active and s.module = $desk
  where p.active and p.role = $desk
  order by (s.id is not null) desc, s.lead desc nulls last, s.sort nulls last, s.id nulls last, p.id limit 1
  ```
  The session has `desk=$desk` and lasts until 11 pm Manila. `whoIs` shows it as "<Desk> desk"
  (`sessions.ts:194-216`), `DESK_SCREEN_REFUSES` blocks private paths (`app.ts:121-122`), and `deskStandIn` signs work in the name of the person it was handed to.

### 5.5 Local-open (developer computers only)

`auth/local-open.ts`. It is turned on only when there is no `DATABASE_URL`, `NODE_ENV` is not production, `LOCAL_OPEN` is not off, and
`WEB_URL` is http://localhost (`local-open.ts:16-20`). Each call also checks the `Host` header (`:13,22-24`). It
**only lists** people with their email and seat login, so the sign-in form can be filled in. It opens no session.
The earlier no-password opening was removed on 1 Dec.

### 5.6 PIN

`migrations/0141_person_pin.sql` adds four PIN columns. No code in `apps/api/src` reads or writes them. **There is no PIN
sign-in** (AUTH-15).

### 5.7 Activation and deactivation

`person.active = false` blocks a new sign-in (`app.ts:491`, `letIn` `app.ts:356`, `readTicket`) and
**ends every existing session at once**, because `whoIs` requires `person.active` (`sessions.ts:169`) and
`coalesce(viewer.active, true)`. Session rows stay until they expire or are deleted.
`password_pending = true` gives the same effect for non-desk sessions (`sessions.ts:172`).

---

## 6. Two-step sign-in

- **TOTP:** RFC 6238 with SHA-1, 6 digits, 30 s steps and a window of plus or minus 1 step (`auth/totp.ts:6-7,57-65`). The key is 160 bits (`totp.ts:44`).
- **Secret storage:** `seal("<personId>:<key>")` with AES-256-GCM under `SECRETS_KEY` (`two-step.ts:27`, comment `0143:28`).
  `openFor` refuses a secret sealed for another person (`two-step.ts:30-44`). `canSeal` refuses setup when `SECRETS_KEY` is
  missing in production or when `DATABASE_URL` is set (`two-step.ts:47-54`).
- **Replay:** `update person_two_step set last_step = $step where last_step is null or last_step < $step` (`two-step.ts:121-124`).
- **Recovery codes:** 10 codes of 8 random bytes, shown as hex, stored as `sha256("<personId>:<CODE>")` in `recovery text[]`.
  A code is used once through `array_remove` (`two-step.ts:132-150`). Using one notifies the person. They are renewed with password and code (`account/routes.ts:136-145`).
- **Attempt limit:** `failed` and `locked_until` are kept apart from the password counter. 5 wrong codes lock for 15 min,
  the next 5 for 30, and so on up to 24 h. A right code resets it (`two-step.ts:86-106`). The counter is also used during setup confirmation.
- **Ticket:** `sign_in_ticket` holds a sha256 token, the `password_hash` at the time, the workspace, and expires in 5 min. Expired tickets are deleted each time a ticket is made.
  A ticket is valid only while the person is active, not pending, and has the same password hash (`two-step.ts:273-283`). It is deleted once used (`:286-289`).
- **Turning it off:** by the person (password and code), or by the Admin's reset with the Admin's own password and code
  (`account/routes.ts:126-161`). The Admin's reset also deletes all of the person's sessions and tickets (`two-step.ts:226-251`).
- A new password **does not** turn two-step off (`two-step.ts` header, `resetPassword` comment).

---

## 7. Sessions

- **Created** by `startSession` (`auth/sessions.ts:34-55`): a 32-byte random token, of which only `sha256(token)` is stored, plus
  `person_id`, `desk`, `workspace`, `viewed_by` and `expires_at`.
- **Expiry:** 30 days, sliding. `whoIs` moves `expires_at` to now()+30 d when less than 29 days are left (`sessions.ts:184-190`),
  so a session used daily **never reaches a hard end** (AUTH-09). Management, Finance and Dispatch end at 11 pm Manila
  (`app.ts:385`, `sessions.ts:249-253`). Look-as lasts 2 h. Acting sets `expires_at` to now()+24 h (`app.ts:774-776`).
- **Revocation:** sign-out deletes the row (`sessions.ts:67-69`). Changing the password or turning on two-step
  deletes the person's other sessions, including look sessions where they are the viewer (`sessions.ts:72-80`). The Admin's
  "sign out everywhere" (`admin-accounts.ts:87-96`), a password reset, and the Admin's two-step reset delete them too.
  Deactivation and `password_pending` stop them at once through `whoIs`.
- **Rotation:** every sign-in makes a new token, and a plain sign-in deletes this browser's earlier sessions
  (`app.ts:370-384`). Tokens are not rotated during use. Role and active state are read live on every request, so a
  role change takes effect at once. `session.workspace` is not checked again when the role changes.
- **Look-as guard:** writes are refused unless acting. `privateShut` hides private records from everyone looking except the Admin
  (`http.ts:120-125`).

---

## 8. Workspaces

`auth/workspaces.ts:28-55`: sales=[medrep], leads=[team_lead], heads=[manager], management, finance,
dispatch, inventory, online, hr, regulatory, office=[staff], ceo, admin=[admin],
books=[finance, ceo, admin]. `ownWorkspace(role)` is the first entry that lists the role.

At sign-in (`app.ts:510-522`), after the password is right:

- with `add`, a workspace the role may not open is quietly replaced by the role's own;
- otherwise it is refused with 403 `wrong_department`:
  **"This login has no access to {label}. Sign in on the {own label} page."** (field `email`).
- The session keeps `workspace ?? ownWorkspace(role).key` (`app.ts:386`).
- The two-step step checks it again against the current role (`app.ts:549`).

---

## 9. The known collision: `fin1@2mginc.com`

Facts given: `seat.login = 'fin1'` is held by person **5**, and person **116**'s `person.email` is
`fin1@2mginc.com`. The two are in the same company database, which needs checking with Q2 in §11.

### 9.1 Resolution order for the exact string `fin1@2mginc.com`

```mermaid
flowchart TD
    T["typed: fin1@2mginc.com (trim, lowercase)"] --> R{"COMPANIES=on?"}
    R -- no --> APP
    R -- yes --> BLE["byLoginEmail: an ACTIVE person with that email?<br/>2mginc.com's company first, then the others"]
    BLE -- "2MG has person 116 active" --> C2MG["company = 2MG"]
    BLE -- "116 inactive or not in 2MG, another company has it" --> COTHER["company = that other company"]
    BLE -- none --> BD["byDomain(2mginc.com) = 2MG"] --> C2MG
    C2MG --> APP["app: seatLoginOf gives 'fin1' (loginDomain = 2mginc.com)"]
    COTHER --> APPO["app: seatLoginOf gives null (domain is not that company's)"] --> EMO["email lookup in that company"]
    APP --> SEAT{"active seat 'fin1' with a holder in force today,<br/>kind='holder', and the person active?"}
    SEAT -- yes --> P5["person 5 chosen, the ONLY candidate"]
    SEAT -- no --> EM["select * from person where lower(email) = 'fin1@2mginc.com'"] --> P116["person 116 (refused if inactive)"]
    P5 --> PW{"password right for person 5?"}
    PW -- no --> FAIL["401 wrong_login. Counted on PERSON 5, logged as doer 5. No fallback to 116"]
    PW -- yes --> IN5["signed in as person 5"]
```

### 9.2 Verdict

- **The string signs in person 5.** The seat lookup runs first (`app.ts:481`, `org/service.ts:137-151`). If
  it finds an active seat holder, that person is the only candidate (`app.ts:486-487`). A wrong password ends
  with 401. **There is no fallback to the email match** (`app.ts:503-506`).
- **Person 116 is reached only when the seat lookup returns nothing:**
  1. seat `fin1` is inactive, renamed, or has no login;
  2. no `seat_holder` row with `kind='holder'` is in force today: the seat is vacant, the holder
     ended (`ends_on < today`), or the holder starts in the future (moves can be planned up to 92 days ahead, `org/service.ts:703`);
  3. the seat is covered only by `kind='acting'`, because an acting cover never matches a seat login;
  4. person 5 is inactive, because the join requires `p.active` and the lookup then falls through to the email;
  5. the request is answered by a company whose `login_domain` is not `2mginc.com`. This happens when 2MG has
     no active person with that email but another company does (`registry.ts:291-299`), or when
     a single-company server sets `LOGIN_DOMAIN` to another domain.

  Upper or lower case changes nothing, because both sides are lowercased. Leading and trailing spaces are trimmed.
- **Can person 116 ever sign in with that string?** Only in cases 1 to 5 above. While person 5 holds seat `fin1`,
  **never**. Person 116 would need another identifier: the login of a seat *they* hold, if any (Q3), or a
  different email. Typing person 5's password would sign in as person 5, not as 116.

### 9.3 Side effects and other paths

| Path | What happens with the collision |
|---|---|
| Wrong-password counting | Person 116's tries are counted on **person 5** (`guard.ts:61-69`, database counter, because 116's browser has no `dev_5` mark). Five tries lock person 5 for 15 min on any browser person 5 has not signed in on before. Person 5's own known browser is not affected. |
| Audit trail | `activity_log` writes `sign_in_failed`, doer **5**, "Wrong password (login "fin1@2mginc.com")" (`app.ts:404-405, 504`). It points at the wrong person. |
| Admin "Give a new password" to 116 | Person 116's sessions end and they get a one-time password. The dialog returns `login = seat.login@domain ?? person.email` (`org/service.ts:1238`). If 116 holds no seat, it shows `fin1@2mginc.com`, a login that **reaches person 5**. 116 then fails, which adds to person 5's counter. |
| HR and profile showing the "login ID" | `loginIdOf` = `email ?? seat login` (`hr/people.ts:102-103`), and profile `loginId` = `seat ? seat@domain : email` (`account/profile.ts:123`). Both can show `fin1@2mginc.com` as 116's login. The two use opposite precedence (email first in HR, seat first in profile). |
| Two-step for 116 | It cannot be reached at sign-in, because the ticket is made only after a right password for the chosen person. The authenticator label for 116 would read `fin1@2mginc.com` (`account/routes.ts:110`). If person 5 has two-step on, 116's tries never get that far. |
| Sign-up or welcome link | `acceptSignUp` refuses an email shaped like another seat's login (`sign-up.ts:244-251`), so a new collision cannot come from sign-up. An accepted sign-up whose welcome page shows the email (when there is no seat) would point at the seat holder. |
| Account switcher (add) | It resolves the same way, so person 116 cannot be added either. |
| Company routing | `byLoginEmail` routes by **116's email** (`registry.ts:291-299`), not by the seat. Within 2MG this agrees by luck. If 116 were in another company's database, the string would route there and **person 5 could not sign in** with the full string (only with bare `fin1`, and only on a browser whose `org` cookie is 2MG or unset). |
| Admin changing 116's email | `checkLoginEmail` now refuses `fin1@2mginc.com` because seat `fin1` is not 116's seat (`hr/people.ts:454-466`). The existing collision is not caught when the record is merely shown or kept. |

### 9.4 How the collision could be created (code paths without the cross-check)

1. **`scripts/align-companies.ts:276-307`** writes `person.email` from HR's sheet (the Zoho or company email).
   It checks only against other people's emails (`used` map, `:257-271`) and **never against seat logins**. A
   shared mailbox such as a finance address in HR's sheet would produce exactly this. The 27 Nov live alignment
   ran this script, so it is the most likely origin, but this is not confirmed (Q6).
2. **`fillSeatLogins`** (`org/service.ts:331-358`) gives the next free login using only other seats' logins
   (`taken`). It never checks `person.email`. A seat that gets `fin1` *after* someone's email already is
   `fin1@2mginc.com` creates the collision.
3. **`addPerson`** (`org/service.ts:724-759`) checks the email against other people only. The seat check exists only
   in the sign-up wrapper (`sign-up.ts:244-251`).
4. **`checkLoginEmail`**'s own-seat exception (`hr/people.ts:460`): a person may have an email equal to their **own**
   seat's login. When they move seat, or someone else takes the seat, it becomes a collision and nothing checks again.
5. **`seat_login_once`** is partial (`where active`, `0027:6`). An inactive seat's login can be reissued or
   reactivated without any check.
6. The control panel's company login change (`registry.ts:366-378`) checks person emails only.
7. No data check: `checks/integrity.ts` has nothing on logins or emails.

### 9.5 Code-level options (no data change)

- **A. Fail closed on ambiguity (smallest change).** In `/api/auth/login`, run both lookups. When both give
  different people, refuse with a clear message (or 409 `ambiguous_login`) **before counting a password try**. Write an
  `activity_log` line that names neither person, and raise an Admin alert. Nobody is signed in as the wrong person, and person 5's
  counter stays clean. The cost is that person 5 cannot use the full string until the data is fixed (bare `fin1` still works).
- **B. Try the password against both candidates.** Not recommended. It doubles the guessing surface, leaves the lock attribution unclear, and gives
  a timing oracle.
- **C. One identifier namespace.** A single `login_identifier(lower(id) unique, person_id | seat_id)` table, or a
  trigger on `person` (email) and `seat` (login) that refuses `lower(email) = lower(login)||'@'||<company domain>` for active
  rows. `fillSeatLogins` should skip a candidate that equals an existing email. One shared `loginTaken(tx, id)` should be used by
  `fillSeatLogins`, `addPerson`, `setLogin`, `makeAccount`, `registry.update`, `align-companies` and sign-up. (`docs/ACCOUNTS-DESIGN.md` on the
  `hr` branch proposes a design along these lines. It was not taken as evidence here.)
- **D. Make routing match resolution.** `byLoginEmail` should also look for `seat.login || '@' || login_domain` in each
  company, with the same precedence as the app, so the router and the app never disagree.
- **E. Show the real login.** `resetPassword`, `loginIdOf` and profile should show the identifier that actually
  resolves to the person. If their email is shadowed by a seat, say so instead of showing it.
- **F. Data check.** Add the §11 Q1 query to `checks/integrity.ts` as an error-level check.

---

## 10. Findings

| ID | Severity | Finding | Where |
|---|---|---|---|
| AUTH-01 | **High** | Seat logins and emails share one login namespace with no uniqueness across the two. The seat match silently hides an email match, there is no fallback and no ambiguity check. The `fin1@2mginc.com` case is one instance (§9). | `app.ts:481-490`, `org/service.ts:129-151` |
| AUTH-02 | **High** | Write paths that can create seat-login/email collisions without checking: `fillSeatLogins` (seats only), `addPerson` (people only), `align-companies.ts` (people only), the control-panel login change, `checkLoginEmail`'s own-seat exception that goes stale after a seat move, and the partial `seat_login_once` index. No integrity check exists. | `org/service.ts:331-358, 724-759`; `scripts/align-companies.ts:257-307`; `companies/registry.ts:366-378`; `hr/people.ts:454-466`; `migrations/0027_seat_logins.sql:6`; `checks/integrity.ts` |
| AUTH-03 | **Medium** | The company router decides by **person.email only** (`byLoginEmail`), while the app decides **seat first**. A seat login in company A that equals an active email in company B is routed to B, so A's seat holder cannot sign in with the full ID. `byLoginEmail` also picks a paused company and reveals it (403 `company_paused`). | `companies/registry.ts:291-299`; `companies/router.ts:144-154,168-169` |
| AUTH-04 | **Medium** | Failed tries are charged to the resolved account. A shadowed person, or anyone, can lock the seat holder for 15 min on every browser the holder has not used before, and `activity_log` records the holder as the doer. | `auth/guard.ts:56-70`; `app.ts:404-405,503-505` |
| AUTH-05 | **Medium** | The Admin's "Give a new password" and the HR and profile screens can show a login ID that resolves to someone else (person.email when there is no seat). HR uses email-first precedence and profile uses seat-first, so the two can disagree. | `org/service.ts:1238`; `hr/people.ts:102-103`; `account/profile.ts:123` |
| AUTH-06 | **Medium** | Adding an account of **another company** when it has two-step on: step 1's 200 sets `org` to the new company (`router.ts:174`). Step 2's `currentKept()` then labels the account in use as the new company's (`app.ts:339-344`). `sessionOf` returns null and `endKept` deletes nothing in the wrong database, so the earlier account is dropped from the browser while its session **stays valid for up to 30 days**, out of reach of this browser's sign-out. Found by reading the code, not tested. | `companies/router.ts:174-180`; `app.ts:339-344,370-384` |
| AUTH-07 | Low | Sign-out and leave-company never end or clear the `sid_back` session. A CEO's or Admin's own session stays valid on the server (up to 30 days) and in the browser cookie (3 h, or 24 h after acting). | `app.ts:555-584` |
| AUTH-08 | Low | Acting stretches the look session to 24 h (`expires_at`, cookie Max-Age), and stopping acting does not bring it back to 2 h, so a read-only look session can live 24 h. | `app.ts:774-780, 805-812` |
| AUTH-09 | Low | Sliding 30-day sessions have no hard end and are refreshed by any request. Tokens are not rotated during use, and `session.workspace` is not checked again when the role changes. | `auth/sessions.ts:184-190` |
| AUTH-10 | Low | Enumeration: an unknown login returns without running scrypt, which is a timing oracle. `password_pending` answers 403 with its own message before the password is checked. The router reveals paused companies. | `app.ts:491-502`; `companies/router.ts:168` |
| AUTH-11 | Low | Throttling: the password lock does not grow (5 tries / 15 min, about 480 a day for each account). There is no IP or global limit, and unknown logins are not limited at all. Device and desk counters live in process memory: lost on restart, not shared between instances, never cleaned up. One person's wrong tries lock a desk screen for everyone. | `auth/guard.ts:15-17,47-70`; `app.ts:412-436` |
| AUTH-12 | Low | A bare login (`hos1`) goes to the company in the `org` cookie, else home. Each company numbers its seat logins from 1, so the same bare ID exists in several companies. A shared browser can sign into the wrong company's seat and charge failed tries there. | `companies/router.ts:163-166`; `org/service.ts:331-358` |
| AUTH-13 | Low | `personOfSeatLogin` orders by `h.starts_on` **ascending**, so when holder rows overlap the *older* holder signs in. `creditedTo` documents the opposite ("on a handover day the one who starts", `starts_on desc`). Moves normally set `ends_on = start - 1`, but `hq-phase1` and `personLeaves` can overlap. | `org/service.ts:148` vs `:79-81`; `org/hq-phase1.ts:202`; `org/service.ts:1191` |
| AUTH-14 | Low | A look session does not check the viewer's current role again, so a demoted CEO or lead keeps looking for up to 2 h. Acting does check `viewer.role = 'admin'` live. | `auth/sessions.ts:107, 164-176` |
| AUTH-15 | Info | Unused schema: `person.pin_hash`, `pin_set_at`, `pin_failed`, `pin_locked_until`. There is no PIN sign-in. | `migrations/0141_person_pin.sql:4-8` |
| AUTH-16 | Info | scrypt with Node defaults (N=2^14, r=8, p=1), a 16-byte salt and a 64-byte key. The stored string has no cost parameters or version, and there is no pepper. The only password rule is length (8-200). | `auth/password.ts:5-35` |
| AUTH-17 | Info | The two-step secret is safe only if `SECRETS_KEY` is set. `canSeal` checks it at setup but not at sign-in, where an unreadable secret gives 409 `two_step_unreadable`. Recovery-code hashes are unsalted sha256 with the person ID, which is fine for 64-bit random codes. | `auth/two-step.ts:30-54, 25` |

---

## 11. Read-only SQL for verification

All of these are `SELECT` only. Run them as a read-only role, or inside `begin transaction read only; … rollback;`.
None of them returns emails or password hashes.

**Q0 – control registry** (database `bishnoi_control`):
```sql
select org_id, code, login_domain, database is null as is_home, paused_at is not null as paused
from company order by id;
```

**Q1 – every seat login equal to a person's email, in the same company.** Run in **each** company database,
with `:dom` set to that company's `login_domain` from Q0 (`\set dom '2mginc.com'` for the home company):
```sql
select s.id as seat_id, lower(s.login) as seat_login, s.active as seat_active,
       p.id as email_person_id, p.active as email_person_active,
       (select h.person_id from seat_holder h
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_today,
       (select hp.active from seat_holder h join person hp on hp.id = h.person_id
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_active
from seat s
join person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
where s.login is not null
order by s.active desc, s.id;
-- Rows where holder_today <> email_person_id and seat_active and holder_active are SHADOWED emails.
```

**Q1b – cross-company variant (AUTH-03).** In company B, find active people whose email is on company A's domain:
```sql
select lower(split_part(email, '@', 1)) as local_part, id, active
from person where lower(email) like '%@' || lower(:'dom_a');
```
Then in company A, check whether any of those local parts is an active seat login:
```sql
select lower(login) from seat where active and lower(login) = any(:'local_parts'::text[]);
```

**Q1c – other anomalies in the namespace** (each company database):
```sql
select id, login from seat where login like '%@%';                                  -- can never match a seat lookup
select lower(login) as login, count(*) from seat where login is not null group by 1 having count(*) > 1;  -- reuse across inactive seats
select count(*) as people_without_email_or_seat from person p
 where p.active and p.email is null
   and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active and s.login is not null
                   where h.person_id = p.id and h.kind = 'holder'
                     and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                     and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));
```

**Q2 – which database holds person 116's email** (each company database):
```sql
select current_database() as db,
       exists (select 1 from person where lower(email) = 'fin1@2mginc.com') as has_email,
       (select id from person where lower(email) = 'fin1@2mginc.com') as person_id,
       (select active from person where lower(email) = 'fin1@2mginc.com') as active;
```

**Q3 – seat `fin1` and the two people** (the 2MG database):
```sql
select s.id as seat_id, s.active as seat_active, s.module, h.id as holder_row, h.person_id, h.kind,
       h.starts_on, h.ends_on
from seat s left join seat_holder h on h.seat_id = s.id
where lower(s.login) = 'fin1' order by s.id, h.starts_on, h.id;

select id, role, active, password_pending, must_change_password, failed_logins, locked_until,
       last_sign_in_at, lower(email) = 'fin1@2mginc.com' as email_is_fin1
from person where id in (5, 116);

select h.person_id, h.seat_id, s.login as seat_login, s.active as seat_active, h.kind, h.starts_on, h.ends_on
from seat_holder h join seat s on s.id = h.seat_id
where h.person_id in (5, 116) order by h.person_id, h.starts_on;

select person_id, on_at is not null as two_step_on, failed, locked_until
from person_two_step where person_id in (5, 116);
```

**Q4 – evidence of the effect** (the 2MG database):
```sql
select at, kind, doer_id, through_id, ip is not null as has_ip
from activity_log
where kind in ('sign_in', 'sign_in_failed') and doer_id in (5, 116)
order by at desc limit 100;

select count(*) as failed_tries_typed_as_fin1
from activity_log where kind = 'sign_in_failed' and what like '%(login "fin1@2mginc.com")%';
```

**Q5 – how the email was set** (the 2MG database). Only `what` and the time are shown. The `changes` JSON is left out because it holds emails.
```sql
select at, by_person, kind, what from hr_event where person_id in (5, 116) and kind in ('login', 'joined') order by at;
select created_at, by_person, kind, detail from account_event where person_id in (5, 116) order by id;
```

**Q6 – session hygiene (AUTH-07, AUTH-08, AUTH-09)** (each company database):
```sql
select count(*) filter (where viewed_by is not null and acting_since is null
                         and expires_at > created_at + interval '2 hours 5 minutes') as long_look_sessions,
       count(*) filter (where viewed_by is null and created_at < now() - interval '60 days') as sessions_older_than_60d,
       count(*) filter (where desk is not null) as desk_sessions
from session where expires_at > now();
```

---

## 12. Open questions

1. Are persons 5 and 116 in the **same** company database (Q2)? If 116 is in another company's database, AUTH-03 applies
   and person 5 cannot sign in with the full ID today.
2. Does person 116 hold a seat with its own login (Q3)? If not, they have **no** working login at all.
3. Has person 5 been locked out by tries meant for 116 (Q3 `locked_until`, Q4)?
4. Is `COMPANIES=on` live, and is `LOGIN_DOMAIN` set on the live server? That decides which branch of §4.1 applies.
5. Is the API run as more than one process or instance? If so, the in-memory device and desk lock counters (AUTH-11) are not shared.
6. Was the email written by `scripts/align-companies.ts` on 27 Nov (Q5 shows no `hr_event` `login` line if a script wrote it
   directly), by `fillSeatLogins` handing out `fin1` after the email existed, or by an older path?
7. Is `SECRETS_KEY` set on every live company server (two-step readability, AUTH-17)?
