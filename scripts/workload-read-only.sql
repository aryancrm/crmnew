-- Workload numbers, READ ONLY (5 Dec 2026): how much each role does, over the last 90 days.
-- It only reads (every statement is a SELECT inside a read-only transaction) and prints totals
-- and averages per role and per step: no names, no amounts per person, nothing changed.
--
-- Run it on a company's database, for example:
--   psql "<that database's address>" -f scripts/workload-read-only.sql
-- and send the output back. Nothing here writes; the transaction is read-only, so even a
-- mistake can't change data.

begin transaction read only;

-- 1. Orders a day, by channel (who places them: MedReps and the Online desk).
select coalesce(c.code, '(none)') as channel,
       count(*) as orders_90d,
       round(count(*) / 90.0, 1) as per_day
from sales_order o left join channel c on c.id = o.channel_id
where o.created_at > now() - interval '90 days' and o.status <> 'draft'
group by 1 order by 2 desc;

-- 2. Each desk on the order line: how many orders it handled, and the hours an order waited
--    there (median and the slowest 10%). Management approves, Finance checks, Dispatch packs
--    and ships.
select 'Management: submitted to approved' as step,
       count(*) as orders,
       round(percentile_cont(0.5) within group (order by extract(epoch from approved_at - submitted_at) / 3600)::numeric, 1) as median_hours,
       round(percentile_cont(0.9) within group (order by extract(epoch from approved_at - submitted_at) / 3600)::numeric, 1) as slowest_10pct_hours
from sales_order where approved_at is not null and submitted_at is not null and approved_at > now() - interval '90 days'
union all
select 'Finance: approved to checked', count(*),
       round(percentile_cont(0.5) within group (order by extract(epoch from finance_checked_at - approved_at) / 3600)::numeric, 1),
       round(percentile_cont(0.9) within group (order by extract(epoch from finance_checked_at - approved_at) / 3600)::numeric, 1)
from sales_order where finance_checked_at is not null and approved_at is not null and finance_checked_at > now() - interval '90 days'
union all
select 'Dispatch: checked to packed', count(*),
       round(percentile_cont(0.5) within group (order by extract(epoch from packed_at - finance_checked_at) / 3600)::numeric, 1),
       round(percentile_cont(0.9) within group (order by extract(epoch from packed_at - finance_checked_at) / 3600)::numeric, 1)
from sales_order where packed_at is not null and finance_checked_at is not null and packed_at > now() - interval '90 days'
union all
select 'Dispatch: packed to shipped', count(*),
       round(percentile_cont(0.5) within group (order by extract(epoch from shipped_at - packed_at) / 3600)::numeric, 1),
       round(percentile_cont(0.9) within group (order by extract(epoch from shipped_at - packed_at) / 3600)::numeric, 1)
from sales_order where shipped_at is not null and packed_at is not null and shipped_at > now() - interval '90 days';

-- 3. Orders sent back, and on hold now (rework for sellers and Management).
select count(*) filter (where sent_back_count > 0) as sent_back_at_least_once_90d,
       count(*) filter (where status = 'on_hold') as on_hold_now,
       count(*) filter (where status = 'pending_approval') as waiting_approval_now
from sales_order where created_at > now() - interval '90 days';

-- 4. Field visits done: per field person per working day (MedReps, leads, heads).
select p.role,
       count(distinct v.person_id) as people,
       count(*) as visits_90d,
       round(count(*)::numeric / nullif(count(distinct (v.person_id, v.day)), 0), 1) as visits_per_person_day
from visit v join person p on p.id = v.person_id
where v.day > current_date - 90 and v.status = 'done'
group by 1 order by 3 desc;

-- 5. Field expenses to approve (leads and heads), and how long they waited.
select count(*) as expenses_90d,
       count(*) filter (where status = 'pending') as waiting_now,
       round(percentile_cont(0.5) within group (order by extract(epoch from decided_at - made_at) / 3600)::numeric, 1) as median_hours_to_decide
from field_expense where made_at > now() - interval '90 days';

-- 6. Leave and forms (overtime, official business, work from home): asked, and the hours to a
--    decision, by who decided (the boss's role, HR's).
select 'leave' as what, coalesce(d.role, '(not decided)') as decided_by_role, count(*) as asked_90d,
       round(percentile_cont(0.5) within group (order by extract(epoch from l.decided_at - l.made_at) / 3600)::numeric, 1) as median_hours
from person_leave l left join person d on d.id = l.decided_by
where l.made_at > now() - interval '90 days' group by 2
union all
select 'form', coalesce(d.role, '(not decided)'), count(*),
       round(percentile_cont(0.5) within group (order by extract(epoch from f.decided_at - f.made_at) / 3600)::numeric, 1)
from hr_form f left join person d on d.id = f.decided_by
where f.made_at > now() - interval '90 days' group by 2
order by 1, 3 desc;

-- 7. Purchases (Inventory) a month.
select to_char(date_trunc('month', created_at), 'YYYY-MM') as month, count(*) as purchases,
       count(*) filter (where received_at is not null) as received
from purchase where created_at > now() - interval '90 days' group by 1 order by 1;

-- 8. The Online desk: leads a day and by source.
select source, count(*) as leads_90d, round(count(*) / 90.0, 1) as per_day,
       count(*) filter (where order_id is not null) as became_orders
from lead where created_at > now() - interval '90 days' group by 1 order by 2 desc;

-- 9. Headcount per role (active people with a login).
select role, count(*) as people from person where active group by 1 order by 2 desc;

rollback;
