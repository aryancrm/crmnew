// My KPIs, as the hub shows them (its components/dashboard/MyKpiPanel.jsx; docs/PLAN.md 23): My Own
// KPI (the orders that are theirs) and, for anyone with people under them, My Team KPI; the CEO and
// the Admin see the company's. Sales without VAT against the target with the bar, with VAT and the
// VAT under it, then orders invoiced, new customers, orders raised and held; what waits for
// approval is shown, not counted. Today · Yesterday · Pick a date · This month: a day adds that
// day's sales and the invoices behind them; the KPI cards stay the day's month.
//
// 29 Nov (the MedReps' walk and design): what a day now takes to reach the target, under the
// target ("₱925K a day for 2 days to reach it", the Sales tab's rule on Javed's Home); and on My Own
// KPI every figure opens the rows it counts (its sales, the four tiles, the waiting line, "Others
// entered"), from /api/my/kpi-lists, which counts by the card's own rules; the day's invoices open
// wherever pressed.

import type { KpiFigures, KpiPanel, MyKpiLists, OrderCard } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Target } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { OrderCardItem } from "../orders/board";
import { shortPeso } from "../ceo";
import { EmptyState } from "../no-results";
import { Notice } from "../notice";
import { Dialog, useOpenOnPress } from "../ui";

/** The month's sales incentive on My Own KPI (20 Dec): what the slab reached pays and what the next
 *  needs, by the CEO's slabs on these very sales and target. */
function IncentiveLine({ incentive, running }: { incentive: NonNullable<NonNullable<KpiPanel["own"]>["incentive"]>; running: boolean }) {
  return (
    <div className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">
      <p>
        Incentive{running ? " so far" : ""}: <b className="tabular-nums">{peso(incentive.amount)}</b>
        {incentive.reached !== null ? ` · slab from ${incentive.reached}% of target` : " · no slab reached yet"}
      </p>
      {incentive.next && (
        <p className="mt-0.5 text-emerald-800">
          {running ? "Sell" : "It needed"} <b className="tabular-nums">{peso(incentive.next.salesNeeded)}</b> more to reach {incentive.next.fromPercent}%:{" "}
          <b className="tabular-nums">{peso(incentive.next.amount)}</b>.
        </p>
      )}
    </div>
  );
}

/** Centavos as "₱1,234.56", as the hub prints them. */
const peso = (centavos: number) =>
  `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const int = (n: number) => n.toLocaleString("en-PH");
const manilaDay = (back = 0) =>
  new Date(Date.now() + 8 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Today · Yesterday · Pick a date · This month. `period` is "month" or a day. */
function PeriodPicker({ period, onChange }: { period: string; onChange: (next: string) => void }) {
  const today = manilaDay();
  const yesterday = manilaDay(1);
  const mode = period === "month" ? "month" : period === today ? "today" : period === yesterday ? "yesterday" : "day";
  const button = (key: string, label: string, pick: () => void) => (
    <button
      key={key}
      type="button"
      onClick={pick}
      aria-pressed={mode === key}
      className={`rounded-md px-3.5 py-1.5 text-[13px] transition-colors ${mode === key ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* A soft grey track, the picked one a raised white chip (Aryan, 26 Nov). */}
      <div className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-1">
        {button("today", "Today", () => onChange(today))}
        {button("yesterday", "Yesterday", () => onChange(yesterday))}
        {button("day", "Pick a date", () => onChange(mode === "day" ? period : manilaDay(2)))}
        {button("month", "This month", () => onChange("month"))}
      </div>
      {mode === "day" && (
        <input
          type="date"
          aria-label="Date"
          value={period}
          max={today}
          onChange={(event) => event.target.value && event.target.value <= today && onChange(event.target.value)}
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
        />
      )}
    </div>
  );
}

/** The target as a dotted half circle (after the "Target Range" gauge, Aryan 26 Nov): three rows
 *  of dots, as many lit as the share of the target reached, the percent in the middle. */
function TargetGauge({ percent }: { percent: number | null }) {
  const per = 19;
  const rings = [44, 37, 30];
  const lit = percent === null ? 0 : Math.round((Math.min(percent, 100) / 100) * per);
  const tone = percent === null ? "#cbd5e1" : percent >= 100 ? "#059669" : percent >= 70 ? "#1d9fda" : "#f59e0b";
  return (
    <div className="relative w-[104px] shrink-0">
      <svg viewBox="0 0 100 54" className="w-full" aria-hidden="true">
        {rings.map((r) =>
          Array.from({ length: per }, (_, i) => {
            const angle = Math.PI - (i / (per - 1)) * Math.PI;
            return (
              <circle
                key={`${r}-${i}`}
                cx={50 + r * Math.cos(angle)}
                cy={50 - r * Math.sin(angle)}
                r={r === 44 ? 2.1 : 1.8}
                fill={i < lit ? tone : "#e2e8f0"}
              />
            );
          }),
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-[16px] leading-none font-medium text-slate-900 tabular-nums">{percent === null ? "—" : `${percent}%`}</p>
        <p className="mt-0.5 text-[10px] text-slate-500">{percent === null ? "no target" : "of target"}</p>
      </div>
    </div>
  );
}

const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th"}`;
};

/** The month as a wave of thin bars (Aryan, 26 Nov, after a "Daily Stress" card): one bar a day,
 *  its height that day's sales without VAT; days with sales dark, the rest a short light tick. */
function DailyWave({ daily }: { daily?: number[] }) {
  // An older API (or a month with no days) sends none: no wave then.
  if (!daily?.length) return null;
  const top = Math.max(...daily, 0);
  const best = top > 0 ? daily.indexOf(top) + 1 : null;
  return (
    <div>
      <div
        role="img"
        aria-label={best ? `Sales each day this month; the best day was the ${ordinal(best)}, ${peso(top)}` : "No sales yet this month"}
        className="flex h-10 w-full items-end gap-[3px]"
      >
        {daily.map((sales, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: one bar per day of the month
            key={i}
            title={`Day ${i + 1}: ${peso(sales)}`}
            className={`min-w-0 flex-1 rounded-full ${sales > 0 ? "bg-slate-800" : "bg-slate-300"}`}
            style={{ height: sales > 0 && top > 0 ? `${Math.max(28, (sales / top) * 100)}%` : "22%" }}
          />
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
        <span>1</span>
        <span>{Math.ceil(daily.length / 2)}</span>
        <span>{daily.length}</span>
      </div>
    </div>
  );
}

/** A KPI as a card (Aryan, 26 Nov, after the dashboards he gave; kept short): the title, the sales
 *  in large with VAT beside the words and a pill for the target, the target gauge on the right,
 *  the month's wave, then the four counts as soft tiles in one row. The figures are the same as before; only the look changed. */
/** What a figure of My Own KPI opens (29 Nov): its rows, from /api/my/kpi-lists. */
export type KpiList = "sales" | "invoiced" | "new" | "raised" | "held" | "waiting" | "others";

/** What a day takes to reach the target (29 Nov, the designer's Home): the balance over the days
 *  left in the month, as Sales vs target and Javed's Home count it. Null with no target, or for a
 *  month gone by. */
export function paceWords(k: Pick<KpiFigures, "target" | "sales">, month: string, today: string): { strong: string; rest: string } | null {
  if (!k.target || month !== today.slice(0, 7)) return null;
  const toDo = k.target - k.sales;
  if (toDo <= 0) return { strong: "Target reached", rest: "" };
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const left = Math.max(0, days - Number(today.slice(8, 10)));
  if (!left) return { strong: `${shortPeso(toDo)} to go`, rest: " on the month's last day" };
  return { strong: `${shortPeso(toDo / left)} a day for ${left} day${left === 1 ? "" : "s"}`, rest: " to reach it" };
}
/** `month` names a month gone by ("October"): its card says so, not "this month" (28 Nov, the walk).
 *  `onPick`: each figure opens its rows (My Own KPI, 29 Nov). `pace`: the day's need line. */
export function KpiBlock({
  title,
  sub,
  k,
  extra,
  month,
  onPick,
  pace,
}: {
  title: string;
  sub?: string;
  k: KpiFigures;
  extra?: ReactNode;
  month?: string;
  onPick?: (list: KpiList) => void;
  pace?: { strong: string; rest: string } | null;
}) {
  const pill =
    k.percent === null
      ? { text: `No target set for ${month ?? "this month"}`, tone: "bg-slate-100 text-slate-600" }
      : {
          text: `${k.percent}% of ${peso(k.target ?? 0)} target`,
          tone: k.percent >= 100 ? "bg-emerald-50 text-emerald-700" : k.percent >= 70 ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-800",
        };
  return (
    <div className="flex flex-col rounded-[22px] border border-slate-200/80 bg-[linear-gradient(160deg,#ffffff_0%,#f8fafc_55%,#eef4ff_100%)] p-4">
      <div>
        <p className="text-[15px] font-medium text-slate-900">{title}</p>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      </div>

      {/* The amount and the gauge side by side; the words and the target pill under the amount. */}
      <div className="mt-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          {onPick ? (
            <button
              type="button"
              onClick={() => onPick("sales")}
              title="The invoices behind it"
              className="text-left text-[32px] leading-none font-medium tracking-[-0.03em] text-slate-900 tabular-nums underline-offset-4 hover:underline"
            >
              {peso(k.sales)}
            </button>
          ) : (
            <p className="text-[32px] leading-none font-medium tracking-[-0.03em] text-slate-900 tabular-nums">{peso(k.sales)}</p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            invoiced, without VAT · With VAT {peso(k.withVat)} · VAT {peso(k.vat)}
          </p>
          <span className={`mt-2 inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${pill.tone}`}>{pill.text}</span>
        </div>
        <TargetGauge percent={k.percent} />
      </div>
      {pace && (
        <p className="mt-2.5 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900">
          <Target className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <b className="font-semibold">{pace.strong}</b>
            {pace.rest}
          </span>
        </p>
      )}

      <div className="mt-3">
        <DailyWave daily={k.daily} />
      </div>
      {k.vacantTarget > 0 && <p className="mt-2 text-[11px] text-slate-500">Target includes {peso(k.vacantTarget)} for empty seats</p>}

      {/* The four counts in four colours, square and touching (Aryan, 26 Nov). */}
      <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4">
        {(
          [
            ["Orders invoiced", k.ordersInvoiced, "bg-[#1d9fda] text-white", "text-white/85", "invoiced"],
            ["New customers", k.newCustomers, "bg-[#f5c400] text-[#3b2f00]", "text-[#3b2f00]/80", "new"],
            ["Orders raised", k.ordersRaised, "bg-[#e8505b] text-white", "text-white/85", "raised"],
            ["Orders held", k.ordersHeld, "bg-[#22b378] text-white", "text-white/85", "held"],
          ] as const
        ).map(([label, value, tone, soft, list]) =>
          onPick ? (
            <button
              key={label}
              type="button"
              onClick={() => onPick(list)}
              className={`flex flex-col-reverse px-3 py-2.5 text-left transition-[filter] hover:brightness-95 ${tone}`}
            >
              <dt className={`truncate text-[11px] ${soft}`}>{label}</dt>
              <dd className="text-[18px] leading-tight font-medium tabular-nums">{int(value)}</dd>
            </button>
          ) : (
            <div key={label} className={`flex flex-col-reverse px-3 py-2.5 ${tone}`}>
              <dt className={`truncate text-[11px] ${soft}`}>{label}</dt>
              <dd className="text-[18px] leading-tight font-medium tabular-nums">{int(value)}</dd>
            </div>
          ),
        )}
      </dl>
      {k.waitingOrders > 0 &&
        (onPick ? (
          <button
            type="button"
            onClick={() => onPick("waiting")}
            className="mt-2 rounded-xl bg-sky-50 px-3 py-1.5 text-left text-[11px] text-sky-900 hover:bg-sky-100"
          >
            {int(k.waitingOrders)} order{k.waitingOrders === 1 ? "" : "s"} ({peso(k.waitingSales)}) waiting for approval, not invoiced yet: not
            counted yet <span className="font-semibold underline underline-offset-2">See them</span>
          </button>
        ) : (
          <p className="mt-2 rounded-xl bg-sky-50 px-3 py-1.5 text-[11px] text-sky-900">
            {int(k.waitingOrders)} order{k.waitingOrders === 1 ? "" : "s"} ({peso(k.waitingSales)}) waiting for approval, not invoiced
            yet: not counted yet
          </p>
        ))}
      {extra}
    </div>
  );
}

/** A day's sales as a blue card (after the dashboards' coloured cards): the day in large, the
 *  orders in a pill, and a grid of 36 dots lit for the day's share of the month's sales. */
function DayCard({ label, sales, orders, month, note }: { label: string; sales: number; orders: number; month: number; note: string }) {
  const dots = 36;
  const share = month > 0 ? Math.min(sales / month, 1) : 0;
  const lit = Math.round(share * dots);
  return (
    <div className="on-color flex flex-col rounded-[22px] bg-[linear-gradient(155deg,#1784b5_0%,#1d9fda_45%,#38bdf8_100%)] p-4 text-white">
      <p className="text-[15px] font-medium">{label}</p>
      <p className="mt-0.5 text-xs text-white/75">{note}</p>
      <p className="mt-3 text-[32px] leading-none font-medium tracking-[-0.03em] tabular-nums">{peso(sales)}</p>
      <span className="mt-2 inline-flex w-fit items-center rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-medium ring-1 ring-white/30">
        {int(orders)} order{orders === 1 ? "" : "s"} invoiced
      </span>
      <div className="mt-auto pt-4">
        <div role="img" aria-label={`${Math.round(share * 100)}% of the month's sales`} className="grid grid-cols-12 gap-1">
          {Array.from({ length: dots }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid of dots
            <span key={i} className={`aspect-square rounded-[3px] ${i < lit ? "bg-white" : "bg-white/20"}`} />
          ))}
        </div>
        <p className="mt-2 text-[12px] text-white/85">
          <span className="text-[17px] font-medium text-white tabular-nums">{Math.round(share * 100)}%</span> of the month's sales so far
        </p>
      </div>
    </div>
  );
}

/** The panel. `company` (the CEO's Home) titles the team block as the company's. `month` ("YYYY-MM",
 *  a Home's month gone by) opens it on that month, as This month shows it, instead of today; a new
 *  one given (the Home's month arrows) moves it there, none brings it back to today. */
export function MyKpis({
  company = false,
  month: opened,
  onPeriod,
  pace = false,
  lists = false,
}: {
  company?: boolean;
  month?: string;
  /** Told the day (null for a month) and month picked, so the page's other parts follow one period
   *  (an Rx MedRep's orders, 28 Nov, PLAN 31). */
  onPeriod?: (picked: { day: string | null; month: string }) => void;
  /** My Own KPI says what a day now takes to reach the target (29 Nov). */
  pace?: boolean;
  /** My Own KPI's figures open the rows they count (29 Nov). */
  lists?: boolean;
}) {
  const [listed, setListed] = useState<KpiList | null>(null);
  const [monthPicked, setMonth] = useState(opened ?? manilaDay().slice(0, 7));
  const [period, setPeriod] = useState(opened ? "month" : manilaDay());
  const [openedOn, setOpenedOn] = useState(opened);
  if (opened !== openedOn) {
    setOpenedOn(opened);
    setMonth(opened ?? manilaDay().slice(0, 7));
    setPeriod(opened ? "month" : manilaDay());
  }
  const month = period === "month" ? monthPicked : period.slice(0, 7);
  const told = useRef(onPeriod);
  told.current = onPeriod;
  useEffect(() => {
    told.current?.({ day: period === "month" ? null : period, month });
  }, [period, month]);
  const query = useQuery({
    queryKey: ["kpis", "me", month, period],
    queryFn: () =>
      api<KpiPanel>(`/api/kpis/me?month=${month}${period !== "month" ? `&day=${period}` : ""}`),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const answer = query.data;
  // Someone with a team and nothing of their own this month (no target, no sales, no order: a head
  // as Javed, 27 Nov) sees their team's KPI alone, not an empty "My Own KPI" beside it.
  const ownEmpty = Boolean(
    answer?.team &&
      answer.own &&
      !answer.own.target &&
      !answer.own.sales &&
      !answer.own.ordersRaised &&
      !answer.own.waitingOrders &&
      !answer.own.enteredForOthers &&
      !answer.own.enteredForMe,
  );
  const data = answer && ownEmpty ? { ...answer, own: null, ownDay: null } : answer;
  const today = manilaDay();
  const onDay = period !== "month";
  const dayWord = period === today ? "today" : `on ${dayLabel(period)}`;
  // On a day the two KPI cards still hold the day's month: they say so (28 Nov, the walk: under
  // Today and Yesterday they showed the month's figures with nothing saying it).
  const monthOnly = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
  const cardsMonth = onDay ? (data?.running ? `${monthOnly} so far` : `all of ${monthOnly}`) : null;
  const withMonth = (sub: string) => (cardsMonth ? `${sub} · ${cardsMonth}` : sub);
  // A month gone by by its name on the cards ("No target set for October").
  const gone = data && !data.running ? monthOnly : undefined;
  return (
    <section aria-label="My KPIs" className={`space-y-3 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {company ? "Company KPIs" : "My KPIs"}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <PeriodPicker period={period} onChange={setPeriod} />
          {period === "month" && (
            <>
              <button type="button" aria-label="Month before" onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-md p-1 hover:bg-slate-100">
                <ChevronLeft className="size-4" />
              </button>
              <span className="px-1 font-semibold text-slate-900">
                {monthLabel(month)} · {data?.running ? "so far" : "final"}
              </span>
              <button
                type="button"
                aria-label="Month after"
                disabled={month >= today.slice(0, 7)}
                onClick={() => setMonth(shiftMonth(month, 1))}
                className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <ChevronRight className="size-4" />
              </button>
            </>
          )}
        </div>
      </div>
      {!data ? (
        <p className="text-sm text-slate-500">{query.isError ? "Your KPIs couldn't be read right now." : "Reading your KPIs…"}</p>
      ) : (
        <>
          {/* Two tall cards side by side (Aryan, 26 Nov): My Own KPI and My Team KPI, or, with no team,
              My Own KPI and the day's sales; then the other day cards and the day's invoices. */}
          {(() => {
            const days = (
              [
                ["own", data.ownDay, `My sales ${dayWord}`, data.own?.sales ?? 0],
                ["team", data.teamDay, company ? `The company's sales ${dayWord}` : `My team's sales ${dayWord}`, data.team?.sales ?? 0],
              ] as const
            ).filter(([, figures]) => onDay && figures);
            const dayCard = ([key, figures, label, monthSales]: (typeof days)[number]) => (
              <DayCard
                key={key}
                label={label}
                sales={figures?.sales ?? 0}
                orders={figures?.orders ?? 0}
                month={monthSales}
                note={`without VAT${period === today ? " · so far today" : ""}`}
              />
            );
            const both = Boolean(data.own && data.team);
            return (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  {data.own && (
                    <KpiBlock
                      title="My Own KPI"
                      month={gone}
                      sub={withMonth("orders that are yours")}
                      k={data.own}
                      onPick={lists ? setListed : undefined}
                      pace={pace ? paceWords(data.own, data.month, data.today) : null}
                      extra={
                        data.own.enteredForOthers > 0 || data.own.enteredForMe > 0 || data.own.incentive ? (
                          <div className="mt-3 space-y-1 text-xs text-slate-500">
                            {data.own.incentive && <IncentiveLine incentive={data.own.incentive} running={data.running} />}
                            {data.own.enteredForOthers > 0 && (
                              <p>
                                You also entered <b className="text-slate-900">{peso(data.own.enteredForOthers)}</b> for others (counted on their KPI).
                              </p>
                            )}
                            {data.own.enteredForMe > 0 &&
                              (lists ? (
                                <button type="button" onClick={() => setListed("others")} className="text-left hover:text-slate-800">
                                  Others entered <b className="text-slate-900">{peso(data.own.enteredForMe)}</b> for you (counted here).{" "}
                                  <span className="font-semibold text-emerald-700 underline underline-offset-2">See them</span>
                                </button>
                              ) : (
                                <p>
                                  Others entered <b className="text-slate-900">{peso(data.own.enteredForMe)}</b> for you (counted here).
                                </p>
                              ))}
                          </div>
                        ) : null
                      }
                    />
                  )}
                  {data.team && (
                    <KpiBlock
                      month={gone}
                      title={company ? (data.team.label === "The company" ? "Company KPI" : `KPI · ${data.team.label}`) : data.team.label === "My team" ? "My Team KPI" : `My Team KPI · ${data.team.label}`}
                      sub={withMonth(
                        `${int(data.team.people)} ${data.team.people === 1 ? "person" : "people"} · ${int(data.team.peopleWithTarget)} with a target`,
                      )}
                      k={data.team}
                    />
                  )}
                  {!both && days[0] && dayCard(days[0])}
                </div>
                {both && days.length > 0 && <div className="grid gap-4 md:grid-cols-2">{days.map(dayCard)}</div>}
                {onDay && (data.ownDay || data.teamDay) && (
                  <DayOrders rows={data.dayOrders} names={Boolean(data.team)} />
                )}
              </>
            );
          })()}
        </>
      )}
      {listed && data && <KpiListSheet list={listed} month={data.month} running={data.running} onClose={() => setListed(null)} />}
    </section>
  );
}

const LIST_TITLE: Record<KpiList, string> = {
  sales: "My sales",
  invoiced: "Orders invoiced",
  new: "New customers",
  raised: "Orders raised",
  held: "Orders held",
  waiting: "Waiting for approval",
  others: "Others entered for you",
};
const LIST_WORDS: Record<KpiList, string> = {
  sales: "The invoices behind the sales, without VAT",
  invoiced: "Each invoice of the month, without VAT",
  new: "Customers whose first order with us was invoiced this month",
  raised: "Orders placed in the month (not cancelled), here and in the old system",
  held: "Orders put on hold or flagged in the month",
  waiting: "Placed, waiting for Management's approval: not invoiced, not counted yet",
  others: "Invoices of orders someone else typed for you: counted on your KPI",
};

/** The rows a figure of My Own KPI counts (29 Nov): each opens its order. */
function KpiListSheet({ list, month, running, onClose }: { list: KpiList; month: string; running: boolean; onClose: () => void }) {
  const query = useQuery({ queryKey: ["kpis", "lists", month], queryFn: () => api<MyKpiLists>(`/api/my/kpi-lists?month=${month}`), staleTime: 60_000 });
  const open = useOpenOnPress();
  const data = query.data;
  type Row = { key: string; orderId: number | null; name: string; line: string; amount: number; tag?: string | null };
  const rowsOf = (lists: MyKpiLists): Row[] => {
    const invoice = (one: MyKpiLists["invoices"][number]): Row => ({
      key: `${one.source}-${one.invoice}-${one.code}`,
      orderId: one.orderId,
      name: one.customer || "—",
      line: [one.code !== one.invoice ? one.code : null, one.invoice, dayLabel(one.day), one.raisedBy ? `typed by ${one.raisedBy}` : null].filter(Boolean).join(" · "),
      amount: one.sales,
    });
    if (list === "sales" || list === "invoiced") return lists.invoices.map(invoice);
    if (list === "others") return lists.invoices.filter((one) => one.raisedBy).map(invoice);
    if (list === "new") {
      // Each new customer once, with the invoice that made them new.
      const seen = new Set<number | null>();
      return lists.invoices
        .filter((one) => one.newCustomer && !seen.has(one.customerId) && seen.add(one.customerId))
        .map(invoice);
    }
    if (list === "raised")
      return lists.raised.map((one) => ({
        key: `${one.source}-${one.code}`,
        orderId: one.orderId,
        name: one.customer || "—",
        line: [one.code, dayLabel(one.day), one.source === "zoho" ? "Old system" : null].filter(Boolean).join(" · "),
        amount: one.total,
        tag: one.status,
      }));
    const plain = (one: MyKpiLists["held"][number]): Row => ({
      key: String(one.orderId),
      orderId: one.orderId,
      name: one.customer,
      line: [one.code, dayLabel(one.day)].join(" · "),
      amount: one.total,
      tag: one.status,
    });
    return list === "held" ? lists.held.map(plain) : lists.waiting.map((one) => ({ ...plain(one), amount: one.sales }));
  };
  const found = data ? rowsOf(data) : [];
  const total = found.reduce((sum, one) => sum + one.amount, 0);
  const monthWord = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <Dialog title={`${LIST_TITLE[list]} · ${monthWord}${running ? " so far" : ""}`} sub={LIST_WORDS[list]} onClose={onClose}>
      {!data ? (
        <p className="text-[13px] text-slate-500">{query.isError ? "These couldn't be read." : "Reading…"}</p>
      ) : found.length === 0 ? (
        <EmptyState title="None this month.">The rows this figure counts show here.</EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {found.map((one) => (
              <li
                key={one.key}
                onClick={one.orderId ? open(`/orders/${one.orderId}`) : undefined}
                className={`flex items-center gap-3 px-3 py-2 ${one.orderId ? "cursor-pointer hover:bg-slate-50" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  {one.orderId ? (
                    <Link to={`/orders/${one.orderId}`} className="block text-sm font-semibold break-words text-slate-900 hover:underline">
                      {one.name}
                    </Link>
                  ) : (
                    <span className="block text-sm font-semibold break-words text-slate-900">{one.name}</span>
                  )}
                  <span className="block text-[11.5px] text-slate-500">{one.line}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums">{peso(one.amount)}</span>
                  {one.tag && <span className="block text-[11px] text-slate-500">{one.tag}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between text-[12.5px] text-slate-600">
            <span>
              {int(found.length)} {list === "new" ? (found.length === 1 ? "customer" : "customers") : found.length === 1 ? "row" : "rows"}
            </span>
            <span className="font-semibold tabular-nums">{peso(total)}</span>
          </p>
        </>
      )}
    </Dialog>
  );
}

/** The invoices of the day as the order boxes the boards show (2 Dec, Aryan: "our box look here, on
 *  every Home", in place of a one-line table), each with its invoice and its amount without VAT
 *  under it; the first six, then See more, twelve at a time (Aryan, 20 Nov: a busy day's list ran far down the CEO's
 *  Home). An invoice with no order of ours (Zoho's) keeps a small box of its own. */
const DAY_ROWS = 6;
/** See more opens this many more at a time (2 Dec: a day of 70 opened at once, slow, and past what
 *  one ask brings back as boxes). */
const DAY_MORE = 12;
function DayOrders({ rows: all, names }: { rows: KpiPanel["dayOrders"]; names: boolean }) {
  const [shown, setShown] = useState(DAY_ROWS);
  const rows = all.slice(0, shown);
  const ids = rows.map((row) => row.orderId).filter((id): id is number => Boolean(id));
  const cards = useQuery({
    queryKey: ["orders", "cards", ids.join(",")],
    queryFn: () => api<{ cards: OrderCard[] }>(`/api/orders/cards?ids=${ids.join(",")}`),
    enabled: ids.length > 0,
    staleTime: 30_000,
  });
  const cardOf = (id: number | null) => (id ? cards.data?.cards.find((card) => card.id === id) : undefined);
  if (!rows.length)
    return (
      <div className="rounded-md border border-slate-200 bg-white">
        <EmptyState title="No invoiced orders on this day">
          An order shows here once Management approves it and its invoice is made.
        </EmptyState>
      </div>
    );
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => {
          const card = cardOf(row.orderId);
          const under = (
            <p className="mt-1 flex items-center justify-between gap-2 px-1 text-[11.5px] text-slate-500">
              <span className="truncate">Invoice {row.invoice}</span>
              <span className="shrink-0 font-semibold text-slate-700 tabular-nums">{peso(row.sales)} without VAT</span>
            </p>
          );
          if (card)
            return (
              <div key={`${row.code}-${row.invoice}`} className="flex min-w-0 flex-col">
                <OrderCardItem card={card} showRep={names} manage={false} busy={false} onApprove={() => {}} onResume={() => {}} onAsk={() => {}} />
                {under}
              </div>
            );
          const body = (
            <>
              <span className="block truncate text-[15px] font-semibold text-slate-900">{row.customer || "—"}</span>
              <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">
                {[row.code, names ? row.person : null].filter(Boolean).join(" · ")}
              </span>
            </>
          );
          const box = "block rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm";
          return (
            <div key={`${row.code}-${row.invoice}`} className="flex min-w-0 flex-col">
              {row.orderId ? (
                <Link to={`/orders/${row.orderId}`} className={`${box} hover:border-emerald-300 hover:shadow-md`}>
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
              {under}
            </div>
          );
        })}
      </div>
      {all.length > DAY_ROWS && (
        <button
          type="button"
          onClick={() => setShown((now) => (now >= all.length ? DAY_ROWS : now + DAY_MORE))}
          className="mt-3 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-center text-xs font-semibold text-brand hover:bg-slate-50"
        >
          {shown >= all.length ? "Show fewer" : `See more (${all.length - shown} more)`}
        </button>
      )}
    </div>
  );
}
