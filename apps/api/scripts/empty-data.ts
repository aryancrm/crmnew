// Empties the CRM's data (Aryan, 28 Nov 2026: "delete all the data there is; we will put the data in
// properly later"; the same ask as 26 and 27 Nov). What stays is how the company is set up: its
// people and their sign-ins, seats, HQs and teams, their HR records, the targets, the medicines with
// their prices and offers, the stock on the shelves with its log, batches, suppliers, warehouses and
// purchases ("just keep the inventory", 26 Nov), the Books' accounts and tax setup, holidays and
// work hours, the Online pages and mail, the number series. Everything that happened goes: orders,
// bills, payments, returns, customers and doctors, the history brought from Zoho (sales and Books),
// visits, calls, care groups, tenders, attendance, leave, scores, notifications, chats, and the
// leads and enquiries (on this computer they are the demo's, made by the demo people on 15-16 Nov;
// the live server's real ones are another matter, on Aryan's word).
//
// Every table is named below as staying or going; a table in neither list stops the script, so a
// new table is never emptied by accident. The going tables are emptied in one step: if a staying
// table points at one of them, the database refuses and nothing changes.
//
// Check first (the default): counts what goes and what stays, writes nothing. --apply empties.
//   Stop the API, copy the folder (cp -c -R .data/pg .data/pg.before-empty-<date>), then:
//   TEST_PGLITE_DIR=<the database folder> npx tsx scripts/empty-data.ts [--apply]

import { sql } from "drizzle-orm";
import { runChecks } from "../src/checks/integrity";
import { type Database, openDatabase, rows } from "../src/db/index";

const STAYS = [
  "schema_migration",
  // The company: people, sign-ins, seats, HQs, teams.
  "area", "channel", "org_unit", "person", "person_photo", "person_signature", "person_two_step",
  "session", "sign_in_ticket", "seat", "seat_holder", "zoho_seller",
  // HR's record of each person, and the rules of work and pay.
  "employee", "hr_position", "hr_paper", "hr_event", "hr_document", "hr_clearance_sign", "leave_credit",
  "holiday", "local_holiday", "work_schedule", "pay_rule", "timekeeping_device",
  "field_allowance", "field_expense_head",
  // Targets.
  "seat_target", "sales_target", "target_sheet_row",
  // The inventory.
  "medicine", "medicine_price", "medicine_sku", "offer", "promo", "price_change", "batch",
  "batch_cost_change", "stock", "stock_move", "warehouse", "supplier", "supplier_person",
  "purchase", "purchase_line", "purchase_cost",
  // Books' and tax setup.
  "book_account", "book_option", "book_tax", "book_price_list", "book_item", "book_lock",
  "finance_account_map", "bir_atc_rate", "bir_taxpayer_profile",
  // Settings, number series, papers, the connected pages and mail, the tender robot's login.
  "setting", "counter", "company_paper", "channel_account", "email_sender", "tender_find_login",
  "web_retired_product",
];

const GOES = [
  // Orders, bills, money, returns.
  "sales_order", "order_item", "order_event", "order_file", "order_ask", "order_assignment",
  "order_check", "order_pick", "order_step", "order_version", "invoice", "payment", "refund",
  "sales_return", "sales_return_line", "gl_money_mark", "stock_news", "complaint", "complaint_event",
  // Customers, doctors and what is kept on them.
  "customer", "customer_field", "customer_file", "customer_person", "doctor_list", "care_group",
  "account_call", "account_event", "b2b_account", "clidp_account", "clidp_account_event",
  "clidp_listing", "clidp_rate", "mt_listing", "hospital_accreditation", "hospital_formulary",
  "points_account", "points_entry", "points_login", "points_reservation", "points_session",
  "points_settlement", "points_web_account", "medicine_request", "medicine_request_ask",
  "medicine_canvass",
  // Leads, enquiries and the website's asks.
  "lead", "lead_event", "lead_file", "lead_message", "quotation_link", "web_call",
  "web_catalog_sent", "web_order", "web_request", "inbox_event", "email_held",
  // The history brought from Zoho, and Books' documents and bank lines.
  "past_order", "past_order_item", "past_invoice", "past_payment", "zoho_contact",
  "book_doc", "book_doc_tax_meta", "book_file", "book_line", "book_ledger", "book_link",
  "book_activity", "book_lock_event", "bank_import", "bank_line", "bank_reconciliation",
  "bank_cleared", "bir_filing_log",
  // The field: visits, plans, samples, expenses.
  "visit", "visit_change", "visit_file", "visit_order", "visit_plan", "plan_day", "plan_deviation",
  "plan_revision", "field_day", "field_day_event", "field_expense", "field_follow_up",
  "field_prescribing", "live_location", "huddle", "sample_move", "sample_request", "sample_stock",
  // Tenders and the tender robot's finds.
  "tender", "tender_bidder", "tender_event", "tender_line", "tender_find_ask", "tender_find_run",
  "tender_found", "tender_found_event", "tender_found_file", "tender_found_line", "tender_robot_row",
  // People's days: attendance, leave, forms, pay runs, work logs, scores, requests.
  "attendance", "attendance_fix", "biometric_day", "timekeeping_import", "person_leave", "leave_file",
  "hr_form", "pay_run", "payslip", "pay_adjustment", "pay_register", "pay_register_compare",
  "pay_register_map", "pay_register_match", "work_log", "desk_shift", "score_month",
  "score_dispute", "seat_request", "sign_up",
  // In-licensing and regulatory's records.
  "pipeline_product", "product_registration", "reg_event",
  // Messages, notifications, the slow-call log.
  "message", "message_member", "message_thread", "notification", "slow_request",
];

const apply = process.argv.includes("--apply");
const dir = process.env.TEST_PGLITE_DIR;
if (!dir) throw new Error("Give TEST_PGLITE_DIR: the database folder, with the API stopped.");
const db: Database = openDatabase({ dir });
console.log(`${dir} · ${apply ? "EMPTYING" : "checking only (nothing is written)"}`);

const tables = (await rows<{ t: string }>(db, sql`select tablename as t from pg_tables where schemaname = 'public' order by 1`)).map(
  (one) => one.t,
);
const both = STAYS.filter((one) => GOES.includes(one));
const unnamed = tables.filter((one) => !STAYS.includes(one) && !GOES.includes(one));
const missing = [...STAYS, ...GOES].filter((one) => !tables.includes(one));
if (both.length || unnamed.length) {
  console.log(`  Named twice: ${both.join(", ") || "none"}\n  Named in neither list: ${unnamed.join(", ") || "none"}`);
  throw new Error("Every table must be named once, as staying or going. Nothing was changed.");
}
if (missing.length) console.log(`  (not in this database, skipped: ${missing.join(", ")})`);

const count = async (table: string) => (await rows<{ n: number }>(db, sql.raw(`select count(*)::int as n from "${table}"`)))[0]?.n ?? 0;
const report = async (names: string[]) => {
  const counted = await Promise.all(names.filter((one) => tables.includes(one)).map(async (one) => [one, await count(one)] as const));
  return counted.filter(([, n]) => n > 0);
};
const checks = async (when: string) => {
  const result = await runChecks(db);
  const bad = result.checks.filter((one) => !one.ok);
  console.log(`  data checks ${when}: ${bad.length ? `${bad.length} of ${result.checks.length} with problems` : `all ${result.checks.length} fine`}`);
  for (const one of bad) console.log(`      ${one.label}: ${one.count}${one.problems[0] ? ` (e.g. ${one.problems[0]})` : ""}`);
};

const goes = await report(GOES);
console.log(`\nGoes (${goes.reduce((sum, [, n]) => sum + n, 0).toLocaleString()} rows):`);
for (const [name, n] of goes) console.log(`  ${name}: ${n.toLocaleString()}`);
const stays = await report(STAYS);
console.log(`\nStays:`);
for (const [name, n] of stays) console.log(`  ${name}: ${n.toLocaleString()}`);
await checks("before");

if (!apply) {
  console.log("\nChecked only. Add --apply to empty.");
  process.exit(0);
}

const names = GOES.filter((one) => tables.includes(one)).map((one) => `"${one}"`).join(", ");
// One step, no CASCADE: a staying table that points at a going one makes the database refuse.
await db.execute(sql.raw(`truncate ${names}`));
const left = await report(GOES);
console.log(`\nEmptied. Rows left in the going tables: ${left.length ? left.map(([name, n]) => `${name} ${n}`).join(", ") : "none"}`);
await checks("after");
process.exit(0);
