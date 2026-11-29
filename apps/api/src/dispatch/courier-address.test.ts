// Dispatch's side of the full check (29 Nov night):
// - A courier needs the address it takes the parcel to: an order with no delivery address isn't
//   handed to one (2MG-500035 went by LBC while its Ship window said "No delivery address on the
//   order"); picked up here needs none.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { attachReceipt } from "../testing/receipt";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays } from "../finance/rules";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { OrderDetail } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital: number;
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

/** Ryan places it, Sarla approves it, Fiona sends it on, Marco packs it: it waits to be shipped. */
async function packed(address: string | null): Promise<number> {
  const placedOrder = await post("ryan", "/api/orders", {
    customerId: hospital,
    items: [{ medicineId, qty: 2, priceKind: "hospital" }],
  });
  expect(placedOrder.status, await placedOrder.clone().text()).toBe(200);
  const id = ((await placedOrder.json()) as { id: number }).id;
  await db.execute(sql`update sales_order set delivery_address = ${address} where id = ${id}`);
  expect((await post("sarla", await ticked(db, `/api/orders/${id}/approve`))).status).toBe(200);
  expect((await post("fiona", `/api/finance/orders/${id}/invoice`)).status).toBe(200);
  const pack = await post("marco", `/api/dispatch/orders/${id}/pack`, {});
  expect(pack.status, await pack.clone().text()).toBe(200);
  return id;
}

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
  const made = await post("sarla", "/api/customers", { kind: "hospital", name: "Road Address Hospital", city: "Pasay", paymentTerms: "cod" });
  hospital = ((await made.json()) as { id: number }).id;
  // A medicine of its own on Main's shelf.
  const [medicine] = await rows<{ id: number }>(
    db,
    sql`insert into medicine (name, strength) values ('Roadamine', '5 mg') returning id::int as id`,
  );
  medicineId = medicine?.id as number;
  await db.execute(sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${medicineId}, 'hospital', 1000)`);
  const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
  const [batch] = await rows<{ id: number }>(
    db,
    sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost) values (${medicineId}, 'RD1', ${addDays(todayManila(), 300)}::date, 700) returning id::int as id`,
  );
  await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${main?.id}, 100)`);
});

describe("shipping by courier", () => {
  it("needs the order's delivery address; picked up here needs none", async () => {
    const id = await packed(null);
    const courier = { method: "courier", courier: "LBC", tracking: "RD-0001", addressChecked: true };
    const refused = await post("marco", `/api/dispatch/orders/${id}/ship`, courier);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("no_address");
    expect((await read<OrderDetail>("marco", `/api/orders/${id}`)).order.status).toBe("packing");
    // Picked up at the warehouse: no address needed.
    await attachReceipt(app, cookies.marco as string, id);
    const handed = await post("marco", `/api/dispatch/orders/${id}/deliver`, { receivedBy: "Road Tester", deliveredOn: todayManila() });
    expect(handed.status, await handed.clone().text()).toBe(200);
    expect((await read<OrderDetail>("marco", `/api/orders/${id}`)).order.status).toBe("completed");

    // With its address on the order, the courier takes it.
    const addressed = await packed("12 Road Street, Pasay");
    const shipped = await post("marco", `/api/dispatch/orders/${addressed}/ship`, courier);
    expect(shipped.status, await shipped.clone().text()).toBe(200);
  });
});
