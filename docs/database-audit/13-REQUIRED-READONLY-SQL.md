# 13 · Required read-only SQL

Every query here is **read-only**. Run each block inside:

```sql
begin transaction read only;
set local statement_timeout = '30s';
set local lock_timeout = '2s';
-- query
rollback;
```

Rules for whoever runs these queries:
- Run on **staging first**. On production, run outside office hours, one database at a time.
- Company databases:
  - production: `postgres` (2MG) and `co_749607` (GPI);
  - staging: `bishnoi_staging` and `co_749607`;
  - control: `bishnoi_control`.
- No query returns a password hash. Where hashes are compared, the comparison happens **inside** the database
  (`md5(a) = md5(b)` gives a boolean), and the hash is never selected.
- Some queries return person IDs. Do not paste their output into tickets or chat next to names.
- The section names (`§SCHEMA`, `§AUTH`, …) are the anchors cited from documents 10 and 11.

Contents
- §IAM: the staging `iam` schema (new; not in the repository)
- §PARITY: invariants I1–I5 of document 10
- §SCHEMA: structure reconstruction checks (from 01 §9)
- §AUTH: sign-in and the `fin1` collision (from 03 §11)
- §AUTHZ: roles and permissions (from 04 §9)
- §MC: multi-company and control database (from 05 §13)
- §HR: HR and org chart (from 06 §8)
- §BIZ: business modules (from 07 §7)
- §PERF: runtime measurements (from 08 §17)
- §SEC: security and integrity (from 09 §16)

---

## §IAM: staging `iam` schema (Observed, not in the repository)

The `iam` objects are reported on staging only. The repository has no migration for them. These queries establish the
facts that documents 10 and 11 assume, so run them first.

### IAM-1 · Shape
```sql
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns where table_schema = 'iam' order by 1, 2;

select c.conrelid::regclass, c.conname, c.contype, pg_get_constraintdef(c.oid)
from pg_constraint c where c.connamespace = 'iam'::regnamespace order by 1, 3, 2;

select tablename, indexname, indexdef from pg_indexes where schemaname = 'iam' order by 1, 2;

select tgrelid::regclass, tgname, pg_get_triggerdef(oid) from pg_trigger
where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'iam'::regnamespace);

select p.proname, pg_get_function_identity_arguments(p.oid) from pg_proc p where p.pronamespace = 'iam'::regnamespace;

-- Foreign keys between iam and public, in either direction
select conrelid::regclass child, confrelid::regclass parent, conname from pg_constraint
where contype = 'f' and (connamespace = 'iam'::regnamespace
   or confrelid in (select oid from pg_class where relnamespace = 'iam'::regnamespace));

select grantee, table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'iam' order by 1, 2, 3;
```

### IAM-2 · Backfill parity (I1, I2, I4)
Adjust the column names to the shape IAM-1 finds. The names below follow document 11 §3.1.
```sql
select (select count(*) from person) persons,
       (select count(*) from iam.account) accounts,
       (select count(*) from iam.account a left join person p on p.id = a.person_id where p.id is null) orphan_accounts,
       (select count(*) from person p where not exists (select 1 from iam.account a where a.person_id = p.id)) persons_without_account,
       (select count(*) from (select person_id from iam.account group by 1 having count(*) > 1) d) persons_with_2plus_accounts;

-- Credential drift since the backfill (booleans only; no hash leaves the database)
select count(*) filter (where md5(coalesce(p.password_hash,'')) =  md5(coalesce(a.password_hash,''))) same_hash,
       count(*) filter (where md5(coalesce(p.password_hash,'')) <> md5(coalesce(a.password_hash,''))) drifted_hash,
       count(*) filter (where p.must_change_password is distinct from a.must_change_password) drifted_must_change,
       count(*) filter (where p.locked_until is distinct from a.locked_until) drifted_lock
from person p join iam.account a on a.person_id = p.id;

-- Role parity: the legacy role must be exactly the one live grant
select p.id person_id, p.role legacy_role,
       array_agg(r.role order by r.role) filter (where r.ended_at is null) live_grants
from person p join iam.account a on a.person_id = p.id
left join iam.account_role r on r.account_id = a.id
group by p.id, p.role
having (array_agg(r.role) filter (where r.ended_at is null)) is distinct from array[p.role];

select code from iam.role order by 1;
select pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'person'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%';

select status, count(*) from iam.account group by 1;   -- what "blocked" means today
```

### IAM-3 · Login-string collision report (input to phase 3 decisions)
Run once per company database. Set `:dom` to that company's `bishnoi_control.company.login_domain`.
```sql
with seat_now as (
  select s.id seat_id, lower(s.login) login,
         (select h.person_id from seat_holder h
           where h.seat_id = s.id and h.kind = 'holder'
             and h.starts_on <= (now() at time zone 'Asia/Manila')::date
             and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
           order by h.starts_on, h.id limit 1) holder_id
  from seat s where s.login is not null and s.active),
candidates as (
  select login alias, 'seat' kind, holder_id person_id from seat_now where holder_id is not null
  union all
  select login || '@' || lower(:'dom'), 'seat_full', holder_id from seat_now
   where holder_id is not null and position('@' in login) = 0
  union all
  select lower(btrim(email)), 'email', id from person where email is not null)
select alias, array_agg(distinct kind) kinds, array_agg(distinct person_id) person_ids
from candidates group by alias having count(distinct person_id) > 1 order by alias;
```
Expected on production 2MG: at least the `fin1@2mginc.com` row, with person IDs 5 and 116.

### IAM-4 · Shadow resolver (invariant I3)
This approximates the legacy order: the seat holder first, then the email (`app.ts:481-490`; `org/service.ts:129-151`).
It runs for every known login string and compares the result with the alias table that phase 3 builds.
```sql
with strings as (
  select lower(s.login) typed from seat s where s.login is not null
  union select lower(email) from person where email is not null),
legacy as (
  select t.typed,
    coalesce(
      (select h.person_id from seat s join seat_holder h on h.seat_id = s.id
        where s.active and lower(s.login) in (t.typed, split_part(t.typed, '@', 1))
          and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by h.starts_on, h.id limit 1),
      (select p.id from person p where lower(p.email) = t.typed limit 1)) legacy_person
  from strings t)
select l.typed, l.legacy_person, a.person_id new_person
from legacy l
left join iam.account_login_alias x on x.alias = l.typed and x.valid_to is null
left join iam.account a on a.id = x.account_id
where l.legacy_person is distinct from a.person_id
order by 1;
```
Caveat: the domain match (`split_part`) is a simplification. Align it with `personOfSeatLogin`'s exact rule (03 §4)
before relying on it. Zero rows is the exit criterion for phase 4.

## §PARITY: invariants for every migration step

Take a snapshot before and after each step, then compare the two.
```sql
select 'person' t, count(*), md5(string_agg(id::text, ',' order by id)) from person
union all select 'employee', count(*), md5(string_agg(person_id::text || ':' || coalesce(employee_code,''), ',' order by person_id)) from employee
union all select 'seat_holder', count(*), md5(string_agg(id::text, ',' order by id)) from seat_holder
union all select 'sales_order', count(*), md5(string_agg(id::text, ',' order by id)) from sales_order;

-- I5: compare before and after
select relname, n_tup_del from pg_stat_user_tables where schemaname = 'public' and n_tup_del > 0 order by 2 desc;

-- I2 fingerprint (a digest of digests, never the hashes)
select md5(string_agg(id::text || ':' || md5(coalesce(password_hash,'')), ',' order by id)) from person;
```

---

## §SCHEMA: copied from 01-DATABASE-SCHEMA.md (9. Read-only queries to verify this reconstruction on a live database)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run each on every company database (and Q1 on the control database). None of them changes anything.

```sql
-- Q1. Headline counts (expected on a company database: 203 tables, 2344 columns, 492 FKs, 202 PKs, 61 unique
--     constraints, 389 CHECKs, 502 indexes, 4 views, 20 functions, 9 triggers).
select
  (select count(*) from pg_tables where schemaname = 'public')                                        as tables,
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name in (select tablename from pg_tables where schemaname = 'public'))                  as columns,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'f')                                                    as foreign_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'p')                                                    as primary_keys,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'u')                                                    as unique_constraints,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where n.nspname = 'public' and c.contype = 'c')                                                    as check_constraints,
  (select count(*) from pg_indexes where schemaname = 'public')                                        as indexes,
  (select count(*) from pg_views where schemaname = 'public')                                          as views,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') as functions,
  (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and not t.tgisinternal)                                                 as triggers,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S')                                                    as sequences;

-- Q2. Migrations applied: expect 190 rows, newest 0190_finance_automations.sql, and no old names
--     from migrate.ts RENAMED (0131_session_workspace.sql ... 0181_finance_automations.sql).
select count(*) as applied, min(name) as first, max(name) as last, max(applied_at) as last_at
from schema_migration;
select name from schema_migration
where name not in (select name from schema_migration where name ~ '^[0-9]{4}_')   -- odd names
   or name in ('0131_session_workspace.sql','0132_person_pin.sql','0133_own_passwords.sql',
               '0134_profile_and_two_step.sql','0135_sign_ups.sql','0149_tender_find_ask.sql',
               '0150_tender_find_ask_portal.sql','0177_acting_and_activity_log.sql',
               '0180_bigint_money.sql','0181_finance_automations.sql');

-- Q3. Every column, to diff against document 01 section 4.
select table_name, ordinal_position, column_name, data_type, udt_name,
       character_maximum_length, numeric_precision, numeric_scale,
       is_nullable, column_default, is_identity, identity_generation, is_generated
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- Q4. Every constraint with its definition (names prove the reconstructed default names).
select c.conrelid::regclass as table_name, c.conname, c.contype,
       pg_get_constraintdef(c.oid) as definition,
       case c.confdeltype when 'a' then 'no action' when 'r' then 'restrict' when 'c' then 'cascade'
                          when 'n' then 'set null' when 'd' then 'set default' end as on_delete
from pg_constraint c join pg_namespace n on n.oid = c.connamespace
where n.nspname = 'public'
order by 1, 3, 2;

-- Q5. Every index with its definition.
select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2;

-- Q6. A fingerprint of the whole structure: run on every company database; all must be equal.
select md5(string_agg(x, '|' order by x)) as structure_md5, count(*) as items from (
  select 'col:' || table_name || '.' || column_name || ':' || udt_name || ':' || is_nullable || ':' || coalesce(column_default, '') as x
    from information_schema.columns where table_schema = 'public'
  union all
  select 'con:' || conrelid::regclass || '.' || conname || ':' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'idx:' || indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
) s;

-- Q7. Foreign keys whose referencing columns are not the leading columns of any index
--     (partial indexes count as covering here; expected: 311 rows, document 02 Appendix A parts 1-2).
select c.conrelid::regclass as child, c.conname,
       array_agg(a.attname order by k.ord) as fk_columns, c.confrelid::regclass as parent
from pg_constraint c
cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
where c.contype = 'f' and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] @> c.conkey
      and (string_to_array(i.indkey::text, ' ')::int2[])[1:array_length(c.conkey, 1)] <@ c.conkey)
group by c.conrelid, c.conname, c.confrelid
order by 1, 2;

-- Q8. Foreign keys with an ON DELETE action other than NO ACTION (expected: one, order_pick -> order_item, SET NULL).
select conrelid::regclass, conname, pg_get_constraintdef(oid)
from pg_constraint
where contype = 'f' and connamespace = 'public'::regnamespace and confdeltype <> 'a';

-- Q9. Tables without a primary key (expected: book_ledger only).
select c.relname from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and not exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p');

-- Q10. Views, functions and triggers.
select viewname from pg_views where schemaname = 'public' order by 1;
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.provolatile, l.lanname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
where n.nspname = 'public' order by 1;
select tgrelid::regclass as table_name, tgname, pg_get_triggerdef(oid) as definition
from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
order by 1, 2;

-- Q11. Data steps: which ran and how.
select name, outcome, ran_at from data_step order by ran_at;

-- Q12. Size and use: rows (estimate), size, sequential vs index scans, to rank the missing-index work.
select s.relname, c.reltuples::bigint as est_rows, pg_size_pretty(pg_total_relation_size(c.oid)) as total_size,
       s.seq_scan, s.seq_tup_read, s.idx_scan, s.n_tup_ins, s.n_tup_upd, s.n_tup_del
from pg_stat_user_tables s join pg_class c on c.oid = s.relid
where s.schemaname = 'public'
order by pg_total_relation_size(c.oid) desc;

-- Q13. Indexes never used since statistics were last reset (candidates for removal, check first).
select s.relname as table_name, s.indexrelname as index_name, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) as size, i.indisunique
from pg_stat_user_indexes s join pg_index i on i.indexrelid = s.indexrelid
where s.schemaname = 'public' and s.idx_scan = 0
order by pg_relation_size(s.indexrelid) desc;

-- Q14. Money columns still 32-bit integer (centavos overflow at 2,147,483,647 = PHP 21.47 million).
select table_name, column_name, data_type from information_schema.columns
where table_schema = 'public' and data_type = 'integer'
  and column_name ~ '(amount|price|total|salary|allowance|gross|net|tax|paid|credited|balance|points)'
order by 1, 2;

-- Q15. Rows deleted so far from tables that hold history (non-zero means hard deletes happen).
select relname, n_tup_del from pg_stat_user_tables
where schemaname = 'public' and n_tup_del > 0 order by n_tup_del desc;
```

---

## §AUTH: copied from 03-AUTHENTICATION-FLOW.md (11. Read-only SQL for verification)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All of these are `SELECT` only. Run them as a read-only role, or inside `begin transaction read only; … rollback;`.
None of them returns emails or password hashes.

**Q0 – control registry** (database `bishnoi_control`):
```sql
select org_id, code, login_domain, database is null as is_home, paused_at is not null as paused
from company order by id;
```

**Q1 – every seat login equal to a person's email, in the same company.** Run in **each** company database,
with `:dom` set to that company's `login_domain` from Q0 (`\set dom '2mginc.com'` for the home company):
```sql
select s.id as seat_id, lower(s.login) as seat_login, s.active as seat_active,
       p.id as email_person_id, p.active as email_person_active,
       (select h.person_id from seat_holder h
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_today,
       (select hp.active from seat_holder h join person hp on hp.id = h.person_id
         where h.seat_id = s.id and h.kind = 'holder'
           and h.starts_on <= (now() at time zone 'Asia/Manila')::date
           and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
         order by h.starts_on, h.id limit 1) as holder_active
from seat s
join person p on lower(p.email) = lower(s.login) || '@' || lower(:'dom')
where s.login is not null
order by s.active desc, s.id;
-- Rows where holder_today <> email_person_id and seat_active and holder_active are SHADOWED emails.
```

**Q1b – cross-company variant (AUTH-03).** In company B, find active people whose email is on company A's domain:
```sql
select lower(split_part(email, '@', 1)) as local_part, id, active
from person where lower(email) like '%@' || lower(:'dom_a');
```
Then in company A, check whether any of those local parts is an active seat login:
```sql
select lower(login) from seat where active and lower(login) = any(:'local_parts'::text[]);
```

**Q1c – other anomalies in the namespace** (each company database):
```sql
select id, login from seat where login like '%@%';                                  -- can never match a seat lookup
select lower(login) as login, count(*) from seat where login is not null group by 1 having count(*) > 1;  -- reuse across inactive seats
select count(*) as people_without_email_or_seat from person p
 where p.active and p.email is null
   and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active and s.login is not null
                   where h.person_id = p.id and h.kind = 'holder'
                     and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                     and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));
```

**Q2 – which database holds person 116's email** (each company database):
```sql
select current_database() as db,
       exists (select 1 from person where lower(email) = 'fin1@2mginc.com') as has_email,
       (select id from person where lower(email) = 'fin1@2mginc.com') as person_id,
       (select active from person where lower(email) = 'fin1@2mginc.com') as active;
```

**Q3 – seat `fin1` and the two people** (the 2MG database):
```sql
select s.id as seat_id, s.active as seat_active, s.module, h.id as holder_row, h.person_id, h.kind,
       h.starts_on, h.ends_on
from seat s left join seat_holder h on h.seat_id = s.id
where lower(s.login) = 'fin1' order by s.id, h.starts_on, h.id;

select id, role, active, password_pending, must_change_password, failed_logins, locked_until,
       last_sign_in_at, lower(email) = 'fin1@2mginc.com' as email_is_fin1
from person where id in (5, 116);

select h.person_id, h.seat_id, s.login as seat_login, s.active as seat_active, h.kind, h.starts_on, h.ends_on
from seat_holder h join seat s on s.id = h.seat_id
where h.person_id in (5, 116) order by h.person_id, h.starts_on;

select person_id, on_at is not null as two_step_on, failed, locked_until
from person_two_step where person_id in (5, 116);
```

**Q4 – evidence of the effect** (the 2MG database):
```sql
select at, kind, doer_id, through_id, ip is not null as has_ip
from activity_log
where kind in ('sign_in', 'sign_in_failed') and doer_id in (5, 116)
order by at desc limit 100;

select count(*) as failed_tries_typed_as_fin1
from activity_log where kind = 'sign_in_failed' and what like '%(login "fin1@2mginc.com")%';
```

**Q5 – how the email was set** (the 2MG database). Only `what` and the time are shown. The `changes` JSON is left out because it holds emails.
```sql
select at, by_person, kind, what from hr_event where person_id in (5, 116) and kind in ('login', 'joined') order by at;
select created_at, by_person, kind, detail from account_event where person_id in (5, 116) order by id;
```

**Q6 – session hygiene (AUTH-07, AUTH-08, AUTH-09)** (each company database):
```sql
select count(*) filter (where viewed_by is not null and acting_since is null
                         and expires_at > created_at + interval '2 hours 5 minutes') as long_look_sessions,
       count(*) filter (where viewed_by is null and created_at < now() - interval '60 days') as sessions_older_than_60d,
       count(*) filter (where desk is not null) as desk_sessions
from session where expires_at > now();
```

---

---

## §AUTHZ: copied from 04-IAM-AND-AUTHORIZATION.md (9. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All statements are `select`-only. They return ids, roles and counts — no names, emails or pay. Run inside
`begin transaction read only; … rollback;`.

```sql
-- V1. Role constraints as installed
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conname in ('person_role_check','seat_module_check','seat_request_module_check','session_desk_check',
                  'desk_shift_desk_check','order_assignment_desk_check')
order by 1, 2;

-- V2. Role distribution
select role, active, count(*) from person group by role, active order by role, active;

-- V3. person.role differs from the main seat's module (projectOrg drift; top roles excluded)
with today as (select (now() at time zone 'Asia/Manila')::date d),
main as (
  select distinct on (h.person_id) h.person_id, s.module
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, m.module
from person p join main m on m.person_id = p.id
where p.active and p.role <> m.module and p.role not in ('ceo','admin') and m.module not in ('ceo','admin');

-- V4. Active people with a working role but no current seat (AUTHZ-02)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select p.role, count(*) as people
from person p, today
where p.active and p.role not in ('ceo','admin')
  and not exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active
                  where h.person_id = p.id and h.kind = 'holder'
                    and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d))
group by p.role order by 2 desc;

-- V5. People holding seats of different modules today (multi-role candidates)
with today as (select (now() at time zone 'Asia/Manila')::date d)
select h.person_id, array_agg(distinct s.module order by s.module) as modules
from seat_holder h join seat s on s.id = h.seat_id and s.active, today
where h.kind = 'holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
group by h.person_id having count(distinct s.module) > 1;

-- V6. Possible duplicate person rows used as "second accounts" (counts only)
select count(*) as names_with_more_than_one_active_row
from (select lower(trim(name)) from person where active group by 1 having count(*) > 1) x;

-- V7. Live sessions by role, workspace, desk, viewing, acting
select p.role, s.workspace, s.desk, (s.viewed_by is not null) as viewing,
       (s.acting_since is not null) as acting, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now()
group by 1,2,3,4,5 order by 1,2;

-- V8. Sessions whose workspace does not belong to the person's role
select s.workspace, p.role, count(*)
from session s join person p on p.id = s.person_id
where s.expires_at > now() and s.workspace is not null
  and not (s.workspace = case p.role when 'medrep' then 'sales' when 'team_lead' then 'leads'
        when 'manager' then 'heads' when 'staff' then 'office' else p.role end
       or (s.workspace = 'books' and p.role in ('finance','ceo','admin')))
group by 1,2;

-- V9. Management approver scope (null = all divisions, AUTHZ-11)
select (approves is null) as approves_all, cardinality(approves) as n_divisions, count(*)
from person where active and role = 'management' group by 1,2;

-- V10. Self-approval evidence (AUTHZ-07)
select count(*) filter (where approved_by = raised_by)  as approved_own_raised,
       count(*) filter (where approved_by = medrep_id)  as approved_own_sale
from sales_order where approved_by is not null;
select count(*) as pay_changes_decided_on_own_pay from pay_change where decided_by = person_id;
select count(*) as pay_changes_decided_by_asker  from pay_change where decided_by = asked_by;

-- V11. Top accounts and who holds them (ids only)
select id, role, active from person where role in ('ceo','admin','hr') order by role, id;

-- V12. Admin acting / viewing volume in the activity log (last 30 days)
select kind, count(*) from activity_log
where at > now() - interval '30 days' and kind in ('act_start','act_end','act_refused','look_start','look_end')
group by kind;
select count(*) as changes_through_another_account
from activity_log where at > now() - interval '30 days' and kind = 'change' and through_id is not null;

-- V13. Activity lines whose session row no longer exists (AUTHZ-04 attribution loss)
select count(*) from activity_log a
where a.session_id is not null and not exists (select 1 from session s where s.id = a.session_id);

-- V14. Database functions that read a role (AUTHZ-06)
select n.nspname, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog','information_schema')
  and p.prosrc ~* '\m(p|person|q|b|dp)\.role\M|\mrole\s*(=|in|<>)'
order by 1,2;
select tgrelid::regclass, tgname, tgfoid::regproc from pg_trigger
where not tgisinternal and tgname in ('order_step_moved','order_seat','order_status_since');

-- V15. IAM foundation on staging (Observed / Unverified)
select table_schema, table_name from information_schema.tables where table_schema = 'iam' order by 2;
select table_name, column_name, data_type, is_nullable from information_schema.columns
where table_schema = 'iam' order by table_name, ordinal_position;
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint
where connamespace = 'iam'::regnamespace order by 1, 2;
-- Only after V15 confirms the columns (names below are the design's, not verified):
-- select count(*) from person p where p.active and not exists (select 1 from iam.account a where a.person_id = p.id);
-- select a.person_id, count(*) from iam.account_role r join iam.account a on a.id = r.account_id
--   where r.ended_at is null group by 1 having count(*) > 1;
-- select count(*) from iam.account_role r join iam.account a on a.id = r.account_id join person p on p.id = a.person_id
--   where r.ended_at is null and r.role <> p.role;   -- grants that differ from today's person.role
```

---

---

## §MC: copied from 05-MULTI-COMPANY-ARCHITECTURE.md (13. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run each block on the database named. All statements are `select`/`show`; none print secrets.
Where personal data would show, the queries return hashes or counts only.

#### 13.1 Server level (any DB, e.g. `postgres`)

```sql
show max_connections;
select datname, pg_size_pretty(pg_database_size(datname)) as size
  from pg_database where not datistemplate order by 1;
select datname from pg_database where datname ~ '^co_' order by 1;   -- compare with company.database
select rolname, rolsuper, rolcreatedb, rolcanlogin from pg_roles where rolname = current_user;
select datname, usename, application_name, state, count(*)
  from pg_stat_activity group by 1,2,3,4 order by 1,2;
select datname, count(*) as connections from pg_stat_activity group by 1 order by 2 desc;
```

#### 13.2 `bishnoi_control`

```sql
select name, applied_at from schema_migration order by name;
select id, org_id, code, login_domain, database, paused_at is not null as paused, created_at
  from company order by id;
select count(*) filter (where database is null) as home_rows,
       count(*) filter (where database is not null and database !~ '^co_[1-9][0-9]{5}$') as odd_names
  from company;
select id, login_id, active, failed_tries, locked_until, totp_sealed is not null as has_totp,
       last_sign_in_at, created_at
  from control_person order by id;
select count(*) as sessions, count(*) filter (where expires_at < now()) as expired,
       max(created_at) as newest from control_session;
select what, count(*), max(at) from control_event group by 1 order by 3 desc;
select e.at, e.what, co.code from control_event e left join company co on co.id = e.company_id
  where e.what in ('added','changed','paused','resumed','admin_password','panel_login_made')
  order by e.at desc limit 50;
```

#### 13.3 Each company DB (`postgres` and `co_749607`; staging: `bishnoi_staging`, `co_749607`)

```sql
-- schema parity: compare the two results between DBs
select count(*) as migrations, max(name) as last from schema_migration;
select name from schema_migration order by name;
select name, outcome, ran_at from data_step order by ran_at;

-- the company's own identity in its DB
select key, value->>'name' as name, updated_by is not null as saved from setting where key = 'company';
select company, registered_name, tin is not null as has_tin, is_tamp from bir_taxpayer_profile order by 1;
select company, count(*) from finance_account_map group by 1 order by 1;
select name, value from counter where name like 'invoice:%' order by 1;

-- in-row company codes (MC-03, MC-04)
select company, count(*) as employees, count(*) filter (where employee_code is not null) as with_code
  from employee group by 1 order by 1;
select company, left(upper(employee_code), 4) as prefix, count(*)
  from employee where employee_code is not null group by 1,2 order by 1,2;
select invoice_from, count(*) from sales_order group by 1 order by 1;
select invoice_from, count(*) from invoice group by 1 order by 1;
select company, count(*) from book_doc group by 1 order by 1;
select company, count(*) from hr_document group by 1 order by 1;

-- identifiers for cross-company clash checks (hashes only; compare lists between DBs offline)
select md5(lower(email)) as email_hash from person where active and email is not null order by 1;
select md5(lower(login)) as seat_login_hash from seat where active and login is not null order by 1;
select kind, md5(key) as account_hash, active from channel_account order by 1,2;

-- people and sessions
select role, active, count(*) from person group by 1,2 order by 1,2;
select count(*) as sessions, count(*) filter (where expires_at > now()) as live from session;

-- demo data present (MC-09)
select count(*) as demo_customers from customer where note like 'Demo · 1 Dec%';  -- DEMO_MARK, demo/ceo-demo.ts:28

-- files held as bucket keys vs bytes (MC-12)
select table_name from information_schema.columns
  where table_schema = 'public' and column_name = 'key' and data_type = 'text' order by 1;
```

For the clash check, the same `email_hash` or `seat_login_hash` appearing in both company outputs
confirms MC-06 in practice.

---

---

## §HR: copied from 06-HR-AND-ORGANIZATION.md (8. Read-only verification SQL (live))

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

```sql
-- V1. person.role differs from the module of their deciding seat today (excluding top roles)
with today as (select (now() at time zone 'Asia/Manila')::date d),
seat_now as (
  select distinct on (h.person_id) h.person_id, s.id seat_id, s.module, s.title, s.area_id, s.boss_id
  from seat_holder h join seat s on s.id = h.seat_id and s.active, today
  where h.kind='holder' and h.starts_on <= today.d and (h.ends_on is null or h.ends_on >= today.d)
  order by h.person_id, s.lead desc, h.starts_on, h.id)
select p.id, p.role, sn.module, p.title, sn.title as seat_title,
       p.area_id, sn.area_id as seat_area, p.reports_to, sn.boss_id
from person p join seat_now sn on sn.person_id = p.id
where p.active and (
  (p.role <> sn.module and p.role not in ('ceo','admin') and sn.module not in ('ceo','admin'))
  or p.title is distinct from sn.title
  or p.area_id is distinct from sn.area_id
  or (p.reports_to is distinct from sn.boss_id and sn.boss_id is distinct from p.id));

-- V2. Seats with more than one holder in force today, and overlapping holder intervals at any time
select seat_id, count(*) from seat_holder
where kind='holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

select a.seat_id, a.id, b.id, a.starts_on, a.ends_on, b.starts_on, b.ends_on
from seat_holder a join seat_holder b on a.seat_id = b.seat_id and a.id < b.id
 and a.kind='holder' and b.kind='holder'
 and daterange(a.starts_on, a.ends_on, '[]') && daterange(b.starts_on, b.ends_on, '[]')
where coalesce(a.ends_on, 'infinity') >= a.starts_on and coalesce(b.ends_on, 'infinity') >= b.starts_on;

-- V3. More than one acting cover in force on a seat; more than one active lead seat per unit
select seat_id, count(*) from seat_holder
where kind='acting' and starts_on <= current_date and (ends_on is null or ends_on >= current_date)
group by seat_id having count(*) > 1;
select unit_id, count(*) from seat where active and lead group by unit_id having count(*) > 1;

-- V4. Active people with no seat in force who still carry org fields (frozen projection, HR-04)
select p.id, p.role, p.area_id, p.channel_id, p.reports_to
from person p
where p.active and p.role not in ('ceo','admin','hr')
  and not exists (select 1 from seat_holder h where h.person_id = p.id and h.kind='holder'
                  and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))
  and (p.area_id is not null or p.reports_to is not null or p.channel_id is not null);

-- V5. Two or more active people sharing one area (stale area_id)
select area_id, count(*) from person where active and area_id is not null group by area_id having count(*) > 1;

-- V6. person.active vs employee.status; persons without employee; employee without person row is impossible (FK)
select p.id, p.active, e.status from person p join employee e on e.person_id = p.id
where (p.active and e.status = 'left') or (not p.active and e.status = 'active');
select p.id, p.role, p.active from person p
where not exists (select 1 from employee e where e.person_id = p.id) and p.role <> 'admin';

-- V7. Shell accounts swallowed by ensureRecords (HR-03): employee rows with no creator, no seat ever, role staff
select p.id, p.role, e.created_by, e.hire_date, p.created_at
from person p join employee e on e.person_id = p.id
where p.active and p.role = 'staff' and e.created_by is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id);

-- V8. hire_date disagreeing with the first holding; left_on disagreeing with the last
select e.person_id, e.hire_date, min(h.starts_on) first_seat, e.left_on, max(h.ends_on) last_end
from employee e left join seat_holder h on h.person_id = e.person_id and h.kind='holder'
group by e.person_id, e.hire_date, e.left_on
having e.hire_date is distinct from min(h.starts_on)
    or (e.left_on is not null and e.left_on is distinct from max(h.ends_on));

-- V9. Leave approver snapshot disagreeing with the current reporting line (pending requests)
select l.id, l.person_id, l.approver_id, p.reports_to
from person_leave l join person p on p.id = l.person_id
where l.status = 'asked' and l.approver_id is distinct from p.reports_to;

-- V10. Management people with null "approves" (= every division) and stale approves on non-Management
select id, role, approves from person where active and role = 'management' and approves is null;
select id, role, approves from person where approves is not null and role <> 'management';

-- V11. Orders whose credited person today differs from the seller who held the seat on the order day (HR-02 size)
select count(*) from sales_order o
where o.seat_id is not null and o.status not in ('draft','cancelled')
  and (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
         order by h.starts_on desc, h.id desc limit 1)
   is distinct from
      (select h.person_id from seat_holder h where h.seat_id=o.seat_id and h.kind='holder'
         and h.starts_on <= (o.created_at at time zone 'Asia/Manila')::date
         and (h.ends_on is null or h.ends_on >= (o.created_at at time zone 'Asia/Manila')::date)
         order by h.starts_on desc, h.id desc limit 1);

-- V12. sales_target vs seat_target for the current holder this month (HR-08)
select h.person_id, s.id seat_id, st.amount seat_amt, pt.amount person_amt, st.tlb, pt.tlb, st.billed, pt.billed
from seat_holder h join seat s on s.id=h.seat_id and s.active
join seat_target st on st.seat_id=s.id and st.month=date_trunc('month', current_date)::date
left join sales_target pt on pt.person_id=h.person_id and pt.month=st.month
where h.kind='holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
  and (pt.amount is distinct from st.amount or pt.tlb is distinct from st.tlb or pt.billed is distinct from st.billed);

-- V13. person.title differing from employee.position (HR-01) and positions not on HR's list
select p.id, p.title, e.position from person p join employee e on e.person_id=p.id
where p.active and e.position is not null and e.position <> coalesce(p.title,'');
select distinct s.title from seat s where s.active
  and not exists (select 1 from hr_position hp where lower(hp.name)=lower(trim(s.title)) and hp.archived_at is null);

-- V14. Org-unit cycles (no database check) and channel heads that disagree with the projection
with recursive up(start, id, depth) as (
  select id, parent_id, 1 from org_unit where parent_id is not null
  union all select up.start, u.parent_id, up.depth+1 from up join org_unit u on u.id=up.id
  where u.parent_id is not null and up.depth < 60)
select distinct start from up where id = start;

-- V15. Duplicate employee codes across companies (index is per company)
select upper(employee_code), count(*), array_agg(distinct company)
from employee where employee_code is not null group by 1 having count(*) > 1;
```

---

---

## §BIZ: copied from 07-BUSINESS-MODULES.md (7. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

All `select` only. Run per company database.

```sql
-- V1 (BIZ-01) Orders whose stored seat differs from what fillOrderSeats' first rule would pick today.
select o.id, o.code, o.seat_id,
  (select h.seat_id from seat_holder h join seat s on s.id = h.seat_id and s.active and s.area_id is not null
    where h.person_id = o.medrep_id and h.kind = 'holder'
      and h.starts_on <= (now() at time zone 'Asia/Manila')::date
      and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
    order by h.starts_on, h.id limit 1) as medrep_seat_today
from sales_order o where o.status <> 'cancelled' limit 200;
select count(*) filter (where seat_id is null) as no_seat, count(*) from sales_order;

-- V2 (BIZ-02) Zoho invoices without a seat, and Zoho names not mapped.
select coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name') as name, count(*), sum(d.total)
from book_doc d left join zoho_seller zs on zs.name = coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')
where d.kind = 'invoice' and d.zoho_id is not null and zs.seat_id is null group by 1 order by 3 desc nulls last;

-- V3 (BIZ-02/BIZ-14) Orders whose stored division differs from what their seat gives today.
select o.division, seat_division(o.seat_id) as today, count(*)
from sales_order o where o.seat_id is not null and o.status <> 'cancelled'
group by 1, 2 having o.division is distinct from seat_division(o.seat_id);

-- V4 (BIZ-03/BIZ-10) People holding more than one seat today, and their single projected role.
select p.id, p.role, array_agg(s.module order by s.id) as seat_modules, count(*)
from seat_holder h join seat s on s.id = h.seat_id and s.active join person p on p.id = h.person_id
where h.starts_on <= (now() at time zone 'Asia/Manila')::date
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
group by p.id, p.role having count(*) > 1;

-- V5 (BIZ-03) Who receives Finance/Dispatch bells today.
select role, count(*) from person where active and role in ('finance', 'dispatch', 'management') group by role;

-- V6 (BIZ-04) Who counts as "the PAP person", and open PAP cases per person.
select p.id, p.active, (select count(*) from lead l where l.assigned_to = p.id and l.desk = 'pap' and l.state = 'open') as open_cases
from person p where p.role = 'medrep' and p.channel_id = (select id from channel where code = 'PAP');
select count(*) from lead l join person p on p.id = l.assigned_to where l.desk = 'pap' and l.state = 'open' and not p.active;

-- V7 (BIZ-05) Customers edited after their invoices were issued (name/TIN may differ on reprint).
-- (no updated_at on customer: check the activity log for customer changes after invoice dates)
select count(*) from activity_log a where a.path like '/api/customers/%' and a.method in ('PUT', 'PATCH', 'POST');

-- V8 (BIZ-06) Enquiries handed to PAP whose origin agent is no longer on the desk.
select count(*) from lead l join person p on p.id = l.origin_person_id
where l.desk = 'pap' and not (p.role in ('online', 'admin')
  or (p.role = 'medrep' and p.channel_id = (select id from channel where code = 'ONLINE')));

-- V9 (BIZ-07) Months where the three target stores disagree.
select t.month, sum(t.amount) as seat_targets,
  (select sum(amount) from sales_target st where st.month = t.month) as person_targets,
  (select sum(target) from target_sheet_row r where r.month = t.month) as sheet_targets
from seat_target t group by t.month order by t.month;

-- V10 (BIZ-08) Area names that contain a current holder's name.
select a.id, a.name, p.name as holder
from area a join seat s on s.area_id = a.id and s.active
join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null
join person p on p.id = h.person_id where position(lower(p.name) in lower(a.name)) > 0;

-- V11 (BIZ-09) In-database company codes in use.
select invoice_from, count(*) from sales_order group by 1;
select company, count(*) from employee group by 1;
select company, count(*) from book_doc group by 1;

-- V12 (BIZ-10) Projection drift: person.reports_to/area_id vs seats today (run just before a tick).
select p.id, p.area_id, s.area_id as seat_area
from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
join seat s on s.id = h.seat_id and s.active where p.area_id is distinct from s.area_id;

-- V13 (BIZ-12) Person-owned work held by inactive people.
select 'b2b_nbd' k, count(*) from b2b_account b join person p on p.id = b.nbd_id where not p.active and b.dropped_at is null
union all select 'b2b_crr', count(*) from b2b_account b join person p on p.id = b.crr_id where not p.active and b.dropped_at is null
union all select 'lead', count(*) from lead l join person p on p.id = l.assigned_to where not p.active and l.state = 'open'
union all select 'sample_stock', count(*) from sample_stock x join person p on p.id = x.person_id where not p.active
union all select 'complaint', count(*) from complaint c join person p on p.id = c.owner_id where not p.active
union all select 'tender', count(*) from tender t join person p on p.id = t.owner_id where not p.active;

-- V14 (BIZ-16) Index coverage on person/seat FK columns, from the catalogue.
select c.conrelid::regclass as tbl, a.attname as col
from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and c.confrelid in ('person'::regclass, 'seat'::regclass)
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- V15 (BIZ-17) People with more than one scored seat in a month (by visits/orders per seat).
select o.medrep_id, date_trunc('month', o.created_at) m, count(distinct o.seat_id)
from sales_order o where o.status <> 'cancelled' group by 1, 2 having count(distinct o.seat_id) > 1;
```

---

---

## §PERF: copied from 08-BACKEND-AND-PERFORMANCE.md (17. Read-only SQL to measure on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run per company database (`co_<orgId>` and the home database) with a read-only role. All are SELECT
or SHOW. None prints personal data.

```sql
-- 1. Foreign keys without an index whose first column is the FK column
select c.conrelid::regclass as table_name, a.attname as column_name
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and array_length(c.conkey, 1) = 1
  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
order by 1, 2;

-- 2. Biggest tables and their growth candidates
select relname, n_live_tup, n_dead_tup, pg_size_pretty(pg_total_relation_size(relid)) as total_size,
       seq_scan, idx_scan, last_autovacuum, last_autoanalyze
from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 30;

-- 3. Tables read mostly by sequential scans
select relname, seq_scan, seq_tup_read, idx_scan, n_live_tup
from pg_stat_user_tables where seq_scan > 0 order by seq_tup_read desc limit 20;

-- 4. Expired sessions never cleaned
select count(*) filter (where expires_at <= now()) as expired,
       count(*) filter (where expires_at > now()) as live,
       count(*) filter (where desk is not null and expires_at > now()) as live_desk_screens
from session;

-- 5. Activity log volume per day (last 30 days)
select (at at time zone 'Asia/Manila')::date as day, kind, count(*)
from activity_log where at > now() - interval '30 days' group by 1, 2 order by 1 desc, 3 desc;

-- 6. Slow screens recorded by the app itself
select method, path, count(*) as slow_calls,
       percentile_cont(0.5) within group (order by ms) as p50_ms, max(ms) as max_ms,
       round(avg(queries)) as avg_queries
from slow_request where at > now() - interval '14 days'
group by 1, 2 order by slow_calls desc limit 30;

-- 7. Deadlocks and conflicts since stats reset
select datname, deadlocks, conflicts, xact_commit, xact_rollback, stats_reset
from pg_stat_database where datname = current_database();

-- 8. Connections now (run on the server, any database)
select datname, usename, state, count(*) from pg_stat_activity group by 1, 2, 3 order by 4 desc;
show max_connections;

-- 9. Timeouts in force for the app's role
select name, setting from pg_settings
where name in ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout', 'deadlock_timeout');

-- 10. Orders waiting at each desk (size of the share-out lock set); adjust the status list to AT_DESK
select status, count(*) from sales_order group by status order by 2 desc;

-- 11. Reporting-line cycles (should be zero rows)
with recursive up as (
  select id as start, reports_to as at, 1 as depth, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.depth + 1, u.path || p.id
  from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and u.depth < 50)
select start, depth from up where at = start limit 20;

-- 12. Score-card duplicates (lockMonth race)
select person_id, month, (recipe = 'field') as field, count(*)
from score_month group by 1, 2, 3 having count(*) > 1;

-- 13. Most expensive statements, if pg_stat_statements is installed
select calls, round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms,
       left(regexp_replace(query, '\s+', ' ', 'g'), 160) as query
from pg_stat_statements order by total_exec_time desc limit 25;
```

---

## §SEC: copied from 09-SECURITY-AND-INTEGRITY.md (16. Read-only SQL to verify on live)

This section is copied verbatim; the doc it comes from explains each finding. Line references are to that document's context.

Run in each company database unless marked. All are SELECT/SHOW. Results are counts or ids, not
personal values.

```sql
-- 1. Seat logins that shadow a person's email local part (sign-in ambiguity, SEC-08)
select s.id as seat_id, p.id as person_id
from seat s join person p on split_part(lower(p.email), '@', 1) = lower(s.login)
where s.active and s.login is not null and p.active;

-- 2. Seats with more than one holder in force today (SEC-08, SEC-16)
select seat_id, count(*) as holders
from seat_holder
where kind = 'holder' and starts_on <= (now() at time zone 'Asia/Manila')::date
  and (ends_on is null or ends_on >= (now() at time zone 'Asia/Manila')::date)
group by seat_id having count(*) > 1;

-- 3. Possible duplicate people: same normalised name, both active (ids only)
select array_agg(id order by id) as person_ids
from person where active
group by lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) having count(*) > 1;

-- 4. Active people with no email and no seat (orphan accounts)
select count(*) from person p
where p.active and p.email is null
  and not exists (select 1 from seat_holder h where h.person_id = p.id
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date));

-- 5. Duplicate customers by phone (SEC-09)
select kind, count(*) as groups, sum(n) as rows_in_groups from (
  select kind, phone_key, count(*) as n from customer
  where active and phone_key is not null group by kind, phone_key having count(*) > 1) d
group by kind;

-- 6. Points balances below zero or out of line with entries (SEC-16)
select count(*) filter (where a.balance < 0) as negative,
       count(*) filter (where a.balance <> coalesce(e.sum, 0)) as mismatched
from points_account a left join (select account_id, sum(points) as sum from points_entry group by 1) e on e.account_id = a.id;

-- 7. Role holders by role, and how many Admins/CEOs exist (SEC-03, SEC-04)
select role, count(*) from person where active group by role order by 2 desc;

-- 8. Seat modules that grant sensitive roles, and who holds them today
select s.module, count(distinct h.person_id) as holders
from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
where s.active and s.module in ('finance', 'management', 'dispatch', 'hr', 'inventory')
group by s.module;

-- 9. Desk-screen sessions and activity attributed to desk lead seats (SEC-01, SEC-02)
select desk, count(*) as live_sessions from session where desk is not null and expires_at > now() group by desk;

-- 10. Activity-log protection still in place (SEC-06)
select tgname, tgenabled from pg_trigger where tgrelid = 'activity_log'::regclass and not tgisinternal;
select tableowner, count(*) from pg_tables where schemaname = 'public' group by tableowner;
select rolname, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user;

-- 11. Activity lines whose IP differs inside one session (X-Forwarded-For spoofing signal)
select session_id, count(distinct ip) as ips from activity_log
where session_id is not null and at > now() - interval '30 days'
group by session_id having count(distinct ip) > 3 order by 2 desc limit 20;

-- 12. Admin resets and email changes of top accounts (SEC-04)
select e.kind, count(*) from account_event e join person p on p.id = e.person_id
where p.role in ('ceo', 'admin') group by e.kind;

-- 13. Order codes per prefix (SEC-19)
select split_part(code, '-', 1) as prefix, count(*) from sales_order where code is not null group by 1;

-- 14. Reporting cycles (SEC-16; zero rows expected)
with recursive up as (
  select id as start, reports_to as at, array[id] as path from person where reports_to is not null
  union all
  select u.start, p.reports_to, u.path || p.id from up u join person p on p.id = u.at
  where p.reports_to is not null and not p.id = any(u.path) and array_length(u.path, 1) < 50)
select start from up where at = start limit 20;

-- 15. Leftover PINs (credential copy that should be gone)
select count(*) from person where pin_hash is not null;

-- 16. Same login email in two companies: run in each company DB and compare the hashes, not the emails
select md5(lower(email)) as email_hash from person where active and email is not null;
```

---
