// Operational and commercial insight reports: sales by channel & branch, top medicines, stock
// age & turnover, ABC classification, purchases, online cases, and BIR Senior/PWD relief.
// Reads canonical CRM and Books/historical tables together so all entries reflect consistently.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { inForce } from "../org/service";
import { leadOfBox, SHEET_PLACE, sheetNameOfBox } from "../sales/service";
import type { Insight, Me, Role } from "../types";
import { LEDGER_INSIGHTS } from "./ledger-reports";
import { CAME_IN_SQL, PLACE_SQL } from "../online/business";

const SALES_ROLES: Role[] = ["ceo", "admin", "management", "finance"];
const STOCK_ROLES: Role[] = ["ceo", "admin", "management", "finance", "inventory"];
const BUY_ROLES: Role[] = ["ceo", "admin", "finance", "inventory"];

const isDay = (value?: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
function period(asked: { from?: string | null; to?: string | null }) {
  const to = isDay(asked.to) ? (asked.to as string) : todayManila();
  const from = isDay(asked.from) ? (asked.from as string) : `${to.slice(0, 7)}-01`;
  if (from > to) throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return { from, to, beforeFrom: shift(from, -days), beforeTo: shift(from, -1) };
}

/** Every medicine line sold across CRM invoices, manual Books invoices, and historical orders. */
const SOLD_LINES = sql`(
  select i.issued_on as day, coalesce(m.name || coalesce(' ' || m.strength, ''), oi.name_then) as medicine, oi.medicine_id,
    oi.qty::bigint as qty, oi.amount as amount
  from invoice i join order_item oi on oi.order_id = i.order_id join medicine m on m.id = oi.medicine_id
  where i.status <> 'cancelled'
  union all
  select d.doc_date, coalesce(m.name || coalesce(' ' || m.strength, ''), l.item_name, l.description, 'Item'), l.medicine_id,
    coalesce(l.qty, 0)::bigint,
    round((coalesce(l.amount, 0) + case when coalesce(d.fields->>'Is Inclusive Tax', 'false') = 'true' then 0 else coalesce(l.tax_amount, 0) end) * d.fx_rate)::bigint
  from book_doc d join book_line l on l.doc_id = d.id left join medicine m on m.id = l.medicine_id
  where d.kind = 'invoice' and d.zoho_id is null and d.status not in ('void', 'draft') and d.voided_at is null and coalesce(l.qty, 0) > 0
  union all
  select o.ordered_on, coalesce(m.name || coalesce(' ' || m.strength, ''), p.name), m.id, p.qty::bigint, (p.qty::bigint * p.unit_price)
  from past_order o join past_order_item p on p.past_order_id = o.id
    left join lateral (select x.id, x.name, x.strength from medicine x where x.sku = p.sku
      or x.id = (select s.medicine_id from medicine_sku s where s.sku = p.sku limit 1) limit 1) m on true
  where o.status in ('invoiced', 'partially_invoiced', 'closed') and not p.free
) s`;

/** The same lines with salesperson and customer city across CRM, manual Books, and historical orders. */
const SOLD_BY = sql`(
  select i.issued_on as day, coalesce(m.name || coalesce(' ' || m.strength, ''), oi.name_then) as medicine, oi.medicine_id,
    coalesce(a.name, rep.name) as seller, coalesce(nullif(trim(c.city), ''), 'No city written') as city, i.id as invoice,
    oi.qty::bigint as qty, oi.amount as amount
  from invoice i join sales_order o on o.id = i.order_id join order_item oi on oi.order_id = i.order_id
    join medicine m on m.id = oi.medicine_id join customer c on c.id = i.customer_id join person rep on rep.id = o.medrep_id
    left join seat st on st.id = o.seat_id left join area a on a.id = st.area_id
  where i.status <> 'cancelled' and not oi.free
  union all
  select d.doc_date, coalesce(m.name || coalesce(' ' || m.strength, ''), l.item_name, l.description, 'Item'), l.medicine_id,
    coalesce(nullif(trim(coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')), ''), 'Books Direct'),
    coalesce(nullif(trim(c.city), ''), 'No city written'), d.id,
    coalesce(l.qty, 0)::bigint,
    round((coalesce(l.amount, 0) + case when coalesce(d.fields->>'Is Inclusive Tax', 'false') = 'true' then 0 else coalesce(l.tax_amount, 0) end) * d.fx_rate)::bigint
  from book_doc d join book_line l on l.doc_id = d.id left join medicine m on m.id = l.medicine_id left join customer c on c.id = d.customer_id
  where d.kind = 'invoice' and d.zoho_id is null and d.status not in ('void', 'draft') and d.voided_at is null and coalesce(l.qty, 0) > 0
  union all
  select o.ordered_on, coalesce(m.name || coalesce(' ' || m.strength, ''), p.name), m.id,
    coalesce(nullif(trim(o.seller), ''), 'No salesperson written'), coalesce(nullif(trim(c.city), ''), 'No city written'), -o.id,
    p.qty::bigint, (p.qty::bigint * p.unit_price)
  from past_order o join past_order_item p on p.past_order_id = o.id join customer c on c.id = o.customer_id
    left join lateral (select x.id, x.name, x.strength from medicine x where x.sku = p.sku
      or x.id = (select s.medicine_id from medicine_sku s where s.sku = p.sku limit 1) limit 1) m on true
  where o.status in ('invoiced', 'partially_invoiced', 'closed') and not p.free
) s`;

type Column = Insight["columns"][number];
const col = (key: string, label: string, kind: Column["kind"] = "text"): Column => ({ key, label, kind });

async function salesTrend(db: Database, asked: { to?: string | null }): Promise<Insight> {
  const to = isDay(asked.to) ? (asked.to as string) : todayManila();
  const last = `${to.slice(0, 7)}-01`;
  const first = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 6, 1)).toISOString().slice(0, 10);
  const found = await rows<{ channel: string; month: string; amount: number; box: number | null }>(
    db,
    // By the target sheet's channel: the seller's seat's box on the Company tree, as Sales by channel.
    sql`with recursive ${SHEET_PLACE}
      select case when biz.id is not null then ${sheetNameOfBox(sql`box.id`)} else 'Not tied to a seat yet' end as channel, to_char(s.issued_on, 'YYYY-MM') as month, sum(s.total)::float8 as amount,
        max(case when biz.id is not null then box.id end)::int as box
      from sale_invoice s left join seat st on st.id = s.seat_id left join place pl on pl.id = st.unit_id
        left join org_unit biz on biz.id = pl.business and biz.kind = 'business' left join org_unit box on box.id = pl.box
      where s.status <> 'cancelled' and s.issued_on >= ${first}::date and s.issued_on <= ${to}::date
      group by 1, 2`,
  );
  const months: string[] = [];
  for (let at = new Date(`${first}T00:00:00Z`); at.toISOString().slice(0, 10) <= last; at.setUTCMonth(at.getUTCMonth() + 1))
    months.push(at.toISOString().slice(0, 7));
  const channels = [...new Set(found.map((one) => one.channel))];
  const table = channels
    .map((channel) => {
      // The channel's row opens the channel: its people, each against their target.
      const box = found.find((one) => one.channel === channel && one.box)?.box;
      const row: Record<string, string | number | null> = { channel, _link: box ? `/my-team?unit=${box}` : null };
      let total = 0;
      for (const month of months) {
        const amount = found.find((one) => one.channel === channel && one.month === month)?.amount ?? 0;
        row[month] = amount;
        total += amount;
      }
      row.total = total;
      return row;
    })
    .sort((a, b) => Number(b.total) - Number(a.total));
  const totals: Record<string, string | number> = { channel: "Total" };
  for (const key of [...months, "total"]) totals[key] = table.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  return {
    title: "Sales by channel, month by month",
    note: "Total billed across CRM & Books invoices, grouped by the selling seat's channel ('Not tied to a seat yet' reflects unassigned salespeople).",
    columns: [col("channel", "Channel"), ...months.map((month) => col(month, month, "money")), col("total", "Six months", "money")],
    rows: table,
    totals,
  };
}

/** Sales by branch (warehouse), month by month: CRM & Books invoices unified on tax-inclusive totals. */
async function salesByBranch(db: Database, asked: { to?: string | null }): Promise<Insight> {
  const to = isDay(asked.to) ? (asked.to as string) : todayManila();
  const last = `${to.slice(0, 7)}-01`;
  const first = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 6, 1)).toISOString().slice(0, 10);
  const found = await rows<{ branch: string; month: string; amount: number }>(
    db,
    sql`select branch, month, sum(amount)::float8 as amount from (
        select coalesce(w.name, 'No warehouse yet') as branch, to_char(i.issued_on, 'YYYY-MM') as month, i.total::bigint as amount
        from invoice i join sales_order o on o.id = i.order_id left join warehouse w on w.id = o.warehouse_id
        where i.status <> 'cancelled' and i.issued_on between ${first}::date and ${to}::date
        union all
        select coalesce(nullif(l.warehouse, ''), nullif(d.fields->>'Warehouse Name', ''), 'No warehouse specified'), to_char(d.doc_date, 'YYYY-MM'),
          round((coalesce(l.amount, 0) + case when d.zoho_id is null and coalesce(d.fields->>'Is Inclusive Tax', 'false') = 'true' then 0 else coalesce(l.tax_amount, 0) end) * d.fx_rate)::bigint
        from book_doc d join book_line l on l.doc_id = d.id
        where d.kind = 'invoice' and d.status not in ('void', 'draft') and d.voided_at is null and d.doc_date between ${first}::date and ${to}::date
      ) x group by 1, 2`,
  );
  const months: string[] = [];
  for (let at = new Date(`${first}T00:00:00Z`); at.toISOString().slice(0, 10) <= last; at.setUTCMonth(at.getUTCMonth() + 1))
    months.push(at.toISOString().slice(0, 7));
  const branches = [...new Set(found.map((one) => one.branch))];
  const table = branches
    .map((branch) => {
      // A warehouse's row opens this CRM's orders sent from it in the same months, by month (the
      // report maker's list; a warehouse written only on a Books invoice has no order of ours).
      const ours = !/^No warehouse/.test(branch);
      const row: Record<string, string | number | null> = {
        branch,
        _link: ours
          ? `/reports/new?a=${encodeURIComponent(
              JSON.stringify({ source: "orders", range: "custom", from: first, to, dateField: "ordered", groupBy: ["ordered@month"], columns: ["total"], filters: [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }, { field: "warehouse", op: "in", value: [branch] }] }),
            )}&t=${encodeURIComponent(`This CRM's orders from ${branch}, by month`)}`
          : null,
      };
      let total = 0;
      for (const month of months) {
        const amount = found.find((one) => one.branch === branch && one.month === month)?.amount ?? 0;
        row[month] = amount;
        total += amount;
      }
      row.total = total;
      return row;
    })
    .sort((a, b) => Number(b.total) - Number(a.total));
  const totals: Record<string, string | number> = { branch: "Total" };
  for (const key of [...months, "total"]) totals[key] = table.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  return {
    title: "Sales by branch, month by month",
    note: "Total billed across CRM & Books invoices by dispatch/line warehouse (tax-inclusive).",
    columns: [col("branch", "Branch (warehouse)"), ...months.map((month) => col(month, month, "money")), col("total", "Six months", "money")],
    rows: table,
    totals,
  };
}

async function topMedicines(db: Database, asked: { from?: string | null; to?: string | null }): Promise<Insight> {
  const { from, to, beforeFrom, beforeTo } = period(asked);
  const found = await rows<{ medicine: string; qty: number; amount: number; qtyBefore: number; amountBefore: number }>(
    db,
    sql`select s.medicine, '/medicines/' || min(s.medicine_id) as "_link",
        coalesce(sum(s.qty) filter (where s.day between ${from}::date and ${to}::date), 0)::float8 as qty,
        coalesce(sum(s.amount) filter (where s.day between ${from}::date and ${to}::date), 0)::float8 as amount,
        coalesce(sum(s.qty) filter (where s.day between ${beforeFrom}::date and ${beforeTo}::date), 0)::float8 as "qtyBefore",
        coalesce(sum(s.amount) filter (where s.day between ${beforeFrom}::date and ${beforeTo}::date), 0)::float8 as "amountBefore"
      from ${SOLD_LINES} where s.day between ${beforeFrom}::date and ${to}::date
      group by 1 having sum(s.amount) filter (where s.day between ${from}::date and ${to}::date) > 0
      order by 4 desc limit 100`,
  );
  return {
    title: "Top medicines",
    note: `Sold ${from} to ${to} vs. the prior period (${beforeFrom} to ${beforeTo}) across CRM & Books invoices (excluding freebies).`,
    columns: [col("medicine", "Medicine"), col("qty", "Pieces", "number"), col("amount", "Sold", "money"), col("amountBefore", "Before", "money"), col("change", "Change", "percent")],
    rows: found.map((row) => ({ ...row, change: row.amountBefore ? Math.round(((row.amount - row.amountBefore) / row.amountBefore) * 1000) / 10 : "new" })),
    totals: { medicine: "Total", qty: found.reduce((n, row) => n + row.qty, 0), amount: found.reduce((n, row) => n + row.amount, 0), amountBefore: found.reduce((n, row) => n + row.amountBefore, 0) },
  };
}

async function stockAging(db: Database): Promise<Insight> {
  const today = todayManila();
  const found = await rows<Record<string, string | number>>(
    db,
    sql`select m.name || coalesce(' ' || m.strength, '') as medicine, w.name as warehouse, b.batch_no as batch,
        to_char(b.expires_on, 'YYYY-MM-DD') as expires, s.qty::float8 as qty, (s.qty::bigint * coalesce(b.unit_cost, 0))::float8 as value, '/medicines/' || m.id as "_link",
        (${today}::date - (b.created_at at time zone 'Asia/Manila')::date)::int as "daysHeld",
        case when b.expires_on is null then 'No expiry'
          when b.expires_on < ${today}::date then 'Expired'
          when b.expires_on < ${today}::date + 90 then 'Within 90 days'
          when b.expires_on < ${today}::date + 180 then 'Within 180 days'
          else 'Later' end as expiry
      from stock s join batch b on b.id = s.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = s.warehouse_id
      where s.qty > 0
      order by b.expires_on nulls last, m.name`,
  );
  const value = found.reduce((sum, row) => sum + Number(row.value), 0);
  return {
    title: "Stock by age and expiry",
    note: "Every batch on a shelf: how long it has been here, when it expires, and what it cost. Soonest to expire first.",
    columns: [col("medicine", "Medicine"), col("warehouse", "Warehouse"), col("batch", "Batch"), col("expires", "Expires"), col("expiry", "Expiry"), col("daysHeld", "Days held", "number"), col("qty", "Pieces", "number"), col("value", "Value at cost", "money")],
    rows: found,
    totals: { medicine: "Total", qty: found.reduce((sum, row) => sum + Number(row.qty), 0), value },
  };
}

async function stockTurnover(db: Database): Promise<Insight> {
  const today = todayManila();
  const found = await rows<{ medicine: string; onHand: number; value: number; sold90: number }>(
    db,
    sql`with held as (
        select b.medicine_id, sum(s.qty)::float8 as qty, sum(s.qty::bigint * coalesce(b.unit_cost, 0))::float8 as value
        from stock s join batch b on b.id = s.batch_id group by 1
      ),
      sold as (select s.medicine_id, sum(s.qty)::float8 as qty from ${SOLD_LINES}
        where s.day > ${today}::date - 90 and s.medicine_id is not null group by 1)
      select m.name || coalesce(' ' || m.strength, '') as medicine, coalesce(h.qty, 0) as "onHand", coalesce(h.value, 0) as value,
        coalesce(x.qty, 0) as sold90, '/medicines/' || m.id as "_link"
      from medicine m left join held h on h.medicine_id = m.id left join sold x on x.medicine_id = m.id
      where coalesce(h.qty, 0) > 0 or coalesce(x.qty, 0) > 0
      order by 3 desc`,
  );
  return {
    title: "Days of stock left",
    note: "Current stock on hand compared with the last 90 days of sales velocity (CRM & Books).",
    columns: [col("medicine", "Medicine"), col("onHand", "On hand", "number"), col("value", "Value at cost", "money"), col("sold90", "Sold in 90 days", "number"), col("days", "Days of stock", "number")],
    rows: found.map((row) => ({ ...row, days: row.sold90 ? Math.round(row.onHand / (row.sold90 / 90)) : row.onHand ? "Not selling" : 0 })),
    totals: { medicine: "Total", value: found.reduce((sum, row) => sum + row.value, 0) },
  };
}

async function abc(db: Database): Promise<Insight> {
  const today = todayManila();
  const found = await rows<{ medicine: string; amount: number; qty: number }>(
    db,
    sql`select s.medicine, sum(s.amount)::float8 as amount, sum(s.qty)::float8 as qty, '/medicines/' || min(s.medicine_id) as "_link" from ${SOLD_LINES}
      where s.day > ${today}::date - 365 group by 1 having sum(s.amount) > 0 order by 2 desc`,
  );
  const total = found.reduce((sum, row) => sum + row.amount, 0);
  let running = 0;
  return {
    title: "ABC classes",
    note: "The last 12 months' sales by medicine, biggest first: class A makes the first 80% of sales, B the next 15%, C the last 5%.",
    columns: [col("medicine", "Medicine"), col("class", "Class"), col("qty", "Pieces", "number"), col("amount", "Sold", "money"), col("share", "Share", "percent"), col("running", "Running share", "percent")],
    rows: found.map((row) => {
      const before = running;
      running += row.amount;
      const share = total ? Math.round((row.amount / total) * 1000) / 10 : 0;
      return { ...row, share, running: total ? Math.round((running / total) * 1000) / 10 : 0, class: before / total < 0.8 ? "A" : before / total < 0.95 ? "B" : "C" };
    }),
    totals: { medicine: "Total", amount: total },
  };
}

async function purchases(db: Database, asked: { from?: string | null; to?: string | null; by?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const byItem = asked.by === "item";
  const found = byItem
    ? await rows<Record<string, string | number>>(
        db,
        sql`select coalesce(m.name, l.item_name, l.description, 'Other') as name, count(distinct d.id)::int as bills,
            coalesce(sum(l.qty), 0)::float8 as qty,
            sum(round((coalesce(l.amount, 0) + case when d.zoho_id is null and coalesce(d.fields->>'Is Inclusive Tax', 'false') = 'true' then 0 else coalesce(l.tax_amount, 0) end) * d.fx_rate))::float8 as amount
          from book_doc d join book_line l on l.doc_id = d.id left join medicine m on m.id = l.medicine_id
          where d.kind = 'bill' and d.status not in ('void', 'draft', 'pending_approval') and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
          group by 1 order by 4 desc`,
      )
    : await rows<Record<string, string | number>>(
        db,
        sql`select s.id::int as "supplierId", coalesce(s.name, d.party_name, 'Supplier') as name, count(*)::int as bills, null::float8 as qty,
            sum(round(d.total * d.fx_rate))::float8 as amount, sum(round(d.balance * d.fx_rate))::float8 as unpaid,
            case when s.id is not null then '/books/vendors/' || s.id end as "_link"
          from book_doc d left join supplier s on s.id = d.supplier_id
          where d.kind = 'bill' and d.status not in ('void', 'draft', 'pending_approval') and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
          group by 1, 2, 7 order by 5 desc`,
      );
  return {
    title: byItem ? "Purchases by item" : "Purchases by supplier",
    note: `Approved bills dated ${from} to ${to}, in pesos (excludes draft, void & pending-approval bills).`,
    columns: byItem
      ? [col("name", "Item"), col("bills", "Bills", "number"), col("qty", "Quantity", "number"), col("amount", "Billed", "money")]
      : [col("name", "Supplier"), col("bills", "Bills", "number"), col("amount", "Billed", "money"), col("unpaid", "Still unpaid", "money")],
    rows: found,
    totals: { name: "Total", bills: found.reduce((n, row) => n + Number(row.bills), 0), amount: found.reduce((n, row) => n + Number(row.amount), 0) },
  };
}

async function cases(db: Database, asked: { from?: string | null; to?: string | null; by?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const byPerson = asked.by === "person";
  // By source: the way it came in and the exact website or Messenger page, as Online reports →
  // Where the business came from (15 Dec); the Online desk's cases (and those it handed to PAP); an
  // order counts when it is placed, not a draft, not cancelled: the two pages agree.
  const way = sql.raw(CAME_IN_SQL);
  const place = sql.raw(PLACE_SQL);
  const key: SQL = byPerson ? sql`coalesce(p.name, 'Not given to anyone')` : sql`${way} || ' · ' || ${place}`;
  const found = await rows<{ name: string; raw: string | null; way: string | null; place: string | null; cases: number; ordered: number; sold: number }>(
    db,
    sql`select ${key} as name, ${byPerson ? sql`p.id::text` : sql`null::text`} as raw,
        ${byPerson ? sql`null::text` : way} as way, ${byPerson ? sql`null::text` : place} as place, count(*)::int as cases,
        count(*) filter (where exists (select 1 from sales_order o where o.lead_id = l.id and o.status not in ('draft', 'cancelled')))::int as ordered,
        coalesce(sum((select sum(o.total) from sales_order o where o.lead_id = l.id and o.status not in ('draft', 'cancelled'))), 0)::float8 as sold
      from lead l left join person p on p.id = l.assigned_to
        left join channel_account site on site.id = l.site_account_id left join channel_account chat on chat.id = l.chat_account_id
      where (l.desk = 'online' or l.from_desk) and (l.created_at at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date
      group by 1, 2, 3, 4 order by 7 desc, 5 desc`,
  );
  // A row opens its enquiries: the same ones, in the report maker (the CEO's and the Admin's, see insight()).
  const behind = (row: { name: string; raw: string | null; way: string | null; place: string | null }) =>
    (byPerson ? row.raw === null : row.way === null)
      ? null
      : `/reports/new?a=${encodeURIComponent(
          JSON.stringify({
            source: "enquiries",
            range: "custom",
            from,
            to,
            dateField: "created",
            filters: byPerson
              ? [{ field: "assigned", op: "id", value: row.raw }]
              : [
                  { field: "cameIn", op: "in", value: [row.way] },
                  { field: "place", op: "in", value: [row.place] },
                ],
          }),
        )}&t=${encodeURIComponent(`Online cases: ${row.name}`)}`;
  return {
    title: byPerson ? "Online cases by person" : "Online cases by source",
    note: `The Online desk's cases opened ${from} to ${to}, by ${byPerson ? "who has them" : "how they came in and the exact website or page"}: how many became an order (drafts and cancelled left out), and what those orders came to.`,
    columns: [col("name", byPerson ? "Person" : "Came in by · website or page"), col("cases", "Cases", "number"), col("ordered", "Became an order", "number"), col("rate", "Conversion", "percent"), col("sold", "Ordered", "money")],
    rows: found.map(({ raw, way: w, place: at, ...row }) => ({ ...row, rate: row.cases ? Math.round((row.ordered / row.cases) * 1000) / 10 : 0, _link: behind({ name: row.name, raw, way: w, place: at }) })),
    totals: { name: "Total", cases: found.reduce((n, row) => n + row.cases, 0), ordered: found.reduce((n, row) => n + row.ordered, 0), sold: found.reduce((n, row) => n + row.sold, 0) },
  };
}

async function seniorPwd(db: Database, asked: { from?: string | null; to?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const found = await rows<Record<string, string | number>>(
    db,
    sql`select o.code as "order", to_char(i.issued_on, 'YYYY-MM-DD') as day, upper(coalesce(o.relief_kind, '')) as kind,
        o.relief_name as name, o.relief_id_no as "idNo", '/orders/' || o.id as "_link", sum(oi.qty)::float8 as qty,
        sum(oi.qty::bigint * oi.list_price)::float8 as list, sum(oi.amount)::float8 as billed
      from invoice i join sales_order o on o.id = i.order_id join order_item oi on oi.order_id = o.id and oi.relief
      where i.status <> 'cancelled' and i.issued_on between ${from}::date and ${to}::date
      group by o.id, o.code, i.issued_on, o.relief_kind, o.relief_name, o.relief_id_no order by i.issued_on, o.code`,
  );
  return {
    title: "Senior citizen and PWD sales",
    note: `Lines sold with the senior or PWD relief (20% off, no VAT), billed ${from} to ${to}, with the ID on file: for the BIR's records.`,
    columns: [col("day", "Billed"), col("order", "Order"), col("kind", "Relief"), col("name", "Name"), col("idNo", "ID number"), col("qty", "Pieces", "number"), col("list", "List value", "money"), col("billed", "Billed", "money"), col("relief", "Relief given", "money")],
    rows: found.map((row) => ({ ...row, relief: Number(row.list) - Number(row.billed) })),
    totals: { day: "Total", list: found.reduce((n, row) => n + Number(row.list), 0), billed: found.reduce((n, row) => n + Number(row.billed), 0), relief: found.reduce((n, row) => n + Number(row.list) - Number(row.billed), 0) },
  };
}

const KIND_WORD: Record<string, string> = {
  hospital: "Hospital",
  doctor: "Doctor",
  patient: "Patient",
  drugstore: "Drugstore",
  distributor: "Distributor",
  government: "Government",
};

/** Every customer, of every kind (Aryan, 18 Nov: "the most important report: customers, all of
 *  them, hospitals and every kind"): its channel and who looks after it, what it bought (Zoho's
 *  invoices and the CRM's) in the days picked, this year and in all, what it owes now, when it last
 *  bought. Biggest buyers first. `by`: one kind, or all. */
async function customersReport(db: Database, asked: { from?: string | null; to?: string | null; by?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const kind = asked.by && KIND_WORD[asked.by] ? asked.by : null;
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`with s as (
        select customer_id, count(*) filter (where status <> 'cancelled')::int as invoices,
          coalesce(sum(total) filter (where status <> 'cancelled' and issued_on between ${from}::date and ${to}::date), 0)::float8 as period,
          -- The same days without VAT, as the Home's "Top customers" and every sales figure counts (7 Dec).
          coalesce(sum(net) filter (where status <> 'cancelled' and issued_on between ${from}::date and ${to}::date), 0)::float8 as net,
          coalesce(sum(total) filter (where status <> 'cancelled' and issued_on >= date_trunc('year', ${to}::date)), 0)::float8 as year,
          coalesce(sum(total) filter (where status <> 'cancelled'), 0)::float8 as alltime,
          coalesce(sum(greatest(total - paid, 0)) filter (where status not in ('cancelled', 'paid')), 0)::float8 as owed,
          to_char(max(issued_on) filter (where status <> 'cancelled'), 'YYYY-MM-DD') as last
        from sale_invoice where customer_id is not null group by 1)
      select c.name as customer, c.kind, '/customers/' || c.id as "_link",
        -- The sheet's channel of the seat that has the customer's area; PAP and an area on no seat: the area's first channel.
        coalesce(case when ch.code = 'PAP' then ch.name else coalesce((select seat_division(ds.id) from seat ds
          where ds.area_id = c.area_id and ds.active order by ds.id limit 1), ch.name) end, '—') as channel,
        coalesce((select p.name from seat st join seat_holder h on h.seat_id = st.id and h.ends_on is null and h.kind = 'holder'
          join person p on p.id = h.person_id where st.area_id = c.area_id and st.active order by st.id limit 1), '—') as "lookedAfter",
        coalesce(c.city, '') as city, coalesce(s.invoices, 0) as invoices, coalesce(s.period, 0) as period, coalesce(s.net, 0) as net, coalesce(s.year, 0) as year,
        coalesce(s.alltime, 0) as alltime, coalesce(s.owed, 0) as owed, coalesce(s.last, '') as last
      from customer c left join s on s.customer_id = c.id
        left join area a on a.id = c.area_id left join channel ch on ch.id = a.channel_id
      where c.active ${kind ? sql`and c.kind = ${kind}` : sql``}
      order by coalesce(s.alltime, 0) desc, c.name`,
  );
  // Those who bought at least once (Zoho's 90,000 contacts are mostly people who only enquired).
  const bought = found.filter((row) => Number(row.invoices ?? 0) > 0);
  const never = found.length - bought.length;
  const rowsOut: Record<string, string | number | null>[] = bought.map((row) => ({ ...row, kind: KIND_WORD[String(row.kind)] ?? row.kind ?? null }));
  const kindWord = kind ? (KIND_WORD[kind] as string) : "";
  return {
    title: kind ? `Customers: ${kindWord}s` : "Customers",
    note: `Every customer who has purchased${kind ? ` (${kindWord.toLowerCase()}s)` : ""} (${never.toLocaleString("en-PH")} more on file with no orders yet): ${from} to ${to}, year-to-date, all-time, balance owed, and last order across CRM & Books (with tax).`,
    columns: [
      col("customer", "Customer"),
      col("kind", "Kind"),
      col("channel", "Channel"),
      col("lookedAfter", "Looked after by"),
      col("city", "City"),
      col("invoices", "Invoices", "number"),
      col("period", "Bought in the days", "money"),
      col("net", "The same, without VAT", "money"),
      col("year", "This year", "money"),
      col("alltime", "All time", "money"),
      col("owed", "Owes now", "money"),
      col("last", "Last bought"),
    ],
    rows: rowsOut,
    totals: {
      customer: `${rowsOut.length.toLocaleString("en-PH")} customers`,
      invoices: rowsOut.reduce((sum, row) => sum + Number(row.invoices ?? 0), 0),
      period: rowsOut.reduce((sum, row) => sum + Number(row.period ?? 0), 0),
      net: rowsOut.reduce((sum, row) => sum + Number(row.net ?? 0), 0),
      year: rowsOut.reduce((sum, row) => sum + Number(row.year ?? 0), 0),
      alltime: rowsOut.reduce((sum, row) => sum + Number(row.alltime ?? 0), 0),
      owed: rowsOut.reduce((sum, row) => sum + Number(row.owed ?? 0), 0),
    },
  };
}

/** Each channel (Aryan, 18 Nov: "the second important report: every channel; first tell me how
 *  many channels there are"), as the target sheet has the channels since 22 Nov ("one list of
 *  channels, the sheet's": Head → Channel → Manager): the box straight under a business on the
 *  Company tree, its head and manager, its people and customers, what its seats sold in the days
 *  picked and this year, what their customers owe. Zoho's sales by salespeople not yet tied to a
 *  seat show apart, so the rows add up to the company's figures. */
async function channelsReport(db: Database, asked: { from?: string | null; to?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const today = todayManila();
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`with recursive ${SHEET_PLACE},
      s as (
        select seat_id, count(*) filter (where status <> 'cancelled' and issued_on between ${from}::date and ${to}::date)::int as invoices,
          count(distinct customer_id) filter (where status <> 'cancelled' and issued_on between ${from}::date and ${to}::date)::int as buyers,
          coalesce(sum(total) filter (where status <> 'cancelled' and issued_on between ${from}::date and ${to}::date), 0)::float8 as period,
          coalesce(sum(total) filter (where status <> 'cancelled' and issued_on >= date_trunc('year', ${to}::date)), 0)::float8 as year,
          coalesce(sum(greatest(total - paid, 0)) filter (where status not in ('cancelled', 'paid')), 0)::float8 as owed
        from sale_invoice group by 1),
      seated as (
        select st.id as seat_id, st.active, st.module, st.lead, st.area_id, pl.business, pl.box,
          (select h.person_id from seat_holder h where h.seat_id = st.id and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc limit 1) as person_id
        from seat st join place pl on pl.id = st.unit_id),
      boxes as (
        select se.business, se.box,
          count(distinct se.person_id) filter (where se.active)::int as people,
          count(*) filter (where se.active and se.person_id is null and se.module in ('medrep', 'online'))::int as vacant,
          bool_or(se.active and se.module in ('medrep', 'online', 'team_lead', 'manager') and (se.box <> se.business or not se.lead)) as selling,
          (select count(distinct c.id) from customer c where c.active and c.area_id in (select x.area_id from seated x where x.box = se.box and x.business = se.business and x.area_id is not null))::int as customers,
          coalesce(sum(s.buyers), 0)::int as buyers, coalesce(sum(s.invoices), 0)::int as invoices,
          coalesce(sum(s.period), 0)::float8 as period, coalesce(sum(s.year), 0)::float8 as year, coalesce(sum(s.owed), 0)::float8 as owed
        from seated se left join s on s.seat_id = se.seat_id group by 1, 2)
      select biz.name as business, coalesce(${leadOfBox(sql`biz.id`, today)}, '—') as head, ${sheetNameOfBox(sql`box.id`)} as channel,
        coalesce(${leadOfBox(sql`box.id`, today)}, ${leadOfBox(sql`biz.id`, today)}, '—') as manager,
        b.people, b.vacant, b.customers, b.buyers, b.invoices, b.period, b.year, b.owed, biz.sort as biz_sort, biz.id as biz_id, (box.id = biz.id)::int as own, box.sort as box_sort, box.id as box_id
      from boxes b join org_unit box on box.id = b.box join org_unit biz on biz.id = b.business
      where biz.kind = 'business' and (b.period > 0 or b.year > 0 or b.owed > 0 or (b.selling and box.active and box.channel_id is distinct from (select pc.id from channel pc where pc.code = 'PAP')))
      union all
      select '', '—', 'Not tied to a seat yet', '—', 0, 0, 0, coalesce(sum(s.buyers), 0)::int, coalesce(sum(s.invoices), 0)::int, coalesce(sum(s.period), 0)::float8,
        coalesce(sum(s.year), 0)::float8, coalesce(sum(s.owed), 0)::float8, 2147483647, 0, 1, 0, 0
      from s where s.seat_id is null or not exists (select 1 from seated se join org_unit biz on biz.id = se.business and biz.kind = 'business' where se.seat_id = s.seat_id)
      having coalesce(sum(s.period), 0) <> 0 or coalesce(sum(s.year), 0) <> 0 or coalesce(sum(s.owed), 0) <> 0
      order by 13, 14, 15, 16, 17`,
  );
  const named = found.filter((row) => row.business);
  const total = (key: string) => found.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  return {
    title: `Channels: ${named.length}`,
    note: `Active sales channels on the Company tree with heads, managers, headcount, billed sales (CRM & Books, tax-inclusive), and customer receivables.`,
    columns: [
      col("business", "Business"),
      col("head", "Head"),
      col("channel", "Channel"),
      col("manager", "Manager"),
      col("people", "People", "number"),
      col("vacant", "Vacant seats", "number"),
      col("customers", "Customers", "number"),
      col("buyers", "Bought in the days", "number"),
      col("invoices", "Invoices", "number"),
      col("period", "Sales in the days", "money"),
      col("year", "Sales this year", "money"),
      col("owed", "Customers owe", "money"),
    ],
    // A channel's row opens the channel: its people, each against their target.
    rows: found.map((row) => ({ ...row, _link: Number(row.box_id) > 0 ? `/my-team?unit=${row.box_id}` : null })),
    totals: {
      business: "Total",
      people: total("people"),
      vacant: total("vacant"),
      customers: total("customers"),
      buyers: total("buyers"),
      invoices: total("invoices"),
      period: total("period"),
      year: total("year"),
      owed: total("owed"),
    },
  };
}

/** Sales by salesperson and medicine across CRM, Books, and historical orders, including returns credited in period. */
async function salesByPersonMedicine(db: Database, asked: { from?: string | null; to?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const [sold, back] = await Promise.all([
    rows<{ seller: string; medicine: string; qty: number; amount: number }>(
      db,
      sql`select s.seller, s.medicine, sum(s.qty)::float8 as qty, sum(s.amount)::float8 as amount, '/medicines/' || min(s.medicine_id) as "_link"
        from ${SOLD_BY} where s.day between ${from}::date and ${to}::date group by 1, 2 order by 1, 4 desc`,
    ),
    // Goods back and credited in this CRM, by the day Management credited them.
    rows<{ seller: string; medicine: string; qty: number; amount: number }>(
      db,
      sql`select coalesce(a.name, rep.name) as seller, m.name || coalesce(' ' || m.strength, '') as medicine,
          sum(l.qty)::float8 as qty, sum(l.qty::bigint * l.unit_price)::float8 as amount
        from sales_return r join sales_return_line l on l.return_id = r.id and l.outcome <> 'missing'
          join medicine m on m.id = l.medicine_id join sales_order o on o.id = r.order_id join person rep on rep.id = o.medrep_id
          left join seat st on st.id = o.seat_id left join area a on a.id = st.area_id
        where r.credited_at is not null and r.credit > 0
          and (r.credited_at at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date
        group by 1, 2`,
    ),
  ]);
  const returned = new Map(back.map((row) => [`${row.seller}|${row.medicine}`, row]));
  const seen = new Set<string>();
  const found = sold.map((row) => {
    const key = `${row.seller}|${row.medicine}`;
    seen.add(key);
    const came = returned.get(key);
    // The row opens its medicine.
    return { ...row, returnedQty: came?.qty ?? 0, credited: came?.amount ?? 0 };
  });
  for (const row of back) {
    const key = `${row.seller}|${row.medicine}`;
    if (!seen.has(key)) {
      found.push({ seller: row.seller, medicine: row.medicine, qty: 0, amount: 0, returnedQty: row.qty, credited: row.amount });
    }
  }
  const sum = (key: "qty" | "amount" | "returnedQty" | "credited") => found.reduce((n, row) => n + row[key], 0);
  return {
    title: "Sales by salesperson and medicine",
    note: `Sold ${from} to ${to} across CRM & Books invoices (excluding freebies), with CRM returns credited in the same period.`,
    columns: [col("seller", "Salesperson"), col("medicine", "Medicine"), col("qty", "Pieces", "number"), col("amount", "Sold", "money"), col("returnedQty", "Returned", "number"), col("credited", "Credited", "money")],
    rows: found,
    totals: { seller: "Total", qty: sum("qty"), amount: sum("amount"), returnedQty: sum("returnedQty"), credited: sum("credited") },
  };
}

/** What was sold into each city, by the customer's city. */
async function salesByCity(db: Database, asked: { from?: string | null; to?: string | null }): Promise<Insight> {
  const { from, to } = period(asked);
  const found = await rows<{ city: string; orders: number; qty: number; amount: number }>(
    db,
    sql`select s.city, count(distinct s.invoice)::int as orders, sum(s.qty)::float8 as qty, sum(s.amount)::float8 as amount
      from ${SOLD_BY} where s.day between ${from}::date and ${to}::date group by 1 order by 4 desc`,
  );
  return {
    title: "Sales by city",
    note: `Sold ${from} to ${to}, by the city on the customer's record across CRM & Books invoices (excluding freebies).`,
    columns: [col("city", "City"), col("orders", "Orders", "number"), col("qty", "Pieces", "number"), col("amount", "Sold", "money")],
    // A city's row opens its customers, with what each bought and owes (the report maker's list).
    rows: found.map((row) => ({
      ...row,
      _link: `/reports/new?a=${encodeURIComponent(
        JSON.stringify({ source: "customers", range: "all", columns: ["customer", "kind", "city", "invoices", "bought", "owed", "last"], filters: [{ field: "city", op: "is", value: row.city }], sort: { key: "bought", dir: "desc" } }),
      )}&t=${encodeURIComponent(`Customers in ${row.city}`)}`,
    })),
    totals: { city: "Total", orders: found.reduce((n, row) => n + row.orders, 0), qty: found.reduce((n, row) => n + row.qty, 0), amount: found.reduce((n, row) => n + row.amount, 0) },
  };
}

export const INSIGHTS: Record<string, { roles: Role[]; run: (db: Database, asked: { from?: string | null; to?: string | null; by?: string | null }) => Promise<Insight> }> = {
  "sales-trend": { roles: SALES_ROLES, run: (db, asked) => salesTrend(db, asked) },
  customers: { roles: SALES_ROLES, run: customersReport },
  channels: { roles: SALES_ROLES, run: channelsReport },
  "sales-by-branch": { roles: SALES_ROLES, run: (db, asked) => salesByBranch(db, asked) },
  "top-medicines": { roles: SALES_ROLES, run: topMedicines },
  "sales-by-person-medicine": { roles: SALES_ROLES, run: salesByPersonMedicine },
  "sales-by-city": { roles: SALES_ROLES, run: salesByCity },
  "stock-aging": { roles: STOCK_ROLES, run: (db) => stockAging(db) },
  "stock-turnover": { roles: STOCK_ROLES, run: (db) => stockTurnover(db) },
  abc: { roles: SALES_ROLES, run: (db) => abc(db) },
  purchases: { roles: BUY_ROLES, run: purchases },
  cases: { roles: [...SALES_ROLES, "online"], run: cases },
  "senior-pwd": { roles: SALES_ROLES, run: seniorPwd },
  // Zoho Books' own reports Finance used (docs/BOOKS-PLAN.md D).
  ...LEDGER_INSIGHTS,
};

export async function insight(db: Database, me: Me, key: string, asked: { from?: string | null; to?: string | null; by?: string | null }): Promise<Insight> {
  const found = INSIGHTS[key];
  if (!found) throw new Refusal(404, "not_found", "There is no such report.");
  allow(me, found.roles, "read this report");
  const made = await found.run(db, asked);
  // A channel's own page, a person's report and the enquiries behind a count are the CEO's and
  // the Admin's: nobody else gets a link that would refuse them.
  if (["channels", "sales-trend", "cases"].includes(key) && me.role !== "ceo" && me.role !== "admin") return { ...made, rows: made.rows.map((row) => ({ ...row, _link: null })) };
  // A city's customers are the report maker's list: for those who open it.
  if (["sales-by-city", "sales-by-branch"].includes(key) && !["ceo", "admin", "management", "finance"].includes(me.role)) return { ...made, rows: made.rows.map((row) => ({ ...row, _link: null })) };
  return made;
}
