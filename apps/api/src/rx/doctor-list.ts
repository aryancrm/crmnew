// My doctors, the list (the doctor master, Aryan 29 Nov: "there should be a separate section for
// doctors, with the list of all doctors and the relevant info on each one's bar"). One bar per
// doctor: on the seat's list, added by him or of his area (as his day reads them, rx/service.ts
// dayDoctors), or bought through the seats in view in the last 12 months (a MedRep's own HQ, a
// head's team, as Headquarters reads them). Each bar: who he is, his visits this month against his
// visits a month, this month's dispense (his clinic bought) and referral (the patients he sent),
// the 12 months, the last six months, how he buys now, his refill, what is not paid yet (money paid
// in advance that Finance is checking said apart), his guarantee-letter patients, New.
//
// Every money figure is Headquarters' own: the rows of team/headquarters.ts doctorOrdersWithPending
// for the same seats, by the doctor's key, their way by wayOfSource, the months by doctor-months.ts.
// The parts of the list (To see, Refill due, Buying dropped…) are named on each bar, and each part's
// count is the bars that name it, so a count is always its list.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { awaitingPaymentSql, glOrderSql } from "../finance/dues";
import { Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { stoppedDoctors } from "../team/health";
import { hqOf } from "../team/hq-name";
import { type DoctorOrder, doctorOrdersWithPending, seatsInView, wayOfSource } from "../team/headquarters";
import type { Me, RxBuyWay, RxDay, RxDoctorBar, RxDoctorChip, RxDoctorList } from "../types";
import { byMonthAndWay, howHeBuys, monthsUpTo, type WayMonth } from "./doctor-months";
import { doctorOrders, GL_SOURCES, recordOfKey } from "./doctors";
import { dayDoctors, mySeat, TIER_VISITS } from "./service";

const ids = (list: number[]): SQL => (list.length ? sql.join(list.map((id) => sql`${id}`), sql`, `) : sql`0`);
const texts = (list: string[]): SQL => (list.length ? sql.join(list.map((one) => sql`${one}`), sql`, `) : sql`''`);
const sum = (list: { total: number }[]) => list.reduce((total, one) => total + one.total, 0);
/** Under a peso still owed is no debt to show (as My doctors said "not paid yet" before). */
const OWED_FROM = 100;
export const CHIPS: RxDoctorChip[] = ["all", "toSee", "refillDue", "dropped", "notPaid", "new", "notListed"];

type Order = DoctorOrder & { pending: number };

/** A month's way(s) from its orders. */
const wayOfMonth = (row: WayMonth | undefined): RxBuyWay | null =>
  !row || (row.dispenseOrders === 0 && row.referralOrders === 0)
    ? null
    : row.dispenseOrders > 0 && row.referralOrders > 0
      ? "both"
      : row.dispenseOrders > 0
        ? "dispense"
        : "referral";

export async function rxDoctorList(db: Database, me: Me): Promise<RxDoctorList> {
  // As his day (/api/rx/day): the prescription business's people, each his own.
  // The Rx CHCs' own list, and the Directory's Doctors for a lead or a head (Aryan, 30 Nov): the
  // doctors of their teams' HQs only ("only their own").
  const lead = me.role === "team_lead" || me.role === "manager";
  if (me.channel?.code !== "RX" && !lead) throw new Refusal(403, "not_allowed", "My doctors is the Rx CHC's list.");
  const today = todayManila();
  const month = today.slice(0, 7);
  const first = `${month}-01`;
  // Headquarters' 12 months to the day (team/headquarters.ts hqDoctors).
  const yearAgo = addDays(today, -364);
  const [seat, seatIds] = await Promise.all([
    mySeat(db, me, today),
    // The seats whose doctors one may read, as Headquarters: a MedRep's own HQ, a head's team.
    seatsInView(db, me).catch((error: unknown) => {
      if (error instanceof Refusal) return [] as number[];
      throw error;
    }),
  ]);
  const seats = ids(seatIds);
  const orders: Order[] = seatIds.length
    ? await doctorOrdersWithPending(db, seats, sql`x.day between ${yearAgo}::date and ${today}::date`)
    : [];
  const records = [...new Set(orders.map((one) => recordOfKey(one.dkey)).filter((id): id is number => id !== null))];
  const crmRefs = [...new Set(orders.filter((one) => one.origin === "crm").map((one) => one.ref))];
  const keys = [...new Set(orders.map((one) => one.dkey))];
  // A lead's or a head's Directory: every doctor whose HQ (his own or another he sits in) is one of
  // the seats in view, ordered or not.
  const hqDoctors =
    lead && seatIds.length
      ? (
          await rows<{ id: number }>(
            db,
            sql`select c.id::int as id from customer c where c.active and c.kind = 'doctor' and (
                c.area_id in (select s.area_id from seat s where s.id in (${seats}) and s.area_id is not null)
                or c.id in (select q.customer_id from customer_hq q where q.active
                  and q.area_id in (select s.area_id from seat s where s.id in (${seats}) and s.area_id is not null)))`,
          )
        ).map((one) => one.id)
      : [];
  const [day, stopped, finance, letters, firsts] = await Promise.all([
    dayDoctors(db, me, seat, today, [...new Set([...records, ...hqDoctors])]),
    // Buying dropped: To chase's own query (ordered last month, not yet this month), for these seats.
    stoppedDoctors(db, seatIds, today, null),
    // Money paid in advance that Finance hasn't checked yet (finance/dues.ts): with Finance, not owed.
    crmRefs.length
      ? rows<{ ref: number }>(
          db,
          sql`select distinct o.id::int as ref from sales_order o join invoice i on i.order_id = o.id
            where o.id in (${ids(crmRefs)}) and i.status = 'open' and i.total > i.paid and ${awaitingPaymentSql}`,
        )
      : Promise.resolve([] as { ref: number }[]),
    // This CRM's guarantee-letter orders (finance/dues.ts glOrderSql): what the agencies pay.
    crmRefs.length
      ? rows<{ ref: number }>(db, sql`select o.id::int as ref from sales_order o where o.id in (${ids(crmRefs)}) and ${glOrderSql}`)
      : Promise.resolve([] as { ref: number }[]),
    // When each doctor first ordered with us, anywhere in the company (New, as Prescriptions says it).
    keys.length
      ? rows<{ key: string; since: string }>(
          db,
          sql`select x.dkey as key, to_char(min(x.day), 'YYYY-MM-DD') as since from ${doctorOrders()} x
            where x.dkey in (${texts(keys)}) group by x.dkey`,
        )
      : Promise.resolve([] as { key: string; since: string }[]),
  ]);
  const onFile = [...new Set([...day.map((one) => one.customerId), ...records])];
  const [hospitals, cases, hqRows] = await Promise.all([
    onFile.length
      ? rows<{ id: number; hospital: string }>(
          db,
          sql`select d.id::int as id, h.name as hospital from customer d join customer h on h.id = d.works_at where d.id in (${ids(onFile)})`,
        )
      : Promise.resolve([] as { id: number; hospital: string }[]),
    // His guarantee-letter patients: the PAP cases naming him (the case's doctor) in the 12 months,
    // not closed as lost, whose order (once placed) is on these seats.
    onFile.length
      ? rows<{ id: number; n: number }>(
          db,
          sql`select l.doctor_id::int as id, count(*)::int as n from lead l left join sales_order o on o.id = l.order_id
            where l.road = 'gl' and l.doctor_id in (${ids(onFile)}) and l.state <> 'lost'
              and (l.created_at at time zone 'Asia/Manila')::date >= ${yearAgo}::date
              and (o.id is null or o.seat_id in (${seats}))
            group by l.doctor_id`,
        )
      : Promise.resolve([] as { id: number; n: number }[]),
    // Each doctor's HQs and who works each today (the Directory, 30 Nov).
    onFile.length
      ? rows<{ id: number; area: string; holder: string | null; own: boolean }>(
          db,
          sql`select x.cid::int as id, a.name as area, x.own, hp.name as holder
            from (
              select c.id as cid, c.area_id, true as own, 0::bigint as n from customer c where c.id in (${ids(onFile)}) and c.area_id is not null
              union all
              select q.customer_id, q.area_id, false, q.id from customer_hq q join customer c on c.id = q.customer_id
                where q.customer_id in (${ids(onFile)}) and q.active and q.area_id is distinct from c.area_id
            ) x join area a on a.id = x.area_id
            left join lateral (select p.name from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
                and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date)
              join person p on p.id = h.person_id and p.active
              where s.area_id = x.area_id and s.active order by h.starts_on desc, h.id desc limit 1) hp on true
            order by x.cid, x.own desc, x.n`,
        )
      : Promise.resolve([] as { id: number; area: string; holder: string | null; own: boolean }[]),
  ]);
  const hqsOf = new Map<number, RxDoctorBar["hqs"]>();
  for (const row of hqRows)
    hqsOf.set(row.id, [...(hqsOf.get(row.id) ?? []), { hq: hqOf(row.area, row.holder), holder: row.holder, own: row.own }]);

  const ordersOf = new Map<string, Order[]>();
  for (const order of orders) {
    const list = ordersOf.get(order.dkey) ?? [];
    list.push(order);
    ordersOf.set(order.dkey, list);
  }
  const sixMonths = monthsUpTo(today, 6);
  const six = byMonthAndWay(orders, sixMonths);
  const twelve = byMonthAndWay(orders, monthsUpTo(today, 12));
  const withFinance = new Set(finance.map((one) => one.ref));
  const letterRefs = new Set(letters.map((one) => one.ref));
  const byLetter = (order: Order) =>
    order.origin === "crm" ? letterRefs.has(order.ref) : (GL_SOURCES as readonly string[]).includes(order.way ?? "");
  const sinceOf = new Map(firsts.map((one) => [one.key, one.since]));
  const stoppedOf = new Map(stopped.map((one) => [one.key, one]));
  const hospitalOf = new Map(hospitals.map((one) => [one.id, one.hospital]));
  const papOf = new Map(cases.map((one) => [one.id, one.n]));

  const bar = (key: string, base: RxDay["doctors"][number] | null): RxDoctorBar => {
    const mine = ordersOf.get(key) ?? [];
    // The orders of a doctor's way (Headquarters' two lists); another Source counts in neither.
    const counted = mine.filter((one) => wayOfSource(one.way) !== null);
    const now = counted.filter((one) => one.day >= first);
    const dispense = now.filter((one) => wayOfSource(one.way) === "dispense");
    const referral = now.filter((one) => wayOfSource(one.way) === "referral");
    const customerId = base?.customerId ?? recordOfKey(key);
    const tier = base?.tier === 1 || base?.tier === 2 || base?.tier === 3 ? base.tier : null;
    const perMonth = tier ? TIER_VISITS[tier] : null;
    const buys = howHeBuys(twelve.get(key));
    const yearRows = twelve.get(key) ?? [];
    const hasDispense = counted.some((one) => wayOfSource(one.way) === "dispense");
    const hasReferral = counted.some((one) => wayOfSource(one.way) === "referral");
    let notPaid = 0;
    let finance = 0;
    let agencies = 0;
    for (const one of counted) {
      if (one.origin === "crm" && withFinance.has(one.ref)) finance += one.pending;
      else {
        notPaid += one.pending;
        if (byLetter(one)) agencies += one.pending;
      }
    }
    const since = sinceOf.get(key);
    const dropped = stoppedOf.get(key);
    const visits = base?.visits ?? 0;
    const out: RxDoctorBar = {
      key,
      customerId,
      name: base?.name ?? mine[0]?.doctor ?? key,
      prc: base?.prc ?? null,
      hospital: customerId !== null ? (hospitalOf.get(customerId) ?? null) : null,
      city: base?.city ?? null,
      phone: base?.phone ?? null,
      tier,
      perMonth,
      visits,
      lastVisit: base?.lastVisit ?? null,
      nextVisit: base?.nextVisit ?? null,
      month: {
        dispense: { value: sum(dispense), orders: dispense.length },
        // Each patient once (a patient with two orders is one patient sent).
        referral: {
          value: sum(referral),
          orders: referral.length,
          patients: new Set(referral.map((one) => (one.buyer !== null ? `b:${one.buyer}` : `${one.origin}:${one.ref}`))).size,
        },
      },
      year: sum(counted),
      months: sixMonths.map((at, index) => {
        const row = six.get(key)?.[index];
        return { month: at, dispense: row?.dispense ?? 0, referral: row?.referral ?? 0 };
      }),
      buys: {
        now: buys.now,
        before: buys.before,
        last: buys.now === "none" ? (wayOfMonth([...yearRows].reverse().find((row) => wayOfMonth(row) !== null)) ?? null) : null,
      },
      ways: hasDispense && hasReferral ? "both" : hasDispense ? "dispense" : hasReferral ? "referral" : null,
      refillOn: base?.refillOn ?? null,
      refillSet: base?.refillSet ?? false,
      usualGap: base?.usualGap ?? null,
      light: base?.light ?? "green",
      dropped: dropped ? { value: dropped.value, orders: dropped.orders } : null,
      notPaid,
      withFinance: finance,
      agencies,
      pap: customerId !== null ? (papOf.get(customerId) ?? 0) : 0,
      hqs: customerId !== null ? (hqsOf.get(customerId) ?? []) : [],
      yearPatients: new Set(
        counted
          .filter((one) => wayOfSource(one.way) === "referral")
          .map((one) => (one.buyer !== null ? `b:${one.buyer}` : `${one.origin}:${one.ref}`)),
      ).size,
      // New: his first order with us came this month, and through these seats.
      isNew: Boolean(since && since >= first && mine.some((one) => one.day >= first)),
      in: [],
    };
    out.in = CHIPS.filter((chip) => inPart(out, chip));
    return out;
  };

  const seen = new Set<string>();
  const bars: RxDoctorBar[] = [];
  for (const doctor of day) {
    const key = `cus:${doctor.customerId}`;
    seen.add(key);
    bars.push(bar(key, doctor));
  }
  // A doctor bought through the seats with no record here (a name typed on a Zoho order).
  for (const key of keys) if (!seen.has(key)) bars.push(bar(key, null));
  bars.sort(needsMeFirst);

  const listed = bars.filter((one) => one.perMonth !== null);
  const counts = Object.fromEntries(CHIPS.map((chip) => [chip, bars.filter((one) => one.in.includes(chip)).length])) as Record<RxDoctorChip, number>;
  const owing = bars.filter((one) => one.in.includes("notPaid"));
  const patientsSent = new Set(
    orders
      .filter((one) => one.day >= first && wayOfSource(one.way) === "referral")
      .map((one) => (one.buyer !== null ? `b:${one.buyer}` : `${one.origin}:${one.ref}`)),
  );
  return {
    today,
    month,
    keepsList: me.role === "medrep",
    summary: {
      doctors: bars.length,
      listed: listed.length,
      visits: {
        done: listed.reduce((total, one) => total + Math.min(one.visits, one.perMonth ?? 0), 0),
        due: listed.reduce((total, one) => total + (one.perMonth ?? 0), 0),
        four: listed.filter((one) => one.perMonth === 4).length,
        two: listed.filter((one) => one.perMonth === 2).length,
        one: listed.filter((one) => one.perMonth === 1).length,
      },
      dispense: {
        value: bars.reduce((total, one) => total + one.month.dispense.value, 0),
        orders: bars.reduce((total, one) => total + one.month.dispense.orders, 0),
        doctors: bars.filter((one) => one.month.dispense.orders > 0).length,
      },
      referral: {
        value: bars.reduce((total, one) => total + one.month.referral.value, 0),
        orders: bars.reduce((total, one) => total + one.month.referral.orders, 0),
        patients: patientsSent.size,
        byLetter: sum(orders.filter((one) => one.day >= first && wayOfSource(one.way) === "referral" && byLetter(one))),
      },
      notPaid: {
        value: owing.reduce((total, one) => total + one.notPaid, 0),
        doctors: owing.length,
        agencies: owing.reduce((total, one) => total + one.agencies, 0),
      },
    },
    counts,
    ways: {
      dispense: bars.filter((one) => one.ways === "dispense").length,
      referral: bars.filter((one) => one.ways === "referral").length,
      both: bars.filter((one) => one.ways === "both").length,
    },
    doctors: bars,
  };
}

/** Whether a doctor is in a part of the list. */
function inPart(doctor: RxDoctorBar, chip: RxDoctorChip): boolean {
  switch (chip) {
    case "all":
      return true;
    // Behind on his visits a month (the route's "behind on visits").
    case "toSee":
      return doctor.perMonth !== null && doctor.visits < doctor.perMonth;
    // The route's red: a refill due within two days, or late.
    case "refillDue":
      return doctor.light === "red";
    case "dropped":
      return doctor.dropped !== null;
    case "notPaid":
      return doctor.notPaid >= OWED_FROM;
    case "new":
      return doctor.isNew;
    case "notListed":
      return doctor.perMonth === null;
  }
}

/** The route's order (sellers/rx-route.tsx routeOf): a refill due first, then buying dropped (no
 *  order this month), then behind on visits, the list's 4 a month before its 2 and 1, the furthest
 *  behind first; then the most bought in 12 months. */
export function needsMeFirst(a: RxDoctorBar, b: RxDoctorBar): number {
  const rank = (one: RxDoctorBar) =>
    one.light === "red" ? 0 : one.light === "yellow" || one.dropped ? 1 : one.perMonth !== null && one.visits < one.perMonth ? 2 : 3;
  const behind = (one: RxDoctorBar) => (one.perMonth ?? 0) - Math.min(one.visits, one.perMonth ?? 0);
  return (
    rank(a) - rank(b) ||
    (a.tier ?? 9) - (b.tier ?? 9) ||
    behind(b) - behind(a) ||
    b.year - a.year ||
    a.name.localeCompare(b.name) ||
    a.key.localeCompare(b.key)
  );
}
