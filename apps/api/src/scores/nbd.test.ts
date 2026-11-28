// My score's NBD (29 Nov, the full check: Mary Jane's "5 of 7 new enquiries ordered" counted Walk Test
// Rosa twice, her refill enquiry too; Rachelle's counted a returning patient of Marwin's as new
// business; "ordered" where only an invoiced first order counts). Decision 7: "New customers" are a
// first order invoiced. NBD now counts each new customer once, by My KPIs' own test, of the month's
// new enquiries (each customer once; an enquiry from someone who ordered before it came isn't new).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { KpiPanel, Me, MyScore } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const seats: Record<string, number> = {};

const read = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} GET ${path}`).toBe(200);
  return (await response.json()) as T;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["kim", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
    const [seat] = await rows<{ id: number }>(
      db,
      sql`select seat_id::int as id from seat_holder where person_id = ${ids[name]} and kind = 'holder' and ends_on is null
        order by starts_on desc limit 1`,
    );
    seats[name] = seat?.id as number;
  }
});

/** The NBD line of Kim's card (MD Telesales: the B2C card), its numbers read from its words. */
const nbdOf = async () => {
  const score = await read<MyScore>("kim", "/api/scores");
  const kpi = score.card?.kpis.find((one) => one.key === "nbd");
  const said = kpi?.note.match(/^(\d+) new customers? \(a first order invoiced\) from (\d+) new enquir(?:y|ies)$/);
  return { card: score.card?.recipe ?? null, note: kpi?.note ?? null, value: kpi?.value ?? null, customers: Number(said?.[1] ?? 0), enquiries: Number(said?.[2] ?? 0) };
};

describe("My score's NBD", () => {
  it("counts each new customer once, a first order invoiced, of the new enquiries; a refill or a returning patient is not new business", async () => {
    const today = todayManila();
    // The day's moments in Manila, in order.
    const at = (clock: string) => sql`((${today}::date + ${clock}::time) at time zone 'Asia/Manila')`;
    const before = await nbdOf();
    const kpisBefore = (await read<KpiPanel>("kim", "/api/kpis/me")).own?.newCustomers ?? 0;

    const patient = async (name: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, added_by) values (${name}, 'patient', 'Quezon City', ${ids.kim}) returning id::int as id`,
        )
      )[0]?.id as number;
    const enquiry = async (name: string, customer: number | null, clock: string, state = "open") =>
      db.execute(
        sql`insert into lead (source, name, created_by, assigned_to, desk, state, lost_reason, customer_id, first_contact_at)
          values ('messenger', ${name}, ${ids.kim}, ${ids.kim}, 'online', ${state}, ${state === "lost" ? "Test" : null}, ${customer}, ${at(clock)})`,
      );
    let invoices = 0;
    const order = async (o: { customer: number; who: "kim" | "ryan"; placed: ReturnType<typeof sql>; status: string; invoicedOn?: string }) => {
      const [made] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, payment_days, total, created_at, submitted_at)
          values (${o.customer}, ${ids[o.who]}, ${ids[o.who]}, ${seats[o.who]}, ${o.status}, 'days', 30, 50000, ${o.placed}, ${o.placed})
          returning id::int as id`,
      );
      if (o.invoicedOn) {
        invoices += 1;
        await db.execute(
          sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
            values (${`INV-NBD-${invoices}`}, ${made?.id}, ${o.customer}, '2mg', 'days', ${o.invoicedOn}::date, ${addDays(o.invoicedOn, 30)}::date, 50000, 'open', ${ids[o.who]})`,
        );
      }
    };

    // A: a new patient's enquiry, her first order invoiced today; then her refill enquiry (Rosa's).
    const a = await patient("NBD New Patient");
    await enquiry("NBD New Patient", a, "00:05");
    await order({ customer: a, who: "kim", placed: at("00:10"), status: "ready_for_dispatch", invoicedOn: today });
    await enquiry("NBD New Patient refill", a, "00:20");
    // B: a returning patient, ordered from a MedRep last month (Marwin's); his enquiry and order now.
    const b = await patient("NBD Returning Patient");
    const lastMonth = addDays(`${today.slice(0, 7)}-01`, -10);
    await order({ customer: b, who: "ryan", placed: sql`((${lastMonth}::date + time '12:00') at time zone 'Asia/Manila')`, status: "completed", invoicedOn: lastMonth });
    await enquiry("NBD Returning Patient", b, "00:30");
    await order({ customer: b, who: "kim", placed: at("00:40"), status: "ready_for_dispatch", invoicedOn: today });
    // C: a new patient who ordered, not invoiced yet: a new enquiry, no new customer yet.
    const c = await patient("NBD Ordered Patient");
    await enquiry("NBD Ordered Patient", c, "00:50");
    await order({ customer: c, who: "kim", placed: at("01:00"), status: "pending_approval" });
    // D: an enquiry lost before anyone was put on file.
    await enquiry("NBD Lost Enquiry", null, "01:05", "lost");
    // E: one new patient who wrote twice before ordering: one new enquiry.
    const e = await patient("NBD Twice Patient");
    await enquiry("NBD Twice Patient", e, "01:10");
    await enquiry("NBD Twice Patient again", e, "01:20");

    const after = await nbdOf();
    expect(after.card).toBe("telesales");
    // Seven enquiries came; the new ones are A, C, D and E (B returned, A's second is her refill).
    expect(after.enquiries - before.enquiries).toBe(4);
    // One new customer: A. B's order is not his first; C's isn't invoiced yet.
    expect(after.customers - before.customers).toBe(1);
    expect(after.value).toBe(Math.round((after.customers / after.enquiries) * 1000) / 10);
    expect(after.note).not.toMatch(/ordered/);
    // The same new customer My KPIs counts (decision 7: one test for "New customers").
    const kpisAfter = (await read<KpiPanel>("kim", "/api/kpis/me")).own?.newCustomers ?? 0;
    expect(kpisAfter - kpisBefore).toBe(1);

    // C's order invoiced: C becomes a new customer too, still one enquiry.
    const [cOrder] = await rows<{ id: number }>(db, sql`select id::int as id from sales_order where customer_id = ${c}`);
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('INV-NBD-C', ${cOrder?.id}, ${c}, '2mg', 'days', ${today}::date, ${addDays(today, 30)}::date, 50000, 'open', ${ids.kim})`,
    );
    const invoiced = await nbdOf();
    expect(invoiced.customers - before.customers).toBe(2);
    expect(invoiced.enquiries).toBe(after.enquiries);
  });
});
