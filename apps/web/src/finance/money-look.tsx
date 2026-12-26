// The look Money to collect and Money received share, after the Invoices page (Aryan, 29 Nov: "it
// is cleaner and more informative"; the Due screen had "such big boxes above the actual data"): a
// compact strip of tabs, each with how many and how much; a row of chips for a second filter, each
// with its figures; a switch for how the list is grouped. Every figure is the list it opens.

import type { ReactNode } from "react";
import { count, peso } from "../ui";

/** A figure's words: "4 · ₱77,827.99". */
const figure = (n: number, amount: number) => `${count(n)} · ${peso(amount)}`;

/** The tabs strip: the soft grey track of the Invoices page, the picked one a raised white chip,
 *  each tab with its count and money. It wraps on a phone instead of sliding the page sideways. */
export function MoneyTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: T; label: string; count: number; amount: number; note?: string }[];
  value: T;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-1">
      {tabs.map((tab) => {
        const picked = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={picked}
            onClick={() => onChange(tab.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] whitespace-nowrap transition-colors ${
              picked ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {tab.label}
            <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${picked ? "bg-slate-100 text-slate-900" : "bg-white text-slate-700"}`}>
              {figure(tab.count, tab.amount)}
            </span>
            {tab.note && <span className="text-[11px] text-slate-400">{tab.note}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A chip that filters the list (pressed again: everything), with how many and how much. */
export function MoneyChip({
  label,
  n,
  amount,
  on,
  onPress,
}: {
  label: string;
  n: number;
  amount: number;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold whitespace-nowrap transition-colors ${
        on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
      }`}
    >
      {label}
      <span className={`font-normal tabular-nums ${on ? "text-slate-200" : "text-slate-500"}`}>{figure(n, amount)}</span>
    </button>
  );
}

/** How the list is grouped: a small segmented switch. */
export function ViewSwitch<T extends string>({
  views,
  value,
  onChange,
  label,
}: {
  views: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-0.5">
      {views.map((view) => (
        <button
          key={view.key}
          type="button"
          aria-pressed={value === view.key}
          onClick={() => onChange(view.key)}
          className={`h-8 rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
            value === view.key ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}

/** A filter the list is narrowed to (a customer, a seller), with its way back to everyone. */
export function NarrowedTo({ children, onClear }: { children: ReactNode; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900"
    >
      {children} <span aria-hidden="true">×</span>
      <span className="sr-only">Show everyone</span>
    </button>
  );
}
