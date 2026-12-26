// The small pieces every screen is made of, and how money and days are written.

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiFailure } from "./api";
import { Loading } from "./no-results";

// ---------------------------------------------------------------- words

const pesoWhole = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});
const pesoCents = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
});

const pesoFine = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

/** Centavos as pesos: ₱1,300, or ₱1,300.50 when there are centavos; a price with more decimals
 *  (an order line's, up to 6: ₱158.33333) shows them all. Totals are always whole centavos. */
export const peso = (centavos: number) => {
  const fine = Math.round(centavos * 10_000) / 10_000;
  if (!Number.isInteger(fine)) return pesoFine.format(fine / 100);
  return fine % 100 === 0 ? pesoWhole.format(fine / 100) : pesoCents.format(fine / 100);
};

export const count = (value: number) => value.toLocaleString("en-PH");

/** Pieces as packs: "35 packs", "34 packs + 12". Empty when a pack is one piece. */
export function inPacks(pieces: number, packSize: number): string {
  if (packSize <= 1 || pieces <= 0) return "";
  const packs = Math.floor(pieces / packSize);
  const loose = pieces % packSize;
  if (packs === 0) return `${count(loose)} loose`;
  return `${count(packs)} ${packs === 1 ? "pack" : "packs"}${loose ? ` + ${count(loose)}` : ""}`;
}

/** What a whole pack costs: its own price where one was set, else its pieces added up. */
export const packPrice = (piece: number, own: number | undefined, packSize: number) =>
  own ?? piece * packSize;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-20" as "20 Nov 2026" (or "20 Nov" in the given year). */
export function dayLabel(day: string, thisYear?: string): string {
  const [year, month, date] = day.split("-");
  const text = `${Number(date)} ${MONTHS[Number(month) - 1]}`;
  return thisYear && year === thisYear.slice(0, 4) ? text : `${text} ${year}`;
}

/** The Manila day (YYYY-MM-DD) of an ISO time. Its first ten letters are the UTC day: a day early
 *  for anything done between midnight and 8 in the morning here (23 Nov). A plain day stays. */
export const manilaDay = (iso: string) =>
  iso.length <= 10
    ? iso
    : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** An ISO time as "14 Nov, 5:30 PM" in Manila. */
export const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));

/** Whole days from one "YYYY-MM-DD" to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// ---------------------------------------------------------------- pieces

export type Tone = "plain" | "brand" | "good" | "warn" | "bad" | "info" | "violet";

// Solid colours, no tinted glass (Aryan, 15 Nov): a status is a filled pill.
const TONES: Record<Tone, string> = {
  plain: "bg-slate-200 text-slate-800 border-transparent",
  brand: "bg-brand text-white border-transparent",
  good: "bg-emerald-600 text-white border-transparent",
  warn: "bg-amber-500 text-white border-transparent",
  bad: "bg-rose-600 text-white border-transparent",
  info: "bg-sky-600 text-white border-transparent",
  violet: "bg-violet-600 text-white border-transparent",
};

/** A status as a small filled pill. */
export function Pill({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const TEXT_TONES: Record<Tone, string> = {
  plain: "text-ink-2",
  brand: "text-brand-dark",
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-info",
  violet: "text-violet-700",
};
const DOT_TONES: Record<Tone, string> = {
  plain: "bg-ink-2",
  brand: "bg-brand",
  good: "bg-good-fill",
  warn: "bg-warn-fill",
  bad: "bg-bad-fill",
  info: "bg-info-fill",
  violet: "bg-violet-500",
};

/** A status inside a table row: a coloured dot and the word. */
export function Status({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${TEXT_TONES[tone]}`}
    >
      <span className={`size-2 rounded-full ${DOT_TONES[tone]}`} aria-hidden="true" />
      {children}
    </span>
  );
}

/** A box of the page, drawn as the old CRM's case page draws its boxes: a fine slate border,
 *  a 16px radius, a whisper of shadow. Every page's boxes are this one. */
export const CARD = "rounded-xl border border-border bg-card text-card-foreground shadow-sm";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`${CARD} ${className}`}>{children}</section>;
}

/** A small grey capital heading over a box's content ("CASE JOURNEY", "STEPS"). */
export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    // As shadcn/ui's card title (PLAN 52, the mock): plain words, semibold, not small capitals.
    <h2 className={`text-sm font-semibold tracking-tight text-foreground ${className}`}>
      {children}
    </h2>
  );
}

/** A card with a title line: the box most of a screen is made of. */
export function Panel({
  title,
  count: counted,
  actions,
  children,
  className = "",
}: {
  title: string;
  count?: number;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
        <h2 className="text-base leading-none font-semibold tracking-tight text-foreground">
          {title}
          {counted !== undefined && (
            <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
              {count(counted)}
            </span>
          )}
        </h2>
        {/* Never wider than the screen: a row of buttons too long for a phone scrolls inside itself. */}
        {actions && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </Card>
  );
}

const BUTTONS = {
  primary: "bg-primary text-primary-foreground shadow-xs hover:bg-brand-dark",
  plain: "border border-border bg-background text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground",
  quiet: "text-slate-600 hover:bg-accent hover:text-accent-foreground",
  danger: "text-destructive hover:bg-bad-tint",
};

export function Button({
  variant = "plain",
  small,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BUTTONS;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 ${
        small ? "h-8 px-3 text-[length:var(--button-small,13px)]" : "h-9 px-4 text-sm"
      } pointer-coarse:h-11 ${BUTTONS[variant]} ${className}`}
    />
  );
}

export const INPUT = "field";

/** A page top's buttons and boxes, all one size: 32 high, rounded, 14px words (Aryan, 2 Dec: as
 *  All my customers' Table and Add customer). */
export const HEAD_ACTIONS =
  "[&_a]:h-9 [&_a]:rounded-md [&_a]:px-4 [&_a]:text-sm [&_button]:h-9 [&_button]:rounded-md [&_button]:px-4 [&_button]:text-sm [&_input]:h-9 [&_select]:h-9 [&_input]:rounded-md [&_select]:rounded-md";

/** The page's top band: its title, what it holds, its buttons, and tabs under it. */
export function PageHead({
  title,
  sub,
  tags,
  actions,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  tags?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4">
      {/* The buttons sit level with the bottom of the title and its line (Aryan, 27 Nov). */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl leading-tight font-bold tracking-tight text-foreground">
              {title}
            </h1>
            {tags}
          </div>
          {sub && <div className="text-muted-foreground">{sub}</div>}
        </div>
        {/* Never wider than the screen: a row of buttons too long for a phone scrolls inside itself.
            Every button and box here one size, as All my customers' Table and Add customer (Aryan, 2 Dec). */}
        {actions && <div className={`flex max-w-full min-w-0 flex-wrap items-center gap-2 ${HEAD_ACTIONS}`}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** A list's views as pills with their counts; the picked one is filled. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  wrap = false,
}: {
  tabs: { key: T; label: string; count?: number }[];
  value: T;
  onChange: (key: T) => void;
  /** Onto a second line when there's no room, not sliding sideways (a card on a phone, 28 Nov). */
  wrap?: boolean;
}) {
  return (
    // Our tabs (Aryan, 26 Nov): a soft grey track, the picked one a raised white chip, the count in
    // a small round badge.
    <div
      role="tablist"
      className={
        wrap
          ? "flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-[3px]"
          : "flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-[3px] [scrollbar-width:none]"
      }
    >
      {tabs.map((tab) => {
        const picked = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={picked}
            onClick={() => onChange(tab.key)}
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              picked
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold text-slate-900 tabular-nums ${picked ? "bg-slate-100" : "bg-white"}`}
              >
                {count(tab.count)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- pages of a long list

/** Rows on one page of a long list, as the HR Portal's Employees list (the user, 12 Dec: no long
 *  lists, pages instead). */
export const PAGE_SIZE = 20;

/** One page of a list held on the screen. Back to page 1 whenever `resetKey` changes (another tab,
 *  a search typed), and never past the last page when the list gets shorter. */
export function usePaged<T>(items: readonly T[], resetKey: string = "", size: number = PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setPage(1);
  }
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages);
  return {
    shown: items.slice((current - 1) * size, current * size),
    page: current,
    pages,
    total: items.length,
    size,
    setPage,
  };
}

/** The page buttons: first and last, the ones beside this one, "…" between. */
export function pageNumbers(page: number, pages: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  for (let n = 1; n <= pages; n += 1) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) out.push(n);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

/** Under a long list: "Showing 1–20 of 127", Prev, the page numbers, Next. Nothing when it all
 *  fits on one page. */
export function Pager({
  paged,
  className = "",
}: {
  paged: { page: number; pages: number; total: number; size: number; setPage: (page: number) => void };
  className?: string;
}) {
  const { page, pages, total, size, setPage } = paged;
  if (pages <= 1) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const step =
    "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-40";
  return (
    <nav
      aria-label="Pages"
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-sm text-slate-600 ${className}`}
    >
      <span className="tabular-nums">
        Showing {count(from)}–{count(to)} of {count(total)}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={`${step} text-slate-700 hover:bg-slate-100`} disabled={page <= 1} onClick={() => setPage(page - 1)}>
          ‹ Prev
        </button>
        {pageNumbers(page, pages).map((n, at) =>
          n === "…" ? (
            <span key={`gap${at}`} className="px-1 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              aria-current={n === page ? "page" : undefined}
              onClick={() => setPage(n)}
              className={`${step} ${n === page ? "bg-slate-900 font-semibold text-white" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className={`${step} text-slate-700 hover:bg-slate-100`} disabled={page >= pages} onClick={() => setPage(page + 1)}>
          Next ›
        </button>
      </div>
    </nav>
  );
}

/** A list of rows already drawn, shown a page at a time with the page buttons under it; `empty`
 *  when there are none. */
export function PagedList({
  rows,
  empty,
  resetKey = "",
  size = PAGE_SIZE,
  className = "divide-y divide-slate-100",
}: {
  rows: ReactNode[];
  empty?: ReactNode;
  resetKey?: string;
  size?: number;
  className?: string;
}) {
  const paged = usePaged(rows, resetKey, size);
  return (
    <>
      <ul className={className}>{rows.length ? paged.shown : empty}</ul>
      <Pager paged={paged} />
    </>
  );
}

/** A figure to act on: the number, what it counts, and where a click goes. */
export function Tile({
  label,
  value,
  sub,
  tone = "plain",
  icon: Icon,
  to,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  icon?: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  to?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-medium text-foreground">{label}</div>
        {Icon && (
          <Icon
            size={18}
            strokeWidth={1.8}
            className={tone === "plain" ? "text-slate-400" : TEXT_TONES[tone]}
          />
        )}
      </div>
      {/* A long amount (₱141,922,574.40) gets smaller to stay in its box, never cut nor over the edge. */}
      <div className="@container mt-3">
        <div
          className={`text-2xl leading-none font-bold tracking-tight ${tone === "plain" ? "text-foreground" : TEXT_TONES[tone]}`}
          style={typeof value === "string" && value.length > 9 ? { fontSize: `min(1.5rem, calc(100cqw / ${(value.length * 0.58).toFixed(1)}))` } : undefined}
        >
          {value}
        </div>
      </div>
      <div className="mt-1.5 min-h-[1.2em] text-xs text-muted-foreground">{sub}</div>
    </>
  );
  const frame = `flex min-w-0 flex-col p-6 transition-shadow ${CARD}`;
  return to ? (
    <Link to={to} className={`${frame} hover:border-slate-300 hover:shadow-sm`}>
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}

/** Facts in the page's top band: a small label over each value, side by side. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(
    ([, value]) => value !== null && value !== undefined && value !== "" && value !== false,
  );
  if (shown.length === 0) return null;
  return (
    <dl className={`flex flex-wrap gap-x-10 gap-y-4 px-6 py-5 ${CARD}`}>
      {shown.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="text-sm font-semibold text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="text-sm leading-none font-medium text-foreground">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? `${id}-error` : undefined,
      })}
      {error && (
        <div id={`${id}-error`} className="text-[13px] text-bad">
          {error}
        </div>
      )}
    </div>
  );
}

/** A dialog over the page, as the old CRM's Case details draws it: a bordered white card with
 *  the title (and a line under it), the form, then its buttons. Esc and the X close it; it
 *  can't be closed while `busy`. */
export function Dialog({
  title,
  sub,
  onClose,
  busy,
  wide,
  small,
  narrow,
  noDraft,
  children,
}: {
  /** Kept for old callers: every dialog is this round now (Aryan, 1 Dec: "all the pop-ups"). */
  round?: boolean;
  title: string;
  sub?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  /** 48rem instead of 40rem: a form with two columns of long fields. */
  wide?: boolean;
  /** A short question (Sign out?): 24rem wide, softly rounded (Aryan, 2 Dec). */
  small?: boolean;
  /** With small: 20rem, for a one-line question (Sign out?, Aryan, 3 Dec: "too long"). */
  narrow?: boolean;
  /** A change half made and closed is not brought back when it opens again (drafts.ts). */
  noDraft?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      // Opening puts the cursor on the X; a form's first field is where typing should go.
      dialog.querySelector<HTMLElement>("input, select, textarea")?.focus();
    }
    return () => dialog?.close();
  }, []);
  // A tap on the dimmed page behind closes it too (Aryan): only when the press began there, so
  // dragging a selection out of a field doesn't.
  const pressedOutside = useRef(false);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it (onCancel); the click is the dimmed page behind.
    <dialog
      ref={ref}
      data-no-draft={noDraft || undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onMouseDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget && !busy) onClose();
        pressedOutside.current = false;
      }}
      className={`m-auto ${small ? (narrow ? "w-[min(20rem,calc(100vw-2rem))]" : "w-[min(24rem,calc(100vw-2rem))]") : wide ? "w-[min(48rem,calc(100vw-2rem))]" : "w-[min(32rem,calc(100vw-2rem))]"} max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/50`}
    >
      <div className={small ? "p-5 text-sm" : "p-6 text-sm"}>
        <header className={`${small ? "mb-4" : "mb-6"} flex items-start justify-between gap-3`}>
          <div className="min-w-0">
            <h2 className={`${small ? "text-base" : "text-lg"} leading-none font-semibold tracking-tight text-foreground`}>{title}</h2>
            {sub && <p className="mt-2 text-sm text-muted-foreground">{sub}</p>}
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
            className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Why a form was refused. It comes into view by itself: on a long form the button is at the bottom
 *  and this at the top, so Save looked as if it did nothing (25 Dec 2026, the whole check). */
export function Problem({ message, className }: { message?: string | null; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) box.current?.scrollIntoView?.({ block: "nearest" });
  }, [message]);
  if (!message) return null;
  return (
    <div
      ref={box}
      role="alert"
      className={className ?? "scroll-my-20 rounded-[10px] border border-red-200 bg-bad-tint px-3 py-2 text-[13px] text-bad"}
    >
      {message}
    </div>
  );
}

/** Runs a write: busy while it runs, the refusal's message and field if it is refused. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{
    message: string;
    field?: string;
    fields?: Record<string, string>;
  } | null>(null);
  async function run(work: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch (error) {
      setProblem(
        error instanceof ApiFailure
          ? { message: error.message, field: error.field, fields: error.fields }
          : { message: "That didn't work. Try again." },
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  /** The message for a field, or the general message when the refusal names no shown field. */
  const at = (field: string) =>
    problem?.fields?.[field] ?? (problem?.field === field ? problem.message : undefined);
  const general = (fields: string[]) =>
    problem && !fields.includes(problem.field ?? "") ? problem.message : null;
  return { busy, problem, run, at, general };
}

export function PageState({
  query,
  what,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => void };
  what: string;
}) {
  // The loading picture above the words (Aryan, 27 Nov).
  if (query.isPending) return <Loading>Loading {what}…</Loading>;
  // Not this person's page: say so, and lead back home (asking again changes nothing).
  if (query.isError && query.error instanceof ApiFailure && query.error.status === 403)
    return (
      <Card className="mx-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
        <div className="font-semibold">Not part of your desk</div>
        <div className="text-ink-2">{query.error.message}</div>
        <a href="/home" className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">
          Back to my Home
        </a>
      </Card>
    );
  if (query.isError)
    return (
      <Card className="mx-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
        <div className="font-semibold">Couldn't load {what}</div>
        <div className="text-ink-2">
          {query.error instanceof Error ? query.error.message : "Try again."}
        </div>
        <Button variant="primary" onClick={() => query.refetch()}>
          Try again
        </Button>
      </Card>
    );
  return null;
}

/** A small switch between looks of the same thing. */
export function LookSwitch<T extends string>({
  legend,
  looks,
  value,
  onPick,
}: {
  legend: string;
  looks: readonly (readonly [T, string])[];
  value: T;
  onPick: (key: T) => void;
}) {
  return (
    <fieldset className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
      <legend className="sr-only">{legend}</legend>
      {looks.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onPick(key)}
          className={`rounded-md px-2.5 py-1 transition-colors ${
            value === key
              ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}

/** A look picked once and remembered on this computer. */
export function useLook<T extends string>(key: string, looks: readonly (readonly [T, string])[]) {
  const first = (looks[0] as readonly [T, string])[0];
  const [look, setLook] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return looks.find(([one]) => one === saved)?.[0] ?? first;
    } catch {
      return first;
    }
  });
  const pick = (next: T) => {
    setLook(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // A private window: the pick lasts until the page is left.
    }
  };
  return [look, pick] as const;
}

/** A row or card that opens its page when pressed anywhere on it (Aryan, 28 Nov: "only the name
 *  opens it; the whole block should open its things"), as `onClick={open("/visits?person=1")}`. A
 *  press on a link or a button inside it still does that one's own job, and selecting its text
 *  doesn't open it. The name inside stays a link, for the keyboard. */
export function useOpenOnPress(): (to: string, more?: Record<string, unknown>) => (event: React.MouseEvent) => void {
  const navigate = useNavigate();
  const location = useLocation();
  return (to, more) => (event) => {
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, label")) return;
    if (window.getSelection()?.toString()) return;
    // The page opened knows where it was opened from, for its way back (28 Nov, PLAN 272), and
    // anything more the list gives it (the people its Previous / Next walk).
    navigate(to, { state: { from: `${location.pathname}${location.search}`, ...more } });
  };
}

/** A field's name above it and its problem below: the one label for plain forms (15 Dec 2026, was
 *  copied into eight pages). */
export function Label({ text, error, children }: { text: string; error?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control comes in as the children.
    <label className="flex min-w-0 flex-col gap-2">
      <span className="text-sm leading-none font-medium text-foreground">{text}</span>
      {children}
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </label>
  );
}
