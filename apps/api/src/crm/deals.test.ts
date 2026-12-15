import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { addDeal, changeDeal, closeDeal, dealBoard, reopenDeal, setDealTarget } from "./deals";

let db: Database;
let ryan: Me;
let other: Me;
let boss: Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [r] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  ryan = { id: r?.id as number, role: "medrep" } as unknown as Me;
  const [j] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'jane@2mg.test'`);
  other = { id: j?.id as number, role: "online" } as unknown as Me;
  boss = { id: ryan.id, role: "management" } as unknown as Me;
});

describe("the CRM's deals (PLAN 49)", () => {
  it("follows a deal through its stages to won, keeps it to its seller, and counts it against the target", async () => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Deal Hospital', 'hospital', 'Pasig', ${ryan.id}) returning id::int as id`,
    );
    const customerId = made?.id as number;
    const { id } = await addDeal(db, ryan, { customerId, title: "Formulary listing", amount: 50_000_00, expectedOn: "2020-01-01" });

    let board = await dealBoard(db, ryan);
    const first = board.stages[0];
    expect(first?.deals.find((one) => one.id === id)).toMatchObject({ title: "Formulary listing", late: true });
    expect(board.totals.open).toBe(50_000_00);
    expect(board.totals.weighted).toBe(Math.round((50_000_00 * (first?.chance ?? 0)) / 100));

    // Another seller doesn't see it, nor can change it.
    expect((await dealBoard(db, other)).stages.flatMap((one) => one.deals).some((one) => one.id === id)).toBe(false);
    await expect(changeDeal(db, other, id, { amount: 1 })).rejects.toThrow();

    const third = board.stages[2]?.id as number;
    await changeDeal(db, ryan, id, { stageId: third, amount: 60_000_00 });
    board = await dealBoard(db, ryan);
    expect(board.stages[2]?.deals.find((one) => one.id === id)?.amount).toBe(60_000_00);

    await expect(closeDeal(db, ryan, id, { won: false })).rejects.toThrow();
    await closeDeal(db, ryan, id, { won: true });
    await expect(changeDeal(db, ryan, id, { amount: 1 })).rejects.toThrow();
    // A MedRep sets no targets; Management does.
    await expect(setDealTarget(db, ryan, ryan.id, 100_000_00)).rejects.toThrow();
    await setDealTarget(db, boss, ryan.id, 100_000_00);
    board = await dealBoard(db, ryan);
    expect(board.totals.open).toBe(0);
    expect(board.totals.wonThisMonth).toBe(60_000_00);
    expect(board.totals.target).toBe(100_000_00);
    expect(board.closed.find((one) => one.id === id)?.status).toBe("won");

    await reopenDeal(db, ryan, id);
    expect((await dealBoard(db, ryan)).totals.open).toBe(60_000_00);
    // Management sees everyone's.
    expect((await dealBoard(db, boss)).stages.flatMap((one) => one.deals).some((one) => one.id === id)).toBe(true);
    // A deal for a customer the seller can't see is refused.
    const [hidden] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Not Ryans', 'hospital', 'Cebu', ${other.id}) returning id::int as id`,
    );
    await expect(addDeal(db, ryan, { customerId: hidden?.id as number, title: "Nope", amount: 1 })).rejects.toThrow();
  });
});
