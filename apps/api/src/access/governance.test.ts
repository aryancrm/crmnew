// Access governance, phase D (5 Dec 2026). What must hold: a role given to a group reaches its
// members while they are in it; nobody adds themselves; a policy's refusal wins over every grant and
// can't touch sign-in administration; separation of duties holds through groups too; an access
// review keeps or removes each given role (removed ends it), nobody reviews their own, and it closes
// only when all are decided; the signed-in person's permissions are listed for the menus.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { AccessGroups, AccessPolicies, AccessReviewDetail, AccessRoles, AccessSetDetail } from "../types";

const PASSWORD = "test-password-1";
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
const ok = async (response: Response | Promise<Response>) => {
  const done = await response;
  expect(done.status, await done.clone().text()).toBe(200);
  return done;
};
const message = async (response: Response) => ((await response.json()) as { error: { message: string } }).error.message;
const CHECKS = "/api/admin/data-checks";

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

/** A custom role that may check the data. (The CEO's and the Admin's own roles are never given on
 *  top of a seat nor copied, 7 Dec, so the tests hand out one made for the purpose.) */
const checkerRole = async (label: string) => {
  const { code } = (await (await ok(call("admin", "/api/access/roles", { label }))).json()) as { code: string };
  const own = (await read<AccessRoles>("admin", "/api/access/roles")).sets.find((one) => one.ownRole === code);
  await ok(call("admin", `/api/access/sets/${own?.id}`, { grant: ["audit.data.check"] }));
  return code;
};

describe("groups", () => {
  it("a group's role reaches its members while they are in it; nobody adds themselves", async () => {
    expect((await call("helen", CHECKS)).status).toBe(403);
    const { id } = (await (await ok(call("admin", "/api/access/groups", { label: "Month-end helpers" }))).json()) as { id: number };
    // The CEO's and the Admin's own roles are never given on top, to a group or a person.
    for (const top of ["ceo", "admin"]) {
      expect((await call("admin", `/api/access/groups/${id}/roles`, { role: top, reason: "Month-end checks" })).status).toBe(400);
      expect((await call("admin", `/api/access/people/${ids.helen}/roles`, { role: top, reason: "Month-end checks" })).status).toBe(400);
      expect((await call("admin", "/api/access/roles", { label: `Copy of ${top}`, copyRole: top })).status).toBe(400);
    }
    await ok(call("admin", `/api/access/groups/${id}/roles`, { role: await checkerRole("Data checker"), reason: "Month-end checks" }));
    await ok(call("admin", `/api/access/groups/${id}/members`, { personId: ids.helen, on: true }));
    expect((await call("helen", CHECKS)).status).toBe(200);
    const listed = await read<AccessGroups>("admin", "/api/access/groups");
    expect(listed.groups[0]).toMatchObject({ label: "Month-end helpers", members: [{ name: "Helen" }], roles: [{ label: "Data checker", scope: "Whole company" }] });
    expect((await call("admin", `/api/access/groups/${id}/members`, { personId: ids.admin, on: true })).status).toBe(403);
    await ok(call("admin", `/api/access/groups/${id}/members`, { personId: ids.helen, on: false }));
    expect((await call("helen", CHECKS)).status).toBe(403);
    // A group holding roles stays until they end.
    expect((await call("admin", `/api/access/groups/${id}/retire`, {})).status).toBe(409);
  });
});

describe("policies", () => {
  it("a refusal wins over every grant, and is switched off again; sign-in administration can't be refused", async () => {
    expect((await call("naresh", CHECKS)).status).toBe(200);
    await ok(call("admin", "/api/access/policies", { label: "Data checks are the Admin's only", permission: "audit.data.check", role: "ceo", condition: "always" }));
    const refused = await call("naresh", CHECKS);
    expect(refused.status).toBe(403);
    expect(await message(refused)).toBe("Not allowed now: Data checks are the Admin's only.");
    expect((await call("admin", CHECKS)).status).toBe(200);
    const policies = await read<AccessPolicies>("admin", "/api/access/policies");
    expect(policies.policies[0]).toMatchObject({ what: "Check the data", who: "CEO", condition: "always", active: true });
    await ok(call("admin", `/api/access/policies/${policies.policies[0]?.id}/switch`, { active: false }));
    expect((await call("naresh", CHECKS)).status).toBe(200);
    expect((await call("admin", "/api/access/policies", { label: "Lock everyone out", module: "Accounts & sign-in", condition: "always" })).status).toBe(400);
    expect((await call("naresh", "/api/access/policies", { label: "x", module: "Orders", condition: "always" })).status).toBe(403);
  });

  it("separation of duties holds when given to a person, through a group, and lists who holds both today", async () => {
    await ok(call("admin", "/api/access/conflicts", { roleA: "management", roleB: "finance", reason: "Approves and confirms the same order", on: true }));
    expect((await call("admin", `/api/access/people/${ids.fiona}/roles`, { role: "management", reason: "Covering" })).status).toBe(409);
    const { id } = (await (await ok(call("admin", "/api/access/groups", { label: "Order desk backup" }))).json()) as { id: number };
    await ok(call("admin", `/api/access/groups/${id}/roles`, { role: "management", reason: "Backup" }));
    const joined = await call("admin", `/api/access/groups/${id}/members`, { personId: ids.fiona, on: true });
    expect(joined.status).toBe(409);
    expect(await message(joined)).toMatch(/Fiona would hold Finance and Management together/);
    const policies = await read<AccessPolicies>("admin", "/api/access/policies");
    expect(policies.conflicts).toEqual([expect.objectContaining({ labelA: "Finance", labelB: "Management", holders: [] })]);
    await ok(call("admin", "/api/access/conflicts", { roleA: "finance", roleB: "management", on: false }));
  });
});

describe("access reviews", () => {
  it("keeps or removes each given role; removed ends it; nobody reviews their own; closes when all decided", async () => {
    await ok(call("admin", `/api/access/people/${ids.helen}/roles`, { role: await checkerRole("Quarter checker"), reason: "Quarter close" }));
    // The CEO is told, once, with the reason.
    const told = await rows<{ title: string; body: string }>(db, sql`select title, body from notification where person_id = ${ids.naresh} and kind = 'access' order by id desc limit 1`);
    expect(told[0]).toEqual({ title: "Helen was given the role Quarter checker over the whole company", body: "Reason: Quarter close" });
    expect((await call("helen", CHECKS)).status).toBe(200);
    expect((await call("naresh", "/api/access/reviews", { title: "Q4 review" })).status).toBe(403);
    const { id } = (await (await ok(call("admin", "/api/access/reviews", { title: "Q4 2026 access review" }))).json()) as { id: number };
    expect((await call("admin", "/api/access/reviews", { title: "Another" })).status).toBe(409);
    const review = await read<AccessReviewDetail>("admin", `/api/access/reviews/${id}`);
    const helens = review.items.find((one) => one.who === "Helen" && one.role === "Quarter checker");
    expect(helens).toMatchObject({ decision: null, reason: "Quarter close" });
    expect((await call("admin", `/api/access/reviews/${id}/close`, {})).status).toBe(409);
    await ok(call("admin", `/api/access/review-items/${helens?.id}`, { decision: "remove", note: "Quarter closed" }));
    expect((await call("helen", CHECKS)).status).toBe(403);
    const [ended] = await rows<{ reason: string }>(db, sql`select end_reason as reason from authz.account_role where person_id = ${ids.helen} order by id desc limit 1`);
    expect(ended?.reason).toBe('Removed in the access review "Q4 2026 access review": Quarter closed');
    for (const one of (await read<AccessReviewDetail>("admin", `/api/access/reviews/${id}`)).items.filter((item) => !item.decision))
      await ok(call("admin", `/api/access/review-items/${one.id}`, { decision: "keep" }));
    await ok(call("admin", `/api/access/reviews/${id}/close`, {}));
    expect((await read<AccessReviewDetail>("admin", `/api/access/reviews/${id}`)).can.change).toBe(false);
  });
});

// What the 7 Dec review found, held shut.
describe("nobody adds to their own access", () => {
  it("the Admin's own role gains nothing from the Admin, by a tick or by one more set; another role's still does", async () => {
    const roles = await read<AccessRoles>("admin", "/api/access/roles");
    const own = roles.sets.find((one) => one.ownRole === "admin");
    const detail = await read<AccessSetDetail>("admin", `/api/access/sets/${own?.id}`);
    expect(detail.items).not.toContain("payroll.payroll.view");
    const ticked = await call("admin", `/api/access/sets/${own?.id}`, { grant: [...detail.items, "payroll.payroll.view"] });
    expect(ticked.status, await ticked.clone().text()).toBe(403);
    const { id } = (await (await ok(call("admin", "/api/access/sets", { label: "Pay readers" }))).json()) as { id: number };
    await ok(call("admin", `/api/access/sets/${id}`, { grant: ["payroll.payroll.view"] }));
    expect((await call("admin", "/api/access/roles/admin/sets", { setId: id, on: true })).status).toBe(403);
    expect((await call("admin", "/api/hr/payroll")).status).toBe(403);
    // Once a role of theirs uses a set, it gains nothing more from them either.
    await ok(call("admin", "/api/access/roles/finance/sets", { setId: id, on: true }));
    await ok(call("admin", `/api/access/sets/${id}`, { grant: ["payroll.payroll.view", "payroll.pay_rates.view"] }));
    await ok(call("admin", "/api/access/roles/finance/sets", { setId: id, on: false }));
  });
});

describe("a policy says what it would stop", () => {
  it("how many people working today lose which actions, before it is made", async () => {
    const reach = await (await ok(call("admin", "/api/access/policies/reach", { module: "Orders" }))).json() as { stops: string[]; people: number; who: string };
    expect(reach.who).toBe("everyone");
    expect(reach.stops).toContain("Place an order");
    const [working] = await rows<{ n: number }>(db, sql`select count(*)::int as n from person where active`);
    expect(reach.people).toBeGreaterThan(0);
    expect(reach.people).toBeLessThanOrEqual(working?.n ?? 0);
    const one = await (await ok(call("admin", "/api/access/policies/reach", { permission: "audit.data.check", role: "ceo" }))).json() as { stops: string[]; people: number; who: string };
    expect(one).toEqual({ stops: ["Check the data"], people: 1, who: "CEO" });
    expect((await call("helen", "/api/access/policies/reach", { module: "Orders" })).status).toBe(403);
  });
});

describe("the signed-in person's permissions", () => {
  it("lists what they hold, for the menus", async () => {
    const helen = await read<{ all: string[]; scoped: string[] }>("helen", "/api/me/permissions");
    expect(helen.all).toContain("hr.people_records.view");
    expect(helen.all).not.toContain("books.books.write");
  });
});
