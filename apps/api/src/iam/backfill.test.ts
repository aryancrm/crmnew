// Identity backfill (Bishnoi One V2 phase 2): dry run, authorisation, apply, idempotency, parity with the
// legacy sign-in across both companies, tenant isolation, concurrency. Schemas come from the approved
// execution SQL (testing.ts); every scenario works on its own clone of one migrated template.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { openCompanies, type Places } from "../companies/registry";
import { type Database, rows } from "../db/index";
import { apply, dryRun } from "./backfill";
import { BackfillRefusal } from "./guard";
import { legacyCompany, legacySignIn } from "./legacy";
import { centralSignIn, loadCentral, parity } from "./resolve";
import { authFor, cloneWorld, fingerprint, GPI, makeTemplate, TWO_MG, type World } from "./testing";
import { snapshotsOf } from "./backfill";

let template: World;
beforeAll(async () => {
  template = await makeTemplate();
}, 600_000);

const ALL = ["public", "iam", "authz", "v2_migration"];
const count = async (db: Database, query: ReturnType<typeof sql>) => (await rows<{ n: number }>(db, query))[0]?.n ?? -1;

async function applied(world: World, company = TWO_MG) {
  const { report } = await dryRun(world.control, world.tenantOf, company.orgId);
  return apply(world.control, world.tenantOf, { orgId: company.orgId, auth: await authFor(world, company), planDigest: report.planDigest });
}

describe("dry run", () => {
  it("writes nothing anywhere, and the same data gives the same plan digest", async () => {
    const world = await cloneWorld(template);
    const before = [await fingerprint(world.control, ALL), ...(await Promise.all([...world.tenants.values()].map((db) => fingerprint(db, ALL))))];
    const first = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    const second = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    const after = [await fingerprint(world.control, ALL), ...(await Promise.all([...world.tenants.values()].map((db) => fingerprint(db, ALL))))];
    expect(after).toEqual(before);
    expect(second.report.planDigest).toBe(first.report.planDigest);
    const { report } = first;
    expect(report.counts.people).toBe(41);
    expect(report.counts.membershipsSuspended).toBe(2);
    expect(report.conflicts.no_email).toBe(3);
    // Blocked: 116 (fin1 shadow), 36 (hos9 shadow), 37 (seat20 shadow), 34 (same e-mail in GPI), 13 and 14 (two holders).
    expect(report.blockedPeople).toEqual([13, 14, 34, 36, 37, 116]);
  });

  it("refuses when the approved schemas are missing", async () => {
    const world = await cloneWorld(template);
    await world.control.execute(sql`insert into v2_migration.ledger (name, action, sha256) values ('10-BACKFILL-CONTROL', 'rollback', ${"0".repeat(64)})`);
    await expect(dryRun(world.control, world.tenantOf, TWO_MG.orgId)).rejects.toThrow(/10-BACKFILL-CONTROL is not applied/);
  });
});

describe("apply authorisation", () => {
  it("needs the allow-listed label, the matching variable, the database's own marker and name, and the reviewed plan", async () => {
    const world = await cloneWorld(template);
    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    const auth = await authFor(world, TWO_MG);
    const go = (over: Partial<typeof auth>, digest = report.planDigest) =>
      apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: { ...auth, ...over }, planDigest: digest });
    await expect(go({ environment: "staging", authorized: "staging" })).rejects.toThrow(/allow-list/);
    await expect(go({ authorized: undefined })).rejects.toThrow(/IAM_BACKFILL_AUTHORIZED/);
    await expect(go({ environment: "test-other", authorized: "test-other" })).rejects.toThrow(/does not mark/);
    await expect(go({ confirmDatabase: "bishnoi_staging" })).rejects.toThrow(/--confirm-database/);
    await expect(go({}, "f".repeat(64))).rejects.toThrow(/plan digest differs/);
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      await expect(go({})).rejects.toThrow(/production/);
    } finally {
      process.env.NODE_ENV = env;
    }
    expect(await count(world.control, sql`select count(*)::int as n from iam.account`)).toBe(0);
  });

  it("refuses a company no longer on legacy sign-in", async () => {
    const world = await cloneWorld(template);
    const { report } = await dryRun(world.control, world.tenantOf, GPI.orgId);
    await world.control.execute(sql`update iam.company_auth_state set auth_source = 'shadow' where company_id = 2`);
    await expect(apply(world.control, world.tenantOf, { orgId: GPI.orgId, auth: await authFor(world, GPI), planDigest: report.planDigest }))
      .rejects.toThrow(BackfillRefusal);
  });
});

describe("apply", () => {
  let world: World;
  let before: { person: string; iam: string; authzGrants: string; publicControl: string };
  beforeAll(async () => {
    world = await cloneWorld(template);
    const t = world.tenantOf(TWO_MG);
    before = {
      person: await fingerprint(t, ["public"]),
      iam: await fingerprint(t, ["iam"]),
      authzGrants: JSON.stringify(await rows(t, sql`select person_id, role, source from authz.account_role order by person_id`)),
      publicControl: await fingerprint(world.control, ["public"]),
    };
    await applied(world);
  }, 300_000);

  it("makes one identity, staged account and membership per person, keeping every id, hash and restriction", async () => {
    const t = world.tenantOf(TWO_MG);
    const people = await rows<{ id: number; hash: string; must: boolean; pending: boolean; failed: number; locked: string | null; active: boolean }>(
      t,
      sql`select id::int as id, password_hash as hash, must_change_password as must, password_pending as pending, failed_logins as failed,
                 locked_until::text as locked, active from person order by id`,
    );
    const central = await rows<{ person: number; hash: string; must: boolean; pending: boolean; failed: number; locked: string | null; status: string; membership: string }>(
      world.control,
      sql`select m.company_person_id::int as person, a.password_hash as hash, a.must_change_password as must, a.password_pending as pending,
                 a.failed_logins as failed, a.locked_until::text as locked, a.status, m.status as membership
            from iam.company_membership m join iam.account a on a.id = m.account_id where m.company_id = 1 order by 1`,
    );
    expect(central.map((c) => c.person)).toEqual(people.map((p) => p.id));
    for (const p of people) {
      const c = central.find((one) => one.person === p.id);
      expect(c?.hash).toBe(p.hash);
      expect([c?.must, c?.pending, c?.failed, c?.locked]).toEqual([p.must, p.pending, p.failed, p.locked]);
      expect(c?.status).toBe("staged");
      expect(c?.membership).toBe(p.active ? "active" : "suspended");
    }
    expect(await count(world.control, sql`select count(*)::int as n from iam.session`)).toBe(0);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_auth_state where auth_source <> 'legacy'`)).toBe(0);
    expect(await count(t, sql`select count(*)::int as n from authz.identity_link`)).toBe(41);
  });

  it("changes nothing in the company's own data, its grants or the experimental iam, nor the control panel", async () => {
    const t = world.tenantOf(TWO_MG);
    expect(await fingerprint(t, ["public"])).toBe(before.person);
    expect(await fingerprint(t, ["iam"])).toBe(before.iam);
    expect(JSON.stringify(await rows(t, sql`select person_id, role, source from authz.account_role order by person_id`))).toBe(before.authzGrants);
    expect(await fingerprint(world.control, ["public"])).toBe(before.publicControl);
  });

  it("keeps the fin1 seat and the shadowed e-mail side by side, and blocks the e-mail owner from activation", async () => {
    expect(await count(world.control, sql`select count(*)::int as n from iam.login_alias_shadowed`)).toBe(3);
    const blocked = await rows<{ person: number; reason: string }>(
      world.control,
      sql`select company_person_id::int as person, reason from v2_migration.iam_activation_block where cleared_at is null order by 1, 2`,
    );
    expect(blocked).toContainEqual({ person: 116, reason: "alias_email_seat_shadow" });
    await expect(world.control.execute(sql`update iam.account set status = 'active', status_reason = null
      where id = (select account_id from iam.company_membership where company_id = 1 and company_person_id = 116)`)).rejects.toThrow();
  });

  it("is idempotent: a second run creates nothing", async () => {
    const totals = sql`select (select count(*) from iam.identity) + (select count(*) from iam.account) + (select count(*) from iam.login_alias)
                         + (select count(*) from iam.company_membership) + (select count(*) from iam.mfa)::int as n`;
    const first = await count(world.control, totals);
    const report = await applied(world);
    expect(await count(world.control, totals)).toBe(first);
    expect(report.counts.accounts).toBe(0);
    expect(report.counts.links).toBe(0);
  });

  it("refuses a second apply while one is running for the company", async () => {
    const clone = await cloneWorld(template);
    await clone.control.execute(sql`insert into iam.migration_run (company_id, mode, status) values (1, 'apply', 'running')`);
    await expect(applied(clone)).rejects.toThrow(/Another apply/);
  });
});

describe("no merging across companies, and tenant isolation", () => {
  it("one company's apply leaves the other company's database untouched and makes central rows for itself only", async () => {
    const world = await cloneWorld(template);
    const other = await fingerprint(world.tenantOf(TWO_MG), ALL);
    await applied(world, GPI);
    expect(await fingerprint(world.tenantOf(TWO_MG), ALL)).toBe(other);
    expect(await count(world.control, sql`select count(*)::int as n from iam.company_membership where company_id <> 2`)).toBe(0);
  });

  it("the same e-mail in two companies is two accounts; the alias goes where the legacy router sends it", async () => {
    const world = await cloneWorld(template);
    await applied(world, TWO_MG);
    await applied(world, GPI);
    const owners = await rows<{ company: number; person: number; alias: boolean }>(
      world.control,
      sql`select m.company_id::int as company, m.company_person_id::int as person,
                 exists (select 1 from iam.login_alias l where l.account_id = m.account_id and l.alias = 'shared.person@example.com') as alias
            from iam.company_membership m
           where (m.company_id, m.company_person_id) in ((1, 34), (2, 2)) order by 1`,
    );
    expect(owners).toEqual([{ company: 1, person: 34, alias: true }, { company: 2, person: 2, alias: false }]);
    expect(await count(world.control, sql`select count(distinct account_id)::int as n from iam.company_membership where (company_id, company_person_id) in ((1, 34), (2, 2))`)).toBe(2);
    expect(await count(world.control, sql`select count(*)::int as n from iam.credential_migration_conflict where kind = 'email_in_several_companies'`)).toBe(2);
  });
});

describe("parity with the legacy sign-in, both companies", () => {
  let world: World;
  beforeAll(async () => {
    world = await cloneWorld(template);
    await applied(world, TWO_MG);
    await applied(world, GPI);
  }, 300_000);

  it("every login string, with every remembered company, reaches the same person with the same answer", async () => {
    const { companies, snapshots } = await snapshotsOf(world.control, world.tenantOf);
    const view = await loadCentral(world.control, world.tenantOf, companies);
    const result = parity(view, snapshots);
    expect(result.differences).toEqual([]);
    expect(result.tested).toBeGreaterThan(300);
  });

  it("seat precedence, inactive people, pending passwords and the bare seat ID behave as today", async () => {
    const { companies, snapshots } = await snapshotsOf(world.control, world.tenantOf);
    const view = await loadCentral(world.control, world.tenantOf, companies);
    const both = (typed: string, org: string | null = null) => {
      const legacy = legacySignIn(snapshots, typed, org);
      expect(centralSignIn(view, snapshots, typed, org)).toEqual(legacy);
      return legacy;
    };
    expect(both("fin1@2mginc.com")).toMatchObject({ orgId: TWO_MG.orgId, personId: 5, outcome: "password" });
    expect(both(" FIN1@2MGinc.com ")).toMatchObject({ personId: 5 });
    expect(both("hos9@2mginc.com")).toMatchObject({ personId: 36, outcome: "password" });
    expect(both("p26@2mginc.com").outcome).toBe("wrong_login");
    expect(both("p9@2mginc.com")).toMatchObject({ personId: 9, outcome: "password_pending" });
    expect(both("mixed.case@2mginc.com")).toMatchObject({ personId: 33 });
    expect(both("shared.person@example.com", GPI.orgId)).toMatchObject({ orgId: TWO_MG.orgId, personId: 34 });
    expect(both("gpi1", GPI.orgId)).toMatchObject({ orgId: GPI.orgId, personId: 3 });
    expect(both("gpi1").outcome).toBe("wrong_login");
    expect(both("hos2")).toMatchObject({ personId: 13 });
  });

  it("legacy.ts chooses the company exactly as the live registry's byLoginEmail does", async () => {
    const { snapshots } = await snapshotsOf(world.control, world.tenantOf);
    const places: Places = {
      open: (name) => (name === null ? world.tenantOf(TWO_MG) : world.tenantOf(GPI)),
      make: async () => "unused",
      control: async () => world.control,
    };
    const list = await openCompanies({
      control: world.control, places, home: { name: "2MG Inc.", code: "2MG", loginDomain: "2mginc.com" },
      ready: async () => ({ fetch: () => new Response("") }),
    });
    const emails = snapshots.flatMap((s) => s.people.map((p) => p.email)).filter((e): e is string => !!e).map((e) => e.toLowerCase());
    for (const email of [...emails, "nobody@2mginc.com", "nobody@getmeds.ph"]) {
      const live = (await list.byLoginEmail(email)) ?? list.byDomain(email.slice(email.lastIndexOf("@") + 1));
      const mine = legacyCompany(snapshots, email, null);
      if (live) expect(mine.company.orgId).toBe(live.ref.orgId);
    }
  });
});
