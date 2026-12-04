// Starting the working day (5 Dec 2026). Signing in starts it (the API does, in working hours):
// the sign-in shows a ring that fills, then a check with the time in. A session still open on a new
// working day opens on "Start my day" first; pressing it plays the same ring. Not now leaves it for
// today (the top bar's Start my day stays). Nobody's day: the CEO's, a desk's shared screen, someone
// looked at.

import type { Me, MyDay } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { lookingOnly } from "../auth";
import { greeting } from "../home/home";
import { clock } from "../hr/parts";

/** Whose day the app keeps: not the CEO's (1 Dec), not a desk's shared screen, not someone looked at. */
export const keepsDay = (me: Me): boolean =>
  me.role !== "ceo" && !me.deskScreen && !me.viewedBy && !lookingOnly(me) && !me.mustChangePassword;

const FILL_MS = 1300;
const HOLD_MS = 1100;
const RADIUS = 52;
const ROUND = 2 * Math.PI * RADIUS;
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The ring: it fills over a second or so; done, it turns green with a check. */
function Ring({ done }: { done: boolean }) {
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="relative grid size-36 place-items-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="#e2e8f0" strokeWidth="8" />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={ROUND}
          strokeDashoffset={filled ? 0 : ROUND}
          className={done ? "stroke-good" : "stroke-brand"}
          style={{ transition: `stroke-dashoffset ${reduced() ? 0 : FILL_MS}ms cubic-bezier(.4,0,.2,1), stroke 300ms` }}
        />
      </svg>
      <span
        className={`grid size-20 place-items-center rounded-full transition-all duration-300 ${
          done ? "scale-100 bg-good text-white" : "scale-90 bg-brand-tint text-brand"
        }`}
      >
        {done ? <Check size={40} strokeWidth={3} aria-hidden="true" /> : <Clock size={34} aria-hidden="true" />}
      </span>
    </div>
  );
}

type Outcome = { started: boolean; timeIn: string | null };

/** The whole-screen moment: the ring while `work` runs (at least the fill), then what came of it,
 *  then `onDone`. */
export function StartingDay({
  busyText,
  work,
  onDone,
}: {
  busyText: string;
  work: () => Promise<Outcome>;
  onDone: () => void;
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let here = true;
    const wait = new Promise((ok) => setTimeout(ok, reduced() ? 200 : FILL_MS + 100));
    Promise.all([work(), wait])
      .then(([got]) => here && setOutcome(got))
      .catch((error) => here && setProblem(error instanceof Error ? error.message : "Couldn't start your day."));
    return () => {
      here = false;
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when it opens
  }, []);
  useEffect(() => {
    if (!outcome) return;
    const later = setTimeout(() => done.current(), HOLD_MS);
    return () => clearTimeout(later);
  }, [outcome]);

  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-[60] grid place-items-center bg-white px-6">
      <div className="flex flex-col items-center text-center">
        <Ring done={Boolean(outcome)} />
        {problem ? (
          <>
            <p className="mt-6 text-lg font-semibold text-slate-900">Your day didn't start</p>
            <p className="mt-1 max-w-xs text-sm text-slate-500">{problem} You can press Start my day at the top.</p>
            <button type="button" onClick={onDone} className="mt-5 h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">
              Continue
            </button>
          </>
        ) : outcome ? (
          <>
            <p className="mt-6 text-lg font-semibold text-slate-900">{outcome.started ? "Your day has started" : "You're signed in"}</p>
            <p className="mt-1 text-sm text-slate-500">
              {outcome.started && outcome.timeIn ? `In at ${clock(outcome.timeIn)}` : "Outside your working hours: your day hasn't started."}
            </p>
          </>
        ) : (
          <p className="mt-6 text-sm font-medium text-slate-500">{busyText}</p>
        )}
      </div>
    </div>
  );
}

/** What the sign-in shows once the password is right: the API started the day; this reads it. */
export async function dayAfterSignIn(me: Me): Promise<Outcome> {
  if (!keepsDay(me)) return { started: false, timeIn: null };
  const day = await api<MyDay>("/api/hr/my-day");
  return { started: Boolean(day.today.timeIn), timeIn: day.today.timeIn };
}

/** Within a working day's hours (three hours before it opens until it closes), as the API's. */
function inHours(day: MyDay): boolean {
  const now = new Date().toLocaleTimeString("en-GB", { hour12: false, hour: "2-digit", minute: "2-digit", timeZone: "Asia/Manila" });
  const [h = 0, m = 0] = day.schedule.start.split(":").map(Number);
  const opens = `${String(Math.max(0, h - 3)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return now >= opens && now <= day.schedule.end;
}

const SKIP = "crm:day-not-now";
const skippedToday = (me: Me, today: string) => {
  try {
    return localStorage.getItem(SKIP) === `${me.id}:${today}`;
  } catch {
    return false;
  }
};

/** A session still open on a new working day: "Start my day" first, before the app. */
export function DayGate({ me }: { me: Me }) {
  const queries = useQueryClient();
  const keeps = keepsDay(me);
  const query = useQuery({ queryKey: ["my-day"], queryFn: () => api<MyDay>("/api/hr/my-day"), enabled: keeps });
  const [starting, setStarting] = useState(false);
  const [gone, setGone] = useState(false);
  const day = query.data;
  if (!keeps || !day || gone) return null;
  const today = day.today;
  const waiting = today.kind === "work" && !today.timeIn && !today.leave && inHours(day) && !skippedToday(me, today.day);
  if (!waiting && !starting) return null;

  if (starting)
    return (
      <StartingDay
        busyText="Starting your day…"
        work={async () => {
          await api("/api/hr/day/start", { body: {} });
          const after = await api<MyDay>("/api/hr/my-day");
          return { started: Boolean(after.today.timeIn), timeIn: after.today.timeIn };
        }}
        onDone={async () => {
          setGone(true);
          await queries.invalidateQueries({ queryKey: ["my-day"] });
          await queries.invalidateQueries({ queryKey: ["hr"] });
          await queries.invalidateQueries({ queryKey: ["attendance"] });
        }}
      />
    );

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-white px-6">
      <div className="flex max-w-sm flex-col items-center text-center">
        <span className="grid size-20 place-items-center rounded-full bg-brand-tint text-brand">
          <Clock size={36} aria-hidden="true" />
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">
          {greeting()}, {me.name.split(" ")[0]}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          A new working day. Your hours: {day.schedule.start}–{day.schedule.end}.
        </p>
        {/* biome-ignore lint/a11y/noAutofocus: the one thing to do on this screen */}
        <button
          type="button"
          autoFocus
          onClick={() => setStarting(true)}
          className="mt-7 inline-flex h-12 items-center gap-2.5 rounded-full bg-brand pr-6 pl-2 text-[15px] font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span className="grid size-8 place-items-center rounded-full bg-white text-brand">
            <ArrowRight size={18} aria-hidden="true" />
          </span>
          Start my day
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(SKIP, `${me.id}:${today.day}`);
            } catch {
              // A private window: it asks again next time.
            }
            setGone(true);
          }}
          className="mt-3 min-h-11 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          Not now
        </button>
      </div>
    </div>
  );
}
