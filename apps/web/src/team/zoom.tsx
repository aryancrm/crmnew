// A frame to look around a big chart: zoom in and out (buttons, or the wheel with Ctrl / ⌘), drag
// to move, Fit to see all of it, 100% for its own size. Links inside still open on a click (a drag
// doesn't count as a click). A team chart opens readable and has a "See all 13 HQs" button that fits
// every HQ in view, pressed again back as it opened (Aryan, 29 Nov: "all 11 should show, or a See
// all option comes and then the 11 show").

import { Maximize2, Minus, Plus } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

const MIN = 0.25;
const MAX = 1.75;
/** How small "See all" may go so every HQ fits (a phone's narrow frame needs it). */
const ALL_MIN = 0.1;
/** A readable opening is never smaller than this (the Home's tree's rule, 28 Nov). */
const READABLE = 0.6;

/** The "See all N HQs" button: how many HQs the chart holds, whether they are all in view now. */
export type SeeAllHqs = { count: number; on: boolean; toggle: () => void };

export function ZoomBox({
  children,
  height = 520,
  readable = false,
  view = "",
  seeAll = null,
}: {
  children: ReactNode;
  height?: number;
  /** Opens readable (as wide as the space, never under 60%, from the top) instead of whole. */
  readable?: boolean;
  /** The chart shown (a page's Teams or Everyone): each one opens as the frame opens. */
  view?: string;
  seeAll?: SeeAllHqs | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  // The buttons on top: a team chart fitted starts under them (on a phone, with "See all", they take
  // two rows); any other chart starts at the top as before.
  const bar = useRef<HTMLDivElement>(null);
  const underBar = useRef(false);
  underBar.current = Boolean(seeAll);
  const top = () => (underBar.current ? (bar.current?.offsetHeight ?? 0) + 16 : 12);
  const [scale, setScale] = useState(1);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const drag = useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  /** All of the chart in view, never smaller than `floor`. */
  const fitAt = useCallback((floor: number) => {
    const box = frame.current;
    const content = inner.current;
    if (!box || !content) return;
    const width = content.scrollWidth;
    const tall = content.scrollHeight;
    const next = Math.max(
      floor,
      Math.min(1, (box.clientWidth - 24) / width, (box.clientHeight - 12 - top()) / tall),
    );
    setScale(next);
    setAt({ x: Math.max(12, (box.clientWidth - width * next) / 2), y: top() });
  }, []);
  const fit = useCallback(() => fitAt(MIN), [fitAt]);

  /** Readable: as wide as the space allows, never under 60%, from the top; the rest a drag away. */
  const fitWidth = useCallback(() => {
    const box = frame.current;
    const content = inner.current;
    if (!box || !content) return;
    const width = content.scrollWidth;
    const next = Math.max(READABLE, Math.min(1, (box.clientWidth - 24) / width));
    setScale(next);
    setAt({ x: Math.max(12, (box.clientWidth - width * next) / 2), y: top() });
  }, []);

  // When drawn, and each time the chart shown or "See all" changes: every HQ in view while "See
  // all" is on, else as it opens (readable, or a big chart whole).
  const all = Boolean(seeAll?.on);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-opened only when the view or "See all" changes
  useEffect(() => {
    const timer = setTimeout(() => (all ? fitAt(ALL_MIN) : readable ? fitWidth() : fit()), 30);
    return () => clearTimeout(timer);
  }, [all, view]);

  const zoom = (by: number, around?: { x: number; y: number }) => {
    setScale((now) => {
      // Never below where "See all" put it, so zooming out from there doesn't jump in.
      const next = Math.max(Math.min(MIN, now), Math.min(MAX, now * by));
      const box = frame.current;
      const point =
        around ?? (box ? { x: box.clientWidth / 2, y: box.clientHeight / 2 } : { x: 0, y: 0 });
      setAt((pos) => ({
        x: point.x - ((point.x - pos.x) * next) / now,
        y: point.y - ((point.y - pos.y) * next) / now,
      }));
      return next;
    });
  };

  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = box.getBoundingClientRect();
      zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  });

  const button = "grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100";
  return (
    <div className="relative">
      <div ref={bar} className="absolute top-2 right-2 z-10 flex flex-wrap items-center justify-end gap-1.5">
        {seeAll && (
          // Plain and in sight, with the chart's own count (29 Nov).
          <button
            type="button"
            aria-pressed={seeAll.on}
            onClick={seeAll.toggle}
            className={`h-10 rounded-xl border px-3.5 text-[13px] font-semibold shadow-sm ${
              seeAll.on
                ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                : "border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
            }`}
          >
            {seeAll.on ? "Back to readable size" : `See all ${seeAll.count} HQ${seeAll.count === 1 ? "" : "s"}`}
          </button>
        )}
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm">
          <button
            type="button"
            className={button}
            onClick={() => zoom(1 / 1.2)}
            aria-label="Zoom out"
          >
            <Minus className="size-4" />
          </button>
          <span className="w-11 text-center text-xs font-semibold text-slate-600 tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button type="button" className={button} onClick={() => zoom(1.2)} aria-label="Zoom in">
            <Plus className="size-4" />
          </button>
          <button
            type="button"
            className="h-8 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            onClick={() => {
              setScale(1);
              setAt({ x: 12, y: 12 });
            }}
          >
            100%
          </button>
          <button
            type="button"
            className={button}
            onClick={fit}
            aria-label="Fit the whole chart"
            title="Fit"
          >
            <Maximize2 className="size-4" />
          </button>
        </div>
      </div>
      <div
        ref={frame}
        style={{ height }}
        className="relative cursor-grab overflow-hidden rounded-xl bg-slate-50/70 active:cursor-grabbing"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drag.current = {
            x: at.x,
            y: at.y,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          const dx = event.clientX - start.startX;
          const dy = event.clientY - start.startY;
          if (!start.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
          start.moved = true;
          setAt({ x: start.x + dx, y: start.y + dy });
        }}
        onPointerUp={() => {
          // A drag ends without opening the box under the pointer.
          if (drag.current?.moved) {
            const stop = (event: MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
            };
            window.addEventListener("click", stop, { capture: true, once: true });
            setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 50);
          }
          drag.current = null;
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
      >
        <div
          ref={inner}
          className="absolute top-0 left-0 w-max origin-top-left"
          style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${scale})` }}
        >
          {children}
        </div>
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">
        Drag to move · Ctrl/⌘ + scroll or the buttons to zoom · Fit shows it all
        {seeAll ? ` · See all ${seeAll.count} HQ${seeAll.count === 1 ? "" : "s"} fits every HQ in view` : ""}
      </p>
    </div>
  );
}
