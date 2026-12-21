// The order line's words and rules, with no database: the statuses, what each is called,
// which the dashboard's tiles count, and who may do what. After the hub's own state machine.

import { companyName, OWN } from "../companies";
import { ownCompanyName } from "../companies/context";
import { DISPATCH_ROLES } from "../dispatch/rules";
import { poExpected, RX_DIVISIONS } from "./divisions";
import { FINANCE_ROLES } from "../finance/rules";
import { isPapRep } from "../online/rules";
import type { Role } from "../people/roles";
import type {
  CustomerPaperKind,
  BoardTab,
  Desk,
  HoldRole,
  InvoiceFrom,
  Me,
  OrderAction,
  OrderFinding,
  OrderStage,
  OrderStatus,
  PaperKind,
  PaymentTerms,
} from "../types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "Draft",
  pending_approval: "Pending Management Approval",
  finance_check: "With Finance",
  ready_for_invoice: "Finance Check",
  // One name for the step everywhere (29 Nov, the review: "Ready For Dispatch" on the cards and
  // Finance's confirmations, "To pack" on the tables and at Dispatch); "With Dispatch" is the group
  // of to pack, packed and on the road.
  ready_for_dispatch: "To pack",
  packing: "Packed",
  // The road's step, one name everywhere (29 Nov, round 3: "In Transit" here, "On the way" on the
  // queue's line and the cards).
  shipped: "On the way",
  // The hub calls a delivered order "completed"; it is only complete once its invoice is paid,
  // which the road shows apart (docs/PLAN.md 4.5), so the word here is what happened: delivered.
  completed: "Delivered",
  on_hold: "On Hold",
  exception: "Exception",
  cancelled: "Cancelled",
};

export const STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[];

/** The statuses behind each dashboard tile. A status is in one tile only, so tiles add up. */
export const STATUS_GROUPS = {
  pendingPayment: ["finance_check", "ready_for_invoice"],
  readyForDispatch: ["ready_for_dispatch", "packing"],
  inTransit: ["shipped"],
  exceptions: ["on_hold", "exception", "cancelled"],
} satisfies Record<string, OrderStatus[]>;

/** Statuses that can't be stuck: not placed yet, or finished. */
export const NEVER_STUCK: OrderStatus[] = ["draft", "completed", "cancelled"];

export const STAGES: { key: OrderStage; label: string }[] = [
  { key: "created", label: "Created" },
  { key: "approved", label: "Management Approved" },
  { key: "finance_verified", label: "Finance Verified" },
  { key: "invoiced", label: "Invoiced" },
  { key: "paid", label: "Paid" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
  { key: "completed", label: "Completed" },
];

/** Who places an order: the field and the Online desk; the Admin only by acting through one of their accounts (docs/PLAN.md 35). Not Management: it checks and
 *  approves orders, it doesn't raise them (Aryan, 19 Nov: "why would Management create an order?"). */
export const ORDER_PLACE_ROLES: readonly Role[] = ["medrep", "team_lead", "manager", "online"];
/** The Online desk: it reads the money accounts, to tell a customer where to pay.
 *  Its orders are delivered by Dispatch and paid in by Finance, as every channel's (19 Nov). */
export const CASE_AGENT_ROLES: readonly Role[] = ["online"];
/** Who checks and approves orders: Management; the Admin only by acting through one of their accounts (docs/PLAN.md 35). */
export const ORDER_MANAGE_ROLES: readonly Role[] = ["management"];
/** Who withdraws his own order while it waits for Management (29 Nov, decision 13): the MedRep, and
 *  a lead or head for his own and his team's, as the MedRep would. */
export const SELLER_ROLES: readonly Role[] = ["medrep", "team_lead", "manager"];
/** Who sees every order. Others see their own, or their team's. */
export const ORDER_ALL_ROLES: readonly Role[] = [
  "management",
  "finance",
  "dispatch",
  "inventory",
  "ceo",
  "admin",
];

export const orderCan = (me: Me) => ({
  // PAP brings orders by a guarantee letter, from its case: never a plain order (29 Nov).
  place: ORDER_PLACE_ROLES.includes(me.role) && !isPapRep(me),
  manage: ORDER_MANAGE_ROLES.includes(me.role),
  finance: FINANCE_ROLES.includes(me.role),
  dispatch: DISPATCH_ROLES.includes(me.role),
});

/** The statuses at which an order waits for Finance. */
export const FINANCE_STATUSES: OrderStatus[] = ["finance_check", "ready_for_invoice"];
/** The statuses at which an order waits for Dispatch (on the way included). */
export const DISPATCH_STATUSES: OrderStatus[] = ["ready_for_dispatch", "packing", "shipped"];

/** Statuses an order can be put on hold from: placed and not yet on its way. */
const OPEN: OrderStatus[] = [
  "pending_approval",
  "finance_check",
  "ready_for_invoice",
  "ready_for_dispatch",
  "packing",
];

/** Where an approved order goes: one paid in advance waits for Finance to see the money first;
 *  credit and cash on delivery go to Finance's look at the customer's dues. */
export const afterApproval = (terms: string): OrderStatus =>
  terms === "advance" ? "finance_check" : "ready_for_invoice";

/**
 * Where Management may let a held order go on from (the hub's "Continue from"): where it
 * stopped, first; or an earlier desk, to look at it again — Finance's check, or Management's own
 * approval (to change it and approve it afresh; its invoice is made again then). Never further
 * than it was, so no desk's check is skipped. Once money is on its invoice, or it was packed or
 * sent out, it goes on only from where it stopped.
 */
export function resumeChoices(order: {
  heldFrom: OrderStatus | null;
  terms: string;
  financeCheck: boolean;
  leadId: number | null;
  paidIn: boolean;
}): OrderStatus[] {
  const from = order.heldFrom ?? "pending_approval";
  if (order.paidIn || !["finance_check", "ready_for_invoice", "ready_for_dispatch"].includes(from))
    return [from];
  const earlier: OrderStatus[] = [];
  if (from === "ready_for_dispatch" && order.financeCheck)
    earlier.push(afterApproval(order.terms));
  earlier.push("pending_approval");
  return [from, ...earlier];
}

/** Which desk holds a held order: its own record, else (older rows) where it stood. */
export const holder = (order: {
  heldRole?: HoldRole | null;
  heldFrom?: OrderStatus | null;
}): HoldRole =>
  order.heldRole ??
  (FINANCE_STATUSES.includes(order.heldFrom as OrderStatus) ? "finance" : "management");

/** Which buttons an order shows this person. The service checks the same again. Management
 *  holds an order anywhere before it leaves; Finance and Dispatch only at their own step, and
 *  each takes off only its own holds. A parcel on the road can't be cancelled: it must come
 *  back first. */
export function orderActions(
  me: Me,
  order: {
    status: OrderStatus;
    raisedBy: number;
    medrepId: number;
    heldFrom?: OrderStatus | null;
    heldRole?: HoldRole | null;
    leadId?: number | null;
    /** Management's approval can still be taken back (the server says, from its timeline). */
    takeBack?: boolean;
    /** Who decides it instead of Management (a PAP order's head); none: Management. */
    approverId?: number | null;
    /** Cancelled and can come back (the server says: no money given back, no points, not a case's). */
    restorable?: boolean;
    /** One of the team's (a MedRep under this lead): the lead acts on it as its MedRep would (the
     *  hub: a Team Lead submits, fixes, answers and cancels the team's orders; approves nothing). */
    team?: boolean;
    /** Management has acted on it while it waits (a check approved, its papers read, changed, asked
     *  about, held or approved before): the server says (`actedSql`). */
    acted?: boolean;
  },
): Record<OrderAction, boolean> {
  const managers = ORDER_MANAGE_ROLES.includes(me.role);
  // The approval (and a hold before it) is the order's own approver's when it has one.
  const decides =
    order.approverId != null ? order.approverId === me.id : managers;
  const finance = FINANCE_ROLES.includes(me.role);
  const dispatch = DISPATCH_ROLES.includes(me.role);
  const mine = order.raisedBy === me.id || order.medrepId === me.id || Boolean(order.team);
  const pending = order.status === "pending_approval";
  const flagged = order.status === "on_hold" || order.status === "exception";
  const held = flagged ? holder(order) : null;
  const manage = pending || held === "management" ? decides : managers;
  return {
    approve: decides && pending,
    send_back: decides && pending,
    // Gone with Exception (Aryan, 23 Nov): Reject left the order on hold exactly as Put on hold does.
    reject: false,
    hold:
      (manage && OPEN.includes(order.status)) ||
      (finance && FINANCE_STATUSES.includes(order.status)) ||
      (dispatch && (order.status === "ready_for_dispatch" || order.status === "packing")),
    // Gone (Aryan, 23 Nov: "take Exception out of Management, it looks like an extra"). It was a
    // second "Put on hold" under another name; Management stops an order with Put on hold and its
    // reason. An order already marked an exception is still taken off hold like any held one.
    exception: false,
    resume:
      (manage && flagged) || (finance && held === "finance") || (dispatch && held === "dispatch"),
    // The MedRep may cancel their own order while it is a draft, or held before Finance acted.
    cancel:
      // Never while the parcel is on the road (stopped as an exception after it shipped): a cancel
      // would put its pieces back on the shelf. It comes back through Dispatch, or as a return.
      (manage && !["shipped", "completed", "cancelled"].includes(order.status) && order.heldFrom !== "shipped") ||
      (mine && order.status === "draft") ||
      (mine && flagged && (!order.heldFrom || order.heldFrom === "pending_approval")),
    answer: mine && flagged,
    // The MedRep takes back his own order while it waits for Management, before Management acts on
    // it, with his reason (Aryan, 29 Nov, decision 13): one he placed himself (a lead also his team's
    // that its MedRep placed, as the MedRep would); not a case's order (its case cancels it). It is
    // cancelled, nothing deleted, and every count follows as a cancel does.
    withdraw:
      SELLER_ROLES.includes(me.role) &&
      pending &&
      !order.acted &&
      !order.leadId &&
      (order.raisedBy === me.id || (Boolean(order.team) && order.raisedBy === order.medrepId)),
    resubmit: mine && order.status === "draft",
    take_back: manage && Boolean(order.takeBack),
    // The hub's Restore: a cancelled order back to Management's approval.
    restore: managers && order.status === "cancelled" && Boolean(order.restorable),
    confirm_payment: finance && order.status === "finance_check",
    make_invoice: finance && order.status === "ready_for_invoice",
    pack: dispatch && order.status === "ready_for_dispatch",
    unpack: dispatch && order.status === "packing",
    ship: dispatch && order.status === "packing",
    // Dispatch marks every order delivered, an Online case's too (Aryan, 19 Nov: Online orders
    // go the same way as every channel's).
    deliver: dispatch && (order.status === "shipped" || order.status === "packing"),
    failed: dispatch && order.status === "shipped",
  };
}

/** Which statuses each tab of a desk's board holds. "done" is completed today. */
export const DESK_TABS: Record<Desk, Partial<Record<BoardTab, OrderStatus[]>>> = {
  management: {
    needs: ["pending_approval"],
    // Every order once placed: the All orders page's first tab.
    all: [
      "pending_approval",
      "finance_check",
      "ready_for_invoice",
      "ready_for_dispatch",
      "packing",
      "shipped",
      "completed",
      "on_hold",
      "exception",
      "cancelled",
    ],
    // Every order still open, as My orders' "Open now" (MY_STAGES.open): at a desk, on hold, or sent
    // back to its seller (29 Nov, the re-check: the CEO's "Orders right now" opened every order).
    // Its own rule on the board (orders/service.ts), these statuses and the sent-back drafts.
    open: [
      "pending_approval",
      "finance_check",
      "ready_for_invoice",
      "ready_for_dispatch",
      "packing",
      "shipped",
      "on_hold",
      "exception",
    ],
    finance: ["finance_check", "ready_for_invoice"],
    dispatch: ["ready_for_dispatch", "packing", "shipped"],
    hold: ["on_hold", "exception"],
    cancelled: ["cancelled"],
    // All orders' "Delivered": every delivered order (29 Nov, the review: "Delivered today" left
    // the older ones in no tab).
    done: ["completed"],
    // Sent back to the MedRep (a draft once sent back): waiting for their fix and answer.
    sent: ["draft"],
    // Approved today, wherever they are now (read by the approval's day).
    passed: [],
    // Not moved from their step for 48 office hours, at any desk (its own rule on the board).
    stuck: [],
  },
  finance: {
    needs: ["finance_check", "ready_for_invoice"],
    upstream: ["pending_approval"],
    dispatch: ["ready_for_dispatch", "packing", "shipped"],
    hold: ["on_hold", "exception"],
    done: ["completed"],
    // Checked and sent on today (read by Finance's step's day).
    passed: [],
  },
  dispatch: {
    needs: ["ready_for_dispatch", "packing", "shipped"],
    // The warehouse's own piles (the board narrows packed ones to came back / to ship).
    to_pack: ["ready_for_dispatch"],
    to_ship: ["packing"],
    road: ["shipped"],
    came_back: ["packing"],
    upstream: ["pending_approval", "finance_check", "ready_for_invoice"],
    hold: ["on_hold", "exception"],
    done: ["completed"],
  },
};

/** Each desk's first tab: its own work. */
export const DESK_HOME: Record<Desk, BoardTab> = {
  management: "needs",
  finance: "needs",
  dispatch: "needs",
};

/** How far along the line a status is: 0 placed, 1 Management, 2 Finance, 3 packing, 4 shipped, 5 delivered. */
export const STEP_OF: Record<OrderStatus, number> = {
  draft: 0,
  pending_approval: 1,
  finance_check: 2,
  ready_for_invoice: 2,
  ready_for_dispatch: 3,
  packing: 4,
  shipped: 5,
  completed: 6,
  on_hold: 1,
  exception: 1,
  cancelled: 0,
};

/** Where an order is now, in a few words, for a press made on a page that showed it elsewhere. */
export const WHERE_NOW: Record<OrderStatus, string> = {
  draft: "sent back to its seller",
  pending_approval: "waiting for Management",
  finance_check: "with Finance",
  ready_for_invoice: "with Finance",
  ready_for_dispatch: "with Dispatch",
  packing: "with Dispatch, packed",
  shipped: "on its way",
  completed: "delivered",
  on_hold: "on hold",
  exception: "an exception",
  cancelled: "cancelled",
};

/** How a seller's withdrawal starts on the timeline ("Withdrawn by Marwin Dy before Management
 *  acted on it"): Speed reads it to leave the withdrawal out of Management's time (29 Nov). */
export const WITHDRAWN_BY = "Withdrawn by ";

/** A Finance hold that waits only for the proof of payment, so the proof ends it by itself: placed
 *  with no proof on the order, and its reason speaks of the proof or the slip (as Finance's one-press
 *  "No proof of payment yet" does, web orders/parts.tsx FINANCE_HOLDS). A hold keeps no reason code;
 *  any other is kept until Finance lifts it (29 Nov, the re-check). */
export function proofHold(reason: string | null, proofBefore: boolean): boolean {
  return !proofBefore && /\b(proof|slip)/i.test(reason ?? "");
}

/** Whose move it is, in one line. */
export const NEXT_OF: Record<OrderStatus, string> = {
  draft: "With the MedRep: fix and place again",
  pending_approval: "Nothing found: approve",
  finance_check: "Finance checks the payment",
  ready_for_invoice: "Finance checks what they owe",
  ready_for_dispatch: "Dispatch packs it",
  packing: "Packed: Dispatch ships it",
  shipped: "On its way to the customer",
  completed: "Delivered",
  on_hold: "On hold",
  exception: "Exception",
  cancelled: "Cancelled",
};

export const PAPER_LABEL: Record<PaperKind, string> = {
  po: "Customer's PO",
  hospital_doc: "Hospital's papers",
  bir_2303: "BIR 2303",
  lto_permit: "LTO permit",
  business_permit: "Business permit",
  payment_proof: "Proof of payment",
  prescription: "Prescription",
  valid_id: "Patient's ID",
  senior_id: "Senior citizen / PWD ID",
  med_cert: "Medical certificate",
  gl: "Guarantee letter",
  dr: "Signed delivery receipt",
  other: "Other paper",
};
export const PAPER_KINDS = Object.keys(PAPER_LABEL) as PaperKind[];

/** A business's three papers, picked on the order (27 Nov) instead of one "their papers". */
const BUSINESS_PAPERS: PaperKind[] = ["bir_2303", "lto_permit", "business_permit"];
/** A patient's own papers: theirs, not the order's, when the customer is the patient. */
const PATIENT_OWN_PAPERS: PaperKind[] = ["prescription", "valid_id", "senior_id"];

/** What an order's paper is on the customer's own file (27 Nov: the papers a MedRep attaches to an
 *  order are the customer's too): a business's BIR 2303, LTO permit and business permit, and the
 *  older "their papers" as another file; a patient's prescription, ID and senior / PWD ID when the
 *  customer is the patient (one bought through a hospital is the patient's, not the hospital's).
 *  The PO, the guarantee letter, the proof of payment and the receipt stay with the order. */
export function customerPaperOf(kind: PaperKind, customerKind: string): CustomerPaperKind | null {
  if (BUSINESS_PAPERS.includes(kind)) return kind as CustomerPaperKind;
  if (kind === "hospital_doc") return customerKind === "patient" ? null : "other";
  if (PATIENT_OWN_PAPERS.includes(kind) && customerKind === "patient") return kind as CustomerPaperKind;
  return null;
}

/** The customer's papers that count on each order without attaching them again: an ID and a
 *  business's papers stay good; a prescription is for one order's medicines, so it is asked again. */
export function lastingPapersOf(customerKind: string, customerPapers: CustomerPaperKind[]): PaperKind[] {
  const lasting: PaperKind[] = customerKind === "patient" ? ["valid_id", "senior_id", ...BUSINESS_PAPERS] : BUSINESS_PAPERS;
  return lasting.filter((kind) => customerPapers.includes(kind as CustomerPaperKind));
}

/** The company billing an order: the company itself, since the separation (Aryan, 26 Nov night:
 *  "no invoice from 2MG or GetMeds"); its papers print the name in its Company details. An older
 *  record billed from the other company before then keeps that company's name, as it was issued. */
export const invoiceFromLabel = (code?: InvoiceFrom | string | null): string =>
  !code || code === OWN ? ownCompanyName() : companyName(code);

/** The papers an order is expected to carry. Only a proof of payment is needed before it can
 *  go on (for a customer who pays in advance); the rest are kept when there are any. */
export function paperList(
  customer: {
    kind: string;
    terms: PaymentTerms;
    days: number | null;
    /** A patient's own order, or one for a patient through a hospital or a doctor. */
    patient?: boolean;
    /** A medicine on it needs a prescription. */
    rx?: boolean;
    /** A plain order that came from a website (13 Dec; no discount, no letter): it carries no ID
     *  (the website asks for none). */
    website?: boolean;
    /** Where the order came from: an old order's PO (one placed before types). */
    source?: string | null;
    /** The order's type (19 Nov): which papers it carries. */
    type?: string | null;
    /** Its Division: a prescription Division's order carries a prescription (the hub's rule),
     *  or says why there is none. */
    division?: string | null;
    noRxReason?: string | null;
  },
  onFile: PaperKind[],
  /** The customer's own lasting papers (lastingPapersOf): they count as on file. */
  onCustomer: PaperKind[] = [],
): { kind: PaperKind; label: string; needed: boolean; why: string | null; onFile: boolean; onCustomer: boolean }[] {
  const row = (kind: PaperKind, needed: boolean, why: string | null) => ({
    kind,
    label: PAPER_LABEL[kind],
    needed,
    why,
    onFile: onFile.includes(kind) || onCustomer.includes(kind),
    onCustomer: !onFile.includes(kind) && onCustomer.includes(kind),
  });
  const patient = customer.patient ?? customer.kind === "patient";
  // Whatever the MedRep attached shows too, even a kind this buyer isn't expected to send.
  const withTheRest = (list: ReturnType<typeof row>[]): ReturnType<typeof row>[] => [
    ...list,
    ...onFile
      .filter((kind) => !list.some((one) => one.kind === kind))
      .map((kind) => row(kind, false, null)),
  ];
  const proof = row(
    "payment_proof",
    customer.terms === "advance",
    customer.terms === "advance"
      ? "Pays in advance: Finance checks this"
      : customer.type === "gl"
        ? "Not needed · Guarantee letter"
        : customer.terms === "cod"
          ? "Not needed · pays on delivery"
          : `Not needed · pays in ${customer.days} days`,
  );
  const dr = row(
    "dr",
    false,
    "The delivery receipt the customer signed: Dispatch adds it when it is delivered",
  );
  // The customer's PO, as their kind and the order's source expect it (poExpected, 19 Nov).
  const po = poExpected({ type: customer.type, kind: customer.kind, source: customer.source });
  const poRow =
    po === "never"
      ? []
      : [
          row(
            "po",
            po === "expected",
            po === "expected" ? "Their PO: attach it and type its number" : "When they give one",
          ),
        ];
  // A patient: the prescription and their ID first (Management checks them), then what a
  // discount or a guarantee letter asks for; a hospital's or doctor's order for a patient may
  // carry their PO.
  if (patient)
    return withTheRest([
      row(
        "prescription",
        customer.rx ?? true,
        customer.rx === false
          ? "No medicine on it needs one"
          : "The doctor's prescription for these medicines",
      ),
      row("valid_id", !customer.website, "The patient's valid ID"),
      row(
        "senior_id",
        customer.type === "senior_pwd",
        customer.type === "senior_pwd"
          ? "Their senior citizen's or PWD's ID: the 20% off needs it"
          : "For a senior citizen's or PWD's 20% off",
      ),
      row(
        "gl",
        customer.type === "gl",
        customer.type === "gl"
          ? "The agency's guarantee letter (PCSO, DSWD…)"
          : "When a government guarantee letter pays (PCSO, DSWD…)",
      ),
      row("med_cert", false, "When the agency asks for it with the letter"),
      ...poRow,
      proof,
      dr,
      row("other", false, null),
    ]);
  return withTheRest([
    ...poRow,
    // A business's three papers (27 Nov), kept on its own file too.
    row("bir_2303", false, "Their BIR 2303: kept on their file too"),
    row("lto_permit", false, "Their LTO permit: kept on their file too"),
    row("business_permit", false, "Their business permit: kept on their file too"),
    proof,
    RX_DIVISIONS.includes(customer.division ?? "")
      ? row(
          "prescription",
          true,
          customer.noRxReason
            ? `None yet: ${customer.noRxReason}`
            : `A ${customer.division} order carries the prescription`,
        )
      : row("prescription", false, "For a prescription medicine, when there is one"),
    dr,
    row("other", false, null),
  ]);
}

/** Papers can be added to an order until it is done, by whoever placed it and by Management.
 *  Finance may add a proof of payment at any time (money for a credit order comes after
 *  delivery), except to a cancelled order. */
export function mayAddPaper(
  me: Me,
  order: {
    status: OrderStatus;
    raisedBy: number;
    medrepId: number;
    leadId?: number | null;
    /** One of the team's, for its lead. */
    team?: boolean;
    /** A guarantee letter's order. */
    gl?: boolean;
  },
  kind?: PaperKind,
): boolean {
  if (order.status === "cancelled") return false;
  if (FINANCE_ROLES.includes(me.role) && (kind === undefined || kind === "payment_proof"))
    return true;
  // The PAP person who placed a guarantee letter's order files the proof of the money that came in,
  // months after the delivery sometimes, for Finance to confirm (Aryan, 26 Nov).
  if (order.gl && kind === "payment_proof" && order.raisedBy === me.id) return true;
  if (DISPATCH_ROLES.includes(me.role) && (kind === undefined || kind === "dr")) return true;
  if (order.status === "completed") return false;
  return (
    ORDER_MANAGE_ROLES.includes(me.role) ||
    order.raisedBy === me.id ||
    order.medrepId === me.id ||
    Boolean(order.team)
  );
}
