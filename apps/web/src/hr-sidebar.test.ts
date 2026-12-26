// HR's sidebar and the Admin Console's after PLAN 52 (UI guide, 23 Dec 2026): eight links each,
// pages about one thing as tabs, HR's own pages in the account menu. Every page of the old menus is
// still reached, as a link or a tab.

import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { allItems, spaceFor, tabsHere } from "./menus";

const person = (role: string): Me =>
  ({ id: 7, name: "Test Person", email: null, title: "HR Staff", role, roleLabel: "HR", channel: null, divisions: [], reportsTo: null }) as unknown as Me;

// Links every desk gets on top of its own (Territory Map, Messages, Marketing activities) are not
// this menu's; they are left out here.
const SHARED = ["Territory Map", "Messages", "Marketing activities"];
const linksOf = (role: string) =>
  spaceFor(person(role), "/hr/people").groups.flatMap((group) => group.items.map((item) => item.label)).filter((label) => !SHARED.includes(label));
const titlesOf = (role: string, path: string) => spaceFor(person(role), path).groups.map((group) => group.title).filter(Boolean);
const reached = (role: string) => new Set(spaceFor(person(role), "/").groups.flatMap((group) => allItems(group.items).map((item) => item.to)));

describe("HR's sidebar (PLAN 52)", () => {
  it("has eight links in General, People and Organization", () => {
    expect(titlesOf("hr", "/hr/people")).toEqual(["General", "People", "Organization"]);
    expect(linksOf("hr")).toEqual(["Dashboard", "Employees", "Requests", "Time & Attendance", "Payroll", "Organization", "Documents", "Reports"]);
  });

  it("still reaches every page of the old menu, as a link or a tab", () => {
    const old = ["/hr/people", "/hr/sign-ups", "/hr/leave", "/hr/leave?of=forms", "/hr/holidays", "/hr/payroll", "/hr/timekeeping", "/hr/attendance",
      "/hr/report", "/hr/schedules", "/approvals", "/people", "/people?tab=seats", "/vacant-seats", "/hr/positions", "/hr/channels",
      "/people?tab=areas", "/approvers", "/hr/documents", "/hr/reports", "/reports/app/hr"];
    const have = reached("hr");
    expect(old.filter((to) => !have.has(to))).toEqual([]);
  });

  it("draws a section's tabs on each of its pages, the closest one picked", () => {
    const space = spaceFor(person("hr"), "/hr/leave");
    expect(tabsHere(space, "/hr/leave", "")?.at).toBe("/hr/leave");
    expect(tabsHere(space, "/hr/leave", "?of=forms")?.at).toBe("/hr/leave?of=forms");
    expect(tabsHere(space, "/hr/timekeeping", "")?.tabs.map((tab) => tab.label)).toEqual(["Today", "Timesheets (DTR)", "Schedules", "Holidays"]);
    expect(tabsHere(space, "/people", "?tab=seats")?.at).toBe("/people?tab=seats");
    expect(tabsHere(space, "/hr/people", "")).toBeNull();
  });

  it("opens HR's own pages in the Employee portal, as everyone's", () => {
    for (const path of ["/me", "/me/leave", "/me/payslips", "/me/documents"]) {
      expect(spaceFor(person("hr"), path).key).toBe("portal");
      expect(spaceFor(person("finance"), path).key).toBe("portal");
    }
  });
});

describe("The Admin Console (PLAN 52)", () => {
  it("has eight links in General, Security and System", () => {
    expect(titlesOf("admin", "/admin/accounts")).toEqual(["General", "Security", "System"]);
    expect(linksOf("admin")).toEqual(["Dashboard", "Company chart", "Users", "Access Control", "Security", "Audit", "Settings", "System Health"]);
  });

  it("still reaches every page of the old Admin panel but Organization and Company flow", () => {
    const old = ["/admin/accounts", "/admin/roles", "/admin/security", "/audit", "/admin/recycle-bin", "/settings", "/settings/apps/orders",
      "/admin/customer-form", "/channels", "/admin/data-checks", "/admin/slow-screens", "/calls"];
    const have = reached("admin");
    expect(old.filter((to) => !have.has(to))).toEqual([]);
  });

  it("has Access Control in two tabs: Roles and App permissions (26 Dec)", () => {
    const have = reached("admin");
    expect(have.has("/admin/app-permissions")).toBe(true);
    // A person's extra role or app is on their account now; these pages are off the menu.
    for (const gone of ["/admin/assignments", "/admin/groups", "/admin/apps", "/admin/permission-sets", "/admin/data-access", "/admin/policies", "/admin/reviews"])
      expect(have.has(gone)).toBe(false);
  });

  it("opens a supervisor's team pages in the Employee portal, not in Sales Hub (22 Dec)", () => {
    for (const role of ["manager", "team_lead", "finance"])
      for (const path of ["/hr/leave", "/hr/leave?of=forms", "/hr/attendance"])
        expect(spaceFor(person(role), path).key).toBe("portal");
    // HR keeps them in HR's own menu.
    expect(spaceFor(person("hr"), "/hr/leave").key).not.toBe("portal");
  });
});
