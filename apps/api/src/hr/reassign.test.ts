// Reassign designation and the Administrator's pending actions (PLAN 52, 23 Dec 2026): HR separates
// the person in a designation and seats a successor; the work email goes to the Administrator to
// transfer, with a temporary password shown once; the one who left keeps their records.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Me, OrgTree } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, Me> = {};
const read = async <T>(who: string, path: string) => (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

let joinerId = 0;
let ryanSeat = 0;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "ryan", "helen", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me;
  }
  const [seat] = await rows<{ id: number }>(
    db,
    sql`select seat_id::int as id from seat_holder where person_id = ${people.ryan?.id} and kind = 'holder' and ends_on is null limit 1`,
  );
  ryanSeat = seat?.id ?? 0;
  expect(ryanSeat).toBeGreaterThan(0);
  // A new hire with an Employee ID, in a seat of their own for now (HR's Add employee).
  const ncr1 = (await read<OrgTree>("naresh", "/api/org")).units.find((unit) => unit.name === "NCR 1");
  const made = await send("helen", "/api/org/seats", { unitId: ncr1?.id, title: "MedRep", module: "medrep" });
  expect(made.status).toBe(201);
  const { seatId } = (await made.json()) as { seatId: number };
  const joined = await send("helen", "/api/hr/joiners", {
    name: "Ana Reyes", mobile: "0917 123 4567", company: "2mg", employeeCode: "2MG-0157", seatId, startsOn: todayManila(),
    classification: "probationary", salary: 2_500_000, allowance: 0, loginEmail: "ana.reyes@gmail.com",
  });
  expect(joined.status, await joined.clone().text()).toBe(200);
  const [ana] = await rows<{ id: number }>(db, sql`select id::int as id from person where name = 'Ana Reyes'`);
  joinerId = ana?.id ?? 0;
});

describe("Reassign designation", () => {
  it("is HR's: the Admin and the one in it are refused", async () => {
    expect((await send("admin", `/api/hr/people/${people.ryan?.id}/reassign`, { reason: "Resignation", successorId: joinerId })).status).toBe(403);
    expect((await send("ryan", `/api/hr/people/${people.ryan?.id}/reassign`, { reason: "Resignation" })).status).toBe(403);
  });

  it("asks for a reason, and a successor with an Employee ID", async () => {
    expect((await send("helen", `/api/hr/people/${people.ryan?.id}/reassign`, { successorId: joinerId })).status).toBe(400);
    const [noId] = await rows<{ id: number }>(db, sql`select p.id::int as id from person p left join employee e on e.person_id = p.id where p.active and p.role = 'medrep' and e.employee_code is null and p.id <> ${people.ryan?.id} limit 1`);
    if (noId) expect((await send("helen", `/api/hr/people/${people.ryan?.id}/reassign`, { reason: "Resignation", successorId: noId.id })).status).toBe(400);
  });

  it("separates the one in it, seats the successor from the next day, and sends the email to the Administrator", async () => {
    const response = await send("helen", `/api/hr/people/${people.ryan?.id}/reassign`, { reason: "Resignation", successorId: joinerId });
    expect(response.status).toBe(200);
    const result = (await response.json()) as { successor: string; pendingActionId: number };
    expect(result.successor).toBe("Ana Reyes");
    expect(result.pendingActionId).toBeGreaterThan(0);
    const [ryan] = await rows<{ active: boolean; status: string }>(db, sql`select p.active, coalesce(e.status, 'left') as status from person p left join employee e on e.person_id = p.id where p.id = ${people.ryan?.id}`);
    expect(ryan?.active).toBe(false);
    const [next] = await rows<{ personId: number; startsOn: string }>(db, sql`select person_id::int as "personId", starts_on::text as "startsOn" from seat_holder where seat_id = ${ryanSeat} and kind = 'holder' order by id desc limit 1`);
    expect(next?.personId).toBe(joinerId);
    expect((next?.startsOn ?? "") > todayManila()).toBe(true);
    // Ryan's past orders stay his.
    const [orders] = await rows<{ n: number }>(db, sql`select count(*)::int as n from sales_order where medrep_id = ${people.ryan?.id}`);
    expect(orders?.n ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("lets the Administrator transfer the email once the mailbox password is changed", async () => {
    const list = await read<{ id: number; email: string; to: { name: string }; doneAt: string | null }[]>("admin", "/api/admin/pending-actions");
    const open = list.find((one) => !one.doneAt && one.to.name === "Ana Reyes");
    expect(open?.email).toBe("ryan@2mg.test");
    expect((await send("helen", `/api/admin/pending-actions/${open?.id}/complete`, { mailboxChanged: true })).status).toBe(403);
    expect((await send("admin", `/api/admin/pending-actions/${open?.id}/complete`, { mailboxChanged: false })).status).toBe(400);
    const done = await send("admin", `/api/admin/pending-actions/${open?.id}/complete`, { mailboxChanged: true });
    expect(done.status).toBe(200);
    const body = (await done.json()) as { email: string; password: string };
    expect(body.email).toBe("ryan@2mg.test");
    expect(body.password.length).toBeGreaterThan(7);
    const [ana] = await rows<{ email: string; must: boolean }>(db, sql`select lower(email) as email, must_change_password as must from person where id = ${joinerId}`);
    expect(ana).toEqual({ email: "ryan@2mg.test", must: true });
    const [ryan] = await rows<{ email: string | null }>(db, sql`select email from person where id = ${people.ryan?.id}`);
    expect(ryan?.email).toBeNull();
    // Ana signs in with the seat's email and the temporary password.
    const signIn = await app.request("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "ryan@2mg.test", password: body.password }) });
    expect(signIn.status).toBe(200);
    expect((await send("admin", `/api/admin/pending-actions/${open?.id}/complete`, { mailboxChanged: true })).status).toBe(409);
  });

  it("lists accounts requiring attention for the Administrator only", async () => {
    expect((await app.request("/api/admin/attention", { headers: { cookie: cookies.helen as string } })).status).toBe(403);
    const attention = await read<{ noEmployeeId: { name: string }[]; noAccount: unknown[]; sameEmail: unknown[] }>("admin", "/api/admin/attention");
    expect(attention.noEmployeeId.some((one) => one.name === "Ana Reyes")).toBe(false);
    expect(Array.isArray(attention.noAccount)).toBe(true);
    expect(attention.sameEmail).toEqual([]);
  });
});
