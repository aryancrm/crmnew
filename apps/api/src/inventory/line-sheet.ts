// Lines from Excel (16 Dec, Aryan: "a template to download in Excel, fill the medicines in it, upload
// it, and all the medicines fill in by themselves; put this template download and upload in many
// places"). One sheet per kind of form:
//
// - purchase: a purchase order's lines (medicine or any item, pieces, price a piece, tax);
// - count: an adjustment, every batch now in one warehouse with what the CRM has, the counted
//   pieces typed beside it;
// - transfer: the batches in one warehouse, the pieces to move typed beside them.
//
// Reading never saves: the lines come back to the form, where they are seen, changed and saved as
// if typed. A medicine is found by its SKU, else by its exact name (never a "close" name: a line
// whose name is not on the list says so, and the form offers the medicines it could be).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { csvRows } from "../hr/sheets";
import { type Cell, type Sheet, workbook } from "../reports/xlsx";
import { readXlsxBytes } from "../reports/xlsx-read";
import type { Me, Role } from "../types";
import { todayManila } from "./rules";

export type LineSheetKind = "purchase" | "count" | "transfer";
export type SheetLine = {
  /** Its row in the file, to find it there. */
  row: number;
  medicineId: number | null;
  /** The medicine's name when found, else what the row says (an item that is no medicine). */
  name: string;
  batchId: number | null;
  qty: number | null;
  rate: number | null;
  taxPct: number | null;
  problem: string | null;
};

const ROLES: Record<LineSheetKind, readonly Role[]> = {
  purchase: ["inventory", "admin"],
  count: ["inventory", "dispatch", "admin"],
  transfer: ["inventory", "dispatch", "admin"],
};
/** The words each is allowed by (src/access/catalogue.ts). */
const WORDS: Record<LineSheetKind, { get: string; read: string }> = {
  purchase: { get: "download the purchase order template", read: "fill a purchase order from a sheet" },
  count: { get: "download the stock sheet", read: "fill a count or transfer from a sheet" },
  transfer: { get: "download the stock sheet", read: "fill a count or transfer from a sheet" },
};
const MAX_ROWS = 500;
const MAX_BYTES = 5 * 1024 * 1024;

type Column = { key: "sku" | "name" | "batch" | "expiry" | "system" | "qty" | "rate" | "tax"; label: string; aliases: string[]; note: string };
const COLUMNS: Record<LineSheetKind, Column[]> = {
  purchase: [
    { key: "sku", label: "SKU", aliases: ["code", "item code"], note: "The medicine's SKU (GM-…), from the Medicines sheet. Finds the medicine even if the name is typed differently." },
    { key: "name", label: "Medicine or item", aliases: ["medicine", "item", "name", "item name", "product"], note: "Its name as on the Medicines sheet; anything else (packaging, a styro box) is bought as an item, no stock comes in for it." },
    { key: "qty", label: "Pieces", aliases: ["qty", "quantity", "pcs"], note: "How many pieces (tablets, vials), a whole number." },
    { key: "rate", label: "Price a piece", aliases: ["rate", "price", "unit price", "cost"], note: "In the vendor's money, for one piece. Left empty: the last price paid fills in." },
    { key: "tax", label: "Tax", aliases: ["tax %", "vat", "tax rate"], note: "No tax, 5% or 12%. Left empty: no tax." },
  ],
  count: [
    { key: "sku", label: "SKU", aliases: ["code"], note: "Shown: the medicine's SKU." },
    { key: "name", label: "Medicine", aliases: ["name", "item"], note: "Shown: the medicine." },
    { key: "batch", label: "Batch", aliases: ["batch no", "lot"], note: "The batch number on the box." },
    { key: "expiry", label: "Expires", aliases: ["expiry"], note: "Shown only." },
    { key: "system", label: "In the CRM", aliases: ["system", "on the shelf"], note: "Shown only: what the CRM has now." },
    { key: "qty", label: "Counted", aliases: ["count", "qty", "pieces"], note: "The pieces counted on the shelf. Left empty: that batch is not changed." },
  ],
  transfer: [
    { key: "sku", label: "SKU", aliases: ["code"], note: "Shown: the medicine's SKU." },
    { key: "name", label: "Medicine", aliases: ["name", "item"], note: "Shown: the medicine." },
    { key: "batch", label: "Batch", aliases: ["batch no", "lot"], note: "The batch number on the box." },
    { key: "expiry", label: "Expires", aliases: ["expiry"], note: "Shown only." },
    { key: "system", label: "In the CRM", aliases: ["system", "on the shelf"], note: "Shown only: what is there now." },
    { key: "qty", label: "Pieces to move", aliases: ["move", "qty", "pieces"], note: "How many to move. Left empty: that batch stays." },
  ],
};
const TITLE: Record<LineSheetKind, string> = { purchase: "Purchase order lines", count: "Stock count", transfer: "Transfer" };

const kindOf = (text: string): LineSheetKind => {
  if (text === "purchase" || text === "count" || text === "transfer") return text;
  throw new Refusal(404, "not_found", "No such sheet.");
};
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

type Medicine = { id: number; name: string; sku: string | null };
const medicines = (db: Database) =>
  rows<Medicine>(db, sql`select id::int, name, sku from medicine where active order by name`);
type Shelf = { batchId: number; medicineId: number; name: string; sku: string | null; batchNo: string; expiresOn: string; qty: number };
const shelf = (db: Database, warehouseId: number) =>
  rows<Shelf>(
    db,
    sql`select b.id::int as "batchId", m.id::int as "medicineId", m.name, m.sku, b.batch_no as "batchNo", b.expires_on::text as "expiresOn", s.qty::int as qty
      from stock s join batch b on b.id = s.batch_id join medicine m on m.id = b.medicine_id
      where s.warehouse_id = ${warehouseId} and s.qty > 0 order by m.name, b.expires_on`,
  );

/** The template: the headings, how to fill each, and (for a count or a transfer) the warehouse's
 *  batches already in it; for a purchase, the medicines with their SKUs on a sheet of their own. */
export async function lineSheetTemplate(db: Database, me: Me, key: string, warehouseId: number | null) {
  const kind = kindOf(key);
  allow(me, ROLES[kind], WORDS[kind].get);
  const columns = COLUMNS[kind];
  const head: Cell[] = columns.map((column) => ({ v: column.label, s: "head" }));
  let body: Cell[][] = [];
  const sheets: Sheet[] = [];
  if (kind === "purchase") {
    const list = await medicines(db);
    sheets.push({ name: "Medicines", rows: [[{ v: "SKU", s: "head" }, { v: "Medicine", s: "head" }] as Cell[], ...list.map((one): Cell[] => [one.sku ?? "", one.name])], widths: [16, 60] });
  } else {
    if (!warehouseId) throw new Refusal(400, "invalid", "Pick the warehouse first.", "warehouseId");
    body = (await shelf(db, warehouseId)).map((one) => [one.sku ?? "", one.name, one.batchNo, one.expiresOn, { v: one.qty, s: "int" }, ""]);
  }
  const notes: Cell[][] = [
    [{ v: `${TITLE[kind]}: how to fill it`, s: "title" }],
    ["Fill the first sheet, save, and upload it on the same form. Nothing is saved until you press Save there."],
    [""],
    [{ v: "Column", s: "head" }, { v: "How", s: "head" }],
    ...columns.map((column) => [column.label, column.note]),
  ];
  const bytes = workbook([
    { name: TITLE[kind], rows: [head, ...body], widths: columns.map((column) => (column.key === "name" ? 50 : Math.max(12, column.label.length + 4))) },
    ...sheets,
    { name: "How to fill it", rows: notes, widths: [20, 100] },
  ]);
  return { name: `${kind}-template-${todayManila()}.xlsx`, bytes };
}

const numberOf = (text: string) => {
  const clean = text.replace(/[,₱\s]/g, "").replace(/^php/i, "");
  if (!clean) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : Number.NaN;
};
const taxOf = (text: string): number | null => {
  const clean = plain(text);
  if (!clean || clean === "no tax" || clean === "none" || clean === "0" || clean === "0%") return null;
  const value = Number(clean.replace("%", "").trim());
  return Number.isFinite(value) ? value : Number.NaN;
};

/** The uploaded file read into lines for the form; never kept, nothing saved. */
export async function readLineSheet(db: Database, me: Me, key: string, file: { name: string; bytes: Uint8Array } | null, warehouseId: number | null): Promise<{ lines: SheetLine[] }> {
  const kind = kindOf(key);
  allow(me, ROLES[kind], WORDS[kind].read);
  if (!file) throw new Refusal(400, "invalid", "Choose the file (.xlsx or .csv).", "file");
  if (file.bytes.byteLength > MAX_BYTES) throw new Refusal(400, "invalid", "That file is over 5 MB.", "file");
  let table: { number: number; cells: string[] }[];
  if (/\.csv$/i.test(file.name)) table = csvRows(new TextDecoder().decode(file.bytes)).map((cells, at) => ({ number: at + 1, cells }));
  else {
    try {
      const found = readXlsxBytes(file.bytes);
      table = found.find((one) => !one.hidden && one.rows.some((row) => row.cells.some((cell) => cell.trim())))?.rows ?? [];
    } catch {
      throw new Refusal(400, "invalid", "That isn't an Excel file (.xlsx) or a .csv.", "file");
    }
  }
  const filled = table.filter((row) => row.cells.some((cell) => cell?.trim()));
  const [headRow, ...body] = filled;
  if (!headRow) throw new Refusal(400, "invalid", "The file is empty.", "file");
  if (body.length > MAX_ROWS) throw new Refusal(400, "invalid", `Up to ${MAX_ROWS} lines at a time: split the file.`, "file");
  const heads = headRow.cells.map((cell) => plain(cell ?? ""));
  const at: Partial<Record<Column["key"], number>> = {};
  for (const column of COLUMNS[kind]) {
    const names = [column.label, ...column.aliases].map(plain);
    const found = heads.findIndex((head) => names.includes(head));
    if (found >= 0) at[column.key] = found;
  }
  if (at.name === undefined && at.sku === undefined)
    throw new Refusal(400, "invalid", `The first row needs the headings: a "SKU" or a "${COLUMNS[kind][1]?.label}" column. Download the template to see them.`, "file");
  if (at.qty === undefined) throw new Refusal(400, "invalid", `The first row needs a "${COLUMNS[kind].find((one) => one.key === "qty")?.label}" column.`, "file");
  const cell = (row: string[], which: Column["key"]) => (at[which] === undefined ? "" : (row[at[which] as number] ?? "").trim());

  const list = await medicines(db);
  const bySku = new Map(list.filter((one) => one.sku).map((one) => [plain(one.sku ?? ""), one]));
  const byName = new Map(list.map((one) => [plain(one.name), one]));
  const batches = kind === "purchase" ? [] : await shelf(db, warehouseId ?? 0);
  if (kind !== "purchase" && !warehouseId) throw new Refusal(400, "invalid", "Pick the warehouse first.", "warehouseId");

  const lines: SheetLine[] = [];
  for (const { number, cells } of body) {
    const sku = cell(cells, "sku");
    const name = cell(cells, "name");
    const qtyText = cell(cells, "qty");
    // A count or transfer row left empty is a batch not touched.
    if (kind !== "purchase" && !qtyText) continue;
    const found = (sku && bySku.get(plain(sku))) || (name && byName.get(plain(name))) || null;
    const problems: string[] = [];
    if (sku && !bySku.get(plain(sku))) problems.push(`No medicine has the SKU “${sku}”.`);
    const qty = numberOf(qtyText);
    if (qty === null || Number.isNaN(qty) || !Number.isInteger(qty) || qty < 0) problems.push("Pieces: a whole number.");
    const line: SheetLine = { row: number, medicineId: found?.id ?? null, name: found?.name ?? name, batchId: null, qty: qty !== null && Number.isInteger(qty) ? qty : null, rate: null, taxPct: null, problem: null };
    if (kind === "purchase") {
      if (!found && !name) problems.push("No medicine or item named.");
      const rate = numberOf(cell(cells, "rate"));
      if (rate !== null && (Number.isNaN(rate) || rate < 0)) problems.push("Price a piece: a number.");
      else line.rate = rate;
      const tax = taxOf(cell(cells, "tax"));
      if (tax !== null && (Number.isNaN(tax) || ![5, 12].includes(tax))) problems.push("Tax: No tax, 5% or 12%.");
      else line.taxPct = tax;
      if (qty === 0) problems.push("Pieces: at least one.");
    } else {
      if (!found) problems.push(name || sku ? `“${name || sku}” is not a medicine on the list.` : "No medicine named.");
      const batchNo = cell(cells, "batch");
      const batch = batches.find((one) => one.medicineId === found?.id && plain(one.batchNo) === plain(batchNo));
      if (found && !batch) problems.push(batchNo ? `Batch “${batchNo}” of it is not in this warehouse.` : "Name the batch.");
      line.batchId = batch?.batchId ?? null;
      if (kind === "transfer" && batch && qty !== null && qty > batch.qty) problems.push(`Only ${batch.qty} there.`);
      if (kind === "transfer" && qty === 0) problems.push("Pieces to move: at least one.");
    }
    line.problem = problems.length ? problems.join(" ") : null;
    lines.push(line);
  }
  if (!lines.length) throw new Refusal(400, "invalid", "No line filled in the file.", "file");
  return { lines };
}
