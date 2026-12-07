-- =====================================================================================================
-- 02-TENANT-PREFLIGHT.sql · READ-ONLY · target: EACH company database
--   psql -v ON_ERROR_STOP=1 -v dom=<company login_domain from bishnoi_control> -d <company db> -f 02-TENANT-PREFLIGHT.sql
--   (staging: bishnoi_staging -v dom=2mginc.com ; co_749607 -v dom=getmeds.ph)
-- READ ONLY transaction. Prints GO/NO-GO, warnings, the seat-vs-e-mail collisions (expected: fin1 on
-- 2MG), and fingerprints "pre_*=…" for 06. Exits non-zero on NO-GO. No e-mails, hashes or names shown.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?dom}
\else
  do $$ begin raise exception 'run with -v dom=<login domain>'; end $$;
\endif
begin transaction read only;
set local statement_timeout = '30s';

\echo '== Server and database'
select current_database() as db, current_setting('server_version') as version, :'dom' as login_domain,
       (now() at time zone 'Asia/Manila')::date as manila_today;

\echo '== People (counts only)'
select count(*) as persons,
       count(*) filter (where active) as active,
       count(*) filter (where not active) as inactive,
       count(*) filter (where email is null) as no_email,
       count(*) filter (where email is not null and email <> lower(btrim(email))) as email_not_normalised,
       count(*) filter (where password_hash is null or password_hash = '') as no_password,
       count(*) filter (where password_hash !~ '^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$') as unknown_hash_format,
       count(*) filter (where password_pending) as password_pending,
       count(*) filter (where must_change_password) as must_change,
       count(*) filter (where locked_until > now()) as locked_now,
       (select count(*) from public.person_two_step where on_at is not null) as two_step_on
  from public.person;

\echo '== Seat logins'
select count(*) filter (where login is not null) as seats_with_login,
       count(*) filter (where login is not null and active) as active_seats_with_login,
       count(*) filter (where login is not null and login <> lower(btrim(login))) as login_not_normalised
  from public.seat;

\echo '== Seat logins that shadow an e-mail of this company (legacy: the seat holder signs in; expected: fin1 on 2MG)'
select s.id as seat_id, lower(s.login) as seat_login, s.active as seat_active,
       (select h.person_id from public.seat_holder h join public.person hp on hp.id = h.person_id and hp.active
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as signs_in_today,
       p.id as email_owner_person_id, p.active as email_owner_active
  from public.seat s join public.person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
 where s.login is not null order by s.id;

\echo '== Seats with more than one holder in force today (legacy picks the earliest; warning)'
select seat_id, count(*) as holders from public.seat_holder
 where kind = 'holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
   and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
 group by 1 having count(*) > 1 order by 1;

\echo '== Experimental schema iam in this database (left untouched; recorded for reconciliation)'
select c.relname as object, c.relkind as kind, c.reltuples::bigint as approx_rows
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and c.relkind in ('r', 'v', 'm') order by 1;
select 'trigger on public.' || c.relname || ' calls ' || pn.nspname || '.' || p.proname as public_trigger_into_iam
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
 where not t.tgisinternal and c.relnamespace = 'public'::regnamespace and pn.nspname not in ('public', 'pg_catalog');
select conrelid::regclass::text as fk_from, confrelid::regclass::text as fk_to from pg_constraint
 where contype = 'f' and connamespace = 'public'::regnamespace
   and confrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam');

\echo '== Checks'
with checks(n, check_name, ok, detail) as (values
  (1, 'company database (person present, no control tables)',
      exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'person')
      and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'control_person'), current_database()),
  (2, 'PostgreSQL >= 13', current_setting('server_version_num')::int >= 130000, current_setting('server_version')),
  (3, 'gen_random_uuid available', exists (select 1 from pg_proc where proname = 'gen_random_uuid'), ''),
  (4, 'schema authz absent (or applied by 04)',
      not exists (select 1 from pg_namespace where nspname = 'authz')
      or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'authz' and c.relname = 'schema_marker'), ''),
  (5, 'every person.role known',
      not exists (select 1 from public.person where role not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin')),
      coalesce((select string_agg(distinct role, ',') from public.person where role not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin')), '')),
  (6, 'every seat.module known',
      not exists (select 1 from public.seat where module not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin')), ''),
  (7, 'every person has a scrypt password hash',
      not exists (select 1 from public.person where password_hash is null or password_hash !~ '^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$'), ''),
  (8, 'no duplicate e-mail within this company',
      not exists (select 1 from public.person where email is not null group by lower(email) having count(*) > 1), ''),
  (9, 'no foreign key from public into schema iam',
      not exists (select 1 from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
                   and confrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam')), ''),
  (10, 'login domain given in lower case', :'dom' = lower(:'dom'), :'dom')
)
select check_name, case when ok then 'GO' else 'NO-GO' end as result, detail from checks order by n;

select bool_and(ok) as all_go from (values
  (exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'person')
     and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'control_person')),
  (current_setting('server_version_num')::int >= 130000),
  (exists (select 1 from pg_proc where proname = 'gen_random_uuid')),
  (not exists (select 1 from pg_namespace where nspname = 'authz')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'authz' and c.relname = 'schema_marker')),
  (not exists (select 1 from public.person where role not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin'))),
  (not exists (select 1 from public.seat where module not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin'))),
  (not exists (select 1 from public.person where password_hash is null or password_hash !~ '^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$')),
  (not exists (select 1 from public.person where email is not null group by lower(email) having count(*) > 1)),
  (not exists (select 1 from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
     and confrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam'))),
  (:'dom' = lower(:'dom'))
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
select 'pre_person_fp=' || md5(coalesce(string_agg(id || ':' || role || ':' || active || ':' || md5(password_hash) || ':' || md5(coalesce(lower(email), '')) || ':'
       || must_change_password || ':' || password_pending || ':' || failed_logins || ':' || coalesce(locked_until::text, '-'), ',' order by id), ''))
  from public.person;
select 'pre_iam_fp=' || md5(coalesce((
  select string_agg(part, '|' order by part) from (
    select 'c:' || table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '') as part
      from information_schema.columns where table_schema = 'iam'
    union all select 'k:' || conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = (select oid from pg_namespace where nspname = 'iam')
    union all select 'i:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'iam'
    union all select 'd:' || t.tablename || ':' || (xpath('/row/h/text()', query_to_xml(format(
             'select coalesce(md5(string_agg(md5(x::text), '''' order by md5(x::text))), ''empty'') as h from %I.%I x', t.schemaname, t.tablename), false, false, '')))[1]::text
      from pg_tables t where t.schemaname = 'iam'
  ) parts), 'no-iam-schema'));
\pset tuples_only off
\pset format aligned

rollback;
\if :all_go
  \echo 'TENANT PREFLIGHT: GO'
\else
  \echo 'TENANT PREFLIGHT: NO-GO (see the Checks table)'
  do $$ begin raise exception 'tenant preflight NO-GO'; end $$;
\endif
