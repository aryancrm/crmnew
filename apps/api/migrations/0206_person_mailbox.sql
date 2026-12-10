-- Where an account's emails go, and the other emails a person reads (9 Dec 2026, the developer).
-- An account's sign-in email follows its company's domain (2MG @2mginc.com, GPI @getmeds.ph), and a
-- supervisor has an account in both companies, so a sign-in email may have no mailbox yet. `mailbox`
-- is then the work email they read now, where that account's emails go; null: the sign-in email itself.
alter table person add column if not exists mailbox text;
--> statement-breakpoint
-- More emails the person reads (personal, another work one): they add them on their profile, and are
-- reminded to while their sign-in email has no mailbox of its own. Removed ones are kept, marked.
create table if not exists person_email (
  id bigserial primary key,
  person_id bigint not null references person (id),
  email text not null,
  label text not null default 'other' check (label in ('personal', 'work', 'other')),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
--> statement-breakpoint
create unique index if not exists person_email_one on person_email (person_id, lower(email)) where removed_at is null;
