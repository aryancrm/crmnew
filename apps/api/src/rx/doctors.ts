// The orders that came through a doctor, one list for every screen that counts doctors (Aryan,
// 27 Nov: "doctors are of two kinds: Doctor dispense, the doctor buys from us and pays then or
// later; Doctor referral, the doctor tells the patient to buy from us. Build everything on it",
// PLAN 252 and 254). An order came through a doctor when a doctor bought it (the buyer is a doctor)
// or a doctor is named on it (the patient's prescription). This CRM's orders and Zoho's history.
// The doctor is the one named on the order, else the doctor who bought. A doctor is one record
// (doctorKey below, 29 Nov); only a name typed on a Zoho order, which has no record, is known by
// that name (Prescription sales, the Rx CHC's scorecard). Each order counts for its seat's holder
// on its day; an order from before the seat was filled, for its first holder after (as My KPIs
// counts sales).

import { type SQL, sql } from "drizzle-orm";
import { type Database, requestMemo, rows } from "../db/index";

/** The guarantee letters' agencies, as the order's Source says them. */
export const GL_SOURCES = ["DSWD", "PCSO", "Office of the President", "IAPF", "Malasakit"] as const;

/** doctorKey: a doctor's one key (29 Nov, Aryan's rule "a doctor is one record, his PRC number;
 *  never join two doctors by their name"; the walk found two "Dr. Mr2 Same Name", CUS-92112 and
 *  CUS-92113, counted as one). `cus:<customer id>` for a doctor on file (the one named on the order,
 *  else the doctor who bought); a name typed on a Zoho order, which has no record, stays known by
 *  that name as written (capitals and spaces aside). Every count of doctors reads it through
 *  doctorOrders: My prescriptions, Headquarters' lists and "Who wrote this month", Javed's Doctors
 *  card (team/health.ts) and My score's new doctors (doctorsByPerson below). */
export const doctorKey = (record: SQL, name: SQL): SQL =>
  sql`(case when ${record} is not null then 'cus:' || (${record})::bigint::text else lower(trim(${name})) end)`;

/** The doctor's record in a key made by doctorKey ("cus:92112" → 92112); null for a typed name. */
export const recordOfKey = (key: string): number | null => {
  const found = /^cus:(\d+)$/.exec(key.trim());
  return found ? Number(found[1]) : null;
};

/** countBothOrders: every order that counts for the customers `ids` names (a list of ids, or a
 *  subquery giving them), Aryan's "count both" rule (28 Nov): a doctor's referrals count with what
 *  he buys, for his last order, his refill and the "missing this month" light. So, an order counts
 *  for a customer when they bought it (they are its customer) or when they are named on it as the
 *  doctor who sent the patient; this CRM's from the moment it is placed (not drafts or cancelled),
 *  and Zoho's history where they were the customer (a doctor typed on a Zoho order has no record).
 *  An order a doctor bought naming himself counts once. One row an order: cid (the customer), day
 *  (Manila), at (when placed; a Zoho order, its day's start in Manila), total (centavos), origin
 *  ('crm' | 'zoho'), ref (the order's id there) and sent (true when a patient they sent bought it).
 *  Read by rx/day (My doctors, today's route, My day's picker, the Home) and the customer list's
 *  cards (customers/service.ts), so a doctor's last order is one day everywhere. */
export function countBothOrders(ids: SQL): SQL {
  const placed = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  return sql`(
      select o.customer_id as cid, ${placed} as day, coalesce(o.submitted_at, o.created_at) as at, o.total::bigint as total,
        'crm'::text as origin, o.id as ref, false as sent
      from sales_order o where o.customer_id in (${ids}) and o.status not in ('draft', 'cancelled')
      union all
      select o.doctor_id, ${placed}, coalesce(o.submitted_at, o.created_at), o.total::bigint, 'crm', o.id, true
      from sales_order o where o.doctor_id in (${ids}) and o.customer_id <> o.doctor_id and o.status not in ('draft', 'cancelled')
      union all
      select p.customer_id, p.ordered_on, (p.ordered_on::timestamp at time zone 'Asia/Manila'), p.total::bigint, 'zoho', p.id, false
      from past_order p where p.customer_id in (${ids}) and p.status <> 'void'
    )`;
}

/** Every order that came through a doctor (only those on `seats`, when given): seat, the doctor
 *  and their key (doctorKey), the day, the total (centavos), the CRM's doctor (when known), the
 *  Source, the buyer (the doctor dispensing, or the patient a doctor sent), and the order itself:
 *  where it is kept ('crm' or 'zoho'), its id there, its number and its status. */
export function doctorOrders(seats?: SQL): SQL {
  const crmSeats = seats ? sql`and o.seat_id in (${seats})` : sql``;
  const zohoSeats = seats ? sql`and zs.seat_id in (${seats})` : sql``;
  const placed = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  return sql`(
      select o.seat_id as seat, coalesce(d.name, c.name) as doctor,
        ${doctorKey(sql`coalesce(o.doctor_id, case when c.kind = 'doctor' then c.id end)`, sql`coalesce(d.name, c.name)`)} as dkey, ${placed} as day,
        o.total::float8 as total, coalesce(o.doctor_id, case when c.kind = 'doctor' then c.id end) as doctor_id,
        -- A guarantee letter's order is a referral's whatever its Source says (as Orders by person
        -- counts it): an order PAP places from a handed-over case has no Source (Codex's review, 28 Nov).
        case when o.order_type = 'gl' and coalesce(o.source, '') not in ('Doctor order', 'Patient order referred by doctor', ${sql.join(
          GL_SOURCES.map((one) => sql`${one}`),
          sql`, `,
        )}) then 'Patient order referred by doctor' else o.source end as way,
        o.customer_id as buyer, 'crm' as origin, o.id as ref, o.code as code, o.status as status
      from sales_order o join customer c on c.id = o.customer_id left join customer d on d.id = o.doctor_id
      where o.status not in ('draft', 'cancelled') and (o.doctor_id is not null or c.kind = 'doctor') ${crmSeats}
      union all
      select zs.seat_id, coalesce(nullif(trim(p.doctor), ''), c.name),
        ${doctorKey(sql`case when nullif(trim(p.doctor), '') is null and c.kind = 'doctor' then c.id end`, sql`coalesce(nullif(trim(p.doctor), ''), c.name)`)}, p.ordered_on,
        p.total::float8, case when nullif(trim(p.doctor), '') is null and c.kind = 'doctor' then c.id end, p.source,
        p.customer_id, 'zoho', p.id, p.code, p.status
      from past_order p join zoho_seller zs on zs.name = p.seller left join customer c on c.id = p.customer_id
      where p.status <> 'void' and (nullif(trim(p.doctor), '') is not null or c.kind = 'doctor') ${zohoSeats}
    )`;
}

/** The person an order on a seat counts for: the seat's holder on the day, else its first holder
 *  after (a sale from before the seat was filled), as My KPIs counts the sales. */
export const holderOn = (seat: SQL, day: SQL): SQL =>
  sql`coalesce(
    (select h.person_id from seat_holder h where h.seat_id = ${seat} and h.kind = 'holder' and h.starts_on <= ${day}
      and (h.ends_on is null or h.ends_on >= ${day}) order by h.starts_on desc limit 1),
    (select h.person_id from seat_holder h where h.seat_id = ${seat} and h.kind = 'holder' and h.starts_on > ${day}
      order by h.starts_on, h.id limit 1))`;

/** A person's doctors in a month, for the Rx CHC's scorecard. */
export type DoctorMonth = {
  /** Doctors whose first order with us (anywhere in the company) came this month, through them. */
  newDoctors: number;
  /** Doctors with an order through them last month, and of those, with an order again this month. */
  lastDoctors: number;
  doctorsBack: number;
  /** Guarantee-letter orders (DSWD, PCSO…) through them this month. */
  letters: number;
};

const monthBefore = (first: string) => {
  const [y, m] = first.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
};

/** Everyone's doctors for the month (the 1st to `upTo`), worked out once in a reading request. */
export function doctorsByPerson(db: Database, first: string, upTo: string): Promise<Map<number, DoctorMonth>> {
  return requestMemo(`doctors-by-person:${first}:${upTo}`, async () => {
    const before = monthBefore(first);
    const glList = sql.join(
      GL_SOURCES.map((one) => sql`${one}`),
      sql`, `,
    );
    const found = await rows<DoctorMonth & { personId: number }>(
      db,
      sql`with d as materialized ${doctorOrders()},
        firsts as materialized (select dkey, min(day) as since from d group by dkey),
        m as materialized (select d.dkey, d.day, ${holderOn(sql`d.seat`, sql`d.day`)} as person from d
          where d.day between ${before}::date and ${upTo}::date),
        cur as materialized (select distinct person, dkey from m where day >= ${first}::date),
        last as materialized (select distinct person, dkey from m where day < ${first}::date),
        again as materialized (select distinct dkey from d where day between ${first}::date and ${upTo}::date),
        letters as materialized (
          select ${holderOn(sql`x.seat`, sql`x.day`)} as person, count(*)::int as n from (
            select zs.seat_id as seat, p.ordered_on as day from past_order p join zoho_seller zs on zs.name = p.seller
            where p.status <> 'void' and p.source in (${glList}) and p.ordered_on between ${first}::date and ${upTo}::date
          ) x group by 1),
        people as (select person from cur union select person from last union select person from letters)
      select pp.person::int as "personId",
        (select count(*) from cur n join firsts f on f.dkey = n.dkey where n.person = pp.person and f.since >= ${first}::date)::int as "newDoctors",
        (select count(*) from last l where l.person = pp.person)::int as "lastDoctors",
        (select count(*) from last l where l.person = pp.person and l.dkey in (select dkey from again))::int as "doctorsBack",
        coalesce((select sum(t.n) from letters t where t.person = pp.person), 0)::int as letters
      from people pp where pp.person is not null`,
    );
    return new Map(found.map(({ personId, ...month }) => [personId, month]));
  });
}

/** What is still not paid on orders from doctorOrders, and whether each is invoiced (29 Nov,
 *  decision 8: a doctor's own page shows the patients he sent with the very money My
 *  prescriptions' row and Headquarters show). The same two readings as Headquarters' lists
 *  (team/headquarters.ts doctorOrdersWithPending): this CRM's open invoices less what was paid; a
 *  Zoho order's invoices in the books (tied to it by its number) at their balance. Invoiced: this
 *  CRM's order once its invoice is made, a Zoho order once the books hold an invoice for it or Zoho
 *  says it was invoiced or delivered. Keyed `${origin}:${ref}`. */
export async function doctorOrderMoney(
  db: Database,
  orders: { origin: "crm" | "zoho"; ref: number; status: string }[],
): Promise<Map<string, { pending: number; invoiced: boolean }>> {
  const out = new Map<string, { pending: number; invoiced: boolean }>();
  if (!orders.length) return out;
  const crm = orders.filter((one) => one.origin === "crm").map((one) => one.ref);
  const zoho = orders.filter((one) => one.origin === "zoho").map((one) => one.ref);
  const list = (ids: number[]) => (ids.length ? sql.join(ids.map((id) => sql`${id}`), sql`, `) : sql`0`);
  const [owed, billed] = await Promise.all([
    rows<{ origin: string; ref: number; pending: number }>(
      db,
      sql`select 'crm' as origin, i.order_id::int as ref, sum(i.total - i.paid)::float8 as pending from invoice i
          where i.order_id in (${list(crm)}) and i.status = 'open' and i.total > i.paid group by i.order_id
        union all
        select 'zoho', p.id::int, sum(round(inv.balance * inv.fx_rate))::float8 from past_order p
          join book_doc so on so.kind = 'sales_order' and so.number = p.code
          join book_link l on l.to_doc = so.id or l.from_doc = so.id
          join book_doc inv on inv.id = (case when l.to_doc = so.id then l.from_doc else l.to_doc end) and inv.kind = 'invoice'
          where p.id in (${list(zoho)}) and inv.balance > 0 and inv.status not in ('void', 'draft') and inv.voided_at is null
          group by p.id`,
    ),
    rows<{ origin: string; ref: number }>(
      db,
      sql`select 'crm' as origin, i.order_id::int as ref from invoice i where i.order_id in (${list(crm)}) and i.status <> 'cancelled'
        union
        select 'zoho', p.id::int from past_order p
          join book_doc so on so.kind = 'sales_order' and so.number = p.code
          join book_link l on l.to_doc = so.id or l.from_doc = so.id
          join book_doc inv on inv.id = (case when l.to_doc = so.id then l.from_doc else l.to_doc end) and inv.kind = 'invoice'
          where p.id in (${list(zoho)}) and inv.status not in ('void', 'draft') and inv.voided_at is null`,
    ),
  ]);
  const pendingOf = new Map(owed.map((one) => [`${one.origin}:${one.ref}`, one.pending]));
  const invoicedKeys = new Set(billed.map((one) => `${one.origin}:${one.ref}`));
  for (const one of orders) {
    const key = `${one.origin}:${one.ref}`;
    out.set(key, {
      pending: pendingOf.get(key) ?? 0,
      invoiced: invoicedKeys.has(key) || (one.origin === "zoho" && ["invoiced", "partially_invoiced", "closed", "fulfilled"].includes(one.status)),
    });
  }
  return out;
}
