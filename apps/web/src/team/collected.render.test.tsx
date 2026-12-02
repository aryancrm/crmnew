// The CEO's Home "Collected" card as it draws (29 Nov, R6): only money that came in, as Money
// received's "Money in" counts it (a customer's credit used and a letter's rest let go said apart,
// "without money"); the days picked rule the whole card, its title, bars and payments; See all opens
// every payment of those days (it opened 25 of 43); Open ↗ the same days on Money received.
import type { PaymentList } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { CollectedCard, collectedBars } from "./glance";

type Row = PaymentList["rows"][number];
const paid = (over: Partial<Row>): Row => ({
  id: 1,
  invoiceId: 11,
  invoiceCode: "2MG-SI-000011",
  orderId: 11,
  orderCode: "2MG-500011",
  customerId: 11,
  customer: "Cash Patient",
  amount: 100000,
  method: "cash",
  methodLabel: "Cash",
  reference: null,
  paidOn: "2026-10-02",
  note: null,
  proofId: null,
  by: "Sarla Devi",
  at: "2026-10-02T06:15:00Z",
  payer: "customer",
  deductionKind: null,
  active: true,
  removedReason: null,
  ...over,
});
/** October's money in, newest first as the server reads it: seven payments of ₱500 by bank and one of
 *  ₱1,000 cash (the first page holds them all); a customer's credit used (₱422.52) and a guarantee
 *  letter's rest let go (₱15.59) settled bills without money. */
const bank = Array.from({ length: 7 }, (_, k) => 6 - k).map((n) =>
  paid({
    id: 10 + n, method: "bank", methodLabel: "Bank transfer", amount: 50000, paidOn: `2026-10-${String(20 + n).padStart(2, "0")}`,
    orderId: 100 + n, orderCode: `2MG-5001${n}0`, customer: `Bank Patient ${n + 1}`,
  }),
);
const october: PaymentList = {
  rows: [...bank, paid({})],
  total: 8,
  page: 1,
  pageSize: 25,
  sum: 450000,
  byMethod: [
    { method: "bank", label: "Bank transfer", amount: 350000, count: 7 },
    { method: "cash", label: "Cash", amount: 100000, count: 1 },
  ],
  byDay: [{ day: "2026-10-02", amount: 100000 }, ...bank.map((one) => ({ day: one.paidOn, amount: one.amount })).reverse()],
  month: "2026-10",
  monthLabel: "October 2026",
  range: null,
  without: { n: 2, amount: 43811 },
  methods: [],
};

const draw = (days: Parameters<typeof CollectedCard>[0]["days"], data: PaymentList, asked: string) => {
  const queries = new QueryClient();
  queries.setQueryData(["payments", "collected", asked], data);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/"]}>
        <CollectedCard days={days} head={<div>₱4,500</div>} />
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

describe("the CEO's Collected card", () => {
  const html = draw({ month: "2026-10" }, october, "month=2026-10");
  const text = words(html);

  it("holds only money that came in: how it came, never a credit used or a rest let go", () => {
    expect(text).toContain("Bank transfer | 7 payments");
    expect(text).toContain("Cash | 1 payment");
    expect(text).not.toContain("Customer's credit");
    expect(text).not.toContain("Guarantee letter shortfall let go");
    expect(text).not.toContain("Deducted by the customer");
  });

  it("says what settled bills without money apart, opening Money received's own tab for it", () => {
    expect(text).toContain("Without money, apart: ₱438 · 2 payments (a customer's credit, a letter's rest let go, tax withheld, points)");
    expect(html).toContain('href="/finance/received?month=2026-10&amp;tab=none"');
  });

  it("is the month picked throughout: its title, its payments, and Open ↗ on the same month", () => {
    expect(text).toContain("Collected | October 2026");
    expect(html).toContain('href="/finance/received?month=2026-10"');
    // Five payments, then every other one of the month's money in (its count, not a page's).
    expect(text).toContain("See all (3 more)");
    expect(text).toContain("Bank Patient 7");
    expect(text).not.toContain("Bank Patient 2");
    expect(text).not.toContain("Cash Patient");
    // Each payment opens its order.
    expect(html).toContain('href="/orders/106"');
  });

  it("counts See all by every payment of the days, beyond the page read", () => {
    const many = { ...october, total: 41 };
    expect(words(draw({ month: "2026-10" }, many, "month=2026-10"))).toContain("See all (36 more)");
  });

  it("follows days picked: their label, and Open ↗ on the same days", () => {
    const week = { ...october, range: { from: "2026-10-20", to: "2026-10-26", label: "Oct 20 – Oct 26" } };
    const drawn = draw({ month: "2026-10", range: { from: "2026-10-20", to: "2026-10-26" } }, week, "from=2026-10-20&to=2026-10-26");
    expect(words(drawn)).toContain("Collected | Oct 20 – Oct 26");
    expect(drawn).toContain('href="/finance/received?from=2026-10-20&amp;to=2026-10-26"');
  });

  it("says so when no money came in those days", () => {
    const none: PaymentList = { ...october, month: "2026-09", monthLabel: "September 2026", rows: [], total: 0, sum: 0, byMethod: [], byDay: [], without: { n: 0, amount: 0 } };
    const text = words(draw({ month: "2026-09" }, none, "month=2026-09"));
    expect(text).toContain("Collected | September 2026");
    expect(text).toContain("No money came in these days.");
    expect(text).not.toContain("See all");
    expect(text).not.toContain("Without money");
  });

  it("puts a bar a month over more than two months of days, so a year stays readable", () => {
    const year = Array.from({ length: 70 }, (_, n) => ({ day: new Date(Date.UTC(2026, 0, 1 + n * 4)).toISOString().slice(0, 10), amount: 1000 }));
    const { bars, byMonth } = collectedBars(year);
    expect(byMonth).toBe(true);
    expect(bars.length).toBeLessThanOrEqual(12);
    expect(bars.reduce((sum, one) => sum + one.amount, 0)).toBe(70_000);
    expect(collectedBars(october.byDay).byMonth).toBe(false);
  });
});
