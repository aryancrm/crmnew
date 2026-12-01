// The field's words and shapes (docs/PLAN.md 22, docs/FIELD-CHECKLIST.md): SEFMED's work inside the
// MedRep's own pages, every list an MR picks from in the words GetMeds used in SEFMED, and what the
// pages carry. Shared by the API (to check) and the screens (to show); nothing here touches the
// database.

/** How a person stands in the field: works their own day (an MR), leads a team (and works their
 *  own calls), or reads everyone's (the CEO, Management, the Admin). */
export type MrAccess = "mr" | "lead" | "viewer";

/** Where the day's work is (SEFMED's work place). "Return to HQ" is a change of place to `hq`. */
export type WorkType = "hq" | "ex_station" | "out_station" | "transit" | "other";
export const WORK_TYPES: WorkType[] = ["hq", "ex_station", "out_station", "transit", "other"];
export const WORK_WORDS: Record<WorkType, string> = {
  // The field's own word (SEFMED's HQ / Ex-station / Out-station), kept as it is: a word the
  // MedReps know is not renamed without Aryan (29 Nov); the question says "In my own base town".
  hq: "Head quarter",
  ex_station: "Ex-station",
  out_station: "Out-station",
  transit: "In transit",
  other: "Other",
};
/** The same in a MedRep's own words (the question "Where do you work today?"). */
export const WORK_HINTS: Record<WorkType, string> = {
  hq: "In my own base town",
  ex_station: "Another town, back home tonight",
  out_station: "Away from home, staying the night",
  transit: "Travelling today, no visits",
  other: "Something else (office, meeting, training)",
};
/** A town as people type it, made one: "City of Makati", "Makati City", "Makati, Metro Manila" → "makati". */
export const townKey = (name: string) =>
  (name.split(",")[0] ?? "")
    .trim()
    .toLowerCase()
    .replace(/^city of\s+/, "")
    .replace(/\s+city$/, "")
    .replace(/\s+/g, " ");

/** SEFMED's three kinds of client, as the CRM's customers: KOLs (doctors), hospitals and KBLs
 *  (firms: drugstores and distributors). */
export type ClientKind = "doctor" | "hospital" | "firm";
export const clientKindOf = (customerKind: string): ClientKind | null =>
  customerKind === "doctor" ? "doctor" : customerKind === "hospital" ? "hospital" : customerKind === "drugstore" || customerKind === "distributor" ? "firm" : null;
export const CLIENT_KINDS: ClientKind[] = ["doctor", "hospital", "firm"];
export const KIND_TABS: Record<ClientKind, string> = { doctor: "KOLs", hospital: "Hospitals", firm: "KBLs" };
export const KIND_ONE: Record<ClientKind, string> = { doctor: "Doctor", hospital: "Hospital", firm: "Firm" };
/** The tabs of a seller's one customer list (medrep branch, 25 Nov: "All my customers" and the
 *  field's KOLs, hospitals, KBLs were two lists of the same customers): every kind, the field's
 *  three, and the patients (a hospital's, a PAP officer's), which the field never visits. */
export type ClientTab = "all" | ClientKind | "patient";
export const CLIENT_TABS: ClientTab[] = ["all", "hospital", "doctor", "firm", "patient"];
export const TAB_WORDS: Record<ClientTab, string> = { all: "All", ...KIND_TABS, patient: "Patients" };

export type FirmType = "super_stockist" | "distributor" | "sub_distributor" | "stockist" | "retailer";
export const FIRM_TYPES: FirmType[] = ["super_stockist", "distributor", "sub_distributor", "stockist", "retailer"];
export const FIRM_WORDS: Record<FirmType, string> = {
  super_stockist: "Super stockist",
  distributor: "Distributor",
  sub_distributor: "Sub-distributor",
  stockist: "Stockist",
  retailer: "Retailer",
};
export const HOSPITAL_TYPE_WORDS = { government: "Government", private: "Private" } as const;
export const HOSPITAL_CLASS_WORDS = { general: "General", specialty: "Specialty" } as const;
export const CATEGORIES = ["A", "B", "C", "D", "E"] as const;
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const DAY_WORDS: Record<(typeof DAYS)[number], string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

/** What a call is for: GetMeds' two from SEFMED first, then Aryan's list (20 Nov). */
export const OBJECTIVES = [
  "business_call",
  "thank_you_call",
  "new_product",
  "promotion",
  "prescription",
  "existing_product",
  "product_feedback",
  "samples",
  "order",
  "business_development",
  "relationship",
  "payment",
  "complaint",
  "other",
] as const;
export type Objective = (typeof OBJECTIVES)[number];
export const OBJECTIVE_WORDS: Record<Objective, string> = {
  business_call: "Business call",
  thank_you_call: "Thank you call",
  new_product: "New product introduction",
  promotion: "Product promotion",
  prescription: "Prescription generation",
  existing_product: "Existing product discussion",
  product_feedback: "Product feedback",
  samples: "Sample distribution",
  order: "Order collection",
  business_development: "Business development",
  relationship: "Relationship building",
  payment: "Payment follow-up",
  complaint: "Complaint resolution",
  other: "Other",
};

export type Meeting = "met" | "not_met" | "unavailable" | "cancelled";
export const MEETINGS: Meeting[] = ["met", "not_met", "unavailable", "cancelled"];
/** A phone call's outcome as My phone calls words it (sellers/calls.tsx), for a customer's Call
 *  history (29 Nov). */
export const PHONE_OUTCOME_WORDS: Record<string, string> = {
  reached: "Talked",
  ordered: "Ordered",
  call_back: "Call back",
  no_answer: "No answer",
  not_interested: "Not interested",
  won_back: "Won back",
};
export const MEETING_WORDS: Record<Meeting, string> = {
  met: "Met",
  not_met: "Not met",
  unavailable: "Unavailable",
  cancelled: "Appointment cancelled",
};
export type Nature = "promotional" | "business" | "both";
export const NATURES: Nature[] = ["promotional", "business", "both"];
export const NATURE_WORDS: Record<Nature, string> = {
  promotional: "Promotional",
  business: "Business",
  both: "Both",
};
export type Outcome = "business" | "opportunity" | "follow_up" | "none";
export const OUTCOMES: Outcome[] = ["business", "opportunity", "follow_up", "none"];
export const OUTCOME_WORDS: Record<Outcome, string> = {
  business: "Business generated",
  opportunity: "Business opportunity",
  follow_up: "Follow-up required",
  none: "No business",
};
/** Said by the MR, never worked out (a meeting without an order may be productive); "pending"
 *  waits for the team lead. */
export type Productive = "yes" | "no" | "pending";
export const PRODUCTIVES: Productive[] = ["yes", "no", "pending"];
export const PRODUCTIVE_WORDS: Record<Productive, string> = {
  yes: "Productive",
  no: "Not productive",
  pending: "Not sure yet",
};
export type Reaction = "will_prescribe" | "prescribes" | "needs_info" | "not_interested";
export const REACTIONS: Reaction[] = ["will_prescribe", "prescribes", "needs_info", "not_interested"];
export const REACTION_WORDS: Record<Reaction, string> = {
  will_prescribe: "Will prescribe",
  prescribes: "Already prescribes",
  needs_info: "Wants more information",
  not_interested: "Not interested",
};
export type Demand = "high" | "normal" | "low";
export const DEMAND_WORDS: Record<Demand, string> = { high: "High", normal: "Normal", low: "Low" };

export type FollowUpKind = "visit" | "order" | "payment" | "product" | "opportunity" | "other";
export const FOLLOW_UP_KINDS: FollowUpKind[] = ["visit", "order", "payment", "product", "opportunity", "other"];
export const FOLLOW_UP_WORDS: Record<FollowUpKind, string> = {
  visit: "Visit again",
  order: "Order",
  payment: "Payment",
  product: "Product discussion",
  opportunity: "Business opportunity",
  other: "Other",
};

/** Why a planned visit didn't happen: GetMeds' SEFMED reasons, and two of the CRM's. */
export type MissReason = "out_of_town" | "not_available" | "busy" | "closed" | "rescheduled" | "other";
export const MISS_REASONS: MissReason[] = ["out_of_town", "not_available", "busy", "closed", "rescheduled", "other"];
export const MISS_WORDS: Record<MissReason, string> = {
  out_of_town: "Out of town",
  not_available: "Not available",
  busy: "Busy",
  closed: "Clinic / office closed",
  rescheduled: "Moved to another day",
  other: "Others",
};

/** A day nobody stopped, as every page says it (Aryan, 29 Nov: "it simply turns off by itself at
 *  midnight"; mr/day-end.ts). */
export const ENDED_BY_ITSELF = "Ended by itself at midnight";

export type VisitStatus = "planned" | "done" | "skipped" | "missed";
/** A visit as the list shows it: New (not checked in), At the place, Closed, Skipped, Missed. */
export const STATE_WORDS = {
  new: "New",
  at: "At the place",
  closed: "Closed",
  skipped: "Skipped",
  missed: "Missed",
} as const;
export type VisitState = keyof typeof STATE_WORDS;
export const stateOf = (visit: { status: VisitStatus; checkedInAt: string | null }): VisitState =>
  visit.status === "done"
    ? "closed"
    : visit.status === "skipped"
      ? "skipped"
      : visit.status === "missed"
        ? "missed"
        : visit.checkedInAt
          ? "at"
          : "new";

export type ClientCard = {
  id: number;
  kind: ClientKind;
  /** The CRM customer's own kind (drugstore, distributor…). */
  customerKind: string;
  code: string | null;
  name: string;
  specialty: string | null;
  category: string | null;
  city: string | null;
  zone: string | null;
  /** A hospital's Government / Private, a firm's type, a doctor's hospital. */
  detail: string | null;
  pinned: boolean;
  /** Where it was pinned on a visit ("lat,lng"), for the maps (People today, 30 Nov). */
  pin: string | null;
  prefDays: string[];
  prefTime: string | null;
  assignedTo: { id: number; name: string } | null;
};

export type VisitCard = {
  id: number;
  day: string;
  status: VisitStatus;
  checkedInAt: string | null;
  doneAt: string | null;
  person: { id: number; name: string };
  client: ClientCard;
  objectives: string[];
  priority: number | null;
  unplanned: boolean;
  meeting: Meeting | null;
  outcome: Outcome | null;
  productive: Productive | null;
  nature: Nature | null;
  skipReason: string | null;
  distanceM: number | null;
  /** Orders booked at this visit (centavos). */
  booked: number;
};

export type DayEvent = {
  at: string;
  kind: "start" | "place" | "break" | "resume" | "stop";
  workType: WorkType | null;
  cities: string[] | null;
  note: string | null;
  place: string | null;
};

export type DayState = {
  day: string;
  workType: WorkType;
  workNote: string | null;
  cities: string[];
  workingWith: { id: number; name: string }[];
  startedAt: string;
  startPlace: string | null;
  endedAt: string | null;
  /** Nobody stopped it: it ended by itself at the midnight after its day (Aryan, 29 Nov), its
   *  `endedAt` that midnight, its day report not sent. */
  endedByItself: boolean;
  endPlace: string | null;
  onBreak: boolean;
  breakSince: string | null;
  breakMinutes: number;
  events: DayEvent[];
  report: {
    status: "open" | "sent" | "seen";
    note: string | null;
    sentAt: string | null;
    seenBy: string | null;
    seenAt: string | null;
    seenNote: string | null;
  };
};

/** How the field stands for this person, and whom they report to. */
export type MrMe = {
  access: MrAccess | null;
  /** Whom they report to, with their title ("Sales Coach"), to name them by it. */
  lead: { id: number; name: string; title?: string | null } | null;
};

/** The MR's Home (SEFMED's dashboard): the day's circle, today's numbers, the next visit. */
export type MrHome = {
  today: string;
  person: { id: number; name: string };
  day: DayState | null;
  /** Today's cities from the tour plan, else from the day's planned visits. */
  plannedCities: string[];
  plannedWork: WorkType | null;
  /** Cities the MR's clients are in (to pick the day's). */
  cities: string[];
  /** Each with their HQ (null for a lead), named first on the screen. */
  partners: { id: number; name: string; hq: string | null }[];
  counts: {
    planned: number;
    open: number;
    done: number;
    skipped: number;
    missed: number;
    met: number;
    productive: number;
    booked: number;
    bookedAmount: number;
  };
  next: VisitCard | null;
  /** Today's visits, every kind together: the one being worked first, then those still to go, then the rest. */
  visits: VisitCard[];
  tiles: { doctors: number; hospitals: number; firms: number; followUpsDue: number; claimed: number };
  can: { work: boolean };
};

export type CallProduct = {
  medicineId: number;
  name?: string;
  promoted: boolean;
  reaction: Reaction | null;
  prescribing?: boolean | null;
  competitor?: string | null;
  inStock?: boolean | null;
  stock?: number | null;
  sold?: number | null;
  demand?: Demand | null;
};

export type CallDetails = {
  met?: string[];
  pharmacy?: string | null;
  purchasing?: string | null;
  institutional?: string | null;
  chemist?: string | null;
  money?: string | null;
  market?: string | null;
  competitors?: string | null;
};

export type CloseCallInput = {
  meeting: Meeting;
  objectives: string[];
  objectiveNote?: string | null;
  products: CallProduct[];
  prescribing?: { medicineId: number; prescribing: boolean; top5: boolean }[] | null;
  call?: CallDetails | null;
  nature?: Nature | null;
  outcome: Outcome;
  productive: Productive;
  feedback?: string | null;
  notes?: string | null;
  chanceAmount?: number | null;
  chanceOn?: string | null;
  followUp?: { on: string; kind: FollowUpKind; what: string } | null;
  nextDay?: string | null;
  place?: string | null;
};

/** A CRM order on a field page: placed at a visit, or the customer's latest. */
export type FieldOrder = { id: number; code: string | null; on: string; total: number; status: string; statusWord: string; by: string };

export type VisitPage = {
  visit: VisitCard & {
    objectiveNote: string | null;
    checkInPlace: string | null;
    closedPlace: string | null;
    closedDistanceM: number | null;
    notes: string | null;
    feedback: string | null;
    chanceAmount: number | null;
    chanceOn: string | null;
    nextDay: string | null;
    addedWhy: string | null;
    call: CallDetails;
    products: CallProduct[];
    workingWith: { id: number; name: string }[];
    judged: { by: string; at: string; note: string | null } | null;
    files: { id: number; name: string; mime: string }[];
    changes: { what: string; fromDay: string | null; toDay: string | null; note: string | null; by: string; at: string }[];
  };
  client: ClientCard & {
    address: string | null;
    phone: string | null;
    contactPerson: string | null;
    pin: string | null;
    worksAt: { id: number; name: string } | null;
  };
  /** The last five visits to this client, by anyone (SEFMED's View last five visits). */
  history: {
    id: number;
    day: string;
    person: string;
    status: VisitStatus;
    checkedInAt: string | null;
    doneAt: string | null;
    objectives: string[];
    objectiveNote: string | null;
    meeting: Meeting | null;
    outcome: Outcome | null;
    feedback: string | null;
    notes: string | null;
  }[];
  /** The customer's latest CRM orders, and what it owes (from Finance's dues). */
  orders: FieldOrder[];
  owed: { total: number; overdue: number };
  followUps: { id: number; dueOn: string; kind: FollowUpKind; what: string; by: string }[];
  prescribing: { medicineId: number; name: string; prescribing: boolean; top5: boolean }[];
  medicines: { id: number; name: string; strength: string | null }[];
  /** The CRM orders placed at this visit (the call's business). */
  placed: FieldOrder[];
  /** Samples and gifts given at this visit (the samples module), and what the MR holds. */
  samplesGiven: { medicineId: number; name: string; kind: "samples" | "gifts"; qty: number }[];
  samplesHeld: number;
  /** The call's form as typed before stepping out to place the order. */
  draft: Record<string, unknown> | null;
  /** Each with their HQ (null for a lead), named first on the screen. */
  partners: { id: number; name: string; hq: string | null }[];
  can: {
    work: boolean;
    checkIn: boolean;
    close: boolean;
    skip: boolean;
    move: boolean;
    book: boolean;
    reopen: boolean;
    judge: boolean;
  };
};

export type VisitList = {
  today: string;
  person: { id: number; name: string } | null;
  /** "all": every kind together (the All tab, 28 Nov). */
  kind: ClientKind | "all";
  day: string | null;
  month: string | null;
  counts: Record<ClientKind, number>;
  states: Record<VisitState, number>;
  rows: VisitCard[];
  people: { id: number; name: string }[];
  can: { work: boolean };
};

export type DayReport = {
  day: string;
  today: string;
  person: { id: number; name: string };
  state: DayState | null;
  workedMinutes: number;
  /** A day that ended by itself (not stopped): its hours run to the last thing done in the field
   *  that day, this moment (as HR ends a day nobody ended at the last thing they did); else null. */
  workedTo: string | null;
  visits: {
    planned: number;
    done: number;
    skipped: number;
    missed: number;
    open: number;
    unplanned: number;
    met: number;
    notMet: number;
    productive: number;
    notProductive: number;
    pending: number;
    promotional: number;
    business: number;
    both: number;
  };
  open: VisitCard[];
  closed: VisitCard[];
  notDone: VisitCard[];
  business: {
    booked: number;
    bookedAmount: number;
    chances: number;
    chanceAmount: number;
    followUpsMade: number;
    followUpsDue: number;
    samples: number;
  };
  /** Claimed: waiting or approved; rejected: sent back by the lead, shown apart (29 Nov). */
  expenses: { generated: number; claimed: number; rejected: number; lines: number };
  can: { send: boolean; see: boolean };
};

export type ClientList = {
  kind: ClientTab;
  scope: "mine" | "team";
  counts: { mine: number; team: number };
  rows: (ClientCard & {
    lastVisit: string | null;
    nextVisit: string | null;
    visitsThisMonth: number;
    /** A patient: the field never visits them (no visit, no field page: the CRM's customer page). */
    patient: boolean;
    /** The sales side, as the customer list has it (29 Nov, "count both"): their own orders here and
     *  in Zoho, a doctor's patients' orders apart (`sent`), the last of all of them, what it owes. */
    orders: number;
    sent: number;
    lastOrderAt: string | null;
    owed: number;
    /** A doctor's PRC number (shown on the card, found by the search). */
    prc: string | null;
    /** A patient with an open guarantee-letter case at PAP (no second "Hand to PAP"). */
    papOpen: boolean;
  })[];
  more: boolean;
  can: { add: boolean; team: boolean };
};

/** The field's own fields of a customer (SEFMED's KOL / hospital / firm fields). */
export type FieldProfile = {
  category: string | null;
  dispensing: boolean | null;
  qualification: string | null;
  gender: "male" | "female" | "other" | null;
  hospitalType: "government" | "private" | null;
  hospitalClass: "general" | "specialty" | null;
  firmType: FirmType | null;
  contactPerson: string | null;
  zone: string | null;
  prefDays: string[];
  prefTime: string | null;
  firmId: number | null;
  visitsAMonth: number | null;
};

export type ClientPage = {
  client: ClientCard &
    FieldProfile & {
      address: string | null;
      phone: string | null;
      email: string | null;
      licenceNo: string | null;
      pin: string | null;
      active: boolean;
      worksAtName: string | null;
      firmName: string | null;
      offList: boolean;
      offAsked: { by: string; at: string; why: string } | null;
      nextVisit: { id: number; day: string } | null;
    };
  history: VisitPage["history"];
  orders: FieldOrder[];
  owed: { total: number; overdue: number };
  /** Calls in all: the visits closed and the phone calls logged on the customer (29 Nov). */
  calls: number;
  /** Of them, the phone calls. */
  phoneCalls: number;
  /** A doctor's tier on each Rx CHC list that holds him (29 Nov, decision 10): it decides his
   *  visits a month there (Tier 1 four, Tier 2 twice, Tier 3 once), over the typed number; the
   *  one looking's own list first (`mine`), with their visits closed this month. */
  tiers?: { seatId: number; hq: string | null; person: string | null; tier: 1 | 2 | 3; visits: number; done: number; mine: boolean }[];
  can: { profile: boolean; category: boolean; visit: boolean; order: boolean; askOff: boolean; answerOff: boolean };
};

export type FollowUpRow = {
  id: number;
  dueOn: string;
  kind: FollowUpKind;
  what: string;
  status: "open" | "done" | "dropped";
  client: { id: number; name: string; kind: ClientKind };
  person: { id: number; name: string };
  visitId: number | null;
  doneAt: string | null;
  doneNote: string | null;
};

/** The team lead's Home: each MR today, and what waits for the lead. */
export type TeamToday = {
  day: string;
  today: string;
  people: {
    id: number;
    name: string;
    started: string | null;
    workType: WorkType | null;
    cities: string[];
    ended: string | null;
    /** Their day wasn't stopped: it ended by itself at midnight (Aryan, 29 Nov). */
    endedByItself: boolean;
    onBreak: boolean;
    /** Visits of the tour plan, and all the day's visits (added on the day too). */
    planned: number;
    visits: number;
    done: number;
    skipped: number;
    missed: number;
    open: number;
    productive: number;
    booked: number;
    bookedAmount: number;
    at: string | null;
    report: "open" | "sent" | "seen" | null;
    /** Absent days in the day's month so far, as View attendance and Who's working count them (28 Nov). */
    absent: number;
    /** Why they are not due at work that day, when they haven't started it: a rest day (off their
     *  schedule), a holiday (their town's too) or approved leave, as Who's working reads the day
     *  (29 Nov); approved work from home (wfh) or official business (ob), no absence either (Aryan,
     *  29 Nov); null when they are due (or started). */
    off: "rest" | "holiday" | "leave" | "wfh" | "ob" | null;
  }[];
  /** visits: all the day's visits (the tour plan's and those added on the day), as each row and the
   *  day's visits list count them; planned: the tour plan's only. off: the people not due at work
   *  that day (a rest day, a holiday, leave) or working from home or on official business, who
   *  didn't start a field day, left out of the day's attendance (neither present nor absent). */
  totals: {
    people: number;
    started: number;
    planned: number;
    visits: number;
    done: number;
    missed: number;
    bookedAmount: number;
    reportsToSee: number;
    off: number;
  };
  /** plansMonth: the month (YYYY-MM) of the oldest tour plan waiting, null when none waits. */
  waiting: { reports: number; judge: number; plans: number; plansMonth: string | null; deviations: number; expenses: number };
  /** SEFMED's dashboard: the app's clients, closed calls today / this week / this month, the
   *  Call Champion (most calls closed today), and the field's activity today. */
  clients: { doctors: number; hospitals: number; firms: number };
  closed: { today: number; week: number; month: number };
  champions: { id: number; name: string; closed: number }[];
  feed: { at: string; name: string; personId: number; what: "checked_in" | "closed"; client: string; visitId: number; meeting: Meeting | null; booked: number }[];
};

export type LeadQueue = {
  reports: { personId: number; name: string; day: string; sentAt: string; done: number; missed: number }[];
  judge: (VisitCard & { feedback: string | null })[];
};

// ---- Tour plan ----

export type PlanStatus = "draft" | "sent" | "approved" | "sent_back";
export const PLAN_WORDS: Record<PlanStatus, string> = {
  draft: "Not sent yet",
  sent: "With the team lead",
  approved: "Approved",
  sent_back: "Sent back",
};

export type PlanMonth = {
  month: string;
  today: string;
  person: { id: number; name: string };
  plan: { status: PlanStatus | null; revision: number; sentAt: string | null; decidedBy: string | null; decidedAt: string | null; note: string | null };
  days: {
    day: string;
    work: boolean;
    holiday: string | null;
    leave: "approved" | "asked" | "refused" | null;
    plan: { workType: WorkType; cities: string[]; workingWith: { id: number; name: string }[]; note: string | null } | null;
    planned: number;
    done: number;
    backDated: number;
  }[];
  cities: string[];
  revisions: { revision: number; status: "approved" | "sent_back"; by: string; at: string; note: string | null; visits: number }[];
  deviations: DeviationRow[];
  can: { edit: boolean; send: boolean; decide: boolean };
};

export type DeviationRow = {
  id: number;
  person: { id: number; name: string };
  day: string;
  kind: "moved" | "added" | "dropped" | "place";
  visitId: number | null;
  client: string | null;
  fromDay: string | null;
  toDay: string | null;
  note: string;
  status: "waiting" | "approved" | "rejected";
  decidedBy: string | null;
  decisionNote: string | null;
  madeAt: string;
};
export const DEVIATION_WORDS = {
  moved: "Visit moved",
  added: "Visit added",
  dropped: "Visit dropped",
  place: "Work place changed",
} as const;

// ---- Expenses ----

export type ExpenseHead = {
  code: string;
  name: string;
  allowance: "per_diem" | "ta" | null;
  needsBill: boolean;
  active: boolean;
  /** Whether the one looking may add an expense under it: "Country Mentor" is no MedRep's head
   *  (29 Nov, decision 14), a lead's and a head's only. */
  offered?: boolean;
};
/** open: a day's allowance not claimed yet; pending: claimed, with the lead; sent_back: rejected
 *  with why (put right, it waits again). */
export type ExpenseStatus = "open" | "pending" | "approved" | "sent_back";
export const EXPENSE_STATUS_WORDS: Record<ExpenseStatus, string> = {
  open: "Not claimed",
  pending: "Claimed",
  approved: "Approved",
  sent_back: "Rejected",
};
export type ExpenseRow = {
  id: number;
  person: { id: number; name: string };
  day: string;
  head: string;
  headName: string;
  auto: boolean;
  generated: number;
  claimed: number;
  approved: number | null;
  note: string | null;
  hasFile: boolean;
  status: ExpenseStatus;
  decidedBy: string | null;
  decisionNote: string | null;
};
export type ExpenseMonth = {
  month: string;
  today: string;
  person: { id: number; name: string } | null;
  heads: ExpenseHead[];
  rows: ExpenseRow[];
  /** Claimed: waiting or approved (a rejected line is left out, 29 Nov); rejected: sent back. */
  totals: { generated: number; claimed: number; approved: number; waiting: number; rejected: number };
  people: { id: number; name: string }[];
  allowances: { workType: WorkType; perDiem: number; ta: number }[];
  can: { add: boolean; decide: boolean; setRates: boolean };
};
