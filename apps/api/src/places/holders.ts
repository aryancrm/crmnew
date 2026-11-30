// Who holds each place (Aryan, 30 Nov 2026; PLACES-PLAN.md section 9, phase 2). The CEO gives a
// place (a region, a province or Metro Manila district, a city or municipality) to a business ("CEO
// only"); a business's head splits its places among its seats (territories). The narrowest wins: a
// city given or split overrides its province, a province its region. Nothing is guessed and nothing
// is deleted: each change ends the row it replaces, with who and when.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { iso } from "../inventory/service";
import { ledUnits } from "../org/service";
import { hqOf } from "../team/hq-name";
import type { Me, PlaceHistoryRow, PlaceHolders } from "../types";
import { placeByCode, placeChain } from "./psgc";

/** Who may read who holds the places: the CEO, the Admin, Management, and the teams' leads and heads. */
const READERS = ["ceo", "admin", "management", "team_lead", "manager"] as const;

/** The Patient Assistance Program is no business (Aryan, 30 Nov, said many times): it is how a
 *  guarantee-letter order is processed, so it is never a place's holder (alias `u`). */
const NOT_PAP = sql`not exists (select 1 from channel ch where ch.id = u.channel_id and ch.code = 'PAP')`;

/** Each active unit's business: itself or its nearest ancestor of kind 'business' (alias `u`). */
const BUSINESS_OF = sql`with recursive up as (
    select u.id as unit, u.id, u.parent_id, u.kind from org_unit u
    union all
    select up.unit, p.id, p.parent_id, p.kind from up join org_unit p on p.id = up.parent_id where up.kind <> 'business'
  ), business_of as (select unit, id as business from up where kind = 'business')`;

/** A place's code and the codes above it, narrowest first: the city, its province, its region. */
export function chainOf(code: string): string[] {
  const { region, province, city } = placeChain(code);
  const own = placeByCode(code);
  return [city?.code, own && !city && own.level !== "region" ? own.code : province?.code, region?.code]
    .filter((one): one is string => Boolean(one))
    .filter((one, at, all) => all.indexOf(one) === at);
}

export async function placeHolders(db: Database, me: Me): Promise<PlaceHolders> {
  allow(me, READERS, "see who holds the places");
  const [businesses, grants, seats, led] = await Promise.all([
    rows<PlaceHolders["businesses"][number]>(
      db,
      sql`select u.id::int as id, u.name,
          (select p.name from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
              and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
            join person p on p.id = h.person_id and p.active
            where s.unit_id = u.id and s.lead and s.active order by h.starts_on desc limit 1) as head
        from org_unit u where u.active and u.kind = 'business' and ${NOT_PAP} order by u.sort, u.name`,
    ),
    rows<PlaceHolders["grants"][number]>(
      db,
      sql`select g.place_code as code, g.unit_id::int as "unitId", p.name as by, ${iso("g.at")} as at
        from place_grant g join person p on p.id = g.by_person where g.ended_at is null`,
    ),
    rows<Omit<PlaceHolders["seats"][number], "hq"> & { area: string | null }>(
      db,
      sql`${BUSINESS_OF}
        select ps.place_code as code, ps.seat_id::int as "seatId", b.business::int as "unitId", a.name as area, s.title as seat,
          (select hp.name from seat_holder h join person hp on hp.id = h.person_id and hp.active
            where h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
              and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date) order by h.starts_on desc limit 1) as holder,
          p.name as by, ${iso("ps.at")} as at
        from place_seat ps join seat s on s.id = ps.seat_id left join area a on a.id = s.area_id
          left join business_of b on b.unit = s.unit_id join person p on p.id = ps.by_person
        where ps.ended_at is null`,
    ),
    me.role === "ceo" ? Promise.resolve(null) : ledUnits(db, me),
  ]);
  const split = businesses.filter((one) => led === null || led.includes(one.id)).map((one) => one.id);
  const seatChoices = split.length
    ? await rows<PlaceHolders["seatChoices"][number] & { area: string | null; holder: string | null; title: string }>(
        db,
        sql`${BUSINESS_OF}
          select b.business::int as "unitId", s.id::int as "seatId", a.name as area, s.title,
            (select hp.name from seat_holder h join person hp on hp.id = h.person_id and hp.active
              where h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date) order by h.starts_on desc limit 1) as holder
          from seat s join business_of b on b.unit = s.unit_id left join area a on a.id = s.area_id
          where s.active and not s.lead and b.business in (${sql.join(split.map((id) => sql`${id}`), sql`, `)})
          order by a.name nulls last, s.title`,
      )
    : [];
  return {
    businesses,
    grants,
    seats: seats.map(({ area, ...one }) => ({ ...one, hq: area ? hqOf(area, one.holder) : one.seat })),
    can: { give: me.role === "ceo", split: me.role === "admin" || me.role === "management" ? [] : split },
    seatChoices: seatChoices.map(({ area, holder, title, ...one }) => ({
      ...one,
      label: `${area ? hqOf(area, holder) : title} · ${holder ?? "vacant"}`,
    })),
  };
}

/** The business a place falls in now: its own grant, else its province's, else its region's. */
async function businessOfPlace(db: Database, code: string): Promise<number | null> {
  const chain = chainOf(code);
  const found = await rows<{ code: string; unit: number }>(
    db,
    sql`select place_code as code, unit_id::int as unit from place_grant where ended_at is null
      and place_code in (${sql.join(chain.map((one) => sql`${one}`), sql`, `)})`,
  );
  for (const one of chain) {
    const hit = found.find((row) => row.code === one);
    if (hit) return hit.unit;
  }
  return null;
}

function placeOrRefuse(code: string) {
  const place = placeByCode(code);
  if (!place) throw new Refusal(400, "invalid", "That isn't a place on the PSA's list.", "code");
  return place;
}

/** The CEO gives a place to a business, or takes it back (`unitId` null). */
export async function givePlace(db: Database, me: Me, code: string, unitId: number | null): Promise<void> {
  allow(me, ["ceo"], "give places to the businesses");
  const place = placeOrRefuse(code);
  if (unitId !== null) {
    const [unit] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u where u.id = ${unitId} and u.active and u.kind = 'business' and ${NOT_PAP}`,
    );
    if (!unit) throw new Refusal(400, "invalid", "Pick one of the businesses.", "unitId");
  }
  await db.transaction(async (tx) => {
    const [open] = await rows<{ unit: number }>(tx, sql`select unit_id::int as unit from place_grant where place_code = ${place.code} and ended_at is null for update`);
    if ((open?.unit ?? null) === unitId) return;
    await tx.execute(sql`update place_grant set ended_at = now(), ended_by = ${me.id} where place_code = ${place.code} and ended_at is null`);
    if (unitId !== null)
      await tx.execute(sql`insert into place_grant (place_code, unit_id, by_person) values (${place.code}, ${unitId}, ${me.id})`);
  });
}

/** A business's head splits one of its places to one of its seats, or takes it back (`seatId` null). */
export async function splitPlace(db: Database, me: Me, code: string, seatId: number | null): Promise<void> {
  const place = placeOrRefuse(code);
  const business = await businessOfPlace(db, place.code);
  if (business === null) throw new Refusal(400, "invalid", "This place isn't given to a business yet: the CEO gives it first.", "code");
  if (me.role !== "ceo") {
    const led = await ledUnits(db, me);
    if (!led.includes(business)) throw new Refusal(403, "not_allowed", "Only this place's business head splits it among their people.");
  }
  if (seatId !== null) {
    const [seat] = await rows<{ business: number | null }>(
      db,
      sql`${BUSINESS_OF} select b.business::int as business from seat s left join business_of b on b.unit = s.unit_id
        where s.id = ${seatId} and s.active and not s.lead`,
    );
    if (!seat || seat.business !== business) throw new Refusal(400, "invalid", "Pick one of this business's seats.", "seatId");
  }
  await db.transaction(async (tx) => {
    const [open] = await rows<{ seat: number }>(tx, sql`select seat_id::int as seat from place_seat where place_code = ${place.code} and ended_at is null for update`);
    if ((open?.seat ?? null) === seatId) return;
    await tx.execute(sql`update place_seat set ended_at = now(), ended_by = ${me.id} where place_code = ${place.code} and ended_at is null`);
    if (seatId !== null) await tx.execute(sql`insert into place_seat (place_code, seat_id, by_person) values (${place.code}, ${seatId}, ${me.id})`);
  });
}

/** Every change to one place, newest first: given and taken back, split and moved. */
export async function placeHistory(db: Database, me: Me, code: string): Promise<PlaceHistoryRow[]> {
  allow(me, READERS, "see who holds the places");
  const place = placeOrRefuse(code);
  return rows<PlaceHistoryRow>(
    db,
    sql`select * from (
        select 'business' as what, u.name as "to", p.name as by, ${iso("g.at")} as at, ${iso("g.ended_at")} as "endedAt", e.name as "endedBy"
          from place_grant g join org_unit u on u.id = g.unit_id join person p on p.id = g.by_person left join person e on e.id = g.ended_by
          where g.place_code = ${place.code}
        union all
        select 'territory', coalesce(a.name, s.title), p.name, ${iso("ps.at")}, ${iso("ps.ended_at")}, e.name
          from place_seat ps join seat s on s.id = ps.seat_id left join area a on a.id = s.area_id join person p on p.id = ps.by_person
            left join person e on e.id = ps.ended_by
          where ps.place_code = ${place.code}
      ) x order by x.at desc`,
  );
}
