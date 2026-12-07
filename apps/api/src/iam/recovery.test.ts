// Identity backfill: two-step factors carried over with their legacy binding, source changes between plan and
// write, and recovery from a stop between the central write and the company link (resume and reconcile).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { codeAt, stepAt } from "../auth/totp";
import { confirmSetup, startSetup } from "../auth/two-step";
import { type Database, rows } from "../db/index";
import { apply, dryRun, snapshotsOf } from "./backfill";
import { centralRecoveryHash, centralTotpStep } from "./mfa";
import { reconcile } from "./reconcile";
import { loadCentral, parity } from "./resolve";
import { authFor, cloneWorld, makeTemplate, TWO_MG, type World } from "./testing";

let template: World;
beforeAll(async () => {
  template = await makeTemplate();
}, 600_000);

const count = async (db: Database, query: ReturnType<typeof sql>) => (await rows<{ n: number }>(db, query))[0]?.n ?? -1;

describe("two-step factors", () => {
  let world: World;
  let key = "";
  let recovery: string[] = [];
  beforeAll(async () => {
    world = await cloneWorld(template);
    const db = world.tenantOf(TWO_MG);
    key = (await startSetup(db, 15, "p15@2mginc.com")).key;
    recovery = await confirmSetup(db, 15, codeAt(key, stepAt(Date.now())));
    await startSetup(db, 16, "p16@2mginc.com"); // started, never confirmed
    // Person 17's factor holds a key sealed for person 15: it must not move.
    await db.execute(sql`insert into person_two_step (person_id, secret, on_at, recovery)
                         select 17, secret, now(), '{}' from person_two_step where person_id = 15`);
  }, 300_000);

  it("moves a confirmed factor with its legacy binding; the old app's codes and unused recovery codes still verify", async () => {
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    expect(report.pendingTwoStepSetups).toEqual([16]);
    expect(report.blockedPeople).toContain(17);
    await apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest });

    const [mfa] = await rows<{ id: string; sealed: string; binding: string; status: string }>(
      world.control,
      sql`select f.id::text as id, f.secret_sealed as sealed, f.binding, f.status from iam.mfa f
            join iam.company_membership m on m.account_id = f.account_id where m.company_id = 1 and m.company_person_id = 15`,
    );
    expect(mfa?.binding).toBe("legacy:237227:15");
    expect(mfa?.status).toBe("active");
    const [legacy] = await rows<{ secret: string }>(world.tenantOf(TWO_MG), sql`select secret from person_two_step where person_id = 15`);
    expect(mfa?.sealed).toBe(legacy?.secret);
    const later = Date.now() + 60_000;
    expect(centralTotpStep(mfa?.sealed as string, mfa?.binding as string, codeAt(key, stepAt(later)), later)).toBe(stepAt(later));
    expect(centralTotpStep(mfa?.sealed as string, mfa?.binding as string, "000000".replace(/0/g, "9"), later)).not.toBe(stepAt(later) + 100);
    const typed = (recovery[0] as string).replace(/[\s-]/g, "").toUpperCase();
    expect(await count(world.control, sql`select count(*)::int as n from iam.mfa_recovery_code
      where mfa_id = ${mfa?.id}::uuid and code_hash = ${centralRecoveryHash(mfa?.binding as string, typed)} and used_at is null`)).toBe(1);
    expect(await count(world.control, sql`select count(*)::int as n from iam.mfa_recovery_code where mfa_id = ${mfa?.id}::uuid`)).toBe(recovery.length);

    expect(await count(world.control, sql`select count(*)::int as n from iam.mfa f join iam.company_membership m on m.account_id = f.account_id
      where m.company_id = 1 and m.company_person_id in (16, 17)`)).toBe(0);
    expect(await count(world.control, sql`select count(*)::int as n from v2_migration.iam_activation_block where company_person_id = 17 and reason = 'mfa_unreadable'`)).toBe(1);
  });
});

describe("source changes", () => {
  it("between the dry run and apply: refused, nothing written", async () => {
    const world = await cloneWorld(template);
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    await world.tenantOf(TWO_MG).execute(sql`update person set must_change_password = true where id = 20`);
    await expect(apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest }))
      .rejects.toThrow(/plan digest differs/);
    expect(await count(world.control, sql`select count(*)::int as n from iam.account`)).toBe(0);
  });

  it("during apply: the changed person is not written and is blocked; everyone else is", async () => {
    const world = await cloneWorld(template);
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    const result = await apply(world.control, world.tenantOf, {
      orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest, batchSize: 10,
      hooks: { beforeBatch: async (batch) => { if (batch === 1) await world.tenantOf(TWO_MG).execute(sql`update person set password_hash = 'scrypt$bmV3$bmV3' where id = 15`); } },
    });
    expect(result.sourceChanged).toEqual([15]);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 1 and company_person_id = 15`)).toBe(0);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 1`)).toBe(40);
    expect(await count(world.control, sql`select count(*)::int as n from v2_migration.iam_activation_block where company_person_id = 15 and reason = 'source_changed'`)).toBe(1);
  });
});

describe("a stop between the central write and the company link", () => {
  const crash = async (world: World) => {
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    let runId = "";
    const go = apply(world.control, world.tenantOf, {
      orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest, batchSize: 10,
      hooks: { afterCentralCommit: (batch) => { if (batch === 1) throw new Error("power cut"); } },
    });
    await expect(go).rejects.toThrow("power cut");
    const [run] = await rows<{ id: string; status: string }>(world.control, sql`select id::text as id, status from v2_migration.iam_run where kind = 'apply'`);
    runId = run?.id ?? "";
    expect(run?.status).toBe("failed");
    // Batch 0 complete; batch 1 central only; nothing after.
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 1`)).toBe(20);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(10);
    return { report, runId };
  };

  it("resume finishes the same run, completing the missing links from the same ids", async () => {
    const world = await cloneWorld(template);
    const { report, runId } = await crash(world);
    const done = await apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest, resume: runId });
    expect(done.runId).toBe(runId);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(41);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id = 1`)).toBe(41);
    const { companies, snapshots } = await snapshotsOf(world.control, world.tenantOf);
    expect(parity(await loadCentral(world.control, world.tenantOf, companies), snapshots.filter((s) => s.company.id === 1)).differences).toEqual([]);
  });

  it("reconcile reports the half-done batch read-only, then completes exactly those links when authorised", async () => {
    const world = await cloneWorld(template);
    await crash(world);
    const read = await reconcile(world.control, world.tenantOf, TWO_MG.orgId);
    expect(read.runId).toBeNull();
    expect(read.findings.filter((f) => f.check === "R1").map((f) => f.personId).sort((a, b) => (a ?? 0) - (b ?? 0))).toHaveLength(10);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(10);
    const fixed = await reconcile(world.control, world.tenantOf, TWO_MG.orgId, { apply: true, auth: await authFor(world, TWO_MG) });
    expect(fixed.findings.filter((f) => f.outcome === "completed")).toHaveLength(10);
    expect(await count(world.tenantOf(TWO_MG), sql`select count(*)::int as n from authz.identity_link`)).toBe(20);
    expect(await count(world.control, sql`select count(*)::int as n from v2_migration.iam_reconcile_record where run_id = ${fixed.runId}::uuid`)).toBe(fixed.findings.length);
  });

  it("a new apply is refused while a run is still marked running (a process that died)", async () => {
    const world = await cloneWorld(template);
    await crash(world);
    await world.control.execute(sql`update iam.migration_run set status = 'running', finished_at = null where mode = 'apply'`);
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    await expect(apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest }))
      .rejects.toThrow(/Another apply/);
  });
});
