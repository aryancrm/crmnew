// Zoho's salespeople tied to seats, for the setup scripts (scripts/load-target-sheet.ts,
// scripts/onboard-company.ts). Zoho names a salesperson on each order ("HOS | PASAY"), not on the
// customer; each customer's Zoho contacts keep the salesperson of their latest order
// (zoho_contact.seller). Tying a salesperson to a seat puts the customers they last sold to under
// that seat's area, so its holder, their coach and their channel see them. Tied again, the
// customers move with it; untied, they go back to no area. A customer put in an area by hand is not
// moved. (The Admin panel's page for it is gone, 1 Dec: customers come in by import.)

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { ACCOUNT_ROLES } from "../org/service";
import type { Me } from "../types";

/** Each customer's salesperson in Zoho: the one on the latest order across their contacts. */
const latestSeller = sql`(select distinct on (z.customer_id) z.customer_id, z.seller, z.seller_on
  from zoho_contact z where z.seller is not null order by z.customer_id, z.seller_on desc nulls last)`;

/** Ties a Zoho salesperson to a seat (or unties it) and moves their customers with it. */
export async function tieZohoSeller(
  db: Database,
  me: Me,
  name: string,
  seatId: number | null,
): Promise<{ moved: number }> {
  allow(me, ACCOUNT_ROLES, "tie the old system's salespeople to seats");
  return db.transaction(async (tx) => {
    const [known] = await rows<{ name: string }>(tx, sql`select seller as name from zoho_contact where seller = ${name} limit 1`);
    if (!known) throw new Refusal(404, "not_found", "No such salesperson in the old system's orders.");
    const [area] = seatId
      ? await rows<{ id: number | null }>(tx, sql`select area_id::int as id from seat where id = ${seatId} and active`)
      : [{ id: null }];
    if (seatId && !area) throw new Refusal(400, "invalid", "Pick a seat.", "seatId");
    if (seatId && !area?.id) throw new Refusal(400, "invalid", "That seat has no area to put customers in.", "seatId");
    const [before] = await rows<{ area: number | null }>(
      tx,
      sql`select s.area_id::int as area from zoho_seller z join seat s on s.id = z.seat_id where z.name = ${name}`,
    );
    await tx.execute(
      sql`insert into zoho_seller (name, seat_id, set_by, set_at) values (${name}, ${seatId}, ${me.id}, now())
        on conflict (name) do update set seat_id = excluded.seat_id, set_by = excluded.set_by, set_at = excluded.set_at`,
    );
    // The customers this salesperson last sold to: in no area yet, or in the area this
    // salesperson's seat had before (so a re-tie moves them, and nothing put by hand moves).
    const moved = await rows<{ id: number }>(
      tx,
      sql`update customer c set area_id = ${area?.id ?? null}
        from ${latestSeller} s
        where s.customer_id = c.id and s.seller = ${name}
          and (c.area_id is null ${before?.area ? sql`or c.area_id = ${before.area}` : sql``})
          and c.area_id is distinct from ${area?.id ?? null}
        returning c.id::int as id`,
    );
    return { moved: moved.length };
  });
}
