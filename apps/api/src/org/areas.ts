// Divisions, headquarters and their places, made by the Admin (docs/PLAN.md 54; Aryan, 25 Dec 2026:
// "make it where the people are added: which division, which headquarter; we pick them all
// ourselves"). One save sets a whole line of the company at once: the division and who heads it, the
// team and who leads it, the headquarter and who works it, and its places on the map. What isn't
// there yet is made on the way; everything goes through or nothing does.
//
// Nothing new is kept beside the chart: a division is a box of the company, a headquarter a selling
// seat with its territory, and the places are the Territory Map's own (places/holders.ts). So every
// screen that reads those follows by itself, doctors and hospitals with them (places/follow.ts).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { hrEvent } from "../hr/events";
import { Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { DIVISIONS } from "../orders/divisions";
import { endStaleSplits, followMap, grantPlace, keepSplits, mapFollowsChart } from "../places/follow";
import { chainOf } from "../places/holders";
import { placeByCode } from "../places/psgc";
import { hqOf } from "../team/headquarters";
import { openHq, territoryFor } from "../team/hq-change";
import type { AreaSave, ChartMap, Me, Sitter } from "../types";
import { emptySeat, moveIn } from "./company-chart";
import { change, closeSeatIn, inForce, makeSeat } from "./service";

/** The sales channel each way of selling runs in (its screens, reports and order rules go by it). */
const CHANNEL_OF: Record<(typeof DIVISIONS)[number], [code: string, name: string, division: string | null]> = {
  HOSP: ["HOSP", "Hospitals", "HOSP"],
  "RX Business": ["RX", "Doctors", null],
  "MD Telesales": ["TS", "Telesales", "TeleSales"],
  TeleSales: ["TS", "Telesales", "TeleSales"],
  B2B: ["B2B", "Distributors and drugstores", "B2B"],
  CLIDP: ["B2B", "Distributors and drugstores", "B2B"],
  BID: ["BID", "Government tenders", "BID"],
  MT: ["MT", "Modern trade", "MT"],
};
const tidy = (text: string) => text.trim().replace(/\s+/g, " ");

export async function chartMap(db: Runner): Promise<ChartMap> {
  const [divisions, hqs] = await Promise.all([
    rows<ChartMap["divisions"][number]>(db, sql`select place_code as code, unit_id::int as "unitId" from place_grant where ended_at is null order by place_code`),
    rows<ChartMap["hqs"][number]>(
      db,
      sql`select ps.place_code as code, ps.seat_id::int as "seatId" from place_seat ps join seat s on s.id = ps.seat_id and s.active
        where ps.ended_at is null order by ps.place_code`,
    ),
  ]);
  return { divisions, hqs };
}

type Unit = { id: number; name: string; business: number | null };
/** A box in use, with the division it is in (itself, when it is one). */
async function unitOf(tx: Runner, id: number): Promise<Unit> {
  const [unit] = await rows<Unit>(
    tx,
    sql`with recursive up as (
        select id, parent_id, kind, 0 as depth from org_unit where id = ${id}
        union all select p.id, p.parent_id, p.kind, up.depth + 1 from org_unit p join up on p.id = up.parent_id where up.depth < 50)
      select u.id::int as id, u.name, (select up.id::int from up where up.kind = 'business' order by up.depth limit 1) as business
      from org_unit u where u.id = ${id} and u.active`,
  );
  if (!unit) throw new Refusal(404, "not_found", "That team isn't on the chart any more. Open the page again.");
  return unit;
}

async function newBox(tx: Runner, parentId: number, name: string, field: string, more: { kind: "business" | "team"; channelId?: number; division?: string }): Promise<number> {
  const [same] = await rows(tx, sql`select 1 from org_unit where parent_id = ${parentId} and active and lower(name) = lower(${name})`);
  if (same) throw new Refusal(409, "taken", `There is already one called ${name}.`, field);
  const [made] = await rows<{ id: number }>(
    tx,
    sql`insert into org_unit (name, kind, parent_id, channel_id, division, sort)
      values (${name}, ${more.kind}, ${parentId}, ${more.channelId ?? null}, ${more.division ?? null},
        (select coalesce(max(sort), 0) + 1 from org_unit where parent_id = ${parentId})) returning id::int as id`,
  );
  return made?.id as number;
}

/** A new division, called what the Admin calls it; its orders work as the kind picked. */
async function newDivision(tx: Runner, input: { name: string; sellsLike: string }): Promise<number> {
  const like = CHANNEL_OF[input.sellsLike as (typeof DIVISIONS)[number]];
  if (!like) throw new Refusal(400, "invalid", "Pick how its orders work.", "sellsLike");
  const [code, called, division] = like;
  await tx.execute(
    sql`insert into channel (code, name, sort, division) values (${code}, ${called}, (select coalesce(max(sort), 0) + 1 from channel), ${division})
      on conflict (code) do update set active = true`,
  );
  const [channel] = await rows<{ id: number }>(tx, sql`select id::int as id from channel where code = ${code}`);
  const [company] = await rows<{ id: number }>(tx, sql`select id::int as id from org_unit where kind = 'company' and active`);
  if (!company) throw new Refusal(409, "not_now", "The company's chart isn't set up yet.");
  return newBox(tx, company.id, tidy(input.name), "divisionName", { kind: "business", channelId: channel?.id as number, division: input.sellsLike });
}

/** The seat that leads a box, made when there is none and someone is to sit in it. */
async function leadSeat(tx: Runner, unitId: number, title: string, module: "manager" | "team_lead", make: boolean): Promise<number | null> {
  const [seat] = await rows<{ id: number }>(tx, sql`select id::int as id from seat where unit_id = ${unitId} and active and lead order by sort, id limit 1`);
  if (seat) return seat.id;
  return make ? makeSeat(tx, { unitId, title, module, lead: true }) : null;
}

async function sit(tx: Runner, hr: Me, seatId: number | null, who: Sitter | undefined, today: string): Promise<void> {
  if (who === undefined || seatId === null) return;
  if (who === null) await emptySeat(tx, hr, seatId, "Left empty on the Company chart", today);
  else await moveIn(tx, hr, who.id, { seatId, also: who.keep, replace: "off" }, today);
}

type Hq = { unitId: number; business: number | null; areaId: number | null; area: string | null; channelId: number | null; works: string; module: string; personId: number | null; person: string | null };
async function hqOfSeat(tx: Runner, seatId: number, today: string): Promise<Hq> {
  const [seat] = await rows<Hq>(
    tx,
    sql`select s.unit_id::int as "unitId", s.area_id::int as "areaId", a.name as area, a.channel_id::int as "channelId", s.module,
        coalesce(s.works, works_of_channel(seat_channel(s.id)), 'field') as works, p.id::int as "personId", p.name as person, null::int as business
      from seat s left join area a on a.id = s.area_id
        left join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)}
        left join person p on p.id = h.person_id and p.active
      where s.id = ${seatId} and s.active and not s.lead limit 1`,
  );
  if (!seat || !["medrep", "online"].includes(seat.module)) throw new Refusal(404, "not_found", "That headquarter isn't there any more. Open the page again.");
  return { ...seat, business: (await unitOf(tx, seat.unitId)).business };
}

/** The headquarter picked (renamed and moved to its team when that is asked), or a new one. */
async function headquarter(tx: Runner, hr: Me, input: NonNullable<AreaSave["hq"]>, unitId: number, today: string): Promise<number> {
  const [channel] = await rows<{ id: number; code: string }>(
    tx,
    sql`with recursive up as (
        select id, parent_id, channel_id, 0 as depth from org_unit where id = ${unitId}
        union all select u.id, u.parent_id, u.channel_id, up.depth + 1 from org_unit u join up on u.id = up.parent_id where up.depth < 50)
      select c.id::int as id, c.code from up join channel c on c.id = up.channel_id order by up.depth limit 1`,
  );
  if (!channel) throw new Refusal(400, "invalid", "This division has no way of selling yet.", "division");
  const name = "name" in input && input.name ? hqName(input.name) : null;
  if (!("seatId" in input)) {
    if (!name) throw new Refusal(400, "invalid", "Name the headquarter.", "hqName");
    const territory = await onField("hqName", () => territoryFor(tx, channel.id, channel.code, name, null, today));
    // From the office: the patients' and doctors' phone desk opens the Online desk's screens.
    const [sells] = await rows<{ division: string | null }>(tx, sql`select unit_division(${unitId}) as division`);
    const online = Boolean(input.office) && sells?.division === "MD Telesales";
    const seatId = await openHq(tx, {
      unitId,
      title: online ? "Online Desk" : input.office ? "Sales Representative" : "Medical Representative",
      module: online ? "online" : "medrep",
      works: online ? null : input.office ? "office" : "field",
      reportsTo: null,
      channelId: channel.id,
      territory,
    });
    await tx.execute(sql`update area set named = true, person_named = false where id = (select area_id from seat where id = ${seatId})`);
    return seatId;
  }
  const { seatId } = input;
  const seat = await hqOfSeat(tx, seatId, today);
  const called = seat.area ? hqOf(seat.area, seat.person) : null;
  const renamed = name !== null && name !== called?.toUpperCase();
  if (seat.unitId !== unitId) {
    await tx.execute(sql`update seat set unit_id = ${unitId}, reports_to_seat_id = null where id = ${seatId}`);
    if (seat.personId) await hrEvent(tx, seat.personId, hr.id, "move", `Their headquarter moved to ${(await unitOf(tx, unitId)).name}`);
  }
  if (renamed || (seat.areaId !== null && seat.channelId !== channel.id)) {
    const self = seat.areaId === null ? null : { seatId, areaId: seat.areaId };
    const prefix = seat.channelId === channel.id ? (seat.area?.split("|")[0]?.trim() ?? channel.code) : channel.code;
    // Moved to another way of selling, it keeps its name there (its own, never the places').
    const own = renamed ? (name as string) : (seat.area?.split("|").pop()?.trim() ?? "");
    const territory = await onField("hqName", () => territoryFor(tx, channel.id, prefix, own, self, today));
    if (seat.areaId === null) {
      const [made] = await rows<{ id: number }>(tx, sql`insert into area (channel_id, name, named) values (${channel.id}, ${territory.name}, true) returning id::int as id`);
      await tx.execute(sql`update seat set area_id = ${made?.id} where id = ${seatId}`);
    } else
      await tx.execute(
        sql`update area set name = ${territory.name}, channel_id = ${channel.id}
          ${renamed ? sql`, named = true, person_named = false` : sql``} where id = ${seat.areaId}`,
      );
  }
  if (seat.unitId !== unitId) await mapFollowsChart(tx, hr.id);
  return seatId;
}
const hqName = (typed: string) => tidy(typed.replace(/\|/g, "/")).toUpperCase();
/** territoryFor names the head's box ("name"); this page's is `field`. */
async function onField<T>(field: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal && error.field === "name") throw new Refusal(error.status, error.code, error.message.replace("an HQ", "a headquarter"), field);
    throw error;
  }
}

/** The places as given, each on the PSA's list: those inside another of them come with it (`within`). */
function placesOf(given: string[]): { codes: string[]; within: string[] } {
  const all = [...new Set(given)];
  for (const code of all) if (!placeByCode(code)) throw new Refusal(400, "invalid", "That isn't a place on the PSA's list.", "places");
  const inside = (code: string) => chainOf(code).slice(1).some((above) => all.includes(above));
  return { codes: all.filter((code) => !inside(code)), within: all.filter(inside) };
}
const listed = (codes: string[]) => sql.join(codes.map((code) => sql`${code}`), sql`, `);
const endSeats = async (tx: Runner, by: number, codes: string[]) => {
  if (codes.length) await tx.execute(sql`update place_seat set ended_at = now(), ended_by = ${by} where ended_at is null and place_code in (${listed(codes)})`);
};
const endBoxes = async (tx: Runner, by: number, codes: string[]) => {
  if (codes.length) await tx.execute(sql`update place_grant set ended_at = now(), ended_by = ${by} where ended_at is null and place_code in (${listed(codes)})`);
};

/** Ends what others hold inside these places: only `within` when that is given, else all of it. */
async function takeInside(tx: Runner, by: number, codes: string[], within: string[] | null): Promise<void> {
  const now = await chartMap(tx);
  const inside = (held: { code: string }[]) => {
    const all = [...new Set(held.map((one) => one.code))].filter((code) => chainOf(code).slice(1).some((above) => codes.includes(above)));
    return within ? all.filter((code) => within.includes(code)) : all;
  };
  await endSeats(tx, by, inside(now.hqs));
  await endBoxes(tx, by, inside(now.divisions));
}

/** The headquarter's places from now on, these and no others; each is its division's too. */
async function hqPlaces(tx: Runner, by: number, seatId: number, business: number, codes: string[]): Promise<void> {
  const now = await chartMap(tx);
  const had = now.hqs.filter((one) => one.seatId === seatId).map((one) => one.code);
  await endSeats(tx, by, had.filter((code) => !codes.includes(code)));
  await endSeats(tx, by, codes.filter((code) => !had.includes(code)));
  const boxOf = new Map(now.divisions.map((one) => [one.code, one.unitId]));
  for (const code of codes) {
    const held = chainOf(code).map((one) => boxOf.get(one)).find((one) => one !== undefined);
    if (held !== business) await grantPlace(tx, by, code, business);
    if (!had.includes(code)) await tx.execute(sql`insert into place_seat (place_code, seat_id, by_person) values (${code}, ${seatId}, ${by})`);
  }
}

/** The division's places from now on, these and no others: what it gives up, its headquarters give up. */
async function divisionPlaces(tx: Runner, by: number, business: number, codes: string[]): Promise<void> {
  const now = await chartMap(tx);
  const mine = new Set(
    (
      await rows<{ id: number }>(
        tx,
        sql`with recursive down as (select ${business}::bigint as id union all select u.id from org_unit u join down on u.parent_id = down.id where u.kind <> 'business')
          select s.id::int as id from seat s join down on down.id = s.unit_id`,
      )
    ).map((one) => one.id),
  );
  const had = now.divisions.filter((one) => one.unitId === business).map((one) => one.code);
  const gone = had.filter((code) => !codes.includes(code));
  await endBoxes(tx, by, gone);
  await endSeats(tx, by, now.hqs.filter((one) => mine.has(one.seatId) && chainOf(one.code).some((code) => gone.includes(code)) && !chainOf(one.code).some((code) => codes.includes(code))).map((one) => one.code));
  const fresh = codes.filter((code) => !had.includes(code));
  await endSeats(tx, by, now.hqs.filter((one) => !mine.has(one.seatId) && fresh.includes(one.code)).map((one) => one.code));
  for (const code of fresh) await grantPlace(tx, by, code, business);
}

/** One line of the company, set in one go. */
export async function areaSave(db: Database, hr: Me, input: AreaSave): Promise<{ divisionId: number; teamId: number | null; seatId: number | null }> {
  return change(db, async (tx, today) => {
    // Two saves at once: one after the other, so the second reads what the first left.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('company-areas'))`);
    const divisionId = "id" in input.division ? input.division.id : await newDivision(tx, input.division);
    const division = await unitOf(tx, divisionId);
    const [real] = await rows(
      tx,
      sql`select 1 from org_unit u where u.id = ${divisionId} and u.kind = 'business'
        and not exists (select 1 from channel c where c.id = u.channel_id and c.code = 'PAP')`,
    );
    if (!real) throw new Refusal(400, "invalid", `${division.name} isn't a division.`, "division");
    await sit(tx, hr, await leadSeat(tx, divisionId, `Head, ${division.name}`, "manager", Boolean(input.head)), input.head, today);

    const hqNow = input.hq && "seatId" in input.hq ? await hqOfSeat(tx, input.hq.seatId, today) : null;
    let teamId: number | null = null;
    if (input.team && "id" in input.team) {
      const team = await unitOf(tx, input.team.id);
      if (team.business !== divisionId) throw new Refusal(400, "invalid", `${team.name} isn't in ${division.name}.`, "team");
      teamId = team.id === divisionId ? null : team.id;
    } else if (input.team) teamId = await newBox(tx, divisionId, tidy(input.team.name), "teamName", { kind: "team" });
    // Not said: a headquarter stays in the team it is in, unless its division changes.
    else if (input.team === undefined && hqNow?.business === divisionId && hqNow.unitId !== divisionId) teamId = hqNow.unitId;
    if (teamId) await sit(tx, hr, await leadSeat(tx, teamId, "Team Lead", "team_lead", Boolean(input.lead)), input.lead, today);

    let seatId: number | null = null;
    if (input.hq) {
      seatId = await headquarter(tx, hr, input.hq, teamId ?? divisionId, today);
      await sit(tx, hr, seatId, input.person, today);
    }
    if (input.places) {
      const { codes, within } = placesOf(input.places);
      if (codes.length && (hqNow?.works === "office" || hqNow?.module === "online" || (input.hq && "office" in input.hq && input.hq.office)))
        throw new Refusal(400, "invalid", "This one works from the office, so it holds no places. Pick or make a headquarter in the field.", "hq");
      // A place named here is taken, whoever holds it; the others inside only when that is asked.
      await takeInside(tx, hr.id, codes, input.inside ? null : within);
      if (seatId) await hqPlaces(tx, hr.id, seatId, divisionId, codes);
      else await divisionPlaces(tx, hr.id, divisionId, codes);
      // Its own narrower rows say nothing more once the place right around them is its own.
      const boxes = (await chartMap(tx)).divisions;
      const boxOf = new Map(boxes.map((one) => [one.code, one.unitId]));
      const around = (code: string) => chainOf(code).slice(1).find((one) => boxOf.has(one));
      const spare = boxes.filter((one) => one.unitId === divisionId && boxOf.get(around(one.code) ?? "") === divisionId && chainOf(one.code).slice(1).some((above) => codes.includes(above)));
      await endBoxes(tx, hr.id, spare.map((one) => one.code));
      await keepSplits(tx, hr.id);
      await endStaleSplits(tx, hr.id);
      await followMap(tx, hr.id);
    }
    return { divisionId, teamId, seatId };
  });
}

/** Every place taken back, from everyone or from one division: the map starts empty again. The
 *  history stays, and doctors and hospitals stay with the headquarter they are in. */
export async function clearAreas(db: Database, hr: Me, unitId: number | null): Promise<{ places: number }> {
  return change(db, async (tx) => {
    const now = await chartMap(tx);
    const mine = unitId === null ? now.divisions : now.divisions.filter((one) => one.unitId === unitId);
    await tx.execute(
      sql`update place_grant set ended_at = now(), ended_by = ${hr.id} where ended_at is null ${unitId === null ? sql`` : sql`and unit_id = ${unitId}`}`,
    );
    if (unitId === null) await tx.execute(sql`update place_seat set ended_at = now(), ended_by = ${hr.id} where ended_at is null`);
    await endStaleSplits(tx, hr.id);
    await followMap(tx, hr.id);
    return { places: mine.length };
  });
}

/** Closes a division or a team with the empty seats and teams inside it. Nobody may sit there. The
 *  Patient Assistance desk is how guarantee letters are worked, no part of a division: it moves up. */
export async function closeWithSeats(db: Database, hr: Me, unitId: number): Promise<void> {
  await change(db, async (tx, today) => {
    const top = await unitOf(tx, unitId);
    const [box] = await rows<{ kind: string; parentId: number | null }>(tx, sql`select kind, parent_id::int as "parentId" from org_unit where id = ${unitId}`);
    if (box?.kind === "company") throw new Refusal(400, "invalid", "The company can't be closed.");
    await tx.execute(
      sql`with recursive down as (select ${unitId}::bigint as id union all select u.id from org_unit u join down on u.parent_id = down.id where u.active)
        update org_unit u set parent_id = ${box?.parentId ?? null} from channel c
        where c.id = u.channel_id and c.code = 'PAP' and u.kind = 'business' and u.id <> ${unitId} and u.id in (select id from down)`,
    );
    const inside = await rows<{ id: number; depth: number }>(
      tx,
      sql`with recursive down as (select ${unitId}::bigint as id, 0 as depth union all
          select u.id, down.depth + 1 from org_unit u join down on u.parent_id = down.id where u.active)
        select id::int as id, depth from down order by depth desc`,
    );
    const units = sql.join(inside.map((one) => sql`${one.id}`), sql`, `);
    const people = await rows<{ name: string }>(
      tx,
      sql`select distinct p.name from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= ${today}::date)
        join person p on p.id = h.person_id and p.active where s.active and s.unit_id in (${units}) order by p.name`,
    );
    if (people.length)
      throw new Refusal(
        409,
        "taken",
        `${people.slice(0, 3).map((one) => one.name).join(", ")}${people.length > 3 ? ` and ${people.length - 3} more` : ""} still ${people.length === 1 ? "sits" : "sit"} in ${top.name}: move them first.`,
      );
    await tx.execute(
      sql`update seat set reports_to_seat_id = null where active and unit_id in (${units})
        and reports_to_seat_id in (select id from seat where unit_id in (${units}))`,
    );
    const seats = await rows<{ id: number }>(tx, sql`select id::int as id from seat where active and unit_id in (${units})`);
    for (const seat of seats) await closeSeatIn(tx, hr, seat.id, today);
    for (const one of inside) await tx.execute(sql`update org_unit set active = false where id = ${one.id}`);
    await mapFollowsChart(tx, hr.id);
  });
}
