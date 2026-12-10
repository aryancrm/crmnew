-- App access (PLAN 45, the One Admin Panel): the Admin gives a department's app to a role, a group
-- or one person, on top of their own. A grant opens the door only (signing in there, its tile and
-- menu); what they may do inside still comes from their roles and permissions. Ended, never deleted.
create table app_grant (
  id          bigint generated always as identity primary key,
  app         text not null,
  role        text,
  group_id    bigint references authz.group (id),
  person_id   bigint references person (id),
  granted_by  bigint references person (id),
  granted_at  timestamptz not null default now(),
  ended_at    timestamptz,
  ended_by    bigint references person (id),
  end_reason  text,
  check (num_nonnulls(role, group_id, person_id) = 1),
  check (ended_at is null or end_reason is not null)
);
--> statement-breakpoint
create unique index app_grant_live on app_grant (app, coalesce(role, ''), coalesce(group_id, 0), coalesce(person_id, 0)) where ended_at is null;
