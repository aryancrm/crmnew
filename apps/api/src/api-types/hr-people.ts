// What the API sends and takes: hr people. All of them are re-exported by ../types.ts.
import type { CompanyCode } from "../companies";
import type { Role } from "../people/roles";

// ---- HR: people and joining. Money is whole centavos (monthly); days "YYYY-MM-DD". ----

/** The company a person works for: one of the group's companies (src/companies.ts). */
export type Company = CompanyCode;
export type Classification = "probationary" | "regular" | "part_time" | "intern";
/** Where a person stands: joining (starts on a later day), working, or left. */
export type PersonStage = "joining" | "active" | "left";
/** Their login: not used yet, used, or switched off (they left). */
export type LoginState = "new" | "ready" | "off";

export type HrPersonRow = {
  personId: number;
  name: string;
  employeeCode: string | null;
  company: Company;
  position: string | null;
  team: string | null;
  role: Role;
  roleLabel: string;
  stage: PersonStage;
  login: LoginState;
  /** The email they sign in with (HR gave it), else their seat's login ID. */
  loginId: string | null;
  hireDate: string;
  classification: Classification;
  /** Fields still missing on their record (address, IDs…): HR's to-do. */
  missing: string[];
};

export type HrPeople = {
  rows: HrPersonRow[];
  counts: { all: number; active: number; joining: number; left: number; missing: number };
  /** add: New joiner (HR's work; the CEO only reads). */
  can: { add: boolean };
};

export type HrPerson = {
  personId: number;
  name: string;
  /** Their current picture's id (My profile), else null. */
  photo: number | null;
  role: Role;
  roleLabel: string;
  stage: PersonStage;
  login: LoginState;
  loginId: string | null;
  lastSignIn: string | null;
  seat: {
    id: number;
    title: string;
    team: string;
    channel: string | null;
    area: string | null;
    boss: string | null;
  } | null;
  /** Every seat they have held, newest first. */
  history: { title: string; team: string; from: string; to: string | null; why: string | null }[];
  /** Reports To (the HR Portal's, 22 Dec 2026): whom their leave and forms go to, in order, the
   *  first to decide closing it. `picked`: HR picked them on the record; else the company chart's
   *  supervisor and the second approver. Empty: their requests go to HR. */
  reportsTo: { people: { id: number; name: string }[]; picked: boolean };
  /** Whom HR may pick in Reports To: everyone at work but the person, the CEO and the Admin. */
  approverChoices: { id: number; name: string }[];
  record: {
    /** Their name in parts (the profile's; a two-word name is split when none was saved). */
    firstName: string;
    middleName: string | null;
    lastName: string;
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
    /** Up to three addresses each, "first / second / third". */
    zohoEmail: string | null;
    workEmail: string | null;
    personalEmail: string | null;
    birthDate: string | null;
    address: string | null;
    currentAddress: string | null;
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
    /** Where they work (the CRM's town list), for their local holidays, with its province. */
    workTown: string | null;
    workProvince: string | null;
    /** The place their local holidays follow: the record, else their seat area's first city. */
    holidayPlace: { town: string | null; province: string; from: "record" | "area" } | null;
    companyPhone: string | null;
    issuedEquipment: string | null;
    jobDescription: string | null;
    /** Pay, bank and government IDs: null for anyone but HR, the CEO, the Admin and the person. */
    salary: number | null;
    allowance: number | null;
    bankName: string | null;
    bankAccount: string | null;
    sss: string | null;
    philhealth: string | null;
    pagibig: string | null;
    tin: string | null;
    /** Schemes they aren't covered by, and no tax (HR, the CEO, the Admin, the person). */
    payExempt: { sss: boolean; philhealth: boolean; pagibig: boolean; tax: boolean } | null;
  };
  missing: string[];
  /** edit: the record; login: the login email and password; leave: mark as left. */
  /** back: marked as left, and can be brought back; schedule: give them another work schedule. */
  can: { edit: boolean; login: boolean; password: boolean; leave: boolean; back: boolean; schedule: boolean };
  /** Their work schedule: one HR gave them (id), or the company's default (id null). */
  schedule: { id: number | null; name: string; start: string; end: string; days: number[] };
  /** Their working life here, newest first: joined, position, department, employment, company,
   *  regularized, pay changed (never the amount), left, back. From HR's trail (since 24 Nov 2026). */
  career: { at: string; what: string }[];
};

export type Gender = "female" | "male" | "other";
/** An onboarding paper (contract, job description, company rules): done or pending. */
export type PaperStatus = "done" | "pending";
export type CivilStatus = "single" | "married" | "widowed" | "separated";
export type WorkArrangement = "office" | "field" | "hybrid" | "remote";
/** The positions a record may say: HR keeps the list (archived ones stay on old records). */
export type HrPositions = {
  positions: { id: number; name: string; people: number; archived: boolean }[];
  can: { change: boolean };
};

/** One field of a record as it was and as it is. `hidden`: pay, bank, a government number or the
 *  birth date: the trail says it changed, never the values (both null). */
export type HrChange = { field: string; label: string; from: string | null; to: string | null; hidden: boolean };
export type HrEventKind =
  | "joined"
  | "record"
  | "login"
  | "left"
  | "back"
  | "paper"
  | "attendance"
  | "leave"
  | "move"
  | "document";
export type HrPaperKind = "contract" | "government_id" | "certificate" | "clearance" | "medical" | "other";
/** A person's papers on their HR record: the ones kept, then the ones taken off (archived). */
export type HrPapers = {
  kinds: { key: HrPaperKind; label: string }[];
  papers: {
    id: number;
    kind: HrPaperKind;
    kindLabel: string;
    title: string;
    expiresOn: string | null;
    /** Expired, or within 30 days of it. */
    expiry: "expired" | "soon" | null;
    fileName: string;
    fileMime: string;
    fileSize: number;
    addedBy: string;
    addedAt: string;
    archived: { at: string; by: string; reason: string } | null;
  }[];
  can: { add: boolean; archive: boolean };
};
/** A person's HR trail, newest first: who did what to their record, and when. */
export type HrHistory = {
  lines: { at: string; by: string; kind: HrEventKind; what: string; changes: HrChange[] }[];
};

export type HrRecordInput = Partial<{
  firstName: string;
  middleName: string | null;
  lastName: string;
  /** Reports To: up to five people, in order (empty: back to the company chart). */
  reportsTo: number[];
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
  /** Not covered by a scheme (a foreign national, Pag-IBIG waived), or not taxed. */
  noSss: boolean;
  noPhilhealth: boolean;
  noPagibig: boolean;
  noTax: boolean;
}>;

/** What HR picks from to add a joiner: the seats nobody holds or is joining. */
export type JoinerForm = {
  today: string;
  seats: { id: number; title: string; team: string; channel: string | null; area: string | null }[];
  /** The accounts the Admin made and nobody holds yet (docs/PLAN.md 34): HR pairs one with the joiner. */
  accounts: { id: number; email: string | null; label: string; madeAt: string }[];
};

/** A new employee, with their login (4 Dec 2026): HR types the email they sign in with; the CRM
 *  makes a one-time password that HR hands over (nothing is sent). */
export type JoinerInput = {
  name: string;
  mobile?: string | null;
  company: Company;
  employeeCode?: string | null;
  seatId: number;
  startsOn: string;
  classification: Classification;
  position?: string | null;
  salary?: number | null;
  allowance?: number | null;
  /** The email they sign in with: a new login is made for it. */
  loginEmail?: string | null;
  /** Instead: an account the Admin made earlier, still nobody's. */
  accountId?: number | null;
};

/** What Add employee gives back: the one-time password is shown once, to hand over. */
export type JoinerMade = { personId: number; loginEmail: string | null; password: string | null };

/** HR changes the email a person signs in with, or gives a new password (both typed by HR). */
export type HrLoginInput = { email?: string | null; password?: string | null };

/** A record's pay, bank and government IDs: sent only after the reader's own password (26 Dec 2026). */
export type HrPersonPay = {
  salary: number | null;
  allowance: number | null;
  bankName: string | null;
  bankAccount: string | null;
  sss: string | null;
  philhealth: string | null;
  pagibig: string | null;
  tin: string | null;
};
