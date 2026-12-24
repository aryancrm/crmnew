// A team lead's (or a head's) team, read from the seats under them in the company's tree: every
// seat, filled or empty, with this month's sales against its holder's target, where its open
// orders stand and how long the oldest has waited, what its customers owe; and the things that
// need the lead now (sent back, on hold, late at a step, overdue, an empty seat's customers). A
// head sees every team under them; the CEO and the Admin any box of the tree. Orders count for
// the seat they were sold from, so an area keeps its history when its MedRep changes.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { notDueSql } from "../finance/dues";
import { NOT_CASH } from "../finance/rules";
import { seesCustomers } from "../customers/service";
import { Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { day, iso } from "../inventory/service";
import { lateNow, notTheDesksStay, passMinutes, waitedAt } from "../orders/clock";
import { STATUS_LABEL } from "../orders/rules";
import { inForce, ledUnits, menuUnits } from "../org/service";
import { VACANT_LEAD_DAYS, vacantSince } from "../org/vacancies";
import { ROLE_LABEL, type Role } from "../people/roles";
import { mapAreasOf, placeByCode, readPlaces } from "../places/psgc";
import type {
  Me,
  OrderStatus,
  OrgUnitKind,
  SeatCustomers,
  SeatOwed,
  SeatSold,
  TeamActivity,
  TeamBoard,
  TeamNeed,
  TeamSeatCard,
  TeamTerritories,
} from "../types";
import { hqOf } from "./hq-name";
import { AGENCY_SHORT } from "../online/journey";
import { agencyOfOrderSql, agencyOwedSql, awaitingCheckSql, notOwedYetSql } from "./owed";

const LEADS: Role[] = ["team_lead", "manager"];
// HR builds the chart, so it reads the whole company's tree too (1 Dec: its Org chart is the
// Company tree, changed with "Edit positions").
const WHOLE: Role[] = ["ceo", "admin", "hr"];

const OPEN = sql`o.status in ('pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing', 'shipped')`;

const ids = (values: number[]): SQL =>
  values.length
    ? sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )
    : sql`0`;

/** Minutes in Speed's words ("<1m", "45m", "3h 20m", "2d 4h"), so a late order's wait reads the same
 *  here as on Speed (29 Nov: it read the plain clock's "2d" for an order 5 working hours late). */
export function took(minutes: number): string {
  const whole = Math.round(minutes);
  if (whole < 1) return "<1m";
  if (whole < 60) return `${whole}m`;
  if (whole < 1440) return `${Math.floor(whole / 60)}h${whole % 60 ? ` ${whole % 60}m` : ""}`;
  const hours = Math.floor((whole % 1440) / 60);
  return `${Math.floor(whole / 1440)}d${hours ? ` ${hours}h` : ""}`;
}

const HELD_BY: Record<string, string> = {
  management: "Management",
  finance: "Finance",
  dispatch: "Dispatch",
};

const STEP_WORD: Partial<Record<OrderStatus, string>> = {
  pending_approval: "At Management",
  finance_check: "With Finance",
  ready_for_invoice: "Waiting for its invoice",
  ready_for_dispatch: "Waiting to be packed",
  packing: "Packed, not shipped",
  shipped: "On the road",
};

/** The seats and boxes a person's team view covers, and its top boxes. The CEO and the Admin see
 *  the whole company or any box and what is under it; a team lead (a head too) the boxes they lead
 *  (or cover) and those under, or one of them; anyone else nothing. */
async function viewOf(
  db: Database,
  me: Me,
  unitId: number | null,
): Promise<{ seatIds: number[]; unitIds: number[]; rootIds: number[] }> {
  const subtree = async (top: number[]) =>
    top.length
      ? (
          await rows<{ id: number }>(
            db,
            sql`with recursive down as (select id from org_unit where id in (${ids(top)}) and active
                union all select u.id from org_unit u join down on u.parent_id = down.id where u.active)
              select distinct id::int as id from down`,
          )
        ).map((row) => row.id)
      : [];
  const seatsIn = async (unitIds: number[], extra: SQL = sql`false`) =>
    (
      await rows<{ id: number }>(
        db,
        sql`select s.id::int as id from seat s where s.active and (s.unit_id in (${ids(unitIds)}) or ${extra})`,
      )
    ).map((row) => row.id);
  if (WHOLE.includes(me.role)) {
    const [company] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from org_unit where kind = 'company' and active`,
    );
    const root = unitId ?? company?.id ?? 0;
    const unitIds = await subtree([root]);
    // The company's own CEO and Admin seats are left out of its figures.
    const seatIds = unitId
      ? await seatsIn(unitIds)
      : (
          await rows<{ id: number }>(
            db,
            sql`select s.id::int as id from seat s where s.active and s.module not in ('ceo', 'admin')`,
          )
        ).map((row) => row.id);
    return { seatIds, unitIds, rootIds: [root] };
  }
  if (!LEADS.includes(me.role))
    throw new Refusal(403, "not_allowed", "My team is for team leads and heads.");
  const led = await ledUnits(db, me);
  if (unitId) {
    if (!led.includes(unitId)) throw new Refusal(403, "not_allowed", "That team isn't under you.");
    const unitIds = await subtree([unitId]);
    return { seatIds: await seatsIn(unitIds), unitIds, rootIds: [unitId] };
  }
  // Their own boxes, plus any seat that reports to them from elsewhere.
  const seatIds = await seatsIn(
    led,
    sql`s.boss_id in (with recursive team as (select id from person where id = ${me.id}
        union all select p.id from person p join team t on p.reports_to = t.id) select id from team)
      or s.id in (select h.seat_id from seat_holder h where h.person_id = ${me.id} and ${inForce("h", todayManila())})`,
  );
  const parents = await rows<{ id: number; parentId: number | null }>(
    db,
    sql`select id::int as id, parent_id::int as "parentId" from org_unit where id in (${ids(led)})`,
  );
  const inLed = new Set(led);
  return {
    seatIds,
    unitIds: led,
    rootIds: parents
      .filter((unit) => unit.parentId === null || !inLed.has(unit.parentId))
      .map((unit) => unit.id),
  };
}

/** The days asked for, checked: this month so far unless picked; at most a year. */
function rangeOf(asked: { from?: string | null; to?: string | null }, today: string) {
  const isDay = (value?: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const from = isDay(asked.from) ? (asked.from as string) : `${today.slice(0, 7)}-01`;
  const to = isDay(asked.to) ? (asked.to as string) : today;
  if (from > to)
    throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > 366) throw new Refusal(400, "invalid", "Pick at most a year.", "from");
  return { from, to, days };
}

const dayList = (from: string, days: number) =>
  Array.from({ length: days }, (_, n) =>
    new Date(Date.parse(`${from}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10),
  );

/** A monthly target shared out over the days of the range that fall in its month. */
function prorated(
  targets: { month: string; amount: number }[],
  from: string,
  to: string,
): number | null {
  if (!targets.length) return null;
  let total = 0;
  for (const { month, amount } of targets) {
    const [y, m] = month.split("-").map(Number) as [number, number];
    const inMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const first = `${month.slice(0, 7)}-01`;
    const last = `${month.slice(0, 7)}-${String(inMonth).padStart(2, "0")}`;
    const start = from > first ? from : first;
    const end = to < last ? to : last;
    if (start > end) continue;
    const days =
      Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) +
      1;
    total += (amount * days) / inMonth;
  }
  return Math.round(total);
}

/** A lead's own line's customers (28 Nov, Aryan: "His own line"), for a seat with no HQ (a lead's):
 *  those its holder added, who sit in no HQ, and those ordered for from the seat. Javed's own page
 *  said "Customers 0" though he ordered for a new hospital. */
const ownCustomerIds = (seat: SQL, holder: SQL): SQL =>
  sql`(select c2.id from customer c2 where c2.area_id is null and c2.added_by = ${holder}
      union select o2.customer_id from sales_order o2 where o2.seat_id = ${seat} and o2.status not in ('draft', 'cancelled'))`;

/** A lead's own work's customers, for their own page's Customers tab (28 Nov, "His own line"); a
 *  seat with an HQ lists its HQ's customers elsewhere (/api/customers?seat=). */
export async function seatOwnCustomers(db: Database, me: Me, seatId: number): Promise<SeatCustomers> {
  const { seatIds } = await viewOf(db, me, null);
  if (!seatIds.includes(seatId)) throw new Refusal(403, "not_allowed", "That seat isn't in your team.");
  if (!seesCustomers(me)) return { rows: [] };
  const holder = sql`(select x.person_id from seat_holder x where x.seat_id = ${seatId} and x.kind = 'holder'
    and ${inForce("x", todayManila())} order by x.starts_on desc, x.id desc limit 1)`;
  const found = await rows<SeatCustomers["rows"][number]>(
    db,
    sql`select c.id::int as id, c.name, c.kind, c.specialty, c.city,
        (select count(*) from sales_order o where o.customer_id = c.id and o.status not in ('draft', 'cancelled'))::int as orders,
        ${iso("(select max(o.created_at) from sales_order o where o.customer_id = c.id and o.status not in ('draft', 'cancelled'))")} as "lastOrderAt"
      from seat s join customer c on c.active and c.id in ${ownCustomerIds(sql`s.id`, holder)}
      where s.id = ${seatId} and s.lead and s.area_id is null
      order by c.name limit 200`,
  );
  return { rows: found };
}

/** What one seat's customers owe, customer by customer (28 Nov, the flow: "They owe" on a person's
 *  page opens what it counts): the very invoices the board counts on the seat (teamBoard's owed),
 *  so the rows add up to its figure: this CRM's open invoices of the seat's orders, cash on delivery
 *  once delivered, past due by the due day (credit from delivery); and Zoho's unpaid invoices of the
 *  customers of the seat's HQ. */
/** The team's orders' latest moves (TeamActivity), for the seats the viewer reads (the same seats as
 *  the board, a team picked or all of theirs): 30 lines, newest first. */
export async function teamActivity(db: Database, me: Me, unitId: number | null): Promise<TeamActivity> {
  const { seatIds } = await viewOf(db, me, unitId);
  // Every line names a customer and opens an order: not for a seat that sees no customer (HR).
  if (seatIds.length === 0 || !seesCustomers(me)) return { rows: [] };
  const found = await rows<TeamActivity["rows"][number] & { area: string | null }>(
    db,
    sql`select e.id::int as id, o.id::int as "orderId", coalesce(o.code, '') as code, c.name as customer,
        rep.name as seller, a.name as area, e.stage, e.message, p.name as by, ${iso("e.at")} as at
      from order_event e
        join sales_order o on o.id = e.order_id
        join customer c on c.id = o.customer_id
        join person rep on rep.id = o.medrep_id
        join person p on p.id = e.by_person
        left join seat s on s.id = o.seat_id left join area a on a.id = s.area_id
      where o.seat_id in (${ids(seatIds)}) and o.status <> 'draft'
        and (e.stage is not null or e.kind in ('status', 'payment', 'dispatch'))
      order by e.at desc, e.id desc limit 30`,
  );
  return { rows: found.map(({ area, ...row }) => ({ ...row, hq: area ? hqOf(area, row.seller) : null })) };
}

/** The invoices behind a seat's "Sold" in the days asked (Aryan, 30 Nov): the very rows the board
 *  adds up for it (sale_invoice by the seat, not cancelled, issued in the days), each with its number,
 *  customer, day and value without VAT, so the list's total is the tile's figure. */
export async function seatSold(db: Database, me: Me, seatId: number, asked: { from?: string; to?: string }): Promise<SeatSold> {
  const { seatIds } = await viewOf(db, me, null);
  if (!seatIds.includes(seatId)) throw new Refusal(403, "not_allowed", "That seat isn't in your team.");
  const today = todayManila();
  const isDay = (value?: string) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "");
  const from = isDay(asked.from) ? (asked.from as string) : `${today.slice(0, 7)}-01`;
  const to = isDay(asked.to) ? (asked.to as string) : today;
  if (from > to) throw new Refusal(400, "bad_days", "The first day is after the last.");
  const found = await rows<SeatSold["rows"][number]>(
    db,
    sql`select i.source, coalesce(ci.code, d.number, '') as invoice,
        case when i.source = 'crm' then i.order_id::int end as "orderId", o.code as "orderCode",
        i.customer_id::int as "customerId", coalesce(c.name, d.party_name, '') as customer,
        to_char(i.issued_on, 'YYYY-MM-DD') as day, i.net::float8 as sales
      from sale_invoice i
        left join invoice ci on i.source = 'crm' and ci.id = i.id
        left join book_doc d on i.source = 'zoho' and d.id = i.id
        left join sales_order o on i.source = 'crm' and o.id = i.order_id
        left join customer c on c.id = i.customer_id
      where i.seat_id = ${seatId} and i.status <> 'cancelled' and i.issued_on between ${from}::date and ${to}::date
      order by i.issued_on desc, i.net desc, invoice`,
  );
  const total = found.reduce((sum, one) => sum + one.sales, 0);
  // HR reads what was sold, not to whom.
  if (!seesCustomers(me)) return { from, to, rows: found.map((row) => ({ ...row, orderId: null, customerId: null, customer: "" })), total };
  return { from, to, rows: found, total };
}

export async function seatOwed(db: Database, me: Me, seatId: number): Promise<SeatOwed> {
  const { seatIds } = await viewOf(db, me, null);
  if (!seatIds.includes(seatId)) throw new Refusal(403, "not_allowed", "That seat isn't in your team.");
  const today = todayManila();
  const zohoOwed = sql`(round(d.total * d.fx_rate)::bigint - round((d.total - d.balance) * d.fx_rate)::bigint)`;
  const found = await rows<SeatOwed["rows"][number]>(
    db,
    // Of what each owes, the guarantee letters' money the agencies haven't paid (team/owed.ts, as
    // Collections names it; 29 Nov, the re-check: Rachelle's ₱25.9K was all PCSO's letter money).
    sql`select c.id::int as "customerId", c.name, c.kind, sum(x.owed)::float8 as owed, sum(x.overdue)::float8 as overdue,
        count(*)::int as invoices, to_char(min(x.issued_on), 'YYYY-MM-DD') as "oldestOn",
        coalesce(sum(x.agency), 0)::float8 as "agencyOwed", min(x.agency_name) filter (where x.agency > 0) as agency
      from (
        select o.customer_id, (i.total - i.paid)::float8 as owed,
          (case when not ${notDueSql} and i.due_on < ${today}::date
            then i.total - i.paid else 0 end)::float8 as overdue,
          i.issued_on,
          (case when ${agencyOwedSql} then i.total - i.paid else 0 end)::float8 as agency, ${agencyOfOrderSql} as agency_name
        from invoice i join sales_order o on o.id = i.order_id
        where o.seat_id = ${seatId} and i.status = 'open' and not ${notOwedYetSql}
        union all
        select d.customer_id, ${zohoOwed}::float8, (case when d.due_date < ${today}::date then ${zohoOwed} else 0 end)::float8, d.doc_date,
          0::float8, null::text
        from book_doc d join customer zc on zc.id = d.customer_id join seat s on s.area_id = zc.area_id and s.active
        where d.kind = 'invoice' and d.zoho_id is not null and d.status not in ('draft', 'void') and d.balance > 0 and s.id = ${seatId}
      ) x join customer c on c.id = x.customer_id
      group by c.id, c.name, c.kind
      having sum(x.owed) <> 0 or sum(x.overdue) <> 0
      order by sum(x.owed) desc, c.name`,
  );
  const named = found.map((row) => ({ ...row, agency: row.agency ? (AGENCY_SHORT[row.agency.toLowerCase()] ?? row.agency) : null }));
  return {
    rows: seesCustomers(me) ? named : named.map((row) => ({ ...row, customerId: null, name: "" })),
    owed: found.reduce((sum, one) => sum + one.owed, 0),
    overdue: found.reduce((sum, one) => sum + one.overdue, 0),
    agencyOwed: found.reduce((sum, one) => sum + (one.agencyOwed ?? 0), 0),
  };
}

const STEP_OF = sql`case when st.status = 'pending_approval' then 'management'
  when st.status in ('finance_check', 'ready_for_invoice') then 'finance'
  when st.status in ('ready_for_dispatch', 'packing') then 'dispatch'
  when st.status = 'shipped' then 'road' end`;

export async function teamBoard(
  db: Database,
  me: Me,
  asked: { unitId?: number | null; from?: string | null; to?: string | null } = {},
): Promise<TeamBoard> {
  const today = todayManila();
  const { from, to, days } = rangeOf(asked, today);
  // This month so far (the 1st to today): the month's whole target against how much of the month
  // is gone, as My KPIs and Sales vs target show it (one number everywhere, 28 Nov, PLAN 273); any
  // other days picked share their months' targets out over those days.
  const [year, number] = to.split("-").map(Number) as [number, number];
  const monthEnd = `${to.slice(0, 7)}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0")}`;
  const wholeMonth = from === `${to.slice(0, 7)}-01` && to === today && today < monthEnd;
  const targetTo = wholeMonth ? monthEnd : to;
  const view = await viewOf(db, me, asked.unitId ?? null);
  const { seatIds } = view;
  const list = ids(seatIds);
  const placedDay = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  const inRange = (column: SQL) => sql`${column} between ${from}::date and ${to}::date`;
  // Past due only once due (dues.ts): credit and cash on delivery from delivery, advance pay once
  // Finance has checked the money.
  const due = sql`not ${notDueSql}`;

  const [
    seats,
    now,
    oldest,
    owed,
    sold,
    collected,
    placed,
    other,
    mine,
    units,
    medicines,
    kinds,
    steps,
    oldestOpen,
  ] = await Promise.all([
    rows<{
      seatId: number;
      login: string | null;
      unitId: number;
      title: string;
      module: Role;
      lead: boolean;
      areaName: string | null;
      cities: string[] | null;
      personId: number | null;
      name: string | null;
      phone: string | null;
      email: string | null;
      since: string | null;
      actingName: string | null;
      actingUntil: string | null;
      customers: number;
    }>(
      db,
      sql`select s.id::int as "seatId", s.login, s.unit_id::int as "unitId", s.title, s.module, s.lead,
            a.name as "areaName", a.cities, p.id::int as "personId", p.name, p.phone, p.email, ${day("h.starts_on")} as since,
            ap.name as "actingName", ${day("ah.ends_on")} as "actingUntil",
            (case when s.area_id is not null then (select count(*) from customer c where c.active and c.area_id = s.area_id)
              when s.lead then (select count(*) from customer c where c.active and c.id in ${ownCustomerIds(sql`s.id`, sql`h.person_id`)})
              else 0 end)::int as customers
          from seat s left join area a on a.id = s.area_id
            left join lateral (select x.person_id, x.starts_on from seat_holder x join person q on q.id = x.person_id and q.active
              where x.seat_id = s.id and x.kind = 'holder' and ${inForce("x", today)} order by x.starts_on desc, x.id desc limit 1) h on true
            left join person p on p.id = h.person_id
            left join lateral (select x.person_id, x.ends_on from seat_holder x join person q on q.id = x.person_id and q.active
              where x.seat_id = s.id and x.kind = 'acting' and ${inForce("x", today)} order by x.starts_on desc limit 1) ah on true
            left join person ap on ap.id = ah.person_id
          where s.id in (${list})
          order by s.lead desc, s.sort, s.id`,
    ),
    rows<TeamSeatCard["stages"] & { seatId: number; lastOrderAt: string | null }>(
      db,
      sql`select o.seat_id::int as "seatId",
            count(*) filter (where o.status = 'pending_approval')::int as management,
            count(*) filter (where o.status in ('finance_check', 'ready_for_invoice'))::int as finance,
            count(*) filter (where o.status in ('ready_for_dispatch', 'packing'))::int as dispatch,
            count(*) filter (where o.status = 'shipped')::int as road,
            count(*) filter (where o.status in ('on_hold', 'exception'))::int as held,
            count(*) filter (where o.status = 'draft' and o.sent_back_at is not null)::int as "sentBack",
            ${iso("(max(coalesce(o.submitted_at, o.created_at)) filter (where o.status <> 'draft'))")} as "lastOrderAt"
          from sales_order o where o.seat_id in (${list}) group by o.seat_id`,
    ),
    // The open order waiting longest at its step, in the minutes Speed counts (a desk's in working
    // hours, the road's on the clock: Aryan, 29 Nov, "as Speed does"), so its "oldest" is Speed's.
    rows<{ seatId: number; status: OrderStatus; since: string; minutes: number }>(
      db,
      sql`select distinct on (o.seat_id) o.seat_id::int as "seatId", o.status, ${iso("o.status_since")} as since,
            ${waitedAt(sql`o.status`, sql`o.status_since`)}::float8 as minutes
          from sales_order o where o.seat_id in (${list})
            and (${OPEN} or o.status in ('on_hold', 'exception') or (o.status = 'draft' and o.sent_back_at is not null))
          order by o.seat_id, ${waitedAt(sql`o.status`, sql`o.status_since`)} desc, o.status_since, o.id`,
    ),
    rows<{ seatId: number; owed: number; overdue: number }>(
      db,
      sql`select o.seat_id::int as "seatId",
            -- Owed by dues.ts's rule, as Collections and the CEO's card (29 Nov: not cash on delivery
            -- before delivery, not advance pay before Finance has checked the money).
            coalesce(sum(i.total - i.paid) filter (where i.status = 'open' and not ${notOwedYetSql}), 0)::float8 as owed,
            coalesce(sum(i.total - i.paid) filter (where i.status = 'open' and ${due} and i.due_on < ${today}::date), 0)::float8 as overdue
          from invoice i join sales_order o on o.id = i.order_id where o.seat_id in (${list}) group by o.seat_id
          union all
          -- Zoho's unpaid invoices by the HQ the customer belongs to (its territory's seat), as
          -- Collections and the Home count them (one number everywhere, 28 Nov, PLAN 272: ₱10.2M
          -- here beside their ₱11.8M); asked directly, so the database reads only the invoices
          -- with a balance (1.2 seconds of the board, 22 Nov).
          select s.id::int,
            sum(round(d.total * d.fx_rate)::bigint - round((d.total - d.balance) * d.fx_rate)::bigint)::float8,
            coalesce(sum(round(d.total * d.fx_rate)::bigint - round((d.total - d.balance) * d.fx_rate)::bigint) filter (where d.due_date < ${today}::date), 0)::float8
          from book_doc d join customer c on c.id = d.customer_id join seat s on s.area_id = c.area_id and s.active
          where d.kind = 'invoice' and d.zoho_id is not null and d.status not in ('draft', 'void') and d.balance > 0
            and s.id in (${list}) group by s.id`,
    ),
    rows<{ seatId: number; day: string; amount: number }>(
      db,
      // Sold without VAT, as My KPIs and the targets count it (28 Nov, PLAN 272).
      sql`select i.seat_id::int as "seatId", ${day("i.issued_on")} as day, sum(i.net)::float8 as amount
          from sale_invoice i
          where i.seat_id in (${list}) and i.status <> 'cancelled' and ${inRange(sql`i.issued_on`)} group by 1, 2`,
    ),
    rows<{ seatId: number; day: string; amount: number }>(
      db,
      // Money collected is money that came in, as Money received's "Money in" and the CEO's Collected
      // count it (29 Nov, R6: the board counted a letter's ₱15.59 let go as money in): points, tax
      // withheld, a customer's credit used and deductions settle a bill without money.
      sql`select o.seat_id::int as "seatId", ${day("p.paid_on")} as day, sum(p.amount)::float8 as amount
          from payment p join invoice i on i.id = p.invoice_id join sales_order o on o.id = i.order_id
          where o.seat_id in (${list}) and p.active
            and p.method not in (${sql.join(NOT_CASH.map((one) => sql`${one}`), sql`, `)})
            and ${inRange(sql`p.paid_on`)} group by 1, 2`,
    ),
    rows<{ seatId: number; day: string; count: number; amount: number }>(
      db,
      // This CRM's orders and Zoho's, by the seat they came under, as the Home's "How the orders
      // came" counts them (one number everywhere, 28 Nov, PLAN 272: it said 0 beside the Home's 328).
      sql`select o.seat_id::int as "seatId", to_char(${placedDay}, 'YYYY-MM-DD') as day, count(*)::int as count,
            sum(o.total)::float8 as amount
          from sales_order o where o.seat_id in (${list}) and o.status not in ('draft', 'cancelled') and ${inRange(placedDay)}
          group by 1, 2
          union all
          select zs.seat_id::int, to_char(p.ordered_on, 'YYYY-MM-DD'), count(*)::int, sum(p.total)::float8
          from past_order p join zoho_seller zs on zs.name = p.seller
          where zs.seat_id in (${list}) and p.status <> 'void' and ${inRange(sql`p.ordered_on`)}
          group by 1, 2`,
    ),
    rows<{ seatId: number; delivered: number; newCustomers: number }>(
      db,
      sql`select s.id::int as "seatId",
            (select count(*) from sales_order o where o.seat_id = s.id and o.status = 'completed'
              and ${inRange(sql`o.delivered_on`)})::int as delivered,
            (case when s.area_id is not null then (select count(*) from customer c where c.area_id = s.area_id
                and ${inRange(sql`(c.created_at at time zone 'Asia/Manila')::date`)})
              when s.lead then (select count(*) from customer c where c.id in ${ownCustomerIds(
                sql`s.id`,
                sql`(select x.person_id from seat_holder x where x.seat_id = s.id and x.kind = 'holder' and ${inForce("x", today)}
                  order by x.starts_on desc, x.id desc limit 1)`,
              )} and ${inRange(sql`(c.created_at at time zone 'Asia/Manila')::date`)})
              else 0 end)::int as "newCustomers"
          from seat s where s.id in (${list})`,
    ),
    rows<{
      name: string;
      title: string | null;
      seat: string;
      unit: string;
      kind: "holder" | "acting";
      lead: boolean;
    }>(
      db,
      sql`select p.name, p.title, s.title as seat, u.name as unit, h.kind, s.lead
          from person p left join seat_holder h on h.person_id = p.id and ${inForce("h", today)}
            left join seat s on s.id = h.seat_id and s.active left join org_unit u on u.id = s.unit_id
          where p.id = ${me.id} order by h.kind, h.starts_on`,
    ),
    rows<{
      id: number;
      name: string;
      kind: OrgUnitKind;
      parentId: number | null;
      leadSeatId: number | null;
      division: string | null;
      sheetName: string | null;
    }>(
      db,
      sql`select u.id::int as id, u.name, u.kind, u.parent_id::int as "parentId",
            (select s.id::int from seat s where s.unit_id = u.id and s.active and s.lead order by s.sort, s.id limit 1) as "leadSeatId",
            unit_division(u.id) as division,
            -- The one word the latest target sheet gives the rows of the seats in the box and under it
            -- (B2B for B2B Telesales, BID for Government Bidding); null when none or more than one.
            (with recursive down as (select u.id union all select k.id from org_unit k join down d on k.parent_id = d.id)
              select case when count(distinct r.channel) = 1 then min(r.channel) end
              from down d join seat rs on rs.unit_id = d.id join target_sheet_row r on r.seat_id = rs.id
                and r.month = (select max(month) from target_sheet_row)) as "sheetName"
          from org_unit u where u.active order by u.sort, u.id`,
    ),
    rows<TeamBoard["topMedicines"][number]>(
      db,
      // The medicines sold: what was invoiced in the days picked, by value without VAT, this CRM's
      // invoiced lines and Zoho's, as Sales vs target counts them (one number everywhere; it counted
      // the orders placed, with VAT, and left Zoho's out).
      sql`select name, min(mid)::int as id, sum(qty)::float8 as qty, sum(value)::float8 as value from (
            select m.id as mid, medicine_label(m.name, m.strength) as name, oi.qty::numeric as qty,
              round(oi.amount / case when coalesce(oi.vat_then, m.vat) = 'vat12' then 1.12 else 1 end) as value
            from invoice i join sales_order o on o.id = i.order_id join order_item oi on oi.order_id = o.id join medicine m on m.id = oi.medicine_id
            where i.status <> 'cancelled' and ${inRange(sql`i.issued_on`)} and o.seat_id in (${list})
            union all
            select m.id, coalesce(medicine_label(m.name, m.strength), nullif(trim(l.item_name), ''), 'Not named'), coalesce(l.qty, 0), round(coalesce(l.amount, 0) * d.fx_rate)
            from book_doc d join book_line l on l.doc_id = d.id left join medicine m on m.id = l.medicine_id
              join zoho_seller zs on zs.name = coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')
            where d.kind = 'invoice' and d.zoho_id is not null and d.status not in ('draft', 'void') and d.voided_at is null
              and ${inRange(sql`d.doc_date`)} and coalesce(l.qty, 1) > 0 and zs.seat_id in (${list})
          ) x group by name order by value desc, qty desc limit 8`,
    ),
    rows<TeamBoard["byKind"][number]>(
      db,
      // The customers by kind with the orders the team placed for them, this CRM's and Zoho's, the
      // same orders as the days' "placed" above, so the kinds add up to it (28 Nov, the walk:
      // "Patients 4, Doctors 3" beside 8 placed: a head's own hospital, in no HQ of the team, was
      // left out). A customer counts when in a territory of the team, a lead's own (as the seat
      // cards count them), or bought from it.
      sql`with placed as (
            select o.customer_id, o.total from sales_order o
            where o.seat_id in (${list}) and o.status not in ('draft', 'cancelled') and ${inRange(placedDay)}
            union all
            select p.customer_id, p.total from past_order p join zoho_seller zs on zs.name = p.seller
            where zs.seat_id in (${list}) and p.status <> 'void' and ${inRange(sql`p.ordered_on`)}
          ),
          bought as (select customer_id, count(*)::int as orders, sum(total)::float8 as value from placed group by customer_id),
          theirs as (
            select c.id from customer c join seat s on s.area_id = c.area_id and s.id in (${list}) where c.active
            union
            select c.id from seat s
              left join lateral (select x.person_id from seat_holder x where x.seat_id = s.id and x.kind = 'holder' and ${inForce("x", today)}
                order by x.starts_on desc, x.id desc limit 1) h on true
              join customer c on c.active and c.id in ${ownCustomerIds(sql`s.id`, sql`h.person_id`)}
            where s.id in (${list}) and s.lead and s.area_id is null
            union
            select customer_id from bought
          )
          select c.kind, count(*)::int as customers, coalesce(sum(b.orders), 0)::int as orders, coalesce(sum(b.value), 0)::float8 as value
          from theirs t join customer c on c.id = t.id left join bought b on b.customer_id = c.id
          group by c.kind order by customers desc`,
    ),
    // Time at each desk as Speed counts it (Aryan, 29 Nov: "as Speed does", one rule on both): each
    // order's time at a step in working minutes (the road's on the clock), its passes added up,
    // then the average over the orders. It was the plain clock, pass by pass.
    rows<{ step: TeamBoard["stepTimes"][number]["step"]; minutes: number; orders: number }>(
      db,
      sql`select x.step, avg(x.minutes)::float8 as minutes, count(*)::int as orders
          from (
            select st.order_id, ${STEP_OF} as step, sum(${passMinutes(sql`st.status`, sql`st.entered_at`, sql`st.left_at`)}) as minutes
            from order_step st join sales_order o on o.id = st.order_id
            where o.seat_id in (${list}) and st.left_at is not null
              and ${inRange(sql`(st.left_at at time zone 'Asia/Manila')::date`)} and ${STEP_OF} is not null
              -- A stay its desk didn't end (a withdrawal, a take-back) isn't counted, as on Speed.
              and not ${notTheDesksStay(sql`st`)}
            group by st.order_id, 2
          ) x
          group by x.step`,
    ),
    // The team's open order (at a desk or on the road) waiting longest now, in Speed's minutes: the
    // Home's "oldest" (Aryan, 29 Nov). An order on hold or sent back is stopped, not at a step.
    rows<{ status: OrderStatus; since: string; minutes: number }>(
      db,
      sql`select o.status, ${iso("o.status_since")} as since, ${waitedAt(sql`o.status`, sql`o.status_since`)}::float8 as minutes
          from sales_order o where o.seat_id in (${list}) and ${OPEN}
          order by ${waitedAt(sql`o.status`, sql`o.status_since`)} desc, o.status_since, o.id limit 1`,
    ),
  ]);
  const holders = seats.flatMap((seat) => (seat.personId ? [seat.personId] : []));
  const [targets, seatTargets, seatedTargets, needs] = await Promise.all([
    rows<{ personId: number; month: string; amount: number }>(
      db,
      sql`select person_id::int as "personId", ${day("month")} as month, amount::float8 as amount from sales_target
        where month between date_trunc('month', ${from}::date) and date_trunc('month', ${to}::date)
          and person_id in (${ids(holders)})`,
    ),
    // The targets set on the seats themselves (the target sheet's): a vacant seat's counts too, and
    // someone holding two seats has each seat's own, so this adds up to the CEO Home's figure.
    rows<{ seatId: number; month: string; amount: number }>(
      db,
      sql`select seat_id::int as "seatId", ${day("month")} as month, amount::float8 as amount from seat_target
        where month between date_trunc('month', ${from}::date) and date_trunc('month', ${to}::date)
          and seat_id in (${list})`,
    ),
    // Holders whose target sits on a seat of theirs (maybe another one than those shown here).
    rows<{ personId: number }>(
      db,
      sql`select distinct h.person_id::int as "personId" from seat_holder h join seat_target t on t.seat_id = h.seat_id
        where h.kind = 'holder' and ${inForce("h", today)} and h.person_id in (${ids(holders)})
          and t.month between date_trunc('month', ${from}::date) and date_trunc('month', ${to}::date)`,
    ),
    teamNeeds(db, seatIds, today),
  ]);
  // Paid in advance, the money Finance hasn't checked yet, on the seats' orders: not in what is owed
  // (dues.ts), said apart and named beside it (29 Nov, the re-check: only Collections, Finance and
  // the CEO's card named it; Whole business and a head's Money tab kept quiet).
  const [awaitingCheck] = await rows<{ amount: number; orders: number }>(
    db,
    sql`select coalesce(sum(i.total - i.paid), 0)::float8 as amount, count(distinct o.id)::int as orders
      from invoice i join sales_order o on o.id = i.order_id
      where o.seat_id in (${list}) and i.status = 'open' and i.total > i.paid and ${awaitingCheckSql}`,
  );
  // Of what each seat's customers owe, the guarantee letters' money the agencies haven't paid
  // (team/owed.ts): named apart beside it (29 Nov, the re-check: Rachelle's seat page said "₱25.9K
  // owed by their customers", all of it PCSO's letter money).
  const agencyBySeat = new Map(
    (
      await rows<{ seatId: number; amount: number }>(
        db,
        sql`select o.seat_id::int as "seatId", sum(i.total - i.paid)::float8 as amount
          from invoice i join sales_order o on o.id = i.order_id
          where o.seat_id in (${list}) and ${agencyOwedSql} group by 1`,
      )
    ).map((one) => [one.seatId, one.amount]),
  );

  const dayNames = dayList(from, days);
  const sumOf = <T extends { seatId: number }>(
    found: T[],
    seatId: number,
    pick: (row: T) => number,
  ) => found.filter((row) => row.seatId === seatId).reduce((total, row) => total + pick(row), 0);
  const cards: TeamSeatCard[] = seats.map((seat) => {
    const n = now.find((row) => row.seatId === seat.seatId);
    const o = other.find((row) => row.seatId === seat.seatId);
    // The CRM's own and Zoho's unpaid invoices of the seat, added up.
    const mine = owed.filter((row) => row.seatId === seat.seatId);
    const m = mine.length ? { owed: mine.reduce((sum, row) => sum + row.owed, 0), overdue: mine.reduce((sum, row) => sum + row.overdue, 0) } : undefined;
    const old = oldest.find((row) => row.seatId === seat.seatId);
    const soldDays = new Map(
      sold.filter((row) => row.seatId === seat.seatId).map((row) => [row.day, row.amount]),
    );
    return {
      seatId: seat.seatId,
      login: seat.login,
      unitId: seat.unitId,
      title: seat.title,
      moduleLabel: ROLE_LABEL[seat.module] ?? seat.module,
      lead: seat.lead,
      area: seat.areaName ? { name: seat.areaName, cities: seat.cities ?? [] } : null,
      person: seat.personId
        ? {
            id: seat.personId,
            name: seat.name ?? "",
            phone: seat.phone,
            email: seat.email,
            since: seat.since ?? "",
          }
        : null,
      acting: seat.actingName ? { name: seat.actingName, until: seat.actingUntil } : null,
      // The seat's own target; a month from before seats had targets: its holder's (never when the
      // holder's target is on another seat of theirs, so one target is not counted on two seats).
      target: seatTargets.some((row) => row.seatId === seat.seatId)
        ? prorated(
            seatTargets.filter((row) => row.seatId === seat.seatId),
            from,
            targetTo,
          )
        : seat.personId && !seatedTargets.some((row) => row.personId === seat.personId)
          ? prorated(
              targets.filter((row) => row.personId === seat.personId),
              from,
              targetTo,
            )
          : null,
      sold: sumOf(sold, seat.seatId, (row) => row.amount),
      today: soldDays.get(today) ?? 0,
      collected: sumOf(collected, seat.seatId, (row) => row.amount),
      placed: sumOf(placed, seat.seatId, (row) => row.count),
      placedValue: sumOf(placed, seat.seatId, (row) => row.amount),
      delivered: o?.delivered ?? 0,
      newCustomers: o?.newCustomers ?? 0,
      spark: dayNames.map((name) => soldDays.get(name) ?? 0),
      stages: {
        management: n?.management ?? 0,
        finance: n?.finance ?? 0,
        dispatch: n?.dispatch ?? 0,
        road: n?.road ?? 0,
        held: n?.held ?? 0,
        sentBack: n?.sentBack ?? 0,
      },
      oldest: old ? { status: old.status, since: old.since, minutes: old.minutes } : null,
      owed: m?.owed ?? 0,
      agencyOwed: agencyBySeat.get(seat.seatId) ?? 0,
      overdue: m?.overdue ?? 0,
      customers: seat.customers,
      lastOrderAt: n?.lastOrderAt ?? null,
    };
  });

  // The boxes in view (with seats or with boxes under them that have), in the tree's reading
  // order; and the line from the top box down to the one looked at.
  const used = new Set([...cards.map((card) => card.unitId), ...view.unitIds]);
  const ordered: TeamBoard["units"] = [];
  const walk = (parentId: number | null) => {
    for (const unit of units.filter((one) => one.parentId === parentId)) {
      if (used.has(unit.id)) ordered.push(unit);
      walk(unit.id);
    }
  };
  walk(null);
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const path: TeamBoard["path"] = [];
  if (view.rootIds.length === 1) {
    const top = WHOLE.includes(me.role) ? null : new Set(await ledUnits(db, me));
    for (
      let at = byId.get(view.rootIds[0] as number);
      at;
      at = at.parentId ? byId.get(at.parentId) : undefined
    ) {
      path.unshift({ id: at.id, name: at.name });
      // A lead's line starts at the top box they lead.
      if (top && (!at.parentId || !top.has(at.parentId))) break;
    }
  }

  const total = (pick: (card: TeamSeatCard) => number) =>
    cards.reduce((sum, card) => sum + pick(card), 0);
  const withTarget = cards.filter((card) => card.target !== null);
  const stage = (key: keyof TeamSeatCard["stages"]) => total((card) => card.stages[key]);
  const byDay = (found: { day: string; amount: number }[]) => {
    const map = new Map<string, number>();
    for (const row of found) map.set(row.day, (map.get(row.day) ?? 0) + row.amount);
    return map;
  };
  const soldBy = byDay(sold);
  const placedBy = byDay(placed);
  const collectedBy = byDay(collected);
  const elapsed = today < from ? 0 : today >= to ? days : dayList(from, days).indexOf(today) + 1;
  return {
    today,
    from,
    to,
    days,
    pace: wholeMonth ? Number(today.slice(8, 10)) / Number(monthEnd.slice(8, 10)) : days ? elapsed / days : 1,
    targetTo,
    lead: {
      name: mine[0]?.name ?? me.name,
      title: mine[0]?.title ?? me.title,
      units: mine.filter((row) => row.kind === "holder" && row.lead).map((row) => row.unit),
      covering: mine
        .filter((row) => row.kind === "acting")
        .map((row) => `${row.seat} · ${row.unit}`),
    },
    viewing:
      view.rootIds.length === 1 && (asked.unitId || WHOLE.includes(me.role))
        ? (byId.get(view.rootIds[0] as number)?.name ?? null)
        : null,
    rootIds: view.rootIds,
    path,
    units: ordered,
    seats: cards,
    // HR reads what is stuck and with whom, not whose order it is.
    needs: seesCustomers(me) ? needs : needs.map((need) => ({ ...need, orderId: null, customer: null, customerId: null })),
    totals: {
      target: withTarget.length
        ? withTarget.reduce((sum, card) => sum + (card.target ?? 0), 0)
        : null,
      sold: total((card) => card.sold),
      today: total((card) => card.today),
      collected: total((card) => card.collected),
      placed: total((card) => card.placed),
      placedValue: total((card) => card.placedValue),
      delivered: total((card) => card.delivered),
      newCustomers: total((card) => card.newCustomers),
      waiting: stage("management") + stage("finance") + stage("dispatch") + stage("road"),
      stopped: stage("held") + stage("sentBack"),
      owed: total((card) => card.owed),
      overdue: total((card) => card.overdue),
      awaitingCheck: awaitingCheck ?? { amount: 0, orders: 0 },
      agencyOwed: total((card) => card.agencyOwed ?? 0),
      vacant: cards.filter((card) => !card.person).length,
      people: new Set(cards.flatMap((card) => (card.person ? [card.person.id] : []))).size,
    },
    stagesNow: {
      management: stage("management"),
      finance: stage("finance"),
      dispatch: stage("dispatch"),
      road: stage("road"),
      held: stage("held"),
      sentBack: stage("sentBack"),
    },
    daily: dayNames.map((name) => ({
      day: name,
      sold: soldBy.get(name) ?? 0,
      placed: placedBy.get(name) ?? 0,
      collected: collectedBy.get(name) ?? 0,
    })),
    topMedicines: medicines,
    byKind: kinds,
    stepTimes: steps,
    oldestOpen: oldestOpen[0] ?? null,
  };
}

/** What needs the lead now: sent back, on hold, late at a step, overdue, empty seats, scores. */
async function teamNeeds(db: Database, seatIds: number[], today: string): Promise<TeamNeed[]> {
  if (!seatIds.length) return [];
  const list = ids(seatIds);
  const who = sql`coalesce(rep.name, s.title || coalesce(' · ' || a.name, ''))`;
  const [orders, overdue, empty] = await Promise.all([
    rows<{
      orderId: number;
      code: string;
      customer: string;
      customerId: number;
      who: string;
      seatId: number;
      status: OrderStatus;
      reason: string | null;
      heldBy: string | null;
      since: string;
      amount: number;
      minutes: number;
    }>(
      db,
      // How long it has waited, as Speed counts it (a desk's and a fix's in working hours, the road's
      // on the clock: Aryan, 29 Nov), the clock it is late by.
      sql`select o.id::int as "orderId", o.code, c.name as customer, c.id::int as "customerId", ${who} as who,
          o.seat_id::int as "seatId", o.status, coalesce(o.sent_back_reason, o.flag_reason) as reason, o.held_role as "heldBy",
          ${iso("(case when o.status = 'draft' then o.sent_back_at else o.status_since end)")} as since, o.total::float8 as amount,
          ${waitedAt(sql`o.status`, sql`(case when o.status = 'draft' then o.sent_back_at else o.status_since end)`)}::float8 as minutes
        from sales_order o join customer c on c.id = o.customer_id join seat s on s.id = o.seat_id
          left join area a on a.id = s.area_id
          left join lateral (select q.name from seat_holder h join person q on q.id = h.person_id and q.active
            where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc, h.id desc limit 1) rep on true
        where o.seat_id in (${list}) and (
          (o.status = 'draft' and o.sent_back_at is not null)
          or o.status in ('on_hold', 'exception')
          or (${OPEN} and ${lateNow()}))
        order by (o.status = 'draft') desc, (o.status in ('on_hold', 'exception')) desc, o.status_since limit 40`,
    ),
    rows<{
      orderId: number;
      code: string;
      customer: string;
      customerId: number;
      who: string;
      seatId: number;
      balance: number;
      dueOn: string;
      daysLate: number;
    }>(
      db,
      sql`select o.id::int as "orderId", i.code, c.name as customer, c.id::int as "customerId", ${who} as who,
          o.seat_id::int as "seatId", (i.total - i.paid)::float8 as balance, ${day("i.due_on")} as "dueOn",
          (${today}::date - i.due_on)::int as "daysLate"
        from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id
          join seat s on s.id = o.seat_id left join area a on a.id = s.area_id
          left join lateral (select q.name from seat_holder h join person q on q.id = h.person_id and q.active
            where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc, h.id desc limit 1) rep on true
        where o.seat_id in (${list}) and i.status = 'open' and i.total > i.paid and i.due_on < ${today}::date
          and not ${notDueSql}
        order by i.due_on, i.id limit 20`,
    ),
    rows<{
      seatId: number;
      title: string;
      area: string | null;
      customers: number;
      open: number;
      acting: string | null;
      since: string;
      days: number;
    }>(
      db,
      sql`select s.id::int as "seatId", s.title, a.name as area,
          to_char(${vacantSince(today)}, 'YYYY-MM-DD') as since, (${today}::date - ${vacantSince(today)})::int as days,
          (select count(*) from customer c where c.active and s.area_id is not null and c.area_id = s.area_id)::int as customers,
          (select count(*) from sales_order o where o.seat_id = s.id and o.status not in ('completed', 'cancelled', 'draft'))::int as open,
          (select q.name from seat_holder h join person q on q.id = h.person_id and q.active
            where h.seat_id = s.id and h.kind = 'acting' and ${inForce("h", today)} limit 1) as acting
        from seat s left join area a on a.id = s.area_id
        where s.id in (${list}) and not exists (select 1 from seat_holder h join person q on q.id = h.person_id and q.active
          where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)})
        order by s.sort, s.id`,
    ),
  ]);
  const needs: TeamNeed[] = orders.map((row) => {
    const kind: TeamNeed["kind"] =
      row.status === "draft"
        ? "sent_back"
        : row.status === "on_hold" || row.status === "exception"
          ? "held"
          : "late";
    // Whose step it is, so the lead knows they chase it, they don't decide it.
    const desk = HELD_BY[row.heldBy ?? "management"] ?? "Management";
    const why =
      kind === "sent_back"
        ? `Management sent it back to ${row.who}${row.reason ? `: ${row.reason}` : ""}`
        : kind === "held"
          ? `${desk} put it on hold${row.reason ? `: ${row.reason}` : ""}`
          : `${STEP_WORD[row.status] ?? STATUS_LABEL[row.status]} for ${took(row.minutes)}${row.status === "shipped" ? "" : " in office hours"}`;
    return {
      kind,
      orderId: row.orderId,
      code: row.code,
      customer: row.customer,
      customerId: row.customerId,
      who: row.who,
      seatId: row.seatId,
      why,
      since: row.since,
      amount: row.amount,
      // On hold has no desk's clock: how long since it was held is the plain clock's.
      minutes: kind === "held" ? null : row.minutes,
    };
  });
  for (const row of overdue)
    needs.push({
      kind: "overdue",
      orderId: row.orderId,
      code: row.code,
      customer: row.customer,
      customerId: row.customerId,
      who: row.who,
      seatId: row.seatId,
      why: `Payment ${row.daysLate} day${row.daysLate === 1 ? "" : "s"} late`,
      since: `${row.dueOn}T00:00:00+08:00`,
      amount: row.balance,
    });
  // An empty seat: when customers or orders wait, or (HR-PLAN, vacant seats) once it has been empty
  // 7 days with nobody covering it.
  for (const row of empty)
    if (row.customers > 0 || row.open > 0 || (!row.acting && row.days >= VACANT_LEAD_DAYS))
      needs.push({
        kind: "vacant",
        orderId: null,
        code: null,
        customer: null,
        customerId: null,
        // Its HQ, never the territory's Zoho-era name (PLAN 264).
        who: `${row.title}${row.area ? ` · ${hqOf(row.area, null)}` : ""}`,
        seatId: row.seatId,
        why: row.acting
          ? `Nobody sits here; ${row.acting} covers it. ${row.customers} customer${row.customers === 1 ? "" : "s"}, ${row.open} open order${row.open === 1 ? "" : "s"}.`
          : `Vacant ${row.days} day${row.days === 1 ? "" : "s"}: ${row.customers} customer${row.customers === 1 ? "" : "s"} and ${row.open} open order${row.open === 1 ? "" : "s"} wait with you.${
              row.days >= VACANT_LEAD_DAYS ? " Give it to one of your people, or ask for a person." : ""
            }`,
        since: `${row.since}T00:00:00+08:00`,
        amount: null,
      });
  // The scorecards: below 60 this month, a coverage gate failing, an improvement plan due.
  const { scoreNeeds } = await import("../scores/service");
  needs.push(...(await scoreNeeds(db, seatIds, today)));
  return needs;
}

/** The seats a person's team view covers (for the scorecards). */
export const teamSeats = viewOf;

/** How many people each box on the team switch holds, as the team board counts them when the box is
 *  picked (each seat's holder today, someone in two seats once), and the whole view's, the board's
 *  "people" with nothing picked (the CEO's and the Admin's own seats left out of the company's).
 *  29 Nov, the full check: "All · my 2 teams (15)" added Honey's two teams and counted her twice
 *  beside Whole business's 14; the company's All said 112 beside its 110. */
export async function switchPeople(db: Database, me: Me): Promise<{ whole: number; units: { id: number; people: number }[] }> {
  const today = todayManila();
  const { units } = await menuUnits(db, me);
  if (!units.length) return { whole: 0, units: [] };
  const { seatIds } = await viewOf(db, me, null);
  // A seat's holder today, the board's own way (the latest in force, someone still working here).
  const holder = sql`join lateral (select x.person_id from seat_holder x join person q on q.id = x.person_id and q.active
      where x.seat_id = s.id and x.kind = 'holder' and ${inForce("x", today)} order by x.starts_on desc, x.id desc limit 1) h on true`;
  const [whole, each] = await Promise.all([
    seatIds.length
      ? rows<{ people: number }>(db, sql`select count(distinct h.person_id)::int as people from seat s ${holder} where s.id in (${ids(seatIds)})`)
      : Promise.resolve([]),
    rows<{ id: number; people: number }>(
      db,
      sql`with recursive down as (
          select u.id as top, u.id from org_unit u where u.id in (${ids(units.map((one) => one.id))}) and u.active
          union all select d.top, u.id from org_unit u join down d on u.parent_id = d.id where u.active)
        select d.top::int as id, count(distinct h.person_id)::int as people
        from down d join seat s on s.unit_id = d.id and s.active ${holder}
        group by d.top`,
    ),
  ]);
  const counted = new Map(each.map((one) => [one.id, one.people]));
  return { whole: whole[0]?.people ?? 0, units: units.map((one) => ({ id: one.id, people: counted.get(one.id) ?? 0 })) };
}

/**
 * The map's territories (the old CRM's Company → Map, brought back live): each area of the seats
 * this person may see, the places its cities read as (PSGC, the one rule in places/psgc.ts) and the
 * map's shapes they cover, with the seat, who holds it and the lead they report to. Nothing is
 * typed for the map: a new area, a city added, a seat filled or emptied shows by itself. The
 * figures (sold, target) come from the team board, seat by seat. Names that can't be read are
 * listed for a person to put right on the area.
 */
export async function territories(
  db: Database,
  me: Me,
  asked: { unitId?: number | null } = {},
): Promise<TeamTerritories> {
  const view = await viewOf(db, me, asked.unitId ?? null);
  const found = view.seatIds.length
    ? await rows<{
        seatId: number;
        title: string;
        areaId: number;
        area: string;
        channel: string | null;
        cities: string[];
        codes: string[];
        holder: string | null;
        lead: string | null;
      }>(
        db,
        sql`select s.id::int as "seatId", s.title, a.id::int as "areaId", a.name as area,
            -- The target sheet's channel of the seat (CLIDP, MD Telesales…); PAP as PAP.
            (case when ch.code = 'PAP' then ch.code else coalesce(seat_division(s.id), ch.code) end) as channel, a.cities,
            -- What it holds on the Territory Map, exactly; its typed towns are read only without.
            coalesce((select to_json(array_agg(ps.place_code order by ps.place_code)) from place_seat ps where ps.seat_id = s.id and ps.ended_at is null), '[]'::json) as codes,
            (select p.name from seat_holder h join person p on p.id = h.person_id
              where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", todayManila())} order by h.starts_on desc limit 1) as holder,
            -- Their lead: the seat it reports to, else the nearest lead seat up its boxes.
            coalesce(
              (select p.name from seat b join seat_holder h on h.seat_id = b.id and h.kind = 'holder' and ${inForce("h", todayManila())}
                join person p on p.id = h.person_id where b.id = s.reports_to_seat_id limit 1),
              (with recursive up as (select s.unit_id as id, 0 as depth
                  union all select u.parent_id, up.depth + 1 from org_unit u join up on u.id = up.id
                  where u.parent_id is not null and up.depth < 10)
                select p.name from up join seat b on b.unit_id = up.id and b.active and b.lead and b.id <> s.id
                  join seat_holder h on h.seat_id = b.id and h.kind = 'holder' and ${inForce("h", todayManila())}
                  join person p on p.id = h.person_id order by up.depth limit 1)) as lead
          from seat s join area a on a.id = s.area_id left join channel ch on ch.id = a.channel_id
          where s.active and s.id in (${ids(view.seatIds)})
          order by 5, a.name`,
      )
    : [];
  return {
    territories: found.map(({ codes, ...one }) => {
      // An area with no cities (a telesales line sells everywhere) is on no shape of the map.
      const read = codes.length
        ? { places: codes.map((code) => placeByCode(code)).filter((place) => place !== undefined), unread: [] }
        : one.cities.length
          ? readPlaces(one.cities)
          : { places: [], unread: [] };
      return {
        ...one,
        places: read.places.map((place) => place.name),
        shapes: [...new Set(read.places.flatMap((place) => mapAreasOf(place.code)))],
        unread: read.unread.map((one) => one.name),
      };
    }),
  };
}
