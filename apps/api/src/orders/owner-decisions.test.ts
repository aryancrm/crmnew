// Aryan's decisions of 29 Nov on orders and refills (builder D2): Management's "Customer & licence"
// checks the new customer (1); a patient's order is the patient's price or another with its reason,
// in the API too (11); only PAP writes a guarantee letter's number and amount (12); a MedRep
// withdraws his own waiting order before Management acts (13); "Next refill" on the order form
// becomes the customer's refill set by hand (17), on the list of whoever sold the last order (9).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import type { Catalogue, MyKpis, MyOrders, NextRefills, OrderDetail, OrderRow, Refill, Reorders } from "../types";
import { seedPapRep } from "./seed-team";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine: { id: number; patient: number; hospital: number; distributor: number };
const ids: Record<string, number> = {};

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const place = async (who: string, body: object) => {
  const response = await post(who, "/api/orders", body);
  return { status: response.status, body: (await response.json()) as { id: number; error?: { field?: string; message?: string } } };
};
const order = (who: string, id: number) => read<OrderDetail>(who, `/api/orders/${id}`);
const addCustomer = async (who: string, body: object) => {
  const response = await post(who, "/api/customers", body);
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "sarla", "fiona", "jane", "paula", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  for (const row of await rows<{ id: number; email: string }>(db, sql`select id::int as id, email from person`))
    ids[row.email.split("@")[0] as string] = row.id;
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find(
    (one) =>
      one.prices.patient !== undefined &&
      one.prices.hospital !== undefined &&
      one.prices.distributor !== undefined &&
      one.prices.distributor !== one.prices.patient &&
      one.total >= 100,
  );
  if (!row) throw new Error("the fixture has no medicine with patient, hospital and distributor prices");
  medicine = {
    id: row.id,
    patient: row.prices.patient as number,
    hospital: row.prices.hospital as number,
    distributor: row.prices.distributor as number,
  };
});

describe("decision 1: Customer & licence checks the new customer", () => {
  it("Management's approval marks a MedRep's new customer checked, as Mark checked does", async () => {
    const hospital = await addCustomer("ryan", { kind: "doctor", name: "Dr. Decision One", city: "Pasay", licenceNo: "7700101" });
    const [before] = await rows<{ review: string }>(db, sql`select review from customer where id = ${hospital}`);
    expect(before?.review).toBe("to_review");
    const first = await place("ryan", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 2, priceKind: "hospital" }] });
    const second = await place("ryan", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 3, priceKind: "hospital" }] });
    expect(first.status).toBe(200);
    expect((await order("sarla", second.body.id)).findings.map((one) => one.kind)).toContain("customer");
    // Ryan can't approve a check; Management can.
    expect((await post("ryan", `/api/orders/${first.body.id}/checks/customer`)).status).toBe(403);
    const approved = await post("sarla", `/api/orders/${first.body.id}/checks/customer`);
    expect(approved.status, await approved.clone().text()).toBe(200);
    const [after] = await rows<{ review: string; by: number | null }>(
      db,
      sql`select review, reviewed_by::int as by from customer where id = ${hospital}`,
    );
    expect(after).toMatchObject({ review: "ok", by: ids.sarla });
    const detail = await order("sarla", first.body.id);
    expect(detail.events.some((event) => event.message.includes("The customer is marked checked."))).toBe(true);
    // Their other waiting order no longer asks for it.
    expect((await order("sarla", second.body.id)).findings.map((one) => one.kind)).not.toContain("customer");
  });

  it("is one check with the papers, Customer & papers: one press approves both, decision 1 included (29 Nov)", async () => {
    const patient = await addCustomer("ryan", { kind: "patient", name: "Customer Papers Patient", city: "Pasay", phone: "0917 611 0029" });
    const made = await place("ryan", {
      customerId: patient,
      type: "patient",
      source: "Emergency purchase",
      items: [{ medicineId: medicine.id, qty: 2, priceKind: "patient" }],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const id = made.body.id;
    expect((await order("sarla", id)).findings.map((one) => one.kind)).toContain("customer");
    // The page's one Approve on "Customer & papers" is the papers' key: both are approved.
    const approved = await post("sarla", `/api/orders/${id}/checks/papers`);
    expect(approved.status, await approved.clone().text()).toBe(200);
    const detail = await order("sarla", id);
    expect(detail.checksApproved.map((one) => one.key).sort()).toEqual(["customer", "papers"]);
    expect(detail.order.papersCheckedBy).toBe("Sarla");
    // The new customer is checked (decision 1), and the order no longer asks for it.
    const [after] = await rows<{ review: string }>(db, sql`select review from customer where id = ${patient}`);
    expect(after?.review).toBe("ok");
    expect(detail.findings.map((one) => one.kind)).not.toContain("customer");
    // One line on the timeline, in the page's words: never "licence" for a patient.
    const lines = detail.events.filter((event) => event.kind === "check").map((event) => event.message);
    expect(lines).toEqual(["Customer & papers: approved by Sarla. The customer is marked checked."]);
    expect(lines.join(" ")).not.toMatch(/licence/i);
    // Sent back from it, the check's name goes first, as for the older names.
    const back = await post("sarla", `/api/orders/${id}/send_back`, { reason: "Attach a clearer ID, please.Customer & papers:" });
    expect(back.status, await back.clone().text()).toBe(200);
    expect((await order("sarla", id)).order.sentBackReason).toBe("Customer & papers: Attach a clearer ID, please.");
  });
});

describe("decision 11: a patient's order is the patient's price, or Other price with its reason", () => {
  it("refuses another buyer's list price for a patient with no reason, in the API", async () => {
    const patient = await addCustomer("ryan", { kind: "patient", name: "Decision Eleven Patient", city: "Pasay", phone: "0917 611 0011" });
    const base = { customerId: patient, type: "patient", source: "Emergency purchase" };
    // The distributor's price for a patient, no reason: refused, on the line's reason.
    const bare = await place("ryan", { ...base, items: [{ medicineId: medicine.id, qty: 2, priceKind: "distributor" }] });
    expect(bare.status).toBe(400);
    expect(bare.body.error?.field).toBe("items.0.reason");
    // A lower patient price with no reason: refused as before.
    const lower = await place("ryan", {
      ...base,
      items: [{ medicineId: medicine.id, qty: 2, priceKind: "patient", unitPrice: medicine.patient - 1 }],
    });
    expect(lower.status).toBe(400);
    // The patient's price: no reason needed.
    expect((await place("ryan", { ...base, items: [{ medicineId: medicine.id, qty: 2, priceKind: "patient" }] })).status).toBe(200);
    // Other price with its reason: kept against the patient's price, and Management sees it.
    const other = await place("ryan", {
      ...base,
      items: [{ medicineId: medicine.id, qty: 2, priceKind: "distributor", reason: "The doctor's promise to the patient" }],
    });
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    const detail = await order("sarla", other.body.id);
    expect(detail.items[0]).toMatchObject({
      priceKind: "patient",
      listPrice: medicine.patient,
      unitPrice: medicine.distributor,
      reason: "The doctor's promise to the patient",
    });
    expect(detail.findings.some((one) => one.kind === "price")).toBe(true);
  });

  it("holds for an order for one patient through a hospital, not for a hospital's own order", async () => {
    const hospital = await addCustomer("sarla", { kind: "hospital", name: "Decision Eleven Hospital", city: "Pasay" });
    const forPatient = await place("ryan", {
      customerId: hospital,
      type: "patient",
      patientName: "Lito Cruz",
      items: [{ medicineId: medicine.id, qty: 1, priceKind: "hospital" }],
    });
    expect(forPatient.status).toBe(400);
    expect(forPatient.body.error?.field).toBe("items.0.reason");
    // A hospital buying for itself still takes its own (or another business's) list as before.
    expect(
      (await place("ryan", { customerId: hospital, type: "no_po", items: [{ medicineId: medicine.id, qty: 1, priceKind: "hospital" }] }))
        .status,
    ).toBe(200);
  });
});

describe("decision 12: only PAP writes a guarantee letter's number and amount", () => {
  it("the seller sees the letter and can't change it; Finance, Management and the Admin neither (PLAN 35); PAP does", async () => {
    const hospital = await addCustomer("sarla", { kind: "hospital", name: "Decision Twelve Hospital", city: "Pasay" });
    const letter = {
      customerId: hospital,
      // A guarantee letter's order is a patient's: the patient's price (decision 11).
      items: [{ medicineId: medicine.id, qty: 1, priceKind: "patient" }],
      type: "gl",
      patientName: "Lito Ramos",
      source: "DSWD",
      medrepId: ids.ryan,
    };
    // The Admin places none as itself (PLAN 35); PAP raises it from its case: here a plain order of
    // Ryan's made into the letter order Paula raised.
    expect((await place("admin", letter)).status).toBe(403);
    const made = await place("ryan", { customerId: hospital, type: "no_po", items: [{ medicineId: medicine.id, qty: 1, priceKind: "hospital" }] });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const id = made.body.id;
    await db.execute(
      sql`update sales_order set order_type = 'gl', patient_name = 'Lito Ramos', source = 'DSWD', raised_by = ${ids.paula} where id = ${id}`,
    );
    expect((await order("ryan", id)).can.glLetter).toBe(false);
    for (const who of ["ryan", "fiona", "sarla", "admin"])
      expect((await post(who, `/api/orders/${id}/gl`, { number: "DSWD-X", amount: 100 })).status, who).toBe(403);
    expect((await order("admin", id)).can.glLetter).toBe(false);
    expect((await order("paula", id)).can.glLetter).toBe(true);
    const wrote = await post("paula", `/api/orders/${id}/gl`, { number: "DSWD-2026-0099", amount: 2_000_00 });
    expect(wrote.status, await wrote.clone().text()).toBe(200);
    expect((await order("ryan", id)).order).toMatchObject({ glNumber: "DSWD-2026-0099", glAmount: 2_000_00, glSetBy: "Paula" });
    // PAP's own: Paula writes the letter on hers. She places it from its PAP case, never as a plain
    // order (29 Nov, Aryan's answers: "PAP brings orders by a guarantee letter"); here it is raised as
    // her case's order is.
    const patient = await addCustomer("ryan", { kind: "patient", name: "Decision Twelve Patient", city: "Manila", phone: "0917 612 0012" });
    const plain = await place("paula", {
      customerId: patient,
      items: [{ medicineId: medicine.id, qty: 1, priceKind: "patient" }],
      type: "gl",
      source: "PCSO",
    });
    expect(plain.status).toBe(403);
    expect(plain.body.error?.message).toBe("PAP brings orders by a guarantee letter: start a PAP case.");
    const hers = await place("ryan", {
      customerId: patient,
      items: [{ medicineId: medicine.id, qty: 1, priceKind: "patient" }],
    });
    expect(hers.status, JSON.stringify(hers.body)).toBe(200);
    await db.execute(sql`update sales_order set order_type = 'gl', source = 'PCSO', raised_by = ${ids.paula} where id = ${hers.body.id}`);
    expect((await order("paula", hers.body.id)).can.glLetter).toBe(true);
    expect((await post("paula", `/api/orders/${hers.body.id}/gl`, { number: "PCSO-2026-7", amount: 500_00 })).status).toBe(200);
  });
});

describe("decision 13: a MedRep withdraws his own order while it waits for Management", () => {
  it("with a reason, before Management acts: cancelled, kept, every count follows", async () => {
    const hospital = await addCustomer("sarla", { kind: "hospital", name: "Decision Thirteen Hospital", city: "Pasay" });
    const made = await place("ryan", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 4, priceKind: "hospital" }] });
    expect(made.status).toBe(200);
    const id = made.body.id;
    expect((await order("ryan", id)).can.withdraw).toBe(true);
    // His lead may, as Ryan would; Management cancels instead.
    expect((await order("daniel", id)).can.withdraw).toBe(true);
    expect((await order("sarla", id)).can.withdraw).toBe(false);
    const kpisBefore = await read<MyKpis>("ryan", "/api/orders/kpis?period=today");
    const mineBefore = await read<MyOrders>("ryan", "/api/orders/mine?stage=all");
    expect((await read<{ orders: OrderRow[] }>("sarla", "/api/orders/queue")).orders.some((one) => one.id === id)).toBe(true);
    // A reason is needed.
    expect((await post("ryan", `/api/orders/${id}/withdraw`, {})).status).toBe(400);
    const done = await post("ryan", `/api/orders/${id}/withdraw`, { reason: "The hospital ordered from another supplier" });
    expect(done.status, await done.clone().text()).toBe(200);
    const detail = await order("ryan", id);
    expect(detail.order.status).toBe("cancelled");
    expect(detail.order.flagReason).toBe("The hospital ordered from another supplier");
    expect(detail.events.some((event) => event.message.startsWith("Withdrawn by Ryan before Management acted on it"))).toBe(true);
    // Out of Management's queue; on Ryan's figures as a cancel.
    expect((await read<{ orders: OrderRow[] }>("sarla", "/api/orders/queue")).orders.some((one) => one.id === id)).toBe(false);
    const kpisAfter = await read<MyKpis>("ryan", "/api/orders/kpis?period=today");
    expect(kpisAfter.submitted).toBe(kpisBefore.submitted - 1);
    expect(kpisAfter.cancelled).toBe(kpisBefore.cancelled + 1);
    const mineAfter = await read<MyOrders>("ryan", "/api/orders/mine?stage=all");
    expect(mineAfter.counts.management).toBe(mineBefore.counts.management - 1);
    expect(mineAfter.counts.cancelled).toBe(mineBefore.counts.cancelled + 1);
    // Nothing deleted: Management can bring it back.
    expect((await order("sarla", id)).can.restore).toBe(true);
  });

  it("not once Management has acted on it", async () => {
    const hospital = await addCustomer("sarla", { kind: "hospital", name: "Decision Thirteen Second", city: "Pasay" });
    const made = await place("ryan", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 4, priceKind: "hospital" }] });
    const id = made.body.id;
    expect((await post("sarla", `/api/orders/${id}/checks/papers`)).status).toBe(200);
    expect((await order("ryan", id)).can.withdraw).toBe(false);
    const refused = await post("ryan", `/api/orders/${id}/withdraw`, { reason: "Changed my mind" });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("Ask Management to cancel it");
    // Nor once approved.
    const other = await place("ryan", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 4, priceKind: "hospital" }] });
    expect((await post("sarla", await ticked(db, `/api/orders/${other.body.id}/approve`), {})).status).toBe(200);
    expect((await post("ryan", `/api/orders/${other.body.id}/withdraw`, { reason: "Too late" })).status).toBe(409);
  });
});

describe("decisions 17 and 9: Next refill on the order, on the list of whoever sold the last order", () => {
  it("a day typed on the order is the customer's refill set by hand; Next refills lists it, the soonest first", async () => {
    const patient = await addCustomer("ryan", { kind: "patient", name: "Decision Seventeen Patient", city: "Pasay", phone: "0917 617 0017" });
    const day = addDays(todayManila(), 20);
    // A day passed is refused, on its field.
    const past = await place("ryan", {
      customerId: patient,
      type: "patient",
      items: [{ medicineId: medicine.id, qty: 30, priceKind: "patient" }],
      nextRefill: { on: addDays(todayManila(), -1) },
    });
    expect(past.status).toBe(400);
    expect(past.body.error?.field).toBe("nextRefill.on");
    const made = await place("ryan", {
      customerId: patient,
      type: "patient",
      items: [{ medicineId: medicine.id, qty: 30, priceKind: "patient" }],
      nextRefill: { on: day, note: "30 tablets, 1 a day" },
    });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const refill = await read<{ refill: Refill }>("ryan", `/api/customers/${patient}/page`).then((page) => page.refill);
    expect(refill).toMatchObject({ setOn: day, nextOn: day, note: "30 tablets, 1 a day", setBy: "Ryan" });
    expect((await order("ryan", made.body.id)).events.some((event) => event.message.startsWith("Next refill:"))).toBe(true);
    // On Ryan's Next refills (his sale: decision 9), though a patient isn't a Hospital CHC's usual kind.
    const next = await read<NextRefills>("ryan", "/api/my/next-refills");
    expect(next.rows.find((row) => row.customerId === patient)).toMatchObject({ setOn: day, setBy: "Ryan", refillNote: "30 tablets, 1 a day" });
    expect(next.rows.map((row) => row.setOn)).toEqual([...next.rows.map((row) => row.setOn)].sort());
    expect((await read<Reorders>("ryan", "/api/my/reorders?state=due")).handSet).toBe(next.rows.length);
    // Not on the Online desk's.
    expect((await read<NextRefills>("jane", "/api/my/next-refills")).rows.some((row) => row.customerId === patient)).toBe(false);
    // An order with no Next refill leaves it as it is.
    expect(
      (await place("ryan", { customerId: patient, type: "patient", items: [{ medicineId: medicine.id, qty: 1, priceKind: "patient" }] }))
        .status,
    ).toBe(200);
    const [kept] = await rows<{ on: string }>(db, sql`select to_char(next_refill_on, 'YYYY-MM-DD') as on from customer where id = ${patient}`);
    expect(kept?.on).toBe(day);
  });

  it("one customer, one list: the Online desk's sale on the desk's refills, the MedRep's on his", async () => {
    const ago = (days: number) => sql`(${addDays(todayManila(), -days)}::date + time '10:00') at time zone 'Asia/Manila'`;
    // The Online desk's sale counts for its own seat (on the company's tree each desk seat has its
    // HQ, ON SITE); the demo desk seat has none, so it is named here. Ryan's takes his by itself.
    const [desk] = await rows<{ seat: number }>(
      db,
      sql`select h.seat_id::int as seat from seat_holder h where h.person_id = ${ids.jane} and h.kind = 'holder' limit 1`,
    );
    const sale = (customerId: number, seller: number, days: number) =>
      db.execute(
        sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, submitted_at)
          values (${customerId}, ${seller}, ${seller}, ${seller === ids.jane ? (desk?.seat ?? null) : null}, 'pending_approval', 'advance', 50000, ${ago(days)})`,
      );
    // Two patients of Ryan's area, each bought twice, 35 days apart: due today.
    const ryansLast = await addCustomer("ryan", { kind: "patient", name: "Nine Ryan Last", city: "Pasay", phone: "0917 609 0091" });
    const desksLast = await addCustomer("ryan", { kind: "patient", name: "Nine Desk Last", city: "Pasay", phone: "0917 609 0092" });
    await sale(ryansLast, ids.jane as number, 70);
    await sale(ryansLast, ids.ryan as number, 35);
    await sale(desksLast, ids.ryan as number, 70);
    await sale(desksLast, ids.jane as number, 35);
    const on = async (who: string, id: number) => {
      for (const state of ["soon", "due", "late", "at_risk", "lost"]) {
        const list = await read<Reorders>(who, `/api/my/reorders?state=${state}`);
        if (list.rows.some((row) => row.customerId === id)) return state;
      }
      return null;
    };
    expect(await on("ryan", ryansLast)).toBe("due");
    expect(await on("jane", ryansLast)).toBeNull();
    expect(await on("jane", desksLast)).toBe("due");
    expect(await on("ryan", desksLast)).toBeNull();
    // His lead sees his people's patients when he asks for patients.
    const lead = await read<Reorders>("daniel", "/api/my/reorders?state=due&kind=patient");
    expect(lead.rows.some((row) => row.customerId === ryansLast)).toBe(true);
    expect(lead.rows.some((row) => row.customerId === desksLast)).toBe(false);
  });
});
