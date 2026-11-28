// Customers to call: who is due to reorder against their own usual gap (this CRM's orders and
// the old system's), who is late, at risk or lost, biggest last order first. A seller sees their
// customers; a lead or above also sees per area whose customers are slipping.

import type { Reorders, ReorderState } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { inRefills, STATE_LABEL } from "./refill-flow";
import { api } from "../api";
import { useMe } from "../auth";
import { seatWords } from "../seat-words";
import { shortPeso } from "../ceo";
import { CARD, count, dayLabel, PageHead, PageState, Tabs } from "../ui";
import { EmptyState } from "../no-results";
import { hqName } from "../team/hq-name";

/** An area as its HQ in a word ("RX | TAFT" → TAFT: no Zoho-era names, 28 Nov); a name with no
 *  parts as it is. */
const hqOf = (area: string | null, seller: string | null) => (area && area.includes("|") ? hqName(area, seller) : area);

const STATE_SUB: Record<ReorderState, string> = {
  soon: "Their refill falls in the next two days: reach them before they run out.",
  due: "Their refill day has come (the day set by hand, else their usual gap): call before they order elsewhere.",
  late: "Past 1.5 times their usual gap.",
  at_risk: "Past 2.5 times their usual gap, or 90 days and late.",
  lost: "No order in 180 days and far past their gap (last two years only).",
};

/** The line under an empty tab's "No one here." (Aryan, 26 Nov): what would show there, and when. */
const EMPTY_SUB: Record<ReorderState, string> = {
  soon: "No one's refill falls in the next two days. They show here two days ahead, so you can reach them before they run out.",
  due: "No one's refill day has come. They show here on the day, so you can call before they order elsewhere.",
  late: "No one is past 1.5 times their usual gap between orders.",
  at_risk: "No one is past 2.5 times their usual gap, or 90 days and late.",
  lost: "No one has gone 180 days without an order and far past their gap.",
};

export function ToCallPage() {
  const me = useMe().data;
  const words = seatWords(me);
  // A seller's own list: every line is theirs, so no seller column.
  const own = me?.role === "medrep" || me?.role === "online";
  // The Online desk works from the office (MD Telesales, Aryan 28 Nov, PLAN 32): no visits column.
  const office = me?.role === "online";
  const [params, setParams] = useSearchParams();
  // Back from a refill call's order (refill-flow.tsx): said once, on top.
  const placed = (useLocation().state as { placed?: { orderId: number } } | null)?.placed;
  // MD Telesales start on the refills coming due; everyone else on the ones due now.
  const state = (params.get("state") as ReorderState | null) ?? (me?.channel?.code === "TS" && me.business === "RX" ? "soon" : "due");
  const area = params.get("area");
  const kind = params.get("kind");
  const query = useQuery({
    queryKey: ["reorders", state, area, kind],
    queryFn: () =>
      api<Reorders>(`/api/my/reorders?${new URLSearchParams({ state, ...(area ? { area } : {}), ...(kind ? { kind } : {}) })}`),
  });
  const data = query.data;
  if (!data) return <PageState query={query} what={`the ${words.customers} to call`} />;
  const set = (key: string, value: string | null) => {
    const copy = new URLSearchParams(params);
    if (value) copy.set(key, value);
    else copy.delete(key);
    setParams(copy, { replace: true });
  };
  const of = (key: ReorderState | "ok") => data.counts.find((one) => one.state === key);
  const picked = area ? data.areas.find((one) => String(one.areaId) === area) : null;
  const areaName = picked ? hqOf(picked.area, picked.seller) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHead
        // Opened on the patients alone (the Home's "Patients' refills", 28 Nov, the walk: it said
        // "Doctors to call" over a list of patients): the title says whose refills these are.
        title={kind === "patient" ? "Patients' refills" : words.toCall}
        tags={
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            {areaName ?? data.scope.label}
          </span>
        }
        sub={`${data.scope.detail.replace("My customers", words.myCustomers)} · ${count(of("ok")?.customers ?? 0)} ordering on time · each against their own usual gap between orders`}
        actions={
          area ? (
            <button type="button" className="text-[13px] font-semibold text-emerald-700 hover:underline" onClick={() => set("area", null)}>
              All areas
            </button>
          ) : undefined
        }
      />
      <Tabs
        tabs={(["soon", "due", "late", "at_risk", "lost"] as const).map((key) => ({ key, label: STATE_LABEL[key], count: of(key)?.customers ?? 0 }))}
        value={state}
        onChange={(key) => set("state", key)}
      />
      <p className="mt-2 mb-3 text-[12.5px] text-slate-500">{STATE_SUB[state]}</p>
      {placed && (
        <p className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
          Order placed.{" "}
          <Link to={`/orders/${placed.orderId}`} className="font-semibold underline">
            Open it
          </Link>{" "}
          · on to the next one below.
        </p>
      )}
      <div className={`${CARD} mb-5 overflow-x-auto`}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-2.5">Customer</th>
              {!own && <th className="px-3 py-2.5">Seller · area</th>}
              <th className="px-3 py-2.5">Last order</th>
              <th className="px-3 py-2.5 text-right">Usually every</th>
              <th className="px-3 py-2.5">Expected</th>
              {!office && <th className="px-3 py-2.5">Visits</th>}
              <th className="px-4 py-2.5 text-right">Last order value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.rows.length === 0 && (
              <tr>
                <td colSpan={(own ? 6 : 7) - (office ? 1 : 0)}>
                  <EmptyState title="No one here.">{EMPTY_SUB[state]}</EmptyState>
                </td>
              </tr>
            )}
            {data.rows.map((row) => (
              <tr key={row.customerId} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5">
                  <Link to={inRefills(`/customers/${row.customerId}`, state)} className="font-semibold text-slate-900 hover:underline">
                    {row.name}
                  </Link>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500">
                    <span className="capitalize">{row.kind}</span>
                    {row.city && <span>{row.city}</span>}
                    {row.lastItems && <span className="text-slate-600">Last: {row.lastItems}</span>}
                    {row.phone && row.phone.replace(/\D/g, "").length >= 7 && (
                      <a href={`tel:${row.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                        <Phone className="size-3" /> {row.phone}
                      </a>
                    )}
                  </div>
                </td>
                {!own && (
                  <td className="px-3 py-2.5 text-slate-600">
                    {row.seller ?? <span className="text-slate-400">No seller</span>}
                    {row.area && <div className="text-[11.5px] text-slate-400">{hqOf(row.area, row.seller)}</div>}
                  </td>
                )}
                <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                  {dayLabel(row.lastOn)}
                  <div className="text-[11.5px] text-slate-400">{row.since} {row.since === 1 ? "day" : "days"} ago</div>
                </td>
                <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">
                  {row.usual} days
                  <div className="text-[11.5px] text-slate-400">{row.orders} {row.orders === 1 ? "order" : "orders"}</div>
                </td>
                <td className="px-3 py-2.5 text-slate-600">
                  <span className="whitespace-nowrap">{dayLabel(row.expectedOn)}</span>
                  <div className="text-[11.5px] text-slate-400">
                    {row.setOn ? (
                      <span className="text-emerald-700" title={row.refillNote ?? undefined}>
                        Set by {row.setBy ?? "hand"}
                        {row.refillNote ? ` · ${row.refillNote}` : ""}
                      </span>
                    ) : (
                      "Usual gap"
                    )}
                  </div>
                </td>
                {!office && (
                <td className="px-3 py-2.5 text-slate-600">
                  {row.lastVisitOn ? (
                    <span className="whitespace-nowrap">Visited {dayLabel(row.lastVisitOn, data.today)}</span>
                  ) : (
                    <span className="text-slate-400">Not visited</span>
                  )}
                  <div className="text-[11.5px] text-slate-400">
                    {[row.lastVisitBy && row.lastVisitOn ? `by ${row.lastVisitBy}` : null, row.nextVisitOn ? `next ${dayLabel(row.nextVisitOn, data.today)}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </td>
                )}
                <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">{shortPeso(row.lastTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.areas.length > 0 && !area && (
        <section className={`${CARD} overflow-x-auto`}>
          <h2 className="border-b border-slate-100 px-4 py-3 text-[14px] font-semibold text-slate-900">By seller: whose customers are slipping</h2>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2">Area</th>
                <th className="px-3 py-2 text-right">On time</th>
                <th className="px-3 py-2 text-right">Due</th>
                <th className="px-3 py-2 text-right">Late</th>
                <th className="px-3 py-2 text-right">At risk</th>
                <th className="px-4 py-2 text-right">Lost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.areas.map((row) => (
                <tr key={row.areaId ?? "none"} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2">
                    {row.areaId ? (
                      <button type="button" className="font-semibold text-slate-900 hover:underline" onClick={() => set("area", String(row.areaId))}>
                        {hqOf(row.area, row.seller)}
                      </button>
                    ) : (
                      <span className="font-semibold text-slate-500">{row.area}</span>
                    )}
                    <div className="text-[11.5px] text-slate-400">{row.seller ?? (row.areaId ? "Empty seat" : "Old customers not placed on a seat yet")}</div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(row.ok)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(row.due)}</td>
                  <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{count(row.late)}</td>
                  <td className="px-3 py-2 text-right text-red-700 tabular-nums">{count(row.atRisk)}</td>
                  <td className="px-4 py-2 text-right text-slate-500 tabular-nums">{count(row.lost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
