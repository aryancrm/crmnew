// One customer's whole story on one page (a hospital, a doctor, a buyer or a patient): who looks
// after them up the line, every order with its medicines and money, what they buy, every
// invoice and payment, their enquiries at the Online desk and what happened lately. The
// customer is found the usual way (customerDetail: the same "may this person see it" rule), and
// a patient is also known by their mobile number, so their enquiries on that number come along.

import { may } from "../http";
import { sql } from "drizzle-orm";
import { customerCalls } from "../calls/service";
import { type Database, rows } from "../db/index";
import { duesSql } from "../finance/dues";
import { invoiceState, METHOD_LABEL } from "../finance/rules";
import { medicineLabel, todayManila } from "../inventory/rules";
import { day, iso } from "../inventory/service";
import { caseProgress } from "../online/service";
import { isPapRep, LEAD_READ_ROLES } from "../online/rules";
import { STATUS_LABEL } from "../orders/rules";
import { inForce } from "../org/service";
import { pointsByPhone } from "../points/service";
import type { CustomerPage, Me, OrderStatus, PaymentMethod, PaymentTerms } from "../types";
import { refillOf } from "./reorders";
import { customerDetail } from "./service";

const LIMIT = 100;

export async function customerPage(db: Database, me: Me, id: number): Promise<CustomerPage> {
  // The access check: refuses a customer this person may not see.
  const detail = await customerDetail(db, me, id);
  const today = todayManila();
  const [base] = await rows<{ phoneKey: string | null; areaId: number | null; addedBy: number }>(
    db,
    sql`select phone_key as "phoneKey", area_id::int as "areaId", added_by::int as "addedBy" from customer where id = ${id}`,
  );
  const phone = base?.phoneKey ?? null;
  const readsCases = may(me, LEAD_READ_ROLES);
  const sameCases = sql`(l.customer_id = ${id} or ${phone ? sql`l.phone_key = ${phone}` : sql`false`})`;

  const [orders, counted, medicines, invoices, payments, cases, events, starter] =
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
      }>(
        db,
        sql`select o.id::int as id, o.code, o.status, o.total::int as total, ${iso("coalesce(o.submitted_at, o.created_at)")} as at,
          m.name as medrep, r.name as "raisedBy", o.payment_terms as terms, o.payment_days::int as days,
          -- Each line's medicine, its strength said once (medicineLabel, 29 Nov), the pieces and "free".
          (select json_agg(json_build_object('name', md.name, 'strength', md.strength, 'qty', i.qty, 'free', i.free) order by i.id)
             from order_item i join medicine md on md.id = i.medicine_id where i.order_id = o.id) as items,
          v.id::int as "invoiceId", v.code as "invoiceCode", v.status as "invoiceStatus", v.total::int as "invoiceTotal",
          v.paid::int as "invoicePaid", ${day("v.due_on")} as "dueOn", o.lead_id::int as "leadId"
        from sales_order o
        join person m on m.id = o.medrep_id
        join person r on r.id = o.raised_by
        left join invoice v on v.order_id = o.id and v.status <> 'cancelled'
        where o.customer_id = ${id} and o.status <> 'draft'
        order by o.created_at desc, o.id desc limit ${LIMIT}`,
      ),
      // Bought is what was billed: an order's invoice once it has one (returns credited come off
      // it), its own total before. Paid is what is settled on those bills, less what was given
      // back; it was the listed payments added up, which counted a cancelled order's money and a
      // credit twice and never took a refund off (23 Nov).
      rows<{ orders: number; bought: number; paid: number; firstAt: string | null; lastAt: string | null }>(
        db,
        sql`select count(*)::int as orders, coalesce(sum(coalesce(v.total, o.total)), 0)::float8 as bought,
          coalesce(sum(v.paid - v.refunded), 0)::float8 as paid,
          ${iso("min(o.created_at)")} as "firstAt", ${iso("max(o.created_at)")} as "lastAt"
        from sales_order o left join invoice v on v.order_id = o.id and v.status <> 'cancelled'
        where o.customer_id = ${id} and o.status not in ('draft', 'cancelled')`,
      ),
      rows<CustomerPage["medicines"][number]>(
        db,
        sql`select i.medicine_id::int as id, md.name, md.strength, md.unit,
          count(distinct o.id)::int as times, sum(i.qty)::int as qty,
          sum(i.qty) filter (where i.free)::int as "freeQty",
          sum(i.qty::bigint * i.unit_price)::float8 as amount, ${iso("max(o.created_at)")} as "lastAt",
          (array_agg(i.unit_price order by o.created_at desc) filter (where not i.free))[1]::int as "lastPrice"
        from order_item i
        join sales_order o on o.id = i.order_id
        join medicine md on md.id = i.medicine_id
        where o.customer_id = ${id} and o.status not in ('draft', 'cancelled')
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
      }>(
        db,
        sql`select v.id::int as id, v.code, v.order_id::int as "orderId", o.code as "orderCode",
          ${day("v.issued_on")} as "issuedOn", ${day("v.due_on")} as "dueOn", v.total::int as total, v.paid::int as paid,
          v.status, v.terms, (o.status = 'completed') as delivered
        from invoice v join sales_order o on o.id = v.order_id
        where v.customer_id = ${id}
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
      }>(
        db,
        sql`select p.id::int as id, p.amount::int as amount, p.method, p.reference, ${day("p.paid_on")} as "paidOn",
          v.id::int as "invoiceId", v.code as "invoiceCode", b.name as by
        from payment p join invoice v on v.id = p.invoice_id join person b on b.id = p.by_person
        where p.customer_id = ${id} and p.active
        order by p.paid_on desc, p.id desc limit ${LIMIT}`,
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
      rows<CustomerPage["events"][number]>(
        db,
        sql`select e.id::int as id, e.message, coalesce(p.name, 'System') as by, ${iso("e.at")} as at,
          o.id::int as "orderId", o.code as "orderCode"
        from order_event e
        join sales_order o on o.id = e.order_id
        left join person p on p.id = e.by_person
        where o.customer_id = ${id}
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
    const state = invoiceState(invoice, today);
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
  // Test): cash on delivery and advance pay are owed once delivered or checked (15 Nov), and a
  // guarantee letter's money is the agency's, not the patient's (26 Nov). Each invoice still shows
  // below with its own balance.
  const [dues] = await rows<{ owed: number; overdue: number }>(
    db,
    sql`select coalesce(sum(dd.balance) filter (where not dd.cod_waiting and not dd.gl_waiting), 0)::float8 as owed,
        coalesce(sum(dd.balance) filter (where not dd.on_delivery and dd.late > 0 and not dd.gl_waiting), 0)::float8 as overdue
      from ${duesSql(today)} dd where dd.customer_id = ${detail.customer.id}`,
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
  const [points, refill, calls, papCases, sentBy] = await Promise.all([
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
  ]);

  return {
    ...detail,
    line: line.map((person) => ({ name: person.name, title: person.title, role: person.role })),
    // A patient is never visited (29 Nov, the walk: "Visits: Marwin Dy" on a patient's page).
    sellers: { field: patient ? null : (sellers?.field ?? null), office: sellers?.office ?? null },
    totals: {
      orders: counted[0]?.orders ?? 0,
      bought: counted[0]?.bought ?? 0,
      owed,
      overdue,
      zohoOwed: zoho?.owed ?? 0,
      zohoOverdue: zoho?.overdue ?? 0,
      zohoDays: zoho?.days ?? 0,
      firstOrderAt: counted[0]?.firstAt ?? null,
      lastOrderAt: counted[0]?.lastAt ?? null,
      paid: counted[0]?.paid ?? 0,
    },
    orders: orders.map((order) => {
      const invoice =
        order.invoiceId && order.invoiceStatus
          ? invoiceState(
              {
                status: order.invoiceStatus,
                terms: order.terms,
                dueOn: order.dueOn ?? today,
                paid: order.invoicePaid ?? 0,
                total: order.invoiceTotal ?? 0,
                delivered: order.status === "completed",
              },
              today,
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
      };
    }),
    medicines: medicines.map((medicine) => ({ ...medicine, label: medicineLabel(medicine.name, medicine.strength) })),
    invoices: invoiceRows,
    payments: payments.map((payment) => ({
      ...payment,
      methodLabel: METHOD_LABEL[payment.method],
    })),
    cases,
    events,
    points: points ? { balance: points.balance } : null,
    refill,
    calls,
    papCases,
    sentBy: sentBy[0] ?? null,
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
