// What the API sends and takes: account. All of them are re-exported by ../types.ts.
import type { Me } from "./core";

// ---- A person's own profile (account/profile.ts)

export type ProfilePersonal = {
  firstName: string;
  middleName: string | null;
  lastName: string;
  suffix: string | null;
  /** YYYY-MM-DD. */
  birthDate: string;
};
export type ProfileContact = {
  mobile: string | null;
  personalEmail: string | null;
  address: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  emergencyRelation: string | null;
};
/** An email the person reads besides their sign-in one (migration 0206). */
export type ProfileEmail = { id: number; email: string; label: "personal" | "work" | "other" };
export type Profile = {
  name: string;
  personal: ProfilePersonal;
  /** First and last name and birth date are saved. */
  complete: boolean;
  contact: ProfileContact;
  work: {
    loginId: string | null;
    /** Their sign-in email, and where its emails go when it has no mailbox yet. */
    signInEmail: string | null;
    mailbox: string | null;
    position: string | null;
    team: string | null;
    reportsTo: string | null;
    employeeCode: string | null;
    hireDate: string;
  };
  security: {
    twoStep: { on: boolean; since: string | null; codesLeft: number };
    lastSignIn: string | null;
    otherSessions: number;
    /** `by` is set only when someone else did it. */
    events: { id: number; what: string; detail: string | null; by: string | null; at: string }[];
  };
  /** Other emails they read (personal, another work one). */
  emails: ProfileEmail[];
};
/** The sign-in's answer: in, or the password was right and the code is asked next. */
export type SignInAnswer = { me: Me; twoStep?: undefined } | { twoStep: true; ticket: string; me?: undefined };

// ---- Sign-ups (account/sign-up.ts)

export type SignUpInput = {
  firstName: string;
  middleName?: string | null;
  lastName: string;
  suffix?: string | null;
  email: string;
  phone: string;
  /** What they say they work in: it grants nothing. */
  department: string;
};
export type SignUpRow = {
  id: number;
  name: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  suffix: string | null;
  email: string;
  phone: string;
  department: string;
  departmentLabel: string;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
  emailedAt: string | null;
  emailProblem: string | null;
  account: "waiting" | "expired" | "ready" | "left" | null;
  /** Whose account already has this email. */
  knownAs: string | null;
  /** A colleague of the same name. */
  sameName: string | null;
};
export type SignUpList = { rows: SignUpRow[]; mailFrom: string | null };
/** `link` only when the email didn't go, for the Admin to pass on. */
export type SignUpSent = { email: string; emailed: boolean; problem: string | null; link: string | null };
export type WelcomeInfo = { firstName: string; email: string; seatLogin: string | null; department: string | null };

/** HR's Reassign designation and the Administrator's pending actions (PLAN 52, hr/reassign.ts). */
export type ReassignResult = { seat: string; successor: string | null; pendingActionId: number | null };

export type PendingAction = {
  id: number;
  kind: "transfer_email";
  email: string;
  from: { id: number; name: string } | null;
  to: { id: number; name: string };
  seat: string | null;
  reason: string | null;
  requestedBy: string;
  requestedAt: string;
  doneBy: string | null;
  doneAt: string | null;
};

export type AttentionRow = { id: number; name: string; role: string; email: string | null };

export type Attention = { noEmployeeId: AttentionRow[]; noAccount: AttentionRow[]; sameEmail: AttentionRow[] };
