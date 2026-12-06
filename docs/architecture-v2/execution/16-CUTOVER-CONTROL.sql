-- =====================================================================================================
-- 16-CUTOVER-CONTROL.sql · Bishnoi One V2 phase E (central sign-in cut-over) · target: bishnoi_control
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d bishnoi_control -f 16-CUTOVER-CONTROL.sql
--
-- Requires 03-CENTRAL-IAM and 10-BACKFILL-CONTROL applied. Adds, in v2_migration (durable: outlives a
-- rollback of iam, docs/architecture-v2/16 §3, D4):
--   iam_shadow_event   per sign-in in shadow mode: who legacy reached, who the central data reaches, the
--                      outcomes and a reason code for a difference. Ids and a one-way digest only: never
--                      the typed string, a password, a hash, a code or an address in clear.
-- Re-runnable; lock, checksum and one transaction as in 03 and 10.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\if :{?script_sha}
\else
  \echo 'ERROR: run with -v script_sha=$(sha256sum 16-CUTOVER-CONTROL.sql | cut -d" " -f1)'
  do $$ begin raise exception 'script_sha not given'; end $$;
\endif
select current_database() = 'bishnoi_control' as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '16-CUTOVER-CONTROL.sql must run on bishnoi_control'; end $$;
\endif
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset
select coalesce((select action = 'apply' from v2_migration.ledger where name = '10-BACKFILL-CONTROL' order by id desc limit 1), false) as ready \gset
\if :ready
\else
  do $$ begin raise exception '10-BACKFILL-CONTROL is not applied (ledger): apply 03 and 10 first'; end $$;
\endif

begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- ===== BEGIN-DDL =====================================================================================
create table if not exists v2_migration.iam_shadow_event (
  id               bigint generated always as identity primary key,
  at               timestamptz not null default now(),
  company_id       bigint not null,
  typed_digest     text not null check (typed_digest ~ '^[0-9a-f]{16}$'),
  legacy_person    bigint,
  legacy_outcome   text not null check (legacy_outcome in ('signed_in', 'wrong_login', 'password_pending', 'refused')),
  central_person   bigint,
  same             boolean not null,
  reason           text check (reason ~ '^[a-z_]+$')
);
create index if not exists iam_shadow_event_company on v2_migration.iam_shadow_event (company_id, at desc);
-- ===== END-DDL =======================================================================================

insert into v2_migration.ledger (name, action, sha256) values ('16-CUTOVER-CONTROL', 'apply', :'script_sha');
commit;
select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '16-CUTOVER-CONTROL: applied.'
