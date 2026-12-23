// What the API sends and takes: overview. All of them are re-exported by ../types.ts.
import type { Role } from "../people/roles";
import type { CustomerKind } from "./customers";
import type { InventoryCan, StockStatus } from "./inventory";
import type { OrgUnitKind } from "./org";

// ---------------------------------------------------------------- overview, ledger, search

/** One line of the stock ledger, as the Adjustments, Transfers and Receives lists show it. */
export type MoveRow = {
  id: number;
  at: string;
  kind: "receive" | "move_out" | "move_in" | "count" | "deliver" | "return" | "sample_out";
  medicineId: number;
  medicine: string;
  unit: string | null;
  batchNo: string;
  expiresOn: string;
  warehouse: string;
  /** Where a transfer went. */
  toWarehouse: string | null;
  /** Pieces: above zero came in, below zero went out. */
  qty: number;
  ref: string | null;
  note: string | null;
  by: string;
};

export type MoveKind = "adjust" | "transfer" | "receive";

export type MoveList = {
  kind: MoveKind;
  rows: MoveRow[];
  total: number;
  page: number;
  pageSize: number;
};

/** What Home shows: the work waiting and the state of the stock. */
export type Overview = {
  today: string;
  can: InventoryCan;
  stock: { medicines: number; out: number; low: number; expiring: number; expired: number };
  /** Purchases ordered and not yet received. Null for those who don't see purchases. */
  toReceive: { purchases: number; pieces: number; late: number } | null;
  /** New customers waiting for Management's look. Null for those who don't review. */
  toReview: number | null;
  topStocked: {
    id: number;
    name: string;
    strength: string | null;
    unit: string | null;
    total: number;
    packSize: number;
  }[];
  low: {
    id: number;
    name: string;
    strength: string | null;
    unit: string | null;
    total: number;
    reorderLevel: number;
    status: StockStatus;
  }[];
  activity: MoveRow[];
  /** How much each app holds, for the Admin's and the CEO's page of apps. Null for others. */
  apps: { customers: number; toReview: number; channels: number; people: number } | null;
};

export type SearchResult = {
  medicines: { id: number; name: string; strength: string | null; sku: string | null }[];
  /** A doctor's PRC number with him (29 Nov). */
  customers: { id: number; name: string; kind: CustomerKind; city: string | null; code?: string; prc?: string | null }[];
  /** Orders by code or customer PO, among those the person may read. */
  orders: { id: number; code: string; customer: string; status: string }[];
  /** People by name or seat login: anyone (29 Nov; HR everyone, also by email and employee ID). */
  people: {
    id: number;
    name: string;
    title: string | null;
    login: string | null;
    seatId: number | null;
    team: string | null;
    /** HR's search only: the employee ID, and whether they have left. */
    employeeCode?: string | null;
    left?: boolean;
    /** What pressing them opens (29 Nov): their page (the CEO, the Admin, a lead's own team), else a
     *  chat with them: the one already open (`threadId`), or a new one. */
    opens?: "page" | "chat";
    threadId?: number | null;
  }[];
  /** This CRM's invoices by number, among the customers the person may see; each opens its order (29 Nov). */
  invoices: { id: number; code: string; orderId: number; orderCode: string; customer: string; status: string }[];
  /** Online desk cases by their code or the website's number for them (2MG-100102, RX-100082), for
   *  whoever reads the desk (19 Dec 2026). */
  cases: { id: number; code: string; name: string; state: string; webRef: string | null }[];
};

// ---- The company's flow, live (overview/flow.ts, 8 Dec 2026) ----

/** One figure of a box on the company's flow, and the list it opens (null: a link, no figure). */
export type FlowLine = {
  label: string;
  count: number | null;
  to: string;
  /** The figure is money, in centavos. */
  money?: boolean;
  tone?: "warn" | "bad" | "good";
};

/** A box of the chart: its big figure, what it is, its lines. `seen` false: not this person's to read. */
export type FlowNode = { count: number | null; sub: string; lines: FlowLine[]; seen: boolean; money?: boolean };

/** A place of the company tree on the flow: a business, line, team or department, by its name. */
export type FlowPlace = FlowNode & {
  id: number;
  name: string;
  kind: OrgUnitKind;
  /** Its sales channel's code (PAP, ONLINE, HOSP…), when it has one. */
  channel: string | null;
  /** The place above it on the flow; null for a top place (right under the company). */
  parentId: number | null;
  /** The top place it is part of. */
  top: number;
  depth: number;
  /** The kinds of seat in it and under it (medrep, finance, …). */
  jobs: Role[];
};

export type CompanyFlow = {
  today: string;
  /** Every place of the company tree, top places first, each followed by those under it. */
  places: FlowPlace[];
  /** When it was read (ISO). */
  at: string;
  nodes: Record<string, FlowNode>;
  /** What the lines out of the Online desk carry: enquiries handed to PAP, enquiries that became an order. */
  edges: { deskToPap: number; deskToOrders: number };
};
