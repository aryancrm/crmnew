# Bishnoi One V2 · Central IAM · Execution guide (for external review)

| | |
|---|---|
| Package | `docs/architecture-v2/execution/` (this folder). It supersedes `../10-PROPOSED-MIGRATIONS.sql`. |
| Built against | Code `origin/main` at `e0b570ad` (production line); the design in `../00`–`../09`; audit `../../database-audit/` |
| Verified environment (given) | Staging container `ec7a2420d24c`, PostgreSQL 17.12. `bishnoi_control` (no IAM). `bishnoi_staging` (2MG: 127 people, 123 active, 4 inactive, 13 without email). `co_749607` (GPI: 3 people, all active). Both company DBs hold an earlier **experimental** `iam` schema. Registry: 2MG = id 1, Org ID 237227, `2mginc.com`; GPI = id 2, Org ID 749607, `getmeds.ph`. |
| Tested | Disposable local PostgreSQL 19.0 cluster, rebuilt from the real 190 migrations (203 tables, 492 FKs), with synthetic data matching the counts above: **48/48** checks. PGlite 0.5.10: **6/6**. See `09-TEST-RESULTS.md`. **Not yet run on 17.12.** Phase R below does that on a disposable clone. |
| Approval | Nothing here may run on **shared staging** or **production** without written approval (Aryan) after review. Phase R uses a disposable clone only. |

## 1. What this package does, and does not do

**Does**

- **Control database:** creates schema `iam`, with every table empty. One `company_auth_state` row per existing company, all `legacy`.
- **Each company database:** creates schema `authz` (roles, permissions, scopes, grants, a link table, an outbox). It copies every person's **current** role into one grant, so permissions are preserved exactly. Nothing reads these yet.
- **Every database:** creates a small ledger schema `v2_migration` (append-only), recording each apply and rollback with the file's SHA-256.
- **Dry run:** shows, read-only, exactly what the later identity mapping would create, and **proves** that every known login string reaches the same person as today.

**Does not**

- change sign-in, sessions, passwords or the control panel's own login (`control_person`/`control_session` are byte-for-byte unchanged, proven by fingerprint);
- alter, insert, update or delete anything in schema `public` of any database (proven by fingerprint);
- touch the experimental company-local `iam` schema (proven by a structure + data fingerprint);
- create accounts, aliases, memberships or links (the identity-mapping **apply** is a later, separately approved phase);
- activate anyone: when accounts are created later they are `staged`, and a database trigger refuses any session for a non-active account or membership;
- merge anyone across companies: equal emails in two companies are reported as a conflict, never joined;
- deploy anything.

## 2. Files

| # | File | Database | Writes? | Purpose |
|---|---|---|---|---|
| 01 | `01-CONTROL-PREFLIGHT.sql` | `bishnoi_control` | no (read-only transaction) | GO/NO-GO, plus fingerprints `pre_public_fp`, `pre_control_auth_fp` |
| 02 | `02-TENANT-PREFLIGHT.sql` | each company DB | no | GO/NO-GO, seat-vs-email collisions, experimental `iam` inventory, plus `pre_public_fp`, `pre_person_fp`, `pre_iam_fp` |
| 03 | `03-CENTRAL-IAM.sql` | `bishnoi_control` | **yes** (new schemas only) | Schema `iam` |
| 04 | `04-TENANT-AUTHZ.sql` | each company DB | **yes** (new schemas only) | Schema `authz` + grant backfill |
| 05 | `05-IDENTITY-MAPPING-DRY-RUN.sql` | each company DB | no | Mapping plan, conflicts, resolver parity, cross-company digests |
| 06 | `06-POST-MIGRATION-VALIDATION.sql` | each | no | PASS/FAIL after apply or rollback (compares against the fingerprints) |
| 07 | `07-CONTROL-ROLLBACK.sql` | `bishnoi_control` | **yes** | Drops `iam` (guarded) |
| 08 | `08-TENANT-ROLLBACK.sql` | each company DB | **yes** | Drops `authz` (guarded) |
| 09 | `09-TEST-RESULTS.md` | — | — | Evidence |

### SHA-256 manifest (LF line endings; `.gitattributes` keeps them LF)

```
40bd66898fc507b6faf23412485690c347c6c96f540bb83f4b783a5dbb43f019  01-CONTROL-PREFLIGHT.sql
02d094ad0dd87f86da974153da0145f768dce67f17741a9a554baefba2daf1d3  02-TENANT-PREFLIGHT.sql
37f23ed270830c7c6e0b2cf22c228e06eef8506d1c388bb6a0b2e568d4b42242  03-CENTRAL-IAM.sql
f2132fed722a89ffc09ecb184621d1aa79dc6e5661ce34322a5e1aadb23b0b2c  04-TENANT-AUTHZ.sql
9d5249b2de5c10d5e14ccc5f0409047b5c5d1c9398a65078216339771c1d9a22  05-IDENTITY-MAPPING-DRY-RUN.sql
358051a1b4a8fc9520065b36be110d632e15b027b96e8f6a11bf0171b995e087  06-POST-MIGRATION-VALIDATION.sql
720a00435e14bf15f0d57a6e0ccf2c025b14809fe69e68850ebcdb135457a000  07-CONTROL-ROLLBACK.sql
bf7e96c96cb5b08391b86367cf3d005f3a13b1cdc429665964488555b758373f  08-TENANT-ROLLBACK.sql
```

## 3. Sign-in rules the package preserves (legacy, verified in code)

The company is chosen by `companies/router.ts:135-183`:

1. A typed string with `@` goes to the company having an **active** person with that email. The domain's own company is asked first (`registry.ts:291-299`). Failing that, it goes to the company whose `login_domain` is the domain.
2. A bare string goes to the company in the `org` cookie, else the home company.

The person is chosen by the company app:

1. **Normalise.** The string is trimmed and lower-cased (`app.ts:466-470`).
2. **Seat ID.** A seat ID is the whole string if it has no `@`. If it has one, the seat ID is the part before `@<this company's login_domain>`; any other domain means no seat ID (`org/service.ts:129-134`).
3. **Seat holder.** Look for an active seat with that login, held by a `holder` in force on today's Manila date, who is an active person. The earliest `starts_on` wins, then the lowest `id` (`:137-151`).
4. **Email.** Only if no seat holder is found: the person whose `lower(email)` equals the string (`app.ts:481-490`).
5. **Refusals.** An inactive person is refused. `password_pending` is refused before any password is checked (`app.ts:491-501`).

**The fin1 collision** (2MG: seat `fin1` held by person 5; personal email `fin1@2mginc.com` of person 116):

- Today `fin1@2mginc.com` signs in **person 5**. Person 116 can reach it only if the seat has no active holder.
- The plan keeps this exactly. The seat alias and the email alias **coexist**, the resolver keeps the legacy order, and the view `iam.login_alias_shadowed` and conflict `alias_email_seat_shadow` record it for a human decision.
- Effective ownership does not change. 02 lists the case, 05 §E prints it, and 05 §D proves parity for every login string.

## 4. Safety built into every writing script

| Mechanism | Detail |
|---|---|
| Database identity guard | 03 and 07 refuse anything but `bishnoi_control`. 04 and 08 refuse anything without `public.person` or with control tables. |
| Single runner | `pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0))`, a session lock released on exit, including on error. A second runner waits (test T23). |
| Checksum ledger | `v2_migration.ledger(name, action, sha256, at, by_role)`, append-only (update and delete refused by trigger). Same file again = "Nothing to do" (no-op). A different file while applied = refused (T21). |
| All or nothing | All DDL and the grant backfill run in **one** transaction. On any error psql stops (`ON_ERROR_STOP`) and nothing is left (T41/T42). |
| No queueing behind live traffic | `lock_timeout = 5s`, `statement_timeout = 120s`. The new FKs from `authz` to `public.person`/`seat`/`channel`/`area`/`org_unit` take a brief SHARE ROW EXCLUSIVE lock, and give up instead of waiting. |
| Schema guards | Never builds over an `iam`/`authz` it did not make (marker table + ledger). Rollbacks refuse if data from a later phase exists, or anything outside the schema depends on it. |
| Validation by fingerprint | `public` structure, control-panel login and session rows, every person row (IDs, roles, active, hash digests, restrictions) and the experimental `iam` (structure and data) are compared before and after (06). |

## 5. Phase R: rehearsal on a disposable PostgreSQL 17.12 clone (no shared database is changed)

Everything below runs **on the staging host**, against a throwaway container with no network. The only contact with
the shared staging container `ec7a2420d24c` is a read-only `pg_dump`. No credentials are typed or printed: the dump
uses the container's own `POSTGRES_USER` environment variable, and the rehearsal container uses local trust inside
itself.

### R0. Copy and verify the package (from a workstation with the repository)

```bash
cd docs/architecture-v2/execution
sha256sum 0*.sql                                   # must equal the manifest in §2
ssh <staging-ssh-alias> 'mkdir -p ~/v2iam/package ~/v2iam/logs'
scp 0*.sql 00-EXECUTION-GUIDE.md <staging-ssh-alias>:~/v2iam/package/
```

### R1. On the staging host: verify, start the disposable server, clone the three databases

```bash
ssh <staging-ssh-alias>
cd ~/v2iam/package
cat > SHA256SUMS <<'EOF'
40bd66898fc507b6faf23412485690c347c6c96f540bb83f4b783a5dbb43f019  01-CONTROL-PREFLIGHT.sql
02d094ad0dd87f86da974153da0145f768dce67f17741a9a554baefba2daf1d3  02-TENANT-PREFLIGHT.sql
37f23ed270830c7c6e0b2cf22c228e06eef8506d1c388bb6a0b2e568d4b42242  03-CENTRAL-IAM.sql
f2132fed722a89ffc09ecb184621d1aa79dc6e5661ce34322a5e1aadb23b0b2c  04-TENANT-AUTHZ.sql
9d5249b2de5c10d5e14ccc5f0409047b5c5d1c9398a65078216339771c1d9a22  05-IDENTITY-MAPPING-DRY-RUN.sql
358051a1b4a8fc9520065b36be110d632e15b027b96e8f6a11bf0171b995e087  06-POST-MIGRATION-VALIDATION.sql
720a00435e14bf15f0d57a6e0ccf2c025b14809fe69e68850ebcdb135457a000  07-CONTROL-ROLLBACK.sql
bf7e96c96cb5b08391b86367cf3d005f3a13b1cdc429665964488555b758373f  08-TENANT-ROLLBACK.sql
EOF
sha256sum -c SHA256SUMS                            # every line must say OK

SRC=ec7a2420d24c                                   # shared staging: READ ONLY in phase R
T=v2iam-rehearsal
docker run -d --name "$T" --network none \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17.12
until docker exec "$T" pg_isready -U postgres -q; do sleep 1; done
docker exec "$T" psql -X -U postgres -Atc "select version()"     # expect PostgreSQL 17.12

for db in bishnoi_control bishnoi_staging co_749607; do
  docker exec "$T" createdb -U postgres "$db"
  docker exec "$SRC" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$1" -Fc --no-owner --no-privileges' _ "$db" \
    | docker exec -i "$T" pg_restore -U postgres -d "$db" --no-owner --no-privileges --exit-on-error
done
docker exec "$T" mkdir -p /v2iam && docker cp ~/v2iam/package/. "$T":/v2iam/
```

### R2. Helpers (paste once per shell)

```bash
cd ~/v2iam
# read-only scripts
q() { local db=$1 f=$2; shift 2; docker exec -i "$T" psql -X -U postgres -d "$db" -v ON_ERROR_STOP=1 "$@" -f "/v2iam/$f"; }
# writing scripts: pass the file's checksum for the ledger
m() { local db=$1 f=$2; shift 2; q "$db" "$f" -v script_sha="$(sha256sum "package/$f" | cut -d' ' -f1)" "$@"; }
# turn "pre_x=value" lines into psql -v arguments
vars() { grep -E '^pre_[a-z_]+=[0-9a-f]{32}$' "$1" | sed 's/^/-v /' | tr '\n' ' '; }
```

### R3. Preflight (read-only). Each must end with `GO`.

```bash
q bishnoi_control 01-CONTROL-PREFLIGHT.sql                     | tee logs/01-control.log
q bishnoi_staging 02-TENANT-PREFLIGHT.sql -v dom=2mginc.com    | tee logs/02-2mg.log
q co_749607       02-TENANT-PREFLIGHT.sql -v dom=getmeds.ph    | tee logs/02-gpi.log
```

Expected:

- 2MG: persons 127, active 123, inactive 4, no_email 13.
- GPI: persons 3, active 3.
- The collision table on 2MG lists `fin1` → `signs_in_today` 5, email owner 116.
- The experimental `iam` objects are listed.

### R4. Identity-mapping dry run (read-only). Each must end with `PARITY OK`.

```bash
q bishnoi_staging 05-IDENTITY-MAPPING-DRY-RUN.sql -v dom=2mginc.com -v org_id=237227 | tee logs/05-2mg.log
q co_749607       05-IDENTITY-MAPPING-DRY-RUN.sql -v dom=getmeds.ph -v org_id=749607 | tee logs/05-gpi.log
# Cross-company: equal email digests = conflict for a human decision, NEVER a merge
comm -12 <(grep '^xco|' logs/05-2mg.log | cut -d'|' -f5 | sort -u) \
         <(grep '^xco|' logs/05-gpi.log | cut -d'|' -f5 | sort -u)  | tee logs/05-cross-company.txt
grep -F -f logs/05-cross-company.txt logs/05-2mg.log logs/05-gpi.log | cut -d'|' -f1-4   # which person ids
```

### R5. Apply (writes only to the disposable clone)

```bash
m bishnoi_control 03-CENTRAL-IAM.sql   | tee logs/03-control.log
m bishnoi_staging 04-TENANT-AUTHZ.sql  | tee logs/04-2mg.log
m co_749607       04-TENANT-AUTHZ.sql  | tee logs/04-gpi.log
```

### R6. Validate. Each must end with `VALIDATION: PASS`.

```bash
q bishnoi_control 06-POST-MIGRATION-VALIDATION.sql -v target=control -v state=applied $(vars logs/01-control.log) | tee logs/06-control.log
q bishnoi_staging 06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-2mg.log)     | tee logs/06-2mg.log
q co_749607       06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-gpi.log)     | tee logs/06-gpi.log
```

### R7. Re-run safety (must print "Nothing to do")

```bash
m bishnoi_control 03-CENTRAL-IAM.sql
m bishnoi_staging 04-TENANT-AUTHZ.sql
```

### R8. Rollback rehearsal, then validate, then re-apply and validate again

```bash
m bishnoi_staging 08-TENANT-ROLLBACK.sql
m co_749607       08-TENANT-ROLLBACK.sql
m bishnoi_control 07-CONTROL-ROLLBACK.sql
q bishnoi_control 06-POST-MIGRATION-VALIDATION.sql -v target=control -v state=rolled_back $(vars logs/01-control.log)
q bishnoi_staging 06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=rolled_back $(vars logs/02-2mg.log)
q co_749607       06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=rolled_back $(vars logs/02-gpi.log)
# R5 and R6 again: must pass again
```

### R9. Destroy the clone (it holds copies of password hashes)

```bash
docker rm -fv "$T"
```

Keep `~/v2iam/logs/`. They contain counts, person IDs, seat logins and digests only. They hold no emails, names or
hashes. Send them for review.

## 6. Phase S: shared staging `ec7a2420d24c` (ONLY after written approval of Phase R's logs)

Before starting:

1. Take a fresh backup of all three databases (the team's Coolify backup, or the `pg_dump -Fc` from R1 kept as files).
2. Announce a quiet window.

The helper connects with the container's own user:

```bash
T=ec7a2420d24c
docker exec "$T" mkdir -p /v2iam && docker cp ~/v2iam/package/. "$T":/v2iam/
q() { local db=$1 f=$2; shift 2
      docker exec -i "$T" sh -c 'db=$1; f=$2; shift 2; psql -X -U "$POSTGRES_USER" -d "$db" -v ON_ERROR_STOP=1 "$@" -f "$f"' _ "$db" "/v2iam/$f" "$@"; }
m() { local db=$1 f=$2; shift 2; q "$db" "$f" -v script_sha="$(sha256sum "$HOME/v2iam/package/$f" | cut -d' ' -f1)" "$@"; }
```

Then run R3, R4, R5 and R6 in that order, stopping at the first non-GO, non-PASS or non-zero exit. Do **not** run R8 on
shared staging unless a rollback is decided. After the run, remove the copied scripts:
`docker exec "$T" rm -rf /v2iam`.

**Production** (`postgres` for 2MG, `co_749607`, `bishnoi_control`) is out of scope. It follows the same steps only
after staging has run with no issue for an agreed period, plus a backup and Aryan's word.

## 7. Stop rules

| Symptom | Action |
|---|---|
| A preflight says NO-GO | Stop. Send the log. |
| Dry run `PARITY FAILED` | Stop. Section D lists digests of the differing strings; nothing was written. |
| `lock timeout` on 04 | Nothing was written. Re-run in a quieter minute. |
| `DIFFERENT file` | Someone changed a script. Verify `sha256sum -c SHA256SUMS`; never edit a script on the server. |
| `VALIDATION: FAIL` | Run the matching rollback (07/08), then 06 with `state=rolled_back`, and report. |
| Any doubt | Stop. Everything written is additive and rollback-guarded. |

## 8. After this package (not included; each needs its own approval)

1. Humans decide each conflict from 05 §B/§F: the fin1-type shadows, the cross-company emails, and people without email.
2. The identity-mapping **apply**: an application job writing `iam.identity`/`account` (`staged`), aliases and memberships, plus `authz.identity_link`. Idempotent, and run per company.
3. Shadow sign-in, activation and cut-over per company (`../06-MIGRATION-PLAN.md` steps 3–5).
4. Reconciling the **experimental** company-local `iam` schema: compare it with the new structures, then retire it by
   explicit decision (rename or drop) after a backup. This package never touches it.
5. Adopting these scripts into the app's migration folders, once `db/migrate.ts` itself has a lock and checksums
   (audit DEP-17). The `v2_migration.ledger` and the schema markers let the app recognise them as already applied.
