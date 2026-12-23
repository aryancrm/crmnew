-- Sales incentives (20 Dec 2026, Aryan: "yes, make that, but it is according to their KPIs"). The
-- incentive follows My KPIs: a seller's month of sales without VAT against their target. The CEO sets
-- the slabs ("from 80% of target: 1% of the month's sales and/or ₱2,000"), from a month on; the one
-- slab reached counts for the whole month (not added up). HR adds a finished month's incentive to
-- the next payroll, whose release the CEO approves as always. Nothing is deleted: a plan changed is
-- marked replaced, and what was paid is kept with the figures it was worked out from.
create table incentive_plan (
  id bigint generated always as identity primary key,
  -- The first month it counts for (its first day); never a month gone by.
  starts_on date not null check (extract(day from starts_on) = 1),
  made_by bigint not null references person (id),
  made_at timestamptz not null default now(),
  replaced_by bigint references person (id),
  replaced_at timestamptz
);
--> statement-breakpoint
create unique index incentive_plan_one on incentive_plan (starts_on) where replaced_at is null;
--> statement-breakpoint
create table incentive_slab (
  id bigint generated always as identity primary key,
  plan_id bigint not null references incentive_plan (id),
  -- From this % of target (one decimal).
  from_percent numeric(6, 1) not null check (from_percent > 0 and from_percent <= 1000),
  -- Basis points of the month's sales without VAT (100 = 1%).
  sales_bps integer not null default 0 check (sales_bps between 0 and 10000),
  -- A fixed amount, centavos.
  fixed integer not null default 0 check (fixed between 0 and 100000000),
  check (sales_bps > 0 or fixed > 0),
  unique (plan_id, from_percent)
);
--> statement-breakpoint
-- A finished month sent to payroll: one row a person, the figures as they stood, the line it made.
create table incentive_payout (
  id bigint generated always as identity primary key,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  person_id bigint not null references person (id),
  sales bigint not null,
  target bigint not null,
  percent numeric not null,
  from_percent numeric(6, 1),
  amount integer not null check (amount >= 0),
  -- The payroll month it was added to, and its line (null: not on that payroll, e.g. left).
  pay_month text not null,
  pay_adjustment_id bigint references pay_adjustment (id),
  sent_by bigint not null references person (id),
  sent_at timestamptz not null default now(),
  unique (month, person_id)
);
