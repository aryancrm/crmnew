-- A leave's exact days, as the HR Portal files them (the user, 14 Dec 2026): any days, each a
-- whole day or a half day; days past the credits left go without pay on the same request when the
-- person agrees. The leave keeps its first and last day (from_day, to_day) for lists and lookups;
-- which days in between are leave is here. Every leave has its days: those filed before are filled
-- in from their first to their last day (a half day stays one half day). A rest day or a holiday in
-- the list counts for nothing, as before. person_leave.half_day stays: a leave of one half day.
create table person_leave_day (
  leave_id bigint not null references person_leave (id),
  day date not null,
  half boolean not null default false,
  unpaid boolean not null default false,
  primary key (leave_id, day)
);
--> statement-breakpoint
create index person_leave_day_on on person_leave_day (day);
--> statement-breakpoint
insert into person_leave_day (leave_id, day, half, unpaid)
  select l.id, d::date, l.half_day, false
  from person_leave l, generate_series(l.from_day, l.to_day, interval '1 day') as d;
--> statement-breakpoint
-- Maternity / paternity leave, one of the HR Portal's kinds.
alter table person_leave drop constraint person_leave_kind_check;
--> statement-breakpoint
alter table person_leave add constraint person_leave_kind_check check (kind in ('vl', 'sl', 'lwop', 'ml', 'other'));
