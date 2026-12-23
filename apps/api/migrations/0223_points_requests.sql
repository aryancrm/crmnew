-- Points added by hand above the day's limit wait for the CEO's yes (the audit of 22 Dec 2026, H1;
-- Aryan the same day: "a reason is always asked; up to 5,000 points, more waits for the CEO").
-- One row per ask, never deleted: approved (the points are then added, once) or refused, with who
-- decided and why.
create table points_request (
  id bigint generated always as identity primary key,
  account_id bigint not null references points_account (id),
  points integer not null check (points > 0),
  reason text not null,
  asked_by bigint not null references person (id),
  asked_at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  decided_by bigint references person (id),
  decided_at timestamptz,
  decided_note text
);
--> statement-breakpoint
create index points_request_status on points_request (status, asked_at);
