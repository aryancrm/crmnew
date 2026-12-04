-- The other names of a designated hospital (the bidding team, 3 Dec 2026, its Assigned Persons list:
-- "Jose B. Lingad Memorial General Hospital, also: Jose B. Lingad Memorial Regional Hospital"). The
-- portals write a hospital in more than one way; the tender finder knows the hospital by any of them.
-- key is the name in capitals without punctuation (tenders/finder.ts agencyKey). Nothing is deleted:
-- a name taken off is ended.
create table bid_hospital_name (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer (id),
  name text not null,
  key text not null,
  added_by bigint references person (id),
  added_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id)
);
--> statement-breakpoint
create unique index bid_hospital_name_now on bid_hospital_name (key) where ended_at is null;
--> statement-breakpoint
create index bid_hospital_name_customer on bid_hospital_name (customer_id) where ended_at is null;
