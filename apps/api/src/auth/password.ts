// Passwords are kept only as a salted scrypt hash: "scrypt$<salt>$<hash>", both base64url.

import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { POLICY_DEFAULT, passwordProblemUnder } from "../security/rules";
import type { SecurityPolicy } from "../types";

const KEY_LENGTH = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const key = await derive(password, Buffer.from(salt, "base64url"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** What a new password must be, in the words the screen shows; null when it is fine. */
// The company's old common password may be chosen again (1 Dec: "I want to use that password").
// The company's security policy says how long and what mix (PLAN 45); without it, its first values.
export function passwordProblem(password: string, policy: SecurityPolicy = POLICY_DEFAULT): string | null {
  return passwordProblemUnder(policy, password);
}
