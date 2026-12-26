// General Ledger, Account Transactions, Journal Report, AR Aging Summary and Details,
// Customer and Vendor Balance Summary, Expense Details and groupings, Payments Received,
// Payments Made, Credit Note Details, and Sales by Customer — all reading canonical ledger & docs.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import type { Insight, Role } from "../types";
import { apCreditsSql, apOpenSql, arCreditsSql, arOpenSql } from "./subledgers";

const LEDGER: Role[] = ["finance", "ceo", "admin"];
type Asked = { from?: string | null; to?: string | null; by?: string | null };
type Column = Insight["columns"][number];
const col = (key: string, label: string, kind: Column["kind"] = "text"): Column => ({ key, label, kind });
const isDay = (value?: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
function range(asked: Asked) {
  const to = isDay(asked.to) ? (asked.to as string) : todayManila();
  const from = isDay(asked.from) ? (asked.from as string) : `${to.slice(0, 7)}-01`;
  if (from > to) throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
  return { from, to };
}
const sum = (list: Record<string, unknown>[], key: string) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);

// ------------------------------------------------------------------ accountant

async function generalLedger(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const found = await rows<{ accountId: number | null; account: string; type: string | null; opening: number; debit: number; credit: number }>(
    db,
    sql`select max(a.id)::int as "accountId", coalesce(max(a.name), max(e.account)) as account, max(a.type) as type,
        coalesce(sum(e.debit - e.credit) filter (where e.on_date < ${from}::date), 0)::float8 as opening,
        coalesce(sum(e.debit) filter (where e.on_date between ${from}::date and ${to}::date), 0)::float8 as debit,
        coalesce(sum(e.credit) filter (where e.on_date between ${from}::date and ${to}::date), 0)::float8 as credit
      from book_entry e left join book_account a on lower(a.name) = lower(e.account)
      where e.on_date <= ${to}::date and e.account is not null
      group by lower(e.account)
      order by max(a.type) nulls last, lower(e.account)`,
  );
  const table = found
    .map((row) => ({
      ...row,
      type: (row.type ?? "not in chart").replace(/_/g, " "),
      closing: row.opening + row.debit - row.credit,
      _link: row.accountId ? `/books/accounts/${row.accountId}` : null,
    }))
    .filter((row) => row.opening || row.debit || row.credit);
  return {
    title: "General Ledger",
    note: `Every account from ${from} to ${to}: opening balance, period debits & credits, and closing balance (debit positive).`,
    columns: [col("account", "Account"), col("type", "Account Type"), col("opening", "Opening", "money"), col("debit", "Debit", "money"), col("credit", "Credit", "money"), col("closing", "Closing", "money")],
    rows: table,
    totals: { account: "Total", debit: sum(table, "debit"), credit: sum(table, "credit") },
  };
}

/** One document's line per row: what each document put on each account, in order. */
async function entryLines(db: Database, asked: Asked, account: string | null): Promise<Insight> {
  const { from, to } = range(asked);
  const found = await rows<{ date: string; kind: string; number: string | null; party: string | null; account: string; debit: number; credit: number; _link: string | null }>(
    db,
    sql`select to_char(e.on_date, 'YYYY-MM-DD') as date, replace(e.kind, '_', ' ') as kind, coalesce(d.number, e.number) as number,
        coalesce(s.name, c.name, d.party_name, d.notes) as party, coalesce(a.name, e.account) as account, e.debit::float8 as debit, e.credit::float8 as credit,
        coalesce(
          e.link,
          case
            when e.source = 'books' and e.kind = 'bill' then '/books/bills/' || e.doc_id
            when e.source = 'books' and e.kind = 'expense' then '/books/expenses/' || e.doc_id
            when e.source = 'books' and e.kind = 'journal' then '/books/journals/' || e.doc_id
            when e.source = 'books' and e.kind = 'vendor_payment' then '/books/paymentsmade/' || e.doc_id
            when e.source = 'books' and e.kind = 'vendor_credit' then '/books/vendorcredits/' || e.doc_id
            when e.source = 'books' and e.kind = 'credit_note' then '/books/creditnotes/' || e.doc_id
            when e.source = 'books' and e.kind = 'customer_payment' then '/books/paymentsreceived/' || e.doc_id
            when e.source = 'books' and e.kind = 'invoice' then '/books/invoices/' || e.doc_id
            else null
          end
        ) as "_link"
      from book_entry e
        left join book_doc d on e.source = 'books' and d.id = e.doc_id
        left join supplier s on s.id = d.supplier_id
        left join customer c on c.id = coalesce(d.customer_id, e.customer_id)
        left join book_account a on lower(a.name) = lower(e.account)
      where e.on_date between ${from}::date and ${to}::date ${account ? sql`and lower(e.account) = lower(${account})` : sql``}
      order by e.on_date, e.source, e.doc_id, e.debit desc limit 5000`,
  );
  return {
    title: account ? `Account Transactions: ${account}` : "Journal Report",
    note: `${found.length >= 5000 ? "The first 5,000 lines" : "Every line"} from ${from} to ${to}${account ? "" : ": each document's debits and credits, account by account"}.`,
    columns: [col("date", "Date"), col("kind", "Transaction Type"), col("number", "Transaction#"), col("party", "Details"), ...(account ? [] : [col("account", "Account")]), col("debit", "Debit", "money"), col("credit", "Credit", "money")],
    rows: found,
    totals: { date: "Total", debit: sum(found, "debit"), credit: sum(found, "credit") },
  };
}

// ------------------------------------------------------------------ receivables and payables

const BUCKETS = [
  ["current", "Current"],
  ["d15", "1-15 Days"],
  ["d30", "16-30 Days"],
  ["d45", "31-45 Days"],
  ["over", "> 45 Days"],
] as const;

async function arAging(db: Database, asked: Asked, detail: boolean): Promise<Insight> {
  const asOf = isDay(asked.to) ? (asked.to as string) : todayManila();
  if (detail) {
    const found = await rows<Record<string, string | number | null>>(
      db,
      sql`select coalesce(to_char(ar.issued_on, 'YYYY-MM-DD'), '') as date, ar.number, c.name as customer,
          coalesce(to_char(ar.due_on, 'YYYY-MM-DD'), '') as due, greatest(ar.late, 0)::int as late,
          ar.balance::float8 as balance, ar.source,
          case when ar.source = 'CRM' then '/invoices/' || ar.doc_id
            when ar.source in ('Books', 'Old system') then '/books/invoices/' || ar.doc_id
            else '/customers/' || ar.customer_id end as "_link"
        from ${arOpenSql(asOf)} ar
        join customer c on c.id = ar.customer_id
        order by greatest(ar.late, 0) desc, ar.balance desc limit 5000`,
    );
    return {
      title: "AR Aging Details",
      note: `Every unpaid receivable on ${asOf} (reconciled point-in-time across CRM & Books), oldest first.`,
      columns: [col("date", "Date"), col("number", "Invoice#"), col("customer", "Customer Name"), col("due", "Due Date"), col("late", "Age (days)", "number"), col("balance", "Balance Due", "money"), col("source", "Billed In")],
      rows: found,
      totals: { date: "Total", balance: sum(found, "balance") },
    };
  }
  const found = await rows<Record<string, string | number>>(
    db,
    sql`select c.name as customer, ar.customer_id as "customerId",
        coalesce(sum(ar.balance) filter (where ar.late <= 0), 0)::float8 as current,
        coalesce(sum(ar.balance) filter (where ar.late between 1 and 15), 0)::float8 as d15,
        coalesce(sum(ar.balance) filter (where ar.late between 16 and 30), 0)::float8 as d30,
        coalesce(sum(ar.balance) filter (where ar.late between 31 and 45), 0)::float8 as d45,
        coalesce(sum(ar.balance) filter (where ar.late > 45), 0)::float8 as over,
        sum(ar.balance)::float8 as total
      from ${arOpenSql(asOf)} ar join customer c on c.id = ar.customer_id
      group by c.name, ar.customer_id order by total desc`,
  );
  const table = found.map((row) => ({ ...row, _link: row.customerId ? `/customers/${row.customerId}` : null }));
  return {
    title: "AR Aging Summary",
    note: `What each customer owes on ${asOf} by age bucket (reconciled point-in-time across CRM, Books invoices & opening receivables).`,
    columns: [col("customer", "Customer Name"), ...BUCKETS.map(([key, label]) => col(key, label, "money")), col("total", "Total", "money")],
    rows: table,
    totals: { customer: "Total", ...Object.fromEntries([...BUCKETS.map(([key]) => key), "total"].map((key) => [key, sum(table, key)])) },
  };
}

async function customerBalances(db: Database, asked: Asked): Promise<Insight> {
  const asOf = isDay(asked.to) ? (asked.to as string) : todayManila();
  const found = await rows<{ customerId: number; customer: string; owed: number; credit: number }>(
    db,
    sql`select c.id::int as "customerId", c.name as customer, coalesce(o.owed, 0)::float8 as owed, coalesce(k.credit, 0)::float8 as credit
      from customer c
      left join (select customer_id, sum(balance) as owed from ${arOpenSql(asOf)} ar group by customer_id) o on o.customer_id = c.id
      left join ${arCreditsSql(asOf)} k on k.customer_id = c.id
      where coalesce(o.owed, 0) <> 0 or coalesce(k.credit, 0) <> 0
      order by coalesce(o.owed, 0) desc limit 5000`,
  );
  const table = found.map((row) => ({ ...row, net: row.owed - row.credit, _link: `/customers/${row.customerId}` }));
  return {
    title: "Customer Balance Summary",
    note: `Open invoices vs. available customer credits on ${asOf} (net balance ties to Accounts Receivable after unapplied credits).`,
    columns: [col("customer", "Customer Name"), col("owed", "Invoice Balance", "money"), col("credit", "Available Credits", "money"), col("net", "Balance", "money")],
    rows: table,
    totals: { customer: "Total", owed: sum(table, "owed"), credit: sum(table, "credit"), net: sum(table, "net") },
  };
}

async function vendorBalances(db: Database, asked: Asked): Promise<Insight> {
  const asOf = isDay(asked.to) ? (asked.to as string) : todayManila();
  const found = await rows<{ supplierId: number | null; vendor: string; billed: number; credit: number }>(
    db,
    sql`with owed as (
        select b.supplier_id, b.supplier as vendor, sum(b.balance)::float8 as billed
        from ${apOpenSql(asOf)} b group by 1, 2
      ),
      cred as (
        select c.supplier_id, c.supplier as vendor, sum(c.credit)::float8 as credit
        from ${apCreditsSql(asOf)} c group by 1, 2
      )
      select coalesce(o.supplier_id, cr.supplier_id)::int as "supplierId",
        coalesce(o.vendor, cr.vendor) as vendor,
        coalesce(o.billed, 0)::float8 as billed,
        coalesce(cr.credit, 0)::float8 as credit
      from owed o
      full outer join cred cr on o.supplier_id is not distinct from cr.supplier_id and o.vendor = cr.vendor
      where coalesce(o.billed, 0) <> 0 or coalesce(cr.credit, 0) <> 0
      order by 3 desc`,
  );
  const table = found.map((row) => ({ ...row, net: row.billed - row.credit, _link: row.supplierId ? `/books/vendors/${row.supplierId}` : null }));
  return {
    title: "Vendor Balance Summary",
    note: `Approved unpaid bills vs. available vendor credits on ${asOf} (excludes draft, void & pending-approval bills).`,
    columns: [col("vendor", "Vendor Name"), col("billed", "Bill Balance", "money"), col("credit", "Available Credits", "money"), col("net", "Balance", "money")],
    rows: table,
    totals: { vendor: "Total", billed: sum(table, "billed"), credit: sum(table, "credit"), net: sum(table, "net") },
  };
}

// ------------------------------------------------------------------ expenses

const EXPENSE_BY: Record<string, { label: string; field: SQL }> = {
  category: { label: "Expense Account", field: sql`l.account` },
  department: { label: "Department", field: sql`coalesce(d.fields->>'CF.Department', '(none)')` },
  pic: { label: "PIC (person in charge)", field: sql`coalesce(upper(trim(d.fields->>'CF.PIC')), '(none)')` },
  "cost-centre": { label: "Cost Centre", field: sql`coalesce(d.fields->>'CF.Cost Centre', '(none)')` },
  "paid-through": { label: "Paid Through", field: sql`coalesce(d.money_account, '(none)')` },
};

async function expenses(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const by = asked.by && asked.by !== "details" ? EXPENSE_BY[asked.by] : null;
  const net = sql`(l.amount - case when d.fields->>'Is Inclusive Tax' = 'true' then coalesce(l.tax_amount, 0) else 0 end)`;
  const live = sql`d.kind = 'expense' and d.status not in ('void', 'draft') and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date`;
  if (by) {
    const found = await rows<{ name: string; count: number; amount: number; tax: number }>(
      db,
      sql`select ${by.field} as name, count(distinct d.id)::int as count, sum(${net})::float8 as amount, sum(coalesce(l.tax_amount, 0))::float8 as tax
        from book_doc d join book_line l on l.doc_id = d.id where ${live} group by 1 order by 3 desc`,
    );
    const table = found.map((row) => ({ ...row, total: row.amount + row.tax }));
    return {
      title: `Expenses by ${by.label}`,
      note: `Expenses from ${from} to ${to}, before tax and with it.`,
      columns: [col("name", by.label), col("count", "Expenses", "number"), col("amount", "Amount", "money"), col("tax", "Tax", "money"), col("total", "Total", "money")],
      rows: table,
      totals: { name: "Total", count: sum(table, "count"), amount: sum(table, "amount"), tax: sum(table, "tax"), total: sum(table, "total") },
    };
  }
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`select to_char(d.doc_date, 'YYYY-MM-DD') as date, d.number, string_agg(distinct l.account, ', ') as account, d.party_name as vendor, d.money_account as "paidThrough",
        d.fields->>'CF.PIC' as pic, d.fields->>'CF.Department' as department, d.fields->>'CF.Cost Centre' as "costCentre", d.total::float8 as total,
        '/books/expenses/' || d.id as "_link"
      from book_doc d join book_line l on l.doc_id = d.id where ${live}
      group by d.id order by d.doc_date desc, d.id desc limit 5000`,
  );
  return {
    title: "Expense Details",
    note: `Every expense from ${from} to ${to}.`,
    columns: [col("date", "Date"), col("number", "Expense#"), col("account", "Expense Account"), col("vendor", "Vendor"), col("paidThrough", "Paid Through"), col("pic", "PIC"), col("department", "Department"), col("costCentre", "Cost Centre"), col("total", "Amount", "money")],
    rows: found,
    totals: { date: "Total", total: sum(found, "total") },
  };
}

// ------------------------------------------------------------------ money in and out

async function paymentsReceived(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const allModes = asked.by === "all";
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`select * from (
        select to_char(p.paid_on, 'YYYY-MM-DD') as date,
          coalesce(nullif(p.payment_group_id, ''), nullif(p.reference, ''), '') as number,
          c.name as customer,
          case
            when p.method = 'withholding' then 'Form 2307 (CWT)'
            when p.method = 'deduction' then coalesce(initcap(replace(p.deduction_kind, '_', ' ')), 'Deduction')
            when p.method = 'points' then 'Loyalty Points'
            when p.method = 'credit' then 'Customer Credit'
            else p.method
          end as mode,
          case
            when p.method in ('withholding', 'points', 'deduction', 'credit') then 'Non-cash settlement'
            else coalesce(p.money_account, 'Undeposited Funds')
          end as "depositTo",
          i.code as invoices,
          p.amount::float8 as amount,
          coalesce(p.bank_charges, 0)::float8 as "bankCharges",
          case when p.method in ('withholding', 'points', 'deduction', 'credit') then 0 else greatest(0, p.amount - coalesce(p.bank_charges, 0)) end::float8 as deposited,
          'CRM' as source,
          ('/invoices/' || i.id) as "_link"
        from payment p join invoice i on i.id = p.invoice_id join customer c on c.id = p.customer_id
        where p.active
          and (${allModes} or p.method not in ('credit', 'withholding', 'points', 'deduction'))
          and p.paid_on between ${from}::date and ${to}::date
        union all
        select to_char(d.doc_date, 'YYYY-MM-DD'), d.number, coalesce(c.name, d.party_name),
          coalesce(d.fields->>'Mode', d.fields->>'Payment Mode', 'Cash/Bank'),
          coalesce(d.money_account, 'Undeposited Funds'),
          (select string_agg(b.number, ', ') from book_link k join book_doc b on b.id = k.to_doc where k.from_doc = d.id),
          round(d.total * d.fx_rate)::float8,
          round(coalesce(d.bank_charges, 0) * d.fx_rate)::float8,
          round((d.total - coalesce(d.bank_charges, 0)) * d.fx_rate)::float8,
          case when d.zoho_id is not null then 'Imported' else 'Books' end,
          '/books/paymentsreceived/' || d.id
        from book_doc d left join customer c on c.id = d.customer_id
        where d.kind = 'customer_payment' and d.status <> 'void' and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
      ) x order by date desc limit 5000`,
  );
  return {
    title: allModes ? "Payments & Settlements Received" : "Payments Received (Cash & Bank)",
    note: allModes
      ? `All customer settlements from ${from} to ${to}, separating cash/bank deposits from 2307 CWT, retention, penalties & credits.`
      : `Actual cash, bank, cheque & e-wallet receipts from ${from} to ${to} (net deposited ties 1:1 with Cash Flow; 2307/retention/credits excluded).`,
    columns: [
      col("date", "Date"),
      col("number", "Payment / Ref#"),
      col("customer", "Customer Name"),
      col("mode", "Mode"),
      col("depositTo", "Deposit To"),
      col("invoices", "Invoices"),
      col("amount", "Gross Applied", "money"),
      col("bankCharges", "Bank Charges", "money"),
      col("deposited", "Net Deposited", "money"),
      col("source", "Recorded In"),
    ],
    rows: found,
    totals: { date: "Total", amount: sum(found, "amount"), bankCharges: sum(found, "bankCharges"), deposited: sum(found, "deposited") },
  };
}

async function paymentsMade(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`select to_char(d.doc_date, 'YYYY-MM-DD') as date, d.number, coalesce(s.name, d.party_name) as vendor,
        coalesce(d.fields->>'Mode', '') as mode, coalesce(d.money_account, 'Petty Cash') as "paidThrough",
        (select string_agg(b.number, ', ') from book_link k join book_doc b on b.id = k.to_doc where k.from_doc = d.id) as bills,
        round(d.total * d.fx_rate)::float8 as amount,
        round(coalesce(d.withheld, 0) * d.fx_rate)::float8 as withheld,
        round(coalesce(d.bank_charges, 0) * d.fx_rate)::float8 as "bankCharges",
        round((d.total + coalesce(d.bank_charges, 0)) * d.fx_rate)::float8 as "cashOut",
        round(d.balance * d.fx_rate)::float8 as unused,
        '/books/paymentsmade/' || d.id as "_link"
      from book_doc d left join supplier s on s.id = d.supplier_id
      where d.kind = 'vendor_payment' and d.status <> 'void' and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
      order by d.doc_date desc, d.id desc limit 5000`,
  );
  return {
    title: "Payments Made",
    note: `Money paid to vendors from ${from} to ${to} (cash out incl. bank fees ties to Cash Flow).`,
    columns: [
      col("date", "Date"),
      col("number", "Payment#"),
      col("vendor", "Vendor Name"),
      col("mode", "Mode"),
      col("paidThrough", "Paid Through"),
      col("bills", "Bills"),
      col("amount", "Paid on Bills", "money"),
      col("withheld", "EWT Withheld", "money"),
      col("bankCharges", "Bank Charges", "money"),
      col("cashOut", "Total Cash Out", "money"),
      col("unused", "Unused", "money"),
    ],
    rows: found,
    totals: {
      date: "Total",
      amount: sum(found, "amount"),
      withheld: sum(found, "withheld"),
      bankCharges: sum(found, "bankCharges"),
      cashOut: sum(found, "cashOut"),
      unused: sum(found, "unused"),
    },
  };
}

async function creditNotes(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`select * from (
        select to_char(d.doc_date, 'YYYY-MM-DD') as date, d.number, coalesce(c.name, d.party_name) as customer,
          d.status, coalesce(d.fields->>'Reason', d.notes, '') as reason,
          round(d.total * d.fx_rate)::float8 as total, round(d.balance * d.fx_rate)::float8 as balance,
          'Books Credit Note' as source, '/books/creditnotes/' || d.id as "_link"
        from book_doc d left join customer c on c.id = d.customer_id
        where d.kind = 'credit_note' and d.status <> 'void' and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
        union all
        select to_char((r.credited_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD'),
          coalesce(r.code, 'RET-' || r.id), c.name, 'credited', coalesce(r.reason, 'Sales return'),
          r.credit::float8, 0::float8, 'CRM Sales Return', '/orders/' || o.id
        from sales_return r join sales_order o on o.id = r.order_id join customer c on c.id = o.customer_id
        where r.credited_at is not null and r.credit > 0
          and (r.credited_at at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date
      ) x order by date desc limit 5000`,
  );
  return {
    title: "Credit Note Details",
    note: `Customer credit notes & CRM return credits from ${from} to ${to}.`,
    columns: [col("date", "Date"), col("number", "Credit#"), col("customer", "Customer Name"), col("status", "Status"), col("reason", "Reason"), col("total", "Amount", "money"), col("balance", "Remaining Credit", "money"), col("source", "Source")],
    rows: found,
    totals: { date: "Total", total: sum(found, "total"), balance: sum(found, "balance") },
  };
}

async function salesByCustomer(db: Database, asked: Asked): Promise<Insight> {
  const { from, to } = range(asked);
  const found = await rows<{ customerId: number | null; customer: string; count: number; amount: number }>(
    db,
    sql`select max(customer_id)::int as "customerId", customer, count(*)::int as count, sum(amount)::float8 as amount from (
        select i.customer_id, c.name as customer, i.total::bigint as amount from invoice i join customer c on c.id = i.customer_id
        where i.status <> 'cancelled' and i.issued_on between ${from}::date and ${to}::date
        union all
        select d.customer_id, coalesce(c.name, d.party_name), round(d.total * d.fx_rate)::bigint from book_doc d left join customer c on c.id = d.customer_id
        where d.kind = 'invoice' and d.status not in ('void', 'draft') and d.voided_at is null and d.doc_date between ${from}::date and ${to}::date
      ) x group by customer order by 4 desc limit 5000`,
  );
  const table = found.map((row) => ({ ...row, _link: row.customerId ? `/customers/${row.customerId}` : null }));
  return {
    title: "Sales by Customer",
    note: `Total invoiced from ${from} to ${to} across CRM & Books invoices (tax-inclusive).`,
    columns: [col("customer", "Customer Name"), col("count", "Invoices", "number"), col("amount", "Sales", "money")],
    rows: table,
    totals: { customer: "Total", count: sum(table, "count"), amount: sum(table, "amount") },
  };
}

export const LEDGER_INSIGHTS: Record<string, { roles: Role[]; run: (db: Database, asked: Asked) => Promise<Insight> }> = {
  "general-ledger": { roles: LEDGER, run: generalLedger },
  "journal-report": { roles: LEDGER, run: (db, asked) => entryLines(db, asked, null) },
  "account-transactions": {
    roles: LEDGER,
    run: (db, asked) => {
      if (!asked.by?.trim()) throw new Refusal(400, "invalid", "Pick the account.", "by");
      return entryLines(db, asked, asked.by.trim());
    },
  },
  "ar-aging": { roles: LEDGER, run: (db, asked) => arAging(db, asked, false) },
  "ar-aging-details": { roles: LEDGER, run: (db, asked) => arAging(db, asked, true) },
  "customer-balances": { roles: LEDGER, run: customerBalances },
  "vendor-balances": { roles: LEDGER, run: vendorBalances },
  expenses: { roles: LEDGER, run: expenses },
  "payments-received": { roles: LEDGER, run: paymentsReceived },
  "payments-made": { roles: LEDGER, run: paymentsMade },
  "credit-notes": { roles: LEDGER, run: creditNotes },
  "sales-by-customer": { roles: [...LEDGER, "management"], run: salesByCustomer },
};
