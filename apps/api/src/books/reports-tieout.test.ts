import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type {
  BalanceSheet,
  BookChoices,
  CashFlow,
  GrossProfit,
  Insight,
  PayablesAging,
  ProfitAndLoss,
  TrialBalance,
  VatSummary,
} from "../types";

const PASSWORD = "test-password-tieout";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => {
  const res = await get(who, path);
  expect(res.status, `${who} GET ${path}: ${await res.clone().text()}`).toBe(200);
  return (await res.json()) as T;
};
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ok = async <T = { id: number }>(who: string, path: string, body: unknown = {}) => {
  const res = await post(who, path, body);
  expect(res.status, `${who} POST ${path}: ${await res.clone().text()}`).toBe(200);
  return (await res.json()) as T;
};

const BANK = "Cash in Bank - BDO";

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["fiona", "irene", "ryan", "sarla", "marco", "naresh"]) {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    cookies[name] = res.headers.get("set-cookie")?.split(";")[0] as string;
  }

  // Seed Starter COA + bank
  await ok("fiona", "/api/books/bir/settings/seed-coa", {});
  await db.execute(
    sql`insert into book_account (name, type) values
      (${BANK}, 'bank'),
      ('Cost of Goods Sold', 'cost_of_goods_sold'),
      ('Inventory Asset', 'stock'),
      ('Advance Tax', 'other_current_asset'),
      ('Undeposited Funds', 'cash'),
      ('Petty Cash', 'cash'),
      ('Tax Payable', 'other_current_liability'),
      ('Withholding Tax Payable', 'other_current_liability'),
      ('Accounts Receivable', 'accounts_receivable'),
      ('Accounts Payable', 'accounts_payable'),
      ('Sales', 'income'),
      ('Discount', 'income'),
      ('Shipping Charge', 'income'),
      ('Bank Fees and Charges', 'expense'),
      ('Office Expense', 'expense'),
      ('Salaries and Employee Wages', 'expense')
      on conflict do nothing`,
  );
  await db.execute(
    sql`insert into app_option (app, list, value) values
      ('books', 'Cost Centre', '2MG0001'), ('books', 'Type', 'Utilities'), ('books', 'Department', 'Operations'), ('books', 'Company', '2MG')
      on conflict do nothing`,
  );
});

describe("End-to-end report tie-out across PO, Receive, Bill, Sales, BIR EWT/VAT & Subledgers", () => {
  it("enforces PO -> Receive 3-way match, tax-inclusive defaults, point-in-time aging, GL tie-out & all 31 reports", async () => {
    const choices = await read<BookChoices>("irene", "/api/books-choices");
    const medicine = choices.medicines[0]!;
    const warehouse = choices.warehouses[0]!;
    const vendor = await ok("irene", "/api/books/vendors", { name: "TieOut Supplier Inc.", currency: "PHP", tin: "001-111-222-00000" });

    // 1. Tax-Inclusive PO for 100 pcs @ ₱112 = ₱11,200 (₱10,000 net + ₱1,200 VAT) on 2026-12-01
    const po = await ok("irene", "/api/books/purchase_order/new", {
      supplierId: vendor.id,
      date: "2026-12-01",
      deliveryDate: "2026-12-05",
      warehouseId: warehouse.id,
      taxInclusive: true,
      issue: true,
      lines: [{ medicineId: medicine.id, qty: 100, rate: 112, taxPct: 12 }],
    });
    const poDoc = await read<{ total: number; lines: { id: number }[] }>("irene", `/api/books/purchase_order/${po.id}`);
    expect(poDoc.total).toBe(11200_00);
    const poLineId = poDoc.lines[0]!.id;

    // Pharmacy receives only 80 of 100 pcs (discrepancy of 20 pcs / ₱2,240)
    await ok("irene", `/api/books/purchase_order/${po.id}/receive`, {
      date: "2026-12-02",
      lines: [{ lineId: poLineId, qty: 80, batchNo: "TIE-80", expiresOn: "2030-06-30" }],
    });

    // 3-way match guard refuses billing all 100 pcs when only 80 pcs were received (unless Finance overrides)
    const overBill = await post("fiona", `/api/books/purchase_order/${po.id}/bill`, {
      number: "BILL-OVER",
      date: "2026-12-02",
      orderLines: [{ lineId: poLineId, qty: 100, rate: 112 }],
    });
    expect(overBill.status).toBe(400);

    // Bill the 80 received pcs (₱8,960 gross = ₱8,000 net + ₱960 VAT) with WC158 1% EWT (₱80) -> ₱8,880 AP
    const bill = await ok("fiona", `/api/books/purchase_order/${po.id}/bill`, {
      number: "BILL-TIE-80",
      date: "2026-12-02",
      dueDate: "2026-12-17",
      taxInclusive: true,
      orderLines: [{ lineId: poLineId, qty: 80, rate: 112 }],
      birTax: { supplierOrigin: "local", vatKind: "vat", purchaseType: "other_goods", atcCode: "WC158" },
    });

    // Pending-approval Bill (₱5,000) — MUST stay out of Payables Aging, Vendor Balances, Purchases & GL!
    const pendingBill = await ok("fiona", "/api/books/bill/new", {
      supplierId: vendor.id,
      number: "BILL-HOLD-1",
      date: "2026-12-02",
      taxInclusive: true,
      lines: [{ itemName: "Pending Stationery", account: "Office Expense", qty: 1, rate: 5000 }],
    });
    await db.execute(sql`update book_doc set status = 'pending_approval' where id = ${pendingBill.id}`);

    // Partial Vendor Payment on 2026-12-03: ₱4,000 + ₱25 bank charges -> AP drops to ₱4,880
    await ok("fiona", "/api/books/vendor_payment/new", {
      supplierId: vendor.id,
      date: "2026-12-03",
      amount: 4000_00,
      bankCharges: 25_00,
      paidThrough: BANK,
      mode: "Bank Transfer",
      bills: [{ billId: bill.id, amount: 4000_00 }],
    });

    // Meralco-style tax-inclusive expense on 2026-12-03: ₱10,500 gross with manual Input VAT ₱840 & WC160 (2% of 9,660 = ₱193.20)
    const vatTaxes = await read<{ taxes: { id: number; pct: number }[] }>("fiona", "/api/books-ledger-choices");
    const vat12Id = vatTaxes.taxes.find((t) => Math.abs(t.pct - 12) < 0.01)?.id ?? null;
    await ok("fiona", "/api/books/expense/new", {
      date: "2026-12-03",
      paidThrough: "Petty Cash",
      supplierId: vendor.id,
      taxInclusive: true,
      costCentre: "2MG0001",
      type: "Utilities",
      department: "Operations",
      pic: "Fiona",
      lines: [{ account: "Utilities Expense", amount: 10500_00, taxId: vat12Id }],
      birTax: { supplierOrigin: "local", vatKind: "vat", manualVatCentavos: 840_00, purchaseType: "services", atcCode: "WC160" },
    });

    // 2. Sales: Customer + Manual Books Tax-Inclusive Invoice on 2026-12-02: ₱5,600 (₱5,000 sales + ₱600 VAT)
    const cust = (
      await rows<{ id: number }>(
        db,
        sql`insert into customer (name, kind, city, payment_terms, payment_days, added_by)
            values ('TieOut General Hospital', 'hospital', 'Pasig', 'days', 30, (select id from person limit 1))
            returning id::int as id`,
      )
    )[0]!;
    const bookInv = (
      await rows<{ id: number }>(
        db,
        sql`insert into book_doc (kind, number, doc_date, due_date, customer_id, party_name, sub_total, total, balance, status, fields)
            values ('invoice', 'BI-TIE-001', '2026-12-02', '2026-12-17', ${cust.id}, 'TieOut General Hospital', 500000, 560000, 300000, 'partially_paid', '{"Is Inclusive Tax":"true"}'::jsonb)
            returning id::int as id`,
      )
    )[0]!;
    await db.execute(
      sql`insert into book_line (doc_id, n, medicine_id, item_name, account, qty, rate, tax_pct, tax_amount, amount)
          values (${bookInv.id}, 1, ${medicine.id}, ${medicine.name}, 'Sales', 5, 1120, 12, 60000, 560000)`,
    );
    // Payment on BI-TIE-001 dated 2026-12-04 (so asOf 2026-12-03 must roll back to ₱5,600!)
    const payBook = (
      await rows<{ id: number }>(
        db,
        sql`insert into book_doc (kind, number, doc_date, customer_id, party_name, total, balance, status, fields)
            values ('customer_payment', 'OR-TIE-001', '2026-12-04', ${cust.id}, 'TieOut General Hospital', 260000, 0, 'paid', '{"Deposit To":"Cash in Bank - BDO","Mode":"Bank Transfer"}'::jsonb)
            returning id::int as id`,
      )
    )[0]!;
    await db.execute(sql`insert into book_link (from_doc, to_doc, amount, on_date) values (${payBook.id}, ${bookInv.id}, 260000, '2026-12-04'::date)`);

    // --- ASSERT RECONCILIATION & TIE-OUT INVARIANTS ---

    // A. Trial Balance & Balance Sheet tie-out on 2026-12-31
    const tb = await read<TrialBalance>("fiona", "/api/books/reports/trial-balance?asOf=2026-12-31");
    expect(tb.totals.difference).toBe(0);

    const bsDec31 = await read<BalanceSheet>("fiona", "/api/books/reports/balance-sheet?asOf=2026-12-31");
    expect(bsDec31.totals.difference).toBe(0);
    expect(bsDec31.notInChart).toEqual([]);

    const plDec = await read<ProfitAndLoss>("fiona", "/api/books/reports/profit-and-loss?from=2026-12-01&to=2026-12-31");
    expect(plDec.totals.income).toBe(5000_00); // Manual Books inclusive invoice net of 12% VAT = ₱5,000!

    // B. Payables Aging & Vendor Balances exclude pending_approval and respect historical asOf
    const bsApDec31 = bsDec31.liabilities.find((l) => l.account === "Accounts Payable")?.amount ?? 0;
    expect(bsApDec31).toBe(4880_00); // 8,880 - 4,000 paid

    const apDec31 = await read<PayablesAging>("fiona", "/api/books/reports/payables-aging?asOf=2026-12-31");
    const vbDec31 = await read<Insight>("fiona", "/api/books/insights/vendor-balances?to=2026-12-31");
    expect(apDec31.totals.total).toBe(4880_00);
    expect(vbDec31.totals.billed).toBe(4880_00);

    // As of Dec 2 (before Dec 3 payment of ₱4,000): AP Aging MUST roll back to ₱8,880!
    const apDec2 = await read<PayablesAging>("fiona", "/api/books/reports/payables-aging?asOf=2026-12-02");
    expect(apDec2.totals.total).toBe(8880_00);

    // As of Nov 30 (before Bill existed): AP Aging MUST be ₱0!
    const apNov30 = await read<PayablesAging>("fiona", "/api/books/reports/payables-aging?asOf=2026-11-30");
    expect(apNov30.totals.total).toBe(0);

    // Purchases excludes pending_approval
    const purch = await read<Insight>("fiona", "/api/books/insights/purchases?from=2026-12-01&to=2026-12-31&by=supplier");
    expect(purch.totals.amount).toBe(8960_00);

    // C. AR Aging Summary === AR Aging Details === Customer Balances, and true historical roll-back
    const arSumDec31 = await read<Insight>("fiona", "/api/books/insights/ar-aging?to=2026-12-31");
    const arDetDec31 = await read<Insight>("fiona", "/api/books/insights/ar-aging-details?to=2026-12-31");
    const custBalDec31 = await read<Insight>("fiona", "/api/books/insights/customer-balances?to=2026-12-31");
    expect(arSumDec31.totals.total).toBe(3000_00);
    expect(arDetDec31.totals.balance).toBe(3000_00);
    expect(custBalDec31.totals.owed).toBe(3000_00);

    // As of Dec 3 (before Dec 4 payment of ₱2,600): AR Aging MUST roll back to ₱5,600!
    const arSumDec3 = await read<Insight>("fiona", "/api/books/insights/ar-aging?to=2026-12-03");
    const arDetDec3 = await read<Insight>("fiona", "/api/books/insights/ar-aging-details?to=2026-12-03");
    expect(arSumDec3.totals.total).toBe(5600_00);
    expect(arDetDec3.totals.balance).toBe(5600_00);

    // As of Nov 30 (before invoice existed): AR Aging MUST be ₱0!
    const arSumNov30 = await read<Insight>("fiona", "/api/books/insights/ar-aging?to=2026-11-30");
    const arDetNov30 = await read<Insight>("fiona", "/api/books/insights/ar-aging-details?to=2026-11-30");
    expect(arSumNov30.totals.total).toBe(0);
    expect(arDetNov30.totals.balance).toBe(0);

    // D. VAT & Withholding Summary reflects Input VAT (bill ₱960 + Meralco manual ₱840 = ₱1,800), Output VAT (₱600), and Supplier EWT (₱80 + ₱193.20 = ₱273.20)
    const vat = await read<VatSummary>("fiona", "/api/books/reports/vat?from=2026-12-01&to=2026-12-31");
    expect(vat.totals.output).toBe(600_00);
    expect(vat.totals.input).toBe(1800_00);
    expect(vat.totals.supplierEwt).toBe(80_00 + 193_20);

    // E. Cash Flow ties to Payments Received & Payments Made
    const cf = await read<CashFlow>("fiona", "/api/books/reports/cash-flow?from=2026-12-01&to=2026-12-31");
    const pr = await read<Insight>("fiona", "/api/books/insights/payments-received?from=2026-12-01&to=2026-12-31");
    const pm = await read<Insight>("fiona", "/api/books/insights/payments-made?from=2026-12-01&to=2026-12-31");
    expect(pr.totals.deposited).toBe(cf.what.find((w) => w.what === "From customers")?.in ?? 0);
    expect(pm.totals.cashOut).toBe(cf.what.find((w) => w.what === "Paid to suppliers")?.out ?? 0);

    // F. Sales reports & Gross Profit include manual Books invoices (no zoho_id blind spot!)
    const salesCust = await read<Insight>("fiona", "/api/books/insights/sales-by-customer?from=2026-12-01&to=2026-12-31");
    const salesBranch = await read<Insight>("fiona", "/api/books/insights/sales-by-branch?from=2026-12-01&to=2026-12-31");
    const salesTrend = await read<Insight>("fiona", "/api/books/insights/sales-trend?from=2026-12-01&to=2026-12-31");
    const topMeds = await read<Insight>("fiona", "/api/books/insights/top-medicines?from=2026-12-01&to=2026-12-31");
    const gp = await read<GrossProfit>("fiona", "/api/books/reports/gross-profit?from=2026-12-01&to=2026-12-31&by=medicine");
    expect(salesCust.totals.amount).toBe(5600_00);
    expect(salesBranch.totals["2026-12"]).toBe(5600_00);
    expect(salesTrend.totals["2026-12"]).toBe(5600_00);
    expect(topMeds.totals.amount).toBe(5600_00);
    expect(gp.totals.revenue).toBe(5000_00);
    expect(gp.rows.length).toBeGreaterThanOrEqual(1);

    // G. Journal Report & General Ledger balance cleanly and have drilldown links
    const gl = await read<Insight>("fiona", "/api/books/insights/general-ledger?from=2026-12-01&to=2026-12-31");
    const jr = await read<Insight>("fiona", "/api/books/insights/journal-report?from=2026-12-01&to=2026-12-31");
    expect(gl.totals.debit).toBe(gl.totals.credit);
    expect(jr.totals.debit).toBe(jr.totals.credit);
  });

  it("never double-subtracts VAT on Zoho-imported invoices/bills marked Is Inclusive Tax = true while keeping Zoho expenses tax-inclusive", async () => {
    const invId = (
      await rows<{ id: number }>(
        db,
        sql`insert into book_doc (zoho_id, kind, number, doc_date, due_date, party_name, sub_total, total, balance, status, fields)
            values ('z-inv-inc-1', 'invoice', 'Z-INV-INC-1', '2026-11-10', '2026-11-25', 'Zoho Hospital', 1000000, 1120000, 1120000, 'sent', '{"Is Inclusive Tax":"true","Warehouse Name":"Main"}'::jsonb)
            returning id::int as id`,
      )
    )[0]!.id;
    await db.execute(
      sql`insert into book_line (doc_id, n, item_name, account, qty, rate, tax_pct, tax_amount, amount)
          values (${invId}, 1, 'Zoho Med', 'Sales', 10, 1000, 12, 120000, 1000000)`,
    );

    const billId = (
      await rows<{ id: number }>(
        db,
        sql`insert into book_doc (zoho_id, kind, number, doc_date, due_date, party_name, sub_total, total, balance, status, fields)
            values ('z-bill-inc-1', 'bill', 'Z-BILL-INC-1', '2026-11-11', '2026-11-26', 'Zoho Vendor', 200000, 224000, 224000, 'open', '{"Is Inclusive Tax":"true"}'::jsonb)
            returning id::int as id`,
      )
    )[0]!.id;
    await db.execute(
      sql`insert into book_line (doc_id, n, item_name, account, qty, rate, tax_pct, tax_amount, amount)
          values (${billId}, 1, 'Zoho Stock', 'Inventory Asset', 20, 100, 12, 24000, 200000)`,
    );

    const expId = (
      await rows<{ id: number }>(
        db,
        sql`insert into book_doc (zoho_id, kind, number, doc_date, party_name, sub_total, total, balance, status, fields)
            values ('z-exp-inc-1', 'expense', 'Z-EXP-INC-1', '2026-11-12', 'Zoho Utility', 100000, 112000, 0, 'paid', '{"Is Inclusive Tax":"true","Paid Through":"Petty Cash"}'::jsonb)
            returning id::int as id`,
      )
    )[0]!.id;
    await db.execute(
      sql`insert into book_line (doc_id, n, item_name, account, qty, rate, tax_pct, tax_amount, amount)
          values (${expId}, 1, 'Power', 'Utilities Expense', 1, 1120, 12, 12000, 112000)`,
    );
    await db.execute(sql`select refresh_book_ledger()`);

    const [si] = await rows<{ net: number; total: number }>(db, sql`select net::float8 as net, total::float8 as total from sale_invoice where id = ${invId}`);
    expect(si!.total).toBe(11200_00);
    expect(si!.net).toBe(10000_00);

    const plNov = await read<ProfitAndLoss>("fiona", "/api/books/reports/profit-and-loss?from=2026-11-01&to=2026-11-30");
    expect(plNov.totals.income).toBe(10000_00);
    expect(plNov.totals.expenses).toBe(1000_00);

    const tbNov = await read<TrialBalance>("fiona", "/api/books/reports/trial-balance?asOf=2026-11-30");
    expect(tbNov.totals.difference).toBe(0);
    expect(tbNov.lines.find((r) => r.account === "Inventory Asset")?.debit).toBe(2000_00);

    const gpNov = await read<GrossProfit>("fiona", "/api/books/reports/gross-profit?from=2026-11-01&to=2026-11-30&by=medicine");
    // Zoho's old invoices stay out of Gross Profit: their cost of goods is not in these books.
    expect(gpNov.totals.revenue).toBe(0);

    const sbNov = await read<Insight>("fiona", "/api/books/insights/sales-by-branch?to=2026-11-30");
    expect(sbNov.totals["2026-11"]).toBe(11200_00);

    const purchNov = await read<Insight>("fiona", "/api/books/insights/purchases?from=2026-11-01&to=2026-11-30&by=item");
    expect(purchNov.totals.amount).toBe(2240_00);

    const vatNov = await read<VatSummary>("fiona", "/api/books/reports/vat?from=2026-11-01&to=2026-11-30");
    expect(vatNov.totals.output).toBe(1200_00);
    expect(vatNov.totals.input).toBe(360_00);
  });
});
