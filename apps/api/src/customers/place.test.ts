// A customer's town and barangay picked from the PSA's list (30 Nov, PLACES-PLAN.md phase B): kept
// as codes, the town's name as its city, the barangay its town's own; a town typed before stays as
// it was until a person picks it; a desk's new customer finds its HQ from the picked town.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CustomerDetail, PlaceFound } from "../types";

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

const TARLAC_CITY = "0306916000";
const SAN_VICENTE = "0306916075";
const LAS_PINAS = "1380200000";
const TONDO_BARANGAY_1 = "1380601001";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["sarla", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the place picker (30 Nov)", () => {
  it("finds a town by what is typed, and reads an old typed town as one town only when certain", async () => {
    const found = (await read<{ rows: PlaceFound[] }>("ryan", "/api/places/search?q=tarlac")).rows;
    expect(found[0]).toMatchObject({ code: TARLAC_CITY, name: "City of Tarlac", within: "Tarlac, Central Luzon" });
    expect((await read<{ place: PlaceFound | null }>("ryan", "/api/places/read?text=Tarlac%20City")).place?.code).toBe(TARLAC_CITY);
    expect((await read<{ rows: PlaceFound[] }>("ryan", "/api/places/search?q=las%20pinas")).rows[0]).toMatchObject({ code: LAS_PINAS, within: "Metro Manila" });
    // "San Jose" is a town in many provinces: no guess.
    expect((await read<{ place: PlaceFound | null }>("ryan", "/api/places/read?text=San%20Jose")).place).toBeNull();
    // "Town, Province" (12 Dec): the town in that province first.
    expect((await read<{ rows: PlaceFound[] }>("ryan", "/api/places/search?q=Lasam%2C%20Cagayan")).rows[0]).toMatchObject({ name: "Lasam", within: expect.stringContaining("Cagayan") });
    const sanJose = (await read<{ rows: PlaceFound[] }>("ryan", "/api/places/search?q=San%20Jose%2C%20Batangas")).rows[0];
    expect(sanJose?.within).toContain("Batangas");
  });
});

describe("a customer's town and barangay (30 Nov)", () => {
  it("keeps the picked codes, the town's name as its city, and refuses a barangay of another town", async () => {
    const add = (body: Record<string, unknown>) => call("sarla", "/api/customers", { kind: "patient", phone: "", email: "", ...body });
    expect((await add({ name: "Place Test One", townCode: "0306900000" })).status).toBe(400); // a province, not a town
    expect((await add({ name: "Place Test One", barangayCode: SAN_VICENTE })).status).toBe(400); // no town picked
    expect((await add({ name: "Place Test One", townCode: TARLAC_CITY, barangayCode: TONDO_BARANGAY_1 })).status).toBe(400);
    const made = await add({ name: "Place Test One", townCode: TARLAC_CITY, barangayCode: SAN_VICENTE, city: "ignored when a town is picked" });
    expect(made.status).toBe(200);
    const { id } = (await made.json()) as { id: number };
    const detail = await read<CustomerDetail>("sarla", `/api/customers/${id}`);
    expect(detail.customer).toMatchObject({ townCode: TARLAC_CITY, barangayCode: SAN_VICENTE, barangay: "San Vicente", city: "City of Tarlac, Tarlac" });
  });

  it("leaves a town typed before as it was until a person picks one, then keeps the pick", async () => {
    const made = (await (await call("sarla", "/api/customers", { kind: "patient", name: "Place Test Two", city: "tarlac city" })).json()) as { id: number };
    const before = await read<CustomerDetail>("sarla", `/api/customers/${made.id}`);
    expect(before.customer).toMatchObject({ city: "tarlac city", townCode: null, barangayCode: null });
    // Saved without a pick: still as typed.
    expect((await call("sarla", `/api/customers/${made.id}`, { kind: "patient", name: "Place Test Two", city: "tarlac city", townCode: null })).status).toBe(200);
    expect((await read<CustomerDetail>("sarla", `/api/customers/${made.id}`)).customer.city).toBe("tarlac city");
    // Picked: the codes and the town's name.
    expect((await call("sarla", `/api/customers/${made.id}`, { kind: "patient", name: "Place Test Two", townCode: TARLAC_CITY, barangayCode: null })).status).toBe(200);
    expect((await read<CustomerDetail>("sarla", `/api/customers/${made.id}`)).customer).toMatchObject({ townCode: TARLAC_CITY, city: "City of Tarlac, Tarlac" });
  });

  it("puts a desk's new customer in the one HQ whose towns hold the picked town", async () => {
    const [pasay] = await rows<{ id: number }>(db, sql`select id::int as id from area where name = 'HOS | Pasay'`);
    const made = (await (await call("sarla", "/api/customers", { kind: "patient", name: "Place Test Three", townCode: LAS_PINAS })).json()) as { id: number };
    expect((await read<CustomerDetail>("sarla", `/api/customers/${made.id}`)).customer.areaId).toBe(pasay?.id);
  });
});
