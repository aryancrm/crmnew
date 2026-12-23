// Government Bidding's product list (the bidding team, 3 Dec 2026), as the team's old system had a
// Product List: the medicines the tenders are screened against, with their generic name, brand and
// dosage, and the stock we have of each. The same medicines the robot looks for (finder.ts,
// papers.ts): our active medicines with a generic name it can look for. Read only: the medicines
// themselves are kept in Inventory.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { OWN_SHELF } from "../inventory/rules";
import type { Me } from "../types";
import { lookedFor, moleculeName } from "./finder";
import { recordsTenders } from "./service";

export type BidProduct = {
  id: number;
  generic: string;
  brand: string;
  dosage: string | null;
  /** Pieces on hand that have not expired, in every warehouse (as the stock pages count them). */
  stock: number;
};

/** The list, and the counts the old page showed on top: the molecules tenders are screened for, and
 *  the medicines no longer screened for (made inactive in Inventory, kept). */
export async function bidProducts(db: Database, me: Me): Promise<{ products: BidProduct[]; molecules: number; archived: number }> {
  const products = await screenedFor(db, me);
  const molecules = new Set(products.map((one) => moleculeName(one.generic).toLowerCase())).size;
  const archived = (
    await rows<{ generic: string }>(db, sql`select generic from medicine where not active and coalesce(trim(generic), '') <> ''`)
  ).filter((one) => lookedFor(moleculeName(one.generic))).length;
  return { products, molecules, archived };
}

async function screenedFor(db: Database, me: Me): Promise<BidProduct[]> {
  if (!(await recordsTenders(db, me))) throw new Refusal(403, "not_allowed", "The product list is the bidding team's.");
  const today = sql`(now() at time zone 'Asia/Manila')::date`;
  const medicines = await rows<BidProduct>(
    db,
    sql`select m.id::int as id, trim(m.generic) as generic,
        coalesce(nullif(trim(m.brand), ''), m.name) as brand, nullif(trim(m.strength), '') as dosage,
        coalesce((select sum(s.qty) from stock s join batch b on b.id = s.batch_id
          where b.medicine_id = m.id and b.expires_on >= ${today} and ${OWN_SHELF}), 0)::int as stock
      from medicine m
      where m.active and coalesce(trim(m.generic), '') <> ''
      order by lower(trim(m.generic)), lower(m.strength), m.id`,
  );
  return medicines.filter((one) => lookedFor(moleculeName(one.generic)));
}
