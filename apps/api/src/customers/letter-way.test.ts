// A guarantee letter is one way of paying, like cash on delivery or paid in advance (Aryan, 29 Nov:
// "why do you treat the guarantee letter so separately? It is just one way"). A letter patient's page
// says how he pays as any way is said ("Guarantee letter · PCSO"), never his letter order's fixed
// "60 days"; what he owes is one figure with his letter orders in it, the very figure Collections
// lists for him; each order and invoice row names its way; and a letter's money the agency hasn't
// paid has no fixed day to be late by (the agency pays when it pays).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Collections, CustomerList, CustomerPage } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const p: Record<string, number> = {};
const o: Record<string, number> = {};
let invoices = 0;

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

const patient = async (name: string) =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by, payment_terms, payment_days) values (${name}, 'patient', 'Pasig', ${ids.ryan}, 'days', 60)
        returning id::int as id`,
    )
  )[0]?.id as number;

/** A delivered order with its open invoice, due on a day `dueAgo` days ago. */
const delivered = async (x: { customer: number; terms: "cod" | "days"; type?: string; source?: string | null; total: number; dueAgo: number }) => {
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, payment_days, total, submitted_at, delivered_at, order_type, source)
      values (${x.customer}, ${ids.ryan}, ${ids.ryan}, 'completed', ${x.terms}, ${x.terms === "days" ? 60 : null}, ${x.total},
        now() - interval '120 days', now() - interval '110 days', ${x.type ?? null}, ${x.source ?? null})
      returning id::int as id`,
  );
  invoices += 1;
  await db.execute(
    sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, by_person)
      values (${`INV-LW-${invoices}`}, ${made?.id}, ${x.customer}, '2mg', ${x.terms}, ${addDays(todayManila(), -115)}::date,
        ${addDays(todayManila(), -x.dueAgo)}::date, ${x.total}, ${ids.admin})`,
  );
  return made?.id as number;
};

/** A guarantee-letter case at PAP for a patient: its agency, its order, open or lost. */
const letterCase = async (customer: number, agency: string | null, order: number | null, state: "open" | "lost" = "open") =>
  db.execute(
    sql`insert into lead (source, name, customer_id, road, agency, desk, assigned_to, order_id, state, created_by)
      values ('referral', 'Letter Way Case', ${customer}, 'gl', ${agency}, 'pap', ${ids.ryan}, ${order}, ${state}, ${ids.ryan})`,
  );

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "ryan"]) {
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
  // A patient filed by a PCSO letter case, its letter order delivered 110 days ago (its invoice's
  // "60 days" long past), and a cash-on-delivery order of his own, delivered, 10 days past due.
  p.letter = await patient("Letter Way Patient");
  o.letter = await delivered({ customer: p.letter, terms: "days", type: "gl", total: 2_590_000, dueAgo: 50 });
  await letterCase(p.letter, "pcso", o.letter);
  o.cash = await delivered({ customer: p.letter, terms: "cod", total: 50_000, dueAgo: 10 });
  // A letter order with no agency named anywhere.
  p.unnamed = await patient("Letter Way Unnamed");
  await delivered({ customer: p.unnamed, terms: "days", type: "gl", source: null, total: 100_000, dueAgo: 5 });
  // A letter case lost before any order: not a letter patient.
  p.lost = await patient("Letter Way Lost");
  await letterCase(p.lost, "dswd", null, "lost");
});

describe("a guarantee letter is one way of paying (29 Nov)", () => {
  it("names a letter patient's way as any way is named, the agency after it", async () => {
    const page = await read<CustomerPage>("admin", `/api/customers/${p.letter}/page`);
    expect(page.customer.letter).toBe("Guarantee letter · PCSO");
    expect((await read<CustomerPage>("admin", `/api/customers/${p.unnamed}/page`)).customer.letter).toBe("Guarantee letter");
    // A case lost before any order makes nobody a letter patient: his file's way stands.
    expect((await read<CustomerPage>("admin", `/api/customers/${p.lost}/page`)).customer.letter).toBeNull();
  });

  it("counts his letter order in the one figure he owes, the same Collections lists for him, never late on a fixed day", async () => {
    const page = await read<CustomerPage>("admin", `/api/customers/${p.letter}/page`);
    // One figure: the letter order and his own cash order together.
    expect(page.totals.owed).toBe(2_640_000);
    expect(page.customer.owed).toBe(2_640_000);
    // Only his own cash order is late: the letter's money has no fixed day.
    expect(page.totals.overdue).toBe(50_000);
    expect(page.customer.overdue).toBe(50_000);
    expect(page.customer.overdueDays).toBe(10);
    // The same figure on Collections and on the customers list.
    const collections = await read<Collections>("admin", "/api/my/collections?all=1");
    expect(collections.rows.find((row) => row.customerId === p.letter)?.owed).toBe(page.totals.owed);
    const list = await read<CustomerList>("admin", `/api/customers?kind=patient&q=${encodeURIComponent("Letter Way Patient")}`);
    expect(list.rows.find((row) => row.id === p.letter)).toMatchObject({ owed: page.totals.owed, overdue: 50_000 });
  });

  it("names each order's and invoice's way; the letter's invoice has no due day while the agency hasn't paid", async () => {
    const page = await read<CustomerPage>("admin", `/api/customers/${p.letter}/page`);
    const order = (id: number) => page.orders.find((one) => one.id === id);
    expect(order(o.letter as number)).toMatchObject({ way: "Guarantee letter · PCSO", invoice: { state: { word: "Not paid yet", overdueDays: 0 } } });
    expect(order(o.cash as number)).toMatchObject({ way: "Cash on delivery", invoice: { state: { word: "Overdue by 10 days", overdueDays: 10 } } });
    const invoice = (orderId: number) => page.invoices.find((one) => one.orderId === orderId);
    expect(invoice(o.letter as number)).toMatchObject({ way: "Guarantee letter · PCSO", noDueDay: true, state: { word: "Not paid yet", tone: "info" } });
    expect(invoice(o.cash as number)).toMatchObject({ way: "Cash on delivery", noDueDay: false });
    // Nothing on his page reads a fixed "60 days" for the letter.
    expect(JSON.stringify(page)).not.toMatch(/60 days/);
  });

  it("goes on by the dues' rule once the agency has paid: the rest is his", async () => {
    const [invoice] = await rows<{ id: number }>(db, sql`select id::int as id from invoice where order_id = ${o.letter}`);
    await db.execute(
      sql`insert into payment (invoice_id, customer_id, amount, method, paid_on, by_person, payer)
        values (${invoice?.id}, ${p.letter}, 2000000, 'bank', ${todayManila()}::date, ${ids.admin}, 'agency')`,
    );
    await db.execute(sql`update invoice set paid = 2000000 where id = ${invoice?.id}`);
    const page = await read<CustomerPage>("admin", `/api/customers/${p.letter}/page`);
    expect(page.totals.owed).toBe(640_000);
    expect(page.invoices.find((one) => one.orderId === o.letter)).toMatchObject({ way: "Guarantee letter · PCSO", noDueDay: false });
  });
});
