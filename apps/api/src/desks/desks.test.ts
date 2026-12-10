import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { DeskReport } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ownerOf = async (id: number) =>
  (
    await rows<{ manage: string | null; finance: string | null }>(
      db,
      sql`select m.name as manage, f.name as finance from sales_order o left join person m on m.id = o.manage_by
        left join person f on f.id = o.finance_by where o.id = ${id}`,
    )
  )[0];

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  // A second person in Management, signing in with the same demo password.
  await db.execute(
    sql`insert into person (name, email, role, title, password_hash, active)
      select 'Kate', 'kate@2mg.test', 'management', 'Operations management', password_hash, true from person where name = 'Sarla'`,
  );
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["sarla", "kate", "fiona", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("one queue at Management and Finance", () => {
  it("leaves every waiting order to anyone at the desk, each acting in their own name", async () => {
    const customer = (await (
      await post("sarla", "/api/customers", { kind: "hospital", name: "Duty Hospital", city: "Pasay" })
    ).json()) as { id: number };
    const [medicine] = await rows<{ id: number }>(
      db,
      sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
    );
    const place = async () => {
      const response = await post("ryan", "/api/orders", {
        customerId: customer?.id,
        items: [{ medicineId: medicine?.id, qty: 2, priceKind: "hospital" }],
      });
      expect(response.status, await response.clone().text()).toBe(200);
      return ((await response.json()) as { id: number }).id;
    };
    const idOf = async (name: string) =>
      (await rows<{ id: number }>(db, sql`select id::int as id from person where name = ${name}`))[0]?.id as number;

    // The desk's "On the desk today" list and its Take orders button are gone (9 Dec 2026).
    expect((await get("sarla", "/api/desk/management/team")).status).toBe(404);
    expect((await post("sarla", `/api/desk/management/people/${await idOf("Sarla")}/start`, { on: true })).status).toBe(404);

    // Nobody is given the orders: they wait for anyone at the desk.
    const first = await place();
    const second = await place();
    expect((await ownerOf(first))?.manage).toBeNull();
    expect((await ownerOf(second))?.manage).toBeNull();

    // Each approves on their own login, in their own name.
    expect((await post("kate", await ticked(db, `/api/orders/${first}/approve`))).status).toBe(200);
    expect((await post("sarla", await ticked(db, `/api/orders/${second}/approve`))).status).toBe(200);
    const approved = await rows<{ id: number; by: string }>(
      db,
      sql`select o.id::int as id, p.name as by from sales_order o join person p on p.id = o.approved_by where o.id in (${first}, ${second}) order by o.id`,
    );
    expect(approved.map((one) => one.by)).toEqual(["Kate", "Sarla"]);

    // At Finance too: nobody's name on it until Fiona takes it.
    expect((await ownerOf(first))?.finance).toBeNull();
    expect((await post("ryan", `/api/finance/orders/${first}/take`, {})).status).toBe(403);
    expect((await post("fiona", `/api/finance/orders/${first}/take`, {})).status).toBe(200);
    expect((await ownerOf(first))?.finance).toBe("Fiona");
    expect((await ownerOf(second))?.finance).toBeNull();

    // Each person's figures: done in their name.
    const report = (await (await get("sarla", "/api/desk/management/report")).json()) as DeskReport;
    expect(report.people.find((one) => one.name === "Kate")).toMatchObject({ done: 1, open: 0 });
    expect(report.people.find((one) => one.name === "Sarla")?.done).toBe(1);
    expect((await get("ryan", "/api/desk/management/report")).status).toBe(403);
  });
});
