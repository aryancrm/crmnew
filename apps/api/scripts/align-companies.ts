// Lines the companies' accounts up with HR's master data, with nobody added by hand (27 Nov 2026, the
// backend developer: "ready for production: check the database, then update it so the accounts are
// aligned; no manual adding"). HR's sheet ("HR Dashboard Project - UPDATED.xlsx", All Active
// Employees) is the basis:
//
// - The company is the Employee ID's: 2MG-… in 2MG Incorporated, GPI-… in Getmeds Philippines
//   Incorporated (made on the company list when it isn't there, its System admin naresh@getmeds.ph).
// - Who is who in 2MG: their Employee ID when it is already on their HR record, else their name (HR
//   writes "Last, First"; the CRM's spellings are kept, a different one is listed to be decided).
// - A GPI employee in 2MG's tree gets the same team and seat in Getmeds (its boxes made there as 2MG
//   has them), and leaves 2MG's (the seat stays, vacant; their history stays in 2MG).
// - Everyone of the sheet not in the tree: added in their company's top box, "To be placed (HR)".
// - Each signs in with their Zoho email as HR lists it (else the company email), whatever its domain
//   (sign-in finds the company that has it), until it is changed; an email two people share stays
//   the first one's.
// - With ALL_PASSWORD: everyone of HR's sheet (and Getmeds' System admin) gets that password, not asked
//   to change it (27 Nov: "the same password for all for now; we change them later"). Anyone else (an
//   Admin login, Aryan's own) keeps theirs. Never written here.
// - The data checks (Admin panel → Data checks) of each company, before, and after when applied.
//
// --together (27 Nov, the backend developer: "keep both companies connected for now; only what is
// written is tagged to the right company"): everyone stays in 2MG's database, so teams stay whole
// (Vanessa with her Hospital team); each one's employer (2MG or GPI, from the Employee ID) is on their
// HR record, and each order says which company invoices it. Getmeds is still made with its System
// admin, its own database empty of people for now.
// --by-id: see below, where the arguments are read.
// --management=<Employee ID>: that person also gets a seat leading a "Management" box at the top (Ma'am
// Veron, 27 Nov), so the Management desk is theirs.
// HR's sheet may be the .xlsx or a .csv with the same columns.
//
// Check first (the default): it reads and says what it would do; nothing is written. --apply writes.
//
//   On a computer (a trial's folders; see scripts/trial-companies.ts):
//     TRIAL_DIR=<folder> ALL_PASSWORD=<…> npx tsx scripts/align-companies.ts "<HR master data.xlsx>" [--apply]
//   Live (Coolify's API environment: DATABASE_URL, and CONTROL_DATABASE_URL where it is set), only on
//   Aryan's word, after a database backup:
//     ALL_PASSWORD=<…> npx tsx scripts/align-companies.ts "<HR master data.xlsx>" --live [--apply]

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { hashPassword } from "../src/auth/password";
import { runChecks } from "../src/checks/integrity";
import { asCompany } from "../src/companies/context";
import { folderPlaces, openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { type Database, rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { updateRecord } from "../src/hr/people";
import { addPerson, addSeat, addUnit, fillSeat, fillSeatLogins, personLeaves, projectOrg, asHr } from "../src/org/service";
import { readXlsxBytes } from "../src/reports/xlsx-read";
import type { Me } from "../src/types";

const GETMEDS = { name: "Getmeds Philippines Incorporated", code: "GPI", loginId: "naresh@getmeds.ph", domain: "getmeds.ph" };
const TO_PLACE = "To be placed (HR)";

const apply = process.argv.includes("--apply");
const together = process.argv.includes("--together");
// --customers (7 Dec, the developer: "copy all, I'm the one to trim later"): every 2MG customer is
// copied into Getmeds too (once: only while Getmeds has none), so GPI's people find theirs.
const withCustomers = process.argv.includes("--customers");
const managementId = process.argv.find((one) => one.startsWith("--management="))?.slice("--management=".length).replace(/\s*-\s*/, "-").toUpperCase() ?? null;
// --copy (6 Dec): the live copy on this computer (scripts/live-copy.mjs, DATABASE_URL on localhost).
const copy = process.argv.includes("--copy");
const live = process.argv.includes("--live") || copy;
if (copy && !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? ""))
  throw new Error("--copy is for the live copy on this computer: DATABASE_URL must be on localhost.");
// --by-id (7 Dec, the developer: "for your split just look for 2MG and GPI so you know where to put
// them"): no HR sheet; each person's company is the Employee ID already on their HR record (2MG-… or
// GPI-…), and they keep the email they sign in with. Nobody is added; no ID, they stay where they are.
const byId = process.argv.includes("--by-id");
const file = process.argv.slice(2).find((one) => !one.startsWith("--"));
if (!byId && (!file || !existsSync(file))) throw new Error("Give HR's master data (.xlsx), or --by-id.");
const password = process.env.ALL_PASSWORD ?? null;
if (password !== null && password.length < 8) throw new Error("ALL_PASSWORD needs 8 characters or more.");
if (live && !process.env.DATABASE_URL) throw new Error("--live needs DATABASE_URL (the API's, in Coolify).");
if (!live && !process.env.TRIAL_DIR) throw new Error("Give TRIAL_DIR (a trial's folder on this computer), or --live on Aryan's word.");
process.env.COMPANIES = "on";
process.env.CHANNEL_JOBS = "off";

const said: string[] = [];
const toLook: string[] = [];
const say = (line: string) => said.push(`${apply ? "" : "would: "}${line}`);

// ---- The companies, as the server opens them; nothing of the server's own runs (no messages) ----
const places = live ? postgresPlaces(process.env.DATABASE_URL as string) : folderPlaces(join(resolve(process.env.TRIAL_DIR as string), "pg"));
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
    return { fetch: () => new Response("align-companies", { status: 503 }) };
  },
});
const home = list.home();
console.log(`${copy ? "LIVE COPY (this computer)" : live ? "LIVE" : `Trial (${process.env.TRIAL_DIR})`} · ${apply ? "APPLYING" : "checking only (nothing is written)"}${together ? " · together: everyone in 2MG's database" : " · by Employee ID: GPI people into Getmeds"}`);
for (const one of list.all()) console.log(`  company: ${one.ref.name} (${one.ref.code}, Org ID ${one.ref.orgId}, @${one.ref.loginDomain})`);

const checksOf = async (one: Running, when: string) => {
  const result = await runChecks(one.db);
  const bad = result.checks.filter((check) => !check.ok);
  console.log(`  [${one.ref.code}] data checks ${when}: ${bad.length ? `${bad.length} of ${result.checks.length} with problems` : `all ${result.checks.length} fine`}`);
  for (const check of bad) console.log(`      ${check.label}: ${check.count}${check.problems[0] ? ` (e.g. ${check.problems[0]})` : ""}`);
};
console.log("\nThe database now:");
for (const one of list.all()) {
  const [counts] = await rows<{ people: number; seats: number; vacant: number; noPassword: number }>(
    one.db,
    sql`select (select count(*) from person where active)::int as people,
      (select count(*) from seat where active)::int as seats,
      (select count(*) from seat s where s.active and not exists (select 1 from seat_holder h where h.seat_id = s.id and h.kind = 'holder'
        and (h.ends_on is null or h.ends_on >= current_date)))::int as vacant,
      (select count(*) from person where active and password_pending)::int as "noPassword"`,
  );
  console.log(`  [${one.ref.code}] ${counts?.people} people, ${counts?.seats} seats (${counts?.vacant} vacant), ${counts?.noPassword} without a password yet`);
  await checksOf(one, "before");
}

// ---- HR's master data ----
/** `emails`: the Zoho email first (27 Nov: "use their Zoho emails, not the company email"), then the company email. */
type SheetPerson = { id: string; employer: "2mg" | "gpi"; first: string; last: string; name: string; full: string; emails: string[]; zoho: string[] };
/** A CSV line's cells (quotes as Excel writes them). */
const csvCells = (line: string) => {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string;
    if (quoted && ch === '"' && line[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      out.push(cell);
      cell = "";
    } else cell += ch;
  }
  out.push(cell);
  return out;
};
const sheetFile = file ?? "";
const rawRows = byId ? [] : sheetFile.toLowerCase().endsWith(".csv")
  ? readFileSync(sheetFile, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map(csvCells)
  : (readXlsxBytes(new Uint8Array(readFileSync(sheetFile)))[0]?.rows ?? []).map((row) => row.cells);
const cells = rawRows.map((row) => row.map((cell) => String(cell ?? "").replace(/\s+/g, " ").trim()));
const headAt = byId ? 0 : cells.findIndex((row) => row.includes("EMP. ID NO."));
if (headAt < 0) throw new Error("No 'EMP. ID NO.' column in the first sheet.");
const head = (cells[headAt] ?? []) as string[];
const col = (name: string) => head.indexOf(name);
/** --by-id: everyone working with a 2MG-… or GPI-… Employee ID, in any company, once per ID. */
async function fromIds(): Promise<SheetPerson[]> {
  const out = new Map<string, SheetPerson>();
  for (const one of list.all()) {
    const found = await rows<{ code: string; name: string; first: string | null; last: string | null }>(
      one.db,
      sql`select e.employee_code as code, p.name, p.first_name as first, p.last_name as last
        from person p join employee e on e.person_id = p.id
        where p.active and p.role <> 'admin' and upper(regexp_replace(e.employee_code, '[[:space:]]', '', 'g')) ~ '^(2MG|GPI)-'
        order by p.id`,
    );
    for (const row of found) {
      const id = row.code.replace(/\s/g, "").toUpperCase();
      const had = out.get(id);
      if (had && had.name.trim().toLowerCase() !== row.name.trim().toLowerCase()) toLook.push(`${id}: the same Employee ID on "${had.name}" and "${row.name}" (${one.ref.code}). Which is it?`);
      if (had) continue;
      // No name parts: the last word is the last name, so someone in a company without an ID (Gilbert in
      // Getmeds) is still found by name, and not made twice.
      const parts = row.name.trim().split(/\s+/);
      const last = row.last ?? (parts.length > 1 ? (parts.at(-1) as string) : "");
      const first = row.first ?? (parts.length > 1 ? parts.slice(0, -1).join(" ") : row.name);
      out.set(id, { id, employer: id.startsWith("GPI") ? "gpi" : "2mg", first, last, name: row.name, full: row.name, emails: [], zoho: [] });
    }
  }
  return [...out.values()];
}
const people: SheetPerson[] = byId ? await fromIds() : cells
  .slice(headAt + 1)
  .filter((row) => row[col("EMP. ID NO.")] && row[col("EMP. ID NO.")] !== "EMP. ID NO.")
  .map((row) => {
    const id = (row[col("EMP. ID NO.")] as string).replace(/\s*-\s*/, "-").toUpperCase();
    const first = row[col("FIRST NAME")] ?? "";
    const last = row[col("LAST NAME")] ?? "";
    const full = row[col("COMPLETE NAME OF EMPLOYEE")] ?? "";
    // "Last, First M.": its first name too (the FIRST NAME column has "EM" for Melanie).
    const fromFull = full.split(",")[1]?.replace(/\s[A-Z]\.\s*$/, "").trim() ?? "";
    const listed = (cell: string | undefined) =>
      (cell ?? "")
        .split(/[/,;]| or /)
        .map((one) => one.trim().toLowerCase())
        .filter((one) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(one));
    const zoho = listed(row[col("ZOHO EMAIL")]);
    const emails = [...new Set([...zoho, ...listed(row[col("COMPANY EMAIL")])])];
    return { id, employer: id.startsWith("GPI") ? "gpi" : "2mg", first: `${first} ${fromFull}`, last, name: `${first} ${last}`, full, emails, zoho };
  });
console.log(`\n${byId ? "By Employee ID" : "HR's sheet"}: ${people.length} people (${people.filter((one) => one.employer === "2mg").length} 2MG, ${people.filter((one) => one.employer === "gpi").length} GPI)`);

// ---- Names: the same people, written "Last, First" by HR ----
const words = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z ]/g, " ")
    .split(" ")
    .filter((one) => one.length > 1 && !["ma", "jr", "sr", "ii", "iii"].includes(one));
const like = (a: string, b: string) => {
  if (a === b) return 1;
  let before = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++)
      now[j] = Math.min((before[j] ?? 0) + 1, (now[j - 1] ?? 0) + 1, (before[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    before = now;
  }
  return 1 - (before[b.length] ?? 0) / Math.max(a.length, b.length);
};
const fits = (person: SheetPerson, name: string) => {
  const theirs = words(name);
  const last = words(person.last);
  const first = words(person.first);
  const firsts = [...first, first.join("")];
  const lastFits = last.length > 0 && theirs.some((one) => last.some((part) => like(part, one) >= 0.8));
  const firstFits = first.length > 0 && theirs.some((one) => firsts.some((part) => like(part, one) >= 0.75));
  return (lastFits ? 2 : 0) + (firstFits ? 1 : 0);
};
const sameName = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

type Known = { id: number; name: string; email: string | null; code: string | null; seated: boolean };
const knownIn = (db: Database) =>
  rows<Known>(
    db,
    sql`select p.id::int as id, p.name, p.email, e.employee_code as code,
        exists (select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active where h.person_id = p.id and s.title <> ${TO_PLACE}
          and (h.ends_on is null or h.ends_on >= current_date)) as seated
      from person p left join employee e on e.person_id = p.id where p.active and p.role <> 'admin'`,
  );

/** Each sheet person to someone already in a company: their Employee ID, else their name (two
 *  passes: first and last name; then the last name alone where only one of each is left). */
function matchUp(sheetPeople: SheetPerson[], known: Known[]) {
  const taken = new Map<number, SheetPerson>();
  const free: SheetPerson[] = [];
  for (const person of sheetPeople) {
    const byCode = known.find((one) => one.code && one.code.replace(/\s/g, "").toUpperCase() === person.id);
    if (byCode && !taken.has(byCode.id)) {
      taken.set(byCode.id, person);
      continue;
    }
    const ranked = known
      .filter((one) => !one.code && !taken.has(one.id))
      .map((one) => ({ one, score: fits(person, one.name) }))
      .filter((one) => one.score >= 3)
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (best && (ranked.length === 1 || (ranked[1]?.score ?? 0) < best.score)) taken.set(best.one.id, person);
    else free.push(person);
  }
  for (const person of [...free]) {
    const lastFits = (name: string) => words(name).some((one) => words(person.last).some((part) => like(part, one) >= 0.8));
    const open = known.filter((one) => !one.code && !taken.has(one.id) && lastFits(one.name));
    const rivals = free.filter((other) => other !== person && sameName(other.last, person.last));
    const only = open[0];
    if (open.length === 1 && only && !rivals.length) {
      taken.set(only.id, person);
      free.splice(free.indexOf(person), 1);
    }
  }
  return { taken, free };
}

// ---- Getmeds: on the list, with its System admin ----
let getmeds = list.all().find((one) => one.ref.code === GETMEDS.code || one.ref.loginDomain === GETMEDS.domain) ?? null;
if (!getmeds) {
  say(`add ${GETMEDS.name} (${GETMEDS.code}, @${GETMEDS.domain}), its System admin ${GETMEDS.loginId}`);
  if (apply) getmeds = (await list.add({ name: GETMEDS.name, code: GETMEDS.code, loginId: GETMEDS.loginId }, null)).company;
} else {
  const [gmAdmin] = await rows<{ email: string }>(getmeds.db, sql`select lower(email) as email from person where role = 'admin' and active order by id limit 1`);
  if (gmAdmin?.email !== GETMEDS.loginId) {
    say(`${getmeds.ref.name}'s login ID ${gmAdmin?.email ?? "(none)"} becomes ${GETMEDS.loginId}`);
    if (apply) await list.change(getmeds.ref.orgId, { loginId: GETMEDS.loginId }, null);
  }
}

const adminOf = async (db: Database): Promise<Me> => {
  const [one] = await rows<{ id: number; name: string }>(db, sql`select id::int as id, name from person where role = 'admin' and active order by id limit 1`);
  if (!one) throw new Error("A company has no System admin working.");
  // The sheet's people and their places are HR's (docs/PLAN.md 34): the Admin's name, HR's hands.
  return asHr({ id: one.id, name: one.name, role: "admin", roleLabel: "Admin", email: null, title: null, mustChangePassword: false, channel: null, area: null, reportsTo: null } as Me);
};

// Every login email already somebody's, in either company: one person each.
const used = new Map<string, string>();
/** Everyone of HR's sheet, per company, by person: the ones the one password is for. */
const sheetPeople = new Map<Running, Set<number>>();
const ofSheet = (one: Running, personId: number) => {
  const set = sheetPeople.get(one) ?? new Set<number>();
  set.add(personId);
  sheetPeople.set(one, set);
};
for (const one of list.all())
  for (const row of await rows<{ email: string; code: string | null }>(
    one.db,
    sql`select lower(p.email) as email, e.employee_code as code from person p left join employee e on e.person_id = p.id where p.active and p.email is not null`,
  ))
    used.set(row.email, row.code ?? "admin");

/** Their Zoho email as HR lists it (27 Nov: "use their Zoho emails, not the company email"), kept as
 *  it is whatever its domain: of two, the one on their company's domain; with no Zoho email, the
 *  company email; none when it is someone else's already. */
function workEmail(person: SheetPerson, domain: string, current: string | null): string | null {
  const from = person.zoho.length ? person.zoho : person.emails;
  const email = from.find((one) => one.endsWith(`@${domain}`)) ?? from[0] ?? null;
  if (!email || email === current) return null;
  const owner = used.get(email);
  if (owner && owner !== person.id) {
    toLook.push(`${person.id} ${person.name}: ${email} is already someone else's login (${owner}); keeps their own login.`);
    return null;
  }
  used.set(email, person.id);
  return email;
}

/** The day before today in Manila: a mover's last day in 2MG, so today they start in Getmeds and
 *  nobody counts as still sitting in their 2MG seat (data check "hr_left_login"). */
const yesterday = new Date(Date.now() + 8 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);

const write = async (one: Running, work: () => Promise<void>) => {
  if (apply) await asCompany(one.ref, work);
};

// ---- 2MG's people ----
const homeMe = await adminOf(home.db);
const homeKnown = await knownIn(home.db);
const twoMg = matchUp(people, homeKnown);
for (const [personId, person] of twoMg.taken) {
  const was = homeKnown.find((one) => one.id === personId) as Known;
  if (!sameName(was.name, person.name)) toLook.push(`${person.id}: the CRM says "${was.name}", HR's sheet "${person.full}". Which spelling?`);
  if (person.employer === "gpi" && !together) continue;
  ofSheet(home, personId);
  const email = workEmail(person, home.ref.loginDomain, was.email?.toLowerCase() ?? null);
  if (was.code !== person.id) say(`[2MG] ${was.name}: Employee ID ${person.id}, employer ${person.employer.toUpperCase()}`);
  if (email) say(`[2MG] ${was.name}: signs in with ${email}`);
  await write(home, async () => {
    if (was.code !== person.id) await updateRecord(home.db, homeMe, personId, { employeeCode: person.id, company: person.employer });
    if (email) await home.db.execute(sql`update person set email = ${email} where id = ${personId}`);
  });
}
for (const one of homeKnown) if (!twoMg.taken.has(one.id)) toLook.push(`[2MG] ${one.name}${one.code ? ` (${one.code})` : ""}: ${byId ? "no 2MG or GPI Employee ID" : "in the CRM, not in HR's sheet"} (left as it is).`);

/** Someone of HR's sheet in no company yet: their work email, else a login of their first name, in
 *  the company's top box, for HR to place. */
async function addUnplaced(one: Running, me: Me, person: SheetPerson) {
  // On the live copy HR's sheet (27 Nov) is older than the data: someone not there was marked as left
  // since, or never joined. Nobody is added from it; HR adds who is missing.
  if (copy) {
    if (!byId) toLook.push(`${person.id} ${person.name}: on HR's 27 Nov sheet, not working in the CRM (left since, or never added): not added.`);
    return;
  }
  const base = (words(person.first)[0] ?? "person").replace(/[^a-z]/g, "");
  let login = workEmail(person, one.ref.loginDomain, null) ?? `${base}@${one.ref.loginDomain}`;
  for (let n = 2; used.has(login) && used.get(login) !== person.id; n++) login = `${base}${n}@${one.ref.loginDomain}`;
  used.set(login, person.id);
  say(`[${one.ref.code}] add ${person.name} (${person.id}), ${TO_PLACE}, signs in with ${login}`);
  await write(one, async () => {
    const [top] = await rows<{ id: number }>(one.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
    const made = await addPerson(one.db, me, { name: person.name, email: login, unitId: top?.id, title: TO_PLACE, module: "staff", employeeCode: person.id });
    await updateRecord(one.db, me, made.personId, { company: person.employer });
    ofSheet(one, made.personId);
  });
}
for (const person of twoMg.free.filter((one) => together || one.employer === "2mg")) await addUnplaced(home, homeMe, person);

// Ma'am Veron's Management desk (27 Nov): a seat leading a "Management" box at the top, as a second seat.
if (managementId) {
  const person = people.find((one) => one.id === managementId);
  const personId = [...twoMg.taken].find(([, one]) => one.id === managementId)?.[0];
  if (!person || !personId) toLook.push(`--management=${managementId}: nobody with that Employee ID in 2MG.`);
  else {
    const [has] = await rows(
      home.db,
      sql`select 1 as one from seat_holder h join seat s on s.id = h.seat_id and s.active where h.person_id = ${personId} and s.module = 'management'
        and (h.ends_on is null or h.ends_on >= current_date)`,
    );
    if (!has) {
      say(`[2MG] ${person.name} (${person.id}): a seat leading "Management", so the Management desk is theirs (their other seat stays)`);
      await write(home, async () => {
        const [top] = await rows<{ id: number }>(home.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
        const [box] = await rows<{ id: number }>(home.db, sql`select id::int as id from org_unit where parent_id = ${top?.id} and active and lower(name) = 'management'`);
        const unitId = box?.id ?? (await addUnit(home.db, homeMe, { name: "Management", kind: "department", parentId: top?.id as number })).unitId;
        const [lead] = await rows<{ id: number }>(home.db, sql`select id::int as id from seat where unit_id = ${unitId} and active and lead`);
        const seatId = lead?.id ?? (await addSeat(home.db, homeMe, { unitId, title: "Operations Management", module: "management", lead: true })).seatId;
        await fillSeat(home.db, homeMe, seatId, { personId, keepOther: true, reason: "Management desk (27 Nov)" });
      });
    }
  }
}

// ---- Getmeds' people (by Employee ID; --together keeps them in 2MG's database) ----
if (getmeds && !together) {
  const gm = getmeds;
  const gmMe = await adminOf(gm.db);
  const gmKnown = await knownIn(gm.db);
  const gpiPeople = people.filter((one) => one.employer === "gpi");
  const inGm = matchUp(gpiPeople, gmKnown);
  for (const [personId, person] of inGm.taken) {
    const was = gmKnown.find((one) => one.id === personId) as Known;
    ofSheet(gm, personId);
    const email = workEmail(person, gm.ref.loginDomain, was.email?.toLowerCase() ?? null);
    if (was.code !== person.id) say(`[GPI] ${was.name}: Employee ID ${person.id}, employer GPI`);
    if (email) say(`[GPI] ${was.name}: signs in with ${email}`);
    await write(gm, async () => {
      if (was.code !== person.id) await updateRecord(gm.db, gmMe, personId, { employeeCode: person.id, company: "gpi" });
      if (email) await gm.db.execute(sql`update person set email = ${email} where id = ${personId}`);
    });
  }

  // A box of 2MG's tree, made the same in Getmeds (its name, kind and channel, under the same boxes).
  const gmUnits = new Map<number, number>();
  async function gmUnitOf(homeUnitId: number): Promise<number> {
    const had = gmUnits.get(homeUnitId);
    if (had) return had;
    const [unit] = await rows<{ name: string; kind: string; parentId: number | null; channel: string | null }>(
      home.db,
      sql`select u.name, u.kind, u.parent_id::int as "parentId", c.code as channel from org_unit u left join channel c on c.id = u.channel_id where u.id = ${homeUnitId}`,
    );
    if (!unit) throw new Error(`No box ${homeUnitId} on 2MG's tree.`);
    const [top] = await rows<{ id: number }>(gm.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
    if (unit.parentId === null) {
      gmUnits.set(homeUnitId, top?.id as number);
      return top?.id as number;
    }
    const parent = await gmUnitOf(unit.parentId);
    const [same] = await rows<{ id: number }>(gm.db, sql`select id::int as id from org_unit where parent_id = ${parent} and active and lower(name) = lower(${unit.name})`);
    let id = same?.id;
    if (!id) {
      const [channel] = unit.channel ? await rows<{ id: number }>(gm.db, sql`select id::int as id from channel where code = ${unit.channel}`) : [];
      id = (await addUnit(gm.db, gmMe, { name: unit.name, kind: unit.kind as never, parentId: parent, channelId: channel?.id ?? null })).unitId;
    }
    gmUnits.set(homeUnitId, id);
    return id;
  }

  // GPI employees in 2MG's tree (6 Dec: and those with no seat yet, into Getmeds' top box for HR to
  // place, so nobody is left in both), leads first (their boxes are made under them): the same team and
  // seat in Getmeds; their 2MG seats left vacant, their 2MG record marked as left (history kept).
  const gpiIn2mg = [...twoMg.taken].filter(([personId, person]) => person.employer === "gpi" && !gmKnown.some((one) => one.code === person.id) && ![...inGm.taken.values()].includes(person));
  // One sign-in per human (6 Dec): the email goes with them; their closed 2MG record keeps its name,
  // HR record and history (the email is written in its leave note), and no longer answers to it.
  const releaseEmail = (personId: number) => home.db.execute(sql`update person set email = null where id = ${personId} and not active`);
  // The seat login goes with the person too (6 Dec: Saroj keeps fin1): the 2MG seat they left gets the
  // next number after the highest of its kind (fin1 -> fin9), so nobody's email or old login meets it.
  const freshLogins = async (personId: number) => {
    const left = await rows<{ id: number; login: string }>(
      home.db,
      sql`select s.id::int as id, lower(s.login) as login from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = ${personId} and h.kind = 'holder' and s.login is not null and h.ends_on >= current_date - 1
          and not exists (select 1 from seat_holder x where x.seat_id = s.id and x.kind = 'holder' and x.person_id <> ${personId}
            and (x.ends_on is null or x.ends_on >= current_date))`,
    );
    for (const seat of left) {
      const prefix = seat.login.replace(/\d+$/, "");
      const [top] = await rows<{ n: number }>(
        home.db,
        sql`select coalesce(max(substring(lower(login) from ${`^${prefix}([0-9]+)$`})::int), 0) as n from seat where lower(login) ~ ${`^${prefix}[0-9]+$`}`,
      );
      await home.db.execute(sql`update seat set login = ${`${prefix}${(top?.n ?? 0) + 1}`} where id = ${seat.id}`);
    }
  };
  const seatsOf = async (personId: number) =>
    rows<{ seatId: number; unitId: number; title: string; module: string; lead: boolean; area: string | null; cities: string[] | null; open: number; login: string | null }>(
      home.db,
      sql`select s.id::int as "seatId", s.unit_id::int as "unitId", s.title, s.module, s.lead, a.name as area, a.cities, lower(s.login) as login,
          (select count(*) from sales_order o where o.seat_id = s.id and o.status not in ('completed', 'cancelled', 'draft'))::int as open
        from seat_holder h join seat s on s.id = h.seat_id and s.active left join area a on a.id = s.area_id
        where h.person_id = ${personId} and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= current_date)
        order by s.lead desc, h.starts_on, h.id`,
    );
  const withSeats = await Promise.all(gpiIn2mg.map(async ([personId, person]) => ({ personId, person, seats: await seatsOf(personId) })));
  /** Each moved seat in Getmeds, and the login ID it had at 2MG: kept (6 Dec: Saroj keeps fin1). */
  const movedLogins: { seatId: number; login: string | null; who: string; homeSeatId?: number; homePerson?: number; gmPerson?: number }[] = [];
  /** Who each mover is in Getmeds (2MG person id -> Getmeds person id), for the customers they point at. */
  const movedPeople = new Map<number, number>();
  withSeats.sort((a, b) => Number(Boolean(b.seats[0]?.lead)) - Number(Boolean(a.seats[0]?.lead)));
  for (const { personId, person, seats } of withSeats) {
    const was = homeKnown.find((one) => one.id === personId) as Known;
    const first = seats[0];
    // HR's sheet's email, else the one they sign in with today (6 Dec): nobody arrives without one they had.
    const email = workEmail(person, gm.ref.loginDomain, null) ?? was.email?.toLowerCase() ?? null;
    const open = seats.reduce((sum, seat) => sum + seat.open, 0);
    say(`[GPI] ${was.name} (${person.id}): "${first?.title ?? TO_PLACE}" ${first ? "copied" : "(no seat in 2MG)"} into Getmeds${email ? `, signs in with ${email}` : ""}; leaves 2MG (seat vacant${open ? `, ${open} open orders stay with it` : ""})`);
    for (const other of seats.slice(1)) toLook.push(`${person.id} ${was.name}: also holds "${other.title}" at 2MG; only their first seat is copied.`);
    await write(gm, async () => {
      const [top] = await rows<{ id: number }>(gm.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
      const unitId = first ? await gmUnitOf(first.unitId) : (top?.id as number);
      const [leadHere] = first?.lead ? await rows(gm.db, sql`select 1 as one from seat where unit_id = ${unitId} and active and lead`) : [];
      const lead = Boolean(first?.lead) && !leadHere;
      const areaTaken = first?.area ? (await rows(gm.db, sql`select 1 as one from area where lower(name) = lower(${first.area})`)).length > 0 : false;
      const made = await addPerson(gm.db, gmMe, {
        name: was.name,
        email,
        unitId,
        title: first?.title ?? TO_PLACE,
        module: (!first ? "staff" : lead ? first.module : first.module === "team_lead" || first.module === "manager" ? "medrep" : first.module) as never,
        lead,
        ...(first?.area && !areaTaken ? { newArea: { name: first.area, cities: first.cities ?? [] } } : {}),
        employeeCode: person.id,
      });
      await updateRecord(gm.db, gmMe, made.personId, { company: "gpi" });
      movedLogins.push({ seatId: made.seatId, login: first?.login ?? null, who: `${person.id} ${was.name}`, homeSeatId: first?.seatId });
      movedPeople.set(personId, made.personId);
      // The V2 rule (3 Dec): the person comes as they are: their password (copied as it is, not asked
      // again), PIN, name parts and phone, and their whole HR record (pay, IDs, bank); their 2MG
      // record stays in 2MG as history.
      const [them] = await rows<{ person: Record<string, unknown>; employee: Record<string, unknown> | null }>(
        home.db,
        sql`select jsonb_build_object('password_hash', p.password_hash, 'must_change_password', p.must_change_password,
              'password_pending', p.password_pending, 'pin_hash', p.pin_hash, 'pin_set_at', p.pin_set_at, 'phone', p.phone,
              'first_name', p.first_name, 'middle_name', p.middle_name, 'last_name', p.last_name, 'name_suffix', p.name_suffix) as person,
            (select to_jsonb(e) - 'person_id' - 'company' - 'employee_code' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by'
               - 'second_approver_id' - 'profile_done_at' from employee e where e.person_id = p.id) as employee
          from person p where p.id = ${personId}`,
      );
      if (them) {
        const person = them.person;
        await gm.db.execute(
          sql`update person set password_hash = ${person.password_hash as string | null}, must_change_password = ${person.must_change_password as boolean},
              password_pending = ${person.password_pending as boolean}, pin_hash = ${person.pin_hash as string | null},
              pin_set_at = ${person.pin_set_at as string | null}, phone = coalesce(${person.phone as string | null}, phone),
              first_name = ${person.first_name as string | null}, middle_name = ${person.middle_name as string | null},
              last_name = ${person.last_name as string | null}, name_suffix = ${person.name_suffix as string | null}
            where id = ${made.personId}`,
        );
        if (them.employee) {
          const fields = Object.keys(them.employee).filter((key) => /^[a-z_]+$/.test(key));
          if (fields.length)
            await gm.db.execute(
              sql`update employee e set ${sql.join(
                fields.map((key) => sql`${sql.identifier(key)} = r.${sql.identifier(key)}`),
                sql`, `,
              )} from jsonb_populate_record(null::employee, ${JSON.stringify(them.employee)}::jsonb) r where e.person_id = ${made.personId}`,
            );
        }
      }
      ofSheet(gm, made.personId);
      if (first?.lead && !lead) toLook.push(`${person.id} ${was.name}: led their 2MG team; Getmeds' copy has its lead already, so placed in it.`);
    });
    await write(home, async () => {
      await personLeaves(home.db, homeMe, personId, {
        lastDay: yesterday,
        reason: `Employed by ${GETMEDS.name} (${person.id}): works in Getmeds' own database${was.email ? `, signs in there with ${was.email}` : ""}`,
      });
      await releaseEmail(personId);
      await freshLogins(personId);
    });
  }
  // Someone already in Getmeds and still working in 2MG too (6 Dec: Gilbert, HR, signed in to both):
  // their 2MG seat comes to their Getmeds record (its password and history stay theirs there); the
  // 2MG record is closed, its history kept.
  for (const [gmId, person] of inGm.taken) {
    const homeId = [...twoMg.taken].find(([, one]) => one.id === person.id)?.[0];
    if (!homeId) continue;
    const was = homeKnown.find((one) => one.id === homeId) as Known;
    const seats = await seatsOf(homeId);
    const first = seats[0];
    say(`[GPI] ${was.name} (${person.id}): in both companies; ${first ? `"${first.title}" comes to their Getmeds record, ` : ""}leaves 2MG`);
    movedPeople.set(homeId, gmId);
    await write(gm, async () => {
      if (!first) return;
      const unitId = await gmUnitOf(first.unitId);
      const module = (first.module === "team_lead" || first.module === "manager" ? "medrep" : first.module) as never;
      const { seatId } = await addSeat(gm.db, gmMe, { unitId, title: first.title, module, lead: false });
      await fillSeat(gm.db, gmMe, seatId, { personId: gmId, keepOther: true, reason: "Their 2MG seat, moved with them (6 Dec)" });
      movedLogins.push({ seatId, login: first.login, who: `${person.id} ${was.name}`, homeSeatId: first.seatId });
    });
    await write(home, async () => {
      await personLeaves(home.db, homeMe, homeId, {
        lastDay: yesterday,
        reason: `Employed by ${GETMEDS.name} (${person.id}): works in Getmeds' own database${was.email ? `, signs in there with ${was.email}` : ""}`,
      });
      await releaseEmail(homeId);
      await freshLogins(homeId);
    });
  }

  // The moved seats keep their 2MG login IDs where Getmeds has no seat with it; the others get the
  // next free one, as any new seat.
  if (movedLogins.length) {
    const kept = movedLogins.filter((one) => one.login);
    say(`[GPI] ${kept.length} moved seats keep their 2MG login IDs (${kept.map((one) => one.login).join(", ")})`);
    await write(gm, async () => {
      await gm.db.execute(sql`update seat set login = null where id in (${sql.join(movedLogins.map((one) => sql`${one.seatId}`), sql`, `)})`);
      for (const one of kept) {
        const [taken] = await rows(gm.db, sql`select 1 as one from seat where active and lower(login) = ${one.login}`);
        if (taken) toLook.push(`${one.who}: Getmeds already has a seat with ${one.login}; theirs gets the next free one.`);
        else await gm.db.execute(sql`update seat set login = ${one.login} where id = ${one.seatId}`);
      }
      await fillSeatLogins(gm.db);
    });
  }
  // Customers (7 Dec, --customers): every 2MG customer into Getmeds, once (only while Getmeds has none),
  // with the same numbers, so a doctor stays at their hospital. Who added or reviewed one, its area and
  // the seat that keeps it on the map follow the movers to their Getmeds copies; else Getmeds' admin
  // (a name it must have) or nothing. Their orders and history stay 2MG's.
  if (withCustomers) {
    const [has] = await rows<{ n: number }>(gm.db, sql`select count(*)::int as n from customer`);
    if (has?.n) toLook.push(`[GPI] Getmeds has ${has.n} customers already: none copied.`);
    else {
      const all = await rows<{ row: Record<string, unknown> }>(home.db, sql`select to_jsonb(c) as row from customer c order by c.id`);
      const homeAreas = new Map(
        (await rows<{ id: number; name: string }>(home.db, sql`select id::int as id, lower(name) as name from area`)).map((one) => [one.id, one.name]),
      );
      const gmAreas = new Map(
        (await rows<{ id: number; name: string }>(gm.db, sql`select id::int as id, lower(name) as name from area`)).map((one) => [one.name, one.id]),
      );
      const seats = new Map(movedLogins.filter((one) => one.homeSeatId).map((one) => [one.homeSeatId as number, one.seatId]));
      const who = (id: unknown) => (id == null ? null : (movedPeople.get(Number(id)) ?? null));
      const copies = all.map(({ row }) => ({
        ...row,
        added_by: who(row.added_by) ?? gmMe.id,
        reviewed_by: who(row.reviewed_by),
        pinned_by: who(row.pinned_by),
        refill_set_by: who(row.refill_set_by),
        area_id: row.area_id == null ? null : (gmAreas.get(homeAreas.get(Number(row.area_id)) ?? "") ?? null),
        map_seat_id: row.map_seat_id == null ? null : (seats.get(Number(row.map_seat_id)) ?? null),
      }));
      const inArea = copies.filter((one) => one.area_id !== null).length;
      say(`[GPI] ${copies.length} customers copied from 2MG (${inArea} keep their area; the rest have none in Getmeds yet)`);
      await write(gm, async () => {
        const columns = (
          await rows<{ name: string }>(
            gm.db,
            sql`select column_name as name from information_schema.columns where table_schema = 'public' and table_name = 'customer' order by ordinal_position`,
          )
        ).map((one) => sql.identifier(one.name));
        const list = sql.join(columns, sql`, `);
        await gm.db.execute(
          sql`insert into customer (${list}) overriding system value
            select ${list} from jsonb_populate_recordset(null::customer, ${JSON.stringify(copies)}::jsonb)`,
        );
        await gm.db.execute(sql`select setval(pg_get_serial_sequence('customer', 'id'), (select max(id) from customer))`);
      });
    }
  }

  const placedGpi = new Set([...inGm.taken.values(), ...withSeats.map((one) => one.person)]);
  for (const person of gpiPeople.filter((one) => !placedGpi.has(one) && !gmKnown.some((known) => known.code === one.id))) await addUnplaced(gm, gmMe, person);
  for (const one of gmKnown) if (!inGm.taken.has(one.id)) toLook.push(`[GPI] ${one.name}${one.code ? ` (${one.code})` : ""}: ${byId ? "no 2MG or GPI Employee ID" : "in Getmeds, not in HR's sheet"} (left as it is).`);
} else if (!together) toLook.push(`${GETMEDS.name} isn't on the list yet: its people are added when this is applied.`);

// ---- One password for HR's sheet's people, for now (an Admin login, Aryan's own keep theirs) ----
if (password !== null) {
  const hash = await hashPassword(password);
  if (getmeds) {
    const [gmAdmin] = await rows<{ id: number }>(getmeds.db, sql`select id::int as id from person where lower(email) = ${GETMEDS.loginId} and active`);
    if (gmAdmin) ofSheet(getmeds, gmAdmin.id);
  }
  for (const one of list.all()) {
    const ids = [...(sheetPeople.get(one) ?? [])];
    // Added in this run: counted by the sheet's people not yet there (their ids come when applied).
    say(`[${one.ref.code}] the same password for ${ids.length} people of HR's sheet${apply ? "" : " (and whoever this run adds)"}, not asked to change it`);
    if (!ids.length) continue;
    await write(one, async () => {
      await one.db.execute(
        sql`update person set password_hash = ${hash}, password_pending = false, must_change_password = false
          where active and id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
      );
    });
  }
} else toLook.push("No ALL_PASSWORD: passwords left as they are.");

if (apply)
  for (const one of list.all()) {
    await asCompany(one.ref, () => projectOrg(one.db));
  }

console.log(`\n${apply ? "Done" : "It would do"} (${said.length}):`);
for (const line of said) console.log(`  ${line}`);
console.log(`\nTo look at (${toLook.length}):`);
for (const line of toLook) console.log(`  ${line}`);
if (apply) {
  console.log("\nAfter:");
  for (const one of list.all()) await checksOf(one, "after");
}
process.exit(0);
