// The CRM's Today (PLAN 49, step 3, from ovio's attention, retention and win-back): who needs this
// seller today, beside the customers who stopped ordering (the "customers to call" list,
// customers/reorders.ts, read by the page itself). Here: the follow-ups due or late, the calls they
// promised back, and the quotations sent with no answer. Each part is this seller's own rows only,
// by their indexes, a few at most (the counts say how many in all).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import type { CrmToday, Me, Role } from "../types";

/** Who works the CRM: the sellers, and the Online desk (who calls customers too). */
export const CRM_ROLES: readonly Role[] = ["medrep", "team_lead", "manager", "online"];
const SHOWN = 8;
/** A quotation sent this many days ago with no word back is waiting on a call. */
export const QUOTATION_WAIT_DAYS = 3;

export async function crmToday(db: Database, me: Me): Promise<CrmToday> {
  allow(me, CRM_ROLES, "open the CRM's Today");
  const today = todayManila();
  const quietSince = addDays(today, -QUOTATION_WAIT_DAYS);

  const [followUps, callsBack, quotations] = await Promise.all([
    rows<CrmToday["followUps"]["rows"][number] & { total: number }>(
      db,
      sql`select f.id::int as id, to_char(f.due_on, 'YYYY-MM-DD') as "dueOn", f.kind, f.what,
          c.id::int as "customerId", c.name as customer, count(*) over ()::int as total
        from field_follow_up f join customer c on c.id = f.customer_id and c.active
        where f.person_id = ${me.id} and f.status = 'open' and f.due_on <= ${today}::date
        order by f.due_on, f.id limit ${SHOWN}`,
    ),
    // A call with a day to call back, that day come, and no call to them since.
    rows<CrmToday["callsBack"]["rows"][number] & { total: number }>(
      db,
      sql`select ac.id::int as id, to_char(ac.next_on, 'YYYY-MM-DD') as "dueOn", ac.note,
          c.id::int as "customerId", c.name as customer, c.phone, count(*) over ()::int as total
        from account_call ac join customer c on c.id = ac.customer_id and c.active
        where ac.by_person = ${me.id} and ac.next_on is not null and ac.next_on <= ${today}::date
          and not exists (select 1 from account_call later where later.customer_id = ac.customer_id and later.at > ac.at)
        order by ac.next_on, ac.id limit ${SHOWN}`,
    ),
    rows<CrmToday["quotations"]["rows"][number] & { total: number }>(
      db,
      sql`select q.id::int as id, q.code, to_char((q.updated_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as "sentOn",
          c.id::int as "customerId", c.name as customer, count(*) over ()::int as total
        from quotation q join customer c on c.id = q.customer_id and c.active
        where q.seller_id = ${me.id} and q.status = 'sent' and (q.updated_at at time zone 'Asia/Manila')::date <= ${quietSince}::date
        order by q.updated_at, q.id limit ${SHOWN}`,
    ),
  ]);
  const part = <T extends { total: number }>(found: T[]) => ({
    count: found[0]?.total ?? 0,
    rows: found.map(({ total: _total, ...row }) => row),
  });
  return { today, followUps: part(followUps), callsBack: part(callsBack), quotations: part(quotations) };
}
