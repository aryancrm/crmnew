// Guarded rollback of ONE backfill run of ONE company (approved 2 Dec 2026, revision 3).
//
// It removes only what that run made, found by explicit provenance (v2_migration.iam_provenance and the
// company's v2_migration.iam_link_provenance), and refuses unless every account it would touch is still
// 'staged', has never had a session or sign-in ticket, is named by no link request, and the company still
// signs in the legacy way. An account, identity, e-mail alias or two-step factor that another company's
// membership also uses is never removed (only this company's membership and link are). Durable evidence
// stays: the run records, provenance (marked removed), reconciliation records and activation blocks (marked
// cleared) live in v2_migration, which neither this nor 07/08 removes. Nothing secret is copied anywhere.
//
// Order: the company's links first, then the central rows, so no link ever points at a removed membership.
// The target run is marked 'rolling_back' first; reconciliation leaves such a run alone; a rollback that
// stops half-way is simply run again.

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { type Authorization, assertLegacy, assertSchemaReady, assertWriteAllowed, BackfillRefusal, readOnly } from "./guard";
import { companiesOf, type Runner } from "./legacy";
import type { Tenants } from "./backfill";

export type RollbackPlan = {
  runId: string;
  orgId: string;
  accounts: string[];
  retainedShared: string[];
  memberships: number;
  aliases: number;
  links: number;
  refusals: string[];
};

const keys = async (db: Runner, runId: string, entity: string) =>
  (await rows<{ key: string }>(db, sql`select entity_key as key from v2_migration.iam_provenance where run_id = ${runId}::uuid and entity = ${entity} and removed_at is null`)).map((r) => r.key);

async function planRollback(control: Runner, tenant: Runner, companyId: number, orgId: string, runId: string, stale: boolean): Promise<RollbackPlan> {
  const refusals: string[] = [];
  const [run] = await rows<{ status: string; company: number; kind: string }>(
    control,
    sql`select status, company_id::int as company, kind from v2_migration.iam_run where id = ${runId}::uuid`,
  );
  if (!run || run.kind !== "apply" || run.company !== companyId) throw new BackfillRefusal("No backfill apply run with that id for this company.");
  if (run.status === "rolled_back") refusals.push("The run is already rolled back.");
  if (run.status === "running" && !stale)
    refusals.push("The run is marked running: resume it, or if it stopped for good and nothing is running it, roll back with --stale.");

  const accounts = await keys(control, runId, "account");
  const memberships = await keys(control, runId, "company_membership");
  const aliases = await keys(control, runId, "login_alias");
  if (accounts.length) {
    const [bad] = await rows<{ notStaged: number; sessions: number; tickets: number; requests: number }>(
      control,
      sql`select (select count(*)::int from iam.account where id::text in ${accounts} and status <> 'staged') as "notStaged",
                 (select count(*)::int from iam.session where account_id::text in ${accounts}) as sessions,
                 (select count(*)::int from iam.sign_in_ticket where account_id::text in ${accounts}) as tickets,
                 (select count(*)::int from iam.account_link_request where requested_by::text in ${accounts}
                     or target_account_id::text in ${accounts} or approved_by::text in ${accounts}) as requests`,
    );
    if (bad?.notStaged) refusals.push(`${bad.notStaged} account(s) are no longer 'staged'.`);
    if (bad?.sessions) refusals.push(`${bad.sessions} central session(s) exist for these accounts.`);
    if (bad?.tickets) refusals.push(`${bad.tickets} sign-in ticket(s) exist for these accounts.`);
    if (bad?.requests) refusals.push(`${bad.requests} link request(s) name these accounts.`);
  }
  // Shared: the account has a live membership this run did not make (another company's, or a later one).
  const shared = accounts.length
    ? (await rows<{ id: string }>(
        control,
        sql`select distinct account_id::text as id from iam.company_membership
             where account_id::text in ${accounts} and status <> 'ended'
               and (id::text not in ${memberships.length ? memberships : ["-"]})`,
      )).map((r) => r.id)
    : [];
  const [links] = await rows<{ n: number }>(
    tenant,
    sql`select count(*)::int as n from v2_migration.iam_link_provenance where run_id = ${runId}::uuid and removed_at is null`,
  );
  return { runId, orgId, accounts, retainedShared: shared, memberships: memberships.length, aliases: aliases.length, links: links?.n ?? 0, refusals };
}

export async function rollback(control: Database, tenants: Tenants, options: { orgId: string; runId: string; apply?: boolean; auth?: Authorization; stale?: boolean }) {
  const companies = await readOnly(control, (c) => companiesOf(c));
  const company = companies.find((one) => one.orgId === options.orgId);
  if (!company) throw new BackfillRefusal(`No company with Org ID ${options.orgId} on the list.`);
  const tenant = tenants(company);
  const plan = await readOnly(control, (c) => readOnly(tenant, async (t) => {
    await assertSchemaReady(c, t);
    await assertLegacy(c, company);
    return planRollback(c, t, company.id, company.orgId, options.runId, options.stale ?? false);
  }));
  if (!options.apply) return { ...plan, rollbackRunId: null as string | null, counts: null as Record<string, number> | null };
  if (!options.auth) throw new BackfillRefusal("Rollback --apply needs the same authorisation as an apply.");
  await assertWriteAllowed(control, tenant, options.auth);
  if (plan.refusals.length) throw new BackfillRefusal(`Rollback refused: ${plan.refusals.join(" ")}`);

  const rollbackRunId = randomUUID();
  await control.transaction(async (c) => {
    await c.execute(sql`insert into v2_migration.iam_run (id, kind, company_id, org_id, target_run_id, environment)
                        values (${rollbackRunId}::uuid, 'rollback', ${company.id}, ${company.orgId}, ${options.runId}::uuid, ${options.auth?.environment ?? "?"})`);
    await c.execute(sql`update v2_migration.iam_run set status = 'rolling_back' where id = ${options.runId}::uuid`);
  });

  // 1. The company's links made by this run.
  await tenant.transaction(async (t) => {
    await t.execute(
      sql`delete from authz.identity_link l using v2_migration.iam_link_provenance p
           where p.run_id = ${options.runId}::uuid and p.removed_at is null and l.person_id = p.person_id and l.membership_id = p.membership_id`,
    );
    await t.execute(sql`update v2_migration.iam_link_provenance set removed_at = now(), removed_by_run = ${rollbackRunId}::uuid
                        where run_id = ${options.runId}::uuid and removed_at is null`);
  });

  // 2. The central rows made by this run, except what another company still uses.
  const counts = await control.transaction(async (c) => {
    await c.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`bishnoi-v2-iam-backfill:${company.orgId}`}, 0))`);
    const run = options.runId;
    const keep = plan.retainedShared.length ? plan.retainedShared : ["00000000-0000-0000-0000-000000000000"];
    const removable = (entity: string) =>
      sql`select entity_key::uuid from v2_migration.iam_provenance where run_id = ${run}::uuid and entity = ${entity} and removed_at is null`;
    const done = async (query: ReturnType<typeof sql>) => (await rows(c, query)).length;
    const codes = await done(sql`delete from iam.mfa_recovery_code where mfa_id in (${removable("mfa")}) and mfa_id in (select id from iam.mfa where account_id::text not in ${keep}) returning id`);
    const factors = await done(sql`delete from iam.mfa where id in (${removable("mfa")}) and account_id::text not in ${keep} returning id`);
    await c.execute(sql`update iam.account set primary_alias_id = null where id in (${removable("account")}) and id::text not in ${keep}`);
    await c.execute(sql`update iam.migration_run set status = 'failed', finished_at = coalesce(finished_at, now()), error = coalesce(error, 'rolled back')
                         where id = ${run}::uuid and status = 'running'`);
    const aliases = await done(sql`delete from iam.login_alias where id in (${removable("login_alias")}) and (account_id is null or account_id::text not in ${keep}) returning id`);
    const memberships = await done(sql`delete from iam.company_membership where id in (${removable("company_membership")}) returning id`);
    const accounts = await done(sql`delete from iam.account where id in (${removable("account")}) and id::text not in ${keep} returning id`);
    const identities = await done(sql`delete from iam.identity i where id in (${removable("identity")})
                                        and not exists (select 1 from iam.account a where a.identity_id = i.id) returning id`);
    await c.execute(sql`update iam.credential_migration_conflict set last_seen_run_id = first_run_id where last_seen_run_id = ${run}::uuid and first_run_id <> ${run}::uuid`);
    const conflicts = await done(sql`delete from iam.credential_migration_conflict where first_run_id = ${run}::uuid returning id`);
    await c.execute(sql`delete from iam.migration_run where id = ${run}::uuid and not exists (select 1 from iam.credential_migration_conflict where first_run_id = ${run}::uuid or last_seen_run_id = ${run}::uuid)`);
    const cleared = await done(sql`update v2_migration.iam_activation_block set cleared_at = now(), cleared_by = current_user, clear_reason = ${`run ${run} rolled back`}
                                    where run_id = ${run}::uuid and cleared_at is null returning id`);
    // Provenance: removed rows marked; rows kept because another company uses them stay live.
    await c.execute(sql`update v2_migration.iam_provenance p set removed_at = now(), removed_by_run = ${rollbackRunId}::uuid
                         where p.run_id = ${run}::uuid and p.removed_at is null
                           and not (p.entity in ('account', 'identity', 'mfa', 'mfa_recovery_code')
                                    and exists (select 1 from iam.account a where a.id::text in ${keep}
                                                and (a.id::text = p.entity_key or a.identity_id::text = p.entity_key
                                                     or exists (select 1 from iam.mfa m where m.account_id = a.id and m.id::text = p.entity_key))))
                           and not (p.entity = 'login_alias' and exists (select 1 from iam.login_alias l where l.id::text = p.entity_key))`);
    const result = { codes, factors, aliases, memberships, accounts, identities, conflicts, cleared, retainedShared: plan.retainedShared.length };
    await c.execute(sql`update v2_migration.iam_run set status = 'rolled_back' where id = ${run}::uuid`);
    await c.execute(sql`update v2_migration.iam_run set status = 'done', finished_at = now(), counts = ${JSON.stringify(result)}::jsonb where id = ${rollbackRunId}::uuid`);
    return result;
  });
  return { ...plan, rollbackRunId: rollbackRunId as string | null, counts: counts as Record<string, number> | null };
}
