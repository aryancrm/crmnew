# 09 · Test plan

The house rule (CLAUDE.md) is that tests seed their own demo company and run on PGlite (`pnpm --filter @2mg/api test`).
The 130-person scale test (`checks/scale.test.ts`) and the data checks (`checks/integrity.ts`) stay green throughout.

## 1. Environments

| Env | Databases | Used for |
|---|---|---|
| Unit / integration | PGlite in memory: `memoryPlaces()` gives one control and N company DBs | Everything below except T-STG and T-E2E |
| Developer | PGlite folders (`folderPlaces`) | Manual flows |
| Staging | Restored production copies, **after** isolation is confirmed (06 step 0.2) | T-STG, T-PAR on real data, shadow |
| Production | — | Read-only preflight, shadow, cut-over monitoring |

## 2. Already done in this phase: PGlite compatibility of the proposed SQL

The SQL was executed only in a throwaway in-memory PGlite (`@electric-sql/pglite` 0.5.10, the version in this
repository; it reports `server_version` 18.6), against minimal stub tables. No project database was opened. Script:
`C:\tmp\v2-check\check.mjs` (outside the repository).

Two defects were found and fixed in the SQL:

- **The breakpoint marker inside a comment.** The header comment contained the literal statement-breakpoint marker.
  `db/migrate.ts` splits on raw text, so the real runner would have cut the file mid-comment.
- **The event-kind pattern.** It rejected `sign_in.*`.

**Result: 39 / 39 assertions pass.**

| # | Assertion |
|---|---|
| 1 | PART A guard stops on a foreign `iam` schema (P0001) |
| 2 | PART A applies in one transaction (51 statements) |
| 3 | Account made before its primary alias in one transaction (deferred composite FK + constraint trigger) |
| 4 | Primary alias owned by another account refused (23503) |
| 5 | Unverified email as primary refused (23514) |
| 6 | Second account for one identity / active without password refused |
| 7 | Seat alias `fin1` in the 2mginc.com company accepted |
| 8 | **Email `fin1@2mginc.com` refused while seat `fin1` is live (23505)** |
| 9 | Same local part on another company's domain allowed |
| 10 | A seat `fin1` in getmeds.ph refused while `fin1@getmeds.ph` is a live email (23505) |
| 11 | Non-normalised alias refused |
| 12 | Same live email for two accounts refused |
| 13 | Same seat login twice in one company refused |
| 14 | Memberships keep local person IDs 5 and 116 |
| 15 | `verified_link` membership without a link request refused |
| 16 | One company person mapped to two accounts refused |
| 17 | Two live memberships of one account in one company refused |
| 18 | Session in its own membership accepted |
| 19 | Session using another account's membership refused (composite FK, 23503) |
| 20 | Sliding end beyond the absolute end refused |
| 21 | Approved link without target proof and approver refused |
| 22 | Requester approving their own link refused |
| 23 | Cross-company membership accepted only through an approved, proven request |
| 24–26 | `account_event` UPDATE, DELETE and TRUNCATE refused (42501) |
| 27 | Conflict detection idempotent (2 runs → 1 row) |
| 28 | A newly inserted company gets `auth_source = 'legacy'` automatically |
| 29 | Central views run |
| 30 | PART B guard stops on a foreign `authz` schema |
| 31 | PART B applies in one transaction (33 statements) |
| 32 | PART C run twice → one grant per person (`seat` source with seat ID where a held seat gives the role) |
| 33 | A seat granting Admin refused |
| 34 | A conflicting role pair refused |
| 35 | Scope kind/column mismatch refused |
| 36 | Scoped (area) grant accepted |
| 37 | One account linked to two local persons refused |
| 38 | Unknown `active_role` on `public.session` refused (FK) |
| 39 | Company views and session columns work |

The preflight (11) was also executed there against stubs: all 37 statements are `SELECT`/`WITH` and run.

**Still to confirm on PostgreSQL 17** (production): the features used are all from PG ≤ 13, but the same script must run
against a disposable PG17 container in CI (T-MIG-2).

## 3. Test suites to write during implementation

### T-MIG: migrations
| ID | Test |
|---|---|
| T-MIG-1 | `migrate()` on a fresh PGlite control DB and company DB applies 0003 and 0191; a second run applies nothing |
| T-MIG-2 | The same on PostgreSQL 17 in CI (service container) |
| T-MIG-3 | The guard refuses a pre-existing foreign `iam`/`authz` schema |
| T-MIG-4 | `registry.add()` of a new company gives its DB `authz` and its `company_auth_state` row (memoryPlaces) |
| T-MIG-5 | An existing test company DB with demo data migrates; business table fingerprints unchanged |

### T-BF: backfill

> **Reconciled with the approved execution schema (2 Dec 2026).** Discrepancies are listed in `execution/15-BACKFILL-RESULTS.md` §4:
> - **T-BF-2:** 116 is written and blocked, not skipped.
> - **T-BF-4:** staged, with membership suspended.
> - **T-BF-3:** the owner follows the live router.
> - **T-MIG-1/4:** psql scripts, not startup migrations.
>
> The tests as built are `apps/api/src/iam/*.test.ts`.
| ID | Test |
|---|---|
| T-BF-1 | Dry-run counts = apply counts; second apply creates 0 rows |
| T-BF-2 | Seeded fin1 collision: person 116 skipped with conflict `alias_email_seat_shadow`; person 5 backfilled; seat alias owned by the seat |
| T-BF-3 | The same email in two company DBs → conflict `email_in_several_companies` in both orders of processing; **no** shared account; two accounts |
| T-BF-4 | Inactive person → account active, membership `ended` |
| T-BF-5 | Two-step person → `iam.mfa` `legacy:` binding; a TOTP code from the old secret verifies; an unused recovery code verifies once |
| T-BF-6 | A wrong `SECRETS_KEY` → `mfa_unreadable` conflict; the account is still backfilled |
| T-BF-7 | Interrupted at batch k, then resumed → same final state as an uninterrupted run |

### T-PAR: parity (the invariants)
| ID | Test |
|---|---|
| T-PAR-1 | `person.id`, `employee` and business fingerprints equal before and after (11 §P5.3) |
| T-PAR-2 | For every backfilled person, `md5(account.password_hash) = md5(person.password_hash)` (computed per DB; only booleans compared) |
| T-PAR-3 | For every active person, live grants = `{person.role}` |
| T-PAR-4 | **Resolver parity**: for every login string in the demo and scale data, the legacy result (`personOfSeatLogin` then email) = central resolver result → `identity_link.person_id`, except the strings named by conflicts |
| T-PAR-5 | **Endpoint parity**: for each role, a recorded set of API calls returns the same status codes under legacy and central sign-in |

### T-AUTH: authentication
| ID | Test |
|---|---|
| T-AUTH-1 | Email, username and seat alias sign-in; bare seat ID uses the remembered company |
| T-AUTH-2 | Wrong password: same message and time as an unknown login; lock after 5; unlocked after 15 min |
| T-AUTH-3 | Attempts against a seat alias from one IP hash don't lock the holder for other IPs |
| T-AUTH-4 | MFA: ticket single use, expiry ≤ 15 min, TOTP step replay refused, recovery code used once |
| T-AUTH-5 | A password change revokes other sessions (`credential_version`); the reverse sync updates every member company's `person.password_hash` |
| T-AUTH-6 | The absolute session end is enforced; sliding never passes it |
| T-AUTH-7 | `auth_source` per company: legacy (central not called), shadow (mismatch logged, user unaffected), central |

### T-SW: company switching
| ID | Test |
|---|---|
| T-SW-1 | A member of A and B switches with no password; `public.session` created in B only; nothing written in A |
| T-SW-2 | Switch to a non-member company → 403, with the same message for "doesn't exist" |
| T-SW-3 | `require_mfa` company → step-up when the session has no MFA |
| T-SW-4 | Membership ended while in use → next request 409 "choose a company"; R8 revokes the context |
| T-SW-5 | Two tabs: the stale `X-Company` header → 409 `company_changed`, no write |
| T-SW-6 | View-as and acting are ended on switch and never cross companies |

### T-LNK: verified linking
| ID | Test |
|---|---|
| T-LNK-1 | A link needs the requester's proof, the target's proof and approval by C's Admin; each missing piece blocks it |
| T-LNK-2 | The requester can't approve; an Admin of another company can't approve |
| T-LNK-3 | Expired or over-attempted requests can't be applied |
| T-LNK-4 | Merge: memberships move, the target identity is `merged`, business data in each company unchanged |

### T-AZ: authorization
| ID | Test |
|---|---|
| T-AZ-1 | `active_role` not in live grants → 401; grant ended mid-session → next request 401 |
| T-AZ-2 | Role switch rotates the context; into `admin`/`ceo` requires step-up |
| T-AZ-3 | Permission parity harness (when business permissions are generated): every endpoint × role is equal |
| T-AZ-4 | A seat can't grant `admin`/`ceo`; `role_conflict` pairs are refused |

### T-SEC: security
| ID | Test |
|---|---|
| T-SEC-1 | No API response or log line contains a hash, secret, token or code (snapshot scan of responses in the test suite) |
| T-SEC-2 | `iam.account_event` is append-only, including TRUNCATE |
| T-SEC-3 | A company Admin can't reset or block an account holding `admin`/`ceo` in any company |
| T-SEC-4 | After backfill, every membership has `source = legacy_backfill` (no cross-company access created) |
| T-SEC-5 | Reconciliation never creates a membership or grant except completing an approved request |

### T-REC: reconciliation
R1–R8 (03 §5), each with a seeded drift and its expected report or action.

### T-STG: staging dry runs (real data, after isolation)
1. Preflight 11 complete; outputs archived.
2. Backfill dry run on both company DBs; review the conflict list with HR and Admin.
3. Apply on staging; T-PAR-1…4 on real data.
4. Shadow for a scripted replay of 7 days of sign-in strings from `activity_log` (strings hashed).
5. Cut-over staging GPI; then the T-E2E checks.

### T-E2E: browser (Playwright, existing practice)
1. Ten people per role sign in with today's strings and see the same menus.
2. A two-company person switches company; their menus change to that company's role.
3. Roll back the company to `legacy`; the same people sign in with the same passwords.

## 4. Acceptance gate summary

| Gate | Required |
|---|---|
| Merge the migrations (step 1) | T-MIG-1…5 green; full API and web suites green; scale test green |
| Backfill production (step 2) | T-BF all green; T-STG 1–3 reviewed; conflicts decided or accepted as legacy-only |
| Shadow (step 4) | T-AUTH-7, T-PAR-4 green on staging |
| Cut-over (step 5) | 14 days of shadow clean; T-E2E 1–3 green on staging; rollback rehearsed once on staging |
| Multi-role / switching (step 6) | T-SW, T-AZ, T-SEC green; `role_conflict` seeded by decision |
