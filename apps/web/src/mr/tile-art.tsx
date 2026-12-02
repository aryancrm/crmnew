// The pictures on My day's cards (Aryan, 28 Nov, replacing the flat geometric set of 27 Nov):
// small 3D illustrations, each thing as a solid object lit from the top left (a light face, a
// shaded side, a soft white shine) with a detail or two around it, no shadow. The card shows it
// big, turned to the side and running off its edge (home.tsx Tile).

import { type ReactElement, type ReactNode, useId } from "react";

export type TileArt =
  | "visits"
  | "kols"
  | "kbls"
  | "hospitals"
  | "plan"
  | "orders"
  | "expenses"
  | "leaves"
  | "holidays"
  | "followups"
  | "dayreport"
  | "reports"
  | "kpis";

/** Light to deep pairs for the faces. */
const C = {
  red: ["#ff8a80", "#e53935"],
  redSide: ["#c62828", "#a31f1f"],
  blue: ["#6ab7ff", "#1e7be0"],
  blueSide: ["#1565c0", "#0d4f9e"],
  purple: ["#a39bff", "#6c5ce7"],
  purpleSide: ["#5146c8", "#3f35a8"],
  yellow: ["#ffe27a", "#f5b400"],
  yellowSide: ["#d99a00", "#b37f00"],
  green: ["#6ee7b7", "#10b981"],
  greenSide: ["#059669", "#047857"],
  orange: ["#ffc685", "#fb8c00"],
  orangeSide: ["#e07800", "#b85f00"],
  white: ["#ffffff", "#e6ecf5"],
  whiteSide: ["#cfd8e6", "#b4c0d3"],
} as const;
type Tone = keyof typeof C;

/** An illustration's frame: its gradients (one per tone it uses, named by tone) and its drawing
 *  (no shadow, Aryan 28 Nov). `f(tone)` is the fill for that tone. */
function Art({ tones, children }: { tones: Tone[]; children: (f: (tone: Tone) => string) => ReactNode }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const f = (tone: Tone) => `url(#${id}${tone})`;
  return (
    <svg viewBox="0 0 80 80" aria-hidden="true" className="size-full">
      <defs>
        {tones.map((tone) => (
          <linearGradient key={tone} id={`${id}${tone}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={C[tone][0]} />
            <stop offset="1" stopColor={C[tone][1]} />
          </linearGradient>
        ))}
      </defs>
      {children(f)}
    </svg>
  );
}

/** A soft white shine on a face. */
const Shine = ({ d }: { d: string }) => <path d={d} fill="#fff" opacity=".35" />;

/** A solid box seen a little from above and the right: front, top and right side. */
function Box({ x, y, w, h, d = 10, front, top, side }: { x: number; y: number; w: number; h: number; d?: number; front: string; top: string; side: string }) {
  const up = d * 0.6;
  return (
    <>
      <path d={`M${x} ${y}l${d} ${-up}h${w}l${-d} ${up}z`} fill={top} />
      <path d={`M${x + w} ${y}l${d} ${-up}v${h}l${-d} ${up}z`} fill={side} />
      <rect x={x} y={y} width={w} height={h} fill={front} />
    </>
  );
}

/** Visits: a red map pin with a white centre, standing on its point. */
const Visits = () => (
  <Art tones={["red", "white"]}>
    {(f) => (
      <>
        <path d="M4 62l20-8 18 6 20-8 14 6-18 14-18-6-18 8z" fill="#bfe3ff" />
        <path d="M24 54l-4 16M42 60l-6 14M62 52l-4 16" stroke="#8cc8f5" strokeWidth="1.5" />
        <path d="M10 66c8-4 14 0 22-2s12-6 20-4" fill="none" stroke="#1e7be0" strokeWidth="1.6" strokeDasharray="2.5 3" strokeLinecap="round" />
        <path d="M40 70C30 56 18 44 18 30a22 22 0 0 1 44 0c0 14-12 26-22 40z" fill={f("red")} />
        <path d="M40 70c10-14 22-26 22-40a22 22 0 0 0-8-17c4 5 5 10 5 17 0 13-10 25-19 40z" fill="#000" opacity=".12" />
        <circle cx="40" cy="30" r="9" fill={f("white")} />
        <Shine d="M24 26c1-8 7-14 15-15-6 3-10 8-11 15z" />
      </>
    )}
  </Art>
);

/** KOLs (doctors), redrawn 28 Nov: a doctor's ID badge standing up, its clip on top, and a
 *  stethoscope lying in front of it. */
const Kols = () => (
  <Art tones={["white", "whiteSide", "blue", "red"]}>
    {(f) => (
      <>
        <Box x={10} y={16} w={36} h={50} d={7} front={f("white")} top="#f4f7fb" side={f("whiteSide")} />
        <rect x="21" y="9" width="14" height="10" rx="3" fill="#475569" />
        <rect x="10" y="16" width="36" height="9" fill={f("blue")} />
        <circle cx="28" cy="38" r="9" fill={f("blue")} />
        <circle cx="28" cy="35" r="3.6" fill="#fff" />
        <path d="M21.5 44a6.5 6.5 0 0 1 13 0z" fill="#fff" />
        <rect x="16" y="51" width="24" height="3.5" rx="1.75" fill="#cbd5e1" />
        <rect x="19" y="58" width="18" height="3" rx="1.5" fill="#dbe3ef" />
        <Shine d="M13 28h12v3H13z" />
        <path d="M50 14v9c0 8 5 12 10 12M70 14v9c0 8-5 12-10 12" fill="none" stroke="#334155" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="50" cy="13" r="2.2" fill="#334155" />
        <circle cx="70" cy="13" r="2.2" fill="#334155" />
        <path d="M60 35c0 10-6 12-4 22" fill="none" stroke={f("red")} strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="57" cy="63" r="8" fill={f("whiteSide")} />
        <circle cx="56" cy="62" r="7.5" fill={f("white")} stroke="#94a3b8" strokeWidth="1.4" />
        <circle cx="56" cy="62" r="3.4" fill={f("blue")} />
      </>
    )}
  </Art>
);

/** KBLs (firms), redrawn 28 Nov: a drugstore, white walls under a green and white awning, a
 *  glass window, a blue door and a green cross sign on the roof. */
const Kbls = () => (
  <Art tones={["white", "whiteSide", "green", "greenSide", "blue"]}>
    {(f) => (
      <>
        <Box x={12} y={36} w={46} h={32} d={12} front={f("white")} top="#eef6f2" side={f("whiteSide")} />
        <path d="M27 28.8v-6M49 28.8v-6" stroke="#475569" strokeWidth="1.8" />
        <rect x="24" y="8" width="28" height="15" rx="3.5" fill={f("green")} />
        <path d="M36 10h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#fff" />
        <path d="M8 38l4-10h46l-4 10z" fill={f("green")} />
        <path d="M58 28l12-7.2-4 10-12 7.2z" fill={f("greenSide")} />
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={`M${15 + i * 11} 28h5l-4 10h-5z`} fill="#fff" opacity=".9" />
        ))}
        <rect x="16" y="44" width="20" height="14" rx="1.5" fill="#bfe3ff" />
        <path d="M19 56l9-10h4l-9 10z" fill="#fff" opacity=".6" />
        <rect x="40" y="44" width="13" height="24" rx="1.5" fill={f("blue")} />
        <circle cx="50" cy="57" r="1.2" fill="#fff" />
      </>
    )}
  </Art>
);

/** Hospitals, redrawn 28 Nov: a tall white tower with blue windows and a red cross sign at its
 *  top, a lower wing beside it, a red canopy over the door. */
const Hospitals = () => (
  <Art tones={["white", "whiteSide", "red", "blue"]}>
    {(f) => (
      <>
        <Box x={6} y={44} w={24} h={24} d={8} front={f("white")} top="#eef2f7" side={f("whiteSide")} />
        <Box x={28} y={20} w={30} h={48} d={13} front={f("white")} top="#f4f7fb" side={f("whiteSide")} />
        <rect x="36" y="24" width="14" height="14" rx="3.5" fill={f("red")} />
        <path d="M41 27h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#fff" transform="translate(0 -1)" />
        {[0, 1, 2].map((r) =>
          [0, 1].map((c) => <rect key={`${r}${c}`} x={32 + c * 13} y={42 + r * 7} width="9" height="4.5" rx="1" fill={f("blue")} />),
        )}
        {[0, 1].map((r) =>
          [0, 1].map((c) => <rect key={`w${r}${c}`} x={10 + c * 9} y={50 + r * 8} width="6" height="5" rx="1" fill={f("blue")} />),
        )}
        {[0, 1, 2].map((r) => (
          <path key={`s${r}`} d={`M61 ${30 + r * 10}l6-3.6v4.5l-6 3.6z`} fill={f("blue")} opacity=".7" />
        ))}
        <rect x="35" y="60" width="16" height="2.8" rx="1.2" fill={f("red")} />
        <rect x="38.5" y="62.8" width="9" height="5.2" fill={f("blue")} />
        <Shine d="M31 22h24v2H31z" />
      </>
    )}
  </Art>
);

/** Tour plan: a thick desk calendar, a red top, and a green tick badge. */
const Plan = () => (
  <Art tones={["white", "whiteSide", "red", "green"]}>
    {(f) => (
      <>
        <Box x={10} y={22} w={44} h={42} d={8} front={f("white")} top={f("red")} side={f("whiteSide")} />
        <rect x="10" y="22" width="44" height="10" fill={f("red")} />
        {[18, 32].map((x) => (
          <rect key={x} x={x} y="16" width="4" height="10" rx="2" fill="#475569" />
        ))}
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={16 + c * 11} y={37 + r * 8} width="7" height="5" rx="1.2" fill="#dbe3ef" />),
        )}
        <path d="M60 8l6 4-20 30-7 3 1-7z" fill="#ffd54f" />
        <path d="M60 8l6 4-2 3-6-4z" fill="#ff8a80" />
        <circle cx="56" cy="56" r="13" fill={f("green")} />
        <path d="M50 56l4.5 4.5 8-8" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <Shine d="M46 52a11 11 0 0 1 8-8c-3 2-5 4-6 8z" />
      </>
    )}
  </Art>
);

/** My orders: a cardboard box, taped shut. */
const Orders = () => (
  <Art tones={["orange", "orangeSide", "yellow"]}>
    {(f) => (
      <>
        <Box x={14} y={34} w={38} h={32} d={16} front={f("orange")} top={f("yellow")} side={f("orangeSide")} />
        <path d="M27 34l16-9.6h6l-16 9.6z" fill="#fff" opacity=".7" />
        <rect x="27" y="34" width="6" height="14" fill="#fff" opacity=".7" />
        <rect x="18" y="56" width="12" height="3" rx="1.5" fill="#fff" opacity=".6" />
        <Box x={30} y={14} w={20} h={14} d={8} front={f("orange")} top={f("yellow")} side={f("orangeSide")} />
        <rect x="37" y="14" width="5" height="14" fill="#fff" opacity=".7" />
      </>
    )}
  </Art>
);

/** Expenses: a stack of gold peso coins. */
const Expenses = () => (
  <Art tones={["yellow", "yellowSide"]}>
    {(f) => (
      <>
        <g transform="rotate(-14 48 30)">
          <rect x="30" y="14" width="44" height="24" rx="3" fill="#86efac" />
          <rect x="34" y="18" width="36" height="16" rx="2" fill="none" stroke="#16a34a" strokeWidth="1.2" />
          <circle cx="52" cy="26" r="5" fill="#16a34a" opacity=".5" />
        </g>
        {[60, 50, 40].map((y) => (
          <g key={y}>
            <path d={`M16 ${y}v6a24 8 0 0 0 48 0v-6z`} fill={f("yellowSide")} />
            <ellipse cx="40" cy={y} rx="24" ry="8" fill={f("yellow")} />
          </g>
        ))}
        <circle cx="40" cy="26" r="15" fill={f("yellowSide")} />
        <circle cx="40" cy="24" r="15" fill={f("yellow")} />
        <text x="40" y="30" textAnchor="middle" fontSize="17" fontWeight="800" fill="#b37f00" fontFamily="system-ui, sans-serif">
          ₱
        </text>
        <Shine d="M29 18a14 14 0 0 1 9-6c-3 2-6 4-7 8z" />
      </>
    )}
  </Art>
);

/** Leaves: a green travel suitcase with a handle and straps. */
const Leaves = () => (
  <Art tones={["green", "greenSide", "white"]}>
    {(f) => (
      <>
        <g transform="rotate(16 60 22)">
          <rect x="46" y="10" width="30" height="16" rx="2.5" fill={f("white")} />
          <path d="M66 10v16" stroke="#cbd5e1" strokeWidth="1.2" strokeDasharray="2 2" />
          <path d="M52 19l8-3 2 1-4 3 4 2-1 1-5-1-3 1z" fill="#1e7be0" />
        </g>
        <path d="M32 26v-6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6" fill="none" stroke="#334155" strokeWidth="3.5" />
        <Box x={14} y={28} w={46} h={38} d={8} front={f("green")} top="#86efc4" side={f("greenSide")} />
        {[26, 46].map((x) => (
          <rect key={x} x={x} y="28" width="4" height="38" fill="#047857" opacity=".55" />
        ))}
        <Shine d="M17 32h40v4H17z" />
        <rect x="34" y="42" width="6" height="6" rx="1.5" fill={f("white")} />
      </>
    )}
  </Art>
);

/** Holidays: a red gift box with a yellow ribbon and bow. */
const Holidays = () => (
  <Art tones={["red", "redSide", "yellow"]}>
    {(f) => (
      <>
        <Box x={14} y={34} w={42} h={32} d={10} front={f("red")} top="#ff9e97" side={f("redSide")} />
        <rect x="31" y="34" width="8" height="32" fill={f("yellow")} />
        <path d="M31 34l10-6h8l-10 6z" fill={f("yellow")} />
        <path d="M40 30c-10-12-20-6-14-1 3 2 9 2 14 1zM40 30c8-13 20-8 14-2-3 3-9 3-14 2z" fill={f("yellow")} />
        <Shine d="M17 37h11v3H17z" />
        <rect x="8" y="14" width="5" height="5" rx="1" fill="#6c5ce7" transform="rotate(20 10 16)" />
        <circle cx="66" cy="14" r="3" fill="#10b981" />
        <path d="M14 28l3-5 3 5z" fill="#fb8c00" />
        <rect x="62" y="26" width="6" height="3" rx="1.5" fill="#1e7be0" transform="rotate(-30 65 27)" />
      </>
    )}
  </Art>
);

/** Follow-ups: a yellow bell ringing, with a red dot. */
const Followups = () => (
  <Art tones={["yellow", "yellowSide", "red"]}>
    {(f) => (
      <>
        <ellipse cx="40" cy="62" rx="22" ry="5" fill={f("yellowSide")} />
        <path d="M18 60c4-4 6-10 6-20a16 16 0 0 1 32 0c0 10 2 16 6 20z" fill={f("yellow")} />
        <circle cx="40" cy="66" r="5" fill={f("yellowSide")} />
        <Shine d="M28 40a12 12 0 0 1 8-12c-3 4-4 8-4 13z" />
        <circle cx="58" cy="22" r="7" fill={f("red")} />
        <path d="M66 36a16 16 0 0 0-4-12M14 36a16 16 0 0 1 4-12" fill="none" stroke="#f5b400" strokeWidth="2.5" strokeLinecap="round" />
      </>
    )}
  </Art>
);

/** Day report: a purple clipboard with a white page and ticked lines. */
const DayReport = () => (
  <Art tones={["purple", "purpleSide", "white", "green"]}>
    {(f) => (
      <>
        <Box x={14} y={16} w={44} h={52} d={6} front={f("purple")} top="#b4adff" side={f("purpleSide")} />
        <rect x="20" y="22" width="32" height="40" rx="2" fill={f("white")} />
        <rect x="27" y="12" width="18" height="9" rx="3" fill="#475569" />
        <path d="M70 20l5 3-16 34-6 3 1-6z" fill="#ffd54f" />
        <path d="M70 20l5 3-2 3-5-3z" fill="#ff8a80" />
        {[30, 40, 50].map((y) => (
          <g key={y}>
            <path d={`M24 ${y}l2 2 4-4`} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="33" y={y - 2} width="14" height="3" rx="1.5" fill="#cbd5e1" />
          </g>
        ))}
      </>
    )}
  </Art>
);

/** Reports: three solid bars rising, blue, purple and green. */
const Reports = () => (
  <Art tones={["blue", "blueSide", "purple", "purpleSide", "green", "greenSide"]}>
    {(f) => (
      <>
        <Box x={12} y={46} w={14} h={22} d={8} front={f("blue")} top="#a5d4ff" side={f("blueSide")} />
        <Box x={30} y={32} w={14} h={36} d={8} front={f("purple")} top="#c9c4ff" side={f("purpleSide")} />
        <Box x={48} y={18} w={14} h={50} d={8} front={f("green")} top="#a7f3d0" side={f("greenSide")} />
        <path d="M8 34l16-10 12 6 22-20" fill="none" stroke="#e53935" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M60 6l2 9-9-2z" fill="#e53935" />
      </>
    )}
  </Art>
);

/** My KPIs: a target, red and white rings, with a dart in its centre. */
const Kpis = () => (
  <Art tones={["red", "redSide", "white", "blue"]}>
    {(f) => (
      <>
        <ellipse cx="38" cy="44" rx="25" ry="25" fill={f("redSide")} />
        <circle cx="36" cy="42" r="24" fill={f("red")} />
        <circle cx="36" cy="42" r="16" fill={f("white")} />
        <circle cx="36" cy="42" r="9" fill={f("red")} />
        <Shine d="M18 34a20 20 0 0 1 12-12c-5 4-8 8-9 13z" />
        <path d="M36 42l24-22" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
        <path d="M58 16l8-2-2 8-6 2z" fill={f("blue")} />
      </>
    )}
  </Art>
);

const ARTS: Record<TileArt, () => ReactElement> = {
  visits: Visits,
  kols: Kols,
  kbls: Kbls,
  hospitals: Hospitals,
  plan: Plan,
  orders: Orders,
  expenses: Expenses,
  leaves: Leaves,
  holidays: Holidays,
  followups: Followups,
  dayreport: DayReport,
  reports: Reports,
  kpis: Kpis,
};

/** A card's picture by name. */
export function TilePicture({ name }: { name: TileArt }) {
  const Picture = ARTS[name];
  return <Picture />;
}
