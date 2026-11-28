// A page says what the menu that opens it says (29 Nov, the full check): the Online desk's "All
// patients" and the MD Telesales coach's "Patients & doctors" opened a page titled "Customers"; the
// Online desk's "With PAP" opened "My patients with PAP".

import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { allItems, spaceFor } from "../menus";
import { listTitle } from "./customers";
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
  it("the Online desk's guarantee-letter cases: My patients with PAP, as the page", () => {
    expect(menuLabel(onlineDesk, "/pap")).toBe("My patients with PAP");
    expect(menuLabel(onlineMedrep, "/pap")).toBe("My patients with PAP");
  });

  it("the refills page is titled as each menu names it", () => {
    const rxChc = person({ role: "medrep", title: "Rx CHC", channel: channel("RX"), works: "field" } as Partial<Me>);
    for (const me of [onlineDesk, coach, rxChc]) expect(toCallTitle(me, null)).toBe(menuLabel(me, "/to-call"));
    for (const me of [coach, mentor]) expect(toCallTitle(me, "patient")).toBe(menuLabel(me, "/to-call?kind=patient"));
  });

  it("the MD Telesales coach reads her teams' patients' refills from her menu, as the Country Mentor does", () => {
    expect(menuLabel(coach, "/to-call?kind=patient")).toBe("Patients' refills");
    expect(menuLabel(mentor, "/to-call?kind=patient")).toBe("Patients' refills");
    // Her own refills list (the doctors and businesses) stays, with its count.
    const items = allItems(spaceFor(coach, "/").groups.flatMap((group) => group.items));
    expect(items.find((item) => item.to === "/to-call")).toMatchObject({ label: "Refills due", badge: "refills" });
    expect(items.find((item) => item.to === "/to-call?kind=patient")?.badge).toBeUndefined();
  });
});
