-- =====================================================================================================
-- 10-BACKFILL-CONTROL.sql · Bishnoi One V2 phase 2 (identity backfill support) · target: bishnoi_control
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d bishnoi_control -f 10-BACKFILL-CONTROL.sql
--
-- Requires 03-CENTRAL-IAM applied. Adds, without touching schema public or the control panel:
--   in v2_migration (durable: NOT removed by 07-CONTROL-ROLLBACK, so evidence outlives a rollback):
--     environment            the allow-list a backfill apply checks; this script inserts NO row
--     iam_run                run-level evidence of every apply, reconcile and rollback (sanitised)
--     iam_provenance         which run created which central row (ids only)
--     iam_activation_block   people who may not be activated until a person decides
--     iam_reconcile_record   what reconciliation found and did
--   in iam (removable, made again here after a 07/03 cycle):
--     migration_run_one_live one running apply per company at a time
--     account_activation_guard  refuses status 'active' while an activation block is open
-- Re-runnable: the same file again repairs what a 07/03 cycle removed and records 'apply' again; a
-- different file while applied is refused. Lock, checksum and one transaction as in 03.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\if :{?script_sha}
\else
  \echo 'ERROR: run with -v script_sha=$(sha256sum 10-BACKFILL-CONTROL.sql | cut -d" " -f1)'
  do $$ begin raise exception 'script_sha not given'; end $$;
\endif
select current_database() = 'bishnoi_control' as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '10-BACKFILL-CONTROL.sql must run on bishnoi_control'; end $$;
\endif
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

select exists (select 1 from pg_namespace where nspname = 'v2_migration') as has_ledger \gset
\if :has_ledger
\else
  do $$ begin raise exception '03-CENTRAL-IAM has not been applied here (no ledger)'; end $$;
\endif
select coalesce((select action = 'apply' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false) as iam_applied,
       coalesce((select action = 'apply' and sha256 <> :'script_sha' from v2_migration.ledger where name = '10-BACKFILL-CONTROL' order by id desc limit 1), false) as other_sha \gset
\if :iam_applied
\else
  do $$ begin raise exception '03-CENTRAL-IAM is not applied (ledger): apply it first'; end $$;
\endif
\if :other_sha
  do $$ begin raise exception '10-BACKFILL-CONTROL was applied from a DIFFERENT file (checksum differs). Refusing.'; end $$;
\endif

begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- ===== BEGIN-DDL =====================================================================================
create table if not exists v2_migration.environment (
  label                 text primary key check (label ~ '^(v2iam-rehearsal|local-disposable|test-[a-z0-9-]{1,40})$'),
  disposable            boolean not null check (disposable),
  iam_backfill_allowed  boolean not null default false,
  recorded_at           timestamptz not null default now(),
  recorded_by           text not null default current_user,
  note                  text
);
comment on table v2_migration.environment is 'Allow-list for the identity backfill: a row exists ONLY in a disposable database, inserted by hand by the operator (00-EXECUTION-GUIDE / 14-BACKFILL-GUIDE). Never shipped with data.';

create table if not exists v2_migration.iam_run (
  id             uuid primary key,
  kind           text not null check (kind in ('apply', 'reconcile', 'rollback')),
  company_id     bigint not null,
  org_id         text not null check (org_id ~ '^[1-9][0-9]{5}$'),
  target_run_id  uuid,
  status         text not null default 'running' check (status in ('running', 'done', 'failed', 'rolling_back', 'rolled_back')),
  environment    text not null,
  plan_digest    text check (plan_digest ~ '^[0-9a-f]{64}$'),
  code_version   text,
  operator       text not null default current_user,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  counts         jsonb not null default '{}'::jsonb,
  error          text check (length(error) <= 2000),
  check ((kind = 'rollback') = (target_run_id is not null))
);
create index if not exists iam_run_company on v2_migration.iam_run (company_id, started_at desc);

create table if not exists v2_migration.iam_provenance (
  run_id             uuid not null,
  entity             text not null check (entity in ('identity', 'account', 'login_alias', 'company_membership', 'mfa', 'mfa_recovery_code')),
  entity_key         text not null,
  company_id         bigint not null,
  company_person_id  bigint,
  source_digest      text check (source_digest ~ '^[0-9a-f]{64}$'),
  created_at         timestamptz not null default now(),
  removed_at         timestamptz,
  removed_by_run     uuid,
  primary key (run_id, entity, entity_key),
  check ((removed_at is null) = (removed_by_run is null))
);
create index if not exists iam_provenance_entity on v2_migration.iam_provenance (entity, entity_key) where removed_at is null;
create index if not exists iam_provenance_person on v2_migration.iam_provenance (company_id, company_person_id) where removed_at is null;

create table if not exists v2_migration.iam_activation_block (
  id                 bigint generated always as identity primary key,
  company_id         bigint not null,
  company_person_id  bigint not null,
  reason             text not null check (reason in ('alias_email_seat_shadow', 'email_in_several_companies', 'email_not_normalised',
                                                     'mfa_unreadable', 'seat_multiple_holders', 'source_changed', 'alias_taken')),
  run_id             uuid not null,
  detail             jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  cleared_at         timestamptz,
  cleared_by         text,
  clear_reason       text,
  check ((cleared_at is null) = (cleared_by is null) and (cleared_at is null) = (clear_reason is null))
);
create unique index if not exists iam_activation_block_open on v2_migration.iam_activation_block (company_id, company_person_id, reason) where cleared_at is null;

create table if not exists v2_migration.iam_reconcile_record (
  id                 bigint generated always as identity primary key,
  run_id             uuid not null,
  company_id         bigint not null,
  check_name         text not null check (check_name ~ '^R[0-9]+$'),
  company_person_id  bigint,
  outcome            text not null check (outcome in ('ok', 'completed', 'reported', 'blocked')),
  detail             jsonb not null default '{}'::jsonb,
  at                 timestamptz not null default now()
);
create index if not exists iam_reconcile_record_run on v2_migration.iam_reconcile_record (run_id);

-- Durable evidence is append-mostly: nothing in it may be deleted or truncated.
create or replace function v2_migration.keep_evidence() returns trigger language plpgsql as $$
begin raise exception '% keeps evidence: rows are never deleted', tg_table_schema || '.' || tg_table_name using errcode = '42501'; end $$;
do $$
declare t text;
begin
  foreach t in array array['iam_run', 'iam_provenance', 'iam_activation_block', 'iam_reconcile_record'] loop
    if not exists (select 1 from pg_trigger where tgname = t || '_keep' and tgrelid = ('v2_migration.' || t)::regclass) then
      execute format('create trigger %I before delete on v2_migration.%I for each row execute function v2_migration.keep_evidence()', t || '_keep', t);
      execute format('create trigger %I before truncate on v2_migration.%I for each statement execute function v2_migration.keep_evidence()', t || '_keep_all', t);
    end if;
  end loop;
end $$;

-- In iam: one running apply per company; no activation while a block is open.
create unique index if not exists migration_run_one_live on iam.migration_run (company_id) where status = 'running' and mode = 'apply';

create or replace function iam.account_activation_guard() returns trigger language plpgsql as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') and exists (
       select 1 from iam.company_membership m
         join v2_migration.iam_activation_block b on b.company_id = m.company_id and b.company_person_id = m.company_person_id
        where m.account_id = new.id and m.status <> 'ended' and b.cleared_at is null) then
    raise exception 'account % has open activation blocks (v2_migration.iam_activation_block)', new.id using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists account_activation_guard on iam.account;
create trigger account_activation_guard before insert or update of status on iam.account
  for each row execute function iam.account_activation_guard();
-- ===== END-DDL =======================================================================================

insert into v2_migration.ledger (name, action, sha256) values ('10-BACKFILL-CONTROL', 'apply', :'script_sha');
commit;
select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '10-BACKFILL-CONTROL: applied.'
