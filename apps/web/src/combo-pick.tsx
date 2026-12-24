// One search-and-pick box for the whole app (15 Dec, "component wise"): type in one box, its list
// slides open under it, tap a row to pick it (several when `many`), and what is picked stays as tags
// under the box with x to take it off. A tap outside (the box, its list and its tags) closes the list;
// arrow keys and Enter work too. A tap on a tag's x keeps the list as it is, or the tags would jump
// up under the pointer and the tap miss (22 Dec).
// The rows shown are the caller's (a server search, a list on the device), so a long list is never
// all on the page: the caller sends the first page and says how to find the rest (`footer`).

import { Check, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { FIELD } from "./mr/parts";

export type PickRow = { key: string; title: ReactNode; sub?: ReactNode; label: string };

export function ComboPick({
  rows,
  query,
  onQuery,
  picked,
  onToggle,
  many = true,
  placeholder,
  label,
  footer,
  startOpen = false,
  tagIcon,
}: {
  /** The rows to show for what is typed (already narrowed and capped by the caller). */
  rows: PickRow[];
  query: string;
  onQuery: (typed: string) => void;
  /** What is picked, as tags: their key and the words on the tag. */
  picked: { key: string; label: string }[];
  /** A row tapped: the caller adds it (or takes it off when picked already). */
  onToggle: (row: PickRow) => void;
  many?: boolean;
  placeholder: string;
  label: string;
  /** Extra lines under the rows: "Showing the first 30", "Not on the list? Add…". */
  footer?: ReactNode;
  startOpen?: boolean;
  tagIcon?: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const pickedKeys = new Set(picked.map((one) => one.key));

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const tap = (row: PickRow) => {
    onToggle(row);
    if (!many) {
      setOpen(false);
      onQuery("");
    }
  };

  return (
    <div ref={box} className="flex flex-col gap-2">
      <div className="flex flex-col">
        <input
          className={FIELD}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={label}
          placeholder={placeholder}
          // Our own list, never the browser's saved addresses or a password keeper's (12 Dec: Brave
          // showed "Lasam, Cagayan" over the town list).
          name="pick-search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            onQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((at) => Math.min(at + 1, rows.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((at) => Math.max(at - 1, 0));
            } else if (event.key === "Enter" && open && rows[active]) {
              event.preventDefault();
              tap(rows[active]);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
        {/* Slides open and shut (its height from 0 to its own), and fades. */}
        <div
          inert={!open}
          aria-hidden={!open}
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
        >
          <div className="min-h-0 overflow-hidden">
            <ul
              id={listId}
              role="listbox"
              aria-multiselectable={many}
              className="mt-1 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              {rows.map((row, at) => {
                const on = pickedKeys.has(row.key);
                return (
                  <li
                    key={row.key}
                    role="option"
                    aria-selected={on}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActive(at)}
                    onClick={() => tap(row)}
                    className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm transition-colors duration-150 ${at === active ? "bg-slate-50" : ""} ${on ? "bg-sky-50" : ""}`}
                  >
                    {many && (
                      <span className={`grid size-5 shrink-0 place-items-center rounded-md border transition-colors duration-150 ${on ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white"}`}>
                        {on && <Check className="size-3.5" strokeWidth={3} />}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{row.title}</span>
                      {row.sub && <span className="block truncate text-xs leading-snug text-slate-500">{row.sub}</span>}
                    </span>
                    {!many && on && <Check className="size-4 shrink-0 text-sky-600" />}
                  </li>
                );
              })}
              {footer}
            </ul>
          </div>
        </div>
      </div>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Picked">
          {picked.map((one) => (
            <span key={one.key} className="tag-in inline-flex max-w-full items-center gap-1 rounded-full bg-sky-50 py-1 pr-1 pl-3 text-sm text-sky-900 ring-1 ring-sky-200">
              {tagIcon}
              <span className="truncate">{one.label}</span>
              <button
                type="button"
                aria-label={`Remove ${one.label}`}
                className="grid size-6 place-items-center rounded-full text-sky-700 hover:bg-sky-100"
                onClick={() => onToggle({ key: one.key, title: one.label, label: one.label })}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** A footer line under the rows (a note, or a line with its own button). */
export function PickNote({ children }: { children: ReactNode }) {
  return <li className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500">{children}</li>;
}

/** One choice from a list, in our own box (16 Dec, Aryan: the browser's own drop-down "is very bad";
 *  use the website's). Type to narrow (every word, in the name or the line under it), arrows and
 *  Enter, or tap. `free`: what is typed stays when nothing is picked (an item that is no medicine).
 *  `extra`: a last row of its own ("Add … as a new medicine"), shown whatever is typed. */
export type OneRow = { key: string; label: string; sub?: ReactNode; words?: string };
export function PickOne({
  rows,
  value,
  text = "",
  onPick,
  placeholder,
  label,
  free = false,
  extra,
  max = 40,
  className = "",
}: {
  rows: OneRow[];
  value: string | null;
  text?: string;
  onPick: (row: OneRow | null, typed: string) => void;
  placeholder: string;
  label: string;
  free?: boolean;
  /** `found`: how many rows match what is typed, so the row says "Not one of these?" and not "not on
   *  the list" over a list that shows it (20 Dec, the audit: "IdaGet" said not on the list above
   *  "IdaGet 5 mg", inviting a second IdaGet). */
  extra?: (typed: string, close: () => void, found: number) => ReactNode;
  max?: number;
  className?: string;
}) {
  const picked = rows.find((one) => one.key === value) ?? null;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) {
        setOpen(false);
        setTyped(null);
      }
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const query = typed ?? "";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = words.length ? rows.filter((one) => words.every((word) => `${one.label} ${one.words ?? ""}`.toLowerCase().includes(word))) : rows;
  const shown = all.slice(0, max);
  const close = () => {
    setOpen(false);
    setTyped(null);
  };
  const choose = (row: OneRow) => {
    onPick(row, row.label);
    close();
  };
  return (
    <div ref={box} className={`relative ${className}`}>
      <input
        className={FIELD}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={label}
        placeholder={placeholder}
        name="pick-one"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore="true"
        data-lpignore="true"
        data-form-type="other"
        value={typed ?? picked?.label ?? text}
        onFocus={(event) => {
          setOpen(true);
          event.target.select();
        }}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          const now = event.target.value;
          setTyped(now);
          setActive(0);
          setOpen(true);
          if (free) {
            // The exact name (or the line under it, a SKU) typed whole picks it; else the text stays.
            const exact = rows.find((one) => one.label.toLowerCase() === now.trim().toLowerCase() || (one.words ?? "").toLowerCase().split(" ").includes(now.trim().toLowerCase()));
            onPick(exact && now.trim() ? exact : null, now);
          }
        }}
        onBlur={() => {
          if (free && typed !== null && !open) setTyped(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((at) => Math.min(at + 1, shown.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((at) => Math.max(at - 1, 0));
          } else if (event.key === "Enter" && open && shown[active]) {
            event.preventDefault();
            choose(shown[active]);
          } else if (event.key === "Escape" && open) {
            // Closes the list only: inside a pop-up, the pop-up and what is typed in it stay.
            event.preventDefault();
            event.stopPropagation();
            close();
          } else if (event.key === "Tab") close();
        }}
      />
      {open && (
        <ul id={listId} role="listbox" className="absolute top-full right-0 left-0 z-30 mt-1 max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {shown.map((row, at) => (
            <li
              key={row.key}
              role="option"
              aria-selected={row.key === value}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(at)}
              onClick={(event) => {
                // Inside a <label> the click would go on to the box and open the list again.
                event.preventDefault();
                choose(row);
              }}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm ${at === active ? "bg-slate-50" : ""} ${row.key === value ? "bg-sky-50" : ""}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{row.label}</span>
                {row.sub && <span className="block truncate text-xs leading-snug text-slate-500">{row.sub}</span>}
              </span>
              {row.key === value && <Check className="size-4 shrink-0 text-sky-600" />}
            </li>
          ))}
          {!shown.length && <PickNote>Nothing matches “{query.trim()}”.</PickNote>}
          {all.length > shown.length && <PickNote>Showing {shown.length} of {all.length}: type more of the name.</PickNote>}
          {extra?.(query.trim(), close, all.length)}
        </ul>
      )}
    </div>
  );
}

/** The purchase tax choices (16 Dec, Aryan: "No tax, 5%, 12%"); a rate a line already has stays. */
export const taxRows = (now: string): OneRow[] => {
  const rows = [
    { key: "0", label: "No tax" },
    { key: "5", label: "5%" },
    { key: "12", label: "12%" },
  ];
  const had = now && Number(now) ? String(Number(now)) : "0";
  return rows.some((one) => one.key === had) ? rows : [...rows, { key: had, label: `${had}%` }];
};
