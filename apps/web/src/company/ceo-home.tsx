// The CEO Home (docs/PLAN.md 40, rebuilt 7 Dec on Aryan's words: "who is where is so big on top; my
// data is scattered; I can't tell what matters most; who bought the most is far down, small; the
// whole chain, who is whose head and whose MedRep brought how many orders from where, is not there;
// hospitals, doctors, orders, stock and where it is need a proper section"). Top to bottom:
//  1. the greeting, the days, and a row of jumps to each part;
//  2. four figures: sold against target, collected, what customers owe, the open orders;
//  3. who bought most, who sold most, what sold most;
//  4. the sales chain: business and head, channel, team and team lead, each person, their customers;
//  5. hospitals, doctors, orders, stock and where it is;
//  6. the money and the orders in detail (with what we owe), the KPIs, the desks, the days;
//  7. what needs the CEO, small, low on the page (7 Dec: "throw it down, it takes the space oddly");
//  8. the people: where the field people are today, who is in, the departments.
// What shows twice was cut the same day ("check the repeats, look at every section again"): the
// channels against their targets (the Sales card has them), the customers by kind and the orders by
// step (the cards above and Orders right now have them), the second "who came in" card.
// Nothing the old Home held is gone: it is lower down, inside a part, or one press away.

import type { PlaceHolders } from "@2mg/api/types";
import { PeopleTodayCard } from "../field/people-today-card";
import { took } from "../desk/speed";
import type { CeoAlert, CeoHome as Data, MoneySummary, OwedGlance, PaceTone } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Hourglass,
  Landmark,
  PackageX,
  TrendingDown,
  Undo2,
  UserPlus,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { collectedChange, counted, exactPeso, monthShort, shortPeso } from "../ceo";
import { receivedRead } from "../finance/received";
import {
  ChannelSalesCard,
  CollectedCard,
  OrdersNowCard,
  OwedCard,
  PlacedToDeliveredCard,
  SpeedCards,
  useBoard,
  useSpeed,
} from "../team/glance";
import { RangePicker } from "../team/range";
import { PageState } from "../ui";
import { CompanySections, SalesChain, SectionTitle, TopThree } from "./chain";
import { CompanyGlance } from "./glance";
import { KpiCard } from "./kpi-card";
import { reportHref } from "./report-maker";
import { MyKpis } from "../kpis/my-kpis";
import { greeting, todayWords } from "../home/home";

type Icon = React.ComponentType<{ className?: string }>;
const num = (n: number) => n.toLocaleString("en-PH");
/** A white card with a hairline border, flat. */
const CARD = "rounded-xl border border-slate-200 bg-white";

/** How long each desk takes, and placed to delivered (the cards of Speed). */
function Desks() {
  const speed = useSpeed();
  if (!speed.data) return null;
  return (
    <section aria-labelledby="desks-title" id="desks" className="scroll-mt-28 space-y-3">
      <SectionTitle id="desks-title" title="The desks and delivery" sub="How long an order waits at each desk, and from placed to delivered." />
      <SpeedCards report={speed.data} />
      <PlacedToDeliveredCard report={speed.data} />
    </section>
  );
}

/** What we owe: suppliers' bills, what Zoho Books had us owing before, refunds, what is ordered
 *  and not in yet. Beside the money that came in and what customers owe us. */
function WeOwe({ money }: { money: Data["money"] }) {
  return (
    <MoneySide
      title="We owe"
      tone="out"
      total={money.refundsOwed + money.billsValue + (money.openingPayables?.amount ?? 0)}
      rows={[
        {
          label: `Supplier bills unpaid (${num(money.billsOpen)})`,
          value: money.billsValue,
          to: "/books/bills?view=unpaid",
        },
        // What Zoho Books had us owing suppliers before its bills, apart from the bills (29 Nov:
        // "Supplier bills unpaid (0) ₱1.6M" opened an empty list): the suppliers, most owed first.
        ...(money.openingPayables && money.openingPayables.amount > 0
          ? [
              {
                label: `Owed to suppliers from before (${num(money.openingPayables.suppliers)})`,
                value: money.openingPayables.amount,
                to: "/books/vendors?sort=payables&dir=desc",
                note: "Opening balances (old system)",
              },
            ]
          : []),
        {
          label: "Refunds to customers",
          value: money.refundsOwed,
          to: "/refunds",
          bad: money.refundsOwed > 0,
        },
        {
          label: `Ordered from suppliers, not received (${money.purchasesOpen})`,
          value: money.purchasesValue,
          to: "/books/purchaseorders",
          note: "Billed when it comes in",
        },
      ]}
    />
  );
}

/** The parts of Home, each a press away (7 Dec: "I can't tell what is where"). */
const JUMPS: [id: string, label: string][] = [
  ["top", "Who bought and sold most"],
  ["chain", "The sales chain"],
  ["sections", "Hospitals, doctors, orders, stock"],
  ["money", "Money and orders"],
  ["kpi-part", "KPIs and profit"],
  ["desks", "Desks and delivery"],
  ["trends", "Days and enquiries"],
  ["needs", "Needs you"],
  ["people", "People today"],
];
function Jumps({ needs }: { needs: number }) {
  return (
    <nav aria-label="On this page" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {JUMPS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => document.getElementById(id)?.scrollIntoView({ block: "start" })}
          className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
        >
          {label}
          {id === "needs" && needs > 0 && <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10.5px] font-bold text-white tabular-nums">{needs}</span>}
        </button>
      ))}
    </nav>
  );
}

/** One of the four figures on top: its name, the figure large, a line under it; opens its page. */
function Figure({ label, to, value, title, tone = "text-slate-900", children }: { label: string; to: string; value: string; title?: string; tone?: string; children?: ReactNode }) {
  return (
    <Link to={to} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-emerald-300 sm:p-5">
      <span className="text-[12.5px] font-medium text-slate-500">{label}</span>
      <span title={title} className={`mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums ${tone}`}>
        {value}
      </span>
      <span className="mt-auto pt-1.5 text-xs leading-snug text-slate-500">{children}</span>
    </Link>
  );
}

/** What customers owe, small: the "Customers owe us" card's own figure (one read, one number). */
function OwedFigure() {
  const data = useQuery({ queryKey: ["finance", "owed", "glance"], queryFn: () => api<OwedGlance>("/api/finance/owed/glance") }).data;
  return (
    <Figure label="Customers owe us" to="/owed" value={data ? shortPeso(data.totals.owed) : "…"} title={data ? exactPeso(data.totals.owed) : undefined}>
      {data ? (
        <span className={data.totals.overdue ? "font-semibold text-rose-600" : ""}>
          {data.totals.overdue ? `${shortPeso(data.totals.overdue)} past due` : "Nothing past due"} · {counted(data.totals.customers, "customer")}
        </span>
      ) : null}
    </Figure>
  );
}

/** The open orders, small: the count of "Orders right now" below, opening the same list. */
function OpenOrdersFigure({ waiting, stuck }: { waiting: number; stuck: number }) {
  const board = useBoard().data;
  return (
    <Figure label="Orders open right now" to="/orders?stage=open" value={board ? num(board.totals.waiting + board.totals.stopped) : "…"}>
      <span className={stuck ? "font-semibold text-rose-600" : ""}>
        {[waiting ? `${num(waiting)} waiting for a decision` : "None waiting for a decision", stuck ? `${num(stuck)} stuck over 2 days` : null].filter(Boolean).join(" · ")}
      </span>
    </Figure>
  );
}

/** Orders waiting, open: how many and at which desk, the donut of where they stand. */
function OrdersBox({ line, stuck }: { line: string; stuck: boolean }) {
  const board = useBoard();
  if (!board.data) return null;
  const now = (name: string, steps: string[]) => reportHref({ source: "orders", range: "all", filters: [{ field: "status", op: "in", value: steps }] }, `Orders now: ${name}`);
  return (
    <OrdersNowCard
      board={board.data}
      title="Orders right now"
      // The open orders it counts, as Javed's box opens them (29 Nov: it opened Management's queue,
      // 4 of the 16).
      to="/orders?stage=open"
      // Each count of the ring opens the orders it counts, as a list (7 Dec: the month's orders by
      // step, a second list of the same, left Home; the counts here open their lists instead).
      desks={{
        management: now("At Management", ["pending_approval"]),
        finance: now("With Finance", ["finance_check", "ready_for_invoice"]),
        dispatch: now("Packing", ["ready_for_dispatch", "packing"]),
        road: now("On the road", ["shipped"]),
        held: now("On hold", ["on_hold", "exception"]),
        sentBack: reportHref({ source: "orders", range: "all", filters: [{ field: "sentBack", op: "yes" }] }, "Orders now: Sent back"),
      }}
      head={
        <>
          <div className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {num(board.data.totals.waiting + board.data.totals.stopped)}{" "}
            <span className="text-sm font-normal text-slate-500">open</span>
          </div>
          <div className={`text-xs ${stuck ? "text-rose-600" : "text-slate-500"}`}>{line}</div>
        </>
      }
    />
  );
}

/** One side of the money: its total large, then each part with where to look at it. */
function MoneySide({
  title,
  tone,
  total,
  rows,
}: {
  title: string;
  tone: "in" | "out";
  total: number;
  rows: {
    label: string;
    value: number;
    to: string;
    note?: string;
    bad?: boolean;
    good?: boolean;
  }[];
}) {
  return (
    <div className={`${CARD} min-w-0 flex-1 p-4 sm:p-5`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <span
          className={`text-2xl font-semibold tracking-tight tabular-nums ${tone === "in" ? "text-emerald-700" : "text-slate-900"}`}
          title={exactPeso(total)}
        >
          {shortPeso(total)}
        </span>
      </div>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.label}>
            <Link
              to={row.to}
              className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-[13px] text-slate-700">{row.label}</span>
                {row.note && <span className="block text-[11px] text-slate-400">{row.note}</span>}
              </span>
              <span
                className={`shrink-0 text-sm font-semibold tabular-nums ${row.bad && row.value > 0 ? "text-rose-600" : row.good ? "text-emerald-700" : "text-slate-900"}`}
                title={exactPeso(row.value)}
              >
                {shortPeso(row.value)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const BAR: Record<PaceTone, string> = {
  on: "bg-emerald-500",
  behind: "bg-amber-400",
  far: "bg-rose-500",
  none: "bg-slate-300",
};
const PCT: Record<PaceTone, string> = {
  on: "text-emerald-700",
  behind: "text-amber-700",
  far: "text-rose-600",
  none: "text-slate-400",
};

/** A thin bar of sold against the target, the month's pace marked. */
export function PaceBar({
  pct,
  pace,
  tone,
}: {
  pct: number | null;
  pace: number | null;
  tone: PaceTone;
}) {
  const fill = Math.min(100, Math.max(0, pct ?? 0));
  return (
    <span className="relative block h-1.5 rounded-full bg-slate-100">
      <span
        className={`absolute inset-y-0 left-0 rounded-full ${BAR[tone]}`}
        style={{ width: `${fill}%` }}
      />
      {pace !== null && pace > 0 && pace < 1 && (
        <span
          aria-hidden
          className="absolute -top-1 h-3.5 w-0.5 rounded bg-slate-500"
          style={{ left: `${pace * 100}%` }}
        />
      )}
    </span>
  );
}
export { PCT as PACE_TEXT };

const FIGURE = {
  plain: "text-base font-semibold text-slate-900 sm:text-lg",
  bad: "text-base font-semibold text-rose-600 sm:text-lg",
  warn: "text-base font-semibold text-amber-700 sm:text-lg",
  quiet: "text-sm text-slate-400",
} as const;

/** One of the company's eight summaries: icon, name, a grey line, one figure; opens its app. */
function _Summary({
  to,
  icon: SummaryIcon,
  tint,
  name,
  line,
  figure,
  figureTone = "plain",
  title,
}: {
  to: string;
  icon: Icon;
  tint: string;
  name: string;
  line: ReactNode;
  figure: ReactNode;
  figureTone?: keyof typeof FIGURE;
  title?: string;
}) {
  return (
    <Link
      to={to}
      className={`${CARD} flex min-w-0 flex-col p-4 transition-colors hover:border-slate-300`}
    >
      <span className={`grid size-9 place-items-center rounded-lg ${tint}`}>
        <SummaryIcon className="size-[18px]" />
      </span>
      <span className="mt-3 text-sm font-semibold text-slate-900">{name}</span>
      <span className="mt-0.5 text-xs leading-snug text-slate-500">{line}</span>
      <span
        title={title}
        className={`mt-auto pt-2 leading-snug tabular-nums ${FIGURE[figureTone]}`}
      >
        {figure}
      </span>
    </Link>
  );
}

const ALERT_ICONS: Record<CeoAlert["kind"], Icon> = {
  channel: TrendingDown,
  orders: Hourglass,
  money: Landmark,
  stock: PackageX,
  refunds: Undo2,
  customers: UserPlus,
};

export function CeoHomePage() {
  const me = useMe().data;
  // The businesses, for People today's tabs (the CEO reads who holds the places).
  const holders = useQuery({ queryKey: ["places", "holders"], queryFn: () => api<PlaceHolders>("/api/places/holders") });
  const [params] = useSearchParams();
  const asked = params.get("month") ?? "";
  // Any days picked (Today, This week, from–to); none picked = this month.
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const query = useQuery({
    queryKey: ["ceo", "home", asked, from, to],
    queryFn: () =>
      api<Data>(`/api/ceo/home?month=${asked}${from && to ? `&from=${from}&to=${to}` : ""}`),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const board = useBoard();
  const data = query.data;
  if (!data || !me) return <PageState query={query} what="the company's figures" />;
  const { sales, money, orders, stock } = data;
  const pacePct = Math.round(data.pace * 100);
  const collected = collectedChange(sales.collected, sales.collectedBefore);
  const waiting = orders.awaiting + orders.finance;
  const inMonth = data.range
    ? data.range.label
    : data.running
      ? "this month"
      : `in ${monthShort(data.month)}`;

  return (
    <div
      className={`mx-auto w-full max-w-screen-2xl space-y-6 md:space-y-8 ${query.isPlaceholderData ? "opacity-60" : ""}`}
    >
      {/* 1. Greeting and the month */}
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">{todayWords()}</p>
          <h1 className="mt-1 text-[22px] sm:text-[24px] leading-tight font-semibold tracking-tight text-slate-900">
            {greeting()}, {me.name.split(" ")[0]}
          </h1>
        </div>
        <div className="w-full lg:w-auto">
          <RangePicker />
        </div>
      </header>

      <Jumps needs={data.alerts.length} />

      {/* 2. The four figures, small: each opens its page; the same four, open, are under "Money and
          orders in detail" below. */}
      <section aria-label="The four figures" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Figure
          label={data.range ? `Sold · ${data.range.label}` : data.running ? "Sold this month" : `Sold in ${monthShort(data.month)}`}
          to="/sales-performance"
          value={shortPeso(sales.achieved)}
          title={exactPeso(sales.achieved)}
        >
          {sales.pct !== null && sales.target !== null ? (
            <>
              <span className="mb-1.5 block">
                <PaceBar pct={sales.pct} pace={data.running ? data.pace : null} tone={sales.tone === "far" ? "behind" : sales.tone} />
              </span>
              <span className={sales.tone === "on" ? "text-emerald-700" : "text-amber-700"}>
                {Math.round(sales.pct)}% of {shortPeso(sales.target)}
                {data.running && ` · pace ${pacePct}%`}
              </span>
            </>
          ) : (
            "No target set · without VAT"
          )}
        </Figure>
        <Figure label="Collected" to={receivedRead({ month: data.month, range: data.range ?? null }).page} value={shortPeso(sales.collected)} title={exactPeso(sales.collected)} tone="text-emerald-700">
          <span className={collected?.tone === "up" ? "text-emerald-700" : collected?.tone === "down" ? "text-rose-600" : ""}>{collected ? collected.text : inMonth}</span>
        </Figure>
        <OwedFigure />
        <OpenOrdersFigure waiting={waiting} stuck={orders.stuck} />
      </section>

      {/* 3 to 5. The most useful first (7 Dec): who bought and sold most, the chain, the sections. */}
      {board.data ? (
        <>
          <TopThree board={board.data} people />
          <SalesChain board={board.data} />
          <CompanySections board={board.data} stock={stock} maker />
        </>
      ) : (
        <PageState query={board} what="the teams' figures" />
      )}

      {/* 6. The four figures, open: each holds what clicking it leads to (Aryan, 19 Nov). Two rows
          that stand level (7 Dec: "it looks good, align it"): the channels beside what came in and
          what we owe, then who owes us beside the open orders. */}
      <section aria-labelledby="money-title" id="money" className="scroll-mt-28 space-y-3">
        <SectionTitle id="money-title" title="Money and orders in detail" sub="Sales by channel, what came in and what we owe, who owes us, and where the open orders stand." />
        <div className="grid gap-3 lg:grid-cols-2">
        <ChannelSalesCard
          all
          channels={sales.channels}
          label={inMonth}
          title={
            data.range
              ? `Sales · ${data.range.label}`
              : data.running
                ? "Sales this month"
                : `Sales in ${monthShort(data.month)}`
          }
          head={
            <>
              <div
                className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums"
                title={exactPeso(sales.achieved)}
              >
                {shortPeso(sales.achieved)}
              </div>
              {sales.pct !== null && sales.target !== null ? (
                <>
                  <div className="mt-2">
                    <PaceBar
                      pct={sales.pct}
                      pace={data.running ? data.pace : null}
                      tone={sales.tone === "far" ? "behind" : sales.tone}
                    />
                  </div>
                  <div
                    className={`mt-1.5 text-xs ${sales.tone === "on" ? "text-emerald-700" : "text-amber-700"}`}
                  >
                    {Math.round(sales.pct)}% of {shortPeso(sales.target)}
                    {data.running && ` · pace ${pacePct}%`}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500">No target set</div>
              )}
            </>
          }
        />
        <div className="flex min-w-0 flex-col gap-3">
        <CollectedCard
          // The days picked rule the whole card, its head and its list alike (29 Nov, R6).
          days={{ month: data.month, range: data.range ?? null }}
          head={
            <>
              <div
                className="text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums"
                title={exactPeso(sales.collected)}
              >
                {shortPeso(sales.collected)}
              </div>
              <div
                className={`text-xs ${collected?.tone === "up" ? "text-emerald-700" : collected?.tone === "down" ? "text-rose-600" : "text-slate-500"}`}
              >
                {collected ? collected.text : inMonth}
              </div>
            </>
          }
        />
        <WeOwe money={money} />
        </div>
        <OwedCard apart={{ awaitingCheck: money.awaitingCheck }} />
        <OrdersBox
          line={[
            waiting ? `${num(waiting)} waiting for a decision` : "Nothing waiting for a decision",
            // In office hours, in Speed's and Javed's words ("3h 7m", 29 Nov: it said "3h 07m").
            // Under a minute of office time is "<1m", as Speed and Management's Home say it (29 Nov, the
            // re-check: it fell back to the plain clock's "20h" every evening, weekend and holiday);
            // the plain hours only when the office-hours figure is missing.
            orders.oldestMinutes != null
              ? `oldest ${took(orders.oldestMinutes)} in office hours`
              : orders.oldestHours != null
                ? `oldest ${orders.oldestHours}h`
                : null,
            orders.stuck ? `${num(orders.stuck)} stuck over 2 days` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          stuck={Boolean(orders.stuck)}
        />
        </div>
      </section>

      {/* The hub's KPI for the company (sales without VAT against the target, the counts, a day),
          the month's profit and how fast customers pay, and every scorecard (PLAN 23). */}
      <section aria-label="KPIs and profit" id="kpi-part" className="scroll-mt-28 space-y-3">
        {/* Its own heading ("Company KPIs", with the day's tabs) is the part's title. */}
        <MyKpis company />
        <ProfitStrip />
        <KpiCard month={data.range ? "" : asked} />
      </section>

      <Desks />

      {/* The month day by day and the Online desk's enquiries. */}
      <CompanyGlance part="trends" />

      {/* 7. What needs the CEO: small tiles, low on the page; the count is on its jump at the top. */}
      <section aria-labelledby="needs-you" id="needs" className="scroll-mt-28 space-y-3">
        <SectionTitle id="needs-you" title={data.alerts.length ? `Needs you · ${data.alerts.length}` : "Needs you"} sub="What is behind, waiting or late. Each opens where to act on it." />
        {data.alerts.length === 0 ? (
          <p className={`${CARD} px-4 py-4 text-[13px] text-slate-500`}>Nothing needs you right now.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {data.alerts.map((alert) => {
              const AlertIcon = ALERT_ICONS[alert.kind];
              return (
                <li key={`${alert.kind}:${alert.text}`}>
                  <Link to={alert.href} className={`${CARD} flex h-full items-center gap-3 px-3 py-2.5 hover:border-emerald-300`}>
                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${alert.tone === "bad" ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-700"}`}>
                      <AlertIcon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-snug font-medium text-slate-900">{alert.text}</span>
                      {alert.note && <span className="block text-[11.5px] text-slate-500">{alert.note}</span>}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-slate-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 8. The people, together at the foot (7 Dec: "who is where" was the first thing on Home, 900
          pixels of it): each business's field people on the map with their visits today (Aryan, 1 Dec),
          then who is in today by department, the desks and the week (the second "At work today" card
          said the same counts again and left Home; its names are behind "Who's working"). */}
      <section aria-labelledby="people-title" id="people" className="scroll-mt-28 space-y-3">
        <SectionTitle id="people-title" title="People today" sub="Where the field people are, who is in, and the departments." />
        {holders.data && <PeopleTodayCard businesses={holders.data.businesses} />}
        <CompanyGlance part="people" />
      </section>
    </div>
  );
}

/** Gross profit and margin this month on the CRM's orders whose goods have left (their batches'
 *  cost), and the company's days of sales owed; each opens its report in the books. */
function ProfitStrip() {
  const query = useQuery({
    queryKey: ["books", "money-summary"],
    queryFn: () => api<MoneySummary>("/api/books/reports/money-summary"),
    staleTime: 60_000,
  });
  // What is owed is the "Customers owe us" card's own figure (the same read, so one number): not cash
  // on delivery before delivery, not advance pay before Finance's check (29 Nov, the 15 Nov rule; it
  // said "₱78.2K owed" beside the card's ₱52.1K).
  const owedNow = useQuery({
    queryKey: ["finance", "owed", "glance"],
    queryFn: () => api<OwedGlance>("/api/finance/owed/glance"),
  }).data;
  const data = query.data;
  if (!data || !owedNow) return null;
  const owed = owedNow.totals.owed;
  const dso = data.billed90 ? Math.round((owed / data.billed90) * 90) : null;
  const tile = (to: string, label: string, value: string, line: string, tone = "text-slate-900") => (
    <Link to={to} className={`${CARD} block min-w-0 px-4 py-3 hover:border-emerald-300`}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`text-2xl font-semibold tracking-tight tabular-nums ${tone}`}>{value}</div>
      <div className="truncate text-xs text-slate-500">{line}</div>
    </Link>
  );
  const { profit } = data;
  return (
    <section aria-label="Profit and how fast customers pay" className="grid gap-3 sm:grid-cols-3">
      {tile(
        "/books/reports/gross-profit",
        "Gross profit this month",
        shortPeso(profit.profit),
        profit.revenue ? `on ${shortPeso(profit.revenue)} sold (less VAT) · CRM orders out` : "No CRM order's goods out yet this month",
        profit.profit < 0 ? "text-rose-700" : "text-emerald-700",
      )}
      {tile(
        "/books/reports/gross-profit?by=channel",
        "Gross margin",
        profit.margin === null ? "—" : `${profit.margin}%`,
        data.notOut.invoices ? `${data.notOut.invoices} billed, goods not out yet` : "sales less the batches' cost",
      )}
      {tile(
        "/owed",
        "Days customers take to pay (DSO)",
        dso === null ? "—" : `${dso} ${dso === 1 ? "day" : "days"}`,
        `${shortPeso(owed)} owed against ${shortPeso(data.billed90)} billed in 90 days`,
        dso !== null && dso > 60 ? "text-amber-700" : "text-slate-900",
      )}
    </section>
  );
}
