// Doctors and hospitals follow the map (Aryan, 30 Nov 2026: "yes, follow the map"; PLACES-PLAN.md
// phase C). A doctor's or hospital's town belongs to one business (the CEO's narrowest grant) and,
// within it, to the territory its head split it to (the narrowest split to one of that business's
// seats): the customer is that seat's HQ. Moved when its town changes, when a head splits or moves
// a place, when the CEO gives a place to another business. A place taken back leaves its customers
// where they were. Every move is kept (`customer_move`); orders already placed keep their seat.

import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { chainOf } from "./holders";

/** The kinds the map moves: the field's doctors and hospitals (not patients, drugstores, distributors). */
export const MAP_KINDS = ["doctor", "hospital"] as const;

type Split = { code: string; seat: number; area: number | null; business: number | null };

/** Each unit's business (itself or its nearest 'business' ancestor). */
const BUSINESS_OF = sql`with recursive up as (
    select u.id as unit, u.id, u.parent_id, u.kind from org_unit u
    union all
    select up.unit, p.id, p.parent_id, p.kind from up join org_unit p on p.id = up.parent_id where up.kind <> 'business'
  ), business_of as (select unit, id as business from up where kind = 'business')`;

async function mapNow(db: Runner): Promise<{ grants: Map<string, number>; splits: Split[] }> {
  const [grants, splits] = await Promise.all([
    rows<{ code: string; unit: number }>(db, sql`select place_code as code, unit_id::int as unit from place_grant where ended_at is null`),
    rows<Split>(
      db,
      sql`${BUSINESS_OF}
        select ps.place_code as code, ps.seat_id::int as seat, s.area_id::int as area, b.business::int as business
        from place_seat ps join seat s on s.id = ps.seat_id and s.active left join business_of b on b.unit = s.unit_id
        where ps.ended_at is null`,
    ),
  ]);
  return { grants: new Map(grants.map((one) => [one.code, one.unit])), splits };
}

/** The business a place is in now: its own grant, else its province's, else its region's. */
function businessIn(grants: Map<string, number>, code: string): number | null {
  for (const one of chainOf(code)) {
    const unit = grants.get(one);
    if (unit !== undefined) return unit;
  }
  return null;
}

/** The territory a town lies in: the narrowest split, within the town's business, to a seat with an HQ. */
export function territoryOfTown(map: { grants: Map<string, number>; splits: Split[] }, town: string): Split | null {
  const business = businessIn(map.grants, town);
  if (business === null) return null;
  for (const one of chainOf(town)) {
    const split = map.splits.find((row) => row.code === one && row.business === business);
    if (split) return split.area === null ? null : split;
  }
  return null;
}

/** Ends the splits whose seat is no longer in its place's business (the CEO gave it to another). */
export async function endStaleSplits(db: Runner, byPerson: number): Promise<void> {
  const map = await mapNow(db);
  const stale = map.splits.filter((one) => one.business !== businessIn(map.grants, one.code));
  for (const one of stale)
    await db.execute(
      sql`update place_seat set ended_at = now(), ended_by = ${byPerson} where place_code = ${one.code} and seat_id = ${one.seat} and ended_at is null`,
    );
}

/**
 * Puts each doctor and hospital (or one customer) in the territory the map gives its town; returns
 * how many moved. `why`: 'map' when a place was split or moved, 'town' when the customer's own town
 * changed.
 */
export async function followMap(
  db: Runner,
  byPerson: number,
  /** `added`: a customer just added takes its territory with no move to keep. */
  options: { customerId?: number; why?: "map" | "town"; added?: boolean } = {},
): Promise<number> {
  const map = await mapNow(db);
  const customers = await rows<{ id: number; town: string; area: number | null; seat: number | null }>(
    db,
    sql`select id::int as id, town_code as town, area_id::int as area, map_seat_id::int as seat from customer
      where active and town_code is not null and kind in ('doctor', 'hospital')
        ${options.customerId === undefined ? sql`` : sql`and id = ${options.customerId}`}`,
  );
  let moved = 0;
  for (const one of customers) {
    const split = territoryOfTown(map, one.town);
    const seat = split?.seat ?? null;
    if (seat === one.seat && (split === null || split.area === one.area)) continue;
    if (split) {
      await db.execute(sql`update customer set map_seat_id = ${split.seat}, area_id = ${split.area} where id = ${one.id}`);
      if (split.area !== one.area) {
        moved += 1;
        if (!options.added)
          await db.execute(
            sql`insert into customer_move (customer_id, from_area, to_area, place_code, why, by_person)
              values (${one.id}, ${one.area}, ${split.area}, ${split.code}, ${options.why ?? "map"}, ${byPerson})`,
          );
      }
    } else {
      // Its place taken back, or its town no longer in a territory: it stays in its HQ.
      await db.execute(sql`update customer set map_seat_id = null where id = ${one.id}`);
    }
  }
  return moved;
}
