// Finance's Due payments as the page draws it (Aryan, 29 Nov afternoon: "one Due, left to collect,
// and one Collected, that's all"): two tabs; every way of paying in Due's one list (one order of
// each here); the figures above it add up to the total; one ID a row; Collected with no terms.
import type { CollectedLater, Me, OwedInvoices } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { CollectPage, collectedFigures, dueFigures, standOf } from "./collect";

const sarla = { id: 654, name: "Sarla Devi", email: null, role: "finance", roleLabel: "Finance" } as unknown as Me;

type Row = OwedInvoices["rows"][number];
const row = (over: Partial<Row>): Row => ({
  invoiceId: 1,
  invoiceCode: "2MG-SI-000001",
  orderId: 1,
  orderCode: "2MG-500001",
  customerId: 1,
  customer: "Customer",
  kind: "hospital",
  city: "Pasay",
  medrepId: 603,
  medrep: "Marwin Dy",
  team: "RX Business",
  issuedOn: "2026-11-20",
  dueOn: null,
  deliveredOn: null,
  terms: "COD",
  total: 100000,
  paid: 0,
  balance: 100000,
  state: "due",
  daysLate: 0,
  codCash: null,
  riderCash: 0,
  agency: null,
  way: "cod",
  wayWords: "Cash on delivery",
  ...over,
});

// One order of each way and standing.
const rows: Row[] = [
  row({ invoiceId: 11, invoiceCode: "2MG-SI-000011", orderId: 11, orderCode: "2MG-500011", customerId: 11, customer: "Cod Due Hospital", deliveredOn: "2026-11-29", dueOn: "2026-11-29" }),
  row({ invoiceId: 12, invoiceCode: "2MG-SI-000012", orderId: 12, orderCode: "2MG-500012", customerId: 12, customer: "Cod Late Hospital", deliveredOn: "2026-11-17", dueOn: "2026-11-17", state: "late", daysLate: 12, total: 50000, balance: 50000 }),
  row({
    invoiceId: 13, invoiceCode: "2MG-SI-000013", orderId: 13, orderCode: "2MG-500013", customerId: 13, customer: "Rider Cash Patient", kind: "patient",
    deliveredOn: "2026-11-29", dueOn: "2026-11-29", total: 30000, balance: 30000, riderCash: 30000, codCash: { amount: 30000, by: "Rider Juan", on: "2026-11-29" },
  }),
  row({ invoiceId: 14, invoiceCode: "2MG-SI-000014", orderId: 14, orderCode: "2MG-500014", customerId: 14, customer: "Cod Waiting Patient", state: "on_delivery", total: 20000, balance: 20000 }),
  row({
    invoiceId: 15, invoiceCode: "2MG-SI-000015", orderId: 15, orderCode: "2MG-500015", customerId: 15, customer: "Thirty Days Hospital", terms: "30 days",
    way: "credit", wayWords: "Credit · 30 days", deliveredOn: "2026-11-29", dueOn: "2026-12-29", total: 250000, balance: 250000,
  }),
  row({
    invoiceId: 16, invoiceCode: "2MG-SI-000016", orderId: 16, orderCode: "2MG-500016", customerId: 16, customer: "Forty Five Days Hospital", terms: "45 days",
    way: "credit", wayWords: "Credit · 45 days", total: 70000, balance: 70000,
  }),
  row({
    invoiceId: 17, invoiceCode: "2MG-SI-000017", orderId: 17, orderCode: "2MG-500017", customerId: 17, customer: "Letter Patient PCSO", kind: "patient", agency: "PCSO",
    terms: "Guarantee letter · PCSO", way: "gl", wayWords: "Guarantee letter · PCSO", deliveredOn: "2026-11-29", total: 2587080, balance: 2587080,
  }),
  row({
    invoiceId: 18, invoiceCode: "2MG-SI-000018", orderId: 18, orderCode: "2MG-500018", customerId: 18, customer: "Letter Patient DSWD", kind: "patient", agency: "DSWD",
    terms: "Guarantee letter · DSWD", way: "gl", wayWords: "Guarantee letter · DSWD", deliveredOn: "2026-11-28", total: 21559, balance: 21559,
  }),
  row({
    invoiceId: -5, invoiceCode: "INV-000123", orderId: null, orderCode: "SO-00099", customerId: 19, customer: "Old Zoho Hospital", terms: "From before",
    way: "before", wayWords: "From before", dueOn: "2026-10-30", state: "late", daysLate: 30, total: 55000, balance: 55000,
  }),
];
const owed: OwedInvoices = {
  today: "2026-11-29",
  rows,
  checking: [],
  totals: { owed: 3163639, overdue: 105000, onDelivery: 20000, invoices: 8, customers: 8, checking: 0 },
};

type Paid = CollectedLater["rows"][number];
const paid = (over: Partial<Paid>): Paid => ({
  invoiceId: 1,
  invoiceCode: "2MG-SI-000001",
  orderId: 1,
  orderCode: "2MG-500001",
  customer: "Customer",
  medrep: "Marwin Dy",
  terms: "COD",
  total: 100000,
  paidOn: "2026-11-29",
  by: "Sarla Devi",
  delivered: true,
  customerId: 1,
  team: "RX Business",
  way: "cod",
  wayWords: "Cash on delivery",
  agency: null,
  methods: ["Cash"],
  amount: 100000,
  payments: 1,
  balance: 0,
  cancelled: false,
  ...over,
});
const collected: CollectedLater = {
  rows: [
    paid({ invoiceId: 11, invoiceCode: "2MG-SI-000011", orderId: 11, orderCode: "2MG-500011", customer: "Cod Due Hospital" }),
    paid({
      invoiceId: 15, invoiceCode: "2MG-SI-000015", orderId: 15, orderCode: "2MG-500015", customer: "Thirty Days Hospital", terms: "30 days", way: "credit",
      wayWords: "Credit · 30 days", methods: ["Bank transfer", "Cash"], amount: 50000, payments: 2, total: 250000, balance: 200000,
    }),
    paid({
      invoiceId: 17, invoiceCode: "2MG-SI-000017", orderId: 17, orderCode: "2MG-500017", customer: "Letter Patient PCSO", terms: "Guarantee letter · PCSO",
      way: "gl", wayWords: "Guarantee letter · PCSO", agency: "PCSO", methods: ["Check"], amount: 21559, total: 21559,
    }),
    paid({
      invoiceId: 20, invoiceCode: "2MG-SI-000020", orderId: 20, orderCode: "2MG-500020", customer: "Advance Doctor", terms: "Advance", way: "advance",
      wayWords: "In advance", methods: ["Bank transfer"], amount: 316890, total: 316890, delivered: false,
    }),
  ],
  month: "2026-11",
  monthLabel: "November 2026",
  from: "2026-11-01",
  to: "2026-11-30",
  payments: 5,
  sum: 488449,
  notMoney: 0,
};

const page = (path: string) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, sarla);
  queries.setQueryData(["finance", "collect", "owed"], owed);
  queries.setQueryData(["finance", "collect", "collected", "2026-11"], collected);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[path]}>
        <CollectPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The page's words in order, each piece of text apart: "Cash on delivery | ₱1,800 | 3 orders". */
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
/** The table's header cells and its rows, each row's cells' words. */
const table = (html: string) => {
  const body = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
  const heads = [...body.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((one) => one[1] as string);
  const trs = [...body.slice(body.indexOf("<tbody")).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((one) => words(one[1] as string));
  return { heads, trs };
};

describe("Due payments has two tabs", () => {
  it("Due (open first) and Collected, nothing else", () => {
    const html = page("/collect");
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*aria-selected="(true|false)"[^>]*>([^<]*)/g)].map((one) => [one[2], one[1]]);
    expect(tabs).toEqual([
      ["Due", "true"],
      ["Collected", "false"],
    ]);
    // An old address's tab (a way of paying) opens Due too.
    expect(page("/collect?tab=cod")).toContain("Total due");
  });
});

describe("Due: every way of paying in one list", () => {
  const html = page("/collect");
  const { heads, trs } = table(html);
  it("has every order of every way together, late first, then due now, the rider's cash, not delivered yet", () => {
    expect(heads).toEqual(["Order", "Customer", "Seller", "How it is paid", "Where it stands", "Delivered", "To pay by", "Still to pay", ""]);
    const ids = trs.map((one) => one.split(" | ")[0]);
    expect(ids).toEqual([
      "INV-000123",
      "2MG-500012",
      "2MG-500011",
      "2MG-500015",
      "2MG-500017",
      "2MG-500016",
      "2MG-500018",
      "2MG-500013",
      // The section's line, then cash on delivery not delivered yet.
      "Not delivered yet · not owed yet · ₱200 · 1 order",
      "2MG-500014",
    ]);
    expect(trs[0]).toBe("INV-000123 | Old Zoho Hospital | Pasay | Marwin Dy | RX Business | From before | Late 30 days | — | 30 Oct 2026 | ₱550 | Record in Books");
    expect(trs[1]).toContain("2MG-500012 | Cod Late Hospital | Pasay | Marwin Dy | RX Business | Cash on delivery | Late 12 days |");
    expect(trs[3]).toBe("2MG-500015 | Thirty Days Hospital | Pasay | Marwin Dy | RX Business | Credit · 30 days | Due | 29 Nov 2026 | 29 Dec 2026 | ₱2,500 | Record payment");
    // Credit not delivered yet: owed, its own days from delivery.
    expect(trs[5]).toBe("2MG-500016 | Forty Five Days Hospital | Pasay | Marwin Dy | RX Business | Credit · 45 days | Due | Not yet | 45 days after delivery | ₱700 | Record payment");
    // A guarantee letter is one way like the others, no day to pay by.
    expect(trs[4]).toBe("2MG-500017 | Letter Patient PCSO | Pasay | Marwin Dy | RX Business | Guarantee letter · PCSO | Due | 29 Nov 2026 | — | ₱25,870.80 | Record payment");
    expect(trs[7]).toContain("Cash on delivery | Cash with the rider | ₱300 with Rider Juan, 29 Nov 2026: record it once it is in the bank");
    expect(trs[9]).toContain("2MG-500014 | Cod Waiting Patient | Pasay | Marwin Dy | RX Business | Cash on delivery | Not delivered yet | Not yet | — | ₱200 | After delivery");
  });

  it("shows one ID a row: the order's (an invoice from before, its number in Books), never the invoice's beside it", () => {
    expect(html).not.toContain("2MG-SI-");
    expect(html).not.toContain("SO-00099");
    for (const one of trs.filter((tr) => !tr.startsWith("Not delivered yet"))) {
      expect(one.match(/2MG-5\d{5}|INV-\d{6}/g)).toHaveLength(1);
    }
  });

  it("adds every figure up to the total: the ways (each agency within the letters'), and the standings", () => {
    const figures = dueFigures(rows);
    expect(figures.total).toEqual({ amount: 3163639, orders: 8 });
    expect(figures.total.amount).toBe(owed.totals.owed);
    expect(figures.ways.map((one) => [one.key, one.amount, one.orders])).toEqual([
      ["cod", 180000, 3],
      ["credit", 320000, 2],
      ["gl", 2608639, 2],
      ["before", 55000, 1],
    ]);
    expect(figures.ways.reduce((total, one) => total + one.amount, 0)).toBe(figures.total.amount);
    expect(figures.ways.reduce((total, one) => total + one.orders, 0)).toBe(figures.total.orders);
    expect(figures.agencies.map((one) => [one.agency, one.amount])).toEqual([
      ["PCSO", 2587080],
      ["DSWD", 21559],
    ]);
    expect(figures.agencies.reduce((total, one) => total + one.amount, 0)).toBe(figures.ways.find((one) => one.key === "gl")?.amount);
    const stands = Object.fromEntries(figures.stands.map((one) => [one.key, one.amount])) as Record<"late" | "due" | "rider" | "waiting", number>;
    expect(stands).toEqual({ late: 105000, due: 3028639, rider: 30000, waiting: 20000 });
    expect(stands.late + stands.due + stands.rider).toBe(figures.total.amount);
    expect(stands.late).toBe(owed.totals.overdue);
    expect(stands.waiting).toBe(owed.totals.onDelivery);
    expect(rows.map(standOf)).toEqual(["due", "late", "rider", "waiting", "due", "due", "due", "due", "late"]);
  });

  it("says the figures on the page, each a filter, cash on delivery not delivered yet apart", () => {
    const text = words(html);
    expect(text).toContain("Total due | ₱31,636.39 | 8 orders · 8 customers");
    expect(text).toContain("Not counting ₱200 of cash on delivery not delivered yet (1 order): owed once delivered.");
    expect(text).toContain(
      "Where it comes from | Cash on delivery | ₱1,800 | 3 orders | · +₱200 not delivered yet | Credit terms | ₱3,200 | 2 orders | Guarantee letters | ₱26,086.39 | 2 orders | From before | ₱550 | 1 order",
    );
    expect(text).toContain("Guarantee letters by agency: | PCSO | ₱25,870.80 | 1 order | DSWD | ₱215.59 | 1 order");
    expect(text).toContain(
      "How it stands | Late | ₱1,050 | 2 orders | Due now | ₱30,286.39 | 5 orders | Cash with the rider | ₱300 | 1 order | Not delivered yet | ₱200 | 1 order | · not owed yet",
    );
    expect([...html.matchAll(/aria-pressed="(true|false)"/g)]).toHaveLength(4 + 2 + 4);
  });

  it("opens a way's orders when its figure is pressed, the figure beside the list", () => {
    const letters = page("/collect?way=gl");
    expect(words(letters)).toContain("Guarantee letters: ₱26,086.39 · 2 orders | Show all");
    expect(table(letters).trs.map((one) => one.split(" | ")[0])).toEqual(["2MG-500017", "2MG-500018"]);
    const pcso = page("/collect?agency=PCSO");
    expect(table(pcso).trs.map((one) => one.split(" | ")[0])).toEqual(["2MG-500017"]);
    const late = page("/collect?stand=late");
    expect(words(late)).toContain("Late: ₱1,050 · 2 orders | Show all");
    expect(table(late).trs.map((one) => one.split(" | ")[0])).toEqual(["INV-000123", "2MG-500012"]);
    const cod = page("/collect?way=cod");
    expect(words(cod)).toContain("Cash on delivery: ₱1,800 · 3 orders · +₱200 not delivered yet (1 order) | Show all");
  });
});

describe("Collected: the money that came in, one row per order", () => {
  const html = page("/collect?tab=collected&month=2026-11");
  const { heads, trs } = table(html);
  it("has no terms column: how it was due, how it was paid, the day, who, how much", () => {
    expect(heads).toEqual(["Order", "Customer", "Seller", "How it was due", "Paid how", "Received on", "Recorded by", "Amount"]);
    expect(heads).not.toContain("Terms");
    expect(trs[1]).toBe(
      "2MG-500015 | Thirty Days Hospital | Marwin Dy | RX Business | Credit · 30 days | Bank transfer, Cash | 29 Nov 2026 · 2 payments | Sarla Devi | ₱500 | Part paid · ₱2,000 left",
    );
    expect(trs[3]).toBe("2MG-500020 | Advance Doctor | Marwin Dy | RX Business | In advance | Bank transfer | 29 Nov 2026 | Sarla Devi | ₱3,168.90 | Paid in full");
    expect(html).not.toContain("2MG-SI-");
  });
  it("puts the month's total on top, the same as Payments received, each way's part of it a filter", () => {
    const text = words(html);
    expect(text).toContain("Collected in November 2026 | ₱4,884.49 | 5 payments on 4 orders");
    expect(text).toContain("The same money as | Payments received in November 2026 | ; money on invoices from before is recorded in Books.");
    expect(html).toContain('href="/payments?month=2026-11"');
    const figures = collectedFigures(collected.rows);
    expect(figures.total.amount).toBe(collected.sum);
    expect(figures.ways.reduce((total, one) => total + one.amount, 0)).toBe(collected.sum);
    expect(text).toContain(
      "How it was due | Cash on delivery | ₱1,000 | 1 order | Credit terms | ₱500 | 1 order | Guarantee letters | ₱215.59 | 1 order | In advance | ₱3,168.90 | 1 order",
    );
  });
});
