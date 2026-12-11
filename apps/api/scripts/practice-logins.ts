// Practice copy only: everyone's sign-in email says their job and their place (11 Dec 2026, the
// developer: "rename all the personnel, medrep.area@getmeds.ph and so on, even finance, so I know what
// screens I'm showing"). In 2MG on @2mginc.com, in Getmeds on @getmeds.ph:
//   MedRep        medrep.<channel>-<territory, else team>     medrep.hosp-pasay-manila
//                 (B2B, RX, PAP: office or field too)          medrep.rx-field-cebu-north
//   Online desk   online.<team>
//   Team lead     teamlead.<channel>-<team>                   teamlead.hosp-ncr-1
//   Head          head.<channel>-<business>                   head.hosp-hospital-division
//   Desks         <desk>.<job title>                          finance.finance-coachee
//   Office staff  office.<team>                               office.it-division
//   CEO           ceo
// Two alike get -2, -3. Their name says the same ("MedRep HOSP Pasay", "Finance Coachee 2"), so the
// account picker and every screen show the job. The System admins and the sample accounts (sample.…, scripts/sample-accounts.ts)
// keep theirs. The login is changed the way the Admin changes it (hr/people.ts setLogin, logged on the
// person's record); with --password everyone also gets the practice password from apps/api/.env
// (SAMPLE_PASSWORD, else SEED_PASSWORD), with no change asked.
//
// Refuses a database that isn't on this computer. Check first (the default); --apply writes.
//   npx tsx --env-file=.env.live-copy scripts/practice-logins.ts [--apply] [--password]

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { hashPassword } from "../src/auth/password";
import { asCompany } from "../src/companies/context";
import { openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { setLogin } from "../src/hr/people";
import type { Me } from "../src/types";

const apply = process.argv.includes("--apply");
const givePassword = process.argv.includes("--password");
const url = process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(url))
  throw new Error("Practice only: DATABASE_URL must be a database on this computer.");
process.env.COMPANIES = "on";
process.env.CHANNEL_JOBS = "off";

function practicePassword(): string | null {
  const file = join(import.meta.dirname, "..", ".env");
  const keys: Record<string, string> = {};
  if (existsSync(file))
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const found = line.match(/^\s*(SAMPLE_PASSWORD|SEED_PASSWORD)\s*=\s*(.*?)\s*$/);
      if (found?.[1] && found[2]) keys[found[1]] = found[2].replace(/^["']|["']$/g, "");
    }
  return process.env.SAMPLE_PASSWORD || keys.SAMPLE_PASSWORD || keys.SEED_PASSWORD || null;
}
const password = givePassword ? practicePassword() : null;
if (givePassword && !password) throw new Error("--password: put SAMPLE_PASSWORD or SEED_PASSWORD in apps/api/.env first.");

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
    return { fetch: () => new Response("practice-logins", { status: 503 }) };
  },
});
const companies = [
  { one: list.all().find((one) => one.ref.code === "2MG"), domain: "2mginc.com" },
  { one: list.all().find((one) => one.ref.code === "GPI"), domain: "getmeds.ph" },
].filter((entry): entry is { one: Running; domain: string } => Boolean(entry.one));

const slug = (...parts: (string | null | undefined)[]) => {
  const words = parts
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  // A word is said once ("finance finance", "rx field rx cebu"); the hospitals' territories' own "HOS |"
  // is said by the channel already.
  const kept = words.filter((word, at) => !words.slice(0, at).includes(word) && !(word === "hos" && words[at - 1] === "hosp"));
  return kept.join("-").slice(0, 40).replace(/-+$/, "") || "staff";
};

type Person = { id: number; name: string; email: string | null; role: string; channel: string | null; title: string | null; area: string | null; unit: string | null; top: boolean; works: string | null };
/** The channels with MedReps both in the office and in the field. */
const MIXED = ["B2B", "RX", "PAP"];
const DESKS: Record<string, string> = {
  management: "management",
  finance: "finance",
  dispatch: "dispatch",
  inventory: "inventory",
  hr: "hr",
  regulatory: "regulatory",
};
function localOf(person: Person): string {
  const channel = person.channel?.toLowerCase() ?? null;
  switch (person.role) {
    case "ceo":
      return "ceo";
    case "medrep":
      // B2B, RX and PAP have MedReps in the office and in the field (11 Dec 2026, the developer): their
      // screens differ, so the sign-in says which (medrep.rx-field-cebu-north, medrep.b2b-office-…).
      return `medrep.${slug(channel, MIXED.includes(person.channel ?? "") ? person.works : null, person.area ?? person.unit)}`;
    case "online":
      return `online.${slug(person.unit)}`;
    case "team_lead":
      return `teamlead.${slug(channel, person.unit)}`;
    case "manager":
      return `head.${slug(channel, person.unit)}`;
    case "staff":
      // At the top of the chart (no team): their job title says more than the company's name.
      return `office.${slug(person.top ? person.title : (person.unit ?? person.title))}`;
    default:
      return `${DESKS[person.role] ?? slug(person.role)}.${slug(person.title)}`;
  }
}

/** The name they show under, read from their new sign-in (11 Dec 2026, the developer: the account
 *  picker and every screen say the job, not the person): "MedRep HOSP Pasay", "Team Lead HOSP NCR 1",
 *  "Finance Coachee 2", "CEO 2MG". First name the first word, last name the rest. */
const SHORT = new Set(["hosp", "rx", "ts", "b2b", "bid", "pap", "mt", "ncr", "cdo", "hr", "it", "ceo", "tmc", "sl", "ncl", "md", "clidp", "nbd", "crr"]);
const JOBS: Record<string, string> = { medrep: "MedRep", teamlead: "Team Lead", head: "Head", online: "Online", office: "Office" };
const SMALL = new Set(["and", "of", "in"]);
function nameOf(email: string, code: string): { name: string; first: string; last: string } {
  const [job = "", place = ""] = (email.split("@")[0] ?? "").split(".");
  const words = place
    .split("-")
    .filter(Boolean)
    .map((word, at) => (SHORT.has(word) ? word.toUpperCase() : at > 0 && SMALL.has(word) ? word : `${word[0]?.toUpperCase()}${word.slice(1)}`));
  const desk = DESKS[job] ? (job === "hr" ? "HR" : `${job[0]?.toUpperCase()}${job.slice(1)}`) : null;
  const all =
    job === "ceo"
      ? ["CEO", code]
      : desk
        ? words[0]?.toLowerCase() === desk.toLowerCase()
          ? words
          : [desk, ...words]
        : [...(JOBS[job] ?? job).split(" "), ...words];
  const lead = JOBS[job]?.split(" ").length ?? 1;
  const first = all.slice(0, job === "teamlead" ? lead : 1).join(" ");
  const last = all.slice(job === "teamlead" ? lead : 1).join(" ") || code;
  return { name: `${first} ${last}`, first, last };
}

const adminOf = async (one: Running): Promise<Me> => {
  const [admin] = await rows<{ id: number; name: string }>(one.db, sql`select id::int as id, name from person where role = 'admin' and active order by id limit 1`);
  if (!admin) throw new Error(`${one.ref.name} has no System admin working.`);
  return { id: admin.id, name: admin.name, role: "admin", roleLabel: "Admin", email: null, title: null, mustChangePassword: false, channel: null, area: null, reportsTo: null } as Me;
};

const hash = password ? await hashPassword(password) : null;
console.log(`Practice copy · ${apply ? "APPLYING" : "checking only (nothing is written)"}${givePassword ? " · with the practice password" : ""}`);
const failed: string[] = [];
for (const { one, domain } of companies) {
  const people = await rows<Person>(
    one.db,
    sql`select p.id::int as id, p.name, lower(p.email) as email, p.role, c.code as channel, coalesce(s.title, p.title) as title, case when a.person_named or a.name ~* '(coachee|^b2c )' then null else a.name end as area, u.name as unit, coalesce(u.kind = 'company', false) as top, s.works
      from person p
      left join channel c on c.id = p.channel_id
      left join lateral (
        select s.title, s.unit_id, s.area_id, s.works from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
        order by case s.module when 'manager' then 0 when 'team_lead' then 1 else 2 end, h.starts_on, h.id limit 1
      ) s on true
      left join area a on a.id = s.area_id
      left join org_unit u on u.id = s.unit_id
      where p.active and p.role <> 'admin' and coalesce(p.email, '') not like 'sample.%'
      order by p.role, c.code nulls last, a.name nulls last, u.name nulls last, p.id`,
  );
  // Every address kept by someone not renamed (the admins, the samples, people who left): not given out.
  const held = new Set(
    (await rows<{ email: string }>(one.db, sql`select lower(email) as email from person where email is not null`))
      .map((row) => row.email)
      .filter((email) => !people.some((person) => person.email === email)),
  );
  const plan = people.map((person) => {
    const base = localOf(person);
    let next = `${base}@${domain}`;
    for (let n = 2; held.has(next); n++) next = `${base}-${n}@${domain}`;
    held.add(next);
    return { person, next };
  });
  console.log(`\n${one.ref.name} (${one.ref.code}): ${plan.length} people`);
  for (const { person, next } of plan)
    console.log(`  ${next.padEnd(52)} ${nameOf(next, one.ref.code).name.padEnd(42)} (was ${person.name}, ${person.email ?? "no email"})`);
  if (!apply) continue;
  const me = await adminOf(one);
  await asCompany(one.ref, async () => {
    // First out of the way (one person's new address may be another's old one), then the new ones.
    for (const { person } of plan)
      if (person.email) await one.db.execute(sql`update person set email = ${`moving-${person.id}@${domain}`} where id = ${person.id}`);
    for (const { person, next } of plan) {
      try {
        await setLogin(one.db, me, person.id, { email: next });
        const shown = nameOf(next, one.ref.code);
        await one.db.execute(
          sql`update person set name = ${shown.name}, first_name = ${shown.first}, middle_name = null, last_name = ${shown.last}, name_suffix = null where id = ${person.id}`,
        );
        if (hash)
          await one.db.execute(
            sql`update person set password_hash = ${hash}, must_change_password = false, password_pending = false, failed_logins = 0, locked_until = null where id = ${person.id}`,
          );
      } catch (error) {
        failed.push(`${one.ref.code} ${person.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });
}
if (apply) console.log(failed.length ? `\nNot done:\n${failed.map((line) => `  - ${line}`).join("\n")}` : "\nDone.");
else console.log("\nNothing was written. Add --apply to do it.");
process.exit(0);
