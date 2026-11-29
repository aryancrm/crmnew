// The full check (29 Nov, I3 #8): a lifted hold leaves Needs you. The structure check (29 Nov
// afternoon): so does a desk's line once its order has moved on, one line per order, and Finance's
// morning reminder once no advance payment waits for its check.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { runAutomations } from "../automations/daily";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import type { Catalogue, NotificationList, OrderBoard, OrderDetail } from "../types";

let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });
const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const bell = (who: string) => read<NotificationList>(who, "/api/notifications");
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await send(who, path, body);
  expect(response.status, `${who} ${path}: ${await response.clone().text()}`).toBe(200);
  return (await response.json()) as { id?: number };
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["jane", "sarla", "ryan", "fiona", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: "test-password-1" }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("Needs you", () => {
  it("a hold's line leaves Needs you once the hold is lifted", async () => {
    const [jane] = await rows<{ id: number }>(db, sql`select id::int as id from person where name = 'Jane'`);
    const [customer] = await rows<{ id: number }>(
      db,
      sql`insert into customer (kind, name, added_by) values ('patient', 'Hold Test', ${jane?.id}) returning id::int as id`,
    );
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, code)
        values (${customer?.id}, ${jane?.id}, ${jane?.id}, 'pending_approval', 'cod', 1000, '2MG-HOLD-1') returning id::int as id`,
    );
    const line = async () => (await bell("jane")).rows.find((one) => one.title.startsWith("On hold: 2MG-HOLD-1"));
    const held = await send("sarla", `/api/orders/${order?.id}/hold`, { reason: "Check the address" });
    expect(held.status, await held.clone().text()).toBe(200);
    expect((await line())?.kind).toBe("held");
    const resumed = await send("sarla", `/api/orders/${order?.id}/resume`, { reason: "Address checked" });
    expect(resumed.status, await resumed.clone().text()).toBe(200);
    expect((await line())?.kind).toBe("stop_over");
  });

  it("a desk's line waits only while the order is at that desk, one per order; the morning reminder while an advance payment waits", async () => {
    // A hospital pays in advance unless told otherwise: approved, its order waits for Finance's check.
    const customer = await ok("sarla", "/api/customers", { kind: "hospital", name: "Desk Lines Hospital", city: "Pasay" });
    const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
    const medicine = catalogue.rows.find((row) => row.prices.hospital !== undefined && row.total >= 500);
    const id = (await ok("ryan", "/api/orders", { customerId: customer.id, items: [{ medicineId: medicine?.id, qty: 2, priceKind: "hospital" }] }))
      .id as number;
    await ok("sarla", await ticked(db, `/api/orders/${id}/approve`));
    const lines = async (who: string, title: string) =>
      (await bell(who)).rows.filter((row) => row.link === `/orders/${id}` && row.title.startsWith(title)).map((row) => [row.kind, row.read]);
    const reminder = async () => (await bell("fiona")).rows.find((row) => /advance payments? waits? for your money check/.test(row.title));
    const advance = async () => (await read<OrderBoard>("fiona", "/api/orders/board?desk=finance")).advance;
    expect(await lines("fiona", "Payment to check")).toEqual([["to_finance", false]]);
    expect(await advance()).toMatchObject({ count: 1, held: 0 });
    // Finance's morning reminder: under Needs you while the payment waits for its check.
    expect((await runAutomations(db, new Date(`${todayManila()}T01:30:00Z`))).advance).toBe(1);
    expect((await reminder())?.kind).toBe("to_finance");

    // Held by Finance: it waits for the hold's answer, not for Finance's check. Its line and the
    // reminder leave Needs you, nothing left in them to read; the Home counts it apart.
    expect((await send("fiona", `/api/orders/${id}/hold`, { reason: "The licence copy to check" })).status).toBe(200);
    expect(await lines("fiona", "Payment to check")).toEqual([["moved_on", true]]);
    expect((await reminder())?.kind).toBe("moved_on");
    expect(await advance()).toMatchObject({ count: 0, orders: [], held: 1 });

    // Taken off hold, it arrives at Finance again (its first arrival made a second before): one line
    // waits, the newest; the reminder waits again.
    await db.execute(
      sql`update notification set key = 'arrived:finance_check:' || order_id || ':0' where order_id = ${id} and key like 'arrived:finance_check:%'`,
    );
    expect((await send("fiona", `/api/orders/${id}/resume`, { reason: "Licence checked" })).status).toBe(200);
    expect(await lines("fiona", "Payment to check")).toEqual([
      ["to_finance", false],
      ["moved_on", true],
    ]);
    expect((await reminder())?.kind).toBe("to_finance");
    expect(await advance()).toMatchObject({ count: 1, held: 0 });

    // The money checked, the order goes to Dispatch: Finance's lines have moved on, Dispatch's
    // "New order to pack" waits until it is packed.
    const proof = new FormData();
    proof.set("kind", "payment_proof");
    proof.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], "slip.png", { type: "image/png" }));
    const uploaded = await app.request(`/api/orders/${id}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: proof });
    expect(uploaded.status, await uploaded.clone().text()).toBe(200);
    const total = (await read<OrderDetail>("fiona", `/api/orders/${id}`)).order.total;
    await ok("fiona", `/api/finance/orders/${id}/confirm-payment`, { amount: total, method: "bank", reference: "BDO-1", paidOn: todayManila(), checked: true });
    expect(await lines("fiona", "Payment to check")).toEqual([
      ["moved_on", true],
      ["moved_on", true],
    ]);
    expect((await reminder())?.kind).toBe("moved_on");
    expect(await lines("marco", "New order to pack")).toEqual([["to_pack", false]]);
    await ok("marco", `/api/dispatch/orders/${id}/pack`, {});
    expect(await lines("marco", "New order to pack")).toEqual([["moved_on", true]]);
  });
});
