// The Admin's Home (30 Nov): the accounts, who is online and signing in, the activity log's 30 days.
// The Admin's alone.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AdminAccounts, AdminDashboard, JoinerForm, Me } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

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
  for (const name of ["admin", "helen", "naresh"]) {
    const response = await send("", "/api/auth/login", "POST", { email: `${name}@2mg.test`, password: PASSWORD });
    expect(response.status, await response.clone().text()).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  // A refused sign-in, and an account made.
  expect((await send("", "/api/auth/login", "POST", { email: "helen@2mg.test", password: "wrong-one" })).status).toBe(401);
  expect((await send(cookies.admin as string, "/api/admin/accounts", "POST", { email: "new.one@2mginc.com" })).status).toBe(200);
});

describe("the Admin's Home", () => {
  it("counts the accounts, who is online and signing in, and the last 30 days", async () => {
    const response = await send(cookies.admin as string, "/api/admin/dashboard");
    expect(response.status, await response.clone().text()).toBe(200);
    const home = (await response.json()) as AdminDashboard;
    expect(home.people.unassigned).toBe(1);
    expect(home.people.active).toBe(home.people.assigned + home.people.unassigned);
    expect(home.online.now).toBeGreaterThanOrEqual(3);
    expect(home.online.today).toBeGreaterThanOrEqual(3);
    expect(home.online.failedToday).toBe(1);
    expect(home.days).toHaveLength(30);
    const today = home.days.at(-1);
    expect(today?.signIns).toBe(3);
    expect(today?.failed).toBe(1);
    expect(today?.changes).toBeGreaterThanOrEqual(1);
    expect(home.roles.reduce((sum, one) => sum + one.count, 0)).toBe(home.people.assigned);
    expect(home.recent[0]?.kind).toBe("sign_in_failed");
    expect(home.busiest.some((one) => one.roleLabel === "Admin")).toBe(true);
  });

  it("is the Admin's alone", async () => {
    expect((await send(cookies.helen as string, "/api/admin/dashboard")).status).toBe(403);
    expect((await send(cookies.naresh as string, "/api/admin/dashboard")).status).toBe(403);
  });
});

describe("a new company's first HR and CEO", () => {
  it("the Admin starts an account as HR or the CEO; every other role is HR's to give", async () => {
    const made = await send(cookies.admin as string, "/api/admin/accounts", "POST", { email: "first.hr@2mginc.com", label: "First HR", role: "hr" });
    expect(made.status, await made.clone().text()).toBe(200);
    const hr = (await made.json()) as { id: number; email: string; password: string };
    // Any other role is refused, and HR makes no accounts.
    expect((await send(cookies.admin as string, "/api/admin/accounts", "POST", { email: "a.medrep@2mginc.com", role: "medrep" })).status).toBe(400);
    expect((await send(cookies.helen as string, "/api/admin/accounts", "POST", { email: "x@2mginc.com", role: "hr" })).status).toBe(403);

    // They sign in as HR at once.
    const signedIn = await send("", "/api/auth/login", "POST", { email: "first.hr@2mginc.com", password: hr.password });
    expect(signedIn.status).toBe(200);
    expect(((await signedIn.json()) as { me: Me }).me.role).toBe("hr");

    // Never an empty shell: not offered to HR's joiners, not counted as waiting for HR.
    const form = (await (await send(cookies.helen as string, "/api/hr/joiners/form")).json()) as JoinerForm;
    expect(form.accounts.some((one) => one.id === hr.id)).toBe(false);
    const list = (await (await send(cookies.admin as string, "/api/admin/accounts")).json()) as AdminAccounts;
    expect(list.accounts.find((one) => one.id === hr.id)).toMatchObject({ role: "hr", open: false, seat: null });

    const ceo = await send(cookies.admin as string, "/api/admin/accounts", "POST", { email: "owner@2mginc.com", role: "ceo" });
    expect(ceo.status).toBe(200);
  });
});
