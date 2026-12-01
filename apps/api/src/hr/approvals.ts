// The CEO approves where money moves (1 Dec 2026, docs/PLAN.md 34): HR prepares, the CEO says yes
// or sends it back with a reason, and only a yes changes anything.
//   - A salary change (a new hire's first salary too): HR types it on the record or the joiner
//     form; it waits here, the record keeps the old amount until the CEO's yes.
//   - A month's payroll release: HR sends the ended month; the CEO's yes releases it as it stands
//     then (payroll.ts releaseNow).
// Everything else about people (positions, moves, leave, attendance, records) is HR's alone, said
// aloud between HR and the CEO; the activity log keeps who did what.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, lookingOnly, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { notify } from "../notify/service";
import type { Role } from "../people/roles";
import type { Me, PayApprovals } from "../types";
import { changesOf, hrEvent } from "./events";
import { HR_ROLES, HR_WRITE_ROLES } from "./people";
import { releaseNow, releaseReady } from "./payroll";

/** Who says yes: the CEO. */
export const PAY_APPROVERS: Role[] = ["ceo"];

const peso = (centavos: number | null) =>
  centavos === null ? "nothing" : `₱${(centavos / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;

async function ceoIds(db: Runner): Promise<number[]> {
  return (await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = 'ceo'`)).map((one) => one.id);
}

/** HR's salary or allowance typed for someone: it waits for the CEO (one waiting change a person;
 *  typing again replaces it). The same amount as on record asks nothing. */
export async function askPayChange(
  tx: Runner,
  me: Me,
  personId: number,
  to: { salary?: number | null; allowance?: number | null },
  why: string | null = null,
): Promise<boolean> {
  const [now] = await rows<{ name: string; salary: number | null; allowance: number | null }>(
    tx,
    sql`select p.name, e.salary, e.allowance from employee e join person p on p.id = e.person_id where e.person_id = ${personId}`,
  );
  if (!now) throw new Refusal(404, "not_found", "No such person.");
  const salary = "salary" in to && (to.salary ?? null) !== now.salary;
  const allowance = "allowance" in to && (to.allowance ?? null) !== now.allowance;
  if (!salary && !allowance) return false;
  await tx.execute(
    sql`update pay_change set status = 'withdrawn', decided_by = ${me.id}, decided_at = now(), answer = 'Replaced by a newer change'
      where person_id = ${personId} and status = 'waiting'`,
  );
  await tx.execute(
    sql`insert into pay_change (person_id, changes_salary, changes_allowance, salary_from, salary_to, allowance_from, allowance_to, why, asked_by)
      values (${personId}, ${salary}, ${allowance}, ${now.salary}, ${salary ? (to.salary ?? null) : null},
        ${now.allowance}, ${allowance ? (to.allowance ?? null) : null}, ${why}, ${me.id})`,
  );
  await notify(tx, {
    to: await ceoIds(tx),
    kind: "pay_change",
    title: `A salary change for ${now.name} waits for your yes`,
    body: salary ? `${peso(now.salary)} → ${peso(to.salary ?? null)} a month` : "The allowance",
    link: "/approvals",
    key: `pay-change:${personId}:${Date.now()}`,
  });
  return true;
}

/** HR sends an ended month's payroll to the CEO to release. */
export async function askRelease(db: Database, me: Me, key: string): Promise<{ asked: true; people: number; net: number }> {
  allow(me, HR_WRITE_ROLES, "send payroll to the CEO");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const ready = await releaseReady(db, key);
  return db.transaction(async (tx) => {
    const [waiting] = await rows<{ id: number }>(tx, sql`select id::int as id from pay_release_ask where month = ${key} and status = 'waiting'`);
    if (waiting) throw new Refusal(409, "waiting", "This month is already with the CEO.");
    await tx.execute(
      sql`insert into pay_release_ask (month, asked_by, people, net) values (${key}, ${me.id}, ${ready.people}, ${ready.net})`,
    );
    await notify(tx, {
      to: await ceoIds(tx),
      kind: "pay_release",
      title: `Payroll for ${key} waits for your yes to release`,
      body: `${ready.people} people · ${peso(ready.net)} net`,
      link: "/approvals",
      key: `pay-release:${key}:${Date.now()}`,
    });
    return { asked: true as const, ...ready };
  });
}

/** The waiting counts, for the CEO's To decide and menu. */
export async function payApprovalCounts(db: Database, me: Me): Promise<{ changes: number; releases: number }> {
  allow(me, PAY_APPROVERS, "approve pay");
  const [found] = await rows<{ changes: number; releases: number }>(
    db,
    sql`select (select count(*) from pay_change where status = 'waiting')::int as changes,
      (select count(*) from pay_release_ask where status = 'waiting')::int as releases`,
  );
  return found ?? { changes: 0, releases: 0 };
}

/** The approvals page: what waits, and the last 60 days' answers. HR and the CEO read it. */
export async function payApprovals(db: Database, me: Me): Promise<PayApprovals> {
  allow(me, HR_ROLES, "see pay approvals");
  const changes = await rows<PayApprovals["changes"][number]>(
    db,
    sql`select c.id::int as id, c.person_id::int as "personId", p.name, e.position, e.employee_code as "employeeCode",
        c.changes_salary as "changesSalary", c.changes_allowance as "changesAllowance",
        c.salary_from as "salaryFrom", c.salary_to as "salaryTo", c.allowance_from as "allowanceFrom", c.allowance_to as "allowanceTo",
        c.why, a.name as "askedBy", c.asked_at::text as "askedAt", c.status, d.name as "decidedBy", c.decided_at::text as "decidedAt", c.answer
      from pay_change c join person p on p.id = c.person_id left join employee e on e.person_id = c.person_id
        join person a on a.id = c.asked_by left join person d on d.id = c.decided_by
      where c.status = 'waiting' or (c.status <> 'withdrawn' and c.decided_at > now() - interval '60 days')
      order by (c.status = 'waiting') desc, coalesce(c.decided_at, c.asked_at) desc limit 200`,
  );
  const asked = await rows<Omit<PayApprovals["releases"][number], "nowPeople" | "nowNet">>(
    db,
    sql`select r.id::int as id, r.month, r.people, r.net::bigint::float8 as net, a.name as "askedBy", r.asked_at::text as "askedAt",
        r.status, d.name as "decidedBy", r.decided_at::text as "decidedAt", r.answer
      from pay_release_ask r join person a on a.id = r.asked_by left join person d on d.id = r.decided_by
      where r.status = 'waiting' or (r.status <> 'withdrawn' and r.decided_at > now() - interval '60 days')
      order by (r.status = 'waiting') desc, coalesce(r.decided_at, r.asked_at) desc limit 50`,
  );
  const releases: PayApprovals["releases"] = [];
  for (const one of asked) {
    // What it would pay now: days put right since HR sent it show here before the yes.
    const now = one.status === "waiting" ? await releaseReady(db, one.month).catch(() => null) : null;
    releases.push({ ...one, net: Number(one.net), nowPeople: now?.people ?? null, nowNet: now?.net ?? null });
  }
  const decide = PAY_APPROVERS.includes(me.role) && !lookingOnly(me);
  const withdraw = HR_WRITE_ROLES.includes(me.role) && !lookingOnly(me);
  return { changes, releases, can: { decide, withdraw } };
}

/** The CEO's yes (the record takes the new amount, in HR's trail) or a send-back with a reason. */
export async function decidePayChange(
  db: Database,
  me: Me,
  id: number,
  input: { approve: boolean; answer?: string | null },
): Promise<void> {
  allow(me, PAY_APPROVERS, "approve salary changes");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const answer = input.answer?.trim() || null;
  if (!input.approve && !answer) throw new Refusal(400, "invalid", "Say why it goes back.", "answer");
  await db.transaction(async (tx) => {
    const [found] = await rows<{
      personId: number;
      name: string;
      askedBy: number;
      changesSalary: boolean;
      changesAllowance: boolean;
      salaryTo: number | null;
      allowanceTo: number | null;
      salaryNow: number | null;
      allowanceNow: number | null;
    }>(
      tx,
      sql`update pay_change c set status = ${input.approve ? "approved" : "sent_back"}, decided_by = ${me.id}, decided_at = now(), answer = ${answer}
        from person p, employee e where c.id = ${id} and c.status = 'waiting' and p.id = c.person_id and e.person_id = c.person_id
        returning c.person_id::int as "personId", p.name, c.asked_by::int as "askedBy", c.changes_salary as "changesSalary",
          c.changes_allowance as "changesAllowance", c.salary_to as "salaryTo", c.allowance_to as "allowanceTo",
          e.salary as "salaryNow", e.allowance as "allowanceNow"`,
    );
    if (!found) throw new Refusal(409, "decided", "This change isn't waiting any more.");
    if (input.approve) {
      const after: Record<string, number | null> = {};
      if (found.changesSalary) after.salary = found.salaryTo;
      if (found.changesAllowance) after.allowance = found.allowanceTo;
      await tx.execute(
        sql`update employee set
            salary = ${found.changesSalary ? sql`${found.salaryTo}` : sql`salary`},
            allowance = ${found.changesAllowance ? sql`${found.allowanceTo}` : sql`allowance`},
            updated_at = now(), updated_by = ${me.id}
          where person_id = ${found.personId}`,
      );
      const changes = changesOf({ salary: found.salaryNow, allowance: found.allowanceNow }, after);
      if (changes.length) await hrEvent(tx, found.personId, me.id, "record", "Pay changed, approved by the CEO", changes);
    }
    await notify(tx, {
      to: [found.askedBy],
      kind: "pay_change",
      title: input.approve ? `${found.name}'s salary change is approved` : `${found.name}'s salary change came back`,
      body: answer,
      link: "/approvals",
      key: `pay-change-answer:${id}`,
    });
  });
}

/** The CEO's yes releases the month as it stands now; or it goes back with a reason. */
export async function decideRelease(
  db: Database,
  me: Me,
  id: number,
  input: { approve: boolean; answer?: string | null },
): Promise<{ people: number; net: number } | null> {
  allow(me, PAY_APPROVERS, "release payroll");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const answer = input.answer?.trim() || null;
  if (!input.approve && !answer) throw new Refusal(400, "invalid", "Say why it goes back.", "answer");
  return db.transaction(async (tx) => {
    const [found] = await rows<{ month: string; askedBy: number }>(
      tx,
      sql`update pay_release_ask set status = ${input.approve ? "approved" : "sent_back"}, decided_by = ${me.id}, decided_at = now(), answer = ${answer}
        where id = ${id} and status = 'waiting' returning month, asked_by::int as "askedBy"`,
    );
    if (!found) throw new Refusal(409, "decided", "This payroll isn't waiting any more.");
    const released = input.approve ? await releaseNow(tx, me.id, found.month) : null;
    await notify(tx, {
      to: [found.askedBy],
      kind: "pay_release",
      title: input.approve ? `Payroll for ${found.month} is released` : `Payroll for ${found.month} came back`,
      body: answer,
      link: `/hr/payroll?month=${found.month}`,
      key: `pay-release-answer:${id}`,
    });
    return released;
  });
}

/** HR takes back what it sent, before the CEO answers. */
export async function withdrawPay(db: Database, me: Me, what: "change" | "release", id: number): Promise<void> {
  allow(me, HR_WRITE_ROLES, "take back a pay approval");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const table = what === "change" ? sql`pay_change` : sql`pay_release_ask`;
  const done = await rows<{ id: number }>(
    db,
    sql`update ${table} set status = 'withdrawn', decided_by = ${me.id}, decided_at = now(), answer = 'Taken back by HR'
      where id = ${id} and status = 'waiting' returning id::int as id`,
  );
  if (!done.length) throw new Refusal(409, "decided", "It isn't waiting any more.");
}
