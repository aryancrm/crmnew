-- The employee record as the HR Portal's "View details" keeps it (the user, 22 Dec 2026: "copy that
-- exact one"): the fields it had that the record lacked, and Reports To picked by hand, a supervisor
-- and up to four more approvers, each getting the person's leave and forms, the first to decide
-- closing it (the HR Portal's rule). A person nobody was picked for keeps the company chart's
-- supervisor and the second approver named on the record, as before.
alter table employee
  add column training_date date,
  add column new_designation text,
  add column position_category text,
  -- The onboarding papers: done or pending (null: not said, shown as pending).
  add column contract_status text check (contract_status in ('done', 'pending')),
  add column job_description_status text check (job_description_status in ('done', 'pending')),
  add column company_rules_status text check (company_rules_status in ('done', 'pending')),
  -- Up to three addresses each, "first / second / third"; mail goes to the first.
  add column zoho_email text,
  add column work_email text,
  add column contact_number text,
  add column current_address text;
--> statement-breakpoint
-- The HR Portal's third gender.
alter table employee drop constraint if exists employee_gender_check;
--> statement-breakpoint
alter table employee add constraint employee_gender_check check (gender in ('female', 'male', 'other'));
--> statement-breakpoint
-- Reports To, in order: place 1 is the supervisor, 2 to 5 the other approvers.
create table hr_approver (
  person_id bigint not null references person (id),
  approver_id bigint not null references person (id),
  place smallint not null check (place between 1 and 5),
  set_by bigint references person (id),
  set_at timestamptz not null default now(),
  primary key (person_id, place),
  unique (person_id, approver_id),
  check (person_id <> approver_id)
);
--> statement-breakpoint
create index hr_approver_by on hr_approver (approver_id);
--> statement-breakpoint
-- A leave's approvers past the second (places 3 to 5), as they were when it was filed.
alter table person_leave add column more_approver_ids bigint[] not null default '{}';
