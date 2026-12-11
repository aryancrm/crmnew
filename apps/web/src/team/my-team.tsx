// A team lead's (or a head's) team, read from the seats under them in the company's tree, for the
// days picked (this month unless chosen): six figures in plain words, everyone in one table right
// under them (Team performance, 28 Nov; the low scores in it since 29 Nov, Aryan: "fold the plain
// lists into one table, keep every picture"), sales day by day, where the orders stand now, the
// team as a chart ("See all 13 HQs"), one card per team (division) and per person, who sold most,
// the medicines that sold, customers by kind (each opening its list), how long orders wait at each
// step (office hours, as Speed), and what needs the lead now. A seat opens its own page, whose
// tiles open what they count. The CEO and the Admin open any box (?unit=).

import type {
  CustomerList,
  Me,
  MyOrderStage,
  MyOrders,
  SeatCustomers,
  SeatOwed,
  SeatSold,
  TeamBoard,
  TeamNeed,
  TeamSeatCard,
} from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  ChevronLeft,
  ChevronRight,
  CirclePause,
  Clock,
  Eye,
  Gauge,
  HandCoins,
  Mail,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Network,
  Package,
  Phone,
  Plus,
  ShoppingCart,
  Target,
  Truck,
  Undo2,
  UserPlus,
  UserRoundX,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { hqOfSeat, useAreasByMap } from "./hq-name";
import { TeamSwitch, useLeadAbove } from "./switch";
import { placesOrders, useMe } from "../auth";
import { allItems, spaceFor } from "../menus";

import { counted, exactPeso, shortPeso } from "../ceo";
import { took } from "../desk/speed";
import { dayHeading, PRIMARY_SM } from "../look";
import { span, waited } from "../orders/parts";
import { lookAs } from "../shell";
import { Bars, DayBars, Donut, Ring, Spark } from "./charts";
import { DeskWork } from "./desk-work";
import { letterWay } from "./glance";
import { OfficeWork } from "./office-work";
import { RangePicker, short } from "./range";
import { TeamChart } from "./tree";
import { ZoomBox } from "./zoom";
import { Notice } from "../notice";
import { count, PageState, manilaDay, useOpenOnPress } from "../ui";
import { TONE, type Tone, toneOf } from "./pace";
import { OrderCardItem } from "../orders/board";
import { EmptyState } from "../no-results";

const CARD = "rounded-2xl border border-slate-200/90 bg-white";

const STEP_SHORT: Record<string, string> = {
  pending_approval: "at Management",
  finance_check: "with Finance",
  ready_for_invoice: "for its invoice",
  ready_for_dispatch: "to be packed",
  packing: "packed",
  shipped: "on the road",
  on_hold: "on hold",
  exception: "on hold",
  draft: "sent back",
};
const STEP_NAME = {
  management: "Management",
  finance: "Finance",
  dispatch: "Packing",
  road: "On the road",
} as const;

const useBoard = (unit: string | null, from: string | null, to: string | null) =>
  useQuery({
    queryKey: ["team", "board", unit ?? "", from ?? "", to ?? ""],
    queryFn: () => {
      const query = new URLSearchParams();
      if (unit) query.set("unit", unit);
      if (from) query.set("from", from);
      if (to) query.set("to", to);
      return api<TeamBoard>(`/api/team/board?${query}`);
    },
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });

// ---- Pieces ----

function Tile({
  icon,
  tint,
  label,
  value,
  title,
  note,
  children,
  to,
  onPress,
}: {
  icon: ReactNode;
  tint: string;
  label: string;
  value: string;
  title?: string;
  note: ReactNode;
  children?: ReactNode;
  /** The page that lists what it counts (a link, as the Homes' figures). */
  to?: string;
  /** Or the list on this page that holds what it counts (a person's page's tabs). */
  onPress?: () => void;
}) {
  const body = (
    <>
      {children ?? (
        <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tint}`}>
          {icon}
        </span>
      )}
      {/* Spans shown as blocks, so a tile that is a button holds only what a button may. */}
      <span className="block min-w-0">
        <span className="block text-xs font-medium text-slate-500">{label}</span>
        <span
          title={title}
          className="block text-xl font-semibold tracking-tight text-slate-900 tabular-nums"
        >
          {value}
        </span>
        {/* Two lines at most, never cut short (28 Nov: "of ₱1.9M targ…", "Paid by cust…"). */}
        <span className="line-clamp-2 text-[11px] leading-snug text-slate-500">{note}</span>
      </span>
    </>
  );
  const frame = `${CARD} flex min-w-0 items-center gap-3 p-4`;
  // A tile that opens what it counts, pressed anywhere on it, looks as the Homes' figures do when
  // pressed (28 Nov, the flow).
  const pressable = "w-full text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60";
  if (to)
    return (
      <Link to={to} className={`${frame} ${pressable}`}>
        {body}
      </Link>
    );
  if (onPress)
    return (
      <button type="button" onClick={onPress} className={`${frame} ${pressable}`}>
        {body}
      </button>
    );
  return <div className={frame}>{body}</div>;
}

function Panel({
  title,
  note,
  children,
  className = "",
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${CARD} min-w-0 p-4 sm:p-5 ${className}`}>
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {note && <span className="text-xs text-slate-500">{note}</span>}
      </header>
      {children}
    </section>
  );
}

const CHIPS: [keyof TeamSeatCard["stages"], string, string][] = [
  ["management", "Management", "bg-violet-50 text-violet-700"],
  ["finance", "Finance", "bg-amber-50 text-amber-800"],
  ["dispatch", "Packing", "bg-sky-50 text-sky-700"],
  ["road", "On the road", "bg-teal-50 text-teal-700"],
  ["held", "On hold", "bg-rose-50 text-rose-700"],
  ["sentBack", "Sent back", "bg-amber-100 text-amber-900"],
];

/** One person (or empty seat), as the customer cards look: who, how they are doing, where things stand. */
/** What a lead's or head's own menu calls this page ("Whole business", "Whole team"), so its title
 *  says the same: the heads' since 28 Nov, the leads' too since 29 Nov (Honey's "Whole team" opened a
 *  page titled "My team"). Anyone else keeps the page's own title. */
export function menuNameOf(me: Me | null | undefined, path: string): string | undefined {
  if (!me || (me.role !== "manager" && me.role !== "team_lead")) return undefined;
  return allItems(spaceFor(me, path).groups.flatMap((group) => group.items)).find((item) => item.to === path && !item.children)?.label;
}

/** How long ago, in words: "just now", "40m ago", "3d ago" (29 Nov, the full check: "last order now
 *  ago"). */
export const agoWords = (iso: string) => {
  const short = waited(iso);
  return short === "now" ? "just now" : `${short} ago`;
};

function PersonCard({ seat, pace, to, walk }: { seat: TeamSeatCard; pace: number; to: string; walk?: number[] }) {
  const tone: Tone = seat.person ? toneOf(seat.sold, seat.target, pace) : "vacant";
  // A seller's card is their HQ, the person under it (PLAN 265); a lead's is the person.
  const hq = hqOfSeat(seat);
  const who = seat.person?.name ?? (seat.acting ? `${seat.acting.name} covers` : "Nobody yet");
  const share = seat.target ? seat.sold / seat.target : null;
  const chips = CHIPS.filter(([key]) => seat.stages[key] > 0);
  return (
    <Link
      to={to}
      // Its page's Previous / Next walk these cards, in their order (28 Nov).
      state={walk ? { walk } : undefined}
      className={`group flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 transition-[border-color,box-shadow] ${
        seat.person
          ? "border-slate-200/90 bg-white hover:border-emerald-300"
          : "border-amber-200 bg-amber-50/40 hover:border-amber-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold tracking-tight text-slate-900 group-hover:text-emerald-800">
            {hq ?? who}
          </h3>
          <div className="truncate text-[11px] font-medium text-slate-500">
            {hq && <span className="font-semibold text-slate-700">{who} · </span>}
            {seat.login && (
              <span className="font-mono font-semibold text-slate-700">{seat.login}</span>
            )}
            {seat.login ? " · " : ""}
            {seat.title}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${TONE[tone].pill}`}
        >
          {TONE[tone].word}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
        {seat.area && !hq && (
          <span className="inline-flex max-w-[170px] items-center gap-0.5 truncate">
            <MapPin className="size-2.5 shrink-0 text-slate-400" />
            <span className="truncate">{seat.area.name}</span>
          </span>
        )}
        {seat.person?.phone && <span className="tabular-nums">{seat.person.phone}</span>}
      </div>
      <div className="flex items-center gap-3">
        <Ring share={share} pace={pace} color={TONE[tone].ring} size={52}>
          {share === null ? "—" : `${Math.round(share * 100)}%`}
        </Ring>
        <dl className="grid min-w-0 flex-1 grid-cols-3 gap-1 text-center">
          {[
            ["Sold", shortPeso(seat.sold)],
            ["Orders", String(seat.placed)],
            ["Collected", shortPeso(seat.collected)],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg bg-slate-50 px-1 py-1.5">
              <dt className="text-[10px] text-slate-500">{label}</dt>
              <dd className="truncate text-[13px] font-semibold text-slate-900 tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <Spark values={seat.spark} />
      <div className="flex min-h-5 flex-wrap gap-1">
        {chips.length ? (
          chips.map(([key, label, style]) => (
            <span
              key={key}
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${style}`}
            >
              {label} {seat.stages[key]}
            </span>
          ))
        ) : (
          <span className="text-[10px] text-slate-400">Nothing open</span>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
        {seat.area && <span>{counted(seat.customers, "customer")}</span>}
        {seat.newCustomers > 0 && (
          <span className="text-emerald-700">+{seat.newCustomers} added</span>
        )}
        {seat.lastOrderAt && <span>last order {agoWords(seat.lastOrderAt)}</span>}
        {seat.owed > 0 && (
          <span className={seat.overdue ? "font-semibold text-rose-600" : ""}>
            {shortPeso(seat.owed)} owed{seat.overdue ? ` · ${shortPeso(seat.overdue)} late` : ""}
          </span>
        )}
      </div>
    </Link>
  );
}

/** A team (division) at a glance: its lead, people, sold against target, what moves. */
function DivisionCard({
  unit,
  seats,
  pace,
  picked,
  onPick,
}: {
  unit: TeamBoard["units"][number];
  seats: TeamSeatCard[];
  pace: number;
  picked: boolean;
  onPick: () => void;
}) {
  const lead = seats.find((seat) => seat.lead);
  const sold = seats.reduce((sum, seat) => sum + seat.sold, 0);
  const targets = seats.filter((seat) => seat.target !== null);
  const target = targets.length ? targets.reduce((sum, seat) => sum + (seat.target ?? 0), 0) : null;
  const tone = toneOf(sold, target, pace);
  const moving = seats.reduce(
    (sum, seat) =>
      sum + seat.stages.management + seat.stages.finance + seat.stages.dispatch + seat.stages.road,
    0,
  );
  const stopped = seats.reduce((sum, seat) => sum + seat.stages.held + seat.stages.sentBack, 0);
  const owed = seats.reduce((sum, seat) => sum + seat.owed, 0);
  const vacant = seats.filter((seat) => !seat.person).length;
  const spark =
    seats[0]?.spark.map((_, n) => seats.reduce((sum, seat) => sum + (seat.spark[n] ?? 0), 0)) ?? [];
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={picked}
      className={`${CARD} flex min-w-0 flex-col gap-3 p-4 text-left transition-colors ${picked ? "border-emerald-400 ring-2 ring-emerald-100" : "hover:border-emerald-300"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">{unit.name}</div>
          <div className="truncate text-[11px] text-slate-500">
            {lead
              ? `Led by ${lead.person?.name ?? (lead.acting ? `${lead.acting.name} (covering)` : "nobody yet")}`
              : "No lead seat"}
          </div>
        </div>
        <Ring share={target ? sold / target : null} pace={pace} color={TONE[tone].ring} size={48}>
          {target ? `${Math.round((sold / target) * 100)}%` : "—"}
        </Ring>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
        <span>
          <b className="text-slate-900">{seats.length - vacant}</b> people
        </span>
        {vacant > 0 && <span className="font-semibold text-amber-700">{vacant} vacant</span>}
        <span>
          <b className="text-slate-900">{shortPeso(sold)}</b> sold
        </span>
        <span>{moving} moving</span>
        {stopped > 0 && <span className="text-rose-600">{stopped} stopped</span>}
        {owed > 0 && <span>{shortPeso(owed)} owed</span>}
      </div>
      <Spark values={spark} />
    </button>
  );
}

const NEED: Record<TeamNeed["kind"], { icon: ReactNode; tone: string }> = {
  sent_back: { icon: <Undo2 className="size-4" />, tone: "bg-amber-50 text-amber-700" },
  held: { icon: <CirclePause className="size-4" />, tone: "bg-rose-50 text-rose-600" },
  late: { icon: <Clock className="size-4" />, tone: "bg-violet-50 text-violet-700" },
  overdue: { icon: <Banknote className="size-4" />, tone: "bg-rose-50 text-rose-600" },
  vacant: { icon: <UserRoundX className="size-4" />, tone: "bg-amber-50 text-amber-700" },
  score: { icon: <Gauge className="size-4" />, tone: "bg-violet-50 text-violet-700" },
};

function Needs({
  needs,
  seatHref,
  hqOf,
  personOf,
}: {
  needs: TeamNeed[];
  seatHref: (seatId: number) => string;
  /** A seat's HQ, to put before whose it is (PLAN 265). */
  hqOf: (seatId: number | null) => string | null;
  /** Who sits in a seat, so a score opens that person's own scorecard. */
  personOf: (seatId: number | null) => number | null;
}) {
  if (needs.length === 0)
    return (
      <EmptyState small title="Nothing stuck.">
        Every order is moving.
      </EmptyState>
    );
  // A score opens the person's own scorecard, not the Scorecards list.
  const scoreHref = (seatId: number | null) => {
    const person = personOf(seatId);
    return person ? `/my/score?person=${person}` : "/team-scores";
  };
  return (
    <ul className="-mx-2 max-h-[26rem] overflow-y-auto">
      {needs.map((need) => (
        <li key={`${need.kind}-${need.code ?? need.seatId}-${need.why}`}>
          <Link
            to={need.orderId ? `/orders/${need.orderId}` : need.kind === "score" ? scoreHref(need.seatId) : seatHref(need.seatId ?? 0)}
            className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
          >
            <span
              className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${NEED[need.kind].tone}`}
            >
              {NEED[need.kind].icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-slate-900">
                {need.code ? `${need.code} · ${need.customer}` : need.kind === "vacant" ? need.who : `${[hqOf(need.seatId), need.who].filter(Boolean).join(" · ")}`}
              </span>
              <span className="line-clamp-2 text-xs text-slate-500">
                {need.code ? `${[hqOf(need.seatId), need.who].filter(Boolean).join(" · ")} · ` : ""}
                {need.why}
                {need.amount && need.kind === "overdue" ? ` · ${shortPeso(need.amount)}` : ""}
              </span>
            </span>
            {need.since && need.kind !== "overdue" && (
              // A late or sent-back order's wait in office hours, as Speed counts it (29 Nov).
              <span
                className="shrink-0 text-[11px] text-slate-400 tabular-nums"
                title={need.minutes != null ? "Office hours (Mon–Sat 7 AM–4 PM, holidays out), as Speed counts" : undefined}
              >
                {need.minutes != null ? took(need.minutes) : waited(need.since)}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const KIND_WORD: Record<string, string> = {
  hospital: "Hospitals",
  doctor: "Doctors",
  patient: "Patients",
  drugstore: "Drugstores",
  distributor: "Distributors",
  government: "Government",
};

/** A long list of the same people shows its first few, then one press for the rest (Aryan, 7 Dec,
 *  on the CEO's HOSP page: "so much clutter, and only then the data"): a team of 29 was listed
 *  whole three times, as a table, as bars and as cards, 9,000 pixels of page. Ten or fewer show
 *  as before. */
const FIRST_ROWS = 10;
/** The people's cards: three rows of four on a wide screen. */
const FIRST_CARDS = 12;
function ShowAll({ all, shown, open, onToggle, what }: { all: number; shown: number; open: boolean; onToggle: () => void; what: string }) {
  if (all <= shown && !open) return null;
  return (
    <div className="mt-3 flex items-center gap-2">
      <button type="button" onClick={onToggle} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
        {open ? `Show the first ${FIRST_ROWS}` : `Show all ${all} ${what}`}
      </button>
      {!open && (
        <span className="text-[11.5px] text-slate-400">
          The first {shown} of {all}, most sold first
        </span>
      )}
    </div>
  );
}

// ---- Team performance (the hub's table) ----

/** Person by person, the hub's Team performance: today, the days picked, the target and how much
 *  of it is reached, what waits, what is owed; each opens their own page (read-only). The low
 *  scores are in it (Aryan, 29 Nov: "fold the plain lists into one table"; they were a list of
 *  their own beside Who sold most): a person with one is marked, "Low scores" shows only them with
 *  what is low, each opening their scorecard. */
/** A person once, however many seats they hold (29 Nov, the full check: Honey's two seats made
 *  "Everyone (16)" beside "15 people"; the company's 115 rows beside its 110 people): their seats'
 *  figures added up on one row and one card, the first seat's page opened, every team they are in
 *  named. An empty seat stays a card of its own. */
export type PersonSeat = TeamSeatCard & { seatIds: number[]; unitIds: number[] };
export function oncePerPerson(seats: TeamSeatCard[]): PersonSeat[] {
  const out: PersonSeat[] = [];
  const at = new Map<number, number>();
  for (const seat of seats) {
    const id = seat.person?.id;
    const found = id === undefined ? undefined : at.get(id);
    if (found === undefined) {
      if (id !== undefined) at.set(id, out.length);
      out.push({ ...seat, stages: { ...seat.stages }, spark: [...seat.spark], seatIds: [seat.seatId], unitIds: [seat.unitId] });
      continue;
    }
    const one = out[found] as PersonSeat;
    const add = (a: number, b: number) => a + b;
    out[found] = {
      ...one,
      // A seller's HQ shows when one of their seats has it (a lead's own seat has none).
      ...(!hqOfSeat(one) && hqOfSeat(seat) ? { area: seat.area, lead: seat.lead, title: seat.title, login: seat.login } : {}),
      target: one.target === null && seat.target === null ? null : (one.target ?? 0) + (seat.target ?? 0),
      sold: add(one.sold, seat.sold),
      today: add(one.today, seat.today),
      collected: add(one.collected, seat.collected),
      placed: add(one.placed, seat.placed),
      placedValue: add(one.placedValue, seat.placedValue),
      delivered: add(one.delivered, seat.delivered),
      newCustomers: add(one.newCustomers, seat.newCustomers),
      spark: one.spark.map((value, n) => value + (seat.spark[n] ?? 0)),
      stages: {
        management: one.stages.management + seat.stages.management,
        finance: one.stages.finance + seat.stages.finance,
        dispatch: one.stages.dispatch + seat.stages.dispatch,
        road: one.stages.road + seat.stages.road,
        held: one.stages.held + seat.stages.held,
        sentBack: one.stages.sentBack + seat.stages.sentBack,
      },
      oldest: !one.oldest ? seat.oldest : !seat.oldest ? one.oldest : (seat.oldest.minutes ?? 0) > (one.oldest.minutes ?? 0) ? seat.oldest : one.oldest,
      owed: add(one.owed, seat.owed),
      agencyOwed: add(one.agencyOwed ?? 0, seat.agencyOwed ?? 0),
      overdue: add(one.overdue, seat.overdue),
      customers: add(one.customers, seat.customers),
      lastOrderAt: !one.lastOrderAt ? seat.lastOrderAt : !seat.lastOrderAt ? one.lastOrderAt : seat.lastOrderAt > one.lastOrderAt ? seat.lastOrderAt : one.lastOrderAt,
      seatIds: [...one.seatIds, seat.seatId],
      unitIds: one.unitIds.includes(seat.unitId) ? one.unitIds : [...one.unitIds, seat.unitId],
    };
  }
  return out;
}

/** A person's score needs from all their seats. */
const lowOf = (seat: PersonSeat, low: Map<number, TeamNeed[]>) => seat.seatIds.flatMap((id) => low.get(id) ?? []);

function PerformanceTable({
  seats,
  units,
  pace,
  seatHref,
  low,
  onlyLow,
}: {
  seats: PersonSeat[];
  units: { id: number; name: string }[];
  pace: number;
  seatHref: (seatId: number) => string;
  /** The score needs (below 60, a gate failing, the improvement plan due) by seat. */
  low: Map<number, TeamNeed[]>;
  onlyLow: boolean;
}) {
  const unitName = new Map(units.map((one) => [one.id, one.name]));
  // A press anywhere on a row opens the person's page, not only their name (28 Nov, PLAN 271).
  const open = useOpenOnPress();
  const [whole, setWhole] = useState(false);
  const every = seats
    .filter((seat) => seat.person && (!onlyLow || lowOf(seat, low).length > 0))
    .sort((a, b) => b.sold - a.sold || b.today - a.today);
  // The low scores show whole: they are the few to act on.
  const rows = whole || onlyLow ? every : every.slice(0, FIRST_ROWS);
  if (!rows.length)
    return onlyLow ? (
      <EmptyState title="No low score.">Nobody is below 60, failing a gate or due an improvement plan.</EmptyState>
    ) : (
      <EmptyState title="No one in these seats yet.">
        Each person's month shows here: what they sold, what waits and what is owed.
      </EmptyState>
    );
  return (
    <>
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="t">
        <thead>
          <tr>
            <th>HQ · Person</th>
            <th>Team</th>
            <th className="num">Today</th>
            <th className="num">Sold</th>
            <th className="num">Target</th>
            <th className="num">% of target</th>
            <th className="num">Orders</th>
            <th className="num">Stopped</th>
            <th className="num">Owed</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((seat, n) => {
            const share = seat.target ? seat.sold / seat.target : null;
            const tone = TONE[toneOf(seat.sold, seat.target, pace)];
            const stopped = seat.stages.held + seat.stages.sentBack;
            const hq = hqOfSeat(seat);
            const scores = lowOf(seat, low);
            // Their own scorecard, as the low scores' list opened it.
            const scorecard = seat.person ? `/my/score?person=${seat.person.id}` : "/team-scores";
            return (
              <tr key={seat.seatId} onClick={open(seatHref(seat.seatId))} className="cursor-pointer hover:bg-slate-50">
                <td>
                  <span className="mr-1.5 text-[11px] text-slate-400 tabular-nums">
                    {seat.today > 0 ? n + 1 : "–"}
                  </span>
                  <Link to={seatHref(seat.seatId)} className="font-semibold text-slate-900 hover:underline">
                    {hq ?? seat.person?.name}
                  </Link>
                  {scores.length > 0 && !onlyLow && (
                    <Link
                      to={scorecard}
                      title={scores.map((one) => one.why).join(" · ")}
                      className="ml-1.5 inline-flex rounded-full bg-rose-50 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                    >
                      Low score
                    </Link>
                  )}
                  <span className="block text-[11px] text-slate-500">{hq ? `${seat.person?.name} · ${seat.title}` : seat.title}</span>
                  {onlyLow &&
                    scores.map((one) => (
                      <Link
                        key={one.why}
                        to={scorecard}
                        className="mt-0.5 block max-w-72 text-[11.5px] leading-snug font-semibold whitespace-normal text-rose-700 hover:underline"
                      >
                        {one.why}
                      </Link>
                    ))}
                </td>
                <td className="whitespace-nowrap text-slate-600">
                  {seat.unitIds.map((id) => unitName.get(id)).filter(Boolean).join(", ") || "—"}
                </td>
                <td className="num" title={exactPeso(seat.today)}>
                  {seat.today ? shortPeso(seat.today) : "—"}
                </td>
                <td className="num font-semibold" title={exactPeso(seat.sold)}>
                  {shortPeso(seat.sold)}
                </td>
                <td className="num">{seat.target ? shortPeso(seat.target) : "No target"}</td>
                <td className="num">
                  {share === null ? (
                    "—"
                  ) : (
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ring-1 ${tone.pill}`}>
                      {Math.round(share * 100)}%
                    </span>
                  )}
                </td>
                <td className="num">{seat.placed || "—"}</td>
                <td className={`num ${stopped ? "font-semibold text-rose-700" : ""}`}>{stopped || "—"}</td>
                <td className="num" title={exactPeso(seat.owed)}>
                  {seat.owed ? shortPeso(seat.owed) : "—"}
                </td>
                <td>
                  <Link to={seatHref(seat.seatId)} className="text-xs font-semibold whitespace-nowrap text-brand hover:underline">
                    Dashboard →
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {!onlyLow && <ShowAll all={every.length} shown={rows.length} open={whole} onToggle={() => setWhole((now) => !now)} what="people" />}
    </>
  );
}

// ---- The page ----

export function MyTeamPage() {
  const [params, setParams] = useSearchParams();
  const unit = params.get("unit");
  // In map mode a new area is a split on the Territory Map, not an "Area" request (30 Nov).
  const areasByMap = useAreasByMap();
  const leadAbove = useLeadAbove();
  const query = useBoard(unit, params.get("from"), params.get("to"));
  // Team performance shows everyone, or only the low scores (?people=low), which were a list of
  // their own (29 Nov); in the address, so a way back keeps it.
  const onlyLow = params.get("people") === "low";
  const tableAt = useRef<HTMLElement>(null);
  const showLow = (on: boolean, scroll = false) => {
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (on) next.set("people", "low");
        else next.delete("people");
        return next;
      },
      { replace: true },
    );
    if (scroll) tableAt.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // "See all 13 HQs" on the chart (29 Nov): on, with the chart's look before it, to go back to.
  const [allHqs, setAllHqs] = useState<{ before: boolean | null } | null>(null);
  // The people cards: the box's own people or everyone under it (unset: decided by the box, below).
  const [everyone, setEveryone] = useState<boolean | null>(null);
  // The long lists start short (ShowAll, above).
  const [allLeaders, setAllLeaders] = useState(false);
  const [allCards, setAllCards] = useState(false);
  // The chart: boxes of teams (a big view), or every person (a team's own view).
  const [chartAll, setChartAll] = useState<boolean | null>(null);
  const navigate = useNavigate();
  const me = useMe().data;
  const data = query.data;
  if (!data) return <PageState query={query} what="your team" />;
  const { totals, pace } = data;
  // A head's own view is named as his menu names it (Javed's "Whole business").
  const ownName = menuNameOf(me, "/my-team") ?? "My team";
  const keep = new URLSearchParams();
  if (unit) keep.set("unit", unit);
  if (params.get("from")) keep.set("from", params.get("from") as string);
  if (params.get("to")) keep.set("to", params.get("to") as string);
  const seatHref = (seatId: number) => `/my-team/seat/${seatId}${keep.size ? `?${keep}` : ""}`;
  const tone = toneOf(totals.sold, totals.target, pace);
  // A team that sells (MedReps, team leads, a target or a sale) shows its sales; the others (Supply
  // Chain, Ops & Finance; Management) their desk work instead.
  const selling =
    totals.sold > 0 ||
    (totals.target ?? 0) > 0 ||
    data.seats.some((seat) =>
      /medrep|team lead|sales|online/i.test(`${seat.moduleLabel} ${seat.title}`),
    );
  const deskTeam = data.seats.some((seat) => /management|finance|dispatch|inventory|pharmac/i.test(`${seat.moduleLabel} ${seat.title}`));
  const kinds = (kind: TeamNeed["kind"]) => data.needs.filter((need) => need.kind === kind).length;
  // The low scores are in Team performance (29 Nov): by seat for the table; the list beside Who sold
  // most keeps the stuck orders, late payments and empty seats.
  const lowBySeat = new Map<number, TeamNeed[]>();
  for (const need of data.needs)
    if (need.kind === "score" && need.seatId !== null) lowBySeat.set(need.seatId, [...(lowBySeat.get(need.seatId) ?? []), need]);
  // Everyone once (29 Nov): the header's "15 people", Team performance's Everyone and the cards.
  const everyoneOnce = oncePerPerson(data.seats).filter((seat) => seat.person);
  const lowPeople = everyoneOnce.filter((seat) => lowOf(seat, lowBySeat).length > 0).length;
  const otherNeeds = data.needs.filter((need) => need.kind !== "score");
  // The list's title says what it holds (28 Nov: "Stuck in your team" stood over low scores only).
  const needWords = [
    kinds("sent_back") + kinds("held") + kinds("late") ? "stuck orders" : null,
    kinds("overdue") ? "late payments" : null,
    kinds("vacant") ? "empty seats" : null,
  ].filter((one): one is string => Boolean(one));
  const needList = needWords.length > 1 ? `${needWords.slice(0, -1).join(", ")} and ${needWords[needWords.length - 1]}` : (needWords[0] ?? "");
  const needTitle =
    needWords.length === 0
      ? "Stuck in your team"
      : needList === "stuck orders"
        ? "Stuck orders (you chase, the desk decides)"
        : `${needList.charAt(0).toUpperCase()}${needList.slice(1)}`;
  // The boxes right under the one looked at (or the lead's own boxes, when they lead several):
  // each a card that opens it, so the CEO goes company → business → team → person.
  const parentOf = new Map(data.units.map((one) => [one.id, one.parentId]));
  const within = (top: number, unitId: number) => {
    for (let at: number | null | undefined = unitId; at != null; at = parentOf.get(at))
      if (at === top) return true;
    return false;
  };
  const seatsUnder = (top: number) => data.seats.filter((seat) => within(top, seat.unitId));
  const below =
    data.rootIds.length > 1
      ? data.units.filter((one) => data.rootIds.includes(one.id))
      : data.units.filter((one) => one.parentId !== null && data.rootIds.includes(one.parentId));
  const teams = below.filter((one) => seatsUnder(one.id).length > 0);
  const dates = new URLSearchParams();
  for (const key of ["from", "to"]) if (params.get(key)) dates.set(key, params.get(key) as string);
  const unitHref = (unitId: number) =>
    `/my-team?${new URLSearchParams([["unit", String(unitId)], ...dates])}`;
  const deep = teams.length > 0 && data.rootIds.length === 1;
  const own = deep ? data.seats.filter((seat) => data.rootIds.includes(seat.unitId)) : data.seats;
  // A box that holds only its lead (Javed's own people were himself alone, "Its own people (1)")
  // shows everyone under it from the start.
  const showEveryone = everyone ?? own.every((seat) => seat.lead);
  // The cards: each person once, then the empty seats, said apart (29 Nov).
  const cards = oncePerPerson(showEveryone || !deep ? data.seats : own);
  const people = cards.filter((seat) => seat.person);
  // As the header's "8 empty seats" (the board's vacant): no holder, someone covering or not.
  const emptySeats = cards.filter((seat) => !seat.person);
  const allOnce = oncePerPerson(data.seats);
  const showAll = chartAll ?? !(deep || data.seats.length > 24);
  // Every seat on the chart while "See all" is on: the HQs are the seats with one, never a lead's
  // (the company tree's count, so the button says the same number as the tree's).
  const chartWhole = allHqs !== null || showAll;
  // A phone's frame is narrow: "See all" puts each box's HQs one under another there.
  const narrow = typeof window !== "undefined" && window.innerWidth < 640;
  const hqCount = data.seats.filter((seat) => seat.area && !seat.lead).length;
  const whole = me?.role === "ceo" || me?.role === "admin";
  const places = placesOrders(me);
  const rootLead = data.seats.find((seat) => data.rootIds.includes(seat.unitId) && seat.lead);
  // One step up from a team: the box above it, else my own team (or the company).
  const above = data.path.length > 1 ? data.path[data.path.length - 2] : null;
  const upHref = above ? unitHref(above.id) : `/my-team${dates.size ? `?${dates}` : ""}`;
  const upName = above
    ? `Back to ${above.name}`
    : whole
      ? "Back to the company"
      : "Back to my team";
  // Everyone who sold or placed something (a lead who sells counts too), most sold first; placed
  // orders say what is still on its way to being sold.
  const leaders = allOnce
    .filter((seat) => seat.person && (!seat.lead || seat.sold > 0 || seat.placedValue > 0))
    .sort((a, b) => b.sold - a.sold || b.placedValue - a.placedValue)
    .map((seat) => {
      const hq = hqOfSeat(seat);
      return {
        key: seat.seatId,
        label: hq ?? seat.person?.name ?? "",
        sub: [
          hq ? seat.person?.name : null,
          seat.lead ? "Lead" : null,
          seat.login,
          seat.placedValue ? `placed ${shortPeso(seat.placedValue)}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        value: seat.sold,
        mark: seat.target,
        tone: TONE[toneOf(seat.sold, seat.target, pace)].bar,
        // Pressed anywhere, a row opens the person's page.
        to: seatHref(seat.seatId),
      };
    });
  const rangeWords =
    data.from === data.to ? short(data.from) : `${short(data.from)} – ${short(data.to)}`;

  return (
    <div
      className={`mx-auto w-full max-w-screen-2xl space-y-5 ${query.isPlaceholderData ? "opacity-60" : ""}`}
    >
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          {(unit || data.path.length > 1) && (
            <nav
              aria-label="Where you are"
              className="mb-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-500"
            >
              {unit && (
                // Up one level: the box above it (or the company / my own team).
                <Link
                  to={upHref}
                  title={upName}
                  aria-label={upName}
                  className="mr-1 grid size-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:border-emerald-300 hover:text-emerald-700"
                >
                  <ChevronLeft className="size-3.5" />
                </Link>
              )}
              {unit && !whole ? (
                <Link
                  to={`/my-team${dates.size ? `?${dates}` : ""}`}
                  className="hover:text-emerald-700 hover:underline"
                >
                  {ownName}
                </Link>
              ) : null}
              {data.path.map((one, n) => (
                <span key={one.id} className="flex items-center gap-1">
                  {(n > 0 || unit) && <ChevronRight className="size-3" />}
                  {n === data.path.length - 1 ? (
                    <span className="font-semibold text-slate-700">{one.name}</span>
                  ) : (
                    <Link to={unitHref(one.id)} className="hover:text-emerald-700 hover:underline">
                      {one.name}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
          )}
          <h1 className="text-[22px] sm:text-[24px] leading-tight font-semibold tracking-tight text-slate-900">
            {data.viewing ?? ownName}
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            {[
              // Looking into a box: who leads it; else whose team this is.
              unit
                ? // A box with no lead seat of its own (HOSP) is under the lead of the box above it.
                  !rootLead && leadAbove
                  ? `Under ${leadAbove}`
                  : `Led by ${rootLead?.person?.name ?? (rootLead?.acting ? `${rootLead.acting.name} (covering)` : "nobody yet")}`
                : data.lead.units.length && !whole
                  ? `${data.lead.name} · leads ${data.lead.units.join(", ")}`
                  : null,
              // The teams under it, as the team cards below (28 Nov: "15 people in 3 teams" counted
              // Prescription Business itself beside its two, RX Business and MD Telesales).
              `${counted(totals.people, "person", "people")} in ${counted(teams.length || data.units.length, "team")}`,
              totals.vacant ? `${totals.vacant} empty seat${totals.vacant === 1 ? "" : "s"}` : null,
              ...(unit ? [] : data.lead.covering.map((seat) => `covering ${seat}`)),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* "Change its people" stood here (the CEO looking into a box): this page reads a team, it
              doesn't staff it (Aryan, 7 Dec: "this should not be here"). Who sits where is changed on
              the Company tree, one press away: Tree. */}
          {/* Less used views: icons, named on hover (the same people as a tree, and the Philippines map,
              30 Nov: it replaced the old map). */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm" role="group" aria-label="Other views">
            {[
              { to: "/targets", label: "Targets", Icon: Target },
              { to: `/company/sales${unit ? `?unit=${unit}` : ""}`, label: "Tree", Icon: Network },
              { to: "/places", label: "Map", Icon: MapIcon },
            ].map(({ to, label, Icon }) => (
              <Link
                key={label}
                to={to}
                title={label}
                aria-label={label}
                className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <Icon className="size-4" />
              </Link>
            ))}
          </div>
          {places && (
            <Link to="/orders/new" className={PRIMARY_SM}>
              <Plus className="size-4" /> New order
            </Link>
          )}
        </div>
      </header>

      {/* The hub's switch: All · each team by its lead, one press turns the whole page. */}
      {unit && rootLead && !rootLead.person && (
        <Notice
          icon={UserRoundX}
          title={
            <>
              Nobody leads {data.viewing}
              {rootLead.acting ? `; ${rootLead.acting.name} covers it` : ""}.
            </>
          }
          actions={
            whole ? (
              <Link to={`/people?unit=${unit}`} className="text-sm font-semibold underline">
                Fill the seat in Teams & people
              </Link>
            ) : null
          }
        />
      )}
      {/* What the page looks at: the team and the days, side by side. */}
      <div className="flex flex-wrap items-center gap-2">
        <TeamSwitch />
        <RangePicker />
      </div>

      {/* A team that moves orders (Management, Finance, Dispatch, Inventory) by its desk work; an
          office team (IT, HR, Digital Marketing, Regulatory) by its work logs. */}
      {!selling && deskTeam && (
        <DeskWork personIds={data.seats.flatMap((seat) => (seat.person ? [seat.person.id] : []))} />
      )}
      {!selling && !deskTeam && (
        <OfficeWork
          unit={unit}
          people={data.seats.flatMap((seat) => (seat.person ? [{ id: seat.person.id, name: seat.person.name, title: seat.title }] : []))}
        />
      )}
      {selling && (
        <section
          aria-label={`The team, ${rangeWords}`}
          className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6"
        >
          <Tile
            icon={null}
            tint=""
            label="Sold (invoiced)"
            value={shortPeso(totals.sold)}
            title={exactPeso(totals.sold)}
            note={
              totals.target
                ? `${TONE[tone].word} · target ${shortPeso(totals.target)}`
                : "No targets set"
            }
          >
            <Ring
              share={totals.target ? totals.sold / totals.target : null}
              pace={pace}
              color={TONE[tone].ring}
              size={48}
            >
              {totals.target ? `${Math.round((totals.sold / totals.target) * 100)}%` : "—"}
            </Ring>
          </Tile>
          <Tile
            icon={<HandCoins className="size-5" />}
            tint="bg-teal-50 text-teal-700"
            label="Money collected"
            value={shortPeso(totals.collected)}
            title={exactPeso(totals.collected)}
            note="Paid by customers"
          />
          <Tile
            icon={<ShoppingCart className="size-5" />}
            tint="bg-emerald-50 text-emerald-700"
            label="Orders placed"
            value={count(totals.placed)}
            note={`${shortPeso(totals.placedValue)}${totals.placed ? ` · avg ${shortPeso(totals.placedValue / totals.placed)}` : ""}`}
          />
          <Tile
            icon={<Truck className="size-5" />}
            tint="bg-sky-50 text-sky-700"
            label="Delivered"
            value={count(totals.delivered)}
            // On their way is on the road (shipped), as "Orders right now" says it; the rest still in
            // the office, said so (29 Nov, the re-check: "2 on their way now" were both at Management
            // or Finance, "On the road 0" beside it).
            note={[
              `${count(data.stagesNow.road)} on the road now`,
              data.stagesNow.management + data.stagesNow.finance + data.stagesNow.dispatch
                ? `${count(data.stagesNow.management + data.stagesNow.finance + data.stagesNow.dispatch)} not shipped yet`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <Tile
            icon={<UserPlus className="size-5" />}
            tint="bg-violet-50 text-violet-700"
            label="Customers added"
            value={count(totals.newCustomers)}
            // A lead's own customers count too, in no HQ (28 Nov, "His own line").
            note="In their HQs and own work"
          />
          <Tile
            icon={<Banknote className="size-5" />}
            tint={totals.overdue ? "bg-rose-50 text-rose-600" : "bg-slate-50 text-slate-600"}
            label="Customers owe"
            value={shortPeso(totals.owed)}
            title={exactPeso(totals.owed)}
            // Paid in advance and not checked by Finance yet: not owed, named apart (29 Nov). A
            // guarantee letter is one way of paying (Aryan, 29 Nov): in the one figure, no line of its own.
            note={`${totals.overdue ? `${shortPeso(totals.overdue)} past due` : "Nothing past due"}${
              totals.awaitingCheck?.orders ? ` · ${shortPeso(totals.awaitingCheck.amount)} paid in advance, Finance checking it, apart` : ""
            }`}
          />
        </section>
      )}

      {/* Everyone in one table, right under the six figures, the charts after it (28 Nov, the flow:
          it sat below the charts, the team chart and the cards). Only its place changed. */}
      {selling && (
        <section ref={tableAt} className="scroll-mt-4">
          <Panel
            title="Team performance"
            note={`${everyoneOnce.filter((seat) => seat.today > 0).length} of ${everyoneOnce.length} sold today · ${rangeWords}`}
          >
            {/* Everyone, or only the low scores, with what is low (29 Nov: their own list folded in). */}
            {lowPeople > 0 && (
              <div className="-mt-1 mb-3 flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold" role="tablist" aria-label="Who">
                  {(
                    [
                      [false, `Everyone (${everyoneOnce.length})`],
                      [true, `Low scores (${lowPeople})`],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={label}
                      type="button"
                      role="tab"
                      aria-selected={onlyLow === value}
                      onClick={() => showLow(value)}
                      className={`rounded-md px-2.5 py-1 ${onlyLow === value ? `bg-white shadow-sm ${value ? "text-rose-700" : "text-slate-900"}` : "text-slate-500 hover:text-slate-800"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500">
                  {onlyLow ? "Below 60 this month, a gate failing or an improvement plan due · press one for their scorecard" : "A red mark opens their scorecard"}
                </span>
              </div>
            )}
            <PerformanceTable
              seats={everyoneOnce}
              units={data.units}
              pace={pace}
              seatHref={seatHref}
              low={lowBySeat}
              onlyLow={onlyLow && lowPeople > 0}
            />
          </Panel>
        </section>
      )}

      {selling && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel
            title="Day by day"
            note={
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-emerald-100" /> Placed
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-emerald-600" /> Sold
                </span>
                {rangeWords}
              </span>
            }
          >
            <DayBars days={data.daily} />
          </Panel>
          <Panel title="Orders right now" note={`${totals.stopped} stopped`}>
            <Donut
              label="open"
              middle={String(totals.waiting + totals.stopped)}
              slices={[
                { label: "At Management", value: data.stagesNow.management, color: "#8b5cf6" },
                { label: "With Finance", value: data.stagesNow.finance, color: "#f59e0b" },
                { label: "Packing", value: data.stagesNow.dispatch, color: "#0ea5e9" },
                { label: "On the road", value: data.stagesNow.road, color: "#14b8a6" },
                { label: "On hold", value: data.stagesNow.held, color: "#f43f5e" },
                { label: "Sent back", value: data.stagesNow.sentBack, color: "#fbbf24" },
              ]}
            />
          </Panel>
        </div>
      )}

      <Panel
        title="The team"
        note={
          <span className="flex items-center gap-2">
            <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              {(
                [
                  [false, "Teams"],
                  [true, "Everyone"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setAllHqs(null);
                    setChartAll(value);
                  }}
                  className={`rounded-md px-2.5 py-1 ${chartWhole === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                >
                  {label}
                </button>
              ))}
            </span>
            Click a box to open it
          </span>
        }
      >
        {/* Opens readable; "See all 13 HQs" puts every HQ in view, pressed again back as it was
            (Aryan, 29 Nov: "all 11 should show, or a See all option comes and then the 11 show"). */}
        <ZoomBox
          height={allHqs !== null && narrow ? 700 : chartWhole ? 560 : 420}
          readable
          view={chartWhole ? "everyone" : "teams"}
          seeAll={
            hqCount > 0
              ? {
                  count: hqCount,
                  on: allHqs !== null,
                  toggle: () => {
                    if (allHqs) {
                      setChartAll(allHqs.before);
                      setAllHqs(null);
                    } else setAllHqs({ before: chartAll });
                  },
                }
              : null
          }
        >
          <TeamChart board={data} seatHref={seatHref} unitHref={unitHref} compact={!chartWhole} stacked={allHqs !== null ? (narrow ? 1 : 4) : 0} />
        </ZoomBox>
      </Panel>

      {teams.length > 0 && (
        <section aria-label="Teams" className="space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900">
            {deep
              ? `Teams in ${data.viewing ?? data.path[data.path.length - 1]?.name ?? "it"}`
              : "Your teams"}
            <span className="ml-2 text-xs font-normal text-slate-500">
              Open one to see its people, customers and orders
            </span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {teams.map((one) => (
              <DivisionCard
                key={one.id}
                unit={one}
                seats={seatsUnder(one.id)}
                pace={pace}
                picked={false}
                onPick={() => navigate(unitHref(one.id))}
              />
            ))}
          </div>
        </section>
      )}

      {selling && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Who sold most" note="Sold (invoiced); the line marks each target">
            {leaders.length ? (
              <>
                <Bars rows={allLeaders ? leaders : leaders.slice(0, FIRST_ROWS)} />
                <ShowAll all={leaders.length} shown={Math.min(FIRST_ROWS, leaders.length)} open={allLeaders} onToggle={() => setAllLeaders((now) => !now)} what="people" />
              </>
            ) : (
              <EmptyState small title="Nobody sold yet.">Who sold most shows here, against each target.</EmptyState>
            )}
          </Panel>
          <Panel
            title={needTitle}
            note={[
              kinds("sent_back") && `${kinds("sent_back")} sent back`,
              kinds("held") && `${kinds("held")} on hold`,
              kinds("late") && `${kinds("late")} late`,
              kinds("overdue") && `${kinds("overdue")} unpaid`,
              kinds("vacant") && `${kinds("vacant")} empty`,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <Needs
              needs={otherNeeds}
              seatHref={seatHref}
              hqOf={(seatId) => {
                const seat = data.seats.find((one) => one.seatId === seatId);
                return seat ? hqOfSeat(seat) : null;
              }}
              personOf={(seatId) => data.seats.find((one) => one.seatId === seatId)?.person?.id ?? null}
            />
            {/* The low scores were listed here; they are in Team performance now (29 Nov), a press away. */}
            {lowPeople > 0 && (
              <button
                type="button"
                onClick={() => showLow(true, true)}
                className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-rose-100 bg-rose-50/60 px-3 py-2 text-left text-[12.5px] text-rose-800 hover:bg-rose-50"
              >
                <span>
                  <b className="font-semibold">{counted(lowPeople, "low score")}</b> · in Team performance, with what is low
                </span>
                <span className="shrink-0 font-semibold">Show them →</span>
              </button>
            )}
          </Panel>
        </div>
      )}

      <section aria-label="People" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {deep && !showEveryone ? "Its own people" : "Everyone"}
            <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
              {people.length}
            </span>
            {/* Each person once, the empty seats said apart (29 Nov: "Everyone 123" beside 110 people
                and 8 empty seats, someone in two seats counted twice). */}
            {emptySeats.length > 0 && (
              <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                · {counted(emptySeats.length, "empty seat")}
              </span>
            )}
          </h2>
          {deep && (
            <button
              type="button"
              onClick={() => setEveryone(!showEveryone)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              {showEveryone ? "Only its own people" : `Show everyone under it (${allOnce.filter((seat) => seat.person).length})`}
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {(allCards ? cards : cards.slice(0, FIRST_CARDS)).map((seat) => (
            <PersonCard key={seat.seatId} seat={seat} pace={pace} to={seatHref(seat.seatId)} walk={cards.map((one) => one.seatId)} />
          ))}
        </div>
        {(cards.length > FIRST_CARDS || allCards) && (
          <button type="button" onClick={() => setAllCards((now) => !now)} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
            {allCards ? `Show the first ${FIRST_CARDS}` : `Show all ${cards.length} cards`}
          </button>
        )}
      </section>

      {selling && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel title="Medicines sold" note="Sold, by value without VAT">
            {data.topMedicines.length ? (
              <Bars
                rows={data.topMedicines.map((one) => ({
                  key: one.name,
                  label: one.name,
                  sub: `${count(one.qty)} pcs`,
                  value: one.value,
                }))}
                color="bg-sky-500"
              />
            ) : (
              <EmptyState small title="No order in these days.">The medicines sold show here, by value.</EmptyState>
            )}
          </Panel>
          <Panel title="Customers" note="By kind, with their orders">
            <Bars
              rows={data.byKind.map((one) => ({
                key: one.kind,
                label: KIND_WORD[one.kind] ?? one.kind,
                sub: `${counted(one.orders, "order")} · ${shortPeso(one.value)}`,
                value: one.customers,
                // Each kind opens its own list (28 Nov, the flow): Doctors & patients on that kind,
                // whose count is this one. Not inside one team's box: that list has no team switch,
                // so it would count the whole business's.
                to: unit ? undefined : `/customers?kind=${one.kind}`,
              }))}
              format={(value) => String(value)}
              color="bg-violet-500"
            />
          </Panel>
          {/* Office hours, as Speed counts them (Aryan, 29 Nov): the road's on the clock. */}
          <Panel title="Time at each step" note="Average in office hours, for orders that moved on">
            {data.stepTimes.length ? (
              <Bars
                rows={(["management", "finance", "dispatch", "road"] as const)
                  .map((step) => data.stepTimes.find((one) => one.step === step))
                  .filter((one): one is NonNullable<typeof one> => Boolean(one))
                  .map((one) => ({
                    key: one.step,
                    label: STEP_NAME[one.step],
                    sub: counted(one.orders, "order"),
                    value: Math.round(one.minutes),
                  }))}
                format={(minutes) => (minutes < 1 ? "<1m" : span(minutes))}
                color="bg-amber-500"
              />
            ) : (
              <EmptyState small title="No order moved on in these days.">The average time at each step shows here.</EmptyState>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

/** The statuses "Orders placed" counts: every order but one sent back (a draft) or cancelled. */
const PLACED = "pending_approval,finance_check,ready_for_invoice,ready_for_dispatch,packing,shipped,completed,on_hold,exception";

const STAGES: { key: MyOrderStage; label: string }[] = [
  { key: "all", label: "All" },
  { key: "sent_back", label: "Sent back" },
  { key: "management", label: "With Management" },
  { key: "finance", label: "With Finance" },
  { key: "dispatch", label: "Packing or on the way" },
  { key: "held", label: "On hold" },
  { key: "delivered", label: "Delivered this month" },
];

/** One seat of the team: who sits in it, their days picked, their orders and their customers. */
/** The pages a person's page may be opened from, for its way back (28 Nov, PLAN 272). */
const BACK_WORDS: [string, string][] = [
  ["/sales-vs-target", "Sales vs target"],
  ["/headquarters", "Headquarters"],
  ["/team-scores", "Scorecards"],
  ["/collections", "Collections"],
  ["/targets", "Targets"],
  ["/sales-performance", "Sales performance"],
];

export function TeamSeatPage() {
  const { id } = useParams();
  // Opened from another page (Sales vs target…): its way back goes there, not to Whole business;
  // and its Previous / Next walk that page's own people in its order, when it gave them (28 Nov).
  const opened = useLocation().state as { from?: string; walk?: number[] } | null;
  const from = opened?.from ?? null;
  const me = useMe().data;
  const places = placesOrders(me);
  const [params, setParams] = useSearchParams();
  const unit = params.get("unit");
  const tab = params.get("tab") === "customers" ? "customers" : "orders";
  const stage = (params.get("stage") ?? "all") as MyOrderStage;
  const page = Number(params.get("page")) || 1;
  const board = useBoard(unit, params.get("from"), params.get("to"));
  // "Orders placed" pressed: the orders it counted, placed in the days shown, none sent back or
  // cancelled (28 Nov, the flow: each tile opens what it counts, as the Homes' figures do).
  const placedIn = params.get("counted") === "placed" && board.data ? { from: board.data.from, to: board.data.to } : null;
  const orders = useQuery({
    queryKey: ["orders", "mine", "seat", id, stage, page, placedIn?.from ?? "", placedIn?.to ?? ""],
    queryFn: () =>
      api<MyOrders>(
        `/api/orders/mine?seat=${id}&stage=${stage}&page=${page}${placedIn ? `&from=${placedIn.from}&to=${placedIn.to}&statuses=${PLACED}` : ""}`,
      ),
    enabled: tab === "orders" && params.get("counted") !== "sold" && (params.get("counted") !== "placed" || Boolean(placedIn)),
    placeholderData: (previous) => previous,
  });
  // "Sold" pressed (Aryan, 30 Nov): the invoices it counted in the days shown, adding up to it.
  const soldShown = tab === "orders" && params.get("counted") === "sold";
  const sold = useQuery({
    queryKey: ["team", "seat", id, "sold", board.data?.from ?? "", board.data?.to ?? ""],
    queryFn: () => api<SeatSold>(`/api/team/seat/${id}/sold?from=${board.data?.from}&to=${board.data?.to}`),
    enabled: soldShown && Boolean(board.data),
  });
  // The tabs, where a pressed tile brings the page.
  const tabsAt = useRef<HTMLDivElement>(null);
  // A lead's own work (a lead's seat, no HQ): their own customers, those they added and those they
  // ordered for, not an HQ's (28 Nov, "His own line": Javed's page said "No customer in this area").
  const shown = board.data?.seats.find((one) => String(one.seatId) === id);
  const ownLine = Boolean(shown?.lead && !shown.area);
  // "They owe" pressed: the customers who owe, what each owes, adding up to the tile (28 Nov, the flow).
  const owing = tab === "customers" && params.get("counted") === "owed";
  // An HQ's customers come 50 a page (28 Nov, the flow: the tab listed the first 50 of them only).
  const customers = useQuery({
    queryKey: ["customers", "seat", id, ownLine, ownLine ? 1 : page],
    queryFn: () =>
      ownLine ? api<SeatCustomers>(`/api/team/seat/${id}/customers`) : api<CustomerList>(`/api/customers?seat=${id}&page=${page}`),
    enabled: tab === "customers" && !owing && Boolean(shown),
  });
  const owed = useQuery({
    queryKey: ["team", "seat", id, "owed"],
    queryFn: () => api<SeatOwed>(`/api/team/seat/${id}/owed`),
    enabled: owing && Boolean(shown),
  });
  if (!board.data) return <PageState query={board} what="the seat" />;
  const keep = new URLSearchParams();
  for (const key of ["unit", "from", "to"])
    if (params.get(key)) keep.set(key, params.get(key) as string);
  const elsewhere = from && !from.startsWith("/my-team") ? from : null;
  const back = elsewhere ?? `/my-team${keep.size ? `?${keep}` : ""}`;
  // The Home's own address is /home (with its month, maybe): "Home", not "Back".
  const backWord = elsewhere
    ? ["/", "/home"].includes(elsewhere.split("?")[0] ?? "")
      ? "Home"
      : (BACK_WORDS.find(([path]) => elsewhere.startsWith(path))?.[1] ?? "Back")
    : null;
  const seat = shown;
  if (!seat)
    return (
      <div className="mx-auto max-w-md space-y-3 py-10 text-center">
        <p className="text-sm text-slate-600">This seat isn't in your team.</p>
        <Link to={back} className="text-sm font-semibold text-emerald-700 hover:underline">
          Back to my team
        </Link>
      </div>
    );
  const { pace } = board.data;
  const tone: Tone = seat.person ? toneOf(seat.sold, seat.target, pace) : "vacant";
  const share = seat.target ? seat.sold / seat.target : null;
  const unitName = board.data.units.find((one) => one.id === seat.unitId)?.name ?? "";
  // A tab, a chip or a tile pressed keeps the way back and the Previous / Next the page was opened
  // with (28 Nov, the flow: a press dropped them, and Back said "Whole business").
  const set = (next: Record<string, string | null>) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        for (const [key, value] of Object.entries(next))
          value ? out.set(key, value) : out.delete(key);
        return out;
      },
      { replace: true, state: opened },
    );
  const data = orders.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const listed = !ownLine && customers.data ? (customers.data as CustomerList) : null;
  const customerPages = listed ? Math.max(1, Math.ceil(listed.total / listed.pageSize)) : 1;
  // A tile pressed: its list in the tabs, the page brought to them (28 Nov, the flow).
  const openTab = (next: Record<string, string | null>) => {
    set({ ...next, page: null });
    tabsAt.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // The Delivered tile and the "Delivered this month" tab count the same orders when the days shown
  // are this month's (the first look); another range's deliveries have no tab of their own.
  const deliveredThisMonth =
    board.data.from === `${board.data.today.slice(0, 7)}-01` && board.data.to >= board.data.today;
  const days = board.data.daily.map((one, n) => ({
    ...one,
    sold: seat.spark[n] ?? 0,
    placed: 0,
    collected: 0,
  }));

  // The hub's ‹ Previous / Next ›: through the people of the page it was opened from, in its order
  // (Sales vs target's rows, Headquarters' HQs…, 28 Nov: it said "1 of 16" beside Sales vs target's
  // 14 rows); else through the team's people, in Team performance's order.
  const walk = opened?.walk?.includes(seat.seatId) ? opened.walk : null;
  const order = walk
    ? walk.flatMap((seatId) => board.data.seats.filter((one) => one.seatId === seatId))
    : board.data.seats.filter((one) => one.person).sort((a, b) => b.sold - a.sold || b.today - a.today);
  const at = order.findIndex((one) => one.seatId === seat.seatId);
  const near = (step: number) => (at < 0 ? undefined : order[at + step]);
  const hrefOf = (seatId: number) => `/my-team/seat/${seatId}${keep.size ? `?${keep}` : ""}`;
  // The next page keeps the way back and the walk.
  const carry = elsewhere || walk ? { ...(elsewhere ? { from: elsewhere } : {}), ...(walk ? { walk } : {}) } : undefined;
  // What to talk about with them (the hub's "For the coaching talk"), from their figures.
  const daysLeft = Math.max(
    0,
    Math.round(
      (Date.parse(`${board.data.targetTo ?? board.data.to}T00:00:00Z`) - Date.parse(`${board.data.today}T00:00:00Z`)) /
        86_400_000,
    ),
  );
  const stopped = seat.stages.held + seat.stages.sentBack;
  const talk = seat.person
    ? [
        seat.target
          ? seat.sold >= seat.target
            ? `Target reached: ${shortPeso(seat.sold)} of ${shortPeso(seat.target)}.`
            : `Needs ${shortPeso(seat.target - seat.sold)} more to reach the target (${daysLeft} day${daysLeft === 1 ? "" : "s"} left).`
          : "No target set for these days: set it on Targets.",
        stopped
          ? `${stopped} order${stopped === 1 ? "" : "s"} stopped (on hold or sent back): see why below.`
          : "Nothing stopped.",
        `${seat.newCustomers} customer${seat.newCustomers === 1 ? "" : "s"} added in these days.`,
        // One figure owed, however it is paid: a guarantee letter is one way of paying (Aryan, 29 Nov).
        seat.owed
          ? `${shortPeso(seat.owed)} owed by their customers${seat.overdue ? `, ${shortPeso(seat.overdue)} of it past due` : ""}.`
          : "Their customers owe nothing.",
        // Their last order placed in this CRM (Zoho's history counts in Sold, not here).
        seat.lastOrderAt ? `Last order placed ${short(manilaDay(seat.lastOrderAt))}.` : null,
      ].filter((line): line is string => Boolean(line))
    : [];

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={back}
          className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
        >
          <ChevronLeft className="size-4" /> {backWord ?? board.data.viewing ?? menuNameOf(me, "/my-team") ?? "My team"}
        </Link>
        {order.length > 1 && at >= 0 && (
          <div className="flex items-center gap-1 text-sm">
            {near(-1) ? (
              <Link
                to={hrefOf(near(-1)?.seatId as number)}
                state={carry}
                className="rounded-lg px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100"
                title={near(-1)?.person?.name}
              >
                ‹ Previous
              </Link>
            ) : null}
            <span className="text-xs text-slate-400 tabular-nums">
              {at + 1} of {order.length}
            </span>
            {near(1) ? (
              <Link
                to={hrefOf(near(1)?.seatId as number)}
                state={carry}
                className="rounded-lg px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100"
                title={near(1)?.person?.name}
              >
                Next ›
              </Link>
            ) : null}
          </div>
        )}
      </div>
      {talk.length > 0 && (
        <Notice icon={MessageCircle} title={<h2>For the coaching talk</h2>}>
          <ul className="list-disc space-y-0.5 pl-5">
            {talk.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Notice>
      )}
      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Ring share={share} pace={pace} color={TONE[tone].ring} size={64}>
              {share === null ? "—" : `${Math.round(share * 100)}%`}
            </Ring>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-[22px] sm:text-[24px] font-semibold tracking-tight text-slate-900">
                {[hqOfSeat(seat), seat.person?.name ?? "Nobody sits here yet"].filter(Boolean).join(" · ")}
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${TONE[tone].pill}`}
                >
                  {TONE[tone].word}
                </span>
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {[
                  seat.title,
                  unitName,
                  seat.area && !hqOfSeat(seat) ? seat.area.name : null,
                  seat.area?.cities.length ? seat.area.cities.join(", ") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600">
                {seat.login && <span className="font-mono text-slate-500">Login {seat.login}</span>}
                {seat.person?.phone && (
                  <a
                    href={`tel:${seat.person.phone}`}
                    className="inline-flex items-center gap-1.5 hover:text-emerald-700"
                  >
                    <Phone className="size-3.5" /> {seat.person.phone}
                  </a>
                )}
                {seat.person?.email && (
                  <a
                    href={`mailto:${seat.person.email}`}
                    className="inline-flex items-center gap-1.5 hover:text-emerald-700"
                  >
                    <Mail className="size-3.5" /> {seat.person.email}
                  </a>
                )}
                {seat.person?.since && (
                  <span className="text-slate-400">
                    In this seat since {dayHeading(seat.person.since)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {seat.person && (me?.role === "ceo" || me?.role === "admin") && !me.viewedBy && (
              <button
                type="button"
                onClick={() => seat.person && lookAs(seat.person.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                title="Open the CRM as they see it, read only"
              >
                <Eye className="size-4" /> See as {seat.person.name.split(" ")[0]}
              </button>
            )}
            {places && (
              // Their order, not the reader's own (28 Nov, the walk: it opened Javed's own form, his
              // Division and no HQ): the form starts with this person as "Whose order is it?".
              <Link to={seat.person && !seat.lead ? `/orders/new?for=${seat.person.id}` : "/orders/new"} className={PRIMARY_SM}>
                <Plus className="size-4" /> New order
              </Link>
            )}
          </div>
        </div>
        {!seat.person && (
          <Notice className="mt-3" icon={UserRoundX} title={<>Nobody sits in this seat{seat.acting ? `; ${seat.acting.name} covers it` : ""}.</>}>
            Its customers wait with the team lead, who orders for them. The CEO fills the seat in Teams
            & people.
          </Notice>
        )}
      </section>

      <RangePicker />

      {/* Three across until the screen is wide enough for six, as Whole business's own figures:
          six across at 1366 cut every second line (28 Nov). Each count opens what it counted (28
          Nov, the flow), in the tabs just under them: their orders, their customers, and the
          customers who owe them, customer by customer. */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <Tile
          icon={<ShoppingCart className="size-5" />}
          tint="bg-emerald-50 text-emerald-700"
          label="Sold"
          value={shortPeso(seat.sold)}
          note={seat.target ? `of ${shortPeso(seat.target)} target` : "No target"}
          onPress={() => openTab({ tab: null, stage: null, counted: "sold" })}
        />
        <Tile
          icon={<HandCoins className="size-5" />}
          tint="bg-teal-50 text-teal-700"
          label="Collected"
          value={shortPeso(seat.collected)}
          note="Paid by customers"
        />
        <Tile
          icon={<Package className="size-5" />}
          tint="bg-sky-50 text-sky-700"
          label="Orders placed"
          value={count(seat.placed)}
          note={shortPeso(seat.placedValue)}
          onPress={() => openTab({ tab: null, stage: null, counted: "placed" })}
        />
        <Tile
          icon={<Truck className="size-5" />}
          tint="bg-sky-50 text-sky-700"
          label="Delivered"
          value={count(seat.delivered)}
          // How long in office hours, as Speed counts it (29 Nov): the road's on the clock.
          note={
            seat.oldest
              ? `Oldest open ${seat.oldest.minutes != null ? took(seat.oldest.minutes) : waited(seat.oldest.since)} ${STEP_SHORT[seat.oldest.status] ?? ""}${
                  seat.oldest.minutes != null && seat.oldest.status !== "shipped" ? " (office hours)" : ""
                }`
              : "Nothing waiting"
          }
          // Its tab, "Delivered this month", counts what this tile does when the days are this month's.
          onPress={deliveredThisMonth ? () => openTab({ tab: null, stage: "delivered", counted: null }) : undefined}
        />
        <Tile
          icon={<UserPlus className="size-5" />}
          tint="bg-violet-50 text-violet-700"
          label="Customers"
          value={count(seat.customers)}
          note={`+${seat.newCustomers} added`}
          onPress={() => openTab({ tab: "customers", stage: null, counted: null })}
        />
        <Tile
          icon={<Banknote className="size-5" />}
          tint={seat.overdue ? "bg-rose-50 text-rose-600" : "bg-slate-50 text-slate-600"}
          label="They owe"
          value={shortPeso(seat.owed)}
          // One figure, however it is paid (29 Nov: a guarantee letter is one way of paying).
          note={seat.overdue ? `${shortPeso(seat.overdue)} past due` : "Nothing past due"}
          onPress={() => openTab({ tab: "customers", stage: null, counted: "owed" })}
        />
      </section>

      {/* Their orders and customers right under the figures, so they read with no scroll; the day
          by day chart after them (28 Nov, the flow: the chart stood between). */}
      <div ref={tabsAt} className="flex scroll-mt-20 gap-1 border-b border-slate-200">
        {(["orders", "customers"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => set({ tab: key === "orders" ? null : key, stage: null, page: null, counted: null })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === key ? "border-emerald-600 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {key === "orders" ? "Orders" : `Customers · ${seat.customers}`}
          </button>
        ))}
      </div>

      {soldShown ? (
        !sold.data ? (
          <PageState query={sold} what="the invoices they sold" />
        ) : (
          <div className="space-y-4">
            {/* What "Sold" counted, with the way back to all their orders (30 Nov). */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
              <span>
                Sold · {sold.data.from === sold.data.to ? short(sold.data.from) : `${short(sold.data.from)} – ${short(sold.data.to)}`} ·{" "}
                {counted(sold.data.rows.length, "invoice")} · <span title={exactPeso(sold.data.total)}>{shortPeso(sold.data.total)}</span> without VAT
              </span>
              <button type="button" onClick={() => set({ counted: null, page: null })} className="font-semibold underline underline-offset-2">
                Show all their orders
              </button>
            </div>
            <section className={`${CARD} overflow-hidden`}>
              {sold.data.rows.length === 0 ? (
                <EmptyState title="Nothing sold in these days.">Their invoices in the days picked show here, each with its value without VAT.</EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {sold.data.rows.map((row) => {
                    const inside = (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">{row.customer || "—"}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {row.invoice}
                            {row.orderCode ? ` · order ${row.orderCode}` : ""} · {short(row.day)}
                            {row.source === "zoho" ? " · Zoho's history" : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums" title={exactPeso(row.sales)}>
                          {shortPeso(row.sales)}
                        </span>
                      </>
                    );
                    const link = row.orderId ? `/orders/${row.orderId}` : row.customerId ? `/customers/${row.customerId}` : null;
                    return (
                      <li key={`${row.source}-${row.invoice}-${row.day}`}>
                        {link ? (
                          <Link to={link} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50">
                            {inside}
                          </Link>
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">{inside}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )
      ) : tab === "orders" ? (
        !data ? (
          <PageState query={orders} what="the seat's orders" />
        ) : (
          <div className={`space-y-4 ${orders.isPlaceholderData ? "opacity-60" : ""}`}>
            {placedIn ? (
              // What "Orders placed" counted, with the way back to all their orders (as a Home's
              // figure opens My orders). An order Zoho kept is counted above, not listed here.
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
                <span>
                  Orders placed · {placedIn.from === placedIn.to ? short(placedIn.from) : `${short(placedIn.from)} – ${short(placedIn.to)}`} ·{" "}
                  {count(data.total)}
                  {seat.placed > data.total ? ` · ${count(seat.placed - data.total)} more placed in Zoho, counted above, not listed` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => set({ counted: null, page: null })}
                  className="font-semibold underline underline-offset-2"
                >
                  Show all their orders
                </button>
              </div>
            ) : (
              <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
                {STAGES.map((one) => {
                  const picked = one.key === data.stage;
                  return (
                    <button
                      key={one.key}
                      type="button"
                      onClick={() => set({ stage: one.key === "all" ? null : one.key, page: null })}
                      className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${picked ? "bg-brand text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}
                    >
                      {one.label}
                      <span
                        className={`rounded-full px-1.5 text-[10px] tabular-nums ${picked ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}
                      >
                        {count(data.counts[one.key])}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {data.cards.length === 0 ? (
              <div className={CARD}>
                {placedIn ? (
                  <EmptyState title="No order placed in these days.">Their orders placed in the days picked show here.</EmptyState>
                ) : (
                  <EmptyState title="No order here.">Orders in this tab show here. Try another tab.</EmptyState>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {data.cards.map((card) => (
                  <OrderCardItem
                    key={card.id}
                    card={card}
                    showRep={!seat.person}
                    manage={false}
                    busy={false}
                    onApprove={() => {}}
                    onResume={() => {}}
                    onAsk={() => {}}
                  />
                ))}
              </div>
            )}
            {pages > 1 && <Pager page={data.page} pages={pages} onPage={(next) => set({ page: String(next) })} />}
          </div>
        )
      ) : owing ? (
        !owed.data ? (
          <PageState query={owed} what="what their customers owe" />
        ) : (
          <div className="space-y-4">
            {/* What "They owe" counted, with the way back to all their customers. */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
              <span>
                Customers who owe · {count(owed.data.rows.length)} ·{" "}
                <span title={exactPeso(owed.data.owed)}>{shortPeso(owed.data.owed)}</span>
                {owed.data.overdue ? ` · ${shortPeso(owed.data.overdue)} past due` : " · nothing past due"}
              </span>
              <button
                type="button"
                onClick={() => set({ counted: null, page: null })}
                className="font-semibold underline underline-offset-2"
              >
                Show all their customers
              </button>
            </div>
            <section className={`${CARD} overflow-hidden`}>
              {owed.data.rows.length === 0 ? (
                <EmptyState title="Nobody owes them now.">Their customers who owe show here, with what each owes.</EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {owed.data.rows.map((row) => (
                    <li key={row.customerId}>
                      <Link
                        to={`/customers/${row.customerId}`}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">{row.name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {/* The way they pay when it is a guarantee letter, said as a way is (29 Nov:
                                one way, not a line apart). */}
                            {KIND_WORD[row.kind] ?? row.kind}
                            {row.agencyOwed ? ` · ${letterWay(row.agency)}` : ""} · {counted(row.invoices, "invoice")} · oldest{" "}
                            {short(row.oldestOn)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className="block text-sm font-semibold text-slate-900" title={exactPeso(row.owed)}>
                            {shortPeso(row.owed)}
                          </span>
                          <span className={`block text-xs ${row.overdue ? "font-semibold text-rose-600" : "text-slate-400"}`}>
                            {row.overdue ? `${shortPeso(row.overdue)} past due` : "not past due"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )
      ) : !customers.data ? (
        <PageState query={customers} what="the seat's customers" />
      ) : (
        <div className="space-y-4">
          <section className={`${CARD} overflow-hidden`}>
            {customers.data.rows.length === 0 ? (
              ownLine ? (
                <EmptyState title="No customer of their own yet.">The customers they add or order for themselves show here.</EmptyState>
              ) : (
                <EmptyState title={hqOfSeat(seat) ? "No customer in this HQ yet." : "No customer here yet."}>
                  The customers of this seat's HQ show here.
                </EmptyState>
              )
            ) : (
              <ul className="divide-y divide-slate-100">
                {customers.data.rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      to={`/customers/${row.id}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">
                          {row.name}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {[KIND_WORD[row.kind] ?? row.kind, row.specialty, row.city]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {counted(row.orders, "order")}
                        {row.lastOrderAt ? ` · last ${agoWords(row.lastOrderAt)}` : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {customerPages > 1 && <Pager page={page} pages={customerPages} onPage={(next) => set({ page: String(next) })} />}
        </div>
      )}

      <Panel title="Sold day by day">
        <DayBars days={days} />
      </Panel>
    </div>
  );
}

/** Page n of m, with the arrows: a person's orders and their HQ's customers. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <div className="flex items-center justify-end gap-2 text-xs text-slate-500">
      Page {page} of {pages}
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white disabled:opacity-40"
        aria-label="Previous page"
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white disabled:opacity-40"
        aria-label="Next page"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
