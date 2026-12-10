// The company's security policy (PLAN 45): the Admin sets it, sign-in follows it. A longer password
// is asked, fewer wrong tries lock, a role asked to use two-step opens nothing else until it is on;
// a MedRep can't change it; the change, with what it was, is on the Activity log.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me, SecurityPolicy } from "../types";
import { POLICY_DEFAULT } from "./rules";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const login = (name: string, password = PASSWORD) =>
  app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `${name}@2mg.test`, password }),
  });
const call = (who: string, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const save = (policy: Partial<SecurityPolicy>) => call("admin", "POST", "/api/admin/security", { ...POLICY_DEFAULT, ...policy });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "ryan", "sarla"]) {
    cookies[name] = (await login(name)).headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the security policy", () => {
  it("starts as the code always was, and only the Admin changes it", async () => {
    const read = (await (await call("admin", "GET", "/api/admin/security")).json()) as SecurityPolicy;
    expect(read).toEqual(POLICY_DEFAULT);
    expect((await call("ryan", "GET", "/api/admin/security")).status).toBe(403);
    expect((await call("ryan", "POST", "/api/admin/security", POLICY_DEFAULT)).status).toBe(403);
    expect((await save({ minLength: 4 })).status).toBe(400);
  });

  it("asks a longer password, with letters and numbers", async () => {
    expect((await save({ minLength: 12, needsMix: true })).status).toBe(200);
    const short = await call("sarla", "POST", "/api/auth/password", { current: PASSWORD, next: "abc12345" });
    expect(await short.text()).toContain("at least 12");
    const noDigits = await call("sarla", "POST", "/api/auth/password", { current: PASSWORD, next: "abcdefghijklmn" });
    expect(await noDigits.text()).toContain("letters and numbers");
  });

  it("locks after the policy's tries", async () => {
    expect((await save({ maxTries: 3, lockMinutes: 30 })).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await login("marco", "wrong-one")).status).toBe(401);
    const locked = await login("marco");
    expect(locked.status).toBe(429);
    expect(await locked.text()).toContain("30 minutes");
  });

  it("a role asked to use two-step opens nothing else until it is on", async () => {
    expect((await save({ twoStepRoles: ["medrep"] })).status).toBe(200);
    const me = ((await (await call("ryan", "GET", "/api/me")).json()) as { me: Me }).me;
    expect(me.twoStepRequired).toBe(true);
    const shut = await call("ryan", "GET", "/api/orders");
    expect(shut.status).toBe(403);
    expect(await shut.text()).toContain("two-step");
    // Turning it on is open (it asks the password first).
    expect((await call("ryan", "POST", "/api/auth/two-step/start", { password: PASSWORD })).status).toBe(200);
    // Others are not asked.
    expect((await call("sarla", "GET", "/api/orders")).status).toBe(200);
    expect((await save({})).status).toBe(200);
    expect((await call("ryan", "GET", "/api/orders")).status).toBe(200);
  });

  it("each change is on the Activity log", async () => {
    const audit = (await (await call("admin", "GET", "/api/audit?kind=setup")).json()) as { lines: { what: string; link: string | null }[] };
    expect(audit.lines.filter((line) => line.what === "Security policy changed").length).toBeGreaterThanOrEqual(4);
    expect(audit.lines[0]?.link).toBe("/admin/security");
  });
});
