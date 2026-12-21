// What the API sends and takes: payroll. All of them are re-exported by ../types.ts.
import type { PayAttendance, PayLine } from "../hr/pay-rules";
import type { Company } from "./hr-people";

/** One person's payslip for one month: worked out from their DTR while the month is a draft,
 *  frozen once HR releases it. */
export type Payslip = {
  /** "2026-11": the 1st to the month's last day. */
  month: string;
  person: {
    id: number;
    name: string;
    employeeCode: string | null;
    company: Company;
    position: string | null;
    department: string | null;
  };
  monthlySalary: number;
  monthlyAllowance: number;
  dailyRate: number;
  hourlyRate: number;
  attendance: PayAttendance;
  earnings: PayLine[];
  /** Time not worked, off the basic pay. */
  less: PayLine[];
  gross: number;
  /** What SSS was reckoned on: gross less earnings that aren't taxable. */
  sssBase: number;
  taxable: number;
  /** SSS, PhilHealth, Pag-IBIG, withholding tax, then HR's own deductions. */
  deductions: PayLine[];
  totalDeductions: number;
  net: number;
  /** Shown for information, nothing added or taken: night differential (not paid), local
   *  holidays. Missing on slips released before them. */
  notes?: { key: string; label: string; detail: string }[];
  /** The company's shares, beside the slip. */
  employer: { sss: number; philhealth: number; pagibig: number; total: number } | null;
  /** Where the pay goes. */
  bank: { name: string | null; account: string | null } | null;
};

export type PayPeriod = {
  key: string;
  label: string;
  from: string;
  to: string;
  payDay: string;
  /** running: the month hasn't ended; ready: ended, not released; released: payslips out. */
  status: "running" | "ready" | "released";
  released: { by: string; at: string } | null;
};

export type PayrollList = {
  periods: (PayPeriod & { people: number | null; gross: number | null; net: number | null })[];
};

export type PayrollMonth = PayPeriod & {
  slips: Payslip[];
  /** People employed in the month with no salary on their record: not paid until HR adds it. */
  noSalary: { id: number; name: string; position: string | null }[];
  totals: {
    people: number;
    gross: number;
    deductions: number;
    tax: number;
    net: number;
    employer: number;
    byCompany: { company: Company; people: number; net: number }[];
  };
  /** adjust: add or take off lines; release: freeze the payslips (with why not, when not). */
  can: { adjust: boolean; release: boolean };
  whyNotRelease: string | null;
  /** Sent to the CEO, waiting for the yes that releases it (1 Dec). */
  withCeo: { id: number; askedBy: string; askedAt: string } | null;
  before: string;
  after: string | null;
};

/** What a payroll register's column may hold: who (employee ID, name) and the figures compared. */
export type RegisterField =
  | "code"
  | "name"
  | "basic"
  | "ot"
  | "gross"
  | "deductions"
  | "sss"
  | "philhealth"
  | "pagibig"
  | "tax"
  | "net";
export type RegisterFigure = Exclude<RegisterField, "code" | "name">;

/** Which heading of HR's register holds what: HR maps it once, it is used again. */
export type RegisterMapping = {
  sheet: string;
  /** The row the headings are on (as Excel numbers it). */
  headerRow: number;
  columns: Partial<Record<RegisterField, string | null>>;
};

export type RegisterCompare = {
  id: number;
  at: string;
  by: string;
  /** What the CRM's side was: the released payslips, or the draft as it stood. */
  crmStatus: "released" | "draft";
  /** Figures that differ by ₱0.01 or more, people on one side only and names to confirm. */
  differences: number;
  fields: RegisterFigure[];
  rows: {
    row: number;
    personId: number;
    name: string;
    hrName: string | null;
    code: string | null;
    match: "code" | "name";
    figures: { field: RegisterFigure; crm: number; hr: number | null; diff: number | null }[];
    differs: boolean;
  }[];
  /** Rows whose name is exactly a person's, waiting for HR to say it is them. */
  toConfirm: { row: number; hrName: string; code: string | null; personId: number; name: string }[];
  onlyHr: { row: number; hrName: string | null; code: string | null }[];
  onlyCrm: { personId: number; name: string; code: string | null }[];
};

export type PayRegisterPage = {
  month: string;
  registers: { id: number; fileName: string; by: string; at: string }[];
  current: {
    id: number;
    fileName: string;
    by: string;
    at: string;
    /** Each sheet's first rows, to pick the headings' row and map them. */
    sheets: { name: string; rows: { number: number; cells: string[] }[]; guessedRow: number }[];
    /** The mapping in force (the newest HR made), and whether it fits this file. */
    mapping: RegisterMapping | null;
    fits: boolean;
    compare: RegisterCompare | null;
  } | null;
  people: { id: number; name: string; code: string | null }[];
  can: { upload: boolean };
};

export type PayAdjustmentInput = {
  personId: number;
  label: string;
  kind: "earning" | "deduction";
  taxable?: boolean;
  amount: number;
  note?: string | null;
};

export type MyPayslips = {
  slips: { month: string; label: string; payDay: string; gross: number; net: number }[];
};

export type PayRuleRow = {
  kind: "sss" | "philhealth" | "pagibig" | "tax";
  startsOn: string;
  source: string | null;
  rule: unknown;
};

/** Why an order paid in advance has no proof of payment yet. */
export type NoProofReason = "on_terms" | "payment_to_follow" | "paid_no_slip" | "other";

/** Orders a Finance person confirmed, over chosen days. */
export type MyConfirmations = {
  from: string;
  to: string;
  rows: {
    id: number;
    code: string;
    customer: string;
    total: number;
    at: string;
    status: string;
    statusLabel: string;
  }[];
  total: number;
};
