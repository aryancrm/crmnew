-- Company-local authorization (5 Dec 2026, docs/architecture-v2/17 phase A). The schema `authz`
-- of docs/architecture-v2/02 and execution/04-TENANT-AUTHZ.sql, made by the app's own migrations so
-- every company database (2MG, GPI, any added) gets it on start. execution/04 is superseded by this.
--
-- Additive only: nothing in public changes. What is new against 02/04:
--   - permission codes are application.resource.action (sales.order.approve);
--   - roles carry their permissions through permission SETS (reusable bundles), not one by one;
--   - authz.change_log (append-only) and authz.state (the rules' version, read by every server to
--     know its kept copy is old).
-- The permissions themselves come from the code's catalogue (src/access/catalogue.ts), written in
-- by src/access/sync.ts when the company starts; each role's own set gets the code's defaults then.
-- A person's role from their seat (public.person.role) stays their first role; account_role holds
-- the roles given on top of it.

create schema if not exists authz;
--> statement-breakpoint
create table authz.schema_marker (version integer primary key, applied_at timestamptz not null default now());
--> statement-breakpoint
insert into authz.schema_marker (version) values (2);
--> statement-breakpoint
-- Replica of the central fact iam.company_membership (03-IDENTITY-MAPPING.md §5): empty until the
-- central sign-in is switched on.
create table authz.identity_link (
  person_id         bigint primary key references public.person (id),
  identity_id       uuid not null,
  account_id        uuid not null,
  membership_id     uuid not null,
  status            text not null default 'active' check (status in ('active', 'unlinked')),
  linked_at         timestamptz not null default now(),
  unlinked_at       timestamptz,
  central_event_id  bigint,
  check ((status = 'unlinked') = (unlinked_at is not null))
);
--> statement-breakpoint
create table authz.role (
  code         text primary key check (code ~ '^[a-z][a-z0-9_]*$'),
  label        text not null,
  description  text,
  -- A system role is one of the 13 the code knows (it can't be deleted); a custom one is the company's.
  system       boolean not null default false,
  -- Given only by an Admin, never by a seat (PLAN 35: HR never makes anyone CEO or Admin).
  admin_only   boolean not null default false,
  sort         integer not null default 0,
  created_at   timestamptz not null default now(),
  created_by   bigint references public.person (id),
  retired_at   timestamptz
);
--> statement-breakpoint
insert into authz.role (code, label, system, admin_only, sort) values
  ('medrep', 'MedRep', true, false, 10), ('team_lead', 'Team lead', true, false, 20), ('manager', 'Head', true, false, 30),
  ('management', 'Management', true, false, 40), ('finance', 'Finance', true, false, 50), ('dispatch', 'Dispatch', true, false, 60),
  ('inventory', 'Inventory', true, false, 70), ('online', 'Online desk', true, false, 80), ('hr', 'HR', true, false, 90),
  ('regulatory', 'In-licensing & Regulatory', true, false, 100), ('staff', 'Office staff', true, false, 110),
  ('ceo', 'CEO', true, true, 120), ('admin', 'Admin', true, true, 130);
--> statement-breakpoint
create table authz.permission (
  code         text primary key check (code ~ '^[a-z_]+\.[a-z0-9_]+\.[a-z_]+$'),
  label        text not null,
  module       text not null,
  kind         text not null check (kind in ('view', 'create', 'edit', 'delete', 'approve')),
  -- The words of the check in the code (allow(…, "write the books")), as a key.
  action_key   text not null unique,
  -- Decided by the code as it runs (per report, per team): not given or taken on a set.
  fixed        boolean not null default false,
  sensitive    boolean not null default false,
  added_at     timestamptz not null default now(),
  -- Gone from the code: kept for the history, given to nobody.
  retired_at   timestamptz
);
--> statement-breakpoint
create table authz.permission_set (
  id           bigint generated always as identity primary key,
  code         text not null unique check (code ~ '^[a-z][a-z0-9_:]*$'),
  label        text not null,
  description  text,
  -- A system role's own set ("role:finance"), made from the code's defaults.
  system       boolean not null default false,
  created_at   timestamptz not null default now(),
  created_by   bigint references public.person (id)
);
--> statement-breakpoint
create table authz.permission_set_item (
  set_id       bigint not null references authz.permission_set (id) on delete cascade,
  permission   text not null references authz.permission (code),
  primary key (set_id, permission)
);
--> statement-breakpoint
create index permission_set_item_permission on authz.permission_set_item (permission);
--> statement-breakpoint
create table authz.role_permission_set (
  role         text not null references authz.role (code),
  set_id       bigint not null references authz.permission_set (id),
  primary key (role, set_id)
);
--> statement-breakpoint
create table authz.scope (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('company', 'channel', 'area', 'org_unit')),
  channel_id    bigint references public.channel (id),
  area_id       bigint references public.area (id),
  org_unit_id   bigint references public.org_unit (id),
  check (
    (kind = 'company'  and channel_id is null and area_id is null and org_unit_id is null) or
    (kind = 'channel'  and channel_id is not null and area_id is null and org_unit_id is null) or
    (kind = 'area'     and area_id is not null and channel_id is null and org_unit_id is null) or
    (kind = 'org_unit' and org_unit_id is not null and channel_id is null and area_id is null))
);
--> statement-breakpoint
create unique index scope_once on authz.scope (kind, coalesce(channel_id, 0), coalesce(area_id, 0), coalesce(org_unit_id, 0));
--> statement-breakpoint
insert into authz.scope (kind) values ('company');
--> statement-breakpoint
-- Role pairs one person may not hold together (separation of duties): filled by decision.
create table authz.role_conflict (
  role_a  text not null references authz.role (code),
  role_b  text not null references authz.role (code),
  reason  text not null,
  primary key (role_a, role_b),
  check (role_a < role_b)
);
--> statement-breakpoint
-- Roles given to a person on top of their seat's (person.role), each over a scope, from–to.
create table authz.account_role (
  id            bigint generated always as identity primary key,
  person_id     bigint not null references public.person (id),
  role          text not null references authz.role (code),
  scope_id      bigint not null references authz.scope (id),
  source        text not null check (source in ('seat', 'admin', 'legacy_backfill')),
  seat_id       bigint references public.seat (id),
  granted_at    timestamptz not null default now(),
  granted_by    bigint references public.person (id),
  ended_at      timestamptz,
  ended_by      bigint references public.person (id),
  end_reason    text,
  check ((source = 'seat') = (seat_id is not null)),
  check (ended_at is null or ended_at >= granted_at),
  check (ended_at is null or end_reason is not null)
);
--> statement-breakpoint
create unique index account_role_live on authz.account_role (person_id, role, scope_id) where ended_at is null;
--> statement-breakpoint
create index account_role_person on authz.account_role (person_id) where ended_at is null;
--> statement-breakpoint
create function authz.account_role_guard() returns trigger language plpgsql as $$
declare
  clash text;
begin
  if new.ended_at is not null then
    return new;
  end if;
  if new.source = 'seat' and (select admin_only from authz.role where code = new.role) then
    raise exception 'role % is granted only by an Admin, never by a seat', new.role using errcode = '23514';
  end if;
  select r.role into clash
    from authz.account_role r join authz.role_conflict c
      on c.role_a = least(r.role, new.role) and c.role_b = greatest(r.role, new.role)
   where r.person_id = new.person_id and r.ended_at is null and r.id is distinct from new.id
   limit 1;
  if clash is not null then
    raise exception 'role % conflicts with role % already held by person %', new.role, clash, new.person_id using errcode = '23514';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger account_role_guard before insert or update on authz.account_role
  for each row execute function authz.account_role_guard();
--> statement-breakpoint
create table authz.outbox (
  id            bigint generated always as identity primary key,
  topic         text not null check (topic in ('person.left', 'person.returned', 'person.email_requested', 'seat.login_changed', 'role.changed')),
  person_id     bigint references public.person (id),
  payload       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  delivered_at  timestamptz,
  attempts      integer not null default 0,
  last_error    text
);
--> statement-breakpoint
create index outbox_waiting on authz.outbox (id) where delivered_at is null;
--> statement-breakpoint
-- Every change to roles, sets and grants, in words and as data: written in the same transaction,
-- never changed or deleted.
create table authz.change_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  by_person   bigint references public.person (id),
  through     bigint references public.person (id),
  what        text not null,
  detail      jsonb not null default '{}'::jsonb
);
--> statement-breakpoint
create function authz.change_log_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'authz.change_log is append-only' using errcode = '42501';
end $$;
--> statement-breakpoint
create trigger change_log_append_only before update or delete on authz.change_log
  for each row execute function authz.change_log_append_only();
--> statement-breakpoint
-- One row: the rules' version, raised by every change; a server whose copy is older reads again.
create table authz.state (
  one        boolean primary key default true check (one),
  version    bigint not null default 1,
  -- execution: the code's defaults written in, and today's page's earlier changes carried over.
  synced_at  timestamptz,
  folded_access_rule boolean not null default false
);
--> statement-breakpoint
insert into authz.state (one) values (true);
--> statement-breakpoint
create view authz.person_role_now as
  select r.person_id, r.role, r.scope_id, s.kind as scope_kind, s.channel_id, s.area_id, s.org_unit_id, r.source, r.seat_id
    from authz.account_role r join authz.scope s on s.id = r.scope_id
   where r.ended_at is null;
