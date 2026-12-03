// The bidding team's process (2 Dec 2026): the Sales Admin finds tenders and hands each to the
// coordinator of its designated hospital; Jimmy and the Sales Admin step in as backup and keep the
// list of designated hospitals; a coordinator only works the bids.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Tender } from "../types";
import { agencyMatcher, agencyNames } from "./finder";
import { loadAssignedList } from "./hospitals";
import { seedBidding, seedBiddingTeam } from "./seed";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });
const idOf = async (name: string) =>
  (await rows<{ id: number }>(db, sql`select id::int as id from person where email = ${`${name}@2mg.test`}`))[0]?.id as number;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  expect(await seedBidding(db, PASSWORD)).toBe(true);
  expect(await seedBiddingTeam(db, PASSWORD)).toBe(true);
  expect(await seedBiddingTeam(db, PASSWORD)).toBe(false);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["jimmy", "hazel", "arron", "ryan", "aljean", "angel"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the bidding team's process", () => {
  it("demo Aljean (Sales Admin) and Angel (coordinator) open the Bidding app", async () => {
    for (const name of ["aljean", "angel"]) {
      const response = await app.request("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD, workspace: "bidding" }),
      });
      expect(response.status, name).toBe(200);
    }
  });

  it("Aljean hands a tender out and keeps the designated hospitals", async () => {
    const [hospital] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'Department of Health – Central Office'`);
    expect((await post("aljean", `/api/bidding/hospitals/${hospital?.id}`, { personId: await idOf("angel") })).status).toBe(200);
    const made = await post("aljean", "/api/tenders", { agencyId: hospital?.id, title: "Carboplatin vials", mode: "small_value", abc: 5000000 });
    expect(made.status, await made.clone().text()).toBe(200);
    const { id } = (await made.json()) as { id: number };
    const tender = ((await (await get("aljean", `/api/tenders/${id}`)).json()) as { tender: Tender }).tender;
    expect(tender.ownerId).toBe(await idOf("angel"));
    expect((await post("aljean", `/api/tenders/${id}/hand`, { personId: await idOf("hazel") })).status).toBe(200);
  });

  it("Jimmy keeps the designated hospitals; a coordinator only reads them; no one outside the team", async () => {
    const [hospital] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'East Avenue Medical Center'`);
    const hazel = await idOf("hazel");
    expect((await post("hazel", `/api/bidding/hospitals/${hospital?.id}`, { personId: hazel })).status).toBe(403);
    expect((await post("jimmy", `/api/bidding/hospitals/${hospital?.id}`, { personId: await idOf("ryan") })).status).toBe(400);
    expect((await post("jimmy", `/api/bidding/hospitals/${hospital?.id}`, { personId: hazel })).status).toBe(200);
    const list = (await (await get("hazel", "/api/bidding/hospitals?q=East Avenue")).json()) as {
      hospitals: { id: number; personId: number | null }[];
      canChange: boolean;
    };
    expect(list.canChange).toBe(false);
    // The people to pick from: the bidding team only.
    const names = ((list as unknown as { people: { name: string }[] }).people ?? []).map((one) => one.name);
    expect(names).toEqual(expect.arrayContaining(["Hazel", "Arron", "Jimmy"]));
    expect(names).not.toContain("Ryan");
    expect(list.hospitals.find((one) => one.id === hospital?.id)?.personId).toBe(hazel);
    expect((await get("ryan", "/api/bidding/hospitals")).status).toBe(403);
  });

  it("a tender recorded for a designated hospital goes to its coordinator; Jimmy hands it on as backup", async () => {
    const [hospital] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'East Avenue Medical Center'`);
    const made = await post("jimmy", "/api/tenders", { agencyId: hospital?.id, title: "Cisplatin 50 mg vials", mode: "small_value", abc: 10000000 });
    expect(made.status, await made.clone().text()).toBe(200);
    const { id } = (await made.json()) as { id: number };
    const owner = async () => ((await (await get("jimmy", `/api/tenders/${id}`)).json()) as { tender: Tender }).tender.ownerId;
    expect(await owner()).toBe(await idOf("hazel"));
    // Hazel works it but doesn't route it.
    expect((await post("hazel", `/api/tenders/${id}/hand`, { personId: await idOf("arron") })).status).toBe(403);
    expect((await post("jimmy", `/api/tenders/${id}/hand`, { personId: await idOf("arron") })).status).toBe(200);
    expect(await owner()).toBe(await idOf("arron"));
    const detail = (await (await get("jimmy", `/api/tenders/${id}`)).json()) as { events: { note: string | null }[]; canHand: boolean };
    expect(detail.canHand).toBe(true);
    expect(detail.events.map((one) => one.note)).toContain("Handed to Arron");
  });

  it("Aljean adds a hospital with its other names; the finder knows it by any of them", async () => {
    const made = await post("aljean", "/api/bidding/hospitals", {
      name: "Jose B. Lingad Memorial General Hospital",
      otherNames: ["Jose B. Lingad Memorial Regional Hospital", "Jose B. Lingad Memorial"],
      personId: await idOf("hazel"),
    });
    expect(made.status, await made.clone().text()).toBe(200);
    const { id } = (await made.json()) as { id: number };
    const of = agencyMatcher(await agencyNames(db));
    expect(of("JOSE B. LINGAD MEMORIAL REGIONAL HOSPITAL - REGION III")).toBe(id);
    expect(of("Jose B. Lingad Memorial General Hospital")).toBe(id);
    // Added again: refused, it is on the list.
    expect((await post("jimmy", "/api/bidding/hospitals", { name: "Jose B. Lingad Memorial", personId: await idOf("angel") })).status).toBe(400);
    // A coordinator doesn't add.
    expect((await post("hazel", "/api/bidding/hospitals", { name: "Tondo Medical Center", personId: await idOf("hazel") })).status).toBe(403);
    // Another name taken off by an edit.
    expect((await post("jimmy", `/api/bidding/hospitals/${id}`, { personId: await idOf("angel"), otherNames: ["Jose B. Lingad Memorial"] })).status).toBe(200);
    const list = (await (await get("angel", "/api/bidding/hospitals")).json()) as { hospitals: { id: number; person: string; otherNames: string[] }[]; backups: { name: string }[] };
    const one = list.hospitals.find((h) => h.id === id);
    expect(one?.person).toBe("Angel");
    expect(one?.otherNames).toEqual(["Jose B. Lingad Memorial"]);
    expect(list.backups.map((b) => b.name)).toEqual(expect.arrayContaining(["Aljean", "Jimmy"]));
  });

  it("the product list: the medicines the robot looks for, by generic, brand and dosage, with their stock", async () => {
    await db.execute(
      sql`insert into medicine (name, generic, strength, brand) values ('Zytiga 250 mg', 'Abiraterone acetate', '250 mg', 'Zytiga'), ('Plain gauze', null, null, null)`,
    );
    const response = await get("aljean", "/api/bidding/products");
    expect(response.status).toBe(200);
    const answer = (await response.json()) as {
      products: { id: number; generic: string; brand: string; dosage: string | null; stock: number }[];
      molecules: number;
      archived: number;
    };
    const list = answer.products;
    expect(answer.molecules).toBeGreaterThan(0);
    expect(answer.molecules).toBeLessThanOrEqual(list.length);
    expect(answer.archived).toBe(0);
    expect(list).toContainEqual(expect.objectContaining({ generic: "Abiraterone acetate", brand: "Zytiga", dosage: "250 mg", stock: 0 }));
    expect(list.some((one) => one.brand === "Plain gauze")).toBe(false);
    const robot = await (await import("./papers")).robotProducts(db);
    expect(list.map((one) => one.id).sort((a, b) => a - b)).toEqual(robot.map((one) => one.id).sort((a, b) => a - b));
    const [first] = list;
    const [live] = await rows<{ stock: number }>(
      db,
      sql`select coalesce(sum(s.qty), 0)::int as stock from stock s join batch b on b.id = s.batch_id
        where b.medicine_id = ${first?.id} and b.expires_on >= (now() at time zone 'Asia/Manila')::date`,
    );
    expect(first?.stock).toBe(live?.stock);
    expect((await get("angel", "/api/bidding/products")).status).toBe(200);
    expect((await get("ryan", "/api/bidding/products")).status).toBe(403);
  });

  it("screened tenders: every one screened, with its lines for our molecules, who added it and when", async () => {
    const [found] = await rows<{ id: number }>(
      db,
      sql`insert into tender_found (source, ref_no, title, agency_name, procurement_mode, abc, published_on, molecules, screened_at, screened_by)
        values ('ps', 'SCR-1', 'Supply of oncology drugs', 'DR JOSE FABELLA MEMORIAL HOSPITAL', 'Public Bidding', 50000000, '2026-12-03', '{Letrozole}', now(), ${await idOf("aljean")})
        returning id::int as id`,
    );
    await db.execute(
      sql`insert into tender_found_line (found_id, position, origin, description, abc_total, molecules)
        values (${found?.id}, 1, 'notice', 'Letrozole 2.5mg tablet', 1200000, '{Letrozole}'), (${found?.id}, 2, 'notice', 'Gauze pads', 5000, '{}')`,
    );
    await db.execute(sql`insert into tender_found (source, ref_no, title, molecules) values ('philgeps', 'NOT-SCR', 'Not screened', '{Letrozole}')`);
    const response = await get("aljean", "/api/bidding/screened");
    expect(response.status).toBe(200);
    const list = (await response.json()) as { refNo: string; type: string; screenedBy: string; lines: { description: string; abcTotal: number }[]; toCheck: unknown[] }[];
    expect(list.map((one) => one.refNo)).toContain("SCR-1");
    expect(list.map((one) => one.refNo)).not.toContain("NOT-SCR");
    const one = list.find((row) => row.refNo === "SCR-1");
    // Its papers not read yet: nothing to check.
    expect(one).toMatchObject({ type: "ITB", screenedBy: "Aljean", lines: [{ description: "Letrozole 2.5mg tablet", abcTotal: 1200000 }], toCheck: [], files: [] });
    expect((await get("ryan", "/api/bidding/screened")).status).toBe(403);
  });

  it("Bid Match as the old one: Filtered and General, LOT, to check, Screen All", async () => {
    const [doh] = await rows<{ id: number }>(db, sql`select id::int as id from customer where name = 'Department of Health – Central Office'`);
    const add = async (ref: string, values: { agencyId?: number | null; molecules: string; itemsText?: string }) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into tender_found (source, ref_no, title, agency_name, agency_id, molecules, items_text)
            values ('ps', ${ref}, ${`BM test ${ref}`}, 'Some hospital', ${values.agencyId ?? null}, ${values.molecules}::text[], ${values.itemsText ?? null})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const ours = await add("BM-OURS", { molecules: "{Letrozole,Anastrozole}" });
    await add("BM-LOT", { molecules: "{Letrozole}", itemsText: "Item Description Qty\n1 Lot Drugs and Medicines for CY 2027 1" });
    await add("BM-HOSPITAL", { agencyId: doh?.id, molecules: "{}" });
    await add("BM-ELSE", { molecules: "{}" });
    // Its papers read: Letrozole's line has no quantity; Anastrozole only the notice names.
    await db.execute(
      sql`insert into tender_found_line (found_id, position, origin, description, molecules) values (${ours}, 1, 'papers', 'Letrozole 2.5mg tab', '{Letrozole}')`,
    );
    type Row = { refNo: string; lot: boolean; toCheck: { product: string; why: string }[] };
    const list = async (view: string) =>
      ((await (await get("aljean", `/api/tenders/found?view=${view}&q=BM-&size=100`)).json()) as { rows: Row[]; stats: { toScreen: number } });
    const filtered = await list("opportunities");
    expect(filtered.rows.map((one) => one.refNo).sort()).toEqual(["BM-OURS"]);
    expect(filtered.rows[0]?.toCheck).toEqual([
      { product: "Letrozole", why: "no Qty" },
      { product: "Anastrozole", why: "named by the notice only" },
    ]);
    const general = await list("general");
    expect(general.rows.map((one) => one.refNo).sort()).toEqual(["BM-HOSPITAL", "BM-LOT"]);
    expect(general.rows.find((one) => one.refNo === "BM-LOT")?.lot).toBe(true);
    // Screen All on General: the hospital's tender only (the lot one is left out).
    expect(general.stats.toScreen).toBe(1);
    const done = await post("aljean", "/api/tenders/found/screen-all", { view: "general", q: "BM-" });
    expect(await done.json()).toEqual({ screened: 1 });
    const marked = await rows<{ ref: string; by: string; events: number }>(
      db,
      sql`select f.ref_no as ref, p.name as by, (select count(*)::int from tender_found_event e where e.found_id = f.id and e.what = 'screened') as events
        from tender_found f join person p on p.id = f.screened_by where f.ref_no like 'BM-%'`,
    );
    expect(marked).toEqual([{ ref: "BM-HOSPITAL", by: "Aljean", events: 1 }]);
    expect((await post("ryan", "/api/tenders/found/screen-all", { view: "general" })).status).toBe(403);
  });

  it("the old list loads once: each hospital with its person, made when missing, a listed one left", async () => {
    const lines: string[] = [];
    const list = [
      { name: "Tondo Medical Center", person: "angelica" as const },
      { name: "Cotabato Sanitarium and General Hospital", also: ["Cotabato Sanitarium"], person: "hazel" as const },
      { name: "Jose B. Lingad Memorial General Hospital", person: "hazel" as const },
    ];
    await loadAssignedList(db, list, (line) => lines.push(line));
    expect(lines.at(-1)).toBe("2 hospitals put on the list of assigned persons, 1 left as they were.");
    const [tondo] = await rows<{ person: string }>(
      db,
      sql`select p.name as person from bid_hospital b join customer c on c.id = b.customer_id join person p on p.id = b.person_id
        where c.name = 'Tondo Medical Center' and b.ended_at is null`,
    );
    expect(tondo?.person).toBe("Angel");
    await loadAssignedList(db, list, (line) => lines.push(line));
    expect(lines.at(-1)).toBe("0 hospitals put on the list of assigned persons, 3 left as they were.");
  });
});
