// Doctors and hospitals follow the map (Aryan, 30 Nov: "yes, follow the map"; PLACES-PLAN.md phase
// C): a doctor's or hospital's town in a territory puts it in that seat's HQ; a hospital's orders
// count for that seat whoever takes them (an empty seat: the lead above it); a re-split moves it,
// every move kept; patients don't move; a place given to another business ends its old territories.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";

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

const CENTRAL_LUZON = "0300000000";
const TARLAC = "0306900000";
const TARLAC_CITY = "0306916000";
const one = async <T>(query: ReturnType<typeof sql>) => (await rows<T>(db, query))[0] as T;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "vanessa", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("doctors and hospitals follow the map (30 Nov)", () => {
  it("moves them with the head's split, credits a hospital's orders to its territory, keeps every move", async () => {
    const hers = await one<{ id: number }>(
      sql`select u.id::int as id from org_unit u join seat s on s.unit_id = u.id and s.lead join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
        join person p on p.id = h.person_id where u.kind = 'business' and p.email = 'vanessa@2mg.test' limit 1`,
    );
    const ryan = await one<{ seat: number; area: number }>(
      sql`select s.id::int as seat, s.area_id::int as area from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
        join person p on p.id = h.person_id where p.email = 'ryan@2mg.test'`,
    );
    const daniel = await one<{ id: number }>(sql`select id::int as id from person where email = 'daniel@2mg.test'`);
    // A second territory in her business, nobody in it yet, under Daniel.
    const tarlacArea = await one<{ id: number }>(
      sql`insert into area (channel_id, name) values ((select channel_id from area where id = ${ryan.area}), 'HOS | Tarlac') returning id::int as id`,
    );
    const empty = await one<{ id: number }>(
      sql`insert into seat (unit_id, title, module, area_id, boss_id) values ((select unit_id from seat where id = ${ryan.seat}), 'MedRep', 'medrep', ${tarlacArea.id}, ${daniel.id})
        returning id::int as id`,
    );

    // Added in Tarlac City before any territory: no HQ by the map.
    const add = async (kind: string, name: string, more: Record<string, unknown> = {}) => {
      const response = await call("sarla", "/api/customers", { kind, name, townCode: TARLAC_CITY, ...more });
      const body = (await response.json()) as { id: number };
      expect(response.status, JSON.stringify(body)).toBe(200);
      return body.id;
    };
    const hospital = await add("hospital", "Map Test Hospital");
    const doctor = await add("doctor", "Dr. Map Test", { licenceNo: "PRC 0987654" });
    const patient = await add("patient", "Map Test Patient");
    const where = (id: number) => one<{ area: number | null; seat: number | null }>(sql`select area_id::int as area, map_seat_id::int as seat from customer where id = ${id}`);
    expect(await where(hospital)).toEqual({ area: null, seat: null });

    // The CEO gives Central Luzon to her business; she splits Tarlac to Ryan's territory.
    expect((await call("naresh", "/api/places/give", { code: CENTRAL_LUZON, unitId: hers.id })).status).toBe(200);
    expect((await call("vanessa", "/api/places/split", { code: TARLAC, seatId: ryan.seat })).status).toBe(200);
    expect(await where(hospital)).toEqual({ area: ryan.area, seat: ryan.seat });
    expect((await where(doctor)).area).toBe(ryan.area);
    // A patient doesn't move by the map.
    expect((await where(patient)).area).toBeNull();

    // An order on the hospital taken by Daniel counts for Ryan's territory, not Daniel's seat.
    const order = async (customerId: number, code: string) =>
      one<{ seat: number; covered: boolean; lead: number | null }>(
        sql`insert into sales_order (code, customer_id, medrep_id, raised_by, status, payment_terms, total, source, order_type, submitted_at)
          values (${code}, ${customerId}, ${daniel.id}, ${daniel.id}, 'pending_approval', 'cod', 1000, 'Hospital order', 'no_po', now())
          returning seat_id::int as seat, covered, cover_lead_id::int as lead`,
      );
    expect(await order(hospital, "MAP-1")).toMatchObject({ seat: ryan.seat, covered: false });
    // The patient's order stays with whoever took it.
    expect((await order(patient, "MAP-2")).seat).not.toBe(ryan.seat);

    // She moves Tarlac City (narrower) to the empty territory: the hospital and doctor move, the old
    // order keeps its seat, a new one counts for the empty seat, through Daniel above it.
    expect((await call("vanessa", "/api/places/split", { code: TARLAC_CITY, seatId: empty.id })).status).toBe(200);
    expect(await where(hospital)).toEqual({ area: tarlacArea.id, seat: empty.id });
    expect((await one<{ seat: number }>(sql`select seat_id::int as seat from sales_order where code = 'MAP-1'`)).seat).toBe(ryan.seat);
    expect(await order(hospital, "MAP-3")).toMatchObject({ seat: empty.id, covered: true, lead: daniel.id });
    const moves = await rows<{ from: number | null; to: number; place: string; why: string }>(
      db,
      sql`select from_area::int as from, to_area::int as to, place_code as place, why from customer_move where customer_id = ${hospital} order by id`,
    );
    expect(moves).toEqual([
      { from: null, to: ryan.area, place: TARLAC, why: "map" },
      { from: ryan.area, to: tarlacArea.id, place: TARLAC_CITY, why: "map" },
    ]);

    // Management's hand-picked HQ doesn't stand over the map's.
    await call("sarla", `/api/customers/${hospital}`, { kind: "hospital", name: "Map Test Hospital", townCode: TARLAC_CITY, areaId: ryan.area });
    expect((await where(hospital)).area).toBe(tarlacArea.id);

    // The CEO gives Tarlac to another business: her territories there end, the customers stay put.
    const other = await one<{ id: number }>(
      sql`insert into org_unit (name, kind, parent_id) values ('Other Business', 'business', (select id from org_unit where kind = 'company')) returning id::int as id`,
    );
    expect((await call("naresh", "/api/places/give", { code: TARLAC, unitId: other.id })).status).toBe(200);
    expect((await one<{ open: number }>(sql`select count(*)::int as open from place_seat where ended_at is null and place_code in (${TARLAC}, ${TARLAC_CITY})`)).open).toBe(0);
    expect(await where(hospital)).toEqual({ area: tarlacArea.id, seat: null });
  });
});
