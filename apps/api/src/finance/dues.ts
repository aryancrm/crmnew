import { type SQL, sql } from "drizzle-orm";

/** An advance-pay invoice (aliases `i`, `o`) made at Management's approval whose money Finance
 *  hasn't checked yet: not owed and not late — Finance's check is where that money comes in (it
 *  is what the order waits for). An Online case's order goes to Finance like any other (18 Nov);
 *  an order Management let skip Finance is left as it was. */
export const awaitingPaymentSql = sql`(i.terms = 'advance' and o.finance_check and o.finance_checked_at is null)`;

/** An advance payment Finance can check now (aliases `i`, `o`): money still to come in on its open
 *  invoice, the order at Finance's payment check. One on hold waits for the hold's answer first: it
 *  is on Finance's On hold tab, not its Needs you (29 Nov, the structure check: the Home said "2
 *  advance payments wait" over a list of 1). Finance's Home, its morning reminder and that
 *  reminder's line under Needs you read this one rule. */
export const advanceAtCheckSql = sql`(i.status = 'open' and i.total > i.paid and ${awaitingPaymentSql} and o.status = 'finance_check')`;

/** A guarantee letter's order (alias `o`): its type, or the PAP case it came from. Never null (an
 *  order with no type would make it so, and hide every other debt where it is or-ed in). A
 *  guarantee letter is one way of paying among the others (Aryan, 29 Nov: "it is just one way"). */
export const glOrderSql = sql`(coalesce(o.order_type = 'gl', false)
  or exists (select 1 from lead gl_case where gl_case.order_id = o.id and gl_case.road = 'gl'))`;

/** The agency of a guarantee letter's order (alias `o`) as its code ("pcso"): its case's, else the
 *  one picked on the order (its source); null when neither names one. */
export const glAgencySql = sql`coalesce((select g.agency from lead g where g.order_id = o.id and g.road = 'gl'
  order by g.id desc limit 1), nullif(o.source, ''))`;

/** The cash on a delivered cash-on-delivery invoice (aliases `i`, `o`) that the rider or courier
 *  collected at the door and Dispatch noted, and Finance hasn't recorded yet (what Finance recorded
 *  since the note counts against it, as the order's "Send to customer" counts it): an amount, never
 *  more than what is left to pay; 0 on every other invoice. */
export const riderCashSql = sql`(case when i.terms = 'cod' and i.status = 'open' and o.status = 'completed'
    and o.cod_collected is not null and o.cod_noted_at is not null
  then greatest(0, least(i.total - i.paid, o.cod_collected - (select coalesce(sum(rp.amount), 0) from payment rp
    where rp.invoice_id = i.id and rp.active and rp.at >= o.cod_noted_at)))
  else 0 end)`;

/** Never late on a fixed day (aliases `i`, `o`): a guarantee letter's money comes when the agency
 *  pays (Aryan, 29 Nov: "we don't know if 60 or 90 days"), and cash the rider collected at the door
 *  is no one's late debt while it waits for Finance to record it ("Cash with the rider: Finance
 *  records it"). */
export const neverLateSql = sql`(${glOrderSql} or ${riderCashSql} > 0)`;

/** Not owed yet (aliases `i`, `o`): credit and cash on delivery until delivered, advance pay until
 *  Finance has checked the money. */
export const notDeliveredSql = sql`((i.terms in ('cod', 'days') and o.status <> 'completed') or ${awaitingPaymentSql})`;

/** Not due yet, so never late (aliases `i`, `o`): what isn't owed yet (`notDeliveredSql`), and what
 *  is never late on a fixed day (`neverLateSql`). Every "past due" and "overdue" reads this. */
export const notDueSql = sql`(${notDeliveredSql} or ${neverLateSql})`;

/** A guarantee letter's invoice (aliases `i`, `o`) the agency hasn't paid anything on yet: the
 *  agency's money, not the patient's debt (Aryan, 26 Nov: the medicine goes first, the agency pays
 *  months later). The company is still owed it (its totals keep it); a patient's own dues, their
 *  next order's checks and their seller's reminders leave it out (`and not dd.gl_waiting`). Never
 *  null (an order with no type would make it so, and hide every other debt): false unless both. */
export const glWaitingSql = sql`coalesce(${glOrderSql}
  and not exists (select 1 from payment gl_paid where gl_paid.invoice_id = i.id and gl_paid.active and gl_paid.payer = 'agency'), false)`;

/**
 * Every amount a customer owes, wherever it was billed (Aryan, 17 Nov: Finance checks what the
 * hospital or patient already owes before the order goes on): this CRM's open invoices, Zoho's
 * unpaid invoices, and what Zoho had them owing before its invoices (their opening balance, as
 * old as it gets). One row per amount: the customer, what is left to pay, how many days past its
 * due day (0 for what is never late: a guarantee letter's, or while the rider's cash waits for
 * Finance), whether it is cash on delivery not delivered yet or advance pay not checked yet (not
 * owed till then), its terms and MedRep, and its order (this CRM's invoices: an order's own
 * invoice is left out when Finance or Management looks at what the customer owed before it).
 *
 * Cash the rider collected at the door that Finance hasn't recorded yet is a row of its own
 * (`rider_cash`): the customer paid it, so it isn't theirs to owe (`cod_waiting`: their own dues,
 * Management's check and their seller's lists leave it out), while the company's totals keep it
 * until Finance records it (29 Nov, Aryan's answers: "cash at the door, see it your way").
 */
export const duesSql = (today: string): SQL => sql`(
  select x.customer_id, x.balance, x.late, x.on_delivery, x.cod_waiting, x.terms, x.days, x.medrep_id, x.source,
    x.order_id, x.gl_waiting, x.rider_cash, x.gl
  from (
    select i.customer_id, (i.total - i.paid - ${riderCashSql})::bigint as balance,
      (case when ${neverLateSql} then 0 else ${today}::date - i.due_on end) as late,
      ${notDeliveredSql} as on_delivery,
      ((i.terms = 'cod' and o.status <> 'completed') or ${awaitingPaymentSql}) as cod_waiting,
      i.terms, o.payment_days as days, o.medrep_id, 'crm' as source, i.order_id,
      ${glWaitingSql} as gl_waiting, false as rider_cash, ${glOrderSql} as gl
    from invoice i join sales_order o on o.id = i.order_id where i.status = 'open' and i.total > i.paid
    union all
    select i.customer_id, ${riderCashSql}::bigint, 0, false, true, i.terms, o.payment_days, o.medrep_id, 'crm', i.order_id,
      false, true, false
    from invoice i join sales_order o on o.id = i.order_id
    where i.status = 'open' and i.total > i.paid and i.terms = 'cod' and o.cod_collected is not null and ${riderCashSql} > 0
  ) x where x.balance > 0
  union all
  select d.customer_id, round(d.balance * d.fx_rate)::bigint, (${today}::date - coalesce(d.due_date, d.doc_date)),
    false, false, 'days', null, null, 'zoho', null::bigint, false, false, false
  from book_doc d
  where d.kind = 'invoice' and d.zoho_id is not null and d.customer_id is not null and d.balance > 0
    and d.status not in ('void', 'draft') and d.voided_at is null
  union all
  select c.id, c.opening_receivables, 366, false, false, 'days', null, null, 'zoho_opening', null::bigint, false, false, false
  from customer c where c.opening_receivables > 0
)`;

/** What the company let go of a guarantee letter's rest on an invoice, in centavos (`letGoSql`:
 *  alias `i`): the agency paid less and Finance chose to let the rest go. The invoice is then
 *  settled, never "Paid" (Aryan, 29 Nov: "Paid" only when paid in full). It changes nothing owed:
 *  it only names it. */
export const letGoOf = (invoiceId: SQL) => sql`(select coalesce(sum(lg.amount), 0) from payment lg
  where lg.invoice_id = ${invoiceId} and lg.active and lg.method = 'deduction' and lg.deduction_kind = 'gl_waived')`;
export const letGoSql = letGoOf(sql`i.id`);

/** What was paid on an invoice (alias `i`) without cash: never given back as money. */
const notCashOnSql = sql`(select coalesce(sum(pp.amount), 0) from payment pp where pp.invoice_id = i.id and pp.active and pp.method in ('points', 'withholding', 'credit', 'deduction'))`;

/** How many refunds Finance owes, as its Refunds owed list counts them: a cancelled order's
 *  money not given back yet, and money paid beyond a bill a return lowered. One count for the
 *  menu's badge and the board (the badge counted only the cancelled ones before 23 Nov). */
export const refundsOwedCountSql = sql`(
  (select count(*) from invoice i join sales_order o on o.id = i.order_id
    where i.status = 'cancelled' and o.status = 'cancelled' and i.paid - ${notCashOnSql} > i.refunded)
  + (select count(*) from invoice i
    where i.status <> 'cancelled' and least(i.paid - i.refunded - i.total, i.paid - i.refunded - ${notCashOnSql}) > 0))`;
