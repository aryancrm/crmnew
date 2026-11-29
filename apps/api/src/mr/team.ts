// The team lead's side of the field (docs/PLAN.md 22), from the company's own hierarchy (the
// team switch narrows it to a box; the head sees every box under them, the CEO everything): each
// field person today (started where, visits closed of the day's, where they are now, orders
// placed at visits, the day report), what waits for the lead (day reports, calls to judge, plans,
// plan changes, expenses, off-list requests), the call report (SEFMED's Call reports), the
// attendance month (present = started working; leave and holidays from HR), the holidays, and the
// day's places on the map.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { attendanceDays } from "../hr/attendance";
import { holidaysOf } from "../hr/holidays";
import { Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { iso } from "../inventory/service";
import type { AttendanceDay, Me } from "../types";
import { accessOf, fieldPerson, inTeam, leadOf, mustSee, mustUse, teamSql } from "./access";
import { cardColumns, cardFrom, type CardSql, toCard } from "./cards";
import { DAY_END, DAY_ENDED_BY_ITSELF } from "./day-end";
import { seen } from "../customers/service";
import { FIELD_READ_ROLES } from "../field/visits";
import type { LeadQueue, MrMe, TeamToday, VisitCard } from "./words";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

/** Not the Online desk's customer (on customer alias c): one whose HQ is an Online desk seat's is
 *  the office's, not the field's (PLAN 32: the Online desk works from the office, no towns, no
 *  visits). 28 Nov, the walk: Team today's customers counted Mary Jane's Online desk patient. */
export const notOnlineDesk = sql`not exists (select 1 from seat od where od.area_id = c.area_id and od.module = 'online' and od.active)`;

/** How the field stands for this person, and whom they report to. */
export async function mrMe(db: Database, me: Me): Promise<MrMe> {
  const access = await accessOf(db, me);
  const leadId = await leadOf(db, me.id);
  // With their title (29 Nov, the walk: My day said "Team lead Honey Cordero"; she is the Sales Coach).
  const lead = leadId
    ? await rows<{ id: number; name: string; title: string | null }>(db, sql`select id::int as id, name, title from person where id = ${leadId}`)
    : [];
  return { access, lead: lead[0] ?? null };
}

async function mustLook(db: Database, me: Me) {
  const access = await mustUse(db, me);
  if (access === "mr") throw new Refusal(403, "not_allowed", "The team's pages are for team leads, heads and the CEO.");
  return access;
}

/** Each MR on a day (today by default). */
export async function teamToday(db: Database, me: Me, asked: { day?: string | null }): Promise<TeamToday> {
  await mustLook(db, me);
  const today = todayManila();
  const day = asked.day && DAY.test(asked.day) && asked.day <= today ? asked.day : today;
  const listed = await rows<Omit<TeamToday["people"][number], "absent" | "off">>(
    db,
    sql`${teamSql(me)} select p.id::int as id, p.name, ${iso("d.started_at")} as started, d.work_type as "workType",
        coalesce(to_json(d.cities), '[]'::json) as cities,
        -- A day gone by that nobody stopped ended by itself at midnight (Aryan, 29 Nov).
        ${iso(DAY_END)} as ended, ${DAY_ENDED_BY_ITSELF} as "endedByItself",
        coalesce((select e.kind = 'break' from field_day_event e where e.day_id = d.id and e.kind in ('break', 'resume')
          order by e.at desc, e.id desc limit 1), false) and ${sql.raw(DAY_END)} is null as "onBreak",
        count(v.id) filter (where not v.unplanned)::int as planned,
        count(v.id)::int as visits,
        count(v.id) filter (where v.status = 'done')::int as done,
        count(v.id) filter (where v.status = 'skipped')::int as skipped,
        count(v.id) filter (where v.status = 'missed')::int as missed,
        count(v.id) filter (where v.status = 'planned')::int as open,
        count(v.id) filter (where v.status = 'done' and v.productive = 'yes')::int as productive,
        (select count(*) from visit_order vo join sales_order o on o.id = vo.order_id join visit w on w.id = vo.visit_id
          where w.person_id = p.id and w.day = ${day}::date and o.status <> 'cancelled')::int as booked,
        (select coalesce(sum(o.total), 0) from visit_order vo join sales_order o on o.id = vo.order_id join visit w on w.id = vo.visit_id
          where w.person_id = p.id and w.day = ${day}::date and o.status <> 'cancelled')::float8 as "bookedAmount",
        (select c.name from visit a join customer c on c.id = a.customer_id where a.person_id = p.id and a.day = ${day}::date
          and a.status = 'planned' and a.checked_in_at is not null order by a.checked_in_at desc limit 1) as at,
        d.report_status as report
      from person p
      left join field_day d on d.person_id = p.id and d.day = ${day}::date
      left join visit v on v.person_id = p.id and v.day = ${day}::date
      -- The one looking too, on a day they worked in the field themselves: their own line (Aryan,
      -- 28 Nov: "His own line": a Country Mentor goes to the field and brings orders).
      where ${fieldPerson} and ${inTeam(me, "p.id")}
      group by p.id, p.name, p.role, d.id
      -- A lead with nothing in the field that day isn't listed; every MedRep is (none is the point).
      having p.role = 'medrep' or d.id is not null or count(v.id) > 0
      order by d.started_at is null, p.name`,
  );
  // Each one's absent days this month on their row (28 Nov, the flow): the days View attendance
  // marks absent, which Who's working counts too (Marwin 8 on the copy). And why one who hasn't
  // started isn't due that day, as Who's working says it (29 Nov, the walk: on Sunday the 8 who
  // rested read "Absent" and the day 27.3% present): a rest day, a holiday, leave; or approved work
  // from home or official business (Aryan, 29 Nov: "someone working from home isn't absent").
  const marks = await monthMarks(db, listed.map((one) => one.id), day);
  const people = listed.map((one) => ({
    ...one,
    absent: marks.get(one.id)?.absent ?? 0,
    off: one.started ? null : (marks.get(one.id)?.off ?? null),
  }));
  const [waiting] = await rows<TeamToday["waiting"]>(
    db,
    sql`${teamSql(me)} select
        (select count(*) from field_day where report_status = 'sent' and person_id <> ${me.id} and ${inTeam(me, "person_id")})::int as reports,
        (select count(*) from visit where status = 'done' and productive = 'pending' and person_id <> ${me.id} and ${inTeam(me, "person_id")})::int as judge,
        (select count(*) from visit_plan where status = 'sent' and person_id <> ${me.id} and ${inTeam(me, "person_id")})::int as plans,
        -- The month of the oldest plan waiting, so its link opens that month (a plan sent for next
        -- month is found there).
        (select to_char(min(month), 'YYYY-MM') from visit_plan where status = 'sent' and person_id <> ${me.id} and ${inTeam(me, "person_id")}) as "plansMonth",
        (select count(*) from plan_deviation where status = 'waiting' and person_id <> ${me.id} and ${inTeam(me, "person_id")})::int as deviations,
        (select count(*) from field_expense where status = 'pending' and person_id <> ${me.id} and ${inTeam(me, "person_id")})::int as expenses`,
  );
  const weekStart = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  // The one looking is in their team's figures (closed visits, Call Champion, the feed) when they
  // worked in the field themselves, as in its list of people (28 Nov: their own line); what waits
  // for them (above) never counts their own.
  const [clients, closed, champions, feed] = await Promise.all([
    rows<TeamToday["clients"]>(
      db,
      sql`${teamSql(me)} select count(*) filter (where c.kind = 'doctor')::int as doctors,
          count(*) filter (where c.kind = 'hospital')::int as hospitals,
          count(*) filter (where c.kind in ('drugstore', 'distributor'))::int as firms
        from customer c where c.active and c.kind in ('doctor', 'hospital', 'drugstore', 'distributor')
          and ${FIELD_READ_ROLES.includes(me.role) && !me.unit ? sql`true` : seen(me)} and ${notOnlineDesk}`,
    ),
    rows<TeamToday["closed"]>(
      db,
      // The week is Monday to Sunday, whole even across the month's start (29 Nov: "one week
      // everywhere"; on the 1st it counted only the 1st).
      sql`${teamSql(me)} select count(*) filter (where day = ${day}::date)::int as today, count(*) filter (where day >= ${weekStart}::date)::int as week,
          count(*) filter (where day >= ${`${day.slice(0, 7)}-01`}::date)::int as month
        from visit where status = 'done' and day between least(${`${day.slice(0, 7)}-01`}::date, ${weekStart}::date) and ${day}::date
          and ${inTeam(me, "person_id")}`,
    ),
    rows<TeamToday["champions"][number]>(
      db,
      sql`${teamSql(me)} select p.id::int as id, p.name, count(*)::int as closed from visit v join person p on p.id = v.person_id
        where v.status = 'done' and v.day = ${day}::date and ${inTeam(me, "v.person_id")}
        group by p.id, p.name order by closed desc, p.name limit 5`,
    ),
    rows<TeamToday["feed"][number]>(
      db,
      sql`${teamSql(me)} select * from (
          select ${iso("v.checked_in_at")} as at, p.name, p.id::int as "personId", 'checked_in' as what, c.name as client,
              v.id::int as "visitId", null::text as meeting, 0::float8 as booked
            from visit v join person p on p.id = v.person_id join customer c on c.id = v.customer_id
            where v.day = ${day}::date and v.checked_in_at is not null and ${inTeam(me, "v.person_id")}
          union all
          -- A closed visit says what came of it: met or not, and what was ordered there.
          select ${iso("v.done_at")} as at, p.name, p.id::int as "personId", 'closed' as what, c.name as client,
              v.id::int as "visitId", v.meeting,
              (select coalesce(sum(o.total), 0) from visit_order vo join sales_order o on o.id = vo.order_id
                where vo.visit_id = v.id and o.status <> 'cancelled')::float8
            from visit v join person p on p.id = v.person_id join customer c on c.id = v.customer_id
            where v.day = ${day}::date and v.done_at is not null and ${inTeam(me, "v.person_id")}) f
        order by at desc limit 40`,
    ),
  ]);
  return {
    day,
    today,
    people,
    clients: clients[0] ?? { doctors: 0, hospitals: 0, firms: 0 },
    closed: closed[0] ?? { today: 0, week: 0, month: 0 },
    champions,
    feed,
    totals: {
      people: people.length,
      started: people.filter((one) => one.started).length,
      planned: people.reduce((sum, one) => sum + one.planned, 0),
      // Every visit of the day, the tour plan's and those added on the day (29 Nov, the walk: "5 of
      // 5 visits closed" beside a list of 6, a visit added on the day left out).
      visits: people.reduce((sum, one) => sum + one.visits, 0),
      done: people.reduce((sum, one) => sum + one.done, 0),
      missed: people.reduce((sum, one) => sum + one.missed, 0),
      bookedAmount: people.reduce((sum, one) => sum + one.bookedAmount, 0),
      reportsToSee: people.filter((one) => one.report === "sent").length,
      off: people.filter((one) => one.off).length,
    },
    waiting: waiting ?? { reports: 0, judge: 0, plans: 0, plansMonth: null, deviations: 0, expenses: 0 },
  };
}

/** Day reports to see and calls to judge. */
export async function leadQueue(db: Database, me: Me): Promise<LeadQueue> {
  await mustLook(db, me);
  const [reports, judge] = await Promise.all([
    rows<LeadQueue["reports"][number]>(
      db,
      sql`${teamSql(me)} select d.person_id::int as "personId", p.name, to_char(d.day, 'YYYY-MM-DD') as day, ${iso("d.sent_at")} as "sentAt",
          (select count(*) from visit v where v.person_id = d.person_id and v.day = d.day and v.status = 'done')::int as done,
          (select count(*) from visit v where v.person_id = d.person_id and v.day = d.day and v.status = 'missed')::int as missed
        from field_day d join person p on p.id = d.person_id where d.report_status = 'sent' and d.person_id <> ${me.id}
          and ${inTeam(me, "d.person_id")}
        order by d.sent_at desc limit 100`,
    ),
    rows<CardSql & { feedback: string | null }>(
      db,
      sql`${teamSql(me)} select ${cardColumns}, v.feedback ${cardFrom} where v.status = 'done' and v.productive = 'pending'
          and v.person_id <> ${me.id} and ${inTeam(me, "v.person_id")}
        order by v.done_at desc limit 100`,
    ),
  ]);
  return { reports, judge: judge.map(({ feedback, ...card }) => ({ ...toCard(card), feedback })) };
}

export type CallReport = {
  from: string;
  to: string;
  rows: (VisitCard & {
    lastVisit: string | null;
    objectiveNote: string | null;
    feedback: string | null;
    workingWith: string[];
    followUpOn: string | null;
  })[];
  people: { id: number; name: string }[];
};

/** SEFMED's Call reports: visits over a span of days, one MR or all, a status or all. */
export async function callReport(
  db: Database,
  me: Me,
  asked: { from?: string | null; to?: string | null; person?: string | null; status?: string | null; kind?: string | null },
): Promise<CallReport> {
  const access = await mustUse(db, me);
  const today = todayManila();
  const to = asked.to && DAY.test(asked.to) ? asked.to : today;
  let from = asked.from && DAY.test(asked.from) ? asked.from : to;
  if (from > to) from = to;
  if (from < addDays(to, -92)) from = addDays(to, -92);
  const personId = access === "mr" ? me.id : Number(asked.person) || null;
  if (personId) await mustSee(db, me, personId);
  const status = ["planned", "done", "skipped", "missed"].includes(asked.status ?? "") ? asked.status : null;
  const kind = ["doctor", "hospital", "firm"].includes(asked.kind ?? "") ? asked.kind : null;
  const [found, people] = await Promise.all([
    rows<CallReport["rows"][number]>(
      db,
      sql`${teamSql(me)} select ${cardColumns}, v.objective_note as "objectiveNote", v.feedback,
          coalesce((select json_agg(w.name order by w.name) from person w where w.id = any (v.working_with)), '[]'::json) as "workingWith",
          (select to_char(max(b.day), 'YYYY-MM-DD') from visit b where b.customer_id = v.customer_id and b.status = 'done' and b.day < v.day) as "lastVisit",
          (select to_char(min(fu.due_on), 'YYYY-MM-DD') from field_follow_up fu where fu.visit_id = v.id) as "followUpOn"
        ${cardFrom} where v.day between ${from}::date and ${to}::date
          and ${personId ? sql`v.person_id = ${personId}` : inTeam(me, "v.person_id")}
          ${status ? sql`and v.status = ${status}` : sql``}
          ${kind ? (kind === "firm" ? sql`and c.kind in ('drugstore', 'distributor')` : sql`and c.kind = ${kind}`) : sql``}
        order by v.day desc, v.done_at desc nulls last, v.id desc limit 1000`,
    ),
    access === "mr"
      ? Promise.resolve([] as { id: number; name: string }[])
      : teamPeople(db, me),
  ]);
  return { from, to, rows: found, people };
}

export type AttendanceMonth = {
  month: string;
  person: { id: number; name: string };
  /** before: a day before they joined; covered: an official business or work from home with no time
   *  in (neither present nor absent, as HR counts it). */
  days: {
    day: string;
    mark: "present" | "absent" | "leave" | "weekly_off" | "holiday" | "ahead" | "before" | "covered";
    startedAt: string | null;
    workType: string | null;
  }[];
  totals: { present: number; absent: number; leave: number; weeklyOff: number; holiday: number };
  people: { id: number; name: string }[];
};

/** SEFMED's Attendance report: each day of the month present (started working), absent, on leave
 *  (HR's approved leave), weekly off or a holiday. Each day is worked out as HR's attendance works
 *  it out (28 Nov, the walk: Marwin read 22 days absent here and 8 on Who's working; this counted
 *  the days before he joined and his town's two non-working days): the person's own schedule,
 *  holidays (their town's too), joining day, leave and forms, from hr/attendance.ts. A day started
 *  in the field is present (starting it starts the attendance day too). */
export async function attendanceMonth(
  db: Database,
  me: Me,
  asked: { month?: string | null; person?: string | null },
): Promise<AttendanceMonth> {
  const access = await mustUse(db, me);
  const today = todayManila();
  const month = asked.month && MONTH.test(asked.month) ? asked.month : today.slice(0, 7);
  const personId = access === "mr" ? me.id : Number(asked.person) || me.id;
  await mustSee(db, me, personId);
  const first = `${month}-01`;
  const last = addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1);
  const [worked, person, people] = await Promise.all([
    rows<{ day: string; startedAt: string; workType: string }>(
      db,
      sql`select to_char(day, 'YYYY-MM-DD') as day, ${iso("started_at")} as "startedAt", work_type as "workType"
        from field_day where person_id = ${personId} and day between ${first}::date and ${last}::date`,
    ),
    rows<{ id: number; name: string; hiredOn: string | null }>(
      db,
      sql`select p.id::int as id, p.name,
          (select to_char(e.hire_date, 'YYYY-MM-DD') from employee e where e.person_id = p.id) as "hiredOn"
        from person p where p.id = ${personId}`,
    ),
    access === "mr" ? Promise.resolve([] as { id: number; name: string }[]) : teamPeople(db, me),
  ]);
  const hr = (await attendanceDays(db, [{ id: personId, hiredOn: person[0]?.hiredOn ?? null }], first, last)).get(personId);
  const hrDay = new Map((hr?.days ?? []).map((one) => [one.day, one]));
  const days: AttendanceMonth["days"] = [];
  for (let at = first; at <= last; at = addDays(at, 1)) {
    const work = worked.find((one) => one.day === at);
    const one = hrDay.get(at);
    const mark = markOf(at, today, Boolean(work), one);
    days.push({ day: at, mark, startedAt: work?.startedAt ?? one?.timeIn ?? null, workType: work?.workType ?? null });
  }
  const count = (mark: AttendanceMonth["days"][number]["mark"]) => days.filter((one) => one.mark === mark).length;
  return {
    month,
    person: { id: person[0]?.id as number, name: person[0]?.name as string },
    days,
    totals: { present: count("present"), absent: count("absent"), leave: count("leave"), weeklyOff: count("weekly_off"), holiday: count("holiday") },
    people,
  };
}

/** A day's mark on the Attendance report: present when the field day was started or HR has a time
 *  in that day; otherwise HR's own reading of it (before joining, leave, holiday, rest, absent, a
 *  form). The report and Team today's "absent this month" both read it, so they never differ. */
function markOf(at: string, today: string, fieldDay: boolean, one: AttendanceDay | undefined): AttendanceMonth["days"][number]["mark"] {
  return fieldDay || one?.timeIn
    ? "present"
    : at > today
      ? "ahead"
      : one?.kind === "before"
        ? "before"
        : one?.leave
          ? "leave"
          : one?.kind === "holiday"
            ? "holiday"
            : one?.kind === "rest"
              ? "weekly_off"
              : one?.absent
                ? "absent"
                : one?.form
                  ? "covered"
                  : // Today, a working day not started yet.
                    "ahead";
}

/** Each person's absent days in the month of `day`, as the Attendance report (Team today → a person
 *  → View attendance) marks them, which Who's working counts too (28 Nov, the flow: Team today's
 *  rows say it); and why they aren't due at work on `day` itself when HR reads it so: their rest
 *  day, a holiday (their town's too) or approved leave (29 Nov: Team today said "Absent" where Who's
 *  working said "Rest day"), or approved work from home or official business with no field day
 *  (Aryan, 29 Nov: not absent). Everyone's at once. */
async function monthMarks(
  db: Database,
  ids: number[],
  day: string,
): Promise<Map<number, { absent: number; off: TeamToday["people"][number]["off"] }>> {
  const out = new Map<number, { absent: number; off: TeamToday["people"][number]["off"] }>();
  if (!ids.length) return out;
  const today = todayManila();
  const first = `${day.slice(0, 7)}-01`;
  const last = addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1);
  const list = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
  const [people, worked] = await Promise.all([
    rows<{ id: number; hiredOn: string | null }>(
      db,
      sql`select p.id::int as id, (select to_char(e.hire_date, 'YYYY-MM-DD') from employee e where e.person_id = p.id) as "hiredOn"
        from person p where p.id in (${list})`,
    ),
    rows<{ personId: number; day: string }>(
      db,
      sql`select person_id::int as "personId", to_char(day, 'YYYY-MM-DD') as day
        from field_day where person_id in (${list}) and day between ${first}::date and ${last}::date`,
    ),
  ]);
  const hr = await attendanceDays(db, people, first, last);
  for (const person of people) {
    const fieldDays = new Set(worked.filter((one) => one.personId === person.id).map((one) => one.day));
    const days = hr.get(person.id)?.days ?? [];
    const mark = (one: AttendanceDay) => markOf(one.day, today, fieldDays.has(one.day), one);
    const that = days.find((one) => one.day === day);
    const onDay = that ? mark(that) : null;
    out.set(person.id, {
      absent: days.filter((one) => mark(one) === "absent").length,
      // Approved work from home or official business is no absence (Aryan, 29 Nov: "someone working
      // from home isn't absent"): said as such, as HR's day sheet says it.
      off:
        onDay === "weekly_off"
          ? "rest"
          : onDay === "holiday"
            ? "holiday"
            : onDay === "leave"
              ? "leave"
              : onDay === "covered"
                ? that?.form === "ob"
                  ? "ob"
                  : "wfh"
                : null,
    });
  }
  return out;
}

/** The field people of a lead's team (the team switch's box; everyone's for the CEO). */
export async function teamPeople(db: Database, me: Me): Promise<{ id: number; name: string }[]> {
  return rows<{ id: number; name: string }>(
    db,
    sql`${teamSql(me)} select p.id::int as id, p.name from person p where ${fieldPerson} and ${inTeam(me, "p.id")} and p.id <> ${me.id}
      order by p.name limit 400`,
  );
}

/** The year's holidays for the app's Holidays tile: the person's own, the national ones and their
 *  town's (29 Nov, the walk: attendance counted Metro Manila's 17–18 Nov as holidays, this page
 *  listed only the national ones). */
export async function holidayList(db: Database, me: Me, year: string | null | undefined) {
  await mustUse(db, me);
  const asked = year && /^\d{4}$/.test(year) ? year : todayManila().slice(0, 4);
  const own = (await holidaysOf(db, [me.id], `${asked}-01-01`, `${asked}-12-31`)).get(me.id) ?? new Map();
  return [...own]
    .map(([day, one]) => ({ day, name: one.name, kind: one.kind, local: one.local }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export type MapPeople = {
  day: string;
  people: { id: number; name: string; points: { at: string; what: string; place: string; client: string | null }[] }[];
};

/** Where each MR's phone was today at the moments the app took it: start, a change of place, a
 *  break, I'm here, a call closed, stop. No trail in between. */
export async function mapToday(db: Database, me: Me, person: number | null): Promise<MapPeople> {
  const access = await mustUse(db, me);
  const today = todayManila();
  const personId = access === "mr" ? me.id : person;
  if (personId) await mustSee(db, me, personId);
  const people = personId
    ? await rows<{ id: number; name: string }>(db, sql`select id::int as id, name from person where id = ${personId}`)
    : await teamPeople(db, me);
  const points = await rows<{ personId: number; at: string; what: string; place: string; client: string | null }>(
    db,
    sql`select * from (
        select d.person_id::int as "personId", ${iso("e.at")} as at,
          case e.kind when 'start' then 'Started working' when 'place' then 'Changed place' when 'break' then 'Break'
            when 'resume' then 'Back to work' else 'Stopped working' end as what, e.place, null::text as client
        from field_day_event e join field_day d on d.id = e.day_id where d.day = ${today}::date and e.place is not null
        union all
        select v.person_id::int, ${iso("v.checked_in_at")}, 'I''m here', v.check_in_place, c.name
        from visit v join customer c on c.id = v.customer_id where v.day = ${today}::date and v.check_in_place is not null
        union all
        select v.person_id::int, ${iso("v.done_at")}, 'Closed the call', v.closed_place, c.name
        from visit v join customer c on c.id = v.customer_id where v.day = ${today}::date and v.closed_place is not null) p
      order by at`,
  );
  return {
    day: today,
    people: people.map((one) => ({ ...one, points: points.filter((point) => point.personId === one.id).map(({ personId: _p, ...point }) => point) })),
  };
}
