// A doctor's master (Aryan, 29 Nov night: "build it"; the designer's doctor master): one place for
// each doctor on his own page. His orders are the very rows Headquarters and My prescriptions count
// (rx/doctors.ts doctorOrders by his key, `cus:<id>`: a name typed on a Zoho order is never his),
// with their two readings of the money (doctorOrderMoney: what is not paid yet on each, and whether
// it is invoiced), over the HQs the one looking may read, as Headquarters reads them: a MedRep his
// own HQ, a team lead or head their team's, everyone else who may open the doctor every HQ's. So
// this month's dispense (his clinic bought, "Doctor order") and referral (a patient he sent, a
// guarantee letter's among them) are Headquarters' own figures for the same HQs; his buying by
// month and how he buys now come from the same rows (rx/doctor-months.ts). Each order once.
//
// Beside them: the guarantee-letter cases naming him (lead.doctor_id) with what the agency still
// owes, and, for those who work or read the field, his visits (the lists holding him with their
// visits a month, this month's visits, the latest ones) and the samples given him.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { may, lookingOnly } from "../http";
import { awaitingPaymentSql, glOrderSql } from "../finance/dues";
import { addDays, medicineLabel } from "../inventory/rules";
import { accessOf } from "../mr/access";
import { TIER_VISITS } from "../mr/tiers";
import { AGENCY_SHORT } from "../online/journey";
import { isPapRep, LEAD_READ_ROLES } from "../online/rules";
import { STATUS_LABEL } from "../orders/rules";
import { inForce } from "../org/service";
import { byMonthAndWay, howHeBuys, monthsUpTo } from "../rx/doctor-months";
import { doctorOrderMoney, doctorOrders, GL_SOURCES } from "../rx/doctors";
import { type DoctorOrder, seatsInView, wayOfSource } from "../team/headquarters";
import { hqOf } from "../team/hq-name";
import type { CustomerDoctor, DoctorOrderRow, DoctorWays, Me, OrderStatus } from "../types";

/** What Zoho's older statuses mean, in words (as a doctor's history says them). */
const ZOHO_WORDS: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  open: "Open",
  invoiced: "Invoiced",
  partially_invoiced: "Partly invoiced",
  closed: "Delivered",
  fulfilled: "Delivered",
  void: "Cancelled",
};

const ids = (list: number[]): SQL => (list.length ? sql.join(list.map((one) => sql`${one}`), sql`, `) : sql`0`);
const agencyWord = (agency: string | null): string | null => (agency ? (AGENCY_SHORT[agency.toLowerCase()] ?? agency) : null);

/** An order's lines in a few words: each medicine once, what was free with it said after
 *  ("AnnaGet 1mg ×1 +1 free"). */
export function linesWords(items: { name: string; qty: number; free: boolean }[] | null): string | null {
  if (!items?.length) return null;
  const byName = new Map<string, { paid: number; free: number }>();
  for (const item of items) {
    const known = byName.get(item.name) ?? { paid: 0, free: 0 };
    if (item.free) known.free += item.qty;
    else known.paid += item.qty;
    byName.set(item.name, known);
  }
  return [...byName]
    .map(([name, { paid, free }]) => (paid ? `${name} ×${paid}${free ? ` +${free} free` : ""}` : `${name} ×${free} free`))
    .join(", ");
}

/** A doctor's figures by way from his orders: orders, value, and (referral) the patients. */
function waysOf(orders: Pick<DoctorOrder, "way" | "total" | "buyer">[]): DoctorWays {
  const dispense = orders.filter((one) => wayOfSource(one.way) === "dispense");
  const referral = orders.filter((one) => wayOfSource(one.way) === "referral");
  return {
    dispense: { orders: dispense.length, value: dispense.reduce((sum, one) => sum + one.total, 0) },
    referral: {
      orders: referral.length,
      value: referral.reduce((sum, one) => sum + one.total, 0),
      patients: new Set(referral.map((one) => one.buyer).filter((one) => one !== null)).size,
    },
  };
}

export async function doctorMaster(db: Database, me: Me, id: number, today: string): Promise<CustomerDoctor> {
  const first = `${today.slice(0, 7)}-01`;
  // Headquarters' 12 months to the day (team/headquarters.ts hqDoctors), as My doctors' list counts
  // them; the chart's bars are those months' calendar months.
  const since = addDays(today, -364);
  const months = monthsUpTo(today, 12);
  const key = `cus:${id}`;
  // The HQs the one looking reads, as Headquarters and My prescriptions read them.
  const scoped = me.role === "medrep" || me.role === "team_lead" || me.role === "manager";
  const seats = scoped ? await seatsInView(db, me) : null;
  const seatList = seats ? ids([0, ...seats]) : undefined;
  const placed = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  const field = await accessOf(db, me);
  // His guarantee-letter patients, as My doctors' list counts them: the cases naming him in the
  // 12 months, not closed as lost, whose order (once placed) is on the HQs in view; every one of
  // them for those who read the cases (the case page's rule), none for anyone else.
  const everyCase = me.role === "admin" || may(me, LEAD_READ_ROLES) || isPapRep(me);
  const casesInView = everyCase ? sql`true` : scoped ? sql`(lo.id is null or lo.seat_id in (${seatList ?? sql`0`}))` : sql`false`;

  const [found, cancelled, firstEver, pap] = await Promise.all([
    rows<DoctorOrder>(
      db,
      sql`select x.seat::int as seat, x.doctor, x.dkey, to_char(x.day, 'YYYY-MM-DD') as day, x.total::float8 as total,
          x.doctor_id::int as "doctorId", x.way, x.buyer::int as buyer, x.origin, x.ref::int as ref, x.code, x.status
        from ${doctorOrders(seatList)} x
        where x.dkey = ${key} and x.day <= ${today}::date
        order by x.day desc, x.ref desc`,
    ),
    // This CRM's cancelled orders through him (the doctor named, else the doctor who bought), as
    // doctorOrders would have counted them: listed apart, in no figure.
    rows<{ orderId: number; code: string; day: string; value: number; source: string | null; type: string | null; patient: string | null }>(
      db,
      sql`select o.id::int as "orderId", o.code, to_char(${placed}, 'YYYY-MM-DD') as day, o.total::float8 as value,
          o.source, o.order_type as type, case when o.customer_id <> ${id} then c.name end as patient
        from sales_order o join customer c on c.id = o.customer_id
        where o.status = 'cancelled' and (o.doctor_id = ${id} or (o.doctor_id is null and o.customer_id = ${id}))
          ${seatList ? sql`and o.seat_id in (${seatList})` : sql``}
          and ${placed} between ${since}::date and ${today}::date
        order by ${placed} desc, o.id desc`,
    ),
    // His first order with us through any HQ: New when it came this month (as Headquarters' new
    // doctors count it, rx/business.ts).
    rows<{ on: string | null }>(db, sql`select to_char(min(x.day), 'YYYY-MM-DD') as on from ${doctorOrders()} x where x.dkey = ${key}`),
    rows<CustomerDoctor["pap"][number] & { agency: string | null }>(
      db,
      sql`select l.id::int as id, l.code, l.customer_id::int as "patientId", coalesce(nullif(trim(l.patient_name), ''), l.name) as patient,
          l.agency, l.state, to_char(l.gl_applied_on, 'YYYY-MM-DD') as "appliedOn", to_char(l.gl_letter_on, 'YYYY-MM-DD') as "letterOn",
          o.id::int as "orderId", o.code as "orderCode",
          (case when i.status = 'open' then greatest(i.total - i.paid, 0) else 0 end)::float8 as owed,
          to_char(i.due_on, 'YYYY-MM-DD') as "dueOn",
          (${everyCase} or l.origin_person_id = ${me.id}) as opens
        from lead l
          left join sales_order lo on lo.id = l.order_id
          left join sales_order o on o.id = l.order_id and o.status not in ('draft', 'cancelled')
          left join lateral (select * from invoice v where v.order_id = o.id and v.status <> 'cancelled' order by v.id desc limit 1) i on true
        where l.doctor_id = ${id} and l.road = 'gl' and l.state <> 'lost'
          and (l.created_at at time zone 'Asia/Manila')::date >= ${since}::date and ${casesInView}
        order by l.first_contact_at desc, l.id desc limit 50`,
    ),
  ]);

  const recent = found.filter((one) => one.day >= since);
  const older = found.filter((one) => one.day < since);
  const crm = recent.filter((one) => one.origin === "crm").map((one) => one.ref);
  const zoho = recent.filter((one) => one.origin === "zoho").map((one) => one.ref);
  const buyers = [...new Set(recent.map((one) => one.buyer).filter((one): one is number => one !== null && one !== id))];
  const seatIds = [...new Set(recent.map((one) => one.seat).filter((one): one is number => one !== null))];
  const [money, crmRows, zohoRows, names, places, visits] = await Promise.all([
    doctorOrderMoney(db, recent),
    rows<{
      id: number;
      letter: boolean;
      agency: string | null;
      items: { name: string; strength: string | null; qty: number; free: boolean }[] | null;
      dueOn: string | null;
      withFinance: boolean;
    }>(
      db,
      sql`select o.id::int as id,
          -- A guarantee letter's order by finance/dues.ts's one rule (its type, or a letter case's
          -- order), as My doctors' list names the agencies' part.
          ${glOrderSql} as letter,
          coalesce((select lg.agency from lead lg where lg.order_id = o.id and lg.road = 'gl' order by lg.id desc limit 1),
            case when o.source in (${sql.join(GL_SOURCES.map((one) => sql`${one}`), sql`, `)}) then o.source end) as agency,
          (select json_agg(json_build_object('name', md.name, 'strength', md.strength, 'qty', it.qty, 'free', it.free) order by it.id)
             from order_item it join medicine md on md.id = it.medicine_id where it.order_id = o.id) as items,
          to_char(i.due_on, 'YYYY-MM-DD') as "dueOn",
          coalesce(i.status = 'open' and i.total > i.paid and ${awaitingPaymentSql}, false) as "withFinance"
        from sales_order o
          left join lateral (select * from invoice v where v.order_id = o.id and v.status <> 'cancelled' order by v.id desc limit 1) i on true
        where o.id in (${ids(crm)})`,
    ),
    rows<{ id: number; items: { name: string; qty: number; free: boolean }[] | null }>(
      db,
      sql`select p.id::int as id, (select json_agg(json_build_object('name', it.name, 'qty', it.qty, 'free', it.free) order by it.id)
          from past_order_item it where it.past_order_id = p.id) as items
        from past_order p where p.id in (${ids(zoho)})`,
    ),
    rows<{ id: number; name: string }>(db, sql`select id::int as id, name from customer where id in (${ids(buyers)})`),
    // Each HQ in a word with who works it now, as a doctor's history names it.
    rows<{ seatId: number; area: string | null; person: string | null }>(
      db,
      sql`select s.id::int as "seatId", a.name as area, (select p.name from seat_holder h join person p on p.id = h.person_id
          where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc, h.id desc limit 1) as person
        from seat s left join area a on a.id = s.area_id where s.id in (${ids(seatIds)})`,
    ),
    field ? visitsOf(db, me, id, today, first) : Promise.resolve(null),
  ]);
  const crmOf = new Map(crmRows.map((one) => [one.id, one]));
  const zohoOf = new Map(zohoRows.map((one) => [one.id, one]));
  const nameOf = new Map(names.map((one) => [one.id, one.name]));
  const placeOf = new Map(places.map((one) => [one.seatId, { hq: one.area ? hqOf(one.area, one.person) : null, person: one.person }]));

  const orders: DoctorOrderRow[] = recent.map((one) => {
    const read = money.get(`${one.origin}:${one.ref}`) ?? { pending: 0, invoiced: false };
    const mine = one.origin === "crm" ? crmOf.get(one.ref) : undefined;
    const way = wayOfSource(one.way) ?? "other";
    const letter = mine ? mine.letter : (GL_SOURCES as readonly string[]).includes(one.way ?? "");
    const place = placeOf.get(one.seat);
    const patient = one.buyer !== null && one.buyer !== id ? one.buyer : null;
    const items =
      one.origin === "crm"
        ? (mine?.items ?? null)?.map((item) => ({ name: medicineLabel(item.name, item.strength), qty: item.qty, free: item.free })) ?? null
        : (zohoOf.get(one.ref)?.items ?? null);
    return {
      orderId: one.origin === "crm" ? one.ref : null,
      code: one.code,
      day: one.day,
      way,
      source: one.way,
      patientId: patient,
      patient: patient !== null ? (nameOf.get(patient) ?? null) : null,
      medicines: linesWords(items),
      value: one.total,
      step: one.origin === "crm" ? (STATUS_LABEL[one.status as OrderStatus] ?? one.status) : (ZOHO_WORDS[one.status] ?? one.status),
      status: one.origin === "crm" ? (one.status as OrderStatus) : null,
      pending: read.pending,
      invoiced: read.invoiced,
      withFinance: Boolean(mine?.withFinance) && read.pending > 0,
      letter,
      agency: agencyWord(mine ? mine.agency : letter ? one.way : null),
      dueOn: mine?.dueOn ?? null,
      hq: place?.hq ?? null,
      person: place?.person ?? null,
    };
  });

  // What is not paid yet on the orders of his two ways (Headquarters' "pending", as My doctors'
  // list sums it), by who is to pay it; what is with Finance said apart (paid in advance, the
  // money being checked: not "not paid").
  const counted = orders.filter((one) => one.way !== "other");
  const owing = counted.filter((one) => one.pending > 0 && !one.withFinance);
  const sum = (list: DoctorOrderRow[]) => list.reduce((total, one) => total + one.pending, 0);
  const agencies = owing.filter((one) => one.way === "referral" && one.letter);
  const patients = owing.filter((one) => one.way === "referral" && !one.letter);
  const clinic = owing.filter((one) => one.way === "dispense");

  const bySeat = new Map<number | null, CustomerDoctor["hqs"][number]>();
  for (const one of recent) {
    const place = placeOf.get(one.seat);
    const at = bySeat.get(one.seat) ?? { seatId: one.seat, hq: place?.hq ?? null, person: place?.person ?? null, orders: 0, value: 0 };
    at.orders += 1;
    at.value += one.total;
    bySeat.set(one.seat, at);
  }
  const byMonth = byMonthAndWay(recent, months).get(key);
  const firstOn = firstEver[0]?.on ?? null;

  return {
    month: today.slice(0, 7),
    since,
    firstOn,
    // New: his first order with us came this month, and through these HQs (as My doctors says it).
    isNew: firstOn !== null && firstOn >= first && recent.some((one) => one.day >= first),
    buys: howHeBuys(byMonth),
    months: byMonth ?? months.map((month) => ({ month, dispense: 0, referral: 0, dispenseOrders: 0, referralOrders: 0 })),
    thisMonth: waysOf(recent.filter((one) => one.day >= first)),
    year: waysOf(recent),
    money: {
      notPaid: sum(owing),
      agencies: sum(agencies),
      letters: agencies.length,
      patients: sum(patients),
      clinic: sum(clinic),
      withFinance: sum(counted.filter((one) => one.withFinance)),
    },
    orders,
    // Each by its way as doctorOrders would say it (a guarantee letter's order a referral's).
    cancelled: cancelled.map(({ source, type, ...one }) => ({
      ...one,
      way: type === "gl" && !wayOfSource(source) ? "referral" : (wayOfSource(source) ?? "other"),
    })),
    older: { orders: older.length, value: older.reduce((total, one) => total + one.total, 0) },
    hqs: [...bySeat.values()].sort((a, b) => b.value - a.value),
    pap: pap.map((one) => ({ ...one, agency: agencyWord(one.agency) })),
    visits,
  };
}

/** His visits, for those who work or read the field: the lists holding him (the one looking's own
 *  first), this month's visits by anyone, the next planned and the last one, the latest visits with
 *  what came of them, and the samples given him. */
async function visitsOf(db: Database, me: Me, id: number, today: string, first: string): Promise<NonNullable<CustomerDoctor["visits"]>> {
  const [lists, month, next, last, latest, samples] = await Promise.all([
    rows<{ seatId: number; tier: 1 | 2 | 3; area: string | null; personId: number | null; person: string | null; done: number; mine: boolean }>(
      db,
      sql`select l.seat_id::int as "seatId", l.tier::int as tier, a.name as area, hp.id::int as "personId", hp.name as person,
          (select count(*)::int from visit v where v.customer_id = ${id} and v.person_id = hp.id and v.status = 'done'
            and v.day between ${first}::date and ${today}::date) as done,
          exists (select 1 from seat_holder h where h.seat_id = l.seat_id and h.person_id = ${me.id} and ${inForce("h", today)}) as mine
        from doctor_list l join seat s on s.id = l.seat_id left join area a on a.id = s.area_id
          left join lateral (select p.id, p.name from seat_holder h join person p on p.id = h.person_id
            where h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on desc, h.id desc limit 1) hp on true
        where l.customer_id = ${id} and l.ended_at is null
        order by 7 desc, l.tier, l.seat_id`,
    ),
    rows<{ id: number; day: string; personId: number; person: string }>(
      db,
      sql`select v.id::int as id, to_char(v.day, 'YYYY-MM-DD') as day, v.person_id::int as "personId", p.name as person
        from visit v join person p on p.id = v.person_id
        where v.customer_id = ${id} and v.status = 'done' and v.day between ${first}::date and ${today}::date
        order by v.day desc, v.id desc`,
    ),
    rows<{ id: number; day: string; personId: number; person: string }>(
      db,
      sql`select v.id::int as id, to_char(v.day, 'YYYY-MM-DD') as day, v.person_id::int as "personId", p.name as person
        from visit v join person p on p.id = v.person_id
        where v.customer_id = ${id} and v.status = 'planned' and v.day >= ${today}::date
        order by (v.person_id = ${me.id}) desc, v.day, v.id limit 1`,
    ),
    rows<{ day: string | null }>(
      db,
      sql`select to_char(max(v.day), 'YYYY-MM-DD') as day from visit v where v.customer_id = ${id} and v.status = 'done'`,
    ),
    rows<NonNullable<CustomerDoctor["visits"]>["rows"][number]>(
      db,
      sql`select v.id::int as id, to_char(v.day, 'YYYY-MM-DD') as day, v.status, v.person_id::int as "personId", p.name as person,
          case when cardinality(v.objectives) > 0 then to_json(v.objectives) when v.objective is not null then json_build_array(v.objective)
            else '[]'::json end as objectives,
          v.meeting, v.outcome, coalesce(nullif(trim(v.feedback), ''), nullif(trim(v.notes), ''), nullif(trim(v.skip_reason), '')) as note,
          coalesce((select json_agg(json_build_object('id', o.id::int, 'code', o.code) order by o.id)
            from visit_order vo join sales_order o on o.id = vo.order_id where vo.visit_id = v.id), '[]'::json) as orders
        from visit v join person p on p.id = v.person_id
        where v.customer_id = ${id}
        order by v.day desc, v.id desc limit 30`,
    ),
    rows<NonNullable<CustomerDoctor["visits"]>["samples"][number] & { strength: string | null }>(
      db,
      sql`select to_char(min(m.at at time zone 'Asia/Manila'), 'YYYY-MM-DD') as day, m.kind, d.name as medicine, d.strength,
          sum(-m.qty)::int as qty, p.name as person, m.visit_id::int as "visitId"
        from sample_move m join medicine d on d.id = m.medicine_id join person p on p.id = m.person_id
        where m.customer_id = ${id} and m.what = 'given'
        group by m.visit_id, m.kind, d.name, d.strength, p.name
        order by 1 desc, d.name limit 30`,
    ),
  ]);
  return {
    // As setTier allows it: only the Rx CHC keeps the list, in their own login.
    canSet: me.role === "medrep" && me.channel?.code === "RX" && !lookingOnly(me),
    lists: lists.map(({ area, ...one }) => ({ ...one, hq: area ? hqOf(area, one.person) : null, visits: TIER_VISITS[one.tier] })),
    month,
    next: next[0] ?? null,
    last: last[0]?.day ?? null,
    rows: latest,
    samples: samples.map(({ strength, ...one }) => ({ ...one, medicine: medicineLabel(one.medicine, strength) })),
  };
}
