// My doctors, one page (Aryan, 29 Nov, as a MedRep: "My doctors and My prescriptions: why two
// separate pages?"). An Rx CHC switches between Doctors and Prescriptions on the one page; the
// Prescriptions part is what My prescriptions showed, the same figures (placed · invoiced, the two
// ways, the doctors who wrote, his HQ's doctor lists with "not paid yet"), at its own address,
// which /rx/business and the Home's line open. On each doctor's row his month by way says what is
// not paid yet, and a way pressed opens his orders on it. A head reading his own day has the doctors
// only, as before.
import type { KpiPanel, Me, MyHqDoctors, RxBusiness, RxDay } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { RxDoctorsPage } from "./rx";
import { MY_PRESCRIPTIONS, RxBusinessPage } from "./rx-business";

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

const day: RxDay = {
  today: "2026-11-29",
  seatId: 339,
  keepsList: true,
  tiers: [
    { tier: 1, doctors: 1, visitsDue: 4, visitsDone: 2 },
    { tier: 2, doctors: 0, visitsDue: 0, visitsDone: 0 },
    { tier: 3, doctors: 0, visitsDue: 0, visitsDone: 0 },
  ],
  doctors: [
    {
      customerId: 91001,
      name: "Dr. Walk Test",
      city: "Manila",
      phone: null,
      specialty: null,
      tier: 1,
      visits: 2,
      due: 4,
      lastVisit: "2026-11-28",
      nextVisit: "2026-12-01",
      lastOrder: "2026-11-29",
      refillOn: "2026-12-06",
      prc: "7654321",
      lastMonth: false,
      thisMonth: true,
      light: "green",
    },
  ],
  chase: [],
  pap: { pending: 0, approved: 0, owed: 0, rows: [] },
};

const walk = { key: "cus:91001", name: "Dr. Walk Test", customerId: 91001, prc: "7654321", hospital: null, lastOn: "2026-11-29" };
const hq: MyHqDoctors = {
  seatId: 339,
  hq: "TAFT",
  month: "2026-11",
  day: "2026-11-29",
  // His November: referral ₱26.5K (6 orders), ₱26.1K not paid yet; dispense ₱40.3K, ₱211 not paid yet.
  referral: [{ ...walk, orders: 6, value: 2_650_000, month: { orders: 6, value: 2_650_000 }, pending: 2_610_000 }],
  dispense: [{ ...walk, orders: 6, value: 4_030_000, month: { orders: 6, value: 4_030_000 }, pending: 21_100 }],
  noDoctor: {
    referral: { orders: 0, value: 0, month: { orders: 0, value: 0 } },
    dispense: { orders: 0, value: 0, month: { orders: 0, value: 0 } },
  },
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
  doctorsMonth: [{ key: "cus:91001", name: "Dr. Walk Test", customerId: 91001, prc: "7654321", hqs: ["TAFT"], orders: 12, value: 6_680_000, lastOn: "2026-11-29", isNew: true }],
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

const draw = (who: Me, at: string, page = <RxDoctorsPage />) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, who);
  queries.setQueryData(["rx", "day"], day);
  queries.setQueryData(["headquarters", "mine", "doctors"], hq);
  queries.setQueryData(["rx", "business", ""], business);
  queries.setQueryData(["kpis", "me", "2026-11", "month"], kpis);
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
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

describe("My doctors, one page for an Rx CHC", () => {
  it("opens on his doctors, with the switch to his prescriptions", () => {
    const html = draw(marwin, "/rx/doctors");
    const text = words(html);
    expect(text).toContain("My doctors | 1 doctor on my list");
    expect(text).toContain("Doctors | Prescriptions");
    expect(html).toMatch(/aria-selected="true"[^>]*>Doctors</);
    expect(text).toContain("To chase");
  });

  it("says on each doctor's row what is not paid yet by way, each way opening his orders", () => {
    const text = words(draw(marwin, "/rx/doctors"));
    // The same figures as the Prescriptions part's lists: November by way, and not paid yet.
    expect(text).toContain("Referral · Nov | ₱26.5K | · 6 orders | ₱26.1K not paid yet");
    expect(text).toContain("Dispense · Nov | ₱40.3K | · 6 orders | ₱211 not paid yet");
  });

  it("holds what My prescriptions showed, the same figures, on its Prescriptions part", () => {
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
    // His HQ's two doctor lists, the 12 months and what is not paid yet.
    expect(text).toContain("TAFT · my doctors");
    expect(text).toContain("₱26.5K in 12 months | · ₱26.1K not paid yet");
    expect(text).toContain("Orders counted up to Nov 29");
    // The doctors' part isn't drawn under it.
    expect(text).not.toContain("To chase");
  });

  it("leaves a head's own day with his doctors only, no switch", () => {
    const text = words(draw(javed, MY_PRESCRIPTIONS));
    expect(text).not.toContain("Doctors | Prescriptions");
    expect(text).toContain("To chase");
  });

  it("keeps /rx/business as a lead's Prescription sales; an Rx CHC's opens My doctors' part", () => {
    expect(words(draw(javed, "/rx/business", <RxBusinessPage />))).toContain("Prescription sales");
    // An Rx CHC's is sent on to My doctors (a redirect: nothing of the old page is drawn).
    expect(words(draw(marwin, "/rx/business", <RxBusinessPage />))).not.toContain("My prescriptions");
  });
});
