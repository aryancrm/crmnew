// Sales incentives (20 Dec 2026, Aryan, asked whether sellers earn an incentive the CRM should count:
// "yes, make that, but it is according to their KPIs"). The KPI is My KPIs' (PLAN 23): the month's
// sales without VAT against the seller's target, the very figures of kpis/invoices.ts, so the
// incentive and the KPI card can never say two things.
//
//  - The CEO sets the slabs, from a month on (this month or a later one, never one gone by): "from
//    80% of target: 1% of the month's sales and/or ₱2,000". The rates are the CEO's to type; the CRM
//    starts with none, and with none nobody is shown an incentive.
//  - The highest slab reached counts for the whole month's sales (not added up slab on slab). No
//    target, no % of target, no incentive.
//  - A seller sees their own as it stands on My KPIs, with what the next slab needs.
//  - Once the month has ended, HR adds it to the next month's payroll: one line on each payslip,
//    "Sales incentive, November 2026", taxed like pay; the CEO approves that payroll's release as
//    always. Sent is final: the figures are kept as they were and the month can't be sent again.
//  - The CEO and HR see everyone's (pay is theirs); nobody else sees anyone's but their own.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, lookingOnly, Refusal } from "../http";
import { shiftMonth } from "../hr/pay-rules";
import { todayManila } from "../inventory/rules";
import { notify } from "../notify/service";
import type { Runner } from "../inventory/service";
import type { IncentiveOf, IncentivePlanInput, IncentiveRow, IncentiveSlab, IncentivesPage, Me, Role } from "../types";
import { salesByPerson } from "./invoices";

export const INCENTIVE_READ_ROLES: Role[] = ["ceo", "hr"];
const PLAN_ROLES: Role[] = ["ceo"];
const SEND_ROLES: Role[] = ["hr"];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const lastOf = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
export const monthWords = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });

/** What one slab pays on a month's sales (centavos, rounded once). */
export const slabPays = (slab: IncentiveSlab, sales: number) => Math.round((sales * slab.salesBps) / 10_000) + slab.fixed;

/** A seller's incentive from their sales and target by the slabs (lowest "from %" first). */
export function incentiveOf(slabs: IncentiveSlab[], sales: number, target: number): IncentiveOf | null {
  if (!slabs.length || target <= 0) return null;
  const percent = Math.round((sales / target) * 1000) / 10;
  const sorted = [...slabs].sort((a, b) => a.fromPercent - b.fromPercent);
  const reached = [...sorted].reverse().find((slab) => percent >= slab.fromPercent) ?? null;
  const following = sorted.find((slab) => slab.fromPercent > percent) ?? null;
  let next: IncentiveOf["next"] = null;
  if (following) {
    // The sales the next slab needs (its "from %" of target, rounded up to the centavo), and what it
    // would pay on them.
    const needed = Math.ceil((target * following.fromPercent) / 100);
    next = { fromPercent: following.fromPercent, amount: slabPays(following, Math.max(needed, sales)), salesNeeded: Math.max(0, needed - sales) };
  }
  return { amount: reached ? slabPays(reached, sales) : 0, reached: reached?.fromPercent ?? null, next };
}

type PlanRow = { id: number; startsOn: string; slabs: IncentiveSlab[] };

async function plansFrom(db: Runner): Promise<PlanRow[]> {
  const found = await rows<{ id: number; startsOn: string; fromPercent: number | null; salesBps: number | null; fixed: number | null }>(
    db,
    sql`select p.id::int as id, to_char(p.starts_on, 'YYYY-MM') as "startsOn", s.from_percent::float8 as "fromPercent",
        s.sales_bps::int as "salesBps", s.fixed::int as fixed
      from incentive_plan p left join incentive_slab s on s.plan_id = p.id
      where p.replaced_at is null order by p.starts_on, s.from_percent`,
  );
  const plans = new Map<number, PlanRow>();
  for (const one of found) {
    const plan = plans.get(one.id) ?? { id: one.id, startsOn: one.startsOn, slabs: [] };
    if (one.fromPercent != null) plan.slabs.push({ fromPercent: one.fromPercent, salesBps: one.salesBps ?? 0, fixed: one.fixed ?? 0 });
    plans.set(one.id, plan);
  }
  return [...plans.values()];
}

/** The plan counting for a month: the latest one started by then. */
export async function planFor(db: Runner, month: string): Promise<PlanRow | null> {
  const plans = await plansFrom(db);
  return [...plans].reverse().find((plan) => plan.startsOn <= month) ?? null;
}

/** My KPIs' incentive line for one seller. */
export async function myIncentive(db: Runner, month: string, sales: number, target: number | null): Promise<IncentiveOf | null> {
  if (!target) return null;
  const plan = await planFor(db, month);
  return plan ? incentiveOf(plan.slabs, sales, target) : null;
}

/** The seat a person held in the month (its latest), e.g. "Hospital CHC". */
const seatOf = (person: SQL, from: string, upTo: string) =>
  sql`(select s.title from seat_holder h join seat s on s.id = h.seat_id where h.person_id = ${person} and h.kind = 'holder'
    and h.starts_on <= ${upTo}::date and (h.ends_on is null or h.ends_on >= ${from}::date)
    order by h.starts_on desc, h.id desc limit 1)`;

/** The month's sellers: everyone with a target that month, their sales, %, slab and amount. */
async function workOut(db: Database, month: string, upTo: string, slabs: IncentiveSlab[]): Promise<{ rows: IncentiveRow[]; noTarget: number }> {
  const first = `${month}-01`;
  const [targets, sales] = await Promise.all([
    rows<{ personId: number; name: string; target: number; seat: string | null }>(
      db,
      sql`select t.person_id::int as "personId", p.name, t.amount::float8 as target,
          ${seatOf(sql`t.person_id`, first, upTo)} as seat
        from sales_target t join person p on p.id = t.person_id
        where t.month = ${first}::date order by p.name`,
    ),
    salesByPerson(db, first, upTo),
  ]);
  const withTarget = targets.filter((one) => one.target > 0);
  const out = withTarget.map((one) => {
    const sold = sales.get(one.personId)?.sales ?? 0;
    const figure = incentiveOf(slabs, sold, one.target);
    return {
      personId: one.personId,
      name: one.name,
      seat: one.seat,
      sales: sold,
      target: one.target,
      percent: Math.round((sold / one.target) * 1000) / 10,
      reached: figure?.reached ?? null,
      amount: figure?.amount ?? 0,
      paid: null,
    } satisfies IncentiveRow;
  });
  // Highest % first: who earns most is read first.
  out.sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
  return { rows: out, noTarget: targets.length - withTarget.length };
}

/** GET /api/incentives?month=: the CEO's and HR's page for one month. */
export async function incentivesPage(db: Database, me: Me, asked?: string | null): Promise<IncentivesPage> {
  allow(me, INCENTIVE_READ_ROLES, "see the sales incentives");
  const today = todayManila();
  const now = today.slice(0, 7);
  const month = asked && MONTH.test(asked) ? asked : now;
  if (month > now) throw new Refusal(400, "invalid", "That month has not started yet.", "month");
  const running = month === now;
  const upTo = running ? today : lastOf(month);
  const plans = await plansFrom(db);
  const plan = [...plans].reverse().find((one) => one.startsOn <= month) ?? null;
  const coming = plans.find((one) => one.startsOn > now) ?? null;
  const sentRows = await rows<IncentiveRow & { at: string; by: string; payMonth: string }>(
    db,
    sql`select x.person_id::int as "personId", p.name, ${seatOf(sql`x.person_id`, `${month}-01`, lastOf(month))} as seat,
        x.sales::float8 as sales, x.target::float8 as target,
        x.percent::float8 as percent, x.from_percent::float8 as reached, x.amount::bigint::float8 as amount,
        -- On the payroll's line; but a payslip is made only for someone whose salary is on record.
        case when (select a.removed_at from pay_adjustment a where a.id = x.pay_adjustment_id) is not null then 'removed'
          when x.pay_adjustment_id is not null and (select e.salary from employee e where e.person_id = x.person_id) is null then 'no_salary'
          when x.pay_adjustment_id is not null then 'on_payroll' when x.amount > 0 then 'not_employed' end as paid,
        x.sent_at::text as at, b.name as by, x.pay_month as "payMonth"
      from incentive_payout x join person p on p.id = x.person_id join person b on b.id = x.sent_by
      where x.month = ${month} order by x.percent desc, p.name`,
  );
  const sent = sentRows[0] ? { at: sentRows[0].at, by: sentRows[0].by, payMonth: sentRows[0].payMonth } : null;
  const worked = sent
    ? {
        rows: sentRows.map(({ at: _a, by: _b, payMonth: _p, ...row }) => row),
        noTarget:
          (
            await rows<{ count: number }>(
              db,
              sql`select count(*)::int as count from sales_target where month = ${`${month}-01`}::date and amount = 0`,
            )
          )[0]?.count ?? 0,
      }
    : await workOut(db, month, upTo, plan?.slabs ?? []);
  const payMonth = shiftMonth(month, 1);
  const [released] = await rows<{ id: number }>(db, sql`select id::int as id from pay_run where month = ${payMonth}`);
  const hr = allowedTo(me, SEND_ROLES, "add the incentives to the payroll") && !lookingOnly(me);
  const whyNotSend = sent
    ? null
    : running
      ? `${monthWords(month)} is still running; it can be added to ${monthWords(payMonth)}'s payroll once it ends.`
      : !plan
        ? "No incentive slabs counted for this month."
        : released
          ? `${monthWords(payMonth)}'s payroll is already released.`
          : !worked.rows.some((one) => one.amount > 0)
            ? "Nobody reached a slab this month."
            : null;
  return {
    month,
    today,
    running,
    plan: plan ? { startsOn: plan.startsOn, slabs: plan.slabs } : null,
    coming: coming && coming.id !== plan?.id ? { startsOn: coming.startsOn, slabs: coming.slabs } : null,
    rows: worked.rows,
    noTarget: worked.noTarget,
    total: worked.rows.reduce((sum, one) => sum + one.amount, 0),
    sent,
    can: { setPlan: allowedTo(me, PLAN_ROLES, "set the sales incentives") && !lookingOnly(me), send: hr && !sent && !whyNotSend },
    whyNotSend: hr ? whyNotSend : null,
    before: shiftMonth(month, -1),
    after: month < now ? shiftMonth(month, 1) : null,
  };
}

/** POST /api/incentives/plan: the CEO's slabs from a month on (this month or later). An empty list
 *  means no incentive from that month. The plan it replaces is kept, marked replaced. */
export async function setIncentivePlan(db: Database, me: Me, input: IncentivePlanInput): Promise<void> {
  allow(me, PLAN_ROLES, "set the sales incentives");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const now = todayManila().slice(0, 7);
  if (!MONTH.test(input.startsOn)) throw new Refusal(400, "invalid", "Pick the month it starts.", "startsOn");
  if (input.startsOn < now) throw new Refusal(400, "invalid", "A month gone by can't be changed; pick this month or a later one.", "startsOn");
  const seen = new Set<number>();
  for (const [index, slab] of input.slabs.entries()) {
    const at = `slabs.${index}`;
    if (!(slab.fromPercent > 0 && slab.fromPercent <= 1000))
      throw new Refusal(400, "invalid", "Type the % of target, more than 0.", `${at}.fromPercent`);
    const from = Math.round(slab.fromPercent * 10) / 10;
    if (seen.has(from)) throw new Refusal(400, "invalid", `${from}% is in the list twice.`, `${at}.fromPercent`);
    seen.add(from);
    if (!Number.isInteger(slab.salesBps) || slab.salesBps < 0 || slab.salesBps > 10_000)
      throw new Refusal(400, "invalid", "The % of sales is between 0 and 100.", `${at}.salesBps`);
    if (!Number.isInteger(slab.fixed) || slab.fixed < 0 || slab.fixed > 100_000_000)
      throw new Refusal(400, "invalid", "The fixed amount is ₱0 to ₱1,000,000.", `${at}.fixed`);
    if (slab.salesBps === 0 && slab.fixed === 0)
      throw new Refusal(400, "invalid", "Give each slab a % of sales, a fixed amount, or both.", `${at}.salesBps`);
  }
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update incentive_plan set replaced_at = now(), replaced_by = ${me.id}
        where replaced_at is null and starts_on = ${`${input.startsOn}-01`}::date`,
    );
    const [plan] = await rows<{ id: number }>(
      tx,
      sql`insert into incentive_plan (starts_on, made_by) values (${`${input.startsOn}-01`}::date, ${me.id}) returning id::int as id`,
    );
    for (const slab of input.slabs)
      await tx.execute(
        sql`insert into incentive_slab (plan_id, from_percent, sales_bps, fixed)
          values (${plan?.id as number}, ${Math.round(slab.fromPercent * 10) / 10}, ${slab.salesBps}, ${slab.fixed})`,
      );
  });
}

/** POST /api/incentives/:month/send: HR adds a finished month's incentive to the next payroll. */
export async function sendIncentives(db: Database, me: Me, month: string): Promise<{ people: number; total: number; payMonth: string }> {
  allow(me, SEND_ROLES, "add the incentives to the payroll");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  if (!MONTH.test(month)) throw new Refusal(404, "not_found", "No such month.");
  const page = await incentivesPage(db, me, month);
  if (page.sent) throw new Refusal(409, "sent", `${monthWords(month)}'s incentive is already on the payroll.`);
  if (page.whyNotSend) throw new Refusal(409, "not_ready", page.whyNotSend);
  const payMonth = shiftMonth(month, 1);
  const from = `${payMonth}-01`;
  const label = `Sales incentive, ${monthWords(month)}`;
  let people = 0;
  let total = 0;
  await db.transaction(async (tx) => {
    const [released] = await rows<{ id: number }>(tx, sql`select id::int as id from pay_run where month = ${payMonth} for update`);
    if (released) throw new Refusal(409, "released", `${monthWords(payMonth)}'s payroll is already released.`);
    const [already] = await rows<{ id: number }>(tx, sql`select id::int as id from incentive_payout where month = ${month} limit 1`);
    if (already) throw new Refusal(409, "sent", `${monthWords(month)}'s incentive is already on the payroll.`);
    for (const one of page.rows) {
      let line: number | null = null;
      if (one.amount > 0) {
        const [employed] = await rows<{ id: number }>(
          tx,
          sql`select e.person_id::int as id from employee e where e.person_id = ${one.personId}
            and e.hire_date <= ${lastOf(payMonth)}::date and (e.status = 'active' or e.left_on >= ${from}::date)`,
        );
        if (employed) {
          const [made] = await rows<{ id: number }>(
            tx,
            sql`insert into pay_adjustment (month, person_id, label, kind, taxable, amount, note, made_by)
              values (${payMonth}, ${one.personId}, ${label}, 'earning', true, ${one.amount},
                ${`${one.percent}% of target; slab from ${one.reached}%`}, ${me.id})
              returning id::int as id`,
          );
          line = made?.id ?? null;
          people += 1;
          total += one.amount;
        }
      }
      await tx.execute(
        sql`insert into incentive_payout (month, person_id, sales, target, percent, from_percent, amount, pay_month, pay_adjustment_id, sent_by)
          values (${month}, ${one.personId}, ${Math.round(one.sales)}, ${Math.round(one.target)}, ${one.percent}, ${one.reached},
            ${one.amount}, ${payMonth}, ${line}, ${me.id})`,
      );
    }
    const earners = page.rows.filter((one) => one.amount > 0).map((one) => one.personId);
    if (earners.length)
      await notify(tx, {
        to: earners,
        kind: "incentive",
        title: `Your ${monthWords(month)} sales incentive is on ${monthWords(payMonth)}'s payslip`,
        link: "/me/payslips",
        key: `incentive:${month}`,
      });
  });
  return { people, total, payMonth };
}
