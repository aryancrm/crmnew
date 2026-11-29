// Collections: money to collect, customer by customer, oldest first. Each line is what the
// hospital owes, its oldest unpaid invoice and that invoice's age, flagged at 60 (amber), 75
// (orange) and 90 days (red: escalate to the coach). A seller sees their own; a coach the team's.

import type { Collections } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { TeamSwitch, useTeamUnit, withUnit } from "../team/switch";
import { useMe } from "../auth";
import { exactPeso, shortPeso } from "../ceo";
import { CARD, count, dayLabel, PageHead, PageState, useOpenOnPress } from "../ui";
import { EmptyState } from "../no-results";

/** The desks that open the books (Zoho's documents). */
const BOOK_READERS = ["inventory", "management", "finance", "ceo", "admin"];

const FLAG: Record<Collections["rows"][number]["flag"], { bar: string; pill: string; word: string }> = {
  ok: { bar: "bg-emerald-500", pill: "bg-emerald-50 text-emerald-800", word: "Under 60 days" },
  d60: { bar: "bg-amber-400", pill: "bg-amber-50 text-amber-800", word: "60 days: call" },
  d75: { bar: "bg-orange-500", pill: "bg-orange-50 text-orange-800", word: "75 days: visit" },
  d90: { bar: "bg-rose-500", pill: "bg-rose-50 text-rose-800", word: "90 days: to the coach" },
};

/** "1 day", "3 days" (29 Nov, the walk: "1 days past due", "1 days"). */
const days = (n: number) => `${count(n)} ${n === 1 ? "day" : "days"}`;

export function CollectionsPage() {
  const me = useMe().data;
  const unit = useTeamUnit();
  // The oldest 300 listed; every one on "Show all". The total and the boxes always count them all
  // (Aryan, 28 Nov: "Yes, fix it", PLAN 267). "Show all" is kept in the address (?all=1, beside the
  // team switch's unit), so coming back from a customer keeps the whole list.
  const [params, setParams] = useSearchParams();
  const all = params.get("all") === "1";
  // One age box picked (29 Nov: each box opens the customers it counts; the Home's "To collect"
  // opens /collections?age=… too). The total and the boxes still count everyone.
  const age = ["ok", "d60", "d75", "d90"].includes(params.get("age") ?? "") ? (params.get("age") as string) : "";
  // The guarantee letters' money alone (?gl=1, 29 Nov: Javed's "still due from the agencies" opened
  // every customer): the patients whose letters' money the agencies still owe, each with that part.
  const gl = params.get("gl") === "1";
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const showAll = () => setParam("all", "1");
  // A press anywhere on a customer's row opens the customer, not only the name (28 Nov, PLAN 271).
  const open = useOpenOnPress();
  const query = useQuery({
    queryKey: ["my", "collections", unit, all, age, gl],
    queryFn: () =>
      api<Collections>(
        withUnit(`/api/my/collections?${new URLSearchParams({ ...(all ? { all: "1" } : {}), ...(age ? { age } : {}), ...(gl ? { gl: "1" } : {}) })}`, unit),
      ),
    placeholderData: (previous) => previous,
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="the money to collect" />;
  // Cash on delivery on its way (28 Nov, Aryan's "Yes, start"): one line under the total, kept apart
  // from what is owed (not owed until delivered, 15 Nov), as the CEO's Home keeps it. It opens those
  // orders: a seller's own (as this page counts theirs) and a lead's team's on their orders page; the
  // office's on the money owed page, where it is kept apart too (the whole company's, so not with a
  // team picked).
  const office = ["ceo", "admin", "finance"].includes(me?.role ?? "");
  const seller = me?.role === "medrep" || me?.role === "online";
  const onDeliveryHref = office
    ? unit
      ? null
      : "/owed"
    : withUnit(`/orders?${new URLSearchParams({ cod: "1", ...(seller ? { own: "1" } : {}), show: "Cash on delivery on its way" })}`, unit);
  const onDeliveryWords = `On delivery: ${shortPeso(data.onDelivery.amount)} · ${count(data.onDelivery.orders)} ${data.onDelivery.orders === 1 ? "order" : "orders"}`;
  const ordersWord = (n: number) => `${count(n)} ${n === 1 ? "order" : "orders"}`;
  const awaiting = data.awaitingCheck ?? { amount: 0, orders: 0 };
  const agency = data.agency ?? { amount: 0, customers: 0 };
  // With the letters' money alone, each row says the agency's part (the list's total is the card's).
  const owedOf = (row: Collections["rows"][number]) => (gl ? (row.glOwed ?? 0) : row.owed);
  const emptyTitle = gl ? "No guarantee letter's money owed now." : age ? "Nobody in this box." : "Nothing owed now.";
  const emptyWords = gl
    ? "What the agencies owe on the letters' orders shows here once billed."
    : age
      ? "Pick another box, or show every customer."
      : "Cash on delivery counts here once the goods are delivered.";
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead
        title="Collections"
        tags={
          // Whose customers, as the list holds every kind (29 Nov, the walk: an Rx CHC's chip said
          // "My doctors" over a list of patients).
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            {data.scope}
          </span>
        }
        sub={
          // Each figure shows its exact pesos on hover.
          <>
            <span title={exactPeso(data.total)}>{shortPeso(data.total)}</span>
            {` owed by ${count(data.customers)} customer${data.customers === 1 ? "" : "s"} · `}
            <span title={exactPeso(data.pastDue)}>{shortPeso(data.pastDue)}</span>
            {" past due · age counted from the oldest unpaid invoice"}
            {data.onDelivery.orders > 0 && (
              <div className="mt-0.5" title={exactPeso(data.onDelivery.amount)}>
                {onDeliveryHref ? (
                  <Link to={onDeliveryHref} className="font-semibold text-sky-700 hover:underline">
                    {onDeliveryWords}
                  </Link>
                ) : (
                  <span className="font-semibold text-sky-700">{onDeliveryWords}</span>
                )}
                {" · cash on delivery on its way, owed once delivered"}
              </div>
            )}
            {/* Paid in advance, the money not checked yet: not owed (29 Nov, one rule with the CEO's
                card); Finance confirms the slip, nobody collects it. */}
            {awaiting.orders > 0 && (
              <div className="mt-0.5" title={exactPeso(awaiting.amount)}>
                <span className="font-semibold text-sky-700">
                  Paid in advance: {shortPeso(awaiting.amount)} · {ordersWord(awaiting.orders)}
                </span>
                {" · Finance checks the money, not owed till then"}
              </div>
            )}
            {/* Of the total, the guarantee letters' money: the agencies', not the patients' own. */}
            {agency.amount > 0 && !gl && (
              <div className="mt-0.5" title={exactPeso(agency.amount)}>
                <button type="button" onClick={() => setParam("gl", "1")} className="font-semibold text-violet-800 hover:underline">
                  Of it {shortPeso(agency.amount)} the agencies pay
                </button>
                {` · guarantee letters of ${count(agency.customers)} ${agency.customers === 1 ? "patient" : "patients"}`}
              </div>
            )}
          </>
        }
      />
      <div className="mb-4">
        <TeamSwitch />
      </div>
      {/* Bigger, no shadow, a lighter line (Aryan, 27 Nov); the amounts as the dashboards' numbers. */}
      <section className="mb-4 rounded-2xl border border-slate-200/60 bg-white p-5">
        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
          {data.buckets
            .filter((one) => one.amount > 0)
            .map((one) => (
              <span key={one.key} className={FLAG[one.key].bar} style={{ width: `${(one.amount / Math.max(1, data.total)) * 100}%` }} />
            ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {data.buckets.map((one) => (
            // Each box opens the customers it counts (29 Nov); pressed again, everyone.
            <button
              key={one.key}
              type="button"
              aria-pressed={age === one.key}
              onClick={() => setParam("age", age === one.key ? "" : one.key)}
              className={`rounded-xl p-2 text-left transition-colors hover:bg-slate-50 ${age === one.key ? "bg-slate-50 ring-2 ring-slate-300" : ""}`}
            >
              <div className="flex items-center gap-1.5 text-[13px] text-slate-500">
                <span className={`size-2 rounded-full ${FLAG[one.key].bar}`} /> {one.label}
              </div>
              <div className="mt-1 text-[28px] leading-tight font-medium tracking-tight text-slate-900 tabular-nums" title={exactPeso(one.amount)}>
                {shortPeso(one.amount)}
              </div>
            </button>
          ))}
        </div>
      </section>
      {gl && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-[13px] text-violet-900">
          <span title={exactPeso(agency.amount)}>
            Guarantee letters: {shortPeso(agency.amount)} the agencies still owe · {count(agency.customers)}{" "}
            {agency.customers === 1 ? "patient" : "patients"}
          </span>
          <button type="button" onClick={() => setParam("gl", "")} className="font-semibold underline underline-offset-2">
            Show every customer
          </button>
        </div>
      )}
      {age && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
          <span>
            {data.buckets.find((one) => one.key === age)?.label} · {count(data.listed ?? data.rows.length)}{" "}
            {(data.listed ?? data.rows.length) === 1 ? "customer" : "customers"}
          </span>
          <button type="button" onClick={() => setParam("age", "")} className="font-semibold underline underline-offset-2">
            Show every customer
          </button>
        </div>
      )}
      {/* On a phone one block a customer, everything in sight (29 Nov: the table slid sideways and hid
          the age); the table from a tablet up. */}
      <ul className={`${CARD} mb-4 divide-y divide-slate-100 sm:hidden`}>
        {data.rows.length === 0 && (
          <li>
            <EmptyState title={emptyTitle}>{emptyWords}</EmptyState>
          </li>
        )}
        {data.rows.map((row) => (
          <li key={row.customerId} onClick={open(`/customers/${row.customerId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <Link to={`/customers/${row.customerId}`} state={{ from: `${window.location.pathname}${window.location.search}` }} className="block font-semibold text-slate-900 hover:underline">
                  {row.customer}
                </Link>
                {data.scope !== "My customers" && (row.hq || row.seller) && (
                  <span className="block text-[11.5px] text-slate-500">{[row.hq, row.seller].filter(Boolean).join(" · ")}</span>
                )}
              </span>
              <span className="shrink-0 text-right">
                <b className="block text-slate-900 tabular-nums" title={exactPeso(owedOf(row))}>
                  {shortPeso(owedOf(row))}
                </b>
                <span className="text-[11.5px] text-slate-400">
                  {count(row.invoices)} invoice{row.invoices === 1 ? "" : "s"}
                </span>
              </span>
            </div>
            {row.note && <div className="mt-1 text-[12px] font-medium text-violet-800">{row.note}</div>}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500">
              <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${FLAG[row.flag].pill}`}>{FLAG[row.flag].word}</span>
              <span>
                {row.oldestCode} · {dayLabel(row.oldestOn)} · {days(row.age)} old
                {row.daysLate > 0 ? ` · ${days(row.daysLate)} past due` : ""}
              </span>
            </div>
            {row.phone && row.phone.replace(/\D/g, "").length >= 7 && (
              <a
                href={`tel:${row.phone.replace(/\s/g, "")}`}
                onClick={(event) => event.stopPropagation()}
                className="mt-1 inline-flex items-center gap-1 text-[12px] text-emerald-700 hover:underline"
              >
                <Phone className="size-3" /> {row.phone}
              </a>
            )}
          </li>
        ))}
      </ul>
      <div className={`${CARD} hidden overflow-x-auto sm:block`}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-2.5">Customer</th>
              <th className="px-3 py-2.5 text-right">Owes</th>
              <th className="px-3 py-2.5">Oldest unpaid</th>
              <th className="px-4 py-2.5">Age</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.rows.length === 0 && (
              <tr>
                <td colSpan={4}>
                  {/* Not "every invoice is paid" (28 Nov, the walk: an Online desk order's cash on
                      delivery was not paid yet): cash on delivery is owed once delivered (15 Nov). */}
                  <EmptyState title={emptyTitle}>{emptyWords}</EmptyState>
                </td>
              </tr>
            )}
            {data.rows.map((row) => (
              <tr key={row.customerId} onClick={open(`/customers/${row.customerId}`)} className="cursor-pointer hover:bg-slate-50/60">
                <td className="px-4 py-2.5">
                  <Link to={`/customers/${row.customerId}`} state={{ from: `${window.location.pathname}${window.location.search}` }} className="font-semibold text-slate-900 hover:underline">
                    {row.customer}
                  </Link>
                  {/* A guarantee letter's money is the agency's to pay, not the patient's (29 Nov). */}
                  {row.note && <div className="text-[11.5px] font-medium text-violet-800">{row.note}</div>}
                  <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500">
                    {/* The HQ it was sold from, then who sold it (Aryan's phase 5, PLAN 266). */}
                    {data.scope !== "My customers" && (row.hq || row.seller) && (
                      <span>
                        {row.hq && <b className="font-semibold text-slate-700">{row.hq}</b>}
                        {row.hq && row.seller ? " · " : ""}
                        {row.seller}
                      </span>
                    )}
                    {row.phone && row.phone.replace(/\D/g, "").length >= 7 && (
                      <a href={`tel:${row.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                        <Phone className="size-3" /> {row.phone}
                      </a>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                  <span title={exactPeso(owedOf(row))}>{shortPeso(owedOf(row))}</span>
                  <div className="text-[11.5px] font-normal text-slate-400">
                    {row.invoices} invoice{row.invoices === 1 ? "" : "s"}
                  </div>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {/* An invoice from Zoho opens in the books, for the desks that read them. */}
                  {row.oldestHref.startsWith("/books") && !BOOK_READERS.includes(me?.role ?? "") ? (
                    <span className="text-slate-700">{row.oldestCode}</span>
                  ) : (
                    <Link to={row.oldestHref} className="text-slate-700 hover:underline">
                      {row.oldestCode}
                    </Link>
                  )}
                  {row.oldestHref.startsWith("/books") && <span className="ml-1 rounded bg-slate-100 px-1 text-[10.5px] text-slate-500">Earlier</span>}
                  <div className="text-[11.5px] text-slate-400">
                    {dayLabel(row.oldestOn)}
                    {row.daysLate > 0 ? ` · ${days(row.daysLate)} past due` : ""}
                  </div>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <span className="font-semibold text-slate-900 tabular-nums">{days(row.age)}</span>
                  <div>
                    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${FLAG[row.flag].pill}`}>{FLAG[row.flag].word}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.rows.length < (data.listed ?? data.customers) && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-[12.5px] text-slate-500">
          <span>
            The {count(data.rows.length)} oldest of {count(data.listed ?? data.customers)} are listed; the total and the boxes above count every one.
          </span>
          <button type="button" onClick={showAll} disabled={query.isFetching} className="font-semibold text-emerald-700 hover:underline disabled:opacity-50">
            {query.isFetching ? "Reading…" : `Show all ${count(data.listed ?? data.customers)}`}
          </button>
        </div>
      )}
    </div>
  );
}
