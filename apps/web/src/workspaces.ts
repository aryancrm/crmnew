// The company portal's workspaces (Aryan, 18 Nov): the front door shows the company's departments;
// a person picks theirs and signs in there. Which roles may sign in at each comes from the API's own
// list (@2mg/api/workspaces, Aryan 21 Nov: the token is the source of truth): a login is refused on
// a department it doesn't belong to, and the session keeps the department. Only the words and the
// grouping of the tiles are kept here.

import type { Me } from "@2mg/api/types";
import { WORKSPACE_ACCESS } from "@2mg/api/workspaces";

export type Workspace = {
  key: string;
  label: string;
  about: string;
  roles: string[];
  group?: "selling" | "operations" | "office";
  /** Shown in the lists but not built yet: its link goes nowhere (no sign-in behind it). */
  soon?: boolean;
};

const LOOK: Record<string, Pick<Workspace, "about" | "group">> = {
  saleshub: { group: "selling", about: "Orders, quotations, collections, your numbers" },
  crm: { group: "selling", about: "Customers, doctors, who needs a call, deals" },
  field: { group: "selling", about: "Your day, tour plan, visits, samples, field KPIs" },
  management: { group: "operations", about: "Order approvals, customers" },
  finance: { group: "operations", about: "Payments, invoices, the books" },
  dispatch: { group: "operations", about: "Packing and delivery" },
  inventory: { group: "operations", about: "Stock, purchasing" },
  online: { group: "selling", about: "Messenger, websites, cases" },
  hr: { group: "office", about: "People, attendance, payroll" },
  regulatory: { group: "office", about: "Registrations, complaints" },
  office: { group: "office", about: "Work log" },
  ceo: { group: "office", about: "The whole company" },
  admin: { group: "office", about: "Setup, logins, audit" },
  books: { group: "office", about: "Accounts, banking, reports" },
  bidding: { group: "selling", about: "Government tenders, bids, awards" },
};

// In the order line's order (Aryan, 19 Nov), as the API lists them.
export const WORKSPACES: Workspace[] = WORKSPACE_ACCESS.map((one) => ({
  key: one.key,
  label: one.label,
  roles: [...one.roles],
  about: LOOK[one.key]?.about ?? "",
  group: LOOK[one.key]?.group,
}));

/** Systems on the way (Aryan, 25 Nov): listed with the others, their links empty for now. No
 *  sign-in exists for them, so they stay out of WORKSPACES (the login, the counts, sign-up). */
export const SOON_SYSTEMS: Workspace[] = [
  { key: "marketing", label: "Digital Marketing", about: "Campaigns, ads, social media", roles: [], group: "selling", soon: true },
  { key: "workdrive", label: "WorkDrive", about: "The company's shared files", roles: [], group: "office", soon: true },
];

/** Every system to show in a list: the live workspaces, then the ones on the way. */
export const ALL_SYSTEMS: Workspace[] = [...WORKSPACES, ...SOON_SYSTEMS];

/** The apps a session stays in once opened: Bidding, and the sellers' Sales Hub and CRM (PLAN 47, 49). */
const STAYS = ["bidding", "saleshub", "crm", "field"];

/** The workspace a person's own login opens (their role decides, not the tile pressed), but for
 *  Bidding: a session opened there stays Bidding's (its own menu and name, 2 Dec 2026). */
export const workspaceOf = (me: Pick<Me, "role"> & { workspace?: string | null }): Workspace =>
  (me.workspace && STAYS.includes(me.workspace) ? WORKSPACES.find((one) => one.key === me.workspace) : undefined) ??
  WORKSPACES.find((one) => one.roles.includes(me.role)) ??
  { key: "company", label: "Company", about: "", roles: [] };

/** The desks with a shared screen (Management, Finance, Dispatch): their own sign-in page keeps the
 *  desk's common password. Everyone else signs in at /signin (5 Dec 2026). */
export const DESK_SIGN_INS: readonly string[] = ["management", "finance", "dispatch"];
export const signInPath = (key?: string | null): string => (key && DESK_SIGN_INS.includes(key) ? `/login/${key}` : "/signin");

const LAST = "crm:workspace";
export const lastWorkspace = (): string | null => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
export const rememberWorkspace = (key: string) => {
  try {
    localStorage.setItem(LAST, key);
  } catch {
    // A private window doesn't keep it.
  }
};
