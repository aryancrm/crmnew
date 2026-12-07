// The authorization engine, phase A (5 Dec 2026). What must hold:
//  - parity: after the catalogue is written in, every permission is held by exactly the roles the
//    code gives it (256 × 13: nothing changes for anyone);
//  - codes are application.resource.action, one per action;
//  - roles given on top of the seat's add up, and stop when ended; a seat never gives CEO or Admin;
//  - each company's rules are its own (tenant isolation): a change in one never reaches another;
//  - another server's change is seen once the version moved;
//  - the change log can't be changed; the earlier page's rules are carried over once.

import { sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { asCompany } from "../companies/context";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { ROLES } from "../people/roles";
import { seedDemo } from "../seed";
import { ACCESS_ACTIONS } from "./catalogue";
import { extraRolesOf, forgetAccessRules, holdersOf, loadAccessRules } from "./rules";
import { syncAuthz, systemSetCode } from "./sync";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] ?? "" } });
const one = async <T>(query: ReturnType<typeof sql>) => (await rows<T>(db, query))[0] as T;
const ref = (orgId: string) => ({ orgId, name: orgId, code: orgId, loginDomain: `${orgId}.test`, home: false });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  for (const who of ["helen", "naresh", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${who}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status, who).toBe(200);
    cookies[who] = response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  }
});
afterEach(() => vi.useRealTimers());

describe("the permissions", () => {
  it("are application.resource.action, one per action, and written into the company", async () => {
    const codes = ACCESS_ACTIONS.map((action) => action.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[a-z_]+\.[a-z0-9_]+\.[a-z_]+$/);
    await loadAccessRules(db);
    expect(await one<{ n: number }>(sql`select count(*)::int as n from authz.permission where retired_at is null`)).toEqual({ n: codes.length });
  });

  it("parity: every permission is held by exactly the roles the code gives it", async () => {
    await loadAccessRules(db, true);
    const differ: string[] = [];
    for (const action of ACCESS_ACTIONS) {
      if (action.roles === null) continue;
      for (const role of ROLES)
        if (holdersOf(action.code).has(role) !== action.roles.includes(role)) differ.push(`${action.code} × ${role}`);
    }
    expect(differ).toEqual([]);
    // Each system role holds its permissions through its own set.
    const sets = await rows<{ role: string; code: string }>(
      db,
      sql`select l.role, s.code from authz.role_permission_set l join authz.permission_set s on s.id = l.set_id order by l.role`,
    );
    expect(sets).toHaveLength(ROLES.length);
    for (const set of sets) expect(set.code).toBe(systemSetCode(set.role as never));
  });

  it("writing the catalogue in again changes nothing", async () => {
    const before = await one<{ version: number }>(sql`select version::int as version from authz.state`);
    expect(await syncAuthz(db)).toEqual({ changed: false });
    expect(await one<{ version: number }>(sql`select version::int as version from authz.state`)).toEqual(before);
  });

  it("a permission renamed in the code (same action) is retired and the new one takes its action", async () => {
    // As live had it before 7 Dec: the change-logins action under its old code.
    await db.execute(sql`delete from authz.permission_set_item where permission = 'hr.logins.change'`);
    await db.execute(sql`update authz.permission set code = 'hr.logins.update' where code = 'hr.logins.change'`);
    expect(await syncAuthz(db)).toEqual({ changed: true });
    expect(await one(sql`select action_key, retired_at is not null as retired from authz.permission where code = 'hr.logins.update'`)).toEqual({
      action_key: "retired:hr.logins.update",
      retired: true,
    });
    expect(await one(sql`select action_key, retired_at is null as live from authz.permission where code = 'hr.logins.change'`)).toEqual({
      action_key: "change-logins",
      live: true,
    });
    await loadAccessRules(db, true);
    const roles = ACCESS_ACTIONS.find((action) => action.code === "hr.logins.change")?.roles ?? [];
    for (const role of ROLES) expect(holdersOf("hr.logins.change").has(role), role).toBe(roles.includes(role));
    expect(await syncAuthz(db)).toEqual({ changed: false });
  });
});

describe("roles given on top of the seat's", () => {
  it("add up while live, stop when ended; a seat never gives CEO or Admin", async () => {
    expect((await get("helen", "/api/admin/data-checks")).status).toBe(403);
    const helen = await one<{ id: number }>(sql`select id::int as id from person where email = 'helen@2mg.test'`);
    const company = await one<{ id: number }>(sql`select id::int as id from authz.scope where kind = 'company'`);
    const [grant] = await rows<{ id: number }>(
      db,
      sql`insert into authz.account_role (person_id, role, scope_id, source) values (${helen.id}, 'ceo', ${company.id}, 'admin') returning id::int as id`,
    );
    await db.execute(sql`update authz.state set version = version + 1`);
    await loadAccessRules(db, true);
    expect([...extraRolesOf(helen.id)]).toEqual(["ceo"]);
    expect((await get("helen", "/api/admin/data-checks")).status).toBe(200);
    // Still HR too: her seat's role keeps its own.
    expect((await get("helen", "/api/hr/people")).status).toBe(200);
    await db.execute(sql`update authz.account_role set ended_at = now(), end_reason = 'test over' where id = ${grant?.id}`);
    await db.execute(sql`update authz.state set version = version + 1`);
    await loadAccessRules(db, true);
    expect((await get("helen", "/api/admin/data-checks")).status).toBe(403);

    const seat = await one<{ id: number }>(sql`select id::int as id from seat limit 1`);
    await expect(
      db.execute(
        sql`insert into authz.account_role (person_id, role, scope_id, source, seat_id) values (${helen.id}, 'admin', ${company.id}, 'seat', ${seat.id})`,
      ),
    ).rejects.toThrow();
  });
});

describe("each company's rules are its own", () => {
  it("a change in one company never reaches another; another server's change is seen once the version moved", async () => {
    const other = openDatabase({ dir: "memory" });
    await migrate(other);
    const audit = ACCESS_ACTIONS.find((action) => action.key === "read-the-audit")?.code as string;
    await asCompany(ref("111111"), () => loadAccessRules(db, true));
    await asCompany(ref("222222"), () => loadAccessRules(other, true));
    // Company 222222 takes Read the audit from the CEO, as another server would: in the data, version up.
    await other.execute(
      sql`delete from authz.permission_set_item where permission = ${audit}
        and set_id = (select id from authz.permission_set where code = 'role:ceo')`,
    );
    await other.execute(sql`update authz.state set version = version + 1`);
    // Not yet: the kept copy is read again only after a few seconds.
    expect(await asCompany(ref("222222"), async () => (await loadAccessRules(other), holdersOf(audit).has("ceo")))).toBe(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 10_000);
    expect(await asCompany(ref("222222"), async () => (await loadAccessRules(other), holdersOf(audit).has("ceo")))).toBe(false);
    // The first company is untouched.
    expect(await asCompany(ref("111111"), async () => (await loadAccessRules(db), holdersOf(audit).has("ceo")))).toBe(true);
  });
});

describe("the record of changes", () => {
  it("can't be changed or deleted", async () => {
    await db.execute(sql`insert into authz.change_log (what) values ('a test line')`);
    await expect(db.execute(sql`update authz.change_log set what = 'changed'`)).rejects.toThrow();
    await expect(db.execute(sql`delete from authz.change_log`)).rejects.toThrow();
    expect(await one<{ n: number }>(sql`select count(*)::int as n from authz.change_log where what = 'a test line'`)).toEqual({ n: 1 });
  });

  it("carries the earlier page's rules over once", async () => {
    const fresh = openDatabase({ dir: "memory" });
    await migrate(fresh);
    await fresh.execute(sql`insert into public.access_rule (action, roles) values ('read-the-audit', '{admin}'::text[])`);
    forgetAccessRules();
    await asCompany(ref("333333"), () => loadAccessRules(fresh));
    const audit = ACCESS_ACTIONS.find((action) => action.key === "read-the-audit")?.code as string;
    expect(await asCompany(ref("333333"), async () => [...holdersOf(audit)])).toEqual(["admin"]);
    const [logged] = await rows<{ what: string }>(fresh, sql`select what from authz.change_log order by id desc limit 1`);
    expect(logged?.what).toBe("Carried over from the earlier page: Read the audit for admin");
  });
});
