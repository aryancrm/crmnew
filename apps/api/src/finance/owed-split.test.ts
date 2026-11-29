// Money owed on Finance's side of one rule (29 Nov night, the full check; finance/dues.ts: cash on
// delivery not delivered and advance pay not checked yet are not owed till then, and a guarantee
// letter's money is the agency's):
// - Customers owe: advance pay waiting for Finance's check is apart, named for what it is, never as
//   cash on delivery; a guarantee letter's money says the agency pays it.
// - Guarantee letters: an order not approved yet (no invoice) owes nothing and stands apart.
// - Finance's line on a letter's order says the agency pays, not "the customer pays 60 days after".
// - A patient's payment takes no tax withheld, retention or deductions (a business's fields).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Catalogue, FinanceBoard, GlMoneyList, OrderDetail, OwedGlance, OwedInvoices } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine: number;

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
const patient = async (name: string, phone: string, paymentTerms: "cod" | "advance") => {
  const response = await post("sarla", "/api/customers", { kind: "patient", name, phone, city: "Pasay", paymentTerms });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};
const paper = async (orderId: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 5])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, {
    method: "POST",
    headers: { cookie: cookies.ryan as string },
    body: form,
  });
  expect(response.status, await response.clone().text()).toBe(200);
};
/** Ryan places a patient's order with the prescription and the ID on it. */
const placed = async (customerId: number) => {
  const response = await post("ryan", "/api/orders", {
    customerId,
    items: [{ medicineId: medicine, qty: 1, priceKind: "patient" }],
  });
  expect(response.status, await response.clone().text()).toBe(200);
  const id = ((await response.json()) as { id: number }).id;
  await paper(id, "prescription");
  await paper(id, "valid_id");
  return id;
};
const approve = async (id: number) =>
  expect((await post("sarla", await ticked(db, `/api/orders/${id}/approve`))).status).toBe(200);
const invoiceOf = async (id: number) => (await read<OrderDetail>("fiona", `/api/orders/${id}`)).money.invoice;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  medicine = catalogue.rows.find((item) => item.prices.patient !== undefined && item.total >= 100 && !item.promo)?.id as number;
});

describe("what customers owe, on Finance's page", () => {
  it("keeps advance pay waiting for Finance's check apart, named for what it is, and out of what is owed", async () => {
    const id = await placed(await patient("Owed Advance Patient", "0917 555 0201", "advance"));
    await paper(id, "payment_proof");
    await approve(id);
    const invoice = await invoiceOf(id);
    expect(invoice?.terms).toBe("advance");
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    // Not among what is owed (nor cash on delivery to come): apart, as paid in advance to check.
    expect(owed.rows.some((row) => row.invoiceId === invoice?.id)).toBe(false);
    const checking = owed.checking.find((row) => row.invoiceId === invoice?.id);
    expect(checking).toMatchObject({ state: "checking", terms: "Advance", balance: invoice?.balance });
    expect(owed.totals.checking).toBeGreaterThanOrEqual(invoice?.balance as number);
    expect(owed.totals.owed).toBe(owed.rows.filter((row) => row.state !== "on_delivery").reduce((sum, row) => sum + row.balance, 0));
    // The Home's card adds up the same list (the same totals).
    const glance = await read<OwedGlance>("naresh", "/api/finance/owed/glance");
    expect(glance.totals).toEqual(owed.totals);

    // Finance confirms the money: then it is paid, off both.
    const confirmed = await post("fiona", `/api/finance/orders/${id}/confirm-payment`, {
      amount: invoice?.balance,
      method: "cash",
      paidOn: todayManila(),
      checked: true,
    });
    expect(confirmed.status, await confirmed.clone().text()).toBe(200);
    const after = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(after.checking.some((row) => row.invoiceId === invoice?.id)).toBe(false);
    expect(after.rows.some((row) => row.invoiceId === invoice?.id)).toBe(false);
  });

  it("says a guarantee letter's money is the agency's; an order not approved yet owes nothing, apart", async () => {
    const id = await placed(await patient("Owed Letter Patient", "0917 555 0202", "cod"));
    // A letter's order as PAP places it: billed to the agency, paid after the claim.
    await db.execute(
      sql`update sales_order set order_type = 'gl', source = 'pcso', payment_terms = 'days', payment_days = 60 where id = ${id}`,
    );
    // Not approved yet: no invoice, nothing owed, apart from the billed ones (it was "Still owed").
    let letters = await read<GlMoneyList>("fiona", "/api/finance/gl");
    let row = letters.rows.find((one) => one.orderId === id);
    expect(row).toMatchObject({ stage: "approve", owed: 0, invoiceId: null });
    expect(letters.counts.approve).toBeGreaterThanOrEqual(1);

    await approve(id);
    const invoice = await invoiceOf(id);
    letters = await read<GlMoneyList>("fiona", "/api/finance/gl");
    row = letters.rows.find((one) => one.orderId === id);
    expect(row).toMatchObject({ stage: "deliver", owed: invoice?.balance });
    // On Customers owe: owed to us, the agency's, said so.
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(owed.rows.find((one) => one.invoiceId === invoice?.id)).toMatchObject({ agency: "PCSO" });
    expect(owed.totals.agency).toBeGreaterThanOrEqual(invoice?.balance as number);
    expect(owed.rows.filter((one) => one.agency === null).every((one) => one.orderId !== id)).toBe(true);
    // Finance's board says the same figures as the page it opens (it left a letter's order not
    // delivered yet out of what is owed).
    const board = await read<FinanceBoard>("fiona", "/api/finance/board");
    expect(board.money).toMatchObject({ owed: owed.totals.owed, overdue: owed.totals.overdue, onDelivery: owed.totals.onDelivery });

    // Finance checks it and sends it on: its line says the agency pays, not the customer.
    const sent = await post("fiona", `/api/finance/orders/${id}/invoice`, {});
    expect(sent.status, await sent.clone().text()).toBe(200);
    const events = (await read<OrderDetail>("fiona", `/api/orders/${id}`)).events.map((event) => event.message);
    expect(events).toContain("Checked by Finance: PCSO pays on its guarantee letter, claimed after the delivery. It goes to Dispatch.");
    expect(events.some((message) => message.includes("the customer pays"))).toBe(false);
  });
});

describe("a patient's payment", () => {
  it("takes the money only: no tax withheld, retention or deductions, which are a business's", async () => {
    const id = await placed(await patient("Owed Cash Patient", "0917 555 0203", "cod"));
    await approve(id);
    // Delivered: the rider's cash is Finance's to record.
    await db.execute(sql`update sales_order set status = 'completed', delivered_on = ${todayManila()}::date where id = ${id}`);
    const invoice = await invoiceOf(id);
    const pay = (more: object) =>
      post("fiona", `/api/invoices/${invoice?.id}/payments`, {
        amount: (invoice?.balance as number) - 100,
        method: "cash",
        paidOn: todayManila(),
        ...more,
      });
    const refused = async (more: object, field: string) => {
      const response = await pay(more);
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: { field?: string } }).error.field).toBe(field);
    };
    await refused({ withheld: 100, form2307: "2307-1", taxAtc: "WC158" }, "withheld");
    await refused({ retention: 100 }, "retention");
    await refused({ deducted: 100, deductionKind: "penalty" }, "deducted");
    const [still] = await rows<{ paid: number }>(db, sql`select paid::int as paid from invoice where id = ${invoice?.id}`);
    expect(still?.paid).toBe(0);
    // The money itself goes in.
    const paid = await pay({ amount: invoice?.balance });
    expect(paid.status, await paid.clone().text()).toBe(200);
    expect((await invoiceOf(id))?.status).toBe("paid");
  });
});
