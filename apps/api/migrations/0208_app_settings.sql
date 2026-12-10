-- Each app's own settings, Zoho's way (PLAN 45, 9 Dec 2026): "Admins configure, the system enforces,
-- users follow". One home for each kind of setting, in each company's own database:
-- - preferences and field settings: the `setting` table, keyed by app (`orders.fields`);
-- - dropdown lists: `app_option`, which Books' own list (`book_option`) becomes, so there is one;
-- - layout and validation rules: `app_rule`, read by the form and by the server alike;
-- - what changed in the setup, before and after: `setup_change`, shown on the Audit page.

alter table book_option rename to app_option;
--> statement-breakpoint
alter table app_option rename column field to list;
--> statement-breakpoint
alter table app_option add column app text not null default 'books';
--> statement-breakpoint
alter table app_option alter column app drop default;
--> statement-breakpoint
-- What the screens show (null: the value itself), and a value the system itself relies on: it can
-- be renamed on screen or put out of use, never removed.
alter table app_option add column label text;
--> statement-breakpoint
alter table app_option add column fixed boolean not null default false;
--> statement-breakpoint
alter table app_option drop constraint book_option_pkey;
--> statement-breakpoint
alter table app_option add primary key (app, list, value);
--> statement-breakpoint

-- The Orders app's lists, as the code had them (orders/divisions.ts), now the Admin's to keep.
insert into app_option (app, list, value, sort, fixed) values
  ('orders', 'source', 'Doctor order', 1, false),
  ('orders', 'source', 'Patient order referred by doctor', 2, true),
  ('orders', 'source', 'Patient order referred by patient', 3, false),
  ('orders', 'source', 'Emergency purchase', 4, false),
  ('orders', 'source', 'Hospital PO', 5, false),
  ('orders', 'source', 'Distributor order', 6, false),
  ('orders', 'source', 'Bidding Order', 7, false),
  ('orders', 'source', 'B2C Order', 8, false),
  ('orders', 'source', 'PCSO', 9, true),
  ('orders', 'source', 'IAPF', 10, false),
  ('orders', 'source', 'DSWD', 11, true),
  ('orders', 'source', 'Office of the President', 12, true),
  ('orders', 'source', 'Digital Marketing', 13, false),
  ('orders', 'payment_term', 'PDC 15', 1, false),
  ('orders', 'payment_term', 'PDC 30', 2, false),
  ('orders', 'payment_term', 'PDC 45', 3, false),
  ('orders', 'payment_term', 'PDC 60', 4, false),
  ('orders', 'payment_term', 'NET 15', 5, false),
  ('orders', 'payment_term', 'NET 30', 6, false),
  ('orders', 'payment_term', 'NET 45', 7, false),
  ('orders', 'payment_term', 'NET 60', 8, false),
  ('orders', 'payment_term', 'Due end of the month', 9, false),
  ('orders', 'payment_term', 'Due end of next month', 10, false),
  ('orders', 'payment_term', 'Advanced Payment', 11, true),
  ('orders', 'payment_term', 'Advanced Payment - Partial', 12, true),
  ('orders', 'payment_term', 'COD', 13, false),
  ('orders', 'payment_term', 'CASH', 14, false),
  ('orders', 'payment_term', 'Due on Receipt', 15, false),
  ('orders', 'payment_term', '60% DP 40% UPON DEL', 16, false),
  ('orders', 'pap_program', 'DSWD', 1, true),
  ('orders', 'pap_program', 'PCSO', 2, true),
  ('orders', 'pap_program', 'Office of the President', 3, true),
  ('orders', 'pap_program', 'Other', 4, true)
on conflict do nothing;
--> statement-breakpoint

create table app_rule (
  id bigint generated always as identity primary key,
  app text not null,
  kind text not null check (kind in ('layout', 'validation')),
  name text not null,
  active boolean not null default true,
  sort integer not null default 0,
  -- { match: "all" | "any", conditions: [{ field, op, value }] }
  conditions jsonb not null,
  -- layout: { show: [], hide: [], require: [] }; validation: { message }
  actions jsonb not null,
  created_by bigint references person (id),
  created_at timestamptz not null default now(),
  updated_by bigint references person (id),
  updated_at timestamptz not null default now(),
  -- Nothing with history is deleted: a rule no longer wanted is retired.
  retired_at timestamptz
);
--> statement-breakpoint
create index app_rule_app on app_rule (app) where retired_at is null;
--> statement-breakpoint

create table setup_change (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_person bigint not null references person (id),
  app text not null,
  what text not null,
  before jsonb,
  after jsonb
);
--> statement-breakpoint
create index setup_change_at on setup_change (at desc);
