// Taking access setup back (5 Dec 2026, access/remove.ts). What must hold: a role in use isn't
// retired until its holders are moved or their grants end; moving keeps the part of the company and
// moves groups too; policies refusing it go off; Restore brings it back with its sets; a set in use is
// deleted only when taken off its roles; a retired group's roles stop reaching its members, and come
// back with it; a policy can be removed; everything is in the change log.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AccessGroups, AccessImpact, AccessPeople, AccessPolicies, AccessRoles, RecycleBin } from "../types";

const PASSWORD = "test-password-1";
const CHECKS = "/api/admin/data-checks";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const read = async <T>(who: string, path: string) => {
  const response = await call(who, path);
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const ok = async (pending: Response | Promise<Response>) => {
  const response = await pending;
  expect(response.status, await response.clone().text()).toBe(200);
  return response;
};
const lastLog = async () => (await rows<{ what: string }>(db, sql`select what from authz.change_log order by id desc limit 1`))[0]?.what;
const givenTo = async (person: number | undefined) =>
  (await read<AccessPeople>("admin", "/api/access/people")).people.find((one) => one.personId === person)?.given ?? [];

/** The bin's line for a thing, and restoring it from there. */
const binLine = async (label: string) => (await read<RecycleBin>("admin", "/api/admin/recycle-bin")).items.find((one) => one.label === label);
const restore = async (label: string) => {
  const line = await binLine(label);
  expect(line, label).toBeTruthy();
  const response = await ok(call("admin", "/api/admin/recycle-bin/restore", { ids: [line?.id] }));
  expect(await response.json()).toEqual({ done: 1, failed: [] });
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  for (const who of ["admin", "helen", "fiona"]) {
    const response = await call("", "/api/auth/login", { email: `${who}@2mg.test`, password: PASSWORD });
    expect(response.status, who).toBe(200);
    cookies[who] = response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
    ids[who] = ((await response.json()) as { me: { id: number } }).me.id;
  }
});

/** A custom role that may check the data. (The CEO's and the Admin's own roles are never given on
 *  top of a seat nor copied, 7 Dec, so the tests hand out one made for the purpose.) */
const checkerRole = async (label: string) => {
  const { code } = (await (await ok(call("admin", "/api/access/roles", { label }))).json()) as { code: string };
  const own = (await read<AccessRoles>("admin", "/api/access/roles")).sets.find((one) => one.ownRole === code);
  await ok(call("admin", `/api/access/sets/${own?.id}`, { grant: ["audit.data.check"] }));
  return code;
};

describe("a role", () => {
  it("in use: shows who depends on it, then moves them to another role and retires; Restore brings it back", async () => {
    const trial = await checkerRole("Trial checker");
    const keeper = await checkerRole("Checker");
    await ok(call("admin", `/api/access/people/${ids.helen}/roles`, { role: trial, reason: "Trying it out" }));
    const group = ((await (await ok(call("admin", "/api/access/groups", { label: "Trial group" }))).json()) as { id: number }).id;
    await ok(call("admin", `/api/access/groups/${group}/roles`, { role: trial, reason: "Trying it out" }));
    expect((await call("helen", CHECKS)).status).toBe(200);
    // (Added after: on a weekend it would refuse Helen right away.)
    await ok(call("admin", "/api/access/policies", { label: "No checks on weekends", permission: "audit.data.check", role: trial, condition: "weekend" }));

    const impact = await read<AccessImpact>("admin", `/api/access/roles/${trial}/impact`);
    expect(impact).toMatchObject({ kind: "role", label: "Trial checker", system: false, retired: false });
    expect(impact.holders).toEqual([expect.objectContaining({ name: "Helen", scope: "the whole company" })]);
    expect(impact.groups).toEqual([expect.objectContaining({ label: "Trial group" })]);
    expect(impact.policies).toHaveLength(1);

    // Without a choice for whoever holds it: refused, nothing changes.
    const refused = await call("admin", `/api/access/roles/${trial}/retire`, {});
    expect(refused.status).toBe(409);
    expect((await call("admin", `/api/access/roles/${trial}/retire`, { holders: "move", moveTo: trial })).status).toBe(400);
    await ok(call("admin", `/api/access/roles/${trial}/retire`, { holders: "move", moveTo: keeper, reason: "Trial over" }));
    expect(await lastLog()).toBe("Role Trial checker retired; 2 moved to Checker");

    // Helen keeps what she could do, now through the other role; the group too.
    expect((await givenTo(ids.helen)).map((one) => one.label)).toEqual(["Checker"]);
    expect((await call("helen", CHECKS)).status).toBe(200);
    const groups = await read<AccessGroups>("admin", "/api/access/groups");
    expect(groups.groups.find((one) => one.id === group)?.roles.map((one) => one.label)).toEqual(["Checker"]);
    const policies = await read<AccessPolicies>("admin", "/api/access/policies");
    expect(policies.policies.find((one) => one.label === "No checks on weekends")?.active).toBe(false);

    const roles = await read<AccessRoles>("admin", "/api/access/roles");
    expect(roles.roles.some((one) => one.code === trial)).toBe(false);
    expect(await binLine("Trial checker")).toMatchObject({ kind: "role", kindLabel: "Role" });
    const before = roles.roles.find((one) => one.code === keeper)?.permissions;
    await restore("Trial checker");
    const back = (await read<AccessRoles>("admin", "/api/access/roles")).roles.find((one) => one.code === trial);
    expect(back?.permissions).toBe(before);
    expect(await lastLog()).toBe("Role Trial checker restored");
  });

  it("ending the grants instead: they keep only their seat's role", async () => {
    const code = await checkerRole("Short trial");
    await ok(call("admin", `/api/access/people/${ids.fiona}/roles`, { role: code, reason: "Trying it out" }));
    expect((await call("fiona", CHECKS)).status).toBe(200);
    await ok(call("admin", `/api/access/roles/${code}/retire`, { holders: "end" }));
    expect(await givenTo(ids.fiona)).toEqual([]);
    expect((await call("fiona", CHECKS)).status).toBe(403);
  });

  it("a built-in role goes only when no seat does its work; the Admin's and CEO's always stay", async () => {
    const finance = await read<AccessImpact>("admin", "/api/access/roles/finance/impact");
    expect(finance).toMatchObject({ system: false, builtIn: true });
    expect(finance.seats).toBeGreaterThan(0);
    const busy = await call("admin", "/api/access/roles/finance/retire", { holders: "end" });
    expect(busy.status).toBe(409);
    expect((await busy.json()).error.message).toMatch(/seats do Finance work .* change or close them in Teams & people first/);
    expect((await read<AccessImpact>("admin", "/api/access/roles/admin/impact")).system).toBe(true);
    expect((await call("admin", "/api/access/roles/admin/retire", { holders: "end" })).status).toBe(400);
    expect((await call("admin", "/api/access/roles/ceo/retire", { holders: "end" })).status).toBe(400);

    // One no seat uses (made so here): retired into the bin, never deleted for good, restored.
    const [free] = await rows<{ code: string; label: string }>(
      db,
      sql`select code, label from authz.role r where system and code not in ('admin', 'ceo')
        and not exists (select 1 from person p where p.role = r.code) order by sort limit 1`,
    );
    if (!free) return;
    await db.execute(sql`update seat set active = false where module = ${free.code}`);
    await ok(call("admin", `/api/access/roles/${free.code}/retire`, { holders: "end" }));
    const line = await binLine(free.label);
    expect(line).toMatchObject({ kind: "role" });
    const purge = await ok(call("admin", "/api/admin/recycle-bin/purge", { ids: [line?.id], password: PASSWORD, confirm: free.label }));
    expect((await purge.json()).failed[0].message).toMatch(/built-in role stays in the bin/);
    await restore(free.label);
  });
});

describe("a set, a group, a policy", () => {
  it("a set in use is taken off its roles into the bin; restoring puts it back on them", async () => {
    const preset = (await read<AccessRoles>("admin", "/api/access/roles")).sets.find((one) => one.code === "preset:stock_keeper");
    const { id } = (await (await ok(call("admin", "/api/access/sets", { label: "Spare stock set", copyFrom: preset?.id }))).json()) as { id: number };
    await ok(call("admin", "/api/access/roles/finance/sets", { setId: id, on: true }));
    expect((await read<AccessImpact>("admin", `/api/access/sets/${id}/impact`)).roles.map((one) => one.label)).toEqual(["Finance"]);
    expect((await call("admin", `/api/access/sets/${id}/delete`, {})).status).toBe(409);
    await ok(call("admin", `/api/access/sets/${id}/delete`, { detach: true }));
    expect(await lastLog()).toBe("Set Spare stock set put in the recycle bin; taken off Finance");
    expect((await read<AccessRoles>("admin", "/api/access/roles")).sets.some((one) => one.id === id)).toBe(false);
    await restore("Spare stock set");
    expect((await read<AccessRoles>("admin", "/api/access/roles")).sets.find((one) => one.id === id)?.roles.map((one) => one.label)).toEqual(["Finance"]);
  });

  it("a retired group's roles stop reaching its members, and come back with Restore", async () => {
    const id = ((await (await ok(call("admin", "/api/access/groups", { label: "Checkers for a week" }))).json()) as { id: number }).id;
    await ok(call("admin", `/api/access/groups/${id}/roles`, { role: await checkerRole("Week checker"), reason: "Month-end" }));
    await ok(call("admin", `/api/access/groups/${id}/members`, { personId: ids.fiona, on: true }));
    expect((await call("fiona", CHECKS)).status).toBe(200);
    const impact = await read<AccessImpact>("admin", `/api/access/groups/${id}/impact`);
    expect(impact.holders.map((one) => one.name)).toEqual(["Fiona"]);
    expect((await call("admin", `/api/access/groups/${id}/retire`, {})).status).toBe(409);
    await ok(call("admin", `/api/access/groups/${id}/retire`, { confirm: true }));
    expect((await call("fiona", CHECKS)).status).toBe(403);
    expect((await read<AccessGroups>("admin", "/api/access/groups")).groups.some((one) => one.id === id)).toBe(false);
    await restore("Checkers for a week");
    expect((await call("fiona", CHECKS)).status).toBe(200);
  });

  it("a policy is removed; the log keeps what it was", async () => {
    await ok(call("admin", "/api/access/policies", { label: "Test refusal", permission: "audit.data.check", condition: "weekend" }));
    const policy = (await read<AccessPolicies>("admin", "/api/access/policies")).policies.find((one) => one.label === "Test refusal");
    await ok(call("admin", `/api/access/policies/${policy?.id}/remove`, {}));
    expect((await read<AccessPolicies>("admin", "/api/access/policies")).policies.some((one) => one.id === policy?.id)).toBe(false);
    expect(await lastLog()).toBe('Policy "Test refusal" removed');
    expect((await call("helen", `/api/access/policies/${policy?.id}/remove`, {})).status).toBe(403);
  });
});

describe("the recycle bin", () => {
  it("is the Admin's only", async () => {
    expect((await call("helen", "/api/admin/recycle-bin")).status).toBe(403);
    expect((await call("helen", "/api/admin/recycle-bin/purge", { ids: [1], password: PASSWORD, confirm: "1" })).status).toBe(403);
  });

  it("a pair of roles kept apart and a policy come back from it", async () => {
    await ok(call("admin", "/api/access/conflicts", { roleA: "finance", roleB: "dispatch", reason: "Bills and ships the same order", on: true }));
    await ok(call("admin", "/api/access/conflicts", { roleA: "finance", roleB: "dispatch", on: false }));
    const pair = await binLine("Dispatch and Finance");
    expect(pair).toMatchObject({ kind: "pair", note: "Kept apart again." });
    await restore("Dispatch and Finance");
    const policies = await read<AccessPolicies>("admin", "/api/access/policies");
    expect(policies.conflicts.find((one) => one.labelA === "Dispatch" && one.labelB === "Finance")?.reason).toBe("Bills and ships the same order");
    await restore("Test refusal");
    expect((await read<AccessPolicies>("admin", "/api/access/policies")).policies.some((one) => one.label === "Test refusal")).toBe(true);
  });

  it("deleting for good asks the password again, and the name for one or the number for several", async () => {
    const unused = ((await (await ok(call("admin", "/api/access/roles", { label: "Never used role" }))).json()) as { code: string }).code;
    await ok(call("admin", `/api/access/roles/${unused}/retire`, {}));
    const policy = (await read<AccessPolicies>("admin", "/api/access/policies")).policies.find((one) => one.label === "Test refusal");
    await ok(call("admin", `/api/access/policies/${policy?.id}/remove`, {}));
    const role = await binLine("Never used role");
    const removed = await binLine("Test refusal");
    const one = [role?.id];

    const wrongPassword = await call("admin", "/api/admin/recycle-bin/purge", { ids: one, password: "not-it-at-all", confirm: "Never used role" });
    expect(wrongPassword.status).toBe(403);
    const wrongName = await call("admin", "/api/admin/recycle-bin/purge", { ids: one, password: PASSWORD, confirm: "Never used" });
    expect(wrongName.status).toBe(400);
    expect(await binLine("Never used role")).toBeTruthy();
    await ok(call("admin", "/api/admin/recycle-bin/purge", { ids: one, password: PASSWORD, confirm: "never used role" }));
    expect(await binLine("Never used role")).toBeUndefined();
    // Nothing pointed to it: the role itself is gone.
    expect(await rows(db, sql`select 1 from authz.role where code = ${unused}`)).toEqual([]);
    expect(await lastLog()).toBe("Role Never used role deleted for good");

    // Several: the number. A role someone once held stays as a row, retired for good.
    const short = (await read<RecycleBin>("admin", "/api/admin/recycle-bin")).items.find((item) => item.label === "Short trial");
    const many = [removed?.id, short?.id];
    expect((await call("admin", "/api/admin/recycle-bin/purge", { ids: many, password: PASSWORD, confirm: "Short trial" })).status).toBe(400);
    const done = await ok(call("admin", "/api/admin/recycle-bin/purge", { ids: many, password: PASSWORD, confirm: "2" }));
    expect(await done.json()).toEqual({ done: 2, failed: [] });
    expect(await rows(db, sql`select 1 from authz.role where label = 'Short trial' and retired_at is not null`)).toHaveLength(1);
    expect((await call("admin", "/api/admin/recycle-bin/restore", { ids: many })).status).toBe(404);
  });
});
