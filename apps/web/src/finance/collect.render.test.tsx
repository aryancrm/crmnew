// Money to collect as the page draws it (29 Nov, Finance rebuilt): the Invoices page's look (tabs
// with counts and money, chips by way, one summary line, the list right away); every way of paying
// in the one list (one order of each here); each row in one tab (29 Nov, R5: Late · Due · Not due yet ·
// With the rider · Not delivered yet; credit not delivered, or within its days, isn't due now); every
// figure the list it opens, All = Late + Due + Not due yet + With the rider + the owed part of Not
// delivered yet; one number a row (the order's); a part payment named "Part paid · ₱X left"; Record
// payment on each row; By customer (and seller, team) by age, adding up; the old addresses' filters
// land on their tab.
import type { Me, OwedInvoices } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { collectFigures, MoneyToCollectPage, owedBy, standOf } from "./collect";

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
  stand: "due",
  daysLate: 0,
  codCash: null,
  riderCash: 0,
  agency: null,
  way: "cod",
  wayWords: "Cash on delivery",
  ...over,
});

// One order of each way and standing; the PCSO letter part paid (₱2,000 of ₱25,870.80 in).
const rows: Row[] = [
  row({ invoiceId: 11, invoiceCode: "2MG-SI-000011", orderId: 11, orderCode: "2MG-500011", customerId: 11, customer: "Cod Due Hospital", deliveredOn: "2026-11-29", dueOn: "2026-11-29" }),
  row({ invoiceId: 12, invoiceCode: "2MG-SI-000012", orderId: 12, orderCode: "2MG-500012", customerId: 12, customer: "Cod Late Hospital", deliveredOn: "2026-11-17", dueOn: "2026-11-17", state: "late", stand: "late", daysLate: 12, total: 50000, balance: 50000 }),
  row({
    invoiceId: 13, invoiceCode: "2MG-SI-000013", orderId: 13, orderCode: "2MG-500013", customerId: 13, customer: "Rider Cash Patient", kind: "patient", medrepId: 611, medrep: "Rachelle Upao", team: "MD Telesales",
    deliveredOn: "2026-11-29", dueOn: "2026-11-29", total: 30000, balance: 30000, riderCash: 30000, stand: "rider", codCash: { amount: 30000, by: "Rider Juan", on: "2026-11-29" },
  }),
  row({ invoiceId: 14, invoiceCode: "2MG-SI-000014", orderId: 14, orderCode: "2MG-500014", customerId: 14, customer: "Cod Waiting Patient", state: "on_delivery", stand: "not_delivered", total: 20000, balance: 20000 }),
  row({
    invoiceId: 15, invoiceCode: "2MG-SI-000015", orderId: 15, orderCode: "2MG-500015", customerId: 15, customer: "Thirty Days Hospital", terms: "30 days",
    way: "credit", wayWords: "Credit · 30 days", deliveredOn: "2026-11-29", dueOn: "2026-12-29", total: 250000, balance: 250000, stand: "not_due",
  }),
  row({
    invoiceId: 16, invoiceCode: "2MG-SI-000016", orderId: 16, orderCode: "2MG-500016", customerId: 16, customer: "Forty Five Days Hospital", terms: "45 days",
    way: "credit", wayWords: "Credit · 45 days", total: 70000, balance: 70000, stand: "not_delivered",
  }),
  row({
    invoiceId: 17, invoiceCode: "2MG-SI-000017", orderId: 17, orderCode: "2MG-500017", customerId: 17, customer: "Letter Patient PCSO", kind: "patient", agency: "PCSO",
    terms: "Guarantee letter · PCSO", way: "gl", wayWords: "Guarantee letter · PCSO", deliveredOn: "2026-11-29", total: 2587080, paid: 200000, balance: 2387080,
  }),
  row({
    invoiceId: 18, invoiceCode: "2MG-SI-000018", orderId: 18, orderCode: "2MG-500018", customerId: 18, customer: "Letter Patient DSWD", kind: "patient", agency: "DSWD",
    terms: "Guarantee letter · DSWD", way: "gl", wayWords: "Guarantee letter · DSWD", deliveredOn: "2026-11-28", total: 21559, balance: 21559,
  }),
  row({
    invoiceId: -5, invoiceCode: "INV-000123", orderId: null, orderCode: "SO-00099", customerId: 19, customer: "Old Zoho Hospital", terms: "From before",
    way: "before", wayWords: "From before", dueOn: "2026-10-30", state: "late", stand: "late", daysLate: 30, total: 55000, balance: 55000,
  }),
];
const owed: OwedInvoices = {
  today: "2026-11-29",
  rows,
  checking: [row({ invoiceId: 20, orderId: 20, orderCode: "2MG-500020", state: "checking", terms: "Advance", way: "advance", wayWords: "In advance", total: 21126, balance: 21126 })],
  totals: { owed: 2963639, overdue: 105000, onDelivery: 20000, invoices: 8, customers: 8, checking: 21126 },
};

const page = (path: string) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, sarla);
  queries.setQueryData(["finance", "collect", "owed"], owed);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[path]}>
        <MoneyToCollectPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The page's words in order, each piece of text apart: "Late | 2 · ₱1,050". */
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
/** The table's header cells and its body rows, each row's words. */
const table = (html: string) => {
  const body = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
  const heads = [...body.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((one) => one[1] as string);
  const tbody = body.slice(body.indexOf("<tbody"), body.indexOf("</tbody>"));
  const trs = [...tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((one) => words(one[1] as string));
  const foot = body.includes("<tfoot") ? words(body.slice(body.indexOf("<tfoot"))) : "";
  return { heads, trs, foot };
};
const ids = (trs: string[]) => trs.map((one) => one.split(" | ")[1]);

describe("Money to collect, in the Invoices page's look", () => {
  const html = page("/finance/collect");
  const text = words(html);
  it("has its tabs with counts and money (not delivered yet's cash on delivery named, not owed), one summary line, the list right away", () => {
    // A credit order not delivered is under Not delivered yet, one delivered within its days under Not
    // due yet: neither "due now" (29 Nov, R5).
    expect(text).toContain(
      "All | 8 · ₱29,636.39 | Late | 2 · ₱1,050 | Due | 3 · ₱25,086.39 | Not due yet | 1 · ₱2,500 | With the rider | 1 · ₱300 | Not delivered yet | 2 · ₱900 | ₱200 not owed yet",
    );
    expect(text).toContain("8 orders · ₱29,636.39 still owed · ₱1,050 late");
    // Advance pay not checked yet: apart, where Finance checks it.
    expect(text).toContain("₱211.26 paid in advance waits for the check");
    expect(html).toContain('href="/finance/prepaid"');
    expect(text).toContain("Cash on delivery | 3 · ₱1,800 | Credit | 2 · ₱3,200 | Guarantee letter | 2 · ₱24,086.39 | From before | 1 · ₱550");
    // No big boxes: the search and the table come right under the tabs.
    expect(html.indexOf("Order, customer or seller")).toBeLessThan(html.indexOf("<table"));
    expect([...html.matchAll(/role="tab"/g)]).toHaveLength(6);
  });

  it("lists every way together, late first, then due, not due yet, the rider's cash and not delivered yet, one number a row, Record payment on each", () => {
    const { heads, trs } = table(html);
    expect(heads).toEqual(["Delivered", "Order", "Customer", "Seller", "How it is paid", "Where it stands", "Still owed", ""]);
    expect(ids(trs)).toEqual(["INV-000123", "2MG-500012", "2MG-500011", "2MG-500017", "2MG-500018", "2MG-500015", "2MG-500013", "2MG-500016"]);
    expect(trs[0]).toBe("— | INV-000123 | Old Zoho Hospital | Pasay | Marwin Dy | RX Business | From before | Late 30 days | To pay by 30 Oct | ₱550 | Record in Books");
    // Credit delivered and within its days: not due yet, with its day to pay by.
    expect(trs[5]).toBe(
      "29 Nov | 2MG-500015 | Thirty Days Hospital | Pasay | Marwin Dy | RX Business | Credit · 30 days | Not due yet | To pay by 29 Dec | ₱2,500 | Record payment",
    );
    // A part payment named the one way every screen names it, what is left as still owed, what was
    // billed; a letter has no day to pay by.
    expect(trs[3]).toBe(
      "29 Nov | 2MG-500017 | Letter Patient PCSO | Pasay | Marwin Dy | RX Business | Guarantee letter · PCSO | Due | Part paid · ₱23,870.80 left | ₱23,870.80 | billed ₱25,870.80 | Record payment",
    );
    expect(html).not.toContain("of ₱25,870.80");
    // Credit not delivered yet: owed (in All), its own days from delivery, under Not delivered yet.
    expect(trs[7]).toBe(
      "Not yet | 2MG-500016 | Forty Five Days Hospital | Pasay | Marwin Dy | RX Business | Credit · 45 days | Not delivered yet | To pay by 45 days after delivery | ₱700 | Record payment",
    );
    expect(trs[6]).toContain("Cash on delivery | With the rider | ₱300 with Rider Juan, 29 Nov 2026: record it once it is in the bank");
    expect(html).not.toContain("2MG-SI-");
    expect(html).not.toContain("SO-00099");
    for (const one of trs) expect(one.match(/2MG-5\d{5}|INV-\d{6}/g)).toHaveLength(1);
  });

  it("adds every figure up: each row in one tab, All = Late + Due + Not due yet + With the rider + the owed part of Not delivered yet, the ways to the tab, the letters' agencies to their way", () => {
    const figures = collectFigures(rows, "all", null, null);
    const tabs = Object.fromEntries(figures.tabs.map((one) => [one.key, one.amount])) as Record<string, number>;
    const counts = Object.fromEntries(figures.tabs.map((one) => [one.key, one.n])) as Record<string, number>;
    expect(tabs.all).toBe(owed.totals.owed);
    expect((tabs.late ?? 0) + (tabs.due ?? 0) + (tabs.not_due ?? 0) + (tabs.rider ?? 0) + (tabs.waiting ?? 0) - figures.notOwed.amount).toBe(tabs.all);
    // Each row in exactly one tab.
    expect((counts.late ?? 0) + (counts.due ?? 0) + (counts.not_due ?? 0) + (counts.rider ?? 0) + (counts.waiting ?? 0)).toBe(rows.length);
    expect(tabs.late).toBe(owed.totals.overdue);
    // Not delivered yet's cash on delivery is what is not owed yet.
    expect(figures.notOwed.amount).toBe(owed.totals.onDelivery);
    expect(figures.ways.reduce((total, one) => total + one.amount, 0)).toBe(tabs.all);
    const letters = collectFigures(rows, "all", "gl", null);
    expect(letters.agencies.map((one) => [one.key, one.amount])).toEqual([
      ["PCSO", 2387080],
      ["DSWD", 21559],
    ]);
    expect(letters.agencies.reduce((total, one) => total + one.amount, 0)).toBe(figures.ways.find((one) => one.key === "gl")?.amount);
    expect(rows.map(standOf)).toEqual(["due", "late", "rider", "waiting", "not_due", "waiting", "due", "due", "late"]);
  });

  it("opens what each figure says: a tab, a way, an agency, the tab within the way", () => {
    const late = page("/finance/collect?tab=late");
    expect(ids(table(late).trs)).toEqual(["INV-000123", "2MG-500012"]);
    expect(words(late)).toContain("2 orders · ₱1,050 late");
    const waitingPage = page("/finance/collect?tab=waiting");
    const waiting = table(waitingPage);
    expect(waiting.trs).toEqual([
      "Not yet | 2MG-500016 | Forty Five Days Hospital | Pasay | Marwin Dy | RX Business | Credit · 45 days | Not delivered yet | To pay by 45 days after delivery | ₱700 | Record payment",
      "Not yet | 2MG-500014 | Cod Waiting Patient | Pasay | Marwin Dy | RX Business | Cash on delivery | Not delivered yet | ₱200 | After delivery",
    ]);
    expect(words(waitingPage)).toContain(
      "2 orders · ₱900 not delivered yet: ₱700 owed, its days counted from delivery · ₱200 cash on delivery, owed once delivered",
    );
    const due = page("/finance/collect?tab=due");
    expect(ids(table(due).trs)).toEqual(["2MG-500011", "2MG-500017", "2MG-500018"]);
    expect(words(due)).toContain("3 orders · ₱25,086.39 due");
    const notDue = page("/finance/collect?tab=not_due");
    expect(ids(table(notDue).trs)).toEqual(["2MG-500015"]);
    expect(words(notDue)).toContain("1 order · ₱2,500 not due yet: within its days");
    const letters = page("/finance/collect?way=gl");
    expect(ids(table(letters).trs)).toEqual(["2MG-500017", "2MG-500018"]);
    // Within the way, the tabs count its orders; the agencies show once Guarantee letter is picked.
    expect(words(letters)).toContain("All | 2 · ₱24,086.39 | Late | 0 · ₱0 | Due | 2 · ₱24,086.39");
    expect(words(letters)).toContain("PCSO | 1 · ₱23,870.80 | DSWD | 1 · ₱215.59");
    expect(ids(table(page("/finance/collect?way=gl&agency=DSWD")).trs)).toEqual(["2MG-500018"]);
    expect(words(page("/finance/collect"))).not.toContain("PCSO | 1 ·");
  });

  it("groups by customer, seller or team by age, adding up, each line opening its orders", () => {
    const byCustomer = table(page("/finance/collect?view=customer"));
    expect(byCustomer.heads).toEqual(["Customer", "How it is paid", "Orders", "Not late", "1–30 days", "31–60 days", "61–90 days", "Over 90 days", "Still owed"]);
    expect(byCustomer.trs[0]).toBe("Old Zoho Hospital | Pasay · Marwin Dy | From before | 1 | — | ₱550 | — | — | — | ₱550");
    expect(byCustomer.foot).toBe("Every customer | 8 | ₱28,586.39 | ₱1,050 | — | — | — | ₱29,636.39");
    const sellers = owedBy(collectFigures(rows, "all", null, null).list, "seller");
    expect(sellers.map((one) => [one.name, one.total])).toEqual([
      ["Marwin Dy", 2933639],
      ["Rachelle Upao", 30000],
    ]);
    expect(table(page("/finance/collect?view=team")).heads[0]).toBe("Team");
    // A customer's line opens their orders.
    const one = page("/finance/collect?customer=17");
    expect(ids(table(one).trs)).toEqual(["2MG-500017"]);
    expect(words(one)).toContain("Letter Patient PCSO");
  });

  it("lands the old addresses' filters on their tab or grouping", () => {
    expect(ids(table(page("/finance/collect?stand=late")).trs)).toEqual(["INV-000123", "2MG-500012"]);
    expect(table(page("/finance/collect?by=medrep")).heads[0]).toBe("Seller");
    expect(table(page("/finance/collect?by=customer&only=late")).foot).toBe("Every customer | 2 | — | ₱1,050 | — | — | — | ₱1,050");
  });
});
