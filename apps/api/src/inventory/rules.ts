import { sql } from "drizzle-orm";
// Inventory's fixed lists and small rules, with no database in them.

import type { Role } from "../people/roles";
import type { BuyerType, InventoryCan, Me, StockStatus } from "../types";

export const BUYER_TYPES: { key: BuyerType; label: string }[] = [
  { key: "patient", label: "Patient" },
  { key: "hospital", label: "Hospital" },
  { key: "doctor", label: "Doctor" },
  { key: "distributor", label: "Distributor" },
  { key: "drugstore", label: "Drugstore" },
];
// No Bidding price (12 Dec, the developer): a bid's price is set for each tender by the bidding
// team, approved, and the lowest wins; it is the tender's (tender_line), never a list price. The
// rows kept from the old price sheet stay as history and are offered nowhere.

/** The price lists a medicine keeps: one for each kind of buyer, and the Website list — what the
 *  company's websites sell it for (Aryan, 13 Dec). The Website list is no kind of buyer: it is
 *  set with the other prices in Inventory and offered on no order form; a website's order is
 *  priced from it and the stock link sends it to the website. */
export const WEBSITE_PRICE = "website" as const;
export const PRICE_LISTS: { key: BuyerType; label: string }[] = [
  ...BUYER_TYPES,
  { key: WEBSITE_PRICE, label: "Website" },
];

export const buyerLabel = (key: string) =>
  PRICE_LISTS.find((type) => type.key === key)?.label ?? key;

/** Who receives, moves and counts stock, and posts stock news. */
export const STOCK_ROLES: readonly Role[] = ["inventory", "dispatch"];
/** Who adds a medicine or changes its details. */
export const CATALOGUE_ROLES: readonly Role[] = ["inventory"];
/** Who buys: suppliers and purchases. */
export const PURCHASE_ROLES: readonly Role[] = ["inventory"];
/** Who sees what a medicine cost to land, and so the margin. Sellers never do. */
export const COST_ROLES: readonly Role[] = ["inventory", "management", "finance", "ceo", "admin"];
/** Who changes prices, promos and offers (Aryan, 14 Dec: "the Inventory person adds all the
 *  prices; Management has nothing to do with it"). The CEO keeps it. */
export const PRICE_ROLES: readonly Role[] = ["inventory", "ceo"];
/** Who never looks at the stock (26 Nov): HR's work is people, leave and pay, not medicines. */
export const NO_STOCK_ROLES: readonly Role[] = ["hr"];

export function inventoryCan(me: Me): InventoryCan {
  return {
    stock: STOCK_ROLES.includes(me.role),
    catalogue: CATALOGUE_ROLES.includes(me.role),
    price: PRICE_ROLES.includes(me.role),
    purchase: PURCHASE_ROLES.includes(me.role),
    cost: COST_ROLES.includes(me.role),
  };
}

/** A medicine's name with its strength, said once (29 Nov, the walk: "AnnaGet 1mg 1mg", "AzaGet 200
 *  200mg", "zinacef 500mg 500mg": some names already carry the strength). The strength is added only
 *  when the name doesn't end with it; a name ending in the strength's number ("AzaGet 200" with
 *  "200mg") takes the strength's unit in its place. The data stays as Inventory typed it. The
 *  screens' twin is apps/web/src/inventory/names.ts; the database's, for a list made in SQL, is
 *  medicine_label(name, strength) (migration 0176): the three say one label.
 *  The full check (29 Nov): nor when the name has it as its own words anywhere ("AnnaGet 1mg
 *  tablet" + "1mg"), never as part of another number ("AmloGet 15mg tab" + "5mg" adds it). */
export function medicineLabel(name: string, strength: string | null | undefined): string {
  const named = name.trim();
  const strong = (strength ?? "").trim();
  if (!strong) return named;
  const flat = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  if (flat(named).endsWith(flat(strong))) return named;
  const target = flat(strong);
  const words = named.toLowerCase().split(/\s+/);
  for (let first = 0; first < words.length; first++) {
    let run = "";
    for (let next = first; next < words.length && run.length < target.length; next++) run += words[next];
    if (run === target) return named;
  }
  const lead = /^\d+(?:[.,]\d+)?/.exec(strong)?.[0];
  if (lead && (named === lead || named.endsWith(` ${lead}`))) return `${named.slice(0, named.length - lead.length).trimEnd()} ${strong}`.trim();
  return `${named} ${strong}`;
}

/** Days before expiry at which a batch is flagged. */
/** Our own warehouses, the only ones stock is sold and shipped from (16 Dec): a pharmacy's stock
 *  (consignment) and stock not for sale (expired, damaged) are kept apart. `s` is the stock row.
 *  Use as `and ${OWN_SHELF}` wherever "physically available" is counted. */
export const OWN_SHELF = sql`s.warehouse_id in (select ow.id from warehouse ow where ow.kind = 'own')`;
export const WAREHOUSE_KINDS = ["own", "consignment", "held"] as const;
export type WarehouseKind = (typeof WAREHOUSE_KINDS)[number];

export const EXPIRING_DAYS = 90;

/** Today in Manila, "YYYY-MM-DD": the business's day, whatever the server's clock says. */
export function todayManila(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Out at zero sellable pieces; low at or under the reorder level (when one is set). */
/** The stock level a medicine is reordered at (1 Dec, Aryan: "medicine stock can be automated"):
 *  the level typed on the medicine, else worked out from how fast it goes, 45 days of what was
 *  delivered over the last 90 (only 4 of 248 medicines had a level typed, so "Low on stock" and
 *  the purchase board's "to reorder" never spoke). A medicine nobody bought lately has none: its
 *  "out of stock" still shows. `m` is the medicine's alias. Pieces, as the shelf counts them. */
export const AUTO_COVER_DAYS = 45;
export const AUTO_SALES_DAYS = 90;
export const levelSql = sql`(case when m.reorder_level > 0 then m.reorder_level
    else ceil(coalesce((select sum(-sm.qty) from stock_move sm where sm.medicine_id = m.id and sm.kind = 'deliver'
      and sm.at >= now() - (${AUTO_SALES_DAYS}::int * interval '1 day')), 0) * ${AUTO_COVER_DAYS}::float8 / ${AUTO_SALES_DAYS}::float8) end)::int`;

/** Out: nothing sellable on the shelf. Low: what is free to sell (the shelf less the pieces promised
 *  to placed orders) is at or under its level: the one rule of every page, the purchase board's
 *  "Buy again" included (14 Dec: the tile read 0 low while "To reorder" listed 3 and "Buy again" 4). */
export function stockStatus(sellable: number, reorderLevel: number, free: number = sellable): StockStatus {
  if (sellable <= 0) return "out";
  if (reorderLevel > 0 && free <= reorderLevel) return "low";
  return "ok";
}

export function batchState(expiresOn: string, today: string): "ok" | "soon" | "expired" {
  if (expiresOn < today) return "expired";
  return expiresOn <= addDays(today, EXPIRING_DAYS) ? "soon" : "ok";
}

/** An expiry year typed wrong (2999, the audit of 22 Dec 2026, L7): no medicine lasts 15 years. */
export const expiryTooFar = (expiresOn: string, today: string): boolean =>
  Number(expiresOn.slice(0, 4)) > Number(today.slice(0, 4)) + 15;
/** Who reads for whom a pack left the shelf. Everyone else reads "Packed for an order": a medicine's
 *  last moves named every customer and patient to anyone who opened it (25 Dec 2026). */
const READS_PACKED_FOR: ReadonlySet<string> = new Set(["ceo", "admin", "management", "finance", "dispatch", "inventory"]);
export const moveNote = (role: string, note: string | null): string | null =>
  note && !READS_PACKED_FOR.has(role) ? note.replace(/^Packed for [\s\S]+$/, "Packed for an order") : note;

export const EXPIRY_TOO_FAR = "That expiry date is more than 15 years away. Check the year on the box.";
