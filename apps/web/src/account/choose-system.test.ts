// The one sign-in (4 Dec 2026): everyone lands in their portal, a desk's shared screen at its desk.
import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { inPortal, startOf } from "../menus";

const person = (role: string, extra: Partial<Me> = {}): Me =>
  ({ id: 1, name: "Someone", email: null, title: null, role, roleLabel: role, channel: null, business: null, divisions: [], reportsTo: null, ...extra }) as unknown as Me;

describe("after signing in", () => {
  it("opens each person's portal", () => {
    for (const role of ["ceo", "finance", "medrep", "hr", "staff"]) expect(startOf(person(role))).toBe("/me");
    // The Admin has no portal: Administration at once (5 Dec 2026).
    expect(startOf(person("admin"))).toBe("/home");
  });
  it("keeps the portal's own pages in the portal", () => {
    for (const path of ["/me", "/me/leave", "/me/payslips/2026-11", "/me/documents", "/profile", "/profile/security"]) expect(inPortal(path)).toBe(true);
    for (const path of ["/", "/me/samples", "/orders", "/messages"]) expect(inPortal(path)).toBe(false);
  });
});

describe("the portal's menu", () => {
  it("lists the person's own things, then their apps under Workspace", async () => {
    const { portalSpace, workspaceApps } = await import("../menus");
    const medrep = portalSpace(person("medrep"));
    expect(medrep.groups[0]?.items.map((one) => one.label)).toEqual(["My Dashboard", "My Payslips", "My Leave", "Request a Form", "My Documents", "My Profile"]);
    // A seller's two apps (PLAN 49): Sales Hub, the one open, and the CRM.
    expect(medrep.groups[1]).toMatchObject({ title: "Workspace", items: [{ label: "Sales Hub", to: "/home" }, { label: "CRM", to: "/open/crm" }] });
    expect(workspaceApps(person("finance")).map((one) => one.label)).toEqual(["Finance", "Books"]);
    // HR keeps the CEO's and the Admin's leave and pay.
    expect(portalSpace(person("ceo")).groups[0]?.items.map((one) => one.label)).toEqual(["My Dashboard", "My Profile"]);
  });
});
