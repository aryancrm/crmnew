// The order clocks in SQL, by the rules in ./late: minutes an order (alias `o`) has stood at its
// step, in working minutes for the desks (the database's work_minutes()), on the plain clock on
// the road; and the step's limit.

import { type SQL, sql } from "drizzle-orm";
import { LATE_AFTER, STUCK_WORK_MINUTES } from "./late";

/** Minutes from `since` to now at a step with this status. */
export const waitedAt = (status: SQL, since: SQL): SQL =>
  sql`(case when ${status} = 'shipped' then extract(epoch from now() - ${since}) / 60
    else work_minutes(${since}, now()) end)`;

/** Minutes an order spent at a step it has left (an order_step's pass): a desk's in working minutes
 *  (an order left overnight isn't slow), the road's on the clock. Speed's rule, and the one the
 *  team pages' "Time at each desk" counts with (Aryan, 29 Nov: "as Speed does", one rule on both). */
export const passMinutes = (status: SQL, entered: SQL, left: SQL): SQL =>
  sql`(case when ${status} = 'shipped' then extract(epoch from ${left} - ${entered}) / 60
    else work_minutes(${entered}, ${left}) end)`;

/** The limit at a step with this status (null where no desk is timed). */
export const limitAt = (status: SQL): SQL =>
  sql`(case ${status} when 'pending_approval' then ${LATE_AFTER.management}::int
    when 'finance_check' then ${LATE_AFTER.finance}::int when 'ready_for_invoice' then ${LATE_AFTER.finance}::int
    when 'ready_for_dispatch' then ${LATE_AFTER.dispatch}::int when 'packing' then ${LATE_AFTER.dispatch}::int
    when 'shipped' then ${LATE_AFTER.road}::int when 'draft' then ${LATE_AFTER.fix}::int end)`;

/** An order (alias `o`) late at the step it stands at. */
export const lateNow = (): SQL =>
  sql`(${waitedAt(sql`o.status`, sql`o.status_since`)} > ${limitAt(sql`o.status`)})`;

/** An order (alias `o`) that hasn't moved from its step for two working days. */
export const stuckNow = (): SQL =>
  sql`(work_minutes(coalesce(o.status_since, o.updated_at), now()) > ${STUCK_WORK_MINUTES}::int)`;

/** A stay at a step (alias of an order_step row) that its desk didn't end, so it isn't that desk's
 *  time: a seller withdrawing his own order while it waits for Management (decision 13), or Management
 *  taking its approval back while the order is with Finance or Dispatch. Read from the timeline's
 *  words at the moment the stay ended (orders/service.ts writes both). One rule for Speed and the team
 *  pages' "Time at each desk" (29 Nov, the last check: the Homes counted the withdrawals, and Speed put
 *  Management's take-back under Finance's people). */
export const notTheDesksStay = (st: SQL): SQL => sql`exists (select 1 from order_event w where w.order_id = ${st}.order_id
    and ((${st}.status = 'pending_approval' and w.message like 'Withdrawn by %') or w.message like 'Approval taken back by %')
    and w.at between ${st}.left_at - interval '15 seconds' and ${st}.left_at + interval '15 seconds')`;
