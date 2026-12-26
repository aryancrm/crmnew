// Inventory's reads and writes. Every write is one transaction: the shelf (`stock`) and its
// history (`stock_move`) change together or not at all, and the shelf can never go below zero.

import { quotedOf } from "../quotations/link";
import { randomUUID } from "node:crypto";
import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { runningBundles } from "./bundles";
import { offersOf, runningOffers } from "./offers";
import type {
  BuyerType,
  CanvassPrice,
  Catalogue,
  CatalogueRow,
  ComingRow,
  InventoryList,
  Me,
  MedicineDetail,
  MedicineInput,
  MedicineRow,
  NewsKind,
  StockNews,
  Warehouse,
} from "../types";
import {
  addDays,
  BUYER_TYPES,
  PRICE_LISTS,
  batchState,
  buyerLabel,
  EXPIRING_DAYS,
  inventoryCan,
  levelSql,
  OWN_SHELF,
  stockStatus,
  todayManila,
  EXPIRY_TOO_FAR,
  expiryTooFar,
  moveNote,
} from "./rules";

/** An order (alias `o`) whose pieces are sold but still on the shelf: placed, not packed yet
 *  (held ones too, unless held from a later step). */
// A pharmacy's report of what it sold (consignment) ships from the pharmacy's own stock: it holds
// nothing on our shelves.
export const PROMISED_ORDER = sql`(o.consignment_warehouse_id is null and (o.status in ('pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch')
  or (o.status in ('on_hold', 'exception') and coalesce(o.held_from, 'pending_approval') in ('pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch'))))`;
export type Runner = Pick<Database, "execute">;

export const iso = (column: string): SQL =>
  sql.raw(`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
export const day = (column: string): SQL => sql.raw(`to_char(${column}, 'YYYY-MM-DD')`);
export const clean = (value: string | null | undefined) => {
  const text = value?.trim();
  return text ? text : null;
};

export async function warehouses(db: Runner): Promise<Warehouse[]> {
  return rows<Warehouse>(
    db,
    sql`select id::int as id, code, name, kind, customer_id::int as "customerId" from warehouse where active
        order by (kind = 'own') desc, is_default desc, name`,
  );
}

function newsQuery(where: SQL): SQL {
  return sql`
    select n.id::int as id, n.medicine_id::int as "medicineId",
      medicine_label(m.name, m.strength) as medicine,
      n.kind, n.message, p.name as by, ${iso("n.created_at")} as at
    from stock_news n
    join medicine m on m.id = n.medicine_id
    join person p on p.id = n.by_person
    where n.closed_at is null and ${where}
      -- "Out of stock" and "Low stock" say what the shelf said that day: once the stock is back
      -- (received, moved in) the line steps aside by itself, nobody has to take it down (Aryan,
      -- 23 Nov: 6,000 received and the news still read "only 35 boxes left"). Nothing is erased.
      and not (n.kind in ('out', 'low') and (
        select coalesce(sum(s.qty), 0) from stock s join batch b on b.id = s.batch_id
        where b.medicine_id = n.medicine_id and b.expires_on >= (now() at time zone 'Asia/Manila')::date and ${OWN_SHELF}
      ) > case n.kind when 'out' then 0 else ${levelSql} end)
    order by n.created_at desc
    limit 30`;
}

export const openNews = (db: Runner) => rows<StockNews>(db, newsQuery(sql`true`));

// ---------------------------------------------------------------- the list

export async function listInventory(db: Database, me: Me): Promise<InventoryList> {
  const today = todayManila();
  const soon = addDays(today, EXPIRING_DAYS);
  const [medicines, stock, coming, expiring, places, news] = await Promise.all([
    rows<{
      id: number;
      code: string;
      sku: string | null;
      name: string;
      strength: string | null;
      pack: string | null;
      unit: string | null;
      packSize: number;
      rx: boolean;
      reorder: number;
    }>(
      db,
      sql`select m.id::int as id, m.code, m.sku, m.name, m.strength, m.pack, m.unit, m.pack_size::int as "packSize", m.rx, ${levelSql} as reorder
          from medicine m where m.active order by lower(m.name), lower(coalesce(m.strength, ''))`,
    ),
    rows<{
      medicine: number;
      warehouse: number;
      sellable: number;
      expired: number;
      nearest: string | null;
    }>(
      db,
      sql`select b.medicine_id::int as medicine, s.warehouse_id::int as warehouse,
            coalesce(sum(s.qty) filter (where b.expires_on >= ${today}::date), 0)::int as sellable,
            coalesce(sum(s.qty) filter (where b.expires_on < ${today}::date), 0)::int as expired,
            to_char(min(b.expires_on) filter (where b.expires_on >= ${today}::date), 'YYYY-MM-DD') as nearest
          from stock s join batch b on b.id = s.batch_id
          where s.qty > 0
          group by 1, 2`,
    ),
    rows<{ medicine: number; qty: number; on: string }>(
      db,
      // What is ordered and not yet on the shelf: the purchase orders in Purchases (Zoho's and those
      // made here), and the few made on the first purchase pages.
      sql`select medicine::int as medicine, sum(qty)::int as qty, ${day("min(due)")} as on from (
            select l.medicine_id as medicine, l.qty as qty, p.expected_on as due
              from purchase_line l join purchase p on p.id = l.purchase_id where p.state = 'ordered'
            union all
            select l.medicine_id, (l.qty - coalesce((l.qty_done->>'cancelled')::numeric, 0) - coalesce((l.qty_done->>'received')::numeric, 0)), coalesce(d.due_date, d.doc_date)
              from book_doc d join book_line l on l.doc_id = d.id
          where d.kind = 'purchase_order' and d.status not in ('draft', 'cancelled', 'closed', 'void')
            and l.medicine_id is not null
            and coalesce(d.due_date, d.doc_date) >= ${today}::date - 365
            and l.qty - coalesce((l.qty_done->>'cancelled')::numeric, 0) - coalesce((l.qty_done->>'received')::numeric, 0) > 0
          ) c group by 1`,
    ),
    rows<{ count: number }>(
      db,
      sql`select count(distinct b.id)::int as count
          from batch b join stock s on s.batch_id = b.id
          where s.qty > 0 and b.expires_on >= ${today}::date and b.expires_on <= ${soon}::date`,
    ),
    warehouses(db),
    openNews(db),
  ]);

  const byMedicine = new Map<number, typeof stock>();
  for (const row of stock)
    byMedicine.set(row.medicine, [...(byMedicine.get(row.medicine) ?? []), row]);
  const comingBy = new Map(coming.map((row) => [row.medicine, { qty: row.qty, on: row.on }]));
  // Promised: pieces on placed orders not packed yet (they are still on the shelf, but sold).
  const promisedRows = await rows<{ medicine: number; qty: number; orders: number }>(
    db,
    sql`select i.medicine_id::int as medicine, sum(i.qty)::int as qty, count(distinct o.id)::int as orders
      from order_item i join sales_order o on o.id = i.order_id
      where ${PROMISED_ORDER}
      group by i.medicine_id`,
  );
  const promisedBy = new Map(promisedRows.map((row) => [row.medicine, row]));

  const kindOf = new Map(places.map((place) => [place.id, place.kind]));
  const list: MedicineRow[] = medicines.map((medicine) => {
    const lines = byMedicine.get(medicine.id) ?? [];
    const perWarehouse: Record<number, number> = {};
    const expiredAt: Record<number, number> = {};
    let total = 0;
    let expired = 0;
    let nearest: string | null = null;
    let consigned = 0;
    for (const line of lines) {
      perWarehouse[line.warehouse] = line.sellable;
      // Physically available is our own shelves'; a pharmacy's pieces are shown apart.
      const kind = kindOf.get(line.warehouse) ?? "own";
      if (kind === "own") total += line.sellable;
      else if (kind === "consignment") consigned += line.sellable;
      expired += line.expired;
      if (line.expired) expiredAt[line.warehouse] = line.expired;
      if (line.nearest && (!nearest || line.nearest < nearest)) nearest = line.nearest;
    }
    return {
      id: medicine.id,
      code: medicine.code,
      sku: medicine.sku,
      name: medicine.name,
      strength: medicine.strength,
      pack: medicine.pack,
      unit: medicine.unit,
      packSize: medicine.packSize,
      rx: medicine.rx,
      reorderLevel: medicine.reorder,
      stock: perWarehouse,
      total,
      promised: promisedBy.get(medicine.id)?.qty ?? 0,
      promisedOrders: promisedBy.get(medicine.id)?.orders ?? 0,
      free: Math.max(0, total - (promisedBy.get(medicine.id)?.qty ?? 0)),
      consigned,
      expired,
      expiredAt,
      coming: comingBy.get(medicine.id) ?? null,
      nearestExpiry: nearest,
      expiringSoon: nearest !== null && nearest <= soon,
      status: stockStatus(total, medicine.reorder, total - (promisedBy.get(medicine.id)?.qty ?? 0)),
    };
  });

  return {
    can: inventoryCan(me),
    today,
    warehouses: places,
    summary: {
      medicines: list.length,
      out: list.filter((row) => row.status === "out").length,
      low: list.filter((row) => row.status === "low").length,
      expiring: expiring[0]?.count ?? 0,
    },
    medicines: list,
    news,
  };
}

// ---------------------------------------------------------------- all medicines

/** Every medicine with everything known about it: details, every price, promo, stock, cost. */
export async function catalogue(db: Database, me: Me): Promise<Catalogue> {
  const today = todayManila();
  const can = inventoryCan(me);
  const [medicines, prices, promos, shelf] = await Promise.all([
    rows<
      Omit<
        CatalogueRow,
        "prices" | "packPrices" | "promo" | "total" | "status" | "cost" | "reorderLevel"
      > & { reorder: number }
    >(
      db,
      sql`select m.id::int as id, m.code, m.sku, m.name, m.generic, m.strength, m.form, m.pack, m.unit, m.pack_size::int as "packSize",
            m.category, m.manufacturer, m.brand, m.rx, m.vat, m.cold_chain as "coldChain", m.cold_box as "coldBox", m.no_samples as "noSamples", m.srp::int as srp, m.srp_pack::int as "srpPack", ${levelSql} as reorder
          from medicine m where m.active order by lower(m.name), lower(coalesce(m.strength, ''))`,
    ),
    rows<{ medicine: number; buyer: BuyerType; amount: number; pack: number | null }>(
      db,
      sql`select medicine_id::int as medicine, buyer_type as buyer, amount::bigint::float8 as amount, pack_amount::int as pack
          from medicine_price`,
    ),
    rows<{ medicine: number; name: string; amount: number; endsOn: string }>(
      db,
      sql`select distinct on (medicine_id) medicine_id::int as medicine, name, amount::bigint::float8 as amount, ${day("ends_on")} as "endsOn"
          from promo where starts_on <= ${today}::date and ends_on >= ${today}::date
          order by medicine_id, amount`,
    ),
    rows<{ medicine: number; sellable: number; costed: number; costSum: number }>(
      db,
      sql`select b.medicine_id::int as medicine,
            coalesce(sum(s.qty) filter (where b.expires_on >= ${today}::date and ${OWN_SHELF}), 0)::int as sellable,
            coalesce(sum(s.qty) filter (where b.unit_cost is not null), 0)::int as costed,
            coalesce(sum(s.qty::bigint * b.unit_cost) filter (where b.unit_cost is not null), 0)::float8 as "costSum"
          from stock s join batch b on b.id = s.batch_id
          where s.qty > 0
          group by 1`,
    ),
  ]);

  const priceBy = new Map<number, Partial<Record<BuyerType, number>>>();
  const packBy = new Map<number, Partial<Record<BuyerType, number>>>();
  for (const row of prices) {
    priceBy.set(row.medicine, { ...priceBy.get(row.medicine), [row.buyer]: row.amount });
    if (row.pack !== null)
      packBy.set(row.medicine, { ...packBy.get(row.medicine), [row.buyer]: row.pack });
  }
  const promoBy = new Map(
    promos.map((row) => [row.medicine, { name: row.name, amount: row.amount, endsOn: row.endsOn }]),
  );
  const offerBy = await runningOffers(db, today);
  const shelfBy = new Map(shelf.map((row) => [row.medicine, row]));
  // Pieces on placed orders not packed yet: on the shelf, but sold.
  const promised = await rows<{ medicine: number; qty: number }>(
    db,
    sql`select i.medicine_id::int as medicine, sum(i.qty)::int as qty
      from order_item i join sales_order o on o.id = i.order_id where ${PROMISED_ORDER} group by i.medicine_id`,
  );
  const promisedBy = new Map(promised.map((row) => [row.medicine, row.qty]));

  const list: CatalogueRow[] = medicines.map(({ reorder, ...medicine }) => {
    const onShelf = shelfBy.get(medicine.id);
    const held = promisedBy.get(medicine.id) ?? 0;
    const total = onShelf?.sellable ?? 0;
    return {
      ...medicine,
      reorderLevel: reorder,
      prices: priceBy.get(medicine.id) ?? {},
      packPrices: packBy.get(medicine.id) ?? {},
      promo: promoBy.get(medicine.id) ?? null,
      offers: offerBy.get(medicine.id) ?? [],
      total,
      promised: held,
      free: Math.max(0, total - held),
      status: stockStatus(total, reorder, total - held),
      cost:
        can.cost && onShelf && onShelf.costed > 0
          ? Math.round(onShelf.costSum / onShelf.costed)
          : null,
    };
  });
  const categories = [
    ...new Set(list.map((row) => row.category).filter((value): value is string => Boolean(value))),
  ].sort();
  return { can, today, buyerTypes: BUYER_TYPES, categories, rows: list, bundles: await runningBundles(db, today) };
}

// ---------------------------------------------------------------- one medicine

/** The medicine's FDA registration as Regulatory keeps it: the latest not withdrawn, with the same
 *  flags as the Registrations page (expired; under 90 days urgent; under 180 soon). */
async function registrationOf(db: Database, medicineId: number, today: string): Promise<MedicineDetail["registration"]> {
  const [found] = await rows<NonNullable<MedicineDetail["registration"]>>(
    db,
    sql`select r.id::int as id, r.number, r.status, to_char(r.valid_until, 'YYYY-MM-DD') as "validUntil",
        case when r.valid_until is null or r.status in ('preparing', 'filed') then null else (r.valid_until - ${today}::date)::int end as "daysLeft",
        case when r.status in ('approved', 'expired', 'renewal_filed') and r.valid_until is not null then
          case when r.valid_until < ${today}::date then 'expired'
               when r.status = 'approved' and r.valid_until < ${today}::date + 90 then 'urgent'
               when r.status = 'approved' and r.valid_until < ${today}::date + 180 then 'soon' end end as flag
      from product_registration r where r.medicine_id = ${medicineId} and r.status <> 'withdrawn'
      order by r.valid_until desc nulls last, r.id desc limit 1`,
  );
  return found ?? null;
}

export async function medicineDetail(db: Database, me: Me, id: number): Promise<MedicineDetail> {
  const today = todayManila();
  const can = inventoryCan(me);
  const [found, batches, prices, promos, coming, moves, changes, places, news] = await Promise.all([
    rows<MedicineDetail["medicine"] & { reorder: number; levelNow: number }>(
      db,
      sql`select m.id::int as id, m.code, m.sku, m.name, m.generic, m.strength, m.form, m.pack, m.unit, m.pack_size::int as "packSize",
            m.category, m.manufacturer, m.brand, m.rx, m.vat, m.cold_chain as "coldChain", m.cold_box as "coldBox", m.no_samples as "noSamples", m.reorder_level::int as reorder,
            ${levelSql} as "levelNow", m.active,
            to_char(m.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "addedOn", (select name from person where id = m.created_by) as "addedBy"
          from medicine m where m.id = ${id}`,
    ),
    rows<{
      batchId: number;
      batchNo: string;
      expiresOn: string;
      warehouseId: number;
      qty: number;
      unitCost: number | null;
      receivedOn: string | null;
      receivedBy: string | null;
    }>(
      db,
      sql`select b.id::int as "batchId", b.batch_no as "batchNo", ${day("b.expires_on")} as "expiresOn",
            s.warehouse_id::int as "warehouseId", s.qty::int as qty, b.unit_cost::bigint::float8 as "unitCost",
            r.on as "receivedOn", r.by as "receivedBy"
          from batch b join stock s on s.batch_id = b.id
            left join lateral (select to_char(sm.at at time zone 'Asia/Manila', 'YYYY-MM-DD') as on, p.name as by
              from stock_move sm left join person p on p.id = sm.by_person
              where sm.batch_id = b.id and sm.kind = 'receive' order by sm.at, sm.id limit 1) r on true
          where b.medicine_id = ${id} and s.qty > 0
          order by b.expires_on, b.batch_no, s.warehouse_id`,
    ),
    rows<{ buyer: BuyerType; amount: number; pack: number | null }>(
      db,
      sql`select buyer_type as buyer, amount::bigint::float8 as amount, pack_amount::int as pack
          from medicine_price where medicine_id = ${id}`,
    ),
    rows<{ id: number; name: string; amount: number; startsOn: string; endsOn: string }>(
      db,
      sql`select id::int as id, name, amount::bigint::float8 as amount, ${day("starts_on")} as "startsOn", ${day("ends_on")} as "endsOn"
          from promo where medicine_id = ${id} and ends_on >= ${addDays(today, -30)}::date
          order by starts_on desc`,
    ),
    rows<ComingRow>(
      db,
      sql`select * from (
            select p.id::int as "purchaseId", p.code, l.qty::int as qty, w.name as warehouse,
              ${day("p.expected_on")} as "expectedOn", s.name as supplier, (p.expected_on < ${today}::date) as late,
              '/purchases/' || p.id as to
            from purchase_line l
            join purchase p on p.id = l.purchase_id
            join warehouse w on w.id = p.warehouse_id
            join supplier s on s.id = p.supplier_id
            where l.medicine_id = ${id} and p.state = 'ordered'
            union all
            select d.id::int, d.number, (l.qty - coalesce((l.qty_done->>'cancelled')::numeric, 0) - coalesce((l.qty_done->>'received')::numeric, 0))::int, coalesce(w.name, d.fields->>'Warehouse Name', ''),
              ${day("coalesce(d.due_date, d.doc_date)")}, coalesce(s.name, d.party_name, ''), coalesce(d.due_date < ${today}::date, false),
              '/purchases/orders/' || d.id
            from book_doc d join book_line l on l.doc_id = d.id
          left join warehouse w on w.id = d.warehouse_id left join supplier s on s.id = d.supplier_id
          where d.kind = 'purchase_order' and d.status not in ('draft', 'cancelled', 'closed', 'void')
            and l.medicine_id is not null
            and coalesce(d.due_date, d.doc_date) >= ${today}::date - 365
            and l.qty - coalesce((l.qty_done->>'cancelled')::numeric, 0) - coalesce((l.qty_done->>'received')::numeric, 0) > 0
              and l.medicine_id = ${id}
          ) c order by "expectedOn"`,
    ),
    rows<MedicineDetail["moves"][number]>(
      db,
      sql`select v.id::int as id, ${iso("v.at")} as at, v.kind, v.qty::int as qty, b.batch_no as "batchNo",
            w.name as warehouse, v.ref, v.note, p.name as by
          from stock_move v
          join batch b on b.id = v.batch_id
          join warehouse w on w.id = v.warehouse_id
          join person p on p.id = v.by_person
          where v.medicine_id = ${id}
          order by v.at desc, v.id desc
          limit 20`,
    ),
    can.price
      ? rows<MedicineDetail["priceChanges"][number]>(
          db,
          sql`select c.id::int as id, ${iso("c.at")} as at, c.what, c.old_amount::bigint::float8 as old, c.new_amount::bigint::float8 as new, p.name as by
              from price_change c join person p on p.id = c.by_person
              where c.medicine_id = ${id}
              order by c.at desc, c.id desc
              limit 20`,
        )
      : Promise.resolve([]),
    warehouses(db),
    rows<StockNews>(db, newsQuery(sql`n.medicine_id = ${id}`)),
  ]);

  const medicine = found[0];
  if (!medicine) throw new Refusal(404, "not_found", "No such medicine.");
  const { reorder, levelNow, ...facts } = medicine;

  let total = 0;
  let expired = 0;
  let costed = 0;
  let costSum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  const kindAt = new Map(places.map((place) => [place.id, place]));
  const atPharmacies = new Map<number, { warehouseId: number; name: string; customerId: number | null; qty: number }>();
  let consigned = 0;
  const lines = batches.map((batch) => {
    const state = batchState(batch.expiresOn, today);
    const place = kindAt.get(batch.warehouseId);
    if (state === "expired") expired += batch.qty;
    // Physically available is our own shelves'; a pharmacy's pieces are shown apart, by pharmacy.
    else if (!place || place.kind === "own") total += batch.qty;
    else if (place.kind === "consignment") {
      consigned += batch.qty;
      const one = atPharmacies.get(place.id) ?? { warehouseId: place.id, name: place.name, customerId: place.customerId ?? null, qty: 0 };
      one.qty += batch.qty;
      atPharmacies.set(place.id, one);
    }
    if (batch.unitCost !== null) {
      costed += batch.qty;
      costSum += batch.qty * batch.unitCost;
      min = Math.min(min, batch.unitCost);
      max = Math.max(max, batch.unitCost);
    }
    // What a batch cost is shown only to those who may see costs.
    return { ...batch, unitCost: can.cost ? batch.unitCost : null, state };
  });

  // Pieces on placed orders not packed yet: on the shelf, but sold (as the stock list counts them).
  // Each order holding some of it (Zoho's Committed Stock Details): the oldest first, as they are served.
  const holding = await rows<MedicineDetail["promisedTo"][number]>(
    db,
    sql`select o.id::int as id, o.code, c.name as customer, sum(i.qty)::int as qty, o.status,
        to_char(o.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "placedOn"
      from order_item i join sales_order o on o.id = i.order_id join customer c on c.id = o.customer_id
      where i.medicine_id = ${id} and ${PROMISED_ORDER}
      group by o.id, o.code, c.name, o.status, o.created_at order by o.id`,
  );
  const held = { qty: holding.reduce((sum, one) => sum + one.qty, 0), orders: holding.length };
  // Which orders they are is for the desks that see every order; a seller sees the count only.
  const seesOrders = ["inventory", "dispatch", "management", "finance", "ceo", "admin"].includes(me.role);
  return {
    can,
    today,
    warehouses: places,
    // The medicine's own page shows and sets every price list, the Website one with them.
    buyerTypes: PRICE_LISTS,
    medicine: { ...facts, reorderLevel: reorder },
    levelNow,
    status: stockStatus(total, levelNow, total - held.qty),
    total,
    promised: held.qty,
    promisedOrders: held.orders,
    promisedTo: seesOrders ? holding : [],
    consigned,
    atPharmacies: [...atPharmacies.values()].sort((a, b) => b.qty - a.qty),
    registration: await registrationOf(db, id, today),
    // On quotations customers still hold or have accepted, no sales order yet (docs/PLAN.md 38):
    // not held, but what may be asked of the shelf soon.
    quoted: await quotedOf(db, id, seesOrders),
    free: Math.max(0, total - held.qty),
    expired,
    batches: lines,
    cost: can.cost && costed > 0 ? { min, max, average: Math.round(costSum / costed) } : null,
    prices: Object.fromEntries(prices.map((row) => [row.buyer, row.amount])),
    packPrices: Object.fromEntries(
      prices.filter((row) => row.pack !== null).map((row) => [row.buyer, row.pack]),
    ),
    promos: promos.map((promo) => ({
      ...promo,
      state: promo.endsOn < today ? "ended" : promo.startsOn > today ? "later" : "now",
    })),
    offers: await offersOf(db, id),
    coming,
    moves: moves.map((move) => ({ ...move, note: moveNote(me.role, move.note) })),
    priceChanges: changes,
    news,
    canvass: await canvassOf(db, id),
  };
}

/** PCSO's quotations 2 and 3: the other vendors' price for one piece of this medicine. */
export const canvassOf = (db: Runner, medicineId: number) =>
  rows<CanvassPrice>(
    db,
    sql`select slot::int as slot, vendor, amount::bigint::float8 as amount from medicine_canvass
      where medicine_id = ${medicineId} order by slot`,
  );

/**
 * Sets (or, with null, takes off) the other vendors' price for one piece, for PCSO's quotations 2
 * and 3 (Aryan, 26 Nov, as the old CRM). Each change is in the medicine's price log.
 */
export async function setCanvass(
  db: Database,
  me: Me,
  medicineId: number,
  input: Partial<Record<2 | 3, { vendor: string; amount: number } | null>>,
): Promise<void> {
  await db.transaction(async (tx) => {
    await activeMedicine(tx, medicineId);
    const now = new Map((await canvassOf(tx, medicineId)).map((row) => [row.slot, row]));
    for (const slot of [2, 3] as const) {
      if (!(slot in input)) continue;
      const next = input[slot] ?? null;
      const vendor = next?.vendor.trim().replace(/\s+/g, " ") ?? "";
      if (next && !vendor)
        throw new Refusal(400, "invalid", `Type quotation ${slot}'s vendor.`, `vendor${slot}`);
      if (next && (!Number.isInteger(next.amount) || next.amount <= 0))
        throw new Refusal(400, "invalid", `Type quotation ${slot}'s price for one piece.`, `amount${slot}`);
      const old = now.get(slot) ?? null;
      if (!next) {
        if (!old) continue;
        await tx.execute(sql`delete from medicine_canvass where medicine_id = ${medicineId} and slot = ${slot}`);
      } else if (!old || old.vendor !== vendor || old.amount !== next.amount) {
        await tx.execute(
          sql`insert into medicine_canvass (medicine_id, slot, vendor, amount, updated_by)
            values (${medicineId}, ${slot}, ${vendor}, ${next.amount}, ${me.id})
            on conflict (medicine_id, slot) do update set vendor = excluded.vendor, amount = excluded.amount,
              updated_by = excluded.updated_by, updated_at = now()`,
        );
      } else continue;
      await tx.execute(
        sql`insert into price_change (medicine_id, what, old_amount, new_amount, by_person)
          values (${medicineId}, ${`PCSO quotation ${slot}${next ? ` (${vendor})` : ""}`}, ${old?.amount ?? null}, ${next?.amount ?? null}, ${me.id})`,
      );
    }
  });
}

export async function activeMedicine(
  db: Runner,
  id: number,
): Promise<{ id: number; name: string }> {
  const [found] = await rows<{ id: number; name: string; active: boolean }>(
    db,
    sql`select id::int as id, name, active from medicine where id = ${id}`,
  );
  if (!found) throw new Refusal(404, "not_found", "No such medicine.");
  if (!found.active) throw new Refusal(409, "inactive", `${found.name} is no longer in the list.`);
  return found;
}

export async function activeWarehouse(db: Runner, id: number, field: string): Promise<Warehouse> {
  const [found] = await rows<Warehouse>(
    db,
    sql`select id::int as id, code, name from warehouse where id = ${id} and active`,
  );
  if (!found) throw new Refusal(400, "invalid", "Pick a warehouse.", field);
  return found;
}

/** Adds a medicine (id null) or changes one. The same name and strength is never listed twice. */
export async function saveMedicine(
  db: Database,
  id: number | null,
  input: MedicineInput,
  /** Who adds it (kept on a new one); none for seed data. */
  by: number | null = null,
): Promise<number> {
  const name = input.name.trim();
  const strength = clean(input.strength);
  return db.transaction(async (tx) => {
    const twins = await rows<{ id: number }>(
      tx,
      sql`select id::int as id from medicine
          where lower(name) = ${name.toLowerCase()} and lower(coalesce(strength, '')) = ${(strength ?? "").toLowerCase()}
            and id <> ${id ?? 0}`,
    );
    if (twins.length)
      throw new Refusal(
        409,
        "duplicate",
        `${name}${strength ? ` ${strength}` : ""} is already in the list.`,
        "name",
      );

    const sku = clean(input.sku)?.toUpperCase() ?? null;
    if (sku) {
      const taken = await rows<{ name: string }>(
        tx,
        sql`select name from medicine where id <> ${id ?? 0} and (lower(sku) = ${sku.toLowerCase()}
          or id in (select medicine_id from medicine_sku where lower(sku) = ${sku.toLowerCase()}))`,
      );
      if (taken.length)
        throw new Refusal(409, "duplicate", `SKU ${sku} is already ${taken[0]?.name}'s.`, "sku");
    }

    if (id === null) {
      const [made] = await rows<{ id: number }>(
        tx,
        sql`insert into medicine (name, sku, generic, strength, form, pack, unit, pack_size, category, manufacturer, brand, rx, vat, reorder_level, cold_chain, cold_box, created_by)
            values (${name}, ${sku}, ${clean(input.generic)}, ${strength}, ${clean(input.form)}, ${clean(input.pack)},
                    ${clean(input.unit)}, ${input.packSize ?? 1}, ${clean(input.category)}, ${clean(input.manufacturer)}, ${clean(input.brand)},
                    ${input.rx}, ${input.vat}, ${input.reorderLevel}, ${input.coldChain ?? false}, ${input.coldBox ?? false}, ${by})
            returning id::int as id`,
      );
      const madeId = made?.id as number;
      await tx.execute(
        sql`update medicine set code = 'MED-' || lpad(id::text, 5, '0') where id = ${madeId}`,
      );
      if (sku) await tx.execute(sql`insert into medicine_sku (medicine_id, sku) values (${madeId}, ${sku})`);
      return madeId;
    }
    const changed = await rows(
      tx,
      sql`update medicine set name = ${name}, sku = ${sku}, generic = ${clean(input.generic)}, strength = ${strength},
            form = ${clean(input.form)}, pack = ${clean(input.pack)}, unit = ${clean(input.unit)},
            pack_size = ${input.packSize ?? 1},
            category = ${clean(input.category)}, manufacturer = ${clean(input.manufacturer)}, brand = ${clean(input.brand)},
            rx = ${input.rx}, vat = ${input.vat}, reorder_level = ${input.reorderLevel},
            cold_chain = coalesce(${input.coldChain ?? null}::boolean, cold_chain),
            cold_box = coalesce(${input.coldBox ?? null}::boolean, cold_box),
            no_samples = coalesce(${input.noSamples ?? null}::boolean, no_samples)
          where id = ${id} returning id`,
    );
    if (!changed.length) throw new Refusal(404, "not_found", "No such medicine.");
    // Its SKU now is one of the SKUs it goes by (the ones before stay, for its old orders).
    if (sku)
      await tx.execute(
        sql`insert into medicine_sku (medicine_id, sku) select ${id}, ${sku}
          where not exists (select 1 from medicine_sku where lower(sku) = ${sku.toLowerCase()})`,
      );
    return id;
  });
}

// ---------------------------------------------------------------- prices

/**
 * Sets prices, in centavos. `prices` is the price of ONE piece per kind of buyer; `packPrices`
 * is the price of a whole pack where it isn't simply its pieces added up. `null` takes a price
 * off. A pack price given without a piece price sets the piece price from it. Every change is logged.
 */
export async function setPrices(
  db: Database,
  me: Me,
  medicineId: number,
  prices: Partial<Record<BuyerType, number | null>>,
  packPrices: Partial<Record<BuyerType, number | null>> = {},
): Promise<void> {
  await db.transaction(async (tx) => {
    await activeMedicine(tx, medicineId);
    const [{ packSize } = { packSize: 1 }] = await rows<{ packSize: number }>(
      tx,
      sql`select pack_size::int as "packSize" from medicine where id = ${medicineId}`,
    );
    const now = new Map(
      (
        await rows<{ buyer: BuyerType; amount: number; pack: number | null }>(
          tx,
          sql`select buyer_type as buyer, amount::bigint::float8 as amount, pack_amount::int as pack
              from medicine_price where medicine_id = ${medicineId} for update`,
        )
      ).map((row) => [row.buyer, row]),
    );
    const log = (what: string, old: number | null, next: number | null) =>
      tx.execute(
        sql`insert into price_change (medicine_id, what, old_amount, new_amount, by_person)
            values (${medicineId}, ${what}, ${old}, ${next}, ${me.id})`,
      );

    for (const { key } of PRICE_LISTS) {
      const old = now.get(key);
      const oldPiece = old?.amount ?? null;
      const oldPack = old?.pack ?? null;
      let pack = key in packPrices ? (packPrices[key] ?? null) : oldPack;
      let piece = key in prices ? (prices[key] ?? null) : oldPiece;
      // A pack price alone says what one piece costs.
      if (piece === null && pack !== null && key in packPrices) piece = Math.round(pack / packSize);
      // No piece price: this buyer isn't sold to, so there is no pack price either.
      if (piece === null) pack = null;
      if (piece === oldPiece && pack === oldPack) continue;

      if (piece === null)
        await tx.execute(
          sql`delete from medicine_price where medicine_id = ${medicineId} and buyer_type = ${key}`,
        );
      else
        await tx.execute(
          sql`insert into medicine_price (medicine_id, buyer_type, amount, pack_amount)
              values (${medicineId}, ${key}, ${piece}, ${pack})
              on conflict (medicine_id, buyer_type) do update set amount = excluded.amount, pack_amount = excluded.pack_amount`,
        );
      if (piece !== oldPiece) await log(`${buyerLabel(key)} price`, oldPiece, piece);
      if (pack !== oldPack) await log(`${buyerLabel(key)} price, whole pack`, oldPack, pack);
    }
  });
}

export async function addPromo(
  db: Database,
  me: Me,
  medicineId: number,
  input: { name: string; amount: number; startsOn: string; endsOn: string },
): Promise<void> {
  if (input.endsOn < input.startsOn)
    throw new Refusal(400, "invalid", "The promo can't end before it starts.", "endsOn");
  if (input.endsOn < todayManila())
    throw new Refusal(400, "invalid", "That end date has already passed.", "endsOn");
  await db.transaction(async (tx) => {
    await activeMedicine(tx, medicineId);
    await tx.execute(
      sql`insert into promo (medicine_id, name, amount, starts_on, ends_on, created_by)
          values (${medicineId}, ${input.name.trim()}, ${input.amount}, ${input.startsOn}::date, ${input.endsOn}::date, ${me.id})`,
    );
    await tx.execute(
      sql`insert into price_change (medicine_id, what, old_amount, new_amount, by_person)
          values (${medicineId}, ${`Promo "${input.name.trim()}" ${input.startsOn} to ${input.endsOn}`}, null, ${input.amount}, ${me.id})`,
    );
  });
}

/** Ends a promo as of yesterday (a promo not yet started never runs). */
export async function endPromo(db: Database, me: Me, promoId: number): Promise<void> {
  const yesterday = addDays(todayManila(), -1);
  await db.transaction(async (tx) => {
    const [promo] = await rows<{ medicine: number; name: string; amount: number; endsOn: string }>(
      tx,
      sql`select medicine_id::int as medicine, name, amount::bigint::float8 as amount, ${day("ends_on")} as "endsOn"
          from promo where id = ${promoId} for update`,
    );
    if (!promo) throw new Refusal(404, "not_found", "No such promo.");
    if (promo.endsOn <= yesterday) return;
    await tx.execute(
      sql`update promo set ends_on = ${yesterday}::date, starts_on = least(starts_on, ${yesterday}::date) where id = ${promoId}`,
    );
    await tx.execute(
      sql`insert into price_change (medicine_id, what, old_amount, new_amount, by_person)
          values (${promo.medicine}, ${`Promo "${promo.name}" ended`}, ${promo.amount}, null, ${me.id})`,
    );
  });
}

// ---------------------------------------------------------------- the shelf

export async function putIn(
  tx: Runner,
  batchId: number,
  warehouseId: number,
  qty: number,
): Promise<void> {
  await tx.execute(
    sql`insert into stock (batch_id, warehouse_id, qty) values (${batchId}, ${warehouseId}, ${qty})
        on conflict (batch_id, warehouse_id) do update set qty = stock.qty + excluded.qty`,
  );
}

/** Takes pieces off the shelf only if they are all there: two people can't take the same ones. */
export async function takeOut(
  tx: Runner,
  batchId: number,
  warehouseId: number,
  qty: number,
): Promise<void> {
  const done = await rows(
    tx,
    sql`update stock set qty = qty - ${qty}
        where batch_id = ${batchId} and warehouse_id = ${warehouseId} and qty >= ${qty}
        returning qty`,
  );
  if (!done.length)
    throw new Refusal(
      409,
      "short",
      "There isn't that much of this batch in that warehouse.",
      "qty",
    );
}

export async function logMove(
  tx: Runner,
  move: {
    medicineId: number;
    batchId: number;
    warehouseId: number;
    qty: number;
    kind: "receive" | "move_out" | "move_in" | "count" | "deliver" | "return";
    ref?: string | null;
    note?: string | null;
    by: number;
  },
): Promise<void> {
  await tx.execute(
    sql`insert into stock_move (medicine_id, batch_id, warehouse_id, qty, kind, ref, note, by_person)
        values (${move.medicineId}, ${move.batchId}, ${move.warehouseId}, ${move.qty}, ${move.kind},
                ${move.ref ?? null}, ${move.note ?? null}, ${move.by})`,
  );
}

export type ReceiveInput = {
  medicineId: number;
  warehouseId: number;
  batchNo: string;
  expiresOn: string;
  qty: number;
  ref?: string | null;
  note?: string | null;
  /** What one piece cost to land, in centavos, when it is known. */
  unitCost?: number | null;
};

/**
 * Stock put on the shelf without a purchase: opening stock, or a correction. Stock bought
 * from a supplier is received on its purchase, which works out what it cost to land.
 */
export async function receiveStock(
  db: Database,
  me: Me,
  input: ReceiveInput,
): Promise<{ batchId: number }> {
  const today = todayManila();
  const batchNo = input.batchNo.trim().toUpperCase();
  if (input.expiresOn < today)
    throw new Refusal(
      400,
      "invalid",
      "This batch has already expired. Expired stock isn't received.",
      "expiresOn",
    );
  if (expiryTooFar(input.expiresOn, today)) throw new Refusal(400, "invalid", EXPIRY_TOO_FAR, "expiresOn");

  return db.transaction(async (tx) => {
    await activeMedicine(tx, input.medicineId);
    await activeWarehouse(tx, input.warehouseId, "warehouseId");

    let [batch] = await rows<{ id: number; expiresOn: string }>(
      tx,
      sql`select id::int as id, ${day("expires_on")} as "expiresOn" from batch
          where medicine_id = ${input.medicineId} and batch_no = ${batchNo}`,
    );
    if (batch && batch.expiresOn !== input.expiresOn)
      throw new Refusal(
        409,
        "batch_differs",
        `Batch ${batchNo} is already on file with expiry ${batch.expiresOn}. Check the box.`,
        "expiresOn",
      );
    if (!batch)
      [batch] = await rows<{ id: number; expiresOn: string }>(
        tx,
        sql`insert into batch (medicine_id, batch_no, expires_on, unit_cost)
            values (${input.medicineId}, ${batchNo}, ${input.expiresOn}::date, ${input.unitCost ?? null})
            returning id::int as id, ${day("expires_on")} as "expiresOn"`,
      );
    const batchId = batch?.id as number;
    const ref = clean(input.ref);

    await putIn(tx, batchId, input.warehouseId, input.qty);
    await logMove(tx, {
      medicineId: input.medicineId,
      batchId,
      warehouseId: input.warehouseId,
      qty: input.qty,
      kind: "receive",
      ref,
      note: clean(input.note),
      by: me.id,
    });
    return { batchId };
  });
}

async function batchOf(tx: Runner, batchId: number): Promise<{ id: number; medicineId: number }> {
  const [batch] = await rows<{ id: number; medicineId: number }>(
    tx,
    sql`select id::int as id, medicine_id::int as "medicineId" from batch where id = ${batchId}`,
  );
  if (!batch) throw new Refusal(400, "invalid", "Pick a batch.", "batchId");
  return batch;
}

/** Moves pieces of one batch from one warehouse to another. */
export async function moveStock(
  db: Database,
  me: Me,
  input: {
    batchId: number;
    fromWarehouseId: number;
    toWarehouseId: number;
    qty: number;
    note?: string | null;
    /** One transfer of several lines shares one reference (14 Dec). */
    ref?: string;
  },
): Promise<void> {
  if (input.fromWarehouseId === input.toWarehouseId)
    throw new Refusal(400, "invalid", "Pick a different warehouse to move it to.", "toWarehouseId");
  await db.transaction(async (tx) => {
    const batch = await batchOf(tx, input.batchId);
    await activeWarehouse(tx, input.fromWarehouseId, "fromWarehouseId");
    await activeWarehouse(tx, input.toWarehouseId, "toWarehouseId");
    const ref = input.ref ?? `MOVE-${randomUUID().slice(0, 8).toUpperCase()}`;
    const shared = {
      medicineId: batch.medicineId,
      batchId: batch.id,
      ref,
      note: clean(input.note),
      by: me.id,
    };
    await takeOut(tx, batch.id, input.fromWarehouseId, input.qty);
    await logMove(tx, {
      ...shared,
      warehouseId: input.fromWarehouseId,
      qty: -input.qty,
      kind: "move_out",
    });
    await putIn(tx, batch.id, input.toWarehouseId, input.qty);
    await logMove(tx, {
      ...shared,
      warehouseId: input.toWarehouseId,
      qty: input.qty,
      kind: "move_in",
    });
  });
}

/** A stock count: the shelf is set to what was counted; a difference needs its reason. */
export async function countStock(
  db: Database,
  me: Me,
  input: { batchId: number; warehouseId: number; counted: number; reason?: string | null },
): Promise<{ difference: number }> {
  return db.transaction(async (tx) => {
    const batch = await batchOf(tx, input.batchId);
    await activeWarehouse(tx, input.warehouseId, "warehouseId");
    const [shelf] = await rows<{ qty: number }>(
      tx,
      sql`select qty::int as qty from stock where batch_id = ${batch.id} and warehouse_id = ${input.warehouseId} for update`,
    );
    const difference = input.counted - (shelf?.qty ?? 0);
    if (difference === 0) return { difference };
    const reason = clean(input.reason);
    if (!reason)
      throw new Refusal(400, "invalid", "Say why the count differs from the system.", "reason");
    if (difference > 0) await putIn(tx, batch.id, input.warehouseId, difference);
    else await takeOut(tx, batch.id, input.warehouseId, -difference);
    await logMove(tx, {
      medicineId: batch.medicineId,
      batchId: batch.id,
      warehouseId: input.warehouseId,
      qty: difference,
      kind: "count",
      note: reason,
      by: me.id,
    });
    return { difference };
  });
}

/** Several lines saved as one, as Zoho files an adjustment or a transfer (14 Dec: one medicine at
 *  a time, picked from a list of 248): every line or none. A refused line says which one it is. */
async function eachLine<T>(lines: T[], work: (line: T) => Promise<unknown>): Promise<void> {
  for (const [at, line] of lines.entries()) {
    try {
      await work(line);
    } catch (error) {
      if (error instanceof Refusal && lines.length > 1)
        throw new Refusal(error.status, error.code, `Line ${at + 1}: ${error.message}`, `lines.${at}.${error.field ?? "qty"}`);
      throw error;
    }
  }
}

/** A transfer of several medicines from one warehouse to another, under one reference. */
export async function moveMany(
  db: Database,
  me: Me,
  input: { fromWarehouseId: number; toWarehouseId: number; note?: string | null; lines: { batchId: number; qty: number }[] },
): Promise<{ ref: string }> {
  const ref = `MOVE-${randomUUID().slice(0, 8).toUpperCase()}`;
  await db.transaction(async (tx) => {
    const inner = tx as unknown as Database;
    await eachLine(input.lines, (line) =>
      moveStock(inner, me, { ...line, fromWarehouseId: input.fromWarehouseId, toWarehouseId: input.toWarehouseId, note: input.note, ref }),
    );
  });
  return { ref };
}

/** An adjustment of several batches counted in one warehouse; one reason for the differences. */
export async function countMany(
  db: Database,
  me: Me,
  input: { warehouseId: number; reason?: string | null; lines: { batchId: number; counted: number }[] },
): Promise<{ changed: number; added: boolean }> {
  let changed = 0;
  let added = false;
  await db.transaction(async (tx) => {
    const inner = tx as unknown as Database;
    await eachLine(input.lines, async (line) => {
      const { difference } = await countStock(inner, me, { ...line, warehouseId: input.warehouseId, reason: input.reason });
      if (difference !== 0) changed += 1;
      if (difference > 0) added = true;
    });
  });
  return { changed, added };
}

// ---------------------------------------------------------------- stock news

/** One open notice per medicine: a new one replaces the one before. */
export async function postNews(
  db: Database,
  me: Me,
  input: { medicineId: number; kind: NewsKind; message?: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    await activeMedicine(tx, input.medicineId);
    await tx.execute(
      sql`update stock_news set closed_at = now() where medicine_id = ${input.medicineId} and closed_at is null`,
    );
    await tx.execute(
      sql`insert into stock_news (medicine_id, kind, message, by_person)
          values (${input.medicineId}, ${input.kind}, ${clean(input.message)}, ${me.id})`,
    );
  });
}

export async function closeNews(db: Database, id: number): Promise<void> {
  await db.execute(
    sql`update stock_news set closed_at = now() where id = ${id} and closed_at is null`,
  );
}
