// The company's security policy (PLAN 45, the One Admin Panel): how long a password is and what it
// mixes, how many wrong tries before a lock and for how long, how long a sign-in lasts, whose ends
// with the working day (shared computers), who must use two-step sign-in, and how long a shared
// computer waits before it signs an idle person out. The Admin sets it; its first values are what
// the code always did, so nothing changes until the Admin changes it. Each company its own.

import { sql } from "drizzle-orm";
import type { Database } from "../db/index";
import { allow, Refusal } from "../http";
import { ROLES } from "../people/roles";
import type { Me, Role, SecurityPolicy } from "../types";
import { forgetPolicy, POLICY_KEY, securityPolicy } from "./rules";

export { POLICY_DEFAULT, passwordProblemUnder, securityPolicy } from "./rules";

const within = (value: number, low: number, high: number, what: string, field: string) => {
  if (!Number.isInteger(value) || value < low || value > high)
    throw new Refusal(400, "invalid", `${what}: a whole number from ${low} to ${high}.`, field);
};

export async function saveSecurityPolicy(db: Database, me: Me, input: SecurityPolicy): Promise<void> {
  allow(me, ["admin"], "change the security policy");
  within(input.minLength, 8, 64, "Shortest password", "minLength");
  within(input.maxTries, 3, 20, "Wrong tries before a lock", "maxTries");
  within(input.lockMinutes, 1, 1440, "Minutes locked", "lockMinutes");
  within(input.sessionDays, 1, 90, "Days a sign-in lasts", "sessionDays");
  within(input.idleMinutes, 5, 240, "Minutes idle on a shared computer", "idleMinutes");
  const roles = (list: Role[]) => [...new Set(list.filter((role) => (ROLES as readonly string[]).includes(role)))];
  const clean: SecurityPolicy = {
    minLength: input.minLength,
    needsMix: Boolean(input.needsMix),
    maxTries: input.maxTries,
    lockMinutes: input.lockMinutes,
    sessionDays: input.sessionDays,
    dayEndRoles: roles(input.dayEndRoles),
    twoStepRoles: roles(input.twoStepRoles),
    idleMinutes: input.idleMinutes,
  };
  await db.transaction(async (tx) => {
    const before = await securityPolicy(tx);
    await tx.execute(
      sql`insert into setting (key, value, updated_by) values (${POLICY_KEY}, ${JSON.stringify(clean)}::jsonb, ${me.id})
        on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    );
    // A shorter sign-in counts for the ones already open too (the audit of 22 Dec 2026, M16): each
    // ends the new number of days after it was opened, never later than it already would.
    if (clean.sessionDays < before.sessionDays)
      await tx.execute(
        sql`update session set expires_at = created_at + make_interval(days => ${clean.sessionDays}::int)
          where viewed_by is null and expires_at > created_at + make_interval(days => ${clean.sessionDays}::int)`,
      );
    await tx.execute(
      sql`insert into setup_change (by_person, app, what, before, after)
        values (${me.id}, 'security', 'Security policy changed', ${JSON.stringify(before)}::jsonb, ${JSON.stringify(clean)}::jsonb)`,
    );
  });
  forgetPolicy(db);
}

export async function readSecurityPolicy(db: Database, me: Me): Promise<SecurityPolicy> {
  allow(me, ["admin"], "see the security policy");
  return securityPolicy(db);
}
