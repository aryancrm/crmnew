# 12 · Unresolved questions

This document merges and de-duplicates the open questions from documents 03–09. Each question carries its source IDs.

Marks used below:

- **B**: blocks a phase of the migration strategy (document 10), which is named.
- **F**: a fact that can be checked with the read-only SQL (document 13, section named).
- **D**: a business decision for the owner (Aryan).
- **O**: an operational fact. Coolify, environment and hosting settings are not visible from the repository.

## A. Identity, sign-in and IAM

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| A1 | What is the exact shape of the staging `iam` schema: columns, constraints, seeded roles, what "blocked" means, and whether `account_login_alias` is meant to replace `seat.login`? The design names tables in `public`; staging uses `iam`. | F (§IAM-1) | Phase 2 | 04 Q4 |
| A2 | Are persons 5 and 116 in the same company database? Does 116 hold any seat with its own login, i.e. does 116 have any working login at all? Has 5 been locked out by attempts meant for 116? | F (§AUTH, §IAM-3) | Phase 3 | 03 Q1–Q3 |
| A3 | For each login-string collision, who keeps the string? The default proposal keeps today's behaviour: the seat holder keeps it and the other person gets a new alias. | D | Phase 3 | 03, 10 §Phase 3 |
| A4 | What wrote person 116's email: the 27 Nov HR-sheet script, `fillSeatLogins` assigning `fin1` later, or an older path? | F (§AUTH) | — | 03 Q6 |
| A5 | Does each person keep today's login ID for good, or move to employee IDs? | D | Phase 3 | ACCOUNTS-DESIGN decision 2 |
| A6 | Does switching role ask for the password again, at least into `admin` or `ceo`? | D | Phase 6b | 04 Q6 |
| A7 | Which role pairs are incompatible on one account? At minimum management × seller roles and hr × ceo. May the Admin or CEO hold a second role? | D | Phase 6b | 04 Q5; ACCOUNTS-DESIGN decision 4 |
| A8 | Do some people have two `person` rows today to cover two jobs? If so, should they be merged or linked? | F (§AUTHZ V6) + D | Phase 6b | 04 Q8; 09 SEC-10 |
| A9 | Is the workspace meant to restrict access, or only to choose the landing page? It is checked only at sign-in. | D | Phase 6 | 04 Q10; AUTHZ-08 |
| A10 | Should a person see notification bells for roles that are not active in the current session? | D | Phase 6 | 04 Q7 |
| A11 | Is `manager` still used on live seats, or can it be retired? | F (§AUTHZ V2/V3) | — | 04 Q9 |
| A12 | Can the unused `person.pin_hash` column be dropped? | D | Phase 7 | 09 Q9; AUTH-15 |
| A13 | Is `SECRETS_KEY` set on every live server? Two-step sign-in can't be read without it. | O | Phase 5 | 03 Q7; AUTH-17 |

## B. Authorization and separation of duties

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| B1 | Should the Admin be able to complete CEO and HR approvals by acting through their accounts? | D | Phase 6b | 04 Q2; AUTHZ-01 |
| B2 | Should one Admin be able to reset another Admin's or the CEO's password or login email? | D | — | 09 Q6; SEC-04 |
| B3 | Should Admin accounts be protected from being marked as left, as the CEO is? Should the last Admin always be protected? | D | — | 04 Q3; AUTHZ-03 |
| B4 | Should HR's seat changes that grant the Finance, Management or Dispatch role need a second approval? | D | Phase 6 | 09 Q6; SEC-03 |
| B5 | Should the three desks keep one shared password, or have one each? Whose name should a desk-screen action be recorded under? | D | — | 09 Q1–Q2; SEC-01, SEC-02 |
| B6 | Should team leads read their people's private messages when viewing as them? | D | — | 09 Q6; SEC-05 |
| B7 | Does `app.use("/api/hr/people/*")` also guard the bare list path `/api/hr/people` and the other 15 private paths? This needs a test. | F (test) | — | 04 Q1 |

## C. HR and organization

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| C1 | Sales credit: should it go to the seat holder on the order or invoice day, or to today's holder? The code does both. | D | Track B | 06 Q1; 07 Q2; HR-02, BIZ-01/02 |
| C2 | What should a person with no seat, or a rehire before being seated, see? Should they fall back to a neutral role? | D | Phase 6 | 06 Q2; HR-04, AUTHZ-02 |
| C3 | Is HR-03 happening on live, i.e. are empty accounts being turned into employee records? | F (§HR V7) | — | 06 Q3 |
| C4 | After a lead changes, which approver decides pending leave? | D | — | 06 Q4 |
| C5 | Which "position" is authoritative for payroll and government forms: `employee.position`, `seat.title` or `hr_position`? | D | Track D | 06 Q5 |
| C6 | Was the hard deletion in `hq-phase1` accepted as an exception, and does a backup of the deleted rows exist? | D + O | — | 06 Q6; HR-10, DEP-04 |
| C7 | Is anyone watching for failures of the 15-minute `projectOrg` timer? | O | — | 06 Q7 |
| C8 | Which HR model is authoritative: GPI employees inside 2MG's database ("together", `employee.company='gpi'`), or GPI's own database? | D | Phase 2 | 05 Q5; 07 Q4; MC-03 |

## D. Business modules

| # | Question | Type | Source |
|---|---|---|---|
| D1 | Should PAP stay a channel, or become a seat or flag? | D | 07 Q1 |
| D2 | Which target store is authoritative: `seat_target`, `sales_target` or `target_sheet_row`? | D | 07 Q3 |
| D3 | Should the Finance and Dispatch bells be limited by warehouse, company or shift? | D | 07 Q5 |
| D4 | Should invoices keep a copy of the buyer's name, address and TIN at issue, for BIR? | D | 07 Q7; BIZ-05 |
| D5 | Who owns the order's status changes? Six modules write them directly. | D | 07 Q8 |
| D6 | Is `finance-hub/intercompany.ts` going to be connected, and against which database? | D | 07 Q9 |
| D7 | Is GPI's BIR profile kept on the `'2mg'` row or the `'gpi'` row in `co_749607`? | F (§MC) | 05 Q6; MC-04 |
| D8 | Should the CEO demo data stay in production 2MG? | D | 05 Q9; 01 |

## E. Platform and operations

| # | Question | Type | Blocks | Source |
|---|---|---|---|---|
| E1 | How many API instances run, and can a deploy overlap two of them? | O | Phase 1 | 08 Q1; 03 Q5; PERF-11 |
| E2 | What are `DATABASE_POOL` and `max_connections`, and is a connection pooler in use? | O + F (§MC, §PERF) | Phase 1 | 05 Q3; 08 Q2 |
| E3 | Is `pg_stat_statements` enabled? It is needed to size PERF-01/03/09 and to prove "no readers" before phase 7. | O | Phase 7 | 08 Q3 |
| E4 | What is the live database's time zone? | F (§PERF) | — | 08 Q4; PERF-13 |
| E5 | Do the backups cover all three databases, and has restoring them together been tested? | O | Phase 0 | 05 Q1 |
| E6 | Is `CONTROL_DATABASE_URL` set separately? Is the app's database role a superuser and the table owner? | O + F (§SEC) | Phase 1 | 05 Q2, Q7; 09 Q3 |
| E7 | What `SECRETS_KEY`, `CHANNEL_JOBS`, bucket and `WEB_URL` does staging use? Were sessions and channel tokens neutralised after the restore? | O | **Any staging sign-in test** | 05 Q4; MC-02 |
| E8 | Should `/api/control` be public, and should its second factor come back? | D | — | 05 Q8; MC-01, SEC-07 |
| E9 | Does the proxy overwrite `X-Forwarded-For`, or add to it? | O | — | 09 Q4 |
| E10 | Is any company website on the same site as the CRM? Cross-site request protection relies on SameSite only. | O | — | 09 Q8 |
| E11 | Should the desk reshuffle run after every POST, or only on order changes? | D | — | 08 Q5; 09 Q7; PERF-01 |
| E12 | What retention applies to `activity_log`, `session` and `notification`? | D | — | 08 Q6 |
| E13 | Are all company databases structurally identical, by fingerprint and not only by count? Did any database run an edited or renumbered migration? | F (§SCHEMA Q2, Q6) | Phase 0 | 01 |
| E14 | Are the `LOGIN_DOMAIN` and `COMPANIES` settings live? | O | Phase 3 | 03 Q4 |
