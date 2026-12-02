# 01 · Central IAM schema (`bishnoi_control`, schema `iam`)

Status: **Proposed**. The DDL is PART A of `10-PROPOSED-MIGRATIONS.sql` (target file
`apps/api/migrations-control/0003_iam_central.sql`). This document explains each object. The SQL is the authority.

## 1. Why `bishnoi_control`

The control database already exists on every server. It holds `public.company`, and the API opens it before any
company (`companies/registry.ts`, `places.control()`). It is the only database every company process can reach
without breaking isolation. The `iam` schema keeps the new objects apart from the control panel's own tables
(`control_person`, `control_session`, `control_event`). **Control-panel operators are not migrated into `iam`**: they
are platform staff, not company members (08 §2).

In development the control database is a PGlite folder (`folderPlaces` → `<base>/control`). Tests use an in-memory one
(`memoryPlaces`). The design uses no extensions, so both work unchanged (09 §2).

## 2. Objects

| Object | Kind | Purpose |
|---|---|---|
| `iam.schema_marker` | table | Proves this schema was made by this design. The guard refuses to run over any other `iam`. |
| `iam.identity` | table | The human |
| `iam.account` | table | The one login of an identity: password, status, lock-out |
| `iam.login_alias` | table | Every string that can start a sign-in |
| `iam.company_membership` | table | An account's right to enter a company, as one local `person.id` |
| `iam.session` | table | Central authenticated session |
| `iam.sign_in_ticket` | table | The short step between password and MFA code |
| `iam.mfa`, `iam.mfa_recovery_code` | tables | TOTP factor and recovery codes |
| `iam.account_event` | table | Append-only audit |
| `iam.account_link_request` | table | Verified linking: cross-company or account merge |
| `iam.migration_run` | table | Each backfill, dry run or reconciliation run |
| `iam.credential_migration_conflict` | table | Everything the backfill refused to decide |
| `iam.company_auth_state` | table | Per-company switch `legacy` / `shadow` / `central`, and the MFA policy |
| `iam.login_alias_shadowed` | view | Email aliases a seat alias of the domain's company takes precedence over (legacy rule). *Replaces the refusing trigger of the first draft (execution review, 2 Dec).* |
| `iam.account_primary_alias_is_email()` | constraint trigger (deferred) | The primary alias must be a live, verified email |
| `iam.refuse_change()` | trigger function | Append-only enforcement, including TRUNCATE |
| *(removed 2 Dec)* trigger on `public.company` | — | A company without an `iam.company_auth_state` row is treated as `legacy`; reconciliation adds the row. Control-panel writes are unchanged. |
| `iam.account_now`, `iam.membership_now` | views | Read helpers; no stored duplicates |

## 3. Tables

### 3.1 `iam.identity`

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | `gen_random_uuid()` |
| display_name | text | 1–120 chars. The name shown in the switcher. Legal names stay in company HR (`person.first_name…`, `employee`). |
| status | text | `active` · `merged` · `archived` |
| merged_into | uuid FK identity | Set iff `status = merged`, and never to itself |
| created_at, created_by, updated_at, updated_by | audit | `*_by` → `iam.account` (FKs added after `account` exists) |

**Lifecycle:** `active` → `merged` (only by an applied `merge_accounts` link request) · `active` → `archived` (no account
left, kept for history). Rows are never deleted.

### 3.2 `iam.account`

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | |
| identity_id | uuid FK, **unique** | One account per identity |
| primary_alias_id | uuid | Composite FK `(primary_alias_id, id)` → `login_alias (id, account_id)`, **deferrable initially deferred**. It can only point at this account's own alias. A deferred constraint trigger requires it to be a live, verified **email**. |
| password_hash | text | `scheme$salt$key`. Today's `scrypt$…$…` is copied byte for byte (no re-hash, no reset). |
| password_scheme | text | `scrypt-v1` = N 16384, r 8, p 1, keylen 64, NFKC (`auth/password.ts`) |
| credential_version | int ≥ 1 | Bumped on every password change, reset or forced sign-out. Sessions and device marks compare against it instead of using the hash (audit SEC-11). |
| password_changed_at, must_change_password, password_pending | | Same meaning as on `person` today |
| failed_logins, locked_until | | Lock-out, now per account rather than per company row (08 §4) |
| status | text | `pending` · `active` · `blocked` · `closed` |
| status_reason, status_changed_at, status_changed_by | | A reason is required for `blocked` and `closed` |
| last_sign_in_at, created_*, updated_* | audit | |

Checks:

- `status = 'pending' or password_hash is not null`
- a reason for `blocked` and `closed`
- the hash format

**Lifecycle**

```mermaid
stateDiagram-v2
  [*] --> pending: invited (no password yet)
  [*] --> active: legacy backfill (same hash)
  pending --> active: first password set
  active --> blocked: Admin (reason) / security
  blocked --> active: Admin (reason)
  active --> closed: no live membership left and the Admin closes it
  blocked --> closed
  closed --> [*]
```

`account.status` is **not** employment. A leaver is handled by ending their *membership* in that company (03 §6). The
account stays usable for their other companies.

### 3.3 `iam.login_alias`

| Column | Rules |
|---|---|
| kind | `email` (global) · `username` (company-scoped, owned by an account) · `seat` (company-scoped, owned by a **seat**) |
| alias | `lower(btrim())`, 2–254 chars. Emails match `^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$`; short aliases match `^[a-z0-9][a-z0-9._-]{1,63}$`. |
| account_id | Null **iff** `kind = seat` |
| company_id | FK `company`; null **iff** `kind = email` |
| company_seat_id | Local `seat.id`; required **iff** `kind = seat` |
| verified_at, verification | Both null or both set. `legacy_backfill` · `email_code` · `admin_attested` · `company_seat` |
| valid_from, valid_to, created_by, ended_by, end_reason | Temporal; ended aliases stay as history |

Indexes:

| Index | Definition | Enforces |
|---|---|---|
| `login_alias_email_live` | unique `(alias)` where `kind='email' and valid_to is null` | One live owner per email, platform-wide |
| `login_alias_company_live` | unique `(company_id, alias)` where `kind<>'email' and valid_to is null` | One live owner per short alias per company |
| `login_alias_account` | `(account_id)` where live | Listing an account's aliases |
| `login_alias_seat` | `(company_id, company_seat_id)` where `kind='seat'` | Seat changes and reconciliation |
| `login_alias_id_account` | unique `(id, account_id)` | Target of the primary-alias composite FK |

**Cross-kind precedence** (*corrected 2 Dec; the first draft's refusing trigger `login_alias_no_shadow` is withdrawn*). The two kinds may coexist, and the resolver applies the legacy order: seat holder first, then email. `iam.login_alias_shadowed` lists every such pair, and each is recorded as conflict `alias_email_seat_shadow`. The withdrawn draft rule was:

- refuses a live email `x@d` when the company whose `login_domain = d` has a live short alias `x`;
- refuses a new short alias `x` in company C when `x@<C.login_domain>` is a live email of **another** account.

SQLSTATE 23505. This is the database rule that was missing for `fin1@2mginc.com` (audit 03 §9). It was verified on PGlite:
inserting that email while seat `fin1` is live is refused (09 §2).

> A seat alias also blocks the seat holder's *own* identical email. That is intended: the string belongs to the seat,
> and when the seat changes hands it must not become a personal login.

### 3.4 `iam.company_membership`

| Column | Rules |
|---|---|
| account_id | FK `account` |
| company_id | FK `company` |
| company_person_id | > 0; the local `person.id`, **unchanged** |
| status | `invited` · `active` · `suspended` · `ended` (`ended_at` set iff ended; a reason for suspended and ended) |
| source | `legacy_backfill` · `company_created` (first Admin) · `company_invite` (HR or Admin added the person) · `verified_link` (requires `link_request_id`) |
| link_request_id | FK `account_link_request` |
| started_at, ended_at, created_*, updated_* | |

Unique: `(account_id, company_id)` where `status <> 'ended'`; `(company_id, company_person_id)` where `status <> 'ended'`;
`(id, account_id, company_id)`, the target of the session's composite FK.

**Lifecycle**

```mermaid
stateDiagram-v2
  [*] --> active: legacy_backfill / company_created
  [*] --> invited: company_invite (account pending)
  [*] --> active: verified_link (approved request applied)
  invited --> active: first sign-in
  active --> suspended: company Admin / person paused
  suspended --> active
  active --> ended: person left (outbox person.left) / unlinked
  suspended --> ended
  ended --> [*]
```

A returning employee gets a **new** membership row, or the old one is re-opened by an explicit Admin action. History is
kept either way.

### 3.5 `iam.session`

| Column | Rules |
|---|---|
| token_hash | sha256 hex of a 32-byte random token. The token is only in the cookie. |
| account_id | FK |
| credential_version | Must equal `account.credential_version`, else the session is dead |
| auth_method | `password` · `password+totp` · `password+recovery` · `legacy_bridge` (a session opened by the legacy path during `shadow`) |
| mfa_verified_at | Required for the `+totp` and `+recovery` methods |
| active_company_id, active_membership_id | Both null or both set. Composite FK `(active_membership_id, account_id, active_company_id)` → `company_membership (id, account_id, company_id)`, so the database refuses a context that is not this account's. |
| expires_at, absolute_expires_at | Sliding end ≤ hard end (audit AUTH-09: sessions slid forever) |
| revoked_at, revoked_reason, revoked_by | Revocation is a state; rows are kept until a retention job (08 §7) |
| ip_hash, user_agent | No raw IP stored |

### 3.6 `iam.sign_in_ticket`

This replaces the company-local `sign_in_ticket`, which kept a **copy of the password hash** (`0143`). It holds
`credential_version` instead. Lifetime is at most 15 minutes. `spent_at` marks single use.

### 3.7 `iam.mfa` and `iam.mfa_recovery_code`

There is one live factor per account (`unique (account_id) where status in ('pending','active')`).

**Binding.** Today `auth/two-step.ts` seals `"<personId>:<key>"` and hashes recovery codes as
`sha("<personId>:<code>")`. A migrated factor keeps `binding = 'legacy:<org_id>:<person_id>'`, and the verifier uses
the same prefix. Existing authenticator apps and unused recovery codes keep working, with no re-enrolment. A new
enrolment uses `account:<uuid>`. If the sealed secret doesn't open with `SECRETS_KEY` during migration, the person is
listed as conflict `mfa_unreadable`. Their factor is not migrated, and they enrol again after cut-over.

Recovery codes move from a `text[]` to rows (`code_hash`, `used_at`). This is 3NF, and a code is used once with a
timestamp.

### 3.8 `iam.account_event`

> **Phase 2 (2 Dec 2026).** The backfill writes **no** `account_event` rows, because they are append-only and would make a rollback impossible. Its record is `iam.migration_run` plus the durable `v2_migration.iam_run`, `iam_provenance`, `iam_activation_block` and `iam_reconcile_record` (`execution/10`). `execution/10` also adds to `iam` the unique index `migration_run_one_live` and the trigger `account_activation_guard`.

This is an append-only audit. BEFORE UPDATE/DELETE row triggers and a BEFORE TRUNCATE statement trigger raise 42501
(audit SEC-06: `activity_log` did not block TRUNCATE). `detail` holds IDs and booleans only, never passwords, codes,
hashes or email text.

Event kinds (dotted, `^[a-z_]+(\.[a-z_]+)+$`):

| Group | Kinds |
|---|---|
| Sign-in | `sign_in.ok`, `sign_in.failed`, `sign_in.locked`, `sign_in.mfa_ok`, `sign_in.mfa_failed` |
| Session | `session.revoked` |
| Password | `password.changed`, `password.reset` |
| Alias | `alias.added`, `alias.ended`, `alias.verified` |
| Membership | `membership.created`, `membership.status` |
| Linking | `link.requested`, `link.proven`, `link.approved`, `link.applied`, `link.rejected` |
| MFA | `mfa.enabled`, `mfa.disabled`, `mfa.recovery_used` |
| Account | `account.status` |
| Company | `company.switched` |
| Migration | `migration.backfilled` |

### 3.9 `iam.account_link_request`

| | `cross_company_link` | `merge_accounts` |
|---|---|---|
| Meaning | Attach company C's person P to my account | My account and account T are the same human |
| Required | `company_id`, `company_person_id` | `target_account_id` (≠ requester) |
| Proof 1 | `requester_proven_at`: own password (+MFA) re-entered when asking | same |
| Proof 2 | `target_proof_method`: `legacy_password` (P's current password in C) or `email_code` (sent to P's verified email) | the target account signs in, or `email_code` |
| Proof 3 | `approved_by`: an account holding `link.approve` in C, never the requester | a platform operator (control panel), recorded as an event |
| Result | a membership with `source = verified_link` | the target identity is `merged`; its memberships move to the surviving account in one transaction |

Status flow: `pending → proven → approved → applied`, or `rejected`, `expired` or `cancelled`. Checks make each later
state impossible without the earlier proofs. Proof attempts are capped at 10. Codes are stored hashed, with a short
expiry. Only one open request may exist per target person and per (requester, target account) pair.

### 3.10 Migration bookkeeping

- `iam.migration_run`: one row per dry run, apply or reconciliation, with counts (JSON) and status.
- `iam.credential_migration_conflict` has these kinds:

  | Kind | Meaning |
  |---|---|
  | `alias_email_seat_shadow` | The fin1 class |
  | `alias_email_duplicate` | Same email on two people in one company |
  | `alias_username_duplicate` | Same username on two people in one company |
  | `email_in_several_companies` | Never auto-merged |
  | `no_email` | No email to make the primary |
  | `no_password` | No password hash to copy |
  | `password_pending` | The person has not set a password yet |
  | `mfa_unreadable` | The two-step secret doesn't open with `SECRETS_KEY` |
  | `person_inactive_with_sessions` | An inactive person still has live sessions |
  | `staging_iam_mismatch` | The staging `iam` schema disagrees with the data |

  A unique expression index over `(kind, company_id, person, alias, other company, other person)` makes detection
  idempotent: a re-run updates `last_seen_run_id`. Resolution requires `resolution` and `resolved_by`.
- `iam.company_auth_state`: one row per company. Existing companies are inserted by the migration, and new ones by the
  trigger on `public.company`. `require_mfa` is a per-company policy (05 §4).

## 4. What is deliberately not here

- **Roles and permissions.** They are company-local (02). Central stores only *membership*.
- **Legal names, birth dates, government IDs, salaries.** They stay in company HR.
- **Cross-database foreign keys.** `company_person_id` and `company_seat_id` are plain values, checked by reconciliation (03 §5).
- **Control-panel operators** (`control_person`). They are a separate, smaller trust domain (08 §2).
