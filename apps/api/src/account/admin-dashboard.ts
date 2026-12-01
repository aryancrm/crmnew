// The Admin's Home (30 Nov: "a proper dashboard for the admin side, with graphs, pies, the number of
// users active"): the accounts and their security, who is online and signing in, the activity
// log's last 30 days, and the system's health (slow screens, sign-ups waiting). Read only; each
// figure opens the page that does the work. Admin only.

import { sql } from "drizzle-orm";
import { ACT_IDLE_MINUTES } from "../audit/activity";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { ROLE_LABEL, type Role } from "../people/roles";
import { ACCOUNT_ROLES } from "../org/service";
import type { AdminDashboard, Me } from "../types";

/** "Online now": a session used within this many minutes. */
const ONLINE_MINUTES = 15;
const DAYS = 30;

export async function adminDashboard(db: Database, me: Me): Promise<AdminDashboard> {
  allow(me, ACCOUNT_ROLES, "see the Admin's Home");
  const today = sql`(now() at time zone 'Asia/Manila')::date`;
  const manilaDay = (column: string) => sql.raw(`(${column} at time zone 'Asia/Manila')::date`);

  const [people] = await rows<AdminDashboard["people"]>(
    db,
    sql`with p as (
        select p.*, (p.active and p.role not in ('ceo', 'admin', 'hr')
          and not exists (select 1 from employee e where e.person_id = p.id)
          and not exists (select 1 from seat_holder h where h.person_id = p.id)) as open
        from person p)
      select count(*) filter (where active)::int as active,
        count(*) filter (where active and not open)::int as assigned,
        count(*) filter (where open)::int as unassigned,
        count(*) filter (where not active)::int as deactivated,
        count(*) filter (where active and exists (select 1 from person_two_step t where t.person_id = p.id and t.on_at is not null))::int as "twoStepOn",
        count(*) filter (where active and must_change_password)::int as "temporaryPassword",
        count(*) filter (where active and locked_until > now())::int as locked,
        count(*) filter (where active and last_sign_in_at is null)::int as "neverSignedIn"
      from p`,
  );

  // Who was here: a session used, a sign-in, or a line in the activity log since then.
  const seenSince = (since: ReturnType<typeof sql>) => sql`(select count(distinct id)::int from (
      select s.person_id as id from session s where s.viewed_by is null and s.last_seen_at >= ${since}
      union select p.id from person p where p.last_sign_in_at >= ${since}
      union select a.doer_id from activity_log a where a.doer_id is not null and a.at >= ${since}
    ) seen)`;
  const startOfToday = sql`(${today}::timestamp at time zone 'Asia/Manila')`;
  const [online] = await rows<AdminDashboard["online"]>(
    db,
    sql`select
        (select count(distinct s.person_id)::int from session s
          where s.viewed_by is null and s.expires_at > now() and s.last_seen_at > now() - make_interval(mins => ${ONLINE_MINUTES})) as now,
        ${seenSince(startOfToday)} as today,
        ${seenSince(sql`${startOfToday} - interval '6 days'`)} as week,
        ${seenSince(sql`${startOfToday} - interval '29 days'`)} as month,
        (select count(*)::int from session s where s.viewed_by is null and s.expires_at > now()) as sessions,
        (select count(*)::int from session s where s.acting_since is not null and s.expires_at > now()
          and s.acting_seen > now() - make_interval(mins => ${ACT_IDLE_MINUTES})) as acting,
        (select count(*)::int from activity_log a where a.kind = 'sign_in_failed' and ${manilaDay("a.at")} = ${today}) as "failedToday"`,
  );

  const roleRows = await rows<{ role: Role; count: number }>(
    db,
    sql`select p.role, count(*)::int as count from person p
      where p.active and (p.role in ('ceo', 'admin') or exists (select 1 from employee e where e.person_id = p.id)
        or exists (select 1 from seat_holder h where h.person_id = p.id))
      group by p.role order by count(*) desc, p.role`,
  );

  const days = await rows<AdminDashboard["days"][number]>(
    db,
    sql`with d as (select generate_series((${today} - ${DAYS - 1}::int)::timestamp, ${today}::timestamp, interval '1 day')::date as day)
      select to_char(d.day, 'YYYY-MM-DD') as day,
        count(a.id) filter (where a.kind = 'sign_in')::int as "signIns",
        count(a.id) filter (where a.kind = 'sign_in_failed')::int as failed,
        count(a.id) filter (where a.kind = 'change')::int as changes,
        count(distinct a.doer_id)::int as people
      from d left join activity_log a on ${manilaDay("a.at")} = d.day
      group by d.day order by d.day`,
  );

  const [since] = await rows<{ at: string | null }>(db, sql`select min(at)::text as at from activity_log`);

  const busiest = await rows<AdminDashboard["busiest"][number]>(
    db,
    sql`select p.id::int as id, p.name, p.role, count(*)::int as changes
      from activity_log a join person p on p.id = coalesce(a.through_id, a.doer_id)
      where a.kind = 'change' and a.at >= now() - interval '7 days' and a.status < 400
      group by p.id, p.name, p.role order by count(*) desc, p.name limit 8`,
  );

  const recent = await rows<AdminDashboard["recent"][number]>(
    db,
    sql`select a.id::int as id, a.at::text as at, a.kind, a.what, d.name as who, t.name as through, a.ip
      from activity_log a left join person d on d.id = a.doer_id left join person t on t.id = a.through_id
      where a.kind <> 'change' or a.through_id is not null
      order by a.at desc, a.id desc limit 10`,
  );

  const [system] = await rows<AdminDashboard["system"]>(
    db,
    sql`select (select count(*)::int from sign_up where status = 'pending') as "signUpsWaiting",
        (select count(*)::int from slow_request where at >= now() - interval '14 days') as "slowAnswers",
        (select path from slow_request where at >= now() - interval '14 days' group by path order by sum(ms) desc limit 1) as "slowestPath"`,
  );

  return {
    people: people as AdminDashboard["people"],
    online: online as AdminDashboard["online"],
    onlineMinutes: ONLINE_MINUTES,
    roles: roleRows.map((one) => ({ role: one.role, label: ROLE_LABEL[one.role] ?? one.role, count: one.count })),
    days,
    logSince: since?.at ?? null,
    busiest: busiest.map((one) => ({ ...one, roleLabel: ROLE_LABEL[one.role as Role] ?? one.role })),
    recent,
    system: system as AdminDashboard["system"],
  };
}
