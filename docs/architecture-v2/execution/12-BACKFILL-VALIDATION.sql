-- =====================================================================================================
-- 12-BACKFILL-VALIDATION.sql · READ-ONLY · after an identity backfill apply (phase 2)
-- Phase 1's 06-POST-MIGRATION-VALIDATION.sql is unchanged and is NOT meant to pass after a backfill (its
-- check "nothing activated: no identities…" describes the state before it). This file replaces it from
-- phase 2 on.
--
--   control: psql -v ON_ERROR_STOP=1 -v target=control -v org_id=<Org ID> \
--              -v pre_public_fp=<from 01> -v pre_control_auth_fp=<from 01> -d bishnoi_control -f 12-BACKFILL-VALIDATION.sql
--   tenant:  psql -v ON_ERROR_STOP=1 -v target=tenant -v org_id=<Org ID> \
--              -v pre_public_fp=<from 02> -v pre_person_fp=<from 02> -v pre_iam_fp=<from 02> -d <company db> -f 12-BACKFILL-VALIDATION.sql
-- Prints PASS/FAIL per check and lines "mem|…" (control) / "link|…" (tenant): ids only, to compare the two
-- databases with diff (14-BACKFILL-GUIDE §B6). Exits non-zero on any FAIL.
-- The fingerprint expressions are the same as 01/02/06 (kept identical on purpose; psql has no includes).
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?target}
\else
  do $$ begin raise exception 'run with -v target=control|tenant'; end $$;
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

  \echo '== Control, backfill of Org' :org_id
  with m as (select * from iam.company_membership where company_id = :company_id and status <> 'ended'),
  c(n, check_name, ok) as (values
    (1, 'schema public unchanged; control-panel logins, sessions, registry unchanged',
        :'now_public_fp' = :'pre_public_fp' and :'now_control_auth_fp' = :'pre_control_auth_fp'),
    (2, 'ledger: 03-CENTRAL-IAM and 10-BACKFILL-CONTROL applied',
        coalesce((select action = 'apply' from v2_migration.ledger where name = '03-CENTRAL-IAM' order by id desc limit 1), false)
        and coalesce((select action = 'apply' from v2_migration.ledger where name = '10-BACKFILL-CONTROL' order by id desc limit 1), false)),
    (3, 'sign-in still legacy for every company', not exists (select 1 from iam.company_auth_state where auth_source <> 'legacy')),
    (4, 'no account anywhere is active; every account of this company is staged',
        not exists (select 1 from iam.account where status = 'active')
        and not exists (select 1 from m join iam.account a on a.id = m.account_id where a.status <> 'staged')),
    (5, 'no central session and no sign-in ticket exist', not exists (select 1 from iam.session) and not exists (select 1 from iam.sign_in_ticket)),
    (6, 'every membership comes from the backfill, with live provenance of a finished, not rolled-back run',
        not exists (select 1 from m where m.source <> 'legacy_backfill')
        and not exists (select 1 from m where not exists (
          select 1 from v2_migration.iam_provenance p join v2_migration.iam_run r on r.id = p.run_id
           where p.entity = 'company_membership' and p.entity_key = m.id::text and p.removed_at is null and r.status = 'done'))),
    (7, 'one identity and one account per membership; primary e-mail is the account''s own verified alias',
        not exists (select 1 from m left join iam.account a on a.id = m.account_id left join iam.identity i on i.id = a.identity_id where i.id is null)
        and not exists (select 1 from m join iam.account a on a.id = m.account_id join iam.login_alias l on l.id = a.primary_alias_id
                         where l.kind <> 'email' or l.account_id <> a.id or l.verified_at is null)),
    (8, 'no cross-company merge: each account of this company has exactly one membership',
        not exists (select 1 from m join iam.company_membership o on o.account_id = m.account_id and o.id <> m.id and o.status <> 'ended')),
    (9, 'every open activation block names a person of a membership', not exists (
        select 1 from v2_migration.iam_activation_block b where b.cleared_at is null and b.company_id = :company_id
           and b.reason <> 'source_changed' and not exists (select 1 from m where m.company_person_id = b.company_person_id))),
    (10, 'activation guard, one-running-apply index and evidence protection present',
        exists (select 1 from pg_trigger where tgname = 'account_activation_guard')
        and exists (select 1 from pg_indexes where schemaname = 'iam' and indexname = 'migration_run_one_live')
        and exists (select 1 from pg_trigger where tgname = 'iam_run_keep')),
    (11, 'two-step factors: legacy binding of this company and person',
        not exists (select 1 from iam.mfa f join m on m.account_id = f.account_id
                     where f.binding <> 'legacy:' || :'org_id' || ':' || m.company_person_id))
  )
  select string_agg(format('%-100s %s', check_name, case when ok then 'PASS' else 'FAIL' end), E'\n' order by n) as report, bool_and(ok) as all_ok from c \gset
  \echo :report
  \echo '== Counts'
  select count(*) as memberships, count(*) filter (where status = 'active') as active, count(*) filter (where status = 'suspended') as suspended,
         (select count(*) from iam.login_alias where kind = 'seat' and company_id = :company_id and valid_to is null) as seat_aliases,
         (select count(*) from iam.login_alias l join iam.company_membership x on x.account_id = l.account_id where x.company_id = :company_id and l.kind = 'email') as email_aliases,
         (select count(*) from iam.mfa f join iam.company_membership x on x.account_id = f.account_id where x.company_id = :company_id) as factors,
         (select count(distinct company_person_id) from v2_migration.iam_activation_block where company_id = :company_id and cleared_at is null) as blocked_people,
         (select count(*) from iam.credential_migration_conflict where company_id = :company_id and status = 'open') as open_conflicts
    from iam.company_membership where company_id = :company_id and status <> 'ended';
  \pset tuples_only on
  \pset format unaligned
  select 'mem|' || company_person_id || '|' || id || '|' || account_id from iam.company_membership
   where company_id = :company_id and status <> 'ended' order by company_person_id;
  \pset tuples_only off
  \pset format aligned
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

  \echo '== Tenant, backfill of Org' :org_id
  with c(n, check_name, ok) as (values
    (1, 'schema public unchanged (structure fingerprint)', :'now_public_fp' = :'pre_public_fp'),
    (2, 'every person row unchanged (ids, roles, active, hashes, restrictions)', :'now_person_fp' = :'pre_person_fp'),
    (3, 'experimental schema iam untouched (structure and data)', :'now_iam_fp' = :'pre_iam_fp'),
    (4, 'ledger: 04-TENANT-AUTHZ and 11-BACKFILL-TENANT applied',
        coalesce((select action = 'apply' from v2_migration.ledger where name = '04-TENANT-AUTHZ' order by id desc limit 1), false)
        and coalesce((select action = 'apply' from v2_migration.ledger where name = '11-BACKFILL-TENANT' order by id desc limit 1), false)),
    (5, 'permissions unchanged: every person has exactly one live grant, equal to person.role',
        not exists (select 1 from public.person p where (select count(*) from authz.account_role a where a.person_id = p.id and a.ended_at is null) <> 1
                                                   or not exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role = p.role))),
    (6, 'every identity link has live provenance of a backfill run',
        not exists (select 1 from authz.identity_link l where not exists (
          select 1 from v2_migration.iam_link_provenance p where p.person_id = l.person_id and p.membership_id = l.membership_id and p.removed_at is null))),
    (7, 'one link per person, to one account', (select count(*) = count(distinct account_id) from authz.identity_link where status = 'active'))
  )
  select string_agg(format('%-100s %s', check_name, case when ok then 'PASS' else 'FAIL' end), E'\n' order by n) as report, bool_and(ok) as all_ok from c \gset
  \echo :report
  select count(*) as persons, (select count(*) from authz.identity_link) as links from public.person;
  \pset tuples_only on
  \pset format unaligned
  select 'link|' || person_id || '|' || membership_id || '|' || account_id from authz.identity_link where status = 'active' order by person_id;
  \pset tuples_only off
  \pset format aligned
\endif

rollback;
\if :all_ok
  \echo 'BACKFILL VALIDATION: PASS'
\else
  \echo 'BACKFILL VALIDATION: FAIL (see above)'
  do $$ begin raise exception 'backfill validation failed'; end $$;
\endif
