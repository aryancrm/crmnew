// Supervisors by Reports to (the user, 21 Dec 2026: "make it visible to all supervisors that are
// added to the employee as reports to"), the HR Portal's rule: whoever someone reports to decides
// their leave and forms and sees them on Leave Requests and Form Requests, whatever their role, not
// only a team lead or head; and the second approver HR names on a record gets the person's forms
// too (they already had their leave), the first of the two to decide closing it.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { aheadDay, oneActivity, signEveryone } from "./sign-for-tests";
import type { FormList, LeaveList, Me } from "../types";
import { DEFAULT_SCHEDULE, isWorkDay } from "./work-time";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
/** Working days from a week ahead, and working days gone by. */
const ahead: string[] = [];
const past: string[] = [];

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const askLeave = (who: string, day: string) => {
  const body = new FormData();
  for (const [key, value] of Object.entries({ kind: "lwop", from: day, to: day, reason: "Personal" }))
    body.set(key, value);
  return app.request("/api/hr/leave/request", { method: "POST", headers: { cookie: cookies[who] as string }, body });
};
const meOf = async (who: string) => (await read<{ me: Me }>(who, "/api/me")).me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await signEveryone(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["fiona", "marco", "ryan", "daniel", "irene", "helen", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  const holidays = new Set(
    (await rows<{ day: string }>(db, sql`select to_char(day, 'YYYY-MM-DD') as day from holiday`)).map((one) => one.day),
  );
  const today = todayManila();
  // Leave stays inside one year (credits are by year): from 5 Jan when December is near its end.
  const start = today.slice(5) > "11-30" ? `${Number(today.slice(0, 4)) + 1}-01-05` : addDays(today, 7);
  for (let at = start; ahead.length < 3; at = addDays(at, 1))
    if (isWorkDay(at, DEFAULT_SCHEDULE, holidays)) ahead.push(at);
  for (let at = addDays(today, -1); past.length < 3; at = addDays(at, -1))
    if (isWorkDay(at, DEFAULT_SCHEDULE, holidays)) past.push(at);
});

describe("a supervisor by Reports to, whatever their role", () => {
  it("is Finance with nobody under them: no lists, no My Team", async () => {
    expect((await get("fiona", "/api/hr/leave/list")).status).toBe(403);
    expect((await get("fiona", "/api/hr/forms/list")).status).toBe(403);
    expect((await meOf("fiona")).supervises).toBe(false);
  });

  it("once someone reports to them: their leave, forms and attendance requests come to them to decide", async () => {
    // Marco (Dispatch) now reports to Fiona (Finance), as HR's chart would set it.
    await db.execute(sql`update person set reports_to = ${ids.fiona} where id = ${ids.marco}`);
    expect((await meOf("fiona")).supervises).toBe(true);

    const leave = await askLeave("marco", ahead[0] as string);
    expect(leave.status).toBe(200);
    const leaveId = ((await leave.json()) as { id: number }).id;
    const waiting = await read<LeaveList>("fiona", "/api/hr/leave/list?view=waiting");
    expect(waiting.lines.map((one) => one.id)).toEqual([leaveId]);
    expect(waiting.lines[0]).toMatchObject({ approver: "Fiona", canDecide: true });

    expect((await send("marco", "/api/hr/forms", { kind: "wfh", day: aheadDay(0), reason: "Stock count at home", activities: oneActivity() })).status).toBe(200);
    const forms = await read<FormList>("fiona", "/api/hr/forms/list?view=waiting");
    expect(forms.lines).toHaveLength(1);
    expect(forms.lines[0]).toMatchObject({ approver: "Fiona", canDecide: true });

    // Attendance requests open too (empty here), so the page's counts read.
    expect((await get("fiona", "/api/hr/fixes/list")).status).toBe(200);

    expect((await send("fiona", `/api/hr/leave/${leaveId}/decide`, { approve: true })).status).toBe(200);
    expect((await send("fiona", `/api/hr/forms/${forms.lines[0]?.id}/decide`, { approve: true })).status).toBe(200);
    // She sees only her team: none of the HOSP team's leave or forms.
    const all = await read<LeaveList>("fiona", "/api/hr/leave/list?view=all");
    expect(all.lines.every((one) => one.person.id === ids.marco)).toBe(true);
  });

  it("a person nobody reports to, and who is nobody's second approver, still has no list", async () => {
    expect((await get("jane", "/api/hr/leave/list")).status).toBe(403);
    expect((await get("jane", "/api/hr/forms/list")).status).toBe(403);
  });
});

describe("the second approver on forms", () => {
  it("gets the person's forms with a bell, may decide them, and the first of the two to decide wins", async () => {
    expect((await send("helen", `/api/hr/people/${ids.ryan}/second-approver`, { personId: ids.irene })).status).toBe(200);
    expect((await meOf("irene")).supervises).toBe(true);

    expect((await send("ryan", "/api/hr/forms", { kind: "wfh", day: aheadDay(1), reason: "Reports", activities: oneActivity() })).status).toBe(200);
    expect((await send("ryan", "/api/hr/forms", { kind: "wfh", day: aheadDay(2), reason: "Reports", activities: oneActivity() })).status).toBe(200);
    const irene = await read<FormList>("irene", "/api/hr/forms/list?view=waiting");
    expect(irene.lines).toHaveLength(2);
    expect(irene.lines[0]).toMatchObject({ approver: "Daniel", canDecide: true });
    const [told] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from notification where person_id = ${ids.irene} and kind = 'form_request'`,
    );
    expect(told?.n).toBe(2);

    const [first, second] = irene.lines.map((one) => one.id);
    expect((await send("irene", `/api/hr/forms/${first}/decide`, { approve: true })).status).toBe(200);
    expect((await send("daniel", `/api/hr/forms/${first}/decide`, { approve: true })).status).toBe(409);
    expect((await send("daniel", `/api/hr/forms/${second}/decide`, { approve: true })).status).toBe(200);
    expect((await send("irene", `/api/hr/forms/${second}/decide`, { approve: true })).status).toBe(409);
  });
});
