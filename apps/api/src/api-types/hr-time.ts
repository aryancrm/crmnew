// What the API sends and takes: hr time. All of them are re-exported by ../types.ts.
import type { WorkSchedule } from "../hr/work-time";
import type { Role } from "../people/roles";
import type { LeaveStatus, OtType } from "./hr-leave";
import type { BiometricDay } from "./hr-timekeeping";

export type AttendanceDay = {
  day: string;
  /** work: a working day; rest: off the schedule; holiday: the company's holiday; before:
   *  before the person joined. */
  kind: "work" | "rest" | "holiday" | "before";
  holiday: string | null;
  timeIn: string | null;
  timeOut: string | null;
  /** Where time out came from: their button, the last thing they did, HR. */
  outFrom: "button" | "last_seen" | "field" | "hr" | "request" | "biometric" | null;
  inFrom: "sign_in" | "button" | "field" | "hr" | "request" | "biometric" | null;
  /** Still working (today, not ended). */
  working: boolean;
  workedMinutes: number;
  lateMinutes: number;
  undertimeMinutes: number;
  afterHoursMinutes: number;
  /** A working day gone by with no time in and no leave. */
  absent: boolean;
  /** Leave HR recorded for this working day (a half day leaves the other half to work). */
  leave: LeaveKind | null;
  halfDay: boolean;
  /** A leave day past the credits, without pay on a paid leave (14 Dec 2026). */
  unpaidLeave?: boolean;
  /** An approved form: official business or work from home (the day counts as worked). */
  form: "ob" | "wfh" | null;
  /** Approved overtime that day (an overtime form), in minutes. */
  overtimeMinutes: number;
  /** Each approved overtime form that day: its type (null on rows from before types), minutes
   *  and the night part of them (10 PM to 6 AM). */
  overtime?: { type: OtType | null; minutes: number; nightMinutes: number }[];
  note: string | null;
};

/** Vacation, sick, without pay, maternity / paternity (the HR Portal's kinds), other (HR's). */
export type LeaveKind = "vl" | "sl" | "lwop" | "ml" | "other";

/** One day of a leave (14 Dec 2026, as the HR Portal files them): whole or half, and whether it
 *  goes without pay (days past the credits left, when the person agreed). */
export type LeaveDay = { day: string; half: boolean; unpaid: boolean };

export type LeaveRow = {
  id: number;
  personId: number;
  kind: LeaveKind;
  from: string;
  to: string;
  halfDay: boolean;
  /** Its exact days. */
  dates: LeaveDay[];
  /** Working days it takes (a half day is 0.5). */
  days: number;
  reason: string | null;
  madeBy: string;
  madeAt: string;
};

export type LeaveInput = {
  personId: number;
  kind: LeaveKind;
  from: string;
  to: string;
  halfDay?: boolean;
  reason?: string | null;
};

export type AttendanceToday = {
  day: string;
  holiday: string | null;
  can: { putRight: boolean };
  counts: {
    working: number;
    done: number;
    notIn: number;
    late: number;
    rest: number;
    onLeave: number;
  };
  people: {
    personId: number;
    name: string;
    title: string | null;
    role: Role;
    team: string | null;
    today: AttendanceDay;
    /** This month so far: days worked, hours, late days, absent days. */
    month: { days: number; workedMinutes: number; lateDays: number; absentDays: number };
  }[];
};

export type AttendanceMonth = {
  month: string;
  person: { id: number; name: string; title: string | null };
  schedule: WorkSchedule & { name: string };
  days: AttendanceDay[];
  totals: {
    workDays: number;
    present: number;
    absent: number;
    workedMinutes: number;
    lateMinutes: number;
    undertimeMinutes: number;
    afterHoursMinutes: number;
    leaveDays: number;
  };
  leaves: LeaveRow[];
  /** The person's requests to put a day of this month right. */
  fixes: FixLine[];
  /** The month's days as the biometric timekeeping sheet had them (HR, the CEO and the Admin;
   *  null for anyone else). */
  biometric: BiometricDay[] | null;
  /** putRight: change a day's times; leave: record or cancel leave (HR's work); askFix: the
   *  person asks for one of their own days to be put right; biometric: use the biometric times
   *  for a day or dismiss its flag. */
  can: { putRight: boolean; leave: boolean; askFix: boolean; biometric: boolean };
};

/** A request to put a day of one's own attendance right (a missed time in or out, a wrong time). */
export type FixLine = {
  id: number;
  person: { id: number; name: string; team: string | null };
  day: string;
  /** "HH:MM", Manila time. */
  timeIn: string;
  timeOut: string | null;
  reason: string;
  status: Exclude<LeaveStatus, "revoked">;
  approver: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  madeAt: string;
  canDecide: boolean;
  canCancel: boolean;
};

export type FixList = {
  lines: FixLine[];
  counts: { waiting: number; asked: number; approved: number; refused: number; cancelled: number };
};

export type FixInput = { day: string; timeIn: string; timeOut?: string | null; reason: string };
