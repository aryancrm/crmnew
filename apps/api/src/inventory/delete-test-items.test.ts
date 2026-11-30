// Aryan, 29 Nov morning (migration 0177): the test items are deleted, not archived, with their own
// catalogue rows; one that something real points at stays archived; another product with the same
// code or the same name is left as it is.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { seedFixture } from "./fixture";

const MIGRATION = fileURLToPath(new URL("../../migrations/0177_delete_test_items.sql", import.meta.url));
let db: Database;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  await seedFixture(db);
});

/** The migration's statements, run again in one transaction (its working lists live till the end of it). */
async function runMigration() {
  const statements = readFileSync(MIGRATION, "utf8")
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter((part) => part.replace(/^--.*$/gm, "").trim() !== "");
  await db.transaction(async (tx) => {
    for (const statement of statements) await tx.execute(sql.raw(statement));
  });
}

const add = async (name: string, strength: string | null, sku: string | null) =>
  (await rows<{ id: number }>(db, sql`insert into medicine (name, strength, sku, rx) values (${name}, ${strength}, ${sku}, false) returning id::int as id`))[0]
    ?.id as number;
const exists = async (id: number) =>
  (await rows<{ active: boolean }>(db, sql`select active from medicine where id = ${id}`))[0]?.active ?? null;

describe("the test items deleted (29 Nov, migration 0177)", () => {
  it("deletes each test item with its own catalogue rows, keeps one something real points at, leaves look-alikes", async () => {
    const [person] = await rows<{ id: number }>(db, sql`select id::int as id from person order by id limit 1`);
    const [house] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse order by id limit 1`);

    // A test item with prices, another SKU name, a batch with stock: it goes, all of it.
    const plain = await add("Test2", "fsdds", "GM-2672 ( FSDDS ) ( SYRUP )");
    await db.execute(sql`insert into medicine_price (medicine_id, buyer_type, amount) values (${plain}, 'patient', 1000)`);
    await db.execute(sql`insert into medicine_sku (medicine_id, sku) values (${plain}, 'OLD-TEST2')`);
    const [batch] = await rows<{ id: number }>(
      db,
      sql`insert into batch (medicine_id, batch_no, expires_on) values (${plain}, 'T2', '2030-01-01') returning id::int as id`,
    );
    await db.execute(sql`insert into stock (batch_id, warehouse_id, qty) values (${batch?.id}, ${house?.id}, 0)`);
    // One with no code, known by its name alone.
    const noCode = await add("testtrigya", "no code", null);
    // A test item something real points at (someone asked for it): it stays, archived.
    const asked = await add("Testitem", "9", "GM-3858 ( 9 ) ( SYRUP )");
    await db.execute(sql`insert into medicine_request (medicine_id, name, asked_by) values (${asked}, 'Testitem', ${person?.id})`);
    // Look-alikes: the same name under another code, the same code under another name.
    const sameName = await add("Test2", "real", "GM-9999");
    const sameCode = await add("Real Product", "10 mg", "GM-2672 ( OTHER )");

    await runMigration();
    await runMigration(); // again: nothing more changes, nothing fails

    expect(await exists(plain)).toBeNull();
    expect(await exists(noCode)).toBeNull();
    const leftovers = await rows<{ n: number }>(
      db,
      sql`select ((select count(*) from medicine_price where medicine_id = ${plain}) + (select count(*) from medicine_sku where medicine_id = ${plain})
        + (select count(*) from batch where medicine_id = ${plain}) + (select count(*) from stock where batch_id = ${batch?.id}))::int as n`,
    );
    expect(leftovers[0]?.n).toBe(0);
    expect(await exists(asked)).toBe(false);
    expect(await exists(sameName)).toBe(true);
    expect(await exists(sameCode)).toBe(true);
    // The request that points at the kept one is whole.
    const request = await rows<{ medicineId: number }>(db, sql`select medicine_id::int as "medicineId" from medicine_request where name = 'Testitem'`);
    expect(request[0]?.medicineId).toBe(asked);
  });
});
