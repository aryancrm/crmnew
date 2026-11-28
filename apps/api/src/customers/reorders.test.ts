import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { reorders } from "./reorders";

let db: Database;
const admin = { id: 0, role: "admin" } as unknown as Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'admin@2mg.test'`);
  admin.id = who?.id as number;
});

/** A customer with old-system orders on the given days ago. */
async function withOrders(name: string, daysAgo: number[]) {
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into customer (name, kind, city, added_by) values (${name}, 'drugstore', 'Pasig', ${admin.id}) returning id::int as id`,
  );
  for (const [n, ago] of daysAgo.entries())
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total)
        values (${`${name}-${n}`}, ${`SO-${name}-${n}`}, ${made?.id}, ${addDays(todayManila(), -ago)}::date, 'closed', 100000)`,
    );
  return made?.id as number;
}

describe("customers to call", () => {
  it("each customer against their own usual gap: due, late, at risk, lost", async () => {
    const onTime = await withOrders("Every Month On Time", [10, 40, 70, 100]);
    const due = await withOrders("Every Month Due", [32, 62, 92, 122]);
    const late = await withOrders("Every Month Late", [50, 80, 110, 140]);
    const risk = await withOrders("Every Month At Risk", [80, 110, 140]);
    const lost = await withOrders("Every Month Lost", [200, 230, 260]);
    const state = async (id: number) => {
      for (const key of ["due", "late", "at_risk", "lost"] as const) {
        const list = await reorders(db, admin, { state: key });
        if (list.rows.some((row) => row.customerId === id)) return key;
      }
      return "ok";
    };
    expect(await state(onTime)).toBe("ok");
    expect(await state(due)).toBe("due");
    expect(await state(late)).toBe("late");
    expect(await state(risk)).toBe("at_risk");
    expect(await state(lost)).toBe("lost");
    const list = await reorders(db, admin, { state: "due" });
    expect(list.rows.find((row) => row.customerId === due)).toMatchObject({ usual: 30, since: 32, orders: 4 });
    // The head's view has a line per area, and says whose list it is.
    expect(list.areas.length).toBeGreaterThan(0);
    expect(list.scope.label).toBe("Whole company");
    await expect(reorders(db, { ...admin, role: "finance" } as Me, {})).rejects.toThrow(/sellers/);
  });
});

describe("a doctor's refill counts the patients he sent (29 Nov, Aryan's \"count both\")", () => {
  it("takes his last order from his own and his patients' orders, and a day set by hand after it", async () => {
    const { refillOf } = await import("./reorders");
    // He bought in the old system 40 days ago; a patient he sent ordered here 3 days ago.
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Dr. Refill Both', 'doctor', 'Pasig', ${admin.id}) returning id::int as id`,
    );
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Refill Both Patient', 'patient', 'Pasig', ${admin.id}) returning id::int as id`,
    );
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total)
        values ('refill-both-0', 'SO-REFILL-BOTH', ${doctor?.id}, ${addDays(todayManila(), -40)}::date, 'closed', 100000)`,
    );
    const sent = addDays(todayManila(), -3);
    await db.execute(
      sql`insert into sales_order (customer_id, doctor_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
        values (${patient?.id}, ${doctor?.id}, ${admin.id}, ${admin.id}, 'pending_approval', 'advance', 7500, (${sent}::date + time '10:00') at time zone 'Asia/Manila')`,
    );
    const refill = await refillOf(db, admin, doctor?.id as number);
    expect(refill.lastOn).toBe(sent);
    expect(refill.orders).toBe(2);
    // On Customers to call he is not late (40 days without his own order): a patient he sent ordered.
    const late = await reorders(db, admin, { state: "late" });
    expect(late.rows.some((row) => row.customerId === doctor?.id)).toBe(false);
    // A day set by hand after that order wins, until his next order.
    const day = addDays(todayManila(), 9);
    await db.execute(sql`update customer set next_refill_on = ${day}::date, refill_set_by = ${admin.id}, refill_set_at = now() where id = ${doctor?.id}`);
    expect((await refillOf(db, admin, doctor?.id as number)).nextOn).toBe(day);
  });
});
