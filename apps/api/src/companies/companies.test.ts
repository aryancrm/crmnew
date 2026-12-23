// Several companies on one server (Aryan, 26 Nov 2026). What must hold: each company's data stays
// in its own database; a person signs in to their company by the domain after the @; a session
// of one company opens nothing in another; a new company starts with its own Admin and, if asked,
// another company's stock, and nothing else of it; a paused company's people can't work; and the
// control panel lets in only its own logins (their ID and password; no phone code since 26 Nov).

import { orderPrefix } from "../orders/placing";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { runChecks } from "../checks/integrity";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoInventory } from "../inventory/seed";
import { useGraph } from "../online/graph";
import { seedDemo } from "../seed";
import { asCompany, hasFeature, loginDomain, ownCompanyCode } from "./context";
import { ownDetailsIfSeeded } from "./start";
import { companyInfo, letterheadOf } from "../settings/service";
import { invoiceFromLabel } from "../orders/rules";
import { controlRoutes } from "./control-routes";
import { type CompanyList, memoryPlaces, openCompanies, type Running } from "./registry";
import { companyRouter } from "./router";

const PASSWORD = "test-password-1";
const PANEL_PASSWORD = "a-long-panel-password-1";
let controlDb: Database;
let main: Database;
let list: CompanyList;
let router: ReturnType<typeof companyRouter>;
let setupKey: string | null;
let gm: Running;
let gmPassword: string;
let panelCookie = "";

/** The cookies a response sets, joined onto those a browser had (a later one replaces its name). */
function jar(before: string, response: Response): string {
  const all = new Map(before.split("; ").filter(Boolean).map((one) => [one.split("=")[0] as string, one]));
  for (const line of response.headers.getSetCookie()) {
    const pair = line.split(";")[0] as string;
    const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
    if (value) all.set(name, pair);
    else all.delete(name);
  }
  return [...all.values()].join("; ");
}
const send = (path: string, options: { method?: string; body?: unknown; cookie?: string } = {}) =>
  router.request(path, {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json", cookie: options.cookie ?? "" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
const login = (email: string, password: string, cookie = "") => send("/api/auth/login", { body: { email, password }, cookie });
const codeOf = async (response: Response) => ((await response.clone().json()) as { error?: { code: string } }).error?.code;
const count = async (db: Database, query: ReturnType<typeof sql>) => (await rows<{ n: number }>(db, query))[0]?.n ?? 0;

beforeAll(async () => {
  main = openDatabase({ dir: "memory" });
  await migrate(main);
  await seedDemo(main, PASSWORD);
  await seedDemoInventory(main);
  const places = memoryPlaces(main);
  const control = await places.control();
  controlDb = control;
  list = await openCompanies({
    control,
    places,
    home: { name: "2MG Inc.", code: "2MG", loginDomain: "2mg.test" },
    ready: async (db) => createApp(db, { webUrl: "http://localhost:5180" }),
  });
  const panel = controlRoutes(control, list, { secure: false });
  vi.spyOn(console, "log").mockImplementation(() => {});
  setupKey = await panel.announceSetup();
  router = companyRouter(list, { secure: false, control: panel.app });
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("several companies on one server", () => {
  it("lists the server's own database as the first company, with a six-digit Org ID", () => {
    expect(list.all()).toHaveLength(1);
    expect(list.home().ref).toMatchObject({ name: "2MG Inc.", code: "2MG", loginDomain: "2mg.test", home: true });
    expect(list.home().ref.orgId).toMatch(/^[1-9][0-9]{5}$/);
  });

  it("signs the first company's people in as before, and the browser remembers the company", async () => {
    const response = await login("helen@2mg.test", PASSWORD);
    expect(response.status).toBe(200);
    expect(jar("", response)).toContain(`org=${list.home().ref.orgId}`);
  });

  it("adds a company with its own database, its own Admin and the stock it was asked to copy, nothing else", async () => {
    const medicines = await count(main, sql`select count(*)::int as n from medicine`);
    const pieces = await count(main, sql`select coalesce(sum(qty), 0)::int as n from stock where qty > 0`);
    const moves = await count(main, sql`select count(*)::int as n from stock_move`);
    expect(medicines).toBeGreaterThan(0);
    expect(pieces).toBeGreaterThan(0);

    const made = await list.add(
      { name: "GetMeds Philippines Inc.", code: "gm", loginId: "Admin@GetMeds.test", domain: "GetMeds.test", copyStockFrom: list.home().ref.orgId },
      null,
    );
    gm = made.company;
    gmPassword = made.password;
    expect(gm.ref).toMatchObject({ name: "GetMeds Philippines Inc.", code: "GM", loginDomain: "getmeds.test", home: false });
    expect(gm.ref.orgId).not.toBe(list.home().ref.orgId);
    expect(made.loginId).toBe("admin@getmeds.test");
    expect(made.stock).toMatchObject({ medicines, pieces });

    // Its own: one Admin, no orders, customers, invoices or money.
    expect(await count(gm.db, sql`select count(*)::int as n from person`)).toBe(1);
    for (const table of ["sales_order", "customer", "invoice", "payment", "lead"])
      expect(await count(gm.db, sql.raw(`select count(*)::int as n from ${table}`)), table).toBe(0); // nosemgrep
    // The stock: the same medicines and pieces, each shelf equal to its log.
    expect(await count(gm.db, sql`select count(*)::int as n from medicine`)).toBe(medicines);
    expect(await count(gm.db, sql`select coalesce(sum(qty), 0)::int as n from stock`)).toBe(pieces);
    expect(
      await count(gm.db, sql`select count(*)::int as n from stock s where s.qty <> (select coalesce(sum(m.qty), 0) from stock_move m where m.batch_id = s.batch_id and m.warehouse_id = s.warehouse_id)`),
    ).toBe(0);
    const checks = await runChecks(gm.db);
    expect(checks.checks.filter((one) => !one.ok).map((one) => `${one.key}: ${one.problems.join("; ")}`)).toEqual([]);
    // The first company's data didn't move.
    expect(await count(main, sql`select count(*)::int as n from stock_move`)).toBe(moves);
    expect(await count(main, sql`select count(*)::int as n from medicine`)).toBe(medicines);
    // A new medicine there gets its own next number, after the copied ones.
    const [next] = await rows<{ id: number }>(
      gm.db,
      sql`insert into medicine (code, name) values ('NEW-1', 'New one') returning id::int as id`,
    );
    expect(next?.id).toBeGreaterThan(await count(main, sql`select max(id)::int as n from medicine`));
  });

  it("names the new company's tree and login IDs after it", async () => {
    expect(asCompany(gm.ref, () => loginDomain())).toBe("getmeds.test");
    // Its order numbers start with its own code; ours stay "2MG-" (the audit of 22 Dec 2026).
    expect(asCompany(gm.ref, () => orderPrefix())).toBe("GM-");
    expect(orderPrefix()).toBe("2MG-");
    expect(loginDomain()).toBe("2mginc.com");
    const [root] = await rows<{ name: string }>(gm.db, sql`select name from org_unit where kind = 'company'`);
    expect(root?.name).toBe("GetMeds Philippines Inc.");
  });

  it("signs the new company's Admin in by its domain; their session opens nothing in another company", async () => {
    const response = await login("Admin@GetMeds.test", gmPassword);
    expect(response.status).toBe(200);
    const cookie = jar("", response);
    expect(cookie).toContain(`org=${gm.ref.orgId}`);
    const me = await send("/api/me", { cookie });
    expect(me.status).toBe(200);
    expect(((await me.json()) as { me: { role: string; mustChangePassword: boolean } }).me).toMatchObject({ role: "admin", mustChangePassword: true });
    expect(((await (await send("/api/company", { cookie })).json()) as { company: { name: string } }).company.name).toBe("GetMeds Philippines Inc.");

    // The same session sent to the first company: unknown there.
    const elsewhere = cookie.replace(`org=${gm.ref.orgId}`, `org=${list.home().ref.orgId}`);
    expect((await send("/api/me", { cookie: elsewhere })).status).toBe(401);
  });

  it("keeps one company's people out of another's", async () => {
    expect((await login("helen@getmeds.test", PASSWORD)).status).toBe(401);
    expect((await login("admin@2mg.test", gmPassword)).status).toBe(401);
    // The domain typed wins over the company the browser remembers.
    const gmBrowser = `org=${gm.ref.orgId}`;
    expect((await login("helen@2mg.test", PASSWORD, gmBrowser)).status).toBe(200);
    expect(((await (await send("/api/company", { cookie: gmBrowser })).json()) as { company: { code: string } }).company.code).toBe("GM");
    expect(((await (await send("/api/company")).json()) as { company: { code: string } }).company.code).toBe("2MG");
    // A made-up Org ID in the cookie is just the first company.
    expect(((await (await send("/api/company", { cookie: "org=999999x" })).json()) as { company: { code: string } }).company.code).toBe("2MG");
  });

  it("signs someone in to the company that has their email, whatever its domain (27 Nov)", async () => {
    // A 2MG employee whose work email is on GetMeds' domain, and one on Gmail: both are 2MG's.
    await main.execute(sql`update person set email = 'fiona.sales@getmeds.test' where email = 'fiona@2mg.test'`);
    await main.execute(sql`update person set email = 'marco.2mg@gmail.com' where email = 'marco@2mg.test'`);
    for (const email of ["fiona.sales@getmeds.test", "marco.2mg@gmail.com"]) {
      const response = await login(email, PASSWORD, `org=${gm.ref.orgId}`);
      expect(response.status, email).toBe(200);
      expect(jar("", response)).toContain(`org=${list.home().ref.orgId}`);
    }
    // Nobody has it: the domain's own company answers, as before (a wrong login there).
    expect((await login("nobody@getmeds.test", PASSWORD)).status).toBe(401);
    await main.execute(sql`update person set email = 'fiona@2mg.test' where email = 'fiona.sales@getmeds.test'`);
    await main.execute(sql`update person set email = 'marco@2mg.test' where email = 'marco.2mg@gmail.com'`);
  });

  it("keeps accounts of both companies on one browser: add, list, switch, remove (27 Nov)", async () => {
    type Accounts = { accounts: { key: string; name: string; company: string | null; current: boolean }[] };
    // Getmeds' Admin has chosen their own password by now.
    await gm.db.execute(sql`update person set must_change_password = false where role = 'admin'`);
    const gmSessions = await count(gm.db, sql`select count(*)::int as n from session`);
    // A 2MG person signs in; then adds Getmeds' Admin (another company's email) beside it.
    let cookie = jar("", await login("helen@2mg.test", PASSWORD));
    const added = await send("/api/auth/login", { body: { email: "Admin@GetMeds.test", password: gmPassword, add: true }, cookie });
    expect(added.status, await added.clone().text()).toBe(200);
    cookie = jar(cookie, added);
    expect(cookie).toContain(`org=${gm.ref.orgId}`);
    const listed = await send("/api/auth/accounts", { cookie });
    expect(listed.status, await listed.clone().text()).toBe(200);
    const both = (await listed.json()) as Accounts;
    expect(both.accounts.map((one) => [one.name, one.company, one.current])).toEqual([
      ["Admin", "GM", true],
      ["Helen", "2MG", false],
    ]);

    // Switch back to the 2MG account: the browser is 2MG's again.
    const helen = both.accounts.find((one) => one.name === "Helen");
    const switched = await send("/api/auth/switch", { body: { key: helen?.key }, cookie });
    expect(switched.status).toBe(200);
    cookie = jar(cookie, switched);
    expect(cookie).toContain(`org=${list.home().ref.orgId}`);
    expect(((await (await send("/api/me", { cookie })).json()) as { me: { name: string } }).me.name).toBe("Helen");
    const back = (await (await send("/api/auth/accounts", { cookie })).json()) as Accounts;
    expect(back.accounts.map((one) => [one.name, one.company, one.current])).toEqual([
      ["Helen", "2MG", true],
      ["Admin", "GM", false],
    ]);

    // Remove Getmeds' account from here: it is signed out in Getmeds' database too.
    const gmKey = back.accounts.find((one) => one.company === "GM")?.key;
    const removed = await send("/api/auth/accounts/remove", { body: { key: gmKey }, cookie });
    expect(removed.status).toBe(200);
    cookie = jar(cookie, removed);
    expect(((await (await send("/api/auth/accounts", { cookie })).json()) as Accounts).accounts.map((one) => one.name)).toEqual(["Helen"]);
    expect(await count(gm.db, sql`select count(*)::int as n from session`)).toBe(gmSessions);
    expect((await send("/api/auth/logout", { body: {}, cookie })).status).toBe(200);
  });

  it("keeps a browser inside its company after signing out of a system, until it signs out of the company", async () => {
    // Aryan, 27 Nov: "signing out of Management should leave that app, not the company".
    type Answer = { inside: boolean; company: { code: string } };
    const asked = async (cookie = "") => (await (await send("/api/company", { cookie })).json()) as Answer;
    // A new browser isn't inside any company yet: the company's sign-in comes first.
    expect((await asked()).inside).toBe(false);
    let cookie = jar("", await login("helen@2mg.test", PASSWORD));
    expect(await asked(cookie)).toMatchObject({ inside: true, company: { code: "2MG" } });
    // Signed out of a system: still inside the company.
    cookie = jar(cookie, await send("/api/auth/logout", { method: "POST", cookie }));
    expect((await send("/api/me", { cookie })).status).toBe(401);
    expect(await asked(cookie)).toMatchObject({ inside: true, company: { code: "2MG" } });
    // Signed out of the company: out of it, the next person starts at its sign-in.
    cookie = jar(cookie, await send("/api/auth/leave-company", { method: "POST", cookie }));
    expect(cookie).not.toContain("org=");
    expect((await asked(cookie)).inside).toBe(false);
  });

  it("stops a paused company's people, and lets them in again when it is resumed", async () => {
    const signedIn = jar("", await login("admin@getmeds.test", gmPassword));
    await list.pause(gm.ref.orgId, "Not paid", null);
    const refused = await login("admin@getmeds.test", gmPassword);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("company_paused");
    expect((await send("/api/me", { cookie: signedIn })).status).toBe(403);
    await list.resume(gm.ref.orgId, null);
    expect((await send("/api/me", { cookie: signedIn })).status).toBe(200);
    // 2MG is a company like the others (Aryan, 26 Nov): it pauses and resumes the same way.
    await list.pause(list.home().ref.orgId, "A test", null);
    expect((await login("helen@2mg.test", PASSWORD)).status).toBe(403);
    await list.resume(list.home().ref.orgId, null);
    expect((await login("helen@2mg.test", PASSWORD)).status).toBe(200);
  });

  it("checks a new company's name, code, login ID and its own domain (optional, 4 Dec)", async () => {
    const base = { name: "Another", code: "AN", loginId: "info@another.test" };
    // One email signs in to one company; a domain is one company's, and never a free mail service's.
    await expect(list.add({ ...base, loginId: "admin@getmeds.test" }, null)).rejects.toMatchObject({ field: "loginId" });
    await expect(list.add({ ...base, domain: "getmeds.test" }, null)).rejects.toMatchObject({ field: "domain" });
    await expect(list.add({ ...base, domain: "gmail.com" }, null)).rejects.toMatchObject({ field: "domain" });
    await expect(list.add({ ...base, domain: "not a domain" }, null)).rejects.toMatchObject({ field: "domain" });
    await expect(list.add({ ...base, code: "2MG" }, null)).rejects.toMatchObject({ field: "code" });
    await expect(list.add({ ...base, code: "A" }, null)).rejects.toMatchObject({ field: "code" });
    await expect(list.add({ ...base, loginId: "not an email" }, null)).rejects.toMatchObject({ field: "loginId" });
    expect(list.all()).toHaveLength(2);
  });
});

describe("the first company's login ID on the list's first start", () => {
  it("becomes the one given (HOME_COMPANY_LOGIN), once, and its Admin signs in with it", async () => {
    const own = openDatabase({ dir: "memory" });
    await migrate(own);
    await seedDemo(own, PASSWORD);
    const places = memoryPlaces(own);
    const open = (loginId: string) =>
      openCompanies({
        control: placesControl,
        places,
        home: { name: "2MG Inc.", code: "2MG", loginDomain: "2mg.test", loginId },
        ready: async (db) => createApp(db, { webUrl: "http://localhost:5180" }),
      });
    const placesControl = await places.control();
    const first = await open("Info@2mg.test");
    expect((await first.adminOf(first.home()))?.login).toBe("info@2mg.test");
    // A later start leaves a login ID changed since as it is.
    await first.change(first.home().ref.orgId, { loginId: "office@2mg.test" }, null);
    const again = await open("info@2mg.test");
    expect((await again.adminOf(again.home()))?.login).toBe("office@2mg.test");
  });
});

describe("the control panel", () => {
  it("is set up once, with the key from the server's log (no phone code: Aryan, 26 Nov)", async () => {
    expect(await (await send("/api/control/me")).json()).toEqual({ me: null, setup: true });
    expect(setupKey).toBeTruthy();
    const wrong = await send("/api/control/setup", { body: { key: "not-it", loginId: "1001", name: "Aryan", password: PANEL_PASSWORD } });
    expect(await codeOf(wrong)).toBe("wrong_key");
    expect(await codeOf(await send("/api/control/setup", { body: { key: setupKey, loginId: "1001", name: "Aryan", password: "short" } }))).toBe("invalid");
    // Eight characters are enough (Aryan, 26 Nov); seven aren't.
    expect(await codeOf(await send("/api/control/setup", { body: { key: setupKey, loginId: "1001", name: "Aryan", password: "seven77" } }))).toBe("invalid");

    // Made and signed in at once.
    const done = await send("/api/control/setup", { body: { key: setupKey, loginId: "1001", name: "Aryan", password: PANEL_PASSWORD } });
    expect(done.status).toBe(200);
    expect(await done.clone().json()).toEqual({ me: { loginId: "1001", name: "Aryan", role: "super_admin", mustChange: false } });
    panelCookie = jar("", done);
    expect(await (await send("/api/control/me", { cookie: panelCookie })).json()).toEqual({ me: { loginId: "1001", name: "Aryan", role: "super_admin", mustChange: false }, setup: false });
    expect(await codeOf(await send("/api/control/setup", { body: { key: setupKey, loginId: "1002", name: "X", password: PANEL_PASSWORD } }))).toBe("done");
    // A company's session isn't a panel session.
    expect((await send("/api/control/companies", { cookie: jar("", await login("naresh@2mg.test", PASSWORD)) })).status).toBe(401);
  });

  it("signs in with the login ID and the password", async () => {
    expect((await send("/api/control/login", { body: { loginId: "1001", password: "wrong-password-1" } })).status).toBe(401);
    expect((await send("/api/control/login", { body: { loginId: "nobody", password: PANEL_PASSWORD } })).status).toBe(401);
    const signed = await send("/api/control/login", { body: { loginId: "1001", password: PANEL_PASSWORD } });
    expect(signed.status).toBe(200);
    expect((await send("/api/control/companies", { cookie: jar("", signed) })).status).toBe(200);
  });

  it("the company sign-in page takes a control panel login too, only with its right password", async () => {
    const wrong = await login("1001", "wrong-password-1");
    expect(wrong.status).toBe(401);
    expect(await codeOf(wrong)).toBe("wrong_login");
    const signed = await login("1001", PANEL_PASSWORD);
    expect(signed.status).toBe(200);
    expect(await signed.clone().json()).toEqual({ panel: true });
    expect((await send("/api/control/companies", { cookie: jar("", signed) })).status).toBe(200);
    // A company person's sign-in is the company's, as before.
    expect(((await (await login("naresh@2mg.test", PASSWORD)).json()) as { me?: { role: string } }).me?.role).toBe("ceo");
  });

  it("lists and adds companies, and gives a company's Admin a new one-time password", async () => {
    expect((await send("/api/control/companies")).status).toBe(401);
    const listed = (await (await send("/api/control/companies", { cookie: panelCookie })).json()) as {
      companies: { orgId: string; code: string; people: number; home: boolean; admin: string | null }[];
    };
    expect(listed.companies.map((one) => [one.code, one.home])).toEqual([["2MG", true], ["GM", false]]);
    expect(listed.companies[1]).toMatchObject({ people: 1, loginId: "admin@getmeds.test" });

    const added = await send("/api/control/companies", {
      cookie: panelCookie,
      // No domain of its own (4 Dec): its login ID is a Gmail, and its short logins end in its Org ID.
      body: { name: "Third Pharma Inc.", code: "tp", loginId: "third.pharma@gmail.com" },
    });
    expect(added.status, await added.clone().text()).toBe(200);
    const third = (await added.json()) as { orgId: string; loginId: string; password: string };
    expect(third.loginId).toBe("third.pharma@gmail.com");
    expect((await login("third.pharma@gmail.com", third.password)).status).toBe(200);
    const thirdOne = list.byOrgId(third.orgId);
    expect(thirdOne?.ref.loginDomain).toBe(third.orgId);
    expect(thirdOne?.row.loginDomain).toBeNull();
    // The domain is set and taken away on its own; the login ID stays as it was.
    const withDomain = await send(`/api/control/companies/${third.orgId}`, { method: "PATCH", cookie: panelCookie, body: { domain: "thirdpharma.test" } });
    expect(withDomain.status, await withDomain.clone().text()).toBe(200);
    expect(list.byOrgId(third.orgId)?.ref.loginDomain).toBe("thirdpharma.test");
    expect(await codeOf(await send(`/api/control/companies/${third.orgId}`, { method: "PATCH", cookie: panelCookie, body: { domain: "yahoo.com" } }))).toBe("invalid");
    expect((await send(`/api/control/companies/${third.orgId}`, { method: "PATCH", cookie: panelCookie, body: { domain: null } })).status).toBe(200);
    expect(list.byOrgId(third.orgId)?.ref.loginDomain).toBe(third.orgId);
    expect((await login("third.pharma@gmail.com", third.password)).status).toBe(200);

    const given = await send(`/api/control/companies/${gm.ref.orgId}/admin-password`, { cookie: panelCookie, body: {} });
    const fresh = (await given.json()) as { loginId: string; password: string };
    expect(fresh.loginId).toBe("admin@getmeds.test");
    expect((await login("admin@getmeds.test", gmPassword)).status).toBe(401);
    expect((await login("admin@getmeds.test", fresh.password)).status).toBe(200);

    const events = (await (await send("/api/control/events", { cookie: panelCookie })).json()) as { events: { what: string }[] };
    expect(events.events.map((one) => one.what)).toEqual(expect.arrayContaining(["added", "admin_password", "paused", "resumed", "panel_login_made"]));
  });

  it("switches PAP on and off per company: ours has it, a new one starts without (11 Dec)", async () => {
    expect(list.home().ref.features).toEqual(["pap"]);
    expect(gm.ref.features ?? []).toEqual([]);
    const papOf = (orgId: string) => asCompany((list.byOrgId(orgId) as Running).ref, () => hasFeature("pap"));
    expect(papOf(list.home().ref.orgId)).toBe(true);
    expect(papOf(gm.ref.orgId)).toBe(false);
    // The first company's people are told it has PAP, with their /api/me.
    const helen = jar("", await login("helen@2mg.test", PASSWORD));
    expect(((await (await send("/api/me", { cookie: helen })).json()) as { me: { features: string[] } }).me.features).toEqual(["pap"]);

    const on = await send(`/api/control/companies/${gm.ref.orgId}/features`, { cookie: panelCookie, body: { key: "pap", on: true } });
    expect(on.status, await on.clone().text()).toBe(200);
    expect(papOf(gm.ref.orgId)).toBe(true);
    expect((await send(`/api/control/companies/${gm.ref.orgId}/features`, { cookie: panelCookie, body: { key: "pap", on: false } })).status).toBe(200);
    expect(papOf(gm.ref.orgId)).toBe(false);
    expect(await codeOf(await send(`/api/control/companies/${gm.ref.orgId}/features`, { cookie: panelCookie, body: { key: "nope", on: true } }))).toBe("invalid");
    const listed = (await (await send("/api/control/companies", { cookie: panelCookie })).json()) as { companies: { code: string; features: string[] }[] };
    expect(listed.companies.find((one) => one.code === "2MG")?.features).toEqual(["pap"]);
    const events = (await (await send("/api/control/events", { cookie: panelCookie })).json()) as { events: { what: string }[] };
    expect(events.events.map((one) => one.what)).toEqual(expect.arrayContaining(["feature_on", "feature_off"]));
  });

  it("switches an app off and on per company: nobody signs in to it, its tile goes, it can't be given (PLAN 51)", async () => {
    const home = list.home().ref.orgId;
    expect(list.home().ref.appsOff ?? []).toEqual([]);
    const hrLogin = () => send("/api/auth/login", { body: { email: "helen@2mg.test", password: PASSWORD, workspace: "hr" } });
    expect((await hrLogin()).status).toBe(200);

    const off = await send(`/api/control/companies/${home}/apps`, { cookie: panelCookie, body: { key: "hr", on: false } });
    expect(off.status, await off.clone().text()).toBe(200);
    expect(list.home().ref.appsOff).toEqual(["hr"]);
    // HR's own people can't sign in to HR; nothing of theirs is gone.
    expect(await codeOf(await hrLogin())).toBe("wrong_department");
    // Another app of the company still opens; it is told which apps it hasn't.
    const helen = jar("", await login("helen@2mg.test", PASSWORD));
    expect(((await (await send("/api/me", { cookie: helen })).json()) as { me: { appsOff: string[] } }).me.appsOff).toEqual(["hr"]);
    // The always-on apps can't be switched off.
    expect(await codeOf(await send(`/api/control/companies/${home}/apps`, { cookie: panelCookie, body: { key: "admin", on: false } }))).toBe("invalid");

    expect((await send(`/api/control/companies/${home}/apps`, { cookie: panelCookie, body: { key: "hr", on: true } })).status).toBe(200);
    expect(list.home().ref.appsOff).toEqual([]);
    expect((await hrLogin()).status).toBe(200);
    const listed = (await (await send("/api/control/companies", { cookie: panelCookie })).json()) as { companies: { code: string; appsOff: string[] }[] };
    expect(listed.companies.find((one) => one.code === "2MG")?.appsOff).toEqual([]);
    const events = (await (await send("/api/control/events", { cookie: panelCookie })).json()) as { events: { what: string }[] };
    expect(events.events.map((one) => one.what)).toEqual(expect.arrayContaining(["app_off", "app_on"]));
  });

  it("changes a company's login ID: the first company's becomes info@, and signs in with it", async () => {
    const home = list.home().ref.orgId;
    const taken = await send(`/api/control/companies/${home}`, { method: "PATCH", cookie: panelCookie, body: { loginId: "helen@2mg.test" } });
    expect(taken.status).toBe(409);
    const changed = await send(`/api/control/companies/${home}`, { method: "PATCH", cookie: panelCookie, body: { loginId: "Info@2MG.test" } });
    expect(changed.status).toBe(200);
    expect(((await changed.json()) as { loginId: string }).loginId).toBe("info@2mg.test");
    // The Admin signs in with it (their own password unchanged); nobody else's login moved.
    expect((await login("info@2mg.test", PASSWORD)).status).toBe(200);
    expect((await login("helen@2mg.test", PASSWORD)).status).toBe(200);
    expect(list.home().ref.loginDomain).toBe("2mg.test");
    const listed = (await (await send("/api/control/companies", { cookie: panelCookie })).json()) as { companies: { code: string; loginId: string }[] };
    expect(listed.companies.find((one) => one.code === "2MG")?.loginId).toBe("info@2mg.test");
  });

  it("has more logins, each a Super Admin or Platform Support, managed by a Super Admin (4 Dec)", async () => {
    // A Super Admin adds a Platform Support login; it gets a one-time password, shown once.
    expect(await codeOf(await send("/api/control/team", { cookie: panelCookie, body: { name: "Mia", loginId: "1001", role: "support" } }))).toBe("taken");
    const added = await send("/api/control/team", { cookie: panelCookie, body: { name: "Mia", loginId: "mia", role: "support" } });
    expect(added.status).toBe(200);
    const { id: miaId, password: miaOneTime } = (await added.json()) as { id: number; password: string };

    // Mia signs in, and must choose her own password before anything opens.
    const first = await send("/api/control/login", { body: { loginId: "mia", password: miaOneTime } });
    expect(await first.clone().json()).toMatchObject({ me: { role: "support", mustChange: true } });
    let mia = jar("", first);
    expect(await codeOf(await send("/api/control/companies", { cookie: mia }))).toBe("must_change_password");
    expect(await codeOf(await send("/api/control/password", { cookie: mia, body: { current: "nope", password: "mias-own-password" } }))).toBe("wrong_password");
    expect((await send("/api/control/password", { cookie: mia, body: { current: miaOneTime, password: "mias-own-password" } })).status).toBe(200);

    // Support sees the companies and the activity and resets a company's admin password; nothing else.
    expect((await send("/api/control/companies", { cookie: mia })).status).toBe(200);
    expect((await send("/api/control/events", { cookie: mia })).status).toBe(200);
    expect((await send(`/api/control/companies/${gm.ref.orgId}/admin-password`, { cookie: mia, body: {} })).status).toBe(200);
    gmPassword = ((await (await send(`/api/control/companies/${gm.ref.orgId}/admin-password`, { cookie: panelCookie, body: {} })).json()) as { password: string }).password;
    for (const [path, method, body] of [
      ["/api/control/companies", "POST", { name: "X Inc.", code: "XX", loginId: "info@x.test" }],
      [`/api/control/companies/${gm.ref.orgId}`, "PATCH", { name: "Renamed" }],
      [`/api/control/companies/${gm.ref.orgId}/pause`, "POST", { reason: "" }],
      ["/api/control/team", "GET", undefined],
      ["/api/control/team", "POST", { name: "Z", loginId: "zed", role: "super_admin" }],
      [`/api/control/team/${miaId}`, "PATCH", { role: "super_admin" }],
    ] as const)
      expect(await codeOf(await send(path, { method, cookie: mia, body }))).toBe("forbidden");

    // The Super Admin sees the logins, and can't take away their own role or switch themselves off.
    const team = (await (await send("/api/control/team", { cookie: panelCookie })).json()) as { team: { id: number; loginId: string; role: string }[] };
    expect(team.team.map((one) => [one.loginId, one.role])).toEqual([["1001", "super_admin"], ["mia", "support"]]);
    const aryanId = team.team.find((one) => one.loginId === "1001")?.id;
    expect(await codeOf(await send(`/api/control/team/${aryanId}`, { method: "PATCH", cookie: panelCookie, body: { role: "support" } }))).toBe("self");
    expect(await codeOf(await send(`/api/control/team/${aryanId}/deactivate`, { cookie: panelCookie, body: {} }))).toBe("self");

    // A new one-time password signs Mia out everywhere; switched off, she can't sign in; back on, a new one.
    const reset = (await (await send(`/api/control/team/${miaId}/password`, { cookie: panelCookie, body: {} })).json()) as { password: string };
    expect((await send("/api/control/events", { cookie: mia })).status).toBe(401);
    expect((await send("/api/control/login", { body: { loginId: "mia", password: "mias-own-password" } })).status).toBe(401);
    mia = jar("", await send("/api/control/login", { body: { loginId: "mia", password: reset.password } }));
    expect((await send(`/api/control/team/${miaId}/deactivate`, { cookie: panelCookie, body: {} })).status).toBe(200);
    expect(await (await send("/api/control/me", { cookie: mia })).json()).toMatchObject({ me: null });
    expect((await send("/api/control/login", { body: { loginId: "mia", password: reset.password } })).status).toBe(401);
    const back = (await (await send(`/api/control/team/${miaId}/reactivate`, { cookie: panelCookie, body: {} })).json()) as { password: string };
    expect((await send("/api/control/login", { body: { loginId: "mia", password: back.password } })).status).toBe(200);

    // Her role can be changed both ways, and she can be switched off again.
    expect((await send(`/api/control/team/${miaId}`, { method: "PATCH", cookie: panelCookie, body: { role: "super_admin" } })).status).toBe(200);
    expect((await send(`/api/control/team/${miaId}`, { method: "PATCH", cookie: panelCookie, body: { role: "support" } })).status).toBe(200);
    expect((await send(`/api/control/team/${miaId}/deactivate`, { cookie: panelCookie, body: {} })).status).toBe(200);

    // Login IDs change: a Super Admin changes anyone's (not to one in use), one's own needs the password.
    expect(await codeOf(await send(`/api/control/team/${miaId}`, { method: "PATCH", cookie: panelCookie, body: { loginId: "1001" } }))).toBe("taken");
    expect((await send(`/api/control/team/${miaId}`, { method: "PATCH", cookie: panelCookie, body: { loginId: "mia.santos" } })).status).toBe(200);
    expect(await codeOf(await send("/api/control/login-id", { cookie: panelCookie, body: { loginId: "aryan", current: "wrong-one" } }))).toBe("wrong_password");
    expect((await send("/api/control/login-id", { cookie: panelCookie, body: { loginId: "aryan", current: PANEL_PASSWORD } })).status).toBe(200);
    expect(await (await send("/api/control/me", { cookie: panelCookie })).json()).toMatchObject({ me: { loginId: "aryan" } });
    expect((await send("/api/control/login", { body: { loginId: "aryan", password: PANEL_PASSWORD } })).status).toBe(200);
    // An email works as a login ID too (4 Dec), typed in any case; spaces don't.
    expect(await codeOf(await send("/api/control/login-id", { cookie: panelCookie, body: { loginId: "ai 4", current: PANEL_PASSWORD } }))).toBe("invalid");
    expect((await send("/api/control/login-id", { cookie: panelCookie, body: { loginId: "AI4@GetMeds.ph", current: PANEL_PASSWORD } })).status).toBe(200);
    expect((await send("/api/control/login", { body: { loginId: "ai4@getmeds.ph", password: PANEL_PASSWORD } })).status).toBe(200);
    expect((await send("/api/control/login-id", { cookie: panelCookie, body: { loginId: "1001", current: PANEL_PASSWORD } })).status).toBe(200);

    const events = (await (await send("/api/control/events", { cookie: panelCookie })).json()) as { events: { what: string }[] };
    expect(events.events.map((one) => one.what)).toEqual(
      expect.arrayContaining(["team_added", "login_id_changed", "password_changed", "team_password", "team_deactivated", "team_reactivated", "team_changed"]),
    );
  });

  it("locks a panel login after five wrong tries", async () => {
    for (let i = 0; i < 5; i += 1)
      await send("/api/control/login", { body: { loginId: "1001", password: `wrong-${i}-password` } });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 120_000 });
    const locked = await send("/api/control/login", { body: { loginId: "1001", password: PANEL_PASSWORD } });
    expect(locked.status).toBe(429);
    vi.useRealTimers();
  });

  it("opens again with the right password once the lock has run out", async () => {
    // The lock of the test above, moved into the past: the 15 minutes are over.
    await controlDb.execute(sql`update control_person set locked_until = now() - interval '1 minute' where login_id = '1001'`);
    expect((await send("/api/control/login", { body: { loginId: "1001", password: PANEL_PASSWORD } })).status).toBe(200);
    // And five new wrong tries lock it again, for 15 minutes only.
    for (let i = 0; i < 5; i += 1)
      expect((await send("/api/control/login", { body: { loginId: "1001", password: `wrong-again-${i}` } })).status).toBe(401);
    expect((await send("/api/control/login", { body: { loginId: "1001", password: PANEL_PASSWORD } })).status).toBe(429);
    await controlDb.execute(sql`update control_person set locked_until = now() - interval '1 minute' where login_id = '1001'`);
    expect((await send("/api/control/login", { body: { loginId: "1001", password: PANEL_PASSWORD } })).status).toBe(200);
  });
});

describe("each company's own Facebook pages, websites and links (Aryan, 26 Nov)", () => {
  const SECRET = "meta-app-secret";
  const meta = (page: string, mid: string) => {
    const text = JSON.stringify({
      object: "page",
      entry: [{ id: page, messaging: [{ sender: { id: `psid-${mid}` }, recipient: { id: page }, timestamp: Date.now(), message: { mid, text: "Hello" } }] }],
    });
    return router.request("/webhooks/messenger", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", SECRET).update(text).digest("hex")}` },
      body: text,
    });
  };
  const kept = (db: Database, page: string) => count(db, sql`select count(*)::int as n from inbox_event where page_key = ${page}`);

  beforeAll(async () => {
    vi.stubEnv("MESSENGER_APP_SECRET", SECRET);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Meta answers nothing here: only where each message is kept is checked.
    useGraph({ call: async () => ({ data: null, error: "Not in tests.", code: 1 }), fetchFile: async () => null });
    await main.execute(sql`insert into channel_account (kind, key, name, secret) values ('messenger', 'page-2mg', '2MG Inc.', 'x')`);
    await gm.db.execute(sql`insert into channel_account (kind, key, name, secret) values ('messenger', 'page-gm', 'GetMeds', 'x')`);
  });
  afterAll(() => {
    useGraph(null);
    vi.unstubAllEnvs();
  });

  it("keeps a Facebook message in the company that connected its page, and nowhere else", async () => {
    expect((await meta("page-gm", "m-gm-1")).status).toBe(200);
    expect(await kept(gm.db, "page-gm")).toBe(1);
    expect(await kept(main, "page-gm")).toBe(0);
    expect((await meta("page-2mg", "m-2mg-1")).status).toBe(200);
    expect(await kept(main, "page-2mg")).toBe(1);
    expect(await kept(gm.db, "page-2mg")).toBe(0);
  });

  it("keeps a page nobody connected waiting at the first company's, as before", async () => {
    expect((await meta("page-nobody", "m-x-1")).status).toBe(200);
    expect(await count(main, sql`select count(*)::int as n from inbox_event where page_key = 'page-nobody' and state = 'unrouted'`)).toBe(1);
    expect(await kept(gm.db, "page-nobody")).toBe(0);
  });

  it("refuses a Facebook message Meta didn't sign, in every company", async () => {
    const response = await router.request("/webhooks/messenger", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" },
      body: JSON.stringify({ object: "page", entry: [{ id: "page-gm", messaging: [] }] }),
    });
    expect(response.status).toBe(401);
  });

  it("sends a website's call to the company its address names (its Org ID), else the first company", async () => {
    // Unsigned, so each refuses it: which company answered is what is checked (its own websites).
    const theirs = await router.request(`/webhooks/store/${gm.ref.orgId}`, { method: "POST", body: "{}" });
    const ours = await router.request("/webhooks/store/2mg", { method: "POST", body: "{}" });
    expect(theirs.status).toBe(ours.status);
    const seen: string[] = [];
    const spy = vi.spyOn(gm.app, "fetch").mockImplementation(async () => {
      seen.push("gm");
      return new Response("{}", { status: 200 });
    });
    await router.request(`/webhooks/store/${gm.ref.orgId}/order-progress`, { method: "POST", body: "{}" });
    await router.request("/webhooks/store/2mg/order-progress", { method: "POST", body: "{}" });
    spy.mockRestore();
    expect(seen).toEqual(["gm"]);
  });

  it("opens a link that names its company (?org=) in that company, without signing in", async () => {
    const seen: string[] = [];
    const spy = vi.spyOn(gm.app, "fetch").mockImplementation(async () => {
      seen.push("gm");
      return new Response("{}", { status: 404 });
    });
    await router.request(`/api/public/quotation/some-token?org=${gm.ref.orgId}`);
    await router.request(`/api/auth/welcome?org=${gm.ref.orgId}`, { method: "POST", body: "{}" });
    await router.request("/api/public/quotation/some-token");
    await router.request("/api/public/quotation/some-token?org=12x456");
    spy.mockRestore();
    expect(seen).toEqual(["gm", "gm"]);
  });

  it("sends a request to join to the company of the email's domain", async () => {
    const asked = (email: string) =>
      send("/api/auth/sign-up", { body: { firstName: "Ana", lastName: "Reyes", email, phone: "09171234567", department: "online" } });
    expect((await asked("ana.reyes@getmeds.test")).status).toBeLessThan(500);
    expect((await asked("ben.cruz@2mg.test")).status).toBeLessThan(500);
    expect(await count(gm.db, sql`select count(*)::int as n from sign_up where email = 'ana.reyes@getmeds.test'`)).toBeLessThanOrEqual(1);
    expect(await count(main, sql`select count(*)::int as n from sign_up where email = 'ana.reyes@getmeds.test'`)).toBe(0);
    expect(await count(gm.db, sql`select count(*)::int as n from sign_up where email = 'ben.cruz@2mg.test'`)).toBe(0);
  });
});

describe("everything separate inside each company (Aryan, 26 Nov night)", () => {
  it("names, papers and invoices are each company's own; nothing of one shows in the other", async () => {
    // GetMeds's own name everywhere inside it; 2MG's inside 2MG.
    const inGm = await asCompany(gm.ref, async () => ({
      details: await companyInfo(gm.db),
      letterhead: await letterheadOf(gm.db),
      billing: invoiceFromLabel(),
      code: ownCompanyCode(),
    }));
    expect(inGm.details.name).toBe(gm.ref.name);
    expect(inGm.letterhead.name).toBe(gm.ref.name);
    expect(inGm.billing).toBe(gm.ref.name);
    expect(inGm.code).toBe(gm.ref.code);
    // No invoice series of its own yet: never 2MG's numbers.
    expect(inGm.details.invoiceSeries).toBe("");
    const home = list.home();
    const inHome = await asCompany(home.ref, async () => ({ details: await companyInfo(main), billing: invoiceFromLabel() }));
    expect(inHome.details.invoiceSeries).toBe("2MG-SI-");
    expect(inHome.billing).toBe(home.ref.name);
    // "2mg" on a row is the company itself in each; an older invoice issued under GetMeds inside
    // 2MG before the separation keeps GetMeds's name, as it was issued.
    expect(await asCompany(gm.ref, async () => invoiceFromLabel("2mg"))).toBe(gm.ref.name);
    expect(await asCompany(home.ref, async () => [invoiceFromLabel("2mg"), invoiceFromLabel("gpi")])).toEqual([
      home.ref.name,
      "Getmeds Philippines Incorporated",
    ]);

    // Each company's Admin sees and saves its own details alone (no tab of another company).
    const fresh = await list.newAdminPassword(gm.ref.orgId, null);
    const gmLogin = fresh.loginId ?? "";
    expect(gmLogin).toContain("@getmeds.test");
    let gmAdmin = jar("", await login(gmLogin, fresh.password));
    const changed = await send("/api/auth/password", { cookie: gmAdmin, body: { current: fresh.password, next: "getmeds-own-pass-1" } });
    expect(changed.status, await changed.clone().text()).toBe(200);
    gmAdmin = jar(gmAdmin, changed);
    gmAdmin = jar("", await login(gmLogin, "getmeds-own-pass-1"));
    const settings = (await (await send("/api/settings", { cookie: gmAdmin })).json()) as Record<string, unknown> & { company: { name: string } };
    expect(settings.companies).toBeUndefined();
    expect(settings.company.name).toBe(gm.ref.name);
    const saved = await send("/api/settings/company", {
      cookie: gmAdmin,
      body: { ...settings.company, address: "GetMeds' own street", invoiceSeries: "GM-SI-" },
    });
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect((await asCompany(gm.ref, () => companyInfo(gm.db))).invoiceSeries).toBe("GM-SI-");
    const twoMg = await asCompany(home.ref, () => companyInfo(main));
    expect(twoMg.address).not.toBe("GetMeds' own street");
    expect(twoMg.invoiceSeries).toBe("2MG-SI-");
  });

  it("gives a company made before the fix its own details for 2MG's untouched ones, and leaves saved ones", async () => {
    // GetMeds as it was made before 26 Nov night: 2MG's details from migration 0017, never saved.
    const seed = await rows<{ value: unknown }>(main, sql`select value from setting where key = 'company'`);
    expect(JSON.stringify(seed[0]?.value)).toContain("info@2mginc.com");
    await gm.db.execute(sql`update setting set value = ${JSON.stringify(seed[0]?.value)}::jsonb, updated_by = null where key = 'company'`);
    expect(await asCompany(gm.ref, () => ownDetailsIfSeeded(gm.db))).toBe(true);
    const own = await asCompany(gm.ref, () => companyInfo(gm.db));
    expect(own).toMatchObject({ name: gm.ref.name, email: "", address: "", licence: "", footer: "", invoiceSeries: "" });
    // Saved by its Admin since: never touched. 2MG's own: never touched.
    await gm.db.execute(sql`update setting set value = ${JSON.stringify(seed[0]?.value)}::jsonb, updated_by = 1 where key = 'company'`);
    expect(await asCompany(gm.ref, () => ownDetailsIfSeeded(gm.db))).toBe(false);
    expect(await asCompany(list.home().ref, () => ownDetailsIfSeeded(main))).toBe(false);
  });
});
