// What the API sends and takes: buying. All of them are re-exported by ../types.ts.
import type { InventoryCan, Warehouse } from "./inventory";

// ---- Buying. Foreign prices are in the supplier's currency; everything else is centavos. ----

export type CostKind = "freight" | "packaging" | "customs" | "insurance" | "transport" | "other";
export type PurchaseState = "ordered" | "received" | "cancelled";

export type Supplier = {
  id: number;
  name: string;
  country: string | null;
  currency: string;
  contact: string | null;
  active: boolean;
};

export type PurchaseRow = {
  id: number;
  code: string;
  supplier: string;
  country: string | null;
  state: PurchaseState;
  orderedOn: string;
  expectedOn: string;
  late: boolean;
  /** "Anastrozole 1 mg × 200, …" */
  lines: string;
  /** Goods plus every other cost, in centavos. */
  total: number;
};

export type PurchaseList = { can: InventoryCan; today: string; rows: PurchaseRow[] };

/** What the purchase form needs to offer. */
export type PurchaseChoices = {
  suppliers: Supplier[];
  warehouses: Warehouse[];
  medicines: {
    id: number;
    name: string;
    strength: string | null;
    pack: string | null;
    unit: string | null;
    packSize: number;
  }[];
};

export type PurchaseInput = {
  supplierId: number;
  warehouseId: number;
  orderedOn: string;
  expectedOn: string;
  currency: string;
  /** Pesos for one unit of the currency. */
  fxRate: number;
  supplierRef?: string | null;
  note?: string | null;
  lines: { medicineId: number; qty: number; unitCost: number }[];
  costs: { kind: CostKind; amount: number; note?: string | null }[];
};

export type PurchaseDetail = {
  can: InventoryCan;
  today: string;
  choices: PurchaseChoices;
  purchase: {
    id: number;
    code: string;
    state: PurchaseState;
    supplierId: number;
    supplier: string;
    country: string | null;
    warehouseId: number;
    warehouse: string;
    orderedOn: string;
    expectedOn: string;
    late: boolean;
    currency: string;
    fxRate: number;
    supplierRef: string | null;
    note: string | null;
    goodsTotal: number;
    extrasTotal: number;
    createdBy: string;
    receivedBy: string | null;
    receivedAt: string | null;
  };
  lines: {
    id: number;
    medicineId: number;
    medicine: string;
    qty: number;
    unitCost: number;
    receivedQty: number | null;
    batchNo: string | null;
    expiresOn: string | null;
    goods: number;
    extras: number;
    landedUnit: number;
  }[];
  costs: { kind: CostKind; amount: number; note: string | null }[];
};

/**
 * Every refusal has this shape. `field` names the input that is wrong, when one is; `fields`
 * names every wrong input with its message when a form has several.
 */
export type ApiError = {
  error: { code: string; message: string; field?: string; fields?: Record<string, string> };
};
