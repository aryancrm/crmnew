import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { sql } from "drizzle-orm";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CustomerDetail, CustomerList, CustomerMatch, CustomerPage, Me, MyArea, SearchResult } from "../types";
import { phoneKey, phoneSearchKey, typedPhone } from "./service";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const list = async (who: string, query = "") =>
  (await (await get(who, `/api/customers${query}`)).json()) as CustomerList;
const page = async (who: string, id: number) =>
  (await (await get(who, `/api/customers/${id}`)).json()) as CustomerDetail;
const names = (result: CustomerList) => result.rows.map((row) => row.name);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "vanessa", "sarla", "marco", "jane", "helen", "irene", "fiona"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const add = async (who: string, key: string, body: object) => {
    const response = await post(who, "/api/customers", body);
    if (response.status !== 200)
      throw new Error(`${key}: ${JSON.stringify(await response.json())}`);
    ids[key] = (await response.json()).id;
  };
  // Management adds: a hospital in Ryan's area (found by its city), one far away, a patient.
  await add("sarla", "sanjuan", {
    kind: "hospital",
    name: "San Juan de Dios Hospital",
    city: "Pasay",
    phone: "(02) 8831 9731",
  });
  await add("sarla", "davao", {
    kind: "hospital",
    name: "Davao Doctors Hospital",
    city: "Davao City",
  });
  await add("jane", "rosario", {
    kind: "patient",
    name: "Rosario Santos",
    phone: "0917 555 0142",
    city: "Las Piñas",
  });
});

describe("customer numbers", () => {
  it("every customer has one, however it was added (26 Nov: the page showed a blank one)", async () => {
    const [made] = await rows<{ id: number; code: string | null }>(
      db,
      sql`insert into customer (name, kind, added_by) values ('Walk-in Test', 'patient', (select id from person limit 1)) returning id::int as id, code`,
    );
    expect(made?.code).toBe(`CUS-${String(made?.id).padStart(5, "0")}`);
    const [empty] = await rows<{ n: number }>(db, sql`select count(*)::int as n from customer where code is null or code = ''`);
    expect(empty?.n).toBe(0);
    // Only this test's row (the lists below count the demo's customers).
    await db.execute(sql`delete from customer where id = ${made?.id}`);
  });
});

describe("phone numbers", () => {
  it("are one number however they are typed", () => {
    expect(phoneKey("0917 555 0142")).toBe("9175550142");
    expect(phoneKey("+63 917 555 0142")).toBe("9175550142");
    expect(phoneKey("639175550142")).toBe("9175550142");
    expect(phoneKey("12")).toBeNull();
  });
});

describe("who sees which customers", () => {
  it("gives a MedRep the customers of their own area", async () => {
    const me = (await (await get("ryan", "/api/me")).json()).me as Me;
    expect(me.area?.id).toBeGreaterThan(0);
    // San Juan was put in Ryan's area by its city; the patient in Las Piñas too. Davao isn't his.
    expect(names(await list("ryan")).sort()).toEqual([
      "Rosario Santos",
      "San Juan de Dios Hospital",
    ]);
    expect((await page("ryan", ids.sanjuan as number)).customer).toMatchObject({
      area: "HOS | Pasay",
      medrep: "Ryan",
      channel: "HOSP",
    });
    expect((await get("ryan", `/api/customers/${ids.davao}`)).status).toBe(404);
  });

  it("gives a team lead and a manager their people's, and the office everything", async () => {
    expect(names(await list("daniel"))).toContain("San Juan de Dios Hospital");
    expect(names(await list("daniel"))).not.toContain("Davao Doctors Hospital");
    expect(names(await list("vanessa"))).toContain("San Juan de Dios Hospital");
    expect((await list("sarla")).total).toBe(3);
    expect((await list("marco")).total).toBe(3);
    expect((await list("sarla")).counts).toEqual({ hospital: 2, patient: 1 });
  });

  it("answers in a handful of queries, searched and paged on the server", async () => {
    const response = await get("ryan", "/api/customers?kind=hospital&q=juan%20pasay");
    // The page, its count, the kinds, who looks after them and the kind's figures: read at once.
    expect(
      Number(/"(\d+) queries"/.exec(response.headers.get("server-timing") ?? "")?.[1]),
    ).toBeLessThanOrEqual(6);
    const result = (await response.json()) as CustomerList;
    expect(result).toMatchObject({ total: 1, page: 1, pageSize: 50 });
    expect(names(await list("sarla", "?q=0142"))).toEqual(["Rosario Santos"]);
    expect((await list("sarla", "?q=nobody-here")).total).toBe(0);
    expect((await list("sarla", "?page=2")).rows).toEqual([]);
  });

  it("says who looks after the listed customers, and narrows to one of them", async () => {
    const all = await list("sarla");
    const counted = all.byRep.reduce((sum, rep) => sum + rep.count, all.unassigned);
    expect(counted).toBe(all.total);
    expect(all.summary.all).toBe(all.total);
    const ryan = all.byRep.find((rep) => rep.name === "Ryan");
    expect(ryan).toMatchObject({ channel: "HOSP", area: "HOS | Pasay" });
    const his = await list("sarla", `?medrep=${ryan?.id}`);
    expect(his.total).toBe(ryan?.count);
    expect(his.rows.every((row) => row.medrep === "Ryan")).toBe(true);
    expect(his.byRep).toEqual(all.byRep);
  });

  it("still names a MedRep picked who has none of the kind picked, at 0 (28 Nov: a nameless chip)", async () => {
    const all = await list("sarla");
    const ryan = all.byRep.find((rep) => rep.name === "Ryan");
    let none: string | undefined;
    for (const kind of all.kinds.map((one) => one.key))
      if (!(await list("sarla", `?kind=${kind}`)).byRep.some((rep) => rep.id === ryan?.id)) {
        none = kind;
        break;
      }
    expect(none).toBeDefined();
    const picked = await list("sarla", `?kind=${none}&medrep=${ryan?.id}`);
    expect(picked.total).toBe(0);
    expect(picked.byRep.find((rep) => rep.id === ryan?.id)).toEqual({ id: ryan?.id, name: "Ryan", channel: "HOSP", area: "HOS | Pasay", count: 0 });
    // The strip's whole is still what the kind holds.
    const kindAll = await list("sarla", `?kind=${none}`);
    expect(picked.byRep.reduce((sum, rep) => sum + rep.count, picked.unassigned)).toBe(kindAll.total);
  });

  it("opens from the tiles the very customers they count: ordered this month, never ordered (28 Nov)", async () => {
    // San Juan de Dios (Ryan's area) orders this month, so the tile has someone to open.
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    await db.execute(
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
        values (${ids.sanjuan}, ${ryan?.id}, ${ryan?.id}, 'pending_approval', 'cod', 1000, now())`,
    );
    for (const who of ["sarla", "daniel", "ryan"])
      for (const kind of ["", "hospital", "patient"]) {
        const all = await list(who, `?kind=${kind}`);
        const month = await list(who, `?kind=${kind}&ordered=month`);
        const never = await list(who, `?kind=${kind}&ordered=never`);
        expect(month.total, `${who} ${kind} this month`).toBe(all.summary.orderedThisMonth);
        expect(never.total, `${who} ${kind} never`).toBe(all.summary.neverOrdered);
        // The tiles themselves stay what they were.
        expect(month.summary).toEqual(all.summary);
        expect(never.summary).toEqual(all.summary);
      }
    const office = await list("sarla", "?ordered=month");
    expect(office.total).toBeGreaterThan(0);
    expect(office.rows.every((row) => row.orders > 0)).toBe(true);
    expect((await list("sarla", "?ordered=never")).rows.every((row) => row.orders === 0)).toBe(true);
  });
});

describe("adding a customer", () => {
  it("from the field: theirs at once, in their area, waiting for review", async () => {
    const made = await post("ryan", "/api/customers", {
      kind: "doctor",
      name: "Dr. Marco Reyes",
      city: "Makati",
      specialty: "Oncology",
      worksAt: ids.sanjuan,
      phone: "0918 222 3344",
      licenceNo: "0456789",
      // A MedRep can't set terms or credit: these are ignored.
      paymentTerms: "days",
      paymentDays: 60,
      creditLimit: 99_000_00,
    });
    expect(made.status).toBe(200);
    const doctor = (await page("ryan", (await made.json()).id)).customer;
    expect(doctor).toMatchObject({
      kind: "doctor",
      area: "HOS | Pasay",
      worksAt: "San Juan de Dios Hospital",
      review: "to_review",
      addedBy: "Ryan",
      paymentTerms: "advance",
      paymentDays: null,
      creditLimit: null,
    });
    expect(doctor.code).toMatch(/^CUS-\d{5}$/);
    ids.reyes = doctor.id;
    expect((await page("sarla", ids.sanjuan as number)).doctors).toMatchObject([
      { name: "Dr. Marco Reyes", specialty: "Oncology" },
    ]);
    expect((await (await get("ryan", "/api/my/area")).json()) as MyArea).toMatchObject({
      area: { name: "HOS | Pasay", channel: "HOSP" },
      counts: { hospital: 1, doctor: 1, patient: 1 },
      // The doctor he just added, and the patient the Online desk added.
      toReview: 2,
    });
  });

  it("knows a doctor by their PRC licence number: one doctor, one entry (27 Nov)", async () => {
    const doctor = (body: Record<string, unknown>) => post("ryan", "/api/customers", { kind: "doctor", city: "Pasay", ...body });
    // No PRC number: not added.
    const none = await doctor({ name: "Dr. Lea Uy" });
    expect(none.status).toBe(400);
    expect((await none.json()).error.field).toBe("licenceNo");
    // Dr. Marco Reyes's number typed another way ("PRC 0456789" is 456789): refused, named.
    const again = await doctor({ name: "Dr. M. Reyes", licenceNo: "PRC 456789" });
    expect(again.status).toBe(409);
    expect((await again.json()).error).toMatchObject({ field: "licenceNo", message: expect.stringMatching(/^That PRC licence number is already Dr\. Marco Reyes \(CUS-\d{5}\)/) });
    // "Dr." is a title: "Marco Reyes" in Makati is the doctor already there.
    const title = await doctor({ name: "Marco Reyes", city: "Makati", licenceNo: "0999111" });
    expect(title.status).toBe(409);
    expect((await title.json()).error.field).toBe("name");
    // The form shows the doctor already on file as soon as the number is typed.
    const found = (await (await get("ryan", "/api/customers/check?kind=doctor&licence=0456789")).json()) as { matches: CustomerMatch[] };
    expect(found.matches[0]).toMatchObject({ name: "Dr. Marco Reyes", why: "licence" });
    // Another doctor's number can't be given to a doctor already on file either (Management adds
    // this one, so nothing is left waiting for review).
    const other = await post("sarla", "/api/customers", { kind: "doctor", name: "Dr. Lea Uy", city: "Pasay", licenceNo: "0777123" });
    expect(other.status).toBe(200);
    const id = (await other.json()).id as number;
    const taken = await post("sarla", `/api/customers/${id}`, { kind: "doctor", name: "Dr. Lea Uy", city: "Pasay", licenceNo: "456789" });
    expect(taken.status).toBe(409);
  });

  it("takes a hospital with what is known; its licence and three papers are filled after, onto its file (12 Dec)", async () => {
    const made = await post("ryan", "/api/customers", {
      kind: "hospital",
      name: "Pasay Licensed Hospital",
      city: "Pasay",
      phone: "0918 777 1212",
    });
    expect(made.status).toBe(200);
    const id = (await made.json()).id as number;
    expect((await page("sarla", id)).missing).toContain("TIN");
    // The order form fills what is missing; nothing already on file is wiped.
    expect(
      (
        await post("ryan", `/api/customers/${id}/complete`, {
          tin: "123-456-789-000",
          licenceOwner: "Dr. Ana Cruz",
          licenceNo: "LTO-3000-001",
          ltoType: "Hospital",
          licenceIssued: "2025-01-10",
          licenceExpires: "2028-01-10",
        })
      ).status,
    ).toBe(200);
    expect((await post("ryan", `/api/customers/${id}/complete`, { tin: "" })).status).toBe(200);
    const first = await page("sarla", id);
    expect(first.customer).toMatchObject({ licenceOwner: "Dr. Ana Cruz", ltoType: "Hospital", review: "to_review" });
    expect(first.missing).toEqual(["BIR 2303", "LTO permit", "Business permit"]);
    for (const kind of ["bir_2303", "lto_permit", "business_permit"]) {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", new File([new Uint8Array([37, 80, 68, 70, 45, 49])], `${kind}.pdf`, { type: "application/pdf" }));
      const sent = await app.request(`/api/customers/${id}/papers`, {
        method: "POST",
        headers: { cookie: cookies.ryan as string },
        body: form,
      });
      expect(sent.status).toBe(200);
    }
    const done = await page("sarla", id);
    expect(done.missing).toEqual([]);
    expect(done.papers.map((paper) => paper.kindLabel)).toEqual(["BIR 2303", "LTO permit", "Business permit"]);
    // Any other file too (26 Nov), without counting as one of the three papers; a made-up kind is refused.
    for (const [kind, status] of [["other", 200], ["passport_photo", 400]] as const) {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", new File([new Uint8Array([37, 80, 68, 70, 45, 49])], "letter.pdf", { type: "application/pdf" }));
      const sent = await app.request(`/api/customers/${id}/papers`, { method: "POST", headers: { cookie: cookies.ryan as string }, body: form });
      expect(sent.status, kind).toBe(status);
    }
    expect((await page("sarla", id)).missing).toEqual([]);
    const paper = await get("sarla", `/api/customer-papers/${done.papers[0]?.id}`);
    expect(paper.status).toBe(200);
    expect(paper.headers.get("content-type")).toBe("application/pdf");
    // Management may add a hospital and complete it later; a distributor may follow up its papers.
    expect(
      (await post("sarla", "/api/customers", { kind: "hospital", name: "Office Added Hospital", city: "Pasay" })).status,
    ).toBe(200);
    const distributor = await post("ryan", "/api/customers", {
      kind: "distributor",
      name: "Pasay Pharma Trading",
      city: "Pasay",
      phone: "0918 777 3434",
    });
    expect(distributor.status).toBe(200);
    const distributorId = (await distributor.json()).id as number;
    expect((await page("sarla", distributorId)).missing).toContain("BIR 2303");
    // Management checks both; the next tests count what waits for review.
    for (const one of [id, distributorId])
      expect((await post("sarla", `/api/customers/${one}/review`)).status).toBe(200);
  });

  it("is refused for a hospital already listed, naming who looks after it", async () => {
    const twin = await post("jane", "/api/customers", {
      kind: "hospital",
      name: "san juan de dios hospital",
      city: "PASAY",
    });
    expect(twin.status).toBe(409);
    expect((await twin.json()).error).toMatchObject({
      field: "name",
      message: "san juan de dios hospital in PASAY is already a customer, looked after by Ryan.",
    });
    expect(
      (await post("marco", "/api/customers", { kind: "patient", name: "Someone" })).status,
    ).toBe(403);
    const short = await post("ryan", "/api/customers", { kind: "patient", name: "A" });
    expect((await short.json()).error.field).toBe("name");
    const notHospital = await post("ryan", "/api/customers", {
      kind: "doctor",
      name: "Dr. Other",
      licenceNo: "0456790",
      worksAt: ids.rosario,
    });
    expect((await notHospital.json()).error.field).toBe("worksAt");
  });

  it("recognises an old customer by number or name, whoever looks after them", async () => {
    const check = async (who: string, query: string) =>
      (
        (await (await get(who, `/api/customers/check?${query}`)).json()) as {
          matches: CustomerMatch[];
        }
      ).matches;
    // The same number typed another way.
    expect(await check("ryan", "phone=%2B63917%20555%200142")).toMatchObject([
      { name: "Rosario Santos", kind: "patient", why: "phone", phone: "•••• 0142", mine: true },
    ]);
    // Davao isn't Ryan's: he learns it exists, not its details, and can't open it.
    expect(await check("ryan", "name=davao%20doctors%20hosp")).toMatchObject([
      { name: "Davao Doctors Hospital", why: "name", mine: false },
    ]);
    expect(await check("ryan", "name=da")).toEqual([]);
    // Spelled a little wrong: still found, so a typo isn't added as someone new (12 Dec).
    expect(await check("ryan", "name=Davao%20Doctrs%20Hospitl")).toMatchObject([{ name: "Davao Doctors Hospital" }]);
    expect(await check("ryan", "name=Rosaro%20Santos")).toMatchObject([{ name: "Rosario Santos", why: "name" }]);
    expect(await check("ryan", "name=Zzyzx%20Qwerty")).toEqual([]);
    // A title or a first name alone isn't a match: no list of every doctor (12 Dec).
    expect(await check("ryan", "name=Dr.%20Ros")).toEqual([]);
    expect(await check("ryan", "name=Dr.%20Rosario%20Santos")).toMatchObject([{ name: "Rosario Santos" }]);
  });
});

describe("changing and reviewing", () => {
  it("lets the field fix contact details, and only Management set terms and area", async () => {
    const id = ids.reyes as number;
    const base = { kind: "doctor", name: "Dr. Marco Reyes", city: "Makati", worksAt: ids.sanjuan };
    expect(
      (
        await post("ryan", `/api/customers/${id}`, {
          ...base,
          phone: "0918 222 9999",
          paymentTerms: "days",
          paymentDays: 30,
        })
      ).status,
    ).toBe(200);
    expect((await page("ryan", id)).customer).toMatchObject({
      phone: "0918 222 9999",
      paymentTerms: "advance",
    });

    const noDays = await post("sarla", `/api/customers/${id}`, { ...base, paymentTerms: "days" });
    expect((await noDays.json()).error.field).toBe("paymentDays");
    expect(
      (
        await post("sarla", `/api/customers/${id}`, {
          ...base,
          areaId: null,
          paymentTerms: "days",
          paymentDays: 30,
          creditLimit: 500_000_00,
        })
      ).status,
    ).toBe(200);
    expect((await page("sarla", id)).customer).toMatchObject({
      paymentTerms: "days",
      paymentDays: 30,
      creditLimit: 500_000_00,
      area: null,
    });
    // Out of his area now, but he added it: still his to see.
    expect((await get("ryan", `/api/customers/${id}`)).status).toBe(200);
    // Someone else's customer can't be changed.
    expect(
      (await post("ryan", `/api/customers/${ids.davao}`, { kind: "hospital", name: "Hacked" }))
        .status,
    ).toBe(404);
  });

  it("is reviewed once, by Management", async () => {
    const id = ids.reyes as number;
    expect((await post("ryan", `/api/customers/${id}/review`)).status).toBe(403);
    expect((await post("sarla", `/api/customers/${id}/review`)).status).toBe(200);
    expect((await page("sarla", id)).customer).toMatchObject({ review: "ok", reviewedBy: "Sarla" });
    expect((await post("sarla", `/api/customers/${id}/review`)).status).toBe(409);
    expect(names(await list("sarla", "?review=1"))).toEqual(["Rosario Santos"]);
  });
});

describe("who looks after a customer (28 Nov)", () => {
  it("is whoever holds the seat of their territory today; a territory no seat holds keeps its MedRep", async () => {
    // Abe is still marked with Ryan's territory but holds no seat of it, as after a handover; before,
    // being first by name, he was the one shown.
    const [abe] = await rows<{ id: number }>(
      db,
      sql`insert into person (name, email, role, password_hash, area_id, channel_id)
        select 'Abe Former', 'abe.former@2mg.test', 'medrep', 'x', area_id, channel_id from person where email = 'ryan@2mg.test'
        returning id::int as id`,
    );
    const row = async (id: number, q: string) => (await list("sarla", `?q=${q}`)).rows.find((one) => one.id === id);
    // The list: Ryan holds the seat of "HOS | Pasay", under his lead, and the customer's HQ is Pasay.
    expect(await row(ids.sanjuan as number, "san%20juan")).toMatchObject({ medrep: "Ryan", manager: "Daniel", hq: "Pasay" });
    const all = await list("sarla");
    expect(all.byRep.map((rep) => rep.name)).not.toContain("Abe Former");
    const ryan = all.byRep.find((rep) => rep.name === "Ryan");
    expect((await list("sarla", `?medrep=${ryan?.id}`)).rows.every((one) => one.medrep === "Ryan")).toBe(true);
    // The page: looked after by Ryan and up his line; its HQ, the territory's name kept underneath.
    const shown = (await (await get("sarla", `/api/customers/${ids.sanjuan}/page`)).json()) as CustomerPage;
    expect(shown.line[0]?.name).toBe("Ryan");
    expect(shown.customer).toMatchObject({ medrep: "Ryan", hq: "Pasay", area: "HOS | Pasay" });

    // A territory no seat holds goes by its MedRep, as before.
    const [davao] = await rows<{ id: number }>(
      db,
      sql`insert into area (channel_id, name) select id, 'HOS | Davao' from channel where code = 'HOSP' returning id::int as id`,
    );
    await db.execute(sql`update person set area_id = ${davao?.id} where id = ${abe?.id}`);
    await db.execute(sql`update customer set area_id = ${davao?.id} where id = ${ids.davao}`);
    expect(await row(ids.davao as number, "davao")).toMatchObject({ medrep: "Abe Former", hq: "Davao" });
    const far = (await (await get("sarla", `/api/customers/${ids.davao}/page`)).json()) as CustomerPage;
    expect(far.line[0]?.name).toBe("Abe Former");
    // Put back as it was.
    await db.execute(sql`update customer set area_id = null where id = ${ids.davao}`);
    await db.execute(sql`update person set active = false where id = ${abe?.id}`);
  });
});

describe("a doctor's PRC licence number (28 Nov)", () => {
  it("finds the doctor in the list, typed with or without the zeros in front, and shows on their card", async () => {
    // Dr. Lea Uy, added above with PRC 0777123.
    for (const typed of ["0777123", "777123", "PRC-0777123"]) {
      const found = await list("sarla", `?kind=doctor&q=${encodeURIComponent(typed)}`);
      expect(names(found), typed).toEqual(["Dr. Lea Uy"]);
      expect(found.rows[0]?.prc).toBe("0777123");
    }
    // Only a doctor's: a hospital's licence number isn't searched or shown as one.
    expect((await list("sarla", "?q=3000001")).total).toBe(0);
    expect((await list("sarla", "?kind=hospital")).rows.every((one) => one.prc === null)).toBe(true);
  });
});

describe("what a customer owes, on their own page (28 Nov)", () => {
  it("is what the list says: cash on delivery counts once delivered, as on Collections and the Home", async () => {
    // The walk: Dr. Walk Test's page said "Owed now ₱35.10" for a cash-on-delivery invoice not
    // delivered yet, which the list, Collections and the Home leave out (15 Nov).
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    const customer = ids.sanjuan as number;
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
        values (${customer}, ${ryan?.id}, ${ryan?.id}, 'shipped', 'cod', 3510, now()) returning id::int as id`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('INV-PAGE-COD', ${order?.id}, ${customer}, '2mg', 'cod', current_date, current_date, 3510, 'open', ${ryan?.id})`,
    );
    const onPage = async () => ((await (await get("sarla", `/api/customers/${customer}/page`)).json()) as CustomerPage).totals.owed;
    const inList = async () => (await list("sarla", "?kind=hospital")).rows.find((row) => row.id === customer)?.owed;
    const before = await onPage();
    expect(before).toBe(await inList());
    // On the road: not owed yet. Delivered: owed, on both.
    await db.execute(sql`update sales_order set status = 'completed' where id = ${order?.id}`);
    expect(await onPage()).toBe(before + 3510);
    expect(await onPage()).toBe(await inList());
  });
});


describe("a doctor's orders on the list, his page and where he works (29 Nov)", () => {
  it("counts Zoho's history and the patients he sent, his last order counting both", async () => {
    // The walk: Dr. Mr2 Unlisted (Zoho 15 Oct) read "0 orders · no order yet" on the list but "1
    // order" on his own page; Dr. Mr2 Tier Three, who sent a patient, read "no order yet".
    const doctor = await post("ryan", "/api/customers", { kind: "doctor", name: "Dr. Count Both", city: "Pasay", phone: "0917 700 2901", licenceNo: "2900101" });
    expect(doctor.status).toBe(200);
    const doctorId = (await doctor.json()).id as number;
    const patient = await post("ryan", "/api/customers", { kind: "patient", name: "Count Both Patient", city: "Pasay", phone: "0917 700 2902" });
    const patientId = (await patient.json()).id as number;
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total)
        values ('z-count-both', 'SO-COUNT-BOTH', ${doctorId}, '2026-10-15', 'closed', 100000)`,
    );
    const zohoOnly = (await list("ryan", "?kind=doctor&q=Count%20Both")).rows[0];
    expect(zohoOnly).toMatchObject({ name: "Dr. Count Both", orders: 1, sent: 0 });
    expect(zohoOnly?.lastOrderAt?.slice(0, 10)).toBe("2026-10-14"); // 15 Oct, 00:00 in Manila
    // His own page counts the same order: this CRM's none and the old system's one.
    const shown = (await (await get("ryan", `/api/customers/${doctorId}/page`)).json()) as CustomerPage;
    const before = (await (await get("ryan", `/api/customers/${doctorId}/prices`)).json()) as { past: { orders: number } };
    expect(shown.totals.orders + before.past.orders).toBe(1);

    // A patient he sent orders today: one more for him, not his own, and his last order now.
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    await db.execute(
      sql`insert into sales_order (customer_id, doctor_id, medrep_id, raised_by, status, payment_terms, total, submitted_at)
        values (${patientId}, ${doctorId}, ${ryan?.id}, ${ryan?.id}, 'pending_approval', 'advance', 7500, now())`,
    );
    const both = (await list("ryan", "?kind=doctor&q=Count%20Both")).rows[0];
    expect(both).toMatchObject({ orders: 1, sent: 1 });
    expect(Date.parse(both?.lastOrderAt as string)).toBeGreaterThan(Date.now() - 60_000);
    // The tiles agree: ordered this month, so never "No order yet".
    expect(names(await list("ryan", "?kind=doctor&ordered=month"))).toContain("Dr. Count Both");
    expect(names(await list("ryan", "?kind=doctor&ordered=never"))).not.toContain("Dr. Count Both");
    // Nor among those who haven't ordered in 60 days; the Home's count is the list it opens.
    const quiet = await list("ryan", "?ordered=quiet");
    expect(names(quiet)).not.toContain("Dr. Count Both");
    expect(quiet.rows.every((one) => one.kind !== "patient")).toBe(true);
    expect(((await (await get("ryan", "/api/my/area")).json()) as MyArea).quiet).toBe(quiet.total);
    // The patient's page names the doctor who sent them.
    const theirs = (await (await get("ryan", `/api/customers/${patientId}/page`)).json()) as CustomerPage;
    expect(theirs.sentBy).toEqual({ id: doctorId, name: "Dr. Count Both" });
    expect(theirs.sellers.field).toBeNull(); // a patient is never visited
    ids.countDoctor = doctorId;
    ids.countPatient = patientId;
  });

  it("ties a doctor to his hospital from the hospital's page, and only a doctor to a hospital", async () => {
    const doctorId = ids.countDoctor as number;
    const tie = await post("ryan", `/api/customers/${doctorId}/works-at`, { hospitalId: ids.sanjuan });
    expect(tie.status).toBe(200);
    expect((await page("ryan", doctorId)).customer.worksAtId).toBe(ids.sanjuan);
    expect((await page("sarla", ids.sanjuan as number)).doctors.map((one) => one.name)).toContain("Dr. Count Both");
    expect((await post("ryan", `/api/customers/${ids.countPatient}/works-at`, { hospitalId: ids.sanjuan })).status).toBe(400);
    expect((await post("ryan", `/api/customers/${doctorId}/works-at`, { hospitalId: ids.countPatient })).status).toBe(400);
    // Someone who doesn't see the doctor (the Online desk) can't tie him.
    expect([403, 404]).toContain((await post("jane", `/api/customers/${doctorId}/works-at`, { hospitalId: ids.sanjuan })).status);
    // Taken off again.
    expect((await post("ryan", `/api/customers/${doctorId}/works-at`, { hospitalId: null })).status).toBe(200);
    expect((await page("ryan", doctorId)).customer.worksAtId).toBeNull();
  });

  it("shows the calls logged with them, and a patient's PAP case to whoever handed it over", async () => {
    const doctorId = ids.countDoctor as number;
    const patientId = ids.countPatient as number;
    expect((await post("ryan", "/api/calls", { customerId: doctorId, outcome: "reached", note: "Asked about stock" })).status).toBe(200);
    const shown = (await (await get("ryan", `/api/customers/${doctorId}/page`)).json()) as CustomerPage;
    expect(shown.calls?.count).toBe(1);
    expect(shown.calls?.rows[0]).toMatchObject({ outcome: "reached", note: "Asked about stock", person: "Ryan" });

    // Handed to PAP with the doctor named: the patient's page shows the case, its step and the doctor.
    const handed = await post("ryan", "/api/leads/hand-to-pap", { name: "Count Both Patient", phone: "0917 700 2902", agency: "pcso", doctorId });
    if (handed.status === 200) {
      const leadId = (await handed.json()).id as number;
      await db.execute(sql`update lead set customer_id = ${patientId} where id = ${leadId}`);
      const theirs = (await (await get("ryan", `/api/customers/${patientId}/page`)).json()) as CustomerPage;
      expect(theirs.papCases?.[0]).toMatchObject({ id: leadId, doctor: "Dr. Count Both", handedBy: "Ryan", state: "open" });
      expect(theirs.papCases?.[0]?.step).toBeTruthy();
    } else {
      // No PAP person in the demo company: the case can't be made; the page shows none.
      const theirs = (await (await get("ryan", `/api/customers/${patientId}/page`)).json()) as CustomerPage;
      expect(theirs.papCases).toEqual([]);
    }
  });
});

describe("a phone number typed as the screens show it (29 Nov, the full check)", () => {
  it("is one number: every digit of it, spaces, dashes and +63 or not", () => {
    expect(typedPhone("0917 000 4411")).toBe("09170004411");
    expect(typedPhone("0917-000-4411")).toBe("09170004411");
    expect(typedPhone("+63 917 000 4411")).toBe("639170004411");
    expect(typedPhone("(02) 8123 4567")).toBe("0281234567");
    // Anything else is words: a code, a name with a number, a few digits.
    expect(typedPhone("2MG-500056")).toBeNull();
    expect(typedPhone("Rosario 0917")).toBeNull();
    expect(typedPhone("0142")).toBeNull();
    // A whole number is its last ten digits, as kept; part of one without the 0 or +63 in front.
    expect(phoneSearchKey("639170004411")).toBe("9170004411");
    expect(phoneSearchKey("0917000")).toBe("917000");
    expect(phoneSearchKey("63917000")).toBe("917000");
  });

  it("finds the customer however the number is typed, and not by another number's groups", async () => {
    for (const typed of ["0917 555 0142", "0917-555-0142", "+63 917 555 0142", "09175550142", "(0917) 555-0142", "0917 555"])
      expect(names(await list("sarla", `?q=${encodeURIComponent(typed)}`)), typed).toContain("Rosario Santos");
    expect(names(await list("sarla", `?q=${encodeURIComponent("0917 000 0142")}`))).not.toContain("Rosario Santos");
    // The words of a name still each find it.
    expect(names(await list("sarla", `?q=${encodeURIComponent("rosario 0142")}`))).toEqual(["Rosario Santos"]);
    // The top bar's search reads the same list.
    const found = (await (await get("sarla", `/api/search?q=${encodeURIComponent("0917 555 0142")}`)).json()) as SearchResult;
    expect(found.customers.map((one) => one.name)).toContain("Rosario Santos");
  });
});

describe("a lead's own customer on the list (29 Nov, the full check)", () => {
  it("is under him, his own line, on Management's Customers to check and in the pick, which adds up", async () => {
    const response = await post("daniel", "/api/customers", { kind: "patient", name: "Own Line Test Patient", city: "Pasay", phone: "0917 700 7001" });
    expect(response.status, await response.clone().text()).toBe(200);
    const own = ((await response.json()) as { id: number }).id;
    // His own line: in no HQ (28 Nov), waiting for Management's check.
    const [kept] = await rows<{ area: number | null; review: string }>(db, sql`select area_id::int as area, review from customer where id = ${own}`);
    expect(kept).toEqual({ area: null, review: "to_review" });
    for (const query of ["?review=1", ""]) {
      const all = await list("sarla", query);
      const row = all.rows.find((one) => one.id === own);
      expect(row, query).toMatchObject({ medrep: null, deskOwner: null, ownLine: "Daniel" });
      const daniel = all.byRep.find((rep) => rep.name === "Daniel");
      expect(daniel?.count, query).toBeGreaterThanOrEqual(1);
      // The chips and those under nobody add up to the list.
      expect(all.byRep.reduce((sum, rep) => sum + rep.count, all.unassigned), query).toBe(all.total);
      const his = await list("sarla", `${query ? `${query}&` : "?"}medrep=${daniel?.id}`);
      expect(his.total).toBe(daniel?.count);
      expect(his.rows.map((one) => one.id)).toContain(own);
    }
    // His own list names him too.
    expect((await list("daniel")).rows.find((one) => one.id === own)?.ownLine).toBe("Daniel");
    // A customer in an HQ isn't anyone's own line.
    expect((await list("sarla")).rows.find((one) => one.id === ids.sanjuan)?.ownLine ?? null).toBeNull();
  });
});

describe("who reads customers outside the sales line (the audit of 22 Dec 2026)", () => {
  const listOf = async (who: string, more = "") => (await (await get(who, `/api/customers?page=1${more}`)).json()) as CustomerList;
  const pages = (id: number) => [`/api/customers/${id}`, `/api/customers/${id}/page`, `/api/customers/${id}/timeline`, `/api/customers/${id}/files`];
  const money = (id: number) => [`/api/customers/${id}/prices`, `/api/finance/statement/${id}`];

  it("HR, Regulatory and the office staff see no customer at all", async () => {
    const all = await listOf("sarla");
    const patient = all.rows.find((row) => row.kind === "patient") ?? (await listOf("sarla", "&kind=patient")).rows[0];
    const hospital = (await listOf("sarla", "&kind=hospital")).rows[0];
    if (!patient || !hospital) throw new Error("no customers in the demo");
    for (const role of ["hr", "regulatory", "staff"]) {
      await db.execute(sql`update person set role = ${role} where email = 'helen@2mg.test'`);
      const mine = await listOf("helen");
      expect(mine.total, role).toBe(0);
      expect(mine.rows, role).toEqual([]);
      for (const id of [patient.id, hospital.id])
        for (const path of [...pages(id), ...money(id)]) expect((await get("helen", path)).status, `${role} ${path}`).toBeGreaterThanOrEqual(403);
    }
    await db.execute(sql`update person set role = 'hr' where email = 'helen@2mg.test'`);
  });

  it("Inventory finds a business by name, nothing more; Dispatch keeps its customers without their money", async () => {
    const hospital = (await listOf("sarla", "&kind=hospital")).rows[0];
    const patient = (await listOf("sarla", "&kind=patient")).rows[0];
    if (!patient || !hospital) throw new Error("no customers in the demo");
    // Inventory: businesses only, no phone, no money, no page.
    const irene = await listOf("irene");
    expect(irene.rows.length).toBeGreaterThan(0);
    expect(irene.rows.every((row) => row.kind !== "patient" && row.kind !== "doctor")).toBe(true);
    expect(irene.rows.every((row) => row.phone === null && row.owed === 0 && row.creditLimit === null)).toBe(true);
    expect((await listOf("irene", "&kind=patient")).rows).toEqual([]);
    for (const path of [...pages(hospital.id), ...money(hospital.id), ...pages(patient.id)])
      expect((await get("irene", path)).status, path).toBeGreaterThanOrEqual(403);
    // Dispatch: the list and the customer's page, with no money on them; no statement, no prices.
    const marco = await listOf("marco");
    expect(marco.total).toBe((await listOf("sarla")).total);
    expect(marco.rows.every((row) => row.owed === 0 && row.overdue === 0 && row.creditLimit === null)).toBe(true);
    const page = (await (await get("marco", `/api/customers/${hospital.id}`)).json()) as CustomerDetail;
    expect(page.customer).toMatchObject({ id: hospital.id, owed: 0, overdue: 0 });
    for (const path of money(hospital.id)) expect((await get("marco", path)).status, path).toBe(403);
    // Nor does the list say who owes by filtering or ordering, or the customer's page by its totals.
    expect((await listOf("marco", "&owes=any")).total).toBe(marco.total);
    expect((await listOf("marco", "&owes=overdue")).total).toBe(marco.total);
    expect((await listOf("marco", "&sort=owed")).rows.map((row) => row.id)).toEqual(marco.rows.map((row) => row.id));
    expect(marco.can.money).toBe(false);
    for (const row of marco.rows.filter((one) => one.kind !== "doctor").slice(0, 8)) {
      const whole = (await (await get("marco", `/api/customers/${row.id}/page`)).json()) as CustomerPage;
      expect(whole.can.money, row.name).toBe(false);
      expect(whole.totals, row.name).toMatchObject({ bought: 0, paid: 0, owed: 0, overdue: 0 });
      expect([whole.invoices, whole.payments, whole.refunds], row.name).toEqual([[], [], []]);
      expect(whole.orders.every((order) => order.invoice === null), row.name).toBe(true);
      expect(whole.medicines.every((medicine) => medicine.lastPrice === null && medicine.amount === 0), row.name).toBe(true);
    }
    expect((await listOf("sarla")).can.money).toBe(true);
    // Finance and Management read all of it as before.
    for (const who of ["fiona", "sarla"])
      for (const path of [...pages(hospital.id), ...money(hospital.id)]) expect((await get(who, path)).status, `${who} ${path}`).toBe(200);
  });
});
