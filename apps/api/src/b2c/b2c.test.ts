import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { B2cDay, B2cTeam, KpiPanel, LeadDesk, MyKpiLists, MyOrders } from "../types";
import { seedB2cTeam } from "./seed";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  await seedRxTeam(db, PASSWORD);
  expect(await seedB2cTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["mae", "lara", "rosa", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the B2C channel", () => {
  it("a B2C CHC's morning pulse, enquiries waiting oldest first, refills and late replies", async () => {
    const response = await get("mae", "/api/b2c/day");
    expect(response.status).toBe(200);
    const day = (await response.json()) as B2cDay;
    expect(day.pulse.map((one) => one.key)).toEqual(["waiting", "prospects", "refills", "invoice", "uncoded", "late"]);
    expect(day.waiting.map((row) => row.name)).toEqual(["Rosario Lim", "Benjie Santos"]);
    expect(day.waiting[0]?.minutes).toBeGreaterThan(15);
    // Only Mae's own patients, not every patient of the company.
    expect(day.refills.map((row) => row.name).sort()).toEqual(["Manuel Ocampo", "Teresa Villanueva"]);
    expect((await get("ryan", "/api/b2c/day")).status).toBe(403);
    // Each figure opens what it counted (Codex's review, 28 Nov): the enquiries waiting for a reply.
    const waiting = day.pulse.find((one) => one.key === "waiting");
    expect(waiting?.to).toBe("/leads?queue=all&only=waiting");
    const desk = (await (await get("mae", "/api/leads?queue=all&only=waiting")).json()) as LeadDesk;
    expect(desk.cards.map((card) => card.name).sort()).toEqual(day.waiting.map((row) => row.name).sort());
    expect(desk.total).toBe(Number(waiting?.value));
  });

  it("the coach sees each B2C CHC's desk now; a seller can't", async () => {
    for (const head of ["lara", "rosa"]) {
      const team = (await (await get(head, "/api/b2c/team")).json()) as B2cTeam;
      const mae = team.rows.find((row) => row.name === "Mae");
      expect(mae?.waiting).toBe(2);
    }
    expect((await get("mae", "/api/b2c/team")).status).toBe(403);
  });

  // The full check, 29 Nov (I1b #6, I3 #3): each tile opens what it counts, her orders are the
  // ones credited to her seat, and an order of hers on hold or sent back shows on her Home.
  it("each tile opens the rows it counts: the day's invoice, the late replies, her stopped orders", async () => {
    const read = async <T>(path: string) => {
      const response = await get("mae", path);
      expect(response.status, path).toBe(200);
      return (await response.json()) as T;
    };
    const [mae] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'mae@2mg.test'`);
    const [patient] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'Teresa Villanueva'`);
    const maeId = mae?.id as number;
    const order = async (status: string, code: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, code)
            values (${patient?.id}, ${maeId}, ${maeId}, ${status}, 'cod', 120000, ${code}) returning id::int as id`,
        )
      )[0]?.id as number;
    const pulse = (day: B2cDay, key: string) => day.pulse.find((one) => one.key === key);

    let day = await read<B2cDay>("/api/b2c/day");
    // Nothing invoiced on the last working day: the tile is the zero-sales day's call.
    expect(pulse(day, "invoice")).toMatchObject({ value: "No", to: "/to-call?state=late" });
    expect(pulse(day, "invoice")?.list).toBeUndefined();
    const lastDay = day.invoiceDay;
    const invoice = async (orderId: number, code: string) =>
      db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, by_person)
          values (${code}, ${orderId}, ${patient?.id}, '2mg', 'cod', ${lastDay}::date, ${addDays(lastDay, 7)}::date, 120000, ${maeId})`,
      );
    // One invoice that day: the tile opens its order.
    const first = await order("completed", "2MG-B2C-T1");
    await invoice(first, "2MG-SI-B2C-T1");
    day = await read<B2cDay>("/api/b2c/day");
    expect(pulse(day, "invoice")).toMatchObject({ value: "Yes", action: "1 invoice.", to: `/orders/${first}` });
    expect(day.invoices.map((one) => one.orderId)).toEqual([first]);
    // Two: the day's invoices open on the Home, the same ones My KPIs counts for that day.
    const second = await order("completed", "2MG-B2C-T2");
    await invoice(second, "2MG-SI-B2C-T2");
    day = await read<B2cDay>("/api/b2c/day");
    expect(pulse(day, "invoice")).toMatchObject({ value: "Yes", action: "2 invoices.", list: "invoices" });
    const kpis = await read<KpiPanel>(`/api/kpis/me?day=${lastDay}`);
    expect(day.invoices.length).toBe(kpis.ownDay?.orders);
    expect(day.invoices.map((one) => one.orderId).sort()).toEqual(kpis.dayOrders.map((one) => one.orderId).sort());

    // An order on hold and one sent back to her: her Home's "On hold or sent back" counts them, and
    // the list it opens holds the same (it showed none: on hold left every count).
    await order("on_hold", "2MG-B2C-T3");
    const sentBack = await order("draft", "2MG-B2C-T4");
    await db.execute(sql`update sales_order set sent_back_at = now(), sent_back_count = 1 where id = ${sentBack}`);
    await order("pending_approval", "2MG-B2C-T5");
    day = await read<B2cDay>("/api/b2c/day");
    expect(day.orders.held).toBe(2);
    const held = await read<MyOrders>("/api/orders/mine?statuses=on_hold,exception,draft&own=1");
    expect(held.total).toBe(day.orders.held);
    const office = await read<MyOrders>("/api/orders/mine?statuses=pending_approval,finance_check,ready_for_invoice&own=1");
    expect(office.total).toBe(day.orders.atFinance);
    expect(day.orders.atFinance).toBe(1);

    // My KPIs on her Home opens each figure's rows (I1b #5): the rows are as many as the figures.
    const month = lastDay.slice(0, 7);
    const own = (await read<KpiPanel>(`/api/kpis/me?month=${month}`)).own as NonNullable<KpiPanel["own"]>;
    const lists = await read<MyKpiLists>(`/api/my/kpi-lists?month=${month}`);
    expect(lists.invoices.length).toBe(own.ordersInvoiced);
    expect(new Set(lists.invoices.filter((one) => one.newCustomer).map((one) => one.customerId)).size).toBe(own.newCustomers);
    expect(lists.raised.length).toBe(own.ordersRaised);
    expect(lists.held.length).toBe(own.ordersHeld);
    expect(lists.invoices.map((one) => one.orderId)).toEqual(expect.arrayContaining([first, second]));

    // A message at 8:30 this morning answered at 9:00: a late reply, listed with its case.
    const [page] = await rows<{ id: number }>(db, sql`select id::int as id from channel_account where key = 'demo-b2c'`);
    const [lead] = await rows<{ id: number }>(
      db,
      sql`insert into lead (source, name, desk, assigned_to, created_by, chat_account_id, chat_key, awaiting_reply, first_contact_at)
        values ('messenger', 'Late Reply Patient', 'online', ${maeId}, ${maeId}, ${page?.id}, 'demo-late', false, now())
        returning id::int as id`,
    );
    const at = (time: string) => sql`(${`${todayManila()} ${time}`}::timestamp at time zone 'Asia/Manila')`;
    await db.execute(
      sql`insert into lead_message (lead_id, channel, account_id, direction, text, at) values (${lead?.id}, 'messenger', ${page?.id}, 'in', 'Hello po?', ${at("08:30")})`,
    );
    await db.execute(
      sql`insert into lead_message (lead_id, channel, account_id, direction, text, by_person, at)
        values (${lead?.id}, 'messenger', ${page?.id}, 'out', 'Hello po!', ${maeId}, ${at("09:00")})`,
    );
    day = await read<B2cDay>("/api/b2c/day");
    const late = pulse(day, "late");
    expect(late?.list).toBe("late");
    expect(Number(late?.value)).toBe(day.late.length);
    expect(day.late.find((one) => one.leadId === lead?.id)).toMatchObject({ name: "Late Reply Patient", minutes: 30, answered: true });
    // Not the same list as the enquiries waiting for a reply (it opened that one).
    expect(pulse(day, "waiting")?.to).toBe("/leads?queue=all&only=waiting");
    // The coach reads the same counts for her.
    const team = (await (await get("lara", "/api/b2c/team")).json()) as B2cTeam;
    expect(team.rows.find((row) => row.name === "Mae")).toMatchObject({ lateToday: day.late.length, invoicedLastDay: true });
  });
});
