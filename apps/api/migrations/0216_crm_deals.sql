-- The CRM's deals (PLAN 49, step 5, from ovio's deals, deal stages and deal targets): a big sale
-- (a hospital's listing, a distributor's first stock) followed through its stages to won or lost,
-- with its amount and the day it is expected. The stages are the company's own (the Admin renames
-- them); won and lost close a deal. Each seller has a target a month. Nothing is deleted: a deal
-- is lost, never removed. Money in whole centavos.
create table deal_stage (
  id bigint generated always as identity primary key,
  name text not null,
  position integer not null,
  -- How likely a deal at this stage is to be won, in %: the pipeline's weighted amount.
  chance integer not null default 50 check (chance between 0 and 100),
  active boolean not null default true
);
--> statement-breakpoint
insert into deal_stage (name, position, chance) values
  ('New', 1, 10), ('Talking', 2, 25), ('Proposal sent', 3, 50), ('Agreeing terms', 4, 75);
--> statement-breakpoint
create table deal (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer (id),
  owner_id bigint not null references person (id),
  title text not null,
  amount bigint not null default 0 check (amount >= 0),
  expected_on date,
  stage_id bigint not null references deal_stage (id),
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  lost_reason text,
  -- The order that won it, when there is one.
  order_id bigint references sales_order (id),
  note text,
  created_by bigint not null references person (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
--> statement-breakpoint
create index deal_owner on deal (owner_id, status, expected_on);
--> statement-breakpoint
create index deal_customer on deal (customer_id);
--> statement-breakpoint
create index deal_open_stage on deal (stage_id) where status = 'open';
--> statement-breakpoint
create table deal_target (
  person_id bigint not null references person (id),
  -- The month's first day.
  month date not null,
  amount bigint not null check (amount >= 0),
  set_by bigint not null references person (id),
  set_at timestamptz not null default now(),
  primary key (person_id, month)
);
