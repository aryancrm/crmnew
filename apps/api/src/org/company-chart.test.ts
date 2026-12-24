// The Company chart (docs/PLAN.md 53): the Admin adds, seats, moves, swaps, takes off and brings
// back people, with their email and password, and changes the teams; nobody else can.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CompanyChart, OrgLogin } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const login = (email: string, password: string) =>
  app.request("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
const send = (path: string, body: unknown = {}, method = "POST", who = "admin") =>
  app.request(`/api/company-chart${path}`, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
const chart = async () => (await (await send("", null, "GET")).json()) as CompanyChart;
const person = async (name: string) => (await chart()).people.find((one) => one.name === name && one.active);
const seatOf = async (name: string) => (await person(name))?.seats[0]?.id as number;
const add = async (body: Record<string, unknown>) => (await (await send("/people", body)).json()) as OrgLogin;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "helen", "naresh", "ryan"])
    cookies[name] = (await login(`${name}@2mg.test`, PASSWORD)).headers.get("set-cookie")?.split(";")[0] as string;
});

describe("the Company chart", () => {
  it("is the Admin's alone", async () => {
    for (const who of ["helen", "naresh", "ryan"]) {
      expect((await send("", null, "GET", who)).status).toBe(403);
      expect((await send("/people", { name: "X", email: "x@example.com" }, "POST", who)).status).toBe(403);
      expect((await send("/people/1/move", { seatId: null }, "POST", who)).status).toBe(403);
      expect((await send("/people/1/remove", {}, "POST", who)).status).toBe(403);
      expect((await send("/people/1/email", { email: "x@example.com" }, "POST", who)).status).toBe(403);
      expect((await send("/people/1/password", {}, "POST", who)).status).toBe(403);
    }
  });

  it("adds a person with no seat, who signs in and opens no one's work, then seats them", async () => {
    expect((await send("/people", { name: "No Email" })).status).toBe(400);
    const made = await add({ name: "Ana Cruz", email: "Ana.Cruz@example.com", phone: "0917 555 0101" });
    expect(made).toMatchObject({ login: "ana.cruz@example.com", seatId: null });
    expect((await login("ana.cruz@example.com", made.password as string)).status).toBe(200);
    expect(await person("Ana Cruz")).toMatchObject({ role: "staff", password: "temporary", seats: [] });
    // The same email again is refused, on its box.
    const again = await send("/people", { name: "Other", email: "ana.cruz@example.com" });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { field: "email" } });

    const root = (await chart()).units.find((one) => one.kind === "company");
    const unit = (await (await send("/units", { name: "Test team", kind: "team", parentId: root?.id })).json()) as { unitId: number };
    const lead = (await (await send("/seats", { unitId: unit.unitId, title: "Coach", module: "team_lead", lead: true })).json()) as { seatId: number };
    const rep = (await (await send("/seats", { unitId: unit.unitId, title: "Finance officer", module: "finance" })).json()) as { seatId: number };
    expect((await send(`/people/${made.personId}/move`, { seatId: rep.seatId })).status).toBe(200);
    expect(await person("Ana Cruz")).toMatchObject({ role: "finance", seats: [{ id: rep.seatId, team: "Test team" }] });

    // A new person straight onto a seat; who is under whom follows the team's lead.
    const boss = await add({ name: "Ben Reyes", email: "ben@example.com", seatId: lead.seatId, employeeCode: "e-900" });
    expect(await person("Ben Reyes")).toMatchObject({ id: boss.personId, role: "team_lead", employeeCode: "E-900" });
    expect((await person("Ana Cruz"))?.boss).toBe("Ben Reyes");
  });

  it("asks before taking a seat someone sits in, then swaps, or leaves the other with none", async () => {
    const ana = await person("Ana Cruz");
    const ben = await person("Ben Reyes");
    const [anaSeat, benSeat] = [await seatOf("Ana Cruz"), await seatOf("Ben Reyes")];
    expect((await send(`/people/${ana?.id}/move`, { seatId: benSeat })).status).toBe(409);
    expect((await send(`/people/${ana?.id}/move`, { seatId: benSeat, replace: "swap" })).status).toBe(200);
    expect(await seatOf("Ana Cruz")).toBe(benSeat);
    expect(await seatOf("Ben Reyes")).toBe(anaSeat);
    expect((await person("Ben Reyes"))?.role).toBe("finance");
    // And back again (the page's Undo).
    expect((await send(`/people/${ana?.id}/move`, { seatId: anaSeat, replace: "swap" })).status).toBe(200);
    expect(await seatOf("Ana Cruz")).toBe(anaSeat);

    expect((await send(`/people/${ana?.id}/move`, { seatId: benSeat, replace: "off" })).status).toBe(200);
    expect(await person("Ben Reyes")).toMatchObject({ role: "staff", seats: [], boss: null });
    // Off the seat: their screens go with it.
    expect((await send(`/people/${ana?.id}/move`, { seatId: null })).status).toBe(200);
    expect(await person("Ana Cruz")).toMatchObject({ role: "staff", seats: [] });
    expect((await send(`/people/${ben?.id}/move`, { seatId: benSeat })).status).toBe(200);
  });

  it("moves someone with two seats from the one they are dragged from, the other stays", async () => {
    const root = (await chart()).units.find((one) => one.kind === "company");
    const made = async (title: string) => ((await (await send("/seats", { unitId: root?.id, title, module: "staff" })).json()) as { seatId: number }).seatId;
    const [one, two, three] = [await made("One"), await made("Two"), await made("Three")];
    const gia = await add({ name: "Gia Tan", email: "gia@example.com", seatId: one });
    const seats = async () => (await person("Gia Tan"))?.seats.map((seat) => seat.id).sort((a, b) => a - b);
    expect((await send(`/people/${gia.personId}/move`, { seatId: two, also: true })).status).toBe(200);
    expect(await seats()).toEqual([one, two]);
    expect((await send(`/people/${gia.personId}/move`, { seatId: three, fromSeatId: two })).status).toBe(200);
    expect(await seats()).toEqual([one, three]);
    expect((await send(`/people/${gia.personId}/move`, { seatId: null, fromSeatId: two })).status).toBe(409);
    expect((await send(`/people/${gia.personId}/move`, { seatId: null, fromSeatId: three })).status).toBe(200);
    expect(await seats()).toEqual([one]);
    expect((await person("Gia Tan"))?.role).toBe("staff");
  });

  it("never gives the CEO's or an Admin's seat to someone else", async () => {
    const ana = await person("Ana Cruz");
    const ceo = (await chart()).people.find((one) => one.role === "ceo" && one.active);
    if (ceo?.seats[0]) expect((await send(`/people/${ana?.id}/move`, { seatId: ceo.seats[0].id, replace: "off" })).status).toBe(403);
    expect((await send(`/people/${ceo?.id}/remove`)).status).toBe(403);
    const me = await chart();
    expect((await send(`/people/${me.me}/remove`)).status).toBe(400);
  });

  it("changes the name, phone, employee ID, email and password", async () => {
    const ana = await person("Ana Cruz");
    expect((await send(`/people/${ana?.id}`, { name: "Ana C. Cruz", employeeCode: "E-900" }, "PATCH")).status).toBe(409);
    expect((await send(`/people/${ana?.id}`, { name: "Ana C. Cruz", employeeCode: "e-901", phone: "0917 555 0102" }, "PATCH")).status).toBe(200);
    expect(await person("Ana C. Cruz")).toMatchObject({ employeeCode: "E-901", phone: "0917 555 0102" });
    expect((await send(`/people/${ana?.id}/email`, { email: "ben@example.com" })).status).toBe(409);
    expect((await send(`/people/${ana?.id}/email`, { email: "ana.new@example.com" })).status).toBe(200);
    const given = (await (await send(`/people/${ana?.id}/password`)).json()) as OrgLogin;
    expect((await login("ana.new@example.com", given.password as string)).status).toBe(200);
  });

  it("takes someone off and brings them back with a new password and no seat", async () => {
    const ben = await person("Ben Reyes");
    const seat = await seatOf("Ben Reyes");
    expect((await send(`/people/${ben?.id}/remove`)).status).toBe(200);
    expect((await chart()).people.find((one) => one.id === ben?.id)).toMatchObject({ active: false });
    expect((await chart()).units.flatMap((one) => one.seats).find((one) => one.id === seat)?.holder).toBeNull();
    const back = (await (await send(`/people/${ben?.id}/back`)).json()) as OrgLogin;
    expect((await login("ben@example.com", back.password as string)).status).toBe(200);
    expect(await person("Ben Reyes")).toMatchObject({ role: "staff", seats: [] });
  });

  it("adds many at once: a wrong line says why, the others are made", async () => {
    const seat = (await chart()).units.flatMap((one) => one.seats).find((one) => one.title === "Coach");
    const done = (await (
      await send("/people/many", {
        people: [
          { name: "Cara Lim", email: "cara@example.com", seat: seat?.login },
          { name: "Dan Go", email: "cara@example.com" },
          { name: "Eva Sy", email: "eva@example.com" },
          { name: "Fe Uy", email: "fe@example.com", seat: "nothere9" },
        ],
      })
    ).json()) as { rows: { name: string; password: string | null; problem: string | null }[] };
    expect(done.rows.map((one) => [one.name, Boolean(one.password), Boolean(one.problem)])).toEqual([
      ["Cara Lim", true, false],
      ["Dan Go", false, true],
      ["Eva Sy", true, false],
      ["Fe Uy", false, true],
    ]);
    expect(await seatOf("Cara Lim")).toBe(seat?.id);
    expect(await person("Fe Uy")).toBeUndefined();
  });

  it("moves and closes teams and seats, never one with someone in it", async () => {
    const units = (await chart()).units;
    const team = units.find((one) => one.name === "Test team");
    const other = units.find((one) => one.kind === "business");
    expect((await send(`/units/${team?.id}`, { parentId: other?.id, name: "Test team 2" }, "PATCH")).status).toBe(200);
    const coach = team?.seats.find((one) => one.title === "Coach");
    const officer = team?.seats.find((one) => one.title === "Finance officer");
    expect((await send(`/seats/${officer?.id}`, { title: "Cashier", reportsToSeatId: coach?.id }, "PATCH")).status).toBe(200);
    expect((await send(`/seats/${coach?.id}/close`)).status).toBe(409);
    expect((await send(`/units/${team?.id}/close`)).status).toBe(409);
    const cara = await person("Cara Lim");
    await send(`/people/${cara?.id}/move`, { seatId: null });
    expect((await send(`/seats/${officer?.id}/close`)).status).toBe(200);
    expect((await send(`/seats/${coach?.id}/close`)).status).toBe(200);
    expect((await send(`/units/${team?.id}/close`)).status).toBe(200);
  });

  it("writes each change under the Admin's name", async () => {
    const [line] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from activity_log l join person p on p.id = l.doer_id where p.role = 'admin' and l.path like '/api/company-chart%'`,
    );
    expect(line?.n).toBeGreaterThan(10);
  });
});
