// Thin lines (Aryan, 26 Nov: not bold). "Nothing found", drawn (Aryan, 26 Nov, after an empty state from his other system): a blue card
// with the three coloured dots, a filled magnifying glass searching over it, a dashed arc turning
// and a soft shadow underneath, all gently moving (still for people who turn motion off). The
// moves are in styles.css (no-results-*).

import type { ReactNode } from "react";

/** The sparkles around every picture, in the three colours (Aryan, 28 Nov: red, yellow and green on
 *  every picture, as the dots on the search card). */
const SPARKS = (
  <>
    <path className="no-invoices__spark" d="M14 40l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" fill="#ea4335" />
    <path className="no-invoices__spark no-invoices__spark--3" d="M18 66l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" fill="#fbbc05" />
    <path className="no-invoices__spark no-invoices__spark--2" d="M104 70l1.1 2.7 2.7 1.1-2.7 1.1-1.1 2.7-1.1-2.7-2.7-1.1 2.7-1.1z" fill="#34a853" />
  </>
);

/** On a phone the empty message never runs wider than the screen and stays in view when a wide
 *  table around it scrolls sideways, so it sits centred on what you see (Aryan, 1 Dec). */
const PHONE_CENTRE = "max-md:sticky max-md:left-0 max-md:max-w-[calc(100vw-2rem)]";

/** The picture alone. */
export function NoResultsArt({ size = 120 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="no-results">
      {/* The shadow breathes with the card. */}
      <ellipse className="no-results__shadow" cx="56" cy="92" rx="36" ry="5" fill="#dbe6fb" />

      {/* The card, floating. */}
      <g className="no-results__card">
        <line x1="38" y1="14" x2="38" y2="26" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="70" y1="14" x2="70" y2="26" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="22" y="20" width="64" height="56" rx="9" fill="#ffffff" stroke="#1f2937" strokeWidth="1.6" />
        <path d="M22 35h64" stroke="#1f2937" strokeWidth="1.6" />
        <circle className="no-results__dot" cx="31" cy="28" r="2.6" fill="#ea4335" />
        <circle className="no-results__dot no-results__dot--2" cx="38.5" cy="28" r="2.6" fill="#fbbc05" />
        <circle className="no-results__dot no-results__dot--3" cx="46" cy="28" r="2.6" fill="#34a853" />
        <rect x="31" y="44" width="34" height="5" rx="2.5" fill="#dbe6fb" />
        <rect x="31" y="54" width="24" height="5" rx="2.5" fill="#dbe6fb" />
        <rect x="31" y="64" width="29" height="5" rx="2.5" fill="#e8f6fc" />
      </g>

      {/* The magnifying glass, looking around: a filled blue lens with a white question mark. */}
      <g className="no-results__glass">
        <line x1="86" y1="70" x2="96" y2="80" stroke="#1f2937" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="78" cy="62" r="14" fill="#1d9fda" stroke="#ffffff" strokeWidth="2" />
        <path
          d="M74.2 58.6a3.9 3.9 0 1 1 5.6 3.5c-1.1.6-1.8 1.4-1.8 2.6v.7"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="78" cy="69" r="1.6" fill="#ffffff" />
      </g>

      {/* The dashed arc, turning. */}
      <path className="no-results__arc" d="M96 18a14 14 0 0 1 6 18" fill="none" stroke="#93b4f5" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 4" />
    </svg>
  );
}

/** The picture with a title and a line under it, centred. */
export function NoResults({ title, children, size }: { title: ReactNode; children?: ReactNode; size?: number }) {
  return (
    // On a phone, inside a wide table that scrolls sideways: centred on the box you see, not on the
    // whole table (Aryan, 1 Dec); it stays put while the table scrolls.
    <div className={`flex flex-col items-center px-4 py-5 text-center ${PHONE_CENTRE}`}>
      <NoResultsArt size={size} />
      <p className="mt-3 text-[15px] font-semibold text-slate-900">{title}</p>
      {children && <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-slate-500">{children}</p>}
    </div>
  );
}

/** "No invoices", drawn for an empty table (Aryan, 26 Nov: not the search picture): a blank receipt
 *  with a torn edge, floating, a peso coin turning over beside it, two sparkles. Moves gently, as
 *  the search picture does (styles.css no-invoices-*). */
export function NoInvoicesArt({ size = 112 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="no-results">
      <ellipse className="no-results__shadow" cx="54" cy="93" rx="30" ry="4.5" fill="#dbe6fb" />
      {/* The receipt, its bottom edge torn. */}
      <g className="no-invoices__paper">
        <path
          d="M30 12h48a5 5 0 0 1 5 5v67l-5.8-4-5.8 4-5.8-4-5.8 4-5.8-4-5.8 4-5.8-4-5.8 4-5.8-4-5.8 4V17a5 5 0 0 1 5-5z"
          fill="#ffffff"
          stroke="#1f2937"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <rect x="35" y="22" width="22" height="5" rx="2.5" fill="#1d9fda" />
        <rect x="35" y="34" width="38" height="4" rx="2" fill="#dbe6fb" />
        <rect x="35" y="43" width="30" height="4" rx="2" fill="#dbe6fb" />
        <rect x="35" y="52" width="34" height="4" rx="2" fill="#dbe6fb" />
        <path d="M35 63h38" stroke="#dbe6fb" strokeWidth="2" strokeDasharray="3 3" />
        <rect x="55" y="68" width="18" height="5" rx="2.5" fill="#e8f6fc" />
      </g>
      {/* The peso coin, turning over. */}
      <g className="no-invoices__coin">
        <circle cx="92" cy="30" r="13" fill="#fbbc05" stroke="#e0a400" strokeWidth="1.6" />
        <text x="92" y="35.5" textAnchor="middle" fontSize="15" fontWeight="700" fill="#ffffff" fontFamily="system-ui, sans-serif">
          ₱
        </text>
      </g>
      {/* Two sparkles. */}
      {SPARKS}
    </svg>
  );
}

/** An empty list: a picture (the receipt by default), a title and a line under it, centred. */
export function EmptyState({
  art,
  title,
  children,
  medium = false,
  small = false,
}: { art?: ReactNode; title: ReactNode; children?: ReactNode; medium?: boolean; small?: boolean }) {
  return (
    <div className={`flex flex-col items-center px-4 text-center ${small ? "py-6" : "py-10"} ${PHONE_CENTRE}`}>
      {/* No picture given: the one that fits the title (artFor, below). Big pictures, near the
          loading one's size (Aryan, 1 Dec: "big illustrations not just small"). */}
      {art ?? artFor(title, small ? 150 : 180)}
      <p className={`mt-4 text-[15px] ${medium ? "font-medium" : "font-semibold"} text-slate-900`}>{title}</p>
      {children && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-slate-500">{children}</p>}
    </div>
  );
}

/** "Loading", drawn (Aryan, 27 Nov): a card whose rows fill in blue one after another, a blue
 *  circle with a white arc turning, the card floating and two sparkles twinkling. Shown above
 *  every "Loading …" (ui.tsx PageState); the moves are in styles.css (loading-*), and it stands
 *  still for people who turn motion off. */
export function LoadingArt({ size = 112 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="no-results">
      <ellipse className="no-results__shadow" cx="54" cy="92" rx="32" ry="4.5" fill="#dbe6fb" />
      <g className="no-results__card">
        <rect x="22" y="18" width="62" height="62" rx="8" fill="#ffffff" stroke="#1f2937" strokeWidth="1.6" />
        <rect x="31" y="27" width="20" height="5" rx="2.5" fill="#1d9fda" />
        {[40, 50, 60].map((y, i) => (
          <g key={y}>
            <rect x="31" y={y} width={i === 1 ? 34 : 42} height="4.5" rx="2.25" fill="#e8f6fc" />
            <rect className={`loading-row loading-row--${i + 1}`} x="31" y={y} width={i === 1 ? 34 : 42} height="4.5" rx="2.25" fill="#1d9fda" />
          </g>
        ))}
        <rect x="31" y="69" width="16" height="4" rx="2" fill="#dbe6fb" />
      </g>
      {/* The turning arc, in a blue circle. */}
      <circle cx="90" cy="28" r="12" fill="#1d9fda" stroke="#ffffff" strokeWidth="2" />
      <path className="loading-spin" d="M90 21.5a6.5 6.5 0 1 1-6.5 6.5" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
      {SPARKS}
    </svg>
  );
}

/** The loading picture with its words under it, centred. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-14 text-center" role="status" aria-live="polite">
      {/* Bigger than the empty-state pictures (Aryan, 27 Nov). */}
      <LoadingArt size={190} />
      <p className="mt-4 text-[15px] text-slate-500">{children}</p>
    </div>
  );
}

/** "No visits on this day", drawn (Aryan, 27 Nov): a calendar page whose day is still an empty,
 *  dashed slot, a blue map pin waiting over it, floating gently, as the other pictures. */
export function NoVisitsArt({ size = 112 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="no-results">
      <ellipse className="no-results__shadow" cx="56" cy="92" rx="32" ry="4.5" fill="#dbe6fb" />
      <g className="no-results__card">
        <line x1="36" y1="12" x2="36" y2="24" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="68" y1="12" x2="68" y2="24" stroke="#1f2937" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="20" y="18" width="64" height="62" rx="8" fill="#ffffff" stroke="#1f2937" strokeWidth="1.6" />
        <path d="M20 32h64" stroke="#1f2937" strokeWidth="1.6" />
        <rect x="20.8" y="18.8" width="62.4" height="12.4" rx="7.4" fill="#1d9fda" />
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) =>
            r === 1 && c === 2 ? null : (
              <rect key={`${r}-${c}`} x={28 + c * 13} y={40 + r * 12} width="8" height="6" rx="1.5" fill="#dbe6fb" />
            ),
          ),
        )}
        {/* The day itself: an empty slot. */}
        <rect x="52.5" y="50.5" width="11" height="9" rx="2" fill="#ffffff" stroke="#1d9fda" strokeWidth="1.4" strokeDasharray="2.5 2" />
      </g>
      {/* The pin, waiting over the empty day. */}
      <g className="no-results__glass">
        <path d="M92 26a12 12 0 0 1 12 12c0 9-12 22-12 22S80 47 80 38a12 12 0 0 1 12-12z" fill="#1d9fda" stroke="#ffffff" strokeWidth="2" />
        <circle cx="92" cy="38" r="4.5" fill="#ffffff" />
      </g>
      {SPARKS}
    </svg>
  );
}

/* More pictures, one per kind of emptiness (Aryan, 27 Nov: "the illustration should be related to
   its text or page"), in the same thin-line style; EmptyState picks one from its title. */

const SHADOW = <ellipse className="no-results__shadow" cx="58" cy="92" rx="30" ry="4.5" fill="#dbe6fb" />;
const ART_SVG = (size: number, children: ReactNode) => (
  <svg viewBox="0 0 120 100" width={size} height={(size * 100) / 120} aria-hidden="true" className="no-results">
    {SHADOW}
    {children}
    {SPARKS}
  </svg>
);
const INK = { stroke: "#1f2937", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** No calls: a phone with its signal waves. */
export function NoCallsArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__card">
        <rect x="38" y="12" width="36" height="70" rx="7" fill="#ffffff" {...INK} />
        <rect x="43" y="20" width="26" height="46" rx="3" fill="#e8f6fc" />
        <circle cx="56" cy="74" r="3" fill="#dbe6fb" {...INK} strokeWidth={1.2} />
        <path d="M49 40c3-3 11-3 14 0" fill="none" stroke="#1d9fda" strokeWidth="2" strokeLinecap="round" />
        <rect x="49" y="46" width="14" height="4" rx="2" fill="#dbe6fb" />
      </g>
      <g className="no-results__glass">
        <path d="M82 30a12 12 0 0 1 0 17M88 25a20 20 0 0 1 0 27" fill="none" stroke="#1d9fda" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </>,
  );
}

/** No one: two people, side by side. */
export function NoPeopleArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__card">
        <circle cx="46" cy="34" r="11" fill="#ffffff" {...INK} />
        <path d="M26 78c0-14 9-22 20-22s20 8 20 22z" fill="#ffffff" {...INK} />
        <circle cx="74" cy="38" r="9" fill="#e8f6fc" {...INK} />
        <path d="M60 78c0-11 6-18 14-18s14 7 14 18z" fill="#1d9fda" {...INK} />
      </g>
      <g className="no-results__glass">
        <circle cx="90" cy="20" r="7" fill="#ffffff" stroke="#1d9fda" strokeWidth="1.6" />
        <path d="M90 16.5v7M86.5 20h7" stroke="#1d9fda" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </>,
  );
}

/** No stock or orders: an open box with a pill waiting over it. */
export function NoStockArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__card">
        <path d="M28 44l28-10 28 10v30l-28 10-28-10z" fill="#ffffff" {...INK} />
        <path d="M28 44l28 10 28-10M56 54v30" fill="none" {...INK} />
        <path d="M28 44l-8 10 28 10 8-10z" fill="#e8f6fc" {...INK} />
        <path d="M84 44l8 10-28 10-8-10z" fill="#e8f6fc" {...INK} />
      </g>
      <g className="no-results__glass">
        <g transform="rotate(-35 58 20)">
          <rect x="46" y="14" width="24" height="12" rx="6" fill="#ffffff" {...INK} />
          <path d="M58 14h6a6 6 0 0 1 0 12h-6z" fill="#1d9fda" />
          <rect x="46" y="14" width="24" height="12" rx="6" fill="none" {...INK} />
        </g>
      </g>
    </>,
  );
}

/** No messages: two speech bubbles, one empty. */
export function NoMessagesArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__card">
        <path d="M22 22h48a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H40l-10 9v-9h-8a6 6 0 0 1-6-6V28a6 6 0 0 1 6-6z" fill="#ffffff" {...INK} />
        <rect x="26" y="32" width="34" height="4" rx="2" fill="#dbe6fb" />
        <rect x="26" y="41" width="24" height="4" rx="2" fill="#dbe6fb" />
      </g>
      <g className="no-results__glass">
        <path d="M58 48h36a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6h-4v8l-9-8H58a6 6 0 0 1-6-6V54a6 6 0 0 1 6-6z" fill="#1d9fda" {...INK} />
        <circle cx="66" cy="62" r="2.4" fill="#ffffff" />
        <circle cx="76" cy="62" r="2.4" fill="#ffffff" />
        <circle cx="86" cy="62" r="2.4" fill="#ffffff" />
      </g>
    </>,
  );
}

/** No files or papers: a folder with a page coming out of it. */
export function NoFilesArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__glass">
        <rect x="42" y="14" width="40" height="46" rx="4" fill="#ffffff" {...INK} />
        <rect x="49" y="22" width="18" height="4" rx="2" fill="#1d9fda" />
        <rect x="49" y="31" width="26" height="3.5" rx="1.75" fill="#dbe6fb" />
        <rect x="49" y="39" width="22" height="3.5" rx="1.75" fill="#dbe6fb" />
      </g>
      <g className="no-results__card">
        <path d="M24 38h22l6 6h38a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V42a4 4 0 0 1 4-4z" fill="#e8f6fc" {...INK} />
        <path d="M20 52h74" fill="none" {...INK} />
      </g>
    </>,
  );
}

/** No requests waiting (Aryan, 28 Nov: the receipt didn't fit "What you asked for"): a clipboard
 *  whose tick boxes are still empty, a blue paper plane flying off with the request. */
export function NoRequestsArt({ size = 112 }: { size?: number }) {
  return ART_SVG(
    size,
    <>
      <g className="no-results__card">
        <rect x="26" y="16" width="52" height="66" rx="6" fill="#ffffff" {...INK} />
        <rect x="40" y="11" width="24" height="10" rx="3" fill="#1d9fda" {...INK} />
        {[32, 46, 60].map((y, i) => (
          <g key={y}>
            <rect x="34" y={y} width="8" height="8" rx="2" fill="#ffffff" stroke={["#ea4335", "#fbbc05", "#34a853"][i]} strokeWidth="1.4" strokeDasharray={i === 0 ? undefined : "2 1.6"} />
            <rect x="47" y={y + 2} width={i === 1 ? 16 : 22} height="4" rx="2" fill="#dbe6fb" />
          </g>
        ))}
      </g>
      <g className="no-results__glass">
        <path d="M80 44l24-14-8 28-6-9z" fill="#1d9fda" {...INK} strokeWidth={1.4} />
        <path d="M90 49l14-19-20 15z" fill="#ffffff" {...INK} strokeWidth={1.4} />
        <path d="M76 56c-4 3-6 7-5 11" fill="none" stroke="#93b4f5" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="2.5 3" />
      </g>
    </>,
  );
}

/** The picture that fits a title, by its words: calls, days, people, stock, messages, files; else
 *  the receipt (money, invoices and anything else). */
export function artFor(title: ReactNode, size?: number): ReactNode {
  const props = size ? { size } : {};
  if (typeof title !== "string") return <NoInvoicesArt {...props} />;
  const t = title.toLowerCase();
  const has = (...words: string[]) => words.some((word) => t.includes(word));
  if (has("call")) return <NoCallsArt {...props} />;
  if (has("message", "chat", "enquir", "conversation", "reply", "case", "complaint", "news", "decision", "answered")) return <NoMessagesArt {...props} />;
  if (has("visit", "plan", "leave", "holiday", "deviation", "follow-up", "tour")) return <NoVisitsArt {...props} />;
  if (has("invoice", "payment", "paid", "owe", "owed", "money", "expense", "credit", "refund", "collect", "bill", "payslip", "salary", "sale", "sold", "revenue", "spent", "cash", "points"))
    return <NoInvoicesArt {...props} />;
  if (has("order", "purchase")) return <NoStockArt {...props} />;
  if (has("stock", "medicine", "batch", "shelf", "sample", "gift", "deliver", "ship", "pack", "road", "parcel", "reorder", "movement", "came yet", "promo", "offer", "return"))
    return <NoStockArt {...props} />;
  if (has("file", "paper", "document", "registration", "form", "tender", "listing", "letter", "cpr", "report", "line", "pipeline", "price"))
    return <NoFilesArt {...props} />;
  if (has("customer", "hospital", "doctor", "patient", "nobody", "no one", "people", "person", "team", "seller", "medrep", "account", "prospect", "group", "supplier", "vendor", "area", "head", "management", "sign-up", "chain", "seat", "rep "))
    return <NoPeopleArt {...props} />;
  if (has("day", "today", "month", "week")) return <NoVisitsArt {...props} />;
  if (has("asked", "request", "waiting", "waits", "approv", "sign-off")) return <NoRequestsArt {...props} />;
  return <NoInvoicesArt {...props} />;
}
