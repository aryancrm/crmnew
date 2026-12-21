// What the API sends and takes: targets. All of them are re-exported by ../types.ts.
import type { OrderStatus } from "./orders";

// ---------------------------------------------------------------- sales against target

/** Where a figure stands against the month's pace: on (at or past where the days gone put it),
 *  behind, far behind (under half of that, once a fifth of the month has gone), none without a
 *  target. */
export type PaceTone = "on" | "behind" | "far" | "none";

/** The month a page is about: which, how far through it, and today. */
export type MonthFacts = {
  month: string;
  monthLabel: string;
  today: string;
  /** It is this month (its figures still move). */
  running: boolean;
  /** How far through the month (0–1; 1 for a month gone by). */
  pace: number;
  daysLeft: number;
  /** Days picked instead of a month (Today, This week, from–to): the figures count those days and
   *  the targets are shared out over them. */
  range?: { from: string; to: string; label: string };
};

/** One seller's month: target, what was sold (invoiced), today's, what was placed. */
export type SellerFigures = {
  personId: number;
  name: string;
  /** Their current picture's id (My profile), else null. */
  photo: number | null;
  roleLabel: string;
  title: string | null;
  area: string | null;
  channel: string | null;
  reportsToId: number | null;
  /** How far under the page's top person (0 = directly under). */
  depth: number;
  target: number | null;
  sold: number;
  today: number;
  /** Orders placed in the month (not drafts, not cancelled), and their value. */
  placed: number;
  placedValue: number;
  /** Orders waiting for Management or Finance now; orders on hold or sent back now. */
  waiting: number;
  held: number;
  pct: number | null;
  tone: PaceTone;
};

export type TeamSales = MonthFacts & {
  /** Whose team it is ("the company" for the Admin and the CEO). */
  lead: { name: string; title: string | null; channel: string | null } | null;
  total: {
    target: number | null;
    sold: number;
    today: number;
    placed: number;
    placedValue: number;
    pct: number | null;
    tone: PaceTone;
  };
  people: SellerFigures[];
  /** The team's orders stopped now: on hold, in exception or sent back. */
  stopped: {
    id: number;
    code: string;
    customer: string;
    medrep: string;
    status: OrderStatus;
    statusLabel: string;
    reason: string | null;
  }[];
  can: { setTargets: boolean };
};

export type ChannelFigures = {
  id: number;
  code: string;
  name: string;
  head: string | null;
  /** The business the channel is under on the Company tree (the sheet's channels, 22 Nov). */
  business?: string | null;
  /** People in the channel's seats and the customers in their areas (the sheet's channels). */
  people?: number;
  customers?: number;
  target: number | null;
  sold: number;
  today: number;
  pct: number | null;
  tone: PaceTone;
};

export type CeoAlert = {
  kind: "channel" | "orders" | "money" | "stock" | "refunds" | "customers";
  text: string;
  note: string | null;
  href: string;
  tone: "bad" | "warn";
};

/** The company at a glance, on the CEO's Home (overview/company.ts). Money in centavos. */
export type CompanyGlance = {
  today: string;
  departments: { name: string; people: number }[];
  working: { in: number; all: number };
  /** Everyone in the departments, each person once (someone in two departments counts in each
   *  department's bar, once here; 29 Nov). */
  people?: number;
  channels: { code: string; name: string; target: number; sold: number }[];
  days: { day: string; amount: number }[];
  /** `id`: the person, customer or medicine, so its bar opens its page (none: sales tied to no seat). */
  sellers: { id: number | null; name: string; amount: number }[];
  customers: { id: number; name: string; amount: number }[];
  medicines: { id: number; name: string; amount: number }[];
  /** The Online desk's enquiries (its list's): this month's by source, all of them, waiting for a
   *  reply now, this month's that became orders, this month's; and PAP's cases this month, apart
   *  (29 Nov: they were counted in without being on the list). */
  enquiries: { bySource: { source: string; count: number }[]; all: number; waiting: number; ordered: number; month: number; pap?: number };
  orders: { status: string; count: number }[];
  /** Every warehouse holding stock, the most first; `id` so its line opens that warehouse's stock. */
  /** Each warehouse holding stock: the pieces that can be sold and their cost, and the expired pieces beside them. */
  stock: { id?: number; name: string; value: number; pieces: number; expired?: number }[];
  kinds: { kind: string; count: number }[];
  /** Who came in today and when (Aryan, 19 Nov: "who came late, who came early, in colour"). */
  attendance: {
    /** A working day, so far: in on time, in late, not in yet (no leave), on leave. */
    onTime: number;
    late: number;
    notIn: number;
    onLeave: number;
    /** The same, department by department (the chart's top boxes). */
    departments: { name: string; onTime: number; late: number; notIn: number; onLeave: number }[];
    /** The first in today, and the ones in late (minutes past their start and grace). */
    first: { name: string; title: string | null; at: string }[];
    lateList: { name: string; title: string | null; at: string; minutes: number }[];
    /** This week's working days so far: in on time, late, not in. */
    week: { day: string; onTime: number; late: number; notIn: number }[];
  };
};

export type CeoHome = MonthFacts & {
  sales: {
    target: number | null;
    achieved: number;
    today: number;
    /** Payments received in the month. */
    collected: number;
    /** Collected over the same days of the month before (a month gone by: the whole month before). */
    collectedBefore: { amount: number; from: string; to: string };
    pct: number | null;
    tone: PaceTone;
    channels: ChannelFigures[];
  };
  money: {
    owed: number;
    overdue: number;
    lateCustomers: number;
    refundsOwed: number;
    /** Cash on delivery out with the couriers: shipped, not paid yet. */
    codOnTheRoad: number;
    /** Cash on delivery whose goods aren't delivered yet (owed once delivered; not in `owed`). */
    onDelivery: number;
    /** Paid in advance, the money Finance hasn't checked yet (not owed till then, 29 Nov), and on how
     *  many orders: said apart on the "Customers owe us" card. */
    awaitingCheck?: { amount: number; orders: number };
    /** Of what is owed, the guarantee letters' money the agencies haven't paid yet (dues.ts's
     *  gl_waiting), in all and patient by patient: the agency's, not the patient's debt (29 Nov). */
    agency?: { amount: number; customers: { customerId: number; amount: number; agency: string | null }[] };
    /** Ordered from suppliers, not received yet (landed, in pesos). */
    purchasesOpen: number;
    purchasesValue: number;
    /** Suppliers' unpaid bills and what is left on them, in centavos (29 Nov: without the openings,
     *  so the figure is what the bills list holds). */
    billsOpen: number;
    billsValue: number;
    /** What Zoho Books had us owing suppliers before its bills (their opening balances), and how
     *  many suppliers: said apart from the bills (29 Nov). */
    openingPayables?: { amount: number; suppliers: number };
  };
  orders: {
    awaiting: number;
    finance: number;
    onHold: number;
    stuck: number;
    oldestHours: number | null;
    /** The same wait in office hours, as Speed counts it (29 Nov). */
    oldestMinutes?: number | null;
    today: number;
  };
  dispatch: { toPack: number; toShip: number; onTheWay: number; deliveredToday: number };
  stock: { medicines: number; out: number; low: number; expiring: number; value: number | null };
  customers: { total: number; toReview: number };
  people: { total: number; sellers: number; withoutTarget: number };
  alerts: CeoAlert[];
};

/** The company tree's data, in the shape the old CRM's tree draws (centavos; ids as text). */
export type CompanyTreeData = {
  month: string;
  today: string;
  asOf: string | null;
  company: string;
  ceo: string | null;
  ceoId: string | null;
  channels: {
    id: string;
    code: string;
    name: string;
    head: string | null;
    headId: string | null;
    sort: number;
    crmAchieved: number;
    crmToday: number;
  }[];
  territories: {
    id: string;
    name: string;
    hq: string | null;
    channelId: string;
    manager: string | null;
    managerId: string | null;
    holder: string | null;
    holderId: string | null;
    note: string | null;
    target: number;
    achieved: number;
    today: number;
    sort: number;
  }[];
  people: {
    id: string;
    name: string;
    code: string | null;
    department: string | null;
    position: string | null;
    reportsToId: string | null;
    status: string;
    hasLogin: boolean;
    userId: string | null;
    rep: boolean;
  }[];
};
