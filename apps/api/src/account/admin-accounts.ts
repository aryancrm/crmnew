// The Admin's accounts (docs/PLAN.md 34, 29 Nov: "Admin creates the account of the users, like an open
// shell, just an account, with security, 2FA and such inside, paired with the informations HR will
// be giving"). The Admin makes the login and its one-time password; HR gives it to a person (their
// record, employee ID and seat, hr/people.ts addJoiner). The Admin also changes a login, gives a new
// password, ends an account's sessions and resets its two-step sign-in. Every change is in the
// activity log (http.ts) and on the person's own Security list (account/events.ts).

import { sql } from "drizzle-orm";
import { hashPassword } from "../auth/password";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { checkLoginEmail } from "../hr/people";
import { ROLE_LABEL, type Role } from "../people/roles";
import { ACCOUNT_ROLES, freshPassword } from "../org/service";
import type { AdminAccount, AdminAccounts, Me } from "../types";
import { accountEvent } from "./events";

export async function listAccounts(db: Database, me: Me, asked: { q?: string | null } = {}): Promise<AdminAccounts> {
  allow(me, ACCOUNT_ROLES, "see the sign-in accounts");
  const q = asked.q?.trim() ? `%${asked.q.trim()}%` : null;
  const found = await rows<Omit<AdminAccount, "roleLabel">>(
    db,
    sql`select p.id::int as id, p.name, p.email, p.role, p.active,
        (p.active and p.role not in ('ceo', 'admin', 'hr') and not exists (select 1 from employee e where e.person_id = p.id)
          and not exists (select 1 from seat_holder h where h.person_id = p.id)) as open,
        (select s.title from seat_holder h join seat s on s.id = h.seat_id and s.active
          where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
          order by h.starts_on, h.id limit 1) as seat,
        (select e.employee_code from employee e where e.person_id = p.id limit 1) as "employeeCode",
        exists (select 1 from person_two_step t where t.person_id = p.id and t.on_at is not null) as "twoStep",
        p.last_sign_in_at::text as "lastSignInAt", p.created_at::text as "madeAt",
        p.must_change_password as "mustChangePassword", p.locked_until::text as "lockedUntil",
        (select count(*) from session x where x.person_id = p.id and x.viewed_by is null and x.expires_at > now())::int as sessions
      from person p
      where ${q ? sql`(p.name ilike ${q} or p.email ilike ${q})` : sql`true`}
      order by p.active desc, open desc, lower(p.name) limit 500`,
  );
  const accounts = found.map((one) => ({ ...one, roleLabel: ROLE_LABEL[one.role] ?? one.role }));
  return {
    accounts,
    counts: {
      all: accounts.filter((one) => one.active).length,
      open: accounts.filter((one) => one.open).length,
      noTwoStep: accounts.filter((one) => one.active && !one.twoStep).length,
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
