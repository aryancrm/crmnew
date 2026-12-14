// What the API sends and takes: returns. All of them are re-exported by ../types.ts.
// ---------------------------------------------------------------- returns

export type ReturnReason = "expired" | "damaged" | "wrong_item" | "not_needed" | "other";
/** What Dispatch found of a line (or `kept`: the customer kept it, credited without coming back). */
export type ReturnOutcome = "restocked" | "damaged" | "missing" | "kept";
/** Where the goods are (the hub's question): it decides the return's road. */
export type ReturnGoods = "coming_back" | "customer_keeps" | "not_shipped";
export type ReturnInput = {
  reason: ReturnReason;
  /** Coming back (Dispatch checks them) unless said otherwise. */
  goods?: ReturnGoods;
  note?: string | null;
  /** What comes back; not asked for "not shipped yet" (the whole order is cancelled). */
  lines: { orderItemId: number; qty: number }[];
};
/** Goods that came back after delivery, and what happened to them. */
export type ReturnRow = {
  id: number;
  code: string;
  orderId: number;
  orderCode: string;
  customer: string;
  medrep: string;
  status: "requested" | "approved" | "checked" | "received" | "rejected" | "cancelled";
  statusLabel: string;
  goods: ReturnGoods;
  goodsLabel: string;
  reason: ReturnReason;
  reasonLabel: string;
  note: string | null;
  requestedBy: string;
  requestedById: number;
  requestedAt: string;
  decidedBy: string | null;
  decidedNote: string | null;
  decidedAt: string | null;
  receivedBy: string | null;
  receivedAt: string | null;
  /** Who credited the bill (Management, after the goods were checked or on approving), when. */
  creditedBy: string | null;
  creditedAt: string | null;
  /** What was taken off the bill (checked: what will be, if Management credits it). */
  credit: number;
  lines: {
    id: number;
    medicine: string;
    qty: number;
    unitPrice: number;
    outcome: ReturnOutcome | null;
  }[];
  /** credit: Management credits the bill after Dispatch checked the goods (or doesn't). */
  can: { decide: boolean; receive: boolean; credit: boolean; cancel: boolean };
};
export type ReturnList = {
  rows: ReturnRow[];
  counts: Partial<Record<ReturnRow["status"], number>>;
};
/** An order's returns, what of it can still come back, and whether this person may ask. */
export type OrderReturns = {
  returns: ReturnRow[];
  left: {
    orderItemId: number;
    medicineId: number;
    medicine: string;
    qty: number;
    left: number;
    unitPrice: number;
    free: boolean;
  }[];
  /** ask: this person may ask for a return; goods: where the goods may be on this order now. */
  can: { ask: boolean; goods: ReturnGoods[] };
};
