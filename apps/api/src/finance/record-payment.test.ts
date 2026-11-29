// Recording a payment, the business's main thing (Aryan, 29 Nov: "I wrote a smaller amount than the
// invoice and the software asked me nothing, it just took it"):
// - a part payment keeps the rest owed, and every list it feeds says so (Money to collect, Invoices,
//   the order, Collected, Collections, the customer's statement), never "Paid";
// - more than still owed is refused, saying how much more;
// - a guarantee letter's rest is let go only when Finance chose it (the agency paid less), and only
//   on a letter's order: any other order's rest stays owed.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { caseHistory } from "../online/case-history";
import { journeyStops } from "../online/journey";
import { nextOf, stepsOf } from "../online/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import { attachReceipt } from "../testing/receipt";
import type {
  CollectedLater,
  Collections,
  CustomerPage,
  GlMoneyList,
  InvoiceList,
  MoneyReceived,
  OrderDetail,
  OwedInvoices,
  PaymentList,
  Statement,
} from "../types";
import { addDays, screenPeso } from "./rules";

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
/** A refusal: its status, words and field. */
const refused = async (response: Response) => {
  const body = (await response.json()) as { error?: { message?: string; field?: string } };
  return { status: response.status, message: body.error?.message, field: body.error?.field };
};
const customer = async (body: object) => ((await ok("sarla", "/api/customers", body)) as { id: number }).id;
const paper = async (orderId: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 3])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form });
  expect(response.status, await response.clone().text()).toBe(200);
};
async function placed(customerId: number, kind: "patient" | "hospital"): Promise<number> {
  const id = (await ok("ryan", "/api/orders", { customerId, items: [{ medicineId, qty: 1, priceKind: kind }] })).id as number;
  if (kind === "patient") {
    await paper(id, "prescription");
    await paper(id, "valid_id");
  }
  return id;
}
const approve = (id: number) => ticked(db, `/api/orders/${id}/approve`).then((path) => ok("sarla", path));
async function delivered(id: number): Promise<void> {
  await ok("fiona", `/api/finance/orders/${id}/invoice`);
  await ok("marco", `/api/dispatch/orders/${id}/pack`, {});
  await ok("marco", `/api/dispatch/orders/${id}/ship`, {
    method: "courier",
    courier: "LBC",
    tracking: `PAY-${id}`,
    addressChecked: true,
    address: "5 Payment Street, Pasay",
  });
  await attachReceipt(app, cookies.marco as string, id);
  await ok("marco", `/api/dispatch/orders/${id}/deliver`, { receivedBy: "Pay Receiver", deliveredOn: todayManila() });
}
/** A guarantee letter's order as PAP places it: billed to the agency, paid after the claim. */
const asLetter = (id: number, agency: string) =>
  db.execute(sql`update sales_order set order_type = 'gl', source = ${agency}, payment_terms = 'days', payment_days = 60 where id = ${id}`);
const invoiceOf = async (id: number) => {
  const invoice = (await read<OrderDetail>("fiona", `/api/orders/${id}`)).money.invoice;
  expect(invoice, `order ${id} has its invoice`).toBeTruthy();
  return invoice as NonNullable<OrderDetail["money"]["invoice"]>;
};
const pay = (invoiceId: number, body: object) =>
  post("fiona", `/api/invoices/${invoiceId}/payments`, { method: "cash", reference: `PAY-${invoiceId}`, paidOn: todayManila(), ...body });
const lastEvent = async (orderId: number) => {
  const [event] = await rows<{ text: string }>(
    db,
    sql`select message as text from order_event where order_id = ${orderId} and kind = 'payment' order by id desc limit 1`,
  );
  return event?.text ?? "";
};

let creditCustomer = 0;
let creditOrder = 0;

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
  // A medicine of its own on Main's shelf: ₱1,000 a piece for patients and hospitals.
  const [medicine] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('Payzol', '20 mg') returning id::int as id`);
  medicineId = medicine?.id as number;
  await db.execute(
    sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${medicineId}, 'hospital', 100000), (${medicineId}, 'patient', 100000)`,
  );
  const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
  const [batch] = await rows<{ id: number }>(
    db,
    sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost) values (${medicineId}, 'PY1', ${addDays(todayManila(), 300)}::date, 50000) returning id::int as id`,
  );
  await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${main?.id}, 500)`);
  creditCustomer = await customer({ kind: "hospital", name: "Part Pay Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 30 });
  creditOrder = await placed(creditCustomer, "hospital");
  await approve(creditOrder);
  await delivered(creditOrder);
}, 300_000);

describe("a part payment", () => {
  it("keeps the rest owed, says so on every list it feeds, and never says Paid", async () => {
    const invoice = await invoiceOf(creditOrder);
    const owedBefore = invoice.balance;
    expect(owedBefore).toBeGreaterThan(30000);
    // ₱300 of what is owed: recorded, the rest stays owed (the window asked; the server keeps it).
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: 30000, method: "cash", reference: "PART-1", paidOn: todayManila(), rest: "owed" });
    const left = owedBefore - 30000;
    expect(await lastEvent(creditOrder)).toMatch(/received for .+\. A part payment: ₱[\d,.]+ still owed\.$/);

    // The order: still owed, a part payment named one way everywhere ("Part paid · ₱X left", 29 Nov,
    // R5), its Paid stop not done (the invoice is open).
    const after = await invoiceOf(creditOrder);
    expect(after).toMatchObject({ status: "open", paid: 30000, balance: left });
    expect(after.state.word).toBe(`Part paid · ${screenPeso(left)} left · Due in 30 days`);
    // Money to collect (Due payments): the rest, with what was paid.
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(owed.rows.find((row) => row.invoiceId === invoice.id)).toMatchObject({ paid: 30000, balance: left, way: "credit" });
    // Invoices: among the unpaid, never among the paid, the same words.
    const unpaid = await read<InvoiceList>("fiona", `/api/invoices?tab=unpaid&customer=${creditCustomer}`);
    expect(unpaid.rows.find((row) => row.id === invoice.id)?.state.word).toBe(`Part paid · ${screenPeso(left)} left · Due in 30 days`);
    const paidTab = await read<InvoiceList>("fiona", `/api/invoices?tab=paid&customer=${creditCustomer}`);
    expect(paidTab.rows.some((row) => row.id === invoice.id)).toBe(false);
    // Collected (the money in): the ₱300, the rest still to pay.
    const collected = await read<CollectedLater>("fiona", `/api/finance/collected?month=${todayManila().slice(0, 7)}`);
    expect(collected.rows.find((row) => row.invoiceId === invoice.id)).toMatchObject({ amount: 30000, balance: left, payments: 1 });
    // Collections (the sellers' and heads' list) and the customer's statement owe the rest.
    const collections = await read<Collections>("fiona", "/api/my/collections?all=1");
    expect(collections.rows.find((row) => row.customerId === creditCustomer)?.owed).toBe(left);
    const statement = await read<Statement>("fiona", `/api/finance/statement/${creditCustomer}`);
    expect(statement.closing).toBe(left);
    expect(statement.lines.map((line) => [line.kind, line.credit])).toContainEqual(["payment", 30000]);

    // The customer's page: the same words on its orders and its invoices (29 Nov, R5: "Partly paid ·
    // Due in 30 days", with no amount left).
    const page = await read<CustomerPage>("fiona", `/api/customers/${creditCustomer}/page`);
    expect(page.orders.find((row) => row.id === creditOrder)?.invoice?.state.word).toBe(`Part paid · ${screenPeso(left)} left · Due in 30 days`);
    expect(page.invoices.find((row) => row.id === invoice.id)?.state.word).toBe(`Part paid · ${screenPeso(left)} left · Due in 30 days`);

    // Without saying what happens to the rest, it stays owed too (nothing is ever let go unasked).
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: 10000, method: "cash", reference: "PART-2", paidOn: todayManila() });
    expect((await invoiceOf(creditOrder)).balance).toBe(left - 10000);
  });

  it("refuses more than still owed, saying how much more, and records nothing", async () => {
    const invoice = await invoiceOf(creditOrder);
    const over = await refused(await pay(invoice.id, { amount: invoice.balance + 25000 }));
    expect(over).toEqual({ status: 400, message: `₱250.00 more than the ₱${(invoice.balance / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} still owed: check the amount.`, field: "amount" });
    expect((await invoiceOf(creditOrder)).balance).toBe(invoice.balance);
  });

  it("lets nothing go on any order but a guarantee letter's: its rest stays owed", async () => {
    const invoice = await invoiceOf(creditOrder);
    expect(await refused(await pay(invoice.id, { amount: 10000, rest: "let_go" }))).toMatchObject({ status: 400, field: "rest" });
    expect(await refused(await pay(invoice.id, { amount: 10000, deducted: 5000, deductionKind: "gl_waived" }))).toMatchObject({
      status: 400,
      field: "deductionKind",
    });
    expect((await invoiceOf(creditOrder)).balance).toBe(invoice.balance);
    // Paid in full at last: then, and only then, Paid.
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: invoice.balance, method: "bank", reference: "FULL-1", paidOn: todayManila() });
    const full = await invoiceOf(creditOrder);
    expect(full).toMatchObject({ status: "paid", balance: 0 });
    expect(full.state.word).toBe("Paid");
    expect(await lastEvent(creditOrder)).toMatch(/Paid in full\.$/);
    const paidTab = await read<InvoiceList>("fiona", `/api/invoices?tab=paid&customer=${creditCustomer}`);
    expect(paidTab.rows.some((row) => row.id === invoice.id)).toBe(true);
  });
});

describe("a guarantee letter paid short", () => {
  it("keeps the shortfall owed unless Finance chose to let it go; chosen, it closes the letter", async () => {
    const patient = await customer({ kind: "patient", name: "Short Letter Patient", phone: "0917 555 9101", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(patient, "patient");
    await asLetter(id, "pcso");
    await approve(id);
    const invoice = await invoiceOf(id);
    // The agency pays ₱600 of the letter: a part payment, the rest stays owed (the agency's or the
    // patient's).
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: 60000, method: "check", reference: "PCSO-CHK-1", paidOn: todayManila(), rest: "owed" });
    let letters = await read<GlMoneyList>("fiona", "/api/finance/gl");
    expect(letters.rows.find((row) => row.orderId === id)).toMatchObject({ agencyPaid: 60000, letGo: 0, owed: invoice.balance - 60000 });
    expect((await invoiceOf(id)).state.word).toBe(`Part paid · ${screenPeso(invoice.balance - 60000)} left · Guarantee letter · PCSO`);
    // Nothing received and nothing chosen: nothing to record.
    expect(await refused(await pay(invoice.id, { amount: 0 }))).toMatchObject({ status: 400, field: "amount" });
    expect(await refused(await pay(invoice.id, { amount: 0, rest: "owed" }))).toMatchObject({ status: 400, field: "amount" });

    // The patient pays ₱100 more and Finance chooses to let the rest go: settled, nothing owed.
    const rest = invoice.balance - 60000 - 10000;
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, {
      amount: 10000,
      payer: "patient",
      method: "cash",
      reference: "PT-1",
      paidOn: todayManila(),
      rest: "let_go",
    });
    const closed = await invoiceOf(id);
    expect(closed).toMatchObject({ status: "paid", balance: 0 });
    // Settled, not "Paid": the rest was let go (29 Nov: "Paid" only when paid in full).
    expect(closed?.state.word).toMatch(/^Settled · ₱[\d,.]+ let go$/);
    letters = await read<GlMoneyList>("fiona", "/api/finance/gl");
    expect(letters.rows.find((row) => row.orderId === id)).toMatchObject({ agencyPaid: 60000, patientPaid: 10000, letGo: rest, owed: 0 });
    const event = await lastEvent(id);
    expect(event).toContain(`let go by the company (the guarantee letter was paid short)`);
    expect(event).toMatch(/Settled: the rest let go\.$/);
    // Off Money to collect; the let-go part is no money in (Payments received counts it apart).
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(owed.rows.some((row) => row.invoiceId === invoice.id)).toBe(false);
    const month = todayManila().slice(0, 7);
    const received = await read<PaymentList>("fiona", `/api/payments?month=${month}&method=deduction`);
    expect(received.rows.find((row) => row.invoiceId === invoice.id)).toMatchObject({ amount: rest, deductionKind: "gl_waived" });
    const collected = await read<CollectedLater>("fiona", `/api/finance/collected?month=${month}`);
    expect(collected.rows.find((row) => row.invoiceId === invoice.id)).toMatchObject({ amount: 70000 + rest, payments: 3, balance: 0 });
  });

  it("lets a letter's rest go with nothing received now, once chosen (the agency's money recorded before)", async () => {
    const patient = await customer({ kind: "patient", name: "Late Let Go Patient", phone: "0917 555 9102", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(patient, "patient");
    await asLetter(id, "dswd");
    await approve(id);
    const invoice = await invoiceOf(id);
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: 80000, method: "check", reference: "DSWD-1", paidOn: todayManila() });
    expect((await invoiceOf(id)).balance).toBe(invoice.balance - 80000);
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: 0, method: "cash", paidOn: todayManila(), rest: "let_go" });
    expect(await invoiceOf(id)).toMatchObject({ status: "paid", balance: 0 });
    expect(await lastEvent(id)).toMatch(/^Nothing in cash, and ₱[\d,.]+ let go by the company \(the guarantee letter was paid short\) on .+\. Settled: the rest let go\.$/);
  });
});

describe("a letter whose rest was let go reads Settled everywhere, never Paid (29 Nov, R5: 2MG-500036)", () => {
  it("on the order, its timeline, the customer's page, Money received and the case", async () => {
    const patient = await customer({ kind: "patient", name: "Settled Letter Patient", phone: "0917 555 9103", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(patient, "patient");
    await asLetter(id, "pcso");
    await approve(id);
    await delivered(id);
    const invoice = await invoiceOf(id);
    // Delivered; the agency pays all but ₱15.59 and Finance lets the rest go.
    const short = 1559;
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, {
      amount: invoice.balance - short,
      method: "check",
      reference: "PCSO-R5",
      paidOn: todayManila(),
      rest: "let_go",
    });

    // The timeline: complete, settled with what was let go (it said "delivered and paid").
    const [completed] = await rows<{ message: string }>(
      db,
      sql`select message from order_event where order_id = ${id} and stage = 'completed' order by id desc limit 1`,
    );
    expect(completed?.message).toBe("Completed: delivered, settled: ₱15.59 let go.");
    // The order: its invoice settled, what was let go, the let-go row named for what it is.
    let detail = await read<OrderDetail>("fiona", `/api/orders/${id}`);
    expect(detail.money.invoice).toMatchObject({ status: "paid", balance: 0, letGo: short });
    expect(detail.money.invoice?.state.word).toBe("Settled · ₱15.59 let go");
    expect(detail.money.payments.find((row) => row.deductionKind === "gl_waived")?.methodLabel).toBe("Guarantee letter shortfall let go");
    expect(detail.events.map((event) => event.message)).toContain("Completed: delivered, settled: ₱15.59 let go.");
    // A line written before in the old words reads in today's, the timeline keeping what was written.
    await db.execute(
      sql`insert into order_event (order_id, kind, stage, message, by_person)
        values (${id}, 'status', 'completed', 'Completed: delivered and paid.',
          (select e.by_person from order_event e where e.order_id = ${id} order by e.id desc limit 1))`,
    );
    detail = await read<OrderDetail>("fiona", `/api/orders/${id}`);
    expect(detail.events.map((event) => event.message)).not.toContain("Completed: delivered and paid.");
    expect(detail.events.filter((event) => event.message === "Completed: delivered, settled: ₱15.59 let go.")).toHaveLength(2);

    // The customer's page: paid is what was paid, the let-go apart; the order, the invoice and the
    // activity say settled; the let-go row is the company's.
    const page = await read<CustomerPage>("fiona", `/api/customers/${patient}/page`);
    expect(page.totals).toMatchObject({ paid: invoice.total - short, letGo: short });
    expect(page.orders.find((row) => row.id === id)?.invoice?.state.word).toBe("Settled · ₱15.59 let go");
    expect(page.invoices.find((row) => row.id === invoice.id)).toMatchObject({ balance: 0, letGo: short, state: { word: "Settled · ₱15.59 let go" } });
    expect(page.payments.map((row) => row.methodLabel)).toEqual(expect.arrayContaining(["Check", "Guarantee letter shortfall let go"]));
    expect(page.payments.map((row) => row.methodLabel)).not.toContain("Deducted by the customer");
    expect(page.events.map((event) => event.message)).not.toContain("Completed: delivered and paid.");
    expect(page.events.map((event) => event.message)).toContain("Completed: delivered, settled: ₱15.59 let go.");

    // Money received: the agency's money a part, settled since by letting the rest go.
    const received = await read<MoneyReceived>("fiona", `/api/finance/received?month=${todayManila().slice(0, 7)}`);
    const mine = received.rows.filter((row) => row.orderId === id);
    expect(mine.find((row) => row.method === "check")?.part).toEqual({ leftThen: short, leftNow: 0, letGo: short });
    expect(mine.find((row) => row.method === "deduction")).toMatchObject({ methodLabel: "Guarantee letter shortfall let go", money: false, part: null });

    // The case: the history's line, the step, what is next and the road's last stop say settled.
    const history = await caseHistory(db, { id: 0, phoneKey: null, customerId: patient });
    expect(history.orders.find((row) => row.id === id)).toMatchObject({ invoiceBalance: 0, invoiceLetGo: short });
    expect(stepsOf("gl", "done", short).words).toEqual({ value: "done", label: "Settled", hint: "₱15.59 let go" });
    expect(stepsOf("gl", "done").words.label).toBe("Paid");
    const facts = {
      road: "gl" as const, agency: "pcso", lost: false, quoted: true, rxNeeded: true, files: new Set<never>(), glApplied: true,
      glLetter: true, glVerified: true, glProblem: null, claimSent: true,
      order: { status: "completed" as const, flagReason: null, courier: null, tracking: null, rider: null, method: null, paid: true, letGo: short, advance: false, proof: false },
    };
    expect(nextOf(facts, "done")).toBe("Delivered, settled: ₱15.59 let go; refill when due");
    expect(nextOf({ ...facts, order: { ...facts.order, letGo: 0 } }, "done")).toBe("Delivered and paid; refill when due");
    const road = (letGo: number) =>
      journeyStops({
        lead: { state: "ordered", assistance: "gl", road_step: "done", quote: "saved" },
        rx: { state: "approved" },
        gl: { state: "paid", claim_sent_on: todayManila(), let_go: letGo },
        order: { state: "delivered" },
        approved: [],
      }).find((stop) => stop.key === "paid");
    expect(road(short)).toMatchObject({ label: "Settled", state: "done" });
    expect(road(0)).toMatchObject({ label: "Paid", state: "done" });
  });
});
