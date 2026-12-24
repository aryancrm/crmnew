// Who holds each place (30 Nov, PLACES-PLAN.md phase 2): the CEO and the Admin give places to the businesses,
// the narrowest wins, a business's head splits only its own places and only to its own seats, and
// every change stays in the place's history.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { MyPlaces, PlaceHistoryRow, PlaceHolders } from "../types";
import { chainOf } from "./holders";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const read = async <T>(who: string, path: string) => (await (await call(who, path)).json()) as T;

const CENTRAL_VISAYAS = "0700000000";
const CEBU = "0702200000";
const BOHOL = "0701200000";
const CEBU_CITY = "0730600000";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "vanessa", "ryan", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("a place's chain", () => {
  it("reads a city up to its province and region, a Metro Manila district as its own province", () => {
    expect(chainOf(CEBU_CITY)).toEqual([CEBU_CITY, CEBU, CENTRAL_VISAYAS]);
    expect(chainOf(CEBU)).toEqual([CEBU, CENTRAL_VISAYAS]);
    expect(chainOf(CENTRAL_VISAYAS)).toEqual([CENTRAL_VISAYAS]);
    expect(chainOf("1307400000")).toEqual(["1307400000", "1300000000"]);
  });
});

describe("who holds each place (30 Nov)", () => {
  it("lets the CEO and the Admin give places, a head split only his own, and keeps every change", async () => {
    // Vanessa's business (the one whose lead seat she holds) and another business.
    const [hers] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u join seat s on s.unit_id = u.id and s.lead join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
        join person p on p.id = h.person_id where u.kind = 'business' and p.email = 'vanessa@2mg.test' limit 1`,
    );
    if (!hers) throw new Error("Vanessa leads no business in the demo");
    let [other] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where kind = 'business' and id <> ${hers.id} limit 1`);
    if (!other) {
      [other] = await rows<{ id: number }>(
        db,
        sql`insert into org_unit (name, kind, parent_id) values ('Test Business', 'business', (select id from org_unit where kind = 'company')) returning id::int as id`,
      );
    }
    const otherId = other?.id as number;
    const [ryanSeat] = await rows<{ id: number }>(
      db,
      sql`select h.seat_id::int as id from seat_holder h join person p on p.id = h.person_id where p.email = 'ryan@2mg.test' and h.kind = 'holder' limit 1`,
    );

    // The CEO and the Admin give; a head and a seller can't.
    expect((await call("admin", "/api/places/give", { code: CENTRAL_VISAYAS, unitId: hers.id })).status).toBe(200);
    expect((await call("admin", "/api/places/give", { code: CENTRAL_VISAYAS, unitId: null })).status).toBe(200);
    for (const who of ["vanessa", "ryan"])
      expect((await call(who, "/api/places/give", { code: CENTRAL_VISAYAS, unitId: hers.id })).status).toBe(403);
    expect((await call("naresh", "/api/places/give", { code: CENTRAL_VISAYAS, unitId: hers.id })).status).toBe(200);
    // Bohol inside it to the other business: the narrowest wins there.
    expect((await call("naresh", "/api/places/give", { code: BOHOL, unitId: otherId })).status).toBe(200);
    expect((await call("naresh", "/api/places/give", { code: "9999999999", unitId: otherId })).status).toBe(400);

    const seen = await read<PlaceHolders>("vanessa", "/api/places/holders");
    expect(seen.grants.map((one) => [one.code, one.unitId]).sort()).toEqual([
      [CENTRAL_VISAYAS, hers.id],
      [BOHOL, otherId],
    ].sort());
    expect(seen.can).toMatchObject({ give: false });
    expect(seen.can.split).toContain(hers.id);
    expect(seen.can.split).not.toContain(otherId);
    // The map's people (1 Dec): the head reads her business's seats (Ryan's among them) as the ones
    // under her; the CEO reads every business's, none "under" him.
    expect(seen.people.some((one) => one.seatId === ryanSeat?.id && one.unitId === hers.id)).toBe(true);
    expect(seen.people.every((one) => one.unitId === hers.id)).toBe(true);
    expect(seen.under.sort()).toEqual(seen.people.map((one) => one.seatId).sort());
    const ceoSees = await read<PlaceHolders>("naresh", "/api/places/holders");
    expect(ceoSees.under).toEqual([]);
    expect(ceoSees.people.length).toBeGreaterThanOrEqual(seen.people.length);
    expect(ceoSees.people.every((one) => ceoSees.businesses.some((business) => business.id === one.unitId))).toBe(true);

    // Vanessa splits Cebu City (her business's, by its region) to Ryan's seat; Bohol is not hers.
    expect((await call("vanessa", "/api/places/split", { code: CEBU_CITY, seatId: ryanSeat?.id })).status).toBe(200);
    expect((await call("vanessa", "/api/places/split", { code: BOHOL, seatId: ryanSeat?.id })).status).toBe(403);
    // A seller can't split; a place nobody was given can't be split.
    expect((await call("ryan", "/api/places/split", { code: CEBU_CITY, seatId: ryanSeat?.id })).status).toBe(403);
    expect((await call("naresh", "/api/places/split", { code: "0100000000", seatId: ryanSeat?.id })).status).toBe(400);
    const after = await read<PlaceHolders>("vanessa", "/api/places/holders");
    expect(after.seats).toEqual([expect.objectContaining({ code: CEBU_CITY, seatId: ryanSeat?.id, unitId: hers.id })]);
    // Ryan sees his own places (30 Nov, map phase A), and the hospitals inside them, not others.
    const mine = await read<MyPlaces>("ryan", "/api/places/mine");
    expect(mine.seats).toEqual([expect.objectContaining({ seatId: ryanSeat?.id, places: [CEBU_CITY], acting: false })]);
    expect((await call("ryan", "/api/places/hospital/1689")).status).toBe(200);
    expect((await call("ryan", "/api/places/hospital/6034")).status).toBe(403);
    expect((await call("ryan", "/api/places/hospital-joins")).status).toBe(200);

    // Taken back and given again: both stay in the history, newest first, never deleted.
    expect((await call("naresh", "/api/places/give", { code: BOHOL, unitId: null })).status).toBe(200);
    expect((await call("naresh", "/api/places/give", { code: BOHOL, unitId: hers.id })).status).toBe(200);
    const history = (await read<{ rows: PlaceHistoryRow[] }>("naresh", `/api/places/history?code=${BOHOL}`)).rows;
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ what: "business", endedAt: null });
    expect(history[1]).toMatchObject({ what: "business", endedBy: "Naresh" });
    // The Patient Assistance Program is no business: never offered, never given (30 Nov).
    const [pap] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u join channel ch on ch.id = u.channel_id where ch.code = 'PAP' and u.kind = 'business' limit 1`,
    );
    if (pap) {
      expect((await read<PlaceHolders>("naresh", "/api/places/holders")).businesses.some((one) => one.id === pap.id)).toBe(false);
      expect((await call("naresh", "/api/places/give", { code: CEBU, unitId: pap.id })).status).toBe(400);
    }
    // A seller doesn't read who holds the places.
    expect((await call("ryan", "/api/places/holders")).status).toBe(403);
  });
});
