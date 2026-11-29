// What customers owe, one rule for the heads' and the CEO's pages (29 Nov, the full check: "Customers
// owe us" was three figures). finance/dues.ts is the rule (Finance's own file): cash on delivery is
// not owed until it is delivered (15 Nov), advance pay not until Finance has checked the money, and a
// guarantee letter's money is the agency's while the agency hasn't paid (26 Nov). Collections, the
// team board (Whole business, a head's Money tab, a person's "They owe") and the CEO's Home read
// these, so each says the same owed figure and names what waits apart.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { awaitingPaymentSql, glWaitingSql } from "../finance/dues";

/** An invoice (aliases `i`, `o`) not owed yet: dues.ts's `cod_waiting` (cash on delivery until
 *  delivered, advance pay until Finance has checked the money). Collections counted a paid-in-advance
 *  order as owed from Management's approval, the CEO's card only once Finance confirmed the slip
 *  (₱3,233 beside ₱276, 29 Nov). */
export const notOwedYetSql: SQL = sql`((i.terms = 'cod' and o.status <> 'completed') or ${awaitingPaymentSql})`;

/** Paid in advance, the money Finance hasn't checked yet (aliases `i`, `o`): said apart, named. */
export const awaitingCheckSql: SQL = awaitingPaymentSql;

/** An invoice (aliases `i`, `o`) whose open balance is the agencies' money still owed: counted as
 *  owed, a guarantee letter's the agency hasn't paid anything on yet (dues.ts's `gl_waiting`). */
export const agencyOwedSql: SQL = sql`(i.status = 'open' and i.total > i.paid and not ${notOwedYetSql} and ${glWaitingSql})`;

/** The agency named on a guarantee letter's order (aliases `o`): its case's, else the order's source. */
export const agencyOfOrderSql: SQL = sql`coalesce((select g.agency from lead g where g.order_id = o.id and g.road = 'gl' order by g.id desc limit 1), o.source)`;

/** The guarantee letters' money the agencies haven't paid yet (dues.ts's `gl_waiting`), on the
 *  invoices counted as owed, of the orders `whose` names (alias `o`): in all and patient by patient,
 *  with the agency. Still the company's to collect (26 Nov), but the agency's, not the patient's own
 *  debt: Collections, the CEO's card and a head's Guarantee letters card say it with this figure. */
export async function agencyMoney(
  db: Database,
  whose: SQL,
): Promise<{ amount: number; customers: { customerId: number; amount: number; agency: string | null }[] }> {
  const found = await rows<{ customerId: number; amount: number; agency: string | null }>(
    db,
    sql`select i.customer_id::int as "customerId", sum(i.total - i.paid)::float8 as amount, min(${agencyOfOrderSql}) as agency
      from invoice i join sales_order o on o.id = i.order_id
      where ${agencyOwedSql} and ${whose}
      group by i.customer_id
      order by sum(i.total - i.paid) desc, i.customer_id`,
  );
  return { amount: found.reduce((sum, one) => sum + one.amount, 0), customers: found };
}
