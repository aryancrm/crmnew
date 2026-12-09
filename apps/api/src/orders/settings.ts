// An order follows the Orders app's settings (PLAN 45): its Source is one of the Admin's list, the
// fields the Admin asks are filled, and no validation rule refuses it. The order form shows the
// same before it is sent (app-settings/model.ts, readRules), so the server only repeats it.

import { sql } from "drizzle-orm";
import type { Facts } from "../app-settings/model";
import { enforceAppRules, inList } from "../app-settings/service";
import { rows } from "../db/index";
import { Refusal } from "../http";
import type { Runner } from "../inventory/service";
import type { OrderInput } from "../types";

/** What an order says, as the Orders settings' fields name it. */
export function orderFacts(input: OrderInput, customerKind: string | null): Facts {
  return {
    customerKind,
    orderType: input.type ?? null,
    division: input.division ?? null,
    subDivision: input.subDivision ?? null,
    source: input.source ?? null,
    paymentTerm: input.paymentTerm ?? null,
    deliveryAddress: input.deliveryAddress ?? null,
    receiver: input.receiver ?? null,
    receiverPhone: input.receiverPhone ?? null,
    note: input.note ?? null,
    expectedOn: input.expectedOn || null,
    customerPo: input.customerPo ?? null,
    doctor: Boolean(input.doctorId),
    patientName: input.patientName ?? null,
    // A guarantee letter's programme is the order's Source (19 Nov, evening).
    program: input.type === "gl" ? (input.source ?? null) : null,
    glNumber: input.glNumber ?? null,
    glAmount: input.glAmount == null ? null : input.glAmount / 100,
    nextRefill: input.nextRefill?.on ?? null,
  };
}

/** Refuses an order that doesn't follow the settings. A revised order may keep the Source it had,
 *  even one the Admin has since put out of use. */
export async function followOrderSettings(db: Runner, input: OrderInput, orderId?: number): Promise<void> {
  const source = input.source?.trim();
  if (source && !(await inList(db, "orders", "source", source))) {
    const [kept] = orderId
      ? await rows<{ n: number }>(db, sql`select count(*)::int as n from sales_order where id = ${orderId} and source = ${source}`)
      : [];
    if (!kept?.n) throw new Refusal(400, "invalid", "Pick where the order came from, from the list.", "source");
  }
  const [customer] = await rows<{ kind: string }>(db, sql`select kind from customer where id = ${input.customerId}`);
  await enforceAppRules(db, "orders", orderFacts(input, customer?.kind ?? null));
}
