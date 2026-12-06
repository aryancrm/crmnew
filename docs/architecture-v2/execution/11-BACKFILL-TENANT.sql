-- =====================================================================================================
-- 11-BACKFILL-TENANT.sql · Bishnoi One V2 phase 2 (identity backfill support) · target: EACH company DB
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d <company db> -f 11-BACKFILL-TENANT.sql
--
-- Requires authz (the app's migration 0192, or the superseded 04-TENANT-AUTHZ). Adds v2_migration.iam_link_provenance: which backfill run wrote which
-- authz.identity_link row (ids and a one-way digest only). Durable: NOT removed by 08-TENANT-ROLLBACK.
-- Touches nothing in public, authz or the experimental schema iam. Lock, checksum, one transaction.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\if :{?script_sha}
\else
  \echo 'ERROR: run with -v script_sha=$(sha256sum 11-BACKFILL-TENANT.sql | cut -d" " -f1)'
  do $$ begin raise exception 'script_sha not given'; end $$;
\endif
select exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'person')
   and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'control_person') as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '11-BACKFILL-TENANT.sql must run on a company database'; end $$;
\endif
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

-- Since 5 Dec 2026 the app's migration 0192 makes authz (marker version 2) and execution/04 is
-- superseded: the ledger is made here when 04 never ran, and either way of making authz is ready.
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
select coalesce((select action = 'apply' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false)
         or exists (select 1 from pg_tables where schemaname = 'authz' and tablename = 'schema_marker')
            and exists (select 1 from authz.schema_marker where version = 2) as authz_applied,
       coalesce((select action = 'apply' and sha256 <> :'script_sha' from v2_migration.ledger where name = '11-BACKFILL-TENANT' order by id desc limit 1), false) as other_sha \gset
\if :authz_applied
\else
  do $$ begin raise exception 'authz is not there: start the app on this database (migration 0192)'; end $$;
\endif
\if :other_sha
  do $$ begin raise exception '11-BACKFILL-TENANT was applied from a DIFFERENT file (checksum differs). Refusing.'; end $$;
\endif

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ===== BEGIN-DDL =====================================================================================
create table if not exists v2_migration.iam_link_provenance (
  run_id          uuid not null,
  person_id       bigint not null,
  membership_id   uuid not null,
  account_id      uuid not null,
  source_digest   text not null check (source_digest ~ '^[0-9a-f]{64}$'),
  created_at      timestamptz not null default now(),
  removed_at      timestamptz,
  removed_by_run  uuid,
  primary key (run_id, person_id),
  check ((removed_at is null) = (removed_by_run is null))
);
create index if not exists iam_link_provenance_live on v2_migration.iam_link_provenance (person_id) where removed_at is null;
create or replace function v2_migration.keep_evidence() returns trigger language plpgsql as $$
begin raise exception '% keeps evidence: rows are never deleted', tg_table_schema || '.' || tg_table_name using errcode = '42501'; end $$;
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'iam_link_provenance_keep') then
    create trigger iam_link_provenance_keep before delete on v2_migration.iam_link_provenance
      for each row execute function v2_migration.keep_evidence();
    create trigger iam_link_provenance_keep_all before truncate on v2_migration.iam_link_provenance
      for each statement execute function v2_migration.keep_evidence();
  end if;
end $$;
-- ===== END-DDL =======================================================================================

insert into v2_migration.ledger (name, action, sha256) values ('11-BACKFILL-TENANT', 'apply', :'script_sha');
commit;
select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '11-BACKFILL-TENANT: applied.'
