import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { readXlsxBytes } from "../reports/xlsx-read";
import { seedDemo } from "../seed";
import type { BatchDetail, SheetLine } from "../types";
import { seedFixture } from "./fixture";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "irene", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const upload = (who: string, kind: string, name: string, text: string, warehouseId?: number) => {
  const form = new FormData();
  form.append("file", new File([text], name, { type: "text/csv" }));
  if (warehouseId) form.append("warehouseId", String(warehouseId));
  return app.request(`/api/inventory/sheets/${kind}/read`, { method: "POST", headers: { cookie: cookies[who] as string }, body: form });
};

describe("lines from Excel", () => {
  it("gives a purchase order template with the medicines and their SKUs", async () => {
    const response = await get("irene", "/api/inventory/sheets/purchase/template.xlsx");
    expect(response.status).toBe(200);
    const sheets = readXlsxBytes(new Uint8Array(await response.arrayBuffer()));
    expect(sheets.map((one) => one.name)).toEqual(["Purchase order lines", "Medicines", "How to fill it"]);
    expect(sheets[0]?.rows[0]?.cells).toEqual(["SKU", "Medicine or item", "Pieces", "Price a piece", "Tax"]);
    expect((sheets[1]?.rows.length ?? 0) > 1).toBe(true);
  });

  it("reads a filled file into lines: by SKU, by exact name, an item, and what is wrong", async () => {
    const [one, two] = await rows<{ name: string; sku: string }>(db, sql`select name, sku from medicine where sku is not null and active order by id limit 2`);
    const csv = [
      "SKU,Medicine or item,Pieces,Price a piece,Tax",
      `${one?.sku},,10,5.50,12%`,
      `,${two?.name},4,,No tax`,
      ",Styro box,2,100,",
      "GM-NOPE,,3,1,",
      ",Something,abc,,7%",
    ].join("\n");
    const response = await upload("irene", "purchase", "lines.csv", csv);
    expect(response.status).toBe(200);
    const { lines } = (await response.json()) as { lines: SheetLine[] };
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatchObject({ row: 2, name: one?.name, qty: 10, rate: 5.5, taxPct: 12, problem: null });
    expect(lines[0]?.medicineId).toBeGreaterThan(0);
    expect(lines[1]).toMatchObject({ name: two?.name, qty: 4, rate: null, taxPct: null, problem: null });
    // Not a medicine: bought as an item.
    expect(lines[2]).toMatchObject({ medicineId: null, name: "Styro box", qty: 2, rate: 100, problem: null });
    expect(lines[3]?.problem).toContain("No medicine has the SKU");
    expect(lines[4]?.problem).toContain("Pieces: a whole number.");
    expect(lines[4]?.problem).toContain("Tax: No tax, 5% or 12%.");
  });

  it("gives a count sheet with the warehouse's batches and reads the counted pieces back", async () => {
    const [main] = await rows<{ id: number }>(db, sql`select id::int as id from warehouse where code = 'MAIN'`);
    const response = await get("irene", `/api/inventory/sheets/count/template.xlsx?warehouseId=${main?.id}`);
    expect(response.status).toBe(200);
    const [sheet] = readXlsxBytes(new Uint8Array(await response.arrayBuffer()));
    const [head, first, second] = sheet?.rows ?? [];
    expect(head?.cells).toEqual(["SKU", "Medicine", "Batch", "Expires", "In the CRM", "Counted"]);
    // The first batch counted, the second left empty (not touched).
    const csv = [head?.cells.join(","), [...(first?.cells.slice(0, 5) ?? []), "7"].join(","), (second?.cells.slice(0, 5) ?? []).join(",")].join("\n");
    const read = await upload("irene", "count", "count.csv", csv, main?.id);
    const { lines } = (await read.json()) as { lines: SheetLine[] };
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ qty: 7, problem: null });
    expect(lines[0]?.batchId).toBeGreaterThan(0);
  });

  it("is not a MedRep's", async () => {
    expect((await get("ryan", "/api/inventory/sheets/purchase/template.xlsx")).status).toBe(403);
    expect((await upload("ryan", "count", "x.csv", "SKU,Counted\nA,1")).status).toBe(403);
  });
});

describe("one batch, all of it", () => {
  it("says how it came, where it is, and its cost to those who see costs", async () => {
    const [batch] = await rows<{ id: number }>(db, sql`select b.id::int as id from batch b join stock s on s.batch_id = b.id where s.qty > 0 order by b.id limit 1`);
    const response = await get("irene", `/api/inventory/batches/${batch?.id}`);
    expect(response.status).toBe(200);
    const data = (await response.json()) as BatchDetail;
    expect(data.batchNo).toBeTruthy();
    expect(data.now.length).toBeGreaterThan(0);
    expect(data.came?.qty).toBeGreaterThan(0);
    expect(data.cost).not.toBeNull();
    expect(data.cost?.batchTotal).toBe((data.cost?.perPiece ?? 0) * (data.came?.qty ?? 0));
    // Dispatch sees the batch, not what it cost.
    const dispatch = (await (await get("marco", `/api/inventory/batches/${batch?.id}`)).json()) as BatchDetail;
    expect(dispatch.cost).toBeNull();
  });

  it("keeps who adds a new medicine", async () => {
    const response = await app.request("/api/inventory/medicines", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookies.irene as string },
      body: JSON.stringify({ name: "Sheettest Medicine", strength: "5 mg", rx: true, vat: "exempt", reorderLevel: 0, packSize: 1 }),
    });
    expect(response.status).toBe(200);
    const { id } = (await response.json()) as { id: number };
    const [found] = await rows<{ by: string }>(db, sql`select p.name as by from medicine m join person p on p.id = m.created_by where m.id = ${id}`);
    expect(found?.by).toBeTruthy();
  });
});
