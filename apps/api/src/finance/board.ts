// Finance's work board, in the order the money is worked: 1 Check payment (an advance order: the
// proof, the amount it should be), 2 Check dues (a credit or cash-on-delivery order, invoiced on approval: what the
// customer already owes and how late, against their credit limit), 3 Collect (open invoices, the
// latest past due first, cash on delivery once delivered). With the money in today and this month,
// what is owed and overdue. A few queries whatever the number of orders.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { todayManila } from "../inventory/rules";
import { day, iso } from "../inventory/service";
import { POINT_CENTAVOS } from "../points/service";
import type { FinanceBoard, FinanceCollect, FinanceOrderCard, Me } from "../types";
import { FINANCE_READ_ROLES, FINANCE_ROLES } from "./rules";
import { agencyShort } from "../orders/divisions";
import { awaitingPaymentSql, duesSql, glAgencySql, glOrderSql, neverLateSql, notDeliveredSql, refundsOwedCountSql, riderCashSql } from "./dues";

const LANE_SIZE = 100;

/** A card with its way named: a guarantee letter's agency in its short name ("PCSO"). */
const card = ({ agencyKey, ...row }: FinanceOrderCard & { agencyKey: string | null }): FinanceOrderCard => ({
  ...row,
  agency: row.gl ? agencyShort(agencyKey) : null,
});

export async function financeBoard(db: Database, me: Me): Promise<FinanceBoard> {
  allow(me, FINANCE_READ_ROLES, "see Finance's work");
  const today = todayManila();
  const balance = sql`(i.total - i.paid)`;
  // Cash on delivery isn't owed until the goods arrive, nor advance pay until Finance checks it. A
  // guarantee letter's money and the cash a rider holds are still Finance's to collect, only never
  // late on a fixed day (dues.ts).
  const notYetDue = notDeliveredSql;
  // The Customers owe page's invoices (service.ts owedInvoices): every open one but advance pay
  // Finance hasn't checked; cash on delivery not delivered yet apart; Zoho's unpaid ones with them.
  const listed = sql`(i.status = 'open' and i.total > i.paid and not ${awaitingPaymentSql})`;
  const codToCome = sql`(i.terms = 'cod' and o.status <> 'completed')`;
  const zohoOpen = sql`(d.kind = 'invoice' and d.zoho_id is not null and d.balance > 0 and d.status not in ('void', 'draft')
    and exists (select 1 from customer zc where zc.id = d.customer_id))`;
  // Owed: every open invoice but cash on delivery not yet delivered; late: only once it is due
  // (credit counts from delivery). Zoho's unpaid invoices and opening balances count too (Aryan,
  // 17 Nov: Finance checks what the customer already owes, wherever it was billed). The order's
  // own invoice (made when Management approved it) is not what they owed before it.
  const owedBy = (late: boolean) =>
    sql`(select coalesce(sum(dd.balance), 0)::float8 from ${duesSql(today)} dd
      where dd.customer_id = c.id and dd.order_id is distinct from o.id
        and ${late ? sql`not dd.on_delivery and dd.late > 0` : sql`not dd.cod_waiting`})`;
  const orderColumns = sql`o.id::int as id, o.code, o.customer_id::int as "customerId", c.name as customer, c.kind as "customerKind",
    rep.name as medrep, o.total::float8 as total, (o.total - o.points_used * ${POINT_CENTAVOS})::float8 as due,
    o.payment_terms as terms, o.payment_days::int as "paymentDays", o.payment_term as "paymentTerm",
    c.credit_limit::float8 as "creditLimit", ${owedBy(false)} as owed, ${owedBy(true)} as overdue,
    ${iso("o.status_since")} as "stepSince", o.note, o.customer_po as "customerPo",
    (select f.id::int from order_file f where f.order_id = o.id and f.active and f.kind = 'payment_proof'
      order by f.at desc, f.id desc limit 1) as "proofId",
    (select f.mime from order_file f where f.order_id = o.id and f.active and f.kind = 'payment_proof'
      order by f.at desc, f.id desc limit 1) as "proofMime",
    -- A guarantee letter's order: one way of paying, its agency named (29 Nov: "it is just one way").
    ${glOrderSql} as gl, case when ${glOrderSql} then ${glAgencySql} end as "agencyKey"`;
  const orderFrom = sql`from sales_order o join customer c on c.id = o.customer_id join person rep on rep.id = o.medrep_id`;

  const [check, invoice, collect, money] = await Promise.all([
    rows<FinanceOrderCard & { agencyKey: string | null }>(
      db,
      sql`select ${orderColumns} ${orderFrom} where o.status = 'finance_check' order by o.status_since, o.id limit ${LANE_SIZE}`,
    ),
    rows<FinanceOrderCard & { agencyKey: string | null }>(
      db,
      sql`select ${orderColumns} ${orderFrom} where o.status = 'ready_for_invoice' order by o.status_since, o.id limit ${LANE_SIZE}`,
    ),
    rows<FinanceCollect & { agencyKey: string | null }>(
      db,
      sql`select i.id::int as "invoiceId", i.code, i.order_id::int as "orderId", o.code as "orderCode",
          c.id::int as "customerId", c.name as customer, rep.name as medrep, i.terms, i.total::float8 as total, ${balance}::float8 as balance,
          ${day("i.due_on")} as "dueOn", (case when ${neverLateSql} then 0 else ${today}::date - i.due_on end)::int as "daysLate",
          case when ${glOrderSql} then coalesce(${glAgencySql}, '') end as "agencyKey", ${riderCashSql}::float8 as "riderCash",
          (o.status = 'completed') as delivered, o.delivery_method as "deliveryMethod", o.courier, o.rider,
          (select max(p.paid_on) from payment p where p.invoice_id = i.id and p.active)::text as "lastPaidOn"
        from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id join person rep on rep.id = o.medrep_id
        where i.status = 'open' and ${balance} > 0 and not ${notYetDue}
        order by (case when ${neverLateSql} then 0 else ${today}::date - i.due_on end) desc, i.due_on, i.id limit ${LANE_SIZE}`,
    ),
    rows<FinanceBoard["money"]>(
      db,
      sql`select
          (select coalesce(sum(p.amount), 0) from payment p where p.active and p.method not in ('points', 'withholding', 'credit', 'deduction') and p.paid_on = ${today}::date)::float8 as "inToday",
          (select coalesce(sum(p.amount), 0) from payment p where p.active and p.method not in ('points', 'withholding', 'credit', 'deduction')
            and date_trunc('month', p.paid_on) = date_trunc('month', ${today}::date))::float8 as "inMonth",
          (select coalesce(sum(i.total), 0) from invoice i where i.status <> 'cancelled'
            and date_trunc('month', i.issued_on) = date_trunc('month', ${today}::date))::float8 as "invoicedMonth",
          -- Owed, overdue and on delivery: the very invoices Finance's Customers owe page lists and
          -- adds up (service.ts owedInvoices), so each figure equals the page it opens (29 Nov, the
          -- full check: here credit not delivered yet was left out and Zoho's opening balances in).
          ((select coalesce(sum(i.total - i.paid), 0) from invoice i join sales_order o on o.id = i.order_id
              where ${listed} and not ${codToCome})
            + (select coalesce(sum(round(d.balance * d.fx_rate)), 0) from book_doc d where ${zohoOpen}))::float8 as owed,
          ((select coalesce(sum(i.total - i.paid), 0) from invoice i join sales_order o on o.id = i.order_id
              where ${listed} and not (i.terms in ('cod', 'days') and o.status <> 'completed') and not ${neverLateSql} and i.due_on < ${today}::date)
            + (select coalesce(sum(round(d.balance * d.fx_rate)), 0) from book_doc d
              where ${zohoOpen} and d.due_date < ${today}::date))::float8 as overdue,
          (select coalesce(sum(i.total - i.paid), 0) from invoice i join sales_order o on o.id = i.order_id
            where ${listed} and ${codToCome})::float8 as "onDelivery",
          -- Refunds owed, as Finance's Refunds list counts them: a cancelled order's money, and
          -- money paid beyond a bill a return lowered.
          ${refundsOwedCountSql}::int as refunds,
          (select count(*) from sales_order o where o.status in ('on_hold', 'exception')
            and (o.held_role = 'finance' or o.held_from in ('finance_check', 'ready_for_invoice')))::int as held,
          (select count(*) from sales_order o where o.status = 'pending_approval')::int as coming,
          (select count(*) from invoice i join sales_order o on o.id = i.order_id
            where i.status = 'open' and i.total > i.paid and not ${notYetDue})::int as "toCollect"`,
    ),
  ]);
  return {
    today,
    check: check.map(card),
    invoice: invoice.map(card),
    collect: collect.map(({ agencyKey, ...row }) => ({ ...row, letter: agencyKey === null ? null : (agencyShort(agencyKey) ?? "") })),
    money: money[0] ?? {
      inToday: 0,
      inMonth: 0,
      invoicedMonth: 0,
      owed: 0,
      overdue: 0,
      onDelivery: 0,
      refunds: 0,
      held: 0,
      coming: 0,
      toCollect: 0,
    },
    can: { work: FINANCE_ROLES.includes(me.role) },
  };
}
