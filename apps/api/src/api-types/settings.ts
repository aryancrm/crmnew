// What the API sends and takes: settings. All of them are re-exported by ../types.ts.
import type { Refill } from "./checks";
import type { CustomerDetail, CustomerKind, PaymentTerms } from "./customers";
import type { InvoiceState, PaymentMethod } from "./finance";
import type { Vat } from "./inventory";
import type { DeliveryMethod, InvoiceFrom, OrderStatus, PaperKind } from "./orders";
import type { CallList } from "./sales-calls";

// ---------------------------------------------------------------- settings, points, quotation

/** What the company's papers print. */
export type CompanyInfo = {
  name: string;
  address: string;
  phone: string;
  email: string;
  tin: string;
  /** VAT-registered. */
  vat: boolean;
  /** The FDA licence (LTO). */
  licence: string;
  /** The line at the foot of every page. */
  footer: string;
  signatory: string;
  signatoryTitle: string;
  /** Printed before its invoices' six-digit numbers (2MG-SI-000123). Empty: not set yet. */
  invoiceSeries: string;
};

export type PointsProgram = { enabled: boolean; rateBps: number };

export type PointsAccountRow = {
  id: number;
  name: string;
  phoneKey: string;
  /** The phone with all but its last four digits hidden. */
  phone: string;
  customerId: number | null;
  balance: number;
  earned: number;
  spent: number;
  lastAt: string | null;
};

export type PointsEntryRow = {
  id: number;
  kind: "earn" | "spend" | "release" | "adjust";
  kindLabel: string;
  points: number;
  reference: string | null;
  note: string | null;
  orderId: number | null;
  by: string | null;
  at: string;
};

export type PointsList = {
  program: PointsProgram;
  accounts: PointsAccountRow[];
  totals: { accounts: number; balance: number; earned: number };
  /** Adds by hand above the day's limit, waiting for the CEO's yes. */
  waiting: PointsRequestRow[];
  /** What one person adds by hand in a day without the CEO. */
  handLimit: number;
  can: { adjust: boolean; program: boolean; decide: boolean };
};

/** Points someone asked to add by hand, above the limit: waiting for the CEO, approved or refused. */
export type PointsRequestRow = {
  id: number;
  accountId: number;
  name: string;
  phone: string;
  points: number;
  reason: string;
  status: "waiting" | "approved" | "refused";
  askedBy: string;
  askedAt: string;
  decidedBy: string | null;
  decidedNote: string | null;
};

export type PointsAccountDetail = {
  account: PointsAccountRow;
  entries: PointsEntryRow[];
  /** This customer's adds that waited for the CEO (waiting, approved, refused). */
  requests: PointsRequestRow[];
  can: { adjust: boolean; decide: boolean };
};

/** The customer's points on a case. */
export type CasePoints = {
  program: PointsProgram;
  accountId: number | null;
  balance: number;
  /** Points the case will use on its order. */
  toUse: number;
  /** Why points can't be used on this case (the senior / PWD and GL roads, a business). */
  why: string | null;
};

/** A step of an order the customer hears of (by email on its own; by WhatsApp, Viber, SMS or Messenger from "Send to customer"). */
export type TellEvent = "confirmed" | "shipped" | "delivered" | "paid";

export type CustomerUpdate = {
  event: TellEvent;
  title: string;
  /** What makes this update itself (a second payment is a second email). */
  label: string;
  subject: string;
  /** The email, in the old CRM's plain-text layout. */
  text: string;
  /** The same news in a few lines, for WhatsApp, Viber, SMS and Messenger. */
  short: string;
  email: string | null;
  phone: string | null;
  leadId: number | null;
  /** The case talks on Messenger: the short text can go there. */
  messenger: boolean;
  /** When this update was last emailed (null: not yet). */
  emailedAt: string | null;
};

/** One line of a printed document (sales order, invoice), as Zoho prints it. */
export type DocLine = {
  id: number;
  /** "VancoGet 1g": the medicine with its strength. */
  item: string;
  strength: string | null;
  form: string | null;
  /** "20%" on a senior citizen / PWD line. */
  discount: string | null;
  qty: number;
  /** Centavos for one piece. */
  unitPrice: number;
  amount: number;
  vat: Vat;
  free: boolean;
};

/** An order printed as Zoho's Sales Order (the "2MG Template"). */
export type SalesOrderDoc = {
  order: {
    id: number;
    code: string;
    status: OrderStatus;
    /** The ribbon: Draft, Pending Approval, Confirmed, On Hold, Closed, Void. */
    ribbon: string;
    customerId: number;
    customer: string;
    /** The Ship To lines under the customer's name. */
    shipTo: string[];
    orderDate: string;
    terms: string;
    expectedOn: string | null;
    ref: string | null;
    deliveryMethod: string | null;
    salesperson: string;
    /** "INVOICED", "NOT INVOICED", "PAID". */
    invoiceStatus: string;
    /** "PENDING", "SHIPPED", "FULFILLED", "VOID". */
    shipment: string;
    notes: string[];
    customFields: [string, string][];
    deliveryFee: number;
    total: number;
    invoiceFrom: InvoiceFrom;
    invoiceFromLabel: string;
    invoiceId: number | null;
    invoiceCode: string | null;
  };
  company: CompanyInfo;
  items: DocLine[];
  /** Zoho's tax lines: "Vat (12%)" (the VAT inside the prices), "No Tax (0%)", "Zero Rated (0%)". */
  tax: { vat: number; vatLines: boolean; exempt: boolean; zeroRated: boolean };
};

/** A case's customer: their orders and their other enquiries, newest first. */
export type CaseHistory = {
  /** The mobile number's last ten digits: who they are. */
  number: string | null;
  customerId: number | null;
  orders: {
    id: number;
    code: string;
    total: number;
    status: OrderStatus;
    statusLabel: string;
    at: string;
    leadId: number | null;
    medicines: string | null;
    invoiceBalance: number | null;
    /** Of its invoice, a guarantee letter's rest the company let go (centavos): nothing owed reads
     *  "Settled", not "Paid" (29 Nov). */
    invoiceLetGo?: number | null;
    /** Who sold it (the order's MedRep). */
    seller?: string | null;
    /** False: the reader may not open it (another seller's order): listed, not linked. */
    open?: boolean;
  }[];
  enquiries: {
    id: number;
    code: string;
    state: string;
    at: string;
    orderCode: string | null;
    request: string | null;
  }[];
  ordersTotal: number;
  /** Of the orders, the cancelled: counted apart, as the customer's page counts them (29 Nov). */
  cancelledTotal?: number;
  enquiriesTotal: number;
};

/** The customer behind an order, for the order page's bar as the case page has it
 *  (orders/service.ts, orderHistory): their orders, newest first, only those the reader may open. */
export type OrderHistory = {
  /** The mobile number's last ten digits when it says who they are (a patient's), else null. */
  number: string | null;
  customerId: number;
  customer: string;
  /** The customer's own number (CUS-00012), which tells a business apart as the phone does a patient. */
  code: string | null;
  orders: CaseHistory["orders"];
  ordersTotal: number;
  /** Of them, the cancelled: counted apart, as the customer's page counts them (29 Nov). */
  cancelledTotal?: number;
};

/** One order (and price) on which a customer was given a medicine. */
export type PriceRow = {
  /** The order's day (YYYY-MM-DD, Manila). */
  at: string;
  code: string;
  /** This CRM's order to open; none for an order from Zoho. */
  orderId: number | null;
  from: "crm" | "zoho";
  /** Paid pieces at `unitPrice`, and the pieces that came free on the same order. */
  qty: number;
  freeQty: number;
  /** Centavos for one piece, VAT in; none when everything on it was free. */
  unitPrice: number | null;
};

/** What a customer was given before for one medicine, newest first. */
export type MedicinePrices = {
  key: string;
  /** The medicine here, once it is listed (a Zoho line finds it by its SKU). */
  medicineId: number | null;
  sku: string | null;
  name: string;
  unit: string | null;
  /** Orders it was on, and the pieces in all (free ones included). */
  times: number;
  qty: number;
  freeQty: number;
  lastAt: string;
  /** The last price paid for one piece. */
  lastPrice: number | null;
  rows: PriceRow[];
};

/** A customer's prices, and their orders from before this CRM (Zoho). */
export type CustomerPrices = {
  past: { orders: number; bought: number; firstOn: string | null; lastOn: string | null };
  /** As Zoho had them: whose customer it was (the salesperson of their latest order, its
   *  Division, Sub-division and Headquarter), and what Zoho's invoices still show as owed
   *  (centavos), on how many invoices, the oldest due day. */
  zoho: {
    seller: string | null;
    division: string | null;
    subDivision: string | null;
    headquarter: string | null;
    owed: number;
    openInvoices: number;
    oldestDue: string | null;
  };
  orders: {
    id: number;
    code: string;
    on: string;
    status: string;
    total: number;
    seller: string | null;
    medicines: string | null;
  }[];
  /** The old system's invoices, newest first, with what each still owes (centavos). */
  invoices: { id: number; number: string; on: string; dueOn: string | null; order: string | null; total: number; balance: number; status: "paid" | "open" | "void" }[];
  /** The payments the old system took from them, newest first. */
  payments: { id: number; number: string | null; on: string; mode: string | null; reference: string | null; amount: number }[];
  medicines: MedicinePrices[];
  /** Every month they ordered in before this CRM, the latest first: its orders and total (not void). */
  months: { month: string; orders: number; total: number }[];
  /** The month `orders` is narrowed to ("2026-10"), or null for all of them. */
  month: string | null;
};

/** For an order being decided: the customer in short, and for each of its lines (by the line's
 *  id) what this customer was given before. */
export type OrderPrices = {
  customer: {
    id: number;
    /** Orders before this one, Zoho's included, and what they came to (centavos). */
    orders: number;
    bought: number;
    firstOn: string | null;
    lastOn: string | null;
    lastCode: string | null;
    /** Of the orders: this CRM's, and Zoho's from before it. */
    crmOrders: number;
    zohoOrders: number;
    /** What they owe now (Zoho's invoices and opening balance with this CRM's), how much of it is
     *  past due and how late the oldest is, and how much of it is in Zoho. */
    owed: number;
    overdue: number;
    overdueDays: number;
    zohoOwed: number;
    top: {
      key: string;
      name: string;
      times: number;
      qty: number;
      unit: string | null;
      lastPrice: number | null;
    }[];
  };
  lines: Record<number, MedicinePrices | null>;
};

/** One customer's whole story: everything a page about a hospital, doctor, buyer or patient shows. */
export type CustomerPage = CustomerDetail & {
  /** Who looks after them and the people above: the MedRep (or the desk agent), their manager, the head. */
  line: { name: string; title: string | null; role: string }[];
  /** Both sellers see the customer (docs/PLAN.md 29): the field seller of their area, and the
   *  office seller who took their latest order. */
  sellers: { field: string | null; office: string | null };
  /** Who has dealt with them, every team (15 Dec): for those who see all of it; null for a seller,
   *  who sees only their own team's dealings. */
  dealtWith: { name: string; lead: string | null; orders: number; lastAt: string }[] | null;
  totals: {
    orders: number;
    bought: number;
    /** With what Zoho's invoices and opening balance still have them owing. */
    owed: number;
    overdue: number;
    /** Of overdue, what is on the seller's own team's orders; null for those who see every team.
     *  The rest is other teams' (or Zoho's): a warning, never named (15 Dec). */
    teamOverdue: number | null;
    /** Of owed and overdue, what is in Zoho (its unpaid invoices, its opening balance). */
    zohoOwed: number;
    zohoOverdue: number;
    /** How late Zoho's oldest unpaid amount is (an opening balance counts as a year). */
    zohoDays: number;
    /** Paid on their bills (money, points, credit, tax withheld), less what was given back; a
     *  guarantee letter's rest the company let go is not paid: `letGo`, apart (29 Nov). */
    paid: number;
    letGo?: number;
    firstOrderAt: string | null;
    lastOrderAt: string | null;
  };
  orders: {
    id: number;
    code: string;
    status: OrderStatus;
    statusLabel: string;
    total: number;
    at: string;
    medrep: string;
    raisedBy: string;
    medicines: string | null;
    leadId: number | null;
    invoice: { id: number; code: string; balance: number; state: InvoiceState } | null;
    /** How it is paid, in words: "Cash on delivery", "In advance", "60 days", "Guarantee letter ·
     *  PCSO" (29 Nov: each row names its way, a letter one of them). */
    way?: string;
  }[];
  medicines: {
    id: number;
    name: string;
    strength: string | null;
    unit: string | null;
    times: number;
    qty: number;
    freeQty: number | null;
    amount: number;
    lastAt: string;
    lastPrice: number | null;
    /** The name with its strength said once ("AnnaGet 1mg", not "AnnaGet 1mg 1mg"; 29 Nov). */
    label?: string;
  }[];
  invoices: {
    id: number;
    code: string;
    orderId: number;
    orderCode: string;
    issuedOn: string;
    dueOn: string;
    total: number;
    paid: number;
    balance: number;
    state: InvoiceState;
    /** How it is paid, in words, as an order's row says it (29 Nov). */
    way?: string;
    /** No fixed day to pay by: a guarantee letter's the agency hasn't paid yet (it pays when it
     *  pays; finance/dues.ts `gl_waiting`), so no due day is shown and it is never late. */
    noDueDay?: boolean;
    /** A guarantee letter's rest the company let go (centavos): settled, not paid in full. */
    letGo?: number;
  }[];
  payments: {
    id: number;
    amount: number;
    method: PaymentMethod;
    methodLabel: string;
    reference: string | null;
    paidOn: string;
    invoiceId: number;
    invoiceCode: string;
    by: string;
  }[];
  /** What went back to them, listed with the payments (29 Nov, R6: it was only in Activity): money
   *  given back (bank, cash…), or kept as their credit (no money out; `usedOn`, the invoices it was
   *  used on since). The payments less these are the page's "Paid". */
  refunds?: {
    id: number;
    amount: number;
    method: PaymentMethod;
    /** Kept as the customer's credit, not given back as money. */
    kept: boolean;
    methodLabel: string;
    reference: string | null;
    refundedOn: string;
    invoiceId: number;
    invoiceCode: string;
    by: string;
    usedOn: string | null;
  }[];
  /** Their enquiries at the Online desk (on their number too); null for those who can't see the desk. */
  cases:
    | {
        id: number;
        code: string;
        state: string;
        at: string;
        request: string | null;
        orderCode: string | null;
        owner: string | null;
      }[]
    | null;
  /** What happened lately on their orders. */
  events: {
    id: number;
    message: string;
    by: string;
    at: string;
    orderId: number;
    orderCode: string;
  }[];
  /** A patient's points, by their number. */
  points: { balance: number } | null;
  /** When they need their medicines again. */
  refill: Refill;
  /** The calls logged with them, those the person may see (the Calls page's rule), newest first
   *  (29 Nov). Optional: older readers of this page don't send it. */
  calls?: { count: number; rows: CallList["rows"] };
  /** A patient's guarantee-letter cases at PAP, for whoever may open the case (29 Nov): where each
   *  stands (`step`, the case page's words), its agency, the doctor who sent them and its order. */
  papCases?: {
    id: number;
    code: string;
    state: string;
    step: string | null;
    next: string | null;
    agency: string | null;
    doctorId: number | null;
    doctor: string | null;
    orderId: number | null;
    orderCode: string | null;
    at: string;
    /** Who works it at PAP, and who handed it over. */
    by: string | null;
    handedBy: string | null;
  }[];
  /** A patient's doctor, the one who sent them: named on their latest order, else their latest
   *  guarantee-letter case (29 Nov). */
  sentBy?: { id: number; name: string } | null;
  /** A doctor's master (29 Nov, the doctor master Aryan saw): his buying both ways, his orders, the
   *  patients he sent, his guarantee-letter cases and his visits, read from the very rows
   *  Headquarters and My prescriptions count, over the HQs the one looking may read. Null for anyone
   *  not a doctor. */
  doctor?: CustomerDoctor | null;
};

/** How a doctor buys in a month: his clinic buys (dispense), patients he sent buy (referral), both,
 *  or none (29 Nov, the doctor master). */
export type DoctorBuyWay = "dispense" | "referral" | "both" | "none";

/** A doctor's figures by the two ways (Headquarters' rows), centavos. */
export type DoctorWays = {
  dispense: { orders: number; value: number };
  referral: { orders: number; value: number; patients: number };
};

/** One order through a doctor on his master: his clinic's (dispense), a patient's he sent
 *  (referral, a guarantee letter's among them), or another Source's. */
export type DoctorOrderRow = {
  /** This CRM's order (null for Zoho's history). */
  orderId: number | null;
  code: string;
  day: string;
  way: "dispense" | "referral" | "other";
  /** The order's Source as it says it (for an order of another way). */
  source: string | null;
  /** Who bought it when not he: the patient he sent. */
  patientId: number | null;
  patient: string | null;
  /** What was bought, a free line said with it ("AnnaGet 1mg ×1 +1 free"). */
  medicines: string | null;
  value: number;
  /** Where it stands, in words, and this CRM's step ("on_hold"…; null for Zoho's). */
  step: string;
  status: OrderStatus | null;
  /** Not paid yet on it (Headquarters' reading), and whether it is invoiced. */
  pending: number;
  invoiced: boolean;
  /** Paid in advance, the money waiting for Finance's check: not "not paid". */
  withFinance: boolean;
  /** A guarantee letter's order, its agency in short ("PCSO"), and its invoice's due day. */
  letter: boolean;
  agency: string | null;
  dueOn: string | null;
  /** The HQ it came through, and who works it now. */
  hq: string | null;
  person: string | null;
};

/** A doctor's master (CustomerPage["doctor"], 29 Nov). Money is whole centavos; days are Manila's. */
export type CustomerDoctor = {
  /** The running month ("2026-11"), and the first day of the 12 months: Headquarters' 12 months to
   *  the day, as My doctors' list counts them (the chart's bars are its calendar months). */
  month: string;
  since: string;
  /** His first order with us through any HQ (null: none yet); New when it came this month and he
   *  ordered through these HQs this month (as My doctors' list says it). */
  firstOn: string | null;
  isNew: boolean;
  /** How he buys: this month's way against last month's (rx/doctor-months.ts howHeBuys). */
  buys: { now: DoctorBuyWay; before: DoctorBuyWay };
  /** The 12 months, oldest first, his clinic's and his patients' apart (rx/doctor-months.ts). */
  months: { month: string; dispense: number; referral: number; dispenseOrders: number; referralOrders: number }[];
  /** This month (the 1st to today) and the 12 months, by way: Headquarters' figures for these HQs. */
  thisMonth: DoctorWays;
  year: DoctorWays;
  /** What is not paid yet on the 12 months' orders of his two ways (Headquarters' "pending"), what is
   *  with Finance apart: `notPaid` is the agencies' (guarantee letters), the patients' and his clinic's. */
  money: { notPaid: number; agencies: number; letters: number; patients: number; clinic: number; withFinance: number };
  /** The 12 months' orders, newest first, each once. */
  orders: DoctorOrderRow[];
  /** This CRM's cancelled orders through him in the 12 months: listed apart, in no figure. */
  cancelled: { orderId: number; code: string; day: string; value: number; way: DoctorOrderRow["way"]; patient: string | null }[];
  /** Orders before the 12 months: in no figure above. */
  older: { orders: number; value: number };
  /** The 12 months by the HQ each order came through, most first. */
  hqs: { seatId: number | null; hq: string | null; person: string | null; orders: number; value: number }[];
  /** The guarantee-letter cases naming him as the doctor who sent the patient (lead.doctor_id), as My
   *  doctors' list counts his PAP patients: in the 12 months, not closed as lost, their order (once
   *  placed) on the HQs in view; with what the agency still owes on each one's invoice. `opens`: the
   *  one looking may open the case. */
  pap: {
    id: number;
    code: string | null;
    patientId: number | null;
    patient: string;
    agency: string | null;
    state: "open" | "lost";
    appliedOn: string | null;
    letterOn: string | null;
    orderId: number | null;
    orderCode: string | null;
    owed: number;
    dueOn: string | null;
    opens: boolean;
  }[];
  /** His visits and the samples given him: for those who work or read the field (null for others). */
  visits: {
    /** The one looking keeps a doctor list (an Rx CHC): sets his visits a month on it. */
    canSet: boolean;
    /** The lists holding him, the one looking's own first: visits a month (tier 1 = 4, 2 = 2, 3 = 1),
     *  the HQ and who holds it, and that person's visits closed this month. */
    lists: { seatId: number; tier: 1 | 2 | 3; visits: number; hq: string | null; personId: number | null; person: string | null; done: number; mine: boolean }[];
    /** Visits closed this month, by anyone, newest first. */
    month: { id: number; day: string; personId: number; person: string }[];
    next: { id: number; day: string; personId: number; person: string } | null;
    last: string | null;
    /** The latest visits, planned ones ahead too, newest first. */
    rows: {
      id: number;
      day: string;
      status: string;
      personId: number;
      person: string;
      objectives: string[];
      meeting: string | null;
      outcome: string | null;
      note: string | null;
      orders: { id: number; code: string }[];
    }[];
    samples: { day: string; kind: "samples" | "gifts"; medicine: string; qty: number; person: string; visitId: number | null }[];
  } | null;
};

export type MyKpisPeriod = "today" | "yesterday" | "day" | "month";

/** A MedRep's own figures for a day or this month (their Home). */
export type MyKpis = {
  period: MyKpisPeriod;
  /** The day shown (today, yesterday or the day picked). */
  day: string;
  today: string;
  /** Orders submitted in the period, and their value (cancelled ones not counted in the value). */
  submitted: number;
  submittedValue: number;
  /** Of those: waiting for Management or Finance (or held). */
  pending: number;
  /** Being packed or on the way. */
  fulfilment: number;
  completed: number;
  completedValue: number;
  cancelled: number;
  /** Customers they added in the period. */
  newCustomers: number;
  /** Those customers, the latest first (29 Nov: the Home's "Customers added" opens them). */
  added?: { id: number; name: string; kind: string; city?: string | null; on: string }[];
  todayOrders: number;
  todayValue: number;
  monthOrders: number;
  monthValue: number;
  orders: {
    id: number;
    code: string;
    customer: string;
    customerKind: CustomerKind;
    total: number;
    status: OrderStatus;
    statusLabel: string;
    at: string;
    lines: string | null;
    /** Management changed its lines before approving. */
    changed: boolean;
  }[];
  /** This month's scorecard from the scorecard engine (the seat's playbook card). */
  scorecard: {
    card: string;
    month: string;
    total: number;
    /** Points of the KPIs with something to measure (a KPI with no data is left out). */
    max: number;
    status: "strong" | "watch" | "review" | "none";
    /** IST at 60% or less: the total is capped at 40. */
    capped: boolean;
    /** The best next step (29 Nov, the designer's Home: "2 more new doctors: +6"): the measured
     *  KPI whose next band up adds the most points; a failing gate first. Null with none. */
    next?: { code: string; words: string; points: number } | null;
    kpis: {
      code: string;
      label: string;
      value: number | null;
      unit: "%" | "days" | "count";
      weight: number;
      points: number | null;
      note: string;
    }[];
  };
};

/** The rows behind My Own KPI's figures for a month (29 Nov, walk-mr1 #13: nothing on the card
 *  could be pressed), each list by the very rule of its figure on /api/kpis/me: the invoices (Orders
 *  invoiced, the sales; those others typed for them, "Others entered"; the new customers among
 *  them), the orders raised, the orders held, and what waits for approval now. Centavos. */
export type MyKpiLists = {
  month: string;
  invoices: {
    orderId: number | null;
    code: string;
    invoice: string;
    customerId: number | null;
    customer: string;
    day: string;
    /** Without VAT, as the card's sales. */
    sales: number;
    source: "crm" | "zoho";
    /** Who typed the order when not themselves ("Others entered"). */
    raisedBy: string | null;
    /** The invoice is its customer's first ("New customers"). */
    newCustomer: boolean;
  }[];
  raised: { orderId: number | null; code: string; customer: string; day: string; total: number; status: string; source: "crm" | "zoho" }[];
  held: { orderId: number; code: string; customer: string; day: string; total: number; status: string }[];
  waiting: { orderId: number; code: string; customer: string; day: string; total: number; sales: number; status: string }[];
};

/** The company's figures for Management's Home: the period's orders as a MedRep's Home counts
 *  them, what waits now, this month's sales against the targets, and who sold what. */
export type CompanyKpis = Omit<MyKpis, "orders" | "scorecard"> & {
  /** Customers MedReps added that Management hasn't checked yet. */
  toReview: number;
  /** Invoiced this month (not cancelled), and every MedRep's target for the month added up. */
  sales: number;
  target: number;
  /** Waiting for Management now, and since when (the oldest). */
  waiting: number;
  oldestWaiting: string | null;
  onHold: number;
  toPack: number;
  onTheWay: number;
  byRep: {
    id: number;
    name: string;
    channel: string | null;
    orders: number;
    value: number;
    completed: number;
  }[];
  byChannel: { channel: string; orders: number; value: number }[];
};

/** "Medicine not available": asked for by someone outside Inventory. */
export type MedicineRequestInput = {
  /** The catalogue's medicine when we list it (out of stock); empty for one we don't list. */
  medicineId?: number | null;
  name: string;
  strength?: string | null;
  qty?: number | null;
  customerId?: number | null;
  note?: string | null;
};

export type MedicineRequest = {
  id: number;
  code: string;
  medicineId: number | null;
  name: string;
  strength: string | null;
  /** How many times it was asked for, and the pieces asked for altogether. */
  times: number;
  qty: number;
  status: "open" | "ordered" | "added" | "declined";
  askedAt: string;
  lastAskedAt: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  /** Sellable pieces now, when it is a medicine we list. */
  inStock: number;
  asks: {
    id: number;
    by: string;
    customer: string | null;
    customerId: number | null;
    qty: number | null;
    note: string | null;
    at: string;
  }[];
};

export type MedicineRequests = {
  show: "open" | "answered";
  can: { answer: boolean };
  counts: { open: number; answered: number };
  rows: MedicineRequest[];
};

/** The bell: a person's latest notifications, newest first, and how many aren't read. */
export type NotificationList = {
  unread: number;
  rows: {
    id: number;
    kind: string;
    title: string;
    body: string | null;
    link: string | null;
    at: string;
    read: boolean;
  }[];
};

/** Dispatch's Home: what waits in the warehouse now, and the work done in a day or this month. */
export type DispatchKpis = {
  period: MyKpisPeriod;
  day: string;
  today: string;
  now: {
    toPack: number;
    toShip: number;
    /** Came back undelivered, still packed, to go out again. */
    cameBack: number;
    onTheWay: number;
    deliveredToday: number;
    /** To pack or to ship whose delivery day is today or past. */
    dueToday: number;
    /** Taken by this person and not gone yet. */
    mine: number;
    oldestToPack: string | null;
    oldestToShip: string | null;
    oldestOnTheWay: string | null;
  };
  work: {
    packed: number;
    shipped: number;
    delivered: number;
    cameBack: number;
    pieces: number;
    /** From reaching Dispatch to leaving, on average (minutes); null when nothing left. */
    avgMinutes: number | null;
  };
  byCourier: { courier: string; orders: number }[];
};

/** One order on Dispatch's work board, with only what the warehouse needs at its step. */
export type DispatchCard = {
  id: number;
  code: string;
  customerId: number;
  customer: string;
  customerKind: CustomerKind;
  /** Whose order it is (to call if something is wrong). */
  medrep: string;
  address: string | null;
  receiver: string | null;
  receiverPhone: string | null;
  expectedOn: string | null;
  warehouse: string | null;
  /** The note on the order ("Deliver before noon"). */
  note: string | null;
  status: OrderStatus;
  pieces: number;
  /** What to pick. */
  /** `cold`: kept cold (Inventory's cold-chain mark), packed cold. */
  items: { name: string; qty: number; packSize: number; unit: string | null; free: boolean; cold: boolean }[];
  /** What is in the box, batch by batch (once packed). */
  picks: { medicine: string; batchNo: string; expiresOn: string; qty: number }[];
  papers: PaperKind[];
  method: DeliveryMethod | null;
  courier: string | null;
  tracking: string | null;
  rider: string | null;
  shippedAt: string | null;
  stepSince: string;
  dispatchBy: string | null;
  dispatchById: number | null;
  cameBack: boolean;
  cameBackCount: number;
  cameBackReason: string | null;
  receivedBy: string | null;
  deliveredAt: string | null;
  /** The day it reached the customer, as Dispatch said it (not the moment it was marked). */
  deliveredOn: string | null;
  /** Cash the courier or rider collects on delivery (an open cash-on-delivery invoice). */
  collect: number | null;
  /** How it is paid, from its invoice: cash on delivery, paid in advance, or on terms (days or a
   *  date); what it comes to, what is still owed, paid or not, and when it falls due. */
  pay: {
    terms: "advance" | "cod" | "days";
    days: number | null;
    payBy: string | null;
    total: number;
    balance: number;
    paid: boolean;
    dueOn: string | null;
    /** A guarantee letter's: its agency's code ("pcso"; "" unnamed); null on every other. */
    letter?: string | null;
  } | null;
  /** The cash on delivery Dispatch noted: how much, who has it, the day noted. */
  cod: { amount: number; by: string; on: string } | null;
};

export type DispatchBoard = {
  today: string;
  counts: {
    toPack: number;
    toShip: number;
    road: number;
    delivered: number;
    /** Delivered over the last `doneDays` days. */
    done: number;
    held: number;
    coming: number;
  };
  toPack: DispatchCard[];
  toShip: DispatchCard[];
  road: DispatchCard[];
  /** Delivered today. */
  delivered: DispatchCard[];
  /** Delivered over the last `doneDays` days, newest first. */
  done: DispatchCard[];
  doneDays: number;
  can: { work: boolean };
};

/** An order on Finance's board: checking its payment, or making its invoice. */
export type FinanceOrderCard = {
  id: number;
  code: string;
  customerId: number;
  customer: string;
  customerKind: CustomerKind;
  medrep: string;
  total: number;
  /** What the customer pays in money (the total less the points used). */
  due: number;
  terms: PaymentTerms;
  paymentDays: number | null;
  /** The Payment Terms as agreed ("PDC 30"). */
  paymentTerm: string | null;
  creditLimit: number | null;
  /** What the customer already owes on other invoices, and how much of it is past due. */
  owed: number;
  overdue: number;
  stepSince: string;
  note: string | null;
  customerPo: string | null;
  /** The newest proof of payment on the order. */
  proofId: number | null;
  proofMime: string | null;
  /** A guarantee letter's order: one way of paying, named as the others are (29 Nov). */
  gl?: boolean;
  /** Its agency's short name ("PCSO"), when a letter's order names one. */
  agency?: string | null;
};

/** The advance payments waiting for Finance's money check (29 Nov, Aryan: "a reminder for advance
 *  money waiting for Finance's check: yes"): how many, the money, the oldest's wait in office hours
 *  (minutes), and each order, the oldest first (at most 50). Only the orders at Finance's check, the
 *  ones its Home's Needs you lists; those on hold apart (`held`). */
export type AdvanceToCheck = {
  count: number;
  amount: number;
  oldestMinutes: number;
  /** Advance payments not checked yet whose order is on hold (Finance's On hold tab): not in
   *  `count`, so the Home can say "1 more is on hold". */
  held: number;
  orders: {
    id: number;
    code: string;
    customer: string;
    amount: number;
    status: OrderStatus;
    /** When it came to Finance (Management's approval). */
    since: string;
    /** Office-hours minutes since then. */
    minutes: number;
  }[];
};

/** An open invoice to collect. */
export type FinanceCollect = {
  invoiceId: number;
  code: string;
  orderId: number;
  orderCode: string;
  customerId: number;
  customer: string;
  medrep: string;
  terms: "advance" | "cod" | "days";
  total: number;
  balance: number;
  dueOn: string;
  /** Days past its due day (0 or less: not late; 0 for what is never late on a fixed day). */
  daysLate: number;
  delivered: boolean;
  deliveryMethod: DeliveryMethod | null;
  courier: string | null;
  rider: string | null;
  lastPaidOn: string | null;
  /** A guarantee letter's: its agency's short name ("PCSO"; "" unnamed); null on every other. */
  letter?: string | null;
  /** Cash the rider collected at the door that Finance hasn't recorded yet (0 when none). */
  riderCash?: number;
};

export type FinanceBoard = {
  today: string;
  /** 1. Advance orders: the payment to check. */
  check: FinanceOrderCard[];
  /** 2. Credit and cash-on-delivery orders: the invoice to make. */
  invoice: FinanceOrderCard[];
  /** 3. Open invoices to collect, the latest past due first. */
  collect: FinanceCollect[];
  money: {
    inToday: number;
    inMonth: number;
    invoicedMonth: number;
    owed: number;
    overdue: number;
    /** Cash on delivery not delivered yet (not owed yet). */
    onDelivery: number;
    refunds: number;
    held: number;
    /** Waiting for Management: coming to Finance next. */
    coming: number;
    toCollect: number;
  };
  can: { work: boolean };
};
