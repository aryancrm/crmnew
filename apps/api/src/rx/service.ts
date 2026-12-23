// An Rx CHC's day (Rx CHC Play Book): their doctor list in tiers with the month's visits done
// against due (Tier 1 four, Tier 2 two, Tier 3 one; the list is as long as the CHC's own work,
// the playbook's 80 is a guide, not a limit), each doctor's light for today's route (red:
// a refill due within 48 hours or late against their usual gap; yellow: ordered last month, not
// yet this month; green: the rest), the doctors in their area not on the list yet, the doctors to
// chase, and their PAP applications (pending, approved this month, the letters' orders and what
// the agencies owe). The list is the seat's.
//
// Aryan, 28 Nov, "count both": a doctor's referrals (the patients he sent: orders naming him as
// the doctor) count with what he buys, for his last order, his refill and the "missing this month"
// light (rx/doctors.ts countBothOrders); his refill day set by hand counts until his next order, as
// on his page and Customers to call (29 Nov, the walk: My doctors said 26 Dec beside his page's 14
// Dec); Zoho's history counts as everywhere a doctor is shown.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { STATUS_LABEL } from "../orders/rules";
import { inForce } from "../org/service";
import { RECIPES } from "../scores/recipes";
import { measure } from "../scores/service";
import { stoppedDoctors } from "../team/health";
import { teamSeats } from "../team/service";
import type { Me, OrderStatus, RxDay, RxField } from "../types";
import { countBothOrders } from "./doctors";

export const TIER_VISITS: Record<1 | 2 | 3, number> = { 1: 4, 2: 2, 3: 1 };

/** The seat whose doctor list one keeps (the one held, else covered; never a lead's own). */
export async function mySeat(db: Database, me: Me, today: string): Promise<{ id: number; areaId: number | null } | null> {
  const [seat] = await rows<{ id: number; areaId: number | null }>(
    db,
    sql`select s.id::int as id, s.area_id::int as "areaId" from seat_holder h join seat s on s.id = h.seat_id
      where h.person_id = ${me.id} and ${inForce("h", today)} and not s.lead order by (h.kind = 'holder') desc, h.starts_on desc limit 1`,
  );
  return seat ?? null;
}

/** The doctors of one's day: those on the seat's list, those one added and those of one's area,
 *  and `more` doctors asked for by their record (My doctors' list adds those bought through the
 *  seats in view, 29 Nov), each with the month's visits against what his tier asks, his last and
 *  next visit, his last order and refill ("count both") and the light. The order: the list's tiers
 *  first, then by name. */
export async function dayDoctors(
  db: Database,
  me: Me,
  seat: { id: number; areaId: number | null } | null,
  today: string,
  more: number[] = [],
): Promise<RxDay["doctors"]> {
  const first = `${today.slice(0, 7)}-01`;
  const prevFirst = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
  const areaId = seat?.areaId ?? me.area?.id ?? null;
  type DoctorRow = Omit<RxDay["doctors"][number], "due" | "light">;
  const doctors = await rows<DoctorRow>(
    db,
    sql`with pool as (
        select c.id from customer c where (c.active and c.kind = 'doctor'
          and (c.added_by = ${me.id} ${areaId ? sql`or c.area_id = ${areaId}` : sql``}
            or c.id in (select customer_id from doctor_list where seat_id = ${seat?.id ?? 0} and ended_at is null)))
          ${more.length ? sql`or c.id in (${sql.join(more.map((id) => sql`${id}`), sql`, `)})` : sql``}
      ),
      -- Each order that counts for the doctor, by its day, from the moment it is placed (28 Nov,
      -- PLAN 31: one waiting at Management said "No order yet"): what he bought and what the
      -- patients he sent bought ("count both", 28 Nov), Zoho's history by its day too.
      days as (select x.cid, x.day as d, x.sent from ${countBothOrders(sql`select id from pool`)} x),
      g as (select cid, d, d - lag(d) over (partition by cid order by d) as gap, row_number() over (partition by cid order by d desc) as rn
        from (select distinct cid, d from days) x),
      s as (select cid, max(d) as last,
          greatest(7, coalesce(percentile_cont(0.5) within group (order by gap) filter (where gap is not null and rn <= 7), 28))::float8 as usual,
          count(gap) filter (where rn <= 7)::int as gaps,
          bool_or(d between ${prevFirst}::date and (${first}::date - 1)) as "lastMonth", bool_or(d >= ${first}::date) as "thisMonth"
        from g group by cid),
      -- The refill day set by hand (customers/reorders.ts): it counts until the doctor's next order.
      r as (select s.*, case when c.next_refill_on is not null and (c.refill_set_at at time zone 'Asia/Manila')::date >= s.last
          then c.next_refill_on end as "setOn"
        from s join customer c on c.id = s.cid)
      select c.id::int as "customerId", c.name, c.city, c.phone, c.specialty, nullif(trim(c.licence_no), '') as prc,
        l.tier::int as tier,
        (select count(*) from visit v where v.customer_id = c.id and v.person_id = ${me.id} and v.status = 'done' and v.day >= ${first}::date)::int as visits,
        (select to_char(max(v.day), 'YYYY-MM-DD') from visit v where v.customer_id = c.id and v.status = 'done') as "lastVisit",
        (select to_char(min(v.day), 'YYYY-MM-DD') from visit v where v.customer_id = c.id and v.person_id = ${me.id} and v.status = 'planned' and v.day >= ${today}::date) as "nextVisit",
        to_char(r.last, 'YYYY-MM-DD') as "lastOrder",
        -- Whether that last day's orders were all patients he sent (none he bought himself).
        coalesce((select bool_and(x.sent) from days x where x.cid = c.id and x.d = r.last), false) as "lastSent",
        case when r.last is null then null else to_char(coalesce(r."setOn", r.last + round(r.usual)::int), 'YYYY-MM-DD') end as "refillOn",
        (r."setOn" is not null) as "refillSet",
        -- His usual gap, when his own orders give one (the doctor master's "every 7 days").
        case when r.gaps > 0 then round(r.usual)::int end as "usualGap",
        coalesce(r."lastMonth", false) as "lastMonth", coalesce(r."thisMonth", false) as "thisMonth"
      from pool join customer c on c.id = pool.id
        left join doctor_list l on l.customer_id = c.id and l.seat_id = ${seat?.id ?? 0} and l.ended_at is null
        left join r on r.cid = c.id
      order by l.tier nulls last, lower(c.name), c.id`,
  );
  const soon = addDays(today, 2);
  return doctors.map((doctor) => ({
    ...doctor,
    due: doctor.tier ? TIER_VISITS[doctor.tier as 1 | 2 | 3] : 0,
    light: (doctor.refillOn && doctor.refillOn <= soon ? "red" : doctor.lastMonth && !doctor.thisMonth ? "yellow" : "green") as "red" | "yellow" | "green",
  }));
}

export async function rxDay(db: Database, me: Me): Promise<RxDay> {
  // Anyone in the prescription business reads his own day: an Rx CHC's, and a lead's or head's own
  // (29 Nov, the full check: Javed's "My own day" from Team today was refused, its MY DOCTORS tile
  // had no number). Only his own: every row below is his (his seat's list, his customers, his visits,
  // his cases); changing a list stays the Rx CHC's (setTier).
  if (me.channel?.code !== "RX") throw new Refusal(403, "not_allowed", "My doctors is the Rx CHC's list.");
  const today = todayManila();
  const first = `${today.slice(0, 7)}-01`;
  const seat = await mySeat(db, me, today);
  const withLight = await dayDoctors(db, me, seat, today);
  const [chase, pap] = await Promise.all([
    // To chase (29 Nov, the designer's My doctors): the doctors who ordered last month and not yet
    // this month through his own seat, by both ways, the most first: the very query of Javed's
    // Doctors card (team/health.ts stoppedDoctors), for his HQ.
    chaseOf(db, seat?.id ?? null, today),
    // Their guarantee-letter patients: since 22 Nov every one is handed to PAP, who works the case,
    // and stays theirs (the case's "came from"); they read 0 before (28 Nov). The open cases with
    // no letter yet, every case whose letter came this month (closed ones too: they count on the
    // score), and any whose order the agency still owes for; each with its order, its invoice,
    // what is paid and what the agency still owes (29 Nov, the designer's PAP sheet).
    rows<
      RxDay["pap"]["rows"][number] & {
        state: "open" | "lost";
        orderStatus: OrderStatus | null;
        paid: number;
        owed: number;
      }
    >(
      db,
      sql`select l.id::int as "leadId", coalesce(l.patient_name, l.name) as patient, l.agency, l.state,
          to_char(l.gl_applied_on, 'YYYY-MM-DD') as "appliedOn", to_char(l.gl_letter_on, 'YYYY-MM-DD') as "letterOn",
          l.gl_amount::bigint::float8 as "letterAmount",
          o.id::int as "orderId", o.code as "orderCode", o.total::bigint::float8 as "orderTotal", o.status as "orderStatus",
          i.code as "invoiceCode", i.total::bigint::float8 as invoiced, coalesce(i.paid, 0)::bigint::float8 as paid,
          (case when i.status = 'open' then greatest(i.total - i.paid, 0) else 0 end)::bigint::float8 as owed,
          to_char(i.due_on, 'YYYY-MM-DD') as "dueOn"
        from lead l
          left join sales_order o on o.id = l.order_id and o.status not in ('draft', 'cancelled')
          left join invoice i on i.order_id = o.id and i.status <> 'cancelled'
        where (l.assigned_to = ${me.id} or l.origin_person_id = ${me.id}) and l.road = 'gl'
          and ((l.state = 'open' and l.gl_letter_on is null) or l.gl_letter_on >= ${first}::date
            or (i.status = 'open' and i.total > i.paid))
        order by l.gl_letter_on desc nulls first, l.gl_applied_on desc nulls last, l.id desc limit 50`,
    ),
  ]);
  const listed = withLight.filter((doctor) => doctor.tier);
  const papRows = pap.map((row) => ({ ...row, orderStep: row.orderStatus ? (STATUS_LABEL[row.orderStatus] ?? row.orderStatus) : null }));
  return {
    today,
    seatId: seat?.id ?? null,
    // As setTier allows it: only the Rx CHC keeps the list.
    keepsList: me.role === "medrep",
    tiers: ([1, 2, 3] as const).map((tier) => {
      const inTier = listed.filter((doctor) => doctor.tier === tier);
      return {
        tier,
        doctors: inTier.length,
        visitsDue: inTier.length * TIER_VISITS[tier],
        visitsDone: inTier.reduce((sum, doctor) => sum + Math.min(doctor.visits, TIER_VISITS[tier]), 0),
      };
    }),
    doctors: withLight,
    chase,
    pap: {
      // Still without a letter (open cases), and the letters received this month: the score's PAP.
      pending: papRows.filter((row) => row.state === "open" && !row.letterOn).length,
      approved: papRows.filter((row) => row.letterOn !== null && row.letterOn >= first).length,
      owed: papRows.reduce((sum, row) => sum + row.owed, 0),
      rows: papRows,
    },
  };
}

/** The doctors to chase on a seat (see rxDay), with what My doctors needs to call them. */
async function chaseOf(db: Database, seatId: number | null, today: string): Promise<RxDay["chase"]> {
  if (!seatId) return [];
  const stopped = await stoppedDoctors(db, [seatId], today, null);
  const ids = stopped.map((one) => one.customerId).filter((id): id is number => id !== null);
  const known = ids.length
    ? new Map(
        (
          await rows<{ id: number; phone: string | null; city: string | null; prc: string | null }>(
            db,
            sql`select id::int as id, phone, city, nullif(trim(licence_no), '') as prc from customer
              where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
          )
        ).map((one) => [one.id, one]),
      )
    : new Map<number, { phone: string | null; city: string | null; prc: string | null }>();
  return stopped.map((one) => ({
    key: one.key,
    customerId: one.customerId,
    name: one.name,
    prc: one.customerId !== null ? (known.get(one.customerId)?.prc ?? null) : null,
    phone: one.customerId !== null ? (known.get(one.customerId)?.phone ?? null) : null,
    city: one.customerId !== null ? (known.get(one.customerId)?.city ?? null) : null,
    lastOn: one.lastOn,
    value: one.value,
    orders: one.orders,
  }));
}

/** Puts a doctor on the seat's list in a tier, moves them, or takes them off (tier null). */
export async function setTier(db: Database, me: Me, input: { customerId: number; tier: 1 | 2 | 3 | null }): Promise<void> {
  if (me.role !== "medrep" || me.channel?.code !== "RX") throw new Refusal(403, "not_allowed", "Only the Rx CHC keeps their doctor list.");
  const today = todayManila();
  const seat = await mySeat(db, me, today);
  if (!seat) throw new Refusal(400, "no_seat", "You are not in a seat yet: ask HR to put you in one.");
  const [doctor] = await rows<{ kind: string }>(db, sql`select kind from customer where id = ${input.customerId} and active`);
  if (doctor?.kind !== "doctor") throw new Refusal(400, "invalid", "Only doctors go on the doctor list.", "customerId");
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update doctor_list set ended_at = now(), ended_by = ${me.id} where seat_id = ${seat.id} and customer_id = ${input.customerId} and ended_at is null`,
    );
    if (input.tier)
      await tx.execute(
        sql`insert into doctor_list (seat_id, customer_id, tier, set_by) values (${seat.id}, ${input.customerId}, ${input.tier}, ${me.id})`,
      );
  });
}

/** The Country Mentor's field team: each Rx CHC under them with the month so far (doctors on
 *  the list, coverage, visits done of due, new prescribing doctors, PAP letters, care groups
 *  enrolled and gone quiet), worst coverage first. */
export async function rxField(db: Database, me: Me): Promise<RxField> {
  if (!["manager", "team_lead", "ceo", "admin"].includes(me.role)) throw new Refusal(403, "not_allowed", "The field team is the heads' view.");
  const today = todayManila();
  const first = `${today.slice(0, 7)}-01`;
  const { seatIds } = await teamSeats(db, me, me.unit ?? null);
  const people = seatIds.length
    ? await rows<{ personId: number; name: string; seatId: number; seat: string; area: string | null }>(
        db,
        sql`select distinct on (h.person_id) h.person_id::int as "personId", p.name, s.id::int as "seatId", s.title as seat, a.name as area
          from seat s join seat_holder h on h.seat_id = s.id and ${inForce("h", today)} join person p on p.id = h.person_id
            left join area a on a.id = s.area_id left join channel ch on ch.id = a.channel_id
            join org_unit u on u.id = s.unit_id
          where s.id in (${sql.join(seatIds.map((id) => sql`${id}`), sql`, `)}) and s.module = 'medrep' and not s.lead
            and coalesce(ch.code, (select c2.code from channel c2 where c2.id = p.channel_id)) = 'RX'
          order by h.person_id, (h.kind = 'holder') desc, h.starts_on desc`,
      )
    : [];
  const out = await Promise.all(
    people.map(async (one) => {
      const [{ values }, [list]] = await Promise.all([
        measure(db, one.personId, RECIPES.rx, today.slice(0, 7), today, true),
        rows<{ listed: number; due: number; done: number; enrolled: number; quiet: number }>(
          db,
          sql`select count(*)::int as listed,
              coalesce(sum(case l.tier when 1 then 4 when 2 then 2 else 1 end), 0)::int as due,
              coalesce(sum(least(case l.tier when 1 then 4 when 2 then 2 else 1 end,
                (select count(*) from visit v where v.customer_id = l.customer_id and v.person_id = ${one.personId} and v.status = 'done' and v.day >= ${first}::date))), 0)::int as done,
              (select count(*) from care_group g where g.enrolled_by = ${one.personId}
                and date_trunc('month', g.enrolled_at at time zone 'Asia/Manila') = date_trunc('month', ${today}::date))::int as enrolled,
              (select count(*) from care_group g where g.enrolled_by = ${one.personId} and g.closed_at is null
                and coalesce(g.last_activity_at, g.first_contact_at, g.enrolled_at) < now() - interval '14 days')::int as quiet
            from doctor_list l where l.seat_id = ${one.seatId} and l.ended_at is null`,
        ),
      ]);
      return {
        ...one,
        listed: list?.listed ?? 0,
        visitsDue: list?.due ?? 0,
        visitsDone: list?.done ?? 0,
        coverage: values.ccf === null || values.ccf === undefined ? null : Math.round(values.ccf),
        newDoctors: values.nbd ?? 0,
        retention: values.crr === null || values.crr === undefined ? null : Math.round(values.crr),
        papApproved: values.pap ?? 0,
        groupsEnrolled: list?.enrolled ?? 0,
        groupsQuiet: list?.quiet ?? 0,
      };
    }),
  );
  out.sort((a, b) => (a.coverage ?? -1) - (b.coverage ?? -1) || a.name.localeCompare(b.name));
  return { today, rows: out };
}
