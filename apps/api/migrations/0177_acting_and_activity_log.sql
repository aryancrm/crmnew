-- docs/PLAN.md 33 (29 Nov): the Admin acts through any account's screen after typing its own
-- password again, for 15 minutes idle and a day at most; and one activity log of every change
-- and every sign-in, with who really did it and through which account. Nobody changes or removes
-- a line of it. Safe to run again.
alter table session add column if not exists acting_since timestamptz;
--> statement-breakpoint
alter table session add column if not exists acting_seen timestamptz;
--> statement-breakpoint
create table if not exists activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Who really did it (the Admin, when acting through an account); null for a sign-in try with
  -- an unknown login.
  doer_id bigint references person (id),
  -- The account it was done through, when it wasn't the doer's own.
  through_id bigint references person (id),
  session_id bigint,
  kind text not null,
  what text not null,
  method text,
  path text,
  status integer,
  ip text,
  device text
);
--> statement-breakpoint
create index if not exists activity_log_at on activity_log (at desc);
--> statement-breakpoint
create index if not exists activity_log_doer on activity_log (doer_id, at desc);
--> statement-breakpoint
create index if not exists activity_log_through on activity_log (through_id, at desc) where through_id is not null;
--> statement-breakpoint
create or replace function activity_log_kept() returns trigger language plpgsql as $$
begin
  raise exception 'The activity log is kept as written: a line is never changed or removed.';
end $$;
--> statement-breakpoint
drop trigger if exists activity_log_kept on activity_log;
--> statement-breakpoint
create trigger activity_log_kept before update or delete on activity_log
  for each row execute function activity_log_kept();
