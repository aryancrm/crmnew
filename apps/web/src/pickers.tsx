// Our own date and time boxes, as the HR Portal's DateInput and TimeInput (the user, 22 Dec 2026:
// "Please change the date picker and time picker. This is hard to navigate"): the browser's own
// pickers differ from one browser to the next and its time wheel is hard to use.
// - DateInput: type a date ("Dec 22, 2026", "12/22/2026", "2026-12-22") or click the box for a
//   calendar: month arrows, the month's name opens a year of months, Today at the bottom.
// - TimeInput: type a time ("8pm", "8:30 pm", "2030") or click the box for one list of times
//   (every 15 or 30 minutes), opened at the chosen time.
// The calendar and the list float over the page (fixed), so a scrolling pop-up never cuts them off.

import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = MONTHS.map((one) => one.slice(0, 3));
const WEEK = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
// Drawn as the app's .field (slate-300 border, the border turns blue on focus): one box, the
// icon inside it, never a second ring around the text part.
const BOX =
  "flex h-10 w-full items-center rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 transition focus-within:border-brand focus-within:shadow-[0_0_0_1px_var(--color-brand)]";

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayHere = () => {
  const now = new Date(Date.now() + 8 * 3600_000); // Manila
  return isoOf(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
};
const realDay = (y: number, m: number, d: number) => {
  const at = new Date(Date.UTC(y, m, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m && at.getUTCDate() === d;
};

/** "2026-12-22" as "Dec 22, 2026". */
export const dateWords = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return `${SHORT[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;
};

/** A typed date in the usual ways, or null. */
export function readDate(typed: string): string | null {
  const text = typed.trim().toLowerCase();
  if (!text) return null;
  let y = 0;
  let m = -1;
  let d = 0;
  let hit = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]) - 1, Number(hit[3])];
  else if ((hit = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/)))
    [m, d, y] = [Number(hit[1]) - 1, Number(hit[2]), Number(hit[3])];
  else {
    const month = SHORT.findIndex((one) => text.includes(one.toLowerCase()));
    const numbers = text.match(/\d+/g)?.map(Number) ?? [];
    if (month < 0 || numbers.length < 1) return null;
    m = month;
    d = numbers.find((n) => n >= 1 && n <= 31) ?? 0;
    y = numbers.find((n) => n > 31) ?? Number(todayHere().slice(0, 4));
  }
  if (y < 100) y += 2000;
  return realDay(y, m, d) ? isoOf(y, m, d) : null;
}

/** "16:30" as "4:30 PM". */
export const timeWords = (clock: string) => {
  const hit = clock.match(/^(\d{2}):(\d{2})$/);
  if (!hit) return "";
  const h = Number(hit[1]);
  return `${((h + 11) % 12) + 1}:${hit[2]} ${h < 12 ? "AM" : "PM"}`;
};

/** A typed time ("8pm", "8:30 pm", "2030", "20:30", "8") as "HH:MM", or null. */
export function readTime(typed: string): string | null {
  const text = typed.trim().toLowerCase().replace(/\s+/g, "").replace(/\./g, "");
  const hit = text.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/);
  if (!hit) return null;
  let h = Number(hit[1]);
  const m = Number(hit[2] ?? 0);
  const half = hit[3]?.[0];
  if (m > 59) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === "p" ? 12 : 0);
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(m)}`;
}

/** Where a floating panel goes: under the box, or above it when there is no room below. */
function useFloat(anchor: RefObject<HTMLElement | null>, open: boolean, height: number, width?: number) {
  const [style, setStyle] = useState<CSSProperties>({ display: "none" });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const box = anchor.current?.getBoundingClientRect();
      if (!box) return;
      const wide = width ?? box.width;
      const below = window.innerHeight - box.bottom;
      const top = below < height + 8 && box.top > below ? Math.max(8, box.top - height - 4) : box.bottom + 4;
      const left = Math.min(Math.max(8, box.left), window.innerWidth - wide - 8);
      setStyle({ position: "fixed", top, left, width: wide, zIndex: 60 });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, open, height, width]);
  return style;
}

/** Closes when a press lands outside the box and its panel. */
function useOutside(parts: RefObject<HTMLElement | null>[], open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const press = (event: MouseEvent) => {
      if (parts.some((one) => one.current?.contains(event.target as Node))) return;
      close();
    };
    document.addEventListener("mousedown", press);
    return () => document.removeEventListener("mousedown", press);
  }, [parts, open, close]);
}

function Shell({
  boxRef,
  disabled,
  icon,
  onIcon,
  children,
}: {
  boxRef: RefObject<HTMLDivElement | null>;
  disabled?: boolean;
  icon: ReactNode;
  onIcon: () => void;
  children: ReactNode;
}) {
  return (
    <div ref={boxRef} className={`${BOX} ${disabled ? "bg-slate-50 text-slate-400" : ""}`}>
      {children}
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={onIcon}
        aria-hidden
        className="in-bar grid w-9 shrink-0 self-stretch place-items-center text-slate-500 hover:text-brand disabled:hover:text-slate-500"
      >
        {icon}
      </button>
    </div>
  );
}

export function DateInput({
  value,
  onChange,
  min,
  max,
  disabled,
  placeholder = "Pick a date",
  ariaLabel,
}: {
  /** "YYYY-MM-DD", or "" for none. */
  value: string;
  onChange: (next: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(dateWords(value));
  const [typing, setTyping] = useState(false);
  const [months, setMonths] = useState(false);
  const today = todayHere();
  const start = value || (min && min > today ? min : max && max < today ? max : today);
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  useEffect(() => {
    if (!typing) setText(dateWords(value));
  }, [value, typing]);
  const show = () => {
    if (disabled) return;
    const at = value || start;
    setView({ y: Number(at.slice(0, 4)), m: Number(at.slice(5, 7)) - 1 });
    setMonths(false);
    setOpen(true);
  };
  const parts = useMemo(() => [boxRef, panelRef], []);
  useOutside(parts, open, () => setOpen(false));
  const style = useFloat(boxRef, open, 330, 296);
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);
  const pick = (day: string) => {
    if (!allowed(day)) return;
    onChange(day);
    setTyping(false);
    setOpen(false);
  };
  const settle = () => {
    setTyping(false);
    const read = readDate(text);
    if (read && allowed(read)) onChange(read);
    else setText(dateWords(value));
  };
  const move = (by: number) =>
    setView((now) => {
      const at = new Date(Date.UTC(now.y, now.m + by, 1));
      return { y: at.getUTCFullYear(), m: at.getUTCMonth() };
    });
  const cells = useMemo(() => {
    const blanks = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
    const count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    const out: (string | null)[] = Array.from({ length: blanks }, () => null);
    for (let d = 1; d <= count; d++) out.push(isoOf(view.y, view.m, d));
    return out;
  }, [view]);
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      // On to the next box: the open list would cover it.
      setOpen(false);
    } else if (event.key === "Enter" && typing) {
      event.preventDefault();
      settle();
    } else if (event.key === "ArrowDown" && !open) show();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the box and its calendar.
    <div onKeyDown={keys} className="min-w-0">
      <Shell boxRef={boxRef} disabled={disabled} icon={<CalendarDays size={16} />} onIcon={() => (open ? setOpen(false) : show())}>
        <input
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onClick={show}
          onChange={(event) => {
            setTyping(true);
            setText(event.target.value);
          }}
          onBlur={() => typing && settle()}
          className="in-bar h-full min-w-0 flex-1 rounded-l-lg border-0 py-0 bg-transparent px-3 shadow-none outline-none placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
        />
      </Shell>
      {open && (
        <div ref={panelRef} style={style} className="rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => (months ? setView((now) => ({ ...now, y: now.y - 1 })) : move(-1))}
              aria-label={months ? "Previous year" : "Previous month"}
              className="grid size-8 place-items-center rounded-lg border border-slate-200 hover:bg-hover"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setMonths((now) => !now)}
              className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-900 hover:bg-hover"
              title={months ? "Back to the days" : "Pick another month or year"}
            >
              {months ? view.y : `${MONTHS[view.m]} ${view.y}`}
            </button>
            <button
              type="button"
              onClick={() => (months ? setView((now) => ({ ...now, y: now.y + 1 })) : move(1))}
              aria-label={months ? "Next year" : "Next month"}
              className="grid size-8 place-items-center rounded-lg border border-slate-200 hover:bg-hover"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {months ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {SHORT.map((name, m) => {
                const here = value && Number(value.slice(0, 4)) === view.y && Number(value.slice(5, 7)) - 1 === m;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setView((now) => ({ ...now, m }));
                      setMonths(false);
                    }}
                    className={`h-10 rounded-lg text-sm ${here ? "bg-brand font-semibold text-white" : "border border-slate-200 text-slate-800 hover:border-brand"}`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          ) : (
            <div role="grid" className="mt-2 grid grid-cols-7 gap-1 text-center">
              {WEEK.map((one) => (
                <div key={one} className="py-1 text-[11px] font-medium text-slate-500">
                  {one}
                </div>
              ))}
              {cells.map((day, at) => {
                if (!day) return <div key={`blank-${at}`} />;
                const picked = day === value;
                const ok = allowed(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={!ok}
                    onClick={() => pick(day)}
                    aria-pressed={picked}
                    aria-label={dateWords(day)}
                    className={`h-9 rounded-lg text-sm ${
                      picked
                        ? "bg-brand font-semibold text-white"
                        : ok
                          ? "text-slate-900 hover:bg-brand-tint hover:text-brand"
                          : "cursor-not-allowed text-slate-300"
                    } ${day === today && !picked ? "font-semibold ring-1 ring-brand" : ""}`}
                  >
                    {Number(day.slice(8, 10))}
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
            <span className="text-slate-500">{value ? dateWords(value) : "No date picked"}</span>
            <button
              type="button"
              disabled={!allowed(today)}
              onClick={() => pick(today)}
              className="rounded-md px-2 py-1 font-semibold text-brand hover:bg-brand-tint disabled:text-slate-300 disabled:hover:bg-transparent"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TimeInput({
  value,
  onChange,
  step = 15,
  disabled,
  placeholder = "Pick a time",
  ariaLabel,
  startAt = "07:00",
}: {
  /** "HH:MM" (24 hours), or "" for none. */
  value: string;
  onChange: (next: string) => void;
  /** Minutes between the times in the list. */
  step?: number;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  /** Where the list opens when nothing is picked yet (the person's start of work). */
  startAt?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(timeWords(value));
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(timeWords(value));
  }, [value, typing]);
  const times = useMemo(() => {
    const out: string[] = [];
    for (let at = 0; at < 1440; at += step) out.push(`${pad(Math.floor(at / 60))}:${pad(at % 60)}`);
    return out;
  }, [step]);
  const parts = useMemo(() => [boxRef, panelRef], []);
  useOutside(parts, open, () => setOpen(false));
  const style = useFloat(boxRef, open, 248);
  // Opens at the chosen time (or the nearest earlier one), else at the start of work.
  useLayoutEffect(() => {
    if (!open) return;
    const target = value || startAt;
    const near = [...times].reverse().find((one) => one <= target) ?? times[0];
    const row = listRef.current?.querySelector<HTMLElement>(`[data-time="${near}"]`);
    if (row && listRef.current) listRef.current.scrollTop = row.offsetTop - 4;
  }, [open, value, startAt, times]);
  const settle = () => {
    setTyping(false);
    const read = readTime(text);
    if (read) onChange(read);
    else setText(timeWords(value));
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      // On to the next box: the open list would cover it.
      setOpen(false);
    } else if (event.key === "Enter" && typing) {
      event.preventDefault();
      settle();
      setOpen(false);
    } else if (event.key === "ArrowDown" && !open && !disabled) setOpen(true);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the box and its list.
    <div onKeyDown={keys} className="min-w-0">
      <Shell boxRef={boxRef} disabled={disabled} icon={<Clock size={16} />} onIcon={() => setOpen((now) => !now)}>
        <input
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onClick={() => !disabled && setOpen(true)}
          onChange={(event) => {
            setTyping(true);
            setText(event.target.value);
          }}
          onBlur={() => typing && settle()}
          className="in-bar h-full min-w-0 flex-1 rounded-l-lg border-0 py-0 bg-transparent px-3 shadow-none outline-none placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
        />
      </Shell>
      {open && (
        <div ref={panelRef} style={style} className="rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          <div ref={listRef} role="listbox" aria-label={ariaLabel ?? "Times"} className="relative max-h-60 overflow-y-auto">
            {times.map((one) => {
              const picked = one === value;
              return (
                <button
                  key={one}
                  type="button"
                  role="option"
                  aria-selected={picked}
                  data-time={one}
                  onClick={() => {
                    onChange(one);
                    setTyping(false);
                    setOpen(false);
                  }}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
                    picked ? "bg-brand font-semibold text-white" : "text-slate-800 hover:bg-brand-tint hover:text-brand"
                  }`}
                >
                  {timeWords(one)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
