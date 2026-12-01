-- The HQ is the base (Aryan, 30 Nov 2026): a doctor belongs to the HQ he sits in, and every order
-- through him (his clinic buying, or a patient he sent) counts for the person who holds that HQ's
-- seat, whichever MedRep takes it. A doctor who sits in two HQs counts, order by order, for the HQ
-- he sat in for that order. The Online desk keeps its own sales (Aryan's answer, 30 Nov).
--
-- 1. customer_hq: a doctor's other HQs, beside his own (customer.area_id). Nothing is deleted: one
--    taken off is marked inactive.
-- 2. sales_order.doctor_area_id: the HQ the doctor sat in for this order (one of his), when he has
--    more than one; else his own.
-- 3. order_seat(): the doctor's HQ seat first; then the rules as before. Orders already placed keep
--    their seat (nothing with history is moved).

create table customer_hq (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer (id),
  area_id bigint not null references area (id),
  by_person bigint not null references person (id),
  at timestamptz not null default now(),
  active boolean not null default true,
  unique (customer_id, area_id)
);
--> statement-breakpoint
create index customer_hq_customer on customer_hq (customer_id) where active;
--> statement-breakpoint
alter table sales_order add column doctor_area_id bigint references area (id);
--> statement-breakpoint
create or replace function order_seat() returns trigger language plpgsql as $$
declare
  today date := (now() at time zone 'Asia/Manila')::date;
  v_doctor bigint;
  v_area bigint;
begin
  -- The doctor's HQ: an order through a doctor counts for the seat of the HQ he sat in, whoever
  -- takes it; never the Online desk's own sales.
  if new.seat_id is null and not exists (select 1 from person p where p.id = new.medrep_id and p.role = 'online') then
    v_doctor := coalesce(new.doctor_id, (select c.id from customer c where c.id = new.customer_id and c.kind = 'doctor'));
    if v_doctor is not null then
      v_area := coalesce(new.doctor_area_id, (select c.area_id from customer c where c.id = v_doctor));
      if v_area is not null then
        select s.id into new.seat_id from seat s where s.area_id = v_area and s.active order by s.id limit 1;
      end if;
    end if;
  end if;
  -- The seller covers the seat of the customer's area: the sale is that seat's, the team's.
  if new.seat_id is null then
    select s.id into new.seat_id
      from customer c join seat s on s.area_id = c.area_id and s.active
        join seat_holder h on h.seat_id = s.id and h.kind = 'acting' and h.person_id = new.medrep_id
      where c.id = new.customer_id and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)
      limit 1;
    if new.seat_id is not null then
      new.covered := true;
      select s.boss_id into new.cover_lead_id from seat s where s.id = new.seat_id;
    end if;
  end if;
  if new.seat_id is null then
    select h.seat_id into new.seat_id
      from seat_holder h join seat s on s.id = h.seat_id
      where h.person_id = new.medrep_id and h.kind = 'holder' and s.active and s.area_id is not null
        and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)
      order by h.starts_on, h.id limit 1;
  end if;
  if new.seat_id is null then
    select s.id into new.seat_id from customer c join seat s on s.area_id = c.area_id and s.active
      where c.id = new.customer_id limit 1;
  end if;
  if new.seat_id is null then
    select h.seat_id into new.seat_id
      from seat_holder h join seat s on s.id = h.seat_id
      where h.person_id = new.medrep_id and h.kind = 'holder' and s.active
        and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)
      order by h.starts_on, h.id limit 1;
  end if;
  -- The login the seller used that day: their own seat's (a lead seat first), else their email.
  if new.sold_as is null then
    select coalesce(
        (select s.login from seat_holder h join seat s on s.id = h.seat_id
          where h.person_id = new.medrep_id and h.kind = 'holder' and s.login is not null
            and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)
          order by s.lead desc, h.starts_on, h.id limit 1),
        (select p.email from person p where p.id = new.medrep_id))
      into new.sold_as;
  end if;
  return new;
end $$;
