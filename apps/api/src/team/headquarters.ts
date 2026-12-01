// Headquarters (Aryan, 27 Nov: "the main thing is the Headquarter; Javed opens his screen and sees HQ
// NCL, who works in it, its data, in this hierarchy"; PLAN 255-257). Each HQ of the team in view, as
// his sheet photo lays them out: Channel → Manager → HQ · who works it · its Zoho name · what it sold
// this month · today. An HQ is a selling seat with its territory: it stays, the person in it changes,
// and its sales are the HQ's (this CRM's invoices from the seat and Zoho's under its name, without
// VAT, as My KPIs counts them). Targets are left out until it is decided where they come from.
//
// Each HQ's hospitals and doctors (Phase 3, PLAN 258): its hospitals are those in its territory and
// those its doctors work at; its doctors, over the last 12 months, are counted by the way they work
// with us, from the order's own Source (as How the orders came): **dispense**, a doctor who bought
// ("Doctor order"), and **referral**, a doctor who sent a patient ("Patient order referred by
// doctor"); the month's value of each, and the doctors bringing the most. A doctor is one record
// (rx/doctors.ts doctorKey, 29 Nov: two doctors of one name are two); a name typed on a Zoho order,
// which has no record, is one by that name.
//
// The head makes, renames and closes the HQs and decides who works each (phase 4, PLAN 264,
// team/hq-change.ts): each channel says whether the one looking may change it.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import type { Runner } from "../inventory/service";
import { invoicesSql } from "../kpis/invoices";
import { inForce, ledUnits } from "../org/service";
import { doctorKey, doctorOrders, GL_SOURCES, recordOfKey } from "../rx/doctors";
import { sheetName } from "../sales/target-sheet";
import { STATUS_LABEL } from "../orders/rules";
import type { DoctorHistory, Headquarters, HqDoctors, Me, MonthPrescriber, MyHqDoctors, OrderStatus, TeamHqs } from "../types";
import { hqOf } from "./hq-name";
import { teamSeats } from "./service";

const LEADS = ["team_lead", "manager", "ceo", "admin"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export { hqOf, ON_SITE, plain } from "./hq-name";

/** The boxes whose HQs this person makes and changes (PLAN 264): null for all (the CEO, the Admin);
 *  a head's own boxes and those under them; none for anyone else (a team lead sees, the head
 *  decides). */
export async function hqBoxes(db: Runner, me: Me): Promise<number[] | null> {
  if (me.role === "ceo" || me.role === "admin") return null;
  if (me.role !== "manager") return [];
  return ledUnits(db, me);
}

/** Each person's HQ in the team in view (Aryan's phase 5, PLAN 269): the field pages put it before
 *  the person's name. A lead's team (a head's; the CEO's and the Admin's whole company); anyone else
 *  their own. A person in two selling seats: the first. */
export async function teamHqs(db: Database, me: Me): Promise<TeamHqs> {
  const today = todayManila();
  const seats = LEADS.includes(me.role)
    ? (await teamSeats(db, me, null)).seatIds
    : (
        await rows<{ id: number }>(
          db,
          sql`select h.seat_id::int as id from seat_holder h where h.person_id = ${me.id} and h.kind = 'holder' and ${inForce("h", today)}`,
        )
      ).map((one) => one.id);
  if (!seats.length) return { people: [] };
  const found = await rows<{ personId: number; area: string; person: string }>(
    db,
    sql`select distinct on (h.person_id) h.person_id::int as "personId", a.name as area, p.name as person
      from seat s join area a on a.id = s.area_id
        join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)}
        join person p on p.id = h.person_id and p.active
      where s.id in (${sql.join(seats.map((id) => sql`${id}`), sql`, `)}) and s.active and not s.lead
      order by h.person_id, h.starts_on, h.id`,
  );
  return { people: found.map((one) => ({ personId: one.personId, hq: hqOf(one.area, one.person) })) };
}

export async function headquarters(db: Database, me: Me, asked: { month?: string | null }): Promise<Headquarters> {
  if (!LEADS.includes(me.role)) throw new Refusal(403, "not_allowed", "Headquarters are the leads' view.");
  const today = todayManila();
  const month = asked.month && MONTH.test(asked.month) && asked.month <= today.slice(0, 7) ? asked.month : today.slice(0, 7);
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  const day = today < last ? today : last;
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  const empty: Headquarters = { month, day, channels: [], own: [], sold: 0, today: 0, prescribers: [] };
  if (!seatIds.length) return empty;
  const seats: SQL = sql.join(seatIds.map((id) => sql`${id}`), sql`, `);
  // The running month's prescribing doctors by name (28 Nov, the flow: Javed pressed up to 11 HQ
  // boxes to see who wrote); none for a month gone by, which has no such figure above it.
  const prescribers = month === today.slice(0, 7) ? await monthPrescribers(db, seatIds, first, today) : [];

  // Every selling seat with a territory: an HQ.
  const hqs = await rows<{
    seatId: number;
    unitId: number;
    unit: string;
    unitSort: number;
    area: string;
    title: string;
    personId: number | null;
    person: string | null;
    since: string | null;
    customers: number;
    manager: string | null;
    login: string | null;
    module: string;
    towns: string[] | null;
    sellers: string[] | null;
    target: number | null;
  }>(
    db,
    sql`select s.id::int as "seatId", u.id::int as "unitId", u.name as unit, coalesce(u.sort, 0)::int as "unitSort", a.name as area, s.title,
        p.id::int as "personId", p.name as person, to_char(h.starts_on, 'YYYY-MM-DD') as since, s.login, s.module, a.cities as towns,
        -- The month's target: the holder's, else the seat's own (the sheet's), as Sales vs target.
        coalesce((select t.amount from sales_target t where t.person_id = p.id and t.month = ${first}::date),
          (select t.amount from seat_target t where t.seat_id = s.id and t.month = ${first}::date))::float8 as target,
        array(select z.name from zoho_seller z where z.seat_id = s.id) as sellers,
        (select count(*) from customer c where c.area_id = s.area_id and c.active)::int as customers,
        (select pe.name from seat l join seat_holder lh on lh.seat_id = l.id and lh.kind = 'holder' and lh.ends_on is null
          join person pe on pe.id = lh.person_id where l.unit_id = u.id and l.lead and l.active limit 1) as manager
      from seat s join org_unit u on u.id = s.unit_id join area a on a.id = s.area_id
        left join lateral (select x.person_id, x.starts_on from seat_holder x where x.seat_id = s.id and x.kind = 'holder'
          and x.starts_on <= ${today}::date and (x.ends_on is null or x.ends_on >= ${today}::date) order by x.starts_on desc limit 1) h on true
        left join person p on p.id = h.person_id
      where s.id in (${seats}) and s.active and not s.lead and s.module in ('medrep', 'online')`,
  );
  // A lead's own work: what the holder of a lead seat in view sold themselves (no HQ), so the
  // page's total is the Home's (Aryan, 28 Nov: "His own line"), also when the team has no HQ.
  const ownWork = async () =>
    (
      await rows<{ seatId: number; person: string | null; sold: number; today: number }>(
        db,
        sql`select s.id::int as "seatId",
            (select p.name from seat_holder h join person p on p.id = h.person_id where h.seat_id = s.id and h.kind = 'holder'
              and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date) order by h.starts_on desc limit 1) as person,
            coalesce(sum(x.net), 0)::float8 as sold, coalesce(sum(x.net) filter (where x.day = ${day}::date), 0)::float8 as today
          from seat s join (${invoicesSql(first, day)}) x on x.seat_id = s.id
          where s.id in (${seats}) and s.active and s.lead group by s.id`,
      )
    ).filter((one) => one.sold > 0 || one.today > 0);
  if (!hqs.length) {
    const own = await ownWork();
    return { ...empty, own, prescribers, sold: own.reduce((sum, one) => sum + one.sold, 0), today: own.reduce((sum, one) => sum + one.today, 0) };
  }
  const hqSeats = sql.join(hqs.map((one) => sql`${one.seatId}`), sql`, `);
  const changeable = await hqBoxes(db, me);
  const [sold, before, order] = await Promise.all([
    // What each HQ sold this month and on the day (the invoices My KPIs counts, by the seat).
    rows<{ seatId: number; sold: number; today: number }>(
      db,
      sql`select x.seat_id::int as "seatId", coalesce(sum(x.net), 0)::float8 as sold,
          coalesce(sum(x.net) filter (where x.day = ${day}::date), 0)::float8 as today
        from (${invoicesSql(first, day)}) x where x.seat_id in (${hqSeats}) group by 1`,
    ),
    // Who worked each HQ before.
    rows<{ seatId: number; name: string; from: string; to: string }>(
      db,
      sql`select h.seat_id::int as "seatId", p.name, to_char(h.starts_on, 'YYYY-MM-DD') as "from", to_char(h.ends_on, 'YYYY-MM-DD') as "to"
        from seat_holder h join person p on p.id = h.person_id
        where h.seat_id in (${hqSeats}) and h.kind = 'holder' and h.ends_on is not null and h.ends_on < ${today}::date
          and h.ends_on >= h.starts_on
        order by h.ends_on desc`,
    ),
    // The sheet's order of the HQs (the photo's): the latest sheet's, whatever month is shown, so an
    // earlier month keeps the same order (28 Nov).
    rows<{ zoho: string[]; sort: number }>(
      db,
      sql`select zoho_names as zoho, sort::int as sort from target_sheet_row
        where month = (select max(month) from target_sheet_row) order by sort`,
    ),
  ]);
  const soldBy = new Map(sold.map((one) => [one.seatId, one]));

  // The doctors' orders of the last 12 months, by the two ways; the HQ's hospitals and its doctors.
  const yearAgo = addDays(day, -364);
  const [doctorRows, areaHospitals, areaDoctors] = await Promise.all([
    rows<{ seatId: number; way: string; dkey: string; doctor: string; buyer: number | null; day: string; total: number; doctorId: number | null }>(
      db,
      sql`select x.seat::int as "seatId", x.way, x.dkey, x.doctor, x.buyer::int as buyer, to_char(x.day, 'YYYY-MM-DD') as day,
          x.total::float8 as total, x.doctor_id::int as "doctorId"
        from ${doctorOrders(hqSeats)} x
        where x.day between ${yearAgo}::date and ${day}::date
          and (x.way in ('Doctor order', 'Patient order referred by doctor') or x.way in (${sql.join(LETTER_SOURCES.map((one) => sql`${one}`), sql`, `)}))`,
    ),
    rows<{ seatId: number; hospitalId: number }>(
      db,
      sql`select s.id::int as "seatId", h.id::int as "hospitalId" from seat s
        join lateral (select c.id from customer c where c.kind = 'hospital' and c.active and c.area_id = s.area_id
          union select d.works_at from customer d where d.kind = 'doctor' and d.active and d.works_at is not null and d.area_id = s.area_id) h(id) on true
        where s.id in (${hqSeats})`,
    ),
    rows<{ seatId: number; dkey: string }>(
      db,
      sql`select s.id::int as "seatId", ${doctorKey(sql`c.id`, sql`c.name`)} as dkey from seat s join customer c on c.area_id = s.area_id
        where s.id in (${hqSeats}) and c.kind = 'doctor' and c.active`,
    ),
  ]);
  // Where the doctors on the orders work: their hospitals are the HQ's too.
  const doctorIds = [...new Set(doctorRows.map((one) => one.doctorId).filter((id): id is number => id !== null))];
  const worksAt = doctorIds.length
    ? new Map(
        (
          await rows<{ id: number; hospitalId: number }>(
            db,
            sql`select id::int as id, works_at::int as "hospitalId" from customer
              where id in (${sql.join(doctorIds.map((id) => sql`${id}`), sql`, `)}) and works_at is not null`,
          )
        ).map((one) => [one.id, one.hospitalId]),
      )
    : new Map<number, number>();
  const top = (picked: typeof doctorRows) => {
    const byDoctor = new Map<string, { name: string; value: number }>();
    for (const one of picked) {
      const known = byDoctor.get(one.dkey) ?? { name: one.doctor, value: 0 };
      known.value += one.total;
      byDoctor.set(one.dkey, known);
    }
    return [...byDoctor.values()].sort((a, b) => b.value - a.value).slice(0, 5);
  };
  const doctorsOf = (seatId: number) => {
    const mine = doctorRows.filter((one) => one.seatId === seatId);
    const dispense = mine.filter((one) => one.way === "Doctor order");
    // A guarantee letter's order is a referral's (its doctor counts, 28 Nov, review).
    const referral = mine.filter((one) => wayOfSource(one.way) === "referral");
    const month = (list: typeof mine) => list.filter((one) => one.day >= first);
    const hospitals = new Set(areaHospitals.filter((one) => one.seatId === seatId).map((one) => one.hospitalId));
    for (const one of mine) {
      const at = one.doctorId ? worksAt.get(one.doctorId) : undefined;
      if (at) hospitals.add(at);
    }
    const everyone = new Set([...mine.map((one) => one.dkey), ...areaDoctors.filter((one) => one.seatId === seatId).map((one) => one.dkey)]);
    return {
      hospitals: hospitals.size,
      doctors: everyone.size,
      // The doctors who wrote this month by either way, each once (28 Nov, his plan's point 5).
      doctorsMonth: new Set(month(mine).map((one) => one.dkey)).size,
      dispense: {
        doctors: new Set(dispense.map((one) => one.dkey)).size,
        month: {
          doctors: new Set(month(dispense).map((one) => one.dkey)).size,
          value: month(dispense).reduce((sum, one) => sum + one.total, 0),
        },
        top: top(dispense),
      },
      referral: {
        doctors: new Set(referral.map((one) => one.dkey)).size,
        month: {
          doctors: new Set(month(referral).map((one) => one.dkey)).size,
          patients: new Set(month(referral).map((one) => one.buyer).filter((id) => id !== null)).size,
          value: month(referral).reduce((sum, one) => sum + one.total, 0),
        },
        top: top(referral),
      },
    };
  };
  const rank = new Map<string, number>();
  for (const row of order) for (const name of row.zoho) if (!rank.has(sheetName(name))) rank.set(sheetName(name), row.sort);
  // An HQ keeps its place by its sales name too, when it is renamed; a new one comes last.
  const rankOf = (one: (typeof hqs)[number]) =>
    Math.min(...[one.area, ...(one.sellers ?? [])].map((name) => rank.get(sheetName(name)) ?? Number.MAX_SAFE_INTEGER));

  const channels = new Map<number, Headquarters["channels"][number]>();
  for (const one of [...hqs].sort((a, b) => a.unitSort - b.unitSort || rankOf(a) - rankOf(b) || a.area.localeCompare(b.area))) {
    const channel = channels.get(one.unitId) ?? {
      unitId: one.unitId,
      name: one.unit,
      manager: one.manager,
      canChange: changeable === null || changeable.includes(one.unitId),
      hqs: [],
      sold: 0,
      today: 0,
    };
    const figures = soldBy.get(one.seatId);
    channel.hqs.push({
      seatId: one.seatId,
      hq: hqOf(one.area, one.person),
      zoho: one.area,
      title: one.title,
      login: one.login,
      online: one.module === "online",
      towns: one.towns ?? [],
      personId: one.personId,
      person: one.person,
      since: one.since,
      customers: one.customers,
      target: one.target,
      sold: figures?.sold ?? 0,
      today: figures?.today ?? 0,
      before: before.filter((row) => row.seatId === one.seatId).map(({ name, from, to }) => ({ name, from, to })),
      ...doctorsOf(one.seatId),
    });
    channel.sold += figures?.sold ?? 0;
    channel.today += figures?.today ?? 0;
    channels.set(one.unitId, channel);
  }
  const list = [...channels.values()];
  const own = await ownWork();
  return {
    month,
    day,
    channels: list,
    own,
    sold: list.reduce((sum, one) => sum + one.sold, 0) + own.reduce((sum, one) => sum + one.sold, 0),
    today: list.reduce((sum, one) => sum + one.today, 0) + own.reduce((sum, one) => sum + one.today, 0),
    prescribers,
  };
}

/** This month's prescribing doctors by name (28 Nov, the flow): the very doctors "Doctors
 *  prescribing" and "New doctors" count on this page (rx/business.ts: the orders through a doctor on
 *  the team's field seats since the 1st, each doctor once; new when their first order with us
 *  anywhere came this month), so the list is as long as the figure. Each with the HQs they wrote
 *  through, the latest first (a lead's own seat by the lead's name), their orders and value. */
export async function monthPrescribers(db: Database, seatIds: number[], first: string, today: string): Promise<MonthPrescriber[]> {
  // The field's seats, as the figure reads them: an Online desk HQ's orders are no doctor's way.
  const field = (
    await rows<{ id: number }>(
      db,
      sql`select id::int as id from seat where id in (${sql.join(seatIds.map((id) => sql`${id}`), sql`, `)}) and module <> 'online'`,
    )
  ).map((one) => one.id);
  if (!field.length) return [];
  const found = await rows<{
    key: string;
    name: string;
    customerId: number | null;
    prc: string | null;
    seats: number[];
    orders: number;
    value: number;
    lastOn: string;
    isNew: boolean;
  }>(
    db,
    sql`with rx as materialized ${doctorOrders(sql.join(field.map((id) => sql`${id}`), sql`, `))},
        cur as materialized (select * from rx where day >= ${first}::date),
        firsts as materialized (select x.dkey, min(x.day) as since from ${doctorOrders()} x
          where x.dkey in (select dkey from cur) group by x.dkey)
      select cur.dkey as key, max(cur.doctor) as name, max(cur.doctor_id)::int as "customerId",
        (select nullif(trim(c.licence_no), '') from customer c where c.id = max(cur.doctor_id) and c.kind = 'doctor') as prc,
        array_agg(cur.seat::int order by cur.day desc, cur.ref desc) as seats,
        count(*)::int as orders, coalesce(sum(cur.total), 0)::float8 as value,
        to_char(max(cur.day), 'YYYY-MM-DD') as "lastOn", coalesce(bool_or(f.since >= ${first}::date), false) as "isNew"
      from cur left join firsts f on f.dkey = cur.dkey
      group by cur.dkey
      order by value desc, name`,
  );
  if (!found.length) return [];
  const used = [...new Set(found.flatMap((one) => one.seats))];
  const places = await rows<{ seatId: number; lead: boolean; area: string | null; person: string | null }>(
    db,
    sql`select s.id::int as "seatId", s.lead, a.name as area,
        (select p.name from seat_holder h join person p on p.id = h.person_id where h.seat_id = s.id and h.kind = 'holder'
          and ${inForce("h", today)} order by h.starts_on desc limit 1) as person
      from seat s left join area a on a.id = s.area_id where s.id in (${sql.join(used.map((id) => sql`${id}`), sql`, `)})`,
  );
  // An HQ in a word, as the boxes say it; a lead's own seat is no HQ: the lead's name (as Own work).
  const nameOf = new Map(
    places.map((one) => [one.seatId, !one.lead && one.area ? hqOf(one.area, one.person) : (one.person ?? "Own work")]),
  );
  return found.map(({ seats, ...one }) => ({
    ...one,
    hqs: [...new Set(seats.map((seat) => nameOf.get(seat) ?? "—"))],
  }));
}

/** The ways a doctor's order counts as (Aryan, 28 Nov: a guarantee letter is a patient's order, a
 *  referral's). */
const LETTER_SOURCES = ["DSWD", "PCSO", "Office of the President", "IAPF", "Malasakit"];
export const wayOfSource = (source: string | null): "dispense" | "referral" | null =>
  source === "Doctor order"
    ? "dispense"
    : source === "Patient order referred by doctor" || (source !== null && LETTER_SOURCES.includes(source))
      ? "referral"
      : null;

/** What Zoho's older statuses mean, in words. */
const ZOHO_STATUS: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  open: "Open",
  invoiced: "Invoiced",
  partially_invoiced: "Partly invoiced",
  closed: "Delivered",
  fulfilled: "Delivered",
  void: "Cancelled",
};

export type DoctorOrder = {
  seat: number;
  doctor: string;
  dkey: string;
  day: string;
  total: number;
  doctorId: number | null;
  way: string | null;
  buyer: number | null;
  origin: "crm" | "zoho";
  ref: number;
  code: string;
  status: string;
};

/** The orders through a doctor on these seats (the last `since` day on), with what is still owed on
 *  each: this CRM's invoices less what was paid; a Zoho order's invoices in the books (tied to it
 *  by its number) at their balance. And whether each is invoiced (29 Nov): this CRM's order once
 *  its invoice is made (Management's approval makes it), a Zoho order once the books hold an
 *  invoice for it or Zoho says it was invoiced or delivered. */
export async function doctorOrdersWithPending(db: Database, seats: SQL, where: SQL): Promise<(DoctorOrder & { pending: number; invoiced: boolean })[]> {
  const found = await rows<DoctorOrder>(
    db,
    sql`select x.seat::int as seat, x.doctor, x.dkey, to_char(x.day, 'YYYY-MM-DD') as day, x.total::float8 as total,
        x.doctor_id::int as "doctorId", x.way, x.buyer::int as buyer, x.origin, x.ref::int as ref, x.code, x.status
      from ${doctorOrders(seats)} x where ${where} order by x.day desc`,
  );
  if (!found.length) return [];
  const crm = found.filter((one) => one.origin === "crm").map((one) => one.ref);
  const zoho = found.filter((one) => one.origin === "zoho").map((one) => one.ref);
  const list = (ids: number[]) => (ids.length ? sql.join(ids.map((id) => sql`${id}`), sql`, `) : sql`0`);
  const owed = await rows<{ origin: string; ref: number; pending: number }>(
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
  );
  const pendingOf = new Map(owed.map((one) => [`${one.origin}:${one.ref}`, one.pending]));
  const billed = await rows<{ origin: string; ref: number }>(
    db,
    sql`select 'crm' as origin, i.order_id::int as ref from invoice i where i.order_id in (${list(crm)}) and i.status <> 'cancelled'
      union
      select 'zoho', p.id::int from past_order p
        join book_doc so on so.kind = 'sales_order' and so.number = p.code
        join book_link l on l.to_doc = so.id or l.from_doc = so.id
        join book_doc inv on inv.id = (case when l.to_doc = so.id then l.from_doc else l.to_doc end) and inv.kind = 'invoice'
        where p.id in (${list(zoho)}) and inv.status not in ('void', 'draft') and inv.voided_at is null`,
  );
  const invoicedKeys = new Set(billed.map((one) => `${one.origin}:${one.ref}`));
  return found.map((one) => ({
    ...one,
    pending: pendingOf.get(`${one.origin}:${one.ref}`) ?? 0,
    invoiced:
      invoicedKeys.has(`${one.origin}:${one.ref}`) ||
      (one.origin === "zoho" && ["invoiced", "partially_invoiced", "closed", "fulfilled"].includes(one.status)),
  }));
}

/** The PRC licence numbers of the doctors on file behind these keys (29 Nov: shown beside the name,
 *  so two doctors of one name are told apart). */
async function prcsOf(db: Database, keys: string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(keys.map(recordOfKey).filter((id): id is number => id !== null))];
  if (!ids.length) return new Map();
  const found = await rows<{ id: number; prc: string | null }>(
    db,
    sql`select id::int as id, nullif(trim(licence_no), '') as prc from customer where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
  );
  return new Map(found.map((one) => [`cus:${one.id}`, one.prc]));
}

/** Where each doctor works: the hospital on the doctor's own record when their orders carry one (one
 *  doctor is one record, 28 Nov); only for a doctor whose orders carry none (a name typed on Zoho's
 *  orders), the one doctor of that name. */
async function hospitalsOf(db: Database, doctors: { dkey: string; doctorId: number | null }[]): Promise<Map<string, string>> {
  const records = new Map<string, Set<number>>();
  for (const one of doctors) if (one.doctorId !== null) records.set(one.dkey, (records.get(one.dkey) ?? new Set()).add(one.doctorId));
  const typed = [...new Set(doctors.map((one) => one.dkey))].filter((key) => !records.has(key));
  const ids = [...new Set([...records.values()].flatMap((set) => [...set]))];
  const [byRecord, byName] = await Promise.all([
    ids.length
      ? rows<{ id: number; hospital: string }>(
          db,
          sql`select d.id::int as id, h.name as hospital from customer d join customer h on h.id = d.works_at
            where d.id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
        )
      : Promise.resolve([] as { id: number; hospital: string }[]),
    typed.length
      ? rows<{ dkey: string; hospital: string }>(
          db,
          sql`select lower(trim(d.name)) as dkey, h.name as hospital from customer d join customer h on h.id = d.works_at
            where d.kind = 'doctor' and d.active and lower(trim(d.name)) in (${sql.join(typed.map((key) => sql`${key}`), sql`, `)})`,
        )
      : Promise.resolve([] as { dkey: string; hospital: string }[]),
  ]);
  const hospitalOf = new Map(byRecord.map((one) => [one.id, one.hospital]));
  const byKey = new Map<string, Set<string>>();
  for (const [key, set] of records)
    for (const id of set) {
      const at = hospitalOf.get(id);
      if (at) byKey.set(key, (byKey.get(key) ?? new Set()).add(at));
    }
  for (const one of byName) byKey.set(one.dkey, (byKey.get(one.dkey) ?? new Set()).add(one.hospital));
  // Two doctors of one name at two hospitals say nothing for sure: left blank.
  return new Map([...byKey].filter(([, set]) => set.size === 1).map(([key, set]) => [key, [...set][0] as string]));
}

/** The HQs a person works today as their holder, the main one first (a MedRep's own). */
async function ownHqSeats(db: Database, me: Me): Promise<number[]> {
  const today = todayManila();
  return (
    await rows<{ id: number }>(
      db,
      sql`select h.seat_id::int as id from seat_holder h join seat s on s.id = h.seat_id and s.active and not s.lead
        where h.person_id = ${me.id} and h.kind = 'holder' and ${inForce("h", today)} order by h.starts_on, h.id`,
    )
  ).map((one) => one.id);
}

/** The HQs whose doctors and orders one may read: a lead's team's; a MedRep's own (28 Nov, PLAN
 *  31: the MedRep sees what Javed sees when he presses their HQ). */
export async function seatsInView(db: Database, me: Me): Promise<number[]> {
  if (me.role === "medrep") return ownHqSeats(db, me);
  if (!LEADS.includes(me.role)) throw new Refusal(403, "not_allowed", "Headquarters are the leads' view.");
  return (await teamSeats(db, me, me.unit ?? null)).seatIds;
}

/** A MedRep's own HQ's doctors (Aryan, 28 Nov, PLAN 31): the two lists Javed sees when he presses
 *  their HQ on Headquarters, for their main HQ; none when they work none. */
export async function myHqDoctors(db: Database, me: Me, asked: { month?: string | null }): Promise<MyHqDoctors> {
  if (me.role !== "medrep") throw new Refusal(403, "not_allowed", "These are a MedRep's own doctors.");
  const [seatId] = await ownHqSeats(db, me);
  if (!seatId) {
    const today = todayManila();
    const none = { orders: 0, value: 0, month: { orders: 0, value: 0 } };
    return { seatId: 0, hq: null, month: today.slice(0, 7), day: today, referral: [], dispense: [], noDoctor: { referral: none, dispense: none } };
  }
  const [place] = await rows<{ area: string | null }>(db, sql`select a.name as area from seat s left join area a on a.id = s.area_id where s.id = ${seatId}`);
  return { ...(await hqDoctors(db, me, seatId, asked)), hq: place?.area ? hqOf(place.area, me.name) : null };
}

/** One HQ's doctors (Aryan, 28 Nov: "press the person: the doctor referral's and the doctor
 *  dispense's data; the doctor's name on top, the hospital they work at a little under it"), over
 *  the last 12 months to the day, by way: each with the month's orders and value, the year's, the
 *  last order and what is still pending on their orders. */
export async function hqDoctors(db: Database, me: Me, seatId: number, asked: { month?: string | null }): Promise<HqDoctors> {
  const seatIds = await seatsInView(db, me);
  if (!seatIds.includes(seatId)) throw new Refusal(404, "not_found", "That HQ isn't in your team.");
  const today = todayManila();
  const month = asked.month && MONTH.test(asked.month) && asked.month <= today.slice(0, 7) ? asked.month : today.slice(0, 7);
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  const day = today < last ? today : last;
  const yearAgo = addDays(day, -364);
  const placed = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  const [orders, unnamed] = await Promise.all([
    doctorOrdersWithPending(db, sql`${seatId}`, sql`x.day between ${yearAgo}::date and ${day}::date`),
    // Each way's orders with no doctor named (none on the order, and not bought by one): in no list,
    // but in the way's orders on the Home, counted as the Home counts them (team/ways.ts: a
    // guarantee letter's order is a referral's).
    rows<{ way: "referral" | "dispense"; orders: number; value: number; monthOrders: number; monthValue: number }>(
      db,
      sql`select case when x.source = 'Doctor order' then 'dispense' else 'referral' end as way,
          count(*)::int as orders, coalesce(sum(x.total), 0)::float8 as value,
          count(*) filter (where x.day >= ${first}::date)::int as "monthOrders",
          coalesce(sum(x.total) filter (where x.day >= ${first}::date), 0)::float8 as "monthValue"
        from (
          select nullif(trim(o.source), '') as source, o.order_type as type, o.total::float8 as total, ${placed} as day
            from sales_order o join customer c on c.id = o.customer_id
            where o.seat_id = ${seatId} and o.status not in ('draft', 'cancelled') and o.doctor_id is null and c.kind is distinct from 'doctor'
              and ${placed} between ${yearAgo}::date and ${day}::date
          union all
          select nullif(trim(p.source), ''), null, p.total::float8, p.ordered_on
            from past_order p join zoho_seller zs on zs.name = p.seller left join customer c on c.id = p.customer_id
            where zs.seat_id = ${seatId} and p.status <> 'void' and nullif(trim(p.doctor), '') is null and c.kind is distinct from 'doctor'
              and p.ordered_on between ${yearAgo}::date and ${day}::date
        ) x
        where x.source in ('Doctor order', 'Patient order referred by doctor', ${sql.join(GL_SOURCES.map((one) => sql`${one}`), sql`, `)})
          or x.type = 'gl'
        group by 1`,
    ),
  ]);
  const [hospitals, prcs] = await Promise.all([hospitalsOf(db, orders), prcsOf(db, orders.map((one) => one.dkey))]);
  const lists = { referral: new Map<string, HqDoctors["referral"][number]>(), dispense: new Map<string, HqDoctors["referral"][number]>() };
  for (const order of orders) {
    const way = wayOfSource(order.way);
    if (!way) continue;
    const doctor = lists[way].get(order.dkey) ?? {
      key: order.dkey,
      name: order.doctor,
      // One doctor, one record (29 Nov): the record and PRC beside the name; none for a typed name.
      customerId: recordOfKey(order.dkey),
      prc: prcs.get(order.dkey) ?? null,
      hospital: hospitals.get(order.dkey) ?? null,
      orders: 0,
      value: 0,
      month: { orders: 0, value: 0 },
      lastOn: order.day,
      pending: 0,
    };
    doctor.orders += 1;
    doctor.value += order.total;
    doctor.pending += order.pending;
    if (order.day >= first) {
      doctor.month.orders += 1;
      doctor.month.value += order.total;
    }
    if (order.day > doctor.lastOn) doctor.lastOn = order.day;
    lists[way].set(order.dkey, doctor);
  }
  const sorted = (map: Map<string, HqDoctors["referral"][number]>) =>
    [...map.values()].sort((a, b) => b.month.value - a.month.value || b.value - a.value);
  const noDoctor = (way: "referral" | "dispense") => {
    const found = unnamed.find((one) => one.way === way);
    return { orders: found?.orders ?? 0, value: found?.value ?? 0, month: { orders: found?.monthOrders ?? 0, value: found?.monthValue ?? 0 } };
  };
  return {
    seatId,
    month,
    day,
    referral: sorted(lists.referral),
    dispense: sorted(lists.dispense),
    noDoctor: { referral: noDoctor("referral"), dispense: noDoctor("dispense") },
  };
}

/** One doctor's whole history in the team (Aryan, 28 Nov: "press the doctor: all their past data,
 *  how many orders came from them, what happened, how much they took, how much money is pending"):
 *  every order through them, by either way, newest first. */
export async function doctorHistory(db: Database, me: Me, key: string): Promise<DoctorHistory> {
  const seatIds = await seatsInView(db, me);
  const dkey = key.trim().toLowerCase();
  if (!seatIds.length || !dkey) throw new Refusal(404, "not_found", "No such doctor in your team.");
  const seats = sql.join(seatIds.map((id) => sql`${id}`), sql`, `);
  const orders = await doctorOrdersWithPending(db, seats, sql`x.dkey = ${dkey}`);
  if (!orders.length) throw new Refusal(404, "not_found", "No order through this doctor in your team.");
  const [hospitals, prcs, buyers, places] = await Promise.all([
    hospitalsOf(db, orders),
    prcsOf(db, [dkey]),
    rows<{ id: number; name: string }>(
      db,
      sql`select id::int as id, name from customer where id in (${sql.join(
        [...new Set(orders.map((one) => one.buyer).filter((id): id is number => id !== null))].map((id) => sql`${id}`).concat(sql`0`),
        sql`, `,
      )})`,
    ),
    rows<{ seatId: number; area: string | null; person: string | null }>(
      db,
      sql`select s.id::int as "seatId", a.name as area, (select p.name from seat_holder h join person p on p.id = h.person_id
          where h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null order by h.starts_on desc limit 1) as person
        from seat s left join area a on a.id = s.area_id where s.id in (${seats})`,
    ),
  ]);
  const buyerName = new Map(buyers.map((one) => [one.id, one.name]));
  const placeOf = new Map(places.map((one) => [one.seatId, one.area ? hqOf(one.area, one.person) : null]));
  // Who works each HQ now, sent with it: two HQs are both ON SITE, told apart by their person.
  const personOf = new Map(places.map((one) => [one.seatId, one.person]));
  const list: DoctorHistory["orders"] = orders.map((order) => ({
    code: order.code,
    day: order.day,
    way: wayOfSource(order.way) ?? "other",
    buyer: order.buyer !== null ? (buyerName.get(order.buyer) ?? null) : null,
    hq: placeOf.get(order.seat) ?? null,
    person: personOf.get(order.seat) ?? null,
    value: order.total,
    status: order.origin === "crm" ? (STATUS_LABEL[order.status as OrderStatus] ?? order.status) : (ZOHO_STATUS[order.status] ?? order.status),
    pending: order.pending,
    orderId: order.origin === "crm" ? order.ref : null,
    invoiced: order.invoiced,
  }));
  const sum = (way: string) => {
    const mine = list.filter((one) => one.way === way);
    return { orders: mine.length, value: mine.reduce((total, one) => total + one.value, 0) };
  };
  return {
    key: dkey,
    name: orders[0]?.doctor ?? key,
    customerId: recordOfKey(dkey),
    prc: prcs.get(dkey) ?? null,
    hospital: hospitals.get(dkey) ?? null,
    orders: list,
    total: { orders: list.length, value: list.reduce((total, one) => total + one.value, 0), pending: list.reduce((total, one) => total + one.pending, 0) },
    dispense: sum("dispense"),
    referral: sum("referral"),
    other: sum("other"),
  };
}
