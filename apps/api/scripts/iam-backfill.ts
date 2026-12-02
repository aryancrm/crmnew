// Bishnoi One V2 phase 2: the identity backfill, run by hand (never at start-up). Guide:
// docs/architecture-v2/execution/14-BACKFILL-GUIDE.md.
//
//   pnpm --filter @2mg/api iam-backfill plan      --company=<Org ID>                       read-only: the plan and its digest
//   pnpm --filter @2mg/api iam-backfill parity                                             read-only: legacy vs central, every login string
//   pnpm --filter @2mg/api iam-backfill apply     --company=<Org ID> --plan-digest=<hex> --environment=<label> --confirm-database=<name> [--resume=<run>] [--batch=200]
//   pnpm --filter @2mg/api iam-backfill reconcile --company=<Org ID> [--apply --environment=<label> --confirm-database=<name>]
//   pnpm --filter @2mg/api iam-backfill rollback  --company=<Org ID> --run=<run id> [--apply --environment=<label> --confirm-database=<name>] [--stale]
//
// Writing commands also need IAM_BACKFILL_AUTHORIZED=<the same label>, and that label marked disposable and
// allowed in bishnoi_control's v2_migration.environment (a row inserted by hand into a disposable copy only).
// Databases: DATABASE_URL (the home company's database; the others beside it on the same server, as the
// registry opens them) and CONTROL_DATABASE_URL if the list is elsewhere. Output: JSON with ids, counts and
// one-way digests only; never e-mails, names, password hashes, two-step keys or recovery codes.

import { apply, dryRun, snapshotsOf } from "../src/iam/backfill";
import { BackfillRefusal } from "../src/iam/guard";
import { companiesOf } from "../src/iam/legacy";
import { reconcile } from "../src/iam/reconcile";
import { loadCentral, parity } from "../src/iam/resolve";
import { rollback } from "../src/iam/rollback";
import { postgresPlaces } from "../src/companies/registry";

const [command, ...rest] = process.argv.slice(2).filter((arg) => arg !== "--");
const flags = new Map(rest.map((arg) => {
  const [key, ...value] = arg.replace(/^--/, "").split("=");
  return [key as string, value.length ? value.join("=") : "true"];
}));
const KNOWN = new Set(["company", "plan-digest", "environment", "confirm-database", "resume", "batch", "apply", "run", "stale"]);
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const unknown = [...flags.keys()].filter((key) => !KNOWN.has(key));
if (unknown.length) stop(`I don't know --${unknown.join(", --")}.`);
if (!process.env.DATABASE_URL) stop("Set DATABASE_URL to the home company's database (a disposable copy).");

const places = postgresPlaces(process.env.DATABASE_URL as string);
const control = await places.control();
const tenants = (company: { database: string | null }) => places.open(company.database);

const need = (key: string) => flags.get(key) ?? stop(`Say --${key}.`);
const auth = () => ({ environment: need("environment"), confirmDatabase: need("confirm-database"), authorized: process.env.IAM_BACKFILL_AUTHORIZED });
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

try {
  if (command === "plan") {
    const { report } = await dryRun(control, tenants, need("company"));
    print(report);
  } else if (command === "parity") {
    const { companies, snapshots } = await snapshotsOf(control, tenants);
    const view = await loadCentral(control, tenants, await companiesOf(control));
    const result = parity(view, snapshots);
    print({ companies: companies.map((c) => c.orgId), tested: result.tested, same: result.same, differences: result.differences });
    if (result.differences.length) process.exitCode = 2;
  } else if (command === "apply") {
    if (flags.has("apply")) stop("apply takes no --apply: the command itself writes.");
    print(await apply(control, tenants, {
      orgId: need("company"), planDigest: need("plan-digest"), auth: auth(), resume: flags.get("resume"),
      batchSize: flags.has("batch") ? Number(flags.get("batch")) : undefined, codeVersion: process.env.GIT_SHA,
    }));
  } else if (command === "reconcile") {
    const writes = flags.has("apply");
    print(await reconcile(control, tenants, need("company"), { apply: writes, auth: writes ? auth() : undefined }));
  } else if (command === "rollback") {
    const writes = flags.has("apply");
    print(await rollback(control, tenants, {
      orgId: need("company"), runId: need("run"), apply: writes, auth: writes ? auth() : undefined, stale: flags.has("stale"),
    }));
  } else stop("Say plan, parity, apply, reconcile or rollback.");
} catch (error) {
  if (error instanceof BackfillRefusal) stop(`Refused: ${error.message}`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

process.exit(process.exitCode ?? 0);
