// Orders, who sees which orders, and the columns every order list reads. Re-exported by ./service.ts.
import { extraRolesOf, holdersOf, scopeOf, scopedRolesOf, shadowMode } from "../access/rules";
import { coversNothing, inScope } from "../access/scope";
import { type Database, rows } from "../db/index";
import { letGoOf } from "../finance/dues";
import { Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { type Runner, iso } from "../inventory/service";
import { SOURCE_LABEL } from "../online/rules";
import { peopleUnder, seatsUnder } from "../org/scope";
import { creditedTo, inForce } from "../org/service";
import type { HoldRole, Me, OrderAction, OrderHistory, OrderStatus } from "../types";
import { ORDER_ALL_ROLES, STATUS_LABEL } from "./rules";
import { type SQL, sql } from "drizzle-orm";

export const PAGE = 25;
export const list = (values: readonly string[]): SQL =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );

/** The person and everyone under them, for a team lead's or manager's view. */
export const team = (me: Me): SQL => sql`
  with recursive team as (
    select id from person where id = ${me.id}
    union all
    select p.id from person p join team t on p.reports_to = t.id
  )`;

/** Is the order (alias `o`) one of the team's for this lead: its MedRep is under them at any
 *  depth. Never for anyone but a team lead or a manager. */
export const inTeamSql = (me: Me): SQL =>
  me.role === "team_lead" || me.role === "manager"
    ? sql`(o.medrep_id in (with recursive under as (select id from person where reports_to = ${me.id}
        union all select p.id from person p join under u on p.reports_to = u.id) select id from under))`
    : sql`false`;

/** Is the order (alias `o`) in this Management person's approval scope (Admin → Who approves
 *  what): every division, or only theirs; an order with no division only for "everything". */
export const inApprovalScopeSql = (me: Me): SQL =>
  me.role === "management"
    ? sql`(select p.approves is null or coalesce(o.division = any(p.approves), false) from person p where p.id = ${me.id})`
    : sql`true`;

export const COMPANY_ORDERS = "sales.company_orders.view";

/** The steps of the order line and the desk whose seats do each, at the status it is done at
 *  (orders/rules.ts orderActions decides; this only names the desk for the refusal's words). */
export const LINE_STEP: Partial<Record<OrderAction, { desk: string; at: OrderStatus }>> = {
  approve: { desk: "Management", at: "pending_approval" },
  send_back: { desk: "Management", at: "pending_approval" },
  confirm_payment: { desk: "Finance", at: "finance_check" },
  make_invoice: { desk: "Finance", at: "ready_for_invoice" },
  pack: { desk: "Dispatch", at: "ready_for_dispatch" },
  unpack: { desk: "Dispatch", at: "packing" },
  ship: { desk: "Dispatch", at: "packing" },
  deliver: { desk: "Dispatch", at: "shipped" },
  failed: { desk: "Dispatch", at: "shipped" },
};

/** Which orders (alias `o`) this person may see: by their seat (below), and (phase C, 5 Dec 2026)
 *  those of the channels, areas and units a role given to them over part of the company covers,
 *  when that role may see the company's orders. */
export function seen(me: Me): SQL {
  const base = seenBySeat(me);
  // A role given over the whole company that may see the company's orders: every order, as its
  // totals already counted (7 Dec, the review: "13 submitted" over an empty list). A box picked
  // on the team switch still narrows to that box.
  if (!me.unit && !shadowMode() && [...extraRolesOf(me.id)].some((role) => holdersOf(COMPANY_ORDERS).has(role))) return sql`true`;
  if (!scopedRolesOf(me.id).size) return base;
  const limit = scopeOf(me, COMPANY_ORDERS);
  if (limit === null || coversNothing(limit)) return base;
  return sql`(${base} or ${inScope(limit, {
    channel: sql`o.channel_id`,
    area: sql`(select s.area_id from seat s where s.id = o.seat_id)`,
    unit: sql`(select s.unit_id from seat s where s.id = o.seat_id)`,
  })})`;
}

/** Which orders (alias `o`) this person may see by their seat. Needs `team` in front of the query.
 *  With a box picked on the team switch (checked to be theirs): the orders sold from its seats and under it. */
export function seenBySeat(me: Me): SQL {
  if (me.unit)
    return sql`(o.seat_id in ${seatsUnder(me.unit)} or (o.seat_id is null and o.medrep_id in ${peopleUnder(me.unit)}))`;
  if (ORDER_ALL_ROLES.includes(me.role)) return sql`true`;
  // A lead also sees what was sold from any seat under them, by someone who has moved on too.
  if (me.role === "team_lead" || me.role === "manager")
    return sql`(o.medrep_id in (select id from team) or o.raised_by in (select id from team)
      or o.seat_id in (select s.id from seat s where s.boss_id in (select id from team)))`;
  // The Online desk works every case's order, whoever on it placed it; and, as a MedRep, what was
  // sold from the seat it sits in, before its time too (an order credited to her is one she opens).
  if (me.role === "online")
    return sql`(o.medrep_id = ${me.id} or o.raised_by = ${me.id} or o.lead_id is not null
      or o.seat_id in (select h.seat_id from seat_holder h where h.person_id = ${me.id} and ${inForce("h", todayManila())}))`;
  // A MedRep also sees what was sold from the seat they sit in or cover, before their time too.
  return sql`(o.medrep_id = ${me.id} or o.raised_by = ${me.id} or o.seat_id in (select h.seat_id from seat_holder h
    where h.person_id = ${me.id} and ${inForce("h", todayManila())}))`;
}

/** An order (alias `o`) that is this person's own: an Online desk agent's are the ones credited to
 *  her seat (whoever holds it today, creditedTo), as her Home's order boxes count them, never the
 *  desk's other cases' orders (29 Nov, the full check); anyone else's, the ones they sold or placed
 *  themselves, as Collections counts a seller's own. */
export const ownOrderSql = (me: Me): SQL =>
  me.role === "online"
    ? sql`(${creditedTo(todayManila())} = ${me.id})`
    : sql`(o.medrep_id = ${me.id} or o.raised_by = ${me.id})`;

/** May this person read this order (their own, their team's, a case's for the Online desk, any for
 *  the desks that see every order)? Used to open an order's invoice from the order. */
export async function mayReadOrder(db: Database, me: Me, orderId: number): Promise<boolean> {
  const [found] = await rows<{ id: number }>(
    db,
    sql`${team(me)} select o.id::int as id from sales_order o where o.id = ${orderId} and ${seen(me)}`,
  );
  return Boolean(found);
}

/** The customer behind an order, as the Online case's "Orders on <number>" bar shows them (Aryan,
 *  27 Nov: the case page's pieces on every order): the orders of the customer on file and, for a
 *  patient, every order on the same mobile number (the number is who they are, as on the case
 *  page; names are never matched). Newest first, and only the orders this person may open. */
export async function orderHistory(db: Database, me: Me, id: number): Promise<OrderHistory> {
  await visibleOrder(db, me, id);
  const [base] = await rows<{ customerId: number; customer: string; code: string | null; number: string | null }>(
    db,
    sql`select o.customer_id::int as "customerId", c.name as customer, c.code,
        coalesce(l.phone_key, case when c.kind = 'patient' then c.phone_key end) as number
      from sales_order o join customer c on c.id = o.customer_id left join lead l on l.id = o.lead_id
      where o.id = ${id}`,
  );
  if (!base) throw new Refusal(404, "not_found", "That order isn't one of yours, or it doesn't exist.");
  const same = base.number
    ? sql`(o.customer_id = ${base.customerId}
        or o.customer_id in (select c.id from customer c where c.kind = 'patient' and c.phone_key = ${base.number})
        or o.lead_id in (select l.id from lead l where l.phone_key = ${base.number}))`
    : sql`o.customer_id = ${base.customerId}`;
  const [orders, totals] = await Promise.all([
    rows<Omit<OrderHistory["orders"][number], "statusLabel">>(
      db,
      sql`${team(me)} select o.id::int as id, o.code, o.total::bigint::float8 as total, o.status, ${iso("o.created_at")} as at,
          o.lead_id::int as "leadId",
          -- Each medicine with its strength, by the one label (29 Nov, the re-check: "AmloGet × 30"
          -- for AmloGet 10 mg, while the case's own list kept it).
          (select string_agg(medicine_label(m.name, m.strength) || ' × ' || i.qty, ', ' order by i.id) from order_item i
             join medicine m on m.id = i.medicine_id where i.order_id = o.id) as medicines,
          (select (v.total - v.paid)::bigint::float8 from invoice v where v.order_id = o.id and v.status <> 'cancelled'
             order by v.id desc limit 1) as "invoiceBalance",
          -- A letter's rest let go: nothing owed reads "Settled", not "Paid" (29 Nov, R5).
          (select ${letGoOf(sql`v.id`)}::int from invoice v where v.order_id = o.id and v.status <> 'cancelled'
             order by v.id desc limit 1) as "invoiceLetGo"
        from sales_order o
        where o.status <> 'draft' and ${same} and ${seen(me)}
        order by o.created_at desc, o.id desc limit 50`,
    ),
    rows<{ n: number; cancelled: number }>(
      db,
      sql`${team(me)} select count(*)::int as n, count(*) filter (where o.status = 'cancelled')::int as cancelled
        from sales_order o where o.status <> 'draft' and ${same} and ${seen(me)}`,
    ),
  ]);
  return {
    number: base.number,
    customerId: base.customerId,
    customer: base.customer,
    code: base.code,
    orders: orders.map((order) => ({ ...order, statusLabel: STATUS_LABEL[order.status] })),
    ordersTotal: totals[0]?.n ?? 0,
    // The cancelled apart (29 Nov, the walk: "4 orders" here, "Orders · 3" on the customer's page).
    cancelledTotal: totals[0]?.cancelled ?? 0,
  };
}

/** Orders this person may read whose code or customer PO holds the text (the search box). */
export async function findOrders(
  db: Database,
  me: Me,
  like: string,
): Promise<{ id: number; code: string; customer: string; status: string }[]> {
  const found = await rows<{ id: number; code: string; customer: string; status: OrderStatus }>(
    db,
    sql`${team(me)} select o.id::int as id, o.code, c.name as customer, o.status
      from sales_order o join customer c on c.id = o.customer_id
      where (o.code ilike ${like} or o.customer_po ilike ${like}) and ${seen(me)}
      order by o.created_at desc limit 6`,
  );
  return found.map((row) => ({ ...row, status: STATUS_LABEL[row.status] }));
}

/** The Online case an order came from (alias `o`): its code and where it came in (Messenger, a
 *  website, a call…), so every desk sees "Online · Messenger" on the order. */
export const viaSql = sql.raw(`(select jsonb_build_object('code', l.code, 'source', coalesce(site.name, case l.source ${Object.entries(
  SOURCE_LABEL,
)
  .map(([key, label]) => `when '${key}' then '${label.replace(/'/g, "''")}'`)
  .join(" ")} else l.source end))
  from lead l left join channel_account site on site.id = l.site_account_id where l.id = o.lead_id)`);

/** A guarantee letter's order is PAP's (alias `o`; Aryan, 26 Nov: "write everywhere that it is
 *  PAP's", as an order says its channel): its PAP case and who works it, when it has one. */
export const papSql = sql`(case when o.order_type = 'gl' or exists (select 1 from lead g where g.order_id = o.id and g.road = 'gl')
  then coalesce((select jsonb_build_object('code', l.code, 'leadId', l.id::int, 'by', p.name, 'agency', coalesce(l.agency, nullif(o.source, '')))
    from lead l left join person p on p.id = l.assigned_to where l.order_id = o.id and l.road = 'gl' order by l.id desc limit 1),
    jsonb_build_object('code', null, 'leadId', null, 'by', null, 'agency', nullif(o.source, ''))) end)`;

export const rowColumns = sql`
  o.id::int as id, o.code, o.customer_id::int as "customerId", c.name as customer, rep.name as medrep,
  o.status, (o.payment_terms = 'days') as credit, o.total::bigint::float8 as total, o.delivery_fee::bigint::float8 as "deliveryFee", o.points_used::bigint::float8 as "pointsUsed",
  ${iso("o.created_at")} as "createdAt", ${iso("o.updated_at")} as "updatedAt", o.flag_reason as "flagReason",
  o.patient_order as "patientOrder", o.website, o.patient_name as "patientName", o.note, o.order_type as "orderType", o.division,
  exists (select 1 from order_version v where v.order_id = o.id and v.kind = 'changed') as changed, ${viaSql} as via, ${papSql} as pap`;

/** The channel an order shows (Aryan, 22 Nov: one list of channels, the target sheet's): its
 *  Division, which is the sheet's channel of the seat it was placed from (CLIDP, MD Telesales, RX
 *  Business…); a PAP order keeps PAP (the sheet has no PAP row); an older order with no Division
 *  its first channel's code. Screens are still decided by the seat, never by this word. */
export const SHOWN_CHANNEL = sql`(case when ch.code = 'PAP' then ch.code else coalesce(o.division, ch.code) end)`;

export const rowJoins = sql`
  join customer c on c.id = o.customer_id
  join person rep on rep.id = o.medrep_id`;

export const labelled = <T extends { status: OrderStatus }>(row: T) => ({
  ...row,
  statusLabel: STATUS_LABEL[row.status],
});

/** How long Management may take back an approval given by mistake. */
export const TAKE_BACK_MINUTES = 30;
/** An approval (alias `o`) Management can still take back: given by a person (not the system),
 *  under 30 minutes ago, while the next desk hasn't done anything with it: Finance hasn't checked
 *  the payment or made the invoice itself, no money is on its invoice, Dispatch hasn't packed. */
export const takeBackSql = sql`(o.approved_by is not null
  and o.approved_at > now() - make_interval(mins => ${TAKE_BACK_MINUTES})
  and o.status in ('finance_check', 'ready_for_invoice', 'ready_for_dispatch')
  and not exists (select 1 from order_event e where e.order_id = o.id and e.at >= o.approved_at
    and (e.stage in ('finance_verified', 'paid', 'packed', 'shipped', 'delivered', 'completed')
      or (e.stage = 'invoiced' and e.by_person <> o.approved_by)))
  and not exists (select 1 from invoice i where i.order_id = o.id and i.status <> 'cancelled'
    and i.paid > (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction'))))`;
/** A cancelled order (alias `o`) Management can bring back (the hub's Restore): no money given
 *  back on it, no points (they went back to the customer), not an Online or PAP case's (its case
 *  places its next order itself). */
export const restorableSql = sql`(o.status = 'cancelled' and o.lead_id is null and coalesce(o.points_used, 0) = 0
  and not exists (select 1 from invoice i where i.order_id = o.id and i.refunded > 0)
  and not exists (select 1 from sales_return r where r.order_id = o.id)
  and not exists (select 1 from lead l where l.order_id = o.id)
  and not exists (select 1 from channel ch where ch.id = o.channel_id and ch.code = 'PAP'))`;
/** Management has acted on an order (alias `o`) that waits for it (Aryan, 29 Nov, decision 13: the
 *  MedRep withdraws his own order "before Management acts"): a check approved, its papers read by
 *  hand, changed by Management, asked about up the line, held, or approved before. */
export const actedSql = sql`(exists (select 1 from order_check k where k.order_id = o.id)
  or o.papers_checked_at is not null
  or exists (select 1 from order_version v where v.order_id = o.id and v.kind = 'changed')
  or exists (select 1 from order_ask a where a.order_id = o.id)
  or exists (select 1 from order_step st where st.order_id = o.id and st.status in ('on_hold', 'exception'))
  or exists (select 1 from order_event e where e.order_id = o.id and e.stage = 'approved'))`;
/** Not yet with Dispatch: waiting for Management or Finance, or stopped before Dispatch. */
export const beforeDispatch = (order: { status: OrderStatus; heldFrom: OrderStatus | null }) =>
  ["pending_approval", "finance_check", "ready_for_invoice"].includes(order.status) ||
  ((order.status === "on_hold" || order.status === "exception") &&
    (!order.heldFrom || ["pending_approval", "finance_check", "ready_for_invoice"].includes(order.heldFrom)));
/** Money is on the order's invoice (alias `o`): points paid on it as it was made don't count. */
export const paidInSql = sql`exists (select 1 from invoice i where i.order_id = o.id and i.status <> 'cancelled'
  and i.paid > (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction')))`;
/** Sent back to the MedRep (alias `o`): its last reason, who sent it, the MedRep's answer. */
export const sentBackColumns = sql`o.sent_back_count::int as "sentBackCount", o.sent_back_reason as "sentBackReason",
  (select p.name from person p where p.id = o.sent_back_by) as "sentBackBy", o.reply`;

/** The order a paper hangs on, if this person may see it. */
export async function visibleOrder(db: Runner, me: Me, id: number) {
  const [order] = await rows<{
    status: OrderStatus;
    raisedBy: number;
    medrepId: number;
    code: string;
    heldFrom: OrderStatus | null;
    heldRole: HoldRole | null;
    leadId: number | null;
    team: boolean;
    gl: boolean;
    customerId: number;
    customerKind: string;
  }>(
    db,
    sql`${team(me)} select o.status, o.raised_by::int as "raisedBy", o.medrep_id::int as "medrepId", o.code, o.held_from as "heldFrom", o.held_role as "heldRole",
        o.lead_id::int as "leadId", ${inTeamSql(me)} as team, o.order_type = 'gl' as gl,
        o.customer_id::int as "customerId", (select c.kind from customer c where c.id = o.customer_id) as "customerKind"
      from sales_order o where o.id = ${id} and ${seen(me)}`,
  );
  if (!order)
    throw new Refusal(404, "not_found", "That order isn't one of yours, or it doesn't exist.");
  return order;
}

/** The customer of an order (alias `o`) bought before it: an earlier order placed here (not
 *  cancelled), or an invoice in Zoho's history. Such a customer isn't new, whether checked or not. */
export const returningSql = sql`(exists (select 1 from sales_order p where p.customer_id = o.customer_id and p.id <> o.id
    and p.status not in ('draft', 'cancelled') and coalesce(p.submitted_at, p.created_at) < coalesce(o.submitted_at, o.created_at))
  or exists (select 1 from book_doc d where d.customer_id = o.customer_id and d.kind = 'invoice' and d.zoho_id is not null
    and d.status not in ('void', 'draft') and d.voided_at is null))`;
