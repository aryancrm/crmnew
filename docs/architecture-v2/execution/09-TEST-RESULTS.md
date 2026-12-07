# 09 · Test results

Date: 2 Dec 2026. All tests ran on **disposable local databases only**. No shared staging or production database was
connected to. No secret appears in this report.

## 1. Environments

| Environment | What | Why |
|---|---|---|
| **E1: disposable PostgreSQL 19.0** (local, port 55439, `C:\tmp\v2pg`, trust auth, localhost only) | Three databases: `bishnoi_control`, `bishnoi_staging`, `co_749607`. Each was built by applying the **real** migrations of `origin/main` `e0b570ad` in order, one transaction per file as `db/migrate.ts` does: control 0001–0002, tenants 0001–0190. Result: **203 tables, 492 foreign keys** per company database, identical to the live counts. | Real schema, real `psql` behaviour (`\if`, `\gset`, advisory locks, lock timeouts) |
| **E2: PGlite 0.5.10** (the repository's dependency; reports PostgreSQL 18.6), in memory | The DDL bodies of 03 and 04 plus the grant backfill, on stub tables | The development environment must accept the same DDL |
| **Not available** | PostgreSQL **17.12** (staging's version): no Docker on this workstation | The SQL uses only PostgreSQL ≤ 13 features. Phase R of the guide runs the full package on a disposable `postgres:17.12` clone on the staging host. **That run is required before review sign-off.** |

### Synthetic data (E1)

It matches the verified staging shape:

- **2MG:** 127 people, 123 active, 4 inactive (ids 90–93), 13 without email (ids 100–112).
- **GPI:** 3 people, all active.
- **Registry:** 2MG = id 1, Org ID 237227, `2mginc.com` (home); GPI = id 2, Org ID 749607, `getmeds.ph`.
- **Control panel:** one control-panel login, one control session and one event.
- Fake scrypt-shaped hashes, not real.

Planted edge cases:

| Case | Data |
|---|---|
| The known collision | Seat `fin1` held by person 5; person 116's email `fin1@2mginc.com` |
| Seat with an **inactive** holder | Seat `hos9` held by inactive person 90; person 122's email `hos9@2mginc.com` |
| Second seat-vs-email shadow | Seat `p30` held by person 31; person 30's email `p30@2mginc.com` |
| Vacant seat | `tl9` |
| Cross-domain work email | 2MG person 121 at `getmeds.ph` |
| Same email in both companies | 2MG person 120 = GPI person 2 |
| Restrictions | `must_change_password` (40), `password_pending` (41), locked with 5 failed tries (42), two-step on (43) |
| The **experimental** `iam` schema | In both tenants: `account`, `role`, `account_role`, `account_login_alias`, with rows. A stand-in, since the real shape is unknown. |

Scripts used (outside the repository):

- `C:\tmp\v2pg\build.sh` builds the databases;
- `seed.sql` and `reset.sh` load and reset the test data;
- `run-tests.sh` runs the suite and writes `results.log`;
- `C:\tmp\v2-check\pglite-exec.mjs` runs the PGlite checks.

## 2. Results on E1: 48 / 48 passed

| # | Test | Result |
|---|---|---|
| T01 | Control preflight: GO | PASS |
| T02 | 2MG tenant preflight: GO; lists fin1→5/116, hos9→(none)/122, p30→31/30; inventories the experimental `iam` | PASS |
| T03 | GPI tenant preflight: GO | PASS |
| T04 | 03 without `script_sha` refused ("script_sha not given") | PASS |
| T05 | 03 on a company database refused ("must run on bishnoi_control") | PASS |
| T06 | 04 on the control database refused ("must run on a company database") | PASS |
| T07 | 07 rollback with nothing applied refused ("no ledger in this database") | PASS |
| T08 | 2MG identity-mapping dry run: **373 login strings tested, 373 same, 0 different**, PARITY OK | PASS |
| T09 | GPI identity-mapping dry run: PARITY OK | PASS |
| T10 | Cross-company digest comparison finds exactly the 1 seeded shared email. It is reported, not merged. | PASS |
| T11 | `fin1@2mginc.com` → person **5**, by legacy and by the plan; person 116 is the shadowed email owner | PASS |
| T12 | 03 applied on `bishnoi_control` | PASS |
| T13–T14 | 04 applied on 2MG and GPI | PASS |
| T15 | Validation control (applied): all 11 checks, see §3 | PASS |
| T16–T17 | Validation tenants (applied): all 9 checks | PASS |
| T18 | 03 re-run with the same file: "already applied … Nothing to do." | PASS |
| T19 | Ledger unchanged by the no-op re-run | PASS |
| T20 | 04 re-run: no-op | PASS |
| T21 | 03 from a changed file refused ("applied from a DIFFERENT file (checksum differs)") | PASS |
| T22 | Ledger update refused ("v2_migration.ledger is append-only") | PASS |
| T23 | A second runner **waited ~5 s** for the advisory lock held by another session, then finished | PASS |
| T24 | Seat alias `fin1` and email `fin1@2mginc.com` coexist; `iam.login_alias_shadowed` lists the pair | PASS |
| T25 | Session for a `staged` account refused ("account … is not active") | PASS |
| T26 | A second live account for the same company person refused (unique `company_membership_person`) | PASS |
| T27 | A cross-company membership without a verified link request refused (check constraint) | PASS |
| T28 | `truncate iam.account_event` refused ("append-only") | PASS |
| T29 | A seat granting Admin refused ("granted only by an Admin, never by a seat") | PASS |
| T30 | 07 rollback refused while `iam` holds identity rows ("holds 7 rows of identity data") | PASS |
| T31 | Validation **fails** when one person row was changed (fingerprint caught it) | PASS |
| T32 | Validation passes again after reverting the change | PASS |
| T33 | 08 rollback refused while identity links exist | PASS |
| T34–T36 | 08 on both tenants, 07 on control: rolled back | PASS |
| T37–T39 | Validation (rolled_back): `public`, person rows, control-panel auth and the experimental `iam` unchanged; schemas gone; ledger shows rollback | PASS |
| T40 | A second 08 refused ("no live apply") | PASS |
| T41 | 04 **gave up after `lock_timeout`** while another session held `person` exclusively ("canceling statement due to lock timeout") | PASS |
| T42 | After that timeout nothing was left (no `authz` schema): all or nothing | PASS |
| T43–T45 | Re-apply after rollback, on all three databases | PASS |
| T46–T48 | Validation after the re-apply | PASS |

The final ledger on `bishnoi_control` was:

```
 id |      name      |  action  | sha (first 12)
  1 | 03-CENTRAL-IAM | apply    | 37f23ed27083
  2 | 03-CENTRAL-IAM | rollback | 720a00435e14
  3 | 03-CENTRAL-IAM | apply    | 37f23ed27083
```

## 3. Validation detail (T15, control, applied)

```
 schema public unchanged (structure fingerprint)                                 | PASS
 control-panel logins, sessions and registry unchanged                           | PASS
 ledger: 03-CENTRAL-IAM last action is apply                                     | PASS
 iam.schema_marker version 1                                                     | PASS
 iam has 14 tables and 3 views                                                   | PASS
 no trigger added to any public table                                            | PASS
 one auth state per company, all legacy                                          | PASS
 nothing activated: no identities, accounts, aliases, memberships, sessions, MFA | PASS
 session guard trigger present                                                   | PASS
 account_event append-only triggers present                                      | PASS
 FKs from iam point only into iam or public.company                              | PASS
```

Tenants (T16 and T17) passed these checks:

- `public` unchanged;
- every person row unchanged;
- the experimental `iam` untouched (structure **and** data);
- ledger apply recorded;
- 9 tables and 1 view;
- 13 roles, 8 permissions, 11 role–permission rows, 1 company scope;
- **every person has exactly one live grant equal to `person.role`**, inactive people included;
- seat-sourced grants match a seat held today and are never CEO or Admin;
- nothing linked or queued.

## 4. Dry-run output on the synthetic 2MG data (05 §A)

| identities and accounts (`staged`) | memberships | active | suspended | email aliases | no email | seat aliases | must change | pending | locked | two-step |
|---|---|---|---|---|---|---|---|---|---|---|
| 127 | 127 | 123 | 4 | 114 | 13 | 12 | 1 | 1 | 1 | 1 |

§B (conflicts) listed:

- three `alias_email_seat_shadow` cases (fin1, p30: the seat holder keeps the string; hos9: the email owner keeps it, because the seat has no active holder);
- 13 `no_email`;
- 1 `password_pending`.

§E printed `fin1@2mginc.com | 5 | 116`.

## 5. Results on E2 (PGlite 0.5.10): 6 / 6 passed

```
PASS 03 DDL in one transaction on PGlite
PASS 03: 2 auth-state rows, all legacy
PASS 03: staged account cannot open a session
PASS 03: fin1 seat alias and shadowed e-mail coexist; view lists it
PASS 04 DDL + grant backfill in one transaction on PGlite
PASS 04: one live grant per person equal to person.role (inactive included)
```

## 6. Defects found and fixed during testing

| Found by | Defect | Fix |
|---|---|---|
| Code reading, before tests | The draft trigger refused an email that a seat alias shadows. That differs from legacy when the seat has no active holder (seen later in test data: hos9). | Coexistence + `iam.login_alias_shadowed` + a conflict record; parity proven by 05 |
| Code reading | Accounts would have been created `active` | New status `staged`; session trigger |
| T01 first run | `text \|\| "char"` (`pg_trigger.tgenabled`) is ambiguous in the fingerprint | `tgenabled::text` |
| T15/T37 first run | psql boolean variables were interpolated as bare `t`/`f` in SQL | `:'var'::boolean` |
| T07 first run | The rollback guard's `OR` evaluated a missing ledger table | Split into two checks |
| Packaging | Line-ending differences would change checksums across Windows and Linux | Files normalised to LF; `.gitattributes` pins `eol=lf` |
| Earlier phase | The breakpoint marker inside a comment; the event-kind pattern | Fixed in the draft and carried over |

## 7. Limitations (to close before sign-off)

1. **PostgreSQL 17.12 run pending.** Run Phase R (guide §5) on a disposable `postgres:17.12` clone and attach `~/v2iam/logs/`.
2. **The real experimental `iam` shape is unknown.** The package never references it, and the fingerprint covers whatever it contains. Phase R's 02 log records its actual objects for the later reconciliation.
3. **Synthetic data.** Parity on real data comes from Phase R's 05 run, which tests every real seat login and email.
4. **Cross-company routing (router).** It is checked by the digest comparison (any email in both companies is a conflict). The router's legacy order (domain's company first, then registry order) only matters for those conflicts, which a human decides.
5. **Application tests** (API/web suites) were not run. No application code changed, and nothing in `public` changed (fingerprints).
