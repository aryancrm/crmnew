// Finance's work: letting an order on once its money is checked (advance) or its invoice is made
// (credit, cash on delivery), recording the money that comes in, giving back money for a
// cancelled order, and the lists: invoices, payments received, customers owe, refunds owed.
// Every change is one transaction that also writes the order's timeline.

import { notSeated } from "../orders/line-seat";
import type { OrderAction } from "../types";
import { assertOpen } from "../books/write";
import { CWT_STATUTORY_BP, sawtFormForAtc } from "../bir/ewt";
import { safePicture } from "../files/safe-reply";
import { keepFile } from "../files/store";
import { keptUsedOnSql, releaseCredit } from "./credit";
import { advanceAtCheckSql, awaitingPaymentSql, duesSql, glAgencySql, glOrderSql, letGoSql, notDueSql, refundsOwedCountSql, riderCashSql } from "./dues";
import { type SQL, sql } from "drizzle-orm";
import { OWN } from "../companies";
import { customerDetail } from "../customers/service";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { clean, day, iso, type Runner } from "../inventory/service";
import { SOURCE_LABEL } from "../online/rules";
import { agencyShort, letterWay } from "../orders/divisions";
import { logEvent, peso } from "../orders/events";
import {
  CASE_AGENT_ROLES,
  invoiceFromLabel,
  orderActions,
  PAPER_LABEL,
  STATUS_LABEL,
} from "../orders/rules";
import { mayReadOrder, withCity } from "../orders/service";
import { POINT_CENTAVOS, settleOrderPoints } from "../points/service";
import { periodFacts } from "../sales/rules";
import { companyInfo } from "../settings/service";
import type {
  AdvanceToCheck,
  ConfirmPaymentInput,
  DeductionKind,
  InvoiceDetail,
  InvoiceFrom,
  InvoiceList,
  InvoiceRow,
  InvoiceTab,
  LeadSource,
  Me,
  MoneyAccounts,
  MyConfirmations,
  OrderPaper,
  OrderStatus,
  CollectedLater,
  MoneyReceived,
  OwedGlance,
  OwedInvoices,
  OwedList,
  OwedRow,
  PaymentInput,
  PaymentList,
  PaymentMethod,
  PaymentRow,
  PaymentTerms,
  RefundInput,
  RefundList,
  RefundOwed,
  RefundRow,
  Statement,
  Vat,
} from "../types";
import {
  addDays,
  AGE_BUCKETS,
  completedLine,
  daysBetween,
  dueOn,
  FINANCE_READ_ROLES,
  FINANCE_ROLES,
  invoiceCode,
  invoiceState,
  METHOD_LABEL,
  METHODS,
  NOT_CASH,
  DEDUCTION_LABEL,
  statementWords,
  vatSplit,
  wayOfPaying,
} from "./rules";
import { MONEY_TYPES } from "../books/accounts";

const PAGE = 25;
const ids = (values: number[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );

// ---------------------------------------------------------------- shared reads

type InvoiceSql = Omit<InvoiceRow, "invoiceFromLabel" | "balance" | "state" | "letter"> & {
  delivered: boolean;
  /** A guarantee letter's shortfall let go (centavos): the invoice is settled, not paid in full. */
  letGo?: number;
  /** Paid first, and Finance hasn't checked the money yet. */
  awaiting: boolean;
  /** A guarantee letter's order, and its agency's code. */
  gl: boolean;
  agencyKey: string | null;
};

/** An invoice (alias `i`) with its order (`o`) and customer (`c`). */
const invoiceColumns = sql`i.id::int as id, i.code, i.order_id::int as "orderId", o.code as "orderCode",
  i.customer_id::int as "customerId", c.name as customer, c.kind as "customerKind", i.invoice_from as "invoiceFrom",
  i.terms, ${day("i.issued_on")} as "issuedOn", ${day("i.due_on")} as "dueOn", i.total::float8 as total,
  i.paid::float8 as paid, i.refunded::float8 as refunded, i.status, (o.status = 'completed') as delivered,
  ${awaitingPaymentSql} as awaiting, ${glOrderSql} as gl, case when ${glOrderSql} then ${glAgencySql} end as "agencyKey",
  ${riderCashSql}::float8 as "riderCash", ${letGoSql}::float8 as "letGo"`;
const invoiceFrom = sql`from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id`;

/** Unpaid and past its due day; cash on delivery is never late before the goods arrive, nor
 *  advance pay before Finance has checked the money. */
const overdue = (today: string): SQL =>
  sql`(i.status = 'open' and i.due_on < ${today}::date and not ${notDueSql})`;

const shown = (row: InvoiceSql, today: string): InvoiceRow => {
  const { delivered, awaiting, gl, agencyKey, ...rest } = row;
  // A guarantee letter is one way of paying: its agency's short name ("" when the order names none).
  const letter = gl ? (agencyShort(agencyKey) ?? "") : null;
  return {
    ...rest,
    letter,
    invoiceFromLabel: invoiceFromLabel(row.invoiceFrom),
    // Money given back is no longer money paid: a refunded overpayment leaves nothing owed either way.
    balance: row.status === "cancelled" ? 0 : row.total - row.paid + row.refunded,
    state: invoiceState({ ...row, delivered, awaiting, byLetter: letter }, today),
  };
};

const paymentColumns = sql`p.id::int as id, p.invoice_id::int as "invoiceId", i.code as "invoiceCode",
  i.order_id::int as "orderId", o.code as "orderCode", p.customer_id::int as "customerId", c.name as customer,
  p.amount::float8 as amount, p.method, p.reference, ${day("p.paid_on")} as "paidOn", p.note, p.proof_id::int as "proofId",
  who.name as by, ${iso("p.at")} as at, p.active, p.removed_reason as "removedReason", p.payer, p.deduction_kind as "deductionKind", p.payment_group_id as "paymentGroupId"`;
const paymentFrom = sql`from payment p join invoice i on i.id = p.invoice_id join sales_order o on o.id = i.order_id
  join customer c on c.id = p.customer_id join person who on who.id = p.by_person`;
/** A payment's way in words; a guarantee letter's rest let go is the company's, never "Deducted by
 *  the customer" (29 Nov). */
const withMethod = <T extends { method: PaymentRow["method"]; deductionKind?: PaymentRow["deductionKind"] }>(row: T) => ({
  ...row,
  methodLabel: row.method === "deduction" && row.deductionKind === "gl_waived" ? DEDUCTION_LABEL.gl_waived : METHOD_LABEL[row.method],
});

const refundColumns = sql`r.id::int as id, r.invoice_id::int as "invoiceId", r.amount::float8 as amount, r.method, r.reference,
  ${day("r.refunded_on")} as "refundedOn", r.note, who.name as by, ${iso("r.at")} as at, ${keptUsedOnSql} as "usedOn"`;

/** What some customers owe on open invoices: in all, overdue, and the oldest's days late. */
export async function moneyOf(
  db: Runner,
  customerIds: number[],
  /** Looking at this order: its own invoice isn't what the customer owed before it. */
  leaveOut?: number,
): Promise<Map<number, { owed: number; overdue: number; days: number }>> {
  if (customerIds.length === 0) return new Map();
  const today = todayManila();
  const found = await rows<{ customerId: number; owed: number; overdue: number; days: number }>(
    db,
    // Owed: everything but cash on delivery not delivered yet; late: past its due day (credit
    // counts from delivery). Zoho's invoices and opening balances with this CRM's.
    sql`select dd.customer_id::int as "customerId",
        coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0)::float8 as owed,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0), 0)::float8 as overdue,
        coalesce(max(dd.late) filter (where not dd.on_delivery and dd.late > 0), 0)::int as days
      from ${duesSql(today)} dd where dd.customer_id in (${ids([...new Set(customerIds)])}) and not dd.gl_waiting
        ${leaveOut ? sql`and dd.order_id is distinct from ${leaveOut}` : sql``}
      group by dd.customer_id
      having coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0) > 0`,
  );
  return new Map(found.map(({ customerId, ...money }) => [customerId, money]));
}

/** What each order's own invoice adds to its customer's dues (made when Management approved
 *  it): taken off when a card asks what the customer owed before that order. */
export async function ownDues(
  db: Runner,
  orderIds: number[],
): Promise<Map<number, { owed: number; overdue: number }>> {
  if (orderIds.length === 0) return new Map();
  const found = await rows<{ orderId: number; owed: number; overdue: number }>(
    db,
    sql`select dd.order_id::int as "orderId",
        coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0)::float8 as owed,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0), 0)::float8 as overdue
      from ${duesSql(todayManila())} dd where dd.order_id in (${ids(orderIds)}) and not dd.gl_waiting group by dd.order_id`,
  );
  return new Map(found.map(({ orderId, ...money }) => [orderId, money]));
}

/** An order's invoice, the money received against it and any given back: for the order page. */
export async function orderMoney(
  db: Runner,
  orderId: number,
): Promise<{ invoice: InvoiceRow | null; payments: PaymentRow[]; refunds: RefundRow[] }> {
  const today = todayManila();
  const [invoice] = await rows<InvoiceSql>(
    db,
    sql`select ${invoiceColumns} ${invoiceFrom} where i.order_id = ${orderId}`,
  );
  if (!invoice) return { invoice: null, payments: [], refunds: [] };
  const [payments, refunds] = await Promise.all([
    rows<Omit<PaymentRow, "methodLabel">>(
      db,
      sql`select ${paymentColumns} ${paymentFrom} where p.invoice_id = ${invoice.id} order by p.paid_on, p.id`,
    ),
    rows<Omit<RefundRow, "methodLabel">>(
      db,
      sql`select ${refundColumns} from refund r join person who on who.id = r.by_person where r.invoice_id = ${invoice.id} order by r.at, r.id`,
    ),
  ]);
  return {
    invoice: shown(invoice, today),
    payments: payments.map(withMethod),
    refunds: refunds.map(withMethod),
  };
}

/** The advance payments waiting for Finance's money check (dues.ts `advanceAtCheckSql`: paid in
 *  advance, its invoice made at Management's approval, the money not checked yet, the order at
 *  Finance's check), the oldest first: how many, the money, and each order with how long it has
 *  waited in office hours since it came to Finance (Aryan, 29 Nov: "a reminder for advance money
 *  waiting for Finance's check: yes"). The very orders its Home's Needs you lists (29 Nov, the
 *  structure check: "2 advance payments wait" over a list of 1, the other on hold); those on hold
 *  are counted apart. Finance's Home and its morning reminder read this one list. */
export async function advanceToCheck(db: Runner): Promise<AdvanceToCheck> {
  const [found, [held]] = await Promise.all([
    rows<AdvanceToCheck["orders"][number]>(
      db,
      sql`select o.id::int as id, o.code, c.name as customer, (i.total - i.paid)::bigint::float8 as amount, o.status,
          ${iso("coalesce(o.approved_at, o.status_since)")} as since,
          round(work_minutes(coalesce(o.approved_at, o.status_since), now()))::int as minutes
        from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = o.customer_id
        where ${advanceAtCheckSql}
        order by coalesce(o.approved_at, o.status_since), o.id`,
    ),
    rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from invoice i join sales_order o on o.id = i.order_id
        where i.status = 'open' and i.total > i.paid and ${awaitingPaymentSql} and o.status in ('on_hold', 'exception')`,
    ),
  ]);
  return {
    count: found.length,
    amount: found.reduce((sum, row) => sum + row.amount, 0),
    oldestMinutes: found[0]?.minutes ?? 0,
    orders: found.slice(0, 50),
    held: held?.n ?? 0,
  };
}

/** Finance's counts for the menu: payments to confirm, orders to invoice, refunds owed. */
export async function financeCounts(
  db: Runner,
  me: Me,
): Promise<{ toConfirm: number; toInvoice: number; refunds: number; latePayments: number }> {
  if (!FINANCE_READ_ROLES.includes(me.role)) return { toConfirm: 0, toInvoice: 0, refunds: 0, latePayments: 0 };
  const today = todayManila();
  const [counted] = await rows<{ toConfirm: number; toInvoice: number; refunds: number; latePayments: number }>(
    db,
    sql`select (select count(*) from sales_order where status = 'finance_check')::int as "toConfirm",
        (select count(*) from sales_order where status = 'ready_for_invoice')::int as "toInvoice",
        -- Due payments past their day, beside Due payments: the very rows its Late filter lists
        -- (owedInvoices), this CRM's (delivered, or advance checked) and Zoho's from before, which
        -- are in its one list since 29 Nov.
        ((select count(*) from invoice i join sales_order o on o.id = i.order_id
          where i.status = 'open' and i.total > i.paid and not ${notDueSql} and i.due_on < ${today}::date)
          + (select count(*) from book_doc d join customer zc on zc.id = d.customer_id
            where d.kind = 'invoice' and d.zoho_id is not null and d.balance > 0 and d.status not in ('void', 'draft')
              and d.due_date < ${today}::date))::int as "latePayments",
        ${refundsOwedCountSql}::int as refunds`,
  );
  return counted ?? { toConfirm: 0, toInvoice: 0, refunds: 0, latePayments: 0 };
}

// ---------------------------------------------------------------- the order's step

type LockedOrder = {
  id: number;
  code: string;
  status: OrderStatus;
  raisedBy: number;
  medrepId: number;
  heldFrom: OrderStatus | null;
  terms: PaymentTerms;
  days: number | null;
  total: number;
  customerId: number;
  invoiceFrom: InvoiceFrom;
  expectedOn: string | null;
  /** Agreed to be paid by this day: it is the due day. */
  payBy: string | null;
};

async function lockOrder(tx: Runner, id: number): Promise<LockedOrder> {
  const [order] = await rows<LockedOrder>(
    tx,
    sql`select id::int as id, code, status, raised_by::int as "raisedBy", medrep_id::int as "medrepId", held_from as "heldFrom",
        payment_terms as terms, payment_days::int as days, total::float8 as total, customer_id::int as "customerId",
        invoice_from as "invoiceFrom", ${day("expected_on")} as "expectedOn", ${day("pay_by")} as "payBy"
      from sales_order where id = ${id} for update`,
  );
  if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
  return order;
}

const notNow = (order: LockedOrder, me?: Me, action?: OrderAction) =>
  (me && action ? notSeated(me, order, action) : null) ??
  new Refusal(
    409,
    "not_now",
    `${order.code} is ${STATUS_LABEL[order.status]} now, so that can't be done. Reload it.`,
  );

function payable(input: { amount: number; paidOn: string }, field = "paidOn") {
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new Refusal(400, "invalid", "Type the amount received.", "amount");
  if (input.paidOn > todayManila())
    throw new Refusal(400, "invalid", "That day hasn't come yet.", field);
}

/** What the order's invoice holds: its lines split by VAT (a senior's or PWD's line exempt) and
 *  the delivery fee. The lines are kept as billed first (name, strength, form, VAT): an invoice
 *  never changes when Inventory renames a medicine or changes its VAT later. */
async function invoiceFigures(tx: Runner, orderId: number) {
  await tx.execute(
    sql`update order_item i set name_then = m.name, strength_then = m.strength, form_then = m.form,
        vat_then = case when i.relief then 'exempt' else m.vat end
      from medicine m where m.id = i.medicine_id and i.order_id = ${orderId}`,
  );
  const lines = await rows<{ amount: number; vat: Vat }>(
    tx,
    // A senior's or PWD's line is sold VAT-exempt (the law), whatever the medicine's own VAT.
    sql`select i.amount::float8 as amount, i.vat_then as vat
      from order_item i where i.order_id = ${orderId}`,
  );
  // Delivery is a service the company sells: VAT-able, on the same invoice.
  const [fee] = await rows<{ fee: number }>(
    tx,
    sql`select delivery_fee::float8 as fee from sales_order where id = ${orderId}`,
  );
  if (fee?.fee) lines.push({ amount: fee.fee, vat: "vat12" });
  return vatSplit(lines);
}

/** The next number in the company's own invoice series (its Company details). A company that
 *  hasn't set one yet bills nothing: no invoice goes out under another company's numbers. */
async function nextInvoiceCode(tx: Runner): Promise<string> {
  const series = (await companyInfo(tx)).invoiceSeries;
  if (!series)
    throw new Refusal(409, "no_series", "Type the company's invoice series in Company details (Admin) first.");
  await tx.execute(sql`insert into counter (name, value) values (${`invoice:${OWN}`}, 0) on conflict (name) do nothing`);
  const [next] = await rows<{ value: number }>(
    tx,
    sql`update counter set value = value + 1 where name = ${`invoice:${OWN}`} returning value::bigint::float8 as value`,
  );
  return invoiceCode(series, next?.value ?? 1);
}

const whenDue = (terms: string, due: string) =>
  terms === "days" ? `due on ${dated(due)}` : terms === "cod" ? "collected on delivery" : "paid in advance";

/** The points the customer used are paid on the invoice at once (once: an invoice made good
 *  again keeps the points payment it had). */
async function payPoints(
  tx: Runner,
  me: Me,
  order: LockedOrder,
  invoice: { id: number; code: string },
  today: string,
): Promise<void> {
  const [used] = await rows<{ points: number }>(
    tx,
    sql`select points_used::bigint::float8 as points from sales_order where id = ${order.id}`,
  );
  if (!used?.points || (await pointsPaid(tx, invoice.id)) > 0) return;
  await addPayment(
    tx,
    me,
    { id: invoice.id, customerId: order.customerId },
    {
      amount: used.points * POINT_CENTAVOS,
      method: "points",
      reference: `${used.points.toLocaleString("en-PH")} points`,
      paidOn: today,
    },
  );
  await logEvent(
    tx,
    order.id,
    me,
    "payment",
    `${used.points.toLocaleString("en-PH")} points (${peso(used.points * POINT_CENTAVOS)}) paid on ${invoice.code}.`,
  );
}

/** Makes the order's invoice under its company, numbered in that company's own series. */
async function issueInvoice(
  tx: Runner,
  me: Me,
  order: LockedOrder,
  today: string,
): Promise<{ id: number; code: string }> {
  // A locked period takes no new invoice (the audit of 22 Dec 2026, H2): the same refusal a
  // payment dated inside it gets.
  await assertOpen(tx, "invoice", today);
  const split = await invoiceFigures(tx, order.id);
  const code = await nextInvoiceCode(tx);
  const due = order.payBy ?? dueOn(order.terms, order.days, today, order.expectedOn);
  const [made] = await rows<{ id: number }>(
    tx,
    sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, vatable, vat, exempt, zero_rated, by_person)
      values (${code}, ${order.id}, ${order.customerId}, ${OWN}, ${order.terms}, ${today}::date, ${due}::date, ${order.total},
        ${split.vatable}, ${split.vat}, ${split.exempt}, ${split.zeroRated}, ${me.id})
      returning id::int as id`,
  );
  await logEvent(
    tx,
    order.id,
    me,
    "invoice",
    `Invoice ${code} made under ${invoiceFromLabel()}: ${peso(order.total)}, ${whenDue(order.terms, due)}.`,
    "invoiced",
  );
  const invoice = { id: made?.id as number, code };
  await payPoints(tx, me, order, invoice, today);
  return invoice;
}

/**
 * An order keeps one invoice. When its invoice was cancelled (the approval taken back, or the
 * order put back after a cancel) and Management approves it again, that invoice is made good
 * again as the order stands now: the same number (a new one only when the company changed), its
 * lines, total and due day afresh. Money received on it before counts on it again; money already
 * given back can't be undone, so such an order is placed again instead.
 */
async function reissueInvoice(
  tx: Runner,
  me: Me,
  order: LockedOrder,
  voided: { id: number; code: string; invoiceFrom: string; paid: number; refunded: number },
  today: string,
): Promise<{ id: number; code: string }> {
  if (voided.refunded > 0)
    throw new Refusal(
      409,
      "refunded",
      `Money was given back on ${order.code}'s cancelled invoice ${voided.code}: place a new order instead.`,
    );
  await assertOpen(tx, "invoice", today);
  const split = await invoiceFigures(tx, order.id);
  // Its own number again (one company, one series).
  const code = voided.code;
  const due = order.payBy ?? dueOn(order.terms, order.days, today, order.expectedOn);
  await tx.execute(
    sql`update invoice set code = ${code}, invoice_from = ${OWN}, terms = ${order.terms}, issued_on = ${today}::date,
        due_on = ${due}::date, total = ${order.total}, vatable = ${split.vatable}, vat = ${split.vat}, exempt = ${split.exempt},
        zero_rated = ${split.zeroRated}, status = case when paid >= ${order.total} and ${order.total} > 0 then 'paid' else 'open' end,
        cancelled_reason = null, cancelled_at = null, by_person = ${me.id}
      where id = ${voided.id}`,
  );
  const kept = voided.paid - (await notCashPaid(tx, voided.id));
  await logEvent(
    tx,
    order.id,
    me,
    "invoice",
    `Invoice ${code}${code !== voided.code ? ` (was ${voided.code})` : ""} made good again under ${invoiceFromLabel()}: ${peso(order.total)}, ${whenDue(order.terms, due)}.${kept > 0 ? ` ${peso(kept)} received before counts on it again.` : ""}`,
    "invoiced",
  );
  const invoice = { id: voided.id, code };
  await payPoints(tx, me, order, invoice, today);
  return invoice;
}

const NOT_CASH_SET = new Set<string>(NOT_CASH);

/** The bank, cash or e-wallet account money went into or out of: one of the books' money accounts
 *  (Banking), by name. None named: Zoho's own default (Undeposited Funds; Petty Cash for a refund). */
async function moneyAccountOf(tx: Runner, name?: string | null): Promise<string | null> {
  const asked = clean(name);
  if (!asked) return null;
  const [found] = await rows<{ name: string }>(
    tx,
    sql`select name from book_account where lower(name) = lower(${asked}) and active
      and type in (${sql.join(MONEY_TYPES.map((type) => sql`${type}`), sql`, `)}) limit 1`,
  );
  if (!found) throw new Refusal(400, "invalid", `"${asked}" isn't one of the bank, cash or e-wallet accounts.`, "moneyAccount");
  return found.name;
}

/** The accounts money can go into or out of, for the payment and refund forms. */
export async function moneyAccounts(db: Database, me: Me): Promise<MoneyAccounts> {
  allow(me, [...FINANCE_ROLES, ...CASE_AGENT_ROLES, "ceo", "admin"], "see the money accounts");
  const accounts = await rows<MoneyAccounts["accounts"][number]>(
    db,
    sql`select name, type from book_account where active and type in (${sql.join(MONEY_TYPES.map((type) => sql`${type}`), sql`, `)})
      order by case type when 'bank' then 0 when 'cash' then 1 else 2 end, lower(name)`,
  );
  return { accounts };
}

/** Refuses to take off or move money that is in a finished bank reconciliation (the books'
 *  documents have the same guard, books/bank.ts). */
async function guardCleared(tx: Runner, key: string): Promise<void> {
  const [cleared] = await rows<{ n: number }>(
    tx,
    sql`select count(*)::int as n from bank_cleared c join bank_reconciliation r on r.id = c.reconciliation_id and r.status = 'done' where c.entry_key = ${key}`,
  );
  if (cleared?.n) throw new Refusal(409, "reconciled", "It is in a bank reconciliation: undo that reconciliation first.");
}

/** Finance puts a payment (or a refund) on the account it really went through. */
export async function setMoneyAccount(
  db: Database,
  me: Me,
  what: { kind: "payment" | "refund"; id: number },
  name: string,
): Promise<void> {
  allow(me, FINANCE_ROLES, "change the account of a payment");
  await db.transaction(async (tx) => {
    const account = await moneyAccountOf(tx, name);
    if (!account) throw new Refusal(400, "invalid", "Pick the account.", "moneyAccount");
    const [found] = await rows<{ orderId: number; before: string | null; method: string; code: string }>(
      tx,
      what.kind === "payment"
        ? sql`select i.order_id::int as "orderId", p.money_account as before, p.method, i.code from payment p join invoice i on i.id = p.invoice_id where p.id = ${what.id} and p.active for update of p`
        : sql`select i.order_id::int as "orderId", r.money_account as before, r.method, i.code from refund r join invoice i on i.id = r.invoice_id where r.id = ${what.id} for update of r`,
    );
    if (!found) throw new Refusal(404, "not_found", `That ${what.kind} isn't here.`);
    if (NOT_CASH_SET.has(found.method)) throw new Refusal(409, "not_now", "It moved no money: it has no account.");
    // Ticked in a finished bank reconciliation: it stays on its account until that is undone.
    await guardCleared(tx, `crm:crm_${what.kind}:${what.id}`);
    if (what.kind === "payment") await tx.execute(sql`update payment set money_account = ${account} where id = ${what.id}`);
    else await tx.execute(sql`update refund set money_account = ${account} where id = ${what.id}`);
    await logEvent(
      tx,
      found.orderId,
      me,
      "payment",
      `The ${what.kind} on ${found.code} put on ${account}${found.before ? ` (was ${found.before})` : ""} by ${me.name}.`,
    );
  });
}

async function addPayment(
  tx: Runner,
  me: Me,
  invoice: { id: number; customerId: number },
  input: {
    amount: number;
    method: string;
    reference?: string | null;
    paidOn: string;
    note?: string | null;
    proofId?: number | null;
    moneyAccount?: string | null;
    payer?: "agency" | "patient" | null;
    bankCharges?: number | null;
    paymentGroupId?: string | null;
    taxAtc?: string | null;
    sawtForm?: "1702Q" | "2550Q" | null;
    deductionKind?: string | null;
  },
) {
  const into = NOT_CASH_SET.has(input.method) ? null : await moneyAccountOf(tx, input.moneyAccount);
  const bankCharges = NOT_CASH_SET.has(input.method) ? 0 : Math.max(0, Math.round(input.bankCharges ?? 0));
  if (bankCharges > 0 && bankCharges >= input.amount) {
    throw new Refusal(400, "invalid", "Bank charges must be less than the amount received.", "bankCharges");
  }
  // On a guarantee letter's order the money is the agency's, unless Finance says the patient paid
  // it (the rest of a letter paid short, Aryan 22 Nov). A PAP case's order has no lead_id, so the
  // order's own type says it is a guarantee letter's.
  const [road] = await rows<{ gl: boolean }>(
    tx,
    // The dues' own rule for a letter's order (its type, or the PAP case it came from), and the case
    // it was placed from.
    sql`select (${glOrderSql} or coalesce(l.road = 'gl', false)) as gl from invoice i join sales_order o on o.id = i.order_id left join lead l on l.id = o.lead_id where i.id = ${invoice.id}`,
  );
  const payer =
    input.method !== "points" && input.method !== "deduction" && road?.gl && input.payer !== "patient" ? "agency" : "customer";
  await tx.execute(
    sql`insert into payment (invoice_id, customer_id, amount, method, reference, paid_on, proof_id, note, by_person, payer, money_account, bank_charges, payment_group_id, tax_atc, sawt_form, deduction_kind)
      values (${invoice.id}, ${invoice.customerId}, ${input.amount}, ${input.method}, ${clean(input.reference)}, ${input.paidOn}::date,
        ${input.proofId ?? null}, ${clean(input.note)}, ${me.id}, ${payer}, ${into}, ${bankCharges}, ${clean(input.paymentGroupId)},
        ${clean(input.taxAtc)}, ${input.sawtForm ?? null}, ${input.deductionKind ?? null})`,
  );
  const [after] = await rows<{ paid: number; total: number }>(
    tx,
    sql`update invoice set paid = paid + ${input.amount}, status = case when paid + ${input.amount} >= total then 'paid' else 'open' end
      where id = ${invoice.id} returning paid::float8 as paid, total::float8 as total`,
  );
  return { left: (after?.total ?? 0) - (after?.paid ?? 0) };
}

/** A day as people write it: "Nov 15, 2026". */
const dated = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const how = (input: {
  amount: number;
  method: keyof typeof METHOD_LABEL;
  reference?: string | null;
  paidOn: string;
}) =>
  `${peso(input.amount)} by ${METHOD_LABEL[input.method].toLowerCase()}${clean(input.reference) ? ` (ref ${clean(input.reference)})` : ""} on ${dated(input.paidOn)}`;

/** An advance order: Finance has checked the slip and seen the money, so it records the payment
 *  and, once the whole amount is in, lets the order go to Dispatch. */
export async function confirmPayment(
  db: Database,
  me: Me,
  orderId: number,
  input: ConfirmPaymentInput,
): Promise<{ invoiceId: number; sent: boolean; left: number }> {
  allow(me, FINANCE_ROLES, "confirm a payment");
  if (!input.checked)
    throw new Refusal(
      400,
      "invalid",
      "Tick that you checked the proof and the money is in our account.",
      "checked",
    );
  const today = todayManila();
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (!orderActions(me, order).confirm_payment) throw notNow(order, me, "confirm_payment");
    // Its invoice was made when Management approved it. What it still waits for is what the
    // invoice still lacks: points are paid on it already, and money received before (an order
    // brought back after a cancel) counts, so the money is never taken in twice.
    const invoice = await invoiceOnApproval(tx, me, orderId);
    const [bill] = await rows<{ total: number; paid: number }>(
      tx,
      sql`select total::float8 as total, paid::float8 as paid from invoice where id = ${invoice.id}`,
    );
    const due = Math.max(0, (bill?.total ?? order.total) - (bill?.paid ?? 0));
    if (due > 0 || input.amount > 0) payable(input);
    // In Record payment's words (29 Nov, R5: the two windows behave as one).
    if (input.amount > due)
      throw new Refusal(
        400,
        "invalid",
        due === 0
          ? `${invoice.code} is paid already: confirm with 0.`
          : `${peso(input.amount - due)} more than the ${peso(due)} still owed: check the amount.`,
        "amount",
      );
    const [proof] = await rows<{ id: number }>(
      tx,
      sql`select id::int as id from order_file where order_id = ${orderId} and active and kind = 'payment_proof' order by at desc, id desc limit 1`,
    );
    if (!proof && !clean(input.reference) && input.amount > 0)
      throw new Refusal(
        400,
        "invalid",
        "There is no proof of payment on the order. Add the slip, or type the bank reference you checked.",
        "reference",
      );
    const left = due - input.amount;
    // Paid first means paid whole (Aryan, 23 Nov: "it goes to Dispatch only once the whole money
    // is in"): a part is put on the invoice and the order stays with Finance for the rest. It used
    // to go to Dispatch with the rest left in Due payments.
    if (left > 0) {
      await addPayment(
        tx,
        me,
        { id: invoice.id, customerId: order.customerId },
        { ...input, proofId: proof?.id ?? null },
      );
      await logEvent(
        tx,
        orderId,
        me,
        "payment",
        `Part of the payment received: ${how(input)}${proof ? ", proof of payment on file" : ""}. ${peso(left)} still to come: it stays with Finance until the whole amount is in.${clean(input.note) ? ` ${clean(input.note)}` : ""}`,
      );
      return { invoiceId: invoice.id, sent: false, left };
    }
    await tx.execute(
      sql`update sales_order set status = 'ready_for_dispatch', finance_checked_at = now(), finance_checked_by = ${me.id},
          held_from = null, held_role = null, flag_reason = null, updated_at = now() where id = ${orderId}`,
    );
    await logEvent(
      tx,
      orderId,
      me,
      "status",
      `Payment checked: ${input.amount > 0 ? how(input) : `already paid on ${invoice.code}`}${proof ? ", proof of payment on file" : ""}. It goes to Dispatch.${clean(input.note) ? ` ${clean(input.note)}` : ""}`,
      "finance_verified",
    );
    if (input.amount > 0)
      await addPayment(
        tx,
        me,
        { id: invoice.id, customerId: order.customerId },
        { ...input, proofId: proof?.id ?? null },
      );
    await logEvent(tx, orderId, me, "payment", `Paid in full (invoice ${invoice.code}).`, "paid");
    return { invoiceId: invoice.id, sent: true, left: 0 };
  });
}

/** The order's invoice as Management approves it (Aryan, 17 Nov: the invoice is made when
 *  Management approves), or as Finance or an Online case lets an older order go: the one it has
 *  already, its cancelled one made good again, or a new one in its company's series. */
export async function invoiceOnApproval(
  tx: Runner,
  me: Me,
  orderId: number,
): Promise<{ id: number; code: string }> {
  const [kept] = await rows<{ id: number; code: string }>(
    tx,
    sql`select id::int as id, code from invoice where order_id = ${orderId} and status <> 'cancelled'`,
  );
  if (kept) return kept;
  const order = await lockOrder(tx, orderId);
  const [voided] = await rows<{ id: number; code: string; invoiceFrom: string; paid: number; refunded: number }>(
    tx,
    sql`select id::int as id, code, invoice_from as "invoiceFrom", paid::float8 as paid, refunded::float8 as refunded
      from invoice where order_id = ${orderId} and status = 'cancelled' for update`,
  );
  return voided
    ? reissueInvoice(tx, me, order, voided, todayManila())
    : issueInvoice(tx, me, order, todayManila());
}

/** An unpaid invoice follows the order's details changed before Finance's check: its terms and
 *  due day, and its company (with a number in that company's series) when that changed. */
export async function refreshInvoice(tx: Runner, me: Me, orderId: number): Promise<void> {
  const order = await lockOrder(tx, orderId);
  const [invoice] = await rows<{ id: number; code: string; invoiceFrom: string; issuedOn: string; dueOn: string; terms: string }>(
    tx,
    sql`select id::int as id, code, invoice_from as "invoiceFrom", ${day("issued_on")} as "issuedOn", ${day("due_on")} as "dueOn", terms
      from invoice where order_id = ${orderId} and status <> 'cancelled' for update`,
  );
  if (!invoice) return;
  const due = order.payBy ?? dueOn(order.terms, order.days, invoice.issuedOn, order.expectedOn);
  // One company per database: an invoice keeps its number; its terms and due day follow.
  const code = invoice.code;
  if (due === invoice.dueOn && order.terms === invoice.terms) return;
  await tx.execute(
    sql`update invoice set terms = ${order.terms}, due_on = ${due}::date where id = ${invoice.id}`,
  );
  await logEvent(
    tx,
    orderId,
    me,
    "invoice",
    `Invoice ${code} follows the new details: ${order.terms === "days" ? `due on ${dated(due)}` : order.terms === "cod" ? "collected on delivery" : "paid in advance"}.`,
  );
}

/** A credit or cash-on-delivery order: Finance looks at what the customer owes and lets the
 *  order go to Dispatch with the invoice Management's approval made. The money comes later. */
export async function makeInvoice(
  db: Database,
  me: Me,
  orderId: number,
  input: { note?: string | null },
): Promise<{ invoiceId: number }> {
  allow(me, FINANCE_ROLES, "make an invoice");
  const today = todayManila();
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (!orderActions(me, order).make_invoice) throw notNow(order, me, "make_invoice");
    await tx.execute(
      sql`update sales_order set status = 'ready_for_dispatch', finance_checked_at = now(), finance_checked_by = ${me.id},
          held_from = null, held_role = null, flag_reason = null, updated_at = now() where id = ${orderId}`,
    );
    // A guarantee letter's order names its way as any other does (29 Nov, the full check: its line
    // said "the customer pays 60 days after delivery"; Aryan: "it is just one way").
    const [letter] = await rows<{ agency: string | null }>(
      tx,
      sql`select ${glAgencySql} as agency from sales_order o where o.id = ${orderId} and ${glOrderSql}`,
    );
    const pays = letter
      ? letterWay(agencyShort(letter.agency))
      : `the customer ${
          order.terms === "days" ? order.payBy ? `pays by ${order.payBy}` : `pays ${order.days} days after delivery` : "pays on delivery"
        }`;
    await logEvent(
      tx,
      orderId,
      me,
      "status",
      `Checked by Finance: ${pays}. It goes to Dispatch.${clean(input.note) ? ` ${clean(input.note)}` : ""}`,
      "finance_verified",
    );
    // Made when Management approved; an order approved before that rule gets it now.
    const invoice = await invoiceOnApproval(tx, me, orderId);
    return { invoiceId: invoice.id };
  });
}

/**
 * An Online case's order needs no check, or Management has passed it: it gets its invoice and
 * goes to Dispatch. Finance doesn't stop it: the case's agent records the money received (in
 * advance, or after the delivery) and Finance sees every payment and its proof.
 */
export async function clearCaseOrder(
  tx: Runner,
  me: Me,
  orderId: number,
  cleared?: string,
): Promise<{ invoiceId: number }> {
  const order = await lockOrder(tx, orderId);
  const today = todayManila();
  const [place] = await rows<{ id: number }>(
    tx,
    sql`select id::int as id from warehouse where active and kind = 'own' order by is_default desc, id limit 1`,
  );
  await tx.execute(
    sql`update sales_order set status = 'ready_for_dispatch', warehouse_id = coalesce(warehouse_id, ${place?.id ?? null}),
        approved_at = coalesce(approved_at, now()), held_from = null, held_role = null, flag_reason = null, updated_at = now()
      where id = ${orderId}`,
  );
  // Nothing to check: say so on the timeline, in the place Management's approval would be.
  if (cleared) await logEvent(tx, orderId, me, "status", cleared, "approved");
  const invoice = await invoiceOnApproval(tx, me, orderId);
  return { invoiceId: invoice.id };
}

/** When an order is cancelled its invoice is too; money already received is owed back. */
export async function cancelInvoiceOf(
  tx: Runner,
  me: Me,
  orderId: number,
  reason: string | null,
): Promise<void> {
  const [invoice] = await rows<{
    id: number;
    code: string;
    paid: number;
    refunded: number;
    status: string;
    issuedOn: string;
  }>(
    tx,
    sql`select id::int as id, code, paid::float8 as paid, refunded::float8 as refunded, status, ${day("issued_on")} as "issuedOn" from invoice where order_id = ${orderId} for update`,
  );
  if (!invoice || invoice.status === "cancelled") return;
  // An invoice inside a locked period stays as the books closed it (the audit of 22 Dec 2026, H2).
  await assertOpen(tx, "invoice", invoice.issuedOn);
  await tx.execute(
    sql`update invoice set status = 'cancelled', cancelled_reason = ${reason}, cancelled_at = now() where id = ${invoice.id}`,
  );
  // The customer's credit used on it goes back to their credit.
  const credit = await releaseCredit(tx, me, invoice.id);
  // Points paid on it go back to the customer's points, not as money.
  const owed = invoice.paid - credit - invoice.refunded - (await notCashPaid(tx, invoice.id));
  await logEvent(
    tx,
    orderId,
    me,
    "invoice",
    `Invoice ${invoice.code} cancelled.${credit > 0 ? ` ${peso(credit)} of the customer's credit used on it is theirs again.` : ""}${owed > 0 ? ` ${peso(owed)} was received for it: Finance gives it back (Refunds owed).` : ""}`,
  );
}

// ---------------------------------------------------------------- money after the invoice

async function lockInvoice(tx: Runner, id: number) {
  const [invoice] = await rows<{
    id: number;
    code: string;
    orderId: number;
    customerId: number;
    total: number;
    paid: number;
    refunded: number;
    status: "open" | "paid" | "cancelled";
  }>(
    tx,
    sql`select id::int as id, code, order_id::int as "orderId", customer_id::int as "customerId", total::float8 as total,
        paid::float8 as paid, refunded::float8 as refunded, status from invoice where id = ${id} for update`,
  );
  if (!invoice) throw new Refusal(404, "not_found", "That invoice doesn't exist.");
  return invoice;
}

/**
 * Money received against an invoice: a credit customer paying, the cash on delivery, a guarantee
 * letter's agency, or the rest of an advance. Never more than still owed (29 Nov, Aryan: "this is the
 * main thing of the whole business"). Less is a part payment: the rest stays owed, unless it is a
 * guarantee letter's and Finance chose to let the rest go (`rest: "let_go"`, the agency paid less):
 * then the rest is let go by the company and the invoice is settled. Any other order's rest stays
 * owed; nothing is let go from here.
 */
export async function recordPayment(
  db: Database,
  me: Me,
  invoiceId: number,
  input: PaymentInput,
): Promise<void> {
  // Finance records the money received, an Online case's order's too (Aryan, 19 Nov: Online
  // orders go the way every channel's do).
  allow(me, FINANCE_ROLES, "record a payment");
  // Nothing in cash is fine when the whole of it is tax withheld or a deduction, or a guarantee
  // letter's rest let go (the agency paid short and its money was recorded before).
  const noCash =
    input.amount === 0 &&
    ((input.withheld ?? 0) > 0 || (input.deducted ?? 0) > 0 || (input.retention ?? 0) > 0 || input.rest === "let_go");
  if (noCash) {
    if (input.paidOn > todayManila()) throw new Refusal(400, "invalid", "That day hasn't come yet.", "paidOn");
  } else payable(input);
  await db.transaction(async (tx) => {
    // A locked period takes no more money (the books' Transaction locking), the CRM's own too.
    await assertOpen(tx, "customer_payment", input.paidOn);
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status === "cancelled")
      throw new Refusal(
        409,
        "not_now",
        `Invoice ${invoice.code} was cancelled, so nothing is owed on it.`,
      );
    const owed = invoice.total - invoice.paid;
    if (owed <= 0)
      throw new Refusal(409, "not_now", `Invoice ${invoice.code} is already paid in full.`);
    const [cod] = await rows<{ waiting: boolean; awaiting: boolean; patient: boolean; gl: boolean }>(
      tx,
      // A guarantee letter's order as the dues read it (its type, or the PAP case it came from).
      sql`select (i.terms = 'cod' and o.status <> 'completed') as waiting, ${awaitingPaymentSql} as awaiting,
          (c.kind = 'patient') as patient, ${glOrderSql} as gl
        from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id where i.id = ${invoice.id}`,
    );
    if (cod?.waiting)
      throw new Refusal(
        409,
        "not_now",
        `${invoice.code} is cash on delivery: record the money once the goods are delivered.`,
      );
    // Paid in advance: the money is taken in once, with Finance's payment check on the order.
    if (cod?.awaiting)
      throw new Refusal(
        409,
        "not_now",
        `${invoice.code} is paid in advance: confirm the money on the order's payment check.`,
      );
    const withheld = Math.max(0, Math.round(input.withheld ?? 0));
    const deducted = Math.max(0, Math.round(input.deducted ?? 0));
    const retention = Math.max(0, Math.round(input.retention ?? 0));
    // A patient pays in money (29 Nov, the full check: Record payment for a patient's cash offered BIR
    // 2307 codes, retention and deductions): a business's tax withheld, a hospital's retention and
    // a buyer's deductions aren't a patient's. Only a guarantee letter's shortfall may be let go.
    if (cod?.patient) {
      if (withheld || clean(input.taxAtc) || clean(input.form2307))
        throw new Refusal(400, "invalid", "A patient doesn't withhold tax: record only the money they paid.", "withheld");
      if (retention)
        throw new Refusal(400, "invalid", "A patient's payment has no retention: record only the money they paid.", "retention");
      if (deducted && input.deductionKind !== "gl_waived")
        throw new Refusal(400, "invalid", "A patient's payment has no deductions: record only the money they paid.", "deducted");
    }
    // Only a guarantee letter's shortfall is let go, and only on its own order (29 Nov: any other
    // order's rest stays owed; nothing is written off from Record payment).
    if (!cod?.gl && (input.rest === "let_go" || (deducted && input.deductionKind === "gl_waived")))
      throw new Refusal(
        400,
        "invalid",
        "Only a guarantee letter's rest can be let go: on this order the rest stays owed.",
        input.rest === "let_go" ? "rest" : "deductionKind",
      );
    const rawAtc = clean(input.taxAtc)?.toUpperCase() ?? null;
    if (rawAtc && !(rawAtc in CWT_STATUTORY_BP)) {
      throw new Refusal(400, "invalid", `Unknown BIR ATC code: ${rawAtc}.`, "taxAtc");
    }
    // Never more than still owed: said with how much more, so the amount is checked (29 Nov).
    const settles = input.amount + withheld + deducted + retention;
    if (settles > owed)
      throw new Refusal(
        400,
        "invalid",
        `${peso(settles - owed)} more than the ${peso(owed)} still owed: check the amount.`,
        retention ? "retention" : deducted ? "deducted" : withheld ? "withheld" : "amount",
      );
    // A letter's rest let go, when Finance chose it: what this payment leaves owed.
    const letGo = input.rest === "let_go" ? owed - settles : 0;
    if (noCash && settles + letGo === 0)
      throw new Refusal(400, "invalid", "Type the amount received.", "amount");
    if (withheld && !clean(input.form2307))
      throw new Refusal(400, "invalid", "Type the BIR Form 2307's number for the tax withheld.", "form2307");
    if (deducted && !input.deductionKind)
      throw new Refusal(400, "invalid", "Say why they deducted it.", "deductionKind");
    if (input.proofId) {
      const [proof] = await rows<{ id: number }>(
        tx,
        sql`select id::int as id from order_file where id = ${input.proofId} and order_id = ${invoice.orderId} and kind = 'payment_proof' and active`,
      );
      if (!proof)
        throw new Refusal(400, "invalid", "That proof of payment isn't on this order.", "proofId");
    }
    let left = owed;
    if (!noCash) ({ left } = await addPayment(tx, me, invoice, input));
    // The tax withheld settles the invoice as well (Zoho kept it on the payment).
    if (withheld)
      ({ left } = await addPayment(tx, me, invoice, {
        amount: withheld,
        method: "withholding",
        reference: clean(input.form2307),
        paidOn: input.paidOn,
        note: rawAtc ? `ATC ${rawAtc}` : null,
        proofId: null,
        taxAtc: rawAtc,
        sawtForm: rawAtc ? sawtFormForAtc(rawAtc) : "1702Q",
        paymentGroupId: input.paymentGroupId,
      }));
    // 1% hospital / government retention security deposit: settles normal AR into Retention Receivable.
    if (retention)
      ({ left } = await addPayment(tx, me, invoice, {
        amount: retention,
        method: "deduction",
        reference: clean(input.retentionRef),
        paidOn: input.paidOn,
        note: DEDUCTION_LABEL.retention,
        proofId: null,
        deductionKind: "retention",
        paymentGroupId: input.paymentGroupId,
      }));
    // What the customer deducted (a chain's near-expiry return kept, a listing fee…) settles the
    // invoice too, never as cash.
    if (deducted) {
      ({ left } = await addPayment(tx, me, invoice, {
        amount: deducted,
        method: "deduction",
        reference: clean(input.deductionRef),
        paidOn: input.paidOn,
        note: DEDUCTION_LABEL[input.deductionKind as DeductionKind],
        proofId: null,
        deductionKind: input.deductionKind,
        paymentGroupId: input.paymentGroupId,
      }));
    }
    // A guarantee letter's rest let go, as Finance chose it (the agency paid less): settled by the
    // company, never as money (the existing "Guarantee letter shortfall let go").
    if (letGo > 0)
      ({ left } = await addPayment(tx, me, invoice, {
        amount: letGo,
        method: "deduction",
        reference: null,
        paidOn: input.paidOn,
        note: DEDUCTION_LABEL.gl_waived,
        proofId: null,
        deductionKind: "gl_waived",
        paymentGroupId: input.paymentGroupId,
      }));
    const waived = (input.deductionKind === "gl_waived" ? deducted : 0) + letGo;
    await logEvent(
      tx,
      invoice.orderId,
      me,
      "payment",
      `${noCash ? "Nothing in cash" : `${how(input)}${input.payer === "patient" ? " (paid by the patient)" : ""}${input.bankCharges ? ` (less ${peso(input.bankCharges)} bank fee)` : ""}`}${withheld ? `, and ${peso(withheld)} tax withheld (Form 2307 ${clean(input.form2307)}${rawAtc ? `, ${rawAtc}` : ""})` : ""}${retention ? `, and ${peso(retention)} held as retention` : ""}${
        deducted && input.deductionKind !== "gl_waived"
          ? `, and ${peso(deducted)} deducted by the customer (${DEDUCTION_LABEL[input.deductionKind as DeductionKind].toLowerCase()}${clean(input.deductionRef) ? `, memo ${clean(input.deductionRef)}` : ""})`
          : ""
      }${
        // The company lets a guarantee letter's shortfall go: nobody deducted it.
        waived ? `, and ${peso(waived)} let go by the company (the guarantee letter was paid short)` : ""
      } ${noCash && !withheld && !retention && waived ? "on" : "received for"} ${invoice.code}. ${
        // A part payment said as one: the rest stays owed (29 Nov: it was taken without a word).
        left > 0 ? `A part payment: ${peso(left)} still owed.` : waived ? "Settled: the rest let go." : "Paid in full."
      }`,
      left > 0 ? null : "paid",
    );
    if (left === 0) {
      // Delivered and nothing owed: complete. Paid in full, or settled when a letter's rest was let
      // go (29 Nov, R5: it read "delivered and paid" on 2MG-500036, ₱15.59 let go).
      const [order] = await rows<{ status: string; letGo: number }>(
        tx,
        sql`select o.status, ${letGoSql}::int as "letGo" from invoice i join sales_order o on o.id = i.order_id where i.id = ${invoice.id}`,
      );
      if (order?.status === "completed")
        await logEvent(tx, invoice.orderId, me, "status", completedLine(order.letGo), "completed");
    }
    await settleOrderPoints(tx, invoice.orderId);
  });
}

/** What was paid on an invoice with points (given back as points, never as money). */
/** Paid on an invoice without cash (points, tax withheld): never given back as money. */
async function notCashPaid(tx: Runner, invoiceId: number): Promise<number> {
  const [found] = await rows<{ amount: number }>(
    tx,
    sql`select coalesce(sum(amount), 0)::float8 as amount from payment where invoice_id = ${invoiceId} and active and method in ('points', 'withholding', 'credit', 'deduction')`,
  );
  return found?.amount ?? 0;
}

async function pointsPaid(tx: Runner, invoiceId: number): Promise<number> {
  const [found] = await rows<{ amount: number }>(
    tx,
    sql`select coalesce(sum(amount), 0)::float8 as amount from payment where invoice_id = ${invoiceId} and active and method = 'points'`,
  );
  return found?.amount ?? 0;
}

/** A payment recorded by mistake is taken off, with why. It stays in the history. */
export async function removePayment(
  db: Database,
  me: Me,
  paymentId: number,
  reason: string | null,
  group = false,
): Promise<void> {
  allow(me, FINANCE_ROLES, "take off a payment");
  const why = clean(reason);
  if (!why) throw new Refusal(400, "invalid", "Say why it is taken off.", "reason");
  await db.transaction(async (tx) => {
    const [payment] = await rows<{
      id: number;
      invoiceId: number;
      amount: number;
      method: keyof typeof METHOD_LABEL;
      paidOn: string;
      active: boolean;
      paymentGroupId: string | null;
    }>(
      tx,
      sql`select id::int as id, invoice_id::int as "invoiceId", amount::float8 as amount, method, ${day("paid_on")} as "paidOn", active, payment_group_id as "paymentGroupId" from payment where id = ${paymentId} for update`,
    );
    if (!payment?.active) throw new Refusal(404, "not_found", "That payment isn't there any more.");
    const targets =
      group && payment.paymentGroupId
        ? await rows<{ id: number; amount: number; method: keyof typeof METHOD_LABEL; paidOn: string }>(
            tx,
            sql`select id::int as id, amount::float8 as amount, method, ${day("paid_on")} as "paidOn"
                from payment where invoice_id = ${payment.invoiceId} and payment_group_id = ${payment.paymentGroupId} and active order by id for update`,
          )
        : [payment];
    for (const row of targets) {
      await assertOpen(tx, "customer_payment", row.paidOn);
      await guardCleared(tx, `crm:crm_payment:${row.id}`);
      if (row.method === "points")
        throw new Refusal(
          409,
          "not_now",
          "Points paid on an order come back only when the order is cancelled.",
        );
    }
    const invoice = await lockInvoice(tx, payment.invoiceId);
    if (invoice.status === "cancelled")
      throw new Refusal(
        409,
        "not_now",
        `Invoice ${invoice.code} was cancelled: give the money back from Refunds owed instead.`,
      );
    const totalRemoved = targets.reduce((sum, r) => sum + r.amount, 0);
    const ids = sql.join(targets.map((r) => sql`${r.id}`), sql`, `);
    await tx.execute(
      sql`update payment set active = false, removed_reason = ${why}, removed_by = ${me.id}, removed_at = now() where id in (${ids})`,
    );
    await tx.execute(
      sql`update invoice set paid = paid - ${totalRemoved}, status = 'open' where id = ${invoice.id}`,
    );
    const detailText =
      targets.length > 1
        ? `Collection slip (${targets.length} entries, total ${peso(totalRemoved)}) taken off ${invoice.code}: ${why}. ${peso(invoice.total - invoice.paid + totalRemoved)} owed now.`
        : `Payment of ${peso(payment.amount)} (${METHOD_LABEL[payment.method].toLowerCase()}, ${dated(payment.paidOn)}) taken off ${invoice.code}: ${why}. ${peso(invoice.total - invoice.paid + payment.amount)} owed now.`;
    await logEvent(tx, invoice.orderId, me, "payment", detailText);
    await settleOrderPoints(tx, invoice.orderId);
  });
}

/** Money given back for an order that was cancelled after the customer paid. */
export async function recordRefund(
  db: Database,
  me: Me,
  invoiceId: number,
  input: RefundInput,
): Promise<void> {
  allow(me, FINANCE_ROLES, "record a refund");
  payable({ amount: input.amount, paidOn: input.refundedOn }, "refundedOn");
  // Money sent back through a bank, an e-wallet or a check has its reference number (Aryan, 23 Nov:
  // "a refund needs its reference"); cash given by hand has none, nor money kept as credit.
  if (["bank", "ewallet", "check"].includes(input.method) && !clean(input.reference))
    throw new Refusal(
      400,
      "invalid",
      input.method === "check"
        ? "Type the check's number and bank: a refund needs its reference."
        : "Type the bank or GCash reference of the refund.",
      "reference",
    );
  await db.transaction(async (tx) => {
    await assertOpen(tx, "refund", input.refundedOn);
    const invoice = await lockInvoice(tx, invoiceId);
    // A cancelled order gives back what came in; a return gives back what was paid beyond the
    // bill it left (never the points).
    const cash = invoice.paid - invoice.refunded - (await notCashPaid(tx, invoice.id));
    const owed =
      invoice.status === "cancelled"
        ? cash
        : Math.min(cash, invoice.paid - invoice.refunded - invoice.total);
    if (invoice.status !== "cancelled" && owed <= 0)
      throw new Refusal(
        409,
        "not_now",
        `Nothing was paid beyond invoice ${invoice.code}: there is nothing to give back.`,
      );
    if (owed <= 0)
      throw new Refusal(
        409,
        "not_now",
        `Everything received for ${invoice.code} has already been given back.`,
      );
    if (input.amount > owed)
      throw new Refusal(400, "invalid", `That is more than the ${peso(owed)} owed back.`, "amount");
    await tx.execute(
      sql`insert into refund (invoice_id, amount, method, reference, refunded_on, note, by_person, money_account)
        values (${invoice.id}, ${input.amount}, ${input.method}, ${clean(input.reference)}, ${input.refundedOn}::date, ${clean(input.note)}, ${me.id},
          ${input.method === "credit" ? null : await moneyAccountOf(tx, input.moneyAccount)})`,
    );
    await tx.execute(
      sql`update invoice set refunded = refunded + ${input.amount} where id = ${invoice.id}`,
    );
    const left = owed - input.amount;
    await logEvent(
      tx,
      invoice.orderId,
      me,
      "payment",
      input.method === "credit"
        ? `${peso(input.amount)} kept as the customer's credit for their next invoice, not given back as money.${left > 0 ? ` ${peso(left)} still to settle.` : ""}`
        : `Given back to the customer: ${how({ ...input, paidOn: input.refundedOn })}.${left > 0 ? ` ${peso(left)} still to give back.` : ""}`,
    );
  });
}

// ---------------------------------------------------------------- lists

const TABS: Record<InvoiceTab, (today: string) => SQL> = {
  all: () => sql`true`,
  unpaid: () => sql`i.status = 'open'`,
  overdue: overdue,
  paid: () => sql`i.status = 'paid'`,
  cancelled: () => sql`i.status = 'cancelled'`,
};

export async function listInvoices(
  db: Database,
  me: Me,
  filter: { tab?: string; q?: string; customer?: number; page?: number },
): Promise<InvoiceList> {
  allow(me, FINANCE_READ_ROLES, "see invoices");
  const today = todayManila();
  const tab: InvoiceTab = filter.tab && filter.tab in TABS ? (filter.tab as InvoiceTab) : "all";
  const page = Math.max(1, Math.floor(filter.page ?? 1) || 1);
  const narrowed: SQL[] = [];
  if (filter.customer) narrowed.push(sql`i.customer_id = ${filter.customer}`);
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    narrowed.push(
      sql`(lower(i.code) like ${like} or lower(o.code) like ${like} or lower(c.name) like ${like})`,
    );
  }
  const scope = narrowed.length ? sql.join(narrowed, sql` and `) : sql`true`;
  const where = sql`${scope} and ${TABS[tab](today)}`;
  const [found, counted, sums, customer] = await Promise.all([
    rows<InvoiceSql>(
      db,
      sql`select ${invoiceColumns} ${invoiceFrom} where ${where} order by i.issued_on desc, i.id desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    ),
    rows<Record<InvoiceTab, number>>(
      db,
      sql`select count(*)::int as "all", count(*) filter (where ${TABS.unpaid(today)})::int as unpaid,
          count(*) filter (where ${TABS.overdue(today)})::int as overdue, count(*) filter (where ${TABS.paid(today)})::int as paid,
          count(*) filter (where ${TABS.cancelled(today)})::int as cancelled
        ${invoiceFrom} where ${scope}`,
    ),
    // Still owed by finance/dues.ts's rule, as Money to collect says it (29 Nov): advance pay that
    // Finance hasn't checked yet isn't owed till then, said apart.
    rows<{ total: number; balance: number; checking: number }>(
      db,
      sql`select coalesce(sum(i.total), 0)::float8 as total,
          coalesce(sum(i.total - i.paid + i.refunded) filter (where i.status <> 'cancelled' and not ${awaitingPaymentSql}), 0)::float8 as balance,
          coalesce(sum(i.total - i.paid) filter (where i.status = 'open' and ${awaitingPaymentSql}), 0)::float8 as checking
        ${invoiceFrom} where ${where}`,
    ),
    filter.customer
      ? rows<{ id: number; name: string }>(
          db,
          sql`select id::int as id, name from customer where id = ${filter.customer}`,
        )
      : Promise.resolve([]),
  ]);
  const counts = counted[0] ?? { all: 0, unpaid: 0, overdue: 0, paid: 0, cancelled: 0 };
  return {
    tab,
    counts,
    rows: found.map((row) => shown(row, today)),
    total: counts[tab],
    page,
    pageSize: PAGE,
    sums: sums[0] ?? { total: 0, balance: 0, checking: 0 },
    customer: customer[0] ?? null,
  };
}

export async function invoiceDetail(db: Database, me: Me, id: number): Promise<InvoiceDetail> {
  // The MedRep, the team lead and the Online desk read the invoice of an order they may read.
  if (!FINANCE_READ_ROLES.includes(me.role)) {
    const [own] = await rows<{ orderId: number }>(
      db,
      sql`select order_id::int as "orderId" from invoice where id = ${id}`,
    );
    if (!own || !(await mayReadOrder(db, me, own.orderId)))
      allow(me, FINANCE_READ_ROLES, "see invoices");
  }
  const today = todayManila();
  const [invoice] = await rows<InvoiceSql & Omit<InvoiceDetail["invoice"], keyof InvoiceRow>>(
    db,
    sql`select ${invoiceColumns}, i.credited::float8 as credited, i.vatable::float8 as vatable, i.vat::float8 as vat, i.exempt::float8 as exempt, i.zero_rated::float8 as "zeroRated",
        o.payment_days::int as "paymentDays", ${awaitingPaymentSql} as "awaitingCheck", rep.name as medrep, nullif(concat_ws(', ', c.address, c.city), '') as "customerAddress",
        c.tin as "customerTin", o.customer_po as "customerPo", o.delivery_address as "deliveryAddress",
        who.name as by, ${iso("i.at")} as at, i.cancelled_reason as "cancelledReason", o.delivery_fee::float8 as "deliveryFee",
        c.phone as "customerPhone", o.receiver, doc.name as doctor,
        rep.name as salesperson, o.payment_term as "paymentTerm",
        case when o.relief_kind is not null then json_build_object('kind', o.relief_kind, 'idNo', o.relief_id_no, 'name', o.relief_name) end as relief,
        case when l.source is null then 'MedRep order' else l.source end as source
      ${invoiceFrom} join person rep on rep.id = o.medrep_id join person who on who.id = i.by_person
        left join channel ch on ch.id = o.channel_id left join customer doc on doc.id = o.doctor_id
        left join lead l on l.id = o.lead_id
      where i.id = ${id}`,
  );
  if (!invoice) throw new Refusal(404, "not_found", "That invoice doesn't exist.");
  const [items, money, proofs, company] = await Promise.all([
    rows<InvoiceDetail["items"][number]>(
      db,
      sql`select i.id::int as id, coalesce(i.name_then, m.name) || coalesce(' ' || coalesce(i.strength_then, m.strength), '') as medicine,
          i.qty::int as qty, m.unit, i.unit_price::float8 as "unitPrice", i.amount::float8 as amount,
          coalesce(i.vat_then, m.vat) as vat, i.free, coalesce(i.strength_then, m.strength) as strength,
          coalesce(i.form_then, m.form) as form, i.relief
        from order_item i join medicine m on m.id = i.medicine_id where i.order_id = ${invoice.orderId} order by i.id`,
    ),
    orderMoney(db, invoice.orderId),
    rows<Omit<OrderPaper, "kindLabel">>(
      db,
      sql`select f.id::int as id, f.kind, f.name, f.mime, f.size::int as size, p.name as by, ${iso("f.at")} as at
        from order_file f join person p on p.id = f.by_person
        where f.order_id = ${invoice.orderId} and f.active and f.kind = 'payment_proof' order by f.at, f.id`,
    ),
    companyInfo(db),
  ]);
  const { delivered, awaiting: _awaiting, ...rest } = invoice;
  const acts = FINANCE_ROLES.includes(me.role);
  // What Finance still gives back as money, as Refunds owed counts it: a cancelled invoice's
  // money, or money paid beyond a bill a return lowered (never points, credit, tax withheld).
  const notCash = money.payments
    .filter((payment) => payment.active && NOT_CASH_SET.has(payment.method))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const cashKept = invoice.paid - invoice.refunded - notCash;
  const refundOwed = Math.max(
    0,
    invoice.status === "cancelled" ? cashKept : Math.min(cashKept, invoice.paid - invoice.refunded - invoice.total),
  );
  const source = rest.source;
  return {
    invoice: {
      ...rest,
      ...shown(invoice, today),
      refundOwed,
      source:
        source && source !== "MedRep order" && source in SOURCE_LABEL
          ? `${SOURCE_LABEL[source as LeadSource]} enquiry`
          : "MedRep order",
    },
    company,
    items,
    payments: money.payments,
    refunds: money.refunds,
    proofs: proofs.map((paper) => ({ ...paper, kindLabel: PAPER_LABEL[paper.kind] })),
    can: {
      pay:
        acts &&
        invoice.status === "open" &&
        !(invoice.terms === "cod" && !(invoice as { delivered?: boolean }).delivered) &&
        // Paid in advance and not checked yet: Finance confirms it on the order's payment check.
        !(invoice as { awaitingCheck?: boolean }).awaitingCheck,
      removePayment: acts && invoice.status !== "cancelled",
      refund: acts && refundOwed > 0,
    },
  };
}

/** The days a list of money is read for (Money received, Payments received, the CEO's Collected
 *  card): days picked (from–to) read as the CEO's Home reads them, so a card's head and the list it
 *  opens are the same days (a whole month, or this month so far, is that month; other days a range,
 *  a year at most); else the month asked; else this month. `within` narrows a day column to them. */
function moneyDays(asked: { month?: string | null; from?: string | null; to?: string | null }) {
  const today = todayManila();
  const picked = asked.from && asked.to ? periodFacts({ from: asked.from, to: asked.to }) : null;
  const range = picked?.range ?? null;
  const month = range
    ? range.to.slice(0, 7)
    : picked
      ? picked.month
      : /^\d{4}-\d{2}$/.test(asked.month ?? "")
        ? (asked.month as string)
        : today.slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  return {
    today,
    month,
    monthLabel: new Date(Date.UTC(year ?? 2026, (number ?? 1) - 1, 1)).toLocaleString("en-PH", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
    range: range ? { from: range.from, to: range.to, label: range.label } : null,
    within: (column: SQL) =>
      range ? sql`${column} between ${range.from}::date and ${range.to}::date` : sql`to_char(${column}, 'YYYY-MM') = ${month}`,
  };
}

/** Settled without money (the NOT_CASH ways), as a list for SQL. */
const notCashList = sql.join(
  NOT_CASH.map((one) => sql`${one}`),
  sql`, `,
);

/** Payments received in a month (Manila), or in days picked, newest first. `money`: the money that
 *  came in only, as Money received's "Money in" and the CEO's Collected count it (29 Nov, R6), with
 *  what settled bills without money in those days said apart (`without`); `all`: every one, not a
 *  page (the CEO's card's See all). */
export async function listPayments(
  db: Database,
  me: Me,
  filter: {
    month?: string;
    from?: string;
    to?: string;
    method?: string;
    q?: string;
    page?: number;
    money?: boolean;
    all?: boolean;
  },
): Promise<PaymentList> {
  allow(me, FINANCE_READ_ROLES, "see payments");
  const days = moneyDays(filter);
  const month = days.month;
  const page = Math.max(1, Math.floor(filter.page ?? 1) || 1);
  const others: SQL[] = [sql`p.active`, days.within(sql`p.paid_on`)];
  if (METHODS.includes(filter.method as PaymentRow["method"]))
    others.push(sql`p.method = ${filter.method}`);
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    others.push(
      sql`(lower(i.code) like ${like} or lower(o.code) like ${like} or lower(c.name) like ${like} or lower(coalesce(p.reference, '')) like ${like})`,
    );
  }
  const where = filter.money ? [...others, sql`p.method not in (${notCashList})`] : others;
  const scope = sql.join(where, sql` and `);
  const [found, counted, byMethod, byDay, without] = await Promise.all([
    rows<Omit<PaymentRow, "methodLabel">>(
      db,
      filter.all
        ? sql`select ${paymentColumns} ${paymentFrom} where ${scope} order by p.paid_on desc, p.id desc`
        : sql`select ${paymentColumns} ${paymentFrom} where ${scope} order by p.paid_on desc, p.id desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    ),
    rows<{ total: number; sum: number }>(
      db,
      sql`select count(*)::int as total, coalesce(sum(p.amount), 0)::float8 as sum ${paymentFrom} where ${scope}`,
    ),
    // The month's money by how it came, and day by day (the filters' payments).
    rows<{ method: PaymentRow["method"]; amount: number; count: number }>(
      db,
      sql`select p.method, sum(p.amount)::float8 as amount, count(*)::int as count ${paymentFrom} where ${scope}
        group by p.method order by sum(p.amount) desc`,
    ),
    rows<{ day: string; amount: number }>(
      db,
      sql`select ${day("p.paid_on")} as day, sum(p.amount)::float8 as amount ${paymentFrom} where ${scope}
        group by p.paid_on order by p.paid_on`,
    ),
    // Money in only: what settled bills without money in the same days, said apart.
    filter.money
      ? rows<{ n: number; amount: number }>(
          db,
          sql`select count(*)::int as n, coalesce(sum(p.amount), 0)::float8 as amount ${paymentFrom}
            where ${sql.join(others, sql` and `)} and p.method in (${notCashList})`,
        )
      : Promise.resolve(null),
  ]);
  return {
    rows: found.map(withMethod),
    total: counted[0]?.total ?? 0,
    sum: counted[0]?.sum ?? 0,
    byMethod: byMethod.map((row) => ({ ...row, label: METHOD_LABEL[row.method] })),
    byDay,
    page,
    pageSize: filter.all ? Math.max(PAGE, found.length) : PAGE,
    month,
    monthLabel: days.monthLabel,
    range: days.range,
    ...(without ? { without: without[0] ?? { n: 0, amount: 0 } } : {}),
    methods: METHODS.map((key) => ({ key, label: METHOD_LABEL[key] })),
  };
}

/** What each customer owes on open invoices, by how late. */
export async function customersOwe(
  db: Database,
  me: Me,
  filter: { q?: string },
): Promise<OwedList> {
  allow(me, FINANCE_READ_ROLES, "see what customers owe");
  const today = todayManila();
  const narrowed: SQL[] = [sql`true`];
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    narrowed.push(sql`(lower(c.name) like ${like} or lower(coalesce(c.city, '')) like ${like})`);
  }
  const found = await rows<
    Omit<OwedRow, "terms"> & { paymentTerms: PaymentTerms; paymentDays: number | null }
  >(
    db,
    // Terms and MedRep as the open invoices have them (the order's), not the customer's today: a
    // customer moved to credit last week still owes on the advance invoices of before. Zoho's
    // unpaid invoices and opening balances count with this CRM's (an opening balance as "older").
    // A guarantee letter is a way of its own ("gl"), whatever days its invoice carries; the cash a
    // rider holds is the same invoice's row, so each invoice counts once.
    sql`select c.id::int as "customerId", c.name as customer, c.kind, c.city,
        case when count(distinct case when dd.gl then 'gl' else dd.terms end) = 1
          then min(case when dd.gl then 'gl' else dd.terms end) else 'mixed' end as "paymentTerms",
        case when count(distinct dd.days) = 1 then min(dd.days)::int end as "paymentDays",
        c.credit_limit::float8 as "creditLimit",
        (select string_agg(distinct p.name, ', ') from person p where p.id in (select dd2.medrep_id from ${duesSql(today)} dd2 where dd2.customer_id = c.id)) as medrep,
        (count(distinct dd.order_id) + count(*) filter (where dd.order_id is null))::int as invoices,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late <= 0), 0)::float8 as current,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late between 1 and 30), 0)::float8 as d30,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late between 31 and 60), 0)::float8 as d60,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late between 61 and 90), 0)::float8 as d90,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 90), 0)::float8 as older,
        coalesce(sum(dd.balance) filter (where dd.on_delivery), 0)::float8 as "onDelivery",
        sum(dd.balance)::float8 as total,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0), 0)::float8 as overdue,
        coalesce(max(dd.late) filter (where not dd.on_delivery and dd.late > 0), 0)::int as "oldestDays"
      from ${duesSql(today)} dd join customer c on c.id = dd.customer_id
      where ${sql.join(narrowed, sql` and `)}
      group by c.id, c.name, c.kind, c.city, c.credit_limit, c.area_id
      having sum(dd.balance) > 0
      order by overdue desc, total desc, c.name`,
  );
  const keys = [
    "invoices",
    "current",
    "d30",
    "d60",
    "d90",
    "older",
    "onDelivery",
    "total",
    "overdue",
  ] as const;
  const totals = Object.fromEntries(
    keys.map((key) => [key, found.reduce((sum, row) => sum + row[key], 0)]),
  ) as OwedList["totals"];
  return {
    rows: found.map(({ paymentTerms, paymentDays, ...row }) => ({
      ...row,
      terms:
        (paymentTerms as string) === "mixed"
          ? "Mixed"
          : (paymentTerms as string) === "gl"
            ? letterWay(null)
            : paymentTerms === "days"
            ? paymentDays
              ? `${paymentDays} days`
              : "Credit"
            : paymentTerms === "cod"
              ? "COD"
              : "Advance",
    })),
    totals,
    today,
  };
}

/** Cancelled orders the customer had paid for, and what was given back. */
export async function refundsOwed(db: Database, me: Me): Promise<RefundList> {
  allow(me, FINANCE_READ_ROLES, "see refunds");
  const today = todayManila();
  // Of what went back on an invoice already, what Finance kept as the customer's credit (no money
  // out), said apart from what was given back (29 Nov, R6).
  const keptSql = sql`(select coalesce(sum(kr.amount), 0) from refund kr where kr.invoice_id = i.id and kr.method = 'credit')::bigint::float8`;
  const [owed, overpaid, done] = await Promise.all([
    rows<Omit<RefundOwed, "days" | "owed"> & { cancelledDay: string | null }>(
      db,
      sql`select i.id::int as "invoiceId", i.code as "invoiceCode", i.order_id::int as "orderId", o.code as "orderCode",
          i.customer_id::int as "customerId", c.name as customer, (i.paid - (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction')))::float8 as received, i.refunded::float8 as refunded,
          ${keptSql} as kept, i.cancelled_reason as reason, ${iso("i.cancelled_at")} as "cancelledAt",
          to_char(i.cancelled_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "cancelledDay"
        ${invoiceFrom} where i.status = 'cancelled' and o.status = 'cancelled' and i.paid - (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction')) > i.refunded order by i.cancelled_at, i.id`,
    ),
    // Paid beyond the bill (a return lowered it, or the order was changed after the money came
    // in): given back as well.
    rows<Omit<RefundOwed, "days"> & { cancelledDay: string | null }>(
      db,
      sql`select i.id::int as "invoiceId", i.code as "invoiceCode", i.order_id::int as "orderId", o.code as "orderCode",
          i.customer_id::int as "customerId", c.name as customer, i.paid::float8 as received, i.refunded::float8 as refunded, ${keptSql} as kept,
          least(i.paid - i.refunded - i.total,
            i.paid - i.refunded - (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction')))::float8 as owed,
          case when i.credited > 0
            then 'Return credited: ' || coalesce((select string_agg(r.code, ', ') from sales_return r where r.order_id = i.order_id and r.status = 'received'), 'credit')
            else 'Paid more than the bill' end as reason,
          ${iso("(select max(coalesce(r.credited_at, r.received_at)) from sales_return r where r.order_id = i.order_id)")} as "cancelledAt",
          to_char((select max(coalesce(r.credited_at, r.received_at)) from sales_return r where r.order_id = i.order_id) at time zone 'Asia/Manila', 'YYYY-MM-DD') as "cancelledDay"
        ${invoiceFrom} where i.status <> 'cancelled'
          and least(i.paid - i.refunded - i.total,
            i.paid - i.refunded - (select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction'))) > 0
        order by i.id`,
    ),
    rows<RefundList["done"][number]>(
      db,
      sql`select ${refundColumns}, i.code as "invoiceCode", i.order_id::int as "orderId", o.code as "orderCode", c.name as customer
        from refund r join invoice i on i.id = r.invoice_id join sales_order o on o.id = i.order_id
        join customer c on c.id = i.customer_id join person who on who.id = r.by_person
        order by r.at desc, r.id desc limit 50`,
    ),
  ]);
  return {
    owed: [
      ...owed.map(({ cancelledDay, ...row }) => ({
        ...row,
        owed: row.received - row.refunded,
        days: cancelledDay ? Math.max(0, daysBetween(cancelledDay, today)) : 0,
      })),
      ...overpaid.map(({ cancelledDay, ...row }) => ({
        ...row,
        days: cancelledDay ? Math.max(0, daysBetween(cancelledDay, today)) : 0,
      })),
    ],
    done: done.map(withMethod),
    can: { refund: FINANCE_ROLES.includes(me.role) },
  };
}

export { AGE_BUCKETS };

/** The order an invoice belongs to. */
export async function orderOfInvoice(db: Database, invoiceId: number): Promise<number | null> {
  const [found] = await rows<{ orderId: number }>(
    db,
    sql`select order_id::int as "orderId" from invoice where id = ${invoiceId}`,
  );
  return found?.orderId ?? null;
}

/** A customer's statement of account (anyone who may see the customer). Cancelled invoices are left
 *  out with their payments; a refund is money given back, so it raises the balance again. */
export async function customerStatement(
  db: Database,
  me: Me,
  customerId: number,
  asked: { from?: string; to?: string },
): Promise<Statement> {
  const { customer } = await customerDetail(db, me, customerId);
  const today = todayManila();
  const isDay = (value?: string) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const to = isDay(asked.to) ? (asked.to as string) : today;
  const from = isDay(asked.from) ? (asked.from as string) : `${to.slice(0, 7)}-01`;
  if (from > to)
    throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
  const moves = await rows<{
    day: string;
    kind: Statement["lines"][number]["kind"];
    ref: string;
    note: string | null;
    debit: number;
    credit: number;
    method: PaymentMethod | null;
    deductionKind: string | null;
    reference: string | null;
    /** A credit used: kept from one of our bills ("kept"), or Zoho's credit note or advance ("zoho"). */
    source: "kept" | "zoho" | null;
    /** A credit kept: the invoices it was used on since. */
    usedOn: string | null;
  }>(
    db,
    sql`select * from (
        select ${day("i.issued_on")} as day, 'invoice' as kind, i.code as ref, o.code as note, i.total::float8 as debit, 0 as credit, i.id as sort,
            null::text as method, null::text as "deductionKind", null::text as reference, null::text as source, null::text as "usedOn"
          from invoice i join sales_order o on o.id = i.order_id
          where i.customer_id = ${customerId} and i.status <> 'cancelled'
        union all
        select ${day("p.paid_on")}, 'payment', i.code, null, 0, p.amount::float8, p.id, p.method, p.deduction_kind, p.reference,
            case when p.credit_refund_id is not null then 'kept' when p.credit_doc_id is not null then 'zoho' end, null
          from payment p join invoice i on i.id = p.invoice_id
          where i.customer_id = ${customerId} and p.active and i.status <> 'cancelled'
        union all
        select ${day("r.refunded_on")}, 'refund', i.code, null, r.amount::float8, 0, r.id, r.method, null, r.reference, null, ${keptUsedOnSql}
          from refund r join invoice i on i.id = r.invoice_id
          where i.customer_id = ${customerId} and i.status <> 'cancelled'
      ) m where m.day <= ${to} order by m.day, case m.kind when 'invoice' then 0 when 'payment' then 1 else 2 end, m.sort`,
  );
  let balance = 0;
  let opening = 0;
  const lines: Statement["lines"] = [];
  for (const { method, deductionKind, reference, source, usedOn, ...move } of moves) {
    balance += move.debit - move.credit;
    if (move.day < from) opening = balance;
    else lines.push({ ...move, ...statementWords({ ...move, method, deductionKind, reference, source, usedOn }), balance });
  }
  const [aging] = await rows<Statement["aging"]>(
    db,
    sql`select
        coalesce(sum(i.total - i.paid) filter (where i.due_on is null or i.due_on >= ${today}::date or ${notDueSql}), 0)::float8 as current,
        coalesce(sum(i.total - i.paid) filter (where i.due_on < ${today}::date and ${today}::date - i.due_on <= 30 and not ${notDueSql}), 0)::float8 as d30,
        coalesce(sum(i.total - i.paid) filter (where ${today}::date - i.due_on between 31 and 60 and not ${notDueSql}), 0)::float8 as d60,
        coalesce(sum(i.total - i.paid) filter (where ${today}::date - i.due_on > 60 and not ${notDueSql}), 0)::float8 as older
      from invoice i join sales_order o on o.id = i.order_id
      where i.customer_id = ${customerId} and i.status = 'open'`,
  );
  return {
    company: await companyInfo(db),
    customer: {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      address: withCity(customer.address, customer.city),
      tin: customer.tin ?? null,
      // A guarantee-letter patient's statement says his way as his page does (29 Nov, Aryan: "it is
      // just one way"; the customer's `letter`), never his file's "60 days".
      terms:
        customer.letter ??
        (customer.paymentTerms === "days"
          ? `${customer.paymentDays ?? ""} days`.trim()
          : customer.paymentTerms === "cod"
            ? "Cash on delivery"
            : "Advance"),
    },
    from,
    to,
    opening,
    lines,
    closing: balance,
    aging: aging ?? { current: 0, d30: 0, d60: 0, older: 0 },
  };
}

/**
 * Money received (29 Nov, Finance rebuilt: it replaces Payments received and Due payments' Collected):
 * every payment recorded in a month (Manila), newest first, each with the order it went on (one
 * number), how that order was due (its way, as Money to collect says it), how the money came, who
 * recorded it, and a part payment named: what was still owed right after it and what is owed now.
 * The very payments Payments received lists for the month; its money in is what the board and the
 * CEO call collected (points, tax withheld, a customer's credit and deductions settle invoices
 * without money, so they are counted apart). Money on Zoho's invoices from before is recorded in
 * Books.
 */
export async function moneyReceived(
  db: Database,
  me: Me,
  asked: { month?: string | null; from?: string | null; to?: string | null } = {},
): Promise<MoneyReceived> {
  allow(me, FINANCE_READ_ROLES, "see the money received");
  // Days picked in place of a month (the CEO's Collected card opens its days here, 29 Nov, R6), read
  // as the CEO's Home reads them, so the card's head, its list and this page are the same days.
  const days = moneyDays(asked);
  const { today, month } = days;
  const within = days.within(sql`p.paid_on`);
  const found = await rows<
    Omit<MoneyReceived["rows"][number], "methodLabel" | "money" | "way" | "wayWords" | "part"> & {
      termsKey: string;
      payDays: number | null;
      agencyKey: string | null;
      total: number;
      balanceNow: number;
      settledThen: number;
      letGoNow: number;
    }
  >(
    db,
    sql`select p.id::int as id, ${day("p.paid_on")} as "paidOn", ${iso("p.at")} as at, p.amount::bigint::float8 as amount, p.method,
        p.reference, case when ${glOrderSql} then p.payer end as payer, p.deduction_kind as "deductionKind", who.name as by,
        i.id::int as "invoiceId", o.id::int as "orderId", o.code as "orderCode", p.customer_id::int as "customerId",
        c.name as customer, rep.name as seller,
        coalesce(u.name, (select u2.name from seat_holder h join seat s2 on s2.id = h.seat_id join org_unit u2 on u2.id = s2.unit_id
          where h.person_id = o.medrep_id and h.kind = 'holder' order by h.starts_on desc limit 1)) as team,
        case when ${glOrderSql} then coalesce(${glAgencySql}, '') end as "agencyKey",
        case when i.terms = 'days' and o.pay_by is not null then 'by_date' else i.terms end as "termsKey",
        o.payment_days::int as "payDays", i.total::bigint::float8 as total, (i.total - i.paid)::bigint::float8 as "balanceNow",
        (i.status = 'cancelled') as cancelled, ${letGoSql}::int as "letGoNow",
        -- What was settled on its invoice with it: this payment and those before it, in their order.
        (select coalesce(sum(q.amount), 0) from payment q where q.invoice_id = i.id and q.active
          and (q.paid_on < p.paid_on or (q.paid_on = p.paid_on and q.id <= p.id)))::bigint::float8 as "settledThen"
      ${paymentFrom} join person rep on rep.id = o.medrep_id
        left join seat s on s.id = o.seat_id left join org_unit u on u.id = s.unit_id
      where p.active and ${within}
      order by p.paid_on desc, p.at desc, p.id desc`,
  );
  const shaped = found.map(({ termsKey, payDays, agencyKey, total, balanceNow, settledThen, letGoNow, ...row }) => {
    const agency = agencyKey === null ? null : (agencyShort(agencyKey) ?? "");
    const leftThen = Math.max(0, total - settledThen);
    return {
      ...row,
      // A guarantee letter's rest let go is no deduction of the customer's: the company let it go.
      methodLabel: row.method === "deduction" && row.deductionKind === "gl_waived" ? DEDUCTION_LABEL.gl_waived : METHOD_LABEL[row.method],
      money: !NOT_CASH_SET.has(row.method),
      ...wayOfPaying(termsKey === "by_date" ? "days" : termsKey, payDays, agency, termsKey === "by_date"),
      // A part payment: the invoice still owed something right after it (a cancelled one owes nothing);
      // settled since by letting a letter's rest go, it says so (never "paid in full", 29 Nov).
      part: !row.cancelled && leftThen > 0 ? { leftThen, leftNow: Math.max(0, balanceNow), ...(letGoNow > 0 ? { letGo: letGoNow } : {}) } : null,
    };
  });
  const sumOf = (list: typeof shaped) => list.reduce((sum, row) => sum + row.amount, 0);
  return {
    month,
    monthLabel: days.monthLabel,
    range: days.range,
    today,
    rows: shaped,
    money: sumOf(shaped.filter((row) => row.money)),
    notMoney: sumOf(shaped.filter((row) => !row.money)),
    payments: shaped.length,
  };
}

/**
 * Collected, Due payments' second tab (Aryan, 29 Nov: "one Due and one Collected, that's all"): the
 * money that came in over a month (or the last days), one row per order, newest first: how it was
 * due (its way), how it was paid, the day, who recorded it and how much. Every payment recorded in
 * those days is in it, whatever the way (paid in advance too), and part payments as well, so its
 * total is Payments received's for the same days: the same payments, read the same way (one number
 * everywhere). Money on Zoho's invoices from before is recorded in Books, as Payments received
 * leaves it.
 */
export async function collectedLater(
  db: Database,
  me: Me,
  asked: { month?: string | null; days?: number | null } = {},
): Promise<CollectedLater> {
  allow(me, FINANCE_READ_ROLES, "see the payments collected");
  const today = todayManila();
  const month = /^\d{4}-\d{2}$/.test(asked.month ?? "") ? (asked.month as string) : null;
  const [year, monthNumber] = (month ?? today.slice(0, 7)).split("-").map(Number);
  const from = month ? `${month}-01` : addDays(today, -Math.max(1, Math.min(asked.days ?? 30, 366)));
  const to = month ? new Date(Date.UTC(year ?? 2026, monthNumber ?? 1, 0)).toISOString().slice(0, 10) : today;
  // A month as Payments received reads it (to the letter), else from the first day counted on.
  const within = month ? sql`to_char(p.paid_on, 'YYYY-MM') = ${month}` : sql`p.paid_on >= ${from}::date`;
  const found = await rows<
    Omit<CollectedLater["rows"][number], "terms" | "way" | "wayWords" | "agency" | "methods"> & {
      termsKey: string;
      payDays: number | null;
      agencyKey: string | null;
      methodKeys: PaymentRow["method"][];
    }
  >(
    db,
    sql`select i.id::int as "invoiceId", i.code as "invoiceCode", o.id::int as "orderId", o.code as "orderCode",
        i.customer_id::int as "customerId", (select cc.name from customer cc where cc.id = i.customer_id) as customer,
        rep.name as medrep,
        coalesce(u.name, (select u2.name from seat_holder h join seat s2 on s2.id = h.seat_id join org_unit u2 on u2.id = s2.unit_id
          where h.person_id = o.medrep_id and h.kind = 'holder' order by h.starts_on desc limit 1)) as team,
        case when ${glOrderSql} then coalesce(${glAgencySql}, '') end as "agencyKey",
        case when i.terms = 'days' and o.pay_by is not null then 'by_date' else i.terms end as "termsKey",
        o.payment_days::int as "payDays", i.total::float8 as total, (i.total - i.paid)::float8 as balance,
        (i.status = 'cancelled') as cancelled, (o.status = 'completed') as delivered,
        sum(p.amount)::float8 as amount, count(*)::int as payments,
        array_agg(p.method order by p.paid_on, p.id) as "methodKeys",
        ${day("max(p.paid_on)")} as "paidOn", (array_agg(who.name order by p.paid_on desc, p.at desc, p.id desc))[1] as by
      ${paymentFrom} join person rep on rep.id = o.medrep_id
        left join seat s on s.id = o.seat_id left join org_unit u on u.id = s.unit_id
      where p.active and ${within}
      group by i.id, o.id, rep.name, u.name
      order by max(p.paid_on) desc, max(p.at) desc, i.id desc`,
  );
  // The same payments, counted as Payments received counts them: how many, how much, and how much
  // of it brought no money in.
  const [counted] = await rows<{ payments: number; sum: number; notMoney: number }>(
    db,
    sql`select count(*)::int as payments, coalesce(sum(p.amount), 0)::float8 as sum,
        coalesce(sum(p.amount) filter (where p.method in (${sql.join(NOT_CASH.map((one) => sql`${one}`), sql`, `)})), 0)::float8 as "notMoney"
      ${paymentFrom} where p.active and ${within}`,
  );
  return {
    rows: found.map(({ termsKey, payDays, agencyKey, methodKeys, ...row }) => {
      const agency = agencyKey === null ? null : (agencyShort(agencyKey) ?? "");
      return {
        ...row,
        agency,
        ...wayOfPaying(termsKey === "by_date" ? "days" : termsKey, payDays, agency, termsKey === "by_date"),
        methods: [...new Set(methodKeys)].map((method) => METHOD_LABEL[method] ?? method),
        // A guarantee letter's way named as the others' (29 Nov), never "60 days".
        terms:
          agency !== null
            ? letterWay(agency || null)
            : termsKey === "cod"
              ? "COD"
              : termsKey === "advance"
                ? "Advance"
                : termsKey === "by_date"
                  ? "By a date"
                  : `${payDays ?? ""} days`.trim(),
      };
    }),
    month,
    monthLabel: month
      ? new Date(Date.UTC(year ?? 2026, (monthNumber ?? 1) - 1, 1)).toLocaleString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" })
      : null,
    from,
    to,
    payments: counted?.payments ?? 0,
    sum: counted?.sum ?? 0,
    notMoney: counted?.notMoney ?? 0,
  };
}

/** What customers owe, added up for the Home's card from the very list its page shows (the same
 *  invoices, the same sums the card made in the browser), so the card is a few lines, not every
 *  invoice. */
export async function owedGlance(db: Database, me: Me): Promise<OwedGlance> {
  const all = await owedInvoices(db, me);
  const owed = all.rows.filter((row) => row.state !== "on_delivery");
  const byCustomer = new Map<number, OwedGlance["customers"][number]>();
  for (const row of owed) {
    const now = byCustomer.get(row.customerId) ?? { id: row.customerId, name: row.customer, medrep: row.medrep, team: row.team, total: 0, late: 0, oldest: 0, invoices: 0 };
    now.total += row.balance;
    now.invoices += 1;
    if (row.state === "late") {
      now.late += row.balance;
      now.oldest = Math.max(now.oldest, row.daysLate);
    }
    byCustomer.set(row.customerId, now);
  }
  const sumOf = (test: (row: (typeof owed)[number]) => boolean) => owed.filter(test).reduce((sum, row) => sum + row.balance, 0);
  return {
    today: all.today,
    totals: all.totals,
    ages: {
      notDue: sumOf((row) => row.state === "due"),
      d30: sumOf((row) => row.state === "late" && row.daysLate <= 30),
      d60: sumOf((row) => row.state === "late" && row.daysLate > 30 && row.daysLate <= 60),
      older: sumOf((row) => row.state === "late" && row.daysLate > 60),
    },
    customers: [...byCustomer.values()].sort((a, b) => b.late - a.late || b.total - a.total).slice(0, 100),
  };
}

/** Every unpaid invoice with whose it is and its days (Finance, Management, the CEO, the Admin). */
export async function owedInvoices(db: Database, me: Me): Promise<OwedInvoices> {
  allow(me, FINANCE_READ_ROLES, "see what customers owe");
  const today = todayManila();
  const found = await rows<
    Omit<OwedInvoices["rows"][number], "terms" | "agency" | "way" | "wayWords"> & {
      termsKey: string;
      days: number | null;
      /** Advance pay waiting for Finance's money check (finance/dues.ts): not owed, said apart. */
      checking: boolean;
      /** A guarantee letter's order: its agency's code ("" unnamed); null on every other. */
      agencyKey: string | null;
    }
  >(
    db,
    // A guarantee letter is one way of paying, named in the terms as the others are (Aryan, 29 Nov:
    // "it is just one way"), and never late on a fixed day: it has no "to pay by" day. Cash the
    // rider collected at the door is no one's late debt while Finance records it (dues.ts).
    sql`select i.id::int as "invoiceId", i.code as "invoiceCode", o.id::int as "orderId", o.code as "orderCode",
        ${awaitingPaymentSql} as checking,
        case when ${glOrderSql} then coalesce(${glAgencySql}, '') end as "agencyKey",
        c.id::int as "customerId", c.name as customer, c.kind, c.city, rep.id::int as "medrepId", rep.name as medrep,
        coalesce(u.name, (select u2.name from seat_holder h join seat s2 on s2.id = h.seat_id join org_unit u2 on u2.id = s2.unit_id
          where h.person_id = o.medrep_id and h.kind = 'holder' order by h.starts_on desc limit 1)) as team,
        ${day("i.issued_on")} as "issuedOn",
        case when ${glOrderSql} or (i.terms = 'days' and o.status <> 'completed' and o.pay_by is null) then null else ${day("i.due_on")} end as "dueOn",
        ${day("o.delivered_on")} as "deliveredOn", case when o.pay_by is not null then 'by_date' else i.terms end as "termsKey", o.payment_days::int as days,
        i.total::float8 as total, i.paid::float8 as paid, (i.total - i.paid)::float8 as balance,
        case when i.terms = 'cod' and o.status <> 'completed' then 'on_delivery'
             when i.terms = 'days' and o.status <> 'completed' then 'due'
             when i.due_on < ${today}::date and not ${notDueSql} then 'late' else 'due' end as state,
        -- Money to collect's tabs (29 Nov, R5): not delivered yet (credit and a letter too, their
        -- days start at delivery; cash on delivery isn't owed till then), the rider's cash, late
        -- (past its day), not due yet (credit within its days), due (its day today, or owed now with
        -- no day of its own: a letter's, cash on delivery delivered).
        case when i.terms in ('cod', 'days') and o.status <> 'completed' then 'not_delivered'
             when ${riderCashSql} > 0 then 'rider'
             when i.due_on < ${today}::date and not ${notDueSql} then 'late'
             when i.terms = 'days' and i.due_on > ${today}::date and not ${glOrderSql} then 'not_due'
             else 'due' end as stand,
        case when not ${notDueSql} and i.due_on < ${today}::date
             then (${today}::date - i.due_on)::int else 0 end as "daysLate",
        ${riderCashSql}::int as "riderCash",
        case when i.terms = 'cod' and o.cod_collected is not null then json_build_object('amount', o.cod_collected,
          'by', o.cod_collected_by, 'on', to_char(o.cod_noted_at at time zone 'Asia/Manila', 'YYYY-MM-DD')) end as "codCash"
      from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id
        join person rep on rep.id = o.medrep_id
        left join seat s on s.id = o.seat_id left join org_unit u on u.id = s.unit_id
      -- Advance pay waiting for Finance's check isn't collected here: Finance confirms it there. It
      -- comes back apart, named for what it is (29 Nov, the full check: never as cash on delivery).
      where i.status = 'open' and i.total > i.paid
      order by (case when i.terms = 'cod' and o.status <> 'completed' then 1 else 0 end),
        "daysLate" desc, (i.total - i.paid) desc
      limit 2000`,
  );
  // Zoho's invoices still unpaid when Zoho was closed (the books): their seller is whoever holds
  // the seat of the customer's area now (else Zoho's salesperson).
  const zoho = await rows<
    Omit<OwedInvoices["rows"][number], "terms" | "agency" | "way" | "wayWords"> & { termsKey: string; days: number | null; checking: boolean; agencyKey: string | null }
  >(
    db,
    sql`select -d.id::int as "invoiceId", d.number as "invoiceCode", null::int as "orderId", false as checking, null as "agencyKey", 0 as "riderCash",
        (select string_agg(so.number, ', ') from book_link k join book_doc so on so.id = k.to_doc and so.kind = 'sales_order' where k.from_doc = d.id) as "orderCode",
        c.id::int as "customerId", c.name as customer, c.kind, c.city, h.person_id::int as "medrepId",
        coalesce(p.name, d.fields->>'salesperson_name', d.fields->>'Sales Person', 'Old system') as medrep, u.name as team,
        ${day("d.doc_date")} as "issuedOn", ${day("d.due_date")} as "dueOn", null as "deliveredOn", 'zoho' as "termsKey", null::int as days,
        round(d.total * d.fx_rate)::float8 as total, round((d.total - d.balance) * d.fx_rate)::float8 as paid, round(d.balance * d.fx_rate)::float8 as balance,
        case when d.due_date < ${today}::date then 'late' else 'due' end as state,
        case when d.due_date < ${today}::date then 'late' when d.due_date > ${today}::date then 'not_due' else 'due' end as stand,
        case when d.due_date < ${today}::date then (${today}::date - d.due_date)::int else 0 end as "daysLate",
        null as "codCash"
      from book_doc d join customer c on c.id = d.customer_id
        left join lateral (select h.person_id, s.unit_id from seat s join seat_holder h on h.seat_id = s.id and h.ends_on is null and h.kind = 'holder'
          where s.area_id = c.area_id order by h.starts_on desc limit 1) h on true
        left join person p on p.id = h.person_id left join org_unit u on u.id = h.unit_id
      where d.kind = 'invoice' and d.zoho_id is not null and d.balance > 0 and d.status not in ('void', 'draft')
      order by "daysLate" desc, d.balance desc`,
  );
  found.push(...zoho);
  found.sort((a, b) => (a.state === "on_delivery" ? 1 : 0) - (b.state === "on_delivery" ? 1 : 0) || b.daysLate - a.daysLate || b.balance - a.balance);
  const shaped = found.map(({ termsKey, days, agencyKey, ...row }) => {
    // A guarantee letter's agency ("PCSO"; "" when the order doesn't name it): its way, as any other.
    const agency = agencyKey === null ? null : (agencyShort(agencyKey) ?? "");
    return {
      ...row,
      agency,
      // Due payments' one list (29 Nov): its way as a key and in words, credit with its own days.
      ...wayOfPaying(termsKey === "by_date" ? "days" : termsKey, days, agency, termsKey === "by_date"),
      terms:
        agency !== null
          ? letterWay(agency)
          : termsKey === "zoho"
            ? "From before"
            : termsKey === "by_date"
              ? "By a date"
              : termsKey === "days"
                ? `${days ?? ""} days`.trim()
                : termsKey === "cod"
                  ? "COD"
                  : "Advance",
    };
  });
  // Paid in advance, the money not checked by Finance yet: not owed (dues.ts), so apart.
  const checking = shaped
    .filter((row) => row.checking)
    .map(({ checking: _checking, ...row }) => ({ ...row, state: "checking" as const, daysLate: 0 }));
  const rowsOut = shaped.filter((row) => !row.checking).map(({ checking: _checking, ...row }) => row);
  const counted = rowsOut.filter((row) => row.state !== "on_delivery");
  return {
    today,
    rows: rowsOut,
    checking,
    totals: {
      owed: counted.reduce((sum, row) => sum + row.balance, 0),
      overdue: counted
        .filter((row) => row.state === "late")
        .reduce((sum, row) => sum + row.balance, 0),
      onDelivery: rowsOut
        .filter((row) => row.state === "on_delivery")
        .reduce((sum, row) => sum + row.balance, 0),
      invoices: counted.length,
      customers: new Set(counted.map((row) => row.customerId)).size,
      checking: checking.reduce((sum, row) => sum + row.balance, 0),
    },
  };
}

/** How long after confirming a payment Finance may take it back (as the hub's Undo). */
export const UNDO_SECONDS = 90;

/** Finance takes back a payment check it just made (within a minute and a half, before Dispatch
 *  touched the order): the invoice it made and the payment go, the order is back with Finance.
 *  An order paid partly with points is held instead. */
export async function undoConfirm(db: Database, me: Me, orderId: number): Promise<void> {
  allow(me, FINANCE_ROLES, "undo a payment check");
  await db.transaction(async (tx) => {
    const [order] = await rows<{
      code: string;
      status: string;
      by: number | null;
      seconds: number | null;
      points: number;
    }>(
      tx,
      sql`select code, status, finance_checked_by::int as by, points_used::bigint::float8 as points,
          extract(epoch from now() - finance_checked_at)::int as seconds
        from sales_order where id = ${orderId} for update`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    if (
      order.status !== "ready_for_dispatch" ||
      order.by !== me.id ||
      order.seconds === null ||
      order.seconds > UNDO_SECONDS
    )
      throw new Refusal(
        409,
        "too_late",
        `${order.code}'s payment check can't be undone now: put it on hold instead.`,
      );
    if (order.points > 0)
      throw new Refusal(
        409,
        "too_late",
        `${order.code} was paid partly with points: put it on hold instead.`,
      );
    const [invoice] = await rows<{ id: number; code: string; terms: string }>(
      tx,
      sql`select id::int as id, code, terms from invoice where order_id = ${orderId} and status <> 'cancelled' for update`,
    );
    // A credit or cash-on-delivery order was only let go: no money came in with the check, so none
    // is taken off and it goes back to where Finance let it go from.
    const advance = !invoice || invoice.terms === "advance";
    // The invoice keeps its number (one invoice an order); the money taken in with the check goes,
    // and only that: money recorded before the check stays.
    if (invoice && advance) {
      await tx.execute(
        sql`update payment set active = false, removed_reason = 'Payment check undone', removed_by = ${me.id},
            removed_at = now() where invoice_id = ${invoice.id} and active
            and at >= (select finance_checked_at from sales_order where id = ${orderId})`,
      );
      await tx.execute(
        sql`update invoice set paid = (select coalesce(sum(p.amount), 0) from payment p where p.invoice_id = ${invoice.id} and p.active), status = 'open'
          where id = ${invoice.id}`,
      );
    }
    // The steps the check marked are taken off the order's road.
    await tx.execute(
      sql`update order_event set stage = null where order_id = ${orderId} and stage in ('finance_verified', 'paid')`,
    );
    await tx.execute(
      sql`update sales_order set status = ${advance ? "finance_check" : "ready_for_invoice"}, finance_checked_at = null, finance_checked_by = null,
          updated_at = now() where id = ${orderId}`,
    );
    await logEvent(
      tx,
      orderId,
      me,
      "status",
      `${me.name} undid the ${advance ? "payment check" : "check"}${invoice && advance ? ` (the payment on invoice ${invoice.code} taken off)` : ""}: it is back with Finance.`,
    );
    await settleOrderPoints(tx, orderId);
  });
}

export const HOLD_PROOF_MAX = 5;
export const HOLD_PROOF_BYTES = 10 * 1024 * 1024;

/** A screenshot Finance adds to its hold, shown to the MedRep with the reason. */
export async function addHoldProof(
  db: Database,
  me: Me,
  orderId: number,
  file: { name: string; mime: string; bytes: Uint8Array },
): Promise<{ id: number }> {
  allow(me, FINANCE_ROLES, "add a screenshot to a hold");
  // A photo by name, never "any image": an SVG drawing can carry a script (the audit of 22 Dec 2026, C2).
  if (!safePicture(file.mime))
    throw new Refusal(400, "invalid", "Add a screenshot (a photo or an image).", "file");
  if (file.bytes.length === 0 || file.bytes.length > HOLD_PROOF_BYTES)
    throw new Refusal(400, "invalid", "That image is over 10 MB.", "file");
  const kept = await keepFile("orders", file);
  return db.transaction(async (tx) => {
    const [order] = await rows<{ status: string; heldRole: string | null }>(
      tx,
      sql`select status, held_role as "heldRole" from sales_order where id = ${orderId} for update`,
    );
    if (order?.status !== "on_hold" || order.heldRole !== "finance")
      throw new Refusal(409, "not_now", "Only an order Finance holds takes its screenshots.");
    const [hold] = await rows<{ id: number }>(
      tx,
      sql`select max(id)::int as id from order_event where order_id = ${orderId} and kind = 'status'`,
    );
    const [counted] = await rows<{ n: number }>(
      tx,
      sql`select count(*)::int as n from order_file where order_id = ${orderId} and active and hold_event_id = ${hold?.id ?? 0}`,
    );
    if ((counted?.n ?? 0) >= HOLD_PROOF_MAX)
      throw new Refusal(
        400,
        "invalid",
        `At most ${HOLD_PROOF_MAX} screenshots with a hold.`,
        "file",
      );
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into order_file (order_id, kind, name, mime, size, data, store_key, by_person, hold_event_id)
        values (${orderId}, 'other', ${kept.name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key},
          ${me.id}, ${hold?.id ?? null})
        returning id::int as id`,
    );
    return { id: made?.id as number };
  });
}

/** The orders a Finance person confirmed (their payment check) over chosen Manila days. */
export async function myConfirmations(
  db: Database,
  me: Me,
  asked: { from?: string | null; to?: string | null },
): Promise<MyConfirmations> {
  allow(me, FINANCE_ROLES, "see your confirmations");
  const today = todayManila();
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const to = asked.to && DAY.test(asked.to) ? asked.to : today;
  const from = asked.from && DAY.test(asked.from) && asked.from <= to ? asked.from : to;
  const found = await rows<MyConfirmations["rows"][number]>(
    db,
    sql`select o.id::int as id, o.code, c.name as customer, o.total::float8 as total, o.status,
        ${iso("o.finance_checked_at")} as at
      from sales_order o join customer c on c.id = o.customer_id
      where o.finance_checked_by = ${me.id}
        and (o.finance_checked_at at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date
      order by o.finance_checked_at desc`,
  );
  for (const one of found) one.statusLabel = STATUS_LABEL[one.status as OrderStatus] ?? one.status;
  return { from, to, rows: found, total: found.reduce((sum, one) => sum + one.total, 0) };
}
