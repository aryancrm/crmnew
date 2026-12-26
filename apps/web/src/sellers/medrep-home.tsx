// The MedRep's Home, as designed on the canvas (artboard "Main") in the old CRM's look: his
// area, one big New order button, this month's sales, where his orders stand (and what was
// sent back to him), the stock news, and his latest orders as the same cards Management sees.
// "My orders" is the same cards, every order, with tabs.
//
// An Rx CHC's Home, 29 Nov (the designer's Home and the walks): his day's work first, My day and
// today's route right under it; then the target (My KPIs, with what a day now takes to reach it,
// every figure opening what it counts); the score's best next step; the prescriptions placed and
// the guarantee-letter patients in one card, each opening its list; his orders (Total submitted
// leaves the cancelled out, as Orders raised does; "Customers added" is named apart from My KPIs'
// "New customers", which counts first orders invoiced); his customers (drugstores too); what is
// to collect in Collections' own boxes.

import { hasPap } from "../menus";
import { TeamSwitch, useTeamUnit, withUnit } from "../team/switch";
import type {
  Collections,
  CustomerKind,
  CustomerList,
  MyArea,
  MyKpis,
  MyOrderStage,
  MyOrders,
  TeamActivity,
  Reorders,
  StockNews,
} from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Gauge, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { exactPeso, shortPeso } from "../ceo";
import { avatarSolid, avatarTone, dayHeading, initials } from "../look";
import { Donut } from "../team/charts";
import { CARD, count, Dialog, dayLabel, PageState, peso, manilaDay, useOpenOnPress } from "../ui";
import { Figure, type Period, PeriodBox, periodWord as periodWordOf } from "../home/figures";
import { GoHereFirst, HuddleCard, TodaysPulse } from "./hospital-day";
import { PapLine } from "./rx";
import { RxWaysLine } from "./rx-business";
import { RxRoute } from "./rx-route";
import { TelesalesDay } from "./telesales";
import { CrrHome, NbdHome } from "./b2b";
import { ClidpHome } from "./clidp";
import { BiddingHome } from "./tenders";
import { b2bRole, shownChannel } from "../seat-words";
import { greeting, todayWords } from "../home/home";
import { OrderCardItem } from "../orders/board";
import { HospitalsCard } from "./hospitals";
import { MyKpis as KpiPanel } from "../kpis/my-kpis";
import { headsMenuName } from "../menus";
import { EmptyState, NoInvoicesArt } from "../no-results";
import { FieldDayCard } from "../mr/home";
import { hqName, useHqNames } from "../team/hq-name";
import { manilaToday } from "../team/range";

const NEWS: Record<StockNews["kind"], { label: string; style: string }> = {
  // Filled, white words (Aryan, 28 Nov).
  out: { label: "Out of stock", style: "bg-rose-600 text-white" },
  low: { label: "Low stock", style: "bg-amber-500 text-white" },
  back: { label: "Back in stock", style: "bg-emerald-600 text-white" },
  note: { label: "Note", style: "bg-slate-500 text-white" },
};

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", timeZone: "UTC" });
/** "on 28 Nov", "from 1 Nov to 28 Nov". */
const rangeWords = (from: string | null, to: string | null) =>
  from && to && from === to ? `on ${shortDay(from)}` : [from ? `from ${shortDay(from)}` : null, to ? `to ${shortDay(to)}` : null].filter(Boolean).join(" ");

/** The days and statuses a Home's figure counted, when it opened My orders (28 Nov, review), or
 *  the one person Team today opened them for (28 Nov, the walk). */
type Picked = { from: string | null; to: string | null; statuses: string | null; own?: boolean; person?: string | null; cod?: boolean };
const NONE: Picked = { from: null, to: null, statuses: null };
// `cod`: the cash on delivery on its way that Collections' "On delivery" line opens (28 Nov).
const pickedQuery = (picked: Picked) =>
  `${picked.from ? `&from=${picked.from}` : ""}${picked.to ? `&to=${picked.to}` : ""}${picked.statuses ? `&statuses=${picked.statuses}` : ""}${picked.own ? "&own=1" : ""}${picked.person ? `&person=${encodeURIComponent(picked.person)}` : ""}${picked.cod ? "&cod=1" : ""}`;

const useMine = (stage: MyOrderStage = "all", page = 1, unit: string | null = null, division: string | null = null, picked: Picked = NONE) =>
  useQuery({
    queryKey: ["orders", "mine", stage, page, unit, division, picked.from, picked.to, picked.statuses, Boolean(picked.own), picked.person ?? null, Boolean(picked.cod)],
    queryFn: () =>
      api<MyOrders>(
        withUnit(
          `/api/orders/mine?stage=${stage}&page=${page}${division ? `&division=${encodeURIComponent(division)}` : ""}${pickedQuery(picked)}`,
          unit,
        ),
      ),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });

const STATUS_PILL: Partial<Record<string, string>> = {
  pending_approval: "bg-violet-50 text-violet-700",
  finance_check: "bg-amber-50 text-amber-800",
  ready_for_invoice: "bg-amber-50 text-amber-800",
  ready_for_dispatch: "bg-sky-50 text-sky-700",
  packing: "bg-sky-50 text-sky-700",
  shipped: "bg-teal-50 text-teal-700",
  completed: "bg-emerald-50 text-emerald-700",
  on_hold: "bg-rose-50 text-rose-700",
  exception: "bg-rose-50 text-rose-700",
  cancelled: "bg-slate-100 text-slate-500",
};

const SCORE_STATUS = {
  strong: {
    label: "Strong",
    style: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    bar: "bg-emerald-600",
  },
  watch: {
    label: "Watch",
    // Green, as Aryan asked (26 Nov).
    style: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    bar: "bg-amber-500",
  },
  review: { label: "Review", style: "bg-rose-50 text-rose-700 ring-rose-200", bar: "bg-rose-500" },
  none: {
    label: "No data yet",
    style: "bg-slate-50 text-slate-600 ring-slate-200",
    bar: "bg-slate-300",
  },
} as const;

/** My customers' tabs; drugstores and distributors together (29 Nov, walk-mr1 #8: the tabs left out
 *  his drugstore, 11 beside All my customers' 12; the field calls them KBLs). */
type KindTab = "hospital" | "doctor" | "firm" | "patient";
const KIND_TABS: { key: KindTab; label: string; kinds: CustomerKind[] }[] = [
  { key: "hospital", label: "Hospitals", kinds: ["hospital"] },
  { key: "doctor", label: "Doctors", kinds: ["doctor"] },
  { key: "firm", label: "Drugstores", kinds: ["drugstore", "distributor"] },
  { key: "patient", label: "Patients", kinds: ["patient"] },
];

/** Every status an order placed and not cancelled can have: "Total submitted" opens exactly these
 *  (29 Nov, walk-mr1 #2: it counted the cancelled order and opened it too). */
const PLACED = "pending_approval,finance_check,ready_for_invoice,ready_for_dispatch,packing,shipped,completed,on_hold,exception";

/** A Division chip counts the month's orders placed, not cancelled: pressed, it opens exactly those
 *  (29 Nov, walk-mr1 #2: "11 · ₱66.6K" opened every order of the Division ever, 12 with the
 *  cancelled one); pressed again, every order. */
const divisionParams = (now: URLSearchParams, division: string, on: boolean, month: string): URLSearchParams => {
  const next = new URLSearchParams(now);
  for (const key of ["division", "from", "to", "statuses", "show", "page"]) next.delete(key);
  if (!on) {
    const today = manilaToday();
    next.set("division", division);
    next.set("from", `${today.slice(0, 7)}-01`);
    next.set("to", today);
    next.set("statuses", PLACED);
    next.set("show", `${month} · ${division}`);
  }
  return next;
};

/** The MedRep's Home: their figures for a day or the month, their scorecard, the orders of that
 *  period, and every customer and patient they look after. White and slate, the case page's
 *  boxes; the one green is New order. */
export function MedrepHome() {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const { pathname, search } = useLocation();
  // An Rx CHC's Home has one period (Aryan, 28 Nov, PLAN 31: no repeats): the orders follow what My
  // KPIs shows, its day or its month.
  const followsKpis = me?.channel?.code === "RX";
  const [kpiPick, setKpiPick] = useState<{ day: string | null; month: string } | null>(null);
  const today = manilaToday();
  const period = (
    followsKpis && kpiPick ? (kpiPick.day === null ? "month" : kpiPick.day === today ? "today" : "day") : (params.get("period") ?? "today")
  ) as Period;
  const day = followsKpis && kpiPick ? (kpiPick.day && kpiPick.day !== today ? kpiPick.day : "") : (params.get("day") ?? "");
  const pickedMonth = followsKpis && kpiPick && kpiPick.day === null ? kpiPick.month : "";
  // Each seat opens on the buyers it serves (Aryan, 19 Nov: every screen by its own work): an Rx
  // CHC's doctors; MD Telesales' and the PAP officer's patients; everyone else's hospitals.
  const [kind, setKind] = useState<KindTab>(
    me?.channel?.code === "RX"
      ? "doctor"
      : (me?.channel?.code === "TS" && me.business === "RX") || me?.channel?.code === "PAP"
        ? "patient"
        : "hospital",
  );
  const tab = KIND_TABS.find((one) => one.key === kind) ?? (KIND_TABS[1] as (typeof KIND_TABS)[number]);
  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const kpis = useQuery({
    queryKey: ["orders", "kpis", period, day, pickedMonth],
    queryFn: () =>
      api<MyKpis>(`/api/orders/kpis?period=${period}${day ? `&day=${day}` : ""}${pickedMonth ? `&month=${pickedMonth}` : ""}`),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const area = useQuery({
    queryKey: ["customers", "area"],
    queryFn: () => api<MyArea>("/api/my/area"),
  });
  const mine = useMine();
  const customers = useQuery({
    queryKey: ["customers", "home", tab.kinds.join(",")],
    queryFn: async () => {
      // Drugstores and distributors read together, the first by name.
      const lists = await Promise.all(tab.kinds.map((one) => api<CustomerList>(`/api/customers?kind=${one}&q=&page=1`)));
      return lists.flatMap((one) => one.rows).sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  const news = useQuery({
    queryKey: ["inventory", "news"],
    queryFn: async () => (await api<{ news: StockNews[] }>("/api/stock-news")).news,
  });
  if (!me) return null;
  const hospital = me.channel?.code === "HOSP";
  const rx = me.channel?.code === "RX";
  // Telesales by their box on the chart: oncology (Prescription) or anesthesia (Hospital Division).
  const telesales = me.channel?.code === "TS" && me.business === "RX";
  const anesthesia = me.channel?.code === "TS" && me.business === "HOSP";
  const b2b = b2bRole(me);
  const bidding = me.channel?.code === "BID";
  const data = kpis.data;
  const sales = mine.data?.sales;
  // The period's days, for the figures' links: each opens the very orders it counted (28 Nov, review).
  const monthShown = pickedMonth || today.slice(0, 7);
  const periodFrom = period === "month" ? `${monthShown}-01` : (data?.day ?? today);
  const periodTo =
    period === "month"
      ? monthShown < today.slice(0, 7)
        ? new Date(Date.UTC(Number(monthShown.slice(0, 4)), Number(monthShown.slice(5, 7)), 0)).toISOString().slice(0, 10)
        : today
      : (data?.day ?? today);
  const ordersOf = (statuses: string, show: string) =>
    `/orders?from=${periodFrom}&to=${periodTo}&statuses=${statuses}&show=${encodeURIComponent(show)}`;
  // "Customers added" opens them here, keeping the period picked (29 Nov).
  const addedHref = `?${new URLSearchParams([...params.entries(), ["show", "added"]].filter(([key], at, all) => key !== "show" || at === all.length - 1))}`;
  const closeAdded = () => set({ show: "" });
  // A month gone by is said by its name ("October"); else the usual words.
  const periodWord =
    pickedMonth && pickedMonth !== today.slice(0, 7)
      ? new Date(`${pickedMonth}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" })
      : periodWordOf(period, data?.day ?? null);

  return (
    // home-skin: the boxes take the KPI cards' look (styles.css), the page only.
    <div className="home-skin mx-auto max-w-screen-2xl space-y-4">
      {/* Who and when, and the one thing to do. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-slate-900">
            {greeting()}, {me.name.split(" ")[0]}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            {me.channel && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium tracking-wide text-slate-600 uppercase">
                {shownChannel(me)}
              </span>
            )}
            {/* The HQ in a word for an Rx CHC ("TAFT", never the Zoho-era "RX | TAFT", 28 Nov). */}
            {/* Every seller's HQ or desk by its name, as the CEO's and the leads' pages name it: a hospital
                MedRep's said "HOS | PASAY", an office seller's "B2B | FLOREMEL TAN MEDINA" (20 Dec). */}
            {me.area && <span>{hqName(me.area.name, me.name)}</span>}
            {/* The day beside the area, not over the greeting (Aryan, 1 Dec). */}
            <span>{me.area ? "· " : ""}{todayWords()}</span>
            {area.data && area.data.line.length > 0 && (
              <span className="text-slate-400">· reports to {area.data.line.join(" · ")}</span>
            )}
          </div>
        </div>
      </div>

      {/* What waits on them, first (20 Dec, the practical walk: Marwin's sent-back order sat at the
          bottom of the page, under the KPIs, the score and the day's orders). */}
      <SentBackOrders />

      {/* A field rep's day first: where it stands and the one thing to do next (Aryan, 23 Nov). */}
      <FieldDayCard />
      {/* An Rx CHC's route right under his day (29 Nov, the design): the first three, My day all. */}
      {rx && <RxRoute limit={3} />}

      {/* The hub's My KPIs: sales without VAT against target, the counts, a day's sales (PLAN 23);
          each figure of My Own KPI opens what it counts, and an Rx CHC's says what a day now takes
          to reach the target (29 Nov). */}
      <KpiPanel onPeriod={followsKpis ? setKpiPick : undefined} pace={rx} lists />
      {/* An Rx CHC's playbook score in one line under My KPIs (it repeated as a second "My KPIs"
          card, 28 Nov, PLAN 31), with its best next step (29 Nov); My score has the whole of it. */}
      {rx && data && data.scorecard.status !== "none" && <ScoreLine scorecard={data.scorecard} />}
      {/* His prescriptions placed this month and his guarantee-letter patients, two lines of one
          card, each opening its list (29 Nov, the design: they were five tiles and a card). */}
      {rx && (
        <section aria-label="My prescriptions and PAP" className={`${CARD} min-w-0 divide-y divide-slate-100 overflow-hidden`}>
          <RxWaysLine bare />
          <PapLine />
        </section>
      )}

      {/* A Hospital CHC's day starts with the pulse and where to go first (docs/PLAN.md 16.1). */}
      {(hospital || anesthesia) && <TodaysPulse />}
      {(hospital || anesthesia) && <GoHereFirst />}
      {/* Their hospitals: whom to call, accreditation ending, formulary waiting, money (19 Nov). */}
      {hospital && <HospitalsCard first="due" colours />}
      {/* MD Telesales: the pulse, the groups waiting (15 minutes), the refills due. */}
      {telesales && <TodaysPulse />}
      {telesales && <TelesalesDay />}
      {/* B2B: the NBD's prospects to hand-over, the CRR's accounts against their usual gap. */}
      {b2b === "nbd" && <NbdHome />}
      {b2b === "crr" && <CrrHome />}
      {b2b === "clidp" && <ClidpHome />}
      {/* Government Bidding: tenders from posting to payment. */}
      {(bidding || (hospital && /bidding/i.test(me.title ?? ""))) && <BiddingHome />}

      {/* Today and this month at a glance: the two numbers asked most. */}
      {!hospital && !anesthesia && !rx && !telesales && !b2b && !bidding && (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure
          label="Orders today"
          value={data ? count(data.todayOrders) : "—"}
          sub={data ? peso(data.todayValue) : undefined}
        />
        <Figure
          label="Orders this month"
          value={data ? count(data.monthOrders) : "—"}
          sub={data ? peso(data.monthValue) : undefined}
        />
        <Figure
          label={`Sales${sales ? `, ${sales.month}` : ""}`}
          value={sales ? peso(sales.value) : "—"}
          sub={sales?.target ? `of ${peso(sales.target)} target` : "invoiced"}
        />
        <Figure
          label="Scorecard"
          value={
            data
              ? data.scorecard.max
                ? `${data.scorecard.total}/${data.scorecard.max}`
                : "—"
              : "—"
          }
          sub={data ? SCORE_STATUS[data.scorecard.status].label : undefined}
        />
      </div>
      )}

      {/* The period's figures: what was submitted and where it stands now. */}
      <PeriodBox
        colours
        title="My orders"
        // With no picker of its own (an Rx CHC's follows My KPIs) the period is said on a phone too:
        // the title's "· Today" hid below 640 px, so "Total submitted 9" read like the month (29 Nov,
        // the full check). With the picker, its pressed tab says it.
        short={followsKpis ? `My orders · ${periodWord}` : undefined}
        picker={!followsKpis}
        word={followsKpis ? periodWord : undefined}
        period={period}
        day={day}
        shownDay={data?.day}
        today={data?.today}
        faded={kpis.isPlaceholderData}
        error={kpis.isError ? "Couldn't read your figures. Pull to refresh." : null}
        onPick={(next, picked) => set({ period: next === "today" ? "" : next, day: picked })}
        cells={[
          {
            label: "Total submitted",
            value: data?.submitted,
            sub: data ? peso(data.submittedValue) : null,
            to: ordersOf(PLACED, "Orders submitted, not cancelled"),
          },
          {
            label: "Pending validation",
            value: data?.pending,
            sub: "Management or Finance",
            to: ordersOf("pending_approval,finance_check,ready_for_invoice,on_hold,exception", "Pending validation"),
          },
          {
            label: "In fulfilment",
            value: data?.fulfilment,
            sub: "packing or on the way",
            to: ordersOf("ready_for_dispatch,packing,shipped", "In fulfilment"),
          },
          {
            // Delivered, paid or not (a guarantee letter's waits for the agency): the road says
            // "Completed" only once paid (29 Nov, the full check). The figure is the same.
            label: "Delivered",
            value: data?.completed,
            sub: data ? peso(data.completedValue) : null,
            to: ordersOf("completed", "Delivered"),
          },
          { label: "Cancelled", value: data?.cancelled, to: ordersOf("cancelled", "Cancelled") },
          // Not My KPIs' "New customers" (a first order invoiced): the customers he added, by name
          // (29 Nov, walk-mr1 #1 and #13; which rule counts "new" waits for Aryan).
          { label: "Customers added", value: data?.newCustomers, sub: "by you", to: addedHref },
        ]}
      >
        {/* An Rx CHC's period's orders sit in the same box (they were a second "Orders" card). */}
        {followsKpis && (
          <div className="border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1">
              <h3 className="text-xs font-semibold text-slate-500">
                The orders{data ? ` · ${count(data.orders.length)}` : ""}
              </h3>
              <Link to="/orders" className="text-xs font-medium text-slate-600 hover:text-slate-900">
                All my orders
              </Link>
            </div>
            <PeriodOrders
              data={data}
              failed={kpis.isError}
              period={period}
              monthWord={pickedMonth && pickedMonth !== today.slice(0, 7) ? periodWord : undefined}
            />
          </div>
        )}
      </PeriodBox>

      {/* What came from which Division this month (Aryan, 19 Nov: every MedRep's screen says what
          they brought from which channel); each opens those orders. */}
      {/* An Rx CHC's orders are all RX Business: no chips that only ever say so (28 Nov, PLAN 31). */}
      {!rx && (mine.data?.byDivision.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-500">
            {mine.data?.sales.month} by Division
          </span>
          {mine.data?.byDivision.map((one) => (
            <Link
              key={one.division}
              to={`/orders?${divisionParams(new URLSearchParams(), one.division, false, mine.data?.sales.month ?? "This month")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            >
              {one.division}
              <span className="text-slate-500 tabular-nums">
                {count(one.orders)} · {shortPeso(one.value)}
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* The scorecard: the seat's playbook card, this month so far; My score has the whole of it.
              An Rx CHC's is one line under My KPIs. */}
          {!rx && data && data.scorecard.status !== "none" && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-slate-600">
                  <Gauge className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    My KPIs · {data.scorecard.month}
                  </h3>
                  <div className="text-[11px] text-slate-500">
                    {data.scorecard.card} scorecard, this month so far ·{" "}
                    <Link to="/my/score" className="font-semibold text-emerald-700 hover:underline">
                      Open
                    </Link>
                  </div>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${SCORE_STATUS[data.scorecard.status].style}`}
                >
                  {SCORE_STATUS[data.scorecard.status].label}
                </span>
                <span className="text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {data.scorecard.total}
                  <span className="text-sm font-semibold text-slate-400">
                    /{data.scorecard.max || 100}
                  </span>
                </span>
              </header>
              <ul className="divide-y divide-slate-100">
                {data.scorecard.kpis.map((kpi) => (
                  <li
                    key={kpi.code}
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
                  >
                    <span className="rounded-md bg-white py-1 text-center text-[11px] font-bold text-slate-700">
                      {kpi.code}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-slate-900">{kpi.label}</span>
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {kpi.value === null
                            ? "—"
                            : `${count(kpi.value)}${kpi.unit === "%" ? "%" : kpi.unit === "days" ? " days" : ""}`}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{kpi.note}</div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${kpi.points === null ? "bg-slate-200" : kpi.points >= kpi.weight * 0.8 ? "bg-emerald-600" : kpi.points > 0 ? "bg-amber-500" : "bg-rose-500"}`}
                          style={{
                            width: `${kpi.points === null || !kpi.weight ? 0 : Math.max(4, (kpi.points / kpi.weight) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                    <span className="text-right text-sm font-bold text-slate-900 tabular-nums">
                      {kpi.weight === 0 ? (
                        <span className="text-xs font-medium text-slate-500">gate</span>
                      ) : kpi.points === null ? (
                        <span className="text-xs font-medium text-slate-400">no data</span>
                      ) : (
                        kpi.points
                      )}
                      {kpi.weight > 0 && <span className="text-[11px] font-medium text-slate-400">/{kpi.weight}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {data.scorecard.capped && (
                <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-rose-700">
                  The total is capped at {data.scorecard.total}: a capping rule of the card applies (see My score).
                </div>
              )}
            </section>
          )}

          {/* The period's orders (an Rx CHC's sit inside My orders above). */}
          {!followsKpis && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Orders · {periodWord}
                {data && (
                  <span className="ml-1.5 text-xs font-medium text-slate-400">
                    {count(data.orders.length)}
                  </span>
                )}
              </h3>
              <Link
                to="/orders"
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                All my orders
              </Link>
            </header>
            <PeriodOrders data={data} failed={kpis.isError} period={period} />
          </section>
          )}

        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Every customer they look after. */}
          {!b2b && (
<section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <header className="flex items-center justify-between gap-2 px-4 pt-3">
              <h3 className="text-sm font-bold text-slate-900">My customers</h3>
              {/* An Rx CHC's: the doctors on My doctors (tiers, visits), the rest on All my customers
                  (28 Nov, PLAN 31: no third list of the same doctors). */}
              <Link
                to={rx ? (kind === "doctor" ? "/rx/doctors" : `/field/clients?kind=${kind}`) : `/my/area?kind=${tab.kinds[0]}`}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                See all
              </Link>
            </header>
            {/* As My KPIs' periods (Aryan, 26 Nov): a soft grey track, the picked one a white chip. */}
            <div role="tablist" className="mx-3 mt-2 flex gap-0.5 rounded-lg bg-slate-100 p-1">
              {KIND_TABS.map((one) => (
                <button
                  key={one.key}
                  type="button"
                  role="tab"
                  aria-selected={kind === one.key}
                  onClick={() => setKind(one.key)}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[12.5px] transition-colors sm:gap-1.5 sm:px-2.5 sm:text-[13px] ${
                    kind === one.key
                      ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span className="truncate">{one.label}</span>
                  <span
                    className={`inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold text-slate-900 tabular-nums ${kind === one.key ? "bg-slate-100" : "bg-white"}`}
                  >
                    {count(one.kinds.reduce((sum, k) => sum + (area.data?.counts[k] ?? 0), 0))}
                  </span>
                </button>
              ))}
            </div>
            <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
              {(customers.data ?? []).slice(0, 7).map((row) => (
                <li key={row.id}>
                  {/* The customer's page knows its way back here (29 Nov). */}
                  <Link
                    to={`/customers/${row.id}`}
                    state={{ from: `${pathname}${search}` }}
                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50"
                  >
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white"
                    >
                      {initials(row.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900">
                        {row.name}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">
                        {row.orders > 0
                          ? `${count(row.orders)} order${row.orders === 1 ? "" : "s"} · last ${row.lastOrderAt ? dayLabel(manilaDay(row.lastOrderAt)) : ""}`
                          : [row.city, row.phone].filter(Boolean).join(" · ") || "No order yet"}
                      </span>
                    </span>
                    {row.review === "to_review" && (
                      <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        New
                      </span>
                    )}
                  </Link>
                </li>
              ))}
              {customers.data && customers.data.length === 0 && (
                <li>
                  <EmptyState small title="None yet.">
                    The customers you look after show here.
                  </EmptyState>
                </li>
              )}
            </ul>
            {area.data && area.data.quiet > 0 && (
              // The very customers it counts (29 Nov, walk-mr1 #9: it opened every customer):
              // ?quiet=60 lists them, the oldest order first.
              <Link
                to="/customers?sort=quiet&quiet=60"
                className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                <span>
                  <b className="text-slate-900">{count(area.data.quiet)}</b> haven't ordered in 60
                  days
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </section>
          )}

          {/* An Rx CHC's orders waiting are in My orders above, and My orders' tabs (28 Nov, PLAN 31). */}
          {!rx && <MyOrdersNow />}

          {hospital && !/bidding/i.test(me.title ?? "") && <HuddleCard />}
          {!hospital && <ToCollectPanel />}
          {!hospital && !anesthesia && !rx && !telesales && !b2b && !bidding && <ToCallPanel />}

          {!hospital && !anesthesia && !rx && !telesales && sales && sales.target !== null && sales.target > 0 && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                  Target, {sales.month}
                </h3>
                <span className="text-[11px] text-slate-500">{sales.daysLeft} days left</span>
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {peso(sales.value)}
                </span>
                <span className="text-xs text-slate-500">of {peso(sales.target)}</span>
              </div>
              <div className="mt-2">
                <TargetBar sales={sales} />
              </div>
            </section>
          )}

          {params.get("show") === "added" && data && <AddedSheet added={data.added ?? []} word={periodWord} onClose={closeAdded} />}
          {news.data && news.data.length > 0 && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-4">
              <h3 className="mb-1 border-b border-slate-100 pb-2.5 text-sm font-semibold tracking-tight text-slate-900">
                Stock news
              </h3>
              {news.data.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-xs last:border-b-0"
                >
                  {/* What Inventory wrote reads under the medicine (6 Dec: it was only a hover, so a
                      "Note" said nothing). */}
                  <Link to={`/medicines/${item.medicineId}`} className="min-w-0 text-slate-800 hover:text-slate-950">
                    <span className="block truncate">{item.medicine}</span>
                    {item.message && <span className="mt-0.5 block text-[11px] leading-snug text-slate-600">{item.message}</span>}
                  </Link>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium ${NEWS[item.kind].style}`}
                  >
                    {NEWS[item.kind].label}
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** "Place one" under an empty list; for PAP, whose orders come by a guarantee letter, its case. */
/** A seller's sent-back and held orders, each opening its fix form or its page: first on the Sales
 *  Hub's Home and on Field's Today (20 Dec, the practical walk: a field rep lives in Field, which
 *  never said an order came back). Nothing when there is none. */
export function SentBackOrders() {
  const mine = useMine();
  if (!(mine.data?.held ?? []).length) return null;
  return (
    <section aria-label="Needs you first" className="space-y-2">
      {(mine.data?.held ?? []).map((row) => (
        <Link
          key={row.id}
          // A sent-back order opens straight in its fix form; a held one on its page.
          to={row.status === "draft" ? `/orders/${row.id}/fix` : `/orders/${row.id}`}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 hover:border-slate-300"
        >
          <span
            className={`size-2 shrink-0 rounded-full ${row.status === "draft" ? "bg-amber-400" : "bg-rose-500"}`}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">
              {row.code} · {row.customer}{" "}
              {row.status === "draft" ? "was sent back." : "is on hold."}
            </span>{" "}
            {row.reason}
          </span>
          <span className="font-semibold text-emerald-700">
            {row.status === "draft" ? "Fix" : "Open"}
          </span>
        </Link>
      ))}
    </section>
  );
}

function PlaceLink() {
  const me = useMe().data;
  const pap = me?.role === "medrep" && me.channel?.code === "PAP" && hasPap(me);
  return (
    <Link to={pap ? "/pap?new=1" : "/orders/new"} className="font-semibold text-emerald-700 underline-offset-2 hover:underline">
      {pap ? "Start a PAP case" : "Place one"}
    </Link>
  );
}

/** The period's orders, newest first; none: the receipt and "Place one". */
function PeriodOrders({
  data,
  failed,
  period,
  monthWord,
}: {
  data: MyKpis | undefined;
  failed: boolean;
  period: Period;
  /** A month gone by in words ("October 2026"), when it is shown. */
  monthWord?: string;
}) {
  return (
    <>
            {!data ? (
              <div className="px-4 py-6 text-center text-sm text-slate-500">
                {failed ? "Couldn't read your orders." : "Reading…"}
              </div>
            ) : data.orders.length === 0 ? (
              // The same words and link, with the receipt drawn above them (Aryan, 26 Nov).
              <EmptyState
                title={`No order ${period === "month" ? (monthWord ? `in ${monthWord}` : "this month") : period === "today" ? "today" : "that day"}.`}
              >
                <PlaceLink />
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.orders.map((order) => (
                  <li key={order.id}>
                    <Link
                      to={`/orders/${order.id}`}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50"
                    >
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[12px] font-semibold text-white"
                      >
                        {initials(order.customer)}
                      </span>
                      <span className="min-w-0 flex-1">
                        {/* On a phone the number goes under the name, which kept none of its
                            width beside it (28 Nov, phone check). */}
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="min-w-0 truncate text-sm font-semibold text-slate-900">
                            {order.customer}
                          </span>
                          <span className="hidden shrink-0 text-[11px] text-slate-400 sm:inline">{order.code}</span>
                          {order.changed && (
                            <span className="shrink-0 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                              Changed by Mgmt
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          <span className="sm:hidden">{order.code} · </span>
                          {order.lines ?? "—"}
                        </span>
                      </span>
                      {/* On a phone the step's name wraps under the amount, leaving the name its room. */}
                      <span className="max-w-[7.5rem] shrink-0 text-right sm:max-w-none">
                        <span className="block text-sm font-semibold text-slate-900 tabular-nums">
                          {peso(order.total)}
                        </span>
                        <span
                          className={`mt-0.5 inline-block rounded-md px-1.5 py-0.5 text-[10px] leading-tight font-semibold ${STATUS_PILL[order.status] ?? ""}`}
                        >
                          {order.statusLabel}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          
    </>
  );
}

/** An Rx CHC's playbook score in one line under My KPIs (Aryan, 28 Nov, PLAN 31: it repeated as a
 *  second "My KPIs" card): the month's total and where it stands, and the best next step (29 Nov,
 *  the design: it listed the KPIs' letters); pressed anywhere, My score opens. */
function ScoreLine({ scorecard }: { scorecard: MyKpis["scorecard"] }) {
  const open = useOpenOnPress();
  return (
    <section
      aria-label="My score"
      onClick={open("/my/score")}
      className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:bg-slate-50"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
        <Gauge className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-bold text-slate-900">My score · {scorecard.month}</span>
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ${SCORE_STATUS[scorecard.status].style}`}>
            {SCORE_STATUS[scorecard.status].label}
          </span>
        </span>
        {scorecard.next ? (
          <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-600">
            Best next step: <b className="font-semibold text-slate-900">{scorecard.next.words}</b>
            {scorecard.next.points > 0 ? `: +${scorecard.next.points}` : ""}
          </span>
        ) : (
          <span className="block truncate text-[11px] text-slate-500">{scorecard.card} scorecard, this month so far</span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-xl font-bold tracking-tight text-slate-900 tabular-nums">
          {scorecard.total}
          <span className="text-sm font-semibold text-slate-400">/{scorecard.max || 100}</span>
        </span>
        <Link to="/my/score" className="text-xs font-semibold text-emerald-700 hover:underline">
          Open
        </Link>
      </span>
    </section>
  );
}

const STAGE_TABS: { key: MyOrderStage; label: string }[] = [
  { key: "all", label: "All" },
  { key: "sent_back", label: "Sent back" },
  { key: "management", label: "With Management" },
  { key: "finance", label: "With Finance" },
  { key: "dispatch", label: "Packing or on the way" },
  { key: "held", label: "On hold" },
  { key: "delivered", label: "Delivered this month" },
  { key: "cancelled", label: "Cancelled" },
];
/** A lead's and head's tabs: "Open now" after All (28 Nov, Aryan's "Yes, start"): every order not
 *  delivered, cancelled or returned, the Home's "Orders right now" open count, in one press. A
 *  MedRep's tabs stay as they were. */
const TEAM_TABS: { key: MyOrderStage; label: string }[] = [
  STAGE_TABS[0] as (typeof STAGE_TABS)[number],
  { key: "open", label: "Open now" },
  ...STAGE_TABS.slice(1),
];

/** The order banner's parcel in the portal's four colours (Aryan, 26 Nov): the top yellow, the
 *  front blue, the side red, a green plus. */
function OrderParcel() {
  return (
    <svg viewBox="0 0 48 48" className="size-16" aria-hidden="true">
      <path d="M24 6l16 8-16 8-16-8z" fill="#f5c400" stroke="#111827" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 14l16 8v20L8 34z" fill="#1d9fda" stroke="#111827" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M40 14l-16 8v20l16-8z" fill="#e8505b" stroke="#111827" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M16 10l16 8v6" fill="none" stroke="#111827" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="38" cy="37" r="7.5" fill="#22b378" stroke="#ffffff" strokeWidth="2" />
      <path d="M38 33.5v7M34.5 37h7" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** A MedRep's (or a team lead's) orders as cards, by where they stand. */
/** "Placed from … to …": two day boxes (30 Nov). A day after today, or a first day after the last,
 *  is not taken. */
function PlacedDays({ from, to, onChange }: { from: string | null; to: string | null; onChange: (from: string | null, to: string | null) => void }) {
  const today = manilaDay(new Date().toISOString());
  const box = "h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-700 hover:border-slate-300";
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">Placed between</legend>
      <span className="text-xs font-semibold text-slate-500">Placed</span>
      <input
        type="date"
        aria-label="Placed from"
        className={box}
        value={from ?? ""}
        max={to ?? today}
        onChange={(event) => onChange(event.target.value || null, to)}
      />
      <span className="text-xs text-slate-400">to</span>
      <input
        type="date"
        aria-label="Placed to"
        className={box}
        value={to ?? ""}
        min={from ?? undefined}
        max={today}
        onChange={(event) => onChange(from, event.target.value || null)}
      />
    </fieldset>
  );
}

export function MyOrdersPage() {
  const me = useMe().data;
  const pap = me?.role === "medrep" && me.channel?.code === "PAP" && hasPap(me);
  const [params, setParams] = useSearchParams();
  const stage = (params.get("stage") ?? "all") as MyOrderStage;
  const page = Number(params.get("page")) || 1;
  const unit = useTeamUnit();
  const division = params.get("division");
  // A Home's figure opens exactly what it counted: its days and its statuses (28 Nov, review); Team
  // today's "View orders" opens one person's (28 Nov, the walk).
  const picked: Picked = {
    from: params.get("from"),
    to: params.get("to"),
    statuses: params.get("statuses"),
    own: params.get("own") === "1",
    person: params.get("person"),
    cod: params.get("cod") === "1",
  };
  const shown = params.get("show");
  // The person and their banner stay on through the tabs and the pages.
  const keepPerson = picked.person ? { person: picked.person, ...(shown ? { show: shown } : {}) } : {};
  const mine = useMine(stage, page, unit, division, picked);
  const data = mine.data;
  // Each person after their HQ, as Team today names them ("TAFT · Marwin Dy").
  const { named } = useHqNames();
  const clearPicked = () => {
    const next = new URLSearchParams(params);
    // "Show all" is every order: a Division chip's pick goes too (29 Nov).
    for (const key of ["from", "to", "statuses", "own", "person", "show", "page", "cod", "division"]) next.delete(key);
    setParams(next, { replace: true });
  };
  const team = me?.role === "team_lead" || me?.role === "manager";
  /** The "Whose" pick: one person's orders (the same ?person= as Team today's "View orders"), or
   *  everyone's. The banner's words follow it, unless a Home's figure gave its own. */
  const pickPerson = (id: string) => {
    const next = new URLSearchParams(params);
    const said = next.get("show");
    const ours = !said || said.startsWith("Orders of ");
    const one = data?.byPerson.find((person) => String(person.id) === id);
    if (id && one) {
      next.set("person", id);
      if (ours) next.set("show", `Orders of ${named(one.id, one.name)}`);
    } else {
      next.delete("person");
      if (ours) next.delete("show");
    }
    next.delete("page");
    setParams(next, { replace: true });
  };
  // A head's banner names the page as his menu does (Javed's and Subir's "Business orders").
  const menuName = headsMenuName(me, "/orders");
  if (!data) return <PageState query={mine} what="your orders" />;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const days = [...new Set(data.cards.map((card) => card.placedOn))];
  // Nothing in any tab: no order placed in this CRM yet (the month's earlier orders came from Zoho).
  const none = STAGE_TABS.every((tab) => data.counts[tab.key] === 0);

  return (
    <div className="mx-auto max-w-screen-2xl">
      {/* The title sits in the order banner below (Aryan, 26 Nov); the Online desk, with no banner,
          keeps it here. No count pill after it: the All tab says it. */}
      {me?.role === "online" && (
        <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-ink">{team ? "Team orders" : "My orders"}</h1>
      )}

      {team && (
        <div className="mt-4">
          {/* Another team clears the Division picked and the one person (28 Nov, the walk: MD
              Telesales stayed picked under RX Business, unseen, and every count read 0). */}
          <TeamSwitch drop={["division", "person", "page"]} />
        </div>
      )}
      {/* What a Home's figure opened: its orders only, with the way back to them all (28 Nov). */}
      {(picked.from || picked.to || picked.statuses || picked.own || picked.person || picked.cod) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
          <span>
            {shown ?? "The orders"}
            {(picked.from || picked.to) && ` · placed ${rangeWords(picked.from, picked.to)}`} · {count(data.total)}
          </span>
          <button type="button" onClick={clearPicked} className="font-semibold underline underline-offset-2">
            Show all {team ? "the team's" : "my"} orders
          </button>
        </div>
      )}
      {/* What came from which Division this month (Aryan, 19 Nov: a MedRep may bring another
          Division's order; their screen says what came from which); a press shows only those. */}
      {/* The order banner (Aryan, 26 Nov, after a "Create Your Order" banner he gave, not copied): on
          the left a parcel in the four colours with speed lines, a thin line, the title and a line
          under it; on the right the month by Division and the black Create New Order. The Online desk
          doesn't place orders here (theirs start as cases): it keeps the Divisions alone. */}
      {me?.role !== "online" ? (
        // No box, no border (Aryan, 26 Nov): the parcel, the page's title and the line under it on the
        // left; the Divisions and Create New Order on the right.
        <section>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="flex shrink-0 items-center">
                {/* Speed lines, as if the parcel is on its way. */}
                <span className="mr-1.5 flex flex-col items-end gap-1">
                  <span className="h-0.5 w-4 rounded-full bg-slate-300" />
                  <span className="h-0.5 w-6 rounded-full bg-slate-400" />
                  <span className="h-0.5 w-3 rounded-full bg-slate-300" />
                </span>
                <OrderParcel />
              </span>
              <span aria-hidden="true" className="h-12 w-px shrink-0 bg-slate-200" />
              <div className="min-w-0">
                <h1 className="text-[24px] sm:text-[24px] leading-tight font-semibold tracking-tight text-ink">
                  {menuName ?? (team ? "Team orders" : "My orders")}
                </h1>
                {/* What the list is (28 Nov, the walk: it read as the order form's "Pick the customer"). */}
                <p className="mt-0.5 text-[13px] text-slate-500">
                  {team ? "Your team's orders and where each one stands." : "Your orders and where each one stands."}
                </p>
              </div>
            </div>
            {/* On a phone the Divisions take their own line and Create New Order runs the full width
                under them (Aryan, 28 Nov); from sm up, side by side as before. */}
            <div className="flex min-w-0 flex-col gap-2.5 max-sm:w-full sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-x-3">
            {data.byDivision.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-slate-500">{data.sales.month} by Division</span>
                {data.byDivision.map((one) => {
                  const on = data.division === one.division;
                  return (
                    <button
                      key={one.division}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setParams(divisionParams(params, one.division, on, data.sales.month), { replace: true })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        on
                          ? "border-brand bg-brand text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {one.division}
                      <span className={`tabular-nums ${on ? "text-white/80" : "text-slate-500"}`}>
                        {count(one.orders)} · {shortPeso(one.value)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
              {/* Whose orders, beside the Divisions (28 Nov, Aryan's "Yes, start"): each person with
                  their count in the list as it stands, one press to only theirs (the same ?person= as
                  Team today's "View orders"); "Everyone" brings all back. */}
              {team && data.byPerson.length > 0 && (
                <label className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500">Whose</span>
                  <select
                    aria-label="Whose orders"
                    value={picked.person ?? ""}
                    onChange={(event) => pickPerson(event.target.value)}
                    className="select-arrow h-8 max-w-[16rem] rounded-lg border border-slate-200 bg-white pr-8 pl-2.5 text-xs font-semibold text-slate-700 hover:border-slate-300"
                  >
                    <option value="">Everyone · {count(data.byPerson.reduce((sum, one) => sum + one.orders, 0))}</option>
                    {data.byPerson.map((one) => (
                      <option key={one.id} value={one.id}>
                        {named(one.id, one.name)} · {count(one.orders)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {/* The days they were placed (Aryan, 30 Nov: the hub's orders table had from–to dates):
                  the same ?from= and ?to= a Home's figure opens it with; the banner above says them,
                  with Show all to clear. */}
              {/* The dates and Create New Order on one line, the same height, lined up on the right
                  (Aryan, 2 Dec). */}
              <div className="flex flex-col gap-2.5 sm:ml-auto sm:flex-row sm:flex-nowrap sm:items-center sm:gap-3">
              <PlacedDays
                from={picked.from}
                to={picked.to}
                onChange={(from, to) => {
                  const next = new URLSearchParams(params);
                  for (const [key, value] of [["from", from], ["to", to]] as const)
                    value ? next.set(key, value) : next.delete(key);
                  next.delete("page");
                  setParams(next, { replace: true });
                }}
              />
              {/* Every seller's own way in, as the hub's "+ New Order" on My Orders; on one person's
                  orders it starts as theirs, as on their page (28 Nov). */}
              {/* PAP brings orders by a guarantee letter only: its way in is a PAP case (Aryan, 29 Nov). */}
              <Link
                to={pap ? "/pap?new=1" : team && picked.person ? `/orders/new?for=${encodeURIComponent(picked.person)}` : "/orders/new"}
                className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white transition-colors hover:bg-black sm:h-8 sm:w-auto"
              >
                <Plus className="size-4" /> {pap ? "New PAP case" : "Create New Order"}
              </Link>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <div className="mt-4">
        {data.byDivision.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-slate-500">{data.sales.month} by Division</span>
            {data.byDivision.map((one) => {
              const on = data.division === one.division;
              return (
                <button
                  key={one.division}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParams(divisionParams(params, one.division, on, data.sales.month), { replace: true })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    on
                      ? "border-brand bg-brand text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {one.division}
                  <span className={`tabular-nums ${on ? "text-white/80" : "text-slate-500"}`}>
                    {count(one.orders)} · {shortPeso(one.value)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        </div>
      )}
      {/* As My KPIs' periods (Aryan, 26 Nov): a soft grey track, the picked tab a raised white chip. */}
      <div className="mt-3 rounded-lg bg-slate-100 p-1">
        {/* The tabs on one line (Aryan, 2 Dec: not two rows), a little tighter so they all fit on a
            computer; a narrower screen slides them sideways. Each tab the same width, sharing the line
            evenly; only their size changed, not their look (Aryan, 2 Dec). */}
        <div
          role="tablist"
          aria-label="Orders"
          className="flex flex-nowrap gap-0.5 overflow-x-auto [scrollbar-width:none]"
        >
          {(team ? TEAM_TABS : STAGE_TABS).map((tab) => {
            const selected = tab.key === data.stage;
            // On a phone the tabs that hold orders come first, All before them (29 Nov, walk-mr1:
            // the empty tabs pushed the ones with orders off the screen); a wide screen keeps the
            // desks' order.
            const phoneOrder = tab.key === "all" ? "" : data.counts[tab.key] > 0 || selected ? "max-md:order-1" : "max-md:order-2";
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() =>
                  setParams(
                    {
                      ...(tab.key === "all" ? {} : { stage: tab.key }),
                      ...(unit ? { unit } : {}),
                      ...(division ? { division } : {}),
                      ...keepPerson,
                    },
                    { replace: true },
                  )
                }
                className={`flex min-w-max flex-1 basis-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[12.5px] transition-colors ${phoneOrder} ${
                  selected
                    ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {(tab.key === "held" || tab.key === "sent_back") && (
                  <span
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${tab.key === "sent_back" ? "bg-amber-400" : "bg-rose-500"}`}
                  />
                )}
                <span>{tab.key === "sent_back" && !team ? "Sent back to me" : tab.label}</span>
                <span
                  className={`inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold text-slate-900 tabular-nums ${selected ? "bg-slate-100" : "bg-white"}`}
                >
                  {count(data.counts[tab.key])}
                </span>
              </button>
            );
          })}
          <Link
            to="/returns"
            className="flex min-w-max flex-1 basis-0 items-center justify-center whitespace-nowrap rounded-md px-2.5 py-1.5 text-[12.5px] text-slate-500 transition-colors hover:text-slate-800 max-md:order-3"
          >
            Returns
          </Link>
        </div>
      </div>

      <div className={`mt-4 space-y-4 ${mine.isPlaceholderData ? "opacity-60" : ""}`}>
        {data.cards.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white">
            {team && none && picked.person ? (
              // One person picked on Team today, with no order yet (28 Nov).
              <EmptyState title="No order of theirs yet.">Their orders show here once they place one.</EmptyState>
            ) : team && none ? (
              <EmptyState title="Your team has no orders here yet.">
                New orders appear here as soon as someone on your team places one.
              </EmptyState>
            ) : (
              <EmptyState title="No order here.">Orders in this tab show here. Try another tab.</EmptyState>
            )}
          </div>
        ) : (
          days.map((day) => {
            const cards = data.cards.filter((card) => card.placedOn === day);
            return (
              <section key={day} aria-label={`Orders placed ${dayHeading(day)}`}>
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <h2 className="text-xs font-semibold text-slate-700">{dayHeading(day)}</h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {cards.length} {cards.length === 1 ? "order" : "orders"}
                  </span>
                  <span className="h-px min-w-6 flex-1 bg-slate-200/70" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {cards.map((card) => (
                    <OrderCardItem
                      key={card.id}
                      card={card}
                      fixable={!team || card.medrepId === me?.id}
                      showRep={team}
                      manage={false}
                      busy={false}
                      onApprove={() => {}}
                      onResume={() => {}}
                      onAsk={() => {}}
                    />
                  ))}
                </div>
              </section>
            );
          })
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-xs text-slate-500">
            Page {data.page} of {pages}
            <button
              type="button"
              disabled={data.page <= 1}
              onClick={() => setParams(pageParams(params, data.page - 1), { replace: true })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={data.page >= pages}
              onClick={() => setParams(pageParams(params, data.page + 1), { replace: true })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>
      {team && <TeamActivityBox unit={unit} />}
    </div>
  );
}

/** Another page of the list, everything picked kept: the stage, the team, the Division, the person,
 *  and the days and statuses (30 Nov: Next dropped the days picked). */
function pageParams(params: URLSearchParams, page: number): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("page", String(page));
  return next;
}

/** What happened lately to the team's orders (Aryan, 30 Nov: the hub's "Recent activity"), each
 *  line opening its order. */
function TeamActivityBox({ unit }: { unit: string | null }) {
  const activity = useQuery({
    queryKey: ["team", "activity", unit],
    queryFn: () => api<TeamActivity>(withUnit("/api/team/activity", unit)),
    refetchInterval: 60_000,
  });
  const lines = activity.data?.rows ?? [];
  return (
    <section className={`${CARD} mt-6 overflow-hidden`}>
      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Recent activity</h2>
      {!activity.data ? (
        <div className="px-4 py-3 text-sm text-slate-500">Loading what happened…</div>
      ) : lines.length === 0 ? (
        <div className="px-4 py-3 text-sm text-slate-500">Nothing yet: what happens to the team's orders shows here.</div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {lines.map((line) => (
            <li key={line.id}>
              <Link to={`/orders/${line.orderId}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] text-slate-900">{line.message}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {line.code} · {line.customer} · {line.hq ? `${line.hq} · ` : ""}
                    {line.seller} · by {line.by}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-slate-400">{whenWords(line.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "30 Nov, 2:30 PM" in Manila. */
const whenWords = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

function TargetBar({ sales }: { sales: MyOrders["sales"] }) {
  const target = sales.target ?? 1;
  const done = Math.round((100 * sales.value) / target);
  const shouldBe = Math.round((100 * sales.day) / sales.daysInMonth);
  const behind = done < shouldBe;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative h-2.5 rounded-full bg-slate-100">
        <div
          className={`h-2.5 rounded-full ${behind ? "bg-amber-500" : "bg-emerald-500"}`}
          style={{ width: `${Math.min(100, done)}%` }}
        />
        <div
          className="absolute -top-1 h-[18px] w-0.5 rounded bg-slate-800"
          style={{ left: `${shouldBe}%` }}
          title={`Where the month is: ${shouldBe}%`}
        />
      </div>
      <div className={`text-xs font-medium ${behind ? "text-amber-700" : "text-emerald-700"}`}>
        {done}% ·{" "}
        {behind ? `should be ${shouldBe}% today` : `ahead of the ${shouldBe}% the month is at`}
      </div>
    </div>
  );
}

/** Collections' boxes, its words and colours (sellers/collections.tsx), so the Home and the page
 *  split the money one way (29 Nov, walk-mr1 #24: "Not due ₱216 · 1–30 days late ₱60" here beside
 *  "Under 60 days ₱276 · ₱60 past due" there). */
const BOX_TONE: Record<Collections["buckets"][number]["key"], { bar: string; text: string }> = {
  ok: { bar: "bg-emerald-500", text: "text-emerald-700" },
  d60: { bar: "bg-amber-400", text: "text-amber-700" },
  d75: { bar: "bg-orange-500", text: "text-orange-700" },
  d90: { bar: "bg-rose-500", text: "text-rose-700" },
};
const daysWord = (n: number) => `${count(n)} ${n === 1 ? "day" : "days"}`;

/** The money his customers owe, as Collections counts it (the same answer): the total, what is past
 *  due, the age boxes, and the oldest to chase. The card opens Collections; each box, its customers
 *  there (29 Nov, walk-mr1 #11, #12: nothing on it could be pressed). */
function ToCollectPanel() {
  const query = useQuery({
    // Collections' own question and its place in the cache (no team picked, the oldest first).
    queryKey: ["my", "collections", null, false, ""],
    queryFn: () => api<Collections>("/api/my/collections"),
  });
  const open = useOpenOnPress();
  const { pathname, search } = useLocation();
  const data = query.data;
  // Paid in advance and not checked by Finance yet: not owed, named apart (29 Nov, the re-check).
  const awaiting = data?.awaitingCheck ?? { amount: 0, orders: 0 };
  if (!data || (data.total === 0 && awaiting.orders === 0)) return null;
  const late = data.rows.filter((row) => row.daysLate > 0);
  return (
    <section onClick={open("/collections")} className="cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-4 hover:border-slate-300">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold tracking-tight text-slate-900">
          <Link to="/collections" className="hover:underline">
            To collect
          </Link>
        </h3>
        <span className="text-lg font-semibold tracking-tight text-slate-900 tabular-nums" title={exactPeso(data.total)}>
          {shortPeso(data.total)}
        </span>
      </div>
      <p className="text-[11.5px] text-slate-500">
        {count(data.customers)} customer{data.customers === 1 ? "" : "s"} · <span title={exactPeso(data.pastDue)}>{shortPeso(data.pastDue)}</span> past due
      </p>
      {awaiting.orders > 0 && (
        <p className="text-[11.5px] text-sky-700" title={exactPeso(awaiting.amount)}>
          Paid in advance {shortPeso(awaiting.amount)} · Finance checks the money, not owed till then
        </p>
      )}
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {data.buckets
          .filter((one) => one.amount > 0)
          .map((one) => (
            <span
              key={one.key}
              className={BOX_TONE[one.key].bar}
              style={{ width: `${(one.amount / data.total) * 100}%` }}
              title={`${one.label}: ${shortPeso(one.amount)}`}
            />
          ))}
      </div>
      <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {data.buckets.map((one) => (
          <li key={one.key}>
            <Link to={`/collections?age=${one.key}`} className="-mx-1 flex items-center justify-between gap-1 rounded px-1 hover:bg-slate-50">
              <span className="flex min-w-0 items-center gap-1.5 text-slate-500">
                <span className={`size-2 shrink-0 rounded-full ${BOX_TONE[one.key].bar}`} />
                <span className="truncate">{one.label}</span>
              </span>
              <span className={`font-semibold tabular-nums ${one.amount ? BOX_TONE[one.key].text : "text-slate-300"}`}>{shortPeso(one.amount)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {late.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {late.slice(0, 5).map((row) => (
            <li key={row.customerId}>
              <Link
                to={`/customers/${row.customerId}`}
                state={{ from: `${pathname}${search}` }}
                className="-mx-1 flex items-center justify-between gap-2 rounded-md px-1 py-1.5 hover:bg-slate-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-slate-800">{row.customer}</span>
                  <span className="text-[11px] text-slate-400">{row.oldestCode}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[13px] font-semibold tabular-nums text-slate-900">{shortPeso(row.owed)}</span>
                  <span className={`text-[11px] font-semibold ${row.daysLate > 60 ? "text-rose-600" : row.daysLate > 30 ? "text-orange-600" : "text-amber-700"}`}>
                    {daysWord(row.daysLate)} late
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The customers he added in the period, by name (29 Nov: "Customers added" opens them). */
function AddedSheet({ added, word, onClose }: { added: NonNullable<MyKpis["added"]>; word: string; onClose: () => void }) {
  const open = useOpenOnPress();
  return (
    <Dialog title={`Customers added · ${word}`} sub="The customers you added: your own entries, whether they have ordered yet or not" onClose={onClose}>
      {added.length === 0 ? (
        <EmptyState title="None in this period.">The customers you add show here.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {added.map((one) => (
            <li key={one.id} onClick={open(`/customers/${one.id}`)} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50">
              <span className="min-w-0">
                <Link to={`/customers/${one.id}`} className="block text-sm font-semibold break-words text-slate-900 hover:underline">
                  {one.name}
                </Link>
                <span className="text-[11.5px] text-slate-500">{[one.kind.charAt(0).toUpperCase() + one.kind.slice(1), one.city].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="shrink-0 text-[12px] text-slate-500">{dayLabel(one.on)}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** His customers due to reorder against their own usual gap, the biggest first; the page has all. */
function ToCallPanel() {
  const query = useQuery({
    queryKey: ["reorders", "due", null, null],
    queryFn: () => api<Reorders>("/api/my/reorders?state=due"),
  });
  const data = query.data;
  if (!data) return null;
  const of = (key: string) => data.counts.find((one) => one.state === key)?.customers ?? 0;
  if (!of("due") && !of("late") && !of("at_risk")) return null;
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold tracking-tight text-slate-900">Customers to call</h3>
        <Link to="/to-call" className="text-[12px] font-semibold text-emerald-700 hover:underline">
          All
        </Link>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["due", "Due now", "text-slate-900"],
            ["late", "Late", "text-amber-700"],
            ["at_risk", "At risk", "text-rose-700"],
          ] as const
        ).map(([key, label, tone]) => (
          <Link key={key} to={`/to-call?state=${key}`} className="rounded-lg bg-slate-50 px-2 py-1.5 hover:bg-slate-100">
            <div className={`text-lg font-semibold tabular-nums ${tone}`}>{count(of(key))}</div>
            <div className="text-[11px] text-slate-500">{label}</div>
          </Link>
        ))}
      </div>
      {data.rows.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {data.rows.slice(0, 5).map((row) => (
            <li key={row.customerId}>
              <Link
                to={`/customers/${row.customerId}`}
                className="-mx-1 flex items-center justify-between gap-2 rounded-md px-1 py-1.5 hover:bg-slate-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-slate-800">{row.name}</span>
                  <span className="text-[11px] text-slate-400">
                    every {row.usual} days · last {row.since} days ago
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-900">{shortPeso(row.lastTotal)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Where his open orders wait now, as the team page's donut. */
function MyOrdersNow() {
  const mine = useMine("all", 1);
  const counts = mine.data?.counts;
  if (!counts) return null;
  const open =
    counts.management + counts.finance + counts.dispatch + counts.held + counts.sent_back;
  if (!open) return null;
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4">
      <h3 className="mb-3 text-sm font-semibold tracking-tight text-slate-900">
        My orders right now
      </h3>
      <Donut
        centred
        label="open"
        middle={String(open)}
        slices={[
          { label: "With Management", value: counts.management, color: "#8b5cf6" },
          { label: "With Finance", value: counts.finance, color: "#f59e0b" },
          { label: "Packing or on the way", value: counts.dispatch, color: "#0ea5e9" },
          { label: "On hold", value: counts.held, color: "#f43f5e" },
          { label: "Sent back to me", value: counts.sent_back, color: "#fbbf24" },
        ]}
      />
    </section>
  );
}
