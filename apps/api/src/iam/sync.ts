// Phase E (5 Dec 2026, docs/architecture-v2/16 §4.1): the central accounts kept equal to the company's
// records. The person's record is the one writer of their password and flags (legacy code, as
// today); sync copies them into the account (staged or active): a changed password raises the
// account's credential version, which ends its central sessions. A person who left: their membership
// suspended; back again: active again. Runs on the company's tick, and by `iam-auth sync`.
// New people get their account from the next backfill run (plan.ts); until then the legacy bridge
// signs them in (central-auth.ts).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";

export type SyncReport = { checked: number; refreshed: number; suspended: number; restored: number };

export async function syncCompany(control: Database, db: Database, companyId: number): Promise<SyncReport> {
  const report: SyncReport = { checked: 0, refreshed: 0, suspended: 0, restored: 0 };
  const members = await rows<{ membership: string; status: string; reason: string | null; person: number; account: string; hash: string | null; mustChange: boolean; pending: boolean }>(
    control,
    sql`select m.id::text as membership, m.status, m.status_reason as reason, m.company_person_id::int as person, a.id::text as account,
        a.password_hash as hash, a.must_change_password as "mustChange", a.password_pending as pending
      from iam.company_membership m join iam.account a on a.id = m.account_id
      where m.company_id = ${companyId} and m.status <> 'ended' and a.status in ('staged', 'active')`,
  );
  if (!members.length) return report;
  const people = new Map(
    (
      await rows<{ id: number; hash: string | null; mustChange: boolean; pending: boolean; active: boolean }>(
        db,
        sql`select id::int as id, password_hash as hash, must_change_password as "mustChange", password_pending as pending, active from person
          where id in (${sql.join(members.map((one) => sql`${one.person}`), sql`, `)})`,
      )
    ).map((one) => [one.id, one]),
  );
  for (const one of members) {
    const person = people.get(one.person);
    if (!person) continue;
    report.checked++;
    const pending = person.pending || !person.hash;
    if ((person.hash && person.hash !== one.hash) || person.mustChange !== one.mustChange || pending !== one.pending) {
      await control.execute(
        sql`update iam.account set
            password_hash = coalesce(${person.hash}, password_hash),
            credential_version = credential_version + case when ${person.hash}::text is not null and ${person.hash}::text is distinct from password_hash then 1 else 0 end,
            password_changed_at = case when ${person.hash}::text is distinct from password_hash then now() else password_changed_at end,
            must_change_password = ${person.mustChange}, password_pending = ${pending}, updated_at = now()
          where id = ${one.account}::uuid`,
      );
      report.refreshed++;
    }
    if (!person.active && one.status === "active") {
      await control.execute(sql`update iam.company_membership set status = 'suspended', status_reason = 'left the company', updated_at = now() where id = ${one.membership}::uuid`);
      report.suspended++;
    } else if (person.active && one.status === "suspended" && one.reason === "left the company") {
      await control.execute(sql`update iam.company_membership set status = 'active', status_reason = null, updated_at = now() where id = ${one.membership}::uuid`);
      report.restored++;
    }
  }
  return report;
}

/** The company tick's sync: only where the central schema is in place; never fails the tick. */
export async function syncTick(control: Database, orgId: string, db: Database): Promise<void> {
  try {
    const [ready] = await rows<{ yes: boolean }>(control, sql`select to_regclass('iam.account') is not null as yes`);
    if (!ready?.yes) return;
    const [company] = await rows<{ id: number }>(control, sql`select id::int as id from company where org_id = ${orgId}`);
    if (company) await syncCompany(control, db, company.id);
  } catch (error) {
    console.warn(`[iam sync] ${orgId}: ${error instanceof Error ? error.message : error}`);
  }
}
