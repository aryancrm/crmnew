// The identity backfill (Bishnoi One V2 phase 2; docs/architecture-v2/06 step 2, 14-BACKFILL-GUIDE).
//
// dryRun   reads every company in READ ONLY transactions and returns the plan and its digest; writes nothing.
// apply    writes one company, only when authorised (guard.ts), only for the plan digest the operator
//          reviewed in the dry run, and only while the company signs in the legacy way. Accounts are made
//          'staged' and stay so; auth_source is never touched.
//
// Apply, batch by batch (default 200 people):
//   1. company transaction: lock the batch's person rows (FOR SHARE: nobody changes them meanwhile), read the
//      company again and compare each person's digest with the reviewed plan; a changed person is not
//      written and is blocked from activation ('source_changed');
//   2. central transaction: identities, staged accounts, aliases, memberships, two-step, with provenance;
//      committed;
//   3. back in the company transaction: authz.identity_link rows (and their provenance); committed.
// A stop between 2 and 3 leaves central rows without their link: the next apply of the same run (--resume)
// or reconcile.ts completes it from the same stable ids. One running apply per company (database index);
// advisory locks keep two writers of one company apart.

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { BackfillRefusal, type Authorization, assertLegacy, assertSchemaReady, assertWriteAllowed, readOnly } from "./guard";
import { type CompanyInfo, companiesOf, readSnapshot, type Runner, type Snapshot } from "./legacy";
import { type CompanyPlan, planCompany } from "./plan";
import { blocksOf, recordBlocks, recordConflicts, writeLinks, writePerson, writeSeatAliases } from "./store";

export type Tenants = (company: CompanyInfo) => Database;

export type BackfillReport = {
  orgId: string;
  mode: "dry_run" | "apply";
  runId: string | null;
  planDigest: string;
  counts: Record<string, number>;
  conflicts: Record<string, number>;
  blockedPeople: number[];
  pendingTwoStepSetups: number[];
  skippedSeatLogins: number[];
  sourceChanged: number[];
};

export type Hooks = {
  /** Tests: called before a batch's company transaction opens (to change the source data meanwhile). */
  beforeBatch?: (batch: number) => void | Promise<void>;
  /** Tests: called after a batch's central transaction committed, before its company link is written. */
  afterCentralCommit?: (batch: number) => void | Promise<void>;
};

const lockKey = (orgId: string) => sql`hashtextextended(${`bishnoi-v2-iam-backfill:${orgId}`}, 0)`;

/** Every company's snapshot, each read in its own read-only transaction. */
export async function snapshotsOf(control: Database, tenants: Tenants): Promise<{ companies: CompanyInfo[]; snapshots: Snapshot[] }> {
  const companies = await readOnly(control, (tx) => companiesOf(tx));
  const snapshots: Snapshot[] = [];
  for (const company of companies) snapshots.push(await readOnly(tenants(company), (tx) => readSnapshot(tx, company)));
  return { companies, snapshots };
}

function companyOf(companies: CompanyInfo[], orgId: string): CompanyInfo {
  const company = companies.find((one) => one.orgId === orgId);
  if (!company) throw new BackfillRefusal(`No company with Org ID ${orgId} on the list.`);
  return company;
}

function tally(plan: CompanyPlan) {
  const conflicts: Record<string, number> = {};
  for (const one of plan.conflicts) conflicts[one.kind] = (conflicts[one.kind] ?? 0) + 1;
  return {
    conflicts,
    counts: {
      people: plan.people.length,
      membershipsActive: plan.people.filter((p) => p.membership.status === "active").length,
      membershipsSuspended: plan.people.filter((p) => p.membership.status === "suspended").length,
      emailAliases: plan.people.filter((p) => p.emailAlias).length,
      seatAliases: plan.seatAliases.length,
      twoStepFactors: plan.people.filter((p) => p.mfa).length,
      recoveryCodes: plan.people.reduce((n, p) => n + (p.mfa?.recovery.length ?? 0), 0),
      blockedPeople: plan.people.filter((p) => p.blocks.length).length,
    },
    blockedPeople: plan.people.filter((p) => p.blocks.length).map((p) => p.personId),
  };
}

/** The plan, read-only everywhere. Shows what apply would write; changes nothing. */
export async function dryRun(control: Database, tenants: Tenants, orgId: string): Promise<{ plan: CompanyPlan; report: BackfillReport }> {
  const { companies, snapshots } = await snapshotsOf(control, tenants);
  const company = companyOf(companies, orgId);
  await readOnly(control, async (c) =>
    readOnly(tenants(company), async (t) => {
      await assertSchemaReady(c, t);
      await assertLegacy(c, company);
    }),
  );
  const plan = planCompany(snapshots, orgId);
  const { counts, conflicts, blockedPeople } = tally(plan);
  return {
    plan,
    report: {
      orgId, mode: "dry_run", runId: null, planDigest: plan.digest, counts, conflicts, blockedPeople,
      pendingTwoStepSetups: plan.pendingTwoStepSetups, skippedSeatLogins: plan.skippedSeatLogins, sourceChanged: [],
    },
  };
}

export type ApplyOptions = {
  orgId: string;
  auth: Authorization;
  /** The digest the operator reviewed in the dry run. */
  planDigest: string;
  /** Continue a run that stopped (its id), instead of starting a new one. */
  resume?: string;
  batchSize?: number;
  codeVersion?: string;
  hooks?: Hooks;
};

export async function apply(control: Database, tenants: Tenants, options: ApplyOptions): Promise<BackfillReport> {
  const { companies, snapshots } = await snapshotsOf(control, tenants);
  const company = companyOf(companies, options.orgId);
  const tenant = tenants(company);
  await assertSchemaReady(control, tenant);
  await assertLegacy(control, company);
  await assertWriteAllowed(control, tenant, options.auth);

  const plan = planCompany(snapshots, options.orgId);
  if (plan.digest !== options.planDigest)
    throw new BackfillRefusal("The data changed since the dry run (plan digest differs): run the dry run again and review it.");

  const runId = await startRun(control, company, plan, options);
  const sourceChanged: number[] = [];
  let failed: unknown = null;
  try {
    await control.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${lockKey(company.orgId)})`);
      await recordConflicts(tx, runId, company, plan.conflicts);
      await recordBlocks(tx, runId, company, blocksOf(plan));
      const seats = await writeSeatAliases(tx, runId, company, plan.seatAliases);
      if (seats.taken.length) throw new Error(`Seat aliases already held by other seats: ${seats.taken.join(", ")}.`);
    });

    const size = options.batchSize ?? 200;
    for (let start = 0, batch = 0; start < plan.people.length; start += size, batch += 1) {
      const people = plan.people.slice(start, start + size);
      await options.hooks?.beforeBatch?.(batch);
      await tenant.transaction(async (t) => {
        await t.execute(sql`select pg_advisory_xact_lock(${lockKey(company.orgId)})`);
        await t.execute(sql`select id from person where id in ${people.map((p) => p.personId)} for share`);
        // The company read again under the lock; other companies as planned (their changes can't alter
        // this company's people except through e-mail ownership, which the plan digest covered).
        const now = await readSnapshot(t, company);
        const current = planCompany(snapshots.map((one) => (one.company.orgId === company.orgId ? now : one)), company.orgId);
        const changed = people.filter((p) => current.people.find((q) => q.personId === p.personId)?.digest !== p.digest);
        const ready = people.filter((p) => !changed.includes(p));
        sourceChanged.push(...changed.map((p) => p.personId));

        const taken: number[] = [];
        await control.transaction(async (c) => {
          await c.execute(sql`select pg_advisory_xact_lock(${lockKey(company.orgId)})`);
          await recordBlocks(c, runId, company, changed.map((p) => ({ personId: p.personId, reason: "source_changed" })));
          for (const person of ready) if ((await writePerson(c, runId, company, person)).aliasTaken) taken.push(person.personId);
          await recordBlocks(c, runId, company, taken.map((personId) => ({ personId, reason: "alias_taken" })));
        });
        await options.hooks?.afterCentralCommit?.(batch);
        await writeLinks(t, runId, ready);
      });
    }
  } catch (error) {
    failed = error;
  }
  const report = await finishRun(control, tenant, company, plan, runId, sourceChanged, failed);
  if (failed) throw failed;
  return report;
}

/** A new run (refused while another apply of this company is running), or the run being resumed. */
async function startRun(control: Database, company: CompanyInfo, plan: CompanyPlan, options: ApplyOptions): Promise<string> {
  if (options.resume) {
    const [run] = await rows<{ status: string; digest: string; company: number }>(
      control,
      sql`select status, plan_digest as digest, company_id::int as company from v2_migration.iam_run where id = ${options.resume}::uuid and kind = 'apply'`,
    );
    if (!run || run.company !== company.id) throw new BackfillRefusal("No apply run with that id for this company.");
    if (!["running", "failed"].includes(run.status)) throw new BackfillRefusal(`That run is '${run.status}': only a running or failed run can be resumed.`);
    if (run.digest !== plan.digest) throw new BackfillRefusal("That run was planned on other data: start a new run instead.");
    await control.transaction(async (tx) => {
      await tx.execute(sql`update iam.migration_run set status = 'running', finished_at = null, error = null where id = ${options.resume}::uuid`);
      await tx.execute(sql`update v2_migration.iam_run set status = 'running', finished_at = null, error = null where id = ${options.resume}::uuid`);
    });
    return options.resume;
  }
  const runId = randomUUID();
  try {
    await control.transaction(async (tx) => {
      await tx.execute(sql`insert into iam.migration_run (id, company_id, mode, status) values (${runId}::uuid, ${company.id}, 'apply', 'running')`);
      await tx.execute(
        sql`insert into v2_migration.iam_run (id, kind, company_id, org_id, environment, plan_digest, code_version)
            values (${runId}::uuid, 'apply', ${company.id}, ${company.orgId}, ${options.auth.environment}, ${plan.digest}, ${options.codeVersion ?? null})`,
      );
    });
  } catch (error) {
    if (String((error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code) === "23505")
      throw new BackfillRefusal(`Another apply of ${company.code} is running or stopped half-way: resume it (--resume) or roll it back.`);
    throw error;
  }
  return runId;
}

/** Counts as found in the databases (not as intended), kept with the run on both records. */
async function finishRun(control: Database, tenant: Database, company: CompanyInfo, plan: CompanyPlan, runId: string, sourceChanged: number[], failed: unknown): Promise<BackfillReport> {
  const [central] = await rows<Record<string, number>>(
    control,
    sql`select (select count(*)::int from v2_migration.iam_provenance where run_id = ${runId}::uuid and entity = 'account' and removed_at is null) as accounts,
               (select count(*)::int from v2_migration.iam_provenance where run_id = ${runId}::uuid and entity = 'company_membership' and removed_at is null) as memberships,
               (select count(*)::int from v2_migration.iam_provenance where run_id = ${runId}::uuid and entity = 'login_alias' and removed_at is null) as aliases,
               (select count(*)::int from v2_migration.iam_provenance where run_id = ${runId}::uuid and entity = 'mfa' and removed_at is null) as factors,
               (select count(*)::int from v2_migration.iam_activation_block where company_id = ${company.id} and cleared_at is null) as open_blocks`,
  );
  const [links] = await rows<{ links: number }>(
    tenant,
    sql`select count(*)::int as links from v2_migration.iam_link_provenance where run_id = ${runId}::uuid and removed_at is null`,
  );
  const { conflicts, blockedPeople } = tally(plan);
  const counts = { ...(central ?? {}), links: links?.links ?? 0, sourceChanged: sourceChanged.length, people: plan.people.length };
  const status = failed ? "failed" : "done";
  const error = failed ? (failed instanceof Error ? failed.message : String(failed)).slice(0, 500) : null;
  await control.transaction(async (tx) => {
    await tx.execute(sql`update iam.migration_run set status = ${status}, finished_at = now(), counts = ${JSON.stringify(counts)}::jsonb, error = ${error}
                         where id = ${runId}::uuid`);
    await tx.execute(sql`update v2_migration.iam_run set status = ${status}, finished_at = now(), counts = ${JSON.stringify({ ...counts, conflicts })}::jsonb, error = ${error}
                         where id = ${runId}::uuid`);
  });
  return {
    orgId: company.orgId, mode: "apply", runId, planDigest: plan.digest, counts, conflicts,
    blockedPeople: [...new Set([...blockedPeople, ...sourceChanged])].sort((a, b) => a - b),
    pendingTwoStepSetups: plan.pendingTwoStepSetups, skippedSeatLogins: plan.skippedSeatLogins, sourceChanged,
  };
}

export type { Runner };
