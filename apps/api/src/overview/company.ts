// The company at a glance, for the CEO's Home (Aryan, 19 Nov: "put on the Home everything you can
// about the company, useful or not; it used to be so colourful"): its people by department and who
// is working today, each channel's month against its target, the month's sales day by day, the top
// sellers, customers and medicines, the Online desk's enquiries by where they came from, the orders
// by step, the stock by warehouse and the customers by kind. Read in one call; each part is small.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { attendanceToday } from "../hr/attendance";
import { addDays, todayManila } from "../inventory/rules";
import { deskEnquirySql, waitsForAnswerSql } from "../online/desk";
import { periodFacts } from "../sales/rules";
import { NO_HQ_ROW, sheetChannelSales } from "../sales/service";
import type { AttendanceDay, CompanyGlance, Me } from "../types";

export async function companyGlance(db: Database, me: Me): Promise<CompanyGlance> {
  allow(me, ["ceo", "admin"], "see the company at a glance");
  const today = todayManila();
  const first = `${today.slice(0, 7)}-01`;
  const [
    departments,
    working,
    channels,
    days,
    sellers,
    customers,
    medicines,
    enquiries,
    enquiryStates,
    orders,
    stock,
    kinds,
  ] = await Promise.all([
    rows<{ name: string; people: number }>(
      db,
      sql`with recursive tree as (
          select u.id, u.id as top from org_unit u join org_unit c on c.id = u.parent_id and c.kind = 'company' where u.active
          union all select u.id, t.top from org_unit u join tree t on u.parent_id = t.id where u.active)
        select top.name, count(distinct h.person_id)::int as people from tree t join org_unit top on top.id = t.top
          join seat s on s.unit_id = t.id and s.active
          join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          join person p on p.id = h.person_id and p.active
        group by top.name order by 2 desc`,
    ),
    // Who works here, each person once (29 Nov: the departments added up counted someone in two
    // departments twice, "People 112"), and how many of them signed in today: one count for both
    // (the re-check: "Working today 6 of 111" beside "People 110", the 111 the CEO too).
    rows<{ in: number; all: number; people: number }>(
      db,
      sql`with recursive tree as (
            select u.id from org_unit u join org_unit c on c.id = u.parent_id and c.kind = 'company' where u.active
            union all select u.id from org_unit u join tree t on u.parent_id = t.id where u.active),
          staff as (select distinct h.person_id from tree t join seat s on s.unit_id = t.id and s.active
            join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
            join person p on p.id = h.person_id and p.active)
        select (select count(distinct a.person_id) from attendance a where a.day = ${today}::date and a.time_in is not null
              and a.person_id in (select person_id from staff))::int as in,
          (select count(*) from staff)::int as all,
          (select count(*) from staff)::int as people`,
    ),
    // The target sheet's channels, the same list as "Sales this month" above it (22 Nov); not the
    // row that only counts the customers in no HQ (it sells nothing).
    sheetChannelSales(db, periodFacts({})).then((found) =>
      found.filter((one) => one.id !== NO_HQ_ROW).map((one) => ({ code: "", name: one.name, target: one.target ?? 0, sold: one.sold })),
    ),
    rows<{ day: string; amount: number }>(
      db,
      sql`select to_char(s.issued_on, 'YYYY-MM-DD') as day, sum(s.net)::float8 as amount from sale_invoice s
        where s.status <> 'cancelled' and s.issued_on between ${first}::date and ${today}::date group by 1 order by 1`,
    ),
    // Each seller, customer and medicine by its own number (two of the same name stay two), so
    // its bar opens its page (7 Dec).
    rows<{ id: number | null; name: string; amount: number }>(
      db,
      sql`select p.id::int as id, coalesce(p.name, 'Not tied to a seat') as name, sum(s.net)::float8 as amount from sale_invoice s
          left join lateral (select h.person_id from seat_holder h where h.seat_id = s.seat_id and h.kind = 'holder' order by h.ends_on desc nulls first, h.starts_on desc limit 1) h on true
          left join person p on p.id = coalesce(s.medrep_id, h.person_id)
        where s.status <> 'cancelled' and s.issued_on between ${first}::date and ${today}::date group by 1, 2 order by 3 desc, 2 limit 5`,
    ),
    rows<{ id: number; name: string; amount: number }>(
      db,
      sql`select c.id::int as id, c.name, sum(s.net)::float8 as amount from sale_invoice s join customer c on c.id = s.customer_id
        where s.status <> 'cancelled' and s.issued_on between ${first}::date and ${today}::date group by c.id, c.name order by 3 desc, 2 limit 5`,
    ),
    rows<{ id: number; name: string; amount: number }>(
      db,
      sql`select m.id::int as id, m.name, sum(oi.qty * oi.unit_price)::float8 as amount from order_item oi join sales_order o on o.id = oi.order_id join medicine m on m.id = oi.medicine_id
        where o.status not in ('draft', 'cancelled') and (o.created_at at time zone 'Asia/Manila')::date >= ${first}::date and not oi.free
        group by m.id, m.name order by 3 desc, 2 limit 5`,
    ),
    // The Online desk's enquiries, the ones its list (/leads) shows, by the day they first came in as
    // the list's month does (29 Nov, the full check: "Enquiries this month 16" counted 7 PAP referral
    // cases its list of 9 doesn't have). An enquiry the desk handed to PAP is still the desk's
    // (Aryan, 29 Nov: "PAP is only a way orders come"), in its list too (online/desk.ts); PAP's own
    // cases (the MedReps' referrals, the ones PAP opened) are counted apart, with their own list.
    rows<{ source: string; count: number }>(
      db,
      sql`select coalesce(nullif(l.chat_channel, ''), nullif(l.source, ''), 'Other') as source, count(*)::int as count from lead l
        where ${deskEnquirySql("l")} and (l.first_contact_at at time zone 'Asia/Manila')::date >= ${first}::date group by 1 order by 2 desc limit 6`,
    ),
    rows<{ all: number; waiting: number; ordered: number; month: number; pap: number }>(
      db,
      sql`select count(*) filter (where ${deskEnquirySql("l")})::int as all,
          -- Waiting for the desk's answer now (a case typed by hand and left at New too, 29 Nov).
          count(*) filter (where l.desk = 'online' and ${waitsForAnswerSql("l")})::int as waiting,
          count(*) filter (where ${deskEnquirySql("l")} and (l.first_contact_at at time zone 'Asia/Manila')::date >= ${first}::date
            and exists (select 1 from sales_order o where o.id = l.order_id and o.status not in ('draft', 'cancelled')))::int as ordered,
          count(*) filter (where ${deskEnquirySql("l")} and (l.first_contact_at at time zone 'Asia/Manila')::date >= ${first}::date)::int as month,
          count(*) filter (where l.desk = 'pap' and not ${deskEnquirySql("l")} and (l.first_contact_at at time zone 'Asia/Manila')::date >= ${first}::date)::int as pap
        from lead l`,
    ),
    rows<{ status: string; count: number }>(
      db,
      sql`select status, count(*)::int as count from sales_order where status <> 'draft' and (created_at at time zone 'Asia/Manila')::date >= ${first}::date group by 1 order by 2 desc`,
    ),
    // Every warehouse holding stock, the most first, with its id so its line opens its own stock
    // (7 Dec: "which stock is where"; it was the six biggest, by name only).
    // Pieces and value are what can still be sold, the stock page's own rule (7 Dec, the walk: a
    // home-stock tile said 3 pieces and its page showed none, the 3 were expired); the expired
    // pieces beside them, so a warehouse holding only expired stock still shows.
    rows<{ id: number; name: string; value: number; pieces: number; expired: number }>(
      db,
      sql`select w.id, w.name,
          coalesce(sum(st.qty * coalesce(b.unit_cost, 0)) filter (where b.expires_on >= ${today}::date), 0)::float8 as value,
          coalesce(sum(st.qty) filter (where b.expires_on >= ${today}::date), 0)::int as pieces,
          coalesce(sum(st.qty) filter (where b.expires_on < ${today}::date), 0)::int as expired
        from warehouse w join stock st on st.warehouse_id = w.id join batch b on b.id = st.batch_id
          join medicine m on m.id = b.medicine_id and m.active
        where w.active and st.qty > 0 group by w.id, w.name order by 3 desc, 4 desc, 5 desc`,
    ),
    rows<{ kind: string; count: number }>(
      db,
      sql`select kind, count(*)::int as count from customer where active group by 1 order by 2 desc`,
    ),
  ]);
  return {
    today,
    attendance: await attendanceGlance(db, me, today),
    departments,
    working: { in: working[0]?.in ?? 0, all: working[0]?.all ?? 0 },
    people: working[0]?.people ?? 0,
    channels,
    days,
    sellers,
    customers,
    medicines,
    enquiries: { bySource: enquiries, ...(enquiryStates[0] ?? { all: 0, waiting: 0, ordered: 0, month: 0, pap: 0 }) },
    orders,
    stock,
    kinds,
  };
}

const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(iso));

/** Where a person's day stands on the CEO's "At work today": on leave, in on time or late, not in
 *  yet, or neither ("away": on approved work from home or official business with no time in, who is
 *  working, not missing, Aryan, 29 Nov: "someone working from home isn't absent"; "off": a rest day,
 *  a holiday). */
export function glanceState(today: AttendanceDay): "onLeave" | "late" | "onTime" | "away" | "notIn" | "off" {
  if (today.leave && !today.halfDay) return "onLeave";
  if (today.timeIn) return today.lateMinutes > 0 ? "late" : "onTime";
  if (today.form) return "away";
  return today.kind === "work" ? "notIn" : "off";
}

/** Today's attendance at a glance: HR's own reading of each day (start, grace, leave, rest days),
 *  counted for the company and each department, with the first in, the late ones, the desks'
 *  people started, and this week day by day. */
async function attendanceGlance(db: Database, me: Me, today: string): Promise<CompanyGlance["attendance"]> {
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const [day, homes, desks, week] = await Promise.all([
    attendanceToday(db, me),
    // Each person's department: the chart's top box their seat sits under.
    rows<{ personId: number; name: string }>(
      db,
      sql`with recursive tree as (
          select u.id, u.id as top from org_unit u join org_unit c on c.id = u.parent_id and c.kind = 'company' where u.active
          union all select u.id, t.top from org_unit u join tree t on u.parent_id = t.id where u.active)
        select distinct on (h.person_id) h.person_id::int as "personId", top.name from tree t join org_unit top on top.id = t.top
          join seat s on s.unit_id = t.id and s.active
          join seat_holder h on h.seat_id = s.id and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by h.person_id, (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id`,
    ),
    rows<{ desk: string; seats: number; name: string | null; since: string | null }>(
      db,
      sql`select d.desk, (select count(*) from person p where p.active and p.role = d.desk)::int as seats, p.name,
          to_char(ds.started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as since
        from (values ('management'), ('finance'), ('dispatch')) as d(desk)
          -- Started today and not ended (as desks/service.ts reads a desk's start): a start left open
          -- on an earlier day is no one at the desk today.
          left join desk_shift ds on ds.desk = d.desk and ds.ended_at is null
            and (ds.started_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date
          left join person p on p.id = ds.person_id
        order by d.desk, ds.started_at`,
    ),
    // This week's working days so far: in on time, late (past the start and its grace), not in. The
    // working week is Monday to Saturday (hr/work-time.ts DEFAULT_SCHEDULE) and the company's
    // holidays (the calendar's, hr/holidays.ts) are no working day.
    rows<{ day: string; onTime: number; late: number; people: number }>(
      db,
      sql`with d as (select starts, grace_minutes from work_schedule where is_default and active limit 1)
        select to_char(g.day, 'YYYY-MM-DD') as day,
          count(a.id) filter (where (a.time_in at time zone 'Asia/Manila')::time <= coalesce(ws.starts, d.starts) + make_interval(mins => coalesce(ws.grace_minutes, d.grace_minutes)))::int as "onTime",
          count(a.id) filter (where (a.time_in at time zone 'Asia/Manila')::time > coalesce(ws.starts, d.starts) + make_interval(mins => coalesce(ws.grace_minutes, d.grace_minutes)))::int as late,
          (select count(*) from person p2 where p2.active and p2.role not in ('admin', 'ceo'))::int as people
        from generate_series(${monday}::date, ${today}::date, interval '1 day') as g(day)
          cross join d
          left join attendance a on a.day = g.day::date
          left join person p on p.id = a.person_id and p.active
          left join work_schedule ws on ws.id = p.schedule_id
        where extract(isodow from g.day) <= 6
          and not exists (select 1 from holiday hd where hd.active and hd.day = g.day::date)
        group by g.day order by g.day`,
    ),
  ]);
  const homeOf = new Map(homes.map((one) => [one.personId, one.name]));
  const working = day.people.filter((one) => one.role !== "admin" && one.role !== "ceo");
  // Someone on approved work from home or official business with no time in is working, not missing,
  // as Who's working counts them (glanceState).
  const stateOf = (one: (typeof working)[number]) => glanceState(one.today);
  const tally = (list: typeof working) => ({
    onTime: list.filter((one) => stateOf(one) === "onTime").length,
    late: list.filter((one) => stateOf(one) === "late").length,
    notIn: list.filter((one) => stateOf(one) === "notIn").length,
    onLeave: list.filter((one) => stateOf(one) === "onLeave").length,
  });
  const byDepartment = new Map<string, typeof working>();
  for (const one of working) {
    const name = homeOf.get(one.personId) ?? "Others";
    byDepartment.set(name, [...(byDepartment.get(name) ?? []), one]);
  }
  const came = working.filter((one) => one.today.timeIn).sort((a, b) => (a.today.timeIn ?? "").localeCompare(b.today.timeIn ?? ""));
  const deskNames: Record<string, string> = { management: "Management", finance: "Finance", dispatch: "Dispatch" };
  return {
    ...tally(working),
    departments: [...byDepartment.entries()]
      .map(([name, list]) => ({ name, ...tally(list) }))
      .sort((a, b) => b.onTime + b.late + b.notIn + b.onLeave - (a.onTime + a.late + a.notIn + a.onLeave)),
    first: came.slice(0, 5).map((one) => ({ name: one.name, title: one.title, at: timeOf(one.today.timeIn as string) })),
    lateList: came
      .filter((one) => one.today.lateMinutes > 0)
      .sort((a, b) => b.today.lateMinutes - a.today.lateMinutes)
      .slice(0, 8)
      .map((one) => ({ name: one.name, title: one.title, at: timeOf(one.today.timeIn as string), minutes: one.today.lateMinutes })),
    desks: ["management", "finance", "dispatch"].map((desk) => {
      const list = desks.filter((one) => one.desk === desk);
      return {
        desk: deskNames[desk] as string,
        seats: list[0]?.seats ?? 0,
        people: list
          .filter((one) => one.name && one.since)
          .map((one) => {
            const at = new Date(one.since as string);
            const minutes = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Manila" }).format(at).replace(":", ""));
            return { name: one.name as string, since: timeOf(one.since as string), late: minutes > 815 };
          }),
      };
    }),
    week: week.map((one) => ({ day: one.day, onTime: one.onTime, late: one.late, notIn: Math.max(0, one.people - one.onTime - one.late) })),
  };
}
