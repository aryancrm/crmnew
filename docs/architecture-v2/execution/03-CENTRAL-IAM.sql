-- =====================================================================================================
-- 03-CENTRAL-IAM.sql · Bishnoi One V2 · central identity and access · target database: bishnoi_control
--
-- Run ONLY as described in 00-EXECUTION-GUIDE.md (disposable rehearsal first). Requires psql >= 10:
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d bishnoi_control -f 03-CENTRAL-IAM.sql
--
-- What it does:  creates schema iam (empty tables, constraints, indexes, views) and the ledger schema
--                v2_migration; inserts one iam.company_auth_state row per existing company, all 'legacy'.
-- What it never does: touch public.company, control_person, control_session, control_event or
--                     schema_migration; add triggers to any existing table; create accounts; change
--                     how anyone signs in. Control-panel authentication is unaffected.
-- Safety: session advisory lock (one runner at a time); checksum ledger (a re-run with the same file
--         is a no-op, a changed file is refused); all DDL in ONE transaction (all or nothing);
--         lock_timeout 5 s so it never queues behind live traffic.
-- PGlite: the DDL between BEGIN-DDL and END-DDL uses core PostgreSQL only (no extensions) and is
--         verified on PGlite 0.5.10 (09-TEST-RESULTS.md).
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?script_sha}
\else
  \echo 'ERROR: run with -v script_sha=$(sha256sum 03-CENTRAL-IAM.sql | cut -d" " -f1)'
  do $$ begin raise exception 'script_sha not given'; end $$;
\endif

select current_database() = 'bishnoi_control' as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '03-CENTRAL-IAM.sql must run on bishnoi_control'; end $$;
\endif

-- One runner at a time on this database (released when the session ends, also on error).
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

-- Ledger (append-only), created once.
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

select coalesce((select action = 'apply' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false) as applied,
       coalesce((select action = 'apply' and sha256 = :'script_sha' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false) as same_sha \gset
\if :same_sha
  \echo '03-CENTRAL-IAM: already applied with this exact file (checksum matches). Nothing to do.'
  select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
  \quit
\endif
\if :applied
  do $$ begin raise exception '03-CENTRAL-IAM was applied from a DIFFERENT file (checksum differs). Refusing. Roll back with 07 first, or investigate.'; end $$;
\endif

begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'iam') then
    raise exception 'schema iam already exists in bishnoi_control but the ledger has no live apply. Stop: run 01-CONTROL-PREFLIGHT.sql and decide.';
  end if;
  if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'company') then
    raise exception 'public.company not found: wrong database';
  end if;
end $$;

-- ===== BEGIN-DDL =====================================================================================
create schema iam;
comment on schema iam is 'Bishnoi One V2 central identity and access. Authentication only; authorization is company-local (schema authz). Made by 03-CENTRAL-IAM.sql.';

create table iam.schema_marker (version integer primary key, applied_at timestamptz not null default now());
insert into iam.schema_marker (version) values (1);

create table iam.identity (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null check (length(btrim(display_name)) between 1 and 120),
  status        text not null default 'active' check (status in ('active', 'merged', 'archived')),
  merged_into   uuid references iam.identity (id),
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz,
  updated_by    uuid,
  check ((status = 'merged') = (merged_into is not null)),
  check (merged_into is null or merged_into <> id)
);

-- status: 'staged' = migrated from a company database, NOT usable for sign-in until a separate,
-- approved activation (task 9). 'pending' = invited, no password yet.
create table iam.account (
  id                    uuid primary key default gen_random_uuid(),
  identity_id           uuid not null unique references iam.identity (id),
  primary_alias_id      uuid,
  password_hash         text,
  password_scheme       text not null default 'scrypt-v1' check (password_scheme ~ '^[a-z0-9]+-v[0-9]+$'),
  credential_version    integer not null default 1 check (credential_version >= 1),
  password_changed_at   timestamptz,
  must_change_password  boolean not null default false,
  password_pending      boolean not null default false,
  failed_logins         integer not null default 0 check (failed_logins >= 0),
  locked_until          timestamptz,
  status                text not null default 'pending' check (status in ('staged', 'pending', 'active', 'blocked', 'closed')),
  status_reason         text,
  status_changed_at     timestamptz,
  status_changed_by     uuid references iam.account (id),
  last_sign_in_at       timestamptz,
  created_at            timestamptz not null default now(),
  created_by            uuid references iam.account (id),
  updated_at            timestamptz,
  updated_by            uuid references iam.account (id),
  check (status = 'pending' or password_hash is not null),
  check (status in ('pending', 'active') or status_reason is not null),
  check (password_hash is null or password_hash ~ '^[a-z0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$')
);
alter table iam.identity add constraint identity_created_by_fk foreign key (created_by) references iam.account (id);
alter table iam.identity add constraint identity_updated_by_fk foreign key (updated_by) references iam.account (id);

-- Aliases. Legacy precedence is kept exactly (00 §3): in a company, a seat login whose holder is in
-- force today and active wins over an e-mail; the e-mail is used only when no such seat matches. So a
-- shadowed e-mail (fin1@2mginc.com vs seat fin1) may coexist with the seat alias; it is listed by
-- iam.login_alias_shadowed and recorded as a conflict, never silently removed.
create table iam.login_alias (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null check (kind in ('email', 'username', 'seat')),
  alias             text not null,
  account_id        uuid references iam.account (id),
  company_id        bigint references public.company (id),
  company_seat_id   bigint,
  verified_at       timestamptz,
  verification      text check (verification in ('legacy_backfill', 'email_code', 'admin_attested', 'company_seat')),
  valid_from        timestamptz not null default now(),
  valid_to          timestamptz,
  created_by        uuid references iam.account (id),
  ended_by          uuid references iam.account (id),
  end_reason        text,
  constraint login_alias_normalised check (alias = lower(btrim(alias)) and length(alias) between 1 and 254),
  constraint login_alias_shape check (
    (kind = 'email' and alias ~ '^[^@[:space:]]+@[^@[:space:]]+$') or
    (kind <> 'email' and alias !~ '[@[:space:]]')),
  constraint login_alias_scope    check ((kind = 'email') = (company_id is null)),
  constraint login_alias_owner    check ((kind = 'seat') = (account_id is null)),
  constraint login_alias_seat     check ((kind = 'seat') = (company_seat_id is not null)),
  constraint login_alias_verified check ((verified_at is null) = (verification is null)),
  constraint login_alias_period   check (valid_to is null or valid_to >= valid_from),
  constraint login_alias_id_account unique (id, account_id)
);
create unique index login_alias_email_live on iam.login_alias (alias) where kind = 'email' and valid_to is null;
create unique index login_alias_company_live on iam.login_alias (company_id, alias) where kind <> 'email' and valid_to is null;
create index login_alias_account on iam.login_alias (account_id) where valid_to is null;
create index login_alias_seat on iam.login_alias (company_id, company_seat_id) where kind = 'seat';

alter table iam.account add constraint account_primary_alias_fk
  foreign key (primary_alias_id, id) references iam.login_alias (id, account_id) deferrable initially deferred;

create function iam.account_primary_alias_is_email() returns trigger language plpgsql as $$
begin
  if new.primary_alias_id is not null and not exists (
       select 1 from iam.login_alias a
        where a.id = new.primary_alias_id and a.kind = 'email' and a.verified_at is not null and a.valid_to is null) then
    raise exception 'primary alias of account % must be a live, verified e-mail alias', new.id using errcode = '23514';
  end if;
  return new;
end $$;
create constraint trigger account_primary_alias_is_email after insert or update of primary_alias_id
  on iam.account deferrable initially deferred for each row execute function iam.account_primary_alias_is_email();

-- E-mail aliases that a seat alias of the domain's company takes precedence over (legacy behaviour).
create view iam.login_alias_shadowed as
  select e.id as email_alias_id, e.account_id, e.alias as email, s.id as seat_alias_id, s.company_id, s.company_seat_id
    from iam.login_alias e
    join public.company c on c.login_domain = split_part(e.alias, '@', 2)
    join iam.login_alias s on s.company_id = c.id and s.kind = 'seat' and s.valid_to is null
                          and s.alias = split_part(e.alias, '@', 1)
   where e.kind = 'email' and e.valid_to is null;

create table iam.account_link_request (
  id                    uuid primary key default gen_random_uuid(),
  kind                  text not null check (kind in ('cross_company_link', 'merge_accounts')),
  requested_by          uuid not null references iam.account (id),
  company_id            bigint references public.company (id),
  company_person_id     bigint,
  target_account_id     uuid references iam.account (id),
  claimed_login         text not null check (claimed_login = lower(btrim(claimed_login))),
  status                text not null default 'pending' check (status in ('pending', 'proven', 'approved', 'applied', 'rejected', 'expired', 'cancelled')),
  requester_proven_at   timestamptz not null,
  target_proof_method   text check (target_proof_method in ('legacy_password', 'email_code')),
  target_proven_at      timestamptz,
  code_hash             text,
  code_expires_at       timestamptz,
  attempts              integer not null default 0 check (attempts between 0 and 10),
  approved_by           uuid references iam.account (id),
  approved_at           timestamptz,
  decided_reason        text,
  expires_at            timestamptz not null,
  created_at            timestamptz not null default now(),
  applied_at            timestamptz,
  check ((kind = 'cross_company_link') = (company_id is not null and company_person_id is not null and target_account_id is null)),
  check ((kind = 'merge_accounts') = (target_account_id is not null and company_id is null)),
  check (target_account_id is null or target_account_id <> requested_by),
  check ((target_proven_at is null) = (target_proof_method is null)),
  check (status not in ('proven', 'approved', 'applied') or target_proven_at is not null),
  check (status not in ('approved', 'applied') or (approved_by is not null and approved_at is not null)),
  check (approved_by is null or approved_by <> requested_by),
  check ((status = 'applied') = (applied_at is not null)),
  check (status not in ('rejected', 'cancelled') or decided_reason is not null),
  check (expires_at > created_at)
);
create unique index account_link_request_open_person on iam.account_link_request (company_id, company_person_id) where status in ('pending', 'proven', 'approved');
create unique index account_link_request_open_merge on iam.account_link_request (requested_by, target_account_id) where status in ('pending', 'proven', 'approved');
create index account_link_request_requester on iam.account_link_request (requested_by, created_at desc);

-- Membership status is separate from account status and from employment (HR). A person inactive in
-- the legacy database is migrated as 'suspended' (restriction kept, reversible), never 'active'.
create table iam.company_membership (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references iam.account (id),
  company_id          bigint not null references public.company (id),
  company_person_id   bigint not null check (company_person_id > 0),
  status              text not null default 'active' check (status in ('invited', 'active', 'suspended', 'ended')),
  status_reason       text,
  source              text not null check (source in ('legacy_backfill', 'company_created', 'company_invite', 'verified_link')),
  link_request_id     uuid references iam.account_link_request (id),
  started_at          timestamptz not null default now(),
  ended_at            timestamptz,
  created_by          uuid references iam.account (id),
  updated_at          timestamptz,
  updated_by          uuid references iam.account (id),
  check ((status = 'ended') = (ended_at is not null)),
  check (status in ('invited', 'active') or status_reason is not null),
  check ((source = 'verified_link') = (link_request_id is not null)),
  check (ended_at is null or ended_at >= started_at),
  constraint company_membership_identity unique (id, account_id, company_id)
);
create unique index company_membership_account_company on iam.company_membership (account_id, company_id) where status <> 'ended';
create unique index company_membership_person on iam.company_membership (company_id, company_person_id) where status <> 'ended';
create index company_membership_company on iam.company_membership (company_id, status);

create table iam.session (
  id                    uuid primary key default gen_random_uuid(),
  token_hash            text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  account_id            uuid not null references iam.account (id),
  credential_version    integer not null,
  auth_method           text not null check (auth_method in ('password', 'password+totp', 'password+recovery', 'legacy_bridge')),
  mfa_verified_at       timestamptz,
  active_company_id     bigint references public.company (id),
  active_membership_id  uuid,
  created_at            timestamptz not null default now(),
  last_seen_at          timestamptz not null default now(),
  expires_at            timestamptz not null,
  absolute_expires_at   timestamptz not null,
  revoked_at            timestamptz,
  revoked_reason        text check (revoked_reason in ('sign_out', 'password_changed', 'admin', 'account_blocked', 'membership_ended', 'expired_cleanup', 'security')),
  revoked_by            uuid references iam.account (id),
  ip_hash               text,
  user_agent            text check (length(user_agent) <= 400),
  check ((active_company_id is null) = (active_membership_id is null)),
  check (expires_at <= absolute_expires_at and absolute_expires_at > created_at),
  check ((revoked_at is null) = (revoked_reason is null)),
  check (auth_method not in ('password+totp', 'password+recovery') or mfa_verified_at is not null),
  constraint session_membership_fk foreign key (active_membership_id, account_id, active_company_id)
    references iam.company_membership (id, account_id, company_id)
);
create index session_account_live on iam.session (account_id) where revoked_at is null;
create index session_expiry on iam.session (absolute_expires_at) where revoked_at is null;

-- No session for an account that is not active, or into a membership that is not active (task 9:
-- migrated accounts stay unusable until an approved activation).
create function iam.session_requires_active() returns trigger language plpgsql as $$
begin
  if (select status from iam.account where id = new.account_id) is distinct from 'active' then
    raise exception 'account % is not active', new.account_id using errcode = '42501';
  end if;
  if new.active_membership_id is not null
     and (select status from iam.company_membership where id = new.active_membership_id) is distinct from 'active' then
    raise exception 'membership % is not active', new.active_membership_id using errcode = '42501';
  end if;
  return new;
end $$;
create trigger session_requires_active before insert or update of account_id, active_membership_id on iam.session
  for each row execute function iam.session_requires_active();

create table iam.sign_in_ticket (
  token_hash          text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  account_id          uuid not null references iam.account (id),
  credential_version  integer not null,
  company_id          bigint references public.company (id),
  workspace           text,
  created_at          timestamptz not null default now(),
  expires_at          timestamptz not null,
  spent_at            timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '15 minutes')
);
create index sign_in_ticket_account on iam.sign_in_ticket (account_id);

create table iam.mfa (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references iam.account (id),
  kind            text not null default 'totp' check (kind in ('totp')),
  status          text not null default 'pending' check (status in ('pending', 'active', 'disabled')),
  secret_sealed   text not null,
  binding         text not null check (binding ~ '^(account:[0-9a-f-]{36}|legacy:[1-9][0-9]{5}:[1-9][0-9]*)$'),
  pending_since   timestamptz,
  confirmed_at    timestamptz,
  last_step       bigint,
  failed          integer not null default 0 check (failed >= 0),
  locked_until    timestamptz,
  disabled_at     timestamptz,
  disabled_by     uuid references iam.account (id),
  created_at      timestamptz not null default now(),
  check ((status = 'active') = (confirmed_at is not null and disabled_at is null)),
  check ((status = 'disabled') = (disabled_at is not null))
);
create unique index mfa_one_live on iam.mfa (account_id) where status in ('pending', 'active');
create table iam.mfa_recovery_code (
  id          bigint generated always as identity primary key,
  mfa_id      uuid not null references iam.mfa (id),
  code_hash   text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  used_at     timestamptz,
  unique (mfa_id, code_hash)
);

create table iam.account_event (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  account_id    uuid references iam.account (id),
  actor_id      uuid references iam.account (id),
  company_id    bigint references public.company (id),
  session_id    uuid references iam.session (id),
  kind          text not null check (kind ~ '^[a-z_]+(\.[a-z_]+)+$'),
  detail        jsonb not null default '{}'::jsonb,
  ip_hash       text
);
create index account_event_account on iam.account_event (account_id, at desc);
create index account_event_company on iam.account_event (company_id, at desc);
create function iam.refuse_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_schema || '.' || tg_table_name using errcode = '42501';
end $$;
create trigger account_event_append_only before update or delete on iam.account_event
  for each row execute function iam.refuse_change();
create trigger account_event_no_truncate before truncate on iam.account_event
  for each statement execute function iam.refuse_change();

create table iam.migration_run (
  id            uuid primary key default gen_random_uuid(),
  company_id    bigint references public.company (id),
  mode          text not null check (mode in ('dry_run', 'apply', 'reconcile')),
  status        text not null default 'running' check (status in ('running', 'done', 'failed')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  counts        jsonb not null default '{}'::jsonb,
  error         text,
  check ((status = 'running') = (finished_at is null))
);
create table iam.credential_migration_conflict (
  id                        bigint generated always as identity primary key,
  first_run_id              uuid not null references iam.migration_run (id),
  last_seen_run_id          uuid not null references iam.migration_run (id),
  company_id                bigint not null references public.company (id),
  company_person_id         bigint,
  kind                      text not null check (kind in (
                              'alias_email_seat_shadow', 'alias_email_duplicate', 'alias_username_duplicate',
                              'email_in_several_companies', 'email_not_normalised', 'no_email', 'no_password',
                              'password_pending', 'mfa_unreadable', 'person_inactive_with_sessions',
                              'seat_multiple_holders', 'staging_iam_mismatch')),
  alias                     text,
  other_company_id          bigint references public.company (id),
  other_company_person_id   bigint,
  detail                    jsonb not null default '{}'::jsonb,
  status                    text not null default 'open' check (status in ('open', 'resolved', 'waived')),
  resolution                text,
  resolved_by               uuid references iam.account (id),
  resolved_at               timestamptz,
  detected_at               timestamptz not null default now(),
  check ((status = 'open') = (resolved_at is null)),
  check (status = 'open' or (resolution is not null and resolved_by is not null))
);
create unique index credential_migration_conflict_once on iam.credential_migration_conflict
  (kind, company_id, coalesce(company_person_id, 0), coalesce(alias, ''), coalesce(other_company_id, 0), coalesce(other_company_person_id, 0));
create index credential_migration_conflict_open on iam.credential_migration_conflict (company_id) where status = 'open';

-- Which sign-in path each company uses. No trigger on public.company (control-panel writes stay exactly
-- as they are); a company without a row is treated as 'legacy' by the application, and reconciliation
-- adds the row.
create table iam.company_auth_state (
  company_id    bigint primary key references public.company (id),
  auth_source   text not null default 'legacy' check (auth_source in ('legacy', 'shadow', 'central')),
  require_mfa   boolean not null default false,
  changed_at    timestamptz not null default now(),
  changed_by    uuid references iam.account (id),
  reason        text
);
insert into iam.company_auth_state (company_id, auth_source, reason)
  select id, 'legacy', 'created by 03-CENTRAL-IAM.sql' from public.company
  on conflict (company_id) do nothing;

create view iam.account_now as
  select a.id as account_id, a.identity_id, i.display_name, a.status as account_status,
         e.alias as primary_email, a.must_change_password, a.password_pending,
         (a.locked_until is not null and a.locked_until > now()) as locked,
         exists (select 1 from iam.mfa m where m.account_id = a.id and m.status = 'active') as mfa_on
    from iam.account a
    join iam.identity i on i.id = a.identity_id
    left join iam.login_alias e on e.id = a.primary_alias_id;
create view iam.membership_now as
  select m.id as membership_id, m.account_id, m.company_id, c.org_id, c.code, m.company_person_id, m.status
    from iam.company_membership m join public.company c on c.id = m.company_id
   where m.status <> 'ended';
-- ===== END-DDL =======================================================================================

insert into v2_migration.ledger (name, action, sha256) values ('03-CENTRAL-IAM', 'apply', :'script_sha');
commit;

select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '03-CENTRAL-IAM: applied. Next: 06-POST-MIGRATION-VALIDATION.sql with -v target=control.'
