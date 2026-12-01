-- The CEO approves where money moves (1 Dec 2026, docs/PLAN.md 34): HR prepares a salary change (a
-- new hire's first salary too) and a month's payroll release; the CEO approves it or sends it back
-- with a reason. Nothing is deleted: a change sent back or taken back stays, with who and when.
create table pay_change (
  id bigint generated always as identity primary key,
  person_id bigint not null references person(id),
  -- Which of the two it changes (a change may set one to nothing).
  changes_salary boolean not null default false,
  changes_allowance boolean not null default false,
  salary_from integer,
  salary_to integer check (salary_to is null or salary_to >= 0),
  allowance_from integer,
  allowance_to integer check (allowance_to is null or allowance_to >= 0),
  why text,
  asked_by bigint not null references person(id),
  asked_at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'sent_back', 'withdrawn')),
  decided_by bigint references person(id),
  decided_at timestamptz,
  answer text
);
--> statement-breakpoint
create unique index pay_change_one_waiting on pay_change (person_id) where status = 'waiting';
--> statement-breakpoint
create table pay_release_ask (
  id bigint generated always as identity primary key,
  month text not null,
  asked_by bigint not null references person(id),
  asked_at timestamptz not null default now(),
  people integer not null,
  net bigint not null,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'sent_back', 'withdrawn')),
  decided_by bigint references person(id),
  decided_at timestamptz,
  answer text
);
--> statement-breakpoint
create unique index pay_release_ask_one_waiting on pay_release_ask (month) where status = 'waiting';
