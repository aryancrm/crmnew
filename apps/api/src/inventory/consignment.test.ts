import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import type { ConsignmentPage, MedicineDetail } from "../types";
import { seedFixture } from "./fixture";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "irene", "sarla", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

describe("stock at pharmacies (consignment), billed on their report", () => {
  it("adds a warehouse of ours, by Inventory only, never two of one name", async () => {
    expect((await post("irene", "/api/inventory/warehouses", { name: "Cebu store" })).status).toBe(201);
    expect((await post("irene", "/api/inventory/warehouses", { name: " cebu  store " })).status).toBe(409);
    expect((await post("irene", "/api/inventory/warehouses", { name: "" })).status).toBe(400);
    const other = Object.keys(cookies).find((who) => who !== "irene" && who !== "admin") as string;
    expect((await post(other, "/api/inventory/warehouses", { name: "Mine" })).status).toBe(403);
    const page = (await (await get("irene", "/api/inventory/consignment")).json()) as { warehouses: { name: string; kind: string }[] };
    expect(page.warehouses.find((one) => one.name === "Cebu store")).toMatchObject({ kind: "own", pieces: 0 });
  });

  it("keeps a pharmacy's stock out of what we can sell, and bills only what it reports sold", async () => {
    const made = await post("sarla", "/api/customers", { kind: "drugstore", name: "CS Corner Drugstore", city: "Pasay", phone: "(02) 8800 4321" });
    expect(made.status, await made.clone().text()).toBe(200);
    const store = (await made.json()) as { id: number };
    const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where is_default`);
    const [batch] = await rows<{ batchId: number; medicineId: number; qty: number }>(
      db,
      sql`select s.batch_id::int as "batchId", b.medicine_id::int as "medicineId", s.qty::int as qty
          from stock s join batch b on b.id = s.batch_id where s.warehouse_id = ${main?.id} and s.qty >= 20 and b.expires_on > current_date + 30
            and exists (select 1 from medicine_price p where p.medicine_id = b.medicine_id and p.buyer_type = 'drugstore')
          order by s.qty desc limit 1`,
    );
    if (!store?.id || !main || !batch) throw new Error("fixture");

    // A MedRep doesn't see it; Inventory adds the pharmacy, once.
    expect((await get("ryan", "/api/inventory/consignment")).status).toBe(403);
    const added = await post("irene", "/api/inventory/consignment/pharmacies", { customerId: store.id });
    expect(added.status).toBe(200);
    const { warehouseId } = (await added.json()) as { warehouseId: number };
    expect((await post("irene", "/api/inventory/consignment/pharmacies", { customerId: store.id })).status).toBe(409);

    const before = (await (await get("irene", `/api/inventory/medicines/${batch.medicineId}`)).json()) as MedicineDetail;
    // Send it 12 pieces with a transfer.
    const moved = await post("irene", "/api/inventory/move-many", {
      fromWarehouseId: main.id,
      toWarehouseId: warehouseId,
      lines: [{ batchId: batch.batchId, qty: 12 }],
    });
    expect(moved.status, await moved.clone().text()).toBe(200);
    const after = (await (await get("irene", `/api/inventory/medicines/${batch.medicineId}`)).json()) as MedicineDetail;
    expect(after.total).toBe(before.total - 12);
    expect(after.free).toBe(before.free - 12);
    expect(after.consigned).toBe((before.consigned ?? 0) + 12);
    expect(after.atPharmacies?.find((one) => one.warehouseId === warehouseId)?.qty).toBe(12);
    // An order reads the same free pieces as the shelf: the 12 at the pharmacy aren't free for it
    // (19 Dec walk: the order said more was free than the shelf held, so Management's stock check
    // passed and Approve then refused it).
    const trial = await post("ryan", "/api/orders", { customerId: store.id, items: [{ medicineId: batch.medicineId, qty: 1, priceKind: "drugstore" }] });
    expect(trial.status, await trial.clone().text()).toBe(200);
    const trialId = ((await trial.json()) as { id: number }).id;
    const read = (await (await get("sarla", `/api/orders/${trialId}`)).json()) as { items: { medicineId: number; inStock: number }[] };
    expect(read.items.find((item) => item.medicineId === batch.medicineId)?.inStock).toBe(after.free);
    expect((await post("sarla", `/api/orders/${trialId}/cancel`, { reason: "Test order" })).status).toBe(200);

    const page = (await (await get("irene", "/api/inventory/consignment")).json()) as ConsignmentPage;
    const mine = page.pharmacies.find((one) => one.warehouseId === warehouseId);
    expect(mine?.pieces).toBe(12);
    expect(mine?.lines).toEqual([expect.objectContaining({ medicineId: batch.medicineId, qty: 12 })]);

    // It can't report more than it holds; 5 sold becomes its order, with Management.
    expect((await post("irene", `/api/inventory/consignment/${warehouseId}/sold`, { lines: [{ medicineId: batch.medicineId, qty: 13 }] })).status).toBe(409);
    const sold = await post("irene", `/api/inventory/consignment/${warehouseId}/sold`, { lines: [{ medicineId: batch.medicineId, qty: 5 }] });
    expect(sold.status, await sold.clone().text()).toBe(200);
    const { orderId } = (await sold.json()) as { orderId: number };
    const [order] = await rows<{ customerId: number; status: string; warehouseId: number; cw: number }>(
      db,
      sql`select customer_id::int as "customerId", status, warehouse_id::int as "warehouseId", consignment_warehouse_id::int as cw from sales_order where id = ${orderId}`,
    );
    expect(order).toEqual({ customerId: store.id, status: "pending_approval", warehouseId, cw: warehouseId });

    // Management approves it: it ships from the pharmacy whatever warehouse is picked.
    const path = await ticked(db, `/api/orders/${orderId}/approve`);
    const approved = await post("sarla", path, { warehouseId: main.id });
    expect(approved.status, await approved.clone().text()).toBe(200);
    const [then] = await rows<{ warehouseId: number }>(db, sql`select warehouse_id::int as "warehouseId" from sales_order where id = ${orderId}`);
    expect(then?.warehouseId).toBe(warehouseId);
    // A pharmacy's report doesn't take pieces promised from our own shelf.
    const last = (await (await get("irene", `/api/inventory/medicines/${batch.medicineId}`)).json()) as MedicineDetail;
    expect(last.free).toBe(after.free);

    // Packed (Finance's step skipped here): the 5 come off the pharmacy's shelf, not ours.
    await db.execute(sql`update sales_order set status = 'ready_for_dispatch' where id = ${orderId}`);
    const packed = await post("marco", `/api/dispatch/orders/${orderId}/pack`, {});
    expect(packed.status, await packed.clone().text()).toBe(200);
    const [shelves] = await rows<{ there: number; ours: number }>(
      db,
      sql`select coalesce(sum(qty) filter (where warehouse_id = ${warehouseId}), 0)::int as there,
            coalesce(sum(qty) filter (where warehouse_id = ${main.id}), 0)::int as ours
          from stock where batch_id = ${batch.batchId}`,
    );
    expect(shelves).toEqual({ there: 7, ours: batch.qty - 12 });

    // A normal order can't be sent to ship from the pharmacy.
    const [other] = await rows<{ id: number }>(db, sql`select id::int as id from sales_order where status = 'pending_approval' and consignment_warehouse_id is null order by id limit 1`);
    if (other) {
      const otherPath = await ticked(db, `/api/orders/${other.id}/approve`);
      const refused = await post("sarla", otherPath, { warehouseId });
      expect(refused.status).not.toBe(200);
    }

    // The main warehouse is always ours; the pharmacy's own warehouse stays a pharmacy's.
    expect((await post("irene", `/api/inventory/warehouses/${main.id}/kind`, { kind: "held" })).status).toBe(409);
    expect((await post("irene", `/api/inventory/warehouses/${warehouseId}/kind`, { kind: "own" })).status).toBe(409);
  });
});
