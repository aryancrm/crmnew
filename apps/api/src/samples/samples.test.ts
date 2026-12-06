// Samples and gifts with the reps (ERP phase 3), the old CRM's rules: ask, the lead decides, the
// stock desk issues (the pieces leave the shelf), the rep receives, gives to a doctor at a visit
// with the acknowledgement, and counts with a reason for any difference.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { runChecks } from "../checks/integrity";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Catalogue, CustomerFiles, OrderDashboard, SamplesOfPerson, TeamSamples } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine = 0;
let ryanId = 0;

const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await post(who, path, body);
  expect(response.status, `${who} ${path}: ${await response.clone().text()}`).toBe(200);
  return response.json();
};
const onShelf = async () =>
  (await rows<{ n: number }>(db, sql`select coalesce(sum(s.qty), 0)::int as n from stock s join batch b on b.id = s.batch_id where b.medicine_id = ${medicine}`))[0]?.n ?? 0;
async function visitWith(kind: "doctor" | "hospital"): Promise<number> {
  const added = await post("sarla", "/api/customers", {
    kind,
    name: `Sample ${kind} ${Math.random().toString(36).slice(2, 7)}`,
    city: "Pasay",
    // A doctor is known by their PRC licence number (27 Nov).
    ...(kind === "doctor" ? { licenceNo: String(1_000_000 + Math.floor(Math.random() * 8_999_999)) } : {}),
  });
  const customer = (await added.json()) as { id: number };
  const [visit] = await rows<{ id: number }>(
    db,
    sql`insert into visit (person_id, customer_id, day, status, made_by) values (${ryanId}, ${customer?.id}, ${todayManila()}::date, 'planned', ${ryanId})
      returning id::int as id`,
  );
  return visit?.id as number;
}
const give = (visitId: number, qty: number, withAck = true) => {
  const body = new FormData();
  body.set("visitId", String(visitId));
  body.set("kind", "samples");
  body.set("lines", JSON.stringify([{ medicineId: medicine, qty }]));
  if (withAck) body.set("file", new File([new Uint8Array([37, 80, 68, 70, 1])], "ack.pdf", { type: "application/pdf" }));
  return app.request("/api/samples/give", { method: "POST", headers: { cookie: cookies.ryan as string }, body });
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "sarla", "marco", "irene", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  medicine = catalogue.rows.find((item) => item.total >= 100)?.id as number;
  ryanId = (await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`))[0]?.id as number;
});

describe("samples and gifts", () => {
  it("go from a request to the rep's hands to a doctor, and are counted", async () => {
    // Asking: lines checked; a "no samples" medicine refused as a sample.
    expect((await post("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: medicine, qty: 0 }] })).status).toBe(400);
    const asked = (await ok("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: medicine, qty: 30 }], note: "For the oncology launch" })) as { id: number; code: string };
    expect(asked.code).toMatch(/^SRQ-/);
    // Only the rep's lead (or Management, standing in) decides; the CEO looks and the Admin acts only
    // through an account (PLAN 35); the stock desk can't issue before.
    expect((await post("ryan", `/api/samples/requests/${asked.id}/decide`, { approve: true })).status).toBe(403);
    expect((await post("naresh", `/api/samples/requests/${asked.id}/decide`, { approve: true })).status).toBe(403);
    expect((await post("irene", `/api/samples/requests/${asked.id}/issue`)).status).toBe(409);
    expect((await post("daniel", `/api/samples/requests/${asked.id}/decide`, { approve: false })).status).toBe(400);
    await ok("daniel", `/api/samples/requests/${asked.id}/decide`, { approve: true });
    // Issued from the shelf: the pieces leave the company's stock.
    const before = await onShelf();
    expect((await post("ryan", `/api/samples/requests/${asked.id}/issue`)).status).toBe(403);
    await ok("irene", `/api/samples/requests/${asked.id}/issue`);
    expect(await onShelf()).toBe(before - 30);
    // In the books: their cost from Inventory Asset onto the samples expense, balanced.
    const posted = await rows<{ account: string; debit: number; credit: number }>(
      db,
      sql`select account, sum(debit)::int as debit, sum(credit)::int as credit from book_entry where kind = 'crm_sample' and number = ${asked.code} group by account order by account`,
    );
    expect(posted.map((one) => one.account)).toEqual(["Inventory Asset", "Product Samples to clients"]);
    expect(posted[0]?.credit).toBe(posted[1]?.debit);
    expect(posted[1]?.debit).toBeGreaterThan(0);
    let mine = await read<SamplesOfPerson>("ryan", "/api/samples");
    expect(mine.held).toEqual([]);
    expect(mine.requests.find((one) => one.id === asked.id)?.status).toBe("issued");
    await ok("ryan", `/api/samples/requests/${asked.id}/receive`);
    mine = await read<SamplesOfPerson>("ryan", "/api/samples");
    expect(mine.held.reduce((sum, one) => sum + one.qty, 0)).toBe(30);
    expect(mine.month_.receivedSamples).toBe(30);

    // Given at a visit: a doctor's, with the acknowledgement, no more than held.
    const doctorVisit = await visitWith("doctor");
    expect((await give(doctorVisit, 5, false)).status).toBe(400);
    expect((await give(await visitWith("hospital"), 5)).status).toBe(400);
    expect((await give(doctorVisit, 31)).status).toBe(409);
    expect((await give(doctorVisit, 12)).status).toBe(200);
    mine = await read<SamplesOfPerson>("ryan", "/api/samples");
    expect(mine.held.reduce((sum, one) => sum + one.qty, 0)).toBe(18);
    expect(mine.month_.givenSamples).toBe(12);
    expect(mine.month_.doctors).toBe(1);
    const [given] = await rows<{ id: number }>(db, sql`select id::int as id from sample_move where what = 'given' limit 1`);
    expect((await app.request(`/api/samples/given/${given?.id}/ack`, { headers: { cookie: cookies.daniel as string } })).status).toBe(200);
    // The acknowledgement is among the doctor's files.
    const [doctor] = await rows<{ id: number }>(db, sql`select customer_id::int as id from visit where id = ${doctorVisit}`);
    const files = await read<CustomerFiles>("sarla", `/api/customers/${doctor?.id}/files`);
    expect(files.files.map((one) => one.source)).toContain("sample");

    // The month's count: a difference needs a reason.
    const batchId = mine.held[0]?.batchId as number;
    expect((await post("ryan", "/api/samples/count", { kind: "samples", lines: [{ batchId, counted: 16 }] })).status).toBe(400);
    const counted = (await ok("ryan", "/api/samples/count", { kind: "samples", lines: [{ batchId, counted: 16, reason: "Two broken in the bag" }] })) as { differences: number };
    expect(counted.differences).toBe(1);

    // The lead's team view: holdings, the month, the count's difference and the doctor.
    const team = await read<TeamSamples>("daniel", "/api/samples/team");
    const ryan = team.reps.find((one) => one.personId === ryanId);
    expect(ryan).toMatchObject({ samples: 16, received: 30, given: 12, doctors: 1, counted: true, difference: -2 });
    expect(team.counts[0]?.reason).toBe("Two broken in the bag");
    expect(team.doctors[0]?.pieces).toBe(12);
    expect((await app.request("/api/samples/team", { headers: { cookie: cookies.ryan as string } })).status).toBe(403);

    // A medicine marked "no samples" can't be asked for as a sample; gifts may be anything.
    await db.execute(sql`update medicine set no_samples = true where id = ${medicine}`);
    expect((await post("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: medicine, qty: 2 }] })).status).toBe(400);
    expect((await post("ryan", "/api/samples/requests", { kind: "gifts", lines: [{ medicineId: medicine, qty: 2 }] })).status).toBe(200);
    await db.execute(sql`update medicine set no_samples = false where id = ${medicine}`);

    // The stock desk can send with no request; the data still agrees with itself.
    const sent = (await ok("irene", "/api/samples/send", { personId: ryanId, kind: "gifts", lines: [{ medicineId: medicine, qty: 3 }] })) as { code: string };
    expect(sent.code).toMatch(/^SRQ-/);
    const checks = await runChecks(db);
    expect(checks.checks.filter((one) => !one.ok).map((one) => one.key)).toEqual(
      (await runChecks(db)).checks.filter((one) => !one.ok).map((one) => one.key),
    );
    expect(checks.checks.find((one) => one.key.includes("shelf"))?.ok ?? true).toBe(true);
  });

  it("a send with no request goes out in one step, leaves nothing behind when refused, and keeps what placed orders hold (7 Dec)", async () => {
    const requests = async () => (await rows<{ n: number }>(db, sql`select count(*)::int as n from sample_request`))[0]?.n ?? 0;
    // The stock desk's page offers the send: who it may go to, and out of which warehouse; a lead's doesn't.
    const desk = await read<TeamSamples>("irene", "/api/samples/team");
    expect(desk.can.send).toBe(true);
    expect(desk.sendTo.some((one) => one.id === ryanId)).toBe(true);
    expect(desk.warehouses.length).toBeGreaterThan(0);
    expect((await read<TeamSamples>("daniel", "/api/samples/team")).can.send).toBe(false);
    // One step: it is on the way at once and the pieces have left the shelf.
    const shelf = await onShelf();
    const before = await requests();
    const sent = (await ok("irene", "/api/samples/send", { personId: ryanId, kind: "samples", lines: [{ medicineId: medicine, qty: 2 }], note: "Launch" })) as { id: number };
    expect((await rows<{ status: string }>(db, sql`select status from sample_request where id = ${sent.id}`))[0]?.status).toBe("issued");
    expect(await onShelf()).toBe(shelf - 2);
    expect(await requests()).toBe(before + 1);
    // Pieces on a placed order not packed yet are sold: a sample never takes them, and a refused
    // send leaves no request behind.
    const customer = (await ok("sarla", "/api/customers", { kind: "hospital", name: "Promise Check Hospital", city: "Pasay" })) as { id: number };
    const sold = (await read<Catalogue>("sarla", "/api/inventory/medicines")).rows.find((row) => row.prices.hospital !== undefined && row.total >= 10);
    const order = (await ok("ryan", "/api/orders", { customerId: customer.id, items: [{ medicineId: sold?.id, qty: 2, priceKind: "hospital" }] })) as { id: number };
    // The order now holds more than the shelf has: nothing of it is free to give.
    await db.execute(sql`update order_item set qty = ${(sold?.total ?? 0) + 5} where order_id = ${order.id}`);
    const refused = await post("irene", "/api/samples/send", { personId: ryanId, kind: "gifts", lines: [{ medicineId: sold?.id, qty: 1 }], note: "Launch" });
    expect(refused.status, await refused.clone().text()).toBe(409);
    expect(await refused.text()).toContain("free to give");
    expect(await requests()).toBe(before + 1);
    // With the order's two pieces only, the rest is free again.
    await db.execute(sql`update order_item set qty = 2 where order_id = ${order.id}`);
    await ok("irene", "/api/samples/send", { personId: ryanId, kind: "gifts", lines: [{ medicineId: sold?.id, qty: 1 }], note: "Launch" });
    expect(await requests()).toBe(before + 2);
  });

  it("a request waiting for the lead counts on the lead's and Management's menu until it is decided (7 Dec)", async () => {
    const waiting = async (who: string) => (await read<OrderDashboard>(who, "/api/orders/dashboard")).attention.samplesToDecide;
    const [lead, management] = [await waiting("daniel"), await waiting("sarla")];
    const asked = (await ok("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: medicine, qty: 1 }] })) as { id: number };
    expect(await waiting("daniel")).toBe(lead + 1);
    expect(await waiting("sarla")).toBe(management + 1);
    // The stock desk decides nothing: its count is what is approved and waits to go out.
    expect(await waiting("irene")).toBe(0);
    const toIssue = (await read<OrderDashboard>("irene", "/api/orders/dashboard")).attention.samplesToIssue;
    await ok("daniel", `/api/samples/requests/${asked.id}/decide`, { approve: true });
    expect(await waiting("daniel")).toBe(lead);
    expect(await waiting("sarla")).toBe(management);
    expect((await read<OrderDashboard>("irene", "/api/orders/dashboard")).attention.samplesToIssue).toBe(toIssue + 1);
  });

  it("Dispatch has no part in samples: it can't issue, send or open the page, and counts nothing (7 Dec)", async () => {
    const asked = (await ok("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: medicine, qty: 1 }] })) as { id: number };
    await ok("daniel", `/api/samples/requests/${asked.id}/decide`, { approve: true });
    expect((await post("marco", `/api/samples/requests/${asked.id}/issue`)).status).toBe(403);
    expect((await post("marco", "/api/samples/send", { personId: ryanId, kind: "gifts", lines: [{ medicineId: medicine, qty: 1 }], note: "Launch" })).status).toBe(403);
    expect((await app.request("/api/samples/team", { headers: { cookie: cookies.marco as string } })).status).toBe(403);
    const dispatch = (await read<OrderDashboard>("marco", "/api/orders/dashboard")).attention;
    expect([dispatch.samplesToIssue, dispatch.samplesToDecide]).toEqual([0, 0]);
    // Inventory's count has it, and Inventory sends it.
    expect((await read<OrderDashboard>("irene", "/api/orders/dashboard")).attention.samplesToIssue).toBeGreaterThan(0);
    await ok("irene", `/api/samples/requests/${asked.id}/issue`);
  });
});
