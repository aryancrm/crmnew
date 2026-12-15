// What the API sends and takes: online. All of them are re-exported by ../types.ts.
import type { Refill } from "./checks";
import type { CaseType, ChatChannel, WebOrderView } from "./conversations";
import type { PaymentTerms } from "./customers";
import type { InvoiceState } from "./finance";
import type { CanvassQuote, Vat } from "./inventory";
import type { OrderStatus } from "./orders";
import type { CaseHistory, CasePoints } from "./settings";

// ---------------------------------------------------------------- online desk

export type LeadSource =
  | "website"
  | "messenger"
  | "facebook"
  | "instagram"
  | "website_2mg"
  | "website_capsandpills"
  | "phone"
  | "walk_in"
  | "referral"
  | "email"
  | "other";
export type LeadRoad = "regular" | "senior" | "pwd" | "gl";
/** A business buying through the Online desk (Aryan, 19 Nov: those orders count as Online's). */
export type BuyerBusiness = "hospital" | "doctor" | "drugstore" | "distributor" | "government";
export type GlAgency = "dswd" | "pcso" | "ovp" | "op";
export type LeadPaperKind =
  | "rx"
  | "osca_id"
  | "pwd_id"
  | "pwd_booklet"
  | "valid_id"
  | "med_cert"
  | "gl_letter"
  | "pickup_photo"
  | "other"
  | "unsorted";
export type LeadQueue = "all" | "active" | "attention" | "deliver" | "payment" | "done" | "lost";
/** The desk's step line: the saved road steps grouped as the old desk groups them. */
export type DeskStep =
  | "new"
  | "rx"
  | "quote"
  | "papers"
  | "ready"
  | "ordered"
  | "unpaid"
  | "done"
  | "lost";
export type RoadStepWords = { value: string; label: string; hint: string };

export type QuoteLine = {
  medicineId: number;
  medicine: string;
  qty: number;
  packSize: number;
  /** The patient price of one piece on the catalogue when it was quoted. */
  listPrice: number;
  unitPrice: number;
  reason: string | null;
  vat: Vat;
  rx: boolean;
};

export type LeadCard = {
  id: number;
  code: string;
  name: string;
  /** The patient, when someone else is writing for them. */
  patient: string | null;
  phone: string | null;
  source: LeadSource;
  sourceLabel: string;
  caseType: CaseType;
  road: LeadRoad;
  /** Who a PAP case came from, by what they are, with the channel its sale counts in ("MedRep Ryan ·
   *  HOSP"); null otherwise. */
  cameFrom?: string | null;
  /** The doctor who sent the patient (a guarantee letter handed to PAP), named on the case's card
   *  (29 Nov: "My patients with PAP" cards didn't say which doctor). */
  doctor?: string | null;
  /** A business buying through the desk (its kind); null: a patient. */
  buyer: BuyerBusiness | null;
  agency: GlAgency | null;
  city: string | null;
  /** The medicines asked for, in one line. */
  interest: string | null;
  owner: string | null;
  /** Which desk works it now: on the Online desk's list, "pap" is an enquiry it handed to PAP
   *  (still the desk's enquiry, 29 Nov; PAP works it). */
  desk?: "online" | "pap";
  step: RoadStepWords;
  stepIndex: number;
  steps: RoadStepWords[];
  deskStep: DeskStep;
  next: string;
  lost: boolean;
  lostReason: string | null;
  finished: boolean;
  unopened: boolean;
  firstContactAt: string;
  /** The Manila day it came in, for grouping the cards. */
  firstDay: string;
  papers: { needed: number; onFile: number };
  /** The prescription is needed and on file. */
  rxOnFile: boolean;
  order: { id: number; code: string; statusLabel: string } | null;
  /** The conversation it came with, if any. */
  chat: ChatChannel | null;
  awaitingReply: boolean;
  /** Their newest message hasn't been opened on the desk yet. */
  unread: boolean;
  lastMessage: string | null;
  lastMessageAt: string | null;
};

export type LeadDesk = {
  queue: LeadQueue;
  step: DeskStep | null;
  counts: Record<LeadQueue, number>;
  steps: Record<DeskStep, number>;
  /** Each kind of card, with the queue and the road picked. */
  types: { all: number; enquiry: number; website_order: number };
  /** Each payment road, with the queue and the kind picked (senior and PWD together too). */
  roads: { all: number; regular: number; senior_pwd: number; gl: number };
  /** The months the cards came in, newest first (the latest six that have any). */
  months: { key: string; label: string; count: number }[];
  month: string | null;
  cards: LeadCard[];
  /** How many match (the cards are the newest of them). */
  total: number;
  agents: { id: number; name: string }[];
  can: { add: boolean };
};

export type LeadPaper = {
  id: number;
  kind: LeadPaperKind;
  kindLabel: string;
  name: string;
  mime: string;
  size: number;
  by: string;
  at: string;
};

export type LeadCase = {
  lead: {
    id: number;
    code: string;
    source: LeadSource;
    sourceLabel: string;
    caseType: CaseType;
    name: string;
    relation: string | null;
    patientName: string | null;
    phone: string | null;
    email: string | null;
    city: string | null;
    townCode: string | null;
    barangayCode: string | null;
    /** The picked barangay's name. */
    barangay: string | null;
    address: string | null;
    customerId: number | null;
    assignedTo: number | null;
    assignedName: string | null;
    road: LeadRoad;
    agency: GlAgency | null;
    request: string | null;
    /** A business buying (its kind) and the one on file once picked; null: a patient buys. */
    buyerKind: BuyerBusiness | null;
    buyerName: string | null;
    /** The business's own payment terms on file ("30 days"). */
    buyerTerms: string | null;
    quoteSentVia: string | null;
    quoteSentAt: string | null;
    glAppliedOn: string | null;
    glLetterNo: string | null;
    glAmount: number | null;
    glLetterOn: string | null;
    /** What the seller said on handing over (12 Dec): cash the patient adds over the letter, and
     *  whether they pick it up or have it delivered. */
    cashAdded: number | null;
    fulfilment: "pickup" | "deliver" | null;
    glExpiresOn: string | null;
    glVerifiedAt: string | null;
    /** The claim after delivery (guarantee letter). */
    claimSentOn: string | null;
    claimRef: string | null;
    /** PCSO's other two quotations typed by hand: each vendor's name and total, from their written
     *  quote. Empty: they fill themselves from the medicines' prices (`canvassAuto`). */
    canvass: { vendor: string; amount: number }[];
    /** online: the Online desk's; pap: a PAP MedRep's patient-assistance case. */
    desk: "online" | "pap";
    /** Who the case came to PAP from (an Online agent, a MedRep) and the channel the sale counts in.
     *  `desk`: they are on the Online desk (else a MedRep), so the case names them so (29 Nov, R6). */
    cameFrom: { id: number; name: string; channel: string | null; desk?: boolean } | null;
    /** A PAP case the Online desk handed over (with an agent of its own or none): not a guarantee
     *  letter after all, it goes back to the desk (6 Dec). */
    fromDesk: boolean;
    /** The doctor who sent the patient (a guarantee letter an Rx CHC handed over): the order names them. */
    doctor: string | null;
    state: "open" | "lost";
    lostReason: string | null;
    firstContactAt: string;
    createdBy: string;
    chatChannel: ChatChannel | null;
    /** The page or the mailbox the conversation is on. */
    chatAccount: string | null;
    awaitingReply: boolean;
    lastInboundAt: string | null;
  };
  step: RoadStepWords;
  steps: RoadStepWords[];
  stepIndex: number;
  next: string;
  /** The papers this road asks for, and what is on file. */
  papers: { kind: LeadPaperKind; label: string; needed: boolean; files: LeadPaper[] }[];
  /** Photos and files that came in the chat or with a website order, not filed as a paper yet. */
  unsorted: LeadPaper[];
  /** The website order the case was opened for. */
  web: WebOrderView | null;
  points: CasePoints;
  quote: {
    lines: QuoteLine[];
    subtotal: number;
    /** Senior / PWD: the VAT taken out and the 20% off; null on the other roads. */
    relief: { vatRemoved: number; discount: number } | null;
    total: number;
    /** Saved for another road or agency: to be saved again for this one. */
    stale: boolean;
    savedAt: string | null;
  };
  /** How many quotations the agency asks for: PCSO three (ours and two other vendors'), every
   *  other one ours alone (Aryan, 26 Nov, as the old CRM). */
  quotesNeeded: number;
  /** PCSO's quotations 2 and 3 filled from the medicines' canvass prices; null when a quoted
   *  medicine has none, or the medicines name different vendors (then they are typed). */
  canvassAuto: CanvassQuote[] | null;
  order: {
    id: number;
    code: string;
    status: OrderStatus;
    statusLabel: string;
    total: number;
    terms: PaymentTerms;
    /** A proof of payment is on the order. */
    proof: boolean;
    flagReason: string | null;
    invoice: { code: string; state: InvoiceState; balance: number } | null;
    /** What happened to it on the order line, step by step. */
    trail: CaseOrderTrail;
  } | null;
  /** The journey chart's facts, in the shape the old chart reads. */
  journey: {
    lead: Record<string, unknown>;
    rx: Record<string, unknown> | null;
    gl: Record<string, unknown> | null;
    order: Record<string, unknown> | null;
    approved: string[];
  };
  events: { id: number; kind: string; message: string; by: string; at: string }[];
  agents: { id: number; name: string }[];
  /** The customer's other orders and enquiries, on the same number or customer. */
  history: CaseHistory;
  /** When the customer needs their medicines again; null until the case has a customer. */
  refill: Refill | null;
  /** The kinds of business that may buy through the desk, each with the price list it buys from. */
  buyers: { key: BuyerBusiness; label: string; price: string }[];
  can: {
    work: boolean;
    /** May fill the guarantee letter's boxes (the application, the letter, its check): the PAP
     *  person on her case; the desk only in a company with nobody on PAP. */
    gl: boolean;
    /** The PAP person this guarantee-letter case is going to by itself, while it is still on the
     *  desk (a few minutes at most); null otherwise. Nobody hands it over (Aryan, 6 Dec). */
    toPap: string | null;
    placeOrder: boolean;
    placeWhy: string | null;
    deliver: boolean;
    pay: boolean;
  };
};

/** An Online case's order after it was placed: Management's check (when one was needed), the
 *  packing, the road, the handover and the money. */
export type CaseOrderTrail = {
  check: {
    /** none: nothing needed one; waiting / held / sent_back: with Management; approved: passed. */
    state: "none" | "waiting" | "held" | "sent_back" | "approved";
    by: string | null;
    at: string | null;
    /** What sent it to Management, or why it is held. */
    reasons: string[];
  };
  /** Finance's look after Management (every case's order since 18 Nov): later: Management first;
   *  waiting / held: with Finance; done: let go to Dispatch; off: Management left it out. */
  finance: { state: "later" | "waiting" | "held" | "done" | "off"; by: string | null; at: string | null; reason: string | null };
  packed: { by: string | null; at: string; warehouse: string | null; batches: string[] } | null;
  shipped: { how: string; by: string | null; at: string } | null;
  delivered: { on: string; receivedBy: string | null; by: string | null } | null;
  receiver: string | null;
  receiverPhone: string | null;
  address: string | null;
  pointsUsed: number;
  invoice: {
    id: number;
    code: string;
    total: number;
    paid: number;
    balance: number;
    state: InvoiceState;
  } | null;
  payments: {
    id: number;
    amount: number;
    methodLabel: string;
    reference: string | null;
    paidOn: string;
    by: string;
    /** On a guarantee letter's order: "The agency", "The patient" or "Let go"; null otherwise. */
    who?: string | null;
  }[];
};

export type LeadInput = {
  source: LeadSource;
  name: string;
  relation?: string | null;
  patientName?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  /** The town and barangay picked from the PSA's list (30 Nov, places phase B); a picked town names
   *  `city`. Left out: the place stays as it was. */
  townCode?: string | null;
  barangayCode?: string | null;
  address?: string | null;
  road?: LeadRoad;
  agency?: GlAgency | null;
  request?: string | null;
  assignedTo?: number | null;
};

export type QuoteInput = {
  lines: { medicineId: number; qty: number; unitPrice?: number | null; reason?: string | null }[];
};

export type GlInput = {
  appliedOn?: string | null;
  letterNo?: string | null;
  amount?: number | null;
  letterOn?: string | null;
  /** The letter's last day. */
  expiresOn?: string | null;
  verify?: boolean;
};
