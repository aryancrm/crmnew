// A day left open ends by itself at midnight, Manila (Aryan, 29 Nov 2026: "a day never stopped: no
// telling anyone, it simply turns off by itself at midnight"): the server's timer closes it with no
// one pressing anything, and every page reads it as ended, before the timer too. Its own file (no
// imports from the field's pages) so the day, Team today and the timer all read the one rule.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { todayManila } from "../inventory/rules";
import { ENDED_BY_ITSELF } from "./words";

/** The words a day that ended by itself carries (its stop on the day's timeline, a desk start's
 *  end reason): what the pages say (words.ts). */
export { ENDED_BY_ITSELF };

/** When a field day (alias d) ended: its Stop working, else, for a day gone by that nobody stopped,
 *  the midnight after it. The timer writes that end within a quarter of an hour (endDaysLeftOpen);
 *  every page reads it so before that too. Raw SQL text, for `iso()`. */
export const DAY_END = `coalesce(d.ended_at, case when d.day < (now() at time zone 'Asia/Manila')::date
  then (d.day + 1)::timestamp at time zone 'Asia/Manila' end)`;
/** Whether a field day (alias d) ended by itself: marked so by the timer, or gone by and not stopped. */
export const DAY_ENDED_BY_ITSELF = sql.raw(`coalesce(d.ended_by_itself or (d.ended_at is null
  and d.day < (now() at time zone 'Asia/Manila')::date), false)`);

/**
 * Ends every day left open before today, by itself, at the midnight after it (Manila). Run when the
 * server starts and every quarter of an hour after (companies/start.ts). Nobody is told.
 *
 * - A field day nobody stopped: it ends at that midnight, marked "Ended by itself at midnight" (its
 *   stop on the day's timeline says so); its day report stays not sent, so the lead isn't asked to
 *   see one and the score's "day reports sent" stays true.
 * - A desk person's start on Management's, Finance's or Dispatch's common screen left open: it ends
 *   at that midnight, its reason "Ended by itself at midnight" (the desk already read it as over;
 *   now every page does, the CEO's list of who is at each desk too).
 *
 * HR's attendance day needs nothing: a day nobody ended already ends at the last thing they did
 * (hr/attendance.ts), which is the hours they worked; midnight would add hours nobody worked.
 * Answers how many it ended.
 */
export async function endDaysLeftOpen(db: Database): Promise<{ fieldDays: number; deskStarts: number }> {
  const today = todayManila();
  return db.transaction(async (tx) => {
    const fieldDays = await rows<{ id: number }>(
      tx,
      sql`with ended as (
          update field_day d set ended_at = (d.day + 1)::timestamp at time zone 'Asia/Manila', ended_by_itself = true
          where d.ended_at is null and d.day < ${today}::date
          returning d.id, d.ended_at)
        insert into field_day_event (day_id, kind, at, note)
          select id, 'stop', ended_at, ${ENDED_BY_ITSELF} from ended
        returning day_id::int as id`,
    );
    const deskStarts = await rows<{ id: number }>(
      tx,
      sql`update desk_shift s
        set ended_at = ((s.started_at at time zone 'Asia/Manila')::date + 1)::timestamp at time zone 'Asia/Manila',
          end_reason = ${ENDED_BY_ITSELF}
        where s.ended_at is null and (s.started_at at time zone 'Asia/Manila')::date < ${today}::date
        returning s.id::int as id`,
    );
    return { fieldDays: fieldDays.length, deskStarts: deskStarts.length };
  });
}
