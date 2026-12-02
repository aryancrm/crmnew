-- The designated hospitals of Government Bidding (2 Dec 2026, the process of the bidding team): each buying
-- hospital or agency has the coordinator who handles its bids (for Angel, for Hazel…). The Sales Admin
-- who finds the tenders hands each one to that person. Jimmy and the Sales Admin set the list.
-- Nothing is deleted: a change ends the old row and starts a new one.
create table bid_hospital (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer (id),
  person_id bigint not null references person (id),
  set_by bigint references person (id),
  set_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id)
);
--> statement-breakpoint
create unique index bid_hospital_now on bid_hospital (customer_id) where ended_at is null;
--> statement-breakpoint
create index bid_hospital_person on bid_hospital (person_id) where ended_at is null;
