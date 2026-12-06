// The departments launcher on a department's sign-in page (Aryan, 24 Nov), in place of the
// "All departments" pill: a grid button like Google's apps menu, but of softly rounded squares in
// one gradient (orange to yellow), opening every department's sign-in in a panel.

import { useEffect, useId, useRef, useState } from "react";
import { heroLogo } from "../portal/hero-logos";
import { ALL_SYSTEMS } from "../workspaces";

const GRADIENT = "linear-gradient(135deg, #ff5a00 0%, #ff8a00 50%, #ffd400 100%)";
const DOT = 7; // each square, px
const STEP = 10; // square plus gap, px
const SIDE = DOT + STEP * 2; // the whole grid, px

/** The 3×3 grid: one gradient running across all nine squares. */
function GridMark() {
  return (
    <span aria-hidden="true" className="grid grid-cols-3 gap-[3px]" style={{ width: SIDE, height: SIDE }}>
      {Array.from({ length: 9 }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid
          key={i}
          className="rounded-[2px]"
          style={{
            width: DOT,
            height: DOT,
            backgroundImage: GRADIENT,
            backgroundSize: `${SIDE}px ${SIDE}px`,
            backgroundPosition: `${-(i % 3) * STEP}px ${-Math.floor(i / 3) * STEP}px`,
          }}
        />
      ))}
    </span>
  );
}

/** The app's top bar look (Aryan, 1 Dec): nine small black dots, as a phone's apps button. */
function DotsMark() {
  return (
    // Drawn circles, not rounded boxes: a 5px box rounds unevenly on screen and looks lumpy
    // (Aryan, 2 Dec: "properly shaped circle").
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 fill-slate-900">
      {Array.from({ length: 9 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid
        <circle key={i} cx={3 + (i % 3) * 7} cy={3 + Math.floor(i / 3) * 7} r={2.3} />
      ))}
    </svg>
  );
}

export function DepartmentsMenu(props: {
  current: string;
  onPick: (key: string | null) => void;
  /** In the app's top bar: black dots in a round button, and the bottom line says what it does. */
  dots?: boolean;
  homeLabel?: string;
  /** The tiles to list (4 Dec 2026, the top bar: the person's portal and own apps); every
   *  department when left out. */
  systems?: { key: string; label: string; logo?: string }[];
  title?: string;
}) {
  const systems = props.systems ?? ALL_SYSTEMS;
  const [openMenu, setOpenMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // The phone's sheet (dots, under 768px): "in" while it slides up, then "open"; "out" while it
  // slides away. drag is how far a finger has pulled it down.
  const sheet = Boolean(props.dots) && typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const [phase, setPhase] = useState<"in" | "open" | "out">("in");
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startY = useRef<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  function show() {
    setPhase("in");
    setDrag(0);
    setOpenMenu(true);
  }
  /** Closes it: on a phone the sheet slides down first, smoothly, then it goes. */
  function close() {
    if (!sheet) {
      setOpenMenu(false);
      return;
    }
    setDragging(false);
    setPhase("out");
    window.setTimeout(() => {
      setOpenMenu(false);
      setPhase("in");
      setDrag(0);
    }, 240);
  }

  // A press outside closes it.
  useEffect(() => {
    if (!openMenu) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [openMenu]);

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(event) => {
        // Escape closes the menu only (on the page, Escape otherwise goes back to all departments).
        if (event.key === "Escape" && openMenu) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        aria-label={props.title ?? "All departments"}
        title="All departments"
        aria-expanded={openMenu}
        aria-controls={panelId}
        onClick={() => (openMenu ? close() : show())}
        className={`grid ${props.dots ? "size-9 rounded-full" : "size-12 rounded-xl"} place-items-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21] ${props.dots ? `hover:bg-slate-100 ${openMenu ? "bg-slate-100" : ""}` : `hover:bg-[#f1f3f6] ${openMenu ? "bg-[#f1f3f6]" : ""}`}`}
      >
        {props.dots ? <DotsMark /> : <GridMark />}
      </button>

      {/* In the app on a phone: a sheet sliding up from the bottom over a dimmed page, its top corners
          rounded, its foot square on the screen's edge (Aryan, 1 Dec). Elsewhere it drops down. */}
      {openMenu && props.dots && (
        <button
          type="button"
          aria-label="Close"
          tabIndex={-1}
          onClick={close}
          className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity duration-200 md:hidden ${phase === "in" ? "animate-[sheet-fade_200ms_ease-out_both]" : ""} ${phase === "out" ? "opacity-0" : ""}`}
        />
      )}
      {openMenu && (
        <div
          id={panelId}
          className={`${
            props.dots
              ? `fixed inset-x-0 bottom-0 z-50 ${phase === "in" ? "animate-[sheet-up_320ms_cubic-bezier(.2,.8,.2,1)_both]" : ""} rounded-t-3xl px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:absolute md:inset-x-auto md:top-[calc(100%+8px)] md:right-0 md:bottom-auto md:z-30 md:w-[296px] md:origin-top-right md:animate-[launcher-in_260ms_cubic-bezier(.2,.8,.2,1)_both] md:rounded-2xl md:p-2.5`
              : "absolute top-[calc(100%+8px)] right-0 z-30 w-[min(296px,calc(100vw-32px))] origin-top-right animate-[launcher-in_260ms_cubic-bezier(.2,.8,.2,1)_both] rounded-2xl p-2.5"
          } ${props.dots ? "" : "border border-[#eceef3]"} bg-white shadow-[0_24px_60px_-20px_rgba(31,39,51,0.35)] motion-reduce:animate-none`}
          // On a phone: after sliding up it follows the finger down; let go far enough and it closes.
          onAnimationEnd={(event) => {
            if (sheet && event.target === event.currentTarget && phase === "in") setPhase("open");
          }}
          style={
            sheet && phase !== "in"
              ? {
                  transform: phase === "out" ? "translateY(100%)" : `translateY(${drag}px)`,
                  transition: dragging ? "none" : "transform 240ms cubic-bezier(.2,.8,.2,1)",
                }
              : undefined
          }
          onTouchStart={(event) => {
            if (!sheet || phase !== "open") return;
            // Only from the top of the list: a list scrolled down scrolls first.
            if ((list.current?.scrollTop ?? 0) > 0 && list.current?.contains(event.target as Node)) return;
            startY.current = event.touches[0]?.clientY ?? null;
            setDragging(true);
          }}
          onTouchMove={(event) => {
            if (startY.current === null) return;
            setDrag(Math.max(0, (event.touches[0]?.clientY ?? 0) - startY.current));
          }}
          onTouchEnd={() => {
            if (startY.current === null) return;
            startY.current = null;
            setDragging(false);
            if (drag > 80) close();
            else setDrag(0);
          }}
        >
          {props.dots && <span aria-hidden="true" className="mx-auto mb-2 block h-1.5 w-10 rounded-full bg-slate-200 md:hidden" />}
          <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-[#7a8394]">{props.title ?? "All departments"}</p>
          <ul ref={list} className="grid max-h-[min(480px,72vh)] grid-cols-3 gap-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {systems.map((one, i) => (
              <li
                key={one.key}
                className="animate-[launcher-item-in_380ms_cubic-bezier(.2,.8,.2,1)_both] motion-reduce:animate-none"
                style={{ animationDelay: `${120 + i * 45}ms` }}
              >
                <button
                  type="button"
                  onClick={() => {
                    // A system on the way has no sign-in yet: its link goes nowhere.
                    if ("soon" in one && one.soon) return;
                    setOpenMenu(false);
                    props.onPick(one.key);
                  }}
                  aria-current={one.key === props.current ? "page" : undefined}
                  // In the app (dots): no box behind the current system, its name blue instead (Aryan, 1 Dec).
                  className={`flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition-colors ${props.dots ? "hover:bg-slate-100" : `hover:bg-[#f4f5f7] ${one.key === props.current ? "bg-[#fff7f2]" : ""}`}`}
                >
                  <img src={("logo" in one && one.logo) || heroLogo(one.key)} alt="" width={26} height={26} className="size-[26px] object-contain" />
                  <span
                    className={`text-[11px] leading-tight ${
                      props.dots ? (one.key === props.current ? "font-semibold text-[#1d9fda]" : "text-slate-700") : "text-[#3c4452]"
                    }`}
                  >
                    {one.label}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setOpenMenu(false);
              props.onPick(null);
            }}
            className={`mt-2 w-full rounded-xl px-2 pt-2.5 pb-1 text-[12px] font-medium transition-colors ${props.dots ? "text-slate-600 hover:text-slate-900" : "border-t border-[#f0f1f4] text-[#5b6472] hover:text-[#c2410c]"}`}
          >
            {props.homeLabel ?? "Back to the home page"}
          </button>
        </div>
      )}
    </div>
  );
}
