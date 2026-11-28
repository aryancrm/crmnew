// The full check (29 Nov, I3 #8): a lifted hold leaves Needs you.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { NotificationList } from "../types";

let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });
const bell = async (who: string) =>
  (await (await app.request("/api/notifications", { headers: { cookie: cookies[who] as string } })).json()) as NotificationList;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["jane", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: "test-password-1" }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("Needs you", () => {
  it("a hold's line leaves Needs you once the hold is lifted", async () => {
    const [jane] = await rows<{ id: number }>(db, sql`select id::int as id from person where name = 'Jane'`);
    const [customer] = await rows<{ id: number }>(
      db,
      sql`insert into customer (kind, name, added_by) values ('patient', 'Hold Test', ${jane?.id}) returning id::int as id`,
    );
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, code)
        values (${customer?.id}, ${jane?.id}, ${jane?.id}, 'pending_approval', 'cod', 1000, '2MG-HOLD-1') returning id::int as id`,
    );
    const line = async () => (await bell("jane")).rows.find((one) => one.title.startsWith("On hold: 2MG-HOLD-1"));
    const held = await send("sarla", `/api/orders/${order?.id}/hold`, { reason: "Check the address" });
    expect(held.status, await held.clone().text()).toBe(200);
    expect((await line())?.kind).toBe("held");
    const resumed = await send("sarla", `/api/orders/${order?.id}/resume`, { reason: "Address checked" });
    expect(resumed.status, await resumed.clone().text()).toBe(200);
    expect((await line())?.kind).toBe("stop_over");
  });
});
