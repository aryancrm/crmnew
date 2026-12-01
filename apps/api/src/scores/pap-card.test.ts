// PAP's score card counts her own work (Aryan, 29 Nov: "Fhaye's score needs another measure: how
// many"). PAP brings orders by a guarantee letter and those orders are credited to the seller who
// sent the patient, so sales, days with an invoice and cancellations never measured her: her card is
// her cases' steps this month, as counts, interim until HR publishes PAP's card.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedPapRep } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { MyScore } from "../types";
import { PAP, scoreOf } from "./recipes";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

/** A patient's order, placed `daysAgo` days ago (credited to the seller, raised by PAP). */
const order = async (customer: number, daysAgo: number, status = "pending_approval") =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, payment_days, total, submitted_at, order_type)
        values (${customer}, ${ids.ryan}, ${ids.paula}, ${status}, 'days', 60, 100000,
          (${addDays(todayManila(), -daysAgo)}::date + time '10:00') at time zone 'Asia/Manila', 'gl')
        returning id::int as id`,
    )
  )[0]?.id as number;

/** A guarantee-letter case at PAP. */
const letterCase = async (x: { customer: number; to: number; order?: number | null; letterOn?: string | null; claimOn?: string | null }) =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into lead (source, name, customer_id, road, agency, desk, assigned_to, order_id, gl_letter_on, claim_sent_on, created_by)
        values ('referral', 'PAP Card Case', ${x.customer}, 'gl', 'pcso', 'pap', ${x.to}, ${x.order ?? null}, ${x.letterOn ?? null}::date,
          ${x.claimOn ?? null}::date, ${x.to})
        returning id::int as id`,
    )
  )[0]?.id as number;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["paula", "ryan", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status, name).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    const [found] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = ${`${name}@2mg.test`}`);
    ids[name] = found?.id as number;
  }
  const today = todayManila();
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into customer (name, kind, city, added_by) values ('PAP Card Patient', 'patient', 'Manila', ${ids.ryan}) returning id::int as id`,
  );
  const patient = made?.id as number;
  // Her letter in today, its order placed today, its claim sent today.
  await letterCase({ customer: patient, to: ids.paula as number, order: await order(patient, 0), letterOn: today, claimOn: today });
  // A case she wrote on today, nothing else yet.
  const noted = await letterCase({ customer: patient, to: ids.paula as number });
  await db.execute(sql`insert into lead_event (lead_id, kind, message, by_person) values (${noted}, 'note', 'Called the patient.', ${ids.paula})`);
  // An order of 40 days ago (last month) whose agency paid today, recorded by Finance.
  const old = await order(patient, 40, "completed");
  await letterCase({ customer: patient, to: ids.paula as number, order: old });
  const [invoice] = await rows<{ id: number }>(
    db,
    sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, by_person)
      values ('INV-PAP-CARD', ${old}, ${patient}, '2mg', 'days', ${addDays(today, -39)}::date, ${addDays(today, 21)}::date, 100000, 100000, ${ids.admin})
      returning id::int as id`,
  );
  await db.execute(
    sql`insert into payment (invoice_id, customer_id, amount, method, paid_on, by_person, payer)
      values (${invoice?.id}, ${patient}, 100000, 'bank', ${today}::date, ${ids.admin}, 'agency')`,
  );
  // An order placed today, then cancelled: not placed work.
  await letterCase({ customer: patient, to: ids.paula as number, order: await order(patient, 0, "cancelled") });
  // Another officer's case: not hers.
  await letterCase({ customer: patient, to: ids.ryan as number, letterOn: today, claimOn: today });
});

describe("PAP's own card (29 Nov)", () => {
  it("counts her cases' steps, five counts on equal interim weights", () => {
    expect(PAP.source).toMatch(/Interim/);
    expect(PAP.kpis.map((kpi) => kpi.key)).toEqual(["cases", "pap", "orders", "claims", "paid"]);
    expect(PAP.kpis.every((kpi) => kpi.unit === "count" && kpi.weight === 20)).toBe(true);
    // Never her sales, days with an invoice or cancellations: her orders are the seller's.
    expect(PAP.kpis.some((kpi) => ["ist", "nzsd", "ocr"].includes(kpi.key))).toBe(false);
    expect(scoreOf(PAP, { cases: 20, pap: 10, orders: 10, claims: 10, paid: 10 })).toMatchObject({ total: 100, max: 100 });
    expect(scoreOf(PAP, { cases: 6, pap: 3, orders: 1, claims: 0, paid: 6 }).kpis.map((kpi) => kpi.points)).toEqual([12, 12, 6, 0, 16]);
  });

  it("her card from the data: cases worked, letters, letter orders, claims sent and paid this month", async () => {
    const mine = await read<MyScore>("paula", "/api/scores");
    expect(mine.card?.recipe).toBe("pap");
    const value = (key: string) => mine.card?.kpis.find((kpi) => kpi.key === key);
    expect(mine.card?.kpis.map((kpi) => [kpi.key, kpi.value])).toEqual([
      ["cases", 2],
      ["pap", 1],
      ["orders", 1],
      ["claims", 1],
      ["paid", 1],
    ]);
    expect(value("cases")?.note).toBe("2 cases worked this month");
    expect(value("pap")?.note).toBe("1 guarantee letter received");
    expect(value("orders")?.note).toBe("1 letter order placed");
    expect(value("claims")?.note).toBe("1 claim sent to the agency");
    expect(value("paid")?.note).toBe("1 claim paid by the agency");
  });
});
