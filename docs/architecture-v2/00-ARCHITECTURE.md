# Bishnoi One V2 · Phase 3 · Central IAM architecture

| | |
|---|---|
| Status | **Proposed. Design and preparation only.** Nothing is built, migrated or deployed. |
| Based on | Code: `origin/main` at `e0b570ad` (the audited production line). Audit: `docs/database-audit/` 00–13. Earlier design: `docs/ACCOUNTS-DESIGN.md`. Plan: `docs/PLAN.md` §34–36. |
| Date | 2 Dec 2026 |
| Verified | The proposed SQL (10) was executed **only** in a throwaway, in-memory PGlite 0.5.10 instance (the project's own dependency; it reports server version 18.6) against stub tables. 39 assertions passed (09 §2). All 37 statements of the preflight (11) are read-only and ran there against stubs. No project, staging or production database was opened. |
| Not verified | The staging `iam` schema. It is in no branch of the repository and could not be inspected. The design **does not depend on it** and refuses to run over it (10, guards). Preflight 11 §P2 captures its shape. |

> **Execution review, 2 Dec 2026:** the executable package is `execution/` (00-EXECUTION-GUIDE.md). It supersedes `10-PROPOSED-MIGRATIONS.sql` and corrects this design in four places:
> - **Sign-in precedence.** It follows the legacy backend exactly (D5).
> - **Migrated accounts are `staged`.** They are not usable until a separate, approved activation; a trigger refuses sessions for non-active accounts and memberships.
> - **No trigger on `public.company`.** Control-plane writes stay exactly as they are.
> - **No change to `public.session`** (D9 and D10 columns deferred to cut-over).
>
> Inactive people get a `suspended` membership. Every person, active or not, keeps their role as one grant.

## 1. Decisions in one page

| # | Decision | Why |
|---|---|---|
| D1 | **Central authentication, local authorization.** `bishnoi_control.iam` holds who a human is, their one account, aliases, memberships, sessions and MFA. Each company database holds `authz`: roles, permissions, scopes, grants, and the link from its `person.id` to the central identity. | Signing in and switching are platform concerns. What you may do is a company concern and must stay in its database (isolation, audit MC-*). |
| D2 | **Company-local `person.id` is kept forever.** It is the anchor for 256 foreign keys from 143 tables (audit 01). Central rows refer to it by value (`company_person_id`), with no cross-database FK. | Preserve every business relationship; zero re-pointing. |
| D3 | **UUIDs for identity, account, alias, membership, session, MFA, link request**, made by core `gen_random_uuid()`. Business tables keep `bigint` identities. | Global IDs must never collide across databases; no extension is needed (PGlite loads none). |
| D4 | **One identity → at most one account** (`unique(identity_id)`). One primary email per account, stored once as a verified `login_alias`. One password per account. | The requirement, and SSOT. |
| D5 | **Aliases are one namespace with database-enforced uniqueness.** Emails are global; usernames and seat logins are per company. *Corrected 2 Dec (execution review):* the legacy precedence is kept exactly. In a company, a seat login whose holder is in force today and active wins over an equal email (`x@domain`); the email is used only when no such seat matches. A shadowed email (the `fin1@2mginc.com` case) therefore **coexists** with the seat alias. It is listed by the view `iam.login_alias_shadowed` and recorded as a conflict. It is not refused, which would change who can sign in once a seat falls vacant. | Same ownership as today; ambiguity made visible, not silently resolved (audit AUTH-01/02). |
| D6 | **Seat aliases belong to the seat, not to an account.** They resolve to the seat's holder today, which is looked up in the company DB at sign-in, then to that person's account. | Keeps today's behaviour exactly ("whoever holds hos1 signs in as hos1") with no cross-database sync of seat changes. |
| D7 | **Memberships are explicit and never inferred.** The backfill creates a membership only for the company database a person row already lives in. Equal emails in two companies open a **conflict**; they never merge. Cross-company access needs an `account_link_request` with three proofs: the requester's password, control of the target, and the target company Admin's approval. | "Never merge on email alone"; "never grant cross-company access automatically". |
| D8 | **Three separate statuses.** Employment is `employee.status` (HR, company DB). Account is `iam.account.status` (can this login be used at all). Membership is `iam.company_membership.status` (may this account enter this company). `person.active` stays as a legacy column, derived during the transition. | Audit finding: one flag meant two things. |
| D9 | **One central session, a company context per company.** The central session authenticates once (password, plus MFA if on). Switching company changes `iam.session.active_company_id` and opens or reuses a company-local `public.session` row bound to it (`central_session_id`). No password is asked again. Step-up is required only for sensitive permissions. | "Seamless company switching without repeated authentication"; the existing company-local session features (view-as, acting, desk, workspace) keep working unchanged. |
| D10 | **The active role is per session** (`public.session.active_role`) and is re-validated against live `authz.account_role` grants on every request. Roles are never merged into a union. | Audit 04 §7.2: a union widens access. |
| D11 | **Legacy sign-in stays the default until each company is cut over** (`iam.company_auth_state.auth_source`: `legacy`, then `shadow`, then `central`). The legacy columns on `person` keep being written (reverse sync) until the contract phase. | Rollback is a flag flip (07). |
| D12 | **New companies get everything automatically.** PART B lives in `apps/api/migrations/`, which `registry.add()` already runs on every new company DB. PART A's trigger gives every new `company` row an `auth_state`. `registry.add()` creates the first Admin centrally (05 §6). | "Newly created companies receive the required IAM structures." |

## 2. System context

```mermaid
flowchart LR
  B[Browser] -->|one cookie: central session token| R[API process: companies/router.ts]
  subgraph CTRL[bishnoi_control]
    CO[(public.company)]
    IAM[(iam.*<br/>identity · account · login_alias<br/>company_membership · session · mfa<br/>account_event · account_link_request<br/>credential_migration_conflict)]
  end
  subgraph C1[company DB: postgres - 2MG]
    P1[(public.person · seat · employee …)]
    Z1[(authz.*<br/>identity_link · role · permission<br/>role_permission · scope · account_role)]
    S1[(public.session<br/>+ central_session_id, active_role)]
  end
  subgraph C2[company DB: co_749607 - GPI]
    P2[(public.person …)]
    Z2[(authz.*)]
    S2[(public.session)]
  end
  R -->|authenticate, resolve alias,<br/>membership, switch| IAM
  R -->|route request to active company| C1
  R --> C2
  Z1 -. outbox relay .-> IAM
  Z2 -. outbox relay .-> IAM
  IAM -. reconciliation .-> Z1
  IAM -. reconciliation .-> Z2
```

No PostgreSQL connection ever joins two databases. The application coordinates them (03 §4–5).

## 3. Complete ERD

### 3.1 Central (`bishnoi_control`)

```mermaid
erDiagram
  company ||--o{ company_membership : "has members"
  company ||--o| company_auth_state : "sign-in source"
  company ||--o{ login_alias : "scopes short aliases"
  identity ||--o| account : "has at most one"
  identity |o--o{ identity : "merged_into"
  account ||--o{ login_alias : "owns (email, username)"
  login_alias |o--|| account : "primary email (deferred FK)"
  account ||--o{ company_membership : "belongs to"
  account ||--o{ session : "signs in"
  company_membership |o--o{ session : "active company context"
  account ||--o{ sign_in_ticket : "between password and code"
  account ||--o| mfa : "second factor (one live)"
  mfa ||--o{ mfa_recovery_code : "has"
  account ||--o{ account_event : "audit (append-only)"
  account ||--o{ account_link_request : "requests"
  account_link_request |o--o{ company_membership : "creates (verified_link)"
  migration_run ||--o{ credential_migration_conflict : "found"
  company ||--o{ credential_migration_conflict : "in"

  company { bigint id PK  text org_id UK  text login_domain UK  text database UK }
  identity { uuid id PK  text display_name  text status  uuid merged_into FK }
  account { uuid id PK  uuid identity_id FK_UK  uuid primary_alias_id FK  text password_hash  text password_scheme  int credential_version  text status }
  login_alias { uuid id PK  text kind  text alias  uuid account_id FK  bigint company_id FK  bigint company_seat_id  timestamptz verified_at  timestamptz valid_to }
  company_membership { uuid id PK  uuid account_id FK  bigint company_id FK  bigint company_person_id  text status  text source  uuid link_request_id FK }
  session { uuid id PK  text token_hash UK  uuid account_id FK  bigint active_company_id FK  uuid active_membership_id FK  timestamptz expires_at  timestamptz absolute_expires_at  timestamptz revoked_at }
  mfa { uuid id PK  uuid account_id FK  text status  text secret_sealed  text binding }
  account_event { bigint id PK  uuid account_id FK  uuid actor_id FK  bigint company_id FK  text kind  jsonb detail }
  account_link_request { uuid id PK  text kind  uuid requested_by FK  bigint company_id  bigint company_person_id  uuid target_account_id FK  text status  uuid approved_by FK }
  credential_migration_conflict { bigint id PK  bigint company_id FK  bigint company_person_id  text kind  text alias  text status }
  company_auth_state { bigint company_id PK  text auth_source  bool require_mfa }
```

### 3.2 Company-local (each company database)

```mermaid
erDiagram
  person ||--o| identity_link : "is linked to (central identity)"
  person ||--o{ account_role : "holds"
  role ||--o{ account_role : "granted as"
  scope ||--o{ account_role : "limited to"
  seat |o--o{ account_role : "grants (source = seat)"
  role ||--o{ role_permission : ""
  permission ||--o{ role_permission : ""
  role ||--o{ role_conflict : "pairs"
  channel |o--o{ scope : ""
  area |o--o{ scope : ""
  org_unit |o--o{ scope : ""
  person ||--o{ session : "company context"
  role |o--o{ session : "active_role"
  person ||--o{ outbox : "facts for central"

  identity_link { bigint person_id PK_FK  uuid identity_id  uuid account_id  uuid membership_id  text status }
  role { text code PK  text label  bool admin_only }
  permission { text code PK  text module  bool sensitive }
  role_permission { text role PK_FK  text permission PK_FK }
  scope { bigint id PK  text kind  bigint channel_id FK  bigint area_id FK  bigint org_unit_id FK }
  account_role { bigint id PK  bigint person_id FK  text role FK  bigint scope_id FK  text source  bigint seat_id FK  timestamptz ended_at }
  session { bigint id PK  bigint person_id FK  uuid central_session_id  text active_role FK  bigint viewed_by  text workspace }
```

## 4. Dependency map (what reads or writes what, after cut-over)

```mermaid
flowchart TB
  subgraph web[apps/web, unchanged in this phase]
    L[account/login.tsx] ; SW[shell.tsx account and company switcher] ; TS[account/two-step.tsx]
  end
  subgraph api_central[API: new central services]
    RES[iam/resolve.ts: alias → account]
    AUTH[iam/authenticate.ts: password, lockout, MFA]
    SES[iam/sessions.ts: central session]
    MEM[iam/memberships.ts]
    LNK[iam/link-requests.ts]
    REC[iam/reconcile.ts + outbox relay]
  end
  subgraph api_company[API: company app, refactored]
    RT[companies/router.ts]
    WHO[auth/sessions.ts whoIs]
    AZ[authz/grants.ts + http.ts allow]
    ORG[org/service.ts seat changes → outbox, grants]
    HR[hr/people.ts email edits → alias requests]
  end
  L --> RT --> RES --> AUTH --> SES
  SW --> RT --> MEM
  RT --> WHO --> AZ
  ORG --> REC
  HR --> REC
  REC --> MEM
  LNK --> MEM
```

The file-by-file refactor list is in 06 §5.

## 5. Principles, and where each is applied

| Principle | Where |
|---|---|
| 3NF / SSOT | Email stored once (`login_alias`, referenced by `account.primary_alias_id`). Membership is the single source; `authz.identity_link` is a declared, reconciled replica for local joins (03 §5). The role list is stored once per company (`authz.role`). |
| DRY | One resolver (alias → account) is used by sign-in, password reset, link requests and the control panel. One grant check is used by `allow()` and SQL helpers (`authz.person_role_now`). |
| RBAC / least privilege | Roles → permissions → scopes. One active role per session. Sensitive permissions need step-up. CEO and Admin are never granted by a seat (trigger). Role conflicts are enforced by a trigger. |
| Separation of concerns | Authentication (central) vs authorization (local) vs employment (HR) vs organization (seats). Each status is a separate column with a separate writer. |
| Multi-tenant isolation | No cross-DB FKs or queries. A company DB never stores another company's data. Central stores only company IDs and local person IDs. Every company-local request runs on that company's DB only (unchanged router model). |
| Auditability | `iam.account_event` is append-only (update, delete and truncate refused). Grants keep `granted_by`/`ended_by`; nothing is deleted. |
| Idempotency / rollback | Migrations guarded and transactional. Backfill is an upsert keyed by natural keys. Conflicts are de-duplicated by a unique expression index. Per-company `auth_source` flag (07). |

## 6. Document map

| Doc | Contents |
|---|---|
| 01 | Central `iam` schema: every table, column, constraint, index and trigger, with rationale |
| 02 | Company `authz` schema |
| 03 | Identity mapping: global ↔ `person.id`, invariants, outbox, reconciliation |
| 04 | Authentication flow (sequence diagrams) |
| 05 | Company switching |
| 06 | Migration plan: steps, backfill algorithm, refactor file list, acceptance criteria |
| 07 | Rollback plan |
| 08 | Security model |
| 09 | Test plan (with the PGlite verification already run) |
| 10 | Proposed migrations (SQL) |
| 11 | Preflight validation (read-only SQL) |
