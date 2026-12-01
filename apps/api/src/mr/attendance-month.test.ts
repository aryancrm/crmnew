// The field's Attendance report counts each day as HR's attendance does (28 Nov, the walk: Marwin
// read 22 days absent on Team today → View attendance and 8 on Who's working): a day before they
// joined is not theirs to miss, their town's non-working day is a holiday, and the absent and
// present days are the same numbers as HR's month and Who's working.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { AttendanceMonth as HrMonth, AttendanceToday, Me } from "../types";
import type { AttendanceMonth as FieldMonth } from "./team";
import type { TeamToday } from "./words";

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
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

// Last month: every day of it is in the past.
const lastDay = addDays(`${todayManila().slice(0, 7)}-01`, -1);
const month = lastDay.slice(0, 7);
const joined = `${month}-10`;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "helen"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  await db.execute(sql`delete from attendance`);
  await db.execute(sql`update employee set hire_date = ${joined}::date where person_id = ${ids.ryan}`);
});

describe("the field's Attendance report", () => {
  it("counts the days as HR does: not before joining, the town's holiday off, the same absent days", async () => {
    const [record] = await rows<{ hired: string }>(
      db,
      sql`select to_char(hire_date, 'YYYY-MM-DD') as hired from employee where person_id = ${ids.ryan}`,
    );
    expect(record?.hired).toBe(joined);
    // Two working days after he joined: one his town's non-working day (Ryan works in Pasay), one he
    // was at work.
    const before = await read<HrMonth>("helen", `/api/hr/attendance/${ids.ryan}?month=${month}`);
    const working = before.days.filter((one) => one.kind === "work" && one.day > `${month}-11`).map((one) => one.day);
    const [holiday, worked] = working as [string, string];
    expect(worked).toBeTruthy();
    const added = await send("helen", "/api/hr/holidays", {
      day: holiday,
      name: "Pasay test day",
      kind: "special",
      province: "Metro Manila",
      town: "Pasay City",
    });
    expect(added.status, await added.clone().text()).toBe(200);
    await db.execute(
      sql`insert into attendance (person_id, day, time_in, in_source, last_seen)
        values (${ids.ryan}, ${worked}::date, (${worked}::date + time '08:00') at time zone 'Asia/Manila', 'hr',
          (${worked}::date + time '17:00') at time zone 'Asia/Manila')`,
    );

    const field = await read<FieldMonth>("daniel", `/api/mr/reports/attendance?month=${month}&person=${ids.ryan}`);
    const hr = await read<HrMonth>("daniel", `/api/hr/attendance/${ids.ryan}?month=${month}`);
    const mark = (day: string) => field.days.find((one) => one.day === day)?.mark;
    // Before he joined: no mark of a working day, never absent.
    expect(mark(`${month}-01`)).toBe("before");
    expect(mark(`${month}-09`)).toBe("before");
    // His town's day is a holiday, the day he came is present.
    expect(mark(holiday)).toBe("holiday");
    expect(mark(worked)).toBe("present");
    // The same numbers as HR's month…
    expect(field.totals.present).toBe(hr.totals.present);
    expect(field.totals.present).toBe(1);
    expect(field.totals.absent).toBe(hr.totals.absent);
    expect(field.totals.absent).toBe(field.days.filter((one) => one.day >= joined && one.mark === "absent").length);
    // …and as Who's working on the month's last day.
    const today = await read<AttendanceToday>("daniel", `/api/hr/attendance?day=${lastDay}`);
    const ryan = today.people.find((one) => one.personId === ids.ryan);
    expect(ryan?.month.absentDays).toBe(field.totals.absent);
    expect(ryan?.month.days).toBe(field.totals.present);
  });

  it("Team today's rows say this month's absent days, as View attendance and Who's working count them (28 Nov)", async () => {
    const team = await read<TeamToday>("daniel", "/api/mr/team");
    const field = await read<FieldMonth>("daniel", `/api/mr/reports/attendance?person=${ids.ryan}`);
    const hr = await read<AttendanceToday>("daniel", "/api/hr/attendance");
    const row = team.people.find((one) => one.id === ids.ryan);
    // The same days on all three.
    expect(row?.absent).toBe(field.days.filter((one) => one.mark === "absent").length);
    expect(row?.absent).toBe(field.totals.absent);
    expect(row?.absent).toBe(hr.people.find((one) => one.personId === ids.ryan)?.month.absentDays);
    // A day at work this month is not absent: one day in, one absent fewer, on all three.
    const workday = field.days.find((one) => one.mark === "absent")?.day;
    if (!workday) return;
    await db.execute(
      sql`insert into attendance (person_id, day, time_in, in_source, last_seen)
        values (${ids.ryan}, ${workday}::date, (${workday}::date + time '08:00') at time zone 'Asia/Manila', 'hr',
          (${workday}::date + time '17:00') at time zone 'Asia/Manila')`,
    );
    const after = (await read<TeamToday>("daniel", "/api/mr/team")).people.find((one) => one.id === ids.ryan);
    expect(after?.absent).toBe((row?.absent ?? 0) - 1);
    expect(after?.absent).toBe((await read<FieldMonth>("daniel", `/api/mr/reports/attendance?person=${ids.ryan}`)).totals.absent);
  });
});
