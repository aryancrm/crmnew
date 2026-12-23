// A doctor's page, the master (29 Nov, the doctor master Aryan saw), as it draws: his way of buying
// on his head ("Both ways", "Dispense → Referral", "none in Nov"), his visits a month with who else
// came, this month in four boxes with what is not paid yet said by who is to pay (Finance's part
// apart), his orders in one list whose way switch counts its lists, the cancelled apart, and the
// patients he sent each once, a guarantee-letter case without an order too.
import type { CustomerDoctor, CustomerPage, DoctorOrderRow, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import type { useCustomerWork } from "./customer-work";
import { buysWords, DoctorMaster, moneyWord, notPaidWords, patientsOf, wayChip } from "./doctor-master";

const row = (over: Partial<DoctorOrderRow>): DoctorOrderRow => ({
  orderId: 1,
  code: "2MG-T1",
  day: "2026-11-29",
  way: "dispense",
  source: "Doctor order",
  patientId: null,
  patient: null,
  medicines: "AmloGet 10 mg ×30 +30 free",
  value: 3510,
  step: "Delivered",
  status: "completed",
  pending: 0,
  invoiced: true,
  withFinance: false,
  letter: false,
  agency: null,
  dueOn: "2026-11-29",
  hq: "TAFT",
  person: "Marwin Dy",
  ...over,
});

const months = (last: Partial<CustomerDoctor["months"][number]>, before: Partial<CustomerDoctor["months"][number]> = {}) =>
  ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map(
    (month) => ({
      month,
      dispense: 0,
      referral: 0,
      dispenseOrders: 0,
      referralOrders: 0,
      ...(month === "2026-11" ? last : month === "2026-10" ? before : {}),
    }),
  );

const master = (over: Partial<CustomerDoctor>): CustomerDoctor => ({
  month: "2026-11",
  since: "2025-12-01",
  firstOn: "2026-11-28",
  isNew: true,
  buys: { now: "both", before: "none" },
  months: months({ dispense: 13573, referral: 2587080, dispenseOrders: 2, referralOrders: 1 }),
  thisMonth: { dispense: { orders: 2, value: 13573 }, referral: { orders: 1, value: 2587080, patients: 1 } },
  year: { dispense: { orders: 2, value: 13573 }, referral: { orders: 1, value: 2587080, patients: 1 } },
  money: { notPaid: 2587080, agencies: 2587080, letters: 1, patients: 0, clinic: 0, withFinance: 10563 },
  orders: [
    row({ orderId: 3, code: "2MG-T3", way: "referral", source: "PCSO", patientId: 92243, patient: "I1 Patient Taft GL", medicines: null, value: 2587080, pending: 2587080, letter: true, agency: "PCSO", dueOn: "2027-01-28" }),
    row({ orderId: 2, code: "2MG-T2", value: 10563, step: "With Finance", status: "finance_check", pending: 10563, withFinance: true, medicines: "AnnaGet 1mg ×1 +1 free" }),
    row({}),
  ],
  cancelled: [{ orderId: 9, code: "2MG-T9", day: "2026-11-28", value: 3090, way: "dispense", patient: null }],
  older: { orders: 0, value: 0 },
  hqs: [{ seatId: 537, hq: "TAFT", person: "Marwin Dy", orders: 3, value: 2600653 }],
  pap: [
    { id: 304, code: "ENQ-00023", patientId: 92243, patient: "I1 Patient Taft GL", agency: "PCSO", state: "open", appliedOn: "2026-11-29", letterOn: "2026-11-29", orderId: 3, orderCode: "2MG-T3", owed: 2587080, dueOn: "2027-01-28", opens: true },
    { id: 265, code: "ENQ-00016", patientId: null, patient: "D1 Test Letter Patient", agency: "PCSO", state: "open", appliedOn: null, letterOn: null, orderId: null, orderCode: null, owed: 0, dueOn: null, opens: true },
  ],
  visits: {
    canSet: true,
    lists: [{ seatId: 537, tier: 1, visits: 4, hq: "TAFT", personId: 603, person: "Marwin Dy", done: 2, mine: true }],
    month: [
      { id: 167, day: "2026-11-29", personId: 603, person: "Marwin Dy" },
      { id: 133, day: "2026-11-28", personId: 563, person: "Javed Shaikh" },
      { id: 67, day: "2026-11-28", personId: 603, person: "Marwin Dy" },
    ],
    next: { id: 169, day: "2026-12-01", personId: 603, person: "Marwin Dy" },
    last: "2026-11-29",
    rows: [
      { id: 169, day: "2026-12-01", status: "planned", personId: 603, person: "Marwin Dy", objectives: [], meeting: null, outcome: null, note: null, orders: [] },
      { id: 167, day: "2026-11-29", status: "done", personId: 603, person: "Marwin Dy", objectives: ["promotion"], meeting: "met", outcome: "follow_up", note: "with Honey, follow-up on 2 Dec", orders: [] },
    ],
    samples: [],
  },
  ...over,
});

const page = (doctor: CustomerDoctor): CustomerPage =>
  ({
    today: "2026-11-30",
    can: { add: true, manage: false, credit: false, money: true },
    kinds: [{ key: "doctor", label: "Doctor", plural: "Doctors" }],
    customer: {
      id: 91939,
      code: "CUS-91939",
      kind: "doctor",
      name: "Dr. Walk Test",
      licenceNo: "7654321",
      channel: "RX Business",
      hq: "TAFT",
      specialty: null,
      worksAt: null,
      worksAtId: null,
      address: null,
      city: "Manila",
      phone: "0917 555 0101",
      email: null,
      review: "ok",
      reviewedBy: "Aljean Carno",
      licenceState: "none",
      addedAt: "2026-11-28T04:50:00Z",
      addedBy: "Marwin Dy",
      creditLimit: null,
      paymentTerms: "advance",
      paymentDays: null,
      letter: null,
    },
    line: [
      { name: "Marwin Dy", title: "Rx CHC", role: "medrep" },
      { name: "Honey Cordero", title: "Sales Coach", role: "team_lead" },
    ],
    sellers: { field: "Marwin Dy", office: null },
    dealtWith: null,
    totals: { orders: 2, bought: 14073, owed: 0, overdue: 0, teamOverdue: null, zohoOwed: 0, zohoOverdue: 0, zohoDays: 0, paid: 3510, firstOrderAt: null, lastOrderAt: null },
    orders: [],
    medicines: [],
    invoices: [],
    payments: [],
    refunds: [],
    cases: null,
    events: [],
    points: null,
    refill: { lastOn: null, orders: 0, usual: 0, suggestedOn: null, setOn: null, note: null, setBy: null, setAt: null, nextOn: null, canSet: false },
    calls: { count: 1, rows: [{ id: 67, at: "2026-11-28 22:17", person: "Marwin Dy", personId: 603, customer: "Dr. Walk Test", customerId: 91939, outcome: "reached", note: "Flow test call", nextOn: null }] },
    doctor,
  }) as unknown as CustomerPage;

const work = {
  seller: "rx",
  field: undefined,
  can: { order: true, visit: true, call: true, directions: true },
  run: () => {},
  directionsHref: "https://www.google.com/maps/search/?api=1&query=Dr.%20Walk%20Test",
  dialogs: null,
  actions: [],
  steps: [],
} as unknown as ReturnType<typeof useCustomerWork>;

const words = (data: CustomerPage) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, { id: 603, name: "Marwin Dy", role: "medrep", channel: { code: "RX", name: "Doctors", division: null } } as unknown as Me);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/customers/91939"]}>
        <DoctorMaster data={data} work={work} back={{ label: "My doctors", to: "/rx/doctors" }} fromRefills={null} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");
};

describe("a doctor's way of buying, in words", () => {
  it("says his way this month, a change from last month as one, and a stop", () => {
    expect(wayChip({ now: "both", before: "none" }, "2026-11")).toEqual({ label: "Both ways", tone: "b" });
    expect(wayChip({ now: "referral", before: "dispense" }, "2026-11")).toEqual({ label: "Dispense → Referral", tone: "s" });
    expect(wayChip({ now: "none", before: "dispense" }, "2026-11")).toEqual({ label: "Dispense · none in Nov", tone: "d" });
    expect(wayChip({ now: "none", before: "none" }, "2026-11")).toBeNull();
  });

  it("tells the change by month, his clinic's and his patients'", () => {
    const shifted = master({
      firstOn: "2026-10-20",
      isNew: false,
      buys: { now: "referral", before: "dispense" },
      months: months({ referral: 7500, referralOrders: 1 }, { dispense: 50000, dispenseOrders: 1 }),
    });
    expect(buysWords(shifted)).toBe(
      "Dispense → Referral: October his clinic bought ₱500; November a patient he sent bought ₱75, his clinic nothing. Press a month for its orders.",
    );
    expect(buysWords(master({}))).toBe("Buys both ways since his first order, 28 Nov. Press a month for its orders.");
  });

  it("says who is to pay what is not paid yet, Finance's part apart, and each order's money", () => {
    expect(notPaidWords(master({}).money)).toBe("the agencies, 1 letter · his clinic ₱0 · ₱105.63 with Finance");
    expect(notPaidWords({ notPaid: 26000, agencies: 25000, letters: 2, patients: 1000, clinic: 0, withFinance: 0 })).toBe(
      "the agencies ₱250 (2 letters) · patients ₱10 · his clinic ₱0",
    );
    const [letter, finance, paid] = master({}).orders as [DoctorOrderRow, DoctorOrderRow, DoctorOrderRow];
    expect(moneyWord(letter)?.word).toBe("agency owes ₱25,870.80");
    expect(moneyWord(finance)?.word).toBe("paid in advance, being checked");
    expect(moneyWord(paid)?.word).toBe("Paid");
    expect(moneyWord(row({ invoiced: false, pending: 0 }))?.word).toBe("not invoiced yet");
  });

  it("lists each patient he sent once, a letter case without an order too", () => {
    const patients = patientsOf(master({}));
    expect(patients.map((one) => [one.name, one.orders.length, one.letter, one.pending])).toEqual([
      ["I1 Patient Taft GL", 1, "PCSO letter", 2587080],
      ["D1 Test Letter Patient", 0, "PCSO letter", 0],
    ]);
  });
});

describe("a doctor's page as it draws", () => {
  const text = words(page(master({})));

  it("leads with who he is, how he buys and his visits a month", () => {
    expect(text).toContain("Dr. Walk Test | PRC 7654321");
    expect(text).toContain("Both ways | New this month");
    expect(text).toContain("Visits a month | 4 | 2 | 1 | Off | 2 of 4 | this month · next Tue 1 Dec");
    expect(text).toContain("Visit | Visit | Order ▾ | New order ▾ | Log a call | Log a phone call | More");
  });

  it("says what waits, then this month in four boxes, each figure once", () => {
    expect(text).toContain("2MG-T2 with Finance | · paid in advance, being checked | Open");
    expect(text).toContain("Visits | · Nov | 2 of 4 | + Javed came 28 Nov");
    expect(text).toContain("Dispense | · Nov | ₱136 | ₱135.73 | 2 orders his clinic | bought");
    expect(text).toContain("Referral | · Nov | ₱25.9K | ₱25,870.80 | 1 order · 1 patient | he sent");
    expect(text).toContain("Not paid yet | ₱25.9K | ₱25,870.80 | the agencies, 1 letter · his clinic ₱0 · ₱105.63 with Finance");
  });

  it("lists his orders once with a way switch that counts its lists, the cancelled apart", () => {
    expect(text).toContain("All | All | 3 | His clinic | His clinic | 2 | Patients | Patients he sent | 1");
    expect(text).toContain("Cancelled 1, not counted");
    expect(text).toContain("2MG-T3 | · 29 Nov | ● Referral | I1 Patient Taft GL · PCSO letter | ₱25,870.80 | Delivered | agency owes ₱25,870.80");
    expect(text).toContain("2MG-T2 | · 29 Nov | ● Dispense | AnnaGet 1mg ×1 +1 free | ₱105.63 | With Finance | paid in advance, being checked");
  });

  it("names the patients he sent, his visits and calls in one line of time", () => {
    expect(text).toContain("Patients he sent · 2");
    expect(text).toContain("1 order ₱25,870.80 · 29 Nov · | agency owes ₱25,870.80 by 28 Jan 2027");
    expect(text).toContain("D1 Test Letter Patient | PCSO letter | letter asked · no order yet");
    expect(text).toContain("Tue 1 Dec · planned | Marwin Dy | · Open");
    expect(text).toContain("Sun 29 Nov · visit | Met · Follow-up | Marwin Dy · Product promotion · “with Honey, follow-up on 2 Dec”");
    expect(text).toContain("Sat 28 Nov · phone call | Talked | Marwin Dy · “Flow test call”");
  });

  it("folds his money, medicines, details and what happened", () => {
    expect(text).toContain("His money | · owes ₱0 · paid ₱35.10 · pays in advance · 0 invoices, 0 payments");
    expect(text).toContain("Details and papers | · CUS-91939");
    expect(text).toContain("Timeline");
  });
});
