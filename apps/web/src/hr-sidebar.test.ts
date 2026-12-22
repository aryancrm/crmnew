// HR's sidebar as the HR Portal's admins have it (the user, 12 Dec 2026): their own pages under My
// Workspace on top, and opening one keeps HR's sidebar instead of switching to the Employee portal.

import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { allItems, spaceFor } from "./menus";

const person = (role: string): Me =>
  ({ id: 7, name: "Test Person", email: null, title: "HR Staff", role, roleLabel: "HR", channel: null, divisions: [], reportsTo: null }) as unknown as Me;

const groupTitles = (path: string, role = "hr") => spaceFor(person(role), path).groups.map((group) => group.title ?? "");

describe("HR's sidebar, as the HR Portal's", () => {
  it("has My Workspace right under HR Dashboard, with HR's own pages", () => {
    const space = spaceFor(person("hr"), "/hr/people");
    expect(groupTitles("/hr/people").slice(0, 3)).toEqual(["", "My Workspace", "People"]);
    const mine = space.groups.find((group) => group.title === "My Workspace");
    expect(allItems(mine?.items ?? []).map((item) => item.label)).toEqual(["My Dashboard", "My Payslips", "My Leave", "Request a Form", "My Documents"]);
  });

  it("keeps HR's sidebar on HR's own pages", () => {
    for (const path of ["/me", "/me/leave", "/me/payslips", "/me/documents", "/profile"]) {
      expect(groupTitles(path)).toContain("My Workspace");
      expect(groupTitles(path)).toContain("People");
    }
  });

  it("gives everyone else their Employee portal, without HR's pages", () => {
    expect(spaceFor(person("finance"), "/me/leave").key).toBe("portal");
    expect(groupTitles("/me/leave", "finance")).not.toContain("People");
  });

  it("opens a supervisor's team pages in the Employee portal, not in Sales Hub (22 Dec)", () => {
    for (const role of ["manager", "team_lead", "finance"])
      for (const path of ["/hr/leave", "/hr/leave?of=forms", "/hr/attendance"])
        expect(spaceFor(person(role), path).key).toBe("portal");
    // HR keeps them in HR's own menu.
    expect(spaceFor(person("hr"), "/hr/leave").key).not.toBe("portal");
  });
});
