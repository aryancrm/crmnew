// A leave's exact days (14 Dec 2026, as the HR Portal files them): any days, each whole or half,
// some without pay when the credits ran short and the person agreed (person_leave_day). The leave
// keeps its first and last day for lists; which days in between are leave is read from here.

import { type SQL, sql } from "drizzle-orm";
import type { Runner } from "../inventory/service";
import type { LeaveDay, WorkSchedule } from "../types";
import { isWorkDay } from "./work-time";

/** The names a query gives person_leave, from this fixed list only: the name goes into the SQL as
 *  text (a table's name can't be a parameter), so it is never built from a value. */
const LEAVE_ALIASES = { l: sql.raw("l"), person_leave: sql.raw("person_leave") } as const;
type LeaveAlias = keyof typeof LEAVE_ALIASES;

/** A leave's days as JSON, for a select over person_leave as `alias`. */
export const leaveDatesSql = (alias: LeaveAlias) =>
  sql`coalesce((select json_agg(json_build_object('day', to_char(ld.day, 'YYYY-MM-DD'), 'half', ld.half, 'unpaid', ld.unpaid)
      order by ld.day) from person_leave_day ld where ld.leave_id = ${LEAVE_ALIASES[alias]}.id), '[]'::json)`;

/** Whether a leave (person_leave as `alias`) takes this day (a date in SQL). */
export const leaveOnSql = (alias: LeaveAlias, day: SQL) =>
  sql`exists (select 1 from person_leave_day ld where ld.leave_id = ${LEAVE_ALIASES[alias]}.id and ld.day = ${day})`;

const addDay = (day: string) => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + 1);
  return at.toISOString().slice(0, 10);
};

/** Every day from the first to the last, as one stretch (HR's recording; a half day is one day). */
export function rangeDates(from: string, to: string, halfDay: boolean): LeaveDay[] {
  const out: LeaveDay[] = [];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return out;
  // At most a year and a bit: the callers refuse anything longer anyway.
  for (let at = from; at <= to && out.length < 400; at = addDay(at)) out.push({ day: at, half: halfDay, unpaid: false });
  return out;
}

/** The working days a leave takes, and those of them without pay: a half day is 0.5; rest days
 *  and holidays count for nothing. */
export function countDays(
  dates: readonly LeaveDay[],
  schedule: WorkSchedule,
  holidays: ReadonlySet<string>,
): { days: number; unpaid: number } {
  let days = 0;
  let unpaid = 0;
  for (const one of dates) {
    if (!isWorkDay(one.day, schedule, holidays)) continue;
    const share = one.half ? 0.5 : 1;
    days += share;
    if (one.unpaid) unpaid += share;
  }
  return { days, unpaid };
}

/** Marks the last days without pay until what is paid fits what is left (the HR Portal's way:
 *  the excess goes without pay on the same request). Days are whole or half, so what is paid may
 *  come half a day under what is left. */
export function splitUnpaid(dates: readonly LeaveDay[], left: number): LeaveDay[] {
  let paid = dates.reduce((sum, one) => sum + (one.half ? 0.5 : 1), 0);
  const out = dates.map((one) => ({ ...one, unpaid: false }));
  for (let at = out.length - 1; at >= 0 && paid > left; at -= 1) {
    const one = out[at] as LeaveDay;
    one.unpaid = true;
    paid -= one.half ? 0.5 : 1;
  }
  return out;
}

/** Writes a leave's days. */
export async function keepLeaveDays(db: Runner, leaveId: number, dates: readonly LeaveDay[]): Promise<void> {
  if (!dates.length) return;
  await db.execute(
    sql`insert into person_leave_day (leave_id, day, half, unpaid) values ${sql.join(
      dates.map((one) => sql`(${leaveId}, ${one.day}::date, ${one.half}, ${one.unpaid})`),
      sql`, `,
    )}`,
  );
}
