import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { RxDay } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("an Rx CHC's doctors", () => {
  it("are listed in tiers with visits due, a light each, and only the Rx CHC keeps the list", async () => {
    const [joy] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'joy@2mg.test'`);
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, area_id, added_by)
        values ('Dr. Ana Lim', 'doctor', 'Cebu City', (select area_id from person where email = 'joy@2mg.test'), ${joy?.id}) returning id::int as id`,
    );
    const before = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    expect(before.doctors.find((one) => one.customerId === doctor?.id)?.tier).toBeNull();
    expect((await post("joy", "/api/rx/doctors", { customerId: doctor?.id, tier: 1 })).status).toBe(200);
    const after = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    const listed = after.doctors.find((one) => one.customerId === doctor?.id);
    expect(listed).toMatchObject({ tier: 1, due: 4, visits: 0, light: "green" });
    expect(after.tiers[0]).toMatchObject({ tier: 1, doctors: 1, visitsDue: 4, visitsDone: 0 });
    // Moved to Tier 2, then off the list: the history stays.
    await post("joy", "/api/rx/doctors", { customerId: doctor?.id, tier: 2 });
    await post("joy", "/api/rx/doctors", { customerId: doctor?.id, tier: null });
    const [lines] = await rows<{ n: number; open: number }>(
      db,
      sql`select count(*)::int as n, count(*) filter (where ended_at is null)::int as open from doctor_list where customer_id = ${doctor?.id}`,
    );
    expect(lines).toEqual({ n: 2, open: 0 });
    expect((await get("ryan", "/api/rx/day")).status).toBe(403);
    expect((await post("ryan", "/api/rx/doctors", { customerId: doctor?.id, tier: 1 })).status).toBe(403);
  });
});

describe("an Rx CHC's doctors' orders (28-29 Nov)", () => {
  it("count the patients a doctor sent with what he bought, for his last order, refill and light; a refill day set by hand wins", async () => {
    const [joy] = await rows<{ id: number; seat: number; area: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
    );
    const today = todayManila();
    const first = `${today.slice(0, 7)}-01`;
    const lastMonth = addDays(first, -14);
    const add = async (name: string, kind: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by) values (${name}, ${kind}, 'Cebu City', ${joy?.area}, ${joy?.id})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const doctor = await add("Dr. Both Ways", "doctor");
    const patient = await add("Both Ways Patient", "patient");
    // He bought last month through Joy's HQ (Zoho's history).
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | BOTH WAYS JOY', ${joy?.seat})`);
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source)
        values ('SO-BOTH-1', 'SO-BOTH-1', ${doctor}, ${lastMonth}::date, 'confirmed', 50000, 'RX | BOTH WAYS JOY', 'Doctor order')`,
    );
    const day0 = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    const him0 = day0.doctors.find((one) => one.customerId === doctor);
    expect(him0).toMatchObject({ lastOrder: lastMonth, lastSent: false, lastMonth: true, thisMonth: false, refillSet: false });
    // Not yet this month: one to chase, as the head's list says it.
    expect(day0.chase?.find((one) => one.customerId === doctor)).toMatchObject({ key: `cus:${doctor}`, value: 50000, orders: 1, lastOn: lastMonth });

    // A patient he sent orders today: his last order, his month and his light follow ("count both").
    await db.execute(
      sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, submitted_at)
        values (${patient}, ${joy?.id}, ${joy?.id}, ${joy?.seat}, 'pending_approval', 'cod', 7500, 'Patient order referred by doctor', ${doctor}, now())`,
    );
    const day1 = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    const him1 = day1.doctors.find((one) => one.customerId === doctor);
    expect(him1).toMatchObject({ lastOrder: today, lastSent: true, thisMonth: true, light: "green", refillSet: false });
    expect(him1?.refillOn).toBe(addDays(today, Math.max(7, Math.round((Date.parse(today) - Date.parse(lastMonth)) / 86_400_000))));
    expect(day1.chase?.some((one) => one.customerId === doctor)).toBe(false);
    // A cancelled order counts for nothing.
    await db.execute(
      sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, submitted_at)
        values (${patient}, ${joy?.id}, ${joy?.id}, ${joy?.seat}, 'cancelled', 'cod', 9900, 'Patient order referred by doctor', ${doctor}, now() + interval '1 minute')`,
    );

    // The refill day set by hand after his last order is the one that counts (his page's), and
    // tomorrow's lights him red.
    await db.execute(sql`update customer set next_refill_on = ${addDays(today, 1)}::date, refill_set_by = ${joy?.id}, refill_set_at = now() where id = ${doctor}`);
    const day2 = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    expect(day2.doctors.find((one) => one.customerId === doctor)).toMatchObject({ refillOn: addDays(today, 1), refillSet: true, light: "red" });
  });

  it("lists the guarantee-letter patients with their order, invoice and what the agency still owes", async () => {
    const [joy] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
        where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
    );
    const today = todayManila();
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, added_by) values ('Letter Patient', 'patient', ${joy?.id}) returning id::int as id`,
    );
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, order_type, submitted_at)
        values ('2MG-RX-GL-1', ${patient?.id}, ${joy?.id}, ${joy?.id}, ${joy?.seat}, 'ready_for_invoice', 'days', 21559, 'DSWD', 'gl', now())
        returning id::int as id`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, by_person)
        values ('2MG-SI-RX-GL-1', ${order?.id}, ${patient?.id}, '2mg', 'days', ${today}::date, ${addDays(today, 60)}::date, 21559, 559, ${joy?.id})`,
    );
    const before = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    for (const [name, letter, ordered] of [
      ["Letter Patient", today, order?.id ?? null],
      ["Waiting Patient", null, null],
    ] as const)
      await db.execute(
        sql`insert into lead (source, name, road, agency, desk, state, gl_applied_on, gl_letter_on, gl_amount, order_id, assigned_to, origin_person_id, created_by)
          values ('referral', ${name}, 'gl', 'dswd', 'pap', 'open', ${today}::date, ${letter}::date, 21559, ${ordered}, ${joy?.id}, ${joy?.id}, ${joy?.id})`,
      );
    const after = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    expect(after.pap.approved - before.pap.approved).toBe(1);
    expect(after.pap.pending - before.pap.pending).toBe(1);
    expect((after.pap.owed ?? 0) - (before.pap.owed ?? 0)).toBe(21000);
    expect(after.pap.rows.find((one) => one.patient === "Letter Patient")).toMatchObject({
      letterOn: today,
      orderCode: "2MG-RX-GL-1",
      orderTotal: 21559,
      orderStep: "Finance Check",
      invoiceCode: "2MG-SI-RX-GL-1",
      invoiced: 21559,
      paid: 559,
      owed: 21000,
      dueOn: addDays(today, 60),
    });
    expect(after.pap.rows.find((one) => one.patient === "Waiting Patient")).toMatchObject({ letterOn: null, orderId: null, owed: 0 });
  });
});
