// What the API sends and takes: field. All of them are re-exported by ../types.ts.
// ---- Field: visits to doctors, hospitals and drugstores (SEFMED's daily work). ----

/** missed: a planned visit the day report closed with its reason (the field's day, PLAN 22). */
export type VisitStatus = "planned" | "done" | "skipped" | "missed";
export type PlanStatus = "draft" | "sent" | "approved" | "sent_back";
/** How often a customer is visited a month: A 4, B 2, C 1, D 1 (no class yet: once). */
export type VisitClass = "A" | "B" | "C" | "D";
/** How the doctor took a medicine detailed on the visit. */
export type VisitReaction = "will_prescribe" | "prescribes" | "needs_info" | "not_interested";
export type SkipReason =
  | "not_available"
  | "busy"
  | "clinic_closed"
  | "out_of_town"
  | "rescheduled"
  | "other";

export type VisitRow = {
  id: number;
  day: string;
  status: VisitStatus;
  customer: {
    id: number;
    name: string;
    kind: string;
    specialty: string | null;
    city: string | null;
    visitClass: VisitClass | null;
    /** The clinic's place is known: check-ins are compared with it. */
    pinned: boolean;
  };
  checkedInAt: string | null;
  checkInPlace: string | null;
  /** Metres from the clinic's pin at check-in (null: no pin or no place shared). */
  distanceM: number | null;
  doneAt: string | null;
  objective: string | null;
  detailed: { medicineId: number; name: string; reaction: VisitReaction }[];
  notes: string | null;
  nextDay: string | null;
  skipReason: string | null;
  /** The last visit done to this customer before this one. */
  lastVisit: string | null;
};

/** One person's visits on a day: theirs to work, or their team's / anyone's to look at. */
export type FieldDay = {
  day: string;
  today: string;
  person: { id: number; name: string; area: string | null };
  visits: VisitRow[];
  counts: { planned: number; done: number; skipped: number };
  /** work: it is the person's own day (plan, check in, report, skip). */
  can: { work: boolean };
};

/** What the visit forms pick from: the customers this person looks after, the medicines. */
export type FieldForm = {
  customers: {
    id: number;
    name: string;
    kind: string;
    specialty: string | null;
    city: string | null;
    lastVisit: string | null;
  }[];
  medicines: { id: number; name: string; strength: string | null }[];
};

export type VisitPlanInput = { customerId: number; day: string; objective?: string | null; personId?: number | null };
export type VisitReportInput = {
  objective?: string | null;
  detailed: { medicineId: number; reaction: VisitReaction }[];
  notes?: string | null;
  nextDay?: string | null;
};

/** Visits over chosen days, per person: the team lead's for the team, the CEO's for everyone. */
export type FieldReport = {
  from: string;
  to: string;
  /** The month the coverage counts (the last day's). */
  month: string;
  people: {
    personId: number;
    name: string;
    title: string | null;
    team: string | null;
    planned: number;
    done: number;
    skipped: number;
    /** Different doctors, hospitals and drugstores visited. */
    covered: number;
    /** Days with at least one visit done, and visits a day on those. */
    fieldDays: number;
    perDay: number;
    /** Visits done with the check-in far from the clinic's pin, and with no place shared. */
    away: number;
    noPlace: number;
    /** The customers they are asked to see this month (a doctor on their Rx CHC list by his tier,
     *  any other with a visit class by the class: My score's Field work card's rule, 29 Nov), and
     *  how many were seen as often as asked. */
    customers: number;
    seenEnough: number;
    /** This month's plan: not made, draft, sent to the team lead, approved, sent back. */
    plan: PlanStatus | null;
    /** Field expenses in these days (centavos): approved, and waiting for the team lead. */
    spent: number;
    spentPending: number;
  }[];
  totals: {
    planned: number;
    done: number;
    skipped: number;
    covered: number;
    fieldDays: number;
    away: number;
    customers: number;
    seenEnough: number;
    spent: number;
    spentPending: number;
  };
};

/** One person's month of visits: coverage by class, the days, and the plan's state. */
export type VisitPlanPage = {
  month: string;
  today: string;
  person: { id: number; name: string; area: string | null };
  plan: {
    status: PlanStatus | null;
    sentAt: string | null;
    decidedBy: string | null;
    decidedAt: string | null;
    note: string | null;
  };
  customers: {
    id: number;
    name: string;
    kind: string;
    specialty: string | null;
    city: string | null;
    visitClass: VisitClass | null;
    /** A doctor's tier on the person's Rx CHC list (29 Nov, decision 10): it decides `needed`
     *  (Tier 1 four, Tier 2 twice, Tier 3 once), over the class. Null when on no list. */
    tier?: 1 | 2 | 3 | null;
    /** Visits a month its tier, else its class, asks for. */
    needed: number;
    planned: number;
    done: number;
    skipped: number;
    lastVisit: string | null;
  }[];
  days: { day: string; work: boolean; leave: boolean; planned: number; done: number }[];
  totals: { needed: number; planned: number; done: number };
  /** make: fill the month; send: to the team lead; decide: approve or send back; setClass. */
  can: { make: boolean; send: boolean; decide: boolean; setClass: boolean };
};

export type ExpenseKind = "petrol" | "fare" | "parking" | "toll" | "food" | "lodging" | "other";
export type ExpenseStatus = "pending" | "approved" | "sent_back";

export type ExpenseRow = {
  id: number;
  person: { id: number; name: string };
  day: string;
  kind: ExpenseKind;
  /** Whole centavos. */
  amount: number;
  km: number | null;
  visit: { id: number; customer: string } | null;
  note: string | null;
  /** The bill or payment proof is on file (opened at /api/field/expenses/:id/receipt). */
  receipt: { name: string; mime: string } | null;
  status: ExpenseStatus;
  decidedBy: string | null;
  decisionNote: string | null;
  /** The person viewing may approve or send it back (their team lead's). */
  canDecide: boolean;
};

/** A person's field expenses over chosen days, or the team's / everyone's waiting ones. */
export type FieldExpenses = {
  from: string;
  to: string;
  person: { id: number; name: string } | null;
  rows: ExpenseRow[];
  totals: {
    pending: number;
    approved: number;
    sentBack: number;
    byKind: Partial<Record<ExpenseKind, number>>;
    km: number;
  };
  /** add: it is the person's own (they spend in the field). */
  can: { add: boolean };
};

export type ExpenseInput = {
  day: string;
  kind: ExpenseKind;
  amount: number;
  km?: number | null;
  visitId?: number | null;
  note?: string | null;
};
