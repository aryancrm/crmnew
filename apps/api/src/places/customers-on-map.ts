// Doctors and patients on the Territory Map (Aryan, 30 Nov: "doctors and patients"; PLACES-PLAN.md
// phase 3). Each doctor where he is: his own pin (a visit pinned him), else the hospital he works at
// (its place in the Department of Health's registry when it is joined, else its town), else his own
// town; never a guessed spot. Each person sees the doctors and patients they may see anywhere in the
// CRM (customers' `seen`). Patients (1 Dec, Aryan: "press a patient, the patient's history comes"):
// each a dot of their own, set round their town's middle, never where they live (no street, no
// barangay spot); a press opens their history, which the customer page's own check guards.

import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { team, seen } from "../customers/service";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { hqOf } from "../team/hq-name";
import type { CustomersOnMap, Me } from "../types";
import { hospitalByCode } from "./hospitals";
import { placeByCode } from "./psgc";

let points: Record<string, [number, number]> | null = null;
/** A place's map point (its middle), by PSGC code. */
export function pointOf(code: string | null | undefined): [number, number] | null {
  if (!code) return null;
  points ??= JSON.parse(readFileSync(new URL("./place-points.json", import.meta.url), "utf8")) as Record<string, [number, number]>;
  return points[code] ?? null;
}

/** The i-th dot round a town's middle: a sunflower's spiral, so a town's dots spread evenly and
 *  stay in the same spot each time (by the order of their ids). */
export function roundTown(at: [number, number], i: number, step = 0.0028): [number, number] {
  if (i === 0) return at;
  const angle = i * 2.399963;
  const r = step * Math.sqrt(i);
  return [Number((at[0] + r * Math.cos(angle)).toFixed(5)), Number((at[1] + r * Math.sin(angle)).toFixed(5))];
}

/** "14.5995,120.9842" as [longitude, latitude]. */
function pinOf(pin: string | null): [number, number] | null {
  const [lat, lng] = String(pin ?? "").split(",").map(Number);
  if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lng, lat];
}

const ROLES = ["ceo", "admin", "management", "team_lead", "manager", "medrep", "online"] as const;

export async function customersOnMap(db: Database, me: Me): Promise<CustomersOnMap> {
  allow(me, ROLES, "see the doctors and patients on the map");
  const today = sql`(now() at time zone 'Asia/Manila')::date`;
  const [doctors, patients, ownHospitals] = await Promise.all([
    rows<{
      id: number;
      name: string;
      specialty: string | null;
      pin: string | null;
      town: string | null;
      hospital: string | null;
      hospitalTown: string | null;
      registry: string | null;
      area: string | null;
      holder: string | null;
      /** A doctor who sits in other HQs too (customer_hq): each HQ and its holder today. */
      others: { area: string; holder: string | null }[] | null;
    }>(
      db,
      sql`${team(me)}
        select c.id::int as id, c.name, c.specialty, c.pin, c.town_code as town, h.name as hospital, h.town_code as "hospitalTown",
          (select j.registry_code from hospital_join j where j.customer_id = h.id and j.ended_at is null) as registry,
          a.name as area,
          (select hp.name from seat s join seat_holder sh on sh.seat_id = s.id and sh.kind = 'holder' and sh.starts_on <= ${today}
              and (sh.ends_on is null or sh.ends_on >= ${today}) join person hp on hp.id = sh.person_id
            where s.area_id = c.area_id and s.active order by sh.starts_on desc limit 1) as holder,
          (select json_agg(json_build_object('area', oa.name, 'holder',
              (select hp.name from seat s join seat_holder sh on sh.seat_id = s.id and sh.kind = 'holder' and sh.starts_on <= ${today}
                  and (sh.ends_on is null or sh.ends_on >= ${today}) join person hp on hp.id = sh.person_id
                where s.area_id = oa.id and s.active order by sh.starts_on desc limit 1)) order by oa.name)
            from customer_hq ch join area oa on oa.id = ch.area_id where ch.customer_id = c.id and ch.active) as others
        from customer c left join customer h on h.id = c.works_at left join area a on a.id = c.area_id
        where c.kind = 'doctor' and c.active and ${seen(me)}`,
    ),
    rows<{ id: number; name: string; town: string | null }>(
      db,
      sql`${team(me)} select c.id::int as id, c.name, c.town_code as town from customer c
        where c.kind = 'patient' and c.active and ${seen(me)} order by c.town_code, c.id`,
    ),
    // Our hospitals not matched to the registry yet: at their town, so none is missing from the map.
    rows<{ id: number; name: string; town: string | null }>(
      db,
      sql`${team(me)} select c.id::int as id, c.name, c.town_code as town from customer c
        where c.kind = 'hospital' and c.active and ${seen(me)}
          and not exists (select 1 from hospital_join j where j.customer_id = c.id and j.ended_at is null)
        order by c.town_code, c.id`,
    ),
  ]);
  let unplaced = 0;
  const placed: CustomersOnMap["doctors"] = [];
  for (const one of doctors) {
    const pinned = pinOf(one.pin);
    const registry = one.registry ? hospitalByCode(one.registry) : null;
    const at = pinned ?? registry?.at ?? pointOf(one.hospitalTown) ?? pointOf(one.town);
    const how = pinned ? "pin" : registry ? "hospital" : one.hospitalTown ? "hospital town" : one.town ? "town" : null;
    if (!at || !how) {
      unplaced += 1;
      continue;
    }
    placed.push({
      id: one.id,
      name: one.name,
      specialty: one.specialty,
      hospital: registry?.name ?? one.hospital,
      // His own HQ, else the HQs he sits in (customer_hq), each with who works it today.
      hq: one.area
        ? hqOf(one.area, one.holder)
        : one.others?.length
          ? one.others.map((other) => `${hqOf(other.area, other.holder)}${other.holder ? ` · ${other.holder}` : ""}`).join(", ")
          : null,
      holder: one.area ? one.holder : null,
      at,
      how,
      town: one.town ?? registry?.town ?? one.hospitalTown,
    });
  }
  /** Each row with a town as a dot round its town's middle; the rest counted apart. */
  const spread = <T extends { id: number; name: string; town: string | null }>(list: T[], step: number) => {
    const seenIn = new Map<string, number>();
    const dots: { id: number; name: string; town: string; province: string | null; at: [number, number] }[] = [];
    let none = 0;
    for (const one of list) {
      const middle = pointOf(one.town);
      if (!one.town || !middle) {
        none += 1;
        continue;
      }
      const i = seenIn.get(one.town) ?? 0;
      seenIn.set(one.town, i + 1);
      dots.push({ id: one.id, name: one.name, town: one.town, province: placeByCode(one.town)?.province ?? null, at: roundTown(middle, i, step) });
    }
    return { dots, none };
  };
  const people = spread(patients, 0.0028);
  const own = spread(ownHospitals, 0.0045);
  return {
    doctors: placed,
    doctorsUnplaced: unplaced,
    patients: people.dots,
    patientsUnplaced: people.none,
    hospitals: own.dots,
  };
}
