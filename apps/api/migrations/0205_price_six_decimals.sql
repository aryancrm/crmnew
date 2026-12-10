-- An order line's price keeps up to 6 decimals of a peso (8 Dec 2026, the user: "keep that", as the old
-- Getmeds hub since 4 Dec: 240 × ₱158.33333 = ₱38,000.00). The price stays in centavos, now with up to
-- 4 decimals (numeric 20,4); each line gets its amount in whole centavos, rounded once
-- (`amount`, kept by the database), and every total and report adds those. Whole-centavo prices
-- (all of them so far) give the same amounts as before.
--
-- The views reading these tables (sale_invoice, crm_entry, book_entry…) are kept as they are: their
-- text is read, they are dropped, the columns change, and they are made again from the same text,
-- each once the views it reads exist again.

create temporary table price_views (oid oid, name text, def text, made boolean default false);
--> statement-breakpoint
insert into price_views (oid, name, def)
  with recursive dep(oid) as (
    select distinct r.ev_class from pg_depend d join pg_rewrite r on r.oid = d.objid
      where d.refobjid in ('order_item'::regclass, 'sales_return_line'::regclass) and d.classid = 'pg_rewrite'::regclass
    union
    select distinct r.ev_class from pg_depend d join pg_rewrite r on r.oid = d.objid join dep on d.refobjid = dep.oid
      where d.classid = 'pg_rewrite'::regclass and r.ev_class <> dep.oid
  )
  select c.oid, format('%I.%I', n.nspname, c.relname), pg_get_viewdef(c.oid, true)
  from dep join pg_class c on c.oid = dep.oid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'v';
--> statement-breakpoint
do $$
declare v record;
begin
  for v in select name from price_views loop
    execute format('drop view if exists %s cascade', v.name);
  end loop;
end $$;
--> statement-breakpoint
alter table order_item alter column unit_price type numeric(20, 4);
--> statement-breakpoint
alter table order_item add column amount bigint generated always as (round(qty * unit_price)::bigint) stored;
--> statement-breakpoint
alter table sales_return_line alter column unit_price type numeric(20, 4);
--> statement-breakpoint
alter table sales_return_line add column amount bigint generated always as (round(qty * unit_price)::bigint) stored;
--> statement-breakpoint
do $$
declare v record; left_over int; before int;
begin
  loop
    select count(*) into before from price_views where not made;
    exit when before = 0;
    for v in select * from price_views where not made order by oid loop
      begin
        execute format('create view %s as %s', v.name, v.def);
        update price_views set made = true where oid = v.oid;
      exception when undefined_table then null; -- reads a view not made again yet
      end;
    end loop;
    select count(*) into left_over from price_views where not made;
    if left_over = before then
      raise exception 'Could not make these views again: %', (select string_agg(name, ', ') from price_views where not made);
    end if;
  end loop;
end $$;
--> statement-breakpoint
drop table price_views;
