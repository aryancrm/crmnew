-- =====================================================================================================
-- 06-POST-MIGRATION-VALIDATION.sql · READ-ONLY · after 03/04 (state=applied) or after 07/08 (state=rolled_back)
--
--   control: psql -v ON_ERROR_STOP=1 -v target=control -v state=applied \
--              -v pre_public_fp=<from 01> -v pre_control_auth_fp=<from 01> -d bishnoi_control -f 06-POST-MIGRATION-VALIDATION.sql
--   tenant:  psql -v ON_ERROR_STOP=1 -v target=tenant -v state=applied \
--              -v pre_public_fp=<from 02> -v pre_person_fp=<from 02> -v pre_iam_fp=<from 02> -d <company db> -f 06-POST-MIGRATION-VALIDATION.sql
-- Prints PASS/FAIL per check; exits non-zero if any FAIL.
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?target}
\else
  do $$ begin raise exception 'run with -v target=control|tenant'; end $$;
\endif
\if :{?state}
\else
  do $$ begin raise exception 'run with -v state=applied|rolled_back'; end $$;
\endif
\if :{?pre_public_fp}
\else
  do $$ begin raise exception 'run with -v pre_public_fp=<value printed by the preflight>'; end $$;
\endif
select :'target' = 'control' as is_control, :'target' = 'tenant' as is_tenant, :'state' = 'applied' as is_applied \gset
begin transaction read only;
set local statement_timeout = '60s';

-- The structure fingerprint of schema public, identical to the preflights' expression.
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
  select exists (select 1 from pg_namespace where nspname = 'iam') as has_iam \gset

  \if :is_applied
    \echo '== Control, state = applied'
    with c(n, check_name, ok) as (values
      (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
      (2, 'control-panel logins, sessions and registry unchanged', :'now_control_auth_fp' = :'pre_control_auth_fp'),
      (3, 'ledger: 03-CENTRAL-IAM last action is apply',
          coalesce((select action = 'apply' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false)),
      (4, 'iam.schema_marker version 1', :'has_iam'::boolean and (select count(*) = 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam' and c.relname = 'schema_marker')),
      (5, 'iam has 14 tables and 3 views',
          (select count(*) from pg_tables where schemaname = 'iam') = 14 and (select count(*) from pg_views where schemaname = 'iam') = 3),
      (6, 'no trigger added to any public table', not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
            join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal and c.relnamespace = 'public'::regnamespace and p.pronamespace <> 'public'::regnamespace)),
      (7, 'one auth state per company, all legacy', (select count(*) from public.company) = (select count(*) from iam.company_auth_state where auth_source = 'legacy')
            and not exists (select 1 from iam.company_auth_state where auth_source <> 'legacy')),
      (8, 'nothing activated: no identities, accounts, aliases, memberships, sessions, MFA',
          (select count(*) from iam.identity) + (select count(*) from iam.account) + (select count(*) from iam.login_alias)
          + (select count(*) from iam.company_membership) + (select count(*) from iam.session) + (select count(*) from iam.mfa) = 0),
      (9, 'session guard trigger present', exists (select 1 from pg_trigger where tgname = 'session_requires_active')),
      (10, 'account_event append-only triggers present', (select count(*) from pg_trigger where tgname in ('account_event_append_only', 'account_event_no_truncate')) = 2),
      (11, 'FKs from iam point only into iam or public.company',
          not exists (select 1 from pg_constraint where contype = 'f' and connamespace = 'iam'::regnamespace
                       and confrelid not in (select oid from pg_class where relnamespace = 'iam'::regnamespace)
                       and confrelid <> 'public.company'::regclass))
    )
    select check_name, case when ok then 'PASS' else 'FAIL' end as result from c order by n;
    select bool_and(ok) as all_ok from (values
      (:'now_public_fp' = :'pre_public_fp'), (:'now_control_auth_fp' = :'pre_control_auth_fp'),
      (coalesce((select action = 'apply' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false)),
      ((select count(*) from pg_tables where schemaname = 'iam') = 14 and (select count(*) from pg_views where schemaname = 'iam') = 3),
      ((select count(*) from public.company) = (select count(*) from iam.company_auth_state where auth_source = 'legacy')),
      ((select count(*) from iam.identity) + (select count(*) from iam.account) + (select count(*) from iam.login_alias)
        + (select count(*) from iam.company_membership) + (select count(*) from iam.session) + (select count(*) from iam.mfa) = 0),
      (exists (select 1 from pg_trigger where tgname = 'session_requires_active')),
      ((select count(*) from pg_trigger where tgname in ('account_event_append_only', 'account_event_no_truncate')) = 2)
    ) v(ok) \gset
  \else
    \echo '== Control, state = rolled_back'
    with c(n, check_name, ok) as (values
      (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
      (2, 'control-panel logins, sessions and registry unchanged', :'now_control_auth_fp' = :'pre_control_auth_fp'),
      (3, 'schema iam gone', not :'has_iam'::boolean),
      (4, 'ledger: 03-CENTRAL-IAM last action is rollback',
          coalesce((select action = 'rollback' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false))
    )
    select check_name, case when ok then 'PASS' else 'FAIL' end as result from c order by n;
    select (:'now_public_fp' = :'pre_public_fp') and (:'now_control_auth_fp' = :'pre_control_auth_fp') and not :'has_iam'::boolean
       and coalesce((select action = 'rollback' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false) as all_ok \gset
  \endif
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
  select exists (select 1 from pg_namespace where nspname = 'authz') as has_authz \gset

  \if :is_applied
    \echo '== Tenant, state = applied'
    with c(n, check_name, ok) as (values
      (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
      (2, 'every person row unchanged (ids, roles, active, hashes, restrictions)', :'now_person_fp' = :'pre_person_fp'),
      (3, 'experimental schema iam untouched (structure and data)', :'now_iam_fp' = :'pre_iam_fp'),
      (4, 'ledger: 04-TENANT-AUTHZ last action is apply',
          coalesce((select action = 'apply' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false)),
      (5, 'authz has 9 tables and 1 view', (select count(*) from pg_tables where schemaname = 'authz') = 9 and (select count(*) from pg_views where schemaname = 'authz') = 1),
      (6, '13 roles, 8 permissions, 11 role-permission rows, 1 company scope',
          (select count(*) from authz.role) = 13 and (select count(*) from authz.permission) = 8
          and (select count(*) from authz.role_permission) = 11 and (select count(*) from authz.scope where kind = 'company') = 1),
      (7, 'permissions preserved: every person has exactly one live grant, equal to person.role',
          not exists (select 1 from public.person p where (select count(*) from authz.account_role a where a.person_id = p.id and a.ended_at is null) <> 1
                                                     or not exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role = p.role))),
      (8, 'seat-sourced grants: seat active, held today by that person, same module, never CEO/Admin',
          not exists (select 1 from authz.account_role a join authz.role r on r.code = a.role
                       where a.source = 'seat' and (r.admin_only or not exists (
                         select 1 from public.seat_holder h join public.seat s on s.id = h.seat_id
                          where h.seat_id = a.seat_id and h.person_id = a.person_id and h.kind = 'holder' and s.active and s.module = a.role
                            and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                            and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))))),
      (9, 'nothing linked or queued yet (identity_link, outbox, role_conflict empty)',
          (select count(*) from authz.identity_link) + (select count(*) from authz.outbox) + (select count(*) from authz.role_conflict) = 0)
    )
    select check_name, case when ok then 'PASS' else 'FAIL' end as result from c order by n;
    select (:'now_public_fp' = :'pre_public_fp') and (:'now_person_fp' = :'pre_person_fp') and (:'now_iam_fp' = :'pre_iam_fp')
       and coalesce((select action = 'apply' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false)
       and (select count(*) from pg_tables where schemaname = 'authz') = 9
       and not exists (select 1 from public.person p where (select count(*) from authz.account_role a where a.person_id = p.id and a.ended_at is null) <> 1
                                                     or not exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role = p.role))
       and (select count(*) from authz.identity_link) = 0 as all_ok \gset
  \else
    \echo '== Tenant, state = rolled_back'
    with c(n, check_name, ok) as (values
      (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
      (2, 'every person row unchanged', :'now_person_fp' = :'pre_person_fp'),
      (3, 'experimental schema iam untouched', :'now_iam_fp' = :'pre_iam_fp'),
      (4, 'schema authz gone', not :'has_authz'::boolean),
      (5, 'ledger: 04-TENANT-AUTHZ last action is rollback',
          coalesce((select action = 'rollback' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false))
    )
    select check_name, case when ok then 'PASS' else 'FAIL' end as result from c order by n;
    select (:'now_public_fp' = :'pre_public_fp') and (:'now_person_fp' = :'pre_person_fp') and (:'now_iam_fp' = :'pre_iam_fp') and not :'has_authz'::boolean
       and coalesce((select action = 'rollback' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false) as all_ok \gset
  \endif
\endif

rollback;
\if :all_ok
  \echo 'VALIDATION: PASS'
\else
  \echo 'VALIDATION: FAIL (see the table above)'
  do $$ begin raise exception 'post-migration validation failed'; end $$;
\endif
