# 04 · Authentication flow (target, per company once `auth_source = 'central'`)

Today's flow is in audit document 03. This document describes the target flow, and what stays the same while a company
is still `legacy` or `shadow`.

## 1. Resolver: from typed string to account

```
input  := lower(btrim(typed))
if input contains '@':
    1. live verified EMAIL alias = input                           → account
    2. else, if domain(input) is some company C's login_domain:
         live USERNAME alias (C, localpart)                        → account
         live SEAT alias (C, localpart) → holder today in C's DB   → person → identity_link → account
else (bare string "hos1"):
    company C := remembered company (org cookie / last active membership) else home
    live USERNAME alias (C, input) → account
    live SEAT alias (C, input) → holder today in C → person → identity_link → account
result: exactly one account, or none
```

- *(Corrected 2 Dec.)* The resolver follows the legacy backend exactly (`org/service.ts:129-151`, `app.ts:481-490`):
  - the typed string is trimmed and lower-cased;
  - a **seat ID** is the whole string without `@`, or the part before `@<this company's login domain>`;
  - the seat must be active and its holder in force today and active;
  - only when no seat matches is the **email** alias looked up.

  A shadowed email may coexist with the seat alias (`iam.login_alias_shadowed`). `execution/05-IDENTITY-MAPPING-DRY-RUN.sql` proves parity for every known login string.
- Seat resolution uses one SQL definition of "the holder today": the predicate of `org/service.ts personOfSeatLogin`
  (`:129-151`), moved into a shared function. If two holders overlap (audit HR-05), the resolver refuses with "ask HR"
  instead of picking the older one.
- Unknown strings take the same time as known ones: a dummy scrypt is computed (audit AUTH-10).

## 2. Password sign-in

```mermaid
sequenceDiagram
  autonumber
  participant W as Browser (login.tsx)
  participant R as API router (companies/router.ts)
  participant C as bishnoi_control (iam)
  participant D as Company DB (authz, public)
  W->>R: POST /api/auth/login {login, password, workspace?}
  R->>C: resolve alias (§1). Seat alias needs holder from D
  R->>D: seat holder today (only for seat aliases)
  R->>C: account status, locked_until
  alt unknown / blocked / closed / locked
    R->>C: account_event sign_in.failed (account_id or null)
    R-->>W: 401 "Wrong login or password" (same text and timing)
  end
  R->>R: scrypt verify (password_scheme)
  alt wrong password
    R->>C: failed_logins+1, lock after 5 → 15 min; event
    R-->>W: 401
  end
  R->>C: memberships of account (status active, company not paused)
  alt mfa active (account) or company_auth_state.require_mfa
    R->>C: insert iam.sign_in_ticket (credential_version, chosen company, workspace)
    R-->>W: 200 {needCode: true} + ticket cookie
  else no MFA
    R->>C: insert iam.session (token_hash, credential_version, absolute 30 d, sliding)
    R->>C: set active company (§4) ; event sign_in.ok
    R->>D: open company context (05 §2)
    R-->>W: 200 {me} + Set-Cookie sid=<token>; HttpOnly; Secure; SameSite=Lax
  end
```

## 3. Second step (TOTP or recovery code)

```mermaid
sequenceDiagram
  autonumber
  participant W as Browser (two-step.tsx)
  participant R as API router
  participant C as bishnoi_control
  W->>R: POST /api/auth/login/code {code} + ticket cookie
  R->>C: ticket live, not spent, credential_version = account's
  R->>C: mfa (status active) → unseal secret_sealed with SECRETS_KEY,<br/>binding 'legacy:org:person' or 'account:uuid'
  alt TOTP step valid and > last_step
    R->>C: last_step = step ; ticket spent
  else recovery code (hash with binding prefix) unused
    R->>C: used_at = now ; event mfa.recovery_used
  else wrong
    R->>C: failed+1 (lock after 5) ; event sign_in.mfa_failed
    R-->>W: 401
  end
  R->>C: insert iam.session (auth_method password+totp|recovery, mfa_verified_at)
  R-->>W: 200 {me} + sid cookie
```

## 4. Choosing the company at sign-in

| Situation | Active company |
|---|---|
| The account has exactly one live membership | That one |
| The string was a short alias of company C, or an email on C's domain with a membership in C | C |
| The browser remembers C (`org` cookie) and the account is a member of C | C |
| Otherwise | The most recently used live membership (`account_event company.switched`), else the oldest membership |
| No live membership | Signed in with no company: a page saying "no company access; ask your HR" (the web shows only this) |

The legacy step "search every company database for the email" (`registry.byLoginEmail`, audit MC-06) is no longer
needed. The central alias table answers it in one indexed lookup.

## 5. Every request

```mermaid
sequenceDiagram
  autonumber
  participant W as Browser
  participant R as router
  participant C as bishnoi_control
  participant D as active company DB
  W->>R: any /api/* with sid cookie
  R->>C: session by token_hash: not revoked, now < expires_at ≤ absolute,<br/>credential_version = account's, account active,<br/>active membership live, company not paused
  Note over R,C: cached per process for ≤ 30 s, keyed by token hash;<br/>revocation bumps a version checked on cache hit
  R->>C: slide expires_at (at most once per 5 min)
  R->>D: forward with context (account, membership, company)
  D->>D: whoIs: public.session by central_session_id,<br/>active_role ∈ authz.person_role_now(person) else 401
  D-->>W: response
```

Viewing-as and acting stay **company-local**. They live on `public.session` (`viewed_by`, `acting_since`, the `sid_back`
cookie), exactly as today (`app.ts:668-812`). A view-as session is a local `public.session` row of the target person,
bound to the viewer's central session. Viewing never crosses companies.

## 6. Password change, reset and sign-out

| Action | Central | Local |
|---|---|---|
| Change own password | New hash, `credential_version + 1`, `password_changed_at`. Other sessions revoked (`password_changed`). Event. | During transition only, **reverse sync** writes the same hash to `person.password_hash` in every company where the account has a live membership. This keeps rollback possible (07). |
| Admin "give a new password" | Requires `account.reset_password` **in a company where the target is a member**. The target's account gets a one-time password and `must_change_password`. Refused if the target holds `admin` or `ceo` anywhere, unless the actor is a platform operator (audit SEC-04, AUTHZ-01). | Same reverse sync |
| Sign out | This session revoked; its local contexts deleted (today's behaviour) | `public.session` rows with this `central_session_id` deleted |
| Sign out everywhere | All sessions of the account revoked | All local contexts in all companies deleted by `central_session_id` |

## 7. Desk shared screens and the dev opening

- **Desk screens** (`/api/auth/desk`, a shared desk password, audit SEC-01/02) are a company-local feature with no
  personal account. They **stay legacy** in this phase, unchanged. Moving them to per-person accounts is a separate
  decision (audit 12 B5).
- **`auth/local-open.ts`** (developer computers) keeps working against the legacy path. In central mode it creates a
  central session for the local Admin's account. It stays dev-only, as today.

## 8. Behaviour per `auth_source`

| | `legacy` (default) | `shadow` | `central` |
|---|---|---|---|
| Who decides sign-in | Legacy code (unchanged) | Legacy code | Central |
| Central resolver | not called | **Called in parallel**; the result is compared and mismatches are logged (`account_event sign_in.shadow_mismatch`, no secrets) | Authoritative |
| Central session | none | none | yes |
| Password writes | `person` only | `person` + central (forward sync) | central + `person` (reverse sync) |
| Exit criterion | — | 14 days, including a month-end, with zero unexplained mismatches (06 step 4) | Rollback = flip to `legacy` (07) |
