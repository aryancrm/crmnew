// A fresh start (docs/PLAN.md 53, Aryan, 24 Dec 2026): "2MG: except the online leads delete all the data and all
// the people … Mary Jane stays; the rest clean, on 1 January we bring in the real company's people".
//
// Stays: the online leads and chats (with what the website itself holds: its orders, asks and
// members' points), the medicines with their prices and offers, the org chart with every seat vacant
// and its targets, the settings, and the people picked (the Admin, the CEO, Mary Jane).
// Goes: every other person with their login, email, record and pay, customers, orders, bills, money, stock with its
// batches and warehouses (the default one stays, empty), visits, tenders, attendance, messages.
//
// Offered by the data step "2026-12-24 fresh-start-offered" to the first company only, done once by its Admin
// with the company's name and their own password, in one transaction, then never offered again.
//
// A person removed keeps only the name (person.former): the chats they answered and the activity
// log, which nobody may change, still say who wrote them. They are in no list, and their email is
// free for the real person who joins.
//
// Every table is named below once. A table in no list stops it, so a new one is never emptied (or
// forgotten) by accident: the test beside this file fails first.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Context } from "hono";
import { type Database, rows } from "../db/index";
import { allow, type Env, readBody, Refusal } from "../http";
import { catalogProducts, HOLD_KEY } from "../online/catalog";
import { ACCOUNT_ROLES, projectOrg } from "../org/service";
import { markEveryDesk } from "../places/area-names";
import type { FreshStart, Me } from "../types";

export const OFFER_KEY = "fresh_start";

/** Kept whole: how the company is set up. */
export const STAYS = [
  "access_rule", "activity_log", "app_option", "app_rule", "area", "bank_rule", "bir_atc_rate",
  "bir_taxpayer_profile", "book_account", "book_item", "book_lock", "book_price_list",
  "book_tax", "bundle", "bundle_item", "channel", "channel_account", "company_paper", "counter",
  "customer_question", "data_step", "deal_stage", "delivery_option", "email_sender", "field_allowance",
  "field_expense_head", "finance_account_map", "holiday", "hr_position", "incentive_plan", "incentive_slab",
  "local_holiday", "ma_department", "ma_department_unit", "ma_route_step", "medicine", "medicine_price",
  "medicine_sku", "offer", "org_unit", "pay_rule", "person", "place_grant", "place_seat", "price_change",
  "promo", "schema_migration", "seat", "seat_target", "setting", "setup_change", "supplier", "supplier_person",
  "target_sheet_row", "tender_find_login", "warehouse", "web_retired_product", "work_schedule", "zoho_seller",
];

/** Kept: the online leads and chats, and what the websites hold. Their links to a customer or an order go blank. */
export const ONLINE = [
  "email_held", "inbox_event", "lead", "lead_event", "lead_file", "lead_message", "points_account",
  "points_entry", "points_login", "points_request", "points_reservation", "points_session",
  "points_web_account", "quotation_link", "web_call", "web_catalog_sent", "web_order", "web_request",
];

/** Rows of one person each (by this column): only the people who stay keep theirs. */
export const OWN: Record<string, string> = {
  app_grant: "person_id",
  employee: "person_id",
  hr_approver: "person_id",
  hr_document: "person_id",
  hr_event: "person_id",
  hr_paper: "person_id",
  leave_credit: "person_id",
  person_email: "person_id",
  person_photo: "person_id",
  person_signature: "person_id",
  person_two_step: "person_id",
  report_star: "person_id",
  sales_target: "person_id",
  saved_report: "by_person",
  seat_holder: "person_id",
  session: "person_id",
  sign_in_ticket: "person_id",
  timekeeping_device: "person_id",
};

/** Emptied. */
export const GOES = [
  "account_call", "account_event", "attendance", "attendance_fix", "b2b_account", "bank_cleared",
  "bank_import", "bank_line", "bank_reconciliation", "batch", "batch_cost_change", "bid_hospital",
  "bid_hospital_name", "biometric_day", "bir_filing_log", "book_activity", "book_doc", "book_doc_tax_meta",
  "book_file", "book_ledger", "book_line", "book_link", "book_lock_event", "care_group", "clidp_account",
  "clidp_account_event", "clidp_listing", "clidp_rate", "complaint", "complaint_event", "customer",
  "customer_field", "customer_file", "customer_hq", "customer_move", "customer_person", "deal", "deal_target",
  "desk_shift", "doctor_list", "field_day", "field_day_event", "field_expense", "field_follow_up",
  "field_prescribing", "gl_money_mark", "hospital_accreditation", "hospital_formulary", "hospital_join",
  "hr_clearance_sign", "hr_form", "huddle", "incentive_payout", "invoice", "leave_file", "live_location",
  "ma_client", "ma_event", "ma_file", "ma_link", "ma_liquidation", "ma_product", "ma_request", "ma_step",
  "medicine_canvass", "medicine_request", "medicine_request_ask", "message", "message_member",
  "message_thread", "mt_listing", "notification", "ocr_job", "order_ask", "order_assignment", "order_check",
  "order_event", "order_file", "order_item", "order_pick", "order_step", "order_version", "past_invoice",
  "past_order", "past_order_item", "past_payment", "pay_adjustment", "pay_change", "pay_register",
  "pay_register_compare", "pay_register_map", "pay_register_match", "pay_release_ask", "pay_run", "payment",
  "payslip", "pending_action", "person_leave", "person_leave_day", "pipeline_product", "plan_day",
  "plan_deviation", "plan_revision", "points_settlement", "product_registration", "purchase", "purchase_cost",
  "purchase_line", "quotation", "quotation_event", "quotation_file", "quotation_version", "recycle_bin",
  "refund", "reg_event", "sales_order", "sales_return", "sales_return_line", "sample_move", "sample_request",
  "sample_stock", "score_dispute", "score_month", "seat_request", "sign_up", "slow_request", "stock",
  "stock_move", "stock_news", "tender", "tender_bidder", "tender_event", "tender_find_ask", "tender_find_run",
  "tender_found", "tender_found_event", "tender_found_file", "tender_found_line", "tender_line",
  "tender_robot_row", "timekeeping_import", "visit", "visit_change", "visit_file", "visit_order", "visit_plan",
  "work_log", "zoho_contact",
];

/** The roles, groups and links given to people one by one (the authz schema); its log is never touched. */
const AUTHZ_OWN: Record<string, string> = { account_role: "person_id", group_member: "person_id", identity_link: "person_id" };

const offered = async (db: Database): Promise<boolean> => {
  const [found] = await rows<{ state: string | null }>(db, sql`select value->>'state' as state from setting where key = ${OFFER_KEY}`);
  return found?.state === "offered";
};
const companyName = async (db: Database): Promise<string> => {
  const [found] = await rows<{ name: string | null }>(db, sql`select value->>'name' as name from setting where key = 'company'`);
  return found?.name?.trim() || "this company";
};
const publicTables = async (db: Database): Promise<string[]> =>
  (await rows<{ t: string }>(db, sql`select tablename as t from pg_tables where schemaname = 'public' order by 1`)).map((one) => one.t);

/** Tables named in no list, or in two: nothing runs while there is one. */
export function unnamed(tables: string[]): string[] {
  const named = [...STAYS, ...ONLINE, ...Object.keys(OWN), ...GOES];
  return [...tables.filter((one) => !named.includes(one)), ...named.filter((one, at) => named.indexOf(one) !== at)];
}

/** What would go and what stays, counted now, and the people to choose from. */
export async function freshStart(db: Database, me: Me): Promise<FreshStart> {
  allow(me, ACCOUNT_ROLES, "start the company fresh");
  if (!(await offered(db))) return { offered: false, company: "", people: [], goes: [], stays: [] };
  const people = await rows<FreshStart["people"][number]>(
    db,
    sql`select p.id::int as id, p.name, p.email, p.role, s.title as seat, s.login,
        (select count(*) from lead l where l.assigned_to = p.id and l.state = 'open')::int as "openLeads",
        p.id = ${me.id} as me,
        coalesce((select value->'keep' ? s.login from setting where key = ${OFFER_KEY}), false) as named
      from person p left join lateral (select s.title, s.login from seat_holder h join seat s on s.id = h.seat_id and s.active
          where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          order by h.starts_on, h.id limit 1) s on true
      where p.active and not p.former order by p.role = 'admin' desc, p.role = 'ceo' desc, p.role = 'online' desc, lower(p.name)`,
  );
  const [n] = await rows<Record<string, number>>(
    db,
    sql`select (select count(*) from person where not active and not former)::int as earlier, (select count(*) from customer)::int as customers, (select count(*) from sales_order)::int as orders,
        (select count(*) from invoice)::int as bills, (select count(*) from payment)::int as payments,
        (select count(*) from past_order)::int as past, (select count(*) from batch)::int as batches,
        (select coalesce(sum(qty), 0) from stock)::float8 as pieces, (select count(*) from warehouse where not is_default)::int as warehouses,
        (select count(*) from purchase)::int as purchases, (select count(*) from tender)::int as tenders, (select count(*) from tender_found)::int as found,
        (select count(*) from visit)::int as visits, (select count(*) from attendance)::int as days,
        (select count(*) from message)::int as messages, (select count(*) from quotation)::int as quotations,
        (select count(*) from lead)::int as leads, (select count(*) from lead where state = 'open')::int as open,
        (select count(*) from lead_message)::int as chats, (select count(*) from web_order)::int as web,
        (select count(*) from points_account)::int as members, (select count(*) from medicine)::int as medicines,
        (select count(*) from medicine_price)::int as prices, (select count(*) from seat where active)::int as seats,
        (select count(*) from org_unit where active)::int as units, (select count(*) from supplier)::int as suppliers`,
  );
  const line = (label: string, count: number | undefined) => ({ label, count: Number(count ?? 0) });
  return {
    offered: true,
    company: await companyName(db),
    people,
    goes: [
      line("People taken off earlier", n?.earlier),
      line("Customers, doctors and hospitals", n?.customers),
      line("Orders", n?.orders),
      line("Quotations", n?.quotations),
      line("Bills", n?.bills),
      line("Payments", n?.payments),
      line("Old Zoho orders", n?.past),
      line("Stock batches", n?.batches),
      line("Pieces of stock", n?.pieces),
      line("Warehouses", n?.warehouses),
      line("Purchases", n?.purchases),
      line("Tenders", (n?.tenders ?? 0) + (n?.found ?? 0)),
      line("Visits", n?.visits),
      line("Attendance days", n?.days),
      line("Messages between people", n?.messages),
    ],
    stays: [
      line("Online leads", n?.leads),
      line("Chat and email messages on them", n?.chats),
      line("Website orders", n?.web),
      line("Website members with points", n?.members),
      line("Medicines", n?.medicines),
      line("Prices", n?.prices),
      line("Teams on the chart", n?.units),
      line("Seats on the chart", n?.seats),
      line("Suppliers", n?.suppliers),
    ],
  };
}

type Link = { from: string; column: string; to: string; required: boolean };
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The clean-up itself: all of it, or nothing. */
export async function startFresh(db: Database, me: Me, input: { keep: number[]; leadsTo: number | null; name: string }): Promise<{ removed: number }> {
  allow(me, ACCOUNT_ROLES, "start the company fresh");
  if (!(await offered(db))) throw new Refusal(409, "not_now", "This company was started fresh already.");
  const company = await companyName(db);
  if (input.name.trim().toLowerCase() !== company.toLowerCase())
    throw new Refusal(400, "invalid", `Type the company's name as it is written: ${company}`, "name");
  const wrong = unnamed(await publicTables(db));
  if (wrong.length) throw new Refusal(409, "invalid", `Nothing was deleted: the clean-up doesn't know ${wrong.join(", ")}.`);

  // The websites are sent each medicine's pieces: they keep today's figure until Inventory counts
  // the real stock in (online/catalog.ts), or every product would read as sold out.
  const hold = Object.fromEntries((await catalogProducts(db, { readOnly: true })).map((one) => [one.medicineId, one.product.onHand]));

  const removed = await db.transaction(async (tx) => {
    // Two presses at once: the second finds it done.
    const [open] = await rows<{ state: string }>(tx, sql`select value->>'state' as state from setting where key = ${OFFER_KEY} for update`);
    if (open?.state !== "offered") throw new Refusal(409, "not_now", "This company was started fresh already.");
    const active = await rows<{ id: number; role: string }>(tx, sql`select id::int as id, role from person where active and not former`);
    // The one doing it always stays.
    const keep = new Set([me.id, ...input.keep]);
    for (const one of keep) if (!active.some((p) => p.id === one)) throw new Refusal(400, "invalid", "Someone picked to stay isn't here any more. Open the page again.", "keep");
    const [waiting] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from lead where state = 'open'`);
    const taker = input.leadsTo;
    if (waiting?.n && (!taker || !keep.has(taker))) throw new Refusal(400, "invalid", "Pick who of the people staying takes the open leads.", "leadsTo");
    const ids = sql.join([...keep].map((one) => sql`${one}`), sql`, `);

    // 1. The leads: with who stays, on the Online desk (a guarantee letter goes on to PAP by itself
    //    once someone sits there), no longer tied to a customer or an order.
    if (taker)
      await tx.execute(sql`update lead set assigned_to = ${taker}, desk = 'online' where state = 'open' and (assigned_to is null or assigned_to not in (${ids}))`);

    // 2. Each person's own rows.
    for (const [table, column] of Object.entries(OWN))
      await tx.execute(sql`delete from ${sql.raw(quoted(table))} where ${sql.raw(quoted(column))} not in (${ids})`); // nosemgrep: names from OWN
    for (const [table, column] of Object.entries(AUTHZ_OWN))
      await tx.execute(sql`delete from authz.${sql.raw(quoted(table))} where ${sql.raw(quoted(column))} not in (${ids})`); // nosemgrep: names from AUTHZ_OWN

    // 3. What goes. The database's own links say the order: a table nothing kept points at is
    //    emptied at once; one that is pointed at has those links blanked first, then its rows go.
    const links = await rows<Link>(
      tx,
      sql`select c.conrelid::regclass::text as "from", a.attname as "column", c.confrelid::regclass::text as "to", a.attnotnull as required
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey) where c.contype = 'f'`,
    );
    const going = new Set(GOES);
    const slow = new Set<string>();
    for (let grew = true; grew; ) {
      grew = false;
      for (const one of links)
        if (going.has(one.to) && !slow.has(one.to) && one.from !== one.to && (!going.has(one.from) || slow.has(one.from))) {
          slow.add(one.to);
          grew = true;
        }
    }
    for (const one of links) {
      if (!going.has(one.to) || going.has(one.from)) continue;
      if (one.required) throw new Error(`fresh start: ${one.from}.${one.column} must point at ${one.to}, which goes`);
      await tx.execute(sql.raw(`update ${one.from} set ${quoted(one.column)} = null where ${quoted(one.column)} is not null`)); // nosemgrep: names from the database
    }
    const quick = GOES.filter((one) => !slow.has(one));
    await tx.execute(sql.raw(`truncate ${quick.map(quoted).join(", ")}`)); // nosemgrep: names from GOES
    // Children before what they point at; a circle is broken at a link that may be blank.
    const left = new Set(slow);
    while (left.size) {
      const pointers = (table: string) => links.filter((one) => one.to === table && one.from !== table && left.has(one.from));
      const next = [...left].find((table) => !pointers(table).length) ?? [...left].find((table) => pointers(table).every((one) => !one.required));
      if (!next) throw new Error(`fresh start: ${[...left].join(", ")} point at each other`);
      for (const one of [...pointers(next), ...links.filter((l) => l.to === next && l.from === next && !l.required)])
        await tx.execute(sql.raw(`update ${one.from} set ${quoted(one.column)} = null where ${quoted(one.column)} is not null`)); // nosemgrep
      await tx.execute(sql.raw(`delete from ${quoted(next)}`)); // nosemgrep
      left.delete(next);
    }
    // The default warehouse stays, empty, for the real stock to come in to.
    await tx.execute(sql`delete from warehouse where id <> (select id from warehouse order by is_default desc, active desc, id limit 1)`);

    // 4. The people: only the name stays, on what they wrote.
    const gone = await rows<{ id: number }>(
      tx,
      sql`update person set former = true, active = false, email = null, phone = null, title = null, password_hash = '', pin_hash = null,
          role = 'staff', channel_id = null, area_id = null, reports_to = null, approves = null, mailbox = null
        where id not in (${ids}) and not former returning id::int as id`,
    );
    await tx.execute(sql`update ma_route_step set person_id = null where person_id not in (${ids})`);
    await tx.execute(
      sql`insert into setting (key, value, updated_by) values (${HOLD_KEY}, ${JSON.stringify(hold)}::jsonb, ${me.id})
        on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    );
    await tx.execute(
      sql`update setting set value = ${JSON.stringify({ state: "done", at: new Date().toISOString(), by: me.name, removed: gone.length })}::jsonb,
        updated_by = ${me.id}, updated_at = now() where key = ${OFFER_KEY}`,
    );
    // A seat is no longer called by who sat there.
    await markEveryDesk(tx);
    await projectOrg(tx);
    return gone.length;
  });
  return { removed };
}

export function freshStartRoutes(
  app: Hono<Env>,
  db: Database,
  signedIn: MiddlewareHandler<Env>,
  checkPassword: (c: Context<Env>, typed: string) => Promise<void>,
): void {
  app.get("/api/admin/fresh-start", signedIn, async (c) => c.json(await freshStart(db, c.get("me"))));
  app.post("/api/admin/fresh-start", signedIn, async (c) => {
    const me = c.get("me");
    allow(me, ACCOUNT_ROLES, "start the company fresh");
    if (me.viewedBy) throw new Refusal(403, "not_allowed", "Only the Admin, signed in as themselves, does this.");
    const input = await readBody(
      c,
      z.object({
        keep: z.array(z.number().int().positive()).max(50),
        leadsTo: z.number().int().positive().nullable(),
        name: z.string().max(200),
        password: z.string().min(1, "Type your own password.").max(200),
      }),
    );
    await checkPassword(c, input.password);
    return c.json(await startFresh(db, me, input));
  });
}
