// A doctor's own page shows the patients he sent (Aryan, 29 Nov, decision 8): the referral orders
// naming him as the doctor who sent the patient (a guarantee letter's among them), by his record,
// with the very figures My prescriptions' "Doctor referral" row shows for him (this month, the last
// 12 months, not paid yet). What he bought himself, a cancelled order and a name typed on a Zoho
// order are not among them.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { CustomerPage, MyHqDoctors } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("a doctor's page: the patients he sent (29 Nov, decision 8)", () => {
  it("lists his referral orders with their money, the same figures as My prescriptions' referral row", async () => {
    const [joy] = await rows<{ id: number; seat: number; area: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
    );
    const today = todayManila();
    const add = async (name: string, kind: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by) values (${name}, ${kind}, 'Cebu City', ${joy?.area}, ${joy?.id})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const doctor = await add("Dr. Sent Test", "doctor");
    const first = await add("Sent Patient One", "patient");
    const second = await add("Sent Patient Two", "patient");
    const order = async (code: string, buyer: number, source: string, total: number, extra: { status?: string; type?: string; doctor?: number | null; at?: string } = {}) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
            values (${code}, ${buyer}, ${joy?.id}, ${joy?.id}, ${joy?.seat}, ${extra.status ?? "pending_approval"}, 'cod', ${total}, ${source},
              ${extra.doctor === undefined ? doctor : extra.doctor}, ${extra.type ?? "patient"}, ${extra.at ?? sql`now()`}::timestamptz)
            returning id::int as id`,
        )
      )[0]?.id as number;
    // A patient he sent, waiting for approval (placed, not invoiced yet).
    await order("2MG-SENT-1", first, "Patient order referred by doctor", 7500);
    // A guarantee letter's patient he sent, invoiced and not paid yet.
    const letter = await order("2MG-SENT-2", second, "DSWD", 21559, { status: "ready_for_invoice", type: "gl" });
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, by_person)
        values ('2MG-SI-SENT-2', ${letter}, ${second}, '2mg', 'days', ${today}::date, ${addDays(today, 60)}::date, 21559, 559, ${joy?.id})`,
    );
    // Not among them: what he bought himself, a cancelled referral, a referral 13 months ago (apart),
    // and a Zoho order whose typed doctor is his name (a name is never matched to his record).
    await order("2MG-SENT-OWN", doctor, "Doctor order", 50000, { doctor: null, type: "no_po" });
    await order("2MG-SENT-CANCELLED", first, "Patient order referred by doctor", 9900, { status: "cancelled" });
    await order("2MG-SENT-OLD", first, "Patient order referred by doctor", 4000, { status: "completed", at: `${addDays(today, -400)}T10:00:00+08:00` });
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | SENT TEST', ${joy?.seat})`);
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
        values ('SO-SENT-Z', 'SO-SENT-Z', ${second}, ${today}::date, 'confirmed', 80000, 'RX | SENT TEST', 'Patient order referred by doctor', 'Dr. Sent Test')`,
    );

    const page = await get<CustomerPage>("joy", `/api/customers/${doctor}/page`);
    const sent = page.sent;
    expect(sent).toMatchObject({
      month: today.slice(0, 7),
      thisMonth: { orders: 2, value: 29059 },
      year: { orders: 2, value: 29059, patients: 2 },
      pending: 21000,
      waiting: 7500,
      older: { orders: 1, value: 4000 },
    });
    expect(sent?.orders.map((one) => [one.code, one.patient, one.letter, one.invoiced])).toEqual([
      ["2MG-SENT-2", "Sent Patient Two", true, true],
      ["2MG-SENT-1", "Sent Patient One", false, false],
    ]);
    expect(sent?.hqs).toHaveLength(1);
    expect(sent?.hqs[0]).toMatchObject({ seatId: joy?.seat, orders: 2, value: 29059, thisMonth: 29059 });
    // What he bought stays his own buying.
    expect(page.totals).toMatchObject({ orders: 1, bought: 50000 });

    // One number with My prescriptions' referral row for him (his HQ's list).
    const mine = await get<MyHqDoctors>("joy", "/api/headquarters/mine/doctors");
    const row = mine.referral.find((one) => one.key === `cus:${doctor}`);
    expect(row).toMatchObject({ customerId: doctor, orders: sent?.year.orders, value: sent?.year.value, month: sent?.thisMonth, pending: sent?.pending });
    // The typed name is its own row there, never his.
    expect(mine.referral.find((one) => one.key === "dr. sent test")).toMatchObject({ customerId: null, value: 80000 });

    // A patient he sent through another MedRep's HQ: in no row of Joy's (she reads her own HQ, as
    // her My prescriptions does), on the Admin's page with its own HQ line.
    const [mia] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
        where p.email = 'mia@2mg.test' order by h.starts_on desc limit 1`,
    );
    await db.execute(
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
        values ('2MG-SENT-MIA', ${first}, ${mia?.id}, ${mia?.id}, ${mia?.seat}, 'pending_approval', 'cod', 3300, 'Patient order referred by doctor', ${doctor}, 'patient', now())`,
    );
    expect((await get<CustomerPage>("joy", `/api/customers/${doctor}/page`)).sent?.year).toEqual(sent?.year);
    const whole = (await get<CustomerPage>("admin", `/api/customers/${doctor}/page`)).sent;
    expect(whole?.year).toMatchObject({ orders: 3, value: 32359 });
    expect(whole?.hqs.map((one) => [one.seatId, one.value])).toEqual([
      [joy?.seat, 29059],
      [mia?.seat, 3300],
    ]);

    // A patient's page has no such part.
    expect((await get<CustomerPage>("joy", `/api/customers/${first}/page`)).sent).toBeNull();
  });
});
