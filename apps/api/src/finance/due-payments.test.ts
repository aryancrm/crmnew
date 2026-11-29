// Finance's Due payments, redesigned (Aryan, 29 Nov afternoon: "one Due, left to collect, and one
// Collected, that's all"):
// - Due holds every way of paying in one list (here one order of each: cash on delivery delivered,
//   late, with the rider's cash and not delivered yet; credit of 30 days delivered and of 45 days
//   not yet; guarantee letters of PCSO and DSWD; an invoice from before, Zoho's), each with its way
//   as a key and in words. The ways add up to the total, so do the standings; the total is
//   Customers owe's and Collections' (the company's); the menu's late count is the Late filter's.
// - Collected: every payment of a month, one row per order, how it was due and how it was paid; its
//   total is Payments received's for the same month.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import { attachReceipt } from "../testing/receipt";
import type { CollectedLater, Collections, FinanceBoard, MoneyReceived, OrderDashboard, OrderDetail, OwedInvoices, PaymentList } from "../types";
import { addDays, wayOfPaying } from "./rules";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicineId: number;

const read = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} GET ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await post(who, path, body);
  expect(response.status, `${who} POST ${path}: ${await response.clone().text()}`).toBe(200);
  return response.json() as Promise<{ id?: number }>;
};
const customer = async (body: object) => ((await ok("sarla", "/api/customers", body)) as { id: number }).id;
const paper = async (orderId: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form });
  expect(response.status, await response.clone().text()).toBe(200);
};
/** Ryan places an order (a patient's carries its prescription and ID). */
async function placed(customerId: number, kind: "patient" | "hospital"): Promise<number> {
  const id = (await ok("ryan", "/api/orders", { customerId, items: [{ medicineId, qty: 1, priceKind: kind }] })).id as number;
  if (kind === "patient") {
    await paper(id, "prescription");
    await paper(id, "valid_id");
  }
  return id;
}
const approve = (id: number) => ticked(db, `/api/orders/${id}/approve`).then((path) => ok("sarla", path));
/** Approved, sent on by Finance, packed and handed to a courier with an address. */
async function onTheRoad(id: number): Promise<void> {
  await approve(id);
  await ok("fiona", `/api/finance/orders/${id}/invoice`);
  await ok("marco", `/api/dispatch/orders/${id}/pack`, {});
  await ok("marco", `/api/dispatch/orders/${id}/ship`, {
    method: "courier",
    courier: "LBC",
    tracking: `DUE-${id}`,
    addressChecked: true,
    address: "9 Due Street, Pasay",
  });
}
/** Delivered by Dispatch with the signed receipt, the cash noted when given. */
async function delivered(id: number, cod?: { amount: number; by: string }): Promise<void> {
  await attachReceipt(app, cookies.marco as string, id);
  await ok("marco", `/api/dispatch/orders/${id}/deliver`, { receivedBy: "Due Receiver", deliveredOn: todayManila(), ...(cod ? { cod } : {}) });
}
/** A guarantee letter's order as PAP places it: billed to the agency, paid after the claim. */
const asLetter = (id: number, agency: string) =>
  db.execute(sql`update sales_order set order_type = 'gl', source = ${agency}, payment_terms = 'days', payment_days = 60 where id = ${id}`);
const invoiceOf = async (id: number) => {
  const invoice = (await read<OrderDetail>("fiona", `/api/orders/${id}`)).money.invoice;
  expect(invoice, `order ${id} has its invoice`).toBeTruthy();
  return invoice as NonNullable<OrderDetail["money"]["invoice"]>;
};
const sum = (list: { balance: number }[]) => list.reduce((total, row) => total + row.balance, 0);

/** One order of each way, made once for both parts of the test. */
const made: Record<string, number> = {};
let zohoInvoice = 0;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  // A medicine of its own on Main's shelf, priced for patients and hospitals.
  const [medicine] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('Duezol', '10 mg') returning id::int as id`);
  medicineId = medicine?.id as number;
  await db.execute(
    sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${medicineId}, 'hospital', 100000), (${medicineId}, 'patient', 100000)`,
  );
  const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
  const [batch] = await rows<{ id: number }>(
    db,
    sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost) values (${medicineId}, 'DU1', ${addDays(todayManila(), 300)}::date, 50000) returning id::int as id`,
  );
  await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${main?.id}, 500)`);

  const cod = await customer({ kind: "hospital", name: "Due COD Hospital", city: "Pasay", paymentTerms: "cod" });
  const thirty = await customer({ kind: "hospital", name: "Due Thirty Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 30 });
  const fortyFive = await customer({ kind: "hospital", name: "Due FortyFive Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 45 });
  const ahead = await customer({ kind: "hospital", name: "Due Advance Hospital", city: "Pasay", paymentTerms: "advance" });

  // Cash on delivery: delivered (due today), delivered days ago (late), the rider holding the cash,
  // and one not delivered yet.
  made.codDue = await placed(cod, "hospital");
  await onTheRoad(made.codDue);
  await delivered(made.codDue);
  made.codLate = await placed(cod, "hospital");
  await onTheRoad(made.codLate);
  await delivered(made.codLate);
  await db.execute(sql`update invoice set due_on = ${addDays(todayManila(), -12)}::date where order_id = ${made.codLate}`);
  made.rider = await placed(cod, "hospital");
  await onTheRoad(made.rider);
  await delivered(made.rider, { amount: 100000, by: "Rider Due" });
  made.codWaiting = await placed(cod, "hospital");
  await onTheRoad(made.codWaiting);
  // Credit: 30 days delivered, 45 days not delivered yet (its days start at delivery).
  made.thirty = await placed(thirty, "hospital");
  await onTheRoad(made.thirty);
  await delivered(made.thirty);
  made.fortyFive = await placed(fortyFive, "hospital");
  await approve(made.fortyFive);
  // Guarantee letters of two agencies.
  for (const [key, agency, phone] of [
    ["pcso", "pcso", "0917 555 8101"],
    ["dswd", "dswd", "0917 555 8102"],
  ] as const) {
    const patient = await customer({ kind: "patient", name: `Due Letter Patient ${agency}`, phone, city: "Pasay", paymentTerms: "cod" });
    made[key] = await placed(patient, "patient");
    await asLetter(made[key] as number, agency);
    await approve(made[key] as number);
  }
  // Paid in advance, the slip on the order: Finance confirms it (its money shows on Collected).
  made.advance = await placed(ahead, "hospital");
  await paper(made.advance, "payment_proof");
  await approve(made.advance);
  // An invoice from before the switch (Zoho's), unpaid and ten days past its day.
  const [old] = await rows<{ id: number }>(
    db,
    sql`insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance)
      values ('invoice', 'Z-DUE-1', 'INV-OLD-DUE-1', ${addDays(todayManila(), -40)}::date, ${addDays(todayManila(), -10)}::date, 'overdue', ${thirty}, 55000, 55000)
      returning id::int as id`,
  );
  zohoInvoice = old?.id as number;
}, 300_000);

describe("Due: every way of paying in one list", () => {
  it("lists one order of each way together, each with its way named, and the total as Customers owe and Collections say it", async () => {
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    const of = (orderId: number) => owed.rows.find((row) => row.orderId === orderId);
    expect(of(made.codDue as number)).toMatchObject({ way: "cod", wayWords: "Cash on delivery", state: "due" });
    expect(of(made.codLate as number)).toMatchObject({ way: "cod", wayWords: "Cash on delivery", state: "late", daysLate: 12 });
    expect(of(made.rider as number)).toMatchObject({ way: "cod", state: "due", riderCash: 100000 });
    expect(of(made.codWaiting as number)).toMatchObject({ way: "cod", state: "on_delivery" });
    expect(of(made.thirty as number)).toMatchObject({ way: "credit", wayWords: "Credit · 30 days", state: "due", dueOn: addDays(todayManila(), 30) });
    // Not delivered yet: owed (Customers owe and Collections count it), its 45 days from delivery.
    expect(of(made.fortyFive as number)).toMatchObject({ way: "credit", wayWords: "Credit · 45 days", state: "due", dueOn: null, deliveredOn: null });
    expect(of(made.pcso as number)).toMatchObject({ way: "gl", wayWords: "Guarantee letter · PCSO", agency: "PCSO", state: "due" });
    expect(of(made.dswd as number)).toMatchObject({ way: "gl", wayWords: "Guarantee letter · DSWD", agency: "DSWD", state: "due" });
    expect(owed.rows.find((row) => row.invoiceId === -zohoInvoice)).toMatchObject({
      way: "before",
      wayWords: "From before",
      state: "late",
      daysLate: 10,
      orderId: null,
    });
    // Paid in advance, the money not checked yet: not owed, apart (Prepaid orders), named.
    expect(owed.rows.some((row) => row.orderId === made.advance)).toBe(false);
    expect(owed.checking.find((row) => row.orderId === made.advance)).toMatchObject({ way: "advance", wayWords: "In advance" });

    // Every row's way is one of the five, and the ways add up to the total due (what is owed: all
    // but cash on delivery not delivered yet), as the standings do.
    const counted = owed.rows.filter((row) => row.state !== "on_delivery");
    const ways = [...new Set(owed.rows.map((row) => row.way))];
    expect(ways).toEqual(expect.arrayContaining(["cod", "credit", "gl", "before"]));
    expect(ways.every((way) => ["cod", "credit", "gl", "advance", "before"].includes(way))).toBe(true);
    const byWay = ["cod", "credit", "gl", "advance", "before"].map((way) => sum(counted.filter((row) => row.way === way)));
    expect(byWay.reduce((total, one) => total + one, 0)).toBe(owed.totals.owed);
    const late = sum(counted.filter((row) => row.state === "late"));
    const rider = sum(counted.filter((row) => row.state !== "late" && row.riderCash > 0));
    const dueNow = sum(counted.filter((row) => row.state !== "late" && row.riderCash === 0));
    expect(late + dueNow + rider).toBe(owed.totals.owed);
    expect(late).toBe(owed.totals.overdue);
    expect(sum(owed.rows.filter((row) => row.state === "on_delivery"))).toBe(owed.totals.onDelivery);

    // One number everywhere: Collections (the company's, as Finance sees it) says the same total.
    const collections = await read<Collections>("fiona", "/api/my/collections?all=1");
    expect(collections.total).toBe(owed.totals.owed);
    // The menu's late count beside Due payments is the Late filter's: this CRM's and from before.
    const dashboard = await read<OrderDashboard>("fiona", "/api/orders/dashboard");
    expect(dashboard.attention.latePayments).toBe(owed.rows.filter((row) => row.state === "late").length);
    expect(dashboard.attention.latePayments).toBeGreaterThanOrEqual(2);
  });

  it("puts each row in one of Money to collect's tabs: credit not delivered or within its days is not due now (29 Nov, R5)", async () => {
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    const standOf = (orderId: number) => owed.rows.find((row) => row.orderId === orderId)?.stand;
    // Cash on delivery: delivered today due, delivered days ago late, the rider's cash, not delivered yet.
    expect(standOf(made.codDue as number)).toBe("due");
    expect(standOf(made.codLate as number)).toBe("late");
    expect(standOf(made.rider as number)).toBe("rider");
    expect(standOf(made.codWaiting as number)).toBe("not_delivered");
    // Credit: delivered, its 30 days not up (to pay by its day); not delivered yet, its days not started.
    expect(standOf(made.thirty as number)).toBe("not_due");
    expect(standOf(made.fortyFive as number)).toBe("not_delivered");
    // A letter not delivered yet: its claim goes after the delivery.
    expect(standOf(made.pcso as number)).toBe("not_delivered");
    // From before, ten days past its day.
    expect(owed.rows.find((row) => row.invoiceId === -zohoInvoice)?.stand).toBe("late");
    // Each tab's money: All (what is owed) is every tab's but the cash on delivery not delivered yet.
    const inStand = (stand: string) => owed.rows.filter((row) => row.stand === stand);
    const stands = ["late", "due", "not_due", "rider", "not_delivered"];
    expect(stands.reduce((total, stand) => total + inStand(stand).length, 0)).toBe(owed.rows.length);
    expect(stands.reduce((total, stand) => total + sum(inStand(stand)), 0) - owed.totals.onDelivery).toBe(owed.totals.owed);
    expect(sum(inStand("late"))).toBe(owed.totals.overdue);
    // Late and due now as before for what has its day; nothing not delivered is late.
    expect(inStand("not_delivered").every((row) => row.daysLate === 0)).toBe(true);
  });

  it("names each way in plain words, credit with its own days", () => {
    expect(wayOfPaying("cod", null, null)).toEqual({ way: "cod", wayWords: "Cash on delivery" });
    expect(wayOfPaying("days", 30, null)).toEqual({ way: "credit", wayWords: "Credit · 30 days" });
    expect(wayOfPaying("days", 1, null)).toEqual({ way: "credit", wayWords: "Credit · 1 day" });
    expect(wayOfPaying("days", 75, null, true)).toEqual({ way: "credit", wayWords: "Credit · by a date" });
    expect(wayOfPaying("days", null, null)).toEqual({ way: "credit", wayWords: "Credit" });
    expect(wayOfPaying("days", 60, "PCSO")).toEqual({ way: "gl", wayWords: "Guarantee letter · PCSO" });
    expect(wayOfPaying("cod", null, "")).toEqual({ way: "gl", wayWords: "Guarantee letter" });
    expect(wayOfPaying("advance", null, null)).toEqual({ way: "advance", wayWords: "In advance" });
    expect(wayOfPaying("zoho", null, null)).toEqual({ way: "before", wayWords: "From before" });
  });
});

describe("Collected: the money that came in, one row per order", () => {
  it("lists every payment of the month by its order, of every way, and adds up to Payments received's month", async () => {
    const today = todayManila();
    const month = today.slice(0, 7);
    const pay = (invoiceId: number, amount: number, method: string) =>
      ok("fiona", `/api/invoices/${invoiceId}/payments`, { amount, method, reference: `DUE-${invoiceId}-${amount}`, paidOn: today });
    // Cash on delivery paid in full; credit paid in two parts (bank, then cash); the agency's letter
    // paid by cheque; the advance confirmed on its payment check.
    const codInvoice = await invoiceOf(made.codDue as number);
    await pay(codInvoice.id, codInvoice.balance, "cash");
    const creditInvoice = await invoiceOf(made.thirty as number);
    await pay(creditInvoice.id, 30000, "bank");
    await pay(creditInvoice.id, 20000, "cash");
    const letterInvoice = await invoiceOf(made.pcso as number);
    await pay(letterInvoice.id, letterInvoice.balance, "check");
    const advance = await invoiceOf(made.advance as number);
    await ok("fiona", `/api/finance/orders/${made.advance}/confirm-payment`, {
      amount: advance.balance,
      method: "bank",
      reference: "BDO-DUE-1",
      paidOn: today,
      checked: true,
    });

    const collected = await read<CollectedLater>("fiona", `/api/finance/collected?month=${month}`);
    expect(collected).toMatchObject({ month, from: `${month}-01` });
    // One row per order.
    const orders = collected.rows.map((row) => row.orderId);
    expect(new Set(orders).size).toBe(orders.length);
    const of = (orderId: number) => collected.rows.find((row) => row.orderId === orderId);
    expect(of(made.codDue as number)).toMatchObject({
      way: "cod",
      wayWords: "Cash on delivery",
      methods: ["Cash"],
      amount: codInvoice.balance,
      payments: 1,
      balance: 0,
      paidOn: today,
      by: "Fiona",
    });
    expect(of(made.thirty as number)).toMatchObject({
      way: "credit",
      wayWords: "Credit · 30 days",
      methods: ["Bank transfer", "Cash"],
      amount: 50000,
      payments: 2,
      balance: creditInvoice.balance - 50000,
    });
    expect(of(made.pcso as number)).toMatchObject({ way: "gl", wayWords: "Guarantee letter · PCSO", methods: ["Check"], balance: 0 });
    expect(of(made.advance as number)).toMatchObject({ way: "advance", wayWords: "In advance", amount: advance.balance });
    // Still due on Due: what is left of the credit order; the paid ones are gone from it.
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(owed.rows.find((row) => row.orderId === made.thirty)?.balance).toBe(creditInvoice.balance - 50000);
    expect(owed.rows.some((row) => row.orderId === made.codDue || row.orderId === made.pcso)).toBe(false);

    // One number everywhere: the rows add up to the total, and the total is Payments received's
    // for the same month (how many payments and how much).
    expect(collected.rows.reduce((total, row) => total + row.amount, 0)).toBe(collected.sum);
    expect(collected.rows.reduce((total, row) => total + row.payments, 0)).toBe(collected.payments);
    const received = await read<PaymentList>("fiona", `/api/payments?month=${month}`);
    expect(collected.sum).toBe(received.sum);
    expect(collected.payments).toBe(received.total);

    // Asked without a month, the last 30 days, as before (the Online desk's check reads it so).
    const recent = await read<CollectedLater>("fiona", "/api/finance/collected");
    expect(recent.month).toBeNull();
    expect(recent.rows.find((row) => row.orderId === made.codDue)).toMatchObject({ terms: "COD", delivered: true, by: "Fiona" });
    // A MedRep doesn't read it.
    expect((await app.request("/api/finance/collected", { headers: { cookie: cookies.ryan as string } })).status).toBe(403);
  });
});

describe("Money received: every payment of the month, a row each", () => {
  it("names each payment's order, how it was due and came, a part payment, and adds up to Payments received and the board", async () => {
    const month = todayManila().slice(0, 7);
    const got = await read<MoneyReceived>("fiona", `/api/finance/received?month=${month}`);
    const all = await read<PaymentList>("fiona", `/api/payments?month=${month}`);
    // The very payments of Payments received: how many and how much, money and not.
    expect(got.payments).toBe(all.total);
    expect(got.money + got.notMoney).toBe(all.sum);
    expect(got.rows.reduce((total, row) => total + row.amount, 0)).toBe(all.sum);
    // Money in is what the board calls collected this month.
    const board = await read<FinanceBoard>("fiona", "/api/finance/board");
    expect(got.money).toBe(board.money.inMonth);
    // The credit order's two payments: each a part payment, what was left after it and what is left now.
    const credit = await read<OrderDetail>("fiona", `/api/orders/${made.thirty}`);
    const total = credit.money.invoice?.total as number;
    const parts = got.rows.filter((row) => row.orderId === made.thirty);
    expect(parts.map((row) => [row.methodLabel, row.amount, row.part])).toEqual([
      ["Cash", 20000, { leftThen: total - 50000, leftNow: total - 50000 }],
      ["Bank transfer", 30000, { leftThen: total - 30000, leftNow: total - 50000 }],
    ]);
    expect(parts[0]).toMatchObject({ way: "credit", wayWords: "Credit · 30 days", orderCode: credit.order.code, money: true, by: "Fiona" });
    // Paid at once in full: no part. The letter's money is the agency's; the advance confirmed is In advance.
    expect(got.rows.find((row) => row.orderId === made.codDue)).toMatchObject({ way: "cod", part: null, money: true });
    expect(got.rows.find((row) => row.orderId === made.pcso)).toMatchObject({ way: "gl", wayWords: "Guarantee letter · PCSO", payer: "agency", part: null });
    expect(got.rows.find((row) => row.orderId === made.advance)).toMatchObject({ way: "advance", wayWords: "In advance" });
    // A MedRep doesn't read it.
    expect((await app.request("/api/finance/received", { headers: { cookie: cookies.ryan as string } })).status).toBe(403);
  });
});
