# Accounts, users and roles: database design

Status: **proposed** (1 Dec 2026, `hr` branch). Plan section 36. Nothing built yet. The live database changes only on
Aryan's word, after a backup.

## 1. The problem

| Today | Why it is wrong |
|---|---|
| `person` holds identity, login and job in one row (17 columns) | Three owners (HR, the Admin, the org chart) write the same row; no clear boundary |
| `person.role`: one text value | A person cannot hold two roles on one login (HR and Admin, team lead and HR) |
| The role list is a `check` constraint, redefined in 4 migrations on `person` and again on `seat.module` | The same list is kept in several places and drifts; no labels, no rules attached to a role |
| `projectOrg` overwrites `person.role` from the seat | The Admin's choice is silently undone by an org chart change; no record of who gave a role |
| The login ID lives on `seat.login` | Changing seat changes the login ID; a person without a seat has no login ID |

## 2. Rules the design must keep

1. One person is one user, with **at most one account**.
2. An account holds **one or more roles**. Every grant records who gave it, when, and why it ended.
3. A seat grants its own role automatically. **CEO and Admin are never granted by a seat**, only by the Admin.
4. A sign-in works as **exactly one** of the account's roles at a time.
5. Nothing is deleted: accounts are blocked or closed, and roles are ended.
6. Today's login IDs and passwords keep working without anyone doing anything.

## 3. Entity diagram

```mermaid
erDiagram
    person ||--o| account : "has at most one"
    person ||--o| employee : "HR record"
    person ||--o{ seat_holder : "holds"
    seat   ||--o{ seat_holder : "held by"
    role   ||--o{ seat : "seat.module"
    account ||--o{ account_role : "is granted"
    role    ||--o{ account_role : "granted as"
    seat    |o--o{ account_role : "grants (source = seat)"
    account ||--o{ session : "signs in"
    role    ||--o{ session : "works as"
    account ||--o| account_two_step : "second step"
    account ||--o{ account_event : "audit"

    person {
        bigint id PK
        text name
        text email "work email, unique"
        text phone
        text title "from the seat"
        bigint channel_id FK
        bigint area_id FK
        bigint reports_to FK
        boolean active
    }
    account {
        bigint id PK
        bigint person_id FK "unique"
        text login_id "unique, lower case"
        text password_hash
        text status "active | blocked | closed"
    }
    role {
        text code PK
        text label
        boolean admin_only
    }
    account_role {
        bigint id PK
        bigint account_id FK
        text role FK
        text source "seat | admin"
        bigint seat_id FK
        timestamptz granted_at
        timestamptz ended_at
    }
    session {
        bigint id PK
        bigint account_id FK
        text role FK "the role this sign-in works as"
    }
```

## 4. Tables

Conventions are the ones this database already uses: singular snake_case names, `bigint generated always as identity`
keys, `timestamptz` named `*_at`, who did it in `*_by` referencing `person (id)`, and no deletes.

### 4.1 `role`: the list of roles, kept once

```sql
create table role (
  code        text primary key check (code ~ '^[a-z_]+$'),
  label       text not null,
  -- Granted only by the Admin, never by a seat (PLAN 35).
  admin_only  boolean not null default false,
  sort        integer not null default 0
);

insert into role (code, label, admin_only, sort) values
  ('medrep', 'MedRep', false, 10), ('team_lead', 'Team lead', false, 20), ('manager', 'Head', false, 30),
  ('management', 'Management', false, 40), ('finance', 'Finance', false, 50), ('dispatch', 'Dispatch', false, 60),
  ('inventory', 'Inventory', false, 70), ('online', 'Online desk', false, 80), ('hr', 'HR', false, 90),
  ('regulatory', 'Regulatory', false, 100), ('staff', 'Office staff', false, 110),
  ('ceo', 'CEO', true, 120), ('admin', 'Admin', true, 130);

-- The seat's role points at the same list; the four copies of the check constraint go.
alter table seat drop constraint seat_module_check;
alter table seat add constraint seat_module_role foreign key (module) references role (code);
```

### 4.2 `account`: the login, one per person

```sql
create table account (
  id               bigint generated always as identity primary key,
  person_id        bigint not null unique references person (id),
  -- What the person types to sign in. Their own; it stays when they change seat.
  login_id         text not null check (login_id = lower(login_id) and login_id ~ '^[a-z0-9._@+-]{3,64}$'),
  password_hash    text not null,
  must_change_password boolean not null default false,
  password_pending boolean not null default false,
  failed_logins    integer not null default 0 check (failed_logins >= 0),
  locked_until     timestamptz,
  status           text not null default 'active' check (status in ('active', 'blocked', 'closed')),
  status_reason    text,
  last_sign_in_at  timestamptz,
  created_at       timestamptz not null default now(),
  created_by       bigint references person (id),
  updated_at       timestamptz,
  updated_by       bigint references person (id),
  check (status = 'active' or status_reason is not null)
);
create unique index account_login_id on account (login_id);
```

### 4.3 `account_role`: which roles an account holds

```sql
create table account_role (
  id          bigint generated always as identity primary key,
  account_id  bigint not null references account (id),
  role        text not null references role (code),
  source      text not null check (source in ('seat', 'admin')),
  -- The seat holding that granted it (source = seat).
  seat_id     bigint references seat (id),
  granted_at  timestamptz not null default now(),
  granted_by  bigint references person (id),
  ended_at    timestamptz,
  ended_by    bigint references person (id),
  end_reason  text,
  check ((source = 'seat') = (seat_id is not null)),
  check (ended_at is null or ended_at >= granted_at)
);
-- A role is held at most once at a time; past grants stay as history.
create unique index account_role_once on account_role (account_id, role) where ended_at is null;
create index account_role_account on account_role (account_id) where ended_at is null;
```

The database cannot see `role.admin_only` from a `check`, so a trigger refuses a seat grant of an Admin-only role:

```sql
create function account_role_seat_guard() returns trigger language plpgsql as $$
begin
  if new.source = 'seat' and (select admin_only from role where code = new.role) then
    raise exception 'role % is granted only by the Admin', new.role;
  end if;
  return new;
end $$;
create trigger account_role_seat_guard before insert or update on account_role
  for each row execute function account_role_seat_guard();
```

### 4.4 `session`: one role per sign-in

```sql
alter table session add column account_id bigint references account (id);
alter table session add column role text references role (code);
```

At sign-in the server checks that `role` is one of the account's current grants. `me.role` is read from
`session.role`, so the 367 role checks in the server keep working unchanged.

### 4.5 Renamed for the new owner

| Today | Becomes | Why |
|---|---|---|
| `person_two_step (person_id)` | `account_two_step (account_id)` | The second step belongs to the login |
| `account_event (person_id)` | `account_event (account_id)`, plus `person_id` kept for the HR view | The audit is of the account |
| `sign_in_ticket (person_id, password_hash)` | `sign_in_ticket (account_id)` | Same |

## 5. Where each column goes

| `person` column today | Moves to | Kept on `person`? |
|---|---|---|
| name, email, phone | stays | yes: who the person is |
| title, channel_id, area_id, reports_to, schedule_id, approves | stays | yes: their job, from the seat and HR |
| active | stays | yes: the person works here (HR). The login is `account.status` |
| role | `account_role` (current grants) and `session.role` (the one in use) | dropped at the end |
| password_hash, must_change_password, password_pending, failed_logins, locked_until, last_sign_in_at | `account` | dropped at the end |
| `seat.login` | `account.login_id` (copied once) | `seat.login` stays only as the pattern for new logins |

## 6. Filling the new tables from today's data (one migration)

```sql
-- Every person who can sign in today gets one account, with the same password.
insert into account (person_id, login_id, password_hash, must_change_password, password_pending,
                     failed_logins, locked_until, status, status_reason, last_sign_in_at, created_at)
select p.id,
       lower(coalesce(
         (select s.login from seat_holder h join seat s on s.id = h.seat_id
           where h.person_id = p.id and h.kind = 'holder' and h.ends_on is null and s.login is not null
           order by h.starts_on, h.id limit 1),
         p.email,
         'user' || p.id)),
       p.password_hash, p.must_change_password, p.password_pending, p.failed_logins, p.locked_until,
       case when p.active then 'active' else 'closed' end,
       case when p.active then null else 'Left before accounts were split' end,
       p.last_sign_in_at, p.created_at
from person p;

-- Their present role becomes their first grant.
insert into account_role (account_id, role, source, seat_id, granted_at)
select a.id, p.role,
       case when h.seat_id is not null and not r.admin_only then 'seat' else 'admin' end,
       case when not r.admin_only then h.seat_id end,
       a.created_at
from account a join person p on p.id = a.person_id join role r on r.code = p.role
left join lateral (select h.seat_id from seat_holder h join seat s on s.id = h.seat_id
                    where h.person_id = p.id and h.kind = 'holder' and h.ends_on is null and s.module = p.role
                    order by h.starts_on limit 1) h on true;

-- Open sessions keep working as the role they had.
update session s set account_id = a.id, role = p.role
from account a join person p on p.id = a.person_id where a.person_id = s.person_id;
```

Before it runs, a check stops the migration if two people would get the same login ID, and lists them.

## 7. Checks kept green (`checks/integrity.ts`)

- Every active person who signs in has exactly one account (the database enforces "at most one").
- Every active account has at least one current role.
- Every current grant from a seat matches a seat the person holds today, with that seat's role.
- No open session works as a role its account no longer holds.

## 8. Order of work and the way back

| Step | What | Way back |
|---|---|---|
| 1 | Agree this design | |
| 2 | Migration: `role`, `account`, `account_role`, `session` columns, fill (section 6). `person` keeps its columns | Drop the new tables; nothing reads them yet |
| 3 | Sign-in, "Me", acting and viewing read `account` and `session.role` | Switch the reads back; `person` still has everything |
| 4 | Seats grant and end roles through `account_role`; `projectOrg` no longer writes `person.role` | Same |
| 5 | Admin's Accounts page: login ID, roles (grant and end, with reason), block and unblock | |
| 6 | Data checks, the 130-person test, the whole API and web runs | |
| 7 | Live: backup, Aryan's word, a try-out on a copy of the live data (every person signs in with the same login ID and password and sees the same screens), then live | Restore the backup |
| 8 | A later migration drops the old `person` columns, once nothing reads them | |

## 9. Decisions open

1. **Users table**: keep `person` as the users table (recommended: 255 foreign keys and about 1,000 queries use it;
   renaming buys nothing), or rename it to `users`.
2. **Login ID**: everyone keeps today's (recommended), or everyone moves to their employee ID.
3. **Switching role inside a sign-in**: from the department button without a password (recommended), or with one.
4. **Admin or CEO plus another role** on one account: allowed, granted by the Admin and logged (recommended), or not.
