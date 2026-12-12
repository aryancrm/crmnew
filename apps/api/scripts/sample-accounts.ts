// Sample accounts for every app, in 2MG and in Getmeds, shaped like HR's 2026 chart (10 Dec 2026, the
// developer: "create all sample accounts for all apps here, with permission proper, just like the org
// chart"). Practice only: it refuses a database that isn't on this computer.
//
// Each sample is a real seat in the company's tree, made the way HR makes one (org/service.ts addPerson),
// so the seat's work gives the role, the team gives the channel, and the server's own rules decide what
// each one sees. The sellers get a small team of their own, as on the chart: a Business Mentor (head)
// over a District Sales Coach (team lead) over a CHC (MedRep), in "Sample Hospitals" under the Hospital
// Division. Every other channel and desk gets one sample in its own box on the chart.
//
// Sign-in: sample.<job>@2mginc.com in 2MG, sample.<job>@getmeds.ph in Getmeds. The password is
// SAMPLE_PASSWORD (else SEED_PASSWORD), read from apps/api/.env (the developer keeps it there; never written in code or docs),
// with no change asked. Without it the accounts are made with none, and running again gives it.
// The CEO's and the Admin's own logins already exist: no samples of those.
//
// Check first (the default): says what it would do. --apply writes. Safe to run again.
//   DATABASE_URL=<localhost…> npx tsx --env-file=.env.live-copy scripts/sample-accounts.ts [--apply]

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { hashPassword } from "../src/auth/password";
import { asCompany } from "../src/companies/context";
import { openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { addPerson, addUnit, asHr, projectOrg } from "../src/org/service";
import type { Me, Role } from "../src/types";

const apply = process.argv.includes("--apply");
const url = process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(url))
  throw new Error("Practice only: DATABASE_URL must be a database on this computer.");
process.env.COMPANIES = "on";
process.env.CHANNEL_JOBS = "off";

/** The password from apps/api/.env: SAMPLE_PASSWORD, else SEED_PASSWORD (the practice's own, which the
 *  developer keeps there, 10 Dec 2026). Read from the file itself, so the live copy's settings don't hide it. */
function samplePassword(): string | null {
  const file = join(import.meta.dirname, "..", ".env");
  const keys: Record<string, string> = {};
  if (existsSync(file))
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const found = line.match(/^\s*(SAMPLE_PASSWORD|SEED_PASSWORD)\s*=\s*(.*?)\s*$/);
      if (found?.[1] && found[2]) keys[found[1]] = found[2].replace(/^["']|["']$/g, "");
    }
  return process.env.SAMPLE_PASSWORD || keys.SAMPLE_PASSWORD || keys.SEED_PASSWORD || null;
}
const password = samplePassword();

/** One sample: its email's first part, its name, its seat's title and work, and where it sits on the
 *  chart (the first box found of those named; "@sample-line" and "@sample-team" are the sellers' own). */
type Sample = { key: string; name: string; title: string; module: Role; lead?: boolean; works?: "office" | "field"; in: string[] };
const SAMPLES: Sample[] = [
  // Sales Hub and CRM: the chart's line, Business Mentor > District Sales Coach > CHC.
  { key: "head", name: "Sample Head", title: "Business Mentor", module: "manager", lead: true, in: ["@sample-line"] },
  { key: "teamlead", name: "Sample Team Lead", title: "District Sales Coach", module: "team_lead", lead: true, in: ["@sample-team"] },
  { key: "hospital", name: "Sample Hospital CHC", title: "CHC - Sample", module: "medrep", works: "field", in: ["@sample-team"] },
  // Each other channel's MedRep, in its own box.
  { key: "rx", name: "Sample Rx CHC", title: "Rx CHC", module: "medrep", works: "field", in: ["RX Business", "Prescription Business", "Doctors"] },
  { key: "telesales", name: "Sample MD Telesales", title: "MD Telesales", module: "medrep", works: "office", in: ["MD Telesales", "TeleSales", "Telesales"] },
  { key: "nbd", name: "Sample NBD Telesales", title: "NBD Telesales", module: "medrep", works: "office", in: ["New Business Development", "B2B Telesales"] },
  // B2B and RX have MedReps in the office and in the field, each with its own screens (11 Dec 2026).
  { key: "b2b-field", name: "Sample B2B Field", title: "B2B Field Sales", module: "medrep", works: "field", in: ["New Business Development", "B2B Telesales"] },
  { key: "rx-office", name: "Sample Rx Office", title: "Rx Office Sales", module: "medrep", works: "office", in: ["RX Business", "Prescription Business", "Doctors"] },
  // Every Division in the office and in the field (12 Dec 2026, the developer: "add accounts for each
  // Division, its field and office people"). BID's work is in the office (its tenders), so it has no
  // field sample; the ones above already cover RX Business (rx, rx-office) and B2B (b2b-field, nbd, crr).
  { key: "hosp-office", name: "Sample HOSP Office", title: "HOSP Office Sales", module: "medrep", works: "office", in: ["HOSP", "Hospital Division"] },
  { key: "md-telesales-field", name: "Sample MD Telesales Field", title: "MD Telesales Field", module: "medrep", works: "field", in: ["MD Telesales"] },
  { key: "telesales-office", name: "Sample TeleSales Office", title: "TeleSales Office", module: "medrep", works: "office", in: ["TeleSales"] },
  { key: "telesales-field", name: "Sample TeleSales Field", title: "TeleSales Field", module: "medrep", works: "field", in: ["TeleSales"] },
  { key: "clidp-office", name: "Sample CLIDP Office", title: "CLIDP Office Sales", module: "medrep", works: "office", in: ["CLIDP"] },
  { key: "clidp-field", name: "Sample CLIDP Field", title: "CLIDP Field Sales", module: "medrep", works: "field", in: ["CLIDP"] },
  { key: "mt-office", name: "Sample MT Office", title: "Modern Trade Office", module: "medrep", works: "office", in: ["Modern trade"] },
  { key: "mt-field", name: "Sample MT Field", title: "Modern Trade Field", module: "medrep", works: "field", in: ["Modern trade"] },
  { key: "pap-field", name: "Sample PAP Field", title: "PAP Field Officer", module: "medrep", works: "field", in: ["Patient Assistance Program", "Patient assistance"] },
  { key: "crr", name: "Sample CRR Telesales", title: "CRR Telesales", module: "medrep", works: "office", in: ["Client Retention & Reorder", "B2B Telesales"] },
  { key: "clidp", name: "Sample CLIDP Sales Coach", title: "CLIDP Sales Coach", module: "medrep", in: ["CLIDP"] },
  { key: "mt", name: "Sample Modern Trade", title: "MedRep", module: "medrep", in: ["Modern trade"] },
  // Bidding (the Government Bidding team), PAP (the PAP channel) and the Online desk.
  { key: "bidding", name: "Sample Bidding Coachee", title: "Government Bidding Coachee", module: "medrep", works: "office", in: ["Government Bidding", "Government tenders"] },
  { key: "pap", name: "Sample PAP Officer", title: "Patient Assistance Program Officer", module: "medrep", works: "office", in: ["Patient Assistance Program", "Patient assistance"] },
  { key: "online", name: "Sample Online Desk", title: "Customer Happiness Coachee", module: "online", in: ["Online desk", "Online"] },
  // The office's apps.
  { key: "management", name: "Sample Sales Admin", title: "Sales Admin", module: "management", in: ["@top"] },
  { key: "finance", name: "Sample Finance Coachee", title: "Finance Coachee", module: "finance", in: ["Finance Department", "Supply Chain, Ops & Finance"] },
  { key: "dispatch", name: "Sample Pharmacy Operations", title: "Pharmacy Happiness Coachee", module: "dispatch", in: ["Pharmacy Operations", "Supply Chain, Ops & Finance"] },
  { key: "inventory", name: "Sample Supply Chain", title: "Supply Chain Coachee", module: "inventory", in: ["Supply Chain", "Supply Chain, Ops & Finance"] },
  { key: "hr", name: "Sample HR", title: "Employee Happiness Coachee", module: "hr", in: ["HR"] },
  { key: "regulatory", name: "Sample Regulatory", title: "Regulatory Affairs Coachee", module: "regulatory", in: ["Regulatory Affairs", "In-licensing & Regulatory Department"] },
  { key: "office", name: "Sample Office Staff", title: "Executive and Admin Coachee", module: "staff", in: ["Executive and Admin"] },
];

const places = postgresPlaces(url);
const list = await openCompanies({
  control: await places.control(),
  places,
  home: {
    name: process.env.HOME_COMPANY_NAME ?? "2MG Inc.",
    code: process.env.HOME_COMPANY_CODE ?? "2MG",
    loginDomain: process.env.LOGIN_DOMAIN ?? "2mginc.com",
    loginId: process.env.HOME_COMPANY_LOGIN || undefined,
  },
  ready: async (db) => {
    await migrate(db);
    return { fetch: () => new Response("sample-accounts", { status: 503 }) };
  },
});
const companies = [
  { one: list.all().find((one) => one.ref.code === "2MG"), domain: "2mginc.com" },
  { one: list.all().find((one) => one.ref.code === "GPI"), domain: "getmeds.ph" },
].filter((entry): entry is { one: Running; domain: string } => Boolean(entry.one));
if (!companies.length) throw new Error("Neither 2MG nor Getmeds is on this server.");

console.log(`Practice copy · ${apply ? "APPLYING" : "checking only (nothing is written)"} · password ${password ? "from apps/api/.env" : "none yet (add SAMPLE_PASSWORD to apps/api/.env, run again)"}`);

const hrOf = async (one: Running): Promise<Me> => {
  const [admin] = await rows<{ id: number; name: string }>(one.db, sql`select id::int as id, name from person where role = 'admin' and active order by id limit 1`);
  if (!admin) throw new Error(`${one.ref.name} has no System admin working.`);
  return asHr({ id: admin.id, name: admin.name, role: "admin", roleLabel: "Admin", email: null, title: null, mustChangePassword: false, channel: null, area: null, reportsTo: null } as Me);
};
const unitNamed = async (one: Running, names: string[]) => {
  for (const name of names) {
    const [unit] = await rows<{ id: number }>(one.db, sql`select id::int as id from org_unit where active and lower(name) = lower(${name}) order by id limit 1`);
    if (unit) return unit.id;
  }
  return null;
};

const hash = password ? await hashPassword(password) : null;
const failed: string[] = [];
for (const { one, domain } of companies) {
  const code = one.ref.code;
  console.log(`\n${one.ref.name} (${code})`);
  const me = await hrOf(one);
  const [top] = await rows<{ id: number }>(one.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
  const [hosp] = await rows<{ id: number }>(one.db, sql`select id::int as id from channel where code = 'HOSP' limit 1`);
  // The sellers' own line and team, under the Hospital Division (made once).
  let line = await unitNamed(one, ["Sample Hospitals"]);
  let team = await unitNamed(one, ["Sample Team"]);
  if ((!line || !team) && apply)
    await asCompany(one.ref, async () => {
      const division = (await unitNamed(one, ["Hospital Division", "Hospitals"])) ?? top?.id;
      if (!line) line = (await addUnit(one.db, me, { name: "Sample Hospitals", kind: "line", parentId: division as number, channelId: hosp?.id ?? null })).unitId;
      if (!team) team = (await addUnit(one.db, me, { name: "Sample Team", kind: "team", parentId: line, channelId: hosp?.id ?? null })).unitId;
    });
  for (const sample of SAMPLES) {
    const email = `sample.${sample.key}@${domain}`;
    const [had] = await rows<{ id: number }>(one.db, sql`select id::int as id from person where lower(email) = ${email}`);
    const where = sample.in[0] === "@sample-line" ? "Sample Hospitals" : sample.in[0] === "@sample-team" ? "Sample Team" : sample.in[0] === "@top" ? "the company" : null;
    const unitId =
      sample.in[0] === "@sample-line" ? line : sample.in[0] === "@sample-team" ? team : sample.in[0] === "@top" ? (top?.id ?? null) : await unitNamed(one, sample.in);
    const box = where ?? (unitId ? (await rows<{ name: string }>(one.db, sql`select name from org_unit where id = ${unitId}`))[0]?.name : null);
    console.log(`  ${had ? "has   " : "adds  "} ${email.padEnd(32)} ${sample.name} · ${sample.title} (${sample.module}) in ${box ?? "?"}`);
    if (!apply) continue;
    try {
      await asCompany(one.ref, async () => {
        let personId = had?.id;
        if (!personId) {
          if (!unitId) throw new Error(`no box for ${sample.name} (looked for ${sample.in.join(", ")})`);
          personId = (
            await addPerson(one.db, me, {
              name: sample.name,
              email,
              unitId,
              title: sample.title,
              module: sample.module,
              lead: sample.lead ?? false,
              works: sample.works ?? null,
            })
          ).personId;
        }
        if (hash)
          await one.db.execute(
            sql`update person set password_hash = ${hash}, must_change_password = false, password_pending = false, failed_logins = 0, locked_until = null where id = ${personId}`,
          );
      });
    } catch (error) {
      failed.push(`${code} ${sample.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (apply) await asCompany(one.ref, () => projectOrg(one.db));
}

if (apply) {
  console.log(failed.length ? `\nNot done:\n${failed.map((line) => `  - ${line}`).join("\n")}` : "\nDone.");
} else console.log("\nNothing was written. Add --apply to do it.");
process.exit(0);
