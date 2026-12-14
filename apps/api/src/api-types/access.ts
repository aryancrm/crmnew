// What the API sends and takes: access. All of them are re-exported by ../types.ts.
import type { CustomerKind } from "./customers";
import type { Vat } from "./inventory";
import type { OrderItemInput, OrderStatus } from "./orders";
import type { CompanyInfo, DocLine } from "./settings";

// ---- Roles & permissions (access/, 5 Dec 2026) ----

export type AccessKindName = "view" | "create" | "edit" | "delete" | "approve";

// ---- Access administration (access/admin.ts, phase B, 5 Dec 2026) ----

export type AccessSetRow = {
  id: number;
  code: string;
  label: string;
  description: string | null;
  /** Shipped with the system (a role's own set, or a preset). */
  system: boolean;
  preset: boolean;
  /** The role this set belongs to ("role:finance" → finance), else null. */
  ownRole: string | null;
  /** The roles using it. */
  roles: { code: string; label: string }[];
  permissions: number;
};

export type AccessRoleRow = {
  code: string;
  label: string;
  description: string | null;
  system: boolean;
  adminOnly: boolean;
  sets: { id: number; code: string; label: string; preset: boolean; own: boolean }[];
  /** People holding it: from their seat, and given on top. */
  people: { seat: number; given: number };
  permissions: number;
};

export type AccessRoles = {
  roles: AccessRoleRow[];
  sets: AccessSetRow[];
  can: { change: boolean };
};

export type AccessSetDetail = {
  set: AccessSetRow;
  modules: string[];
  permissions: { code: string; label: string; module: string; kind: AccessKindName; fixed: boolean }[];
  /** What the set holds now. */
  items: string[];
  /** Permissions this set must keep (the Admin's sign-in security). */
  locked: string[];
  /** Presets are read-only (copy one to change it). */
  editable: boolean;
};

export type AccessGrant = {
  id: number;
  role: string;
  label: string;
  scope: string;
  reason: string | null;
  grantedAt: string;
  grantedBy: string | null;
};

export type AccessPeople = {
  people: {
    personId: number;
    name: string;
    email: string | null;
    active: boolean;
    seatRole: string;
    seatRoleLabel: string;
    title: string | null;
    given: AccessGrant[];
  }[];
  roles: { code: string; label: string; system: boolean }[];
  can: { change: boolean };
};

export type AccessExplain = {
  person: { id: number; name: string };
  permission: { code: string; label: string; module: string };
  allowed: boolean;
  /** Plain sentences: which role and set give it, or why not. */
  reasons: string[];
};

// ---- Access governance (access/governance.ts, phase D, 5 Dec 2026) ----

export type AccessGroup = {
  id: number;
  code: string;
  label: string;
  description: string | null;
  members: { personId: number; name: string; email: string | null }[];
  roles: { id: number; role: string; label: string; scope: string; reason: string | null }[];
};
export type AccessGroups = { groups: AccessGroup[]; can: { change: boolean } };

export type AccessPolicyRow = {
  id: number;
  label: string;
  /** What it refuses: one permission, or a whole module. */
  what: string;
  /** To whom: a role, a group, or everyone. */
  who: string;
  condition: "always" | "outside_hours" | "weekend";
  active: boolean;
};
export type AccessPolicies = {
  policies: AccessPolicyRow[];
  /** Role pairs one person may not hold together (separation of duties). */
  conflicts: { roleA: string; labelA: string; roleB: string; labelB: string; reason: string; holders: string[] }[];
  roles: { code: string; label: string }[];
  groups: { id: number; label: string }[];
  modules: string[];
  can: { change: boolean };
};

export type AccessReviewRow = { id: number; title: string; startedAt: string; startedBy: string | null; closedAt: string | null; items: number; decided: number };
export type AccessReviewDetail = {
  review: AccessReviewRow;
  items: {
    id: number;
    /** Whose: a person, or a group. */
    who: string;
    role: string;
    scope: string;
    reason: string | null;
    grantedAt: string;
    decision: "keep" | "remove" | null;
    decidedBy: string | null;
    note: string | null;
  }[];
  can: { change: boolean };
};

/** What removing a role, a set or a group touches (access/remove.ts): shown before it is done. */
export type AccessImpact = {
  kind: "role" | "set" | "group";
  label: string;
  /** Always kept: the Admin's or CEO's role, a system set or a role's own set. */
  system: boolean;
  /** One of the 13 roles the system ships with (goes only when no seat does its work). */
  builtIn: boolean;
  /** Active seats, filled or empty, that do this role's work. */
  seats: number;
  retired: boolean;
  /** People whose seat gives them this role (a system role only). */
  seatHolders: number;
  /** A role's holders (each grant), or a group's members (grantId 0, no scope). */
  holders: { grantId: number; personId: number; name: string; scope: string }[];
  /** Groups holding the role. */
  groups: { id: number; label: string; members: number }[];
  /** Policies naming it, switched on. */
  policies: { id: number; label: string }[];
  /** Roles it is kept apart from (separation of duties). */
  pairs: string[];
  /** A set's roles using it; a group's roles. */
  roles: { code: string; label: string }[];
};

/** The Admin's recycle bin (access/recycle-bin.ts): what waits to be restored or deleted for good. */
export type RecycleBin = {
  items: {
    id: number;
    kind: "role" | "set" | "group" | "policy" | "pair";
    kindLabel: string;
    label: string;
    removedAt: string;
    removedBy: string | null;
    /** What restoring it does, in a line. */
    note: string;
  }[];
};
export type RecycleBinResult = { done: number; failed: { id: number; label: string; message: string }[] };

// A business's quotation (docs/PLAN.md 38, Aryan 7 Dec 2026): what a hospital, drugstore or
// distributor asked for, our rates, each version kept, their answer, their purchase order, and the
// sales order it becomes.
export type QuotationStatus = "draft" | "sent" | "revise" | "accepted" | "ordered" | "refused" | "cancelled";
/** How a quotation went to the customer. */
export type QuotationVia = "email" | "viber" | "whatsapp" | "messenger" | "sms" | "printed" | "by_hand";
export type QuotationAnswer = "accepted" | "asked" | "refused";

export type QuotationLine = {
  medicineId: number;
  name: string;
  qty: number;
  priceKind: string;
  /** The list price of one piece the day it was written, and ours (centavos, VAT inside). */
  listPrice: number;
  unitPrice: number;
  reason: string | null;
  free: boolean;
  vat: Vat;
};

/** What the seller types: the order form's own lines, with how long the rates hold. */
export type QuotationInput = {
  customerId: number;
  items: OrderItemInput[];
  validUntil: string;
  paymentTerm?: string | null;
  deliveryAddress?: string | null;
  note?: string | null;
  /** What the customer asked for, in their words, and their own reference for it. */
  asked?: string | null;
  theirRef?: string | null;
};

export type QuotationRow = {
  id: number;
  code: string;
  customerId: number;
  customer: string;
  customerKind: CustomerKind;
  sellerId: number;
  seller: string;
  status: QuotationStatus;
  /** "With the customer", "Expired", "Accepted"…: the status, in words. */
  statusLabel: string;
  /** Sent, no answer yet, and its last day has passed. */
  expired: boolean;
  version: number;
  total: number;
  validUntil: string;
  /** "VancoGet 1g × 500, MeroGet 1g × 200". */
  medicines: string;
  /** A rate under the list price on it. */
  belowList: boolean;
  customerPo: string | null;
  orderId: number | null;
  orderCode: string | null;
  updatedAt: string;
  /** Whose move it is, in one line. */
  next: string;
};

export type QuotationTab = "all" | "todo" | "draft" | "sent" | "revise" | "accepted" | "ordered" | "closed";

export type QuotationList = {
  tab: QuotationTab;
  tabs: { key: QuotationTab; label: string; count: number }[];
  rows: QuotationRow[];
  can: { make: boolean };
};

export type QuotationVersion = {
  n: number;
  lines: QuotationLine[];
  total: number;
  /** What the same pieces cost at the list price. */
  listTotal: number;
  validUntil: string;
  paymentTerm: string | null;
  deliveryAddress: string | null;
  note: string | null;
  madeBy: string;
  madeAt: string;
  sentAt: string | null;
  sentVia: QuotationVia | null;
  sentBy: string | null;
  answer: QuotationAnswer | null;
  answerNote: string | null;
  answeredAt: string | null;
  answeredBy: string | null;
};

export type QuotationFile = {
  id: number;
  kind: "request" | "po";
  name: string;
  mime: string;
  size: number;
  by: string;
  at: string;
};

export type QuotationDetail = {
  quotation: QuotationRow & {
    customerCode: string | null;
    customerCity: string | null;
    asked: string | null;
    theirRef: string | null;
    closedReason: string | null;
    createdAt: string;
  };
  /** Every version, the newest first. */
  versions: QuotationVersion[];
  /** The newest version's medicines against the shelf: free to sell now, and how many short. */
  stock: { medicineId: number; free: number; short: number }[];
  files: QuotationFile[];
  events: { at: string; by: string | null; message: string }[];
  /** The sales order it became. */
  order: { id: number; code: string; status: OrderStatus; statusLabel: string; same: boolean } | null;
  can: {
    edit: boolean;
    send: boolean;
    answer: boolean;
    revise: boolean;
    cancel: boolean;
    /** Make the sales order from it. */
    order: boolean;
    files: boolean;
  };
};

/** A quotation as it is printed for the customer. */
export type QuotationDoc = {
  quotation: {
    id: number;
    code: string;
    version: number;
    ribbon: string;
    date: string;
    validUntil: string;
    customer: string;
    billTo: string[];
    terms: string | null;
    theirRef: string | null;
    salesperson: string;
    notes: string[];
    total: number;
    listTotal: number;
  };
  company: CompanyInfo;
  items: DocLine[];
  tax: { vat: number; vatLines: boolean; exempt: boolean; zeroRated: boolean };
};

/** An order made from a quotation: shown on the order, with whether its lines are the same. */
export type OrderQuotation = { id: number; code: string; version: number; same: boolean; customerPo: string | null };

// ---- App access (PLAN 45): apps the Admin gives on top of a person's own (auth/app-access.ts).

export type AppGrantRow = {
  id: number;
  app: string;
  appLabel: string;
  to: { kind: "role" | "group" | "person"; id: string; label: string };
  grantedBy: string | null;
  grantedAt: string;
};

export type AppAccess = {
  grants: AppGrantRow[];
  apps: { key: string; label: string; roles: string[]; team: boolean }[];
  can: { change: boolean };
};
