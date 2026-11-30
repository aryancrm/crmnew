// Money received as the page draws it (29 Nov, Finance rebuilt): by month, tabs by how the money came
// (Money in is what the board and the CEO call collected; what settled without money apart), chips
// by how the order was due, one summary line, a row a payment with its one order number, a part
// payment named; every figure the list it opens; no terms column.
import type { Me, MoneyReceived } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { MoneyReceivedPage, receivedFigures, receivedRead } from "./received";

const sarla = { id: 654, name: "Sarla Devi", email: null, role: "finance", roleLabel: "Finance" } as unknown as Me;

type Row = MoneyReceived["rows"][number];
const paid = (over: Partial<Row>): Row => ({
  id: 1,
  paidOn: "2026-11-29",
  at: "2026-11-29T06:15:00Z",
  amount: 100000,
  method: "cash",
  methodLabel: "Cash",
  money: true,
  reference: null,
  by: "Sarla Devi",
  payer: null,
  deductionKind: null,
  invoiceId: 11,
  orderId: 11,
  orderCode: "2MG-500011",
  customerId: 11,
  customer: "Cod Due Hospital",
  seller: "Marwin Dy",
  team: "RX Business",
  way: "cod",
  wayWords: "Cash on delivery",
  part: null,
  cancelled: false,
  ...over,
});
const received: MoneyReceived = {
  month: "2026-11",
  monthLabel: "November 2026",
  today: "2026-11-29",
  rows: [
    paid({ id: 6, method: "points", methodLabel: "Points", money: false, amount: 5000, invoiceId: 21, orderId: 21, orderCode: "2MG-500021", customer: "Points Patient", way: "advance", wayWords: "In advance" }),
    paid({ id: 5, method: "bank", methodLabel: "Bank transfer", amount: 316890, reference: "BDO-7", invoiceId: 20, orderId: 20, orderCode: "2MG-500020", customer: "Advance Doctor", way: "advance", wayWords: "In advance" }),
    paid({
      id: 4, method: "check", methodLabel: "Check", amount: 21559, reference: "CHK-1", payer: "agency", invoiceId: 18, orderId: 18, orderCode: "2MG-500018",
      customer: "Letter Patient DSWD", way: "gl", wayWords: "Guarantee letter · DSWD",
    }),
    paid({
      id: 3, amount: 20000, invoiceId: 15, orderId: 15, orderCode: "2MG-500015", customer: "Thirty Days Hospital", way: "credit", wayWords: "Credit · 30 days",
      part: { leftThen: 200000, leftNow: 200000 },
    }),
    paid({
      id: 2, method: "bank", methodLabel: "Bank transfer", amount: 30000, reference: "BDO-1", invoiceId: 15, orderId: 15, orderCode: "2MG-500015",
      customer: "Thirty Days Hospital", way: "credit", wayWords: "Credit · 30 days", part: { leftThen: 220000, leftNow: 200000 },
    }),
    paid({ id: 1 }),
  ],
  money: 488449,
  notMoney: 5000,
  payments: 6,
};

const page = (path: string) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, sarla);
  queries.setQueryData(["finance", "received", "2026-11"], received);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[path]}>
        <MoneyReceivedPage />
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
const table = (html: string) => {
  const body = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
  const heads = [...body.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((one) => one[1] as string);
  const tbody = body.slice(body.indexOf("<tbody"), body.indexOf("</tbody>"));
  const trs = [...tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((one) => words(one[1] as string));
  return { heads, trs };
};

describe("Money received, in the Invoices page's look", () => {
  const html = page("/finance/received?month=2026-11");
  const text = words(html);
  it("has the month, its tabs by how the money came (Money in apart from what settled without it), chips by how it was due", () => {
    expect(text).toContain("Money received");
    expect(text).toContain("November 2026");
    expect(text).toContain(
      "Money in | 5 · ₱4,884.49 | Cash | 2 · ₱1,200 | Bank transfer | 2 · ₱3,468.90 | Check | 1 · ₱215.59 | Without money | 1 · ₱50",
    );
    expect(text).toContain("5 payments · ₱4,884.49 received");
    expect(text).toContain("Cash on delivery | 1 · ₱1,000 | Credit | 2 · ₱500 | Guarantee letter | 1 · ₱215.59 | In advance | 1 · ₱3,168.90");
  });

  it("lists a row a payment with its order's one number, how it was due and came, who recorded it; a part payment named; no terms", () => {
    const { heads, trs } = table(html);
    expect(heads).toEqual(["Received on", "Order", "Customer", "Seller", "How it was due", "How it came", "Recorded by", "Amount"]);
    expect(heads).not.toContain("Terms");
    expect(trs.map((one) => one.split(" | ")[1])).toEqual(["2MG-500020", "2MG-500018", "2MG-500015", "2MG-500015", "2MG-500011"]);
    expect(trs[1]).toContain("29 Nov | 2MG-500018 | Letter Patient DSWD | Marwin Dy | RX Business | Guarantee letter · DSWD | Check · the agency | CHK-1 | Sarla Devi");
    expect(trs[3]).toContain("2MG-500015 | Thirty Days Hospital | Marwin Dy | RX Business | Credit · 30 days | Bank transfer | BDO-1 | Sarla Devi");
    // A part payment named the one way every screen names it (29 Nov, R5: it said "Part payment").
    expect(trs[3]).toMatch(/₱300 \| Part paid · ₱2,000 left$/);
    expect(text).not.toContain("Part payment");
    expect(trs[4]).toMatch(/₱1,000$/);
    expect(html).not.toContain("2MG-SI-");
  });

  it("adds every figure up: Money in and Without money are every payment of the month, the ways their tab", () => {
    const figures = receivedFigures(received.rows, "money", null);
    const tabs = Object.fromEntries(figures.tabs.map((one) => [one.key, one.amount])) as Record<string, number>;
    expect(tabs.money).toBe(received.money);
    expect(tabs.none).toBe(received.notMoney);
    expect((tabs.cash ?? 0) + (tabs.bank ?? 0) + (tabs.check ?? 0)).toBe(tabs.money);
    expect(figures.ways.reduce((total, one) => total + one.amount, 0)).toBe(tabs.money);
    const without = page("/finance/received?month=2026-11&tab=none");
    expect(table(without).trs.map((one) => one.split(" | ")[1])).toEqual(["2MG-500021"]);
    expect(words(without)).toContain("1 payment · ₱50 settled without money");
    // Payments received's "?method=" lands on its tab.
    expect(table(page("/finance/received?month=2026-11&method=bank")).trs.map((one) => one.split(" | ")[1])).toEqual(["2MG-500020", "2MG-500015"]);
    expect(table(page("/finance/received?month=2026-11&way=credit")).trs).toHaveLength(2);
  });
});

describe("a guarantee letter paid short, its rest let go (29 Nov, R5)", () => {
  // 2MG-500036 on the copy: the agency's ₱200 a part, then ₱15.59 let go by the company.
  const letter: MoneyReceived = {
    ...received,
    rows: [
      paid({
        id: 8, method: "deduction", methodLabel: "Guarantee letter shortfall let go", money: false, amount: 1559, deductionKind: "gl_waived",
        invoiceId: 36, orderId: 36, orderCode: "2MG-500036", customer: "Short Letter Patient", way: "gl", wayWords: "Guarantee letter · PCSO",
      }),
      paid({
        id: 7, method: "check", methodLabel: "Check", amount: 20000, payer: "agency", invoiceId: 36, orderId: 36, orderCode: "2MG-500036",
        customer: "Short Letter Patient", way: "gl", wayWords: "Guarantee letter · PCSO", part: { leftThen: 1559, leftNow: 0, letGo: 1559 },
      }),
    ],
    money: 20000,
    notMoney: 1559,
    payments: 2,
  };
  const render = (path: string) => {
    const queries = new QueryClient();
    queries.setQueryData(ME, sarla);
    queries.setQueryData(["finance", "received", "2026-11"], letter);
    return words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={[path]}>
            <MoneyReceivedPage />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  };
  it("says the agency's part was settled since by letting the rest go, never paid in full; the let-go is the company's", () => {
    const text = render("/finance/received?month=2026-11");
    expect(text).toContain("Part paid · settled since: ₱15.59 let go");
    expect(text).not.toContain("paid in full");
    const without = render("/finance/received?month=2026-11&tab=none");
    expect(without).toContain("Guarantee letter shortfall let go");
    expect(without).not.toContain("Deducted by the customer");
    expect(without).toContain("a guarantee letter's rest let go");
  });
});

describe("days picked on the CEO's Home open here as they are (29 Nov, R6: with October picked it opened November)", () => {
  const week: MoneyReceived = { ...received, range: { from: "2026-11-23", to: "2026-11-29", label: "Nov 23 – Nov 29" } };
  const render = (path: string) => {
    const queries = new QueryClient();
    queries.setQueryData(ME, sarla);
    queries.setQueryData(["finance", "received", "2026-11-23", "2026-11-29"], week);
    queries.setQueryData(["finance", "received", "2026-10"], {
      ...received,
      month: "2026-10",
      monthLabel: "October 2026",
      rows: [],
      money: 0,
      notMoney: 0,
      payments: 0,
    });
    return renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[path]}>
          <MoneyReceivedPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };
  it("reads the days as the Home says them, with one press to their whole month, no month arrows", () => {
    const html = render("/finance/received?from=2026-11-23&to=2026-11-29");
    expect(words(html)).toContain("Nov 23 – Nov 29");
    expect(html).toContain('aria-label="The whole of November 2026"');
    expect(html).not.toContain('aria-label="Month before"');
    expect(words(html)).toContain("5 payments · ₱4,884.49 received");
  });
  it("opens a month picked on that month, empty when nothing came in", () => {
    const text = words(render("/finance/received?month=2026-10"));
    expect(text).toContain("October 2026");
    expect(text).toContain("Nothing here in October 2026.");
  });
  it("reads the same list as the CEO's card: one address and one key for the same days", () => {
    expect(receivedRead({ month: "2026-10" })).toEqual({
      key: ["finance", "received", "2026-10"],
      api: "/api/finance/received?month=2026-10",
      page: "/finance/received?month=2026-10",
    });
    expect(receivedRead({ month: "2026-11", range: { from: "2026-11-23", to: "2026-11-29" } })).toEqual({
      key: ["finance", "received", "2026-11-23", "2026-11-29"],
      api: "/api/finance/received?from=2026-11-23&to=2026-11-29",
      page: "/finance/received?from=2026-11-23&to=2026-11-29",
    });
  });
});
