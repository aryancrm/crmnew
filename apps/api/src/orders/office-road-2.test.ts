// The office road's second round (29 Nov, the re-check), on the orders' side:
// - All orders has an "Open now" tab, the very orders of My orders' Open now (the CEO's "Orders right
//   now" opened every order).
// - A Finance hold ends by itself when a proof of payment comes only when it waited for that proof;
//   any other stays, its reason kept.
// - Cards say whose a sent-back order is to anyone but its seller, and what Management looks at to
//   anyone who doesn't decide it; a delivered order says its missing papers as its page does.
// - A press made on a page that showed the order at another step is refused: it has moved on.
// - Words: one full stop after a take-back's reason; a letter's approval says the agency pays.
// - Speed leaves a seller's withdrawal out of Management's time.
// - The order page names the seller's work; the customer's orders keep each medicine's strength.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { medicineLabel, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Catalogue, MyOrders, OrderBoard, OrderDetail, OrderHistory, OrderList, SpeedReport } from "../types";
import { proofHold } from "./rules";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine: { id: number; name: string };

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
  return response;
};
const customer = async (body: Record<string, string>) =>
  ((await (await ok("sarla", "/api/customers", body)).json()) as { id: number }).id;
const placed = async (customerId: number, priceKind: "patient" | "hospital") =>
  ((await (await ok("ryan", "/api/orders", { customerId, items: [{ medicineId: medicine.id, qty: 1, priceKind }] })).json()) as {
    id: number;
  }).id;
const paper = async (orderId: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 3])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form });
  expect(response.status, await response.clone().text()).toBe(200);
};
const approve = async (id: number) => ok("sarla", await ticked(db, `/api/orders/${id}/approve`));
const detail = (who: string, id: number) => read<OrderDetail>(who, `/api/orders/${id}`);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "naresh", "daniel"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find(
    (item) => item.prices.patient !== undefined && item.prices.hospital !== undefined && item.total >= 100 && !item.promo && item.strength,
  );
  medicine = { id: row?.id as number, name: medicineLabel(row?.name as string, row?.strength) };
});

describe("All orders' Open now", () => {
  it("holds every open order, at a desk, on hold or sent back, as My orders' Open now", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Hospital", city: "Pasay", paymentTerms: "cod" });
    const waiting = await placed(hospital, "hospital");
    const sentBack = await placed(hospital, "hospital");
    await ok("sarla", `/api/orders/${sentBack}/send_back`, { reason: "Fix the price." });
    const cancelled = await placed(hospital, "hospital");
    await ok("sarla", `/api/orders/${cancelled}/cancel`, { reason: "Round two test" });
    const board = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=open");
    const [open] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from sales_order o
        where o.status in ('pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing', 'shipped', 'on_hold', 'exception')
          or (o.status = 'draft' and o.sent_back_at is not null)`,
    );
    expect(board.tab).toBe("open");
    expect(board.counts.open).toBe(open?.n);
    const shown = board.cards.map((card) => card.id);
    expect(shown).toEqual(expect.arrayContaining([waiting, sentBack]));
    expect(shown).not.toContain(cancelled);
    // The team lead's own Open now counts by the same rule.
    const team = await read<MyOrders>("daniel", "/api/orders/mine?stage=open&page=1");
    expect(team.cards.map((card) => card.id)).toEqual(expect.arrayContaining([waiting, sentBack]));
  });
});

describe("a Finance hold and a new proof of payment", () => {
  it("ends by itself only when it waited for the proof; any other hold stays with its reason", async () => {
    expect(proofHold("No proof of payment yet", false)).toBe(true);
    expect(proofHold("Waiting for the deposit slip", false)).toBe(true);
    expect(proofHold("R3 test (office road)", false)).toBe(false);
    expect(proofHold("The slip doesn't match the bank", true)).toBe(false);

    const patient = await customer({ kind: "patient", name: "Round Two Advance", phone: "0917 555 0301", city: "Pasay", paymentTerms: "advance" });
    const held = async (reason: string, proofFirst = false) => {
      const id = await placed(patient, "patient");
      await paper(id, "prescription");
      await paper(id, "valid_id");
      if (proofFirst) await paper(id, "payment_proof");
      await approve(id);
      expect((await detail("fiona", id)).order.status).toBe("finance_check");
      await ok("fiona", `/api/orders/${id}/hold`, { reason });
      return id;
    };
    // Held for the missing proof: the proof sends it back to Finance.
    const forProof = await held("No proof of payment yet");
    await paper(forProof, "payment_proof");
    expect((await detail("fiona", forProof)).order).toMatchObject({ status: "finance_check", flagReason: null });
    // Held for something else: it stays, its reason kept, and the proof is filed.
    const other = await held("R3 test (office road)");
    await paper(other, "payment_proof");
    let now = await detail("fiona", other);
    expect(now.order).toMatchObject({ status: "on_hold", flagReason: "R3 test (office road)" });
    expect(now.papers.some((one) => one.kind === "payment_proof")).toBe(true);
    expect(now.events.some((event) => event.message.startsWith("Proof of payment added. The hold stays"))).toBe(true);
    // The proof was there when Finance held it: a new one doesn't lift Finance's hold.
    const slipThere = await held("The slip doesn't match the bank", true);
    await paper(slipThere, "payment_proof");
    now = await detail("fiona", slipThere);
    expect(now.order.status).toBe("on_hold");
  });
});

describe("the cards' next line", () => {
  it("names whose order was sent back to anyone but its seller, and what Management looks at to the CEO", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Sent Back", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    await ok("sarla", `/api/orders/${id}/send_back`, { reason: "Fix the price." });
    const lead = await read<MyOrders>("daniel", "/api/orders/mine?stage=sent_back&page=1");
    expect(lead.cards.find((card) => card.id === id)?.next).toBe("Sent back to Ryan: Fix the price. They fix it and place it again.");
    const own = await read<MyOrders>("ryan", "/api/orders/mine?stage=sent_back&page=1");
    expect(own.cards.find((card) => card.id === id)?.next).toBe("Sent back to you: Fix the price. Fix it and place it again.");

    // A patient's order with no prescription and no ID, waiting for Management: what it looks at.
    const patient = await customer({ kind: "patient", name: "Round Two Papers", phone: "0917 555 0302", city: "Pasay", paymentTerms: "cod" });
    const waiting = await placed(patient, "patient");
    const all = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=all");
    expect(all.cards.find((card) => card.id === waiting)?.next).toMatch(/^Management looks at no Prescription, Patient's ID/);
    // Management itself still reads what to decide.
    const desk = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=needs");
    expect(desk.cards.find((card) => card.id === waiting)?.next).toMatch(/^Decide: /);

    // Delivered with no patient ID: the card says it, as the page's papers do.
    const delivered = await placed(patient, "patient");
    await paper(delivered, "prescription");
    await approve(delivered);
    await db.execute(sql`update sales_order set status = 'completed', delivered_on = ${todayManila()}::date where id = ${delivered}`);
    const after = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=all");
    expect(after.cards.find((card) => card.id === delivered)?.missingPapers).toEqual(["Patient's ID"]);
  });
});

describe("a press on a page that showed another step", () => {
  it("is refused: the order has moved on", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Moved", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    // The page showed it waiting for Management, as it was: the press goes through.
    await ok("sarla", await ticked(db, `/api/orders/${id}/approve`), { seen: "pending_approval" });
    // Another page still showing it at Management: its hold is refused, saying where it is.
    const late = await post("sarla", `/api/orders/${id}/hold`, { reason: "Pressed on an old page", seen: "pending_approval" });
    expect(late.status).toBe(409);
    const body = (await late.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("moved");
    expect(body.error.message).toContain("has moved on: it is now with Finance. Look again.");
    expect((await detail("sarla", id)).order.status).toBe("ready_for_invoice");
  });
});

describe("the timeline's words", () => {
  it("say one full stop after a take-back's reason, and that the agency pays a letter's order", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Take Back", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    await approve(id);
    await ok("sarla", `/api/orders/${id}/take_back`, { reason: "Approved by mistake, back to the queue." });
    const taken = (await detail("sarla", id)).events.find((event) => event.message.startsWith("Approval taken back"));
    expect(taken?.message).toContain("Reason: Approved by mistake, back to the queue. It waits for Management again");
    expect(taken?.message).not.toContain("..");

    const patient = await customer({ kind: "patient", name: "Round Two Letter", phone: "0917 555 0303", city: "Pasay", paymentTerms: "cod" });
    const letter = await placed(patient, "patient");
    await paper(letter, "prescription");
    await paper(letter, "valid_id");
    await db.execute(sql`update sales_order set order_type = 'gl', source = 'pcso', payment_terms = 'days', payment_days = 60 where id = ${letter}`);
    await approve(letter);
    const messages = (await detail("sarla", letter)).events.map((event) => event.message);
    // A guarantee letter named as one way of paying (Aryan, 29 Nov: "it is just one way").
    expect(messages.some((message) => message.includes("Guarantee letter · PCSO: Finance checks it and lets it go."))).toBe(true);
    expect(messages.some((message) => message.includes("Credit customer"))).toBe(false);
  });
});

describe("Speed and a withdrawal", () => {
  it("leaves the seller's withdrawal out of Management's time", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Withdrawn", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    await ok("ryan", `/api/orders/${id}/withdraw`, { reason: "Customer changed his mind" });
    const report = await read<SpeedReport>("naresh", "/api/speed");
    expect(report.people.some((person) => person.name === "Ryan" && person.step === "management")).toBe(false);
    expect(report.slowest.some((pass) => pass.orderId === id)).toBe(false);
  });
});

describe("the order page's words", () => {
  it("name the seller's work, and the customer's orders keep each medicine's strength", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two History", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    expect((await detail("sarla", id)).order.sellerRole).toBe("medrep");
    const history = await read<OrderHistory>("sarla", `/api/orders/${id}/history`);
    expect(history.orders.find((one) => one.id === id)?.medicines).toBe(`${medicine.name} × 1`);
  });
});

describe("All orders' Delivered and Stuck over 2 days, the cards' Customer & papers, To pack (29 Nov, the review)", () => {
  it("lists every delivered order under Delivered, and the stuck ones on their tab as the stuck link counts them", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Delivered", city: "Pasay", paymentTerms: "cod" });
    // Delivered three days ago: All orders' Delivered still has it (it said "Delivered today").
    const old = await placed(hospital, "hospital");
    await db.execute(
      sql`update sales_order set status = 'completed', delivered_on = (now() at time zone 'Asia/Manila')::date - 3 where id = ${old}`,
    );
    const done = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=done");
    expect(done.cards.some((card) => card.id === old)).toBe(true);
    const [delivered] = await rows<{ n: number }>(db, sql`select count(*)::int as n from sales_order where status = 'completed'`);
    expect(done.counts.done).toBe(delivered?.n);
    // Not moved for ten days: on Stuck over 2 days, which counts what the stuck link's list counts.
    const stuck = await placed(hospital, "hospital");
    await db.execute(sql`update sales_order set status_since = now() - interval '10 days' where id = ${stuck}`);
    const tab = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=stuck");
    expect(tab.tab).toBe("stuck");
    expect(tab.cards.some((card) => card.id === stuck)).toBe(true);
    expect(tab.cards.some((card) => card.id === old)).toBe(false);
    const list = await read<OrderList>("naresh", "/api/orders?stuck=1");
    expect(tab.counts.stuck).toBe(list.total);
  });

  it("gives a card the facts its Customer & papers says, and names the step To pack", async () => {
    const hospital = await customer({ kind: "hospital", name: "Round Two Licensed", city: "Pasay", paymentTerms: "cod" });
    await db.execute(sql`update customer set licence_no = 'LTO-RT-1', licence_expires = '2027-03-03' where id = ${hospital}`);
    const id = await placed(hospital, "hospital");
    const patient = await customer({ kind: "patient", name: "Round Two Card Patient", city: "Pasay", phone: "0917 612 2029" });
    const forPatient = await placed(patient, "patient");
    const board = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=needs");
    // The hospital's licence and its end, its BIR 2303 (not on file), what it owed before.
    expect(board.cards.find((card) => card.id === id)).toMatchObject({
      licenceNo: "LTO-RT-1",
      licenceExpires: "2027-03-03",
      birOnFile: false,
      owedBefore: 0,
    });
    // A patient's: the papers it needs, the patient's ID among them (never a licence).
    const kinds = board.cards.find((card) => card.id === forPatient)?.neededPapers?.map((paper) => paper.kind) ?? [];
    expect(kinds).toContain("valid_id");
    // To pack: one name for the step everywhere (it was "Ready For Dispatch" on cards and pages).
    await db.execute(sql`update sales_order set status = 'ready_for_dispatch' where id = ${id}`);
    expect((await detail("sarla", id)).order.statusLabel).toBe("To pack");
    // The sellers to pick from leave the Admin out, on the board and on the orders' list (29 Nov, the review).
    const [admin] = await rows<{ id: number }>(db, sql`select id::int as id from person where role = 'admin' order by id limit 1`);
    await db.execute(sql`update sales_order set medrep_id = ${admin?.id} where id = ${forPatient}`);
    const sellers = await read<OrderBoard>("naresh", "/api/orders/board?desk=management&tab=all");
    expect(sellers.medreps.some((rep) => rep.id === admin?.id)).toBe(false);
    expect((await read<OrderList>("naresh", "/api/orders")).medreps.some((rep) => rep.id === admin?.id)).toBe(false);
    // On the way: the road's step, one name (round 3: it was "In Transit" here, "On the way" on the cards).
    await db.execute(sql`update sales_order set status = 'shipped' where id = ${id}`);
    expect((await detail("sarla", id)).order.statusLabel).toBe("On the way");
  });
});
