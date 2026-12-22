// Finance's queue after its rebuild (29 Nov, Aryan: "Yes, build it"): its Prepaid orders page is a
// chip on Orders to check, "Paid in advance · N". The count is how many of the list shown are paid in
// advance, and pressing it (terms=advance) lists exactly those, in whichever tab; the list's money
// is the queue's one summary line. Every figure equals the list it opens.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays } from "../finance/rules";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import type { OrderBoard } from "../types";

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
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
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
/** Ryan places an order of `qty` pieces (a patient's carries its prescription and ID). */
async function placed(customerId: number, kind: "patient" | "hospital", qty = 1): Promise<number> {
  const id = (await ok("ryan", "/api/orders", { customerId, items: [{ medicineId, qty, priceKind: kind }] })).id as number;
  if (kind === "patient") {
    await paper(id, "prescription");
    await paper(id, "valid_id");
  }
  return id;
}
const approve = (id: number) => ticked(db, `/api/orders/${id}/approve`).then((path) => ok("sarla", path));
const board = (query = "") => read<OrderBoard>("fiona", `/api/orders/board?desk=finance${query}`);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const [medicine] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('Queuerol', '5 mg') returning id::int as id`);
  medicineId = medicine?.id as number;
  await db.execute(
    sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${medicineId}, 'hospital', 100000), (${medicineId}, 'patient', 100000)`,
  );
  const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
  const [batch] = await rows<{ id: number }>(
    db,
    sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost) values (${medicineId}, 'FQ1', ${addDays(todayManila(), 300)}::date, 50000) returning id::int as id`,
  );
  await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${main?.id}, 500)`);
});

describe("Finance's Paid in advance chip (once Prepaid orders)", () => {
  it("counts the advance orders of the tab shown, lists exactly those when pressed, and adds up the list's money", async () => {
    const patient = await customer({ kind: "patient", name: "FQ Advance Patient", phone: "0917 555 8101", city: "Pasay", paymentTerms: "advance" });
    const hospital = await customer({ kind: "hospital", name: "FQ Credit Hospital", city: "Pasay", paymentTerms: "cod" });
    const advance = await placed(patient, "patient", 2);
    await paper(advance, "payment_proof");
    await approve(advance);
    const cod = await placed(hospital, "hospital", 3);
    await approve(cod);

    // Needs you, everything: both orders are there; the chip counts the advance ones only.
    const all = await board();
    const ids = all.cards.map((card) => card.id);
    expect(ids).toEqual(expect.arrayContaining([advance, cod]));
    expect(all.cards.length).toBe(all.counts.needs);
    expect(all.prepaid).toBe(all.cards.filter((card) => card.paymentTerms === "advance").length);
    expect(all.prepaid).toBeGreaterThanOrEqual(1);
    // The summary line's money is the list's own.
    expect(all.sum).toBe(all.cards.reduce((sum, card) => sum + card.total, 0));

    // Pressed: exactly the advance orders, the tab's count and the chip's the same, and their money.
    const prepaid = await board("&terms=advance");
    expect(prepaid.cards.map((card) => card.id)).toContain(advance);
    expect(prepaid.cards.map((card) => card.id)).not.toContain(cod);
    expect(prepaid.cards.every((card) => card.paymentTerms === "advance")).toBe(true);
    expect(prepaid.counts.needs).toBe(all.prepaid);
    expect(prepaid.prepaid).toBe(prepaid.counts.needs);
    expect(prepaid.sum).toBe(prepaid.cards.reduce((sum, card) => sum + card.total, 0));
    expect(prepaid.sum).toBeLessThan(all.sum as number);

    // Another tab: Finance holds the advance order; On hold's chip counts it, and lists it pressed.
    await ok("fiona", `/api/orders/${advance}/hold`, { reason: "FQ: the proof is unreadable", seen: "finance_check" });
    const held = await board("&tab=hold");
    expect(held.cards.map((card) => card.id)).toContain(advance);
    expect(held.prepaid).toBe(held.cards.filter((card) => card.paymentTerms === "advance").length);
    const heldPrepaid = await board("&tab=hold&terms=advance");
    expect(heldPrepaid.cards.map((card) => card.id)).toContain(advance);
    expect(heldPrepaid.counts.hold).toBe(held.prepaid);
    // And Needs you no longer counts it.
    expect((await board()).prepaid).toBe((all.prepaid as number) - 1);
  });
});

// R5's check (29 Nov): Finance's "Send on the 2 with nothing found" took 2MG-500081, whose card said
// "3 of 4 fine · Papers: No Prescription": the screen read only the order's own findings. The batch
// goes through its own address, which sends on an order only when nothing is found on any of
// Finance's checks (the papers its page says are missing too) and refuses one with something found.
describe("Finance's Send on the N with nothing found (R5)", () => {
  it("sends on an order with nothing found, refuses one missing a paper, and leaves that one to Finance's own look", async () => {
    const whole = await customer({ kind: "patient", name: "FQ Papers Whole", phone: "0917 555 8102", city: "Pasay", paymentTerms: "cod" });
    const short = await customer({ kind: "patient", name: "FQ Papers Short", phone: "0917 555 8103", city: "Pasay", paymentTerms: "cod" });
    const fine = await placed(whole, "patient");
    // The prescription only: the patient's ID is missing.
    const missing = (await ok("ryan", "/api/orders", { customerId: short, items: [{ medicineId, qty: 1, priceKind: "patient" }] })).id as number;
    await paper(missing, "prescription");
    await approve(fine);
    await approve(missing);

    // Both wait for Finance's credit check; the money finds nothing on either, the papers on one.
    const cards = (await board()).cards;
    const fineCard = cards.find((card) => card.id === fine);
    const missingCard = cards.find((card) => card.id === missing);
    expect(fineCard).toMatchObject({ status: "ready_for_invoice", findings: [], missingPapers: [] });
    expect(missingCard).toMatchObject({ status: "ready_for_invoice", findings: [], missingPapers: ["Patient's ID"] });

    const send = (who: string, id: number) =>
      app.request(`/api/orders/${id}/send-on`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookies[who] as string },
        body: "{}",
      });
    const statusOf = async (id: number) =>
      (await rows<{ status: string }>(db, sql`select status from sales_order where id = ${id}`))[0]?.status;
    // Refused, saying what was found; it stays with Finance.
    const refused = await send("fiona", missing);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("No Patient's ID");
    expect(await statusOf(missing)).toBe("ready_for_invoice");
    // Only Finance sends orders on.
    expect((await send("sarla", fine)).status).toBe(403);
    // The one with nothing found goes on to Dispatch.
    expect((await send("fiona", fine)).status).toBe(200);
    expect(await statusOf(fine)).toBe("ready_for_dispatch");
    // Sent on already: the invoice's own refusal.
    expect((await send("fiona", fine)).status).toBe(409);
    // Finance, having opened it and looked, still sends the other on by itself.
    await ok("fiona", `/api/finance/orders/${missing}/invoice`);
    expect(await statusOf(missing)).toBe("ready_for_dispatch");
  });
});

// R5's check (29 Nov): Management's "Medicines & price" chip read "4 of 5" with a "Load more · 1
// more" that loaded nothing; the screen counts each check's filter from Needs you's cards, so Needs
// you comes whole at Management and Finance (up to 600), every other list 60 at a time.
describe("Needs you comes whole at Management and Finance (R5)", () => {
  it("gives every order waiting, beyond the 60 of a load, and still loads other lists 60 at a time", async () => {
    const hospital = await customer({ kind: "hospital", name: "FQ Many Orders Hospital", city: "Pasay", paymentTerms: "cod" });
    for (let made = 0; made < 61; made++)
      await ok("ryan", "/api/orders", { customerId: hospital, items: [{ medicineId, qty: 1, priceKind: "hospital" }] });
    const needs = await read<OrderBoard>("sarla", "/api/orders/board?desk=management");
    expect(needs.counts.needs).toBeGreaterThan(60);
    expect(needs.cards.length).toBe(needs.counts.needs);
    // All orders still comes 60 at a time, Load more asking for the next ones.
    const all = await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=all");
    expect(all.cards.length).toBe(60);
    expect((await read<OrderBoard>("sarla", "/api/orders/board?desk=management&tab=all&shown=60")).cards.length).toBeGreaterThan(60);
  });
});

// The 7 Dec review: someone given a desk's role on top of their seat saw the desk's totals over an
// empty orders list, had no link to its pages, and was told an order "can't be done now".
describe("a role given over the whole company, on top of a seat", () => {
  it("shows every order and the app's links; an order's steps stay with the desk's seats", async () => {
    const ids: Record<string, number> = {};
    for (const name of ["admin", "helen"]) {
      const response = await app.request("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
      });
      cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
      ids[name] = ((await response.json()) as { me: { id: number } }).me.id;
    }
    const all = (await read<{ total: number }>("sarla", "/api/orders")).total;
    const before = (await read<{ total: number }>("helen", "/api/orders")).total;
    expect(all).toBeGreaterThan(before);
    expect((await read<{ onTop: string[] }>("helen", "/api/me/permissions")).onTop).toEqual([]);
    await ok("admin", `/api/access/people/${ids.helen}/roles`, { role: "management", reason: "Reads the desk's orders" });
    expect((await read<{ total: number }>("helen", "/api/orders")).total).toBe(all);
    expect((await read<{ onTop: string[] }>("helen", "/api/me/permissions")).onTop).toContain("sales.company_orders.view");

    const [waiting] = await rows<{ id: number }>(db, sql`select id::int as id from sales_order where status = 'pending_approval' order by id limit 1`);
    const path = await ticked(db, `/api/orders/${waiting?.id}/approve`);
    const pressed = await app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies.helen as string }, body: "{}" });
    expect(pressed.status, await pressed.clone().text()).toBe(403);
    expect(((await pressed.json()) as { error: { message: string } }).error.message).toContain("Only the people seated at Management");
    const [still] = await rows<{ status: string }>(db, sql`select status from sales_order where id = ${waiting?.id}`);
    expect(still?.status).toBe("pending_approval");

    // The same words on Finance's and Dispatch's own boards (the audit of 22 Dec 2026: HR given
    // "Finance" pressed Make invoice and read "is Ready for invoice now, so that can't be done").
    await ok("admin", `/api/access/people/${ids.helen}/roles`, { role: "finance", reason: "Covers the desk" });
    await ok("admin", `/api/access/people/${ids.helen}/roles`, { role: "dispatch", reason: "Covers the desk" });
    const pressAt = async (status: string, path: (id: number) => string, body: object = {}) => {
      const [order] = await rows<{ id: number }>(db, sql`select id::int as id from sales_order order by id limit 1`);
      const [was] = await rows<{ status: string }>(db, sql`select status from sales_order where id = ${order?.id}`);
      await db.execute(sql`update sales_order set status = ${status} where id = ${order?.id}`);
      const answer = await app.request(path(order?.id as number), {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookies.helen as string },
        body: JSON.stringify(body),
      });
      const [now] = await rows<{ status: string }>(db, sql`select status from sales_order where id = ${order?.id}`);
      expect(now?.status).toBe(status);
      await db.execute(sql`update sales_order set status = ${was?.status} where id = ${order?.id}`);
      return { status: answer.status, message: ((await answer.json()) as { error: { message: string } }).error.message };
    };
    const invoice = await pressAt("ready_for_invoice", (id) => `/api/finance/orders/${id}/invoice`);
    expect(invoice.status, invoice.message).toBe(403);
    expect(invoice.message).toContain("Only the people seated at Finance");
    const pack = await pressAt("ready_for_dispatch", (id) => `/api/dispatch/orders/${id}/pack`);
    expect(pack.status, pack.message).toBe(403);
    expect(pack.message).toContain("Only the people seated at Dispatch");
    for (const role of ["finance", "dispatch"]) {
      const [more] = await rows<{ id: number }>(db, sql`select id::int as id from authz.account_role where person_id = ${ids.helen} and role = ${role} and ended_at is null`);
      await ok("admin", `/api/access/grants/${more?.id}/end`, { reason: "Test over" });
    }

    const [grant] = await rows<{ id: number }>(db, sql`select id::int as id from authz.account_role where person_id = ${ids.helen} and role = 'management' and ended_at is null`);
    await ok("admin", `/api/access/grants/${grant?.id}/end`, { reason: "Test over" });
    expect((await read<{ total: number }>("helen", "/api/orders")).total).toBe(before);
  });
});
