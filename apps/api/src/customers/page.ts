// One customer's whole story on one page (a hospital, a doctor, a buyer or a patient): who looks
// after them up the line, every order with its medicines and money, what they buy, every
// invoice and payment, their enquiries at the Online desk and what happened lately. The
// customer is found the usual way (customerDetail: the same "may this person see it" rule), and
// a patient is also known by their mobile number, so their enquiries on that number come along.

import { may } from "../http";
import { sql } from "drizzle-orm";
import { customerCalls } from "../calls/service";
import { type Database, rows } from "../db/index";
import { keptUsedOnSql } from "../finance/credit";
import { duesSql, glWaitingSql, letGoOf } from "../finance/dues";
import { completedLineNow, DEDUCTION_LABEL, invoiceState, METHOD_LABEL, partPaidWords } from "../finance/rules";
import { medicineLabel, todayManila } from "../inventory/rules";
import { day, iso } from "../inventory/service";
import { caseProgress } from "../online/service";
import { isPapRep, LEAD_READ_ROLES } from "../online/rules";
import { STATUS_LABEL } from "../orders/rules";
import { inForce } from "../org/service";
import { pointsByPhone } from "../points/service";
import { GL_SOURCES } from "../rx/doctors";
import type { CustomerPage, DeductionKind, InvoiceState, Me, OrderStatus, PaymentMethod, PaymentTerms } from "../types";
import { doctorMaster } from "./doctor";
import { refillOf } from "./reorders";
import { byCircle, customerDetail, historyCircle, letterWay, orderInCircle, seesCustomerMoney, wayWords } from "./service";

const LIMIT = 100;

/** A guarantee letter's order (alias `o`): its type, or a letter case's order (as dues.ts reads it).
 *  One way of paying among the others (Aryan, 29 Nov: "it is just one way"). */
const letterOrderSql = sql`(o.order_type = 'gl' or exists (select 1 from lead lg where lg.order_id = o.id and lg.road = 'gl'))`;
/** Its agency (alias `o`): its case's, else the order's source when that is an agency. */
const letterAgencyOfOrderSql = sql`coalesce((select lg.agency from lead lg where lg.order_id = o.id and lg.road = 'gl' order by lg.id desc limit 1),
  case when o.source in (${sql.join(
    GL_SOURCES.map((one) => sql`${one}`),
    sql`, `,
  )}) then o.source end)`;
/** An invoice (alias `v`, its order `o`) with no fixed day to pay by: a guarantee letter's the agency
 *  hasn't paid yet (dues.ts `gl_waiting`): the agency pays when it pays, so it is never late. */
const noDueDaySql = sql`(v.id is not null and v.status = 'open' and exists (select 1 from invoice i where i.id = v.id and ${glWaitingSql}))`;

/** An invoice's state on this page: invoiceState's, except a letter's the agency hasn't paid yet,
 *  which has no day to be late by (29 Nov): not paid yet, or a part paid with what is left (a part
 *  payment named one way everywhere, 29 Nov, R5). */
const stateOn = (state: InvoiceState, noDueDay: boolean, paid: number, total: number): InvoiceState =>
  noDueDay ? { word: paid > 0 && total > paid ? partPaidWords(total - paid) : "Not paid yet", tone: "info", overdueDays: 0 } : state;

export async function customerPage(db: Database, me: Me, id: number): Promise<CustomerPage> {
  // Only the seller's team's dealings with them (15 Dec): another team's orders, bills and payments
  // stay with that team. What they owe in all still shows, as a warning (Finance decides).
  const team = (order: ReturnType<typeof sql>) => orderInCircle(me, order);
  const teamInvoice = (invoice: ReturnType<typeof sql>) =>
    historyCircle(me) ? sql`exists (select 1 from sales_order ho where ho.id = ${invoice}.order_id and ${orderInCircle(me, sql`ho`)})` : sql`true`;
  // The access check: refuses a customer this person may not see.
  const detail = await customerDetail(db, me, id, true);
  const today = todayManila();
  const [base] = await rows<{ phoneKey: string | null; areaId: number | null; addedBy: number }>(
    db,
    sql`select phone_key as "phoneKey", area_id::int as "areaId", added_by::int as "addedBy" from customer where id = ${id}`,
  );
  const phone = base?.phoneKey ?? null;
  const readsCases = may(me, LEAD_READ_ROLES);
  const sameCases = sql`(l.customer_id = ${id} or ${phone ? sql`l.phone_key = ${phone}` : sql`false`})`;

  const [orders, counted, medicines, invoices, payments, refunds, cases, events, starter] =
    await Promise.all([
      rows<{
        id: number;
        code: string;
        status: OrderStatus;
        total: number;
        at: string;
        medrep: string;
        raisedBy: string;
        terms: PaymentTerms;
        days: number | null;
        medicines: string | null;
        invoiceId: number | null;
        invoiceCode: string | null;
        invoiceStatus: "open" | "paid" | "cancelled" | null;
        invoiceTotal: number | null;
        invoicePaid: number | null;
        dueOn: string | null;
        leadId: number | null;
        items: { name: string; strength: string | null; qty: number; free: boolean }[] | null;
        letter: boolean;
        agency: string | null;
        noDueDay: boolean;
        letGo: number;
      }>(
        db,
        sql`select o.id::int as id, o.code, o.status, o.total::bigint::float8 as total, ${iso("coalesce(o.submitted_at, o.created_at)")} as at,
          m.name as medrep, r.name as "raisedBy", o.payment_terms as terms, o.payment_days::int as days,
          -- Each line's medicine, its strength said once (medicineLabel, 29 Nov), the pieces and "free".
          (select json_agg(json_build_object('name', md.name, 'strength', md.strength, 'qty', i.qty, 'free', i.free) order by i.id)
             from order_item i join medicine md on md.id = i.medicine_id where i.order_id = o.id) as items,
          v.id::int as "invoiceId", v.code as "invoiceCode", v.status as "invoiceStatus", v.total::bigint::float8 as "invoiceTotal",
          v.paid::bigint::float8 as "invoicePaid", ${day("v.due_on")} as "dueOn", o.lead_id::int as "leadId",
          ${letterOrderSql} as letter, ${letterAgencyOfOrderSql} as agency, ${noDueDaySql} as "noDueDay",
          coalesce(${letGoOf(sql`v.id`)}, 0)::bigint::float8 as "letGo"
        from sales_order o
        join person m on m.id = o.medrep_id
        join person r on r.id = o.raised_by
        left join invoice v on v.order_id = o.id and v.status <> 'cancelled'
        where o.customer_id = ${id} and o.status <> 'draft' and ${team(sql`o`)}
        order by o.created_at desc, o.id desc limit ${LIMIT}`,
      ),
      // Bought is what was billed: an order's invoice once it has one (returns credited come off
      // it), its own total before. Paid is what is settled on those bills, less what was given
      // back; it was the listed payments added up, which counted a cancelled order's money and a
      // credit twice and never took a refund off (23 Nov).
      rows<{ orders: number; bought: number; paid: number; letGo: number; firstAt: string | null; lastAt: string | null }>(
        db,
        sql`select count(*)::int as orders, coalesce(sum(coalesce(v.total, o.total)), 0)::float8 as bought,
          coalesce(sum(v.paid - v.refunded), 0)::float8 as paid,
          -- Of it, a guarantee letter's rest the company let go: settled, not paid (29 Nov, R5: "Paid
          -- ₱215.59" where ₱15.59 was let go).
          (select coalesce(sum(lp.amount), 0) from payment lp join invoice lv on lv.id = lp.invoice_id
            join sales_order lo on lo.id = lv.order_id
            where lo.customer_id = ${id} and lo.status not in ('draft', 'cancelled') and lv.status <> 'cancelled' and ${team(sql`lo`)}
              and lp.active and lp.method = 'deduction' and lp.deduction_kind = 'gl_waived')::float8 as "letGo",
          ${iso("min(o.created_at)")} as "firstAt", ${iso("max(o.created_at)")} as "lastAt"
        from sales_order o left join invoice v on v.order_id = o.id and v.status <> 'cancelled'
        where o.customer_id = ${id} and o.status not in ('draft', 'cancelled') and ${team(sql`o`)}`,
      ),
      rows<CustomerPage["medicines"][number]>(
        db,
        sql`select i.medicine_id::int as id, md.name, md.strength, md.unit,
          count(distinct o.id)::int as times, sum(i.qty)::int as qty,
          sum(i.qty) filter (where i.free)::int as "freeQty",
          sum(i.amount)::float8 as amount, ${iso("max(o.created_at)")} as "lastAt",
          (array_agg(i.unit_price order by o.created_at desc) filter (where not i.free))[1]::float8 as "lastPrice"
        from order_item i
        join sales_order o on o.id = i.order_id
        join medicine md on md.id = i.medicine_id
        where o.customer_id = ${id} and o.status not in ('draft', 'cancelled') and ${team(sql`o`)}
        group by i.medicine_id, md.name, md.strength, md.unit
        order by max(o.created_at) desc limit ${LIMIT}`,
      ),
      rows<{
        id: number;
        code: string;
        orderId: number;
        orderCode: string;
        issuedOn: string;
        dueOn: string;
        total: number;
        paid: number;
        status: "open" | "paid" | "cancelled";
        terms: PaymentTerms;
        delivered: boolean;
        days: number | null;
        letter: boolean;
        agency: string | null;
        noDueDay: boolean;
        letGo: number;
      }>(
        db,
        sql`select v.id::int as id, v.code, v.order_id::int as "orderId", o.code as "orderCode",
          ${day("v.issued_on")} as "issuedOn", ${day("v.due_on")} as "dueOn", v.total::bigint::float8 as total, v.paid::bigint::float8 as paid,
          v.status, v.terms, (o.status = 'completed') as delivered, o.payment_days::int as days,
          ${letterOrderSql} as letter, ${letterAgencyOfOrderSql} as agency, ${noDueDaySql} as "noDueDay",
          ${letGoOf(sql`v.id`)}::bigint::float8 as "letGo"
        from invoice v join sales_order o on o.id = v.order_id
        where v.customer_id = ${id} and ${team(sql`o`)}
        order by v.issued_on desc, v.id desc limit ${LIMIT}`,
      ),
      rows<{
        id: number;
        amount: number;
        method: PaymentMethod;
        reference: string | null;
        paidOn: string;
        invoiceId: number;
        invoiceCode: string;
        by: string;
        deductionKind: DeductionKind | "retention" | null;
      }>(
        db,
        sql`select p.id::int as id, p.amount::bigint::float8 as amount, p.method, p.reference, ${day("p.paid_on")} as "paidOn",
          v.id::int as "invoiceId", v.code as "invoiceCode", b.name as by, p.deduction_kind as "deductionKind"
        from payment p join invoice v on v.id = p.invoice_id join person b on b.id = p.by_person
        where p.customer_id = ${id} and p.active and ${teamInvoice(sql`v`)}
        order by p.paid_on desc, p.id desc limit ${LIMIT}`,
      ),
      // What went back to them (29 Nov, R6: money given back showed only in Activity): given back as
      // money, or kept as their credit (no money out) with the invoices it was used on since.
      rows<{
        id: number;
        amount: number;
        method: PaymentMethod;
        reference: string | null;
        refundedOn: string;
        invoiceId: number;
        invoiceCode: string;
        by: string;
        usedOn: string | null;
      }>(
        db,
        sql`select r.id::int as id, r.amount::bigint::float8 as amount, r.method, r.reference, ${day("r.refunded_on")} as "refundedOn",
          v.id::int as "invoiceId", v.code as "invoiceCode", b.name as by, ${keptUsedOnSql} as "usedOn"
        from refund r join invoice v on v.id = r.invoice_id join person b on b.id = r.by_person
        where v.customer_id = ${id} and ${teamInvoice(sql`v`)}
        order by r.refunded_on desc, r.id desc limit ${LIMIT}`,
      ),
      readsCases
        ? rows<NonNullable<CustomerPage["cases"]>[number]>(
            db,
            sql`select l.id::int as id, l.code, l.state, ${iso("l.first_contact_at")} as at, l.request,
              o.code as "orderCode", a.name as owner
            from lead l
            left join sales_order o on o.id = l.order_id
            left join person a on a.id = l.assigned_to
            where ${sameCases}
            order by l.first_contact_at desc, l.id desc limit ${LIMIT}`,
          )
        : Promise.resolve(null),
      rows<CustomerPage["events"][number] & { letGo: number }>(
        db,
        sql`select e.id::int as id, e.message, coalesce(p.name, 'System') as by, ${iso("e.at")} as at,
          o.id::int as "orderId", o.code as "orderCode",
          (select coalesce(sum(lp.amount), 0) from payment lp join invoice lv on lv.id = lp.invoice_id
            where lv.order_id = o.id and lv.status <> 'cancelled' and lp.active and lp.method = 'deduction'
              and lp.deduction_kind = 'gl_waived')::bigint::float8 as "letGo"
        from order_event e
        join sales_order o on o.id = e.order_id
        left join person p on p.id = e.by_person
        where o.customer_id = ${id} and ${team(sql`o`)}
        order by e.at desc, e.id desc limit 40`,
      ),
      // Who looks after them first: whoever holds the seat of their area today, their HQ's person,
      // as the list's "Under" (28 Nov; nobody while that seat is empty). Only an area no seat holds
      // (or none) goes as before: the MedRep given their area, else whoever works their latest
      // enquiry, else the MedRep of their latest order, else whoever added them.
      rows<{ id: number | null }>(
        db,
        sql`select (case when exists (select 1 from seat s where s.area_id = ${base?.areaId ?? null} and s.active)
          then (select h.person_id from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)}
              join person hp on hp.id = h.person_id and hp.active
            where s.area_id = ${base?.areaId ?? null} and s.active order by h.starts_on desc, h.id desc limit 1)
          else coalesce(
            (select p.id from person p where p.area_id = ${base?.areaId ?? null} and p.role = 'medrep' and p.active order by p.name limit 1),
            (select l.assigned_to from lead l where ${sameCases} and l.assigned_to is not null order by l.first_contact_at desc limit 1),
            (select o.medrep_id from sales_order o where o.customer_id = ${id} and o.status <> 'draft' order by o.created_at desc limit 1),
            ${base?.addedBy ?? null}::bigint
          ) end)::int as id`,
      ),
    ]);

  // The line above them: the person, whom they report to, and so on (three people at most).
  const first = starter[0]?.id ?? null;
  const line = first
    ? await rows<{ id: number; name: string; title: string | null; role: string }>(
        db,
        sql`with recursive up as (
            select p.id, p.reports_to, 0 as depth from person p where p.id = ${first}
            union all
            select p.id, p.reports_to, up.depth + 1 from person p join up on p.id = up.reports_to where up.depth < 2
          )
          select p.id::int as id, p.name, p.title, p.role from up join person p on p.id = up.id
          where p.role not in ('admin') order by up.depth`,
      )
    : [];

  const invoiceRows = invoices.map((invoice) => {
    const state = stateOn(invoiceState(invoice, today), invoice.noDueDay, invoice.paid, invoice.total);
    return {
      id: invoice.id,
      code: invoice.code,
      orderId: invoice.orderId,
      orderCode: invoice.orderCode,
      issuedOn: invoice.issuedOn,
      dueOn: invoice.dueOn,
      total: invoice.total,
      paid: invoice.paid,
      balance: invoice.status === "cancelled" ? 0 : Math.max(0, invoice.total - invoice.paid),
      state,
      // Each row names its way, a guarantee letter one of them (29 Nov).
      way: wayWords(invoice.terms, invoice.days, invoice.letter ? letterWay(invoice.agency) : null),
      noDueDay: invoice.noDueDay,
      letGo: invoice.letGo,
    };
  });
  // What Zoho's invoices and opening balance still have them owing (their days late too).
  const [zoho] = await rows<{ owed: number; overdue: number; days: number }>(
    db,
    sql`select coalesce(sum(dd.balance), 0)::float8 as owed,
        coalesce(sum(dd.balance) filter (where dd.late > 0), 0)::float8 as overdue,
        coalesce(max(dd.late) filter (where dd.late > 0), 0)::int as days
      from ${duesSql(today)} dd where dd.customer_id = ${detail.customer.id} and dd.source <> 'crm'`,
  );
  // What they owe now, counted as the customer list, Collections and the Home count it (28 Nov, the
  // walk: this page alone counted a cash-on-delivery invoice not delivered yet, ₱35.10 on Dr. Walk
  // Test): cash on delivery and advance pay are owed once delivered or checked (15 Nov). A guarantee
  // letter's order is owed like any other, in the one figure, as Collections lists him (Aryan, 29
  // Nov: "it is just one way"), but never overdue on a fixed day while the agency hasn't paid (it
  // pays when it pays). Each invoice still shows below with its own balance and its way.
  const [dues] = await rows<{ owed: number; overdue: number; teamOverdue: number }>(
    db,
    sql`select coalesce(sum(dd.balance) filter (where not dd.cod_waiting), 0)::float8 as owed,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0 and not dd.gl_waiting), 0)::float8 as overdue,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0 and not dd.gl_waiting
          and exists (select 1 from sales_order tx where tx.id = dd.order_id and ${team(sql`tx`)})), 0)::float8 as "teamOverdue"
      from ${duesSql(today)} dd where dd.customer_id = ${detail.customer.id}`,
  );
  // Who has dealt with them, for those who see every team (the Admin, Management…): each seller,
  // their team lead, how many orders, and when last (15 Dec, the developer).
  const dealtWith = historyCircle(me)
    ? null
    : await rows<{ name: string; lead: string | null; orders: number; lastAt: string }>(
        db,
        sql`select p.name, l.name as lead, count(*) filter (where x.what = 'order')::int as orders,
            ${iso("max(x.at)")} as "lastAt"
          from (
            select o.medrep_id as pid, 'order' as what, coalesce(o.submitted_at, o.created_at) as at from sales_order o
              where o.customer_id = ${id} and o.status not in ('draft', 'cancelled')
            union all select q.raised_by, 'quotation', q.created_at from quotation q where q.customer_id = ${id}
            union all select v.person_id, 'visit', coalesce(v.done_at, v.day::timestamptz) from visit v where v.customer_id = ${id} and v.status = 'done'
            union all select ac.by_person, 'call', ac.at from account_call ac where ac.customer_id = ${id}
          ) x join person p on p.id = x.pid left join person l on l.id = p.reports_to
          group by p.id, p.name, l.name order by max(x.at) desc limit 30`,
      );
  const owed = dues?.owed ?? 0;
  const overdue = dues?.overdue ?? 0;
  // Both sellers (docs/PLAN.md 29): who visits (the field seller of their area, or of the B2B
  // account), and who calls and takes the orders (the office seller of their latest order, else of
  // the B2B account: its NBD until handed over, then its CRR).
  const b2bOwner = sql`(select case when ba.handed_over_at is null then ba.nbd_id else ba.crr_id end
    from b2b_account ba where ba.customer_id = ${id} and ba.dropped_at is null)`;
  const [sellers] = await rows<{ field: string | null; office: string | null }>(
    db,
    sql`select
        (select string_agg(p.name, ', ' order by p.name) from person p
          where p.role = 'medrep' and p.active and person_works(p.id) = 'field'
            and ((${base?.areaId ?? null}::bigint is not null and p.area_id = ${base?.areaId ?? null}) or p.id = ${b2bOwner})) as field,
        coalesce(
          (select p.name from sales_order o join person p on p.id = o.medrep_id
            where o.customer_id = ${id} and o.status not in ('draft', 'cancelled') and person_works(p.id) = 'office'
            order by o.created_at desc, o.id desc limit 1),
          (select p.name from person p where p.id = ${b2bOwner} and p.active and person_works(p.id) = 'office')) as office`,
  );
  const patient = detail.customer.kind === "patient";
  const [points, refill, calls, papCases, sentBy, doctor] = await Promise.all([
    patient ? pointsByPhone(db, phone) : null,
    refillOf(db, me, id),
    // The calls logged with them (29 Nov, the walk: "Log a call" saved one that showed nowhere here).
    customerCalls(db, me, id),
    patient ? papCasesOf(db, me, id, phone) : Promise.resolve([]),
    // The doctor who sent a patient (29 Nov): the one named on their latest order, else on their
    // latest guarantee-letter case.
    patient
      ? rows<{ id: number; name: string }>(
          db,
          sql`select d.id::int as id, d.name from customer d where d.id = coalesce(
              (select o.doctor_id from sales_order o where o.customer_id = ${id} and o.doctor_id is not null
                and o.status not in ('draft', 'cancelled') order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit 1),
              (select l.doctor_id from lead l where l.doctor_id is not null and (l.customer_id = ${id} or ${phone ? sql`l.phone_key = ${phone}` : sql`false`})
                order by l.first_contact_at desc, l.id desc limit 1))`,
        )
      : Promise.resolve([]),
    // A doctor's master (29 Nov): his buying both ways, the patients he sent beside what he bought
    // (decision 8), his letters and visits, as Headquarters counts them (customers/doctor.ts).
    detail.customer.kind === "doctor" ? doctorMaster(db, me, id, today) : Promise.resolve(null),
  ]);

  const page: CustomerPage = {
    ...detail,
    line: line.map((person) => ({ name: person.name, title: person.title, role: person.role })),
    dealtWith,
    // A patient is never visited (29 Nov, the walk: "Visits: Marwin Dy" on a patient's page).
    sellers: { field: patient ? null : (sellers?.field ?? null), office: sellers?.office ?? null },
    totals: {
      orders: counted[0]?.orders ?? 0,
      bought: counted[0]?.bought ?? 0,
      owed,
      overdue,
      teamOverdue: historyCircle(me) ? (dues?.teamOverdue ?? 0) : null,
      zohoOwed: zoho?.owed ?? 0,
      zohoOverdue: zoho?.overdue ?? 0,
      zohoDays: zoho?.days ?? 0,
      firstOrderAt: counted[0]?.firstAt ?? null,
      lastOrderAt: counted[0]?.lastAt ?? null,
      // Paid is what they paid: a letter's rest let go is said apart, never as paid (29 Nov, R5).
      paid: (counted[0]?.paid ?? 0) - (counted[0]?.letGo ?? 0),
      letGo: counted[0]?.letGo ?? 0,
    },
    orders: orders.map((order) => {
      const invoice =
        order.invoiceId && order.invoiceStatus
          ? stateOn(
              invoiceState(
                {
                  status: order.invoiceStatus,
                  terms: order.terms,
                  dueOn: order.dueOn ?? today,
                  paid: order.invoicePaid ?? 0,
                  total: order.invoiceTotal ?? 0,
                  delivered: order.status === "completed",
                  letGo: order.letGo,
                },
                today,
              ),
              order.noDueDay,
              order.invoicePaid ?? 0,
              order.invoiceTotal ?? 0,
            )
          : null;
      return {
        id: order.id,
        code: order.code,
        status: order.status,
        statusLabel: STATUS_LABEL[order.status],
        total: order.total,
        at: order.at,
        medrep: order.medrep,
        raisedBy: order.raisedBy,
        medicines: order.items?.length
          ? order.items.map((item) => `${medicineLabel(item.name, item.strength)} × ${item.qty}${item.free ? " (free)" : ""}`).join(", ")
          : null,
        leadId: order.leadId,
        invoice:
          order.invoiceId && order.invoiceCode && invoice
            ? {
                id: order.invoiceId,
                code: order.invoiceCode,
                balance: Math.max(0, (order.invoiceTotal ?? 0) - (order.invoicePaid ?? 0)),
                state: invoice,
              }
            : null,
        // How it is paid, a guarantee letter one way among the others (29 Nov).
        way: wayWords(order.terms, order.days, order.letter ? letterWay(order.agency) : null),
      };
    }),
    medicines: medicines.map((medicine) => ({ ...medicine, label: medicineLabel(medicine.name, medicine.strength) })),
    invoices: invoiceRows,
    // A guarantee letter's rest let go is the company's, not a deduction of theirs (29 Nov).
    payments: payments.map(({ deductionKind, ...payment }) => ({
      ...payment,
      methodLabel: payment.method === "deduction" && deductionKind === "gl_waived" ? DEDUCTION_LABEL.gl_waived : METHOD_LABEL[payment.method],
    })),
    // Each as it is: given back by bank, cash…, or kept as their credit (never "given back").
    refunds: refunds.map((refund) => ({
      ...refund,
      kept: refund.method === "credit",
      methodLabel: refund.method === "credit" ? "Kept as their credit" : METHOD_LABEL[refund.method],
    })),
    cases,
    // The completed line in today's words where a letter's rest was let go (29 Nov, R5).
    events: events.map(({ letGo, ...event }) => ({ ...event, message: completedLineNow(event.message, letGo) })),
    points: points ? { balance: points.balance } : null,
    refill,
    calls,
    papCases,
    sentBy: sentBy[0] ?? null,
    doctor,
  };
  if (seesCustomerMoney(me)) return page;
  // Dispatch delivers to the customer and so opens this page, but what the customer bought, paid
  // and owes is not Dispatch's to read (22 Dec 2026): the orders stay, the money goes.
  return {
    ...page,
    totals: { ...page.totals, bought: 0, owed: 0, overdue: 0, zohoOwed: 0, zohoOverdue: 0, zohoDays: 0, paid: 0, letGo: 0 },
    orders: page.orders.map((order) => ({ ...order, invoice: null })),
    // The price this customer was given is theirs and the sellers' (no special prices for Dispatch).
    medicines: page.medicines.map((medicine) => ({ ...medicine, lastPrice: null, amount: 0 })),
    invoices: [],
    payments: [],
    refunds: [],
  };
}

/** A patient's guarantee-letter cases at PAP (29 Nov, the walk: the patient's page showed only a
 *  file row "Online case · ENQ-00015", not the case, its step or the doctor who sent him): each
 *  with where it stands (the case page's own words), the agency, the doctor and its order. Read by
 *  whoever may open the case itself (the case page's rule: PAP, Management, the CEO, the Admin, the
 *  Online desk, and the seller who handed it over), so pressing one always opens it. */
async function papCasesOf(db: Database, me: Me, id: number, phone: string | null): Promise<NonNullable<CustomerPage["papCases"]>> {
  const everyOne = me.role === "admin" || may(me, LEAD_READ_ROLES) || isPapRep(me);
  const found = await rows<{
    id: number;
    code: string;
    state: string;
    agency: string | null;
    doctorId: number | null;
    doctor: string | null;
    orderId: number | null;
    orderCode: string | null;
    at: string;
    by: string | null;
    handedBy: string | null;
  }>(
    db,
    sql`select l.id::int as id, l.code, l.state, l.agency, l.doctor_id::int as "doctorId", d.name as doctor,
        o.id::int as "orderId", o.code as "orderCode", ${iso("l.first_contact_at")} as at, a.name as by, h.name as "handedBy"
      from lead l
      left join customer d on d.id = l.doctor_id
      left join sales_order o on o.id = l.order_id
      left join person a on a.id = l.assigned_to
      left join person h on h.id = l.origin_person_id
      where l.desk = 'pap' and (l.customer_id = ${id} or ${phone ? sql`l.phone_key = ${phone}` : sql`false`})
        and ${everyOne ? sql`true` : sql`l.origin_person_id = ${me.id}`}
      order by l.first_contact_at desc, l.id desc limit 10`,
  );
  return Promise.all(
    found.map(async (one) => {
      const progress = await caseProgress(db, one.id).catch(() => null);
      return { ...one, step: progress?.step?.label ?? null, next: progress?.next ?? null };
    }),
  );
}
