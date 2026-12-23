// What the API sends and takes: core. All of them are re-exported by ../types.ts.
import type { Role } from "../people/roles";
import type { SeatWorks } from "./org";

/** The signed-in person, as every screen needs them. */
/** Each of the desk's people over some days: hours started, given and taken, what they did with
 *  the orders they moved on, how long each took them (working minutes), late, open now. */
export type DeskReport = {
  desk: "management" | "finance" | "dispatch";
  from: string;
  to: string;
  /** The desk's limit in working minutes (Management 4 hours, Finance a working day). */
  limitMinutes: number;
  people: {
    id: number;
    name: string;
    hours: number;
    given: number;
    took: number;
    /** Approved (Management) or let go to Dispatch (Finance); Dispatch's packed and shipped together. */
    done: number;
    /** Dispatch's two steps apart: orders packed, orders shipped (each order once in each). */
    packed: number;
    shipped: number;
    sentBack: number;
    held: number;
    rejected: number;
    medianMinutes: number | null;
    late: number;
    open: number;
  }[];
};

/** One of the desk's people over some days: their figures, what they have now, what they did. */
export type DeskPerson = {
  desk: "management" | "finance" | "dispatch";
  from: string;
  to: string;
  limitMinutes: number;
  person: { id: number; name: string; title: string | null; startedAt: string | null };
  figures: DeskReport["people"][number];
  open: { id: number; code: string; customer: string; total: number; status: string; since: string }[];
  /** Each order they moved on: approved / checked (done), packed or shipped (Dispatch), sent back,
   *  held, rejected. */
  done: {
    id: number;
    code: string;
    customer: string;
    total: number;
    outcome: "done" | "packed" | "shipped" | "sent_back" | "held" | "rejected" | "moved";
    at: string;
    minutes: number;
  }[];
};

/** One unit of a department's team on the portal: its lead seat and its seats by title (no names). */
export type PortalTeamNode = {
  unit: string;
  kind: string;
  lead: { title: string; module: string; filled: boolean } | null;
  members: { title: string; module: string; seats: number; people: number }[];
  children: PortalTeamNode[];
};

/** A department's page on the portal, before signing in: counts and times of the last 30 days. */
export type PortalDepartment = {
  key: string;
  stats: { label: string; value: number | null; unit: "count" | "minutes" | "days"; hint: string }[];
  team: PortalTeamNode | null;
  /** People in the department's seats today. */
  people: number;
  at: string;
};

export type Me = {
  /** The company's extras, switched in our control panel ("pap"); sent with /api/me. Missing: all. */
  features?: string[];
  /** The apps the company doesn't have (PLAN 51), switched off in our control panel; sent with /api/me. */
  appsOff?: string[];
  id: number;
  name: string;
  email: string | null;
  title: string | null;
  role: Role;
  roleLabel: string;
  /** Their seat's own role, when this session works in another role given on top of it (PLAN 45:
   *  a MedRep given Head, in the Heads app, works as Head). */
  seatRole?: Role;
  mustChangePassword: boolean;
  /** The picture shown for them (/api/people/<id>/photo/<photo>), if they put one. */
  photo?: number | null;
  /** Two-step sign-in is on. */
  twoStep?: boolean;
  /** The security policy asks their role to use two-step and it isn't on: nothing else opens until it is. */
  twoStepRequired?: boolean;
  /** On a shared computer (the policy's roles whose sign-in ends with the day): signed out when idle this many minutes. */
  idleMinutes?: number | null;
  /** Their sign-in email has no mailbox yet and they have added no other email: they are asked to. */
  needsEmail?: boolean;
  /** Their channel, and the Division its orders carry (set in the Admin panel). */
  channel: { code: string; name: string; division: string | null } | null;
  area: { id: number; name: string; cities: string[] } | null;
  reportsTo: { name: string; title: string | null } | null;
  /** The channel of the business box their seat sits in on the chart (HOSP for the Hospital
   *  Division, RX for the Prescription Business, B2B for Sales and Marketing…). Telesales inside the
   *  Hospital Division (anesthesia) and inside the Prescription Business (oncology) work differently. */
  business?: string | null;
  /** The Divisions their orders carry: one per seat (its box where it names one: CLIDP, URO, B&B;
   *  else its channel's), the main seat's first. One seat, one Division (Aryan, 19 Nov). */
  divisions?: string[];
  /** A MedRep's seat works from the office (by phone) or in the field (visits), never both
   *  (docs/PLAN.md 29). Null for anyone who isn't a MedRep. */
  works?: SeatWorks | null;
  /** They open Field (PLAN 50): a field MedRep, or a lead or head with field people under them. */
  field?: boolean;
  /** Someone at work reports to them, or names them their second approver: a supervisor whatever
   *  their role, with My Team (Leave Requests, Form Requests) as in the HR Portal. */
  supervises?: boolean;
  /** The CEO or Admin looking as this person (read only), when it is that. */
  viewedBy?: { id: number; name: string; role: string } | null;
  /** The Admin acting through this account after typing its own password again (docs/PLAN.md 34):
   *  when it ends, at the latest (a day), and how long idle ends it. */
  acting?: { since: string; endsBy: string; idleMinutes: number } | null;
  /** The session, for the activity log (the server's own; never a secret). */
  sessionId?: number;
  /** The central sign-in's session this one was opened by (phase E); null for a legacy sign-in. */
  centralSessionId?: string | null;
  /** The department this session was opened for (the sign-in page it was made on). */
  workspace?: string | null;
  /** The apps given on top of their own department (PLAN 45; /api/me only): by App access, or with
   *  a role given on top (its own app). */
  apps?: string[];
  /** Of those, the ones that come with a role: opening one switches this session into that role. */
  roleApps?: string[];
  /** The box picked on a lead's team switch for this request (?unit=, checked): the page counts the
   *  seats in it and under it (org/scope.ts). */
  unit?: number | null;
};
