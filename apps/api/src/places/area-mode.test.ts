// The HQ switch (30 Nov): HQs until the CEO switches to the map; only the CEO switches; who and when
// kept; one press back.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AreaModeState } from "../types";

const PASSWORD = "test-password-1";
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  const db = openDatabase({ dir: "memory" });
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
