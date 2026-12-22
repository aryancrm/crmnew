// The company portal's departments and who may sign in at each (Aryan, 21 Nov: "the token is the
// source of truth for access"). A sign-in names the department it was made on; it is refused when
// the login's role doesn't belong there, and the session keeps the department it was opened for.
// The web app's tiles read this same list (@2mg/api/workspaces), so the two can't drift apart.
// What a person may do on each call still comes from their role, checked by the API every time.

import type { Role } from "../people/roles";

export type WorkspaceKey =
  | "saleshub"
  | "crm"
  | "field"
  | "management"
  | "finance"
  | "dispatch"
  | "inventory"
  | "online"
  | "hr"
  | "regulatory"
  | "office"
  | "ceo"
  | "admin"
  | "books"
  | "bidding";

export type WorkspaceAccess = {
  key: WorkspaceKey;
  label: string;
  roles: Role[];
  /** The role alone isn't enough: only the Government Bidding team of those roles signs in here
   *  (the API asks inBiddingTeam, tenders/service.ts, on every sign-in). */
  team?: "bidding" | "field";
};

// In the order line's order (Aryan, 19 Nov). Books last, so a person's own department stays theirs.
export const WORKSPACE_ACCESS: WorkspaceAccess[] = [
  // Everyone who sells opens the same one app (PLAN 47, 10 Dec 2026, in place of the MedReps, Team
  // leads and Heads doors; 11 Dec: CRM and PAP folded into it as sections); what they see inside
  // follows their role and the server's scope.
  { key: "saleshub", label: "Sales Hub", roles: ["medrep", "team_lead", "manager"] },
  // The CRM, its own app again (PLAN 49, 14 Dec 2026): the customers and the work around them.
  { key: "crm", label: "CRM", roles: ["medrep", "team_lead", "manager"] },
  // Field, its own app (PLAN 50, 14 Dec 2026): the day, the tour plan, visits, samples, expenses and
  // the field's KPIs. Only field MedReps and the leads and heads with field people under them
  // (in_field_team, migration 0217).
  { key: "field", label: "Field", roles: ["medrep", "team_lead", "manager"], team: "field" },
  { key: "management", label: "Management", roles: ["management"] },
  { key: "finance", label: "Finance", roles: ["finance"] },
  { key: "dispatch", label: "Dispatch", roles: ["dispatch"] },
  { key: "inventory", label: "Inventory", roles: ["inventory"] },
  { key: "online", label: "Online desk", roles: ["online"] },
  { key: "hr", label: "HR", roles: ["hr"] },
  { key: "regulatory", label: "Regulatory", roles: ["regulatory"] },
  { key: "office", label: "Office staff", roles: ["staff"] },
  { key: "ceo", label: "CEO", roles: ["ceo"] },
  { key: "admin", label: "Administration", roles: ["admin"] },
  { key: "books", label: "Books", roles: ["finance", "ceo", "admin"] },
  // Government Bidding's own app (2 Dec 2026): the tenders, the finder, the bid report and the
  // company's papers. Its coachees, its Admin and its Sales Admin, each still with their own
  // department too; never anyone's first, so it is listed after the others.
  { key: "bidding", label: "Bidding", roles: ["medrep", "team_lead", "management"], team: "bidding" },
];

/** The seller doors before Sales Hub (PLAN 47): the MedReps, Team leads and Heads doors, and PAP
 *  (its own app for a day, 10 Dec 2026). An old link, a bookmark or a session opened there still
 *  works, in Sales Hub. The CRM is its own app again since 14 Dec (PLAN 49). */
export const OLD_SELLER_DOORS = ["sales", "leads", "heads", "pap"] as const;
export const SELLER_APPS: WorkspaceKey[] = ["saleshub", "crm", "field"];
/** A door's key as it is now: an old seller door is Sales Hub. */
export const doorKey = (key: string): string => ((OLD_SELLER_DOORS as readonly string[]).includes(key) ? "saleshub" : key);

export const WORKSPACE_KEYS = WORKSPACE_ACCESS.map((one) => one.key) as [WorkspaceKey, ...WorkspaceKey[]];
/** What a sign-in may name: today's apps and the old seller doors (sent to Sales Hub). */
export const DOOR_KEYS = [...WORKSPACE_KEYS, ...OLD_SELLER_DOORS] as [string, ...string[]];

export const workspaceByKey = (key: string): WorkspaceAccess | undefined =>
  WORKSPACE_ACCESS.find((one) => one.key === doorKey(key));

/** The department a role signs in at (its own; Books is only ever a second one). */
export const ownWorkspace = (role: Role): WorkspaceAccess | undefined =>
  WORKSPACE_ACCESS.find((one) => one.roles.includes(role));

export const workspaceAllows = (key: WorkspaceKey, role: Role): boolean =>
  workspaceByKey(key)?.roles.includes(role) ?? false;

/** The apps the Admin may give on top of a person's own (PLAN 45, app access): those with pages of
 *  their own. A role's own desk (MedReps, Team leads, Heads, Office staff…) and the CEO's and the
 *  Admin's places are never given: they are the role itself. */
export const GIVABLE_APPS: WorkspaceKey[] = ["management", "finance", "dispatch", "inventory", "online", "hr", "books", "bidding"];

/** The apps every company has, never switched off (PLAN 51): the Admin's, the CEO's, Office staff's. */
export const ALWAYS_ON_APPS: WorkspaceKey[] = ["admin", "ceo", "office"];
/** The apps our control panel switches on or off for a company (PLAN 51, 22 Dec 2026). */
export const SWITCHABLE_APPS: WorkspaceKey[] = WORKSPACE_KEYS.filter((key) => !ALWAYS_ON_APPS.includes(key));

/** The apps a person has on top of their own (PLAN 45): the app of each role given on top (Head
 *  brings Heads; never Admin), and the apps given by name that may be given. One reading for the
 *  sign-in check and for /api/me, which reads both lists in the same query as who is asking. */
export function appsFrom(
  seatRole: string,
  rolesOnTop: string[],
  granted: string[],
): { apps: WorkspaceKey[]; roleApps: WorkspaceKey[] } {
  const own = ownWorkspace(seatRole as Role)?.key;
  const roleApps = [
    ...new Set(
      rolesOnTop.flatMap((one) => {
        const key = ownWorkspace(one as Role)?.key;
        return key && key !== own && key !== "admin" ? [key] : [];
      }),
    ),
  ];
  const named = granted.filter((key): key is WorkspaceKey => GIVABLE_APPS.includes(key as WorkspaceKey) && key !== own);
  return { apps: [...new Set([...roleApps, ...named])], roleApps };
}
