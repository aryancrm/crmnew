// What the API sends and takes: speed. All of them are re-exported by ../types.ts.
import type { CustomerKind } from "./customers";
import type { DeductionKind, PaymentMethod } from "./finance";
import type { CompanyInfo } from "./settings";

// ---- Speed: how long each desk keeps an order, and who is slow ----

export type SpeedStep = "management" | "finance" | "dispatch" | "road" | "fix";

export type SpeedReport = {
  from: string;
  to: string;
  /** Whose orders: the whole company, or a team lead's team. */
  scope: string;
  steps: {
    step: SpeedStep;
    /** Orders that passed this step in the days picked. */
    orders: number;
    avgMinutes: number;
    medianMinutes: number;
    p90Minutes: number;
    /** What the slowest tenth of them took, on average (at least the one slowest): "Slowest 10%",
     *  never below the average (29 Nov). */
    slowMinutes: number;
    /** Passed later than the step's limit. */
    late: number;
    lateAfterMinutes: number;
  }[];
  /** Placed to delivered, for orders delivered in the days picked. */
  endToEnd: { orders: number; avgMinutes: number; medianMinutes: number };
  /** Who did each step and how fast (Management, Finance, Dispatch; MedReps fixing sent-back orders). */
  people: {
    personId: number;
    name: string;
    step: SpeedStep;
    orders: number;
    avgMinutes: number;
    medianMinutes: number;
    late: number;
  }[];
  /** On the road, by courier or rider. */
  couriers: { how: string; orders: number; avgMinutes: number; late: number }[];
  /** Each day: the average minutes at each desk (null on a day nothing passed). */
  daily: {
    day: string;
    management: number | null;
    finance: number | null;
    dispatch: number | null;
  }[];
  /** The slowest passes in the days picked. */
  slowest: {
    orderId: number;
    code: string;
    customer: string;
    step: SpeedStep;
    minutes: number;
    by: string | null;
  }[];
  /** Orders waiting at each desk right now, and the oldest wait. */
  waitingNow: { step: SpeedStep; orders: number; oldestMinutes: number; late: number }[];
};

/** A team the sidebar lists under Company (the CEO) or My team (a lead): level 0 a division (or
 *  the box the lead leads), level 1 a box right under it. */
export type OrgMenuUnit = {
  id: number;
  name: string;
  level: number;
  topId: number;
  /** The box above it (null at the top of the company). */
  parentId: number | null;
  /** Who sits in its lead seat, if anyone. */
  lead: string | null;
  people: number;
  /** Its sellers all work from the office (MD Telesales' Online desk): no field (PLAN 32). */
  office: boolean;
};

/** What a MedRep's customers owe on his orders, oldest due first, and by how late. */
export type ToCollect = {
  total: number;
  buckets: {
    key: "not_due" | "d30" | "d60" | "older";
    label: string;
    amount: number;
    invoices: number;
  }[];
  rows: {
    invoiceId: number;
    invoiceCode: string;
    orderId: number;
    orderCode: string;
    customerId: number;
    customer: string;
    balance: number;
    dueOn: string | null;
    /** Days past due (0 or less: not due yet). */
    daysLate: number;
  }[];
};

/** A customer's statement of account for some days: what was billed, paid and refunded, with the
 *  balance before, after each line and at the end. Centavos. */
export type Statement = {
  company: CompanyInfo;
  customer: {
    id: number;
    code: string;
    name: string;
    address: string | null;
    tin: string | null;
    terms: string;
  };
  from: string;
  to: string;
  opening: number;
  lines: {
    day: string;
    kind: "invoice" | "payment" | "refund";
    /** What the line is, said as it is (29 Nov, R6: a credit kept read "Refund · Credit"): Invoice,
     *  Payment, Credit used, Let go (letter paid short), Given back, Kept as credit… */
    what?: string;
    ref: string;
    note: string | null;
    /** Billed (raises the balance). */
    debit: number;
    /** Paid (lowers it). */
    credit: number;
    balance: number;
  }[];
  closing: number;
  /** Open now, by how late. */
  aging: { current: number; d30: number; d60: number; older: number };
};

/** How an invoice is paid, as Due payments lists and filters it (29 Nov): cash on delivery, credit
 *  (any days, or by a date), a guarantee letter (its agency), in advance, or an invoice from before
 *  the switch (Zoho's). */
export type PayWay = "cod" | "credit" | "gl" | "advance" | "before";

/** Money received (29 Nov, Finance rebuilt): every payment recorded in a month, newest first, with
 *  the order it went on, how that order was due, how the money came and who recorded it; a part
 *  payment named. Its money in is what the board and the CEO call collected; what settled invoices
 *  without money (points, tax withheld, a customer's credit, deductions) is counted apart. Every
 *  payment of the month is Payments received's. */
export type MoneyReceived = {
  month: string;
  /** "November 2026". */
  monthLabel: string;
  /** Days picked in place of a month (the CEO's Collected card opens its days here, 29 Nov, R6), read
   *  as the CEO's Home reads them: "Nov 23 – Nov 29"; null for a month. `month` is then the month of
   *  the last day. */
  range?: { from: string; to: string; label: string } | null;
  today: string;
  rows: {
    id: number;
    paidOn: string;
    /** When it was recorded. */
    at: string;
    amount: number;
    method: PaymentMethod;
    methodLabel: string;
    /** Money in (cash, bank, check, e-wallet, other); false for points, tax withheld, a customer's
     *  credit or a deduction. */
    money: boolean;
    reference: string | null;
    /** Who recorded it. */
    by: string;
    /** A guarantee letter's: the agency paid it, or the patient (the rest of a short letter). */
    payer: "customer" | "agency" | null;
    deductionKind: DeductionKind | "retention" | null;
    invoiceId: number;
    orderId: number;
    orderCode: string;
    customerId: number;
    customer: string;
    seller: string;
    team: string | null;
    /** How the order was due, as Money to collect names it. */
    way: PayWay;
    wayWords: string;
    /** A part payment: what was still owed right after it, and what is owed now (0: paid since);
     *  null when it settled the invoice. `letGo`: what of a guarantee letter's rest the company let
     *  go since (settled, not paid in full; 29 Nov). */
    part: { leftThen: number; leftNow: number; letGo?: number } | null;
    /** Its invoice was cancelled after (its money is on Refunds owed). */
    cancelled: boolean;
  }[];
  /** The month's money in, what settled without money, and how many payments in all. */
  money: number;
  notMoney: number;
  payments: number;
};

/** Every unpaid invoice, one line each: whose (customer, MedRep, team), when it was made and the day
 *  it was due, how late, what is left. Cash on delivery not delivered yet is kept apart. */
/** The money that came in over some days, one row per order: Due payments' "Collected" (29 Nov:
 *  every payment recorded in those days, of every way, so its total is Payments received's). */
export type CollectedLater = {
  rows: {
    invoiceId: number;
    invoiceCode: string;
    orderId: number;
    orderCode: string;
    customer: string;
    medrep: string;
    terms: string;
    total: number;
    /** The day the last of the money came in, and who recorded it. */
    paidOn: string;
    by: string;
    delivered: boolean;
    customerId: number;
    /** The seller's team. */
    team: string | null;
    /** How it was due: its way, as Due lists it ("Cash on delivery", "Credit · 30 days",
     *  "Guarantee letter · PCSO", "In advance"). */
    way: PayWay;
    wayWords: string;
    /** A guarantee letter's agency ("PCSO"; "" unnamed); null on every other. */
    agency: string | null;
    /** How it was paid, as recorded ("Cash", "Bank transfer"…), each once. */
    methods: string[];
    /** What came in on it in those days (centavos), in how many payments. */
    amount: number;
    payments: number;
    /** Still to pay on it now (0 once paid in full). */
    balance: number;
    /** Its invoice was cancelled after the money came in (a refund is Finance's Refunds owed). */
    cancelled: boolean;
  }[];
  /** The month asked ("2026-11", with its words "November 2026"), else the last days counted. */
  month: string | null;
  monthLabel: string | null;
  from: string;
  to: string;
  /** Every payment in those days: how many and how much, as Payments received counts them; of it,
   *  what was settled without money (credit, deducted, tax withheld, points). */
  payments: number;
  sum: number;
  notMoney: number;
};

export type OwedInvoices = {
  today: string;
  rows: {
    /** Below zero: an invoice from Zoho, in the books (its id there is the same number, positive). */
    invoiceId: number;
    invoiceCode: string;
    orderId: number | null;
    orderCode: string | null;
    customerId: number;
    customer: string;
    kind: CustomerKind;
    city: string | null;
    medrepId: number | null;
    medrep: string;
    team: string | null;
    issuedOn: string;
    /** The day we gave them to pay by (credit: counted from delivery). */
    dueOn: string | null;
    deliveredOn: string | null;
    terms: string;
    total: number;
    paid: number;
    balance: number;
    /** late: past its day; due: not yet; on_delivery: cash on delivery, goods not delivered yet;
     *  checking: paid in advance, the money not checked by Finance yet (only in `checking`). */
    state: "late" | "due" | "on_delivery" | "checking";
    /** Where it stands, as Money to collect's tabs (29 Nov, R5): late (past its day); due (its day
     *  today, or owed now with no day of its own: a guarantee letter's, cash on delivery delivered);
     *  not_due (credit within its days, "To pay by 29 Dec"; Zoho's before their day); rider (the
     *  cash the rider holds for Finance to record); not_delivered (cash on delivery, credit or a
     *  letter whose goods aren't delivered yet: credit's days start then, cash on delivery isn't owed
     *  till then). Each row is in one. */
    stand: "late" | "due" | "not_due" | "rider" | "not_delivered";
    daysLate: number;
    /** Cash on delivery Dispatch noted as collected: how much, who has it, the day noted. Finance
     *  records the payment once it is in the bank. */
    codCash: { amount: number; by: string; on: string } | null;
    /** Of it, the cash the rider collected at the door that Finance hasn't recorded yet: never late,
     *  "Cash with the rider: Finance records it" (0 when none). */
    riderCash: number;
    /** A guarantee letter's order: its agency ("PCSO"; "" when the order doesn't name it), its way
     *  named in `terms` as any other ("Guarantee letter · PCSO"), never late; null on every other
     *  invoice (29 Nov). */
    agency: string | null;
    /** How it is paid, a key and in words, as Due payments lists and filters it ("Cash on delivery",
     *  "Credit · 30 days" with the order's own days, "Guarantee letter · PCSO", "From before"). */
    way: PayWay;
    wayWords: string;
  }[];
  /** Paid in advance, the money not checked by Finance yet: not owed till then (finance/dues.ts),
   *  so not in `rows` or the totals' owed; said apart, named for what it is (29 Nov). */
  checking: OwedInvoices["rows"];
  totals: {
    owed: number;
    overdue: number;
    onDelivery: number;
    invoices: number;
    customers: number;
    /** Paid in advance, waiting for Finance's money check (the `checking` rows): not in `owed`. */
    checking: number;
  };
};

/** What customers owe, in short, for the Home's card: the same invoices as OwedInvoices, added up
 *  on the server so the card doesn't download every invoice (22 Nov). */
export type OwedGlance = {
  today: string;
  totals: OwedInvoices["totals"];
  /** Not due yet, 1–30 days late, 31–60 days, over 60 days: what is owed in each (not cash on delivery to come). */
  ages: { notDue: number; d30: number; d60: number; older: number };
  /** Who owes, the most overdue first (at most 100). */
  customers: { id: number; name: string; medrep: string; team: string | null; total: number; late: number; oldest: number; invoices: number }[];
};

/** One channel's sales, opened: each of its sellers against their target, its best customers and
 *  medicines, for the month (invoiced, as Sales this month counts). */
export type ChannelSalesDetail = {
  people: {
    id: number;
    name: string;
    area: string | null;
    sold: number;
    target: number | null;
    orders: number;
  }[];
  customers: { id: number; name: string; kind: CustomerKind; sold: number; orders: number }[];
  /** `id`: the medicine, so its bar opens its page (none: a Books line under an item's name only). */
  medicines: { id: number | null; name: string; qty: number; value: number }[];
};
