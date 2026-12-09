// My day in the field (SEFMED's Home, docs/PLAN.md 22), as one place that asks in order (Aryan,
// 23 Nov): 1 Start working (where do you work today, which town: picked from the country's list;
// starting also starts the CRM's attendance day), 2 "Where are you going now?" (today's visits,
// every kind together; someone not on the list is added right there), at the place I'm here and
// what happened, then the next one, 3 Stop working (the day report). The tiles stay under it. For
// a MedRep, and a team lead or head on their own calls; the CEO, Management and the Admin, who
// only look, go to the team's page.
//
// An Rx CHC's My day, rebuilt as the design (29 Nov, "mr-1"): today's route first (whom to see),
// then the day in a compact card (the same circle, its states and its sheet, smaller, with the
// day's figures beside it), the Now block as it was, Stop working, and every page of the day in
// small tiles with their numbers (four a row on a phone, six on a computer; KBLs and Hospitals
// behind "More", one press away). Other field reps keep the layout they had.

import type { MrHome, VisitCard, WorkType } from "@2mg/api/mr";
import { KIND_ONE, MEETING_WORDS, WORK_HINTS, WORK_TYPES, WORK_WORDS } from "@2mg/api/mr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Coffee,
  Ellipsis,
  Gauge,
  ListChecks,
  MapPin,
  PartyPopper,
  Plus,
  Receipt,
  ShoppingCart,
  Stethoscope,
  Store,
  Users,
} from "lucide-react";
import type { TileArt } from "./tile-art";
import { type ReactNode, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Notice } from "../notice";
import { useMe } from "../auth";
import { RxRoute, useRxDay } from "../sellers/rx-route";
import { Button, CARD, Dialog, PageState, Problem, peso, useAction } from "../ui";
import { ActionSheet, Ask, Choices, clockOf, FIELD, Initial, Label, shiftDay, StatePill, useFieldRep, useMenuLabel, useMrMe, whereAmI } from "./parts";
import { AddVisitsDialog } from "./plan";
import { TownPicker } from "./towns";

export function MrHomePage() {
  const mr = useMrMe();
  if (!mr.data) return <PageState query={mr} what="your day" />;
  if (!mr.data.access) return <NotInField />;
  if (mr.data.access === "viewer") return <Navigate to="/field/team" replace />;
  return <MrDay />;
}

function NotInField() {
  return (
    <div className={`${CARD} mx-auto mt-10 max-w-md px-6 py-10 text-center`}>
      <h1 className="text-[22px] sm:text-[24px] font-semibold text-slate-900 tracking-tight">The field</h1>
      <p className="mt-2 text-sm text-slate-600">The field's day is the MedReps' and their team leads'.</p>
    </div>
  );
}

/** One's own field day (a MedRep's; a team lead's or head's own calls too). */
export function MrDay() {
  const rx = useMe().data?.channel?.code === "RX";
  const query = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  const mr = useMrMe();
  const [placing, setPlacing] = useState<"start" | "menu" | "edit" | null>(null);
  const navigate = useNavigate();
  const queries = useQueryClient();
  const pause = useAction();
  // "Visit" (the route's, here or on the Home: ?call=<doctor>) is read here, whatever the day
  // stands at (29 Nov: pressed before Start working it opened nothing): a doctor already on today's
  // visits opens that visit; else the picker opens with him ticked, for today, or for tomorrow once
  // today's day is closed (the walk, 29 Nov: a visit went on a closed day). Not while another call
  // is open: that one is closed first.
  const [params, setParams] = useSearchParams();
  const callFor = Number(params.get("call")) || null;
  const [adding, setAdding] = useState(false);
  const data = query.data;
  const already = callFor && data ? data.visits.find((one) => one.client.id === callFor) : undefined;
  useEffect(() => {
    if (already) navigate(`/visits/${already.id}`, { replace: true });
  }, [already, navigate]);
  const takeBreak = () =>
    pause.run(async () => {
      const { place } = await whereAmI();
      await api("/api/mr/day/break", { body: { on: true, place } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
    });
  if (!data) return <PageState query={query} what="your day" />;
  const day = data.day;
  const c = data.counts;
  const left = c.open;
  const at = data.visits.find((one) => one.status === "planned" && one.checkedInAt);
  const closed = Boolean(day?.endedAt);
  const picking = data.can.work && (adding || (Boolean(callFor) && !already && !at));
  const stopAdding = () => {
    setAdding(false);
    if (callFor) {
      const next = new URLSearchParams(params);
      next.delete("call");
      setParams(next, { replace: true });
    }
  };
  // The team lead by their title: "Sales Coach Honey Cordero" (29 Nov, the walk: "Team lead").
  const lead = mr.data?.lead && mr.data.lead.id !== data.person.id ? mr.data.lead : null;
  const who = `${data.person.name}${lead ? ` · ${lead.title || "Team lead"} ${lead.name}` : ""}`;
  const dateWords = new Date(`${data.today}T00:00:00Z`).toLocaleDateString("en-PH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  const sheets = (
    <>
      <Problem message={pause.problem?.message} />
      {placing === "menu" && day && (
        <ActionSheet
          title="Your day"
          sub={`Working since ${clockOf(day.startedAt)} · ${WORK_WORDS[day.workType]}${day.cities.length ? ` · ${day.cities.join(", ")}` : ""}`}
          onClose={() => setPlacing(null)}
          actions={[
            { label: "I'm working somewhere else now", hint: "change the town", onPick: () => setPlacing("edit") },
            { label: "Take a break", onPick: takeBreak },
            { label: "Stop working for today", hint: "the day report", danger: true, onPick: () => navigate("/field/day-report") },
          ]}
        />
      )}
      {(placing === "start" || placing === "edit") && <PlaceDialog home={data} mode={placing} onClose={() => setPlacing(null)} />}
      {picking && (
        <AddVisitsDialog
          day={closed ? shiftDay(data.today, 1) : data.today}
          {...(closed ? { fixedDay: true } : { today: true, thenOpen: true })}
          {...(callFor ? { preset: [callFor], kind: "doctor" as const, keepPicker: true } : {})}
          onClose={stopAdding}
        />
      )}
    </>
  );
  // "Visit" pressed while at another customer: that visit is closed first.
  const waits =
    callFor && at && !already ? (
      <div className="rounded-2xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900 ring-1 ring-amber-200">
        You are at <b>{at.client.name}</b>: close that visit first, then press Visit again.
      </div>
    ) : null;

  if (rx)
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <RxRoute />
        <DayCard data={data} who={who} date={dateWords} onStart={() => setPlacing("start")} onEdit={() => setPlacing("menu")} onTomorrow={() => setAdding(true)} />
        {waits}
        {day && !day.endedAt && data.can.work && <Now data={data} onAdd={() => setAdding(true)} />}
        <SmallTiles data={data} />
        {sheets}
      </div>
    );

  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-3">
      {/* My day (Aryan, 28 Nov): no photo; Start working (or where the day stands) in a strip above
          the cards; the cards wide, each with its picture slanted on its right. */}
      <div className="relative">
        <div className="relative flex items-center justify-between text-left">
          <div>
            <h1 className="text-[22px] sm:text-[24px] leading-tight font-semibold tracking-tight text-ink">My day</h1>
            <div className="mt-0.5 text-[13px] text-slate-500">{who}</div>
          </div>
          <div className="text-right text-[13px] font-medium text-slate-700">{dateWords}</div>
        </div>
        <div className="relative mt-3 flex flex-col gap-3">
          <DayStrip data={data} onStart={() => setPlacing("start")} onEdit={() => setPlacing("menu")} />
          {/* The day's steps and what to do, above the cards (Aryan, 28 Nov). */}
          <Steps data={data} />
          {!day && data.can.work && (
            <div className="px-1 text-sm text-slate-600">
              Tap <b className="font-semibold text-slate-900">Start working</b>. It asks where you work today, then shows whom to visit, one
              after another.
              {data.visits.length > 0 && ` ${data.visits.length} visit${data.visits.length === 1 ? " is" : "s are"} planned for today.`}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <ArtTiles data={data} />
          </div>
        </div>
      </div>
      {closed && data.can.work && <TomorrowLine onAdd={() => setAdding(true)} />}
      {waits}

      {day && !day.endedAt && data.can.work && <Now data={data} onAdd={() => setAdding(true)} />}

      {day && (
        <div className="grid grid-cols-4 gap-2 text-center">
          <Figure label="Planned" value={c.planned} />
          <Figure label="Closed" value={c.done} tone="text-emerald-700" />
          <Figure label="Left" value={left} tone={left ? "text-amber-700" : undefined} />
          <Figure label="Ordered" value={c.bookedAmount ? peso(c.bookedAmount) : "—"} />
        </div>
      )}

      {sheets}
    </div>
  );
}

/** Once the day is closed, the next visit goes on tomorrow's list (29 Nov, the walk: Add visit put
 *  one on the closed day, which could not be started). */
function TomorrowLine({ onAdd }: { onAdd: () => void }) {
  return (
    <div className={`${CARD} flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-slate-600`}>
      <span>Today's day is closed. A visit you add now goes on tomorrow's list.</span>
      <Button small onClick={onAdd}>
        <Plus size={14} /> Add a visit for tomorrow
      </Button>
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={`${CARD} px-2 py-2.5`}>
      <div className={`text-lg leading-none font-bold ${tone ?? "text-slate-900"}`}>{value}</div>
      <div className="mt-1 text-[11px] font-semibold text-slate-500">{label}</div>
    </div>
  );
}

/** What each tile says and opens: its words are the title of the page it opens (the menu's word for
 *  it), and its number is what that page lists (29 Nov, the walk: MY KPIS opened "My score", LEAVES
 *  "My leave & forms", KOLS "My doctors" with 7 against 4). */
type TileSpec = { to: string; icon: typeof Users; label: string; tone: string; sub?: string };

function useTiles(data: MrHome): { main: TileSpec[]; more: TileSpec[] } {
  const rx = useMe().data?.channel?.code === "RX";
  // An Rx CHC's doctors are My doctors: its number is the one that page leads with, the doctors on
  // his list (/api/rx/day, the same list as the route).
  const rxDay = useRxDay(rx);
  const listed = rxDay.data?.doctors.filter((doctor) => doctor.tier).length;
  const visitsWord = useMenuLabel("/visits", "My visits");
  const t = data.tiles;
  const report = data.day ? (data.day.report.status === "seen" ? "seen" : data.day.report.status === "sent" ? "sent" : "not sent") : undefined;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const doctors: TileSpec = rx
    ? { to: "/rx/doctors", icon: Stethoscope, label: "My doctors", tone: "bg-pink-50 text-pink-700", sub: listed === undefined ? undefined : `${listed} on my list` }
    : { to: "/field/clients?kind=doctor", icon: Stethoscope, label: "Doctors (KOLs)", tone: "bg-pink-50 text-pink-700", sub: plural(t.doctors, "doctor", "doctors") };
  const firms: TileSpec = { to: "/field/clients?kind=firm", icon: Store, label: "KBLs", tone: "bg-emerald-50 text-emerald-700", sub: plural(t.firms, "firm", "firms") };
  const hospitals: TileSpec = { to: "/field/clients?kind=hospital", icon: Building2, label: "Hospitals", tone: "bg-slate-100 text-slate-700", sub: plural(t.hospitals, "hospital", "hospitals") };
  const main: TileSpec[] = [
    { to: "/visits", icon: MapPin, label: visitsWord, tone: "bg-indigo-50 text-indigo-700", sub: `${data.visits.length} today` },
    doctors,
    ...(rx ? [] : [firms, hospitals]),
    { to: "/field/plan", icon: CalendarRange, label: "Tour plan", tone: "bg-cyan-50 text-cyan-700" },
    { to: "/orders", icon: ShoppingCart, label: "My orders", tone: "bg-orange-50 text-orange-700" },
    { to: "/visits/expenses", icon: Receipt, label: "My expenses", tone: "bg-violet-50 text-violet-700", sub: t.claimed ? `${peso(t.claimed)} claimed` : undefined },
    { to: "/me/leave", icon: CalendarDays, label: "My leave & forms", tone: "bg-fuchsia-50 text-fuchsia-700" },
    { to: "/field/holidays", icon: PartyPopper, label: "Holidays", tone: "bg-teal-50 text-teal-700" },
    { to: "/field/follow-ups", icon: ListChecks, label: "Follow-ups", tone: "bg-amber-50 text-amber-700", sub: t.followUpsDue ? `${t.followUpsDue} due` : undefined },
    { to: "/field/day-report", icon: ClipboardList, label: "Day report", tone: "bg-sky-50 text-sky-700", sub: report },
    { to: "/field/reports", icon: BarChart3, label: "Reports", tone: "bg-lime-50 text-lime-700" },
    { to: "/my/score", icon: Gauge, label: "My score", tone: "bg-rose-50 text-rose-700" },
  ];
  return { main, more: rx ? [firms, hospitals] : [] };
}

/** Which look each card takes, by where the card goes. */
const ART_OF: [RegExp, TileArt][] = [
  [/^\/visits\/expenses/, "expenses"],
  [/^\/visits/, "visits"],
  [/kind=doctor|^\/rx\/doctors/, "kols"],
  [/kind=firm/, "kbls"],
  [/kind=hospital/, "hospitals"],
  [/^\/field\/plan/, "plan"],
  [/^\/orders/, "orders"],
  [/^\/me\/leave/, "leaves"],
  [/^\/field\/holidays/, "holidays"],
  [/^\/field\/follow-ups/, "followups"],
  [/^\/field\/day-report/, "dayreport"],
  [/^\/field\/reports/, "reports"],
  [/^\/my\/score/, "kpis"],
];

/** The field reps' cards in our look (wide, each with its picture), saying what useTiles says: the
 *  pages' own words and numbers (Aryan, 2 Dec: our design back, their words kept). */
function ArtTiles({ data }: { data: MrHome }) {
  const { main } = useTiles(data);
  return (
    <>
      {main.map((one) => (
        <Tile key={one.to} to={one.to} art={ART_OF.find(([test]) => test.test(one.to))?.[1] ?? "visits"} label={one.label} />
      ))}
    </>
  );
}

/** Each card's look (Aryan, 2 Dec, after a board of task cards he gave; then all one small size,
 *  four a row): its own colour, its own glass shapes, light or dark words. */
type Shapes = "rings" | "grid" | "bubbles" | "tilt" | "wave" | "pill" | "orb" | "stack";
const CARD_LOOK: Record<TileArt, { ground: string; dark: boolean; shapes: Shapes }> = {
  visits: { ground: "bg-[#3b63f3]", dark: true, shapes: "rings" },
  kols: { ground: "bg-[#e6e3fc]", dark: false, shapes: "grid" },
  kbls: { ground: "bg-white ring-1 ring-slate-200/80", dark: false, shapes: "bubbles" },
  hospitals: { ground: "bg-[#ff7a59]", dark: true, shapes: "tilt" },
  plan: { ground: "bg-[#dff5ea]", dark: false, shapes: "wave" },
  orders: { ground: "bg-[#14213d]", dark: true, shapes: "orb" },
  expenses: { ground: "bg-[#fff1cc]", dark: false, shapes: "pill" },
  leaves: { ground: "bg-[#0ea5a4]", dark: true, shapes: "stack" },
  holidays: { ground: "bg-[#ffe0ec]", dark: false, shapes: "bubbles" },
  followups: { ground: "bg-[#8b5cf6]", dark: true, shapes: "wave" },
  dayreport: { ground: "bg-[#dcefff]", dark: false, shapes: "tilt" },
  reports: { ground: "bg-[#f59e0b]", dark: true, shapes: "grid" },
  kpis: { ground: "bg-[#e8f7c4]", dark: false, shapes: "rings" },
};

/** The glass shapes behind a card's words: see-through, frosted, a thin light edge. */
function GlassShapes({ kind, dark }: { kind: Shapes; dark: boolean }) {
  const glass = `absolute backdrop-blur-[2px] ${dark ? "bg-white/15 ring-1 ring-white/25" : "bg-white/55 ring-1 ring-white/80 shadow-[0_8px_24px_-12px_rgba(30,41,90,0.25)]"}`;
  const tint = dark ? "" : "bg-gradient-to-br from-white/70 to-white/20";
  const line = dark ? "rgba(255,255,255,.22)" : "rgba(255,255,255,.9)";
  switch (kind) {
    case "rings":
      return (
        <>
          <span className={`${glass} -top-10 right-2 size-24 rounded-full`} />
          <span className={`${glass} -right-8 -bottom-14 size-28 rounded-full`} />
        </>
      );
    case "grid":
      return (
        <span
          className="absolute inset-y-0 right-0 w-2/3 opacity-60"
          style={{
            backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
            backgroundSize: "12px 12px",
            maskImage: "linear-gradient(135deg, transparent 20%, #000 75%)",
          }}
        />
      );
    case "bubbles":
      return (
        <>
          <span className={`${glass} ${tint} -right-3 bottom-2 size-14 rounded-full`} />
          <span className={`${glass} ${tint} right-10 -bottom-4 size-10 rounded-full`} />
          <span className={`${glass} ${tint} top-9 right-8 size-4 rounded-full`} />
        </>
      );
    case "tilt":
      return (
        <>
          <span className={`${glass} ${tint} -right-5 -bottom-6 size-20 rotate-[24deg] rounded-[22px]`} />
          <span className={`${glass} ${tint} right-10 bottom-4 size-8 -rotate-12 rounded-xl`} />
        </>
      );
    case "wave":
      return (
        <>
          <span className={`${glass} ${tint} -right-12 -bottom-14 h-24 w-40 rounded-[50%]`} />
          <span className={`${glass} ${tint} -bottom-16 -left-8 h-24 w-36 rounded-[50%]`} />
        </>
      );
    case "pill":
      return (
        <>
          <span className={`${glass} ${tint} -right-6 bottom-3 h-7 w-24 -rotate-[28deg] rounded-full`} />
          <span className={`${glass} ${tint} right-1 bottom-11 h-5 w-14 -rotate-[28deg] rounded-full`} />
        </>
      );
    case "orb":
      return (
        <>
          <span className="absolute -top-8 right-6 size-28 rounded-full bg-[radial-gradient(circle_at_30%_30%,#5b8cff,transparent_70%)] opacity-70 blur-md" />
          <span className={`${glass} top-5 right-12 size-14 rounded-full`} />
          <span className={`${glass} -right-5 -bottom-8 size-20 rounded-full`} />
        </>
      );
    case "stack":
      return (
        <>
          <span className={`${glass} -right-2 bottom-2 h-11 w-16 rotate-6 rounded-xl`} />
          <span className={`${glass} right-2 bottom-6 h-11 w-16 -rotate-6 rounded-xl`} />
        </>
      );
  }
}

/** What each card says (Aryan, 2 Dec: "pure texts only, no figures"): a short word big, what the
 *  page is for under it. */
const CARD_WORDS: Record<TileArt, { big: string; small: string }> = {
  visits: { big: "Go visit", small: "Today's calls, in order" },
  kols: { big: "Your doctors", small: "Profiles and call history" },
  kbls: { big: "Your firms", small: "Drugstores and partners" },
  hospitals: { big: "Your hospitals", small: "Accounts and contacts" },
  plan: { big: "Plan ahead", small: "Where you work each day" },
  orders: { big: "Book orders", small: "Place and track orders" },
  expenses: { big: "Claim", small: "Fares, meals and receipts" },
  leaves: { big: "Apply", small: "Leave and other forms" },
  holidays: { big: "Calendar", small: "This year's holidays" },
  followups: { big: "Remember", small: "Promises to keep" },
  dayreport: { big: "Report", small: "Send today's summary" },
  reports: { big: "Review", small: "Your numbers by month" },
  kpis: { big: "Targets", small: "This month's KPIs" },
};

/** A card of My day (Aryan, 2 Dec, after a board of task cards he gave): its own colour and glass
 *  shapes, the name small at the top left with a lime arrow button at the right, a short word big and
 *  what the page is for under it. All one size, smaller, four a row (two on a phone). */
function Tile({ to, art, label }: { to: string; art: TileArt; label: string }) {
  const look = CARD_LOOK[art];
  const { big, small } = CARD_WORDS[art];
  return (
    <Link
      to={to}
      className={`group relative isolate flex h-[100px] min-w-0 flex-col justify-between overflow-hidden rounded-xl p-3 transition-transform hover:-translate-y-0.5 ${look.ground} ${look.dark ? "text-white" : "text-slate-900"}`}
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <GlassShapes kind={look.shapes} dark={look.dark} />
      </span>
      <span className="flex items-start justify-between gap-2">
        <span className={`truncate text-[12px] ${look.dark ? "text-white/85" : "text-slate-600"}`}>{label}</span>
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#d9f26b] text-slate-900 transition-transform group-hover:rotate-45">
          <ArrowUpRight className="size-3.5" strokeWidth={2.2} />
        </span>
      </span>
      <span className="block min-w-0">
        <span className="block truncate text-[20px] leading-none font-medium tracking-tight">{big}</span>
        <span className={`mt-1 block truncate text-[11px] ${look.dark ? "text-white/75" : "text-slate-500"}`}>{small}</span>
      </span>
    </Link>
  );
}

/** An Rx CHC's tiles, small: four a row on a phone, six on a computer (the walk: twelve big tiles
 *  took 2.5 phone screens); KBLs and Hospitals behind More, opened in place (nothing lost). */
function SmallTiles({ data }: { data: MrHome }) {
  const { main, more } = useTiles(data);
  const [open, setOpen] = useState(false);
  const tile = (one: TileSpec) => (
    <Link key={one.to} to={one.to} className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl ${one.tone} px-1 py-2.5 text-center transition-transform hover:scale-[1.03]`}>
      <one.icon size={20} strokeWidth={1.7} aria-hidden="true" />
      <span className="text-[10.5px] leading-tight font-bold tracking-wide uppercase">{one.label}</span>
      {one.sub && <span className="text-[10px] leading-tight opacity-80">{one.sub}</span>}
    </Link>
  );
  const button = "flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl bg-slate-100 px-1 py-2.5 text-center text-slate-700 hover:bg-slate-200/70";
  return (
    <nav aria-label="My day's pages" className="grid grid-cols-4 gap-2 sm:grid-cols-6">
      {main.map(tile)}
      {more.length > 0 && !open && (
        <button type="button" onClick={() => setOpen(true)} className={button} aria-expanded={false}>
          <Ellipsis size={20} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-[10.5px] leading-tight font-bold tracking-wide uppercase">More</span>
          <span className="text-[10px] leading-tight opacity-80">{more.map((one) => `${one.label} ${one.sub?.split(" ")[0] ?? ""}`.trim()).join(" · ")}</span>
        </button>
      )}
      {open && more.map(tile)}
      {open && (
        <button type="button" onClick={() => setOpen(false)} className={button} aria-expanded>
          <ChevronUp size={20} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-[10.5px] leading-tight font-bold tracking-wide uppercase">Less</span>
        </button>
      )}
    </nav>
  );
}

/** Start working, above the cards (Aryan, 28 Nov, in place of the photo): before the day the
 *  button; then since when and where (Change place, break, stop), Back to work on a break, or the
 *  closed day with its report. */
function DayStrip({ data, onStart, onEdit }: { data: MrHome; onStart: () => void; onEdit: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const day = data.day;
  const button =
    // The size of My orders' New order button (look.ts PRIMARY_SM), in green (Aryan, 28 Nov).
    "inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-[10px] bg-[#16a34a] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#15803d] disabled:opacity-60 sm:self-auto";
  const resume = () =>
    action.run(async () => {
      const { place } = await whereAmI();
      await api("/api/mr/day/break", { body: { on: false, place } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
    });
  let line: ReactNode;
  let act: ReactNode;
  if (!day) {
    line = (
      <>
        <b className="font-semibold text-slate-900">Your day hasn't started.</b>{" "}
        {data.can.work ? "Tap Start working to begin your day." : "Only the MR starts their day."}
      </>
    );
    act = (
      <button type="button" disabled={!data.can.work} onClick={onStart} className={button}>
        Start working
      </button>
    );
  } else if (day.endedAt) {
    line = (
      <>
        <b className="font-semibold text-slate-900">Day closed {clockOf(day.endedAt)}.</b>{" "}
        {day.report.status === "seen" ? `Report seen by ${day.report.seenBy}.` : "Day report sent."}
      </>
    );
    act = (
      <Link to="/field/day-report" className={button}>
        See the day report
      </Link>
    );
  } else if (day.onBreak) {
    line = (
      <span className="inline-flex items-center gap-1.5">
        <Coffee size={15} /> <b className="font-semibold text-slate-900">On a break since {clockOf(day.breakSince)}.</b>
      </span>
    );
    act = (
      <button type="button" onClick={resume} className={button}>
        Back to work
      </button>
    );
  } else {
    line = (
      <>
        <b className="font-semibold text-slate-900">Working since {clockOf(day.startedAt)}.</b>{" "}
        <span className="inline-flex items-center gap-1">
          <MapPin size={13} />
          {day.cities.length ? `${day.cities.join(", ")} · ${WORK_WORDS[day.workType]}` : WORK_WORDS[day.workType]}
        </span>
      </>
    );
    act = (
      <button type="button" onClick={onEdit} className={button}>
        Change place, break, stop
      </button>
    );
  }
  return (
    // No box around it (Aryan, 28 Nov): the line and the button.
    <div className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-slate-600">{line}</p>
      {act}
      <Problem message={action.problem?.message} />
    </div>
  );
}

/** The day on the seller's Home (Aryan, 23 Nov: "after signing in I can't tell where the day
 *  starts"): where the day stands and the one thing to do next, the same as My day says it. */
export function FieldDayCard() {
  return useFieldRep() ? <MyDayCard /> : null;
}

function MyDayCard() {
  const query = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  const [starting, setStarting] = useState(false);
  const data = query.data;
  if (!data || !data.can.work) return null;
  const day = data.day;
  const at = data.visits.find((one) => one.status === "planned" && one.checkedInAt);
  const open = data.visits.filter((one) => one.status === "planned" && !one.checkedInAt);
  const over = data.visits.filter((one) => one.status !== "planned");
  const go = "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] bg-white px-3.5 text-[13px] font-semibold text-[#c62828] shadow-sm hover:bg-[#fff1f1] sm:w-auto";
  let line: ReactNode;
  let next: ReactNode;
  // "Open" only when the next step goes somewhere else; where the next step is My day itself, it is
  // the one button (29 Nov: "Open" and "Open my day" stood side by side, both opening My day).
  let nextIsMyDay = false;
  if (!day) {
    line = (
      <>
        <b className="font-medium text-white">Your day hasn't started.</b>{" "}
        {data.visits.length ? `${data.visits.length} visit${data.visits.length === 1 ? "" : "s"} planned for today.` : "Start, then pick whom you are going to see."}
      </>
    );
    next = (
      <button type="button" className={go} onClick={() => setStarting(true)}>
        Start working
      </button>
    );
  } else if (day.endedAt) {
    line = <><b className="font-medium text-white">Day closed {clockOf(day.endedAt)}.</b> {over.length} visit{over.length === 1 ? "" : "s"} done, the day report is sent.</>;
    next = <Link to="/field/day-report" className={go}>See the day report</Link>;
  } else if (day.onBreak) {
    line = <><b className="font-medium text-white">On a break since {clockOf(day.breakSince)}.</b></>;
    next = <Link to="/field" className={go}>Back to work <ChevronRight size={16} /></Link>;
    nextIsMyDay = true;
  } else if (at) {
    line = <><b className="font-medium text-white">You are at {at.client.name}</b> since {clockOf(at.checkedInAt)}.</>;
    next = <Link to={`/visits/${at.id}`} className={go}>Say what happened and close the visit <ChevronRight size={16} /></Link>;
  } else if (open.length) {
    line = <><b className="font-medium text-white">Where are you going now?</b> {open.length} visit{open.length === 1 ? "" : "s"} left today, next {open[0]?.client.name}.</>;
    next = <Link to="/field" className={go}>Open my day <ChevronRight size={16} /></Link>;
    nextIsMyDay = true;
  } else if (over.length) {
    line = <><b className="font-medium text-white">Today's visits are done</b> ({over.length}). One more visit, or stop working and send the day report.</>;
    next = <Link to="/field" className={go}>Open my day <ChevronRight size={16} /></Link>;
    nextIsMyDay = true;
  } else {
    line = <><b className="font-medium text-white">Working since {clockOf(day.startedAt)}{day.cities.length ? ` in ${day.cities.join(", ")}` : ""}.</b> Nothing is planned for today yet.</>;
    next = <Link to="/field" className={go}>Pick whom to visit <ChevronRight size={16} /></Link>;
    nextIsMyDay = true;
  }
  return (
    // The coral photo behind it (public/homeimage, Aryan 26 Nov): on computers the woman on its right
    // shows, and the words keep clear of her; on phones only the coral on its left.
    <section
      className={`${CARD} on-color flex flex-col gap-3 border-transparent bg-[linear-gradient(90deg,rgba(196,40,40,0.72)_0%,rgba(214,58,58,0.5)_45%,rgba(230,80,80,0.12)_72%,transparent_82%),url('/homeimage.webp')] bg-cover bg-[position:left_center] p-4 sm:bg-[position:right_center] sm:pr-[24%]`}
    >
      <h2 className="text-base font-medium text-white">My day</h2>
      <Steps data={data} onPhoto />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-white/90">{line}</p>
        {/* Open beside the day's next step (Aryan, 26 Nov). */}
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
          {!nextIsMyDay && (
            <Link
              to="/field"
              className="inline-flex h-9 items-center justify-center rounded-[9px] px-3.5 text-[13px] font-semibold text-white ring-1 ring-white/70 hover:bg-white/15"
            >
              Open
            </Link>
          )}
          {next}
        </div>
      </div>
      {starting && <PlaceDialog home={data} mode="start" onClose={() => setStarting(false)} />}
    </section>
  );
}

/** An Rx CHC's day in one compact card (29 Nov, the design): the same circle (its states and its
 *  sheet as before, smaller), where and the day's figures beside it, and the three steps. */
function DayCard({
  data,
  who,
  date,
  onStart,
  onEdit,
  onTomorrow,
}: {
  data: MrHome;
  who: string;
  date: string;
  onStart: () => void;
  onEdit: () => void;
  onTomorrow: () => void;
}) {
  const day = data.day;
  const c = data.counts;
  const figures = (
    <p className="text-[13px] leading-snug text-slate-700">
      <b className="text-slate-900">{c.planned}</b> planned · <b className="text-emerald-700">{c.done}</b> closed ·{" "}
      <b className={c.open ? "text-amber-700" : "text-slate-900"}>{c.open}</b> left
      <br />
      <b className="text-slate-900">{c.bookedAmount ? peso(c.bookedAmount) : "₱0"}</b> ordered
    </p>
  );
  let side: ReactNode;
  if (!day)
    side = (
      <p className="text-[13px] leading-snug text-slate-700">
        {data.can.work ? (
          <>
            Tap <b className="text-slate-900">Start working</b>. It asks where you work today, then shows whom to visit, one after another.
          </>
        ) : (
          "Only the MedRep starts their day."
        )}
        {data.visits.length > 0 && ` ${data.visits.length} visit${data.visits.length === 1 ? " is" : "s are"} planned for today.`}
      </p>
    );
  else if (day.endedAt)
    side = (
      <>
        <div className="text-[13px] font-semibold text-slate-800">{day.report.status === "seen" ? `Report seen by ${day.report.seenBy}` : "Day report sent"}</div>
        {figures}
        {data.can.work && (
          <button type="button" onClick={onTomorrow} className="mt-0.5 inline-flex items-center gap-1 text-left text-xs font-semibold text-sky-700 hover:underline">
            <Plus size={13} /> Add a visit for tomorrow
          </button>
        )}
      </>
    );
  else
    side = (
      <>
        <div className="flex min-w-0 items-center gap-1 text-[14px] font-semibold text-sky-900">
          <MapPin size={14} className="shrink-0 text-sky-500" />
          <span className="truncate">{day.cities.length ? day.cities.join(", ") : WORK_WORDS[day.workType]}</span>
          {day.cities.length > 0 && <span className="shrink-0 font-normal text-slate-500">· {WORK_WORDS[day.workType]}</span>}
        </div>
        {figures}
        <div className="text-xs font-semibold text-sky-700">{day.onBreak ? "Tap the circle to get back to work" : "Tap the circle: change place, break, stop"}</div>
      </>
    );
  return (
    <section aria-label="My day" className="rounded-3xl bg-gradient-to-b from-sky-200 to-sky-50 px-4 pt-4 pb-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg leading-tight font-bold text-sky-900">My day</h1>
          <div className="text-xs text-sky-800/80">{who}</div>
        </div>
        <div className="shrink-0 text-right text-xs font-semibold text-sky-900">{date}</div>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <Circle data={data} onStart={onStart} onEdit={onEdit} compact />
        <div className="flex min-w-0 flex-1 flex-col gap-1">{side}</div>
      </div>
      <div className="mt-4">
        <Steps data={data} />
      </div>
    </section>
  );
}

/** SEFMED's circle: Start working, or since when, where, and Stop working. `compact`: the smaller
 *  one of an Rx CHC's day card, the same states and presses. */
function Circle({ data, onStart, onEdit, compact = false }: { data: MrHome; onStart: () => void; onEdit: () => void; compact?: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const day = data.day;
  const ring = compact
    ? "grid size-28 shrink-0 place-items-center rounded-full border-[10px] border-sky-400/80 bg-white shadow-md"
    : "mx-auto mt-4 grid size-52 place-items-center rounded-full border-[14px] border-sky-400/80 bg-white shadow-lg";
  if (!day)
    return (
      <button type="button" disabled={!data.can.work} onClick={onStart} className={`${ring} text-sky-800 hover:border-sky-500`}>
        <span className="flex flex-col items-center gap-1">
          <MapPin size={compact ? 18 : 22} className="text-sky-500" />
          <span className={compact ? "text-[15px] leading-tight font-bold" : "text-lg font-bold"}>
            Start{compact ? <br /> : " "}working
          </span>
          {!compact && <span className="text-xs text-slate-500">{data.can.work ? "Tap to begin your day" : "Only the MR starts their day"}</span>}
        </span>
      </button>
    );
  if (day.endedAt)
    return (
      <Link to="/field/day-report" className={`${ring} text-slate-700`}>
        <span className={`flex flex-col items-center gap-1 ${compact ? "px-1 text-center" : "px-4"}`}>
          {compact ? (
            <>
              <span className="text-[11px] leading-tight font-semibold text-slate-500">Day closed</span>
              <span className="text-[14px] leading-tight font-bold whitespace-nowrap text-slate-800">{clockOf(day.endedAt)}</span>
            </>
          ) : (
            <>
              <span className="text-sm font-semibold">Day closed {clockOf(day.endedAt)}</span>
              <span className="text-xs text-slate-500">
                {day.report.status === "seen" ? `Report seen by ${day.report.seenBy}` : "Day report sent"}
              </span>
            </>
          )}
        </span>
      </Link>
    );
  const resume = () =>
    action.run(async () => {
      const { place } = await whereAmI();
      await api("/api/mr/day/break", { body: { on: false, place } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
    });
  return (
    <div className={compact ? "shrink-0" : undefined}>
      <button type="button" onClick={day.onBreak ? resume : onEdit} className={`${ring} text-sky-900 hover:border-sky-500`}>
        <span className={`flex flex-col items-center gap-1 ${compact ? "px-2" : "px-5"}`}>
          {day.onBreak ? (
            <>
              <Coffee size={compact ? 16 : 20} className="text-amber-500" />
              <span className={compact ? "text-[11px] leading-tight font-semibold" : "text-sm font-semibold"}>
                {compact ? `Break since ${clockOf(day.breakSince)}` : `On a break since ${clockOf(day.breakSince)}`}
              </span>
              <span className={compact ? "text-[12px] leading-tight font-bold text-sky-700" : "text-base font-bold text-sky-700"}>Back to work</span>
            </>
          ) : compact ? (
            <>
              <span className="text-[11px] leading-tight font-semibold text-slate-500">Since</span>
              <span className="text-[14px] leading-tight font-bold whitespace-nowrap">{clockOf(day.startedAt)}</span>
            </>
          ) : (
            <>
              <span className="text-base font-semibold">Since {clockOf(day.startedAt)}</span>
              <span className="flex items-center gap-1 text-sm">
                <MapPin size={13} className="text-sky-500" />
                {day.cities.length ? day.cities.join(", ") : WORK_WORDS[day.workType]}
              </span>
              {day.cities.length > 0 && <span className="text-xs text-slate-500">{WORK_WORDS[day.workType]}</span>}
              <span className="text-xs font-semibold text-sky-700">Tap: change place, break, stop</span>
            </>
          )}
        </span>
      </button>
      <Problem message={action.problem?.message} />
    </div>
  );
}

/** Start working from the top bar's Start or from a call's I'm here: the same dialog, the same
 *  start (the field day and the CRM's attendance day together). Aryan, 20 Nov: one Start. */
export function StartWorkingDialog({ onClose }: { onClose: () => void }) {
  const query = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  if (!query.data) return null;
  return <PlaceDialog home={query.data} mode="start" onClose={onClose} />;
}

/** Start working (asked in order: where do you work today, which town, with whom), or a change of
 *  place during the day. Nothing is picked beforehand unless the tour plan said it. */
function PlaceDialog({ home, mode, onClose }: { home: MrHome; mode: "start" | "edit"; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const day = home.day;
  const [workType, setWorkType] = useState<WorkType | null>(day?.workType ?? home.plannedWork ?? null);
  const [note, setNote] = useState(day?.workNote ?? "");
  const [cities, setCities] = useState<string[]>(day?.cities.length ? day.cities : home.plannedCities);
  const [partners, setPartners] = useState<number[]>([]);
  const needsTown = workType !== null && workType !== "transit";
  const ready = workType !== null && (!needsTown || cities.length > 0) && (workType !== "other" || note.trim() !== "");
  const submit = () =>
    action.run(async () => {
      const at = await whereAmI();
      await api(mode === "start" ? "/api/mr/day/start" : "/api/mr/day/place", {
        body: { workType, workNote: workType === "other" ? note : null, cities, workingWith: partners, place: at.place, accuracy: at.accuracy },
      });
      await queries.invalidateQueries({ queryKey: ["mr"] });
      // Starting the field day starts the CRM's attendance day too (the Start button up top).
      await queries.invalidateQueries({ queryKey: ["my-day"] });
      onClose();
    });
  return (
    <Dialog
      title={mode === "start" ? "Start working" : "Where are you working now?"}
      sub={home.plannedCities.length && mode === "start" ? `Your tour plan says ${home.plannedCities.join(", ")} today` : undefined}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-5">
        <Ask n={1} text="Where do you work today?" done={workType !== null}>
          <fieldset className="flex flex-col gap-1.5">
            {WORK_TYPES.map((one) => (
              <label key={one} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 has-[:checked]:border-sky-500 has-[:checked]:bg-sky-50">
                <input type="radio" name="work" checked={workType === one} onChange={() => setWorkType(one)} />
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-800">{WORK_HINTS[one]}</span>
                  <span className="block text-xs text-slate-500">{WORK_WORDS[one]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Problem message={action.at("workType")} />
        </Ask>
        {workType === "other" && (
          <Label text="What is it? *" error={action.at("workNote")}>
            <input className={FIELD} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Office meeting, product training…" />
          </Label>
        )}
        {needsTown && (
          <Ask n={2} text="Which town or city?" done={cities.length > 0}>
            <TownPicker value={cities} onChange={setCities} suggested={[...home.plannedCities, ...home.cities]} />
            <Problem message={action.at("cities")} />
          </Ask>
        )}
        {mode === "start" && ready && home.partners.length > 0 && (
          <Ask n={needsTown ? 3 : 2} text="Is anyone working with you? (skip if alone)" done={partners.length > 0}>
            <Choices
              options={home.partners.map((one) => ({ key: String(one.id), label: one.hq ? `${one.hq} · ${one.name}` : one.name }))}
              value={partners.map(String)}
              onChange={(next) => setPartners(next.map(Number))}
              many
            />
          </Ask>
        )}
        <Problem message={action.general(["workType", "workNote", "cities"])} />
        <div>
          <Button variant="primary" className="w-full" disabled={action.busy || !ready} onClick={submit}>
            {mode === "start" ? (action.busy ? "Starting…" : "Start working") : action.busy ? "Saving…" : "Save"}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-500">
            {ready ? "Your phone's place and the time are kept when you press the button." : "Answer the questions above first."}
          </p>
        </div>
      </div>
    </Dialog>
  );
}

/** Where the day stands: 1 Start working, 2 the visits, 3 the day report, as a label, a dot and a
 *  rounded bar each (Aryan, 26 Nov): done full, the step now half, the ones ahead empty. */
function Steps({ data, onPhoto = false }: { data: MrHome; onPhoto?: boolean }) {
  const day = data.day;
  const closed = data.visits.filter((one) => one.status !== "planned").length;
  const at = !day ? 1 : day.endedAt ? 4 : 2;
  const steps = [
    { n: 1, label: day ? "Started" : "Start" },
    { n: 2, label: data.visits.length ? `Visits ${closed}/${data.visits.length}` : "Visits" },
    { n: 3, label: "Report" },
  ];
  return (
    <ol className="grid grid-cols-3 gap-2">
      {steps.map((one) => {
        const done = one.n < at || (one.n === 3 && at === 4);
        const now = one.n === at;
        return (
          <li key={one.n} className="flex flex-col items-center gap-1.5" aria-current={now ? "step" : undefined}>
            <span className={`truncate text-[12px] ${done || now ? (onPhoto ? "text-white" : "text-slate-700") : onPhoto ? "text-white/75" : "text-slate-400"}`}>
              {one.label}
              {done && <span className="sr-only"> (done)</span>}
            </span>
            <span aria-hidden="true" className={`size-1.5 rounded-full ${done || now ? (onPhoto ? "bg-white" : "bg-brand") : onPhoto ? "bg-white/50" : "bg-slate-300"}`} />
            <span aria-hidden="true" className={`h-2 w-full overflow-hidden rounded-full ${onPhoto ? "bg-white/30" : "bg-slate-200"}`}>
              <span className={`block h-full rounded-full ${onPhoto ? "bg-white" : "bg-brand"} ${done ? "w-full" : now ? "w-1/2" : "w-0"}`} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const whoLine = (visit: VisitCard) =>
  [KIND_ONE[visit.client.kind], visit.client.specialty ?? visit.client.detail, visit.client.city].filter(Boolean).join(" · ");

/** Step 2, the day's middle: the call being worked, else "Where are you going now?" with today's
 *  visits to pick from (or someone not on the list), then what is done, then Stop working. */
function Now({ data, onAdd }: { data: MrHome; onAdd: () => void }) {
  const navigate = useNavigate();
  const day = data.day;
  const at = data.visits.find((one) => one.status === "planned" && one.checkedInAt);
  const open = data.visits.filter((one) => one.status === "planned" && !one.checkedInAt);
  const over = data.visits.filter((one) => one.status !== "planned");
  return (
    <section className="flex flex-col gap-3">
      {day?.onBreak ? (
        <Notice icon={Coffee} title="You are on a break.">Tap the circle to get back to work.</Notice>
      ) : at ? (
        <Notice
          icon={MapPin}
          title={<>You are here since {clockOf(at.checkedInAt)}</>}
          actions={
            <Button variant="primary" onClick={() => navigate(`/visits/${at.id}`)}>
              Say what happened and close the visit <ChevronRight size={16} />
            </Button>
          }
        >
          <span className="block font-semibold text-slate-900">{at.client.name}</span>
          <span className="block text-xs">{whoLine(at)}</span>
        </Notice>
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div className="bg-sky-600 px-4 py-3 text-white">
            <h2 className="text-base font-bold">{over.length ? "Where are you going next?" : "Where are you going now?"}</h2>
            <p className="text-xs text-sky-100">
              {open.length ? "Tap the one you are going to. At the place, press I'm here." : over.length ? "Today's list is done." : "Nothing is planned for today yet. Pick whom you are going to see."}
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {open.map((one) => (
              <li key={one.id}>
                <Link to={`/visits/${one.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sky-50">
                  <Initial name={one.client.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{one.client.name}</span>
                    <span className="block truncate text-xs text-slate-500">{whoLine(one)}</span>
                  </span>
                  {one.priority === 1 && <span className="rounded bg-rose-50 px-1.5 text-[11px] font-semibold text-rose-700">High</span>}
                  <ChevronRight size={18} className="shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
            <li>
              <button type="button" onClick={onAdd} className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-sky-700 hover:bg-sky-50">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-dashed border-sky-300"><Plus size={18} /></span>
                {open.length ? "Someone not on this list" : over.length ? "One more visit" : "Pick whom to visit"}
              </button>
            </li>
          </ul>
        </div>
      )}

      {over.length > 0 && (
        <div className={`${CARD} p-4`}>
          <h2 className="mb-2 text-sm font-bold text-slate-900">Done today ({over.length})</h2>
          <ul className="flex flex-col gap-2">
            {over.map((one) => (
              <li key={one.id}>
                <Link to={`/visits/${one.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-sky-700">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800">
                      {one.doneAt ? `${clockOf(one.doneAt)} · ` : ""}
                      {one.client.name}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {[one.meeting ? MEETING_WORDS[one.meeting] : null, one.booked ? `${peso(one.booked)} ordered` : null, one.skipReason].filter(Boolean).join(" · ") || whoLine(one)}
                    </span>
                  </span>
                  <StatePill visit={one} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!at && !day?.onBreak && (
        <Button variant={!open.length && over.length ? "primary" : "plain"} className="w-full" onClick={() => navigate("/field/day-report")}>
          <ClipboardList size={16} /> {!open.length && over.length ? "Stop working: send the day report" : "Stop working for today (day report)"}
        </Button>
      )}
    </section>
  );
}
