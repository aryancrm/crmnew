// Migration 0176 (the full check, 29 Nov 2026, the Online desk's walks): a medicine said once in
// SQL as on every screen, the quotations saved with the strength said twice, and the patients a
// case filed "Pays in advance" whatever they paid. Run again on a database made before it: only
// what is certain changes.

import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { medicineLabel as screenLabel } from "../../../web/src/inventory/names";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { medicineLabel } from "../inventory/rules";
import { seedDemo } from "../seed";

let db: Database;
let jane = 0;
let ryan = 0;

/** Migration 0176, statement by statement, as the API runs it on start. */
const runMigration = async () => {
  const file = readFileSync(new URL("../../migrations/0176_case_patients_and_medicine_label.sql", import.meta.url), "utf8");
  for (const statement of file.split("--> statement-breakpoint").map((one) => one.trim()).filter(Boolean))
    // The repository's own migration file, run as db/migrate.ts runs it (never a value from outside).
    await db.execute(sql.raw(statement)); // nosemgrep
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const people = await rows<{ id: number; name: string }>(db, sql`select id::int as id, name from person where name in ('Jane', 'Ryan')`);
  jane = people.find((one) => one.name === "Jane")?.id as number;
  ryan = people.find((one) => one.name === "Ryan")?.id as number;
});

describe("a medicine's name with its strength, said once (the full check: \"AnnaGet 1mg 1mg\")", () => {
  const cases: [string, string | null, string][] = [
    ["AnnaGet 1mg", "1mg", "AnnaGet 1mg"],
    ["AnnaGet 1 mg", "1mg", "AnnaGet 1 mg"],
    ["AnnaGet 1MG", "1 mg", "AnnaGet 1MG"],
    ["AzaGet 200", "200mg", "AzaGet 200mg"],
    ["zinacef 500mg", "500mg", "zinacef 500mg"],
    ["AmloGet", "5 mg", "AmloGet 5 mg"],
    ["AmloGet", null, "AmloGet"],
    ["ADFLU-50", "", "ADFLU-50"],
    ["  Letrozole  ", " 2.5 mg ", "Letrozole 2.5 mg"],
    // Its own words anywhere in the name; never a part of another number.
    ["AnnaGet 1mg tablet", "1mg", "AnnaGet 1mg tablet"],
    ["AnnaGet 1 mg tab", "1mg", "AnnaGet 1 mg tab"],
    ["AmloGet 15mg tab", "5mg", "AmloGet 15mg tab 5mg"],
    ["Capecitabine 500", "500 mg/tab", "Capecitabine 500 mg/tab"],
    ["Insulin (vial)", "100 IU/mL", "Insulin (vial) 100 IU/mL"],
  ];

  it("the API's, the screens' and the database's labels are one", async () => {
    for (const [name, strength, label] of cases) {
      expect(medicineLabel(name, strength), `${name} + ${strength}`).toBe(label);
      expect(screenLabel(name, strength), `screens: ${name} + ${strength}`).toBe(label);
      const [found] = await rows<{ label: string }>(db, sql`select medicine_label(${name}, ${strength}) as label`);
      expect(found?.label, `database: ${name} + ${strength}`).toBe(label);
    }
    // No medicine (a left join with none): null, as the old joining gave, so a list's coalesce to
    // the line's own words still works.
    const [none] = await rows<{ label: string | null; fallback: string }>(
      db,
      sql`select medicine_label(null, '1mg') as label, coalesce(medicine_label(null, null), 'Item typed in Zoho') as fallback`,
    );
    expect(none).toEqual({ label: null, fallback: "Item typed in Zoho" });
  });

  it("a quotation being worked says each medicine once; one already said right stays", async () => {
    const [doubled] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('AnnaGet 1mg', '1mg') returning id::int as id`);
    const [plain] = await rows<{ id: number }>(db, sql`insert into medicine (name, strength) values ('AmloGet', '5 mg') returning id::int as id`);
    const line = (medicineId: number, medicine: string) => ({ medicineId, medicine, qty: 30, packSize: 30, listPrice: 1000, unitPrice: 1000, reason: null, vat: "exempt", rx: true });
    const lines = [line(doubled?.id as number, "AnnaGet 1mg 1mg"), line(plain?.id as number, "AmloGet 5 mg")];
    const [lead] = await rows<{ id: number }>(
      db,
      sql`insert into lead (source, name, desk, created_by, quote_lines) values ('phone', 'Quoted Patient', 'online', ${jane}, ${JSON.stringify(lines)}::jsonb)
        returning id::int as id`,
    );
    await runMigration();
    const [after] = await rows<{ lines: { medicine: string; qty: number }[] }>(db, sql`select quote_lines as lines from lead where id = ${lead?.id}`);
    expect(after?.lines.map((one) => one.medicine)).toEqual(["AnnaGet 1mg", "AmloGet 5 mg"]);
    expect(after?.lines.map((one) => one.qty)).toEqual([30, 30]);
  });
});

describe("patients a case filed \"Pays in advance\" (the full check, I1b #11, I3 #12)", () => {
  /** A patient as a case filed them before 29 Nov: "in advance", with the case's line saying so. */
  const fromCase = async (name: string, by = jane) => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (kind, name, phone, payment_terms, review, added_by) values ('patient', ${name}, '0917 000 1111', 'advance', 'to_review', ${by})
        returning id::int as id`,
    );
    const [lead] = await rows<{ id: number }>(
      db,
      sql`insert into lead (source, name, desk, created_by, customer_id) values ('messenger', ${name}, 'online', ${by}, ${made?.id}) returning id::int as id`,
    );
    await db.execute(
      sql`insert into lead_event (lead_id, kind, message, by_person) values (${lead?.id}, 'status', ${`${name} added as a customer.`}, ${by})`,
    );
    return made?.id as number;
  };
  /** A patient added by hand (no case made them). */
  const byHand = async (name: string) =>
    (
      await rows<{ id: number }>(
        db,
        sql`insert into customer (kind, name, payment_terms, added_by) values ('patient', ${name}, 'advance', ${ryan}) returning id::int as id`,
      )
    )[0]?.id as number;
  const order = (customer: number, terms: "advance" | "cod" | "days", days: number | null = null, status = "completed") =>
    db.execute(
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, payment_days, total)
        values (${customer}, ${jane}, ${jane}, ${status}, ${terms}, ${days}, 50000)`,
    );
  const filed = async (id: number) =>
    (await rows<{ terms: string; days: number | null }>(db, sql`select payment_terms as terms, payment_days::int as days from customer where id = ${id}`))[0];

  it("files each as their orders are paid, only where it is certain", async () => {
    // Paid cash on delivery (Ana Cruz, I3 Rachelle Order Patient): cash on delivery.
    const cod = await fromCase("Ana Cruz Test");
    await order(cod, "cod");
    await order(cod, "cod", null, "cancelled");
    // A guarantee letter's patient (I1 Patient Taft GL): as the letter's order, 60 days.
    const letter = await fromCase("Letter Patient Test");
    await order(letter, "days", 60);
    // Paid in advance: stays.
    const advance = await fromCase("Advance Patient Test");
    await order(advance, "advance");
    // One order on delivery, one in advance: not certain, stays.
    const mixed = await fromCase("Mixed Patient Test");
    await order(mixed, "cod");
    await order(mixed, "advance");
    // One by letter and one on delivery: they disagree, stays.
    const both = await fromCase("Both Patient Test");
    await order(both, "days", 60);
    await order(both, "cod");
    // No order yet: nothing says how they pay, stays.
    const none = await fromCase("No Order Patient Test");
    // Added by hand (no case filed them): stays, whatever their orders.
    const hand = await byHand("Hand Added Patient Test");
    await order(hand, "cod");
    // From Zoho: stays.
    const zoho = await fromCase("Zoho Patient Test");
    await db.execute(sql`update customer set zoho_id = 'zoho-0176-test' where id = ${zoho}`);
    await order(zoho, "cod");
    // The case's line by someone else than who filed them: not surely the case's filing, stays.
    const other = await fromCase("Other Filer Patient Test");
    await db.execute(sql`update customer set added_by = ${ryan} where id = ${other}`);
    await order(other, "cod");

    await runMigration();
    expect(await filed(cod)).toEqual({ terms: "cod", days: null });
    expect(await filed(letter)).toEqual({ terms: "days", days: 60 });
    for (const stays of [advance, mixed, both, none, hand, zoho, other]) expect(await filed(stays)).toEqual({ terms: "advance", days: null });
    // Run again, nothing more changes.
    await runMigration();
    expect(await filed(cod)).toEqual({ terms: "cod", days: null });
    expect(await filed(mixed)).toEqual({ terms: "advance", days: null });
  });
});
