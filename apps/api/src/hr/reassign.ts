// Reassign designation and the Administrator's pending actions (PLAN 52, UI guide, 23 Dec 2026).
//
// HR reassigns a designation (a seat): the person in it is separated (their last day, why) and a
// successor takes it from the next day, with its territory, customers, open orders and target.
// The work email belongs to the designation, so when the one who leaves had one and a successor
// takes the seat, the Administrator gets a pending action: change the mailbox password in the mail
// console, then hand the email to the successor here with a temporary password (shown once). What
// the one who left did stays under their name and Employee ID.
//
// The Admin's Dashboard also lists the accounts requiring attention: active people with no Employee
// ID or no user account, and an email used twice.

import { sql } from "drizzle-orm";
import { accountEvent } from "../account/events";
import { hashPassword } from "../auth/password";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { addDays } from "../inventory/rules";
import { clean } from "../inventory/service";
import { ACCOUNT_ROLES, change, fillSeatIn, freshPassword, ORG_CHANGE_ROLES, personLeavesIn } from "../org/service";
import type { Attention, AttentionRow, Me, PendingAction, ReassignResult } from "../types";
import { hrEvent } from "./events";
import { checkLoginEmail } from "./people";

export type ReassignInput = { reason?: string | null; lastDay?: string | null; successorId?: number | null };

export async function reassignDesignation(db: Database, me: Me, personId: number, input: ReassignInput): Promise<ReassignResult> {
  allow(me, ORG_CHANGE_ROLES, "reassign a designation");
  if (!clean(input.reason)) throw new Refusal(400, "invalid", "Select the reason.", "reason");
  if (personId === me.id) throw new Refusal(400, "invalid", "You can't reassign your own designation.");
  if (input.successorId && input.successorId === personId) throw new Refusal(400, "invalid", "Select someone else as the successor.", "successorId");
  return change(db, async (tx, today) => {
    const lastDay = input.lastDay ?? today;
    const [held] = await rows<{ seatId: number; title: string; email: string | null; name: string }>(
      tx,
      sql`select s.id::int as "seatId", s.title, lower(p.email) as email, p.name
        from seat_holder h join seat s on s.id = h.seat_id and s.active join person p on p.id = h.person_id and p.active
        where h.person_id = ${personId} and h.kind = 'holder' and h.starts_on <= ${today}::date and (h.ends_on is null or h.ends_on >= ${today}::date)
        order by h.starts_on, h.id limit 1`,
    );
    if (!held) throw new Refusal(409, "invalid", "They hold no designation to reassign.");
    if (input.successorId) {
      // A successor is an employee: no Employee ID, no designation (the UI guide's switch).
      const [emp] = await rows<{ code: string | null }>(tx, sql`select employee_code as code from employee where person_id = ${input.successorId}`);
      if (!clean(emp?.code)) throw new Refusal(400, "invalid", "The successor needs an Employee ID first.", "successorId");
    }
    await personLeavesIn(tx, me, personId, { reason: input.reason, lastDay }, today);
    let successor: string | null = null;
    let pendingActionId: number | null = null;
    if (input.successorId) {
      // The successor sits there from the day after the last day: the seat is vacant from then.
      const from = addDays(lastDay, 1);
      await fillSeatIn(tx, me, held.seatId, { personId: input.successorId, startsOn: from, reason: `Successor of ${held.name}` }, from > today ? from : today);
      const [to] = await rows<{ name: string }>(tx, sql`select name from person where id = ${input.successorId}`);
      successor = to?.name ?? null;
      if (held.email) {
        const [action] = await rows<{ id: number }>(
          tx,
          sql`insert into pending_action (kind, from_person_id, to_person_id, seat_id, email, reason, requested_by)
            values ('transfer_email', ${personId}, ${input.successorId}, ${held.seatId}, ${held.email}, ${clean(input.reason)}, ${me.id})
            returning id::int as id`,
        );
        pendingActionId = action?.id ?? null;
      }
      await hrEvent(tx, input.successorId, me.id, "move", `Successor in ${held.title} from ${from}${held.email ? `; work email ${held.email} to be transferred by the Administrator` : ""}`);
    }
    return { seat: held.title, successor, pendingActionId };
  });
}

/** The Administrator's pending actions: the open ones, then the last ten done. */
export async function pendingActions(db: Database, me: Me): Promise<PendingAction[]> {
  allow(me, ACCOUNT_ROLES, "see pending actions");
  const list = await rows<Omit<PendingAction, "from" | "to"> & { fromId: number | null; fromName: string | null; toId: number; toName: string }>(
    db,
    sql`(select a.id::int as id, a.kind, a.email, a.from_person_id::int as "fromId", f.name as "fromName", a.to_person_id::int as "toId", t.name as "toName",
          s.title as seat, a.reason, r.name as "requestedBy", a.requested_at::text as "requestedAt", d.name as "doneBy", a.done_at::text as "doneAt"
        from pending_action a join person t on t.id = a.to_person_id join person r on r.id = a.requested_by
        left join person f on f.id = a.from_person_id left join person d on d.id = a.done_by left join seat s on s.id = a.seat_id
        where a.done_at is null order by a.requested_at)
      union all
      (select a.id::int, a.kind, a.email, a.from_person_id::int, f.name, a.to_person_id::int, t.name, s.title, a.reason, r.name, a.requested_at::text, d.name, a.done_at::text
        from pending_action a join person t on t.id = a.to_person_id join person r on r.id = a.requested_by
        left join person f on f.id = a.from_person_id left join person d on d.id = a.done_by left join seat s on s.id = a.seat_id
        where a.done_at is not null order by a.done_at desc limit 10)`,
  );
  return list.map(({ fromId, fromName, toId, toName, ...one }) => ({ ...one, from: fromId ? { id: fromId, name: fromName ?? "" } : null, to: { id: toId, name: toName } }));
}

/** The Administrator transfers the work email: the mailbox password was changed in the mail console
 *  (confirmed), the email moves to the successor with a temporary password, shown once. */
export async function completeTransfer(db: Database, me: Me, id: number, input: { mailboxChanged: boolean }): Promise<{ email: string; to: string; password: string }> {
  allow(me, ACCOUNT_ROLES, "transfer a work email");
  if (!input.mailboxChanged) throw new Refusal(400, "invalid", "Change the mailbox password in the mail console first, then confirm it here.", "mailboxChanged");
  const password = freshPassword();
  const hash = await hashPassword(password);
  return change(db, async (tx) => {
    const [action] = await rows<{ email: string; fromId: number | null; toId: number; seatId: number | null; doneAt: string | null }>(
      tx,
      sql`select email, from_person_id::int as "fromId", to_person_id::int as "toId", seat_id::int as "seatId", done_at::text as "doneAt"
        from pending_action where id = ${id} for update`,
    );
    if (!action) throw new Refusal(404, "not_found", "That pending action isn't there.");
    if (action.doneAt) throw new Refusal(409, "invalid", "It was completed already.");
    const [to] = await rows<{ name: string; email: string | null; active: boolean }>(tx, sql`select name, lower(email) as email, active from person where id = ${action.toId} for update`);
    if (!to?.active) throw new Refusal(409, "invalid", "The successor isn't working here any more.");
    // The one who left lets go of it first, so the address is free.
    if (action.fromId) await tx.execute(sql`update person set email = null where id = ${action.fromId} and lower(email) = ${action.email}`);
    const email = await checkLoginEmail(tx, action.email, action.toId, action.seatId);
    await tx.execute(
      sql`update person set email = ${email}, password_hash = ${hash}, must_change_password = true, password_pending = false, failed_logins = 0, locked_until = null
        where id = ${action.toId}`,
    );
    await tx.execute(sql`delete from session where person_id = ${action.toId}`);
    if (action.fromId) await tx.execute(sql`delete from session where person_id = ${action.fromId}`);
    await tx.execute(sql`update pending_action set done_by = ${me.id}, done_at = now() where id = ${id}`);
    await accountEvent(tx, action.toId, me.id, "password_given");
    await hrEvent(tx, action.toId, me.id, "login", `Work email ${email} transferred by the Administrator`, [
      { field: "loginEmail", label: "Login email", from: to.email, to: email, hidden: false },
    ]);
    if (action.fromId)
      await hrEvent(tx, action.fromId, me.id, "login", `Work email ${email} transferred to ${to.name}`, [
        { field: "loginEmail", label: "Login email", from: email, to: null, hidden: false },
      ]);
    return { email, to: to.name, password };
  });
}


/** Accounts requiring attention: active people with no Employee ID (an employee to complete, or a
 *  non-employee account), with no user account, or sharing an email. */
export async function accountsAttention(db: Database, me: Me): Promise<Attention> {
  allow(me, ACCOUNT_ROLES, "see accounts requiring attention");
  const people = await rows<AttentionRow & { code: string | null; twice: boolean }>(
    db,
    sql`select p.id::int as id, p.name, p.role, lower(p.email) as email, e.employee_code as code,
        (p.email is not null and exists (select 1 from person o where o.active and o.id <> p.id and lower(o.email) = lower(p.email))) as twice
      from person p left join employee e on e.person_id = p.id
      where p.active order by p.name`,
  );
  const pick = ({ id, name, role, email }: AttentionRow) => ({ id, name, role, email });
  return {
    noEmployeeId: people.filter((one) => !clean(one.code)).map(pick),
    noAccount: people.filter((one) => !one.email).map(pick),
    sameEmail: people.filter((one) => one.twice).map(pick),
  };
}
