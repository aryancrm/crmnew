// Customers to call: each customer's usual gap between orders (the median of their last six,
// this CRM's orders and the old system's together), and where they stand against it today. Soon
// when the refill falls within the next two days (MD Telesales' "refills due in 48 hours"); due
// once the usual gap has passed; late past 1.5 times it; at risk past 2.5 times, or 90 days and
// late; lost past 180 days (the thresholds found in Zoho's orders: the usual reorder gap is 28
// days, which is taken for a customer with one order). A seller sees their own customers; a lead
// their team's, with a line per seller's list (By seller), so the head sees whose customers are
// slipping.
//
// The next refill a person set (Aryan, 19 Nov): the one who took the order types the day the
// medicines run out, and that day counts in place of the usual gap until the customer's next order.
// It is asked on the order form too (29 Nov, decision 17: "Next refill", typed by the seller, never
// suggested), and the hand-set days have their own list, soonest first ("Next refills").
//
// Whose list a customer is on (Aryan, 29 Nov, decision 9: "the Online desk's orders' refills go to
// the Online desk, the MedRep's to the MedRep"): whoever sold their last order here. One customer
// is on one list, and a head's By seller and every row name that seller (29 Nov, the full check).

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, onlineDesk, Refusal } from "../http";
import { medicineLabel, todayManila } from "../inventory/rules";
import type { Runner } from "../inventory/service";
import { rxTelesales } from "../org/boxes";
import { creditedTo, inForce, ledUnits } from "../org/service";
import { countBothOrders } from "../rx/doctors";
import { hqOf } from "../team/hq-name";
import type { CustomerKind, Me, NextRefills, Refill, Reorders, ReorderState } from "../types";
import { CUSTOMER_ADD_ROLES, CUSTOMER_KINDS, seen, team } from "./service";

export const REORDER_STATES: ReorderState[] = ["soon", "due", "late", "at_risk", "lost"];
const DEFAULT_GAP = 28;

/** The customers' orders and gaps, for the ids `who` gives (a list or a subquery, without its
 *  brackets): `s` has each one's last order, how many and their usual gap; `st` adds the gap that
 *  counts (the day a person set, until the customer orders again, else the usual gap), the days
 *  since and the state. The orders are B's one list (rx/doctors.ts countBothOrders, 29 Nov): their
 *  own here and in Zoho, and for a doctor the patients he sent (Aryan's "count both", 28 Nov), so a
 *  doctor's refill is one day on Customers to call, his page, My doctors and the route.
 *  The gaps are between the days they bought; the last order is one order (29 Nov, the full check:
 *  "Last order 29 Nov · ₱120" was two ₱60 orders of one day added up): the latest placed, its own
 *  amount and medicines (`lastOrigin`, `lastRef`), and `orders` counts orders, as their page does. */
export const refillCtes = (who: SQL, today: string) => sql`days as (
      select x.cid, x.day as d, x.at, x.total, x.origin, x.ref from ${countBothOrders(who)} x
    ),
    dd as (select cid, d from days group by cid, d),
    g as (select cid, d, d - lag(d) over (partition by cid order by d) as gap,
        row_number() over (partition by cid order by d desc) as rn from dd),
    lo as (select distinct on (cid) cid, total, origin, ref from days order by cid, at desc, ref desc),
    n as (select cid, count(*)::int as orders from days group by cid),
    s as (select g.cid, max(g.d) as last, n.orders,
        greatest(7, coalesce(percentile_cont(0.5) within group (order by g.gap) filter (where g.gap is not null and g.rn <= 7), ${DEFAULT_GAP}))::float8 as usual,
        lo.total as "lastTotal", lo.origin as "lastOrigin", lo.ref as "lastRef"
      from g join n on n.cid = g.cid join lo on lo.cid = g.cid group by g.cid, n.orders, lo.total, lo.origin, lo.ref),
    r as (select s.*, case when c.next_refill_on is not null and (c.refill_set_at at time zone 'Asia/Manila')::date >= s.last
          then c.next_refill_on end as "setOn"
        from s join customer c on c.id = s.cid),
    q as (select r.*, greatest(1, coalesce(r."setOn" - r.last, round(r.usual)::int))::float8 as want from r),
    st as (select q.*, (${today}::date - q.last)::int as since,
        case
          when ${today}::date - q.last > 180 and ${today}::date - q.last > 2.5 * q.want then 'lost'
          when ${today}::date - q.last > 2.5 * q.want or (${today}::date - q.last > 90 and ${today}::date - q.last > 1.5 * q.want) then 'at_risk'
          when ${today}::date - q.last > 1.5 * q.want then 'late'
          when ${today}::date - q.last >= q.want then 'due'
          when ${today}::date - q.last >= q.want - 2 then 'soon'
          else 'ok' end as state
      from q where ${today}::date - q.last <= 730)`;

/** Whose customers a person's list holds, worked out once for Customers to call and Next refills:
 *  the `mine` CTE (with `team` and the refill CTEs after it) and what was asked. `mine` names, for
 *  each customer, whose list they are on (`owner`) and that list's HQ (`hq`), as below. */
function listOf(me: Me, asked: { kind?: string; area?: number; seller?: number }, today: string) {
  // The sellers' and their heads' list: a seller, a lead or head, the online desk, the CEO and
  // the Admin. Management, Finance and the warehouse have their own work.
  if (!["medrep", "online", "team_lead", "manager", "ceo", "admin"].includes(me.role))
    throw new Refusal(403, "not_allowed", "Customers to call is the sellers' and their heads' list.");
  const online = onlineDesk(me);
  const kind = (["hospital", "doctor", "patient", "drugstore", "distributor", "government"] as const).find((one) => one === asked.kind);
  // Patients are the online desk's; everyone else's list is the buying businesses and doctors.
  // An Rx CHC's list is their doctors; MD Telesales Oncology's their patients and doctors (the
  // Hospital Division's anesthesia telesales sell to hospitals and doctors: the default).
  // The Online desk's own customers are mostly patients, and the businesses that ordered through it.
  const kindIs: SQL = kind
    ? sql`c.kind = ${kind}`
    : online
      ? sql`true`
      : me.channel?.code === "RX" && me.role === "medrep"
        ? sql`c.kind = 'doctor'`
        : rxTelesales(me)
          ? sql`c.kind in ('patient', 'doctor')`
          : sql`c.kind <> 'patient'`;
  // One HQ's list (the By seller rows, the Home's refills card): the customers on the list of that
  // HQ's seat, by the rule below, so a row's count is what it opens.
  const areaIs: SQL = asked.area ? sql`hq = ${asked.area}` : sql`true`;
  // One seller's line (29 Nov: the head's "Own line" row opened no list): the customers on that
  // seller's list in the HQ asked, or, with no HQ asked, those in no HQ (a lead's or head's own
  // line). A By seller row opens with its own HQ and seller, so it opens what it counts.
  const sellerIs: SQL = asked.seller
    ? asked.area
      ? sql`owner = ${asked.seller}`
      : sql`owner = ${asked.seller} and hq is null`
    : sql`true`;
  // A B2C CHC's customers are their own (B2C CHC Playbook: the CHC on the first invoice owns the
  // customer): ones they added, ordered for, or whose enquiry is theirs; not every patient.
  const ownIs: SQL = online
    ? sql`(c.added_by = ${me.id}
        or exists (select 1 from sales_order o where o.customer_id = c.id and (o.medrep_id = ${me.id} or o.raised_by = ${me.id}))
        or exists (select 1 from lead l where l.customer_id = c.id and l.assigned_to = ${me.id}))`
    : sql`true`;
  // Whose list a customer is on (Aryan, 29 Nov, decision 9: "the Online desk's orders' refills go to
  // the Online desk, the MedRep's to the MedRep"): whoever sold their last order here, the person
  // holding that order's seat today (as every page credits a sale). A seller's list keeps their own
  // customers unless someone else sold the last order, and adds every customer whose last order they
  // sold, of any kind (an Rx CHC's patients too); a lead's and a head's, their people's. One customer
  // is on one list. A customer with no order here (Zoho's history only) stays where it was.
  const seller = me.role === "medrep" || online;
  const lead = me.role === "team_lead" || me.role === "manager";
  const soldHere = seller ? sql`ls.seller = ${me.id}` : lead ? sql`ls.seller in (select id from team)` : null;
  const mineIs: SQL = soldHere
    ? sql`((${kindIs} and ${ownIs} and ${seen(me)} and (ls.seller is null or ${soldHere}))
        or (${soldHere} and ${seller ? (kind ? sql`c.kind = ${kind}` : sql`true`) : kindIs}))`
    : sql`(${kindIs} and ${ownIs} and ${seen(me)})`;
  // Whose list each one is on, by name (29 Nov, the full check: a lead's "By seller" and each row
  // named the seat of the customer's HQ, so a patient whose last order the Online desk sold read
  // "Marwin Dy" and counted on Marwin's line): whoever sold their last order here (`owner`), and
  // that sale's HQ (`hq`: the seat it counts on; none for a lead's own seat, their own line). One
  // with no order here stays with their HQ's seat holder, and a lead's or head's own customer (no
  // HQ, added by them, 28 Nov) with them. The rows, the By seller lines and their counts read it.
  const base = sql`${team(me)},
    last_sale as (select distinct on (o.customer_id) o.customer_id as cid, ${creditedTo(today)} as seller, o.seat_id as seat
      from sales_order o where o.status not in ('draft', 'cancelled')
      order by o.customer_id, coalesce(o.submitted_at, o.created_at) desc, o.id desc),
    keeper as (select distinct on (s.area_id) s.area_id, h.person_id from seat s
        join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)}
      where s.active and not s.lead and s.area_id is not null
      order by s.area_id, h.starts_on desc, h.id desc),
    own_seat as (select distinct on (h.person_id) h.person_id, s.area_id from seat_holder h
        join seat s on s.id = h.seat_id and s.active and not s.lead
      where h.kind = 'holder' and ${inForce("h", today)}
      order by h.person_id, h.starts_on desc, h.id desc),
    listed as (select c.id,
        coalesce(ls.seller, k.person_id, case when c.area_id is null then (select p.id from person p
          where p.id = c.added_by and p.active and p.role in ('team_lead', 'manager')) end) as owner,
        case when ls.seller is null then c.area_id
          when ss.id is not null then case when ss.lead then null else ss.area_id end
          else os.area_id end as hq
      from customer c
        left join last_sale ls on ls.cid = c.id
        left join seat ss on ss.id = ls.seat
        left join own_seat os on os.person_id = ls.seller and ls.seat is null
        left join keeper k on k.area_id = c.area_id and ls.seller is null
      where c.active and ${mineIs}),
    mine as (select id, owner, hq from listed where ${areaIs} and ${sellerIs}),
    ${refillCtes(sql`select id from mine`, today)}`;
  return { base, kind, online };
}

/** Whose list (alias `m`, a `mine` row) in the head's words: their own line when a lead or head
 *  sold it on their own seat or added it in no HQ. */
const ownLine = sql`exists (select 1 from person p where p.id = m.owner and p.role in ('team_lead', 'manager'))`;

/** A list's rows (alias `st` joined to `m`, `c` and `a`, the list's HQ), as Customers to call and
 *  Next refills show them: the seller is whose list it is (decision 9), with that list's HQ. */
const rowColumns = (today: string) => sql`c.id::int as "customerId", c.name, c.kind, c.city, c.phone,
    case when m.hq is not null then a.name when ${ownLine} then 'Own line' end as area,
    (select p.name from person p where p.id = m.owner) as seller,
    to_char(st.last, 'YYYY-MM-DD') as "lastOn", st.orders, round(st.usual)::int as usual, st.since,
    to_char(st.last + st.want::int, 'YYYY-MM-DD') as "expectedOn",
    to_char(st."setOn", 'YYYY-MM-DD') as "setOn", case when st."setOn" is not null then c.refill_note end as "refillNote",
    -- The field's visits (Aryan, 19 Nov: "which hospitals has he visited?"): the last one done, by
    -- whom, and the next one planned.
    (select to_char(v.day, 'YYYY-MM-DD') from visit v where v.customer_id = c.id and v.status = 'done' order by v.day desc, v.id desc limit 1) as "lastVisitOn",
    (select p.name from visit v join person p on p.id = v.person_id where v.customer_id = c.id and v.status = 'done' order by v.day desc, v.id desc limit 1) as "lastVisitBy",
    (select to_char(v.day, 'YYYY-MM-DD') from visit v where v.customer_id = c.id and v.status = 'planned' and v.day >= ${today}::date order by v.day limit 1) as "nextVisitOn",
    case when st."setOn" is not null then (select p.name from person p where p.id = c.refill_set_by) end as "setBy", coalesce(st."lastTotal", 0)::float8 as "lastTotal",
    -- What they took last time: the medicines of that same last order (this CRM's or the old
    -- system's), named by the one label (lastItems below).
    case when st."lastOrigin" = 'crm'
      then (select json_agg(json_build_object('name', md.name, 'strength', md.strength, 'qty', i.qty, 'free', i.free) order by i.id)
         from order_item i join medicine md on md.id = i.medicine_id where i.order_id = st."lastRef")
      else (select json_agg(json_build_object('name', pi.name, 'strength', null, 'qty', pi.qty) order by pi.id)
         from past_order_item pi where pi.past_order_id = st."lastRef") end as "lastLines"`;

type Line = { name: string; strength: string | null; qty: number; free?: boolean };
type RowRead = Omit<Reorders["rows"][number], "lastItems"> & { lastLines: Line[] | null };

/** A row as the screens get it: its last order's medicines in words, each named once with its
 *  strength ("AnnaGet 1mg × 30", never "AnnaGet 1mg 1mg"), as every screen names a medicine. */
const withItems = ({ lastLines, ...row }: RowRead): Reorders["rows"][number] => ({
  ...row,
  lastItems: lastLines?.length ? lastLines.map((line) => `${medicineLabel(line.name, line.strength)} × ${line.qty}${line.free ? " (free)" : ""}`).join(", ") : null,
});

export async function reorders(
  db: Database,
  me: Me,
  asked: { state?: string; kind?: string; area?: number; seller?: number },
): Promise<Reorders> {
  const today = todayManila();
  const state = REORDER_STATES.find((one) => one === asked.state) ?? "due";
  const { base, kind, online } = listOf(me, asked, today);

  const [counts, list, areas, scope, hand] = await Promise.all([
    rows<{ state: ReorderState | "ok"; n: number; value: number }>(
      db,
      sql`${base} select state, count(*)::int as n, coalesce(sum("lastTotal"), 0)::float8 as value from st group by state`,
    ),
    rows<RowRead>(
      db,
      sql`${base} select ${rowColumns(today)}
        from st join mine m on m.id = st.cid join customer c on c.id = st.cid left join area a on a.id = m.hq
        where st.state = ${state}
        order by st."lastTotal" desc nulls last, st.since desc limit 200`,
    ),
    // The head's view, By seller: whose customers are slipping, a line for each seller's list (its
    // HQ, and a lead's own line apart), counted by the same rule as each seller's own list.
    me.role === "medrep" || online
      ? Promise.resolve([])
      : rows<Reorders["areas"][number]>(
          db,
          sql`${base} select x.* from (
              select m.hq::int as "areaId", coalesce(a.name, case when ${ownLine} then 'Own line' else 'No area' end) as area,
                -- Every state the seller's own list counts, so the lines add up to the lists (29 Nov,
                -- the re-check: a doctor due in two days was on no line).
                count(*) filter (where st.state = 'soon')::int as soon,
                count(*) filter (where st.state = 'due')::int as due, count(*) filter (where st.state = 'late')::int as late,
                count(*) filter (where st.state = 'at_risk')::int as "atRisk", count(*) filter (where st.state = 'lost')::int as lost,
                count(*) filter (where st.state = 'ok')::int as ok,
                -- The line's Next refills: the days set by hand, as the seller's own tab counts them.
                count(*) filter (where st."setOn" is not null)::int as "handSet",
                m.owner::int as "sellerId", (select p.name from person p where p.id = m.owner) as seller
              from st join mine m on m.id = st.cid left join area a on a.id = m.hq
              group by m.hq, a.name, m.owner) x
            order by x.late + x."atRisk" desc, x."areaId" is null, x.area, x.seller nulls last limit 100`,
        ),
    scopeOf(db, me, today, online, kind),
    // The Next refills tab's count: the days set by hand that still count (29 Nov, decision 17).
    rows<{ n: number }>(db, sql`${base} select count(*)::int as n from st where st."setOn" is not null`),
  ]);
  const of = (key: ReorderState | "ok") => counts.find((row) => row.state === key);
  return {
    today,
    state,
    kind: (kind ?? null) as CustomerKind | null,
    counts: (["ok", ...REORDER_STATES] as const).map((key) => ({ state: key, customers: of(key)?.n ?? 0, lastValue: of(key)?.value ?? 0 })),
    rows: list.map(withItems),
    areas,
    scope,
    handSet: hand[0]?.n ?? 0,
  };
}

/** GET /api/my/next-refills (29 Nov, Aryan: "there was a separate Next refill tab where you could see
 *  whose refill is coming; do the same for the MedRep"): the customers of the same list whose next
 *  refill was set by hand (on the order form, the case or their page) and still counts, the soonest
 *  first; a day already passed with no order since comes first. */
export async function nextRefills(db: Database, me: Me, asked: { kind?: string; area?: number; seller?: number }): Promise<NextRefills> {
  const today = todayManila();
  const { base, kind, online } = listOf(me, asked, today);
  const [list, scope] = await Promise.all([
    rows<RowRead>(
      db,
      sql`${base} select ${rowColumns(today)}
        from st join mine m on m.id = st.cid join customer c on c.id = st.cid left join area a on a.id = m.hq
        where st."setOn" is not null
        order by st."setOn", c.name, c.id limit 200`,
    ),
    scopeOf(db, me, today, online, kind),
  ]);
  return { today, scope, rows: list.map(withItems) };
}

/** What a lead's or the company's list holds, in words: the kind asked ("patients"), else everyone
 *  but patients, whose refills have their own page (29 Nov, the full check: Honey's header said "My
 *  teams' customers" over doctors and businesses only). */
const holds = (kind: CustomerKind | undefined) =>
  kind ? (CUSTOMER_KINDS.find((one) => one.key === kind)?.plural.toLowerCase() ?? "customers") : "doctors and businesses";

/** Whose customers the list is, in the person's own words: their seat's area, the teams they
 *  lead, the online desk, or the whole company; a lead's and the company's say what it holds. */
async function scopeOf(db: Database, me: Me, today: string, online: boolean, kind?: CustomerKind): Promise<Reorders["scope"]> {
  // An Online desk agent's list is her own patients (Aryan, 29 Nov: "each seller her/his own list",
  // Mary Jane's, Rachelle's), not the desk's: the heading says so.
  if (online) return { label: "Online desk", detail: "My patients · Online desk" };
  if (me.role === "medrep") {
    const seats = await rows<{ title: string; area: string | null; unit: string }>(
      db,
      sql`select s.title, a.name as area, u.name as unit from seat_holder h join seat s on s.id = h.seat_id
          join org_unit u on u.id = s.unit_id left join area a on a.id = s.area_id
        where h.person_id = ${me.id} and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc`,
    );
    const first = seats[0];
    return first
      ? // The HQ in a word, as the Home names it (20 Dec, the practical walk: Marwin's Refills said
        // "RX | TAFT", the Zoho-era name, where his Home says Mandaluyong).
        { label: first.area ? hqOf(first.area, me.name) : first.title, detail: `My customers · ${first.unit}` }
      : { label: me.area ? hqOf(me.area.name, me.name) : "My customers", detail: "Customers I added or in my area" };
  }
  if (me.role === "team_lead" || me.role === "manager") {
    const led = await ledUnits(db, me);
    // The boxes they lead at the top only: a box inside another they lead is part of it (28 Nov,
    // the walk: Javed's page said "3 teams · MD Telesales, Prescription Business, RX Business", where
    // Whole business says his business has 2 teams).
    const list = sql.join(led.map((id) => sql`${id}`), sql`, `);
    const units = led.length
      ? await rows<{ name: string }>(
          db,
          sql`with recursive up as (
              select u.id as start, u.parent_id as above from org_unit u where u.id in (${list})
              union all select up.start, p.parent_id from up join org_unit p on p.id = up.above where up.above is not null)
            select u.name from org_unit u where u.id in (${list})
              and not exists (select 1 from up where up.start = u.id and up.above in (${list}))
            order by u.name`,
        )
      : [];
    return {
      label: units.length === 1 ? (units[0]?.name as string) : units.length ? `${units.length} teams` : "My team",
      detail:
        units.length > 1
          ? `My teams' ${holds(kind)} · ${units.map((unit) => unit.name).join(", ")}`
          : `My team's ${holds(kind)}, every seat under me`,
    };
  }
  return { label: "Whole company", detail: `Every seller's ${holds(kind)}, by seller` };
}

/** May this person set a customer's next refill: the sellers who take the orders, their leads,
 *  and Management. */
const REFILL_ROLES = CUSTOMER_ADD_ROLES;

/** A customer's next refill: the day a person set (it counts until their next order), else their
 *  last order plus their usual gap (28 days with one order). */
export async function refillOf(db: Database, me: Me, customerId: number): Promise<Refill> {
  const today = todayManila();
  const [row] = await rows<{
    lastOn: string;
    orders: number;
    usual: number;
    suggestedOn: string;
    setOn: string | null;
  }>(
    db,
    sql`with ${refillCtes(sql`${customerId}`, today)}
      select to_char(st.last, 'YYYY-MM-DD') as "lastOn", st.orders, round(st.usual)::int as usual,
        to_char(st.last + round(st.usual)::int, 'YYYY-MM-DD') as "suggestedOn", to_char(st."setOn", 'YYYY-MM-DD') as "setOn"
      from st`,
  );
  const [set] = await rows<{ on: string | null; note: string | null; by: string | null; at: string | null }>(
    db,
    sql`select to_char(c.next_refill_on, 'YYYY-MM-DD') as on, c.refill_note as note, p.name as by,
        to_char(c.refill_set_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as at
      from customer c left join person p on p.id = c.refill_set_by where c.id = ${customerId}`,
  );
  // A day set before their latest order no longer counts: the usual gap after the new order does.
  const counts = Boolean(row?.setOn);
  return {
    lastOn: row?.lastOn ?? null,
    orders: row?.orders ?? 0,
    usual: row?.usual ?? DEFAULT_GAP,
    suggestedOn: row?.suggestedOn ?? null,
    setOn: counts ? (set?.on ?? null) : null,
    note: counts ? (set?.note ?? null) : null,
    setBy: counts ? (set?.by ?? null) : null,
    setAt: counts ? (set?.at ?? null) : null,
    nextOn: counts ? (set?.on ?? null) : (row?.suggestedOn ?? null),
    canSet: REFILL_ROLES.includes(me.role),
  };
}

/** Sets (or clears, with no day) a customer's next refill, for one who may see the customer. */
export async function setRefill(
  db: Database,
  me: Me,
  customerId: number,
  input: { on: string | null; note?: string | null },
): Promise<void> {
  allow(me, REFILL_ROLES, "set the next refill");
  const [seenIt] = await rows<{ id: number }>(
    db,
    sql`${team(me)} select c.id::int as id from customer c where c.id = ${customerId} and c.active and ${seen(me)}`,
  );
  if (!seenIt) throw new Refusal(404, "not_found", "No such customer, or it isn't one of yours.");
  await keepRefill(db, me, customerId, input);
}

/** The day typed for a next refill, checked: from today on, within a year. `field` names where it
 *  was typed (the customer's page "on", the order form "nextRefill.on"). */
export function checkRefillDay(on: string, field = "on", today = todayManila()): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new Refusal(400, "invalid", "Pick the day.", field);
  if (on < today) throw new Refusal(400, "invalid", "That day has passed. Pick a day from today on.", field);
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  if (on > limit.toISOString().slice(0, 10)) throw new Refusal(400, "invalid", "Pick a day within a year.", field);
}

/** Writes a customer's next refill as set by hand by `me` (or clears it, with no day): the
 *  customer's page, the case, and the order form on placing (29 Nov, decision 17), which calls it
 *  inside its own transaction once the customer is known to be theirs. */
export async function keepRefill(
  db: Runner,
  me: Me,
  customerId: number,
  input: { on: string | null; note?: string | null },
  field = "on",
): Promise<void> {
  if (input.on !== null) checkRefillDay(input.on, field);
  const note = input.note?.trim().slice(0, 200) || null;
  await db.execute(
    input.on === null
      ? sql`update customer set next_refill_on = null, refill_note = null, refill_set_by = ${me.id}, refill_set_at = now() where id = ${customerId}`
      : sql`update customer set next_refill_on = ${input.on}, refill_note = ${note}, refill_set_by = ${me.id}, refill_set_at = now() where id = ${customerId}`,
  );
}

/** How many of this person's customers need a call now: due, or due within two days (the menu's count). */
export async function refillsWaiting(db: Database, me: Me): Promise<{ soon: number; due: number }> {
  if (!["medrep", "online", "team_lead", "manager"].includes(me.role)) return { soon: 0, due: 0 };
  const list = await reorders(db, me, { state: "due" });
  const of = (key: ReorderState) => list.counts.find((one) => one.state === key)?.customers ?? 0;
  return { soon: of("soon"), due: of("due") };
}
