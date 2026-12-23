// What the API sends and takes: books. All of them are re-exported by ../types.ts.
import type { CompanyInfo } from "./settings";

// ---- The books: Zoho Inventory's Sales and Purchases documents (docs/PLAN.md 17) ----

export type BookKind =
  | "purchase_order" | "purchase_receive" | "bill" | "vendor_payment" | "vendor_credit"
  | "sales_order" | "invoice" | "customer_payment" | "sales_return" | "credit_note"
  | "package" | "shipment" | "transfer_order" | "adjustment"
  | "expense" | "journal" | "transfer_fund" | "deposit" | "refund" | "recurring_bill" | "recurring_expense" | "fixed_asset";

/** Nothing, some or all of an order line's quantity done (received, billed…): Zoho's dots. */
export type DoneState = "none" | "partial" | "full";

export type BookRow = {
  id: number;
  number: string;
  reference: string | null;
  date: string;
  dueDate: string | null;
  /** Zoho's key (issued, partially_billed…); a bill past its due day with money owed is overdue. */
  status: string;
  /** Days past due, for an overdue bill or invoice. */
  overdueDays: number | null;
  party: string | null;
  partyId: number | null;
  currency: string;
  /** Centavos of the document's currency. */
  total: number;
  balance: number;
  received: DoneState | null;
  billed: DoneState | null;
  /** The purchase order a receive is for; the bills a payment was put on. */
  linked: string | null;
  mode: string | null;
  /** Centavos of a payment or credit not put on any bill yet. */
  unused: number | null;
  qty: number | null;
  /** A sales order's dots: invoiced, paid, packed, shipped (Zoho's), and how it goes out. */
  invoiced?: DoneState | null;
  paid?: DoneState | null;
  packed?: DoneState | null;
  shipped?: DoneState | null;
  deliveryMethod?: string | null;
  /** Made in this CRM (its order line), not brought from Zoho: opens the CRM's own record too. */
  crm?: { href: string } | null;
  /** An inventory document's own columns: reason, type, warehouses, carrier, package… */
  extra?: Record<string, string | number | null> | null;
};

/** An account of Zoho Books' chart, with what moved on it (centavos; balance = debits less credits). */
export type BookAccountRow = {
  id: number;
  name: string;
  code: string | null;
  /** Zoho's type key: bank, cash, expense, other_current_asset… */
  type: string;
  /** Asset, liability, equity, income or expense. */
  head?: string;
  parent: string | null;
  parentId: number | null;
  active: boolean;
  balance: number;
  debits: number;
  credits: number;
  moves: number;
  lastOn: string | null;
};
export type BookAccountList = { views: { key: string; count: number }[]; view: string; rows: BookAccountRow[] };
export type BookEntryRow = {
  docId: number;
  /** A book document's kind, or this CRM's own ("crm_invoice", "crm_payment"…). */
  kind: BookKind | CrmEntryKind;
  number: string;
  date: string;
  reference: string | null;
  party: string | null;
  debit: number;
  credit: number;
  /** This CRM's own entries: where the record opens. */
  link: string | null;
};
/** This CRM's own documents in the books (migration 0096). */
export type CrmEntryKind = "crm_invoice" | "crm_payment" | "crm_refund" | "crm_return" | "crm_stock" | "crm_sample";
export type BookAccountDetail = BookAccountRow & {
  description: string | null;
  currency: string;
  fields: Record<string, unknown>;
  /** What moved on it, by kind of document. */
  kinds: { kind: BookKind; count: number; debit: number; credit: number }[];
  page: number;
  perPage: number;
  total: number;
  entries: BookEntryRow[];
};
export type Banking = { accounts: BookAccountRow[]; totals: { bank: number; cash: number; clearing: number; card: number } };

export type BookList = {
  kind: BookKind;
  today: string;
  views: { key: string; count: number }[];
  view: string;
  page: number;
  perPage: number;
  total: number;
  /** Bills only: what the bills listed still have to be paid, in pesos (a bill in another currency at
   *  its rate), as the CEO's "Supplier bills unpaid" adds it up. */
  owed?: number;
  rows: BookRow[];
};

export type BookLine = {
  id: number;
  n: number;
  medicineId: number | null;
  medicine: string | null;
  itemName: string | null;
  sku: string | null;
  description: string | null;
  account: string | null;
  warehouse: string | null;
  unit: string | null;
  qty: number | null;
  rate: number | null;
  taxName: string | null;
  taxPct: number | null;
  amount: number | null;
  qtyDone: Record<string, number>;
  batches: Record<string, unknown>[];
  fields: Record<string, unknown>;
  /** The order line a receive's or bill's line came from. */
  fromLine: number | null;
};

export type BookLinked = { id: number; kind: BookKind; number: string; date: string; status: string; total: number; balance: number; amount: number | null; on: string | null; direction: "from" | "to" };

export type BookDoc = BookRow & {
  kind: BookKind;
  fxRate: number;
  subTotal: number | null;
  withheld?: number;
  paymentTerms: string | null;
  notes: string | null;
  fields: Record<string, unknown>;
  fromZoho: boolean;
  zohoCreated: string | null;
  /** A voided one: why, by whom and on which day. */
  voidReason?: string | null;
  voidedBy?: string | null;
  voidedOn?: string | null;
  vendor: { id: number; name: string; company: string | null; email: string | null; phone: string | null; address: string | null; country: string | null } | null;
  /** Files on it (Zoho's, and any added here). */
  files?: { id: number; name: string; mime: string; size: number; uploadedBy: string | null; uploadedOn: string | null }[];
  lines: BookLine[];
  linkedDocs: BookLinked[];
  /** Its debits and credits on the chart of accounts (Finance, the CEO and the Admin see them). */
  entries?: { account: string; accountId: number | null; debit: number; credit: number }[];
};

export type VendorRow = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  payables: number;
  /** The part of `payables` owed from before, with no bill here (the opening balance from Zoho). */
  fromBefore: number;
  credits: number;
  active: boolean;
};
export type VendorList = { views: { key: string; count: number }[]; view: string; page: number; perPage: number; total: number; rows: VendorRow[] };
export type VendorDetail = VendorRow & {
  mobile: string | null;
  website: string | null;
  currency: string;
  country: string | null;
  tin: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  paymentTerms: string | null;
  fields: Record<string, unknown>;
  people: { id: number; name: string; email: string | null; phone: string | null; mobile: string | null; designation: string | null }[];
  counts: { kind: BookKind; count: number; total: number }[];
  recent: (BookRow & { kind: BookKind })[];
};

/** What the books' forms pick from. */
/** Purchases' board: what the Inventory and Finance desks act on. Money in centavos of pesos. */
export type PurchaseBoard = {
  today: string;
  /** `old`: how many of them are on the first purchase pages (opened from there). */
  toReceive: { orders: number; pieces: number; late: number; value: number; old: number };
  toBill: { orders: number; value: number };
  bills: { open: number; owed: number; overdue: number; overdueAmount: number; dueThisWeek: number };
  /** Owed to vendors from before, with no bill here (their opening balances from Zoho): the Vendors
   *  list's "We owe" counts it, so this page says it too (14 Dec). */
  fromBefore: { amount: number; vendors: number };
  /** Vendor credits and payments not put on a bill yet. */
  unusedCredits: number;
  /** The part of it that is advances: payments made with money not put on a bill yet. */
  unusedAdvances: number;
  buyMore: {
    id: number;
    name: string;
    pack: string | null;
    packSize: number;
    /** On the shelf less what placed orders are promised (never under zero). */
    free: number;
    /** What placed orders need beyond the shelf. */
    short: number;
    reorderLevel: number;
    sold30: number;
    coming: number;
    daysLeft: number | null;
    vendorId: number | null;
    vendor: string | null;
    /** In the vendor's currency, as it was typed. */
    lastRate: number | null;
    lastCurrency: string | null;
    lastOn: string | null;
  }[];
  recent: {
    id: number; kind: BookKind; number: string; party: string | null; date: string; total: number; currency: string; status: string; fromZoho: boolean;
    balance: number; dueDate: string | null; overdueDays: number | null; received: DoneState | null; billed: DoneState | null; paid: DoneState | null;
  }[];
};
export type PurchaseOrderExtra = {
  batches: { receiveId: number; receive: string; date: string; lineId: number | null; batchNo: string | null; expiresOn: string | null; qty: number; warehouse: string | null; orderCost: number; costNow: number | null }[];
  /** `pending`: the part still to be put on goods not received yet. */
  landed: { id: number; number: string; vendor: string | null; date: string; amount: number; pending: number; status: string }[];
  /** Whose order it is, for the printed purchase order. */
  company: CompanyInfo;
};
export type VendorItems = {
  items: { medicineId: number | null; name: string; orders: number; qty: number; lastRate: number | null; currency: string | null; lastOn: string }[];
};

export type BookChoices = {
  today: string;
  vendors: { id: number; name: string; currency: string; paymentTerms: string | null; medicines?: boolean; defaultAtc?: string | null; defaultPurchaseType?: string | null; defaultVatKind?: string | null; defaultAccount?: string | null }[];
  warehouses: { id: number; name: string }[];
  medicines: { id: number; name: string; sku: string | null; unit: string | null }[];
  accounts: string[];
  modes: string[];
  paidThrough: string[];
  next: { purchaseOrder: string; receive: string; payment: string; vendorCredit: string };
  /** Purchase orders sent to a vendor: a freight, customs, airfare or other bill can be added to
   *  their goods' cost (landed cost), before or after they come. Newest first. */
  /** `worth`: the order's total in pesos' centavos. */
  receivedOrders: { id: number; number: string; party: string; date: string; worth: number }[];
};

export type CustomerKind2 = "hospital" | "doctor" | "patient" | "drugstore" | "distributor" | "government";
export type BookCustomerRow = { id: number; name: string; kind: CustomerKind2; company: string | null; email: string | null; phone: string | null; city: string | null; receivables: number; credits: number; active: boolean };
export type BookCustomerList = { views: { key: string; count: number }[]; view: string; page: number; perPage: number; total: number; rows: BookCustomerRow[] };
export type BookCustomer = BookCustomerRow & {
  code: string | null;
  address: string | null;
  tin: string | null;
  licenceNo: string | null;
  licenceExpires: string | null;
  permitNo: string | null;
  permitExpires: string | null;
  paymentTerms: string;
  paymentDays: number | null;
  creditLimit: number | null;
  specialty: string | null;
  worksAt: { id: number; name: string } | null;
  area: string | null;
  note: string | null;
  createdOn: string;
  /** What Zoho kept about them that has no place of its own here. */
  zohoFields: Record<string, unknown>;
  /** A patient's details as their orders carried them (Zoho's PX fields, doctor, senior / PWD). */
  patient: Record<string, string> | null;
  /** Doctors who work at this hospital; the hospitals a doctor's patients were sent from. */
  doctors: { id: number; name: string; specialty: string | null }[];
  people: { id: number; name: string; email: string | null; phone: string | null; mobile: string | null; designation: string | null }[];
  counts: { kind: BookKind; count: number; total: number }[];
  recent: (BookRow & { kind: BookKind })[];
};

export type BookItemRow = { id: number; name: string; sku: string | null; status: string; unit: string | null; rate: number | null; reorderLevel: number | null; stock: number | null; medicineId: number | null; zoho: boolean };
export type BookItemList = { views: { key: string; count: number }[]; view: string; page: number; perPage: number; total: number; rows: BookItemRow[] };
export type BookItem = BookItemRow & {
  itemType: string | null;
  purchaseRate: number | null;
  fields: Record<string, unknown>;
  zohoStock: Record<string, unknown>;
  zohoBatches: Record<string, unknown>[];
  /** This CRM's own stock of the medicine, by warehouse and batch. */
  warehouses: { name: string; qty: number }[];
  batches: { batchNo: string; expiresOn: string; qty: number; warehouse: string }[];
  committed: number;
  medicine: { id: number; name: string; generic: string | null; strength: string | null; form: string | null; pack: string | null } | null;
  /** Documents with this item, newest first. */
  recent: (BookRow & { kind: BookKind; qty: number | null })[];
};
export type BookPriceList = { id: number; name: string; currency: string | null; kind: string | null; details: string | null; scheme: string | null; rounding: string | null; status: string | null };

// ---------------------------------------------------------------- statements (ERP phase 1)

/** One account's line on a statement (its amount on the statement's own side). */
export type StatementLine = { account: string; accountId: number | null; type: string | null; amount: number };
export type TrialBalance = {
  asOf: string;
  lines: (StatementLine & { head: string; debit: number; credit: number })[];
  totals: { debit: number; credit: number; difference: number };
};
export type PlTotals = {
  income: number;
  costOfSales: number;
  grossProfit: number;
  /** Gross profit over income, in %. */
  grossMargin: number | null;
  expenses: number;
  operatingProfit: number;
  otherIncome: number;
  otherExpenses: number;
  netProfit: number;
};
export type ProfitAndLoss = {
  from: string;
  to: string;
  parts: { income: StatementLine[]; costOfSales: StatementLine[]; expenses: StatementLine[]; otherIncome: StatementLine[]; otherExpenses: StatementLine[] };
  totals: PlTotals;
  /** The same number of days just before. */
  before: { from: string; to: string; totals: PlTotals };
  notes: string[];
};
export type BalanceSheet = {
  asOf: string;
  assets: StatementLine[];
  liabilities: StatementLine[];
  equity: StatementLine[];
  /** Earned and not yet closed into equity. */
  profitToDate: number;
  /** Accounts the documents name that the chart doesn't have (debit less credit). */
  notInChart: StatementLine[];
  totals: { assets: number; liabilities: number; equity: number; difference: number };
};
export type CashFlow = {
  from: string;
  to: string;
  accounts: { account: string; accountId: number; type: string; opening: number; in: number; out: number; closing: number }[];
  what: { what: string; in: number; out: number; net: number }[];
  totals: { opening: number; in: number; out: number; closing: number };
};
export type VatSummary = {
  from: string;
  to: string;
  /** Output VAT on sales, input VAT on bills and expenses, other Tax Payable moves, CWT withheld from us (2307), supplier EWT withheld by us (1601-EQ). */
  months: { month: string; output: number; input: number; other: number; withheld: number; supplierEwt: number; net: number }[];
  totals: { output: number; input: number; other: number; withheld: number; supplierEwt: number; net: number };
};
export type PayablesAging = {
  today: string;
  suppliers: { supplier: string; supplierId: number | null; bills: number; current: number; d30: number; d60: number; d90: number; older: number; total: number }[];
  totals: { current: number; d30: number; d60: number; d90: number; older: number; total: number; bills: number };
};
export type GrossProfitBy = "medicine" | "channel" | "customer" | "order" | "branch";
export type GrossProfit = {
  from: string;
  to: string;
  by: GrossProfitBy;
  rows: { key: string; label: string; link: string | null; qty: number; revenue: number; cost: number; profit: number; margin: number | null; uncosted: boolean }[];
  totals: { revenue: number; cost: number; profit: number; margin: number | null };
  /** Billed in these days with the goods not out yet: no cost to count yet. */
  notOut: { invoices: number; total: number };
};
export type MoneySummary = {
  today: string;
  /** Gross profit this month on the CRM's orders whose goods have left. */
  profit: GrossProfit["totals"];
  notOut: GrossProfit["notOut"];
  owed: number;
  billed90: number;
  /** Days of sales owed: owed now against the last 90 days' billing. */
  dso: number | null;
};

// ---------------------------------------------------------------- to decide (ERP phase 2)

/** One kind of decision waiting (or one ask), how many, and the page where it is made. */
export type DecisionLine = { key: string; label: string; count: number; to: string; kind: "orders" | "people"; since?: string };
export type Decisions = { forMe: DecisionLine[]; mine: DecisionLine[]; total: number };
/** Who did what, when (ERP phase 2): one line of any of the CRM's logs. */
export type AuditTrail = {
  kinds: { key: string; label: string }[];
  page: number;
  more: boolean;
  lines: { at: string; who: string; kind: string; record: string | null; link: string | null; what: string }[];
};
/** One of the old CRM's insight reports (ERP phase 2): its columns, rows and totals, ready to show and export. */
export type Insight = {
  title: string;
  note: string;
  columns: { key: string; label: string; kind: "text" | "money" | "number" | "percent" }[];
  rows: Record<string, string | number | null>[];
  totals: Record<string, string | number>;
};
/** A batch traced for a recall (ERP phase 3): where it is, every move, every customer it reached. */
export type BatchTrace = {
  batches: { id: number; batchNo: string; medicineId: number; medicine: string; expires: string | null; unitCost: number | null; onHand: number }[];
  places: { batchId: number; warehouse: string; qty: number }[];
  moves: { batchId: number; at: string; kind: string; qty: number; warehouse: string; ref: string | null; note: string | null; by: string; orderId: number | null; customer: string | null }[];
  customers: { customerId: number; name: string; kind: string; phone: string | null; address: string | null; city: string | null; orders: string; pieces: number; first: string; last: string; returned: number }[];
};

// ------------------------------------------------------------------ writing the books (docs/BOOKS-PLAN.md)

export type LockModule = "all" | "sales" | "purchases" | "banking" | "accountant";
export type BookLocks = {
  locks: { module: LockModule; lockDate: string; reason: string | null; by: string | null; at: string }[];
  log: { module: LockModule; action: "lock" | "unlock"; lockDate: string | null; reason: string | null; by: string | null; at: string }[];
};

/** What the expense, journal, transfer, deposit and credit note forms pick from. */
export type LedgerChoices = {
  today: string;
  accounts: { id: number; name: string; code: string | null; type: string; parent: string | null }[];
  moneyAccounts: { name: string; type: string }[];
  taxes: { id: number; name: string; pct: number; kind: "vat" | "withholding" | "other" }[];
  options: Record<string, string[]>;
  people: { id: number; name: string }[];
  vendors: { id: number; name: string; defaultAtc?: string | null; defaultPurchaseType?: string | null; defaultVatKind?: string | null; defaultAccount?: string | null }[];
  next: { expense: string; journal: string; transfer: string; deposit: string; creditNote: string; refund: string };
  locks: { module: LockModule; lockDate: string }[];
};

export type BirTaxInput = {
  supplierOrigin?: "local" | "foreign" | null;
  vatKind?: "vat" | "zero" | "exempt" | "none" | null;
  manualVatCentavos?: number | null;
  purchaseType?: "services" | "capital_goods" | "other_goods" | "importation" | null;
  atcCode?: string | null;
  ewtBaseCentavos?: number | null;
  ewtCentavos?: number | null;
  noWithholdingReason?: "foreign" | "not_covered" | "government" | "exempt_charge" | "other" | null;
  noWithholdingNote?: string | null;
  importIeirdNo?: string | null;
  importAssessmentDate?: string | null;
  importDutiableCentavos?: number | null;
  importVatCentavos?: number | null;
};

export type BookExpenseLineInput = { account: string; amount: number; description?: string | null; taxId?: number | null };
export type BookExpenseInput = {
  date: string;
  /** Itemized: one line per account; else one. Amounts in centavos. */
  lines: BookExpenseLineInput[];
  taxInclusive: boolean;
  paidThrough: string;
  supplierId?: number | null;
  customerId?: number | null;
  reference?: string | null;
  notes?: string | null;
  costCentre: string;
  type: string;
  department: string;
  pic: string;
  voucher?: string | null;
  orNumber?: string | null;
  birTax?: BirTaxInput | null;
};

export type JournalLineInput = { account: string; description?: string | null; contact?: string | null; debit: number; credit: number; taxId?: number | null };
export type JournalInput = {
  date: string;
  number?: string | null;
  reference?: string | null;
  notes: string;
  department: string;
  company: string;
  pic?: string | null;
  reverseOn?: string | null;
  publish: boolean;
  lines: JournalLineInput[];
};

export type TransferInput = { date: string; from: string; to: string; amount: number; reference?: string | null; notes?: string | null };
export type DepositInput = { date: string; to: string; from: string; amount: number; reference?: string | null; notes?: string | null; payer?: string | null };

export type CreditNoteLineInput = { medicineId?: number | null; itemName?: string | null; account?: string | null; description?: string | null; qty: number; rate: number; taxId?: number | null };
export type CreditNoteInput = { customerId: number; date: string; reference?: string | null; reason: string; notes?: string | null; taxInclusive?: boolean; lines: CreditNoteLineInput[] };
export type CreditRefundInput = { date: string; amount: number; from: string; mode?: string | null; reference?: string | null; notes?: string | null };

export type AccountInput = { name: string; code?: string | null; type: string; parentId?: number | null; description?: string | null };

// ------------------------------------------------------------------ bank statements and reconciliation

/** One document's entries on a bank account: 'books:<doc>' or 'crm:<kind>:<id>'; amount into the bank positive. */
export type BankEntry = {
  key: string;
  kind: string;
  docId: number;
  date: string;
  amount: number;
  number: string | null;
  party: string | null;
  reference?: string | null;
  matchReason?: "reference" | "exact" | "fee";
  feeDiff?: number;
};
export type BankLineRow = {
  id: number;
  date: string;
  description: string | null;
  reference: string | null;
  amount: number;
  status: "uncategorized" | "matched" | "categorized" | "excluded";
  entryKey: string | null;
  /** The kind of the book document it stands for, to open it. */
  docKind: BookKind | null;
  reconciled: boolean;
  suggestions?: BankEntry[];
  ruleMatch?: { id: number; name: string; pattern: string; direction: "out" | "in"; accountName: string } | null;
};
export type BankStatement = { account: string; view: string; counts: Record<string, number>; booksBalance: number; lines: BankLineRow[] };
export type BankReconcileView = {
  account: string;
  end: string;
  /** The day after the last reconciliation (null for the first). */
  start: string | null;
  opening: number;
  entries: (BankEntry & { onStatement: boolean })[];
  history: { id: number; start: string; end: string; opening: number; closing: number; status: "done" | "undone"; by: string | null; at: string }[];
};

/** Books → Home (Zoho Books' Dashboard). Centavos. */
export type BooksDashboard = {
  today: string;
  year: number;
  receivables: { current: number; overdue: number };
  payables: { current: number; overdue: number };
  cashFlow: { opening: number; incoming: number; outgoing: number; closing: number; months: { month: string; incoming: number; outgoing: number; closing: number }[] };
  incomeExpense: { month: string; income: number; expense: number }[];
  topExpenses: { total: number; accounts: { account: string; amount: number }[] };
  banks: { id: number; name: string; type: string; balance: number; uncategorized: number }[];
};
