// HR's dashboard (4 Dec 2026): HR's Home, its whole day on one page. The people (working, joining,
// left, records with details missing, vacant seats), today (in, on leave), what waits for HR
// (leave, forms, attendance fixes, sign-ups), this month's payroll, and what comes in the next
// weeks (starters, holidays, approved leave). Built from the same figures HR's pages show, so a
// number here always matches the page it opens.

import { sql } from "drizzle-orm";
import { waitingCount } from "../account/sign-up";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { todayManila } from "../inventory/rules";
import type { HrDesk, LeaveKind, Me } from "../types";
import { peopleOverview } from "./overview";
import { HR_WRITE_ROLES, hrPeople } from "./people";
import { payrollList } from "./payroll";
import { hrQueue } from "./queue";

const AHEAD_DAYS = 30;
const LEAVE_AHEAD_DAYS = 7;

export async function hrDesk(db: Database, me: Me): Promise<HrDesk> {
  allow(me, HR_WRITE_ROLES, "see HR's dashboard");
  const today = todayManila();
  const [overview, people, queue, signUps, payroll] = await Promise.all([
    peopleOverview(db, me),
    hrPeople(db, me, { stage: "joining" }),
    hrQueue(db, me),
    waitingCount(db, me),
    payrollList(db, me),
  ]);
  const holidays = await rows<HrDesk["comingUp"]["holidays"][number]>(
    db,
    sql`select to_char(day, 'YYYY-MM-DD') as day, name, kind from holiday
      where active and day between ${today}::date and ${today}::date + ${AHEAD_DAYS}::int
      order by day limit 8`,
  );
  const leave = await rows<{ id: number; personId: number; name: string; kind: LeaveKind; from: string; to: string }>(
    db,
    sql`select l.id::int as id, p.id::int as "personId", p.name, l.kind,
        to_char(l.from_day, 'YYYY-MM-DD') as "from", to_char(l.to_day, 'YYYY-MM-DD') as "to"
      from person_leave l join person p on p.id = l.person_id
      where l.status = 'approved' and p.active and p.role not in ('admin', 'ceo')
        and l.to_day >= ${today}::date and l.from_day <= ${today}::date + ${LEAVE_AHEAD_DAYS}::int
      order by l.from_day, p.name limit 12`,
  );
  const thisMonth = payroll.periods.find((one) => one.key === today.slice(0, 7)) ?? null;
  const lastReady = payroll.periods.find((one) => one.status === "ready") ?? null;
  return {
    today,
    people: {
      // As the People page counts it, so the two always match.
      working: people.counts.active,
      joining: people.counts.joining,
      detailsMissing: people.counts.missing,
      vacant: overview.vacant,
      joinedThisMonth: overview.month.joiners,
      leftThisMonth: overview.month.leavers,
    },
    // "Not in yet" is of the people attendance counts (7 Dec, the review: taken from Working, it
    // counted the CEO, who never clocks in, and stood one above the Attendance page's).
    day: { in: overview.today.in, onLeave: overview.today.onLeave, staff: overview.headcount },
    waiting: {
      // What HR can decide now, as its Leave & forms badge counts.
      leave: queue.leave,
      forms: queue.forms,
      fixes: queue.fixes,
      signUps,
      payChanges: overview.payChangesWaiting,
      payrollAtCeo: overview.payrollWaiting,
    },
    payroll: {
      current: thisMonth && { key: thisMonth.key, label: thisMonth.label, status: thisMonth.status, payDay: thisMonth.payDay, people: thisMonth.people, net: thisMonth.net },
      // A month that has ended and isn't released yet: HR's next payroll to finish.
      toRelease: lastReady && lastReady.key !== thisMonth?.key ? { key: lastReady.key, label: lastReady.label, payDay: lastReady.payDay } : null,
      last: overview.payroll[0] ?? null,
    },
    comingUp: {
      starters: people.rows
        .filter((one) => one.stage === "joining")
        .sort((a, b) => a.hireDate.localeCompare(b.hireDate))
        .slice(0, 8)
        .map((one) => ({ personId: one.personId, name: one.name, position: one.position, on: one.hireDate })),
      holidays,
      leave,
    },
  };
}
