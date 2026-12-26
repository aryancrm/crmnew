// The smaller faults of the audit of 22 Dec 2026 (docs/AUDIT-2026-12-22.md, M1 to M16 and the low
// ones), each put right on 25 Dec: what was let through before is refused, in plain words.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { CALLS_A_MINUTE, createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { Catalogue, OrderDetail } from "../types";
import { isCommonPassword, passwordProblemUnder, POLICY_DEFAULT } from "./rules";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine: number;
let hospital: number;

const send = async (who: string, path: string, body: unknown = {}) => {
  const response = await app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] ?? "" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as { id: number; error?: { code: string; message: string; field?: string } } };
};
const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const signIn = (login: string, password: string) =>
  app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: login, password }),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  const people = await rows<{ email: string; role: string }>(db, sql`select email, role from person where active and email like '%@2mg.test'`);
  for (const name of ["ryan", "sarla", "fiona", "admin", people.find((one) => one.role === "inventory")?.email.split("@")[0] as string]) {
    const response = await signIn(`${name}@2mg.test`, PASSWORD);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    if (people.find((one) => one.email.startsWith(`${name}@`))?.role === "inventory") cookies.stock = cookies[name] as string;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  medicine = catalogue.rows.find((one) => one.prices.hospital !== undefined && one.total >= 100)?.id as number;
  const made = await send("ryan", "/api/customers", { kind: "hospital", name: "Twice Hospital", city: "Makati", address: "1 Ayala Ave", phone: "0917 555 0101" });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  hospital = made.body.id;
});

describe("the same order pressed twice (M1)", () => {
  const order = (qty: number, customerPo: string) => ({ customerId: hospital, customerPo, items: [{ medicineId: medicine, qty, priceKind: "hospital" }] });

  it("is one order, however close together the presses are; the same thing ordered again is another", async () => {
    const twice = { ...order(7, "PO-1"), press: "form-1" };
    const [one, two] = await Promise.all([send("ryan", "/api/orders", twice), send("ryan", "/api/orders", twice)]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(two.body.id).toBe(one.body.id);
    expect((await send("ryan", "/api/orders", twice)).body.id).toBe(one.body.id);
    const again = await send("ryan", "/api/orders", { ...order(7, "PO-9"), press: "form-2" });
    expect(again.body.id).not.toBe(one.body.id);
  });

  it("refused, the next press tries again", async () => {
    expect((await send("ryan", "/api/orders", { ...order(7, "PO-3"), expectedOn: "2020-01-01", press: "form-3" })).status).toBe(400);
    expect((await send("ryan", "/api/orders", { ...order(7, "PO-3"), press: "form-3" })).status).toBe(200);
  });

  it("lets a different order through, and tells Management it is the same PO number", async () => {
    const second = await send("ryan", "/api/orders", order(8, "po-1"));
    expect(second.status, JSON.stringify(second.body)).toBe(200);
    const seen = await read<OrderDetail>("sarla", `/api/orders/${second.body.id}`);
    expect(seen.findings.map((one) => one.short)).toContain("Same PO twice");
    const other = await send("ryan", "/api/orders", order(8, "PO-2"));
    expect(other.status).toBe(200);
    expect((await read<OrderDetail>("sarla", `/api/orders/${other.body.id}`)).findings.map((one) => one.short)).not.toContain("Same PO twice");
  });
});

describe("what was typed wrong is said plainly", () => {
  it("a day that isn't on the calendar (M5)", async () => {
    const answer = await send("ryan", "/api/orders", { customerId: hospital, expectedOn: "2027-02-31", items: [{ medicineId: medicine, qty: 3, priceKind: "hospital" }] });
    expect(answer.status).toBe(400);
    expect(answer.body.error?.message).toMatch(/date/i);
  });

  it("a hidden character (L4)", async () => {
    const answer = await send("ryan", "/api/orders", { customerId: hospital, note: "a\u0000b", items: [{ medicineId: medicine, qty: 4, priceKind: "hospital" }] });
    expect(answer.status).toBe(400);
    expect(answer.body.error?.message).toMatch(/hidden character/);
  });

  it("somebody whose step it isn't is told whose it is, not to reload (L5)", async () => {
    const [waiting] = await rows<{ id: number }>(db, sql`select id::int as id from sales_order where status = 'pending_approval' limit 1`);
    const answer = await send("ryan", `/api/orders/${waiting?.id}/approve`, {});
    expect(answer.body.error?.message).not.toMatch(/Reload/i);
    expect(answer.status).toBe(403);
  });
});

describe("purchases (M4, L6, L7)", () => {
  it("never receives more than was ordered, nor an expiry far beyond any medicine's; a cancel says who", async () => {
    const supplier = await send("stock", "/api/suppliers", { name: "Test Supplier", currency: "PHP" });
    expect(supplier.status, JSON.stringify(supplier.body)).toBe(200);
    const [warehouse] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where active and kind = 'own' order by id limit 1`);
    const bought = await send("stock", "/api/purchases", {
      supplierId: supplier.body.id, warehouseId: warehouse?.id, orderedOn: "2026-12-01", expectedOn: "2026-12-20", currency: "PHP", fxRate: 1,
      lines: [{ medicineId: medicine, qty: 1000, unitCost: 500 }], costs: [],
    });
    expect(bought.status, JSON.stringify(bought.body)).toBe(200);
    const [line] = await rows<{ id: number }>(db, sql`select id::int as id from purchase_line where purchase_id = ${bought.body.id}`);
    const receive = (qty: number, expiresOn: string) =>
      send("stock", `/api/purchases/${bought.body.id}/receive`, { lines: [{ lineId: line?.id, qty, batchNo: "B-1", expiresOn }] });
    expect((await receive(50_000, "2028-01-31")).body.error?.message).toMatch(/Only 1,000 were ordered/);
    expect((await receive(1000, "2999-01-31")).body.error?.message).toMatch(/15 years/);
    expect((await send("stock", `/api/purchases/${bought.body.id}/cancel`, { reason: "Wrong vendor" })).status).toBe(200);
    const [kept] = await rows<{ note: string }>(db, sql`select note from purchase where id = ${bought.body.id}`);
    expect(kept?.note).toMatch(/^Cancelled by .+ on \d{4}-\d{2}-\d{2}: Wrong vendor$/m);
  });
});

describe("signing in", () => {
  it("refuses a password anyone would try first (M6)", () => {
    for (const easy of ["12345678", "87654321", "aaaaaaaa", "Password1", "abcdefgh", "Qwerty123"]) expect(isCommonPassword(easy), easy).toBe(true);
    for (const fine of ["test-password-1", "bahay-kubo-7", "Marikina2026"]) expect(isCommonPassword(fine), fine).toBe(false);
    expect(passwordProblemUnder(POLICY_DEFAULT, "12345678")).toMatch(/easy to guess/);
  });

  it("answers an unknown login as a wrong password (M7)", async () => {
    const [unknown, wrong] = await Promise.all([signIn("nobody-here@2mg.test", "whatever-1"), signIn("fiona@2mg.test", "whatever-1")]);
    expect(unknown.status).toBe(wrong.status);
    expect(await unknown.json()).toEqual(await wrong.json());
  });

  it("a shorter sign-in counts for the ones already open (M16)", async () => {
    const before = await rows<{ days: number }>(db, sql`select extract(epoch from expires_at - created_at) / 86400 as days from session where viewed_by is null`);
    expect(Math.max(...before.map((one) => Number(one.days)))).toBeGreaterThan(2);
    const now = await read<{ policy: Record<string, unknown> }>("admin", "/api/admin/security");
    const saved = await send("admin", "/api/admin/security", { ...(now.policy ?? now), sessionDays: 1 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const after = await rows<{ days: number }>(db, sql`select extract(epoch from expires_at - created_at) / 86400 as days from session where viewed_by is null`);
    expect(Math.max(...after.map((one) => Number(one.days)))).toBeLessThanOrEqual(1);
  });

  it("stops a program that calls without end (M9)", async () => {
    // At the turn of the minute the count starts again: enough calls for either side of it.
    let stopped = false;
    for (let i = 0; i < CALLS_A_MINUTE * 2 + 2 && !stopped; i += 1)
      stopped = (await app.request("/api/no-such-address", { headers: { "x-forwarded-for": "203.0.113.9" } })).status === 429;
    expect(stopped).toBe(true);
  });
});

describe("a form's error with no words of its own", () => {
  it("is said plainly, never as the library writes it", async () => {
    const empty = await send("sarla", "/api/books/purchase_order/new", { vendorId: 1, date: "2026-12-25", lines: [] });
    expect(empty.status).toBe(400);
    expect(empty.body.error?.message).not.toMatch(/expected|array|>=|Invalid input/i);
    const nothing = await send("ryan", "/api/orders", {});
    expect(nothing.status).toBe(400);
    expect(nothing.body.error?.message).not.toMatch(/expected|undefined|Invalid input/i);
  });
});
