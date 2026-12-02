# Phase 2 · Identity backfill · Execution guide (for review)

| | |
|---|---|
| Scope | Step 2 of `../06-MIGRATION-PLAN.md`: central identities, **staged** accounts, login aliases, company memberships and company identity links, from today's data. |
| Code | `apps/api/src/iam/` (job), `apps/api/scripts/iam-backfill.ts` (command), on branch `hr` |
| SQL | `10-BACKFILL-CONTROL.sql`, `11-BACKFILL-TENANT.sql` (support schema), `12-BACKFILL-VALIDATION.sql`, `13-BACKFILL-ROLLBACK-VALIDATION.sql`. Phase 1 files 01–08 are **unchanged** (same checksums). |
| Prerequisite | Phase 1 rehearsal state (`00-EXECUTION-GUIDE.md` R1–R6) on the disposable container `v2iam-rehearsal`, PostgreSQL 17.12, `--network none` |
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

## 3. PostgreSQL 17.12 rehearsal on `v2iam-rehearsal`

Run everything on the staging host. The only contact with shared staging remains the read-only `pg_dump` of Phase R. Nothing here connects to `ec7a2420d24c`.

### B0. Variables and package

```bash
ssh <staging-ssh-alias>
cd ~/v2iam
T=v2iam-rehearsal
docker ps --filter name="$T" --format '{{.Names}} {{.Image}} {{.Status}}'      # expect postgres:17.12, Up
docker exec "$T" psql -X -U postgres -Atc "select version()"                    # expect PostgreSQL 17.12
```

If the container no longer exists, redo `00-EXECUTION-GUIDE.md` R1 to R6 first.

From a workstation with the repository, on branch `hr` at the reviewed commit:

```bash
git archive --format=tar <reviewed-commit> | ssh <staging-ssh-alias> 'mkdir -p ~/v2iam/repo && tar -x -C ~/v2iam/repo'
scp docs/architecture-v2/execution/1[0-3]-*.sql <staging-ssh-alias>:~/v2iam/package/
```

On the host:

```bash
cd ~/v2iam/package
cat >> SHA256SUMS <<'EOF'
7b9dc0cdee9f0eb49b210289a7dfb9e69cb397f01b135e5bd7fe74fd7f5d789a  10-BACKFILL-CONTROL.sql
24c35391df04dd9512a6fa93dfa60ac173edc8e69274c3d2595e5ff128f59447  11-BACKFILL-TENANT.sql
7cddf5e4596dbffc2ba93541a630f597704a867095da9198230b95dae7518fd3  12-BACKFILL-VALIDATION.sql
55783498913eaafef5f4c1f75d45835e4db7cd16dc1b5477344b6e2c8a1a7a0b  13-BACKFILL-ROLLBACK-VALIDATION.sql
EOF
sha256sum -c SHA256SUMS                         # all OK (01-08 unchanged, 10-13 new)
docker cp ~/v2iam/package/. "$T":/v2iam/
cd ~/v2iam
```

Then paste the helpers `q`, `m` and `vars` from `00-EXECUTION-GUIDE.md` R2.

### B1. Support schema, and Phase 1 validation unchanged

```bash
m bishnoi_control 10-BACKFILL-CONTROL.sql | tee logs/10.log
m bishnoi_staging 11-BACKFILL-TENANT.sql  | tee logs/11-2mg.log
m co_749607       11-BACKFILL-TENANT.sql  | tee logs/11-gpi.log
# Phase 1 validation still PASSes (iam is still empty):
q bishnoi_control 06-POST-MIGRATION-VALIDATION.sql -v target=control -v state=applied $(vars logs/01-control.log)
q bishnoi_staging 06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-2mg.log)
q co_749607       06-POST-MIGRATION-VALIDATION.sql -v target=tenant  -v state=applied $(vars logs/02-gpi.log)
```

### B2. Mark this disposable clone as allowed (rehearsal only; never on shared staging)

```bash
docker exec -i "$T" psql -X -U postgres -d bishnoi_control -v ON_ERROR_STOP=1 -c \
  "insert into v2_migration.environment (label, disposable, iam_backfill_allowed, note)
   values ('v2iam-rehearsal', true, true, 'disposable PG 17.12 clone for phase 2 rehearsal')"
```

### B3. A job runner that shares only the rehearsal container's loopback

The runner uses no published ports and no credentials on the command line.

```bash
umask 077
openssl rand -hex 24 > ~/v2iam/rehearsal.pw
printf "alter role postgres password '%s';\n" "$(cat ~/v2iam/rehearsal.pw)" | docker exec -i "$T" psql -X -q -U postgres
printf 'PGPASSWORD=%s\nDATABASE_URL=postgres://postgres@127.0.0.1:5432/bishnoi_staging\n' "$(cat ~/v2iam/rehearsal.pw)" > ~/v2iam/job.env
# Dependencies, once, in a networked throwaway container (writes only into ~/v2iam/repo)
docker run --rm -v ~/v2iam/repo:/app -w /app node:24-bookworm sh -c "corepack enable && pnpm install --frozen-lockfile"
job() { docker run --rm --network container:"$T" --env-file ~/v2iam/job.env \
          -e IAM_BACKFILL_AUTHORIZED="${IAM_BACKFILL_AUTHORIZED:-}" -e GIT_SHA=<reviewed-commit> \
          -v ~/v2iam/repo:/app -w /app/apps/api node:24-bookworm npx tsx scripts/iam-backfill.ts "$@"; }
```

### B4. Dry run (read-only). Review, then keep the digests.

```bash
job plan --company=237227 | tee logs/b4-plan-2mg.json
job plan --company=749607 | tee logs/b4-plan-gpi.json
D1=$(grep '"planDigest"' logs/b4-plan-2mg.json | sed 's/.*: "\(.*\)".*/\1/')
D2=$(grep '"planDigest"' logs/b4-plan-gpi.json | sed 's/.*: "\(.*\)".*/\1/')
```

Expected for 2MG: `"people": 127`, `"membershipsSuspended": 4`, `"no_email": 13`. `blockedPeople` lists the fin1 email owner (116) and any other conflict. Review `conflicts`, `blockedPeople`, `pendingTwoStepSetups` and `skippedSeatLogins` before going on.

### B5. Apply (writes only to the clone)

```bash
export IAM_BACKFILL_AUTHORIZED=v2iam-rehearsal
job apply --company=237227 --plan-digest="$D1" --environment=v2iam-rehearsal --confirm-database=bishnoi_staging | tee logs/b5-apply-2mg.json
job apply --company=749607 --plan-digest="$D2" --environment=v2iam-rehearsal --confirm-database=co_749607       | tee logs/b5-apply-gpi.json
RUN1=$(grep '"runId"' logs/b5-apply-2mg.json | sed 's/.*: "\(.*\)".*/\1/')
RUN2=$(grep '"runId"' logs/b5-apply-gpi.json | sed 's/.*: "\(.*\)".*/\1/')
```

### B6. Validate: both sides, cross-check, parity, idempotency, reconcile

```bash
q bishnoi_control 12-BACKFILL-VALIDATION.sql -v target=control -v org_id=237227 $(vars logs/01-control.log) | tee logs/b6-12-control-2mg.log
q bishnoi_staging 12-BACKFILL-VALIDATION.sql -v target=tenant  -v org_id=237227 $(vars logs/02-2mg.log)     | tee logs/b6-12-tenant-2mg.log
q bishnoi_control 12-BACKFILL-VALIDATION.sql -v target=control -v org_id=749607 $(vars logs/01-control.log) | tee logs/b6-12-control-gpi.log
q co_749607       12-BACKFILL-VALIDATION.sql -v target=tenant  -v org_id=749607 $(vars logs/02-gpi.log)     | tee logs/b6-12-tenant-gpi.log
diff <(grep '^mem|' logs/b6-12-control-2mg.log | cut -d'|' -f2-) <(grep '^link|' logs/b6-12-tenant-2mg.log | cut -d'|' -f2-) && echo "2MG links: identical"
diff <(grep '^mem|' logs/b6-12-control-gpi.log | cut -d'|' -f2-) <(grep '^link|' logs/b6-12-tenant-gpi.log | cut -d'|' -f2-) && echo "GPI links: identical"
job parity | tee logs/b6-parity.json                       # exit 0 and "differences": []
job apply --company=237227 --plan-digest="$D1" --environment=v2iam-rehearsal --confirm-database=bishnoi_staging | grep '"accounts"'   # 0
job reconcile --company=237227 | tee logs/b6-reconcile-2mg.json   # "findings": []
```

### B7. Rollback rehearsal, then Phase 1 rollback, then everything again

```bash
job rollback --company=237227 --run="$RUN1" | tee logs/b7-rollback-plan.json          # dry: shows what would go
job rollback --company=237227 --run="$RUN1" --apply --environment=v2iam-rehearsal --confirm-database=bishnoi_staging
q bishnoi_control 13-BACKFILL-ROLLBACK-VALIDATION.sql -v target=control -v org_id=237227 -v run_id="$RUN1" $(vars logs/01-control.log)
q bishnoi_staging 13-BACKFILL-ROLLBACK-VALIDATION.sql -v target=tenant  -v org_id=237227 -v run_id="$RUN1" $(vars logs/02-2mg.log)
job rollback --company=749607 --run="$RUN2" --apply --environment=v2iam-rehearsal --confirm-database=co_749607
# Phase 1 rollback is possible again (iam holds no identity data), the evidence stays:
m bishnoi_staging 08-TENANT-ROLLBACK.sql; m co_749607 08-TENANT-ROLLBACK.sql; m bishnoi_control 07-CONTROL-ROLLBACK.sql
docker exec "$T" psql -X -U postgres -d bishnoi_control -Atc "select kind, status from v2_migration.iam_run order by started_at"
# Again from the top: 03, 10, 04 (both) by m; then B4 (digest must equal D1), B5, B6
```

### B8. Clean up

```bash
docker rm -fv "$T"
rm -rf ~/v2iam/repo ~/v2iam/rehearsal.pw ~/v2iam/job.env
```

Keep `~/v2iam/logs/`. It holds IDs, counts, seat logins and digests only, and is what you send for review.

## 4. Stop rules

| Symptom | Meaning / action |
|---|---|
| `Refused: …` | A guard did its job. Read the message; nothing was written. |
| `plan digest differs` | The data changed since the dry run. Run B4 again and review. |
| `Another apply … is running` | Resume it (`--resume=<runId>` from the run's report or `v2_migration.iam_run`), or roll it back (`--stale` if it died). |
| `sourceChanged` not empty | Those people were not written and are blocked. Find out why their data changed, then re-plan. |
| `12` FAIL, or `diff` not empty | Run `job reconcile` (read-only) and send the output; roll back if unsure. |
| `parity` differences | Stop. Send `logs/b6-parity.json`: it holds digests of the strings and the person IDs on both sides. |
