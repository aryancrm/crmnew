// The field's visits (SEFMED's Visits, docs/PLAN.md 22), on the CRM's own visits: tabs KOLs ·
// Hospitals · KBLs, a day or a month, the state (New, At the place, Closed, Skipped, Missed) with
// counts; each card opens the visit. A MedRep adds visits (on the day itself with why); a team lead
// picks one of the team or everyone (the team switch narrows it), the head and the CEO the same.

import type { ClientKind, VisitList, VisitState } from "@2mg/api/mr";
import { CLIENT_KINDS, KIND_TABS, STATE_WORDS, stateOf } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronLeft, ChevronRight, Plus, Stethoscope, Store } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { TeamSwitch, useTeamUnit, withUnit } from "../team/switch";
import { Button, CARD, PageState, Tabs, peso } from "../ui";
import { AddVisitsDialog } from "./plan";
import { dayWords, Initial, MrHead, monthWords, shiftDay, shiftMonth, StatePill, useMrMe } from "./parts";
import { EmptyState } from "../no-results";

/** Each kind's line and icon on its card (27 Nov). */
const KIND_SUB: Record<ClientKind, string> = {
  doctor: "Doctors you call on",
  hospital: "Hospitals in your area",
  firm: "Drugstores and firms",
};
const KIND_ICON: Record<ClientKind, { icon: typeof Plus; tone: string }> = {
  doctor: { icon: Stethoscope, tone: "bg-[#7c5cff]" },
  hospital: { icon: Building2, tone: "bg-[#1d9fda]" },
  firm: { icon: Store, tone: "bg-[#22b378]" },
};

export function MrVisitsPage() {
  const [params, setParams] = useSearchParams();
  const mr = useMrMe();
  const kind = (params.get("kind") as ClientKind) ?? "doctor";
  const month = params.get("month");
  const day = params.get("day");
  const person = params.get("person");
  const [state, setState] = useState<VisitState | "all">("all");
  const [adding, setAdding] = useState(false);
  const unit = useTeamUnit();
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
  const data = query.data;
  if (!data) return <PageState query={query} what="the visits" />;
  const shown = data.rows.filter((one) => state === "all" || stateOf(one) === state);
  const lead = mr.data?.access === "lead" || mr.data?.access === "viewer";
  const thisDay = data.day ?? data.today;
  return (
    <div className={`mx-auto flex max-w-screen-2xl flex-col gap-3 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <MrHead
        title="Visits"
        sub={
          <>
            {`${data.person ? data.person.name : "Everyone"} · ${data.month ? monthWords(data.month) : dayWords(thisDay)}`}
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
      {/* Three white cards, apart (Aryan, 27 Nov): the name, a short line under it, its picture on
          the right; the picked one outlined in blue. */}
      <div role="tablist" aria-label="Who the visits are to" className="grid gap-3 sm:grid-cols-3">
        {CLIENT_KINDS.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            aria-selected={kind === one}
            onClick={() => set({ kind: one })}
            className={`flex items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-left transition-colors ${
              kind === one ? "border-transparent ring-2 ring-brand" : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-slate-900">{KIND_TABS[one]}</span>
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
              <option key={one.id} value={one.id}>{one.name}</option>
            ))}
          </select>
        )}
      </div>
      {!data.person && <TeamSwitch />}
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
                  <span className="block text-xs text-slate-500">Emp name: {one.person.name}</span>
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
          <EmptyState title={<>No {KIND_TABS[kind]} visits here.</>}>
            Visits on this day or month show here. Try another state or day.{" "}
            {data.can.work && (
              <button type="button" className="font-semibold text-sky-700" onClick={() => setAdding(true)}>Add a visit</button>
            )}
          </EmptyState>
        </div>
      )}
      {adding && <AddVisitsDialog day={data.day && data.day >= data.today ? data.day : data.today} kind={params.get("kind") ? kind : undefined} onClose={() => setAdding(false)} />}
    </div>
  );
}
