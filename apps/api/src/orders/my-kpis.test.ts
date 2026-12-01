// A MedRep's own figures on their Home (orders/my-kpis.ts), 29 Nov: "Total submitted" leaves the
// cancelled out, in the count and in the money, as My KPIs' "Orders raised" does; the cancelled
// have their own figure. And the score's best next step, in words.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { KpiPanel, MyKpiLists, MyKpis, ScoreCard } from "../types";
import { nextStep } from "./my-kpis";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("a MedRep's Home figures", () => {
  it("leave a cancelled order out of Total submitted, in the count and the money, and count it apart", async () => {
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    const [customer] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Kpi Test Hospital', 'hospital', 'Pasay', ${ryan?.id}) returning id::int as id`,
    );
    const before = await read<MyKpis>("ryan", "/api/orders/kpis");
    const month = await read<MyKpis>("ryan", "/api/orders/kpis?period=month");
    for (const [status, total] of [
      ["pending_approval", 12000],
      ["cancelled", 5000],
    ] as const)
      await db.execute(
        sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
          values (${customer?.id}, ${ryan?.id}, ${ryan?.id}, ${status}, 'cod', ${total}, now())`,
      );
    const after = await read<MyKpis>("ryan", "/api/orders/kpis");
    expect(after.submitted - before.submitted).toBe(1);
    expect(after.submittedValue - before.submittedValue).toBe(12000);
    expect(after.cancelled - before.cancelled).toBe(1);
    // The same as the day's count the Home's other figures read.
    expect(after.submitted).toBe(after.todayOrders);
    const monthAfter = await read<MyKpis>("ryan", "/api/orders/kpis?period=month");
    expect(monthAfter.submitted - month.submitted).toBe(1);
    expect(monthAfter.submitted).toBe(monthAfter.monthOrders);
    expect(monthAfter.submittedValue).toBe(monthAfter.monthValue);
  });
});

describe("the score's best next step", () => {
  const kpi = (over: Partial<ScoreCard["kpis"][number]>): ScoreCard["kpis"][number] => ({
    key: "nbd",
    label: "NBD · new prescribing doctors",
    how: "",
    weight: 30,
    unit: "count",
    value: 3,
    points: 18,
    band: "Developing",
    next: { value: 5, points: 24 },
    note: "",
    ...over,
  });

  it("names the step that adds the most points, in words", () => {
    const card = {
      capped: false,
      total: 28,
      max: 55,
      kpis: [
        kpi({}),
        kpi({ key: "crr", label: "CRR · doctors prescribing again", unit: "%", value: 50, points: 12, next: { value: 60, points: 18 } }),
        kpi({ key: "pap", label: "PAP · assistance approved", value: 3, points: 15, next: { value: 5, points: 20 }, weight: 25 }),
        kpi({ key: "hit", label: "HIT · hospital formulary listings", value: null, points: null, next: null, weight: 15 }),
      ],
    };
    // NBD and CRR both add 6: the nearer (2 doctors) first.
    expect(nextStep(card)).toEqual({ code: "NBD", words: "2 more new doctors", points: 6 });
    expect(nextStep({ ...card, kpis: card.kpis.slice(1) })).toEqual({ code: "CRR", words: "doctors prescribing again up to 60%", points: 6 });
    expect(nextStep({ ...card, kpis: [card.kpis[2] as ScoreCard["kpis"][number]] })).toEqual({ code: "PAP", words: "2 more guarantee letters", points: 5 });
  });

  it("puts a failing gate first when it caps the card, and says nothing at the top", () => {
    const gate = kpi({ key: "ccf", label: "CCF · doctor coverage (gate)", weight: 0, unit: "%", value: 50, points: null, next: { value: 80, points: 0 } });
    expect(nextStep({ capped: true, total: 70, max: 85, kpis: [kpi({}), gate] })).toEqual({ code: "CCF", words: "doctor coverage to 80% lifts the cap", points: 0 });
    expect(nextStep({ capped: false, total: 30, max: 30, kpis: [kpi({ value: 9, points: 30, next: null })] })).toBeNull();
  });
});

describe("the rows behind My Own KPI (29 Nov, walk-mr1 #13)", () => {
  it("lists each figure's rows by its own rule: as many as the figure, the same sales", async () => {
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    const [sarla] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'sarla@2mg.test'`);
    const [medicine] = await rows<{ id: number }>(db, sql`select id::int as id from medicine order by id limit 1`);
    const [customer] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Lists Test Hospital', 'hospital', 'Pasay', ${ryan?.id}) returning id::int as id`,
    );
    const today = todayManila();
    let n = 0;
    const order = async (status: string, raisedBy: number | undefined, invoiced: boolean) => {
      n += 1;
      const [made] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (code, customer_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
          values (${`2MG-LIST-${n}`}, ${customer?.id}, ${ryan?.id}, ${raisedBy}, ${status}, 'cod', 11200, now()) returning id::int as id`,
      );
      await db.execute(
        sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price) values (${made?.id}, ${medicine?.id}, 2, 'hospital', 5600, 5600)`,
      );
      if (invoiced)
        await db.execute(
          sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, by_person)
            values (${`SI-LIST-${n}`}, ${made?.id}, ${customer?.id}, '2mg', 'cod', ${today}::date, ${today}::date, 11200, ${ryan?.id})`,
        );
      return made?.id as number;
    };
    await order("ready_for_dispatch", ryan?.id, true);
    const forHim = await order("ready_for_dispatch", sarla?.id, true);
    const waiting = await order("pending_approval", ryan?.id, false);
    const held = await order("on_hold", ryan?.id, false);

    const kpi = (await (await app.request("/api/kpis/me", { headers: { cookie: cookies.ryan as string } })).json()) as KpiPanel;
    const lists = (await (await app.request("/api/my/kpi-lists", { headers: { cookie: cookies.ryan as string } })).json()) as MyKpiLists;
    const own = kpi.own as NonNullable<KpiPanel["own"]>;
    const sum = (list: { sales: number }[]) => list.reduce((total, one) => total + one.sales, 0);
    expect(lists.month).toBe(today.slice(0, 7));
    expect(lists.invoices.length).toBe(own.ordersInvoiced);
    expect(sum(lists.invoices)).toBe(own.sales);
    expect(new Set(lists.invoices.filter((one) => one.newCustomer).map((one) => one.customerId)).size).toBe(own.newCustomers);
    expect(sum(lists.invoices.filter((one) => one.raisedBy))).toBe(own.enteredForMe);
    expect(lists.invoices.find((one) => one.orderId === forHim)?.raisedBy).toBe("Sarla");
    expect(lists.raised.length).toBe(own.ordersRaised);
    expect(lists.held.length).toBe(own.ordersHeld);
    expect(lists.held.map((one) => one.orderId)).toContain(held);
    expect(lists.waiting.length).toBe(own.waitingOrders);
    expect(sum(lists.waiting)).toBe(own.waitingSales);
    expect(lists.waiting.map((one) => one.orderId)).toContain(waiting);
    expect(own.ordersInvoiced).toBeGreaterThanOrEqual(2);
    // The CEO's panel is the company's: no own lists.
    expect((await app.request("/api/my/kpi-lists", { headers: { cookie: cookies.naresh as string } })).status).toBe(403);
  });
});
