// HR's people: every person's employee record beside their login and seat, new joiners added by
// HR into a vacant seat with the login email and password HR made for them (HR hands them over;
// the system sends nothing), and leaving (the record is kept). HR, the CEO and the Admin keep
// records; pay, bank and government IDs are theirs and the person's own.

import { extraRolesOf, holdersOf, scopeOf } from "../access/rules";
import { coversNothing, inScope } from "../access/scope";
import { confirmOwnPassword } from "../account/admin-accounts";
import { accountEvent } from "../account/events";
import { COMPANY_CODES } from "../companies";
import { askPayChange } from "./approvals";
import { careerOf, changeSentence, changesOf, hrEvent } from "./events";
import { placesOf, townOnList } from "./holidays";
import { type SQL, sql } from "drizzle-orm";
import { hashPassword, passwordProblem } from "../auth/password";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { clean, type Runner } from "../inventory/service";
import {
  ACCOUNT_ROLES,
  change,
  EMAIL,
  fillSeat,
  fillSeatLogins,
  freshPassword,
  loginDomain,
  type MoveKind,
  personLeaves,
  refuseIfPromised,
  seatLoginOf,
  seatRow,
} from "../org/service";
import { ROLE_LABEL, type Role } from "../people/roles";
import { folded, namePart, shownName } from "../account/profile";
import { approversOf } from "./leave";
import type {
  CivilStatus,
  Classification,
  Company,
  Gender,
  PaperStatus,
  WorkArrangement,
  HrLoginInput,
  HrPeople,
  HrPerson,
  HrPersonPay,
  HrPersonRow,
  HrRecordInput,
  JoinerForm,
  JoinerInput,
  LoginState,
  Me,
  PersonStage,
} from "../types";
import { securityPolicy } from "../security/rules";
import type { SecurityPolicy } from "../types";

/** The permission behind people's records (access/catalogue.ts). */
const RECORDS = "hr.people_records.view";
/** A person's place, for a scope: their channel, their area, the unit of the seat they hold today. */
const personScope = (today: string) => ({
  channel: sql`p.channel_id`,
  area: sql`p.area_id`,
  unit: sql`(select s.unit_id from seat_holder h join seat s on s.id = h.seat_id where h.person_id = p.id and h.kind = 'holder'
    and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date) order by s.lead desc limit 1)`,
});
/** A role given to them over the whole company holds the records. */
const hasCompanyWide = (me: Me) => [...extraRolesOf(me.id)].some((role) => holdersOf(RECORDS).has(role));

/** Who sees people's records and pay: HR and the CEO (docs/PLAN.md 34). The Admin, the system's
 *  keeper, reads them only by acting through HR's account, logged. */
export const HR_ROLES: Role[] = ["hr", "ceo"];
/** Who reads every employee record: HR, the CEO, and the Administrator (PLAN 52, 23 Dec 2026: "full
 *  data sa side ni admin at syempre ni hr"; what each may change stays as before). */
export const RECORD_READERS: Role[] = [...HR_ROLES, "admin"];
/** Who does HR's work (joiners, records, moves, leaving, pay): HR alone; the Admin by acting
 *  through HR's account. The CEO reads. */
export const HR_WRITE_ROLES: Role[] = ["hr"];
const COMPANIES: readonly Company[] = COMPANY_CODES;
const CLASSES: Classification[] = ["probationary", "regular", "part_time", "intern"];
const PHONE = /^\+?[0-9][0-9 -]{6,18}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What a record still lacks, for HR's to-do and the person's first sign-in. */
const MISSING = sql`array_remove(array[
    case when e.employee_code is null then 'employee ID' end,
    case when e.mobile is null then 'mobile' end,
    case when e.address is null then 'address' end,
    case when e.emergency_name is null then 'emergency contact' end,
    case when e.sss is null then 'SSS' end,
    case when e.philhealth is null then 'PhilHealth' end,
    case when e.pagibig is null then 'Pag-IBIG' end,
    case when e.tin is null then 'TIN' end
  ], null)`;

/** Everyone has a record: people added before HR's records (or by the demo) get one. */
export async function ensureRecords(db: Runner): Promise<void> {
  await db.execute(
    sql`insert into employee (person_id, status, hire_date, position, mobile)
      select p.id, case when p.active then 'active' else 'left' end,
        -- Hired the day they first held a seat, else the day they were added.
        coalesce((select min(h.starts_on) from seat_holder h where h.person_id = p.id),
          (p.created_at at time zone 'Asia/Manila')::date), p.title, p.phone
      from person p where not p.former and not exists (select 1 from employee e where e.person_id = p.id)`,
  );
}

const stageOf = (active: boolean, status: string, hireDate: string, today: string): PersonStage =>
  !active || status === "left" ? "left" : hireDate > today ? "joining" : "active";

const loginOf = (active: boolean, used: boolean): LoginState =>
  !active ? "off" : used ? "ready" : "new";

/** When the person last signed in (never the CEO's or Admin's look as them). */
const LAST_USED = sql`p.last_sign_in_at`;

/** The person's seat today, or the one they are joining. */
const seatLateral = (today: string) => sql`left join lateral (
    select s.id::int as id, s.title, s.login, u.name as team, a.name as area, h.starts_on
    from seat_holder h join seat s on s.id = h.seat_id and s.active join org_unit u on u.id = s.unit_id
      left join area a on a.id = s.area_id
    where h.person_id = p.id and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= ${today}::date)
    order by h.starts_on, h.id limit 1) seat on true`;

/** What they sign in with: the email HR gave them, else their seat's login ID. */
const loginIdOf = (seatLogin: string | null, email: string | null) =>
  email ?? (seatLogin ? `${seatLogin}@${loginDomain()}` : null);

export async function hrPeople(
  db: Database,
  me: Me,
  filter: { q?: string | null; stage?: string | null } = {},
): Promise<HrPeople> {
  // A role given over part of the company (phase C) sees the people of that part.
  allow(me, RECORD_READERS, "see people's records", { scoped: true });
  const limit = scopeOf(me, RECORDS);
  await ensureRecords(db);
  const today = todayManila();
  const found = await rows<{
    personId: number;
    name: string;
    role: Role;
    active: boolean;
    email: string | null;
    status: string;
    employeeCode: string | null;
    company: Company;
    position: string | null;
    hireDate: string;
    classification: Classification;
    team: string | null;
    seatLogin: string | null;
    used: boolean;
    missing: string[];
  }>(
    db,
    sql`select p.id::int as "personId", p.name, p.role, p.active, p.email, e.status, e.employee_code as "employeeCode",
        e.company, coalesce(e.position, p.title) as position, to_char(e.hire_date, 'YYYY-MM-DD') as "hireDate",
        e.classification, seat.team, seat.login as "seatLogin",
        ${LAST_USED} is not null as used,
        ${MISSING} as missing
      from person p join employee e on e.person_id = p.id ${seatLateral(today)}
      where p.role <> 'admin' and ${inScope(limit, personScope(today))}
      order by p.name`,
  );
  const all: HrPersonRow[] = found.map((one) => ({
    personId: one.personId,
    name: one.name,
    employeeCode: one.employeeCode,
    company: one.company,
    position: one.position,
    team: one.team,
    role: one.role,
    roleLabel: ROLE_LABEL[one.role],
    stage: stageOf(one.active, one.status, one.hireDate, today),
    login: loginOf(one.active, one.used),
    loginId: loginIdOf(one.seatLogin, one.email),
    hireDate: one.hireDate,
    classification: one.classification,
    missing: one.missing,
  }));
  const words = clean(filter.q)?.toLowerCase();
  const rowsOut = all.filter((one) => {
    if (
      words &&
      !`${one.name} ${one.employeeCode ?? ""} ${one.position ?? ""} ${one.team ?? ""}`
        .toLowerCase()
        .includes(words)
    )
      return false;
    if (filter.stage === "left") return one.stage === "left";
    if (filter.stage === "joining") return one.stage === "joining";
    if (filter.stage === "missing") return one.stage !== "left" && one.missing.length > 0;
    if (filter.stage === "all") return true;
    return one.stage !== "left";
  });
  return {
    rows: rowsOut,
    counts: {
      all: all.length,
      active: all.filter((one) => one.stage !== "left").length,
      joining: all.filter((one) => one.stage === "joining").length,
      left: all.filter((one) => one.stage === "left").length,
      missing: all.filter((one) => one.stage !== "left" && one.missing.length > 0).length,
    },
    can: { add: HR_WRITE_ROLES.includes(me.role) },
  };
}

/** One person's record: HR, the CEO and the Admin see all of it; a person their own, pay too.
 *  The pay, bank and government IDs come only with `withPay` (26 Dec 2026, the developer: "showing
 *  the data should be in needing password of the user, sensitive"): hrPersonPay, after the reader's own password. */
export async function hrPerson(db: Database, me: Me, personId: number, withPay = false): Promise<HrPerson> {
  // Their seat's role, or a role given to them that holds the records: over the whole company, or
  // over the part this person is in (phase C, read only).
  const limit = scopeOf(me, RECORDS);
  const reaches =
    limit === null
      ? holdersOf(RECORDS).has(me.role) || hasCompanyWide(me)
      : !coversNothing(limit) &&
      (await rows(db, sql`select 1 from person p where p.id = ${personId} and ${inScope(limit, personScope(todayManila()))}`)).length > 0;
  // HR, the CEO and the Administrator read every record (PLAN 52: the Admin sees what HR sees).
  const hr = RECORD_READERS.includes(me.role) || reaches;
  const works = HR_WRITE_ROLES.includes(me.role);
  if (!hr && me.id !== personId)
    throw new Refusal(403, "not_allowed", "Only HR, the CEO and the Administrator see other people's records.");
  await ensureRecords(db);
  const today = todayManila();
  const [one] = await rows<{
    personId: number;
    name: string;
    role: Role;
    active: boolean;
    email: string | null;
    lastSignIn: string | null;
    status: string;
    company: Company;
    employeeCode: string | null;
    classification: Classification;
    position: string | null;
    department: string | null;
    hireDate: string;
    regularizedOn: string | null;
    trainingDate: string | null;
    newDesignation: string | null;
    positionCategory: string | null;
    contractStatus: PaperStatus | null;
    jobDescriptionStatus: PaperStatus | null;
    companyRulesStatus: PaperStatus | null;
    leftOn: string | null;
    leftReason: string | null;
    mobile: string | null;
    contactNumber: string | null;
    zohoEmail: string | null;
    workEmail: string | null;
    personalEmail: string | null;
    birthDate: string | null;
    address: string | null;
    currentAddress: string | null;
    firstName: string | null;
    middleName: string | null;
    lastName: string | null;
    emergencyName: string | null;
    emergencyPhone: string | null;
    emergencyRelation: string | null;
    gender: Gender | null;
    civilStatus: CivilStatus | null;
    citizenship: string | null;
    spouseName: string | null;
    fatherName: string | null;
    motherName: string | null;
    education: string | null;
    school: string | null;
    course: string | null;
    workArrangement: WorkArrangement | null;
    workTown: string | null;
    workProvince: string | null;
    companyPhone: string | null;
    issuedEquipment: string | null;
    jobDescription: string | null;
    salary: number | null;
    allowance: number | null;
    bankName: string | null;
    bankAccount: string | null;
    sss: string | null;
    philhealth: string | null;
    pagibig: string | null;
    tin: string | null;
    noSss: boolean;
    noPhilhealth: boolean;
    noPagibig: boolean;
    noTax: boolean;
    seatId: number | null;
    seatTitle: string | null;
    seatLogin: string | null;
    team: string | null;
    area: string | null;
    missing: string[];
    photo: number | null;
  }>(
    db,
    sql`select p.id::int as "personId", p.name, p.role, p.active, p.email,
        (select ph.id::int from person_photo ph where ph.person_id = p.id and ph.archived_at is null) as photo,
        to_char(${LAST_USED} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "lastSignIn",
        e.status, e.company, e.employee_code as "employeeCode", e.classification, coalesce(e.position, p.title) as position,
        e.department, to_char(e.hire_date, 'YYYY-MM-DD') as "hireDate", to_char(e.regularized_on, 'YYYY-MM-DD') as "regularizedOn",
        to_char(e.training_date, 'YYYY-MM-DD') as "trainingDate", e.new_designation as "newDesignation",
        e.position_category as "positionCategory", e.contract_status as "contractStatus",
        e.job_description_status as "jobDescriptionStatus", e.company_rules_status as "companyRulesStatus",
        to_char(e.left_on, 'YYYY-MM-DD') as "leftOn", e.left_reason as "leftReason", e.mobile, e.personal_email as "personalEmail",
        e.contact_number as "contactNumber", e.zoho_email as "zohoEmail", e.work_email as "workEmail",
        e.current_address as "currentAddress", p.first_name as "firstName", p.middle_name as "middleName", p.last_name as "lastName",
        to_char(e.birth_date, 'YYYY-MM-DD') as "birthDate", e.address, e.emergency_name as "emergencyName",
        e.emergency_phone as "emergencyPhone", e.emergency_relation as "emergencyRelation",
        e.gender, e.civil_status as "civilStatus", e.citizenship, e.spouse_name as "spouseName",
        e.father_name as "fatherName", e.mother_name as "motherName", e.education, e.school, e.course,
        e.work_arrangement as "workArrangement", e.work_town as "workTown", e.work_province as "workProvince",
        e.company_phone as "companyPhone",
        e.issued_equipment as "issuedEquipment", e.job_description as "jobDescription",
        e.salary, e.allowance, e.bank_name as "bankName", e.bank_account as "bankAccount", e.sss, e.philhealth, e.pagibig, e.tin,
        e.no_sss as "noSss", e.no_philhealth as "noPhilhealth", e.no_pagibig as "noPagibig", e.no_tax as "noTax",
        seat.id as "seatId", seat.title as "seatTitle", seat.login as "seatLogin", seat.team, seat.area,
        ${MISSING} as missing
      from person p join employee e on e.person_id = p.id ${seatLateral(today)}
      where p.id = ${personId}`,
  );
  if (!one) throw new Refusal(404, "not_found", "No such person.");
  const [history, boss, career, schedule, reportsTo, approverChoices] = await Promise.all([
    rows<HrPerson["history"][number]>(
      db,
      sql`select s.title, u.name as team, to_char(h.starts_on, 'YYYY-MM-DD') as "from",
          to_char(h.ends_on, 'YYYY-MM-DD') as "to", h.end_reason as why
        from seat_holder h join seat s on s.id = h.seat_id join org_unit u on u.id = s.unit_id
        where h.person_id = ${personId} and h.kind = 'holder' order by h.starts_on desc, h.id desc`,
    ),
    // Whom they report to: the person the company tree puts above them.
    rows<{ name: string }>(
      db,
      sql`select b.name from person p join person b on b.id = p.reports_to and b.active where p.id = ${personId}`,
    ),
    careerOf(db, personId),
    // Their work schedule: the one HR gave them, else the company's default.
    rows<{ id: number | null; name: string; start: string; end: string; days: number[] }>(
      db,
      sql`select p.schedule_id::int as id, w.name, to_char(w.starts, 'HH24:MI') as start,
          to_char(w.ends, 'HH24:MI') as "end", w.days
        from person p join work_schedule w on w.id = coalesce(p.schedule_id,
          (select id from work_schedule where is_default and active limit 1))
        where p.id = ${personId}`,
    ),
    approversOf(db, personId),
    // Whom HR may pick in Reports To (the CEO and the Admin never take leave requests).
    works
      ? rows<{ id: number; name: string }>(
          db,
          sql`select id::int as id, name from person
            where active and id <> ${personId} and role not in ('ceo', 'admin') order by name`,
        )
      : Promise.resolve([]),
  ]);
  // Two words are a first and a last name; more could be split several ways, so aren't guessed.
  const words = one.name.trim().split(/\s+/);
  const channel = one.seatId
    ? ((
        await rows<{ name: string }>(
          db,
          sql`with recursive up as (select u.id, u.parent_id, u.channel_id from seat s join org_unit u on u.id = s.unit_id where s.id = ${one.seatId}
              union all select o.id, o.parent_id, o.channel_id from org_unit o join up on o.id = up.parent_id)
            -- The target sheet's channel of the seat (CLIDP, MD Telesales…); PAP and a seat with none: the first channel's name.
            select case when c.code = 'PAP' then c.name else coalesce(seat_division(${one.seatId}), c.name) end as name
            from up join channel c on c.id = up.channel_id limit 1`,
        )
      )[0]?.name ?? null)
    : null;
  // Pay, bank and government IDs stay with HR, the CEO and the person themselves (PLAN 34); the
  // Administrator reads the rest of the record (PLAN 52), and pay only by acting through HR, logged.
  const pay = (hr && me.role !== "admin") || me.id === personId;
  const holidayPlace = (await placesOf(db, [personId])).get(personId) ?? null;
  return {
    personId: one.personId,
    name: one.name,
    // Their own picture (My profile), on HR's page too (7 Dec).
    photo: one.photo ?? null,
    role: one.role,
    roleLabel: ROLE_LABEL[one.role],
    stage: stageOf(one.active, one.status, one.hireDate, today),
    login: loginOf(one.active, Boolean(one.lastSignIn)),
    loginId: loginIdOf(one.seatLogin, one.email),
    lastSignIn: one.lastSignIn,
    seat: one.seatId
      ? {
          id: one.seatId,
          title: one.seatTitle ?? "",
          team: one.team ?? "",
          channel,
          area: one.area,
          boss: boss[0]?.name ?? null,
        }
      : null,
    history,
    reportsTo: {
      people: [...(reportsTo.first ? [reportsTo.first] : []), ...reportsTo.others],
      picked: reportsTo.picked,
    },
    approverChoices,
    record: {
      firstName: one.firstName ?? (words.length <= 2 ? (words[0] ?? "") : ""),
      middleName: one.middleName,
      lastName: one.lastName ?? (words.length === 2 ? (words[1] ?? "") : ""),
      company: one.company,
      employeeCode: one.employeeCode,
      classification: one.classification,
      position: one.position,
      department: one.department,
      hireDate: one.hireDate,
      regularizedOn: one.regularizedOn,
      trainingDate: one.trainingDate,
      newDesignation: one.newDesignation,
      positionCategory: one.positionCategory,
      contractStatus: one.contractStatus,
      jobDescriptionStatus: one.jobDescriptionStatus,
      companyRulesStatus: one.companyRulesStatus,
      leftOn: one.leftOn,
      leftReason: one.leftReason,
      mobile: one.mobile,
      contactNumber: one.contactNumber,
      zohoEmail: one.zohoEmail,
      workEmail: one.workEmail,
      personalEmail: one.personalEmail,
      birthDate: one.birthDate,
      address: one.address,
      currentAddress: one.currentAddress,
      emergencyName: one.emergencyName,
      emergencyPhone: one.emergencyPhone,
      emergencyRelation: one.emergencyRelation,
      gender: one.gender,
      civilStatus: one.civilStatus,
      citizenship: one.citizenship,
      spouseName: one.spouseName,
      fatherName: one.fatherName,
      motherName: one.motherName,
      education: one.education,
      school: one.school,
      course: one.course,
      workArrangement: one.workArrangement,
      workTown: one.workTown,
      workProvince: one.workProvince,
      holidayPlace,
      companyPhone: one.companyPhone,
      issuedEquipment: one.issuedEquipment,
      jobDescription: one.jobDescription,
      salary: pay && withPay ? one.salary : null,
      allowance: pay && withPay ? one.allowance : null,
      bankName: pay && withPay ? one.bankName : null,
      bankAccount: pay && withPay ? one.bankAccount : null,
      sss: pay && withPay ? one.sss : null,
      philhealth: pay && withPay ? one.philhealth : null,
      pagibig: pay && withPay ? one.pagibig : null,
      tin: pay && withPay ? one.tin : null,
      payExempt: pay
        ? { sss: one.noSss, philhealth: one.noPhilhealth, pagibig: one.noPagibig, tax: one.noTax }
        : null,
    },
    missing: one.missing,
    career,
    can: {
      edit: works,
      // Logins (7 Dec: on this page, not hidden away): whoever holds "Change logins", HR and the
      // Admin by default; a one-time password, the Admin.
      login: one.active && me.id !== one.personId && mayChangeLogins(me) && mayChangeLoginOf(me, one.role),
      password: one.active && me.id !== one.personId && mayGivePassword(me) && mayChangeLoginOf(me, one.role),
      leave: works && one.active && me.id !== one.personId && one.role !== "ceo",
      // Marked as left by mistake, or back after leaving (the hub couldn't reactivate anyone).
      back: works && !one.active,
      schedule: works && one.active && one.role !== "admin",
    },
    schedule: schedule[0] ?? { id: null, name: "Office hours", start: "07:00", end: "16:00", days: [1, 2, 3, 4, 5, 6] },
  };
}

/** A record's pay, bank and government IDs, once the reader types their own password. */
export async function hrPersonPay(db: Database, me: Me, personId: number, password: string | undefined): Promise<HrPersonPay> {
  await confirmOwnPassword(db, me, password);
  const { record } = await hrPerson(db, me, personId, true);
  if (record.payExempt === null) throw new Refusal(403, "forbidden", "You can't see this person's pay.");
  const { salary, allowance, bankName, bankAccount, sss, philhealth, pagibig, tin } = record;
  return { salary, allowance, bankName, bankAccount, sss, philhealth, pagibig, tin };
}

/** The vacant seats a joiner can take: nobody in them now and nobody joining them. */
export async function joinerForm(db: Database, me: Me): Promise<JoinerForm> {
  allow(me, HR_WRITE_ROLES, "add employees");
  const today = todayManila();
  const seats = await rows<JoinerForm["seats"][number]>(
    db,
    sql`select s.id::int as id, s.title, u.name as team, a.name as area,
        (with recursive up as (select o.id, o.parent_id, o.channel_id from org_unit o where o.id = s.unit_id
            union all select o.id, o.parent_id, o.channel_id from org_unit o join up on o.id = up.parent_id)
          select c.code from up join channel c on c.id = up.channel_id limit 1) as channel
      from seat s join org_unit u on u.id = s.unit_id and u.active left join area a on a.id = s.area_id
      where s.active and s.module not in ('ceo', 'admin') and not exists (
        select 1 from seat_holder h join person p on p.id = h.person_id and p.active
        where h.seat_id = s.id and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= ${today}::date))
      order by u.name, s.title`,
  );
  return { today, seats, accounts: await openAccounts(db) };
}

/** An account the Admin made that nobody holds yet (docs/PLAN.md 34): a login, no HR record, no
 *  seat. HR gives it to a joiner. */
// (HR's and the CEO's accounts the Admin starts are theirs from the first day, never a shell, 1 Dec)
const OPEN_ACCOUNT = sql`p.active and p.role not in ('ceo', 'admin', 'hr')
  and not exists (select 1 from employee e where e.person_id = p.id)
  and not exists (select 1 from seat_holder h where h.person_id = p.id)`;

export async function openAccounts(db: Runner): Promise<JoinerForm["accounts"]> {
  return rows<JoinerForm["accounts"][number]>(
    db,
    sql`select p.id::int as id, p.email, p.name as label, p.created_at::text as "madeAt"
      from person p where ${OPEN_ACCOUNT} order by p.created_at desc, p.id desc limit 200`,
  );
}

const text = (value: string | null | undefined) => clean(value) ?? null;

/** The email a person signs in with: an address nobody else has, and never another seat's
 *  login ID (that one signs in whoever sits there). */
export async function checkLoginEmail(
  tx: Runner,
  typed: string | null | undefined,
  personId: number | null,
  seatId: number | null,
): Promise<string> {
  const email = clean(typed)?.toLowerCase() ?? "";
  if (!EMAIL.test(email))
    throw new Refusal(
      400,
      "invalid",
      "Type the email they sign in with, like ana.cruz@gmail.com.",
      "loginEmail",
    );
  const [used] = await rows<{ name: string; active: boolean }>(
    tx,
    sql`select name, active from person where lower(email) = ${email} and id <> ${personId ?? 0}`,
  );
  if (used)
    throw new Refusal(
      409,
      "taken",
      used.active
        ? `${email} is ${used.name}'s login already.`
        : `${email} was ${used.name}'s login: use another one.`,
      "loginEmail",
    );
  const seatLogin = seatLoginOf(email);
  if (seatLogin && email.includes("@")) {
    const [seat] = await rows<{ id: number; title: string }>(
      tx,
      sql`select id::int as id, title from seat where active and lower(login) = ${seatLogin}`,
    );
    if (seat && seat.id !== seatId)
      throw new Refusal(
        409,
        "taken",
        `${email} is the login of the seat "${seat.title}".`,
        "loginEmail",
      );
  }
  return email;
}

function checkPassword(password: string | null | undefined, policy: SecurityPolicy): string {
  const typed = password ?? "";
  if (!typed) throw new Refusal(400, "invalid", "Type the password you give them.", "password");
  const problem = passwordProblem(typed, policy);
  if (problem) throw new Refusal(400, "invalid", problem, "password");
  return typed;
}

/** HR adds an employee in one step (4 Dec 2026): the person, their place and their login. HR types
 *  the email they sign in with (any address: Gmail and the like too); the CRM makes the login with a
 *  one-time password, shown to HR once to hand over, and the person chooses their own on first
 *  sign-in. (An account the Admin made earlier can still be given instead: `accountId`.)
 *  From a sheet (`sheet`), the hire date may be any day, the seat is theirs from today (or from a
 *  later first day), and the mobile number may wait. */
export async function addJoiner(
  db: Database,
  me: Me,
  input: JoinerInput,
  how: { sheet?: boolean } = {},
): Promise<{ personId: number; loginEmail: string | null; password: string | null }> {
  allow(me, HR_WRITE_ROLES, "add employees");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Refusal(400, "invalid", "Type their full name.", "name");
  const mobile = (input.mobile ?? "").trim();
  if (!(how.sheet && !mobile) && !PHONE.test(mobile))
    throw new Refusal(400, "invalid", "Type their mobile number, like 0917 555 0101.", "mobile");
  if (!COMPANIES.includes(input.company))
    throw new Refusal(400, "invalid", "Pick the company.", "company");
  if (!CLASSES.includes(input.classification))
    throw new Refusal(400, "invalid", "Pick how they are employed.", "classification");
  const today = todayManila();
  if (!DAY.test(input.startsOn))
    throw new Refusal(400, "invalid", "Pick their first day.", "startsOn");
  if (!how.sheet && (input.startsOn < addDays(today, -31) || input.startsOn > addDays(today, 90)))
    throw new Refusal(
      400,
      "invalid",
      "Their first day is within the last month or the next three months.",
      "startsOn",
    );
  for (const [field, value] of [
    ["salary", input.salary],
    ["allowance", input.allowance],
  ] as const)
    if (value !== null && value !== undefined && (!Number.isInteger(value) || value < 0))
      throw new Refusal(400, "invalid", "Type the monthly amount in pesos.", field);
  const code = text(input.employeeCode)?.toUpperCase() ?? null;
  // A new login unless an Admin's account is given: its one-time password, made before the work.
  const password = input.accountId ? null : freshPassword();
  const hash = password ? await hashPassword(password) : null;
  const seatFrom = how.sheet && input.startsOn < today ? today : input.startsOn;

  return change(db, async (tx) => {
    const seat = await seatRow(tx, input.seatId, today);
    if (seat.holderId)
      throw new Refusal(409, "taken", `${seat.holder} sits in "${seat.title}" already.`, "seatId");
    await refuseIfPromised(tx, seat.id, today);
    if (seat.module === "ceo" || seat.module === "admin")
      throw new Refusal(400, "invalid", "That seat isn't filled through HR.", "seatId");
    if (code) {
      const [taken] = await rows<{ name: string }>(
        tx,
        sql`select p.name from employee e join person p on p.id = e.person_id
          where e.company = ${input.company} and upper(e.employee_code) = ${code}`,
      );
      if (taken)
        throw new Refusal(409, "taken", `Employee ID ${code} is ${taken.name}'s.`, "employeeCode");
    }
    // A position typed for them is one of HR's list; none typed, the seat's title.
    if (text(input.position)) await refuseUnknownPosition(tx, text(input.position) as string);
    const position = text(input.position) ?? seat.title;
    let personId: number;
    let loginEmail: string | null;
    if (input.accountId) {
      // The Admin's account, still nobody's.
      const [account] = await rows<{ id: number; email: string | null }>(
        tx,
        sql`select p.id::int as id, p.email from person p where p.id = ${input.accountId} and ${OPEN_ACCOUNT} for update`,
      );
      if (!account)
        throw new Refusal(409, "taken", "That account is given to someone already, or closed. Pick another the Admin made.", "accountId");
      await tx.execute(
        sql`update person set name = ${name}, phone = ${mobile || null}, title = ${position}, role = ${seat.module} where id = ${account.id}`,
      );
      personId = account.id;
      loginEmail = account.email;
    } else {
      const email = await checkLoginEmail(tx, input.loginEmail, null, seat.id);
      const [made] = await rows<{ id: number }>(
        tx,
        sql`insert into person (name, email, phone, title, role, password_hash, must_change_password)
          values (${name}, ${email}, ${mobile || null}, ${position}, ${seat.module}, ${hash}, true) returning id::int as id`,
      );
      personId = made?.id as number;
      loginEmail = email;
      await accountEvent(tx, personId, me.id, "password_given", "Login made by HR with the new employee");
    }
    await tx.execute(
      sql`insert into seat_holder (seat_id, person_id, kind, starts_on, reason, by_person)
        values (${seat.id}, ${personId}, 'holder', ${seatFrom}::date, 'Joined', ${me.id})`,
    );
    await fillSeatLogins(tx);
    await tx.execute(
      sql`insert into employee (person_id, company, employee_code, classification, position, hire_date, mobile,
          salary, allowance, created_by)
        values (${personId}, ${input.company}, ${code}, ${input.classification}, ${position}, ${input.startsOn}::date,
          ${mobile || null}, null, null, ${me.id})`,
    );
    // The first salary waits for the CEO's yes too (1 Dec, hr/approvals.ts).
    if (input.salary != null || input.allowance != null)
      await askPayChange(tx, me, personId, { salary: input.salary ?? null, allowance: input.allowance ?? null }, "First salary, as a joiner");
    await hrEvent(
      tx,
      personId,
      me.id,
      "joined",
      `Added ${how.sheet ? "from a sheet " : ""}in "${seat.title}" from ${input.startsOn}, signing in as ${loginEmail ?? personId}`,
    );
    return { personId, loginEmail, password };
  });
}

/** Who changes a person's login email and hands it to someone else (7 Dec, the developer: "HR by
 *  default"; the Admin too). A one-time password stays the Admin's ("Give a new password"). */
export const LOGIN_ROLES: Role[] = ["admin", "hr"];

/** Whether this person may give a one-time password (the Admin's): a yes or no. */
function mayGivePassword(me: Me): boolean {
  try {
    allow(me, ACCOUNT_ROLES, "give a new password");
    return true;
  } catch {
    return false;
  }
}

/** Whether this person may change logins: a yes or no. */
function mayChangeLogins(me: Me): boolean {
  try {
    allow(me, LOGIN_ROLES, "change logins");
    return true;
  } catch {
    return false;
  }
}

/** The Admin's, the CEO's and HR's logins are the Admin's alone to change or move (7 Dec, the
 *  review: HR changed the CEO's login email, and with "Forgot password" on the new address the
 *  CEO's account was theirs). Anyone else who changes logins changes everybody else's. */
const TOP_LOGINS: Role[] = ["admin", "ceo", "hr"];
function mayChangeLoginOf(me: Me, role: Role): boolean {
  // The Admin, said by its own permission (who gives a one-time password), not by the seat's name.
  return !TOP_LOGINS.includes(role) || mayGivePassword(me);
}
function topLoginIsAdmins(me: Me, role: Role, field?: string): void {
  if (!mayChangeLoginOf(me, role))
    throw new Refusal(403, "forbidden", "Only the Admin changes the login of the Admin, the CEO or HR.", field);
}

/** A login ID handed to someone else (7 Dec, "ilagay sa ibang tao"): the email moves from one working
 *  person to another. The giver is signed out and keeps no email login (their seat's login ID, if
 *  they have one, still works) until one is given; the taker's old email is let go. */
export async function giveLogin(db: Database, me: Me, fromId: number, toId: number): Promise<{ loginEmail: string; to: string }> {
  allow(me, LOGIN_ROLES, "change logins");
  if (fromId === toId) throw new Refusal(400, "invalid", "Pick someone else.", "toPersonId");
  if (fromId === me.id || toId === me.id) throw new Refusal(400, "invalid", "Change your own from your profile.", "toPersonId");
  return change(db, async (tx, today) => {
    const both = await rows<{ id: number; name: string; email: string | null; role: Role }>(
      tx,
      sql`select id::int as id, name, lower(email) as email, role from person where id in (${fromId}, ${toId}) and active order by id for update`,
    );
    const from = both.find((one) => one.id === fromId);
    const to = both.find((one) => one.id === toId);
    if (!from) throw new Refusal(404, "not_found", "That person isn't working here any more.");
    if (!to) throw new Refusal(404, "not_found", "Pick someone who works here.", "toPersonId");
    topLoginIsAdmins(me, from.role);
    topLoginIsAdmins(me, to.role, "toPersonId");
    if (!from.email) throw new Refusal(409, "invalid", `${from.name} has no login email to give.`);
    await tx.execute(sql`update person set email = null where id = ${fromId}`);
    const [seat] = await rows<{ id: number }>(
      tx,
      sql`select h.seat_id::int as id from seat_holder h where h.person_id = ${toId} and h.kind = 'holder'
        and (h.ends_on is null or h.ends_on >= ${today}::date) order by h.starts_on, h.id limit 1`,
    );
    const email = await checkLoginEmail(tx, from.email, toId, seat?.id ?? null);
    await tx.execute(sql`update person set email = ${email} where id = ${toId}`);
    // The giver signs in with it no more: their open sessions end.
    await tx.execute(sql`delete from session where person_id = ${fromId} and viewed_by is null`);
    await hrEvent(tx, fromId, me.id, "login", `Login email given to ${to.name}`, [
      { field: "loginEmail", label: "Login email", from: from.email, to: null, hidden: false },
    ]);
    await hrEvent(tx, toId, me.id, "login", `Login email taken over from ${from.name}`, [
      { field: "loginEmail", label: "Login email", from: to.email, to: email, hidden: false },
    ]);
    return { loginEmail: email, to: to.name };
  });
}

/** HR changes the email a person signs in with or gives them a new password (typed by HR). Their
 *  open sessions end when the password changes. */
export async function setLogin(
  db: Database,
  me: Me,
  personId: number,
  input: HrLoginInput,
): Promise<{ loginEmail: string | null }> {
  allow(me, LOGIN_ROLES, "change logins");
  const changeEmail = input.email !== undefined && input.email !== null;
  const changePassword =
    input.password !== undefined && input.password !== null && input.password !== "";
  if (!changeEmail && !changePassword)
    throw new Refusal(400, "invalid", "Type the new email or the new password.");
  if (changePassword) allow(me, ACCOUNT_ROLES, "give a new password");
  const password = changePassword ? checkPassword(input.password, await securityPolicy(db)) : null;
  const hash = password ? await hashPassword(password) : null;
  return change(db, async (tx, today) => {
    const [person] = await rows<{ id: number; role: Role; email: string | null }>(
      tx,
      sql`select id::int as id, role, email from person where id = ${personId} and active for update`,
    );
    if (!person) throw new Refusal(404, "not_found", "That person isn't working here any more.");
    if (person.id === me.id)
      throw new Refusal(400, "invalid", "Change your own from your profile.");
    topLoginIsAdmins(me, person.role);
    let email = person.email;
    if (changeEmail) {
      const [seat] = await rows<{ id: number }>(
        tx,
        sql`select h.seat_id::int as id from seat_holder h where h.person_id = ${personId} and h.kind = 'holder'
          and (h.ends_on is null or h.ends_on >= ${today}::date) order by h.starts_on, h.id limit 1`,
      );
      email = await checkLoginEmail(tx, input.email, personId, seat?.id ?? null);
      await tx.execute(sql`update person set email = ${email} where id = ${personId}`);
      if (email !== person.email)
        await hrEvent(tx, personId, me.id, "login", "Login email changed", [
          { field: "loginEmail", label: "Login email", from: person.email, to: email, hidden: false },
        ]);
    }
    if (hash) {
      await tx.execute(
        sql`update person set password_hash = ${hash}, must_change_password = true, password_pending = false,
            failed_logins = 0, locked_until = null where id = ${personId}`,
      );
      await tx.execute(
        sql`delete from session where (person_id = ${personId} and viewed_by is null) or viewed_by = ${personId}`,
      );
      await accountEvent(tx, personId, me.id, "password_given");
      await hrEvent(tx, personId, me.id, "login", "One-time password given");
    }
    return { loginEmail: email };
  });
}

/** The record's own fields (the name is the person's; Reports To has its own table). */
type RecordField = Exclude<keyof HrRecordInput, "firstName" | "middleName" | "lastName" | "reportsTo">;
const RECORD_COLUMNS: Record<RecordField, string> = {
  company: "company",
  employeeCode: "employee_code",
  classification: "classification",
  position: "position",
  department: "department",
  hireDate: "hire_date",
  regularizedOn: "regularized_on",
  trainingDate: "training_date",
  newDesignation: "new_designation",
  positionCategory: "position_category",
  contractStatus: "contract_status",
  jobDescriptionStatus: "job_description_status",
  companyRulesStatus: "company_rules_status",
  leftOn: "left_on",
  leftReason: "left_reason",
  mobile: "mobile",
  contactNumber: "contact_number",
  zohoEmail: "zoho_email",
  workEmail: "work_email",
  personalEmail: "personal_email",
  birthDate: "birth_date",
  address: "address",
  currentAddress: "current_address",
  emergencyName: "emergency_name",
  emergencyPhone: "emergency_phone",
  emergencyRelation: "emergency_relation",
  gender: "gender",
  civilStatus: "civil_status",
  citizenship: "citizenship",
  spouseName: "spouse_name",
  fatherName: "father_name",
  motherName: "mother_name",
  education: "education",
  school: "school",
  course: "course",
  workArrangement: "work_arrangement",
  workTown: "work_town",
  workProvince: "work_province",
  companyPhone: "company_phone",
  issuedEquipment: "issued_equipment",
  jobDescription: "job_description",
  salary: "salary",
  allowance: "allowance",
  bankName: "bank_name",
  bankAccount: "bank_account",
  sss: "sss",
  philhealth: "philhealth",
  pagibig: "pagibig",
  tin: "tin",
  noSss: "no_sss",
  noPhilhealth: "no_philhealth",
  noPagibig: "no_pagibig",
  noTax: "no_tax",
};
const DATE_FIELDS = new Set(["hireDate", "regularizedOn", "birthDate", "trainingDate", "leftOn"]);
/** Email boxes that hold up to three addresses, "first / second / third" (the HR Portal's). */
const EMAIL_BOXES = new Set(["zohoEmail", "workEmail", "personalEmail"]);
const EMAILS_MAX = 3;
/** The fields only a person who left has (the HR Portal's Separation card). */
const LEFT_FIELDS = new Set(["leftOn", "leftReason"]);
/** Reports To: a supervisor and up to four more approvers. */
export const APPROVERS_MAX = 5;
/** Fields with a fixed set of answers. */
const CHOICES: Partial<Record<RecordField, string[]>> = {
  gender: ["female", "male", "other"],
  contractStatus: ["done", "pending"],
  jobDescriptionStatus: ["done", "pending"],
  companyRulesStatus: ["done", "pending"],
  civilStatus: ["single", "married", "widowed", "separated"],
  workArrangement: ["office", "field", "hybrid", "remote"],
};
/** The long ones: what HR may write, at most. */
const TEXT_LIMIT: Partial<Record<RecordField, number>> = {
  issuedEquipment: 500,
  jobDescription: 2000,
};
/** The HR Portal's must-haves: a record is saved with its employee ID, first and last name. */
const REQUIRED: Partial<Record<keyof HrRecordInput, string>> = {
  employeeCode: "Type the employee ID.",
  firstName: "Type the first name.",
  lastName: "Type the last name.",
};

/** A position is one of HR's list (Positions): a typo never becomes a new job title. */
async function refuseUnknownPosition(db: Runner, position: string): Promise<void> {
  const name = position.toLowerCase();
  // On the list; or a seat's title in the company tree that HR hasn't archived.
  const [known] = await rows<{ ok: number }>(
    db,
    sql`select 1 as ok where exists (select 1 from hr_position where lower(name) = ${name} and archived_at is null)
      or (exists (select 1 from seat where lower(title) = ${name})
        and not exists (select 1 from hr_position where lower(name) = ${name}))`,
  );
  if (!known)
    throw new Refusal(400, "invalid", `"${position}" isn't on HR's list of positions. Add it in Positions first.`, "position");
}

/** HR changes a record: only the fields sent. */
export async function updateRecord(
  db: Database,
  me: Me,
  personId: number,
  input: HrRecordInput,
): Promise<{ payWaiting: boolean }> {
  allow(me, HR_WRITE_ROLES, "change people's records");
  // The salary and the allowance wait for the CEO's yes (1 Dec, hr/approvals.ts).
  const pay: { salary?: number | null; allowance?: number | null } = {};
  await ensureRecords(db);
  // The work town is one of the CRM's town list, sent with its province (or both cleared).
  if ("workTown" in input || "workProvince" in input) {
    const town = text(input.workTown);
    const province = text(input.workProvince);
    if (town || province) {
      const place = town && province ? townOnList(town, province) : null;
      if (!place) throw new Refusal(400, "invalid", "Pick the work town from the list.", "workTown");
      input = { ...input, workTown: place.town, workProvince: place.province };
    } else input = { ...input, workTown: null, workProvince: null };
  }
  for (const [key, words] of Object.entries(REQUIRED) as [keyof HrRecordInput, string][])
    if (key in input && !text(input[key] as string | null | undefined)) throw new Refusal(400, "invalid", words, key);
  // The name in parts, as the profile keeps it; the name shown everywhere follows.
  const naming = "firstName" in input || "lastName" in input || "middleName" in input;
  const nameParts = naming
    ? {
        first: namePart(input.firstName, "firstName", "first name"),
        middle: namePart(input.middleName, "middleName", "middle name"),
        last: namePart(input.lastName, "lastName", "last name"),
      }
    : null;
  if (nameParts && !nameParts.first) throw new Refusal(400, "invalid", REQUIRED.firstName as string, "firstName");
  if (nameParts && !nameParts.last) throw new Refusal(400, "invalid", REQUIRED.lastName as string, "lastName");
  const approvers = "reportsTo" in input ? [...(input.reportsTo ?? [])] : null;
  if (approvers) {
    if (approvers.length > APPROVERS_MAX)
      throw new Refusal(400, "invalid", `Reports To holds up to ${APPROVERS_MAX} people.`, "reportsTo");
    if (new Set(approvers).size !== approvers.length)
      throw new Refusal(400, "invalid", "Each person in Reports To must be different.", "reportsTo");
    if (approvers.includes(personId))
      throw new Refusal(400, "invalid", "Nobody reports to themselves.", "reportsTo");
  }
  const sets: SQL[] = [];
  // What the record becomes, for HR's trail.
  const after: Record<string, string | number | boolean | null> = {};
  for (const [key, column] of Object.entries(RECORD_COLUMNS) as [RecordField, string][]) {
    if (!(key in input)) continue;
    let value = input[key] as string | number | boolean | null | undefined;
    if (typeof value === "string") value = value.trim() || null;
    if (value === undefined) value = null;
    if (EMAIL_BOXES.has(key) && value !== null) {
      const list = String(value)
        .split("/")
        .map((one) => one.trim().toLowerCase())
        .filter(Boolean);
      if (list.length > EMAILS_MAX)
        throw new Refusal(400, "invalid", `Up to ${EMAILS_MAX} email addresses here.`, key);
      if (list.some((one) => !EMAIL.test(one)))
        throw new Refusal(400, "invalid", "Type each email like name@gmail.com.", key);
      value = list.join(" / ") || null;
    }
    if (key.startsWith("no")) {
      if (typeof value !== "boolean")
        throw new Refusal(400, "invalid", "Tick it or leave it.", key);
      sets.push(sql`${sql.raw(column)} = ${value}`);
      after[key] = value;
      continue;
    }
    if (key === "company" && !COMPANIES.includes(value as Company))
      throw new Refusal(400, "invalid", "Pick the company.", key);
    if (key === "classification" && !CLASSES.includes(value as Classification))
      throw new Refusal(400, "invalid", "Pick how they are employed.", key);
    if (key === "hireDate" && !value) throw new Refusal(400, "invalid", "Pick the hire date.", key);
    const choices = CHOICES[key];
    if (choices && value !== null && !choices.includes(String(value)))
      throw new Refusal(400, "invalid", "Pick one from the list.", key);
    if (TEXT_LIMIT[key] && value !== null && String(value).length > (TEXT_LIMIT[key] as number))
      throw new Refusal(400, "invalid", `Keep it under ${TEXT_LIMIT[key]} characters.`, key);
    if (key === "companyPhone" && value !== null && !PHONE.test(String(value)))
      throw new Refusal(400, "invalid", "Type a mobile number, like 0917 555 0101.", key);
    if (DATE_FIELDS.has(key) && value !== null && !DAY.test(String(value)))
      throw new Refusal(400, "invalid", "Pick a day.", key);
    if (
      (key === "mobile" || key === "emergencyPhone") &&
      value !== null &&
      !PHONE.test(String(value))
    )
      throw new Refusal(400, "invalid", "Type a mobile number, like 0917 555 0101.", key);
    if (key === "contactNumber" && value !== null && !PHONE.test(String(value)))
      throw new Refusal(400, "invalid", "Type a phone number, like 0917 555 0101.", key);
    if (key === "leftReason" && value !== null && String(value).length > 200)
      throw new Refusal(400, "invalid", "Keep it under 200 characters.", key);
    if (
      (key === "salary" || key === "allowance") &&
      value !== null &&
      (!Number.isInteger(value) || (value as number) < 0)
    )
      throw new Refusal(400, "invalid", "Type the monthly amount in pesos.", key);
    if (key === "salary" || key === "allowance") {
      pay[key] = value as number | null;
      continue;
    }
    if (key === "employeeCode" && value !== null) value = String(value).toUpperCase();
    after[key] = value;
    sets.push(
      DATE_FIELDS.has(key)
        ? sql`${sql.raw(column)} = ${value}::date`
        : sql`${sql.raw(column)} = ${value}`,
    );
  }
  if (!sets.length && !Object.keys(pay).length && !nameParts && !approvers) return { payWaiting: false };
  return change(db, async (tx) => {
    // The record as it was, each field as the form sends it (dates as YYYY-MM-DD).
    const [found] = await rows<Record<string, string | number | boolean | null> & { company: Company }>(
      tx,
      sql`select ${sql.join(
        // The column and its key both come from RECORD_COLUMNS, a fixed list in this file, never from
        // the request (the code scan's raw-SQL rule asks for that to be said).
        (Object.entries(RECORD_COLUMNS) as [string, string][]).map(([key, column]) =>
          DATE_FIELDS.has(key)
            ? sql`to_char(${sql.raw(column)}, 'YYYY-MM-DD') as ${sql.raw(`"${key}"`)}` // nosemgrep
            : sql`${sql.raw(column)} as ${sql.raw(`"${key}"`)}`, // nosemgrep
        ),
        sql`, `,
      )} from employee where person_id = ${personId} for update`,
    );
    if (!found) throw new Refusal(404, "not_found", "No such person.");
    if ([...LEFT_FIELDS].some((key) => key in input)) {
      const [state] = await rows<{ status: string }>(tx, sql`select status from employee where person_id = ${personId}`);
      if (state?.status !== "left")
        throw new Refusal(400, "invalid", "The reason and last day are for someone marked as left.", "leftReason");
    }
    if (nameParts) {
      const [was] = await rows<{ name: string; first: string | null; middle: string | null; last: string | null; suffix: string | null }>(
        tx,
        sql`select name, first_name as first, middle_name as middle, last_name as last, name_suffix as suffix
          from person where id = ${personId} for update`,
      );
      if (!was) throw new Refusal(404, "not_found", "No such person.");
      const first = nameParts.first as string;
      const last = nameParts.last as string;
      const name = shownName({ first, middle: nameParts.middle, last, suffix: was.suffix });
      if (name !== was.name) {
        // Two taking the same name at the same moment: one after the other (as on the profile).
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('person-name'))`);
        const taken = new Set([folded(name), folded(`${first}${last}${was.suffix ?? ""}`)]);
        const others = await rows<{ name: string; first: string | null; last: string | null; suffix: string | null }>(
          tx,
          sql`select name, first_name as first, last_name as last, name_suffix as suffix from person where id <> ${personId} and active`,
        );
        if (
          others.some(
            (one) =>
              taken.has(folded(one.name)) ||
              (one.first && one.last && taken.has(folded(`${one.first}${one.last}${one.suffix ?? ""}`))),
          )
        )
          throw new Refusal(409, "name_taken", "Someone at work already has that name.", "lastName");
      }
      await tx.execute(
        sql`update person set name = ${name}, first_name = ${first}, middle_name = ${nameParts.middle}, last_name = ${last}
          where id = ${personId}`,
      );
      Object.assign(found, { firstName: was.first, middleName: was.middle, lastName: was.last });
      Object.assign(after, { firstName: first, middleName: nameParts.middle, lastName: last });
    }
    if (approvers) {
      const ok = approvers.length
        ? await rows<{ id: number; name: string }>(
            tx,
            sql`select id::int as id, name from person
              where id in (${sql.join(
                approvers.map((id) => sql`${id}`),
                sql`, `,
              )}) and active and role not in ('ceo', 'admin')`,
          )
        : [];
      if (ok.length !== approvers.length)
        throw new Refusal(400, "invalid", "Pick people at work for Reports To (not the CEO or the Admin).", "reportsTo");
      const named = new Map(ok.map((one) => [one.id, one.name]));
      const before = await approversOf(tx, personId);
      await tx.execute(sql`delete from hr_approver where person_id = ${personId}`);
      for (const [index, id] of approvers.entries())
        await tx.execute(
          sql`insert into hr_approver (person_id, approver_id, place, set_by) values (${personId}, ${id}, ${index + 1}, ${me.id})`,
        );
      // One list now: the second approver named before is in it, or was taken out.
      await tx.execute(sql`update employee set second_approver_id = null where person_id = ${personId}`);
      found.reportsTo = [...(before.first ? [before.first] : []), ...before.others].map((one) => one.name).join(", ") || null;
      after.reportsTo = approvers.map((id) => named.get(id)).join(", ") || null;
    }
    const position = typeof after.position === "string" ? after.position : null;
    if (position && position !== found.position) await refuseUnknownPosition(tx, position);
    const code = text(input.employeeCode)?.toUpperCase();
    if (code) {
      const [taken] = await rows<{ name: string }>(
        tx,
        sql`select p.name from employee e join person p on p.id = e.person_id
          where e.person_id <> ${personId} and upper(e.employee_code) = ${code}
            and e.company = ${input.company ?? found.company}`,
      );
      if (taken)
        throw new Refusal(409, "taken", `Employee ID ${code} is ${taken.name}'s.`, "employeeCode");
    }
    if (sets.length)
      await tx.execute(
        sql`update employee set ${sql.join(sets, sql`, `)}, updated_at = now(), updated_by = ${me.id}
          where person_id = ${personId}`,
      );
    if ("mobile" in input)
      await tx.execute(sql`update person set phone = ${text(input.mobile)} where id = ${personId}`);
    if ("position" in input && text(input.position))
      await tx.execute(
        sql`update person set title = ${text(input.position)} where id = ${personId}`,
      );
    const changes = changesOf(found, after);
    if (changes.length) await hrEvent(tx, personId, me.id, "record", changeSentence(changes), changes);
    return { payWaiting: Object.keys(pay).length ? await askPayChange(tx, me, personId, pay) : false };
  });
}

/** HR marks someone as left: the login stops, the seat falls vacant, the record is kept. */
/** Someone marked as left is back (a mistake, or rehired): they sign in again once given a
 *  one-time password (the old one and old sessions don't return); they are put in a seat from Teams & people (they show as "no seat"). */
export async function personBack(db: Database, me: Me, personId: number): Promise<void> {
  allow(me, HR_WRITE_ROLES, "bring someone back");
  const changed = await rows<{ name: string }>(
    db,
    sql`update person set active = true, password_pending = true where id = ${personId} and not active returning name`,
  );
  if (!changed.length) throw new Refusal(409, "not_now", "They are at work already.");
  await db.execute(sql`delete from session where person_id = ${personId} or viewed_by = ${personId}`);
  await db.execute(
    sql`update employee set status = 'active', left_on = null, left_reason = null, updated_at = now(), updated_by = ${me.id}
      where person_id = ${personId}`,
  );
  await hrEvent(db, personId, me.id, "back", "Back at work");
}

/** HR moves someone to a vacant seat: a transfer, a promotion, a demotion or a lateral move, from
 *  a day (up to three months ahead), keeping their old seat too or not. The seat decides their
 *  work, team, boss and email ID from that day; what they sold stays with the seat they sold it
 *  from (each order keeps the email ID it was sold as). HR's trail writes the move. */
export async function movePerson(
  db: Database,
  me: Me,
  personId: number,
  input: { seatId: number; kind: MoveKind; startsOn?: string | null; keepOther?: boolean; reason?: string | null },
): Promise<void> {
  allow(me, HR_WRITE_ROLES, "move people");
  if (!clean(input.reason)) throw new Refusal(400, "invalid", "Say why they move.", "reason");
  await fillSeat(
    db,
    me,
    input.seatId,
    { personId, keepOther: input.keepOther, reason: input.reason, startsOn: input.startsOn, moveKind: input.kind },
    HR_WRITE_ROLES,
  );
  // A position HR typed for the old seat would now be wrong: it follows the seat's title again
  // (the old one stays in the trail).
  if (!input.keepOther)
    await db.execute(
      sql`update employee set position = null, updated_at = now(), updated_by = ${me.id} where person_id = ${personId} and position is not null`,
    );
}

export async function markLeft(
  db: Database,
  me: Me,
  personId: number,
  input: { lastDay?: string | null; reason?: string | null },
): Promise<{ vacant: string[] }> {
  if (!clean(input.reason))
    throw new Refusal(400, "invalid", "Say why they left (resigned, end of contract…).", "reason");
  // personLeaves writes HR's trail line (also when the CEO or the Admin marks them in Teams & people).
  return personLeaves(db, me, personId, input, HR_WRITE_ROLES);
}
