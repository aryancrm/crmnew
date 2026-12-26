// Areas named by their places on the Territory Map (Aryan, 30 Nov: "end HQs completely"; the HQ
// switch, phase 2). In map mode, an HQ's name ("RX | TAFT") gives way to the places its seat holds
// on the map ("Manila, Pasay"); a seat with none yet: "no places yet". Kept in memory per company
// and read again when a place is given or split, or the switch is pressed (and at most a minute old),
// so the one naming helper (team/hq-name.ts) stays as quick as before. In HQ mode nothing changes.

import { sql } from "drizzle-orm";
import { companyKey } from "../companies/context";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";
import type { AreaNames } from "../types";
import { areaMode } from "./area-mode";
import { placeByCode, readPlaces } from "./psgc";

/** A seat with no places on the map yet, in map mode. */
export const NO_PLACES = "no places yet";
const FRESH_MS = 60_000;

type Kept = { at: number; mode: "hq" | "map"; names: Map<string, string>; desks: Map<string, string> };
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

/** A place as a seat's list of towns names it: "Muntinlupa"; "San Juan, La Union" when several
 *  places share the name, so it always reads back as the one meant. */
export function townWord(code: string): string | null {
  const word = placeWord(code);
  const place = placeByCode(code);
  if (!word || !place || place.level === "region" || readPlaces(word).places[0]?.code === code) return word;
  const province = place.province ? placeByCode(place.province)?.name : null;
  return province && province !== place.name ? `${word}, ${province}` : word;
}

/** Each area's places, by its name: "Manila, Pasay"; three named, the rest counted ("+2"). */
async function namesNow(db: Database): Promise<Map<string, string>> {
  const found = await rows<{ area: string; codes: string[] }>(
    db,
    sql`select a.name as area, coalesce(array_agg(ps.place_code order by ps.place_code) filter (where ps.place_code is not null), '{}') as codes
      from area a join seat s on s.area_id = a.id and s.active
        left join place_seat ps on ps.seat_id = s.id and ps.ended_at is null
      -- An HQ given its name by hand (the Company chart, PLAN 54) keeps it.
      where not a.named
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

/** An office seat's place is its desk (Aryan, 7 Dec: "the place is the big thing, not the people's
 *  names; people leave"): the seat's own login ID, which stays when the person changes. Only for an
 *  area marked as typed after whoever sat there ("B2B | LONIE"; migration 0204): the desk's name
 *  takes its place on every screen, by the area's name, in both modes. A field seat keeps its HQ or
 *  its towns, and an office HQ the head named ("Oncology") keeps its name. */
async function desksNow(db: Database): Promise<Map<string, string>> {
  const found = await rows<{ area: string; login: string; office: boolean }>(
    db,
    sql`select a.name as area, s.login, (s.module <> 'medrep' or ${OFFICE_SEAT}) as office from seat s join area a on a.id = s.area_id and a.person_named
      where s.active and s.login is not null and not s.lead`,
  );
  // A marked field seat with no HQ and no towns yet (Modern Trade's two, Aryan, 7 Dec: "you name it
  // accordingly") is said by its seat the same way: "Seat mt1", until it is given towns or an HQ.
  return new Map(found.map((one) => [one.area, one.office ? deskName(one.login) : seatName(one.login)] as const));
}

/** "Seat mt1": a field seat with no place of its own yet, by its own login ID. */
export const seatName = (login: string) => `Seat ${login}`;

/** A seller's seat that works from the office (docs/PLAN.md 29), no lead's. */
const OFFICE_SEAT = sql`s.module = 'medrep' and not s.lead and coalesce(s.works, works_of_channel(seat_channel(s.id)), 'field') = 'office'`;

/** Marks the areas typed after whoever sat there: every office seat's area with no towns of its own
 *  and no places on the map, as they stand today. Run once on each server (db/data-steps.ts): on
 *  the real company these are the office sellers' "places" from the old list, each a person's name
 *  or nickname. Safe to run again. Says how many it marked. */
export async function markOfficeDesks(db: Database): Promise<number> {
  const marked = await rows<{ id: number }>(
    db,
    sql`update area a set person_named = true
      where not a.person_named and a.cities = '{}'
        and exists (select 1 from seat s where s.area_id = a.id and s.active and ${OFFICE_SEAT}
          and not exists (select 1 from place_seat ps where ps.seat_id = s.id and ps.ended_at is null))
      returning a.id::int as id`,
  );
  forgetAreaNames();
  return marked.length;
}

/** The other desks' areas too (Online, PAP, Bidding: "B2C | Fhaye Norella"), when the people go and
 *  their seats stay (companies/fresh-start.ts): each is called by its desk from then on. */
export async function markEveryDesk(db: Runner): Promise<void> {
  await db.execute(
    sql`update area a set person_named = true
      where not a.person_named and a.cities = '{}'
        and exists (select 1 from seat s where s.area_id = a.id and s.active and not s.lead and (s.module <> 'medrep' or ${OFFICE_SEAT}
            -- A field seat's too when its place is exactly someone's name ("BID | Reynan Cuenca").
            or lower(trim(regexp_replace(a.name, '^.*\\|', ''))) in (select lower(trim(name)) from person))
          and not exists (select 1 from place_seat ps where ps.seat_id = s.id and ps.ended_at is null))`,
  );
  forgetAreaNames();
}

/** "Desk b2b5": an office seat by its own login ID. */
export const deskName = (login: string) => `Desk ${login}`;

/** Makes sure this company's area names are in memory (once a minute at most). */
export async function keepAreaNames(db: Database): Promise<void> {
  const key = companyKey(KEY);
  const now = kept.get(key);
  if (now && Date.now() - now.at < FRESH_MS) return;
  const mode = await areaMode(db);
  kept.set(key, { at: Date.now(), mode, names: mode === "map" ? await namesNow(db) : new Map(), desks: await desksNow(db) });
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

/** An office seat's desk, by its area's name; undefined for any other area, or before they are read. */
export function deskNameOf(area: string): string | undefined {
  return kept.get(companyKey(KEY))?.desks.get(area);
}

/** Marks an area by its exact name as typed after a person (a one-time step, for places Aryan
 *  named himself). Safe to run again. Says how many it marked. */
export async function markPersonNamed(db: Database, names: string[]): Promise<number> {
  let marked = 0;
  for (const name of names) {
    const done = await rows<{ id: number }>(
      db,
      sql`update area a set person_named = true where not a.person_named and a.name = ${name} and a.cities = '{}'
        and exists (select 1 from seat s where s.area_id = a.id and s.active and s.module = 'medrep' and not s.lead)
        returning a.id::int as id`,
    );
    marked += done.length;
  }
  forgetAreaNames();
  return marked;
}

/** For the screens: the mode and each area's name by its places. */
export async function areaNames(db: Database): Promise<AreaNames> {
  await keepAreaNames(db);
  const now = kept.get(companyKey(KEY));
  return { mode: now?.mode ?? "hq", names: Object.fromEntries(now?.names ?? []), desks: Object.fromEntries(now?.desks ?? []) };
}
