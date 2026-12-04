// What must be true before the identity backfill reads or writes anything (docs/architecture-v2/14).
//
//   - The approved schemas are there, by their ledger and markers (execution/03, 04, 10, 11): this code
//     never makes or changes a schema itself.
//   - The company still signs in the legacy way (iam.company_auth_state 'legacy' or no row).
//   - A writing run (apply, reconcile --apply, rollback --apply) is authorised three ways at once:
//       1. the operator names an allow-listed environment label (--environment) and sets the same label
//          in IAM_BACKFILL_AUTHORIZED;
//       2. the control database holds that label in v2_migration.environment, disposable and allowed —
//          a row only ever inserted by hand into a disposable copy (never shipped with data);
//       3. the operator names the company database it writes to (--confirm-database), which must be
//          the database actually connected.
//     And never with NODE_ENV=production.
//   A dry run needs none of that: it runs in read-only transactions and cannot write.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { CompanyInfo, Runner } from "./legacy";

export const ENVIRONMENT_LABEL = /^(v2iam-rehearsal|local-disposable|test-[a-z0-9-]{1,40})$/;

export class BackfillRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackfillRefusal";
  }
}

export type Authorization = {
  /** --environment */
  environment: string;
  /** --confirm-database: the company database's own name. */
  confirmDatabase: string;
  /** IAM_BACKFILL_AUTHORIZED, read by the caller from the process environment. */
  authorized: string | undefined;
};

const lastAction = async (db: Runner, name: string) =>
  (await rows<{ action: string }>(db, sql`select action from v2_migration.ledger where name = ${name} order by id desc limit 1`))[0]?.action ?? null;

const exists = async (db: Runner, query: ReturnType<typeof sql>) => ((await rows<{ yes: boolean }>(db, query))[0]?.yes ?? false) === true;

/** The approved schemas are in place on both sides. */
export async function assertSchemaReady(control: Runner, tenant: Runner): Promise<void> {
  const ledger = await exists(control, sql`select exists (select 1 from pg_tables where schemaname = 'v2_migration' and tablename = 'ledger') as yes`);
  if (!ledger) throw new BackfillRefusal("bishnoi_control has no v2_migration ledger: apply execution/03 and 10 first.");
  if ((await lastAction(control, "03-CENTRAL-IAM")) !== "apply") throw new BackfillRefusal("03-CENTRAL-IAM is not applied on bishnoi_control.");
  if ((await lastAction(control, "10-BACKFILL-CONTROL")) !== "apply") throw new BackfillRefusal("10-BACKFILL-CONTROL is not applied on bishnoi_control.");
  const parts = await exists(
    control,
    sql`select (select count(*) from iam.schema_marker where version = 1) = 1
           and exists (select 1 from pg_trigger where tgname = 'account_activation_guard')
           and exists (select 1 from pg_indexes where schemaname = 'iam' and indexname = 'migration_run_one_live')
           and exists (select 1 from pg_tables where schemaname = 'v2_migration' and tablename = 'iam_provenance') as yes`,
  );
  if (!parts) throw new BackfillRefusal("The central schema is incomplete (iam marker, activation guard or provenance missing): run execution/10 again.");
  const tenantLedger = await exists(tenant, sql`select exists (select 1 from pg_tables where schemaname = 'v2_migration' and tablename = 'ledger') as yes`);
  if (!tenantLedger) throw new BackfillRefusal("The company database has no v2_migration ledger: apply execution/04 and 11 first.");
  // authz is made either by execution/04 (its ledger says so) or, since 5 Dec 2026, by the app's own
  // migration 0192 (marker version 2): either is ready (docs/architecture-v2/17 §9).
  const byMigration = await exists(tenant, sql`select exists (select 1 from pg_tables where schemaname = 'authz' and tablename = 'schema_marker') and exists (select 1 from authz.schema_marker where version = 2) as yes`);
  if (!byMigration && (await lastAction(tenant, "04-TENANT-AUTHZ")) !== "apply")
    throw new BackfillRefusal("authz isn't there: start the app on the company database (migration 0192), or apply execution/04.");
  if ((await lastAction(tenant, "11-BACKFILL-TENANT")) !== "apply") throw new BackfillRefusal("11-BACKFILL-TENANT is not applied on the company database.");
  const tenantParts = await exists(
    tenant,
    sql`select (select count(*) from authz.schema_marker where version in (1, 2)) = 1
           and exists (select 1 from pg_tables where schemaname = 'v2_migration' and tablename = 'iam_link_provenance') as yes`,
  );
  if (!tenantParts) throw new BackfillRefusal("The company schema is incomplete (authz marker or link provenance missing).");
}

/** The company still signs in the legacy way. The backfill never changes this. */
export async function assertLegacy(control: Runner, company: CompanyInfo): Promise<void> {
  const [state] = await rows<{ source: string }>(
    control,
    sql`select auth_source as source from iam.company_auth_state where company_id = ${company.id}`,
  );
  if (state && state.source !== "legacy")
    throw new BackfillRefusal(`${company.code} signs in through '${state.source}', not 'legacy': the backfill only runs before cut-over.`);
}

/** All three authorisations for a writing run (see the top of this file). */
export async function assertWriteAllowed(control: Runner, tenant: Runner, auth: Authorization): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new BackfillRefusal("Refused: NODE_ENV is production.");
  if (!ENVIRONMENT_LABEL.test(auth.environment))
    throw new BackfillRefusal(`Environment label '${auth.environment}' is not on the allow-list (v2iam-rehearsal, local-disposable, test-*).`);
  if (auth.authorized !== auth.environment)
    throw new BackfillRefusal("IAM_BACKFILL_AUTHORIZED must be set to the same environment label.");
  const [marker] = await rows<{ disposable: boolean; allowed: boolean }>(
    control,
    sql`select disposable, iam_backfill_allowed as allowed from v2_migration.environment where label = ${auth.environment}`,
  );
  if (!marker?.disposable || !marker.allowed)
    throw new BackfillRefusal(`bishnoi_control does not mark '${auth.environment}' as a disposable environment allowed to backfill.`);
  const [db] = await rows<{ name: string }>(tenant, sql`select current_database() as name`);
  if (db?.name !== auth.confirmDatabase)
    throw new BackfillRefusal(`--confirm-database is '${auth.confirmDatabase}' but the company database is '${db?.name}'.`);
}

/** Runs work in a READ ONLY transaction: any write inside it fails in the database itself. */
export function readOnly<T>(db: Database, work: (tx: Runner) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`);
    return work(tx);
  });
}
