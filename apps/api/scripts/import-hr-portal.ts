// Brings the HR Portal's employee records into Bishnoi One's HR records (22 Dec 2026, the user: "fetch
// the datas from HR portal, the datas there was already correct"). Local use: it reads the HR Portal's
// export (tables/employees.json) and the match list (HR Portal ID ↔ Bishnoi One person no.), and saves
// each matched person's record through HR's own Edit record (its checks and HR's trail), as the HR
// login given. Without --apply it only counts the matches; try it on a copy of the database first
// (PGLITE_DIR=<copy>) to see what is refused.
//
//   pnpm --filter @2mg/api exec tsx scripts/import-hr-portal.ts --export=<folder> --matches=<csv> --as=hr4
//     [--pair=<HR Portal ID>:<person no.>]…   a match to add or put right
//     [--skip=<HR Portal ID>]…                a match to leave out
//     [--apply]
//
// Left as they are: the position (the seat's title), the salary and allowance (they wait for the CEO's
// yes), the work town, Time In / Time Out (the schedule) and leave balances.
// The database is the local one (PGLITE_DIR, or .data/pg): stop the API first, one process per folder.

import { readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import type { HrRecordInput } from "../src/api-types/hr-people";
import { startSession, whoIs, endSession } from "../src/auth/sessions";
import { openDatabase, rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { Refusal } from "../src/http";
import { updateRecord } from "../src/hr/people";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const value = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const values = (name: string) => args.filter((arg) => arg.startsWith(`--${name}=`)).map((arg) => arg.slice(name.length + 3));
const apply = args.includes("--apply");
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const folder = value("export") ?? stop("Say where the HR Portal export is: --export=<folder>.");
const matchFile = value("matches") ?? stop("Say where the match list is: --matches=<csv>.");
const login = value("as") ?? stop("Say whose HR login saves the records: --as=<login>.");

// ------------------------------------------------------------------ The HR Portal's records
type Portal = Record<string, string | boolean | null>;
const portal: Portal[] = JSON.parse(readFileSync(join(folder, "tables", "employees.json"), "utf8"));
const byId = new Map(portal.map((one) => [String(one.emp_id).trim(), one]));
const fullName = (one: Portal) => `${one.first_name ?? ""} ${one.last_name ?? ""}`.replace(/\s+/g, " ").trim().toLowerCase();

// ------------------------------------------------------------------ The matches
function csvRows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}
const [head, ...lines] = csvRows(readFileSync(matchFile, "utf8").replace(/^\uFEFF/, ""));
const col = (name: string) => head.indexOf(name);
const pairs = new Map<string, number>();
for (const line of lines) {
  const id = line[col("HR Portal ID")]?.trim();
  const no = Number(line[col("Bishnoi One person no.")]);
  if (id && no) pairs.set(id, no);
}
for (const id of values("skip")) pairs.delete(id.trim());
for (const one of values("pair")) {
  const at = one.lastIndexOf(":");
  const id = one.slice(0, at).trim();
  const no = Number(one.slice(at + 1));
  if (!byId.has(id) || !no) stop(`--pair=${one}: no such HR Portal ID, or no person number.`);
  pairs.set(id, no);
}
const persons = [...pairs.values()];
if (new Set(persons).size !== persons.length) stop("One Bishnoi One person is matched to two HR Portal records: --skip one.");

// ------------------------------------------------------------------ The database
const port = Number(process.env.PORT ?? 4100);
const running = await new Promise<boolean>((done) => {
  const socket = createConnection({ port, host: "127.0.0.1" });
  socket.setTimeout(1500, () => {
    socket.destroy();
    done(false);
  });
  socket.once("connect", () => {
    socket.destroy();
    done(true);
  });
  socket.once("error", () => done(false));
});
if (running) stop(`The API is running on :${port}. Stop it first (one process per local database).`);
const db = openDatabase({ dir: process.env.PGLITE_DIR ?? fileURLToPath(new URL("../../../.data/pg", import.meta.url)) });
await migrate(db);

const [hr] = await rows<{ id: number }>(
  db,
  sql`select h.person_id::int as id from seat_holder h join seat s on s.id = h.seat_id
    where lower(s.login) = ${login.toLowerCase()} and h.kind = 'holder' and h.ends_on is null limit 1`,
);
if (!hr) stop(`No one holds the login ${login}.`);
const token = await startSession(db, hr.id);
const me = (await whoIs(db, token)) ?? stop("That login couldn't be opened.");

// ------------------------------------------------------------------ One record, in our words
const text = (value: unknown) => {
  const words = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return words && !/^(n\/?a|none|-+|0)$/i.test(words) ? words : null;
};
/** The HR Portal keeps days as midnight in Manila written in UTC (2026-09-10T16:00Z is 11 Sep). */
const day = (value: unknown) => {
  if (typeof value !== "string" || !value) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  return new Date(at.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
};
/** A phone as the HR Portal holds it: a spreadsheet's "9171234567.0" gets its 0 back; of two
 *  ("0917… / 0918…") the first is kept; brackets and labels ("DITO:") go. */
const phone = (value: unknown) => {
  const first = text(value)?.split("/")[0] ?? "";
  let digits = first.replace(/\.0$/, "").replace(/[A-Za-z:()]/g, " ").replace(/\s+/g, " ").trim();
  if (/^9\d{9}$/.test(digits)) digits = `0${digits}`;
  return /\d{7}/.test(digits.replace(/[ -]/g, "")) ? digits : null;
};
const paper = (value: unknown) => (text(value)?.toLowerCase() === "done" ? "done" : text(value) ? "pending" : null);
const pick = <T extends string>(value: unknown, list: Record<string, T>) => list[(text(value) ?? "").toLowerCase()] ?? null;
const peopleNames = new Map<string, string[]>();
for (const one of portal) {
  if (one.employment_status !== "Active") continue;
  const list = peopleNames.get(fullName(one)) ?? [];
  list.push(String(one.emp_id).trim());
  peopleNames.set(fullName(one), list);
}
/** Reports To as the HR Portal names them: the person named, when they are one of ours. */
function bossOf(name: unknown): number | null {
  const words = text(name)?.toLowerCase();
  if (!words) return null;
  const found = portal.filter((one) => one.employment_status === "Active" && (fullName(one) === words || `${String(one.first_name).split(" ")[0]} ${one.last_name}`.toLowerCase() === words));
  if (found.length !== 1) return null;
  return pairs.get(String(found[0].emp_id).trim()) ?? null;
}

function recordOf(one: Portal): HrRecordInput {
  const zoho = text(one.zoho_email)?.toLowerCase() ?? null;
  const work = text(one.email)?.toLowerCase() ?? null;
  const education = text(one.highest_education);
  const bosses = [bossOf(one.reporting_to), bossOf(one.second_reporting_to)].filter((id): id is number => id !== null);
  const input: HrRecordInput = {
    employeeCode: text(one.emp_id) ?? undefined,
    firstName: text(one.first_name) ?? undefined,
    middleName: text(one.middle_name),
    lastName: text(one.last_name) ?? undefined,
    department: text(one.department),
    classification: pick(one.employment_classification, { probationary: "probationary", regular: "regular", "part-timer": "part_time" }) ?? undefined,
    hireDate: day(one.hire_date) ?? undefined,
    regularizedOn: day(one.regularization_date),
    newDesignation: text(one.new_designation),
    positionCategory: text(one.position_category),
    contractStatus: paper(one.employment_contract_status),
    jobDescriptionStatus: paper(one.job_description),
    companyRulesStatus: paper(one.company_rules),
    workArrangement: pick(one.work_arrangement, { "office based": "office", "field based": "field", "office / field based": "hybrid", remote: "remote" }),
    zohoEmail: zoho,
    workEmail: work && work !== zoho ? work : null,
    personalEmail: text(one.personal_email)?.toLowerCase() ?? null,
    contactNumber: phone(one.phone),
    mobile: phone(one.mobile_number),
    birthDate: day(one.date_of_birth),
    gender: pick(one.gender, { female: "female", male: "male" }),
    civilStatus: pick(one.marital_status, { single: "single", married: "married", marrie: "married", widowed: "widowed", separated: "separated", seperated: "separated" }),
    citizenship: text(one.citizenship),
    spouseName: text(one.spouse_name),
    fatherName: text(one.father_name),
    motherName: text(one.mother_name),
    address: text(one.complete_address),
    currentAddress: text(one.current_address),
    // Some HR Portal rows hold a relation here ("Mother"): not an education.
    education: education && !/^(mother|father|spouse|sister|brother)$/i.test(education) ? education : null,
    school: text(one.school_name),
    course: text(one.course_degree),
    emergencyName: text(one.emergency_contact_person),
    emergencyRelation: text(one.relationship),
    emergencyPhone: phone(one.emergency_contact_details),
    companyPhone: phone(one.company_issued_no),
    issuedEquipment: text(one.issued_equipment),
    bankName: text(one.bank_name),
    bankAccount: text(one.bank_account),
    sss: text(one.sss_number),
    philhealth: text(one.philhealth_number),
    pagibig: text(one.hdmf_number),
    tin: text(one.tin_number),
    noSss: one.sss_exempt === true,
    noPhilhealth: one.philhealth_exempt === true,
    noPagibig: one.pagibig_exempt === true,
    noTax: one.wtax_exempt === true,
  };
  if (bosses.length) input.reportsTo = [...new Set(bosses)];
  // An empty HR Portal cell leaves ours as it is.
  for (const key of Object.keys(input) as (keyof HrRecordInput)[]) if (input[key] === null || input[key] === undefined) delete input[key];
  return input;
}

// ------------------------------------------------------------------ Save, field by field when refused
let saved = 0;
const left: string[] = [];
for (const [id, personId] of pairs) {
  const one = byId.get(id);
  if (!one) {
    left.push(`${id}: not in the HR Portal export`);
    continue;
  }
  let input = recordOf(one);
  const dropped: string[] = [];
  for (let tries = 0; tries < 20; tries++) {
    try {
      if (!apply) {
        saved++;
        break;
      }
      await updateRecord(db, me, personId, input);
      saved++;
      break;
    } catch (error) {
      const field = error instanceof Refusal ? (error.field as keyof HrRecordInput | undefined) : undefined;
      if (!field || !(field in input) || field === "employeeCode" || field === "firstName" || field === "lastName") {
        left.push(`${id} → person ${personId}: not saved (${error instanceof Error ? error.message : String(error)})`);
        break;
      }
      dropped.push(`${field} (${(error as Error).message})`);
      const { [field]: _gone, ...rest } = input;
      input = rest;
    }
  }
  if (dropped.length) left.push(`${id} → person ${personId}: left out ${dropped.join("; ")}`);
}
await endSession(db, token);

console.log(`${apply ? "Saved" : "Would save"} ${saved} of ${pairs.size} records, as ${me.name}.`);
for (const line of left) console.log(`  ${line}`);
if (!apply) console.log("Nothing changed. Add --apply to do it.");
process.exit(0);
