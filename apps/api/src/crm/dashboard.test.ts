import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { crmDashboard } from "./dashboard";

let db: Database;
let ryan: Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  ryan = { id: who?.id as number, role: "medrep" } as unknown as Me;
});

describe("the CRM's dashboard (PLAN 49)", () => {
  it("shows twelve months of orders, the follow-ups due and coming, and refuses who doesn't sell", async () => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Dash Pharmacy', 'drugstore', 'Pasig', ${ryan.id}) returning id::int as id`,
    );
    const id = made?.id as number;
    const before = await crmDashboard(db, ryan);
    expect(before.months).toHaveLength(12);
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total) values ('dash-1', 'SO-D1', ${id}, current_date, 'closed', 500000)`,
    );
    await db.execute(
      sql`insert into field_follow_up (person_id, customer_id, due_on, kind, what)
        values (${ryan.id}, ${id}, current_date - 1, 'order', 'Due one'), (${ryan.id}, ${id}, current_date + 3, 'visit', 'Coming one')`,
    );
    const after = await crmDashboard(db, ryan);
    expect((after.months.at(-1)?.amount ?? 0) - (before.months.at(-1)?.amount ?? 0)).toBe(500000);
    expect(after.due.rows.some((one) => one.what === "Due one")).toBe(true);
    expect(after.coming.rows.some((one) => one.what === "Coming one")).toBe(true);
    await expect(crmDashboard(db, { ...ryan, role: "finance" } as Me)).rejects.toThrow();
  });
});
