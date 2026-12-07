-- =====================================================================================================
-- 01-CONTROL-PREFLIGHT.sql · READ-ONLY · target: bishnoi_control
--   psql -v ON_ERROR_STOP=1 -d bishnoi_control -f 01-CONTROL-PREFLIGHT.sql
-- Runs inside a READ ONLY transaction. Prints a GO/NO-GO table and fingerprints (lines "pre_*=…")
-- that 06-POST-MIGRATION-VALIDATION.sql compares against. Exits non-zero on NO-GO.
-- Never prints password hashes, tokens or e-mails (hashes are digested inside the database).
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
begin transaction read only;
set local statement_timeout = '30s';

\echo '== Server'
select current_database() as db, current_setting('server_version') as version, current_user as role,
       current_setting('TimeZone') as timezone;

\echo '== Registry'
select id, org_id, code, login_domain, database is null as is_home, paused_at is not null as paused from public.company order by id;

\echo '== Checks'
with checks(n, check_name, ok, detail) as (values
  (1, 'database is bishnoi_control', current_database() = 'bishnoi_control', current_database()),
  (2, 'PostgreSQL >= 13', current_setting('server_version_num')::int >= 130000, current_setting('server_version')),
  (3, 'gen_random_uuid available', exists (select 1 from pg_proc where proname = 'gen_random_uuid'), ''),
  (4, 'hashtextextended available', exists (select 1 from pg_proc where proname = 'hashtextextended'), ''),
  (5, 'schema iam absent (or applied by 03)',
      not exists (select 1 from pg_namespace where nspname = 'iam')
      or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and c.relname = 'schema_marker'),
      coalesce((select string_agg(relname, ',' order by relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and relkind = 'r'), 'none')),
  (6, 'exactly one home company', (select count(*) = 1 from public.company where database is null), (select count(*)::text from public.company where database is null)),
  (7, 'login domains lower-case', not exists (select 1 from public.company where login_domain <> lower(login_domain)), ''),
  (8, 'role may create schemas', has_database_privilege(current_user, current_database(), 'CREATE'), current_user),
  (9, 'control-panel tables present', (select count(*) = 3 from pg_tables where schemaname = 'public' and tablename in ('control_person', 'control_session', 'control_event')), '')
)
select check_name, case when ok then 'GO' else 'NO-GO' end as result, detail from checks order by n;

select bool_and(ok) as all_go from (values
  (current_database() = 'bishnoi_control'),
  (current_setting('server_version_num')::int >= 130000),
  (exists (select 1 from pg_proc where proname = 'gen_random_uuid')),
  (exists (select 1 from pg_proc where proname = 'hashtextextended')),
  (not exists (select 1 from pg_namespace where nspname = 'iam')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and c.relname = 'schema_marker')),
  ((select count(*) = 1 from public.company where database is null)),
  (not exists (select 1 from public.company where login_domain <> lower(login_domain))),
  (has_database_privilege(current_user, current_database(), 'CREATE')),
  ((select count(*) = 3 from pg_tables where schemaname = 'public' and tablename in ('control_person', 'control_session', 'control_event')))
) v(ok) \gset

\echo '== Fingerprints (keep these lines; 06 compares them)'
\pset tuples_only on
\pset format unaligned
select 'pre_public_fp=' || md5(string_agg(x, '|' order by x)) from (
  select 'c:' || c.table_name || '.' || c.column_name || ':' || c.data_type || ':' || c.is_nullable || ':' || coalesce(c.column_default, '') as x
    from information_schema.columns c where c.table_schema = 'public'
  union all select 'k:' || conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'i:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
  union all select 't:' || tgrelid::regclass::text || '.' || tgname || ':' || tgenabled::text from pg_trigger
    where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
) s;
select 'pre_control_auth_fp=' || md5(
  coalesce((select string_agg(id || ':' || login_id || ':' || active || ':' || md5(password_hash) || ':' || coalesce(md5(totp_sealed), '-') || ':' || failed_tries || ':' || coalesce(locked_until::text, '-'), ',' order by id) from public.control_person), '') || '#' ||
  coalesce((select string_agg(id || ':' || person_id || ':' || token_hash || ':' || expires_at, ',' order by id) from public.control_session), '') || '#' ||
  coalesce((select string_agg(id || ':' || org_id || ':' || code || ':' || login_domain || ':' || coalesce(database, '-') || ':' || coalesce(paused_at::text, '-'), ',' order by id) from public.company), ''));
\pset tuples_only off
\pset format aligned

rollback;
\if :all_go
  \echo 'CONTROL PREFLIGHT: GO'
\else
  \echo 'CONTROL PREFLIGHT: NO-GO (see the Checks table)'
  do $$ begin raise exception 'control preflight NO-GO'; end $$;
\endif
