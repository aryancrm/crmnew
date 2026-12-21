import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { cleanUp, handCustomers, mergeCustomers } from "./cleanup";
import { customerDetail } from "../customers/service";

let db: Database;
let boss: Me;
let ryan: Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  ryan = { id: who?.id as number, role: "medrep" } as unknown as Me;
  boss = { id: who?.id as number, role: "management" } as unknown as Me;
});

describe("the CRM's clean-up (PLAN 49)", () => {
  it("shows customers that look like one, merges them without deleting, and hands customers to another HQ", async () => {
    const add = async (name: string, phone: string | null) => {
      const [made] = await rows<{ id: number }>(
        db,
        sql`insert into customer (name, kind, city, phone, phone_key, added_by)
          values (${name}, 'drugstore', 'Pasig', ${phone}, ${phone ? phone.slice(-10) : null}, ${ryan.id}) returning id::int as id`,
      );
      return made?.id as number;
    };
    const keep = await add("Clean Pharmacy", "09171234567");
    const dup = await add("CLEAN pharmacy.", null);
    const other = await add("Another Shop", "09171234567");
    await db.execute(sql`insert into account_call (customer_id, by_person, outcome) values (${dup}, ${ryan.id}, 'reached')`);

    const found = await cleanUp(db, boss);
    expect(found.canMerge).toBe(true);
    const byName = found.groups.find((one) => one.why === "name" && one.customers.some((c) => c.id === keep));
    expect(byName?.customers.map((c) => c.id).sort()).toEqual([keep, dup].sort());
    const byPhone = found.groups.find((one) => one.why === "phone" && one.customers.some((c) => c.id === keep));
    expect(byPhone?.customers.map((c) => c.id).sort()).toEqual([keep, other].sort());

    // A MedRep sees the list but can't merge.
    expect((await cleanUp(db, ryan)).canMerge).toBe(false);
    await expect(mergeCustomers(db, ryan, keep, [dup])).rejects.toThrow();

    const done = await mergeCustomers(db, boss, keep, [dup]);
    expect(done.moved).toBeGreaterThanOrEqual(1);
    const [gone] = await rows<{ active: boolean; merged_into: number }>(db, sql`select active, merged_into::int as merged_into from customer where id = ${dup}`);
    expect(gone).toMatchObject({ active: false, merged_into: keep });
    const [calls] = await rows<{ n: number }>(db, sql`select count(*)::int as n from account_call where customer_id = ${keep}`);
    expect(calls?.n).toBe(1);
    expect((await cleanUp(db, boss)).groups.some((one) => one.customers.some((c) => c.id === dup))).toBe(false);
    // Opening the merged one says so and names the one kept (the screen goes there), never "no such customer".
    await expect(customerDetail(db, boss, dup)).rejects.toMatchObject({ code: "merged", field: String(keep) });
    // A customer switched off (not merged) still opens to read, marked so; acting on it is refused.
    await db.execute(sql`update customer set active = false where id = ${keep}`);
    expect((await customerDetail(db, boss, keep, true)).customer.active).toBe(false);
    await expect(customerDetail(db, boss, keep)).rejects.toMatchObject({ code: "not_found" });
    await db.execute(sql`update customer set active = true where id = ${keep}`);
    // Merging it again is refused: it's already merged.
    await expect(mergeCustomers(db, boss, keep, [dup])).rejects.toThrow();

    const [area] = await rows<{ id: number }>(db, sql`select id::int as id from area order by id limit 1`);
    const handed = await handCustomers(db, boss, [keep, other], area?.id as number);
    expect(handed.handed).toBe(2);
    const [moves] = await rows<{ n: number }>(db, sql`select count(*)::int as n from customer_move where why = 'hand' and customer_id in (${keep}, ${other})`);
    expect(moves?.n).toBe(2);
    expect((await handCustomers(db, boss, [keep], area?.id as number)).handed).toBe(0);
  });
});
