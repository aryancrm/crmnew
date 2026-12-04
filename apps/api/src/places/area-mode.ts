// The HQ switch (Aryan, 30 Nov 2026: "end the HQ system completely, but save it first; if my boss
// doesn't like it we bring it back, or a switch between the two"): the CEO chooses whether a seat's
// area is named and decided by its HQ (as before) or by the places split to it on the Territory Map.
// Kept with the company (`setting` 'area_mode'), with who changed it and when; nothing is deleted
// either way: the HQs, their names and towns stay.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { iso } from "../inventory/service";
import type { AreaModeState, Me } from "../types";
import { forgetAreaNames } from "./area-names";

export type AreaMode = "hq" | "map";

/** How areas are named and decided now: by the map, always (2 Dec, the revamp's phase 3: "the
 *  map's territories everywhere in place of the HQ names; the switch goes, the old HQs kept"). A
 *  seat with no places yet keeps its HQ's name (area-names.ts). The setting stays, unread. */
export async function areaMode(_db: Pick<Database, "execute">): Promise<AreaMode> {
  return "map";
}

export async function areaModeState(db: Database): Promise<AreaModeState> {
  const [found] = await rows<{ mode: string | null; by: string | null; at: string | null }>(
    db,
    sql`select s.value->>'mode' as mode, p.name as by, ${iso("s.updated_at")} as at from setting s left join person p on p.id = s.updated_by where s.key = 'area_mode'`,
  );
  return { mode: "map", by: found?.by ?? null, at: found?.by ? (found.at ?? null) : null };
}

/** The CEO switches how areas are named and decided. */
export async function setAreaMode(db: Database, me: Me, mode: AreaMode): Promise<void> {
  allow(me, ["ceo"], "switch how areas are named");
  await db.execute(
    sql`insert into setting (key, value, updated_by, updated_at) values ('area_mode', ${JSON.stringify({ mode })}::jsonb, ${me.id}, now())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
  );
  forgetAreaNames();
}
