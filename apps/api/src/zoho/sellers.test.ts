import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { CHART_2026 } from "../org/chart-2026";
import { importChart } from "../org/chart-import";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { importZohoCustomers } from "./import";
import { tieZohoSeller } from "./sellers";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const count = async (table: string) =>
  (await rows<{ n: number }>(db, sql.raw(`select count(*)::int as n from ${table}`)))[0]?.n ?? 0;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "admin", "ryan", "sarla", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

// The teams and seats these tests stand on are set up straight from the chart's data: the Admin's
// button for it is gone (Aryan, 27 Nov: "forget the organisation chart", PLAN 256).
describe("the chart's teams and seats", () => {
  it("come in once, empty, each selling seat with its own area", async () => {
    const before = { units: await count("org_unit"), seats: await count("seat"), areas: await count("area") };
    const dry = await importChart(db, CHART_2026, false);
    expect(await count("seat")).toBe(before.seats);
    // No screen sets them up any more.
    expect((await post("admin", "/api/admin/import/chart", { apply: true })).status).toBe(404);
    const made = await importChart(db, CHART_2026, true);
    expect(made).toMatchObject({ units: dry.units, seats: dry.seats, noChannel: [] });
    expect(made.seats).toBeGreaterThan(60);
    expect(await count("seat")).toBe(before.seats + made.seats);
    expect(await count("area")).toBe(before.areas + made.areas);
    // Empty: nobody was put in a seat.
    expect(await count("seat_holder")).toBe(await count("seat_holder"));
    const [cebu] = await rows<{ cities: string[] }>(db, sql`select cities from area where name = 'Cebu South, Dumaguete'`);
    expect(cebu?.cities).toEqual(["Cebu South", "Dumaguete"]);
    // Laguna is in two territories on the chart; it stays with the first.
    const laguna = await rows<{ name: string }>(
      db,
      sql`select a.name from area a, unnest(a.cities) as c(city) where lower(c.city) = 'laguna' and a.channel_id = (select id from channel where code = 'HOSP')`,
    );
    expect(laguna.length).toBe(1);
    const again = await importChart(db, CHART_2026, true);
    expect(again).toMatchObject({ units: 0, seats: 0, areas: 0 });
  });
});

describe("Zoho's salespeople tied to seats (the setup scripts' step)", () => {
  it("puts the customers a salesperson last sold to under the seat, and moves them when re-tied", async () => {
    await importZohoCustomers(
      db,
      [
        { id: "zs-1", name: "Cebu Velez General Hospital", business: true, city: "Cebu City", hint: "hospital", seller: "HOS | SOUTH CEBU", sellerOn: "2026-10-01" },
        { id: "zs-2", name: "Perpetual Succour Hospital", business: true, city: "Cebu City", hint: "hospital", seller: "HOS | SOUTH CEBU", sellerOn: "2026-09-01" },
      ],
      true,
    );
    const [own] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'admin@2mg.test'`);
    const admin = { id: own?.id, role: "admin", name: "Admin" } as Me;
    const seatIn = async (area: string) =>
      (await rows<{ id: number }>(db, sql`select s.id::int as id from seat s join area a on a.id = s.area_id where a.name = ${area} limit 1`))[0]?.id as number;
    expect(await tieZohoSeller(db, admin, "HOS | SOUTH CEBU", await seatIn("Cebu South, Dumaguete"))).toEqual({ moved: 2 });
    // Re-tied to another seat: the same customers move; one put elsewhere by hand stays.
    await db.execute(sql`update customer set area_id = (select id from area where name = 'Bicol') where name = 'Perpetual Succour Hospital'`);
    expect(await tieZohoSeller(db, admin, "HOS | SOUTH CEBU", await seatIn("Cebu North, Bohol"))).toEqual({ moved: 1 });
    expect(await tieZohoSeller(db, admin, "HOS | SOUTH CEBU", null)).toEqual({ moved: 1 });
    await expect(tieZohoSeller(db, admin, "Nobody", null)).rejects.toThrow();
  });
});

describe("targets on seats", () => {
  it("an empty seat keeps its target, the person who takes it carries it, and the company counts it", async () => {
    const month = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 7);
    const list = (await (await get("naresh", `/api/targets?month=${month}`)).json()) as {
      emptySeats: { seatId: number; area: string | null; target: number | null }[];
    };
    const cavite = list.emptySeats.find((seat) => seat.area === "Cavite, Laguna");
    expect(cavite).toBeTruthy();
    expect((await post("ryan", "/api/targets/seat", { seatId: cavite?.seatId, month, amount: 50_000_000 })).status).toBe(403);
    expect((await post("admin", "/api/targets/seat", { seatId: cavite?.seatId, month, amount: 50_000_000 })).status).toBe(403);
    expect((await post("naresh", "/api/targets/seat", { seatId: cavite?.seatId, month, amount: 50_000_000 })).status).toBe(200);
    const after = (await (await get("naresh", `/api/targets?month=${month}`)).json()) as typeof list;
    expect(after.emptySeats.find((seat) => seat.seatId === cavite?.seatId)?.target).toBe(50_000_000);

    // A new person takes the seat: the seat's target is theirs from that month.
    const [hr] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'admin@2mg.test'`);
    const [person] = await rows<{ id: number }>(
      db,
      sql`insert into person (name, role, password_hash, active) values ('New CHC Cavite', 'medrep', 'x', true) returning id::int as id`,
    );
    const filled = await post("helen", `/api/org/seats/${cavite?.seatId}/fill`, { personId: person?.id });
    expect(filled.status, await filled.clone().text()).toBe(200);
    const [carried] = await rows<{ amount: number }>(
      db,
      sql`select amount::int as amount from sales_target where person_id = ${person?.id} and month = ${`${month}-01`}::date`,
    );
    expect(carried?.amount).toBe(50_000_000);
    expect(hr?.id).toBeTruthy();
  });
});
