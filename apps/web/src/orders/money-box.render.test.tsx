// An order's money as its page draws it (29 Nov, R6), the Money box and the Paid part: Received is
// the money that came in; a customer's credit used says its own name; money paid beyond a bill a
// return lowered says where it went (kept as the customer's credit and where it was used, given back
// and how, or still to give back), never only in the timeline; the Paid part says the amount owed once.
import type { Me, OrderDetail } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { PaidStep } from "./steps/paid";
import { MoneyCard } from "./steps/side";

const finance = { id: 654, name: "Test Finance", role: "finance", roleLabel: "Finance" } as unknown as Me;
const seller = { id: 603, name: "Test Seller", role: "medrep", roleLabel: "MedRep" } as unknown as Me;

type Money = OrderDetail["money"];
const pay = (over: Partial<Money["payments"][number]>): Money["payments"][number] => ({
  id: 265, invoiceId: 397, invoiceCode: "2MG-SI-000058", orderId: 7001, orderCode: "2MG-509001", customerId: 92001,
  customer: "Test Patient One", amount: 105630, method: "bank", methodLabel: "Bank transfer", reference: "R6 test slip", paidOn: "2026-11-29",
  note: null, proofId: null, by: "Test Finance", at: "2026-11-29T09:00:00Z", payer: "customer", deductionKind: null, active: true,
  removedReason: null, ...over,
});
const back = (over: Partial<Money["refunds"][number]>): Money["refunds"][number] => ({
  id: 34, invoiceId: 397, amount: 42252, method: "credit", methodLabel: "Customer's credit", reference: null, refundedOn: "2026-11-29",
  note: null, by: "Test Finance", at: "2026-11-29T10:00:00Z", usedOn: null, ...over,
});

/** A delivered order of ten boxes (₱1,056.30), its invoice and money as given. */
function order(x: {
  qty?: number;
  price?: number;
  total: number;
  paid: number;
  refunded?: number;
  status?: "open" | "paid" | "cancelled";
  word?: string;
  terms?: "advance" | "days";
  payments?: Money["payments"];
  refunds?: Money["refunds"];
  free?: number;
}): OrderDetail {
  const qty = x.qty ?? 10;
  const price = x.price ?? 10563;
  const line = (id: number, free: boolean) => ({
    id, medicineId: 170, medicine: "Testmed 1mg", sku: "T-1", unit: "pcs", packSize: 1, qty: free ? (x.free ?? 0) : qty, priceKind: "patient",
    priceLabel: "Patient", listPrice: price, unitPrice: free ? 0 : price, reason: null, amount: free ? 0 : qty * price, inStock: 900,
    lastPrice: null, free, relief: false, vat: "exempt", rx: true, offerId: null, cold: false, coldBox: false,
  });
  return {
    order: {
      id: 7001, code: "2MG-509001", customerId: 92001, customer: "Test Patient One", status: "completed", type: "patient",
      total: qty * price, deliveryFee: 0, pointsUsed: 0, glAmount: null, glNumber: null, glClaim: null,
    },
    items: [line(1, false), ...(x.free ? [line(2, true)] : [])],
    papers: [],
    dues: { owed: 0, overdue: 0, days: 0, zoho: 0, creditLimit: null, credit: 0 },
    can: { recordPayment: false },
    money: {
      invoice: {
        id: 397, code: "2MG-SI-000058", orderId: 7001, orderCode: "2MG-509001", customerId: 92001, customer: "Test Patient One",
        customerKind: "patient", invoiceFrom: "2mg", invoiceFromLabel: "2MG Inc.", terms: x.terms ?? "advance", issuedOn: "2026-11-29",
        dueOn: x.terms === "days" ? "2026-12-29" : "2026-11-29", total: x.total, paid: x.paid, refunded: x.refunded ?? 0,
        balance: Math.max(0, x.total - x.paid + (x.refunded ?? 0)), status: x.status ?? "paid",
        state: { word: x.word ?? "Paid", tone: x.status === "open" ? "plain" : "good", overdueDays: 0 }, letter: null, riderCash: 0, letGo: 0,
      },
      payments: x.payments ?? [pay({})],
      refunds: x.refunds ?? [],
    },
  } as unknown as OrderDetail;
}

const draw = (me: Me, page: ReactNode) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/orders/7001"]}>{page}</MemoryRouter>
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
const box = (me: Me, data: OrderDetail) => words(draw(me, <MoneyCard data={data} />));

describe("the Money box says where money beyond the bill went (29 Nov, R6: 2MG-500084, 2MG-500086)", () => {
  it("money kept as their credit says so, and where it was used", () => {
    const kept = order({ total: 63378, paid: 105630, refunded: 42252, refunds: [back({ usedOn: "2MG-SI-000059" })] });
    const text = box(finance, kept);
    expect(text).toContain("Returned | −₱422.52");
    expect(text).toContain("Received | ₱1,056.30 | Kept as credit · used on 2MG-SI-000059 | −₱422.52 | Still owed | Paid");
    expect(text).not.toContain("Given back");
    // Not used yet: it waits for their next invoice.
    expect(box(finance, order({ total: 63378, paid: 105630, refunded: 42252, refunds: [back({})] }))).toContain(
      "Kept as credit · not used yet | −₱422.52",
    );
  });

  it("money given back says how it went", () => {
    const given = order({
      total: 73941,
      paid: 105630,
      refunded: 31689,
      refunds: [back({ id: 35, amount: 31689, method: "bank", methodLabel: "Bank transfer", reference: "R6 test refund 0001" })],
    });
    expect(box(seller, given)).toContain("Received | ₱1,056.30 | Given back · Bank transfer | −₱316.89 | Still owed | Paid");
  });

  it("money paid beyond the bill that Finance hasn't given back or kept yet is still to give back", () => {
    expect(box(finance, order({ total: 73941, paid: 105630 }))).toContain(
      "Received | ₱1,056.30 | To give back (paid beyond the bill) | ₱316.89 | Still owed | Paid",
    );
  });

  it("a cancelled order's money is to give back, and the bill owes nothing: never \"Paid\"", () => {
    const cancelled = order({ total: 105630, paid: 105630, status: "cancelled", word: "Cancelled" });
    cancelled.money.invoice = { ...(cancelled.money.invoice as NonNullable<Money["invoice"]>), balance: 0 };
    const text = box(finance, cancelled);
    expect(text).toContain("Received | ₱1,056.30 | To give back (the order was cancelled) | ₱1,056.30 | Still owed | Nothing (cancelled)");
    expect(text).not.toMatch(/\| Paid$/);
  });
});

describe("Received is money that came in (29 Nov, R6: 2MG-500085)", () => {
  it("a customer's credit used on the bill says its own name, not Received", () => {
    const fromCredit = order({
      qty: 20,
      total: 211260,
      paid: 42252,
      status: "open",
      terms: "days",
      word: "Part paid · ₱1,690.08 left · Due in 30 days",
      payments: [pay({ id: 298, amount: 42252, method: "credit", methodLabel: "Customer's credit", reference: "2MG-SI-000058" })],
    });
    expect(box(finance, fromCredit)).toContain("Received | ₱0 | From their credit | ₱422.52 | Still owed | ₱1,690.08");
  });

  it("tax withheld and a customer's deduction say their own names too", () => {
    const parts = order({
      total: 105630,
      paid: 105630,
      payments: [
        pay({ amount: 100000 }),
        pay({ id: 2, amount: 2000, method: "withholding", methodLabel: "Tax withheld (2307)" }),
        pay({ id: 3, amount: 3630, method: "deduction", methodLabel: "Deducted by the customer", deductionKind: "listing_fee" }),
      ],
    });
    expect(box(finance, parts)).toContain(
      "Received | ₱1,000 | Tax withheld (2307) | −₱20 | Deducted by the customer | −₱36.30 | Still owed | Paid",
    );
  });
});

describe("the Paid part says what went back as it is, and the amount owed once (29 Nov, R6: 2MG-500081)", () => {
  it("beside its own figure the state reads Part paid, not the same amount again", () => {
    // Marwin's 2MG-500081: ₱5,226 billed, a ₱804 return credited, ₱2,000 paid, ₱2,422 left.
    const part = order({
      qty: 130,
      price: 4020,
      free: 130,
      total: 442200,
      paid: 200000,
      status: "open",
      terms: "days",
      word: "Part paid · ₱2,422 left · Due in 30 days",
      payments: [pay({ amount: 200000, reference: "R5 test part 0001" })],
    });
    const text = words(draw(seller, <PaidStep data={part} tiles={false} withInvoice />));
    expect(text).toContain("₱2,422 still owed | on the invoice | Part paid · Due in 30 days");
    expect(text.split("₱2,422").length - 1).toBe(1);
  });

  it("names money kept as credit and money given back each as it is", () => {
    const both = order({
      total: 63378,
      paid: 105630,
      refunded: 42252,
      refunds: [back({ usedOn: "2MG-SI-000059" })],
    });
    const text = words(draw(finance, <PaidStep data={both} />));
    expect(text).toContain("Kept as credit · used on 2MG-SI-000059: | ₱422.52 | on 29 Nov 2026");
    expect(text).not.toContain("Given back:");
  });
});
