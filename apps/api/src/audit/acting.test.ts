// Acting through an account (docs/PLAN.md 33, 29 Nov): the Admin looks as HR, types its own password
// again, changes something through HR's account, and every line of it is written with both names.
// The CEO looks only. The activity log is never changed.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AuditTrail, Me } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const send = (cookie: string, path: string, method = "GET", body?: unknown) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie, "x-forwarded-for": "203.0.113.7", "user-agent": "test-browser" },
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
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
});

/** Opens someone's screen: the looking session's cookie and the way back. */
async function lookAs(who: string, target: string) {
  const opened = await send(cookies[who] as string, `/api/auth/view/${ids[target]}`, "POST");
  expect(opened.status, await opened.clone().text()).toBe(200);
  const set = opened.headers.getSetCookie();
  const looking = set.find((one) => one.startsWith("sid="))?.split(";")[0] as string;
  const back = set.find((one) => !one.startsWith("sid="))?.split(";")[0] as string;
  return { looking, both: `${looking}; ${back}` };
}

const holiday = (name: string) => ({ day: "2026-12-14", name, kind: "special", province: "Cebu", town: "Cebu City" });

describe("the Admin acting through HR's account", () => {
  it("looks only until it types its own password again, then acts with both names written", async () => {
    const { looking, both } = await lookAs("admin", "helen");
    // Looking only: a change is refused, and says how to act.
    const refused = await send(looking, "/api/hr/holidays", "POST", holiday("Looking only"));
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toContain("Confirm with your own password");

    // HR's password isn't asked, and a wrong one of the Admin's doesn't open it.
    expect((await send(looking, "/api/auth/act", "POST", { password: "not-it" })).status).toBe(400);
    const acted = await send(looking, "/api/auth/act", "POST", { password: PASSWORD });
    expect(acted.status, await acted.clone().text()).toBe(200);
    const me = ((await acted.json()) as { me: Me }).me;
    expect(me.acting?.idleMinutes).toBe(15);
    expect(new Date(me.acting?.endsBy as string).getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);

    // Now it works, as HR, written as the Admin's.
    const made = await send(looking, "/api/hr/holidays", "POST", holiday("Acting through HR"));
    expect(made.status, await made.clone().text()).toBe(200);
    const [line] = await rows<{ doer: number; through: number; ip: string; device: string; session: number | null }>(
      db,
      sql`select doer_id::int as doer, through_id::int as through, ip, device, session_id::int as session from activity_log
        where kind = 'change' and path = '/api/hr/holidays' and status = 200 order by id desc limit 1`,
    );
    expect(line).toMatchObject({ doer: ids.admin, through: ids.helen, ip: "203.0.113.7", device: "test-browser" });
    expect(line?.session).toBeGreaterThan(0);

    // Stopping goes back to looking only.
    expect((await send(looking, "/api/auth/act/stop", "POST")).status).toBe(200);
    expect((await send(looking, "/api/hr/holidays", "POST", holiday("After stopping"))).status).toBe(403);

    // Going back is written too.
    expect((await send(both, "/api/auth/view/back", "POST")).status).toBe(200);
    const kinds = await rows<{ kind: string }>(
      db,
      sql`select kind from activity_log where doer_id = ${ids.admin} and through_id = ${ids.helen} and kind <> 'change' order by id`,
    );
    expect(kinds.map((one) => one.kind)).toEqual(["look_start", "act_refused", "act_start", "act_end", "look_end"]);
  });

  it("ends after 15 minutes without a press", async () => {
    const { looking } = await lookAs("admin", "helen");
    expect((await send(looking, "/api/auth/act", "POST", { password: PASSWORD })).status).toBe(200);
    await db.execute(sql`update session set acting_seen = now() - interval '16 minutes' where acting_since is not null`);
    expect((await send(looking, "/api/hr/holidays", "POST", holiday("Too late"))).status).toBe(403);
    const alive = await send(looking, "/api/auth/act/alive", "POST");
    expect(((await alive.json()) as { acting: unknown }).acting).toBeNull();
    const [ended] = await rows<{ what: string }>(db, sql`select what from activity_log where kind = 'act_end' order by id desc limit 1`);
    expect(ended?.what).toContain("15 minutes idle");
  });

  it("the CEO looks only and can't act", async () => {
    const { looking } = await lookAs("naresh", "helen");
    expect((await send(looking, "/api/auth/act", "POST", { password: PASSWORD })).status).toBe(403);
  });
});

describe("the activity log", () => {
  it("writes sign-ins and refused ones, shows them on the Audit, and is never changed", async () => {
    expect((await send("", "/api/auth/login", "POST", { email: "helen@2mg.test", password: "wrong" })).status).toBe(401);
    expect((await send("", "/api/auth/login", "POST", { email: "nobody@2mg.test", password: "wrong" })).status).toBe(401);
    const refused = await rows<{ doer: number | null; what: string }>(
      db,
      sql`select doer_id::int as doer, what from activity_log where kind = 'sign_in_failed' order by id`,
    );
    expect(refused).toMatchObject([
      { doer: ids.helen, what: 'Wrong password (login "helen@2mg.test")' },
      { doer: null, what: 'Unknown or closed login (login "nobody@2mg.test")' },
    ]);

    const audit = await send(cookies.admin as string, "/api/audit?kind=security");
    expect(audit.status).toBe(200);
    const lines = ((await audit.json()) as AuditTrail).lines;
    expect(lines.some((one) => one.who.startsWith("Admin") && one.who.includes("through Helen"))).toBe(true);

    await expect(db.execute(sql`update activity_log set what = 'changed'`)).rejects.toThrow();
    await expect(db.execute(sql`delete from activity_log`)).rejects.toThrow();
  });
});
