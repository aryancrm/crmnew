# 07 · Rollback plan

Principle: **until step 7 of the migration plan, the legacy path is complete and current.** Rolling back means
choosing it again. It never means repairing data.

## 1. What keeps rollback cheap

| Mechanism | Effect |
|---|---|
| Legacy columns stay and are kept current (forward sync before cut-over, reverse sync after) | `person.password_hash` is always the account's current hash, in every company the account is a member of |
| The per-company flag `iam.company_auth_state.auth_source` | One row decides which path a company uses. There is no deploy and no schema change to switch back. |
| Additive schema only (two nullable columns on `public.session`; new schemas `iam`, `authz`) | Old code ignores them |
| Backfill is an idempotent upsert, with blocking conflicts skipped | It can be stopped at any batch and resumed |
| Nothing is deleted | Ended rows keep history; a re-run continues from where it stopped |
| Backups before every production step | The last resort |

## 2. Per step

| Step | Trigger to roll back | Action | Data loss |
|---|---|---|---|
| 1 Schema | A migration fails at start | It is one transaction per file, so nothing applied. Fix and redeploy. If it was applied but is unwanted: leave it (inert), or drop it with the script below after approval. | None |
| 2 Backfill | Wrong counts or unexpected conflicts | Stop the script. Every company stays `legacy`. Fix and re-run (idempotent). Rows written by a bad run can be ended (memberships `ended`, aliases `valid_to`) with `migration_run` as the selector. They are not deleted. | None |
| 2 Backfill (as implemented) | See `execution/15` §2.3 | `iam-backfill rollback --run=<id>`: removes, **by provenance**, the never-activated staged copies that one run made (deletion, not ending: `07`/`08` require an empty `iam`). It refuses if an account was activated or used, keeps anything another company uses, and keeps durable, sanitised evidence in `v2_migration`. | None (copies of company data) |
| 3 Forward sync | Reconciliation reports drift | Turn the mirror off (config flag). Legacy is unaffected. Re-run backfill in reconcile mode. | None |
| 4 Shadow | Mismatches | Set the company to `legacy`. Shadow had no effect on users. | None |
| 5 Cut-over | Sign-in failures, 5xx, or wrong person reached | `update iam.company_auth_state set auth_source='legacy', reason=… where company_id=…` (logged), then a cache flush. Users sign in with the legacy path at once: their current password works, thanks to the reverse sync. Central sessions stop being honoured for that company. Users sign in again once. | Sessions only |
| 6 Grants and session role | Access difference found | `whoIs` falls back to `person.role` (config flag). `projectOrg` keeps writing `person.role` throughout step 6, so it is current. | None |
| 7 Contract | — | **No rollback after a drop, except restoring the backup.** That is why step 7 needs 30 days with no readers and its own approval per column. | — |

## 3. Cut-over rollback runbook (step 5)

1. Announce it, then run `update iam.company_auth_state set auth_source = 'legacy', changed_at = now(), reason = '<why>'
   where company_id = <id>;` on `bishnoi_control`. The `account_event` line is written by the app's admin action, not by
   hand.
2. Restart is not needed: the router reads the flag with a ≤ 30 s cache. Wait 30 s.
3. Verify: a sample person per role signs in with today's string. `/api/auth/login` 200 rate is back to baseline.
4. Keep the central data. Reconciliation continues, so the next attempt starts from current state.
5. Write up the cause in PLAN's change log.

## 4. Removal script (only if the whole design is abandoned; needs explicit approval and a backup)

```sql
-- Company databases (each). Drops only what PART B created.
alter table public.session drop column if exists active_role;
alter table public.session drop column if exists central_session_id;
drop schema if exists authz cascade;          -- only after confirming authz.schema_marker exists
delete from public.schema_migration where name = '0191_authz_company.sql';

-- bishnoi_control. Drops only what PART A created.
drop trigger if exists company_auth_state_for_new on public.company;
drop schema if exists iam cascade;            -- only after confirming iam.schema_marker exists
delete from public.schema_migration where name = '0003_iam_central.sql';
```

`cascade` here is limited to the design's own schemas, and is used only after the marker check. No `public` business
table depends on them: preflight P2 lists dependencies, and none are created by this design.

## 5. What is never rolled back automatically

- **Conflict decisions:** they are human decisions and stay recorded.
- **Verified link requests already applied:** reversing one is an explicit unlink, a new request of the opposite kind,
  logged.
- **An account `merged`:** reversal is a manual, approved procedure that re-opens the target identity. Memberships are
  re-pointed back in one transaction. Business data is unaffected (keyed by `person.id`).
