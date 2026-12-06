-- Roles & permissions (5 Dec 2026): the company's own changes to who may do each action. One row
-- per action the company changed (its key, as in src/access/catalogue.ts) with the roles that may
-- do it now; an action with no row keeps the code's roles. Who changed it and when, beside it; the
-- activity log keeps every change in words.
create table access_rule (
  action text primary key,
  roles text[] not null,
  changed_by bigint references person (id),
  changed_at timestamptz not null default now()
);
