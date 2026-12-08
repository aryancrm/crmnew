// Where a quotation meets the order line (docs/PLAN.md 38). Kept apart from the quotation's own
// service so the order's code can use it without a circle: who may read and work a quotation, the
// checks before an order is made from one, tying the two inside the order's own transaction, and
// what the order page and the menu's count read.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { todayManila } from "../inventory/rules";
import { orderCan } from "../orders/rules";
import { teamIds } from "../org/scope";
import type { Me, OrderQuotation, QuotationLine, QuotationStatus, Role } from "../types";

/** Who reads every quotation: Management (it will approve the order), the CEO and the Admin. */
const READ_ALL: readonly Role[] = ["management", "ceo", "admin"];
const LEADS: readonly Role[] = ["team_lead", "manager"];

/** Which quotations (alias `q`) this person may open: a seller their own, a lead or head their
 *  team's (the box picked on the team switch), Management, the CEO and the Admin all. */
export const seesQuotation = (me: Me): SQL =>
  READ_ALL.includes(me.role)
    ? sql`true`
    : LEADS.includes(me.role)
      ? sql`(q.seller_id in ${teamIds(me)} or q.seller_id = ${me.id} or q.raised_by = ${me.id})`
      : orderCan(me).place
        ? sql`(q.seller_id = ${me.id} or q.raised_by = ${me.id})`
        : sql`false`;

/** Which of them (alias `q`) this person may work on: the seller's own, and a lead's or head's
 *  team's as the seller would. Management reads; it decides when the order comes. */
export const worksQuotation = (me: Me): SQL =>
  !orderCan(me).place
    ? sql`false`
    : LEADS.includes(me.role)
      ? sql`(q.seller_id in ${teamIds(me)} or q.seller_id = ${me.id} or q.raised_by = ${me.id})`
      : sql`(q.seller_id = ${me.id} or q.raised_by = ${me.id})`;

/** A quotation's status as it stands today (alias `q`). One whose sales order was cancelled, or
 *  taken back by the seller, is accepted again: the customer said yes and still waits for an order.
 *  Worked out when read, not written: an order Management puts back makes it "ordered" again. */
export const liveStatus: SQL = sql`(case when q.status = 'ordered'
  and exists (select 1 from sales_order gone where gone.id = q.order_id and gone.status = 'cancelled') then 'accepted' else q.status end)`;

/** A quotation (alias `q`) waiting on our side: being written, the customer asked for another
 *  rate, accepted with no sales order yet (or its order cancelled), or sent and its last day passed
 *  with no answer. */
export const todoSql = (today: string): SQL => sql`(${liveStatus} in ('draft', 'revise', 'accepted')
  or (q.status = 'sent' and (select v.valid_until from quotation_version v where v.quotation_id = q.id and v.n = q.version) < ${today}::date))`;

/** The count beside "Quotations" in a seller's or lead's menu: the same quotations the page's
 *  "To do" tab lists. */
export async function quotationsToDo(db: Database, me: Me): Promise<number> {
  if (!orderCan(me).place) return 0;
  const [found] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from quotation q where ${seesQuotation(me)} and ${todoSql(todayManila())}`,
  );
  return found?.n ?? 0;
}

export type QuotationToOrder = { id: number; code: string; version: number; customerPo: string | null };

/** Before an order is made from a quotation: it is this customer's, the customer accepted it, the
 *  person may work it, and it has no order yet (one whose order was cancelled may get another). */
export async function quotationForOrder(db: Database, me: Me, quotationId: number, customerId: number): Promise<QuotationToOrder> {
  const [found] = await rows<QuotationToOrder & { customerId: number; status: string; orderCode: string | null; orderStatus: string | null; mine: boolean }>(
    db,
    sql`select q.id::int as id, q.code, q.version::int as version, q.customer_po as "customerPo", q.customer_id::int as "customerId",
        q.status, o.code as "orderCode", o.status as "orderStatus", (${worksQuotation(me)}) as mine
      from quotation q left join sales_order o on o.id = q.order_id
      where q.id = ${quotationId} and ${seesQuotation(me)}`,
  );
  if (!found) throw new Refusal(404, "not_found", "No such quotation.", "quotationId");
  if (!found.mine) throw new Refusal(403, "not_allowed", `${found.code} is another seller's quotation: its order is theirs to make.`, "quotationId");
  if (found.customerId !== customerId)
    throw new Refusal(400, "invalid", `${found.code} was written for another customer.`, "customerId");
  if (found.status === "ordered" && found.orderStatus !== "cancelled")
    throw new Refusal(409, "conflict", `${found.code} already has its sales order, ${found.orderCode}.`, "quotationId");
  if (found.status !== "accepted" && found.status !== "ordered")
    throw new Refusal(409, "conflict", `${found.code} isn't accepted by the customer yet: record their answer on the quotation first.`, "quotationId");
  return { id: found.id, code: found.code, version: found.version, customerPo: found.customerPo };
}

const key = (line: { medicineId: number; free?: boolean }) => `${line.medicineId}:${line.free ? "free" : "paid"}`;

/** Are an order's lines the accepted quotation's: the same medicines, pieces and rates? */
async function sameAsQuoted(db: Runner, orderId: number, quotationId: number): Promise<boolean> {
  const [quoted] = await rows<{ lines: QuotationLine[] }>(
    db,
    sql`select v.lines from quotation q join quotation_version v on v.quotation_id = q.id and v.n = q.version where q.id = ${quotationId}`,
  );
  const ordered = await rows<{ medicineId: number; free: boolean; qty: number; unitPrice: number }>(
    db,
    sql`select i.medicine_id::int as "medicineId", i.free, sum(i.qty)::int as qty, max(i.unit_price)::float8 as "unitPrice"
      from order_item i where i.order_id = ${orderId} group by i.medicine_id, i.free`,
  );
  const then = new Map((quoted?.lines ?? []).map((line) => [key(line), line]));
  if (then.size !== ordered.length) return false;
  return ordered.every((line) => {
    const was = then.get(key(line));
    return Boolean(was) && was?.qty === line.qty && (line.free || was?.unitPrice === line.unitPrice);
  });
}

/** Inside the order's own transaction: the quotation becomes "ordered" and names its order, the
 *  customer's papers on it (their request, their purchase order) go onto the order's papers as the
 *  same files, and both timelines say so. */
export async function tieQuotationToOrder(tx: Runner, me: Me, orderId: number, quotation: QuotationToOrder): Promise<void> {
  const [tied] = await rows<{ id: number }>(
    tx,
    sql`update quotation q set status = 'ordered', order_id = ${orderId}, updated_at = now()
      where q.id = ${quotation.id} and (q.status = 'accepted'
        or (q.status = 'ordered' and exists (select 1 from sales_order o where o.id = q.order_id and o.status = 'cancelled')))
      returning q.id::int as id`,
  );
  if (!tied) throw new Refusal(409, "conflict", `${quotation.code} was changed while you worked: open it again.`, "quotationId");
  const [order] = await rows<{ code: string }>(
    tx,
    sql`update sales_order set customer_po = coalesce(customer_po, ${quotation.customerPo}) where id = ${orderId} returning code`,
  );
  // Their purchase order as the order's "Customer's PO"; what they first sent as another paper.
  await tx.execute(
    sql`insert into order_file (order_id, kind, name, mime, size, data, store_key, by_person)
      select ${orderId}, case f.kind when 'po' then 'po' else 'other' end, f.name, f.mime, f.size, f.data, f.store_key, f.by_person
      from quotation_file f where f.quotation_id = ${quotation.id} and f.active order by f.id`,
  );
  const same = await sameAsQuoted(tx, orderId, quotation.id);
  await tx.execute(
    sql`insert into order_event (order_id, kind, stage, message, by_person)
      values (${orderId}, 'note', null, ${`Made from quotation ${quotation.code} (version ${quotation.version}), which the customer accepted${quotation.customerPo ? `; their PO ${quotation.customerPo}` : ""}. ${same ? "The medicines, pieces and rates are the quotation's." : "Not the same as the quotation: the medicines, pieces or rates were changed on the order."}`}, ${me.id})`,
  );
  await tx.execute(
    sql`insert into quotation_event (quotation_id, by_person, message)
      values (${quotation.id}, ${me.id}, ${`${me.name} made sales order ${order?.code ?? ""} from version ${quotation.version}. It goes to Management, Finance and Dispatch like every order.`})`,
  );
}

/** The quotation an order was made from, for the order's page; null for any other order. */
export async function quotationOfOrder(db: Runner, orderId: number): Promise<OrderQuotation | null> {
  const [found] = await rows<Omit<OrderQuotation, "same">>(
    db,
    sql`select q.id::int as id, q.code, q.version::int as version, q.customer_po as "customerPo" from quotation q where q.order_id = ${orderId}`,
  );
  return found ? { ...found, same: await sameAsQuoted(db, orderId, found.id) } : null;
}

/** A purchase order's file added to a quotation that is already an order: onto the order too. */
export async function copyFileToOrder(tx: Runner, fileId: number): Promise<void> {
  await tx.execute(
    sql`insert into order_file (order_id, kind, name, mime, size, data, store_key, by_person)
      select q.order_id, case f.kind when 'po' then 'po' else 'other' end, f.name, f.mime, f.size, f.data, f.store_key, f.by_person
      from quotation_file f join quotation q on q.id = f.quotation_id join sales_order o on o.id = q.order_id
      where f.id = ${fileId} and o.status <> 'cancelled'`,
  );
}

/** Pieces of a medicine on quotations the customers still hold or have accepted, with no sales
 *  order yet: not held on the shelf, but what may be asked of it soon. For the medicine's page;
 *  which quotations they are only for the desks that see every order. Nothing here is called while
 *  this file loads, so Inventory's own code can read it. */
export async function quotedOf(db: Runner, medicineId: number, withList: boolean) {
  const today = todayManila();
  const found = await rows<{ id: number; code: string; customer: string; qty: number; validUntil: string; status: QuotationStatus }>(
    db,
    sql`select q.id::int as id, q.code, c.name as customer,
        (select coalesce(sum((l->>'qty')::int), 0) from jsonb_array_elements(v.lines) l where (l->>'medicineId')::int = ${medicineId})::int as qty,
        to_char(v.valid_until, 'YYYY-MM-DD') as "validUntil", ${liveStatus} as status
      from quotation q join customer c on c.id = q.customer_id join quotation_version v on v.quotation_id = q.id and v.n = q.version
      where (${liveStatus} = 'accepted' or (q.status = 'sent' and v.valid_until >= ${today}::date))
        and exists (select 1 from jsonb_array_elements(v.lines) l where (l->>'medicineId')::int = ${medicineId})
      order by q.id`,
  );
  return {
    qty: found.reduce((sum, one) => sum + one.qty, 0),
    quotations: found.length,
    list: withList ? found : [],
  };
}
