-- =====================================================================================================
-- 13-BACKFILL-ROLLBACK-VALIDATION.sql · READ-ONLY · after `iam-backfill rollback --apply` of one run
--
--   control: psql -v ON_ERROR_STOP=1 -v target=control -v org_id=<Org ID> -v run_id=<apply run id> \
--              -v pre_public_fp=<from 01> -v pre_control_auth_fp=<from 01> -d bishnoi_control -f 13-BACKFILL-ROLLBACK-VALIDATION.sql
--   tenant:  psql -v ON_ERROR_STOP=1 -v target=tenant -v org_id=<Org ID> -v run_id=<apply run id> \
--              -v pre_public_fp=<from 02> -v pre_person_fp=<from 02> -v pre_iam_fp=<from 02> -d <company db> -f 13-BACKFILL-ROLLBACK-VALIDATION.sql
-- Proves: the run's rows are gone on both sides (except what another company uses, which is listed), the
-- durable evidence is still there, nothing else changed. Exits non-zero on any FAIL.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?target}
\else
  do $$ begin raise exception 'run with -v target=control|tenant'; end $$;
\endif
\if :{?run_id}
\else
  do $$ begin raise exception 'run with -v run_id=<the apply run rolled back>'; end $$;
\endif
\if :{?org_id}
\else
  do $$ begin raise exception 'run with -v org_id=<six-digit Org ID>'; end $$;
\endif
\if :{?pre_public_fp}
\else
  do $$ begin raise exception 'run with -v pre_public_fp=<value printed by the preflight>'; end $$;
\endif
select :'target' = 'control' as is_control, :'target' = 'tenant' as is_tenant \gset
begin transaction read only;
set local statement_timeout = '60s';

select md5(string_agg(x, '|' order by x)) as now_public_fp from (
  select 'c:' || c.table_name || '.' || c.column_name || ':' || c.data_type || ':' || c.is_nullable || ':' || coalesce(c.column_default, '') as x
    from information_schema.columns c where c.table_schema = 'public'
  union all select 'k:' || conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'i:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
  union all select 't:' || tgrelid::regclass::text || '.' || tgname || ':' || tgenabled::text from pg_trigger
    where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
) s \gset

\if :is_control
  \if :{?pre_control_auth_fp}
  \else
    do $$ begin raise exception 'run with -v pre_control_auth_fp=<value printed by 01>'; end $$;
  \endif
  select md5(
    coalesce((select string_agg(id || ':' || login_id || ':' || active || ':' || md5(password_hash) || ':' || coalesce(md5(totp_sealed), '-') || ':' || failed_tries || ':' || coalesce(locked_until::text, '-'), ',' order by id) from public.control_person), '') || '#' ||
    coalesce((select string_agg(id || ':' || person_id || ':' || token_hash || ':' || expires_at, ',' order by id) from public.control_session), '') || '#' ||
    coalesce((select string_agg(id || ':' || org_id || ':' || code || ':' || login_domain || ':' || coalesce(database, '-') || ':' || coalesce(paused_at::text, '-'), ',' order by id) from public.company), '')
  ) as now_control_auth_fp \gset
  select id as company_id from public.company where org_id = :'org_id' \gset

  \echo '== Control, rollback of run' :run_id
  with p as (select * from v2_migration.iam_provenance where run_id = :'run_id'::uuid),
  kept as (select entity_key from p where removed_at is null),
  c(n, check_name, ok) as (values
    (1, 'schema public unchanged; control-panel logins, sessions, registry unchanged',
        :'now_public_fp' = :'pre_public_fp' and :'now_control_auth_fp' = :'pre_control_auth_fp'),
    (2, 'the run is rolled back, by a finished rollback run (durable evidence kept)',
        exists (select 1 from v2_migration.iam_run where id = :'run_id'::uuid and kind = 'apply' and status = 'rolled_back')
        and exists (select 1 from v2_migration.iam_run where target_run_id = :'run_id'::uuid and kind = 'rollback' and status = 'done')),
    (3, 'provenance kept: every row marked removed, except rows another company still uses',
        (select count(*) from p) > 0
        and not exists (select 1 from p where removed_at is null and entity in ('company_membership'))
        and not exists (select 1 from p where removed_at is null and entity = 'login_alias'
                          and not exists (select 1 from iam.login_alias l where l.id::text = p.entity_key))),
    (4, 'no membership of this company made by the run is left',
        not exists (select 1 from iam.company_membership m join p on p.entity = 'company_membership' and p.entity_key = m.id::text)),
    (5, 'every account the run made is gone, unless another company''s membership uses it',
        not exists (select 1 from iam.account a join p on p.entity = 'account' and p.entity_key = a.id::text
                     where not exists (select 1 from iam.company_membership o where o.account_id = a.id and o.status <> 'ended'))),
    (6, 'the run''s activation blocks are cleared (kept as evidence)',
        not exists (select 1 from v2_migration.iam_activation_block where run_id = :'run_id'::uuid and cleared_at is null)),
    (7, 'no conflicts first seen by the run remain; sign-in still legacy everywhere',
        not exists (select 1 from iam.credential_migration_conflict where first_run_id = :'run_id'::uuid or last_seen_run_id = :'run_id'::uuid)
        and not exists (select 1 from iam.company_auth_state where auth_source <> 'legacy'))
  )
  select string_agg(format('%-100s %s', check_name, case when ok then 'PASS' else 'FAIL' end), E'\n' order by n) as report, bool_and(ok) as all_ok from c \gset
  \echo :report
  \echo '== Kept because another company uses them (expected: none in phase 2)'
  select entity, count(*) from v2_migration.iam_provenance where run_id = :'run_id'::uuid and removed_at is null group by 1 order by 1;
\endif

\if :is_tenant
  \if :{?pre_person_fp}
  \else
    do $$ begin raise exception 'run with -v pre_person_fp=<value printed by 02>'; end $$;
  \endif
  \if :{?pre_iam_fp}
  \else
    do $$ begin raise exception 'run with -v pre_iam_fp=<value printed by 02>'; end $$;
  \endif
  select md5(coalesce(string_agg(id || ':' || role || ':' || active || ':' || md5(password_hash) || ':' || md5(coalesce(lower(email), '')) || ':'
         || must_change_password || ':' || password_pending || ':' || failed_logins || ':' || coalesce(locked_until::text, '-'), ',' order by id), '')) as now_person_fp
    from public.person \gset
  select md5(coalesce((
    select string_agg(part, '|' order by part) from (
      select 'c:' || table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '') as part
        from information_schema.columns where table_schema = 'iam'
      union all select 'k:' || conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid) from pg_constraint where connamespace = (select oid from pg_namespace where nspname = 'iam')
      union all select 'i:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'iam'
      union all select 'd:' || t.tablename || ':' || (xpath('/row/h/text()', query_to_xml(format(
               'select coalesce(md5(string_agg(md5(x::text), '''' order by md5(x::text))), ''empty'') as h from %I.%I x', t.schemaname, t.tablename), false, false, '')))[1]::text
        from pg_tables t where t.schemaname = 'iam'
    ) parts), 'no-iam-schema')) as now_iam_fp \gset

  \echo '== Tenant, rollback of run' :run_id
  with c(n, check_name, ok) as (values
    (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
    (2, 'every person row unchanged', :'now_person_fp' = :'pre_person_fp'),
    (3, 'experimental schema iam untouched', :'now_iam_fp' = :'pre_iam_fp'),
    (4, 'the run''s link provenance is all marked removed (kept as evidence)',
        exists (select 1 from v2_migration.iam_link_provenance where run_id = :'run_id'::uuid)
        and not exists (select 1 from v2_migration.iam_link_provenance where run_id = :'run_id'::uuid and removed_at is null)),
    (5, 'no identity link made by the run is left',
        not exists (select 1 from authz.identity_link l join v2_migration.iam_link_provenance p
                     on p.run_id = :'run_id'::uuid and p.person_id = l.person_id and p.membership_id = l.membership_id)),
    (6, 'permissions unchanged: every person has exactly one live grant, equal to person.role',
        not exists (select 1 from public.person p where (select count(*) from authz.account_role a where a.person_id = p.id and a.ended_at is null) <> 1
                                                   or not exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role = p.role)))
  )
  select string_agg(format('%-100s %s', check_name, case when ok then 'PASS' else 'FAIL' end), E'\n' order by n) as report, bool_and(ok) as all_ok from c \gset
  \echo :report
\endif

rollback;
\if :all_ok
  \echo 'BACKFILL ROLLBACK VALIDATION: PASS'
\else
  \echo 'BACKFILL ROLLBACK VALIDATION: FAIL (see above)'
  do $$ begin raise exception 'backfill rollback validation failed'; end $$;
\endif
