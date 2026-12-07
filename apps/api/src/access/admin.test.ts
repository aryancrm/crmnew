// Access administration, phase B (5 Dec 2026). What must hold: presets ship read-only; a custom role
// started from a preset and given to someone opens what the preset holds, and "why" says so; ending
// the grant closes it again; nobody changes their own access; the CEO reads, only the Admin changes;
// no change leaves a permission to nobody or takes the Admin's sign-in security; roles in use, sets in
// use and system pieces stay; separation of duties refuses a conflicting pair; every change logged.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AccessExplain, AccessPeople, AccessRoles, AccessSetDetail } from "../types";
import { PRESETS } from "./presets";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const call = (who: string, path: string, body?: unknown, method?: string) =>
  app.request(path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json", cookie: cookies[who] ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const read = async <T>(who: string, path: string) => {
  const response = await call(who, path);
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const message = async (response: Response) => ((await response.json()) as { error: { message: string } }).error.message;
const KPIS = "/api/orders/company-kpis";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  for (const who of ["admin", "naresh", "helen", "fiona"]) {
    const response = await call("", "/api/auth/login", { email: `${who}@2mg.test`, password: PASSWORD });
    expect(response.status, who).toBe(200);
    cookies[who] = response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
    ids[who] = ((await response.json()) as { me: { id: number } }).me.id;
  }
});

describe("roles and presets", () => {
  it("ships the presets read-only, beside the 13 roles and their own sets", async () => {
    const data = await read<AccessRoles>("admin", "/api/access/roles");
    expect(data.roles.filter((one) => one.system)).toHaveLength(13);
    const presets = data.sets.filter((one) => one.preset);
    expect(presets.map((one) => one.code).sort()).toEqual(PRESETS.map((one) => `preset:${one.code}`).sort());
    for (const one of presets) expect(one.permissions).toBeGreaterThan(0);
    const readOnly = presets.find((one) => one.code === "preset:read_only_company");
    const detail = await read<AccessSetDetail>("admin", `/api/access/sets/${readOnly?.id}`);
    expect(detail.editable).toBe(false);
    expect(detail.items).toContain("sales.company_orders.view");
    expect((await call("admin", `/api/access/sets/${readOnly?.id}`, { grant: [] })).status).toBe(400);
    // The CEO reads; only the Admin changes.
    expect((await read<AccessRoles>("naresh", "/api/access/roles")).can.change).toBe(false);
    expect((await call("naresh", "/api/access/roles", { label: "Nope" })).status).toBe(403);
    expect((await call("fiona", "/api/access/roles")).status).toBe(403);
  });

  it("a role from a preset, given to someone, opens what the preset holds; why says so; ending it closes it", async () => {
    expect((await call("helen", KPIS)).status).toBe(403);
    const data = await read<AccessRoles>("admin", "/api/access/roles");
    const preset = data.sets.find((one) => one.code === "preset:read_only_company");
    const made = await call("admin", "/api/access/roles", { label: "Company viewer", description: "Reads everything", presetSetId: preset?.id });
    expect(made.status, await made.clone().text()).toBe(200);
    const { code } = (await made.json()) as { code: string };
    expect(code).toBe("company_viewer");
    expect((await call("admin", `/api/access/people/${ids.helen}/roles`, { role: code, reason: "x" })).status).toBe(400);
    const given = await call("admin", `/api/access/people/${ids.helen}/roles`, { role: code, reason: "Covers the CEO's reports this month" });
    expect(given.status, await given.clone().text()).toBe(200);
    expect((await call("helen", KPIS)).status).toBe(200);
    const why = await read<AccessExplain>("admin", `/api/access/explain?person=${ids.helen}&permission=sales.company_orders.view`);
    expect(why.allowed).toBe(true);
    expect(why.reasons).toContain('Allowed: as Company viewer (given on top), through the set "Read-only: whole company".');
    const people = await read<AccessPeople>("admin", `/api/access/people?q=helen`);
    const grant = people.people.find((one) => one.personId === ids.helen)?.given[0];
    expect(grant).toMatchObject({ role: code, label: "Company viewer", scope: "Whole company", reason: "Covers the CEO's reports this month" });
    // A role in use stays.
    expect((await call("admin", `/api/access/roles/${code}/retire`, {})).status).toBe(409);
    expect((await call("admin", `/api/access/grants/${grant?.id}/end`, { reason: "Month over" })).status).toBe(200);
    expect((await call("helen", KPIS)).status).toBe(403);
    const not = await read<AccessExplain>("admin", `/api/access/explain?person=${ids.helen}&permission=sales.company_orders.view`);
    expect(not.allowed).toBe(false);
    expect(not.reasons[0]).toBe("Denied: none of Helen's roles (HR) holds it.");
    expect((await call("admin", `/api/access/roles/${code}/retire`, {})).status).toBe(200);
    const [logged] = await rows<{ what: string }>(db, sql`select what from authz.change_log order by id desc limit 1`);
    expect(logged?.what).toBe("Role Company viewer retired");
  });

  it("a copied role gets the same permissions; a role keeps its own set", async () => {
    const made = (await (await call("admin", "/api/access/roles", { label: "Finance backup", copyRole: "finance" })).json()) as { code: string };
    const data = await read<AccessRoles>("admin", "/api/access/roles");
    const copy = data.roles.find((one) => one.code === made.code);
    const finance = data.roles.find((one) => one.code === "finance");
    expect(copy?.permissions).toBe(finance?.permissions);
    const own = copy?.sets.find((one) => one.own);
    expect((await call("admin", `/api/access/roles/${made.code}/sets`, { setId: own?.id, on: false })).status).toBe(400);
  });
});

describe("guardrails", () => {
  it("nobody changes their own access", async () => {
    const response = await call("admin", `/api/access/people/${ids.admin}/roles`, { role: "finance", reason: "Covering Finance" });
    expect(response.status).toBe(403);
    expect(await message(response)).toBe("Nobody changes their own access: ask another Admin.");
  });

  it("no set change leaves a permission to nobody, or takes the Admin's sign-in security", async () => {
    const data = await read<AccessRoles>("admin", "/api/access/roles");
    const hr = data.sets.find((one) => one.code === "role:hr");
    const detail = await read<AccessSetDetail>("admin", `/api/access/sets/${hr?.id}`);
    const without = detail.items.filter((code) => code !== "iam.sign_ups.confirm");
    const refused = await call("admin", `/api/access/sets/${hr?.id}`, { grant: without });
    expect(refused.status).toBe(400);
    expect(await message(refused)).toMatch(/^Nobody could do this any more: Confirm sign-ups/);
    expect((await read<AccessSetDetail>("admin", `/api/access/sets/${hr?.id}`)).items).toContain("iam.sign_ups.confirm");
    const admin = data.sets.find((one) => one.code === "role:admin");
    const adminDetail = await read<AccessSetDetail>("admin", `/api/access/sets/${admin?.id}`);
    expect(adminDetail.locked.length).toBeGreaterThan(3);
    const locked = await call("admin", `/api/access/sets/${admin?.id}`, { grant: adminDetail.items.filter((code) => !adminDetail.locked.includes(code)) });
    expect(locked.status).toBe(400);
  });

  it("a set: made, copied, changed, deleted only when unused", async () => {
    const data = await read<AccessRoles>("admin", "/api/access/roles");
    const preset = data.sets.find((one) => one.code === "preset:stock_keeper");
    const { id } = (await (await call("admin", "/api/access/sets", { label: "Night stock keeper", copyFrom: preset?.id })).json()) as { id: number };
    const copy = await read<AccessSetDetail>("admin", `/api/access/sets/${id}`);
    expect(copy.editable).toBe(true);
    expect(copy.items.length).toBe(preset?.permissions);
    const changed = await call("admin", `/api/access/sets/${id}`, { grant: copy.items.slice(1) });
    expect(changed.status).toBe(200);
    await call("admin", "/api/access/roles/finance/sets", { setId: id, on: true });
    expect((await call("admin", `/api/access/sets/${id}/delete`, {})).status).toBe(409);
    await call("admin", "/api/access/roles/finance/sets", { setId: id, on: false });
    expect((await call("admin", `/api/access/sets/${id}/delete`, {})).status).toBe(200);
  });

  it("separation of duties: a role can't be held with one it conflicts with", async () => {
    await db.execute(sql`insert into authz.role_conflict (role_a, role_b, reason) values ('finance', 'management', 'Approves and pays the same order')`);
    const response = await call("admin", `/api/access/people/${ids.fiona}/roles`, { role: "management", reason: "Covering Management" });
    expect(response.status).toBe(409);
    expect(await message(response)).toMatch(/separation of duties/);
  });
});
