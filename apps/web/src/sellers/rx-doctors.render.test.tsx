// My doctors, one page (Aryan, 29 Nov, as a MedRep: "My doctors and My prescriptions: why two
// separate pages?"). An Rx CHC switches between Doctors and Prescriptions on the one page; the
// Prescriptions part is what My prescriptions showed, the same figures (placed · invoiced, the two
// ways, the doctors who wrote), at its own address, which /rx/business and the Home's line open.
//
// 29 Nov, night (the doctor master Aryan saw, built): the Doctors part is one list, a bar a doctor,
// drawn here with the design's own figures (Marwin's eight doctors): the summary, the parts with
// their counts (each count is its list), one name twice told apart by the PRC, how he buys now, the
// flags only when true; "Tier" said nowhere: visits a month (the route, My day's picker).
import type { KpiPanel, Me, MyHqDoctors, RxBusiness, RxDay, RxDoctorBar, RxDoctorChip, RxDoctorList } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { pickLine } from "../mr/plan";
import { CHIP_ADDRESS, listDoctors, RxDoctorsPage } from "./rx";
import { MY_PRESCRIPTIONS, RxBusinessPage } from "./rx-business";
import { routeDetail, whyOnRoute } from "./rx-route";

const person = (over: Partial<Me>): Me =>
  ({
    id: 603,
    name: "Marwin Dy",
    email: null,
    title: "Rx CHC",
    role: "medrep",
    roleLabel: "MedRep",
    channel: { code: "RX", name: "Doctors", division: null },
    business: "RX",
    divisions: ["RX Business"],
    reportsTo: null,
    ...over,
  }) as unknown as Me;
const marwin = person({});
const javed = person({ id: 563, name: "Javed Shaikh", role: "manager", roleLabel: "Head", title: "PH Country Mentor" });

const MONTHS = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const months = (oct: [number, number], nov: [number, number]) =>
  MONTHS.map((month) => ({
    month,
    dispense: month === "2026-10" ? oct[0] : month === "2026-11" ? nov[0] : 0,
    referral: month === "2026-10" ? oct[1] : month === "2026-11" ? nov[1] : 0,
  }));
const bar = (over: Partial<RxDoctorBar> & Pick<RxDoctorBar, "customerId" | "name" | "prc" | "in">): RxDoctorBar => ({
  key: `cus:${over.customerId}`,
  hqs: [],
  yearPatients: 0,
  hospital: null,
  city: "Manila",
  phone: null,
  tier: null,
  perMonth: null,
  visits: 0,
  lastVisit: null,
  nextVisit: null,
  month: { dispense: { value: 0, orders: 0 }, referral: { value: 0, orders: 0, patients: 0 } },
  year: 0,
  months: months([0, 0], [0, 0]),
  buys: { now: "none", before: "none", last: null },
  ways: null,
  refillOn: null,
  refillSet: false,
  usualGap: null,
  light: "green",
  dropped: null,
  notPaid: 0,
  withFinance: 0,
  agencies: 0,
  pap: 0,
  isNew: false,
  ...over,
});
const dispenseOnly = (value: number) => ({ dispense: { value, orders: 1 }, referral: { value: 0, orders: 0, patients: 0 } });

// The design's eight doctors, in the route's order (Marwin, 29 Nov).
const doctors: RxDoctorBar[] = [
  bar({
    customerId: 92203,
    name: "Dr. D2 Check One",
    prc: "7702901",
    month: dispenseOnly(3300),
    year: 3300,
    months: months([0, 0], [3300, 0]),
    buys: { now: "dispense", before: "none", last: null },
    ways: "dispense",
    refillOn: "2026-11-29",
    refillSet: true,
    light: "red",
    isNew: true,
    in: ["all", "refillDue", "new", "notListed"],
  }),
  bar({
    customerId: 92109,
    name: "Dr. Mr2 Unlisted",
    prc: "1234504",
    year: 100000,
    months: months([100000, 0], [0, 0]),
    buys: { now: "none", before: "dispense", last: "dispense" },
    ways: "dispense",
    refillOn: "2026-11-12",
    light: "red",
    dropped: { value: 100000, orders: 1 },
    in: ["all", "refillDue", "dropped", "notListed"],
  }),
  bar({
    customerId: 91939,
    name: "Dr. Walk Test",
    prc: "7654321",
    tier: 1,
    perMonth: 4,
    visits: 2,
    lastVisit: "2026-11-29",
    nextVisit: "2026-12-01",
    month: { dispense: { value: 4_028_226, orders: 6 }, referral: { value: 2_648_198, orders: 6, patients: 5 } },
    year: 6_676_424,
    months: months([0, 0], [4_028_226, 2_648_198]),
    buys: { now: "both", before: "none", last: null },
    ways: "both",
    refillOn: "2026-12-06",
    usualGap: 7,
    notPaid: 2_608_639,
    withFinance: 21_126,
    agencies: 2_608_639,
    pap: 3,
    isNew: true,
    in: ["all", "toSee", "notPaid", "new"],
  }),
  bar({
    customerId: 92104,
    name: "Dr. Mr2 Tier Two",
    prc: "1234502",
    tier: 2,
    perMonth: 2,
    month: { dispense: { value: 3510, orders: 1 }, referral: { value: 2_587_080, orders: 1, patients: 1 } },
    year: 2_590_590,
    months: months([0, 0], [3510, 2_587_080]),
    buys: { now: "both", before: "none", last: null },
    ways: "both",
    refillOn: "2026-12-14",
    refillSet: true,
    notPaid: 2_387_080,
    agencies: 2_387_080,
    pap: 1,
    isNew: true,
    in: ["all", "toSee", "notPaid", "new"],
  }),
  bar({
    customerId: 92105,
    name: "Dr. Mr3 Second",
    prc: "7700301",
    hospital: "Mr3 Test Hospital",
    tier: 2,
    perMonth: 2,
    visits: 1,
    lastVisit: "2026-11-29",
    nextVisit: "2026-12-01",
    month: { dispense: { value: 3510, orders: 1 }, referral: { value: 5400, orders: 1, patients: 1 } },
    year: 8910,
    months: months([0, 0], [3510, 5400]),
    buys: { now: "both", before: "none", last: null },
    ways: "both",
    refillOn: "2026-12-27",
    isNew: true,
    in: ["all", "toSee", "new"],
  }),
  bar({
    customerId: 92107,
    name: "Dr. Mr2 Tier Three",
    prc: "1234503",
    tier: 3,
    perMonth: 1,
    nextVisit: "2026-11-29",
    month: { dispense: { value: 0, orders: 0 }, referral: { value: 7500, orders: 1, patients: 1 } },
    year: 57500,
    months: months([50000, 0], [0, 7500]),
    buys: { now: "referral", before: "dispense", last: null },
    ways: "both",
    refillOn: "2027-01-06",
    in: ["all", "toSee"],
  }),
  bar({
    customerId: 92112,
    name: "Dr. Mr2 Same Name",
    prc: "1234511",
    month: dispenseOnly(3510),
    year: 3510,
    months: months([0, 0], [3510, 0]),
    buys: { now: "dispense", before: "none", last: null },
    ways: "dispense",
    refillOn: "2026-12-27",
    isNew: true,
    in: ["all", "new", "notListed"],
  }),
  bar({
    customerId: 92113,
    name: "Dr. Mr2 Same Name",
    prc: "1234512",
    city: "Makati",
    month: dispenseOnly(3510),
    year: 3510,
    months: months([0, 0], [3510, 0]),
    buys: { now: "dispense", before: "none", last: null },
    ways: "dispense",
    refillOn: "2026-12-27",
    isNew: true,
    in: ["all", "new", "notListed"],
  }),
];
const CHIPS: RxDoctorChip[] = ["all", "toSee", "refillDue", "dropped", "notPaid", "new", "notListed"];
const list: RxDoctorList = {
  today: "2026-11-29",
  month: "2026-11",
  keepsList: true,
  summary: {
    doctors: 8,
    listed: 4,
    visits: { done: 3, due: 9, four: 1, two: 2, one: 1 },
    dispense: { value: 4_045_566, orders: 11, doctors: 6 },
    referral: { value: 5_248_178, orders: 9, patients: 8, byLetter: 5_217_000 },
    notPaid: { value: 4_995_719, doctors: 2, agencies: 4_995_719 },
  },
  counts: Object.fromEntries(CHIPS.map((chip) => [chip, doctors.filter((one) => one.in.includes(chip)).length])) as Record<RxDoctorChip, number>,
  ways: { dispense: 4, referral: 0, both: 4 },
  doctors,
};

const part = (orders: number, value: number) => ({ orders, value });
const pay = { prepaid: part(0, 0), cod: part(0, 0), terms: { ...part(0, 0), byDays: [] }, unknown: part(0, 0) };
const business = {
  today: "2026-11-29",
  summary: {
    prescriptions: 12,
    prescribers: 1,
    newPrescribers: 1,
    value: 6_680_000,
    visitsToday: 0,
    visitsDoneToday: 0,
    glOpen: 0,
    glOpenAmount: 0,
    glPaid: 0,
    lastOrderOn: "2026-11-29",
  },
  people: [],
  doctors: [],
  ways: {
    month: "2026-11",
    from: "2026-11-01",
    to: "2026-11-29",
    lastOrderOn: "2026-11-29",
    orders: 12,
    value: 6_680_000,
    referral: { ...part(6, 2_650_000), patients: 5, doctors: 1, roads: { regular: part(6, 2_650_000), senior: part(0, 0), gl: part(0, 0) }, pay },
    dispense: { ...part(6, 4_030_000), doctors: 1, pay },
    others: { ...part(0, 0), list: [] },
    people: [],
  },
  doctorsMonth: [{ key: "cus:91939", name: "Dr. Walk Test", customerId: 91939, prc: "7654321", hqs: ["TAFT"], orders: 12, value: 6_680_000, lastOn: "2026-11-29", isNew: true }],
  letters: [],
} as unknown as RxBusiness;
const kpis = {
  month: "2026-11",
  today: "2026-11-29",
  running: true,
  day: null,
  own: { sales: 6_600_000, ordersInvoiced: 11, waitingOrders: 1, waitingSales: 80_000 },
  team: null,
  ownDay: null,
  teamDay: null,
  dayOrders: [],
} as unknown as KpiPanel;
const none = { orders: 0, value: 0, month: { orders: 0, value: 0 } };
const hq: MyHqDoctors = {
  seatId: 537,
  hq: "TAFT",
  month: "2026-11",
  day: "2026-11-29",
  referral: [],
  dispense: [],
  noDoctor: { referral: { orders: 2, value: 12_000, month: { orders: 1, value: 6000 } }, dispense: none },
};

const draw = (who: Me, at: string, page = <RxDoctorsPage />, data = list) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, who);
  queries.setQueryData(["rx", "doctors", "list"], data);
  queries.setQueryData(["rx", "business", ""], business);
  queries.setQueryData(["kpis", "me", "2026-11", "month"], kpis);
  queries.setQueryData(["headquarters", "mine", "doctors"], hq);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[at]}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The page's words in order, each piece of text apart. */
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");
/** The doctors' bars drawn for the phone (each bar is drawn for the computer too, as a row). */
const barsOf = (html: string) => [...html.matchAll(/<li[^>]*data-doctor="([^"]+)"/g)].map((found) => found[1]);

describe("My doctors, one page for an Rx CHC", () => {
  it("opens on his doctors' list with the month on top and the switch to his prescriptions", () => {
    const html = draw(marwin, "/rx/doctors");
    const text = words(html);
    expect(text).toContain("My doctors | 8 doctors · 4 on my list · November so far");
    expect(text).toContain("Doctors | Prescriptions");
    expect(html).toMatch(/aria-selected="true"[^>]*>Doctors</);
    expect(text).toContain("Add | new | doctor | Doctors | Prescriptions");
    // The summary: visits of his visits a month, the two ways, what is not paid yet.
    expect(text).toContain("Visits | this month | 3 | of 9 | 4 a month 1 · 2 a month 2 · once 1");
    expect(text).toContain("Dispense | · Nov | ₱40.5K | 11 orders · | 6 doctors bought");
    expect(text).toContain("Referral | · Nov | ₱52.5K | 9 orders · | 8 patients");
    expect(text).toContain("· ₱52.2K by letter");
    expect(text).toContain("Not paid yet | ₱50K | 2 doctors · agencies owe ₱50K");
    // Every doctor, in the route's order; "Tier" said nowhere.
    expect(barsOf(html)).toEqual(doctors.map((one) => one.key));
    expect(text).not.toMatch(/\bTier [123]\b|\bT[123] /);
  });

  it("gives each part its count, and the count is the list it opens", () => {
    const text = words(draw(marwin, "/rx/doctors"));
    expect(text).toContain("All 8 | To see 4 | Refill due 2 | Buying dropped 1 | Not paid yet 2 | New 6 | Not on my list 4");
    expect(text).toContain("Way: | Any | · | Dispense 4 | · | Referral 0 | · | Both 4");
    for (const chip of CHIPS) {
      const html = draw(marwin, `/rx/doctors?show=${CHIP_ADDRESS[chip]}`);
      // The part picked says its count; the bars drawn under it are that many, and the very ones.
      const said = [...html.replace(/<!-- -->/g, "").matchAll(/aria-selected="true"[^>]*>([^<]+?) (\d+)</g)].map((found) => Number(found[2]));
      expect(said).toEqual([list.counts[chip]]);
      expect(barsOf(html)).toEqual(doctors.filter((one) => one.in.includes(chip)).map((one) => one.key));
    }
    // With a way picked, each part counts that way's doctors only, and still lists what it counts.
    const both = listDoctors(doctors, { chip: "all", way: "both", sort: "needs", typed: "" });
    expect(both.shown.map((one) => one.name)).toEqual(["Dr. Walk Test", "Dr. Mr2 Tier Two", "Dr. Mr3 Second", "Dr. Mr2 Tier Three"]);
    for (const chip of CHIPS)
      expect(both.chipCount(chip)).toBe(listDoctors(doctors, { chip, way: "both", sort: "needs", typed: "" }).shown.length);
    expect(listDoctors(doctors, { chip: "new", way: "any", sort: "needs", typed: "" }).wayCount("dispense")).toBe(3);
  });

  it("draws each bar as the design does, the flags only when true", () => {
    const text = words(draw(marwin, "/rx/doctors"));
    // Dr. Walk Test: on his list 4 a month, both ways, what is not paid, with Finance, his PAP patients.
    expect(text).toContain(
      "Dr. Walk Test | Both ways | PRC 7654321 · Manila · | add hospital | 2 of 4 | · last 29 Nov · next Tue 1 Dec | Nov | ₱40.3K | ₱26.5K | · 5 patients | 12 mo ₱66.8K | ₱26.1K not paid yet | 3 PAP patients | ₱211 with Finance | Refill 6 Dec | New",
    );
    // Not on his list, a refill set by hand due today, New.
    expect(text).toContain("Dr. D2 Check One | Dispense | PRC 7702901 · Manila · | add hospital | Not on my list | · never visited | Nov | ₱33 | · 1 order | — | 12 mo ₱33 | Refill due today (set by hand) | New");
    // He stopped: late refill, buying dropped, "none in Nov".
    expect(text).toContain("Dr. Mr2 Unlisted | Dispense · none in Nov");
    expect(text).toContain("Refill late since 12 Nov | No order in Nov · ₱1,000 in Oct");
    // A shift from dispense to referral; a visit planned today.
    expect(text).toContain("Dr. Mr2 Tier Three | Dispense → Referral");
    expect(text).toContain("0 of 1 | · visit planned today");
    expect(text).toContain("0 of 2 | · never visited · none planned");
    // His hospital when known; the computer's row says the usual gap and the six months.
    expect(text).toContain("PRC 7700301 · Mr3 Test Hospital · Manila");
    expect(text).toContain("6 Dec | every 7 days");
    expect(text).toContain("Dispense → Referral | since Nov");
    expect(text).toContain("The small bars are his last six months (Jun–Nov)");
  });

  it("keeps two doctors of one name apart, found by their PRC", () => {
    const text = words(draw(marwin, "/rx/doctors?show=not-listed"));
    expect(text).toContain("Dr. Mr2 Same Name | Dispense | PRC 1234511 · Manila");
    expect(text).toContain("Dr. Mr2 Same Name | Dispense | PRC 1234512 · Makati");
    const found = listDoctors(doctors, { chip: "all", way: "any", sort: "needs", typed: "1234512" }).shown;
    expect(found.map((one) => [one.name, one.prc, one.city])).toEqual([["Dr. Mr2 Same Name", "1234512", "Makati"]]);
    expect(listDoctors(doctors, { chip: "all", way: "any", sort: "name", typed: "same name" }).shown.map((one) => one.prc)).toEqual(["1234511", "1234512"]);
  });

  it("holds what My prescriptions showed on its Prescriptions part; its doctor lists are the bars now", () => {
    expect(MY_PRESCRIPTIONS).toBe("/rx/doctors?view=prescriptions");
    const html = draw(marwin, MY_PRESCRIPTIONS);
    const text = words(html);
    expect(html).toMatch(/aria-selected="true"[^>]*>Prescriptions</);
    expect(text).toContain("My doctors | This month's sales through your doctors");
    // Placed · invoiced, and what waits for approval.
    expect(text).toContain("November so far | placed | ₱66,800 | 12 orders | invoiced | ₱66,000 | 11 orders, without VAT");
    expect(text).toContain("1 order (₱800) is waiting for approval");
    // The two ways and the doctors who wrote, named.
    expect(text).toContain("Doctor referral | ₱26.5K | placed | 6 orders · 5 patients");
    expect(text).toContain("Doctor dispense | ₱40.3K | placed | 6 orders · 1 doctor bought");
    expect(text).toContain("1 doctor wrote this month, 1 new | Dr. Walk Test | New");
    // The HQ's two lists folded into the bars; what they held with no doctor named stays said.
    expect(text).not.toContain("TAFT · my doctors");
    expect(text).toContain("With no doctor named, so on no doctor's bar: Doctor referral: 2 orders (₱120) in 12 months, ₱60 this month.");
    expect(text).toContain("Orders counted up to Nov 29");
    // The doctors' part isn't drawn under it.
    expect(text).not.toContain("Not on my list");
  });

  it("leaves a head's own day with his doctors only: no switch, no list to keep", () => {
    const html = draw(javed, MY_PRESCRIPTIONS, <RxDoctorsPage />, { ...list, keepsList: false });
    const text = words(html);
    expect(text).not.toContain("Doctors | Prescriptions");
    expect(text).not.toContain("Add | new | doctor");
    expect(barsOf(html).length).toBe(8);
  });

  it("keeps /rx/business as a lead's Prescription sales; an Rx CHC's opens My doctors' part", () => {
    expect(words(draw(javed, "/rx/business", <RxBusinessPage />))).toContain("Prescription sales");
    // An Rx CHC's is sent on to My doctors (a redirect: nothing of the old page is drawn).
    expect(words(draw(marwin, "/rx/business", <RxBusinessPage />))).not.toContain("My prescriptions");
  });
});

describe("visits a month, never Tier (the doctor master, 29 Nov)", () => {
  const day = (over: Partial<RxDay["doctors"][number]>): RxDay["doctors"][number] => ({
    customerId: 92104,
    name: "Dr. Mr2 Tier Two",
    city: "Manila",
    phone: null,
    specialty: null,
    tier: 2,
    visits: 0,
    due: 2,
    lastVisit: null,
    nextVisit: null,
    lastOrder: "2026-11-29",
    refillOn: "2026-12-14",
    lastMonth: false,
    thisMonth: true,
    light: "green",
    ...over,
  });
  it("says Today's route's reason as visits of his visits a month", () => {
    expect(whyOnRoute(day({}), "2026-11-29").word).toBe("Behind on visits: 0 of 2");
    expect(routeDetail(day({}))).toBeNull();
    expect(routeDetail(day({ light: "red", tier: 1, due: 4, visits: 2 }))).toBe("4 a month · 2 done");
    expect(routeDetail(day({ light: "yellow", tier: 3, due: 1 }))).toBe("once a month · 0 done");
    expect(routeDetail(day({ tier: null, due: 0, light: "red" }))).toBe("not on my list");
  });
  it("says My day's picker line as visits a month and done", () => {
    const row = { city: "Manila", specialty: null, detail: null, visitsThisMonth: 0, assignedTo: null } as unknown as Parameters<typeof pickLine>[0];
    expect(pickLine(row, day({}), 603, "2026-11-29")).toBe("2 a month · 0 done · refill 14 Dec · Manila");
    expect(pickLine(row, day({ tier: null, due: 0 }), 603, "2026-11-29")).toBe("Manila");
    expect(pickLine({ ...row, specialty: "Cardiology" } as typeof row, day({ tier: null, due: 0 }), 603, "2026-11-29")).toBe("Cardiology · Manila");
  });
});
