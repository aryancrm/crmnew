// Government Bidding's product list (the bidding team, 3 Dec 2026), as the team's old system had a
// Product List: the medicines the tenders are screened against, with their generic name, brand and
// dosage, and the stock we have of each. The same medicines the robot looks for (finder.ts,
// papers.ts): our active medicines with a generic name it can look for. Read only: the medicines
// themselves are kept in Inventory.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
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

export async function bidProducts(db: Database, me: Me): Promise<BidProduct[]> {
  if (!(await recordsTenders(db, me))) throw new Refusal(403, "not_allowed", "The product list is the bidding team's.");
  const today = sql`(now() at time zone 'Asia/Manila')::date`;
  const medicines = await rows<BidProduct>(
    db,
    sql`select m.id::int as id, trim(m.generic) as generic,
        coalesce(nullif(trim(m.brand), ''), m.name) as brand, nullif(trim(m.strength), '') as dosage,
        coalesce((select sum(s.qty) from stock s join batch b on b.id = s.batch_id
          where b.medicine_id = m.id and b.expires_on >= ${today}), 0)::int as stock
      from medicine m
      where m.active and coalesce(trim(m.generic), '') <> ''
      order by lower(trim(m.generic)), lower(m.strength), m.id`,
  );
  return medicines.filter((one) => lookedFor(moleculeName(one.generic)));
}
