// The customer behind a case, as the old CRM's "This customer's orders" bar shows them: every
// order and every other enquiry on the same mobile number (or the same customer on file),
// newest first, with where each stands. The number is who they are; names are never matched.
//
// The full check (29 Nov, I3 #6): before the case's order is placed, the patient the number finds
// (as the order will: patientOf, online/service.ts) is the case's customer too, so a returning
// patient's earlier orders show, whoever sold them (ENQ-00026 on a number with 4 orders through a
// MedRep said "0 orders" until its own was placed). Each line says its medicine with its strength.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { letGoOf } from "../finance/dues";
import { iso } from "../inventory/service";
import { STATUS_LABEL } from "../orders/rules";
import { mayReadOrder } from "../orders/service";
import type { CaseHistory, Me, OrderStatus } from "../types";

const LIMIT = 50;

export async function caseHistory(
  db: Database,
  lead: {
    id: number;
    phoneKey: string | null;
    customerId: number | null;
    /** The patient's name on the case: of two patients on one number, theirs first (as patientOf
     *  picks). Null for a business buying (it is picked from the list, never found by number). */
    patientName?: string | null;
  },
  /** Who reads it: an order they may not open (another seller's) is listed, not linked. */
  reader?: Me,
): Promise<CaseHistory> {
  if (!lead.phoneKey && !lead.customerId)
    return {
      number: null,
      customerId: null,
      orders: [],
      enquiries: [],
      ordersTotal: 0,
      cancelledTotal: 0,
      enquiriesTotal: 0,
    };
  // The same person: their number on any case, or the customer the case is linked to.
  const sameCase = sql`(${lead.phoneKey ? sql`l.phone_key = ${lead.phoneKey}` : sql`false`}
    or ${lead.customerId ? sql`l.customer_id = ${lead.customerId}` : sql`false`})`;
  // Not linked yet: the patients on file with the number, as the order will find them.
  const byNumber = !lead.customerId && lead.phoneKey && lead.patientName != null;
  const customers = sql`(select ${lead.customerId ?? null}::bigint union
    select l.customer_id from lead l where ${sameCase} and l.customer_id is not null
    ${byNumber ? sql`union select c.id from customer c where c.active and c.kind = 'patient' and c.phone_key = ${lead.phoneKey}` : sql``})`;
  const [orders, enquiries, totals] = await Promise.all([
    rows<{
      id: number;
      code: string;
      total: number;
      status: OrderStatus;
      at: string;
      leadId: number | null;
      medicines: string | null;
      invoiceBalance: number | null;
      invoiceLetGo: number | null;
      seller: string | null;
    }>(
      db,
      sql`select o.id::int as id, o.code, o.total::bigint::float8 as total, o.status, ${iso("o.created_at")} as at,
          o.lead_id::int as "leadId", (select p.name from person p where p.id = o.medrep_id) as seller,
          (select string_agg(medicine_label(m.name, m.strength) || ' × ' || i.qty || case when i.free then ' (free)' else '' end, ', ' order by i.id) from order_item i
             join medicine m on m.id = i.medicine_id where i.order_id = o.id) as medicines,
          (select (v.total - v.paid)::bigint::float8 from invoice v where v.order_id = o.id and v.status <> 'cancelled'
             order by v.id desc limit 1) as "invoiceBalance",
          -- A letter's rest let go: nothing owed reads "Settled", not "Paid" (29 Nov, R5).
          (select ${letGoOf(sql`v.id`)}::int from invoice v where v.order_id = o.id and v.status <> 'cancelled'
             order by v.id desc limit 1) as "invoiceLetGo"
        from sales_order o
        where o.status <> 'draft' and (o.customer_id in ${customers}
          or o.lead_id in (select l.id from lead l where ${sameCase}))
        order by o.created_at desc, o.id desc limit ${LIMIT}`,
    ),
    rows<{
      id: number;
      code: string;
      state: string;
      at: string;
      orderCode: string | null;
      request: string | null;
    }>(
      db,
      sql`select l.id::int as id, l.code, l.state, ${iso("l.first_contact_at")} as at,
          o.code as "orderCode", l.request
        from lead l left join sales_order o on o.id = l.order_id
        where ${sameCase} and l.id <> ${lead.id}
        order by l.first_contact_at desc, l.id desc limit ${LIMIT}`,
    ),
    rows<{ orders: number; cancelled: number; enquiries: number }>(
      db,
      sql`select
          (select count(*) from sales_order o where o.status <> 'draft' and (o.customer_id in ${customers}
            or o.lead_id in (select l.id from lead l where ${sameCase})))::int as orders,
          -- The cancelled apart, as the customer's page counts them (29 Nov).
          (select count(*) from sales_order o where o.status = 'cancelled' and (o.customer_id in ${customers}
            or o.lead_id in (select l.id from lead l where ${sameCase})))::int as cancelled,
          (select count(*) from lead l where ${sameCase} and l.id <> ${lead.id})::int as enquiries`,
    ),
  ]);
  return {
    number: lead.phoneKey,
    customerId:
      lead.customerId ??
      (
        await rows<{ id: number }>(
          db,
          sql`select l.customer_id::int as id from lead l where ${sameCase} and l.customer_id is not null
          order by l.id desc limit 1`,
        )
      )[0]?.id ??
      (byNumber
        ? (
            await rows<{ id: number }>(
              db,
              sql`select id::int as id from customer where active and kind = 'patient' and phone_key = ${lead.phoneKey}
                order by (lower(name) = ${(lead.patientName ?? "").toLowerCase()}) desc, id limit 1`,
            )
          )[0]?.id
        : null) ??
      null,
    orders: await Promise.all(
      orders.map(async (order) => ({
        ...order,
        statusLabel: STATUS_LABEL[order.status],
        ...(reader ? { open: await mayReadOrder(db, reader, order.id) } : {}),
      })),
    ),
    enquiries,
    ordersTotal: totals[0]?.orders ?? 0,
    cancelledTotal: totals[0]?.cancelled ?? 0,
    enquiriesTotal: totals[0]?.enquiries ?? 0,
  };
}
