-- Doctors and hospitals follow the map (Aryan, 30 Nov 2026: "yes, follow the map"; PLACES-PLAN.md
-- phase C). A doctor's or hospital's town lying in a territory (a place the business's head split to
-- a seat) puts it in that seat's HQ: `map_seat_id` is the seat the map gives, `area_id` follows it.
-- A doctor's orders already count for his HQ (0180); a hospital's now count for its territory's
-- seat too, whoever takes them (before: the seat of whoever took them). Patients, drugstores and
-- distributors don't move (the Online desk and B2B keep their own). Orders already placed keep their
-- seat. Every move a customer makes by the map is kept in `customer_move`.

alter table customer add column map_seat_id bigint references seat (id);
--> statement-breakpoint
create table customer_move (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer (id),
  from_area bigint references area (id),
  to_area bigint references area (id),
  -- The place whose split moved it (null: its town changed or the place was taken back).
  place_code text,
  why text not null check (why in ('map', 'town')),
  by_person bigint not null references person (id),
  at timestamptz not null default now()
);
--> statement-breakpoint
create index customer_move_customer on customer_move (customer_id, at desc);
--> statement-breakpoint
create or replace function order_seat() returns trigger language plpgsql as $$
declare
  today date := (now() at time zone 'Asia/Manila')::date;
  v_doctor bigint;
  v_area bigint;
begin
  -- The doctor's HQ: an order through a doctor counts for the seat of the HQ he sat in, whoever
  -- takes it; never the Online desk's own sales. Nobody in that seat: the lead above it.
  if new.seat_id is null and not exists (select 1 from person p where p.id = new.medrep_id and p.role = 'online') then
    v_doctor := coalesce(new.doctor_id, (select c.id from customer c where c.id = new.customer_id and c.kind = 'doctor'));
    if v_doctor is not null then
      v_area := coalesce(new.doctor_area_id, (select c.area_id from customer c where c.id = v_doctor));
      if v_area is not null then
        select s.id into new.seat_id from seat s where s.area_id = v_area and s.active order by s.id limit 1;
        if new.seat_id is not null and not exists (
          select 1 from seat_holder h where h.seat_id = new.seat_id and h.kind = 'holder'
            and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)) then
          new.covered := true;
          select s.boss_id into new.cover_lead_id from seat s where s.id = new.seat_id;
        end if;
      end if;
    end if;
  end if;
  -- The map (Aryan, 30 Nov: "follow the map"): a hospital whose town lies in a territory counts for
  -- that territory's seat, whoever takes the order; never the Online desk's own sales. Nobody in
  -- that seat: the lead above it.
  if new.seat_id is null and not exists (select 1 from person p where p.id = new.medrep_id and p.role = 'online') then
    select c.map_seat_id into new.seat_id from customer c join seat s on s.id = c.map_seat_id and s.active
      where c.id = new.customer_id and c.kind = 'hospital';
    if new.seat_id is not null and not exists (
      select 1 from seat_holder h where h.seat_id = new.seat_id and h.kind = 'holder'
        and h.starts_on <= today and (h.ends_on is null or h.ends_on >= today)) then
      new.covered := true;
      select s.boss_id into new.cover_lead_id from seat s where s.id = new.seat_id;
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
