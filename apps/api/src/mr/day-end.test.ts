// A day left open ends by itself at midnight (Aryan, 29 Nov 2026: "a day never stopped: no telling
// anyone, it simply turns off by itself at midnight"). A field day nobody stopped and a desk start
// left open are closed by the server's timer (no one presses anything), marked so, nobody told; every
// page reads the day as ended, before the timer runs too; today's open day is left alone.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { endDaysLeftOpen } from "./day-end";
import { type DayReport, ENDED_BY_ITSELF, type LeadQueue, type TeamToday } from "./words";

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
/** A Manila clock time on a day, as a moment, written as the API writes one. */
const at = (day: string, time: string) => new Date(`${day}T${time}:00+08:00`).toISOString().replace(".000Z", "Z");

let yesterday = "";
let today = "";
let sarla = 0;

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
  today = todayManila();
  yesterday = addDays(today, -1);
  sarla = (await rows<{ id: number }>(db, sql`select id::int as id from person where role = 'management' and active order by id limit 1`))[0]?.id as number;

  // Ryan started working yesterday at 8:00, closed a call at 10:30, and never stopped; he started
  // today too, still working.
  const [day] = await rows<{ id: number }>(
    db,
    sql`insert into field_day (person_id, day, work_type, cities, started_at)
      values (${ids.ryan}, ${yesterday}::date, 'hq', '{Pasay}', ${at(yesterday, "08:00")}::timestamptz) returning id::int as id`,
  );
  await db.execute(sql`insert into field_day_event (day_id, kind, at) values (${day?.id}, 'start', ${at(yesterday, "08:00")}::timestamptz)`);
  const [doctor] = await rows<{ id: number }>(
    db,
    sql`insert into customer (name, kind, city, added_by) values ('Dr. Day End', 'doctor', 'Pasay', ${ids.ryan}) returning id::int as id`,
  );
  await db.execute(
    sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
      values (${ids.ryan}, ${doctor?.id}, ${yesterday}::date, 'done', ${at(yesterday, "10:00")}::timestamptz,
        ${at(yesterday, "10:30")}::timestamptz, ${ids.ryan})`,
  );
  await db.execute(
    sql`insert into field_day (person_id, day, work_type, cities) values (${ids.ryan}, ${today}::date, 'hq', '{Pasay}')`,
  );
  // A Management person started on the desk's common screen yesterday and today, neither stopped.
  await db.execute(
    sql`insert into desk_shift (person_id, desk, started_at, started_by) values
      (${sarla}, 'management', ${at(yesterday, "09:00")}::timestamptz, ${sarla}),
      (${sarla}, 'management', now(), ${sarla})`,
  );
});

describe("a day left open", () => {
  it("reads as ended by itself at midnight on every page, even before the timer runs", async () => {
    const report = await read<DayReport>("daniel", `/api/mr/day/report?person=${ids.ryan}&day=${yesterday}`);
    expect(report.state).toMatchObject({ endedByItself: true, endedAt: at(today, "00:00") });
    // Its hours run to the last thing done (the call closed at 10:30), never to midnight.
    expect(report.workedTo).toBe(at(yesterday, "10:30"));
    expect(report.workedMinutes).toBe(150);
    expect(report.can.send).toBe(false);
    const team = await read<TeamToday>("daniel", `/api/mr/team?day=${yesterday}`);
    expect(team.people.find((one) => one.id === ids.ryan)).toMatchObject({ endedByItself: true, ended: at(today, "00:00"), onBreak: false });
    // Today's day runs on.
    const now = await read<TeamToday>("daniel", "/api/mr/team");
    expect(now.people.find((one) => one.id === ids.ryan)).toMatchObject({ ended: null, endedByItself: false });
  });

  it("is ended by the timer at the midnight after it, marked so, its report not sent; nobody is told; today's stays open", async () => {
    const [told] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification`);
    const ended = await endDaysLeftOpen(db);
    expect(ended.fieldDays).toBeGreaterThanOrEqual(1);
    expect(ended.deskStarts).toBeGreaterThanOrEqual(1);

    const [field] = await rows<{ endedAt: string; byItself: boolean; report: string; note: string | null }>(
      db,
      sql`select to_char(d.ended_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "endedAt", d.ended_by_itself as "byItself",
          d.report_status as report,
          (select e.note from field_day_event e where e.day_id = d.id and e.kind = 'stop') as note
        from field_day d where d.person_id = ${ids.ryan} and d.day = ${yesterday}::date`,
    );
    expect(field).toEqual({ endedAt: at(today, "00:00"), byItself: true, report: "open", note: ENDED_BY_ITSELF });
    const [open] = await rows<{ endedAt: string | null; byItself: boolean }>(
      db,
      sql`select ended_at::text as "endedAt", ended_by_itself as "byItself" from field_day where person_id = ${ids.ryan} and day = ${today}::date`,
    );
    expect(open).toEqual({ endedAt: null, byItself: false });

    const shifts = await rows<{ day: string; ended: boolean; reason: string | null }>(
      db,
      sql`select to_char(started_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as day, ended_at is not null as ended, end_reason as reason
        from desk_shift where person_id = ${sarla} order by started_at`,
    );
    expect(shifts).toEqual([
      { day: yesterday, ended: true, reason: ENDED_BY_ITSELF },
      { day: today, ended: false, reason: null },
    ]);

    // Nobody is told, and the lead isn't asked to see a report that wasn't sent.
    const [after] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification`);
    expect(after?.n).toBe(told?.n);
    const queue = await read<LeadQueue>("daniel", "/api/mr/team/queue");
    expect(queue.reports.some((one) => one.personId === ids.ryan && one.day === yesterday)).toBe(false);

    // Run again: nothing more to end, nothing twice.
    expect(await endDaysLeftOpen(db)).toEqual({ fieldDays: 0, deskStarts: 0 });
    const [stops] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from field_day_event e join field_day d on d.id = e.day_id
        where d.person_id = ${ids.ryan} and d.day = ${yesterday}::date and e.kind = 'stop'`,
    );
    expect(stops?.n).toBe(1);

    // The pages read it the same after the timer as before it.
    const report = await read<DayReport>("daniel", `/api/mr/day/report?person=${ids.ryan}&day=${yesterday}`);
    expect(report.state).toMatchObject({ endedByItself: true, endedAt: at(today, "00:00") });
    expect(report.workedMinutes).toBe(150);
  });

  it("leaves a day stopped with its report as it was", async () => {
    const before = addDays(today, -2);
    await db.execute(
      sql`insert into field_day (person_id, day, work_type, cities, started_at, ended_at, report_status, sent_at)
        values (${ids.ryan}, ${before}::date, 'hq', '{Pasay}', ${at(before, "08:00")}::timestamptz, ${at(before, "17:00")}::timestamptz,
          'sent', ${at(before, "17:00")}::timestamptz)`,
    );
    await endDaysLeftOpen(db);
    const report = await read<DayReport>("daniel", `/api/mr/day/report?person=${ids.ryan}&day=${before}`);
    expect(report.state).toMatchObject({ endedByItself: false, endedAt: at(before, "17:00") });
    expect(report.workedTo).toBeNull();
    expect(report.workedMinutes).toBe(540);
  });
});
