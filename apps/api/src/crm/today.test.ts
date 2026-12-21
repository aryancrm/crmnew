import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { crmToday } from "./today";

let db: Database;
let ryan: Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  ryan = { id: who?.id as number, role: "medrep" } as unknown as Me;
});

describe("the CRM's Today (PLAN 49)", () => {
  it("lists the seller's late follow-ups, the calls promised back and the quotations with no answer", async () => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Today Pharmacy', 'drugstore', 'Pasig', ${ryan.id}) returning id::int as id`,
    );
    const id = made?.id as number;
    const before = await crmToday(db, ryan);
    // A follow-up two days late, one next week (not yet).
    await db.execute(
      sql`insert into field_follow_up (person_id, customer_id, due_on, kind, what)
        values (${ryan.id}, ${id}, current_date - 2, 'order', 'Ask for the PO'), (${ryan.id}, ${id}, current_date + 7, 'visit', 'Later')`,
    );
    // A call with "call back yesterday", and none since.
    await db.execute(
      sql`insert into account_call (customer_id, by_person, at, outcome, note, next_on)
        values (${id}, ${ryan.id}, now() - interval '3 days', 'call_back', 'Busy, call tomorrow', current_date - 1)`,
    );
    const now = await crmToday(db, ryan);
    expect(now.followUps.count).toBe(before.followUps.count + 1);
    expect(now.followUps.rows.some((one) => one.customerId === id && one.what === "Ask for the PO")).toBe(true);
    expect(now.followUps.rows.some((one) => one.what === "Later")).toBe(false);
    expect(now.callsBack.rows.find((one) => one.customerId === id)).toMatchObject({ note: "Busy, call tomorrow" });

    // Called again since: no longer waiting.
    await db.execute(sql`insert into account_call (customer_id, by_person, outcome) values (${id}, ${ryan.id}, 'reached')`);
    expect((await crmToday(db, ryan)).callsBack.rows.some((one) => one.customerId === id)).toBe(false);

    await expect(crmToday(db, { ...ryan, role: "finance" } as Me)).rejects.toThrow();
  });
});
