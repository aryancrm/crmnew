# 03 · Identity mapping: global identities ↔ company-local `person.id`

## 1. The mapping

```mermaid
flowchart LR
  I[iam.identity<br/>uuid] --1:0..1--> A[iam.account<br/>uuid]
  A --1:n--> M[iam.company_membership<br/>company_id + company_person_id]
  M -. by value, no FK .-> P1[(company A: person.id 5)]
  M -. by value, no FK .-> P2[(company B: person.id 31)]
  P1 --> L1[authz.identity_link<br/>person_id 5 → identity, account, membership]
  P2 --> L2[authz.identity_link<br/>person_id 31 → …]
```

The same human has **one** identity and **one** account. In each company they work for, they are **one** local
`person`, with that company's own `person.id`. IDs are never renumbered and never shared across companies.

## 2. Invariants

Each invariant is enforced by the database where both facts are in one database, and checked by reconciliation where
they are not.

| # | Invariant | Enforced by |
|---|---|---|
| M1 | An identity has at most one account | `unique(account.identity_id)`, central |
| M2 | An account has at most one live membership per company | Partial unique index, central |
| M3 | A local person belongs to at most one live account | Partial unique `(company_id, company_person_id)` central; unique `identity_link.account_id` local |
| M4 | Every live membership has exactly one active `identity_link` with the same IDs in that company | **Reconciliation R1/R2** |
| M5 | Every active `identity_link` has a live central membership | **Reconciliation R3** |
| M6 | `company_person_id` exists in that company's `person` | **R4**, plus the local FK on `identity_link.person_id` |
| M7 | A seat alias's `company_seat_id` exists, is active and has `login` = alias | **R5** |
| M8 | Membership `ended` ⇔ the person has left (`employee.status` / `person.active`) or is unlinked | **R6** (reported, never auto-fixed in either direction) |
| M9 | No membership is created from equal emails alone | Process: the backfill's only membership source is "this person row lives in this company DB" (06 step 2) |

## 3. How a mapping comes into being

| Path | Central writes | Local writes | Order and atomicity |
|---|---|---|---|
| **Legacy backfill** (06 step 2) | identity, account (same hash), email alias (verified `legacy_backfill`), username/seat aliases, membership `legacy_backfill` | `identity_link` | Central first (one transaction per person). Then local (one transaction per batch). Idempotent on `(company_id, company_person_id)`. |
| **New employee** (HR adds person; after cut-over) | account `pending` + identity, unverified email alias, membership `invited` | `person` + `identity_link` (same local transaction as `person`) | Local `person` first. The outbox `person.email_requested` asks the centre to create a pending account, or **suggest** an existing account by verified email. Even then it only opens a link request that the person must prove. It never attaches automatically. |
| **First Admin of a new company** (`registry.add`) | identity, account, alias, membership `company_created` | person, identity_link, account_role `admin` | One control transaction plus one company transaction, run by the same code path. Failure of the second marks the company `broken` (existing `registry` behaviour) and a reconciliation run completes or reports it. |
| **Verified link** (person already has an account, joins or is found in another company) | `account_link_request` → `approved` → membership `verified_link` | `identity_link` | See §4 |
| **Merge** (one human, two accounts) | Request `merge_accounts` → target identity `merged`; target's memberships re-pointed to the surviving account; target account `closed` | Each affected company's `identity_link.account_id` and `identity_id` updated | Central transaction, then local updates per company. The local business data is untouched, because it is keyed by `person.id`. |

## 4. Cross-database coordination (no distributed transactions)

There is no two-phase commit. The pattern is **central first, local follows, reconciliation repairs**:

1. Write the central rows in one transaction, with the status that makes them harmless if the local write never
   happens. For a link, the membership is created only when the local `identity_link` is written. Until then the
   request stays `approved`, and nobody can enter the company.
2. Write the local rows in one transaction, with `central_event_id`.
3. Mark the central side complete: request `applied`, plus an event.
4. If step 2 or 3 fails, the next reconciliation run finds the half-done state (R1/R7) and either completes it (both
   sides agree on the IDs) or reports it as a conflict (they disagree).

For local → central facts (§2.7 of document 02), the outbox gives the same guarantee in the other direction.

## 5. Reconciliation

> **Implemented (phase 2, 2 Dec 2026)** in `apps/api/src/iam/reconcile.ts` as R1–R7:
> - R1–R6 as below.
> - **R7** replaces R8: it checks that the central account still matches the person (password and restrictions), and blocks the person if not. There are no central sessions yet to revoke.
>
> Reconciliation runs on command (`iam-backfill reconcile`), not on the 15-minute tick. Wiring it to the tick is cut-over work.

The job `iam/reconcile.ts` (new) runs per company every 15 minutes, beside the existing `projectOrg` tick in
`companies/start.ts:138`. It also runs on demand from Admin → Data checks. Each run writes an `iam.migration_run`
(`mode = 'reconcile'`).

| Check | Compares | Action |
|---|---|---|
| R1 | Central live memberships of company C vs C's active `identity_link` | If the membership is missing locally and the request is `approved`, **complete** it. Otherwise report. |
| R2 | Same pair; IDs differ (account, identity or membership) | Report only (`staging_iam_mismatch` / new kind) |
| R3 | Local active link with no live central membership | Report. After 2 consecutive runs, mark the link `unlinked` (local) **only if** the central event says the membership ended. |
| R4 | `company_person_id` not in C's `person` | Report (never auto-delete) |
| R5 | Seat alias vs C's `seat` (exists, active, same login) | Report. The seat alias is ended only by an outbox `seat.login_changed`, never by the checker. |
| R6 | Membership status vs `person.active` / `employee.status` | Report (HR decides; 08 §3) |
| R7 | Outbox rows undelivered > 1 hour | Alert |
| R8 | Central session whose active membership ended | Revoke the session (safe direction) |

All checks are reads plus inserts into `credential_migration_conflict` (de-duplicated), except two:

- R1 completion only re-applies an already approved decision;
- R8 only revokes, which narrows access.

**Reconciliation never grants access.**

They also feed `checks/integrity.ts`, which is Admin → Data checks (audit 01 rule "keep both green").

## 6. Leavers, returners and transfers

| Event | Employment (HR) | Membership (central) | Account (central) | Sessions |
|---|---|---|---|---|
| Leaves company A, also works for B | `employee.status = separated` in A | A: `ended` (outbox `person.left`) | unchanged | A-context sessions revoked; B continues |
| Leaves the only company | separated | `ended` | stays `active`, with no membership: they can sign in but have nowhere to go, and the UI says so. The Admin may `close` the account. | all revoked |
| Returns to A | re-activated | new membership by an Admin-confirmed `company_invite` | unchanged | — |
| Moves seat in A | unchanged | unchanged | unchanged | Seat grants change locally (`account_role`); seat aliases follow the seat (D6) |
| Moves from 2MG to GPI (separate DBs) | separated in A; joined in B (new `person.id` in B) | A ended; B `verified_link` or `company_invite` + link | unchanged: same login and password | — |

## 7. The two "GPI" models

Audit MC-03/C8 raised a question: GPI people inside 2MG's database (`employee.company='gpi'`) versus GPI's own database
`co_749607`. Memberships are per **database**. A GPI employee inside 2MG's database is a member of the 2MG
company *database*. Their employer tag stays in `employee.company` (HR's fact). This design doesn't decide the
business question, and it supports both.
