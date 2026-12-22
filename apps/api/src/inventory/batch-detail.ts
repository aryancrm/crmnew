// One batch, all of it (16 Dec, Aryan: "click it and its full detail comes up: what it cost, what it
// came to, how much money it took us to bring that batch in; a flight's charge is on the whole batch,
// so divide it by how many pieces came"). Where it came from (the purchase order and vendor, or added
// by hand), who put it on the shelf and when, its expiry, where its pieces are now and where they went,
// and its cost: the price paid a piece, each extra cost (freight, airfare, customs…) with its share a
// piece, and what one piece and the whole batch came to.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allowedTo, Refusal } from "../http";
import type { Me } from "../types";
import { COST_ROLES } from "./rules";

export type BatchDetail = {
  batchId: number;
  batchNo: string;
  expiresOn: string;
  medicine: { id: number; name: string; sku: string | null; unit: string | null; addedOn: string; addedBy: string | null };
  /** How it came: bought on a purchase order, or put on the shelf by hand (not bought). */
  came: {
    on: string;
    by: string | null;
    qty: number;
    warehouse: string | null;
    order: { id: number; number: string; vendor: string | null; currency: string; ratePerPiece: number } | null;
    receive: { id: number; number: string } | null;
    note: string | null;
  } | null;
  /** Where its pieces are now, by warehouse. */
  now: { warehouse: string; qty: number }[];
  /** Where its pieces went: sold, samples, moved, counted… (each kind, pieces). */
  went: { kind: string; qty: number }[];
  /** Only for those who see costs. All in pesos' centavos. */
  cost: {
    /** What the vendor charged a piece, in pesos. */
    pricePerPiece: number | null;
    extras: { billId: number; number: string; vendor: string | null; what: string | null; on: string; billAmount: number; perPiece: number; onBatch: number }[];
    /** What one piece costs now (the batch's own figure, the one sales are costed at). */
    perPiece: number | null;
    /** For the pieces that came: what bringing the batch in cost. */
    batchTotal: number | null;
  } | null;
};

export async function batchDetail(db: Database, me: Me, batchId: number): Promise<BatchDetail> {
  const seesCost = allowedTo(me, COST_ROLES, "see the purchases");
  const [batch] = await rows<{ batchId: number; batchNo: string; expiresOn: string; unitCost: number | null; medicineId: number; name: string; sku: string | null; unit: string | null; addedOn: string; addedBy: string | null }>(
    db,
    sql`select b.id::int as "batchId", b.batch_no as "batchNo", to_char(b.expires_on, 'YYYY-MM-DD') as "expiresOn", b.unit_cost::bigint::float8 as "unitCost",
        m.id::int as "medicineId", medicine_label(m.name, m.strength) as name, m.sku, m.unit,
        to_char(m.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "addedOn", p.name as "addedBy"
      from batch b join medicine m on m.id = b.medicine_id left join person p on p.id = m.created_by
      where b.id = ${batchId}`,
  );
  if (!batch) throw new Refusal(404, "not_found", "No such batch.");

  // The first time it came on the shelf, and the receive and purchase order behind it, if bought.
  const [first] = await rows<{ on: string; by: string | null; qty: number; warehouse: string | null; ref: string | null; note: string | null }>(
    db,
    sql`select to_char(sm.at at time zone 'Asia/Manila', 'YYYY-MM-DD') as on, p.name as by, sm.qty::int as qty, w.name as warehouse, sm.ref, sm.note
      from stock_move sm left join person p on p.id = sm.by_person left join warehouse w on w.id = sm.warehouse_id
      where sm.batch_id = ${batchId} and sm.kind = 'receive' order by sm.at, sm.id limit 1`,
  );
  const [bought] = await rows<{ receiveId: number; receive: string; orderId: number | null; order: string | null; vendor: string | null; currency: string; rate: number; fxRate: number; qty: number }>(
    db,
    sql`select r.id::int as "receiveId", r.number as receive, o.id::int as "orderId", o.number as order, coalesce(s.name, o.party_name) as vendor,
        coalesce(o.currency, 'PHP') as currency, coalesce(l.rate, 0)::float8 as rate, coalesce(o.fx_rate, 1)::float8 as "fxRate", l.qty::float8 as qty
      from book_line l join book_doc r on r.id = l.doc_id and r.kind = 'purchase_receive' and r.status <> 'void'
        left join book_link k on k.from_doc = r.id left join book_doc o on o.id = k.to_doc and o.kind = 'purchase_order'
        left join supplier s on s.id = o.supplier_id
      where l.batch_id = ${batchId} order by r.doc_date, r.id limit 1`,
  );
  const [cameQty] = await rows<{ qty: number }>(db, sql`select coalesce(sum(qty), 0)::int as qty from stock_move where batch_id = ${batchId} and kind = 'receive'`);
  const now = await rows<{ warehouse: string; qty: number }>(
    db,
    sql`select w.name as warehouse, s.qty::int as qty from stock s join warehouse w on w.id = s.warehouse_id where s.batch_id = ${batchId} and s.qty > 0 order by w.name`,
  );
  const went = await rows<{ kind: string; qty: number }>(
    db,
    sql`select kind, sum(qty)::int as qty from stock_move where batch_id = ${batchId} and kind <> 'receive' group by kind having sum(qty) <> 0 order by kind`,
  );

  let cost: BatchDetail["cost"] = null;
  if (seesCost) {
    const extras = await rows<{ billId: number; number: string; vendor: string | null; what: string | null; on: string; billAmount: number; perPiece: number }>(
      db,
      sql`select d.id::int as "billId", d.number, coalesce(s.name, d.party_name) as vendor,
          (select coalesce(l.item_name, l.account) from book_line l where l.doc_id = d.id order by l.n limit 1) as what,
          to_char(d.doc_date, 'YYYY-MM-DD') as on, round(coalesce(d.sub_total, d.total) * d.fx_rate)::bigint::float8 as "billAmount",
          (select sum((x->>'add')::int) from jsonb_array_elements(d.fields->'_landed') x where (x->>'batchId')::int = ${batchId})::int as "perPiece"
        from book_doc d left join supplier s on s.id = d.supplier_id
        where d.kind = 'bill' and d.status <> 'void' and jsonb_typeof(d.fields->'_landed') = 'array'
          and exists (select 1 from jsonb_array_elements(d.fields->'_landed') x where (x->>'batchId')::int = ${batchId})
        order by d.doc_date, d.id`,
    );
    const pieces = cameQty?.qty ?? 0;
    const pricePerPiece = bought ? Math.round(bought.rate * bought.fxRate * 100) : null;
    cost = {
      pricePerPiece,
      extras: extras.map((one) => ({ ...one, onBatch: one.perPiece * pieces })),
      perPiece: batch.unitCost,
      batchTotal: batch.unitCost === null ? null : batch.unitCost * pieces,
    };
  }
  return {
    batchId: batch.batchId,
    batchNo: batch.batchNo,
    expiresOn: batch.expiresOn,
    medicine: { id: batch.medicineId, name: batch.name, sku: batch.sku, unit: batch.unit, addedOn: batch.addedOn, addedBy: batch.addedBy },
    came: first
      ? {
          on: first.on,
          by: first.by,
          qty: cameQty?.qty ?? first.qty,
          warehouse: first.warehouse,
          order: bought?.orderId && bought.order ? { id: bought.orderId, number: bought.order, vendor: bought.vendor, currency: bought.currency, ratePerPiece: bought.rate } : null,
          receive: bought ? { id: bought.receiveId, number: bought.receive } : null,
          note: first.note ?? first.ref,
        }
      : null,
    now,
    went,
    cost,
  };
}
