// Applies the SQL files in ../../migrations in name order, each once, each in one transaction.
// Bishnoi One's own list of companies (companies/registry.ts) has its own: ../../migrations-control.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { type Database, rows } from "./index";

const DIR = fileURLToPath(new URL("../../migrations", import.meta.url));
export const CONTROL_DIR = fileURLToPath(new URL("../../migrations-control", import.meta.url));
const BREAK = "--> statement-breakpoint";

/** Renumbered on 23 Nov 2026: main and backend had both used 0131-0135. A database that already ran
 *  one under its old name keeps it as run, under the new one; nothing runs twice. */
export const RENAMED: Record<string, string> = {
  "0131_session_workspace.sql": "0140_session_workspace.sql",
  "0132_person_pin.sql": "0141_person_pin.sql",
  "0133_own_passwords.sql": "0142_own_passwords.sql",
  "0134_profile_and_two_step.sql": "0143_profile_and_two_step.sql",
  "0135_sign_ups.sql": "0144_sign_ups.sql",
  // 25 Nov 2026: the hr and ai5-migration branches had both used 0149-0150; hr's came first, so the
  // tender finder's two moved after it.
  "0149_tender_find_ask.sql": "0157_tender_find_ask.sql",
  "0150_tender_find_ask_portal.sql": "0158_tender_find_ask_portal.sql",
  // 1 Dec 2026: main and hr had both used 0177; main's (the test items deleted) came first, so the
  // acting and activity log moved after main's 0186.
  "0177_acting_and_activity_log.sql": "0187_acting_and_activity_log.sql",
  // 1 Dec 2026: main used 0180-0188 while feat/finance-unify used 0180-0181; move finance-unify after main.
  "0180_bigint_money.sql": "0189_bigint_money.sql",
  "0181_finance_automations.sql": "0190_finance_automations.sql",
  // 7 Dec 2026: main used 0191-0194 (Bidding, reports, leads) while structure used 0191-0197; move
  // structure's after main's (only practice and copy databases ran the old names).
  "0191_access_rules.sql": "0195_access_rules.sql",
  "0192_authz.sql": "0196_authz.sql",
  "0193_authz_roles_admin.sql": "0197_authz_roles_admin.sql",
  "0194_authz_governance.sql": "0198_authz_governance.sql",
  "0195_authz_session_link.sql": "0199_authz_session_link.sql",
  "0196_recycle_bin.sql": "0200_recycle_bin.sql",
  "0197_desk_password_off.sql": "0201_desk_password_off.sql",
  // 15 Dec 2026: main used 0210-0217 (marketing, promos, the CRM, the field app) while hr used 0210
  // for a leave's days; hr's moves after main's (only computer copies ran the old name).
  "0210_leave_days.sql": "0218_leave_days.sql",
  // 23 Dec 2026: main used 0221-0223 (delivery options, incentives, points requests) while structure
  // used 0221 for the Administrator's pending actions; structure's moves after main's.
  "0221_pending_action.sql": "0224_pending_action.sql",
  // 24 Dec 2026: hr used 0221 too, for the employee record; it moves after structure's.
  "0221_hr_record_as_portal.sql": "0225_hr_record_as_portal.sql",
};

export async function migrate(db: Database, dir = DIR): Promise<string[]> {
  await db.execute(
    sql`create table if not exists schema_migration (name text primary key, applied_at timestamptz not null default now())`,
  );
  for (const [before, now] of Object.entries(dir === DIR ? RENAMED : {}))
    await db.execute(
      sql`update schema_migration set name = ${now}
        where name = ${before} and not exists (select 1 from schema_migration where name = ${now})`,
    );
  const done = new Set(
    (await rows<{ name: string }>(db, sql`select name from schema_migration`)).map(
      (row) => row.name,
    ),
  );
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const applied: string[] = [];
  for (const name of files) {
    if (done.has(name)) continue;
    const statements = readFileSync(`${dir}/${name}`, "utf8")
      .split(BREAK)
      .map((part) => part.trim())
      .filter((part) => part.replace(/^--.*$/gm, "").trim() !== "");
    await db.transaction(async (tx) => {
      for (const statement of statements) await tx.execute(sql.raw(statement));
      await tx.execute(sql`insert into schema_migration (name) values (${name})`);
    });
    applied.push(name);
  }
  return applied;
}
