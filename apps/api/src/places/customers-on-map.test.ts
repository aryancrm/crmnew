// Doctors and patients on the Territory Map (30 Nov): a doctor at his pin, his joined hospital's
// registry place, or his town; patients counted per town only; each person sees what they may see.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CustomersOnMap } from "../types";
import { hospitalByCode } from "./hospitals";
import { pointOf } from "./customers-on-map";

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
  it("places each doctor where he is, counts patients per town, and shows each person their own", async () => {
    const add = async (body: Record<string, unknown>) => ((await (await call("sarla", "/api/customers", body)).json()) as { id: number }).id;
    const townDoctor = await add({ kind: "doctor", name: "Dr. Town Map", licenceNo: "PRC 1110001", townCode: TARLAC_CITY });
    const hospital = await add({ kind: "hospital", name: "Map Cavite Hospital", townCode: "0402105000" });
    expect((await call("naresh", `/api/places/hospital/${CAVITE_HOSPITAL}/join`, { customerId: hospital })).status).toBe(200);
    const hospitalDoctor = await add({ kind: "doctor", name: "Dr. Hospital Map", licenceNo: "PRC 1110002", worksAt: hospital });
    await add({ kind: "doctor", name: "Dr. Nowhere", licenceNo: "PRC 1110003" });
    for (const name of ["Map Patient One", "Map Patient Two"]) await add({ kind: "patient", name, townCode: LAS_PINAS });
    await add({ kind: "patient", name: "Map Patient No Town" });

    const all = await read<CustomersOnMap>("naresh", "/api/places/customers");
    expect(all.doctors.find((one) => one.id === townDoctor)).toMatchObject({ how: "town", at: pointOf(TARLAC_CITY) });
    expect(all.doctors.find((one) => one.id === hospitalDoctor)).toMatchObject({ how: "hospital", at: hospitalByCode(CAVITE_HOSPITAL)?.at });
    expect(all.doctorsUnplaced).toBeGreaterThanOrEqual(1);
    expect(all.patients).toEqual(expect.arrayContaining([expect.objectContaining({ town: LAS_PINAS, count: 2 })]));
    expect(all.patientsUnplaced).toBeGreaterThanOrEqual(1);
    expect(all.points[LAS_PINAS]).toEqual(pointOf(LAS_PINAS));
    // Patients are only counted: no name, no address leaves the server.
    expect(JSON.stringify(all.patients)).not.toContain("Map Patient");

    // Ryan sees the patients of his HQ's town (Las Piñas is Pasay's), not the Tarlac doctor.
    const [pasay] = await rows<{ id: number }>(db, sql`select id::int as id from area where name = 'HOS | Pasay'`);
    expect(pasay).toBeDefined();
    const his = await read<CustomersOnMap>("ryan", "/api/places/customers");
    expect(his.doctors.some((one) => one.id === townDoctor)).toBe(false);
    expect(his.patients.find((one) => one.town === LAS_PINAS)?.count).toBe(2);
    // HR doesn't see customers on the map.
    expect((await call("helen", "/api/places/customers")).status).toBe(403);
  });
});
