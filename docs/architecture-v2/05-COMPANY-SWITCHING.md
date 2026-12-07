# 05 · Company switching

## 1. What changes for a person

Today a person who works for two companies has **two** `person` rows and two separate logins. They sign in to each one
separately. The browser's account switcher (`sid_more`, up to 5 accounts, `app.ts:602-666`) holds both.

In the target design, they sign in **once**. A company picker lists the account's live memberships. Picking one takes
effect at once, with no password asked again. Each company still sees only its own `person`, data and roles.

The account switcher stays, for different **people** on one computer. The company picker is for one person's
**companies**. Neither UI is changed in this phase; 06 §5 lists the web files for later.

## 2. Switch sequence

```mermaid
sequenceDiagram
  autonumber
  participant W as Browser (shell.tsx picker)
  participant R as router
  participant C as bishnoi_control
  participant B as Target company DB
  W->>R: POST /api/auth/company {orgId}
  R->>C: session live (04 §5)
  R->>C: membership (account, company(orgId)) status = active ; company not paused
  alt not a member / suspended / ended / paused
    R-->>W: 403 "You don't have access to that company" (no hint whether it exists)
  end
  alt company_auth_state.require_mfa and session.mfa_verified_at is null
    R-->>W: 401 {stepUp: "mfa"}   (step-up, not a new sign-in)
  end
  R->>C: update iam.session set active_company_id, active_membership_id (composite FK proves ownership)
  R->>C: account_event company.switched
  R->>B: find public.session where central_session_id = S<br/>else insert (person_id = membership.company_person_id,<br/>active_role = default role (§3), expires_at = central's)
  R-->>W: 200 {me} ; Set-Cookie org=<orgId> (routing hint only)
  W->>W: clear the query cache (TanStack) ; reload menus
```

Properties:

- **No re-authentication.** The central session's proof (password, plus MFA) carries over. The only extra prompt is
  MFA step-up, when the target company requires MFA and this session didn't do it.
- **No widening.** Entering company B gives exactly the grants `authz.account_role` holds in B's database for B's
  `person`. Nothing from A travels.
- **Isolation.** The switch writes to the control DB and the target DB only. Company A's database is not touched.
- **The `org` cookie becomes a hint only.** It is used before sign-in, for bare login IDs and public links. After
  sign-in, routing follows `iam.session.active_company_id`. Changing the cookie by hand changes nothing (the same
  property audit 05 confirmed for today).

## 3. Choosing the role inside a company

After entering a company, the company context's `active_role` is picked in this order:

1. the workspace the person signed in on, if it maps to a live grant (`auth/workspaces.ts`);
2. else, their last active role in that company;
3. else, their only live grant;
4. else, the grant with the lowest `authz.role.sort`.

Switching role inside a company is a separate action (`POST /api/auth/role`). It **rotates the company context** (new
`public.session` row, old one deleted) and writes an activity line. Switching **into** a role holding a `sensitive`
permission (`admin`, `ceo`) requires a password step-up (08 §5; audit 04 §7.2).

## 4. Per-company MFA policy

`iam.company_auth_state.require_mfa`, set by a platform operator on a company's request:

| Account MFA | Company requires MFA | Entering the company |
|---|---|---|
| on, verified this session | any | allowed |
| on, not verified (session opened before MFA was turned on) | yes | step-up code |
| off | yes | refused, with "set up two-step to open this company"; enrolment is allowed |
| off | no | allowed |

## 5. Edge cases

| Case | Behaviour |
|---|---|
| A membership ends while in use | Reconciliation R8 / outbox `person.left` revokes the central session's context: `active_company_id` set to null, local context deleted. The next request gets 409 "choose a company". |
| A company is paused | Same as today: 403 `company_paused` before any data is read |
| Two browser tabs, switch in one | Every request carries `X-Company: <orgId>` from the tab's state. If it differs from the session's active company, the server answers 409 `company_changed` and the tab reloads. This prevents writing into the wrong company (audit 04 §7.2, residual risk c). |
| Viewing-as or acting during a switch | View and act contexts are local and are ended on switch (`sid_back` restored). They never cross companies. |
| The account is a member of a company that is unreachable (`broken`) | Listed but disabled in the picker; the router's existing `brokenWhy` answer is used |
| The legacy company (`auth_source = legacy`) | Not shown in the picker. The person signs in there with the legacy login until that company is cut over. |
