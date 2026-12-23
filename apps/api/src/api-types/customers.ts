// What the API sends and takes: customers. All of them are re-exported by ../types.ts.
import type { ReorderState } from "./checks";

// ---- Customers: hospitals, doctors, patients and business buyers. ----

export type CustomerKind =
  | "hospital"
  | "doctor"
  | "patient"
  | "drugstore"
  | "distributor"
  | "government";
export type PaymentTerms = "advance" | "cod" | "days";

/** What the person may do with customers. What they may SEE is decided by the API. */
export type CustomerCan = {
  /** Add a customer, and change the contact details of one they can see. */
  add: boolean;
  /** Change the area, the payment terms and the credit limit, and mark a new customer reviewed. */
  manage: boolean;
  /** Change only the payment terms and the credit limit (Finance too). */
  credit: boolean;
  /** Shown what the customer bought, paid and owes, and their credit limit (not Dispatch). */
  money: boolean;
};

export type CustomerRow = {
  id: number;
  code: string;
  kind: CustomerKind;
  name: string;
  phone: string | null;
  city: string | null;
  area: string | null;
  /** The HQ the customer belongs to (TAFT, ON SITE): their territory's, never its whole name; none
   *  without a territory, or for a lead's own (28 Nov). */
  hq: string | null;
  /** Who holds the seat of the customer's area today (an area no seat holds: its MedReps). */
  medrep: string | null;
  /** A doctor's PRC licence number, when on file. */
  prc: string | null;
  specialty: string | null;
  worksAt: string | null;
  review: "ok" | "to_review";
  /** Whom the MedRep reports to. */
  manager: string | null;
  /** Who works the patient's latest enquiry at the Online desk. */
  deskOwner: string | null;
  /** A lead's or head's own customer (no HQ, added by them: their own line, 28 Nov): that lead. */
  ownLine?: string | null;
  /** Their own orders: this CRM's (not drafts or cancelled) and Zoho's history (29 Nov: one count on
   *  the list, the table, /doctors and their own page). */
  orders: number;
  /** A doctor's: the orders of patients he sent (his referrals), not in `orders` (29 Nov). */
  sent?: number;
  /** The last of both (Aryan's "count both", 28 Nov): their own and, for a doctor, a patient's he sent. */
  lastOrderAt: string | null;
  /** Open invoices not paid (cash on delivery once delivered), centavos. */
  owed: number;
  /** Of it, past its due day. */
  overdue: number;
  creditLimit: number | null;
  /** A patient's doctor (Aryan, 30 Nov: the hub's Clients Directory had every patient in one list;
   *  ours says on each patient who sent or dispensed to them): the doctor of their latest order
   *  through a doctor, here or in Zoho's history, and the way it came. None for other kinds. */
  doctor?: { id: number | null; name: string; way: "referral" | "dispense" | null } | null;
  /** A patient's prescription on file (their papers, or one attached to any of their orders). */
  rx?: boolean;
  /** A patient's refill, as Patients' refills reads it (the same rule): on time ("ok"), soon, due,
   *  late, at risk, lost; none with no order in two years (the Directory's Patients, 30 Nov). */
  refill?: "ok" | ReorderState | null;
  /** What a patient bought in the 12 months (their own orders here and in Zoho), centavos. */
  year?: number;
  /** A patient's guarantee-letter agency (DSWD, PCSO…) on their latest letter order. */
  agency?: string | null;
};

export type CustomerList = {
  can: CustomerCan;
  kinds: { key: CustomerKind; label: string; plural: string }[];
  /** How many customers of each kind this person can see. */
  counts: Partial<Record<CustomerKind, number>>;
  /** On Customers to check (?review=1): those still to check, of each kind, for the list's kind
   *  tabs (29 Nov: they counted every customer, "All 39" over a list of 12). */
  checkCounts?: Partial<Record<CustomerKind, number>>;
  total: number;
  page: number;
  pageSize: number;
  rows: CustomerRow[];
  /** Who looks after the customers listed (every filter but the MedRep), the most first. */
  byRep: { id: number; name: string; channel: string | null; area: string | null; count: number }[];
  /** Listed customers nobody looks after yet. */
  unassigned: number;
  /** The kind's customers as a whole (not narrowed by the search). */
  summary: { all: number; toCheck: number; orderedThisMonth: number; neverOrdered: number };
};

export type CustomerInput = {
  kind: CustomerKind;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  /** The town and barangay picked from the PSA's list (PSGC codes, 30 Nov, places phase B); when a
   *  town is picked, `city` is its name. Left out: the place stays as it was. */
  townCode?: string | null;
  barangayCode?: string | null;
  specialty?: string | null;
  worksAt?: number | null;
  licenceNo?: string | null;
  licenceExpires?: string | null;
  /** The licence to operate as Zoho kept it: who holds it, what it is for, the day it was issued. */
  licenceOwner?: string | null;
  ltoType?: string | null;
  licenceIssued?: string | null;
  tin?: string | null;
  note?: string | null;
  /** Only those who manage customers set these; from anyone else they are ignored. */
  areaId?: number | null;
  paymentTerms?: PaymentTerms;
  paymentDays?: number | null;
  creditLimit?: number | null;
  /** A person's title (Dr., Ms.), first and last name (getmeds-system's form, 12 Dec): `name` is
   *  made of them on the form. */
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  /** Where the medicine goes when it isn't the address; none: the address. */
  deliveryAddress?: string | null;
  /** A business's person to call: name, position, phone. */
  contactName?: string | null;
  contactRole?: string | null;
  contactPhone?: string | null;
  /** The answers to the Customer Type's own questions (customer_question), by key. */
  profile?: Record<string, ProfileValue>;
};

export type ProfileValue = string | number | string[] | null;

/** One question of the customer form (Admin panel → Customer form, 12 Dec). */
export type CustomerField = {
  id: number;
  key: string;
  label: string;
  type: "text" | "long_text" | "number" | "money" | "date" | "phone" | "choice" | "multi_choice";
  section: string;
  options: string[];
  /** The Customer Types it is asked of; none: every type. */
  kinds: string[];
  /** The Divisions whose people are asked it; none: every Division. */
  divisions: string[];
  required: boolean;
  hidden: boolean;
  help: string | null;
  sort: number;
  standard: boolean;
};
export type CustomerFieldList = { can: { edit: boolean }; fields: CustomerField[] };
export type CustomerFieldInput = {
  label: string;
  type: CustomerField["type"];
  section?: string | null;
  options?: string[];
  kinds?: string[];
  divisions?: string[];
  required?: boolean;
  hidden?: boolean;
  help?: string | null;
};

/** A business customer's paper (the hub asked a hospital for all three). */
/** A business's three papers, a patient's prescription and valid ID, and any other file. */
export type CustomerPaperKind =
  | "bir_2303"
  | "lto_permit"
  | "business_permit"
  | "prescription"
  | "valid_id"
  | "senior_id"
  | "other";
export type CustomerPaper = {
  id: number;
  kind: CustomerPaperKind;
  kindLabel: string;
  name: string;
  by: string;
  at: string;
};

export type CustomerDetail = {
  can: CustomerCan;
  today: string;
  kinds: CustomerList["kinds"];
  areas: { id: number; name: string; channel: string }[];
  /** A hospital's, distributor's or drugstore's papers, and what of the hub's list is not there
   *  yet (the licence's details and the three papers): Management checks the customer with it. */
  papers: CustomerPaper[];
  missing: string[];
  customer: Required<Omit<CustomerInput, "worksAt">> & {
    id: number;
    code: string;
    /** False when switched off: the page opens to read only, its history kept (15 Dec). */
    active: boolean;
    /** The picked barangay's name (null when none is picked). */
    barangay: string | null;
    /** Its HQ comes from the map: its town lies in a territory (doctors and hospitals, 30 Nov). */
    byMap: boolean;
    worksAtId: number | null;
    worksAt: string | null;
    area: string | null;
    /** The HQ it belongs to (TAFT, ON SITE), shown in place of the territory's whole name (28 Nov). */
    hq: string | null;
    channel: string | null;
    medrep: string | null;
    review: "ok" | "to_review";
    reviewedBy: string | null;
    addedBy: string;
    addedAt: string;
    licenceState: "none" | "ok" | "soon" | "expired";
    /** The Manila day of the customer's last order, if any. */
    lastOrderOn: string | null;
    /** Whether it is in the asking MedRep's own area. */
    inMyArea: boolean;
    /** What they owe now (open invoices; cash on delivery once delivered), and of it past due. */
    owed: number;
    overdue: number;
    /** Days the oldest past-due invoice is late (0 when none). */
    overdueDays: number;
    /** A guarantee-letter patient's way of paying in words, "Guarantee letter · PCSO" (the agency
     *  left out when not known), shown where "Cash on delivery" names another's (Aryan, 29 Nov: a
     *  letter is one payment way among the others); null for everyone else. */
    letter?: string | null;
  };
  /** A hospital's doctors. */
  doctors: { id: number; name: string; specialty: string | null }[];
  /** What the customer's channel keeps on it (Aryan, 19 Nov: "as the MedRep picks, the relevant
   *  things come"): a hospital's accreditation with 2MG and our medicines on its formulary; an
   *  agency's or hospital's tenders won and not yet delivered by an order (an order may say which
   *  award it delivers); a pharmacy's agreed CLIDP prices; a chain's listings. Empty for a patient. */
  standing: {
    accreditation: { status: "applied" | "accredited" | "refused"; onDay: string; validUntil: string | null } | null;
    formulary: { approved: number; requested: number };
    /** `lines`: the bid, medicine by medicine (one piece's price in centavos, VAT in). */
    awards: { id: number; code: string; title: string; step: string; deliverBy: string | null; lines: { medicineId: number; qty: number; unitPrice: number }[] }[];
    clidpRates: { medicineId: number; medicine: string; unitPrice: number; moq: number | null; agreedOn: string }[];
    listed: number;
  };
};

/** A customer already on file that matches what is being typed: enough to recognise it, no more. */
export type CustomerMatch = {
  id: number;
  kind: CustomerKind;
  name: string;
  city: string | null;
  /** The phone with all but its last four digits hidden. */
  phone: string | null;
  medrep: string | null;
  /** Whether this person may open it. */
  mine: boolean;
  /** What matched: the phone, a doctor's PRC licence number, or the name. */
  why: "phone" | "licence" | "name";
};

/** What a MedRep's area holds, for Home and My area. */
export type MyArea = {
  area: { id: number; name: string; cities: string[]; channel: string | null } | null;
  counts: Partial<Record<CustomerKind, number>>;
  toReview: number;
  /** Hospitals, doctors and buyers in view with no order in the last 60 days. */
  quiet: number;
  /** Who the person reports to, up the line: "Daniel, Area manager", "Vanessa, HOSP head". */
  line: string[];
};
