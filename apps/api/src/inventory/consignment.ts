// Stock at pharmacies (16 Dec, Aryan: "we give medicine to many pharmacies and drugstores; they
// pay when it sells; when we run short we take it back from them: they are consignment
// warehouses, many of them, so a dropdown"). Each pharmacy is a warehouse of its own tied to its
// customer. Stock goes there and back by a transfer. Billed on their report (Aryan, 16 Dec, "Bill
// on their report"): what they say they sold becomes an order for the pharmacy that ships from the
// pharmacy's own stock, so Management approves it, Finance invoices it, it is owed and counted as a
// sale as every order is, and Dispatch's packing takes the pieces off that pharmacy's shelf.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, Refusal } from "../http";
import { placeOrder } from "../orders/placing";
import type { Me } from "../types";
import { COST_ROLES, STOCK_ROLES, type WarehouseKind } from "./rules";

/** Who runs the pharmacies' stock: adds a pharmacy, records what it sold. */
export const CONSIGNMENT_ROLES = ["inventory", "admin"] as const;
/** Who sees the page. */
export const CONSIGNMENT_VIEW = ["inventory", "admin", "ceo", "management", "finance", "dispatch"] as const;

export type ConsignmentPage = {
  can: { manage: boolean; /** Send stock there or take it back: the stock desks' move. */ move: boolean; cost: boolean };
  pharmacies: {
    warehouseId: number;
    name: string;
    customerId: number | null;
    customer: string | null;
    customerCode: string | null;
    pieces: number;
    medicines: number;
    /** What its stock cost us (only for those who see costs). */
    value: number | null;
    lines: { medicineId: number; medicine: string; sku: string | null; qty: number }[];
    /** Its reports of what it sold: each an order. */
    reports: { id: number; code: string; on: string; status: string; total: number }[];
  }[];
  /** Every warehouse and what it is: ours, at a pharmacy, or not for sale. */
  warehouses: { id: number; name: string; kind: WarehouseKind; customer: string | null; pieces: number }[];
};

export async function consignmentPage(db: Database, me: Me): Promise<ConsignmentPage> {
  allow(me, CONSIGNMENT_VIEW, "see the stock at pharmacies");
  const cost = allowedTo(me, COST_ROLES, "see the purchases");
  const [places, lines, reports] = await Promise.all([
    rows<{ id: number; name: string; kind: WarehouseKind; customerId: number | null; customer: string | null; customerCode: string | null; pieces: number; value: number }>(
      db,
      sql`select w.id::int as id, w.name, w.kind, w.customer_id::int as "customerId", c.name as customer, c.code as "customerCode",
            coalesce(sum(s.qty) filter (where s.qty > 0), 0)::int as pieces,
            coalesce(sum(s.qty::bigint * coalesce(b.unit_cost, 0)) filter (where s.qty > 0), 0)::float8 as value
          from warehouse w left join customer c on c.id = w.customer_id
            left join stock s on s.warehouse_id = w.id left join batch b on b.id = s.batch_id
          where w.active group by w.id, c.name, c.code order by (w.kind = 'own') desc, w.is_default desc, w.name`,
    ),
    rows<{ warehouseId: number; medicineId: number; medicine: string; sku: string | null; qty: number }>(
      db,
      sql`select s.warehouse_id::int as "warehouseId", m.id::int as "medicineId", medicine_label(m.name, m.strength) as medicine, m.sku,
            sum(s.qty)::int as qty
          from stock s join batch b on b.id = s.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = s.warehouse_id
          where w.kind = 'consignment' and s.qty > 0 group by 1, 2, 3, 4 order by 3`,
    ),
    rows<{ warehouseId: number; id: number; code: string; on: string; status: string; total: number }>(
      db,
      sql`select o.consignment_warehouse_id::int as "warehouseId", o.id::int as id, o.code,
            to_char(o.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as on, o.status, o.total::float8 as total
          from sales_order o where o.consignment_warehouse_id is not null order by o.id desc limit 500`,
    ),
  ]);
  return {
    can: { manage: allowedTo(me, CONSIGNMENT_ROLES, "run the stock at pharmacies"), move: allowedTo(me, STOCK_ROLES, "move stock"), cost },
    pharmacies: places
      .filter((one) => one.kind === "consignment")
      .map((one) => {
        const mine = lines.filter((line) => line.warehouseId === one.id);
        return {
          warehouseId: one.id,
          name: one.name,
          customerId: one.customerId,
          customer: one.customer,
          customerCode: one.customerCode,
          pieces: one.pieces,
          medicines: mine.length,
          value: cost ? Math.round(one.value) : null,
          lines: mine.map(({ warehouseId: _, ...line }) => line),
          reports: reports.filter((report) => report.warehouseId === one.id).map(({ warehouseId: _, ...report }) => report),
        };
      }),
    warehouses: places.map((one) => ({ id: one.id, name: one.name, kind: one.kind, customer: one.customer, pieces: one.pieces })),
  };
}

/** A pharmacy we give stock to: its own warehouse, named as the customer. */
export async function addPharmacy(db: Database, me: Me, customerId: number): Promise<{ warehouseId: number }> {
  allow(me, CONSIGNMENT_ROLES, "add a pharmacy that holds our stock");
  const [customer] = await rows<{ id: number; name: string; code: string; kind: string }>(
    db,
    sql`select id::int as id, name, code, kind from customer where id = ${customerId} and active`,
  );
  if (!customer) throw new Refusal(400, "invalid", "Pick the pharmacy from the customers.", "customerId");
  if (customer.kind === "patient" || customer.kind === "doctor")
    throw new Refusal(400, "invalid", "Stock is given to a pharmacy, drugstore or other business, not a patient or a doctor.", "customerId");
  const [had] = await rows<{ id: number; name: string }>(db, sql`select id::int as id, name from warehouse where customer_id = ${customer.id}`);
  if (had) throw new Refusal(409, "exists", `${customer.name} already holds our stock (${had.name}).`, "customerId");
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into warehouse (code, name, kind, customer_id) values (${`PH-${customer.code}`}, ${customer.name}, 'consignment', ${customer.id})
        returning id::int as id`,
  );
  return { warehouseId: made?.id ?? 0 };
}

/** A new warehouse of ours (PLAN 53): its short code is made from its name. */
export async function addWarehouse(db: Database, me: Me, typed: string): Promise<{ warehouseId: number }> {
  allow(me, CONSIGNMENT_ROLES, "change what a warehouse is");
  const name = typed.trim().replace(/\s+/g, " ");
  const [same] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where lower(name) = ${name.toLowerCase()}`);
  if (same) throw new Refusal(409, "exists", `There is already a warehouse called ${name}.`, "name");
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "WH";
  const taken = new Set((await rows<{ code: string }>(db, sql`select code from warehouse`)).map((one) => one.code));
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}-${n}`;
  const [made] = await rows<{ id: number }>(db, sql`insert into warehouse (code, name) values (${code}, ${name}) returning id::int as id`);
  return { warehouseId: made?.id ?? 0 };
}

/** What a warehouse is: ours, at a pharmacy, or not for sale. The default one stays ours. */
export async function setWarehouseKind(db: Database, me: Me, id: number, kind: WarehouseKind): Promise<void> {
  allow(me, CONSIGNMENT_ROLES, "change what a warehouse is");
  const [place] = await rows<{ isDefault: boolean; customerId: number | null }>(
    db,
    sql`select is_default as "isDefault", customer_id::int as "customerId" from warehouse where id = ${id} and active`,
  );
  if (!place) throw new Refusal(404, "not_found", "No such warehouse.");
  if (place.isDefault && kind !== "own") throw new Refusal(409, "default", "The main warehouse is always ours: orders ship from it first.");
  if (place.customerId && kind !== "consignment") throw new Refusal(409, "pharmacy", "A pharmacy's own warehouse stays a pharmacy's.");
  if (kind !== "own") {
    // Orders already given this warehouse to ship from would be left with no stock to pack.
    const [open] = await rows<{ count: number }>(
      db,
      sql`select count(*)::int as count from sales_order where warehouse_id = ${id} and consignment_warehouse_id is null
          and status in ('finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing')`,
    );
    if (open?.count) throw new Refusal(409, "in_use", `${open.count} approved ${open.count === 1 ? "order ships" : "orders ship"} from it: pack or move them first.`);
  }
  await db.execute(sql`update warehouse set kind = ${kind} where id = ${id}`);
}

/** A pharmacy's report of what it sold: an order for the pharmacy, shipping from its own stock,
 *  at the pharmacy's price; Management approves it as every order. */
export async function reportSold(
  db: Database,
  me: Me,
  warehouseId: number,
  input: { lines: { medicineId: number; qty: number }[]; note?: string | null },
): Promise<{ orderId: number }> {
  allow(me, CONSIGNMENT_ROLES, "record what a pharmacy sold");
  const [place] = await rows<{ id: number; name: string; kind: string; customerId: number | null; buyer: string | null }>(
    db,
    sql`select w.id::int as id, w.name, w.kind, w.customer_id::int as "customerId", c.kind as buyer
        from warehouse w left join customer c on c.id = w.customer_id where w.id = ${warehouseId} and w.active`,
  );
  if (!place || place.kind !== "consignment") throw new Refusal(404, "not_found", "No such pharmacy.");
  if (!place.customerId)
    throw new Refusal(409, "no_customer", `${place.name} is not tied to a customer: add the pharmacy itself, move its stock there, then record its sales.`);
  const lines = input.lines.filter((line) => line.qty > 0);
  if (!lines.length) throw new Refusal(400, "invalid", "Type how many of each it sold.", "lines");
  const ids = lines.map((line) => line.medicineId);
  if (new Set(ids).size !== ids.length) throw new Refusal(400, "invalid", "Each medicine once.", "lines");
  // It can't have sold more than it holds.
  const there = await rows<{ medicineId: number; medicine: string; qty: number }>(
    db,
    sql`select m.id::int as "medicineId", medicine_label(m.name, m.strength) as medicine, coalesce(sum(s.qty) filter (where s.qty > 0), 0)::int as qty
        from medicine m left join batch b on b.medicine_id = m.id left join stock s on s.batch_id = b.id and s.warehouse_id = ${place.id}
        where m.id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) group by m.id`,
  );
  const over = lines.filter((line) => (there.find((one) => one.medicineId === line.medicineId)?.qty ?? 0) < line.qty);
  if (over.length)
    throw new Refusal(
      409,
      "short_stock",
      `${place.name} holds less than that: ${over.map((line) => { const one = there.find((row) => row.medicineId === line.medicineId); return `${one?.medicine ?? "a medicine"} (${one?.qty ?? 0} there)`; }).join("; ")}.`,
      "lines",
    );
  // Billed at the pharmacy's own price (a drugstore's for a drugstore). A medicine without one is
  // refused by the order, by name: Inventory sets the price, it is never guessed here.
  const priceKind = place.buyer && ["hospital", "distributor", "drugstore"].includes(place.buyer) ? place.buyer : "drugstore";
  const orderId = await placeOrder(
    db,
    me,
    {
      customerId: place.customerId,
      items: lines.map((line) => ({ medicineId: line.medicineId, qty: line.qty, priceKind })),
      note: [`Sold at ${place.name} (consignment): their report`, input.note?.trim()].filter(Boolean).join(". "),
    },
    {
      inside: async (tx, id) => {
        await tx.execute(sql`update sales_order set consignment_warehouse_id = ${place.id}, warehouse_id = ${place.id} where id = ${id}`);
      },
    },
  );
  return { orderId };
}
