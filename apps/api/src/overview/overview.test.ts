import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { countQueries, type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { ChannelReport, CompanyGlance, InventoryList, MoveList, Overview, SearchResult } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "irene", "naresh", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("overview", () => {
  it("agrees with the stock list and shows each role only its own work", async () => {
    const stock = await read<InventoryList>("irene", "/api/inventory");
    const irene = await read<Overview>("irene", "/api/overview");
    expect(irene.stock.medicines).toBe(stock.summary.medicines);
    expect(irene.stock.out).toBe(stock.summary.out);
    expect(irene.stock.low).toBe(stock.summary.low);
    expect(irene.toReceive).not.toBeNull();
    expect(irene.toReview).toBeNull();
    expect(irene.topStocked[0]?.total).toBe(
      Math.max(...stock.medicines.map((medicine) => medicine.total)),
    );

    const ryan = await read<Overview>("ryan", "/api/overview");
    expect(ryan.toReceive).toBeNull();
    expect(ryan.toReview).toBeNull();
    expect((await read<Overview>("sarla", "/api/overview")).toReview).toBe(0);
  });

  it("answers in a fixed number of queries", async () => {
    const { queries } = await countQueries(async () => get("irene", "/api/overview"));
    expect(queries).toBeLessThanOrEqual(12);
  });
});

describe("the stock ledger as lists", () => {
  it("lists a transfer once, with where it went", async () => {
    const stock = await read<InventoryList>("irene", "/api/inventory");
    const [from, to] = stock.warehouses;
    const medicine = stock.medicines.find((row) => (row.stock[from?.id as number] ?? 0) >= 5);
    if (!from || !to || !medicine) throw new Error("the fixture has no stock to move");
    const detail = await read<{ batches: { batchId: number; warehouseId: number; qty: number }[] }>(
      "irene",
      `/api/inventory/medicines/${medicine.id}`,
    );
    const batch = detail.batches.find((row) => row.warehouseId === from.id && row.qty >= 5);
    if (!batch) throw new Error("no batch to move");
    const before = (await read<MoveList>("irene", "/api/moves?kind=transfer")).total;
    const moved = await post("irene", "/api/inventory/move", {
      batchId: batch.batchId,
      fromWarehouseId: from.id,
      toWarehouseId: to.id,
      qty: 5,
      note: "To the branch",
    });
    expect(moved.status).toBe(200);
    const transfers = await read<MoveList>("irene", "/api/moves?kind=transfer");
    expect(transfers.total).toBe(before + 1);
    expect(transfers.rows[0]).toMatchObject({
      qty: -5,
      warehouse: from.name,
      toWarehouse: to.name,
    });
    expect((await read<MoveList>("ryan", "/api/moves?kind=receive")).rows.length).toBeGreaterThan(
      0,
    );
  });
});

describe("search", () => {
  it("finds medicines for everyone and only the customers a person may see", async () => {
    const stock = await read<InventoryList>("irene", "/api/inventory");
    const word = (stock.medicines[0]?.name ?? "").slice(0, 4);
    expect(
      (await read<SearchResult>("ryan", `/api/search?q=${encodeURIComponent(word)}`)).medicines
        .length,
    ).toBeGreaterThan(0);
    await post("sarla", "/api/customers", {
      kind: "hospital",
      name: "Chong Hua Hospital",
      city: "Cebu City",
    });
    expect((await read<SearchResult>("sarla", "/api/search?q=chong")).customers).toHaveLength(1);
    expect((await read<SearchResult>("ryan", "/api/search?q=chong")).customers).toHaveLength(0);
    expect((await read<SearchResult>("ryan", "/api/search?q=c")).medicines).toHaveLength(0);
  });

  it("finds people for everyone and invoices by their number (29 Nov, the walk)", async () => {
    // A MedRep finds anyone by name; pressing them opens a chat (no person page of his own team).
    const people = (await read<SearchResult>("ryan", "/api/search?q=Sarla")).people;
    expect(people.map((one) => [one.name, one.opens])).toEqual([["Sarla", "chat"]]);
    // Not himself, never the Admin.
    expect((await read<SearchResult>("ryan", "/api/search?q=Ryan")).people).toEqual([]);
    expect((await read<SearchResult>("ryan", "/api/search?q=Admin")).people).toEqual([]);
    // The CEO opens a person's page.
    expect((await read<SearchResult>("naresh", "/api/search?q=Ryan")).people.find((one) => one.name === "Ryan")?.opens).toBe("page");

    // An invoice by its number, among the customers the person may see; it opens its order.
    const { rows } = await import("../db/index");
    const { sql } = await import("drizzle-orm");
    const [ryan] = await rows<{ id: number; area: number }>(
      db,
      sql`select p.id::int as id, p.area_id::int as area from person p where p.email = 'ryan@2mg.test'`,
    );
    const [customer] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, area_id, added_by) values ('Invoice Search Clinic', 'hospital', ${ryan?.area}, ${ryan?.id}) returning id::int as id`,
    );
    const [order] = await rows<{ id: number; code: string }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
        values (${customer?.id}, ${ryan?.id}, ${ryan?.id}, 'completed', 'cod', 3510, now()) returning id::int as id, code`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('2MG-SI-SEARCH1', ${order?.id}, ${customer?.id}, '2mg', 'cod', current_date, current_date, 3510, 'open', ${ryan?.id})`,
    );
    const found = (await read<SearchResult>("ryan", "/api/search?q=SI-SEARCH1")).invoices;
    expect(found).toEqual([
      expect.objectContaining({ code: "2MG-SI-SEARCH1", orderId: order?.id, orderCode: order?.code, customer: "Invoice Search Clinic", status: "Not paid yet" }),
    ]);
    // Someone who doesn't see the customer (the Online desk) finds no invoice of theirs.
    expect((await read<SearchResult>("jane", "/api/search?q=SI-SEARCH1")).invoices).toEqual([]);
  });
});

describe("the channels report", () => {
  it("lists all eight channels with their head and people, for the CEO and Admin only", async () => {
    const report = await read<ChannelReport>("naresh", "/api/reports/channels");
    expect(report.channels.map((channel) => channel.code)).toEqual([
      "HOSP",
      "RX",
      "B2B",
      "BID",
      "PAP",
      "TS",
      "MT",
      "ONLINE",
    ]);
    const hosp = report.channels[0];
    expect(hosp?.head?.name).toBe("Vanessa");
    expect(hosp).toMatchObject({ people: 3, medreps: 1, areas: 1 });
    // Head, then who reports to her, then who reports to him.
    expect(hosp?.tree.map((person) => person.name)).toEqual(["Vanessa"]);
    expect(hosp?.tree[0]?.team.map((person) => person.name)).toEqual(["Daniel"]);
    expect(hosp?.tree[0]?.team[0]?.team.map((person) => person.name)).toEqual(["Ryan"]);
    expect(report.channels.find((channel) => channel.code === "ONLINE")?.head?.name).toBe("Jane");
    // A channel nobody was named head of has none: it is never guessed.
    expect(report.channels.find((channel) => channel.code === "RX")).toMatchObject({
      head: null,
      people: 0,
    });
    expect((await get("sarla", "/api/reports/channels")).status).toBe(403);
    expect((await read<Overview>("naresh", "/api/overview")).apps?.channels).toBe(8);
    expect((await read<Overview>("sarla", "/api/overview")).apps).toBeNull();
  });
});

describe("the company at a glance on the CEO's Home (29 Nov, the full check)", () => {
  it("counts the Online desk's enquiries its list shows, PAP's cases apart, and each person once", async () => {
    // "Enquiries this month 16" opened a list of 9: it counted 7 PAP referral cases too.
    const [jane] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'jane@2mg.test'`);
    const lead = (name: string, desk: string, daysAgo = 0) =>
      db.execute(
        sql`insert into lead (source, name, created_by, assigned_to, desk, state, first_contact_at)
          values ('messenger', ${name}, ${jane?.id}, ${jane?.id}, ${desk}, 'open', now() - make_interval(days => ${daysAgo}))`,
      );
    const before = await read<CompanyGlance>("naresh", "/api/ceo/company");
    await lead("Glance desk enquiry", "online");
    await lead("Glance referral case", "pap");
    await lead("Glance old enquiry", "online", 70);
    const after = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(after.enquiries.month).toBe(before.enquiries.month + 1);
    expect(after.enquiries.pap).toBe((before.enquiries.pap ?? 0) + 1);
    // "In all" is the desk's list's All: every Online desk case, never PAP's.
    expect(after.enquiries.all).toBe(before.enquiries.all + 2);
    const [desk] = await rows<{ month: number; all: number }>(
      db,
      sql`select count(*) filter (where (first_contact_at at time zone 'Asia/Manila')::date >= date_trunc('month', (now() at time zone 'Asia/Manila'))::date)::int as month,
          count(*)::int as all from lead where desk = 'online'`,
    );
    expect(after.enquiries).toMatchObject({ month: desk?.month, all: desk?.all });
    expect(after.enquiries.bySource.reduce((sum, one) => sum + one.count, 0)).toBe(after.enquiries.month);
    // People: someone in two departments is one person (the departments' bars count them in each;
    // "People 112" added them up). Ryan takes a second seat in another department.
    const sum = (glance: CompanyGlance) => glance.departments.reduce((total, one) => total + one.people, 0);
    expect(after.people).toBe(sum(after));
    // "Working today x of N" counts the same people (29 Nov, the re-check: "6 of 111" beside "People
    // 110", the 111 the CEO too): the CEO signing in today is not one of them.
    expect(after.working.all).toBe(after.people);
    await db.execute(
      sql`insert into attendance (person_id, day, time_in, in_source, last_seen)
        select id, (now() at time zone 'Asia/Manila')::date, now(), 'button', now() from person where email = 'naresh@2mg.test'
        on conflict do nothing`,
    );
    const ceoIn = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(ceoIn.working.in).toBe(after.working.in);
    expect(ceoIn.working.in).toBeLessThanOrEqual(ceoIn.working.all);
    const [other] = await rows<{ id: number }>(
      db,
      sql`select u.id::int as id from org_unit u join org_unit c on c.id = u.parent_id and c.kind = 'company'
        where u.active and u.id not in (
          with recursive up as (select s.unit_id as id from seat s join seat_holder h on h.seat_id = s.id and h.ends_on is null
              join person p on p.id = h.person_id where p.email = 'ryan@2mg.test'
            union all select o.parent_id from org_unit o join up on o.id = up.id where o.parent_id is not null)
          select id from up)
        order by u.id limit 1`,
    );
    const [seat] = await rows<{ id: number }>(
      db,
      sql`insert into seat (unit_id, title, module) values (${other?.id}, 'Second seat (test)', 'medrep') returning id::int as id`,
    );
    await db.execute(
      sql`insert into seat_holder (seat_id, person_id, kind, starts_on) select ${seat?.id}, id, 'holder', current_date - 1 from person where email = 'ryan@2mg.test'`,
    );
    const twice = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(sum(twice)).toBe(sum(after) + 1);
    expect(twice.people).toBe(after.people);
  });
});
