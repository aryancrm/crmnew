// A page says what the menu that opens it says (29 Nov, the full check): the Online desk's "All
// patients" and the MD Telesales coach's "Patients & doctors" opened a page titled "Customers"; the
// Online desk's "With PAP" opened "My patients with PAP".

import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { allItems, appsFor, spaceFor } from "../menus";
import { CHECK_TITLE, listTitle } from "./customers";
import { toCallTitle } from "./to-call";

const person = (over: Partial<Me>): Me =>
  ({
    id: 9,
    name: "Test Person",
    email: null,
    title: "",
    role: "medrep",
    roleLabel: "",
    channel: null,
    business: null,
    divisions: [],
    reportsTo: null,
    ...over,
  }) as unknown as Me;
const channel = (code: string) => ({ code, name: code, division: null });

/** What the person's menu calls a page (the link's exact address), folders opened. */
const menuLabel = (me: Me, to: string) =>
  allItems(spaceFor(me, to.split("?")[0] ?? to).groups.flatMap((group) => group.items)).find((item) => item.to === to && !item.children)?.label;

const onlineDesk = person({ role: "online", roleLabel: "Online desk", title: "Online desk", channel: channel("ONLINE") });
const onlineMedrep = person({ role: "medrep", title: "B2C CHC", channel: channel("ONLINE"), works: "office" } as Partial<Me>);
const coach = person({ role: "team_lead", title: "Sales Coach", channel: channel("TS"), business: "RX", divisions: ["MD Telesales", "RX Business"] });
const mentor = person({ role: "manager", title: "PH Country Mentor", channel: channel("RX"), business: "RX", divisions: ["RX Business"] });

describe("the customers page is titled as the menu names it", () => {
  it.each([
    ["the Online desk", onlineDesk, "All patients"],
    ["the Online channel's MedRep", onlineMedrep, "Patients"],
    ["the MD Telesales coach", coach, "Patients & doctors"],
    ["the Country Mentor", mentor, "Doctors & patients"],
  ])("%s: %s", (_who, me, words) => {
    expect(menuLabel(me, "/customers")).toBe(words);
    expect(listTitle(me, {})).toBe(words);
  });

  it("names a kind picked by the kind, and a seller's own area in their words", () => {
    expect(listTitle(coach, { kindPlural: "Patients" })).toBe("Patients");
    const rxChc = person({ role: "medrep", title: "Rx CHC", channel: channel("RX"), works: "field" } as Partial<Me>);
    expect(listTitle(rxChc, { mine: true })).toBe("All my customers");
    // Nobody's menu has the page: the plain word.
    expect(listTitle(person({ role: "dispatch" }), {})).toBe("Customers");
  });
});

describe("the menus say what their pages say", () => {
  it("Finance's suppliers' bills: Bills & EWT, opened on unpaid bills", () => {
    const finance = person({ role: "finance", roleLabel: "Finance", title: "Finance officer" });
    expect(menuLabel(finance, "/books/bills?view=unpaid")).toBe("Bills & EWT");
  });

  it("the letters' money is Guarantee letters on every menu, as its page; PAP's cases PAP cases", () => {
    const pap = person({ role: "medrep", title: "PAP Officer", channel: channel("PAP") });
    const finance = person({ role: "finance", roleLabel: "Finance", title: "Finance officer" });
    expect(menuLabel(pap, "/finance/gl")).toBe("Guarantee letters");
    expect(menuLabel(finance, "/finance/gl")).toBe("Guarantee letters");
    // The CEO's and the Admin's PAP app.
    const app = appsFor(person({ role: "ceo", roleLabel: "CEO", title: "CEO" })).find((one) => one.key === "pap");
    expect(app?.groups.flatMap((group) => group.items).map((item) => [item.label, item.to])).toEqual([
      ["PAP cases", "/pap"],
      ["Guarantee letters", "/finance/gl"],
      // The app's own reports (PLAN 46, 9 Dec).
      ["PAP reports", "/reports/app/pap"],
    ]);
  });

  it("Management's Customers to check: the page says the menu's words (Aryan, 29 Nov)", () => {
    const management = person({ role: "management", roleLabel: "Management", title: "Management" });
    expect(menuLabel(management, "/customers?review=1")).toBe("Customers to check");
    expect(CHECK_TITLE).toBe(menuLabel(management, "/customers?review=1"));
  });

  it("the Online desk's guarantee-letter cases: My patients with PAP, as the page", () => {
    expect(menuLabel(onlineDesk, "/pap")).toBe("My patients with PAP");
    expect(menuLabel(onlineMedrep, "/pap")).toBe("My patients with PAP");
  });

  it("the refills page is titled as each menu names it", () => {
    const rxChc = person({ role: "medrep", title: "Rx CHC", channel: channel("RX"), works: "field" } as Partial<Me>);
    // The Country Mentor's doctors' and businesses' refills too (29 Nov, the re-check: no link).
    for (const me of [onlineDesk, coach, rxChc, mentor]) expect(toCallTitle(me, null), me.title ?? "").toBe(menuLabel(me, "/to-call"));
    expect(menuLabel(mentor, "/to-call")).toBe("Doctors to call");
    for (const me of [coach, mentor]) expect(toCallTitle(me, "patient")).toBe(menuLabel(me, "/to-call?kind=patient"));
  });

  it("the MD Telesales coach reads her teams' patients' refills from her menu, as the Country Mentor does", () => {
    expect(menuLabel(coach, "/to-call?kind=patient")).toBe("Patients' refills");
    expect(menuLabel(mentor, "/to-call?kind=patient")).toBe("Patients' refills");
    // Her own refills list (the doctors and businesses) stays, with its count.
    // In her CRM (PLAN 49), where the refills are.
    const items = allItems(spaceFor({ ...coach, workspace: "crm" }, "/").groups.flatMap((group) => group.items));
    expect(items.find((item) => item.to === "/to-call")).toMatchObject({ label: "Refills due", badge: "refills" });
    expect(items.find((item) => item.to === "/to-call?kind=patient")?.badge).toBeUndefined();
  });
});
