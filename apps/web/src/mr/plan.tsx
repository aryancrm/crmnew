// SEFMED's Tour Plan Calendar (docs/PLAN.md 22): the month with marks (tour plan, pending leave,
// cancelled / rejected leave, approved leave, holiday, back-dated visit), a list view; a tap on a
// day opens that day's one sheet (where: the kind of day and the town from the country's list;
// whom: the day's visits and Add visits); three lines over the calendar say how it goes and how
// many working days are filled; the month is sent to the team lead, who approves or sends it
// back; revisions and deviations are kept. On the
// CRM's own visits and customers; the lead's pages follow the company tree (the team switch).

import type { ClientKind, ClientList, DeviationRow, MrHome, PlanMonth, PlanStatus, VisitList, WorkType } from "@2mg/api/mr";
import type { RxDay } from "@2mg/api/types";
import { DEVIATION_WORDS, PLAN_WORDS, WORK_HINTS, WORK_TYPES, WORK_WORDS } from "@2mg/api/mr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, MapPin, MapPinOff, Plus, Send, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Notice } from "../notice";
import { useMe } from "../auth";
import { manilaToday } from "../team/range";
import { useHqNames } from "../team/hq-name";
import { TeamSwitch, useTeamUnit, withUnit } from "../team/switch";
import { perMonthWords, routeOf } from "../sellers/rx-route";
import { Button, CARD, Dialog, dayLabel, manilaDay, PageState, Problem, useAction } from "../ui";
import { NewDoctorForm } from "./new-doctor";
import { Ask, Choices, dayWords, FIELD, Label, MrHead, monthWords, shiftMonth, StatePill, useMenuLabel, useMrMe } from "./parts";
import { TownPicker } from "./towns";
import { EmptyState, NoInvoicesArt, NoVisitsArt } from "../no-results";
import { VisitPlanPage } from "../field/visit-plan";
import { DayMap, PinPicker } from "../field/plan-map";

// A week is Monday to Sunday everywhere (29 Nov, the walk: Sales performance's week, Team today's
// and the Visits report's disagreed); the calendar's rows too.
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MrPlanPage() {
  const [params, setParams] = useSearchParams();
  const mr = useMrMe();
  const view = params.get("view");
  if (view === "deviations") return <Deviations />;
  if (view === "team" && mr.data && mr.data.access !== "mr") return <TeamPlans />;
  // The same month's plan by customer, under Tour plan's own address, so the menu lights Tour plan
  // and the top line says "Calls › Tour plan" (29 Nov, the walk: at /visits/plan it lit "My doctor
  // calls"). /visits/plan still opens it, moved here.
  if (view === "customers") return <VisitPlanPage />;
  return <PlanCalendar person={params.get("person")} month={params.get("month")} onMonth={(month) => { const out = new URLSearchParams(params); out.set("month", month); setParams(out, { replace: true }); }} />;
}

function PlanCalendar({ person, month, onMonth }: { person: string | null; month: string | null; onMonth: (month: string) => void }) {
  const queries = useQueryClient();
  const action = useAction();
  // Whose plan, after their HQ (Aryan's phase 5, PLAN 269).
  const { named } = useHqNames();
  const query = useQuery({
    queryKey: ["mr", "plan", person, month],
    queryFn: () => api<PlanMonth>(`/api/mr/plan?${new URLSearchParams({ ...(person ? { person } : {}), ...(month ? { month } : {}) })}`),
    placeholderData: (previous) => previous,
  });
  const [list, setList] = useState(false);
  // The picked day is kept by its date, so its sheet shows the plan as it stands after each change.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [pinning, setPinning] = useState<{ id: number; name: string } | null>(null);
  const [deciding, setDeciding] = useState<"approve" | "back" | null>(null);
  const [warning, setWarning] = useState(false);
  const data = query.data;
  if (!data) return <PageState query={query} what="the tour plan" />;
  const blank = (new Date(`${data.month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const mine = !person;
  const send = () =>
    action.run(async () => {
      await api("/api/mr/plan/send", { body: { month: data.month } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
    });
  const status = data.plan.status;
  const missing = data.days.filter((one) => one.work && !one.leave && !one.plan && one.planned === 0 && one.day >= data.today);
  // The day shown beside the map: the one tapped, else today (in this month), else the first working day.
  const picked = data.days.find((one) => one.day === pickedDay) ?? data.days.find((one) => one.day === data.today) ?? data.days.find((one) => one.work) ?? data.days[0] ?? null;
  const ahead = data.days.filter((one) => one.work && one.leave !== "approved" && one.day >= data.today);
  const filled = ahead.length - missing.filter((one) => one.leave !== "approved").length;
  return (
    <div className={`mx-auto flex max-w-screen-2xl flex-col gap-3 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <MrHead
        // The menu's word (29 Nov: it said "Tour plan calendar" under "Tour plan").
        title="Tour plan"
        back="/field"
        sub={`${mine ? "" : `${named(data.person.id, data.person.name)} · `}${status ? `${PLAN_WORDS[status]}${data.plan.revision ? ` · revision ${data.plan.revision}` : ""}` : "Not made yet"}`}
        actions={
          <span className="flex items-center gap-1">
            {/* The same plan seen by customer: how many visits each one's visits a month (on My doctors' list) or class asks for, and "Make my plan". */}
            <Link
              to={`/field/plan?${new URLSearchParams({ view: "customers", ...(person ? { person } : {}), month: data.month.slice(0, 7) })}`}
              className="rounded-lg px-2 py-1 text-[13px] font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              By customer
            </Link>
          </span>
        }
      />
      {/* No working day left in the month (29 Nov, the walk: "0 of 0 working days filled" and still
          "Send the month"): the next month is the one to plan. */}
      {mine && data.can.edit && ahead.length === 0 && data.month.slice(0, 7) === data.today.slice(0, 7) && (
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] text-slate-700`}>
          <span>No working day is left in {monthWords(data.month).split(" ")[0]}.</span>
          <Button small variant="primary" onClick={() => onMonth(shiftMonth(data.month, 1))}>
            Plan {monthWords(shiftMonth(data.month, 1)).split(" ")[0]}
          </Button>
        </div>
      )}
      {mine && data.can.edit && status !== "approved" && ahead.length > 0 && (
        <ol className={`${CARD} flex flex-col gap-1 px-4 py-3 text-[13px] text-slate-700`}>
          <li><b className="font-medium text-slate-900">1.</b> Tap a day.</li>
          <li><b className="font-medium text-slate-900">2.</b> Say which town you work in that day and add whom you will visit.</li>
          <li>
            <b className="font-medium text-slate-900">3.</b> When every working day is filled, send the month to your team lead.{" "}
            <span className={`font-medium ${filled === ahead.length ? "text-emerald-700" : "text-amber-700"}`}>
              {filled} of {ahead.length} working days filled.
            </span>
          </li>
        </ol>
      )}
      {data.plan.note && (
        <Notice icon={status === "sent_back" ? TriangleAlert : CheckCircle2} title={data.plan.decidedBy}>
          {data.plan.note}
        </Notice>
      )}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex min-w-0 flex-col gap-3">
      <div className={`${CARD} overflow-hidden`}>
        <div className="flex items-center justify-between bg-sky-200/70 px-3 py-2">
          <Button small variant="quiet" aria-label="Month before" onClick={() => onMonth(shiftMonth(data.month, -1))}><ChevronLeft size={16} /></Button>
          <span className="font-medium text-sky-900">{monthWords(data.month)}</span>
          <Button small variant="quiet" aria-label="Month after" onClick={() => onMonth(shiftMonth(data.month, 1))}><ChevronRight size={16} /></Button>
        </div>
        {list ? (
          <ul className="divide-y divide-slate-100">
            {data.days.filter((one) => one.plan || one.planned || one.holiday || one.leave).map((one) => (
              <li key={one.day}>
                <button type="button" onClick={() => setPickedDay(one.day)} aria-pressed={one.day === picked?.day} className="flex w-full justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
                  <span>
                    <b className="font-medium">{dayWords(one.day)}</b>{" "}
                    {one.plan ? `${WORK_WORDS[one.plan.workType]} · ${one.plan.cities.join(", ")}` : ""}
                    {one.holiday ? ` · ${one.holiday}` : ""}
                    {one.leave ? ` · leave ${one.leave}` : ""}
                  </span>
                  <span className="text-slate-500">{one.done}/{one.planned} visits</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid grid-cols-7 text-center">
            {WEEK.map((one) => (
              <div key={one} className="bg-sky-100/60 py-1.5 text-xs font-medium text-sky-900">{one}</div>
            ))}
            {Array.from({ length: blank }, (_, at) => <div key={`b${at}`} />)}
            {data.days.map((one) => (
              <button
                key={one.day}
                type="button"
                onClick={() => {
                  setPickedDay(one.day);
                  setFocusId(null);
                }}
                aria-pressed={one.day === picked?.day}
                className={`relative min-h-14 border-t border-l border-slate-100 p-1 text-sm transition-colors duration-150 hover:bg-sky-50 ${one.day === data.today ? "bg-sky-300/60 font-medium" : ""} ${one.day === picked?.day ? "z-10 ring-2 ring-inset ring-sky-600" : ""} ${!one.work ? "text-slate-400" : "text-slate-800"}`}
              >
                <span className="absolute top-1 left-1 flex gap-0.5">
                  {(one.plan || one.planned > 0) && <Dot tone="bg-emerald-500" />}
                  {one.leave === "asked" && <Dot tone="bg-yellow-400" />}
                  {one.leave === "refused" && <Dot tone="bg-rose-500" />}
                  {one.leave === "approved" && <Dot tone="bg-purple-500" />}
                  {one.holiday && <Dot tone="bg-indigo-800" />}
                  {one.backDated > 0 && <Dot tone="bg-cyan-400" />}
                </span>
                <span className="block pt-2">{Number(one.day.slice(8))}</span>
                {one.planned > 0 && <span className="block text-[10px] text-slate-500">{one.done}/{one.planned}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-1 px-1 text-xs text-slate-700 sm:grid-cols-3">
        <li className="flex items-center gap-1.5"><Dot tone="bg-emerald-500" /> Tour plan</li>
        <li className="flex items-center gap-1.5"><Dot tone="bg-yellow-400" /> Pending leave</li>
        <li className="flex items-center gap-1.5"><Dot tone="bg-rose-500" /> Cancelled / rejected leave</li>
        <li className="flex items-center gap-1.5"><Dot tone="bg-purple-500" /> Approved leave</li>
        <li className="flex items-center gap-1.5"><Dot tone="bg-indigo-800" /> Holiday</li>
        <li className="flex items-center gap-1.5"><Dot tone="bg-cyan-400" /> Back-dated visit</li>
      </ul>
      {picked && (
        <DayStops
          data={data}
          day={picked}
          person={person}
          focusId={focusId}
          onFocus={setFocusId}
          onPlace={() => setPlacing(true)}
          onAdd={() => setAdding(true)}
          onPin={setPinning}
        />
      )}
      </div>
      {picked && (
        <div className="order-first h-72 overflow-hidden rounded-2xl ring-1 ring-slate-200 lg:sticky lg:top-4 lg:order-none lg:h-[calc(100dvh-7rem)] lg:max-h-[760px]">
          <DayStopsMap day={picked.day} person={person} focusId={focusId} onPick={setFocusId} />
        </div>
      )}
      </div>
      {mine && data.can.edit && missing.length > 0 && status !== "approved" && (
        <Notice icon={CalendarDays} title={<>Days still empty: {missing.map((one) => Number(one.day.slice(8))).join(", ")}.</>}>
          Tap one to fill it.
        </Notice>
      )}
      {mine && status === "sent" && (
        <div className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">
          The month is with your team lead{data.plan.sentAt ? ` since ${dayWords(manilaDay(data.plan.sentAt))}` : ""}. Changes wait for the answer.
        </div>
      )}
      <Problem message={action.problem?.message} />
      {data.can.send && (
        <Button variant="primary" className="w-full" disabled={action.busy} onClick={() => (filled < ahead.length ? setWarning(true) : send())}>
          <Send size={15} /> Send the month to my team lead
        </Button>
      )}
      {/* Step 3 says to send when every working day is filled: sending with days empty asks first
          (29 Nov, the walk: December went with 1 of 22 days filled and no word). */}
      {warning && (
        <Dialog title="Send with days still empty?" sub={`${filled} of ${ahead.length} working days filled`} onClose={() => setWarning(false)} busy={action.busy}>
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>
              Still empty: {missing.map((one) => Number(one.day.slice(8))).join(", ")}. Your team lead sees the month as it is.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => setWarning(false)}>Fill them first</Button>
              <Button
                variant="primary"
                disabled={action.busy}
                onClick={() => {
                  setWarning(false);
                  send();
                }}
              >
                Send anyway
              </Button>
            </div>
          </div>
        </Dialog>
      )}
      {data.can.decide && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={() => setDeciding("approve")}>Approve</Button>
          <Button onClick={() => setDeciding("back")}>Send back</Button>
        </div>
      )}
      {data.revisions.length > 0 && (
        <section className={`${CARD} p-4`}>
          <h2 className="mb-2 text-sm font-medium">Revisions</h2>
          <ul className="text-[13px] text-slate-700">
            {data.revisions.map((one) => (
              <li key={one.revision}>Revision {one.revision}: {one.status === "approved" ? "approved" : "sent back"} by {one.by} · {one.visits} visits{one.note ? ` · ${one.note}` : ""}</li>
            ))}
          </ul>
        </section>
      )}
      {data.deviations.length > 0 && <DeviationList rows={data.deviations} />}

      {picked && placing && !adding && (
        <DaySheet data={data} day={picked} person={person} onAdd={() => setAdding(true)} onClose={() => setPlacing(false)} />
      )}
      {pinning && (
        <PinPicker customerId={pinning.id} name={pinning.name} near={null} onClose={() => setPinning(null)} />
      )}
      {picked && adding && (
        <AddVisitsDialog day={picked.day} cities={picked.plan?.cities} approved={status === "approved"} fixedDay onClose={() => setAdding(false)} />
      )}
      {deciding && <DecideDialog data={data} approve={deciding === "approve"} onClose={() => setDeciding(null)} />}
    </div>
  );
}

function Dot({ tone }: { tone: string }) {
  return <span className={`inline-block size-1.5 rounded-full ${tone}`} />;
}

/** One day of the tour plan in one sheet (Aryan, 23 Nov): 1 where (the kind of day and the town,
 *  picked from the country's list), 2 whom (the day's visits, Add visits), then the day's page. */
/** A day's visits, every kind (the same three lists Day sheet reads, so both stay in step). */
function useDayVisits(day: string, person: string | null) {
  const visitsOf = (kind: ClientKind) => ({
    queryKey: ["mr", "visits", kind, null, day, person],
    queryFn: () => api<VisitList>(`/api/mr/visits?${new URLSearchParams({ kind, day, ...(person ? { person } : {}) })}`),
  });
  const doctors = useQuery(visitsOf("doctor"));
  const hospitals = useQuery(visitsOf("hospital"));
  const firms = useQuery(visitsOf("firm"));
  return {
    visits: [doctors, hospitals, firms].flatMap((q) => q.data?.rows ?? []),
    loading: [doctors, hospitals, firms].some((q) => q.isPending),
  };
}

function DayStopsMap({ day, person, focusId, onPick }: { day: string; person: string | null; focusId: number | null; onPick: (id: number) => void }) {
  const { visits } = useDayVisits(day, person);
  return <DayMap visits={visits} focusId={focusId} onPick={onPick} />;
}

/** The picked day beside the map (15 Dec, "like Today"): where, then the stops in order; a stop not
 *  pinned yet says so and is pinned right there on the map. */
function DayStops({
  data,
  day: one,
  person,
  focusId,
  onFocus,
  onPlace,
  onAdd,
  onPin,
}: {
  data: PlanMonth;
  day: PlanMonth["days"][number];
  person: string | null;
  focusId: number | null;
  onFocus: (id: number) => void;
  onPlace: () => void;
  onAdd: () => void;
  onPin: (customer: { id: number; name: string }) => void;
}) {
  const { visits, loading } = useDayVisits(one.day, person);
  const may = data.can.edit && one.day >= data.today;
  const known = one.plan;
  const unpinned = visits.filter((v) => !v.client.pin).length;
  const note = one.holiday ?? (one.leave ? `Leave (${one.leave})` : !one.work ? "Not a working day" : null);
  return (
    <section className={`${CARD} flex flex-col gap-3 p-4`} aria-label="The day's stops">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-slate-900">
            {new Date(`${one.day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
          </h2>
          <p className="truncate text-[13px] text-slate-500">
            {known ? `${known.cities.join(", ") || WORK_WORDS[known.workType]} · ${WORK_HINTS[known.workType]}` : (note ?? "No place set yet")}
          </p>
        </div>
        {may && (
          <Button small onClick={onPlace}>{known ? "Change" : "Set the place"}</Button>
        )}
      </div>
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-semibold text-slate-900">Stops {visits.length > 0 ? `(${visits.length})` : ""}</span>
        {unpinned > 0 && <span className="text-amber-700">{unpinned} not pinned yet</span>}
      </div>
      <ol className="flex flex-col">
        {visits.map((v, at) => {
          const done = v.status === "done";
          const skipped = v.status === "skipped" || v.status === "missed";
          const on = v.id === focusId;
          return (
            <li key={v.id} className={`flex items-center gap-3 rounded-xl px-2 py-2 transition-colors duration-150 ${on ? "bg-sky-50" : "hover:bg-slate-50"}`}>
              <button type="button" onClick={() => onFocus(v.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Show ${v.client.name} on the map`}>
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full border-[2.5px] text-[12px] font-semibold ${
                    done ? "border-emerald-700 bg-emerald-700 text-white" : skipped ? "border-slate-300 text-slate-400" : on ? "border-sky-600 bg-sky-600 text-white" : "border-slate-900 text-slate-900"
                  }`}
                >
                  {done ? <Check size={13} strokeWidth={3} /> : at + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-sm font-semibold ${skipped ? "text-slate-400 line-through" : "text-slate-900"}`}>{v.client.name}</span>
                  <span className="block truncate text-xs text-slate-500">{[v.client.detail ?? v.client.specialty, v.client.city].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
              {v.client.pin ? (
                <span className="flex shrink-0 items-center gap-1 text-xs text-emerald-700" title="Pinned on the map"><MapPin size={14} /> Pinned</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onPin({ id: v.client.id, name: v.client.name })}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50"
                >
                  <MapPinOff size={14} /> Pin it
                </button>
              )}
            </li>
          );
        })}
        {!loading && visits.length === 0 && (
          <li className="rounded-xl border border-dashed border-slate-300 px-3 py-5 text-center text-[13px] text-slate-500">
            No stops on this day yet.
          </li>
        )}
      </ol>
      {may && (
        <button
          type="button"
          onClick={onAdd}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-sky-300 bg-sky-50/60 text-sm font-semibold text-sky-700 transition-colors hover:bg-sky-50"
        >
          <Plus size={16} /> Add a stop
        </button>
      )}
      {visits.length > 0 && (
        <Link to={`/visits?day=${one.day}${person ? `&person=${person}` : ""}`} className="text-xs font-semibold text-sky-700">
          Open the day's visits
        </Link>
      )}
    </section>
  );
}

function DaySheet({ data, day: one, person, onAdd, onClose }: { data: PlanMonth; day: PlanMonth["days"][number]; person: string | null; onAdd: () => void; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const day = one.day;
  const known = one.plan;
  const may = data.can.edit && day >= data.today;
  const [changing, setChanging] = useState(!known);
  const [workType, setWorkType] = useState<WorkType | null>(known?.workType ?? null);
  const [cities, setCities] = useState<string[]>(known?.cities ?? []);
  const [why, setWhy] = useState("");
  // Whom one may work with: their team lead, team-mates and those under them (the company tree).
  const home = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home"), enabled: may });
  const [withWhom, setWithWhom] = useState<number[]>(known?.workingWith.map((w) => w.id) ?? []);
  const others = home.data?.partners ?? [];
  const visitsOf = (kind: ClientKind) => ({
    queryKey: ["mr", "visits", kind, null, day, person],
    queryFn: () => api<VisitList>(`/api/mr/visits?${new URLSearchParams({ kind, day, ...(person ? { person } : {}) })}`),
  });
  const doctors = useQuery(visitsOf("doctor"));
  const hospitals = useQuery(visitsOf("hospital"));
  const firms = useQuery(visitsOf("firm"));
  const visits = [doctors, hospitals, firms].flatMap((q) => q.data?.rows ?? []);
  const ready = workType !== null && (workType === "transit" || cities.length > 0);
  const save = () =>
    action.run(async () => {
      await api("/api/mr/plan/day", { body: { day, workType, cities, workingWith: withWhom, why: why || null } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
      setChanging(false);
    });
  const note = one.holiday ?? (one.leave ? `Leave (${one.leave})` : !one.work ? "Not a working day" : null);
  return (
    // The day in full words, as "Friday, November 27" (Aryan, 27 Nov).
    <Dialog
      title={new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
      sub={note ?? undefined}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-5">
        <Ask n={1} text="Where do you work that day?" done={Boolean(known) && !changing}>
          {known && !changing ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
              <span>
                <b>{known.cities.join(", ") || WORK_WORDS[known.workType]}</b>
                <span className="block text-xs text-slate-500">
                  {WORK_HINTS[known.workType]}
                  {known.workingWith.length ? ` · with ${known.workingWith.map((w) => w.name).join(", ")}` : ""}
                </span>
              </span>
              {may && <Button small onClick={() => setChanging(true)}>Change</Button>}
            </div>
          ) : may ? (
            <div className="flex flex-col gap-3">
              <Choices options={WORK_TYPES.map((key) => ({ key, label: WORK_HINTS[key] }))} value={workType ? [workType] : []} onChange={(next) => setWorkType(next[0] ?? null)} />
              {workType !== null && workType !== "transit" && (
                <Label text="Which town or city? *" error={action.at("cities")}>
                  <TownPicker value={cities} onChange={setCities} suggested={data.cities} />
                </Label>
              )}
              {ready && others.length > 0 && (
                <Label text="Working with (skip if alone)">
                  <Choices
                    options={others.map((w) => ({ key: String(w.id), label: w.hq ? `${w.hq} · ${w.name}` : w.name }))}
                    value={withWhom.map(String)}
                    onChange={(next) => setWithWhom(next.map(Number))}
                    many
                  />
                </Label>
              )}
              {data.plan.status === "approved" && (
                <Label text="Why the change? (the plan is approved) *" error={action.at("why")}>
                  <input className={FIELD} value={why} onChange={(event) => setWhy(event.target.value)} />
                </Label>
              )}
              <Problem message={action.general(["cities", "why"])} />
              <div className="flex gap-2">
                <Button variant="primary" className="flex-1" disabled={action.busy || !ready} onClick={save}>{action.busy ? "Saving…" : "Save the day's place"}</Button>
                {known && <Button onClick={() => setChanging(false)}>Cancel</Button>}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">No place was planned for this day.</p>
          )}
        </Ask>

        <Ask n={2} text={`Whom will you visit? (${visits.length})`} done={visits.length > 0}>
          <ul className="flex flex-col gap-2">
            {visits.map((v) => (
              <li key={v.id}>
                <Link to={`/visits/${v.id}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:border-sky-300">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{v.client.name}</span>
                    <span className="block truncate text-xs text-slate-500">{[v.client.detail ?? v.client.specialty, v.client.city].filter(Boolean).join(", ")}</span>
                  </span>
                  <StatePill visit={v} />
                </Link>
              </li>
            ))}
            {visits.length === 0 && (
              <li>
                <EmptyState art={<NoVisitsArt size={150} />} medium title="No visits on this day yet.">
                  The customers planned for this day show here.
                </EmptyState>
              </li>
            )}
          </ul>
          {may && (
            <Button variant={known && !changing && visits.length === 0 ? "primary" : "plain"} onClick={onAdd}>
              <Plus size={15} /> Add visits
            </Button>
          )}
          {visits.length > 0 && (
            <p className="text-xs text-slate-500">
              Tap a visit to move it to another day or skip it.{" "}
              <Link to={`/visits?day=${day}${person ? `&person=${person}` : ""}`} className="font-semibold text-sky-700">Open the day's visits</Link>
            </p>
          )}
        </Ask>
      </div>
    </Dialog>
  );
}


/** A line of the picker (29 Nov, the design): an Rx CHC's doctor on his list says his visits a
 *  month and this month's done ("2 a month · 0 done", the doctor master: never "Tier") and his
 *  refill (or that he hasn't bought yet), and the town; one not on the list says so. Anyone else:
 *  what they are, the town, the month's visits, and whose they are when not one's own. The code is
 *  no longer shown; the search still finds it. */
export function pickLine(one: Pick<ClientList["rows"][number], "city" | "specialty" | "detail" | "visitsThisMonth" | "assignedTo">, doctor: RxDay["doctors"][number] | null | undefined, myId: number, today: string): string {
  if (doctor !== undefined) {
    if (!doctor?.tier) return [one.specialty ?? one.detail, one.city].filter(Boolean).join(" · ");
    const bought = doctor.refillOn
      ? `refill ${dayLabel(doctor.refillOn, today)}`
      : doctor.lastOrder
        ? `last order ${dayLabel(doctor.lastOrder, today)}`
        : "hasn't bought yet";
    return [`${perMonthWords(doctor.due)} · ${doctor.visits} done`, bought, one.city].filter(Boolean).join(" · ");
  }
  return [
    one.specialty ?? one.detail,
    one.city,
    one.visitsThisMonth ? `${one.visitsThisMonth} visit${one.visitsThisMonth === 1 ? "" : "s"} this month` : null,
    one.assignedTo && one.assignedTo.id !== myId ? one.assignedTo.name : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
/** The kinds in plain words (15 Dec 2026: no KOLs or KBLs on screen). */
const KIND_PLAIN: Record<ClientKind, string> = { doctor: "Doctors", hospital: "Hospitals", firm: "Drugstores and distributors" };
const PICK_PAGE = 30;
const WHYS = ["They called me", "I was nearby", "Urgent order", "My team lead asked", "Follow-up due", "A new doctor"];

/** The doctors' list of the picker came up empty: what to do next. A doctor not on file is added
 *  right here (Aryan, 29 Nov: "new doctors are visited all the time"; the visit could go no further),
 *  with an empty list too; a town picked may only be narrowing him out. */
export function PickNone({
  q,
  cities,
  kind,
  onAnyTown,
  onNewDoctor,
}: {
  q: string;
  cities: string[];
  kind: ClientKind;
  onAnyTown: () => void;
  onNewDoctor: () => void;
}) {
  const typed = q.trim();
  return (
    <li className="flex flex-col items-center gap-2 px-3 py-4 text-center text-xs text-slate-500">
      <span>{typed ? `No one of yours named "${typed}" here.` : cities.length ? `None of yours in ${cities.join(", ")}.` : "None of yours here yet."}</span>
      {cities.length > 0 && (
        <button type="button" className="font-semibold text-sky-700" onClick={onAnyTown}>
          Look in any town
        </button>
      )}
      {kind === "doctor" && <NewDoctorButton typed={typed} onPress={onNewDoctor} />}
    </li>
  );
}

/** "Add new doctor «typed name»" (or "Add a new doctor" when nothing is typed). */
export function NewDoctorButton({ typed, onPress }: { typed: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-sky-700"
    >
      <Plus size={15} className="shrink-0" />
      <span className="min-w-0 break-words">{typed ? `Add new doctor «${typed}»` : "Add a new doctor"}</span>
    </button>
  );
}

/** Add a visit, asked in order (Aryan, 23 Nov): when, whom (search by name; the town only narrows
 *  the list), and why when the day has started or the month's plan is approved. From My day it is
 *  today's, and the visit opens straight after (`thenOpen`); from the tour plan the day is fixed.
 *  A doctor who isn't on the list is added right here, by the short form, and ticked (29 Nov). */
export function AddVisitsDialog({
  day: asked,
  kind: firstKind,
  cities: dayCities,
  preset,
  approved,
  today: forToday,
  fixedDay,
  thenOpen,
  keepPicker,
  onClose,
}: {
  day: string;
  /** The list to open on; left out, the kind this person has most of (a hospital rep's hospitals). */
  kind?: ClientKind;
  cities?: string[];
  preset?: number[];
  approved?: boolean;
  /** Today's visit, from My day: the day isn't asked. */
  today?: boolean;
  /** The tour plan's day: the day isn't asked. */
  fixedDay?: boolean;
  thenOpen?: boolean;
  /** The list stays on screen with the preset ticked (the route's "Visit": whom it is shows). */
  keepPicker?: boolean;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const today = manilaToday();
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const [pickedDay, setDay] = useState(asked < today ? today : asked);
  const [otherDay, setOtherDay] = useState(pickedDay !== today && pickedDay !== tomorrow);
  const [kindPicked, setKind] = useState<ClientKind | null>(firstKind ?? null);
  const [cities, setCities] = useState<string[]>(dayCities ?? []);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<number[]>(preset ?? []);
  // The picker is one search box with its list dropping under it (15 Dec): open at first, so the rep sees
  // whom they can pick; the names picked stay as tags under the box even when the search changes.
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [pickedNames, setPickedNames] = useState<Record<number, string>>({});
  const pickerBox = useRef<HTMLDivElement>(null);
  // A tap anywhere outside the box and its list closes the list (a tap on a name keeps it open, to pick more).
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!pickerBox.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const toggle = (one: { id: number; name: string }) => {
    setPicked((all) => (all.includes(one.id) ? all.filter((id) => id !== one.id) : [...all, one.id]));
    setPickedNames((names) => ({ ...names, [one.id]: one.name }));
  };
  const [why, setWhy] = useState("");
  // The new doctor's short form in place of the list, started with what was typed (null: the list).
  const [newDoctor, setNewDoctor] = useState<string | null>(null);
  const home = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  // Once today's field day is closed (the day report sent), a visit goes on another day: "Today"
  // is not offered and the day moves to tomorrow (29 Nov, the walk: a visit went on a closed day,
  // which could not be started).
  const closedToday = Boolean(home.data?.day?.endedAt);
  const day = closedToday && pickedDay === today ? tomorrow : pickedDay;
  // An Rx CHC's doctors: each line says his visits a month, the month's visits done and his refill,
  // the route's doctors first (29 Nov, the design; the line said "CUS-92105 · Manila · Marwin Dy").
  const me = useMe().data;
  const rxRep = me?.role === "medrep" && me.channel?.code === "RX";
  const rxDay = useQuery({ queryKey: ["rx", "day"], queryFn: () => api<RxDay>("/api/rx/day"), enabled: rxRep });
  const doctorOf = new Map((rxDay.data?.doctors ?? []).map((one) => [one.customerId, one]));
  const routeAt = new Map(routeOf(rxDay.data?.doctors ?? []).map((one, at) => [one.customerId, at]));
  const t = home.data?.tiles;
  const kind: ClientKind = kindPicked ?? (t && t.hospitals > t.doctors && t.hospitals >= t.firms ? "hospital" : t && t.firms > t.doctors ? "firm" : "doctor");
  const list = useQuery({
    queryKey: ["mr", "pick", kind, cities.join("|"), q],
    queryFn: () => api<ClientList["rows"]>(`/api/mr/clients/pick?${new URLSearchParams({ kind, cities: cities.join("|"), ...(q ? { q } : {}) })}`),
    placeholderData: (previous) => previous,
  });
  const allCities = useQuery({ queryKey: ["mr", "cities"], queryFn: () => api<{ cities: string[] }>("/api/mr/cities"), staleTime: 5 * 60_000 });
  // The route's doctors first (in the route's order), then the rest of his list (4 a month first), then the
  // others, as the server sent them.
  const rank = (id: number) => routeAt.get(id) ?? (doctorOf.get(id)?.tier ? 100 + (doctorOf.get(id)?.tier ?? 0) : 1000);
  const pickRows = rxRep ? [...(list.data ?? [])].sort((a, b) => rank(a.id) - rank(b.id)) : (list.data ?? []);
  const presetOnly = Boolean(preset?.length) && !keepPicker;
  const dayAsked = !forToday && !fixedDay;
  // Why is asked once today's work has started, or once the month's plan is approved (the API says so too).
  const needWhy = Boolean(approved) || (day === today && Boolean(home.data?.day)) || Boolean(action.at("why"));
  const towns = [...new Set([...(dayCities ?? []), ...(allCities.data?.cities ?? [])])];
  const n = { whom: dayAsked ? 2 : 1, why: (dayAsked ? 2 : 1) + (presetOnly ? 0 : 1) };
  // The new doctor's town to start with: the one town the list is narrowed to, else today's one town.
  const workTowns = home.data?.day?.cities ?? [];
  const newTown = cities.length === 1 ? cities[0] : workTowns.length === 1 ? workTowns[0] : "";
  const typed = q.trim();
  return (
    <Dialog
      title={forToday ? "Whom are you going to see?" : "Add a visit"}
      sub={
        dayAsked
          ? undefined
          : forToday
            ? "Added to today's visits"
            : closedToday && day === tomorrow
              ? `For ${dayWords(day)}: today's day is closed`
              : `For ${dayWords(day)}`
      }
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-5">
        {dayAsked && (
          <Ask n={1} text="When?" done>
            <Choices
              options={[
                ...(closedToday ? [] : [{ key: "today", label: "Today" }]),
                { key: "tomorrow", label: "Tomorrow" },
                { key: "other", label: "Another day" },
              ]}
              value={[otherDay ? "other" : day === today ? "today" : "tomorrow"]}
              onChange={(next) => {
                setOtherDay(next[0] === "other");
                if (next[0] === "today") setDay(today);
                if (next[0] === "tomorrow") setDay(tomorrow);
              }}
            />
            {otherDay && <input type="date" aria-label="The day" className={FIELD} min={closedToday ? tomorrow : today} value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />}
            {closedToday && <p className="text-xs text-slate-500">Today's day is closed (the day report is sent): the visit goes on another day.</p>}
            <Problem message={action.at("day")} />
          </Ask>
        )}
        {!presetOnly && newDoctor !== null && (
          <Ask n={n.whom} text="Whom will you visit?" done={false}>
            <NewDoctorForm
              typed={newDoctor}
              town={newTown}
              towns={[...new Set([...workTowns, ...towns])]}
              onAdded={(doctor) => {
                // Ticked at once, and shown in the list (any town, his name searched).
                setPicked((all) => (all.includes(doctor.id) ? all : [...all, doctor.id]));
                setPickedNames((names) => ({ ...names, [doctor.id]: doctor.name }));
                setKind("doctor");
                setCities([]);
                setQ(doctor.name);
                setNewDoctor(null);
              }}
              onBack={() => setNewDoctor(null)}
            />
          </Ask>
        )}
        {!presetOnly && newDoctor === null && (
          <Ask n={n.whom} text="Whom will you visit?" done={picked.length > 0}>
            <div className="grid gap-2 sm:grid-cols-2">
              <select className={FIELD} aria-label="Kind" value={kind} onChange={(event) => setKind(event.target.value as ClientKind)}>
                {(["doctor", "hospital", "firm"] as ClientKind[]).map((key) => (
                  <option key={key} value={key}>{KIND_PLAIN[key]}</option>
                ))}
              </select>
              {towns.length > 1 && (
                <select className={FIELD} aria-label="Town" value={cities.length === 1 ? cities[0] : ""} onChange={(event) => setCities(event.target.value ? [event.target.value] : [])}>
                  <option value="">Any town</option>
                  {towns.map((one) => (
                    <option key={one} value={one}>{one}</option>
                  ))}
                </select>
              )}
            </div>
            <div
              ref={pickerBox}
              className="flex flex-col"
            >
              <input
                className={FIELD}
                role="combobox"
                aria-expanded={open}
                aria-controls="visit-pick-list"
                aria-autocomplete="list"
                value={q}
                onFocus={() => setOpen(true)}
                onClick={() => setOpen(true)}
                onChange={(event) => {
                  setQ(event.target.value);
                  setActive(0);
                  setOpen(true);
                }}
                onKeyDown={(event) => {
                  const shown = pickRows.slice(0, PICK_PAGE);
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setOpen(true);
                    setActive((at) => Math.min(at + 1, shown.length - 1));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActive((at) => Math.max(at - 1, 0));
                  } else if (event.key === "Enter" && open && shown[active]) {
                    event.preventDefault();
                    toggle(shown[active]);
                  } else if (event.key === "Escape" && open) {
                    event.stopPropagation();
                    setOpen(false);
                  }
                }}
                placeholder="Search by name, code or PRC"
                aria-label="Search by name, code or PRC"
              />
              <div
                inert={!open}
                aria-hidden={!open}
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
              >
                <div className="min-h-0 overflow-hidden">
                <ul
                  id="visit-pick-list"
                  role="listbox"
                  aria-multiselectable="true"
                  className="mt-1 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg"
                >
                  {pickRows.slice(0, PICK_PAGE).map((one, at) => {
                    const doctor = rxRep && one.kind === "doctor" ? (doctorOf.get(one.id) ?? null) : undefined;
                    const on = picked.includes(one.id);
                    return (
                      <li
                        key={one.id}
                        role="option"
                        aria-selected={on}
                        tabIndex={-1}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActive(at)}
                        onClick={() => toggle(one)}
                        className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm transition-colors duration-150 ${at === active ? "bg-slate-50" : ""} ${on ? "bg-sky-50" : ""}`}
                      >
                        <span className={`grid size-5 shrink-0 place-items-center rounded-md border transition-colors duration-150 ${on ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white"}`}>
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{one.name}</span>
                          <span className="block text-xs leading-snug text-slate-500">{pickLine(one, doctor, me?.id ?? 0, today)}</span>
                        </span>
                      </li>
                    );
                  })}
                  {pickRows.length > PICK_PAGE && (
                    <li className="px-3 py-2 text-xs text-slate-500">Showing the first {PICK_PAGE}. Type a name to find the rest.</li>
                  )}
                  {/* Said once the answer for what is typed is in (not the last search's, still shown). */}
                  {list.data?.length === 0 && !list.isPlaceholderData && (
                    <PickNone q={q} cities={cities} kind={kind} onAnyTown={() => setCities([])} onNewDoctor={() => setNewDoctor(typed)} />
                  )}
                  {/* A name typed with some found: the doctor meant may still be a new one. */}
                  {kind === "doctor" && typed.length >= 2 && (list.data?.length ?? 0) > 0 && (
                    <li className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500">
                      <span>Not on the list?</span>
                      <NewDoctorButton typed={typed} onPress={() => setNewDoctor(typed)} />
                    </li>
                  )}
                </ul>
                </div>
              </div>
            </div>
            {picked.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Picked">
                {picked.map((id) => (
                  <span key={id} className="tag-in inline-flex max-w-full items-center gap-1 rounded-full bg-sky-50 py-1 pl-3 pr-1 text-sm text-sky-900 ring-1 ring-sky-200">
                    <span className="truncate">{pickedNames[id] ?? pickRows.find((one) => one.id === id)?.name ?? "Picked"}</span>
                    <button type="button" aria-label={`Remove ${pickedNames[id] ?? ""}`.trim()} className="grid size-6 place-items-center rounded-full text-sky-700 hover:bg-sky-100" onClick={() => setPicked((all) => all.filter((one) => one !== id))}>
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <Problem message={action.at("customerIds")} />
          </Ask>
        )}
        {/* While the new doctor's form is open, its own button is the one to press. */}
        {newDoctor === null && needWhy && (
          <Ask n={n.why} text="Why isn't it in the plan?" done={why.trim() !== ""}>
            <select className={FIELD} aria-label="Why isn't it in the plan" value={WHYS.includes(why) ? why : why ? "other" : ""} onChange={(event) => setWhy(event.target.value === "other" ? " " : event.target.value)}>
              <option value="">Pick a reason</option>
              {WHYS.map((one) => (
                <option key={one} value={one}>{one}</option>
              ))}
              <option value="other">Another reason…</option>
            </select>
            {why !== "" && !WHYS.includes(why) && (
              <input autoFocus className={FIELD} value={why.trimStart()} onChange={(event) => setWhy(event.target.value || " ")} placeholder="Say why" aria-label="The reason" />
            )}
            <Problem message={action.at("why")} />
          </Ask>
        )}
        {/* The day's own refusal shows here when the day isn't asked (a closed day, 29 Nov). */}
        <Problem message={action.general(dayAsked ? ["day", "why", "customerIds"] : ["why", "customerIds"])} />
        {newDoctor === null && (
          <Button
            variant="primary"
            disabled={action.busy || picked.length === 0}
            onClick={() =>
              action.run(async () => {
                const made = await api<{ ids: number[] }>("/api/mr/visits", { body: { day, customerIds: picked, why: why.trim() || null } });
                await queries.invalidateQueries({ queryKey: ["mr"] });
                onClose();
                // From My day: the one just picked opens, so the next question (the call's objective, I'm here) follows.
                if (thenOpen && made.ids.length === 1) navigate(`/visits/${made.ids[0]}`);
              })
            }
          >
            {picked.length === 0 ? "Pick whom to visit" : `Add ${picked.length} visit${picked.length === 1 ? "" : "s"} · ${day === today ? "today" : dayWords(day)}`}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function DecideDialog({ data, approve, onClose }: { data: PlanMonth; approve: boolean; onClose: () => void }) {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const [note, setNote] = useState("");
  const { named } = useHqNames();
  return (
    <Dialog title={approve ? "Approve the tour plan" : "Send the tour plan back"} sub={`${named(data.person.id, data.person.name)} · ${monthWords(data.month)}`} onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-3">
        <Label text={approve ? "A word (optional)" : "What to change *"} error={action.at("note")}>
          <input className={FIELD} value={note} onChange={(event) => setNote(event.target.value)} />
        </Label>
        <Problem message={action.general(["note"])} />
        <Button
          variant="primary"
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              await api("/api/mr/plan/decide", { body: { person: data.person.id, month: data.month, approve, note: note || null } });
              await queries.invalidateQueries({ queryKey: ["mr"] });
              onClose();
              // Back to the team's plans of the same month: the next one waiting is there.
              navigate(`/field/plan?view=team&month=${data.month.slice(0, 7)}`);
            })
          }
        >
          {approve ? "Approve" : "Send back"}
        </Button>
      </div>
    </Dialog>
  );
}

function DeviationList({ rows, decide }: { rows: DeviationRow[]; decide?: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const [notes, setNotes] = useState<Record<number, string>>({});
  // Each person after their HQ (Aryan's phase 5, PLAN 269).
  const { named } = useHqNames();
  return (
    <section className={`${CARD} p-4`}>
      <h2 className="mb-2 text-sm font-bold">Tour plan deviations</h2>
      <ul className="flex flex-col gap-2 text-[13px]">
        {rows.map((one) => (
          <li key={one.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <b>{DEVIATION_WORDS[one.kind]}{one.client ? ` · ${one.client}` : ""}</b>
              <span className={one.status === "waiting" ? "text-amber-700" : one.status === "approved" ? "text-emerald-700" : "text-rose-700"}>{one.status}</span>
            </div>
            <div className="text-slate-600">
              {named(one.person.id, one.person.name)} · {dayWords(one.day)}
              {one.fromDay && one.toDay ? ` · ${dayWords(one.fromDay)} → ${dayWords(one.toDay)}` : ""}
            </div>
            <div>{one.note}</div>
            {one.decisionNote && <div className="text-slate-500">{one.decidedBy}: {one.decisionNote}</div>}
            {decide && one.status === "waiting" && (
              <div className="mt-2 flex gap-2">
                <Button small variant="primary" disabled={action.busy} onClick={() => action.run(async () => { await api(`/api/mr/deviations/${one.id}`, { body: { approve: true } }); await queries.invalidateQueries({ queryKey: ["mr"] }); })}>Approve</Button>
                <input className={`${FIELD} h-8 flex-1`} placeholder="Why not? (to reject)" value={notes[one.id] ?? ""} onChange={(event) => setNotes((all) => ({ ...all, [one.id]: event.target.value }))} />
                <Button
                  small
                  disabled={action.busy || !(notes[one.id] ?? "").trim()}
                  onClick={() => action.run(async () => { await api(`/api/mr/deviations/${one.id}`, { body: { approve: false, note: notes[one.id] } }); await queries.invalidateQueries({ queryKey: ["mr"] }); })}
                >
                  Reject
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Problem message={action.problem?.message} />
    </section>
  );
}

function Deviations() {
  const unit = useTeamUnit();
  const query = useQuery({
    queryKey: ["mr", "deviations", unit],
    queryFn: () => api<{ rows: DeviationRow[] }>(withUnit("/api/mr/deviations?status=all", unit)),
  });
  const mr = useMrMe();
  // The person's team lead decides; Management and the Admin stand in; the CEO reads.
  const role = useMe().data?.role;
  if (!query.data) return <PageState query={query} what="the deviations" />;
  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-3">
      <MrHead title="Tour plan changes (deviations)" sub={`${query.data.rows.filter((one) => one.status === "waiting").length} waiting`} />
      {mr.data?.access !== "mr" && <TeamSwitch field />}
      <DeviationList rows={query.data.rows} decide={mr.data?.access === "lead" || role === "management"} />
      {query.data.rows.length === 0 && (
        <div className={CARD}>
          <EmptyState title="No deviations.">Changes to the tour plan show here for the team lead to decide.</EmptyState>
        </div>
      )}
    </div>
  );
}

type TeamPlans = {
  month: string;
  /** The months with a plan waiting, oldest first (the page opens on the first when none is asked). */
  waiting?: { month: string; n: number }[];
  people: { id: number; name: string; status: PlanStatus | null; revision: number; decidedBy: string | null; missing: string[] }[];
};

/** The lead's Approve Tour Plan: each MedRep's month under them (status, whole month planned,
 *  the working days still missing); the team switch narrows it to a box. */
function TeamPlans() {
  const unit = useTeamUnit();
  // Each MedRep after their HQ (Aryan's phase 5, PLAN 269).
  const { named } = useHqNames();
  // The month in the address (Team today sends the oldest plan waiting's), else the oldest month
  // with a plan waiting, else this month: the server picks (29 Nov, the walk: the menu's Approve
  // tour plans opened on November, nothing waiting there).
  const [params, setParams] = useSearchParams();
  const asked = params.get("month");
  const valid = asked && /^\d{4}-\d{2}$/.test(asked) ? asked : null;
  const query = useQuery({
    queryKey: ["mr", "plan", "team", valid, unit],
    queryFn: () => api<TeamPlans>(withUnit(`/api/mr/plan/team${valid ? `?month=${valid}` : ""}`, unit)),
    placeholderData: (previous) => previous,
  });
  const month = valid ?? query.data?.month ?? manilaToday().slice(0, 7);
  // The menu's word for the page (29 Nov: the title said "Approve tour plan" under "Approve tour plans").
  const title = useMenuLabel("/field/plan?view=team", "Approve tour plans");
  const setMonth = (next: string) => {
    const out = new URLSearchParams(params);
    out.set("month", next);
    setParams(out, { replace: true });
  };
  if (!query.data) return <PageState query={query} what="the team" />;
  const waitingElsewhere = (query.data.waiting ?? []).filter((one) => one.month !== month);
  return (
    <div className={`mx-auto flex max-w-screen-2xl flex-col gap-3 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <MrHead title={title} sub={monthWords(month)} actions={
        <>
          <Button small variant="quiet" aria-label="Month before" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={16} /></Button>
          <Button small variant="quiet" aria-label="Month after" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={16} /></Button>
        </>
      } />
      <TeamSwitch field />
      {waitingElsewhere.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          Waiting in another month:
          {waitingElsewhere.map((one) => (
            <button key={one.month} type="button" onClick={() => setMonth(one.month)} className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-white hover:bg-amber-600">
              {monthWords(one.month)} · {one.n}
            </button>
          ))}
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {query.data.people.map((one) => (
          <li key={one.id}>
            <Link to={`/field/plan?person=${one.id}&month=${month}`} className={`${CARD} flex flex-wrap items-center justify-between gap-2 p-4 hover:border-sky-300`}>
              <span className="min-w-0">
                <b>{named(one.id, one.name)}</b>
                <span className="block text-xs text-slate-500">
                  {month < manilaToday().slice(0, 7)
                    ? "The month is over"
                    : one.missing.length
                      ? `Days still empty: ${one.missing.map((day) => Number(day.slice(8))).join(", ")}`
                      : "Every working day ahead is filled"}
                  {one.decidedBy ? ` · by ${one.decidedBy}` : ""}
                </span>
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${one.status === "approved" ? "bg-emerald-600" : one.status === "sent" ? "bg-amber-500" : one.status === "sent_back" ? "bg-rose-600" : "bg-slate-400"}`}>
                {one.status ? `${PLAN_WORDS[one.status]}${one.revision > 1 ? ` · rev ${one.revision}` : ""}` : "Not submitted"}
              </span>
            </Link>
          </li>
        ))}
        {query.data.people.length === 0 && (
          <li className={CARD}>
            <EmptyState title="No MedReps under you.">Each MedRep's tour plan for the month shows here to approve.</EmptyState>
          </li>
        )}
      </ul>
    </div>
  );
}
