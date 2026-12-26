// The Admin's accounts (docs/PLAN.md 34, 29 Nov: "Admin creates the account of the users, like an open
// shell, just an account, with security, 2FA and such inside, paired with the informations HR will
// be giving"). The Admin makes the login and its one-time password; HR gives it to a person (their
// record, employee ID and seat, hr/people.ts addJoiner). The Admin also changes a login, gives a new
// password, ends an account's sessions and resets its two-step sign-in. Every change is in the
// activity log (http.ts) and on the person's own Security list (account/events.ts).

import { sql } from "drizzle-orm";
import { hashPassword, passwordMatches } from "../auth/password";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { checkLoginEmail } from "../hr/people";
import { ROLE_LABEL, type Role } from "../people/roles";
import { ACCOUNT_ROLES, freshPassword } from "../org/service";
import type { AccountHistory, AdminAccount, AdminAccounts, Me } from "../types";
import { ACCOUNT_EVENT, type AccountEventKind, accountEvent } from "./events";

export async function listAccounts(db: Database, me: Me, asked: { q?: string | null } = {}): Promise<AdminAccounts> {
  allow(me, ACCOUNT_ROLES, "see the sign-in accounts");
  const q = asked.q?.trim() ? `%${asked.q.trim()}%` : null;
  const found = await rows<Omit<AdminAccount, "roleLabel">>(
    db,
    sql`select p.id::int as id, p.name, p.email, p.role, p.active,
        (p.active and p.role not in ('ceo', 'admin', 'hr') and not exists (select 1 from employee e where e.person_id = p.id)
          and not exists (select 1 from seat_holder h where h.person_id = p.id)) as open,
        (select s.title from seat_holder h join seat s on s.id = h.seat_id and s.active
          where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          order by h.starts_on, h.id limit 1) as seat,
        (select e.employee_code from employee e where e.person_id = p.id limit 1) as "employeeCode",
        exists (select 1 from person_two_step t where t.person_id = p.id and t.on_at is not null) as "twoStep",
        p.last_sign_in_at::text as "lastSignInAt", p.created_at::text as "madeAt",
        p.must_change_password as "mustChangePassword", p.locked_until::text as "lockedUntil",
        (select count(*) from session x where x.person_id = p.id and x.viewed_by is null and x.expires_at > now())::int as sessions,
        -- Where they work (9 Dec): a MedRep as their seat says; a team lead or manager in the field
        -- when a field MedRep seat is in the unit they lead or a unit under it (the org chart, so a
        -- lead whose people aren't linked to them yet is still right), or with no MedRep under them,
        -- as their team's line says; everyone else in the office.
        -- None for an unassigned login.
        case
          when p.role = 'medrep' then person_works(p.id)
          when p.role in ('team_lead', 'manager') then coalesce(
            -- Their team's MedRep seats: in the field when any is.
            (with recursive led as (
                select s.unit_id as id from seat_holder h join seat s on s.id = h.seat_id and s.active
                where h.person_id = p.id and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
                union
                select u.id from org_unit u join led l on u.parent_id = l.id where u.active
              )
              select case when bool_or(m.works = 'field') then 'field' else 'office' end
              from seat m join led l on l.id = m.unit_id
              where m.active and m.module = 'medrep'
              having count(*) > 0),
            -- No MedRep under them in this company (a second account's team): their team's line, as
            -- a MedRep's own falls back on it (Hospital in the field, Telesales in the office).
            (with recursive up as (
                select u.id, u.parent_id, u.channel_id, 0 as depth from org_unit u
                where u.id = (select s.unit_id from seat_holder h join seat s on s.id = h.seat_id and s.active
                  where h.person_id = p.id and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
                  order by s.lead desc, h.starts_on, h.id limit 1)
                union all
                select u.id, u.parent_id, u.channel_id, up.depth + 1 from org_unit u join up on u.id = up.parent_id
              )
              select works_of_channel(c.code) from up join channel c on c.id = up.channel_id
              order by up.depth limit 1),
            'office')
          when p.role in ('ceo', 'admin', 'hr') or exists (select 1 from employee e where e.person_id = p.id)
            or exists (select 1 from seat_holder h where h.person_id = p.id) then 'office'
          else null
        end as works
      from person p
      where not p.former and ${q ? sql`(p.name ilike ${q} or p.email ilike ${q})` : sql`true`}
      order by p.active desc, open desc, lower(p.name) limit 500`,
  );
  const accounts = found.map((one) => ({ ...one, roleLabel: ROLE_LABEL[one.role] ?? one.role }));
  return {
    accounts,
    counts: {
      all: accounts.filter((one) => one.active).length,
      open: accounts.filter((one) => one.open).length,
      noTwoStep: accounts.filter((one) => one.active && !one.twoStep).length,
      field: accounts.filter((one) => one.active && one.works === "field").length,
      office: accounts.filter((one) => one.active && one.works === "office").length,
    },
  };
}

/** The roles the Admin may start an account with (1 Dec): a new company has only the Admin, and
 *  HR, who gives every other role and seat, has to come from somewhere. Every other account is an
 *  empty shell HR gives to a person. */
export const STARTING_ROLES = ["hr", "ceo"] as const;
export type StartingRole = (typeof STARTING_ROLES)[number];

/** A new account, an empty shell: its login and a one-time password, shown once. HR gives it to a
 *  person; until then it opens nothing but choosing a password. */
export async function makeAccount(
  db: Database,
  me: Me,
  input: { email: string; label?: string | null; role?: StartingRole | null },
): Promise<{ id: number; email: string; password: string }> {
  allow(me, ACCOUNT_ROLES, "make accounts");
  const role = input.role ?? "staff";
  const password = freshPassword();
  const hash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const email = await checkLoginEmail(tx, input.email, null, null);
    const label = input.label?.trim().replace(/\s+/g, " ").slice(0, 120) || email;
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into person (name, email, role, password_hash, must_change_password)
        values (${label}, ${email}, ${role}, ${hash}, true) returning id::int as id`,
    );
    const id = made?.id as number;
    await accountEvent(
      tx,
      id,
      me.id,
      "password_given",
      input.role ? `Account made by the Admin with the starting role ${ROLE_LABEL[input.role]}` : "Account made by the Admin",
    );
    return { id, email, password };
  });
}

/** Signs an account out everywhere (a lost phone, a shared computer). */
export async function endAccountSessions(db: Database, me: Me, personId: number): Promise<{ ended: number }> {
  allow(me, ACCOUNT_ROLES, "sign accounts out");
  if (personId === me.id) throw new Refusal(400, "invalid", "Sign your own other devices out from your profile.");
  const ended = await rows<{ id: number }>(
    db,
    sql`delete from session where person_id = ${personId} or viewed_by = ${personId} returning id::int as id`,
  );
  await accountEvent(db, personId, me.id, "devices", "Signed out everywhere by the Admin");
  return { ended: ended.length };
}

/** Opens an account locked by wrong passwords (26 Dec 2026, the developer: Unlock on the record's
 *  User account, in a small window as Zoho does). The tries start again from zero. */
export async function unlockAccount(db: Database, me: Me, personId: number): Promise<{ ok: true }> {
  allow(me, ACCOUNT_ROLES, "unlock accounts");
  if (personId === me.id) throw new Refusal(400, "invalid", "Nobody unlocks their own account: ask another Admin.");
  const done = await rows<{ id: number }>(
    db,
    sql`update person set failed_logins = 0, locked_until = null where id = ${personId} returning id::int as id`,
  );
  if (!done.length) throw new Refusal(404, "not_found", "No such account.");
  await accountEvent(db, personId, me.id, "unlocked", "Unlocked by the Admin");
  return { ok: true };
}

/** One account's history for the record's History part (26 Dec 2026): what was done to the account
 *  and by whom, newest first. Never a secret or a code. */
export async function accountHistory(db: Database, me: Me, personId: number): Promise<AccountHistory> {
  allow(me, ACCOUNT_ROLES, "see the sign-in accounts");
  const events = await rows<{ id: number; kind: AccountEventKind; detail: string | null; by: string | null; at: string }>(
    db,
    sql`select a.id::int as id, a.kind, a.detail,
        case when a.by_person <> a.person_id then b.name end as by,
        to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at
      from account_event a left join person b on b.id = a.by_person
      where a.person_id = ${personId} order by a.id desc limit 50`,
  );
  return { events: events.map((one) => ({ id: one.id, what: ACCOUNT_EVENT[one.kind] ?? one.kind, detail: one.detail, by: one.by, at: one.at })) };
}

/** The Admin's own password, typed again before a change to someone's account (26 Dec 2026, the
 *  developer: the small window asks the Admin's password "bago mag continue"). Checked here, on the
 *  server, so a hidden field is never the only guard. Someone acting through an account types the
 *  password of the Admin behind it. */
export async function confirmOwnPassword(db: Database, me: Me, password: string | undefined): Promise<void> {
  const own = me.viewedBy?.id ?? me.id;
  const [row] = await rows<{ hash: string | null }>(db, sql`select password_hash as hash from person where id = ${own}`);
  if (!password || !row?.hash || !(await passwordMatches(password, row.hash)))
    throw new Refusal(403, "wrong_password", "That isn't your password.", "password");
}
