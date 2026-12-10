import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { divisionOfChannel } from "../orders/divisions";
import { seedDemo } from "../seed";
import { took } from "./service";
import type {
  CustomerList,
  Me,
  MyOrders,
  OrderForList,
  OrgTree,
  SeatOwed,
  SeatSold,
  TeamActivity,
  TeamBoard,
  TeamTerritories,
} from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicineId: number;

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const signIn = async (who: string, email = `${who}@2mg.test`, password = PASSWORD) => {
  const response = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  cookies[who] = response.headers.get("set-cookie")?.split(";")[0] as string;
};
const board = (who: string, query = "") => read<TeamBoard>(who, `/api/team/board${query}`);
const tree = () => read<OrgTree>("naresh", "/api/org");
const order = async (who: string, customerId: number, qty = 5) =>
  (
    (await (
      await send(who, "/api/orders", {
        customerId,
        items: [{ medicineId, qty, priceKind: "hospital" }],
      })
    ).json()) as { id: number }
  ).id;
const customer = async (name: string, city: string) =>
  (
    (await (await send("sarla", "/api/customers", { kind: "hospital", name, city })).json()) as {
      id: number;
    }
  ).id;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "daniel", "vanessa", "ryan", "sarla"]) await signIn(name);
  const [medicine] = await rows<{ id: number }>(
    db,
    sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
  );
  medicineId = medicine?.id as number;
});

describe("a team lead's team", () => {
  it("is every seat under them, empty ones too, with where their orders stand", async () => {
    const ncr1 = (await tree()).units.find((unit) => unit.name === "NCR 1");
    await send("helen", "/api/org/seats", {
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      newArea: { name: "HOS | Quezon City", cities: ["Quezon City"] },
    });
    const pasay = await customer("Pasay City General", "Pasay");
    const qc = await customer("East Avenue Medical Center", "Quezon City");
    const first = await order("ryan", pasay);
    await order("ryan", pasay, 3);
    // The team lead places the empty seat's order himself.
    await order("daniel", qc, 2);
    const held = await order("ryan", pasay, 7);
    expect(
      (await send("sarla", `/api/orders/${held}/hold`, { reason: "Price to check" })).status,
    ).toBe(200);

    const seen = await board("daniel");
    expect(seen.lead).toMatchObject({ name: "Daniel", units: ["NCR 1"], covering: [] });
    expect(seen.units.map((unit) => unit.name)).toEqual(["NCR 1"]);
    const ryan = seen.seats.find((seat) => seat.person?.name === "Ryan");
    expect(ryan?.area?.name).toBe("HOS | Pasay");
    expect(ryan?.stages).toMatchObject({ management: 2, held: 1 });
    expect(ryan?.placed).toBe(3);
    expect(ryan?.oldest?.status).toBe("pending_approval");
    const empty = seen.seats.find((seat) => !seat.person);
    expect(empty?.area?.name).toBe("HOS | Quezon City");
    expect(empty?.stages.management).toBe(1);
    expect(empty?.customers).toBe(1);
    expect(seen.totals).toMatchObject({ waiting: 3, stopped: 1, vacant: 1, placed: 4 });
    // The order and seat needs; a scorecard one may follow, by the day of the month.
    expect(seen.needs.filter((need) => need.kind !== "score").map((need) => need.kind)).toEqual(["held", "vacant"]);
    expect(seen.needs[1]?.why).toContain("1 customer and 1 open order wait with you");
    // Named by its HQ, never the territory's Zoho-era name (PLAN 265).
    expect(seen.needs[1]?.who).toBe("MedRep · Quezon City");

    // One seat's orders and customers, for the person's page.
    const mine = await read<MyOrders>("daniel", `/api/orders/mine?seat=${empty?.seatId}`);
    expect(mine.counts.all).toBe(1);
    expect(mine.cards[0]?.customer).toBe("East Avenue Medical Center");
    // Its HQ, from the seat it was placed from, before the seller's name (PLAN 268).
    expect(mine.cards[0]?.hq).toBe("Quezon City");
    const theirs = await read<CustomerList>("daniel", `/api/customers?seat=${ryan?.seatId}`);
    expect(theirs.rows.map((row) => row.name)).toContain("Pasay City General");
    expect(theirs.rows.map((row) => row.name)).not.toContain("East Avenue Medical Center");
    // A MedRep can't read another seat's orders by naming it.
    const other = await read<MyOrders>("ryan", `/api/orders/mine?seat=${empty?.seatId}`);
    expect(other.counts.all).toBe(0);
    expect(first).toBeGreaterThan(0);
  });

  it("is late when an order stands too long at its step, and sent back first", async () => {
    const pasay = await customer("Pasay Late Hospital", "Pasay");
    const late = await order("ryan", pasay);
    await db.execute(
      // Ten days back holds more than Management's four working hours, whatever day it runs.
      sql`update sales_order set status_since = now() - interval '10 days' where id = ${late}`,
    );
    const back = await order("ryan", pasay, 4);
    expect(
      (await send("sarla", `/api/orders/${back}/send_back`, { reason: "Wrong price" })).status,
    ).toBe(200);
    const seen = await board("daniel");
    expect(seen.needs[0]).toMatchObject({
      kind: "sent_back",
      orderId: back,
      who: "Ryan",
      why: "Management sent it back to Ryan: Wrong price",
    });
    const flagged = seen.needs.find((need) => need.orderId === late);
    expect(flagged?.kind).toBe("late");
    // How long, in office hours as Speed counts it (29 Nov): ten days hold more than its four
    // working hours and far fewer than the clock's 240 hours, whatever day it runs.
    expect(flagged?.minutes).toBeGreaterThan(4 * 60);
    expect(flagged?.minutes).toBeLessThan(10 * 24 * 60 * 0.5);
    expect(flagged?.why).toBe(`At Management for ${took(flagged?.minutes ?? 0)} in office hours`);
  });

  it("is every team under a head; the CEO picks any box; a MedRep has none", async () => {
    const head = await board("vanessa");
    // The Patient Assistance Program is its own channel, not the hospitals' head's.
    expect(head.units.map((unit) => unit.name)).toEqual(["Hospital Division", "NCR 1", "Mindanao"]);
    expect(head.seats.some((seat) => seat.person?.name === "Daniel" && seat.lead)).toBe(true);
    expect(head.seats.some((seat) => seat.person?.name === "Ryan")).toBe(true);
    // Mindanao's lead seat is empty: it is Vanessa's to fill or cover.
    expect(
      head.seats.some(
        (seat) =>
          seat.lead &&
          !seat.person &&
          seat.unitId === head.units.find((unit) => unit.name === "Mindanao")?.id,
      ),
    ).toBe(true);
    const ncr1 = (await tree()).units.find((unit) => unit.name === "NCR 1");
    const one = await board("naresh", `?unit=${ncr1?.id}`);
    expect(one.units.map((unit) => unit.name)).toEqual(["NCR 1"]);
    expect((await get("ryan", "/api/team/board")).status).toBe(403);
    // The CEO with no box asked sees the whole company; a head opens a team under them, not another.
    const company = await board("naresh");
    expect(company.viewing).toBe("2MG Inc.");
    expect(company.path).toEqual([{ id: company.rootIds[0], name: "2MG Inc." }]);
    expect(company.seats.some((seat) => seat.person?.name === "Sarla")).toBe(true);
    const down = await board("vanessa", `?unit=${ncr1?.id}`);
    expect(down.path.map((one) => one.name)).toEqual(["Hospital Division", "NCR 1"]);
    expect(down.seats.every((seat) => seat.unitId === ncr1?.id)).toBe(true);
    const rx = (await tree()).units.find((unit) => unit.name === "Prescription Business");
    expect((await get("vanessa", `/api/team/board?unit=${rx?.id}`)).status).toBe(403);
  });

  it("counts each person once on the team switch, as the board counts them (29 Nov)", async () => {
    // The check: Honey's two seats made "All · my 2 teams (15)" beside Whole business's "14 people";
    // the company's All said 112 beside its 110. Daniel takes Mindanao's empty lead seat too.
    const units = (await tree()).units;
    const mindanao = units.find((unit) => unit.name === "Mindanao");
    const [daniel] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'daniel@2mg.test'`);
    const [seat] = await rows<{ id: number }>(
      db,
      sql`select s.id::int as id from seat s where s.unit_id = ${mindanao?.id} and s.lead and s.active
        and not exists (select 1 from seat_holder h where h.seat_id = s.id and h.ends_on is null) limit 1`,
    );
    await db.execute(
      sql`insert into seat_holder (seat_id, person_id, kind, starts_on) values (${seat?.id}, ${daniel?.id}, 'holder', current_date)`,
    );
    for (const who of ["vanessa", "naresh"]) {
      const counts = await read<{ whole: number; units: { id: number; people: number }[] }>(who, "/api/team/switch-people");
      const whole = await board(who);
      expect(counts.whole).toBe(whole.totals.people);
      // Daniel once in the whole, though two of its seats are his.
      expect(whole.seats.filter((one) => one.person?.id === daniel?.id).length).toBe(2);
      for (const unit of counts.units.slice(0, 6)) {
        const one = await board(who, `?unit=${unit.id}`);
        expect(unit.people, `${who} unit ${unit.id}`).toBe(one.totals.people);
      }
    }
    // A MedRep has no switch.
    expect(await read<{ whole: number; units: unknown[] }>("ryan", "/api/team/switch-people")).toEqual({ whole: 0, units: [] });
    await db.execute(sql`update seat_holder set ends_on = current_date - 1 where seat_id = ${seat?.id} and person_id = ${daniel?.id}`);
  });

  it("keeps a seat's orders with the team when its MedRep moves to another team", async () => {
    const pasay = await customer("Pasay Moved Hospital", "Pasay");
    const sold = await order("ryan", pasay);
    const mindanao = (await tree()).units.find((unit) => unit.name === "Mindanao");
    const spare = (await (
      await send("helen", "/api/org/seats", {
        unitId: mindanao?.id,
        title: "MedRep",
        module: "medrep",
      })
    ).json()) as { seatId: number };
    const ryan = (await read<{ me: Me }>("ryan", "/api/me")).me.id;
    expect(
      (await send("helen", `/api/org/seats/${spare.seatId}/fill`, { personId: ryan })).status,
    ).toBe(200);
    // Ryan now reports to Vanessa (Mindanao has no lead); his Pasay order stays in Daniel's team.
    expect((await read<{ me: Me }>("ryan", "/api/me")).me.reportsTo?.name).toBe("Vanessa");
    expect((await get("daniel", `/api/orders/${sold}`)).status).toBe(200);
    const seen = await board("daniel");
    const pasaySeat = seen.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    expect(pasaySeat?.person).toBeNull();
    expect(pasaySeat?.stages.management).toBeGreaterThan(0);
  });

  it("lets a team lead place an order in one of their MedReps' names, not anyone else's", async () => {
    // Ryan moved to Mindanao above, so he is now under Vanessa, the head.
    const pasay = await customer("Pasay For Ryan Hospital", "Pasay");
    const ryan = (await read<{ me: Me }>("ryan", "/api/me")).me.id;
    const sarla = (await read<{ me: Me }>("sarla", "/api/me")).me.id;
    const list = await read<OrderForList>("vanessa", `/api/orders/for?customerId=${pasay}`);
    expect(list.can).toBe(true);
    expect(list.medreps.map((rep) => rep.name)).toContain("Ryan");
    // A MedRep may raise one for a colleague too (9 Dec, change log 388), never for themselves twice.
    const ryans = await read<OrderForList>("ryan", "/api/orders/for");
    expect(ryans.can).toBe(true);
    expect(ryans.medreps.map((rep) => rep.id)).not.toContain(ryan);
    const placed = (await (
      await send("vanessa", "/api/orders", {
        customerId: pasay,
        medrepId: ryan,
        items: [{ medicineId, qty: 2, priceKind: "hospital" }],
      })
    ).json()) as { id: number };
    const [order] = await rows<{ medrepId: number; raisedBy: number; division: string | null }>(
      db,
      sql`select medrep_id::int as "medrepId", raised_by::int as "raisedBy", division from sales_order where id = ${placed.id}`,
    );
    expect(order?.medrepId).toBe(ryan);
    // Booked under Ryan's own channel (Hospital), whoever placed it.
    const [his] = await rows<{ code: string | null }>(
      db,
      sql`select ch.code from person p left join channel ch on ch.id = p.channel_id where p.id = ${ryan}`,
    );
    expect(order?.division).toBe(divisionOfChannel(his?.code) || null);
    const wrong = await send("vanessa", "/api/orders", {
      customerId: pasay,
      medrepId: sarla,
      items: [{ medicineId, qty: 2, priceKind: "hospital" }],
    });
    expect(wrong.status).toBe(400);
  });
});

describe("the map's territories", () => {
  it("reads each area's cities as places, with who covers it and under whom, in the viewer's scope", async () => {
    const ncr1 = (await tree()).units.find((unit) => unit.name === "NCR 1");
    const made = await send("helen", "/api/org/seats", {
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      newArea: { name: "HOS | Map test", cities: ["Pasay", "Makati", "Nowhere Town"] },
    });
    expect(made.ok).toBe(true);
    // The Zoho way of writing a place: "Gen San" is General Santos, "Davao South" Davao del Sur.
    const south = await send("helen", "/api/org/seats", {
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      newArea: { name: "HOS | Map test south", cities: ["Gen San", "Davao South"] },
    });
    expect(south.ok).toBe(true);
    const company = await read<TeamTerritories>("naresh", "/api/team/territories");
    const mine = company.territories.find((one) => one.area === "HOS | Map test");
    // Nobody sits in it yet; NCR 1's lead is who it is under; a name not known is listed apart.
    expect(mine?.holder).toBeNull();
    expect(mine?.lead).toBe("Daniel");
    expect(mine?.places).toEqual(["Pasay City", "City of Makati"]);
    expect(mine?.shapes).toEqual(["1381100000", "1380300000"]);
    expect(mine?.unread).toEqual(["Nowhere Town"]);
    const other = company.territories.find((one) => one.area === "HOS | Map test south");
    expect(other?.places).toEqual(["City of General Santos", "Davao del Sur"]);
    expect(other?.unread).toEqual([]);
    // The head of the hospitals sees it; not another head's box; a MedRep has no team map.
    const head = await read<TeamTerritories>("vanessa", "/api/team/territories");
    expect(head.territories.some((one) => one.seatId === mine?.seatId)).toBe(true);
    const rx = (await tree()).units.find((unit) => unit.name === "Prescription Business");
    expect((await get("vanessa", `/api/team/territories?unit=${rx?.id}`)).status).toBe(403);
    expect((await get("ryan", "/api/team/territories")).status).toBe(403);
  });
});

describe("Whole business's medicines sold", () => {
  it("counts what was invoiced in the days picked, without VAT, this CRM's lines and Zoho's", async () => {
    const today = todayManila();
    const before = await board("daniel");
    const pasay = before.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    // One of the orders placed from Pasay above: its medicine, and its lines' value without VAT.
    const [placed] = await rows<{ orderId: number; customerId: number; total: number; name: string; qty: number; net: number }>(
      db,
      sql`select o.id::int as "orderId", o.customer_id::int as "customerId", o.total::int as total,
          min(m.name || coalesce(' ' || m.strength, '')) as name, sum(oi.qty)::float8 as qty,
          sum(round(oi.qty::numeric * oi.unit_price / case when coalesce(oi.vat_then, m.vat) = 'vat12' then 1.12 else 1 end))::float8 as net
        from sales_order o join order_item oi on oi.order_id = o.id join medicine m on m.id = oi.medicine_id
        where o.seat_id = ${pasay?.seatId} and o.status = 'pending_approval'
        group by o.id order by o.id limit 1`,
    );
    // Placed is not sold: nothing is invoiced yet.
    expect(before.topMedicines.find((one) => one.name === placed?.name)).toBeUndefined();

    const [invoice] = await rows<{ id: number }>(
      db,
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, by_person)
        values ('INV-BOARD-1', ${placed?.orderId}, ${placed?.customerId}, '2mg', 'days', ${today}::date, ${today}::date, ${placed?.total},
          (select id from person order by id limit 1)) returning id::int as id`,
    );
    // Zoho's invoice under the seat's Zoho name (its lines are without VAT); a void one is not sold.
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('HOS | BOARD TEST', ${pasay?.seatId})`);
    const zoho = async (zohoId: string, status: string, item: string) => {
      const [doc] = await rows<{ id: number }>(
        db,
        sql`insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance, fields)
          values ('invoice', ${zohoId}, ${zohoId}, ${today}::date, ${today}::date, ${status}, ${placed?.customerId}, 11200000, 11200000,
            '{"Sales Person": "HOS | BOARD TEST"}'::jsonb) returning id::int as id`,
      );
      await db.execute(sql`insert into book_line (doc_id, n, item_name, qty, amount) values (${doc?.id}, 1, ${item}, 4, 10000000)`);
    };
    await zoho("z-board-1", "sent", "Board test medicine 5 mg");
    await zoho("z-board-2", "void", "Board void medicine 5 mg");

    const after = await board("daniel");
    // The CRM's line by its value without VAT: the same as the invoice's sold.
    const [sold] = await rows<{ net: number }>(db, sql`select net::float8 as net from sale_invoice where source = 'crm' and id = ${invoice?.id}`);
    expect(after.topMedicines.find((one) => one.name === placed?.name)).toMatchObject({ qty: placed?.qty, value: placed?.net });
    expect(placed?.net).toBe(sold?.net);
    expect(after.topMedicines.find((one) => one.name === "Board test medicine 5 mg")).toMatchObject({ qty: 4, value: 10000000 });
    expect(after.topMedicines.some((one) => one.name === "Board void medicine 5 mg")).toBe(false);
    // Only the days picked.
    const past = await board("daniel", "?from=2020-01-01&to=2020-01-31");
    expect(past.topMedicines).toEqual([]);
  });

  it("leaves advance pay Finance hasn't checked out of a seat's \"They owe\" and the board, as dues.ts says (29 Nov)", async () => {
    const seen = await board("daniel");
    const pasay = seen.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    const [ryan] = await rows<{ id: number; customer: number }>(
      db,
      sql`with p as (select id from person where email = 'ryan@2mg.test'),
        c as (insert into customer (name, kind, added_by) select 'Advance Seat Patient', 'patient', p.id from p returning id)
        select p.id::int as id, c.id::int as customer from p, c`,
    );
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, submitted_at)
        values (${ryan?.customer}, ${ryan?.id}, ${ryan?.id}, ${pasay?.seatId}, 'finance_check', 'advance', 123400, now()) returning id::int as id`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('INV-SEAT-ADV', ${made?.id}, ${ryan?.customer}, '2mg', 'advance', current_date - 3, current_date - 3, 123400, 'open', ${ryan?.id})`,
    );
    const after = await board("daniel");
    const pasayAfter = after.seats.find((seat) => seat.seatId === pasay?.seatId);
    expect(pasayAfter?.owed).toBe(pasay?.owed);
    expect(pasayAfter?.overdue).toBe(pasay?.overdue);
    expect(after.totals.owed).toBe(seen.totals.owed);
    // Said apart and named beside the owed figure (29 Nov, the re-check: Whole business kept quiet).
    expect(after.totals.awaitingCheck).toEqual({ amount: (seen.totals.awaitingCheck?.amount ?? 0) + 123400, orders: (seen.totals.awaitingCheck?.orders ?? 0) + 1 });
    expect((await read<SeatOwed>("daniel", `/api/team/seat/${pasay?.seatId}/owed`)).owed).toBe(pasay?.owed);
    // Once Finance has checked the money it is owed (and late, its due day gone).
    await db.execute(sql`update sales_order set finance_checked_at = now(), status = 'ready_for_dispatch' where id = ${made?.id}`);
    const checked = await board("daniel");
    expect(checked.seats.find((seat) => seat.seatId === pasay?.seatId)?.owed).toBe((pasay?.owed ?? 0) + 123400);
    expect(checked.totals.overdue).toBe(seen.totals.overdue + 123400);
    expect(checked.totals.awaitingCheck).toEqual(seen.totals.awaitingCheck);
    expect((await read<SeatOwed>("daniel", `/api/team/seat/${pasay?.seatId}/owed`)).owed).toBe((pasay?.owed ?? 0) + 123400);
  });

  it("opens a person's \"They owe\" customer by customer, adding up to the board's figure (28 Nov)", async () => {
    const seen = await board("daniel");
    const pasay = seen.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    // This CRM's open invoice and Zoho's unpaid one above, on the seat and its HQ's customer.
    expect(pasay?.owed).toBeGreaterThan(11200000);
    const owed = await read<SeatOwed>("daniel", `/api/team/seat/${pasay?.seatId}/owed`);
    expect(owed.owed).toBe(pasay?.owed);
    expect(owed.overdue).toBe(pasay?.overdue);
    expect(owed.rows.reduce((sum, one) => sum + one.owed, 0)).toBe(pasay?.owed);
    expect(owed.rows.find((one) => one.name === "Pasay City General")).toMatchObject({ kind: "hospital", invoices: 2 });
    // Another seat's customers are not in it; a seller can't read the team's.
    for (const seat of seen.seats.filter((one) => one.seatId !== pasay?.seatId)) {
      const other = await read<SeatOwed>("daniel", `/api/team/seat/${seat.seatId}/owed`);
      expect(other.owed).toBe(seat.owed);
    }
    expect((await get("ryan", `/api/team/seat/${pasay?.seatId}/owed`)).status).toBe(403);
  });

  it("opens a person's \"Sold\" invoice by invoice, adding up to the board's figure (30 Nov)", async () => {
    // A sale on Pasay's seat this month: an invoice made for an order of its customer.
    const seen0 = await board("daniel");
    const pasay0 = seen0.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    const [buyer] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'Pasay City General'`);
    const [rep] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    const today = todayManila();
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, order_type, submitted_at)
        values ('2MG-SOLD-1', ${buyer?.id}, ${rep?.id}, ${rep?.id}, ${pasay0?.seatId}, 'completed', 'cod', 0, 'no_po', now()) returning id::int as id`,
    );
    await db.execute(
      sql`insert into order_item (order_id, medicine_id, qty, list_price, unit_price, price_kind) values (${made?.id}, ${medicineId}, 2, 56000, 56000, 'hospital')`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
        values ('2MG-SI-SOLD-1', ${made?.id}, ${buyer?.id}, '2mg', 'cod', ${today}::date, ${today}::date, 112000, 0, 'open', ${rep?.id})`,
    );
    const seen = await board("daniel");
    const pasay = seen.seats.find((seat) => seat.area?.name === "HOS | Pasay");
    expect(pasay?.sold).toBeGreaterThan(pasay0?.sold ?? 0);
    const sold = await read<SeatSold>("daniel", `/api/team/seat/${pasay?.seatId}/sold?from=${seen.from}&to=${seen.to}`);
    expect(sold.total).toBe(pasay?.sold);
    expect(sold.rows.reduce((sum, one) => sum + one.sales, 0)).toBe(pasay?.sold);
    expect(sold.rows.find((one) => one.invoice === "2MG-SI-SOLD-1")).toMatchObject({
      source: "crm",
      orderId: made?.id,
      orderCode: "2MG-SOLD-1",
      customer: "Pasay City General",
      day: today,
    });
    // Every seat's list adds up to its Sold; a seller can't read the team's; days out of order refused.
    for (const seat of seen.seats) {
      const other = await read<SeatSold>("daniel", `/api/team/seat/${seat.seatId}/sold?from=${seen.from}&to=${seen.to}`);
      expect(other.total).toBe(seat.sold);
    }
    expect((await get("ryan", `/api/team/seat/${pasay?.seatId}/sold`)).status).toBe(403);
    expect((await get("daniel", `/api/team/seat/${pasay?.seatId}/sold?from=2026-11-30&to=2026-11-01`)).status).toBe(400);
  });

  it("lists what happened lately to the team's orders, newest first, never the notes (30 Nov)", async () => {
    const [made] = await rows<{ id: number; by: number }>(
      db,
      sql`select o.id::int as id, p.id::int as by from sales_order o, person p where o.code = '2MG-SOLD-1' and p.email = 'sarla@2mg.test'`,
    );
    await db.execute(
      sql`insert into order_event (order_id, kind, stage, message, by_person, at) values
        (${made?.id}, 'status', 'approved', 'Approved. Ships from the warehouse.', ${made?.by}, now() + interval '1 minute'),
        (${made?.id}, 'note', null, 'A note between desks.', ${made?.by}, now() + interval '2 minutes'),
        (${made?.id}, 'status', null, 'Put on hold. Reason: test', ${made?.by}, now() + interval '3 minutes')`,
    );
    const seen = await read<TeamActivity>("daniel", "/api/team/activity");
    const ours = seen.rows.filter((one) => one.orderId === made?.id);
    expect(ours.map((one) => one.message)).toEqual(["Put on hold. Reason: test", "Approved. Ships from the warehouse."]);
    expect(ours[1]).toMatchObject({ code: "2MG-SOLD-1", customer: "Pasay City General", seller: "Ryan", stage: "approved", by: "Sarla" });
    expect(ours[0]?.hq).toBeTruthy();
    // Newest first; a seller can't read the team's.
    const times = seen.rows.map((one) => one.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect((await get("ryan", "/api/team/activity")).status).toBe(403);
  });
});
