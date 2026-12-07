// The quotation screens as they are drawn (docs/PLAN.md 38): the list with its tabs and rows, one
// quotation at each stage with the one button that moves it on, what a reader (Management) sees,
// the earlier versions kept, the customer's papers, the printed paper, and the block on a
// customer's page.
import type { Me, QuotationDetail, QuotationDoc, QuotationList, QuotationRow, QuotationStatus, QuotationVersion } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { QuotationPage } from "./quotation";
import { QuotationPrintPage } from "./quotation-print";
import { CustomerQuotations, QuotationsPage } from "./quotations";

const seller = { id: 603, name: "Test Seller", role: "medrep", roleLabel: "MedRep" } as unknown as Me;
const management = { id: 650, name: "Test Management", role: "management", roleLabel: "Management" } as unknown as Me;

const WORDS: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "With the customer",
  revise: "They asked for another rate",
  accepted: "Accepted",
  ordered: "Sales order made",
  refused: "Refused",
  cancelled: "Cancelled",
};

const row = (over: Partial<QuotationRow> = {}): QuotationRow => ({
  id: 1,
  code: "QT-000001",
  customerId: 92001,
  customer: "Test Hospital One",
  customerKind: "hospital",
  sellerId: 603,
  seller: "Test Seller",
  status: "sent",
  statusLabel: WORDS[over.status ?? "sent"],
  expired: false,
  version: 2,
  total: 5_890_000,
  validUntil: "2026-12-22",
  medicines: "Testmed 1g × 500, Othermed 500 mg × 200",
  belowList: true,
  customerPo: null,
  orderId: null,
  orderCode: null,
  updatedAt: "2026-12-07T04:00:00Z",
  next: "Waiting for the customer's answer (rates hold until 22 Dec)",
  ...over,
});

const version = (n: number, over: Partial<QuotationVersion> = {}): QuotationVersion =>
  ({
    n,
    lines: [
      { medicineId: 170, name: "Testmed 1g", qty: 500, priceKind: "hospital", listPrice: 12000, unitPrice: n === 1 ? 11500 : 11000, reason: "Bulk rate", free: false, vat: "vat12" },
      { medicineId: 171, name: "Othermed 500 mg", qty: 200, priceKind: "hospital", listPrice: 1950, unitPrice: 1950, reason: null, free: false, vat: "exempt" },
    ],
    total: n === 1 ? 6_140_000 : 5_890_000,
    listTotal: 6_390_000,
    validUntil: "2026-12-22",
    paymentTerm: "NET 30",
    deliveryAddress: null,
    note: "Delivery within 5 working days of your purchase order.",
    madeBy: "Test Seller",
    madeAt: "2026-12-07T02:00:00Z",
    sentAt: "2026-12-07T03:00:00Z",
    sentVia: "email",
    sentBy: "Test Seller",
    answer: null,
    answerNote: null,
    answeredAt: null,
    answeredBy: null,
    ...over,
  }) as QuotationVersion;

const NONE = { edit: false, send: false, answer: false, revise: false, cancel: false, order: false, files: false };

function detail(status: QuotationStatus, can: Partial<QuotationDetail["can"]>, over: Partial<QuotationRow> = {}, more: Partial<QuotationDetail> = {}): QuotationDetail {
  return {
    quotation: {
      ...row({ status, ...over }),
      customerCode: "CUST-92001",
      customerCity: "Muntinlupa",
      asked: "Their pharmacy's list for January, by email.",
      theirRef: "RFQ-2027-014",
      closedReason: null,
      createdAt: "2026-12-07T02:00:00Z",
    },
    versions: [
      version(2, status === "draft" ? { sentAt: null, sentVia: null, sentBy: null } : status === "accepted" || status === "ordered" ? { answer: "accepted", answeredAt: "2026-12-07T05:00:00Z" } : {}),
      version(1, { answer: "asked", answerNote: "₱5 less a piece on Testmed", answeredAt: "2026-12-07T03:30:00Z" }),
    ],
    stock: [
      { medicineId: 170, free: 300, short: 200 },
      { medicineId: 171, free: 9000, short: 0 },
    ],
    files: [{ id: 5, kind: "request", name: "hospital-request.pdf", mime: "application/pdf", size: 900, by: "Test Seller", at: "2026-12-07T02:10:00Z" }],
    events: [{ at: "2026-12-07T02:00:00Z", by: "Test Seller", message: "Test Seller wrote the quotation." }],
    order: null,
    can: { ...NONE, ...can },
    ...more,
  } as unknown as QuotationDetail;
}

const draw = (me: Me, at: string, fill: (queries: QueryClient) => void, page: ReactNode = null) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  fill(queries);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[at]}>
        {page ?? (
          <Routes>
            <Route path="/quotations" element={<QuotationsPage />} />
            <Route path="/quotations/:id" element={<QuotationPage />} />
            <Route path="/quotations/:id/print" element={<QuotationPrintPage />} />
          </Routes>
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
};
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");
/** Where the page's links go. */
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((found) => (found[1] ?? "").replace(/&amp;/g, "&"));

const list = (rows: QuotationRow[], make: boolean, tab: QuotationList["tab"] = make ? "todo" : "all"): QuotationList => ({
  tab,
  tabs: [
    { key: "todo", label: make ? "To do" : "Waiting on the seller", count: rows.filter((one) => ["draft", "revise", "accepted"].includes(one.status) || one.expired).length },
    { key: "sent", label: "With the customer", count: rows.filter((one) => one.status === "sent" && !one.expired).length },
    { key: "ordered", label: "Sales orders made", count: rows.filter((one) => one.status === "ordered").length },
    { key: "closed", label: "Refused or cancelled", count: 0 },
    { key: "all", label: "All", count: rows.length },
  ],
  rows,
  can: { make },
});

describe("the quotations list", () => {
  const rows = [
    row({ id: 1, status: "accepted", next: "Accepted: make the sales order", customerPo: "PO-7781" }),
    row({ id: 2, code: "QT-000002", status: "ordered", orderId: 7001, orderCode: "2MG-509001", next: "Sales order 2MG-509001 · Pending Management Approval" }),
  ];

  it("a seller's: the tabs with their counts, each row whole, the order it became, and New quotation", () => {
    const html = draw(seller, "/quotations", (queries) => queries.setQueryData(["quotations", "list", "", ""], list(rows, true)));
    const text = words(html);
    expect(text).toContain("To do | 1 | With the customer | 0 | Sales orders made | 1 | Refused or cancelled | 0 | All | 2");
    expect(text).toContain("QT-000001 | Version 2 | Test Hospital One | Test Seller | Testmed 1g × 500, Othermed 500 mg × 200 | ₱58,900 | a rate under the list | 22 Dec 2026 | Accepted | Accepted: make the sales order");
    expect(text).toContain("Accepted | Accepted: make the sales order");
    expect(text).toContain("Sales order made | Sales order 2MG-509001");
    expect(text).toContain("New quotation");
    expect(text).toContain("2 quotations");
    expect(links(html)).toEqual(expect.arrayContaining(["/quotations/new", "/quotations/1", "/quotations/2", "/orders/7001"]));
  });

  it("Management's: the same rows to read, no New quotation", () => {
    const text = words(draw(management, "/quotations", (queries) => queries.setQueryData(["quotations", "list", "", ""], list(rows, false))));
    expect(text).toContain("Waiting on the seller | 1");
    expect(text).toContain("QT-000002");
    expect(text).not.toContain("New quotation");
  });

  it("an empty tab says what comes there", () => {
    const text = words(draw(seller, "/quotations", (queries) => queries.setQueryData(["quotations", "list", "", ""], list([], true))));
    expect(text).toContain("Nothing waits on you");
    expect(text).not.toContain("0 quotations");
  });
});

describe("one quotation, at each stage", () => {
  const page = (me: Me, data: QuotationDetail) => draw(me, "/quotations/1", (queries) => queries.setQueryData(["quotations", "one", 1], data));

  it("a draft: Mark as sent, Change it, Cancel it; the shelf beside each line", () => {
    const html = page(seller, detail("draft", { edit: true, send: true, cancel: true, files: true }, { next: "Finish it and send it to the customer" }));
    const text = words(html);
    expect(text).toContain("Quotation QT-000001 | Version 2 | Draft | A rate under the list");
    expect(text).toContain("Mark as sent");
    expect(text).toContain("Change it");
    expect(text).toContain("Cancel it");
    expect(text).not.toContain("Record their answer");
    expect(text).not.toContain("Make the sales order");
    // List price, our rate, what is under it, the shelf and the amount.
    expect(text).toContain("Testmed 1g | Bulk rate | 500 | ₱120 | ₱110 | ₱10 under | 300 | short by 200 | ₱55,000");
    expect(text).toContain("1 medicine isn't all on the shelf today. A quotation holds no stock");
    expect(text).toContain("At the list price | ₱63,900 | Our discount | −₱5,000 | Our quotation | ₱58,900 | VAT inside it | ₱5,892.86");
    expect(links(html)).toEqual(expect.arrayContaining(["/quotations/1/edit", "/quotations/1/print"]));
  });

  it("with the customer: Record their answer first, Sent again beside it", () => {
    const text = words(page(seller, detail("sent", { send: true, answer: true, revise: true, cancel: true, files: true })));
    expect(text).toContain("Record their answer");
    expect(text).toContain("Sent again");
    expect(text).toContain("Make a new version");
    expect(text).not.toContain("Mark as sent");
  });

  it("no answer and the rates ran out: Make a new version is the one button", () => {
    const html = page(seller, detail("sent", { send: true, answer: true, revise: true, cancel: true, files: true }, { expired: true, statusLabel: "No answer · rates ran out" }));
    const text = words(html);
    expect(text).toContain("No answer · rates ran out");
    expect(text).not.toContain("Record their answer");
    expect(text).not.toContain("Sent again");
    expect(text.match(/Make a new version/g)?.length).toBe(1);
    expect(links(html)).toContain("/quotations/1/revise");
  });

  it("another rate asked: Make a new version, once", () => {
    const text = words(page(seller, detail("revise", { revise: true, cancel: true, files: true })));
    expect(text.match(/Make a new version/g)?.length).toBe(1);
    expect(text).not.toContain("Record their answer");
  });

  it("accepted: Make the sales order opens the order form filled from it; their PO number and file", () => {
    const html = page(seller, detail("accepted", { revise: true, cancel: true, order: true, files: true }, { customerPo: "PO-7781", next: "Accepted: make the sales order" }));
    const text = words(html);
    expect(text).toContain("Make the sales order");
    expect(links(html)).toContain("/orders/new?quotation=1");
    expect(text).toContain("Their PO number | PO-7781");
    expect(text).toContain("Change their PO number");
    expect(text).toContain("Their purchase order");
    expect(text).toContain("Their answer | They accepted");
  });

  it("made into a sales order: it opens the order; nothing else to press but Print", () => {
    const html = page(
      seller,
      detail("ordered", { files: true }, { orderId: 7001, orderCode: "2MG-509001", customerPo: "PO-7781", next: "Sales order 2MG-509001 · Pending Management Approval" }, {
        order: { id: 7001, code: "2MG-509001", status: "pending_approval", statusLabel: "Pending Management Approval", same: true },
      } as Partial<QuotationDetail>),
    );
    const text = words(html);
    expect(text).toContain("Open sales order 2MG-509001");
    expect(text).toContain("Same as this quotation | Yes");
    expect(text).not.toContain("Make the sales order");
    expect(text).not.toContain("Cancel it");
    expect(text).not.toContain("Make a new version");
    // The shelf is the order's matter now.
    expect(text).not.toContain("short by");
    expect(links(html)).toContain("/orders/7001");
  });

  it("its order cancelled: accepted again, a new sales order can be made, the old one is named", () => {
    const html = page(
      seller,
      detail(
        "accepted",
        { revise: true, cancel: true, order: true, files: true },
        { customerPo: "PO-7781", orderId: 7001, orderCode: "2MG-509001", next: "Accepted, and its sales order 2MG-509001 was cancelled: make a new one" },
        { order: { id: 7001, code: "2MG-509001", status: "cancelled", statusLabel: "Cancelled", same: true } } as Partial<QuotationDetail>,
      ),
    );
    const text = words(html);
    expect(text).toContain("Make the sales order");
    expect(links(html)).toContain("/orders/new?quotation=1");
    expect(text).toContain("That order was cancelled. A new one can be made from this quotation.");
    expect(text).toContain("Where it stands | Cancelled");
    expect(text).not.toContain("Same as this quotation");
    expect(links(html)).toContain("/orders/7001");
  });

  it("an order changed after it was made says so", () => {
    const text = words(
      page(seller, detail("ordered", {}, { orderId: 7001, orderCode: "2MG-509001" }, {
        order: { id: 7001, code: "2MG-509001", status: "ready_for_invoice", statusLabel: "For Finance's invoice", same: false },
      } as Partial<QuotationDetail>)),
    );
    expect(text).toContain("Same as this quotation | No: changed on the order");
    expect(text).toContain("it is no longer the same as this quotation");
  });

  it("the versions before it stay, with what the customer answered, and open as printed", () => {
    const html = page(seller, detail("sent", { answer: true }));
    const text = words(html);
    expect(text).toContain("Versions before it · 1");
    expect(text).toContain("Version 1");
    expect(text).toContain("They asked for another rate: ₱5 less a piece on Testmed");
    expect(text).toContain("₱61,400");
    expect(links(html)).toContain("/quotations/1/print?v=1");
  });

  it("Management reads it: every line and paper, no button that changes it", () => {
    const html = page(management, detail("accepted", {}, { customerPo: "PO-7781" }));
    const text = words(html);
    expect(text).toContain("Quotation QT-000001");
    expect(text).toContain("hospital-request.pdf");
    for (const button of ["Make the sales order", "Record their answer", "Mark as sent", "Change it", "Cancel it", "Make a new version", "Change their PO number", "What they asked for | Their purchase order"])
      expect(text, button).not.toContain(button);
    expect(text).toContain("Print / PDF");
  });
});

describe("the printed quotation", () => {
  const doc: QuotationDoc = {
    quotation: {
      id: 1,
      code: "QT-000001",
      version: 2,
      ribbon: "Sent",
      date: "2026-12-07",
      validUntil: "2026-12-22",
      customer: "Test Hospital One",
      billTo: ["2205 Civic Drive, Muntinlupa", "TIN 000-111-222"],
      terms: "NET 30",
      theirRef: "RFQ-2027-014",
      salesperson: "HOSP | Test Seller",
      notes: ["Delivery within 5 working days of your purchase order."],
      total: 5_890_000,
      listTotal: 6_390_000,
    },
    company: { name: "2MG Inc.", address: "Makati", tin: "123", vat: true, phone: "02" } as QuotationDoc["company"],
    items: [
      { id: 1, item: "Testmed 1g", strength: "1 g", form: "Vial", discount: null, qty: 500, unitPrice: 11000, amount: 5_500_000, vat: "vat12", free: false },
      { id: 2, item: "Othermed 500 mg", strength: "500 mg", form: "Tablet", discount: null, qty: 200, unitPrice: 1950, amount: 390_000, vat: "exempt", free: false },
    ],
    tax: { vat: 589_286, vatLines: true, exempt: true, zeroRated: false },
  };

  it("is headed Quotation, with its number and version, the last day the rates hold, and the total", () => {
    const text = words(draw(seller, "/quotations/1/print", (queries) => queries.setQueryData(["quotations", "doc", 1, null], doc)));
    expect(text).toContain("Sent");
    expect(text).toContain("Quotation | Quotation# QT-000001 (version 2)");
    expect(text).toContain("Quotation For | Test Hospital One | 2205 Civic Drive, Muntinlupa | TIN 000-111-222");
    expect(text).toContain("Rates Valid Until :");
    expect(text).toContain("Your Ref# : | RFQ-2027-014");
    expect(text).toContain("Testmed 1g | 1 g | Vial | 500.00 | pcs | 110.00 | 55,000.00");
    expect(text).toContain("Sub Total | (Tax Inclusive) | 58,900.00 | Vat (12%) | 5,892.86 | No Tax (0%) | 0.00 | Total | PHP58,900.00");
    expect(text).toContain("To order, send us your purchase order quoting QT-000001.");
    expect(text).toContain("Back to the quotation");
  });
});

describe("the quotations on a customer's page", () => {
  const block = (me: Me, data: QuotationList, quiet = false) =>
    words(draw(me, "/customers/92001", (queries) => queries.setQueryData(["quotations", "customer", 92001], data), <CustomerQuotations customerId={92001} quiet={quiet} />));

  it("lists them with New quotation for a seller; a customer with none still offers it", () => {
    expect(block(seller, list([row()], true))).toContain("Quotations · 1 | New quotation | Quotation | Medicines");
    const none = block(seller, list([], true));
    expect(none).toContain("Quotations · 0 | New quotation");
    expect(none).toContain("No quotation for this customer yet");
  });

  it("draws nothing where there is none to read (a desk that doesn't write them, a doctor's page)", () => {
    expect(block(management, list([], false))).toBe("");
    expect(block(seller, list([], true), true)).toBe("");
    expect(block(management, list([row()], false))).toContain("Quotations · 1");
  });
});
