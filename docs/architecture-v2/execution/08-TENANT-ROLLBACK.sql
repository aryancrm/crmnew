-- =====================================================================================================
-- 08-TENANT-ROLLBACK.sql · removes what 04-TENANT-AUTHZ.sql created · target: EACH company database
--   psql -v ON_ERROR_STOP=1 -v script_sha=<sha256 of this file> -d <company db> -f 08-TENANT-ROLLBACK.sql
--
-- Refuses unless: the ledger's last action for 04 is 'apply'; authz.schema_marker exists; no identity
-- links and no outbox rows exist (a later phase must roll back first); grants are still exactly the
-- backfill (one live grant per person = person.role, nothing ended, nothing granted by an Admin), so
-- no information is lost; nothing outside authz depends on it. Drops schema authz in one transaction.
-- The experimental schema iam and everything in public are never touched.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\if :{?script_sha}
\else
  do $$ begin raise exception 'run with -v script_sha=<sha256 of 08-TENANT-ROLLBACK.sql>'; end $$;
\endif
select exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'person')
   and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'control_person') as right_db \gset
\if :right_db
\else
  do $$ begin raise exception '08-TENANT-ROLLBACK.sql must run on a company database'; end $$;
\endif
select pg_advisory_lock(hashtextextended('bishnoi-v2-iam-migration', 0)) is not null as locked \gset

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
declare
  outside text;
begin
  if not exists (select 1 from pg_namespace where nspname = 'v2_migration') then
    raise exception 'nothing to roll back: no ledger in this database';
  end if;
  if coalesce((select action from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), '') <> 'apply' then
    raise exception 'nothing to roll back: the ledger has no live apply of 04-TENANT-AUTHZ';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'authz' and c.relname = 'schema_marker') then
    raise exception 'schema authz has no schema_marker: it was not made by 04. Refusing.';
  end if;
  if exists (select 1 from authz.identity_link) or exists (select 1 from authz.outbox) then
    raise exception 'authz holds identity links or outbox rows; roll back the phase that wrote them first';
  end if;
  if exists (select 1 from authz.account_role where ended_at is not null or source = 'admin')
     or exists (select 1 from authz.role_conflict)
     or exists (select 1 from public.person p where not exists (
                  select 1 from authz.account_role a where a.person_id = p.id and a.role = p.role and a.ended_at is null)) then
    raise exception 'authz holds grants or rules that are not the plain backfill; export and review before rolling back';
  end if;
  select string_agg(distinct dn.nspname || '.' || dc.relname, ', ') into outside
    from pg_depend d
    join pg_class dc on dc.oid = d.objid join pg_namespace dn on dn.oid = dc.relnamespace
    join pg_class rc on rc.oid = d.refobjid join pg_namespace rn on rn.oid = rc.relnamespace
   where rn.nspname = 'authz' and dn.nspname not in ('authz', 'pg_toast');
  if outside is not null then
    raise exception 'objects outside authz depend on it: %', outside;
  end if;
end $$;

drop schema authz cascade;
insert into v2_migration.ledger (name, action, sha256) values ('04-TENANT-AUTHZ', 'rollback', :'script_sha');
commit;

select pg_advisory_unlock(hashtextextended('bishnoi-v2-iam-migration', 0)) as unlocked \gset
\echo '08-TENANT-ROLLBACK: schema authz removed. Validate with 06 -v target=tenant -v state=rolled_back.'
