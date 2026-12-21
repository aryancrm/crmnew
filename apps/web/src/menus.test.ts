// Each MedRep's menu as it stands (the medrep branch, 25 Nov): the menu code is being tidied (one
// Tenders folder, one Calls link, the channel's words from seat-words.ts), and every MedRep must
// see exactly the same menu after it. The snapshot is today's menus; a change shows here first.

import type { Me } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { allItems, appsFor, folderOpen, type MenuItem, portalSpace, sellerSectionOf, type Space, spaceFor, wholeSellerMenu, workspaceApps } from "./menus";

type Seat = { channel: string | null; title: string; business?: string | null };

/** The MedRep seats, one of each kind of menu (docs/PLAN.md 16; menus.ts, case "medrep"). */
const MEDREPS: Record<string, Seat> = {
  "Hospital CHC": { channel: "HOSP", title: "Hospital CHC" },
  "Hospital bidding coachee": { channel: "HOSP", title: "Government Account Bidding Coachee" },
  "Rx CHC": { channel: "RX", title: "Rx CHC" },
  "B2B NBD": { channel: "B2B", title: "NBD Telesales" },
  "B2B CRR": { channel: "B2B", title: "CRR Telesales" },
  "Government Bidding": { channel: "BID", title: "Bidding Coachee" },
  CLIDP: { channel: "B2B", title: "CLIDP Sales Coach" },
  "MD Telesales Anesthesia": { channel: "TS", title: "MD Telesales", business: "HOSP" },
  "MD Telesales Oncology": { channel: "TS", title: "MD Telesales", business: "RX" },
  "PAP MedRep": { channel: "PAP", title: "PAP Officer" },
  "Online B2C": { channel: "ONLINE", title: "B2C CHC" },
  "Any other MedRep": { channel: "MT", title: "MedRep" },
  "MedRep with no channel": { channel: null, title: "MedRep" },
};

const medrep = (seat: Seat): Me =>
  ({
    id: 9,
    name: "Test MedRep",
    email: null,
    title: seat.title,
    role: "medrep",
    roleLabel: "MedRep",
    channel: seat.channel ? { code: seat.channel, name: seat.channel, division: null } : null,
    business: seat.business ?? null,
    divisions: [],
    reportsTo: null,
  }) as unknown as Me;

/** A menu as plain words: each link's page, name, icon, badge and tab name, folders with theirs. */
const item = (one: MenuItem): unknown => ({
  to: one.to,
  label: one.label,
  icon: (one.icon as { displayName?: string }).displayName ?? "?",
  ...(one.badge ? { badge: one.badge } : {}),
  ...(one.short ? { short: one.short } : {}),
  ...(one.teams ? { teams: true } : {}),
  ...(one.children ? { children: one.children.map(item) } : {}),
});
const plain = (space: Space) => ({
  desk: space.label,
  cta: space.cta ?? null,
  cta2: space.cta2 ?? null,
  tabs: space.tabs?.map(item) ?? null,
  groups: space.groups.map((group) => ({
    ...(group.title ? { title: group.title } : {}),
    ...(group.divider ? { divider: true } : {}),
    items: group.items.map(item),
  })),
});

describe("each MedRep's menu", () => {
  for (const [kind, seat] of Object.entries(MEDREPS))
    it(`${kind} sees the same menu`, () => {
      // Sales Hub (PLAN 47): the selling, and PAP for PAP's people.
      expect(plain(spaceFor(medrep(seat), "/"))).toMatchSnapshot();
    });
  for (const [kind, seat] of Object.entries(MEDREPS))
    it(`${kind} sees the same CRM menu`, () => {
      // The CRM (PLAN 49): Today, the customers and the work around them, the deals and the clean-up.
      expect(plain(spaceFor({ ...medrep(seat), workspace: "crm" } as Me, "/home"))).toMatchSnapshot();
    });
});

describe("Aljean's Bidding menu (the bidding team, 3 Dec 2026)", () => {
  // An office seat of the team since 4 Dec 2026 (no longer the Management desk).
  const aljean = { ...medrep(MEDREPS["Any other MedRep"] as Seat), title: "Sales Admin Assistant", workspace: "bidding" } as Me;

  it("is her old system's sidebar: its groups and names, no Messages, no Home", () => {
    const space = spaceFor(aljean, "/tenders/finder");
    expect(space.groups.map((group) => [group.title, group.items.map((one) => one.label)])).toEqual([
      ["Tenders", ["Bid Match"]],
      ["Screening & Matching", ["Screened Tenders"]],
      ["Catalog Management", ["Product List", "Hospital List", "Assigned Persons"]],
      ["History & Logs", ["PhilGEPS History", "PS-PhilGEPS History"]],
    ]);
    expect(space.cta).toBeUndefined();
  });

  it("keeps the same menu on the pages it opens", () => {
    for (const page of ["/bidding/products", "/hospitals", "/bidding/hospitals", "/tenders/12"])
      expect(spaceFor(aljean, page).groups[0]?.items[0]?.label).toBe("Bid Match");
  });

  it("Jimmy, the team's Admin Assistant, finds tenders too; an Associate works the bids handed to her", () => {
    const jimmy = { ...medrep(MEDREPS["Any other MedRep"] as Seat), title: "Government Bidding Admin Assistant", workspace: "bidding" } as Me;
    const hazel = { ...medrep(MEDREPS["Any other MedRep"] as Seat), title: "Government Bidding Associate", workspace: "bidding" } as Me;
    expect(pages(spaceFor(jimmy, "/bidding"))).toContain("/tenders/finder");
    expect(pages(spaceFor(hazel, "/bidding"))).not.toContain("/tenders/finder");
  });

  it("her portal lists Bidding alone, opening on Bid Match; an Associate's lists her seller apps and Bidding", () => {
    const own = { ...aljean, workspace: "sales", apps: ["bidding"] } as Me;
    expect(workspaceApps(own).map((one) => [one.label, one.to])).toEqual([["Bidding", "/open/bidding?to=%2Ftenders%2Ffinder"]]);
    expect(workspaceApps({ ...aljean, apps: ["bidding"] } as Me).map((one) => one.to)).toEqual(["/tenders/finder"]);
    const hazel = { ...medrep(MEDREPS["Any other MedRep"] as Seat), title: "Government Bidding Associate", workspace: "bidding", apps: ["bidding"] } as Me;
    // Signed in at Bidding: Sales Hub and the CRM move her sign-in there, Bidding stays on its Home.
    expect(workspaceApps(hazel).map((one) => [one.label, one.to])).toEqual([
      ["Sales Hub", "/open/saleshub"],
      ["CRM", "/open/crm"],
      ["Bidding", "/bidding"],
    ]);
  });

  it("the rest of the team keeps the Bidding menu with Messages", () => {
    const angel = { ...medrep(MEDREPS["Any other MedRep"] as Seat), workspace: "bidding" } as Me;
    expect(pages(spaceFor(angel, "/bidding"))).toContain("/messages");
  });
});

/** Every page a menu links to, folders opened. */
const pages = (space: Space) => allItems(space.groups.flatMap((group) => group.items)).map((one) => one.to);

describe("office or field (docs/PLAN.md 29)", () => {
  const as = (seat: Seat, works: "office" | "field") => spaceFor({ ...medrep(seat), works } as Me, "/");

  it("a seat that works as its channel does keeps the same menu", () => {
    expect(plain(as(MEDREPS["Hospital CHC"] as Seat, "field"))).toEqual(plain(spaceFor(medrep(MEDREPS["Hospital CHC"] as Seat), "/")));
    expect(plain(as(MEDREPS["B2B CRR"] as Seat, "office"))).toEqual(plain(spaceFor(medrep(MEDREPS["B2B CRR"] as Seat), "/")));
  });

  it("an office seat has no visits, tour plan, field expenses or samples, and no Visit a doctor", () => {
    for (const kind of ["Hospital CHC", "Rx CHC", "PAP MedRep"]) {
      const space = as(MEDREPS[kind] as Seat, "office");
      for (const page of ["/field", "/visits", "/field/plan", "/visits/expenses", "/me/samples"])
        expect(pages(space), `${kind} ${page}`).not.toContain(page);
      expect(space.cta2?.to, kind).not.toBe("/field");
      // Their own work stays: the orders, the customers.
      expect(pages(space), kind).toContain("/orders");
    }
  });

  it("a field seat in a channel that sells by phone gets the visits folder", () => {
    const space = wholeSellerMenu({ ...medrep(MEDREPS["B2B NBD"] as Seat), works: "field" } as Me);
    expect(pages(space)).toEqual(expect.arrayContaining(["/visits", "/field/plan", "/visits/expenses"]));
    const labels = space.groups[0]?.items.map((one) => one.label) ?? [];
    expect(labels.indexOf("Visits")).toBe(labels.indexOf("My numbers") - 1);
  });
});

describe("the Rx CHC's menu (Aryan, 29 Nov)", () => {
  // His whole menu, before Sales Hub and CRM share it out (PLAN 47).
  const space = wholeSellerMenu(medrep(MEDREPS["Rx CHC"] as Seat));
  const items = space.groups[0]?.items ?? [];

  it("has his doctors and all his customers in Doctors, and no My prescriptions link", () => {
    const doctors = items.find((one) => one.label === "Doctors");
    expect(doctors?.children?.map((one) => [one.label, one.to])).toEqual([
      ["My doctors", "/rx/doctors"],
      ["All my customers", "/field/clients"],
    ]);
    expect(pages(space)).not.toContain("/rx/business");
  });

  it("names his doctor visits visits, and his patients with PAP have a line of their own after his refills", () => {
    // The Territory Map right after Home (30 Nov: "most things are managed from here").
    expect(items.map((one) => one.label)).toEqual(["Home", "My territory", "My orders", "Doctors", "Visits", "Refills due", "My patients with PAP", "My numbers"]);
    const visits = items.find((one) => one.label === "Visits");
    expect(visits?.children?.find((one) => one.to === "/visits")?.label).toBe("My visits");
    expect(allItems(items).some((one) => /call/i.test(one.label) && one.to !== "/calls")).toBe(false);
    // The second top button still opens My day.
    expect(space.cta2).toEqual({ to: "/field", label: "Visit a doctor" });
    // The phone's bottom bar: Home, Orders, Doctors, Visits.
    expect((space.tabs ?? items).slice(0, 4).map((one) => one.short ?? one.label)).toEqual(["Home", "Orders", "Doctors", "Visits"]);
  });

  it("names the field's reports visit reports on the heads' and the CEO's menus too", () => {
    const as = (role: "team_lead" | "manager" | "ceo") => {
      const me = { ...medrep({ channel: "RX", title: role, business: "RX" }), role, roleLabel: role } as unknown as Me;
      return role === "ceo" ? spaceFor(me, "/") : wholeSellerMenu(me);
    };
    for (const role of ["team_lead", "manager", "ceo"] as const) {
      const links = allItems(as(role).groups.flatMap((group) => group.items));
      // The Country Mentor's field folder is three pages (PLAN 270): his reports open from Team today.
      if (role !== "manager")
        expect(links.filter((one) => one.to === "/field/reports").map((one) => one.label), role).toEqual(
          expect.arrayContaining(["Visit reports"]),
        );
      expect(links.some((one) => /call reports/i.test(one.label)), role).toBe(false);
    }
  });
});

describe("the office desks' menus (29 Nov, the office pages' check)", () => {
  const office = (role: "management" | "finance" | "dispatch", roleLabel: string) =>
    spaceFor({ ...medrep({ channel: null, title: roleLabel }), role, roleLabel } as unknown as Me, "/");
  const desks = { Management: office("management", "Management"), Dispatch: office("dispatch", "Dispatch") };
  const links = (space: Space) => allItems(space.groups.flatMap((group) => group.items));

  it("has Team figures in the same place on Management's and Dispatch's: at the foot of Look up, beside Speed", () => {
    for (const [name, space] of Object.entries(desks)) {
      const lookUp = space.groups.find((group) => group.title === "Look up")?.items.map((one) => one.label) ?? [];
      expect(lookUp.slice(-2), name).toEqual(["Team figures", "Speed"]);
      // Once on the menu.
      expect(links(space).filter((one) => one.to === "/desk/team").length, name).toBe(1);
    }
  });

  it("keeps Finance's Team figures once, in its own work (its menu rebuilt on its own: finance/finance-menus.test.ts)", () => {
    const finance = office("finance", "Finance");
    expect(links(finance).filter((one) => one.to === "/desk/team").length).toBe(1);
    expect(finance.groups[0]?.items.some((one) => one.to === "/desk/team")).toBe(true);
    expect(links(finance).find((one) => one.to === "/finance/collect" && !one.children)?.label).toBe("Money to collect");
  });

  it("names Medicines & stock as its page does", () => {
    for (const [name, space] of Object.entries(desks))
      expect(links(space).find((one) => one.to === "/medicines" && !one.children)?.label, name).toBe("Medicines & stock");
  });

  it("counts the returns waiting beside their links, as To pack & ship counts its orders (29 Nov, R5)", () => {
    expect(links(desks.Dispatch).find((one) => one.label === "Returns to check")).toMatchObject({
      to: "/returns?status=approved",
      badge: "returnsToCheck",
    });
    expect(links(desks.Management).find((one) => one.label === "Returns to approve")).toMatchObject({
      to: "/returns?status=requested",
      badge: "returnsToApprove",
    });
    // The goods Dispatch has checked, for Management to credit: counted on its menu as the page's
    // "Checked: to credit" tab and To decide's "Returns to credit" (29 Nov, R6: it had no count).
    expect(links(desks.Management).find((one) => one.label === "Returns to credit")).toMatchObject({
      to: "/returns?status=checked",
      badge: "returnsToCredit",
    });
    // The CEO's and the Admin's Dispatch and Orders apps, the same links with the same counts.
    const ceo = (path: string) =>
      allItems(spaceFor({ ...medrep({ channel: null, title: "CEO" }), role: "ceo", roleLabel: "CEO" } as unknown as Me, path).groups.flatMap((group) => group.items));
    expect(ceo("/dispatch").find((one) => one.label === "Returns to check")?.badge).toBe("returnsToCheck");
    const orders = appsFor({ ...medrep({ channel: null, title: "CEO" }), role: "ceo", roleLabel: "CEO" } as unknown as Me).find((one) => one.key === "orders");
    const theirs = allItems(orders?.groups.flatMap((group) => group.items) ?? []);
    expect(theirs.find((one) => one.label === "Returns to approve")?.badge).toBe("returnsToApprove");
    expect(theirs.find((one) => one.label === "Returns to credit")).toMatchObject({ to: "/returns?status=checked", badge: "returnsToCredit" });
  });

  it("gives Management every customer in one list, first in its Customers folder", () => {
    const space = desks.Management;
    const folderOf = space.groups.flatMap((group) => group.items).find((one) => one.label === "Customers");
    expect(folderOf?.children?.map((one) => [one.label, one.to])).toEqual([
      ["All customers", "/customers"],
      ["Hospitals", "/hospitals"],
      ["Doctors", "/doctors"],
      ["Patients", "/patients"],
    ]);
    // Customers to check lights alone on its page; All customers lights the folder on its own.
    expect(litFolders(space, "/customers?review=1")).toEqual([]);
    expect(litFolders(space, "/customers")).toEqual(["Customers"]);
  });
});

describe("the Country Mentor's menu (28 Nov, the flow)", () => {
  const head = (role: "manager" | "team_lead", seat: Seat): Me => ({ ...medrep(seat), role, roleLabel: role }) as unknown as Me;
  const mentor = head("manager", { channel: "RX", title: "PH Country Mentor", business: "RX" });

  it("has his team's patients' refills beside his customers, with no count of another list", () => {
    const lookUp = wholeSellerMenu(mentor).groups.find((group) => group.title === "Look up");
    // Named as the page and his Home's card name them (29 Nov, the full check).
    // The Directory's Doctors first (30 Nov), then his customers and the refills.
    expect(lookUp?.items.slice(0, 4).map((one) => [one.label, one.to])).toEqual([
      ["Doctors", "/rx/doctors"],
      ["Patients", "/customers?kind=patient"],
      ["Doctors & patients", "/customers"],
      ["Patients' refills", "/to-call?kind=patient"],
    ]);
    // The menu's refills count is the doctors' and businesses' list: not beside the patients' link.
    // The Territory Map right after Home (30 Nov), not under Look up.
    expect(wholeSellerMenu(mentor).groups[0]?.items[1]).toMatchObject({ label: "Territory Map", to: "/places" });
    expect(lookUp?.items[3]?.badge).toBeUndefined();
    // That list right after it, with its count, named as its page (29 Nov, the re-check: it had no link).
    expect(lookUp?.items[4]).toMatchObject({ label: "Doctors to call", to: "/to-call", badge: "refills" });
  });

  it("leaves the phone's tabs and every other lead's call list where they were", () => {
    expect(wholeSellerMenu(mentor).tabs?.slice(0, 4).map((one) => one.label)).toEqual(["Home", "Headquarters", "Whole business", "Sales vs target"]);
    const coach = wholeSellerMenu(head("team_lead", { channel: "TS", title: "Sales Coach", business: "RX" }));
    expect(coach.groups[0]?.items.some((one) => one.to === "/to-call" && one.label === "Refills due")).toBe(true);
    // And the coach over the Online desk has her teams' patients' refills beside her customers, as he
    // has (29 Nov, the full check: only typing the address opened them).
    const coachLookUp = coach.groups.find((group) => group.title === "Look up");
    expect(coachLookUp?.items.map((one) => [one.label, one.to])).toEqual(
      expect.arrayContaining([
        ["Patients & doctors", "/customers"],
        ["Patients' refills", "/to-call?kind=patient"],
      ]),
    );
  });
});

/** The folders lit (open, in green) on a page. */
const litFolders = (space: Space, to: string) => {
  const [pathname = "", query] = to.split("?");
  const location = { pathname, search: query ? `?${query}` : "" };
  const every = allItems(space.groups.flatMap((group) => group.items));
  return space.groups
    .flatMap((group) => group.items)
    .filter((one) => one.children && folderOpen(one, location, every))
    .map((one) => one.label);
};

describe("the sidebar lights one folder at a time", () => {
  it("on All my customers (/field/clients) the Hospital CHC's Hospitals, not Visits (My day is /field)", () => {
    const space = spaceFor(medrep(MEDREPS["Hospital CHC"] as Seat), "/field/clients");
    expect(litFolders(space, "/field/clients")).toEqual(["Hospitals"]);
    expect(litFolders(space, "/field")).toEqual(["Visits"]);
    expect(litFolders(space, "/field/plan")).toEqual(["Visits"]);
  });

  for (const [kind, seat] of Object.entries(MEDREPS))
    it(`${kind}: every link's page lights at most one folder`, () => {
      const space = spaceFor(medrep(seat), "/");
      for (const link of allItems(space.groups.flatMap((group) => group.items)).filter((one) => !one.children)) {
        const lit = litFolders(space, link.to);
        expect(lit.length, `${link.label} (${link.to}) lights ${lit.join(", ")}`).toBeLessThanOrEqual(1);
      }
    });
});

describe("PAP's menu (Aryan, 29 Nov: PAP only brings orders by a guarantee letter)", () => {
  it("has no plain Create New Order: its button starts a PAP case, in the field and in the office", () => {
    for (const works of [undefined, "field", "office"] as const) {
      const space = spaceFor({ ...medrep(MEDREPS["PAP MedRep"] as Seat), ...(works ? { works } : {}) } as Me, "/");
      expect(space.cta, String(works)).toEqual({ to: "/pap?new=1", label: "New PAP case", short: "New case" });
      expect(space.cta2, String(works)).toBeUndefined();
      // The letter orders she placed from her cases stay a press away.
      expect(pages(space), String(works)).toContain("/orders");
    }
  });

  it("keeps Holidays HR's to mark (1 Dec: HR only; the Admin acts through HR's account)", () => {
    const linksOf = (role: "ceo" | "admin" | "hr") =>
      allItems(spaceFor({ ...medrep({ channel: null, title: role }), role, roleLabel: role } as unknown as Me, "/").groups.flatMap((group) => group.items))
        .filter((one) => one.to === "/hr/holidays")
        .map((one) => one.label);
    expect(linksOf("hr")).toEqual(["Holidays"]);
    expect(linksOf("admin")).toEqual([]);
  });

  it("leaves every other MedRep's Create New Order where it was", () => {
    for (const [kind, seat] of Object.entries(MEDREPS)) {
      if (kind === "PAP MedRep" || kind === "Online B2C") continue;
      expect(spaceFor(medrep(seat), "/").cta?.to, kind).toBe("/orders/new");
    }
  });
});

describe("Quotations in the menus (docs/PLAN.md 38)", () => {
  const head = (role: "manager" | "team_lead", seat: Seat): Me => ({ ...medrep(seat), role, roleLabel: role }) as unknown as Me;
  const office = (role: string): Me => ({ ...medrep({ channel: null, title: role }), role, roleLabel: role }) as unknown as Me;
  const work = (me: Me) => spaceFor(me, "/").groups[0]?.items ?? [];
  const links = (me: Me) => allItems(spaceFor(me, "/").groups.flatMap((group) => group.items));

  it("sits right under the orders, with what waits on them, for those who sell to businesses and their leads", () => {
    const sellers: Me[] = [
      ...["Hospital CHC", "B2B NBD", "B2B CRR", "Government Bidding", "CLIDP", "MD Telesales Anesthesia", "Any other MedRep"].map((kind) => medrep(MEDREPS[kind] as Seat)),
      head("team_lead", { channel: "HOSP", title: "Hospital Sales Coach" }),
      head("manager", { channel: "HOSP", title: "Head of Hospital" }),
      head("team_lead", { channel: "B2B", title: "B2B Sales Coach" }),
      head("manager", { channel: "B2B", title: "Head of B2B" }),
    ];
    for (const me of sellers) {
      const items = work(me);
      const at = items.findIndex((one) => one.to === "/quotations");
      expect(at, me.title ?? "").toBeGreaterThan(0);
      expect(items[at], me.title ?? "").toMatchObject({ label: "Quotations", badge: "quotations" });
      // The orders link, or the folder that holds it, is the one just above.
      const above = items[at - 1];
      expect(above?.to === "/orders" || above?.children?.some((one) => one.to === "/orders"), me.title ?? "").toBe(true);
      // Once on the menu.
      expect(links(me).filter((one) => one.to === "/quotations").length, me.title ?? "").toBe(1);
    }
  });

  it("is not on the menus of those who sell to patients and doctors, nor the stock, money and shipping desks", () => {
    const without: Me[] = [
      ...["Rx CHC", "MD Telesales Oncology", "PAP MedRep", "Online B2C"].map((kind) => medrep(MEDREPS[kind] as Seat)),
      head("manager", { channel: "RX", title: "PH Country Mentor", business: "RX" }),
      head("team_lead", { channel: "TS", title: "Sales Coach", business: "RX" }),
      office("online"),
      office("finance"),
      office("dispatch"),
      office("inventory"),
    ];
    for (const me of without) expect(links(me).some((one) => one.to === "/quotations"), `${me.title} ${me.role}`).toBe(false);
  });

  it("leaves the phone's bottom tabs as they were", () => {
    const tabs = (me: Me) => {
      const space = wholeSellerMenu(me);
      return (space.tabs ?? space.groups.flatMap((group) => group.items)).slice(0, space.cta ? 4 : 5).map((one) => one.short ?? one.label);
    };
    expect(tabs(medrep(MEDREPS["B2B NBD"] as Seat))).toEqual(["Home", "Prospects", "Orders", "Numbers"]);
    expect(tabs(medrep(MEDREPS["Government Bidding"] as Seat))).toEqual(["Home", "Orders", "Collections", "Numbers"]);
    expect(tabs(medrep(MEDREPS["MD Telesales Anesthesia"] as Seat))).toEqual(["Home", "Call", "Orders", "Customers"]);
    for (const kind of Object.keys(MEDREPS)) expect(tabs(medrep(MEDREPS[kind] as Seat)), kind).not.toContain("Quotes");
  });

  it("Management and the CEO's Orders app read them: a link with no count", () => {
    const management = spaceFor(office("management"), "/");
    const lookUp = management.groups.find((group) => group.title === "Look up")?.items ?? [];
    expect(lookUp.slice(0, 2).map((one) => [one.label, one.to])).toEqual([
      ["All orders", "/orders"],
      ["Quotations", "/quotations"],
    ]);
    expect(lookUp[1]?.badge).toBeUndefined();
    const orders = appsFor(office("ceo")).find((one) => one.key === "orders");
    const theirs = allItems(orders?.groups.flatMap((group) => group.items) ?? []);
    expect(theirs.find((one) => one.to === "/quotations")).toMatchObject({ label: "Quotations" });
    expect(theirs.find((one) => one.to === "/quotations")?.badge).toBeUndefined();
  });
});

// The CEO's menu (docs/PLAN.md 39, Aryan, 7 Dec: "the left menu is odd and messy; things feel
// missing"): one short Reports group, every app's pages still there, a folder inside an app's
// folder shown as a folder and never as one dead link.
describe("the CEO's menu: Reports in one place, nothing an app holds lost", () => {
  const ceo = { ...medrep({ channel: null, title: "CEO" }), role: "ceo", roleLabel: "CEO" } as unknown as Me;
  const space = spaceFor(ceo, "/");
  const everything = allItems(space.groups.flatMap((group) => group.items));

  it("has All reports, Look it up and Create a report first under Reports", () => {
    const reports = space.groups.find((group) => group.title === "Reports")?.items ?? [];
    expect(reports.slice(0, 4).map((one) => [one.label, one.to])).toEqual([
      ["All reports", "/reports"],
      ["Look it up", "/reports/find"],
      ["Create a report", "/reports/new"],
      ["Top customers", "/key-reports/customers"],
    ]);
    // Each page is said once in the group.
    const said = reports.map((one) => one.to);
    expect(new Set(said).size).toBe(said.length);
  });

  it("keeps Finance's five clusters as folders, with Financial reports inside Accounting & BIR", () => {
    const finance = everything.find((one) => one.label === "Finance" && one.children);
    const clusters = (finance?.children ?? []).filter((one) => one.children);
    expect(clusters.map((one) => one.label)).toEqual(["Sales & Collections", "Purchases & Suppliers", "Expenses & Payroll", "Banking & Cash", "Accounting & BIR"]);
    const books = clusters.find((one) => one.label === "Accounting & BIR")?.children ?? [];
    expect(books.map((one) => one.to)).toEqual(expect.arrayContaining(["/books/reports", "/books/accounts", "/books/journals"]));
    // No folder is left with nothing in it, and none is a link with no page.
    for (const one of everything) {
      if (one.children) expect(one.children.length, one.label).toBeGreaterThan(0);
      else expect(one.to, one.label).toBeTruthy();
    }
  });

  it("still reaches every page of every app the CEO opens", () => {
    const reached = new Set(everything.map((one) => one.to).filter(Boolean));
    for (const app of appsFor(ceo)) {
      for (const page of allItems(app.groups.flatMap((group) => group.items))) {
        if (page.to) expect(reached.has(page.to), `${app.key}: ${page.label} (${page.to})`).toBe(true);
      }
    }
  });
});

describe("Sales Hub (PLAN 47; one app, 11 Dec 2026)", () => {
  const pagesOf = (space: Space) => allItems(space.groups.flatMap((group) => group.items)).map((one) => one.to);
  const lead = (seat: Seat, role: "team_lead" | "manager"): Me => ({ ...medrep(seat), role, roleLabel: role }) as unknown as Me;
  const sellers: Me[] = [
    ...Object.values(MEDREPS).map(medrep),
    lead({ channel: "RX", title: "PH Country Mentor", business: "RX" }, "manager"),
    lead({ channel: "TS", title: "Sales Coach", business: "RX" }, "team_lead"),
    lead({ channel: "HOSP", title: "Team Lead" }, "team_lead"),
    lead({ channel: "B2B", title: "B2B Head" }, "manager"),
  ];
  const titled = (space: Space, title: string) => space.groups.find((group) => group.title === title);

  it("loses no page: each one of a seller's menu is in Sales Hub, the CRM or the portal", () => {
    for (const me of sellers) {
      const shown = new Set([
        ...pagesOf(spaceFor(me, "/")),
        ...pagesOf(spaceFor({ ...me, workspace: "crm" } as Me, "/")),
        ...pagesOf(portalSpace(me)),
      ]);
      for (const page of pagesOf(wholeSellerMenu(me))) expect(shown.has(page), `${me.title}: ${page}`).toBe(true);
    }
  });

  it("gives Field its own app (PLAN 50): the field's pages leave Sales Hub and the CRM, no page lost", () => {
    for (const plain of sellers) {
      const me = { ...plain, field: true } as Me;
      const field = spaceFor({ ...me, workspace: "field" } as Me, "/");
      const shown = new Set([
        ...pagesOf(spaceFor({ ...me, workspace: "saleshub" } as Me, "/")),
        ...(me.role === "medrep" ? [] : pagesOf(spaceFor({ ...me, workspace: "crm" } as Me, "/"))),
        ...pagesOf(field),
        ...pagesOf(portalSpace(me)),
        // A field MedRep's Home is Today (15 Dec 2026), so My day (/field) is the Home itself.
        ...(me.role === "medrep" ? ["/field"] : []),
      ]);
      for (const page of pagesOf(wholeSellerMenu(me))) expect(shown.has(page), `${me.title}: ${page}`).toBe(true);
      expect(field.label, String(me.title)).toBe("Field");
      expect(allItems(field.groups[0]?.items ?? [])[0]).toMatchObject({ to: "/home", label: me.role === "medrep" ? "Today" : "Dashboard" });
      if (me.role === "medrep") expect(pagesOf(field), String(me.title)).toContain("/field/numbers");
      const hub = pagesOf(spaceFor({ ...me, workspace: "saleshub" } as Me, "/"));
      expect(hub.some((to) => sellerSectionOf(me, to) === "field"), String(me.title)).toBe(false);
      expect(spaceFor({ ...me, workspace: "field" } as Me, "/field/plan").label).toBe("Field");
    }
    const rep = { ...medrep(MEDREPS["Hospital CHC"] as Seat), field: true } as Me;
    expect(workspaceApps(rep).map((one) => one.key).slice(0, 2)).toEqual(["field", "saleshub"]);
    expect(workspaceApps(rep).some((one) => one.key === "crm")).toBe(false);
    // Their plain sign-in opens Field.
    expect(spaceFor(rep, "/").label).toBe("Field");
    // A field MedRep's customers open in Field, and the CRM's Visit button is Field's.
    expect(pagesOf(spaceFor({ ...rep, workspace: "field" } as Me, "/")).some((to) => sellerSectionOf(rep, to) === "customers")).toBe(true);
    const mentor = { ...lead({ channel: "RX", title: "PH Country Mentor", business: "RX" }, "manager"), field: true } as Me;
    expect(workspaceApps(mentor).map((one) => one.key)).toEqual(expect.arrayContaining(["saleshub", "crm", "field"]));
    // Without field people, nothing changes.
    expect(workspaceApps(medrep(MEDREPS["Hospital CHC"] as Seat)).some((one) => one.key === "field")).toBe(false);
  });

  it("has no PAP page in a company without PAP (our control panel's switch, 11 Dec)", () => {
    for (const me of sellers) {
      const without = { ...me, features: [] } as Me;
      expect(pagesOf(spaceFor(without, "/")).some((to) => to.startsWith("/pap")), String(me.title)).toBe(false);
      expect(spaceFor(without, "/").cta?.to.startsWith("/pap") ?? false).toBe(false);
    }
    const pap = Object.values(MEDREPS).map(medrep).find((one) => one.channel?.code === "PAP");
    if (pap) {
      expect(pagesOf(spaceFor(pap, "/")).some((to) => to.startsWith("/pap"))).toBe(true);
      expect(titled(spaceFor({ ...pap, features: [] } as Me, "/"), "PAP")).toBeUndefined();
    }
  });

  it("shows the app of the page: an order in Sales Hub, a customer in the CRM, Home in the app opened (PLAN 49)", () => {
    for (const me of sellers)
      for (const workspace of [null, "saleshub", "crm", "pap"]) {
        const at = (page: string) => spaceFor({ ...me, workspace } as Me, page).label;
        expect(at("/orders"), String(me.title)).toBe("Sales Hub");
        const theirCustomers = pagesOf(spaceFor({ ...me, workspace: "crm" } as Me, "/")).find((to) => to !== "/home" && !to.startsWith("/crm") && !to.startsWith("/messages"));
        if (theirCustomers) expect(at(theirCustomers.split("?")[0] ?? ""), `${me.title}: ${theirCustomers}`).toBe("CRM");
        expect(at("/home"), String(me.title)).toBe(workspace === "crm" ? "CRM" : "Sales Hub");
      }
  });

  it("keeps the selling in Sales Hub and the customers, doctors and visits in the CRM (PLAN 49)", () => {
    const chcMe = medrep(MEDREPS["Hospital CHC"] as Seat);
    const chc = spaceFor(chcMe, "/");
    const work = allItems(chc.groups[0]?.items ?? []).map((one) => one.to);
    expect(work.slice(0, 2)).toEqual(["/home", "/orders"]);
    expect(pagesOf(chc).some((to) => sellerSectionOf(chcMe, to) === "customers")).toBe(false);
    expect(chc.cta?.to).toBe("/orders/new");
    const crm = spaceFor({ ...chcMe, workspace: "crm" } as Me, "/");
    expect(crm.label).toBe("CRM");
    expect(pagesOf(crm)).toContain("/field/clients");
    expect(pagesOf(crm)).toContain("/crm/deals");
    expect(pagesOf(crm).some((to) => to.startsWith("/orders"))).toBe(false);
    expect(allItems(crm.groups[0]?.items ?? [])[0]).toMatchObject({ to: "/home", label: "Dashboard" });
  });

  it("gives PAP's people a PAP section, and the others their patients with PAP among their work", () => {
    const pap = spaceFor(medrep(MEDREPS["PAP MedRep"] as Seat), "/");
    expect(pagesOf({ ...pap, groups: [titled(pap, "PAP") as never] }).some((to) => to.startsWith("/pap"))).toBe(true);
    const rx = spaceFor(medrep(MEDREPS["Rx CHC"] as Seat), "/");
    expect(titled(rx, "PAP")).toBeUndefined();
    expect(pagesOf(rx).some((to) => to.startsWith("/pap"))).toBe(true);
  });

  it("names the team links My team, and leaves the team's leave to the portal", () => {
    const mentor = lead({ channel: "RX", title: "PH Country Mentor", business: "RX" }, "manager");
    expect(spaceFor(mentor, "/").groups.map((group) => group.title)).not.toContain("Team");
    expect(pagesOf(spaceFor(mentor, "/")).some((to) => to.startsWith("/hr/leave") || to.startsWith("/hr/attendance"))).toBe(false);
  });
});
