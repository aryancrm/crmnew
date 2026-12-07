// Two-step sign-in carried into the central account without anyone setting it up again
// (docs/architecture-v2/01 §3.7). Today auth/two-step.ts seals "<personId>:<key>" with SECRETS_KEY and
// keeps each recovery code as sha256("<personId>:<code>"). A migrated factor keeps exactly those bytes and
// the binding "legacy:<Org ID>:<personId>", so the authenticator apps and unused recovery codes people hold
// keep working. Nothing here is used by the live sign-in: it is the backfill's check and the tests' proof.

import { createHash } from "node:crypto";
import { stepOfCode } from "../auth/totp";
import { unseal } from "../online/secrets";
import type { TwoStepRow } from "./legacy";

export type FactorCheck =
  | { ok: true; binding: string }
  | { ok: false; reason: "unreadable" | "not_this_person" | "recovery_format" };

const HEX64 = /^[0-9a-f]{64}$/;

export const legacyBinding = (orgId: string, personId: number) => `legacy:${orgId}:${personId}`;

/** The prefix the binding puts before a secret or a recovery code. */
function prefixOf(binding: string): string {
  const legacy = /^legacy:[1-9][0-9]{5}:([1-9][0-9]*)$/.exec(binding);
  if (legacy) return `${legacy[1]}:`;
  const account = /^account:([0-9a-f-]{36})$/.exec(binding);
  if (account) return `${account[1]}:`;
  throw new Error("Unknown two-step binding.");
}

/** A switched-on factor may move only if its key opens with this server's key, is this person's, and
 *  every recovery code is a sha256 as two-step.ts keeps them. The key itself never leaves this function. */
export function checkLegacyFactor(orgId: string, row: TwoStepRow): FactorCheck {
  if (!row.secret) return { ok: false, reason: "unreadable" };
  let text = "";
  try {
    text = unseal(row.secret);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  if (!text.startsWith(`${row.personId}:`) || text.length <= `${row.personId}:`.length)
    return { ok: false, reason: "not_this_person" };
  if (!row.recovery.every((one) => HEX64.test(one))) return { ok: false, reason: "recovery_format" };
  return { ok: true, binding: legacyBinding(orgId, row.personId) };
}

/** The TOTP step a code is good for, with the central factor's sealed key and binding (null: wrong code). */
export function centralTotpStep(sealed: string, binding: string, code: string, ms = Date.now()): number | null {
  const text = unseal(sealed);
  const prefix = prefixOf(binding);
  if (!text.startsWith(prefix)) return null;
  return stepOfCode(text.slice(prefix.length), code, ms);
}

/** The stored form of a recovery code under a binding: equal to two-step.ts's for a legacy binding. */
export const centralRecoveryHash = (binding: string, code: string): string =>
  createHash("sha256").update(`${prefixOf(binding)}${code}`).digest("hex");
