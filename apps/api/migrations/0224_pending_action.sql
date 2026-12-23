-- The Administrator's pending actions (PLAN 52, UI guide, 23 Dec 2026): work another desk's change
-- leaves for the Admin. The first kind: HR reassigned a designation, and the work email that goes
-- with it is to be transferred to the successor (the mailbox password changed in the mail
-- console, then a temporary password given here). Kept when done, with who did it and when.
create table pending_action (
  id bigserial primary key,
  kind text not null check (kind in ('transfer_email')),
  -- Whose email it was, who gets it, and the designation (seat) it belongs to.
  from_person_id bigint references person (id),
  to_person_id bigint not null references person (id),
  seat_id bigint references seat (id),
  email text not null,
  reason text,
  requested_by bigint not null references person (id),
  requested_at timestamptz not null default now(),
  done_by bigint references person (id),
  done_at timestamptz
);
--> statement-breakpoint
create index pending_action_open on pending_action (requested_at) where done_at is null;
