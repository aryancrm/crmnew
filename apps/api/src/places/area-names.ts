// Areas named by their places on the Territory Map (Aryan, 30 Nov: "end HQs completely"; the HQ
// switch, phase 2). In map mode, an HQ's name ("RX | TAFT") gives way to the places its seat holds
// on the map ("Manila, Pasay"); a seat with none yet: "no places yet". Kept in memory per company
// and read again when a place is given or split, or the switch is pressed (and at most a minute old),
// so the one naming helper (team/hq-name.ts) stays as quick as before. In HQ mode nothing changes.

import { sql } from "drizzle-orm";
import { companyKey } from "../companies/context";
import { type Database, rows } from "../db/index";
import type { AreaNames } from "../types";
import { areaMode } from "./area-mode";
import { placeByCode } from "./psgc";

/** A seat with no places on the map yet, in map mode. */
export const NO_PLACES = "no places yet";
const FRESH_MS = 60_000;

type Kept = { at: number; mode: "hq" | "map"; names: Map<string, string> };
const kept = new Map<string, Kept>();
const KEY = "area-names";

/** "Region VII (Central Visayas)" → "Central Visayas"; a city or province by its name. */
function placeWord(code: string): string | null {
  const place = placeByCode(code);
  if (!place) return null;
  if (place.level === "region") return /^Region [IVX]+(?:-[AB])? \((.+)\)$/.exec(place.name)?.[1] ?? place.name.replace(/ \((NCR|CAR|NIR|BARMM)\)$/, "");
  // "City of Muntinlupa" → "Muntinlupa" (2 Dec: the names ran long in every list).
  return place.name.replace(/^City of /, "");
}

/** Each area's places, by its name: "Manila, Pasay"; three named, the rest counted ("+2"). */
async function namesNow(db: Database): Promise<Map<string, string>> {
  const found = await rows<{ area: string; codes: string[] }>(
    db,
    sql`select a.name as area, coalesce(array_agg(ps.place_code order by ps.place_code) filter (where ps.place_code is not null), '{}') as codes
      from area a join seat s on s.area_id = a.id and s.active
        left join place_seat ps on ps.seat_id = s.id and ps.ended_at is null
      group by a.name`,
  );
  return new Map(
    found.map((one) => {
      const words = [...new Set(one.codes.map(placeWord).filter((word): word is string => Boolean(word)))];
      const label = words.length ? `${words.slice(0, 3).join(", ")}${words.length > 3 ? ` +${words.length - 3}` : ""}` : null;
      return [one.area, label] as const;
    }).filter((one): one is readonly [string, string] => one[1] !== null),
  );
}

/** Makes sure this company's area names are in memory (once a minute at most). */
export async function keepAreaNames(db: Database): Promise<void> {
  const key = companyKey(KEY);
  const now = kept.get(key);
  if (now && Date.now() - now.at < FRESH_MS) return;
  const mode = await areaMode(db);
  kept.set(key, { at: Date.now(), mode, names: mode === "map" ? await namesNow(db) : new Map() });
}

/** Read again at the next request: a place was given or split, or the switch was pressed. */
export function forgetAreaNames(): void {
  kept.delete(companyKey(KEY));
}

/** An area's name by its places on the map; undefined when its seat has none yet (its HQ's name
 *  then, 2 Dec: "the old HQs kept"), or before they are read. */
export function mapNameOf(area: string): string | undefined {
  const now = kept.get(companyKey(KEY));
  if (!now || now.mode !== "map") return undefined;
  return now.names.get(area);
}

/** For the screens: the mode and each area's name by its places. */
export async function areaNames(db: Database): Promise<AreaNames> {
  await keepAreaNames(db);
  const now = kept.get(companyKey(KEY));
  return { mode: now?.mode ?? "hq", names: Object.fromEntries(now?.names ?? []) };
}
