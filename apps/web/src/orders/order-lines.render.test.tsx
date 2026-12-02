// An order's medicines as they draw (29 Nov, R6, the copy's /orders/662): "In the box" names the
// free line beside its paid one of the same medicine and batch (two identical rows "AnnaGet 1mg
// BT25439B … 130"), the warehouse said once; "The order as placed" lists the medicines without the
// stock column, which read like free pieces ("Free for this order 40,420") and pushed the amount off a
// phone; the stock check names it in the inventory's word, "In stock for this order".
import type { Me, OrderDetail } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { Order } from "./order";

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;
const seller = person({ id: 603, role: "medrep", roleLabel: "MedRep" });
const management = person({ id: 619, name: "Test Manager", role: "management", roleLabel: "Management" });

const NO = {
  approve: false, send_back: false, reject: false, hold: false, exception: false, resume: false, cancel: false,
  answer: false, withdraw: false, resubmit: false, take_back: false, restore: false, confirm_payment: false,
  make_invoice: false, pack: false, unpack: false, ship: false, deliver: false, failed: false, addPaper: false,
  addProof: false, addDr: false, recordPayment: false, waitStock: false, undoConfirm: false, glLetter: false,
};

const line = (id: number, free: boolean) => ({
  id, medicineId: 170, medicine: "Testmed 1mg", sku: "T-1", unit: "pcs", packSize: 1, qty: 130, priceKind: "doctor", priceLabel: "Offer",
  listPrice: 8040, unitPrice: free ? 0 : 4020, reason: free ? "Free" : "Christmas offer · Buy 1 Take 1", amount: free ? 0 : 522600,
  inStock: 40420, lastPrice: null, free, relief: false, vat: "exempt", rx: true, offerId: 5, cold: false, coldBox: false,
});
const pick = (id: number, itemId: number, warehouse = "Test Warehouse Inc.") => ({
  id, itemId, medicine: "Testmed 1mg", batchId: 299, batchNo: "BT-TEST-1", expiresOn: "2027-08-31", warehouse, qty: 130, packSize: 1,
});

/** A doctor's order of a paid line and its free line of the same medicine, packed from one batch and delivered. */
function delivered(picks = [pick(233, 728), pick(234, 729)]): OrderDetail {
  return {
    order: {
      id: 7662, code: "2MG-509062", customerId: 92002, customer: "Dr. Test Doctor", medrep: "Test Seller", status: "completed", statusLabel: "Delivered",
      credit: false, total: 522600, deliveryFee: 0, pointsUsed: 0, createdAt: "2026-11-29T01:18:35Z", updatedAt: "2026-11-29T05:21:03Z",
      flagReason: null, patientOrder: false, patientName: null, note: null, orderType: "doctor", division: "RX Business", changed: false, via: null,
      pap: null, leadId: null, customerKind: "doctor", customerCode: "CUS-92002", customerCity: "Taguig", customerReview: "ok",
      customerPhone: "0917 000 9002", customerAddedBy: "Test Seller", customerAddedOn: "2026-11-01", licenceNo: "PRC-1", licenceExpires: null,
      tin: null, noProofReason: null, noProofNote: null, source: null, stockReason: null, approverName: "Test Manager", holdProofs: [],
      raisedBy: "Test Seller", sellerRole: "medrep", soldAs: null, covered: false, channel: "RX Business", area: null, paymentTerms: "days",
      paymentDays: 30, deliveryAddress: "12 Test Street, Taguig", receiver: "Dr. Test Doctor", receiverPhone: "0917 000 9002", customerPo: null,
      invoiceFrom: "2mg", invoiceFromLabel: "2MG Inc.", doctorId: null, doctor: null, expectedOn: null, warehouseId: 34, warehouse: "Test Warehouse Inc.",
      heldFrom: null, heldRole: null, submittedAt: "2026-11-29T01:18:35Z", approvedAt: "2026-11-29T02:00:00Z", approvedBy: "Test Manager",
      papersCheckedAt: "2026-11-29T02:00:00Z", papersCheckedBy: "Test Manager", deliveryMethod: "rider", courier: null, tracking: null,
      trackingWait: null, rider: "Test Rider", packedAt: "2026-11-29T03:00:00Z", packedBy: "Test Dispatch", shippedAt: "2026-11-29T03:10:00Z",
      shippedBy: "Test Dispatch", deliveredOn: "2026-11-29", deliveredBy: "Test Dispatch", receivedBy: "Dr. Test Doctor", subDivision: null,
      paymentTerm: null, financeCheck: true, sentBackCount: 0, sentBackReason: null, sentBackBy: null, sentBackAt: null, reply: null,
      takeBackUntil: null, relief: null, type: "doctor", headquarter: null, noRxReason: null, glClaim: null, glNumber: null, glAmount: null,
      glSetBy: null, hq: null, customerMissing: [],
    },
    items: [line(728, false), line(729, true)],
    asks: [],
    askUp: null,
    versions: [],
    findings: [],
    stages: [
      { key: "created", label: "Created", at: "2026-11-29T01:18:35Z" },
      { key: "approved", label: "Management Approved", at: "2026-11-29T02:00:00Z" },
      { key: "finance_verified", label: "Finance Verified", at: "2026-11-29T02:30:00Z" },
      { key: "paid", label: "Paid", at: null },
    ],
    steps: [{ status: "completed", label: "Delivered", enteredAt: "2026-11-29T05:21:03Z", leftAt: null, minutes: 0 }],
    events: [{ id: 1, kind: "status", stage: "created", message: "Test Seller placed this order.", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T01:18:35Z" }],
    warehouses: [],
    resumeTo: [],
    checksApproved: [],
    waitingStock: null,
    dues: { owed: 0, overdue: 0, days: 0, zoho: 0, creditLimit: null, credit: 0 },
    warehouseFill: null,
    papers: [],
    paperList: [],
    money: { invoice: null, payments: [], refunds: [] },
    picks,
    can: { ...NO },
  } as unknown as OrderDetail;
}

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

const draw = (me: Me, data: OrderDetail, address: string) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  queries.setQueryData(["orders", "one", data.order.id], data);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/orders/:id" element={<Order />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};
/** A table's words, by a word in its head. */
const table = (html: string, head: string) => {
  const at = html.indexOf(head);
  if (at < 0) return "";
  const start = html.lastIndexOf("<table", at);
  return words(html.slice(start, html.indexOf("</table>", at)));
};

describe("In the box names the free line (29 Nov, R6)", () => {
  it("as the Pack window does: the free one is named, the warehouse said once above", () => {
    const html = draw(seller, delivered(), "/orders/7662?step=dispatch");
    const box = table(html, "In the box");
    expect(box).toBe("In the box | Batch | Expires | Pieces | Testmed 1mg | BT-TEST-1 | 31 Aug 2027 | 130 | Testmed 1mg | free | BT-TEST-1 | 31 Aug 2027 | 130");
    expect(words(html)).toContain("from Test Warehouse Inc.");
  });

  it("names the warehouse on each row when a batch came from another", () => {
    const box = table(draw(seller, delivered([pick(233, 728), pick(234, 729, "Second Warehouse")]), "/orders/7662?step=dispatch"), "In the box");
    expect(box).toContain("From");
    expect(box).toContain("Second Warehouse");
  });
});

describe("the order as placed lists the medicines without the stock column (29 Nov, R6)", () => {
  it("for whoever follows the order: no stock figure reading like free pieces, the amount on the row", () => {
    const html = draw(seller, delivered(), "/orders/7662?step=placed");
    const placed = table(html, "Pieces");
    expect(placed).not.toContain("Free for this order");
    expect(placed).not.toContain("In stock for this order");
    expect(placed).not.toContain("40,420");
    expect(placed).toMatch(/^Medicine \| Pieces \| Given \| Amount \|/);
    expect(placed).toContain("₱5,226");
  });

  it("the stock check names the stock in the inventory's word", () => {
    const html = draw(management, delivered(), "/orders/7662?step=management&check=stock");
    expect(words(html)).toContain("In stock for this order");
    expect(words(html)).not.toContain("Free for this order");
  });
});
