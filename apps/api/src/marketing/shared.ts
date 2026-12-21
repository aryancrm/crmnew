// Marketing activities (MKTG): what the screens and the server share. The lists, the words and the
// sums are the old Getmeds system's (docs/FROM-GETMEDS-SYSTEM.md 1), so the team's forms read as they
// did. Money in whole centavos.

/** "Type of activity", from the old Google Form; "Other" takes a text, kept as "Other: …". */
export const ACTIVITY_TYPES = [
  "Breakfast",
  "Flight Ticket",
  "Hotel Accommodation",
  "Registration for Convention",
  "RTD",
  "Dine Out",
  "Convention Sponsorship",
  "Product Presentation",
  "Vehicle Sponsorship",
  "Team Building Sponsorship",
  "Food Sponsorship",
  "Product Inclusion Fee",
  "Post Graduate Sponsorship",
  "Birthday Activity",
  "Snack Attack",
  "Anniversary Sponsorship",
] as const;

/** What the fund is for. */
export const REQUEST_TYPES = {
  cash_advance: "Cash advance",
  reimbursement: "Reimbursement",
  sponsorship: "Sponsorship",
} as const;
export type RequestType = keyof typeof REQUEST_TYPES;

/** Bank name suggestions (another may be typed). */
export const BANK_NAMES = ["BDO", "BPI", "Metrobank", "Landbank", "PNB", "Security Bank", "UnionBank", "RCBC", "China Bank", "EastWest", "Maybank", "PSBank", "AUB", "Robinsons Bank", "GCash", "Maya"];

/** The expected return of an activity: its fund × 10. */
export const ROI_TARGET_MULTIPLIER = 10;

export type MaStatus =
  | "pending_approval"
  | "returned"
  | "rejected"
  | "withdrawn"
  | "for_finance"
  | "advance_posted"
  | "liquidation_submitted"
  | "awaiting_receipt"
  | "closed";

export const STATUS_WORDS: Record<MaStatus, string> = {
  pending_approval: "Waiting for approval",
  returned: "Returned for revision",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  for_finance: "With Finance",
  advance_posted: "Released, to liquidate",
  liquidation_submitted: "Liquidation with Finance",
  awaiting_receipt: "Waiting for the receipt",
  closed: "Closed",
};

export type StepKind = "team_lead" | "head" | "management" | "person";
export const STEP_KINDS: Record<StepKind, string> = {
  team_lead: "The requester's Team Lead",
  head: "The requester's Head",
  management: "Management",
  person: "A named person",
};
export type Level = "medrep" | "team_lead" | "head" | "other";
export const LEVELS: Record<Level, string> = { medrep: "MedRep", team_lead: "Team Lead", head: "Head", other: "Anyone else" };

export type MaFileKind = "request" | "receipt" | "acknowledgement" | "liquidation";

/** MKTG-0001 and its liquidation LIQ-0001. */
export const mktgCode = (n: number) => `MKTG-${String(n).padStart(4, "0")}`;
export const liqCode = (n: number) => `LIQ-${String(n).padStart(4, "0")}`;

// ------------------------------------------------------------------ the sums (old B/services/romi.js)

export type RomiProduct = { price: number; discountPct: number; qty: number; vatPct: number; unitCost: number | null };
export type Romi = {
  /** Net sales (VAT out, after the discount and the goods expected back), centavos. */
  revenue: number;
  /** Cost of the goods (VAT out), centavos; null when a product has no cost. */
  cogs: number | null;
  grossProfit: number | null;
  netContribution: number | null;
  /** Return on marketing investment, %; null when it can't be worked out. */
  romiPct: number | null;
  /** Return on ad spend: revenue ÷ fund. */
  roas: number | null;
  /** The fund × 10. */
  expectedReturn: number;
  /** What a value is missing for, when one is. */
  missing: string[];
};

const round2 = (value: number) => Math.sign(value) * Math.round(Math.abs(value) * 100) / 100;

/** The expected ROMI of a request: per product, net unit price = price × (100 − discount%) ÷ (100 +
 *  VAT%); qty after returns = qty × (1 − returns%); revenue = net unit price × qty after returns;
 *  COGS = cost ÷ (1 + VAT) × qty after returns (the cost includes VAT). */
export function romiOf(fund: number, returnsPct: number, products: RomiProduct[]): Romi {
  const missing: string[] = [];
  let revenue = 0;
  let cogs: number | null = 0;
  for (const [at, one] of products.entries()) {
    const after = one.qty * (1 - returnsPct / 100);
    revenue += ((one.price * (100 - one.discountPct)) / (100 + one.vatPct)) * after;
    if (one.unitCost === null) {
      missing.push(`product ${at + 1}'s cost`);
      cogs = null;
    } else if (cogs !== null) cogs += (one.unitCost / (1 + one.vatPct / 100)) * after;
  }
  revenue = Math.round(revenue);
  const cogsR = cogs === null ? null : Math.round(cogs);
  const gross = cogsR === null ? null : revenue - cogsR;
  const net = gross === null ? null : gross - fund;
  return {
    revenue,
    cogs: cogsR,
    grossProfit: gross,
    netContribution: net,
    romiPct: fund > 0 && net !== null && products.length ? round2((net / fund) * 100) : null,
    roas: fund > 0 && products.length ? round2(revenue / fund) : null,
    expectedReturn: fund * ROI_TARGET_MULTIPLIER,
    missing,
  };
}

/** The clients' targets split evenly by centavos: each the floor of total ÷ n, the last the rest. */
export function evenTargets(total: number, n: number): number[] {
  if (n <= 0) return [];
  const each = Math.floor(total / n);
  return Array.from({ length: n }, (_, at) => (at === n - 1 ? total - each * (n - 1) : each));
}

/** A commitment date: the end date + N months, kept within the month (31 Jan + 1 → 28/29 Feb). */
export function commitmentDate(endDate: string, months: number): string {
  const [y, m, d] = endDate.split("-").map(Number) as [number, number, number];
  const monthIndex = m - 1 + months;
  const year = y + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

// ------------------------------------------------------------------ what the pages read

export type MaListRow = {
  id: number;
  code: string;
  title: string;
  department: string;
  requester: string;
  startDate: string;
  endDate: string;
  fund: number;
  status: MaStatus;
  /** Whose approval it waits on, when it does. */
  waitingOn: string | null;
  /** Its liquidation is due (released, the end date passed, not filed). */
  liquidationDue: boolean;
  mine: boolean;
  mineToApprove: boolean;
};

export type MaList = {
  rows: MaListRow[];
  counts: { waiting: number; returned: number; finance: number; liquidation: number; closed: number; toApprove: number };
  can: { file: boolean; finance: boolean; settings: boolean };
};

export type MaStepRow = {
  id: number;
  round: number;
  n: number;
  label: string;
  kind: StepKind;
  person: string | null;
  status: "waiting" | "pending" | "approved" | "returned" | "rejected" | "skipped" | "cancelled";
  skipReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  via: "app" | "email" | null;
  linkExpires: string | null;
};

export type MaDetail = {
  id: number;
  code: string;
  liqCode: string;
  round: number;
  status: MaStatus;
  requester: { id: number; name: string };
  level: Level;
  department: { id: number; name: string };
  area: string | null;
  dateNeeded: string | null;
  types: string[];
  title: string;
  purpose: string;
  description: string;
  personnelIncluded: string | null;
  targetClient: string;
  targetLocation: string;
  attendees: number;
  startDate: string;
  endDate: string;
  fundRequested: number;
  fundApproved: number | null;
  fundReason: string | null;
  returnsPct: number;
  roiRemarks: string;
  requestType: RequestType;
  bank: { accountName: string | null; accountNumber: string | null; bankName: string | null };
  financeNote: string | null;
  released: { at: string; by: string | null; amount: number; journal: string | null } | null;
  clients: { customerId: number; name: string; kind: string; target: number; commitmentDate: string }[];
  products: { medicineId: number | null; name: string; price: number; discountPct: number; qty: number; vatPct: number; unitCost: number | null }[];
  /** Cost, COGS and gross profit only for Finance, Management and the Admin. */
  romi: Romi;
  files: { id: number; kind: MaFileKind; name: string; mime: string; size: number; at: string }[];
  steps: MaStepRow[];
  events: { id: number; round: number | null; action: string; by: string | null; as: string | null; via: string | null; note: string | null; at: string }[];
  liquidation: { status: "submitted" | "returned" | "posted"; spent: number; remarks: string | null; submittedAt: string; returnedNote: string | null; journal: string | null } | null;
  can: {
    decide: boolean;
    /** Approve at another amount: the Head's step (or the last when there is no Head step). */
    otherAmount: boolean;
    resubmit: boolean;
    withdraw: boolean;
    resend: boolean;
    financeReturn: boolean;
    release: boolean;
    liquidate: boolean;
    liquidationDecide: boolean;
    addReceipt: boolean;
    seeCost: boolean;
  };
};

export type MaChoices = {
  departments: { id: number; name: string; commitmentMonths: number }[];
  /** The requester's team's department, locked for them when the Admin tied one. */
  myDepartment: { id: number; locked: boolean } | null;
  team: { id: number; name: string }[];
  activityTypes: readonly string[];
  bankNames: string[];
};

export type MaSettings = {
  departments: { id: number; name: string; active: boolean; commitmentMonths: number; units: { id: number; name: string }[] }[];
  routes: { scope: string; scopeName: string; steps: { n: number; label: string; kind: StepKind; personId: number | null; person: string | null; appliesTo: Level[] | null }[] }[];
  units: { id: number; name: string }[];
  people: { id: number; name: string }[];
};

/** The approval link page (no sign-in): what the approver reads before deciding. */
export type MaLinkPage =
  | { state: "invalid" | "expired" | "decided" | "closed"; code: string | null; message: string }
  | { state: "open"; step: { label: string; approver: string }; request: MaDetail; canOtherAmount: boolean };
