// Refunds & returns, one page (29 Nov, Finance rebuilt, Aryan: "Yes, build it"; once Refunds owed
// and Returns, two pages). The road a return goes, one tab a step: Management decides it, Dispatch
// checks the goods that come back, Management credits the bill; money paid beyond the bill, and an
// order cancelled after the customer paid, is money Finance gives back (or keeps as the customer's
// credit for their next invoice). The tabs in that order, opening on the work waiting for whoever
// looks (Finance: the money to give back; Management: returns to decide or credit; Dispatch: goods
// to check), the tab kept in the address for the way back. One summary line, the search, the list.
// Management's "Returns to approve", Dispatch's "Returns to check", To decide's "Returns to credit"
// and every message open it on their own tab (?status=…); Refunds owed's old address on the money.
// Each return is on exactly one tab, the one of the step it has reached (29 Nov, R5: RET-00003, a
// paid order its return cancelled, was under Credited and To give back at once, the tabs adding up
// to 3 while All said 2): a credited return whose money is to give back is on To give back, one whose
// money was given back on Given back, each as its refund's row; All is every row of the tabs.

import type { RefundList, RefundOwed, ReturnList, ReturnRow } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { useMenuLabel } from "../mr/parts";
import { EmptyState, NoResults } from "../no-results";
import { ReturnCard } from "../orders/returns";
import { Button, CARD, count, dayLabel, PageHead, PageState, peso, Tabs, timeLabel, useOpenOnPress } from "../ui";
import { givenAndKept, wentBack } from "./money";
import { RefundDialog } from "./parts";

type ReturnStatus = ReturnRow["status"];
/** A tab: a return's step, the money to give back ("refunds"), what was given back ("given"), all. */
export type RefundsTab = ReturnStatus | "refunds" | "given" | "all";

/** Who reads Finance's lists, the refunds among them (the API's FINANCE_READ_ROLES). */
const MONEY_READERS = ["finance", "admin", "ceo", "management"];

/** In the order a return goes, then the money: decided, the goods checked, credited, given back. */
const TABS: { key: RefundsTab; label: string; money?: boolean }[] = [
  { key: "requested", label: "Waiting for Management" },
  { key: "approved", label: "Goods to check" },
  { key: "checked", label: "Checked: to credit" },
  { key: "received", label: "Credited" },
  { key: "refunds", label: "To give back", money: true },
  // Money given back, and money Finance kept as the customer's credit instead (no money went out):
  // the tab names both (29 Nov, R6: a credit kept was counted as "given back").
  { key: "given", label: "Given back or kept as credit", money: true },
  { key: "rejected", label: "Not approved" },
  // Taken back by who asked, before the goods were checked: on a tab of its own, so the tabs add up
  // to All (29 Nov, R5; they were only in All).
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

/** What waits on each desk, the first with any opening the page (nothing waiting: All). The CEO's
 *  Finance app counts the refunds owed beside its link, so it opens on them too. */
const WORK: Record<string, RefundsTab[]> = {
  finance: ["refunds"],
  ceo: ["refunds"],
  management: ["requested", "checked"],
  admin: ["requested", "approved", "checked", "refunds"],
  dispatch: ["approved"],
};

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** `start`: the tab a link names opens when its address picks none (Books' Refunds Owed, its Returns). */
export function RefundsAndReturns({ start }: { start?: RefundsTab } = {}) {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const asked = params.get("status") ?? "";
  const money = MONEY_READERS.includes(me?.role ?? "");
  // Titled as the menu names the address opened (29 Nov, the review): "Returns to approve" for
  // Management's, "Returns to check" for Dispatch's, "Refunds & returns" for Finance's; else the
  // page's own name, with the money for those who read it.
  const location = useLocation();
  const title = useMenuLabel(`${location.pathname}${location.search}`, money ? "Refunds & returns" : "Returns");
  const tabs = TABS.filter((tab) => money || !tab.money);
  const picked = tabs.find((tab) => tab.key === asked)?.key ?? null;
  // Every return at once: each tab's count is read off the very rows it lists.
  const returns = useQuery({
    queryKey: ["returns", ""],
    queryFn: () => api<ReturnList>("/api/returns"),
    placeholderData: (previous) => previous,
  });
  const refunds = useQuery({
    queryKey: ["finance", "refunds"],
    queryFn: () => api<RefundList>("/api/finance/refunds"),
    enabled: money,
  });
  const [typed, setTyped] = useState("");
  const [giving, setGiving] = useState<RefundOwed | null>(null);
  if (!returns.data) return <PageState query={returns} what="the returns" />;
  if (money && !refunds.data) return <PageState query={refunds} what="the refunds" />;
  const owed = money ? (refunds.data?.owed ?? []) : [];
  const done = money ? (refunds.data?.done ?? []) : [];
  // Where each return is: a credited one whose order has money to give back is that refund's row on
  // To give back, one whose order's money was given back (and none is left to give) that refund's row
  // on Given back; every other return a card on its own step's tab. Without the money tabs (a MedRep,
  // Dispatch) a credited return stays on Credited.
  const owedOn = new Set(owed.map((row) => row.orderId));
  const givenOn = new Set(done.map((row) => row.orderId));
  const onMoney = (row: ReturnRow) => row.status === "received" && (owedOn.has(row.orderId) || givenOn.has(row.orderId));
  const cards = returns.data.rows.filter((row) => !onMoney(row));
  const countOf = (key: RefundsTab) =>
    key === "refunds"
      ? owed.length
      : key === "given"
        ? done.length
        : key === "all"
          ? cards.length + owed.length + done.length
          : cards.filter((row) => row.status === key).length;
  const tab: RefundsTab =
    picked ?? (start && tabs.some((one) => one.key === start) ? start : undefined) ?? (WORK[me?.role ?? ""] ?? []).find((key) => countOf(key) > 0) ?? "all";
  const pick = (key: RefundsTab) => {
    const next = new URLSearchParams(params);
    next.set("status", key);
    setParams(next, { replace: true });
  };
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (...texts: (string | null | undefined)[]) => {
    const text = texts.filter(Boolean).join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  };
  // A step's returns; All's are every card, the refunds' rows with them.
  const returnRows = cards.filter(
    (row) => (tab === "all" || row.status === tab) && hits(row.code, row.orderCode, row.customer, row.medrep, row.reasonLabel, row.note),
  );
  const owedRows = owed.filter((row) => hits(row.orderCode, row.customer, row.reason));
  const doneRows = done.filter((row) => hits(row.orderCode, row.customer, row.reference, row.by, wentBack(row)));

  // The one summary line: how many, and the money where the tab is about money. What was given back
  // and what was kept as credit are said apart (29 Nov, R6: "2 refunds given back · ₱950.67" held
  // ₱422.52 kept as credit, no money out).
  const back = givenAndKept(doneRows);
  const summary =
    tab === "refunds"
      ? `${plural(owedRows.length, "refund", "refunds")} · ${peso(owedRows.reduce((sum, row) => sum + row.owed, 0))} to give back${
          owedRows.some((row) => row.days > 0) ? ` · the oldest waiting ${plural(Math.max(...owedRows.map((row) => row.days)), "day", "days")}` : ""
        }`
      : tab === "given"
        ? `${back.words || "Nothing given back or kept"}${done.length >= 50 ? " · the latest 50" : ""}`
        : tab === "all"
          ? [
              plural(returnRows.length, "return", "returns"),
              ...(owedRows.length ? [`${plural(owedRows.length, "refund", "refunds")} to give back`] : []),
              ...(back.given.n ? [`${count(back.given.n)} given back`] : []),
              ...(back.kept.n ? [`${count(back.kept.n)} kept as credit`] : []),
            ].join(" · ")
          : `${plural(returnRows.length, "return", "returns")}${
              tab === "checked" || tab === "received"
                ? ` · ${peso(returnRows.reduce((sum, row) => sum + row.credit, 0))} ${tab === "checked" ? "to credit" : "credited"}`
                : ""
            }`;

  return (
    <div className="mx-auto max-w-[88rem]">
      <PageHead
        title={title}
        sub={
          money
            ? "Returns as they go (Management decides, Dispatch checks the goods, Management credits the bill), and the money Finance gives back"
            : "Asked on an order with where the goods are: Management decides, Dispatch checks what comes back"
        }
      >
        {/* Eight steps: onto a second line when there is no room, never one picked out of sight. */}
        <Tabs wrap value={tab} onChange={pick} tabs={tabs.map((one) => ({ key: one.key, label: one.label, count: countOf(one.key) }))} />
      </PageHead>

      <div className={`${CARD} mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
          <input
            type="search"
            aria-label="Search refunds and returns"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Order, customer or return"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-9 pl-9 text-sm focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/10 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {typed && (
            <button
              type="button"
              onClick={() => setTyped("")}
              aria-label="Clear search"
              className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <div role="status" className="text-[13px] text-slate-600">
          {summary}
        </div>
      </div>

      {tab === "refunds" ? (
        <OwedList rows={owedRows} searching={words.length > 0} canGive={Boolean(refunds.data?.can.refund)} onGive={setGiving} />
      ) : tab === "given" ? (
        <GivenList rows={doneRows} searching={words.length > 0} />
      ) : tab === "all" && (owedRows.length > 0 || doneRows.length > 0) ? (
        // All: every row of the tabs, the returns' cards, then the refunds to give back and given back.
        <div className="space-y-4">
          {returnRows.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {returnRows.map((row) => (
                <ReturnCard key={row.id} row={row} showOrder />
              ))}
            </div>
          )}
          {owedRows.length > 0 && (
            <section aria-label="To give back" className="space-y-2">
              <h2 className="text-[13px] font-semibold text-slate-700">To give back</h2>
              <OwedList rows={owedRows} searching={words.length > 0} canGive={Boolean(refunds.data?.can.refund)} onGive={setGiving} />
            </section>
          )}
          {doneRows.length > 0 && (
            <section aria-label="Given back or kept as credit" className="space-y-2">
              <h2 className="text-[13px] font-semibold text-slate-700">Given back or kept as credit</h2>
              <GivenList rows={doneRows} searching={words.length > 0} />
            </section>
          )}
        </div>
      ) : returnRows.length === 0 ? (
        <div className={CARD}>
          {words.length ? (
            <NoResults title="No return matches.">Check the spelling, or clear the search.</NoResults>
          ) : (
            <EmptyState title="No return here.">
              A return is asked on its order's page. It shows here while Management decides and Dispatch checks the goods
              that come back.
            </EmptyState>
          )}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {returnRows.map((row) => (
            <ReturnCard key={row.id} row={row} showOrder />
          ))}
        </div>
      )}
      {giving && <RefundDialog invoiceId={giving.invoiceId} code={giving.orderCode} owed={giving.owed} onClose={() => setGiving(null)} />}
    </div>
  );
}

/** The money to give back: an order cancelled after the customer paid, or paid beyond a bill a
 *  return lowered. A row a refund, its order once (the invoice is on the order's page). */
function OwedList({
  rows,
  searching,
  canGive,
  onGive,
}: {
  rows: RefundOwed[];
  searching: boolean;
  canGive: boolean;
  onGive: (row: RefundOwed) => void;
}) {
  const open = useOpenOnPress();
  if (rows.length === 0)
    return (
      <div className={CARD}>
        {searching ? (
          <NoResults title="No refund matches.">Check the spelling, or clear the search.</NoResults>
        ) : (
          <EmptyState title="Nothing to give back.">
            Orders cancelled after the customer paid, and goods returned after paying, show here.
          </EmptyState>
        )}
      </div>
    );
  // Given back in part shows only when some row has a part given back (else it says "—" on every row).
  const part = rows.some((row) => row.refunded > 0);
  // What already went back, each as it is: given back as money, kept as their credit (29 Nov, R6).
  const already = (row: RefundOwed) =>
    [
      row.refunded - (row.kept ?? 0) > 0 ? `${peso(row.refunded - (row.kept ?? 0))} given back` : null,
      (row.kept ?? 0) > 0 ? `${peso(row.kept ?? 0)} kept as credit` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const keptAny = rows.some((row) => (row.kept ?? 0) > 0);
  const since = (row: RefundOwed) => (
    <>
      {row.cancelledAt ? timeLabel(row.cancelledAt) : "—"}
      <span className={`block text-[11px] ${row.days > 3 ? "font-semibold text-rose-700" : "text-slate-500"}`}>
        {row.days === 0 ? "Today" : `Waiting ${plural(row.days, "day", "days")}`}
      </span>
    </>
  );
  const give = (row: RefundOwed) =>
    canGive && (
      <Button small variant="primary" onClick={() => onGive(row)}>
        Give back
      </Button>
    );
  const order = (row: RefundOwed) => (
    <Link to={`/orders/${row.orderId}`} className="font-semibold whitespace-nowrap text-brand hover:underline">
      {row.orderCode}
    </Link>
  );
  return (
    <>
      {/* A phone: a card a refund, nothing sideways. */}
      <ul className={`${CARD} divide-y divide-slate-100 lg:hidden`}>
        {rows.map((row) => (
          <li key={row.invoiceId} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {order(row)}
                <div className="text-[13px] font-medium text-slate-900">{row.customer}</div>
                <div className="text-[12px] text-slate-500">{row.reason ?? "—"}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold text-slate-900 tabular-nums">{peso(row.owed)}</div>
                {/* What came in, only where it isn't the very figure above. */}
                {(row.owed !== row.received || row.refunded > 0) && (
                  <div className="text-[11px] text-slate-500">
                    of {peso(row.received)} received{row.refunded > 0 ? ` · ${already(row)}` : ""}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-1.5 flex items-end justify-between gap-3">
              <div className="text-[12px] text-slate-600">{since(row)}</div>
              {give(row)}
            </div>
          </li>
        ))}
      </ul>
      <div className={`${CARD} hidden overflow-x-auto lg:block`}>
        <table className="t">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Why</th>
              <th>Since</th>
              <th className="num">Received</th>
              {part && <th className="num">{keptAny ? "Given back or kept" : "Given back"}</th>}
              <th className="num">To give back</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.invoiceId} className="cursor-pointer" onClick={open(`/orders/${row.orderId}`)}>
                <td>{order(row)}</td>
                <td className="font-semibold">{row.customer}</td>
                <td className="min-w-48 text-ink-2">{row.reason ?? "—"}</td>
                <td className="whitespace-nowrap">{since(row)}</td>
                <td className="num whitespace-nowrap">{peso(row.received)}</td>
                {part && <td className="num whitespace-nowrap">{row.refunded ? (keptAny ? already(row) : peso(row.refunded)) : "—"}</td>}
                <td className="num font-semibold whitespace-nowrap">{peso(row.owed)}</td>
                <td className="text-right">{give(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** What was given back, or kept as the customer's credit, the latest first. */
function GivenList({ rows, searching }: { rows: RefundList["done"]; searching: boolean }) {
  const open = useOpenOnPress();
  if (rows.length === 0)
    return (
      <div className={CARD}>
        {searching ? (
          <NoResults title="No refund matches.">Check the spelling, or clear the search.</NoResults>
        ) : (
          <EmptyState title="Nothing given back yet.">Money given back, or kept as the customer's credit, shows here.</EmptyState>
        )}
      </div>
    );
  // A reference only where some refund has one (a credit kept has none).
  const referenced = rows.some((row) => row.reference);
  return (
    <>
      <ul className={`${CARD} divide-y divide-slate-100 lg:hidden`}>
        {rows.map((row) => (
          <li key={row.id} onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link to={`/orders/${row.orderId}`} className="font-semibold whitespace-nowrap text-brand hover:underline">
                  {row.orderCode}
                </Link>
                <div className="text-[13px] font-medium text-slate-900">{row.customer}</div>
                <div className="text-[12px] text-slate-500">
                  {dayLabel(row.refundedOn)} · {wentBack(row)}
                  {row.reference ? ` · ${row.reference}` : ""} · {row.by}
                </div>
              </div>
              <div className="shrink-0 font-semibold text-slate-900 tabular-nums">{peso(row.amount)}</div>
            </div>
          </li>
        ))}
      </ul>
      <div className={`${CARD} hidden overflow-x-auto lg:block`}>
        <table className="t">
          <thead>
            <tr>
              <th>Date</th>
              <th>Order</th>
              <th>Customer</th>
              <th>How</th>
              {referenced && <th>Reference</th>}
              <th>By</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="cursor-pointer" onClick={open(`/orders/${row.orderId}`)}>
                <td className="whitespace-nowrap">{dayLabel(row.refundedOn)}</td>
                <td>
                  <Link to={`/orders/${row.orderId}`} className="whitespace-nowrap hover:underline">
                    {row.orderCode}
                  </Link>
                </td>
                <td>{row.customer}</td>
                <td className="whitespace-nowrap">{wentBack(row)}</td>
                {referenced && <td className="whitespace-nowrap">{row.reference ?? "—"}</td>}
                <td className="whitespace-nowrap">{row.by}</td>
                <td className="num font-semibold whitespace-nowrap">{peso(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
