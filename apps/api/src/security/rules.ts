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

/** Passwords anyone would try first (the audit of 22 Dec 2026, M6: "12345678" was accepted). */
const TOO_COMMON = new Set(["password", "password1", "password12", "password123", "passw0rd", "qwertyui", "qwerty123", "qwerty12", "qwertyuiop", "iloveyou", "iloveyou1", "welcome1", "welcome123", "admin123", "administrator", "abc12345", "abcd1234", "letmein1", "sunshine", "princess", "football", "1q2w3e4r", "1qaz2wsx", "philippines", "changeme", "test1234"]);
const RUNS = "01234567890123456789 98765432109876543210 abcdefghijklmnopqrstuvwxyz";
export function isCommonPassword(password: string): boolean {
  const said = password.toLowerCase();
  return TOO_COMMON.has(said) || /^(.)\1+$/.test(said) || (said.length <= 20 && RUNS.includes(said));
}

/** What a new password must be, in the words the screen shows; null when it is fine. */
export function passwordProblemUnder(policy: SecurityPolicy, password: string): string | null {
  if (password.length < policy.minLength) return `Use at least ${policy.minLength} characters.`;
  if (password.length > 200) return "Use at most 200 characters.";
  if (policy.needsMix && !(/[A-Za-z]/.test(password) && /\d/.test(password)))
    return "Use letters and numbers together.";
  if (isCommonPassword(password)) return "That password is too easy to guess. Pick another one.";
  return null;
}

/** A save is read at once, not ten seconds later. */
export const forgetPolicy = (db: object) => kept.delete(db);
