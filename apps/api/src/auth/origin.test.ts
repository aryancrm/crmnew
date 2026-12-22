// A change is taken only from the web app's own address (the audit of 22 Dec 2026, H8): a page on
// a sister address carried the person's cookie and its change was accepted.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";

const PASSWORD = "Origin-test-1";
let db: Database;
let app: ReturnType<typeof createApp>;
let cookie = "";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "https://one.example.test" });
  const response = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "ryan@2mg.test", password: PASSWORD }),
  });
  cookie = response.headers.get("set-cookie")?.split(";")[0] as string;
});

const change = (headers: Record<string, string>) =>
  app.request("/api/notifications/read-all", { method: "POST", headers: { cookie, "content-type": "text/plain", ...headers }, body: "{}" });

describe("where a change comes from", () => {
  it("is refused from a sister address or any other site, with the person's cookie or not", async () => {
    for (const origin of ["https://demo.example.test", "https://one.example.test.evil.test", "http://one.example.test", "null"]) {
      const answer = await change({ origin });
      expect(answer.status, origin).toBe(403);
      expect(((await answer.json()) as { error: { code: string } }).error.code).toBe("wrong_origin");
    }
  });

  it("is taken from the web app's own address, from the address the call came in on, and from a server (no Origin)", async () => {
    expect((await change({ origin: "https://one.example.test" })).status).toBe(200);
    expect((await change({ origin: "https://crm.other.test", "x-forwarded-host": "crm.other.test" })).status).toBe(200);
    expect((await change({})).status).toBe(200);
  });

  it("leaves reading alone", async () => {
    expect((await app.request("/api/me", { headers: { cookie, origin: "https://demo.example.test" } })).status).toBe(200);
  });
});
