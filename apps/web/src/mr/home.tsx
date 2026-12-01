// My day in the field (SEFMED's Home, docs/PLAN.md 22), as one place that asks in order (Aryan,
// 23 Nov): 1 Start working (where do you work today, which town: picked from the country's list;
// starting also starts the CRM's attendance day), 2 "Where are you going now?" (today's visits,
// every kind together; someone not on the list is added right there), at the place I'm here and
// what happened, then the next one, 3 Stop working (the day report). The tiles stay under it. For
// a MedRep, and a team lead or head on their own calls; the CEO, Management and the Admin, who
// only look, go to the team's page.

import type { MrHome, VisitCard, WorkType } from "@2mg/api/mr";
import { KIND_ONE, MEETING_WORDS, WORK_HINTS, WORK_TYPES, WORK_WORDS } from "@2mg/api/mr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Building2,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  ClipboardList,
  Coffee,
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
import { type ReactNode, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Notice } from "../notice";
import { Button, CARD, Dialog, PageState, Problem, peso, useAction } from "../ui";
import { ActionSheet, Ask, Choices, clockOf, FIELD, Initial, Label, StatePill, useFieldRep, useMrMe, whereAmI } from "./parts";
import { AddVisitsDialog } from "./plan";
import { type TileArt, TilePicture } from "./tile-art";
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
      <h1 className="text-[22px] sm:text-[28px] font-semibold text-slate-900 tracking-tight">The field</h1>
      <p className="mt-2 text-sm text-slate-600">The field's day is the MedReps' and their team leads'.</p>
    </div>
  );
}

/** One's own field day (a MedRep's; a team lead's or head's own calls too). */
export function MrDay() {
  const query = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  const mr = useMrMe();
  const [placing, setPlacing] = useState<"start" | "menu" | "edit" | null>(null);
  const navigate = useNavigate();
  const queries = useQueryClient();
  const pause = useAction();
  const takeBreak = () =>
    pause.run(async () => {
      const { place } = await whereAmI();
      await api("/api/mr/day/break", { body: { on: true, place } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
    });
  const data = query.data;
  if (!data) return <PageState query={query} what="your day" />;
  const day = data.day;
  const c = data.counts;
  const left = c.open;
  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-3">
      {/* My day (Aryan, 28 Nov): no photo; Start working (or where the day stands) in a strip above
          the cards; the cards wide, each with its picture slanted on its right. */}
      <div className="relative">
        <div className="relative flex items-center justify-between text-left">
          <div>
            <h1 className="text-[24px] sm:text-[32px] leading-tight font-semibold tracking-tight text-ink">My day</h1>
            <div className="mt-0.5 text-[13px] text-slate-500">
              {data.person.name}
              {mr.data?.lead && mr.data.lead.id !== data.person.id ? ` · Team lead ${mr.data.lead.name}` : ""}
            </div>
          </div>
          <div className="text-right text-[13px] font-medium text-slate-700">
            {new Date(`${data.today}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
          </div>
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
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
            <Tile to="/visits" art="visits" label="Visits" sub={`${data.visits.length} today`} />
            <Tile to="/field/clients?kind=doctor" art="kols" label="KOLs" sub={`${data.tiles.doctors} doctor${data.tiles.doctors === 1 ? "" : "s"}`} />
            <Tile to="/field/clients?kind=firm" art="kbls" label="KBLs" sub={`${data.tiles.firms} firm${data.tiles.firms === 1 ? "" : "s"}`} />
            <Tile to="/field/clients?kind=hospital" art="hospitals" label="Hospitals" sub={`${data.tiles.hospitals} hospital${data.tiles.hospitals === 1 ? "" : "s"}`} />
            <Tile to="/field/plan" art="plan" label="Tour plan" />
            <Tile to="/orders" art="orders" label="My orders" />
            <Tile to="/visits/expenses" art="expenses" label="Expenses" sub={data.tiles.claimed ? `${peso(data.tiles.claimed)} this month` : undefined} />
            <Tile to="/me/leave" art="leaves" label="Leaves" />
            <Tile to="/field/holidays" art="holidays" label="Holidays" />
            <Tile to="/field/follow-ups" art="followups" label="Follow-ups" sub={data.tiles.followUpsDue ? `${data.tiles.followUpsDue} due` : undefined} />
            <Tile to="/field/day-report" art="dayreport" label="Day report" />
            <Tile to="/field/reports" art="reports" label="Reports" />
            <Tile to="/my/score" art="kpis" label="My KPIs" />
          </div>
        </div>
      </div>

      {day && !day.endedAt && data.can.work && <Now data={data} />}

      {day && (
        <div className="grid grid-cols-4 gap-2 text-center">
          <Figure label="Planned" value={c.planned} />
          <Figure label="Closed" value={c.done} tone="text-emerald-700" />
          <Figure label="Left" value={left} tone={left ? "text-amber-700" : undefined} />
          <Figure label="Ordered" value={c.bookedAmount ? peso(c.bookedAmount) : "—"} />
        </div>
      )}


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
      {(placing === "start" || placing === "edit") && (
        <PlaceDialog home={data} mode={placing} onClose={() => setPlacing(null)} />
      )}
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

/** A card of My day (Aryan, 28 Nov): wide, a thin border, the name and a line under it on the left;
 *  on the right its picture (tile-art.tsx), turned to face the side, whole and
 *  centred top to bottom (Aryan, 28 Nov). */
function Tile({ to, art, label, sub }: { to: string; art: TileArt; label: string; sub?: string }) {
  return (
    <Link
      to={to}
      className="group relative flex min-h-[84px] items-center overflow-hidden rounded-lg border border-slate-200 bg-white py-2.5 pr-22 pl-3.5 sm:pr-24 transition-colors hover:border-slate-300"
    >
      <span className="relative z-10 min-w-0">
        <span className="block text-[13px] leading-tight font-medium text-slate-900 sm:text-[14px]">{label}</span>
        {sub && <span className="mt-1 block text-[11px] leading-tight font-medium text-brand sm:text-xs">{sub}</span>}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -right-3.5 size-[74px] [transform:translateY(-50%)_perspective(320px)_rotateY(-20deg)_rotate(8deg)] sm:-right-4 sm:size-[80px]"
      >
        <TilePicture name={art} />
      </span>
    </Link>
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
  } else if (at) {
    line = <><b className="font-medium text-white">You are at {at.client.name}</b> since {clockOf(at.checkedInAt)}.</>;
    next = <Link to={`/visits/${at.id}`} className={go}>Say what happened and close the call <ChevronRight size={16} /></Link>;
  } else if (open.length) {
    line = <><b className="font-medium text-white">Where are you going now?</b> {open.length} visit{open.length === 1 ? "" : "s"} left today, next {open[0]?.client.name}.</>;
    next = <Link to="/field" className={go}>Open my day <ChevronRight size={16} /></Link>;
  } else if (over.length) {
    line = <><b className="font-medium text-white">Today's visits are done</b> ({over.length}). One more visit, or stop working and send the day report.</>;
    next = <Link to="/field" className={go}>Open my day <ChevronRight size={16} /></Link>;
  } else {
    line = <><b className="font-medium text-white">Working since {clockOf(day.startedAt)}{day.cities.length ? ` in ${day.cities.join(", ")}` : ""}.</b> Nothing is planned for today yet.</>;
    next = <Link to="/field" className={go}>Pick whom to visit <ChevronRight size={16} /></Link>;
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
          <Link
            to="/field"
            className="inline-flex h-9 items-center justify-center rounded-[9px] px-3.5 text-[13px] font-semibold text-white ring-1 ring-white/70 hover:bg-white/15"
          >
            Open
          </Link>
          {next}
        </div>
      </div>
      {starting && <PlaceDialog home={data} mode="start" onClose={() => setStarting(false)} />}
    </section>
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
              options={home.partners.map((one) => ({ key: String(one.id), label: one.name }))}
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
function Now({ data }: { data: MrHome }) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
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
              Say what happened and close the call <ChevronRight size={16} />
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
              <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-sky-700 hover:bg-sky-50">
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

      {adding && <AddVisitsDialog day={data.today} today thenOpen onClose={() => setAdding(false)} />}
    </section>
  );
}
