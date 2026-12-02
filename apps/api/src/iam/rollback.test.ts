// Guarded rollback of one backfill run: provenance only, nothing shared with another company removed,
// durable sanitised evidence kept, refusals when an account moved on, and a clean re-apply afterwards.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, rows } from "../db/index";
import { apply, dryRun, snapshotsOf } from "./backfill";
import { loadCentral, parity } from "./resolve";
import { rollback } from "./rollback";
import { authFor, cloneWorld, fingerprint, GPI, makeTemplate, TWO_MG, type World } from "./testing";

let template: World;
beforeAll(async () => {
  template = await makeTemplate();
}, 600_000);

const count = async (db: Database, query: ReturnType<typeof sql>) => (await rows<{ n: number }>(db, query))[0]?.n ?? -1;
const iamRows = sql`select ((select count(*) from iam.identity) + (select count(*) from iam.account) + (select count(*) from iam.login_alias)
  + (select count(*) from iam.company_membership) + (select count(*) from iam.session) + (select count(*) from iam.mfa)
  + (select count(*) from iam.account_link_request) + (select count(*) from iam.credential_migration_conflict)
  + (select count(*) from iam.account_event))::int as n`;

async function applied(world: World, company = TWO_MG) {
  const { report } = await dryRun(world.control, world.tenantOf, company.orgId);
  return apply(world.control, world.tenantOf, { orgId: company.orgId, auth: await authFor(world, company), planDigest: report.planDigest });
}

describe("rollback of a backfill run", () => {
  it("dry rollback shows what would go and writes nothing; apply needs authorisation", async () => {
    const world = await cloneWorld(template);
    const run = await applied(world);
    const before = await fingerprint(world.control, ["iam", "v2_migration"]);
    const plan = await rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string });
    expect(plan.accounts).toHaveLength(41);
    expect(plan.refusals).toEqual([]);
    expect(await fingerprint(world.control, ["iam", "v2_migration"])).toBe(before);
    await expect(rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string, apply: true })).rejects.toThrow(/authorisation/);
  });

  it("removes exactly the run's rows on both sides, keeps the evidence, and leaves iam as 07 requires", async () => {
    const world = await cloneWorld(template);
    const tenantBefore = await fingerprint(world.tenantOf(TWO_MG), ["public", "iam", "authz"]);
    const run = await applied(world);
    const done = await rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string, apply: true, auth: await authFor(world, TWO_MG) });
    expect(done.counts?.accounts).toBe(41);
    expect(await count(world.control, iamRows)).toBe(0);
    expect(await fingerprint(world.tenantOf(TWO_MG), ["public", "iam", "authz"])).toBe(tenantBefore);
    // Durable, sanitised evidence stays and can't be deleted.
    const runs = await rows<{ kind: string; status: string }>(world.control, sql`select kind, status from v2_migration.iam_run order by started_at`);
    expect(runs).toEqual([{ kind: "apply", status: "rolled_back" }, { kind: "rollback", status: "done" }]);
    expect(await count(world.control, sql`select count(*)::int as n from v2_migration.iam_provenance where removed_at is null`)).toBe(0);
    expect(await count(world.control, sql`select count(*)::int as n from v2_migration.iam_activation_block where cleared_at is null`)).toBe(0);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from v2_migration.iam_link_provenance where removed_at is not null`)).toBe(41);
    await expect(world.control.execute(sql`delete from v2_migration.iam_run`)).rejects.toThrow();
    const evidence = JSON.stringify(await rows(world.control, sql`select * from v2_migration.iam_run`));
    expect(evidence).not.toMatch(/scrypt\$|@2mginc|@getmeds|@example/);
  });

  it("re-applies cleanly afterwards, with the very same ids, and parity holds", async () => {
    const world = await cloneWorld(template);
    const first = await applied(world);
    const ids = await rows(world.control, sql`select id::text from iam.account order by id`);
    await rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: first.runId as string, apply: true, auth: await authFor(world, TWO_MG) });
    await applied(world);
    expect(await rows(world.control, sql`select id::text from iam.account order by id`)).toEqual(ids);
    const { companies, snapshots } = await snapshotsOf(world.control, world.tenantOf);
    expect(parity(await loadCentral(world.control, world.tenantOf, companies), snapshots.filter((s) => s.company.id === 1)).differences).toEqual([]);
  });

  it("refuses when an account is no longer staged, or a link request names one", async () => {
    const world = await cloneWorld(template);
    const run = await applied(world);
    const auth = await authFor(world, TWO_MG);
    await world.control.execute(sql`update iam.account set status = 'blocked', status_reason = 'test'
      where id = (select account_id from iam.company_membership where company_id = 1 and company_person_id = 20)`);
    await expect(rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string, apply: true, auth })).rejects.toThrow(/no longer 'staged'/);
    await world.control.execute(sql`update iam.account set status = 'staged', status_reason = 'test'
      where id = (select account_id from iam.company_membership where company_id = 1 and company_person_id = 20)`);
    await world.control.execute(sql`insert into iam.account_link_request (kind, requested_by, company_id, company_person_id, claimed_login, requester_proven_at, expires_at)
      select 'cross_company_link', account_id, 2, 3, 'gpi1', now(), now() + interval '1 day' from iam.company_membership where company_id = 1 and company_person_id = 21`);
    await expect(rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string, apply: true, auth })).rejects.toThrow(/link request/);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(41);
  });

  it("never removes an account another company's membership uses; removes only this company's membership and link", async () => {
    const world = await cloneWorld(template);
    const run = await applied(world);
    // An account of 2MG person 22 also belongs to GPI (invited there): it is shared.
    await world.control.execute(sql`insert into iam.company_membership (account_id, company_id, company_person_id, status, source)
      select account_id, 2, 3, 'invited', 'company_invite' from iam.company_membership where company_id = 1 and company_person_id = 22`);
    const done = await rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: run.runId as string, apply: true, auth: await authFor(world, TWO_MG) });
    expect(done.retainedShared).toHaveLength(1);
    expect(await count(world.control, sql`select count(*)::int as n from iam.account`)).toBe(1);
    expect(await count(world.control, sql`select count(*)::int as n from iam.identity`)).toBe(1);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 1`)).toBe(0);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 2`)).toBe(1);
    expect(await count(world.control, sql`select count(*)::int as n from iam.login_alias where kind = 'email'`)).toBe(1);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(0);
  });

  it("rolling back one company leaves the other company's backfill alone", async () => {
    const world = await cloneWorld(template);
    const twoMg = await applied(world, TWO_MG);
    await applied(world, GPI);
    const gpiBefore = await fingerprint(world.tenantOf(GPI), ["public", "iam", "authz", "v2_migration"]);
    await rollback(world.control, world.tenantOf, { orgId: TWO_MG.orgId, runId: twoMg.runId as string, apply: true, auth: await authFor(world, TWO_MG) });
    expect(await fingerprint(world.tenantOf(GPI), ["public", "iam", "authz", "v2_migration"])).toBe(gpiBefore);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 2`)).toBe(3);
  });
});
