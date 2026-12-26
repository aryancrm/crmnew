// HR's people (docs/PLAN.md 34): the Admin makes an account (a login and a one-time password); HR
// gives it to a joiner with their record and seat (nothing is sent), keeps records, and marks
// people as left with the record kept. Logins and passwords are the Admin's. Pay is HR's, the
// CEO's and the person's own.

import { approveAllPay } from "./approve-pay.testing";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { HrPeople, HrPerson, HrPersonPay, JoinerForm, Me, PayApprovals } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const signIn = (email: string, password: string) =>
  app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "admin", "daniel", "ryan"]) {
    const response = await signIn(`${name}@2mg.test`, PASSWORD);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
});

const joiner = (seatId: number, more: Record<string, unknown> = {}) => ({
  name: "Mia  Santos",
  mobile: "0917 555 0101",
  company: "2mg",
  employeeCode: "e-1001",
  seatId,
  startsOn: todayManila(),
  classification: "probationary",
  salary: 2_500_000,
  allowance: 300_000,
  ...more,
});

/** The Admin makes an account: its id and its one-time password. */
const account = async (email: string) => {
  const made = await send("admin", "/api/admin/accounts", { email });
  expect(made.status, await made.clone().text()).toBe(200);
  return (await made.json()) as { id: number; email: string; password: string };
};
let miaPassword = "";

describe("HR's people", () => {
  it("lists everyone with a record; only HR, the CEO and the Administrator see the list", async () => {
    const list = await read<HrPeople>("helen", "/api/hr/people");
    expect(list.rows.map((one) => one.name)).toContain("Ryan");
    expect(list.rows.find((one) => one.name === "Ryan")).toMatchObject({
      stage: "active",
      roleLabel: "MedRep",
      team: "NCR 1",
    });
    expect(list.rows.some((one) => one.name === "Admin")).toBe(false);
    expect((await get("naresh", "/api/hr/people")).status).toBe(200);
    // The Administrator reads every record too (PLAN 52), and adds no one: that stays HR's.
    const asAdmin = await get("admin", "/api/hr/people");
    expect(asAdmin.status).toBe(200);
    expect(((await asAdmin.json()) as HrPeople).can.add).toBe(false);
    expect((await get("daniel", "/api/hr/people")).status).toBe(403);
    expect((await get("ryan", "/api/hr/people")).status).toBe(403);
  });

  it("shows pay to HR and the person, never to others", async () => {
    expect(
      (
        await send(
          "helen",
          `/api/hr/people/${ids.ryan}`,
          { salary: 3_000_000, sss: "34-1234567-8" },
          "PATCH",
        )
      ).status,
    ).toBe(200);
    // The salary waits for the CEO's yes (1 Dec); the rest is saved at once.
    // The record never carries them; they come after the reader's own password (26 Dec 2026).
    const waiting = await read<HrPerson>("ryan", `/api/hr/people/${ids.ryan}`);
    expect(waiting.record).toMatchObject({ sss: null, salary: null, bankAccount: null });
    expect((await send("ryan", `/api/hr/people/${ids.ryan}/pay`, {})).status).toBe(403);
    expect((await send("ryan", `/api/hr/people/${ids.ryan}/pay`, { password: "not-it" })).status).toBe(403);
    const shown = (await (await send("ryan", `/api/hr/people/${ids.ryan}/pay`, { password: PASSWORD })).json()) as HrPersonPay;
    expect(shown.sss).toBe("34-1234567-8");
    expect(shown.salary).not.toBe(3_000_000);
    expect((await send("admin", `/api/hr/people/${ids.ryan}/pay`, { password: PASSWORD })).status).toBe(403);
    // Only the CEO says yes.
    expect((await get("helen", "/api/hr/approvals")).status).toBe(200);
    const [change] = (await read<PayApprovals>("naresh", "/api/hr/approvals")).changes;
    expect(change).toMatchObject({ name: "Ryan", status: "waiting", salaryTo: 3_000_000 });
    expect((await send("helen", `/api/hr/approvals/change/${change?.id}/decide`, { approve: true })).status).toBe(403);
    expect((await send("admin", `/api/hr/approvals/change/${change?.id}/decide`, { approve: true })).status).toBe(403);
    expect((await send("naresh", `/api/hr/approvals/change/${change?.id}/decide`, { approve: false })).status).toBe(400);
    expect(await approveAllPay(app, cookies.naresh as string)).toBe(1);
    const own = await read<HrPerson>("ryan", `/api/hr/people/${ids.ryan}`);
    expect(await (await send("helen", `/api/hr/people/${ids.ryan}/pay`, { password: PASSWORD })).json()).toMatchObject({ salary: 3_000_000, sss: "34-1234567-8" });
    expect(own.can).toEqual({ edit: false, login: false, password: false, leave: false, back: false, schedule: false });
    expect((await get("ryan", `/api/hr/people/${ids.daniel}`)).status).toBe(403);
    expect((await send("ryan", `/api/hr/people/${ids.ryan}`, { salary: 9 }, "PATCH")).status).toBe(
      403,
    );
    expect(
      (await send("helen", `/api/hr/people/${ids.ryan}`, { mobile: "call me" }, "PATCH")).status,
    ).toBe(400);
  });

  it("adds a joiner on an account the Admin made: they sign in with it, no invite is sent", async () => {
    // Accounts are the Admin's: HR makes none.
    expect((await send("helen", "/api/admin/accounts", { email: "mia.santos@2mginc.com" })).status).toBe(403);
    // A login someone has, or another seat's login ID, isn't given twice.
    expect((await send("admin", "/api/admin/accounts", { email: "ryan@2mg.test" })).status).toBe(409);
    const [ryanSeat] = await rows<{ login: string }>(
      db,
      sql`select s.login from seat s join seat_holder h on h.seat_id = s.id where h.person_id = ${ids.ryan}`,
    );
    expect((await send("admin", "/api/admin/accounts", { email: `${ryanSeat?.login}@2mginc.com` })).status).toBe(409);
    const mia = await account("Mia.Santos@2mginc.com");
    expect(mia.email).toBe("mia.santos@2mginc.com");
    miaPassword = mia.password;

    const form = await read<JoinerForm>("helen", "/api/hr/joiners/form");
    const seat = form.seats.find((one) => one.team === "Mindanao");
    expect(seat).toBeTruthy();
    expect(form.seats.some((one) => one.title === "CEO" || one.title === "System admin")).toBe(
      false,
    );
    expect(form.accounts.map((one) => one.id)).toContain(mia.id);
    const seatId = seat?.id as number;

    const noAccount = await send("helen", "/api/hr/joiners", joiner(seatId));
    expect(noAccount.status).toBe(400);
    expect(((await noAccount.json()) as { error: { field: string } }).error.field).toBe("loginEmail");
    // Someone's account already in use isn't an open one.
    expect((await send("helen", "/api/hr/joiners", joiner(seatId, { accountId: ids.ryan }))).status).toBe(409);
    expect((await send("daniel", "/api/hr/joiners", joiner(seatId, { accountId: mia.id }))).status).toBe(403);

    const made = await send("helen", "/api/hr/joiners", joiner(seatId, { accountId: mia.id }));
    expect(made.status, await made.clone().text()).toBe(200);
    const added = (await made.json()) as { personId: number; loginEmail: string };
    expect(added).toEqual({ personId: mia.id, loginEmail: "mia.santos@2mginc.com", password: null });
    const [none] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from information_schema.tables where table_name = 'person_invite'`,
    );
    expect(none?.n).toBe(0);

    const before = await read<HrPerson>("helen", `/api/hr/people/${added.personId}`);
    expect(before).toMatchObject({
      name: "Mia Santos",
      stage: "active",
      login: "new",
      loginId: "mia.santos@2mginc.com",
      // The target sheet's channel of the seat (22 Nov).
      seat: { team: "Mindanao", channel: "HOSP" },
    });
    // HR changes logins since 7 Dec.
    expect(before.can.login).toBe(true);
    // The first salary waits for the CEO's yes (1 Dec).
    expect(before.record).toMatchObject({ employeeCode: "E-1001", salary: null });
    expect(await approveAllPay(app, cookies.naresh as string)).toBe(1);
    expect(await (await send("helen", `/api/hr/people/${added.personId}/pay`, { password: PASSWORD })).json()).toMatchObject({ salary: 2_500_000 });
    expect(before.missing).toContain("address");

    const first = await signIn("mia.santos@2mginc.com", mia.password);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { me: Me & { mustChangePassword?: boolean } }).me.role).toBe(
      "team_lead",
    );
    expect((await read<HrPerson>("helen", `/api/hr/people/${added.personId}`)).login).toBe("ready");

    // The seat and the account are no longer offered, and the same employee ID can't be given twice.
    const after = await read<JoinerForm>("helen", "/api/hr/joiners/form");
    expect(after.seats.some((one) => one.id === seatId)).toBe(false);
    expect(after.accounts.some((one) => one.id === mia.id)).toBe(false);
    const again = await send(
      "helen",
      `/api/hr/people/${ids.ryan}`,
      { employeeCode: "e-1001" },
      "PATCH",
    );
    expect(again.status).toBe(409);
  });

  it("adds an employee in one step: HR types any email, the login is made with a one-time password", async () => {
    const [seat] = await rows<{ id: number }>(
      db,
      sql`insert into seat (unit_id, title, module, sort)
        values ((select id from org_unit where name = 'NCR 1'), 'MedRep', 'medrep', 8) returning id::int as id`,
    );
    const seatId = seat?.id as number;
    const base = { name: "Lea Gomez", employeeCode: "E-2001", accountId: null };
    // Not an email, or someone's login already: refused, nothing made.
    const bad = await send("helen", "/api/hr/joiners", joiner(seatId, { ...base, loginEmail: "lea" }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { field: string } }).error.field).toBe("loginEmail");
    expect((await send("helen", "/api/hr/joiners", joiner(seatId, { ...base, loginEmail: "ryan@2mg.test" }))).status).toBe(409);

    const made = await send("helen", "/api/hr/joiners", joiner(seatId, { ...base, loginEmail: "Lea.Gomez@Gmail.com" }));
    expect(made.status, await made.clone().text()).toBe(200);
    const added = (await made.json()) as { personId: number; loginEmail: string; password: string };
    expect(added.loginEmail).toBe("lea.gomez@gmail.com");
    expect(added.password).toMatch(/^\S{12}$/);
    const lea = await read<HrPerson>("helen", `/api/hr/people/${added.personId}`);
    expect(lea).toMatchObject({ name: "Lea Gomez", login: "new", loginId: "lea.gomez@gmail.com" });
    expect(lea.record).toMatchObject({ employeeCode: "E-2001" });
    // They sign in with it and must choose their own password first.
    const first = await signIn("lea.gomez@gmail.com", added.password);
    expect(first.status).toBe(200);
    const me = ((await first.json()) as { me: Me & { mustChangePassword?: boolean } }).me;
    expect(me).toMatchObject({ role: "medrep", mustChangePassword: true });
  });

  it("keeps a seat for a joiner who starts later: nobody else is put in it", async () => {
    const [seat] = await rows<{ id: number }>(
      db,
      sql`insert into seat (unit_id, title, module, sort)
        values ((select id from org_unit where name = 'NCR 1'), 'MedRep', 'medrep', 9) returning id::int as id`,
    );
    const carlo = await account("carlo.reyes@2mginc.com");
    const later = await send(
      "helen",
      "/api/hr/joiners",
      joiner(seat?.id as number, {
        name: "Carlo Reyes",
        employeeCode: "e-1003",
        accountId: carlo.id,
        startsOn: addDays(todayManila(), 10),
      }),
    );
    expect(later.status).toBe(200);
    const { personId } = (await later.json()) as { personId: number };
    expect((await read<HrPerson>("helen", `/api/hr/people/${personId}`)).stage).toBe("joining");
    const list = await read<HrPeople>("helen", "/api/hr/people?stage=joining");
    expect(list.rows.map((one) => one.name)).toEqual(["Carlo Reyes"]);
    const form = await read<JoinerForm>("helen", "/api/hr/joiners/form");
    expect(form.seats.some((one) => one.id === seat?.id)).toBe(false);
    const other = await account("x@2mginc.com");
    const twice = await send(
      "helen",
      "/api/hr/joiners",
      joiner(seat?.id as number, { accountId: other.id }),
    );
    expect(twice.status).toBe(409);
  });

  it("logins and passwords are the Admin's: the old password and its sessions stop", async () => {
    const response = await signIn("ryan@2mg.test", PASSWORD);
    const cookie = response.headers.get("set-cookie")?.split(";")[0] as string;
    // HR changes no login any more.
    expect(
      (await send("helen", `/api/hr/people/${ids.ryan}/login`, { password: "new-from-hr-22" })).status,
    ).toBe(403);
    expect((await send("helen", `/api/org/people/${ids.ryan}/password`)).status).toBe(403);
    const given = await send("admin", `/api/org/people/${ids.ryan}/password`);
    expect(given.status).toBe(200);
    const { password } = (await given.json()) as { password: string };
    expect((await app.request("/api/me", { headers: { cookie } })).status).toBe(401);
    expect((await signIn("ryan@2mg.test", PASSWORD)).status).toBe(401);
    expect((await signIn("ryan@2mg.test", password)).status).toBe(200);
    expect(
      (await send("admin", `/api/admin/accounts/${ids.ryan}/email`, { email: "ryan.cruz@2mginc.com", password: PASSWORD }))
        .status,
    ).toBe(200);
    expect((await signIn("ryan.cruz@2mginc.com", password)).status).toBe(200);
    // The Admin's own is changed from its profile.
    expect((await send("admin", `/api/admin/accounts/${ids.admin}/email`, { email: "a@2mginc.com", password: PASSWORD })).status).toBe(400);
  });

  it("marks someone as left: the login stops, the seat falls vacant, the record stays", async () => {
    const list = await read<HrPeople>("helen", "/api/hr/people");
    const mia = list.rows.find((one) => one.name === "Mia Santos");
    expect(
      (await send("helen", `/api/hr/people/${mia?.personId}/left`, { reason: "" })).status,
    ).toBe(400);
    const left = await send("helen", `/api/hr/people/${mia?.personId}/left`, {
      reason: "Resigned",
    });
    expect(left.status).toBe(200);
    expect((await signIn("mia.santos@2mginc.com", miaPassword)).status).toBe(401);
    const record = await read<HrPerson>("helen", `/api/hr/people/${mia?.personId}`);
    expect(record).toMatchObject({ stage: "left", login: "off" });
    expect(record.record).toMatchObject({
      leftReason: "Resigned",
      leftOn: todayManila(),
    });
    expect(await (await send("helen", `/api/hr/people/${mia?.personId}/pay`, { password: PASSWORD })).json()).toMatchObject({ salary: 2_500_000 });
    expect(
      (await read<HrPeople>("helen", "/api/hr/people")).rows.some(
        (one) => one.name === "Mia Santos",
      ),
    ).toBe(false);
    expect(
      (await read<HrPeople>("helen", "/api/hr/people?stage=left")).rows.map((one) => one.name),
    ).toContain("Mia Santos");
    const form = await read<JoinerForm>("helen", "/api/hr/joiners/form");
    expect(form.seats.some((one) => one.team === "Mindanao")).toBe(true);
    // Marked as left by mistake: back at work, the login works again once a one-time password is given (a seat comes from Teams & people).
    expect(record.can.back).toBe(true);
    expect((await send("helen", `/api/hr/people/${mia?.personId}/back`, {})).status).toBe(200);
    expect((await send("helen", `/api/hr/people/${mia?.personId}/back`, {})).status).toBe(409);
    expect((await signIn("mia.santos@2mginc.com", miaPassword)).status).toBe(403);
    // A one-time password from the Admin opens it again.
    const given = await send("admin", `/api/org/people/${mia?.personId}/password`);
    expect(given.status).toBe(200);
    expect((await signIn("mia.santos@2mginc.com", ((await given.json()) as { password: string }).password)).status).toBe(200);
    const again = await read<HrPerson>("helen", `/api/hr/people/${mia?.personId}`);
    expect(again.record).toMatchObject({ leftReason: null, leftOn: null });
  });
});

describe("HR and the stock", () => {
  it("HR has no business in the stock: the API refuses it and HR's search finds no medicines", async () => {
    for (const path of ["/api/inventory", "/api/inventory/medicines", "/api/inventory/requests"])
      expect((await get("helen", path)).status).toBe(403);
    expect((await send("helen", "/api/inventory/requests", { name: "Anything" })).status).toBe(403);
    await db.execute(sql`insert into medicine (name, generic) values ('Stockcillin 500 mg', 'Stockcillin')`);
    const word = "Stockcillin";
    const found = await read<{ medicines: unknown[] }>("helen", `/api/search?q=${encodeURIComponent(word)}`);
    expect(found.medicines).toEqual([]);
    // Everyone else still looks the stock up as before.
    expect((await get("admin", "/api/inventory/medicines")).status).toBe(200);
    expect((await read<{ medicines: unknown[] }>("admin", `/api/search?q=${encodeURIComponent(word)}`)).medicines.length).toBeGreaterThan(0);
  });
});

describe("HR's search", () => {
  it("finds people only: anyone, by name, login ID, email or employee ID, those who left too", async () => {
    type Found = { medicines: unknown[]; customers: unknown[]; orders: unknown[]; people: { id: number; name: string; employeeCode?: string | null; left?: boolean }[] };
    const { rows: people } = await read<HrPeople>("helen", "/api/hr/people");
    const mia = people.find((one) => one.name === "Mia Santos");
    for (const word of ["Mia San", "mia.santos@2mginc", "1001"]) {
      const found = await read<Found>("helen", `/api/search?q=${encodeURIComponent(word)}`);
      expect(found.people.map((one) => one.id)).toContain(mia?.personId);
      expect([found.medicines, found.customers, found.orders]).toEqual([[], [], []]);
    }
    // Someone outside HR's own team: HR still finds them (a seller can't search people at all).
    expect((await read<Found>("helen", "/api/search?q=Ryan")).people.length).toBeGreaterThan(0);
  });
});

// Last: it moves a login between people (7 Dec, "ilagay sa ibang tao").
describe("a login ID given to someone else", () => {
  it("moves the email to them and signs the giver out; HR's and the Admin's", async () => {
    // HR's by default (7 Dec); a one-time password stays the Admin's.
    const can = (await read<HrPerson>("helen", `/api/hr/people/${ids.ryan}`)).can;
    expect(can).toMatchObject({ login: true, password: false });
    expect((await send("daniel", `/api/hr/people/${ids.ryan}/login/give`, { toPersonId: ids.daniel })).status).toBe(403);
    // The CEO's, the Admin's and HR's logins are the Admin's alone (7 Dec, the review): HR neither
    // changes their email nor moves a login from or to them, and its page shows no such button.
    expect((await read<HrPerson>("helen", `/api/hr/people/${ids.naresh}`)).can).toMatchObject({ login: false, password: false });
    for (const top of [ids.naresh, ids.admin]) {
      const refused = await send("helen", `/api/hr/people/${top}/login`, { email: "taken.over@2mginc.com" });
      expect(refused.status, await refused.clone().text()).toBe(403);
      expect((await send("helen", `/api/hr/people/${top}/login/give`, { toPersonId: ids.daniel })).status).toBe(403);
      expect((await send("helen", `/api/hr/people/${ids.ryan}/login/give`, { toPersonId: top })).status).toBe(403);
    }
    const [ceo] = await rows<{ email: string | null }>(db, sql`select email from person where id = ${ids.naresh}`);
    expect(ceo?.email).toBe("naresh@2mg.test");
    // The Admin still does: the CEO's login email is put as it was.
    const admins = await send("admin", `/api/hr/people/${ids.naresh}/login`, { email: "naresh@2mg.test" });
    expect(admins.status, await admins.clone().text()).toBe(200);
    expect((await send("helen", `/api/hr/people/${ids.ryan}/login/give`, { toPersonId: ids.ryan })).status).toBe(400);
    const [had] = await rows<{ email: string }>(db, sql`select email from person where id = ${ids.ryan}`);
    const given = await send("helen", `/api/hr/people/${ids.ryan}/login/give`, { toPersonId: ids.daniel });
    expect(given.status, await given.clone().text()).toBe(200);
    const [ryan] = await rows<{ email: string | null }>(db, sql`select email from person where id = ${ids.ryan}`);
    const [daniel] = await rows<{ email: string | null }>(db, sql`select email from person where id = ${ids.daniel}`);
    expect(ryan?.email).toBeNull();
    expect(daniel?.email).toBe(had?.email);
    expect((await get("ryan", "/api/me")).status).toBe(401);
    const back = await signIn(had?.email as string, PASSWORD);
    expect(((await back.json()) as { me: Me }).me.id).toBe(ids.daniel);
  });
});
