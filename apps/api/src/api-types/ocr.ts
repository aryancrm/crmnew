// What the API sends and takes: ocr. All of them are re-exported by ../types.ts.
import type { Role } from "../people/roles";
import type { LeaveKind } from "./hr-time";
import type { SeatWorks } from "./org";
import type { PayPeriod } from "./payroll";

// ---- Smart OCR & AI Vision auto-fill (apps/api/src/ocr/)

export type OcrDocKind =
  | "bill"
  | "expense"
  | "payment_slip"
  | "form_2307"
  | "gl"
  | "vendor_credit"
  | "credit_note"
  | "bank_statement";

export type OcrProviderKind = "local_pdf" | "local_tesseract" | "local_trulyfreeocr" | "local_text" | "gemini" | "openai";

/** How a file's text was read (ocr/engine.ts): its own text, the document reader, or tesseract.js here. */
export type OcrEngineKind = "text_layer" | "trulyfreeocr" | "tesseract_js";
export type OcrWord = { word: string; x1: number; y1: number; x2: number; y2: number; confidence: number };
/** One page's words with their boxes, in the page picture's pixels (the reader's JSON). */
export type OcrPage = { page: number; width: number; height: number; words: OcrWord[] };

/**
 * A file read in the background (ocr/jobs.ts, PLAN 44): any module hands one in and asks again
 * until it is done. Only the person who handed it in sees it. `fields` when it was handed in for
 * a kind of paper (the scan-and-fill's), worked out against today's records each time it is asked.
 */
export type OcrJob = {
  id: number;
  status: "queued" | "running" | "done" | "failed";
  fileName: string;
  fileMime: string;
  purpose: string | null;
  kind: OcrDocKind | null;
  lang: string;
  engine: OcrEngineKind | null;
  pageCount: number | null;
  hadTextLayer: boolean;
  tries: number;
  error: string | null;
  text: string | null;
  fields: OcrResult | null;
  /** A searchable PDF to download: the reader's copy, or the file itself when it already was one. */
  searchablePdf: boolean;
  createdAt: string;
  finishedAt: string | null;
};

export type OcrResult = {
  kind: OcrDocKind;
  provider: OcrProviderKind;
  aiConfigured: boolean;
  confidence: "high" | "medium" | "low";
  rawText: string;
  party: {
    id: number | null;
    name: string | null;
    tin: string | null;
    matchBy: "tin" | "name" | "none";
    defaultAtc: string | null;
    defaultPurchaseType: string | null;
    defaultVatKind: string | null;
    defaultAccount?: string | null;
    currency: string | null;
    paymentTerms: string | null;
    suggestedMatches?: { id: number; name: string; tin: string | null; reason: string }[];
  };
  docNumber: string | null;
  reference: string | null;
  docDate: string | null;
  dueDate: string | null;
  subTotalCentavos: number | null;
  vatCentavos: number | null;
  ewtCentavos: number | null;
  totalCentavos: number | null;
  isPartialVat: boolean;
  vatKind: "vat" | "zero" | "exempt" | "none" | null;
  purchaseType: "other_goods" | "services" | "capital_goods" | "importation" | null;
  atcCode: string | null;
  supplierOrigin: "local" | "foreign";
  paymentMethod: "bank" | "cash" | "check" | "ewallet" | "other" | null;
  moneyAccountGuess: string | null;
  glAgency: "pcso" | "dswd" | "ovp" | "op" | null;
  patientName: string | null;
  lines: {
    description: string;
    qty: number;
    rateCentavos: number;
    taxPct: number;
    amountCentavos: number;
    accountGuess: string | null;
  }[];
  bankRows: { date: string; description: string; reference: string | null; amount: number }[];
  duplicate: { docId: number; kind: string; number: string; date: string } | null;
  warnings: string[];
};

/** The Admin's accounts page (docs/PLAN.md 34): each login, who holds it, its security. */
export type AdminAccount = {
  id: number;
  name: string;
  email: string | null;
  role: Role;
  roleLabel: string;
  active: boolean;
  /** Nobody holds it yet: HR gives it to a joiner. */
  open: boolean;
  seat: string | null;
  employeeCode: string | null;
  twoStep: boolean;
  lastSignInAt: string | null;
  madeAt: string;
  /** A one-time password waits to be changed at the first sign-in. */
  mustChangePassword: boolean;
  lockedUntil: string | null;
  sessions: number;
  /** Where they work (9 Dec): a MedRep as their seat says; a lead in the field when a MedRep under
   *  them is; everyone else in the office. Null for an account nobody holds yet. */
  works: SeatWorks | null;
};

/** One account's history on the record (26 Dec 2026): what was done to it and by whom. */
export type AccountHistory = { events: { id: number; what: string; detail: string | null; by: string | null; at: string }[] };

export type AdminAccounts = {
  accounts: AdminAccount[];
  counts: { all: number; open: number; noTwoStep: number; field: number; office: number };
};

/** The Admin's Home (account/admin-dashboard.ts, 30 Nov). */
export type AdminDashboard = {
  people: {
    active: number;
    assigned: number;
    unassigned: number;
    deactivated: number;
    twoStepOn: number;
    temporaryPassword: number;
    locked: number;
    neverSignedIn: number;
  };
  online: { now: number; today: number; week: number; month: number; sessions: number; acting: number; failedToday: number };
  onlineMinutes: number;
  roles: { role: string; label: string; count: number }[];
  /** The last 30 days, oldest first (Manila days). */
  days: { day: string; signIns: number; failed: number; changes: number; people: number }[];
  /** The activity log's first line: the days before it have no figures. */
  logSince: string | null;
  /** Most changes in the last 7 days, by account. */
  busiest: { id: number; name: string; role: string; roleLabel: string; changes: number }[];
  /** The last sign-ins, refusals and acting. */
  recent: { id: number; at: string; kind: string; what: string; who: string | null; through: string | null; ip: string | null }[];
  system: { signUpsWaiting: number; slowAnswers: number; slowestPath: string | null };
};

/** Who holds each place (30 Nov, PLACES-PLAN.md phase 2): the CEO gives places (by PSGC code) to the
 *  businesses; a business's head splits them among its seats. The narrowest wins. */
export type PlaceHolders = {
  businesses: { id: number; name: string; head: string | null }[];
  grants: { code: string; unitId: number; by: string; at: string }[];
  seats: { code: string; seatId: number; unitId: number | null; seat: string; hq: string; holder: string | null; by: string; at: string }[];
  can: {
    /** The Admin and the CEO give places to the divisions. */
    give: boolean;
    /** The businesses whose places this person splits among their seats. */
    split: number[];
  };
  /** The seats one may split a place to, for each business one splits. */
  seatChoices: { unitId: number; seatId: number; label: string }[];
  /** Every seat (a person's territory) of the businesses one reads (1 Dec, the map's people): its
   *  business, its team, its HQ and who holds it today; a seat with no places yet too. */
  people: { seatId: number; unitId: number; team: string | null; hq: string; holder: string | null }[];
  /** The seats under the units one leads (a team lead's team, a head's business); none for the CEO,
   *  the Admin and Management. */
  under: number[];
};

/** A hospital as the Department of Health's registry lists it (30 Nov, PLACES-PLAN.md phase 3). */
export type RegistryHospital = {
  /** The registry's facility code (short): one hospital, one code. */
  code: string;
  name: string;
  /** Names it had before. */
  old: string[];
  /** Level 1, 2 or 3 (3 the biggest); null when the registry gives none. */
  level: 1 | 2 | 3 | null;
  beds: number | null;
  owner: "Government" | "Private";
  /** Local government unit, Department of Health, corporation… */
  ownerKind: string | null;
  /** Its city or municipality, by PSGC code (the map's). */
  town: string;
  barangay: string | null;
  street: string | null;
  phone: string | null;
  licensed: boolean;
  licenceTo: string | null;
  /** Where it stands on the map, [longitude, latitude]: the middle of its barangay (a ring around it
   *  when several share one); the registry has no exact spot. */
  at: [number, number];
  spot: "barangay";
};
export type HospitalList = {
  about: string;
  credit: string;
  /** The day the registry was read. */
  read: string;
  hospitals: RegistryHospital[];
  /** A map point [longitude, latitude] for each town and province with hospitals. */
  points: Record<string, [number, number]>;
};

/** Sales on the Territory Map (30 Nov): what was sold in each town over a period, without VAT, in
 *  centavos; a customer with no town picked yet counted apart. */
export type SalesOnMap = {
  from: string;
  to: string;
  towns: { town: string; province: string | null; region: string | null; net: number; invoices: number; customers: number }[];
  unplaced: { net: number; invoices: number; customers: number };
  total: number;
};
/** One place's sales over a period: its best customers (patients summed, never named). */
export type SalesOfPlace = {
  code: string;
  from: string;
  to: string;
  net: number;
  invoices: number;
  customers: number;
  top: { id: number; name: string; kind: string; net: number; invoices: number }[];
  patients: { count: number; net: number };
};
/** Doctors and patients on the Territory Map (30 Nov): each doctor where he is (his pin, his
 *  hospital, his town: `how`), patients only counted per town (never where they live). */
export type CustomersOnMap = {
  doctors: {
    id: number;
    name: string;
    specialty: string | null;
    hospital: string | null;
    hq: string | null;
    holder: string | null;
    at: [number, number];
    how: "pin" | "hospital" | "hospital town" | "town";
    town: string | null;
  }[];
  /** Doctors with no pin, no hospital and no town yet: not on the map. */
  doctorsUnplaced: number;
  /** Each patient a dot round their town's middle (never where they live); a press opens their
   *  history (1 Dec). */
  patients: { id: number; name: string; town: string; province: string | null; at: [number, number] }[];
  /** Patients with no town picked yet: counted, not on the map. */
  patientsUnplaced: number;
  /** Our hospitals not matched to the registry yet, each round its town's middle. */
  hospitals: { id: number; name: string; town: string; province: string | null; at: [number, number] }[];
};
/** The HQ switch (30 Nov): areas named and decided by their HQ, or by the Territory Map's places. */
export type AreaModeState = { mode: "hq" | "map"; by: string | null; at: string | null };
/** In map mode, each area (by its name) named by its places on the Territory Map; in both modes,
 *  each office seat's area by its desk ("Desk b2b5", 7 Dec: the place lasts, the person changes). */
export type AreaNames = { mode: "hq" | "map"; names: Record<string, string>; desks?: Record<string, string> };
/** The places the signed-in person works (30 Nov, map phase A): each seat they hold or act in, with
 *  the places its business's head split to it on the map. */
export type MyPlaces = {
  seats: {
    seatId: number;
    hq: string;
    business: string | null;
    acting: boolean;
    places: string[];
    /** Who gave the seat its places (its business's head), the latest, and when. */
    given: { by: string; at: string } | null;
  }[];
};
/** A registry hospital's sales in Zoho, before this CRM (to 16 Nov 2026): who sold, how much. */
export type HospitalBefore = {
  names: string[];
  invoices: number;
  /** Centavos, as Zoho's invoices total them. */
  total: number;
  first: string | null;
  last: string | null;
  sellers: { seller: string | null; business: string | null; person: string | null; hq: string | null; total: number }[];
};
/** The registry hospitals joined to our own customers (open joins only), and who sold to each in
 *  Zoho before this CRM (the businesses only, for the map's colours). */
export type HospitalJoins = { rows: { code: string; customerId: number; /** This person may open the customer's page. */ opens: boolean }[]; before: { code: string; business: string | null }[] };
/** A city or town found by the picker's search, and what an old typed town reads as. */
export type PlaceFound = { code: string; name: string; within: string };
/** One registry hospital opened on the map: whether it is our customer and how it buys. */
export type HospitalCard = {
  code: string;
  ours: {
    customerId: number;
    /** This person may open the customer's page. */
    opens: boolean;
    name: string;
    customerCode: string | null;
    city: string | null;
    /** The HQ our customer sits in and who holds it today. */
    hq: string | null;
    holder: string | null;
    /** Sold in the last 12 months, without VAT, centavos; invoices then; the last invoice's day. */
    sold12: number;
    invoices12: number;
    lastInvoice: string | null;
    /** Not paid yet, centavos. */
    owed: number;
    /** Doctors in our CRM who work there. */
    doctors: number;
    joinedBy: string;
    joinedAt: string;
  } | null;
  /** Each join and its end, newest first. */
  history: { customer: string; by: string; at: string; endedAt: string | null; endedBy: string | null }[];
  /** Its sales in Zoho before this CRM (30 Nov: "mark which hospitals were Javed's, which MedRep's"). */
  before: HospitalBefore | null;
  /** The CEO, Management, the Admin, or the head of the business holding its town. */
  can: { join: boolean };
};
export type HospitalChoice = { id: number; name: string; code: string | null; city: string | null; joinedTo: string | null };

export type PlaceHistoryRow = {
  what: "business" | "territory";
  to: string;
  by: string;
  at: string;
  endedAt: string | null;
  endedBy: string | null;
};

/** The CEO's approvals where money moves (hr/approvals.ts, 1 Dec): salary changes and payroll
 *  releases HR sent, waiting first, then the last 60 days' answers. Amounts in centavos. */
export type PayApprovalStatus = "waiting" | "approved" | "sent_back" | "withdrawn";
export type PayApprovals = {
  changes: {
    id: number;
    personId: number;
    name: string;
    position: string | null;
    employeeCode: string | null;
    changesSalary: boolean;
    changesAllowance: boolean;
    salaryFrom: number | null;
    salaryTo: number | null;
    allowanceFrom: number | null;
    allowanceTo: number | null;
    why: string | null;
    askedBy: string;
    askedAt: string;
    status: PayApprovalStatus;
    decidedBy: string | null;
    decidedAt: string | null;
    answer: string | null;
  }[];
  releases: {
    id: number;
    month: string;
    /** As HR sent it. */
    people: number;
    net: number;
    /** What it would release now (days put right since); null once answered. */
    nowPeople: number | null;
    nowNet: number | null;
    askedBy: string;
    askedAt: string;
    status: PayApprovalStatus;
    decidedBy: string | null;
    decidedAt: string | null;
    answer: string | null;
  }[];
  can: { decide: boolean; withdraw: boolean };
};

/** HR's dashboard, its Home (hr/desk.ts, 4 Dec 2026): each figure opens the HR page behind it. */
export type HrDesk = {
  today: string;
  people: { working: number; joining: number; detailsMissing: number; vacant: number; joinedThisMonth: number; leftThisMonth: number };
  /** `staff`: the people attendance counts (everyone working but the CEO and the Admin, who don't clock in). */
  day: { in: number; onLeave: number; staff: number };
  /** Waiting for HR itself (leave, forms, fixes routed to HR), sign-ups, and HR's asks at the CEO. */
  waiting: { leave: number; forms: number; fixes: number; signUps: number; payChanges: number; payrollAtCeo: number };
  payroll: {
    current: { key: string; label: string; status: PayPeriod["status"]; payDay: string; people: number | null; net: number | null } | null;
    toRelease: { key: string; label: string; payDay: string } | null;
    last: PeopleOverview["payroll"][number] | null;
  };
  comingUp: {
    starters: { personId: number; name: string; position: string | null; on: string }[];
    holidays: { day: string; name: string; kind: "regular" | "special" }[];
    leave: { id: number; personId: number; name: string; kind: LeaveKind; from: string; to: string }[];
  };
};

/** The CEO's People overview (hr/overview.ts, 1 Dec): read only; the CEO and the Admin not counted. */
export type PeopleOverview = {
  headcount: number;
  vacant: number;
  payChangesWaiting: number;
  payrollWaiting: number;
  today: { in: number; onLeave: number };
  month: { joiners: number; leavers: number; overtimeForms: number };
  byBusiness: { name: string; people: number }[];
  /** The last two released payrolls, newest first; net in centavos. */
  payroll: { month: string; people: number; net: number }[];
};
