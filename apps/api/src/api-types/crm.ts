// What the API sends and takes: crm. All of them are re-exported by ../types.ts.
/** One timeline per customer (PLAN 49): everything with them, newest first. */
export type TimelineKind = "order" | "payment" | "quotation" | "call" | "visit" | "sample" | "follow_up" | "paper";

export type TimelineItem = {
  /** One item's own key ("visit:12"), also the cursor's tie-break. */
  key: string;
  kind: TimelineKind;
  at: string;
  /** What happened, in words ("2MG-500001 Approved by Management"). */
  text: string;
  /** A short second line (the call's note, the visit's notes). */
  note: string | null;
  by: string | null;
  /** Where it opens, when it has a page of its own. */
  to: string | null;
  /** A peso amount, in centavos, when it has one (a payment). */
  amount: number | null;
};

export type Timeline = { items: TimelineItem[]; next: string | null };

/** The CRM's Today (PLAN 49): who needs this seller today, beside the customers who stopped ordering. */
export type CrmToday = {
  today: string;
  followUps: { count: number; rows: { id: number; dueOn: string; kind: string; what: string; customerId: number; customer: string }[] };
  callsBack: { count: number; rows: { id: number; dueOn: string; note: string | null; customerId: number; customer: string; phone: string | null }[] };
  quotations: { count: number; rows: { id: number; code: string | null; sentOn: string; customerId: number; customer: string }[] };
};

/** The CRM's clean-up (PLAN 49): customers that look like one, side by side. */
export type CleanUp = {
  canMerge: boolean;
  canHand: boolean;
  groups: {
    key: string;
    /** Why they look like one: the same phone, or the same name, Customer Type and town. */
    why: "phone" | "name";
    customers: { id: number; name: string; kind: string; city: string | null; phone: string | null; addedOn: string; orders: number }[];
  }[];
};

/** The CRM's deals (PLAN 49): big sales through their stages to won or lost. Money in centavos. */
export type DealStatus = "open" | "won" | "lost";
export type Deal = {
  id: number;
  title: string;
  customerId: number;
  customer: string;
  ownerId: number;
  owner: string;
  amount: number;
  expectedOn: string | null;
  stageId: number;
  status: DealStatus;
  lostReason: string | null;
  orderId: number | null;
  orderCode: string | null;
  note: string | null;
  closedOn: string | null;
  updatedOn: string;
  /** Its expected day has passed and it is still open. */
  late: boolean;
};
export type DealBoard = {
  canSetTargets: boolean;
  stages: { id: number; name: string; chance: number; count: number; amount: number; deals: Deal[] }[];
  /** Won and lost this month, newest first (a few). */
  closed: Deal[];
  totals: { open: number; weighted: number; wonThisMonth: number; target: number | null; month: string };
  /** The sellers whose deals are shown, for the owner box and the targets. */
  people: { id: number; name: string; target: number | null; won: number }[];
};

/** The CRM's dashboard (PLAN 49): twelve months of orders, quotations and follow-ups. Centavos. */
export type CrmDashboard = {
  today: string;
  months: { month: string; amount: number; orders: number }[];
  quotedThisMonth: { month: string; amount: number; count: number };
  quotedLastMonth: { month: string; amount: number; count: number };
  quotes: { id: number; code: string | null; status: string; customer: string; total: number; updatedOn: string }[];
  due: { count: number; rows: { id: number; dueOn: string; kind: string; what: string; customerId: number; customer: string }[] };
  coming: { count: number; rows: { id: number; dueOn: string; kind: string; what: string; customerId: number; customer: string }[] };
};

/** Field's Dashboard (PLAN 50, 14 Dec 2026): one person's field KPIs this month, as the Field work
 *  card reads them, the day's route, who on their list isn't seen yet, the samples in hand; for a
 *  lead or head, each field person's four KPIs side by side. */
export type FieldKpi = { key: string; label: string; value: number | null; unit: "count" | "%"; weight: number; points: number | null; note: string };
export type FieldDashboard = {
  month: string;
  /** Their own card: absent for a lead with no field days of their own. */
  mine: { kpis: FieldKpi[]; total: number; max: number } | null;
  today: { day: string; planned: number; done: number; skipped: number; stops: { id: number; customerId: number; customer: string; status: "planned" | "done" | "skipped" }[] };
  notSeen: { count: number; customers: { id: number; name: string; asks: number; pin: string | null }[] };
  /** The places to visit (PLAN 50, 14 Dec): the planned visits from today, two weeks ahead, theirs
   *  (a lead's: their field people's too), at the customers' pins; who planned it when not them. */
  toVisit: { id: number; day: string; customerId: number; customer: string; city: string | null; pin: string | null; personId: number; person: string; plannedBy: string | null }[];
  samples: { pieces: number; medicines: number };
  /** A lead's or head's field people (capped), each with the four KPIs. */
  team: { id: number; name: string; total: number; max: number; calls: number | null; coverage: number | null; frequency: number | null; tour: number | null; area: number | null }[] | null;
  teamMore: number;
};
