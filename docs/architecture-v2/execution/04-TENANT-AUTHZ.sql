-- SUPERSEDED (5 Dec 2026): the schema authz is now made by the app's own migration
-- apps/api/migrations/0196_authz.sql on every company database (docs/architecture-v2/17 §9).
-- Do not run this file: it refuses once authz exists.
-- =====================================================================================================
-- 04-TENANT-AUTHZ.sql · Bishnoi One V2 · company-local authorization · target: EACH company database
--   (staging: bishnoi_staging = 2MG, co_749607 = GPI; production later: postgres, co_749607)
--
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d <company db> -f 04-TENANT-AUTHZ.sql
--
-- What it does:  creates schema authz (link table, roles, permissions, scopes, grants, outbox) and the
--                ledger schema v2_migration; copies each person's CURRENT single role into
--                authz.account_role (one live grant per person, active or not), so permissions are
--                preserved exactly. Nothing reads authz yet.
-- What it never does: alter, insert, update or delete anything in schema public (person, seat,
--                     session…); touch the experimental schema "iam" in this database (kept as is until
--                     reconciliation is approved); create identity links or accounts.
-- Locks: new FKs from authz to public.person/seat/channel/area/org_unit take a brief SHARE ROW
--        EXCLUSIVE lock on those tables at creation; lock_timeout 5 s makes it give up rather than wait.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?script_sha}
\else
  \echo 'ERROR: run with -v script_sha=$(sha256sum 04-TENANT-AUTHZ.sql | cut -d" " -f1)'
  do $$ begin raise exception 'script_sha not given'; end $$;
\endif

select exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'person')
   and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'control_person') as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '04-TENANT-AUTHZ.sql must run on a company database (public.person present, no control_person)'; end $$;
\endif

select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

create schema if not exists v2_migration;
create table if not exists v2_migration.ledger (
  id        bigint generated always as identity primary key,
  name      text not null check (name ~ '^[0-9]{2}-[A-Z-]+$'),
  action    text not null check (action in ('apply', 'rollback')),
  sha256    text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  at        timestamptz not null default now(),
  by_role   text not null default current_user
);
create or replace function v2_migration.append_only() returns trigger language plpgsql as $$
begin raise exception 'v2_migration.ledger is append-only'; end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'ledger_append_only') then
    create trigger ledger_append_only before update or delete on v2_migration.ledger
      for each row execute function v2_migration.append_only();
  end if;
end $$;

select coalesce((select action = 'apply' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false) as applied,
       coalesce((select action = 'apply' and sha256 = :'script_sha' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false) as same_sha \gset
\if :same_sha
  \echo '04-TENANT-AUTHZ: already applied with this exact file (checksum matches). Nothing to do.'
  select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
  \quit
\endif
\if :applied
  do $$ begin raise exception '04-TENANT-AUTHZ was applied from a DIFFERENT file (checksum differs). Refusing. Roll back with 08 first, or investigate.'; end $$;
\endif

begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
declare
  odd text;
begin
  if exists (select 1 from pg_namespace where nspname = 'authz') then
    raise exception 'schema authz already exists but the ledger has no live apply. Stop: run 02-TENANT-PREFLIGHT.sql and decide.';
  end if;
  select string_agg(distinct role, ', ') into odd from public.person
   where role not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin');
  if odd is not null then
    raise exception 'person.role values outside the known list: %', odd;
  end if;
  select string_agg(distinct module, ', ') into odd from public.seat
   where module not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin');
  if odd is not null then
    raise exception 'seat.module values outside the known list: %', odd;
  end if;
end $$;

-- ===== BEGIN-DDL =====================================================================================
create schema authz;
comment on schema authz is 'Bishnoi One V2 company-local authorization. Made by 04-TENANT-AUTHZ.sql. The experimental schema iam in this database is a different, older design and is not used.';
create table authz.schema_marker (version integer primary key, applied_at timestamptz not null default now());
insert into authz.schema_marker (version) values (1);

-- Replica of the central fact iam.company_membership (03-IDENTITY-MAPPING.md §5). Empty until the
-- identity mapping is approved and applied.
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
create unique index identity_link_account on authz.identity_link (account_id) where status = 'active';
create unique index identity_link_membership on authz.identity_link (membership_id) where status = 'active';
create unique index identity_link_identity on authz.identity_link (identity_id) where status = 'active';

create table authz.role (
  code        text primary key check (code ~ '^[a-z_]+$'),
  label       text not null,
  admin_only  boolean not null default false,
  sort        integer not null default 0,
  retired_at  timestamptz
);
insert into authz.role (code, label, admin_only, sort) values
  ('medrep', 'MedRep', false, 10), ('team_lead', 'Team lead', false, 20), ('manager', 'Head', false, 30),
  ('management', 'Management', false, 40), ('finance', 'Finance', false, 50), ('dispatch', 'Dispatch', false, 60),
  ('inventory', 'Inventory', false, 70), ('online', 'Online desk', false, 80), ('hr', 'HR', false, 90),
  ('regulatory', 'Regulatory', false, 100), ('staff', 'Office staff', false, 110),
  ('ceo', 'CEO', true, 120), ('admin', 'Admin', true, 130);

create table authz.permission (
  code        text primary key check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  module      text not null check (module ~ '^[a-z_]+$'),
  label       text not null,
  sensitive   boolean not null default false
);
create table authz.role_permission (
  role        text not null references authz.role (code),
  permission  text not null references authz.permission (code),
  primary key (role, permission)
);
create index role_permission_permission on authz.role_permission (permission);
-- Identity administration only, mirroring today's rules (org/service.ts ACCOUNT_ROLES = ["admin"];
-- view-as for CEO, Admin and leads). Business permissions are generated later with a parity test.
insert into authz.permission (code, module, label, sensitive) values
  ('account.view', 'account', 'See accounts and their sign-in state', false),
  ('account.create', 'account', 'Make an account for a person of this company', true),
  ('account.reset_password', 'account', 'Give a person a new one-time password', true),
  ('account.block', 'account', 'Block or unblock a person''s access to this company', true),
  ('role.grant', 'account', 'Grant or end a role in this company', true),
  ('link.approve', 'account', 'Approve linking an outside account to a person of this company', true),
  ('view_as.read', 'account', 'Look at the app as another person (read only)', true),
  ('act_as.write', 'account', 'Act as another person after typing one''s own password', true);
insert into authz.role_permission (role, permission) select 'admin', code from authz.permission;
insert into authz.role_permission (role, permission) values ('ceo', 'view_as.read'), ('team_lead', 'view_as.read'), ('manager', 'view_as.read');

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
create unique index scope_once on authz.scope (kind, coalesce(channel_id, 0), coalesce(area_id, 0), coalesce(org_unit_id, 0));
insert into authz.scope (kind) values ('company');

create table authz.role_conflict (
  role_a  text not null references authz.role (code),
  role_b  text not null references authz.role (code),
  reason  text not null,
  primary key (role_a, role_b),
  check (role_a < role_b)
);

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
create unique index account_role_live on authz.account_role (person_id, role, scope_id) where ended_at is null;
create index account_role_person on authz.account_role (person_id) where ended_at is null;
create index account_role_seat on authz.account_role (seat_id) where seat_id is not null;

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
create trigger account_role_guard before insert or update on authz.account_role
  for each row execute function authz.account_role_guard();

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
create index outbox_waiting on authz.outbox (id) where delivered_at is null;

create view authz.person_role_now as
  select r.person_id, r.role, r.scope_id, s.kind as scope_kind, s.channel_id, s.area_id, s.org_unit_id, r.source, r.seat_id
    from authz.account_role r join authz.scope s on s.id = r.scope_id
   where r.ended_at is null;
-- ===== END-DDL =======================================================================================

-- Permissions preserved: every person's current role becomes their one live grant (active and inactive
-- people alike; an inactive person still cannot sign in, exactly as today). Tagged with the seat when a
-- seat held today gives that role, else 'legacy_backfill'. Today = Manila date, as the app counts it.
insert into authz.account_role (person_id, role, scope_id, source, seat_id, granted_at)
select p.id, p.role, (select id from authz.scope where kind = 'company'),
       case when h.seat_id is not null and not r.admin_only then 'seat' else 'legacy_backfill' end,
       case when h.seat_id is not null and not r.admin_only then h.seat_id end,
       p.created_at
  from public.person p
  join authz.role r on r.code = p.role
  left join lateral (
       select h.seat_id from public.seat_holder h join public.seat s on s.id = h.seat_id
        where h.person_id = p.id and h.kind = 'holder' and s.active and s.module = p.role
          and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by h.starts_on, h.id limit 1) h on true;

do $$
declare
  missing integer;
begin
  select count(*) into missing from public.person p
   where not exists (select 1 from authz.account_role a where a.person_id = p.id and a.role = p.role and a.ended_at is null);
  if missing > 0 then
    raise exception 'grant backfill incomplete: % people without their current role', missing;
  end if;
end $$;

insert into v2_migration.ledger (name, action, sha256) values ('04-TENANT-AUTHZ', 'apply', :'script_sha');
commit;

select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '04-TENANT-AUTHZ: applied. Next: 06-POST-MIGRATION-VALIDATION.sql with -v target=tenant.'
