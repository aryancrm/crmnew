# Phase 2 · Identity backfill · Execution guide (for review)

| | |
|---|---|
| Scope | Step 2 of `../06-MIGRATION-PLAN.md`: central identities, **staged** accounts, login aliases, company memberships and company identity links, from today's data. |
| Code | `apps/api/src/iam/` (job), `apps/api/scripts/iam-backfill.ts` (command), on branch `hr` |
| SQL | `10-BACKFILL-CONTROL.sql`, `11-BACKFILL-TENANT.sql` (support schema), `12-BACKFILL-VALIDATION.sql`, `13-BACKFILL-ROLLBACK-VALIDATION.sql`. Phase 1 files 01–08 are **unchanged** (same checksums). |
| Prerequisite | Phase 1 rehearsal state (`00-EXECUTION-GUIDE.md` R1–R6) in the disposable container `v2iam-rehearsal`: PostgreSQL 17.12, `NetworkMode=none`, no published ports. The job runs **inside** it (§3). |
| Never | Shared staging `ec7a2420d24c` or production. The job refuses any database without a hand-made environment marker (§3), and no marker may ever be made there. |
| Results | `15-BACKFILL-RESULTS.md` |

## 1. What the job does and does not do

**Does**

- **One central identity and one account per company person,** with the person ID kept unchanged. The account status is **`staged`**. The password hash is copied byte for byte, along with must-change, password-pending, failed tries and the lock-out time.
- **One membership per company person.** It is `active`, or `suspended` if the person is inactive today.
- **Email aliases.** Each email alias goes to the person the **legacy router** reaches with that email. A seat alias belongs to its seat and signs in whoever holds the seat today, resolved in the company's own database.
- **`authz.identity_link`** in each company database, after the central rows are committed.
- **Two-step factors, when confirmed.** Each is checked first: its key must open with `SECRETS_KEY`, must belong to the person, and its recovery codes must have the stored form. It keeps the binding `legacy:<Org ID>:<person>`, so existing apps and codes keep working. Setups started but never confirmed are listed separately.
- **Provenance** (which run made which row) and durable, sanitised run evidence in `v2_migration`. This survives `07`/`08`.
- **Conflicts** go to `iam.credential_migration_conflict`. **Activation blocks** go to `v2_migration.iam_activation_block`. While a person has an open block, the database refuses to make their account active.

**Never**

- activate an account;
- change `auth_source` (every company stays `legacy`);
- touch schema `public`, the experimental company-local `iam`, the control panel, roles or grants;
- merge two people because their emails match;
- write during a dry run (read-only transactions);
- print emails, names, hashes, two-step keys or recovery codes.

## 2. Safety

| Requirement | How |
|---|---|
| Dry run strictly read-only | Every read is inside `SET TRANSACTION READ ONLY`. Tests prove whole-database fingerprints are unchanged. |
| Explicit authorisation | `--environment=<label>` from an allow-list (`v2iam-rehearsal`, `local-disposable`, `test-*`), **plus** the environment variable `IAM_BACKFILL_AUTHORIZED=<same label>`, **plus** the label marked disposable and allowed in `bishnoi_control`'s `v2_migration.environment`, **plus** `--confirm-database=<the company database's real name>`. Refused under `NODE_ENV=production`. |
| Reviewed plan only | `apply` needs `--plan-digest` from the dry run. Any change to the data since then means a different digest, and the apply is refused. |
| Changes during apply | Each batch locks its person rows (`FOR SHARE`), re-reads the company and compares each person's digest. A changed person is not written; they get an activation block `source_changed`. |
| Concurrency | One running apply per company: a unique index on `iam.migration_run`. Advisory transaction locks per company on both databases. The schema scripts keep their session locks. |
| Idempotency | Every id is derived from (Org ID, person ID), using `src/iam/ids.ts`, and every insert does nothing if the row exists. A second apply creates 0 rows. A re-apply after rollback recreates the same ids. |
| Cross-database writes | Per batch: central rows commit first, then the company links. A stop in between is completed either by `apply --resume=<run>` or by `reconcile --apply`, which writes only links already decided and only for unchanged people. |
| Rollback | By provenance, one run of one company. Refused if any account is no longer staged, or has a session, a sign-in ticket or a link request. Anything another company uses is kept. Evidence can't be deleted (triggers). |

## 3. PostgreSQL 17.12 rehearsal inside the existing `v2iam-rehearsal` container

The rules for this rehearsal:

- **The container keeps `NetworkMode=none` and no published ports throughout.** Nothing is attached to it; no sidecar shares its network.
- The job runs **inside** it, with a Node runtime and the code copied in by `docker cp`. It connects to PostgreSQL over the container's own loopback.
- **Shared staging `ec7a2420d24c` is not contacted at all** in this phase.
- **Production is never involved.**
- No credential appears on a command line or in a log.

### B0. Confirm the container and its isolation (on the staging host)

```bash
ssh <staging-ssh-alias>
cd ~/v2iam && mkdir -p logs package build
T=v2iam-rehearsal
docker inspect -f 'image={{.Config.Image}} network={{.HostConfig.NetworkMode}} published={{json .HostConfig.PortBindings}} ports={{json .NetworkSettings.Ports}} state={{.State.Status}}' "$T"
#   expect: image=postgres:17.12 network=none published={} ports={} state=running   (stop here if anything differs)
docker exec "$T" sh -c 'ls /sys/class/net'                                   # expect: lo   (only the loopback)
docker exec "$T" psql -X -U postgres -Atc "select version()"                 # expect: PostgreSQL 17.12 ...
docker exec "$T" psql -X -U postgres -d bishnoi_control -Atc \
  "select name, action from v2_migration.ledger order by id"                 # expect: 03-CENTRAL-IAM apply (plus its R8 history)
```

If the container no longer exists, rebuild it with `00-EXECUTION-GUIDE.md` R1 to R6 first.

### B1. Transfer (from a workstation with the repository)

```bash
git fetch origin hr
COMMIT=$(git rev-parse origin/hr)            # the pushed, reviewed hr commit
git archive --format=tar.gz -o v2iam-phase2-src.tgz "$COMMIT"
sha256sum v2iam-phase2-src.tgz | tee v2iam-phase2-src.tgz.sha256
scp v2iam-phase2-src.tgz v2iam-phase2-src.tgz.sha256 docs/architecture-v2/execution/1[0-3]-*.sql <staging-ssh-alias>:~/v2iam/package/
echo "$COMMIT"                               # note it for B4
```

### B2. On the host: verify, prepare the runtime, copy it into the container

The runtime is prepared in a throwaway Node container. It needs the internet once, for packages, and has no access to any database. Only the result goes into the rehearsal container, by `docker cp`. That changes nothing about its network.

```bash
cd ~/v2iam
( cd package && sha256sum -c v2iam-phase2-src.tgz.sha256 )
cat >> package/SHA256SUMS <<'SUMS'
7b9dc0cdee9f0eb49b210289a7dfb9e69cb397f01b135e5bd7fe74fd7f5d789a  10-BACKFILL-CONTROL.sql
24c35391df04dd9512a6fa93dfa60ac173edc8e69274c3d2595e5ff128f59447  11-BACKFILL-TENANT.sql
7cddf5e4596dbffc2ba93541a630f597704a867095da9198230b95dae7518fd3  12-BACKFILL-VALIDATION.sql
55783498913eaafef5f4c1f75d45835e4db7cd16dc1b5477344b6e2c8a1a7a0b  13-BACKFILL-ROLLBACK-VALIDATION.sql
SUMS
( cd package && sha256sum -c SHA256SUMS )        # every line OK (01-08 unchanged from Phase 1)

rm -rf build && mkdir build && tar -xzf package/v2iam-phase2-src.tgz -C build
# The runtime must match the container's C library. postgres:17.12-alpine is musl, so use node:24-alpine.
# (Corrected 2 Dec 2026 after the 17.12 rehearsal: node:24-bookworm is glibc and won't run in Alpine.)
# For a Debian-based postgres:17.12, use node:24-bookworm instead.
docker exec "$T" sh -c 'cat /etc/alpine-release 2>/dev/null || echo debian; uname -m; ls /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 2>&1'
docker run --rm -v ~/v2iam/build:/app -w /app node:24-alpine sh -c \
  'corepack enable && pnpm install --frozen-lockfile --filter "@2mg/api..." && cp "$(command -v node)" /app/node-bin'
# The build container wrote the files as root, some unreadable by your user, and docker cp would stop half-way.
docker run --rm -v ~/v2iam/build:/app node:24-alpine chown -R "$(id -u):$(id -g)" /app

docker exec "$T" mkdir -p /v2iam/app
docker cp ~/v2iam/build/. "$T":/v2iam/app/
# The copy must be complete (the same number of files and links on both sides):
echo "host=$(cd ~/v2iam/build && find . \( -type f -o -type l \) | wc -l)"
docker exec "$T" sh -c 'cd /v2iam/app && find . \( -type f -o -type l \) | wc -l'
docker cp ~/v2iam/package/. "$T":/v2iam/                    # 10-13 beside Phase 1's 01-08
docker exec "$T" /v2iam/app/node-bin --version              # expect v24.x: the runtime works inside postgres:17.12
```

Then paste the helpers `q`, `m` and `vars` from `00-EXECUTION-GUIDE.md` R2. They run `psql` inside `$T` via `docker exec`.

### B3. Support schema, and Phase 1 validation unchanged

```bash
m bishnoi_control 10-BACKFILL-CONTROL.sql | tee logs/10.log
m bishnoi_staging 11-BACKFILL-TENANT.sql  | tee logs/11-2mg.log
m co_749607       11-BACKFILL-TENANT.sql  | tee logs/11-gpi.log
q bishnoi_control 06-POST-MIGRATION-VALIDATION.sql -v target=control -v state=applied $(vars logs/01-control.log)   # PASS
q bishnoi_staging 06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-2mg.log)       # PASS
q co_749607       06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-gpi.log)       # PASS
```

### B4. Authorise this disposable clone only, set a local credential, define the job

The marker row is what lets the job write. It is inserted here, by hand, into the clone only. **Never on shared staging or production.**

```bash
docker exec -i "$T" psql -X -U postgres -d bishnoi_control -v ON_ERROR_STOP=1 -c \
  "insert into v2_migration.environment (label, disposable, iam_backfill_allowed, note)
   values ('v2iam-rehearsal', true, true, 'disposable PG 17.12 clone, phase 2 rehearsal')"

# A password for loopback TCP inside the container, never printed and never on a command line:
umask 077
openssl rand -hex 24 > ~/v2iam/rehearsal.pw
printf "alter role postgres password '%s';\n" "$(cat ~/v2iam/rehearsal.pw)" | docker exec -i "$T" psql -X -q -U postgres
printf 'PGPASSWORD=%s\nDATABASE_URL=postgres://postgres@127.0.0.1:5432/bishnoi_staging\n' "$(cat ~/v2iam/rehearsal.pw)" \
  | docker exec -i "$T" sh -c 'umask 077; cat > /v2iam/job.env'

COMMIT=<the commit noted in B1>
job() { docker exec -i -e IAM_BACKFILL_AUTHORIZED="${IAM_BACKFILL_AUTHORIZED:-}" -e GIT_SHA="$COMMIT" -w /v2iam/app/apps/api "$T" \
          sh -c 'set -a; . /v2iam/job.env; set +a; exec /v2iam/app/node-bin --import tsx scripts/iam-backfill.ts "$@"' _ "$@"; }
```

### B5. Dry run (read-only). Review it, and keep the digests.

```bash
job plan --company=237227 | tee logs/b5-plan-2mg.json
job plan --company=749607 | tee logs/b5-plan-gpi.json
D1=$(grep '"planDigest"' logs/b5-plan-2mg.json | sed 's/.*: "\(.*\)".*/\1/')
D2=$(grep '"planDigest"' logs/b5-plan-gpi.json | sed 's/.*: "\(.*\)".*/\1/')
docker exec "$T" psql -X -U postgres -d bishnoi_control -Atc \
  "select (select count(*) from iam.account) + (select count(*) from v2_migration.iam_run)"   # expect 0: the dry run wrote nothing
```

Review before going on:

- 2MG: `"people": 127`, `"membershipsSuspended": 4`, and `"no_email": 13` under `conflicts`.
- `blockedPeople` must include **116**, the owner of the `fin1@2mginc.com` email. That is a record, not a decision.
- `conflicts`, `pendingTwoStepSetups` and `skippedSeatLogins`.

### B6. Apply (writes only inside the clone)

```bash
export IAM_BACKFILL_AUTHORIZED=v2iam-rehearsal
job apply --company=237227 --plan-digest="$D1" --environment=v2iam-rehearsal --confirm-database=bishnoi_staging | tee logs/b6-apply-2mg.json
job apply --company=749607 --plan-digest="$D2" --environment=v2iam-rehearsal --confirm-database=co_749607       | tee logs/b6-apply-gpi.json
RUN1=$(grep '"runId"' logs/b6-apply-2mg.json | sed 's/.*: "\(.*\)".*/\1/')
RUN2=$(grep '"runId"' logs/b6-apply-gpi.json | sed 's/.*: "\(.*\)".*/\1/')
```

### B7. Validate: both sides, cross-check, parity, idempotency, reconcile, legacy untouched

```bash
q bishnoi_control 12-BACKFILL-VALIDATION.sql -v target=control -v org_id=237227 $(vars logs/01-control.log) | tee logs/b7-12-control-2mg.log
q bishnoi_staging 12-BACKFILL-VALIDATION.sql -v target=tenant  -v org_id=237227 $(vars logs/02-2mg.log)     | tee logs/b7-12-tenant-2mg.log
q bishnoi_control 12-BACKFILL-VALIDATION.sql -v target=control -v org_id=749607 $(vars logs/01-control.log) | tee logs/b7-12-control-gpi.log
q co_749607       12-BACKFILL-VALIDATION.sql -v target=tenant  -v org_id=749607 $(vars logs/02-gpi.log)     | tee logs/b7-12-tenant-gpi.log
diff <(grep '^mem|' logs/b7-12-control-2mg.log | cut -d'|' -f2-) <(grep '^link|' logs/b7-12-tenant-2mg.log | cut -d'|' -f2-) && echo "2MG links identical"
diff <(grep '^mem|' logs/b7-12-control-gpi.log | cut -d'|' -f2-) <(grep '^link|' logs/b7-12-tenant-gpi.log | cut -d'|' -f2-) && echo "GPI links identical"
job parity | tee logs/b7-parity.json                                   # exit 0, "differences": []
job apply --company=237227 --plan-digest="$D1" --environment=v2iam-rehearsal --confirm-database=bishnoi_staging | grep '"accounts"'   # 0: idempotent
job reconcile --company=237227 | tee logs/b7-reconcile-2mg.json      # "findings": []
# Legacy untouched: checks 1-3 of the 12 tenant validation (person rows, public schema, experimental iam).
# The fin1 seat still reaches its holder, and 116 cannot use that string (as today):
docker exec "$T" psql -X -U postgres -d bishnoi_staging -Atc \
  "select h.person_id from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= current_date
     and (h.ends_on is null or h.ends_on >= current_date) join person p on p.id = h.person_id and p.active
   where s.active and lower(s.login) = 'fin1' order by h.starts_on, h.id limit 1"                    # expect 5
docker exec "$T" psql -X -U postgres -d bishnoi_control -Atc \
  "select count(*) filter (where status <> 'staged'), (select count(*) from iam.session),
          (select count(*) from iam.company_auth_state where auth_source <> 'legacy') from iam.account"   # expect 0|0|0
```

### B8. Rollback rehearsal, then Phase 1 rollback, then everything again

```bash
job rollback --company=237227 --run="$RUN1" | tee logs/b8-rollback-plan.json     # dry: what would go
job rollback --company=237227 --run="$RUN1" --apply --environment=v2iam-rehearsal --confirm-database=bishnoi_staging | tee logs/b8-rollback-2mg.json
q bishnoi_control 13-BACKFILL-ROLLBACK-VALIDATION.sql -v target=control -v org_id=237227 -v run_id="$RUN1" $(vars logs/01-control.log)
q bishnoi_staging 13-BACKFILL-ROLLBACK-VALIDATION.sql -v target=tenant  -v org_id=237227 -v run_id="$RUN1" $(vars logs/02-2mg.log)
job rollback --company=749607 --run="$RUN2" --apply --environment=v2iam-rehearsal --confirm-database=co_749607 | tee logs/b8-rollback-gpi.json
m bishnoi_staging 08-TENANT-ROLLBACK.sql; m co_749607 08-TENANT-ROLLBACK.sql; m bishnoi_control 07-CONTROL-ROLLBACK.sql
docker exec "$T" psql -X -U postgres -d bishnoi_control -Atc "select kind, status from v2_migration.iam_run order by started_at"   # evidence kept
# Again from the top: m 03, m 10 (control); m 04 (both); then B5 (the digest must equal D1), B6, B7.
```

### B9. Clean up, and check isolation once more

```bash
docker inspect -f 'network={{.HostConfig.NetworkMode}} published={{json .HostConfig.PortBindings}}' "$T"   # still none / {}
docker exec "$T" sh -c 'rm -f /v2iam/job.env'
rm -f ~/v2iam/rehearsal.pw
# When the review is done, the whole clone goes (it holds copies of password hashes):
docker rm -fv "$T"; rm -rf ~/v2iam/build
```

Keep `~/v2iam/logs/`. It holds IDs, counts, seat logins and digests only, and is what you send for review.

## 4. Stop rules

| Symptom | Meaning / action |
|---|---|
| `Refused: …` | A guard did its job. Read the message; nothing was written. |
| `plan digest differs` | The data changed since the dry run. Run B5 again and review. |
| `Another apply … is running` | Resume it (`--resume=<runId>` from the run's report or `v2_migration.iam_run`), or roll it back (`--stale` if it died). |
| `sourceChanged` not empty | Those people were not written and are blocked. Find out why their data changed, then re-plan. |
| `12` FAIL, or `diff` not empty | Run `job reconcile` (read-only) and send the output; roll back if unsure. |
| `parity` differences | Stop. Send `logs/b7-parity.json`: it holds digests of the strings and the person IDs on both sides. |
