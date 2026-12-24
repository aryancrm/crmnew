// What the API sends and takes: hr leave. All of them are re-exported by ../types.ts.
import type { VisitStatus } from "./field";
import type { Classification, Company } from "./hr-people";
import type { LeaveDay, LeaveKind } from "./hr-time";

// ---- HR: leave asked for by people, decided by whom they report to (HR when none). ----

export type LeaveStatus = "asked" | "approved" | "refused" | "cancelled" | "revoked";

export type LeaveBalance = {
  /** The year's days: the opening days plus HR's adjustments (never below nothing). */
  allotted: number;
  /** Days a year by the rule (regular employees: 10 VL and 10 SL; others none). */
  opening: number;
  /** HR's adjustments this year, added up (+ or -, half days). */
  adjusted: number;
  used: number;
  /** Asked for and not decided yet. */
  asked: number;
  left: number;
};

export type LeaveLine = {
  id: number;
  person: { id: number; name: string; team: string | null };
  kind: LeaveKind;
  from: string;
  to: string;
  halfDay: boolean;
  /** Its exact days, each whole or half; and the working days of them without pay. */
  dates: LeaveDay[];
  days: number;
  unpaidDays: number;
  reason: string | null;
  status: LeaveStatus;
  /** Who decides it while asked (null: HR). */
  approver: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  madeBy: string;
  madeAt: string;
  /** Its first paper (a medical certificate), opened at /api/hr/leave/:id/file: the one older
   *  rows kept on the leave, else the first of `files`. */
  file: { name: string; mime: string } | null;
  /** Proof files (up to five), opened at /api/hr/leave/:id/files/:fileId. */
  files: { id: number; name: string; mime: string }[];
  /** A second approver named on the person's record: also decides; the first to decide wins. */
  secondApprover: string | null;
  revokedBy: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  canDecide: boolean;
  canCancel: boolean;
  /** Approved leave the person takes back before it starts (HR any): kept, days come back. */
  canRevoke: boolean;
  /** The printout (/hr/print/leave/:id) opens: approved, and this person may read it. */
  canPrint: boolean;
};

/** One of HR's adjustments to a person's credits (a ledger line, never changed). */
export type LeaveCreditLine = {
  id: number;
  year: number;
  kind: "vl" | "sl";
  /** + adds, - takes off; half days allowed. */
  days: number;
  reason: string;
  by: string;
  at: string;
  /** The line this one reverses, and the line that reversed this one. */
  reverses: number | null;
  reversedBy: number | null;
};

/** A person's credits for a year as HR reads them: the ledger for VL and SL and HR's lines. */
export type LeaveCredits = {
  personId: number;
  name: string;
  year: number;
  classification: Classification;
  vl: LeaveBalance;
  sl: LeaveBalance;
  lines: LeaveCreditLine[];
  secondApprover: { id: number; name: string } | null;
  /** adjust: add or reverse a line, and name the second approver (HR and the Admin). */
  can: { adjust: boolean };
  /** Whom HR may name as the second approver (when it may). */
  approvers: { id: number; name: string }[];
};

/** Year-end: each person's unused vacation leave and the half of it that converts to pay, at
 *  their day rate (centavos). A report for HR: the CRM doesn't pay it (PLAN 12.16). */
export type VlConversion = {
  year: number;
  people: {
    personId: number;
    name: string;
    total: number;
    used: number;
    unused: number;
    convertDays: number;
    perDay: number | null;
    amount: number | null;
  }[];
  totals: { convertDays: number; amount: number };
};

/** A person's own leave: what is left this year, what they asked for, and whom they ask. */
export type MyLeave = {
  year: number;
  classification: Classification;
  balances: { vl: LeaveBalance; sl: LeaveBalance; lwop: { used: number; asked: number } };
  approver: string;
  secondApprover: string | null;
  /** HR's adjustments to this year's credits. */
  credits: LeaveCreditLine[];
  /** Whom the request goes to first: their job title too (null for HR). */
  approverTitle: string | null;
  /** The rules the ask form keeps (vacation notice, proof for sick leave, files), and the days the
   *  calendar offers: from `earliest` (a month back) to `latest` (six months ahead). */
  rules: {
    vlNoticeDays: number;
    earliestVl: string;
    slProofFromDays: number;
    filesMax: number;
    earliest: string;
    latest: string;
  };
  /** For the calendar: the weekdays the person works (0 Sunday … 6 Saturday) and their holidays. */
  workDays: number[];
  holidays: { day: string; name: string }[];
  lines: LeaveLine[];
};

/** Leave for HR (everyone), a team lead (the team) and the CEO (everyone, to read). */
export type LeaveList = {
  lines: LeaveLine[];
  counts: {
    waiting: number;
    asked: number;
    approved: number;
    refused: number;
    cancelled: number;
    revoked: number;
  };
  /** Lines this person decides (their team's, all for HR). */
  mine: number;
};

/** Visits by day over a month: one person's (each visit), or a team's (counts, and who is out). */
export type FieldCalendar = {
  month: string;
  today: string;
  /** The person shown; null for the whole team (a team lead's, everyone for the CEO). */
  person: { id: number; name: string } | null;
  /** Whom this viewer may pick (a MedRep only themselves). */
  people: { id: number; name: string; team: string | null }[];
  days: {
    day: string;
    work: boolean;
    holiday: string | null;
    planned: number;
    done: number;
    skipped: number;
    /** On leave that day: the person's kind, or (whole team) how many people. */
    leave: LeaveKind | null;
    away: number;
    visits: {
      id: number;
      personId: number;
      personName: string;
      customer: string;
      kind: string;
      status: VisitStatus;
      at: string | null;
    }[];
  }[];
};

/** Where the field people are now: their phone's last place while their day runs. */
export type LivePeople = {
  people: {
    personId: number;
    name: string;
    team: string | null;
    place: string | null;
    at: string | null;
    accuracyM: number | null;
    /** Their working day is running (started, not ended). */
    working: boolean;
    /** The customer they checked in at and haven't reported yet. */
    atVisit: string | null;
  }[];
};

/** Official business, work from home, overtime, the daily accomplishment report (eod), the
 *  incident report. */
export type FormKind = "ob" | "wfh" | "ot" | "eod" | "incident";
/** A form may also be returned to the person to fix (they send it again or revoke it). */
export type FormStatus = LeaveStatus | "returned";
/** The kinds of day overtime is filed on; broken is broken time. */
export type OtType =
  | "regular"
  | "rest"
  | "legal"
  | "special"
  | "rest_legal"
  | "rest_special"
  | "broken";
export type EodActivity = {
  timeIn: string;
  timeOut: string;
  location: string | null;
  details: string;
  deadline: string | null;
  remarks: string | null;
};
export type IncidentType =
  | "Safety / Accident"
  | "Misconduct"
  | "Property Damage"
  | "Security"
  | "Other";
export type IncidentDetails = {
  time: string;
  location: string;
  type: IncidentType;
  otherText: string | null;
  persons: string;
  action: string;
};
/** One stop of an official business's itinerary (the HR Portal's Step 2 · Itinerary). */
export type ObStop = {
  from: string | null;
  to: string;
  purpose: string;
  departure: string;
  return: string | null;
};
/** An official business: its stops, and whether it takes the whole day or half of it. */
export type ObDetails = { stops: ObStop[]; dayWeight: 1 | 0.5 };
/** What official business, work from home, the daily accomplishment report and the incident
 *  report carry (work from home and the daily report: activities). */
export type FormDetails = { activities: EodActivity[] } | IncidentDetails | ObDetails;

export type FormLine = {
  id: number;
  person: { id: number; name: string; team: string | null };
  kind: FormKind;
  day: string;
  /** "HH:MM" (official business and overtime). */
  from: string | null;
  to: string | null;
  /** Overtime: the minutes that count (the overtime rules); else from–to. */
  minutes: number;
  /** Overtime: its type, and the night differential part of the minutes (10 PM to 6 AM). */
  otType: OtType | null;
  nightMinutes: number;
  place: string | null;
  /** The reason; the daily report's purpose; the incident's description. */
  reason: string;
  details: FormDetails | null;
  status: FormStatus;
  approver: string | null;
  /** The others in Reports To it went to too, by name; the first to decide closes it. */
  secondApprover: string | null;
  /** Head Requisition: the lead who filed this overtime for the person (straight to HR). */
  headBy: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  returnNote: string | null;
  revoked: { by: string; at: string; from: string; stage: "approver" | "hr" } | null;
  canDecide: boolean;
  canCancel: boolean;
  /** Taken back (kept as revoked) before it is decided, or once returned. */
  canRevoke: boolean;
  /** HR sends it back to the person to fix. */
  canReturn: boolean;
  /** The person sends a returned form again, fixed. */
  canResend: boolean;
  canPrint: boolean;
};

export type FormList = {
  lines: FormLine[];
  counts: {
    waiting: number;
    asked: number;
    approved: number;
    refused: number;
    cancelled: number;
    returned: number;
    revoked: number;
  };
};

export type FormInput = {
  kind: FormKind;
  day: string;
  from?: string | null;
  to?: string | null;
  place?: string | null;
  reason: string;
  /** Overtime: the kind of day (else the day's own kind). */
  otType?: OtType | null;
  /** Head Requisition: overtime a team lead or manager files for someone under them. */
  forPersonId?: number | null;
  /** Official business: its itinerary (1 to 15 stops) and whole (1) or half (0.5) day. */
  stops?: (Omit<ObStop, "from" | "return"> & { from?: string | null; return?: string | null })[] | null;
  dayWeight?: number | null;
  /** Work from home and the daily report: the activities. */
  activities?:
    | (Pick<EodActivity, "timeIn" | "timeOut" | "details"> & {
        location?: string | null;
        deadline?: string | null;
        remarks?: string | null;
      })[]
    | null;
  /** The incident report's fields. */
  incident?: (Omit<IncidentDetails, "otherText"> & { otherText?: string | null }) | null;
};

/** Everything waiting for this person's decision under Leave & forms, by kind. */
/** Vacant seats (HR-PLAN, moves and vacant seats): the lead's in their boxes, everyone's for HR,
 *  the CEO and the Admin. */
export type VacantSeats = {
  today: string;
  /** Days vacant with nobody covering before the lead is reminded, and before the head and HR. */
  leadDays: number;
  upDays: number;
  seats: {
    seatId: number;
    title: string;
    team: string;
    area: string | null;
    /** The seat's email ID (handed to whoever sits there next). */
    login: string | null;
    /** The first day it has been empty, and how many days that is. */
    since: string;
    days: number;
    /** The team lead it waits with. */
    lead: string | null;
    /** A lead's own seat: never covered by someone else; its people report to the lead above. */
    leads: boolean;
    cover: { holdingId: number; personId: number; name: string; until: string | null } | null;
    /** A joiner or a move already planned into it. */
    promised: { name: string; startsOn: string } | null;
    customers: number;
    open: number;
    /** This month: the seat's quota (stays on the seat), sold from it, and of that sold covering. */
    quota: number | null;
    sold: number;
    soldCovering: number;
    /** "lead": past the lead's days with nobody covering; "up": past the head's and HR's. */
    alert: "none" | "lead" | "up";
  }[];
  /** Whom this person may give a cover to: their own people (a lead), anyone with a seat (HR). */
  people: { id: number; name: string; seat: string; unitId: number }[];
  can: { cover: boolean };
};

export type HrQueue = {
  leave: number;
  forms: number;
  fixes: number;
  total: number;
  /** HR, the Admin: of those, the ones routed to HR itself (nobody else decides them first). */
  atHr: { leave: number; forms: number; fixes: number; total: number } | null;
};

/** A person's own drawn signature (a PNG data URL), shown on printouts once they sign. */
export type MySignature = { signature: { id: number; at: string; image: string } | null };

/** A printable leave or form: what the paper form carries, and who signed (each box filled only
 *  once that person signed or decided). */
export type Printout = {
  kind: "leave" | FormKind;
  title: string;
  company: string;
  /** Its number on paper (LV-000123, OT-000045). */
  code: string;
  /** The employer's letterhead: its registered name and details. */
  letterhead: Letterhead;
  person: {
    name: string;
    employeeCode: string | null;
    position: string | null;
    department: string | null;
  };
  filedOn: string;
  status: string;
  /** Label and value pairs, in the paper form's order. */
  fields: { label: string; value: string }[];
  /** A table (the daily report's activities). */
  table: { head: string[]; rows: string[][] } | null;
  signers: {
    box: string;
    name: string | null;
    at: string | null;
    /** The signature as a data URL, or null (not signed yet, or no signature drawn). */
    image: string | null;
  }[];
};

/** A company's letterhead on HR's papers: the registered name (companies.ts) and the details the
 *  Admin keeps in Company details. */
export type Letterhead = {
  code: Company;
  name: string;
  address: string;
  phone: string;
  email: string;
  tin: string;
  footer: string;
};
