// What the API sends and takes: dispatch. All of them are re-exported by ../types.ts.
import type { DeliveryMethod, OrderStatus } from "./orders";

// ---------------------------------------------------------------- dispatch

export type OrderPick = {
  id: number;
  itemId: number;
  medicine: string;
  batchId: number;
  batchNo: string;
  expiresOn: string;
  warehouse: string;
  qty: number;
  packSize: number;
};

/** What Dispatch picks for each line of an order: the batches on the shelf of the warehouse it
 *  ships from, nearest expiry first, and the first-expiry-first suggestion. */
export type PackPlan = {
  orderId: number;
  code: string;
  warehouseId: number;
  warehouse: string;
  today: string;
  lines: {
    itemId: number;
    medicineId: number;
    medicine: string;
    qty: number;
    packSize: number;
    /** The free pieces' line (its paid line is the same medicine): named "free" in the Pack window. */
    free: boolean;
    batches: { batchId: number; batchNo: string; expiresOn: string; onShelf: number }[];
    suggested: { batchId: number; qty: number }[];
    /** Pieces the warehouse can't give, even taking every batch. */
    short: number;
  }[];
};

export type PackInput = { picks?: { itemId: number; batchId: number; qty: number }[] };
export type ShipInput = {
  method: "courier" | "rider";
  courier?: string | null;
  tracking?: string | null;
  /** No tracking number yet: why (the hub's "not ready yet" choices, or the person's own words). */
  trackingWait?: string | null;
  rider?: string | null;
  /** The parcel's printed address slip checked against the order's (the hub's Confirm for
   *  delivery): nothing goes out unchecked. */
  addressChecked?: boolean;
  note?: string | null;
  /** Where it goes, as the Ship window has it (filled from the order, else the customer's last
   *  address on file; Dispatch may change it): saved on the order when changed, with a timeline line. */
  address?: string | null;
};

/** The delivery address the Ship window starts from (29 Nov): the order's own, else the customer's
 *  last address on file (an earlier order's delivery address, else their own address). */
export type ShipAddress = {
  /** The order's own delivery address (null when it has none). */
  onOrder: string | null;
  /** What the window is filled with. */
  address: string | null;
  from: "order" | "last_order" | "customer" | null;
};
export type DeliverInput = {
  receivedBy: string;
  deliveredOn: string;
  note?: string | null;
  /** Cash on delivery: what the rider or courier collected and who has it (Finance records the
   *  payment once it is in the bank). */
  cod?: CodCashInput | null;
};

/** The cash a cash-on-delivery order's rider or courier collected, as Dispatch hands it over. */
export type CodCashInput = { amount: number; by: string; note?: string | null };

export type ShipmentTab = "road" | "delivered" | "all";

export type ShipmentRow = {
  id: number;
  code: string;
  customerId: number;
  customer: string;
  city: string | null;
  medrep: string;
  status: OrderStatus;
  statusLabel: string;
  deliveryMethod: DeliveryMethod | null;
  courier: string | null;
  tracking: string | null;
  /** No tracking number yet: why. */
  trackingWait: string | null;
  rider: string | null;
  shippedAt: string | null;
  deliveredOn: string | null;
  receivedBy: string | null;
  total: number;
};

export type ShipmentList = {
  tab: ShipmentTab;
  counts: Record<ShipmentTab, number>;
  rows: ShipmentRow[];
  total: number;
  page: number;
  pageSize: number;
};
