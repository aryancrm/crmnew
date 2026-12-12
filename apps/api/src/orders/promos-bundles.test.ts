// Finance's promos and bundles, each for the Divisions it is given to (12 Dec 2026, the developer: "in
// Finance, promos and bundles assigned to each Division, like ovio"): Finance sets them, a seller can't;
// an order takes a % off promo only in its Division; a bundle's medicines share the set's price and the
// order must hold the whole set; an ended bundle is not taken.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Catalogue, OrderDetail, PromoBoard } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital = 0;
let rows: Catalogue["rows"] = [];

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const order = (body: Record<string, unknown>) => post("ryan", "/api/orders", { customerId: hospital, ...body });
const detail = async (response: Response) => {
  expect(response.status, await response.clone().text()).toBe(200);
  return read<OrderDetail>("sarla", `/api/orders/${((await response.json()) as { id: number }).id}`);
};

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
  hospital = ((await (await post("sarla", "/api/customers", { kind: "hospital", name: "Promo Test Hospital", city: "Pasay", paymentTerms: "cod" })).json()) as { id: number }).id;
  rows = (await read<Catalogue>("sarla", "/api/inventory/medicines")).rows.filter(
    (row) => row.prices.hospital !== undefined && row.total >= 100 && !row.promo && row.offers.length === 0,
  );
});

describe("Finance's promos", () => {
  it("a % off promo for HOSP only: Finance sets it, a seller can't; an RX Business order doesn't get it", async () => {
    const medicine = rows[0] as Catalogue["rows"][number];
    const body = { medicineIds: [medicine.id], kind: "percent", percentBp: 1000, buyerKind: null, divisions: ["HOSP"], startsOn: todayManila() };
    expect((await post("ryan", "/api/promos", body)).status).toBe(403);
    expect((await post("fiona", "/api/promos", { ...body, divisions: ["Nowhere"] })).status).toBe(400);
    expect((await post("fiona", "/api/promos", body)).status).toBe(200);
    const board = await read<PromoBoard>("fiona", "/api/promos");
    expect(board.can.edit).toBe(true);
    expect(board.promos.find((one) => one.medicineId === medicine.id)).toMatchObject({ kind: "percent", name: "10% off", divisions: ["HOSP"], state: "now" });

    const ten = Math.round(((medicine.prices.hospital as number) * 9000) / 10000);
    const inHosp = await detail(await order({ division: "HOSP", items: [{ medicineId: medicine.id, qty: 10, priceKind: "offer" }] }));
    expect(inHosp.items.map((item) => [item.unitPrice, item.reason])).toEqual([[ten, "10% off"]]);
    // Another Division doesn't have it.
    expect((await order({ division: "RX Business", items: [{ medicineId: medicine.id, qty: 10, priceKind: "offer" }] })).status).toBe(400);
  });
});

describe("Finance's bundles", () => {
  it("shares the set's price over its medicines, needs the whole set, and stops when ended", async () => {
    const one = rows[1]!;
    const two = rows[2]!;
    const made = await post("fiona", "/api/bundles", {
      name: "Starter set",
      price: 100_000,
      divisions: ["HOSP"],
      startsOn: todayManila(),
      items: [
        { medicineId: one.id, qty: 2 },
        { medicineId: two.id, qty: 1 },
      ],
    });
    expect(made.status, await made.clone().text()).toBe(200);
    const id = ((await made.json()) as { id: number }).id;
    expect((await read<Catalogue>("ryan", "/api/inventory/medicines")).bundles.map((b) => b.name)).toContain("Starter set");

    // Three sets: 6 of the first, 3 of the second, ₱3,000 in all.
    const placed = await detail(
      await order({
        division: "HOSP",
        items: [
          { medicineId: one.id, qty: 6, priceKind: "bundle", bundleId: id },
          { medicineId: two.id, qty: 3, priceKind: "bundle", bundleId: id },
        ],
      }),
    );
    expect(placed.order.total).toBe(300_000);
    expect(placed.items.every((item) => item.bundleId === id && item.reason === "Bundle: Starter set")).toBe(true);
    // A bundle's price is Finance's: not a "below list" question for Management.
    expect(placed.findings.some((finding) => finding.short.startsWith("Below"))).toBe(false);

    // Not the whole set, another Division, or ended: refused.
    const part = { division: "HOSP", items: [{ medicineId: one.id, qty: 6, priceKind: "bundle", bundleId: id }, { medicineId: two.id, qty: 2, priceKind: "bundle", bundleId: id }] };
    expect((await order(part)).status).toBe(400);
    expect((await order({ ...part, division: "RX Business", items: [{ medicineId: one.id, qty: 2, priceKind: "bundle", bundleId: id }, { medicineId: two.id, qty: 1, priceKind: "bundle", bundleId: id }] })).status).toBe(400);
    expect((await post("fiona", `/api/bundles/${id}/end`)).status).toBe(200);
    expect((await order({ division: "HOSP", items: [{ medicineId: one.id, qty: 2, priceKind: "bundle", bundleId: id }, { medicineId: two.id, qty: 1, priceKind: "bundle", bundleId: id }] })).status).toBe(400);
  });
});
