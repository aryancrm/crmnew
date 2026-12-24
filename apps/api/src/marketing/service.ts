// Marketing activities (MKTG), the old Getmeds system's form and process (docs/FROM-GETMEDS-SYSTEM.md
// 1; the developer, 11 Dec 2026). A seller files a request for a fund; it goes up the approval route
// worked out when filed (the requester's Team Lead, Head… as the Admin set them; a step nobody fits
// is skipped and says why); each approver decides in the app or by the one-time link emailed to them;
// fully approved, Finance releases it with a journal in our own books; a cash advance is liquidated
// with the receipts, which Finance posts, and it closes. Nothing is deleted: a request is returned,
// rejected, withdrawn or closed, and every step is in its history. Money in whole centavos.

import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { insertJournalTx } from "../books/write";
import { companyNow } from "../companies/context";
import { type Database, rows } from "../db/index";
import { bytesOf, type IncomingFile, keepFile } from "../files/store";
import { allow, lookingOnly, Refusal } from "../http";
import { clean, iso, type Runner } from "../inventory/service";
import { notify, peopleIn } from "../notify/service";
import { sendFromMailbox } from "../online/email";
import type { JournalLineInput, Me, Role } from "../types";
import {
  ACTIVITY_TYPES,
  BANK_NAMES,
  commitmentDate,
  type Level,
  liqCode,
  type MaChoices,
  type MaDetail,
  type MaFileKind,
  type MaLinkPage,
  type MaList,
  type MaListRow,
  type MaSettings,
  type MaStatus,
  type MaStepRow,
  mktgCode,
  REQUEST_TYPES,
  type RequestType,
  ROI_TARGET_MULTIPLIER,
  romiOf,
  type StepKind,
} from "./shared";

/** Who files a request: the sellers, Management and the Admin. */
export const MA_FILE_ROLES: readonly Role[] = ["medrep", "team_lead", "manager", "management", "admin"];
/** Who sees every request: Finance, Management, the Admin and the CEO. */
export const MA_ALL_ROLES: readonly Role[] = ["finance", "management", "admin", "ceo"];
/** Who releases and posts: Finance. */
export const MA_FINANCE_ROLES: readonly Role[] = ["finance"];
/** Who keeps the settings (departments, approval routes): the Admin. */
export const MA_SETTINGS_ROLES: readonly Role[] = ["admin"];
/** Who sees cost, COGS and gross profit. */
const COST_ROLES: readonly Role[] = ["finance", "management", "admin", "ceo"];
/** Who decides a Management step: anyone in Management. */
const MA_MANAGEMENT_ROLES: readonly Role[] = ["management"];
/** Who sends an approval link again, beside the requester. */
const MA_RESEND_ROLES: readonly Role[] = ["management", "admin"];
/** Who picks another department than the one the Admin tied to the team. */
const MA_DEPARTMENT_ROLES: readonly Role[] = ["admin"];

/** May they, by the company's access rules (allow(), without refusing)? */
const permits = (me: Pick<Me, "id" | "role">, roles: readonly Role[], what: string): boolean => {
  try {
    allow(me as Me, roles, what);
    return true;
  } catch {
    return false;
  }
};
const decidesForManagement = (me: Pick<Me, "id" | "role">) => permits(me, MA_MANAGEMENT_ROLES, "approve a marketing activity for Management");

const LINK_DAYS = 7;
const MAX_CLIENTS = 50;
const MAX_PRODUCTS = 20;
const MAX_FILES = 40;
export const MA_FILE_MAX = 15 * 1024 * 1024;
// Photos by name, never "any image": an SVG drawing can carry a script (the audit of 22 Dec 2026, C2).
const FILE_TYPES = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif)|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/csv)$/i;

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fail = (message: string, field?: string): never => {
  throw new Refusal(400, "invalid", message, field);
};
const mustChange = (me: Me) => {
  if (lookingOnly(me)) throw new Refusal(403, "looking_only", "You are only looking: nothing can be changed.");
};

// ------------------------------------------------------------------ the request's input

export type MaInput = {
  departmentId: number;
  area?: string | null;
  dateNeeded?: string | null;
  types: string[];
  other?: string | null;
  title: string;
  purpose: string;
  description: string;
  personnelIncluded?: string | null;
  targetClient: string;
  targetLocation: string;
  attendees: number;
  startDate: string;
  endDate: string;
  fund: number;
  clients: { customerId: number; target: number }[];
  products: { medicineId?: number | null; name: string; price: number; discountPct: number; qty: number }[];
  returnsPct: number;
  roiRemarks: string;
  requestType: RequestType;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  bankName?: string | null;
  /** A resubmission's note for the approvers. */
  note?: string | null;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Checks the form as the old one did, every message its own. Answers the clean values. */
async function checked(tx: Runner, me: Me, input: MaInput) {
  const text = (value: string | null | undefined, max: number, field: string, required: string | null) => {
    const value2 = clean(value);
    if (!value2) {
      if (required) fail(required, field);
      return null;
    }
    if (value2.length > max) fail(`At most ${max} characters.`, field);
    return value2;
  };
  const [department] = await rows<{ id: number; months: number }>(
    tx,
    sql`select id::int as id, commitment_months as months from ma_department where id = ${input.departmentId} and active`,
  );
  if (!department) fail("Choose a department from the list.", "departmentId");
  const mine = await myDepartment(tx, me);
  if (mine?.locked && mine.id !== department?.id && !permits(me, MA_DEPARTMENT_ROLES, "pick another department for a marketing activity")) fail("Your team's department is set by the Admin.", "departmentId");
  const types = [...new Set(input.types.map((one) => one.trim()).filter(Boolean))];
  const known = types.filter((one) => (ACTIVITY_TYPES as readonly string[]).includes(one));
  const other = types.includes("Other") ? text(input.other, 90, "other", "Say what the other activity is.") : null;
  if (types.some((one) => one !== "Other" && !(ACTIVITY_TYPES as readonly string[]).includes(one))) fail("Pick the type of activity from the list.", "types");
  if (!known.length && !other) fail("Tick at least one type of activity.", "types");
  const startDate = DAY.test(input.startDate) ? input.startDate : fail("Pick the start date.", "startDate");
  const endDate = DAY.test(input.endDate) ? input.endDate : fail("Pick the end date.", "endDate");
  if (endDate < startDate) fail("The end date is before the start date.", "endDate");
  const dateNeeded = clean(input.dateNeeded);
  if (dateNeeded && !DAY.test(dateNeeded)) fail("Pick the date needed.", "dateNeeded");
  if (!Number.isInteger(input.attendees) || input.attendees < 0 || input.attendees > 1_000_000) fail("Type the number of attendees.", "attendees");
  if (!Number.isInteger(input.fund) || input.fund <= 0) fail("The total fund requested must be more than ₱0.", "fund");
  if (!(input.requestType in REQUEST_TYPES)) fail("Say what the fund is for.", "requestType");
  const bank = {
    name: text(input.bankAccountName, 150, "bankAccountName", null),
    number: text(input.bankAccountNumber, 40, "bankAccountNumber", null),
    bank: text(input.bankName, 80, "bankName", null),
  };
  if (bank.number && !/^[0-9][0-9 -]{4,30}[0-9]$/.test(bank.number)) fail("Type the bank account number: 6 to 20 digits.", "bankAccountNumber");
  if (bank.number && bank.number.replace(/\D/g, "").length < 6) fail("Type the bank account number: 6 to 20 digits.", "bankAccountNumber");
  if (bank.number && bank.number.replace(/\D/g, "").length > 20) fail("Type the bank account number: 6 to 20 digits.", "bankAccountNumber");
  const filled = [bank.name, bank.number, bank.bank].filter(Boolean).length;
  if (input.requestType === "reimbursement" && filled < 3) fail("A reimbursement needs the account name, number and bank.", filled ? (!bank.name ? "bankAccountName" : !bank.number ? "bankAccountNumber" : "bankName") : "bankAccountName");
  if (input.requestType === "sponsorship" && filled > 0 && filled < 3) fail("Give all three bank details, or none.", !bank.name ? "bankAccountName" : !bank.number ? "bankAccountNumber" : "bankName");
  // The clients and their targets: they add up to the fund × 10 (within 10 centavos).
  if (input.clients.length > MAX_CLIENTS) fail(`At most ${MAX_CLIENTS} clients.`, "clients");
  const seen = new Set<number>();
  for (const one of input.clients) {
    if (seen.has(one.customerId)) fail("A client is tagged twice.", "clients");
    seen.add(one.customerId);
    if (!Number.isInteger(one.target) || one.target <= 0) fail("Each client's target must be more than ₱0.", "clients");
  }
  if (input.clients.length) {
    const found = await rows<{ id: number }>(tx, sql`select id::int as id from customer where id in ${sql`(${sql.join([...seen].map((id) => sql`${id}`), sql`, `)})`}`);
    if (found.length !== seen.size) fail("Pick the clients from the list.", "clients");
    const total = input.clients.reduce((sum, one) => sum + one.target, 0);
    const expected = input.fund * ROI_TARGET_MULTIPLIER;
    if (Math.abs(total - expected) > 10)
      fail(`The clients' targets add up to ${peso(total)}; the expected return is ${peso(expected)} (fund × 10). Make them add up to it.`, "clients");
  }
  if (input.products.length > MAX_PRODUCTS) fail(`At most ${MAX_PRODUCTS} products.`, "products");
  for (const [at, one] of input.products.entries()) {
    if (!clean(one.name)) fail("Type the product.", `products.${at}.name`);
    if (!Number.isInteger(one.price) || one.price < 0) fail("Type the selling price.", `products.${at}.price`);
    if (!(one.discountPct >= 0 && one.discountPct <= 100)) fail("The discount is 0 to 100%.", `products.${at}.discountPct`);
    if (!(one.qty >= 0)) fail("Type the expected quantity.", `products.${at}.qty`);
  }
  if (!(input.returnsPct >= 0 && input.returnsPct <= 100)) fail("The goods expected back are 0 to 100%.", "returnsPct");
  return {
    departmentId: department?.id as number,
    months: department?.months as number,
    area: text(input.area, 200, "area", null),
    dateNeeded,
    types: [...known, ...(other ? [`Other: ${other}`] : [])],
    title: text(input.title, 150, "title", "Type the marketing activity's title.") as string,
    purpose: text(input.purpose, 2000, "purpose", "Say the purpose.") as string,
    description: text(input.description, 500, "description", "Describe the marketing activity.") as string,
    personnelIncluded: text(input.personnelIncluded, 1000, "personnelIncluded", null),
    targetClient: text(input.targetClient, 300, "targetClient", "Say the target client or client group.") as string,
    targetLocation: text(input.targetLocation, 300, "targetLocation", "Say the target location.") as string,
    attendees: input.attendees,
    startDate,
    endDate,
    fund: input.fund,
    returnsPct: input.returnsPct,
    roiRemarks: text(input.roiRemarks, 2000, "roiRemarks", "Say what you expect in return.") as string,
    requestType: input.requestType,
    bank,
    note: text(input.note, 1000, "note", null),
  };
}

/** The requester's team's department, when the Admin tied one to their team (or a team above it). */
async function myDepartment(db: Runner, me: Pick<Me, "id">): Promise<{ id: number; locked: boolean } | null> {
  const [found] = await rows<{ id: number }>(
    db,
    sql`with recursive up as (
        select s.unit_id as id, 0 as depth from seat_holder h join seat s on s.id = h.seat_id
          where h.person_id = ${me.id} and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        union all select u.parent_id, up.depth + 1 from org_unit u join up on u.id = up.id where u.parent_id is not null and up.depth < 12
      )
      select d.department_id::int as id from up join ma_department_unit d on d.unit_id = up.id
        join ma_department m on m.id = d.department_id and m.active order by up.depth limit 1`,
  );
  return found ? { id: found.id, locked: true } : null;
}

const levelOf = (role: Role): Level => (role === "medrep" ? "medrep" : role === "team_lead" ? "team_lead" : role === "manager" ? "head" : "other");

/** The first person up the requester's line in a role. */
async function upTheLine(db: Runner, personId: number, role: Role): Promise<{ id: number; name: string } | null> {
  const [found] = await rows<{ id: number; name: string }>(
    db,
    sql`with recursive up as (
        select p.reports_to as id, 1 as depth from person p where p.id = ${personId}
        union all select p.reports_to, up.depth + 1 from person p join up on p.id = up.id where up.depth < 12
      )
      select q.id::int as id, q.name from up join person q on q.id = up.id where q.active and q.role = ${role} order by up.depth limit 1`,
  );
  return found ?? null;
}

/** The route's steps for the requester: their team's own (or the nearest team above with one), else
 *  everyone's ('*'); only the steps for who files. */
async function routeFor(db: Runner, personId: number, level: Level) {
  const scopes = await rows<{ scope: string }>(
    db,
    sql`with recursive up as (
        select s.unit_id as id, 0 as depth from seat_holder h join seat s on s.id = h.seat_id
          where h.person_id = ${personId} and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        union all select u.parent_id, up.depth + 1 from org_unit u join up on u.id = up.id where u.parent_id is not null and up.depth < 12
      )
      select 'unit:' || up.id as scope from up where exists (select 1 from ma_route_step r where r.scope = 'unit:' || up.id) order by up.depth limit 1`,
  );
  const scope = scopes[0]?.scope ?? "*";
  const steps = await rows<{ n: number; label: string; kind: StepKind; personId: number | null; appliesTo: Level[] | null }>(
    db,
    sql`select n, label, kind, person_id::int as "personId", applies_to as "appliesTo" from ma_route_step where scope = ${scope} order by n`,
  );
  return steps.filter((step) => !step.appliesTo?.length || step.appliesTo.includes(level));
}

/** Works out a round's steps and starts the first: a step nobody fits, the requester themselves or
 *  an approver met already is skipped with why. Answers whether a step waits (else it goes to Finance). */
async function startRound(tx: Runner, requestId: number, round: number, requesterId: number, level: Level): Promise<boolean> {
  const route = await routeFor(tx, requesterId, level);
  const met = new Set<number>([requesterId]);
  let n = 0;
  let first: number | null = null;
  for (const step of route) {
    n += 1;
    let person: { id: number; name: string } | null = null;
    let skip: string | null = null;
    if (step.kind === "team_lead") person = await upTheLine(tx, requesterId, "team_lead");
    else if (step.kind === "head") person = await upTheLine(tx, requesterId, "manager");
    else if (step.kind === "person" && step.personId)
      person = (await rows<{ id: number; name: string }>(tx, sql`select id::int as id, name from person where id = ${step.personId} and active`))[0] ?? null;
    if (step.kind === "management") {
      if (!(await peopleIn(tx, ["management"])).length) skip = "Nobody is in Management.";
    } else if (!person) skip = step.kind === "person" ? "That person no longer works here." : `The requester has no ${step.label} above them.`;
    else if (person.id === requesterId) skip = "It is the requester.";
    else if (met.has(person.id)) skip = `${person.name} approves at an earlier step.`;
    if (person) met.add(person.id);
    const status: string = skip ? "skipped" : first === null ? "pending" : "waiting";
    const [made]: { id: number }[] = await rows<{ id: number }>(
      tx,
      sql`insert into ma_step (request_id, round, n, label, kind, person_id, status, skip_reason)
        values (${requestId}, ${round}, ${n}, ${step.label}, ${step.kind}, ${skip ? null : (person?.id ?? null)}, ${status}, ${skip})
        returning id::int as id`,
    );
    if (!skip && first === null) first = made?.id ?? null;
  }
  if (first === null) return false;
  await askStep(tx, first);
  return true;
}

/** Tells a step's approver it is theirs: in the app, and by a one-time link to their email. */
async function askStep(tx: Runner, stepId: number): Promise<void> {
  const [step] = await rows<{ requestId: number; kind: StepKind; personId: number | null; label: string; number: number; title: string; requester: string; fund: number; email: string | null }>(
    tx,
    sql`select s.request_id::int as "requestId", s.kind, s.person_id::int as "personId", s.label, r.number, r.title,
        (select name from person where id = r.requester_id) as requester, coalesce(r.fund_approved, r.fund_requested)::float8 as fund,
        (select email from person where id = s.person_id) as email
      from ma_step s join ma_request r on r.id = s.request_id where s.id = ${stepId}`,
  );
  if (!step) return;
  const to = step.kind === "management" ? await peopleIn(tx, ["management"]) : step.personId ? [step.personId] : [];
  await notify(tx, {
    to,
    kind: "mktg",
    title: `${mktgCode(step.number)} waits for your approval`,
    body: `${step.title} · ${step.requester} · ${peso(step.fund)}`,
    link: `/marketing/${step.requestId}`,
    key: `mktg-step-${stepId}`,
  });
  if (step.email) await emailLink(tx, stepId, step.email, `${mktgCode(step.number)}: ${step.title}`, `${step.requester} asks ${peso(step.fund)} for "${step.title}". You approve it as ${step.label}.`);
}

/** A new one-time link for a step (the old one ended), emailed from the company's mailbox. */
async function emailLink(tx: Runner, stepId: number, email: string, subject: string, line: string): Promise<void> {
  const token = randomBytes(24).toString("base64url");
  await tx.execute(sql`update ma_link set ended_at = now() where step_id = ${stepId} and ended_at is null and used_at is null`);
  await tx.execute(
    sql`insert into ma_link (step_id, token_hash, expires_at) values (${stepId}, ${sha(token)}, now() + make_interval(days => ${LINK_DAYS}))`,
  );
  const org = companyNow()?.orgId;
  const url = `${process.env.WEB_URL ?? "http://localhost:5180"}/approve/mktg/${token}${org ? `?org=${org}` : ""}`;
  // A mail that can't go never stops the step: the approver has it in the app too.
  await sendFromMailbox(tx as Database, {
    to: email,
    subject,
    text: [line, "", `Open it to approve, return or reject (the link works for ${LINK_DAYS} days, once):`, url].join("\n"),
  }).catch((error: unknown) => console.error("mktg: the approval email didn't go", error));
}

async function event(tx: Runner, requestId: number, round: number | null, action: string, by: { id: number; name: string } | null, as: string | null, via: string | null, note: string | null = null) {
  await tx.execute(
    sql`insert into ma_event (request_id, round, action, by_person, by_name, as_label, via, note)
      values (${requestId}, ${round}, ${action}, ${by?.id ?? null}, ${by?.name ?? null}, ${as}, ${via}, ${note})`,
  );
}

async function keepFiles(files: { kind: MaFileKind; file: IncomingFile }[]) {
  const kept: { kind: MaFileKind; file: Awaited<ReturnType<typeof keepFile>> }[] = [];
  for (const one of files) {
    if (one.file.bytes.length > MA_FILE_MAX) fail(`${one.file.name} is over 15 MB.`, "files");
    if (!FILE_TYPES.test(one.file.mime)) fail(`${one.file.name}: attach a PDF, a photo, Word or Excel.`, "files");
    kept.push({ kind: one.kind, file: await keepFile("marketing", { ...one.file, name: one.file.name.trim().slice(0, 160) || "file" }) });
  }
  return kept;
}

async function insertFiles(tx: Runner, requestId: number, me: Me, kept: Awaited<ReturnType<typeof keepFiles>>) {
  const [had] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from ma_file where request_id = ${requestId}`);
  if ((had?.n ?? 0) + kept.length > MAX_FILES) fail(`At most ${MAX_FILES} files on one request.`, "files");
  for (const one of kept)
    await tx.execute(
      sql`insert into ma_file (request_id, kind, name, mime, size, data, key, by_person)
        values (${requestId}, ${one.kind}, ${one.file.name}, ${one.file.mime}, ${one.file.size}, ${one.file.data}, ${one.file.key}, ${me.id})`,
    );
}

async function hasFile(tx: Runner, requestId: number, kind: MaFileKind) {
  const [found] = await rows(tx, sql`select 1 as one from ma_file where request_id = ${requestId} and kind = ${kind} limit 1`);
  return Boolean(found);
}

/** The products with their VAT and cost as they are now (kept on the request). */
async function productsNow(tx: Runner, products: MaInput["products"]) {
  const out: { medicineId: number | null; name: string; price: number; discountPct: number; qty: number; vatPct: number; unitCost: number | null }[] = [];
  for (const one of products) {
    let vatPct = 12;
    let unitCost: number | null = null;
    if (one.medicineId) {
      const [found] = await rows<{ vat: string; cost: number | null }>(
        tx,
        sql`select m.vat, (select b.unit_cost::float8 from batch b where b.medicine_id = m.id and b.unit_cost > 0 order by b.id desc limit 1) as cost
          from medicine m where m.id = ${one.medicineId}`,
      );
      if (!found) fail("Pick the product from the list.", "products");
      vatPct = found?.vat === "vat12" ? 12 : 0;
      unitCost = found?.cost ?? null;
    }
    out.push({ medicineId: one.medicineId ?? null, name: (clean(one.name) as string).slice(0, 200), price: one.price, discountPct: one.discountPct, qty: one.qty, vatPct, unitCost });
  }
  return out;
}

async function writeParts(tx: Runner, requestId: number, endDate: string, months: number, input: MaInput) {
  await tx.execute(sql`delete from ma_client where request_id = ${requestId}`);
  await tx.execute(sql`delete from ma_product where request_id = ${requestId}`);
  const commit = commitmentDate(endDate, months);
  for (const one of input.clients)
    await tx.execute(sql`insert into ma_client (request_id, customer_id, target, commitment_date) values (${requestId}, ${one.customerId}, ${one.target}, ${commit})`);
  for (const [at, one] of (await productsNow(tx, input.products)).entries())
    await tx.execute(
      sql`insert into ma_product (request_id, n, medicine_id, name, price, discount_pct, qty, vat_pct, unit_cost)
        values (${requestId}, ${at + 1}, ${one.medicineId}, ${one.name}, ${one.price}, ${one.discountPct}, ${one.qty}, ${one.vatPct}, ${one.unitCost})`,
    );
}

function papersCheck(type: RequestType, has: { receipt: boolean; acknowledgement: boolean }) {
  if (type === "reimbursement" && !has.receipt) fail("A reimbursement needs its receipt attached.", "files");
  if (type === "sponsorship" && !has.acknowledgement) fail("A sponsorship needs the acknowledgement letter attached.", "files");
}

// ------------------------------------------------------------------ file, resubmit, withdraw

export async function fileRequest(db: Database, me: Me, input: MaInput, files: { kind: MaFileKind; file: IncomingFile }[]): Promise<{ id: number; code: string }> {
  allow(me, MA_FILE_ROLES, "file a marketing activity");
  mustChange(me);
  const kept = await keepFiles(files);
  return db.transaction(async (tx) => {
    const value = await checked(tx, me, input);
    papersCheck(value.requestType, { receipt: kept.some((one) => one.kind === "receipt"), acknowledgement: kept.some((one) => one.kind === "acknowledgement") });
    const level = levelOf(me.seatRole ?? me.role);
    const [made] = await rows<{ id: number; number: number }>(
      tx,
      sql`insert into ma_request (requester_id, level, department_id, area, date_needed, types, title, purpose, description, personnel_included,
          target_client, target_location, attendees, start_date, end_date, fund_requested, returns_pct, roi_remarks, request_type,
          bank_account_name, bank_account_number, bank_name)
        values (${me.id}, ${level}, ${value.departmentId}, ${value.area}, ${value.dateNeeded}, ${`{${value.types.map((one) => `"${one.replace(/"/g, '\\"')}"`).join(",")}}`}::text[],
          ${value.title}, ${value.purpose}, ${value.description}, ${value.personnelIncluded}, ${value.targetClient}, ${value.targetLocation},
          ${value.attendees}, ${value.startDate}, ${value.endDate}, ${value.fund}, ${value.returnsPct}, ${value.roiRemarks}, ${value.requestType},
          ${value.bank.name}, ${value.bank.number}, ${value.bank.bank})
        returning id::int as id, number`,
    );
    const id = made?.id as number;
    await writeParts(tx, id, value.endDate, value.months, input);
    await insertFiles(tx, id, me, kept);
    await event(tx, id, 1, "submitted", me, "Requester", "app");
    if (!(await startRound(tx, id, 1, me.id, level))) await toFinance(tx, id, 1);
    return { id, code: mktgCode(made?.number as number) };
  });
}

/** The requester's edit and resubmit after a return: the whole form checked again, a new round from step 1. */
export async function resubmitRequest(db: Database, me: Me, id: number, input: MaInput, files: { kind: MaFileKind; file: IncomingFile }[]): Promise<void> {
  mustChange(me);
  const kept = await keepFiles(files);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ requesterId: number; status: MaStatus; round: number; level: Level }>(
      tx,
      sql`select requester_id::int as "requesterId", status, round, level from ma_request where id = ${id} for update`,
    );
    if (!request) throw new Refusal(404, "not_found", "No such marketing activity.");
    if (request.requesterId !== me.id) throw new Refusal(403, "not_allowed", "Only the requester resubmits it.");
    if (request.status !== "returned") fail("Only a returned request is resubmitted.");
    const value = await checked(tx, me, input);
    await insertFiles(tx, id, me, kept);
    papersCheck(value.requestType, { receipt: await hasFile(tx, id, "receipt"), acknowledgement: await hasFile(tx, id, "acknowledgement") });
    const round = request.round + 1;
    await tx.execute(
      sql`update ma_request set round = ${round}, status = 'pending_approval', department_id = ${value.departmentId}, area = ${value.area},
          date_needed = ${value.dateNeeded}, types = ${`{${value.types.map((one) => `"${one.replace(/"/g, '\\"')}"`).join(",")}}`}::text[], title = ${value.title},
          purpose = ${value.purpose}, description = ${value.description}, personnel_included = ${value.personnelIncluded},
          target_client = ${value.targetClient}, target_location = ${value.targetLocation}, attendees = ${value.attendees},
          start_date = ${value.startDate}, end_date = ${value.endDate}, fund_requested = ${value.fund}, fund_approved = null, fund_reason = null,
          returns_pct = ${value.returnsPct}, roi_remarks = ${value.roiRemarks}, request_type = ${value.requestType},
          bank_account_name = ${value.bank.name}, bank_account_number = ${value.bank.number}, bank_name = ${value.bank.bank},
          finance_note = null, updated_at = now()
        where id = ${id}`,
    );
    await writeParts(tx, id, value.endDate, value.months, input);
    await event(tx, id, round, "resubmitted", me, "Requester", "app", value.note);
    if (!(await startRound(tx, id, round, me.id, request.level))) await toFinance(tx, id, round);
  });
}

export async function withdrawRequest(db: Database, me: Me, id: number): Promise<void> {
  mustChange(me);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ requesterId: number; status: MaStatus; round: number }>(
      tx,
      sql`select requester_id::int as "requesterId", status, round from ma_request where id = ${id} for update`,
    );
    if (!request) throw new Refusal(404, "not_found", "No such marketing activity.");
    if (request.requesterId !== me.id) throw new Refusal(403, "not_allowed", "Only the requester withdraws it.");
    if (!["pending_approval", "returned"].includes(request.status)) fail("It can be withdrawn only while it waits for approval or was returned.");
    await tx.execute(sql`update ma_step set status = 'cancelled' where request_id = ${id} and status in ('waiting', 'pending')`);
    await tx.execute(sql`update ma_link set ended_at = now() where ended_at is null and step_id in (select id from ma_step where request_id = ${id})`);
    await tx.execute(sql`update ma_request set status = 'withdrawn', updated_at = now() where id = ${id}`);
    await event(tx, id, request.round, "withdrawn", me, "Requester", "app");
  });
}

/** Fully approved: to Finance, and the requester and Finance are told. */
async function toFinance(tx: Runner, id: number, round: number) {
  await tx.execute(sql`update ma_request set status = 'for_finance', updated_at = now() where id = ${id}`);
  const [request] = await rows<{ number: number; title: string; requesterId: number; fund: number }>(
    tx,
    sql`select number, title, requester_id::int as "requesterId", coalesce(fund_approved, fund_requested)::float8 as fund from ma_request where id = ${id}`,
  );
  if (!request) return;
  await event(tx, id, round, "fully_approved", null, null, null);
  await notify(tx, { to: [request.requesterId], kind: "mktg", title: `${mktgCode(request.number)} is fully approved`, body: `${request.title}: Finance releases it next.`, link: `/marketing/${id}`, key: `mktg-approved-${id}-${round}` });
  await notify(tx, { to: await peopleIn(tx, ["finance"]), kind: "mktg", title: `To release: ${mktgCode(request.number)}`, body: `${request.title} · ${peso(request.fund)}`, link: `/marketing/${id}`, key: `mktg-release-${id}-${round}` });
}

// ------------------------------------------------------------------ deciding a step

export type Decision = { decision: "approve" | "return" | "reject"; note?: string | null; amount?: number | null };

/** May this person decide the request's open step? Its approver, or anyone in Management for a Management step. */
async function openStepFor(tx: Runner, id: number, me: Pick<Me, "id" | "role">) {
  const [step] = await rows<{ id: number; round: number; n: number; kind: StepKind; personId: number | null; label: string }>(
    tx,
    sql`select s.id::int as id, s.round, s.n, s.kind, s.person_id::int as "personId", s.label from ma_step s join ma_request r on r.id = s.request_id
      where s.request_id = ${id} and s.round = r.round and s.status = 'pending' and r.status = 'pending_approval' order by s.n limit 1`,
  );
  if (!step) return null;
  const mine = step.kind === "management" ? decidesForManagement(me) : step.personId === me.id;
  return mine ? step : null;
}

/** Approve at another amount: the Head's step, or the last step when the route has no Head step. */
async function otherAmountAllowed(tx: Runner, id: number, step: { round: number; n: number; kind: StepKind }) {
  if (step.kind === "head") return true;
  const steps = await rows<{ n: number; kind: StepKind; status: string }>(tx, sql`select n, kind, status from ma_step where request_id = ${id} and round = ${step.round}`);
  if (steps.some((one) => one.kind === "head" && one.status !== "skipped")) return false;
  return !steps.some((one) => one.n > step.n && one.status !== "skipped");
}

async function decide(tx: Runner, id: number, actor: { id: number; name: string; role: Role }, input: Decision, via: "app" | "email", stepId?: number) {
  const step = await openStepFor(tx, id, actor);
  if (!step || (stepId && step.id !== stepId)) throw new Refusal(403, "not_allowed", "This request doesn't wait for your approval now.");
  const note = clean(input.note);
  if (note && note.length > 1000) fail("At most 1,000 characters.", "note");
  const [request] = await rows<{ number: number; title: string; requesterId: number; fundRequested: number; round: number }>(
    tx,
    sql`select number, title, requester_id::int as "requesterId", fund_requested::float8 as "fundRequested", round from ma_request where id = ${id} for update`,
  );
  if (!request) throw new Refusal(404, "not_found", "No such marketing activity.");
  const code = mktgCode(request.number);
  if (input.decision !== "approve" && !note) fail(input.decision === "return" ? "Say what needs fixing." : "Say why it is rejected.", "note");
  if (input.amount !== undefined && input.amount !== null) {
    if (input.decision !== "approve") fail("Another amount is only for approving.", "amount");
    if (!(await otherAmountAllowed(tx, id, step))) fail("Only the Head's step approves at another amount.", "amount");
    if (!Number.isInteger(input.amount) || input.amount <= 0) fail("The amount must be more than ₱0.", "amount");
    if (!note) fail("Say why the amount changes.", "note");
  }
  const status = input.decision === "approve" ? "approved" : input.decision === "return" ? "returned" : "rejected";
  await tx.execute(
    sql`update ma_step set status = ${status}, decided_by = ${actor.id}, decided_at = now(), note = ${note}, via = ${via} where id = ${step.id}`,
  );
  await tx.execute(sql`update ma_link set used_at = coalesce(used_at, now()), ended_at = coalesce(ended_at, now()) where step_id = ${step.id}`);
  await event(tx, id, step.round, status, actor, step.label, via, note);
  if (input.decision !== "approve") {
    await tx.execute(sql`update ma_step set status = 'cancelled' where request_id = ${id} and round = ${step.round} and status = 'waiting'`);
    await tx.execute(sql`update ma_request set status = ${input.decision === "return" ? "returned" : "rejected"}, updated_at = now() where id = ${id}`);
    await notify(tx, {
      to: [request.requesterId],
      kind: "mktg",
      title: `${code} was ${input.decision === "return" ? "returned for revision" : "rejected"}`,
      body: `${actor.name}: ${note}`,
      link: `/marketing/${id}`,
      key: `mktg-${status}-${step.id}`,
    });
    return;
  }
  if (input.amount) {
    // The asked amount stays; the clients' targets follow in the same shares.
    await tx.execute(sql`update ma_request set fund_approved = ${input.amount}, fund_reason = ${note}, updated_at = now() where id = ${id}`);
    const clients = await rows<{ id: number; target: number }>(tx, sql`select id::int as id, target::float8 as target from ma_client where request_id = ${id} order by id`);
    const old = clients.reduce((sum, one) => sum + one.target, 0);
    const total = input.amount * ROI_TARGET_MULTIPLIER;
    let given = 0;
    for (const [at, one] of clients.entries()) {
      const target = at === clients.length - 1 ? total - given : Math.max(1, Math.round((one.target / (old || 1)) * total));
      given += target;
      await tx.execute(sql`update ma_client set target = ${target} where id = ${one.id}`);
    }
    await event(tx, id, step.round, "amount_changed", actor, step.label, via, `${peso(request.fundRequested)} → ${peso(input.amount)}: ${note}`);
  }
  const [next] = await rows<{ id: number; label: string }>(
    tx,
    sql`select id::int as id, label from ma_step where request_id = ${id} and round = ${step.round} and status = 'waiting' order by n limit 1`,
  );
  if (next) {
    await tx.execute(sql`update ma_step set status = 'pending' where id = ${next.id}`);
    await notify(tx, { to: [request.requesterId], kind: "mktg", title: `${code} approved by ${actor.name}`, body: `Next: ${next.label}.`, link: `/marketing/${id}`, key: `mktg-approved-step-${step.id}` });
    await askStep(tx, next.id);
  } else await toFinance(tx, id, step.round);
}

export async function decideRequest(db: Database, me: Me, id: number, input: Decision): Promise<void> {
  mustChange(me);
  await db.transaction((tx) => decide(tx, id, { id: me.id, name: me.name, role: me.role }, input, "app"));
}

/** The requester or Management sends the open step's link again (the old link ends). */
export async function resendLink(db: Database, me: Me, id: number): Promise<void> {
  mustChange(me);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ requesterId: number; number: number; title: string }>(
      tx,
      sql`select requester_id::int as "requesterId", number, title from ma_request where id = ${id} and status = 'pending_approval'`,
    );
    if (!request) fail("It doesn't wait for an approval now.");
    if (request?.requesterId !== me.id && !permits(me, MA_RESEND_ROLES, "send a marketing activity's approval link again")) throw new Refusal(403, "not_allowed", "Only the requester or Management sends it again.");
    const [step] = await rows<{ id: number; email: string | null; label: string; round: number }>(
      tx,
      sql`select s.id::int as id, p.email, s.label, s.round from ma_step s join ma_request r on r.id = s.request_id left join person p on p.id = s.person_id
        where s.request_id = ${id} and s.round = r.round and s.status = 'pending' order by s.n limit 1`,
    );
    if (!step?.email) fail("The approver has no email: they decide in the app.");
    await emailLink(tx, step?.id as number, step?.email as string, `${mktgCode(request?.number as number)}: ${request?.title}`, `A reminder: this marketing activity waits for your approval as ${step?.label}.`);
    await event(tx, id, step?.round ?? null, "link_resent", me, null, "app");
  });
}

// ------------------------------------------------------------------ the emailed link (no sign-in)

async function stepOfToken(db: Runner, token: string) {
  const [link] = await rows<{ stepId: number; expired: boolean; used: boolean; ended: boolean; requestId: number; personId: number | null; status: string; number: number; requestStatus: MaStatus }>(
    db,
    sql`select l.step_id::int as "stepId", l.expires_at < now() as expired, l.used_at is not null as used, l.ended_at is not null as ended,
        s.request_id::int as "requestId", s.person_id::int as "personId", s.status, r.number, r.status as "requestStatus"
      from ma_link l join ma_step s on s.id = l.step_id join ma_request r on r.id = s.request_id where l.token_hash = ${sha(token)}`,
  );
  return link ?? null;
}

export async function linkPage(db: Database, token: string): Promise<MaLinkPage> {
  const link = await stepOfToken(db, token);
  if (!link) return { state: "invalid", code: null, message: "This link isn't right. Open the request in the app instead." };
  const code = mktgCode(link.number);
  if (link.used) return { state: "decided", code, message: `${code} was decided already at this step.` };
  if (link.requestStatus !== "pending_approval") return { state: "closed", code, message: `${code} no longer waits for an approval.` };
  if (link.status !== "pending") return { state: "decided", code, message: `${code} was decided already at this step.` };
  if (link.ended) return { state: "expired", code, message: "A newer link was sent for this step. Use the latest email, or the app." };
  if (link.expired) return { state: "expired", code, message: "This link has expired. Ask for it again, or open the request in the app." };
  const [person] = await rows<{ id: number; name: string; role: Role }>(db, sql`select id::int as id, name, role from person where id = ${link.personId}`);
  const [step] = await rows<{ label: string; round: number; n: number; kind: StepKind }>(db, sql`select label, round, n, kind from ma_step where id = ${link.stepId}`);
  return {
    state: "open",
    step: { label: step?.label ?? "", approver: person?.name ?? "" },
    request: await detailOf(db, link.requestId, { seeCost: false, me: null }),
    canOtherAmount: step ? await otherAmountAllowed(db, link.requestId, step) : false,
  };
}

export async function linkDecide(db: Database, token: string, input: Decision): Promise<void> {
  await db.transaction(async (tx) => {
    const link = await stepOfToken(tx, token);
    if (!link || link.used || link.ended || link.expired || link.status !== "pending" || link.requestStatus !== "pending_approval")
      throw new Refusal(409, "gone", "This link can't be used any more. Open the request in the app.");
    const [person] = await rows<{ id: number; name: string; role: Role }>(tx, sql`select id::int as id, name, role from person where id = ${link.personId} and active`);
    if (!person) throw new Refusal(409, "gone", "This link can't be used any more.");
    await decide(tx, link.requestId, person, input, "email", link.stepId);
  });
}

// ------------------------------------------------------------------ Finance

export type JournalIn = { date: string; company: string; department: string; pic?: string | null; lines: JournalLineInput[] };

export async function financeReturn(db: Database, me: Me, id: number, note: string): Promise<void> {
  allow(me, MA_FINANCE_ROLES, "return a marketing activity");
  mustChange(me);
  const said = clean(note);
  if (!said) fail("Say what needs fixing.", "note");
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; number: number; requesterId: number }>(
      tx,
      sql`select status, round, number, requester_id::int as "requesterId" from ma_request where id = ${id} for update`,
    );
    if (!request || request.status !== "for_finance") fail("Finance returns a request only before it is released.");
    await tx.execute(sql`update ma_request set status = 'returned', finance_note = ${said}, updated_at = now() where id = ${id}`);
    await event(tx, id, request?.round ?? null, "returned_by_finance", me, "Finance", "app", said);
    await notify(tx, { to: [request?.requesterId as number], kind: "mktg", title: `${mktgCode(request?.number as number)} was returned by Finance`, body: said, link: `/marketing/${id}`, key: `mktg-fin-return-${id}-${request?.round}` });
  });
}

/** Finance releases the fund with its journal in our books (reference MKTG-####). */
export async function releaseRequest(db: Database, me: Me, id: number, journal: JournalIn): Promise<void> {
  allow(me, MA_FINANCE_ROLES, "release a marketing activity");
  mustChange(me);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; number: number; requesterId: number; description: string; type: RequestType; fund: number; bankFilled: boolean }>(
      tx,
      sql`select status, round, number, requester_id::int as "requesterId", description, request_type as type,
          coalesce(fund_approved, fund_requested)::float8 as fund,
          (bank_account_name is not null and bank_account_number is not null and bank_name is not null) as "bankFilled"
        from ma_request where id = ${id} for update`,
    );
    if (!request || request.status !== "for_finance") fail("Only a fully approved request is released.");
    const r = request as NonNullable<typeof request>;
    papersCheck(r.type, { receipt: await hasFile(tx, id, "receipt"), acknowledgement: await hasFile(tx, id, "acknowledgement") });
    const debit = journal.lines.reduce((sum, line) => sum + (line.debit || 0), 0);
    if (debit !== r.fund) fail(`The journal is for ${peso(debit)}; the fund released is ${peso(r.fund)}.`, "lines");
    const doc = await insertJournalTx(tx, me, {
      date: journal.date,
      reference: mktgCode(r.number),
      notes: r.description,
      department: journal.department,
      company: journal.company,
      pic: journal.pic ?? null,
      publish: true,
      lines: journal.lines,
    });
    const next: MaStatus = r.type === "reimbursement" ? "closed" : r.type === "sponsorship" && r.bankFilled ? "awaiting_receipt" : "advance_posted";
    await tx.execute(
      sql`update ma_request set status = ${next}, released_at = now(), released_by = ${me.id}, released_amount = ${r.fund}, advance_doc_id = ${doc.id}, updated_at = now() where id = ${id}`,
    );
    await event(tx, id, r.round, "advance_posted", me, "Finance", "app");
    await notify(tx, {
      to: [r.requesterId],
      kind: "mktg",
      title: `${mktgCode(r.number)}: ${peso(r.fund)} released`,
      body: next === "advance_posted" ? "Liquidate it with the receipts after the activity." : next === "awaiting_receipt" ? "Upload the sponsored party's receipt once it comes." : "Closed.",
      link: `/marketing/${id}`,
      key: `mktg-released-${id}`,
    });
  });
}

/** The requester liquidates the released fund, once (again after Finance returns it): straight to Finance. */
export async function liquidate(db: Database, me: Me, id: number, input: { spent: number; remarks?: string | null }, files: IncomingFile[]): Promise<void> {
  mustChange(me);
  const kept = await keepFiles(files.map((file) => ({ kind: "liquidation" as const, file })));
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; number: number; requesterId: number; liq: string | null }>(
      tx,
      sql`select r.status, r.round, r.number, r.requester_id::int as "requesterId", (select status from ma_liquidation where request_id = r.id) as liq
        from ma_request r where r.id = ${id} for update`,
    );
    if (!request) throw new Refusal(404, "not_found", "No such marketing activity.");
    if (request.requesterId !== me.id) throw new Refusal(403, "not_allowed", "Only the requester liquidates it.");
    if (request.status !== "advance_posted") fail("Only a released cash advance is liquidated.");
    if (!Number.isInteger(input.spent) || input.spent < 0) fail("Type the amount actually spent.", "spent");
    const remarks = clean(input.remarks);
    if (remarks && remarks.length > 2000) fail("At most 2,000 characters.", "remarks");
    await insertFiles(tx, id, me, kept);
    if (!(await hasFile(tx, id, "liquidation"))) fail("Upload the receipts / proof of billing first.", "files");
    if (request.liq)
      await tx.execute(
        sql`update ma_liquidation set status = 'submitted', spent = ${input.spent}, remarks = ${remarks}, submitted_by = ${me.id}, submitted_at = now() where request_id = ${id}`,
      );
    else
      await tx.execute(sql`insert into ma_liquidation (request_id, spent, remarks, submitted_by) values (${id}, ${input.spent}, ${remarks}, ${me.id})`);
    await tx.execute(sql`update ma_request set status = 'liquidation_submitted', updated_at = now() where id = ${id}`);
    await event(tx, id, request.round, "liquidation_filed", me, "Requester", "app", `Spent ${peso(input.spent)}`);
    await notify(tx, { to: await peopleIn(tx, ["finance"]), kind: "mktg", title: `To post: ${liqCode(request.number)}`, body: `Spent ${peso(input.spent)}`, link: `/marketing/${id}`, key: `mktg-liq-${id}-${Date.now()}` });
  });
}

export async function liquidationReturn(db: Database, me: Me, id: number, note: string): Promise<void> {
  allow(me, MA_FINANCE_ROLES, "return a liquidation");
  mustChange(me);
  const said = clean(note);
  if (!said) fail("Say what needs fixing.", "note");
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; number: number; requesterId: number }>(
      tx,
      sql`select status, round, number, requester_id::int as "requesterId" from ma_request where id = ${id} for update`,
    );
    if (request?.status !== "liquidation_submitted") fail("There is no liquidation to return.");
    await tx.execute(sql`update ma_liquidation set status = 'returned', returned_note = ${said}, returned_by = ${me.id}, returned_at = now() where request_id = ${id}`);
    await tx.execute(sql`update ma_request set status = 'advance_posted', updated_at = now() where id = ${id}`);
    await event(tx, id, request?.round ?? null, "liquidation_returned", me, "Finance", "app", said);
    await notify(tx, { to: [request?.requesterId as number], kind: "mktg", title: `${liqCode(request?.number as number)} was returned`, body: said, link: `/marketing/${id}`, key: `mktg-liq-return-${id}-${Date.now()}` });
  });
}

/** Finance posts the liquidation (reference LIQ-####): it closes. */
export async function liquidationPost(db: Database, me: Me, id: number, journal: JournalIn): Promise<void> {
  allow(me, MA_FINANCE_ROLES, "post a liquidation");
  mustChange(me);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; number: number; requesterId: number; description: string }>(
      tx,
      sql`select status, round, number, requester_id::int as "requesterId", description from ma_request where id = ${id} for update`,
    );
    if (request?.status !== "liquidation_submitted") fail("There is no liquidation to post.");
    const r = request as NonNullable<typeof request>;
    const doc = await insertJournalTx(tx, me, {
      date: journal.date,
      reference: liqCode(r.number),
      notes: r.description,
      department: journal.department,
      company: journal.company,
      pic: journal.pic ?? null,
      publish: true,
      lines: journal.lines,
    });
    await tx.execute(sql`update ma_liquidation set status = 'posted', doc_id = ${doc.id}, posted_by = ${me.id}, posted_at = now() where request_id = ${id}`);
    await tx.execute(sql`update ma_request set status = 'closed', updated_at = now() where id = ${id}`);
    await event(tx, id, r.round, "liquidation_posted", me, "Finance", "app");
    await notify(tx, { to: [r.requesterId], kind: "mktg", title: `${mktgCode(r.number)} is closed`, body: "Finance posted the liquidation.", link: `/marketing/${id}`, key: `mktg-closed-${id}` });
  });
}

/** A file added after filing: a sponsorship's receipt (it closes a direct-paid one), a missing
 *  receipt or letter, or more of the request's papers. */
export async function addFile(db: Database, me: Me, id: number, kind: MaFileKind, file: IncomingFile): Promise<void> {
  mustChange(me);
  if (kind === "liquidation") fail("Liquidation receipts go with the liquidation.");
  const kept = await keepFiles([{ kind, file }]);
  await db.transaction(async (tx) => {
    const [request] = await rows<{ status: MaStatus; round: number; requesterId: number }>(
      tx,
      sql`select status, round, requester_id::int as "requesterId" from ma_request where id = ${id} for update`,
    );
    if (!request) throw new Refusal(404, "not_found", "No such marketing activity.");
    if (request.requesterId !== me.id && !permits(me, MA_FINANCE_ROLES, "release a marketing activity")) throw new Refusal(403, "not_allowed", "Only the requester or Finance adds a file.");
    if (["rejected", "withdrawn", "closed"].includes(request.status)) fail("It is closed.");
    await insertFiles(tx, id, me, kept);
    await event(tx, id, request.round, "file_added", me, null, "app", `${kind}: ${file.name}`);
    if (request.status === "awaiting_receipt" && kind === "receipt") {
      await tx.execute(sql`update ma_request set status = 'closed', updated_at = now() where id = ${id}`);
      await event(tx, id, request.round, "closed", me, null, "app", "The sponsored party's receipt is in.");
    }
  });
}

// ------------------------------------------------------------------ reading

/** Who may open a request: its requester, its approvers (Management for a Management step), and
 *  Finance, Management, the Admin and the CEO. */
async function maySee(db: Runner, me: Me, id: number): Promise<boolean> {
  if (permits(me, MA_ALL_ROLES, "see every marketing activity")) return true;
  const [found] = await rows(
    db,
    sql`select 1 as one from ma_request r where r.id = ${id} and (r.requester_id = ${me.id}
        or exists (select 1 from ma_step s where s.request_id = r.id and s.person_id = ${me.id}))`,
  );
  return Boolean(found);
}

async function detailOf(db: Runner, id: number, options: { seeCost: boolean; me: Me | null }): Promise<MaDetail> {
  const [r] = await rows<{
    id: number; number: number; round: number; status: MaStatus; requesterId: number; requester: string; level: Level; departmentId: number; department: string;
    area: string | null; dateNeeded: string | null; types: string[]; title: string; purpose: string; description: string; personnelIncluded: string | null;
    targetClient: string; targetLocation: string; attendees: number; startDate: string; endDate: string; fundRequested: number; fundApproved: number | null;
    fundReason: string | null; returnsPct: number; roiRemarks: string; requestType: RequestType; bankAccountName: string | null; bankAccountNumber: string | null;
    bankName: string | null; financeNote: string | null; releasedAt: string | null; releasedBy: string | null; releasedAmount: number | null; journal: string | null;
  }>(
    db,
    sql`select r.id::int as id, r.number, r.round, r.status, r.requester_id::int as "requesterId", p.name as requester, r.level,
        r.department_id::int as "departmentId", d.name as department, r.area, to_char(r.date_needed, 'YYYY-MM-DD') as "dateNeeded", r.types, r.title,
        r.purpose, r.description, r.personnel_included as "personnelIncluded", r.target_client as "targetClient", r.target_location as "targetLocation",
        r.attendees, to_char(r.start_date, 'YYYY-MM-DD') as "startDate", to_char(r.end_date, 'YYYY-MM-DD') as "endDate",
        r.fund_requested::float8 as "fundRequested", r.fund_approved::float8 as "fundApproved", r.fund_reason as "fundReason",
        r.returns_pct::float8 as "returnsPct", r.roi_remarks as "roiRemarks", r.request_type as "requestType",
        r.bank_account_name as "bankAccountName", r.bank_account_number as "bankAccountNumber", r.bank_name as "bankName",
        r.finance_note as "financeNote", ${iso("r.released_at")} as "releasedAt", (select name from person where id = r.released_by) as "releasedBy",
        r.released_amount::float8 as "releasedAmount", (select number from book_doc where id = r.advance_doc_id) as journal
      from ma_request r join person p on p.id = r.requester_id join ma_department d on d.id = r.department_id where r.id = ${id}`,
  );
  if (!r) throw new Refusal(404, "not_found", "No such marketing activity.");
  const [clients, products, files, steps, events, liq] = await Promise.all([
    rows<MaDetail["clients"][number]>(
      db,
      sql`select c.customer_id::int as "customerId", u.name, u.kind, c.target::float8 as target, to_char(c.commitment_date, 'YYYY-MM-DD') as "commitmentDate"
        from ma_client c join customer u on u.id = c.customer_id where c.request_id = ${id} order by c.id`,
    ),
    rows<MaDetail["products"][number]>(
      db,
      sql`select medicine_id::int as "medicineId", name, price::float8 as price, discount_pct::float8 as "discountPct", qty::float8 as qty,
          vat_pct::float8 as "vatPct", unit_cost::float8 as "unitCost" from ma_product where request_id = ${id} order by n`,
    ),
    rows<MaDetail["files"][number]>(
      db,
      sql`select id::int as id, kind, name, mime, size, ${iso("made_at")} as at from ma_file where request_id = ${id} order by id`,
    ),
    rows<MaStepRow>(
      db,
      sql`select s.id::int as id, s.round, s.n, s.label, s.kind, case when s.kind = 'management' then 'Management' else p.name end as person, s.status,
          s.skip_reason as "skipReason", (select name from person where id = s.decided_by) as "decidedBy", ${iso("s.decided_at")} as "decidedAt",
          s.note, s.via, (select ${iso("l.expires_at")} from ma_link l where l.step_id = s.id and l.ended_at is null and l.used_at is null order by l.id desc limit 1) as "linkExpires"
        from ma_step s left join person p on p.id = s.person_id where s.request_id = ${id} order by s.round desc, s.n`,
    ),
    rows<MaDetail["events"][number]>(
      db,
      sql`select id::int as id, round, action, by_name as by, as_label as as, via, note, ${iso("at")} as at from ma_event where request_id = ${id} order by id desc`,
    ),
    rows<NonNullable<MaDetail["liquidation"]>>(
      db,
      sql`select status, spent::float8 as spent, remarks, ${iso("submitted_at")} as "submittedAt", returned_note as "returnedNote",
          (select number from book_doc where id = doc_id) as journal from ma_liquidation where request_id = ${id}`,
    ),
  ]);
  const fund = r.fundApproved ?? r.fundRequested;
  const romi = romiOf(fund, r.returnsPct, products.map((one) => ({ ...one, unitCost: one.unitCost })));
  const hidden = options.seeCost ? romi : { ...romi, cogs: null, grossProfit: null };
  const me = options.me;
  const pending = steps.find((one) => one.round === r.round && one.status === "pending");
  const stepPerson = pending ? (await rows<{ personId: number | null }>(db, sql`select person_id::int as "personId" from ma_step where id = ${pending.id}`))[0]?.personId : null;
  const decideNow = Boolean(me && pending && r.status === "pending_approval" && (pending.kind === "management" ? decidesForManagement(me) : stepPerson === me.id));
  const finance = Boolean(me && permits(me, MA_FINANCE_ROLES, "release a marketing activity"));
  const requester = me?.id === r.requesterId;
  return {
    id: r.id,
    code: mktgCode(r.number),
    liqCode: liqCode(r.number),
    round: r.round,
    status: r.status,
    requester: { id: r.requesterId, name: r.requester },
    level: r.level,
    department: { id: r.departmentId, name: r.department },
    area: r.area,
    dateNeeded: r.dateNeeded,
    types: r.types,
    title: r.title,
    purpose: r.purpose,
    description: r.description,
    personnelIncluded: r.personnelIncluded,
    targetClient: r.targetClient,
    targetLocation: r.targetLocation,
    attendees: r.attendees,
    startDate: r.startDate,
    endDate: r.endDate,
    fundRequested: r.fundRequested,
    fundApproved: r.fundApproved,
    fundReason: r.fundReason,
    returnsPct: r.returnsPct,
    roiRemarks: r.roiRemarks,
    requestType: r.requestType,
    bank: { accountName: r.bankAccountName, accountNumber: r.bankAccountNumber, bankName: r.bankName },
    financeNote: r.financeNote,
    released: r.releasedAt ? { at: r.releasedAt, by: r.releasedBy, amount: r.releasedAmount ?? fund, journal: r.journal } : null,
    clients,
    products: options.seeCost ? products : products.map((one) => ({ ...one, unitCost: null })),
    romi: hidden,
    files,
    steps,
    events,
    liquidation: liq[0] ?? null,
    can: {
      decide: decideNow,
      otherAmount: decideNow && pending ? await otherAmountAllowed(db, id, pending) : false,
      resubmit: requester && r.status === "returned",
      withdraw: requester && ["pending_approval", "returned"].includes(r.status),
      resend: Boolean(me && r.status === "pending_approval" && (requester || permits(me, MA_RESEND_ROLES, "send a marketing activity's approval link again"))),
      financeReturn: finance && r.status === "for_finance",
      release: finance && r.status === "for_finance",
      liquidate: requester && r.status === "advance_posted",
      liquidationDecide: finance && r.status === "liquidation_submitted",
      addReceipt: (requester || finance) && !["rejected", "withdrawn", "closed"].includes(r.status),
      seeCost: options.seeCost,
    },
  };
}

export async function maDetail(db: Database, me: Me, id: number): Promise<MaDetail> {
  if (!(await maySee(db, me, id))) throw new Refusal(404, "not_found", "No such marketing activity.");
  return detailOf(db, id, { seeCost: permits(me, COST_ROLES, "see a marketing activity's cost"), me });
}

export async function maFile(db: Database, me: Me, id: number, fileId: number): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  if (!(await maySee(db, me, id))) throw new Refusal(404, "not_found", "No such file.");
  const [file] = await rows<{ name: string; mime: string; data: Uint8Array | null; key: string | null }>(
    db,
    sql`select name, mime, data, key from ma_file where id = ${fileId} and request_id = ${id}`,
  );
  if (!file) throw new Refusal(404, "not_found", "No such file.");
  return { name: file.name, mime: file.mime, bytes: await bytesOf(file) };
}

/** What waits on this person, for the menu's count: their approvals, Finance's queue, their own
 *  returned requests and liquidations past due. */
export async function marketingToDo(db: Database, me: Me): Promise<number> {
  if (!permits(me, MA_FILE_ROLES, "file a marketing activity") && !permits(me, MA_ALL_ROLES, "see every marketing activity")) return 0;
  const mgmt = decidesForManagement(me);
  const finance = permits(me, MA_FINANCE_ROLES, "release a marketing activity");
  const [found] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from ma_request r
      where (r.status = 'pending_approval' and exists (select 1 from ma_step s where s.request_id = r.id and s.round = r.round and s.status = 'pending'
          and ((s.kind = 'management' and ${mgmt}) or s.person_id = ${me.id})))
        or (${finance} and r.status in ('for_finance', 'liquidation_submitted'))
        or (r.requester_id = ${me.id} and (r.status = 'returned'
          or (r.status = 'advance_posted' and r.end_date < (now() at time zone 'Asia/Manila')::date)))`,
  );
  return found?.n ?? 0;
}

export async function maList(db: Database, me: Me): Promise<MaList> {
  const all = permits(me, MA_ALL_ROLES, "see every marketing activity");
  const mgmt = decidesForManagement(me);
  const list = await rows<{
    id: number; number: number; title: string; department: string; requester: string; requesterId: number; startDate: string; endDate: string;
    fund: number; status: MaStatus; waitingOn: string | null; due: boolean; toApprove: boolean;
  }>(
    db,
    sql`select r.id::int as id, r.number, r.title, d.name as department, p.name as requester, r.requester_id::int as "requesterId",
        to_char(r.start_date, 'YYYY-MM-DD') as "startDate", to_char(r.end_date, 'YYYY-MM-DD') as "endDate",
        coalesce(r.fund_approved, r.fund_requested)::float8 as fund, r.status,
        (select case when s.kind = 'management' then 'Management' else (select name from person where id = s.person_id) end
          from ma_step s where s.request_id = r.id and s.round = r.round and s.status = 'pending' order by s.n limit 1) as "waitingOn",
        (r.status = 'advance_posted' and r.end_date < (now() at time zone 'Asia/Manila')::date) as due,
        (r.status = 'pending_approval' and exists (select 1 from ma_step s where s.request_id = r.id and s.round = r.round and s.status = 'pending'
          and ((s.kind = 'management' and ${mgmt}) or s.person_id = ${me.id}))) as "toApprove"
      from ma_request r join person p on p.id = r.requester_id join ma_department d on d.id = r.department_id
      where ${all ? sql`true` : sql`(r.requester_id = ${me.id} or exists (select 1 from ma_step s where s.request_id = r.id and s.person_id = ${me.id})
        or (${mgmt} and exists (select 1 from ma_step s where s.request_id = r.id and s.kind = 'management')))`}
      order by r.id desc limit 500`,
  );
  const rowsOut: MaListRow[] = list.map((one) => ({
    id: one.id,
    code: mktgCode(one.number),
    title: one.title,
    department: one.department,
    requester: one.requester,
    startDate: one.startDate,
    endDate: one.endDate,
    fund: one.fund,
    status: one.status,
    waitingOn: one.status === "pending_approval" ? one.waitingOn : null,
    liquidationDue: one.due,
    mine: one.requesterId === me.id,
    mineToApprove: one.toApprove,
  }));
  const count = (test: (row: MaListRow) => boolean) => rowsOut.filter(test).length;
  return {
    rows: rowsOut,
    counts: {
      waiting: count((one) => one.status === "pending_approval"),
      returned: count((one) => one.status === "returned"),
      finance: count((one) => one.status === "for_finance" || one.status === "liquidation_submitted"),
      liquidation: count((one) => one.status === "advance_posted" || one.status === "awaiting_receipt"),
      closed: count((one) => one.status === "closed"),
      toApprove: count((one) => one.mineToApprove),
    },
    can: {
      file: permits(me, MA_FILE_ROLES, "file a marketing activity"),
      finance: permits(me, MA_FINANCE_ROLES, "release a marketing activity"),
      settings: permits(me, MA_SETTINGS_ROLES, "set up marketing activities"),
    },
  };
}

export async function maChoices(db: Database, me: Me): Promise<MaChoices> {
  const [departments, mine, team] = await Promise.all([
    rows<MaChoices["departments"][number]>(db, sql`select id::int as id, name, commitment_months as "commitmentMonths" from ma_department where active order by lower(name)`),
    myDepartment(db, me),
    rows<{ id: number; name: string }>(
      db,
      sql`select p.id::int as id, p.name from person p where p.active and p.id <> ${me.id}
        and (p.reports_to = ${me.id} or p.reports_to = (select reports_to from person where id = ${me.id}) or p.id = (select reports_to from person where id = ${me.id}))
        order by lower(p.name) limit 200`,
    ),
  ]);
  return { departments, myDepartment: mine, team, activityTypes: ACTIVITY_TYPES, bankNames: BANK_NAMES };
}

// ------------------------------------------------------------------ the Admin's settings

export async function maSettings(db: Database, me: Me): Promise<MaSettings> {
  allow(me, MA_SETTINGS_ROLES, "set up marketing activities");
  const [departments, links, steps, units, people] = await Promise.all([
    rows<{ id: number; name: string; active: boolean; commitmentMonths: number }>(
      db,
      sql`select id::int as id, name, active, commitment_months as "commitmentMonths" from ma_department order by active desc, lower(name)`,
    ),
    rows<{ departmentId: number; id: number; name: string }>(
      db,
      sql`select l.department_id::int as "departmentId", u.id::int as id, u.name from ma_department_unit l join org_unit u on u.id = l.unit_id order by lower(u.name)`,
    ),
    rows<{ scope: string; n: number; label: string; kind: StepKind; personId: number | null; person: string | null; appliesTo: Level[] | null }>(
      db,
      sql`select r.scope, r.n, r.label, r.kind, r.person_id::int as "personId", p.name as person, r.applies_to as "appliesTo"
        from ma_route_step r left join person p on p.id = r.person_id order by r.scope = '*' desc, r.scope, r.n`,
    ),
    rows<{ id: number; name: string }>(db, sql`select id::int as id, name from org_unit where active order by lower(name)`),
    rows<{ id: number; name: string }>(db, sql`select id::int as id, name from person where active and role not in ('admin') order by lower(name)`),
  ]);
  const unitName = new Map(units.map((one) => [`unit:${one.id}`, one.name]));
  const routes = new Map<string, MaSettings["routes"][number]>();
  for (const step of steps) {
    const route = routes.get(step.scope) ?? { scope: step.scope, scopeName: step.scope === "*" ? "Every team" : (unitName.get(step.scope) ?? step.scope), steps: [] };
    route.steps.push({ n: step.n, label: step.label, kind: step.kind, personId: step.personId, person: step.person, appliesTo: step.appliesTo });
    routes.set(step.scope, route);
  }
  return {
    departments: departments.map((one) => ({ ...one, units: links.filter((link) => link.departmentId === one.id).map(({ id, name }) => ({ id, name })) })),
    routes: [...routes.values()],
    units,
    people,
  };
}

export async function saveDepartment(db: Database, me: Me, input: { id?: number | null; name: string; active: boolean; commitmentMonths: number; unitIds: number[] }): Promise<{ id: number }> {
  allow(me, MA_SETTINGS_ROLES, "set up marketing activities");
  mustChange(me);
  const name = clean(input.name);
  if (!name || name.length > 80) fail("Type the department's name.", "name");
  if (!Number.isInteger(input.commitmentMonths) || input.commitmentMonths < 1 || input.commitmentMonths > 24) fail("The commitment months are 1 to 24.", "commitmentMonths");
  return db.transaction(async (tx) => {
    const [taken] = await rows<{ id: number }>(tx, sql`select id::int as id from ma_department where lower(name) = lower(${name}) and id is distinct from ${input.id ?? null}`);
    if (taken) fail("That department is on the list already.", "name");
    let id = input.id ?? null;
    if (id) await tx.execute(sql`update ma_department set name = ${name}, active = ${input.active}, commitment_months = ${input.commitmentMonths} where id = ${id}`);
    else id = (await rows<{ id: number }>(tx, sql`insert into ma_department (name, active, commitment_months) values (${name}, ${input.active}, ${input.commitmentMonths}) returning id::int as id`))[0]?.id ?? null;
    await tx.execute(sql`delete from ma_department_unit where department_id = ${id}`);
    for (const unitId of [...new Set(input.unitIds)])
      await tx.execute(
        sql`insert into ma_department_unit (unit_id, department_id, set_by) values (${unitId}, ${id}, ${me.id})
          on conflict (unit_id) do update set department_id = excluded.department_id, set_by = excluded.set_by, set_at = now()`,
      );
    return { id: id as number };
  });
}

/** A route's steps, all at once (an empty list takes a team's own route away; everyone's keeps one). */
export async function saveRoute(
  db: Database,
  me: Me,
  input: { scope: string; steps: { label: string; kind: StepKind; personId?: number | null; appliesTo?: Level[] | null }[] },
): Promise<void> {
  allow(me, MA_SETTINGS_ROLES, "set up marketing activities");
  mustChange(me);
  if (!/^(\*|unit:[0-9]+)$/.test(input.scope)) fail("Pick the team.", "scope");
  if (input.scope === "*" && !input.steps.length) fail("Every team needs at least one approval step.", "steps");
  if (input.steps.length > 8) fail("At most 8 steps.", "steps");
  for (const [at, step] of input.steps.entries()) {
    if (!clean(step.label)) fail("Name the step.", `steps.${at}.label`);
    if (step.kind === "person" && !step.personId) fail("Pick the person.", `steps.${at}.personId`);
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from ma_route_step where scope = ${input.scope}`);
    for (const [at, step] of input.steps.entries())
      await tx.execute(
        sql`insert into ma_route_step (scope, n, label, kind, person_id, applies_to)
          values (${input.scope}, ${at + 1}, ${(clean(step.label) as string).slice(0, 60)}, ${step.kind}, ${step.kind === "person" ? (step.personId ?? null) : null},
            ${step.appliesTo?.length ? `{${step.appliesTo.join(",")}}` : null}::text[])`,
      );
  });
}
