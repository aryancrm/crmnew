// Picking the exact days of a leave, as the HR Portal does (the user, 14 Dec 2026): a tap picks a
// whole day, a tap again clears it; the list beside it makes a day a half day. Rest days, holidays
// (named on hover), and days outside what the type allows can't be picked and say why.

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

export type PickedDay = { day: string; half: boolean };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEK = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const words = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { ...options, timeZone: "UTC" });
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

export function totalOf(picked: readonly PickedDay[]): number {
  return Math.round(picked.reduce((sum, one) => sum + (one.half ? 0.5 : 1), 0) * 100) / 100;
}

export function LeaveDayPicker({
  value,
  onChange,
  today,
  min,
  max,
  minReason,
  workDays,
  holidays,
}: {
  value: PickedDay[];
  onChange: (next: PickedDay[]) => void;
  today: string;
  /** The first and last day that may be picked. */
  min: string;
  max: string;
  /** Why a day before `min` can't be picked (vacation leave's notice), shown above the calendar. */
  minReason?: string | null;
  /** The weekdays the person works (0 Sunday … 6 Saturday). */
  workDays: number[];
  holidays: { day: string; name: string }[];
}) {
  const named = useMemo(() => new Map(holidays.map((one) => [one.day, one.name])), [holidays]);
  const byDay = useMemo(() => new Map(value.map((one) => [one.day, one])), [value]);
  const start = value[0]?.day ?? (min > today ? min : today);
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  // A type that moves the first day (vacation leave's notice) moves the calendar there too, while
  // nothing is picked yet: otherwise the days that can be picked are a month away, out of sight.
  useEffect(() => {
    if (value.length) return;
    const first = min > today ? min : today;
    setView({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min]);

  const cells = useMemo(() => {
    const blanks = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
    const count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    const out: (string | null)[] = Array.from({ length: blanks }, () => null);
    for (let d = 1; d <= count; d++) out.push(iso(view.y, view.m, d));
    return out;
  }, [view]);

  const why = (day: string): string | null => {
    if (named.has(day)) return `Holiday: ${named.get(day)}`;
    if (!workDays.includes(weekday(day))) return weekday(day) === 0 ? "Sunday: rest day" : "Rest day";
    if (day < min) return minReason ?? "Already too far back";
    if (day > max) return "Too far ahead: up to six months";
    return null;
  };
  const tap = (day: string) => {
    if (why(day)) return;
    if (byDay.has(day)) onChange(value.filter((one) => one.day !== day));
    else onChange([...value, { day, half: false }].sort((a, b) => (a.day < b.day ? -1 : 1)));
  };
  const move = (by: number) =>
    setView((now) => {
      const at = new Date(Date.UTC(now.y, now.m + by, 1));
      return { y: at.getUTCFullYear(), m: at.getUTCMonth() };
    });
  const total = totalOf(value);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-slate-900">Which days will you be away?</div>
          <div className="text-xs text-slate-600">
            Tap the days you will be away; tap again to remove one. Use the list beside it to make a day a half day.
          </div>
        </div>
        <div role="status" className={`rounded-full px-2.5 py-1 text-xs ${value.length ? "bg-brand-tint font-semibold text-brand" : "text-slate-500"}`}>
          {value.length
            ? `${total} ${total === 1 ? "day" : "days"} · ${value.length} ${value.length === 1 ? "date" : "dates"}`
            : "No days picked yet"}
        </div>
      </div>
      <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_200px]">
        <div>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => move(-1)} aria-label="Previous month" className="grid size-8 place-items-center rounded-lg border border-slate-200 hover:bg-hover">
              <ChevronLeft size={16} />
            </button>
            <strong className="text-sm text-slate-900">
              {MONTHS[view.m]} {view.y}
            </strong>
            <button type="button" onClick={() => move(1)} aria-label="Next month" className="grid size-8 place-items-center rounded-lg border border-slate-200 hover:bg-hover">
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <i className="inline-block size-2.5 rounded-sm bg-brand" /> whole day
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="inline-block size-2.5 rounded-sm bg-[linear-gradient(135deg,var(--color-brand)_50%,white_50%)] ring-1 ring-brand" /> half day
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="inline-block size-2.5 rounded-sm bg-slate-100 ring-1 ring-slate-200" /> not available
            </span>
          </div>
          <div role="grid" className="mt-2 grid grid-cols-7 gap-1 text-center">
            {WEEK.map((one) => (
              <div key={one} className="text-[11px] font-medium text-slate-500">
                {one}
              </div>
            ))}
            {cells.map((day, at) => {
              if (!day) return <div key={`blank-${at}`} />;
              const picked = byDay.get(day);
              const reason = why(day);
              const holiday = named.has(day);
              const look = picked
                ? picked.half
                  ? "bg-[linear-gradient(135deg,var(--color-brand)_50%,white_50%)] text-slate-900 ring-1 ring-brand font-semibold"
                  : "bg-brand text-white font-semibold"
                : reason
                  ? `cursor-not-allowed ${holiday ? "text-rose-700" : "text-slate-400"}`
                  : "border border-slate-200 bg-white text-slate-900 hover:border-brand";
              return (
                <button
                  type="button"
                  key={day}
                  disabled={Boolean(reason)}
                  onClick={() => tap(day)}
                  title={reason ?? (picked ? (picked.half ? "Half day: tap to remove" : "Whole day: tap to remove") : "Tap to pick")}
                  aria-label={`${words(day, { weekday: "long", month: "long", day: "numeric" })}${reason ? `, ${reason}` : picked ? (picked.half ? ", half day" : ", whole day") : ""}`}
                  aria-pressed={Boolean(picked)}
                  className={`relative flex h-10 flex-col items-center justify-center rounded-lg text-sm ${look} ${day === today ? "outline-2 outline-emerald-600" : ""}`}
                >
                  <span>{Number(day.slice(8, 10))}</span>
                  {holiday && <span aria-hidden="true" className="absolute top-1 right-1.5 size-1.5 rounded-full bg-rose-600" />}
                  {day === today && <span className="text-[8px] leading-none font-semibold text-emerald-700 uppercase">today</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Your dates</span>
            {value.length > 0 && (
              <button type="button" onClick={() => onChange([])} className="text-xs font-semibold text-brand hover:underline">
                Clear all
              </button>
            )}
          </div>
          {value.length === 0 && <div className="mt-1 text-xs text-slate-500">Nothing picked yet: tap the days on the calendar.</div>}
          <ul className="mt-1 flex flex-col gap-1">
            {value.map((one) => (
              <li key={one.day} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-slate-800">{words(one.day, { weekday: "short", month: "short", day: "numeric" })}</span>
                <select
                  value={one.half ? "half" : "whole"}
                  onChange={(event) =>
                    onChange(value.map((each) => (each.day === one.day ? { ...each, half: event.target.value === "half" } : each)))
                  }
                  aria-label={`Length on ${words(one.day, { month: "short", day: "numeric" })}`}
                  className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs"
                >
                  <option value="whole">Whole day</option>
                  <option value="half">Half day</option>
                </select>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
