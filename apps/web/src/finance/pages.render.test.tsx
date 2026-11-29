// Finance's other pages as they draw (29 Nov, the structure check): each fact once, the page's main
// thing first. Customers owe us names a letter patient's way on their row and lists the money not
// owed yet by its order only; Invoices has no column saying the company on every row; Payments
// received says a payment's day once; Guarantee letters opens on the work waiting, keeps the tab
// picked, its tabs in a letter's order, no case number and no "not the patient's debt".
import type { GlMoneyList, GlMoneyRow, InvoiceList, InvoiceRow, OwedInvoices, PaymentList, PaymentRow } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { GlMoneyPage } from "./gl";
import { Invoices } from "./invoices";
import { Payments } from "./money";
import { OwedReport } from "./owed";

/** The page's words in order, each piece of text apart: "2MG-500075 | Dr. Walk Test | ₱105.63". */
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

const draw = (at: string, data: [readonly unknown[], unknown][], page: ReactNode) => {
  const queries = new QueryClient();
  for (const [key, value] of data) queries.setQueryData(key, value);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[at]}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Customers owe us", () => {
  const row = (over: Partial<OwedInvoices["rows"][number]>): OwedInvoices["rows"][number] => ({
    invoiceId: 40,
    invoiceCode: "2MG-SI-000040",
    orderId: 542,
    orderCode: "2MG-500042",
    customerId: 9001,
    customer: "Mr2 Test GL Patient",
    kind: "patient",
    city: "Manila",
    medrepId: 7,
    medrep: "Marwin Dy",
    team: "RX Business",
    issuedOn: "2026-11-29",
    dueOn: null,
    deliveredOn: "2026-11-29",
    terms: "Guarantee letter · PCSO",
    way: "gl",
    wayWords: "Guarantee letter · PCSO",
    total: 2587080,
    paid: 0,
    balance: 2587080,
    state: "due",
    daysLate: 0,
    codCash: null,
    riderCash: 0,
    agency: "PCSO",
    ...over,
  });
  const checking = [
    row({ invoiceId: 51, invoiceCode: "2MG-SI-000051", orderId: 628, orderCode: "2MG-500075", customerId: 9002, customer: "Dr. Walk Test", kind: "doctor", terms: "Advance", way: "advance", wayWords: "In advance", agency: null, total: 10563, balance: 10563, state: "checking", dueOn: "2026-11-29" }),
    row({ invoiceId: 52, invoiceCode: "2MG-SI-000052", orderId: 629, orderCode: "2MG-500076", customerId: 9002, customer: "Dr. Walk Test", kind: "doctor", terms: "Advance", way: "advance", wayWords: "In advance", agency: null, total: 10563, balance: 10563, state: "checking", dueOn: "2026-11-29" }),
  ];
  const data: OwedInvoices = {
    today: "2026-11-29",
    rows: [row({}), row({ invoiceId: 60, invoiceCode: "2MG-SI-000060", orderId: 560, orderCode: "2MG-500060", customerId: 9003, customer: "Olivarez Hospital", kind: "hospital", terms: "30 days", way: "credit", wayWords: "Credit · 30 days", agency: null, total: 500000, balance: 500000, dueOn: "2026-12-29" })],
    checking,
    totals: { owed: 3087080, overdue: 0, onDelivery: 0, invoices: 2, customers: 2, checking: 21126 },
  };
  const text = words(draw("/owed", [[["finance", "owed", "invoices"], data]], <OwedReport />));

  it("names a letter patient's way on their row, as any customer's, with one total", () => {
    expect(text).toContain("Mr2 Test GL Patient | Guarantee letter · PCSO | Patient · Manila · Marwin Dy · RX Business | 1 invoice | — | nothing late | ₱25.9K");
    expect(text).toContain("Olivarez Hospital | Credit · 30 days | Hospital · Manila · Marwin Dy · RX Business");
    expect(text).not.toMatch(/agency pays|patient's debt/i);
  });

  it("lists advance pay not checked yet by its order, only what differs from row to row", () => {
    const apart = text.slice(text.lastIndexOf("Paid in advance, money not checked yet"));
    expect(apart).toBe(
      "Paid in advance, money not checked yet | Order | Customer | MedRep · team | Made | Left to pay | 2MG-500075 | Dr. Walk Test | Marwin Dy | RX Business | 29 Nov 2026 | ₱105.63 | 2MG-500076 | Dr. Walk Test | Marwin Dy | RX Business | 29 Nov 2026 | ₱105.63",
    );
    expect(text).not.toContain("2MG-SI-000051");
    expect(text).not.toContain("Finance checks it");
    expect(text).not.toContain("In advance");
  });
});

describe("Invoices", () => {
  const invoice = (over: Partial<InvoiceRow>): InvoiceRow => ({
    id: 53,
    code: "2MG-SI-000053",
    orderId: 632,
    orderCode: "2MG-500079",
    customerId: 9004,
    customer: "R4 Test Advance No Proof",
    customerKind: "patient",
    invoiceFrom: "2mg",
    invoiceFromLabel: "2MG Inc.",
    terms: "advance",
    issuedOn: "2026-11-29",
    dueOn: "2026-11-29",
    total: 316890,
    paid: 316890,
    refunded: 0,
    balance: 0,
    status: "paid",
    state: { word: "Paid", tone: "good", overdueDays: 0 },
    letter: null,
    riderCash: 0,
    ...over,
  });
  const list: InvoiceList = {
    tab: "all",
    counts: { all: 2, unpaid: 0, overdue: 0, paid: 2, cancelled: 0 },
    rows: [
      invoice({}),
      invoice({ id: 9, code: "INV-000009", orderId: 401, orderCode: "2MG-500001", customer: "Old Hospital", invoiceFrom: "gpi", invoiceFromLabel: "Getmeds Philippines Incorporated" }),
    ],
    total: 2,
    page: 1,
    pageSize: 25,
    sums: { total: 633780, balance: 0 },
    customer: null,
  };
  const text = words(draw("/invoices", [[["finance", "invoices", ""], list]], <Invoices />));

  it("has no column saying the company on every row; an invoice another company issued says so", () => {
    expect(text).toContain("Date | Invoice | Order | Customer | Status | Due date | Amount | Balance due");
    expect(text).not.toContain("Company");
    expect(text).toContain("29 Nov 2026 | 2MG-SI-000053 | 2MG-500079 | R4 Test Advance No Proof | Paid");
    expect(text).toContain("Old Hospital | Billed by Getmeds Philippines Incorporated | Paid");
    expect(text.match(/Billed by/g)?.length).toBe(1);
  });
});

describe("Payments received", () => {
  const payment = (over: Partial<PaymentRow>): PaymentRow => ({
    id: 166,
    invoiceId: 53,
    invoiceCode: "2MG-SI-000053",
    orderId: 632,
    orderCode: "2MG-500079",
    customerId: 9004,
    customer: "R4 Test Advance No Proof",
    amount: 316890,
    method: "bank",
    methodLabel: "Bank transfer",
    reference: "R4-TEST-2MG-500079",
    paidOn: "2026-11-29",
    note: null,
    proofId: null,
    by: "Sarla Devi",
    // 10:39 in the morning in Manila.
    at: "2026-11-29T02:39:00Z",
    active: true,
    removedReason: null,
    ...over,
  });
  const list: PaymentList = {
    rows: [payment({}), payment({ id: 107, reference: "DSWD-CHK-I3-01", paidOn: "2026-11-27", at: "2026-11-29T01:05:00Z", amount: 21559 })],
    total: 2,
    page: 1,
    pageSize: 25,
    sum: 338449,
    byMethod: [{ method: "bank", label: "Bank transfer", amount: 338449, count: 2 }],
    byDay: [],
    month: "2026-11",
    monthLabel: "November 2026",
    methods: [],
  };
  const text = words(draw("/payments", [[["finance", "payments", ""], list]], <Payments />));

  it("says a payment's day once: recorded that day, only its time", () => {
    expect(text).toContain("29 Nov 2026 | R4 Test Advance No Proof | 2MG-SI-000053 | 2MG-500079 | Bank transfer | R4-TEST-2MG-500079 | Sarla Devi | 10:39 AM | ₱3,168.90");
    // Recorded on another day than it was paid: that day is said.
    expect(text).toMatch(/27 Nov 2026 \| R4 Test Advance No Proof .*DSWD-CHK-I3-01 \| Sarla Devi \| Nov 29, 9:05 AM \| ₱215\.59/);
  });
});

describe("Guarantee letters", () => {
  const letter = (over: Partial<GlMoneyRow>): GlMoneyRow => ({
    orderId: 620,
    orderCode: "2MG-500069",
    status: "completed",
    patient: "I1 Patient Taft GL",
    seller: "Marwin Dy",
    leadId: 23,
    caseCode: "ENQ-00023",
    agency: "pcso",
    letterNo: "PCSO-I3-0001",
    letterAmount: 2587080,
    papBy: "Fhaye Norella",
    invoiceId: 41,
    invoiceCode: "2MG-SI-000041",
    total: 2587080,
    owed: 2587080,
    deliveredOn: "2026-11-29",
    claimSentOn: "2026-11-29",
    claimRef: "PCSO-CLAIM-I3-01",
    waitingDays: 0,
    agencyPaid: 0,
    patientPaid: 0,
    letGo: 0,
    stage: "agency",
    marks: [],
    ...over,
  });
  const rows = [
    letter({}),
    letter({ orderId: 571, orderCode: "2MG-500071", patient: "I3 Rachelle GL Patient", leadId: 27, caseCode: "ENQ-00027", claimSentOn: null, claimRef: null, stage: "claim" }),
    letter({ orderId: 535, orderCode: "2MG-500035", patient: "Walk Test GL Patient", leadId: 13, caseCode: "ENQ-00013", owed: 0, agencyPaid: 21559, stage: "done", waitingDays: null }),
  ];
  const list = (over: Partial<GlMoneyList["counts"]> = {}): GlMoneyList => ({
    rows,
    counts: { confirm: 0, approve: 0, deliver: 0, claim: 1, agency: 1, short: 0, done: 1, ...over },
    can: { confirm: true, mark: false },
  });
  const page = (at: string, data = list()) => words(draw(at, [[["finance", "gl"], data]], <GlMoneyPage />));

  it("has its tabs in the order a letter goes through and opens on the work waiting", () => {
    const html = draw("/finance/gl", [[["finance", "gl"], list()]], <GlMoneyPage />);
    expect(html).toMatch(/aria-selected="true"[^>]*>Claim to send/);
    const text = words(html);
    expect(text).toContain("Not billed yet | Not delivered yet | Claim to send · 1 | Waiting for the agency · 1 | To confirm | Paid short | Done · 1 | All · 3");
    expect(text).toContain("Delivered: the claim goes to the agency");
    expect(text).toContain("2MG-500071 | I3 Rachelle GL Patient | PAP: Fhaye Norella · sale: Marwin Dy | PCSO");
    expect(text).not.toContain("I1 Patient Taft GL");
  });

  it("opens on All when nothing waits on anyone", () => {
    const text = page("/finance/gl", list({ claim: 0 }));
    expect(text).toContain("Every guarantee letter.");
    expect(text).toContain("I1 Patient Taft GL");
  });

  it("keeps the tab picked, read from its address, without the case number or the patient's debt", () => {
    const html = draw("/finance/gl?tab=agency", [[["finance", "gl"], list()]], <GlMoneyPage />);
    expect(html).toMatch(/aria-selected="true"[^>]*>Waiting for the agency/);
    const text = words(html);
    expect(text).toContain("Claim sent, nothing paid yet. Agencies take weeks, often months. Still owed here: ₱25,870.80.");
    expect(text).toContain("2MG-500069 | I1 Patient Taft GL | PAP: Fhaye Norella · sale: Marwin Dy | PCSO | Letter PCSO-I3-0001");
    expect(text).not.toMatch(/ENQ-000/);
    expect(text).not.toMatch(/patient's debt|agency pays/i);
  });
});
