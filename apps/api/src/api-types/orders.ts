// What the API sends and takes: orders. All of them are re-exported by ../types.ts.
import type { CompanyCode } from "../companies";
import type { Role } from "../people/roles";
import type { OrderQuotation } from "./access";
import type { CustomerKind, PaymentTerms } from "./customers";
import type { OrderPick } from "./dispatch";
import type { InvoiceRow, PaymentRow, RefundRow } from "./finance";
import type { Vat, Warehouse } from "./inventory";
import type { NoProofReason } from "./payroll";
import type { AdvanceToCheck } from "./settings";

// ---------------------------------------------------------------- orders

export type OrderStatus =
  | "draft"
  | "pending_approval"
  | "finance_check"
  | "ready_for_invoice"
  | "ready_for_dispatch"
  | "packing"
  | "shipped"
  | "completed"
  | "on_hold"
  | "exception"
  | "cancelled";

export type OrderStage =
  | "created"
  | "approved"
  | "finance_verified"
  | "invoiced"
  | "paid"
  | "packed"
  | "shipped"
  | "delivered"
  | "completed";

/** What the system found on an order, for Management (and Finance) to weigh before it goes on. */
export type OrderFinding = {
  /** rx: a patient's order without its prescription or the patient's ID (Management's). */
  /** note: what the MedRep wrote on the order, for Management to read before approving. */
  kind: "price" | "stock" | "customer" | "licence" | "papers" | "rx" | "owes" | "credit" | "note";
  /** A few words for a pill on the card: "Below hospital price". */
  short: string;
  /** What is to be decided, for the card's "Next action". */
  decide: string;
  text: string;
};

/** Who approves what: each Management person, every division (null) or only these. */
export type Approvers = {
  people: { id: number; name: string; title: string | null; unit: string | null; approves: string[] | null }[];
  divisions: string[];
  /** HR sets it; the CEO reads it (docs/PLAN.md 35). */
  can: { change: boolean };
};

/** Management asking up on an order (a Team Lead or the Business Mentor), and the answer. */
export type OrderAsk = {
  id: number;
  asWho: "team_lead" | "business_mentor";
  asWhoLabel: string;
  askedBy: string;
  askedTo: string;
  question: string;
  askedAt: string;
  /** Null until answered. */
  answer: boolean | null;
  answerNote: string | null;
  answeredAt: string | null;
  /** Waiting on this person's answer. */
  mine: boolean;
};
/** Whom Management may ask on an order: the MedRep's Team Lead and their division's Business Mentor. */
export type OrderAskUp = {
  teamLead: { id: number; name: string; title: string | null } | null;
  mentor: { id: number; name: string; title: string | null } | null;
};

/** Whose board: Management's "Orders to check" or Finance's. */
export type Desk = "management" | "finance" | "dispatch";

/** The tabs of a board. Management: needs, finance, dispatch, hold, done. Finance: needs
 *  (payments to confirm and orders to invoice), upstream (not yet with Finance), dispatch,
 *  hold, done. Dispatch: needs (to pack, to ship, on the way), upstream (not yet with
 *  Dispatch), hold, done. */
export type BoardTab =
  | "needs"
  | "upstream"
  | "finance"
  | "dispatch"
  | "hold"
  /** Cancelled orders: Management can bring one back (the hub's Exception Hub lists them). */
  | "cancelled"
  | "done"
  | "all"
  /** Every order still open: at a desk, on hold, or sent back (All orders' "Open now", 29 Nov). */
  | "open"
  /** Sent back to the MedRep and not placed again yet. */
  | "sent"
  /** Dispatch's own piles. */
  | "to_pack"
  | "to_ship"
  | "road"
  | "came_back"
  /** What the desk passed on today: Management's approvals, Finance's checks (19 Nov). */
  | "passed"
  /** All orders' "Stuck over 2 days": not moved from their step for 48 office hours, at any desk
   *  (29 Nov, the review: it was a list of its own in another look). */
  | "stuck";

/** A medicine on a card: what it lists at for this buyer and what it was offered at. */
export type CardItem = {
  medicineId: number;
  name: string;
  qty: number;
  priceLabel: string;
  listPrice: number;
  unitPrice: number;
  free: boolean;
  reason: string | null;
  /** Kept cold (Inventory's cold-chain mark). */
  cold: boolean;
};

/** One order as a card on Management's board. */
export type OrderCard = OrderRow & {
  /** The MedRep the order is for: what Management's queue groups by. */
  medrepId: number;
  /** The HQ it was placed from (TAFT, ON SITE), shown before the seller's name; none for a lead's
   *  own order (PLAN 268). */
  hq: string | null;
  /** Who approves it instead of Management (a PAP order's head); null: Management. */
  approverId: number | null;
  approverName: string | null;
  customerKind: CustomerKind;
  customerCity: string | null;
  channel: string | null;
  area: string | null;
  paymentTerms: PaymentTerms;
  paymentDays: number | null;
  /** Agreed to be paid by this day (in place of a number of days). */
  payBy: string | null;
  /** Still owed on its open invoice (centavos); null while it has none. */
  leftOnInvoice: number | null;
  /** When it was placed (or placed again). */
  submittedAt: string;
  /** When it reached the step it is at now: its waiting time at this desk counts from here. */
  stepSince: string;
  /** Where it goes and when it is wanted (for Dispatch). */
  deliveryAddress: string | null;
  receiver: string | null;
  receiverPhone: string | null;
  expectedOn: string | null;
  /** Pieces on it altogether. */
  pieces: number;
  /** Who in the warehouse has it in hand. */
  dispatchBy: string | null;
  dispatchById: number | null;
  /** Who in Management is handling it. */
  handledBy: string | null;
  handledById: number | null;
  /** It came back undelivered (how many times, and why the last time). */
  cameBackCount: number;
  cameBackReason: string | null;
  lines: string;
  /** Each medicine with the price it lists at for this buyer and the price offered. */
  items: CardItem[];
  /** Management looked at its papers by hand and said they are right: when, and who. */
  papersCheckedAt: string | null;
  papersCheckedBy: string | null;
  findings: OrderFinding[];
  /** Sent back to the MedRep before (how many times), Management's last reason, who sent it
   *  and the MedRep's answer when they sent it again. */
  sentBackCount: number;
  sentBackReason: string | null;
  sentBackBy: string | null;
  reply: string | null;
  /** When Management approved it, and whether that approval can still be taken back. */
  approvedAt: string | null;
  takeBack: boolean;
  /** How far along the line it is: 0 placed, 1 Management, 2 Finance, 3 packing, 4 shipped, 5 delivered. */
  step: number;
  /** One line: what happens to it next, and whose move it is. */
  next: string;
  /** The Manila day it was placed, for grouping the cards by day. */
  placedOn: string;
  customerPhone: string | null;
  /** Where it ships from, once Management approved it. */
  warehouse: string | null;
  /** The customer's credit limit (null: none set). */
  creditLimit: number | null;
  /** The kinds of papers on file: "po", "payment_proof", "prescription", "gl", "other". */
  papers: PaperKind[];
  /** The papers its page says are missing ("Prescription", "Patient's ID"), from the same paper
   *  list the order's page reads, while it waits for Management or Finance (or is stopped before
   *  Dispatch); empty after. The slip and the delivery receipt left out (29 Nov). */
  missingPapers: string[];
  /** What "Customer & papers" says on Management's card, in the order page's words (29 Nov): the
   *  customer's licence (a doctor's PRC, a business's licence and its end), their BIR 2303 on file,
   *  what they owed before this order, and the papers the order needs. Optional: cards made
   *  elsewhere leave them out. */
  licenceNo?: string | null;
  licenceExpires?: string | null;
  birOnFile?: boolean;
  owedBefore?: number;
  neededPapers?: { kind: PaperKind; label: string }[];
  /** Its invoice is paid: delivered and paid is complete, delivered alone isn't (29 Nov). */
  paid: boolean;
  /** Where it stood when it was put on hold, and which desk holds it. */
  heldFrom: OrderStatus | null;
  heldRole: HoldRole | null;
  /** How it goes once shipped: a courier and its tracking, or our own rider. */
  deliveryMethod: DeliveryMethod | null;
  courier: string | null;
  tracking: string | null;
  rider: string | null;
  /** The doctor named on it (who sent the patient, on a referral) and where it came from (29 Nov:
   *  a referral's card names the doctor). Optional: cards made elsewhere may leave them out. */
  doctor?: string | null;
  source?: string | null;
};

export type HoldRole = "management" | "finance" | "dispatch";
export type DeliveryMethod = "courier" | "rider" | "pickup";

export type OrderBoard = {
  desk: Desk;
  tab: BoardTab;
  /** One status picked from the step line, in place of the tab. */
  status: OrderStatus | null;
  /** How many orders each of this desk's tabs holds. */
  counts: Partial<Record<BoardTab, number>>;
  /** How many orders stand at each status, in the same filters. */
  byStatus: Partial<Record<OrderStatus, number>>;
  cards: OrderCard[];
  channels: string[];
  medreps: { id: number; name: string }[];
  /** Who the shown orders are from (the tab or step picked, every filter but the MedRep). */
  byRep: BoardRep[];
  can: { place: boolean; manage: boolean; finance: boolean; dispatch: boolean };
  /** Finance's board: the advance payments waiting for its money check (its Home's Needs you). */
  advance?: AdvanceToCheck | null;
  /** Of the list shown (the tab or step picked, every filter), how many are paid in advance: the
   *  count on Finance's "Paid in advance" chip, which narrows the list to them (29 Nov: Prepaid
   *  orders became this filter). */
  prepaid?: number;
  /** The money of the list shown, its orders' totals (centavos): the queue's summary line. */
  sum?: number;
};

export type BoardRep = {
  id: number;
  name: string;
  /** The MedRep's own channel and area. */
  channel: string | null;
  area: string | null;
  orders: number;
  value: number;
  /** When the longest-waiting of them was placed. */
  oldest: string | null;
};

export type OrderRow = {
  id: number;
  code: string;
  /** Its type, picked first (19 Nov); null on an order placed before types. */
  orderType: OrderType | null;
  /** The Division it was placed under (the MedRep may pick another than their own, 19 Nov). */
  division: string | null;
  customerId: number;
  customer: string;
  medrep: string;
  status: OrderStatus;
  /** Delivery, paid by the customer on top of the medicines (in `total`). */
  deliveryFee: number;
  /** Points the customer used on it (1 point = ₱1), paid with them on its invoice. */
  pointsUsed: number;
  /** While Management decides: an earlier order of this customer under the same PO number. */
  samePo?: string | null;
  statusLabel: string;
  /** On credit (pays some days after delivery). */
  credit: boolean;
  total: number;
  createdAt: string;
  updatedAt: string;
  flagReason: string | null;
  /** An order for one patient through a hospital or a doctor, and whose. */
  patientOrder: boolean;
  /** It came from a website: its prices are the Website list's and it takes the website's offers. */
  website: boolean;
  patientName: string | null;
  /** Filled on the approval queue: the medicines in one line and what the system found. */
  lines?: string;
  findings?: OrderFinding[];
  /** What the MedRep wrote on the order. */
  note?: string | null;
  /** Management changed its lines before approving (what, on the order's versions). */
  changed?: boolean;
  /** It came through the Online desk: the case's code and where it came in ("Messenger"). */
  via?: { code: string; source: string } | null;
  /** A guarantee letter's order: PAP's (Aryan, 26 Nov: "write everywhere that it is PAP's"), with
   *  its case and who works it; null on every other order. */
  pap?: { code: string | null; leadId: number | null; by: string | null; agency?: string | null } | null;
};

export type OrderList = {
  rows: OrderRow[];
  total: number;
  totalValue: number;
  page: number;
  pageSize: number;
  /** People whose orders are in view, for the filter. */
  medreps: { id: number; name: string }[];
  statuses: { key: OrderStatus; label: string }[];
  can: { place: boolean; manage: boolean };
};

export type OrderDashboard = {
  can: { place: boolean; manage: boolean };
  /** customers: new customers a MedRep added and Management hasn't checked (0 for others).
   *  toConfirm, toInvoice, refunds: Finance's work; toPack, toShip, onTheWay: Dispatch's (0 for
   *  those who don't see it). */
  attention: {
    awaiting: number;
    flagged: number;
    stuck: number;
    customers: number;
    /** Sent back to the MedRep and not placed again (a MedRep: their own). */
    sentBack: number;
    /** Quotations waiting on our side (the Quotations page's "To do" tab). */
    quotations?: number;
    /** Marketing activities waiting on this person. */
    marketing?: number;
    /** Open "medicine not available" requests (Inventory's; 0 for others). */
    requests: number;
    /** Approved sample and gift requests waiting to be sent (the stock desk's; 0 for others). */
    samplesToIssue: number;
    /** Sample and gift requests waiting for this lead's (or Management's) answer. */
    samplesToDecide: number;
    toConfirm: number;
    toInvoice: number;
    refunds: number;
    /** Due payments past their day (Finance's Due payments). */
    latePayments: number;
    toPack: number;
    toShip: number;
    onTheWay: number;
    /** On hold by Dispatch itself. */
    heldByDispatch: number;
    /** Returns whose goods come back, waiting for Dispatch's check (its menu's "Returns to check"). */
    returnsToCheck: number;
    /** Returns waiting for Management's word (its menu's "Returns to approve"). */
    returnsToApprove: number;
    /** Returns whose goods Dispatch has checked, for Management to credit (its menu's "Returns to
     *  credit", the page's "Checked: to credit"). */
    returnsToCredit: number;
  };
  tiles: {
    today: number;
    week: number;
    pendingPayment: number;
    readyForDispatch: number;
    inTransit: number;
    exceptions: number;
    /** Median minutes from placed to the last update, over orders that went out. Null when none did. */
    processingMinutes: number | null;
  };
  /** Which statuses each tile counts, so a tile and the list it opens always agree. */
  groups: Record<"pendingPayment" | "readyForDispatch" | "inTransit" | "exceptions", OrderStatus[]>;
  byStatus: { key: OrderStatus; label: string; count: number }[];
  flaggedCounts: { onHold: number; exception: number; cancelled: number };
};

export type OrderItemInput = {
  medicineId: number;
  qty: number;
  /** One of the medicine's prices: a kind of buyer, or "promo". */
  priceKind: string;
  /** What the MedRep gives it for, per piece (centavos). Left out = the picked price. */
  unitPrice?: number | null;
  reason?: string | null;
  /** A free line: the same medicine again at no charge (a Buy 1 Take 1, a sample). */
  free?: boolean;
  /** Sold as part of a bundle (priceKind "bundle"): its share of the set's price, worked out by the server. */
  bundleId?: number | null;
};

export type OrderInput = {
  customerId: number;
  items: OrderItemInput[];
  /** Placed with no proof of payment attached: why. */
  noProofReason?: NoProofReason | null;
  noProofNote?: string | null;
  /** Where the order came from (the hub's Source list). */
  source?: string | null;
  /** Placed though a medicine is short on the shelf: why the MedRep goes on. */
  stockReason?: string | null;
  /** An order for one patient (through a hospital or a doctor): the prescription and the ID
   *  are then checked as on a patient's own order. */
  patientOrder?: boolean;
  patientName?: string | null;
  deliveryAddress?: string | null;
  receiver?: string | null;
  receiverPhone?: string | null;
  note?: string | null;
  expectedOn?: string | null;
  /** The customer's own PO number. */
  customerPo?: string | null;
  /** A bidding order: the tender whose award it delivers (an award with no order yet). */
  tenderId?: number | null;
  /** Which company bills it. */
  invoiceFrom?: InvoiceFrom;
  /** The doctor behind the order, if any (a doctor customer). */
  doctorId?: number | null;
  /** Where the doctor saw the patient (one of his HQs) when he sits in more than one: the order
   *  counts for that HQ's person (Aryan, 30 Nov). Left out: the placer's HQ when it is one of his,
   *  else his own. */
  doctorAreaId?: number | null;
  /** The switch at the top of the order form: send it to Management and to Finance before
   *  Dispatch. Left out: both (as before). Management checks it anyway when the system finds
   *  something wrong on it. */
  checks?: OrderChecks;
  /** The hub's Division (HOS, B&B…), its Sub-division, and the Payment Terms agreed ("PDC 30"). */
  division?: string | null;
  subDivision?: string | null;
  paymentTerm?: string | null;
  /** Whose order it is, when a team lead (or Management) places it for one of their MedReps. */
  medrepId?: number | null;
  /** A senior citizen's or PWD's order: 20% off and no VAT (or a lower promo, never both), with
   *  their OSCA/PWD ID number and name. On any order whose buyer shows the ID (Aryan, 17 Nov). */
  relief?: OrderRelief | null;
  /** The order's type, picked first (19 Nov): it says which papers the order carries. */
  type?: OrderType | null;
  /** The hub's Headquarter, with the Division (19 Nov, evening). */
  headquarter?: string | null;
  /** A prescription Division's order with no prescription yet: why. */
  noRxReason?: string | null;
  /** A guarantee letter's number and approved amount (centavos), when already in. */
  glNumber?: string | null;
  glAmount?: number | null;
  /** "Next refill" on the order form (Aryan, 29 Nov, decision 17): the day the seller types when
   *  the customer's medicines run out, with a note ("30 tablets, 1 a day"); on placing it becomes
   *  the customer's refill set by hand. Left out or null: their refill isn't touched. */
  nextRefill?: { on: string; note?: string | null } | null;
  /** The accepted quotation this order is made from (docs/PLAN.md 38): the order is tied to it,
   *  and their purchase order's file goes onto the order's papers. */
  quotationId?: number | null;
};

export type OrderRelief ={ kind: "senior" | "pwd"; idNo?: string | null; name?: string | null };

/** An order's type, picked first on the form (19 Nov): a patient's, a senior's or PWD's, one paid
 *  by a guarantee letter, a business's with their PO or without (orders/divisions.ts). */
export type OrderType = "patient" | "senior_pwd" | "gl" | "po" | "no_po";

/** One line of an order as a version kept it (centavos). */
export type OrderVersionLine = {
  medicineId: number;
  name: string;
  qty: number;
  priceKind: string;
  listPrice: number;
  unitPrice: number;
  reason: string | null;
  free: boolean;
  relief: boolean;
};

/** An order's lines as they stood once: placed, fixed by the MedRep, or changed by Management. */
export type OrderVersion = {
  n: number;
  kind: "placed" | "fixed" | "changed";
  kindLabel: string;
  by: string | null;
  byRole: string | null;
  at: string;
  /** The MedRep's answer, or Management's reason. */
  why: string | null;
  total: number;
  lines: OrderVersionLine[];
};

/** Whom a team lead (or Management) may place an order for, and who looks after the customer. */
export type OrderForList = {
  can: boolean;
  medreps: {
    id: number;
    name: string;
    area: string | null;
    /** Their channel's code. */
    channel: string | null;
    /** The Division their orders carry: their main seat's. */
    division: string | null;
    /** Every Division their seats carry (one with two seats has two). */
    divisions: string[];
    login: string | null;
    team: string | null;
  }[];
  /** The MedRep of the customer's area, when there is one. */
  suggested: number | null;
};

/** What a new order for a customer starts with (29 Nov): their last order the reader may see, and
 *  the payment terms the reader uses most (the top of the form's list). */
export type OrderUsual = {
  last: {
    code: string;
    /** The Manila day it was placed. */
    placedOn: string;
    /** The terms as typed on it ("COD", "NET 30"), and what they mean for the money. */
    paymentTerm: string | null;
    terms: "advance" | "cod" | "days";
    source: string | null;
    type: OrderType | null;
    /** The doctor named on it (who sent the patient, on a referral). */
    doctor: { id: number; name: string } | null;
    /** Its paid medicines (no free or bundle lines), for "Repeat their last order" (12 Dec). */
    items: { medicineId: number; qty: number; priceKind: string; name: string }[];
    deliveryAddress: string | null;
    receiver: string | null;
    receiverPhone: string | null;
    note: string | null;
  } | null;
  myTerms: string[];
  /** A guarantee-letter patient whose file carries his letter's terms: his way ("Guarantee letter ·
   *  PCSO"); his own plain order starts on cash on delivery, not on those terms (29 Nov). null otherwise. */
  letter: string | null;
  /** Their senior citizen's or PWD's ID from their last such order (its code in `from`), or null. */
  relief: { kind: "senior" | "pwd"; idNo: string; name: string; from: string } | null;
};

/** A sent-back order fixed by its MedRep: the whole order again, and their answer to Management. */
export type OrderRevision = OrderInput & { answer: string };

/** What Management completes on a field order before approving it. */
export type OrderDetailsInput = {
  division?: string | null;
  subDivision?: string | null;
  paymentTerm?: string | null;
  receiver?: string | null;
  receiverPhone?: string | null;
  deliveryAddress?: string | null;
  expectedOn?: string | null;
  customerPo?: string | null;
  invoiceFrom?: InvoiceFrom;
  note?: string | null;
};

export type OrderChecks = { management: boolean; finance: boolean };

/** The company that bills an order: one of the group's companies (src/companies.ts). */
export type InvoiceFrom = CompanyCode;
export type PaperKind =
  | "po"
  | "hospital_doc"
  | "bir_2303"
  | "lto_permit"
  | "business_permit"
  | "payment_proof"
  | "prescription"
  | "valid_id"
  | "senior_id"
  | "med_cert"
  | "gl"
  | "dr"
  | "other";

export type OrderPaper = {
  id: number;
  kind: PaperKind;
  kindLabel: string;
  name: string;
  mime: string;
  size: number;
  by: string;
  at: string;
};

export type OrderAction =
  | "approve"
  | "send_back"
  | "reject"
  | "hold"
  | "exception"
  | "resume"
  | "cancel"
  | "resubmit"
  /** Management: takes back an approval given by mistake, while the next desk hasn't acted on
   *  it (and for 30 minutes at most). */
  | "take_back"
  /** Management: a cancelled order comes back, to Management's approval (the hub's Restore). */
  | "restore"
  /** Finance: the money for an advance order is in, so it can go on. */
  | "confirm_payment"
  /** Finance: a credit or cash-on-delivery order gets its invoice and goes on. */
  | "make_invoice"
  /** Dispatch: the pieces go into the box by batch, off the shelf. */
  | "pack"
  /** Dispatch: the box is opened again; its pieces go back on the shelf. */
  | "unpack"
  /** Dispatch: handed to a courier or our rider. */
  | "ship"
  /** Dispatch: the customer has it (or picked it up). */
  | "deliver"
  /** Dispatch: the parcel didn't reach the customer and came back, still packed. */
  | "failed"
  /** The MedRep answers the question an order was held with (the holder is told). */
  | "answer"
  /** The MedRep takes back his own order while it waits for Management, before Management acts
   *  on it, with a reason (Aryan, 29 Nov, decision 13): it is cancelled, nothing deleted. */
  | "withdraw";

export type OrderDetail = {
  order: OrderRow & {
    customerKind: CustomerKind;
    /** The customer's own number (CUS-00012): what tells a hospital, a drugstore or a pharmacy
     *  apart, as the mobile number tells a patient (every customer has one since 26 Nov). */
    customerCode: string | null;
    customerCity: string | null;
    customerReview: "ok" | "to_review";
    /** Who the customer is, shown on Management's check of a new one: phone, who added it, the day. */
    customerPhone?: string | null;
    customerAddedBy?: string | null;
    customerAddedOn?: string | null;
    /** The licence that lets them buy (a hospital's LTO, a doctor's PRC), its expiry and TIN:
     *  what Management checks. */
    licenceNo: string | null;
    licenceExpires: string | null;
    tin: string | null;
    /** Placed with no proof of payment: why (the MedRep's word). */
    noProofReason: NoProofReason | null;
    noProofNote: string | null;
    /** Where the order came from (the hub's Source list). */
    source: string | null;
    /** A hospital's, distributor's or drugstore's licence and papers still missing (the hub's list). */
    customerMissing: string[];
    /** Placed though a medicine was short: why the MedRep went on. */
    stockReason: string | null;
    /** Who approves it instead of Management (a PAP order's head), when someone does. */
    approverName: string | null;
    /** Finance's screenshots with the hold it is on now. */
    holdProofs: { id: number; name: string }[];
    /** The email ID its seller used that day (a seat's login is handed to the next person), and
     *  whether it was sold covering a vacant area (the seat's sale, not the seller's own KPI). */
    soldAs: string | null;
    covered: boolean;
    /** The HQ it was placed from (TAFT, ON SITE), shown before the MedRep's name: the order's
     *  seat's territory; none for a lead's own seat (PLAN 268). */
    hq: string | null;
    /** Whose sale it is, by their work (a MedRep, the Online desk, a lead): how the page names the
     *  seller (29 Nov, the re-check: an Online desk agent read "MedRep"). */
    sellerRole?: Role | null;
    raisedBy: string;
    channel: string | null;
    area: string | null;
    paymentTerms: PaymentTerms;
    paymentDays: number | null;
    deliveryAddress: string | null;
    receiver: string | null;
    receiverPhone: string | null;
    note: string | null;
    expectedOn: string | null;
    customerPo: string | null;
    invoiceFrom: InvoiceFrom;
    invoiceFromLabel: string;
    doctorId: number | null;
    doctor: string | null;
    /** The doctor's HQ the order counts for (30 Nov): where he saw the patient. */
    doctorAreaId: number | null;
    warehouseId: number | null;
    warehouse: string | null;
    heldFrom: OrderStatus | null;
    heldRole: HoldRole | null;
    submittedAt: string | null;
    approvedAt: string | null;
    approvedBy: string | null;
    /** Management looked at its papers by hand and said they are right: when, and who. */
    papersCheckedAt: string | null;
    papersCheckedBy: string | null;
    deliveryMethod: DeliveryMethod | null;
    courier: string | null;
    tracking: string | null;
    /** With a courier and no tracking number yet: why (the hub's "not ready yet"). */
    trackingWait: string | null;
    rider: string | null;
    packedAt: string | null;
    packedBy: string | null;
    shippedAt: string | null;
    shippedBy: string | null;
    deliveredOn: string | null;
    deliveredBy: string | null;
    receivedBy: string | null;
    /** The Online case it was placed from (none for a MedRep's own order). */
    leadId: number | null;
    division: string | null;
    subDivision: string | null;
    /** Finance checks it before Dispatch (Management decides when it approves). */
    financeCheck: boolean;
    /** The Payment Terms as agreed ("PDC 30"); `paymentTerms` / `paymentDays` are what they mean. */
    paymentTerm: string | null;
    /** Sent back to the MedRep: how many times, Management's last reason, by whom, when; and
     *  the MedRep's answer when it was sent again. */
    sentBackCount: number;
    sentBackReason: string | null;
    sentBackBy: string | null;
    sentBackAt: string | null;
    reply: string | null;
    /** Until when Management can still take its approval back (null when it can't). */
    takeBackUntil: string | null;
    /** A senior citizen's or PWD's order: who, as the invoice shows them. */
    relief: OrderRelief | null;
    /** Its type, picked first (null on an order placed before types, 19 Nov). */
    type: OrderType | null;
    headquarter: string | null;
    /** No prescription with it yet, and why (a prescription Division's order). */
    noRxReason: string | null;
    /** A guarantee letter's number and the amount the agency approves (centavos), once written. */
    glNumber: string | null;
    glAmount: number | null;
    glSetBy: string | null;
    /** A guarantee letter's claim on the agency, which Finance sends after the delivery (22 Nov):
     *  its case, the agency, the day it went and its reference. Null on any other order. */
    glClaim: { leadId: number; agency: string | null; sentOn: string | null; ref: string | null } | null;
  };
  items: {
    id: number;
    medicineId: number;
    medicine: string;
    sku: string | null;
    unit: string | null;
    packSize: number;
    qty: number;
    priceKind: string;
    priceLabel: string;
    listPrice: number;
    unitPrice: number;
    reason: string | null;
    amount: number;
    /** Sellable pieces in all warehouses now. */
    inStock: number;
    /** What this customer paid for it last time (unit price, an earlier order), if ever. */
    lastPrice: number | null;
    /** Given at no charge (a promo's free goods). */
    free: boolean;
    /** Sold at the senior's or PWD's price (20% off, no VAT). */
    relief: boolean;
    /** The medicine's VAT as Inventory keeps it, and whether it needs a prescription. */
    vat: Vat;
    rx: boolean;
    /** Priced by an offer, or the free pieces an offer added (worked out by the system). */
    offerId: number | null;
    /** Sold as part of a bundle (Finance's, 12 Dec): its share of the set's price. */
    bundleId: number | null;
    /** Kept cold from the shelf to the customer (Inventory's cold-chain mark): packed cold. */
    cold: boolean;
    /** A cold-chain box (styro): its price is what Management typed on this order. */
    coldBox: boolean;
  }[];
  /** Management's questions up the MedRep's line on it, and their answers. */
  asks: OrderAsk[];
  /** For Management on an open order: whom it may ask. Null for anyone else. */
  askUp: OrderAskUp | null;
  /** Every version of its lines, oldest first: as placed, each MedRep fix, each change
   *  Management made before approving. The last is what the order is now. */
  versions: OrderVersion[];
  findings: OrderFinding[];
  stages: { key: OrderStage; label: string; at: string | null }[];
  /** Every status it stood at, when it came and when it left (open while it is there). */
  steps: {
    status: OrderStatus;
    label: string;
    enteredAt: string;
    leftAt: string | null;
    minutes: number;
  }[];
  events: {
    id: number;
    kind: string;
    stage: OrderStage | null;
    message: string;
    by: string;
    byRole: string;
    at: string;
  }[];
  warehouses: Warehouse[];
  /** Held, for Management: where it may go on from, where it stopped first (the hub's "Continue
   *  from"). Empty for anyone else. */
  resumeTo: { status: OrderStatus; label: string }[];
  /** The checks Management has approved one by one (Documents, Medicines & price, Stock &
   *  warehouse, Customer & licence), with who and when; all four approve the order. */
  /** Management's checks approved one by one, and Finance's (finance_…), with who and when. */
  checksApproved: {
    key: "papers" | "price" | "stock" | "customer" | "finance_papers" | "finance_dues" | "finance_credit";
    by: string;
    at: string;
  }[];
  /** Waiting for stock: since when, who held it, and what is still short (empty: it's in now). */
  waitingStock: { since: string; by: string | null; short: { name: string; need: number; free: number }[] } | null;
  /** What the customer owed before this order (this CRM's invoices, Zoho's and its opening
   *  balance; the order's own invoice left out), for Finance's check and Management's: worked out,
   *  not looked up in Zoho (Aryan, 17 Nov). */
  dues: {
    owed: number;
    overdue: number;
    /** The oldest overdue amount's days late. */
    days: number;
    /** Of owed, what is in Zoho (its unpaid invoices and opening balance). */
    zoho: number;
    creditLimit: number | null;
    /** The customer's credit left to use (Zoho's open credit notes, money kept from a bill). */
    credit: number;
  };
  /** For whoever approves it: each warehouse and what it can't fill of this order (stock
   *  unexpired, less what other approved orders from it hold). Null for anyone else. */
  warehouseFill:
    | {
        id: number;
        name: string;
        isDefault: boolean;
        short: { medicine: string; need: number; have: number }[];
        /** Every medicine of the order: what it needs and what is free in this warehouse. */
        lines: { medicine: string; need: number; have: number }[];
      }[]
    | null;
  /** The quotation the order was made from (docs/PLAN.md 38), with whether its lines are still the
   *  quotation's. Null for any other order. */
  quotation?: OrderQuotation | null;
  papers: OrderPaper[];
  /** The papers this order is expected to carry, and whether each is on file. */
  paperList: {
    kind: PaperKind;
    label: string;
    needed: boolean;
    why: string | null;
    onFile: boolean;
    /** Not on this order but on the customer's own file (an ID, a business's papers): it counts. */
    onCustomer: boolean;
  }[];
  /** Its invoice once Finance made it, the money received against it and any given back. */
  money: { invoice: InvoiceRow | null; payments: PaymentRow[]; refunds: RefundRow[] };
  /** The batches in the box, once Dispatch packed it. */
  picks: OrderPick[];
  can: Record<OrderAction, boolean> & {
    addPaper: boolean;
    addProof: boolean;
    addDr: boolean;
    recordPayment: boolean;
    /** Hold it until stock comes in: only while something on it is short. */
    waitStock: boolean;
    /** Finance just checked its payment (within 90 seconds) and may take it back. */
    undoConfirm: boolean;
    /** Writes a guarantee letter's number and amount: PAP only (Aryan, 29 Nov, decision 12: a
     *  seller sees them, can't change them), and the Admin. */
    glLetter?: boolean;
  };
};

/** Where a person's own orders stand, for a MedRep's Home and "My orders". */
export type MyOrderStage =
  | "all"
  | "sent_back"
  | "management"
  | "finance"
  | "dispatch"
  | "held"
  | "delivered"
  | "cancelled"
  /** Every order not delivered, cancelled or returned: the Home's "Orders right now" open ones (28 Nov). */
  | "open";

export type MyOrders = {
  stage: MyOrderStage;
  counts: Record<MyOrderStage, number>;
  /** Orders on hold or sent back to the person, with why: what they must fix. */
  held: {
    id: number;
    code: string;
    customer: string;
    status: OrderStatus;
    reason: string | null;
  }[];
  /** This month (Manila): orders placed and not cancelled; the value sold (the orders'
   *  invoices, not cancelled) and today's; the person's target for the month (null when none
   *  is set), and how far the month has gone. */
  sales: {
    month: string;
    orders: number;
    value: number;
    today: number;
    daysLeft: number;
    target: number | null;
    day: number;
    daysInMonth: number;
  };
  /** This month's orders by the Division they carry (19 Nov: a MedRep may bring another
   *  Division's order; their screen says what came from which), and the one picked, if any. */
  byDivision: { division: string; orders: number; value: number }[];
  division: string | null;
  /** A lead's or head's list: each seller with their orders in the list as it stands (its tab,
   *  Division, days), the "Whose" pick (28 Nov); the one picked is there at 0 when it has none. */
  byPerson: { id: number; name: string; orders: number }[];
  cards: OrderCard[];
  total: number;
  page: number;
  pageSize: number;
};

/** Monthly sales targets, for the people a person may set them for. */
export type TargetList = {
  /** Selling seats nobody holds today, with their targets (whoever takes the seat takes them). */
  emptySeats: { seatId: number; title: string; unit: string; area: string | null; target: number | null; lastTarget: number | null }[];
  month: string;
  monthLabel: string;
  /** Days of the month, and how many have gone (all of them for a month gone by). */
  daysInMonth: number;
  daysGone: number;
  can: { set: boolean };
  /** The teams the people sit in, in the tree's order. */
  units: { id: number; name: string }[];
  rows: {
    personId: number;
    /** Their seat's team and login ID (none for someone with no seat). */
    unitId: number | null;
    login: string | null;
    /** Their target the month before, to copy. */
    lastTarget: number | null;
    name: string;
    roleLabel: string;
    title: string | null;
    channel: string | null;
    area: string | null;
    target: number | null;
    /** How many different SKUs (TLB) and different customers billed (billing efficiency) are aimed at. */
    tlbTarget: number | null;
    billedTarget: number | null;
    /** Orders placed this month (not drafts, not cancelled), their value. */
    placed: number;
    /** What was sold this month: their orders' invoices (not cancelled), as the target counts. */
    sold: number;
    setBy: string | null;
    /** The seat they hold (the first, when two), for their page. */
    seatId: number | null;
    /** The one looking's own work (a lead's own line, 28 Nov): in the totals, no target, not theirs to set. */
    own?: boolean;
  }[];
};
