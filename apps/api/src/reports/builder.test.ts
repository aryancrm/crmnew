// The report maker, end to end (docs/PLAN.md 39): what each desk may report on, a report run as
// a list and grouped, its totals equal to the rows behind them, a group's own list, the days
// before, the filters, the file, a report kept, shared, starred and removed; and the existing
// reports' rows carrying the record they open.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import { STATUS_LABEL } from "../orders/rules";
import type { Catalogue, CeoHome, CompanyGlance, Insight, InventoryList, OrderDetail, PersonReport, ReportAsk, ReportCatalog, ReportResult, SavedReport, TeamBoard } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let hospital = 0;
let drugstore = 0;
let medicine: { id: number; price: number };
const orders: { id: number; total: number; customer: number }[] = [];
const today = todayManila();

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const run = async (who: string, ask: ReportAsk) => {
  const response = await post(who, "/api/report-maker/run", ask);
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json()) as ReportResult;
};

/** Ryan places it and Sarla approves it: its invoice is made then. */
async function order(customerId: number, qty: number) {
  const response = await post("ryan", "/api/orders", { customerId, items: [{ medicineId: medicine.id, qty, priceKind: "hospital" }] });
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  const placed = (await response.json()) as { id: number };
  expect((await post("sarla", await ticked(db, `/api/orders/${placed.id}/approve`))).status).toBe(200);
  const detail = await read<OrderDetail>("ryan", `/api/orders/${placed.id}`);
  orders.push({ id: placed.id, total: detail.order.total, customer: customerId });
}

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "fiona", "naresh", "admin", "irene", "marco", "helen", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const add = async (body: Record<string, unknown>) => {
    const response = await post("sarla", "/api/customers", body);
    expect(response.status, await response.clone().text()).toBeLessThan(300);
    return ((await response.json()) as { id: number }).id;
  };
  hospital = await add({ kind: "hospital", name: "Report General Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 30 });
  drugstore = await add({ kind: "drugstore", name: "Report Drugstore", city: "Pasay", paymentTerms: "days", paymentDays: 30 });
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find((item) => item.prices.hospital !== undefined && item.total >= 500);
  if (!row) throw new Error("the fixture has no medicine with a hospital price and stock");
  medicine = { id: row.id, price: row.prices.hospital as number };
  await order(hospital, 20);
  await order(hospital, 10);
  await order(drugstore, 5);
});

describe("who may open the report maker", () => {
  it("lists what the CEO reports on, and less for Management and Finance", async () => {
    const ceo = await read<ReportCatalog>("naresh", "/api/report-maker/catalog");
    expect(ceo.sources.map((one) => one.key)).toEqual([
      "orders", "lines", "invoices", "payments", "customers", "medicines", "visits", "enquiries", "purchases",
      "soldBatches", "shelf", "moves", "deliveries", "returns", "bought", "people", "attendance",
    ]);
    const management = await read<ReportCatalog>("sarla", "/api/report-maker/catalog");
    // Management reads the enquiries too, as it reads the cases (15 Dec).
    expect(management.sources.map((one) => one.key)).toEqual(["orders", "lines", "invoices", "payments", "customers", "medicines", "enquiries", "soldBatches", "shelf", "moves", "deliveries", "returns"]);
    // The Online desk: its own enquiries only (15 Dec: its Online reports page listed nothing).
    expect((await read<ReportCatalog>("jane", "/api/report-maker/catalog")).sources.map((one) => one.key)).toEqual(["enquiries"]);
    // Each desk its own work (PLAN 46): Inventory the shelf and what it bought, Dispatch the shelf
    // and the deliveries, HR the people and their days.
    expect((await read<ReportCatalog>("irene", "/api/report-maker/catalog")).sources.map((one) => one.key)).toEqual(["soldBatches", "shelf", "moves", "deliveries", "returns", "bought"]);
    expect((await read<ReportCatalog>("marco", "/api/report-maker/catalog")).sources.map((one) => one.key)).toEqual(["soldBatches", "shelf", "moves", "deliveries", "returns"]);
    expect((await read<ReportCatalog>("helen", "/api/report-maker/catalog")).sources.map((one) => one.key)).toEqual(["people", "attendance"]);
    const finance = await read<ReportCatalog>("fiona", "/api/report-maker/catalog");
    expect(finance.sources.map((one) => one.key)).toContain("purchases");
    expect(finance.sources.map((one) => one.key)).not.toContain("visits");
  });

  it("refuses a seller and a desk it isn't for, on every address", async () => {
    for (const who of ["irene", "marco", "helen"]) {
      expect((await post(who, "/api/report-maker/run", { source: "invoices" })).status).toBe(403);
      expect((await post(who, "/api/report-maker/file", { ask: { source: "orders" }, format: "csv" })).status).toBe(403);
      expect((await get(who, "/api/report-maker/choices?source=orders&field=status")).status).toBe(403);
    }
    expect((await post("helen", "/api/report-maker/run", { source: "shelf" })).status).toBe(403);
    expect((await post("marco", "/api/report-maker/run", { source: "people" })).status).toBe(403);
    expect((await post("sarla", "/api/report-maker/run", { source: "attendance" })).status).toBe(403);
    expect((await get("ryan", "/api/report-maker/find?q=re")).status).toBe(403);
    for (const who of ["ryan"]) {
      expect((await get(who, "/api/report-maker/catalog")).status).toBe(403);
      expect((await post(who, "/api/report-maker/run", { source: "invoices" })).status).toBe(403);
      expect((await post(who, "/api/report-maker/file", { ask: { source: "invoices" }, format: "csv" })).status).toBe(403);
      expect((await get(who, "/api/report-maker/saved")).status).toBe(403);
      expect((await get(who, "/api/report-maker/choices?source=orders&field=status")).status).toBe(403);
    }
    // Management has no field visits to report on.
    expect((await post("sarla", "/api/report-maker/run", { source: "visits" })).status).toBe(403);
  });
});

describe("a report run", () => {
  it("lists this month's invoices, each opening its record, with totals equal to the rows", async () => {
    const result = await run("naresh", { source: "invoices", range: "month", columns: ["number", "customer", "issued", "total", "net", "balance"] });
    expect(result.grouped).toBe(false);
    expect(result.count).toBe(3);
    expect(result.rows).toHaveLength(3);
    expect(result.totals.total).toBe(orders.reduce((sum, one) => sum + one.total, 0));
    expect(result.totals.total).toBe(result.rows.reduce((sum, row) => sum + Number(row.total), 0));
    expect(result.days).toEqual({ from: `${today.slice(0, 7)}-01`, to: today });
    for (const row of result.rows) {
      expect(row._link).toMatch(/^\/(invoices|books\/invoices)\/\d+$/);
      expect(row._links?.customer).toMatch(/^\/customers\/\d+$/);
    }
  });

  it("groups by customer: a row for each, by its own number, and the list behind each number", async () => {
    const result = await run("naresh", { source: "invoices", range: "month", groupBy: ["customer"], columns: ["total", "balance"] });
    expect(result.grouped).toBe(true);
    expect(result.rows).toHaveLength(2);
    const first = result.rows[0] as ReportResult["rows"][number];
    // The biggest first: the hospital's two invoices.
    expect(first.g0).toBe("Report General Hospital");
    expect(first.n).toBe(2);
    expect(first.s0).toBe(orders.filter((one) => one.customer === hospital).reduce((sum, one) => sum + one.total, 0));
    expect(first._links?.g0).toBe(`/customers/${hospital}`);
    expect(result.totals.n).toBe(3);
    // The number opens its list: the same rows, adding up to the same figure.
    const behind = await run("naresh", first._drill as ReportAsk);
    expect(behind.grouped).toBe(false);
    expect(behind.count).toBe(first.n);
    expect(behind.totals.total).toBe(first.s0);
  });

  it("keeps two customers of one name apart", async () => {
    // Two hospitals of one name, in two cities (the form refuses the same name in the same city).
    const added = await post("sarla", "/api/customers", { kind: "hospital", name: "Report Second Hospital", city: "Pasay", paymentTerms: "days", paymentDays: 30 });
    expect(added.status, await added.clone().text()).toBeLessThan(300);
    const twin = ((await added.json()) as { id: number }).id;
    await order(twin, 2);
    await db.execute(sql`update customer set name = 'Report General Hospital', city = 'Makati' where id = ${twin}`);
    const result = await run("naresh", { source: "invoices", range: "month", groupBy: ["customer"], columns: ["total"] });
    const same = result.rows.filter((row) => row.g0 === "Report General Hospital");
    expect(same).toHaveLength(2);
    expect(same.map((row) => row._links?.g0).sort()).toEqual([`/customers/${hospital}`, `/customers/${twin}`].sort());
  });

  it("compares with the days before and with last year", async () => {
    const result = await run("naresh", { source: "invoices", range: "month", compare: "period", groupBy: ["kind"], columns: ["total"] });
    expect(result.before).not.toBeNull();
    expect((result.before as { to: string }).to < `${today.slice(0, 7)}-01`).toBe(true);
    expect(result.columns.map((column) => column.label)).toEqual(["Kind of customer", "Invoices", "Total (with VAT)", "Before", "Change"]);
    // Nothing was sold before: every group's "before" is nothing.
    expect(result.totalsBefore).toEqual({ n: 0, s0: 0 });
    const year = await run("naresh", { source: "invoices", range: "month", compare: "year", groupBy: ["kind"], columns: ["total"] });
    expect(year.before?.from.slice(0, 4)).toBe(String(Number(today.slice(0, 4)) - 1));
    // A plain list says its "before" too: how many rows there were, and each sum.
    const list = await run("naresh", { source: "invoices", range: "month", compare: "period", columns: ["code", "total"] });
    expect(list.grouped).toBe(false);
    expect(list.totalsBefore).toEqual({ n: 0, total: 0 });
  });

  it("opens a purchase order and its supplier on their own pages", async () => {
    const made = (await run("naresh", { source: "purchases", range: "all" })).rows;
    expect(made.length).toBeGreaterThan(0);
    for (const row of made) {
      expect(row._link).toMatch(/^\/purchases\/\d+$/);
      expect(row._links?.supplier).toMatch(/^\/purchases\/vendors\/\d+$/);
    }
  });

  it("groups by the day, the month and by two things", async () => {
    const byDay = await run("naresh", { source: "invoices", range: "month", groupBy: ["issued@day"], columns: ["total"] });
    expect(byDay.rows).toHaveLength(1);
    expect(byDay.rows[0]?.n).toBe(4);
    const two = await run("naresh", { source: "lines", range: "month", groupBy: ["customer", "medicine"], columns: ["qty", "amount"] });
    expect(two.columns.map((column) => column.key).slice(0, 2)).toEqual(["g0", "g1"]);
    expect(two.totals.s0).toBe(20 + 10 + 5 + 2);
    expect(two.rows.every((row) => row._links?.g1 === `/medicines/${medicine.id}`)).toBe(true);
  });

  it("filters: words, a list of choices, an amount, a date, all of them or any of them", async () => {
    const drug = await run("naresh", { source: "invoices", range: "all", filters: [{ field: "kind", op: "in", value: ["drugstore"] }] });
    expect(drug.count).toBe(1);
    const named = await run("naresh", { source: "invoices", range: "all", filters: [{ field: "customer", op: "contains", value: "report general" }] });
    expect(named.count).toBe(3);
    // Money is typed in pesos.
    const smallest = Math.min(...orders.map((one) => one.total));
    const big = await run("naresh", { source: "invoices", range: "all", filters: [{ field: "total", op: "gt", value: String(smallest / 100) }] });
    expect(big.count).toBe(orders.filter((one) => one.total > smallest).length);
    const dated = await run("naresh", { source: "invoices", range: "all", filters: [{ field: "issued", op: "before", value: today }] });
    expect(dated.count).toBe(0);
    const any = await run("naresh", { source: "invoices", range: "all", match: "any", filters: [{ field: "kind", op: "in", value: ["drugstore"] }, { field: "customer", op: "is", value: "Report General Hospital" }] });
    expect(any.count).toBe(4);
    const all = await run("naresh", { source: "invoices", range: "all", match: "all", filters: [{ field: "kind", op: "in", value: ["drugstore"] }, { field: "customer", op: "is", value: "Report General Hospital" }] });
    expect(all.count).toBe(0);
  });

  it("refuses what it doesn't know, in words", async () => {
    expect((await post("naresh", "/api/report-maker/run", { source: "salaries" })).status).toBe(400);
    expect((await post("naresh", "/api/report-maker/run", { source: "invoices", columns: ["password"] })).status).toBe(400);
    expect((await post("naresh", "/api/report-maker/run", { source: "invoices", filters: [{ field: "total", op: "contains", value: "x" }] })).status).toBe(400);
    expect((await post("naresh", "/api/report-maker/run", { source: "invoices", filters: [{ field: "customer", op: "is", value: "x'; drop table customer; --" }] })).status).toBe(200);
    // The words typed are only ever a value: the customers are all still there.
    expect((await run("naresh", { source: "customers", range: "all", filters: [{ field: "customer", op: "starts", value: "Report" }] })).count).toBeGreaterThanOrEqual(2);
    expect((await post("naresh", "/api/report-maker/run", { source: "invoices", range: "custom", from: "2026-12-05", to: "2026-12-01" })).status).toBe(400);
  });

  it("tells the choices a field has now, with how many rows have each", async () => {
    const choices = await read<{ value: string; label: string; count: number }[]>("naresh", "/api/report-maker/choices?source=customers&field=kind");
    expect(choices.find((one) => one.value === "drugstore")?.count).toBeGreaterThanOrEqual(1);
    expect((await get("naresh", "/api/report-maker/choices?source=customers&field=customer")).status).toBe(400);
  });

  it("makes its file: Excel and CSV, every row", async () => {
    const csv = await post("naresh", "/api/report-maker/file", { ask: { source: "invoices", range: "month", columns: ["number", "customer", "total"] }, format: "csv", name: "Invoices of the month" });
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-disposition")).toContain(".csv");
    const text = await csv.text();
    expect(text.split("\n")[0]).toContain("Customer");
    expect(text).toContain("Report Drugstore");
    const xlsx = await post("naresh", "/api/report-maker/file", { ask: { source: "invoices", range: "month", groupBy: ["customer"], columns: ["total"] }, format: "xlsx", name: "By customer" });
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-disposition")).toContain(".xlsx");
    expect(new Uint8Array(await xlsx.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]));
  });
});

describe("a report kept", () => {
  const ask: ReportAsk = { source: "invoices", range: "month", groupBy: ["customer"], columns: ["total", "balance"] };
  let id = 0;

  it("is kept under a name, for its maker only until shared", async () => {
    const response = await post("naresh", "/api/report-maker/saved", { name: "Sales by customer", about: "For Monday", share: "me", ask });
    expect(response.status, await response.clone().text()).toBe(201);
    const made = (await response.json()) as SavedReport;
    id = made.id;
    expect(made).toMatchObject({ name: "Sales by customer", share: "me", mine: true, canChange: true, sourceLabel: "Invoices" });
    expect((await read<SavedReport[]>("naresh", "/api/report-maker/saved")).map((one) => one.id)).toContain(id);
    expect((await read<SavedReport[]>("sarla", "/api/report-maker/saved")).map((one) => one.id)).not.toContain(id);
    expect((await get("sarla", `/api/report-maker/saved/${id}`)).status).toBe(404);
  });

  it("needs a name and a report that runs", async () => {
    expect((await post("naresh", "/api/report-maker/saved", { name: " ", ask })).status).toBe(400);
    expect((await post("naresh", "/api/report-maker/saved", { name: "Bad", ask: { source: "nothing" } })).status).toBe(400);
  });

  it("is shared with the desks ticked, who open it but don't change it", async () => {
    expect((await post("naresh", `/api/report-maker/saved/${id}`, { name: "Sales by customer", share: "roles", roles: ["management"], ask })).status).toBe(200);
    const seen = await read<SavedReport>("sarla", `/api/report-maker/saved/${id}`);
    expect(seen).toMatchObject({ mine: false, canChange: false, by: "Naresh" });
    expect((await get("fiona", `/api/report-maker/saved/${id}`)).status).toBe(404);
    expect((await post("sarla", `/api/report-maker/saved/${id}`, { name: "Mine now", share: "everyone", ask })).status).toBe(403);
    expect((await post("sarla", `/api/report-maker/saved/${id}/remove`)).status).toBe(403);
    // Shared with everyone: Finance too.
    expect((await post("naresh", `/api/report-maker/saved/${id}`, { name: "Sales by customer", share: "everyone", ask })).status).toBe(200);
    expect((await get("fiona", `/api/report-maker/saved/${id}`)).status).toBe(200);
  });

  it("is never shared past what a desk may report on", async () => {
    const visits = (await (await post("naresh", "/api/report-maker/saved", { name: "Visits by person", share: "everyone", ask: { source: "visits", range: "month", groupBy: ["person"] } })).json()) as SavedReport;
    expect((await read<SavedReport[]>("sarla", "/api/report-maker/saved")).map((one) => one.id)).not.toContain(visits.id);
    expect((await get("sarla", `/api/report-maker/saved/${visits.id}`)).status).toBe(404);
  });

  it("is starred by each person for themself, and the star goes when the report is removed", async () => {
    expect((await post("naresh", "/api/report-maker/stars", { key: `saved:${id}`, on: true })).status).toBe(200);
    expect((await post("naresh", "/api/report-maker/stars", { key: "page:/sales-performance", on: true })).status).toBe(200);
    expect((await post("naresh", "/api/report-maker/stars", { key: "page:/sales-performance", on: true })).status).toBe(200);
    expect((await read<string[]>("naresh", "/api/report-maker/stars")).sort()).toEqual(["page:/sales-performance", `saved:${id}`].sort());
    expect(await read<string[]>("sarla", "/api/report-maker/stars")).toEqual([]);
    expect((await post("naresh", "/api/report-maker/stars", { key: "<script>", on: true })).status).toBe(400);
    expect((await post("naresh", "/api/report-maker/stars", { key: "page:/sales-performance", on: false })).status).toBe(200);
    // Removed: off every list, its star too; kept in the table (nothing is deleted).
    expect((await post("naresh", `/api/report-maker/saved/${id}/remove`)).status).toBe(200);
    expect((await read<SavedReport[]>("naresh", "/api/report-maker/saved")).map((one) => one.id)).not.toContain(id);
    expect(await read<string[]>("naresh", "/api/report-maker/stars")).toEqual([]);
    expect((await get("naresh", `/api/report-maker/saved/${id}`)).status).toBe(404);
  });
});

describe("the reports there were: a row carries the record it opens", () => {
  it("Customers: each row its customer, the days with and without VAT, the same totals as the report maker", async () => {
    const report = await read<Insight>("naresh", `/api/books/insights/customers?from=${today.slice(0, 7)}-01&to=${today}`);
    const row = report.rows.find((one) => one.customer === "Report Drugstore");
    expect(row?._link).toBe(`/customers/${drugstore}`);
    expect(report.columns.map((column) => column.key)).toContain("net");
    const made = await run("naresh", { source: "invoices", range: "month", columns: ["total", "net"] });
    expect(report.totals.period).toBe(made.totals.total);
    expect(report.totals.net).toBe(made.totals.net);
  });

  it("the Home's top customers, sellers and medicines each say whose bar it is", async () => {
    const home = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(home.customers.find((one) => one.name === "Report Drugstore")?.id).toBe(drugstore);
    // Two customers of one name are two bars.
    expect(home.customers.filter((one) => one.name === "Report General Hospital")).toHaveLength(2);
    expect(home.sellers[0]?.id).toBeGreaterThan(0);
    expect(home.medicines.find((one) => one.id === medicine.id)).toBeTruthy();
    // The Home's figure for a customer is the report's "without VAT" for the same days.
    const report = await read<Insight>("naresh", `/api/books/insights/customers?from=${today.slice(0, 7)}-01&to=${today}`);
    for (const one of home.customers) expect(report.rows.find((row) => row._link === `/customers/${one.id}`)?.net).toBe(one.amount);
  });

  it("Top medicines and stock: each row its medicine; a channel's row is the CEO's to open", async () => {
    const top = await read<Insight>("naresh", `/api/books/insights/top-medicines?from=${today.slice(0, 7)}-01&to=${today}`);
    expect(top.rows[0]?._link).toBe(`/medicines/${medicine.id}`);
    const stock = await read<Insight>("naresh", "/api/books/insights/stock-turnover");
    expect(stock.rows.every((row) => /^\/medicines\/\d+$/.test(String(row._link)))).toBe(true);
    const channels = await read<Insight>("naresh", "/api/books/insights/channels");
    expect(channels.rows.some((row) => /^\/my-team\?unit=\d+$/.test(String(row._link)))).toBe(true);
    const forManagement = await read<Insight>("sarla", "/api/books/insights/channels");
    expect(forManagement.rows.every((row) => row._link === null)).toBe(true);
  });
});

describe("the CEO Home's chain (PLAN 40): a number is the list it opens", () => {
  const from = `${today.slice(0, 7)}-01`;
  const placedBy = (seatId: number): ReportAsk => ({
    source: "orders",
    range: "custom",
    from,
    to: today,
    dateField: "placed",
    filters: [
      { field: "status", op: "not_in", value: ["draft", "cancelled"] },
      { field: "seat", op: "id", value: String(seatId) },
    ],
  });

  it("each seat's orders placed and their value are the orders its line opens, and the seats add up to the company", async () => {
    const board = await read<TeamBoard>("naresh", `/api/team/board?from=${from}&to=${today}`);
    expect(board.totals.placed).toBeGreaterThanOrEqual(3);
    const selling = board.seats.filter((seat) => seat.placed > 0);
    let all = 0;
    for (const seat of selling) {
      const list = await run("naresh", placedBy(seat.seatId));
      expect(list.count, seat.title).toBe(seat.placed);
      expect(list.totals.total, seat.title).toBe(seat.placedValue);
      all += list.count;
      // Opened by customer, as a MedRep's line shows it: the customers' orders add up to the seat's.
      const byCustomer = await run("naresh", { ...placedBy(seat.seatId), groupBy: ["customer", "city"], columns: ["total"] });
      expect(byCustomer.totals.n).toBe(seat.placed);
      expect(byCustomer.rows.reduce((sum, row) => sum + Number(row.n), 0)).toBe(seat.placed);
      expect(byCustomer.rows.every((row) => /^\/customers\/\d+$/.test(String(row._links?.g0)))).toBe(true);
    }
    expect(all).toBe(board.totals.placed);
    expect(board.seats.reduce((sum, seat) => sum + seat.placed, 0)).toBe(board.totals.placed);
  });

  it("the kinds of customer add up to the orders placed, and each kind opens its own orders", async () => {
    const board = await read<TeamBoard>("naresh", `/api/team/board?from=${from}&to=${today}`);
    expect(board.byKind.reduce((sum, kind) => sum + kind.orders, 0)).toBe(board.totals.placed);
    for (const kind of board.byKind.filter((one) => one.orders > 0)) {
      const { filters = [] } = placedBy(0);
      const list = await run("naresh", { ...placedBy(0), filters: [filters[0] as NonNullable<ReportAsk["filters"]>[number], { field: "kind", op: "in", value: [kind.kind] }] });
      expect(list.count, kind.kind).toBe(kind.orders);
      expect(list.totals.total, kind.kind).toBe(kind.value);
    }
  });

  it("a seat is said with who holds it, and the board's top medicines and the warehouses carry what they open", async () => {
    const bySeat = await run("naresh", { source: "orders", range: "month", dateField: "placed", groupBy: ["seat"], columns: ["total"] });
    expect(bySeat.rows.length).toBeGreaterThan(0);
    expect(bySeat.rows.every((row) => String(row.g0).includes(" · ") || row.g0 === "—")).toBe(true);
    const board = await read<TeamBoard>("naresh", `/api/team/board?from=${from}&to=${today}`);
    expect(board.topMedicines.find((one) => one.id === medicine.id)).toBeTruthy();
    const home = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(home.stock.length).toBeGreaterThan(0);
    expect(home.stock.every((one) => Number(one.id) > 0)).toBe(true);
    // The most stock first, each warehouse once.
    expect(home.stock.map((one) => one.value)).toEqual([...home.stock.map((one) => one.value)].sort((a, b) => b - a));
    expect(new Set(home.stock.map((one) => one.id)).size).toBe(home.stock.length);
  });

  // The walk of 7 Dec ("check the order flow, I don't think it is wired all the way"): one order
  // followed from the seller to the top, and every count on the way against the list it opens.
  it("an order just placed rises on its seller's line and the company's, waits in Management's own list, and leaves the count when it is sent back", async () => {
    const boardNow = () => read<TeamBoard>("naresh", `/api/team/board?from=${from}&to=${today}`);
    const before = await boardNow();
    const response = await post("ryan", "/api/orders", { customerId: hospital, items: [{ medicineId: medicine.id, qty: 2, priceKind: "hospital" }] });
    expect(response.status, await response.clone().text()).toBeLessThan(300);
    const { id } = (await response.json()) as { id: number };
    const detail = await read<OrderDetail>("ryan", `/api/orders/${id}`);

    const placed = await boardNow();
    expect(placed.totals.placed).toBe(before.totals.placed + 1);
    expect(placed.totals.placedValue).toBe(before.totals.placedValue + detail.order.total);
    // On one seat only, its seller's: one more order, by its value; and that seat's list has it.
    const was = new Map(before.seats.map((seat) => [seat.seatId, seat]));
    const moved = placed.seats.filter((seat) => seat.placed !== (was.get(seat.seatId)?.placed ?? 0));
    expect(moved.length).toBe(1);
    const seat = moved[0] as TeamBoard["seats"][number];
    expect(seat.placed).toBe((was.get(seat.seatId)?.placed ?? 0) + 1);
    expect(seat.placedValue).toBe((was.get(seat.seatId)?.placedValue ?? 0) + detail.order.total);
    const own = await run("naresh", { ...placedBy(seat.seatId), columns: ["code", "status", "total"] });
    expect(own.count).toBe(seat.placed);
    const line = own.rows.find((row) => row.code === detail.order.code);
    // The step in the house's words, the same as on the order's own page.
    expect(line?.status).toBe(STATUS_LABEL.pending_approval);
    expect(placed.byKind.reduce((sum, kind) => sum + kind.orders, 0)).toBe(placed.totals.placed);
    // The ring's "At Management" is the list its count opens.
    expect(placed.stagesNow.management).toBe(before.stagesNow.management + 1);
    const waiting = await run("naresh", { source: "orders", range: "all", filters: [{ field: "status", op: "in", value: ["pending_approval"] }], columns: ["code"] });
    expect(waiting.count).toBe(placed.stagesNow.management);
    expect(waiting.rows.some((row) => row.code === detail.order.code)).toBe(true);

    // Sent back to its seller: no longer an order placed, and counted and listed as Sent back.
    expect((await post("sarla", `/api/orders/${id}/send_back`, { reason: "The price is to be checked again." })).status).toBe(200);
    const back = await boardNow();
    expect(back.totals.placed).toBe(before.totals.placed);
    expect(back.totals.placedValue).toBe(before.totals.placedValue);
    expect(back.stagesNow.management).toBe(before.stagesNow.management);
    expect(back.stagesNow.sentBack).toBe(before.stagesNow.sentBack + 1);
    const sentBack = await run("naresh", { source: "orders", range: "all", filters: [{ field: "sentBack", op: "yes" }], columns: ["code"] });
    expect(sentBack.count).toBe(back.stagesNow.sentBack);
    expect(sentBack.rows.some((row) => row.code === detail.order.code)).toBe(true);

    // The Person report counts as the chain does: the sent-back order is in its list, said apart,
    // and not in Orders or Total.
    const person = back.seats.find((one) => one.seatId === seat.seatId)?.person;
    const report = await read<PersonReport>("naresh", `/api/reports/person?person=${person?.id}&from=${from}&to=${today}&parts=orders`);
    const part = report.sections.find((one) => one.key === "orders");
    const total = (label: string) => part?.totals.find((one) => one.label === label)?.value;
    const row = part?.rows.find((cells) => cells[1] === detail.order.code);
    expect(row?.[3]).toBe("Sent back");
    const counted = (part?.rows ?? []).filter((cells) => !["Draft", "Sent back", "Cancelled"].includes(String(cells[3])));
    expect(total("Orders")).toBe(counted.length);
    expect(total("Total")).toBe(counted.reduce((sum, cells) => sum + Number(cells[4]), 0));
    expect(Number(total("Sent back or still a draft"))).toBeGreaterThanOrEqual(1);
    expect((total("Orders") ?? 0) + (total("Sent back or still a draft") ?? 0) + (total("Cancelled") ?? 0)).toBe(part?.rows.length);
  });

  it("Home's waited-over-2-days tile and its other tiles open lists that run, the stuck ones as many as it says", async () => {
    const home = await read<CeoHome>("naresh", "/api/ceo/home");
    const stuck = await run("naresh", {
      source: "orders",
      range: "all",
      filters: [
        { field: "status", op: "in", value: ["pending_approval", "finance_check", "ready_for_invoice"] },
        { field: "stuck", op: "yes" },
      ],
    });
    expect(stuck.count).toBe(home.orders.stuck);
    for (const alert of home.alerts.filter((one) => one.href.startsWith("/reports/new?"))) {
      const ask = JSON.parse(new URL(alert.href, "http://x").searchParams.get("a") as string) as ReportAsk;
      const list = await run("naresh", ask);
      expect(alert.text.startsWith(`${list.count} `), alert.text).toBe(true);
    }
    // A Division far behind opens its own team page, never one page for all.
    for (const alert of home.alerts.filter((one) => one.kind === "channel")) expect(alert.href).toMatch(/^\/my-team\?unit=\d+$/);
  });

  it("each warehouse on Home holds the pieces its stock page shows: what can be sold, the expired apart", async () => {
    const home = await read<CompanyGlance>("naresh", "/api/ceo/company");
    const shelf = await read<InventoryList>("irene", "/api/inventory");
    for (const one of home.stock) {
      const id = Number(one.id);
      expect(one.pieces, one.name).toBe(shelf.medicines.reduce((sum, row) => sum + (row.stock[id] ?? 0), 0));
      expect(one.expired ?? 0, one.name).toBe(shelf.medicines.reduce((sum, row) => sum + (row.expiredAt[id] ?? 0), 0));
    }
    expect(home.stock.reduce((sum, one) => sum + one.pieces, 0)).toBe(shelf.medicines.reduce((sum, row) => sum + row.total, 0));
  });
});

/** The first row of a raw query, whichever driver ran it. */
const firstRow = (result: unknown) => ((result as { rows?: unknown[] }).rows ?? (result as unknown[]))[0];

describe("each app's own reports and Look it up (PLAN 46)", () => {
  /** Packs one of the orders, so its batches are known. */
  let packed = 0;
  beforeAll(async () => {
    const first = orders[0] as { id: number };
    expect((await post("fiona", `/api/finance/orders/${first.id}/invoice`)).status).toBeLessThan(300);
    const pack = await post("marco", `/api/dispatch/orders/${first.id}/pack`, {});
    expect(pack.status, await pack.clone().text()).toBe(200);
    packed = first.id;
  });

  it("finds a medicine, a customer and a person by a few letters, each with its own number", async () => {
    const name = firstRow(await db.execute(sql`select name from medicine where id = ${medicine.id}`)) as { name: string };
    const hits = await read<{ kind: string; id: number; label: string }[]>("naresh", `/api/report-maker/find?q=${encodeURIComponent(name.name.slice(0, 5))}`);
    expect(hits.some((hit) => hit.kind === "medicine" && hit.id === medicine.id)).toBe(true);
    const customers = await read<{ kind: string; id: number }[]>("naresh", "/api/report-maker/find?q=Report%20General");
    expect(customers.some((hit) => hit.kind === "customer" && hit.id === hospital)).toBe(true);
    const people = await read<{ kind: string; label: string }[]>("naresh", "/api/report-maker/find?q=ryan");
    expect(people.some((hit) => hit.kind === "person" && /ryan/i.test(hit.label))).toBe(true);
    // HR finds people, never a medicine or a customer.
    const hr = await read<{ kind: string }[]>("helen", "/api/report-maker/find?q=re");
    expect(hr.every((hit) => hit.kind === "person")).toBe(true);
  });

  it("finds a doctor by the PRC number and a town, and each sells only its own lines", async () => {
    const made = await post("sarla", "/api/customers", { kind: "doctor", name: "Dr. Report Lookup", city: "Pasay", licenceNo: "PRC-7719001", phone: "0917 771 9001" });
    expect(made.status, await made.clone().text()).toBeLessThan(300);
    const doctor = ((await made.json()) as { id: number }).id;
    const order = orders[1] as { id: number };
    await db.execute(sql`update sales_order set doctor_id = ${doctor} where id = ${order.id}`);
    const hits = await read<{ kind: string; id: number; label: string; sub: string }[]>("naresh", "/api/report-maker/find?q=7719001");
    const found = hits.find((hit) => hit.kind === "doctor" && hit.id === doctor);
    expect(found?.sub).toMatch(/^PRC 7719001/);
    // A doctor is never offered as a plain customer too.
    expect(hits.some((hit) => hit.kind === "customer" && hit.id === doctor)).toBe(false);
    const status = { field: "status", op: "not_in", value: ["draft", "cancelled"] };
    const byDoctor = await run("naresh", { source: "lines", range: "all", columns: ["qty"], filters: [status, { field: "doctor", op: "id", value: String(doctor) }] });
    const onIt = firstRow(await db.execute(sql`select coalesce(sum(oi.qty), 0)::int as qty from order_item oi join sales_order o on o.id = oi.order_id
      where o.doctor_id = ${doctor} and o.status not in ('draft', 'cancelled')`)) as { qty: number };
    expect(byDoctor.totals.qty).toBe(Number(onIt.qty));
    // The town: every line sold to customers written in it, and nothing else.
    const towns = await read<{ kind: string; label: string }[]>("naresh", "/api/report-maker/find?q=pasa");
    expect(towns.some((hit) => hit.kind === "town" && hit.label === "Pasay")).toBe(true);
    const inTown = await run("naresh", { source: "lines", range: "all", columns: ["qty"], filters: [status, { field: "city", op: "is", value: "Pasay" }] });
    const there = firstRow(await db.execute(sql`select coalesce(sum(oi.qty), 0)::int as qty from order_item oi join sales_order o on o.id = oi.order_id
      join customer c on c.id = o.customer_id where lower(trim(c.city)) = 'pasay' and o.status not in ('draft', 'cancelled')`)) as { qty: number };
    expect(inTown.totals.qty).toBe(Number(there.qty));
    expect(Number(there.qty)).toBeGreaterThan(0);
  });

  it("sells a medicine to whom, by whom, from which batch and its expiry: groups of four that add up to the lines", async () => {
    const filters = [{ field: "kept", op: "yes" }, { field: "status", op: "not_in", value: ["cancelled"] }, { field: "medicine", op: "id", value: String(medicine.id) }];
    const lines = await run("naresh", { source: "soldBatches", range: "all", filters, columns: ["medicine", "batch", "expires", "customer", "seller", "qty", "amount"] });
    const picked = await db.execute(sql`select coalesce(sum(qty), 0)::int as qty from order_pick where order_id = ${packed} and active`);
    expect(lines.totals.qty).toBe(Number((firstRow(picked) as { qty: number }).qty));
    expect(lines.totals.qty).toBe(20);
    const grouped = await run("naresh", { source: "soldBatches", range: "all", filters, groupBy: ["seller", "customer", "batch", "expires@day"], columns: ["qty", "amount"] });
    expect(grouped.columns.slice(0, 4).map((column) => column.key)).toEqual(["g0", "g1", "g2", "g3"]);
    expect(grouped.rows.reduce((sum, row) => sum + Number(row.s0), 0)).toBe(lines.totals.qty);
    expect(grouped.rows[0]?.g1).toBe("Report General Hospital");
    // A group's own list has exactly its pieces.
    const drill = grouped.rows[0]?._drill as ReportAsk;
    expect((await run("naresh", drill)).totals.qty).toBe(Number(grouped.rows[0]?.s0));
    // The same, from the lines sold (not yet packed too): every piece of it on an order sent in.
    const onOrders = await db.execute(sql`select coalesce(sum(oi.qty), 0)::int as qty from order_item oi join sales_order o on o.id = oi.order_id
      where oi.medicine_id = ${medicine.id} and o.status not in ('draft', 'cancelled')`);
    const sold = await run("naresh", { source: "lines", range: "all", groupBy: ["seller", "customer"], columns: ["qty"], filters: [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }, { field: "medicine", op: "id", value: String(medicine.id) }] });
    expect(sold.totals.s0).toBe(Number((firstRow(onOrders) as { qty: number }).qty));
    expect(sold.rows.reduce((sum, row) => sum + Number(row.s0), 0)).toBe(sold.totals.s0);
  });

  it("the shelf, the moves, the deliveries and the people each add up to their own tables", async () => {
    const shelf = await run("irene", { source: "shelf", range: "all", filters: [{ field: "qty", op: "gt", value: "0" }], groupBy: ["warehouse"], columns: ["qty"] });
    const stock = await db.execute(sql`select coalesce(sum(qty), 0)::bigint as qty from stock where qty > 0`);
    expect(shelf.totals.s0).toBe(Number((firstRow(stock) as { qty: number }).qty));
    const moves = await run("marco", { source: "moves", range: "all", groupBy: ["kind"], columns: ["qtyIn", "qtyOut"], filters: [{ field: "kind", op: "in", value: ["deliver"] }] });
    expect(moves.totals.s1).toBe(20);
    const sent = await run("marco", { source: "deliveries", range: "all", columns: ["code", "packed"], filters: [{ field: "packed", op: "not_empty" }] });
    expect(sent.count).toBe(1);
    const people = await run("helen", { source: "people", range: "all", filters: [], groupBy: ["status"], columns: [] });
    const employees = await db.execute(sql`select count(*)::int as n from employee`);
    expect(people.totals.n).toBe(Number((firstRow(employees) as { n: number }).n));
  });
});
