// Due payments, Finance's (Aryan, 29 Nov afternoon: "one Due, left to collect, and one Collected,
// that's all"; the page made a tab per way of paying that had money due, so with only letters due
// cash on delivery and credit seemed missing).
// - Due: every order with money still to come, in one list whatever the way: cash on delivery,
//   credit of any days (terms aren't fixed 30 or 45 days: "anything can happen"), guarantee letters
//   of every agency (one way like the others, never late on a fixed day) and Zoho's open invoices
//   from before the switch. Above it the total due, the very figure Customers owe and Collections
//   say (the same list's), and on one line each where it comes from and how it stands, every figure
//   a filter (pressed again: everything). Late first, then due now, the cash with the rider, then
//   cash on delivery not delivered yet: not owed yet, so apart from the total.
// - A row is one order with one ID, the order's (its invoice is on the order page); pressed
//   anywhere it opens the order. Record payment opens the Record payment window (a part payment
//   is said and asked there, 29 Nov); a part-paid order says "Part paid · ₱X left".
// - Collected: the money that came in over a month, one row per order, how it was due and how it
//   was paid; its total is Payments received's for the same month. No terms column.

import type { CollectedLater, OwedInvoices, PayWay } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { EmptyState, NoResults } from "../no-results";
import { Button, CARD, count, dayLabel, PageHead, PageState, peso, Tabs, useOpenOnPress } from "../ui";
import { RecordPaymentDialog } from "./parts";

type Row = OwedInvoices["rows"][number];
type Paid = CollectedLater["rows"][number];
/** Where a due payment stands. */
export type Stand = "late" | "due" | "rider" | "waiting";

/** Where a row stands: late (past its day), due now, the cash the rider collected at the door for
 *  Finance to record (never late, finance/dues.ts), or cash on delivery not delivered yet (not owed
 *  yet). A credit order not delivered yet is owed (Customers owe and Collections count it), its days
 *  starting at delivery: due, never late. */
export const standOf = (row: Row): Stand =>
  row.state === "late" ? "late" : row.state === "on_delivery" ? "waiting" : row.riderCash > 0 ? "rider" : "due";

const STAND_RANK: Record<Stand, number> = { late: 0, due: 1, rider: 2, waiting: 3 };

/** The ways money comes, in this order; In advance only shows when something is owed that way. */
export const WAYS: { key: PayWay; label: string }[] = [
  { key: "cod", label: "Cash on delivery" },
  { key: "credit", label: "Credit terms" },
  { key: "gl", label: "Guarantee letters" },
  { key: "before", label: "From before" },
  { key: "advance", label: "In advance" },
];
export const STANDS: { key: Stand; label: string }[] = [
  { key: "late", label: "Late" },
  { key: "due", label: "Due now" },
  { key: "rider", label: "Cash with the rider" },
  { key: "waiting", label: "Not delivered yet" },
];

type Sum = { amount: number; orders: number };
const owedSum = (rows: Row[]): Sum => ({ amount: rows.reduce((total, row) => total + row.balance, 0), orders: rows.length });
const paidSum = (rows: Paid[]): Sum => ({ amount: rows.reduce((total, row) => total + row.amount, 0), orders: rows.length });
/** A letter's agency as a filter's key ("PCSO"; "-" when the order names none). */
const agencyKey = (row: Row) => row.agency || "-";

/**
 * The Due tab's figures, from its rows: the total due (every row but cash on delivery not delivered
 * yet: Customers owe's total), each way's part of it and each agency's, each standing's, and what is
 * not owed yet apart. The ways add up to the total, so do Late, Due now and the rider's cash.
 */
export function dueFigures(rows: Row[]) {
  const owed = rows.filter((row) => standOf(row) !== "waiting");
  const waiting = rows.filter((row) => standOf(row) === "waiting");
  const agencies = [...new Set(rows.filter((row) => row.way === "gl").map(agencyKey))]
    .map((agency) => ({
      agency,
      ...owedSum(owed.filter((row) => row.way === "gl" && agencyKey(row) === agency)),
      waiting: owedSum(waiting.filter((row) => row.way === "gl" && agencyKey(row) === agency)),
    }))
    .sort((a, b) => b.amount - a.amount || a.agency.localeCompare(b.agency));
  return {
    total: owedSum(owed),
    customers: new Set(owed.map((row) => row.customerId)).size,
    ways: WAYS.map((way) => ({
      ...way,
      ...owedSum(owed.filter((row) => row.way === way.key)),
      waiting: owedSum(waiting.filter((row) => row.way === way.key)),
    })).filter((way) => way.key !== "advance" || way.orders + way.waiting.orders > 0),
    agencies,
    stands: STANDS.map((stand) => ({ ...stand, ...owedSum(rows.filter((row) => standOf(row) === stand.key)) })),
    waiting: owedSum(waiting),
  };
}

/** Collected's figures, from its rows: the total, and each way's part of it (nothing comes in here
 *  from before: that money is recorded in Books). */
export function collectedFigures(rows: Paid[]) {
  return {
    total: paidSum(rows),
    ways: WAYS.filter((way) => way.key !== "before").map((way) => ({ ...way, ...paidSum(rows.filter((row) => row.way === way.key)) })),
  };
}

/** Late first (the latest first), then due now (the soonest day first), the rider's cash, and cash
 *  on delivery not delivered yet. */
const byStanding = (a: Row, b: Row) =>
  STAND_RANK[standOf(a)] - STAND_RANK[standOf(b)] ||
  b.daysLate - a.daysLate ||
  (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") ||
  b.balance - a.balance;

const orders = (n: number) => `${count(n)} ${n === 1 ? "order" : "orders"}`;
const days = (n: number) => `${count(n)} ${n === 1 ? "day" : "days"}`;
/** This month in Manila, "2026-11". */
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()).slice(0, 7);
const shiftMonth = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year ?? 2026, (number ?? 1) - 1 + by, 1)).toISOString().slice(0, 7);
};

/** Where a row opens: its order; an invoice from before, in Books. */
const rowHref = (row: { invoiceId: number; orderId: number | null }) =>
  row.invoiceId < 0 ? `/books/invoices/${-row.invoiceId}` : row.orderId ? `/orders/${row.orderId}` : null;
/** A row's one ID: its order's code; an invoice from before, its number in Books. */
const rowId = (row: Row) => (row.invoiceId < 0 || !row.orderCode ? row.invoiceCode : row.orderCode);

/** The day credit is to be paid by: the invoice's day (from delivery, or the day agreed); before
 *  delivery, its own days from delivery. Zoho's invoices keep their day. Nothing for the others. */
function toPayBy(row: Row): string | null {
  if (row.way !== "credit" && row.way !== "before") return null;
  if (row.dueOn) return dayLabel(row.dueOn);
  return /^\d+ days?$/.test(row.terms) ? `${row.terms} after delivery` : "After delivery";
}

function StandPill({ row }: { row: Row }) {
  const stand = standOf(row);
  const [tone, words] =
    stand === "late"
      ? ["bg-rose-100 text-rose-700", `Late ${days(row.daysLate)}`]
      : stand === "due"
        ? ["bg-amber-100 text-amber-800", "Due"]
        : stand === "rider"
          ? ["bg-sky-100 text-sky-800", "Cash with the rider"]
          : ["bg-slate-100 text-slate-600", "Not delivered yet"];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tone}`}>{words}</span>;
}

/** What Dispatch noted of the cash at the door (19 Nov): who has it; Finance records it once it is
 *  in the bank. A delivered cash-on-delivery order with nothing noted says so. */
function CashNote({ row }: { row: Row }) {
  if (row.codCash)
    return (
      <span className="mt-1 block text-[11px] leading-snug text-sky-800">
        {peso(row.codCash.amount)} with {row.codCash.by}, {dayLabel(row.codCash.on)}: record it once it is in the bank
      </span>
    );
  if (row.way === "cod" && row.deliveredOn)
    return <span className="mt-1 block text-[11px] leading-snug text-slate-500">Dispatch hasn't noted the cash yet</span>;
  return null;
}

/** A figure that is a filter: its name, how much, how many; pressed, the list shows those. */
function Figure({
  label,
  sum,
  on,
  onPress,
  note,
  small,
}: {
  label: string;
  sum: Sum;
  on: boolean;
  onPress: () => void;
  note?: ReactNode;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      className={`min-w-0 rounded-xl border text-left transition ${small ? "px-2.5 py-1.5" : "px-3 py-2"} ${
        on ? "border-brand bg-emerald-50/70 ring-2 ring-brand/20" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <span className={`block font-semibold text-slate-600 ${small ? "text-[11px]" : "text-[12px]"}`}>{label}</span>
      <span className={`block font-bold text-slate-900 tabular-nums ${small ? "text-[13px]" : "text-[15px]"}`}>{peso(sum.amount)}</span>
      <span className="block text-[11px] text-slate-500">
        {orders(sum.orders)}
        {note}
      </span>
    </button>
  );
}

export function CollectPage() {
  const me = useMe();
  const location = useLocation();
  const open = useOpenOnPress();
  const [params, setParams] = useSearchParams();
  const tab: "due" | "collected" = params.get("tab") === "collected" ? "collected" : "due";
  const [q, setQ] = useState("");
  const [paying, setPaying] = useState<Row | null>(null);
  const owed = useQuery({
    queryKey: ["finance", "collect", "owed"],
    queryFn: () => api<OwedInvoices>("/api/finance/owed/invoices"),
    enabled: tab === "due",
  });
  const asked = params.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : thisMonth();
  const collected = useQuery({
    queryKey: ["finance", "collect", "collected", month],
    queryFn: () => api<CollectedLater>(`/api/finance/collected?month=${month}`),
    enabled: tab === "collected",
    placeholderData: (previous) => previous,
  });
  const canMark = ["finance", "admin"].includes(me.data?.role ?? "");
  const from = { from: `${location.pathname}${location.search}` };
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  // One filter at a time (a way, an agency or a standing); pressed again, everything.
  const way = params.get("way");
  const agency = params.get("agency");
  const stand = params.get("stand");
  const change = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const pick = (key: "way" | "agency" | "stand", value: string) =>
    change({ way: null, agency: null, stand: null, [key]: params.get(key) === value ? null : value });
  const showAll = () => change({ way: null, agency: null, stand: null });
  const anyFilter = Boolean(way || agency || stand);

  const search = (
    <div className="relative mb-3 max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Search customer, order or seller"
        aria-label="Search the payments"
        className="h-10 w-full rounded-[10px] border border-slate-300 bg-white pr-3 pl-9 text-sm focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none"
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-[88rem]">
      <PageHead
        title="Due payments"
        sub="Every payment still to come, in one list: cash on delivery, credit terms, guarantee letters and invoices from before. Mark each one paid when the money comes in."
      >
        <div className="w-fit">
          <Tabs
            tabs={[
              { key: "due" as const, label: "Due" },
              { key: "collected" as const, label: "Collected" },
            ]}
            value={tab}
            onChange={(key) => change({ tab: key === "collected" ? "collected" : null, way: null, agency: null, stand: null })}
          />
        </div>
      </PageHead>

      {/* Drawn by plain functions, not components of their own: the search box inside keeps its
          place (and the cursor) while one types. */}
      {tab === "due" && (owed.data ? dueTab(owed.data) : <PageState query={owed} what="the payments due" />)}
      {tab === "collected" &&
        (collected.data ? collectedTab(collected.data) : <PageState query={collected} what="the payments collected" />)}

      {paying && paying.orderId && (
        <RecordPaymentDialog
          invoiceId={paying.invoiceId}
          code={paying.invoiceCode}
          balance={paying.balance}
          orderId={paying.orderId}
          proofs={[]}
          onClose={() => setPaying(null)}
        />
      )}
    </div>
  );

  function dueTab(data: OwedInvoices) {
    const all = [...data.rows].sort(byStanding);
    const figures = dueFigures(all);
    const chosen = all.filter(
      (row) =>
        (!way || row.way === way) &&
        (!agency || (row.way === "gl" && agencyKey(row) === agency)) &&
        (!stand || standOf(row) === stand),
    );
    const shown = chosen.filter((row) => hits([row.orderCode, row.invoiceCode, row.customer, row.medrep, row.team, row.city].filter(Boolean).join(" ")));
    const owedRows = shown.filter((row) => standOf(row) !== "waiting");
    const waitingRows = shown.filter((row) => standOf(row) === "waiting");
    const chosenOwed = chosen.filter((row) => standOf(row) !== "waiting");
    const chosenWaiting = chosen.filter((row) => standOf(row) === "waiting");
    const chosenWords = way
      ? (WAYS.find((one) => one.key === way)?.label ?? way)
      : agency
        ? `Guarantee letters · ${agency === "-" ? "agency not named" : agency}`
        : (STANDS.find((one) => one.key === stand)?.label ?? "");
    const notOwedNote = (sum: Sum) =>
      sum.orders > 0 ? <span className="text-slate-400"> · +{peso(sum.amount)} not delivered yet</span> : null;
    // Record payment ("Mark paid" sounded like all of it, 29 Nov); an invoice from before is paid in Books.
    const action = (row: Row) =>
      !canMark ? null : row.invoiceId < 0 ? (
        <Link to={`/books/invoices/${-row.invoiceId}`} state={from} className="text-[12px] font-semibold text-slate-500 hover:underline">
          Record in Books
        </Link>
      ) : !row.orderId ? null : standOf(row) === "waiting" ? (
        <span className="text-[11px] text-slate-400">After delivery</span>
      ) : (
        <Button small variant={row.deliveredOn ? "primary" : "plain"} onClick={() => setPaying(row)}>
          Record payment
        </Button>
      );
    const idLink = (row: Row) => {
      const href = rowHref(row);
      return href ? (
        <Link to={href} state={from} className="font-semibold text-slate-900 hover:underline">
          {rowId(row)}
        </Link>
      ) : (
        <span className="font-semibold text-slate-900">{rowId(row)}</span>
      );
    };
    const customerLink = (row: Row) => (
      <Link to={`/customers/${row.customerId}`} state={from} className="hover:underline">
        {row.customer}
      </Link>
    );
    const delivered = (row: Row) => (row.deliveredOn ? dayLabel(row.deliveredOn) : row.way === "before" ? "—" : "Not yet");
    const pressRow = (row: Row) => {
      const href = rowHref(row);
      return href ? open(href) : undefined;
    };
    const waitingHead = `Not delivered yet · not owed yet · ${peso(owedSum(waitingRows).amount)} · ${orders(waitingRows.length)}`;

    return (
      <>
        {/* The total due and, under it, where it comes from and how it stands: each a filter. */}
        <section className={`${CARD} mb-4 p-4 sm:p-5`}>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
            <div>
              <div className="text-xs text-slate-500">Total due</div>
              <div className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{peso(figures.total.amount)}</div>
            </div>
            <div className="pb-1 text-[13px] text-slate-600">
              {orders(figures.total.orders)} · {count(figures.customers)} {figures.customers === 1 ? "customer" : "customers"}
            </div>
          </div>
          {figures.waiting.orders > 0 && (
            <p className="mt-1 text-[12px] text-slate-500">
              Not counting {peso(figures.waiting.amount)} of cash on delivery not delivered yet ({orders(figures.waiting.orders)}):
              owed once delivered.
            </p>
          )}
          {/* Paid in advance, the money not checked yet: not owed till Finance checks it (dues.ts),
              named for what it is, as Customers owe says it; Finance checks it on Prepaid orders. */}
          {data.checking.length > 0 && (
            <p className="mt-1 text-[12px] text-slate-500">
              Not counting {peso(data.totals.checking)} paid in advance, the money not checked yet ({orders(data.checking.length)}):{" "}
              <Link to="/finance/prepaid" className="font-semibold text-emerald-700 hover:underline">
                Prepaid orders
              </Link>
            </p>
          )}

          <div className="mt-4 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Where it comes from</div>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-stretch">
            {figures.ways.map((one) => (
              <Figure
                key={one.key}
                label={one.label}
                sum={one}
                on={way === one.key}
                onPress={() => pick("way", one.key)}
                note={notOwedNote(one.waiting)}
              />
            ))}
          </div>
          {figures.agencies.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Guarantee letters by agency:</span>
              {figures.agencies.map((one) => (
                <Figure
                  key={one.agency}
                  small
                  label={one.agency === "-" ? "Agency not named" : one.agency}
                  sum={one}
                  on={agency === one.agency}
                  onPress={() => pick("agency", one.agency)}
                  note={notOwedNote(one.waiting)}
                />
              ))}
            </div>
          )}

          <div className="mt-4 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">How it stands</div>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-stretch">
            {figures.stands.map((one) => (
              <Fragment key={one.key}>
                {/* Not owed yet, so apart from the three that make the total. */}
                {one.key === "waiting" && <span aria-hidden="true" className="mx-1 hidden w-px self-stretch bg-slate-200 sm:block" />}
                <Figure
                  label={one.label}
                  sum={one}
                  on={stand === one.key}
                  onPress={() => pick("stand", one.key)}
                  note={one.key === "waiting" ? <span className="text-slate-400"> · not owed yet</span> : null}
                />
              </Fragment>
            ))}
          </div>
        </section>

        {search}

        {anyFilter && (
          // The figure pressed, as it read: what is owed this way, the not delivered yet beside it.
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-[13px] text-emerald-900">
            <span>
              {chosenWords}:{" "}
              {stand === "waiting" ? (
                `${peso(owedSum(chosenWaiting).amount)} · ${orders(chosenWaiting.length)} · not owed yet`
              ) : (
                <>
                  {peso(owedSum(chosenOwed).amount)} · {orders(chosenOwed.length)}
                  {chosenWaiting.length > 0 && ` · +${peso(owedSum(chosenWaiting).amount)} not delivered yet (${orders(chosenWaiting.length)})`}
                </>
              )}
            </span>
            <button type="button" onClick={showAll} className="font-semibold underline underline-offset-2">
              Show all
            </button>
          </div>
        )}

        {/* On a phone and a small screen, a card an order, everything in sight; the table from a
            laptop up (no sideways scroll on a phone). */}
        {shown.length > 0 && (
          <ul className={`${CARD} divide-y divide-slate-100 lg:hidden`}>
            {[...owedRows, ...waitingRows].map((row, index) => (
              <li key={row.invoiceId}>
                {index === owedRows.length && waitingRows.length > 0 && (
                  <div className="bg-slate-50 px-4 py-2 text-[12px] font-semibold text-slate-600">{waitingHead}</div>
                )}
                <div onClick={pressRow(row)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {idLink(row)}
                      <div className="text-[13px] text-slate-800">
                        {customerLink(row)}
                        {row.city && <span className="text-slate-500"> · {row.city}</span>}
                      </div>
                      <div className="text-[12px] text-slate-500">
                        {row.medrep}
                        {row.team && ` · ${row.team}`}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-semibold text-slate-900 tabular-nums">{peso(row.balance)}</div>
                      {row.paid > 0 && <div className="text-[11px] text-amber-700">Part paid · of {peso(row.total)}</div>}
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-700">
                    <StandPill row={row} />
                    <span>{row.wayWords}</span>
                  </div>
                  <div className="mt-1 flex items-end justify-between gap-3">
                    <div className="min-w-0 text-[12px] text-slate-500">
                      Delivered {delivered(row)}
                      {toPayBy(row) && ` · To pay by ${toPayBy(row)}`}
                      <CashNote row={row} />
                    </div>
                    {action(row) && <div className="shrink-0">{action(row)}</div>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {shown.length > 0 && (
          <div className={`${CARD} hidden overflow-x-auto lg:block`}>
            <table className="w-full min-w-[960px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-2">Order</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Seller</th>
                  <th className="px-3 py-2">How it is paid</th>
                  <th className="px-3 py-2">Where it stands</th>
                  <th className="px-3 py-2">Delivered</th>
                  <th className="px-3 py-2">To pay by</th>
                  <th className="px-3 py-2 text-right">Still to pay</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...owedRows, ...waitingRows].map((row, index) => [
                  index === owedRows.length && waitingRows.length > 0 ? (
                    <tr key={`head-${row.invoiceId}`} className="bg-slate-50">
                      <td colSpan={9} className="px-4 py-2 text-[12px] font-semibold text-slate-600">
                        {waitingHead}
                      </td>
                    </tr>
                  ) : null,
                  <tr key={row.invoiceId} onClick={pressRow(row)} className="cursor-pointer hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 whitespace-nowrap">{idLink(row)}</td>
                    <td className="px-3 py-2.5">
                      {customerLink(row)}
                      {row.city && <span className="block text-[11px] text-slate-500">{row.city}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.medrep}
                      {row.team && <span className="block text-[11px] text-slate-500">{row.team}</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{row.wayWords}</td>
                    <td className="px-3 py-2.5">
                      <StandPill row={row} />
                      <CashNote row={row} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{delivered(row)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{toPayBy(row) ?? <span className="text-slate-400">—</span>}</td>
                    <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                      {peso(row.balance)}
                      {row.paid > 0 && <span className="block text-[11px] font-normal text-amber-700">Part paid · of {peso(row.total)}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">{action(row)}</td>
                  </tr>,
                ])}
              </tbody>
            </table>
          </div>
        )}

        {shown.length === 0 &&
          (q ? (
            <NoResults title="Nothing matches the search.">Check the spelling, or clear the search to see every payment due.</NoResults>
          ) : anyFilter ? (
            <EmptyState title="Nothing here now.">Payments of this kind still to come show here. Press Show all to see every one.</EmptyState>
          ) : (
            <EmptyState title="Nothing to collect now.">Every order with money still to come shows here, whatever the way.</EmptyState>
          ))}
      </>
    );
  }

  function collectedTab(data: CollectedLater) {
    const figures = collectedFigures(data.rows);
    const chosen = data.rows.filter((row) => !way || row.way === way);
    const shown = chosen.filter((row) => hits([row.orderCode, row.invoiceCode, row.customer, row.medrep, row.team].filter(Boolean).join(" ")));
    const label = data.monthLabel ?? `${dayLabel(data.from)} to ${dayLabel(data.to)}`;
    const notMoney = data.notMoney > 0 ? ` · ${peso(data.notMoney)} of it settled without money (credit, deducted, tax withheld, points)` : "";
    const settled = (row: Paid) =>
      row.cancelled ? (
        <span className="text-slate-500">Order cancelled</span>
      ) : row.balance > 0 ? (
        <span className="text-amber-700">Part paid · {peso(row.balance)} left</span>
      ) : (
        <span className="text-emerald-700">Paid in full</span>
      );
    const received = (row: Paid) => `${dayLabel(row.paidOn)}${row.payments > 1 ? ` · ${count(row.payments)} payments` : ""}`;
    const idLink = (row: Paid) => (
      <Link to={`/orders/${row.orderId}`} state={from} className="font-semibold text-slate-900 hover:underline">
        {row.orderCode}
      </Link>
    );
    const customerLink = (row: Paid) => (
      <Link to={`/customers/${row.customerId}`} state={from} className="hover:underline">
        {row.customer}
      </Link>
    );
    return (
      <>
        <section className={`${CARD} mb-4 p-4 sm:p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">Collected in {label}</div>
              <div className="text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums">{peso(data.sum)}</div>
              <div className="text-[12px] text-slate-500">
                {count(data.payments)} {data.payments === 1 ? "payment" : "payments"} on {orders(data.rows.length)}
                {notMoney}
              </div>
            </div>
            {data.month && (
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  aria-label="Month before"
                  className="grid size-8 place-items-center rounded-lg hover:bg-slate-100"
                  onClick={() => change({ month: shiftMonth(data.month as string, -1) })}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <span className="min-w-32 text-center text-sm font-semibold">{data.monthLabel}</span>
                <button
                  type="button"
                  aria-label="Month after"
                  disabled={(data.month as string) >= thisMonth()}
                  className="grid size-8 place-items-center rounded-lg hover:bg-slate-100 disabled:opacity-30"
                  onClick={() => change({ month: shiftMonth(data.month as string, 1) })}
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          {/* The same payments as Payments received for the month: one number on both pages. */}
          {data.month && (
            <p className="mt-1 text-[12px] text-slate-500">
              The same money as{" "}
              <Link to={`/payments?month=${data.month}`} className="font-semibold text-emerald-700 hover:underline">
                Payments received in {data.monthLabel}
              </Link>
              ; money on invoices from before is recorded in Books.
            </p>
          )}
          <div className="mt-4 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">How it was due</div>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-stretch">
            {figures.ways.map((one) => (
              <Figure key={one.key} label={one.label} sum={one} on={way === one.key} onPress={() => pick("way", one.key)} />
            ))}
          </div>
        </section>

        {search}

        {way && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-[13px] text-emerald-900">
            <span>
              {WAYS.find((one) => one.key === way)?.label ?? way}: {peso(paidSum(chosen).amount)} · {orders(chosen.length)}
            </span>
            <button type="button" onClick={showAll} className="font-semibold underline underline-offset-2">
              Show all
            </button>
          </div>
        )}

        {shown.length > 0 && (
          <ul className={`${CARD} divide-y divide-slate-100 lg:hidden`}>
            {shown.map((row) => (
              <li key={row.invoiceId} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {idLink(row)}
                    <div className="text-[13px] text-slate-800">{customerLink(row)}</div>
                    <div className="text-[12px] text-slate-500">
                      {row.medrep}
                      {row.team && ` · ${row.team}`}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-semibold text-slate-900 tabular-nums">{peso(row.amount)}</div>
                    <div className="text-[11px]">{settled(row)}</div>
                  </div>
                </div>
                <div className="mt-1.5 text-[12px] text-slate-700">{row.wayWords}</div>
                <div className="text-[12px] text-slate-500">
                  Paid by {row.methods.join(", ")} on {received(row)}, recorded by {row.by}
                </div>
              </li>
            ))}
          </ul>
        )}

        {shown.length > 0 && (
          <div className={`${CARD} hidden overflow-x-auto lg:block`}>
            <table className="w-full min-w-[900px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-2">Order</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Seller</th>
                  <th className="px-3 py-2">How it was due</th>
                  <th className="px-3 py-2">Paid how</th>
                  <th className="px-3 py-2">Received on</th>
                  <th className="px-3 py-2">Recorded by</th>
                  <th className="px-4 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((row) => (
                  <tr key={row.invoiceId} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 whitespace-nowrap">{idLink(row)}</td>
                    <td className="px-3 py-2.5">{customerLink(row)}</td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.medrep}
                      {row.team && <span className="block text-[11px] text-slate-500">{row.team}</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{row.wayWords}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{row.methods.join(", ")}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{received(row)}</td>
                    <td className="px-3 py-2.5 text-slate-700">{row.by}</td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                      {peso(row.amount)}
                      <span className="block text-[11px] font-normal">{settled(row)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {shown.length === 0 &&
          (q ? (
            <NoResults title="Nothing matches the search.">Check the spelling, or clear the search to see every payment collected.</NoResults>
          ) : (
            <EmptyState title={`Nothing came in ${data.month ? `in ${label}` : "in these days"}${way ? " this way" : ""}.`}>
              Payments recorded show here, one row an order, with how it was due and how it was paid.
            </EmptyState>
          ))}
      </>
    );
  }
}
