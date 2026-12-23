// What the API sends and takes: inventory. All of them are re-exported by ../types.ts.
import type { Role } from "../people/roles";
import type { QuotationStatus } from "./access";
import type { CustomerKind } from "./customers";
import type { GlAgency } from "./online";
import type { OrderStatus } from "./orders";

// ---- Inventory. Money is whole centavos; days are "YYYY-MM-DD" (Manila); times are ISO. ----

/** A price list a medicine keeps: one for each kind of buyer, and "website": what the company's
 *  websites sell it for (Aryan, 13 Dec: "every price from the CRM; a separate Website list"). */
export type BuyerType = "patient" | "hospital" | "doctor" | "distributor" | "drugstore" | "bidding" | "website";
export type Vat = "exempt" | "vat12" | "zero";
export type StockStatus = "ok" | "low" | "out";
export type NewsKind = "out" | "low" | "back" | "note";

/** A warehouse: ours (own), at a pharmacy (consignment: its customer), or not for sale (held). */
export type Warehouse = { id: number; code: string; name: string; kind?: "own" | "consignment" | "held"; customerId?: number | null };

/** What the person may do in Inventory. Everyone may look. */
export type InventoryCan = {
  stock: boolean;
  catalogue: boolean;
  price: boolean;
  purchase: boolean;
  cost: boolean;
};

export type StockNews = {
  id: number;
  medicineId: number;
  medicine: string;
  kind: NewsKind;
  message: string | null;
  by: string;
  at: string;
};

export type MedicineRow = {
  id: number;
  code: string;
  /** The code the company knows it by (GM-…); every page shows this one, the system code only
   *  when there is none (14 Dec: one medicine read GM-4524 on one page, MED-00006 on the next). */
  sku: string | null;
  name: string;
  strength: string | null;
  pack: string | null;
  /** What one piece is called (tablet, vial) and how many a pack holds. */
  unit: string | null;
  packSize: number;
  rx: boolean;
  reorderLevel: number;
  /** Sellable pieces (batches not expired) per warehouse id. */
  stock: Record<number, number>;
  /** Sellable pieces in all warehouses. */
  total: number;
  /** Of them, promised to placed orders not packed yet (and on how many orders). */
  promised: number;
  promisedOrders: number;
  /** Sellable and not promised: what a new order can still have. */
  free: number;
  /** At pharmacies (consignment): still ours, never physically available. */
  consigned?: number;
  /** Pieces in expired batches still on the shelf. */
  expired: number;
  /** Of them, per warehouse id (only the warehouses holding some). */
  expiredAt: Record<number, number>;
  coming: { qty: number; on: string } | null;
  nearestExpiry: string | null;
  /** A sellable batch expires within 90 days. */
  expiringSoon: boolean;
  status: StockStatus;
};

export type InventoryList = {
  can: InventoryCan;
  today: string;
  warehouses: Warehouse[];
  summary: { medicines: number; out: number; low: number; expiring: number };
  medicines: MedicineRow[];
  news: StockNews[];
};

/** One medicine with everything known about it, for the "All medicines" list. */
export type CatalogueRow = MedicineInput & {
  id: number;
  code: string;
  packSize: number;
  /** The price of ONE piece, per kind of buyer. */
  prices: Partial<Record<BuyerType, number>>;
  /** The price of a whole pack where one was set; otherwise a pack is its pieces added up. */
  packPrices: Partial<Record<BuyerType, number>>;
  /** The SRP (suggested retail price), one piece and a pack: the same for every Division. */
  srp: number | null;
  srpPack: number | null;
  /** The promo running today, if any. */
  promo: { name: string; amount: number; endsOn: string } | null;
  /** The offers running today (Buy X Take Y, a special price), each for a kind of buyer or all. */
  offers: CatalogueOffer[];
  /** Sellable pieces in all warehouses. */
  total: number;
  /** Of it, promised to placed orders not packed yet; and what is still free to sell. */
  promised: number;
  free: number;
  status: StockStatus;
  /** Average landed cost of what is on the shelf (centavos). Null when not known or not yours to see. */
  cost: number | null;
};

/** An offer on a medicine (the hub's Buy 1 Take 1, the Christmas offers file). */
export type CatalogueOffer = {
  id: number;
  /** The customer kind it is for; null: every buyer; "website": orders from a website, only. */
  buyerKind: CustomerKind | "website" | null;
  buy: number;
  take: number;
  /** Centavos per piece bought while it runs; null: the buyer's own price. */
  price: number | null;
  name: string;
  /** None: it runs until someone ends it. */
  endsOn: string | null;
  /** Finance's promo kinds (12 Dec): Buy X Take Y, a special price, % off, ₱ off each piece. */
  kind: "free_goods" | "special_price" | "percent" | "amount_off";
  /** Hundredths of a percent off (1000 = 10%), for "percent". */
  percentBp: number | null;
  /** Centavos off each piece, for "amount_off". */
  amountOff: number | null;
  /** The Divisions it is for; none: every Division. */
  divisions: string[];
};

/** Medicines sold together at one price for the set (Finance's bundles, 12 Dec), for its Divisions. */
export type CatalogueBundle = {
  id: number;
  name: string;
  /** Centavos for one set. */
  price: number;
  divisions: string[];
  endsOn: string | null;
  items: { medicineId: number; qty: number }[];
};

/** Finance's Promos & bundles page: every promo and bundle running, coming, or ended in 90 days. */
export type PromoBoard = {
  can: { edit: boolean };
  today: string;
  divisions: string[];
  promos: (MedicineOffer & { medicineId: number; medicine: string })[];
  bundles: (Omit<CatalogueBundle, "items"> & { startsOn: string; note: string | null; state: "now" | "later" | "ended"; by: string; items: { medicineId: number; qty: number; medicine: string }[] })[];
};

export type MedicineOffer = CatalogueOffer & {
  buyerLabel: string;
  note: string | null;
  startsOn: string;
  state: "now" | "later" | "ended";
  by: string;
};

export type OfferInput = {
  kind?: "free_goods" | "special_price" | "percent" | "amount_off";
  percentBp?: number | null;
  amountOff?: number | null;
  divisions?: string[];
  buyerKind: CustomerKind | "website" | null;
  buy: number;
  take: number;
  price: number | null;
  name?: string | null;
  note?: string | null;
  startsOn: string;
  endsOn?: string | null;
};

export type Catalogue = {
  can: InventoryCan;
  today: string;
  buyerTypes: { key: BuyerType; label: string }[];
  categories: string[];
  rows: CatalogueRow[];
  /** The bundles running today (each for its Divisions). */
  bundles: CatalogueBundle[];
};

export type MedicineInput = {
  name: string;
  /** The company's own item code, like GM-4524. */
  sku?: string | null;
  /** The molecule. */
  generic?: string | null;
  strength?: string | null;
  form?: string | null;
  /** What the pack is called: "Box of 30". */
  pack?: string | null;
  /** What ONE piece is called: tablet, capsule, vial. Stock, costs and prices are per piece. */
  unit?: string | null;
  /** Pieces in a pack. 1 when it is sold only whole (a vial). */
  packSize?: number;
  category?: string | null;
  manufacturer?: string | null;
  /** Which of our brands it is sold under. */
  brand?: string | null;
  rx: boolean;
  vat: Vat;
  reorderLevel: number;
  /** Kept cold from the shelf to the customer (the list's "[COLD CHAIN]"): Dispatch packs it cold. */
  coldChain?: boolean;
  /** A cold-chain box (a styro box): kept in stock, priced by Management on each order. */
  coldBox?: boolean;
  /** Never given as a sample (antimicrobials and the like); gifts may still be any item. */
  noSamples?: boolean;
};

export type MedicineDetail = {
  can: InventoryCan;
  today: string;
  warehouses: Warehouse[];
  buyerTypes: { key: BuyerType; label: string }[];
  medicine: MedicineInput & { id: number; code: string; active: boolean; packSize: number; addedOn?: string | null; addedBy?: string | null };
  /** The low-stock level that counts (1 Dec): the one typed (medicine.reorderLevel), else worked out
   *  from its sales, 45 days of the last 90 days' deliveries; 0 when neither. */
  levelNow?: number;
  status: StockStatus;
  total: number;
  /** On placed orders not packed yet, and what is left free to sell (never under zero). */
  promised: number;
  promisedOrders: number;
  /** The orders holding it, oldest first (only for the desks that see every order). */
  promisedTo: { id: number; code: string; customer: string; qty: number; status: OrderStatus; placedOn: string }[];
  /** Pieces on quotations customers still hold or have accepted, with no sales order yet: not
   *  held. Which quotations only for the desks that see every order. */
  quoted?: {
    qty: number;
    quotations: number;
    list: { id: number; code: string; customer: string; qty: number; validUntil: string; status: QuotationStatus }[];
  };
  free: number;
  /** At pharmacies (consignment): still ours, not physically available; each pharmacy's pieces. */
  consigned?: number;
  atPharmacies?: { warehouseId: number; name: string; customerId: number | null; qty: number }[];
  /** Its FDA registration (CPR) as Regulatory keeps it (19 Dec: the registrations were read
   *  nowhere else): the latest one tied to this medicine, with how it stands today. */
  registration?: {
    id: number;
    number: string | null;
    status: string;
    validUntil: string | null;
    daysLeft: number | null;
    flag: "expired" | "urgent" | "soon" | null;
  } | null;
  expired: number;
  batches: {
    batchId: number;
    batchNo: string;
    expiresOn: string;
    warehouseId: number;
    qty: number;
    state: "ok" | "soon" | "expired";
    /** What one piece of this batch cost to land (centavos). Null when not known or not yours to see. */
    unitCost: number | null;
    /** When it first came on the shelf, and who put it there (16 Dec). */
    receivedOn?: string | null;
    receivedBy?: string | null;
  }[];
  /** Landed cost of what is on the shelf, per piece (centavos). Null for those who don't see costs. */
  cost: { min: number; max: number; average: number } | null;
  prices: Partial<Record<BuyerType, number>>;
  packPrices: Partial<Record<BuyerType, number>>;
  promos: {
    id: number;
    name: string;
    amount: number;
    startsOn: string;
    endsOn: string;
    state: "now" | "later" | "ended";
  }[];
  /** Its offers: running, coming and ended lately. */
  offers: MedicineOffer[];
  coming: ComingRow[];
  moves: {
    id: number;
    at: string;
    kind: string;
    qty: number;
    batchNo: string;
    warehouse: string;
    ref: string | null;
    note: string | null;
    by: string;
  }[];
  priceChanges: {
    id: number;
    at: string;
    what: string;
    old: number | null;
    new: number | null;
    by: string;
  }[];
  news: StockNews[];
  /** PCSO's quotations 2 and 3: the other vendors' price for one piece (empty: not set). */
  canvass: CanvassPrice[];
};

/** Where a guarantee letter's money stands (Aryan, 26 Nov): the medicine not delivered yet; the
 *  claim to send; waiting for the agency; the agency paid short (the patient's rest, or let go);
 *  nothing owed. "approve": not billed yet, waiting for Management's approval, owing nothing
 *  till then (29 Nov). */
export type GlStage = "approve" | "deliver" | "claim" | "agency" | "short" | "done";

/** The PAP person's mark that money came in, for Finance to confirm against the bank. */
export type GlMark = {
  id: number;
  payer: "agency" | "patient";
  amount: number;
  paidOn: string;
  reference: string | null;
  note: string | null;
  proofId: number | null;
  by: string;
  at: string;
  state: "waiting" | "confirmed" | "refused";
  reason: string | null;
  decidedBy: string | null;
};

/** One guarantee letter's order and its money. Centavos. */
export type GlMoneyRow = {
  orderId: number;
  orderCode: string;
  status: OrderStatus;
  patient: string;
  /** Whose sale it is (the seller it came from). */
  seller: string | null;
  leadId: number | null;
  caseCode: string | null;
  agency: GlAgency | null;
  letterNo: string | null;
  letterAmount: number | null;
  /** The PAP person who works it. */
  papBy: string | null;
  invoiceId: number | null;
  invoiceCode: string | null;
  total: number;
  owed: number;
  deliveredOn: string | null;
  claimSentOn: string | null;
  claimRef: string | null;
  /** Days since the claim went (else since the delivery), while the agency hasn't paid. */
  waitingDays: number | null;
  agencyPaid: number;
  patientPaid: number;
  letGo: number;
  stage: GlStage;
  /** Marks waiting for Finance, and those refused in the last month (with why). */
  marks: GlMark[];
};

export type GlMoneyList = {
  rows: GlMoneyRow[];
  counts: Record<GlStage | "confirm", number>;
  can: { confirm: boolean; mark: boolean };
};

export type GlMarkInput = {
  payer: "agency" | "patient";
  amount: number;
  paidOn: string;
  reference?: string | null;
  note?: string | null;
  proofId?: number | null;
};

/** A case's own steps the customer hears of by email (Aryan, 26 Nov, as the old CRM). */
export type CaseMailEvent = "enquiry" | "quotation" | "gl_received" | "gl_verified";
/** Automatic emails on a case: off until the Admin switches them on, then each step its own. */

/** The company's security policy (PLAN 45): the Admin's, each company its own. */
export type SecurityPolicy = {
  minLength: number;
  needsMix: boolean;
  maxTries: number;
  lockMinutes: number;
  sessionDays: number;
  dayEndRoles: Role[];
  twoStepRoles: Role[];
  idleMinutes: number;
};
export type CaseMailSettings = { enabled: boolean; events: Record<CaseMailEvent, boolean> };

/** Another vendor's price for one piece of a medicine, for PCSO's quotation 2 or 3. Centavos. */
export type CanvassPrice = { slot: 2 | 3; vendor: string; amount: number };

/** One of PCSO's other quotations, filled from the medicines' canvass prices: the vendor, its total
 *  and its lines (each medicine at that vendor's price). Centavos. */
export type CanvassQuote = {
  vendor: string;
  amount: number;
  lines: { medicine: string; qty: number; price: number; total: number }[];
};

/** Stock on an open purchase, on its way. */
export type ComingRow = {
  purchaseId: number;
  code: string;
  /** Where the order opens: the purchase order in Purchases (Zoho's and those made here). */
  to: string;
  qty: number;
  warehouse: string;
  expectedOn: string;
  supplier: string;
  late: boolean;
};
