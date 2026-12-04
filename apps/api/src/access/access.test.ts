// Roles & permissions (5 Dec 2026). What must hold: the catalogue is the code's (every action, the
// code's roles as its default); a change on the page is what the server then checks; Back to the
// defaults undoes it; the Admin keeps sign-in security; no action is left to nobody; only the Admin
// changes it; every change is logged in words.

import { sql } from "drizzle-orm";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AccessPage } from "../types";
import { ACCESS_ACTIONS, actionKey } from "./catalogue";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const send = (who: string, path: string, body?: unknown, method = body === undefined ? "GET" : "POST") =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const page = async (who = "admin") => (await (await send(who, "/api/admin/access")).json()) as AccessPage;
/** Every action the role may do now, with `key` added or taken off. */
const grantOf = (data: AccessPage, role: string, change: { add?: string; drop?: string } = {}) =>
  data.actions
    .filter((one) => (one.roles ?? []).includes(role as never) && one.key !== change.drop)
    .map((one) => one.key)
    .concat(change.add ? [change.add] : []);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  for (const who of ["admin", "naresh", "fiona", "helen"]) {
    const response = await send("", "/api/auth/login", { email: `${who}@2mg.test`, password: PASSWORD });
    expect(response.status, who).toBe(200);
    cookies[who] = response.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
  }
});

describe("the catalogue", () => {
  it("names every action the code checks, once", () => {
    const keys = ACCESS_ACTIONS.map((one) => one.key);
    expect(new Set(keys).size).toBe(keys.length);
    // Every allow(…, "what") in the code is in the catalogue (the roles are checked as they run).
    const words = new Set<string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith(".ts") && !name.endsWith(".test.ts") && !path.includes("access"))
          for (const found of readFileSync(path, "utf8").matchAll(/\ballow\([^;]*?,\s*"([^"]+)"\)/gs)) words.add(found[1] as string);
      }
    };
    walk(join(__dirname, ".."));
    const missing = [...words].filter((what) => !keys.includes(actionKey(what)));
    expect(missing).toEqual([]);
    expect(words.size).toBeGreaterThan(200);
  });
});

describe("Roles & permissions", () => {
  it("shows every action by module, with who may do it; the CEO reads, only the Admin changes", async () => {
    const data = await page();
    expect(data.can.change).toBe(true);
    expect(data.modules).toContain("Finance – accounting");
    const books = data.actions.find((one) => one.key === "write-the-books");
    expect(books).toMatchObject({ module: "Finance – accounting", kind: "edit", defaults: ["admin", "ceo", "finance"] });
    expect((await page("naresh")).can.change).toBe(false);
    expect((await send("naresh", "/api/admin/access/finance", { grant: [] })).status).toBe(403);
    expect((await send("fiona", "/api/admin/access")).status).toBe(403);
  });

  it("a change is what the server checks from then on; Back to the defaults undoes it", async () => {
    expect((await send("naresh", "/api/audit")).status).toBe(200);
    const data = await page();
    const saved = await send("admin", "/api/admin/access/ceo", { grant: grantOf(data, "ceo", { drop: "read-the-audit" }) });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const after = (await saved.json()) as AccessPage;
    expect(after.actions.find((one) => one.key === "read-the-audit")?.roles).toEqual(["admin"]);
    const refused = await send("naresh", "/api/audit");
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toBe("Only Admin can read the audit.");
    const [logged] = await rows<{ what: string }>(db, sql`select what from activity_log where what like 'Roles & permissions:%' order by id desc limit 1`);
    expect(logged?.what).toBe("Roles & permissions: CEO loses: Read the audit");
    // A role given something new.
    expect((await send("helen", "/api/admin/data-checks")).status).toBe(403);
    await send("admin", "/api/admin/access/hr", { grant: grantOf(await page(), "hr", { add: "check-the-data" }) });
    expect((await send("helen", "/api/admin/data-checks")).status).toBe(200);
    // Back to the defaults: the rules go.
    expect((await send("admin", "/api/admin/access/ceo/defaults", {})).status).toBe(200);
    expect((await send("admin", "/api/admin/access/hr/defaults", {})).status).toBe(200);
    expect((await send("naresh", "/api/audit")).status).toBe(200);
    expect((await send("helen", "/api/admin/data-checks")).status).toBe(403);
    expect(await rows(db, sql`select 1 from access_rule`)).toHaveLength(0);
  });

  it("keeps the Admin's sign-in security, and leaves no action to nobody", async () => {
    const data = await page();
    const locked = await send("admin", "/api/admin/access/admin", { grant: grantOf(data, "admin", { drop: "make-accounts" }) });
    expect(locked.status).toBe(400);
    expect(((await locked.json()) as { error: { message: string } }).error.message).toMatch(/The Admin always keeps sign-in security: Make accounts/);
    const nobody = await send("admin", "/api/admin/access/hr", { grant: grantOf(data, "hr", { drop: "confirm-sign-ups" }) });
    expect(nobody.status).toBe(400);
    expect(((await nobody.json()) as { error: { message: string } }).error.message).toMatch(/Nobody could do this any more: Confirm sign-ups/);
    expect(await rows(db, sql`select 1 from access_rule`)).toHaveLength(0);
  });
});
