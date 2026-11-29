// Javed's Home: the head of the Prescription business (the Country Mentor), as the designer drew it
// on 28 Nov (Aryan: "I want visible results, no compromise"). On top, "Needs you today": four
// boxes, each what waits for him now and each opening its list (the orders open now, the HQs far
// behind their target, the field today, the enquiries waiting for a reply); "Stopped now" under
// them when an order is on hold or sent back. Then his business's five numbers, and the team, as
// tabs: each tab holds the cards its number is about, and lives in the address (?tab=), so the month
// arrows and a page's way back keep it. The same data and pages as before: nothing removed, no
// figure changed, every card a press away. Every other lead's and head's Home is team.tsx's, as it was.

import type { TeamToday } from "@2mg/api/mr";
import type {
  Collections,
  FieldReport,
  Me,
  OrderWays,
  RxBusiness,
  SalesVsTarget,
  TeamBoard,
  TeamDoctorsMonth,
  TeamOnlineMonth,
  TeamSales,
  TeamScores,
} from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarCheck,
  ChartColumn,
  CircleCheck,
  ClipboardList,
  HandCoins,
  type LucideIcon,
  MapPin,
  MessageCircle,
  Stethoscope,
  Target,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, monthName, shortPeso } from "../ceo";
import { took } from "../desk/speed";
import type { Node } from "../company/sales-tree";
import { MyKpis } from "../kpis/my-kpis";
import { CARD, count, dayLabel, peso, useOpenOnPress } from "../ui";
import { Donut } from "./charts";
import { TeamDrill } from "./drill";
import { DeskTimesCard } from "./glance";
import {
  DoctorsCard,
  FieldMonthCard,
  LettersCard,
  MonthsCard,
  ONLINE_DESK_PAGE,
  OnlineEnquiries,
  type OnlineShow,
  onlineShowOf,
  RefillsCard,
} from "./health";
import { useHqNames } from "./hq-name";
import { AtRisk, atRiskRows, Money, Questions } from "./mentor";
import { TONE, toneOf } from "./pace";
import { OrdersByPerson, OrderWaysCard, useWays } from "./ways-card";

/** Where My KPIs sits on this Home. Aryan's choice, 28 Nov: "Needs you today" first, at the very
 *  top, and My KPIs the first card of the Sales tab, as the design has it. "top" puts My KPIs back
 *  above the boxes, whichever tab is open (his ask of the morning of 28 Nov, PLAN 274). */
export const MY_KPIS_AT = "sales-tab" as "sales-tab" | "top";

// ------------------------------------------------------------------ the pure parts (tested)

export const HOME_TABS = ["sales", "doctors", "field", "online", "money", "team"] as const;
export type HomeTab = (typeof HOME_TABS)[number];

/** The tab an address asks for (`?tab=`); Sales when it asks for none we have. */
export const tabOf = (asked: string | null): HomeTab => HOME_TABS.find((one) => one === asked) ?? "sales";

/** The Home's address for a month and a tab: "/?month=2026-10&tab=team". This month (no month) and
 *  the Sales tab are the Home's own, so neither is written: "/" is this month's Sales. */
export function homeAddress(pathname: string, month: string | null, tab: string | null): string {
  const next = new URLSearchParams();
  if (month) next.set("month", month);
  if (tab && tab !== "sales" && (HOME_TABS as readonly string[]).includes(tab)) next.set("tab", tab);
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** A month's first and last day ("2026-11": the 1st to the 30th), as the team board is read. */
export function monthDays(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** "at Management, packing or on the road". */
export const listWords = (words: string[]) =>
  words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;

/** Each desk's open orders as the board counts them now, the colour its part of the ring has on
 *  every Home, and the orders it opens on Business orders (28 Nov: each desk's count opens its own). */
export const DESKS: { key: keyof TeamBoard["stagesNow"]; label: string; colour: string; to: string; none: string; stopped: boolean }[] = [
  { key: "management", label: "At Management", colour: "#8b5cf6", to: "/orders?stage=management", none: "at Management", stopped: false },
  { key: "finance", label: "With Finance", colour: "#f59e0b", to: "/orders?stage=finance", none: "with Finance", stopped: false },
  {
    key: "dispatch",
    label: "Packing",
    colour: "#0ea5e9",
    to: "/orders?stage=dispatch&statuses=ready_for_dispatch,packing&show=Packing",
    none: "packing",
    stopped: false,
  },
  { key: "road", label: "On the road", colour: "#14b8a6", to: "/orders?stage=dispatch&statuses=shipped&show=On+the+road", none: "on the road", stopped: false },
  { key: "held", label: "On hold", colour: "#f43f5e", to: "/orders?stage=held", none: "on hold", stopped: true },
  { key: "sentBack", label: "Sent back", colour: "#fbbf24", to: "/orders?stage=sent_back", none: "sent back", stopped: true },
];

/** The team's orders in the CEO Home's kind of line (Aryan, 28 Nov, PLAN 274): how many wait for a
 *  decision (at Management or Finance), how long the oldest open order (at a desk or on the road)
 *  has stood at its step, and how many are late at their desk (the board's late: past the desk's
 *  own time). The oldest counts as Speed does (Aryan, 29 Nov: "one rule on both"): a desk's wait in
 *  office hours, the hours that mark it late, the road's on the clock; in Speed's words. A part with
 *  nothing in it is left out. */
export function ordersNowLine(board: Pick<TeamBoard, "stagesNow" | "needs" | "oldestOpen">): { line: string; late: number; decide: number } {
  const decide = board.stagesNow.management + board.stagesNow.finance;
  const oldest = board.oldestOpen;
  const late = board.needs.filter((need) => need.kind === "late").length;
  return {
    late,
    decide,
    line: [
      decide ? `${count(decide)} waiting for a decision` : "Nothing waiting for a decision",
      // Under a minute of office time says "<1m", as Speed and the CEO's Home do (29 Nov, the
      // re-check: the oldest wait read three ways at night).
      oldest ? `oldest ${took(oldest.minutes)}${oldest.status === "shipped" ? " on the road" : " in office hours"}` : null,
      late ? `${count(late)} late` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export type Standing = {
  seatId: number;
  hq: string;
  person: string | null;
  sold: number;
  target: number;
  /** What it still has to sell to reach its target. */
  gap: number;
  tone: "on" | "behind" | "far";
};

/** Each HQ against its target, as Orders by person's bars colour it: the same rows (an HQ with a
 *  target, in that card's order: the field's HQs, a lead's own work, the Online desk's), the same
 *  pace rule (toneOf). "Far behind" is the red bars' count; those not on pace by what they still have
 *  to sell, most first. */
export function targetStanding(
  people: OrderWays["people"],
  board: Pick<TeamBoard, "seats" | "pace">,
): { rows: Standing[]; far: Standing[]; behind: Standing[]; on: Standing[]; mostToGo: Standing[] } {
  const ordered = [...people.filter((one) => !one.online && !one.own), ...people.filter((one) => one.own), ...people.filter((one) => one.online)];
  const rows = ordered.flatMap((one): Standing[] => {
    const seat = board.seats.find((s) => s.seatId === one.seatId);
    if (!seat?.target || seat.target <= 0) return [];
    const tone = toneOf(seat.sold, seat.target, board.pace);
    if (tone === "none") return [];
    return [{ seatId: one.seatId, hq: one.hq, person: one.person, sold: seat.sold, target: seat.target, gap: Math.max(0, seat.target - seat.sold), tone }];
  });
  return {
    rows,
    far: rows.filter((row) => row.tone === "far"),
    behind: rows.filter((row) => row.tone === "behind"),
    on: rows.filter((row) => row.tone === "on"),
    mostToGo: rows.filter((row) => row.tone !== "on").sort((a, b) => b.gap - a.gap),
  };
}

/** The day of the month the board's pace is counted to, as the team tree's legend says it. */
export const dayOfMonth = (board: Pick<TeamBoard, "today" | "from" | "days">) =>
  Math.max(1, Math.min(board.days, Math.round((Date.parse(`${board.today}T00:00:00Z`) - Date.parse(`${board.from}T00:00:00Z`)) / 86_400_000) + 1));

/** What of the field waits for him, as Team today lists it, each opening its list. */
export function fieldWaits(waiting: TeamToday["waiting"]): { n: number; label: string; to: string }[] {
  return [
    { n: waiting.reports, label: "Day reports to see", to: "/field/reports?view=day-reports" },
    { n: waiting.judge, label: "Calls to judge", to: "/field/reports?view=judge" },
    { n: waiting.plans, label: "Tour plans to approve", to: `/field/plan?view=team${waiting.plansMonth ? `&month=${waiting.plansMonth}` : ""}` },
    { n: waiting.deviations, label: "Plan changes (deviations)", to: "/field/plan?view=deviations" },
    { n: waiting.expenses, label: "Expenses to approve", to: "/visits/expenses?waiting=1" },
  ].filter((one) => one.n > 0);
}

/** The Sales tab's number: what a day is needed to reach the month's target (Sales vs target's
 *  balance over the days left), as the five numbers said it (PLAN 295). */
export function dailyNeed(target: Pick<SalesVsTarget, "daysInMonth" | "daysGone" | "total"> | undefined): {
  value: string;
  unit: string | null;
  sub: string;
  title?: string;
} {
  // While the target is still being read, a dash, not "No target" (28 Nov, the walk).
  if (!target) return { value: "—", unit: null, sub: "to reach the target" };
  const left = Math.max(0, target.daysInMonth - target.daysGone);
  const toDo = target.total.target ? Math.max(0, target.total.target - target.total.sold) : null;
  if (toDo === null) return { value: "No target", unit: null, sub: "Sales vs target" };
  if (toDo === 0) return { value: "Reached", unit: null, sub: "Sales vs target" };
  if (!left) return { value: shortPeso(toDo), unit: null, sub: "to go, the last day", title: exactPeso(toDo) };
  return {
    value: shortPeso(toDo / left),
    unit: "a day",
    sub: `to reach the target · ${shortPeso(toDo)} to go in ${counted(left, "day")}`,
    title: `${exactPeso(toDo / left)} a day · ${exactPeso(toDo)} to go`,
  };
}

/** All the day's visits in the field today (the tour plan's and those added on the day), as Team
 *  today says "5 of 6": its own total when it gives one (`totals.visits`), else its people's visits
 *  added up, the same count. */
export function fieldVisits(field: Pick<TeamToday, "people" | "totals">): number {
  const totals = field.totals as TeamToday["totals"] & { visits?: number };
  return totals.visits ?? field.people.reduce((sum, one) => sum + one.visits, 0);
}

/** Who is due at work in the field today and who is off, in Team today's words: everyone listed but
 *  those on a rest day, a holiday or leave who didn't start ("8 on a rest day · 1 on leave"). */
export function fieldDue(field: Pick<TeamToday, "people" | "totals">): { due: number; off: string } {
  const n = (why: "rest" | "holiday" | "leave") => field.people.filter((one) => !one.started && one.off === why).length;
  return {
    due: field.totals.people - field.totals.off,
    off: [n("rest") ? `${n("rest")} on a rest day` : null, n("holiday") ? `${n("holiday")} on a holiday` : null, n("leave") ? `${n("leave")} on leave` : null]
      .filter(Boolean)
      .join(" · "),
  };
}

/** "15 people in 2 teams": the people in his boxes and the teams right under him, as Whole business
 *  counts them. */
export function teamWords(board: Pick<TeamBoard, "units" | "seats" | "rootIds" | "totals">): string {
  const parentOf = new Map(board.units.map((one) => [one.id, one.parentId]));
  const within = (top: number, unitId: number) => {
    for (let at: number | null | undefined = unitId; at != null; at = parentOf.get(at)) if (at === top) return true;
    return false;
  };
  const below =
    board.rootIds.length > 1
      ? board.units.filter((one) => board.rootIds.includes(one.id))
      : board.units.filter((one) => one.parentId !== null && board.rootIds.includes(one.parentId));
  const teams = below.filter((one) => board.seats.some((seat) => within(one.id, seat.unitId)));
  return `${counted(board.totals.people, "person", "people")} in ${counted(teams.length || board.units.length, "team")}`;
}

/** "1 became an order", "3 became orders". */
const becameOrders = (n: number) => `${count(n)} became ${n === 1 ? "an order" : "orders"}`;

// ------------------------------------------------------------------ the page

/** The page a press opened knows where it came from (this Home, its tab and month), for its way back. */
function useFrom() {
  const location = useLocation();
  return { from: `${location.pathname}${location.search}` };
}

export function RxHeadHome({
  data,
  board,
  asked,
  current,
  top,
  span,
  me,
  stopped,
}: {
  /** The Home's month (/api/team/sales). */
  data: TeamSales;
  /** The team board of the month shown. */
  board: TeamBoard | undefined;
  /** The month asked for in the address ("" for this one). */
  asked: string;
  /** This month, YYYY-MM. */
  current: string;
  top: Node | null;
  span: { from: string; to: string };
  me: Me;
  /** The team's orders stopped now (on hold or sent back): under the boxes, when any. */
  stopped: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params.get("tab"));
  const set = (change: (next: URLSearchParams) => void) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        change(next);
        return next;
      },
      { replace: true },
    );
  const pick = (key: HomeTab) =>
    set((next) => {
      if (key === "sales") next.delete("tab");
      else next.set("tab", key);
      next.delete("show");
    });

  // "Needs you today" is today's, whichever month the page shows: this month's board and orders by
  // person (the same reads the Home makes for this month, so nothing is read twice).
  const nowDays = monthDays(current);
  const nowBoard = useQuery({
    queryKey: ["team", "board", "", nowDays.from, nowDays.to],
    queryFn: () => api<TeamBoard>(`/api/team/board?from=${nowDays.from}&to=${nowDays.to}`),
    refetchInterval: 120_000,
  });
  const nowWays = useWays("").data;
  const field = useQuery({ queryKey: ["mr", "team", null], queryFn: () => api<TeamToday>("/api/mr/team"), refetchInterval: 60_000 }).data;
  const online = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") }).data;
  // The tabs' own numbers, from the reads the five numbers made (PLAN 295) and the cards make.
  const target = useQuery({ queryKey: ["team", "sales-vs-target", ""], queryFn: () => api<SalesVsTarget>("/api/team/sales-vs-target") }).data;
  const rx = useQuery({ queryKey: ["rx", "business", ""], queryFn: () => api<RxBusiness>("/api/rx/business") }).data;
  const doctors = useQuery({ queryKey: ["team", "doctors-month"], queryFn: () => api<TeamDoctorsMonth>("/api/team/doctors-month") }).data;
  const report = useQuery({ queryKey: ["field", "report", "month"], queryFn: () => api<FieldReport>("/api/field/report") }).data;
  const scores = useQuery({ queryKey: ["scores", "team", ""], queryFn: () => api<TeamScores>("/api/scores/team") }).data;
  // Every customer who owes, not the oldest 300, so the biggest owers are the real biggest (28 Nov).
  const money = useQuery({ queryKey: ["my", "collections", "all"], queryFn: () => api<Collections>("/api/my/collections?all=1") }).data;

  const now = nowBoard.data;
  const need = dailyNeed(target);
  const risky = scores ? atRiskRows(scores.rows, me.id) : null;
  const questions = scores ? scores.disputes.filter((one) => one.state === "open").length : 0;
  const tabs: TabItem[] = [
    { key: "sales", label: "Sales", icon: ChartColumn, value: need.value, unit: need.unit, sub: need.sub, title: need.title },
    {
      key: "doctors",
      label: "Doctors",
      icon: Stethoscope,
      value: rx ? count(rx.summary.prescribers) : "—",
      unit: "prescribing",
      sub: rx
        ? `${count(rx.summary.newPrescribers)} new this month${doctors ? ` · last month ${count(doctors.lastMonth)}` : ""}`
        : "this month",
    },
    {
      key: "field",
      label: "Field",
      icon: CalendarCheck,
      value: field ? count(field.closed.month) : "—",
      unit: field?.closed.month === 1 ? "visit" : "visits",
      sub: report
        ? `this month · ${count(report.totals.seenEnough)} of ${counted(report.totals.customers, "customer")} seen enough`
        : "this month",
    },
    {
      key: "online",
      label: "Online desk",
      icon: MessageCircle,
      value: online ? count(online.enquiries) : "—",
      unit: online?.enquiries === 1 ? "enquiry" : "enquiries",
      sub: online ? `this month · ${becameOrders(online.ordered)}` : "this month",
    },
    {
      key: "money",
      label: "Money",
      icon: HandCoins,
      value: now ? shortPeso(now.totals.owed) : "—",
      unit: "owed",
      title: now ? exactPeso(now.totals.owed) : undefined,
      sub: !now ? "by the team's customers" : now.totals.overdue ? <span className="font-semibold text-rose-700">{shortPeso(now.totals.overdue)} past due</span> : "Nothing past due",
    },
    {
      key: "team",
      label: "Team",
      icon: Users,
      value: risky ? count(risky.length) : "—",
      unit: "at risk",
      sub: "below 60 this month or on an improvement plan",
      flag: questions > 0,
    },
  ];

  const kpis = <MyKpis month={data.month < current ? data.month : undefined} />;
  const shown = monthName(data.month).split(" ")[0] as string;
  const thisMonth = monthName(current).split(" ")[0] as string;
  const soFar = data.month === current ? `${shown} so far` : shown;

  const panels: Record<HomeTab, ReactNode> = {
    sales: (
      <>
        <PanelHead
          title="Sales"
          words={`${soFar}: what was sold and invoiced, how the orders came, the months before`}
          links={[{ label: "Sales vs target", to: "/sales-vs-target" }]}
        />
        {MY_KPIS_AT === "sales-tab" && kpis}
        <OrderWaysCard month={asked} />
        <div className="grid gap-4 lg:grid-cols-2">
          <MonthsCard month={asked} />
          {board && <DeskTimesCard board={board} />}
        </div>
      </>
    ),
    doctors: (
      <>
        <PanelHead title="Doctors and their patients" words={`${thisMonth} so far: the doctors who order, and their patients' refills`} />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <DoctorsCard inTab />
          <RefillsCard />
        </div>
      </>
    ),
    field: (
      <>
        <PanelHead
          title="Field"
          words={`${thisMonth} so far: each person's visits, a day, the customers seen as their tier or class asks, the tour plan`}
        />
        <FieldMonthCard inTab />
      </>
    ),
    online: (
      <>
        <PanelHead title="Online desk" words={`${thisMonth} so far: MD Telesales' enquiries from Messenger and the websites`} />
        {online && (
          <OnlineMonthPanel
            data={online}
            show={onlineShowOf(params.get("show"))}
            onShow={(key) =>
              set((next) => {
                if (key === "all") next.delete("show");
                else next.set("show", key);
              })
            }
          />
        )}
      </>
    ),
    money: (
      <>
        <PanelHead title="Money" words="What the team's customers owe, and the guarantee letters' money" />
        <div className="grid gap-4 lg:grid-cols-2">
          {money && <Money data={money} inTab />}
          <LettersCard />
        </div>
      </>
    ),
    team: (
      <>
        <PanelHead
          title="Team"
          words={`${board ? `${teamWords(board)}: ` : ""}the scorecards, each HQ's orders and target, and the team tree`}
        />
        {scores && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <AtRisk data={scores} inTab />
            <Questions data={scores} />
          </div>
        )}
        <OrdersByPerson month={asked} board={board} />
        {/* The team chart opens as it always has (Aryan, 28 Nov: its opening view is his to pick). */}
        {top && <TeamDrill top={top} pace={data.pace} running={data.running} me={me} range={span} />}
      </>
    ),
  };

  return (
    <>
      {MY_KPIS_AT === "top" && kpis}
      <NeedsYouToday board={now} ways={nowWays} field={field} online={online} />
      {stopped}
      <HomeTabs items={tabs} value={tab} onPick={pick} />
      <div id="home-panel" role="tabpanel" aria-labelledby={`home-tab-${tab}`} className="space-y-4 md:space-y-[18px]">
        {panels[tab]}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ "Needs you today"

const BOX_TONES = {
  bad: { bar: "bg-rose-500", tint: "bg-rose-50", ink: "text-rose-700" },
  warn: { bar: "bg-amber-500", tint: "bg-amber-50", ink: "text-amber-700" },
  good: { bar: "bg-good-fill", tint: "bg-good-tint", ink: "text-good" },
  info: { bar: "bg-brand", tint: "bg-brand-tint", ink: "text-brand-dark" },
} as const;
type BoxTone = keyof typeof BOX_TONES;

const SAY = "text-[12.5px] leading-[1.45]";
/** A box line in the plain grey (one colour class a line: two would fight). */
const PLAIN = `${SAY} text-slate-600`;
const MUTED = "text-[11.5px] text-slate-400";
const CHIP = "inline-flex items-center gap-1.5 rounded-full py-[3px] pr-[9px] pl-2 text-[11.5px] font-semibold whitespace-nowrap";
const IN_LINK = "font-semibold text-brand-dark hover:underline";

/** The four boxes, each what waits for him now; a press anywhere on one opens its list, and each
 *  count inside it opens what it counted. */
export function NeedsYouToday({
  board,
  ways,
  field,
  online,
}: {
  board: TeamBoard | undefined;
  ways: OrderWays | undefined;
  field: TeamToday | undefined;
  online: TeamOnlineMonth | undefined;
}) {
  return (
    <section aria-labelledby="needs-you" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id="needs-you" className="text-base font-semibold text-slate-900">
          Needs you today
        </h2>
        <span className="text-xs text-slate-500">Press a box for its list</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <OrdersBox board={board} />
        <BehindBox board={board} ways={ways} />
        <FieldBox field={field} />
        <EnquiriesBox online={online} />
      </div>
    </section>
  );
}

/** A box: its tone's line on top, its icon and title, and what it holds; the whole box opens `to`. */
function Box({ title, icon: Icon, tone, to, children }: { title: string; icon: LucideIcon; tone: BoxTone; to: string; children: ReactNode }) {
  const open = useOpenOnPress();
  const from = useFrom();
  const look = BOX_TONES[tone];
  return (
    <article
      onClick={open(to)}
      className="group relative flex min-w-0 cursor-pointer flex-col gap-[7px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white px-3.5 pt-[13px] pb-3 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition hover:border-slate-300 hover:shadow-[0_8px_22px_-14px_rgb(15_23_42/0.4)] sm:gap-[9px] sm:px-4 sm:pt-[15px] sm:pb-3.5"
    >
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${look.bar}`} />
      <div className="flex items-center gap-[9px]">
        <span className={`grid size-7 shrink-0 place-items-center rounded-[9px] ${look.tint} ${look.ink}`}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        {/* The title stays a link, for the keyboard. */}
        <Link to={to} state={from} className="min-w-0 flex-1 text-[13.5px] font-semibold text-slate-900">
          {title}
        </Link>
        <ArrowUpRight aria-hidden="true" className="size-[15px] shrink-0 text-slate-400 group-hover:text-brand" />
      </div>
      {children}
    </article>
  );
}

/** A box's big number and what it counts. */
function Big({ value, unit, title }: { value: string; unit?: string; title?: string }) {
  return (
    <div title={title} className="text-[27px] leading-none font-semibold tracking-[-0.025em] text-slate-900 tabular-nums sm:text-[30px]">
      {value}
      {unit && <span className="ml-1 text-[13px] font-medium tracking-normal text-slate-500">{unit}</span>}
    </div>
  );
}

/** Where the team's orders stand now: the ring, how many are open and wait for a decision, and each
 *  desk's count opening its orders. The box opens Business orders' "Open now", the same count. */
function OrdersBox({ board }: { board: TeamBoard | undefined }) {
  const from = useFrom();
  if (!board)
    return (
      <Box title="Orders right now" icon={ClipboardList} tone="info" to="/orders?stage=open">
        <Big value="—" unit="open" />
      </Box>
    );
  const stages = board.stagesNow;
  const open = board.totals.waiting + board.totals.stopped;
  const { line, late, decide } = ordersNowLine(board);
  const tone: BoxTone = late || board.totals.stopped ? "bad" : decide ? "warn" : "good";
  const shown = DESKS.filter((desk) => stages[desk.key] > 0);
  const none = DESKS.filter((desk) => stages[desk.key] === 0).map((desk) => desk.none);
  return (
    <Box title="Orders right now" icon={ClipboardList} tone={tone} to="/orders?stage=open">
      <div className="flex items-center gap-3">
        <Donut
          size={58}
          legend={false}
          middle=""
          label="Open orders by where they stand"
          slices={DESKS.map((desk) => ({ label: desk.label, value: stages[desk.key], color: desk.colour }))}
        />
        <div className="min-w-0">
          <Big value={count(open)} unit="open" />
          <p className={`mt-1 ${SAY} font-medium ${BOX_TONES[tone].ink}`}>{line}</p>
        </div>
      </div>
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((desk) => (
            <Link
              key={desk.key}
              to={desk.to}
              state={from}
              className={`${CHIP} ${desk.stopped ? "bg-rose-50 text-rose-700 hover:bg-rose-100" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              <span aria-hidden="true" className="size-2 shrink-0 rounded-[3px]" style={{ background: desk.colour }} />
              {desk.label} {count(stages[desk.key])}
            </Link>
          ))}
        </div>
      )}
      {none.length > 0 && <p className={MUTED}>Nothing {listWords(none)}</p>}
    </Box>
  );
}

/** How many HQs are far behind their target (the red bars of Orders by person, by the one pace
 *  rule), the three colours' share, and the HQs with most to sell, each opening its person's page.
 *  The box opens Sales vs target. */
function BehindBox({ board, ways }: { board: TeamBoard | undefined; ways: OrderWays | undefined }) {
  const from = useFrom();
  if (!board || !ways)
    return (
      <Box title="Behind on target" icon={Target} tone="info" to="/sales-vs-target">
        <Big value="—" unit="HQs far behind" />
      </Box>
    );
  const { rows, far, behind, on, mostToGo } = targetStanding(ways.people, board);
  const tone: BoxTone = far.length ? "bad" : behind.length ? "warn" : "good";
  const pacePct = Math.round(board.pace * 100);
  const farPct = Math.round((board.pace / 2) * 100);
  const share = (part: Standing[]) => `${rows.length ? (part.length / rows.length) * 100 : 0}%`;
  // A person's page opened from here walks the HQs not on pace, most to go first.
  const walk = mostToGo.map((row) => row.seatId);
  return (
    <Box title="Behind on target" icon={Target} tone={tone} to="/sales-vs-target">
      {rows.length === 0 ? (
        <>
          <Big value="—" unit="no HQ has a target" />
          <p className={PLAIN}>Targets are set on Sales vs target</p>
        </>
      ) : (
        <>
          <div>
            <Big value={count(far.length)} unit={`of ${counted(rows.length, "HQ")} far behind`} />
            <p className={`mt-1 ${PLAIN}`}>
              Under {farPct}% of their target by day {dayOfMonth(board)} (the pace: {pacePct}%)
            </p>
          </div>
          <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-slate-100">
            <span className={TONE.far.bar} style={{ width: share(far) }} />
            <span className={TONE.behind.bar} style={{ width: share(behind) }} />
            <span className={TONE.on.bar} style={{ width: share(on) }} />
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-slate-600">
            {(
              [
                [far, "far", "far behind"],
                [behind, "behind", "behind"],
                [on, "on", "on pace"],
              ] as const
            ).map(([part, key, word]) => (
              <span key={key} className="inline-flex items-center gap-[5px]">
                <span aria-hidden="true" className={`size-2 rounded-[3px] ${TONE[key].bar}`} />
                <b className="font-semibold text-slate-900">{count(part.length)}</b> {word}
              </span>
            ))}
          </div>
          {mostToGo.length > 0 && (
            <p className={PLAIN}>
              Most to go:{" "}
              {mostToGo.slice(0, 3).map((row, at) => (
                <span key={row.seatId}>
                  {at > 0 && " · "}
                  <Link
                    to={`/my-team/seat/${row.seatId}`}
                    state={{ ...from, walk }}
                    title={row.person ? `${row.hq} · ${row.person}` : row.hq}
                    className={IN_LINK}
                  >
                    {row.hq}
                  </Link>{" "}
                  <span title={exactPeso(row.gap)}>{shortPeso(row.gap)}</span>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </Box>
  );
}

/** The field today: who started their day (a dot each), the visits closed and what was ordered at
 *  them, and what of it waits for him, each a press away. The box opens Team today. */
function FieldBox({ field }: { field: TeamToday | undefined }) {
  const { named } = useHqNames();
  const from = useFrom();
  if (!field)
    return (
      <Box title="The field today" icon={MapPin} tone="info" to="/field/team">
        <Big value="—" unit="started the field day" />
      </Box>
    );
  const t = field.totals;
  const waits = fieldWaits(field.waiting);
  // Those due at work today, as Team today counts them: not those on a rest day, a holiday or leave
  // who didn't start (29 Nov, the re-check: "3 of 11 started" beside Team today's "3 of 3 at work ·
  // 8 on a rest day").
  const { due, off } = fieldDue(field);
  // Named only when they have visits today and haven't started (a seat with no field day under the
  // same head must not read as late), as the field card said it; never someone off today.
  const idle = field.people.filter((one) => !one.started && one.visits > 0 && !one.off);
  const at = field.people.filter((one) => one.at && !one.ended);
  const tone: BoxTone = waits.length || idle.length ? "warn" : "info";
  // The day's visits of everyone in the team (his own among them), as Team today counts them.
  const dayVisits = `/visits?person=all&day=${field.day}`;
  // Closed of ALL the day's visits, the tour plan's and those added on the day ("5 of 6"; it said "5
  // of 5", counting only the plan's): Team today's own count of them (F4's totals.visits), else the
  // people's visits added up, the same number.
  const all = fieldVisits(field);
  return (
    <Box title="The field today" icon={MapPin} tone={tone} to="/field/team">
      <div>
        <Big value={count(t.started)} unit={`of ${count(due)} started the field day`} />
        {off && <p className={`mt-1 ${PLAIN}`}>{off}</p>}
      </div>
      {field.people.length > 0 && (
        <div aria-hidden="true" className="flex flex-wrap gap-1">
          {field.people.map((one) => (
            <span
              key={one.id}
              title={`${named(one.id, one.name)}: ${one.started ? "started" : "not started"}`}
              className={`size-[11px] rounded-full ${one.started ? "bg-brand" : "bg-slate-200"}`}
            />
          ))}
        </div>
      )}
      <p className={PLAIN}>
        <Link to={dayVisits} className={IN_LINK}>
          {all > 0 ? `${count(t.done)} of ${count(all)}` : count(t.done)} {all <= 1 && t.done <= 1 ? "visit" : "visits"} closed
        </Link>{" "}
        ·{" "}
        <Link to={dayVisits} className={IN_LINK}>
          {t.bookedAmount ? `${peso(t.bookedAmount)} ordered at visits` : "nothing ordered at visits yet"}
        </Link>
      </p>
      {waits.length > 0 ? (
        // Team today's own words and lists, in the design's small chips (a row each made the box
        // twice as tall when three things waited).
        <div className="flex flex-wrap gap-1.5">
          {waits.map((one) => (
            <Link key={one.label} to={one.to} state={from} className={`${CHIP} bg-amber-50 text-amber-800 hover:bg-amber-100`}>
              {one.label} {count(one.n)}
            </Link>
          ))}
        </div>
      ) : (
        <p className={MUTED}>Nothing waiting for you</p>
      )}
      {at.length > 0 && <p className={PLAIN}>Now at a customer: {at.map((one) => `${named(one.id, one.name)} (${one.at})`).join(", ")}</p>}
      {idle.length > 0 && <p className={`${SAY} text-amber-800`}>Visits today, not started yet: {idle.map((one) => named(one.id, one.name)).join(", ")}</p>}
    </Box>
  );
}

/** The Online desk's enquiries waiting for a reply now, whichever month they came in: the first
 *  two by name. The box opens those enquiries. */
function EnquiriesBox({ online }: { online: TeamOnlineMonth | undefined }) {
  const to = `${ONLINE_DESK_PAGE}?show=waiting`;
  if (!online)
    return (
      <Box title="Enquiries waiting" icon={MessageCircle} tone="info" to={to}>
        <Big value="—" unit="waiting for a reply" />
      </Box>
    );
  const tone: BoxTone = online.waiting ? "bad" : "good";
  const first = online.waitingCases.slice(0, 2);
  return (
    <Box title="Enquiries waiting" icon={MessageCircle} tone={tone} to={to}>
      <div>
        <Big value={count(online.waiting)} unit="waiting for a reply" />
        <p className={`mt-1 ${PLAIN}`}>On the Online desk now, whichever month they came in</p>
      </div>
      {online.waiting > 0 ? (
        <>
          {first.map((one) => (
            <p key={one.id} className={`${SAY} font-medium ${BOX_TONES[tone].ink}`}>
              {one.name} · {one.person ? `${one.hq} · ${one.person}` : one.hq} · {dayLabel(one.on)}
            </p>
          ))}
          {online.waiting > first.length && <p className={MUTED}>and {count(online.waiting - first.length)} more</p>}
        </>
      ) : (
        <p className={`flex items-center gap-1.5 ${SAY} font-medium ${BOX_TONES[tone].ink}`}>
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> Nobody is waiting for a reply
        </p>
      )}
    </Box>
  );
}

// ------------------------------------------------------------------ the tabs

type TabItem = {
  key: HomeTab;
  label: string;
  icon: LucideIcon;
  value: string;
  unit: string | null;
  sub: ReactNode;
  title?: string;
  /** A red dot: something in it waits for him (a score question). */
  flag?: boolean;
};

/** His business's five numbers and the team as tabs: a soft grey track, the picked one a raised
 *  white card (the app's tabs, Aryan 26 Nov), each with its own number. */
export function HomeTabs({ items, value, onPick }: { items: TabItem[]; value: HomeTab; onPick: (key: HomeTab) => void }) {
  return (
    <div role="tablist" aria-label="Your business" className="grid grid-cols-2 gap-1 rounded-[18px] bg-slate-100 p-[5px] sm:grid-cols-3 xl:grid-cols-6">
      {items.map(({ key, label, icon: Icon, value: figure, unit, sub, title, flag }) => {
        const picked = key === value;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`home-tab-${key}`}
            aria-controls="home-panel"
            aria-selected={picked}
            onClick={() => onPick(key)}
            className={`relative flex min-w-0 flex-col items-start gap-[3px] rounded-[13px] px-2.5 pt-[9px] pb-2.5 text-left transition sm:px-3 sm:pt-2.5 sm:pb-[11px] ${
              picked ? "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_8px_18px_-12px_rgba(15,23,42,0.3)]" : "hover:bg-white/65"
            }`}
          >
            <span className={`flex items-center gap-1.5 text-[12px] font-semibold ${picked ? "text-brand-dark" : "text-slate-500"}`}>
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </span>
            <span
              title={title}
              className="max-w-full truncate text-[19px] leading-[1.2] font-semibold tracking-[-0.015em] text-slate-900 tabular-nums sm:text-[21px]"
            >
              {figure}
              {unit && <small className="ml-[3px] text-[12.5px] font-medium tracking-normal text-slate-600">{unit}</small>}
            </span>
            <span className="text-[11.5px] leading-[1.35] text-slate-500">{sub}</span>
            {flag && (
              <span title="Waiting for you" className="absolute top-2.5 right-2.5 size-2 rounded-full bg-rose-500">
                <span className="sr-only">A score question waits for you</span>
              </span>
            )}
            {/* The picked tab points down to its cards (a computer's one row of six). */}
            {picked && (
              <span aria-hidden="true" className="absolute -bottom-4 left-1/2 hidden -translate-x-1/2 border-8 border-transparent border-t-slate-100 xl:block" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A tab's heading: what it holds, and the pages a press away. */
function PanelHead({ title, words, links = [] }: { title: string; words: string; links?: { label: string; to: string }[] }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="text-[12px] text-slate-500">{words}</p>
      </div>
      {links.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] font-semibold">
          {links.map((link) => (
            <Link key={link.to} to={link.to} className="text-brand-dark hover:underline">
              {link.label} →
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** The Online desk tab's card: the month's first replies and why enquiries were lost, then the
 *  enquiries with their tabs, the list the Online desk enquiries page shows. */
function OnlineMonthPanel({ data, show, onShow }: { data: TeamOnlineMonth; show: OnlineShow; onShow: (key: OnlineShow) => void }) {
  const from = useFrom();
  const inTime = data.firstReplies ? Math.round((data.inTime / data.firstReplies) * 100) : null;
  return (
    <section aria-labelledby="online-enquiries" className={`${CARD} min-w-0 space-y-3 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="online-enquiries" className="text-sm font-semibold text-slate-900">
          The month's enquiries
        </h2>
        <Link to={ONLINE_DESK_PAGE} state={from} className="text-[12px] font-semibold text-brand hover:underline">
          Enquiries page
        </Link>
      </div>
      <p className="text-[13px] text-slate-600">
        {inTime === null ? "No first reply yet this month" : `${inTime}% of first replies within 15 minutes`}
        {data.lostWhy.length > 0 && ` · lost: ${data.lostWhy.map((one) => `${one.reason} ${one.count}`).join(" · ")}`}
      </p>
      {/* In a box of its own, so the card's spacing doesn't add to the list's. */}
      <div>
        <OnlineEnquiries data={data} show={show} onShow={onShow} inCard />
      </div>
    </section>
  );
}
