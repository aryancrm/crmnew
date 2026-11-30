// The office road's full check (29 Nov night): what the walkers found on the orders' side, fixed.
// - An Online desk agent's My orders are her own (the ones she sold, as her Home counts them); the
//   desk's other cases' orders are on the desk's own list, never counted as hers.
// - A card says what the order's page says about its papers ("No Prescription", "No Patient's ID"),
//   from the very paper list the page reads, at Management and at Finance.
// - A customer not checked yet reads "Customer not checked"; only one who never bought is called new.
// - The order page's waits count office hours (Speed's rule): a Sunday doesn't make an order wait.
// - A card knows whether the order is paid: delivered and paid is complete, delivered alone isn't.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { creditedTo } from "../org/service";
import { seedDemo } from "../seed";
import type { Catalogue, Me, MyOrders, OrderBoard, OrderDetail, OrderList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
let medicine: { id: number; patient: number; doctor: number };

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
const added = async (body: Record<string, string>) => {
  const response = await post("sarla", "/api/customers", body);
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};
const placed = async (customerId: number, priceKind: "patient" | "doctor") => {
  const response = await post("ryan", "/api/orders", {
    customerId,
    items: [{ medicineId: medicine.id, qty: 1, priceKind }],
  });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};
const paper = async (orderId: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, {
    method: "POST",
    headers: { cookie: cookies.ryan as string },
    body: form,
  });
  expect(response.status, await response.clone().text()).toBe(200);
};
/** What an order's page says is missing among its papers (the slip and the receipt are the money's
 *  and Dispatch's), as its Documents check reads it. */
const pageMissing = (detail: OrderDetail) =>
  detail.paperList
    .filter((row) => row.needed && !row.onFile && row.kind !== "payment_proof" && row.kind !== "dr")
    .map((row) => row.label);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "jane", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find(
    (item) => item.prices.patient !== undefined && item.prices.doctor !== undefined && item.total >= 100 && !item.promo,
  );
  medicine = { id: row?.id as number, patient: row?.prices.patient as number, doctor: row?.prices.doctor as number };
});

describe("the Online desk's My orders", () => {
  it("are the agent's own, counted as her Home counts them; the desk's others are on the desk's list", async () => {
    // A second agent on the desk, as Rachelle beside Mary Jane.
    const [joan] = await rows<{ id: number }>(
      db,
      sql`insert into person (name, email, role, title, channel_id, reports_to, password_hash)
        select 'Joan', 'joan@2mg.test', role, title, channel_id, reports_to, password_hash from person where email = 'jane@2mg.test'
        returning id::int as id`,
    );
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, added_by) values ('Road Desk Patient', 'patient', ${ids.jane}) returning id::int as id`,
    );
    // One case each, and its order: Jane's own, and Joan's (which Jane may open as the desk's).
    const caseOrder = async (agent: number) => {
      const [order] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total)
          values (${patient?.id}, ${agent}, ${agent}, 'pending_approval', 'cod', 50000) returning id::int as id`,
      );
      const [lead] = await rows<{ id: number }>(
        db,
        sql`insert into lead (source, name, created_by, assigned_to, order_id, case_type)
          values ('messenger', 'Road Desk Patient', ${agent}, ${agent}, ${order?.id}, 'enquiry') returning id::int as id`,
      );
      await db.execute(sql`update sales_order set lead_id = ${lead?.id} where id = ${order?.id}`);
      return order?.id as number;
    };
    const janes = await caseOrder(ids.jane as number);
    const joans = await caseOrder(joan?.id as number);
    // An order sold from Jane's own seat before her (its seller another): credited to her seat today.
    const [seat] = await rows<{ id: number }>(
      db,
      sql`select seat_id::int as id from seat_holder where person_id = ${ids.jane} and kind = 'holder' and ends_on is null limit 1`,
    );
    const [onHerSeat] = seat
      ? await rows<{ id: number }>(
          db,
          sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total)
            values (${patient?.id}, ${joan?.id}, ${joan?.id}, ${seat.id}, 'pending_approval', 'cod', 40000) returning id::int as id`,
        )
      : [];

    const mine = await read<MyOrders>("jane", "/api/orders/mine?stage=all&page=1");
    const shown = mine.cards.map((card) => card.id);
    expect(shown).toContain(janes);
    expect(shown).not.toContain(joans);
    if (onHerSeat) expect(shown).toContain(onHerSeat.id);
    // Her count is the orders credited to her seat, as her Home's order boxes count them.
    const [own] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from sales_order o where ${creditedTo(todayManila())} = ${ids.jane}`,
    );
    expect(mine.counts.all).toBe(own?.n);
    expect((await read<MyOrders>("jane", "/api/orders/mine?stage=all&page=1&own=1")).counts.all).toBe(own?.n);
    // Each one of hers she opens.
    if (onHerSeat) expect((await read<OrderDetail>("jane", `/api/orders/${onHerSeat.id}`)).order.customer).toBe("Road Desk Patient");
    // The desk's own list keeps every case's order she may open, Joan's with its seller's name.
    const desk = await read<OrderList>("jane", "/api/orders");
    expect(desk.rows.map((row) => row.id)).toEqual(expect.arrayContaining([janes, joans]));
    expect(desk.rows.find((row) => row.id === joans)?.medrep).toBe("Joan");
    // She still opens Joan's order (the desk works every case's order).
    expect((await read<OrderDetail>("jane", `/api/orders/${joans}`)).order.customer).toBe("Road Desk Patient");
  });
});

describe("the cards and the order's page", () => {
  it("say the same papers: an RX Business doctor's order without its prescription, a patient's without the ID", async () => {
    const doctor = await added({ kind: "doctor", name: "Dr. Road Papers", city: "Pasay", paymentTerms: "cod", licenceNo: "0567991" });
    const doctorOrder = await placed(doctor, "doctor");
    // An RX Business order carries the prescription (the hub's rule, paperList).
    await db.execute(sql`update sales_order set division = 'RX Business' where id = ${doctorOrder}`);
    const doctorPage = await read<OrderDetail>("sarla", `/api/orders/${doctorOrder}`);
    expect(pageMissing(doctorPage)).toEqual(["Prescription"]);
    let board = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=needs");
    expect(board.cards.find((card) => card.id === doctorOrder)?.missingPapers).toEqual(pageMissing(doctorPage));

    // A patient's order with the prescription and no ID: the page says "Patient's ID" is missing,
    // and so do Management's card and, once approved, Finance's.
    const patient = await added({ kind: "patient", name: "Road Papers Patient", phone: "0917 555 0177", city: "Pasay", paymentTerms: "cod" });
    const patientOrder = await placed(patient, "patient");
    await paper(patientOrder, "prescription");
    const patientPage = await read<OrderDetail>("sarla", `/api/orders/${patientOrder}`);
    expect(pageMissing(patientPage)).toEqual(["Patient's ID"]);
    board = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=needs");
    expect(board.cards.find((card) => card.id === patientOrder)?.missingPapers).toEqual(["Patient's ID"]);
    expect((await post("sarla", await ticked(db, `/api/orders/${patientOrder}/approve`))).status).toBe(200);
    const finance = await read<OrderBoard>("fiona", "/api/orders/board?desk=finance&tab=needs");
    const card = finance.cards.find((one) => one.id === patientOrder);
    expect(card?.missingPapers).toEqual(pageMissing(await read<OrderDetail>("fiona", `/api/orders/${patientOrder}`)));
    expect(card?.missingPapers).toEqual(["Patient's ID"]);
    // Nothing of the card's inner workings leaks out.
    expect(card && "customerPapers" in card).toBe(false);
  });

  it("know whether a delivered order is paid: delivered and paid is complete, delivered alone isn't", async () => {
    const patient = await added({ kind: "patient", name: "Road Paid Patient", phone: "0917 555 0178", city: "Pasay", paymentTerms: "cod" });
    const deliver = async (paid: boolean) => {
      const id = await placed(patient, "patient");
      await paper(id, "prescription");
      await paper(id, "valid_id");
      expect((await post("sarla", await ticked(db, `/api/orders/${id}/approve`))).status).toBe(200);
      await db.execute(sql`update sales_order set status = 'completed', delivered_on = ${todayManila()}::date where id = ${id}`);
      if (paid) await db.execute(sql`update invoice set paid = total, status = 'paid' where order_id = ${id} and status <> 'cancelled'`);
      return id;
    };
    const paidOne = await deliver(true);
    const owing = await deliver(false);
    const mine = await read<MyOrders>("ryan", "/api/orders/mine?stage=all&page=1");
    expect(mine.cards.find((card) => card.id === paidOne)?.paid).toBe(true);
    expect(mine.cards.find((card) => card.id === owing)?.paid).toBe(false);
    // As the order's page says it: Completed once paid, Delivered while the money is to come.
    expect((await read<OrderDetail>("ryan", `/api/orders/${paidOne}`)).order.statusLabel).toBe("Completed");
    expect((await read<OrderDetail>("ryan", `/api/orders/${owing}`)).order.statusLabel).toBe("Delivered");
  });
});

describe("a customer not checked yet", () => {
  it("reads Not checked yet; only one who never bought before is also called new", async () => {
    const patient = await added({ kind: "patient", name: "Road Returning Patient", phone: "0917 555 0179", city: "Pasay", paymentTerms: "cod" });
    await db.execute(sql`update customer set review = 'to_review' where id = ${patient}`);
    const first = await placed(patient, "patient");
    const finding = async (id: number) =>
      (await read<OrderDetail>("sarla", `/api/orders/${id}`)).findings.find((one) => one.kind === "customer");
    expect(await finding(first)).toMatchObject({ short: "Customer not checked", text: expect.stringContaining("New customer") });
    // Their second order: they bought before, so not new, only not checked yet (2MG-500070).
    const second = await placed(patient, "patient");
    expect(await finding(second)).toMatchObject({
      short: "Customer not checked",
      text: "Not checked yet: Management hasn't checked this customer's details",
    });
    const board = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=needs");
    expect(board.cards.find((card) => card.id === second)?.findings.find((one) => one.kind === "customer")?.short).toBe(
      "Customer not checked",
    );
  });
});

describe("the order page's waits", () => {
  it("count office hours at the desks, as Speed does, and the road on the clock", async () => {
    const patient = await added({ kind: "patient", name: "Road Sunday Patient", phone: "0917 555 0180", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(patient, "patient");
    // Its whole wait at Management fell on a Sunday (22 Nov 2026), 8 AM to 6 PM Manila: no office
    // hours, so it didn't wait (it read "waiting 5h" on a Sunday); ten hours on the road are ten hours.
    await db.execute(
      sql`update order_step set entered_at = '2026-11-22T00:00:00Z', left_at = '2026-11-22T10:00:00Z'
        where order_id = ${id} and status = 'pending_approval'`,
    );
    await db.execute(
      sql`insert into order_step (order_id, status, entered_at, left_at) values (${id}, 'shipped', '2026-11-22T00:00:00Z', '2026-11-22T10:00:00Z')`,
    );
    const steps = (await read<OrderDetail>("sarla", `/api/orders/${id}`)).steps;
    expect(steps.find((step) => step.status === "pending_approval")?.minutes).toBe(0);
    expect(steps.find((step) => step.status === "shipped")?.minutes).toBe(600);
  });
});
