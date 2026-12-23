// One timeline per customer (PLAN 49, step 2, from ovio's activities): everything that happened with
// them, newest first, in one list: their orders' steps, payments, quotations, calls, visits, samples
// and gifts given, follow-ups and papers. It reads what is already kept (no new data) and comes a
// page at a time: each part reads only this customer's own rows, newest first, and stops at a page.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { Me, Timeline, TimelineItem, TimelineKind } from "../types";
import { byCircle, customerDetail, historyCircle, orderInCircle } from "./service";

const PAGE = 30;
const OUTCOME: Record<string, string> = {
  reached: "Reached",
  no_answer: "No answer",
  call_back: "Call back",
  ordered: "Ordered",
  not_interested: "Not interested",
  won_back: "Won back",
};
const PAPER: Record<string, string> = { bir_2303: "BIR 2303", lto_permit: "LTO permit", business_permit: "Business permit" };
const METHOD: Record<string, string> = { cash: "cash", bank: "bank", check: "cheque", ewallet: "e-wallet", other: "other", deduction: "deduction" };

/** The cursor: the last item's time and key ("2026-12-14T03:00:00.000Z|visit:12"). */
function readCursor(before: string | undefined): { at: string; key: string } | null {
  if (!before) return null;
  const [at = "", key = ""] = before.split("|");
  return Number.isNaN(Date.parse(at)) ? null : { at, key };
}

export async function customerTimeline(db: Database, me: Me, id: number, before?: string): Promise<Timeline> {
  // The access check: refuses a customer this person may not see.
  await customerDetail(db, me, id, true);
  const cursor = readCursor(before);
  // Each part only rows older than the cursor, newest first, one page at most: the union then sorts
  // at most a few pages of rows, however long the customer's history.
  const older = (at: ReturnType<typeof sql>, key: ReturnType<typeof sql>) =>
    cursor ? sql`and (${at}, ${key}) < (${cursor.at}::timestamptz, ${cursor.key})` : sql``;
  const part = (inner: ReturnType<typeof sql>) => sql`(${inner} order by at desc, key desc limit ${PAGE + 1})`;

  // Only the seller's team's dealings (15 Dec); the customer's own papers stay for everyone.
  const teamInvoice = historyCircle(me)
    ? sql`exists (select 1 from sales_order ho where ho.id = i.order_id and ${orderInCircle(me, sql`ho`)})`
    : sql`true`;
  const orderAt = sql`e.at`;
  const orderKey = sql`'order:' || e.id`;
  const payAt = sql`pm.at`;
  const payKey = sql`'payment:' || pm.id`;
  const quoteAt = sql`q.created_at`;
  const quoteKey = sql`'quotation:' || q.id`;
  const callAt = sql`ac.at`;
  const callKey = sql`'call:' || ac.id`;
  const visitAt = sql`coalesce(v.done_at, v.day::timestamptz)`;
  const visitKey = sql`'visit:' || v.id`;
  const sampleAt = sql`sm.at`;
  const sampleKey = sql`'sample:' || sm.id`;
  const followAt = sql`f.made_at`;
  const followKey = sql`'follow_up:' || f.id`;
  const paperAt = sql`cf.at`;
  const paperKey = sql`'paper:' || cf.id`;

  const found = await rows<{
    key: string;
    kind: TimelineKind;
    at: string;
    code: string | null;
    detail: string | null;
    note: string | null;
    by: string | null;
    ref: number | null;
    amount: number | null;
  }>(
    db,
    sql`select * from (
      ${part(sql`select ${orderKey} as key, 'order' as kind, ${orderAt} as at, o.code, e.message as detail, null::text as note,
          p.name as by, o.id::int as ref, null::int as amount
        from order_event e join sales_order o on o.id = e.order_id left join person p on p.id = e.by_person
        where o.customer_id = ${id} and ${orderInCircle(me, sql`o`)} ${older(orderAt, orderKey)}`)}
      union all
      ${part(sql`select ${payKey} as key, 'payment' as kind, ${payAt} as at, i.code, pm.method as detail, pm.reference as note, p.name as by, i.order_id::int as ref, pm.amount::bigint::float8 as amount
        from payment pm join invoice i on i.id = pm.invoice_id left join person p on p.id = pm.by_person
        where pm.customer_id = ${id} and pm.active and ${teamInvoice} ${older(payAt, payKey)}`)}
      union all
      ${part(sql`select ${quoteKey} as key, 'quotation' as kind, ${quoteAt} as at, q.code, q.status as detail, null::text as note, p.name as by, q.id::int as ref, null::int as amount
        from quotation q left join person p on p.id = q.raised_by
        where q.customer_id = ${id} and ${byCircle(me, sql`q.raised_by`)} ${older(quoteAt, quoteKey)}`)}
      union all
      ${part(sql`select ${callKey} as key, 'call' as kind, ${callAt} as at, null::text as code, ac.outcome as detail, ac.note, p.name as by, null::int as ref, null::int as amount
        from account_call ac left join person p on p.id = ac.by_person
        where ac.customer_id = ${id} and ${byCircle(me, sql`ac.by_person`)} ${older(callAt, callKey)}`)}
      union all
      ${part(sql`select ${visitKey} as key, 'visit' as kind, ${visitAt} as at, null::text as code, v.status as detail, nullif(concat_ws(' · ', v.objective, v.notes), '') as note, p.name as by, v.id::int as ref, null::int as amount
        from visit v left join person p on p.id = v.person_id
        where v.customer_id = ${id} and v.status in ('done', 'skipped') and ${byCircle(me, sql`v.person_id`)} ${older(visitAt, visitKey)}`)}
      union all
      ${part(sql`select ${sampleKey} as key, 'sample' as kind, ${sampleAt} as at, m.name as code, sm.kind as detail, sm.qty::text as note, p.name as by, null::int as ref, null::int as amount
        from sample_move sm join medicine m on m.id = sm.medicine_id left join person p on p.id = sm.by_person
        where sm.customer_id = ${id} and sm.what = 'given' and ${byCircle(me, sql`sm.by_person`)} ${older(sampleAt, sampleKey)}`)}
      union all
      ${part(sql`select ${followKey} as key, 'follow_up' as kind, ${followAt} as at, f.due_on::text as code, f.status as detail, f.what as note, p.name as by, null::int as ref, null::int as amount
        from field_follow_up f left join person p on p.id = f.person_id
        where f.customer_id = ${id} and ${byCircle(me, sql`f.person_id`)} ${older(followAt, followKey)}`)}
      union all
      ${part(sql`select ${paperKey} as key, 'paper' as kind, ${paperAt} as at, null::text as code, cf.kind as detail, cf.name as note, p.name as by, null::int as ref, null::int as amount
        from customer_file cf left join person p on p.id = cf.by_person
        where cf.customer_id = ${id} and cf.active ${older(paperAt, paperKey)}`)}
    ) t order by at desc, key desc limit ${PAGE + 1}`,
  );

  const page = found.slice(0, PAGE);
  const items = page.map((one): TimelineItem => {
    const at = new Date(one.at).toISOString();
    const base = { key: one.key, kind: one.kind, at, by: one.by, note: null as string | null, to: null as string | null, amount: null as number | null };
    switch (one.kind) {
      case "order":
        return { ...base, text: `${one.code ?? "Order"} ${one.detail ?? ""}`.trim(), to: one.ref ? `/orders/${one.ref}` : null };
      case "payment":
        return {
          ...base,
          text: `Paid by ${METHOD[one.detail ?? ""] ?? one.detail ?? "payment"}${one.code ? ` on ${one.code}` : ""}`,
          note: one.note,
          amount: one.amount,
          to: one.ref ? `/orders/${one.ref}` : null,
        };
      case "quotation":
        return { ...base, text: `Quotation ${one.code ?? ""} made${one.detail ? ` · now ${one.detail}` : ""}`.replace(/\s+/g, " "), to: one.ref ? `/quotations/${one.ref}` : null };
      case "call":
        return { ...base, text: `Call: ${OUTCOME[one.detail ?? ""] ?? one.detail ?? ""}`, note: one.note };
      case "visit":
        return { ...base, text: one.detail === "skipped" ? "Visit skipped" : "Visited", note: one.note, to: one.ref ? `/visits/${one.ref}` : null };
      case "sample":
        return { ...base, text: `Gave ${one.note ?? ""} ${one.detail === "gifts" ? "gift" : "sample"}${one.note === "1" ? "" : "s"} of ${one.code ?? "a medicine"}` };
      case "follow_up":
        return {
          ...base,
          text: one.detail === "done" ? "Follow-up done" : one.detail === "dropped" ? "Follow-up dropped" : `Follow-up set for ${one.code ?? "later"}`,
          note: one.note,
        };
      case "paper":
        return { ...base, text: `Paper added: ${PAPER[one.detail ?? ""] ?? one.detail ?? "a paper"}`, note: one.note };
    }
  });
  const last = items[items.length - 1];
  return { items, next: found.length > PAGE && last ? `${last.at}|${last.key}` : null };
}
