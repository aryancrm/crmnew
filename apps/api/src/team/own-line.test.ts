// A head's own line (Aryan, 28 Nov: "His own line": a head's own orders count as his own line). What
// the holder of a lead seat sold themselves shows as "Own work" on How the month's orders came, on
// Sales vs target and on Headquarters, inside their totals; their own visits put them on the visits
// report; a customer they add is their own, in no team's HQ. And each HQ's month's target and the
// doctors who wrote this month (28 Nov).

import { type SQL, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { FieldReport, Headquarters, LivePeople, Me, OrderWays, SalesVsTarget, SeatCustomers, TargetList, TeamBoard } from "../types";
import type { TeamToday } from "../mr/words";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const seats: Record<string, number> = {};
let rxUnit = 0;
let medicine = 0;

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await get(who, path);
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { cookie: cookies[who] as string, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const today = todayManila();
const first = `${today.slice(0, 7)}-01`;
const lastMonthDay = addDays(first, -5);
const OWN = 280000;

const customer = async (name: string, kind: string, by: number) =>
  (await rows<{ id: number }>(db, sql`insert into customer (name, kind, added_by) values (${name}, ${kind}, ${by}) returning id::int as id`))[0]
    ?.id as number;

/** An order of this CRM from a seat, placed today unless a day is given, with one line of the test
 *  medicine (VAT-exempt, so its sale without VAT is its total). */
const order = async (o: { seat: number; customer: number; by: number; total: number; status?: string; source?: string | null; day?: string }) => {
  const placed: SQL = o.day ? sql`${`${o.day}T04:00:00Z`}::timestamptz` : sql`now()`;
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, payment_days, total, source, submitted_at)
      values (${o.customer}, ${o.by}, ${o.by}, ${o.seat}, ${o.status ?? "pending_approval"}, 'days', 30, ${o.total}, ${o.source ?? null}, ${placed})
      returning id::int as id`,
  );
  await db.execute(
    sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price)
      values (${made?.id}, ${medicine}, 10, 'doctor', ${o.total / 10}, ${o.total / 10})`,
  );
  return made?.id as number;
};
let invoices = 0;
const invoice = async (orderId: number, customerId: number, total: number, by: number) => {
  invoices += 1;
  await db.execute(
    sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
      values (${`INV-OWN-${invoices}`}, ${orderId}, ${customerId}, '2mg', 'days', ${today}::date, ${addDays(today, 30)}::date, ${total}, 'open', ${by})`,
  );
};
let pastOrders = 0;
const past = async (o: { seller: string; customer: number; day: string; source: string; total: number; doctor?: string | null }) => {
  pastOrders += 1;
  const code = `SO-OWN-${pastOrders}`;
  await db.execute(
    sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
      values (${code}, ${code}, ${o.customer}, ${o.day}::date, 'confirmed', ${o.total}, ${o.seller}, ${o.source}, ${o.doctor ?? null})`,
  );
};
const sum = <T>(list: T[], pick: (one: T) => number) => list.reduce((total, one) => total + pick(one), 0);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "daniel", "joy", "mia", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  for (const name of ["rosa", "lara", "joy", "kim", "mia"]) {
    const [found] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
        where p.email = ${`${name}@2mg.test`} order by h.starts_on desc limit 1`,
    );
    ids[name] = found?.id as number;
    seats[name] = found?.seat as number;
  }
  const [unit] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where name = 'Prescription Business' and active`);
  rxUnit = unit?.id as number;
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into medicine (name, strength, vat) values ('Own Line Test', '10 mg', 'exempt') returning id::int as id`,
  );
  medicine = made?.id as number;
});

describe("a head's own line", () => {
  it("puts the head's own order on How the month's orders came as his own line, and the lines add up to the month", async () => {
    // Rosa's own seat leads the RX box: no HQ of its own.
    const [seat] = await rows<{ lead: boolean; area: number | null }>(db, sql`select lead, area_id::int as area from seat where id = ${seats.rosa}`);
    expect(seat).toEqual({ lead: true, area: null });
    const before = await read<OrderWays>("rosa", "/api/team/ways");
    expect(before.people.some((one) => one.seatId === seats.rosa || one.seatId === seats.lara)).toBe(false);

    // Rosa sells herself: a doctor's order from her own seat, invoiced today. Lara has only a draft.
    const doctor = await customer("Dr. Own Line", "doctor", ids.rosa as number);
    const own = await order({ seat: seats.rosa as number, customer: doctor, by: ids.rosa as number, total: OWN, status: "ready_for_dispatch", source: "Doctor order" });
    await invoice(own, doctor, OWN, ids.rosa as number);
    await order({ seat: seats.lara as number, customer: doctor, by: ids.lara as number, total: 99900, status: "draft", source: "Doctor order" });

    const ways = await read<OrderWays>("rosa", "/api/team/ways");
    expect(ways.people.find((one) => one.seatId === seats.rosa)).toMatchObject({
      hq: "Own work",
      person: "Rosa",
      personId: ids.rosa,
      online: false,
      own: true,
      orders: 1,
      value: OWN,
      dispense: { orders: 1, value: OWN },
      referral: { orders: 0, value: 0 },
      others: { orders: 0, value: 0 },
    });
    // A lead with no order of her own this month (a draft is none) has no line.
    expect(ways.people.some((one) => one.seatId === seats.lara)).toBe(false);
    // The month grew by the head's order, and its lines add up to it, way by way.
    expect({ orders: ways.orders - before.orders, value: ways.value - before.value, dispense: ways.dispense.value - before.dispense.value }).toEqual({
      orders: 1,
      value: OWN,
      dispense: OWN,
    });
    expect(sum(ways.people, (one) => one.orders)).toBe(ways.orders);
    expect(sum(ways.people, (one) => one.value)).toBe(ways.value);
    expect(sum(ways.people, (one) => one.dispense.value)).toBe(ways.dispense.value);
    expect(sum(ways.people, (one) => one.referral.value)).toBe(ways.referral.value);
    expect(sum(ways.people, (one) => one.others.value)).toBe(ways.others.value);
    // Hers in her own view only, not in her team lead's; and not in a month she sold nothing.
    expect((await read<OrderWays>("lara", "/api/team/ways")).people.some((one) => one.seatId === seats.rosa)).toBe(false);
    const last = await read<OrderWays>("rosa", `/api/team/ways?month=${lastMonthDay.slice(0, 7)}`);
    expect(last.people.some((one) => one.seatId === seats.rosa)).toBe(false);
  });

  it("puts it on Sales vs target in the head's own box with no target of its own; the boxes and the team add up", async () => {
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by) values (${ids.joy}, ${first}::date, 5000000, ${ids.rosa})
        on conflict (person_id, month) do update set amount = excluded.amount`,
    );
    const data = await read<SalesVsTarget>("rosa", "/api/team/sales-vs-target");
    const box = data.channels.find((one) => one.hqs.some((hq) => hq.seatId === seats.rosa));
    expect(box).toMatchObject({ unitId: rxUnit, name: "Prescription Business", manager: "Rosa", target: null, sold: OWN, today: OWN });
    expect(box?.hqs).toEqual([
      { seatId: seats.rosa, hq: "Own work", person: "Rosa", personId: ids.rosa, target: null, sold: OWN, today: OWN, own: true },
    ]);
    // Each box is its lines, the team its boxes.
    for (const channel of data.channels) {
      expect(channel.sold).toBe(sum(channel.hqs, (one) => one.sold));
      expect(channel.today).toBe(sum(channel.hqs, (one) => one.today));
    }
    expect(data.total.sold).toBe(sum(data.channels, (one) => one.sold));
    expect(data.total.today).toBe(sum(data.channels, (one) => one.today));
    // The target is the HQs' alone: the own line brings none.
    const hqs = data.channels.flatMap((one) => one.hqs);
    expect(hqs.find((one) => one.seatId === seats.joy)?.target).toBe(5000000);
    expect(data.total.target).toBe(sum(hqs.filter((one) => !one.own), (one) => one.target ?? 0));
    // Her sale is in the team's days and its medicines.
    expect(data.daily.find((one) => one.day === today)?.sold).toBeGreaterThanOrEqual(OWN);
    expect(data.medicines.find((one) => one.name === "Own Line Test 10 mg")).toMatchObject({ value: OWN });
    // Lara sold nothing herself: no line of hers.
    expect(hqs.some((one) => one.seatId === seats.lara)).toBe(false);
  });

  it("lists it on Headquarters as the head's own work, apart from the HQs, and the page's total includes it", async () => {
    const data = await read<Headquarters>("rosa", "/api/headquarters");
    expect(data.own).toEqual([{ seatId: seats.rosa, person: "Rosa", sold: OWN, today: OWN }]);
    expect(data.channels.flatMap((one) => one.hqs).some((one) => one.seatId === seats.rosa)).toBe(false);
    expect(data.sold).toBe(sum(data.channels, (one) => one.sold) + OWN);
    expect(data.today).toBe(sum(data.channels, (one) => one.today) + OWN);
    // One number everywhere: the same as Sales vs target's team total.
    expect(data.sold).toBe((await read<SalesVsTarget>("rosa", "/api/team/sales-vs-target")).total.sold);
    // Not in her team lead's page.
    expect((await read<Headquarters>("lara", "/api/headquarters")).own).toEqual([]);
  });

  it("counts the head's own customer and order in Whole business's customers by kind, so the kinds add up to the orders placed", async () => {
    // 28 Nov, the walk: Javed's own hospital (in no HQ) was missing there, 7 of 8 orders.
    const board = await read<TeamBoard>("rosa", "/api/team/board");
    expect(board.totals.placed).toBeGreaterThanOrEqual(1);
    expect(sum(board.byKind, (one) => one.orders)).toBe(board.totals.placed);
    expect(sum(board.byKind, (one) => one.value)).toBe(board.totals.placedValue);
    // Her own doctor, in no HQ, is among the doctors, with her order.
    const [own] = await rows<{ area: number | null }>(db, sql`select area_id::int as area from customer where name = 'Dr. Own Line'`);
    expect(own?.area).toBeNull();
    expect(board.byKind.find((one) => one.kind === "doctor")?.orders).toBeGreaterThanOrEqual(1);
  });

  it("lists the head on the visits report when she visited herself; a lead with no visits is not listed", async () => {
    const range = `from=${first}&to=${today}`;
    const before = await read<FieldReport>("rosa", `/api/field/report?${range}`);
    expect(before.people.some((one) => one.personId === ids.rosa)).toBe(false);
    // Every MedRep is listed, visits or none.
    expect(before.people.some((one) => one.personId === ids.joy)).toBe(true);
    const doctor = await customer("Dr. Own Visit", "doctor", ids.rosa as number);
    await db.execute(
      sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
        values (${ids.rosa}, ${doctor}, ${today}::date, 'done', now(), now(), ${ids.rosa})`,
    );
    const after = await read<FieldReport>("rosa", `/api/field/report?${range}`);
    expect(after.people.find((one) => one.personId === ids.rosa)).toMatchObject({ name: "Rosa", done: 1, covered: 1, fieldDays: 1 });
    expect(after.people.some((one) => one.personId === ids.lara)).toBe(false);
    expect(after.totals.done - before.totals.done).toBe(1);
    // Not on another team's report.
    expect((await read<FieldReport>("daniel", `/api/field/report?${range}`)).people.some((one) => one.personId === ids.rosa)).toBe(false);
  });

  it("lists the same people on Where the team is as on Team today: every MedRep, a lead or the head on a day they worked in the field", async () => {
    // 28 Nov, the walk: Where the team is listed Honey (no field day) and not Javed (in the field).
    const people = async () => {
      const where = (await read<LivePeople>("rosa", "/api/field/where")).people.map((one) => one.personId).sort((a, b) => a - b);
      const team = (await read<TeamToday>("rosa", "/api/mr/team")).people.map((one) => one.id).sort((a, b) => a - b);
      expect(where).toEqual(team);
      return where;
    };
    // Rosa visited today (above): she is on both; Lara, a lead with nothing in the field today, on neither.
    const before = await people();
    expect(before).toContain(ids.rosa);
    expect(before).not.toContain(ids.lara);
    // Lara visits a doctor today: now on both.
    const doctor = await customer("Dr. Own Where", "doctor", ids.lara as number);
    await db.execute(
      sql`insert into visit (person_id, customer_id, day, status, checked_in_at, made_by)
        values (${ids.lara}, ${doctor}, ${today}::date, 'planned', now(), ${ids.lara})`,
    );
    expect(await people()).toContain(ids.lara);
  });

  it("puts the head's own work on Targets: in the totals, with no target, and not hers to set", async () => {
    const data = await read<TargetList>("rosa", "/api/targets");
    const own = data.rows.filter((one) => one.own);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ personId: ids.rosa, seatId: seats.rosa, target: null, tlbTarget: null, sold: OWN, placed: OWN });
    // One number everywhere: her own line is Sales vs target's, and the page's sold its total.
    const svt = await read<SalesVsTarget>("rosa", "/api/team/sales-vs-target");
    const line = svt.channels.flatMap((one) => one.hqs).find((one) => one.own && one.seatId === seats.rosa);
    expect(own[0]?.sold).toBe(line?.sold);
    expect(sum(data.rows, (one) => one.sold)).toBe(svt.total.sold);
    // Her own target isn't hers to set.
    expect((await post("rosa", "/api/targets", { personId: ids.rosa, month: today.slice(0, 7), amount: 100000 })).status).toBe(403);
    // Lara sold nothing herself this month: no own row on her Targets.
    expect((await read<TargetList>("lara", "/api/targets")).rows.some((one) => one.own)).toBe(false);
  });

  it("gives a lead's row on Targets no HQ, though her record has a territory named after her", async () => {
    // 28 Nov, the walk: Honey, the Sales Coach, read "tl6 · ON SITE".
    await db.execute(
      sql`with made as (insert into area (channel_id, name, cities) values ((select id from channel where code = 'TS'), 'Lara', '{}') returning id)
        update person set area_id = (select id from made) where id = ${ids.lara}`,
    );
    const lara = (await read<TargetList>("rosa", "/api/targets")).rows.find((one) => one.personId === ids.lara);
    expect(lara?.area).toBeNull();
    expect(lara?.own).toBeFalsy();
    // A MedRep's keeps hers.
    expect((await read<TargetList>("rosa", "/api/targets")).rows.find((one) => one.personId === ids.joy)?.area).toBeTruthy();
  });

  it("counts the head's own customers on her own page, and lists the same ones there", async () => {
    // 28 Nov, the walk: Javed's own page said "Customers 0 · +0 new" though he ordered for a new hospital.
    const board = await read<TeamBoard>("rosa", "/api/team/board");
    const card = board.seats.find((one) => one.seatId === seats.rosa);
    const list = await read<SeatCustomers>("rosa", `/api/team/seat/${seats.rosa}/customers`);
    // Her own doctor (ordered from her seat) and the doctor she visited (added by her), both in no HQ.
    expect(list.rows.map((one) => one.name)).toEqual(expect.arrayContaining(["Dr. Own Line", "Dr. Own Visit"]));
    expect(list.rows.find((one) => one.name === "Dr. Own Line")).toMatchObject({ kind: "doctor", orders: 1 });
    expect(card?.customers).toBe(list.rows.length);
    expect(card?.newCustomers).toBeGreaterThanOrEqual(2);
    // An HQ's seat lists its HQ's customers elsewhere; another team's lead may not read hers.
    expect((await read<SeatCustomers>("rosa", `/api/team/seat/${seats.joy}/customers`)).rows).toEqual([]);
    expect((await get("daniel", `/api/team/seat/${seats.rosa}/customers`)).status).toBe(403);
  });

  it("leaves a customer a team lead or a head adds in no HQ, whichever team's towns name its city", async () => {
    const areaOf = async (id: number) =>
      (await rows<{ area: number | null }>(db, sql`select area_id::int as area from customer where id = ${id}`))[0]?.area;
    const add = async (who: string, name: string, city: string) => {
      const response = await post(who, "/api/customers", { kind: "patient", name, city });
      expect(response.status, await response.clone().text()).toBe(200);
      return ((await response.json()) as { id: number }).id;
    };
    const [makati] = await rows<{ id: number }>(db, sql`select area_id::int as id from seat where id = ${seats.mia}`);
    expect(makati?.id).toBeTruthy();
    // Management's: the one HQ whose towns name the city, as before.
    expect(await areaOf(await add("sarla", "Own Line Sarla Patient", "Makati"))).toBe(makati?.id);
    // A MedRep's: her own HQ, wherever the city.
    expect(await areaOf(await add("mia", "Own Line Mia Patient", "Cebu City"))).toBe(makati?.id);
    // A team lead's and a head's: their own, in no HQ.
    const daniel = await add("daniel", "Own Line Daniel Patient", "Makati");
    expect(await areaOf(daniel)).toBeNull();
    expect(await areaOf(await add("rosa", "Own Line Rosa Patient", "Cebu City"))).toBeNull();
    // When an area's towns are changed, a lead's own customer stays his (29 Nov: a town change
    // pulled them into the town's HQ); a customer in no HQ added by anyone else is still claimed.
    // Two hospitals in a town the hospitals' area is about to take (Pasig): the one Daniel (a team
    // lead) added himself stays his; the one Management added in no HQ joins the area.
    const [own] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Own Line Daniel Pasig Hospital', 'hospital', 'Pasig', ${ids.daniel}) returning id::int as id`,
    );
    const [stray] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Own Line Stray Hospital', 'hospital', 'Pasig', ${ids.sarla}) returning id::int as id`,
    );
    const { updateArea } = await import("../org/service");
    const [cities] = await rows<{ cities: string[] }>(db, sql`select cities from area where id = ${makati?.id}`);
    await updateArea(db, { id: 0, role: "admin", name: "Admin" } as Me, makati?.id as number, { cities: [...(cities?.cities ?? []), "Pasig"] });
    expect(await areaOf(own?.id as number)).toBeNull();
    expect(await areaOf(daniel)).toBeNull();
    expect(await areaOf(stray?.id as number)).toBe(makati?.id);
  });

  it("counts a lead's own Zoho invoice on Sales vs target and Headquarters, in her own box", async () => {
    // Lara's lead seat given a territory of its own and Zoho's salesperson tied to it, as the Admin can.
    await db.execute(
      sql`with made as (insert into area (channel_id, name, cities) values ((select id from channel where code = 'TS'), 'TS | Lara own', '{}') returning id)
        update seat set area_id = (select id from made) where id = ${seats.lara}`,
    );
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('TS | OWN LARA', ${seats.lara})`);
    const patient = await customer("Own Line Zoho Patient", "patient", ids.lara as number);
    // Zoho's invoice of today under that name: ₱560 with VAT, ₱500 without.
    const [doc] = await rows<{ id: number }>(
      db,
      sql`insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance, fields)
        values ('invoice', 'z-own-lara-1', 'INV-OWN-LARA-1', ${today}::date, ${today}::date, 'sent', ${patient}, 56000, 56000,
          '{"Sales Person": "TS | OWN LARA"}'::jsonb) returning id::int as id`,
    );
    await db.execute(sql`insert into book_line (doc_id, n, item_name, qty, amount) values (${doc?.id}, 1, 'Zoho medicine 5 mg', 1, 50000)`);

    const data = await read<SalesVsTarget>("rosa", "/api/team/sales-vs-target");
    const lara = data.channels.flatMap((one) => one.hqs).find((one) => one.seatId === seats.lara);
    expect(lara).toMatchObject({ hq: "Own work", person: "Lara", target: null, sold: 50000, today: 50000, own: true });
    expect(data.total.sold).toBe(sum(data.channels, (one) => one.sold));
    const hq = await read<Headquarters>("rosa", "/api/headquarters");
    expect(hq.own.find((one) => one.seatId === seats.lara)).toEqual({ seatId: seats.lara, person: "Lara", sold: 50000, today: 50000 });
    expect(hq.sold).toBe(sum(hq.channels, (one) => one.sold) + sum(hq.own, (one) => one.sold));
    expect(hq.sold).toBe(data.total.sold);
  });

  it("gives a lead's own line from Zoho's orders too, so How the month's orders came still adds up", async () => {
    // Lara's seat as above (a territory, Zoho's salesperson tied to it): a Zoho order of this month.
    const patient = await customer("Own Line Zoho Buyer", "patient", ids.lara as number);
    const before = await read<OrderWays>("rosa", "/api/team/ways");
    await past({ seller: "TS | OWN LARA", customer: patient, day: today, source: "Patient order referred by doctor", doctor: "Dr. Own Zoho", total: 66000 });
    const ways = await read<OrderWays>("rosa", "/api/team/ways");
    // The month counts it...
    expect({ orders: ways.orders - before.orders, value: ways.value - before.value }).toEqual({ orders: 1, value: 66000 });
    // ...so her own line shows it, and the lines add up to the month.
    expect(ways.people.find((one) => one.seatId === seats.lara)).toMatchObject({ hq: "Own work", person: "Lara", own: true, orders: 1, value: 66000 });
    expect(sum(ways.people, (one) => one.value)).toBe(ways.value);
  });

  it("still shows a lead's own sales when the box in view has no HQ", async () => {
    // A box under Rosa's with only its lead's seat: no HQ in it.
    const [box] = await rows<{ id: number }>(
      db,
      sql`insert into org_unit (name, kind, parent_id, channel_id, sort)
        select 'Own Line Box', 'team', u.id, u.channel_id, 99 from org_unit u where u.id = ${rxUnit} returning id::int as id`,
    );
    const [seat] = await rows<{ id: number }>(
      db,
      sql`insert into seat (unit_id, title, module, lead, sort) values (${box?.id}, 'Box lead', 'medrep', true, 1) returning id::int as id`,
    );
    const [lead] = await rows<{ id: number }>(
      db,
      // Never signs in here: no password of its own.
      sql`insert into person (name, email, password_hash, role, reports_to, active)
        values ('Box Lead', 'box.lead@2mg.test', 'no-login', 'team_lead', ${ids.rosa}, true) returning id::int as id`,
    );
    await db.execute(sql`insert into seat_holder (seat_id, person_id, kind, starts_on) values (${seat?.id}, ${lead?.id}, 'holder', ${first}::date)`);
    const buyer = await customer("Own Line Box Buyer", "patient", lead?.id as number);
    const sold = await order({ seat: seat?.id as number, customer: buyer, by: lead?.id as number, total: 45000, status: "ready_for_dispatch", source: "Doctor order" });
    await invoice(sold, buyer, 45000, lead?.id as number);

    const target = await read<SalesVsTarget>("rosa", `/api/team/sales-vs-target?unit=${box?.id}`);
    expect(target.channels.flatMap((one) => one.hqs)).toEqual([
      { seatId: seat?.id, hq: "Own work", person: "Box Lead", personId: lead?.id, target: null, sold: 45000, today: 45000, own: true },
    ]);
    expect(target.total).toEqual({ target: null, sold: 45000, today: 45000 });
    const hq = await read<Headquarters>("rosa", `/api/headquarters?unit=${box?.id}`);
    expect(hq).toMatchObject({ channels: [], own: [{ seatId: seat?.id, person: "Box Lead", sold: 45000, today: 45000 }], sold: 45000, today: 45000 });
    const ways = await read<OrderWays>("rosa", `/api/team/ways?unit=${box?.id}`);
    expect(ways.people).toMatchObject([{ seatId: seat?.id, hq: "Own work", own: true, orders: 1, value: 45000 }]);
  });
});

describe("each HQ's target and doctors this month (28 Nov)", () => {
  it("gives each HQ its month's target: the holder's own, else the seat's", async () => {
    const hqs = async (month?: string) =>
      (await read<Headquarters>("rosa", `/api/headquarters${month ? `?month=${month}` : ""}`)).channels.flatMap((one) => one.hqs);
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by) values (${ids.joy}, ${first}::date, 5000000, ${ids.rosa})
        on conflict (person_id, month) do update set amount = excluded.amount`,
    );
    // Kim's HQ: the seat's target (the sheet's) while Kim has none of her own.
    await db.execute(sql`insert into seat_target (seat_id, month, amount, set_by) values (${seats.kim}, ${first}::date, 3000000, ${ids.rosa})`);
    let now = await hqs();
    expect(now.find((one) => one.seatId === seats.joy)?.target).toBe(5000000);
    expect(now.find((one) => one.seatId === seats.kim)?.target).toBe(3000000);
    await db.execute(sql`insert into sales_target (person_id, month, amount, set_by) values (${ids.kim}, ${first}::date, 4000000, ${ids.rosa})`);
    now = await hqs();
    expect(now.find((one) => one.seatId === seats.kim)?.target).toBe(4000000);
    // The same as Sales vs target says.
    const svt = (await read<SalesVsTarget>("rosa", "/api/team/sales-vs-target")).channels.flatMap((one) => one.hqs);
    for (const seatId of [seats.joy, seats.kim]) expect(now.find((one) => one.seatId === seatId)?.target).toBe(svt.find((one) => one.seatId === seatId)?.target);
    // Last month had none set.
    expect((await hqs(lastMonthDay.slice(0, 7))).find((one) => one.seatId === seats.joy)?.target).toBeNull();
  });

  it("counts the doctors who wrote this month by either way, each once", async () => {
    const joyHq = async () =>
      (await read<Headquarters>("rosa", "/api/headquarters")).channels.flatMap((one) => one.hqs).find((one) => one.seatId === seats.joy);
    const before = (await joyHq())?.doctorsMonth ?? 0;
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | OWN JOY', ${seats.joy})`);
    const one = await customer("Dr. Hq Month One", "doctor", ids.joy as number);
    const patient = await customer("Hq Month Patient", "patient", ids.joy as number);
    const seller = "RX | OWN JOY";
    // Dr. One bought (dispense) and, through a guarantee letter, sent a patient (referral): one doctor.
    await past({ seller, customer: one, day: today, source: "Doctor order", total: 100000 });
    await past({ seller, customer: patient, day: today, source: "PCSO", doctor: "Dr. Hq Month One", total: 40000 });
    // Dr. Two sent a patient.
    await past({ seller, customer: patient, day: today, source: "Patient order referred by doctor", doctor: "Dr. Hq Month Two", total: 50000 });
    // Not this month's; and a doctor named on an order of no doctor's way.
    await past({ seller, customer: patient, day: lastMonthDay, source: "Patient order referred by doctor", doctor: "Dr. Hq Month Three", total: 30000 });
    await past({ seller, customer: patient, day: today, source: "Walk in", doctor: "Dr. Hq Month Four", total: 20000 });
    const after = await joyHq();
    // Dr. One on file, Dr. Two typed, and "Dr. Hq Month One" typed on the letter's Zoho order: a
    // typed name is never matched to a record by its name (27 Nov, 29 Nov: a doctor is his record,
    // never name-guessing), so 3.
    expect((after?.doctorsMonth ?? 0) - before).toBe(3);
    expect(after?.dispense.month.doctors).toBeGreaterThanOrEqual(1);
    expect(after?.referral.month.doctors).toBeGreaterThanOrEqual(2);
    // A patient Dr. One sent through this CRM (his record on the order) is the same doctor, counted
    // once across his two ways: still 3.
    const sent = await order({ seat: seats.joy as number, customer: patient, by: ids.joy as number, total: 20000, source: "Patient order referred by doctor" });
    await db.execute(sql`update sales_order set doctor_id = ${one} where id = ${sent}`);
    expect(((await joyHq())?.doctorsMonth ?? 0) - before).toBe(3);
  });
});
