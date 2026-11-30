-- A registry hospital joined to our own customer (Aryan, 30 Nov 2026, PLACES-PLAN.md phase 3: the
-- Department of Health's registry is the base; our own hospitals are joined to it one by one, by a
-- person, never by their names). One open join per registry hospital and per customer; a join taken
-- off or moved ends its row (ended_at, ended_by), nothing is deleted.

create table hospital_join (
  id bigint generated always as identity primary key,
  registry_code text not null check (registry_code ~ '^[0-9]+$'),
  customer_id bigint not null references customer (id),
  by_person bigint not null references person (id),
  at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id)
);
--> statement-breakpoint
create unique index hospital_join_open_code on hospital_join (registry_code) where ended_at is null;
--> statement-breakpoint
create unique index hospital_join_open_customer on hospital_join (customer_id) where ended_at is null;
