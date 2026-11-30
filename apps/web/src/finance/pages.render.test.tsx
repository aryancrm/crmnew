// Finance's other pages as they draw (29 Nov, the structure check): each fact once, the page's main
// thing first. Invoices has no column saying the company on every row; Guarantee letters opens on
// the work waiting, keeps the tab picked, its tabs in a letter's order, no case number and no "not
// the patient's debt". (Customers owe us and Payments received are Money to collect and Money
// received since Finance was rebuilt, 29 Nov: their tests are collect.render and received.render.)
import type { GlMoneyList, GlMoneyRow, InvoiceList, InvoiceRow } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { GlMoneyPage } from "./gl";
import { Invoices } from "./invoices";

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
    // The Invoices page's tabs (29 Nov, Finance rebuilt): each with its count.
    expect(text).toContain("Not billed yet | 0 | Not delivered yet | 0 | Claim to send | 1 | Waiting for the agency | 1 | To confirm | 0 | Paid short | 0 | Done | 1 | All | 3");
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
    // No money total of its own (29 Nov, Finance rebuilt: a letter's money is Money to collect's).
    expect(text).toContain("1 letter | · Claim sent, nothing paid yet. Agencies take weeks, often months.");
    expect(text).not.toContain("Still owed here");
    expect(text).toContain("2MG-500069 | I1 Patient Taft GL | PAP: Fhaye Norella · sale: Marwin Dy | PCSO | Letter PCSO-I3-0001");
    expect(text).not.toMatch(/ENQ-000/);
    expect(text).not.toMatch(/patient's debt|agency pays/i);
  });
});
