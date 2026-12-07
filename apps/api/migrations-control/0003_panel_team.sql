-- More than one person runs Bishnoi One (4 Dec 2026): each has a control panel login of their own,
-- as a Super Admin (everything, and the panel's logins) or Platform Support (looks at the companies
-- and the activity, and gives a company's admin a new one-time password; changes nothing else).
-- A new login, or a reset one, starts with a one-time password and chooses its own at first sign-in.
-- A login taken away is switched off (never deleted): its history stays.

alter table control_person add column role text not null default 'super_admin'
  check (role in ('super_admin', 'support'));
--> statement-breakpoint
alter table control_person add column must_change_password boolean not null default false;
--> statement-breakpoint
alter table control_person add column deactivated_at timestamptz;
--> statement-breakpoint
alter table control_person add column made_by bigint references control_person (id);
