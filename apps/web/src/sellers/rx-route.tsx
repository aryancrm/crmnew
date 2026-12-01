// Today's route (29 Nov, the MedRep's screens rebuilt): the doctors an Rx CHC goes to see today,
// from /api/rx/day, in the playbook's order: a refill due first, then a doctor missing this month
// (he bought last month, not yet this month), then a doctor on the list behind on his visits.
// One list for My day and the Home (both draw it from here, so the two never differ). Each row
// says why the doctor is on it (the walk, 28 Nov: "On track" stood beside a doctor who was there
// for being behind on visits), the heading counts the doctors listed (it said "Eight calls" over
// three), and a row opens the doctor when pressed anywhere on it (the walk: only the name did).
// What a doctor buys and the patients he sends count together for his last order, his refill and
// "missing this month" (Aryan, 28 Nov: "count both"): /api/rx/day works that out; this reads it.

import type { MrHome } from "@2mg/api/mr";
import type { RxDay } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Phone, Route } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { EmptyState } from "../no-results";
import { CARD, dayLabel, useOpenOnPress } from "../ui";

type Doctor = RxDay["doctors"][number];

/** The most the route holds in a day (the playbook's eight calls). */
export const ROUTE_MOST = 8;

/** A doctor's visits a month in words (the doctor master, 29 Nov: one setting, "Visits a month: 4 ·
 *  2 · 1", kept on the seat's list as the tier was; "Tier" is never said): "4 a month", "once a month". */
export const perMonthWords = (visits: number) => (visits === 1 ? "once a month" : `${visits} a month`);

/** /api/rx/day, one cache for the route, My doctors, the Home and My day's tiles and picker; an Rx
 *  CHC's only (`enabled` false elsewhere: another seller would be refused). */
export const useRxDay = (enabled = true) => useQuery({ queryKey: ["rx", "day"], queryFn: () => api<RxDay>("/api/rx/day"), enabled });

/** Today's route: red first (refill due), then yellow (missing this month), then doctors on the
 *  list behind on their visits, the furthest behind first; at most eight. */
export function routeOf(doctors: Doctor[]): Doctor[] {
  const rank = (doctor: Doctor) => (doctor.light === "red" ? 0 : doctor.light === "yellow" ? 1 : 2);
  return doctors
    .filter((doctor) => doctor.tier || doctor.light !== "green")
    .filter((doctor) => doctor.light !== "green" || doctor.visits < doctor.due)
    .sort((a, b) => rank(a) - rank(b) || (a.tier ?? 9) - (b.tier ?? 9) || b.due - b.visits - (a.due - a.visits))
    .slice(0, ROUTE_MOST);
}

/** Why a doctor is on the route, in his own words and colour (never "On track": a doctor on the
 *  route is there for a reason). */
export function whyOnRoute(doctor: Doctor, today?: string): { word: string; dot: string } {
  if (doctor.light === "red")
    return { word: doctor.refillOn ? `Refill due ${dayLabel(doctor.refillOn, today)}` : "Refill due", dot: "bg-rose-500" };
  // The yellow light's words: ordered last month, not yet this month (Aryan's "missing this month").
  if (doctor.light === "yellow") return { word: "No order this month", dot: "bg-amber-400" };
  // His visits this month of his visits a month (the doctor master, 29 Nov: "Behind on visits: 0 of 2").
  return { word: `Behind on visits: ${doctor.visits} of ${doctor.due}`, dot: "bg-sky-500" };
}

/** The rest of a route row's line: his visits a month and this month's visits (unless the reason
 *  says them already), or that he isn't on the list. Never "Tier" (29 Nov). */
export function routeDetail(doctor: Doctor): string | null {
  if (!doctor.tier) return "not on my list";
  if (doctor.light === "green") return null;
  return `${perMonthWords(doctor.due)} · ${doctor.visits} done`;
}

/** Today's route as a card. `limit` cuts it (the Home shows the first three; My day all of it). */
export function RxRoute({ limit = ROUTE_MOST }: { limit?: number }) {
  const query = useRxDay();
  // Today's visits: a doctor already on them opens that visit instead of adding another.
  const home = useQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home") });
  const open = useOpenOnPress();
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;
  const data = query.data;
  if (!data) return null;
  const route = routeOf(data.doctors);
  const shown = route.slice(0, Math.max(1, limit));
  const listed = data.doctors.some((doctor) => doctor.tier);
  const todays = new Map((home.data?.visits ?? []).map((visit) => [visit.client.id, visit]));
  const onMyDay = location.pathname === "/field";
  return (
    <section aria-label="Today's route" className={`${CARD} min-w-0 overflow-hidden`}>
      <header className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-slate-900">
            <Route className="size-4 text-slate-500" aria-hidden="true" /> Today's route
          </h2>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-500">Refill due first, then no order this month, then behind on visits</p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap text-slate-700 tabular-nums">
          {shown.length < route.length ? `${shown.length} of ${route.length} doctors` : `${route.length} doctor${route.length === 1 ? "" : "s"}`}
        </span>
      </header>
      {route.length === 0 ? (
        listed ? (
          <EmptyState title="No doctor to chase today.">Doctors whose refill is due, with no order this month or behind on visits show here.</EmptyState>
        ) : (
          <EmptyState title="Set your doctors' visits a month first">
            Today's route is made from the doctors on your list and their visits a month.{" "}
            <Link to="/rx/doctors" className="font-semibold text-sky-700 hover:underline">
              My doctors
            </Link>
          </EmptyState>
        )
      ) : (
        <ol className="divide-y divide-slate-100 border-t border-slate-100">
          {shown.map((doctor, n) => {
            const why = whyOnRoute(doctor, data.today);
            const visit = todays.get(doctor.customerId);
            const page = `/customers/${doctor.customerId}`;
            const phone = doctor.phone && doctor.phone.replace(/\D/g, "").length >= 7 ? doctor.phone.replace(/\s/g, "") : null;
            return (
              // The whole row opens the doctor; the phone and Visit keep their own jobs.
              <li key={doctor.customerId} onClick={open(page)} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-slate-50/70">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">{n + 1}</span>
                {/* Name and reason wrap on a phone rather than cut (the reason is the point). */}
                <span className="min-w-0 flex-1">
                  <Link to={page} state={{ from }} className="block text-[14px] leading-snug font-semibold break-words text-slate-900 hover:underline">
                    {doctor.name}
                  </Link>
                  <span className="flex min-w-0 items-start gap-1.5 text-[12px] leading-snug text-slate-500">
                    <span className={`mt-[5px] size-2 shrink-0 rounded-full ${why.dot}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <b className="font-semibold text-slate-700">{why.word}</b>
                      {routeDetail(doctor) ? ` · ${routeDetail(doctor)}` : ""}
                    </span>
                  </span>
                </span>
                {phone && (
                  <a
                    href={`tel:${phone}`}
                    aria-label={`Call ${doctor.name}`}
                    title={`Call ${doctor.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                  >
                    <Phone className="size-4" />
                  </a>
                )}
                {visit ? (
                  // Already on today's visits: that visit opens (one visit to a doctor a day).
                  <Link
                    to={`/visits/${visit.id}`}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold whitespace-nowrap ${visit.status === "done" ? "text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50" : "bg-brand text-white hover:bg-brand-dark"}`}
                  >
                    {visit.status === "done" ? "Seen today" : visit.status === "planned" ? "Open the visit" : "Today's visit"}
                  </Link>
                ) : (
                  // Today's visit to this doctor on My day, picked already (28 Nov). "Visit", as the top
                  // button's "Visit a doctor" (Aryan, 29 Nov: a "call" is a phone call to him; that is
                  // logged on the doctor's own page).
                  <Link to={`/field?call=${doctor.customerId}`} className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-[12.5px] font-semibold whitespace-nowrap text-white hover:bg-brand-dark">
                    Visit
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 px-4 py-2.5 text-[12px] text-slate-500">
        {/* The month's visits of the list's visits a month (the doctor master, 29 Nov: the tiers'
            "T1 2/4" folded): pressed, My doctors' To see, the doctors behind. */}
        <span>
          This month{" "}
          <Link
            to="/rx/doctors?show=to-see"
            title={data.tiers
              .filter((tier) => tier.doctors > 0)
              .map((tier) => `${perMonthWords(tier.visitsDue / tier.doctors)}: ${tier.doctors} doctor${tier.doctors === 1 ? "" : "s"}, ${tier.visitsDone} of ${tier.visitsDue} visits`)
              .join(" · ")}
            className="font-semibold text-slate-700 tabular-nums hover:text-sky-700 hover:underline"
          >
            {data.tiers.reduce((sum, tier) => sum + tier.visitsDone, 0)} of {data.tiers.reduce((sum, tier) => sum + tier.visitsDue, 0)} visits
          </Link>
        </span>
        <span className="flex items-center gap-3">
          {shown.length < route.length && !onMyDay && (
            <Link to="/field" className="inline-flex items-center font-semibold text-sky-700 hover:underline">
              All {route.length} on My day <ChevronRight className="size-3.5" />
            </Link>
          )}
          <Link to="/rx/doctors" className="inline-flex items-center font-semibold text-sky-700 hover:underline">
            My doctors <ChevronRight className="size-3.5" />
          </Link>
        </span>
      </footer>
    </section>
  );
}
