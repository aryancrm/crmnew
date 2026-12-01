// A head's business at a glance, beyond the month's orders (Aryan, 28 Nov: "see how we can show the
// data we already have better, and what more we can show, and well": his plan's points 6, 7, 9 and
// 10 for Javed's Home). Each reads the team in view as the rest of his Home does:
// - the last six months, by the doctor's two ways and the Online desk (the same count as "How the
//   month's orders came", month by month);
// - the doctors: prescribing this month and last, new ones, ones who came back, and the ones who
//   ordered last month and not yet this month, by name, to chase;
// - the Online desk's month: enquiries, how many had a first reply within 15 minutes, became
//   orders, are open or were lost and why;
// - the guarantee letters of his people's patients: where each case stands, the letters' orders
//   and what the agencies still owe on them.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { may, Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { inForce } from "../org/service";
import { teamIds } from "../org/scope";
import { isPapRep, LEAD_READ_ROLES, roadStepOf, SOURCE_LABEL, stepsOf } from "../online/rules";
import { deskAgentSql, deskEnquirySql, waitsForAnswerSql } from "../online/desk";
import { headsTeamCase, mayOnCase } from "../online/service";
import { doctorOrders } from "../rx/doctors";
import type { LeadRoad, LeadSource, Me, OrderStatus, TeamDoctorsMonth, TeamLetters, TeamMonths, TeamOnlineMonth } from "../types";
import { collectionsWhose } from "../sellers/service";
import { hqOf } from "./hq-name";
import { agencyMoney } from "./owed";
import { letGoOf } from "../finance/dues";
import { teamSeats } from "./service";
import { ONLINE_DESK, waysOf } from "./ways";

const LEADS = ["team_lead", "manager", "ceo", "admin"];
const REPLY_MINUTES = 15;

function mustLead(me: Me): void {
  if (!LEADS.includes(me.role)) throw new Refusal(403, "not_allowed", "This is the leads' view.");
}
const monthBack = (month: string, back: number) => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 - back, 1)).toISOString().slice(0, 7);
};
const lastDayOf = (month: string) => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};
const list = (ids: number[]): SQL => sql.join(ids.map((id) => sql`${id}`), sql`, `);

/** The last six months (this one so far last): the orders by way, as "How the month's orders came". */
export async function teamMonths(db: Database, me: Me): Promise<TeamMonths> {
  mustLead(me);
  const today = todayManila();
  const current = today.slice(0, 7);
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  const months = [5, 4, 3, 2, 1, 0].map((back) => monthBack(current, back));
  const ways = await Promise.all(months.map((month) => waysOf(db, seatIds, month)));
  return {
    months: ways.map((one) => {
      const online = one.others.list.find((row) => row.source === ONLINE_DESK)?.value ?? 0;
      return {
        month: one.month,
        orders: one.orders,
        value: one.value,
        referral: one.referral.value,
        dispense: one.dispense.value,
        online,
        others: Math.max(0, one.others.value - online),
      };
    }),
  };
}

/** A doctor behind a count, by name: their key (rx/doctors.ts doctorKey), the seat of their latest
 *  order, their record when on file, the last order's day, and the month's value and orders. */
export type DoctorLine = { key: string; name: string; seat: number | null; customerId: number | null; lastOn: string; value: number; orders: number };

/** stoppedDoctors: the doctors who ordered last month and not yet this month through the seats
 *  given, by both of a doctor's ways (they bought, or a patient they sent did: rx/doctors.ts), last
 *  month's orders and value, the most first; `limit` of them, or all. One query for Javed's Doctors
 *  card (his field's seats, the ten biggest) and a MedRep's "To chase" on My doctors and /api/rx/day
 *  (his own seat, all of them), so the two lists are the same doctors (29 Nov). */
export async function stoppedDoctors(db: Database, seats: number[], today: string, limit: number | null): Promise<DoctorLine[]> {
  if (!seats.length) return [];
  const first = `${today.slice(0, 7)}-01`;
  const previous = monthBack(today.slice(0, 7), 1);
  return rows<DoctorLine>(
    db,
    sql`with d as materialized ${doctorOrders(list(seats))}
      select dkey as key, max(doctor) as name, (array_agg(seat order by day desc))[1]::int as seat, max(doctor_id)::int as "customerId",
        to_char(max(day), 'YYYY-MM-DD') as "lastOn", coalesce(sum(total), 0)::float8 as value, count(*)::int as orders
      from d where day between ${`${previous}-01`}::date and ${lastDayOf(previous)}::date
        and dkey not in (select dkey from d where day between ${first}::date and ${today}::date)
      group by dkey order by value desc, name ${limit === null ? sql`` : sql`limit ${limit}`}`,
  );
}

/** The field's doctors this month and last: who prescribes, who is new, who came back, who stopped. */
export async function teamDoctorsMonth(db: Database, me: Me): Promise<TeamDoctorsMonth> {
  mustLead(me);
  const today = todayManila();
  const month = today.slice(0, 7);
  const first = `${month}-01`;
  const previous = monthBack(month, 1);
  const prevFirst = `${previous}-01`;
  const prevLast = lastDayOf(previous);
  const empty: TeamDoctorsMonth = { thisMonth: 0, lastMonth: 0, newDoctors: 0, cameBack: 0, stopped: [], back: [] };
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  if (!seatIds.length) return empty;
  // The doctors are the field's: an Online desk HQ's orders are no doctor's way (PLAN 32).
  const field = (
    await rows<{ id: number }>(db, sql`select id::int as id from seat where id in (${list(seatIds)}) and module <> 'online'`)
  ).map((one) => one.id);
  if (!field.length) return empty;
  const d = doctorOrders(list(field));
  // The doctors behind a count, by name, the biggest first: those who ordered last month and not
  // yet this month (to chase, the very query of a MedRep's "To chase", 29 Nov), and those who came
  // back (28 Nov: each count opens what it counted). A doctor is one record (doctorKey, 29 Nov).
  type Named = DoctorLine;
  const [counts, stopped, back] = await Promise.all([
    rows<{ thisMonth: number; lastMonth: number; newDoctors: number; cameBack: number }>(
      db,
      sql`with d as materialized ${d},
          cur as (select distinct dkey from d where day between ${first}::date and ${today}::date),
          prev as (select distinct dkey from d where day between ${prevFirst}::date and ${prevLast}::date),
          firsts as (select dkey, min(day) as since from ${doctorOrders()} x where x.dkey in (select dkey from cur) group by dkey)
        select (select count(*) from cur)::int as "thisMonth", (select count(*) from prev)::int as "lastMonth",
          (select count(*) from firsts where since >= ${first}::date)::int as "newDoctors",
          (select count(*) from cur where dkey in (select dkey from prev))::int as "cameBack"`,
    ),
    stoppedDoctors(db, field, today, 10),
    // This month's orders of the doctors who also ordered last month.
    rows<Named>(
      db,
      sql`with d as materialized ${d}
        select dkey as key, max(doctor) as name, (array_agg(seat order by day desc))[1]::int as seat, max(doctor_id)::int as "customerId",
          to_char(max(day), 'YYYY-MM-DD') as "lastOn", coalesce(sum(total), 0)::float8 as value, count(*)::int as orders
        from d where day between ${first}::date and ${today}::date
          and dkey in (select dkey from d where day between ${prevFirst}::date and ${prevLast}::date)
        group by dkey order by value desc limit 10`,
    ),
  ]);
  const seats = [...new Set([...stopped, ...back].map((one) => one.seat).filter((id): id is number => id !== null))];
  const names = seats.length
    ? new Map(
        (
          await rows<{ seatId: number; area: string | null; person: string | null }>(
            db,
            sql`select s.id::int as "seatId", a.name as area,
                (select p.name from seat_holder h join person p on p.id = h.person_id where h.seat_id = s.id and h.kind = 'holder'
                  and ${inForce("h", today)} order by h.starts_on desc limit 1) as person
              from seat s left join area a on a.id = s.area_id where s.id in (${list(seats)})`,
          )
        ).map((one) => [one.seatId, one.area ? hqOf(one.area, one.person) : (one.person ?? "Own work")]),
      )
    : new Map<number, string>();
  const c = counts[0] ?? { thisMonth: 0, lastMonth: 0, newDoctors: 0, cameBack: 0 };
  const named = (one: Named) => ({
    key: one.key,
    name: one.name,
    hq: one.seat !== null ? (names.get(one.seat) ?? null) : null,
    customerId: one.customerId,
    lastOn: one.lastOn,
    value: one.value,
    orders: one.orders,
  });
  return { ...c, stopped: stopped.map(named), back: back.map(named) };
}

/** The Online desk's month in view: every Online desk HQ's enquiries together, with the cases
 *  themselves, so the list a count opens shows the very ones it counted (28 Nov, the walk: "Online
 *  desk enquiries 3" opened Headquarters, where the 3 showed only HQ by HQ). */
export async function teamOnlineMonth(db: Database, me: Me): Promise<TeamOnlineMonth> {
  mustLead(me);
  const today = todayManila();
  const month = today.slice(0, 7);
  const first = `${month}-01`;
  const empty: TeamOnlineMonth = {
    month,
    enquiries: 0,
    firstReplies: 0,
    inTime: 0,
    ordered: 0,
    open: 0,
    lost: 0,
    waiting: 0,
    lostWhy: [],
    cases: [],
    waitingCases: [],
  };
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  if (!seatIds.length) return empty;
  const online = (
    await rows<{ id: number }>(db, sql`select id::int as id from seat where id in (${list(seatIds)}) and active and module = 'online'`)
  ).map((one) => one.id);
  if (!online.length) return empty;
  const came = sql`(l.first_contact_at at time zone 'Asia/Manila')::date`;
  // A case's line: who it is, where it came from, the day, where it stands, its order, the first
  // reply's minutes and the HQ it counts for.
  const caseColumns = sql`l.id::int as id, l.name, l.source, l.case_type = 'website_order' as "websiteOrder",
      to_char(${came}, 'YYYY-MM-DD') as on, l.state = 'lost' as lost, nullif(trim(l.lost_reason), '') as why,
      (o.id is not null and o.status not in ('cancelled', 'draft')) as ordered,
      o.id::int as "orderId", o.code as "orderCode", o.total::float8 as value,
      (l.desk = 'online' and ${waitsForAnswerSql("l")}) as awaiting,
      (select min(m.at)::text from lead_message m where m.lead_id = l.id and m.direction = 'in') as "firstIn",
      -- The first reply after the first message in, in minutes (none yet: null).
      (extract(epoch from (
        (select min(r.at) from lead_message r where r.lead_id = l.id and r.direction = 'out'
          and r.at >= (select min(i.at) from lead_message i where i.lead_id = l.id and i.direction = 'in'))
        - (select min(i.at) from lead_message i where i.lead_id = l.id and i.direction = 'in'))) / 60)::float8 as minutes,
      a.name as area, p.name as person,
      -- Where an ordered case stands in the desk's own words (29 Nov: "Ordered" here where the desk
      -- said "Done"): its order's step and whether its invoice is paid, the road and the claim.
      l.road, o.status as "orderStatus", (l.claim_sent_on is not null) as "claimSent",
      (select v.status from invoice v where v.order_id = o.id and v.status <> 'cancelled' order by v.id desc limit 1) as "invoiceStatus",
      -- A letter's rest let go: the case reads "Settled", never "Paid" (29 Nov, R5).
      (select ${letGoOf(sql`v.id`)}::int from invoice v where v.order_id = o.id and v.status <> 'cancelled' order by v.id desc limit 1) as "invoiceLetGo",
      -- Who may open the case page (the case's own read rule, online/service.ts leadGate).
      l.desk, l.assigned_to::int as "assignedTo", l.origin_person_id::int as "originPersonId", ${headsTeamCase(me)} as team`;
  type CaseRow = {
    id: number;
    name: string;
    source: LeadSource;
    websiteOrder: boolean;
    on: string;
    lost: boolean;
    why: string | null;
    ordered: boolean;
    orderId: number | null;
    orderCode: string | null;
    value: number | null;
    awaiting: boolean;
    firstIn: string | null;
    minutes: number | null;
    area: string | null;
    person: string | null;
    road: LeadRoad;
    orderStatus: OrderStatus | null;
    claimSent: boolean;
    invoiceStatus: string | null;
    invoiceLetGo: number | null;
    desk: "online" | "pap";
    assignedTo: number | null;
    originPersonId: number | null;
    team: boolean;
  };
  // The desk's word for where a case stands (online/rules.ts roadStepOf and stepsOf, the desk card's
  // own): an ordered one by its order (Ordered, Awaiting payment, Done; a letter's Photo to agency,
  // Claimed, Paid), a lost one "Lost"; one still open is "Open" here, its tab's word.
  const deskWord = (one: CaseRow): string => {
    if (one.lost) return "Lost";
    if (!one.ordered || !one.orderStatus) return "Open";
    const step = roadStepOf({
      road: one.road,
      agency: null,
      lost: false,
      quoted: true,
      rxNeeded: false,
      files: new Set(),
      glApplied: true,
      glLetter: true,
      glVerified: true,
      glProblem: null,
      claimSent: one.claimSent,
      order: {
        status: one.orderStatus,
        flagReason: null,
        courier: null,
        tracking: null,
        rider: null,
        method: null,
        paid: one.invoiceStatus === "paid",
        advance: false,
        proof: false,
      },
    });
    return stepsOf(one.road, step, one.invoiceLetGo ?? 0).words.label;
  };
  // Whether the one looking may open the case page: the same two checks the case page makes
  // (online/service.ts leadGate), so a row opens only what will open.
  const mayOpen = (one: CaseRow): boolean => {
    const handed = one.originPersonId !== null && one.originPersonId === me.id;
    const allowed = me.role === "admin" || may(me, LEAD_READ_ROLES) || isPapRep(me) || handed || one.team;
    return allowed && (one.team || mayOnCase(me, { desk: one.desk, assignedTo: one.assignedTo, originPersonId: one.originPersonId }, "read"));
  };
  const [cases, waiting] = await Promise.all([
    rows<CaseRow>(
      db,
      // Each case counts for whoever worked its HQ on the day it came in, as on Headquarters.
      sql`select ${caseColumns}
        from lead l
          join seat_holder h on h.person_id = ${deskAgentSql("l")} and h.seat_id in (${list(online)}) and h.kind = 'holder'
            and h.starts_on <= ${came} and (h.ends_on is null or h.ends_on >= ${came})
          join seat s on s.id = h.seat_id left join area a on a.id = s.area_id
          left join person p on p.id = ${deskAgentSql("l")}
          left join sales_order o on o.id = l.order_id
        where ${deskEnquirySql("l")} and ${came} between ${first}::date and ${today}::date
        order by l.first_contact_at desc, l.id desc`,
    ),
    // Waiting for a reply now, whichever month it came in, with whoever works the HQ today.
    rows<CaseRow>(
      db,
      sql`select ${caseColumns}
        from lead l
          join seat_holder h on h.person_id = l.assigned_to and h.seat_id in (${list(online)}) and h.kind = 'holder' and ${inForce("h", today)}
          join seat s on s.id = h.seat_id left join area a on a.id = s.area_id
          left join person p on p.id = l.assigned_to
          left join sales_order o on o.id = l.order_id
        where l.desk = 'online' and ${waitsForAnswerSql("l")}
        order by l.first_contact_at desc, l.id desc`,
    ),
  ]);
  const why = new Map<string, number>();
  for (const one of cases.filter((row) => row.lost)) why.set(one.why ?? "No reason given", (why.get(one.why ?? "No reason given") ?? 0) + 1);
  const messaged = cases.filter((one) => one.firstIn !== null);
  const line = (one: CaseRow): TeamOnlineMonth["cases"][number] => ({
    id: one.id,
    name: one.name,
    source: one.source,
    label: SOURCE_LABEL[one.source] ?? one.source,
    websiteOrder: one.websiteOrder,
    on: one.on,
    stands: one.lost ? "lost" : one.ordered ? "ordered" : "open",
    step: deskWord(one),
    canOpen: mayOpen(one),
    why: one.lost ? (one.why ?? "No reason given") : null,
    orderId: one.ordered ? one.orderId : null,
    orderCode: one.ordered ? one.orderCode : null,
    value: one.ordered ? one.value : null,
    replyMinutes: one.firstIn !== null && one.minutes !== null ? Math.round(one.minutes) : null,
    waiting: one.awaiting,
    hq: hqOf(one.area, one.person),
    person: one.person,
  });
  return {
    month,
    enquiries: cases.length,
    firstReplies: messaged.filter((one) => one.minutes !== null).length,
    inTime: messaged.filter((one) => one.minutes !== null && one.minutes <= REPLY_MINUTES).length,
    ordered: cases.filter((one) => !one.lost && one.ordered).length,
    open: cases.filter((one) => !one.lost && !one.ordered).length,
    lost: cases.filter((one) => one.lost).length,
    waiting: waiting.length,
    lostWhy: [...why].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    cases: cases.map(line),
    waitingCases: waiting.map(line),
  };
}

/** The guarantee letters of the team's patients: where each open case stands, and the letters'
 *  orders with what the agencies still owe on them. */
export async function teamLetters(db: Database, me: Me): Promise<TeamLetters> {
  mustLead(me);
  const today = todayManila();
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  const people = teamIds(me);
  const [cases] = await rows<{ preparing: number; applied: number; letterIn: number; ordered: number; claimed: number }>(
    db,
    // A case is the team's when one of its people handed it to PAP or works it.
    sql`select count(*) filter (where l.state = 'open' and l.gl_applied_on is null and l.gl_letter_on is null and l.order_id is null)::int as preparing,
        count(*) filter (where l.state = 'open' and l.gl_applied_on is not null and l.gl_letter_on is null)::int as applied,
        count(*) filter (where l.state = 'open' and l.gl_letter_on is not null and l.order_id is null)::int as "letterIn",
        count(*) filter (where l.order_id is not null)::int as ordered,
        count(*) filter (where l.claim_sent_on is not null)::int as claimed
      from lead l
      where l.road = 'gl' and l.desk = 'pap' and (l.origin_person_id in ${people} or l.assigned_to in ${people})
        and (l.state = 'open' or l.first_contact_at >= ${addDays(today, -365)}::date)`,
  );
  const [money] = seatIds.length
    ? await rows<{ orders: number; billed: number }>(
        db,
        sql`select count(distinct o.id)::int as orders, coalesce(sum(i.total), 0)::float8 as billed
          from sales_order o join invoice i on i.order_id = o.id and i.status <> 'cancelled'
          where o.order_type = 'gl' and o.seat_id in (${list(seatIds)}) and o.status <> 'cancelled'`,
      )
    : [];
  // What the agencies still owe: the very figure Collections' "Guarantee letters' money" lists
  // (?gl=1), the one rule of dues.ts (29 Nov: "₱216 still due from the agencies" opened all of
  // Collections, ₱276 with a patient's own ₱60).
  const agencies = await agencyMoney(db, collectionsWhose(me));
  return {
    preparing: cases?.preparing ?? 0,
    applied: cases?.applied ?? 0,
    letterIn: cases?.letterIn ?? 0,
    ordered: cases?.ordered ?? 0,
    claimed: cases?.claimed ?? 0,
    orders: money?.orders ?? 0,
    billed: money?.billed ?? 0,
    due: agencies.amount,
  };
}
