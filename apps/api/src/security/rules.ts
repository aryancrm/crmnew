// The security policy's values, read without any check (who is signed in reads them at every
// request): kept apart from saving it, so sign-in code can read it without a loop of imports.

import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import type { Runner } from "../inventory/service";
import type { SecurityPolicy } from "../types";

export const POLICY_DEFAULT: SecurityPolicy = {
  minLength: 8,
  needsMix: false,
  maxTries: 5,
  lockMinutes: 15,
  sessionDays: 30,
  dayEndRoles: ["management", "finance", "dispatch"],
  twoStepRoles: [],
  idleMinutes: 15,
};

export const POLICY_KEY = "security.policy";
/** Read at every request (who is signed in): kept for ten seconds per company, and dropped at a save. */
const kept = new WeakMap<object, { at: number; policy: SecurityPolicy }>();
const KEEP_MS = 10_000;

export async function securityPolicy(db: Runner): Promise<SecurityPolicy> {
  const hit = kept.get(db);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.policy;
  const [found] = await rows<{ value: Partial<SecurityPolicy> }>(db, sql`select value from setting where key = ${POLICY_KEY}`);
  const policy = { ...POLICY_DEFAULT, ...(found?.value ?? {}) };
  kept.set(db, { at: Date.now(), policy });
  return policy;
}

/** What a new password must be, in the words the screen shows; null when it is fine. */
export function passwordProblemUnder(policy: SecurityPolicy, password: string): string | null {
  if (password.length < policy.minLength) return `Use at least ${policy.minLength} characters.`;
  if (password.length > 200) return "Use at most 200 characters.";
  if (policy.needsMix && !(/[A-Za-z]/.test(password) && /\d/.test(password)))
    return "Use letters and numbers together.";
  return null;
}

/** A save is read at once, not ten seconds later. */
export const forgetPolicy = (db: object) => kept.delete(db);
