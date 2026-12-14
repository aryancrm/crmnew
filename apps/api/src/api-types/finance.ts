// What the API sends and takes: finance. All of them are re-exported by ../types.ts.
import type { CustomerKind, PaymentTerms } from "./customers";
import type { Vat } from "./inventory";
import type { InvoiceFrom, OrderPaper, OrderRelief } from "./orders";
import type { CompanyInfo } from "./settings";

// ---------------------------------------------------------------- finance

/** "withholding": tax the customer withheld (BIR Form 2307), a settlement, not cash. */
export type PaymentMethod =
  | "bank"
  | "cash"
  | "check"
  | "ewallet"
  | "other"
  | "points"
  | "withholding"
  | "credit"
  /** What the customer deducted (a near-expiry return kept, a listing fee…): a settlement, not cash. */
  | "deduction";
export type DeductionKind = "near_expiry" | "listing_fee" | "promo" | "penalty" | "other" | "gl_waived";

/** A customer's credit: Zoho's open credit notes, and money paid beyond a bill kept for the next. */
export type CustomerCredit = {
  /** What is left to use, all sources together (centavos). */
  total: number;
  sources: {
    /** zoho: a Zoho credit note's balance; kept: paid beyond one of our bills, kept as credit. */
    kind: "zoho" | "kept";
    id: number;
    /** The credit note's number, or the invoice the money was paid on. */
    number: string;
    day: string;
    amount: number;
    left: number;
  }[];
};

/** How an invoice stands today: "Paid", "Overdue by 12 days", "Due in 5 days". */
export type InvoiceState = {
  word: string;
  tone: "good" | "warn" | "bad" | "info" | "plain";
  overdueDays: number;
};

export type InvoiceTab = "all" | "unpaid" | "overdue" | "paid" | "cancelled";

export type InvoiceRow = {
  id: number;
  code: string;
  orderId: number;
  orderCode: string;
  customerId: number;
  customer: string;
  customerKind: CustomerKind;
  invoiceFrom: InvoiceFrom;
  invoiceFromLabel: string;
  terms: PaymentTerms;
  issuedOn: string;
  dueOn: string;
  total: number;
  paid: number;
  refunded: number;
  /** What is still owed: total less paid (0 once cancelled). */
  balance: number;
  status: "open" | "paid" | "cancelled";
  state: InvoiceState;
  /** A guarantee letter's: one way of paying (29 Nov), its agency's short name ("PCSO"; "" when the
   *  order names none); null on every other invoice. */
  letter: string | null;
  /** Cash the rider collected at the door that Finance hasn't recorded yet (0 when none). */
  riderCash: number;
  /** Of what is paid, a guarantee letter's rest the company let go (centavos; 0 when none): the
   *  invoice is then settled, never "Paid" (Aryan, 29 Nov: "Paid" only when paid in full). */
  letGo?: number;
};

export type InvoiceList = {
  tab: InvoiceTab;
  counts: Record<InvoiceTab, number>;
  rows: InvoiceRow[];
  total: number;
  page: number;
  pageSize: number;
  /** The amounts of every invoice in the tab and filters, not only this page. */
  /** Billed, still owed (dues.ts's rule), and advance pay waiting for Finance's check (not owed till then). */
  sums: { total: number; balance: number; checking?: number };
  /** The customer the list is narrowed to, if any. */
  customer: { id: number; name: string } | null;
};

export type PaymentRow = {
  id: number;
  invoiceId: number;
  invoiceCode: string;
  orderId: number;
  orderCode: string;
  customerId: number;
  customer: string;
  amount: number;
  method: PaymentMethod;
  methodLabel: string;
  reference: string | null;
  paidOn: string;
  note: string | null;
  proofId: number | null;
  by: string;
  at: string;
  /** Who paid it: the customer, or a guarantee letter's agency. */
  payer?: "customer" | "agency";
  /** Why it was deducted, when it is a deduction. */
  deductionKind?: DeductionKind | "retention" | null;
  paymentGroupId?: string | null;
  active: boolean;
  removedReason: string | null;
};

export type PaymentList = {
  rows: PaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  /** The money in every payment in the filters. */
  sum: number;
  /** The same money by how it was paid, most first; and day by day. */
  byMethod: { method: PaymentMethod; label: string; amount: number; count: number }[];
  byDay: { day: string; amount: number }[];
  month: string;
  monthLabel: string;
  /** Days picked in place of a month, read as the CEO's Home reads them ("Nov 23 – Nov 29"); null for
   *  a month. */
  range?: { from: string; to: string; label: string } | null;
  /** Asked for the money in only (the CEO's Collected card): what settled bills without money in the
   *  same days (a customer's credit, a letter's rest let go, tax withheld, points), apart. */
  without?: { n: number; amount: number };
  methods: { key: PaymentMethod; label: string }[];
};

export type RefundRow = {
  id: number;
  invoiceId: number;
  amount: number;
  method: PaymentMethod;
  methodLabel: string;
  reference: string | null;
  refundedOn: string;
  note: string | null;
  by: string;
  at: string;
  /** Kept as the customer's credit (method "credit", no money out): the invoices it was used on
   *  since, "2MG-SI-000059" (null: not used yet, or money given back). */
  usedOn?: string | null;
};

export type InvoiceDetail = {
  invoice: InvoiceRow & {
    /** Taken off the bill by returns Management credited. */
    credited: number;
    /** What Finance still gives back as money (a cancelled invoice, or paid beyond the bill). */
    refundOwed: number;
    vatable: number;
    vat: number;
    exempt: number;
    zeroRated: number;
    paymentDays: number | null;
    medrep: string;
    customerAddress: string | null;
    customerTin: string | null;
    customerPo: string | null;
    deliveryAddress: string | null;
    by: string;
    at: string;
    cancelledReason: string | null;
    /** What delivery cost on top of the medicines (VAT-able, on the same invoice). */
    deliveryFee: number;
    customerPhone: string | null;
    receiver: string | null;
    /** The prescribing doctor, printed as Zoho's "Doctor Name". */
    doctor?: string | null;
    /** "CHANNEL | Name", as Zoho's Salesperson. */
    salesperson?: string;
    /** Where the order came from (Zoho's custom field "Source"). */
    source?: string;
    /** The Payment Terms as agreed ("PDC 30"). */
    paymentTerm?: string | null;
    /** A senior citizen's or PWD's sale: their OSCA / PWD ID number and name, as the law has the
     *  invoice show them. */
    relief?: OrderRelief | null;
  };
  /** The company's own details, printed at the top as Zoho Books prints them. */
  company: CompanyInfo;
  items: {
    id: number;
    medicine: string;
    qty: number;
    unit: string | null;
    unitPrice: number;
    amount: number;
    vat: Vat;
    free: boolean;
    strength?: string | null;
    form?: string | null;
    /** The senior citizen / PWD 20% is in this line's price. */
    relief?: boolean;
  }[];
  payments: PaymentRow[];
  refunds: RefundRow[];
  /** The proofs of payment on the order, to pick one for a payment. */
  proofs: OrderPaper[];
  can: { pay: boolean; removePayment: boolean; refund: boolean };
};

/** One customer's unpaid invoices, by how late they are. */
export type OwedRow = {
  customerId: number;
  customer: string;
  kind: CustomerKind;
  city: string | null;
  terms: string;
  creditLimit: number | null;
  medrep: string | null;
  invoices: number;
  current: number;
  d30: number;
  d60: number;
  d90: number;
  older: number;
  /** Cash on delivery not delivered yet: not late. */
  onDelivery: number;
  total: number;
  overdue: number;
  /** Days the oldest unpaid invoice is past due (0 when none is). */
  oldestDays: number;
};

export type OwedList = {
  rows: OwedRow[];
  totals: Omit<
    OwedRow,
    "customerId" | "customer" | "kind" | "city" | "terms" | "creditLimit" | "medrep" | "oldestDays"
  >;
  today: string;
};

export type RefundOwed = {
  invoiceId: number;
  invoiceCode: string;
  orderId: number;
  orderCode: string;
  customerId: number;
  customer: string;
  received: number;
  refunded: number;
  /** Of `refunded`, what Finance kept as the customer's credit (no money out), said apart from what
   *  was given back (29 Nov, R6). */
  kept?: number;
  owed: number;
  reason: string | null;
  cancelledAt: string | null;
  /** Days since it was cancelled. */
  days: number;
};

export type RefundList = {
  owed: RefundOwed[];
  done: (RefundRow & {
    invoiceCode: string;
    orderId: number;
    orderCode: string;
    customer: string;
  })[];
  can: { refund: boolean };
};

export type ConfirmPaymentInput = {
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  paidOn: string;
  /** Finance ticked: "I have checked the proof and the money is in our account". */
  checked: boolean;
  note?: string | null;
};

export type PaymentInput = {
  /** May be nothing when the whole of it is tax withheld or a deduction (a letter's shortfall let go). */
  amount: number;
  /** A guarantee letter's order: the agency paid it (the default), or the patient paid the rest. */
  payer?: "agency" | "patient" | null;
  /** Less than still owed, a part payment: the rest stays owed (the default), or a guarantee
   *  letter's rest is let go by the company (the agency paid less), only when Finance chose it. */
  rest?: "owed" | "let_go" | null;
  method: PaymentMethod;
  reference?: string | null;
  paidOn: string;
  note?: string | null;
  proofId?: number | null;
  /** The bank, cash or e-wallet account it went into (Banking's names). */
  moneyAccount?: string | null;
  /** Tax the customer withheld from it (EWT, with their BIR Form 2307): recorded with it as a
   *  payment of its own, settling the invoice too. */
  withheld?: number | null;
  form2307?: string | null;
  /** Optional BIR ATC code (e.g. WC158, WC160, WV010) for SAWT 1702Q vs 2550Q routing. */
  taxAtc?: string | null;
  /** Bank transfer charge deducted by the bank (posts to Bank Fees and Charges). */
  bankCharges?: number | null;
  /** 1% contract retention held by hospital/government (posts to Retention Receivable). */
  retention?: number | null;
  retentionRef?: string | null;
  /** Shared deposit / transfer slip batch identifier when one transfer pays several invoices. */
  paymentGroupId?: string | null;
  /** What the customer deducted from it, why, and their debit memo's number. */
  deducted?: number | null;
  deductionKind?: DeductionKind | null;
  deductionRef?: string | null;
};

export type RefundInput = {
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  refundedOn: string;
  note?: string | null;
  /** The bank, cash or e-wallet account it went out of (Banking's names). */
  moneyAccount?: string | null;
};
/** The books' bank, cash and e-wallet accounts, for the payment and refund forms. */
export type MoneyAccounts = { accounts: { name: string; type: string }[] };
