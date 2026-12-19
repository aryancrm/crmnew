// Customers to call: who is due to reorder against their own usual gap (this CRM's orders and
// the old system's), who is late, at risk or lost, biggest last order first. A seller sees their
// customers; a lead or above also sees, seller by seller, whose customers are slipping.
// Each customer is on the list of whoever sold their last order (Aryan, 29 Nov, decision 9: the
// Online desk's sales on the Online desk's, a MedRep's on his). "Next refills" (29 Nov, Aryan: "a
// separate Next refill tab where you could see whose refill is coming") lists the days set by hand
// (on the order form, the case or their page), the soonest first, each with Call and Log the call.

import type { Me, NextRefills, Reorders, ReorderState } from "@2mg/api/types";
import { type UseQueryResult, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Phone, PhoneCall } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { inRefills, STATE_LABEL } from "./refill-flow";
import { api } from "../api";
import { useMe, lookingOnly } from "../auth";
import { seatWords } from "../seat-words";
import { shortPeso } from "../ceo";
import { LogCall } from "../sellers/calls";
import { CARD, count, dayLabel, daysBetween, Dialog, PageHead, PageState, Tabs } from "../ui";
import { EmptyState } from "../no-results";
import { Notice } from "../notice";
import { hqName, withHq } from "../team/hq-name";

/** The tabs: the days set by hand first, then the states against the usual gap. */
type Tab = ReorderState | "next";
const NEXT_LABEL = "Next refills";
/** Who logs calls (the calls page's own rule, as a customer's page offers Log a call). */
const CALL_ROLES = ["medrep", "team_lead", "manager", "online"];

/** A day set by hand against today, in words: "in 5 days", "today", "3 days ago". */
const fromToday = (day: string, today: string) => {
  const days = daysBetween(today, day);
  return days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : days === -1 ? "yesterday" : `${-days} days ago`;
};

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

/** The page's title, which the way back from a customer says too. Opened on the patients alone (the
 *  Home's "Patients' refills", 28 Nov, the walk: it said "Doctors to call" over a list of patients):
 *  whose refills these are. An Rx CHC's list holds his patients too now (decision 9): named as his
 *  menu names it, the Online desk's words ("Refills due"), not "Doctors to call". */
export const toCallTitle = (me: Me | null | undefined, kind: string | null): string =>
  kind === "patient" ? "Patients' refills" : me?.role === "medrep" && me.channel?.code === "RX" ? "Refills due" : seatWords(me).toCall;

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
  // An Rx CHC's list holds his patients too now (decision 9): named as his menu names it, the
  // Online desk's words ("Refills due"), not "Doctors to call".
  const rxField = me?.role === "medrep" && me.channel?.code === "RX";
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  // Back from a refill call's order (refill-flow.tsx): said once, on top.
  const placed = (location.state as { placed?: { orderId: number } } | null)?.placed;
  // MD Telesales start on the refills coming due; everyone else on the ones due now.
  const asked = params.get("state") as Tab | null;
  const tab: Tab = asked ?? (me?.channel?.code === "TS" && me.business === "RX" ? "soon" : "due");
  // The counts on the tabs come with every list; Next refills reads its own rows.
  const state: ReorderState = tab === "next" ? "due" : tab;
  const area = params.get("area");
  const kind = params.get("kind");
  // One seller's line, as a By seller row opens it: with its HQ, or alone for a head's own line
  // (29 Nov: the "Own line" row opened nothing).
  const seller = params.get("seller");
  const line = { ...(area ? { area } : {}), ...(seller ? { seller } : {}), ...(kind ? { kind } : {}) };
  // The same keys as the Homes' refills reads (["reorders", state, area, kind]), the seller after them
  // only when a line is opened by its seller.
  const bySeller = seller ? [seller] : [];
  const query = useQuery({
    queryKey: ["reorders", state, area, kind, ...bySeller],
    queryFn: () => api<Reorders>(`/api/my/reorders?${new URLSearchParams({ state, ...line })}`),
  });
  const next = useQuery({
    queryKey: ["reorders", "next", area, kind, ...bySeller],
    queryFn: () => api<NextRefills>(`/api/my/next-refills?${new URLSearchParams(line)}`),
    enabled: tab === "next",
  });
  const data = query.data;
  if (!data) return <PageState query={query} what={`the ${words.customers} to call`} />;
  const set = (key: string, value: string | null) => {
    const copy = new URLSearchParams(params);
    if (value) copy.set(key, value);
    else copy.delete(key);
    setParams(copy, { replace: true });
  };
  /** Opens a By seller line (its HQ and its seller), or with nothing goes back to every line. */
  const openLine = (row: { areaId: number | null; sellerId?: number | null } | null) => {
    const copy = new URLSearchParams(params);
    copy.delete("area");
    copy.delete("seller");
    if (row?.areaId) copy.set("area", String(row.areaId));
    if (row?.sellerId) copy.set("seller", String(row.sellerId));
    setParams(copy, { replace: true });
  };
  const of = (key: ReorderState | "ok") => data.counts.find((one) => one.state === key);
  const picked =
    area || seller
      ? data.areas.find((one) => (area ? String(one.areaId) === area : one.areaId === null) && (!seller || String(one.sellerId) === seller))
      : null;
  // The line opened, by its HQ and its seller ("ON SITE · Rachelle Upao": two Online desk seats are
  // both ON SITE).
  const areaName = picked ? withHq(hqOf(picked.area, picked.seller), picked.seller ?? "Empty seat") : null;

  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHead
        title={toCallTitle(me, kind)}
        tags={
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            {areaName ?? data.scope.label}
          </span>
        }
        sub={`${data.scope.detail.replace("My customers", kind === "patient" ? "My patients" : rxField ? "My doctors and patients" : words.myCustomers)} · ${count(of("ok")?.customers ?? 0)} ordering on time · each against their own usual gap between orders`}
        actions={
          area || seller ? (
            <button type="button" className="text-[13px] font-semibold text-emerald-700 hover:underline" onClick={() => openLine(null)}>
              All areas
            </button>
          ) : undefined
        }
      />
      <Tabs<Tab>
        tabs={[
          { key: "next", label: NEXT_LABEL, count: data.handSet ?? 0 },
          ...(["soon", "due", "late", "at_risk", "lost"] as const).map((key) => ({ key, label: STATE_LABEL[key], count: of(key)?.customers ?? 0 })),
        ]}
        value={tab}
        onChange={(key) => set("state", key)}
      />
      <p className="mt-2 mb-3 text-[12.5px] text-slate-500">
        {tab === "next" ? "The refill days set by hand (on the order, the case or their page), the soonest first: call before their medicines run out." : STATE_SUB[state]}
      </p>
      {placed && (
        <Notice className="mb-3" icon={CheckCircle2} title="Order placed.">
          <Link to={`/orders/${placed.orderId}`} className="font-semibold underline">
            Open it
          </Link>{" "}
          · on to the next one below.
        </Notice>
      )}
      {tab === "next" ? (
        <NextRefillsList query={next} own={own} from={`${location.pathname}${location.search}`} />
      ) : (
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
        {/* Under the table, not in it: centred on the box the phone shows, not the wide table (Aryan, 1 Dec). */}
        {data.rows.length === 0 && (
          <div className="sticky left-0">
            <EmptyState title="No one here.">{EMPTY_SUB[state]}</EmptyState>
          </div>
        )}
      </div>
      )}
      {data.areas.length > 0 && !area && !seller && (
        // A line for each seller's list (decision 9: whoever sold the customer's last order), its HQ
        // pressed opens that list; a lead's own line apart (29 Nov, the full check: the lines were
        // the customers' HQs, so a patient the Online desk sold counted on Marwin's).
        <section className={`${CARD} overflow-x-auto`}>
          <h2 className="border-b border-slate-100 px-4 py-3 text-[14px] font-semibold text-slate-900">By seller: whose customers are slipping</h2>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2">HQ · seller</th>
                {/* The days set by hand on the line's list: the seller's own Next refills tab. */}
                <th className="px-3 py-2 text-right">{NEXT_LABEL}</th>
                {/* Every state the seller's own list counts has its column, so a line adds up to
                    that list (29 Nov, the re-check: a doctor due in two days was on no column). */}
                <th className="px-3 py-2 text-right">On time</th>
                <th className="px-3 py-2 text-right">{STATE_LABEL.soon}</th>
                <th className="px-3 py-2 text-right">Due</th>
                <th className="px-3 py-2 text-right">Late</th>
                <th className="px-3 py-2 text-right">At risk</th>
                <th className="px-4 py-2 text-right">Lost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.areas.map((row) => {
                // The whole line opens its list, wherever it is pressed: its HQ and its seller, so it
                // opens exactly what it counts; a lead's or head's own line (no HQ) by its seller (29
                // Nov: the "Own line" row opened nothing). Only old customers on no seat have no list.
                const opens = Boolean(row.areaId || row.sellerId);
                return (
                <tr
                  key={`${row.areaId ?? "none"}-${row.sellerId ?? row.seller ?? ""}`}
                  className={`hover:bg-slate-50/60 ${opens ? "cursor-pointer" : ""}`}
                  onClick={opens ? () => openLine(row) : undefined}
                >
                  <td className="px-4 py-2">
                    {opens ? (
                      <button
                        type="button"
                        className="font-semibold text-slate-900 hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          openLine(row);
                        }}
                      >
                        {hqOf(row.area, row.seller)}
                      </button>
                    ) : (
                      <span className="font-semibold text-slate-500">{hqOf(row.area, row.seller)}</span>
                    )}
                    <div className="text-[11.5px] text-slate-400">{row.seller ?? (row.areaId ? "Empty seat" : "Old customers not placed on a seat yet")}</div>
                  </td>
                  <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{count(row.handSet ?? 0)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(row.ok)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(row.soon ?? 0)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(row.due)}</td>
                  <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{count(row.late)}</td>
                  <td className="px-3 py-2 text-right text-red-700 tabular-nums">{count(row.atRisk)}</td>
                  <td className="px-4 py-2 text-right text-slate-500 tabular-nums">{count(row.lost)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/** Next refills: whose refill day was set by hand, the soonest first (a day passed with no order
 *  since on top, in red). Each row opens the customer wherever it is pressed (its Back comes here);
 *  Call rings them, Log the call keeps what came of it. */
function NextRefillsList({
  query,
  own,
  from,
}: {
  query: UseQueryResult<NextRefills>;
  own: boolean;
  from: string;
}) {
  const me = useMe().data;
  const navigate = useNavigate();
  const queries = useQueryClient();
  const [calling, setCalling] = useState<{ id: number; name: string } | null>(null);
  const canCall = CALL_ROLES.includes(me?.role ?? "") && !lookingOnly(me);
  const data = query.data;
  if (!data) return <PageState query={query} what="the next refills" />;
  const open = (id: number) => navigate(`/customers/${id}`, { state: { from } });
  return (
    <>
      <div className={`${CARD} mb-5 overflow-x-auto`}>
        {data.rows.length === 0 ? (
          <EmptyState title="No refill day set by hand.">
            A refill day shows here once it is set: "Next refill" on a new order, the case's follow-up, or the customer's
            page.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.rows.map((row) => {
              const on = row.setOn ?? row.expectedOn;
              const late = on < data.today;
              const phone = row.phone && row.phone.replace(/\D/g, "").length >= 7 ? row.phone : null;
              return (
                <li
                  key={row.customerId}
                  className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-slate-50/70"
                  onClick={() => open(row.customerId)}
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <Link
                      to={`/customers/${row.customerId}`}
                      state={{ from }}
                      onClick={(event) => event.stopPropagation()}
                      className="font-semibold text-slate-900 hover:underline"
                    >
                      {row.name}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500">
                      <span className="capitalize">{row.kind}</span>
                      {row.city && <span>{row.city}</span>}
                      {/* Whose list it is (decision 9), after its HQ: "ON SITE · Rachelle Upao". */}
                      {!own && row.seller && <span>{withHq(hqOf(row.area, row.seller), row.seller)}</span>}
                      {row.lastItems && <span className="text-slate-600">Last: {row.lastItems}</span>}
                    </div>
                  </div>
                  <div className="basis-40">
                    <div className={`font-semibold whitespace-nowrap ${late ? "text-rose-700" : "text-slate-900"}`}>
                      {dayLabel(on)} <span className="font-normal text-slate-500">· {fromToday(on, data.today)}</span>
                    </div>
                    <div className="text-[11.5px] text-emerald-700">
                      Set by {row.setBy ?? "hand"}
                      {row.refillNote ? ` · ${row.refillNote}` : ""}
                    </div>
                  </div>
                  <div className="basis-28 text-[12px] text-slate-500">
                    Last order {dayLabel(row.lastOn)}
                    <div className="font-semibold text-slate-900 tabular-nums">{shortPeso(row.lastTotal)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2" onClick={(event) => event.stopPropagation()}>
                    {phone && (
                      <a
                        href={`tel:${phone.replace(/\s/g, "")}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-50 pointer-coarse:h-11"
                        title={phone}
                      >
                        <Phone className="size-3.5" /> Call
                      </a>
                    )}
                    {canCall && (
                      <button
                        type="button"
                        onClick={() => setCalling({ id: row.customerId, name: row.name })}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[13px] font-semibold text-white hover:bg-emerald-800 pointer-coarse:h-11"
                      >
                        <PhoneCall className="size-3.5" /> Log the call
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {calling && (
        <Dialog title={`Log a call with ${calling.name}`} sub="What came of it, and when to call next." onClose={() => setCalling(null)}>
          <LogCall
            customer={calling}
            onSaved={() => {
              setCalling(null);
              void queries.invalidateQueries({ queryKey: ["customers", "one", calling.id] });
            }}
          />
        </Dialog>
      )}
    </>
  );
}
