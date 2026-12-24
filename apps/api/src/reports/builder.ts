// The report maker (docs/PLAN.md 39, Aryan, 7 Dec 2026: "see how a custom report is made in Zoho,
// build it better in ours"). A person picks what to report on (orders, order lines, invoices,
// payments, customers, medicines, visits, enquiries, purchases), the days and which date they
// count by, the columns, the filters (a field, how to compare, a value; all of them or any), what
// to group by, and what to compare with (the days before, or a year before). Every row carries
// the page of the record behind it; a grouped row carries the list behind its number.
//
// All from this CRM's own tables: nothing is fed from another system. Every piece of SQL here is
// written in this file; what a person types only ever travels as a bound value.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { STUCK_WORK_MINUTES } from "../orders/late";
import { NEVER_STUCK, STATUS_LABEL } from "../orders/rules";
import { CAME_IN_SQL as CAME_IN, PLACE_SQL as PLACE } from "../online/business";
import { ROLE_LABEL } from "../people/roles";
import type { Me, Role } from "../types";
import type { FieldKind, ReportAsk, ReportFindHit, ReportCatalog, ReportColumn, ReportFilter as Filter, ReportOp, ReportResult, ReportRow, SavedReport } from "./ask";
import { type Cell, workbook } from "./xlsx";

/** Who builds and runs reports: the same desks that read the company's sales reports. */
export const BUILDER_ROLES: Role[] = ["ceo", "admin", "management", "finance"];
const TOP_ROLES: Role[] = ["ceo", "admin"];
/** Stock, dispatch and returns: the money desks and the two desks that run the shelf. */
const STOCK_ROLES: Role[] = [...BUILDER_ROLES, "inventory", "dispatch"];
/** People and their days: HR's, read by the CEO and the Admin. */
const HR_ROLES: Role[] = ["ceo", "admin", "hr"];
/** The desks that open their own app's reports (PLAN 46): only the sources about their own work.
 *  The Online desk since 15 Dec (its Online reports page listed nothing for it). */
const DESK_ROLES: Role[] = ["inventory", "dispatch", "hr", "online"];
/** Who opens reports at all: the report maker's desks, and each desk for its own work. */
export const REPORT_ROLES: Role[] = [...BUILDER_ROLES, ...DESK_ROLES];
/** The report maker's own permission stays as it was; the desks have one of their own, so the
 *  Admin gives or takes each apart (Admin > Roles & permissions). */
const mayReport = (me: Me) => {
  try {
    allow(me, BUILDER_ROLES, "make reports");
  } catch {
    allow(me, DESK_ROLES, "open their desk's own reports");
  }
};
/** Whether this person may report on a source, by its own permission (never by the role's name). */
const mayReportOn = (me: Me, source: Source) => {
  try {
    allow(me, source.roles, `report on ${source.label.toLowerCase()}`);
    return true;
  } catch {
    return false;
  }
};

type Field = {
  key: string;
  label: string;
  kind: FieldKind;
  /** The value, in the source's own SQL. */
  expr: string;
  /** For a record with a number of its own (a customer, a medicine, a person): its id, so two
   *  with the same name are never added together. */
  id?: string;
  /** The page of that record. */
  link?: string;
  linkRoles?: Role[];
  /** Money and counts that add up (a price per piece doesn't). */
  sum?: boolean;
  /** A join this field needs, by its name in the source's `joins`. */
  needs?: string;
  /** Under which heading the field shows in the pickers. */
  group?: string;
  /** A choice's values in the house's own words (an order's step: "On the way", never "Shipped"),
   *  so a list opened from a page says the step as that page does. Without it, the value tidied. */
  words?: Record<string, string>;
};
type Source = {
  key: string;
  label: string;
  about: string;
  /** What one row is, for the count: "Orders". */
  rows: string;
  roles: Role[];
  from: string;
  joins?: Record<string, string>;
  fields: Field[];
  /** The dates the days can count by; the first is the usual one. None: no days to pick. */
  dates: string[];
  link: string;
  columns: string[];
  sort: { key: string; dir: "asc" | "desc" };
  range: string;
  filters?: Filter[];
};


const MANILA = (column: string) => `(${column} at time zone 'Asia/Manila')::date`;
const CITY = "coalesce(nullif(trim(c.city), ''), 'No city written')";
const CUSTOMER: Field[] = [
  { key: "customer", label: "Customer", kind: "text", expr: "c.name", id: "c.id", link: "'/customers/' || c.id", group: "Customer" },
  { key: "kind", label: "Kind of customer", kind: "choice", expr: "c.kind", group: "Customer" },
  { key: "city", label: "City", kind: "text", expr: CITY, group: "Customer" },
];
const SELLER: Field = {
  key: "seller",
  label: "Seller",
  kind: "text",
  expr: "coalesce(rep.name, '—')",
  id: "rep.id",
  link: "'/custom-report?person=' || rep.id",
  linkRoles: TOP_ROLES,
  group: "Seller",
};

const TODAY = "(now() at time zone 'Asia/Manila')::date";
const MEDICINE: Field = { key: "medicine", label: "Medicine", kind: "text", expr: "m.name || coalesce(' ' || m.strength, '')", id: "m.id", link: "'/medicines/' || m.id", group: "Medicine" };
const BATCH: Field = { key: "batch", label: "Batch no.", kind: "text", expr: "b.batch_no", id: "b.id", link: "'/inventory/trace?batch=' || b.batch_no", group: "Batch" };
const MOVE_WORDS: Record<string, string> = {
  receive: "Received from a supplier",
  deliver: "Sent out with an order",
  return: "Came back (a return)",
  move_out: "Moved to another warehouse",
  move_in: "Came from another warehouse",
  count: "Count put right",
  sample_out: "Samples to the reps",
};

const SOURCES: Source[] = [
  {
    key: "orders",
    label: "Orders",
    about: "Every order: who ordered, who sold, the step it is at, its total",
    rows: "Orders",
    roles: BUILDER_ROLES,
    from: `sales_order o join customer c on c.id = o.customer_id left join person rep on rep.id = o.medrep_id
      left join channel ch on ch.id = o.channel_id left join customer doc on doc.id = o.doctor_id left join warehouse w on w.id = o.warehouse_id
      left join seat st on st.id = o.seat_id`,
    fields: [
      { key: "code", label: "Order no.", kind: "text", expr: "o.code", group: "Order" },
      { key: "ordered", label: "Ordered on", kind: "date", expr: MANILA("o.created_at"), group: "Order" },
      // The day the teams' pages count an order on (sent in; a draft's day until then), so a seat's
      // "orders placed" on Home and My team opens exactly these rows.
      { key: "placed", label: "Placed on", kind: "date", expr: MANILA("coalesce(o.submitted_at, o.created_at)"), group: "Order" },
      { key: "status", label: "Step", kind: "choice", expr: "o.status", group: "Order", words: STATUS_LABEL },
      { key: "total", label: "Order total (with VAT)", kind: "money", expr: "o.total::bigint", sum: true, group: "Order" },
      { key: "items", label: "Medicines on it", kind: "number", expr: "(select count(*) from order_item x where x.order_id = o.id)::int", sum: true, group: "Order" },
      { key: "terms", label: "Payment terms", kind: "choice", expr: "coalesce(nullif(o.payment_terms, ''), '—')", group: "Order" },
      { key: "source", label: "Came from", kind: "choice", expr: "coalesce(nullif(o.source, ''), '—')", group: "Order" },
      { key: "orderType", label: "Order type", kind: "choice", expr: "coalesce(nullif(o.order_type, ''), '—')", group: "Order" },
      { key: "patientOrder", label: "A patient's order", kind: "yesno", expr: "coalesce(o.patient_order, false)", group: "Order" },
      { key: "customerPo", label: "Customer's PO no.", kind: "text", expr: "coalesce(o.customer_po, '')", group: "Order" },
      // Sent back to its seller to put right (a draft again, with the day it came back): the teams'
      // pages count these as "Sent back", so that count has a list to open.
      { key: "sentBack", label: "Sent back to its seller", kind: "yesno", expr: "(o.status = 'draft' and o.sent_back_at is not null)", group: "Order" },
      // Not moved from its step for two working days: the orders list's "Stuck over 2 days" rule
      // (orders/clock.ts stuckNow), so Home's "have waited over 2 days" opens the orders it counts.
      {
        key: "stuck",
        label: "Not moved for over 2 days",
        kind: "yesno",
        expr: `(o.status not in (${NEVER_STUCK.map((status) => `'${status}'`).join(", ")}) and work_minutes(coalesce(o.status_since, o.updated_at), now()) > ${STUCK_WORK_MINUTES})`,
        group: "Order",
      },
      { key: "approved", label: "Approved on", kind: "date", expr: MANILA("o.approved_at"), group: "Order" },
      { key: "delivered", label: "Delivered on", kind: "date", expr: "o.delivered_on", group: "Order" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "coalesce(w.name, '—')", group: "Order" },
      ...CUSTOMER,
      { key: "doctor", label: "Doctor on the order", kind: "text", expr: "coalesce(doc.name, '—')", id: "doc.id", link: "'/customers/' || doc.id", group: "Customer" },
      SELLER,
      // The seat the order counts for (its HQ's holder, whoever took it): the chain on Home reads by it.
      // Said with who holds it today, so two seats of one title read apart ("Hospital CHC · Ryan Aninon").
      {
        key: "seat",
        label: "Seat it counts for",
        kind: "text",
        expr: `coalesce(st.title, '—') || coalesce(' · ' || (select q.name from seat_holder x join person q on q.id = x.person_id
          where x.seat_id = st.id and x.kind = 'holder' and x.starts_on <= (now() at time zone 'Asia/Manila')::date
            and (x.ends_on is null or x.ends_on >= (now() at time zone 'Asia/Manila')::date) order by x.starts_on desc limit 1), '')`,
        id: "st.id",
        link: "'/my-team/seat/' || st.id",
        linkRoles: TOP_ROLES,
        group: "Seller",
      },
      { key: "division", label: "Division", kind: "choice", expr: "coalesce(nullif(o.division, ''), '—')", group: "Seller" },
      { key: "channel", label: "Channel", kind: "choice", expr: "coalesce(ch.name, '—')", group: "Seller" },
      { key: "headquarter", label: "Headquarter", kind: "text", expr: "coalesce(nullif(o.headquarter, ''), '—')", group: "Seller" },
    ],
    dates: ["ordered", "placed", "approved", "delivered"],
    link: "'/orders/' || o.id",
    columns: ["code", "ordered", "customer", "seller", "status", "total"],
    sort: { key: "ordered", dir: "desc" },
    range: "month",
    filters: [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }],
  },
  {
    key: "lines",
    label: "Medicines sold (order lines)",
    about: "Each medicine on each order: pieces, price, amount, to whom, by whom",
    rows: "Lines",
    roles: BUILDER_ROLES,
    from: `order_item oi join sales_order o on o.id = oi.order_id join medicine m on m.id = oi.medicine_id
      join customer c on c.id = o.customer_id left join person rep on rep.id = o.medrep_id
      left join customer doc on doc.id = o.doctor_id left join channel ch on ch.id = o.channel_id`,
    fields: [
      { key: "medicine", label: "Medicine", kind: "text", expr: "m.name || coalesce(' ' || m.strength, '')", id: "m.id", link: "'/medicines/' || m.id", group: "Medicine" },
      { key: "generic", label: "Generic name", kind: "text", expr: "coalesce(m.generic, '')", group: "Medicine" },
      { key: "brand", label: "Brand", kind: "text", expr: "coalesce(m.brand, '')", group: "Medicine" },
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      { key: "manufacturer", label: "Maker", kind: "text", expr: "coalesce(m.manufacturer, '')", group: "Medicine" },
      { key: "qty", label: "Pieces", kind: "number", expr: "oi.qty::bigint", sum: true, group: "Line" },
      { key: "amount", label: "Amount (with VAT)", kind: "money", expr: "oi.amount", sum: true, group: "Line" },
      { key: "unitPrice", label: "Price a piece", kind: "money", expr: "oi.unit_price::float8", group: "Line" },
      { key: "listPrice", label: "List price a piece", kind: "money", expr: "oi.list_price::bigint", group: "Line" },
      { key: "priceKind", label: "Price list", kind: "choice", expr: "coalesce(nullif(oi.price_kind, ''), '—')", group: "Line" },
      { key: "free", label: "Free piece", kind: "yesno", expr: "coalesce(oi.free, false)", group: "Line" },
      { key: "code", label: "Order no.", kind: "text", expr: "o.code", group: "Order" },
      { key: "ordered", label: "Ordered on", kind: "date", expr: MANILA("o.created_at"), group: "Order" },
      { key: "status", label: "Step", kind: "choice", expr: "o.status", group: "Order", words: STATUS_LABEL },
      { key: "delivered", label: "Delivered on", kind: "date", expr: "o.delivered_on", group: "Order" },
      ...CUSTOMER,
      { key: "doctor", label: "Doctor on the order", kind: "text", expr: "coalesce(doc.name, '—')", id: "doc.id", link: "'/customers/' || doc.id", group: "Customer" },
      SELLER,
      { key: "division", label: "Division", kind: "choice", expr: "coalesce(nullif(o.division, ''), '—')", group: "Seller" },
      { key: "channel", label: "Channel", kind: "choice", expr: "coalesce(ch.name, '—')", group: "Seller" },
    ],
    dates: ["ordered", "delivered"],
    link: "'/orders/' || o.id",
    columns: ["medicine", "code", "ordered", "customer", "qty", "amount"],
    sort: { key: "ordered", dir: "desc" },
    range: "month",
    filters: [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }],
  },
  {
    key: "invoices",
    label: "Invoices",
    about: "Every invoice, this CRM's and the old system's: billed, paid, still to pay",
    rows: "Invoices",
    roles: BUILDER_ROLES,
    from: `sale_invoice si left join customer c on c.id = si.customer_id
      left join invoice i on si.source = 'crm' and i.id = si.id
      left join book_doc bd on si.source <> 'crm' and bd.id = si.id
      left join sales_order o on o.id = si.order_id left join person rep on rep.id = si.medrep_id
      left join channel ch on ch.id = si.channel_id`,
    fields: [
      { key: "number", label: "Invoice no.", kind: "text", expr: "coalesce(i.code, bd.number, '')", group: "Invoice" },
      { key: "issued", label: "Invoice date", kind: "date", expr: "si.issued_on", group: "Invoice" },
      { key: "due", label: "Due date", kind: "date", expr: "si.due_on", group: "Invoice" },
      { key: "status", label: "Status", kind: "choice", expr: "si.status", group: "Invoice" },
      { key: "total", label: "Total (with VAT)", kind: "money", expr: "si.total", sum: true, group: "Invoice" },
      { key: "net", label: "Sales (without VAT)", kind: "money", expr: "si.net", sum: true, group: "Invoice" },
      { key: "paid", label: "Paid", kind: "money", expr: "si.paid", sum: true, group: "Invoice" },
      { key: "balance", label: "Still to pay", kind: "money", expr: "case when si.status in ('cancelled', 'paid') then 0 else greatest(si.total - si.paid, 0) end", sum: true, group: "Invoice" },
      { key: "late", label: "Days late", kind: "number", expr: "case when si.status not in ('cancelled', 'paid') and si.total > si.paid and si.due_on < (now() at time zone 'Asia/Manila')::date then ((now() at time zone 'Asia/Manila')::date - si.due_on) else 0 end", group: "Invoice" },
      { key: "made", label: "Made in", kind: "choice", expr: "case si.source when 'crm' then 'This CRM' when 'books' then 'Books' else 'Old system' end", group: "Invoice" },
      { key: "order", label: "Order no.", kind: "text", expr: "coalesce(o.code, '')", group: "Invoice" },
      ...CUSTOMER,
      { key: "seller", label: "Seller", kind: "text", expr: "coalesce(rep.name, nullif(trim(coalesce(bd.fields->>'Sales Person', bd.fields->>'salesperson_name')), ''), '—')", group: "Seller" },
      { key: "channel", label: "Channel", kind: "choice", expr: "coalesce(ch.name, '—')", group: "Seller" },
    ],
    dates: ["issued", "due"],
    link: "case when si.source = 'crm' then '/invoices/' || si.id else '/books/invoices/' || si.id end",
    columns: ["number", "issued", "customer", "seller", "status", "total", "balance"],
    sort: { key: "issued", dir: "desc" },
    range: "month",
    filters: [{ field: "status", op: "not_in", value: ["cancelled"] }],
  },
  {
    key: "payments",
    label: "Payments received",
    about: "Every payment from a customer: the day, how it was paid, for which invoice",
    rows: "Payments",
    roles: BUILDER_ROLES,
    from: `(select p.id, 'crm' as src, p.paid_on as day, p.amount::bigint as amount, p.method, coalesce(p.reference, '') as reference,
          p.customer_id, i.code as invoice, i.id as invoice_id, bp.name as by_name, coalesce(p.money_account, 'Undeposited Funds') as account
        from payment p join invoice i on i.id = p.invoice_id left join person bp on bp.id = p.by_person where p.active
        union all
        select d.id, case when d.zoho_id is not null then 'zoho' else 'books' end, d.doc_date, round(d.total * d.fx_rate)::bigint,
          coalesce(d.fields->>'Mode', d.fields->>'Payment Mode', 'Cash/Bank'), coalesce(d.number, ''), d.customer_id,
          (select string_agg(b.number, ', ') from book_link k join book_doc b on b.id = k.to_doc where k.from_doc = d.id), null, null,
          coalesce(d.money_account, 'Undeposited Funds')
        from book_doc d where d.kind = 'customer_payment' and d.status <> 'void' and d.voided_at is null) pm
      left join customer c on c.id = pm.customer_id`,
    fields: [
      { key: "day", label: "Paid on", kind: "date", expr: "pm.day", group: "Payment" },
      { key: "amount", label: "Amount", kind: "money", expr: "pm.amount", sum: true, group: "Payment" },
      { key: "method", label: "How it was paid", kind: "choice", expr: "coalesce(nullif(pm.method, ''), '—')", group: "Payment" },
      { key: "reference", label: "Reference", kind: "text", expr: "pm.reference", group: "Payment" },
      { key: "invoice", label: "Invoice no.", kind: "text", expr: "coalesce(pm.invoice, '')", group: "Payment" },
      { key: "account", label: "Put in", kind: "choice", expr: "pm.account", group: "Payment" },
      { key: "by", label: "Written by", kind: "text", expr: "coalesce(pm.by_name, '—')", group: "Payment" },
      { key: "made", label: "Made in", kind: "choice", expr: "case pm.src when 'crm' then 'This CRM' when 'books' then 'Books' else 'Old system' end", group: "Payment" },
      ...CUSTOMER,
    ],
    dates: ["day"],
    link: "case when pm.src = 'crm' then '/invoices/' || pm.invoice_id else '/books/paymentsreceived/' || pm.id end",
    columns: ["day", "customer", "method", "invoice", "amount"],
    sort: { key: "day", dir: "desc" },
    range: "month",
  },
  {
    key: "customers",
    label: "Customers",
    about: "Every customer on file: kind, city, who added them, what they bought and owe",
    rows: "Customers",
    roles: BUILDER_ROLES,
    from: "customer c left join area a on a.id = c.area_id left join person ab on ab.id = c.added_by",
    joins: {
      bought: `left join (select customer_id, count(*) filter (where status <> 'cancelled')::int as invoices,
          coalesce(sum(total) filter (where status <> 'cancelled'), 0)::bigint as bought,
          coalesce(sum(greatest(total - paid, 0)) filter (where status not in ('cancelled', 'paid')), 0)::bigint as owed,
          max(issued_on) filter (where status <> 'cancelled') as last
        from sale_invoice where customer_id is not null group by 1) s on s.customer_id = c.id`,
    },
    fields: [
      { key: "customer", label: "Customer", kind: "text", expr: "c.name", id: "c.id", link: "'/customers/' || c.id", group: "Customer" },
      { key: "code", label: "Customer no.", kind: "text", expr: "coalesce(c.code, '')", group: "Customer" },
      { key: "kind", label: "Kind of customer", kind: "choice", expr: "c.kind", group: "Customer" },
      { key: "city", label: "City", kind: "text", expr: CITY, group: "Customer" },
      { key: "area", label: "Area", kind: "text", expr: "coalesce(a.name, '—')", group: "Customer" },
      { key: "phone", label: "Phone", kind: "text", expr: "coalesce(c.phone, '')", group: "Customer" },
      { key: "specialty", label: "Specialty", kind: "text", expr: "coalesce(c.specialty, '')", group: "Customer" },
      { key: "terms", label: "Payment terms", kind: "choice", expr: "coalesce(nullif(c.payment_terms, ''), '—')", group: "Customer" },
      { key: "creditLimit", label: "Credit limit", kind: "money", expr: "coalesce(c.credit_limit, 0)::bigint", group: "Customer" },
      { key: "licence", label: "Licence no.", kind: "text", expr: "coalesce(c.licence_no, '')", group: "Customer" },
      { key: "licenceExpires", label: "Licence ends on", kind: "date", expr: "c.licence_expires", group: "Customer" },
      { key: "tin", label: "TIN", kind: "text", expr: "coalesce(c.tin, '')", group: "Customer" },
      { key: "added", label: "Added on", kind: "date", expr: MANILA("c.created_at"), group: "Customer" },
      { key: "addedBy", label: "Added by", kind: "text", expr: "coalesce(ab.name, '—')", group: "Customer" },
      { key: "active", label: "In use", kind: "yesno", expr: "c.active", group: "Customer" },
      { key: "invoices", label: "Invoices", kind: "number", expr: "coalesce(s.invoices, 0)", sum: true, needs: "bought", group: "What they bought" },
      { key: "bought", label: "Bought, all time (with VAT)", kind: "money", expr: "coalesce(s.bought, 0)", sum: true, needs: "bought", group: "What they bought" },
      { key: "owed", label: "Owes now", kind: "money", expr: "coalesce(s.owed, 0)", sum: true, needs: "bought", group: "What they bought" },
      { key: "last", label: "Last bought", kind: "date", expr: "s.last", needs: "bought", group: "What they bought" },
    ],
    dates: ["added", "last", "licenceExpires"],
    link: "'/customers/' || c.id",
    columns: ["customer", "kind", "city", "invoices", "bought", "owed", "last"],
    sort: { key: "bought", dir: "desc" },
    range: "all",
    filters: [{ field: "active", op: "yes" }],
  },
  {
    key: "medicines",
    label: "Medicines & stock",
    about: "Every medicine: its maker, price, pieces on hand, their cost, the nearest expiry",
    rows: "Medicines",
    roles: BUILDER_ROLES,
    from: "medicine m",
    joins: {
      stock: `left join (select b.medicine_id, sum(st.qty)::bigint as on_hand, round(sum(st.qty * coalesce(b.unit_cost, 0)))::bigint as value,
          min(b.expires_on) filter (where st.qty > 0) as next_expiry
        from stock st join batch b on b.id = st.batch_id group by 1) sk on sk.medicine_id = m.id`,
    },
    fields: [
      { key: "medicine", label: "Medicine", kind: "text", expr: "m.name || coalesce(' ' || m.strength, '')", id: "m.id", link: "'/medicines/' || m.id", group: "Medicine" },
      { key: "code", label: "Medicine no.", kind: "text", expr: "coalesce(m.code, '')", group: "Medicine" },
      { key: "generic", label: "Generic name", kind: "text", expr: "coalesce(m.generic, '')", group: "Medicine" },
      { key: "brand", label: "Brand", kind: "text", expr: "coalesce(m.brand, '')", group: "Medicine" },
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      { key: "manufacturer", label: "Maker", kind: "text", expr: "coalesce(m.manufacturer, '')", group: "Medicine" },
      { key: "form", label: "Form", kind: "choice", expr: "coalesce(nullif(m.form, ''), '—')", group: "Medicine" },
      { key: "rx", label: "Needs a prescription", kind: "yesno", expr: "coalesce(m.rx, false)", group: "Medicine" },
      { key: "vat", label: "VAT", kind: "choice", expr: "coalesce(nullif(m.vat, ''), '—')", group: "Medicine" },
      { key: "srp", label: "List price a piece", kind: "money", expr: "coalesce(m.srp, 0)::bigint", group: "Medicine" },
      { key: "active", label: "In use", kind: "yesno", expr: "m.active", group: "Medicine" },
      { key: "onHand", label: "Pieces on hand", kind: "number", expr: "coalesce(sk.on_hand, 0)", sum: true, needs: "stock", group: "Stock" },
      { key: "value", label: "Their cost", kind: "money", expr: "coalesce(sk.value, 0)", sum: true, needs: "stock", group: "Stock" },
      { key: "reorder", label: "Low level", kind: "number", expr: "coalesce(m.reorder_level, 0)", group: "Stock" },
      { key: "nextExpiry", label: "Nearest expiry", kind: "date", expr: "sk.next_expiry", needs: "stock", group: "Stock" },
    ],
    dates: ["nextExpiry"],
    link: "'/medicines/' || m.id",
    columns: ["medicine", "category", "onHand", "value", "nextExpiry"],
    sort: { key: "value", dir: "desc" },
    range: "all",
    filters: [{ field: "active", op: "yes" }],
  },
  {
    key: "visits",
    label: "Field visits",
    about: "Every visit of the field team: who went, to whom, how it ended",
    rows: "Visits",
    roles: TOP_ROLES,
    from: "visit v join person p on p.id = v.person_id join customer c on c.id = v.customer_id",
    fields: [
      { key: "day", label: "Day", kind: "date", expr: "v.day", group: "Visit" },
      { key: "status", label: "Status", kind: "choice", expr: "v.status", group: "Visit" },
      { key: "person", label: "Who went", kind: "text", expr: "p.name", id: "p.id", link: "'/custom-report?person=' || p.id", linkRoles: TOP_ROLES, group: "Visit" },
      { key: "objective", label: "Why", kind: "text", expr: "coalesce(v.objective, '')", group: "Visit" },
      { key: "outcome", label: "How it ended", kind: "choice", expr: "coalesce(nullif(v.outcome, ''), '—')", group: "Visit" },
      { key: "productive", label: "Productive", kind: "choice", expr: "coalesce(nullif(v.productive, ''), '—')", group: "Visit" },
      { key: "nature", label: "Kind of visit", kind: "choice", expr: "coalesce(nullif(v.nature, ''), '—')", group: "Visit" },
      { key: "unplanned", label: "Not on the plan", kind: "yesno", expr: "coalesce(v.unplanned, false)", group: "Visit" },
      { key: "chance", label: "Sale expected", kind: "money", expr: "coalesce(v.chance_amount, 0)::bigint", sum: true, group: "Visit" },
      ...CUSTOMER,
    ],
    dates: ["day"],
    link: "'/visits/' || v.id",
    columns: ["day", "person", "customer", "status", "outcome"],
    sort: { key: "day", dir: "desc" },
    range: "month",
  },
  {
    key: "enquiries",
    label: "Leads & enquiries",
    about: "Every enquiry: where it came from, who has it, whether it became an order",
    rows: "Enquiries",
    // The Online desk reads its own (15 Dec: its reports page listed nothing for it).
    roles: ["admin", "ceo", "management", "online"],
    from: `lead l left join person ap on ap.id = l.assigned_to left join customer c on c.id = l.customer_id
      left join sales_order o on o.id = l.order_id left join person tp on tp.id = l.created_by
      left join channel_account site on site.id = l.site_account_id left join channel_account chat on chat.id = l.chat_account_id`,
    fields: [
      { key: "code", label: "Enquiry no.", kind: "text", expr: "coalesce(l.code, '')", group: "Enquiry" },
      { key: "created", label: "Came on", kind: "date", expr: MANILA("l.created_at"), group: "Enquiry" },
      { key: "source", label: "Came from", kind: "choice", expr: "coalesce(nullif(l.source, ''), '—')", group: "Enquiry" },
      // How it came in and the exact place, as Online reports → Where the business came from (15 Dec).
      { key: "cameIn", label: "Came in by", kind: "choice", expr: CAME_IN, group: "Enquiry" },
      { key: "place", label: "Which website or page", kind: "choice", expr: PLACE, group: "Enquiry" },
      { key: "typedBy", label: "Typed in by", kind: "text", expr: "coalesce(tp.name, 'Came in by itself')", group: "Enquiry" },
      { key: "state", label: "Where it stands", kind: "choice", expr: "l.state", group: "Enquiry" },
      { key: "name", label: "Who asked", kind: "text", expr: "coalesce(l.name, '')", group: "Enquiry" },
      { key: "leadCity", label: "Their city", kind: "text", expr: "coalesce(nullif(trim(l.city), ''), 'No city written')", group: "Enquiry" },
      { key: "assigned", label: "Looked after by", kind: "text", expr: "coalesce(ap.name, 'Nobody yet')", id: "ap.id", link: "'/custom-report?person=' || ap.id", linkRoles: TOP_ROLES, group: "Enquiry" },
      { key: "desk", label: "Desk", kind: "choice", expr: "coalesce(nullif(l.desk, ''), '—')", group: "Enquiry" },
      { key: "caseType", label: "Kind of case", kind: "choice", expr: "coalesce(nullif(l.case_type, ''), '—')", group: "Enquiry" },
      { key: "lostReason", label: "Why it was lost", kind: "text", expr: "coalesce(l.lost_reason, '')", group: "Enquiry" },
      { key: "ordered", label: "Became an order", kind: "yesno", expr: "(l.order_id is not null)", group: "Enquiry" },
      { key: "order", label: "Order no.", kind: "text", expr: "coalesce(o.code, '')", group: "Enquiry" },
      { key: "orderTotal", label: "Order total (with VAT)", kind: "money", expr: "coalesce(o.total, 0)::bigint", sum: true, group: "Enquiry" },
      { key: "sold", label: "Sold (cancelled left out)", kind: "money", expr: "(case when o.status not in ('draft', 'cancelled') then o.total else 0 end)::bigint", sum: true, group: "Enquiry" },
      { key: "lastActivity", label: "Last touched on", kind: "date", expr: MANILA("l.last_activity_at"), group: "Enquiry" },
      { key: "customer", label: "Customer on file", kind: "text", expr: "coalesce(c.name, '—')", id: "c.id", link: "'/customers/' || c.id", group: "Enquiry" },
    ],
    dates: ["created", "lastActivity"],
    link: "'/leads/' || l.id",
    columns: ["code", "created", "name", "source", "state", "assigned"],
    sort: { key: "created", dir: "desc" },
    range: "month",
  },
  {
    key: "purchases",
    label: "Purchase orders",
    about: "Every order to a supplier: the day, the supplier, the goods' cost, where it stands",
    rows: "Purchase orders",
    roles: ["ceo", "admin", "finance"],
    from: "purchase pu join supplier sp on sp.id = pu.supplier_id join warehouse w on w.id = pu.warehouse_id",
    fields: [
      { key: "code", label: "Purchase order no.", kind: "text", expr: "coalesce(pu.code, '')", group: "Purchase order" },
      { key: "ordered", label: "Ordered on", kind: "date", expr: "pu.ordered_on", group: "Purchase order" },
      { key: "expected", label: "Expected on", kind: "date", expr: "pu.expected_on", group: "Purchase order" },
      { key: "state", label: "Where it stands", kind: "choice", expr: "pu.state", group: "Purchase order" },
      { key: "supplier", label: "Supplier", kind: "text", expr: "sp.name", id: "sp.id", link: "'/purchases/vendors/' || sp.id", group: "Purchase order" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "w.name", group: "Purchase order" },
      { key: "currency", label: "Currency", kind: "choice", expr: "pu.currency", group: "Purchase order" },
      { key: "goods", label: "Goods, in pesos", kind: "money", expr: "pu.goods_total::bigint", sum: true, group: "Purchase order" },
      { key: "extras", label: "Other costs, in pesos", kind: "money", expr: "pu.extras_total::bigint", sum: true, group: "Purchase order" },
      { key: "received", label: "Received on", kind: "date", expr: MANILA("pu.received_at"), group: "Purchase order" },
    ],
    dates: ["ordered", "expected", "received"],
    link: "'/purchases/' || pu.id",
    columns: ["code", "ordered", "supplier", "state", "goods"],
    sort: { key: "ordered", dir: "desc" },
    range: "year",
  },
  // ---- Each app's own work (Aryan, 9 Dec 2026: "every app, HR, Inventory…, its own reports beside
  // it; and for the CEO: type a medicine or a person, tick what I want: who sold it, to whom, its
  // expiry"). PLAN 46.
  {
    key: "soldBatches",
    label: "Medicines sold, by batch & expiry",
    about: "Each batch that went out with an order: the medicine, its batch and expiry, to whom, by whom, pieces, amount",
    rows: "Batch lines",
    roles: STOCK_ROLES,
    from: `order_pick op join batch b on b.id = op.batch_id join medicine m on m.id = b.medicine_id join sales_order o on o.id = op.order_id
      join customer c on c.id = o.customer_id left join order_item oi on oi.id = op.order_item_id left join person rep on rep.id = o.medrep_id
      left join customer doc on doc.id = o.doctor_id left join warehouse w on w.id = op.warehouse_id left join channel ch on ch.id = o.channel_id`,
    fields: [
      MEDICINE,
      { key: "generic", label: "Generic name", kind: "text", expr: "coalesce(m.generic, '')", group: "Medicine" },
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      { key: "manufacturer", label: "Maker", kind: "text", expr: "coalesce(m.manufacturer, '')", group: "Medicine" },
      BATCH,
      { key: "expires", label: "Expiry", kind: "date", expr: "b.expires_on", group: "Batch" },
      { key: "daysLeft", label: "Days it had left when packed", kind: "number", expr: `(b.expires_on - ${MANILA("op.at")})`, group: "Batch" },
      { key: "qty", label: "Pieces", kind: "number", expr: "op.qty::bigint", sum: true, group: "Line" },
      { key: "amount", label: "Amount (with VAT)", kind: "money", expr: "(op.qty::bigint * coalesce(oi.unit_price, 0))", sum: true, group: "Line" },
      { key: "cost", label: "Their cost", kind: "money", expr: "round(op.qty * coalesce(op.unit_cost, b.unit_cost, 0))::bigint", sum: true, group: "Line" },
      { key: "kept", label: "Still with the customer (not put back)", kind: "yesno", expr: "op.active", group: "Line" },
      { key: "packed", label: "Packed on", kind: "date", expr: MANILA("op.at"), group: "Order" },
      { key: "delivered", label: "Delivered on", kind: "date", expr: "o.delivered_on", group: "Order" },
      { key: "code", label: "Order no.", kind: "text", expr: "o.code", group: "Order" },
      { key: "status", label: "Step", kind: "choice", expr: "o.status", group: "Order", words: STATUS_LABEL },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "coalesce(w.name, '—')", group: "Order" },
      ...CUSTOMER,
      { key: "doctor", label: "Doctor on the order", kind: "text", expr: "coalesce(doc.name, '—')", id: "doc.id", link: "'/customers/' || doc.id", group: "Customer" },
      SELLER,
      { key: "division", label: "Division", kind: "choice", expr: "coalesce(nullif(o.division, ''), '—')", group: "Seller" },
      { key: "channel", label: "Channel", kind: "choice", expr: "coalesce(ch.name, '—')", group: "Seller" },
    ],
    dates: ["packed", "delivered", "expires"],
    link: "'/orders/' || o.id",
    columns: ["medicine", "batch", "expires", "code", "customer", "seller", "qty", "amount"],
    sort: { key: "packed", dir: "desc" },
    range: "month",
    filters: [{ field: "kept", op: "yes" }, { field: "status", op: "not_in", value: ["cancelled"] }],
  },
  {
    key: "shelf",
    label: "Stock on the shelf, by batch",
    about: "Every batch on the shelf now: medicine, warehouse, pieces, cost, expiry, days left",
    rows: "Batches",
    roles: STOCK_ROLES,
    from: "stock s join batch b on b.id = s.batch_id join medicine m on m.id = b.medicine_id join warehouse w on w.id = s.warehouse_id",
    fields: [
      MEDICINE,
      { key: "generic", label: "Generic name", kind: "text", expr: "coalesce(m.generic, '')", group: "Medicine" },
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      { key: "manufacturer", label: "Maker", kind: "text", expr: "coalesce(m.manufacturer, '')", group: "Medicine" },
      BATCH,
      { key: "expires", label: "Expiry", kind: "date", expr: "b.expires_on", group: "Batch" },
      { key: "daysLeft", label: "Days left", kind: "number", expr: `(b.expires_on - ${TODAY})`, group: "Batch" },
      { key: "expired", label: "Expired", kind: "yesno", expr: `(b.expires_on < ${TODAY})`, group: "Batch" },
      { key: "soon", label: "Expires within 90 days", kind: "yesno", expr: `(b.expires_on >= ${TODAY} and b.expires_on <= ${TODAY} + 90)`, group: "Batch" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "w.name", group: "Stock" },
      { key: "qty", label: "Pieces", kind: "number", expr: "s.qty::bigint", sum: true, group: "Stock" },
      { key: "cost", label: "Their cost", kind: "money", expr: "round(s.qty * coalesce(b.unit_cost, 0))::bigint", sum: true, group: "Stock" },
      { key: "listValue", label: "At list price", kind: "money", expr: "(s.qty::bigint * coalesce(m.srp, 0))", sum: true, group: "Stock" },
    ],
    dates: ["expires"],
    link: "'/medicines/' || m.id",
    columns: ["medicine", "batch", "warehouse", "expires", "daysLeft", "qty", "cost"],
    sort: { key: "expires", dir: "asc" },
    range: "all",
    filters: [{ field: "qty", op: "gt", value: "0" }],
  },
  {
    key: "moves",
    label: "Stock in and out",
    about: "Every change on the shelf: received, sent with an order, moved, counted, returned, samples; who did it",
    rows: "Moves",
    roles: STOCK_ROLES,
    from: `stock_move sm join medicine m on m.id = sm.medicine_id join batch b on b.id = sm.batch_id join warehouse w on w.id = sm.warehouse_id
      left join person bp on bp.id = sm.by_person`,
    fields: [
      { key: "day", label: "Day", kind: "date", expr: MANILA("sm.at"), group: "Move" },
      { key: "kind", label: "What happened", kind: "choice", expr: "sm.kind", group: "Move", words: MOVE_WORDS },
      { key: "direction", label: "In or out", kind: "choice", expr: "case when sm.qty > 0 then 'In' else 'Out' end", group: "Move" },
      { key: "qtyIn", label: "Pieces in", kind: "number", expr: "greatest(sm.qty, 0)::bigint", sum: true, group: "Move" },
      { key: "qtyOut", label: "Pieces out", kind: "number", expr: "greatest(-sm.qty, 0)::bigint", sum: true, group: "Move" },
      { key: "net", label: "Pieces, in less out", kind: "number", expr: "sm.qty::bigint", sum: true, group: "Move" },
      { key: "cost", label: "Their cost (in less out)", kind: "money", expr: "round(sm.qty * coalesce(sm.unit_cost, b.unit_cost, 0))::bigint", sum: true, group: "Move" },
      { key: "ref", label: "Reference", kind: "text", expr: "coalesce(sm.ref, '')", group: "Move" },
      { key: "note", label: "Note", kind: "text", expr: "coalesce(sm.note, '')", group: "Move" },
      { key: "by", label: "Done by", kind: "text", expr: "coalesce(bp.name, '—')", id: "bp.id", group: "Move" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "w.name", group: "Move" },
      MEDICINE,
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      BATCH,
      { key: "expires", label: "Expiry", kind: "date", expr: "b.expires_on", group: "Batch" },
    ],
    dates: ["day", "expires"],
    link: "'/medicines/' || m.id",
    columns: ["day", "kind", "medicine", "batch", "warehouse", "qtyIn", "qtyOut", "by"],
    sort: { key: "day", dir: "desc" },
    range: "month",
  },
  {
    key: "deliveries",
    label: "Orders packed, sent and delivered",
    about: "Every order Dispatch handled: approved, packed, sent, delivered; how it went, by whom, how long it took",
    rows: "Orders",
    roles: STOCK_ROLES,
    from: `sales_order o join customer c on c.id = o.customer_id left join person rep on rep.id = o.medrep_id
      left join person pb on pb.id = o.packed_by left join warehouse w on w.id = o.warehouse_id left join channel ch on ch.id = o.channel_id`,
    fields: [
      { key: "code", label: "Order no.", kind: "text", expr: "o.code", group: "Order" },
      { key: "status", label: "Step", kind: "choice", expr: "o.status", group: "Order", words: STATUS_LABEL },
      { key: "total", label: "Order total (with VAT)", kind: "money", expr: "o.total::bigint", sum: true, group: "Order" },
      { key: "approved", label: "Approved on", kind: "date", expr: MANILA("o.approved_at"), group: "Order" },
      { key: "packed", label: "Packed on", kind: "date", expr: MANILA("o.packed_at"), group: "Dispatch" },
      { key: "shipped", label: "Sent on", kind: "date", expr: MANILA("o.shipped_at"), group: "Dispatch" },
      { key: "delivered", label: "Delivered on", kind: "date", expr: "o.delivered_on", group: "Dispatch" },
      { key: "method", label: "How it went", kind: "choice", expr: "coalesce(o.delivery_method, 'not_sent')", group: "Dispatch", words: { courier: "Courier", rider: "Our rider", pickup: "Picked up at the warehouse", not_sent: "Not sent yet" } },
      { key: "courier", label: "Courier", kind: "text", expr: "coalesce(nullif(o.courier, ''), '—')", group: "Dispatch" },
      { key: "rider", label: "Rider", kind: "text", expr: "coalesce(nullif(o.rider, ''), '—')", group: "Dispatch" },
      { key: "tracking", label: "Tracking no.", kind: "text", expr: "coalesce(o.tracking, '')", group: "Dispatch" },
      { key: "packedBy", label: "Packed by", kind: "text", expr: "coalesce(pb.name, '—')", id: "pb.id", group: "Dispatch" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "coalesce(w.name, '—')", group: "Dispatch" },
      { key: "hoursToPack", label: "Working hours, approved to packed", kind: "number", expr: "case when o.approved_at is not null and o.packed_at is not null then round(work_minutes(o.approved_at, o.packed_at) / 60.0, 1) end", group: "Dispatch" },
      { key: "daysToDeliver", label: "Days, approved to delivered", kind: "number", expr: `(o.delivered_on - ${MANILA("o.approved_at")})`, group: "Dispatch" },
      ...CUSTOMER,
      SELLER,
      { key: "channel", label: "Channel", kind: "choice", expr: "coalesce(ch.name, '—')", group: "Seller" },
    ],
    dates: ["packed", "shipped", "delivered", "approved"],
    link: "'/orders/' || o.id",
    columns: ["code", "customer", "packed", "shipped", "delivered", "method", "packedBy", "total"],
    sort: { key: "packed", dir: "desc" },
    range: "month",
    filters: [{ field: "packed", op: "not_empty" }],
  },
  {
    key: "returns",
    label: "Returns",
    about: "Every medicine that came back: why, which batch, what was found, for which order and customer",
    rows: "Return lines",
    roles: STOCK_ROLES,
    from: `sales_return_line rl join sales_return r on r.id = rl.return_id join sales_order o on o.id = r.order_id
      join customer c on c.id = o.customer_id join medicine m on m.id = rl.medicine_id left join batch b on b.id = rl.batch_id
      left join person rep on rep.id = o.medrep_id left join person rq on rq.id = r.requested_by`,
    fields: [
      { key: "code", label: "Return no.", kind: "text", expr: "coalesce(r.code, '')", group: "Return" },
      { key: "asked", label: "Asked on", kind: "date", expr: MANILA("r.requested_at"), group: "Return" },
      { key: "received", label: "Received on", kind: "date", expr: MANILA("r.received_at"), group: "Return" },
      { key: "status", label: "Where it stands", kind: "choice", expr: "r.status", group: "Return", words: { requested: "Asked", approved: "Approved", checked: "Checked", received: "Received", rejected: "Refused", cancelled: "Cancelled" } },
      { key: "reason", label: "Why", kind: "choice", expr: "r.reason", group: "Return", words: { expired: "Expired", damaged: "Damaged", wrong_item: "Wrong item", not_needed: "Not needed", other: "Other" } },
      { key: "goods", label: "The goods", kind: "choice", expr: "r.goods", group: "Return", words: { coming_back: "Coming back", customer_keeps: "Customer keeps them", not_shipped: "Never left" } },
      { key: "outcome", label: "What Dispatch found", kind: "choice", expr: "coalesce(rl.outcome, 'open')", group: "Return", words: { restocked: "Back on the shelf", damaged: "Damaged, written off", missing: "Not received", kept: "Customer kept", open: "Not checked yet" } },
      { key: "askedBy", label: "Asked by", kind: "text", expr: "coalesce(rq.name, '—')", group: "Return" },
      { key: "qty", label: "Pieces", kind: "number", expr: "rl.qty::bigint", sum: true, group: "Return" },
      { key: "amount", label: "Amount", kind: "money", expr: "(rl.qty::bigint * rl.unit_price)", sum: true, group: "Return" },
      MEDICINE,
      { key: "batch", label: "Batch no.", kind: "text", expr: "coalesce(b.batch_no, '—')", id: "b.id", link: "'/inventory/trace?batch=' || b.batch_no", group: "Batch" },
      { key: "expires", label: "Expiry", kind: "date", expr: "b.expires_on", group: "Batch" },
      { key: "order", label: "Order no.", kind: "text", expr: "o.code", group: "Order" },
      ...CUSTOMER,
      SELLER,
    ],
    dates: ["asked", "received"],
    link: "'/orders/' || o.id",
    columns: ["code", "asked", "medicine", "batch", "customer", "reason", "outcome", "qty", "amount"],
    sort: { key: "asked", dir: "desc" },
    range: "year",
    filters: [{ field: "status", op: "not_in", value: ["cancelled"] }],
  },
  {
    key: "bought",
    label: "Medicines bought, by supplier",
    about: "Each medicine on each purchase order: the supplier, pieces ordered and received, its cost, the batch and expiry",
    rows: "Purchase lines",
    roles: ["ceo", "admin", "finance", "inventory"],
    from: `purchase_line pl join purchase pu on pu.id = pl.purchase_id join supplier sp on sp.id = pu.supplier_id
      join medicine m on m.id = pl.medicine_id join warehouse w on w.id = pu.warehouse_id left join batch b on b.id = pl.batch_id`,
    fields: [
      MEDICINE,
      { key: "category", label: "Category", kind: "choice", expr: "coalesce(nullif(m.category, ''), '—')", group: "Medicine" },
      { key: "supplier", label: "Supplier", kind: "text", expr: "sp.name", id: "sp.id", link: "'/purchases/vendors/' || sp.id", group: "Purchase order" },
      { key: "code", label: "Purchase order no.", kind: "text", expr: "coalesce(pu.code, '')", group: "Purchase order" },
      { key: "ordered", label: "Ordered on", kind: "date", expr: "pu.ordered_on", group: "Purchase order" },
      { key: "received", label: "Received on", kind: "date", expr: MANILA("pu.received_at"), group: "Purchase order" },
      { key: "state", label: "Where it stands", kind: "choice", expr: "pu.state", group: "Purchase order" },
      { key: "warehouse", label: "Warehouse", kind: "choice", expr: "w.name", group: "Purchase order" },
      { key: "qty", label: "Pieces ordered", kind: "number", expr: "pl.qty::bigint", sum: true, group: "Line" },
      { key: "receivedQty", label: "Pieces received", kind: "number", expr: "coalesce(pl.received_qty, 0)::bigint", sum: true, group: "Line" },
      { key: "goods", label: "Goods, in pesos", kind: "money", expr: "pl.goods::bigint", sum: true, group: "Line" },
      { key: "landed", label: "Landed cost a piece", kind: "money", expr: "pl.landed_unit::bigint", group: "Line" },
      { key: "batch", label: "Batch no.", kind: "text", expr: "coalesce(b.batch_no, '—')", id: "b.id", link: "'/inventory/trace?batch=' || b.batch_no", group: "Batch" },
      { key: "expires", label: "Expiry", kind: "date", expr: "b.expires_on", group: "Batch" },
    ],
    dates: ["ordered", "received"],
    link: "'/purchases/orders/' || pu.id",
    columns: ["medicine", "supplier", "code", "ordered", "qty", "receivedQty", "goods"],
    sort: { key: "ordered", dir: "desc" },
    range: "year",
  },
  {
    key: "people",
    label: "People",
    about: "Everyone on HR's records: seat, team, position, department, joined, left, why",
    rows: "People",
    roles: HR_ROLES,
    from: `employee e join person p on p.id = e.person_id
      left join lateral (select s.title, u.name as unit from seat_holder h join seat s on s.id = h.seat_id join org_unit u on u.id = s.unit_id
        where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= ${TODAY} and (h.ends_on is null or h.ends_on >= ${TODAY})
        order by h.starts_on desc limit 1) cs on true`,
    fields: [
      { key: "person", label: "Person", kind: "text", expr: "p.name", id: "p.id", link: "'/hr/people/' || p.id", group: "Person" },
      { key: "code", label: "Employee no.", kind: "text", expr: "coalesce(e.employee_code, '')", group: "Person" },
      { key: "company", label: "Company", kind: "choice", expr: "e.company", group: "Person", words: { "2mg": "2MG Incorporated", gpi: "Getmeds Philippines Inc." } },
      { key: "status", label: "Working or left", kind: "choice", expr: "e.status", group: "Person", words: { active: "Working", left: "Has left" } },
      { key: "classification", label: "Kind of work", kind: "choice", expr: "e.classification", group: "Person" },
      { key: "position", label: "Position", kind: "text", expr: "coalesce(nullif(e.position, ''), '—')", group: "Person" },
      { key: "department", label: "Department", kind: "choice", expr: "coalesce(nullif(e.department, ''), '—')", group: "Person" },
      { key: "role", label: "Screens", kind: "choice", expr: "p.role", group: "Person", words: ROLE_LABEL },
      { key: "seat", label: "Seat now", kind: "text", expr: "coalesce(cs.title, 'No seat')", group: "Seat" },
      { key: "team", label: "Team now", kind: "text", expr: "coalesce(cs.unit, '—')", group: "Seat" },
      { key: "hired", label: "Joined on", kind: "date", expr: "e.hire_date", group: "Dates" },
      { key: "regular", label: "Regular from", kind: "date", expr: "e.regularized_on", group: "Dates" },
      { key: "left", label: "Left on", kind: "date", expr: "e.left_on", group: "Dates" },
      { key: "leftReason", label: "Why they left", kind: "text", expr: "coalesce(e.left_reason, '')", group: "Dates" },
      { key: "lastSignIn", label: "Last signed in", kind: "date", expr: MANILA("p.last_sign_in_at"), group: "Dates" },
    ],
    dates: ["hired", "left", "lastSignIn"],
    link: "'/hr/people/' || p.id",
    columns: ["person", "position", "department", "seat", "team", "hired", "status"],
    sort: { key: "person", dir: "asc" },
    range: "all",
    filters: [{ field: "status", op: "in", value: ["active"] }],
  },
  {
    key: "attendance",
    label: "Attendance",
    about: "Every working day of every person: time in, time out, hours, how the day was started",
    rows: "Days",
    roles: HR_ROLES,
    from: "attendance at join person p on p.id = at.person_id left join employee e on e.person_id = p.id",
    fields: [
      { key: "day", label: "Day", kind: "date", expr: "at.day", group: "Day" },
      { key: "person", label: "Person", kind: "text", expr: "p.name", id: "p.id", link: "'/hr/people/' || p.id", group: "Person" },
      { key: "department", label: "Department", kind: "choice", expr: "coalesce(nullif(e.department, ''), '—')", group: "Person" },
      { key: "position", label: "Position", kind: "text", expr: "coalesce(nullif(e.position, ''), '—')", group: "Person" },
      { key: "timeIn", label: "Time in", kind: "text", expr: "to_char(at.time_in at time zone 'Asia/Manila', 'HH24:MI')", group: "Day" },
      { key: "timeOut", label: "Time out", kind: "text", expr: "coalesce(to_char(at.time_out at time zone 'Asia/Manila', 'HH24:MI'), '—')", group: "Day" },
      { key: "hours", label: "Hours", kind: "number", expr: "round((extract(epoch from (coalesce(at.time_out, at.last_seen) - at.time_in)) / 3600)::numeric, 1)", sum: true, group: "Day" },
      { key: "noOut", label: "Never pressed the day's end", kind: "yesno", expr: "(at.time_out is null)", group: "Day" },
      { key: "how", label: "How the day started", kind: "choice", expr: "at.in_source", group: "Day", words: { sign_in: "Signed in", button: "Pressed Start my day", field: "Field day start", hr: "Put right by HR" } },
      { key: "place", label: "Where", kind: "text", expr: "coalesce(nullif(at.in_place, ''), '—')", group: "Day" },
    ],
    dates: ["day"],
    link: "'/hr/people/' || p.id",
    columns: ["day", "person", "department", "timeIn", "timeOut", "hours"],
    sort: { key: "day", dir: "desc" },
    range: "month",
  },
];

// ---------------------------------------------------------------- the days

export const RANGES: { key: string; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "last_week", label: "Last week" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "quarter", label: "This quarter" },
  { key: "last_quarter", label: "Last quarter" },
  { key: "year", label: "This year" },
  { key: "last_year", label: "Last year" },
  { key: "last30", label: "Last 30 days" },
  { key: "last90", label: "Last 90 days" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Pick the days" },
];
const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const lastOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");

/** The first and last day a range means today; null for all time. */
export function daysOf(range: string, asked: { from?: string | null; to?: string | null }, today = todayManila()): { from: string; to: string } | null {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const quarter = Math.floor((m - 1) / 3);
  switch (range) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "week":
      return { from: addDays(today, -weekday), to: today };
    case "last_week":
      return { from: addDays(today, -weekday - 7), to: addDays(today, -weekday - 1) };
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "last_month": {
      const end = lastOf(y, m - 1);
      return { from: `${end.slice(0, 7)}-01`, to: end };
    }
    case "quarter":
      return { from: `${y}-${pad(quarter * 3 + 1)}-01`, to: today };
    case "last_quarter": {
      const end = lastOf(y, quarter * 3);
      const start = new Date(Date.UTC(y, quarter * 3 - 3, 1)).toISOString().slice(0, 10);
      return { from: start, to: end };
    }
    case "year":
      return { from: `${y}-01-01`, to: today };
    case "last_year":
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "last90":
      return { from: addDays(today, -89), to: today };
    case "custom": {
      const to = isDay(asked.to) ? asked.to : today;
      const from = isDay(asked.from) ? asked.from : `${to.slice(0, 7)}-01`;
      if (from > to) throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
      return { from, to };
    }
    default:
      return null;
  }
}

/** The days to compare with: as many days right before, or the same days a year before. */
export function daysBefore(days: { from: string; to: string }, compare: "period" | "year"): { from: string; to: string } {
  if (compare === "year") {
    const back = (day: string) => {
      const year = Number(day.slice(0, 4)) - 1;
      const rest = day.slice(4);
      // 29 Feb has no day a year before: the 28th.
      return isDay(`${year}${rest}`) && new Date(`${year}${rest}T00:00:00Z`).toISOString().slice(0, 10) === `${year}${rest}` ? `${year}${rest}` : `${year}-02-28`;
    };
    return { from: back(days.from), to: back(days.to) };
  }
  const length = Math.round((Date.parse(`${days.to}T00:00:00Z`) - Date.parse(`${days.from}T00:00:00Z`)) / 86_400_000) + 1;
  return { from: addDays(days.from, -length), to: addDays(days.from, -1) };
}

// ---------------------------------------------------------------- what can be asked

const OPS: Record<FieldKind, ReportOp[]> = {
  text: [
    { key: "contains", label: "contains", needs: 1 },
    { key: "not_contains", label: "doesn't contain", needs: 1 },
    { key: "is", label: "is", needs: 1 },
    { key: "is_not", label: "is not", needs: 1 },
    { key: "starts", label: "starts with", needs: 1 },
    { key: "ends", label: "ends with", needs: 1 },
    { key: "empty", label: "is empty", needs: 0 },
    { key: "not_empty", label: "is not empty", needs: 0 },
  ],
  choice: [
    { key: "in", label: "is any of", needs: "list" },
    { key: "not_in", label: "is none of", needs: "list" },
  ],
  money: [
    { key: "gte", label: "is at least", needs: 1 },
    { key: "lte", label: "is at most", needs: 1 },
    { key: "gt", label: "is more than", needs: 1 },
    { key: "lt", label: "is less than", needs: 1 },
    { key: "eq", label: "is exactly", needs: 1 },
    { key: "ne", label: "is not", needs: 1 },
    { key: "between", label: "is between", needs: 2 },
  ],
  number: [
    { key: "gte", label: "is at least", needs: 1 },
    { key: "lte", label: "is at most", needs: 1 },
    { key: "gt", label: "is more than", needs: 1 },
    { key: "lt", label: "is less than", needs: 1 },
    { key: "eq", label: "is exactly", needs: 1 },
    { key: "ne", label: "is not", needs: 1 },
    { key: "between", label: "is between", needs: 2 },
  ],
  date: [
    { key: "on", label: "is on", needs: 1 },
    { key: "before", label: "is before", needs: 1 },
    { key: "after", label: "is after", needs: 1 },
    { key: "between", label: "is between", needs: 2 },
    { key: "empty", label: "is empty", needs: 0 },
    { key: "not_empty", label: "is not empty", needs: 0 },
  ],
  yesno: [
    { key: "yes", label: "is Yes", needs: 0 },
    { key: "no", label: "is No", needs: 0 },
  ],
};
const BUCKETS = [
  { key: "day", label: "by day" },
  { key: "week", label: "by week" },
  { key: "month", label: "by month" },
  { key: "year", label: "by year" },
];

const pretty = (value: string) => {
  const words = value.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "—";
};
const said = (field: Field, value: string) => field.words?.[value] ?? pretty(value);
const sourceOf = (me: Me, key: unknown): Source => {
  const found = SOURCES.find((one) => one.key === key);
  if (!found) throw new Refusal(400, "invalid", "Pick what to report on.", "source");
  allow(me, found.roles, `report on ${found.label.toLowerCase()}`);
  return found;
};
// Inventory reads who a batch reached (a recall), but a customer's page isn't theirs: no dead link.
const mayLink = (me: Me, field: Field) =>
  Boolean(field.link) &&
  (!field.linkRoles || field.linkRoles.includes(me.role)) &&
  !(me.role === "inventory" && field.link?.startsWith("'/customers/'"));


/** Everything the report maker's screen offers this person. */
export function reportCatalog(me: Me): ReportCatalog {
  mayReport(me);
  return {
    sources: SOURCES.filter((one) => one.roles.includes(me.role)).map((one) => ({
      key: one.key,
      label: one.label,
      about: one.about,
      rows: one.rows,
      dates: one.dates,
      range: one.range,
      columns: one.columns,
      filters: one.filters ?? [],
      sort: one.sort,
      fields: one.fields.map((field) => ({ key: field.key, label: field.label, kind: field.kind, group: field.group ?? one.label, sum: Boolean(field.sum) })),
    })),
    ranges: RANGES,
    ops: OPS,
    buckets: BUCKETS,
    roles: [
      { key: "ceo", label: "CEO" },
      { key: "admin", label: "Admin" },
      { key: "management", label: "Management" },
      { key: "finance", label: "Finance" },
    ],
  };
}

/** A choice field's values as they are in the data now, most used first. */
export async function reportChoices(db: Database, me: Me, asked: { source?: string; field?: string }): Promise<{ value: string; label: string; count: number }[]> {
  mayReport(me);
  const source = sourceOf(me, asked.source);
  const field = source.fields.find((one) => one.key === asked.field);
  if (!field || field.kind !== "choice") throw new Refusal(400, "invalid", "That field has no list of values.", "field");
  const found = await rows<{ value: string | null; count: number }>(
    db,
    sql.raw(`select (${field.expr})::text as value, count(*)::int as count from ${fromOf(source, [field])} group by 1 order by 2 desc, 1 limit 300`),
  );
  return found.filter((one) => one.value !== null).map((one) => ({ value: String(one.value), label: said(field, String(one.value)), count: one.count }));
}

// ---------------------------------------------------------------- look it up

/** Look it up (PLAN 46, Aryan, 9 Dec: "I type a medicine's name, or a person's"): what was typed,
 *  found among the medicines, batches, customers, people and suppliers this desk may report on.
 *  Each comes with its own number, so the report reads that record and never a look-alike name. */
export async function reportFind(db: Database, me: Me, typed: string | undefined): Promise<ReportFindHit[]> {
  mayReport(me);
  const text = String(typed ?? "").trim().slice(0, 80);
  if (text.length < 2) return [];
  const can = (key: string) => SOURCES.some((one) => one.key === key && mayReportOn(me, one));
  const hit = `%${like(text)}%`;
  const out: ReportFindHit[] = [];
  const add = (kind: ReportFindHit["kind"], found: { id: number; label: string; sub: string | null }[]) =>
    out.push(...found.map((one) => ({ kind, id: Number(one.id), label: one.label, sub: one.sub ?? "" })));
  if (can("lines") || can("shelf")) {
    add("medicine", await rows(db, sql`select m.id, m.name || coalesce(' ' || m.strength, '') as label,
        concat_ws(' · ', nullif(m.generic, ''), nullif(m.category, ''), case when not m.active then 'not in use' end) as sub
      from medicine m where m.name ilike ${hit} or m.generic ilike ${hit} or m.brand ilike ${hit} or m.code ilike ${hit}
      order by m.active desc, (m.name ilike ${`${like(text)}%`}) desc, lower(m.name) limit 8`));
  }
  if (can("shelf")) {
    add("batch", await rows(db, sql`select b.id, b.batch_no as label,
        concat_ws(' · ', m.name || coalesce(' ' || m.strength, ''), 'expires ' || to_char(b.expires_on, 'DD Mon YYYY')) as sub
      from batch b join medicine m on m.id = b.medicine_id where b.batch_no ilike ${hit} order by b.expires_on desc limit 6`));
  }
  if (can("lines") || can("soldBatches")) {
    add("customer", await rows(db, sql`select c.id, c.name as label, concat_ws(' · ', initcap(replace(c.kind, '_', ' ')), nullif(trim(c.city), '')) as sub
      from customer c where (c.name ilike ${hit} or c.code ilike ${hit}) and c.kind <> 'doctor'
      order by c.active desc, (c.name ilike ${`${like(text)}%`}) desc, lower(c.name) limit 8`));
    // A doctor is known by the PRC number (never by a guessed name): the orders the doctor is on.
    add("doctor", await rows(db, sql`select c.id, c.name as label, concat_ws(' · ', 'PRC ' || nullif(regexp_replace(trim(c.licence_no), '^prc[-[:space:].:]*', '', 'i'), ''), nullif(trim(c.city), '')) as sub
      from customer c where c.kind = 'doctor' and (c.name ilike ${hit} or c.code ilike ${hit} or c.licence_no ilike ${hit})
      order by c.active desc, (c.name ilike ${`${like(text)}%`}) desc, lower(c.name) limit 6`));
    // A town, as the customers' addresses write it: everything sold to customers there.
    add("town", await rows(db, sql`select (row_number() over (order by count(*) desc))::int as id, trim(c.city) as label, count(*)::int || case when count(*) = 1 then ' customer' else ' customers' end as sub
      from customer c where trim(c.city) ilike ${hit} group by trim(c.city) order by count(*) desc limit 5`));
  }
  if (can("lines") || can("people")) {
    add("person", await rows(db, sql`select p.id, p.name as label, concat_ws(' · ', nullif(p.title, ''), case when not p.active then 'has left' end) as sub
      from person p where p.name ilike ${hit} and p.role <> 'admin'
      order by p.active desc, (p.name ilike ${`${like(text)}%`}) desc, lower(p.name) limit 8`));
  }
  if (can("bought")) {
    add("supplier", await rows(db, sql`select sp.id, sp.name as label, coalesce(sp.country, '') as sub from supplier sp where sp.name ilike ${hit} order by lower(sp.name) limit 5`));
  }
  return out;
}

// ---------------------------------------------------------------- running a report

const fromOf = (source: Source, used: Field[]) => {
  const needed = [...new Set(used.map((field) => field.needs).filter((name): name is string => Boolean(name)))];
  return [source.from, ...needed.map((name) => source.joins?.[name] ?? "")].join(" ");
};
const raw = (text: string) => sql.raw(text);
const and = (parts: SQL[], word: "and" | "or" = "and") => (parts.length ? sql.join(parts.map((part) => sql`(${part})`), raw(` ${word} `)) : raw("true"));
const centavos = (value: unknown, what: string) => {
  const amount = Number(String(value ?? "").replace(/[₱,\s]/g, ""));
  if (!Number.isFinite(amount)) throw new Refusal(400, "invalid", `${what}: write an amount.`, "filters");
  return Math.round(amount * 100);
};
const whole = (value: unknown, what: string) => {
  const amount = Number(String(value ?? "").replace(/[,\s]/g, ""));
  if (!Number.isFinite(amount)) throw new Refusal(400, "invalid", `${what}: write a number.`, "filters");
  return amount;
};
const like = (text: string) => text.replace(/[\\%_]/g, (hit) => `\\${hit}`);

function filterSql(source: Source, filter: Filter): { where: SQL; field: Field } {
  const field = source.fields.find((one) => one.key === filter.field);
  if (!field) throw new Refusal(400, "invalid", "A filter names a field this report doesn't have.", "filters");
  const expr = raw(`(${field.expr})`);
  const what = field.label;
  // The exact record, by its own number (a grouped row's list: never by name).
  if (filter.op === "id") {
    if (!field.id) throw new Refusal(400, "invalid", `${what} has no record of its own.`, "filters");
    const id = Number(filter.value);
    return { field, where: filter.value === null || filter.value === "" ? sql`${raw(field.id)} is null` : sql`${raw(field.id)} = ${Number.isFinite(id) ? id : -1}` };
  }
  const op = OPS[field.kind].find((one) => one.key === filter.op);
  if (!op) throw new Refusal(400, "invalid", `${what}: pick how to compare.`, "filters");
  const text = typeof filter.value === "string" ? filter.value.trim() : "";
  if (op.needs === 1 || op.needs === 2) {
    if (!text) throw new Refusal(400, "invalid", `${what}: write what to compare with.`, "filters");
    if (op.needs === 2 && !String(filter.value2 ?? "").trim()) throw new Refusal(400, "invalid", `${what}: write both ends.`, "filters");
  }
  switch (field.kind) {
    case "text":
      switch (filter.op) {
        case "contains":
          return { field, where: sql`${expr}::text ilike ${`%${like(text)}%`}` };
        case "not_contains":
          return { field, where: sql`${expr}::text not ilike ${`%${like(text)}%`}` };
        case "is":
          return { field, where: sql`lower(${expr}::text) = lower(${text})` };
        case "is_not":
          return { field, where: sql`lower(${expr}::text) <> lower(${text})` };
        case "starts":
          return { field, where: sql`${expr}::text ilike ${`${like(text)}%`}` };
        case "ends":
          return { field, where: sql`${expr}::text ilike ${`%${like(text)}`}` };
        case "empty":
          return { field, where: sql`coalesce(nullif(trim(${expr}::text), ''), '—') = '—'` };
        default:
          return { field, where: sql`coalesce(nullif(trim(${expr}::text), ''), '—') <> '—'` };
      }
    case "choice": {
      const list = (Array.isArray(filter.value) ? filter.value : String(filter.value ?? "").split(",")).map((one) => String(one).trim()).filter(Boolean);
      if (!list.length) throw new Refusal(400, "invalid", `${what}: tick at least one.`, "filters");
      const values = sql.join(list.map((one) => sql`${one}`), raw(", "));
      return { field, where: filter.op === "in" ? sql`${expr}::text in (${values})` : sql`${expr}::text not in (${values})` };
    }
    case "money":
    case "number": {
      const read = field.kind === "money" ? centavos : whole;
      const a = read(filter.value, what);
      const sign = { gte: ">=", lte: "<=", gt: ">", lt: "<", eq: "=", ne: "<>" }[filter.op];
      if (filter.op === "between") return { field, where: sql`${expr} between ${a} and ${read(filter.value2, what)}` };
      return { field, where: sql`${expr} ${raw(sign as string)} ${a}` };
    }
    case "date": {
      if (op.needs !== 0 && !isDay(text)) throw new Refusal(400, "invalid", `${what}: pick a day.`, "filters");
      switch (filter.op) {
        case "on":
          return { field, where: sql`${expr} = ${text}::date` };
        case "before":
          return { field, where: sql`${expr} < ${text}::date` };
        case "after":
          return { field, where: sql`${expr} > ${text}::date` };
        case "between":
          if (!isDay(filter.value2)) throw new Refusal(400, "invalid", `${what}: pick both days.`, "filters");
          return { field, where: sql`${expr} between ${text}::date and ${filter.value2}::date` };
        case "empty":
          return { field, where: sql`${expr} is null` };
        default:
          return { field, where: sql`${expr} is not null` };
      }
    }
    default:
      return { field, where: filter.op === "yes" ? sql`${expr}` : sql`not ${expr}` };
  }
}

/** A group-by entry: a field, and for a date how it is cut ("ordered@month"). */
function groupOf(source: Source, entry: string) {
  const [key, bucket] = entry.split("@");
  const field = source.fields.find((one) => one.key === key);
  if (!field || field.kind === "money" || field.kind === "number") throw new Refusal(400, "invalid", "That can't be grouped by.", "groupBy");
  if (field.kind !== "date") return { entry: field.key, field, bucket: null, expr: field.kind === "yesno" ? `case when (${field.expr}) then 'Yes' else 'No' end` : `(${field.expr})::text` };
  const cut = BUCKETS.find((one) => one.key === bucket)?.key ?? "month";
  const expr =
    cut === "day"
      ? `to_char(${field.expr}, 'YYYY-MM-DD')`
      : cut === "week"
        ? `to_char(date_trunc('week', ${field.expr}), 'YYYY-MM-DD')`
        : cut === "year"
          ? `to_char(${field.expr}, 'YYYY')`
          : `to_char(${field.expr}, 'YYYY-MM')`;
  return { entry: `${field.key}@${cut}`, field, bucket: cut, expr };
}
/** The days a date group's value stands for, to open the list behind it. */
function bucketDays(bucket: string, value: string): { from: string; to: string } {
  if (bucket === "day") return { from: value, to: value };
  if (bucket === "week") return { from: value, to: addDays(value, 6) };
  if (bucket === "year") return { from: `${value}-01-01`, to: `${value}-12-31` };
  return { from: `${value}-01`, to: lastOf(Number(value.slice(0, 4)), Number(value.slice(5, 7))) };
}


const SCREEN_ROWS = 1000;
const FILE_ROWS = 50_000;

/** A report, run. */
export async function runReport(db: Database, me: Me, input: unknown, limit = SCREEN_ROWS): Promise<ReportResult> {
  mayReport(me);
  const given = (input && typeof input === "object" ? input : {}) as ReportAsk;
  const source = sourceOf(me, given.source);
  const fieldOf = (key: string) => source.fields.find((one) => one.key === key);

  const columns = (Array.isArray(given.columns) && given.columns.length ? given.columns : source.columns).filter((key, at, all) => fieldOf(key) && all.indexOf(key) === at).slice(0, 30);
  if (!columns.length) throw new Refusal(400, "invalid", "Pick at least one column.", "columns");
  const groups = (Array.isArray(given.groupBy) ? given.groupBy : []).slice(0, 4).map((entry) => groupOf(source, String(entry)));
  const filters = (Array.isArray(given.filters) ? given.filters : (source.filters ?? [])).slice(0, 20);
  const match = given.match === "any" ? "any" : "all";

  // The days, by the date picked.
  const dateField = source.dates.length ? (fieldOf(source.dates.includes(String(given.dateField)) ? String(given.dateField) : (source.dates[0] as string)) as Field) : null;
  const range = RANGES.some((one) => one.key === given.range) ? (given.range as string) : source.range;
  const days = dateField ? daysOf(range, given) : null;
  const compare = days && (given.compare === "period" || given.compare === "year") ? given.compare : "none";
  const before = days && compare !== "none" ? daysBefore(days, compare) : null;

  const tested = filters.map((filter) => filterSql(source, filter));
  const filterWhere = tested.length ? and(tested.map((one) => one.where), match === "any" ? "or" : "and") : raw("true");
  const within = (span: { from: string; to: string } | null) =>
    span && dateField ? sql`${raw(`(${dateField.expr})`)} between ${span.from}::date and ${span.to}::date` : raw("true");

  const shown = columns.map((key) => fieldOf(key) as Field);
  const sums = shown.filter((field) => field.sum);
  const used = [...shown, ...groups.map((group) => group.field), ...tested.map((one) => one.field), ...(dateField ? [dateField] : [])];
  const from = raw(fromOf(source, used));
  const sumList = (extra = "") => sums.map((field, at) => `coalesce(sum(${field.expr}), 0)::float8 as s${at}${extra}`).join(", ");
  const totalsOf = async (span: { from: string; to: string } | null) => {
    const found = await rows<Record<string, number>>(db, sql`select count(*)::int as n${raw(sums.length ? `, ${sumList()}` : "")} from ${from} where ${within(span)} and (${filterWhere})`);
    const row = found[0] ?? { n: 0 };
    return { count: Number(row.n ?? 0), sums: Object.fromEntries(sums.map((field, at) => [field.key, Number(row[`s${at}`] ?? 0)])) as Record<string, number> };
  };

  const ask: ReportAsk = {
    source: source.key,
    range,
    ...(range === "custom" && days ? { from: days.from, to: days.to } : {}),
    dateField: dateField?.key ?? null,
    compare,
    columns,
    groupBy: groups.map((group) => group.entry),
    filters,
    match,
    sort: null,
  };
  const base = {
    source: source.key,
    sourceLabel: source.label,
    rowsLabel: source.rows,
    days,
    before,
    dateLabel: dateField?.label ?? null,
  };
  const now = await totalsOf(days);
  const then = before ? await totalsOf(before) : null;

  if (groups.length) {
    // Grouped: one row per group, a record's rows kept apart by its own number.
    const keys = groups.map((group, at) => `${group.expr} as g${at}${group.field.id ? `, ${group.field.id} as i${at}${mayLink(me, group.field) ? `, ${group.field.link} as l${at}` : ""}` : ""}`).join(", ");
    const by = groups.flatMap((group, at) => [`g${at}`, ...(group.field.id ? [`i${at}`, ...(mayLink(me, group.field) ? [`l${at}`] : [])] : [])]).join(", ");
    const outColumns: ReportColumn[] = [
      ...groups.map((group, at) => ({
        key: `g${at}`,
        label: group.bucket ? `${group.field.label}, ${BUCKETS.find((one) => one.key === group.bucket)?.label}` : group.field.label,
        // A day reads as a day ("10 Jul 2028"); a week, month or year as cut.
        kind: group.bucket === "day" ? ("date" as const) : ("text" as const),
      })),
      { key: "n", label: source.rows, kind: "number", total: true },
      ...sums.flatMap((field, at): ReportColumn[] => [
        { key: `s${at}`, label: field.label, kind: field.kind, total: true },
        ...(before ? ([{ key: `b${at}`, label: "Before", kind: field.kind, total: true }, { key: `c${at}`, label: "Change", kind: "percent" }] as ReportColumn[]) : []),
      ]),
    ];
    const sortable = new Set(outColumns.map((column) => column.key));
    const sort = given.sort && sortable.has(given.sort.key) ? given.sort : groups[0]?.bucket ? { key: "g0", dir: "asc" as const } : { key: sums.length ? "s0" : "n", dir: "desc" as const };
    const select = (span: { from: string; to: string } | null) =>
      sql`select ${raw(keys)}, count(*)::int as n${raw(sums.length ? `, ${sumList()}` : "")} from ${from} where ${within(span)} and (${filterWhere}) group by ${raw(by)}`;
    const found = await rows<Record<string, string | number | null>>(db, sql`select * from (${select(days)}) x order by ${raw(sort.key)} ${raw(sort.dir === "asc" ? "asc" : "desc")} nulls last, g0 limit ${limit}`);
    const counted = await rows<{ n: number }>(db, sql`select count(*)::int as n from (${select(days)}) x`);
    // The same groups in the days before, matched by the record's number (else its words). A
    // date group has no "same group" before: only the totals compare.
    const beforeRows = before && !groups.some((group) => group.bucket) ? await rows<Record<string, string | number | null>>(db, select(before)) : [];
    const keyOf = (row: Record<string, string | number | null>) => groups.map((group, at) => String(group.field.id ? row[`i${at}`] : row[`g${at}`])).join("|");
    const earlier = new Map(beforeRows.map((row) => [keyOf(row), row]));
    const out: ReportRow[] = found.map((row) => {
      const was = earlier.get(keyOf(row));
      const made: ReportRow = { n: Number(row.n ?? 0) };
      const drill: Filter[] = [...filters];
      let span = days;
      const links: Record<string, string> = {};
      groups.forEach((group, at) => {
        const value = row[`g${at}`];
        made[`g${at}`] = value === null ? "—" : group.field.kind === "choice" ? said(group.field, String(value)) : String(value);
        if (group.field.id && row[`l${at}`]) links[`g${at}`] = String(row[`l${at}`]);
        if (group.bucket && value !== null) {
          // The list behind a month's row: the same report, that month's days only.
          const cut = bucketDays(group.bucket, String(value));
          if (dateField && group.field.key === dateField.key) span = { from: span && span.from > cut.from ? span.from : cut.from, to: span && span.to < cut.to ? span.to : cut.to };
          else drill.push({ field: group.field.key, op: "between", value: cut.from, value2: cut.to });
        } else if (group.field.id) drill.push({ field: group.field.key, op: "id", value: row[`i${at}`] === null ? null : String(row[`i${at}`]) });
        else if (group.field.kind === "yesno") drill.push({ field: group.field.key, op: value === "Yes" ? "yes" : "no" });
        else if (group.field.kind === "choice") drill.push({ field: group.field.key, op: "in", value: [String(value)] });
        else if (group.field.kind === "date") drill.push(value === null ? { field: group.field.key, op: "empty" } : { field: group.field.key, op: "on", value: String(value) });
        else drill.push({ field: group.field.key, op: "is", value: String(value ?? "") });
      });
      sums.forEach((_, at) => {
        const value = Number(row[`s${at}`] ?? 0);
        made[`s${at}`] = value;
        if (before) {
          const old = was ? Number(was[`s${at}`] ?? 0) : 0;
          made[`b${at}`] = beforeRows.length || !groups.some((group) => group.bucket) ? old : null;
          made[`c${at}`] = old > 0 ? Math.round(((value - old) / old) * 1000) / 10 : null;
        }
      });
      if (Object.keys(links).length) made._links = links;
      // "Any of" filters can't take one more "and": the list is asked for with all of them.
      made._drill = {
        ...ask,
        // The list behind a number shows each record in full: the usual columns and what was added up.
        columns: [...new Set([...source.columns, ...columns])].slice(0, 30),
        groupBy: [],
        compare: "none",
        filters: drill,
        match: "all",
        ...(span ? { range: "custom", from: span.from, to: span.to } : {}),
      };
      return made;
    });
    const totals: Record<string, number> = { n: now.count };
    const totalsBefore: Record<string, number> | null = then ? { n: then.count } : null;
    sums.forEach((field, at) => {
      totals[`s${at}`] = now.sums[field.key] ?? 0;
      if (then && totalsBefore) {
        totalsBefore[`s${at}`] = then.sums[field.key] ?? 0;
        totals[`b${at}`] = then.sums[field.key] ?? 0;
      }
    });
    // With "any of" filters, a group's list can't be narrowed by one more filter: no list behind it.
    if (match === "any" && filters.length > 1) for (const row of out) delete row._drill;
    return { ...base, grouped: true, columns: outColumns, rows: out, count: Number(counted[0]?.n ?? out.length), totals, totalsBefore, ask: { ...ask, sort } };
  }

  // Each record on its own row.
  const outColumns: ReportColumn[] = shown.map((field) => ({ key: field.key, label: field.label, kind: field.kind, total: Boolean(field.sum) }));
  const sort = given.sort && columns.includes(given.sort.key) ? given.sort : columns.includes(source.sort.key) ? source.sort : { key: columns[0] as string, dir: "asc" as const };
  const sortAt = columns.indexOf(sort.key);
  const select = shown
    .map((field, at) => {
      const value = field.kind === "date" ? `to_char(${field.expr}, 'YYYY-MM-DD')` : field.kind === "yesno" ? `case when (${field.expr}) then 'Yes' else 'No' end` : field.kind === "money" || field.kind === "number" ? `(${field.expr})::float8` : `(${field.expr})::text`;
      return `${value} as f${at}, (${field.expr}) as o${at}${mayLink(me, field) ? `, ${field.link} as l${at}` : ""}`;
    })
    .join(", ");
  const found = await rows<Record<string, string | number | null>>(
    db,
    sql`select ${raw(select)}, ${raw(source.link)} as link from ${from} where ${within(days)} and (${filterWhere})
      order by ${raw(`o${sortAt}`)} ${raw(sort.dir === "asc" ? "asc" : "desc")} nulls last, link limit ${limit}`,
  );
  const out: ReportRow[] = found.map((row) => {
    const made: ReportRow = { _link: row.link === null ? null : String(row.link) };
    const links: Record<string, string> = {};
    shown.forEach((field, at) => {
      const value = row[`f${at}`];
      made[field.key] = value === null ? null : field.kind === "choice" ? said(field, String(value)) : field.kind === "money" || field.kind === "number" ? Number(value) : String(value);
      if (row[`l${at}`]) links[field.key] = String(row[`l${at}`]);
    });
    if (Object.keys(links).length) made._links = links;
    return made;
  });
  return {
    ...base,
    grouped: false,
    columns: outColumns,
    rows: out,
    count: now.count,
    totals: now.sums,
    // The rows before too ("n"), so the tile of the count says its "before" as the money tiles do.
    totalsBefore: then ? { ...then.sums, n: then.count } : null,
    ask: { ...ask, sort },
  };
}

// ---------------------------------------------------------------- a file of it

const pesos = (value: unknown) => Math.round(Number(value ?? 0)) / 100;

/** The report as an Excel workbook or a CSV: every row, not only the screen's first ones. */
export async function reportFile(db: Database, me: Me, input: unknown, format: "xlsx" | "csv", name: string): Promise<{ body: Buffer | string; type: string; file: string }> {
  const result = await runReport(db, me, input, FILE_ROWS);
  const title = name.trim() || result.sourceLabel;
  const span = result.days ? `${result.days.from} to ${result.days.to}${result.dateLabel ? ` (${result.dateLabel.toLowerCase()})` : ""}` : "All time";
  const file = `${title}-${result.days ? `${result.days.from}-to-${result.days.to}` : "all-time"}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-");
  const value = (column: ReportColumn, row: ReportRow): string | number => {
    const cell = row[column.key];
    if (cell === null || cell === undefined) return "";
    return column.kind === "money" ? pesos(cell) : typeof cell === "number" ? cell : String(cell);
  };
  if (format === "csv") {
    const quote = (cell: string | number) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replaceAll('"', '""')}"` : String(cell));
    const lines = [result.columns.map((column) => quote(column.label)).join(","), ...result.rows.map((row) => result.columns.map((column) => quote(value(column, row))).join(","))];
    return { body: `﻿${lines.join("\n")}`, type: "text/csv; charset=utf-8", file: `${file}.csv` };
  }
  const head: Cell[] = result.columns.map((column) => ({ v: column.label, s: "head" }));
  const body: Cell[][] = result.rows.map((row) =>
    result.columns.map((column, at): Cell => {
      const cell = value(column, row);
      if (column.kind === "money") return { v: cell === "" ? null : Number(cell), s: "centavos" };
      if (column.kind === "number") return { v: cell === "" ? null : Number(cell), s: "int" };
      if (column.kind === "percent") return { v: cell === "" ? null : `${cell}%`, s: "text" };
      return { v: String(cell), s: at === 0 ? "name" : "text" };
    }),
  );
  const totals: Cell[] = result.columns.map((column, at): Cell => {
    if (at === 0) return { v: `Total · ${result.count.toLocaleString("en-PH")} ${result.rowsLabel.toLowerCase()}`, s: "totalName" };
    const total = result.totals[column.key];
    if (!column.total || total === undefined) return { v: null, s: "totalName" };
    return column.kind === "money" ? { v: pesos(total), s: "totalMoney" } : { v: total, s: "totalInt" };
  });
  const book = workbook([
    {
      name: "Report",
      rows: [[{ v: title, s: "title" }], [{ v: `${result.sourceLabel} · ${span}`, s: "text" }], [], head, ...body, totals],
      widths: result.columns.map((column) => (column.kind === "text" ? 28 : 16)),
    },
  ]);
  return { body: book, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", file: `${file}.xlsx` };
}

// ---------------------------------------------------------------- kept reports and stars


const savedRows = (db: Database, me: Me, id?: number) =>
  rows<{ id: number; name: string; about: string | null; ask: ReportAsk; share: SavedReport["share"]; roles: string[]; by_person: number; by: string; updated_at: string }>(
    db,
    sql`select r.id, r.name, r.about, r.ask, r.share, r.roles, r.by_person, p.name as by, r.updated_at
      from saved_report r join person p on p.id = r.by_person
      where r.active and (r.by_person = ${me.id} or r.share = 'everyone' or (r.share = 'roles' and ${me.role} = any(r.roles)))
        ${id ? sql`and r.id = ${id}` : sql``}
      order by lower(r.name), r.id`,
  );
const asSaved = (me: Me, row: Awaited<ReturnType<typeof savedRows>>[number]): SavedReport => ({
  id: Number(row.id),
  name: row.name,
  about: row.about,
  ask: row.ask,
  share: row.share,
  roles: row.roles ?? [],
  by: row.by,
  mine: Number(row.by_person) === me.id,
  canChange: Number(row.by_person) === me.id || me.role === "ceo",
  sourceLabel: SOURCES.find((one) => one.key === row.ask?.source)?.label ?? "Report",
  updatedAt: new Date(row.updated_at).toISOString(),
});

/** The kept reports this person opens: their own, and those shared with them (only ones on a
 *  source their desk may report on). */
export async function savedReports(db: Database, me: Me): Promise<SavedReport[]> {
  mayReport(me);
  const found = await savedRows(db, me);
  return found.filter((row) => SOURCES.find((one) => one.key === row.ask?.source)?.roles.includes(me.role)).map((row) => asSaved(me, row));
}
export async function savedReport(db: Database, me: Me, id: number): Promise<SavedReport> {
  mayReport(me);
  const found = (await savedRows(db, me, id))[0];
  // Shared or not, never a report over what this desk may not read (as the list has it).
  if (!found || !SOURCES.find((one) => one.key === found.ask?.source)?.roles.includes(me.role)) throw new Refusal(404, "not_found", "No such report, or it isn't shared with you.");
  return asSaved(me, found);
}

function savedInput(me: Me, input: unknown) {
  const given = (input && typeof input === "object" ? input : {}) as { name?: unknown; about?: unknown; ask?: unknown; share?: unknown; roles?: unknown };
  const name = String(given.name ?? "").trim();
  if (!name) throw new Refusal(400, "invalid", "Give the report a name.", "name");
  if (name.length > 80) throw new Refusal(400, "invalid", "The name is too long: 80 letters at most.", "name");
  const about = String(given.about ?? "").trim().slice(0, 2000) || null;
  const share = given.share === "roles" || given.share === "everyone" ? given.share : "me";
  const roles = share === "roles" ? (Array.isArray(given.roles) ? given.roles : []).map(String).filter((role) => (BUILDER_ROLES as string[]).includes(role)) : [];
  if (share === "roles" && !roles.length) throw new Refusal(400, "invalid", "Tick who to share it with.", "roles");
  const ask = (given.ask && typeof given.ask === "object" ? given.ask : {}) as ReportAsk;
  sourceOf(me, ask.source);
  return { name, about, share, roles, ask };
}

/** Keeps a report (a new one, or a changed one). It is run once first, so only a report that
 *  works is ever kept. */
export async function saveReport(db: Database, me: Me, input: unknown, id?: number): Promise<SavedReport> {
  mayReport(me);
  const given = savedInput(me, input);
  const ran = await runReport(db, me, given.ask, 1);
  const ask = JSON.stringify(ran.ask);
  const roles = sql`array[${given.roles.length ? sql.join(given.roles.map((role) => sql`${role}`), raw(", ")) : raw("")}]::text[]`;
  if (id) {
    const before = await savedReport(db, me, id);
    if (!before.canChange) throw new Refusal(403, "not_allowed", `Only ${before.by} or the CEO can change this report. Save it as your own instead.`);
    await db.execute(sql`update saved_report set name = ${given.name}, about = ${given.about}, ask = ${ask}::jsonb, share = ${given.share}, roles = ${roles}, updated_at = now() where id = ${id}`);
    return savedReport(db, me, id);
  }
  const made = await rows<{ id: number }>(
    db,
    sql`insert into saved_report (name, about, ask, share, roles, by_person) values (${given.name}, ${given.about}, ${ask}::jsonb, ${given.share}, ${roles}, ${me.id}) returning id`,
  );
  return savedReport(db, me, Number(made[0]?.id));
}

/** Takes a kept report off the lists (it is kept, not deleted), with its stars. */
export async function removeReport(db: Database, me: Me, id: number): Promise<{ ok: true }> {
  const before = await savedReport(db, me, id);
  if (!before.canChange) throw new Refusal(403, "not_allowed", `Only ${before.by} or the CEO can remove this report.`);
  await db.execute(sql`update saved_report set active = false, removed_by = ${me.id}, removed_at = now() where id = ${id}`);
  await db.execute(sql`delete from report_star where key = ${`saved:${id}`}`);
  return { ok: true };
}

/** The reports this person starred. */
export async function reportStars(db: Database, me: Me): Promise<string[]> {
  const found = await rows<{ key: string }>(db, sql`select key from report_star where person_id = ${me.id} order by at`);
  return found.map((one) => one.key);
}
export async function setReportStar(db: Database, me: Me, input: unknown): Promise<string[]> {
  const given = (input && typeof input === "object" ? input : {}) as { key?: unknown; on?: unknown };
  const key = String(given.key ?? "").trim();
  if (!/^(page|books|saved|ready):[\w\-/?=&.@:]{1,180}$/.test(key)) throw new Refusal(400, "invalid", "That isn't a report.", "key");
  if (given.on === false) await db.execute(sql`delete from report_star where person_id = ${me.id} and key = ${key}`);
  else await db.execute(sql`insert into report_star (person_id, key) values (${me.id}, ${key}) on conflict do nothing`);
  return reportStars(db, me);
}
