// The report maker's shapes (docs/PLAN.md 39), shared with the screens: what is asked for, what
// can be asked, what comes back, a kept report. No code here.

import type { Role } from "../people/roles";

export type FieldKind = "text" | "choice" | "money" | "number" | "date" | "yesno";
export type ReportFilter = { field: string; op: string; value?: string | string[] | null; value2?: string | null };
/** A report as someone asks for it: what it reads, the days, the columns, the filters, the grouping. */
export type ReportAsk = {
  source: string;
  /** "month", "last_month", "all"…; "custom" reads `from` and `to`. */
  range?: string;
  from?: string | null;
  to?: string | null;
  /** Which of the source's dates the days count by. */
  dateField?: string | null;
  compare?: "none" | "period" | "year";
  columns?: string[];
  /** Up to four fields; a date with how it is cut: "ordered@month". */
  groupBy?: string[];
  filters?: ReportFilter[];
  match?: "all" | "any";
  sort?: { key: string; dir: "asc" | "desc" } | null;
};
export type ReportOp = { key: string; label: string; needs: 0 | 1 | 2 | "list" };
export type ReportCatalog = {
  sources: {
    key: string;
    label: string;
    about: string;
    rows: string;
    dates: string[];
    range: string;
    columns: string[];
    filters: ReportFilter[];
    sort: { key: string; dir: "asc" | "desc" };
    fields: { key: string; label: string; kind: FieldKind; group: string; sum: boolean }[];
  }[];
  ranges: { key: string; label: string }[];
  ops: Record<FieldKind, ReportOp[]>;
  buckets: { key: string; label: string }[];
  roles: { key: Role; label: string }[];
};
export type ReportColumn = { key: string; label: string; kind: FieldKind | "percent"; total?: boolean };
/** A row: its cells by column key, the page of its record (`_link`), the pages of the records it
 *  names (`_links`, by column), and for a grouped row the list behind it (`_drill`). */
export type ReportRow = Record<string, unknown> & {
  _link?: string | null;
  _links?: Record<string, string>;
  _drill?: ReportAsk;
};
export type ReportResult = {
  source: string;
  sourceLabel: string;
  rowsLabel: string;
  days: { from: string; to: string } | null;
  before: { from: string; to: string } | null;
  dateLabel: string | null;
  grouped: boolean;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** How many rows there are in all (the screen shows the first `rows.length`). */
  count: number;
  totals: Record<string, number>;
  totalsBefore: Record<string, number> | null;
  /** The ask as it was understood (defaults filled in), to keep or to open again. */
  ask: ReportAsk;
};
export type SavedReport = {
  id: number;
  name: string;
  about: string | null;
  ask: ReportAsk;
  share: "me" | "roles" | "everyone";
  roles: string[];
  by: string;
  mine: boolean;
  canChange: boolean;
  sourceLabel: string;
  updatedAt: string;
};

/** Something typed into Look it up, found: a medicine, a batch, a customer, a person or a supplier. */
export type ReportFindHit = { kind: "medicine" | "batch" | "customer" | "doctor" | "town" | "person" | "supplier"; id: number; label: string; sub: string };
