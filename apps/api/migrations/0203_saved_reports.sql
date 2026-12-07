-- The report maker (docs/PLAN.md 39, 7 Dec 2026): a report someone built and kept (what it reads,
-- the days, the columns, the filters, the grouping, as one JSON "ask"), who else may open it, and
-- the reports a person starred so they sit at the top of their Reports page.

create table saved_report (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 80),
  about text,
  -- What it asks for: the source, days, columns, filters, grouping (reports/builder.ts ReportAsk).
  ask jsonb not null,
  -- Who else opens it: only its maker, the roles named, or everyone who can open the report maker.
  share text not null default 'me' check (share in ('me', 'roles', 'everyone')),
  roles text[] not null default '{}',
  by_person bigint not null references person (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Nothing is deleted: a report taken off the list is kept, not active.
  active boolean not null default true,
  removed_by bigint references person (id),
  removed_at timestamptz
);
--> statement-breakpoint
create index saved_report_by on saved_report (by_person) where active;
--> statement-breakpoint

-- A star on a report, by the person who starred it. `key` names the report on the Reports page:
-- "page:/sales-performance", "books:top-medicines", "saved:12".
create table report_star (
  person_id bigint not null references person (id),
  key text not null check (length(key) between 1 and 200),
  at timestamptz not null default now(),
  primary key (person_id, key)
);
