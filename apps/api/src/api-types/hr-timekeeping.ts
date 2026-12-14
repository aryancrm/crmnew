// What the API sends and takes: hr timekeeping. All of them are re-exported by ../types.ts.
import type { AttendanceDay, LeaveKind } from "./hr-time";

// ---- HR: the biometric timekeeping workbook (TIMEKEEPING sheet) beside the CRM's attendance. ----

/** What a day's cell held: punches, a code (OFF, OB, A, TRAINING …), nothing, or what can't be read. */
export type BiometricKind = "punch" | "code" | "empty" | "unreadable";

/** One day of the sheet as read (in a preview, nothing is kept yet). */
export type TimekeepingCell = {
  day: string;
  /** The sheet's column. */
  column: string;
  raw: string;
  kind: BiometricKind;
  code: string | null;
  /** "HH:MM". */
  firstIn: string | null;
  lastOut: string | null;
  punches: number;
  /** Why HR must look at it (one punch, a mistyped time, TRAINING …), or null. */
  review: string | null;
};

/** One kept biometric day, with how it stands against the CRM's day. */
export type BiometricDay = TimekeepingCell & {
  id: number;
  importId: number;
  /** What the code means ("Rest day"), when it is one. */
  codeWords: string | null;
  /** Where it disagrees with the CRM's day (over 15 minutes, or one has the day and the other
   *  hasn't), or null. */
  flag: string | null;
  resolution: { kind: "applied" | "dismissed"; by: string; at: string; note: string | null } | null;
};

/** A workbook read but not kept: what would be imported. */
export type TimekeepingPreview = {
  sheet: string;
  from: string;
  to: string;
  fileName: string;
  warnings: string[];
  people: {
    row: number;
    deviceId: string;
    name: string;
    employeeCode: string | null;
    /** Who they are in the CRM: by the device ID HR set, or by the employee ID. Only these import. */
    match: { how: "device" | "employee_id"; personId: number; name: string } | null;
    /** A name that looks like someone's: HR confirms it ("This is …") before it imports. */
    suggestion: { personId: number; name: string } | null;
    /** Why the row can't import even when matched (no device ID, matched twice). */
    problem: string | null;
    days: TimekeepingCell[];
    counts: { punched: number; review: number };
  }[];
  counts: { people: number; matched: number; suggested: number; unmatched: number; days: number; review: number };
  /** Everyone at work, to pick from when the name matches nobody. */
  choices: { id: number; name: string; employeeCode: string | null }[];
};

export type TimekeepingImportLine = {
  id: number;
  from: string;
  to: string;
  sheet: string;
  fileName: string;
  people: number;
  days: number;
  needsReview: number;
  skipped: number;
  madeBy: string;
  madeAt: string;
  /** Re-imported since (its days kept, no longer current). */
  superseded: boolean;
};

/** A day on HR's Needs review list: what the sheet says, what the CRM has. */
export type TimekeepingReviewLine = {
  person: { id: number; name: string };
  biometric: BiometricDay;
  crm: { timeIn: string | null; timeOut: string | null; inFrom: AttendanceDay["inFrom"] } | null;
};

/** HR's Timekeeping page. */
export type TimekeepingPage = {
  imports: TimekeepingImportLine[];
  devices: { id: number; deviceId: string; person: { id: number; name: string }; nameOnSheet: string | null; setBy: string; setAt: string }[];
  /** The days the review covers (the latest import's, unless asked). */
  range: { from: string; to: string } | null;
  review: TimekeepingReviewLine[];
  can: { upload: boolean };
};

/** HR's work schedules (shifts): each with how many people at work are on it. */
export type HrSchedules = {
  schedules: {
    id: number;
    name: string;
    /** 0 Sunday … 6 Saturday. */
    days: number[];
    /** "HH:MM". */
    start: string;
    end: string;
    graceMinutes: number;
    breakMinutes: number;
    isDefault: boolean;
    archived: boolean;
    people: number;
  }[];
  can: { change: boolean };
};

/** A holiday on HR's Holidays page: national, or local to a province (town null) or one town. */
export type HolidayRow = {
  id: number;
  scope: "national" | "local";
  day: string;
  name: string;
  kind: "regular" | "special";
  province: string | null;
  town: string | null;
  proclamation: string | null;
  /** Who added it (null: the yearly list or the 2026 proclamations). */
  madeBy: string | null;
  archived: { by: string | null; at: string; note: string | null } | null;
};

export type HolidayYear = {
  year: number;
  province: string | null;
  town: string | null;
  holidays: HolidayRow[];
  can: { change: boolean };
};

export type HolidayInput = {
  day: string;
  name: string;
  kind: "regular" | "special";
  /** None: a national holiday. */
  province?: string | null;
  /** None with a province: the whole province. */
  town?: string | null;
};

export type ScheduleInput = {
  name: string;
  days: number[];
  start: string;
  end: string;
  graceMinutes?: number | null;
  breakMinutes?: number | null;
};

/** The CEO's (and HR's, a team lead's for the team) attendance report over chosen days: who
 *  worked how long, who less, late, absent and on leave. Read only. */
export type AttendanceReport = {
  from: string;
  to: string;
  people: {
    personId: number;
    name: string;
    title: string | null;
    team: string | null;
    workDays: number;
    present: number;
    absent: number;
    leaveDays: number;
    leave: Partial<Record<LeaveKind, number>>;
    workedMinutes: number;
    /** Hours on a day they came in, on average. */
    averageMinutes: number;
    /** What their working days ask for (leave days off), to compare with workedMinutes. */
    expectedMinutes: number;
    lateDays: number;
    lateMinutes: number;
    undertimeMinutes: number;
    afterHoursMinutes: number;
    /** Approved overtime, and days of official business or work from home. */
    overtimeMinutes: number;
    formDays: number;
  }[];
  totals: {
    people: number;
    workDays: number;
    present: number;
    absent: number;
    leaveDays: number;
    workedMinutes: number;
    expectedMinutes: number;
    lateDays: number;
    lateMinutes: number;
    overtimeMinutes: number;
  };
};

/** A person's own day, for the top bar's Start / End my day. */
export type MyDay = {
  today: AttendanceDay;
  schedule: { start: string; end: string };
};
