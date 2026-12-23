// The employee record as the HR Portal's "View details" keeps it (the user, 22 Dec 2026: "copy that
// exact one"): saved with its employee ID, first and last name (the HR Portal's must-haves), the
// fields the record lacked, and Reports To picked by hand, a supervisor and up to four more
// approvers, each getting the person's leave and forms, the first to decide closing it.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { aheadDay, oneActivity, signEveryone } from "./sign-for-tests";
import type { FormList, HrPerson, LeaveList, Me, Profile } from "../types";
import { DEFAULT_SCHEDULE, isWorkDay } from "./work-time";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
let ceo = 0;
const ahead: string[] = [];
const past: string[] = [];

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const save = (body: unknown) => send("helen", `/api/hr/people/${ids.marco}`, body, "PATCH");
const askLeave = (who: string, day: string) => {
  const body = new FormData();
  for (const [key, value] of Object.entries({ kind: "lwop", from: day, to: day, reason: "Personal" }))
    body.set(key, value);
  return app.request("/api/hr/leave/request", { method: "POST", headers: { cookie: cookies[who] as string }, body });
};
const told = async (who: string, kind: string) =>
  (
    await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from notification where person_id = ${ids[who]} and kind = ${kind}`,
    )
  )[0]?.n ?? 0;
/** What the record's Save sends with its must-haves. */
const named = { employeeCode: "2MG-501", firstName: "Marco", lastName: "Dela Cruz" };

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await signEveryone(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["fiona", "marco", "ryan", "irene", "helen", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  ceo = (await rows<{ id: number }>(db, sql`select id::int as id from person where role = 'ceo' and active limit 1`))[0]?.id ?? 0;
  const holidays = new Set(
    (await rows<{ day: string }>(db, sql`select to_char(day, 'YYYY-MM-DD') as day from holiday`)).map((one) => one.day),
  );
  const today = todayManila();
  const start = today.slice(5) > "11-30" ? `${Number(today.slice(0, 4)) + 1}-01-05` : addDays(today, 7);
  for (let at = start; ahead.length < 3; at = addDays(at, 1)) if (isWorkDay(at, DEFAULT_SCHEDULE, holidays)) ahead.push(at);
  for (let at = addDays(today, -1); past.length < 3; at = addDays(at, -1)) if (isWorkDay(at, DEFAULT_SCHEDULE, holidays)) past.push(at);
});

describe("what the record asks before saving", () => {
  it("the employee ID, the first and the last name, as the HR Portal did", async () => {
    for (const [field, value] of [
      ["employeeCode", ""],
      ["firstName", " "],
      ["lastName", ""],
    ] as const) {
      const response = await save({ ...named, [field]: value });
      expect(response.status, field).toBe(400);
      expect(((await response.json()) as { error: { field: string } }).error.field).toBe(field);
    }
  });

  it("saves the name in parts and shows it everywhere; the profile reads the same parts", async () => {
    expect((await save({ ...named, middleName: "Santos" })).status).toBe(200);
    const person = await read<HrPerson>("helen", `/api/hr/people/${ids.marco}`);
    expect(person.name).toBe("Marco S. Dela Cruz");
    expect(person.record).toMatchObject({ firstName: "Marco", middleName: "Santos", lastName: "Dela Cruz", employeeCode: "2MG-501" });
    const profile = await read<Profile>("marco", "/api/me/profile");
    expect(profile.personal).toMatchObject({ firstName: "Marco", middleName: "Santos", lastName: "Dela Cruz" });
  });

  it("keeps the HR Portal's other fields: training date, onboarding papers, emails, current address", async () => {
    const response = await save({
      ...named,
      trainingDate: "2026-12-01",
      newDesignation: "Senior dispatcher",
      positionCategory: "Rank and file",
      contractStatus: "done",
      jobDescriptionStatus: "pending",
      companyRulesStatus: "done",
      zohoEmail: "Marco@2mginc.com / marco.d@2mginc.com",
      workEmail: "dispatch@2mginc.com",
      contactNumber: "0917 555 0101",
      currentAddress: "Pasig City",
      gender: "other",
    });
    expect(response.status).toBe(200);
    const { record } = await read<HrPerson>("helen", `/api/hr/people/${ids.marco}`);
    expect(record).toMatchObject({
      trainingDate: "2026-12-01",
      newDesignation: "Senior dispatcher",
      positionCategory: "Rank and file",
      contractStatus: "done",
      jobDescriptionStatus: "pending",
      companyRulesStatus: "done",
      zohoEmail: "marco@2mginc.com / marco.d@2mginc.com",
      workEmail: "dispatch@2mginc.com",
      contactNumber: "0917 555 0101",
      currentAddress: "Pasig City",
      gender: "other",
    });
    expect((await save({ ...named, zohoEmail: "a@x.ph / b@x.ph / c@x.ph / d@x.ph" })).status).toBe(400);
    expect((await save({ ...named, workEmail: "not an email" })).status).toBe(400);
    // The reason and last day are for someone marked as left.
    expect((await save({ ...named, leftReason: "Resigned" })).status).toBe(400);
  });
});

describe("Reports To picked by hand", () => {
  it("refuses more than five, the same person twice, themselves and the CEO", async () => {
    expect((await save({ ...named, reportsTo: [ids.jane, ids.fiona, ids.irene, ids.ryan, ids.helen, ids.marco] })).status).toBe(400);
    expect((await save({ ...named, reportsTo: [ids.jane, ids.jane] })).status).toBe(400);
    expect((await save({ ...named, reportsTo: [ids.marco] })).status).toBe(400);
    expect((await save({ ...named, reportsTo: [ceo] })).status).toBe(400);
  });

  it("sends their leave and forms to every one of them, and the first to decide closes it", async () => {
    expect((await save({ ...named, reportsTo: [ids.jane, ids.fiona, ids.irene] })).status).toBe(200);
    const person = await read<HrPerson>("helen", `/api/hr/people/${ids.marco}`);
    expect(person.reportsTo.picked).toBe(true);
    expect(person.reportsTo.people.map((one) => one.id)).toEqual([ids.jane, ids.fiona, ids.irene]);
    for (const who of ["jane", "fiona", "irene"]) expect((await read<{ me: Me }>(who, "/api/me")).me.supervises, who).toBe(true);
    const profile = await read<Profile>("marco", "/api/me/profile");
    expect(profile.work.reportsTo).toContain("Fiona");

    const leave = await askLeave("marco", ahead[0] as string);
    expect(leave.status).toBe(200);
    const leaveId = ((await leave.json()) as { id: number }).id;
    for (const who of ["jane", "fiona", "irene"]) {
      expect(await told(who, "leave_request"), who).toBe(1);
      const list = await read<LeaveList>(who, "/api/hr/leave/list?view=waiting");
      expect(list.lines.find((one) => one.id === leaveId)?.canDecide, who).toBe(true);
    }
    // The third approver decides first; the others are too late.
    expect((await send("irene", `/api/hr/leave/${leaveId}/decide`, { approve: true })).status).toBe(200);
    expect((await send("jane", `/api/hr/leave/${leaveId}/decide`, { approve: true })).status).toBe(409);

    expect((await send("marco", "/api/hr/forms", { kind: "wfh", day: aheadDay(0), reason: "Stock count at home", activities: oneActivity() })).status).toBe(200);
    for (const who of ["jane", "fiona", "irene"]) expect(await told(who, "form_request"), who).toBe(1);
    const forms = await read<FormList>("irene", "/api/hr/forms/list?view=waiting");
    const formId = forms.lines.find((one) => one.person.id === ids.marco)?.id;
    expect(formId).toBeTruthy();
    expect((await send("irene", `/api/hr/forms/${formId}/decide`, { approve: true })).status).toBe(200);
    expect((await send("fiona", `/api/hr/forms/${formId}/decide`, { approve: true })).status).toBe(409);
  });

  it("emptied, it follows the company chart again", async () => {
    expect((await save({ ...named, reportsTo: [] })).status).toBe(200);
    const person = await read<HrPerson>("helen", `/api/hr/people/${ids.marco}`);
    expect(person.reportsTo.picked).toBe(false);
    expect((await read<{ me: Me }>("irene", "/api/me")).me.supervises).toBe(false);
  });
});
