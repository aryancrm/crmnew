// Stable ids for what the identity backfill makes (Bishnoi One V2, phase 2; docs/architecture-v2/06 step 2).
// Each id is worked out from what it stands for (the company's Org ID and the person's own id there), so a
// run that is cut short and run again, or applied after a rollback, makes the very same rows, and the
// company's database and the central one agree on them without asking each other first.

import { createHash } from "node:crypto";

/** A UUID (version 8, RFC 9562 "custom") from a kind and its parts: the same input, the same id. */
export function stableUuid(kind: string, ...parts: (string | number)[]): string {
  const hex = createHash("sha256").update(["bishnoi-v2-iam", kind, ...parts.map(String)].join("\u001f")).digest("hex");
  const variant = ((Number.parseInt(hex[16] as string, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** A short, one-way stand-in for a login string in reports: the string itself is never printed. */
export const digestOf = (text: string): string => sha256(`bishnoi-v2-iam-report:${text}`).slice(0, 16);

export const ids = {
  identity: (orgId: string, personId: number) => stableUuid("identity", orgId, personId),
  account: (orgId: string, personId: number) => stableUuid("account", orgId, personId),
  membership: (orgId: string, personId: number) => stableUuid("membership", orgId, personId),
  emailAlias: (orgId: string, personId: number, alias: string) => stableUuid("email-alias", orgId, personId, alias),
  seatAlias: (orgId: string, seatId: number, alias: string) => stableUuid("seat-alias", orgId, seatId, alias),
  mfa: (orgId: string, personId: number) => stableUuid("mfa", orgId, personId),
};
