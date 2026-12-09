// The systems' pages (Aryan, 7 Dec): /systems lists every system in its three groups, /systems/<key> is
// one, before its sign-in. Each page: a title over a picture of the system (its real menu, no data),
// who uses it, what it's for (one paragraph), what you can do, a day in it, the systems it works with,
// the solutions that use it and the closing banner. Words: systems-data.ts. The look is the Solutions
// pages' (solutions.tsx), so the website reads as one.

import { ArrowRight, Asterisk, Check, Clock, LogIn, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { ALL_SYSTEMS, type Workspace } from "../workspaces";
import { heroLogo } from "./hero-logos";
import { BUTTON, BUTTON_PLAIN, Closing, H2, LEAD, SECTION, SolutionCard, wrap } from "./solutions";
import { SOLUTIONS } from "./solutions-data";
import { type SystemPage, systemLink, systemPage } from "./systems-data";
import { GuideCard } from "./help";
import { guidesFor } from "./help-data";

type Group = NonNullable<Workspace["group"]>;

const GROUPS: { id: Group; label: string; note: string }[] = [
  { id: "selling", label: "Selling", note: "Field, teams and the online desk" },
  { id: "operations", label: "Operations", note: "Approvals, money, stock and delivery" },
  { id: "office", label: "Office", note: "People, compliance and the company" },
];

/** Each group's colours, as the Solutions pages' tints. */
const TINT: Record<Group, { soft: string; strong: string }> = {
  selling: { soft: "#fff1e8", strong: "#f36b21" },
  operations: { soft: "#eaf2ff", strong: "#2563eb" },
  office: { soft: "#f3ecff", strong: "#7c3aed" },
};

const tintOf = (system: Workspace) => TINT[system.group ?? "office"];
const byKey = (key: string) => ALL_SYSTEMS.find((one) => one.key === key);

/** A picture of the system: a window with its own menu down the side and a blank screen beside it.
 *  Only the real menu is shown, no made-up figures. */
function Window({ system, page }: { system: Workspace; page: SystemPage }) {
  const tint = tintOf(system);
  return (
    <div className="relative mx-auto mt-14 max-w-[1040px]">
      <div aria-hidden="true" className="absolute inset-x-[-4%] top-[8%] bottom-[-6%] rounded-[40px]" style={{ background: tint.soft }} />
      <figure className="relative overflow-hidden rounded-[20px] border border-[#e6e8ec] bg-white text-left shadow-[0_30px_80px_-30px_rgba(20,30,50,0.35)]">
        <div className="flex items-center gap-2 border-b border-[#eef0f3] px-5 py-3">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-3 flex items-center gap-2 text-[13px] font-medium text-[#5f6672]">
            <img src="/brand/bishnoi-one-mark.png" alt="" className="size-4" /> Bishnoi One
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,210px)_minmax(0,1fr)] max-sm:grid-cols-1">
          <nav aria-label={`${system.label} menu`} className="border-r border-[#eef0f3] bg-[#fafbfc] p-4 max-sm:hidden">
            <p className="flex items-center gap-2 px-2 pb-3 text-[14px] font-semibold text-[#16181d]">
              <img src={heroLogo(system.key)} alt="" className="size-5 object-contain" /> {system.label}
            </p>
            <ul className="grid gap-0.5">
              {page.menu.map((item, i) => (
                <li
                  key={item}
                  className={`truncate rounded-lg px-2.5 py-1.5 text-[13px] ${i === 0 ? "font-semibold" : "text-[#5f6672]"}`}
                  style={i === 0 ? { background: tint.soft, color: tint.strong } : undefined}
                >
                  {item}
                </li>
              ))}
            </ul>
          </nav>
          <div className="p-[clamp(1rem,3vw,2rem)]">
            <p className="text-[18px] font-semibold tracking-[-0.01em] text-[#16181d]">{page.menu[0]}</p>
            <div aria-hidden="true" className="mt-5 grid gap-2.5">
              {[92, 78, 86, 64, 72].map((width, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl bg-[#f7f8fa] px-4 py-3.5">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: tint.strong, opacity: 1 - i * 0.15 }} />
                  <span className="h-2.5 rounded-full bg-[#e3e5e8]" style={{ width: `${width - 30}%` }} />
                  <span className="ml-auto h-6 w-20 rounded-md" style={{ background: tint.soft }} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </figure>
      <p className="relative mt-4 text-center text-[12px] text-[#8a909a]">
        {page.signInAt ? `The ${system.label} screens, inside ${byKey(page.signInAt)?.label ?? "another system"} for now.` : `The ${system.label} menu, as it opens.`}
      </p>
    </div>
  );
}

/** The photo hero's colours (MedReps, Aryan 7 Dec): a true blue (not navy), yellow and red. The
 *  headline keeps a deep navy. */
const NAVY = "#1d2b4f";
const BLUE = "#2563eb";
const YELLOW = "#ffd966";
const RED = "#ff5f5f";

/** The photo hero's buttons (Aryan, 7 Dec): smaller, flat (no shadow), rounded corners, no icon. */
const HERO_BUTTON =
  "inline-flex items-center rounded-lg bg-[#f36b21] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-[#e05a12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]";
const HERO_BUTTON_PLAIN =
  "inline-flex items-center rounded-lg border border-[#d9dce1] bg-white px-5 py-2.5 text-[14px] font-semibold text-[#1f2733] transition hover:border-[#1f2733] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]";

/** A small round badge between the headline's words: a yellow spark or a blue check. */
function Badge({ kind }: { kind: string }) {
  const spark = kind === "spark";
  return (
    <span
      aria-hidden="true"
      className="mx-[0.06em] inline-grid size-[0.6em] translate-y-[-0.06em] place-items-center rounded-full align-middle"
      style={{ background: spark ? YELLOW : "#dbe7ff", color: spark ? NAVY : "#2563eb" }}
    >
      {spark ? <Asterisk className="size-[0.42em]" strokeWidth={3} /> : <Check className="size-[0.4em]" strokeWidth={3.5} />}
    </span>
  );
}

/** The photo hero: a large left-aligned headline with badges between its words, the intro and the
 *  way in, then a row of three shapes (a blue and a yellow half circle, both rounded on the left, and a red circle)
 *  leading into the photo in a long pill. On a phone the shapes give way to the photo alone. */
function PhotoHero({
  photo,
  intro,
  logo,
  actions,
}: {
  photo: NonNullable<SystemPage["photo"]>;
  intro: string;
  /** The system's logo, set before the headline's first word. */
  logo: string;
  actions: React.ReactNode;
}) {
  const words = photo.lines.map((line) => line.filter((part) => part !== "spark" && part !== "check").join(" ")).join(" ");
  return (
    <section className={`${wrap} pt-[clamp(0.75rem,2vw,1.5rem)]`}>
      {/* The headline on the left; the intro and the way in on its right, at the foot of the headline.
          No breadcrumb (Aryan, 7 Dec): the system's logo opens the headline instead, and the section
          sits higher so more of the shapes and the photo show. */}
      <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <h1
        aria-label={words}
        className="text-[clamp(2.1rem,4.4vw,3.75rem)] leading-[1.1] font-medium tracking-[-0.04em]"
        style={{ color: NAVY }}
      >
        {photo.lines.map((line, i) => (
          <span key={i} aria-hidden="true" className="block">
            {i === 0 && <img src={logo} alt="" className="mr-[0.22em] inline-block size-[0.9em] translate-y-[-0.08em] object-contain align-middle" />}
            {line.map((part, j) => (
              <span key={j}>
                {j > 0 && " "}
                {part === "spark" || part === "check" ? <Badge kind={part} /> : part}
              </span>
            ))}
          </span>
        ))}
      </h1>
      <div className="pb-2">
        <p className="text-[16px] leading-[1.65] text-[#5f6672]">{intro}</p>
        <div className="mt-5 flex flex-wrap gap-2.5">{actions}</div>
      </div>
      </div>
      {/* The example's proportions: all four the same height, the half circles half as wide as the
          circle, the photo a pill about two and a half times as wide as it is tall, thin gaps. Both
          half circles are rounded on the left and flat on the right, as in the example. */}
      <div className="mt-8 grid aspect-[510/115] grid-cols-[55fr_55fr_115fr_285fr] gap-x-[0.5%] max-sm:aspect-[5/2] max-sm:grid-cols-1">
        <span aria-hidden="true" className="rounded-l-full max-sm:hidden" style={{ background: BLUE }} />
        <span aria-hidden="true" className="rounded-l-full max-sm:hidden" style={{ background: YELLOW }} />
        <span aria-hidden="true" className="rounded-full max-sm:hidden" style={{ background: RED }} />
        {/* The photo fills its pill without setting the row's height, so the proportions hold. */}
        <span className="relative min-w-0 overflow-hidden rounded-full">
          <img
            src={photo.src}
            alt={photo.alt}
            width={1400}
            height={933}
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover object-[55%_30%]"
          />
        </span>
      </div>
    </section>
  );
}

/** Words between ** are bold. */
function Bolded({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, i) =>
        i % 2 ? (
          <strong key={i} className="font-semibold text-[#16181d]">
            {part}
          </strong>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** The summary under the photo hero, on white: the system's topics as tags on the left; on the right
 *  its name in a badge and one statement. (No facts, line or second logo: Aryan, 7 Dec.) */
function Snapshot({ system, snapshot }: { system: Workspace; snapshot: NonNullable<SystemPage["snapshot"]> }) {
  return (
    <section aria-label={`${system.label} at a glance`} className={`${wrap} pt-[clamp(3.5rem,7vw,5.5rem)]`}>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <ul className="flex flex-wrap content-start gap-3">
          {snapshot.tags.map((tag) => (
            <li key={tag} className="rounded-lg bg-[#f1f2f4] px-4 py-2 text-[16px] text-[#1f2733]">
              {tag}
            </li>
          ))}
        </ul>
        <div>
          <span className="inline-flex items-center gap-2.5 rounded-xl bg-[#f4f5f7] px-4 py-3 text-[16px] font-semibold text-[#16181d]">
            <img src={heroLogo(system.key)} alt="" className="size-7 object-contain" /> {system.label}
          </span>
          <p className="mt-8 text-[clamp(1.25rem,1.05rem+0.7vw,1.6rem)] leading-[1.4] tracking-[-0.01em] text-[#3d4450]">
            <Bolded text={snapshot.statement} />
          </p>
        </div>
      </div>
    </section>
  );
}

/** Two speech bubbles, filled: an orange one behind, a blue one in front with three dots. */
function ConversationIcon() {
  return (
    <svg viewBox="0 0 64 52" width="52" height="42" aria-hidden="true">
      <path d="M4 18C4 9.7 10.7 3 19 3h6c8.3 0 15 6.7 15 15s-6.7 15-15 15h-7l-9 7 1.6-8.4C6.6 28.9 4 23.8 4 18Z" fill="#f36b21" />
      <path d="M60 28c0-8.3-6.7-15-15-15h-6c-8.3 0-15 6.7-15 15s6.7 15 15 15h7l9 7-1.6-8.4C57.4 38.9 60 33.8 60 28Z" fill="#2563eb" />
      <circle cx="35" cy="28" r="2.6" fill="#fff" />
      <circle cx="42" cy="28" r="2.6" fill="#fff" />
      <circle cx="49" cy="28" r="2.6" fill="#fff" />
    </svg>
  );
}

/** A grey card (the icon, a statement and a line under it) beside a photo with the same corners. */
function Story({ story }: { story: NonNullable<SystemPage["story"]> }) {
  return (
    <section aria-label="On the phone" className={`${wrap} pt-[clamp(3rem,6vw,4.5rem)]`}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
        {/* Kept low (Aryan, 7 Dec: "too large"): about a third as tall as it is wide, as the example. */}
        <div className="flex flex-col justify-center rounded-[28px] bg-[#f2f2f2] px-[clamp(1.5rem,4vw,3.5rem)] py-[clamp(1.75rem,3.5vw,2.75rem)]">
          <ConversationIcon />
          <h2 className="mt-6 max-w-[28ch] text-[clamp(1.4rem,1.05rem+1vw,1.95rem)] leading-[1.2] font-normal tracking-[-0.02em] text-[#16181d]">
            {story.heading}
          </h2>
          <p className="mt-4 max-w-[52ch] text-[15.5px] leading-[1.8] text-[#3d4450]">{story.sub}</p>
        </div>
        <div className="relative min-h-[240px] overflow-hidden rounded-[28px]">
          <img src={story.src} alt={story.alt} width={1200} height={800} loading="lazy" className="absolute inset-0 size-full object-cover object-[70%_50%]" />
        </div>
      </div>
    </section>
  );
}

/** The moving 3D picture in the bento's tall card (Aryan, 7 Dec, from his example): a white folded map
 *  with a blue route over it, joined by round beads, a location pin and a speech bubble in the MedReps
 *  logo's gradient. Drawn as vectors, so it stays sharp at any size; it floats gently, the pin bobs
 *  and light runs along the route. It stands still for people who ask for less motion. */
function MapScene() {
  const logo = (id: string, x1 = "0", y1 = "0", x2 = "1", y2 = "1") => (
    <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      <stop offset="0" stopColor="#0ea5e9" />
      <stop offset="0.3" stopColor="#3b5bfd" />
      <stop offset="0.55" stopColor="#a020f0" />
      <stop offset="0.78" stopColor="#f43f5e" />
      <stop offset="1" stopColor="#fb923c" />
    </linearGradient>
  );
  const bead = (x: number, y: number, r: number, id: string) => (
    <g>
      <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
      <ellipse cx={x - r * 0.32} cy={y - r * 0.38} rx={r * 0.34} ry={r * 0.24} fill="#fff" opacity="0.7" />
    </g>
  );
  const route = "M228 330 C150 306 112 268 150 248 C186 230 238 266 274 258 C306 251 336 232 314 196";
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-[390px]">
      <style>{`
        @keyframes mr-float { 0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-10px) rotate(-1.5deg); } }
        @keyframes mr-pin { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-9px); } }
        @keyframes mr-run { to { stroke-dashoffset: -220; } }
        @keyframes mr-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
        @media (prefers-reduced-motion: reduce) { .mr-move { animation: none !important; } }
      `}</style>
      <svg viewBox="30 86 390 300" className="h-auto w-full overflow-visible">
        <defs>
          {logo("mr-pin-fill", "0.1", "0", "0.9", "1")}
          {logo("mr-bubble-fill", "0", "0.2", "1", "0.8")}
          <linearGradient id="mr-pin-side" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1e3a8a" />
            <stop offset="1" stopColor="#9a3412" />
          </linearGradient>
          <linearGradient id="mr-panel-light" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#f3f6fa" />
          </linearGradient>
          <linearGradient id="mr-panel-mid" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#eef2f7" />
            <stop offset="1" stopColor="#dde4ee" />
          </linearGradient>
          <linearGradient id="mr-panel-dark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e2e8f1" />
            <stop offset="1" stopColor="#cfd8e5" />
          </linearGradient>
          <linearGradient id="mr-route" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#1d4ed8" />
            <stop offset="1" stopColor="#3b82f6" />
          </linearGradient>
          <radialGradient id="mr-bead" cx="0.38" cy="0.35" r="0.75">
            <stop offset="0" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#1d4ed8" />
          </radialGradient>
          <radialGradient id="mr-bead-end" cx="0.38" cy="0.35" r="0.75">
            <stop offset="0" stopColor="#3b82f6" />
            <stop offset="1" stopColor="#1e3a8a" />
          </radialGradient>
          <filter id="mr-soft" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#1e3a8a" floodOpacity="0.18" />
          </filter>
          <mask id="mr-pin-hole">
            <rect x="0" y="0" width="420" height="420" fill="#fff" />
            <circle cx="270" cy="148" r="15" fill="#000" />
          </mask>
        </defs>

        <g className="mr-move" style={{ animation: "mr-float 7s ease-in-out infinite", transformOrigin: "220px 240px" }}>
          {/* The folded map: three white panels folded like an accordion, tilted. */}
          <g transform="rotate(-16 240 240)" filter="url(#mr-soft)">
            <polygon points="116,166 202,190 202,342 116,318" fill="url(#mr-panel-mid)" />
            <polygon points="202,190 288,156 288,308 202,342" fill="url(#mr-panel-light)" />
            <polygon points="288,156 372,180 372,332 288,308" fill="url(#mr-panel-dark)" />
            <polyline points="116,166 202,190 288,156 372,180" fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.9" />
            <line x1="202" y1="190" x2="202" y2="342" stroke="#c7d2e2" strokeWidth="1" />
            <line x1="288" y1="156" x2="288" y2="308" stroke="#ffffff" strokeWidth="1.5" />
          </g>

          {/* The speech bubble, with depth behind it. */}
          <g transform="translate(5 6)">
            <path d="M84 166 H148 A30 30 0 0 1 148 226 H146 L158 246 L134 226 H84 A30 30 0 0 1 84 166 Z" fill="#1e3a8a" opacity="0.55" />
          </g>
          <path d="M84 166 H148 A30 30 0 0 1 148 226 H146 L158 246 L134 226 H84 A30 30 0 0 1 84 166 Z" fill="url(#mr-bubble-fill)" />
          <ellipse cx="96" cy="176" rx="22" ry="6" fill="#fff" opacity="0.28" />
          {[88, 116, 144].map((x) => (
            <circle key={x} cx={x} cy="196" r="7.5" fill="#f4f6fb" />
          ))}

          {/* The route: a blue tube with light running along it and round beads at its joints. */}
          <path d={route} fill="none" stroke="#1e3a8a" strokeWidth="11" strokeLinecap="round" opacity="0.25" transform="translate(2 4)" />
          <path d={route} fill="none" stroke="url(#mr-route)" strokeWidth="10" strokeLinecap="round" />
          <path
            className="mr-move"
            d={route}
            fill="none"
            stroke="#bfdbfe"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="26 84"
            style={{ animation: "mr-run 3.2s linear infinite" }}
            transform="translate(-1 -2)"
          />
          {bead(150, 248, 11, "mr-bead")}
          {bead(274, 258, 11, "mr-bead")}
          {bead(228, 330, 12, "mr-bead-end")}
          {bead(314, 196, 12, "mr-bead-end")}

          {/* The location pin, in the logo's gradient, with depth and a hole through it. */}
          <g className="mr-move" style={{ animation: "mr-pin 3.6s ease-in-out infinite" }}>
            <g mask="url(#mr-pin-hole)">
              <path d="M276 232 C261 209 238 189 238 154 A38 38 0 1 1 314 154 C314 189 291 209 276 232 Z" fill="url(#mr-pin-side)" opacity="0.7" />
              <path d="M270 228 C255 205 232 185 232 150 A38 38 0 1 1 308 150 C308 185 285 205 270 228 Z" fill="url(#mr-pin-fill)" />
            </g>
            <circle cx="270" cy="148" r="15" fill="none" stroke="#1e3a8a" strokeWidth="3" opacity="0.35" />
            <ellipse cx="252" cy="126" rx="10" ry="16" transform="rotate(35 252 126)" fill="#fff" opacity="0.35" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/** Words between ** in the MedReps logo's own gradient: sky blue, blue, violet, pink, orange
 *  (Aryan, 7 Dec). */
function Accented({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, i) =>
        i % 2 ? (
          <span
            key={i}
            className="bg-clip-text text-transparent"
            style={{ backgroundImage: "linear-gradient(90deg, #0ea5e9 0%, #3b5bfd 30%, #a020f0 55%, #f43f5e 78%, #fb923c 100%)" }}
          >
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** A grid of four grey cards, as Aryan's example: a person standing on two arcs, the logo on a dashed
 *  grid, a quote ringed by people's initials over an arc, and a tall card with a heading over the
 *  moving 3D picture. The initials stand in for real faces for now. */
function Bento({ system, bento }: { system: Workspace; bento: NonNullable<SystemPage["bento"]> }) {
  // Light blue cards (Aryan, 7 Dec), the arcs and disc a shade deeper so they still show.
  const card = "relative overflow-hidden rounded-[28px] bg-[#eaf2ff]";
  // The initials sit out at the card's edges, clear of the quote in the middle (Aryan, 7 Dec).
  const spots = [
    { top: "9%", left: "13%", bg: "#2563eb" },
    { top: "9%", right: "11%", bg: "#f36b21" },
    { top: "52%", left: "4%", bg: "#16a34a" },
    { top: "38%", right: "4%", bg: "#a25ddc" },
    { bottom: "7%", left: "17%", bg: "#e11d48" },
  ];
  // Room above for her head, which rises over the first card (Aryan, 7 Dec).
  return (
    <section aria-label={`${system.label} in pictures`} className={`${wrap} pt-[clamp(5.5rem,10vw,8rem)]`}>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1.15fr] lg:grid-rows-[300px_320px]">
        {/* A person standing on three wide arcs, one inside the other; her head rises above the
            card's top edge, as in Aryan's example (7 Dec). The arcs are clipped to the card, she isn't. */}
        <div className="relative min-h-[300px] rounded-[28px] max-md:mt-10">
          <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-[28px] bg-[#eaf2ff]">
            {[
              { top: "20%", width: "140%", fill: "#cfdffd" },
              { top: "40%", width: "122%", fill: "#9fbcf8" },
              { top: "58%", width: "106%", fill: "linear-gradient(180deg, #5b8def 0%, #2563eb 45%)" },
            ].map((layer) => (
              <span
                key={layer.top}
                className="absolute left-1/2 aspect-square -translate-x-1/2 rounded-full"
                style={{ top: layer.top, width: layer.width, background: layer.fill }}
              />
            ))}
          </div>
          <img
            src={bento.photo}
            alt={bento.alt}
            width={525}
            height={900}
            loading="lazy"
            className="absolute bottom-0 left-1/2 h-[118%] w-auto max-w-none -translate-x-1/2 rounded-b-[28px] object-contain object-bottom"
          />
        </div>

        {/* The logo on a dashed grid. */}
        <div className={`${card} grid min-h-[300px] place-items-center`}>
          {["calc(50% - 44px)", "50%", "calc(50% + 44px)"].map((at) => (
            <span key={`v${at}`} aria-hidden="true" className="absolute inset-y-0 border-l border-dashed border-[#b8c9ec]" style={{ left: at }} />
          ))}
          {["calc(50% - 44px)", "50%", "calc(50% + 44px)"].map((at) => (
            <span key={`h${at}`} aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-[#b8c9ec]" style={{ top: at }} />
          ))}
          <span className="relative grid size-[132px] place-items-center rounded-[34px] border border-dashed border-[#9fb6e6]">
            <span className="grid size-[108px] place-items-center rounded-[26px] bg-white shadow-[0_18px_40px_-20px_rgba(20,30,60,0.45)]">
              <img src={heroLogo(system.key)} alt={system.label} className="size-16 object-contain" />
            </span>
          </span>
        </div>

        {/* A tall card: the heading over the moving 3D picture. */}
        <div className={`${card} flex flex-col items-center px-6 pt-10 md:col-span-2 lg:col-span-1 lg:row-span-2`}>
          <h2 className="max-w-[16ch] text-center text-[clamp(1.3rem,1.02rem+0.8vw,1.7rem)] leading-[1.25] font-medium tracking-[-0.02em] text-[#16181d]">
            <Accented text={bento.heading} />
          </h2>
          {/* Centred in the room under the heading (Aryan, 7 Dec: no empty middle). */}
          <div className="my-auto w-full py-6">
            <MapScene />
          </div>
        </div>

        {/* A quote ringed by initials, over an arc. */}
        <figure className={`${card} flex min-h-[320px] items-center justify-center px-8 md:col-span-2`}>
          <span
            aria-hidden="true"
            className="absolute top-[76%] left-1/2 aspect-square w-[92%] -translate-x-1/2 rounded-full"
            style={{ background: "linear-gradient(180deg, #7aa2f7 0%, #2563eb 12%)" }}
          />
          <span aria-hidden="true" className="absolute top-7 left-9 font-serif text-[54px] leading-none text-[#16181d]">
            {"\u201c"}
          </span>
          <span aria-hidden="true" className="absolute right-9 bottom-8 font-serif text-[54px] leading-none text-[#16181d]">
            {"\u201d"}
          </span>
          {bento.initials.map((initials, i) => {
            const { bg, ...at } = spots[i % spots.length]!;
            return (
              <span
                key={initials}
                aria-hidden="true"
                className="mr-move absolute grid size-[56px] place-items-center rounded-full text-[17px] font-semibold text-white max-md:hidden"
                style={{ ...at, background: bg, animation: `mr-bob 5s ease-in-out ${-i * 0.9}s infinite` }}
              >
                {initials}
              </span>
            );
          })}
          <blockquote className="relative max-w-[14ch] text-center text-[clamp(1.9rem,1.3rem+2vw,3rem)] leading-[1.2] font-normal tracking-[-0.02em] text-[#16181d]">
            {bento.quote}
          </blockquote>
        </figure>
      </div>
    </section>
  );
}

/** A system as a card: its logo, name, line and a link to its page. */
function SystemCard({ system }: { system: Workspace }) {
  return (
    <Link
      to={systemLink(system.key)}
      className="group flex flex-col justify-between gap-6 rounded-[24px] border border-[#eceef1] bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-[0_20px_50px_-25px_rgba(20,30,50,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21]"
    >
      <span>
        <img src={heroLogo(system.key)} alt="" width={44} height={44} className="size-11 object-contain" />
        <span className="mt-4 flex items-center gap-2 text-[19px] font-semibold tracking-[-0.02em] text-[#16181d]">
          {system.label}
          {system.soon && <span className="rounded-full bg-[#f1f2f4] px-2 py-0.5 text-[11px] font-semibold text-[#5f6672]">Coming soon</span>}
        </span>
        <span className="mt-1 block text-[14.5px] text-[#5f6672]">{system.about}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#c2410c]">
        Learn more <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
      </span>
    </Link>
  );
}

/** /systems: every system, in its three groups. */
export function SystemsIndex() {
  return (
    <div className="text-[#1f2733]">
      <section className={`${wrap} pt-[clamp(3rem,8vw,6rem)] text-center`}>
        <span className="inline-flex rounded-full bg-[#fff1e8] px-4 py-1.5 text-[13px] font-semibold text-[#c2410c]">Systems</span>
        <h1 className="mx-auto mt-6 max-w-[16ch] text-[clamp(2.6rem,6vw,4.6rem)] leading-[1.02] font-medium tracking-[-0.045em] text-[#16181d]">
          A system for <span className="text-[#f36b21]">every desk</span>
        </h1>
        <p className={`mx-auto mt-6 max-w-[58ch] ${LEAD}`}>
          Each desk has its own system, built around its own work, and every one of them works on the same records. Pick
          one to see what it does, who uses it and how it connects to the rest.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          {GROUPS.map((group) => (
            <a
              key={group.id}
              href={`#group-${group.id}`}
              className="rounded-full border border-[#e3e5e8] bg-white px-4 py-2 text-[14px] font-medium text-[#1f2733] transition hover:border-[#f36b21] hover:text-[#c2410c]"
            >
              {group.label}
            </a>
          ))}
        </div>
      </section>

      {GROUPS.map((group) => (
        <section key={group.id} id={`group-${group.id}`} aria-labelledby={`group-${group.id}-title`} className={`${wrap} scroll-mt-24 ${SECTION}`}>
          <h2 id={`group-${group.id}-title`} className="text-[clamp(1.5rem,2.6vw,2rem)] font-medium tracking-[-0.03em] text-[#16181d]">
            {group.label}
          </h2>
          <p className="text-[15px] text-[#5f6672]">{group.note}</p>
          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ALL_SYSTEMS.filter((one) => one.group === group.id).map((one) => (
              <SystemCard key={one.key} system={one} />
            ))}
          </div>
        </section>
      ))}

      <Closing />
    </div>
  );
}

/** /systems/<key>: one system. */
export function SystemPageView({ system }: { system: Workspace }) {
  const page = systemPage(system.key);
  const tint = tintOf(system);
  const group = GROUPS.find((one) => one.id === system.group);
  const signInKey = page?.signInAt ?? system.key;
  const signInLabel = byKey(signInKey)?.label ?? system.label;
  const canSignIn = !system.soon || Boolean(page?.signInAt);
  const solutions = SOLUTIONS.filter((one) => one.systems.includes(system.key));
  const others = ALL_SYSTEMS.filter((one) => one.group === system.group && one.key !== system.key);

  return (
    <div className="text-[#1f2733]">
      {page?.photo ? (
        <>
          <PhotoHero
            photo={page.photo}
            intro={page.intro}
            logo={heroLogo(system.key)}
            actions={
              <>
                {canSignIn && (
                  <Link to={`/login/${signInKey}`} className={HERO_BUTTON}>
                    Sign in to {signInLabel}
                  </Link>
                )}
                <Link to="/systems" className={HERO_BUTTON_PLAIN}>
                  All systems
                </Link>
              </>
            }
          />
          {page.snapshot && <Snapshot system={system} snapshot={page.snapshot} />}
          {page.story && <Story story={page.story} />}
          {page.bento && <Bento system={system} bento={page.bento} />}
          {page.menu.length > 0 && (
            <section aria-labelledby="inside-title" className={`${wrap} ${SECTION} text-center`}>
              <h2 id="inside-title" className={H2}>
                Inside {system.label}
              </h2>
              <Window system={system} page={page} />
            </section>
          )}
        </>
      ) : (
      /* The top: the system's logo and name, what it is, the way in and a picture of it. */
      <section className={`${wrap} pt-[clamp(2.5rem,7vw,5rem)] text-center`}>
        <nav aria-label="Breadcrumb" className="text-[13px] text-[#8a909a]">
          <Link to="/systems" className="hover:text-[#c2410c]">
            Systems
          </Link>
          <span aria-hidden="true" className="mx-2">
            /
          </span>
          <span>{group?.label}</span>
        </nav>
        <img src={heroLogo(system.key)} alt="" width={72} height={72} className="mx-auto mt-6 size-[72px] object-contain" />
        {system.soon && (
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#f1f2f4] px-3.5 py-1 text-[13px] font-semibold text-[#5f6672]">
            <Clock className="size-3.5" aria-hidden="true" /> Coming soon
          </span>
        )}
        <h1 className="mx-auto mt-5 max-w-[18ch] text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.03] font-medium tracking-[-0.045em] text-[#16181d]">
          {system.label}: <span style={{ color: tint.strong }}>{page?.tagline ?? system.about}</span>
        </h1>
        {page && <p className={`mx-auto mt-6 max-w-[62ch] ${LEAD}`}>{page.intro}</p>}
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          {canSignIn && (
            <Link to={`/login/${signInKey}`} className={BUTTON}>
              <LogIn className="size-4" aria-hidden="true" /> Sign in to {signInLabel}
            </Link>
          )}
          <Link to="/systems" className={BUTTON_PLAIN}>
            All systems
          </Link>
        </div>
        {page && page.menu.length > 0 && <Window system={system} page={page} />}
      </section>
      )}

      {page && (
        <>
          {/* Who uses it. */}
          <section aria-label="Who uses it" className={`${wrap} ${SECTION}`}>
            <div className="mx-auto flex max-w-[760px] items-center gap-4 rounded-[20px] border border-[#eceef1] bg-white p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: tint.soft, color: tint.strong }}>
                <UserRound className="size-5" aria-hidden="true" />
              </span>
              <p className="text-[15.5px] text-[#3d4450]">
                <span className="font-semibold text-[#16181d]">Who uses it: </span>
                {page.who}
              </p>
            </div>
          </section>

          {/* What it's for: one full paragraph. */}
          <section aria-labelledby="overview-title" className={`${wrap} ${SECTION}`}>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
              <div>
                <p className="text-[13px] font-semibold tracking-[0.08em] uppercase" style={{ color: tint.strong }}>
                  What it's for
                </p>
                <h2 id="overview-title" className={`mt-3 ${H2}`}>
                  {page.overview.heading}
                </h2>
              </div>
              <p className="text-[clamp(1.05rem,0.95rem+0.35vw,1.25rem)] leading-[1.75] text-[#3d4450] lg:pt-9">{page.overview.text}</p>
            </div>
          </section>

          {/* What you can do in it. */}
          {page.can.length > 0 && (
            <section aria-labelledby="can-title" className={`${wrap} ${SECTION}`}>
              <div className="text-center">
                <h2 id="can-title" className={H2}>
                  What you can do in <span style={{ color: tint.strong }}>{system.label}</span>
                </h2>
              </div>
              <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {page.can.map((item) => (
                  <li key={item.head} className="rounded-[20px] border border-[#eceef1] bg-white p-6">
                    <span className="grid size-10 place-items-center rounded-xl" style={{ background: tint.soft, color: tint.strong }}>
                      <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-[#16181d]">{item.head}</h3>
                    <p className="mt-2 text-[15px] leading-[1.6] text-[#5f6672]">{item.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* A day in it. */}
          {page.day.length > 0 && (
            <section aria-labelledby="day-title" className={SECTION}>
              <div className="bg-[#f7f8fa] py-[clamp(3.5rem,8vw,6rem)]">
                <div className={wrap}>
                  <div className="text-center">
                    <h2 id="day-title" className={H2}>
                      A day in {system.label}
                    </h2>
                  </div>
                  <ol className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    <span aria-hidden="true" className="absolute top-6 right-[12%] left-[12%] hidden h-0.5 bg-[#e3e5e8] lg:block" />
                    {page.day.map((step, n) => (
                      <li key={step.head} className="relative text-center">
                        <span
                          className="relative mx-auto grid size-12 place-items-center rounded-full text-[16px] font-semibold text-white ring-8 ring-[#f7f8fa]"
                          style={{ background: tint.strong }}
                        >
                          {n + 1}
                        </span>
                        <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.01em] text-[#16181d]">{step.head}</h3>
                        <p className="mx-auto mt-2 max-w-[28ch] text-[15px] leading-[1.6] text-[#5f6672]">{step.text}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </section>
          )}

          {/* The systems it works with. */}
          {page.works.length > 0 && (
            <section aria-labelledby="works-title" className={`${wrap} ${SECTION}`}>
              <div className="text-center">
                <h2 id="works-title" className={H2}>
                  Works with the rest
                </h2>
                <p className={`mx-auto mt-4 max-w-[52ch] ${LEAD}`}>Every system works on the same records, so work passes from desk to desk without retyping.</p>
              </div>
              <ul className="mt-10 grid gap-4 sm:grid-cols-2">
                {page.works.map((link) => {
                  const other = byKey(link.key);
                  if (!other) return null;
                  return (
                    <li key={link.key}>
                      <Link
                        to={systemLink(other.key)}
                        className="group flex h-full items-center gap-4 rounded-[20px] border border-[#eceef1] bg-white p-5 transition hover:border-[#d9dce1] hover:shadow-[0_16px_40px_-24px_rgba(20,30,50,0.35)]"
                      >
                        <img src={heroLogo(other.key)} alt="" width={40} height={40} className="size-10 shrink-0 object-contain" />
                        <span className="min-w-0">
                          <span className="block text-[16px] font-semibold text-[#16181d]">{other.label}</span>
                          <span className="block text-[14.5px] leading-[1.5] text-[#5f6672]">{link.text}</span>
                        </span>
                        <ArrowRight className="ml-auto size-4 shrink-0 text-[#8a909a] transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Its how-to guides. */}
      {guidesFor(system.key).length > 0 && (
        <section aria-labelledby="guides-title" className={`${wrap} ${SECTION}`}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="guides-title" className={H2}>
              Guides for {system.label}
            </h2>
            <Link to="/help" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#c2410c] hover:underline">
              All guides <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guidesFor(system.key)
              .filter((guide) => guide.group !== "start")
              .slice(0, 6)
              .map((guide) => (
                <GuideCard key={guide.slug} guide={guide} />
              ))}
          </div>
        </section>
      )}

      {/* The solutions that use it. */}
      {solutions.length > 0 && (
        <section aria-labelledby="solutions-title" className={`${wrap} ${SECTION}`}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="solutions-title" className={H2}>
              Solutions that use {system.label}
            </h2>
            <Link to="/solutions" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#c2410c] hover:underline">
              All solutions <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {solutions.slice(0, 6).map((one) => (
              <SolutionCard key={one.slug} one={one} />
            ))}
          </div>
        </section>
      )}

      {/* The others in the same group. */}
      <section aria-labelledby="more-title" className={`${wrap} ${SECTION}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="more-title" className={H2}>
            More in {group?.label}
          </h2>
          <Link to="/systems" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#c2410c] hover:underline">
            All systems <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((one) => (
            <SystemCard key={one.key} system={one} />
          ))}
        </div>
      </section>

      <Closing />
    </div>
  );
}
