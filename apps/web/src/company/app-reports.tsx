// Each app's own reports, beside its work (docs/PLAN.md 43, Aryan, 9 Dec 2026: "every app, HR,
// Inventory…, its reports at its side, about the work it does"). One page per app: Look it up for
// that app's things, its ready-made reports (each only a set of choices: opened in Create a
// report, it can be changed and kept), and the app's own report pages. The server still checks the
// role on every report; a report over a source this desk may not read is not listed.

import type { ReportAsk, ReportCatalog } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FilePlus2, Search } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { CARD, PageHead, useOpenOnPress } from "../ui";
import { reportHref } from "./report-maker";

type Item = { name: string; about: string; ask?: ReportAsk; to?: string; roles?: string[] };
type App = { title: string; about: string; look: string; items: Item[] };

const TOP = ["ceo", "admin"];
const NOT_CANCELLED = { field: "status", op: "not_in", value: ["cancelled"] };
const SOLD = { field: "status", op: "not_in", value: ["draft", "cancelled"] };
const ON_SHELF = { field: "qty", op: "gt", value: "0" };
/** 90 days ago, for "not bought for 90 days". */
const DAYS_90_AGO = new Date(Date.now() + 8 * 3_600_000 - 90 * 86_400_000).toISOString().slice(0, 10);

export const APP_REPORTS: Record<string, App> = {
  inventory: {
    title: "Inventory reports",
    about: "The shelf batch by batch, what expires, what came in and went out, what was sold from which batch, what came back.",
    look: "a medicine or a batch no.",
    items: [
      { name: "Stock on the shelf, batch by batch", about: "Every batch on the shelf now, the nearest expiry first: warehouse, pieces, cost, days left.", ask: { source: "shelf", range: "all", filters: [ON_SHELF] } },
      { name: "Expiring within 90 days", about: "Batches on the shelf that expire in the next 90 days.", ask: { source: "shelf", range: "all", filters: [ON_SHELF, { field: "soon", op: "yes" }] } },
      { name: "Expired, still on the shelf", about: "Batches past their expiry that still have pieces.", ask: { source: "shelf", range: "all", filters: [ON_SHELF, { field: "expired", op: "yes" }] } },
      { name: "Stock by warehouse", about: "Pieces and their cost in each warehouse.", ask: { source: "shelf", range: "all", groupBy: ["warehouse"], columns: ["qty", "cost"], filters: [ON_SHELF] } },
      { name: "Stock by category", about: "Pieces and their cost by category, then by medicine.", ask: { source: "shelf", range: "all", groupBy: ["category", "medicine"], columns: ["qty", "cost"], filters: [ON_SHELF] } },
      { name: "Stock by expiry month", about: "How much expires in each month to come.", ask: { source: "shelf", range: "all", groupBy: ["expires@month"], columns: ["qty", "cost"], filters: [ON_SHELF] } },
      { name: "In and out this month", about: "Received, sent with orders, moved, counted, returned, samples: pieces in and out of each.", ask: { source: "moves", range: "month", groupBy: ["kind"], columns: ["qtyIn", "qtyOut", "cost"] } },
      { name: "Received this month, by medicine", about: "What came in from suppliers, medicine by medicine.", ask: { source: "moves", range: "month", groupBy: ["medicine"], columns: ["qtyIn", "cost"], filters: [{ field: "kind", op: "in", value: ["receive"] }] } },
      { name: "Sent out this month, by medicine", about: "What left with orders, medicine by medicine.", ask: { source: "moves", range: "month", groupBy: ["medicine"], columns: ["qtyOut"], filters: [{ field: "kind", op: "in", value: ["deliver"] }] } },
      { name: "Every move, who did it", about: "Each change on the shelf this month with who made it.", ask: { source: "moves", range: "month" } },
      { name: "Sold by batch and expiry", about: "This month's packed orders: which batch of which medicine went to whom.", ask: { source: "soldBatches", range: "month", groupBy: ["medicine", "batch"], columns: ["qty", "amount"] } },
      { name: "Sold short-dated (under 180 days left)", about: "Batches packed with less than 180 days to their expiry.", ask: { source: "soldBatches", range: "year", filters: [{ field: "kept", op: "yes" }, NOT_CANCELLED, { field: "daysLeft", op: "lt", value: "180" }] } },
      { name: "Bought, by supplier", about: "This year's purchase orders, supplier then medicine.", ask: { source: "bought", range: "year", groupBy: ["supplier", "medicine"], columns: ["qty", "receivedQty", "goods"] } },
      { name: "Returns, by why", about: "This year's returns by why, then medicine.", ask: { source: "returns", range: "year", groupBy: ["reason", "medicine"], columns: ["qty", "amount"] } },
      { name: "Stock report", about: "Every batch, as the old batch report, with Excel.", to: "/inventory/stock-report" },
      { name: "Batch trace", about: "For a recall: where a batch is and every customer it reached.", to: "/inventory/trace" },
    ],
  },
  dispatch: {
    title: "Dispatch reports",
    about: "Orders packed, sent and delivered, how they went and how long they took; the batches sent; the returns checked.",
    look: "a medicine, a batch no., a customer or a person",
    items: [
      { name: "Packed day by day", about: "Orders packed each day this month and their total.", ask: { source: "deliveries", range: "month", dateField: "packed", groupBy: ["packed@day"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }] } },
      { name: "Delivered day by day", about: "Orders delivered each day this month.", ask: { source: "deliveries", range: "month", dateField: "delivered", groupBy: ["delivered@day"], columns: ["total"], filters: [{ field: "delivered", op: "not_empty" }] } },
      { name: "By how they went", about: "Courier, our rider or picked up: this month's orders sent.", ask: { source: "deliveries", range: "month", groupBy: ["method"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }] } },
      { name: "By courier", about: "Orders sent by each courier this month.", ask: { source: "deliveries", range: "month", groupBy: ["courier"], columns: ["total"], filters: [{ field: "method", op: "in", value: ["courier"] }] } },
      { name: "Who packed how many", about: "Orders packed by each person this month.", ask: { source: "deliveries", range: "month", groupBy: ["packedBy"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }] } },
      { name: "Slow to pack (over 8 working hours)", about: "Orders that took more than 8 working hours from approval to packing.", ask: { source: "deliveries", range: "month", columns: ["code", "customer", "approved", "packed", "hoursToPack", "packedBy"], filters: [{ field: "hoursToPack", op: "gt", value: "8" }], sort: { key: "hoursToPack", dir: "desc" } } },
      { name: "By warehouse", about: "Orders packed from each warehouse this month.", ask: { source: "deliveries", range: "month", groupBy: ["warehouse"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }] } },
      { name: "Batches sent out", about: "This month's packed batches by medicine and batch, with their expiry on each line.", ask: { source: "soldBatches", range: "month", groupBy: ["medicine", "batch", "expires@day"], columns: ["qty"] } },
      { name: "Returns, by what was found", about: "Back on the shelf, damaged, not received: this year.", ask: { source: "returns", range: "year", groupBy: ["outcome"], columns: ["qty", "amount"] } },
      { name: "Returns, by why", about: "This year's returns by why.", ask: { source: "returns", range: "year", groupBy: ["reason"], columns: ["qty", "amount"] } },
    ],
  },
  hr: {
    title: "Custom Reports",
    about: "Who works here, in which team and seat, who joined and left, and their days.",
    look: "a person",
    items: [
      { name: "Everyone working, by team", about: "The people working now, team by team.", ask: { source: "people", range: "all", groupBy: ["team"], columns: [] } },
      { name: "Everyone working, by department", about: "The people working now, department by department.", ask: { source: "people", range: "all", groupBy: ["department"], columns: [] } },
      { name: "Everyone working", about: "Name, position, department, seat, team, joined.", ask: { source: "people", range: "all" } },
      { name: "Joined this year", about: "Everyone who joined this year, working or not.", ask: { source: "people", range: "year", dateField: "hired", filters: [], columns: ["person", "position", "department", "team", "hired", "status"] } },
      { name: "Left this year", about: "Everyone who left this year, with why.", ask: { source: "people", range: "year", dateField: "left", filters: [{ field: "status", op: "in", value: ["left"] }], columns: ["person", "position", "department", "hired", "left", "leftReason"] } },
      { name: "Attendance this month, by person", about: "Days and hours of each person this month.", ask: { source: "attendance", range: "month", groupBy: ["person"], columns: ["hours"] } },
      { name: "Attendance day by day", about: "How many came in each day this month.", ask: { source: "attendance", range: "month", groupBy: ["day@day"], columns: ["hours"] } },
      { name: "Days never ended", about: "Days the person never pressed the day's end, by person.", ask: { source: "attendance", range: "month", groupBy: ["person"], columns: ["hours"], filters: [{ field: "noOut", op: "yes" }] } },
      { name: "Attendance report", about: "Who was in, late or away, by day and by person.", to: "/hr/report" },
      { name: "HR's lists", about: "HR's ready lists: birthdays, papers, government numbers and the rest.", to: "/hr/reports" },
    ],
  },
  finance: {
    title: "Finance reports",
    about: "What was billed, what came in, what is owed and late, what was bought.",
    look: "a customer, a person or a supplier",
    items: [
      { name: "Invoices not paid", about: "Every invoice with money still to come, the latest first.", ask: { source: "invoices", range: "all", columns: ["number", "customer", "seller", "issued", "due", "total", "paid", "balance", "late"], filters: [NOT_CANCELLED, { field: "balance", op: "gt", value: "0" }], sort: { key: "late", dir: "desc" } } },
      { name: "Late money by customer", about: "Invoices past their due date, added up by customer.", ask: { source: "invoices", range: "all", groupBy: ["customer"], columns: ["balance"], filters: [NOT_CANCELLED, { field: "late", op: "gt", value: "0" }] } },
      { name: "Late money by seller, then customer", about: "Who sold the invoices that are late, and to whom.", ask: { source: "invoices", range: "all", groupBy: ["seller", "customer"], columns: ["balance"], filters: [NOT_CANCELLED, { field: "late", op: "gt", value: "0" }] } },
      { name: "Sales by seller", about: "The month's invoices by who sold, against the month before.", ask: { source: "invoices", range: "month", compare: "period", groupBy: ["seller"], columns: ["net", "total", "balance"] } },
      { name: "Money received, by how it was paid", about: "The month's payments by cash, cheque, bank and the rest.", ask: { source: "payments", range: "month", compare: "period", groupBy: ["method"], columns: ["amount"] } },
      { name: "Money received, by where it was put", about: "The month's payments by the account they went into.", ask: { source: "payments", range: "month", groupBy: ["account"], columns: ["amount"] } },
      { name: "Bought, by supplier", about: "This year's purchase lines by supplier.", ask: { source: "bought", range: "year", groupBy: ["supplier"], columns: ["qty", "goods"] } },
      { name: "Financial reports", about: "Profit and loss, balance sheet, ageing and every money report.", to: "/books/reports" },
    ],
  },
  orders: {
    title: "Order reports",
    about: "Orders by step, by seller, by where they came from; sent back, stuck; what each sold.",
    look: "a medicine, a customer or a person",
    items: [
      { name: "Orders by step", about: "The month's orders by where each stands.", ask: { source: "orders", range: "month", groupBy: ["status"], columns: ["total"] } },
      { name: "Orders by seller", about: "The month's orders by who sold, then by step.", ask: { source: "orders", range: "month", groupBy: ["seller", "status"], columns: ["total"] } },
      { name: "Orders by where they came from", about: "The month's orders by how each came in.", ask: { source: "orders", range: "month", groupBy: ["source"], columns: ["total"] } },
      { name: "Orders by Division and channel", about: "The month's orders, Division then channel.", ask: { source: "orders", range: "month", groupBy: ["division", "channel"], columns: ["total"] } },
      { name: "Orders day by day", about: "Orders placed each day this month.", ask: { source: "orders", range: "month", dateField: "placed", groupBy: ["placed@day"], columns: ["total"] } },
      { name: "Sent back to their seller", about: "Orders sent back to be put right.", ask: { source: "orders", range: "all", filters: [{ field: "sentBack", op: "yes" }] } },
      { name: "Not moved for over 2 days", about: "Orders waiting at one step for over two working days.", ask: { source: "orders", range: "all", filters: [{ field: "stuck", op: "yes" }] } },
      { name: "Medicines sold, by seller", about: "Who sold which medicine this month.", ask: { source: "lines", range: "month", groupBy: ["seller", "medicine"], columns: ["qty", "amount"], filters: [SOLD] } },
      { name: "Medicines sold, by customer", about: "Who bought which medicine this month.", ask: { source: "lines", range: "month", groupBy: ["customer", "medicine"], columns: ["qty", "amount"], filters: [SOLD] } },
    ],
  },
  customers: {
    title: "Customer reports",
    about: "Who buys, what they buy, where they are, what they owe.",
    look: "a customer or a medicine",
    items: [
      { name: "Top customers", about: "The biggest buyer first, with what they owe and their last order.", to: "/key-reports/customers", roles: ["ceo"] },
      { name: "Customers who owe", about: "Every customer with money to pay, the most first.", ask: { source: "customers", range: "all", columns: ["customer", "kind", "city", "invoices", "bought", "owed", "last"], filters: [{ field: "active", op: "yes" }, { field: "owed", op: "gt", value: "0" }], sort: { key: "owed", dir: "desc" } } },
      { name: "New customers", about: "Customers added this month, with who added each.", ask: { source: "customers", range: "month", columns: ["customer", "kind", "city", "added", "addedBy", "bought"], sort: { key: "added", dir: "desc" } } },
      { name: "Customers by kind", about: "How many of each kind, what they bought and owe.", ask: { source: "customers", range: "all", groupBy: ["kind"], columns: ["bought", "owed"] } },
      { name: "Customers by city", about: "How many in each city, what they bought and owe.", ask: { source: "customers", range: "all", groupBy: ["city"], columns: ["bought", "owed"] } },
      { name: "What each customer bought", about: "This month: customer, then medicine, pieces and amount.", ask: { source: "lines", range: "month", groupBy: ["customer", "medicine"], columns: ["qty", "amount"], filters: [SOLD] } },
      { name: "Not bought for 90 days", about: "Customers whose last invoice is over 90 days old.", ask: { source: "customers", range: "all", columns: ["customer", "kind", "city", "bought", "last"], filters: [{ field: "active", op: "yes" }, { field: "last", op: "before", value: DAYS_90_AGO }], sort: { key: "last", dir: "asc" } } },
      { name: "Licences ending", about: "Customers' licences by the day they end.", ask: { source: "customers", range: "all", columns: ["customer", "kind", "licence", "licenceExpires"], filters: [{ field: "licenceExpires", op: "not_empty" }], sort: { key: "licenceExpires", dir: "asc" } } },
    ],
  },
  online: {
    title: "Online reports",
    about: "Where the business came from (each website, each Messenger page, what the desk typed in), who has the enquiries, which became orders and which were lost.",
    look: "a person or a customer",
    items: [
      { name: "Where the business came from", about: "Each website, each Messenger page and what the desk typed in (calls, walk-ins): enquiries, orders and sales, by agent too.", to: "/reports/online/business", roles: ["online", "admin", "ceo", "management"] },
      { name: "Enquiries by website or page", about: "This month: came in by, then the website or page, with what they sold.", ask: { source: "enquiries", range: "month", compare: "period", groupBy: ["cameIn", "place"], columns: ["sold"] } },
      { name: "Typed in by the desk, by agent", about: "This month's enquiries an agent typed in (calls, walk-ins), by who typed them and what they came by.", ask: { source: "enquiries", range: "month", groupBy: ["typedBy", "place"], columns: ["sold"], filters: [{ field: "cameIn", op: "in", value: ["Typed in by the desk"] }] } },
      { name: "Enquiries by where they came from", about: "This month, with the orders they became.", ask: { source: "enquiries", range: "month", compare: "period", groupBy: ["source"], columns: ["orderTotal"] } },
      { name: "Enquiries by where they stand", about: "This month's enquiries: open, won, lost.", ask: { source: "enquiries", range: "month", groupBy: ["state"], columns: ["orderTotal"] } },
      { name: "Enquiries by who looks after them", about: "This month, by the person they were given to, then where they stand.", ask: { source: "enquiries", range: "month", groupBy: ["assigned", "state"], columns: ["orderTotal"] } },
      { name: "Became orders", about: "This month's enquiries that became an order, by where they came from.", ask: { source: "enquiries", range: "month", groupBy: ["source"], columns: ["orderTotal"], filters: [{ field: "ordered", op: "yes" }] } },
      { name: "Lost, and why", about: "This month's lost enquiries by why.", ask: { source: "enquiries", range: "month", groupBy: ["lostReason"], columns: [], filters: [{ field: "lostReason", op: "not_empty" }] } },
      { name: "Enquiries day by day", about: "How many came each day this month.", ask: { source: "enquiries", range: "month", groupBy: ["created@day"], columns: ["orderTotal"] } },
    ],
  },
  pap: {
    title: "PAP reports",
    about: "Guarantee-letter cases: their kinds, who has them, their orders and money.",
    look: "a person or a customer",
    items: [
      { name: "Cases by kind", about: "This year's enquiries by kind of case.", ask: { source: "enquiries", range: "year", groupBy: ["caseType"], columns: ["orderTotal"] } },
      { name: "Cases by kind and where they stand", about: "This year, kind of case then where each stands.", ask: { source: "enquiries", range: "year", groupBy: ["caseType", "state"], columns: ["orderTotal"] } },
      { name: "PAP cases", about: "Every guarantee-letter case and its step.", to: "/pap", roles: TOP },
      { name: "Guarantee letters' money", about: "Marked by PAP, confirmed by Finance.", to: "/finance/gl", roles: TOP },
    ],
  },
  field: {
    title: "Field reports",
    about: "Visits: who went, to whom, how they ended, what was expected.",
    look: "a person or a customer",
    items: [
      { name: "Visits by person", about: "This month's visits by who went, against the month before.", ask: { source: "visits", range: "month", compare: "period", groupBy: ["person"], columns: ["chance"] } },
      { name: "Visits by how they ended", about: "This month's visits by how each ended.", ask: { source: "visits", range: "month", groupBy: ["outcome"], columns: ["chance"] } },
      { name: "Visits by person and how they ended", about: "Who went, then how each visit ended.", ask: { source: "visits", range: "month", groupBy: ["person", "outcome"], columns: ["chance"] } },
      { name: "Visits not on the plan", about: "This month's unplanned visits, by person.", ask: { source: "visits", range: "month", groupBy: ["person"], columns: ["chance"], filters: [{ field: "unplanned", op: "yes" }] } },
      { name: "Visits by kind of customer", about: "Doctors, hospitals, drugstores: this month's visits.", ask: { source: "visits", range: "month", groupBy: ["kind"], columns: ["chance"] } },
      { name: "Visits day by day", about: "Visits each day this month.", ask: { source: "visits", range: "month", groupBy: ["day@day"], columns: ["chance"] } },
      { name: "Visits report", about: "Visits planned and made, by person and by day.", to: "/field/report", roles: TOP },
      { name: "Visit reports", about: "The field team's visit reports, as they wrote them.", to: "/field/reports", roles: TOP },
    ],
  },
};

export function AppReportsPage() {
  const key = useParams().app ?? "";
  const app = APP_REPORTS[key];
  const me = useMe();
  const open = useOpenOnPress();
  const catalog = useQuery({ queryKey: ["report-maker", "catalog"], queryFn: () => api<ReportCatalog>("/api/report-maker/catalog"), staleTime: 600_000, retry: false });
  if (!app) return <Navigate to="/reports" replace />;
  const role = me.data?.role ?? "";
  const sources = (catalog.data?.sources ?? []).map((one) => one.key);
  const items = app.items
    .filter((item) => (item.ask ? sources.includes(item.ask.source) : !item.roles || item.roles.includes(role)))
    .map((item) => ({ ...item, href: item.ask ? reportHref(item.ask, item.name) : (item.to as string) }));
  const maker = sources.length > 0;
  return (
    <div className="mx-auto w-full max-w-screen-xl space-y-4">
      <PageHead title={app.title} sub={app.about} />
      {maker && (
        <section className="grid gap-3 md:grid-cols-2">
          <Link to="/reports/find" className={`${CARD} flex items-center gap-3 p-4 hover:border-emerald-300 hover:bg-emerald-50/40`}>
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Search className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-slate-900">Look it up</span>
              <span className="block text-[13px] text-slate-500">Type {app.look}, tick what you want to see.</span>
            </span>
            <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
          </Link>
          <Link to="/reports/new" className={`${CARD} flex items-center gap-3 p-4 hover:border-emerald-300 hover:bg-emerald-50/40`}>
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
              <FilePlus2 className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-slate-900">Create a report</span>
              <span className="block text-[13px] text-slate-500">Pick what, the days, the columns, the filters, up to four groupings; keep it.</span>
            </span>
            <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
          </Link>
        </section>
      )}
      {catalog.isPending ? (
        <p className="text-[13px] text-slate-500">Loading the reports…</p>
      ) : items.length === 0 ? (
        <p className={`${CARD} p-4 text-[13.5px] text-slate-600`}>No report here is part of your desk.</p>
      ) : (
        <ul className={`${CARD} divide-y divide-slate-100`}>
          {items.map((item) => (
            <li key={item.name} onClick={open(item.href)} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-emerald-50/50">
              <div className="min-w-0 flex-1">
                <Link to={item.href} className="block text-[14.5px] font-semibold text-slate-900 hover:text-emerald-800">
                  {item.name}
                </Link>
                <div className="text-[13px] text-slate-500">{item.about}</div>
              </div>
              {item.ask && <span className="hidden shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-semibold text-slate-600 sm:inline">Can be changed</span>}
              <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
