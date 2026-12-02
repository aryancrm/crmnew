// Finance's Confirm payment window (an advance order's money) behaves as Record payment (29 Nov, R5):
// more than still owed is said while typing, with how much more, and nothing can be saved; and a part
// recorded says what came in and what is still to come, never "Payment confirmed".
import type { OrderDetail } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { listenToasts, sayNext, toastFor } from "../toast";
import { ConfirmPaymentDialog } from "./parts";

/** The order as the window reads it: its invoice made at Management's approval, some of it paid. */
const order = (paid: number) =>
  ({
    order: { id: 82, code: "2MG-500082", medrep: "Test Seller", noProofReason: null, noProofNote: null },
    papers: [],
    money: {
      invoice: { id: 82, code: "2MG-SI-000082", total: 105630, paid, refunded: 0, balance: 105630 - paid, status: "open" },
      payments: [],
      refunds: [],
    },
  }) as unknown as OrderDetail;

const draw = (paid: number) => {
  const queries = new QueryClient();
  queries.setQueryData(["orders", "one", 82], order(paid));
  return renderToString(
    <QueryClientProvider client={queries}>
      <ConfirmPaymentDialog orderId={82} code="2MG-500082" customer="R5 test patient" total={105630} onClose={() => {}} />
    </QueryClientProvider>,
  );
};

describe("Finance's Confirm payment window", () => {
  it("says more than still owed as it is typed, with how much more, and its button can't be pressed", () => {
    // ₱500 is on the invoice already: the ₱1,056.30 in the box is ₱500 more than the ₱556.30 still owed.
    const html = draw(50000);
    expect(html).toContain('role="alert"');
    expect(html).toContain("₱500.00 more than still owed: check the amount.");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it("says nothing of the kind for the whole amount", () => {
    const html = draw(0);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("more than still owed");
  });
});

describe("the word after a write", () => {
  it("is the screen's own words for its next write to one address, once; else the usual word", () => {
    const path = "/api/finance/orders/82/confirm-payment";
    const heard: string[] = [];
    const stop = listenToasts((word) => heard.push(word));
    // A part recorded: what came in and what is still to come, said once.
    sayNext(path, "₱500 received · ₱556.30 still to come");
    toastFor("POST", path);
    toastFor("POST", path);
    // Taken back before the write (a whole payment): the usual word.
    sayNext(path, "never said");
    sayNext(path, null);
    toastFor("POST", path);
    stop();
    expect(heard).toEqual(["₱500 received · ₱556.30 still to come", "Payment confirmed", "Payment confirmed"]);
  });
});
