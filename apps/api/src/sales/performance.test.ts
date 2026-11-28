// Sales calls and the daily sales performance (the B2B team's end-of-day report): a call is logged by
// the person and seen up their line; revenue is each line before VAT; TLB and billing efficiency
// count each SKU or customer once (for the team too); weeks are fixed (1st–7th, 8th–14th…); the
// Excel file opens.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { CallList, SalesPerformance } from "../types";
import { weekOf } from "./performance";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const month = todayManila().slice(0, 7);
const on = (d: number) => `${month}-${String(d).padStart(2, "0")}`;

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => {
  const response = await get(who, path);
  expect(response.status, `${who} ${path}: ${await response.clone().text()}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

/** A Zoho invoice for a salesperson, with its lines (amounts in pesos, before VAT as Zoho's Item Total). */
async function zohoInvoice(n: number, day: string, seller: string, customer: string, lines: [sku: string, pesos: number][]) {
  const total = lines.reduce((s, [, p]) => s + p * 100, 0);
  const [doc] = await rows<{ id: number }>(
    db,
    sql`insert into book_doc (kind, zoho_id, number, doc_date, status, party_name, total, balance, fields)
      values ('invoice', ${`T${n}`}, ${`INV-T${n}`}, ${day}::date, 'sent', ${customer}, ${total}, ${total}, ${JSON.stringify({ "Sales Person": seller })}::jsonb)
      returning id::int as id`,
  );
  for (const [at, [sku, pesos]] of lines.entries())
    await db.execute(sql`insert into book_line (doc_id, n, sku, item_name, qty, amount) values (${doc?.id}, ${at + 1}, ${sku}, ${sku}, 1, ${pesos * 100})`);
}

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "jane", "sarla", "naresh", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("sales calls", () => {
  it("are logged by the person who sells and seen up their line, not sideways", async () => {
    expect((await post("ryan", "/api/calls", { customerName: "Perez Pharmacy", outcome: "reached", note: "Will order Monday" })).status).toBe(200);
    expect((await post("ryan", "/api/calls", { outcome: "reached" })).status).toBe(400);
    expect((await post("marco", "/api/calls", { customerName: "X Pharmacy", outcome: "reached" })).status).toBe(403);
    const mine = await read<CallList>("ryan", "/api/calls");
    expect(mine.rows.map((r) => r.customer)).toEqual(["Perez Pharmacy"]);
    expect((await read<CallList>("daniel", "/api/calls")).rows).toHaveLength(1);
    expect((await read<CallList>("sarla", "/api/calls")).rows).toHaveLength(1);
    expect((await read<CallList>("jane", "/api/calls")).rows).toHaveLength(0);
  });
});

describe("daily sales performance", () => {
  it("adds the revenue before VAT, counts SKUs and customers once, by fixed weeks", async () => {
    expect([1, 7, 8, 14, 15, 28, 29, 31].map((d) => weekOf(on(d)))).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
    await zohoInvoice(1, on(2), "B2B | TEST SELLER", "Alpha Drug", [["SKU-1", 1000], ["SKU-2", 500]]);
    await zohoInvoice(2, on(3), "B2B | TEST SELLER", "Alpha Drug", [["SKU-1", 300]]);
    await zohoInvoice(3, on(9), "B2B | TEST SELLER", "Beta Drug", [["SKU-1", 200], ["SKU-3", 100]]);
    await zohoInvoice(4, on(9), "HOS | OTHER SELLER", "Gamma Hospital", [["SKU-1", 50]]);
    // A void one never counts.
    await zohoInvoice(5, on(9), "B2B | TEST SELLER", "Delta", [["SKU-9", 9999]]);
    await db.execute(sql`update book_doc set status = 'void' where zoho_id = 'T5'`);

    const report = await read<SalesPerformance>("naresh", `/api/sales-performance?from=${on(1)}&to=${on(14)}`);
    expect(report.weeks.map((w) => w.label)).toEqual(["W1", "W2"]);
    const seller = report.revenue.rows.find((r) => r.name === "B2B | TEST SELLER");
    expect(seller?.channel).toBe("B2B");
    expect(seller?.weeks).toEqual([180_000, 30_000]);
    expect(seller?.total).toBe(210_000);
    // TLB: SKU-1 and SKU-2 in W1, SKU-1 and SKU-3 in W2, three different in all.
    expect(report.tlb.rows.find((r) => r.key === seller?.key)?.weeks).toEqual([2, 2]);
    expect(report.tlb.rows.find((r) => r.key === seller?.key)?.total).toBe(3);
    // The team: SKU-1 sold by both counts once.
    expect(report.tlb.total.total).toBe(3);
    expect(report.billing.rows.find((r) => r.key === seller?.key)?.total).toBe(2);
    expect(report.billing.total.total).toBe(3);
    // Channels ranked, HOS read as HOSP, shares add to 100.
    expect(report.channels.rows.map((r) => [r.channel, r.rank])).toEqual([["B2B", 1], ["HOSP", 2]]);
    expect(report.channels.rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(100, 1);
    expect(report.days).toHaveLength(14);
    // Ryan's call (today) shows in the calls part, under his name, on its day.
    const toToday = await read<SalesPerformance>("naresh", `/api/sales-performance?from=${on(1)}&to=${todayManila()}`);
    expect(toToday.calls.total.total).toBe(1);
    expect(toToday.calls.rows.find((r) => r.total === 1)?.name).toBe("Ryan");

    // A MedRep sees only himself; Dispatch sees nothing.
    const own = await read<SalesPerformance>("ryan", `/api/sales-performance?from=${on(1)}&to=${on(14)}`);
    expect(own.revenue.rows.every((r) => r.key.startsWith("P"))).toBe(true);
    expect((await get("marco", "/api/sales-performance")).status).toBe(403);

    const file = await get("naresh", `/api/sales-performance/xlsx?from=${on(1)}&to=${on(14)}`);
    expect(file.status).toBe(200);
    const bytes = new Uint8Array(await file.arrayBuffer());
    expect(String.fromCharCode(bytes[0] as number, bytes[1] as number)).toBe("PK");
  });

  it("gives the balance to do as Sales vs target does: the whole target less all sold, never below nothing (28 Nov)", async () => {
    // Ryan sells ₱100 under a Zoho name tied to his seat, against a ₱50 target: over it.
    const [ryan] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null
        where p.email = 'ryan@2mg.test' order by h.starts_on desc limit 1`,
    );
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('B2B | RYAN TIED', ${ryan?.seat})`);
    await zohoInvoice(6, on(10), "B2B | RYAN TIED", "Epsilon Drug", [["SKU-4", 100]]);
    await db.execute(
      sql`insert into sales_target (person_id, month, amount, set_by) values (${ryan?.id}, ${`${month}-01`}::date, 5000, ${ryan?.id})
        on conflict (person_id, month) do update set amount = excluded.amount`,
    );
    const report = await read<SalesPerformance>("naresh", `/api/sales-performance?from=${on(1)}&to=${on(14)}`);
    const own = report.revenue.rows.find((r) => r.key === `P${ryan?.id}`);
    expect(own).toMatchObject({ target: 5000, total: 10_000, btd: 0 });
    for (const row of report.revenue.rows) expect(row.btd).toBe(row.target === null ? null : Math.max(0, row.target - row.total));
    // Sold with no target of its own (the Zoho names tied to nobody) still comes off the whole target.
    expect(report.revenue.rows.some((r) => r.target === null && r.total > 0)).toBe(true);
    const total = report.revenue.total;
    expect(total.target).not.toBeNull();
    expect(total.btd).toBe(Math.max(0, (total.target ?? 0) - total.total));
  });

  it("names each person row's own page, the seat they hold today, as Sales vs target opens it (28 Nov)", async () => {
    const today = todayManila();
    for (const who of ["daniel", "naresh"]) {
      const report = await read<SalesPerformance>(who, `/api/sales-performance?from=${on(1)}&to=${today}`);
      const people = report.revenue.rows.filter((r) => r.key.startsWith("P"));
      expect(people.some((r) => report.seatOf[r.key]), who).toBe(true);
      // Only people's rows, each the seat that person holds today; a Zoho name tied to nobody has none.
      expect(Object.keys(report.seatOf).every((key) => key.startsWith("P"))).toBe(true);
      for (const [key, seat] of Object.entries(report.seatOf)) {
        const [held] = await rows<{ n: number }>(
          db,
          sql`select count(*)::int as n from seat_holder h where h.seat_id = ${seat} and h.person_id = ${Number(key.slice(1))}
            and h.kind = 'holder' and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date)`,
        );
        expect(held?.n, `${who} ${key}`).toBe(1);
      }
    }
    // A seller's own report has no team page behind it.
    expect((await read<SalesPerformance>("ryan", `/api/sales-performance?from=${on(1)}&to=${today}`)).seatOf).toEqual({});
  });

  it("lists what is behind a seller's own counts: his medicines (TLB) and the customers billed (29 Nov)", async () => {
    // The walk: for one MedRep the Channels, Daily and Grand Total only repeated his one row.
    await zohoInvoice(7, on(11), "B2B | RYAN TIED", "Zeta Drug", [["SKU-4", 40], ["SKU-5", 60]]);
    const own = await read<SalesPerformance>("ryan", `/api/sales-performance?from=${on(1)}&to=${on(14)}`);
    expect(own.scope).toBe("self");
    const mine = own.mine;
    expect(mine).toBeDefined();
    // As many rows as his counts, and the same money as his revenue.
    const me = own.tlb.rows.find((r) => r.key.startsWith("P"));
    expect(mine?.medicines.length).toBe(me?.total);
    expect(mine?.customers.length).toBe(own.billing.rows.find((r) => r.key === me?.key)?.total);
    const revenue = own.revenue.rows.find((r) => r.key === me?.key)?.total ?? 0;
    expect(mine?.medicines.reduce((s, one) => s + one.amount, 0)).toBe(revenue);
    expect(mine?.customers.reduce((s, one) => s + one.amount, 0)).toBe(revenue);
    // SKU-4 went to two customers, the most sold first; a Zoho contact opens no page.
    expect(mine?.medicines[0]).toMatchObject({ sku: "SKU-4", customers: 2, amount: 14_000 });
    expect(mine?.customers.map((one) => [one.name, one.customerId])).toEqual([
      ["Epsilon Drug", null],
      ["Zeta Drug", null],
    ]);
    // A lead's report has none (his people's rows are the detail there).
    expect((await read<SalesPerformance>("daniel", `/api/sales-performance?from=${on(1)}&to=${on(14)}`)).mine).toBeUndefined();
  });
});
