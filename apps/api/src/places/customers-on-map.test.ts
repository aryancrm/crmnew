// Doctors and patients on the Territory Map (30 Nov): a doctor at his pin, his joined hospital's
// registry place, or his town; each patient a dot round their town's middle (1 Dec: a press opens
// their history), never where they live; our hospitals not matched yet at their town; each person
// sees what they may see.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CustomersOnMap } from "../types";
import { hospitalByCode } from "./hospitals";
import { pointOf, roundTown } from "./customers-on-map";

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
const LAS_PINAS = "1380200000";
const CAVITE_HOSPITAL = "467";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "sarla", "ryan", "helen"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("doctors and patients on the map (30 Nov)", () => {
  it("places each doctor where he is, each patient round their town, and shows each person their own", async () => {
    const add = async (body: Record<string, unknown>) => ((await (await call("sarla", "/api/customers", body)).json()) as { id: number }).id;
    const townDoctor = await add({ kind: "doctor", name: "Dr. Town Map", licenceNo: "PRC 1110001", townCode: TARLAC_CITY });
    const hospital = await add({ kind: "hospital", name: "Map Cavite Hospital", townCode: "0402105000" });
    expect((await call("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: hospital })).status).toBe(200);
    const hospitalDoctor = await add({ kind: "doctor", name: "Dr. Hospital Map", licenceNo: "PRC 1110002", worksAt: hospital });
    await add({ kind: "doctor", name: "Dr. Nowhere", licenceNo: "PRC 1110003" });
    for (const name of ["Map Patient One", "Map Patient Two"]) await add({ kind: "patient", name, townCode: LAS_PINAS });
    await add({ kind: "patient", name: "Map Patient No Town" });
    const unmatched = await add({ kind: "hospital", name: "Map Unmatched Hospital", townCode: TARLAC_CITY });

    const all = await read<CustomersOnMap>("naresh", "/api/places/customers");
    expect(all.doctors.find((one) => one.id === townDoctor)).toMatchObject({ how: "town", at: pointOf(TARLAC_CITY) });
    expect(all.doctors.find((one) => one.id === hospitalDoctor)).toMatchObject({ how: "hospital", at: hospitalByCode(CAVITE_HOSPITAL)?.at });
    expect(all.doctorsUnplaced).toBeGreaterThanOrEqual(1);
    // Each patient a dot: the first at the town's middle, the next round it; no street, no barangay.
    const inLasPinas = all.patients.filter((one) => one.town === LAS_PINAS && one.name.startsWith("Map Patient"));
    expect(inLasPinas.map((one) => one.name).sort()).toEqual(["Map Patient One", "Map Patient Two"]);
    const middle = pointOf(LAS_PINAS) as [number, number];
    for (const one of inLasPinas) expect(Math.hypot(one.at[0] - middle[0], one.at[1] - middle[1])).toBeLessThan(0.05);
    expect(new Set(inLasPinas.map((one) => one.at.join(","))).size).toBe(2);
    expect(Object.keys(inLasPinas[0] ?? {}).sort()).toEqual(["at", "id", "name", "province", "town"]);
    expect(all.patientsUnplaced).toBeGreaterThanOrEqual(1);
    expect(roundTown(middle, 0)).toEqual(middle);
    // Our hospital not matched to the registry yet is on the map at its town; the joined one is not
    // listed twice (it shows as its registry hospital).
    expect(all.hospitals.find((one) => one.id === unmatched)).toMatchObject({ town: TARLAC_CITY });
    expect(all.hospitals.some((one) => one.id === hospital)).toBe(false);

    // Ryan sees the patients of his HQ's town (Las Piñas is Pasay's), not the Tarlac doctor.
    const [pasay] = await rows<{ id: number }>(db, sql`select id::int as id from area where name = 'HOS | Pasay'`);
    expect(pasay).toBeDefined();
    const his = await read<CustomersOnMap>("ryan", "/api/places/customers");
    expect(his.doctors.some((one) => one.id === townDoctor)).toBe(false);
    expect(his.patients.filter((one) => one.town === LAS_PINAS && one.name.startsWith("Map Patient")).length).toBe(2);
    // HR doesn't see customers on the map.
    expect((await call("helen", "/api/places/customers")).status).toBe(403);
  });
});
