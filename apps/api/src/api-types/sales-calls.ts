// What the API sends and takes: sales calls. All of them are re-exported by ../types.ts.
// ------------------------------------------------------------------ sales calls and daily performance

export type SalesCallOutcome = "reached" | "no_answer" | "call_back" | "ordered" | "not_interested" | "won_back";
export type SalesCallInput = { customerId?: number | null; customerName?: string | null; outcome: SalesCallOutcome; note?: string | null; nextOn?: string | null };
export type CallList = {
  from: string;
  to: string;
  rows: { id: number; at: string; person: string | null; personId: number; customer: string | null; customerId: number | null; outcome: string; note: string | null; nextOn: string | null }[];
  perDay: { personId: number; person: string; day: string; n: number }[];
  can: { log: boolean };
};

export type PerfCountRow = { key: string; name: string; channel: string; target: number | null; weeks: number[]; total: number; pct: number | null };
/** The B2B team's end-of-day report, from the ERP's own data. Money in centavos, VAT-exclusive. */
export type SalesPerformance = {
  from: string;
  to: string;
  today: string;
  weeks: { key: string; label: string; from: string; to: string }[];
  /** Each day, when the days are 31 or fewer. */
  days: string[];
  revenue: {
    rows: (PerfCountRow & { target110: number | null; btd: number | null })[];
    total: { target: number | null; target110: number | null; weeks: number[]; total: number; pct: number | null; btd: number | null };
  };
  tlb: { rows: PerfCountRow[]; total: { target: number | null; weeks: number[]; total: number; pct: number | null } };
  billing: { rows: PerfCountRow[]; total: { target: number | null; weeks: number[]; total: number; pct: number | null } };
  calls: { rows: { key: string; name: string; channel: string; days: number[]; weeks: number[]; total: number }[]; total: { days: number[]; weeks: number[]; total: number } };
  channels: {
    rows: { channel: string; rank: number; weeks: number[]; days: number[]; total: number; share: number }[];
    total: { weeks: number[]; days: number[]; total: number };
  };
  daily: { people: { key: string; name: string; channel: string; days: number[]; total: number }[] };
  /** The one business line shown, when one was picked. */
  channel: string | null;
  scope: "company" | "team" | "self";
  /** Each person row's page (their seat today), by the row's key (28 Nov): a lead's, a head's and
   *  the office's; none on a seller's own report. */
  seatOf: Record<string, number>;
  /** A seller's own report only (29 Nov): what is behind his counts, the medicines he sold (each SKU
   *  once: TLB) and the customers he billed (billing efficiency), the most sold first. */
  mine?: {
    medicines: { sku: string; name: string; amount: number; customers: number }[];
    customers: { key: string; customerId: number | null; name: string; amount: number; medicines: number; days: number }[];
  };
};

/** The month's target sheet (Aryan, 18 Nov 2026): each row as the company's sheet has it, with
 *  what it achieved to the day (centavos, VAT out) and that day's invoicing. */
export type TargetSheet = {
  month: string;
  months: string[];
  day: string;
  rows: {
    id: number;
    head: string;
    channel: string;
    manager: string;
    salesperson: string;
    zoho: string;
    hq: string | null;
    /** Who holds the row's seat in this ERP today. */
    holder: string | null;
    /** The row's seat in this ERP, so the row opens that seat's page (none: not tied to a seat). */
    seatId: number | null;
    target: number;
    ach: number;
    today: number;
    /** A head's or lead's own work (PLAN 295): what they sold from their own seat, a row under their
     *  head with no target of its own, in the head's and the grand totals (29 Nov). */
    own?: boolean;
  }[];
  /** Sales this month under names on no row of the sheet. */
  apart: { name: string; ach: number; today: number }[];
};

/** The CEO's custom report (22 Nov): one person, any days, the parts ticked; each part is a table
 *  with its totals, ready to show and to export. */
export type PersonReport = {
  people: { id: number; name: string; title: string | null; role: string; active: boolean }[];
  parts: { key: string; label: string }[];
  person: { id: number; name: string; title: string | null; roleLabel: string; active: boolean; reportsTo: string | null } | null;
  from: string;
  to: string;
  sections: {
    key: string;
    label: string;
    totals: { label: string; value: number; money?: boolean }[];
    columns: { label: string; kind: "text" | "money" | "day" | "time" }[];
    rows: (string | number | null)[][];
    /** Where each row opens, when it has a page. */
    links: (string | null)[];
    /** More rows than shown: narrow the days. */
    more: boolean;
  }[];
};

/** The Admin's Slow screens: every address whose answer took the server longer than slowMs, in the
 *  last two weeks, the costliest first. */
export type SlowScreens = {
  slowMs: number;
  times: number;
  since: string | null;
  rows: { method: string; path: string; times: number; avgMs: number; worstMs: number; questions: number; roles: string; lastAt: string }[];
};
