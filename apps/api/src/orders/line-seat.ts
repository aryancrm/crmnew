// The order line's steps belong to the people seated at each desk. A role given on top of a seat
// opens a desk's pages, never its place on the line (7 Dec, the review). Said the same way wherever
// a step is pressed: on the order's page, and on Finance's and Dispatch's own boards, where it
// read "is Ready for invoice now, so that can't be done. Reload it." (the audit of 22 Dec 2026, H5).

import { extraRolesOf, scopedRolesOf } from "../access/rules";
import { Refusal } from "../http";
import type { Me, OrderAction, OrderStatus } from "../types";
import { orderActions } from "./rules";

/** The steps of the order line and the desk whose seats do each, at the status it is done at
 *  (orders/rules.ts orderActions decides; this only names the desk for the refusal's words). */
export const LINE_STEP: Partial<Record<OrderAction, { desk: string; at: OrderStatus }>> = {
  approve: { desk: "Management", at: "pending_approval" },
  send_back: { desk: "Management", at: "pending_approval" },
  confirm_payment: { desk: "Finance", at: "finance_check" },
  make_invoice: { desk: "Finance", at: "ready_for_invoice" },
  pack: { desk: "Dispatch", at: "ready_for_dispatch" },
  unpack: { desk: "Dispatch", at: "packing" },
  ship: { desk: "Dispatch", at: "packing" },
  deliver: { desk: "Dispatch", at: "shipped" },
  failed: { desk: "Dispatch", at: "shipped" },
};

/** The refusal for someone whose own seat never does this step, whatever the order's status;
 *  null when it is only "not now". */
export function notSeated(me: Me, order: Parameters<typeof orderActions>[1], action: OrderAction): Refusal | null {
  const step = LINE_STEP[action];
  if (!step || orderActions(me, order)[action] || orderActions(me, { ...order, status: step.at })[action]) return null;
  const onTop = extraRolesOf(me.id).size || scopedRolesOf(me.id).size;
  // Anyone else is told whose step it is too, never "reload it" (the audit of 22 Dec 2026, L5).
  return new Refusal(
    403,
    "forbidden",
    `Only the people seated at ${step.desk} do this step on an order.${onTop ? ` A role given on top of your seat opens ${step.desk}'s pages to look, not its place on the order line.` : ""}`,
  );
}
