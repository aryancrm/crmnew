// A business's quotation, end to end (docs/PLAN.md 38): the seller writes it with the order's own
// price rules, sends it, the customer asks for another rate, a new version is made and the old one
// kept, the customer accepts with their purchase order, and it becomes a sales order on the same
// order line with their PO on the order's papers. Who may read and who may change one; a rate
// that ran out; what Inventory sees; the data checks.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { runChecks } from "../checks/integrity";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Catalogue, MedicineDetail, OrderDashboard, OrderDetail, QuotationDetail, QuotationDoc, QuotationList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital = 0;
let patient = 0;
let first: { id: number; price: number };
let second: { id: number; price: number };
const today = todayManila();

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const message = async (response: Response) => ((await response.json()) as { error: { message: string } }).error.message;

/** What Ryan types for the hospital: 200 of the first at ₱1 under the list, 50 of the second at the list. */
const typed = (more: Record<string, unknown> = {}) => ({
  customerId: hospital,
  items: [
    { medicineId: first.id, qty: 200, priceKind: "hospital", unitPrice: first.price - 100, reason: "Bulk: 200 pieces in one delivery" },
    { medicineId: second.id, qty: 50, priceKind: "hospital" },
  ],
  validUntil: addDays(today, 10),
  paymentTerm: "NET 30",
  note: "Delivery within 5 working days of your purchase order.",
  asked: "Their pharmacy's list for January, by email",
  theirRef: "RFQ-2026-118",
  ...more,
});

async function made(more: Record<string, unknown> = {}): Promise<number> {
  const response = await post("ryan", "/api/quotations", typed(more));
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
}
const detail = (who: string, id: number) => read<QuotationDetail>(who, `/api/quotations/${id}`);

/** A quotation sent and accepted, ready for its order. */
async function accepted(po = "PO-7781"): Promise<number> {
  const id = await made();
  expect((await post("ryan", `/api/quotations/${id}/send`, { via: "email" })).status).toBe(200);
  expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "accepted", customerPo: po })).status).toBe(200);
  return id;
}

/** The order form's lines for a quotation's newest version, as the screen fills them. */
async function orderBody(id: number, more: Record<string, unknown> = {}) {
  const { versions, quotation } = await detail("ryan", id);
  return {
    customerId: quotation.customerId,
    quotationId: id,
    type: "po",
    customerPo: quotation.customerPo,
    paymentTerm: versions[0]?.paymentTerm,
    items: (versions[0]?.lines ?? [])
      .filter((line) => !line.free)
      .map((line) => ({
        medicineId: line.medicineId,
        qty: line.qty,
        priceKind: line.priceKind,
        ...(line.unitPrice !== line.listPrice ? { unitPrice: line.unitPrice, reason: line.reason } : {}),
      })),
    ...more,
  };
}

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "sarla", "fiona", "marco", "irene", "jane", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const add = async (body: Record<string, unknown>) =>
    ((await (await post("sarla", "/api/customers", body)).json()) as { id: number }).id;
  hospital = await add({ kind: "hospital", name: "Pasay General Hospital", city: "Pasay", paymentTerms: "cod" });
  patient = await add({ kind: "patient", name: "Test Patient", city: "Pasay", phone: "09171234567", paymentTerms: "cod" });
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const priced = catalogue.rows.filter((item) => item.prices.hospital !== undefined && item.total >= 300 && item.offers.length === 0 && !item.promo);
  if (priced.length < 2) throw new Error("the fixture needs two medicines with a hospital price and stock");
  first = { id: priced[0]?.id as number, price: priced[0]?.prices.hospital as number };
  second = { id: priced[1]?.id as number, price: priced[1]?.prices.hospital as number };
});

describe("a quotation is written with the order's own price rules", () => {
  it("is numbered, priced line by line, and waits as a draft", async () => {
    const id = await made();
    const { quotation, versions, can, stock } = await detail("ryan", id);
    expect(quotation.code).toMatch(/^QT-\d{6}$/);
    expect(quotation).toMatchObject({ status: "draft", version: 1, belowList: true, theirRef: "RFQ-2026-118" });
    expect(versions).toHaveLength(1);
    expect(versions[0]?.total).toBe(200 * (first.price - 100) + 50 * second.price);
    expect(versions[0]?.listTotal).toBe(200 * first.price + 50 * second.price);
    expect(versions[0]?.lines[0]).toMatchObject({ listPrice: first.price, unitPrice: first.price - 100, reason: "Bulk: 200 pieces in one delivery" });
    expect(versions[0]?.lines[1]).toMatchObject({ listPrice: second.price, unitPrice: second.price, reason: null });
    expect(can).toMatchObject({ edit: true, send: true, answer: false, revise: false, order: false });
    // The shelf beside each medicine: what is free to sell now.
    expect(stock.map((one) => one.medicineId).sort()).toEqual([first.id, second.id].sort());
  });

  it("asks why a rate is under the list, as an order does", async () => {
    const response = await post("ryan", "/api/quotations", typed({ items: [{ medicineId: first.id, qty: 10, priceKind: "hospital", unitPrice: first.price - 100 }] }));
    expect(response.status).toBe(400);
    expect(await message(response)).toContain("below");
  });

  it("is a business's: a patient's quotation stays on their enquiry", async () => {
    const response = await post("ryan", "/api/quotations", typed({ customerId: patient }));
    expect(response.status).toBe(400);
    expect(await message(response)).toContain("Leads & enquiries");
  });

  it("holds its rates from today, for a year at most", async () => {
    expect((await post("ryan", "/api/quotations", typed({ validUntil: addDays(today, -1) }))).status).toBe(400);
    expect((await post("ryan", "/api/quotations", typed({ validUntil: addDays(today, 400) }))).status).toBe(400);
  });

  it("is written by the sellers only", async () => {
    for (const who of ["sarla", "fiona", "marco", "irene"]) expect((await post(who, "/api/quotations", typed())).status).toBe(403);
  });
});

describe("the customer's answer, and a new version for another rate", () => {
  let id = 0;

  it("a draft is changed as it is; a sent one is kept as the customer saw it", async () => {
    id = await made();
    const { customerId: _customer, ...rest } = typed();
    const again = { ...rest, items: [{ medicineId: first.id, qty: 300, priceKind: "hospital" }] };
    expect((await post("ryan", `/api/quotations/${id}/save`, again)).status).toBe(200);
    const changed = await detail("ryan", id);
    expect(changed.versions[0]?.total).toBe(300 * first.price);
    // Its history says what it is now, not only what it started as.
    expect(changed.events.map((event) => event.message).join(" ")).toContain("changed version 1 before sending it");
    // No answer before it is sent.
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "accepted" })).status).toBe(409);
    expect((await post("ryan", `/api/quotations/${id}/send`, { via: "viber" })).status).toBe(200);
    const sent = await detail("ryan", id);
    expect(sent.quotation).toMatchObject({ status: "sent", statusLabel: "With the customer", expired: false });
    expect(sent.versions[0]).toMatchObject({ sentVia: "viber", sentBy: "Ryan" });
    expect((await post("ryan", `/api/quotations/${id}/save`, again)).status).toBe(409);
  });

  it("another rate asked for needs their words, and a new version keeps the old one", async () => {
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "asked" })).status).toBe(400);
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "asked", note: "₱2 less a piece, or they go to another supplier." })).status).toBe(200);
    const asked = await detail("ryan", id);
    // Their words end in a full stop of their own: ours isn't doubled after it.
    expect(asked.events.map((event) => event.message).join(" ")).toContain("another supplier. Written by");
    expect(asked.quotation.status).toBe("revise");
    expect(asked.quotation.next).toContain("₱2 less a piece");
    expect(asked.can).toMatchObject({ revise: true, answer: false, order: false });
    const { customerId: _customer, ...rest } = typed();
    const lower = { ...rest, items: [{ medicineId: first.id, qty: 300, priceKind: "hospital", unitPrice: first.price - 200, reason: "Matched: ₱2 less for 300 pieces" }] };
    const revised = await post("ryan", `/api/quotations/${id}/revise`, lower);
    expect(revised.status, await revised.clone().text()).toBe(200);
    const now = await detail("ryan", id);
    expect(now.quotation).toMatchObject({ status: "draft", version: 2 });
    expect(now.versions.map((version) => version.n)).toEqual([2, 1]);
    // Version 1 as the customer saw it, with their answer.
    expect(now.versions[1]).toMatchObject({ total: 300 * first.price, answer: "asked", sentVia: "viber" });
    expect(now.versions[0]).toMatchObject({ total: 300 * (first.price - 200), sentAt: null, answer: null });
  });

  it("accepted with their purchase order's number and file", async () => {
    // Their PO can't be attached before they agree.
    const form = () => {
      const body = new FormData();
      body.set("kind", "po");
      body.set("file", new File([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])], "PO-7781.pdf", { type: "application/pdf" }));
      return body;
    };
    const upload = () => app.request(`/api/quotations/${id}/files`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form() });
    expect((await upload()).status).toBe(409);
    expect((await post("ryan", `/api/quotations/${id}/send`, { via: "email" })).status).toBe(200);
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "accepted", customerPo: "PO-7781", note: "Dr. Reyes, by email" })).status).toBe(200);
    expect((await upload()).status).toBe(200);
    const done = await detail("ryan", id);
    expect(done.quotation).toMatchObject({ status: "accepted", customerPo: "PO-7781", next: "Accepted: make the sales order" });
    expect(done.files).toMatchObject([{ kind: "po", name: "PO-7781.pdf" }]);
    expect(done.can).toMatchObject({ order: true, edit: false, answer: false });
    const paper = await get("ryan", `/api/quotation-files/${done.files[0]?.id}`);
    expect(paper.status).toBe(200);
    expect(paper.headers.get("content-type")).toBe("application/pdf");
    // The PO number corrected.
    expect((await post("ryan", `/api/quotations/${id}/po`, { customerPo: "PO-7781-A" })).status).toBe(200);
    expect((await detail("ryan", id)).quotation.customerPo).toBe("PO-7781-A");
  });

  it("becomes a sales order on the order line, with their PO on its papers, once", async () => {
    const body = await orderBody(id);
    const placed = await post("ryan", "/api/orders", body);
    expect(placed.status, await placed.clone().text()).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    const order = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    // The same order line: it waits for Management, who sees the rate under the list.
    expect(order.order).toMatchObject({ status: "pending_approval", customerPo: "PO-7781-A", total: 300 * (first.price - 200) });
    expect(order.quotation).toMatchObject({ version: 2, same: true, customerPo: "PO-7781-A" });
    expect(order.papers.map((paper) => paper.kind)).toContain("po");
    expect(order.events.map((event) => event.message).join(" ")).toContain("Made from quotation QT-");
    expect(order.findings.map((finding) => finding.kind)).toContain("price");
    const now = await detail("ryan", id);
    expect(now.quotation).toMatchObject({ status: "ordered", orderId, orderCode: order.order.code });
    expect(now.order).toMatchObject({ id: orderId, same: true });
    expect(now.can).toMatchObject({ order: false, revise: false, cancel: false });
    // Not twice.
    const twice = await post("ryan", "/api/orders", body);
    expect(twice.status).toBe(409);
    expect(await message(twice)).toContain("already has its sales order");
    // Its order cancelled: the quotation may get another.
    expect((await post("ryan", `/api/orders/${orderId}/withdraw`, { reason: "Placed twice by mistake" })).status).toBe(200);
    // It reads as accepted again, is back on the seller's To do and menu count, and its pieces are quoted again.
    const back = await detail("ryan", id);
    expect(back.quotation.status).toBe("accepted");
    expect(back.quotation.next).toContain("was cancelled");
    expect(back.order).toMatchObject({ id: orderId, status: "cancelled" });
    expect(back.can).toMatchObject({ order: true, revise: true, cancel: true });
    const todo = await read<QuotationList>("ryan", "/api/quotations?tab=todo");
    expect(todo.rows.find((row) => row.id === id)).toMatchObject({ status: "accepted" });
    expect(todo.tabs.find((tab) => tab.key === "todo")?.count).toBe(todo.rows.length);
    const ordered = await read<QuotationList>("ryan", "/api/quotations?tab=ordered");
    expect(ordered.rows.find((row) => row.id === id)).toBeUndefined();
    const again = await post("ryan", "/api/orders", body);
    expect(again.status, await again.clone().text()).toBe(200);
    const secondId = ((await again.json()) as { id: number }).id;
    expect((await detail("ryan", id)).quotation.orderId).toBe(secondId);
  });
});

describe("an order made from a quotation", () => {
  it("needs the customer's yes first, and the same customer", async () => {
    const id = await made();
    const body = await orderBody(id);
    const early = await post("ryan", "/api/orders", body);
    expect(early.status).toBe(409);
    expect(await message(early)).toContain("isn't accepted");
    expect((await post("ryan", "/api/orders", { ...(await orderBody(await accepted())), customerId: patient, type: "patient" })).status).toBe(400);
  });

  it("says so when its lines aren't the quotation's", async () => {
    const id = await accepted();
    const body = await orderBody(id);
    const fewer = { ...body, items: body.items.map((item, index) => (index === 1 ? { ...item, qty: 20 } : item)) };
    const placed = await post("ryan", "/api/orders", fewer);
    expect(placed.status, await placed.clone().text()).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    const order = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    expect(order.quotation?.same).toBe(false);
    expect(order.events.map((event) => event.message).join(" ")).toContain("Not the same as the quotation");
  });

  it("another seller can't make it", async () => {
    const id = await accepted();
    expect((await post("jane", "/api/orders", await orderBody(id))).status).toBe(404);
  });
});

describe("who reads a quotation and who changes it", () => {
  it("the seller and their lead work it; Management, the CEO read; other desks don't see it", async () => {
    const id = await made();
    const code = (await detail("ryan", id)).quotation.code;
    // The lead, as the seller would.
    expect((await detail("daniel", id)).can).toMatchObject({ edit: true, send: true });
    // Management and the CEO read only.
    for (const who of ["sarla", "naresh"]) {
      expect((await detail(who, id)).can).toMatchObject({ edit: false, send: false, answer: false, cancel: false });
      expect((await post(who, `/api/quotations/${id}/send`, { via: "email" })).status).toBe(403);
      expect((await read<QuotationList>(who, "/api/quotations?tab=all")).rows.some((row) => row.code === code)).toBe(true);
    }
    // Another seller, Finance, Dispatch and Inventory: not theirs.
    for (const who of ["jane", "fiona", "marco", "irene"]) {
      expect((await get(who, `/api/quotations/${id}`)).status).toBe(404);
      expect((await read<QuotationList>(who, "/api/quotations?tab=all")).rows).toHaveLength(0);
    }
  });

  it("the list's tabs count what they list, and the menu's count is the To do tab", async () => {
    for (const who of ["ryan", "daniel", "sarla"]) {
      const all = await read<QuotationList>(who, "/api/quotations?tab=all");
      for (const tab of all.tabs) {
        const list = await read<QuotationList>(who, `/api/quotations?tab=${tab.key}`);
        expect(list.rows.length, `${who} ${tab.key}`).toBe(tab.count);
      }
      const todo = all.tabs.find((tab) => tab.key === "todo")?.count ?? -1;
      const badge = (await read<OrderDashboard>(who, "/api/orders/dashboard")).attention.quotations;
      // Management reads them and has nothing to do on them.
      expect(badge).toBe(who === "sarla" ? 0 : todo);
    }
    // The customer's own page asks for theirs.
    const theirs = await read<QuotationList>("ryan", `/api/quotations?tab=all&customer=${hospital}`);
    expect(theirs.rows.every((row) => row.customerId === hospital)).toBe(true);
    expect((await read<QuotationList>("ryan", `/api/quotations?tab=all&customer=${patient}`)).rows).toHaveLength(0);
  });
});

describe("rates that ran out, a refusal, a cancellation", () => {
  it("a sent quotation past its last day is ours to act on: no yes on it, a new version instead", async () => {
    const id = await made();
    await post("ryan", `/api/quotations/${id}/send`, { via: "printed" });
    await db.execute(sql`update quotation_version set valid_until = ${addDays(today, -2)}::date where quotation_id = ${id}`);
    const stale = await detail("ryan", id);
    expect(stale.quotation).toMatchObject({ status: "sent", expired: true, statusLabel: "No answer · rates ran out" });
    expect((await read<QuotationList>("ryan", "/api/quotations?tab=todo")).rows.some((row) => row.id === id)).toBe(true);
    expect((await read<QuotationList>("ryan", "/api/quotations?tab=sent")).rows.some((row) => row.id === id)).toBe(false);
    const yes = await post("ryan", `/api/quotations/${id}/answer`, { answer: "accepted" });
    expect(yes.status).toBe(409);
    expect(await message(yes)).toContain("ran out");
    expect((await post("ryan", `/api/quotations/${id}/send`, { via: "email" })).status).toBe(400);
    const { customerId: _customer, ...rest } = typed();
    expect((await post("ryan", `/api/quotations/${id}/revise`, rest)).status).toBe(200);
    expect((await detail("ryan", id)).quotation).toMatchObject({ status: "draft", version: 2, expired: false });
    expect((await read<QuotationDoc>("ryan", `/api/quotations/${id}/doc?v=1`)).quotation.ribbon).toBe("Replaced");
  });

  it("a refusal keeps its reason; the customer may come back for a new version", async () => {
    const id = await made();
    await post("ryan", `/api/quotations/${id}/send`, { via: "email" });
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "refused" })).status).toBe(400);
    expect((await post("ryan", `/api/quotations/${id}/answer`, { answer: "refused", note: "Bought from their old supplier" })).status).toBe(200);
    const refused = await detail("ryan", id);
    expect(refused.quotation).toMatchObject({ status: "refused", closedReason: "Bought from their old supplier" });
    expect(refused.can).toMatchObject({ revise: true, order: false });
    expect((await read<QuotationList>("ryan", "/api/quotations?tab=closed")).rows.some((row) => row.id === id)).toBe(true);
  });

  it("a cancelled quotation is kept, and nothing more happens on it", async () => {
    const id = await made();
    expect((await post("ryan", `/api/quotations/${id}/cancel`, { reason: "" })).status).toBe(400);
    expect((await post("ryan", `/api/quotations/${id}/cancel`, { reason: "The hospital's budget was pulled" })).status).toBe(200);
    const gone = await detail("ryan", id);
    expect(gone.quotation.status).toBe("cancelled");
    expect(gone.versions).toHaveLength(1);
    expect(gone.can).toMatchObject({ edit: false, send: false, revise: false, cancel: false, order: false, files: false });
    expect((await post("ryan", `/api/quotations/${id}/send`, { via: "email" })).status).toBe(409);
  });
});

describe("the printed quotation, and what Inventory sees", () => {
  it("prints the version with its VAT split, and marks its state", async () => {
    const id = await made();
    const draft = await read<QuotationDoc>("ryan", `/api/quotations/${id}/doc`);
    expect(draft.quotation).toMatchObject({ ribbon: "Draft", version: 1, theirRef: "RFQ-2026-118", terms: "NET 30", validUntil: addDays(today, 10) });
    expect(draft.items).toHaveLength(2);
    // The seller by name on the customer's paper, never the Zoho-era "HOSP | Ryan …" (20 Dec).
    expect(draft.quotation.salesperson).not.toContain("|");
    expect(draft.items.reduce((sum, item) => sum + item.amount, 0)).toBe(draft.quotation.total);
    await post("ryan", `/api/quotations/${id}/send`, { via: "email" });
    expect((await read<QuotationDoc>("ryan", `/api/quotations/${id}/doc`)).quotation.ribbon).toBe("Sent");
  });

  it("the medicine's page counts pieces on open quotations, not held; an order then holds them", async () => {
    const before = await read<MedicineDetail>("irene", `/api/inventory/medicines/${second.id}`);
    const id = await accepted("PO-9001");
    const open = await read<MedicineDetail>("irene", `/api/inventory/medicines/${second.id}`);
    expect((open.quoted?.qty ?? 0) - (before.quoted?.qty ?? 0)).toBe(50);
    expect(open.quoted?.list.some((one) => one.id === id && one.qty === 50)).toBe(true);
    // Not held: free to sell is the same.
    expect(open.free).toBe(before.free);
    // A seller sees the count, not whose they are.
    const seller = await read<MedicineDetail>("ryan", `/api/inventory/medicines/${second.id}`);
    expect(seller.quoted?.qty).toBe(open.quoted?.qty);
    expect(seller.quoted?.list).toHaveLength(0);
    // Ordered: off the quotations' count, onto the pieces placed orders hold.
    const placed = await post("ryan", "/api/orders", await orderBody(id));
    expect(placed.status).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    const held = await read<MedicineDetail>("irene", `/api/inventory/medicines/${second.id}`);
    expect(held.quoted?.list.some((one) => one.id === id)).toBe(false);
    expect(held.promised - open.promised).toBe(50);
    // The order taken back: the pieces are let go, and count as quoted again.
    expect((await post("ryan", `/api/orders/${orderId}/withdraw`, { reason: "The hospital moved the delivery" })).status).toBe(200);
    const again = await read<MedicineDetail>("irene", `/api/inventory/medicines/${second.id}`);
    expect(again.promised).toBe(open.promised);
    expect(again.quoted?.list.some((one) => one.id === id && one.qty === 50)).toBe(true);
    // A new version written after it (the data checks below must still find nothing wrong).
    const { customerId: _customer, ...rest } = typed();
    expect((await post("ryan", `/api/quotations/${id}/revise`, rest)).status).toBe(200);
    expect((await detail("ryan", id)).quotation).toMatchObject({ status: "draft", version: 2 });
    expect((await read<MedicineDetail>("irene", `/api/inventory/medicines/${second.id}`)).quoted?.list.some((one) => one.id === id)).toBe(false);
  });
});

describe("the data checks", () => {
  it("find nothing wrong after all of the above", async () => {
    const checks = await runChecks(db);
    const mine = checks.checks.filter((check) => check.key.startsWith("quotation_"));
    expect(mine).toHaveLength(3);
    expect(mine.filter((check) => !check.ok).map((check) => check.problems)).toEqual([]);
  });

  it("name a quotation whose total isn't its lines", async () => {
    const id = await made();
    await db.execute(sql`update quotation_version set total = total + 1 where quotation_id = ${id}`);
    const checks = await runChecks(db);
    expect(checks.checks.find((check) => check.key === "quotation_versions")?.count).toBe(1);
    await db.execute(sql`update quotation_version set total = total - 1 where quotation_id = ${id}`);
    const [left] = await rows<{ n: number }>(db, sql`select count(*)::int as n from quotation`);
    expect(left?.n).toBeGreaterThan(5);
  });
});
