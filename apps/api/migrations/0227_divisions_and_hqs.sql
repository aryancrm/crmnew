-- Divisions and headquarters made by the Admin on the Company chart (docs/PLAN.md 54, Aryan, 25 Dec
-- 2026: "we pick the divisions ourselves, we pick the headquarters ourselves").
--
-- area.named: an HQ given its name by hand keeps it on every screen; the others stay named by their
-- places on the map.
alter table area add column if not exists named boolean not null default false;
--> statement-breakpoint
-- How a division's orders work (the eight of orders/divisions.ts), kept on its box, so a division can
-- be called anything and renamed: until now three of them were known by their box's name.
alter table org_unit add column if not exists division text
  check (division in ('RX Business', 'MD Telesales', 'B2B', 'BID', 'CLIDP', 'TeleSales', 'HOSP', 'MT'));
--> statement-breakpoint
update org_unit set division = case
    when name ~* '^CLIDP\M' then 'CLIDP'
    when name ~* '^MD Telesales$' then 'MD Telesales'
    else 'RX Business' end
  where division is null and name ~* '^(CLIDP\M|MD Telesales$|RX Business$|Uro & Onco Care$|Blood & Bone Care$)';
--> statement-breakpoint
create or replace function seat_division(p_seat bigint) returns text
language sql stable as $$
  with recursive up as (
    select u.id, u.parent_id, u.name, u.channel_id, u.division, 0 as depth from org_unit u
      where u.id = (select s.unit_id from seat s where s.id = p_seat)
    union all
    select p.id, p.parent_id, p.name, p.channel_id, p.division, up.depth + 1 from org_unit p join up on p.id = up.parent_id
      where up.depth < 12
  )
  select coalesce(
    (select up.division from up where up.division is not null order by up.depth limit 1),
    (select case
        when up.name ~* '^CLIDP\M' then 'CLIDP'
        when up.name ~* '^MD Telesales$' then 'MD Telesales'
        else 'RX Business' end
      from up where up.name ~* '^(CLIDP\M|MD Telesales$|RX Business$|Uro & Onco Care$|Blood & Bone Care$)'
      order by up.depth limit 1),
    (select c.division from up join channel c on c.id = up.channel_id where c.division is not null order by up.depth limit 1),
    -- A MedRep straight under the prescription side's head, in no line of it: RX Business.
    (select 'RX Business' from seat s where s.id = p_seat and not s.lead
      and (select c.code from up join channel c on c.id = up.channel_id order by up.depth limit 1) = 'RX')
  )
$$;
--> statement-breakpoint
create or replace function unit_division(p_unit bigint) returns text
language sql stable as $$
  with recursive up as (
    select u.id, u.parent_id, u.name, u.channel_id, u.division, 0 as depth from org_unit u where u.id = p_unit
    union all
    select p.id, p.parent_id, p.name, p.channel_id, p.division, up.depth + 1 from org_unit p join up on p.id = up.parent_id
      where up.depth < 12
  )
  select coalesce(
    (select up.division from up where up.division is not null order by up.depth limit 1),
    (select case
        when up.name ~* '^CLIDP\M' then 'CLIDP'
        when up.name ~* '^MD Telesales$' then 'MD Telesales'
        else 'RX Business' end
      from up where up.name ~* '^(CLIDP\M|MD Telesales$|RX Business$|Uro & Onco Care$|Blood & Bone Care$)'
      order by up.depth limit 1),
    (select c.division from up join channel c on c.id = up.channel_id where c.division is not null order by up.depth limit 1)
  )
$$;
--> statement-breakpoint
-- The business a seat's screens go by. A telesales division of its own works as the same desk does
-- inside the prescription or the hospital business: patients' refills, or hospitals and doctors.
create or replace function seat_business_channel(p_seat bigint) returns text
language sql stable as $$
  with recursive up as (
    select u.id, u.parent_id, u.kind, u.channel_id, u.division, 0 as depth from org_unit u
      where u.id = (select s.unit_id from seat s where s.id = p_seat)
    union all
    select p.id, p.parent_id, p.kind, p.channel_id, p.division, up.depth + 1 from org_unit p join up on p.id = up.parent_id
      where up.depth < 12
  )
  select case when c.code = 'TS' and up.division = 'MD Telesales' then 'RX'
      when c.code = 'TS' and up.division = 'TeleSales' then 'HOSP' else c.code end
    from up join channel c on c.id = up.channel_id where up.kind = 'business' order by up.depth limit 1
$$;
