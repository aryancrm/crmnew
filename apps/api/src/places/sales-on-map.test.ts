// Sales on the Territory Map (30 Nov): each town's sales over a period without VAT, a place's best
// customers (patients summed, never named), a customer with no town counted apart, each person their own.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { SalesOfPlace, SalesOnMap } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const read = async <T>(who: string, path: string) => (await (await call(who, path)).json()) as T;

const LAS_PINAS = "1380200000";
const TARLAC_CITY = "0306916000";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "sarla", "ryan", "helen"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("sales on the map (30 Nov)", () => {
  it("counts each town's sales without VAT, names a place's best customers, never a patient", async () => {
    const add = async (body: Record<string, unknown>) => ((await (await call("sarla", "/api/customers", body)).json()) as { id: number }).id;
    const hospital = await add({ kind: "hospital", name: "Sales Map Hospital", townCode: LAS_PINAS });
    const patient = await add({ kind: "patient", name: "Sales Map Patient", townCode: LAS_PINAS });
    const tarlac = await add({ kind: "hospital", name: "Sales Map Tarlac", townCode: TARLAC_CITY });
    const nowhere = await add({ kind: "hospital", name: "Sales Map Nowhere" });
    const [rep] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' where p.email = 'ryan@2mg.test'`,
    );
    const [pill] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength, sku, rx, vat) values ('Sales Map Pill', '5 mg', 'SALES-MAP-1', false, 'vat12') returning id::int as id`);
    const today = todayManila();
    let n = 0;
    // An order of `pieces` at 112.00 with VAT (100.00 without), invoiced today.
    const sell = async (customerId: number, pieces: number, seller = rep) => {
      n += 1;
      const [order] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, order_type, submitted_at)
          values (${`SM-${n}`}, ${customerId}, ${seller?.id}, ${seller?.id}, ${seller?.seat}, 'completed', 'cod', ${pieces * 11200}, 'Hospital order', 'no_po', now()) returning id::int as id`,
      );
      await db.execute(sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price) values (${order?.id}, ${pill?.id}, ${pieces}, 'list', 11200, 11200)`);
      await db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
          values (${`INV-SM-${n}`}, ${order?.id}, ${customerId}, '2mg', 'cod', ${today}::date, ${today}::date, ${pieces * 11200}, 0, 'open', ${seller?.id})`,
      );
    };
    await sell(hospital, 10);
    await sell(hospital, 5);
    await sell(patient, 2);
    await sell(tarlac, 3);
    await sell(nowhere, 1);
    // Another seller's sale in Tarlac too (the team's lead, the test company's only other seat): not Ryan's to see.
    const [other] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        where p.email = 'daniel@2mg.test' limit 1`,
    );
    const tarlac2 = await add({ kind: "hospital", name: "Sales Map Tarlac Two", townCode: TARLAC_CITY });
    expect(other).toBeDefined();
    await sell(tarlac2, 4, other);

    const all = await read<SalesOnMap>("naresh", "/api/places/sales");
    expect(all.towns.find((one) => one.town === LAS_PINAS)).toMatchObject({ net: 170000, invoices: 3, customers: 2, province: "1307600000", region: "1300000000" });
    expect(all.towns.find((one) => one.town === TARLAC_CITY)).toMatchObject({ net: 70000, region: "0300000000" });
    expect(all.unplaced).toMatchObject({ net: 10000, invoices: 1 });
    // The NCR region: its towns by the chain; the hospital named, the patient summed only.
    const ncr = await read<SalesOfPlace>("naresh", "/api/places/sales/1300000000");
    expect(ncr).toMatchObject({ net: 170000, invoices: 3, customers: 2, patients: { count: 1, net: 20000 } });
    expect(ncr.top).toEqual([expect.objectContaining({ name: "Sales Map Hospital", net: 150000, invoices: 2 })]);
    expect(JSON.stringify(ncr)).not.toContain("Sales Map Patient");
    // A period with nothing sold.
    expect((await read<SalesOnMap>("naresh", "/api/places/sales?from=2020-01-01&to=2020-01-31")).total).toBe(0);
    expect((await call("naresh", "/api/places/sales?from=2026-02-01&to=2026-01-01")).status).toBe(400);
    // Ryan sees his HQ's customers' sales (Las Piñas is Pasay's) and, since 20 Dec (change log 511),
    // the customers of orders that are his: his own Tarlac sale, never another seller's; HR none.
    const his = await read<SalesOnMap>("ryan", "/api/places/sales");
    expect(his.towns.some((one) => one.town === LAS_PINAS)).toBe(true);
    expect(his.towns.find((one) => one.town === TARLAC_CITY)).toMatchObject({ net: 30000, invoices: 1 });
    expect((await call("helen", "/api/places/sales")).status).toBe(403);
  });
});
