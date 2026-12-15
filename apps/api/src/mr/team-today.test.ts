// Team today, as the full check of 29 Nov found it (the three MedReps' walk and the heads'):
// "The field today" counted the visits closed of the tour plan's only ("5 of 5" beside a list of 6:
// a visit added on the day dropped out), and on a rest day the people who rested read "Absent" and
// the day "27.3% present" while Who's working said "Rest day". Now the totals carry every visit of
// the day, and each person who hasn't started says why they aren't due (a rest day, a holiday,
// leave), as Who's working reads the day; those are not counted in the day's attendance.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { attendanceDays } from "../hr/attendance";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { AttendanceToday, Me } from "../types";
import type { TeamToday, VisitList } from "./words";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const read = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} GET ${path}`).toBe(200);
  return (await response.json()) as T;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  // Ryan joined long ago, and the days looked at below are his own to work or rest.
  await db.execute(sql`update employee set hire_date = '2025-01-01'::date where person_id = ${ids.ryan}`);
  await db.execute(sql`delete from attendance where person_id = ${ids.ryan}`);
});

describe("Team today's field figures", () => {
  it("count the visits closed of every visit of the day, those added on the day too (29 Nov: 5 of 6, not 5 of 5)", async () => {
    const today = todayManila();
    const before = await read<TeamToday>("daniel", "/api/mr/team");
    const doctor = async (name: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, added_by) values (${name}, 'doctor', 'Pasay', ${ids.ryan}) returning id::int as id`,
        )
      )[0];
    const first = await doctor("Dr. Team Today Planned");
    const second = await doctor("Dr. Team Today Added");
    await db.execute(sql`insert into field_day (person_id, day, work_type, cities) values (${ids.ryan}, ${today}::date, 'hq', '{Pasay}')
      on conflict (person_id, day) do nothing`);
    // One of the tour plan, closed; one added on the day, still open.
    await db.execute(
      sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
        values (${ids.ryan}, ${first?.id}, ${today}::date, 'done', now(), now(), ${ids.ryan})`,
    );
    await db.execute(
      sql`insert into visit (person_id, customer_id, day, status, unplanned, made_by)
        values (${ids.ryan}, ${second?.id}, ${today}::date, 'planned', true, ${ids.ryan})`,
    );
    const after = await read<TeamToday>("daniel", "/api/mr/team");
    const t = after.totals;
    expect(t.planned - before.totals.planned).toBe(1);
    expect(t.visits - before.totals.visits).toBe(2);
    expect(t.done - before.totals.done).toBe(1);
    // The totals are the rows' own, the very numbers each row and the day's visits list show.
    expect(t.visits).toBe(after.people.reduce((sum, one) => sum + one.visits, 0));
    expect(t.done).toBeLessThanOrEqual(t.visits);
    // "5 of 6": the figure opens the day's visits of everyone (All, and Closed), the same count.
    const list = await read<VisitList>("daniel", `/api/mr/visits?person=all&day=${today}&kind=all`);
    expect(list.rows.length).toBe(t.visits);
    expect(list.states.closed).toBe(t.done);
    const ryan = after.people.find((one) => one.id === ids.ryan);
    expect(ryan).toMatchObject({ visits: 2, planned: 1, done: 1, off: null });
    // Started today: due, and present.
    expect(ryan?.started).toBeTruthy();
  });

  it("say Rest day, Holiday or On leave for one who isn't due and didn't start, as Who's working does, and leave them out of the day's attendance", async () => {
    const today = todayManila();
    // The last three weeks as HR reads them for Ryan: a rest day and two working days he didn't
    // start in the field.
    const worked = new Set(
      (
        await rows<{ day: string }>(
          db,
          sql`select to_char(day, 'YYYY-MM-DD') as day from field_day where person_id = ${ids.ryan}`,
        )
      ).map((one) => one.day),
    );
    const days = (await attendanceDays(db, [{ id: ids.ryan as number, hiredOn: "2025-01-01" }], addDays(today, -21), addDays(today, -1)))
      .get(ids.ryan as number)
      ?.days.filter((one) => !worked.has(one.day));
    const rest = days?.find((one) => one.kind === "rest")?.day;
    const [holiday, leave, absent] = (days ?? []).filter((one) => one.kind === "work").map((one) => one.day).reverse();
    expect(rest && holiday && leave && absent).toBeTruthy();
    await db.execute(sql`insert into holiday (day, name, kind) values (${holiday}::date, 'Team today test holiday', 'regular')`);
    await db.execute(
      // With its days, as every leave has them since 14 Dec (person_leave_day).
      sql`with l as (insert into person_leave (person_id, kind, from_day, to_day, status, made_by)
          values (${ids.ryan}, 'vl', ${leave}::date, ${leave}::date, 'approved', ${ids.daniel})
          returning id, from_day, to_day, half_day)
        insert into person_leave_day (leave_id, day, half)
          select l.id, d::date, l.half_day from l, generate_series(l.from_day, l.to_day, interval '1 day') as d`,
    );

    const cases: [string, TeamToday["people"][number]["off"], (one: AttendanceToday["people"][number]) => boolean][] = [
      [rest as string, "rest", (one) => one.today.kind === "rest"],
      [holiday as string, "holiday", (one) => one.today.kind === "holiday"],
      [leave as string, "leave", (one) => one.today.leave !== null],
      // A working day not started, no leave: still absent.
      [absent as string, null, (one) => one.today.absent],
    ];
    for (const [day, off, whosWorking] of cases) {
      const team = await read<TeamToday>("daniel", `/api/mr/team?day=${day}`);
      expect(team.day).toBe(day);
      const row = team.people.find((one) => one.id === ids.ryan);
      expect(row?.started, day).toBeNull();
      expect(row?.off, day).toBe(off);
      // Who's working reads the very same day the same way.
      const hr = await read<AttendanceToday>("daniel", `/api/hr/attendance?day=${day}`);
      const there = hr.people.find((one) => one.personId === ids.ryan);
      expect(there && whosWorking(there), `${day} on Who's working`).toBe(true);
      // Those off are counted apart: the day's attendance is of the people due at work.
      expect(team.totals.off).toBe(team.people.filter((one) => one.off).length);
      expect(team.totals.off).toBe(team.people.filter((one) => !one.started && one.off !== null).length);
      expect(team.people.filter((one) => one.started && one.off !== null)).toEqual([]);
    }
  });

  // Aryan, 29 Nov: "someone working from home isn't absent" (and official business): Team today and
  // the person's sheet say so, they aren't counted absent, and Who's working doesn't list them as
  // not in.
  it("say Work from home or Official business for one on an approved form, never Absent", async () => {
    const today = todayManila();
    const worked = new Set(
      (
        await rows<{ day: string }>(
          db,
          sql`select to_char(day, 'YYYY-MM-DD') as day from field_day where person_id = ${ids.ryan}`,
        )
      ).map((one) => one.day),
    );
    const absentDays = (await attendanceDays(db, [{ id: ids.ryan as number, hiredOn: "2025-01-01" }], addDays(today, -35), addDays(today, -1)))
      .get(ids.ryan as number)
      ?.days.filter((one) => one.absent && !worked.has(one.day))
      .map((one) => one.day);
    // Not the newest one, which the case above keeps as absent.
    const [home, business] = (absentDays ?? []).slice(0, -1);
    expect(home && business).toBeTruthy();
    const notInBefore = async (day: string) => (await read<AttendanceToday>("daniel", `/api/hr/attendance?day=${day}`)).counts.notIn;
    const before = { home: await notInBefore(home as string), business: await notInBefore(business as string) };
    const absentBefore = (await read<TeamToday>("daniel", `/api/mr/team?day=${home}`)).people.find((one) => one.id === ids.ryan)?.absent ?? 0;
    await db.execute(
      sql`insert into hr_form (person_id, kind, day, reason, status, made_by)
        values (${ids.ryan}, 'wfh', ${home}::date, 'Reports from home', 'approved', ${ids.ryan})`,
    );
    await db.execute(
      sql`insert into hr_form (person_id, kind, day, from_time, to_time, place, reason, status, made_by)
        values (${ids.ryan}, 'ob', ${business}::date, '08:00', '16:00', 'DOH office', 'Licence papers', 'approved', ${ids.ryan})`,
    );
    for (const [day, off, word] of [
      [home, "wfh", "wfh"],
      [business, "ob", "ob"],
    ] as const) {
      const team = await read<TeamToday>("daniel", `/api/mr/team?day=${day}`);
      const row = team.people.find((one) => one.id === ids.ryan);
      expect(row?.started, day).toBeNull();
      expect(row?.off, day).toBe(off);
      // Off, so not in the day's attendance: neither present nor absent, as HR counts it.
      expect(team.totals.off).toBe(team.people.filter((one) => one.off).length);
      // Who's working: the form on the day, not absent, not among those not in.
      const hr = await read<AttendanceToday>("daniel", `/api/hr/attendance?day=${day}`);
      const there = hr.people.find((one) => one.personId === ids.ryan);
      expect(there?.today).toMatchObject({ form: word, absent: false });
      expect(hr.counts.notIn, `${day} not in`).toBe(before[off === "wfh" ? "home" : "business"] - 1);
      // The field's Attendance report marks it covered, not absent.
      const month = await read<{ days: { day: string; mark: string }[] }>(
        "daniel",
        `/api/mr/reports/attendance?person=${ids.ryan}&month=${(day as string).slice(0, 7)}`,
      );
      expect(month.days.find((one) => one.day === day)?.mark, day).toBe("covered");
    }
    // This month's absences on his row drop by the days covered in that month.
    const absentAfter = (await read<TeamToday>("daniel", `/api/mr/team?day=${home}`)).people.find((one) => one.id === ids.ryan)?.absent ?? 0;
    const covered = [home, business].filter((one) => (one as string).slice(0, 7) === (home as string).slice(0, 7)).length;
    expect(absentAfter).toBe(absentBefore - covered);
  });
});
