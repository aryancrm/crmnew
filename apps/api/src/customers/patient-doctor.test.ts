// Every patient in one list with their doctor (Aryan, 30 Nov: the hub's Clients Directory had every
// patient in one place; ours keeps them under the doctor who sent or dispensed to them, and the list
// says so on each patient): the doctor of their latest order through a doctor, here or in Zoho's
// history, the way it came, and whether a prescription is on file (the hub's "With prescription").

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { CustomerList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
let cookie = "";
const list = async (query: string) => {
  const response = await app.request(`/api/customers?${query}`, { headers: { cookie } });
  expect(response.status).toBe(200);
  return (await response.json()) as CustomerList;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  const response = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "joy@2mg.test", password: PASSWORD }),
  });
  cookie = response.headers.get("set-cookie")?.split(";")[0] as string;
});

describe("each patient's doctor on the list (30 Nov)", () => {
  it("names the doctor and the way, from the latest order or Zoho's history, and finds who has a prescription", async () => {
    const [joy] = await rows<{ id: number; seat: number; area: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
    );
    if (!joy) throw new Error("no Joy");
    const add = async (name: string, kind: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by) values (${name}, ${kind}, 'Cebu City', ${joy.area}, ${joy.id})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const order = (code: string, buyer: number, source: string, doctor: number | null, at: string, status = "pending_approval") =>
      rows<{ id: number }>(
        db,
        sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
          values (${code}, ${buyer}, ${joy.id}, ${joy.id}, ${joy.seat}, ${status}, 'cod', 5000, ${source}, ${doctor}, 'patient', ${at}::timestamptz)
          returning id::int as id`,
      );
    const older = await add("Dr. Pd Older", "doctor");
    const newer = await add("Pd Newer", "doctor");
    const sent = await add("Pd Sent Patient", "patient");
    const zoho = await add("Pd Zoho Patient", "patient");
    const alone = await add("Pd Alone Patient", "patient");
    // Sent first by one doctor, then by another: the latest names him; a cancelled one later still
    // counts for nobody.
    await order("2MG-PD-1", sent, "Patient order referred by doctor", older, "2026-10-02T10:00:00+08:00");
    await order("2MG-PD-2", sent, "Patient order referred by doctor", newer, "2026-11-02T10:00:00+08:00");
    await order("2MG-PD-3", sent, "Patient order referred by doctor", older, "2026-11-20T10:00:00+08:00", "cancelled");
    // A prescription on the patient's papers.
    await db.execute(
      sql`insert into customer_file (customer_id, kind, name, mime, size, data, by_person)
        values (${sent}, 'prescription', 'rx.jpg', 'image/jpeg', 3, ${Buffer.from("abc")}, ${joy.id})`,
    );
    // Zoho's history: the doctor's name as Zoho kept it, and a prescription on one of their orders.
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, source, doctor)
        values ('pd-zoho-1', 'SO-PD1', ${zoho}, '2026-09-10', 'closed', 5000, 'Doctor order', 'Ana Zoho')`,
    );
    const [rxOrder] = await order("2MG-PD-4", zoho, "Walk-in", null, "2026-11-03T10:00:00+08:00");
    await db.execute(
      sql`insert into order_file (order_id, kind, name, mime, size, data, by_person)
        values (${rxOrder?.id}, 'prescription', 'rx.pdf', 'application/pdf', 3, ${Buffer.from("abc")}, ${joy.id})`,
    );

    // A letter order for the Zoho patient: PCSO pays (the Directory's agency, 30 Nov).
    await db.execute(
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, order_type, submitted_at)
        values ('2MG-PD-GL', ${zoho}, ${joy.id}, ${joy.id}, ${joy.seat}, 'pending_approval', 'days', 7000, 'PCSO', 'gl', '2026-11-04T10:00:00+08:00')`,
    );
    const patients = await list("kind=patient&q=pd");
    const row = (id: number) => patients.rows.find((one) => one.id === id);
    expect(row(sent)?.doctor).toEqual({ id: newer, name: "Pd Newer", way: "referral" });
    expect(row(sent)?.rx).toBe(true);
    expect(row(zoho)?.doctor).toEqual({ id: null, name: "Ana Zoho", way: "dispense" });
    expect(row(zoho)?.rx).toBe(true);
    expect(row(alone)?.doctor).toBeNull();
    expect(row(alone)?.rx).toBe(false);
    // The Directory's Patients (30 Nov): 12 months' buying (a cancelled order not), the refill as
    // Patients' refills reads it, the letter's agency.
    expect(row(sent)?.year).toBe(10000);
    expect(row(sent)?.refill).toMatch(/^(ok|soon|due|late|at_risk|lost)$/);
    expect(row(zoho)?.agency).toMatch(/PCSO/);
    expect(row(sent)?.agency).toBeNull();
    expect(row(alone)).toMatchObject({ refill: null, year: 0 });
    // A doctor's row carries neither.
    const doctors = await list("kind=doctor&q=pd");
    expect(doctors.rows.find((one) => one.id === older)).not.toHaveProperty("doctor");

    // The hub's "With prescription": those with one, and those still without.
    expect((await list("q=pd&rx=yes")).rows.map((one) => one.id).sort()).toEqual([sent, zoho].sort());
    expect((await list("q=pd&rx=no")).rows.map((one) => one.id)).toEqual([alone]);
  });
});
