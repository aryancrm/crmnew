// What the API sends and takes: checks. All of them are re-exported by ../types.ts.
import type { CustomerKind } from "./customers";
import type { IncentiveOf } from "./incentives";
import type { DeductionKind } from "./finance";
import type { LeadSource } from "./online";
import type { OrderStage, OrderStatus } from "./orders";

// ---------------------------------------------------------------- data checks

export type DataCheck = {
  key: string;
  label: string;
  ok: boolean;
  /** How many things are wrong. */
  count: number;
  /** The first few, by name. */
  problems: string[];
};
export type DataChecks = { at: string; ok: boolean; checks: DataCheck[] };

/** Zoho's salespeople, each with the customers they last sold to, and the seats they can be tied to. */
/** A month's scorecard (Phase 2): the playbook card it is scored on and each KPI's figures. */
export type ScoreCard = {
  month: string;
  recipe: string;
  label: string;
  source: string;
  /** Still running: worked out now; else locked on the 1st. */
  live: boolean;
  lockedOn: string | null;
  upTo: string;
  total: number;
  max: number;
  percent: number;
  capped: boolean;
  kpis: {
    key: string;
    label: string;
    how: string;
    weight: number;
    unit: "%" | "days" | "count";
    value: number | null;
    points: number | null;
    band: string | null;
    next: { value: number; points: number } | null;
    note: string;
  }[];
};

export type ScoreDispute = {
  id: number;
  personId: number;
  person: string;
  month: string;
  kpi: string;
  note: string;
  raisedOn: string;
  state: "open" | "upheld" | "turned_down";
  answer: string | null;
  answeredBy: string | null;
};

export type ScoreYear = {
  /** The locked months of the last year, oldest first. */
  history: { month: string; total?: number; max?: number; percent: number }[];
  average: number | null;
  increment: { percent: number; label: string } | null;
  /** Below 60 two locked months running. */
  pip: boolean;
};

export type MyScore = ScoreYear & {
  personId: number;
  name: string;
  seat: string | null;
  area: string | null;
  month: string;
  today: string;
  card: ScoreCard | null;
  /** A MedRep in the field: their Field work card beside their channel's (PLAN 23). */
  field: ScoreCard | null;
  disputes: ScoreDispute[];
  mine: boolean;
};

/** My KPIs, the hub's way (PLAN 23): a month's sales without VAT against target, and the counts. */
export type KpiFigures = {
  people: number;
  peopleWithTarget: number;
  /** Centavos; a team's includes the empty seats' targets under the lead. */
  target: number | null;
  vacantTarget: number;
  /** Sales without VAT, line by line (centavos). */
  sales: number;
  withVat: number;
  vat: number;
  /** Sales without VAT ÷ target × 100, one decimal; null with no target. */
  percent: number | null;
  ordersInvoiced: number;
  newCustomers: number;
  ordersRaised: number;
  ordersHeld: number;
  /** Placed, not invoiced yet (waiting for Management or held): shown, never counted. */
  waitingOrders: number;
  waitingSales: number;
  /** Sales without VAT each day of the month (centavos), day 1 first; the days not come yet are 0. */
  daily: number[];
};
export type KpiDay = { sales: number; orders: number };
export type KpiPanel = {
  month: string;
  today: string;
  running: boolean;
  /** The day picked (Today, Yesterday, a date), or null for the month only. */
  day: string | null;
  /** incentive: the month's sales incentive by the CEO's slabs (null with no plan or no target). */
  own: (KpiFigures & { enteredForOthers: number; enteredForMe: number; incentive: IncentiveOf | null }) | null;
  team: (KpiFigures & { label: string }) | null;
  ownDay: KpiDay | null;
  teamDay: KpiDay | null;
  /** The day's invoices behind the sales (a seller's own; a lead's or the CEO's, the team's). */
  dayOrders: { orderId: number | null; code: string; invoice: string; customer: string; sales: number; person: string | null }[];
};

/** The CEO's Home: the month's KPI picture of the whole company (PLAN 23). */
export type CompanyScores = {
  month: string;
  today: string;
  live: boolean;
  /** People with a card this month (sellers and leads). */
  scored: number;
  /** The sellers' cards, averaged (percent of each card's maximum). */
  average: number | null;
  leadsAverage: number | null;
  below60: number;
  best: CompanyScorePerson[];
  lowest: CompanyScorePerson[];
  /** Each kind of card (Hospital CHC, Rx CHC, Field work…) and its average. */
  kinds: { recipe: string; label: string; people: number; average: number; interim: boolean }[];
  field: { people: number; average: number | null };
  /** Questions on locked figures still open. */
  questions: number;
};
export type CompanyScorePerson = { personId: number; name: string; title: string; unit: string; card: string; recipe: string; percent: number; lead: boolean };

export type TeamScores = {
  month: string;
  today: string;
  rows: (ScoreYear & {
    seatId: number;
    title: string;
    area: string | null;
    unit: string;
    personId: number | null;
    name: string | null;
    card: ScoreCard | null;
    field: ScoreCard | null;
  })[];
  disputes: ScoreDispute[];
};

export type ReorderState = "soon" | "due" | "late" | "at_risk" | "lost";

/** Customers to call: who is due to reorder against their usual gap, who is late or slipping. */
export type Reorders = {
  today: string;
  state: ReorderState;
  kind: CustomerKind | null;
  counts: { state: ReorderState | "ok"; customers: number; lastValue: number }[];
  rows: {
    customerId: number;
    name: string;
    kind: CustomerKind;
    city: string | null;
    phone: string | null;
    area: string | null;
    seller: string | null;
    lastOn: string;
    orders: number;
    /** Their usual days between orders. */
    usual: number;
    since: number;
    /** When they should need more: the day a person set, else the last order plus the usual gap. */
    expectedOn: string;
    /** The day a person set (it counts until their next order), who set it, and their note. */
    setOn: string | null;
    setBy: string | null;
    refillNote: string | null;
    /** The field's last visit done there (and by whom), and the next one planned. */
    lastVisitOn: string | null;
    lastVisitBy: string | null;
    nextVisitOn: string | null;
    lastTotal: number;
    /** The medicines of their latest order. */
    lastItems: string | null;
  }[];
  /** For a lead or above: per area, how its customers stand. By seller (29 Nov, decision 9): each
   *  seller's list (whoever sold the customer's last order; one with no order here stays with their
   *  HQ's seat), its HQ (`area`; "Own line" for a lead's own, no `areaId`), whose it is (`sellerId`),
   *  and its Next refills (`handSet`, the days set by hand, as that seller's own tab counts them). */
  areas: { areaId: number | null; area: string; seller: string | null; sellerId?: number | null; handSet?: number; soon?: number; due: number; late: number; atRisk: number; lost: number; ok: number }[];
  /** Whose customers these are: the seat's area, the teams led, the online desk, the company. */
  scope: { label: string; detail: string };
  /** How many of them have a next refill set by hand that still counts: the Next refills tab
   *  (29 Nov, decision 17). */
  handSet?: number;
};

/** Next refills (Aryan, 29 Nov: "a separate Next refill tab where you could see whose refill is
 *  coming"): the customers of a person's list whose refill day was set by hand and still counts,
 *  the soonest first. The same rows as Customers to call. */
export type NextRefills = {
  today: string;
  scope: Reorders["scope"];
  rows: Reorders["rows"];
};

/** A customer's next refill: the day a person set (until their next order), else the suggestion. */
export type Refill = {
  /** Their last order, this CRM's or the old system's; null with none. */
  lastOn: string | null;
  orders: number;
  /** Their usual days between orders (28 with one order). */
  usual: number;
  /** The last order plus the usual gap. */
  suggestedOn: string | null;
  /** The day a person set, who and when, and their note; null when none counts. */
  setOn: string | null;
  note: string | null;
  setBy: string | null;
  setAt: string | null;
  /** The day that counts: the one set, else the suggestion. */
  nextOn: string | null;
  canSet: boolean;
};

/** A seller's pulse for today: four numbers, each with its light. */
export type Pulse = {
  today: string;
  /** The working day before today, for "an invoice yesterday?". */
  lastDay: string;
  tiles: { key: string; label: string; value: string; sub: string; tone: "green" | "amber" | "red" | "none"; to: string }[];
};

/** Money to collect, customer by customer, by the age of the oldest unpaid invoice. */
export type Collections = {
  today: string;
  /** Every owing customer's: the total, how many owe (the list may show only the oldest 300). */
  total: number;
  /** Of the total, what is owed on invoices past their due date (every owing customer's too). */
  pastDue: number;
  customers: number;
  /** Cash on delivery on its way (invoiced, not delivered yet): not owed until delivered (15 Nov),
   *  so kept apart from the total, as the CEO's Home keeps it; and on how many orders (28 Nov). */
  onDelivery: { amount: number; orders: number };
  /** Paid in advance, the money Finance hasn't checked yet (29 Nov): not owed till then (dues.ts),
   *  kept out of the total and said apart, with how many orders. */
  awaitingCheck?: { amount: number; orders: number };
  /** Of the total, the guarantee letters' money the agencies haven't paid yet (dues.ts's gl_waiting),
   *  on how many patients: the agency's, not the patient's own debt (29 Nov). */
  agency?: { amount: number; customers: number };
  /** ?gl=1: the list holds only the patients with that money (Javed's Guarantee letters card). */
  gl?: boolean;
  buckets: { key: "ok" | "d60" | "d75" | "d90"; label: string; amount: number }[];
  rows: {
    customerId: number;
    customer: string;
    kind: CustomerKind;
    phone: string | null;
    owed: number;
    invoices: number;
    oldestCode: string;
    /** The CRM's own order of the oldest invoice; empty for one that came from Zoho. */
    oldestOrderId: number | null;
    /** Where the oldest invoice opens: its order here, or Zoho's invoice in the books. */
    oldestHref: string;
    oldestOn: string;
    /** Days since the oldest unpaid invoice. */
    age: number;
    /** Days past the latest due date passed. */
    daysLate: number;
    seller: string | null;
    /** The HQ it was sold from (TAFT, ON SITE): the order's seat's; a Zoho invoice's, its
     *  customer's (PLAN 266). None for a lead's own sale. */
    hq: string | null;
    flag: "ok" | "d60" | "d75" | "d90";
    /** Of what they owe, a guarantee letter's money the agency hasn't paid yet (29 Nov): the
     *  company's to collect (26 Nov), but the agency's, not the patient's. */
    glOwed?: number;
    /** That agency, in a word (PCSO, DSWD). */
    glAgency?: string | null;
    /** The same in words for any list of owers ("The agency pays: PCSO's guarantee letter"); null
     *  when none of it is a letter's. Javed's Biggest owers can show it as it is. */
    note?: string | null;
  }[];
  scope: string;
  /** One age box picked (?age=): the list holds only its customers; the total and boxes all. */
  age?: "ok" | "d60" | "d75" | "d90" | null;
  /** How many customers the list holds with the box picked (every owing customer without one). */
  listed?: number;
};

export type HuddleNumbers = { sales: number; collected: number; visits: number; invoiced: boolean };

/** The 7 PM huddle a seller declares: the day's numbers from the data, and what they declared. */
export type Huddle = {
  day: string;
  /** Whom it is declared to: the person they report to. */
  coach: string | null;
  actual: HuddleNumbers;
  declared: (HuddleNumbers & { blocker: string | null; tomorrow: string | null; at: string }) | null;
};

export type HuddleInput = HuddleNumbers & { blocker?: string | null; tomorrow?: string | null };

/** The coach's view of the team's huddle for a day. */
export type TeamHuddle = {
  day: string;
  today: string;
  declared: number;
  rows: {
    personId: number;
    name: string;
    seat: string;
    area: string | null;
    unit: string;
    actual: HuddleNumbers;
    declared: Huddle["declared"];
    /** No invoice that day. */
    red: boolean;
    /** No invoice three working days running: go with them tomorrow. */
    threeDry: boolean;
  }[];
};

/** A coach's district now: each seller's month so far and tonight's huddle, worst first. */
export type District = {
  today: string;
  month: string;
  /** From the 15th the rescue list counts. */
  rescueOpen: boolean;
  rows: {
    personId: number;
    name: string;
    seatId: number;
    seat: string;
    area: string | null;
    unit: string;
    /** Who leads the seller's team (their DSC). */
    coach: string | null;
    sales: number;
    target: number | null;
    /** Sales against the target on the working-day pace, %. */
    ist: number | null;
    dso: number | null;
    owed: number;
    /** Customers late or at risk against their usual gap, and their share of the area's. */
    lapsed: number;
    lapsedShare: number | null;
    /** Working days so far without an invoice. */
    zeroDays: number;
    workedSoFar: number;
    huddle: { declared: boolean; invoiced: boolean; threeDry: boolean; blocker: string | null } | null;
    rescue: string[];
    needs: string[];
    weight: number;
  }[];
};

/** An Rx CHC's day: the doctor list in tiers, each doctor's light, and their PAP applications. */
export type RxDay = {
  today: string;
  seatId: number | null;
  /** Whether the one reading keeps this doctor list (an Rx CHC puts doctors in tiers); a lead or
   *  head of the prescription business reads his own day only (29 Nov). */
  keepsList: boolean;
  tiers: { tier: 1 | 2 | 3; doctors: number; visitsDue: number; visitsDone: number }[];
  doctors: {
    customerId: number;
    name: string;
    city: string | null;
    phone: string | null;
    specialty: string | null;
    /** On the list in this tier; null for a doctor of the area not listed yet. */
    tier: number | null;
    /** Visits done this month, and due by the tier. */
    visits: number;
    due: number;
    lastVisit: string | null;
    nextVisit: string | null;
    /** The last order that counts for them, Aryan's "count both" (28 Nov): what they bought, or
     *  what a patient they sent bought; this CRM's from the moment placed, and Zoho's history. */
    lastOrder: string | null;
    /** Their next refill: the day set by hand when there is one (until their next order), else by
     *  their usual gap (29 Nov). */
    refillOn: string | null;
    /** The refill day is the one set by hand (29 Nov). */
    refillSet?: boolean;
    /** That last day's orders were patients they sent, none bought themselves (29 Nov). */
    lastSent?: boolean;
    /** Their PRC licence number, when on file (29 Nov). */
    prc?: string | null;
    lastMonth: boolean;
    thisMonth: boolean;
    /** Red: refill within 48 hours or late; yellow: missing from last month; green: the rest. */
    light: "red" | "yellow" | "green";
    /** His usual days between orders, when his own orders give one (the doctor master, 29 Nov:
     *  "every 7 days"); null when it is the 28 days taken for a doctor with one order day. */
    usualGap?: number | null;
  }[];
  /** To chase (29 Nov): the doctors who ordered last month and not yet this month through the seat,
   *  both ways, last month's value the most first: Javed's Doctors card's list for this HQ. */
  chase?: RxChase[];
  pap: {
    /** Open cases with no letter yet. */
    pending: number;
    /** Letters received this month (the score's PAP). */
    approved: number;
    /** What the agencies still owe on these cases' invoices, centavos (29 Nov). */
    owed?: number;
    rows: {
      leadId: number;
      patient: string;
      agency: string | null;
      appliedOn: string | null;
      letterOn: string | null;
      /** 29 Nov, the designer's PAP sheet: the case's state, the letter's amount, its order (number,
       *  total, step), the invoice, what is paid and what the agency still owes, and when. */
      state?: "open" | "lost";
      letterAmount?: number | null;
      orderId?: number | null;
      orderCode?: string | null;
      orderTotal?: number | null;
      orderStatus?: OrderStatus | null;
      orderStep?: string | null;
      invoiceCode?: string | null;
      invoiced?: number | null;
      paid?: number;
      owed?: number;
      dueOn?: string | null;
    }[];
  };
};

/** A doctor to chase (29 Nov): their key (rx/doctors.ts doctorKey), their record when on file, last
 *  month's orders through the seat and their value (centavos), the last order's day. */
export type RxChase = {
  key: string;
  customerId: number | null;
  name: string;
  prc: string | null;
  phone: string | null;
  city: string | null;
  lastOn: string;
  value: number;
  orders: number;
};

/** My doctors' parts of the list (the doctor master, 29 Nov): every doctor, those behind on visits
 *  (to see), refill due (the route's red), buying dropped (To chase's query), not paid yet, new
 *  (first order with us this month), not on my list. */
export type RxDoctorChip = "all" | "toSee" | "refillDue" | "dropped" | "notPaid" | "new" | "notListed";
/** How a doctor buys: his clinic's own orders (dispense), the patients he sent (referral), both. */
export type RxBuyWay = "dispense" | "referral" | "both";

/** My doctors, the list (the doctor master, Aryan 29 Nov: "a separate section for doctors, with the
 *  list of all doctors and the relevant info on each one's bar"): one bar per doctor on the seat's
 *  list or bought through the seats in view (a MedRep's own HQ; a head's team) in the last 12
 *  months. Money is whole centavos; each doctor's figures are Headquarters' rows for those seats
 *  (team/headquarters.ts doctorOrdersWithPending, by the doctor's key). */
export type RxDoctorList = {
  today: string;
  /** This month ("2026-11"). */
  month: string;
  /** Whether the one reading keeps the list (sets a doctor's visits a month); a lead or head
   *  reads his own day only. */
  keepsList: boolean;
  summary: {
    doctors: number;
    /** On my list (with visits a month). */
    listed: number;
    /** The listed doctors' visits this month: done (each at most his visits a month) of due, and
     *  how many doctors at 4, 2 and 1 a month. */
    visits: { done: number; due: number; four: number; two: number; one: number };
    dispense: { value: number; orders: number; doctors: number };
    /** The patients sent this month (each once), and the part a guarantee letter pays. */
    referral: { value: number; orders: number; patients: number; byLetter: number };
    /** Not paid yet over the 12 months (money paid in advance and being checked by Finance apart),
     *  the doctors it is on, and the agencies' part (guarantee letters). */
    notPaid: { value: number; doctors: number; agencies: number };
  };
  /** Each part's count: the very bars whose `in` names it. */
  counts: Record<RxDoctorChip, number>;
  /** The doctors by how they bought in the 12 months. */
  ways: Record<RxBuyWay, number>;
  /** The bars, the one needing him most first (the route's order: refill due, buying dropped, behind
   *  on visits; then the most bought in 12 months). */
  doctors: RxDoctorBar[];
};

export type RxDoctorBar = {
  /** The doctor's key (rx/doctors.ts doctorKey: "cus:<id>"; a name typed on a Zoho order as written). */
  key: string;
  /** His record; null for a name typed on a Zoho order (no page: his orders open instead). */
  customerId: number | null;
  name: string;
  prc: string | null;
  /** The hospital he works at, when on file. */
  hospital: string | null;
  city: string | null;
  phone: string | null;
  /** On the seat's list: the tier as kept (1, 2, 3) and its visits a month (4, 2, 1); null when not. */
  tier: 1 | 2 | 3 | null;
  perMonth: number | null;
  /** His visits this month by the one reading, the last visit (anyone's) and the next planned. */
  visits: number;
  lastVisit: string | null;
  nextVisit: string | null;
  /** This month through the seats: his clinic's orders, and the patients he sent (each once). */
  month: { dispense: { value: number; orders: number }; referral: { value: number; orders: number; patients: number } };
  /** The 12 months to the day, both ways together (Headquarters' two lists added). */
  year: number;
  /** The last six months, his clinic's and his patients', oldest first. */
  months: { month: string; dispense: number; referral: number }[];
  /** How he buys now: this month's way against last month's (doctor-months.ts howHeBuys); `last`,
   *  the way of his latest month with orders when none came this month. */
  buys: { now: RxBuyWay | "none"; before: RxBuyWay | "none"; last: RxBuyWay | null };
  /** How he bought in the 12 months (the Way filter); null with no order. */
  ways: RxBuyWay | null;
  /** His refill (the route's rule): the day, set by hand or by his usual gap, and its light. */
  refillOn: string | null;
  refillSet: boolean;
  usualGap: number | null;
  light: "red" | "yellow" | "green";
  /** Buying dropped: ordered last month, not yet this month through the seats (To chase's query),
   *  last month's value and orders. */
  dropped: { value: number; orders: number } | null;
  /** Still owed on his orders of the 12 months: not paid yet, and money paid in advance that Finance
   *  is checking (not "not paid"); the agencies' part of the not paid. */
  notPaid: number;
  withFinance: number;
  agencies: number;
  /** His guarantee-letter patients: the PAP cases naming him in the 12 months, not closed as lost. */
  pap: number;
  /** His HQs (the Directory, Aryan 30 Nov: the HQ stays, its people change): each with who works it
   *  today ("TAFT · today Marwin Dy"); his own first. Empty for a name typed on a Zoho order. */
  hqs: { hq: string; holder: string | null; own: boolean }[];
  /** The patients he sent in the 12 months, each once. */
  yearPatients: number;
  /** His first order with us (anywhere) came this month, through the seats. */
  isNew: boolean;
  /** The parts of the list he is in. */
  in: RxDoctorChip[];
};

/** Patient Care Groups: enrolled by the Rx CHC, first contact by MD Telesales within 15 minutes. */
export type CareGroups = {
  today: string;
  firstContactMinutes: number;
  counts: {
    waiting: number;
    /** Waiting past the 15 minutes. */
    late: number;
    active: number;
    quiet14: number;
    quiet30: number;
    enrolledToday: number;
    enrolledThisMonth: number;
    /** Of this month's enrolled, those since closed: counted above, not in the list. */
    closedThisMonth: number;
    contactedInTime: number;
    contactedThisMonth: number;
  };
  rows: {
    id: number;
    name: string;
    doctorId: number;
    doctor: string;
    doctorPhone: string | null;
    chc: string;
    /** The CHC's and the telesales' person, for their HQ before their name. */
    chcId: number;
    telesales: string | null;
    telesalesId: number | null;
    patients: number;
    note: string | null;
    enrolledAt: string;
    firstContactAt: string | null;
    lastActivityAt: string | null;
    contactMinutes: number | null;
    waitingMinutes: number | null;
    quietDays: number;
    mine: boolean;
    state: "waiting" | "late" | "active" | "quiet14" | "quiet30";
  }[];
  can: { enrol: boolean; contact: boolean };
};

/** The Country Mentor's field team: each Rx CHC's month so far. */
export type RxField = {
  today: string;
  rows: {
    personId: number;
    name: string;
    seatId: number;
    seat: string;
    area: string | null;
    listed: number;
    visitsDue: number;
    visitsDone: number;
    /** Doctors on the list visited this month, %; null without a list. */
    coverage: number | null;
    newDoctors: number;
    retention: number | null;
    papApproved: number;
    groupsEnrolled: number;
    groupsQuiet: number;
  }[];
};

/** One HQ's doctors (28 Nov, PLAN 261): who sent patients (referral) and who bought (dispense), over
 *  the last 12 months to the day; values in centavos. */
export type HqDoctors = {
  seatId: number;
  month: string;
  day: string;
  referral: HqDoctor[];
  dispense: HqDoctor[];
  /** Each way's orders with no doctor named, in no list above: over the same 12 months and this
   *  month. With the lists they make the way's orders as the Home counts them (28 Nov). */
  noDoctor: Record<"referral" | "dispense", { orders: number; value: number; month: { orders: number; value: number } }>;
};
/** One Online desk HQ's month (Aryan, 28 Nov: MD Telesales' Mary Jane and Rachelle do the Online
 *  desk's work, the orders from Messenger and the websites; no doctor dispense, no doctor referral):
 *  the cases its person took, each counted for whoever worked the HQ on the day it came in. */
export type HqOnline = {
  seatId: number;
  month: string;
  day: string;
  /** The month's cases (enquiries and website orders) and where each stands now. */
  cases: number;
  ordered: number;
  open: number;
  lost: number;
  /** Waiting for a reply now, with whoever works the HQ today. */
  waiting: number;
  /** Where they came from, the most first. */
  sources: { source: LeadSource; label: string; cases: number; ordered: number }[];
  /** The month's cases, the latest first (at most 50). An ordered one opens its order. */
  latest: {
    id: number;
    name: string;
    source: LeadSource;
    label: string;
    websiteOrder: boolean;
    on: string;
    stands: "open" | "ordered" | "lost";
    orderId: number | null;
    orderCode: string | null;
    orderStatus: OrderStatus | null;
    /** The order's total, centavos. */
    value: number | null;
  }[];
};
/** A MedRep's own HQ's doctors (28 Nov, PLAN 31): the lists Javed sees for it, and the HQ's name. */
export type MyHqDoctors = HqDoctors & { hq: string | null };
export type HqDoctor = {
  /** The doctor's key (rx/doctors.ts doctorKey, 29 Nov: their record, "cus:<id>"; a name typed on a
   *  Zoho order as written), for their history. */
  key: string;
  name: string;
  /** The doctor's record and PRC licence number, when on file (29 Nov: one doctor, one record). */
  customerId?: number | null;
  prc?: string | null;
  /** The hospital they work at, when the CRM knows it. */
  hospital: string | null;
  orders: number;
  value: number;
  month: { orders: number; value: number };
  lastOn: string;
  /** Still owed on these orders. */
  pending: number;
};
/** One doctor's whole history in the team (28 Nov): every order through them, newest first. */
export type DoctorHistory = {
  key: string;
  name: string;
  /** The doctor's record and PRC licence number, when on file (29 Nov). */
  customerId?: number | null;
  prc?: string | null;
  hospital: string | null;
  orders: {
    code: string;
    day: string;
    way: "dispense" | "referral" | "other";
    /** Who bought: the doctor (dispense) or the patient they sent (referral). */
    buyer: string | null;
    hq: string | null;
    /** Who works that HQ now: an ON SITE HQ is told apart by them. */
    person: string | null;
    value: number;
    /** What happened to it, in words. */
    status: string;
    pending: number;
    /** This CRM's order, to open it; null for an older one. */
    orderId: number | null;
    /** Invoiced (29 Nov): an order not invoiced yet waits for Management's approval; what is
     *  invoiced and still unpaid is "not paid yet". */
    invoiced?: boolean;
  }[];
  total: { orders: number; value: number; pending: number };
  dispense: { orders: number; value: number };
  referral: { orders: number; value: number };
  /** Orders by neither way (another Source): with the two ways they make the total. */
  other: { orders: number; value: number };
};

/** A team's Headquarters (27 Nov, PLAN 257): each channel's HQs, as the sheet photo lays them out. */
export type Headquarters = {
  month: string;
  /** The day "today" is counted for (the month's last day for a month gone by). */
  day: string;
  channels: {
    unitId: number;
    name: string;
    manager: string | null;
    /** Whether the one looking makes and changes its HQs: its head, the CEO, the Admin (PLAN 264). */
    canChange: boolean;
    hqs: {
      seatId: number;
      /** The HQ in a word (NCL, SL NORTH, ON SITE). */
      hq: string;
      /** Its territory's full name: the Zoho name its sales came under (RX | NCL). */
      zoho: string;
      title: string;
      /** The sign-in ID that goes with the HQ: whoever works it signs in with it (rx4). */
      login: string | null;
      /** An Online desk HQ (MD Telesales' ON SITE, 28 Nov): its work is the enquiries from Messenger
       *  and the websites, not doctors; pressing it shows HqOnline. */
      online: boolean;
      /** The towns it covers, set by the head (28 Nov, PLAN 31). */
      towns: string[];
      personId: number | null;
      /** Who works it now; null when it is empty. */
      person: string | null;
      since: string | null;
      customers: number;
      /** The month's target (the holder's, else the seat's), centavos; null with none set. */
      target: number | null;
      /** Centavos, without VAT: the month to the day, and the day. */
      sold: number;
      today: number;
      /** Who worked it before, latest first. */
      before: { name: string; from: string; to: string }[];
      /** Its hospitals (in its territory, or where its doctors work) and its doctors (Phase 3). */
      hospitals: number;
      doctors: number;
      /** The doctors who wrote this month by either way, each once. */
      doctorsMonth: number;
      /** Over the last 12 months: doctors who bought from us (dispense) and who sent patients
       *  (referral); the month's of each (centavos, the orders' value) and the five bringing most. */
      dispense: { doctors: number; month: { doctors: number; value: number }; top: { name: string; value: number }[] };
      referral: {
        doctors: number;
        month: { doctors: number; patients: number; value: number };
        top: { name: string; value: number }[];
      };
    }[];
    sold: number;
    today: number;
  }[];
  /** A lead's own work in view (28 Nov, "His own line"): what the holder of a lead seat sold
   *  themselves, no HQ; in the page's total. */
  own: { seatId: number; person: string | null; sold: number; today: number }[];
  sold: number;
  today: number;
  /** The running month's prescribing doctors by name (28 Nov, the flow): the very doctors "Doctors
   *  prescribing" counts, each once, the biggest first; the HQs they wrote through (the latest
   *  first), their orders and value (centavos) this month, and whether it is their first month with
   *  us ("New doctors"). Empty for a month gone by. */
  prescribers: MonthPrescriber[];
};

/** A doctor who wrote this month (28 Nov, the flow; a MedRep's My prescriptions too, 29 Nov): their
 *  key (rx/doctors.ts doctorKey), record and PRC licence number when on file, the HQs they wrote
 *  through (the latest first), the month's orders and value (centavos), and whether it is their
 *  first month with us ("New doctors"). */
export type MonthPrescriber = {
  key: string;
  name: string;
  customerId: number | null;
  prc?: string | null;
  hqs: string[];
  orders: number;
  value: number;
  lastOn: string;
  isNew: boolean;
};

/** A head's last six months by way (28 Nov, his plan's point 6): orders placed, as "How the month's
 *  orders came" counts them; centavos. The month so far last. */
export type TeamMonths = {
  months: { month: string; orders: number; value: number; referral: number; dispense: number; online: number; others: number }[];
};

/** The field's doctors this month and last (point 7): who prescribes (each doctor once), new ones
 *  (their first order with us this month), ones who came back (last month and this), and the ones
 *  who ordered last month and not yet this month, the biggest first (at most 10). */
export type TeamDoctorsMonth = {
  thisMonth: number;
  lastMonth: number;
  newDoctors: number;
  cameBack: number;
  /** Ordered last month, not yet this month (that month's orders); the doctor's customer when known. */
  stopped: TeamDoctorLine[];
  /** Ordered last month and again this month (this month's orders), 28 Nov. */
  back: TeamDoctorLine[];
};
export type TeamDoctorLine = {
  /** The doctor's key (rx/doctors.ts doctorKey, 29 Nov), for their orders' window. */
  key?: string;
  name: string;
  hq: string | null;
  customerId: number | null;
  lastOn: string;
  value: number;
  orders: number;
};

/** The Online desk's month (point 9): enquiries, first replies and those within 15 minutes, where
 *  they stand, waiting for a reply now, and why the lost ones were lost. */
export type TeamOnlineMonth = {
  month: string;
  enquiries: number;
  firstReplies: number;
  inTime: number;
  ordered: number;
  open: number;
  lost: number;
  waiting: number;
  lostWhy: { reason: string; count: number }[];
  /** The month's cases the counts are of, the newest first, and those waiting for a reply now (any
   *  month): the list each count opens (28 Nov). An ordered one opens its order. */
  cases: TeamOnlineCase[];
  waitingCases: TeamOnlineCase[];
};
export type TeamOnlineCase = {
  id: number;
  name: string;
  source: LeadSource;
  label: string;
  websiteOrder: boolean;
  on: string;
  stands: "open" | "ordered" | "lost";
  /** Where it stands in the Online desk's own words (29 Nov): an ordered one by its order ("Ordered",
   *  "Awaiting payment", "Done"; a letter's "Claimed", "Paid"), "Lost", or "Open". */
  step?: string;
  /** Whether the one looking may open the case page (its own read rule): the row opens it then. */
  canOpen?: boolean;
  /** Why it was lost (a lost one only). */
  why: string | null;
  orderId: number | null;
  orderCode: string | null;
  /** The order's total, centavos. */
  value: number | null;
  /** Minutes to the first reply after the first message in; null when none yet. */
  replyMinutes: number | null;
  /** Waiting for a reply now. */
  waiting: boolean;
  hq: string;
  person: string | null;
};

/** The team's guarantee-letter patients (point 10): where the open cases stand, the letters' orders,
 *  what they billed and what the agencies still owe (centavos). */
export type TeamLetters = {
  preparing: number;
  applied: number;
  letterIn: number;
  ordered: number;
  claimed: number;
  orders: number;
  billed: number;
  due: number;
};

/** Sales vs target (28 Nov, PLAN 272): each channel with its manager, each HQ with who works it, its
 *  target for the month, what it sold (without VAT, as My KPIs counts it) and today, as the team's
 *  November sheet; the team's sales day by day and the medicines sold. Centavos. */
export type SalesVsTarget = {
  month: string;
  /** The day "today" is counted for (the month's last day for a month gone by). */
  day: string;
  daysInMonth: number;
  daysGone: number;
  channels: {
    unitId: number;
    name: string;
    manager: string | null;
    hqs: {
      seatId: number;
      hq: string;
      person: string | null;
      personId: number | null;
      target: number | null;
      sold: number;
      today: number;
      /** A lead's own work (their own seat): no HQ, no target of its own (Aryan, 28 Nov: "His own line"). */
      own?: boolean;
    }[];
    target: number | null;
    sold: number;
    today: number;
  }[];
  total: { target: number | null; sold: number; today: number };
  daily: { day: string; sold: number }[];
  medicines: { name: string; qty: number; value: number }[];
};

/** Each person's HQ in the team in view (28 Nov, PLAN 269): the pages that name people put it first. */
export type TeamHqs = { people: { personId: number; hq: string }[] };

/** A lead's own work's customers (28 Nov, "His own line"): those they added, in no HQ, and those
 *  ordered for from their own seat. */
export type SeatCustomers = {
  rows: { id: number; name: string; kind: CustomerKind; specialty: string | null; city: string | null; orders: number; lastOrderAt: string | null }[];
};

/** What one seat's customers owe, customer by customer (28 Nov, the flow): the invoices the team
 *  board counts on the seat ("They owe" on a person's page), so the rows add up to its figure.
 *  Centavos; the oldest unpaid invoice's day. */
/** One of a doctor's HQs (Aryan, 30 Nov: the HQ is the base): his own, or another he sits in. */
export type DoctorHq = {
  areaId: number;
  area: string;
  /** The HQ as people say it: "TAFT". */
  hq: string;
  own: boolean;
  /** Who holds its seat today; none when it is vacant. */
  holder: string | null;
  holderId: number | null;
};

/** What happened lately to the team's orders (Aryan, 30 Nov: the hub's "Recent activity" on the
 *  team lead's page; ours told only the first lead above the seller): each order's own timeline
 *  lines that move it (placed, approved, sent back, on hold, invoiced, packed, shipped, delivered,
 *  paid), newest first, never the notes and papers. */
export type TeamActivity = {
  rows: {
    id: number;
    orderId: number;
    code: string;
    customer: string;
    /** Whose order it is (the MedRep), and their HQ. */
    seller: string;
    hq: string | null;
    stage: OrderStage | null;
    message: string;
    by: string;
    at: string;
  }[];
};

/** The invoices a seat's "Sold" counts in the days shown (Aryan, 30 Nov: each figure opens what it
 *  counts; the hub could not): this CRM's and Zoho's history, without VAT, adding up to Sold. */
export type SeatSold = {
  from: string;
  to: string;
  rows: {
    source: "crm" | "zoho";
    /** The invoice's number (this CRM's, or Zoho's). */
    invoice: string;
    /** This CRM's order, to open; none for Zoho's history. */
    orderId: number | null;
    orderCode: string | null;
    customerId: number | null;
    customer: string;
    day: string;
    /** Without VAT, centavos, as Sold counts it. */
    sales: number;
  }[];
  total: number;
};

export type SeatOwed = {
  rows: {
    /** None (and no name) for a seat that sees no customer (HR). */
    customerId: number | null;
    name: string;
    kind: CustomerKind;
    owed: number;
    overdue: number;
    invoices: number;
    oldestOn: string;
    /** Of what they owe, a guarantee letter's money the agency hasn't paid yet, and that agency in a
     *  word (29 Nov): the agency's, not the patient's own debt. */
    agencyOwed?: number;
    agency?: string | null;
  }[];
  owed: number;
  overdue: number;
  /** Of the total, the agencies' money (29 Nov). */
  agencyOwed?: number;
};

/** Whom a head can put in an HQ (28 Nov, PLAN 264): the people working their HQs (with the HQ and
 *  team) and the sellers with no HQ now. */
export type HqPeople = {
  people: { id: number; name: string; seatId: number | null; hq: string | null; team: string | null }[];
};

/** How a team's orders came in a month (27-28 Nov, PLAN 252 and 260): the doctor's two ways (a
 *  guarantee letter's orders are a referral's: a patient's order an agency pays), how the patients
 *  bought and how each way pays, the rest, and each person's orders. Values in centavos. */
export type OrderWaysPart = { orders: number; value: number };
export type OrderWaysPay = {
  prepaid: OrderWaysPart;
  cod: OrderWaysPart;
  /** On credit, by the number of days. */
  terms: OrderWaysPart & { byDays: { days: number; orders: number; value: number }[] };
  /** No terms known (an older order whose buyer has none). */
  unknown: OrderWaysPart;
};
export type OrderWays = {
  month: string;
  from: string;
  to: string;
  /** The latest order counted (this CRM's or Zoho's), YYYY-MM-DD. */
  lastOrderOn: string | null;
  orders: number;
  value: number;
  /** The patient buys: sent by a doctor, or paid by an agency's guarantee letter. */
  referral: OrderWaysPart & {
    patients: number;
    doctors: number;
    roads: { regular: OrderWaysPart; senior: OrderWaysPart; gl: OrderWaysPart };
    pay: OrderWaysPay;
  };
  /** The doctor buys. */
  dispense: OrderWaysPart & { doctors: number; pay: OrderWaysPay };
  others: OrderWaysPart & { list: { source: string; orders: number; value: number }[] };
  /** Each HQ's person: their orders this month, by way. */
  people: (OrderWaysPart & {
    seatId: number;
    hq: string;
    person: string | null;
    personId: number | null;
    /** An Online desk HQ (MD Telesales' ON SITE): no doctor's way; its orders by where they came from. */
    online: boolean;
    /** A lead's or head's own work (their own seat, no HQ): Javed's own orders (Aryan, 28 Nov: "His own line"). */
    own?: boolean;
    referral: OrderWaysPart;
    dispense: OrderWaysPart;
    others: OrderWaysPart;
    /** An Online desk HQ's orders by where they came from (Messenger, a website…); empty for a field HQ. */
    from: { label: string; orders: number; value: number }[];
  })[];
};

/** The prescription business at a glance (19 Nov): each person's day and month, the doctors
 *  prescribing most, the guarantee letters by agency from received to paid. */
export type RxBusiness = {
  today: string;
  summary: {
    /** This month: orders that came with a doctor's prescription, and their ₱. */
    prescriptions: number;
    /** Doctors who wrote this month, and those writing for the first time: each doctor once. */
    prescribers: number;
    newPrescribers: number;
    value: number;
    visitsToday: number;
    visitsDoneToday: number;
    glOpen: number;
    glOpenAmount: number;
    glPaid: number;
    /** The latest order counted (this CRM's or Zoho's), YYYY-MM-DD. */
    lastOrderOn: string | null;
  };
  people: {
    seatId: number;
    /** Null for an empty seat that still has prescriptions this month. */
    personId: number | null;
    name: string;
    title: string;
    area: string | null;
    visitsToday: number;
    doneToday: number;
    /** Where they checked in last, and when. */
    lastCheckIn: string | null;
    lastCheckInAt: string | null;
    /** This month: orders written with a prescribing doctor, the doctors, the first-time ones, ₱. */
    prescriptions: number;
    prescribers: number;
    newPrescribers: number;
    value: number;
    letters: number;
  }[];
  doctors: {
    /** The doctor's name as compared (for their history). */
    key: string;
    /** The CRM's customer, when one of the doctor's orders names it (Zoho's history doesn't). */
    customerId: number | null;
    name: string;
    /** The last 90 days by way: the patients they sent (a guarantee letter's too), what they bought. */
    referral: number;
    dispense: number;
    /** The HQ of their latest order. */
    hq: string | null;
    specialty: string | null;
    city: string | null;
    seller: string | null;
    orders: number;
    value: number;
    lastOn: string;
    firstOn: string;
  }[];
  /** The month's orders by way, HQ by HQ (the Home's count, 28 Nov). */
  ways: OrderWays;
  /** This month's prescribing doctors by name, the very doctors "Doctors prescribing" and "New
   *  doctors" count (29 Nov, a MedRep's My prescriptions names them, the new ones marked). */
  doctorsMonth?: MonthPrescriber[];
  letters: {
    programme: string;
    received: { count: number; amount: number };
    serving: { count: number; amount: number };
    billed: { count: number; amount: number };
    paid: { count: number; amount: number };
    /** Zoho's history (served before this CRM): count and ₱. */
    zoho: { count: number; amount: number };
  }[];
};

/** A telesales team at a glance (19 Nov): calls and what came of them, callbacks due, orders and
 *  conversion, new against repeat customers, sold, owed, orders stopped; person by person. */
export type TelesalesTeam = {
  today: string;
  summary: {
    callsToday: number;
    callsMonth: number;
    reached: number;
    ordered: number;
    callbacksDue: number;
    orders: number;
    /** Calls this month that ended in an order, %. */
    conversion: number | null;
    newCustomers: number;
    repeatCustomers: number;
    sold: number;
    owed: number;
    stopped: number;
  };
  rows: {
    personId: number;
    seatId: number;
    name: string;
    title: string;
    area: string | null;
    callsToday: number;
    callsMonth: number;
    reached: number;
    ordered: number;
    callbacksDue: number;
    orders: number;
    customers: number;
    /** A first order invoiced this month from the seat (29 Nov, decision 7). */
    newCustomers: number;
    /** Ordered this month, and before it too. */
    repeatCustomers: number;
    sold: number;
    owed: number;
    stopped: number;
  }[];
};

/** A B2C CHC's day: the morning pulse, the enquiries waiting for a reply, refills, orders. */
export type B2cDay = {
  today: string;
  replyMinutes: number;
  /** The playbook's 8:00 questions, each green or red, with what to do. `to` is the page each
   *  opens (empty when `list` says the rows open on the Home: the day's invoices, today's late
   *  replies). */
  pulse: { key: string; question: string; value: string; green: boolean; action: string; to: string; list?: "invoices" | "late" }[];
  waiting: {
    leadId: number;
    code: string | null;
    name: string;
    source: string;
    lastMessage: string | null;
    since: string;
    minutes: number;
    /** Never bought: a new prospect (answered first). */
    prospect: boolean;
    unassigned: boolean;
  }[];
  refills: Reorders["rows"];
  /** Her orders now (the ones she sold, credited to her seat, as My KPIs and My orders count them);
   *  `held`: on hold or sent back to her. */
  orders: { quoted: number; atFinance: number; toShip: number; day3: number; held: number };
  day3: { orderId: number; code: string; customerId: number; customer: string; phone: string | null; deliveredOn: string }[];
  /** The last working day (the invoice tile's) and its invoices as My KPIs counts a day's: this
   *  CRM's (with their order) and Zoho's, without VAT. */
  invoiceDay: string;
  invoices: { orderId: number | null; code: string; invoice: string; customer: string; sales: number }[];
  /** Today's replies past the 15 minutes, the oldest first: the enquiry, when its message came in,
   *  how long it waited (or has waited, still unanswered). */
  late: { leadId: number; code: string | null; name: string; at: string; minutes: number; answered: boolean }[];
};

/** The coach's B2C desk now. */
export type B2cTeam = {
  today: string;
  rows: {
    personId: number;
    name: string;
    seat: string;
    waiting: number;
    lateToday: number;
    /** Three or more late replies today: the coach is told. */
    alarm: boolean;
    invoicesToday: number;
    invoicedLastDay: boolean;
    noInvoiceYet: boolean;
  }[];
};

/** An NBD's desk: their prospects from first call to hand-over. */
export type NbdDay = {
  today: string;
  prospects: {
    customerId: number;
    name: string;
    kind: CustomerKind;
    city: string | null;
    phone: string | null;
    nbdId: number;
    nbd: string | null;
    licenceNo: string | null;
    licenceExpires: string | null;
    permitNo: string | null;
    permitExpires: string | null;
    tin: string | null;
    nextCallOn: string | null;
    handedOverOn: string | null;
    crr: string | null;
    calls: number;
    lastOutcome: string | null;
    lastCallOn: string | null;
    firstOrderOn: string | null;
    orders: number;
    /** The papers still missing or expired. */
    missing: string[];
    sinceFirst: number | null;
    stage: "prospect" | "contacted" | "papers" | "ordered";
    /** At the 3rd order or day 90: hand it to CRR. */
    ready: boolean;
    /** One order and no second by day 45. */
    flagged: boolean;
    callDue: boolean;
  }[];
  handedOver: NbdDay["prospects"];
  month: { firstOrders: number; worked: number; conversion: number | null };
};

/** A CRR's accounts and each one's health against its own usual gap and 3-month average. */
export type CrrDay = {
  today: string;
  accounts: {
    customerId: number;
    name: string;
    kind: CustomerKind;
    city: string | null;
    phone: string | null;
    lastOrderOn: string;
    usual: number;
    since: number;
    expectedOn: string;
    last30: number;
    avg3: number;
    lastMonth: boolean;
    thisMonth: boolean;
    lastOutcome: string | null;
    lastCallOn: string | null;
    crr: string | null;
    state: "due" | "late" | "stopped" | "lost" | "ok";
    trend: "up" | "flat" | "down";
  }[];
  month: { retention: number | null; up: number; flat: number; down: number };
};

/** The B2B coach's team now. */
export type B2bTeam = {
  today: string;
  nbd: {
    personId: number;
    name: string;
    open: number;
    callsDue: number;
    papersMissing: number;
    ordered: number;
    ready: number;
    flagged: number;
    callsThisMonth: number;
    firstOrdersThisMonth: number;
  }[];
  crr: { personId: number; name: string; accounts: number; late: number; stopped: number; down: number; retention: number | null }[];
  /** Accounts ready to hand over or flagged (no 2nd order by day 45). */
  handOvers: NbdDay["prospects"];
  crrPeople: { personId: number; name: string }[];
  /** Each B2B seat's real accounts, from the invoices (this CRM's and Zoho's); vacant seats too. */
  seats: {
    seatId: number;
    personId: number | null;
    /** The holder, or null for a vacant seat (then `zoho` names whose customers it holds). */
    name: string | null;
    zoho: string | null;
    side: "nbd" | "crr" | null;
    /** Accounts that bought in the last 90 days. */
    active: number;
    /** First order with the company this month. */
    opened: number;
    /** Second order with the company this month (the account is activated). */
    activated: number;
    /** One order only, 45 to 180 days ago, no second yet. */
    oneOrder: number;
    /** Active accounts with no FDA licence (LTO) on file, or one expired. */
    noLicence: number;
    sold: number;
    /** What the seat's customers owe now. */
    owed: number;
  }[];
  /** What the B2B accounts owe, by how late. */
  owedByAge: { age: "not due" | "1–30" | "31–60" | "61–90" | "over 90"; invoices: number; amount: number }[];
};

/** A CLIDP Sales Coach's day. */
export type ClidpDay = {
  today: string;
  /** Volume against target on the working-day pace, %. */
  volume: { pace: number | null; note: string };
  accounts: CrrDay["accounts"];
  owed: { total: number; rows: Collections["rows"] };
  listings: {
    id: number;
    customerId: number;
    customer: string;
    medicine: string;
    brand: string;
    certificateNo: string | null;
    validUntil: string | null;
    daysLeft: number | null;
    state: "valid" | "expiring" | "expired" | "no date";
  }[];
};

/** The hospitals board (19 Nov): each hospital with 2MG's accreditation there, our medicines on its
 *  formulary, its buying against its own gap, open orders, money owed, visits and calls. */
export type HospitalBoard = {
  today: string;
  canEdit: boolean;
  summary: {
    hospitals: number;
    accredited: number;
    /** Accredited, ending within 60 days. */
    expiring: number;
    notAccredited: number;
    formularyApproved: number;
    formularyPending: number;
    due: number;
    late: number;
    stopped: number;
    owed: number;
    overdue: number;
    openOrders: number;
    openValue: number;
    /** This month's visits of the sellers: done, and all planned. */
    visitsDone: number;
    visitsPlanned: number;
  };
  rows: {
    customerId: number;
    name: string;
    kind: string;
    city: string | null;
    seller: string | null;
    lastOrderOn: string | null;
    since: number | null;
    usual: number | null;
    soldMonth: number;
    soldYear: number;
    owed: number;
    overdue: number;
    openOrders: number;
    openValue: number;
    lastVisitOn: string | null;
    nextVisitOn: string | null;
    lastCallOn: string | null;
    reorder: "never" | "ok" | "due" | "late" | "stopped" | "lost";
    accreditation: {
      status: "applied" | "accredited" | "refused" | null;
      onDay: string | null;
      validUntil: string | null;
      daysLeft: number | null;
      state: "none" | "applied" | "accredited" | "expiring" | "expired" | "refused";
    };
    formulary: {
      approved: number;
      requested: number;
      items: { medicine: string; status: "requested" | "approved" | "not_approved" | "removed"; onDay: string; doctor: string | null }[];
    };
  }[];
};

/** A step on CLIDP's road with a distributor or pharmacy (migration 0127). */
export type ClidpStage = "approached" | "interested" | "agreed" | "filed" | "listed" | "ordering" | "declined";

/** CLIDP's road (Aryan, 19 Nov: "how many pharmacies we went to, did they approve us, at what
 *  rate"): each account's stage and day, the rate agreed and the price really paid last, its
 *  listings, the agreement's end, the next step, its reorder state and what it owes. */
export type ClidpRoad = {
  today: string;
  canEdit: boolean;
  coaches: {
    personId: number;
    name: string;
    approached: number;
    agreed: number;
    listed: number;
    ordering: number;
    late: number;
    listingsEnding: number;
    owed: number;
    overdue: number;
  }[];
  counts: Record<ClidpStage, number>;
  /** This month's moves on the road. */
  month: { approached: number; agreed: number; listed: number; declined: number; firstOrders: number };
  rows: {
    customerId: number;
    name: string;
    kind: string;
    city: string | null;
    coach: string | null;
    stage: ClidpStage;
    /** The day it reached its stage (an account buying: its first order). */
    stageOn: string | null;
    approachedOn: string | null;
    agreedOn: string | null;
    listedOn: string | null;
    declinedReason: string | null;
    agreementUntil: string | null;
    nextStep: string | null;
    nextOn: string | null;
    note: string | null;
    rates: { medicine: string; unitPrice: number; moq: number | null; agreedOn: string }[];
    lastPrices: { medicine: string; unitPrice: number; qty: number; on: string }[];
    listings: {
      brand: string;
      medicine: string;
      certificateNo: string | null;
      validUntil: string | null;
      daysLeft: number | null;
      state: "valid" | "expiring" | "expired" | "no date";
    }[];
    lastOrderOn: string | null;
    /** Against its own reorder gap (an account buying). */
    reorder: "due" | "late" | "stopped" | "lost" | "ok" | null;
    usual: number | null;
    soldYear: number;
    firstOrderOn: string | null;
    owed: number;
    overdue: number;
  }[];
};

/** The heads' CLIDP coaches. */
export type ClidpTeam = {
  today: string;
  soon: string;
  rows: { personId: number; name: string; pace: number | null; owed: number; accounts: number; late: number; listingsExpiring: number }[];
};

export type TenderStep = "found" | "preparing" | "price_approved" | "submitted" | "won" | "lost" | "contract" | "delivered" | "accepted" | "billed" | "paid" | "dropped";
export type TenderMode = "competitive_bidding" | "limited_source" | "direct_contracting" | "direct_acquisition" | "repeat_order" | "small_value" | "negotiated" | "direct_sales" | "other";

/** A government tender from the PhilGEPS posting to the payment. Money in centavos. */
export type Tender = {
  id: number;
  code: string;
  title: string;
  agencyId: number;
  agency: string;
  philgepsRef: string | null;
  mode: TenderMode;
  abc: number | null;
  ownerId: number;
  owner: string;
  step: TenderStep;
  postedOn: string | null;
  prebidOn: string | null;
  deadlineAt: string | null;
  openingOn: string | null;
  ourBid: number | null;
  winningBid: number | null;
  resultNote: string | null;
  noaOn: string | null;
  ntpOn: string | null;
  deliverBy: string | null;
  deliveredOn: string | null;
  /** The Inspection and Acceptance Report's day: the government owes from it. */
  acceptedOn: string | null;
  billedOn: string | null;
  paidOn: string | null;
  bidSecurityForm: string | null;
  bidSecurityAmount: number | null;
  bidSecurityBackOn: string | null;
  priceApprovedBy: string | null;
  papers: { paper: string; done: boolean }[];
  droppedReason: string | null;
  /** The agency's city: where the bid was. */
  agencyCity: string | null;
  /** Why it was won or lost, in fixed words (migration 0126). */
  resultReason: TenderReason | null;
  /** The day the result came (the Notice of Award for a win). */
  resultOn: string | null;
  performanceSecurityForm: string | null;
  performanceSecurityAmount: number | null;
  performanceSecurityBackOn: string | null;
  /** The 1% kept on medicines for three months after acceptance. */
  retentionAmount: number | null;
  retentionBackOn: string | null;
};

/** Why a tender was won or lost (the bid report's words). */
export type TenderReason = "lowest" | "lower_price" | "above_abc" | "documents" | "post_disqualified" | "failed_bidding" | "other";

/** A bidder read at the opening (the abstract of bids). Money in centavos. */
export type TenderBidder = {
  id: number;
  name: string;
  price: number | null;
  /** Their price for one piece of our medicines, item by item. */
  lines: { medicineId: number; unitPrice: number }[];
  disqualified: boolean;
  note: string | null;
  by: string;
  at: string;
};

/** Where our bid stood among the bids read (ours and every bidder's, the lowest first). */
export type TenderStanding = {
  bids: { name: string; price: number; us: boolean; disqualified: boolean }[];
  lowest: { name: string; price: number; us: boolean } | null;
  /** Our place among the bids not disqualified (1 = the lowest). */
  rank: number | null;
  /** How far ours was above the lowest (centavos, and % of the lowest). */
  gap: number | null;
  gapPct: number | null;
};

/** The bid report (Aryan, 19 Nov): where we bid, every price read, won or lost and why, how low it
 *  went; then by agency, the reasons, the securities still out, late deliveries, what is coming. */
export type BidReport = {
  today: string;
  from: string;
  to: string;
  summary: {
    joined: number;
    won: number;
    wonValue: number;
    lost: number;
    lostValue: number;
    pending: number;
    failed: number;
    winRate: number | null;
    /** On the bids lost: how far above the winner we were, on average (%). */
    avgGapPct: number | null;
  };
  rows: (Pick<
    Tender,
    "id" | "code" | "title" | "agency" | "agencyCity" | "owner" | "abc" | "ourBid" | "step" | "openingOn" | "resultOn" | "resultReason" | "resultNote" | "mode"
  > &
    TenderStanding & { result: "won" | "lost" | "pending" | "failed" })[];
  byAgency: { agency: string; city: string | null; joined: number; won: number; lost: number; wonValue: number }[];
  byReason: { reason: TenderReason; count: number }[];
  securities: { code: string; id: number; agency: string; kind: "bid" | "performance" | "retention"; amount: number; dueBack: string | null }[];
  late: { code: string; id: number; agency: string; deliverBy: string; daysLate: number; penalty: number }[];
  comingUp: Pick<Tender, "id" | "code" | "title" | "agency" | "agencyCity" | "owner" | "abc" | "step" | "deadlineAt" | "prebidOn" | "openingOn">[];
};

/** A notice the tender finder's robot found on PhilGEPS or PS-PhilGEPS. Money in centavos. */
export type FoundTender = {
  id: number;
  source: "philgeps" | "ps";
  refNo: string;
  title: string;
  /** The procuring entity as the portal writes it, and the CRM customer it is (when known). */
  agency: string | null;
  agencyId: number | null;
  customer: string | null;
  noticeType: string | null;
  procurementMode: string | null;
  abc: number | null;
  publishedOn: string | null;
  closingAt: string | null;
  link: string | null;
  /** Our molecules it asks for. */
  molecules: string[];
  firstSeenAt: string;
  screenedAt: string | null;
  screenedBy: string | null;
  tenderId: number | null;
  tenderCode: string | null;
  /** Still open for bids (no closing date read, or it is not past). */
  open: boolean;
  lines: number;
  /** Its type as the bidding system shows it: ITB, RFQ, Negotiated, … ("" when none is read). */
  type: string;
  /** How many of its papers are kept or named; and what the robot said of them (pick-up, downloaded, …). */
  files: number;
  docsStatus: string | null;
  /** Its page was read (always, on PhilGEPS): with no molecule of ours it is "none of ours", else "not read yet". */
  read: boolean;
  /** Bought as one package or lot: no opportunity of ours (Filtered leaves it out; General shows it, LOT). */
  lot: boolean;
  /** Once its papers are read: our molecules with no complete line, and why (no ABC, no Qty, named by the notice only). */
  toCheck: { product: string; why: string }[];
};

/** The bidding system's document chips: all, with papers, pick-up only, none yet. */
export type FoundDocs = "all" | "with" | "pickup" | "none";
/** Its sorts: latest published (default), oldest published, closing soonest, highest budget. */
export type FoundSort = "latest" | "oldest" | "closing" | "budget";

/** opportunities: every tender found that is ours, any state: asking for one of our medicines, or on PS-PhilGEPS's Bid Match. */
export type FoundView = "opportunities" | "general" | "screened" | "tenders" | "all";

/** One run of the robot, as it reported it. */
export type FindRun = { id: number; source: "philgeps" | "ps"; trigger: string | null; status: "success" | "failed"; summary: string | null; found: number; matched: number; fresh: number; at: string };

export type FoundList = {
  view: FoundView;
  docs: FoundDocs;
  sort: FoundSort;
  /** The page shown (from 1), how many one page holds (25, 50 or 100), and how many are listed in all. */
  page: number;
  pageSize: number;
  total: number;
  rows: FoundTender[];
  /** Each tab's count and each document chip's, under the same search and filters. */
  counts: Record<FoundView, number>;
  docCounts: Record<FoundDocs, number>;
  /** The summary cards over what is listed: how many, of how many of ours (medicines left out excluded);
   *  our medicines asked for, of how many in the tab; the budgets' total (centavos); papers and of how many tenders. */
  stats: { listed: number; ours: number; products: number; productsAll: number; abc: number; files: number; withFiles: number; toScreen: number; newToday: number };
  /** Our medicines in the tab, most asked for first (Our product, Exclude products), and the types present. */
  products: { name: string; n: number }[];
  types: { code: string; n: number }[];
  /** Our molecules among what was found, A to Z. */
  molecules: string[];
  /** The robot: whether it has a way in on this server, its last runs, and where its PhilGEPS
   *  log-in for the tender papers stands ("refused" stops it until a person says to try again). */
  robot: {
    ready: boolean;
    runs: FindRun[];
    login: { state: "never" | "ok" | "refused" | "busy" | "trouble"; at: string | null; said: string | null };
    /** The PS-PhilGEPS robot: connected or not (a person's captcha tick makes its session), and its last Sync. */
    ps: {
      connected: boolean;
      connectedAt: string | null;
      status: string | null;
      stage: string | null;
      error: string | null;
      finishedAt: string | null;
      /** The last step of a laptop log-in: started | submitted | rejected | ok | error | cancelled | paused, with what was said. */
      login: { outcome: string; detail: string | null; source: string | null; at: string } | null;
    };
    /** Fetch now: whether a person can start the robot at once from this server, and how it went. */
    fetch: FetchState;
  };
};

/** How Fetch now starts the robot on this server: GitHub's workflow, on this computer, or not at all. */
export type FetchWay = "github" | "local" | "off";
/** Fetch now on one portal's card. */
export type PortalFetch = {
  /** A press still waiting for its run, or pressed in the last 10 minutes; done once a run of that portal started by a person came in. */
  running: { by: string | null; at: string; done: boolean } | null;
  /** The last press that could not start, until a run of that portal comes after it. */
  failed: { at: string; note: string | null } | null;
};
export type FetchState = { way: FetchWay; philgeps: PortalFetch; ps: PortalFetch };

/** A found notice's papers: the files the robot got from PhilGEPS and what it said of them. */
export type FoundPapers = {
  files: { id: number; kind: "paper" | "bulletin"; name: string; size: number }[];
  /** downloaded | pick-up | closed | needs-payment | none-found | no-order-link | order-flow-changed; null = not looked at yet. */
  status: string | null;
  remark: string | null;
  checkedAt: string | null;
  readNote: string | null;
  /** Scanned pages still waiting for their reading. */
  reading: boolean;
  /** How well the papers were read, 0 to 100. */
  accuracy: number | null;
  /** What the bid data sheet says, as written. */
  sheet: { key: "prebid_conference" | "bid_opening" | "bid_submission_deadline" | "delivery_period" | "bid_validity" | "bid_security" | string; label: string; said: string }[];
};

/** A line a found notice asks for. */
export type FoundLine = {
  id: number;
  origin: "notice" | "papers";
  itemNo: string | null;
  description: string;
  qty: number | null;
  unit: string | null;
  /** The budget for one piece and for the line. */
  abcUnit: number | null;
  abcTotal: number | null;
  molecules: string[];
  /** Our medicine it is (matched, or picked by a person), and the ones it could be. */
  medicineId: number | null;
  medicine: string | null;
  candidates: { id: number; name: string; price: number | null }[];
};

export type FoundDetail = {
  found: FoundTender & {
    itemsText: string | null;
    /** When the robot last read it (the bidding system's "Last fetched"). */
    seenAt: string;
    details: {
      solicitationNo: string | null;
      classification: string | null;
      areaOfDelivery: string | null;
      deliveryPeriod: string | null;
      contactName: string | null;
      contactInfo: string[];
      preBid: string | null;
      bidOpening: string | null;
      status: string | null;
      /** When the portal says the notice last changed, as written. */
      lastUpdated: string | null;
      supplements: { no: string; title: string; type: string; published: string | null }[];
      documents: string[];
    };
  };
  lines: FoundLine[];
  papers: FoundPapers;
  events: { what: string; note: string | null; by: string; at: string }[];
  /** For "Make it a tender": the customers the agency could be, the mode and days read. */
  agencies: { id: number; name: string; city: string | null }[];
  mode: TenderMode;
  prebidOn: string | null;
  openingOn: string | null;
};

export type TenderInput = {
  agencyId: number;
  title: string;
  philgepsRef?: string | null;
  mode: TenderMode;
  abc?: number | null;
  postedOn?: string | null;
  prebidOn?: string | null;
  deadlineAt?: string | null;
  openingOn?: string | null;
};

export type CompanyPaper = {
  id: number;
  name: string;
  number: string | null;
  expiresOn: string | null;
  note: string | null;
  daysLeft: number | null;
  state: "valid" | "expiring" | "expired";
};

/** The bidding desk: deadlines, prices to approve, the awards on their way to payment. */
export type TenderDesk = {
  today: string;
  deadlines: Tender[];
  toApprove: Tender[];
  awaiting: Tender[];
  toDeliver: Tender[];
  toAccept: Tender[];
  toBill: Tender[];
  toCollect: Tender[];
  month: { won: number; lost: number; winRate: number | null; wonValue: number };
  resultsCount: number;
  papersEnding: CompanyPaper[];
  canApprove: boolean;
};

/** Modern Trade's day: the chains, their money, their listings. */
export type MtDay = {
  today: string;
  /** The chains: Modern Trade's areas' customers and those its seats invoiced, each against its gap. */
  chains: CrrDay["accounts"];
  /** Each chain's money with Modern Trade (its seats' invoices, this CRM's and Zoho's), what it
   *  deducted and sent back in 12 months. */
  money: {
    customerId: number;
    name: string;
    /** The seat that invoiced it last: its holder, or null when vacant (then `zoho`). */
    seller: string | null;
    zoho: string | null;
    soldMonth: number;
    sold12: number;
    owed: number;
    overdue: number;
    /** Days since the oldest unpaid invoice was issued. */
    oldestDays: number | null;
    deducted: number;
    returns: number;
    returnsCredit: number;
  }[];
  /** Modern Trade's seats: the COO's own and her sellers', vacant ones too. */
  seats: { seatId: number; title: string; lead: boolean; name: string | null; zoho: string | null; chains: number; soldMonth: number; owed: number }[];
  /** What the chains deducted from their payments in 12 months, by why (Finance records each). */
  deductions: { kind: DeductionKind; count: number; amount: number }[];
  /** The chains' returns in 12 months, by why. */
  returns: { reason: string; count: number; credit: number }[];
  listings: { id: number; customerId: number; chain: string; medicine: string; branches: number; listed: boolean; since: string }[];
};

/** A person's own work log (optional): what they did, today, tomorrow. */
export type WorkLog = {
  today: string;
  todayEntry: WorkLog["entries"][number] | null;
  entries: { day: string; done: string | null; today: string | null; tomorrow: string | null; at: string }[];
};

/** Everyone's (or a team's) work log for a day. */
export type WorkLogDay = {
  day: string;
  today: string;
  entries: (WorkLog["entries"][number] & { personId: number; name: string; title: string | null; unit: string | null })[];
};
