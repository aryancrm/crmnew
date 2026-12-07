// The CEO approves where money moves (1 Dec, docs/PLAN.md 34): a salary change waits for the CEO's
// yes, can be sent back with a reason or taken back by HR; the CEO's People overview is read only;
// the CEO is outside HR's day (no time in).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { HrDesk, HrPeople, Me, PayApprovals, PeopleOverview } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, { method, headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "admin", "ryan", "daniel"]) {
    const response = await send("", "/api/auth/login", { email: `${name}@2mg.test`, password: PASSWORD });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
});

const salaryOf = async (id: number) =>
  (await rows<{ salary: number | null }>(db, sql`select salary from employee where person_id = ${id}`))[0]?.salary ?? null;

describe("a salary change", () => {
  it("waits for the CEO; goes back with a reason; HR can take it back; typing again replaces it", async () => {
    const before = await salaryOf(ids.daniel as number);
    expect((await send("helen", `/api/hr/people/${ids.daniel}`, { salary: 4_000_000 }, "PATCH")).status).toBe(200);
    // Typed again before the yes: one change waits, the newer one.
    const again = await send("helen", `/api/hr/people/${ids.daniel}`, { salary: 4_200_000 }, "PATCH");
    expect(await again.json()).toMatchObject({ ok: true, payWaiting: true });
    let list = await read<PayApprovals>("naresh", "/api/hr/approvals");
    const waiting = list.changes.filter((one) => one.status === "waiting");
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ name: "Daniel", salaryTo: 4_200_000, askedBy: "Helen" });
    expect(list.can).toEqual({ decide: true, withdraw: false });
    expect((await read<PayApprovals>("helen", "/api/hr/approvals")).can).toEqual({ decide: false, withdraw: true });
    expect((await get("ryan", "/api/hr/approvals")).status).toBe(403);

    // Sent back with a reason: the record keeps its amount.
    expect((await send("naresh", `/api/hr/approvals/change/${waiting[0]?.id}/decide`, { approve: false, answer: "Next quarter" })).status).toBe(200);
    expect(await salaryOf(ids.daniel as number)).toBe(before);
    list = await read<PayApprovals>("helen", "/api/hr/approvals");
    expect(list.changes.find((one) => one.id === waiting[0]?.id)).toMatchObject({ status: "sent_back", answer: "Next quarter", decidedBy: "Naresh" });

    // Asked again and taken back by HR before the CEO answers.
    expect((await send("helen", `/api/hr/people/${ids.daniel}`, { salary: 4_100_000 }, "PATCH")).status).toBe(200);
    const [open] = (await read<PayApprovals>("helen", "/api/hr/approvals")).changes.filter((one) => one.status === "waiting");
    expect((await send("helen", `/api/hr/approvals/change/${open?.id}/withdraw`)).status).toBe(200);
    expect((await send("naresh", `/api/hr/approvals/change/${open?.id}/decide`, { approve: true })).status).toBe(409);
    expect(await salaryOf(ids.daniel as number)).toBe(before);
    // The same amount as on record asks nothing.
    const same = await send("helen", `/api/hr/people/${ids.daniel}`, { salary: before }, "PATCH");
    expect(await same.json()).toMatchObject({ payWaiting: false });
  });
});

describe("HR's dashboard (4 Dec)", () => {
  it("is HR's alone, and its figures match the pages they open", async () => {
    const desk = await read<HrDesk>("helen", "/api/hr/desk");
    const overview = await read<PeopleOverview>("helen", "/api/hr/overview");
    const people = await read<HrPeople>("helen", "/api/hr/people");
    expect(desk.people.working).toBe(people.counts.active);
    expect(desk.people.vacant).toBe(overview.vacant);
    expect(desk.people.joining).toBe(people.counts.joining);
    expect(desk.people.detailsMissing).toBe(people.counts.missing);
    // "Not in yet" is out of the people who clock in (the CEO does not), as Attendance counts them.
    expect(desk.day).toEqual({ ...overview.today, staff: overview.headcount });
    expect(desk.comingUp.starters.length).toBeLessThanOrEqual(people.counts.joining);
    for (const who of ["naresh", "admin", "ryan"]) expect((await get(who, "/api/hr/desk")).status).toBe(403);
  });
});

describe("the CEO's People overview", () => {
  it("is read only for the CEO and HR, and leaves the CEO and the Admin out", async () => {
    const overview = await read<PeopleOverview>("naresh", "/api/hr/overview");
    const [staff] = await rows<{ n: number }>(db, sql`select count(*)::int as n from person where active and role not in ('admin', 'ceo')`);
    expect(overview.headcount).toBe(staff?.n);
    expect(overview.byBusiness.reduce((sum, one) => sum + one.people, 0)).toBe(staff?.n);
    expect((await get("helen", "/api/hr/overview")).status).toBe(200);
    expect((await get("admin", "/api/hr/overview")).status).toBe(403);
    expect((await get("ryan", "/api/hr/overview")).status).toBe(403);
  });
});

describe("the CEO outside HR's day", () => {
  it("times nothing in for the CEO, as for anyone else", async () => {
    await get("naresh", "/api/me");
    await get("ryan", "/api/me");
    const [ceo] = await rows<{ n: number }>(db, sql`select count(*)::int as n from attendance where person_id = ${ids.naresh}`);
    expect(ceo?.n).toBe(0);
  });
});
