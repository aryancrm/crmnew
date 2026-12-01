// The HQ switch (30 Nov): HQs until the CEO switches to the map; only the CEO switches; who and when
// kept; one press back.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import type { AreaModeState, AreaNames, TeamHqs } from "../types";

const PASSWORD = "test-password-1";
let app: ReturnType<typeof createApp>;
let db: ReturnType<typeof openDatabase>;
const cookies: Record<string, string> = {};
const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "vanessa", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the HQ switch (30 Nov)", () => {
  it("is HQs until the CEO switches it; only the CEO switches; who and when are kept", async () => {
    const read = async () => (await (await call("vanessa", "/api/places/area-mode")).json()) as AreaModeState;
    expect(await read()).toEqual({ mode: "hq", by: null, at: null });
    for (const who of ["vanessa", "admin"]) expect((await call(who, "/api/places/area-mode", { mode: "map" })).status).toBe(403);
    expect((await call("naresh", "/api/places/area-mode", { mode: "map" })).status).toBe(200);
    expect(await read()).toMatchObject({ mode: "map", by: "Naresh" });
    expect((await call("naresh", "/api/places/area-mode", { mode: "hq" })).status).toBe(200);
    expect((await read()).mode).toBe("hq");
    expect((await call("naresh", "/api/places/area-mode", { mode: "nothing" })).status).toBe(400);
  });
});

describe("areas named by their places in map mode (30 Nov, phase 2)", () => {
  it("names Ryan's area by the places split to him; HQ mode names it by its HQ again", async () => {
    const [hers] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u join seat s on s.unit_id = u.id and s.lead join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
        join person p on p.id = h.person_id where u.kind = 'business' and p.email = 'vanessa@2mg.test' limit 1`,
    );
    const [ryan] = await rows<{ person: number; seat: number }>(
      db,
      sql`select p.id::int as person, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' where p.email = 'ryan@2mg.test'`,
    );
    expect((await call("naresh", "/api/places/give", { code: "1300000000", unitId: hers?.id })).status).toBe(200);
    expect((await call("vanessa", "/api/places/split", { code: "1380200000", seatId: ryan?.seat })).status).toBe(200);
    const hqOfRyan = async () =>
      ((await (await call("vanessa", "/api/team/hqs")).json()) as TeamHqs).people.find((one) => one.personId === ryan?.person)?.hq;
    expect(await hqOfRyan()).toBe("Pasay");
    expect((await call("naresh", "/api/places/area-mode", { mode: "map" })).status).toBe(200);
    expect(await hqOfRyan()).toBe("City of Las Piñas");
    const names = (await (await call("vanessa", "/api/places/area-names")).json()) as AreaNames;
    expect(names).toMatchObject({ mode: "map", names: { "HOS | Pasay": "City of Las Piñas" } });
    expect((await call("naresh", "/api/places/area-mode", { mode: "hq" })).status).toBe(200);
    expect(await hqOfRyan()).toBe("Pasay");
  });
});
