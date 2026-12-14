// The reorder level that counts (1 Dec, Aryan: "medicine stock can be automated"): the level typed on
// a medicine, else 45 days of what was delivered over the last 90; one rule for the inventory list,
// the medicine's page, the purchase board's "to reorder" and the CEO Home's low count.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { seedFixture } from "./fixture";
import { levelSql, stockStatus } from "./rules";

let db: Database;
beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  await seedFixture(db);
});

const levelOf = async (id: number) =>
  (await rows<{ level: number }>(db, sql`select ${levelSql} as level from medicine m where m.id = ${id}`))[0]?.level ?? null;

describe("the reorder level that counts (1 Dec)", () => {
  it("is the typed level, else 45 days of the last 90 days' deliveries, else none", async () => {
    const [one] = await rows<{ id: number; batch: number; warehouse: number; by: number }>(
      db,
      sql`select m.id::int as id, b.id::int as batch, (select id::int from warehouse order by id limit 1) as warehouse,
          (select id::int from person order by id limit 1) as "by"
        from medicine m join batch b on b.medicine_id = m.id where m.active order by m.id limit 1`,
    );
    expect(one).toBeDefined();
    const id = one?.id as number;
    await db.execute(sql`update medicine set reorder_level = 0 where id = ${id}`);
    await db.execute(sql`delete from stock_move where medicine_id = ${id} and kind = 'deliver'`);
    // Nothing delivered lately: no level, so it is never "low" (only "out" when nothing is left).
    expect(await levelOf(id)).toBe(0);
    // 180 pieces delivered in the last 90 days (2 a day): 45 days of it is 90; a delivery from
    // before the 90 days doesn't count.
    for (const [qty, ago] of [
      [-100, 10],
      [-80, 60],
      [-500, 120],
    ] as const)
      await db.execute(
        sql`insert into stock_move (medicine_id, batch_id, warehouse_id, qty, kind, by_person, at)
          values (${id}, ${one?.batch}, ${one?.warehouse}, ${qty}, 'deliver', ${one?.by}, now() - (${ago} * interval '1 day'))`,
      );
    expect(await levelOf(id)).toBe(90);
    expect(stockStatus(60, 90)).toBe("low");
    expect(stockStatus(200, 90)).not.toBe("low");
    // 200 on the shelf but 150 promised to orders: 50 free is under 90, so it is low (14 Dec).
    expect(stockStatus(200, 90, 50)).toBe("low");
    expect(stockStatus(0, 90, 0)).toBe("out");
    // A level typed on the medicine wins.
    await db.execute(sql`update medicine set reorder_level = 25 where id = ${id}`);
    expect(await levelOf(id)).toBe(25);
  });
});
