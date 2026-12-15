// The one-time data steps (29 Nov): each runs once on a database, a failed one is kept with why and
// tried again, and the old chart's removal finds nothing to do where there is none of it.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "../seed";
import { runDataSteps } from "./data-steps";
import { type Database, openDatabase, rows } from "./index";
import { migrate } from "./migrate";

let db: Database;
beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
});

const outcome = async (name: string) =>
  (await rows<{ outcome: string }>(db, sql`select outcome from data_step where name = ${name}`))[0]?.outcome ?? null;

describe("one-time data steps", () => {
  it("runs a step once, keeps a failed one with why and tries it again at the next start", async () => {
    let runs = 0;
    let fail = true;
    const said: string[] = [];
    const steps = [
      { name: "test once", run: async () => void runs++ },
      {
        name: "test fails first",
        run: async () => {
          if (fail) throw new Error("not yet");
        },
      },
    ];
    await runDataSteps(db, (line) => said.push(line), steps);
    await runDataSteps(db, (line) => said.push(line), steps);
    expect(runs).toBe(1);
    expect(await outcome("test once")).toBe("done");
    expect(await outcome("test fails first")).toBe("failed: not yet");
    fail = false;
    await runDataSteps(db, (line) => said.push(line), steps);
    expect(await outcome("test fails first")).toBe("done");
    expect(said.some((line) => line.includes("test fails first: failed: not yet"))).toBe(true);
  });

  it("the old chart's removal changes nothing where there is none of it", async () => {
    const before = await rows<{ n: number }>(db, sql`select (select count(*) from org_unit) + (select count(*) from person) + (select count(*) from seat) as n`);
    await runDataSteps(db, () => {});
    expect(await outcome("2026-11-28 hq-phase1")).toBe("done");
    const after = await rows<{ n: number }>(db, sql`select (select count(*) from org_unit) + (select count(*) from person) + (select count(*) from seat) as n`);
    expect(after[0]?.n).toBe(before[0]?.n);
  });

  it("gives live the 30 Nov places once, only where nothing is given yet (1 Dec)", async () => {
    // The two businesses as live has them (the demo company names its own differently).
    for (const name of ["Hospital Division", "Prescription Business"])
      await db.execute(sql`insert into org_unit (name, kind, parent_id)
        select ${name}, 'business', (select id from org_unit where kind = 'company')
        where not exists (select 1 from org_unit where name = ${name} and kind = 'business')`);
    await db.execute(sql`delete from data_step where name = '2026-12-01 places-given'`);
    await runDataSteps(db, () => {});
    expect(await outcome("2026-12-01 places-given")).toBe("done");
    const given = await rows<{ unit: string; n: number }>(
      db,
      sql`select u.name as unit, count(*)::int as n from place_grant g join org_unit u on u.id = g.unit_id where g.ended_at is null group by u.name`,
    );
    const units = await rows<{ name: string }>(db, sql`select name from org_unit where active and kind = 'business' and name in ('Hospital Division', 'Prescription Business')`);
    expect(units.length).toBe(2);
    expect(given.find((one) => one.unit === "Hospital Division")?.n).toBe(18);
    expect(given.find((one) => one.unit === "Prescription Business")?.n).toBe(12);
    // A CRM where places are given already keeps its own: the step changes nothing there.
    const step = (await import("./data-steps")).DATA_STEPS.find((one) => one.name === "2026-12-01 places-given");
    const before = await rows<{ n: number }>(db, sql`select count(*)::int as n from place_grant`);
    const said: string[] = [];
    await step?.run(db, (line) => said.push(line));
    expect(said.join(" ")).toContain("nothing changed");
    expect((await rows<{ n: number }>(db, sql`select count(*)::int as n from place_grant`))[0]?.n).toBe(before[0]?.n);
  });
});

describe("prices are Inventory's (14 Dec)", () => {
  it("moves the price, promo and offer rights from Management's set to Inventory's, once", async () => {
    const { syncAuthz } = await import("../access/sync");
    const { DATA_STEPS } = await import("./data-steps");
    await syncAuthz(db);
    const holders = async (code: string) =>
      (
        await rows<{ role: string }>(
          db,
          sql`select replace(s.code, 'role:', '') as role from authz.permission_set_item i
                join authz.permission_set s on s.id = i.set_id
               where i.permission = ${code} and s.code in ('role:management', 'role:inventory', 'role:ceo') order by 1`,
        )
      ).map((one) => one.role);
    // A company made before the change: Management holds it, Inventory does not.
    await db.execute(sql`delete from authz.permission_set_item i using authz.permission_set s
      where i.set_id = s.id and s.code = 'role:inventory' and i.permission = 'inventory.prices.update'`);
    await db.execute(sql`insert into authz.permission_set_item (set_id, permission)
      select id, 'inventory.prices.update' from authz.permission_set where code = 'role:management' on conflict do nothing`);
    expect(await holders("inventory.prices.update")).toEqual(["ceo", "management"]);
    const [before] = await rows<{ version: number }>(db, sql`select version::int as version from authz.state`);

    const step = DATA_STEPS.filter((one) => one.name === "2026-12-14 prices-are-inventorys");
    await db.execute(sql`delete from data_step where name = '2026-12-14 prices-are-inventorys'`);
    const said: string[] = [];
    await runDataSteps(db, (line) => said.push(line), step);
    for (const code of ["inventory.prices.update", "inventory.promo.create", "inventory.offer.create", "inventory.promo.end", "inventory.offer.end"])
      expect(await holders(code)).toEqual(["ceo", "inventory"]);
    const [after] = await rows<{ version: number }>(db, sql`select version::int as version from authz.state`);
    expect(after?.version).toBeGreaterThan(before?.version ?? 0);
    expect(said.join(" ")).toContain("Inventory's now");
  });
});

describe("the Online desk reads its own reports (15 Dec)", () => {
  it("gives the desk and Management the report rights in a company made before, once", async () => {
    const { syncAuthz } = await import("../access/sync");
    const { DATA_STEPS } = await import("./data-steps");
    await syncAuthz(db);
    const holds = async (set: string, permission: string) =>
      (
        await rows<{ ok: boolean }>(
          db,
          sql`select exists (select 1 from authz.permission_set_item i join authz.permission_set s on s.id = i.set_id
                where s.code = ${set} and i.permission = ${permission}) as ok`,
        )
      )[0]?.ok;
    // A company made before: the desk has none of them.
    await db.execute(sql`delete from authz.permission_set_item i using authz.permission_set s
      where i.set_id = s.id and s.code in ('role:online', 'role:management')
        and i.permission in ('reports.desk_reports.view', 'reports.maker_enquiries.view', 'online.business_sources.view')`);
    expect(await holds("role:online", "reports.desk_reports.view")).toBe(false);
    await db.execute(sql`delete from data_step where name = '2026-12-15 online-reads-its-reports'`);
    const said: string[] = [];
    await runDataSteps(db, (line) => said.push(line), DATA_STEPS.filter((one) => one.name === "2026-12-15 online-reads-its-reports"));
    for (const permission of ["reports.desk_reports.view", "reports.maker_enquiries.view", "online.business_sources.view"])
      expect(await holds("role:online", permission)).toBe(true);
    expect(await holds("role:management", "reports.maker_enquiries.view")).toBe(true);
    expect(said.join(" ")).toContain("5 permissions given");
  });
});
