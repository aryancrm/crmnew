// A MedRep's own figures for a day or a month, for their Home: how many orders they submitted and
// for how much, and where those orders stand now (waiting for Management or Finance, being packed
// or on the way, delivered, cancelled), plus the customers they added. Only their own orders: the
// ones they placed or that are theirs as MedRep. One read, a handful of grouped queries.
// "Total submitted" leaves the cancelled out, in the count as in the money, as My KPIs' "Orders
// raised" does (29 Nov, the walk: 12 beside 11, the cancelled order in the count and not in the ₱);
// the cancelled have their own figure.
//
// The scorecard is this month's card from the scorecard engine (src/scores): the seat's
// playbook card, worked out live; My score has the whole of it; with the best next step on it.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { iso } from "../inventory/service";
import { invoicesSql } from "../kpis/invoices";
import { creditedTo } from "../org/service";
import type { Me, MyKpiLists, MyKpis, MyKpisPeriod, OrderStatus, ScoreCard } from "../types";
import { cardOf } from "../scores/service";
import { STATUS_LABEL } from "./rules";

const PENDING: OrderStatus[] = [
  "pending_approval",
  "finance_check",
  "ready_for_invoice",
  "on_hold",
  "exception",
];
const FULFILMENT: OrderStatus[] = ["ready_for_dispatch", "packing", "shipped"];

export async function myKpis(
  db: Database,
  me: Me,
  asked: { period?: string; day?: string; month?: string },
): Promise<MyKpis> {
  const today = todayManila();
  const period: MyKpisPeriod =
    asked.period === "yesterday" || asked.period === "month" || asked.period === "day"
      ? asked.period
      : "today";
  const day =
    /^\d{4}-\d{2}-\d{2}$/.test(asked.day ?? "") && (asked.day as string) <= today
      ? (asked.day as string)
      : today;
  // "month" is this month, or a month gone by when asked (the Rx MedRep's Home follows My KPIs'
  // month, 28 Nov, PLAN 31).
  const month =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(asked.month ?? "") && (asked.month as string) <= today.slice(0, 7)
      ? (asked.month as string)
      : today.slice(0, 7);
  const placedOn = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  const inPeriod =
    period === "month"
      ? sql`date_trunc('month', ${placedOn}) = date_trunc('month', ${`${month}-01`}::date)`
      : sql`${placedOn} = ${period === "yesterday" ? addDays(today, -1) : period === "day" ? day : today}::date`;
  // A sale made covering a vacant area is the team's, not their KPI (HR-PLAN, moves and vacant seats).
  const mine = sql`((o.medrep_id = ${me.id} and not o.covered) or o.raised_by = ${me.id}) and o.status <> 'draft'`;

  const [byStatus, orders, added, todayRow, monthRow] = await Promise.all([
    rows<{ status: OrderStatus; n: number; value: number }>(
      db,
      sql`select o.status, count(*)::int as n, coalesce(sum(o.total), 0)::float8 as value
        from sales_order o where ${mine} and ${inPeriod} group by o.status`,
    ),
    rows<Omit<MyKpis["orders"][number], "statusLabel">>(
      db,
      sql`select o.id::int as id, o.code, c.name as customer, c.kind as "customerKind", o.total::bigint::float8 as total, o.status,
          ${iso("coalesce(o.submitted_at, o.created_at)")} as at,
          (select string_agg(medicine_label(m.name, m.strength) || ' × ' || i.qty || case when i.free then ' (free)' else '' end, ', ' order by i.id)
             from order_item i join medicine m on m.id = i.medicine_id where i.order_id = o.id) as lines,
          exists (select 1 from order_version v where v.order_id = o.id and v.kind = 'changed') as changed
        from sales_order o join customer c on c.id = o.customer_id
        where ${mine} and ${inPeriod}
        order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit 50`,
    ),
    // The customers they added in the period (29 Nov: the figure opens them, by name).
    rows<{ id: number; name: string; kind: string; city: string | null; on: string }>(
      db,
      sql`select c.id::int as id, c.name, c.kind, c.city, to_char((c.created_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as on
        from customer c where c.added_by = ${me.id} and c.active
        and ${
          period === "month"
            ? sql`date_trunc('month', (c.created_at at time zone 'Asia/Manila')::date) = date_trunc('month', ${`${month}-01`}::date)`
            : sql`(c.created_at at time zone 'Asia/Manila')::date = ${period === "yesterday" ? addDays(today, -1) : period === "day" ? day : today}::date`
        }
        order by c.created_at desc, c.id desc`,
    ),
    rows<{ n: number; value: number }>(
      db,
      sql`select count(*) filter (where o.status <> 'cancelled')::int as n, coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0)::float8 as value from sales_order o
        where ${mine} and ${placedOn} = ${today}::date`,
    ),
    rows<{ n: number; value: number }>(
      db,
      sql`select count(*) filter (where o.status <> 'cancelled')::int as n, coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0)::float8 as value from sales_order o
        where ${mine} and date_trunc('month', ${placedOn}) = date_trunc('month', ${today}::date)`,
    ),
  ]);
  const scorecard = await monthScorecard(db, me, today);
  const sum = (statuses: OrderStatus[], key: "n" | "value") =>
    byStatus
      .filter((row) => statuses.includes(row.status))
      .reduce((total, row) => total + row[key], 0);
  const placed = byStatus.map((row) => row.status).filter((status) => status !== "cancelled");
  return {
    period,
    day: period === "day" ? day : period === "yesterday" ? addDays(today, -1) : today,
    today,
    submitted: sum(placed, "n"),
    submittedValue: sum(placed, "value"),
    pending: sum(PENDING, "n"),
    fulfilment: sum(FULFILMENT, "n"),
    completed: sum(["completed"], "n"),
    completedValue: sum(["completed"], "value"),
    cancelled: sum(["cancelled"], "n"),
    newCustomers: added.length,
    added,
    todayOrders: todayRow[0]?.n ?? 0,
    todayValue: todayRow[0]?.value ?? 0,
    monthOrders: monthRow[0]?.n ?? 0,
    monthValue: monthRow[0]?.value ?? 0,
    orders: orders.map((order) => ({ ...order, statusLabel: STATUS_LABEL[order.status] })),
    scorecard,
  };
}

/** This month's card from the scorecard engine (src/scores), in the Home's shape. */
async function monthScorecard(db: Database, me: Me, today: string): Promise<MyKpis["scorecard"]> {
  const card = await cardOf(db, me.id, today.slice(0, 7), today);
  const month = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
  if (!card) return { card: "No scorecard", month, total: 0, max: 0, status: "none", capped: false, next: null, kpis: [] };
  return {
    card: card.label,
    month,
    total: card.total,
    max: card.max,
    status: card.max === 0 ? "none" : card.percent >= 80 ? "strong" : card.total > 0 ? "watch" : "review",
    capped: card.capped,
    next: nextStep(card),
    kpis: card.kpis.map((kpi) => ({
      code: kpi.key.toUpperCase(),
      label: ((part) => part.charAt(0).toUpperCase() + part.slice(1))(kpi.label.split(" · ")[1] ?? kpi.label),
      value: kpi.value === null ? null : Math.round(kpi.value),
      unit: kpi.unit,
      weight: kpi.weight,
      points: kpi.points,
      note: kpi.note,
    })),
  };
}

/** What one more of a count is called on the card, for the next step's words (29 Nov). */
const COUNT_WORDS: Record<string, [string, string]> = {
  nbd: ["new doctor", "new doctors"],
  pap: ["guarantee letter", "guarantee letters"],
  hit: ["formulary listing", "formulary listings"],
};

/** The best next step on a card (29 Nov, the designer's Home: "Best next step: 2 more new doctors:
 *  +6", where it listed the KPIs' letters): a failing gate that caps the card first (passing it lifts
 *  the cap); else the measured KPI whose next band up adds the most points, the nearest of equals
 *  first. Words only: no rule of the card changes. */
export function nextStep(card: Pick<ScoreCard, "kpis" | "capped" | "total" | "max">): NonNullable<MyKpis["scorecard"]["next"]> | null {
  const short = (label: string) => label.split(" · ")[1] ?? label;
  const gate = card.kpis.find((kpi) => kpi.weight === 0 && kpi.next && kpi.value !== null && kpi.value < kpi.next.value);
  if (gate && card.capped)
    return { code: gate.key.toUpperCase(), words: `${short(gate.label).replace(/ \(gate\)$/, "")} to ${gate.next?.value}% lifts the cap`, points: 0 };
  const steps = card.kpis
    .filter((kpi) => kpi.weight > 0 && kpi.points !== null && kpi.value !== null && kpi.next && kpi.next.points > (kpi.points ?? 0))
    .map((kpi) => {
      const next = kpi.next as { value: number; points: number };
      const value = kpi.value as number;
      const gain = next.points - (kpi.points ?? 0);
      const words = COUNT_WORDS[kpi.key];
      if (kpi.unit === "count") {
        const more = Math.max(1, Math.ceil(next.value - value));
        const noun = words ? (more === 1 ? words[0] : words[1]) : short(kpi.label);
        return { code: kpi.key.toUpperCase(), words: `${more} more ${noun}`, points: gain, distance: more };
      }
      const unit = kpi.unit === "%" ? "%" : " days";
      const up = next.value > value;
      return {
        code: kpi.key.toUpperCase(),
        words: `${short(kpi.label)} ${up ? "up" : "down"} to ${next.value}${unit}`,
        points: gain,
        distance: Math.abs(next.value - value),
      };
    })
    .sort((a, b) => b.points - a.points || a.distance - b.distance);
  const best = steps[0];
  return best ? { code: best.code, words: best.words, points: best.points } : null;
}

const ZOHO_WORDS: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  open: "Open",
  invoiced: "Invoiced",
  partially_invoiced: "Partly invoiced",
  closed: "Delivered",
  fulfilled: "Delivered",
};

/** GET /api/my/kpi-lists (29 Nov, walk-mr1 #13: My Own KPI's four tiles, its sales, its waiting line
 *  and "Others entered" pressed nothing): the rows behind each of the card's figures for the month
 *  (a day picked: its month, as the card), each by the very rule /api/kpis/me counts it with
 *  (kpis/service.ts): whose sale is the seat's holder on the invoice's day; an order counts for
 *  whoever holds its seat today (creditedTo); Zoho's orders on the seat by its holder that day. The
 *  test beside this file checks each list's length against its figure. */
export async function myKpiLists(db: Database, me: Me, asked: { month?: string; day?: string }): Promise<MyKpiLists> {
  if (["ceo", "admin"].includes(me.role)) throw new Refusal(403, "not_allowed", "The CEO's and the Admin's panel is the company's: no own figures.");
  const today = todayManila();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked.day ?? "") && (asked.day as string) <= today ? (asked.day as string) : null;
  const askedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked.month ?? "") && (asked.month as string) <= today.slice(0, 7) ? (asked.month as string) : null;
  const month = day ? day.slice(0, 7) : (askedMonth ?? today.slice(0, 7));
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  const running = month === today.slice(0, 7);
  const upTo = running ? today : last;
  const mine = sql`${creditedTo(today)} = ${me.id}`;
  const placed = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  const [invoices, crmRaised, zohoRaised, held, waiting] = await Promise.all([
    rows<MyKpiLists["invoices"][number]>(
      db,
      sql`select x.order_id::int as "orderId", coalesce(x.order_code, x.invoice) as code, x.invoice, x.customer_id::int as "customerId",
          coalesce(c.name, '') as customer, to_char(x.day, 'YYYY-MM-DD') as day, x.net::float8 as sales, x.source,
          case when x.source = 'crm' and x.raised_by is not null and x.raised_by <> ${me.id} then rb.name end as "raisedBy",
          -- The card's "New customers": an invoice here that is its customer's first ever order, or a
          -- Zoho invoice that is its customer's first ever invoice with no order here before it.
          ((x.source = 'crm'
            and not exists (select 1 from sales_order e where e.customer_id = x.customer_id and e.id <> x.order_id
              and e.status not in ('draft', 'cancelled') and (e.created_at < x.order_at or (e.created_at = x.order_at and e.id < x.order_id)))
            and not exists (select 1 from past_order p where p.customer_id = x.customer_id and p.status <> 'void'
              and p.ordered_on < (x.order_at at time zone 'Asia/Manila')::date)
            and not exists (select 1 from book_doc b where b.customer_id = x.customer_id and b.kind = 'invoice' and b.zoho_id is not null
              and b.status not in ('draft', 'void') and b.doc_date < (x.order_at at time zone 'Asia/Manila')::date))
          or (x.source = 'zoho'
            and not exists (select 1 from book_doc b where b.customer_id = x.customer_id and b.kind = 'invoice' and b.zoho_id is not null
              and b.status not in ('draft', 'void') and b.voided_at is null and (b.doc_date < x.day or (b.doc_date = x.day and b.id < x.id)))
            and not exists (select 1 from sales_order e where e.customer_id = x.customer_id and e.status not in ('draft', 'cancelled')
              and (e.created_at at time zone 'Asia/Manila')::date < x.day))) as "newCustomer"
        from (${invoicesSql(first, upTo)}) x left join customer c on c.id = x.customer_id left join person rb on rb.id = x.raised_by
        where x.person_id = ${me.id}
        order by x.day desc, x.net desc`,
    ),
    rows<{ orderId: number; code: string; customer: string; day: string; total: number; status: OrderStatus }>(
      db,
      sql`select o.id::int as "orderId", coalesce(o.code, '') as code, c.name as customer, to_char(${placed}, 'YYYY-MM-DD') as day,
          o.total::float8 as total, o.status
        from sales_order o join customer c on c.id = o.customer_id
        where ${mine} and o.status not in ('draft', 'cancelled') and ${placed} between ${first}::date and ${upTo}::date
        order by coalesce(o.submitted_at, o.created_at) desc, o.id desc`,
    ),
    rows<{ code: string; customer: string; day: string; total: number; status: string }>(
      db,
      sql`select x.code, coalesce(c.name, '') as customer, to_char(x.ordered_on, 'YYYY-MM-DD') as day, x.total::float8 as total, x.status
        from (select p.code, p.customer_id, p.ordered_on, p.total, p.status,
            coalesce((select h.person_id from seat_holder h where h.seat_id = zs.seat_id and h.kind = 'holder' and h.starts_on <= p.ordered_on
                and (h.ends_on is null or h.ends_on >= p.ordered_on) order by h.starts_on desc limit 1),
              (select h.person_id from seat_holder h where h.seat_id = zs.seat_id and h.kind = 'holder' and h.starts_on > p.ordered_on
                order by h.starts_on, h.id limit 1)) as person_id
          from past_order p left join zoho_seller zs on zs.name = p.seller
          where p.status <> 'void' and p.ordered_on between ${first}::date and ${upTo}::date) x
          left join customer c on c.id = x.customer_id
        where x.person_id = ${me.id}
        order by x.ordered_on desc, x.code`,
    ),
    rows<{ orderId: number; code: string; customer: string; day: string; total: number; status: OrderStatus }>(
      db,
      sql`select o.id::int as "orderId", coalesce(o.code, '') as code, c.name as customer, to_char(${placed}, 'YYYY-MM-DD') as day,
          o.total::float8 as total, o.status
        from sales_order o join customer c on c.id = o.customer_id
        where ${mine} and exists (select 1 from order_step st where st.order_id = o.id and st.status in ('on_hold', 'exception')
          and (st.entered_at at time zone 'Asia/Manila')::date between ${first}::date and ${upTo}::date)
        order by o.id desc`,
    ),
    // What waits for approval is now's: a month gone by has none, as the card shows none.
    running
      ? rows<{ orderId: number; code: string; customer: string; day: string; total: number; sales: number; status: OrderStatus }>(
          db,
          sql`select o.id::int as "orderId", coalesce(o.code, '') as code, c.name as customer, to_char(${placed}, 'YYYY-MM-DD') as day,
              o.total::float8 as total, o.status,
              (select coalesce(sum(round(oi.amount / case when coalesce(oi.vat_then, m.vat) = 'vat12' then 1.12 else 1 end)), 0)
                from order_item oi join medicine m on m.id = oi.medicine_id where oi.order_id = o.id)::float8 as sales
            from sales_order o join customer c on c.id = o.customer_id
            where ${mine} and o.status in ('pending_approval', 'on_hold', 'exception') and ${placed} >= (${today}::date - 90)
              and not exists (select 1 from invoice i where i.order_id = o.id and i.status <> 'cancelled')
            order by coalesce(o.submitted_at, o.created_at) desc, o.id desc`,
        )
      : Promise.resolve([]),
  ]);
  const word = (status: OrderStatus) => STATUS_LABEL[status] ?? status;
  return {
    month,
    invoices,
    raised: [
      ...crmRaised.map((one) => ({ ...one, status: word(one.status), source: "crm" as const })),
      ...zohoRaised.map((one) => ({ ...one, orderId: null, status: ZOHO_WORDS[one.status] ?? one.status, source: "zoho" as const })),
    ],
    held: held.map((one) => ({ ...one, status: word(one.status) })),
    waiting: waiting.map((one) => ({ ...one, status: word(one.status) })),
  };
}
