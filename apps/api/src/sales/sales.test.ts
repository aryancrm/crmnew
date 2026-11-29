import { type SQL, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type {
  Catalogue,
  CeoHome,
  ChannelFigures,
  CompanyTreeData,
  MyOrders,
  OrderDetail,
  TargetList,
  TeamSales,
} from "../types";
import { monthFacts, paceTone, sameDaysBefore } from "./rules";
import { SHEET_PLACE } from "./service";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let credit: number;
let medicine: { id: number; price: number };
const month = todayManila().slice(0, 7);

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

/** Ryan places it and Sarla approves it (its invoice is made then: it is sold); with `invoice`,
 *  Fiona also checks it and lets it go to Dispatch. */
async function order(qty: number, invoice: boolean): Promise<{ id: number; total: number }> {
  const placed = (await (
    await post("ryan", "/api/orders", {
      customerId: credit,
      items: [{ medicineId: medicine.id, qty, priceKind: "hospital" }],
    })
  ).json()) as { id: number };
  expect((await post("sarla", await ticked(db, `/api/orders/${placed.id}/approve`))).status).toBe(200);
  if (invoice)
    expect((await post("fiona", `/api/finance/orders/${placed.id}/invoice`)).status).toBe(200);
  const detail = (await (await get("ryan", `/api/orders/${placed.id}`)).json()) as OrderDetail;
  return { id: placed.id, total: detail.order.total };
}

let sold = 0;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "vanessa", "sarla", "fiona", "naresh", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  credit = (
    (await (
      await post("sarla", "/api/customers", {
        kind: "hospital",
        name: "Olivarez General Hospital",
        city: "Parañaque",
        paymentTerms: "days",
        paymentDays: 30,
      })
    ).json()) as { id: number }
  ).id;
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find(
    (item) => item.prices.hospital !== undefined && item.total >= 500,
  );
  if (!row) throw new Error("the fixture has no medicine with a hospital price and stock");
  medicine = { id: row.id, price: row.prices.hospital as number };
  // Four orders approved, so invoiced and sold (Aryan, 17 Nov: the invoice is made when
  // Management approves): two past Finance, one waiting for Finance, one on hold.
  sold += (await order(20, true)).total;
  sold += (await order(10, true)).total;
  sold += (await order(5, false)).total;
  const held = await order(3, false);
  sold += held.total;
  await post("fiona", `/api/orders/${held.id}/hold`, { reason: "Customer's account to check" });
  const ryanId = (await read<TargetList>("vanessa", `/api/targets?month=${month}`)).rows.find(
    (row) => row.name === "Ryan",
  )?.personId;
  expect(
    (await post("vanessa", "/api/targets", { personId: ryanId, month, amount: sold * 4 })).status,
  ).toBe(200);
});

describe("the rules", () => {
  it("knows how far through the month we are and where a figure stands against it", () => {
    const facts = monthFacts("2026-11", new Date("2026-11-15T04:00:00Z"));
    expect(facts).toMatchObject({
      month: "2026-11",
      today: "2026-11-15",
      running: true,
      pace: 0.5,
      daysLeft: 15,
      monthLabel: "November 2026",
    });
    expect(monthFacts("2026-10", new Date("2026-11-15T04:00:00Z"))).toMatchObject({
      running: false,
      pace: 1,
      daysLeft: 0,
    });
    expect(monthFacts("2027-01", new Date("2026-11-15T04:00:00Z")).month).toBe("2026-11");
    expect(paceTone(50, 100, 0.5)).toBe("on");
    expect(paceTone(30, 100, 0.5)).toBe("behind");
    expect(paceTone(20, 100, 0.5)).toBe("far");
    expect(paceTone(2, 100, 0.1)).toBe("behind");
    expect(paceTone(50, null, 0.5)).toBe("none");
    expect(sameDaysBefore({ month: "2026-03", today: "2026-03-30", running: true })).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(sameDaysBefore({ month: "2026-10", today: "2026-11-15", running: false })).toEqual({
      from: "2026-09-01",
      to: "2026-09-30",
    });
  });
});

describe("a team's month", () => {
  it("counts what was invoiced against the target, for the team lead and the head above him", async () => {
    const lead = await read<TeamSales>("daniel", "/api/team/sales");
    const ryan = lead.people.find((row) => row.name === "Ryan");
    expect(ryan).toMatchObject({
      sold,
      target: sold * 4,
      pct: 25,
      placed: 4,
      waiting: 1,
      held: 1,
      depth: 0,
      area: "HOS | Pasay",
    });
    expect(lead.total).toMatchObject({ sold, target: sold * 4 });
    expect(lead.stopped.map((row) => row.reason)).toEqual(["Customer's account to check"]);
    expect(lead.lead?.name).toBe("Daniel");

    const head = await read<TeamSales>("vanessa", "/api/team/sales");
    expect(head.people.map((row) => [row.name, row.depth])).toEqual([
      ["Daniel", 0],
      ["Ryan", 1],
    ]);
    expect(head.total.sold).toBe(sold);
    expect((await get("ryan", "/api/team/sales")).status).toBe(403);
    expect((await get("sarla", "/api/team/sales")).status).toBe(403);
  });

  it("is the whole company for the CEO, and a month gone by is its own", async () => {
    const all = await read<TeamSales>("naresh", "/api/team/sales");
    expect(all.lead).toBeNull();
    expect(all.total.sold).toBe(sold);
    expect(all.people.some((row) => row.name === "Jane")).toBe(true);
    const before = await read<TeamSales>("naresh", "/api/team/sales?month=2020-01");
    expect(before).toMatchObject({ month: "2020-01", running: false, pace: 1 });
    expect(before.total.sold).toBe(0);
  });

  it("shows the MedRep and the targets page the same sold figure", async () => {
    const mine = await read<MyOrders>("ryan", "/api/orders/mine");
    expect(mine.sales).toMatchObject({ value: sold, orders: 4, target: sold * 4 });
    const targets = await read<TargetList>("vanessa", "/api/targets");
    expect(targets.rows.find((row) => row.name === "Ryan")?.sold).toBe(sold);
  });
});

describe("the channels and the CEO", () => {
  it("adds each channel's sales against its people's targets", async () => {
    const channels = await read<{ channels: ChannelFigures[] }>("naresh", "/api/channel-sales");
    const hosp = channels.channels.find((row) => row.code === "HOSP");
    expect(hosp).toMatchObject({ sold, target: sold * 4, pct: 25, head: "Vanessa" });
    expect(channels.channels.find((row) => row.code === "ONLINE")).toMatchObject({
      sold: 0,
      target: null,
      tone: "none",
    });
    expect((await get("ryan", "/api/channel-sales")).status).toBe(403);
  });

  it("draws the CEO Home from the same figures", async () => {
    const home = await read<CeoHome>("naresh", "/api/ceo/home");
    expect(home.sales).toMatchObject({ achieved: sold, target: sold * 4, pct: 25, collected: 0 });
    // The channels are the Company tree's boxes under each business (22 Nov): they add up to it.
    expect(home.sales.channels.filter((row) => row.business === "Hospital Division").reduce((sum, row) => sum + row.sold, 0)).toBe(sold);
    expect(home.sales.channels.reduce((sum, row) => sum + row.sold, 0)).toBe(sold);
    expect(home.money.owed).toBe(sold);
    expect(home.orders).toMatchObject({ finance: 1, onHold: 1 });
    expect(home.alerts.map((alert) => alert.text)).toContain("1 order is on hold");
    expect(home.sales.collectedBefore.from.slice(8)).toBe("01");
    expect((await read<CeoHome>("admin", "/api/ceo/home")).sales.achieved).toBe(sold);
    expect((await get("ryan", "/api/ceo/home")).status).toBe(403);
    expect((await get("sarla", "/api/ceo/home")).status).toBe(403);
  });

  it("says owed money by one rule, what waits apart and named, the suppliers' openings apart from the bills (29 Nov)", async () => {
    const before = await read<CeoHome>("naresh", "/api/ceo/home");
    const [ryan] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
        where p.email = 'ryan@2mg.test' limit 1`,
    );
    const customer = async (name: string, area: SQL = sql`null`, by: SQL = sql`${ryan?.id}`) =>
      (await rows<{ id: number }>(db, sql`insert into customer (name, kind, area_id, added_by) values (${name}, 'patient', ${area}, ${by}) returning id::int as id`))[0]
        ?.id as number;
    const sale = async (o: { customer: number; terms: string; status: string; checked: boolean; total: number; type?: string; code: string }) => {
      const [made] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, order_type, source, submitted_at, finance_checked_at)
          values (${o.customer}, ${ryan?.id}, ${ryan?.id}, ${ryan?.seat}, ${o.status}, ${o.terms}, ${o.total}, ${o.type ?? null}, ${o.type ? "PCSO" : null}, now(),
            ${o.checked ? sql`now()` : sql`null`}) returning id::int as id`,
      );
      await db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
          values (${o.code}, ${made?.id}, ${o.customer}, '2mg', ${o.terms}, current_date, current_date + 30, ${o.total}, 'open', ${ryan?.id})`,
      );
    };
    // Paid in advance, Finance hasn't checked the money: not owed, said apart.
    await sale({ customer: await customer("CEO Advance Patient"), terms: "advance", status: "finance_check", checked: false, total: 295764, code: "INV-CEO-ADV" });
    // A letter's order delivered, the agency hasn't paid: owed, the agency's.
    const letter = await customer("CEO Letter Patient");
    await sale({ customer: letter, terms: "days", status: "completed", checked: true, total: 21600, type: "gl", code: "INV-CEO-GL" });
    // A supplier's opening balance from Zoho Books and one unpaid bill of ₱500.
    const [supplier] = await rows<{ id: number }>(
      db,
      sql`insert into supplier (name, opening_payables) values ('Opening Balance Pharma', 160000000) returning id::int as id`,
    );
    await db.execute(
      sql`insert into book_doc (kind, number, doc_date, status, supplier_id, total, balance)
        values ('bill', 'BILL-CEO-1', current_date, 'open', ${supplier?.id}, 50000, 50000)`,
    );
    const home = await read<CeoHome>("naresh", "/api/ceo/home");
    expect(home.money.owed).toBe(before.money.owed + 21600);
    expect(home.money.awaitingCheck).toEqual({
      amount: (before.money.awaitingCheck?.amount ?? 0) + 295764,
      orders: (before.money.awaitingCheck?.orders ?? 0) + 1,
    });
    expect(home.money.agency?.amount).toBe((before.money.agency?.amount ?? 0) + 21600);
    expect(home.money.agency?.customers.find((one) => one.customerId === letter)).toEqual({ customerId: letter, amount: 21600, agency: "PCSO" });
    // The bills alone open the bills list; the openings are their own line.
    expect(home.money.billsOpen).toBe(before.money.billsOpen + 1);
    expect(home.money.billsValue).toBe(before.money.billsValue + 50000);
    expect(home.money.openingPayables).toEqual({
      amount: (before.money.openingPayables?.amount ?? 0) + 160000000,
      suppliers: (before.money.openingPayables?.suppliers ?? 0) + 1,
    });
  });

  it("puts every customer in one channel row, a lead's own in his box, so the rows add up (29 Nov)", async () => {
    // Daniel (a district coach) adds a customer of his own (no HQ: his own line, PLAN 295); the
    // office adds one in no HQ.
    await db.execute(
      sql`insert into customer (name, kind, added_by) select 'Daniel Own Clinic', 'hospital', p.id from person p where p.email = 'daniel@2mg.test'`,
    );
    await db.execute(
      sql`insert into customer (name, kind, added_by) select 'Office Walk In', 'patient', p.id from person p where p.email = 'sarla@2mg.test'`,
    );
    const home = await read<CeoHome>("naresh", "/api/ceo/home");
    expect(home.sales.channels.reduce((sum, row) => sum + (row.customers ?? 0), 0)).toBe(home.customers.total);
    // Daniel's own customer counts in the box his own seat leads.
    const [box] = await rows<{ id: number }>(
      db,
      sql`with recursive ${SHEET_PLACE} select pl.box::int as id from seat s join seat_holder h on h.seat_id = s.id and h.ends_on is null
        join person p on p.id = h.person_id join place pl on pl.id = s.unit_id where p.email = 'daniel@2mg.test' and s.lead limit 1`,
    );
    const row = home.sales.channels.find((one) => one.id === box?.id);
    const [inHqs] = await rows<{ n: number }>(
      db,
      sql`with recursive ${SHEET_PLACE} select count(*)::int as n from customer c where c.active and c.area_id in
        (select s.area_id from seat s join place pl on pl.id = s.unit_id where pl.box = ${box?.id} and s.area_id is not null)`,
    );
    expect(row?.customers).toBeGreaterThanOrEqual((inHqs?.n ?? 0) + 1);
  });

  it("gives the company tree its areas, holders, managers and figures", async () => {
    const tree = await read<CompanyTreeData>("naresh", "/api/company/tree");
    expect(tree.ceo).toBe("Naresh");
    const pasay = tree.territories.find((row) => row.name === "HOS | Pasay");
    expect(pasay).toMatchObject({
      holder: "Ryan",
      manager: "Daniel",
      achieved: sold,
      target: sold * 4,
    });
    const hosp = tree.channels.find((row) => row.code === "HOSP");
    expect(hosp).toMatchObject({ head: "Vanessa", crmAchieved: 0 });
    expect(tree.people.find((row) => row.name === "Ryan")).toMatchObject({
      rep: true,
      reportsToId: tree.people.find((row) => row.name === "Daniel")?.id,
    });
    expect((await get("daniel", "/api/company/tree")).status).toBe(403);
  });
});
