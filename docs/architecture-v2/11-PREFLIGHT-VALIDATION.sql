-- =====================================================================================================
-- Bishnoi One V2 · Phase 3 · Preflight validation (READ-ONLY)
--
-- Run BEFORE any migration in 10-PROPOSED-MIGRATIONS.sql. Every statement is a SELECT. Wrap each run in:
--     begin transaction read only; set local statement_timeout = '30s'; set local lock_timeout = '2s';
--     ...queries...
--     rollback;
-- No query returns a password hash, TOTP secret, recovery hash, token or e-mail address in clear.
-- Where e-mails must be compared across company databases, they are reduced to md5(lower(email)):
-- compare the digests offline, then look the matching rows up inside each database.
--
-- Sections
--   P0  any database: server and capability checks
--   P1  bishnoi_control: registry and any existing iam objects
--   P2  each company database: existing (staging) iam / authz objects. Do not assume they fit.
--   P3  each company database: identity data quality (inputs to credential_migration_conflict)
--   P4  each company database: digests for cross-company comparison (run, export, compare offline)
--   P5  each company database: effective-access baseline (to prove "nothing changed" after migration)
--
-- GO / NO-GO rules are at the end of each section. 06-MIGRATION-PLAN.md step 0 records the results.
-- =====================================================================================================


-- ----------------------------------------------------------------------------------------------------
-- P0 · Server and capabilities (run in every database)
-- ----------------------------------------------------------------------------------------------------
select current_database() as db, version() as version, current_setting('server_version_num')::int as version_num,
       current_setting('TimeZone') as timezone, current_user as app_role;
-- GO: version_num >= 130000 (gen_random_uuid core). Production is reported as PostgreSQL 17.

select rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls from pg_roles where rolname = current_user;
select has_database_privilege(current_user, current_database(), 'CREATE') as can_create_schema;
-- GO: can_create_schema = true for the migration role. (Ideally a separate migration role, see 08 §6.)

select n.nspname as schema_name, pg_get_userbyid(n.nspowner) as owner
  from pg_namespace n
 where n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast_temp%'
 order by 1;
-- NO-GO for PART A if schema iam exists in bishnoi_control and P1.3 does not show iam.schema_marker.
-- NO-GO for PART B if schema authz exists in a company DB without authz.schema_marker.

select extname, extversion from pg_extension order by 1;   -- informational; the design needs none

select proname from pg_proc where proname = 'gen_random_uuid';  -- GO: one row

select count(*) as name_clash
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('iam', 'authz')
   and p.proname in ('login_alias_no_shadow', 'account_primary_alias_is_email', 'refuse_change', 'company_auth_state_for_new', 'account_role_guard');
-- GO: 0 (unless the marker shows this design was applied before).


-- ----------------------------------------------------------------------------------------------------
-- P1 · bishnoi_control
-- ----------------------------------------------------------------------------------------------------
-- P1.1 Registry
select id, org_id, code, login_domain, database is null as is_home, paused_at is not null as paused, created_at
  from public.company order by id;
select count(*) filter (where database is null) as home_rows, count(*) as companies from public.company;
-- GO: home_rows = 1 (audit MC-10: the schema allows several).

-- P1.2 Control migrations applied
select name, applied_at from public.schema_migration order by name;
-- GO: 0001_companies.sql and 0002_no_phone_code.sql present; no 0003_* yet.

-- P1.3 Anything already in schema iam here?
select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'iam' order by 1;
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
  from information_schema.columns where table_schema = 'iam' order by 1, 2;

-- P1.4 Control-panel people (they are NOT migrated into iam; 08 §2)
select count(*) as control_people, count(*) filter (where active) as active, count(*) filter (where totp_sealed is not null) as with_totp
  from public.control_person;


-- ----------------------------------------------------------------------------------------------------
-- P2 · Each company database: existing staging IAM. Capture the shape; do NOT assume compatibility.
-- ----------------------------------------------------------------------------------------------------
select n.nspname, c.relname, c.relkind, c.reltuples::bigint as approx_rows
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('iam', 'authz') order by 1, 2;

select table_schema, table_name, ordinal_position, column_name, data_type, udt_name, is_nullable, column_default
  from information_schema.columns where table_schema in ('iam', 'authz') order by 1, 2, 3;

select c.conrelid::regclass as tbl, c.conname, c.contype, pg_get_constraintdef(c.oid) as def
  from pg_constraint c where c.connamespace in (select oid from pg_namespace where nspname in ('iam', 'authz'))
 order by 1, 3, 2;

select schemaname, tablename, indexname, indexdef from pg_indexes where schemaname in ('iam', 'authz') order by 1, 2, 3;

select tgrelid::regclass, tgname, tgenabled, pg_get_triggerdef(oid)
  from pg_trigger where not tgisinternal
   and tgrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('iam', 'authz'));

-- Does anything in public depend on the staging iam schema? (Views, FKs, functions.)
select distinct dependent_ns.nspname as dependent_schema, dependent.relname as dependent_object, source_ns.nspname as source_schema, source.relname as source_object
  from pg_depend d
  join pg_rewrite r on r.oid = d.objid
  join pg_class dependent on dependent.oid = r.ev_class
  join pg_namespace dependent_ns on dependent_ns.oid = dependent.relnamespace
  join pg_class source on source.oid = d.refobjid
  join pg_namespace source_ns on source_ns.oid = source.relnamespace
 where source_ns.nspname = 'iam' and dependent_ns.nspname <> 'iam';
select conrelid::regclass as child, confrelid::regclass as parent, conname
  from pg_constraint where contype = 'f'
   and (connamespace = (select oid from pg_namespace where nspname = 'iam')
        or confrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'iam'));

-- Row counts of the staging objects (only if P2 lists them; adjust names to what P2 found).
-- select 'iam.account' t, count(*) from iam.account union all select 'iam.role', count(*) from iam.role
-- union all select 'iam.account_role', count(*) from iam.account_role union all select 'iam.account_login_alias', count(*) from iam.account_login_alias;

-- Staging-only: has production moved on since the staging backfill? (booleans, no hashes)
-- Adjust column names to P2's findings before running.
-- select count(*) filter (where md5(coalesce(p.password_hash,'')) <> md5(coalesce(a.password_hash,''))) as drifted
--   from public.person p join iam.account a on a.person_id = p.id;

-- DECISION (06 step 0.3): the design never writes to a company-local "iam" schema. It is either left
-- untouched (default) or renamed by an explicit, separately approved statement
-- (alter schema iam rename to iam_staging_20261202) after P2's output is archived.


-- ----------------------------------------------------------------------------------------------------
-- P3 · Each company database: identity data quality
-- ----------------------------------------------------------------------------------------------------
-- P3.1 Basic counts
select count(*) as persons,
       count(*) filter (where active) as active,
       count(*) filter (where email is null) as no_email,
       count(*) filter (where email is not null and email <> lower(btrim(email))) as email_not_normalised,
       count(*) filter (where password_hash is null or password_hash = '') as no_password,
       count(*) filter (where password_hash not like 'scrypt$%$%') as unknown_hash_scheme,
       count(*) filter (where password_pending) as password_pending,
       count(*) filter (where must_change_password) as must_change,
       count(*) filter (where locked_until > now()) as locked_now,
       count(*) filter (where pin_hash is not null) as with_pin
  from public.person;
-- GO: unknown_hash_scheme = 0. no_email > 0 is allowed (becomes conflict kind 'no_email').

-- P3.2 E-mail shape (the alias CHECK will reject these)
select id from public.person
 where email is not null and lower(btrim(email)) !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' order by id;

-- P3.3 Seat logins that will not fit the alias shape
select id as seat_id from public.seat
 where login is not null and lower(btrim(login)) !~ '^[a-z0-9][a-z0-9._-]{1,63}$' order by id;

-- P3.4 Seat logins duplicated (active or not) within this company
select lower(login) as login_digest_source, count(*) from public.seat where login is not null group by 1 having count(*) > 1;

-- P3.5 The audit's collision class: an email equal to <seat login>@<this company's login domain>.
-- Set :dom to bishnoi_control.company.login_domain for this database.
select s.id as seat_id, p.id as email_person_id, p.active as email_person_active, s.active as seat_active,
       (select h.person_id from public.seat_holder h
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_today
  from public.seat s join public.person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
 where s.login is not null order by s.id;
-- Expected on production 2MG: seat fin1, email person 116, holder 5.

-- P3.6 Seats with more than one holder today (resolution would be ambiguous)
select seat_id, count(*) from public.seat_holder
 where kind = 'holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
   and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
 group by 1 having count(*) > 1;

-- P3.7 People holding several seats today (several seat aliases resolve to them; allowed, informational)
select person_id, count(*) from public.seat_holder h join public.seat s on s.id = h.seat_id
 where h.kind = 'holder' and s.login is not null and h.starts_on <= (now() at time zone 'Asia/Manila')::date
   and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
 group by 1 having count(*) > 1;

-- P3.8 Role values outside the role list the design seeds
select role, count(*) from public.person
 where role not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin')
 group by 1;
select module, count(*) from public.seat
 where module not in ('medrep','team_lead','manager','management','finance','dispatch','inventory','online','hr','regulatory','staff','ceo','admin')
 group by 1;
-- GO: both empty.

-- P3.9 Two-step state (secrets are NOT read here; whether they open is checked by the app's dry run)
select count(*) filter (where on_at is not null) as two_step_on,
       count(*) filter (where pending is not null) as two_step_pending,
       count(*) filter (where locked_until > now()) as two_step_locked,
       sum(coalesce(array_length(recovery, 1), 0)) as recovery_codes_left
  from public.person_two_step;

-- P3.10 Inactive people who still have live sessions
select p.id from public.person p
 where not p.active and exists (select 1 from public.session s where s.person_id = p.id and s.expires_at > now());

-- P3.11 Employment vs account vs person.active (three facts that must be separated)
select p.active as person_active, e.status as employee_status, count(*)
  from public.person p left join public.employee e on e.person_id = p.id
 group by 1, 2 order by 1, 2;

-- P3.12 Sign-ups accepted but not linked, or linked to inactive people
select status, (person_id is null) as no_person, count(*) from public.sign_up group by 1, 2;


-- ----------------------------------------------------------------------------------------------------
-- P4 · Digests for cross-company comparison (run in EACH company DB, export, compare offline)
-- Never auto-merge on equal digests: equal e-mail digests only open a conflict of kind
-- 'email_in_several_companies' (06 step 2.4); linking needs a verified account_link_request.
-- ----------------------------------------------------------------------------------------------------
select current_database() as db, id as person_id, active, md5(lower(btrim(email))) as email_digest
  from public.person where email is not null order by id;

select current_database() as db, s.id as seat_id, md5(lower(btrim(s.login))) as seat_login_digest, s.active
  from public.seat s where s.login is not null order by s.id;


-- ----------------------------------------------------------------------------------------------------
-- P5 · Effective-access baseline (keep the output; 09-TEST-PLAN.md T-PAR compares after each step)
-- ----------------------------------------------------------------------------------------------------
-- P5.1 Who can sign in today, with which string, as whom (legacy resolver, approximated in SQL; the
-- authoritative baseline is produced by the app's dry run, 06 step 2.2).
with strings as (
  select lower(s.login) as typed from public.seat s where s.login is not null and s.active
  union select lower(email) from public.person where email is not null)
select md5(t.typed) as string_digest,
       coalesce(
         (select h.person_id from public.seat s join public.seat_holder h on h.seat_id = s.id
           where s.active and lower(s.login) in (t.typed, split_part(t.typed, '@', 1))
             and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
             and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
           order by h.starts_on, h.id limit 1),
         (select p.id from public.person p where lower(p.email) = t.typed limit 1)) as resolves_to
  from strings t order by 1;

-- P5.2 Each person's effective role today (input to authz backfill parity)
select id as person_id, role, active from public.person order by id;

-- P5.3 Fingerprints that must not change (I1, I2 of the audit's migration invariants)
select count(*) as persons, md5(string_agg(id::text, ',' order by id)) as person_ids_fp,
       md5(string_agg(id::text || ':' || md5(coalesce(password_hash, '')), ',' order by id)) as credential_fp
  from public.person;
select count(*) as employees, md5(string_agg(person_id::text || ':' || coalesce(employee_code, ''), ',' order by person_id)) as employee_fp
  from public.employee;
