-- Who holds each place (Aryan, 30 Nov 2026: the map is the base; places are given by a person, never
-- guessed; "CEO only" gives places to the businesses). PLACES-PLAN.md section 9, phase 2.
--
-- place_grant: a place (a region, a province or Metro Manila district, a city or municipality, by its
--   PSA PSGC code) given to a business (org_unit kind 'business'), by the CEO. The narrowest wins: a
--   province given to another business inside a region given to one is that other business's.
-- place_seat: a business's place split to one of its seats (a territory) by the business's head.
-- Nothing is deleted: a place taken back or moved ends its row (ended_at, ended_by); one open row per
-- place at a time.

create table place_grant (
  id bigint generated always as identity primary key,
  place_code text not null check (place_code ~ '^[0-9]{10}$'),
  unit_id bigint not null references org_unit (id),
  by_person bigint not null references person (id),
  at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id)
);
--> statement-breakpoint
create unique index place_grant_open on place_grant (place_code) where ended_at is null;
--> statement-breakpoint
create table place_seat (
  id bigint generated always as identity primary key,
  place_code text not null check (place_code ~ '^[0-9]{10}$'),
  seat_id bigint not null references seat (id),
  by_person bigint not null references person (id),
  at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id)
);
--> statement-breakpoint
create unique index place_seat_open on place_seat (place_code) where ended_at is null;
