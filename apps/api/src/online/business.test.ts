// Where the Online desk's business came from (15 Dec 2026): each website and each Messenger page by
// its name, what the agent typed in by what it came by, the orders and sales of each (a cancelled
// order left out), each agent's split, and who may read it.

import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { OnlineBusiness } from "../types";
import { wayOf } from "./business";
import { useWebHttp } from "./websites";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const secrets: Record<string, string> = {};

useWebHttp({
  async file() {
    return { bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]), mime: "image/png" };
  },
  async post() {
    return { status: 200, json: { ok: true } };
  },
});

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const rx = (id: number) => {
  const form = new FormData();
  form.set("kind", "rx");
  form.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], "rx.png", { type: "image/png" }));
  return app.request(`/api/leads/${id}/files`, { method: "POST", headers: { cookie: cookies.jane as string }, body: form });
};

/** A website's order, signed with its secret. */
async function websiteOrder(site: string, ref: string) {
  const body = JSON.stringify({
    event: "order.created",
    deliveryId: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    site,
    statusUrl: `https://${site}/api/crm/order-status`,
    data: {
      orderNumber: ref,
      createdAt: new Date().toISOString(),
      status: "pending",
      customer: { name: `Buyer ${ref}`, phone: `0918 222 ${ref.slice(-4)}`, email: `${ref.toLowerCase()}@mail.test`, address: "12 Taft Ave, Pasay" },
      paymentMethod: "cod",
      items: [{ name: "Letrozole 2.5 mg", quantity: 2, unitPrice: 1400, lineTotal: 2800 }],
      documents: [{ id: `${ref}-rx`, kind: "prescription", url: "https://files.test/rx.png" }],
      currency: "PHP",
      subtotal: 2800,
      vatExempted: 0,
      deliveryFee: 0,
      total: 2800,
    },
  });
  const key = site.replace(/^www\./, "");
  const response = await app.request("/webhooks/store/2mg", {
    method: "POST",
    headers: { "content-type": "application/json", "x-crm-signature": `sha256=${createHmac("sha256", secrets[key] as string).update(body).digest("hex")}` },
    body,
  });
  expect(response.status, await response.clone().text()).toBe(200);
  const [found] = await rows<{ id: number }>(db, sql`select lead_id::int as id from web_order where ref = ${ref}`);
  return found?.id as number;
}

/** A case the agent types in, as after a call. */
async function typed(source: string, name: string, phone: string) {
  const made = await post("jane", "/api/leads", { source, name, phone, city: "Pasay" });
  expect(made.status, await made.clone().text()).toBe(200);
  return ((await made.json()) as { id: number }).id;
}

/** A chat that opened a case by itself on a Messenger page (as conversation.ts does). */
async function chat(page: number, name: string, phone: string) {
  const id = await typed("messenger", name, phone);
  await db.execute(sql`update lead set chat_channel = 'messenger', chat_account_id = ${page}, created_by = null where id = ${id}`);
  return id;
}

/** Quote, file the prescription, place the order: its id. */
async function order(id: number, qty: number, medicineId: number) {
  const lead = await read<{ quote: { lines: unknown[] } }>("jane", `/api/leads/${id}`);
  if (!lead.quote.lines.length) expect((await post("jane", `/api/leads/${id}/quote`, { lines: [{ medicineId, qty }] })).status).toBe(200);
  const files = await rows<{ n: number }>(db, sql`select count(*)::int as n from lead_file where lead_id = ${id} and kind = 'rx' and active`);
  if (!files[0]?.n) expect((await rx(id)).status).toBe(200);
  const placed = await post("jane", `/api/leads/${id}/order`, { pay: "cod" });
  expect(placed.status, await placed.clone().text()).toBe(200);
  return ((await placed.json()) as { id: number }).id;
}

let pageA = 0;
let pageB = 0;
let letrozole = 0;
const ids: Record<string, number> = {};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "jane", "sarla", "naresh", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  for (const [name, site] of [
    ["2MG website", "https://www.2mginc.com"],
    ["Caps & Pills", "https://capsandpills.test"],
  ] as const) {
    const made = await post("admin", "/api/channels/website", { name, site });
    const body = (await made.json()) as { key: string; secret: string };
    secrets[body.key] = body.secret;
  }
  const pages = await rows<{ id: number }>(
    db,
    sql`insert into channel_account (kind, key, name, secret) values ('messenger', 'page-a', '2MG Inc.', 'x'), ('messenger', 'page-b', 'GetMeds PH', 'x') returning id::int as id`,
  );
  pageA = pages[0]?.id as number;
  pageB = pages[1]?.id as number;
  const [medicine] = await rows<{ id: number }>(db, sql`select id::int as id from medicine where name = 'Letrozole' limit 1`);
  letrozole = medicine?.id as number;

  // Two website orders on the 2MG website, one on Caps & Pills (it stays an enquiry).
  ids.web1 = await websiteOrder("www.2mginc.com", "2MG-900001");
  ids.web2 = await websiteOrder("www.2mginc.com", "2MG-900002");
  ids.cap1 = await websiteOrder("capsandpills.test", "CP-900001");
  // Chats on two pages; one Messenger enquiry the agent typed in herself, its page unknown.
  ids.chatA1 = await chat(pageA, "Ana Cruz", "0917 100 0001");
  ids.chatA2 = await chat(pageA, "Ben Reyes", "0917 100 0002");
  ids.chatB1 = await chat(pageB, "Carla Lim", "0917 100 0003");
  ids.typedMessenger = await typed("messenger", "Dina Go", "0917 100 0004");
  // What the agent typed in after calls and a walk-in.
  ids.call1 = await typed("phone", "Edgar Tan", "0917 100 0005");
  ids.call2 = await typed("phone", "Fe Ramos", "0917 100 0006");
  ids.walkIn = await typed("walk_in", "Gina Sy", "0917 100 0007");

  ids.o_web1 = await order(ids.web1, 2, letrozole);
  ids.o_web2 = await order(ids.web2, 2, letrozole);
  ids.o_chatA1 = await order(ids.chatA1, 10, letrozole);
  ids.o_chatB1 = await order(ids.chatB1, 5, letrozole);
  ids.o_call1 = await order(ids.call1, 3, letrozole);
  // An order cancelled: neither its sales nor its "became an order".
  ids.o_call2 = await order(ids.call2, 4, letrozole);
  const cancelled = await post("sarla", `/api/orders/${ids.o_call2}/cancel`, { reason: "Patient changed her mind" });
  expect(cancelled.status, await cancelled.clone().text()).toBe(200);
});

const totalOf = async (orderId: number) =>
  (await rows<{ total: number }>(db, sql`select total::bigint::float8 as total from sales_order where id = ${orderId}`))[0]?.total ?? 0;

describe("where the Online business came from", () => {
  it("puts each enquiry and order under its website, its Messenger page, or what the agent typed in", async () => {
    const data = await read<OnlineBusiness>("jane", "/api/online/business");
    const place = (way: string, name: string) => data.places.find((one) => one.way === way && one.place === name);
    const [web1, web2, chatA1, chatB1, call1] = await Promise.all([ids.o_web1, ids.o_web2, ids.o_chatA1, ids.o_chatB1, ids.o_call1].map((id) => totalOf(id as number)));

    expect(place("website", "2MG website")).toEqual({ way: "website", place: "2MG website", enquiries: 2, becameOrders: 2, orders: 2, sales: (web1 ?? 0) + (web2 ?? 0) });
    expect(place("website", "Caps & Pills")).toMatchObject({ enquiries: 1, becameOrders: 0, orders: 0, sales: 0 });
    expect(place("messenger", "2MG Inc.")).toMatchObject({ enquiries: 2, becameOrders: 1, orders: 1, sales: chatA1 });
    expect(place("messenger", "GetMeds PH")).toMatchObject({ enquiries: 1, becameOrders: 1, orders: 1, sales: chatB1 });
    expect(place("messenger", "Messenger (page not recorded)")).toMatchObject({ enquiries: 1, orders: 0 });
    // The cancelled call's order is left out of the sales and of "became an order".
    expect(place("typed", "Call")).toMatchObject({ enquiries: 2, becameOrders: 1, orders: 1, sales: call1 });
    expect(place("typed", "Walk-in")).toMatchObject({ enquiries: 1, orders: 0 });

    const sales = (web1 ?? 0) + (web2 ?? 0) + (chatA1 ?? 0) + (chatB1 ?? 0) + (call1 ?? 0);
    expect(data.totals).toEqual({ enquiries: 10, becameOrders: 5, orders: 5, sales });
    expect(data.ways.find((one) => one.way === "website")).toMatchObject({ enquiries: 3, orders: 2, sales: (web1 ?? 0) + (web2 ?? 0) });
    expect(data.ways.find((one) => one.way === "messenger")).toMatchObject({ enquiries: 4, orders: 2 });
    expect(data.ways.find((one) => one.way === "typed")).toMatchObject({ enquiries: 3, orders: 1, sales: call1 });
    // Every order is listed once, with its enquiry, and the places add up to the totals.
    expect(data.orders.map((one) => one.orderId).sort()).toEqual([ids.o_web1, ids.o_web2, ids.o_chatA1, ids.o_chatB1, ids.o_call1].sort());
    expect(data.places.reduce((sum, one) => sum + one.sales, 0)).toBe(sales);
    expect(data.orders.find((one) => one.orderId === ids.o_call1)).toMatchObject({ way: "typed", place: "Call", leadId: ids.call1, typedBy: "Jane" });
    expect(data.orders.find((one) => one.orderId === ids.o_chatA1)).toMatchObject({ way: "messenger", place: "2MG Inc.", typedBy: null });

    // Jane looks after them (the website cases she placed the orders of): she typed in the calls,
    // the walk-in and one Messenger enquiry. Caps & Pills' case, with nobody on it yet, says so.
    const jane = data.people.find((one) => one.name === "Jane");
    expect(jane).toMatchObject({ enquiries: 9, typedByThem: 4, orders: 5, sales });
    expect(data.people.find((one) => one.personId === null)).toMatchObject({ name: "Nobody yet", enquiries: 1, orders: 0 });
    expect(jane?.byWay).toEqual({ website: (web1 ?? 0) + (web2 ?? 0), messenger: (chatA1 ?? 0) + (chatB1 ?? 0), email: 0, typed: call1 });
  });

  it("takes the days asked, and says when they are wrong", async () => {
    const before = await read<OnlineBusiness>("jane", "/api/online/business?from=2020-01-01&to=2020-01-31");
    expect(before.totals).toEqual({ enquiries: 0, becameOrders: 0, orders: 0, sales: 0 });
    expect((await get("jane", "/api/online/business?from=2026-12-10&to=2026-12-01")).status).toBe(400);
  });

  it("is read by the desk, Management, the CEO and the Admin; not by a MedRep", async () => {
    for (const who of ["admin", "sarla", "naresh"]) expect((await get(who, "/api/online/business")).status).toBe(200);
    expect((await get("ryan", "/api/online/business")).status).toBe(403);
  });

  it("the report maker's enquiries split the same way", async () => {
    const result = await post("jane", "/api/report-maker/run", { source: "enquiries", range: "month", groupBy: ["cameIn", "place"], columns: ["sold"] });
    expect(result.status, await result.clone().text()).toBe(200);
    const body = (await result.json()) as { rows: Record<string, unknown>[] };
    const line = (way: string, place: string) => body.rows.find((row) => row.g0 === way && row.g1 === place);
    expect(line("Website", "2MG website")).toMatchObject({ n: 2 });
    expect(line("Messenger", "2MG Inc.")).toMatchObject({ n: 2 });
    expect(line("Typed in by the desk", "Call")).toMatchObject({ n: 2, s0: await totalOf(ids.o_call1 as number) });
  });

  it("Reports → Online Cases splits the same way and comes to the same", async () => {
    const page = await read<OnlineBusiness>("admin", "/api/online/business");
    const insight = await read<{ rows: { name: string; cases: number; ordered: number; sold: number; _link: string | null }[]; totals: { cases: number; sold: number } }>(
      "admin",
      `/api/books/insights/cases?from=${page.from}&to=${page.to}&by=source`,
    );
    for (const place of page.places)
      expect(insight.rows.find((row) => row.name === `${place.way === "typed" ? "Typed in by the desk" : place.way[0]?.toUpperCase() + place.way.slice(1)} · ${place.place}`)).toMatchObject({
        cases: place.enquiries,
        ordered: place.becameOrders,
      });
    expect(insight.totals).toMatchObject({ cases: page.totals.enquiries });
    // Each line opens its enquiries in the report maker, by the same two choices.
    expect(decodeURIComponent(insight.rows[0]?._link ?? "")).toContain('"field":"cameIn"');
  });

  it("knows the way in from what a case keeps", () => {
    const base = { source: null, chatChannel: null, caseType: null, siteName: null, chatName: null };
    expect(wayOf({ ...base, source: "website_capsandpills" })).toEqual({ way: "website", place: "Caps & Pills website" });
    expect(wayOf({ ...base, source: "facebook" })).toEqual({ way: "messenger", place: "Facebook (page not recorded)" });
    expect(wayOf({ ...base, source: "email", chatChannel: "email", chatName: "info@2mg" })).toEqual({ way: "email", place: "info@2mg" });
    expect(wayOf({ ...base, source: "referral" })).toEqual({ way: "typed", place: "Referral" });
  });
});
