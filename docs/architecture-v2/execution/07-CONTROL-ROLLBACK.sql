-- =====================================================================================================
-- 07-CONTROL-ROLLBACK.sql · removes what 03-CENTRAL-IAM.sql created · target: bishnoi_control
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d bishnoi_control -f 07-CONTROL-ROLLBACK.sql
--
-- Refuses unless: the ledger's last action for 03 is 'apply'; iam.schema_marker exists; schema iam holds
-- NO identity, account, alias, membership, session, MFA, link request or conflict rows (this package
-- creates none; if a later phase has written data, that phase's own rollback must run first); nothing
-- outside schema iam depends on it. Then drops schema iam in one transaction and records 'rollback' in
-- the ledger (the ledger itself stays, append-only). public.company, control_person, control_session,
-- control_event and schema_migration are never touched.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\if :{?script_sha}
\else
  do $$ begin raise exception 'run with -v script_sha=<sha256 of 07-CONTROL-ROLLBACK.sql>'; end $$;
\endif
select current_database() = 'bishnoi_control' as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '07-CONTROL-ROLLBACK.sql must run on bishnoi_control'; end $$;
\endif
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
declare
  rows_left bigint;
  outside text;
begin
  if not exists (select 1 from pg_namespace where nspname = 'v2_migration') then
    raise exception 'nothing to roll back: no ledger in this database';
  end if;
  if coalesce((select action from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), '') <> 'apply' then
    raise exception 'nothing to roll back: the ledger has no live apply of 03-CENTRAL-IAM';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and c.relname = 'schema_marker') then
    raise exception 'schema iam has no schema_marker: it was not made by 03. Refusing.';
  end if;
  select (select count(*) from iam.identity) + (select count(*) from iam.account) + (select count(*) from iam.login_alias)
       + (select count(*) from iam.company_membership) + (select count(*) from iam.session) + (select count(*) from iam.mfa)
       + (select count(*) from iam.account_link_request) + (select count(*) from iam.credential_migration_conflict)
       + (select count(*) from iam.account_event)
    into rows_left;
  if rows_left > 0 then
    raise exception 'schema iam holds % rows of identity data; roll back the phase that wrote them first', rows_left;
  end if;
  select string_agg(distinct dn.nspname || '.' || dc.relname, ', ') into outside
    from pg_depend d
    join pg_class dc on dc.oid = d.objid join pg_namespace dn on dn.oid = dc.relnamespace
    join pg_class rc on rc.oid = d.refobjid join pg_namespace rn on rn.oid = rc.relnamespace
   where rn.nspname = 'iam' and dn.nspname not in ('iam', 'pg_toast');
  if outside is not null then
    raise exception 'objects outside iam depend on it: %', outside;
  end if;
end $$;

drop schema iam cascade;
insert into v2_migration.ledger (name, action, sha256) values ('03-CENTRAL-IAM', 'rollback', :'script_sha');
commit;

select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '07-CONTROL-ROLLBACK: schema iam removed. Validate with 06 -v target=control -v state=rolled_back.'
