// A head's business at a glance (28 Nov, his plan's points 6, 7, 9 and 10): the last six months by
// way, the field's doctors this month and last, the Online desk's month and the guarantee letters of
// the team's patients. Each for the team in view, the leads' view only.

import { type SQL, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam, seedPapRep } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { Collections, Me, OrderWays, RxDay, TeamDoctorsMonth, TeamLetters, TeamMonths, TeamOnlineMonth } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const seats: Record<string, number> = {};
let telesales = 0;

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await get(who, path);
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

const today = todayManila();
const month = today.slice(0, 7);
const first = `${month}-01`;
/** This month, or one so many months before it ("2026-08"). */
const monthBack = (back: number) => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 - back, 1)).toISOString().slice(0, 7);
};
/** A day of last month, whatever today is. */
const lastMonthDay = addDays(first, -5);

const customer = async (name: string, kind: string, by: number) =>
  (await rows<{ id: number }>(db, sql`insert into customer (name, kind, added_by) values (${name}, ${kind}, ${by}) returning id::int as id`))[0]
    ?.id as number;

/** An order of this CRM from a seat: placed today unless a day is given. */
const order = async (o: {
  seat: number;
  customer: number;
  by: number;
  total: number;
  status?: string;
  source?: string | null;
  type?: string | null;
  day?: string;
}) => {
  const placed: SQL = o.day ? sql`${`${o.day}T04:00:00Z`}::timestamptz` : sql`now()`;
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, order_type, submitted_at)
      values (${o.customer}, ${o.by}, ${o.by}, ${o.seat}, ${o.status ?? "pending_approval"}, 'cod', ${o.total}, ${o.source ?? null},
        ${o.type ?? null}, ${placed})
      returning id::int as id`,
  );
  return made?.id as number;
};

/** A Zoho order under a Zoho salesperson's name. */
let pastOrders = 0;
const past = async (o: { seller: string; customer: number; day: string; source: string | null; total: number; doctor?: string | null; status?: string }) => {
  pastOrders += 1;
  const code = `SO-HEALTH-${pastOrders}`;
  await db.execute(
    sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
      values (${code}, ${code}, ${o.customer}, ${o.day}::date, ${o.status ?? "confirmed"}, ${o.total}, ${o.seller}, ${o.source}, ${o.doctor ?? null})`,
  );
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "daniel", "joy", "kim", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  for (const name of ["rosa", "lara", "joy", "kim", "ryan", "paula"]) {
    const [found] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
        where p.email = ${`${name}@2mg.test`} order by h.starts_on desc limit 1`,
    );
    ids[name] = found?.id as number;
    seats[name] = found?.seat as number;
  }
  const [unit] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where name = 'MD Telesales' and active`);
  telesales = unit?.id as number;
  // Kim's HQ worked as an Online desk HQ, as MD Telesales' ON SITE ones are (PLAN 32).
  await db.execute(sql`update seat set module = 'online', works = null where id = ${seats.kim}`);
});

describe("a head's business at a glance", () => {
  it("gives the last six months by way, each the same as How the month's orders came for that month", async () => {
    const before = await read<TeamMonths>("rosa", "/api/team/months");
    // Six months, this one so far last.
    expect(before.months.map((one) => one.month)).toEqual([5, 4, 3, 2, 1, 0].map(monthBack));
    const laraBefore = await read<TeamMonths>("lara", "/api/team/months");

    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | MONTHS JOY', ${seats.joy})`);
    const doctor = await customer("Dr. Months Cruz", "doctor", ids.joy as number);
    const patient = await customer("Months Patient", "patient", ids.joy as number);
    const onlinePatient = await customer("Months Online Patient", "patient", ids.kim as number);
    // This month: a doctor bought, a patient a doctor sent, a walk-in; and the Online desk HQ's order.
    await past({ seller: "RX | MONTHS JOY", customer: doctor, day: today, source: "Doctor order", total: 300000 });
    await past({ seller: "RX | MONTHS JOY", customer: patient, day: today, source: "Patient order referred by doctor", doctor: "Dr. Months Cruz", total: 120000 });
    await past({ seller: "RX | MONTHS JOY", customer: patient, day: today, source: "Walk in", total: 15000 });
    await order({ seat: seats.kim as number, customer: onlinePatient, by: ids.kim as number, total: 40000 });
    // Last month a doctor bought; three months back a guarantee letter's order (a referral's).
    await past({ seller: "RX | MONTHS JOY", customer: doctor, day: lastMonthDay, source: "Doctor order", total: 50000 });
    await past({ seller: "RX | MONTHS JOY", customer: patient, day: `${monthBack(3)}-10`, source: "DSWD", doctor: "Dr. Months Cruz", total: 20000 });
    // Not counted: a void Zoho order, a cancelled order, a draft, and one from before the six months.
    await past({ seller: "RX | MONTHS JOY", customer: doctor, day: today, source: "Doctor order", total: 999900, status: "void" });
    await order({ seat: seats.kim as number, customer: onlinePatient, by: ids.kim as number, total: 88800, status: "cancelled" });
    await order({ seat: seats.joy as number, customer: doctor, by: ids.joy as number, total: 77700, status: "draft", source: "Doctor order" });
    await past({ seller: "RX | MONTHS JOY", customer: doctor, day: `${monthBack(6)}-15`, source: "Doctor order", total: 55500 });

    const after = await read<TeamMonths>("rosa", "/api/team/months");
    const zero = { orders: 0, value: 0, referral: 0, dispense: 0, online: 0, others: 0 };
    const change = after.months.map((one, n) => {
      const was = before.months[n] as TeamMonths["months"][number];
      return {
        month: one.month,
        orders: one.orders - was.orders,
        value: one.value - was.value,
        referral: one.referral - was.referral,
        dispense: one.dispense - was.dispense,
        online: one.online - was.online,
        others: one.others - was.others,
      };
    });
    expect(change).toEqual([
      { month: monthBack(5), ...zero },
      { month: monthBack(4), ...zero },
      { month: monthBack(3), ...zero, orders: 1, value: 20000, referral: 20000 },
      { month: monthBack(2), ...zero },
      { month: monthBack(1), ...zero, orders: 1, value: 50000, dispense: 50000 },
      { month: monthBack(0), orders: 4, value: 475000, referral: 120000, dispense: 300000, online: 40000, others: 15000 },
    ]);
    // Every order is one way: the ways make the month.
    for (const one of after.months) expect(one.referral + one.dispense + one.online + one.others).toBe(one.value);
    // Each month is How the month's orders came for that month.
    for (const one of after.months) {
      const ways = await read<OrderWays>("rosa", `/api/team/ways?month=${one.month}`);
      const online = ways.others.list.find((row) => row.source === "Online desk")?.value ?? 0;
      expect(one).toEqual({
        month: ways.month,
        orders: ways.orders,
        value: ways.value,
        referral: ways.referral.value,
        dispense: ways.dispense.value,
        online,
        others: ways.others.value - online,
      });
    }
    // The MD Telesales lead's months: her Online desk HQ's order, none of the doctors' HQ's.
    const lara = await read<TeamMonths>("lara", "/api/team/months");
    const laraNow = lara.months[5] as TeamMonths["months"][number];
    const laraWas = laraBefore.months[5] as TeamMonths["months"][number];
    expect({ orders: laraNow.orders - laraWas.orders, online: laraNow.online - laraWas.online, dispense: laraNow.dispense - laraWas.dispense }).toEqual({
      orders: 1,
      online: 40000,
      dispense: 0,
    });
  });

  it("counts the field's doctors this month and last: new ones, ones who came back, and by name the ones who stopped", async () => {
    const before = await read<TeamDoctorsMonth>("rosa", "/api/team/doctors-month");
    const danielBefore = await read<TeamDoctorsMonth>("daniel", "/api/team/doctors-month");
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | DOCTORS JOY', ${seats.joy}), ('HOS | DOCTORS RYAN', ${seats.ryan})`);
    const back = await customer("Dr. Health Back", "doctor", ids.joy as number);
    const fresh = await customer("Dr. Health New", "doctor", ids.joy as number);
    const online = await customer("Dr. Health Online", "doctor", ids.kim as number);
    const patient = await customer("Doctors Patient", "patient", ids.joy as number);
    // Came back: bought last month and again this month.
    await past({ seller: "RX | DOCTORS JOY", customer: back, day: lastMonthDay, source: "Doctor order", total: 100000 });
    await past({ seller: "RX | DOCTORS JOY", customer: back, day: today, source: "Doctor order", total: 200000 });
    // Stopped: sent two patients last month, none this month.
    await past({ seller: "RX | DOCTORS JOY", customer: patient, day: lastMonthDay, source: "Patient order referred by doctor", doctor: "Dr. Health Gone", total: 80000 });
    await past({ seller: "RX | DOCTORS JOY", customer: patient, day: addDays(first, -20), source: "Patient order referred by doctor", doctor: "Dr. Health Gone", total: 30000 });
    // New: the first order with us, this month, in this CRM.
    await order({ seat: seats.joy as number, customer: fresh, by: ids.joy as number, total: 90000, source: "Doctor order" });
    // Prescribing this month, last before last month: neither new nor back.
    await past({ seller: "RX | DOCTORS JOY", customer: patient, day: today, source: "Patient order referred by doctor", doctor: "Dr. Health Old", total: 60000 });
    await past({ seller: "RX | DOCTORS JOY", customer: patient, day: addDays(first, -100), source: "Patient order referred by doctor", doctor: "Dr. Health Old", total: 10000 });
    // Not the field's: the Online desk HQ's doctor (this month and last); another team's (last month).
    await order({ seat: seats.kim as number, customer: online, by: ids.kim as number, total: 70000, source: "Doctor order" });
    await order({ seat: seats.kim as number, customer: online, by: ids.kim as number, total: 70000, source: "Doctor order", day: lastMonthDay });
    await past({ seller: "HOS | DOCTORS RYAN", customer: patient, day: lastMonthDay, source: "Patient order referred by doctor", doctor: "Dr. Health Elsewhere", total: 500000 });

    const after = await read<TeamDoctorsMonth>("rosa", "/api/team/doctors-month");
    expect({
      thisMonth: after.thisMonth - before.thisMonth,
      lastMonth: after.lastMonth - before.lastMonth,
      newDoctors: after.newDoctors - before.newDoctors,
      cameBack: after.cameBack - before.cameBack,
    }).toEqual({ thisMonth: 3, lastMonth: 2, newDoctors: 1, cameBack: 1 });
    // The one to chase, with the HQ of the latest order, its last day, its orders and their value.
    expect(after.stopped.find((one) => one.name === "Dr. Health Gone")).toEqual({
      // A name typed on a Zoho order has no record: known by that name (29 Nov, doctorKey).
      key: "dr. health gone",
      name: "Dr. Health Gone",
      hq: "Cebu",
      customerId: null,
      lastOn: lastMonthDay,
      value: 110000,
      orders: 2,
    });
    const names = after.stopped.map((one) => one.name);
    for (const name of ["Dr. Health Back", "Dr. Health New", "Dr. Health Old", "Dr. Health Online", "Dr. Health Elsewhere"])
      expect(names).not.toContain(name);
    // The biggest first, ten at most.
    expect(after.stopped.length).toBeLessThanOrEqual(10);
    expect(after.stopped.map((one) => one.value)).toEqual([...after.stopped.map((one) => one.value)].sort((a, b) => b - a));
    // The ones who came back, by name, as many as the count (28 Nov: each count opens what it
    // counted): this month's orders, the doctor's own page when they are a customer.
    expect(after.back.find((one) => one.name === "Dr. Health Back")).toEqual({
      // A doctor on file is known by their record (29 Nov).
      key: `cus:${back}`,
      name: "Dr. Health Back",
      hq: "Cebu",
      customerId: back,
      lastOn: today,
      value: 200000,
      orders: 1,
    });
    expect(after.back.length).toBe(Math.min(10, after.cameBack));
    const backNames = after.back.map((one) => one.name);
    for (const name of ["Dr. Health Gone", "Dr. Health New", "Dr. Health Old", "Dr. Health Online", "Dr. Health Elsewhere"])
      expect(backNames).not.toContain(name);
    // The Hospital team's lead sees his own doctor who stopped, under his MedRep's HQ.
    const daniel = await read<TeamDoctorsMonth>("daniel", "/api/team/doctors-month");
    expect(daniel.lastMonth - danielBefore.lastMonth).toBe(1);
    expect(daniel.stopped.find((one) => one.name === "Dr. Health Elsewhere")).toEqual({
      key: "dr. health elsewhere",
      name: "Dr. Health Elsewhere",
      hq: "Pasay",
      customerId: null,
      lastOn: lastMonthDay,
      value: 500000,
      orders: 1,
    });
    expect(daniel.stopped.some((one) => one.name === "Dr. Health Gone")).toBe(false);
    // Joy's "To chase" on My doctors is the head's list for her HQ: the same query (29 Nov).
    const day = await read<RxDay>("joy", "/api/rx/day");
    const cebu = after.stopped.filter((one) => one.hq === "Cebu");
    expect(day.chase?.map(({ key, name, value, orders, lastOn }) => ({ key, name, value, orders, lastOn }))).toEqual(
      expect.arrayContaining(cebu.map(({ key, name, value, orders, lastOn }) => ({ key, name, value, orders, lastOn }))),
    );
    expect(day.chase?.find((one) => one.key === "dr. health gone")).toMatchObject({ customerId: null, value: 110000, orders: 2 });
  });

  it("gives the Online desk's month: enquiries, first replies within 15 minutes, where they stand, waiting and why lost", async () => {
    const empty = { month, enquiries: 0, firstReplies: 0, inTime: 0, ordered: 0, open: 0, lost: 0, waiting: 0, lostWhy: [], cases: [], waitingCases: [] };
    // The Hospital team has no Online desk HQ; Rosa's has one with nothing yet.
    expect(await read<TeamOnlineMonth>("daniel", "/api/team/online-month")).toEqual(empty);
    expect(await read<TeamOnlineMonth>("rosa", "/api/team/online-month")).toEqual(empty);

    const [account] = await rows<{ id: number }>(
      db,
      sql`insert into channel_account (kind, key, name, secret) values ('messenger', 'health-test-page', 'Health test page', 'sealed')
        returning id::int as id`,
    );
    const lead = async (
      name: string,
      more: { who?: number; source?: string; desk?: string; state?: string; reason?: string | null; waiting?: boolean; order?: number; daysAgo?: number } = {},
    ) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into lead (source, name, created_by, assigned_to, desk, state, lost_reason, awaiting_reply, order_id, first_contact_at)
            values (${more.source ?? "messenger"}, ${name}, ${more.who ?? ids.kim}, ${more.who ?? ids.kim}, ${more.desk ?? "online"},
              ${more.state ?? "open"}, ${more.reason ?? null}, ${Boolean(more.waiting)}, ${more.order ?? null},
              now() - make_interval(days => ${more.daysAgo ?? 0}))
            returning id::int as id`,
        )
      )[0]?.id as number;
    const message = (leadId: number, direction: "in" | "out", minutesAgo: number) =>
      db.execute(
        sql`insert into lead_message (lead_id, channel, account_id, direction, text, at)
          values (${leadId}, 'messenger', ${account?.id}, ${direction}, 'Hello', now() - make_interval(mins => ${minutesAgo}))`,
      );
    const patient = await customer("Online Month Patient", "patient", ids.kim as number);
    const placed = await order({ seat: seats.kim as number, customer: patient, by: ids.kim as number, total: 50000 });
    const cancelled = await order({ seat: seats.kim as number, customer: patient, by: ids.kim as number, total: 50000, status: "cancelled" });

    // Answered in 10 minutes, still open.
    const quick = await lead("Health quick");
    await message(quick, "in", 60);
    await message(quick, "out", 50);
    // Answered 30 minutes after the first message in (our earlier message doesn't count); ordered.
    const slow = await lead("Health slow", { order: placed });
    await message(slow, "out", 100);
    await message(slow, "in", 90);
    await message(slow, "out", 60);
    await message(slow, "in", 55);
    // Lost before any reply, with a reason; lost with none given.
    const priced = await lead("Health priced", { source: "website_2mg", state: "lost", reason: " Too expensive " });
    await message(priced, "in", 30);
    await lead("Health silent", { source: "facebook", state: "lost", reason: "  " });
    // Open and waiting for our reply now; open with its order cancelled.
    await lead("Health waiting", { waiting: true });
    await lead("Health undone", { order: cancelled });
    // Not the month's (but still waiting now), not an Online desk HQ's person, not the Online desk's.
    await lead("Health old", { daysAgo: 70, waiting: true });
    await lead("Health joy", { who: ids.joy });
    await lead("Health pap", { desk: "pap" });

    const data = await read<TeamOnlineMonth>("rosa", "/api/team/online-month");
    const byReason = (list: TeamOnlineMonth["lostWhy"]) => [...list].sort((a, b) => a.reason.localeCompare(b.reason));
    const { cases, waitingCases, ...counts } = data;
    expect({ ...counts, lostWhy: byReason(data.lostWhy) }).toEqual({
      month,
      enquiries: 6,
      firstReplies: 2,
      inTime: 1,
      ordered: 1,
      open: 3,
      lost: 2,
      waiting: 2,
      lostWhy: [
        { reason: "No reason given", count: 1 },
        { reason: "Too expensive", count: 1 },
      ],
    });
    // The cases behind the counts, the list each count opens (28 Nov): the same six, each where it
    // stands, an ordered one with its order, the first reply's minutes, the HQ it counts for; and the
    // two waiting for a reply now, the older month's among them.
    expect(cases.length).toBe(data.enquiries);
    const byName = new Map(cases.map((one) => [one.name, one]));
    expect([...byName.keys()].sort()).toEqual(["Health priced", "Health quick", "Health silent", "Health slow", "Health undone", "Health waiting"]);
    expect(cases.filter((one) => one.stands === "ordered").map((one) => [one.name, one.orderId])).toEqual([["Health slow", placed]]);
    expect(cases.filter((one) => one.stands === "open").length).toBe(data.open);
    expect(cases.filter((one) => one.stands === "lost").map((one) => one.why).sort()).toEqual(["No reason given", "Too expensive"]);
    expect([byName.get("Health quick")?.replyMinutes, byName.get("Health slow")?.replyMinutes]).toEqual([10, 30]);
    expect(byName.get("Health undone")?.orderId).toBeNull();
    expect(byName.get("Health priced")?.label).toBe("2MG website");
    expect(cases.every((one) => one.hq && one.person)).toBe(true);
    expect(waitingCases.map((one) => one.name).sort()).toEqual(["Health old", "Health waiting"]);
    expect(waitingCases.every((one) => one.waiting)).toBe(true);
    // The MD Telesales lead, and the head with that box picked, see the same.
    for (const [who, path] of [
      ["lara", "/api/team/online-month"],
      ["rosa", `/api/team/online-month?unit=${telesales}`],
    ] as const) {
      const same = await read<TeamOnlineMonth>(who, path);
      expect({ ...same, lostWhy: byReason(same.lostWhy) }).toEqual({ ...data, lostWhy: byReason(data.lostWhy) });
    }

    // Each case in the desk's own words (29 Nov, the full check: "Ordered" here where the desk said
    // "Done"): an order placed is "Ordered"; delivered and not paid, "Awaiting payment"; paid, "Done".
    expect([byName.get("Health slow")?.step, byName.get("Health priced")?.step, byName.get("Health quick")?.step]).toEqual(["Ordered", "Lost", "Open"]);
    await db.execute(sql`update sales_order set status = 'completed' where id = ${placed}`);
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
        values ('INV-HEALTH-DESK', ${placed}, ${patient}, '2mg', 'cod', ${today}::date, ${today}::date, 50000, 0, 'open', ${ids.kim})`,
    );
    const stepOf = async () => (await read<TeamOnlineMonth>("rosa", "/api/team/online-month")).cases.find((one) => one.name === "Health slow")?.step;
    expect(await stepOf()).toBe("Awaiting payment");
    await db.execute(sql`update invoice set paid = 50000, status = 'paid' where code = 'INV-HEALTH-DESK'`);
    expect(await stepOf()).toBe("Done");
    // A row opens the case only for one who may read it (the case page's own rule): the Online
    // desk's cases are the desk's, Management's, the CEO's and the Admin's to read, so a head's rows
    // of open or lost cases open nothing yet; an ordered one opens its order.
    const after = await read<TeamOnlineMonth>("rosa", "/api/team/online-month");
    expect(after.cases.every((one) => one.canOpen === false)).toBe(true);
    expect(after.cases.find((one) => one.name === "Health slow")?.orderId).toBe(placed);
  });

  it("gives the guarantee letters of the team's patients: where each case stands, the letters' orders, billed and still owed", async () => {
    const none = { preparing: 0, applied: 0, letterIn: 0, ordered: 0, claimed: 0, orders: 0, billed: 0, due: 0 };
    expect(await read<TeamLetters>("rosa", "/api/team/letters")).toEqual(none);

    const patient = await customer("Letters Patient", "patient", ids.joy as number);
    const hospitalPatient = await customer("Letters Hospital Patient", "patient", ids.ryan as number);
    let invoices = 0;
    // A letter's order is billed to the agency on credit (online/service.ts placeOrder); what is
    // owed on it is dues.ts's rule, as Collections lists it (29 Nov).
    const invoice = async (orderId: number, customerId: number, total: number, paid: number, status: string) => {
      invoices += 1;
      await db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
          values (${`INV-HEALTH-${invoices}`}, ${orderId}, ${customerId}, '2mg', 'days', ${today}::date, ${today}::date, ${total}, ${paid}, ${status}, ${ids.rosa})`,
      );
    };
    const gl = (seat: number, by: number, buyer: number, total: number, status = "ready_for_dispatch", type = "gl") =>
      order({ seat, customer: buyer, by, total, status, type });
    // The letters' orders from Joy's HQ: one partly paid, one paid; one whose invoice was cancelled;
    // a cancelled order; one not invoiced yet. Not the letters': a patient's order. Not the team's:
    // the Hospital team's letter.
    const owing = await gl(seats.joy as number, ids.joy as number, patient, 500000);
    await invoice(owing, patient, 500000, 200000, "open");
    const paid = await gl(seats.joy as number, ids.joy as number, patient, 100000, "completed");
    await invoice(paid, patient, 100000, 100000, "paid");
    const voided = await gl(seats.joy as number, ids.joy as number, patient, 300000);
    await invoice(voided, patient, 300000, 0, "cancelled");
    // A cancelled order's invoice is cancelled with it.
    const dropped = await gl(seats.joy as number, ids.joy as number, patient, 250000, "cancelled");
    await invoice(dropped, patient, 250000, 0, "cancelled");
    await gl(seats.joy as number, ids.joy as number, patient, 150000, "ready_for_invoice");
    const regular = await gl(seats.joy as number, ids.joy as number, patient, 70000, "ready_for_dispatch", "patient");
    await invoice(regular, patient, 70000, 0, "open");
    const elsewhere = await gl(seats.ryan as number, ids.ryan as number, hospitalPatient, 400000);
    await invoice(elsewhere, hospitalPatient, 400000, 0, "open");

    const glCase = (
      name: string,
      more: { origin?: number | null; assigned?: number; road?: string; desk?: string; state?: string; applied?: string; letter?: string; order?: number; claim?: string; daysAgo?: number } = {},
    ) =>
      db.execute(
        sql`insert into lead (source, name, created_by, assigned_to, origin_person_id, road, desk, state, gl_applied_on, gl_letter_on, order_id, claim_sent_on, first_contact_at)
          values ('referral', ${name}, ${more.assigned ?? ids.paula}, ${more.assigned ?? ids.paula}, ${more.origin === undefined ? ids.joy : more.origin},
            ${more.road ?? "gl"}, ${more.desk ?? "pap"}, ${more.state ?? "open"}, ${more.applied ?? null}::date, ${more.letter ?? null}::date,
            ${more.order ?? null}, ${more.claim ?? null}::date, now() - make_interval(days => ${more.daysAgo ?? 0}))`,
      );
    const applied = addDays(today, -6);
    // Handed to PAP by Joy: being prepared, applied, the letter in, ordered and claimed.
    await glCase("Letter preparing");
    await glCase("Letter applied", { applied });
    await glCase("Letter in", { applied, letter: today });
    await glCase("Letter ordered", { applied, letter: today, order: owing, claim: today });
    // Worked by one of the team (Kim) with no one handing it over: the team's too.
    await glCase("Letter worked by Kim", { origin: null, assigned: ids.kim });
    // Lost: in no step; lost over a year ago: not counted at all.
    await glCase("Letter lost", { state: "lost", daysAgo: 10 });
    await glCase("Letter lost long ago", { state: "lost", daysAgo: 400, applied: addDays(today, -405) });
    // Not the team's (the Hospital team's MedRep), not a letter's road, not the PAP desk's.
    await glCase("Letter from Ryan", { origin: ids.ryan });
    await glCase("Letter regular", { road: "regular" });
    await glCase("Letter online desk", { desk: "online" });

    expect(await read<TeamLetters>("rosa", "/api/team/letters")).toEqual({
      preparing: 2,
      applied: 1,
      letterIn: 1,
      ordered: 1,
      claimed: 1,
      orders: 2,
      billed: 600000,
      due: 300000,
    });
    // The MD Telesales lead, and the head with that box picked: Kim's case only, no letters' orders.
    const kimOnly = { ...none, preparing: 1 };
    expect(await read<TeamLetters>("lara", "/api/team/letters")).toEqual(kimOnly);
    expect(await read<TeamLetters>("rosa", `/api/team/letters?unit=${telesales}`)).toEqual(kimOnly);
    // "Still due from the agencies" opens the agencies' money alone on Collections (29 Nov: it opened
    // every customer): the very same figure, the list's parts adding up to it.
    for (const who of ["rosa", "daniel"]) {
      const card = await read<TeamLetters>(who, "/api/team/letters");
      const list = await read<Collections>(who, "/api/my/collections?all=1&gl=1");
      expect(list.agency?.amount, who).toBe(card.due);
      expect(list.rows.reduce((sum, one) => sum + (one.glOwed ?? 0), 0), who).toBe(card.due);
    }
    // The Hospital team's lead: his MedRep's case and letter's order, unpaid.
    expect(await read<TeamLetters>("daniel", "/api/team/letters")).toEqual({ ...none, preparing: 1, orders: 1, billed: 400000, due: 400000 });
  });

  it("is the leads' view: a MedRep and the Online desk are refused, the signed-out too", async () => {
    for (const path of ["/api/team/months", "/api/team/doctors-month", "/api/team/online-month", "/api/team/letters"]) {
      for (const who of ["joy", "kim", "jane"]) expect((await get(who, path)).status, `${who} ${path}`).toBe(403);
      expect((await app.request(path)).status, path).toBe(401);
      expect((await get("lara", path)).status, path).toBe(200);
    }
  });
});
