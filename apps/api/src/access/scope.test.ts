// Data scopes, phase C (5 Dec 2026). What must hold: a role given over part of the company shows
// that part in the lists that know scopes (orders by channel, area or unit; people's records by
// unit and below), refuses records outside it, and opens nothing in places that don't filter by
// scope (default deny); ending the grant closes it; "Why?" names the scope.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoCustomers } from "../customers/seed";
import { seedDemoInventory } from "../inventory/seed";
import { seedDemoOrders } from "../orders/seed";
import { seedDemo } from "../seed";
import type { AccessExplain, AccessRoles, HrPeople, OrderList } from "../types";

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
const one = async <T>(query: ReturnType<typeof sql>) => (await rows<T>(db, query))[0] as T;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoInventory(db);
  await seedDemoCustomers(db);
  await seedDemoOrders(db);
  app = createApp(db, { webUrl: "http://localhost:5180", quiet: true });
  for (const who of ["admin", "helen", "fiona"]) {
    const response = await call("", "/api/auth/login", { email: `${who}@2mg.test`, password: PASSWORD });
    expect(response.status, who).toBe(200);
    cookies[who] = response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
    ids[who] = ((await response.json()) as { me: { id: number } }).me.id;
  }
});

describe("a role given over part of the company", () => {
  it("orders: the channel's orders only, nothing in places that don't filter by scope; ended, nothing", async () => {
    const hosp = await one<{ id: number }>(sql`select id::int as id from channel where code = 'HOSP'`);
    const inHosp = await one<{ n: number }>(sql`select count(*)::int as n from sales_order where channel_id = ${hosp.id}`);
    const rx = await one<{ id: number }>(sql`select id::int as id from channel where code = 'RX'`);
    const inRx = await one<{ n: number }>(sql`select count(*)::int as n from sales_order where channel_id = ${rx.id}`);
    expect(inHosp.n).toBeGreaterThan(inRx.n);
    expect((await read<OrderList>("helen", "/api/orders?status=all")).total).toBe(0);

    const roles = await read<AccessRoles>("admin", "/api/access/roles");
    const preset = roles.sets.find((set) => set.code === "preset:read_only_company");
    const { code } = (await (await call("admin", "/api/access/roles", { label: "Order reader", presetSetId: preset?.id })).json()) as { code: string };
    const given = await call("admin", `/api/access/people/${ids.helen}/roles`, {
      role: code,
      reason: "Reads the hospital orders this month",
      scope: { kind: "channel", id: hosp.id },
    });
    expect(given.status, await given.clone().text()).toBe(200);

    const list = await read<OrderList>("helen", "/api/orders?status=all");
    expect(list.total).toBe(inHosp.n);
    const shown = await rows<{ channel: number }>(db, sql`select channel_id::int as channel from sales_order where id in (${sql.join(list.rows.map((row) => sql`${row.id}`), sql`, `)})`);
    expect(shown.every((row) => row.channel === hosp.id)).toBe(true);
    // A place that doesn't filter by scope: refused (default deny), unlike a company-wide grant.
    expect((await call("helen", "/api/orders/company-kpis")).status).toBe(403);

    const why = await read<AccessExplain>("admin", `/api/access/explain?person=${ids.helen}&permission=sales.company_orders.view`);
    expect(why.reasons[0]).toBe('Allowed: as Order reader (given on top, only over the HOSP channel), through the set "Read-only: whole company".');

    // Over another channel instead: that channel's orders, not the hospitals'.
    const grant = await one<{ id: number }>(sql`select id::int as id from authz.account_role where person_id = ${ids.helen} and ended_at is null`);
    await call("admin", `/api/access/grants/${grant.id}/end`, { reason: "Moves to Rx" });
    await call("admin", `/api/access/people/${ids.helen}/roles`, { role: code, reason: "Reads the Rx orders", scope: { kind: "channel", id: rx.id } });
    expect((await read<OrderList>("helen", "/api/orders?status=all")).total).toBe(inRx.n);
    const rxGrant = await one<{ id: number }>(sql`select id::int as id from authz.account_role where person_id = ${ids.helen} and ended_at is null`);
    await call("admin", `/api/access/grants/${rxGrant.id}/end`, { reason: "Month over" });
    expect((await read<OrderList>("helen", "/api/orders?status=all")).total).toBe(0);
  });

  it("people's records: a unit and everything under it, read only; others refused", async () => {
    expect((await call("fiona", "/api/hr/people")).status).toBe(403);
    const unit = await one<{ id: number }>(sql`select id::int as id from org_unit where name = 'NCR 1'`);
    const given = await call("admin", `/api/access/people/${ids.fiona}/roles`, {
      role: "hr",
      reason: "Helps HR with NCR 1's records",
      scope: { kind: "org_unit", id: unit.id },
    });
    expect(given.status, await given.clone().text()).toBe(200);
    const people = await read<HrPeople>("fiona", "/api/hr/people?stage=all");
    expect(people.rows.length).toBeGreaterThan(0);
    const inside = new Set(
      (
        await rows<{ id: number }>(
          db,
          sql`with recursive under as (select id from org_unit where id = ${unit.id} union all select o.id from org_unit o join under u on o.parent_id = u.id)
            select h.person_id::int as id from seat_holder h join seat s on s.id = h.seat_id where s.unit_id in (select id from under)
              and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= current_date)`,
        )
      ).map((row) => row.id),
    );
    for (const row of people.rows) expect(inside.has(row.personId), row.name).toBe(true);
    const someone = people.rows[0]?.personId as number;
    expect((await call("fiona", `/api/hr/people/${someone}`)).status).toBe(200);
    const outside = await one<{ id: number }>(sql`select id::int as id from person where email = 'naresh@2mg.test'`);
    expect((await call("fiona", `/api/hr/people/${outside.id}`)).status).toBe(403);
    // Read only: no changes to the records it reaches.
    expect((await app.request(`/api/hr/people/${someone}`, { method: "PATCH", headers: { "content-type": "application/json", cookie: cookies.fiona ?? "" }, body: JSON.stringify({ mobile: "0917 555 0101" }) })).status).toBe(403);
  });

  it("a scope must be a real part of the company", async () => {
    expect((await call("admin", `/api/access/people/${ids.helen}/roles`, { role: "finance", reason: "Covering", scope: { kind: "area" } })).status).toBe(400);
    expect((await call("admin", `/api/access/people/${ids.helen}/roles`, { role: "finance", reason: "Covering", scope: { kind: "area", id: 999999 } })).status).toBe(404);
  });
});
