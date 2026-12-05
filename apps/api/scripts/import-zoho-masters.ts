// Imports standalone Zoho masters (Chart_of_Accounts.csv, Vendors.csv, Item.csv, Contacts*/):
// merges Chart of Accounts into book_account, imports Vendors (+ payment_terms), populates CRM
// medicines + medicine_sku + selling prices from active Zoho inventory items alongside book_item,
// and brings in Contacts into customer + zoho_contact.
//
// Dry run by default; pass --apply to write. Safe to re-run (idempotent on zoho_id / SKU).
//
//   npx tsx scripts/import-zoho-masters.ts [--memory | --demo] [--apply]

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { openDatabase, rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { importAccounts } from "../src/books/ledger";
import { importItems, importVendors, num, type Row, said } from "../src/books/zoho";
import { seedDemo } from "../src/seed";
import { importZohoCustomers, zohoCustomerFrom } from "../src/zoho/import";
import { importMedicines, type ListMedicine } from "../src/zoho/medicines";
import { ROOT, rowsOf } from "./zoho-files";

const apply = process.argv.includes("--apply");
const memory = process.argv.includes("--memory");
const useDemo = process.argv.includes("--demo");
const SRC = process.env.ZOHO_MASTERS_DIR ?? join(homedir(), "Downloads", "MASTERS in ZOHO");

if (!existsSync(SRC)) {
  console.error(`Masters directory not found: ${SRC}`);
  process.exit(1);
}
if (!memory && !useDemo && !process.env.TEST_PGLITE_DIR) {
  console.error("Specify --memory, --demo, or TEST_PGLITE_DIR.");
  process.exit(1);
}

const db = memory
  ? openDatabase({ dir: "memory" })
  : useDemo
    ? openDatabase({ dir: join(ROOT, ".data/demo") })
    : openDatabase({ dir: process.env.TEST_PGLITE_DIR! });

if (memory) {
  await migrate(db);
  await seedDemo(db, "DryRun!2026");
} else {
  await migrate(db);
}

const t0 = Date.now();
const clip = (val: string | undefined, max: number) => {
  const s = said(val).replace(/\s+/g, " ");
  return s ? s.slice(0, max) : null;
};

// 1. Chart of Accounts
const coaRows = [...rowsOf("Chart_of_Accounts.csv", SRC)] as Row[];
console.log("1. Chart of Accounts:", await importAccounts(db, coaRows, [], apply));

// 2. Vendors (+ payment_terms backfill from Payment Terms Label)
const vendorRows = [...rowsOf("Vendors.csv", SRC)] as Row[];
console.log("2. Vendors:", await importVendors(db, vendorRows, apply));
if (apply) {
  await db.execute(
    sql`update supplier set payment_terms = nullif(trim(fields->>'Payment Terms Label'), '')
        where payment_terms is null and coalesce(trim(fields->>'Payment Terms Label'), '') <> ''`,
  );
}

// 3. Items -> CRM Medicines (first, so medicine_sku links book_item automatically!) + book_item
const itemRows = [...rowsOf("Item.csv", SRC)] as Row[];
const byItemId = new Map<string, Row>();
for (const r of itemRows) {
  const id = said(r["Item ID"]);
  if (id && !byItemId.has(id)) byItemId.set(id, r);
}

const medList: ListMedicine[] = [];
const seenSkus = new Set<string>();
const seenNameStrength = new Set<string>();
let skippedNonMed = 0;

for (const r of byItemId.values()) {
  const status = said(r.Status).toLowerCase();
  const productType = said(r["Product Type"]).toLowerCase();
  const cfProdType = said(r["CF.Product Type"]).toLowerCase();
  if (status === "inactive" || productType === "service" || cfProdType === "pm") {
    skippedNonMed++;
    continue;
  }
  const rawName = clip(r["Item Name"], 120);
  if (!rawName) continue;
  const rawSku = (clip(r.SKU, 80) ?? `ZOHO-${said(r["Item ID"])}`).toUpperCase();
  const strength = clip(r["CF.Strength"], 80);
  const nsKey = `${rawName.toLowerCase()}||${(strength ?? "").toLowerCase()}`;
  if (seenSkus.has(rawSku) || seenNameStrength.has(nsKey)) {
    skippedNonMed++;
    continue;
  }
  seenSkus.add(rawSku);
  seenNameStrength.add(nsKey);

  const sellPrice = num(r["Selling Price"]);
  const validPrice = sellPrice !== null && sellPrice >= 0 && sellPrice <= 10_000_000 ? Math.round(sellPrice * 100) / 100 : null;
  const taxPct = num(r["Tax Percentage"]);
  const taxName = said(r["Tax Name"]).toLowerCase();
  const vat: "exempt" | "vat12" | "zero" = taxName.includes("zero") ? "zero" : taxPct === 12 ? "vat12" : "exempt";
  const medType = `${said(r["CF.Medicine Type"])} ${said(r["CF.Product Category"])}`.toLowerCase();
  const rx = !medType.includes("otc") && !medType.includes("consumer") && !medType.includes("multivitamin");

  medList.push({
    sku: rawSku,
    aliases: [],
    name: rawName,
    generic: clip(r["CF.Molecule"], 300),
    strength,
    form: clip(r["CF.Medicine Form"] || r["CF.Medicine Form_old"], 160),
    unit: clip(r.Unit, 40) ?? "pc",
    pack: clip(r["CF.Packing Type"], 80),
    packSize: Math.max(1, Math.min(100_000, Math.round(num(r["CF.Qty in Mother Box"]) ?? 1) || 1)),
    category: clip(r["CF.Product Category"] || r["CF.Product Category_old"], 120),
    manufacturer: clip(r.Manufacturer, 160),
    brand: clip(r["CF.Marketed By"] || r.Brand, 80),
    rx,
    vat,
    prices: validPrice !== null
      ? { patient: validPrice, hospital: validPrice, doctor: validPrice, distributor: validPrice, drugstore: validPrice, bidding: validPrice }
      : {},
    srp: validPrice,
  });
}

const medRes = await importMedicines(db, medList, apply);
console.log("3a. CRM Medicines:", { ...medRes, problemsCount: medRes.problems.length, sampleProblems: medRes.problems.slice(0, 5), skippedNonMed });
console.log("3b. Books Items:", await importItems(db, itemRows, [], apply));

// 4. Contacts -> CRM Customers
const contactsDir = readdirSync(SRC).find((d) => /^Contacts/i.test(d)) ?? "Contacts";
const contactRows = [...rowsOf(contactsDir, SRC)] as Row[];
const phones = new Map<string, number>();
for (const r of contactRows) {
  const p = (said(r.MobilePhone) || said(r["CF.Contact Number"]) || said(r.Phone)).trim();
  if (p) phones.set(p, (phones.get(p) ?? 0) + 1);
}
const customers = contactRows
  .filter((r) => said(r["Contact ID"]))
  .map((r) => {
    const p = (said(r.MobilePhone) || said(r["CF.Contact Number"]) || said(r.Phone)).trim();
    return zohoCustomerFrom(r, undefined, Boolean(p && (phones.get(p) ?? 0) > 1));
  });
const custRes = await importZohoCustomers(db, customers, apply);
console.log("4. CRM Customers:", custRes);

const [counts] = await rows(
  db,
  sql`select
    (select count(*)::int from book_account) as accounts,
    (select count(*)::int from supplier) as suppliers,
    (select count(*)::int from medicine) as medicines,
    (select count(*)::int from book_item) as book_items,
    (select count(*)::int from book_item where medicine_id is not null) as linked_items,
    (select count(*)::int from customer) as customers`,
);
console.log(`Final DB counts (${apply ? "APPLIED" : "DRY-RUN"}, ${Math.round((Date.now() - t0) / 1000)}s):`, counts);
process.exit(0);
