// A registry hospital and our own customer (30 Nov, PLACES-PLAN.md phase 3): joined by a person (the
// CEO, Management, the Admin, or the head of the business holding the hospital's town), one hospital
// per customer, every join kept; the card says whether it is ours and how it buys.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { HospitalCard, HospitalChoice, HospitalJoins } from "../types";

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

/** A. de la Cruz Maternity Hospital (City of Cavite) and Adventist Medical Center Manila (Pasay). */
const CAVITE_HOSPITAL = "467";
const PASAY_HOSPITAL = "6034";
const CALABARZON = "0400000000";
let ours: number;
let other: number;
let doctor: number;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "vanessa", "ryan", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const [ceo] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'naresh@2mg.test'`);
  const add = async (kind: string, name: string, worksAt: number | null = null) =>
    (
      await rows<{ id: number }>(
        db,
        sql`insert into customer (kind, name, city, works_at, added_by) values (${kind}, ${name}, 'Cavite City', ${worksAt}, ${ceo?.id}) returning id::int as id`,
      )
    )[0]?.id as number;
  ours = await add("hospital", "De la Cruz Maternity");
  other = await add("hospital", "Adventist Manila");
  doctor = await add("doctor", "Dr. Test Santos", ours);
});

describe("a registry hospital and our customer (30 Nov)", () => {
  it("is joined by a person, one hospital per customer, every join kept", async () => {
    // A seller reads no card and joins nothing.
    expect((await call("ryan", `/api/places/hospital/${CAVITE_HOSPITAL}`)).status).toBe(403);
    expect((await call("ryan", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: ours })).status).toBe(403);
    // Not ours yet.
    const before = await read<HospitalCard>("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}`);
    expect(before).toMatchObject({ code: CAVITE_HOSPITAL, ours: null, can: { join: true } });
    expect((await call("naresh", "/api/places/hospital/999999999")).status).toBe(404);

    // Vanessa may join only where her business holds the town.
    expect((await read<HospitalCard>("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}`)).can.join).toBe(false);
    expect((await call("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: ours })).status).toBe(403);
    const [hers] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u join seat s on s.unit_id = u.id and s.lead join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
        join person p on p.id = h.person_id where u.kind = 'business' and p.email = 'vanessa@2mg.test' limit 1`,
    );
    expect((await call("naresh", "/api/places/give", { code: CALABARZON, unitId: hers?.id })).status).toBe(200);
    expect((await read<HospitalCard>("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}`)).can.join).toBe(true);

    // She finds our customer by the name she types and joins it.
    const choices = (await read<{ rows: HospitalChoice[] }>("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}/choices?q=cruz`)).rows;
    expect(choices.map((one) => one.id)).toEqual([ours]);
    expect((await call("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: doctor })).status).toBe(400);
    expect((await call("vanessa", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: ours })).status).toBe(200);
    const card = await read<HospitalCard>("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}`);
    expect(card.ours).toMatchObject({ customerId: ours, name: "De la Cruz Maternity", doctors: 1, sold12: 0, joinedBy: "Vanessa" });

    // One hospital per customer: the same customer isn't joined to a second hospital.
    expect((await call("naresh", `/api/places/hospital/${PASAY_HOSPITAL}/join`, { customerId: ours })).status).toBe(409);
    expect((await call("sarla", `/api/places/hospital/${PASAY_HOSPITAL}/join`, { customerId: other })).status).toBe(200);
    expect(
      (await read<HospitalJoins>("naresh", "/api/places/hospital-joins")).rows.map((one) => [one.code, one.customerId]).sort(),
    ).toEqual([
      [CAVITE_HOSPITAL, ours],
      [PASAY_HOSPITAL, other],
    ].sort());

    // Taken off and joined again: both stay in the history, newest first.
    expect((await call("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: null })).status).toBe(200);
    expect((await read<HospitalCard>("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}`)).ours).toBeNull();
    expect((await call("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: ours })).status).toBe(200);
    const history = (await read<HospitalCard>("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}`)).history;
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ customer: "De la Cruz Maternity", by: "Naresh", endedAt: null });
    expect(history[1]).toMatchObject({ by: "Vanessa", endedBy: "Naresh" });
  });

  it("shows who sold a hospital in Zoho before this CRM, and the map's colours (30 Nov)", async () => {
    // De Los Santos Medical Center: sold by Javed's RX | E. RODRIGUEZ (Eloisa Villanda).
    const card = await read<HospitalCard>("naresh", "/api/places/hospital/3191");
    expect(card.before?.sellers).toEqual(
      expect.arrayContaining([expect.objectContaining({ seller: "RX | E. RODRIGUEZ", business: "Prescription Business", person: "Eloisa Villanda" })]),
    );
    expect(card.before?.invoices).toBeGreaterThan(0);
    // A hospital that never bought there has none.
    expect((await read<HospitalCard>("naresh", `/api/places/hospital/${PASAY_HOSPITAL}`)).before).toBeNull();
    const joins = await read<HospitalJoins>("naresh", "/api/places/hospital-joins");
    expect(joins.before.length).toBeGreaterThan(150);
    expect(joins.before.every((one) => !("total" in one))).toBe(true);
  });

  it("shows how our customer buys: 12 months' sales without VAT, invoices, the last one, not paid yet", async () => {
    const [rep] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' where p.email = 'ryan@2mg.test' limit 1`,
    );
    const [pill] = await rows<{ id: number }>(
      db,
      sql`insert into medicine (name, strength, sku, rx, vat) values ('Map Test Pill', '5 mg', 'MAP-TEST-1', false, 'vat12') returning id::int as id`,
    );
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, order_type, submitted_at)
        values ('2MG-MAP-1', ${ours}, ${rep?.id}, ${rep?.id}, ${rep?.seat}, 'completed', 'cod', 112000, 'Hospital order', 'no_po', now())
        returning id::int as id`,
    );
    // 10 pieces at 112.00 with VAT: 1,000.00 without.
    await db.execute(
      sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price) values (${order?.id}, ${pill?.id}, 10, 'list', 11200, 11200)`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
        values ('INV-MAP-1', ${order?.id}, ${ours}, '2mg', 'cod', (now() at time zone 'Asia/Manila')::date, (now() at time zone 'Asia/Manila')::date + 30,
          112000, 40000, 'open', ${rep?.id})`,
    );
    const card = await read<HospitalCard>("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}`);
    expect(card.ours).toMatchObject({ sold12: 100000, invoices12: 1, owed: 72000 });
    expect(card.ours?.lastInvoice).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
