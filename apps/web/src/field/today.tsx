// Field's Today (15 Dec 2026, the field rep's day rebuilt from the approved mock, Desktop/field-mock):
// one job on screen at a time, as a driver's app. Before the day: the route in order on the map, why
// each stop is there, and one Start my day. While working: a dark bar with the time worked and the
// progress, the next stop only (what to know, Directions, I'm here), then the rest of the route.
// I'm here starts the day too when it isn't started, checks in and opens the visit. A stop that
// can't happen gets a reason (or another day) here, so no stop is left open. End my day opens the
// day report. Everything comes from /api/mr/home; nothing new is stored.

import type { MrHome, VisitCard } from "@2mg/api/mr";
import { MISS_WORDS, type MissReason } from "@2mg/api/mr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Navigation, Plus, X } from "lucide-react";
import maplibregl, { type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { drawMap } from "../places/draw-map";
import "maplibre-gl/dist/maplibre-gl.css";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { type Road, roadBetween, roadWords } from "./road";
import { api } from "../api";
import { PageState, Problem, useAction } from "../ui";
import { StartWorkingDialog } from "../mr/home";
import { clockOf, directions, minutesWords, shiftDay, useMrMe, whereAmI } from "../mr/parts";
import { AddVisitsDialog } from "../mr/plan";
import { lngLat } from "./people-map";
import { SentBackOrders } from "../sellers/medrep-home";

const TICK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
const BASEMAP = "https://tiles.openfreemap.org/styles/liberty";
const PHILIPPINES: [number, number, number, number] = [116.9, 4.5, 126.7, 21.2];

type StopState = "done" | "skip" | "now" | "next" | "todo";

/** How a stop of the route stands, for its pin and its row. */
function stopState(visit: VisitCard, nextId: number | null): StopState {
  if (visit.status === "done") return "done";
  if (visit.status === "skipped" || visit.status === "missed") return "skip";
  if (visit.checkedInAt) return "now";
  return visit.id === nextId ? "next" : "todo";
}

/** The day's route: the visits in their order, the open one first among those still to go. */
const routeOf = (data: MrHome) => [...data.visits].sort((a, b) => a.id - b.id);

export function TodayPage() {
  const mr = useMrMe();
  if (!mr.data) return <PageState query={mr} what="your day" />;
  if (!mr.data.access) return <Navigate to="/home" replace />;
  if (mr.data.access === "viewer") return <Navigate to="/field/team" replace />;
  return <Today />;
}

function Today() {
  const query = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const [starting, setStarting] = useState(false);
  const [skipping, setSkipping] = useState<VisitCard | null>(null);
  const [adding, setAdding] = useState(false);
  // A stop tapped in the route or on the map: shown on the map with the road to it, as Google Maps.
  const [focusId, setFocusId] = useState<number | null>(null);
  const [road, setRoad] = useState<Road | "finding" | "no-pin" | null>(null);
  // "Visit" pressed on a customer elsewhere (/field?call=<customer>): the visit if it is on today's
  // route, else the picker with them ticked (kept from My day, 29 Nov).
  const [params, setParams] = useSearchParams();
  const callFor = Number(params.get("call")) || null;
  const data = query.data;
  const already = callFor && data ? data.visits.find((one) => one.client.id === callFor) : undefined;
  useEffect(() => {
    if (already) navigate(`/visits/${already.id}`, { replace: true });
  }, [already, navigate]);
  if (!data) return <PageState query={query} what="your day" />;

  const day = data.day;
  const closed = Boolean(day?.endedAt);
  const route = routeOf(data);
  const at = route.find((one) => one.status === "planned" && one.checkedInAt) ?? null;
  const next = at ?? data.next ?? route.find((one) => one.status === "planned") ?? null;
  const focused = focusId ? route.find((one) => one.id === focusId) ?? null : null;
  const pick = (id: number) => setFocusId((now) => (now === id ? null : id));
  const total = route.length;
  const done = data.counts.done;
  const settled = route.filter((one) => one.status !== "planned").length;
  const picking = data.can.work && (adding || (Boolean(callFor) && !already && !at));
  const stopAdding = () => {
    setAdding(false);
    if (callFor) {
      const kept = new URLSearchParams(params);
      kept.delete("call");
      setParams(kept, { replace: true });
    }
  };
  const refresh = () => queries.invalidateQueries({ queryKey: ["mr"] });

  /** Start my day with the tour plan's work and towns; asked only when the plan names none. */
  const startDay = async (): Promise<boolean> => {
    if (day) return true;
    if (!data.plannedWork || data.plannedCities.length === 0) {
      setStarting(true);
      return false;
    }
    const { place, accuracy } = await whereAmI();
    await api("/api/mr/day/start", {
      body: { workType: data.plannedWork, workNote: null, cities: data.plannedCities, workingWith: [], place, accuracy },
    });
    return true;
  };
  const begin = () =>
    action.run(async () => {
      if (await startDay()) await refresh();
    });
  /** I'm here: the day started if it wasn't, the check-in, then the visit. */
  const arrive = (visit: VisitCard) =>
    action.run(async () => {
      if (visit.checkedInAt) {
        navigate(`/visits/${visit.id}`);
        return;
      }
      if (!(await startDay())) return;
      const { place } = await whereAmI();
      await api(`/api/mr/visits/${visit.id}/check-in`, { body: { place } });
      await refresh();
      navigate(`/visits/${visit.id}`);
    });

  const workedMinutes = day ? Math.max(0, Math.round((Date.now() - new Date(day.startedAt).getTime()) / 60000) - day.breakMinutes) : 0;
  const dateWords = new Date(`${data.today}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const towns = day?.cities.length ? day.cities : data.plannedCities;
  const working = Boolean(day) && !closed;

  const status = working && day && (
    <div>
      <div className="flex items-center justify-between text-[13px] font-semibold text-slate-900">
        <span className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${day.onBreak ? "bg-amber-500" : "bg-emerald-500 ring-4 ring-emerald-500/20"}`} />
          {day.onBreak ? "On a break" : `Working · ${minutesWords(workedMinutes)}`}
        </span>
        {total > 0 && <span className="font-medium text-slate-500">{done} of {total} done</span>}
      </div>
      {total > 0 && <Progress route={route} nextId={next?.id ?? null} />}
    </div>
  );

  const main = focused ? (
    <PickedStop
      visit={focused}
      index={route.findIndex((one) => one.id === focused.id) + 1}
      total={total}
      road={road}
      busy={action.busy}
      canArrive={working && focused.status === "planned"}
      onArrive={() => arrive(focused)}
      onSkip={() => setSkipping(focused)}
      onOpen={() => navigate(`/visits/${focused.id}`)}
      onBack={() => setFocusId(null)}
    />
  ) : !day ? (
    <BeforeTheDay dateWords={dateWords} towns={towns} route={route} canWork={data.can.work} busy={action.busy} onStart={begin} />
  ) : closed ? (
    <DayEnded route={route} done={done} onReport={() => navigate("/field/day-report")} />
  ) : next ? (
    <NextStop
      visit={next}
      index={route.findIndex((one) => one.id === next.id) + 1}
      total={total}
      busy={action.busy}
      onArrive={() => arrive(next)}
      onSkip={() => setSkipping(next)}
    />
  ) : total === 0 ? (
    <div>
      <div className="text-[19px] font-semibold tracking-tight text-slate-900">No stops yet today</div>
      <p className="mt-1 text-[13.5px] text-slate-600">Add the doctors and places you will visit. They show on the map in order.</p>
      {data.can.work && (
        <button type="button" onClick={() => setAdding(true)} className="mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-sky-600 text-base font-semibold text-white hover:bg-sky-700">
          <Plus size={18} /> Add a stop
        </button>
      )}
    </div>
  ) : (
    <div>
      <div className="text-[19px] font-semibold tracking-tight text-slate-900">Route done</div>
      <p className="mt-1 text-[13.5px] text-slate-600">Every stop today has an answer. Add one more, or end your day.</p>
    </div>
  );

  const rest = (
    <>
      <Problem message={action.problem?.message} />
      {route.length > 0 && working && (
        <section>
          <h2 className="text-[13.5px] font-semibold text-slate-900">Your route</h2>
          <ol className="mt-1 divide-y divide-slate-200">
            {route.map((visit, at) => (
              <RouteRow key={visit.id} visit={visit} n={at + 1} state={stopState(visit, next?.id ?? null)} picked={visit.id === focusId} onPick={() => pick(visit.id)} />
            ))}
          </ol>
        </section>
      )}
      {data.can.work && !closed && (
        <div className="flex flex-col gap-2 pb-2">
          {!(working && total === 0 && !next) && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-slate-300 text-sm font-semibold text-sky-700 hover:bg-sky-50"
            >
              <Plus size={16} /> Add a stop
            </button>
          )}
          {day && (
            <button
              type="button"
              onClick={() => navigate("/field/day-report")}
              className="h-11 rounded-xl border-[1.5px] border-slate-300 bg-white text-[15px] font-semibold text-slate-900 hover:bg-slate-50"
            >
              End my day{settled < total ? ` · ${total - settled} still open` : ""}
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      <MapWithSheet
        focus={focusId}
        map={(sheet) => (
          <RouteMap route={route} nextId={next?.id ?? null} start={day?.startPlace ?? null} sheet={sheet} focusId={focusId} onPick={pick} onRoad={setRoad} />
        )}
        peek={
          <div className="flex flex-col gap-3">
            {/* An order sent back or on hold, first (20 Dec): Today is where a field rep is all day. */}
            <SentBackOrders />
            {status}
            {main}
          </div>
        }
        rest={rest}
      />
      {starting && (
        <StartWorkingDialog
          onClose={() => {
            setStarting(false);
            void refresh();
          }}
        />
      )}
      {skipping && <SkipSheet visit={skipping} today={data.today} onClose={() => setSkipping(null)} />}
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
}

/** The map filling the screen under a sheet the rep drags down (the map then takes the screen) or
 *  up (the whole route); a tap on the handle switches. On a wide screen: side by side. */
function MapWithSheet({ map, peek, rest, focus }: { map: (sheet: boolean) => ReactNode; peek: ReactNode; rest: ReactNode; focus: number | null }) {
  const wide = useWide();
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [snap, setSnap] = useState<"low" | "mid" | "high">("mid");
  const drag = useRef<{ y: number; moved: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  // A stop picked: the sheet comes down to the middle so the map shows the road, and its card shows from the top.
  useEffect(() => {
    if (!focus) return;
    setSnap("mid");
    inner.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [focus]);
  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current) return;
      const top = box.current.getBoundingClientRect().top + window.scrollY;
      const nav = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-nav")) || 0;
      setHeight(Math.max(420, window.innerHeight - top - nav));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const order: ("low" | "mid" | "high")[] = ["low", "mid", "high"];
  const sheetTop = { low: "calc(100% - 92px)", mid: "42%", high: "8%" }[snap];
  const end = () => {
    const moved = drag.current?.moved ?? 0;
    drag.current = null;
    setOffset(0);
    const at = order.indexOf(snap);
    if (Math.abs(moved) < 8) setSnap(snap === "low" ? "mid" : snap === "mid" ? "high" : "mid");
    else if (moved > 0) setSnap(order[Math.max(0, at - 1)] ?? "low");
    else setSnap(order[Math.min(2, at + 1)] ?? "high");
  };
  if (wide)
    return (
      <div className="mx-auto grid max-w-6xl grid-cols-[420px_minmax(0,1fr)] gap-5">
        <div className="flex flex-col gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          {peek}
          {rest}
        </div>
        <div className="sticky top-4 h-[calc(100vh-140px)] overflow-hidden rounded-2xl ring-1 ring-slate-200">{map(false)}</div>
      </div>
    );
  return (
    <>
      {/* A phone or tablet held upright: the map under a sheet. */}
      <div ref={box} className="relative -mx-4 -mt-2 overflow-hidden" style={{ height: height ?? "70vh" }}>
        <div className="absolute inset-0">{map(true)}</div>
        <div
          className="absolute inset-x-0 bottom-0 z-10 flex flex-col rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(13,34,48,0.16)] transition-[top] duration-200 ease-out"
          style={{ top: `calc(${sheetTop} + ${offset}px)`, transitionDuration: drag.current ? "0ms" : undefined }}
        >
          <button
            type="button"
            aria-label={snap === "high" ? "Show more of the map" : "Show the whole route"}
            className="flex h-7 w-full shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
            onPointerDown={(event) => {
              drag.current = { y: event.clientY, moved: 0 };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              drag.current.moved = event.clientY - drag.current.y;
              setOffset(drag.current.moved);
            }}
            onPointerUp={end}
            onPointerCancel={end}
          >
            <span className="h-1.5 w-10 rounded-full bg-slate-300" />
          </button>
          <div ref={inner} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-6">
            {peek}
            {rest}
          </div>
        </div>
      </div>
    </>
  );
}

function Progress({ route, nextId }: { route: VisitCard[]; nextId: number | null }) {
  return (
    <div className="mt-2.5 flex gap-1" aria-hidden>
      {route.map((visit) => {
        const state = stopState(visit, nextId);
        const tone = state === "done" ? "bg-emerald-400" : state === "skip" ? "bg-slate-400" : state === "now" || state === "next" ? "bg-sky-500" : "bg-slate-200";
        return <i key={visit.id} className={`h-1 flex-1 rounded-full ${tone}`} />;
      })}
    </div>
  );
}

/** Why a stop is on the route, from what the visit already says. */
function reasonOf(visit: VisitCard): { text: string; tone: string } | null {
  const klass = visit.client.category?.trim();
  if (visit.unplanned) return { text: "Added today", tone: "bg-sky-50 text-sky-800" };
  if (visit.priority === 1) return { text: "High priority", tone: "bg-amber-50 text-amber-800" };
  if (klass && /^[A-D]$/i.test(klass)) return { text: `Class ${klass.toUpperCase()}`, tone: "bg-slate-100 text-slate-700" };
  return null;
}

const placeOf = (visit: VisitCard) => [visit.client.specialty ?? visit.client.detail, visit.client.city].filter(Boolean).join(" · ");

function BeforeTheDay({
  dateWords,
  towns,
  route,
  canWork,
  busy,
  onStart,
}: {
  dateWords: string;
  towns: string[];
  route: VisitCard[];
  canWork: boolean;
  busy: boolean;
  onStart: () => void;
}) {
  const shown = route.slice(0, 4);
  return (
    <div className="flex flex-col">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[19px] font-semibold tracking-tight text-slate-900">Today, {dateWords}</h1>
        <span className="text-[13px] text-slate-500">{route.length === 1 ? "1 stop" : `${route.length} stops`}</span>
      </div>
      <p className="text-[13px] text-slate-500">{towns.length ? `${towns.join(", ")}, from your tour plan` : "No towns planned for today yet"}</p>
      {route.length > 0 ? (
        <ol className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
          {shown.map((visit, at) => {
            const why = reasonOf(visit);
            return (
              <li key={visit.id} className="flex items-center gap-3 py-2.5">
                <Num n={at + 1} state="todo" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-semibold text-slate-900">{visit.client.name}</div>
                  <div className="truncate text-[12.5px] text-slate-500">{placeOf(visit)}</div>
                </div>
                {why && <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-semibold ${why.tone}`}>{why.text}</span>}
              </li>
            );
          })}
          {route.length > shown.length && <li className="py-2 text-[13px] text-slate-500">+ {route.length - shown.length} more stops</li>}
        </ol>
      ) : (
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-3 text-[13px] text-slate-600">No visits planned today. Start your day, then add the stops you make.</p>
      )}
      {canWork && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onStart}
            className="mt-4 h-[54px] rounded-[14px] bg-[#0d2230] text-base font-semibold text-white hover:bg-[#15354a] disabled:opacity-60"
          >
            {busy ? "Starting…" : "Start my day"}
          </button>
          <p className="mt-2 text-center text-[12.5px] text-slate-500">Your location is kept once, when you start.</p>
        </>
      )}
    </div>
  );
}

function NextStop({
  visit,
  index,
  total,
  busy,
  onArrive,
  onSkip,
}: {
  visit: VisitCard;
  index: number;
  total: number;
  busy: boolean;
  onArrive: () => void;
  onSkip: () => void;
}) {
  const here = Boolean(visit.checkedInAt);
  const c = visit.client;
  const klass = c.category?.trim();
  const best = [c.prefDays.join(", "), c.prefTime].filter(Boolean).join(" · ");
  const facts = [
    klass && /^[A-D]$/i.test(klass) ? { label: "Class", value: klass.toUpperCase() } : null,
    best ? { label: "Best time", value: best } : null,
    { label: "On the map", value: c.pinned ? "Pinned" : "Pinned at I'm here" },
  ].filter(Boolean) as { label: string; value: string }[];
  return (
    <div>
      <div className="text-[12.5px] font-semibold text-sky-700">
        {here ? `In the visit since ${clockOf(visit.checkedInAt)}` : `Next · stop ${index} of ${total}`}
      </div>
      <div className="mt-0.5 text-[21px] font-semibold tracking-tight text-slate-900">{c.name}</div>
      {placeOf(visit) && <div className="text-[13.5px] text-slate-600">{placeOf(visit)}</div>}
      <dl className="my-3.5 grid grid-flow-col divide-x divide-slate-200 rounded-xl border border-slate-200">
        {facts.map((fact) => (
          <div key={fact.label} className="min-w-0 px-3 py-2">
            <dt className="text-[11.5px] text-slate-500">{fact.label}</dt>
            <dd className="truncate text-[13.5px] font-semibold text-slate-900">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[54px_1fr] gap-2.5">
        <a
          href={directions(c)}
          target="_blank"
          rel="noreferrer"
          aria-label="Directions"
          className="grid h-[54px] place-items-center rounded-[14px] border-[1.5px] border-slate-300 text-slate-900 hover:bg-slate-50"
        >
          <Navigation size={19} />
        </a>
        <button
          type="button"
          disabled={busy}
          onClick={onArrive}
          className={`flex h-[54px] items-center justify-center gap-2 rounded-[14px] text-base font-semibold text-white disabled:opacity-60 ${here ? "bg-emerald-700 hover:bg-emerald-800" : "bg-sky-600 hover:bg-sky-700"}`}
        >
          {busy ? "One moment…" : here ? "Continue the visit" : "I'm here"}
        </button>
      </div>
      {!here && (
        <button type="button" onClick={onSkip} className="mt-3 w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900">
          Can't visit today
        </button>
      )}
    </div>
  );
}

/** A stop the rep tapped: who, how far by road, and what they can do there; Back returns to the next stop. */
function PickedStop({
  visit,
  index,
  total,
  road,
  busy,
  canArrive,
  onArrive,
  onSkip,
  onOpen,
  onBack,
}: {
  visit: VisitCard;
  index: number;
  total: number;
  road: Road | "finding" | "no-pin" | null;
  busy: boolean;
  canArrive: boolean;
  onArrive: () => void;
  onSkip: () => void;
  onOpen: () => void;
  onBack: () => void;
}) {
  const c = visit.client;
  const here = Boolean(visit.checkedInAt);
  const settled = visit.status !== "planned";
  const roadLine =
    road === "finding"
      ? "Finding the road…"
      : road === "no-pin"
        ? "Not on the map yet. It gets pinned at I'm here."
        : road
          ? `${roadWords(road)} from you${road.straight ? " (straight line, no road found)" : " by road"}`
          : "Turn on your location to see the road.";
  return (
    <div>
      <button type="button" onClick={onBack} className="-ml-1 mb-1 flex items-center gap-1 rounded-md px-1 text-[12.5px] font-semibold text-sky-700 hover:bg-sky-50">
        <ArrowLeft size={14} /> Back to your route
      </button>
      <div className="text-[12.5px] font-semibold text-slate-500">Stop {index} of {total}</div>
      <div className="mt-0.5 text-[21px] font-semibold tracking-tight text-slate-900">{c.name}</div>
      {placeOf(visit) && <div className="text-[13.5px] text-slate-600">{placeOf(visit)}</div>}
      <div className={`my-3.5 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[13.5px] font-semibold ${road && typeof road === "object" ? "border-sky-200 bg-sky-50 text-sky-900" : "border-slate-200 text-slate-600"}`}>
        <Navigation size={15} className="shrink-0" /> {roadLine}
      </div>
      {settled ? (
        <button type="button" onClick={onOpen} className="h-[54px] w-full rounded-[14px] border-[1.5px] border-slate-300 text-base font-semibold text-slate-900 hover:bg-slate-50">
          Open the visit
        </button>
      ) : (
        <>
          <div className="grid grid-cols-[1fr_1fr] gap-2.5">
            <a
              href={directions(c)}
              target="_blank"
              rel="noreferrer"
              className="flex h-[54px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-slate-300 text-base font-semibold text-slate-900 hover:bg-slate-50"
            >
              <Navigation size={18} /> Directions
            </a>
            {canArrive ? (
              <button
                type="button"
                disabled={busy}
                onClick={onArrive}
                className={`flex h-[54px] items-center justify-center rounded-[14px] text-base font-semibold text-white disabled:opacity-60 ${here ? "bg-emerald-700 hover:bg-emerald-800" : "bg-sky-600 hover:bg-sky-700"}`}
              >
                {busy ? "One moment…" : here ? "Continue" : "I'm here"}
              </button>
            ) : (
              <button type="button" onClick={onOpen} className="h-[54px] rounded-[14px] border-[1.5px] border-slate-300 text-base font-semibold text-slate-900 hover:bg-slate-50">
                Open the visit
              </button>
            )}
          </div>
          {canArrive && !here && (
            <button type="button" onClick={onSkip} className="mt-3 w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900">
              Can't visit today
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Num({ n, state }: { n: number; state: StopState }) {
  if (state === "done")
    return (
      <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-emerald-700 text-white">
        <Check size={14} strokeWidth={3} />
      </span>
    );
  const tone =
    state === "skip"
      ? "border-slate-300 text-slate-400"
      : state === "now" || state === "next"
        ? "border-sky-600 bg-sky-600 text-white"
        : "border-slate-900 text-slate-900";
  return <span className={`grid size-[26px] shrink-0 place-items-center rounded-full border-2 text-xs font-semibold ${tone}`}>{n}</span>;
}

function RouteRow({ visit, n, state, picked, onPick }: { visit: VisitCard; n: number; state: StopState; picked: boolean; onPick: () => void }) {
  const sub =
    state === "done"
      ? `Done ${clockOf(visit.doneAt)}`
      : state === "skip"
        ? visit.skipReason
          ? MISS_WORDS[visit.skipReason as MissReason] ?? "Didn't happen"
          : "Didn't happen"
        : state === "now"
          ? `In the visit since ${clockOf(visit.checkedInAt)}`
          : placeOf(visit);
  const why = state === "todo" || state === "next" ? reasonOf(visit) : null;
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={picked}
        className={`-mx-4 flex w-[calc(100%+2rem)] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 sm:-mx-5 sm:w-[calc(100%+2.5rem)] sm:px-5 ${picked ? "bg-sky-50 shadow-[inset_3px_0_0_#0284c7]" : state === "now" ? "bg-sky-50/60" : ""}`}
      >
        <Num n={n} state={state} />
        <div className="min-w-0 flex-1">
          <div className={`truncate text-[14.5px] font-semibold ${state === "skip" ? "text-slate-500" : "text-slate-900"}`}>{visit.client.name}</div>
          <div className="truncate text-[12.5px] text-slate-500">{sub}</div>
        </div>
        {why && <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-semibold ${why.tone}`}>{why.text}</span>}
      </button>
    </li>
  );
}

function DayEnded({ route, done, onReport }: { route: VisitCard[]; done: number; onReport: () => void }) {
  return (
    <div className="pb-5">
      <div className="text-[13px] text-slate-500">Your day is closed</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-[40px] leading-none font-semibold tracking-tight text-slate-900">
          {done} of {route.length}
        </span>
        <span className="text-base font-medium text-slate-600">visits done</span>
      </div>
      <button type="button" onClick={onReport} className="mt-4 h-12 w-full rounded-xl bg-[#0d2230] text-[15px] font-semibold text-white">
        See the day report
      </button>
    </div>
  );
}

/** Why a stop can't happen: one reason, or another day (the stop moves to that day's route). */
export function SkipSheet({ visit, today, onClose }: { visit: VisitCard; today: string; onClose: () => void }) {
  const [reason, setReason] = useState<MissReason | null>(null);
  const [note, setNote] = useState("");
  const [moveTo, setMoveTo] = useState(shiftDay(today, 1));
  const action = useAction();
  const queries = useQueryClient();
  const reasons: MissReason[] = ["not_available", "busy", "closed", "out_of_town", "rescheduled", "other"];
  const words: Record<MissReason, string> = {
    not_available: "Not in the clinic",
    busy: "Too busy to see me",
    closed: "Clinic or office closed",
    out_of_town: "Out of town",
    rescheduled: "Moved to another day",
    other: "Other reason",
  };
  const save = () =>
    action.run(async () => {
      if (!reason) return;
      if (reason === "rescheduled") await api(`/api/mr/visits/${visit.id}/move`, { body: { day: moveTo, why: "Moved from today's route" } });
      else await api(`/api/mr/visits/${visit.id}/skip`, { body: { reason, note: note.trim() || null } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
      onClose();
    });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0d2230]/50 sm:items-center" role="dialog" aria-modal aria-label={`Why you can't visit ${visit.client.name}`}>
      <div className="w-full max-w-md rounded-t-3xl bg-white px-5 pt-3 pb-6 sm:rounded-2xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-semibold tracking-tight text-slate-900">Why can't you visit?</h2>
            <p className="text-[13px] text-slate-500">{visit.client.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <div className="mt-2 divide-y divide-slate-200">
          {reasons.map((one) => (
            <div key={one}>
              <label className="flex h-[52px] cursor-pointer items-center gap-3 text-[15px] font-medium text-slate-900">
                <input type="radio" name="why" className="size-5 accent-slate-900" checked={reason === one} onChange={() => setReason(one)} />
                {words[one]}
              </label>
              {reason === "rescheduled" && one === "rescheduled" && (
                <input
                  type="date"
                  aria-label="Which day"
                  className="mb-3 ml-8 h-11 w-[calc(100%-2rem)] rounded-xl border-[1.5px] border-slate-900 px-3 text-sm"
                  min={shiftDay(today, 1)}
                  value={moveTo}
                  onChange={(event) => setMoveTo(event.target.value)}
                />
              )}
              {reason === "other" && one === "other" && (
                <input
                  aria-label="Why"
                  placeholder="Say why"
                  className="mb-3 ml-8 h-11 w-[calc(100%-2rem)] rounded-xl border-[1.5px] border-slate-300 px-3 text-sm"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              )}
            </div>
          ))}
        </div>
        <Problem message={action.problem?.message} />
        <button
          type="button"
          disabled={!reason || action.busy}
          onClick={save}
          className="mt-4 h-[54px] w-full rounded-[14px] bg-[#0d2230] text-base font-semibold text-white disabled:opacity-50"
        >
          {reason === "rescheduled" ? "Move it" : "Skip this stop"}
        </button>
      </div>
    </div>
  );
}

/** Wide enough for the route beside the map. */
function useWide(): boolean {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setWide(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return wide;
}

/** The day's route on the street map: numbered pins in order, joined by a dashed line, and where
 *  the rep is (the blue dot; "find me" follows them). With no stop pinned it opens on the rep, else
 *  on where the day started. Under the sheet, the route is fitted above it. */
function RouteMap({
  route,
  nextId,
  start,
  sheet,
  focusId,
  onPick,
  onRoad,
}: {
  route: VisitCard[];
  nextId: number | null;
  start: string | null;
  sheet: boolean;
  focusId: number | null;
  onPick: (id: number) => void;
  onRoad: (road: Road | "finding" | "no-pin" | null) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const locate = useRef<maplibregl.GeolocateControl | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const ready = useRef(false);
  const latest = useRef({ route, nextId, start, sheet, focusId, onPick });
  latest.current = { route, nextId, start, sheet, focusId, onPick };
  const here = useRef<[number, number] | null>(null);
  const you = useRef<maplibregl.Marker | null>(null);

  const draw = (map: MapLibre, first: boolean) => {
    const { route: stops, nextId: next, start: began, sheet: under, focusId: focus } = latest.current;
    for (const one of markers.current) one.remove();
    markers.current = [];
    const points: [number, number][] = [];
    stops.forEach((visit, at) => {
      const where = lngLat(visit.client.pin);
      if (!where) return;
      points.push(where);
      const state = stopState(visit, next);
      const el = document.createElement("div");
      const big = focus ? visit.id === focus : state === "now" || state === "next";
      el.className = [
        "grid place-items-center rounded-full font-semibold shadow-md",
        "cursor-pointer",
        big ? "size-9 border-2 border-white bg-sky-600 text-[14px] text-white ring-[6px] ring-sky-500/25" : "size-7 border-[2.5px] text-[12px]",
        !big && state === "done" ? "border-emerald-700 bg-emerald-700 text-white" : "",
        !big && state === "skip" ? "border-slate-400 bg-white text-slate-400" : "",
        !big && (state === "todo" || state === "next" || state === "now") ? "border-slate-900 bg-white text-slate-900" : "",
      ].join(" ");
      if (state === "done") el.innerHTML = TICK;
      else el.textContent = String(at + 1);
      el.setAttribute("aria-label", `${at + 1}. ${visit.client.name}`);
      el.setAttribute("role", "button");
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        latest.current.onPick(visit.id);
      });
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(where).addTo(map));
    });
    const line = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: points } };
    const source = map.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(line);
    else {
      map.addSource("route", { type: "geojson", data: line });
      map.addLayer({ id: "route-halo", type: "line", source: "route", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 } });
      map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#0d2230", "line-width": 3, "line-dasharray": [1.5, 1.2] } });
    }
    const bottom = under ? Math.round(map.getContainer().clientHeight * 0.6) : 50;
    if (focus) return; // the picked stop's road is fitted by its own step
    if (points.length > 0) {
      const box: LngLatBoundsLike = [
        [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
        [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
      ];
      map.fitBounds(box, { padding: { top: 60, bottom, left: 40, right: 40 }, maxZoom: 15, duration: first ? 0 : 400 });
      return;
    }
    if (!first) return;
    // No stop pinned yet: where the day started, then the rep's own place (find me).
    const began_at = lngLat(began);
    if (began_at) map.jumpTo({ center: began_at, zoom: 13, padding: { top: 0, bottom, left: 0, right: 0 } });
    locate.current?.trigger();
  };

  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const map = drawMap({ container: holder.current, style: BASEMAP, bounds: PHILIPPINES as LngLatBoundsLike, attributionControl: { compact: true } });
    if (!map) return;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const finder = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, fitBoundsOptions: { maxZoom: 14 } });
    map.addControl(finder, "top-right");
    finder.on("geolocate", (at: GeolocationPosition) => {
      here.current = [at.coords.longitude, at.coords.latitude];
    });
    locate.current = finder;
    map.on("load", () => {
      ready.current = true;
      draw(map, true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      ready.current = false;
    };
  }, []);
  useEffect(() => {
    if (mapRef.current && ready.current) draw(mapRef.current, false);
  }, [route, nextId, focusId]);

  // The picked stop: the road from the rep to it (a solid blue line), fitted on screen; with no
  // location, the map goes to the place itself. Unpicked: the road goes and the whole day shows.
  useEffect(() => {
    const map = mapRef.current;
    const clear = () => {
      const source = map?.getSource("road") as maplibregl.GeoJSONSource | undefined;
      source?.setData({ type: "FeatureCollection", features: [] });
    };
    if (!focusId || !map) {
      clear();
      onRoad(null);
      return;
    }
    const visit = latest.current.route.find((one) => one.id === focusId);
    const to = lngLat(visit?.client.pin);
    const bottom = latest.current.sheet ? Math.round(map.getContainer().clientHeight * 0.6) : 50;
    clear();
    you.current?.remove();
    you.current = null;
    if (!to) {
      onRoad("no-pin");
      return;
    }
    const stop = new AbortController();
    onRoad("finding");
    void (async () => {
      const from = here.current ?? lngLat((await whereAmI()).place);
      if (stop.signal.aborted) return;
      if (!from) {
        map.flyTo({ center: to, zoom: 16, padding: { top: 40, bottom, left: 40, right: 40 }, duration: 600 });
        onRoad(null);
        return;
      }
      here.current = from;
      const dot = document.createElement("div");
      dot.className = "size-4 rounded-full border-[3px] border-white bg-blue-600 shadow-md ring-[6px] ring-blue-500/25";
      dot.setAttribute("aria-label", "You are here");
      you.current = new maplibregl.Marker({ element: dot }).setLngLat(from).addTo(map);
      const road = await roadBetween(from, to, stop.signal).catch(() => null);
      if (!road || stop.signal.aborted) return;
      const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: road.line } };
      const source = map.getSource("road") as maplibregl.GeoJSONSource | undefined;
      if (source) source.setData(data);
      else if (map.isStyleLoaded()) {
        map.addSource("road", { type: "geojson", data });
        map.addLayer({ id: "road-casing", type: "line", source: "road", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0c4a6e", "line-width": 9 } });
        map.addLayer({ id: "road", type: "line", source: "road", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0ea5e9", "line-width": 6, ...(road.straight ? { "line-dasharray": [1, 1] } : {}) } });
      }
      const all = [...road.line, from, to];
      map.fitBounds(
        [
          [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1]))],
          [Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))],
        ],
        { padding: { top: 70, bottom: bottom + 30, left: 60, right: 60 }, maxZoom: 16, duration: 600 },
      );
      onRoad(road);
    })();
    return () => stop.abort();
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={holder} className="h-full w-full" aria-label="Map of today's route" />;
}
