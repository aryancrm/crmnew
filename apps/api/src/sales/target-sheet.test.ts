// The target sheet in one click: each row's target, what it achieved from the invoices (VAT out)
// by its Zoho name or its seat, the day's invoicing, and what sold under no row.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { TargetSheet } from "../types";
import { SHEET_2026_11 } from "./target-sheet-2026-11";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("target sheet", () => {
  it("the November sheet adds up to the company's grand total", () => {
    expect(SHEET_2026_11.reduce((sum, row) => sum + row.target, 0)).toBe(57_642_166);
    expect(SHEET_2026_11.length).toBe(57);
  });

  it("each row's achieved comes from Zoho's invoices under its names, VAT out; the rest apart", async () => {
    const today = todayManila();
    const month = `${today.slice(0, 7)}-01`;
    await db.execute(sql`insert into target_sheet_row (month, sort, head, channel, manager, salesperson, zoho_names, hq, target)
      values (${month}::date, 1, 'Javed', 'RX Business', 'Honey', 'RX | GIENEL', array['RX | NCL'], 'NCL', 200000000),
             (${month}::date, 2, 'Javed', 'RX Business', 'Honey', 'RX | SEAN', array['RX | SL NORTH'], 'SL NORTH', 100000000)`);
    const [customer] = await rows<{ id: number }>(db, sql`select id::int as id from customer order by id limit 1`);
    const invoice = async (salesperson: string, amount: number, number: string) => {
      const [doc] = await rows<{ id: number }>(
        db,
        sql`insert into book_doc (kind, number, doc_date, status, customer_id, party_name, currency, fx_rate, total, balance, fields, zoho_id)
          values ('invoice', ${number}, ${today}::date, 'open', ${customer?.id ?? null}, 'Test', 'PHP', 1, ${amount}, ${amount}, ${JSON.stringify({ "Sales Person": salesperson })}::jsonb, ${`z-${number}`})
          returning id::int as id`,
      );
      await db.execute(sql`insert into book_line (doc_id, n, item_name, qty, rate, amount) values (${doc?.id}, 1, 'Medicine', 1, ${amount / 100}, ${amount})`);
    };
    await invoice("RX | NCL", 50_000_00, "T-1");
    await invoice("RX  |  ncl", 25_000_00, "T-2");
    await invoice("RX | TAFT", 10_000_00, "T-3");
    const response = await app.request(`/api/target-sheet?month=${today.slice(0, 7)}&day=${today}`, { headers: { cookie: cookies.naresh as string } });
    expect(response.status, await response.clone().text()).toBe(200);
    const sheet = (await response.json()) as TargetSheet;
    expect(sheet.rows.map((row) => [row.salesperson, row.target, row.ach, row.today])).toEqual([
      ["RX | GIENEL", 200000000, 75_000_00, 75_000_00],
      ["RX | SEAN", 100000000, 0, 0],
    ]);
    expect(sheet.apart).toEqual([{ name: "RX | TAFT", ach: 10_000_00, today: 10_000_00 }]);
    // A MedRep doesn't see the company's sheet.
    expect((await app.request("/api/target-sheet", { headers: { cookie: cookies.ryan as string } })).status).toBe(403);
  });

  it("puts a head's and a lead's own sales on their own line under their head, in the totals (PLAN 295)", async () => {
    // The check (29 Nov): Javed's own ₱167 sat "not on the sheet", so JAVED TOTAL and the grand
    // total said ₱37,802 beside the CEO's Home and his own figures' ₱37,968.50.
    const today = todayManila();
    const month = `${today.slice(0, 7)}-01`;
    const seatOf = async (email: string, lead: boolean) =>
      (
        await rows<{ id: number }>(
          db,
          sql`select s.id::int as id from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null
            join person p on p.id = h.person_id where p.email = ${email} and s.lead = ${lead} order by s.id limit 1`,
        )
      )[0]?.id as number;
    const ryan = await seatOf("ryan@2mg.test", false);
    const daniel = await seatOf("daniel@2mg.test", true);
    const vanessa = await seatOf("vanessa@2mg.test", true);
    expect([ryan, daniel, vanessa].every(Boolean)).toBe(true);
    await db.execute(sql`insert into target_sheet_row (month, sort, head, channel, manager, salesperson, zoho_names, hq, target, seat_id)
      values (${month}::date, 3, 'Vanessa', 'HOSP', 'Daniel', 'RYAN', array['HOS | PASAY'], 'PASAY', 50000000, ${ryan})`);
    // What Daniel (the district's coach) and Vanessa (the division's head) sold themselves, from
    // their own seats, under Zoho names tied to those seats.
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('HOS | DANIEL OWN', ${daniel}), ('HOS | VANESSA OWN', ${vanessa})`);
    const [customer] = await rows<{ id: number }>(db, sql`select id::int as id from customer order by id limit 1`);
    const invoice = async (salesperson: string, amount: number, number: string) => {
      const [doc] = await rows<{ id: number }>(
        db,
        sql`insert into book_doc (kind, number, doc_date, status, customer_id, party_name, currency, fx_rate, total, balance, fields, zoho_id)
          values ('invoice', ${number}, ${today}::date, 'open', ${customer?.id ?? null}, 'Test', 'PHP', 1, ${amount}, ${amount}, ${JSON.stringify({ "Sales Person": salesperson })}::jsonb, ${`z-${number}`})
          returning id::int as id`,
      );
      await db.execute(sql`insert into book_line (doc_id, n, item_name, qty, rate, amount) values (${doc?.id}, 1, 'Medicine', 1, ${amount / 100}, ${amount})`);
    };
    await invoice("HOS | PASAY", 30_000_00, "OWN-1");
    await invoice("HOS | DANIEL OWN", 1_000_00, "OWN-2");
    await invoice("HOS | VANESSA OWN", 16_660, "OWN-3");
    const response = await app.request(`/api/target-sheet?month=${today.slice(0, 7)}&day=${today}`, { headers: { cookie: cookies.naresh as string } });
    expect(response.status, await response.clone().text()).toBe(200);
    const sheet = (await response.json()) as TargetSheet;
    const own = sheet.rows.filter((row) => row.own);
    // The coach's own line in his box's channel and manager; the head's own box has no channel of
    // the sheet's, so a line of its own under him.
    expect(own.map((row) => [row.head, row.channel, row.manager, row.salesperson, row.hq, row.target, row.ach, row.today])).toEqual([
      ["Vanessa", "HOSP", "Daniel", "Daniel", "Own work", 0, 1_000_00, 1_000_00],
      ["Vanessa", "Own work", "Vanessa", "Vanessa", "Own work", 0, 16_660, 16_660],
    ]);
    // In VANESSA TOTAL (the head's rows) with Ryan's, and in the grand total; nothing of theirs apart.
    const vanessaTotal = sheet.rows.filter((row) => row.head === "Vanessa").reduce((sum, row) => sum + row.ach, 0);
    expect(vanessaTotal).toBe(30_000_00 + 1_000_00 + 16_660);
    expect(sheet.apart.map((one) => one.name)).not.toContain("HOS | DANIEL OWN");
    expect(sheet.apart.map((one) => one.name)).not.toContain("HOS | VANESSA OWN");
    // Every sale is on the sheet or apart: the grand total and what is apart make the month's sales.
    const all = sheet.rows.reduce((sum, row) => sum + row.ach, 0) + sheet.apart.reduce((sum, one) => sum + one.ach, 0);
    expect(all).toBe(75_000_00 + 10_000_00 + 30_000_00 + 1_000_00 + 16_660);
  });
});
