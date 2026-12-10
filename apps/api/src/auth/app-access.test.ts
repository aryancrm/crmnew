// App access (PLAN 45): the Admin gives an app on top of a person's own, to a role, a group or one
// person; it opens the door (signing in there, /api/me's apps) and nothing more; taken back, it
// closes again. A role's own department can't be given; a MedRep can't give anything.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import type { AppAccess } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const login = (name: string, workspace?: string) =>
  app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD, workspace }),
  });
const call = (who: string, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const appsOf = async (who: string) => (((await (await call(who, "GET", "/api/me")).json()) as { me: Me }).me.apps ?? []);
const personId = async (name: string) =>
  (await rows<{ id: number }>(db, sql`select id::int from person where email = ${`${name}@2mg.test`}`))[0]?.id as number;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "ryan", "fiona"]) cookies[name] = (await login(name)).headers.get("set-cookie")?.split(";")[0] as string;
});

describe("app access", () => {
  it("only the Admin sees and gives apps", async () => {
    expect((await call("ryan", "GET", "/api/admin/apps")).status).toBe(403);
    expect((await call("ryan", "POST", "/api/admin/apps", { app: "books", role: "medrep" })).status).toBe(403);
    const read = (await (await call("admin", "GET", "/api/admin/apps")).json()) as AppAccess;
    expect(read.grants).toEqual([]);
    expect(read.apps.map((one) => one.key)).toContain("books");
    expect(read.can.change).toBe(true);
  });

  it("refuses a role's own department, an app that can't be given, and two targets", async () => {
    expect((await call("admin", "POST", "/api/admin/apps", { app: "books", role: "finance" })).status).toBe(400);
    expect((await call("admin", "POST", "/api/admin/apps", { app: "sales", role: "hr" })).status).toBe(400);
    expect((await call("admin", "POST", "/api/admin/apps", { app: "books", role: "medrep", personId: 1 })).status).toBe(400);
  });

  it("a grant to one person opens the door; taken back, it closes", async () => {
    expect((await login("ryan", "books")).status).toBe(403);
    const ryan = await personId("ryan");
    const given = await call("admin", "POST", "/api/admin/apps", { app: "books", personId: ryan });
    expect(given.status, await given.clone().text()).toBe(200);
    expect((await call("admin", "POST", "/api/admin/apps", { app: "books", personId: ryan })).status).toBe(409);
    expect((await login("ryan", "books")).status).toBe(200);
    expect(await appsOf("ryan")).toEqual(["books"]);
    // The door only: Books' own work still needs the permission.
    const { id } = (await given.json()) as { id: number };
    expect((await call("admin", "POST", `/api/admin/apps/${id}/end`, { reason: "" })).status).toBe(400);
    expect((await call("admin", "POST", `/api/admin/apps/${id}/end`, { reason: "Was for the audit week" })).status).toBe(200);
    expect((await login("ryan", "books")).status).toBe(403);
    expect(await appsOf("ryan")).toEqual([]);
  });

  it("a grant to a role or a group reaches its people, and every change is on the log", async () => {
    expect((await call("admin", "POST", "/api/admin/apps", { app: "dispatch", role: "medrep" })).status).toBe(200);
    expect(await appsOf("ryan")).toContain("dispatch");
    expect(await appsOf("fiona")).not.toContain("dispatch");
    const [group] = await rows<{ id: number }>(db, sql`insert into authz.group (code, label) values ('audit_week', 'Audit week') returning id::int`);
    await db.execute(sql`insert into authz.group_member (group_id, person_id) values (${group?.id}, ${await personId("fiona")})`);
    expect((await call("admin", "POST", "/api/admin/apps", { app: "hr", groupId: group?.id })).status).toBe(200);
    expect(await appsOf("fiona")).toContain("hr");
    expect((await login("fiona", "hr")).status).toBe(200);
    const log = await rows<{ what: string }>(db, sql`select what from setup_change where app = 'apps' order by id`);
    expect(log.map((one) => one.what)).toEqual([
      "Books given to Ryan",
      "Books taken back from Ryan: Was for the audit week",
      "Dispatch given to MedRep",
      "HR given to the group Audit week",
    ]);
  });

  it("a role given on top brings the app of its own name, and no other", async () => {
    const marco = await personId("marco");
    const before = await (async () => {
      cookies.marco = (await login("marco")).headers.get("set-cookie")?.split(";")[0] as string;
      return appsOf("marco");
    })();
    expect(before).not.toContain("finance");
    const given = await call("admin", "POST", `/api/access/people/${marco}/roles`, { role: "finance", reason: "Covering the month end", scope: { kind: "company" } });
    expect(given.status, await given.clone().text()).toBe(200);
    const after = await appsOf("marco");
    expect(after).toContain("finance");
    // Finance's role also sees orders and dispatch's work: those apps aren't brought by it.
    expect(after).not.toContain("management");
    expect(after).not.toContain("dispatch");
    expect((await login("marco", "finance")).status).toBe(200);
  });

  it("a seller role given on top works in Sales Hub and CRM in that role (PLAN 47)", async () => {
    const ryan = await personId("ryan");
    const read = async () => ((await (await call("ryan", "GET", "/api/me")).json()) as { me: Me }).me;
    expect((await call("ryan", "POST", "/api/auth/workspace", { workspace: "saleshub" })).status).toBe(200);
    expect((await read()).role).toBe("medrep");
    const given = await call("admin", "POST", `/api/access/people/${ryan}/roles`, { role: "manager", reason: "Covering for the head", scope: { kind: "company" } });
    expect(given.status, await given.clone().text()).toBe(200);
    // The highest seller role held, in either app: the head's work comes on top of his own.
    for (const workspace of ["saleshub", "crm"]) {
      expect((await call("ryan", "POST", "/api/auth/workspace", { workspace })).status).toBe(200);
      const now = await read();
      expect(now.role, workspace).toBe("manager");
      expect(now.seatRole, workspace).toBe("medrep");
    }
    // The old Heads door is Sales Hub's.
    expect((await call("ryan", "POST", "/api/auth/workspace", { workspace: "heads" })).status).toBe(200);
    expect((await read()).workspace).toBe("saleshub");
    expect((await login("ryan", "heads")).status).toBe(200);
  });
});
