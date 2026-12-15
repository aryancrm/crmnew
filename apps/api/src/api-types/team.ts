// What the API sends and takes: team. All of them are re-exported by ../types.ts.
import type { CustomerKind } from "./customers";
import type { OrderStatus } from "./orders";
import type { OrgUnitKind } from "./org";

// ---- A team lead's (or head's) team: each seat under them, its month and its open work. ----

/** One seat under the lead: who sits in it (or nobody), its figures for the days picked, and
 *  where its orders stand now. */
export type TeamSeatCard = {
  seatId: number;
  login: string | null;
  unitId: number;
  title: string;
  moduleLabel: string;
  lead: boolean;
  area: { name: string; cities: string[] } | null;
  person: {
    id: number;
    name: string;
    phone: string | null;
    email: string | null;
    since: string;
  } | null;
  /** Someone covering the seat until a day. */
  acting: { name: string; until: string | null } | null;
  /** The holder's monthly targets, shared out over the days picked. */
  target: number | null;
  /** Invoiced in the days picked (what the target counts), and today. */
  sold: number;
  today: number;
  /** Money received in the days picked (points left out). */
  collected: number;
  placed: number;
  placedValue: number;
  delivered: number;
  /** Customers of its area added in the days picked. */
  newCustomers: number;
  /** Sold each day of the days picked, for a small chart. */
  spark: number[];
  /** Open orders by where they stand now. */
  stages: {
    management: number;
    finance: number;
    dispatch: number;
    road: number;
    held: number;
    sentBack: number;
  };
  /** The open order waiting longest at its step; `minutes` as Speed counts it (a desk's in working
   *  hours, the road's on the clock, 29 Nov). */
  oldest: { status: OrderStatus; since: string; minutes?: number } | null;
  owed: number;
  /** Of `owed`, the guarantee letters' money the agencies haven't paid yet (team/owed.ts, 29 Nov):
   *  named apart, the agency's, not the patients' own debt. */
  agencyOwed?: number;
  overdue: number;
  customers: number;
  lastOrderAt: string | null;
};

/** The customers of a lead's team or of one box of it (19 Nov): each with its buying, the usual
 *  gap between its orders, what it owes and the last call; counted by state and by city. */
export type TeamAccounts = {
  today: string;
  counts: {
    accounts: number;
    /** Bought this month. */
    buying: number;
    /** First order ever this month. */
    new: number;
    due: number;
    late: number;
    stopped: number;
    lost: number;
    /** Called at least once (a call logged on the account). */
    called: number;
  };
  /** Where they buy: the cities with the most sold in the last 12 months. */
  cities: { city: string; accounts: number; soldYear: number }[];
  rows: {
    customerId: number;
    name: string;
    kind: string;
    city: string | null;
    /** Who holds the seat of the customer's area in the team. */
    seller: string | null;
    /** The customer's HQ (TAFT, ON SITE), shown before the seller (PLAN 276). */
    hq: string | null;
    firstOn: string | null;
    lastOrderOn: string | null;
    since: number | null;
    usual: number | null;
    soldMonth: number;
    soldYear: number;
    owed: number;
    overdue: number;
    lastCallOn: string | null;
    lastOutcome: string | null;
    /** never ordered · new this month · due within a week · late (past 1.5× its gap) · stopped (90+
     *  days) · lost (180+) · ok. */
    state: "never" | "new" | "due" | "late" | "stopped" | "lost" | "ok";
  }[];
};

/** Something under the lead that needs them, the most urgent first. */
export type TeamNeed = {
  kind: "sent_back" | "held" | "late" | "overdue" | "vacant" | "score";
  orderId: number | null;
  code: string | null;
  customer: string | null;
  customerId: number | null;
  /** Whose seat it is: the person, else the seat's title and area. */
  who: string;
  seatId: number | null;
  why: string;
  /** Since when it has waited. */
  since: string | null;
  amount: number | null;
  /** How long an order has waited at its step (late) or to be fixed (sent back), as Speed counts it:
   *  working hours, the road's on the clock (29 Nov). None for the rest. */
  minutes?: number | null;
};

export type TeamStep = "management" | "finance" | "dispatch" | "road";

export type TeamBoard = {
  today: string;
  /** The days picked (Manila), both included, and how much of them has gone (for the pace). */
  from: string;
  to: string;
  days: number;
  pace: number;
  /** The last day the targets count to: the month's end for this month so far (the month's whole
   *  target, as My KPIs shows it), else the last day picked (PLAN 273). */
  targetTo: string;
  /** Who is looking, and the boxes their team is in (for a head, several teams). */
  lead: { name: string; title: string | null; units: string[]; covering: string[] };
  /** The box looked at (one asked for, or the company for the CEO). */
  viewing: string | null;
  /** The top boxes of the view, and the line from the top down to the one looked at. */
  rootIds: number[];
  path: { id: number; name: string }[];
  units: {
    id: number;
    name: string;
    kind: OrgUnitKind;
    parentId: number | null;
    leadSeatId: number | null;
    /** The sales tracker's channel the box is part of (RX Business … MT), null outside sales. */
    division: string | null;
    /** The channel's name as the target sheet writes it, when the box's seats are all on one (B2B
     *  for the B2B Telesales box, BID for Government Bidding); null otherwise. */
    sheetName?: string | null;
  }[];
  seats: TeamSeatCard[];
  needs: TeamNeed[];
  totals: {
    target: number | null;
    sold: number;
    today: number;
    collected: number;
    placed: number;
    placedValue: number;
    delivered: number;
    newCustomers: number;
    waiting: number;
    stopped: number;
    owed: number;
    overdue: number;
    /** Paid in advance on the seats' orders, the money Finance hasn't checked yet: not in `owed`
     *  (dues.ts), said apart beside it (29 Nov). */
    awaitingCheck?: { amount: number; orders: number };
    /** Of `owed`, the guarantee letters' money the agencies haven't paid yet (29 Nov). */
    agencyOwed?: number;
    vacant: number;
    people: number;
  };
  stagesNow: TeamSeatCard["stages"];
  /** Each day picked: sold (invoiced), placed (value) and collected. */
  daily: { day: string; sold: number; placed: number; collected: number }[];
  /** `id`: the medicine's own page, when the line is tied to one (a Zoho line may not be). */
  topMedicines: { id?: number | null; name: string; qty: number; value: number }[];
  byKind: { kind: CustomerKind; customers: number; orders: number; value: number }[];
  /** How long orders stood at each step, for those that left it in the days picked: each order's
   *  passes added up, in working minutes (the road's on the clock), averaged over the orders, as
   *  Speed counts (29 Nov). */
  stepTimes: { step: TeamStep; minutes: number; orders: number }[];
  /** The open order (at a desk or on the road) waiting longest now, in Speed's minutes: the Home's
   *  "oldest" (29 Nov). */
  oldestOpen?: { status: OrderStatus; since: string; minutes: number } | null;
};

/** The map's territories: each area in view, the map shapes its cities cover, its seat and lead. */
export type TeamTerritories = {
  territories: {
    seatId: number;
    title: string;
    areaId: number;
    area: string;
    channel: string | null;
    cities: string[];
    holder: string | null;
    /** Who the seat reports to (its lead's holder). */
    lead: string | null;
    /** The places its cities read as, and the map's shapes (PSGC codes) they cover. */
    places: string[];
    shapes: string[];
    /** Names that couldn't be read as a place: a person puts them right on the area. */
    unread: string[];
  }[];
};
