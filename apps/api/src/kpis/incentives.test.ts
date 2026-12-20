// Sales incentives by My KPIs (20 Dec 2026): the CEO's slabs, the one slab reached for the whole
// month, the seller's own line on My KPIs, and HR's step onto the next payroll.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { seedDemoCustomers } from "../customers/seed";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { shiftMonth } from "../hr/pay-rules";
import { todayManila } from "../inventory/rules";
import { seedDemoInventory } from "../inventory/seed";
import { seedDemoOrders } from "../orders/seed";
import { seedDemo } from "../seed";
import type { IncentivesPage, KpiPanel, Me } from "../types";
import { incentiveOf } from "./incentives";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

const now = todayManila().slice(0, 7);
const last = shiftMonth(now, -1);
const slabs = [
  { fromPercent: 80, salesBps: 100, fixed: 0 },
  { fromPercent: 100, salesBps: 200, fixed: 200_000 },
];

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoInventory(db);
  await seedDemoCustomers(db);
  await seedDemoOrders(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "ryan", "daniel"]) {
    const response = await send("", "/api/auth/login", { email: `${name}@2mg.test`, password: PASSWORD });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
});

describe("the arithmetic", () => {
  it("the highest slab reached counts for the whole month; below the first, nothing", () => {
    expect(incentiveOf(slabs, 7_000_000, 10_000_000)).toEqual({
      amount: 0,
      reached: null,
      next: { fromPercent: 80, amount: 80_000, salesNeeded: 1_000_000 },
    });
    // 90%: 1% of ₱90,000 = ₱900; the next slab needs ₱10,000 more and pays 2% of ₱100,000 + ₱2,000.
    expect(incentiveOf(slabs, 9_000_000, 10_000_000)).toEqual({
      amount: 90_000,
      reached: 80,
      next: { fromPercent: 100, amount: 400_000, salesNeeded: 1_000_000 },
    });
    // 120%: 2% of ₱120,000 + ₱2,000, not added on the 80% slab.
    expect(incentiveOf(slabs, 12_000_000, 10_000_000)).toEqual({ amount: 440_000, reached: 100, next: null });
    expect(incentiveOf(slabs, 12_000_000, 0)).toBeNull();
    expect(incentiveOf([], 12_000_000, 10_000_000)).toBeNull();
  });
});

describe("the CEO's slabs and the seller's line", () => {
  it("only the CEO sets them, never for a month gone by, each slab paying something", async () => {
    expect((await send("helen", "/api/incentives/plan", { startsOn: now, slabs })).status).toBe(403);
    expect((await send("ryan", "/api/incentives/plan", { startsOn: now, slabs })).status).toBe(403);
    expect((await send("naresh", "/api/incentives/plan", { startsOn: last, slabs })).status).toBe(400);
    expect(
      (await send("naresh", "/api/incentives/plan", { startsOn: now, slabs: [{ fromPercent: 80, salesBps: 0, fixed: 0 }] })).status,
    ).toBe(400);
    expect((await send("naresh", "/api/incentives/plan", { startsOn: now, slabs: [slabs[0], slabs[0]] })).status).toBe(400);
    expect((await send("naresh", "/api/incentives/plan", { startsOn: now, slabs })).status).toBe(200);
  });

  it("the seller sees their own on My KPIs, on the KPI's own sales and target", async () => {
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by) values (${ids.ryan}, ${`${now}-01`}::date, 100, ${ids.daniel})
        on conflict (person_id, month) do update set amount = excluded.amount`,
    );
    const panel = (await (await get("ryan", "/api/kpis/me")).json()) as KpiPanel;
    const own = panel.own as NonNullable<KpiPanel["own"]>;
    expect(own.sales).toBeGreaterThan(100);
    expect(own.incentive).toEqual(incentiveOf(slabs, own.sales, 100));
    expect(own.incentive?.reached).toBe(100);
  });

  it("pay is the CEO's and HR's: a seller or a lead can't open the list", async () => {
    expect((await get("ryan", "/api/incentives")).status).toBe(403);
    expect((await get("daniel", "/api/incentives")).status).toBe(403);
    const page = (await (await get("naresh", "/api/incentives")).json()) as IncentivesPage;
    expect(page.plan?.slabs).toEqual(slabs);
    expect(page.can).toEqual({ setPlan: true, send: false });
    const ryan = page.rows.find((one) => one.personId === ids.ryan);
    expect(ryan?.amount).toBe(incentiveOf(slabs, ryan?.sales ?? 0, 100)?.amount);
    expect(page.total).toBe(page.rows.reduce((sum, one) => sum + one.amount, 0));
  });

  it("a change for a later month waits; this month keeps its slabs", async () => {
    const later = shiftMonth(now, 1);
    await send("naresh", "/api/incentives/plan", { startsOn: later, slabs: [{ fromPercent: 90, salesBps: 300, fixed: 0 }] });
    const page = (await (await get("helen", "/api/incentives")).json()) as IncentivesPage;
    expect(page.plan?.slabs).toEqual(slabs);
    expect(page.coming?.startsOn).toBe(later);
    expect(page.can.setPlan).toBe(false);
  });
});

describe("HR adds a finished month to the next payroll", () => {
  it("refuses a month still running", async () => {
    const response = await send("helen", `/api/incentives/${now}/send`);
    expect(response.status).toBe(409);
  });

  it("last month: one line on this month's payslip, the figures kept, never sent twice", async () => {
    // Last month counted by a plan made then, with a target and one of Ryan's invoices in it.
    const [plan] = await rows<{ id: number }>(
      db,
      sql`insert into incentive_plan (starts_on, made_by) values (${`${last}-01`}::date, ${ids.naresh}) returning id::int as id`,
    );
    await db.execute(
      sql`insert into incentive_slab (plan_id, from_percent, sales_bps, fixed) values (${plan?.id as number}, 50, 500, 100000)`,
    );
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by) values (${ids.ryan}, ${`${last}-01`}::date, 100, ${ids.daniel})`,
    );
    await db.execute(
      sql`update invoice set issued_on = ${`${last}-15`}::date where id = (select i.id from invoice i join sales_order o on o.id = i.order_id
        where o.medrep_id = ${ids.ryan} and i.status <> 'cancelled' order by i.id limit 1)`,
    );
    expect((await send("naresh", `/api/incentives/${last}/send`)).status).toBe(403);
    const before = (await (await get("helen", `/api/incentives?month=${last}`)).json()) as IncentivesPage;
    expect(before.can.send).toBe(true);
    const ryan = before.rows.find((one) => one.personId === ids.ryan) as IncentivesPage["rows"][number];
    expect(ryan.amount).toBe(Math.round((ryan.sales * 500) / 10_000) + 100_000);

    const sent = await send("helen", `/api/incentives/${last}/send`);
    expect(sent.status).toBe(200);
    expect(await sent.json()).toMatchObject({ payMonth: now });
    const [line] = await rows<{ amount: number; label: string; kind: string; taxable: boolean }>(
      db,
      sql`select amount, label, kind, taxable from pay_adjustment where person_id = ${ids.ryan} and month = ${now} and removed_at is null`,
    );
    expect(line).toMatchObject({ amount: ryan.amount, kind: "earning", taxable: true });
    expect(line?.label).toMatch(/^Sales incentive, /);

    const after = (await (await get("helen", `/api/incentives?month=${last}`)).json()) as IncentivesPage;
    expect(after.sent?.payMonth).toBe(now);
    expect(after.can.send).toBe(false);
    // No salary on record: no payslip is made for him until there is, and the page says so.
    expect(after.rows.find((one) => one.personId === ids.ryan)).toMatchObject({ amount: ryan.amount, paid: "no_salary" });
    await db.execute(sql`update employee set salary = 2500000 where person_id = ${ids.ryan}`);
    const paid = (await (await get("helen", `/api/incentives?month=${last}`)).json()) as IncentivesPage;
    expect(paid.rows.find((one) => one.personId === ids.ryan)?.paid).toBe("on_payroll");
    expect((await send("helen", `/api/incentives/${last}/send`)).status).toBe(409);
    const [told] = await rows<{ count: number }>(
      db,
      sql`select count(*)::int as count from notification where person_id = ${ids.ryan} and kind = 'incentive'`,
    );
    expect(told?.count).toBe(1);

    // HR takes the line off the payslip: the page says so; the month is not sent again.
    const [lineId] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from pay_adjustment where person_id = ${ids.ryan} and month = ${now} and removed_at is null`,
    );
    expect((await send("helen", `/api/hr/payroll/lines/${lineId?.id}/remove`)).status).toBeLessThan(300);
    const off = (await (await get("helen", `/api/incentives?month=${last}`)).json()) as IncentivesPage;
    expect(off.rows.find((one) => one.personId === ids.ryan)?.paid).toBe("removed");
    expect(off.can.send).toBe(false);
  });
});
