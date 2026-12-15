// The data checked against itself (Aryan: "andar kuch bigad toh nahi gaya"): every order's total
// is its lines, every bill is its order less what came back, every payment and refund adds up on
// its bill, the shelf is the sum of its moves and never below zero, every order has a MedRep and
// a channel, the reporting line has no loops, delivered goods were picked, returns credit what
// came back, points balances are their entries. Each check says what is wrong, by name.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import type { DataCheck, DataChecks, Me } from "../types";

const SHOWN = 20;

type Check = { key: string; label: string; query: SQL };

const CHECKS: Check[] = [
  {
    key: "order_total",
    label: "Every order's total is its lines plus its delivery fee",
    query: sql`select o.code || ': total ' || o.total || ', lines ' || coalesce(s.lines, 0) + o.delivery_fee as problem
      from sales_order o left join (select order_id, sum(amount) as lines from order_item group by order_id) s on s.order_id = o.id
      where o.total <> coalesce(s.lines, 0) + o.delivery_fee`,
  },
  {
    key: "invoice_total",
    label: "Every bill is its order, less what came back",
    query: sql`select i.code || ' (' || o.code || '): bill ' || i.total || ' + returned ' || i.credited || ' <> order ' || o.total as problem
      from invoice i join sales_order o on o.id = i.order_id
      where i.status <> 'cancelled' and i.total + i.credited <> o.total`,
  },
  {
    key: "invoice_paid",
    label: "What a bill says was paid is its payments",
    query: sql`select i.code || ': paid ' || i.paid || ', payments ' || coalesce(p.sum, 0) as problem
      from invoice i left join (select invoice_id, sum(amount) as sum from payment where active group by invoice_id) p on p.invoice_id = i.id
      where i.paid <> coalesce(p.sum, 0)`,
  },
  {
    key: "invoice_refunded",
    label: "What a bill says was given back is its refunds",
    query: sql`select i.code || ': refunded ' || i.refunded || ', refunds ' || coalesce(r.sum, 0) as problem
      from invoice i left join (select invoice_id, sum(amount) as sum from refund group by invoice_id) r on r.invoice_id = i.id
      where i.refunded <> coalesce(r.sum, 0)`,
  },
  {
    key: "invoice_status",
    label: "A bill is paid exactly when its money is in",
    query: sql`select i.code || ': ' || i.status || ' with ' || i.paid || ' of ' || i.total as problem
      from invoice i
      where i.status <> 'cancelled' and i.total > 0
        and ((i.status = 'paid') <> (i.paid >= i.total))`,
  },
  {
    key: "overpaid",
    label: "No bill was paid beyond what it was made for",
    query: sql`select i.code || ': paid ' || (i.paid - i.refunded) || ' on a bill of ' || (i.total + i.credited) as problem
      from invoice i where i.status <> 'cancelled' and i.paid - i.refunded > i.total + i.credited`,
  },
  {
    key: "stock_negative",
    label: "No shelf is below zero",
    query: sql`select m.name || ' batch ' || b.batch_no || ' in ' || w.name || ': ' || s.qty as problem
      from stock s join batch b on b.id = s.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = s.warehouse_id
      where s.qty < 0`,
  },
  {
    key: "stock_moves",
    label: "Every shelf is the sum of its moves",
    query: sql`select m.name || ' batch ' || b.batch_no || ' in ' || w.name || ': shelf ' || coalesce(s.qty, 0) || ', moves ' || coalesce(mv.sum, 0) as problem
      from (select batch_id, warehouse_id from stock union select batch_id, warehouse_id from stock_move) k
      left join stock s on s.batch_id = k.batch_id and s.warehouse_id = k.warehouse_id
      left join (select batch_id, warehouse_id, sum(qty) as sum from stock_move group by 1, 2) mv on mv.batch_id = k.batch_id and mv.warehouse_id = k.warehouse_id
      join batch b on b.id = k.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = k.warehouse_id
      where coalesce(s.qty, 0) <> coalesce(mv.sum, 0)`,
  },
  {
    key: "order_people",
    label: "Every placed order has its MedRep and channel",
    query: sql`select o.code || ': ' || case when o.medrep_id is null then 'no MedRep' else 'no channel' end as problem
      from sales_order o where o.status <> 'draft' and (o.medrep_id is null or o.channel_id is null)`,
  },
  {
    key: "delivered_billed",
    label: "Every delivered order has its bill",
    query: sql`select o.code || ': delivered, no bill' as problem
      from sales_order o where o.status = 'completed'
        and not exists (select 1 from invoice i where i.order_id = o.id and i.status <> 'cancelled')`,
  },
  {
    key: "picked",
    label: "What went out was picked from a batch",
    query: sql`select o.code || ' ' || m.name || ': ' || i.qty || ' ordered, ' || coalesce(p.sum, 0) || ' picked' as problem
      from order_item i join sales_order o on o.id = i.order_id join medicine m on m.id = i.medicine_id
      left join (select order_item_id, sum(qty) as sum from order_pick where active group by 1) p on p.order_item_id = i.id
      where o.status in ('packing', 'shipped') and coalesce(p.sum, 0) <> i.qty`,
  },
  {
    key: "returns_credit",
    label: "Every return credited exactly what came back",
    query: sql`select r.code || ': credited ' || r.credit || ', came back ' || coalesce(l.sum, 0) as problem
      from sales_return r left join (select return_id, sum(amount) as sum from sales_return_line where outcome <> 'missing' group by 1) l on l.return_id = r.id
      where r.status = 'received' and r.credit <> coalesce(l.sum, 0)`,
  },
  {
    key: "returns_qty",
    label: "Nothing came back beyond what was delivered",
    query: sql`select o.code || ' ' || m.name || ': ' || i.qty || ' delivered, ' || l.sum || ' back' as problem
      from order_item i join sales_order o on o.id = i.order_id join medicine m on m.id = i.medicine_id
      join (select l.order_item_id, sum(l.qty) as sum from sales_return_line l join sales_return r on r.id = l.return_id
        where r.status in ('requested', 'approved', 'checked', 'received') and coalesce(l.outcome, '') <> 'missing' group by 1) l on l.order_item_id = i.id
      where l.sum > i.qty`,
  },
  {
    key: "points",
    label: "Every points balance is its entries",
    query: sql`select a.name || ': balance ' || a.balance || ', entries ' || coalesce(e.sum, 0) as problem
      from points_account a left join (select account_id, sum(points) as sum from points_entry group by 1) e on e.account_id = a.id
      where a.balance <> coalesce(e.sum, 0)`,
  },
  {
    key: "reporting_loop",
    label: "No one reports to themself, up the line",
    query: sql`with recursive up (start, id, depth) as (
        select id, reports_to, 1 from person where active and reports_to is not null
        union all
        select up.start, p.reports_to, up.depth + 1 from up join person p on p.id = up.id where p.reports_to is not null and up.depth < 30
      )
      select distinct p.name || ' is in a reporting loop' as problem from up join person p on p.id = up.start where up.id = up.start`,
  },
  {
    key: "medrep_lead",
    label: "Every MedRep has someone they report to",
    query: sql`select p.name || ' (MedRep) reports to no one' as problem
      from person p where p.active and p.role = 'medrep' and p.reports_to is null`,
  },
  {
    // The chart decides who each person reports to, and every lead's and head's screens read that
    // (Aryan, 19 Nov: "is everyone's data going up to the right lead and head?"). Someone in one
    // seat whose boss isn't the one the chart gives them would be missed by their own lead.
    key: "chart_boss",
    label: "Everyone reports to the lead the chart gives them",
    query: sql`with one_seat as (
        select h.person_id, min(h.seat_id) as seat_id from seat_holder h join seat s on s.id = h.seat_id
        where h.kind = 'holder' and s.active and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        group by h.person_id having count(*) = 1
      )
      select p.name || ' reports to ' || coalesce(b.name, 'no one') || '; the chart says ' || coalesce(sb.name, 'no one') as problem
      from one_seat o join seat s on s.id = o.seat_id join person p on p.id = o.person_id
      left join person b on b.id = p.reports_to left join person sb on sb.id = s.boss_id
      where p.active and coalesce(p.reports_to, 0) <> coalesce(s.boss_id, 0) and coalesce(s.boss_id, 0) <> p.id`,
  },
  {
    key: "inactive_boss",
    label: "No one reports to someone who has left",
    query: sql`select p.name || ' reports to ' || b.name || ', who has left' as problem
      from person p join person b on b.id = p.reports_to where p.active and not b.active`,
  },
  // A person's work and area are kept on their own record as well as on their seat
  // (projectOrg copies the seat's over; HR's joiners write it too). The seat is the master: these
  // say when the two disagree, so a clash shows here before anyone sees the wrong screens
  // (Aryan, 2 Dec, after Jade's 6 hours on the accounts). The deciding seat is the one projectOrg
  // picks: a lead seat over one that leads nothing, else the first given.
  {
    key: "seat_work",
    label: "Everyone's screens are their seat's work and area",
    query: sql`with deciding as (
        select distinct on (h.person_id) h.person_id, s.module, s.area_id, s.title
        from seat_holder h join seat s on s.id = h.seat_id
        where h.kind = 'holder' and s.active and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by h.person_id, s.lead desc, h.starts_on, h.id
      )
      select p.name || ' has the screens of ' || p.role || case when p.area_id is distinct from d.area_id then ' and another area' else '' end
        || '; their seat "' || d.title || '" is ' || d.module as problem
      from deciding d join person p on p.id = d.person_id
      where p.active and (
        (p.role <> d.module and p.role not in ('ceo', 'admin') and d.module not in ('ceo', 'admin'))
        or p.area_id is distinct from d.area_id)`,
  },
  {
    key: "login_seat",
    label: "Everyone who can sign in sits in a seat",
    // An account the Admin made and HR hasn't given yet has no seat and no HR record: not a problem.
    query: sql`select p.name || ' (' || p.role || ') can sign in but sits in no seat' as problem
      from person p
      where p.active and p.role not in ('ceo', 'admin')
        and exists (select 1 from employee e where e.person_id = p.id)
        and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id
          where h.person_id = p.id and h.kind = 'holder' and s.active
            and h.starts_on <= (now() at time zone 'Asia/Manila')::date
            and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))`,
  },
  {
    key: "hr_left_login",
    label: "No one HR marked as left can still sign in or sit in a seat",
    query: sql`select p.name || ' left on ' || to_char(e.left_on, 'YYYY-MM-DD') || ' in HR, but '
        || case when p.active then 'can still sign in' else 'still sits in a seat' end as problem
      from employee e join person p on p.id = e.person_id
      where e.status = 'left' and (p.active or exists (select 1 from seat_holder h
        where h.person_id = p.id and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)))`,
  },
  {
    key: "two_desks",
    label: "No one sits in two seats of different desks (they'd see only one desk's screens)",
    // A lead who also keeps a MedRep's seat is fine: a lead's screens hold a MedRep's work.
    query: sql`select p.name || ' sits in ' || string_agg('"' || s.title || '" (' || s.module || ')', ' and ' order by s.lead desc, h.starts_on)
        || ' but has only the ' || p.role || ' screens' as problem
      from seat_holder h join seat s on s.id = h.seat_id join person p on p.id = h.person_id
      where p.active and h.kind = 'holder' and s.active and s.module <> 'medrep'
        and h.starts_on <= (now() at time zone 'Asia/Manila')::date
        and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
      group by p.id, p.name, p.role having count(distinct s.module) > 1`,
  },
  {
    key: "timekeeping_days",
    label: "Every timekeeping import's day count is the days it kept",
    query: sql`select 'Import ' || i.id || ' (' || to_char(i.from_day, 'YYYY-MM-DD') || ' to ' || to_char(i.to_day, 'YYYY-MM-DD')
        || '): says ' || i.days || ' days, kept ' || coalesce(b.days, 0) as problem
      from timekeeping_import i left join (select import_id, count(*)::int as days from biometric_day group by import_id) b
        on b.import_id = i.id
      where i.days <> coalesce(b.days, 0)`,
  },
  // A leave's exact days (14 Dec 2026): every leave has its days, its first and last among them.
  {
    key: "leave_days",
    label: "Every leave has its days, from its first day to its last",
    query: sql`select 'Leave ' || l.id || ' of ' || p.name || ' (' || to_char(l.from_day, 'YYYY-MM-DD') || ' to '
        || to_char(l.to_day, 'YYYY-MM-DD') || '): ' || case when d.first is null then 'no days kept'
          else 'days kept ' || to_char(d.first, 'YYYY-MM-DD') || ' to ' || to_char(d.last, 'YYYY-MM-DD') end as problem
      from person_leave l join person p on p.id = l.person_id
        left join (select leave_id, min(day) as first, max(day) as last from person_leave_day group by leave_id) d
          on d.leave_id = l.id
      where d.first is null or d.first <> l.from_day or d.last <> l.to_day`,
  },
  // Quotations (docs/PLAN.md 38).
  {
    key: "quotation_versions",
    label: "Every quotation has its versions, 1 to its newest, and each version's total is its lines",
    query: sql`select q.code || ': newest is ' || q.version || ', kept ' || coalesce(k.n, 0) || ' (highest ' || coalesce(k.top, 0) || ')' as problem
        from quotation q left join (select quotation_id, count(*)::int as n, max(n)::int as top from quotation_version group by quotation_id) k
          on k.quotation_id = q.id
        where coalesce(k.n, 0) <> q.version or coalesce(k.top, 0) <> q.version
      union all
      select q.code || ' version ' || v.n || ': total ' || v.total || ', lines ' || s.lines as problem
        from quotation_version v join quotation q on q.id = v.quotation_id
          cross join lateral (select coalesce(sum((l->>'qty')::bigint * (l->>'unitPrice')::bigint), 0) as lines from jsonb_array_elements(v.lines) l) s
        where v.total <> s.lines`,
  },
  {
    key: "quotation_answers",
    label: "A quotation says what its customer answered: sent before any answer, accepted before any order",
    query: sql`select q.code || ': ' || q.status || ', but version ' || v.n || ' is '
          || case when v.sent_at is null then 'not sent' else 'answered ' || coalesce(v.answer, 'nothing') end as problem
        from quotation q join quotation_version v on v.quotation_id = q.id and v.n = q.version
        where (q.status = 'draft' and v.sent_at is not null)
          or (q.status in ('sent', 'revise', 'accepted', 'ordered', 'refused') and v.sent_at is null)
          or (q.status = 'sent' and v.answer is not null)
          or (q.status = 'revise' and v.answer is distinct from 'asked')
          or (q.status in ('accepted', 'ordered') and v.answer is distinct from 'accepted')
          or (q.status = 'refused' and v.answer is distinct from 'refused')`,
  },
  {
    key: "quotation_order",
    label: "A quotation that became a sales order names it, and the order is the same customer's",
    // One whose order was cancelled may have moved on (a new version, cancelled itself): it still
    // names that cancelled order, for the order's own page.
    query: sql`select q.code || ': ' || case when q.status = 'ordered' and q.order_id is null then 'ordered, with no sales order'
          when q.status <> 'ordered' then q.status || ', yet tied to ' || o.code || ', which is not cancelled'
          else 'for another customer than its order ' || o.code end as problem
        from quotation q left join sales_order o on o.id = q.order_id
        where (q.status = 'ordered' and q.order_id is null) or (q.status <> 'ordered' and o.id is not null and o.status <> 'cancelled')
          or (o.id is not null and o.customer_id <> q.customer_id)`,
  },
];

/** Runs every check; each says how many things are wrong and names the first few. */
export async function dataChecks(db: Database, me: Me): Promise<DataChecks> {
  allow(me, ["admin", "ceo"], "check the data");
  return runChecks(db);
}

export async function runChecks(db: Database): Promise<DataChecks> {
  const results: DataCheck[] = [];
  for (const check of CHECKS) {
    const found = await rows<{ problem: string }>(db, check.query);
    results.push({
      key: check.key,
      label: check.label,
      ok: found.length === 0,
      count: found.length,
      problems: found.slice(0, SHOWN).map((row) => row.problem),
    });
  }
  return { at: new Date().toISOString(), checks: results, ok: results.every((one) => one.ok) };
}
