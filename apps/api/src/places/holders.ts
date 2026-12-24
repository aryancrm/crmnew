// Who holds each place (Aryan, 30 Nov 2026; PLACES-PLAN.md section 9, phase 2). The CEO or the Admin
// (25 Dec, PLAN 54; the CEO alone before) gives a place (a region, a province or Metro Manila
// district, a city or municipality) to a business; a business's head splits its places among its seats (territories). The narrowest wins: a
// city given or split overrides its province, a province its region. Nothing is guessed and nothing
// is deleted: each change ends the row it replaces, with who and when.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, Refusal } from "../http";
import { iso } from "../inventory/service";
import { hqOf } from "../team/hq-name";
import { todayManila } from "../inventory/rules";
import { inForce, ledUnits } from "../org/service";
import type { Me, MyPlaces, PlaceHistoryRow, PlaceHolders } from "../types";
import { forgetAreaNames } from "./area-names";
import { endStaleSplits, followMap } from "./follow";
import { placeByCode, placeChain } from "./psgc";

/** Who gives any place to any division or headquarter: the CEO, and the company's Admin (Aryan, 25 Dec
 *  2026: "only the CEO login can assign: that is totally wrong"; PLAN 54). */
const GIVERS = ["ceo", "admin"] as const;
const GIVE = "give places to the businesses";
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
    allowedTo(me, GIVERS, GIVE) ? Promise.resolve(null) : ledUnits(db, me),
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
          where s.active and not s.lead and coalesce(s.works, works_of_channel(seat_channel(s.id)), 'field') <> 'office' and b.business in (${sql.join(split.map((id) => sql`${id}`), sql`, `)})
          order by a.name nulls last, s.title`,
      )
    : [];
  // The map's people (1 Dec): every field seat of the businesses one reads, a seat with no places yet
  // too (an office seat works by phone, never a territory: not on the map); the CEO, the Admin and
  // Management read them all, a head their business, a lead their team.
  const everyone = me.role === "ceo" || me.role === "admin" || me.role === "management";
  const people =
    everyone || (led && led.length)
      ? await rows<{ seatId: number; unitId: number; teamUnit: number; team: string | null; area: string | null; title: string; holder: string | null }>(
          db,
          sql`${BUSINESS_OF}
            select s.id::int as "seatId", b.business::int as "unitId", s.unit_id::int as "teamUnit", tu.name as team, a.name as area, s.title,
              (select hp.name from seat_holder h join person hp on hp.id = h.person_id and hp.active
                where h.seat_id = s.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
                  and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date) order by h.starts_on desc limit 1) as holder
            from seat s join business_of b on b.unit = s.unit_id join org_unit tu on tu.id = s.unit_id left join area a on a.id = s.area_id
            where s.active and not s.lead and coalesce(s.works, works_of_channel(seat_channel(s.id)), 'field') <> 'office'
              ${everyone ? sql`` : sql`and s.unit_id in (${sql.join((led ?? []).map((id) => sql`${id}`), sql`, `)})`}
            order by tu.name, a.name nulls last, s.title`,
        )
      : [];
  return {
    businesses,
    grants,
    people: people
      .filter((one) => businesses.some((business) => business.id === one.unitId))
      .map(({ area, title, teamUnit: _unit, ...one }) => ({ ...one, hq: area ? hqOf(area, one.holder) : title })),
    under: everyone ? [] : people.map((one) => one.seatId),
    seats: seats.map(({ area, ...one }) => ({ ...one, hq: area ? hqOf(area, one.holder) : one.seat })),
    can: { give: led === null, split: led !== null && (me.role === "admin" || me.role === "management") ? [] : split },
    seatChoices: seatChoices.map(({ area, holder, title, ...one }) => ({
      ...one,
      label: `${area ? hqOf(area, holder) : title} · ${holder ?? "vacant"}`,
    })),
  };
}

/** The places the signed-in person works: each seat they hold or act in today, with the places
 *  split to it. Everyone signed in reads their own. */
export async function myPlaces(db: Database, me: Me): Promise<MyPlaces> {
  const today = todayManila();
  const seats = await rows<{ seatId: number; area: string | null; title: string; holder: string | null; business: string | null; acting: boolean }>(
    db,
    sql`${BUSINESS_OF}
      select distinct on (s.id) s.id::int as "seatId", a.name as area, s.title, p.name as holder, bu.name as business, h.kind = 'acting' as acting
      from seat_holder h join seat s on s.id = h.seat_id and s.active join person p on p.id = h.person_id
        left join area a on a.id = s.area_id left join business_of b on b.unit = s.unit_id left join org_unit bu on bu.id = b.business
      where h.person_id = ${me.id} and ${inForce("h", today)}
      order by s.id, h.kind = 'acting'`,
  );
  if (!seats.length) return { seats: [] };
  const places = await rows<{ seat: number; code: string; by: string; at: string }>(
    db,
    sql`select ps.seat_id::int as seat, ps.place_code as code, p.name as by, ${iso("ps.at")} as at
      from place_seat ps join person p on p.id = ps.by_person where ps.ended_at is null
      and ps.seat_id in (${sql.join(seats.map((one) => sql`${one.seatId}`), sql`, `)}) order by ps.place_code`,
  );
  return {
    seats: seats.map((one) => ({
      seatId: one.seatId,
      hq: one.area ? hqOf(one.area, one.holder) : one.title,
      business: one.business,
      acting: one.acting,
      places: places.filter((row) => row.seat === one.seatId).map((row) => row.code),
      // Who gave the seat its places, the latest (1 Dec: "where is it decided what area one gets").
      given:
        places
          .filter((row) => row.seat === one.seatId)
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((row) => ({ by: row.by, at: row.at }))[0] ?? null,
    })),
  };
}

/** Whether a place (a town) lies in the places split to the person's seats: its own, its
 *  province's or its region's. */
export async function inMyPlaces(db: Database, me: Me, code: string): Promise<boolean> {
  const chain = chainOf(code);
  const mine = (await myPlaces(db, me)).seats.flatMap((one) => one.places);
  return chain.some((one) => mine.includes(one));
}

/** The business a place falls in now: its own grant, else its province's, else its region's. */
export async function businessOfPlace(db: Database, code: string): Promise<number | null> {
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

/** The CEO or the Admin gives a place to a business, or takes it back (`unitId` null). */
export async function givePlace(db: Database, me: Me, code: string, unitId: number | null): Promise<void> {
  allow(me, GIVERS, GIVE);
  const place = placeOrRefuse(code);
  if (unitId !== null) {
    const [unit] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u where u.id = ${unitId} and u.active and u.kind = 'business' and ${NOT_PAP}`,
    );
    if (!unit) throw new Refusal(400, "invalid", "Pick one of the divisions.", "unitId");
  }
  await db.transaction(async (tx) => {
    const [open] = await rows<{ unit: number }>(tx, sql`select unit_id::int as unit from place_grant where place_code = ${place.code} and ended_at is null for update`);
    if ((open?.unit ?? null) === unitId) return;
    await tx.execute(sql`update place_grant set ended_at = now(), ended_by = ${me.id} where place_code = ${place.code} and ended_at is null`);
    if (unitId !== null)
      await tx.execute(sql`insert into place_grant (place_code, unit_id, by_person) values (${place.code}, ${unitId}, ${me.id})`);
    // A place now another business's: its old territories there end, and its doctors and hospitals
    // follow the map (30 Nov).
    await endStaleSplits(tx, me.id);
    await followMap(tx, me.id);
  });
  forgetAreaNames();
}

/** A business's head splits one of its places to one of its seats, or takes it back (`seatId` null). */
export async function splitPlace(db: Database, me: Me, code: string, seatId: number | null): Promise<void> {
  const place = placeOrRefuse(code);
  const business = await businessOfPlace(db, place.code);
  if (business === null) throw new Refusal(400, "invalid", "This place isn't given to a division yet: the Admin or the CEO gives it first.", "code");
  if (!allowedTo(me, GIVERS, GIVE)) {
    const led = await ledUnits(db, me);
    if (!led.includes(business)) throw new Refusal(403, "not_allowed", "Only this place's division head splits it among their people.");
  }
  if (seatId !== null) {
    const [seat] = await rows<{ business: number | null }>(
      db,
      sql`${BUSINESS_OF} select b.business::int as business from seat s left join business_of b on b.unit = s.unit_id
        where s.id = ${seatId} and s.active and not s.lead`,
    );
    if (!seat || seat.business !== business) throw new Refusal(400, "invalid", "Pick one of this division's seats.", "seatId");
  }
  await db.transaction(async (tx) => {
    const [open] = await rows<{ seat: number }>(tx, sql`select seat_id::int as seat from place_seat where place_code = ${place.code} and ended_at is null for update`);
    if ((open?.seat ?? null) === seatId) return;
    await tx.execute(sql`update place_seat set ended_at = now(), ended_by = ${me.id} where place_code = ${place.code} and ended_at is null`);
    if (seatId !== null) await tx.execute(sql`insert into place_seat (place_code, seat_id, by_person) values (${place.code}, ${seatId}, ${me.id})`);
    // Its doctors and hospitals follow the map (Aryan, 30 Nov: "yes, follow the map").
    await followMap(tx, me.id);
  });
  forgetAreaNames();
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
