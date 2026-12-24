// The fresh start (docs/PLAN.md 53): what goes and what stays, on a whole demo company.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { runChecks } from "../checks/integrity";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { runDataSteps } from "../db/data-steps";
import { catalogProducts } from "../online/catalog";
import type { AdminAccounts, CompanyChart, FreshStart, HrPeople, InboxList } from "../types";
import { GOES, ONLINE, OWN, STAYS, unnamed } from "./fresh-start";
import { seedDemoCompany } from "./start";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
let admin = "";
const count = async (table: string) => (await rows<{ n: number }>(db, sql.raw(`select count(*)::int as n from "${table}"`)))[0]?.n ?? 0;
const read = async <T>(path: string) => (await (await app.request(path, { headers: { cookie: admin } })).json()) as T;
const press = (body: Record<string, unknown>, cookie = admin) =>
  app.request("/api/admin/fresh-start", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
const signIn = async (email: string) => {
  const answer = await app.request("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
  return { status: answer.status, cookie: answer.headers.get("set-cookie")?.split(";")[0] as string };
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await runDataSteps(db, () => undefined);
  await seedDemoCompany(db, PASSWORD, () => undefined);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  admin = (await signIn("admin@2mg.test")).cookie;
  // A lead tied to a customer, an order and a person who goes.
  await db.execute(sql`update lead set customer_id = (select min(id) from customer), order_id = (select min(id) from sales_order),
    assigned_to = (select min(id) from person where active and role = 'medrep') where id = (select min(id) from lead where state = 'open')`);
}, 240_000);

describe("a fresh start", () => {
  it("names every table once, so none is emptied or forgotten by accident", async () => {
    const tables = (await rows<{ t: string }>(db, sql`select tablename as t from pg_tables where schemaname = 'public'`)).map((one) => one.t);
    expect(unnamed(tables)).toEqual([]);
    expect([...STAYS, ...ONLINE, ...Object.keys(OWN), ...GOES].filter((one) => !tables.includes(one))).toEqual([]);
  });

  it("is refused without the name, the password or someone for the leads, and changes nothing", async () => {
    const page = await read<FreshStart>("/api/admin/fresh-start");
    expect(page.offered).toBe(true);
    const online = page.people.find((one) => one.role === "online");
    const before = await count("sales_order");
    const right = { keep: [online?.id], leadsTo: online?.id, name: page.company, password: PASSWORD };
    expect((await press({ ...right, password: "wrong-password-1" })).status).toBe(400);
    expect((await press({ ...right, name: "Another company" })).status).toBe(400);
    expect((await press({ ...right, leadsTo: null })).status).toBe(400);
    expect((await press(right, (await signIn("helen@2mg.test")).cookie)).status).toBe(403);
    expect(await count("sales_order")).toBe(before);
  });

  it("keeps the leads, medicines, chart and the people picked; the rest goes", async () => {
    const page = await read<FreshStart>("/api/admin/fresh-start");
    const online = page.people.find((one) => one.role === "online");
    const ceo = page.people.find((one) => one.role === "ceo");
    const kept: Record<string, number> = {};
    for (const table of [...ONLINE, "medicine", "medicine_price", "offer", "seat", "org_unit", "seat_target", "activity_log"]) kept[table] = await count(table);
    expect(kept.lead).toBeGreaterThan(0);
    expect(kept.lead_message).toBeGreaterThan(0);
    // A live Facebook page with a chat on it, held by someone who goes.
    const [facebook] = await rows<{ id: number }>(
      db,
      sql`insert into channel_account (kind, key, name, secret, active) values ('messenger', 'page-fresh', 'Live page', 'not-a-real-one', true) returning id::int as id`,
    );
    const [chat] = await rows<{ id: number }>(
      db,
      sql`update lead set chat_account_id = ${facebook?.id}, chat_channel = 'messenger', chat_key = 'psid-fresh', awaiting_reply = true, last_message = 'How much?', last_message_at = now()
        where id = (select min(id) from lead where state = 'open') returning id::int as id`,
    );
    const website = new Map((await catalogProducts(db, { readOnly: true })).map((one) => [one.medicineId, JSON.stringify(one.product)]));
    expect([...website.values()].some((one) => !one.includes('"onHand":0'))).toBe(true);

    const done = await press({ keep: [online?.id, ceo?.id], leadsTo: online?.id, name: page.company, password: PASSWORD });
    expect(done.status, await done.clone().text()).toBe(200);

    for (const table of GOES) expect([table, await count(table)]).toEqual([table, 0]);
    for (const [table, n] of Object.entries(kept)) expect([table, (await count(table)) >= n]).toEqual([table, true]);
    expect(await count("warehouse")).toBe(1);
    // No office desk is still called by who sat there.
    const [named] = await rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from area a join seat s on s.area_id = a.id and s.active and not s.lead and s.module <> 'medrep'
        where a.cities = '{}' and not a.person_named and not exists (select 1 from place_seat ps where ps.seat_id = s.id and ps.ended_at is null)`,
    );
    expect(named?.n).toBe(0);
    const [lead] = await rows<{ loose: number; away: number }>(
      db,
      sql`select count(*) filter (where customer_id is not null or order_id is not null)::int as loose,
        count(*) filter (where state = 'open' and assigned_to is distinct from ${online?.id})::int as away from lead`,
    );
    expect(lead).toEqual({ loose: 0, away: 0 });

    // The people: only those picked, on every list; the others' logins are dead and their emails free.
    const chart = await read<CompanyChart>("/api/company-chart");
    expect(chart.people.map((one) => one.id).sort()).toEqual([chart.me, online?.id, ceo?.id].map(Number).sort());
    expect((await read<AdminAccounts>("/api/admin/accounts")).accounts).toHaveLength(3);
    expect((await read<HrPeople>("/api/hr/people?stage=all")).rows.length).toBeLessThanOrEqual(2);
    expect((await runChecks(db)).checks.filter((one) => !one.ok)).toEqual([]);
    expect((await signIn("ryan@2mg.test")).status).toBe(401);
    expect((await signIn(online?.email as string)).status).toBe(200);
    // The page stays connected and its chat waits in the Online person's inbox.
    const theirs = (await signIn(online?.email as string)).cookie;
    const inbox = (await (await app.request("/api/inbox", { headers: { cookie: theirs } })).json()) as InboxList;
    expect(inbox.accounts.map((one) => one.name)).toContain("Live page");
    expect(inbox.chats.find((one) => one.leadId === chat?.id)?.owner).toBe(online?.name);
    const again = await app.request("/api/company-chart/people", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: admin },
      body: JSON.stringify({ name: "Ryan Santos", email: "ryan@2mg.test" }),
    });
    expect(again.status).toBe(201);

    // The websites still show what they showed; the data checks are clean; it is offered no more.
    for (const one of await catalogProducts(db, { readOnly: true })) expect(JSON.stringify(one.product)).toBe(website.get(one.medicineId));
    expect((await read<FreshStart>("/api/admin/fresh-start")).offered).toBe(false);
    expect((await press({ keep: [], leadsTo: null, name: page.company, password: PASSWORD })).status).toBe(409);
  });

  it("lets a medicine's real stock replace the website's held figure", async () => {
    const [first] = (await catalogProducts(db, { readOnly: true })).filter((one) => one.product.onHand > 0);
    await db.execute(sql`insert into batch (medicine_id, batch_no, expires_on) values (${first?.medicineId}, 'REAL-1', '2030-01-01')`);
    expect((await catalogProducts(db, { readOnly: true })).find((one) => one.medicineId === first?.medicineId)?.product.onHand).toBe(0);
  });
});
