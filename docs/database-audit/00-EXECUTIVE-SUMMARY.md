# Bishnoi One · Database architecture audit · Executive summary

| | |
|---|---|
| Audited code | `origin/main` at **`e0b570ad3ffd0374dfda7c37f5cbe39d76db7ec5`** (production line; 190 migrations). Exported read-only to a scratch folder. |
| Documents written on | branch `hr` at `635b68e4e2fe580e96417bce06d0321d6b94ae52`. That branch is 2 migrations behind main (`0189_bigint_money`, `0190_finance_automations`), so main was audited instead. |
| Date | 2 Dec 2026 |
| Method | Static reading of every migration, the API (`apps/api/src`, about 100k lines), the scripts and the web client. The schema was rebuilt by replaying the 190 migrations' SQL text. No database was opened, nothing was run, no source was changed. |
| Live state | Taken from the brief only (**Observed**). Every fact that needs the live database has a query in document 13. |

## Evidence labels used throughout

- **Verified**: read in the code at the commit above, with `file:line`.
- **Observed**: stated in the brief about production or staging (backups, restores, the `iam` schema, the 203/492 counts).
- **Proposed**: documents 10 and 11 only.
- **Assumption / Unverified**: marked where used. Each has a query in 13 or a question in 12.

## The system in numbers (Verified; reconciled with the Observed counts)

| | |
|---|---|
| Tables per company database (`public`) | **203**, matching live. The rebuild has 2,344 columns, of which 160 are identity columns. |
| Foreign keys | **492**, matching live. 491 are `NO ACTION`, 1 is `SET NULL`, **none cascade**. |
| FKs pointing at `person` | 256, from 143 tables |
| FKs pointing at `employee` | 0 |
| FKs pointing at `seat` | 19 |
| FKs with no supporting index | **311** of 492 (doc 02 App. A) |
| Check constraints / explicit indexes / views / functions / triggers | 389 / 239 / 4 / 20 / 9 |
| Tables defined in Drizzle | 4 of 203. Everything else is raw SQL; about 2,146 `rows<T>` calls assert their own types. |
| Role checks in the API | 436 `me.role` reads, 286 `allow()` calls, 163 role literals, 102 SQL lines filtering on a role, role logic inside 2 trigger functions |
| `iam` schema in the repository | **None, on any branch.** The staging `iam.*` objects are Observed / Unverified. |

## The ten findings that matter most

| # | Finding | Severity | Docs |
|---|---|---|---|
| 1 | **Sign-in strings are not unique.** A seat's login (`fin1`) and a person's email (`fin1@2mginc.com`) share one space with no database rule. The seat silently wins. **`fin1@2mginc.com` resolves to person 5**, the seat holder in force today. Person 116 can never sign in with it while person 5 holds the seat. Wrong passwords meant for 116 lock out and are logged against person 5. The Admin's reset screen can show 116 a login that signs in someone else. | High | 03 §9, AUTH-01/02/04/05, SEC-08 |
| 2 | **One `person` row has three owners.** Identity (HR), credentials (Admin) and the job are all on one row. The job part (`role`, `title`, `channel_id`, `area_id`, `reports_to`) is copied from the seat tree by `projectOrg` every 15 minutes and on each chart change, yet read as truth in 66 recursive queries. HR edits to `title` are overwritten. People with no seat keep stale role, area and boss, and with them their access. | High | 06 HR-01/04, 04 AUTHZ-02, 07 §1 |
| 3 | **Single role per person is built into code and data.** The role is a CHECK list repeated across migrations on `person.role` and `seat.module`, read through `me.role`, and is the basis of separation of duties: placer vs approver, HR asks vs CEO approves. Allowing a *union* of roles would quietly widen access. Only a **session-scoped active role**, plus data-level SoD rules, is safe. | High | 04 §7, DEP-06 |
| 4 | **Sales credit is not a historical fact.** Two different rules (a trigger and a start-up backfill) pick an order's seat. Most reports credit **today's** seat holder, so moving a person re-states closed months. Invoices don't copy the buyer's name, address or TIN when issued, which is a BIR risk. | High | 06 HR-02, 07 BIZ-01/02/05 |
| 5 | **Shared desk password and wrong attribution.** One password opens the Management, Finance and Dispatch screens, and the caller picks which. Their actions are recorded against the assigned person or the lead seat, not the human who acted. | High | 09 SEC-01/02, 04 AUTHZ-04 |
| 6 | **Concentrated power with no second approval.** HR alone can grant Finance or Management by seating someone, including themselves. An Admin can reset the CEO's or another Admin's password or email and act as them. Since 1 Dec the Admin reads pay records while only viewing. Nothing protects the last Admin from being marked as left. | High / Medium | 09 SEC-03/04, 04 AUTHZ-01/03 |
| 7 | **Control panel is a master key.** It is on the public site, password-only (the second factor was removed), can reset any company's Admin, shows the new password in its reply, and prints its setup key in the server log. | High | 05 MC-01, 09 SEC-07 |
| 8 | **Staging may touch production systems.** The restored databases hold sealed channel tokens, mailbox credentials, sessions and file keys. If staging shares `SECRETS_KEY` or the bucket, or doesn't set `CHANNEL_JOBS=off`, it can read real mailboxes and pages and production files. | High (conditional) | 05 MC-02 |
| 9 | **Request path does heavy, deadlock-prone work.** Every successful POST reshuffles all desk queues, taking row locks in opposite orders in two functions, with no deadlock retry. Each company has a 10-connection pool with no statement or idle timeouts. All jobs and counters assume a single process. | High / Medium | 08 PERF-01/02/06/11 |
| 10 | **Schema hygiene.** 311 FKs have no index. Ledger accounts are linked by **name text**. 26 money columns are still `integer`. The migration runner has no lock and no checksum, after four manual renumberings. Recursive trees have no cycle guard. HR's API silently re-tags GPI employees as 2MG. | Medium | 02 DEP-01/09/08/17/03, 05 MC-03/08 |

Good practice found and worth keeping:

- no cascading deletes;
- gapless document numbers assigned inside the transaction;
- a database check that stock never goes below zero;
- no unsafe SQL (52 `sql.raw` uses, all from constants);
- hashed session tokens scoped to their company database;
- an append-only trigger on `activity_log`;
- integrity checks and a 130-person scale test.

## Readiness for the overhaul

| Domain split | Feasible now? | Precondition |
|---|---|---|
| Identity (`person` kept) | Yes | Move job copies behind a view before dropping them |
| IAM (`iam` schema) | Yes. Started on staging | One-way sync trigger to stop credential drift; collision decisions; shadow sign-in |
| Organization / HR | Partly | Seat history table; holder-overlap constraint, after cleaning existing overlaps |
| CRM, Finance, Inventory, Dispatch, Regulatory | Logical ownership yes; physical schema move **no** | About 1,040 unqualified raw SQL statements; only 4 typed tables |
| Audit | Yes | Add role and account to `activity_log`; block TRUNCATE; give it a separate owner |
| Integrations, Analytics | Yes, as read models | Frozen attribution first (finding 4) |

**Recommended path** (document 10): verify, platform safety, IAM shadow sync, login aliases with human collision
decisions, shadow sign-in, per-company cut-over behind a flag, seat grants with session role, multi-role, then contract.
Indexes, snapshots, security quick wins, org history and money types run as parallel tracks.

Every phase keeps the following and has a way back until the final contract step:

- existing person and employee IDs;
- password hashes, byte for byte;
- every login string's current owner;
- each person's effective role.

## Do first (no schema change needed)

1. Run document 13 §IAM, §AUTH and §SCHEMA Q6 on staging, then production, read-only.
2. Confirm staging isolation (E7 in document 12) before anyone signs in on staging.
3. Answer the blocking decisions in document 12: A3, A5, A7, B1, C1 and C8.
4. Put a second factor back on the control panel, and stop echoing new passwords.

## Document map

| Doc | Contents |
|---|---|
| 01 | Full rebuilt schema: every table, column, constraint and index; how migrations run |
| 02 | FK dependency map, ERDs, cycles, cascade risk, unindexed FKs, normalisation |
| 03 | Sign-in lifecycle, sequence diagrams, the `fin1` collision |
| 04 | Roles, `allow()`, scopes, approvals, multi-role readiness (M1–M27) |
| 05 | Multi-company registry, routing, pools, isolation, identifier scope |
| 06 | Org units, seats, holders, employees, projection, attribution, responsibility matrix |
| 07 | Business modules × identity/org dependencies |
| 08 | Backend structure and performance |
| 09 | Security and integrity |
| 10 | Phased, backward-compatible migration strategy |
| 11 | Proposed target architecture (IAM DDL, login resolution, org history, snapshots) |
| 12 | Unresolved questions, de-duplicated and marked |
| 13 | All read-only verification SQL |
| DATABASE-AUDIT-COMPLETE | Everything above in one file, for an external architect |
