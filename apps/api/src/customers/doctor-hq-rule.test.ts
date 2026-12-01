// The HQ is the base (Aryan, 30 Nov 2026): every order through a doctor (his clinic buying, or a
// patient he sent) counts for the person who holds his HQ's seat, whichever MedRep takes it. A
// doctor in two HQs counts, order by order, for the HQ he sat in: the one the order names, else the
// placer's when it is one of his, else his own. The Online desk keeps its own sales.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { Catalogue, DoctorHq, RxDoctorList } from "../types";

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
const ok = async <T = { id: number }>(who: string, path: string, body?: unknown) => {
  const response = await call(who, path, body);
  const text = await response.text();
  expect(response.status, `${who} ${path}: ${text}`).toBe(200);
  return JSON.parse(text) as T;
};
type Rep = { id: number; seat: number; area: number };
const repOf = async (email: string) =>
  (
    await rows<Rep>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = ${email} and s.area_id is not null order by h.starts_on desc limit 1`,
    )
  )[0] as Rep;
const seatOf = async (orderId: number) =>
  (await rows<{ seat: number; hq: string | null; area: number | null; whose: number; placedBy: number; covered: boolean; lead: number | null }>(
    db,
    sql`select seat_id::int as seat, headquarter as hq, doctor_area_id::int as area, medrep_id::int as whose, raised_by::int as "placedBy",
        covered, cover_lead_id::int as lead from sales_order where id = ${orderId}`,
  ))[0];

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "ryan", "admin", "sarla", "jane", "daniel"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the doctor's HQ counts every order through him (30 Nov)", () => {
  it("credits his HQ's seat whoever takes it, the HQ he sat in when he has two, never the Online desk's", async () => {
    const joy = await repOf("joy@2mg.test");
    const ryan = await repOf("ryan@2mg.test");
    expect(joy.area).not.toBe(ryan.area);
    const add = async (name: string, kind: string, area: number) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by, licence_no) values (${name}, ${kind}, 'Cebu City', ${area}, ${joy.id},
            ${kind === "doctor" ? "8765432" : null}) returning id::int as id`,
        )
      )[0]?.id as number;
    const doctor = await add("Dr. Hq Rule", "doctor", joy.area);
    const patient = await add("Hq Rule Patient", "patient", ryan.area);
    const catalogue = await ok<Catalogue>("sarla", "/api/inventory/medicines");
    const medicine =
      catalogue.rows.find((row) => row.prices.patient !== undefined && row.total >= 50) ??
      catalogue.rows.find((row) => row.prices.hospital !== undefined && row.total >= 50);
    expect(medicine, `${catalogue.rows.length} medicines`).toBeTruthy();
    const items = [{ medicineId: medicine?.id, qty: 1, priceKind: medicine?.prices.patient !== undefined ? "patient" : "hospital" }];
    const referral = (who: string, extra: Record<string, unknown> = {}) =>
      call(who, "/api/orders", {
        customerId: patient,
        items,
        source: "Patient order referred by doctor",
        doctorId: doctor,
        noRxReason: "Test",
        ...extra,
      });

    // Ryan (another HQ) takes a patient Joy's doctor sent: Joy's HQ's sale.
    const first = await referral("ryan");
    const one = (await first.json()) as { id: number };
    expect(first.status, JSON.stringify(one)).toBe(200);
    // The order is Joy's (whose order it is), Ryan placed it and still sees it in his list.
    expect(await seatOf(one.id)).toMatchObject({ seat: joy.seat, area: joy.area, whose: joy.id, placedBy: ryan.id, covered: false });
    const ryansList = await ok<{ cards: { id: number }[] }>("ryan", "/api/orders/mine?stage=all");
    expect(ryansList.cards.some((card) => card.id === one.id)).toBe(true);
    const joysList = await ok<{ cards: { id: number }[] }>("joy", "/api/orders/mine?stage=all");
    expect(joysList.cards.some((card) => card.id === one.id)).toBe(true);
    // His clinic buying through Ryan too: Joy's.
    const [clinic] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, status, payment_terms, total, source, order_type, submitted_at)
        values ('2MG-HQ-CLINIC', ${doctor}, ${ryan.id}, ${ryan.id}, 'pending_approval', 'cod', 1000, 'Doctor order', 'no_po', now()) returning id::int as id`,
    );
    expect((await seatOf(clinic?.id as number))?.seat).toBe(joy.seat);

    // Only Management gives him another HQ (the Admin only through an account, PLAN 35).
    expect((await call("joy", `/api/customers/${doctor}/hqs`, { areaId: ryan.area, on: true })).status).toBe(403);
    expect((await call("admin", `/api/customers/${doctor}/hqs`, { areaId: ryan.area, on: true })).status).toBe(403);
    const given = await ok<{ hqs: DoctorHq[] }>("sarla", `/api/customers/${doctor}/hqs`, { areaId: ryan.area, on: true });
    expect(given.hqs.map((one) => [one.areaId, one.own])).toEqual([
      [joy.area, true],
      [ryan.area, false],
    ]);
    expect((await ok<{ hqs: DoctorHq[] }>("joy", `/api/customers/${doctor}/hqs`)).hqs).toHaveLength(2);

    // Now he sits in Ryan's HQ too: Ryan's order counts for his own HQ (the placer's, one of his);
    // naming Joy's HQ (where he saw the patient) makes it Joy's; an HQ that isn't his is refused.
    const two = (await (await referral("ryan")).json()) as { id: number };
    expect(await seatOf(two.id)).toMatchObject({ seat: ryan.seat, area: ryan.area, whose: ryan.id });
    const three = (await (await referral("ryan", { doctorAreaId: joy.area })).json()) as { id: number };
    expect((await seatOf(three.id))?.seat).toBe(joy.seat);
    const [elsewhere] = await rows<{ id: number }>(
      db,
      sql`select a.id::int as id from area a join seat s on s.area_id = a.id and s.active where a.id not in (${joy.area}, ${ryan.area}) limit 1`,
    );
    expect((await referral("ryan", { doctorAreaId: elsewhere?.id })).status).toBe(400);

    // Taken off his second HQ: back to his own.
    await ok("sarla", `/api/customers/${doctor}/hqs`, { areaId: ryan.area, on: false });
    const four = (await (await referral("ryan")).json()) as { id: number };
    expect((await seatOf(four.id))?.seat).toBe(joy.seat);

    // Joy's seat left empty: the sale stays on her HQ's seat, for the lead above it, never Ryan's.
    await db.execute(sql`update seat_holder set ends_on = (now() at time zone 'Asia/Manila')::date - 1 where seat_id = ${joy.seat} and kind = 'holder'`);
    const [boss] = await rows<{ id: number | null }>(db, sql`select boss_id::int as id from seat where id = ${joy.seat}`);
    const five = (await (await referral("ryan")).json()) as { id: number };
    expect(await seatOf(five.id)).toMatchObject({ seat: joy.seat, whose: ryan.id, covered: true, lead: boss?.id ?? null });

    // The Online desk keeps its own sale of a patient the doctor sent.
    const [jane] = await rows<{ id: number; seat: number | null }>(
      db,
      sql`select p.id::int as id, (select h.seat_id::int from seat_holder h where h.person_id = p.id and h.kind = 'holder' and h.ends_on is null limit 1) as seat
        from person p where p.email = 'jane@2mg.test'`,
    );
    const [online] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
        values ('2MG-HQ-ONLINE', ${patient}, ${jane?.id}, ${jane?.id}, 'pending_approval', 'cod', 1000, 'Patient order referred by doctor', ${doctor}, 'patient', now())
        returning id::int as id`,
    );
    expect((await seatOf(online?.id as number))?.seat).not.toBe(joy.seat);
  });

  it("gives a lead the Directory's Doctors: every doctor of his teams' HQs, with who works each today (30 Nov)", async () => {
    const ryan = await repOf("ryan@2mg.test");
    const [joy] = await rows<{ id: number; area: number }>(
      db,
      sql`select p.id::int as id, s.area_id::int as area from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        join seat s on s.id = h.seat_id where p.email = 'joy@2mg.test' and s.area_id is not null order by h.starts_on desc limit 1`,
    );
    if (!joy) throw new Error("no Joy");
    const [mine] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, area_id, added_by, licence_no) values ('Dr. Directory Ryan', 'doctor', 'Pasay', ${ryan.area}, ${ryan.id}, '5550001')
        returning id::int as id`,
    );
    const [theirs] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, area_id, added_by, licence_no) values ('Dr. Directory Joy', 'doctor', 'Cebu City', ${joy.area}, ${joy.id}, '5550002')
        returning id::int as id`,
    );
    const list = await ok<RxDoctorList>("daniel", "/api/rx/doctors/list");
    const bar = list.doctors.find((one) => one.customerId === mine?.id);
    // No order yet, still on his Directory, with his HQ and who works it today.
    expect(bar?.hqs).toEqual([{ hq: expect.any(String), holder: "Ryan", own: true }]);
    expect(bar?.yearPatients).toBe(0);
    expect(list.keepsList).toBe(false);
    // Another team's doctor is not his ("only their own").
    expect(list.doctors.some((one) => one.customerId === theirs?.id)).toBe(false);
    // A Hospital MedRep's own list is still the Rx CHCs' only.
    expect((await call("ryan", "/api/rx/doctors/list")).status).toBe(403);
  });
});
