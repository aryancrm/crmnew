// Aryan's answers of 29 Nov morning, the orders' and the money's side (W3):
// - PAP brings orders by a guarantee letter: no plain order for the PAP person.
// - A guarantee letter is one way of paying ("Guarantee letter · PCSO"), its money never late on a
//   fixed day; a plain order of a letter patient starts on cash on delivery.
// - Cash the rider collected at the door isn't the customer's late debt while Finance records it.
// - Finance is told each morning, and on its Home, of the advance payments waiting for its check.
// - Our rider needs the delivery address too; the Ship window's address is saved, with its line.
// - A send-back's reason keeps its check's name first.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { runAutomations } from "../automations/daily";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { duesSql, notDueSql } from "./dues";
import { addDays } from "./rules";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedPapRep } from "../orders/seed-team";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import { attachReceipt } from "../testing/receipt";
import type { CeoHome, FinanceBoard, OrderBoard, OrderDetail, OrderRow, OrderUsual, OwedInvoices, ShipAddress, Statement } from "../types";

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
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 5])], `${kind}.png`, { type: "image/png" }));
  const response = await app.request(`/api/orders/${orderId}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form });
  expect(response.status, await response.clone().text()).toBe(200);
};
/** Ryan places an order (a patient's carries its prescription and ID). */
async function placed(customerId: number, kind: "patient" | "hospital", more: object = {}): Promise<number> {
  const id = (await ok("ryan", "/api/orders", { customerId, items: [{ medicineId, qty: 1, priceKind: kind }], ...more })).id as number;
  if (kind === "patient") {
    await paper(id, "prescription");
    await paper(id, "valid_id");
  }
  return id;
}
const approve = (id: number) => ticked(db, `/api/orders/${id}/approve`).then((path) => ok("sarla", path));
const detail = (id: number) => read<OrderDetail>("fiona", `/api/orders/${id}`);
/** Approved, sent on by Finance, packed and handed to a courier with an address. */
async function onTheRoad(id: number): Promise<void> {
  await approve(id);
  await ok("fiona", `/api/finance/orders/${id}/invoice`);
  await ok("marco", `/api/dispatch/orders/${id}/pack`, {});
  await ok("marco", `/api/dispatch/orders/${id}/ship`, {
    method: "courier",
    courier: "LBC",
    tracking: `W3-${id}`,
    addressChecked: true,
    address: "7 Answer Street, Pasay",
  });
}
/** Delivered by Dispatch with the signed receipt, the cash noted when given. */
async function delivered(id: number, cod?: { amount: number; by: string }): Promise<void> {
  await attachReceipt(app, cookies.marco as string, id);
  await ok("marco", `/api/dispatch/orders/${id}/deliver`, { receivedBy: "W3 Receiver", deliveredOn: todayManila(), ...(cod ? { cod } : {}) });
}
/** Its invoice falls due days ago (as one delivered long since). */
const dueDaysAgo = (id: number, days: number) =>
  db.execute(sql`update invoice set due_on = ${addDays(todayManila(), -days)}::date where order_id = ${id} and status <> 'cancelled'`);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "marco", "naresh", "paula"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  // A medicine of its own on Main's shelf, priced for patients and hospitals.
  const [medicine] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('Answerol', '5 mg') returning id::int as id`);
  medicineId = medicine?.id as number;
  await db.execute(
    sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${medicineId}, 'hospital', 100000), (${medicineId}, 'patient', 100000)`,
  );
  const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
  const [batch] = await rows<{ id: number }>(
    db,
    sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost) values (${medicineId}, 'AN1', ${addDays(todayManila(), 300)}::date, 50000) returning id::int as id`,
  );
  await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${main?.id}, 500)`);
});

describe("PAP brings orders by a guarantee letter", () => {
  it("refuses the PAP person a plain order, and offers her none", async () => {
    const patient = await customer({ kind: "patient", name: "W3 PAP Patient", phone: "0917 555 7101", city: "Pasay", paymentTerms: "cod" });
    const refused = await post("paula", "/api/orders", { customerId: patient, items: [{ medicineId, qty: 1, priceKind: "patient" }] });
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toBe(
      "PAP brings orders by a guarantee letter: start a PAP case.",
    );
    const [none] = await rows<{ n: number }>(db, sql`select count(*)::int as n from sales_order where customer_id = ${patient}`);
    expect(none?.n).toBe(0);
    // Her pages read "place" as no (the order form isn't offered); a MedRep still places.
    expect((await read<{ can: { place: boolean } }>("paula", "/api/orders")).can.place).toBe(false);
    expect((await read<{ can: { place: boolean } }>("ryan", "/api/orders")).can.place).toBe(true);
  });
});

describe("a guarantee letter, one way of paying", () => {
  it("is named as a way, is never late, and a plain order of its patient starts on cash on delivery", async () => {
    const patient = await customer({ kind: "patient", name: "W3 Letter Patient", phone: "0917 555 7102", city: "Pasay", paymentTerms: "days", paymentDays: 60 });
    const letter = await placed(patient, "patient");
    // A letter's order as PAP places it: billed to the agency, its file the letter's 60 days.
    await db.execute(sql`update sales_order set order_type = 'gl', source = 'PCSO', payment_terms = 'days', payment_days = 60 where id = ${letter}`);
    await onTheRoad(letter);
    await delivered(letter);
    await dueDaysAgo(letter, 75);

    const invoice = (await detail(letter)).money.invoice;
    expect(invoice).toMatchObject({ letter: "PCSO", state: { word: "Guarantee letter · PCSO", overdueDays: 0 } });
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    const row = owed.rows.find((one) => one.invoiceId === invoice?.id);
    // Owed in the one figure, its way named, never past due and no day to pay by.
    expect(row).toMatchObject({ terms: "Guarantee letter · PCSO", state: "due", daysLate: 0, dueOn: null });
    expect(owed.totals.owed).toBe(owed.rows.filter((one) => one.state !== "on_delivery").reduce((sum, one) => sum + one.balance, 0));
    const board = await read<FinanceBoard>("fiona", "/api/finance/board");
    expect(board.money).toMatchObject({ owed: owed.totals.owed, overdue: owed.totals.overdue });
    expect(board.collect.find((one) => one.orderId === letter)).toMatchObject({ daysLate: 0, letter: "PCSO" });
    // The CEO's past due leaves it out (75 days after its 60 would have been "late").
    const ceo = await read<CeoHome>("naresh", "/api/ceo/home");
    const [late] = await rows<{ overdue: number }>(
      db,
      sql`select coalesce(sum(i.total - i.paid), 0)::float8 as overdue from invoice i
        where i.status = 'open' and i.due_on < ${todayManila()}::date and i.order_id <> ${letter}`,
    );
    expect(ceo.money.overdue).toBeLessThanOrEqual(late?.overdue as number);
    // The one rule every past due reads (Collections, the heads' pages, Finance's counts).
    const [due] = await rows<{ late: boolean }>(
      db,
      sql`select exists (select 1 from invoice i join sales_order o on o.id = i.order_id where o.id = ${letter}
        and i.due_on < ${todayManila()}::date and not ${notDueSql}) as late`,
    );
    expect(due?.late).toBe(false);
    // Finance's line names the way, not "pays 60 days after delivery".
    expect((await detail(letter)).events.some((event) => event.message.includes("60 days"))).toBe(false);

    // His own plain order: cash on delivery, not his file's letter terms; the form is told so.
    expect((await read<OrderUsual>("ryan", `/api/orders/usual?customerId=${patient}`)).letter).toBe("Guarantee letter · PCSO");
    const plain = await placed(patient, "patient", { type: "patient" });
    expect((await detail(plain)).order.paymentTerms).toBe("cod");
    // Management's check on it: nothing overdue from his letter's money.
    const card = (await read<{ orders: OrderRow[] }>("sarla", "/api/orders/queue")).orders.find((one) => one.id === plain);
    expect(card?.findings?.some((finding) => finding.kind === "owes")).toBe(false);
    // Terms picked on the form still win.
    const termed = await placed(patient, "patient", { type: "patient", paymentTerm: "Advanced Payment" });
    expect((await detail(termed)).order.paymentTerms).toBe("advance");
    // His statement says his way (his page's words), never "60 days".
    const statement = await read<Statement>("fiona", `/api/finance/statement/${patient}`);
    expect(statement.customer.terms).toBe("Guarantee letter · PCSO");
    expect(statement.aging.d30 + statement.aging.d60 + statement.aging.older).toBe(0);
  });
});

describe("cash paid at the door", () => {
  it("isn't the customer's late debt while Finance records it; a short part stays theirs", async () => {
    const hospital = await customer({ kind: "hospital", name: "W3 Door Cash Hospital", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    await onTheRoad(id);
    const balance = (await detail(id)).money.invoice?.balance as number;
    await delivered(id, { amount: balance - 5000, by: "W3 Rider" });
    await dueDaysAgo(id, 3);

    const invoice = (await detail(id)).money.invoice;
    expect(invoice).toMatchObject({ riderCash: balance - 5000, state: { word: "Cash with the rider: Finance records it", overdueDays: 0 } });
    const owed = await read<OwedInvoices>("fiona", "/api/finance/owed/invoices");
    expect(owed.rows.find((one) => one.orderId === id)).toMatchObject({ riderCash: balance - 5000, state: "due", daysLate: 0 });
    // Management's check on the customer's next order: the ₱50 short is theirs, the rider's cash
    // isn't, and nothing is late while the cash waits for Finance.
    const next = await placed(hospital, "hospital");
    const card = (await read<{ orders: OrderRow[] }>("sarla", "/api/orders/queue")).orders.find((one) => one.id === next);
    expect(card?.findings?.some((finding) => finding.kind === "owes")).toBe(false);
    const [own] = await rows<{ owed: number; rider: number }>(
      db,
      sql`select coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0)::int as owed,
          coalesce(sum(dd.balance) filter (where dd.rider_cash), 0)::int as rider
        from ${duesSql(todayManila())} dd where dd.customer_id = ${hospital}`,
    );
    expect(own).toEqual({ owed: 5000, rider: balance - 5000 });
    // The CEO's past due leaves it out.
    const [pastDue] = await rows<{ late: boolean }>(
      db,
      sql`select exists (select 1 from invoice i join sales_order o on o.id = i.order_id where o.id = ${id}
        and not ${notDueSql}) as late`,
    );
    expect(pastDue?.late).toBe(false);

    // Finance records the rider's cash: the short part is the customer's, late from its day.
    await ok("fiona", `/api/invoices/${invoice?.id}/payments`, { amount: balance - 5000, method: "cash", paidOn: todayManila() });
    const after = (await detail(id)).money.invoice;
    expect(after).toMatchObject({ riderCash: 0, balance: 5000, state: { overdueDays: 3 } });
  });
});

describe("advance payments waiting for Finance's check", () => {
  it("are on Finance's Home, each opening its order, and told each morning once", async () => {
    const patient = await customer({ kind: "patient", name: "W3 Advance Patient", phone: "0917 555 7103", city: "Pasay", paymentTerms: "advance" });
    const id = await placed(patient, "patient");
    await paper(id, "payment_proof");
    await approve(id);
    const board = await read<OrderBoard>("fiona", "/api/orders/board?desk=finance");
    expect(board.advance?.count).toBeGreaterThanOrEqual(1);
    const mine = board.advance?.orders.find((one) => one.id === id);
    expect(mine).toMatchObject({ customer: "W3 Advance Patient", amount: (await detail(id)).money.invoice?.balance });
    expect(board.advance?.amount).toBe(board.advance?.orders.reduce((sum, one) => sum + one.amount, 0));
    // Only Finance's board carries it.
    expect((await read<OrderBoard>("sarla", "/api/orders/board")).advance ?? null).toBeNull();

    const morning = new Date(`${todayManila()}T01:30:00Z`); // 9:30 in Manila
    expect((await runAutomations(db, morning)).advance).toBe(1);
    const told = await rows<{ title: string; link: string }>(
      db,
      sql`select n.title, n.link from notification n join person p on p.id = n.person_id where p.email = 'fiona@2mg.test' and n.key like 'auto:advance-check:%'`,
    );
    expect(told.length).toBe(1);
    expect(told[0]?.title).toMatch(/^\d+ advance payments? waits? for your money check: ₱/);
    expect(told[0]?.link).toBe(`/orders/${board.advance?.orders[0]?.id}`);
    await runAutomations(db, morning);
    const again = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification n join person p on p.id = n.person_id where p.email = 'fiona@2mg.test' and n.key like 'auto:advance-check:%'`);
    expect(again[0]?.n).toBe(1);
  });
});

describe("the delivery address on the Ship window", () => {
  it("is needed by our rider too, starts from the last address, and is saved with its line", async () => {
    const hospital = await customer({ kind: "hospital", name: "W3 Address Hospital", city: "Pasay", paymentTerms: "cod" });
    const first = await placed(hospital, "hospital");
    await onTheRoad(first);
    const id = await placed(hospital, "hospital");
    await db.execute(sql`update sales_order set delivery_address = null where id = ${id}`);
    await approve(id);
    await ok("fiona", `/api/finance/orders/${id}/invoice`);
    await ok("marco", `/api/dispatch/orders/${id}/pack`, {});
    // The window starts from the customer's last order's address.
    expect(await read<ShipAddress>("marco", `/api/dispatch/orders/${id}/address`)).toEqual({
      onOrder: null,
      address: "7 Answer Street, Pasay",
      from: "last_order",
    });
    const rider = { method: "rider", rider: "W3 Rider", addressChecked: true };
    const refused = await post("marco", `/api/dispatch/orders/${id}/ship`, rider);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: { code: string; field: string } }).error).toMatchObject({ code: "no_address", field: "address" });
    // Typed (changed) in the window: it goes, saved on the order, its timeline saying who and what.
    await ok("marco", `/api/dispatch/orders/${id}/ship`, { ...rider, address: "9 New Road, Pasay" });
    const shipped = await detail(id);
    expect(shipped.order).toMatchObject({ status: "shipped", deliveryAddress: "9 New Road, Pasay" });
    expect(shipped.events.some((event) => event.message.includes('Delivery address put on by') && event.message.includes('now "9 New Road, Pasay"'))).toBe(true);
    // A changed address on an order that had one says both.
    const third = await placed(hospital, "hospital");
    await approve(third);
    await ok("fiona", `/api/finance/orders/${third}/invoice`);
    await ok("marco", `/api/dispatch/orders/${third}/pack`, {});
    const before = (await detail(third)).order.deliveryAddress;
    await ok("marco", `/api/dispatch/orders/${third}/ship`, { ...rider, address: "11 Other Lane, Pasay" });
    if (before)
      expect((await detail(third)).events.some((event) => event.message.includes(`was "${before}", now "11 Other Lane, Pasay"`))).toBe(true);
  });
});

describe("a send-back's reason", () => {
  it("keeps its check's name first, never glued after the words", async () => {
    const hospital = await customer({ kind: "hospital", name: "W3 Send Back Hospital", city: "Pasay", paymentTerms: "cod" });
    const id = await placed(hospital, "hospital");
    await ok("sarla", `/api/orders/${id}/send_back`, { reason: "Please send it again unchanged.RX & documents:" });
    const order = (await detail(id)).order;
    expect(order.sentBackReason).toBe("RX & documents: Please send it again unchanged.");
  });
});
