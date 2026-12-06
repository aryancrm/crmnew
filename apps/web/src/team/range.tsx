// The days a page looks at: Today, This week, This month, Last month, Last 30 days, This year,
// or two dates picked; kept in the address as ?from= and ?to= (Manila days). One dropdown since
// 5 Dec (it was seven buttons in a row).

import { CalendarRange } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Choice, Dropdown } from "../popover";

export const manilaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
function presets(today: string): { key: string; label: string; from: string; to: string }[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const monday = shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const lastMonthEnd = shift(`${today.slice(0, 7)}-01`, -1);
  return [
    { key: "today", label: "Today", from: today, to: today },
    { key: "week", label: "This week", from: monday, to: today },
    { key: "month", label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { key: "last", label: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
    { key: "30", label: "Last 30 days", from: shift(today, -29), to: today },
    { key: "year", label: "This year", from: `${y}-01-01`, to: today },
  ].map((one) => ({ ...one, from: one.from, to: one.to, m }));
}
/**
 * The days a company report asks the board for. This month (the first look, or the chip) is the
 * whole month: the month's target, and the pace mark where day N of the month should be (the old
 * reports' way). Any other range as picked.
 */
export function reportRange(params: URLSearchParams): { from: string; to: string } {
  const today = manilaToday();
  const first = `${today.slice(0, 7)}-01`;
  const from = params.get("from");
  const to = params.get("to");
  if (!to || (from === first && to === today)) {
    const [y, m] = today.split("-").map(Number) as [number, number];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: first, to: `${today.slice(0, 7)}-${String(last).padStart(2, "0")}` };
  }
  return { from: from ?? first, to };
}
export const short = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export function RangePicker() {
  const [params, setParams] = useSearchParams();
  const today = manilaToday();
  const list = presets(today);
  const from = params.get("from") ?? list[2]?.from ?? today;
  const to = params.get("to") ?? today;
  const preset = list.find((one) => one.from === from && one.to === to);
  const [custom, setCustom] = useState(!preset);
  const set = (next: { from: string; to: string }) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        out.set("from", next.from);
        out.set("to", next.to);
        return out;
      },
      { replace: true },
    );
  const span = (a: string, b: string) => (a === b ? short(a) : `${short(a)} – ${short(b)}`);
  return (
    <Dropdown
      icon={<CalendarRange />}
      label="Days"
      value={
        <>
          {preset ? preset.label : span(from, to)}
          {preset && <span className="font-normal text-slate-400"> · {span(from, to)}</span>}
        </>
      }
      width="w-72"
    >
      {(close) => (
        <div role="listbox" aria-label="Pick the days">
          {list.map((one) => (
            <Choice
              key={one.key}
              picked={!custom && preset?.key === one.key}
              aside={span(one.from, one.to)}
              onPick={() => {
                setCustom(false);
                set(one);
                close();
              }}
            >
              {one.label}
            </Choice>
          ))}
          <div className="mt-1 border-t border-slate-100 pt-1">
            <Choice picked={custom || !preset} onPick={() => setCustom(true)}>
              Pick dates
            </Choice>
            {(custom || !preset) && (
              <div className="flex items-center gap-1.5 px-3 pt-1 pb-2 text-xs text-slate-500">
                <input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(event) => event.target.value && set({ from: event.target.value, to })}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-xs text-slate-800"
                  aria-label="From"
                />
                to
                <input
                  type="date"
                  value={to}
                  min={from}
                  max={today}
                  onChange={(event) => event.target.value && set({ from, to: event.target.value })}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-xs text-slate-800"
                  aria-label="To"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </Dropdown>
  );
}
