// A change to someone's account asks the Admin's own password (26 Dec 2026): unlock, a new
// password, the work email, signing out everywhere. And the account's history for the record.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AccountHistory } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let helen = 0;

const send = (cookie: string, path: string, method = "GET", body?: unknown) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "naresh"]) {
    const response = await send("", "/api/auth/login", "POST", { email: `${name}@2mg.test`, password: PASSWORD });
    expect(response.status, await response.clone().text()).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const [row] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'helen@2mg.test'`);
  helen = row?.id ?? 0;
});

describe("an account's actions behind the Admin's password", () => {
  it("unlocks a locked account only with the Admin's own password", async () => {
    await db.execute(sql`update person set failed_logins = 9, locked_until = now() + interval '1 hour' where id = ${helen}`);
    expect((await send(cookies.admin as string, `/api/admin/accounts/${helen}/unlock`, "POST", {})).status).toBe(403);
    expect((await send(cookies.admin as string, `/api/admin/accounts/${helen}/unlock`, "POST", { password: "not-it" })).status).toBe(403);
    const done = await send(cookies.admin as string, `/api/admin/accounts/${helen}/unlock`, "POST", { password: PASSWORD });
    expect(done.status, await done.clone().text()).toBe(200);
    const [row] = await rows<{ failed: number; locked: string | null }>(db, sql`select failed_logins::int as failed, locked_until::text as locked from person where id = ${helen}`);
    expect(row).toEqual({ failed: 0, locked: null });
    // She signs in again.
    expect((await send("", "/api/auth/login", "POST", { email: "helen@2mg.test", password: PASSWORD })).status).toBe(200);
  });

  it("gives a new password and signs out everywhere only with it", async () => {
    expect((await send(cookies.admin as string, `/api/admin/accounts/${helen}/password`, "POST", { password: "not-it" })).status).toBe(403);
    const given = await send(cookies.admin as string, `/api/admin/accounts/${helen}/password`, "POST", { password: PASSWORD });
    expect(given.status, await given.clone().text()).toBe(200);
    expect(((await given.json()) as { password: string }).password.length).toBeGreaterThan(6);
    expect((await send(cookies.admin as string, `/api/admin/accounts/${helen}/sessions/end`, "POST", {})).status).toBe(403);
    expect((await send(cookies.admin as string, `/api/admin/accounts/${helen}/sessions/end`, "POST", { password: PASSWORD })).status).toBe(200);
  });

  it("is the Admin's alone, password or not", async () => {
    expect((await send(cookies.naresh as string, `/api/admin/accounts/${helen}/unlock`, "POST", { password: PASSWORD })).status).toBe(403);
    expect((await send(cookies.naresh as string, `/api/admin/accounts/${helen}/history`)).status).toBe(403);
  });

  it("shows what was done to the account, newest first", async () => {
    const response = await send(cookies.admin as string, `/api/admin/accounts/${helen}/history`);
    expect(response.status, await response.clone().text()).toBe(200);
    const history = (await response.json()) as AccountHistory;
    const what = history.events.map((one) => one.what);
    expect(what).toContain("Account unlocked");
    expect(what).toContain("One-time password given");
    expect(what.indexOf("Other devices signed out")).toBeLessThan(what.indexOf("Account unlocked"));
  });
});
