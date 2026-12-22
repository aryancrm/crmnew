// Amounts above ₱21,474,836.47 (the audit of 22 Dec 2026, C1). Money is kept as a large whole
// number, but about 160 reads passed it through a small one: one credit limit, order or purchase
// over that line broke Management's queue, the orders board and the customers lists for good.
// This walks a ₱30,000,000 order down the whole line and opens the screens that broke.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { seedDemoCustomers } from "../customers/seed";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoInventory } from "../inventory/seed";
import { seedDemo } from "../seed";

const PASSWORD = "Big-money-test-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital = 0;
let medicine = 0;
let order = 0;
let invoice = 0;

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, { method, headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });
const message = async (response: Response) => ((await response.clone().json()) as { error?: { message: string } }).error?.message;
const opens = async (pages: [string, string][]) => {
  const broken: string[] = [];
  for (const [who, path] of pages) {
    const answer = await get(who, path);
    if (answer.status !== 200) broken.push(`${answer.status} ${path} as ${who}`);
  }
  return broken;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoInventory(db);
  await seedDemoCustomers(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "marco", "irene", "helen", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  hospital = (await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'San Juan de Dios Hospital'`))[0]?.id as number;
  medicine = (await rows<{ id: number }>(db, sql`select id::int as id from medicine where name ilike 'Imatinib%' order by id limit 1`))[0]?.id as number;
});

describe("amounts above ₱21,474,836.47", () => {
  it("a credit limit of ₱90,000,000 is saved and every list still opens; ₱900,000,000 is refused in plain words", async () => {
    const saved = await send("sarla", `/api/customers/${hospital}/credit`, { creditLimit: 90_000_000_00, paymentTerms: "days", paymentDays: 30 });
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect(
      await opens([
        ["sarla", "/api/orders/queue"],
        ["sarla", "/api/orders/board"],
        ["sarla", "/api/orders"],
        ["sarla", "/api/customers"],
        ["fiona", "/api/customers"],
        ["naresh", "/api/customers"],
        ["ryan", "/api/customers"],
        ["sarla", `/api/customers/${hospital}`],
        ["sarla", `/api/customers/${hospital}/page`],
        ["fiona", `/api/finance/statement/${hospital}`],
      ]),
    ).toEqual([]);
    const limit = (await (await get("sarla", `/api/customers/${hospital}`)).json()) as { customer: { creditLimit: number } };
    expect(limit.customer.creditLimit).toBe(90_000_000_00);
    const tooMuch = await send("sarla", `/api/customers/${hospital}/credit`, { creditLimit: 900_000_000_00, paymentTerms: "days", paymentDays: 30 });
    expect(tooMuch.status).toBe(400);
    expect(await message(tooMuch)).toBe("That is over ₱100,000,000. Check the amount.");
  });

  it("a ₱30,000,000 order goes down the whole line, to the centavo", async () => {
    const placed = await send("ryan", "/api/orders", {
      customerId: hospital,
      type: "no_po",
      items: [{ medicineId: medicine, qty: 300, priceKind: "hospital", unitPrice: 10_000_000, reason: "A very large contract" }],
    });
    expect(placed.status, await placed.clone().text()).toBe(200);
    order = ((await placed.json()) as { id: number }).id;
    const detail = (await (await get("sarla", `/api/orders/${order}`)).json()) as { order: { total: number }; items: { amount: number }[] };
    expect(detail.order.total).toBe(30_000_000_00);
    expect(detail.items[0]?.amount).toBe(30_000_000_00);

    for (const kind of ["papers", "price", "stock", "customer"]) await send("sarla", `/api/orders/${order}/checks/${kind}`);
    expect((await send("sarla", `/api/orders/${order}/approve`)).status).toBe(200);
    await send("fiona", `/api/finance/orders/${order}/invoice`);
    const [made] = await rows<{ id: number; total: number }>(db, sql`select id::int as id, total::float8 as total from invoice where order_id = ${order} and status <> 'cancelled'`);
    invoice = made?.id as number;
    expect(made?.total).toBe(30_000_000_00);

    const today = todayManila();
    expect((await send("fiona", `/api/invoices/${invoice}/payments`, { amount: 12_000_000_00, method: "bank", reference: "BIG-1", paidOn: today })).status).toBe(200);
    expect((await send("marco", `/api/dispatch/orders/${order}/pack`)).status).toBe(200);
    expect((await send("marco", `/api/dispatch/orders/${order}/ship`, { method: "courier", courier: "LBC", tracking: "BIG-1", addressChecked: true })).status).toBe(200);
    const paper = new FormData();
    paper.set("kind", "dr");
    paper.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9])], "dr.png", { type: "image/png" }));
    expect((await app.request(`/api/orders/${order}/papers`, { method: "POST", headers: { cookie: cookies.marco as string }, body: paper })).status).toBe(200);
    expect((await send("marco", `/api/dispatch/orders/${order}/deliver`, { receivedBy: "Nurse Ana", deliveredOn: today })).status).toBe(200);
    expect((await send("fiona", `/api/invoices/${invoice}/payments`, { amount: 18_000_000_00, method: "bank", reference: "BIG-2", paidOn: today })).status).toBe(200);

    const after = (await (await get("fiona", `/api/orders/${order}`)).json()) as { order: { status: string }; money: { invoice: { total: number; paid: number } } };
    expect(after.order.status).toBe("completed");
    expect(after.money.invoice).toMatchObject({ total: 30_000_000_00, paid: 30_000_000_00 });
    // The books took it whole and still balance.
    const balance = (await (await get("fiona", "/api/books/reports/trial-balance")).json()) as { totals: { debit: number; credit: number; difference: number } };
    expect(balance.totals.difference).toBe(0);
    expect(balance.totals.debit).toBeGreaterThan(30_000_000_00);
  });

  it("every screen that shows that order, its invoice and its customer still opens", async () => {
    expect(
      await opens([
        ["sarla", "/api/orders/queue"],
        ["sarla", "/api/orders/board"],
        ["sarla", "/api/orders"],
        ["ryan", "/api/orders/mine"],
        ["ryan", "/api/orders/kpis"],
        ["ryan", `/api/orders/${order}`],
        ["ryan", `/api/orders/${order}/history`],
        ["ryan", `/api/orders/${order}/sales-order`],
        ["fiona", "/api/finance/received"],
        ["fiona", `/api/finance/statement/${hospital}`],
        ["marco", "/api/shipments"],
        ["naresh", "/api/company/flow"],
        ["naresh", "/api/overview"],
        ["naresh", "/api/customers"],
        ["sarla", `/api/customers/${hospital}/page`],
        ["sarla", `/api/customers/${hospital}/timeline`],
        ["fiona", "/api/books/reports/trial-balance"],
      ]),
    ).toEqual([]);
  });

  it("a ₱30,000,000 purchase is saved and the purchases list still opens", async () => {
    const [supplier] = await rows<{ id: number }>(db, sql`select id::int as id from supplier order by id limit 1`);
    const [warehouse] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse order by id limit 1`);
    const today = todayManila();
    const made = await send("irene", "/api/purchases", {
      supplierId: supplier?.id,
      warehouseId: warehouse?.id,
      orderedOn: today,
      expectedOn: today,
      currency: "PHP",
      fxRate: 1,
      // The unit cost is typed in the purchase's own money (pesos here): 5,000 × ₱6,000.
      lines: [{ medicineId: medicine, qty: 5000, unitCost: 6_000 }],
      costs: [{ kind: "freight", amount: 250_000, note: "Sea freight" }],
    });
    expect(made.status, await made.clone().text()).toBe(200);
    const id = ((await made.json()) as { id: number }).id;
    expect(await opens([["irene", "/api/purchases"], ["irene", `/api/purchases/${id}`], ["irene", "/api/inventory/stock-report"], ["fiona", "/api/inventory/stock-report"]])).toEqual([]);
    const page = (await (await get("irene", `/api/purchases/${id}`)).json()) as { purchase?: { goodsTotal: number }; goodsTotal?: number };
    expect(page.purchase?.goodsTotal ?? page.goodsTotal).toBe(30_000_000_00);
  });

  it("pay over ₱20,000,000 is refused in plain words, never 'Something went wrong'", async () => {
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    const salary = await send("helen", `/api/hr/people/${ryan?.id}`, { salary: 25_000_000_00, allowance: 0 }, "PATCH");
    expect(salary.status).toBe(400);
    expect(await message(salary)).toBe("That is over ₱20,000,000. Check the amount.");
    // A pay line has its own limit: a plain refusal too.
    const line = await send("helen", `/api/hr/payroll/${todayManila().slice(0, 7)}/lines`, { personId: ryan?.id, label: "Bonus", kind: "earning", amount: 25_000_000_00 });
    expect(line.status).toBe(400);
    expect(await message(line)).toBe("Type the amount in pesos.");
  });

  it("a number too large for where it is kept is told plainly on a change (and stays our fault on a read)", async () => {
    const other = createApp(db, { webUrl: "http://localhost:5180" });
    const outOfRange = () => {
      throw Object.assign(new Error("Failed query"), { cause: { code: "22003", message: "integer out of range" } });
    };
    other.post("/out-of-range", outOfRange);
    other.get("/out-of-range", outOfRange);
    const quiet = console.error;
    console.error = () => {};
    const change = await other.request("/out-of-range", { method: "POST" });
    const read = await other.request("/out-of-range");
    console.error = quiet;
    expect(change.status).toBe(400);
    expect(await message(change)).toBe("That number is too large. Check the amount and try again.");
    expect(read.status).toBe(500);
  });
});
