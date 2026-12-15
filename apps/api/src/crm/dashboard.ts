// The CRM's dashboard (14 Dec, the developer: "can't we have a dashboard?"; from ovio's seller home):
// the seller's (a lead's: their team's) last twelve months of orders, quotations, and the follow-ups
// due now and coming up. The deals and the customers who stopped ordering come from their own pages'
// addresses (deals.ts, customers/reorders.ts). Each part reads through its index, capped: twelve
// month sums, a few rows each.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { team } from "../customers/service";
import type { CrmDashboard, Me } from "../types";
import { DEAL_ROLES, owners } from "./deals";

const SHOWN = 6;

export async function crmDashboard(db: Database, me: Me): Promise<CrmDashboard> {
  allow(me, DEAL_ROLES, "open the CRM's dashboard");
  const today = todayManila();
  const thisMonth = `${today.slice(0, 7)}-01`;
  const from = (() => {
    const [y, m] = thisMonth.split("-").map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 - 11, 1));
    return d.toISOString().slice(0, 10);
  })();
  const ahead = addDays(today, 14);

  const [months, quotes, quoted, due, coming] = await Promise.all([
    // Orders here (by who sold them) and the old system's (by who looks after the customer).
    rows<{ month: string; amount: number; orders: number }>(
      db,
      sql`${team(me)} select to_char(m, 'YYYY-MM') as month, coalesce(sum(x.total), 0)::float8 as amount, count(x.total)::int as orders
        from generate_series(${from}::date, ${thisMonth}::date, interval '1 month') m
        left join (
          select date_trunc('month', (coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila'))::date as mo, o.total::bigint as total
            from sales_order o where o.status not in ('draft', 'cancelled') and ${owners(me, sql`o.medrep_id`)}
              and coalesce(o.submitted_at, o.created_at) >= ${from}::date
          union all
          select date_trunc('month', p.ordered_on)::date, p.total from past_order p join customer c on c.id = p.customer_id
            where p.status <> 'void' and p.ordered_on >= ${from}::date and ${owners(me, sql`c.added_by`)}
        ) x on x.mo = m::date
        group by m order by m`,
    ),
    rows<CrmDashboard["quotes"][number]>(
      db,
      sql`${team(me)} select q.id::int as id, q.code, q.status, c.name as customer,
          coalesce((select v.total from quotation_version v where v.quotation_id = q.id order by v.n desc limit 1), 0)::float8 as total,
          to_char((q.updated_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as "updatedOn"
        from quotation q join customer c on c.id = q.customer_id
        where ${owners(me, sql`q.seller_id`)} and q.status <> 'cancelled'
        order by q.updated_at desc, q.id desc limit ${SHOWN}`,
    ),
    rows<{ month: string; amount: number; count: number }>(
      db,
      sql`${team(me)} select to_char(date_trunc('month', q.created_at at time zone 'Asia/Manila'), 'YYYY-MM') as month,
          coalesce(sum((select v.total from quotation_version v where v.quotation_id = q.id order by v.n desc limit 1)), 0)::float8 as amount,
          count(*)::int as count
        from quotation q where ${owners(me, sql`q.seller_id`)} and q.status not in ('draft', 'cancelled')
          and q.created_at >= (${thisMonth}::date - interval '1 month')
        group by 1`,
    ),
    rows<CrmDashboard["due"]["rows"][number] & { total: number }>(
      db,
      sql`${team(me)} select f.id::int as id, to_char(f.due_on, 'YYYY-MM-DD') as "dueOn", f.kind, f.what,
          c.id::int as "customerId", c.name as customer, count(*) over ()::int as total
        from field_follow_up f join customer c on c.id = f.customer_id and c.active
        where f.status = 'open' and f.due_on <= ${today}::date and ${owners(me, sql`f.person_id`)}
        order by f.due_on, f.id limit ${SHOWN}`,
    ),
    rows<CrmDashboard["coming"]["rows"][number] & { total: number }>(
      db,
      sql`${team(me)} select f.id::int as id, to_char(f.due_on, 'YYYY-MM-DD') as "dueOn", f.kind, f.what,
          c.id::int as "customerId", c.name as customer, count(*) over ()::int as total
        from field_follow_up f join customer c on c.id = f.customer_id and c.active
        where f.status = 'open' and f.due_on > ${today}::date and f.due_on <= ${ahead}::date and ${owners(me, sql`f.person_id`)}
        order by f.due_on, f.id limit ${SHOWN}`,
    ),
  ]);
  const part = <T extends { total: number }>(found: T[]) => ({
    count: found[0]?.total ?? 0,
    rows: found.map(({ total: _t, ...row }) => row),
  });
  const lastMonth = months.at(-2)?.month ?? "";
  return {
    today,
    months,
    quotedThisMonth: quoted.find((one) => one.month === thisMonth.slice(0, 7)) ?? { month: thisMonth.slice(0, 7), amount: 0, count: 0 },
    quotedLastMonth: quoted.find((one) => one.month === lastMonth) ?? { month: lastMonth, amount: 0, count: 0 },
    quotes,
    due: part(due),
    coming: part(coming),
  };
}
