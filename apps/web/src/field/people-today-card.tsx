// People today on the Home page (Aryan, 30 Nov: "I liked People today very much: put it on the Home
// page, a map like that: where each will visit today, whom, and how much work is done so far; Vanessa's,
// Subir's and Javed's people, each a screen of its own, shown well"). The CEO picks a business; a head
// sees their own people. On the map: where each one is now, their day's places, and the day's visits
// at their customers' pins (green done, amber still to do, red missed); beside it, each person's day:
// started or not, visits done of the day's, orders booked, and whom they visit next.

import type { LivePeople } from "@2mg/api/types";
import type { TeamToday, VisitList } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useHqNames } from "../team/hq-name";
import { withUnit } from "../team/switch";
import { CARD, peso } from "../ui";
import { PeopleMap, type PersonPlaces, type VisitSpot } from "./people-map";

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : null;

/** With nobody started yet, how many people the card shows before "Show all". */
const FIRST_QUIET = 6;

const OFF_WORDS: Record<string, string> = { rest: "Rest day", holiday: "Holiday", leave: "On leave", wfh: "Working from home", ob: "Official business" };

export function PeopleTodayCard({ businesses }: { businesses?: { id: number; name: string; head: string | null }[] }) {
  // The CEO's businesses as tabs (each one's people a screen of its own); a head's own team.
  const [picked, setPicked] = useState<number | null>(businesses?.[0]?.id ?? null);
  const [showMap, setShowMap] = useState(false);
  const unit = businesses ? (picked ? String(picked) : null) : null;
  const team = useQuery({ queryKey: ["home", "people-today", "team", unit], queryFn: () => api<TeamToday>(withUnit("/api/mr/team", unit)), refetchInterval: 60_000 });
  const today = team.data?.today;
  const visits = useQuery({
    queryKey: ["home", "people-today", "visits", unit, today],
    // The whole team's day's visits (a lead's own list otherwise), as Team today's visits open them.
    queryFn: () => api<VisitList>(withUnit(`/api/mr/visits?kind=all&day=${today}&person=all`, unit)),
    enabled: Boolean(today),
    refetchInterval: 60_000,
  });
  const live = useQuery({ queryKey: ["field", "live"], queryFn: () => api<LivePeople>("/api/field/where"), refetchInterval: 60_000, retry: false });
  const places = useQuery({
    queryKey: ["mr", "map", null, unit],
    queryFn: () => api<{ people: { id: number; points: { place: string }[] }[] }>(withUnit("/api/mr/map", unit)),
    refetchInterval: 60_000,
    retry: false,
  });
  const { named } = useHqNames();

  const people = team.data?.people ?? [];
  // Who has something to say today (started, ended, off, a visit planned or done, an order booked)
  // first; the rest fold into one line. With nobody started, the first few and a "show all".
  const [all, setAll] = useState(false);
  const saysSomething = (one: (typeof people)[number]) => Boolean(one.started || one.ended || one.off || one.visits || one.booked);
  const busy = people.filter(saysSomething);
  const quiet = people.filter((one) => !saysSomething(one));
  const shown = all ? [...busy, ...quiet] : busy.length ? busy : quiet.slice(0, FIRST_QUIET);
  const ids = useMemo(() => new Set(people.map((one) => one.id)), [people]);
  const mapPeople: PersonPlaces[] = useMemo(() => {
    const now = new Map((live.data?.people ?? []).map((one) => [one.personId, one.place]));
    const day = new Map((places.data?.people ?? []).map((one) => [one.id, one.points.map((point) => point.place)]));
    return people.map((one) => ({ id: one.id, name: named(one.id, one.name), now: now.get(one.id) ?? null, day: day.get(one.id) ?? [] }));
  }, [people, live.data, places.data, named]);
  const dayVisits = useMemo(() => (visits.data?.rows ?? []).filter((one) => ids.has(one.person.id)), [visits.data, ids]);
  const spots: VisitSpot[] = useMemo(
    () =>
      dayVisits.map((one) => ({
        id: one.id,
        client: one.client.name,
        person: one.person.name,
        pin: one.client.pin,
        state: one.status === "done" ? "done" : one.status === "missed" || one.status === "skipped" ? "missed" : "open",
      })),
    [dayVisits],
  );
  const visitsOf = (personId: number) => dayVisits.filter((one) => one.person.id === personId);
  const totals = team.data?.totals;
  // What waits for the lead (as "The field today" had it, which this card replaced on the Home).
  const waiting = team.data?.waiting;
  const waits = waiting
    ? ([
        [waiting.reports, "Day reports to see", "/field/reports?view=day-reports"],
        [waiting.judge, "Visits to judge", "/field/reports?view=judge"],
        [waiting.plans, "Tour plans to approve", `/field/plan?view=team${waiting.plansMonth ? `&month=${waiting.plansMonth}` : ""}`],
        [waiting.deviations, "Plan changes", "/field/plan?view=deviations"],
        [waiting.expenses, "Expenses to approve", "/visits/expenses?waiting=1"],
      ] as const).filter(([n]) => n > 0)
    : [];
  // Nobody in the field here (a desk, a team with no field day): no card.
  if (team.data && team.data.totals.people === 0 && !businesses) return null;
  // A day with nothing to draw (a Sunday, a holiday: nobody working, no visit planned, nobody's
  // place known): the map folds to one line, so the figures under it are on the first screen (the
  // walk, 6 Dec: a blank map filled the Home). "Show the map" opens it as before.
  const nothingToDraw =
    Boolean(totals) && totals?.started === 0 && totals?.visits === 0 && spots.length === 0 && mapPeople.every((one) => !one.now && one.day.length === 0);
  const mapOpen = !nothingToDraw || showMap;

  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900">People today</h2>
          {totals && (
            <p className="text-[12px] text-slate-500">
              {totals.started} of {totals.people} working · {totals.done} of {totals.visits} visits done
              {totals.missed ? ` · ${totals.missed} missed` : ""} · {peso(totals.bookedAmount)} booked at visits
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 text-[12.5px] font-semibold">
          <Link to={withUnit("/field/live", unit)} className="text-sky-700 hover:underline">
            Open People today →
          </Link>
          <Link to={withUnit("/field/team", unit)} className="text-sky-700 hover:underline">
            Team today →
          </Link>
        </div>
      </div>
      {waits.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-2">
          {waits.map(([n, label, to]) => (
            <Link key={label} to={to} className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-900 hover:border-amber-300">
              {label}
              <span className="rounded-full bg-amber-500 px-1.5 text-[11px] text-white">{n}</span>
            </Link>
          ))}
        </div>
      )}
      {businesses && businesses.length > 1 && (
        <div role="tablist" aria-label="Whose people" className="flex flex-wrap gap-1 border-b border-slate-100 px-3 py-2">
          {businesses.map((one) => (
            <button
              key={one.id}
              type="button"
              role="tab"
              aria-selected={picked === one.id}
              onClick={() => setPicked(one.id)}
              className={`rounded-full px-3 py-1 text-[12.5px] ${picked === one.id ? "bg-slate-900 font-semibold text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              {one.name}
              {one.head ? <span className={picked === one.id ? "text-white/70" : "text-slate-400"}> · {one.head}</span> : null}
            </button>
          ))}
        </div>
      )}
      {/* The map across the width, the people under it (Aryan, 30 Nov: "horizontal, as People today,
          the data a little below"). */}
      <div>
        {!mapOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12.5px] text-slate-500">
            <span>Nobody is out today and no visit is planned, so the map has nothing to show.</span>
            <button type="button" onClick={() => setShowMap(true)} className="font-semibold text-sky-700 hover:underline">
              Show the map
            </button>
          </div>
        )}
        {mapOpen && (
        <div className="relative p-2">
          <PeopleMap people={mapPeople} visits={spots} className="h-[46vh] min-h-[320px]" />
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-600 shadow">
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-sky-600" aria-hidden="true" /> Where they are now
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-emerald-600" aria-hidden="true" /> Visit done
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-amber-500" aria-hidden="true" /> To visit
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-red-600" aria-hidden="true" /> Missed
            </span>
          </div>
        </div>
        )}
        <ul className="grid gap-2 border-t border-slate-100 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {team.isLoading && <li className="px-1 py-2 text-[12.5px] text-slate-500">Loading…</li>}
          {!team.isLoading && people.length === 0 && <li className="px-1 py-2 text-[12.5px] text-slate-500">Nobody in the field here.</li>}
          {shown.map((one) => {
            const own = visitsOf(one.id);
            const next = own.filter((visit) => visit.status === "planned");
            const state = one.ended ? `Day ended ${clock(one.ended)}` : one.started ? `Working since ${clock(one.started)}` : one.off ? OFF_WORDS[one.off] : "Not started";
            return (
              <li key={one.id}>
                <Link
                  to={`/visits?person=${one.id}&day=${today ?? ""}`}
                  className="block h-full rounded-xl border border-slate-200 px-3 py-2.5 hover:border-sky-300 hover:bg-slate-50"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <b className="min-w-0 truncate text-[13px] font-semibold text-slate-900">{named(one.id, one.name)}</b>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${one.started && !one.ended ? "bg-emerald-50 text-emerald-700" : one.off ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-700"}`}
                    >
                      {state}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-slate-600">
                    {one.done} of {one.visits} visits done
                    {one.missed ? ` · ${one.missed} missed` : ""}
                    {one.booked ? ` · ${one.booked} order${one.booked === 1 ? "" : "s"} ${peso(one.bookedAmount)}` : ""}
                    {one.cities.length ? ` · ${one.cities.join(", ")}` : ""}
                  </p>
                  {next.length > 0 && (
                    <p className="mt-0.5 truncate text-[11.5px] text-slate-500">
                      Next: {next.slice(0, 3).map((visit) => `${visit.client.name}${visit.client.city ? ` (${visit.client.city})` : ""}`).join(", ")}
                      {next.length > 3 ? ` +${next.length - 3}` : ""}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
        {/* The people with nothing to say yet today (not started, no visit planned), in one line
            (7 Dec: thirty "Not started" cards stood on a head's Home before the first figure); a
            press shows them, nobody is left out. */}
        {quiet.length > 0 && busy.length > 0 && (
          <button type="button" onClick={() => setAll((now) => !now)} aria-expanded={all} className="block w-full border-t border-slate-100 px-4 py-2.5 text-left text-[12.5px] font-semibold text-brand-dark hover:bg-slate-50">
            {all ? `Hide the ${quiet.length} not started` : `${quiet.length} more not started, no visit planned · Show them`}
          </button>
        )}
        {quiet.length > FIRST_QUIET && busy.length === 0 && (
          <button type="button" onClick={() => setAll((now) => !now)} aria-expanded={all} className="block w-full border-t border-slate-100 px-4 py-2.5 text-left text-[12.5px] font-semibold text-brand-dark hover:bg-slate-50">
            {all ? `Show the first ${FIRST_QUIET} only` : `Nobody has started yet · Show all ${quiet.length} people`}
          </button>
        )}
      </div>
    </section>
  );
}
