// Every report, as data, for the one Reports page (docs/PLAN.md 39, Aryan, 7 Dec: "the reports
// are not easy to reach, I can't tell what is where"). Three kinds sit side by side there:
// the report pages built by hand (PAGES), the money desk's reports (books/reports.tsx REPORTS),
// and the ready-made reports of the report maker (READY: each only a set of choices, so it opens
// in the maker and can be changed and kept). The API still checks the role on every one.

import type { ReportAsk } from "@2mg/api/types";

export type ReportEntry = {
  /** Its star's key: "page:/calls", "books:vat", "ready:sales-by-seller", "saved:12". */
  key: string;
  name: string;
  about: string;
  to: string;
  group: string;
};

/** The groups, in the order they show. */
export const REPORT_GROUPS = ["Sales", "Customers", "Money", "Stock & buying", "Field & people", "Tenders", "Taxes & accounts", "Office", "Before this CRM"] as const;

const TOP = ["ceo", "admin"];
const CEO = ["ceo"];

type Page = { to: string; name: string; about: string; group: (typeof REPORT_GROUPS)[number]; roles: string[] };

/** The report pages built by hand, each as its page names itself. */
const PAGES: Page[] = [
  { to: "/reports/find", name: "Look it up", about: "Type a medicine, a batch, a customer, a person or a supplier; tick what to see: who sold it, to whom, its batch and expiry, month by month…", group: "Sales", roles: ["ceo", "admin", "management", "finance"] },
  { to: "/key-reports/target-sheet", name: "Target sheet", about: "The month against the target: every Division, head and seat, what each sold.", group: "Sales", roles: CEO },
  { to: "/sales-performance", name: "Sales performance", about: "The day's and the month's sales, by Division and by person.", group: "Sales", roles: CEO },
  { to: "/key-reports/channels", name: "Sales by channel", about: "Every channel: its head, people, customers, sales in the days and this year, what is owed.", group: "Sales", roles: TOP },
  { to: "/reports/channels", name: "Channels against their targets", about: "Each channel's month against its target; opened: who sold, to whom, which medicines.", group: "Sales", roles: TOP },
  { to: "/team", name: "Sales by person", about: "Every seller against their target, by who reports to whom.", group: "Sales", roles: TOP },
  { to: "/custom-report", name: "Person report", about: "One person, any days: their orders, customers, calls, visits, collections.", group: "Sales", roles: TOP },
  { to: "/team-scores", name: "Scorecards", about: "Each seller's score for the month.", group: "Sales", roles: TOP },
  { to: "/calls", name: "Calls", about: "The company's calls: who called whom, how long, how it ended.", group: "Sales", roles: CEO },
  { to: "/huddle", name: "Evening huddles", about: "What each seller reported at the end of the day.", group: "Sales", roles: TOP },
  { to: "/targets", name: "Targets", about: "Each seat's target for the month.", group: "Sales", roles: CEO },
  { to: "/rx/field", name: "Rx field team", about: "The Rx MedReps: their doctors, visits and sales.", group: "Sales", roles: TOP },
  { to: "/b2b/team", name: "B2B team", about: "The B2B sellers: their accounts and sales.", group: "Sales", roles: TOP },
  { to: "/clidp/team", name: "CLIDP", about: "The CLIDP team's month.", group: "Sales", roles: TOP },
  { to: "/clidp/road", name: "CLIDP pharmacies", about: "The pharmacies on the CLIDP road.", group: "Sales", roles: TOP },
  // The Online desk's sources (15 Dec): each website, each Messenger page, what was typed in.
  { to: "/reports/online/business", name: "Where the Online business came from", about: "Each website, each Messenger page and what the Online desk typed in (calls, walk-ins): enquiries, orders and sales, by agent too.", group: "Sales", roles: ["ceo", "admin", "management"] },
  { to: "/key-reports/customers", name: "Top customers", about: "The biggest buyer first. Every customer who bought: kind, who looks after them, sales in the days, this year, all time, what they owe, last order.", group: "Customers", roles: CEO },
  { to: "/to-call", name: "Customers to call", about: "Whose medicine is running out: who to call for a refill.", group: "Customers", roles: TOP },
  { to: "/collections", name: "Collections", about: "What customers owe, by seller, and what came in.", group: "Money", roles: TOP },
  { to: "/inventory/stock-report", name: "Stock report", about: "Stock on hand by medicine and warehouse, with its cost.", group: "Stock & buying", roles: TOP },
  { to: "/field/reports", name: "Visit reports", about: "The field team's visit reports, as they wrote them.", group: "Field & people", roles: TOP },
  { to: "/field/report", name: "Visits report", about: "Visits planned and made, by person and by day.", group: "Field & people", roles: TOP },
  { to: "/hr/report", name: "Attendance report", about: "Who was in, late or away, by day and by person.", group: "Field & people", roles: TOP },
  { to: "/work-logs", name: "Work logs", about: "What the office desks wrote of their day.", group: "Office", roles: TOP },
  { to: "/reports/regulatory", name: "Pipeline & registrations", about: "Medicines on their way: registrations, where each stands.", group: "Office", roles: TOP },
  { to: "/tenders", name: "Tenders", about: "Government tenders: found, bid, how they went.", group: "Tenders", roles: TOP },
  { to: "/tenders/finder", name: "Tender finder", about: "What the finder read on PhilGEPS.", group: "Tenders", roles: TOP },
  { to: "/tenders/report", name: "Bid report", about: "Bids made, won and lost, with their amounts.", group: "Tenders", roles: TOP },
  { to: "/zoho-reports", name: "The old CRM's reports", about: "The names of every report the old CRM had, in its groups. A list of names only.", group: "Before this CRM", roles: CEO },
];

/** Where each of the money desk's groups sits on the Reports page. */
export const BOOKS_GROUP: Record<string, (typeof REPORT_GROUPS)[number]> = {
  Sales: "Sales",
  "Customers & channels": "Customers",
  Receivables: "Money",
  Payables: "Money",
  "Purchases and Expenses": "Money",
  Inventory: "Stock & buying",
  Taxes: "Taxes & accounts",
  Accountant: "Taxes & accounts",
  "Business Overview": "Taxes & accounts",
};

type Ready = { slug: string; name: string; about: string; group: (typeof REPORT_GROUPS)[number]; ask: ReportAsk };

/** Ready-made reports of the report maker. Each is only its choices: opened, it can be changed
 *  (other days, another grouping, more columns, a filter) and kept under a name. */
const READY: Ready[] = [
  { slug: "sales-by-seller", name: "Sales by seller", about: "Invoices of the month by who sold, against the month before.", group: "Sales", ask: { source: "invoices", range: "month", compare: "period", groupBy: ["seller"], columns: ["net", "total", "balance"] } },
  { slug: "sales-by-customer", name: "Sales by customer, with the month before", about: "Invoices of the month by customer; each name opens the customer.", group: "Sales", ask: { source: "invoices", range: "month", compare: "period", groupBy: ["customer"], columns: ["net", "total", "balance"] } },
  { slug: "sales-by-kind", name: "Sales by kind of customer", about: "Hospitals, doctors, patients, drugstores: the month's invoices by kind.", group: "Sales", ask: { source: "invoices", range: "month", groupBy: ["kind"], columns: ["net", "total"] } },
  { slug: "sales-by-day", name: "Sales day by day", about: "The month's invoices, one row a day.", group: "Sales", ask: { source: "invoices", range: "month", groupBy: ["issued@day"], columns: ["net", "total"] } },
  { slug: "sales-by-month", name: "Sales month by month", about: "The year's invoices, one row a month, against last year.", group: "Sales", ask: { source: "invoices", range: "year", compare: "year", groupBy: ["issued@month"], columns: ["net", "total"] } },
  { slug: "medicines-sold", name: "Medicines sold", about: "Pieces and amount by medicine in the month; each name opens the medicine.", group: "Sales", ask: { source: "lines", range: "month", compare: "period", groupBy: ["medicine"], columns: ["qty", "amount"] } },
  { slug: "medicines-by-seller", name: "Medicines sold, by seller", about: "Who sold which medicine in the month.", group: "Sales", ask: { source: "lines", range: "month", groupBy: ["seller", "medicine"], columns: ["qty", "amount"] } },
  { slug: "orders-by-step", name: "Orders by step", about: "The month's orders by where each stands.", group: "Sales", ask: { source: "orders", range: "month", groupBy: ["status"], columns: ["total"] } },
  { slug: "orders-by-source", name: "Orders by where they came from", about: "The month's orders by how each came in.", group: "Sales", ask: { source: "orders", range: "month", groupBy: ["source"], columns: ["total"] } },
  { slug: "customers-who-owe", name: "Customers who owe", about: "Every customer with money to pay, the most first.", group: "Customers", ask: { source: "customers", range: "all", columns: ["customer", "kind", "city", "invoices", "bought", "owed", "last"], filters: [{ field: "active", op: "yes" }, { field: "owed", op: "gt", value: "0" }], sort: { key: "owed", dir: "desc" } } },
  { slug: "new-customers", name: "New customers", about: "Customers added in the month, with who added each.", group: "Customers", ask: { source: "customers", range: "month", columns: ["customer", "kind", "city", "added", "addedBy", "bought"], sort: { key: "added", dir: "desc" } } },
  { slug: "customers-by-kind", name: "Customers by kind", about: "How many of each kind, what they bought and owe.", group: "Customers", ask: { source: "customers", range: "all", groupBy: ["kind"], columns: ["bought", "owed"] } },
  { slug: "customers-by-city", name: "Customers by city", about: "How many in each city, what they bought and owe.", group: "Customers", ask: { source: "customers", range: "all", groupBy: ["city"], columns: ["bought", "owed"] } },
  { slug: "invoices-not-paid", name: "Invoices not paid", about: "Every invoice with money still to come, the latest first.", group: "Money", ask: { source: "invoices", range: "all", columns: ["number", "customer", "seller", "issued", "due", "total", "paid", "balance", "late"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, { field: "balance", op: "gt", value: "0" }], sort: { key: "late", dir: "desc" } } },
  { slug: "late-by-customer", name: "Late money by customer", about: "Invoices past their due date, added up by customer.", group: "Money", ask: { source: "invoices", range: "all", groupBy: ["customer"], columns: ["balance"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, { field: "late", op: "gt", value: "0" }] } },
  { slug: "received-by-method", name: "Money received, by how it was paid", about: "The month's payments by cash, cheque, bank and the rest.", group: "Money", ask: { source: "payments", range: "month", compare: "period", groupBy: ["method"], columns: ["amount"] } },
  { slug: "received-by-day", name: "Money received day by day", about: "The month's payments, one row a day.", group: "Money", ask: { source: "payments", range: "month", groupBy: ["day@day"], columns: ["amount"] } },
  { slug: "stock-by-value", name: "Stock on hand, by its cost", about: "Every medicine in use with its pieces, cost and nearest expiry.", group: "Stock & buying", ask: { source: "medicines" } },
  { slug: "stock-by-category", name: "Stock by category", about: "Pieces on hand and their cost, by category.", group: "Stock & buying", ask: { source: "medicines", groupBy: ["category"], columns: ["onHand", "value"] } },
  { slug: "purchases-by-supplier", name: "Purchase orders by supplier", about: "The year's purchase orders by supplier.", group: "Stock & buying", ask: { source: "purchases", range: "year", groupBy: ["supplier"], columns: ["goods", "extras"] } },
  { slug: "visits-by-person", name: "Visits by person", about: "The month's visits by who went.", group: "Field & people", ask: { source: "visits", range: "month", compare: "period", groupBy: ["person"], columns: ["chance"] } },
  { slug: "visits-by-outcome", name: "Visits by how they ended", about: "The month's visits by how each ended.", group: "Field & people", ask: { source: "visits", range: "month", groupBy: ["outcome"], columns: ["chance"] } },
  { slug: "enquiries-by-source", name: "Enquiries by where they came from", about: "The month's enquiries by website, Messenger and the rest, with the orders they became.", group: "Sales", ask: { source: "enquiries", range: "month", compare: "period", groupBy: ["source"], columns: ["orderTotal"] } },
  { slug: "enquiries-by-state", name: "Enquiries by where they stand", about: "The month's enquiries: open, won, lost.", group: "Sales", ask: { source: "enquiries", range: "month", groupBy: ["state"], columns: ["orderTotal"] } },
  // Each app's own work (PLAN 46): the shelf by batch and expiry, the moves, the deliveries, the returns, HR.
  { slug: "shelf-by-batch", name: "Stock on the shelf, batch by batch", about: "Every batch on the shelf now, the nearest expiry first: warehouse, pieces, cost, days left.", group: "Stock & buying", ask: { source: "shelf", range: "all", filters: [{ field: "qty", op: "gt", value: "0" }] } },
  { slug: "expiring-90", name: "Expiring within 90 days", about: "Batches on the shelf that expire in the next 90 days.", group: "Stock & buying", ask: { source: "shelf", range: "all", filters: [{ field: "qty", op: "gt", value: "0" }, { field: "soon", op: "yes" }] } },
  { slug: "expired-on-shelf", name: "Expired, still on the shelf", about: "Batches past their expiry that still have pieces.", group: "Stock & buying", ask: { source: "shelf", range: "all", filters: [{ field: "qty", op: "gt", value: "0" }, { field: "expired", op: "yes" }] } },
  { slug: "sold-by-batch", name: "Sold by batch and expiry", about: "This month's packed orders: which batch of which medicine went to whom, by whom.", group: "Stock & buying", ask: { source: "soldBatches", range: "month", groupBy: ["medicine", "batch", "customer"], columns: ["qty", "amount"] } },
  { slug: "moves-by-kind", name: "Stock in and out", about: "This month's received, sent, moved, counted, returned and samples, pieces in and out.", group: "Stock & buying", ask: { source: "moves", range: "month", groupBy: ["kind"], columns: ["qtyIn", "qtyOut", "cost"] } },
  { slug: "bought-by-supplier", name: "Medicines bought, by supplier", about: "This year's purchase lines, supplier then medicine.", group: "Stock & buying", ask: { source: "bought", range: "year", groupBy: ["supplier", "medicine"], columns: ["qty", "receivedQty", "goods"] } },
  { slug: "packed-by-day", name: "Orders packed day by day", about: "Orders Dispatch packed each day this month, and their total.", group: "Stock & buying", ask: { source: "deliveries", range: "month", groupBy: ["packed@day"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }] } },
  { slug: "returns-by-reason", name: "Returns by why", about: "This year's returns by why, then medicine.", group: "Stock & buying", ask: { source: "returns", range: "year", groupBy: ["reason", "medicine"], columns: ["qty", "amount"] } },
  { slug: "people-by-team", name: "People by team", about: "Everyone working now, team by team.", group: "Field & people", ask: { source: "people", range: "all", groupBy: ["team"], columns: [] } },
  { slug: "attendance-by-person", name: "Attendance by person", about: "Days and hours of each person this month.", group: "Field & people", ask: { source: "attendance", range: "month", groupBy: ["person"], columns: ["hours"] } },
  { slug: "enquiries-by-person", name: "Enquiries by who looks after them", about: "The month's enquiries by the person they were given to.", group: "Sales", ask: { source: "enquiries", range: "month", groupBy: ["assigned"], columns: ["orderTotal"] } },
];

const href = (ask: ReportAsk, title: string) => `/reports/new?a=${encodeURIComponent(JSON.stringify(ask))}&t=${encodeURIComponent(title)}`;

/** The report pages this role opens. */
export const pagesFor = (role: string): ReportEntry[] => PAGES.filter((page) => page.roles.includes(role)).map((page) => ({ key: `page:${page.to}`, name: page.name, about: page.about, to: page.to, group: page.group }));

/** The ready-made reports over what this person's report maker reads. */
export const readyFor = (sources: string[]): ReportEntry[] =>
  READY.filter((one) => sources.includes(one.ask.source)).map((one) => ({ key: `ready:${one.slug}`, name: one.name, about: one.about, to: href(one.ask, one.name), group: one.group }));

/** Who opens the report maker (the server says the same: reports/builder.ts BUILDER_ROLES). */
export const MAKER_ROLES = ["ceo", "admin", "management", "finance"];

// Words that don't say which report is meant: "top customers this month" is looked for as
// "customers", each word on its own and in any order, "sellers" finding "seller" too.
const FILLER = new Set(["top", "best", "biggest", "the", "a", "of", "report", "reports", "list", "all", "our", "my", "for", "and", "in", "show", "me"]);
export function searchWords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/\b(this|last) (month|year|week|quarter)\b/g, " ")
    .split(/[^a-z0-9&]+/)
    .filter(Boolean);
  const said = words.filter((word) => !FILLER.has(word));
  return said.length ? said : words;
}
