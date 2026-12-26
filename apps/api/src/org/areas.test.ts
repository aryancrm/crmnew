// Divisions, headquarters and their places on the Company chart (docs/PLAN.md 54): the Admin makes a
// division under any name, a team and a headquarter in it, seats people and gives the places, in one
// save; the map, the seat's own screens and the doctors follow; a place has one headquarter.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { areaOfCity, areaOfTown } from "../customers/service";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AreaSave, CompanyChart, MyPlaces, OrgLogin, OrgSeat, PlaceHolders } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const login = async (who: string, email: string, password: string) => {
  const response = await app.request("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  cookies[who] = response.headers.get("set-cookie")?.split(";")[0] as string;
};
const call = (path: string, body?: unknown, who = "admin") =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const save = (body: AreaSave, who = "admin") => call("/api/company-chart/areas", body, who);
const saved = async (body: AreaSave) => {
  const response = await save(body);
  if (response.status !== 200) throw new Error(JSON.stringify(await response.json()));
  return (await response.json()) as { divisionId: number; teamId: number | null; seatId: number };
};
const chart = async () => (await (await call("/api/company-chart")).json()) as CompanyChart;
const seat = async (id: number) => (await chart()).units.flatMap((unit) => unit.seats).find((one) => one.id === id) as OrgSeat;
const places = async (seatId: number) => (await chart()).map.hqs.filter((one) => one.seatId === seatId).map((one) => one.code).sort();
const add = async (name: string) =>
  (await (await call("/api/company-chart/people", { name, email: `${name.toLowerCase().replace(/ /g, ".")}@example.com` })).json()) as OrgLogin;

const CENTRAL_VISAYAS = "0700000000";
const CEBU = "0702200000";
const BOHOL = "0701200000";
const CEBU_CITY = "0730600000";
let made: { divisionId: number; teamId: number | null; seatId: number };

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "helen", "naresh", "vanessa"]) await login(name, `${name}@2mg.test`, PASSWORD);
});

describe("divisions and headquarters", () => {
  it("are the Admin's to make", async () => {
    for (const who of ["helen", "naresh", "vanessa"]) {
      expect((await save({ division: { name: "X", sellsLike: "HOSP" } }, who)).status).toBe(403);
      expect((await call("/api/company-chart/areas/clear", {}, who)).status).toBe(403);
    }
  });

  it("makes a whole line in one save: division, head, team, lead, headquarter, person and places", async () => {
    const [head, lead, rep] = [await add("Dina Head"), await add("Leo Lead"), await add("Rosa Rep")];
    made = await saved({
      division: { name: "Oncology Care", sellsLike: "RX Business" },
      team: { name: "Visayas" },
      hq: { name: "cebu main" },
      head: { id: head.personId },
      lead: { id: lead.personId },
      person: { id: rep.personId },
      places: [CEBU, CEBU_CITY],
    });
    const now = await chart();
    const division = now.units.find((unit) => unit.id === made.divisionId);
    expect(division).toMatchObject({ name: "Oncology Care", kind: "business", sellsLike: "RX Business", channel: { code: "RX" } });
    expect(division?.seats[0]).toMatchObject({ lead: true, holder: { name: "Dina Head" } });
    const team = now.units.find((unit) => unit.id === made.teamId);
    expect(team).toMatchObject({ name: "Visayas", parentId: made.divisionId });
    // Who is under whom follows: Rosa under Leo, Leo under Dina.
    expect(await seat(made.seatId)).toMatchObject({ works: "field", boss: "Leo Lead", holder: { name: "Rosa Rep" }, area: { name: "RX | CEBU MAIN" } });
    expect(now.people.find((one) => one.name === "Leo Lead")?.boss).toBe("Dina Head");
    // Cebu City comes with Cebu, so only Cebu is written; the division holds it too.
    expect(await places(made.seatId)).toEqual([CEBU]);
    expect(now.map.divisions).toContainEqual({ code: CEBU, unitId: made.divisionId });

    // Rosa signs in and sees her own places under the name the Admin gave, never the places' names.
    await login("rosa", "rosa.rep@example.com", rep.password as string);
    const mine = (await (await call("/api/places/mine", undefined, "rosa")).json()) as MyPlaces;
    if ("seats" in mine) expect(mine.seats).toEqual([expect.objectContaining({ hq: "CEBU MAIN", business: "Oncology Care", places: [CEBU] })]);
    const holders = (await (await call("/api/places/holders", undefined, "naresh")).json()) as PlaceHolders;
    expect(holders.businesses.find((one) => one.id === made.divisionId)).toMatchObject({ name: "Oncology Care", head: "Dina Head" });
    // Her orders are the kind picked, whatever the division is called.
    const [kind] = await rows<{ division: string; channel: string }>(db, sql`select seat_division(${made.seatId}) as division, seat_channel(${made.seatId}) as channel`);
    expect(kind).toEqual({ division: "RX Business", channel: "RX" });
  });

  it("gives a place one headquarter, the narrowest winning, and moves doctors with it", async () => {
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`insert into customer (code, name, kind, town_code, added_by) values ('T-DOC-1', 'Dr Test', 'doctor', ${CEBU_CITY}, (select id from person order by id limit 1)) returning id::int as id`,
    );
    const second = await saved({ division: { id: made.divisionId }, team: { id: made.teamId as number }, hq: { name: "Cebu City" }, places: [CEBU_CITY] });
    const areaOf = async () => (await rows<{ area: number }>(db, sql`select area_id::int as area from customer where id = ${doctor?.id}`))[0]?.area;
    expect(await areaOf()).toBe((await seat(second.seatId)).area?.id);
    expect(await places(made.seatId)).toEqual([CEBU]);
    // The first takes the whole region with what is inside: the second is left with none.
    await saved({ division: { id: made.divisionId }, hq: { seatId: made.seatId }, places: [CENTRAL_VISAYAS], inside: true });
    expect(await places(made.seatId)).toEqual([CENTRAL_VISAYAS]);
    expect(await places(second.seatId)).toEqual([]);
    expect(await areaOf()).toBe((await seat(made.seatId)).area?.id);
    // Their own lists of towns say the same as the map, and so does a customer the Admin's desk adds
    // there (25 Dec, the whole check: the list typed long ago stayed, on the CEO's Home too).
    expect((await seat(made.seatId)).area?.cities).toEqual(["Central Visayas"]);
    expect((await seat(second.seatId)).area?.cities).toEqual([]);
    expect(await areaOfTown(db, CEBU_CITY)).toBe((await seat(made.seatId)).area?.id);
    expect(await areaOfCity(db, "Cebu City")).toBe((await seat(made.seatId)).area?.id);
    // It stayed in its team, though the team wasn't said.
    expect((await seat(made.seatId)).unitId).toBe(made.teamId);
    // Places left out are taken back.
    await saved({ division: { id: made.divisionId }, hq: { seatId: made.seatId }, places: [BOHOL] });
    expect(await places(made.seatId)).toEqual([BOHOL]);
  });

  it("leaves the places inside with who has them, of another division too, unless they are taken", async () => {
    const heart = await saved({ division: { name: "Skin Care", sellsLike: "HOSP" }, hq: { name: "Cebu Skin" }, places: [CEBU] });
    const inner = await saved({ division: { id: heart.divisionId }, hq: { name: "Cebu City Skin" }, places: [CEBU_CITY] });
    // Another division takes Cebu: Cebu City stays Skin Care's, its division too.
    const wide = await saved({ division: { id: made.divisionId }, hq: { name: "All Cebu" }, places: [CEBU] });
    expect(await places(heart.seatId)).toEqual([]);
    expect(await places(inner.seatId)).toEqual([CEBU_CITY]);
    expect((await chart()).map.divisions).toEqual(expect.arrayContaining([{ code: CEBU, unitId: made.divisionId }, { code: CEBU_CITY, unitId: heart.divisionId }]));
    // Picked by name together with the province around it, it is taken.
    await saved({ division: { id: made.divisionId }, hq: { seatId: wide.seatId }, places: [CEBU, CEBU_CITY] });
    expect(await places(inner.seatId)).toEqual([]);
    expect((await chart()).map.divisions.filter((one) => one.unitId === heart.divisionId)).toEqual([]);
    // A division that gives a place up: its headquarter gives it up with it, and another's keeps its own.
    await saved({ division: { id: heart.divisionId }, places: [CENTRAL_VISAYAS] });
    expect(await places(wide.seatId)).toEqual([CEBU]);
    const held = (await chart()).map.divisions.filter((one) => one.unitId === made.divisionId).map((one) => one.code);
    await saved({ division: { id: made.divisionId }, places: held.filter((code) => code !== CEBU) });
    expect(await places(wide.seatId)).toEqual([]);
    expect(await places(made.seatId)).toEqual([BOHOL]);
    for (const one of [heart.divisionId]) expect((await call(`/api/company-chart/units/${one}/close`, { all: true })).status).toBe(200);
  });

  it("refuses a name used twice, a team of another division and a place not on the list", async () => {
    const problem = async (body: AreaSave) => {
      const response = await save(body);
      return { status: response.status, ...((await response.json()) as { error: { field?: string } }).error };
    };
    expect(await problem({ division: { name: "oncology care", sellsLike: "HOSP" } })).toMatchObject({ status: 409, field: "divisionName" });
    expect(await problem({ division: { id: made.divisionId }, hq: { name: "Cebu Main" } })).toMatchObject({ status: 409, field: "hqName" });
    expect(await problem({ division: { id: made.divisionId }, places: ["9999999999"] })).toMatchObject({ status: 400, field: "places" });
    const other = (await chart()).units.find((unit) => unit.kind === "team" && unit.id !== made.teamId);
    if (other) expect(await problem({ division: { id: made.divisionId }, team: { id: other.id }, hq: { name: "Y" } })).toMatchObject({ status: 400, field: "team" });
    // Nothing of a refused save stays.
    expect((await chart()).units.flatMap((unit) => unit.seats).some((one) => one.area?.name === "RX | Y")).toBe(false);
  });

  it("moves a headquarter to another division with its places, by the form or dragged on the chart", async () => {
    const other = await saved({ division: { name: "Heart Care", sellsLike: "HOSP" } });
    await saved({ division: { id: other.divisionId }, team: null, hq: { seatId: made.seatId, name: "Bohol" } });
    expect(await seat(made.seatId)).toMatchObject({ unitId: other.divisionId, area: { name: "HOSP | BOHOL" }, holder: { name: "Rosa Rep" } });
    expect(await places(made.seatId)).toEqual([BOHOL]);
    expect((await chart()).map.divisions).toContainEqual({ code: BOHOL, unitId: other.divisionId });
    const back = await app.request(`/api/company-chart/seats/${made.seatId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: cookies.admin as string },
      body: JSON.stringify({ unitId: made.teamId }),
    });
    expect(back.status).toBe(200);
    expect((await chart()).map.divisions).toContainEqual({ code: BOHOL, unitId: made.divisionId });
    expect(await places(made.seatId)).toEqual([BOHOL]);
  });

  it("empties a seat, takes a division's places back, and deletes a division once nobody sits in it", async () => {
    expect((await call(`/api/company-chart/units/${made.divisionId}/close`, { all: true })).status).toBe(409);
    await saved({ division: { id: made.divisionId }, team: { id: made.teamId as number }, hq: { seatId: made.seatId }, head: null, lead: null, person: null });
    expect((await seat(made.seatId)).holder).toBeNull();
    // Left with no seat, Rosa still signs in and opens nobody's work.
    expect((await chart()).people.find((one) => one.name === "Rosa Rep")).toMatchObject({ role: "staff", seats: [] });
    expect((await call("/api/company-chart/areas/clear", { unitId: made.divisionId })).status).toBe(200);
    expect(await places(made.seatId)).toEqual([]);
    expect((await call(`/api/company-chart/units/${made.divisionId}/close`, { all: true })).status).toBe(200);
    expect((await chart()).units.some((unit) => unit.id === made.divisionId || unit.id === made.teamId)).toBe(false);
    // A headquarter of a closed name opens again as itself.
    const again = await saved({ division: { name: "Oncology Care", sellsLike: "RX Business" }, hq: { name: "Bohol" }, places: [BOHOL] });
    expect(await places(again.seatId)).toEqual([BOHOL]);
  });

  it("makes desks that work by phone or online: no places, and the screens of today's telesales desks", async () => {
    const kinds = [
      { name: "Clinic Calls", sellsLike: "MD Telesales", business: "RX", role: "online", module: "online" },
      { name: "Hospital Calls", sellsLike: "TeleSales", business: "HOSP", role: "medrep", module: "medrep" },
    ] as const;
    for (const { name, sellsLike, business, role, module } of kinds) {
      const person = await add(`Seller ${name}`);
      const desk = await saved({ division: { name, sellsLike }, hq: { name, office: true }, person: { id: person.personId } });
      expect(await seat(desk.seatId)).toMatchObject({ module, area: { name: expect.stringContaining(name.toUpperCase()) }, holder: { name: `Seller ${name}` } });
      expect((await save({ division: { id: desk.divisionId }, hq: { seatId: desk.seatId }, places: [BOHOL] })).status).toBe(400);
      await login(name, person.login as string, person.password as string);
      const { me } = (await (await call("/api/me", undefined, name)).json()) as { me: { role: string; business: string; divisions: string[] } };
      expect(me).toMatchObject({ role, business, divisions: [sellsLike] });
    }
  });

  it("keeps the Patient Assistance desk when its division is deleted", async () => {
    const pap = (await chart()).units.find((unit) => unit.channel?.code === "PAP");
    if (!pap) return;
    const box = await saved({ division: { name: "Short Lived", sellsLike: "MT" } });
    await db.execute(sql`update org_unit set parent_id = ${box.divisionId} where id = ${pap.id}`);
    expect((await call(`/api/company-chart/units/${box.divisionId}/close`, { all: true })).status).toBe(200);
    expect((await chart()).units.find((unit) => unit.id === pap.id)).toBeTruthy();
  });
});
