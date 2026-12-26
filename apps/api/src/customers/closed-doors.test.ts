// Who reads a customer's name (the audit of 22 Dec 2026, H3), at the doors the whole check of 25 Dec
// found open: a team's pages for HR, a medicine's last moves for the office staff, the customers'
// books for Inventory. And one that was shut on the wrong person: a lead and their team's order.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoInventory } from "../inventory/seed";
import { seedDemoCustomers } from "./seed";
import { moveNote } from "../inventory/rules";
import { seedDemoOrders } from "../orders/seed";
import { seedDemo } from "../seed";
import type { SeatOwed, SeatSold, TeamActivity, TeamBoard } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  return { status: response.status, body: (await response.json()) as T };
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoInventory(db);
  await seedDemoCustomers(db);
  expect(await seedDemoOrders(db)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  const people = await rows<{ email: string; role: string }>(db, sql`select email, role from person where active and email like '%@2mg.test' order by id`);
  for (const role of ["ceo", "hr", "inventory", "medrep", "team_lead"]) {
    const email = people.find((one) => one.role === role)?.email as string;
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    cookies[role] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("HR's pages of the sales teams", () => {
  it("keep the figures, without a customer or an order to open", async () => {
    const whole = await get<TeamBoard>("ceo", "/api/team/board");
    const board = await get<TeamBoard>("hr", "/api/team/board");
    expect(board.status).toBe(200);
    expect(board.body.totals.sold).toBe(whole.body.totals.sold);
    expect(whole.body.needs.some((need) => need.customer)).toBe(true);
    expect(board.body.needs.length).toBe(whole.body.needs.length);
    expect(board.body.needs.every((need) => need.customer === null && need.customerId === null && need.orderId === null)).toBe(true);
    expect((await get<TeamActivity>("hr", "/api/team/activity")).body.rows).toEqual([]);
    const owing = whole.body.seats.filter((seat) => seat.owed > 0 || seat.sold > 0).slice(0, 4);
    expect(owing.length).toBeGreaterThan(0);
    for (const seat of owing) {
      const [mine, theirs] = [await get<SeatOwed>("hr", `/api/team/seat/${seat.seatId}/owed`), await get<SeatOwed>("ceo", `/api/team/seat/${seat.seatId}/owed`)];
      expect(mine.body.owed).toBe(theirs.body.owed);
      expect(mine.body.rows.every((row) => row.name === "" && row.customerId === null)).toBe(true);
      const sold = await get<SeatSold>("hr", `/api/team/seat/${seat.seatId}/sold`);
      expect(sold.body.rows.every((row) => row.customer === "" && row.customerId === null && row.orderId === null)).toBe(true);
    }
  });
});

describe("a medicine's last moves", () => {
  it("say for whom a pack left only to the desks that send it and the ones that decide", () => {
    for (const role of ["ceo", "admin", "management", "finance", "dispatch", "inventory"]) expect(moveNote(role, "Packed for Ana Cruz")).toBe("Packed for Ana Cruz");
    for (const role of ["staff", "regulatory", "hr", "medrep", "team_lead", "manager", "online"]) expect(moveNote(role, "Packed for Ana Cruz")).toBe("Packed for an order");
    expect(moveNote("medrep", "Counted again")).toBe("Counted again");
    expect(moveNote("medrep", null)).toBe(null);
  });
});

describe("the customers' books", () => {
  it("aren't Inventory's: its Books are the purchases", async () => {
    expect((await get("inventory", "/api/books/customers")).status).toBe(403);
    expect((await get("inventory", "/api/books/vendors")).status).toBe(200);
  });
});

describe("a team's order", () => {
  it("opens its customer for the lead too, whoever added the customer", async () => {
    const [order] = await rows<{ customerId: number; leadEmail: string }>(
      db,
      sql`select o.customer_id::int as "customerId", l.email as "leadEmail" from sales_order o
          join person p on p.id = o.medrep_id join person l on l.id = p.reports_to and l.role = 'team_lead' limit 1`,
    );
    const customerId = order?.customerId as number;
    const lead = order?.leadEmail as string;
    await db.execute(sql`update customer set added_by = (select id from person where role = 'admin' limit 1), area_id = null where id = ${customerId}`);
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: lead, password: PASSWORD }),
    });
    cookies.lead = response.headers.get("set-cookie")?.split(";")[0] as string;
    expect((await get("lead", `/api/customers/${customerId}`)).status).toBe(200);
  });
});
