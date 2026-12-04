// The field's visits (SEFMED's Visits, docs/PLAN.md 22), on the CRM's own visits: tabs All · KOLs ·
// Hospitals · KBLs, a day or a month, the state (New, At the place, Closed, Skipped, Missed) with
// counts; each card opens the visit. A MedRep adds visits (on the day itself with why); a team lead
// picks one of the team or everyone (the team switch narrows it), the head and the CEO the same.

import type { ClientKind, VisitList, VisitState } from "@2mg/api/mr";
import { CLIENT_KINDS, KIND_TABS, STATE_WORDS, stateOf } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarCheck, ChevronLeft, ChevronRight, Plus, Stethoscope, Store } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useHqNames } from "../team/hq-name";
import { TeamSwitch, useTeamUnit, withUnit } from "../team/switch";
import { Button, CARD, PageState, Tabs, peso } from "../ui";
import { AddVisitsDialog } from "./plan";
import { useMe } from "../auth";
import { dayWords, Initial, MrHead, monthWords, shiftDay, shiftMonth, StatePill, useMenuLabel, useMrMe } from "./parts";
import { EmptyState } from "../no-results";

/** All kinds first, then the three. */
type KindTab = ClientKind | "all";
const KIND_TAB_KEYS: KindTab[] = ["all", ...CLIENT_KINDS];
/** Each kind's line and icon on its card (27 Nov; All as a fourth card, 2 Dec). */
const KIND_SUB: Record<KindTab, string> = {
  all: "Every visit, all kinds",
  doctor: "Doctors you call on",
  hospital: "Hospitals in your area",
  firm: "Drugstores and firms",
};
const KIND_ICON: Record<KindTab, { icon: typeof Plus; tone: string }> = {
  all: { icon: CalendarCheck, tone: "bg-[#f59e0b]" },
  doctor: { icon: Stethoscope, tone: "bg-[#7c5cff]" },
  hospital: { icon: Building2, tone: "bg-[#1d9fda]" },
  firm: { icon: Store, tone: "bg-[#22b378]" },
};

export function MrVisitsPage() {
  const [params, setParams] = useSearchParams();
  const mr = useMrMe();
  const me = useMe().data;
  // Opens on every kind together (28 Nov, the flow): the Home's "Visits closed", a person's row in
  // Field this month, Team today's Call Champion and a MedRep's own "Visits · N today" each count
  // every kind, and the list opened on the doctors only (2 of 3 on the copy). KOLs, Hospitals and
  // KBLs are a press away.
  const asked = params.get("kind");
  const kind: KindTab = KIND_TAB_KEYS.includes(asked as KindTab) ? (asked as KindTab) : "all";
  const month = params.get("month");
  const day = params.get("day");
  const person = params.get("person");
  const [state, setState] = useState<VisitState | "all">("all");
  const [adding, setAdding] = useState(false);
  const unit = useTeamUnit();
  // Each person after their HQ (Aryan's phase 5, PLAN 269).
  const { named } = useHqNames();
  const query = useQuery({
    queryKey: ["mr", "visits", kind, month, day, person, unit],
    queryFn: () =>
      api<VisitList>(
        withUnit(`/api/mr/visits?${new URLSearchParams({ kind, ...(month ? { month } : {}), ...(day ? { day } : {}), ...(person ? { person } : {}) })}`, unit),
      ),
    placeholderData: (previous) => previous,
  });
  const set = (next: Record<string, string | null>) => {
    const out = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) if (value === null) out.delete(key); else out.set(key, value);
    setParams(out, { replace: true });
  };
  // The page's title is the menu's word for it (29 Nov, the walk: "Visits" under "My doctor calls"):
  // one's own "My visits" (an Rx CHC's too since 29 Nov: Aryan, "a call is a phone call"), the
  // team's "Team visits".
  const own = useMenuLabel("/visits", "My visits");
  const team = useMenuLabel("/visits?person=all", "Team visits");
  const data = query.data;
  if (!data) return <PageState query={query} what="the visits" />;
  const shown = data.rows.filter((one) => state === "all" || stateOf(one) === state);
  const mine = data.person?.id === me?.id;
  const title = mine ? own : data.person ? "Visits" : team;
  const lead = mr.data?.access === "lead" || mr.data?.access === "viewer";
  const thisDay = data.day ?? data.today;
  return (
    <div className={`mx-auto flex max-w-screen-2xl flex-col gap-3 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <MrHead
        title={title}
        sub={
          <>
            {`${data.person ? named(data.person.id, data.person.name) : "Everyone"} · ${data.month ? monthWords(data.month) : dayWords(thisDay)}`}
            <span className="mt-0.5 block text-[13px] text-slate-500">
              The calls planned, made and closed, for a day or the whole month.
            </span>
          </>
        }
        actions={
          data.can.work && (
            // Black, as Create New Order (Aryan, 27 Nov).
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white transition-colors hover:bg-black"
            >
              <Plus size={15} /> Add visit
            </button>
          )
        }
      />
      {/* White cards, apart (Aryan, 27 Nov): the name and its count, a short line under it, its
          picture on the right; the picked one outlined in blue. All is the fourth (28 Nov). */}
      <div role="tablist" aria-label="Who the visits are to" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {KIND_TAB_KEYS.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            aria-selected={kind === one}
            onClick={() => set({ kind: one === "all" ? null : one })}
            className={`flex items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-left transition-colors ${
              kind === one ? "border-transparent ring-2 ring-brand" : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-slate-900">
                {one === "all" ? "All" : KIND_TABS[one]}{" "}
                <span className="text-slate-500 tabular-nums">({one === "all" ? data.counts.doctor + data.counts.hospital + data.counts.firm : data.counts[one]})</span>
              </span>
              <span className="block truncate text-[12px] font-medium text-slate-500">{KIND_SUB[one]}</span>
            </span>
            {(() => {
              const { icon: Icon, tone } = KIND_ICON[one];
              return (
                <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full text-white ${tone}`}>
                  <Icon className="size-5" strokeWidth={1.8} />
                </span>
              );
            })()}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {data.month ? (
          <>
            <Button small variant="quiet" aria-label="Month before" onClick={() => set({ month: shiftMonth(data.month as string, -1) })}><ChevronLeft size={16} /></Button>
            <span className="text-sm font-semibold">{monthWords(data.month)}</span>
            <Button small variant="quiet" aria-label="Month after" onClick={() => set({ month: shiftMonth(data.month as string, 1) })}><ChevronRight size={16} /></Button>
            <Button small onClick={() => set({ month: null, day: null })}>Today</Button>
          </>
        ) : (
          <>
            <Button small variant="quiet" aria-label="Day before" onClick={() => set({ day: shiftDay(thisDay, -1) })}><ChevronLeft size={16} /></Button>
            <input type="date" value={thisDay} onChange={(event) => event.target.value && set({ day: event.target.value })} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm" />
            <Button small variant="quiet" aria-label="Day after" onClick={() => set({ day: shiftDay(thisDay, 1) })}><ChevronRight size={16} /></Button>
            <Button small onClick={() => set({ month: thisDay.slice(0, 7), day: null })}>Whole month</Button>
          </>
        )}
        {lead && data.people.length > 0 && (
          <select
            aria-label="Whose visits"
            value={person ?? ""}
            onChange={(event) => set({ person: event.target.value || null })}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">{mr.data?.access === "viewer" ? "Everyone" : "Mine"}</option>
            <option value="all">Everyone</option>
            {data.people.map((one) => (
              <option key={one.id} value={one.id}>{named(one.id, one.name)}</option>
            ))}
          </select>
        )}
      </div>
      {!data.person && <TeamSwitch field />}
      <Tabs<VisitState | "all">
        value={state}
        onChange={setState}
        tabs={[
          { key: "all", label: "All", count: data.rows.length },
          ...(Object.keys(STATE_WORDS) as VisitState[]).map((key) => ({ key, label: STATE_WORDS[key], count: data.states[key] })),
        ]}
      />
      <div className="text-sm font-semibold text-sky-800">
        {state === "all" ? "All" : STATE_WORDS[state]} ({shown.length})
      </div>
      <ul className="flex flex-col gap-2">
        {shown.map((one) => (
          <li key={one.id}>
            <Link to={`/visits/${one.id}`} className={`${CARD} flex items-start gap-3 p-3.5 hover:border-sky-300`}>
              <Initial name={one.client.name} />
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-sky-900 uppercase">{one.client.name}</span>
                  <StatePill visit={one} />
                </span>
                <span className="mt-0.5 flex justify-between gap-2 text-xs text-slate-500">
                  <span>{[one.client.detail ?? one.client.specialty, one.client.city].filter(Boolean).join(", ")}</span>
                  <span className="shrink-0">{dayWords(one.day)}</span>
                </span>
                {(!data.person || data.person.id !== one.person.id) && (
                  <span className="block text-xs text-slate-500">{named(one.person.id, one.person.name)}</span>
                )}
                {one.unplanned && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">Added on the day</span>}
                {one.booked > 0 && <span className="mt-1 ml-1 inline-block rounded bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-800">{peso(one.booked)} ordered</span>}
                {one.skipReason && <span className="block text-xs text-rose-700">{one.skipReason}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <div className={CARD}>
          {/* "No visits to hospitals here." (29 Nov, the walk: "No Hospitals visits here.") */}
          <EmptyState title={kind === "all" ? "No visits here." : `No visits to ${KIND_TABS[kind] === "Hospitals" ? "hospitals" : KIND_TABS[kind]} here.`}>
            Visits on this day or month show here. Try another state or day.{" "}
            {data.can.work && (
              <button type="button" className="font-semibold text-sky-700" onClick={() => setAdding(true)}>Add a visit</button>
            )}
          </EmptyState>
        </div>
      )}
      {adding && <AddVisitsDialog day={data.day && data.day >= data.today ? data.day : data.today} kind={kind === "all" ? undefined : kind} onClose={() => setAdding(false)} />}
    </div>
  );
}
