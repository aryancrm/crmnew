// Presets (5 Dec 2026, phase B): ready-made permission sets a company picks when it doesn't know the
// system yet ("start a role from a preset"). Each is a selection of the catalogue (modules and kinds,
// or named permissions), written into every company as a read-only set (`preset:<code>`); a role
// uses it as it is, or a copy is made to change. They follow the catalogue: a new permission in a
// chosen module and kind joins the preset on the next start.

import type { AccessAction, AccessKind } from "./catalogue";

export type Preset = {
  code: string;
  label: string;
  description: string;
  /** Every permission of these modules, of these kinds (all kinds when left out). */
  pick: { modules: string[]; kinds?: AccessKind[] }[];
  /** Named permissions on top. */
  also?: string[];
};

const ALL_MODULES = [
  "Orders", "Returns", "Customers & doctors", "Field & calls", "Online desk", "Dispatch", "Inventory & stock", "Purchasing",
  "Finance – collections", "Finance – accounting", "HR – people", "HR – time & leave", "HR – payroll", "Org chart & areas",
  "Sales, targets & reports", "Regulatory, tenders & complaints",
];

export const PRESETS: readonly Preset[] = [
  {
    code: "read_only_company",
    label: "Read-only: whole company",
    description: "Sees every module's lists and reports; changes nothing. For owners, auditors and new partners looking around.",
    pick: [{ modules: ALL_MODULES, kinds: ["view"] }],
  },
  {
    code: "order_approver",
    label: "Order approver",
    description: "Checks and approves orders, holds and sends them back, approves returns and new customers.",
    pick: [{ modules: ["Orders", "Returns"] }, { modules: ["Customers & doctors"], kinds: ["view", "approve"] }],
  },
  {
    code: "collections_clerk",
    label: "Collections clerk",
    description: "Confirms payments, invoices orders and follows what customers owe; no approvals of refunds or credits.",
    pick: [{ modules: ["Finance – collections"], kinds: ["view", "create", "edit"] }],
  },
  {
    code: "accountant",
    label: "Accountant",
    description: "Keeps the books: journals, banking, reconciliation, BIR and reports.",
    pick: [{ modules: ["Finance – accounting"] }, { modules: ["Finance – collections", "Purchasing"], kinds: ["view"] }],
  },
  {
    code: "purchasing_clerk",
    label: "Purchasing clerk",
    description: "Raises purchase orders, records bills and receives goods; doesn't pay.",
    pick: [{ modules: ["Purchasing"], kinds: ["view", "create", "edit"] }, { modules: ["Inventory & stock"], kinds: ["view"] }],
  },
  {
    code: "stock_keeper",
    label: "Stock keeper",
    description: "Receives, moves and counts stock, traces batches, posts stock news.",
    pick: [{ modules: ["Inventory & stock"], kinds: ["view", "create", "edit", "delete"] }],
  },
  {
    code: "dispatcher",
    label: "Dispatcher",
    description: "Packs, ships and delivers orders; checks returned goods.",
    pick: [{ modules: ["Dispatch"] }, { modules: ["Returns"], kinds: ["view"] }],
  },
  {
    code: "hr_assistant",
    label: "HR assistant",
    description: "Keeps people's records, attendance and leave; no payroll.",
    pick: [{ modules: ["HR – people", "HR – time & leave"], kinds: ["view", "create", "edit"] }],
  },
  {
    code: "payroll_officer",
    label: "Payroll officer",
    description: "Works the payroll and payslips; the release stays with whoever approves pay.",
    pick: [{ modules: ["HR – payroll"], kinds: ["view", "create", "edit"] }],
  },
  {
    code: "online_agent",
    label: "Online desk agent",
    description: "Answers chats, emails and website orders and turns them into orders.",
    pick: [{ modules: ["Online desk"], kinds: ["view", "create", "edit"] }],
  },
];

export const presetSetCode = (code: string) => `preset:${code}`;

/** The permissions a preset holds, from the catalogue as it is now. */
export function presetPermissions(preset: Preset, actions: readonly AccessAction[]): string[] {
  const out = new Set<string>();
  for (const one of actions) {
    if (one.roles === null) continue;
    if (preset.pick.some((pick) => pick.modules.includes(one.module) && (!pick.kinds || pick.kinds.includes(one.kind)))) out.add(one.code);
    if (preset.also?.includes(one.code)) out.add(one.code);
  }
  return [...out];
}
