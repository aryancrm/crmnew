-- =====================================================================================================
-- 05-IDENTITY-MAPPING-DRY-RUN.sql · READ-ONLY · target: EACH company database
--   psql -v ON_ERROR_STOP=1 -v dom=<login_domain> -v org_id=<six-digit Org ID> -d <company db> -f 05-IDENTITY-MAPPING-DRY-RUN.sql
--   (staging: bishnoi_staging dom=2mginc.com org_id=237227 ; co_749607 dom=getmeds.ph org_id=749607)
--
-- Shows, without writing anything, what the identity mapping WOULD create for this company, and proves
-- that the proposed alias plan resolves every known login string to the same person as the legacy
-- backend does today. Exits non-zero if any string would change owner.
--
-- Legacy rules reproduced exactly (origin/main e0b570ad):
--   * typed string: zod .trim(), then lower-case                       (app.ts:466-470, org/service.ts:129)
--   * seat ID: the whole string if it has no "@"; else only if it ends in "@<this company's domain>",
--     the part before it                                                (org/service.ts:129-134 seatLoginOf)
--   * seat holder: active seat, lower(login) = seat ID, holder kind 'holder' in force on the Manila date,
--     holder's person active; earliest starts_on, then id               (org/service.ts:137-151)
--   * if no seat holder: person whose lower(email) = typed               (app.ts:482-490)
--   * the found person must be active, else refused; password_pending refused before the password
--                                                                        (app.ts:491-501)
-- Which company a typed e-mail is sent to (router) is checked across companies with section F.
--
-- Nothing proposed here activates anyone: every account would be created 'staged'; a person inactive
-- today gets a 'suspended' membership. No account is merged across companies: one account per
-- (company, person); equal e-mail digests across companies become conflicts (section F).
-- =====================================================================================================
\set ON_ERROR_STOP on
\set QUIET on
\pset footer off
\if :{?dom}
\else
  do $$ begin raise exception 'run with -v dom=<login domain>'; end $$;
\endif
\if :{?org_id}
\else
  do $$ begin raise exception 'run with -v org_id=<six-digit Org ID>'; end $$;
\endif
begin transaction read only;
set local statement_timeout = '60s';

\echo '== A. What the mapping would create (counts)'
with p as (select * from public.person),
seat_alias as (select distinct lower(btrim(login)) as alias from public.seat where active and login is not null)
select :'org_id' as org_id, current_database() as db,
       count(*) as identities_and_accounts_staged,
       count(*) as memberships,
       count(*) filter (where active) as memberships_active,
       count(*) filter (where not active) as memberships_suspended,
       count(*) filter (where email is not null and email = lower(btrim(email))) as email_aliases,
       count(*) filter (where email is null) as no_email,
       count(*) filter (where email is not null and email <> lower(btrim(email))) as email_not_normalised,
       (select count(*) from seat_alias) as seat_aliases,
       count(*) filter (where must_change_password) as copy_must_change,
       count(*) filter (where password_pending) as copy_password_pending,
       count(*) filter (where locked_until > now()) as copy_locked,
       (select count(*) from public.person_two_step where on_at is not null) as copy_two_step_legacy_binding
  from p;

\echo '== B. Conflicts the mapping would record (no e-mail or name shown)'
with holder_today as (
  select distinct on (lower(s.login)) lower(s.login) as login, s.id as seat_id, h.person_id
    from public.seat s
    join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    join public.person hp on hp.id = h.person_id and hp.active
   where s.active and s.login is not null
   order by lower(s.login), h.starts_on, h.id)
select * from (
  select 'alias_email_seat_shadow' as kind, p.id as person_id, lower(s.login) as seat_login, ht.person_id as seat_signs_in_today,
         case when ht.person_id is null
              then 'seat has no active holder today: the e-mail signs this person in (legacy) - kept'
              else 'seat holder signs in with this string (legacy) - kept; this person cannot use it' end as effect
    from public.person p
    join public.seat s on s.active and s.login is not null and lower(p.email) = lower(s.login) || '@' || lower(:'dom')
    left join holder_today ht on ht.login = lower(s.login)
  union all
  select 'no_email', p.id, null, null, 'no e-mail alias; signs in only through a seat ID (as today)' from public.person p where p.email is null
  union all
  select 'email_not_normalised', p.id, null, null, 'stored e-mail has capitals/spaces: legacy cannot match it exactly; alias not created' from public.person p
   where p.email is not null and p.email <> lower(btrim(p.email))
  union all
  select 'password_pending', p.id, null, null, 'flag copied; sign-in refused before the password, as today' from public.person p where p.password_pending
  union all
  select 'person_inactive_with_sessions', p.id, null, null, 'membership suspended; legacy sessions untouched' from public.person p
   where not p.active and exists (select 1 from public.session s where s.person_id = p.id and s.expires_at > now())
  union all
  select 'seat_multiple_holders', null, lower(s.login), null, 'more than one holder in force: legacy signs in the earliest; HR to fix'
    from public.seat s join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
   where s.login is not null group by s.id, s.login having count(*) > 1
) c order by kind, person_id;

\echo '== C. Per-person plan (ids and flags only)'
with seat_now as (
  select h.person_id, string_agg(lower(s.login), ',' order by s.login) as seat_logins
    from public.seat_holder h join public.seat s on s.id = h.seat_id and s.active and s.login is not null
   where h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
     and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
   group by h.person_id)
select p.id as person_id,
       :'org_id' || ':' || p.id as membership_key,
       'staged' as account_status,
       case when p.active then 'active' else 'suspended' end as membership_status,
       case when p.email is null then 'none' when p.email <> lower(btrim(p.email)) then 'skipped' else 'planned' end as email_alias,
       coalesce(sn.seat_logins, '') as seats_held_today,
       p.role as grant_role,
       p.must_change_password as must_change, p.password_pending as pending,
       (p.locked_until > now()) as locked, p.failed_logins,
       exists (select 1 from public.person_two_step t where t.person_id = p.id and t.on_at is not null) as two_step
  from public.person p left join seat_now sn on sn.person_id = p.id
 order by p.id;

\echo '== D. Resolver parity: legacy vs proposed central, for every known login string'
with params as (select lower(:'dom') as dom),
holder_today as (
  select distinct on (lower(s.login)) lower(s.login) as login, h.person_id
    from public.seat s
    join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    join public.person hp on hp.id = h.person_id and hp.active
   where s.active and s.login is not null
   order by lower(s.login), h.starts_on, h.id),
-- The proposed central alias plan (what 03's tables would hold for this company).
plan_seat as (select distinct lower(btrim(login)) as alias from public.seat where active and login is not null),
plan_email as (select lower(btrim(email)) as alias, id as person_id from public.person where email is not null and email = lower(btrim(email))),
-- Every string someone could type today, raw as stored (so case/space handling is exercised too).
typed_raw as (
  select login as raw from public.seat where login is not null
  union select login || '@' || (select dom from params) from public.seat where login is not null
  union select upper(login) || '@' || upper((select dom from params)) from public.seat where login is not null
  union select email from public.person where email is not null
  union select ' ' || upper(email) || ' ' from public.person where email is not null
  union select split_part(email, '@', 1) from public.person where email is not null
  union select 'nobody-at-all@' || (select dom from params)),
typed as (select raw, lower(btrim(raw)) as t from typed_raw),
seat_id as (
  select raw, t,
         case when position('@' in t) = 0 then nullif(t, '')
              when right(t, length((select dom from params)) + 1) = '@' || (select dom from params)
                then left(t, length(t) - length((select dom from params)) - 1) end as seat_login
    from typed),
legacy as (
  select raw, t, coalesce((select person_id from holder_today where login = seat_login),
                          (select id from public.person where lower(email) = t limit 1)) as person_id
    from seat_id),
central as (
  select raw, t, coalesce(
           (select ht.person_id from plan_seat ps join holder_today ht on ht.login = ps.alias where ps.alias = seat_login),
           (select pe.person_id from plan_email pe where pe.alias = t)) as person_id
    from seat_id),
outcome as (
  select l.raw, l.t, l.person_id as legacy_person, c.person_id as central_person,
         case when l.person_id is null then 'refused: unknown'
              when not lp.active then 'refused: closed'
              when lp.password_pending then 'refused: password pending'
              else 'password check' end as legacy_outcome,
         case when c.person_id is null then 'refused: unknown'
              when not cp.active then 'refused: closed'           -- membership suspended
              when cp.password_pending then 'refused: password pending'
              else 'password check' end as central_outcome
    from legacy l join central c using (raw, t)
    left join public.person lp on lp.id = l.person_id
    left join public.person cp on cp.id = c.person_id)
select count(*) as strings_tested,
       count(*) filter (where legacy_person is not distinct from central_person and legacy_outcome = central_outcome) as same,
       count(*) filter (where legacy_person is distinct from central_person or legacy_outcome <> central_outcome) as different
  from outcome;

-- The same comparison, listing only differences (must be empty). Strings shown only as digests.
with params as (select lower(:'dom') as dom),
holder_today as (
  select distinct on (lower(s.login)) lower(s.login) as login, h.person_id
    from public.seat s
    join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    join public.person hp on hp.id = h.person_id and hp.active
   where s.active and s.login is not null
   order by lower(s.login), h.starts_on, h.id),
plan_seat as (select distinct lower(btrim(login)) as alias from public.seat where active and login is not null),
plan_email as (select lower(btrim(email)) as alias, id as person_id from public.person where email is not null and email = lower(btrim(email))),
typed_raw as (
  select login as raw from public.seat where login is not null
  union select login || '@' || (select dom from params) from public.seat where login is not null
  union select upper(login) || '@' || upper((select dom from params)) from public.seat where login is not null
  union select email from public.person where email is not null
  union select ' ' || upper(email) || ' ' from public.person where email is not null
  union select split_part(email, '@', 1) from public.person where email is not null
  union select 'nobody-at-all@' || (select dom from params)),
typed as (select raw, lower(btrim(raw)) as t from typed_raw),
seat_id as (
  select raw, t,
         case when position('@' in t) = 0 then nullif(t, '')
              when right(t, length((select dom from params)) + 1) = '@' || (select dom from params)
                then left(t, length(t) - length((select dom from params)) - 1) end as seat_login
    from typed),
legacy as (select raw, t, coalesce((select person_id from holder_today where login = seat_login),
                                   (select id from public.person where lower(email) = t limit 1)) as person_id from seat_id),
central as (select raw, t, coalesce((select ht.person_id from plan_seat ps join holder_today ht on ht.login = ps.alias where ps.alias = seat_login),
                                    (select pe.person_id from plan_email pe where pe.alias = t)) as person_id from seat_id)
select md5(l.t) as string_digest, l.person_id as legacy_person, c.person_id as central_person
  from legacy l join central c using (raw, t)
 where l.person_id is distinct from c.person_id;

\echo '== E. The known collision, explicitly (2MG: expect fin1 -> person 5 by legacy and by the plan)'
with holder_today as (
  select distinct on (lower(s.login)) lower(s.login) as login, h.person_id
    from public.seat s
    join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    join public.person hp on hp.id = h.person_id and hp.active
   where s.active and s.login is not null
   order by lower(s.login), h.starts_on, h.id)
select 'fin1@' || lower(:'dom') as typed,
       (select person_id from holder_today where login = 'fin1') as signs_in_legacy_and_central,
       (select id from public.person where lower(email) = 'fin1@' || lower(:'dom')) as email_owner_not_reachable_while_seat_held;

\echo '== F. Cross-company digests (export from EVERY company DB; compare offline; equal digests = conflict, never a merge)'
\pset tuples_only on
\pset format unaligned
select 'xco|' || :'org_id' || '|' || id || '|' || active || '|' || md5(lower(btrim(email)))
  from public.person where email is not null order by id;
\pset tuples_only off
\pset format aligned

-- Gate: any difference in D fails the run.
with params as (select lower(:'dom') as dom),
holder_today as (
  select distinct on (lower(s.login)) lower(s.login) as login, h.person_id
    from public.seat s
    join public.seat_holder h on h.seat_id = s.id and h.kind = 'holder'
         and h.starts_on <= (now() at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    join public.person hp on hp.id = h.person_id and hp.active
   where s.active and s.login is not null
   order by lower(s.login), h.starts_on, h.id),
plan_seat as (select distinct lower(btrim(login)) as alias from public.seat where active and login is not null),
plan_email as (select lower(btrim(email)) as alias, id as person_id from public.person where email is not null and email = lower(btrim(email))),
typed_raw as (
  select login as raw from public.seat where login is not null
  union select login || '@' || (select dom from params) from public.seat where login is not null
  union select email from public.person where email is not null
  union select ' ' || upper(email) || ' ' from public.person where email is not null),
typed as (select raw, lower(btrim(raw)) as t from typed_raw),
seat_id as (select raw, t, case when position('@' in t) = 0 then nullif(t, '')
              when right(t, length((select dom from params)) + 1) = '@' || (select dom from params)
                then left(t, length(t) - length((select dom from params)) - 1) end as seat_login from typed),
legacy as (select raw, coalesce((select person_id from holder_today where login = seat_login),
                                (select id from public.person where lower(email) = t limit 1)) as person_id from seat_id),
central as (select raw, coalesce((select ht.person_id from plan_seat ps join holder_today ht on ht.login = ps.alias where ps.alias = seat_login),
                                 (select pe.person_id from plan_email pe where pe.alias = t)) as person_id from seat_id)
select not exists (select 1 from legacy l join central c using (raw) where l.person_id is distinct from c.person_id) as parity_ok \gset

rollback;
\if :parity_ok
  \echo 'DRY RUN: PARITY OK - every known login string reaches the same person as today.'
\else
  \echo 'DRY RUN: PARITY FAILED - see section D.'
  do $$ begin raise exception 'identity mapping dry run: resolver parity failed'; end $$;
\endif
