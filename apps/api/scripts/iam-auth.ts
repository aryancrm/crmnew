// Bishnoi One V2 phase E: the central sign-in's operator steps, run by hand (docs/architecture-v2/16 §4).
//
//   pnpm --filter @2mg/api iam-auth status   --company=<Org ID> [--days=14]
//   pnpm --filter @2mg/api iam-auth sync     --company=<Org ID>
//   pnpm --filter @2mg/api iam-auth activate --company=<Org ID> --environment=<label> --confirm-database=<name> [--days=14]
//   pnpm --filter @2mg/api iam-auth source   --company=<Org ID> --to=legacy|shadow|central --reason="…" [--environment=<label> --confirm-database=<name>] [--days=14]
//
// Writing steps (activate; source into shadow or central) take the backfill's authorisation:
// IAM_BACKFILL_AUTHORIZED=<label>, the label marked disposable in bishnoi_control. Back to legacy needs
// none: it is the emergency path. Output: ids and counts only.

import { asCompany } from "../src/companies/context";
import { postgresPlaces } from "../src/companies/registry";
import { activate, cutoverStatus, setSource } from "../src/iam/activation";
import { BackfillRefusal } from "../src/iam/guard";
import { companiesOf, refOf } from "../src/iam/legacy";
import { syncCompany } from "../src/iam/sync";

const [command, ...rest] = process.argv.slice(2).filter((arg) => arg !== "--");
const flags = new Map(
  rest.map((arg) => {
    const [key, ...value] = arg.replace(/^--/, "").split("=");
    return [key as string, value.length ? value.join("=") : "true"];
  }),
);
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
if (!process.env.DATABASE_URL) stop("Set DATABASE_URL to the home company's database.");
const places = postgresPlaces(process.env.DATABASE_URL as string);
const control = await places.control();
const need = (key: string) => flags.get(key) ?? stop(`Say --${key}.`);
const days = Number(flags.get("days") ?? 14);
const orgId = need("company");
const company = (await companiesOf(control)).find((one) => one.orgId === orgId) ?? stop(`No company with Org ID ${orgId}.`);
const tenant = places.open(company.database);
const auth = () =>
  flags.has("environment") ? { environment: need("environment"), confirmDatabase: need("confirm-database"), authorized: process.env.IAM_BACKFILL_AUTHORIZED } : null;
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

try {
  if (command === "status") print(await cutoverStatus(control, orgId, days));
  else if (command === "sync") print(await asCompany(refOf(company), () => syncCompany(control, tenant, company.id)));
  else if (command === "activate") print(await activate(control, tenant, orgId, auth() ?? stop("Say --environment and --confirm-database."), days));
  else if (command === "source") {
    const to = need("to");
    if (!["legacy", "shadow", "central"].includes(to)) stop("--to is legacy, shadow or central.");
    print(await setSource(control, tenant, orgId, to as "legacy" | "shadow" | "central", need("reason"), auth(), days));
  } else stop("Say status, sync, activate or source.");
  process.exit(0);
} catch (error) {
  if (error instanceof BackfillRefusal) stop(error.message);
  throw error;
}
