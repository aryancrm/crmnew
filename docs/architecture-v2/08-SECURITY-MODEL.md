# 08 · Security model

## 1. Trust boundaries

```mermaid
flowchart LR
  subgraph Internet
    U[Browser]
  end
  subgraph Server[API process]
    RT[router + iam services]
    APP[company app per DB]
  end
  subgraph PG[PostgreSQL server]
    CTRL[(bishnoi_control: iam)]
    DB1[(company DB A)]
    DB2[(company DB B)]
  end
  U -- HttpOnly cookie: central token --> RT
  RT -- control role --> CTRL
  RT --> APP
  APP -- company role A --> DB1
  APP -- company role B --> DB2
```

| Boundary | Rule |
|---|---|
| Browser ↔ API | One `sid` cookie (HttpOnly, Secure, SameSite=Lax). The token is 32 random bytes and only its sha256 is stored. An `X-Company` header is checked against the session (05 §5). |
| API ↔ control DB | Only `iam/*` services and the registry query it. Company apps never get the control handle. |
| API ↔ company DB | Unchanged. A request runs on exactly one company DB. |
| Company ↔ company | No query, FK or replicated data between them. The centre holds only company IDs and local person IDs. |

## 2. Principals

| Principal | Where | Can |
|---|---|---|
| Account (person) | `iam.account` | Authenticate; enter companies where its membership is `active` |
| Company role holder | `authz.account_role` in that company | What the role's permissions allow, within its scope, **in that company only** |
| Company Admin | role `admin` in company C | Administer C's people and grants. Approve links **into C**. Reset passwords of C's members, except holders of `admin`/`ceo` anywhere (§6). |
| Platform operator | `bishnoi_control.control_person` (kept separate) | Companies, MFA policy, merges, resets of company Admins. **Not** an `iam.account`, so a compromised company account can't become an operator. Restoring the operator's second factor is recommended (audit MC-01). |
| System jobs | backfill, reconcile, relay | Write only through the documented paths. Reconciliation never grants access. |

## 3. Status separation (least privilege by default)

Access to company C requires **all** of the following:

- `account.status = 'active'`;
- the account is not locked;
- the session is live (credential version current, within the absolute end);
- `membership(account, C).status = 'active'`;
- company C is not paused;
- a live grant for the active role in C.

Employment (`employee.status`) feeds membership through HR events (outbox `person.left`). It is never read directly as
a sign-in permission. The three facts have three writers:

- HR writes employment;
- the company Admin and HR events write membership;
- the account owner, the platform and the Admin's block write account status.

## 4. Credentials

| Item | Storage | Notes |
|---|---|---|
| Password | `scrypt$salt$key` (N 16384, r 8, p 1, 64 B, NFKC) + `password_scheme` | Copied unchanged. A future stronger scheme is applied on next sign-in (re-hash on success), never in bulk. |
| Credential version | integer on the account | Ends old sessions and device marks on change. The hash is no longer used as a key (audit SEC-11). |
| Lock-out | `failed_logins`, `locked_until` on the account (database, not process memory) | 5 tries → 15 min. Works with several API processes (audit AUTH-11, PERF-11). Each attempt is logged with the account (or null) and an IP **hash**. Rate limit per IP hash and per alias in the database, so a stranger can't lock a seat holder by typing their seat ID (audit AUTH-04, SEC-12): **failures against a seat alias also count per (alias, IP hash) before they count against the holder.** |
| TOTP secret | `secret_sealed` AES-256-GCM with `SECRETS_KEY` (`online/secrets.ts`), bound to `legacy:org:person` or `account:uuid` | A step is never reused (`last_step`); 5 failures lock |
| Recovery codes | sha256 with the binding prefix, one row per code | Each used once (`used_at`) |
| Sign-in ticket | sha256 of a token; holds `credential_version`, not a hash copy | 15 min maximum; single use |
| Link proof codes | hashed; ≤ 10 attempts; short expiry | |

## 5. Step-up and sensitive permissions

Step-up means typing the password again (plus MFA if on), valid for 10 minutes per session. It is required for:

- switching the active role into one holding a `sensitive` permission (`admin`, `ceo`);
- acting as another person (today's rule, kept);
- approving a link request; granting a role; resetting a password; blocking an account;
- entering a company whose policy requires MFA, if the session has not done MFA.

## 6. Closing the audit's escalation paths

| Audit finding | Control in this design |
|---|---|
| AUTH-01/02, SEC-08: login string ambiguity | One alias namespace, with uniqueness and a cross-kind trigger enforced by the database |
| AUTH-03, MC-06: email routed by scanning every company | Central alias lookup; no company scan |
| AUTH-09: sessions slide forever | `absolute_expires_at` |
| SEC-04, AUTHZ-01: an Admin takes over the CEO or another Admin | A company Admin can't reset or block an account that holds `admin` or `ceo` in **any** company. Only a platform operator can, logged. |
| SEC-03: HR grants Finance/Management alone | Out of scope for the schema. `authz.account_role` records `granted_by` and `source`. A second-approval rule can be added on `role.grant` for sensitive roles (decision B4). |
| AUTHZ-03: the last Admin is marked as left | The membership-end handler refuses to end the last live membership holding `admin` in a company |
| MC-03: cross-company leakage | Memberships only through the backfill (same DB) or verified links. No email-based merge. |
| SEC-06: audit can be truncated | `iam.account_event` refuses UPDATE, DELETE and TRUNCATE (verified on PGlite) |

## 7. Privacy and data minimisation

- Central personal data: `identity.display_name` and email aliases only. No birth dates, government IDs, salaries or
  phones.
- IP addresses are stored as salted hashes. The user agent is truncated to 400 chars.
- Events hold IDs and booleans. Never: passwords, codes, hashes, tokens, raw emails in `detail`.
- Retention: revoked or expired sessions purged after 90 days; spent tickets after 1 day; events kept (append-only)
  until a written retention decision (audit 12 E12).

## 8. Database roles (recommended at implementation)

| Role | Grants |
|---|---|
| `bishnoi_migrator` | Owns schemas; runs migrations only |
| `bishnoi_app` | `select, insert, update` on `iam.*` and `authz.*` except `iam.account_event` (`insert` only) and `iam.credential_migration_conflict` (insert/update). No `delete` or `truncate` anywhere in `iam`. Not the owner (audit SEC-06: the owner could disable triggers). |

On PGlite (development) there is a single user. The roles are a production deployment concern and don't change the
SQL.

## 9. Residual risks

| Risk | Mitigation |
|---|---|
| `SECRETS_KEY` compromise exposes TOTP secrets | Key rotation procedure: re-seal under a new key with versioned seal prefixes. This is a follow-up item. |
| The control DB becomes a single point of failure for sign-in | Same server as the company DBs today. A per-process 30 s cache of live sessions keeps working through short blips. Backups must include `bishnoi_control` (audit 12 E5). |
| A person with two accounts tries to merge someone else's | A merge needs control of **both** accounts plus a platform operator |
| Replica drift (`identity_link`) | Reconciliation R1–R5, shown as data checks |
