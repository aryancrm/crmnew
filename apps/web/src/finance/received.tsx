// Money received (29 Nov, Finance rebuilt, Aryan: "Yes, build it"): every payment in, by month, in
// the Invoices page's look. It replaces Payments received and Due payments' Collected. Tabs by how
// the money came, each with how many and how much (Money in is what the board and the CEO call
// collected; points, tax withheld, a customer's credit and deductions settle invoices without
// money, so they are a tab apart); chips by how the order was due; one summary line; the search;
// then a row a payment: the day, the order it went on (one number), the customer, the seller, how it
// was due, how it came, its reference, who recorded it and when, the amount, a part payment named.

import type { BookList, MoneyReceived, PaymentMethod, PayWay } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { EmptyState, NoResults } from "../no-results";
import { Button, Card, count, dayLabel, PageHead, PageState, peso, useOpenOnPress } from "../ui";
import { recordedAt } from "./money";
import { MoneyChip, MoneyTabs } from "./money-look";

type Row = MoneyReceived["rows"][number];
/** A tab: every way money came in, one way, or what settled without money. */
type Tab = "money" | PaymentMethod | "none";

const MONEY_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "bank", label: "Bank transfer" },
  { key: "check", label: "Check" },
  { key: "ewallet", label: "GCash / Maya" },
  { key: "other", label: "Other" },
];
/** How the order was due (nothing from before comes in here: that money is recorded in Books). */
export const DUE_WAYS: { key: PayWay; label: string }[] = [
  { key: "cod", label: "Cash on delivery" },
  { key: "credit", label: "Credit" },
  { key: "gl", label: "Guarantee letter" },
  { key: "advance", label: "In advance" },
];

type Sum = { n: number; amount: number };
const sumOf = (rows: Row[]): Sum => ({ n: rows.length, amount: rows.reduce((total, row) => total + row.amount, 0) });
const inTab = (tab: Tab) => (row: Row) => (tab === "money" ? row.money : tab === "none" ? !row.money : row.method === tab);

/**
 * The page's figures from the month's payments (narrowed by the search): each tab's within the way
 * picked, each way's within the tab picked, and the list. Every figure is the list it opens; Money in
 * and Without money add up to every payment of the month (Payments received's), the ways to the tab.
 * The ways of paying shown are those with payments, Money in and Without money always.
 */
export function receivedFigures(rows: Row[], tab: Tab, way: string | null) {
  const chip = (row: Row) => !way || row.way === way;
  const tabs: { key: Tab; label: string; n: number; amount: number }[] = [
    { key: "money", label: "Money in", ...sumOf(rows.filter(inTab("money")).filter(chip)) },
    ...MONEY_METHODS.filter((one) => one.key === tab || rows.some((row) => row.method === one.key)).map((one) => ({
      key: one.key as Tab,
      label: one.label,
      ...sumOf(rows.filter(inTab(one.key)).filter(chip)),
    })),
    { key: "none", label: "Without money", ...sumOf(rows.filter(inTab("none")).filter(chip)) },
  ];
  const tabbed = rows.filter(inTab(tab));
  return {
    tabs,
    ways: DUE_WAYS.map((one) => ({ ...one, ...sumOf(tabbed.filter((row) => row.way === one.key)) })),
    list: tabbed.filter(chip),
  };
}

const payments = (n: number) => `${count(n)} ${n === 1 ? "payment" : "payments"}`;
/** This month in Manila, "2026-11". */
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()).slice(0, 7);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The days Money received is read for: a month, or days picked (the CEO's Collected card opens its
 *  days here, 29 Nov, R6: with October picked it opened November). */
export type ReceivedDays = { month: string; range?: { from: string; to: string } | null };

/** Where those days are read (one place, so the CEO's card and this page read the very same list):
 *  the read's key, its address on the API, and the page's own address. */
export function receivedRead(days: ReceivedDays) {
  const query = days.range ? `from=${days.range.from}&to=${days.range.to}` : `month=${days.month}`;
  return {
    key: days.range ? ["finance", "received", days.range.from, days.range.to] : ["finance", "received", days.month],
    api: `/api/finance/received?${query}`,
    page: `/finance/received?${query}`,
  };
}
const shiftMonth = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year ?? 2026, (number ?? 1) - 1 + by, 1)).toISOString().slice(0, 7);
};

/** A part payment named the one way every screen names it, "Part paid · ₱3,226 left" (29 Nov, R5: it
 *  said "Part payment"), or what became of the rest since: paid in full, or a letter's rest let go
 *  (settled, never "paid in full"). */
function PartNote({ row }: { row: Row }) {
  if (row.cancelled) return <span className="block text-[11px] font-normal text-slate-500">Order cancelled</span>;
  if (!row.part) return null;
  const letGo = row.part.letGo ?? 0;
  return (
    <span className="block text-[11px] font-normal text-violet-800">
      Part paid ·{" "}
      {row.part.leftNow > 0 ? `${peso(row.part.leftNow)} left` : letGo > 0 ? `settled since: ${peso(letGo)} let go` : "paid in full since"}
    </span>
  );
}

/** How it came, and for a guarantee letter's money who paid it. */
const howItCame = (row: Row) =>
  `${row.methodLabel}${row.payer === "agency" ? " · the agency" : row.payer === "customer" && row.way === "gl" ? " · the patient" : ""}`;

export function MoneyReceivedPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const open = useOpenOnPress();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const source = ["historical", "zoho"].includes(params.get("source") ?? "") ? "zoho" : "crm";
  const asked = params.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : thisMonth();
  // Days picked (from the CEO's Collected card): read as its Home reads them, a whole month as that month.
  const first = params.get("from") ?? "";
  const last = params.get("to") ?? "";
  const read = receivedRead({ month, range: DAY.test(first) && DAY.test(last) ? { from: first, to: last } : null });
  const query = useQuery({
    queryKey: read.key,
    queryFn: () => api<MoneyReceived>(read.api),
    enabled: source === "crm",
    placeholderData: (previous) => previous,
  });
  const zohoPage = Math.max(1, Number(params.get("zpage") ?? 1) || 1);
  const zohoQuery = useQuery({
    queryKey: ["books", "customer_payment", "inline", q.trim(), zohoPage],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (zohoPage > 1) qs.set("page", String(zohoPage));
      return api<BookList>(`/api/books/customer_payment?${qs}`);
    },
    enabled: source === "zoho",
    placeholderData: (previous) => previous,
  });
  // "?method=cash" of Payments received lands on its tab.
  const askedTab = params.get("tab") ?? params.get("method") ?? "";
  const tab: Tab = ["money", "none", ...MONEY_METHODS.map((one) => one.key)].includes(askedTab) ? (askedTab as Tab) : "money";
  const way = params.get("way");
  const from = { from: `${location.pathname}${location.search}` };
  const change = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("method");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const sourceToggle = (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
      <button
        type="button"
        onClick={() => change({ source: null, zpage: null })}
        className={`rounded-lg px-3 py-1.5 ${source === "crm" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
      >
        CRM
      </button>
      <button
        type="button"
        onClick={() => change({ source: "historical" })}
        className={`rounded-lg px-3 py-1.5 ${source === "zoho" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
      >
        Historical
      </button>
    </div>
  );
  const recordBtn = (
    <Link
      to="/books/paymentsreceived/new"
      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-[13px] font-semibold text-white hover:bg-brand-dark"
    >
      <Plus size={15} aria-hidden="true" />
      Record receipt / advance
    </Link>
  );

  if (source === "zoho") {
    const zData = zohoQuery.data;
    if (!zData) return <PageState query={zohoQuery} what="historical payments received" />;
    const zPages = Math.max(1, Math.ceil(zData.total / zData.perPage));
    return (
      <div className="mx-auto max-w-[88rem]">
        <PageHead
          title="Money received"
          sub="Historical customer payments & advances brought over from the old system."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {sourceToggle}
              {recordBtn}
            </div>
          }
        />
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search historical payments received"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Payment #, customer or reference"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/10 focus:outline-none"
              />
            </div>
            <div className="text-[13px] text-ink-2">{count(zData.total)} historical payments</div>
          </div>
          {zData.rows.length === 0 ? (
            <NoResults title="No historical payment matches.">Clear the search to see all.</NoResults>
          ) : (
            <table className="t">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Payment #</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th className="num">Amount</th>
                  <th className="num">Unused</th>
                </tr>
              </thead>
              <tbody>
                {zData.rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => navigate(`/books/paymentsreceived/${row.id}`)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="whitespace-nowrap">{dayLabel(row.date)}</td>
                    <td className="font-semibold text-brand-dark">{row.number}</td>
                    <td>{row.party ?? "—"}</td>
                    <td className="text-xs uppercase text-slate-600">{row.status}</td>
                    <td className="num tabular-nums">{peso(row.total)}</td>
                    <td className="num font-semibold tabular-nums">{peso(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {zPages > 1 && (
            <div className="flex items-center justify-between border-t border-line-soft px-4 py-3 text-xs text-slate-600">
              <span>Page {zData.page} of {zPages}</span>
              <div className="flex gap-2">
                <Button disabled={zData.page <= 1} onClick={() => change({ zpage: String(zData.page - 1) })}>Previous</Button>
                <Button disabled={zData.page >= zPages} onClick={() => change({ zpage: String(zData.page + 1) })}>Next</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    );
  }

  const data = query.data;
  if (!data) return <PageState query={query} what="the money received" />;

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = data.rows.filter((row) =>
    words.every((word) =>
      [row.orderCode, row.customer, row.seller, row.team, row.reference, row.by].filter(Boolean).join(" ").toLowerCase().includes(word),
    ),
  );
  const figures = receivedFigures(found, tab, way);
  const listed = sumOf(figures.list);
  const summary =
    tab === "none"
      ? `${payments(listed.n)} · ${peso(listed.amount)} settled without money (points, tax withheld, a customer's credit, deductions, a guarantee letter's rest let go)`
      : `${payments(listed.n)} · ${peso(listed.amount)} received`;

  return (
    <div className="mx-auto max-w-[88rem]">
      <PageHead
        title="Money received"
        sub="Every payment in, by month: how it came, how the order was due, who recorded it."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {sourceToggle}
            {recordBtn}
            {data.range ? (
            // The days picked on the CEO's Home, said as it says them; one press shows their whole month.
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
              <span className="min-w-32 px-2 text-center text-sm font-semibold">{data.range.label}</span>
              <button
                type="button"
                aria-label={`The whole of ${data.monthLabel}`}
                title={`The whole of ${data.monthLabel}`}
                className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                onClick={() => change({ month: data.month, from: null, to: null })}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                aria-label="Month before"
                className="grid size-8 place-items-center rounded-lg hover:bg-slate-100"
                onClick={() => change({ month: shiftMonth(data.month, -1), from: null, to: null })}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="min-w-32 text-center text-sm font-semibold">{data.monthLabel}</span>
              <button
                type="button"
                aria-label="Month after"
                disabled={data.month >= thisMonth()}
                className="grid size-8 place-items-center rounded-lg hover:bg-slate-100 disabled:opacity-30"
                onClick={() => change({ month: shiftMonth(data.month, 1), from: null, to: null })}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          </div>
        }
      >
        <MoneyTabs
          label="How it came"
          value={tab}
          onChange={(key) => change({ tab: key === "money" ? null : key })}
          tabs={figures.tabs.map((one) => ({ key: one.key, label: one.label, count: one.n, amount: one.amount }))}
        />
      </PageHead>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-line-soft px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search the money received"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Order, customer, seller or reference"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/10 focus:outline-none"
              />
            </div>
            <div className="text-[13px] font-semibold text-ink">{summary}</div>
          </div>
          {/* How the order was due: each chip the list it opens, within the tab picked. */}
          <div className="flex flex-wrap items-center gap-1.5">
            {figures.ways.map((one) => (
              <MoneyChip
                key={one.key}
                label={one.label}
                n={one.n}
                amount={one.amount}
                on={way === one.key}
                onPress={() => change({ way: way === one.key ? null : one.key })}
              />
            ))}
          </div>
        </div>

        {figures.list.length === 0 ? (
          q.trim() ? (
            <NoResults title="Nothing matches the search.">Check the spelling, or clear the search.</NoResults>
          ) : (
            <EmptyState title={`Nothing here in ${data.range?.label ?? data.monthLabel}.`}>
              Payments recorded in these days show here. Try another month, tab or chip.
            </EmptyState>
          )
        ) : (
          <>
            <ul className="divide-y divide-slate-100 lg:hidden">
              {figures.list.map((row) => (
                <li key={row.id} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/orders/${row.orderId}`} state={from} className="font-semibold hover:underline">
                        {row.orderCode}
                      </Link>
                      <div className="text-[13px] text-slate-800">
                        <Link to={`/customers/${row.customerId}`} state={from} className="hover:underline">
                          {row.customer}
                        </Link>
                      </div>
                      <div className="text-[12px] text-slate-500">
                        {row.seller}
                        {row.team && ` · ${row.team}`}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-semibold tabular-nums">
                      {peso(row.amount)}
                      <PartNote row={row} />
                    </div>
                  </div>
                  <div className="mt-1.5 text-[12px] text-slate-700">{row.wayWords}</div>
                  <div className="text-[12px] text-slate-500">
                    {howItCame(row)}
                    {row.reference ? ` · ${row.reference}` : ""} · {dayLabel(row.paidOn)}, recorded by {row.by} {recordedAt(row.at, row.paidOn)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              {/* Each thing once, so it fits a laptop: the reference under how the money came, the
                  day said once (the time it was recorded under who recorded it). */}
              <table className="t [&_td]:px-2.5 [&_th]:px-2.5">
                <thead>
                  <tr>
                    <th>Received on</th>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Seller</th>
                    <th>How it was due</th>
                    <th>How it came</th>
                    <th>Recorded by</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {figures.list.map((row) => (
                    <tr key={row.id} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer">
                      <td className="whitespace-nowrap">{dayLabel(row.paidOn, data.today)}</td>
                      <td>
                        <Link to={`/orders/${row.orderId}`} state={from} className="font-semibold whitespace-nowrap hover:underline">
                          {row.orderCode}
                        </Link>
                      </td>
                      <td>
                        <Link to={`/customers/${row.customerId}`} state={from} className="font-semibold hover:underline">
                          {row.customer}
                        </Link>
                      </td>
                      <td>
                        {row.seller}
                        {row.team && <div className="text-xs text-ink-2">{row.team}</div>}
                      </td>
                      <td>{row.wayWords}</td>
                      <td>
                        {howItCame(row)}
                        {row.reference && <div className="max-w-44 text-xs break-all text-ink-2">{row.reference}</div>}
                      </td>
                      <td className="whitespace-nowrap">
                        {row.by}
                        <div className="text-xs text-ink-2">{recordedAt(row.at, row.paidOn)}</div>
                      </td>
                      <td className="num font-semibold whitespace-nowrap">
                        {peso(row.amount)}
                        <PartNote row={row} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
