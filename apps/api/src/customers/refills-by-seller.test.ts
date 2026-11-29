// The refills a head reads, seller by seller (29 Nov, the full check). Decision 9 puts a customer's
// refill on the list of whoever sold his last order; a head's "By seller" and each row's seller
// follow the same rule, so a seller's line counts what his own list holds and a row names him (a
// patient the Online desk sold last read "Marwin Dy" and counted on Marwin's line). A Sales Coach
// over the Online desk reads her teams' patients when she asks for them, and her header says what
// the list holds. A row's last order is one order: its own day, amount and medicines.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { whoIs } from "../auth/sessions";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { addPerson, projectOrg } from "../org/service";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { Me, NextRefills, Reorders } from "../types";
import { nextRefills } from "./reorders";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const seats: Record<string, number> = {};
const areas: Record<string, number> = {};
let medicine = 0;

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const STATES = ["soon", "due", "late", "at_risk", "lost"] as const;

/** A patient (in an HQ, or none), added by someone. */
const patient = async (name: string, by: number, area: number | null) =>
  (
    await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, phone, added_by, area_id) values (${name}, 'patient', 'Quezon City', null, ${by}, ${area})
        returning id::int as id`,
    )
  )[0]?.id as number;

/** An order of this CRM sold on a seat, placed on a day at a time in Manila, with one line. */
const sale = async (o: { customer: number; by: number; seat: number; daysAgo: number; at?: string; total: number; qty?: number }) => {
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, submitted_at)
      values (${o.customer}, ${o.by}, ${o.by}, ${o.seat}, 'pending_approval', 'cod', ${o.total},
        (${addDays(todayManila(), -o.daysAgo)}::date + ${o.at ?? "10:00"}::time) at time zone 'Asia/Manila')
      returning id::int as id`,
  );
  const qty = o.qty ?? 1;
  await db.execute(
    sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price)
      values (${made?.id}, ${medicine}, ${qty}, 'patient', ${o.total / qty}, ${o.total / qty})`,
  );
  return made?.id as number;
};

const p: Record<string, number> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  // An Online desk seat under the MD Telesales coach, with its own HQ, as Mary Jane's and Rachelle's.
  const [naresh] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'naresh@2mg.test'`);
  const [telesales] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where name = 'MD Telesales' and active`);
  const odette = await addPerson(db, { id: naresh?.id, name: "Naresh", role: "ceo" } as Me, {
    name: "Odette",
    email: "odette@2mg.test",
    password: PASSWORD,
    unitId: telesales?.id,
    title: "Online desk",
    module: "online",
    newArea: { name: "B2C | Odette", cities: [] },
    startsOn: "2025-06-01",
  });
  await db.execute(sql`update person set must_change_password = false where id = ${odette.personId}`);
  await projectOrg(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "kim", "odette"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status, name).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    const [found] = await rows<{ id: number; seat: number; area: number | null }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = ${`${name}@2mg.test`} order by h.starts_on desc limit 1`,
    );
    ids[name] = found?.id as number;
    seats[name] = found?.seat as number;
    if (found?.area) areas[name] = found.area;
  }
  // The coach is over both seats: the Online desk's and the MD Telesales'.
  const [under] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from person where id in (${ids.kim}, ${ids.odette}) and reports_to = ${ids.lara}`,
  );
  expect(under?.n).toBe(2);
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into medicine (name, strength, vat) values ('Refill Test 1mg', '1mg', 'exempt') returning id::int as id`,
  );
  medicine = made?.id as number;

  // Each bought twice, 35 days apart, so each is due today.
  p.deskLast = await patient("Seller Test Desk Last", ids.kim as number, areas.kim as number);
  await sale({ customer: p.deskLast, by: ids.kim as number, seat: seats.kim as number, daysAgo: 70, total: 10000 });
  await sale({ customer: p.deskLast, by: ids.odette as number, seat: seats.odette as number, daysAgo: 35, total: 6000 });
  p.kimLast = await patient("Seller Test Kim Last", ids.kim as number, areas.kim as number);
  await sale({ customer: p.kimLast, by: ids.odette as number, seat: seats.odette as number, daysAgo: 70, total: 10000 });
  await sale({ customer: p.kimLast, by: ids.kim as number, seat: seats.kim as number, daysAgo: 35, total: 8000 });
  // A head's own patient: added by her, in no HQ, sold on her own seat.
  p.headOwn = await patient("Seller Test Head Own", ids.rosa as number, null);
  await sale({ customer: p.headOwn, by: ids.rosa as number, seat: seats.rosa as number, daysAgo: 70, total: 5000 });
  await sale({ customer: p.headOwn, by: ids.rosa as number, seat: seats.rosa as number, daysAgo: 35, total: 5000 });
  // Two orders on the last day (placed at 9 and at 3), one 30 days before: one last order.
  p.twoOneDay = await patient("Seller Test Two One Day", ids.kim as number, areas.kim as number);
  await sale({ customer: p.twoOneDay, by: ids.kim as number, seat: seats.kim as number, daysAgo: 60, total: 9000, qty: 3 });
  await sale({ customer: p.twoOneDay, by: ids.kim as number, seat: seats.kim as number, daysAgo: 30, at: "09:00", total: 30000, qty: 10 });
  await sale({ customer: p.twoOneDay, by: ids.kim as number, seat: seats.kim as number, daysAgo: 30, at: "15:00", total: 20000, qty: 4 });
  // Refill days set by hand, one on each seller's list: an MD Telesales patient whose last order the
  // desk sold, and one Kim sold last.
  p.deskNext = await patient("Seller Test Desk Next", ids.kim as number, areas.kim as number);
  await sale({ customer: p.deskNext, by: ids.kim as number, seat: seats.kim as number, daysAgo: 20, total: 4000 });
  await sale({ customer: p.deskNext, by: ids.odette as number, seat: seats.odette as number, daysAgo: 5, total: 4000 });
  p.kimNext = await patient("Seller Test Kim Next", ids.kim as number, areas.kim as number);
  await sale({ customer: p.kimNext, by: ids.kim as number, seat: seats.kim as number, daysAgo: 5, total: 4000 });
  const day = addDays(todayManila(), 6);
  for (const [customer, by] of [
    [p.deskNext, ids.odette],
    [p.kimNext, ids.kim],
  ] as const)
    await db.execute(sql`update customer set next_refill_on = ${day}::date, refill_set_by = ${by}, refill_set_at = now() where id = ${customer}`);
});

/** Where a customer is on a person's list: its state, or null when not on it. */
const stateOn = async (who: string, id: number, query = "") => {
  for (const state of STATES) {
    const list = await read<Reorders>(who, `/api/my/reorders?state=${state}${query}`);
    if (list.rows.some((row) => row.customerId === id)) return state;
  }
  return null;
};

describe("a head's refills, seller by seller (decision 9)", () => {
  it("names on each row whoever sold the last order, with that seller's HQ", async () => {
    const lead = await read<Reorders>("lara", "/api/my/reorders?state=due&kind=patient");
    const row = (id: number) => lead.rows.find((one) => one.customerId === id);
    // The Online desk sold the last order of a patient in the MD Telesales HQ: the desk's.
    expect(row(p.deskLast as number)).toMatchObject({ seller: "Odette", area: "B2C | Odette" });
    expect(row(p.kimLast as number)).toMatchObject({ seller: "Kim", area: "TS | Oncology" });
    // The sellers' own lists agree: one customer, one list.
    expect(await stateOn("odette", p.deskLast as number)).toBe("due");
    expect(await stateOn("kim", p.deskLast as number)).toBeNull();
    expect(await stateOn("kim", p.kimLast as number)).toBe("due");
    expect(await stateOn("odette", p.kimLast as number)).toBeNull();
  });

  it("counts each seller's line as that seller's own list holds, and each line opens what it counts", async () => {
    // Kim has one due in two days (the seed's Lourdes Ramos, every 30 days, 29 days ago): its column.
    expect((await read<Reorders>("lara", "/api/my/reorders?state=soon&kind=patient")).areas.find((one) => one.sellerId === ids.kim)?.soon).toBeGreaterThan(0);
    for (const head of ["lara", "rosa"]) {
      const list = await read<Reorders>(head, "/api/my/reorders?state=due&kind=patient");
      for (const seller of ["kim", "odette"]) {
        const line = list.areas.find((one) => one.sellerId === ids[seller]);
        expect(line, `${head}: ${seller}'s line`).toBeDefined();
        if (!line) continue;
        expect(line.areaId).toBe(areas[seller]);
        // The seller's own list, asked for the same kind: the same count in every state.
        const own = await read<Reorders>(seller, "/api/my/reorders?state=due&kind=patient");
        const count = (state: string) => own.counts.find((one) => one.state === state)?.customers ?? 0;
        expect([line.ok, line.soon, line.due, line.late, line.atRisk, line.lost], `${head}: ${seller}`).toEqual([
          count("ok"),
          count("soon"),
          count("due"),
          count("late"),
          count("at_risk"),
          count("lost"),
        ]);
        // So the line adds up to the seller's whole list (29 Nov, the re-check: one due in two days
        // was on no column).
        const lineTotal = line.ok + (line.soon ?? 0) + line.due + line.late + line.atRisk + line.lost;
        expect(lineTotal, `${head}: ${seller}'s line adds up`).toBe(own.counts.reduce((sum, one) => sum + one.customers, 0));
        // And its Next refills, the seller's own tab.
        expect(line.handSet, `${head}: ${seller}'s Next refills`).toBe(own.handSet);
        // Pressing the line (its HQ) opens those customers, and the same Next refills.
        const opened = await read<Reorders>(head, `/api/my/reorders?state=due&kind=patient&area=${line.areaId}`);
        expect(opened.rows.map((one) => one.customerId).sort()).toEqual(own.rows.map((one) => one.customerId).sort());
        expect(opened.rows.every((one) => one.seller === line.seller)).toBe(true);
        const next = await read<NextRefills>(head, `/api/my/next-refills?kind=patient&area=${line.areaId}`);
        const ownNext = await read<NextRefills>(seller, "/api/my/next-refills?kind=patient");
        expect(next.rows.map((one) => one.customerId).sort()).toEqual(ownNext.rows.map((one) => one.customerId).sort());
        expect(next.rows.length).toBeGreaterThan(0);
      }
      // The Next refills rows name the seller whose list each is on.
      const next = await read<NextRefills>(head, "/api/my/next-refills?kind=patient");
      expect(next.rows.find((one) => one.customerId === p.deskNext)).toMatchObject({ seller: "Odette", area: "B2C | Odette", setBy: "Odette" });
      expect(next.rows.find((one) => one.customerId === p.kimNext)).toMatchObject({ seller: "Kim", area: "TS | Oncology" });
    }
  });

  it("keeps a head's own customer on her own line, apart from her people's", async () => {
    const head = await read<Reorders>("rosa", "/api/my/reorders?state=due&kind=patient");
    expect(head.rows.find((one) => one.customerId === p.headOwn)).toMatchObject({ seller: "Rosa", area: "Own line" });
    const own = head.areas.find((one) => one.sellerId === ids.rosa);
    expect(own).toMatchObject({ areaId: null, area: "Own line", seller: "Rosa", due: 1 });
    // Her coach doesn't see the head's own.
    expect(await stateOn("lara", p.headOwn as number, "&kind=patient")).toBeNull();
  });
});

describe("the Sales Coach over the Online desk (29 Nov)", () => {
  it("reads her teams' patients' refills when she asks for them, and her header says what it holds", async () => {
    const patients = await read<Reorders>("lara", "/api/my/reorders?state=due&kind=patient");
    expect(patients.rows.some((one) => one.customerId === p.deskLast)).toBe(true);
    expect(patients.scope.detail).toBe("My team's patients, every seat under me");
    // Her own Refills due is the doctors and businesses: no patient on it, and it says so.
    const plain = await read<Reorders>("lara", "/api/my/reorders?state=due");
    expect(plain.rows.some((one) => one.kind === "patient")).toBe(false);
    expect(plain.scope.detail).toBe("My team's doctors and businesses, every seat under me");
  });
});

describe("an Online desk agent's own list (Aryan, 29 Nov: each seller her own list)", () => {
  it("says it is her own patients, not the desk's; her coach's heading as before", async () => {
    const own = await read<Reorders>("odette", "/api/my/reorders?state=due");
    expect(own.scope).toEqual({ label: "Online desk", detail: "My patients · Online desk" });
    expect((await read<Reorders>("lara", "/api/my/reorders?state=due&kind=patient")).scope.detail).toBe(
      "My team's patients, every seat under me",
    );
  });
});

describe("a head's own line opens its list (29 Nov: the Own line row opened none)", () => {
  /** A line's customers in every state, counted as its By seller row counts them. */
  const total = (one: Pick<Reorders["areas"][number], "ok" | "soon" | "due" | "late" | "atRisk" | "lost">) =>
    one.ok + (one.soon ?? 0) + one.due + one.late + one.atRisk + one.lost;

  it("opens by its seller: exactly the customers its row counts, the other lines left out", async () => {
    const head = await read<Reorders>("rosa", "/api/my/reorders?state=due&kind=patient");
    const own = head.areas.find((one) => one.sellerId === ids.rosa && one.areaId === null);
    expect(own).toMatchObject({ area: "Own line", seller: "Rosa" });
    if (!own) return;
    const opened = await read<Reorders>("rosa", `/api/my/reorders?state=due&kind=patient&seller=${ids.rosa}`);
    expect(opened.rows.map((one) => one.customerId)).toEqual([p.headOwn]);
    expect(opened.rows[0]).toMatchObject({ seller: "Rosa", area: "Own line" });
    // Its tabs count what the row counts, and its one line is the row.
    expect(opened.counts.reduce((sum, one) => sum + one.customers, 0)).toBe(total(own));
    expect(opened.areas).toEqual([own]);
    expect(opened.handSet).toBe(own.handSet);
  });

  it("an HQ's row opened with its seller too is the same list as by its HQ", async () => {
    for (const seller of ["kim", "odette"]) {
      const byHq = await read<Reorders>("rosa", `/api/my/reorders?state=due&kind=patient&area=${areas[seller]}`);
      const byLine = await read<Reorders>("rosa", `/api/my/reorders?state=due&kind=patient&area=${areas[seller]}&seller=${ids[seller]}`);
      expect(byLine.rows.map((one) => one.customerId).sort(), seller).toEqual(byHq.rows.map((one) => one.customerId).sort());
      expect(byLine.counts, seller).toEqual(byHq.counts);
    }
  });

  it("its Next refills: the own line's days set by hand alone", async () => {
    await db.execute(
      sql`update customer set next_refill_on = ${addDays(todayManila(), 4)}::date, refill_set_by = ${ids.rosa}, refill_set_at = now()
        where id = ${p.headOwn}`,
    );
    const token = decodeURIComponent((cookies.rosa as string).split("=").slice(1).join("="));
    const rosa = (await whoIs(db, token)) as Me;
    const line = await nextRefills(db, rosa, { kind: "patient", seller: ids.rosa });
    expect(line.rows.map((one) => one.customerId)).toEqual([p.headOwn]);
    // The whole list still has the others' too.
    const all = await nextRefills(db, rosa, { kind: "patient" });
    expect(all.rows.map((one) => one.customerId)).toEqual(expect.arrayContaining([p.headOwn, p.deskNext, p.kimNext]));
    // And the row's Next refills count is that list.
    const opened = await read<Reorders>("rosa", `/api/my/reorders?state=due&kind=patient&seller=${ids.rosa}`);
    expect(opened.handSet).toBe(line.rows.length);
  });
});

describe("a refill row's last order is one order (29 Nov)", () => {
  it("its own day, amount and medicines, though another order shares its day; the orders counted one by one", async () => {
    const list = await read<Reorders>("kim", "/api/my/reorders?state=due");
    const row = list.rows.find((one) => one.customerId === p.twoOneDay);
    expect(row).toMatchObject({
      lastOn: addDays(todayManila(), -30),
      lastTotal: 20000,
      orders: 3,
      // The gap is still between the days bought: 30 days.
      usual: 30,
      // The medicine named once with its strength, never "Refill Test 1mg 1mg".
      lastItems: "Refill Test 1mg × 4",
    });
    // The state's value adds the last orders, each once.
    const due = list.counts.find((one) => one.state === "due");
    expect(due?.lastValue).toBe(list.rows.reduce((sum, one) => sum + one.lastTotal, 0));
  });
});
