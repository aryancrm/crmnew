-- Promos and bundles set by Finance, each for the Divisions it is given to (12 Dec 2026, the developer:
-- "in Finance, promos and bundles assigned to each Division, like ovio"). A promo is an offer on a
-- medicine (the offer table, PLAN 18 step 2) of one kind: Buy X Take Y, a special price, a percent
-- off or an amount off each piece; a bundle is medicines sold together at one price for the set.
-- No Division listed: every Division. An ended one keeps its record.
alter table offer add column kind text not null default 'free_goods'
  check (kind in ('free_goods', 'special_price', 'percent', 'amount_off'));
--> statement-breakpoint
update offer set kind = case when take > 0 then 'free_goods' else 'special_price' end;
--> statement-breakpoint
-- Hundredths of a percent off the buyer's own price (1000 = 10%).
alter table offer add column percent_bp integer check (percent_bp between 1 and 10000);
--> statement-breakpoint
-- Centavos off each piece of the buyer's own price.
alter table offer add column amount_off integer check (amount_off > 0);
--> statement-breakpoint
alter table offer add column divisions text[] not null default '{}';
--> statement-breakpoint
-- The old rule (Take, or a price) becomes the kind's own.
alter table offer drop constraint if exists offer_check1;
--> statement-breakpoint
alter table offer add constraint offer_kind_has_value check (
  (kind = 'free_goods' and take > 0)
  or (kind = 'special_price' and price is not null)
  or (kind = 'percent' and percent_bp is not null)
  or (kind = 'amount_off' and amount_off is not null)
);
--> statement-breakpoint
create table bundle (
  id bigint generated always as identity primary key,
  name text not null,
  -- Centavos for one set.
  price integer not null check (price >= 0),
  divisions text[] not null default '{}',
  note text,
  starts_on date not null,
  -- None: it runs until someone ends it.
  ends_on date,
  created_by bigint not null references person (id),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by bigint references person (id),
  check (ends_on is null or ends_on >= starts_on)
);
--> statement-breakpoint
create table bundle_item (
  bundle_id bigint not null references bundle (id),
  medicine_id bigint not null references medicine (id),
  -- Pieces of this medicine in one set.
  qty integer not null check (qty > 0),
  primary key (bundle_id, medicine_id)
);
--> statement-breakpoint
-- A line sold as part of a bundle: its share of the set's price.
alter table order_item add column bundle_id bigint references bundle (id);
