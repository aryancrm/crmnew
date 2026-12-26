// Shared point-in-time Accounts Receivable and Accounts Payable subledger queries.
// Every AR/AP aging and customer/vendor balance report reads from here so Summary, Details,
// and Customer/Vendor Balances always agree with each other and roll back cleanly to any `asOf` date.

import { type SQL, sql } from "drizzle-orm";
import { glOrderSql, neverLateSql, notDeliveredSql } from "../finance/dues";

/**
 * Every open receivable as of `asOf` (YYYY-MM-DD):
 * - CRM invoices issued on/before `asOf`, rolling back payments, returns, and refunds dated after `asOf`
 * - Books & Zoho invoices dated on/before `asOf`, rolling back linked payments/credit notes dated after `asOf`
 * - Customer opening receivables from legacy migration
 */
export function arOpenSql(asOf: string): SQL {
  return sql`(
    select x.source, x.doc_id, x.number, x.issued_on, x.due_on, x.customer_id, x.balance, x.late, x.on_delivery
    from (
      select
        'CRM'::text as source,
        i.id::bigint as doc_id,
        i.code as number,
        i.issued_on,
        i.due_on,
        i.customer_id,
        greatest(
          0::bigint,
          (i.total + i.credited)::bigint
          - coalesce((select sum(p.amount)::bigint from payment p where p.invoice_id = i.id and p.active and p.paid_on <= ${asOf}::date), 0::bigint)
          - coalesce((select sum(r.credit)::bigint from sales_return r where r.order_id = i.order_id and r.credited_at is not null and r.credit > 0 and (r.credited_at at time zone 'Asia/Manila')::date <= ${asOf}::date), 0::bigint)
          + coalesce((select sum(rf.amount)::bigint from refund rf where rf.invoice_id = i.id and rf.method <> 'credit' and rf.refunded_on <= ${asOf}::date), 0::bigint)
        ) as balance,
        (case when ${neverLateSql} then 0 else ${asOf}::date - i.due_on end)::int as late,
        ${notDeliveredSql} as on_delivery
      from invoice i
      join sales_order o on o.id = i.order_id
      where i.status <> 'cancelled' and i.issued_on <= ${asOf}::date
    ) x
    where x.balance > 0

    union all

    select y.source, y.doc_id, y.number, y.issued_on, y.due_on, y.customer_id, y.balance, y.late, y.on_delivery
    from (
      select
        (case when d.zoho_id is not null then 'Old system' else 'Books' end)::text as source,
        d.id::bigint as doc_id,
        d.number,
        d.doc_date as issued_on,
        coalesce(d.due_date, d.doc_date) as due_on,
        d.customer_id,
        round(
          (
            d.balance
            + coalesce((
              select sum(k.amount)
              from book_link k
              join book_doc src on src.id = k.from_doc
              where k.to_doc = d.id
                and src.kind in ('customer_payment', 'credit_note')
                and src.status <> 'void'
                and src.voided_at is null
                and coalesce(k.on_date, src.doc_date) > ${asOf}::date
            ), 0)
          ) * d.fx_rate
        )::bigint as balance,
        (${asOf}::date - coalesce(d.due_date, d.doc_date))::int as late,
        false as on_delivery
      from book_doc d
      where d.kind = 'invoice'
        and d.customer_id is not null
        and d.status not in ('void', 'draft', 'pending_approval')
        and d.voided_at is null
        and d.doc_date <= ${asOf}::date
    ) y
    where y.balance > 0

    union all

    select
      'Opening'::text as source,
      c.id::bigint as doc_id,
      'Opening balance'::text as number,
      null::date as issued_on,
      null::date as due_on,
      c.id as customer_id,
      c.opening_receivables::bigint as balance,
      366::int as late,
      false as on_delivery
    from customer c
    where c.opening_receivables > 0
  )`;
}

/**
 * Available unused customer credits (credit notes, unapplied customer payments, and CRM kept refunds)
 * as of `asOf` (YYYY-MM-DD).
 */
export function arCreditsSql(asOf: string): SQL {
  return sql`(
    select z.customer_id, sum(z.credit)::bigint as credit
    from (
      select
        d.customer_id,
        greatest(
          0::bigint,
          round(
            (
              d.balance
              + coalesce((
                select sum(k.amount)
                from book_link k
                join book_doc target on target.id = k.to_doc
                where k.from_doc = d.id
                  and target.kind = 'invoice'
                  and target.status <> 'void'
                  and target.voided_at is null
                  and coalesce(k.on_date, d.doc_date) > ${asOf}::date
              ), 0)
              + coalesce((
                select sum(k.amount)
                from book_link k
                join book_doc rf on rf.id = k.from_doc
                where k.to_doc = d.id
                  and rf.kind = 'refund'
                  and rf.status <> 'void'
                  and rf.voided_at is null
                  and coalesce(k.on_date, rf.doc_date) > ${asOf}::date
              ), 0)
            ) * d.fx_rate
          )::bigint
          - coalesce((
            select sum(p.amount)::bigint
            from payment p
            where p.active and p.credit_doc_id = d.id and p.paid_on <= ${asOf}::date
          ), 0::bigint)
        ) as credit
      from book_doc d
      where d.kind in ('credit_note', 'customer_payment')
        and d.customer_id is not null
        and d.status not in ('void', 'draft')
        and d.voided_at is null
        and d.doc_date <= ${asOf}::date

      union all

      select
        i.customer_id,
        greatest(
          0::bigint,
          r.amount::bigint
          - coalesce((
            select sum(p.amount)::bigint
            from payment p
            where p.active and p.credit_refund_id = r.id and p.paid_on <= ${asOf}::date
          ), 0::bigint)
        ) as credit
      from refund r
      join invoice i on i.id = r.invoice_id
      where r.method = 'credit'
        and r.refunded_on <= ${asOf}::date
    ) z
    where z.credit > 0
    group by z.customer_id
  )`;
}

/**
 * Every approved open payable bill as of `asOf` (YYYY-MM-DD):
 * - Excludes `draft`, `void`, `pending_approval`
 * - Uses net payable (after bill EWT) and rolls back vendor payments / vendor credits linked after `asOf`
 */
export function apOpenSql(asOf: string): SQL {
  return sql`(
    select *
    from (
      select
        d.id::bigint as doc_id,
        d.number,
        d.doc_date,
        coalesce(d.due_date, d.doc_date) as due_date,
        d.supplier_id,
        coalesce(s.name, d.party_name, 'Supplier') as supplier,
        round(
          (
            d.balance
            + coalesce((
              select sum(k.amount)
              from book_link k
              join book_doc src on src.id = k.from_doc
              where k.to_doc = d.id
                and src.kind in ('vendor_payment', 'vendor_credit')
                and src.status <> 'void'
                and src.voided_at is null
                and coalesce(k.on_date, src.doc_date) > ${asOf}::date
            ), 0)
          ) * d.fx_rate
        )::bigint as balance,
        (${asOf}::date - coalesce(d.due_date, d.doc_date))::int as late
      from book_doc d
      left join supplier s on s.id = d.supplier_id
      where d.kind = 'bill'
        and d.status not in ('void', 'draft', 'pending_approval')
        and d.voided_at is null
        and d.doc_date <= ${asOf}::date
    ) b
    where b.balance > 0
  )`;
}

/**
 * Available unused vendor credits (vendor credits & unapplied vendor payments) as of `asOf` (YYYY-MM-DD).
 */
export function apCreditsSql(asOf: string): SQL {
  return sql`(
    select *
    from (
      select
        d.supplier_id,
        coalesce(s.name, d.party_name, 'Supplier') as supplier,
        round(
          (
            d.balance
            + coalesce((
              select sum(k.amount)
              from book_link k
              join book_doc bill on bill.id = k.to_doc
              where k.from_doc = d.id
                and bill.kind = 'bill'
                and bill.status <> 'void'
                and bill.voided_at is null
                and coalesce(k.on_date, d.doc_date) > ${asOf}::date
            ), 0)
          ) * d.fx_rate
        )::bigint as credit
      from book_doc d
      left join supplier s on s.id = d.supplier_id
      where d.kind in ('vendor_credit', 'vendor_payment')
        and d.status not in ('void', 'draft')
        and d.voided_at is null
        and d.doc_date <= ${asOf}::date
    ) c
    where c.credit > 0
  )`;
}

// Keep unused import check satisfied in TypeScript if needed
export { glOrderSql };
