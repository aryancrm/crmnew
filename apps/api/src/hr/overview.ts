// The CEO's People overview (1 Dec 2026, docs/PLAN.md 34): HR keeps every person's data; the CEO
// sees the whole of it at once, read only. Headcount by business, joiners and leavers this month,
// vacant seats, who is in today and who is on leave, this month's overtime, the last two payrolls,
// and what waits for the CEO's yes. The CEO and the Admin are left out of the counts (outside HR's
// day). Each figure opens HR's page behind it.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { todayManila } from "../inventory/rules";
import type { Me, PeopleOverview } from "../types";
import { leaveOnSql } from "./leave-days";
import { HR_ROLES } from "./people";

const STAFF = sql`p.active and p.role not in ('admin', 'ceo')`;

export async function peopleOverview(db: Database, me: Me): Promise<PeopleOverview> {
  allow(me, HR_ROLES, "see the people overview");
  const today = todayManila();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [figures] = await rows<Omit<PeopleOverview, "byBusiness" | "payroll" | "today" | "month">>(
    db,
    sql`select
        (select count(*) from person p where ${STAFF})::int as headcount,
        (select count(*) from seat s where s.active and s.module not in ('ceo', 'admin')
          and not exists (select 1 from seat_holder h join person q on q.id = h.person_id and q.active
            where h.seat_id = s.id and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date)))::int as vacant,
        (select count(*) from pay_change where status = 'waiting')::int as "payChangesWaiting",
        (select count(*) from pay_release_ask where status = 'waiting')::int as "payrollWaiting"`,
  );
  const [day] = await rows<PeopleOverview["today"]>(
    db,
    sql`select
        (select count(distinct a.person_id) from attendance a join person p on p.id = a.person_id where ${STAFF} and a.day = ${today}::date)::int as "in",
        (select count(distinct l.person_id) from person_leave l join person p on p.id = l.person_id
          where ${STAFF} and l.status = 'approved' and ${leaveOnSql("l", sql`${today}::date`)})::int as "onLeave"`,
  );
  const [month] = await rows<PeopleOverview["month"]>(
    db,
    sql`select
        (select count(*) from employee e join person p on p.id = e.person_id where p.role not in ('admin', 'ceo')
          and e.hire_date between ${monthStart}::date and ${today}::date)::int as joiners,
        (select count(*) from employee e join person p on p.id = e.person_id where p.role not in ('admin', 'ceo')
          and e.left_on between ${monthStart}::date and ${today}::date)::int as leavers,
        (select count(*) from hr_form f join person p on p.id = f.person_id where p.role not in ('admin', 'ceo')
          and f.kind = 'ot' and f.status = 'approved' and f.day between ${monthStart}::date and ${today}::date)::int as "overtimeForms"`,
  );
  const byBusiness = await rows<PeopleOverview["byBusiness"][number]>(
    db,
    sql`select coalesce(c.name, 'No business') as name, count(*)::int as people
      from person p left join channel c on c.id = p.channel_id
      where ${STAFF} group by c.name order by count(*) desc, c.name`,
  );
  const payroll = await rows<PeopleOverview["payroll"][number]>(
    db,
    sql`select month, people, net::bigint::float8 as net from pay_run order by period_from desc limit 2`,
  );
  return {
    ...(figures as Omit<PeopleOverview, "byBusiness" | "payroll" | "today" | "month">),
    today: day ?? { in: 0, onLeave: 0 },
    month: month ?? { joiners: 0, leavers: 0, overtimeForms: 0 },
    byBusiness,
    payroll: payroll.map((one) => ({ ...one, net: Number(one.net) })),
  };
}
