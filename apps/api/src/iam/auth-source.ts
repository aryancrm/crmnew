// Phase E (5 Dec 2026, docs/architecture-v2/16 §2.1): which way a company signs people in.
//   legacy  - the company's own sign-in, as today (every company, unless switched);
//   shadow  - the same, and the central answer is worked out beside it and compared (never decides);
//   central - the central account decides; any doubt falls back to legacy for that request (§4.4).
// Read from bishnoi_control's iam.company_auth_state, kept 30 s. Fail-safe: no control database, no
// central schema, an error, or IAM_FORCE_LEGACY=1 (the break-glass switch) all mean legacy.

import { sql } from "drizzle-orm";
import { companyNow } from "../companies/context";
import { type Database, rows } from "../db/index";

export type AuthSource = "legacy" | "shadow" | "central";

let control: Database | null = null;
/** The server gives the control database once (server.ts); tests give their own. */
export const useControl = (db: Database | null) => {
  control = db;
  KEPT.clear();
};
export const controlDb = () => control;

const KEPT = new Map<string, { source: AuthSource; companyId: number | null; at: number }>();
const KEEP_MS = 30_000;
export const forgetAuthSources = () => KEPT.clear();

/** This company's id on the control list and its sign-in source now. */
export async function authSourceHere(): Promise<{ source: AuthSource; companyId: number | null }> {
  const orgId = companyNow()?.orgId;
  if (process.env.IAM_FORCE_LEGACY === "1" || !control || !orgId) return { source: "legacy", companyId: null };
  const kept = KEPT.get(orgId);
  if (kept && Date.now() - kept.at < KEEP_MS) return kept;
  let found: { source: AuthSource; companyId: number | null } = { source: "legacy", companyId: null };
  try {
    const [row] = await rows<{ id: number; source: AuthSource | null }>(
      control,
      sql`select c.id::int as id, s.auth_source as source from company c
        left join iam.company_auth_state s on s.company_id = c.id where c.org_id = ${orgId}`,
    );
    if (row) found = { source: row.source ?? "legacy", companyId: row.id };
  } catch {
    // No central schema yet, or the control database can't answer: legacy.
  }
  KEPT.set(orgId, { ...found, at: Date.now() });
  return found;
}
