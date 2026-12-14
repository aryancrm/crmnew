import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { fieldDashboard } from "./dashboard";
import { planVisit } from "./visits";

let db: Database;
let ryan: Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  ryan = { id: who?.id as number, role: "medrep" } as unknown as Me;
});

describe("Field's dashboard (PLAN 50)", () => {
  it("counts the sales from the customers they visit against their target, the day's route and who isn't seen", async () => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Field Dash Clinic', 'hospital', 'Pasig', ${ryan.id}) returning id::int as id`,
    );
    const customerId = made?.id as number;
    // An order the office placed for the customer Ryan visits: it counts on his field card.
    const [office] = await rows<{ id: number }>(db, sql`select id::int from person where role = 'medrep' and id <> ${ryan.id} order by id limit 1`);
    await db.execute(
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total)
        values (${customerId}, ${office?.id ?? ryan.id}, ${office?.id ?? ryan.id}, 'pending_approval', 'cod', 50000)`,
    );
    await db.execute(
      sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
        values (${ryan.id}, ${customerId}, (now() at time zone 'Asia/Manila')::date, 'done', now(), now(), ${ryan.id})`,
    );
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by)
        values (${ryan.id}, date_trunc('month', (now() at time zone 'Asia/Manila'))::date, 100000, ${ryan.id})
        on conflict (person_id, month) do update set amount = 100000`,
    );
    const dash = await fieldDashboard(db, ryan);
    const area = dash.mine?.kpis.find((kpi) => kpi.key === "area");
    expect(area?.weight).toBe(25);
    expect(area?.value).toBeGreaterThan(0);
    expect(area?.note).toContain("from the customers I visit");
    expect(dash.mine?.kpis.find((kpi) => kpi.key === "reports")?.weight).toBe(0);
    expect(dash.today.done).toBeGreaterThanOrEqual(1);
    expect(dash.today.stops.some((one) => one.customerId === customerId)).toBe(true);
    expect(dash.team).toBeNull();
    await expect(fieldDashboard(db, { ...ryan, role: "finance" } as Me)).rejects.toThrow();
  });

  it("shows a lead each field person's four KPIs, and opens Field only to the field", async () => {
    await db.execute(sql`update seat set works = 'field' where id in (select seat_id from seat_holder where person_id = ${ryan.id})`);
    const [boss] = await rows<{ id: number; role: Me["role"]; works: string | null; field: boolean; bossField: boolean }>(
      db,
      sql`select b.id::int, b.role, person_works(${ryan.id}) as works, in_field_team(${ryan.id}) as field, in_field_team(b.id) as "bossField"
        from person p join person b on b.id = p.reports_to where p.id = ${ryan.id}`,
    );
    expect(boss?.works).toBe("field");
    if (!boss) return;
    expect(boss.field).toBe(true);
    expect(boss.bossField).toBe(true);
    const dash = await fieldDashboard(db, { id: boss.id, role: boss.role } as Me);
    expect(dash.team?.some((one) => one.id === ryan.id)).toBe(true);
    // The lead puts a place on Ryan's list: Ryan sees it to visit, with who planned it.
    const [doc] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by, pin) values ('Dr. Lead Pick', 'doctor', 'Pasig', ${ryan.id}, '14.5764,121.0851') returning id::int as id`,
    );
    const tomorrow = (await rows<{ day: string }>(db, sql`select ((now() at time zone 'Asia/Manila')::date + 1)::text as day`))[0]?.day as string;
    await planVisit(db, { id: boss.id, role: boss.role } as Me, { customerId: doc?.id as number, day: tomorrow, personId: ryan.id });
    const his = await fieldDashboard(db, ryan);
    const added = his.toVisit.find((one) => one.customerId === doc?.id);
    expect(added?.personId).toBe(ryan.id);
    expect(added?.plannedBy).toBeTruthy();
    expect(added?.pin).toBe("14.5764,121.0851");
    // Ryan can't plan for his lead.
    await expect(planVisit(db, ryan, { customerId: doc?.id as number, day: tomorrow, personId: boss.id })).rejects.toThrow();
    const [finance] = await rows<{ ok: boolean }>(db, sql`select in_field_team(id) as ok from person where role = 'finance' limit 1`);
    expect(finance?.ok ?? false).toBe(false);
  });
});
