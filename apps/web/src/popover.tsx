// A dropdown: a button that shows what is picked, and a panel under it with the choices. Closes on a
// pick, a click outside or Esc. Used where a row of chips grew past a handful of choices (the team
// switch, the days picker): one control, the choices on demand (Hick, Miller).

import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function Dropdown({
  icon,
  label,
  value,
  children,
  width = "w-80",
  align = "left",
}: {
  icon?: ReactNode;
  /** The small word before the value ("Team", "Days"). */
  label: string;
  value: ReactNode;
  /** The panel; given a close() for a pick. */
  children: (close: () => void) => ReactNode;
  width?: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
        className={`inline-flex h-9 max-w-full items-center gap-2 rounded-lg border bg-white px-3 text-sm shadow-sm transition-colors ${open ? "border-brand ring-2 ring-brand/15" : "border-slate-200 hover:border-slate-300"}`}
      >
        {icon && <span className="text-slate-400 [&>svg]:size-4">{icon}</span>}
        <span className="text-slate-500">{label}</span>
        <span className="truncate font-semibold text-slate-900">{value}</span>
        <ChevronDown className={`size-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          className={`absolute z-30 mt-1.5 ${width} max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg ${align === "right" ? "right-0" : "left-0"}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** One choice in a dropdown's list: a tick when it is the one picked. */
export function Choice({
  picked,
  onPick,
  children,
  aside,
  indent = 0,
}: {
  picked: boolean;
  onPick: () => void;
  children: ReactNode;
  aside?: ReactNode;
  indent?: number;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={picked}
      onClick={onPick}
      style={indent ? { paddingLeft: `${0.75 + indent * 1}rem` } : undefined}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] ${picked ? "bg-brand-tint font-semibold text-brand-dark" : "text-slate-700 hover:bg-slate-50"}`}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {aside !== undefined && <span className="shrink-0 text-xs tabular-nums text-slate-400">{aside}</span>}
    </button>
  );
}
