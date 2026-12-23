// Who has each order at Management, Finance and Dispatch: one queue for the whole desk. The desk's
// "On the desk today" list, its Take orders button and the orders shared out to those taking them
// were taken out (9 Dec 2026): an order waits for anyone at the desk, who takes it or acts on it
// (the role decides, as always). Each signs in as themselves: what is done is written in the name
// of whoever did it. The desk's figures and each person's page stay.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { logEvent } from "../orders/events";
import type { DeskPerson, DeskReport, Me } from "../types";

export type DutyDesk = "management" | "finance" | "dispatch";
export const DUTY_DESKS: DutyDesk[] = ["management", "finance", "dispatch"];

const WORDS: Record<DutyDesk, string> = { management: "Management", finance: "Finance", dispatch: "Dispatch" };
/** The statuses an order waits in at each desk, and how long it may wait there (minutes of work). */
const STATUSES: Record<DutyDesk, string[]> = {
  management: ["pending_approval"],
  finance: ["finance_check", "ready_for_invoice"],
  dispatch: ["ready_for_dispatch", "packing"],
};
const LIMIT: Record<DutyDesk, number> = { management: 4 * 60, finance: 9 * 60, dispatch: 9 * 60 };

/** The orders waiting at a desk (alias `o`), and the column naming who has each in hand. */
const AT_DESK: Record<DutyDesk, SQL> = {
  // Every order waiting for approval, a PAP case's too (Aryan, 22 Nov: PAP has no head).
  management: sql`(o.status = 'pending_approval')`,
  finance: sql`o.status in ('finance_check', 'ready_for_invoice')`,
  dispatch: sql`o.status in ('ready_for_dispatch', 'packing')`,
};
const OWNER: Record<DutyDesk, SQL> = { management: sql.raw("manage_by"), finance: sql.raw("finance_by"), dispatch: sql.raw("dispatch_by") };
const OWNER_AT: Record<DutyDesk, SQL> = {
  management: sql.raw("manage_by_at"),
  finance: sql.raw("finance_by_at"),
  dispatch: sql.raw("dispatch_by_at"),
};

/** A start still open today (Manila): yesterday's left open counts as over. */
const STARTED_TODAY = sql`s.ended_at is null and (s.started_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date`;

/** Finance's own "I'll take it" / "Take over" / "Let go" on one order (Management's is handleOrder). */
export async function takeFinanceOrder(db: Database, me: Me, orderId: number, release: boolean): Promise<void> {
  if (me.role !== "finance") throw new Refusal(403, "not_allowed", "Only Finance takes an order here.");
  await db.transaction(async (tx) => {
    const [order] = await rows<{ code: string; atDesk: boolean; by: number | null; name: string | null }>(
      tx,
      sql`select o.code, ${AT_DESK.finance} as "atDesk", o.finance_by::int as by, p.name
        from sales_order o left join person p on p.id = o.finance_by where o.id = ${orderId} for update of o`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    if (!order.atDesk) throw new Refusal(409, "not_now", `${order.code} isn't with Finance now. Reload it.`);
    if (release) {
      if (order.by !== me.id) return;
      await tx.execute(sql`update sales_order set finance_by = null, finance_by_at = null where id = ${orderId}`);
      await tx.execute(
        sql`insert into order_assignment (order_id, desk, person_id, how, by_person) values (${orderId}, 'finance', ${me.id}, 'released', ${me.id})`,
      );
      await logEvent(tx, orderId, me, "note", `${me.name} let it go: anyone in Finance can take it.`);
      return;
    }
    if (order.by === me.id) return;
    await tx.execute(sql`update sales_order set finance_by = ${me.id}, finance_by_at = now() where id = ${orderId}`);
    await tx.execute(
      sql`insert into order_assignment (order_id, desk, person_id, how, by_person) values (${orderId}, 'finance', ${me.id}, 'took', ${me.id})`,
    );
    await logEvent(tx, orderId, me, "note", order.by ? `${me.name} took it over from ${order.name}.` : `${me.name} is handling it.`);
  });
}

/**
 * Each of the desk's people over some days (Aryan, 18 Nov: "every person's data"): how long they
 * were started, how many orders they were given and took over, what they did with the ones they
 * moved on (approved / checked, sent back, held, rejected), how long each took them from when it
 * was theirs (working minutes; from when it reached the desk if it was never given), how many went
 * past the desk's limit, and what they have open now.
 */
export async function deskReport(
  db: Database,
  me: Me,
  desk: DutyDesk,
  asked: { from?: string | null; to?: string | null },
): Promise<DeskReport> {
  if (![desk, "admin", "ceo"].includes(me.role))
    throw new Refusal(403, "not_allowed", `${WORDS[desk]}'s figures are for ${WORDS[desk]}.`);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const isDay = (value?: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const from = isDay(asked.from) ? (asked.from as string) : today;
  const to = isDay(asked.to) ? (asked.to as string) : today;
  if (from > to) throw new Refusal(400, "invalid", "The first day comes after the last one.", "from");
  const statuses = STATUSES[desk];
  const inDesk = sql.join(statuses.map((one) => sql`${one}`), sql`, `);
  const limit = LIMIT[desk];
  const day = (column: SQL) => sql`(${column} at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date`;
  const people = await rows<DeskReport["people"][number]>(
    db,
    sql`with moved as (
        -- Each time an order left the desk in these days: who moved it on, where it went, how long it was theirs.
        select st.order_id, st.left_at,
          (select e.by_person from order_event e where e.order_id = st.order_id
            and e.at between st.left_at - interval '15 seconds' and st.left_at + interval '15 seconds'
            order by abs(extract(epoch from e.at - st.left_at)), e.id limit 1) as by_person,
          -- The step it went to: a later one (never the step itself, entered and left in one clock tick).
          (select st2.status from order_step st2 where st2.order_id = st.order_id and st2.id > st.id and st2.entered_at >= st.left_at
            order by st2.entered_at, st2.id limit 1) as went,
          st.entered_at
        from order_step st join sales_order o on o.id = st.order_id
        where st.status in (${inDesk}) and st.left_at is not null and ${day(sql`st.left_at`)}
      ), acted as (
        select m.*, work_minutes(greatest(m.entered_at, coalesce((select max(a.at) from order_assignment a
            where a.order_id = m.order_id and a.desk = ${desk} and a.person_id = m.by_person and a.how in ('given', 'took') and a.at <= m.left_at), m.entered_at)), m.left_at) as minutes
        from moved m where m.by_person is not null
      )
      select p.id::int as id, p.name,
        coalesce((select round(sum(extract(epoch from least(coalesce(s.ended_at, now()), (${to}::date + 1)::timestamp at time zone 'Asia/Manila')
            - greatest(s.started_at, ${from}::date::timestamp at time zone 'Asia/Manila')) / 3600)::numeric, 1)
          from desk_shift s where s.person_id = p.id and s.desk = ${desk}
            and s.started_at < (${to}::date + 1)::timestamp at time zone 'Asia/Manila'
            and coalesce(s.ended_at, now()) > ${from}::date::timestamp at time zone 'Asia/Manila'), 0)::float8 as hours,
        -- Given to them and kept (not moved on to someone else afterwards to even the load).
        (select count(distinct a.order_id) from order_assignment a where a.person_id = p.id and a.desk = ${desk} and a.how = 'given' and ${day(sql`a.at`)}
          and not exists (select 1 from order_assignment b where b.order_id = a.order_id and b.desk = a.desk and b.at > a.at
            and b.person_id <> p.id and b.how in ('given', 'took')))::int as given,
        (select count(*) from order_assignment a where a.person_id = p.id and a.desk = ${desk} and a.how = 'took' and ${day(sql`a.at`)})::int as took,
        (select count(*) from acted x where x.by_person = p.id and x.went in ('finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing', 'shipped'))::int as done,
        -- Dispatch's two steps apart (29 Nov, the office pages' check: "Packed or shipped 66" was 33
        -- orders each counted twice, once packed and once shipped): together they make "done".
        (select count(*) from acted x where x.by_person = p.id and x.went = 'packing')::int as packed,
        (select count(*) from acted x where x.by_person = p.id and x.went = 'shipped')::int as shipped,
        (select count(*) from acted x where x.by_person = p.id and x.went = 'draft')::int as "sentBack",
        (select count(*) from acted x where x.by_person = p.id and x.went in ('on_hold', 'exception'))::int as held,
        (select count(*) from acted x where x.by_person = p.id and x.went = 'cancelled')::int as rejected,
        (select percentile_cont(0.5) within group (order by x.minutes) from acted x where x.by_person = p.id)::float8 as "medianMinutes",
        (select count(*) from acted x where x.by_person = p.id and x.minutes > ${limit})::int as late,
        (select count(*) from sales_order o where ${AT_DESK[desk]} and o.${OWNER[desk]} = p.id)::int as open
      from person p where p.active and p.role = ${desk} order by p.name`,
  );
  return { desk, from, to, limitMinutes: limit, people };
}

/**
 * One of the desk's people over some days (Aryan, 18 Nov: "click a name and see everything they
 * did"): their figures, the orders they have now, and every order they moved on — approved or
 * checked, sent back, held, rejected — with how long each took them from when it was theirs.
 */
export async function deskPerson(
  db: Database,
  me: Me,
  desk: DutyDesk,
  personId: number,
  asked: { from?: string | null; to?: string | null },
): Promise<DeskPerson> {
  const report = await deskReport(db, me, desk, asked);
  const figures = report.people.find((one) => one.id === personId);
  if (!figures) throw new Refusal(404, "not_found", `That person isn't in ${WORDS[desk]}.`);
  const statuses = STATUSES[desk];
  const inDesk = sql.join(statuses.map((one) => sql`${one}`), sql`, `);
  const day = (column: SQL) =>
    sql`(${column} at time zone 'Asia/Manila')::date between ${report.from}::date and ${report.to}::date`;
  const [[person], open, done] = await Promise.all([
    rows<{ title: string | null; startedAt: string | null }>(
      db,
      sql`select p.title, (select to_char(s.started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from desk_shift s
          where s.person_id = p.id and s.desk = ${desk} and ${STARTED_TODAY} order by s.started_at limit 1) as "startedAt"
        from person p where p.id = ${personId}`,
    ),
    rows<DeskPerson["open"][number]>(
      db,
      sql`select o.id::int as id, o.code, c.name as customer, o.total::bigint::float8 as total, o.status,
          to_char(coalesce(o.${OWNER_AT[desk]}, o.status_since) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as since
        from sales_order o join customer c on c.id = o.customer_id
        where ${AT_DESK[desk]} and o.${OWNER[desk]} = ${personId} order by o.status_since nulls last`,
    ),
    rows<DeskPerson["done"][number]>(
      db,
      sql`with moved as (
          select st.order_id, st.left_at, st.entered_at,
            (select e.by_person from order_event e where e.order_id = st.order_id
              and e.at between st.left_at - interval '15 seconds' and st.left_at + interval '15 seconds'
              order by abs(extract(epoch from e.at - st.left_at)), e.id limit 1) as by_person,
            (select st2.status from order_step st2 where st2.order_id = st.order_id and st2.id > st.id and st2.entered_at >= st.left_at
              order by st2.entered_at, st2.id limit 1) as went
          from order_step st where st.status in (${inDesk}) and st.left_at is not null and ${day(sql`st.left_at`)}
        )
        select o.id::int as id, o.code, c.name as customer, o.total::bigint::float8 as total,
          -- Dispatch's moves by their step: packed, or shipped (29 Nov).
          case when m.went = 'packing' then 'packed' when m.went = 'shipped' then 'shipped'
            when m.went in ('finance_check', 'ready_for_invoice', 'ready_for_dispatch') then 'done'
            when m.went = 'draft' then 'sent_back' when m.went in ('on_hold', 'exception') then 'held'
            when m.went = 'cancelled' then 'rejected' else 'moved' end as outcome,
          to_char(m.left_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
          work_minutes(greatest(m.entered_at, coalesce((select max(a.at) from order_assignment a where a.order_id = m.order_id
            and a.desk = ${desk} and a.person_id = ${personId} and a.how in ('given', 'took') and a.at <= m.left_at), m.entered_at)), m.left_at)::int as minutes
        from moved m join sales_order o on o.id = m.order_id join customer c on c.id = o.customer_id
        where m.by_person = ${personId} order by m.left_at desc limit 300`,
    ),
  ]);
  return {
    desk,
    from: report.from,
    to: report.to,
    limitMinutes: report.limitMinutes,
    person: { id: personId, name: figures.name, title: person?.title ?? null, startedAt: person?.startedAt ?? null },
    figures,
    open,
    done,
  };
}
