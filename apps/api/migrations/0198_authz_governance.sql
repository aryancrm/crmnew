-- Authorization phase D (5 Dec 2026): groups, access policies and access reviews.
-- A group gathers people (picked by hand); a role given to a group reaches every member, over its scope.
create table authz.group (
  id           bigint generated always as identity primary key,
  code         text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
  label        text not null,
  description  text,
  created_at   timestamptz not null default now(),
  created_by   bigint references public.person (id),
  retired_at   timestamptz
);
--> statement-breakpoint
create table authz.group_member (
  group_id   bigint not null references authz.group (id),
  person_id  bigint not null references public.person (id),
  added_at   timestamptz not null default now(),
  added_by   bigint references public.person (id),
  primary key (group_id, person_id)
);
--> statement-breakpoint
create table authz.group_role (
  id          bigint generated always as identity primary key,
  group_id    bigint not null references authz.group (id),
  role        text not null references authz.role (code),
  scope_id    bigint not null references authz.scope (id),
  reason      text,
  granted_at  timestamptz not null default now(),
  granted_by  bigint references public.person (id),
  ended_at    timestamptz,
  ended_by    bigint references public.person (id),
  end_reason  text,
  check (ended_at is null or end_reason is not null)
);
--> statement-breakpoint
create unique index group_role_live on authz.group_role (group_id, role, scope_id) where ended_at is null;
--> statement-breakpoint
-- A policy refuses a permission (or a whole module) to a role, a group or everyone, always or at
-- some times; a refusal wins over every grant (deny overrides).
create table authz.policy (
  id          bigint generated always as identity primary key,
  label       text not null,
  permission  text references authz.permission (code),
  module      text,
  role        text references authz.role (code),
  group_id    bigint references authz.group (id),
  condition   text not null check (condition in ('always', 'outside_hours', 'weekend')),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  bigint references public.person (id),
  check ((permission is null) <> (module is null)),
  check (role is null or group_id is null)
);
--> statement-breakpoint
-- A review: each role given on top (to a person or a group) kept or removed by a reviewer.
create table authz.access_review (
  id          bigint generated always as identity primary key,
  title       text not null,
  started_at  timestamptz not null default now(),
  started_by  bigint references public.person (id),
  closed_at   timestamptz
);
--> statement-breakpoint
create table authz.access_review_item (
  id          bigint generated always as identity primary key,
  review_id   bigint not null references authz.access_review (id),
  grant_id    bigint references authz.account_role (id),
  group_grant_id bigint references authz.group_role (id),
  decision    text check (decision in ('keep', 'remove')),
  decided_by  bigint references public.person (id),
  decided_at  timestamptz,
  note        text,
  check ((grant_id is null) <> (group_grant_id is null)),
  check ((decision is null) = (decided_at is null))
);
