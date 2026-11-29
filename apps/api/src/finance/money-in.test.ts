// Money collected is money that came in (Aryan's rule, 29 Nov: "money collected = money that came in,
// never a credit used or a rest let go"), and what went back to a customer is said as it is (R6, 29
// Nov). One figure: Money received's "Money in" for a month or for the days picked, the CEO's Collected
// (its head and the list its card opens) and the board's "Money collected". Money paid beyond a bill
// that Finance kept is "Kept as credit" (no money went out), never "given back"; where it was used
// says so; the customer's page lists what went back with the payments, so they add up to its "Paid".

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { CeoHome, CustomerPage, MoneyReceived, OrderDetail, PaymentList, RefundList, Statement, TeamBoard } from "../types";
import { statementWords } from "./rules";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const today = todayManila();
const month = today.slice(0, 7);
/** A day of the month before. */
const lastMonth = addDays(`${month}-01`, -5);
let seat = 0;
let before: MoneyReceived;

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}: ${await response.clone().text()}`).toBe(200);
  return (await response.json()) as T;
};

const customer = async (name: string) =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by, payment_terms) values (${name}, 'patient', 'Pasay', ${ids.ryan}, 'advance')
        returning id::int as id`,
    )
  )[0]?.id as number;

/** A delivered order of Ryan's seat with its invoice (`paid` set by the payments added after). */
const billed = async (x: { customer: number; code: string; total: number; terms?: "advance" | "days" }) => {
  const [order] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, submitted_at, delivered_on)
      values (${x.customer}, ${ids.ryan}, ${ids.ryan}, ${seat}, 'completed', ${x.terms ?? "advance"}, ${x.total}, now(), ${today}::date)
      returning id::int as id`,
  );
  const [invoice] = await rows<{ id: number }>(
    db,
    sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, by_person)
      values (${x.code}, ${order?.id}, ${x.customer}, '2mg', ${x.terms ?? "advance"}, ${today}::date, ${today}::date, ${x.total}, ${ids.fiona})
      returning id::int as id`,
  );
  return { order: order?.id as number, invoice: invoice?.id as number };
};

/** A payment on an invoice, its paid figure kept with it. */
const pay = async (
  invoice: { invoice: number },
  customerId: number,
  x: { amount: number; method: string; on?: string; reference?: string; deduction?: string; creditRefund?: number },
) => {
  await db.execute(
    sql`insert into payment (invoice_id, customer_id, amount, method, reference, paid_on, by_person, deduction_kind, credit_refund_id)
      values (${invoice.invoice}, ${customerId}, ${x.amount}, ${x.method}, ${x.reference ?? null}, ${x.on ?? today}::date, ${ids.fiona},
        ${x.deduction ?? null}, ${x.creditRefund ?? null})`,
  );
  await db.execute(
    sql`update invoice set paid = paid + ${x.amount}, status = case when paid + ${x.amount} >= total then 'paid' else 'open' end
      where id = ${invoice.invoice}`,
  );
};

/** Money paid beyond a bill: given back by `method`, or kept as the customer's credit ("credit"). */
const giveBack = async (invoice: { invoice: number }, x: { amount: number; method: string; reference?: string }) => {
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into refund (invoice_id, amount, method, reference, refunded_on, by_person)
      values (${invoice.invoice}, ${x.amount}, ${x.method}, ${x.reference ?? null}, ${today}::date, ${ids.fiona}) returning id::int as id`,
  );
  await db.execute(sql`update invoice set refunded = refunded + ${x.amount} where id = ${invoice.invoice}`);
  return made?.id as number;
};

const p: Record<string, number> = {};
const inv: Record<string, { order: number; invoice: number }> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "fiona", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status, name).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    const [found] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = ${`${name}@2mg.test`}`);
    ids[name] = found?.id as number;
  }
  const [held] = await rows<{ seatId: number }>(
    db,
    sql`select seat_id::int as "seatId" from seat_holder where person_id = ${ids.ryan} and kind = 'holder' order by starts_on desc limit 1`,
  );
  seat = held?.seatId as number;
  before = await read<MoneyReceived>("fiona", `/api/finance/received?month=${month}`);

  // This month: ₱1,500 came in (bank and cash); ₱265.59 settled bills without money (a customer's
  // credit, a guarantee letter's rest let go, tax withheld, points). The month before: ₱700 by bank.
  p.money = await customer("Money In Patient");
  inv.money = await billed({ customer: p.money, code: "INV-MI-1", total: 200_000 });
  await pay(inv.money, p.money, { amount: 100_000, method: "bank", reference: "BDO-MI-1" });
  await pay(inv.money, p.money, { amount: 50_000, method: "cash" });
  await pay(inv.money, p.money, { amount: 20_000, method: "credit", reference: "CN-MI" });
  await pay(inv.money, p.money, { amount: 1_559, method: "deduction", deduction: "gl_waived" });
  await pay(inv.money, p.money, { amount: 3_000, method: "withholding" });
  await pay(inv.money, p.money, { amount: 2_000, method: "points", reference: "20 points" });
  inv.old = await billed({ customer: p.money, code: "INV-MI-0", total: 70_000 });
  await pay(inv.old, p.money, { amount: 70_000, method: "bank", on: lastMonth, reference: "BDO-MI-0" });

  // Two orders paid in full, then a return lowered each bill: A's ₱422.52 kept as the customer's
  // credit and used on B, C's ₱316.89 given back by bank.
  p.credit = await customer("Kept Credit Patient");
  inv.a = await billed({ customer: p.credit, code: "INV-MI-A", total: 63_378 });
  await pay(inv.a, p.credit, { amount: 105_630, method: "bank", reference: "SLIP-A" });
  const kept = await giveBack(inv.a, { amount: 42_252, method: "credit" });
  inv.b = await billed({ customer: p.credit, code: "INV-MI-B", total: 211_260, terms: "days" });
  await pay(inv.b, p.credit, { amount: 42_252, method: "credit", reference: "INV-MI-A", creditRefund: kept });
  p.back = await customer("Given Back Patient");
  inv.c = await billed({ customer: p.back, code: "INV-MI-C", total: 73_941 });
  await pay(inv.c, p.back, { amount: 105_630, method: "bank", reference: "SLIP-C" });
  await giveBack(inv.c, { amount: 31_689, method: "bank", reference: "REF-C" });
});

describe("money collected is money that came in, one figure on every page (R6, 29 Nov)", () => {
  it("Money received counts the month's money in apart from what settled without money", async () => {
    const after = await read<MoneyReceived>("fiona", `/api/finance/received?month=${month}`);
    // Money in: ₱1,500 + A's ₱1,056.30 + C's ₱1,056.30 (all this month); without money: ₱265.59 + B's credit.
    expect(after.money - before.money).toBe(150_000 + 105_630 + 105_630);
    expect(after.notMoney - before.notMoney).toBe(20_000 + 1_559 + 3_000 + 2_000 + 42_252);
    expect(after.range).toBeNull();
    // The month before's payment is not in it.
    expect(after.rows.some((row) => row.reference === "BDO-MI-0")).toBe(false);
  });

  it("reads days picked as the CEO's Home reads them: the same money in, its own label; a whole month is that month", async () => {
    const days = await read<MoneyReceived>("naresh", `/api/finance/received?from=${lastMonth}&to=${today}`);
    expect(days.range).toMatchObject({ from: lastMonth, to: today });
    expect(days.range?.label).toMatch(/ – /);
    expect(days.month).toBe(month);
    expect(days.rows.some((row) => row.reference === "BDO-MI-0")).toBe(true);
    expect(days.rows.every((row) => row.paidOn >= lastMonth && row.paidOn <= today)).toBe(true);
    const home = await read<CeoHome>("naresh", `/api/ceo/home?month=&from=${lastMonth}&to=${today}`);
    // The CEO's Collected head is the very money in of the list its card opens.
    expect(home.sales.collected).toBe(days.money);
    expect(home.range?.label).toBe(days.range?.label);
    // A whole month picked as days is that month, as the Home reads it.
    const first = `${month}-01`;
    const whole = await read<MoneyReceived>("naresh", `/api/finance/received?from=${first}&to=${today}`);
    expect(whole.range).toBeNull();
    expect(whole.month).toBe(month);
    const monthHome = await read<CeoHome>("naresh", `/api/ceo/home?month=&from=${first}&to=${today}`);
    expect(monthHome.sales.collected).toBe(whole.money);
    // The month before, alone.
    const lastFirst = `${lastMonth.slice(0, 7)}-01`;
    const lastEnd = addDays(first, -1);
    const last = await read<MoneyReceived>("naresh", `/api/finance/received?from=${lastFirst}&to=${lastEnd}`);
    expect(last.month).toBe(lastMonth.slice(0, 7));
    expect(last.rows.map((row) => row.reference)).toContain("BDO-MI-0");
    expect(last.rows.some((row) => row.paidOn >= first)).toBe(false);
    expect((await read<CeoHome>("naresh", `/api/ceo/home?month=&from=${lastFirst}&to=${lastEnd}`)).sales.collected).toBe(last.money);
  });

  it("the board's Money collected is Money received's money in for the same days, the seat's and the day's too", async () => {
    const board = await read<TeamBoard>("naresh", "/api/team/board");
    const received = await read<MoneyReceived>("naresh", `/api/finance/received?month=${month}`);
    expect(board.totals.collected).toBe(received.money);
    // Ryan's seat: the money that came in on its orders this month, never the credit, the let-go,
    // the tax withheld or the points.
    expect(board.seats.find((one) => one.seatId === seat)?.collected).toBe(150_000 + 105_630 + 105_630);
    expect(board.daily.find((one) => one.day === today)?.collected).toBe(
      received.rows.filter((row) => row.money && row.paidOn === today).reduce((sum, row) => sum + row.amount, 0),
    );
    // Days picked: the same days on both.
    const days = await read<TeamBoard>("naresh", `/api/team/board?from=${lastMonth}&to=${today}`);
    const daysReceived = await read<MoneyReceived>("naresh", `/api/finance/received?from=${lastMonth}&to=${today}`);
    expect(days.totals.collected).toBe(daysReceived.money);
  });

  it("the CEO's Collected card reads the same money in, added up on the server a page at a time; See all reads every one", async () => {
    // Thirty more small cash payments, so the money in is more than a page.
    p.many = await customer("Many Payments Patient");
    inv.many = await billed({ customer: p.many, code: "INV-MI-M", total: 3_000 });
    for (let n = 0; n < 30; n += 1) await pay(inv.many, p.many, { amount: 100, method: "cash", reference: `CASH-${n}` });
    const received = await read<MoneyReceived>("naresh", `/api/finance/received?month=${month}`);
    const card = await read<PaymentList>("naresh", `/api/payments?money=1&month=${month}`);
    expect(card.sum).toBe(received.money);
    expect(card.total).toBe(received.rows.filter((row) => row.money).length);
    expect(card.rows).toHaveLength(25);
    expect(card.byMethod.reduce((sum, one) => sum + one.amount, 0)).toBe(received.money);
    expect(card.byDay.reduce((sum, one) => sum + one.amount, 0)).toBe(received.money);
    expect(card.byMethod.map((one) => one.method).sort()).toEqual(["bank", "cash"]);
    // What settled bills without money, apart: Money received's "Without money".
    expect(card.without).toEqual({ n: received.rows.filter((row) => !row.money).length, amount: received.notMoney });
    const every = await read<PaymentList>("naresh", `/api/payments?money=1&all=1&month=${month}`);
    expect(every.rows).toHaveLength(card.total);
    expect(every.rows.reduce((sum, row) => sum + row.amount, 0)).toBe(received.money);
    expect(every.rows.some((row) => ["points", "withholding", "credit", "deduction"].includes(row.method))).toBe(false);
    // Days picked: the same days as the Home's and Money received's.
    const days = await read<PaymentList>("naresh", `/api/payments?money=1&from=${lastMonth}&to=${today}`);
    const daysReceived = await read<MoneyReceived>("naresh", `/api/finance/received?from=${lastMonth}&to=${today}`);
    expect(days.sum).toBe(daysReceived.money);
    expect(days.range?.label).toBe(daysReceived.range?.label);
    // Asked plainly, it is the month's every payment a page at a time, as before.
    const plain = await read<PaymentList>("fiona", `/api/payments?month=${month}`);
    expect(plain.total).toBe(received.payments);
    expect(plain.without).toBeUndefined();
    expect(plain.range).toBeNull();
  });
});

describe("what went back to a customer is said as it is (R6, 29 Nov)", () => {
  it("the statement: a credit kept is \"Kept as credit\" with where it was used, its use \"Credit used\", money back \"Given back\"", async () => {
    const statement = await read<Statement>("fiona", `/api/finance/statement/${p.credit}?from=${month}-01&to=${today}`);
    const said = statement.lines.map((line) => [line.what, line.ref, line.note]);
    expect(said).toContainEqual(["Payment", "INV-MI-A", "Bank transfer · SLIP-A"]);
    expect(said).toContainEqual(["Credit used", "INV-MI-B", "kept from INV-MI-A"]);
    expect(said).toContainEqual(["Kept as credit", "INV-MI-A", "used on INV-MI-B"]);
    expect(JSON.stringify(statement.lines)).not.toMatch(/Refund|"Credit"/);
    // The balance is what is owed: B less the credit used on it.
    expect(statement.closing).toBe(211_260 - 42_252);
    const back = await read<Statement>("fiona", `/api/finance/statement/${p.back}?from=${month}-01&to=${today}`);
    expect(back.lines.map((line) => [line.what, line.note])).toContainEqual(["Given back", "Bank transfer · REF-C"]);
    expect(back.closing).toBe(0);
    // A guarantee letter's rest let go is the company's, never a payment; points and tax by their names.
    const money = await read<Statement>("fiona", `/api/finance/statement/${p.money}?from=${month}-01&to=${today}`);
    const whats = money.lines.map((line) => line.what);
    expect(whats).toContain("Let go (letter paid short)");
    expect(whats).toContain("Tax withheld (2307)");
    expect(whats).toContain("Points");
    expect(money.lines.find((line) => line.what === "Credit used")?.note).toBe("credit CN-MI");
  });

  it("says a credit kept and not used yet waits for their next invoice", () => {
    const words = (over: Partial<Parameters<typeof statementWords>[0]>) =>
      statementWords({ kind: "refund", note: null, method: "credit", deductionKind: null, reference: null, source: null, usedOn: null, ...over });
    expect(words({})).toEqual({ what: "Kept as credit", note: "for their next invoice" });
    expect(words({ method: "cash" })).toEqual({ what: "Given back", note: "Cash" });
    expect(words({ kind: "invoice", method: null, note: "2MG-500001" })).toEqual({ what: "Invoice", note: "2MG-500001" });
    expect(words({ kind: "payment", method: "deduction", deductionKind: "listing_fee", reference: "LF-1" })).toEqual({
      what: "Deducted by the customer",
      note: "Listing fee · LF-1",
    });
  });

  it("the customer's page lists what went back with the payments, adding up to its Paid", async () => {
    for (const id of [p.credit, p.back]) {
      const page = await read<CustomerPage>("fiona", `/api/customers/${id}/page`);
      const paid = page.payments.reduce((sum, one) => sum + one.amount, 0);
      const back = (page.refunds ?? []).reduce((sum, one) => sum + one.amount, 0);
      expect(paid - back).toBe(page.totals.paid);
    }
    const credit = await read<CustomerPage>("fiona", `/api/customers/${p.credit}/page`);
    expect(credit.refunds).toEqual([
      expect.objectContaining({ amount: 42_252, kept: true, methodLabel: "Kept as their credit", invoiceCode: "INV-MI-A", usedOn: "INV-MI-B" }),
    ]);
    const back = await read<CustomerPage>("fiona", `/api/customers/${p.back}/page`);
    expect(back.refunds).toEqual([
      expect.objectContaining({ amount: 31_689, kept: false, methodLabel: "Bank transfer", reference: "REF-C", usedOn: null }),
    ]);
  });

  it("the order's money and Refunds & returns name where a kept credit went", async () => {
    const order = await read<OrderDetail>("fiona", `/api/orders/${inv.a?.order}`);
    expect(order.money.refunds).toEqual([expect.objectContaining({ method: "credit", amount: 42_252, usedOn: "INV-MI-B" })]);
    const given = await read<OrderDetail>("fiona", `/api/orders/${inv.c?.order}`);
    expect(given.money.refunds).toEqual([expect.objectContaining({ method: "bank", amount: 31_689, usedOn: null })]);
    const done = (await read<RefundList>("fiona", "/api/finance/refunds")).done;
    expect(done.find((row) => row.orderId === inv.a?.order)).toMatchObject({ method: "credit", usedOn: "INV-MI-B" });
  });

  it("To give back names what of the money back so far was kept as credit", async () => {
    // ₱1,000 paid on a ₱600 bill: ₱100 kept as credit so far, ₱300 still to give back.
    const part = await billed({ customer: p.back as number, code: "INV-MI-D", total: 60_000 });
    await pay(part, p.back as number, { amount: 100_000, method: "bank", reference: "SLIP-D" });
    await giveBack(part, { amount: 10_000, method: "credit" });
    const owed = (await read<RefundList>("fiona", "/api/finance/refunds")).owed.find((row) => row.orderId === part.order);
    expect(owed).toMatchObject({ received: 100_000, refunded: 10_000, kept: 10_000, owed: 30_000 });
  });
});
