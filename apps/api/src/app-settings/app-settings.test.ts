// Each app's settings (PLAN 45): "Admins configure, the system enforces, users follow". The Admin
// keeps the Orders lists, asks fields and writes rules; the server refuses an order that doesn't
// follow them, as the form does; a MedRep can't change them; every change is on the Audit page.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { Catalogue } from "../types";
import { type AppConfig, listOf, readRules } from "./model";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital = 0;
let medicineId = 0;

const call = (who: string, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const config = async () => (await (await call("admin", "GET", "/api/app-settings/orders")).json()) as AppConfig & { canManage: boolean };
const place = (body: Record<string, unknown> = {}) =>
  call("ryan", "POST", "/api/orders", {
    customerId: hospital,
    items: [{ medicineId, qty: 1, priceKind: "hospital" }],
    ...body,
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "ryan", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const catalogue = (await (await call("sarla", "GET", "/api/inventory/medicines")).json()) as Catalogue;
  medicineId = catalogue.rows.find((row) => row.prices.hospital !== undefined && row.total >= 10)?.id as number;
  const made = await call("sarla", "POST", "/api/customers", { kind: "hospital", name: "Settings Hospital", city: "Pasay" });
  hospital = ((await made.json()) as { id: number }).id;
});

describe("the Orders app's settings", () => {
  it("starts with the lists the code had, and Books' list is the same table", async () => {
    const read = await config();
    expect(read.canManage).toBe(true);
    expect(listOf(read.options, "source").map((one) => one.value)).toContain("Patient order referred by doctor");
    expect(listOf(read.options, "payment_term")).toHaveLength(16);
    const [books] = await rows<{ n: number }>(db, sql`select count(*)::int as n from app_option where app = 'books'`);
    expect(books?.n).toBeGreaterThan(10);
  });

  it("a MedRep reads them and can't change them", async () => {
    expect((await call("ryan", "GET", "/api/app-settings/orders")).status).toBe(200);
    const refused = await call("ryan", "POST", "/api/app-settings/orders/fields", { note: { required: true } });
    expect(refused.status).toBe(403);
  });

  it("a Source out of the list is refused; one the Admin adds is taken", async () => {
    const odd = await place({ source: "Walk-in" });
    expect(odd.status).toBe(400);
    expect(await odd.text()).toContain("from the list");
    expect((await call("admin", "POST", "/api/app-settings/orders/options", { list: "source", value: "Walk-in" })).status).toBe(200);
    expect((await place({ source: "Walk-in" })).status).toBe(200);
    // Put out of use: offered no more.
    await call("admin", "POST", "/api/app-settings/orders/options", { list: "source", value: "Walk-in", active: false });
    expect((await place({ source: "Walk-in" })).status).toBe(400);
  });

  it("a field the Admin asks is asked by the server too", async () => {
    expect((await call("admin", "POST", "/api/app-settings/orders/fields", { note: { required: true } })).status).toBe(200);
    const missing = await place();
    expect(missing.status).toBe(400);
    expect(await missing.text()).toContain("Customer remarks");
    expect((await place({ note: "Leave at the pharmacy" })).status).toBe(200);
    // A locked field (the system needs it) can't be changed; a needed one can't be hidden.
    expect((await call("admin", "POST", "/api/app-settings/orders/fields", { division: { required: false } })).status).toBe(400);
    expect((await call("admin", "POST", "/api/app-settings/orders/fields", { deliveryAddress: { hidden: true } })).status).toBe(400);
    await call("admin", "POST", "/api/app-settings/orders/fields", {});
  });

  it("a layout rule asks a field when its conditions hold; a validation rule refuses", async () => {
    const layout = await call("admin", "POST", "/api/app-settings/orders/rules", {
      kind: "layout",
      name: "Hospitals give a receiver",
      active: true,
      sort: 1,
      conditions: { match: "all", conditions: [{ field: "customerKind", op: "is", value: "hospital" }] },
      actions: { require: ["receiver"] },
    });
    expect(layout.status).toBe(200);
    const asked = await place();
    expect(asked.status).toBe(400);
    expect(await asked.text()).toContain("Receiver");
    expect((await place({ receiver: "Pharmacy head" })).status).toBe(200);

    const rule = await call("admin", "POST", "/api/app-settings/orders/rules", {
      kind: "validation",
      name: "No COD for hospitals",
      active: true,
      sort: 2,
      conditions: {
        match: "all",
        conditions: [
          { field: "customerKind", op: "is", value: "hospital" },
          { field: "paymentTerm", op: "is", value: "COD" },
        ],
      },
      actions: { message: "Hospitals don't pay COD: pick their terms." },
    });
    const { id } = (await rule.json()) as { id: number };
    const refused = await place({ receiver: "Pharmacy head", paymentTerm: "COD" });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("Hospitals don't pay COD");
    expect((await place({ receiver: "Pharmacy head", paymentTerm: "NET 30" })).status).toBe(200);

    // Retired, never deleted: it refuses no more, and it stays in the history.
    expect((await call("admin", "POST", `/api/app-settings/orders/rules/${id}/retire`)).status).toBe(200);
    expect((await place({ receiver: "Pharmacy head", paymentTerm: "COD" })).status).toBe(200);
    const [kept] = await rows<{ n: number }>(db, sql`select count(*)::int as n from app_rule where id = ${id} and retired_at is not null`);
    expect(kept?.n).toBe(1);
  });

  it("every change is on the Audit page, with what it was", async () => {
    const audit = (await (await call("admin", "GET", "/api/audit?kind=setup")).json()) as { lines: { what: string }[] };
    const said = audit.lines.map((row) => row.what);
    expect(said).toContain('Source: "Walk-in" added');
    expect(said).toContain('Rule "No COD for hospitals" retired');
    const [change] = await rows<{ before: unknown }>(db, sql`select before from setup_change where what = 'Source: "Walk-in" changed'`);
    expect(change?.before).toMatchObject({ value: "Walk-in", active: true });
  });
});

describe("reading the rules (the form and the server alike)", () => {
  const settings = { fields: { receiver: { hidden: true } }, rules: [] };
  it("a field asked by default is the form's until the Admin saves it", () => {
    expect(readRules("orders", settings, {}, "form").missing.map((one) => one.key)).toContain("note");
    expect(readRules("orders", settings, {}, "server").missing).toEqual([]);
  });
  it("hidden is not asked; a rule's require shows it again; papers stay the form's", () => {
    const rules = [
      {
        id: 1,
        kind: "layout" as const,
        name: "Rx asks the receiver and the prescription",
        active: true,
        sort: 1,
        conditions: { match: "any" as const, conditions: [{ field: "division", op: "in" as const, value: "RX Business, MD Telesales" }] },
        actions: { require: ["receiver", "paper.prescription"] },
      },
    ];
    expect(readRules("orders", settings, { division: "HOSP" }, "form").hidden.has("receiver")).toBe(true);
    const rx = readRules("orders", { ...settings, rules }, { division: "rx business" }, "server");
    expect(rx.hidden.has("receiver")).toBe(false);
    expect(rx.missing.map((one) => one.key)).toEqual(["receiver"]);
    expect(readRules("orders", { ...settings, rules }, { division: "RX Business" }, "form").missing.map((one) => one.key)).toContain("paper.prescription");
  });
});
