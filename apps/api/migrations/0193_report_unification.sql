-- Report & Ledger Unification (4 Dec 2026):
-- 1. Account resolver `fin_acct(company, role_key, fallback)` reading `finance_account_map` so
--    auto-posted entries honor company COA remappings while keeping exact starter defaults.
-- 2. Unified `sale_invoice`: includes manual Books invoices alongside Zoho & CRM invoices
--    (removes the `d.zoho_id is not null` blind spot) and computes tax-exclusive `net` when
--    a Books invoice is entered tax-inclusive.
-- 3. `book_entry_calc`: handles tax-inclusive Bills / Vendor Credits / Invoices / Credit Notes
--    consistently alongside Expenses and resolves system accounts through `fin_acct`.
-- 4. `crm_entry`: resolves system accounts through `fin_acct`.

insert into finance_account_map (company, role_key, account_name) values
  ('2mg', 'cogs', 'Cost of Goods Sold'),
  ('2mg', 'inventory_asset', 'Inventory Asset'),
  ('2mg', 'shipping_charge', 'Shipping Charge'),
  ('2mg', 'discount', 'Discount'),
  ('2mg', 'samples', 'Product Samples to clients'),
  ('2mg', 'promo_materials', 'Promotional Materials'),
  ('gpi', 'cogs', 'Cost of Goods Sold'),
  ('gpi', 'inventory_asset', 'Inventory Asset'),
  ('gpi', 'shipping_charge', 'Shipping Charge'),
  ('gpi', 'discount', 'Discount'),
  ('gpi', 'samples', 'Product Samples to clients'),
  ('gpi', 'promo_materials', 'Promotional Materials')
on conflict (company, role_key) do nothing;
--> statement-breakpoint

create or replace function fin_acct(comp text, role text, fallback text) returns text
language sql stable as $$
  select coalesce(
    (select account_name from finance_account_map where company = coalesce(nullif(lower(trim(comp)), ''), '2mg') and role_key = role limit 1),
    fallback
  )
$$;
--> statement-breakpoint

create or replace view sale_invoice as
  select i.id, 'crm' as source, i.issued_on, i.due_on, i.total::bigint as total, i.paid::bigint as paid,
    i.status, i.customer_id, o.seat_id, o.medrep_id, o.channel_id, o.id as order_id, o.covered, o.cover_lead_id,
    (select coalesce(sum(round((oi.qty - coalesce((select sum(rl.qty) from sales_return_line rl join sales_return rr on rr.id = rl.return_id
          where rl.order_item_id = oi.id and rr.credited_at is not null and rl.outcome <> 'missing'), 0))::numeric * oi.unit_price
          / case when coalesce(oi.vat_then, m.vat) = 'vat12' then 1.12 else 1 end)), 0)
      from order_item oi join medicine m on m.id = oi.medicine_id where oi.order_id = o.id)::bigint as net
  from invoice i join sales_order o on o.id = i.order_id
  union all
  select d.id, case when d.zoho_id is not null then 'zoho' else 'books' end, d.doc_date, d.due_date,
    round(d.total * d.fx_rate)::bigint, round((d.total - d.balance) * d.fx_rate)::bigint,
    case when d.status = 'void' then 'cancelled' when d.balance <= 0 then 'paid' else 'open' end,
    d.customer_id, zs.seat_id, null::bigint, seat_channel_id(zs.seat_id), null::bigint, false, null::bigint,
    (select coalesce(sum(round((coalesce(l.amount, 0)
        - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then coalesce(l.tax_amount, 0) else 0 end) * d.fx_rate)), 0)
      from book_line l where l.doc_id = d.id and coalesce(l.qty, 1) > 0)::bigint
  from book_doc d
    left join zoho_seller zs on zs.name = coalesce(d.fields->>'Sales Person', d.fields->>'salesperson_name')
  where d.kind = 'invoice' and d.status not in ('draft');
--> statement-breakpoint

create or replace view book_entry_calc as
  with doc as not materialized (
    select d.id, d.kind, d.doc_date, d.total, d.fx_rate, d.money_account, d.from_account, d.party_account, d.fields, d.zoho_id,
      coalesce(d.bank_charges, 0) as charges, coalesce(d.withheld, 0) as withheld, d.tax_account, coalesce(d.company, '2mg') as company
    from book_doc d
    where d.voided_at is null and d.status not in ('void', 'draft', 'pending_approval')
  ),
  line as not materialized (
    select l.doc_id, l.n, l.account, l.medicine_id, l.description, coalesce(l.amount, 0) as amount, coalesce(l.tax_amount, 0) as tax
    from book_line l
  )
  select d.id as doc_id, d.kind, d.doc_date as on_date, coalesce(d.money_account, fin_acct(d.company, 'undeposited_funds', 'Undeposited Funds')) as account,
    round((d.total - d.charges) * d.fx_rate)::bigint as debit, 0::bigint as credit, d.zoho_id is not null as zoho
  from doc d where d.kind = 'customer_payment'
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.party_account, fin_acct(d.company, 'ar', 'Accounts Receivable')), 0, round((d.total + d.withheld) * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'customer_payment'
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.tax_account, fin_acct(d.company, 'advance_tax', 'Advance Tax')), round(d.withheld * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d where d.kind = 'customer_payment' and d.withheld <> 0
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.money_account, fin_acct(d.company, 'petty_cash', 'Petty Cash')), 0, round((d.total + d.charges) * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'vendor_payment'
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'bank_fees', 'Bank Fees and Charges'), round(d.charges * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d where d.kind in ('customer_payment', 'vendor_payment') and d.charges <> 0
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.party_account, fin_acct(d.company, 'ap', 'Accounts Payable')), round((d.total + d.withheld) * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d where d.kind = 'vendor_payment'
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.tax_account, fin_acct(d.company, 'ewt_payable', 'Withholding Tax Payable')), 0, round(d.withheld * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'vendor_payment' and d.withheld <> 0
  union all
  select d.id, d.kind, d.doc_date, l.account,
    round((l.amount - case when d.fields->>'Is Inclusive Tax' = 'true' then l.tax else 0 end) * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind = 'expense'
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'tax_payable', 'Tax Payable'), round(sum(l.tax) * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind = 'expense' and l.tax <> 0 group by d.id, d.kind, d.doc_date, d.fx_rate, d.zoho_id, d.company
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.money_account, fin_acct(d.company, 'petty_cash', 'Petty Cash')), 0, round((d.total - d.withheld) * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'expense'
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.tax_account, fin_acct(d.company, 'ewt_payable', 'Withholding Tax Payable')), 0, round(d.withheld * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'expense' and d.withheld <> 0
  union all
  select d.id, d.kind, d.doc_date, l.account, round(greatest(l.amount, 0) * d.fx_rate)::bigint, round(greatest(-l.amount, 0) * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind = 'journal'
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'tax_payable', 'Tax Payable'),
    round(case when l.amount >= 0 then l.tax else 0 end * d.fx_rate)::bigint, round(case when l.amount >= 0 then 0 else l.tax end * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind = 'journal' and l.tax <> 0
  union all
  select d.id, d.kind, d.doc_date, d.money_account, round(d.total * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d where d.kind in ('transfer_fund', 'deposit')
  union all
  select d.id, d.kind, d.doc_date, d.from_account, 0, round(d.total * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind in ('transfer_fund', 'deposit')
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.money_account, fin_acct(d.company, 'petty_cash', 'Petty Cash')), 0, round(d.total * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'refund'
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'ar', 'Accounts Receivable'), round(d.total * d.fx_rate)::bigint, 0, d.zoho_id is not null
  from doc d where d.kind = 'refund'
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.party_account, fin_acct(d.company, 'ap', 'Accounts Payable')),
    case when d.kind = 'vendor_credit' then round(d.total * d.fx_rate)::bigint else 0 end,
    case when d.kind = 'bill' then round((d.total - d.withheld) * d.fx_rate)::bigint else 0 end, d.zoho_id is not null
  from doc d where d.kind in ('bill', 'vendor_credit')
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.tax_account, fin_acct(d.company, 'ewt_payable', 'Withholding Tax Payable')), 0, round(d.withheld * d.fx_rate)::bigint, d.zoho_id is not null
  from doc d where d.kind = 'bill' and d.withheld <> 0
  union all
  select d.id, d.kind, d.doc_date, coalesce(l.account, case when l.medicine_id is not null then fin_acct(d.company, 'inventory_asset', 'Inventory Asset') else fin_acct(d.company, 'cogs', 'Cost of Goods Sold') end),
    case when d.kind = 'bill' then round((l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then l.tax else 0 end) * d.fx_rate)::bigint else 0 end,
    case when d.kind = 'vendor_credit' then round((l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then l.tax else 0 end) * d.fx_rate)::bigint else 0 end, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind in ('bill', 'vendor_credit')
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'tax_payable', 'Tax Payable'),
    case when d.kind = 'bill' then greatest(r.rest, 0) else greatest(-r.rest, 0) end,
    case when d.kind = 'bill' then greatest(-r.rest, 0) else greatest(r.rest, 0) end, d.zoho_id is not null
  from doc d join lateral (
    select round((d.total - coalesce(sum(l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then coalesce(l.tax_amount, 0) else 0 end), 0)) * d.fx_rate)::bigint as rest
    from book_line l where l.doc_id = d.id
  ) r on r.rest <> 0
  where d.kind in ('bill', 'vendor_credit')
  union all
  select d.id, d.kind, d.doc_date, coalesce(d.party_account, fin_acct(d.company, 'ar', 'Accounts Receivable')),
    case when d.kind = 'invoice' then round(d.total * d.fx_rate)::bigint else 0 end,
    case when d.kind = 'credit_note' then round(d.total * d.fx_rate)::bigint else 0 end, d.zoho_id is not null
  from doc d where d.kind in ('invoice', 'credit_note')
  union all
  select d.id, d.kind, d.doc_date, coalesce(l.account, fin_acct(d.company, 'sales', 'Sales')),
    case when d.kind = 'credit_note' then round((l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then l.tax else 0 end) * d.fx_rate)::bigint else 0 end,
    case when d.kind = 'invoice' then round((l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then l.tax else 0 end) * d.fx_rate)::bigint else 0 end, d.zoho_id is not null
  from doc d join line l on l.doc_id = d.id where d.kind in ('invoice', 'credit_note')
  union all
  select d.id, d.kind, d.doc_date, fin_acct(d.company, 'tax_payable', 'Tax Payable'),
    case when d.kind = 'credit_note' then greatest(r.rest, 0) else greatest(-r.rest, 0) end,
    case when d.kind = 'credit_note' then greatest(-r.rest, 0) else greatest(r.rest, 0) end, d.zoho_id is not null
  from doc d join lateral (
    select round((d.total - coalesce(sum(l.amount - case when d.zoho_id is null and d.fields->>'Is Inclusive Tax' = 'true' then coalesce(l.tax_amount, 0) else 0 end), 0)) * d.fx_rate)::bigint as rest
    from book_line l where l.doc_id = d.id
  ) r on r.rest <> 0
  where d.kind in ('invoice', 'credit_note');
--> statement-breakpoint

create or replace view crm_entry as
  with ret as (
    select r.id, r.code, r.order_id, (r.credited_at at time zone 'Asia/Manila')::date as on_date, r.credit::bigint as credit,
      round(coalesce(sum(l.qty::bigint * l.unit_price) filter (where coalesce(oi.vat_then, m.vat) = 'vat12'), 0) * 12 / 112.0)::bigint as vat
    from sales_return r
      join sales_return_line l on l.return_id = r.id and l.outcome <> 'missing'
      join medicine m on m.id = l.medicine_id
      left join order_item oi on oi.id = l.order_item_id
    where r.credited_at is not null and r.credit > 0
    group by r.id, r.code, r.order_id, r.credited_at, r.credit
  ),
  inv as (
    select i.id, i.code, i.customer_id, i.issued_on as on_date, coalesce(i.invoice_from, '2mg') as company,
      (i.total + i.credited)::bigint as total,
      (i.vat + coalesce((select sum(ret.vat) from ret where ret.order_id = i.order_id), 0))::bigint as vat,
      (coalesce(o.delivery_fee, 0) - round(coalesce(o.delivery_fee, 0) * 12 / 112.0))::bigint as fee
    from invoice i join sales_order o on o.id = i.order_id
    where i.status <> 'cancelled'
  )
  select i.id as doc_id, 'crm_invoice'::text as kind, i.on_date, fin_acct(i.company, 'ar', 'Accounts Receivable') as account,
    i.total as debit, 0::bigint as credit, i.code as number, i.customer_id, '/invoices/' || i.id as link
  from inv i
  union all
  select i.id, 'crm_invoice', i.on_date, fin_acct(i.company, 'sales', 'Sales'), 0, i.total - i.vat - i.fee, i.code, i.customer_id, '/invoices/' || i.id
  from inv i
  union all
  select i.id, 'crm_invoice', i.on_date, fin_acct(i.company, 'shipping_charge', 'Shipping Charge'), 0, i.fee, i.code, i.customer_id, '/invoices/' || i.id
  from inv i where i.fee <> 0
  union all
  select i.id, 'crm_invoice', i.on_date, fin_acct(i.company, 'tax_payable', 'Tax Payable'), 0, i.vat, i.code, i.customer_id, '/invoices/' || i.id
  from inv i where i.vat <> 0
  union all
  select p.id, 'crm_payment', p.paid_on,
    case p.method
      when 'withholding' then fin_acct(i.invoice_from, 'advance_tax', 'Advance Tax')
      when 'points' then fin_acct(i.invoice_from, 'discount', 'Discount')
      when 'deduction' then case when p.deduction_kind = 'retention' then fin_acct(i.invoice_from, 'retention_receivable', 'Retention Receivable') else fin_acct(i.invoice_from, 'discount', 'Discount') end
      else coalesce(p.money_account, fin_acct(i.invoice_from, 'undeposited_funds', 'Undeposited Funds'))
    end,
    (p.amount - p.bank_charges)::bigint, 0, i.code, p.customer_id, '/invoices/' || i.id
  from payment p join invoice i on i.id = p.invoice_id
  where p.active and p.method <> 'credit' and (p.amount - p.bank_charges) > 0
  union all
  select p.id, 'crm_payment', p.paid_on, fin_acct(i.invoice_from, 'bank_fees', 'Bank Fees and Charges'),
    p.bank_charges::bigint, 0, i.code, p.customer_id, '/invoices/' || i.id
  from payment p join invoice i on i.id = p.invoice_id
  where p.active and p.method <> 'credit' and p.bank_charges > 0
  union all
  select p.id, 'crm_payment', p.paid_on, fin_acct(i.invoice_from, 'ar', 'Accounts Receivable'), 0, p.amount::bigint, i.code, p.customer_id, '/invoices/' || i.id
  from payment p join invoice i on i.id = p.invoice_id
  where p.active and p.method <> 'credit'
  union all
  select r.id, 'crm_refund', r.refunded_on, fin_acct(i.invoice_from, 'ar', 'Accounts Receivable'), r.amount::bigint, 0, i.code, i.customer_id, '/invoices/' || i.id
  from refund r join invoice i on i.id = r.invoice_id
  where r.method <> 'credit'
  union all
  select r.id, 'crm_refund', r.refunded_on, coalesce(r.money_account, fin_acct(i.invoice_from, 'petty_cash', 'Petty Cash')), 0, r.amount::bigint, i.code, i.customer_id, '/invoices/' || i.id
  from refund r join invoice i on i.id = r.invoice_id
  where r.method <> 'credit'
  union all
  select r.id, 'crm_return', r.on_date, fin_acct(coalesce((select i.invoice_from from invoice i where i.order_id = o.id limit 1), '2mg'), 'sales', 'Sales'), r.credit - r.vat, 0, r.code, o.customer_id, '/orders/' || o.id
  from ret r join sales_order o on o.id = r.order_id
  union all
  select r.id, 'crm_return', r.on_date, fin_acct(coalesce((select i.invoice_from from invoice i where i.order_id = o.id limit 1), '2mg'), 'tax_payable', 'Tax Payable'), r.vat, 0, r.code, o.customer_id, '/orders/' || o.id
  from ret r join sales_order o on o.id = r.order_id where r.vat <> 0
  union all
  select r.id, 'crm_return', r.on_date, fin_acct(coalesce((select i.invoice_from from invoice i where i.order_id = o.id limit 1), '2mg'), 'ar', 'Accounts Receivable'), 0, r.credit, r.code, o.customer_id, '/orders/' || o.id
  from ret r join sales_order o on o.id = r.order_id
  union all
  select s.id, 'crm_stock', s.on_date, fin_acct(s.company, 'cogs', 'Cost of Goods Sold'), greatest(s.cost, 0), greatest(-s.cost, 0), s.ref, s.customer_id, s.link
  from (
    select m.id, (m.at at time zone 'Asia/Manila')::date as on_date, (-m.qty)::bigint * coalesce(m.unit_cost, b.unit_cost) as cost, m.ref,
      o.customer_id, case when o.id is not null then '/orders/' || o.id end as link,
      coalesce((select i.invoice_from from invoice i where i.order_id = o.id limit 1), '2mg') as company
    from stock_move m join batch b on b.id = m.batch_id
      left join sales_order o on o.code = m.ref
    where m.kind in ('deliver', 'return', 'count') and coalesce(m.ref, '') <> 'GO-LIVE' and coalesce(m.unit_cost, b.unit_cost) > 0
  ) s
  union all
  select s.id, 'crm_stock', s.on_date, fin_acct(s.company, 'inventory_asset', 'Inventory Asset'), greatest(-s.cost, 0), greatest(s.cost, 0), s.ref, s.customer_id, s.link
  from (
    select m.id, (m.at at time zone 'Asia/Manila')::date as on_date, (-m.qty)::bigint * coalesce(m.unit_cost, b.unit_cost) as cost, m.ref,
      o.customer_id, case when o.id is not null then '/orders/' || o.id end as link,
      coalesce((select i.invoice_from from invoice i where i.order_id = o.id limit 1), '2mg') as company
    from stock_move m join batch b on b.id = m.batch_id
      left join sales_order o on o.code = m.ref
    where m.kind in ('deliver', 'return', 'count') and coalesce(m.ref, '') <> 'GO-LIVE' and coalesce(m.unit_cost, b.unit_cost) > 0
  ) s
  union all
  select m.id, 'crm_sample', (m.at at time zone 'Asia/Manila')::date,
    case when r.kind = 'gifts' then fin_acct('2mg', 'promo_materials', 'Promotional Materials') else fin_acct('2mg', 'samples', 'Product Samples to clients') end,
    (-m.qty)::bigint * coalesce(m.unit_cost, b.unit_cost), 0, m.ref, null::bigint, '/field/samples'
  from stock_move m join batch b on b.id = m.batch_id left join sample_request r on r.code = m.ref
  where m.kind = 'sample_out' and coalesce(m.unit_cost, b.unit_cost) > 0
  union all
  select m.id, 'crm_sample', (m.at at time zone 'Asia/Manila')::date, fin_acct('2mg', 'inventory_asset', 'Inventory Asset'),
    0, (-m.qty)::bigint * coalesce(m.unit_cost, b.unit_cost), m.ref, null::bigint, '/field/samples'
  from stock_move m join batch b on b.id = m.batch_id
  where m.kind = 'sample_out' and coalesce(m.unit_cost, b.unit_cost) > 0
  union all
  select c.id, 'crm_stock', (c.at at time zone 'Asia/Manila')::date, fin_acct('2mg', 'cogs', 'Cost of Goods Sold'),
    greatest(c.out_qty::bigint * (c.now - c.was), 0), greatest(-c.out_qty::bigint * (c.now - c.was), 0), 'Cost change ' || b.batch_no, null::bigint, null::text
  from batch_cost_change c join batch b on b.id = c.batch_id where c.out_qty <> 0
  union all
  select c.id, 'crm_stock', (c.at at time zone 'Asia/Manila')::date, fin_acct('2mg', 'inventory_asset', 'Inventory Asset'),
    greatest(-c.out_qty::bigint * (c.now - c.was), 0), greatest(c.out_qty::bigint * (c.now - c.was), 0), 'Cost change ' || b.batch_no, null::bigint, null::text
  from batch_cost_change c join batch b on b.id = c.batch_id where c.out_qty <> 0
  union all
  select c.id, 'crm_sample', (c.at at time zone 'Asia/Manila')::date, fin_acct('2mg', 'samples', 'Product Samples to clients'),
    greatest(c.sample_qty::bigint * (c.now - c.was), 0), greatest(-c.sample_qty::bigint * (c.now - c.was), 0), 'Cost change ' || b.batch_no, null::bigint, '/field/samples'
  from batch_cost_change c join batch b on b.id = c.batch_id where c.sample_qty <> 0
  union all
  select c.id, 'crm_sample', (c.at at time zone 'Asia/Manila')::date, fin_acct('2mg', 'inventory_asset', 'Inventory Asset'),
    greatest(-c.sample_qty::bigint * (c.now - c.was), 0), greatest(c.sample_qty::bigint * (c.now - c.was), 0), 'Cost change ' || b.batch_no, null::bigint, '/field/samples'
  from batch_cost_change c join batch b on b.id = c.batch_id where c.sample_qty <> 0;
