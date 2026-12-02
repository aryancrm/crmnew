// Dispatch's Team figures say packed and shipped apart (29 Nov, the office pages' check: "Packed or
// shipped 66" was 33 orders, each counted once packed and once shipped). Together they are still
// the old "done"; each order counts once in each.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { DeskPerson, DeskReport } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const idOf = async (name: string) =>
  (await rows<{ id: number }>(db, sql`select id::int as id from person where name = ${name}`))[0]?.id as number;

/** The order moves to a step, and the move is written in the name of whoever made it, at the very
 *  moment the step before was left (as the desks' own buttons write it). */
const move = async (orderId: number, from: string, to: string, by: number) => {
  await db.execute(sql`update sales_order set status = ${to} where id = ${orderId}`);
  await db.execute(
    sql`insert into order_event (order_id, kind, message, by_person, at)
      select ${orderId}, 'status', ${`Moved to ${to}.`}, ${by}, st.left_at from order_step st
      where st.order_id = ${orderId} and st.status = ${from} order by st.id desc limit 1`,
  );
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("Dispatch's Team figures", () => {
  it("counts each order once packed and once shipped, in two columns that add up to the old one", async () => {
    const customer = (await (
      await post("sarla", "/api/customers", { kind: "hospital", name: "Pack Ship Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 30 })
    ).json()) as { id: number };
    const [medicine] = await rows<{ id: number }>(
      db,
      sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
    );
    const marco = await idOf("Marco");
    const placed: number[] = [];
    for (const qty of [1, 2]) {
      const response = await post("ryan", "/api/orders", { customerId: customer.id, items: [{ medicineId: medicine?.id, qty, priceKind: "hospital" }] });
      expect(response.status).toBe(200);
      placed.push(((await response.json()) as { id: number }).id);
    }
    const [first, second] = placed as [number, number];
    for (const id of placed) {
      await db.execute(sql`update sales_order set status = 'ready_for_dispatch' where id = ${id}`);
      await move(id, "ready_for_dispatch", "packing", marco);
    }
    // The first leaves the warehouse; the second waits, packed.
    await move(first, "packing", "shipped", marco);

    const report = await read<DeskReport>("marco", "/api/desk/dispatch/report");
    const figures = report.people.find((one) => one.name === "Marco");
    expect(figures).toMatchObject({ packed: 2, shipped: 1, done: 3 });
    // Nobody else in the warehouse did any of it.
    expect(report.people.filter((one) => one.name !== "Marco").every((one) => one.packed === 0 && one.shipped === 0)).toBe(true);

    // Marco's own page names each move by its step.
    const page = await read<DeskPerson>("marco", `/api/desk/dispatch/people/${marco}`);
    expect(page.figures).toMatchObject({ packed: 2, shipped: 1 });
    const moves = page.done.filter((one) => one.id === first || one.id === second).map((one) => `${one.id === first ? "first" : "second"} ${one.outcome}`);
    expect(moves.sort()).toEqual(["first packed", "first shipped", "second packed"]);
  });

  it("leaves Management's and Finance's figures as they were (no packing or shipping there)", async () => {
    const report = await read<DeskReport>("sarla", "/api/desk/management/report");
    expect(report.people.every((one) => one.packed === 0 && one.shipped === 0)).toBe(true);
  });
});
