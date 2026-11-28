// Migration 0174 (Aryan, 29 Nov: "Yes"): the customers a team lead or a head added himself before the
// own-line rule (28 Nov) move into his own line, in no HQ, as the ones he adds now do. Run on a
// database made before it: only what is surely his own moves; a customer a MedRep sells to, visits
// or names on an order never moves, nor one put in an HQ by hand, nor one with Zoho's history.

import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { CustomerList, Me, SeatCustomers } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, number> = {};
const seats: Record<string, number> = {};
const areas: Record<string, number> = {};

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

/** A customer as it stood before the rule: added by `by`, in the HQ given (or none). */
const customer = async (name: string, kind: string, city: string, by: number, area: number | null) =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by, area_id) values (${name}, ${kind}, ${city}, ${by}, ${area}) returning id::int as id`,
    )
  )[0]?.id as number;

/** An order of this CRM: sold by `medrep`, placed by `by`, counted on `seat`. */
const order = async (o: { customer: number; medrep: number; by: number; seat: number | null; status?: string; doctor?: number | null }) =>
  db.execute(
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, doctor_id)
      values (${o.customer}, ${o.medrep}, ${o.by}, ${o.seat}, ${o.status ?? "pending_approval"}, 'cod', 50000, ${o.doctor ?? null})`,
  );

/** Migration 0174, statement by statement, as the API runs it on start. */
const runMigration = async () => {
  const file = readFileSync(new URL("../../migrations/0174_own_line_customers.sql", import.meta.url), "utf8");
  for (const statement of file.split("--> statement-breakpoint").map((one) => one.trim()).filter(Boolean))
    // The repository's own migration file, run as db/migrate.ts runs it (never a value from outside).
    await db.execute(sql.raw(statement)); // nosemgrep
};

const hqOf = async (id: number) =>
  (await rows<{ area: number | null }>(db, sql`select area_id::int as area from customer where id = ${id}`))[0]?.area ?? null;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "joy", "mia", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me.id;
    const [held] = await rows<{ seat: number; area: number | null }>(
      db,
      sql`select h.seat_id::int as seat, s.area_id::int as area from seat_holder h join seat s on s.id = h.seat_id
        where h.person_id = ${people[name]} and h.kind = 'holder' and h.ends_on is null order by h.starts_on desc limit 1`,
    );
    if (held) {
      seats[name] = held.seat;
      if (held.area) areas[name] = held.area;
    }
  }
});

describe("migration 0174: a lead's or head's own customers move into his own line", () => {
  it("moves only what is surely his own; never a customer a MedRep works", async () => {
    // Who is who: Rosa heads the Prescription business and Lara coaches MD Telesales, each from a
    // lead seat with no HQ; Joy works the HQ RX | Cebu (its towns: Cebu City, Mandaue, Lapu-Lapu),
    // Mia HOS | Makati; Sarla is Management.
    const roles = await rows<{ id: number; role: string }>(db, sql`select id::int as id, role from person where id in (${people.rosa}, ${people.lara}, ${people.joy})`);
    expect(Object.fromEntries(roles.map((one) => [one.id, one.role]))).toEqual({
      [people.rosa as number]: "manager",
      [people.lara as number]: "team_lead",
      [people.joy as number]: "medrep",
    });
    const leadSeats = await rows<{ lead: boolean; area: number | null }>(
      db,
      sql`select lead, area_id::int as area from seat where id in (${seats.rosa}, ${seats.lara})`,
    );
    expect(leadSeats).toEqual([
      { lead: true, area: null },
      { lead: true, area: null },
    ]);
    const cebu = areas.joy as number;
    const makati = areas.mia as number;
    expect((await rows<{ cities: string[] }>(db, sql`select cities from area where id = ${cebu}`))[0]?.cities).toContain("Cebu City");

    const rosa = people.rosa as number;
    const joy = people.joy as number;
    // Moves: added by the head, in an HQ by its town, ordered only by him from his own seat.
    const own = await customer("Dr. Rosa Own", "doctor", "Cebu City", rosa, cebu);
    await order({ customer: own, medrep: rosa, by: rosa, seat: seats.rosa as number, status: "completed" });
    // Moves: a team lead's patient in an HQ by its town, nothing ordered yet; his own visit is his.
    const laraPatient = await customer("Lara Own Patient", "patient", "mandaue", people.lara as number, cebu);
    await db.execute(sql`insert into visit (person_id, customer_id, day, made_by) values (${people.lara}, ${laraPatient}, ${todayManila()}::date, ${people.lara})`);
    // Stays: a MedRep sold to him (even a cancelled order counts as hers).
    const sold = await customer("Dr. Rosa Shared", "doctor", "Cebu City", rosa, cebu);
    await order({ customer: sold, medrep: joy, by: joy, seat: seats.joy as number });
    const cancelled = await customer("Dr. Rosa Tried", "doctor", "Cebu City", rosa, cebu);
    await order({ customer: cancelled, medrep: joy, by: joy, seat: seats.joy as number, status: "cancelled" });
    // Stays: a MedRep's order names him as the doctor who sent the patient.
    const referrer = await customer("Dr. Rosa Referrer", "doctor", "Cebu City", rosa, cebu);
    const patient = await customer("Joy Referred Patient", "patient", "Cebu City", joy, cebu);
    await order({ customer: patient, medrep: joy, by: joy, seat: seats.joy as number, doctor: referrer });
    // Stays: a MedRep visits him.
    const visited = await customer("Dr. Rosa Visited", "doctor", "Cebu City", rosa, cebu);
    await db.execute(sql`insert into visit (person_id, seat_id, customer_id, day, made_by) values (${joy}, ${seats.joy}, ${visited}, ${todayManila()}::date, ${joy})`);
    // Stays: on a MedRep's doctors' list.
    const listed = await customer("Dr. Rosa Listed", "doctor", "Cebu City", rosa, cebu);
    await db.execute(sql`insert into doctor_list (seat_id, customer_id, tier, set_by) values (${seats.joy}, ${listed}, 1, ${joy})`);
    // Stays: placed for him by Management (an order placed by someone else).
    const placedForHim = await customer("Dr. Rosa Placed For", "doctor", "Cebu City", rosa, cebu);
    await order({ customer: placedForHim, medrep: rosa, by: people.sarla as number, seat: seats.rosa as number });
    // Stays: Zoho's history.
    const zoho = await customer("Dr. Rosa Zoho", "doctor", "Cebu City", rosa, cebu);
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total) values ('mig-0174', 'SO-MIG-0174', ${zoho}, ${todayManila()}::date, 'closed', 100000)`,
    );
    // Stays: put by hand in an HQ whose towns don't name its city.
    const byHand = await customer("Rosa Hand Placed Hospital", "hospital", "Cebu City", rosa, makati);
    // Stays: added by the MedRep herself.
    const joys = await customer("Dr. Joy Own", "doctor", "Cebu City", joy, cebu);
    // Stays where it is: already his own line.
    const already = await customer("Rosa Already Own", "patient", "Cebu City", rosa, null);

    const before = await rows<{ id: number; area: number | null }>(db, sql`select id::int as id, area_id::int as area from customer order by id`);
    await runMigration();

    expect(await hqOf(own)).toBeNull();
    expect(await hqOf(laraPatient)).toBeNull();
    for (const kept of [sold, cancelled, referrer, patient, visited, listed, placedForHim, zoho, joys]) expect(await hqOf(kept)).toBe(cebu);
    expect(await hqOf(byHand)).toBe(makati);
    expect(await hqOf(already)).toBeNull();
    // Nothing else in the database moved.
    const after = await rows<{ id: number; area: number | null }>(db, sql`select id::int as id, area_id::int as area from customer order by id`);
    const changed = after.filter((one, n) => one.area !== before[n]?.area).map((one) => one.id);
    expect(changed.sort()).toEqual([own, laraPatient].sort());
    // Its order kept its seat: the head's own line counts it as before.
    expect((await rows<{ seat: number }>(db, sql`select seat_id::int as seat from sales_order where customer_id = ${own}`))[0]?.seat).toBe(seats.rosa);

    // Run again: nothing more moves.
    await runMigration();
    const again = await rows<{ id: number; area: number | null }>(db, sql`select id::int as id, area_id::int as area from customer order by id`);
    expect(again).toEqual(after);

    // His own page lists it with his own customers; the HQ's MedRep no longer has it, and keeps
    // the one she sells to.
    const mine = await read<SeatCustomers>("rosa", `/api/team/seat/${seats.rosa}/customers`);
    expect(mine.rows.map((one) => one.id)).toContain(own);
    const hers = await read<CustomerList>("joy", "/api/customers?q=Dr.%20Rosa");
    const hersIds = hers.rows.map((one) => one.id);
    expect(hersIds).not.toContain(own);
    expect(hersIds).toContain(sold);
  });
});
