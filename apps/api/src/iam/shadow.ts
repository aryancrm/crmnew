// Phase E (5 Dec 2026, docs/architecture-v2/16 §3): shadow mode. After the legacy sign-in has
// answered (never awaited by the person), the central data is asked who the same login ID reaches,
// and the two are compared: the person, and for a sign-in that worked, that the account holds the
// same password and flags (no hashing again). Recorded in v2_migration.iam_shadow_event with ids and
// a one-way digest only. It never changes a response.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { controlDb } from "./auth-source";
import { reach } from "./central-auth";
import { digestOf } from "./ids";

export type LegacyOutcome = "signed_in" | "wrong_login" | "password_pending" | "refused";

export async function shadowCompare(db: Database, companyId: number, typed: string, legacy: { personId: number | null; outcome: LegacyOutcome }): Promise<void> {
  const control = controlDb();
  if (!control) return;
  try {
    const reached = await reach(control, db, companyId, typed);
    const central = "personId" in reached ? reached.personId : null;
    let reason: string | null = null;
    if (legacy.personId !== null && central === null) reason = "reason" in reached ? reached.reason : "not_reached";
    else if (central !== null && legacy.personId !== null && central !== legacy.personId) reason = "other_person";
    else if (central !== null && legacy.personId === null && legacy.outcome === "wrong_login") reason = null;
    if (!reason && legacy.outcome === "signed_in" && "accountId" in reached) {
      const [account] = await rows<{ hash: string | null; mustChange: boolean }>(
        control,
        sql`select password_hash as hash, must_change_password as "mustChange" from iam.account where id = ${reached.accountId}::uuid`,
      );
      const [person] = await rows<{ hash: string | null; mustChange: boolean }>(
        db,
        sql`select password_hash as hash, must_change_password as "mustChange" from person where id = ${legacy.personId}`,
      );
      if (account?.hash !== person?.hash || account?.mustChange !== person?.mustChange) reason = "credential_drift";
    }
    await control.execute(
      sql`insert into v2_migration.iam_shadow_event (company_id, typed_digest, legacy_person, legacy_outcome, central_person, same, reason)
        values (${companyId}, ${digestOf(typed.trim().toLowerCase())}, ${legacy.personId}, ${legacy.outcome}, ${central}, ${reason === null}, ${reason})`,
    );
  } catch {
    // Shadow is a comparison: it never fails anything.
  }
}
