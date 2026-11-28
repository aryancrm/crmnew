// Headquarters (27 Nov, PLAN 257): a lead sees each HQ of their team, who works it and what it sold;
// an HQ in a word is its territory's last part that isn't the person's own name.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { todayManila } from "../inventory/rules";
import { migrate } from "../db/migrate";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { DoctorHistory, Headquarters, HqDoctors, HqOnline, HqPeople, MyHqDoctors, OrderWays, RxBusiness, TeamHqs } from "../types";
import { hqOf } from "./headquarters";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const send = (who: string, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { cookie: cookies[who] as string, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "rosa", "daniel", "lara"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("headquarters", () => {
  it("names an HQ by its territory, never by the person", () => {
    expect(hqOf("RX | NCL", "Gienel Carlos")).toBe("NCL");
    expect(hqOf("RX | ORTIGAS/TMC", "Noel Valencia")).toBe("ORTIGAS/TMC");
    expect(hqOf("B2C | Rachelle Upao", "Rachelle Upao")).toBe("ON SITE");
    expect(hqOf("B2C | Mary Jane Vinas", "Mary Jane Viñas")).toBe("ON SITE");
    expect(hqOf("RX | NCR 2 | Noel Valencia", "Noel Valencia")).toBe("NCR 2");
    // A second on-site HQ of a channel (PLAN 264), whoever works it or nobody.
    expect(hqOf("B2C | ON SITE | 2", null)).toBe("ON SITE");
    expect(hqOf("B2C | ON SITE", "Rachelle Upao")).toBe("ON SITE");
  });

  it("gives each person's HQ in the team in view, for the pages that name people (PLAN 269)", async () => {
    const [joy] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'joy@2mg.test'`);
    const [kim] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'kim@2mg.test'`);
    // The head: every seller of the team, by their HQ; a lead's own seat is none.
    const rosa = (await (await get("rosa", "/api/team/hqs")).json()) as TeamHqs;
    expect(rosa.people.find((one) => one.personId === joy?.id)?.hq).toBe("Cebu");
    expect(rosa.people.find((one) => one.personId === kim?.id)?.hq).toBe("Oncology");
    expect(rosa.people.some((one) => one.hq === "")).toBe(false);
    // A seller: their own only.
    const own = (await (await get("joy", "/api/team/hqs")).json()) as TeamHqs;
    expect(own.people).toEqual([{ personId: joy?.id, hq: "Cebu" }]);
  });

  it("shows a lead each HQ of the team with who works it and what it sold; a seller reads none", async () => {
    for (const lead of ["rosa", "daniel"]) {
      const response = await get(lead, "/api/headquarters");
      expect(response.status).toBe(200);
      const data = (await response.json()) as Headquarters;
      const hqs = data.channels.flatMap((channel) => channel.hqs);
      expect(hqs.length).toBeGreaterThan(0);
      for (const hq of hqs) {
        expect(hq.hq.length).toBeGreaterThan(0);
        expect(hq.zoho.length).toBeGreaterThan(0);
        expect(hq.sold).toBeGreaterThanOrEqual(0);
      }
      // The channels add up to the whole.
      expect(data.sold).toBe(data.channels.reduce((sum, channel) => sum + channel.sold, 0));
    }
    expect((await get("joy", "/api/headquarters")).status).toBe(403);
  });

  it("counts an HQ's doctors by their way: one who bought (dispense), one who sent a patient (referral)", async () => {
    const [joy] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        where p.email = 'joy@2mg.test' limit 1`,
    );
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | HQ TEST', ${joy?.seat})`);
    const add = async (name: string, kind: string) =>
      (await rows<{ id: number }>(db, sql`insert into customer (name, kind, added_by) values (${name}, ${kind}, ${joy?.id}) returning id::int as id`))[0]
        ?.id as number;
    const doctor = await add("Dr. Hq Buyer", "doctor");
    const patient = await add("Hq Patient", "patient");
    const today = todayManila();
    for (const [code, buyer, source, named, total] of [
      ["SO-HQ1", doctor, "Doctor order", null, 300000],
      ["SO-HQ2", patient, "Patient order referred by doctor", "Dr. Hq Sender", 120000],
    ] as const)
      await db.execute(
        sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
          values (${code}, ${code}, ${buyer}, ${today}::date, 'confirmed', ${total}, 'RX | HQ TEST', ${source}, ${named})`,
      );
    const data = (await (await get("rosa", "/api/headquarters")).json()) as Headquarters;
    const hq = data.channels.flatMap((channel) => channel.hqs).find((one) => one.seatId === joy?.seat);
    expect(hq?.dispense).toMatchObject({ doctors: 1, month: { doctors: 1, value: 300000 } });
    expect(hq?.dispense.top[0]?.name).toBe("Dr. Hq Buyer");
    expect(hq?.referral).toMatchObject({ doctors: 1, month: { doctors: 1, patients: 1, value: 120000 } });
    expect(hq?.referral.top[0]?.name).toBe("Dr. Hq Sender");
    expect(hq?.doctors).toBeGreaterThanOrEqual(2);
    // This month's prescribing doctors by name, each with their HQ (28 Nov, the flow): as many as
    // the figure above them counts, and as many new ones as "New doctors".
    const rx = (await (await get("rosa", "/api/rx/business")).json()) as RxBusiness;
    expect(data.prescribers.length).toBe(rx.summary.prescribers);
    expect(data.prescribers.filter((one) => one.isNew).length).toBe(rx.summary.newPrescribers);
    expect(new Set(data.prescribers.map((one) => one.key)).size).toBe(data.prescribers.length);
    // A doctor on file is known by their record (29 Nov); a name typed on a Zoho order by that name.
    expect(data.prescribers.find((one) => one.key === `cus:${doctor}`)).toMatchObject({ name: "Dr. Hq Buyer", customerId: doctor, hqs: [hq?.hq], orders: 1, value: 300000, isNew: true });
    expect(data.prescribers.find((one) => one.key === "dr. hq sender")).toMatchObject({ hqs: [hq?.hq], orders: 1, value: 120000 });
    // A month gone by has no list (nor the figure).
    const before = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
    expect(((await (await get("rosa", `/api/headquarters?month=${before}`)).json()) as Headquarters).prescribers).toEqual([]);

    // Pressing the person: their doctors by way (28 Nov, PLAN 261).
    const doctors = (await (await get("rosa", `/api/headquarters/${joy?.seat}/doctors`)).json()) as HqDoctors;
    expect(doctors.referral.find((one) => one.key === "dr. hq sender")).toMatchObject({ orders: 1, value: 120000, month: { orders: 1 } });
    expect(doctors.dispense.find((one) => one.key === `cus:${doctor}`)).toMatchObject({ orders: 1, value: 300000, customerId: doctor });
    expect(doctors.referral.find((one) => one.key === "dr. hq sender")).toMatchObject({ customerId: null, prc: null });
    // Pressing a doctor: every order through them, what happened, what is pending.
    const history = (await (await get("rosa", `/api/headquarters/doctor?key=${encodeURIComponent(`cus:${doctor}`)}`)).json()) as DoctorHistory;
    expect(history.total).toMatchObject({ orders: 1, value: 300000 });
    expect(history.dispense).toEqual({ orders: 1, value: 300000 });
    expect(history.customerId).toBe(doctor);
    // A Zoho order Zoho calls only "confirmed", with no invoice in the books: not invoiced (29 Nov).
    expect(history.orders[0]).toMatchObject({ code: "SO-HQ1", way: "dispense", buyer: "Dr. Hq Buyer", status: "Confirmed", invoiced: false });
    // The MedRep sees her own HQ's lists, as her head does (28 Nov, PLAN 31), and the doctor's orders
    // through it; no other HQ's. Not another team's lead either.
    const own = (await (await get("joy", "/api/headquarters/mine/doctors")).json()) as MyHqDoctors;
    expect(own.seatId).toBe(joy?.seat);
    expect(own.hq?.length).toBeGreaterThan(0);
    expect(own.dispense.find((one) => one.key === `cus:${doctor}`)).toMatchObject({ orders: 1, value: 300000 });
    expect(own.referral.find((one) => one.key === "dr. hq sender")).toMatchObject({ orders: 1, value: 120000 });
    expect((await get("joy", `/api/headquarters/${joy?.seat}/doctors`)).status).toBe(200);
    expect((await get("joy", `/api/headquarters/doctor?key=${encodeURIComponent(`cus:${doctor}`)}`)).status).toBe(200);
    const [other] = await rows<{ seat: number }>(
      db,
      sql`select h.seat_id::int as seat from seat_holder h join person p on p.id = h.person_id where p.email = 'kim@2mg.test' and h.kind = 'holder' limit 1`,
    );
    expect((await get("joy", `/api/headquarters/${other?.seat}/doctors`)).status).toBe(404);
    expect((await get("rosa", "/api/headquarters/mine/doctors")).status).toBe(403);
    expect((await get("daniel", `/api/headquarters/${joy?.seat}/doctors`)).status).toBe(404);
  });

  it("says each way's orders with no doctor named, so the lists and they make the Home's way (28 Nov)", async () => {
    const [joy] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        where p.email = 'joy@2mg.test' limit 1`,
    );
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | HQ UNNAMED', ${joy?.seat})`);
    const add = async (name: string, kind: string) =>
      (await rows<{ id: number }>(db, sql`insert into customer (name, kind, added_by) values (${name}, ${kind}, ${joy?.id}) returning id::int as id`))[0]
        ?.id as number;
    const patient = await add("Hq Unnamed Patient", "patient");
    const hospital = await add("Hq Unnamed Hospital", "hospital");
    const today = todayManila();
    // No doctor on any: a patient sent, a guarantee letter's (a referral's) with a blank doctor, and
    // a doctor order a hospital placed.
    for (const [code, buyer, source, named, total] of [
      ["SO-HQ3", patient, "Patient order referred by doctor", null, 50000],
      ["SO-HQ4", patient, "PCSO", "  ", 70000],
      ["SO-HQ5", hospital, "Doctor order", null, 90000],
    ] as const)
      await db.execute(
        sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
          values (${code}, ${code}, ${buyer}, ${today}::date, 'confirmed', ${total}, 'RX | HQ UNNAMED', ${source}, ${named})`,
      );
    const doctors = (await (await get("rosa", `/api/headquarters/${joy?.seat}/doctors`)).json()) as HqDoctors;
    expect(doctors.noDoctor.referral).toEqual({ orders: 2, value: 120000, month: { orders: 2, value: 120000 } });
    expect(doctors.noDoctor.dispense).toEqual({ orders: 1, value: 90000, month: { orders: 1, value: 90000 } });
    // No list's rows change: none of them is a doctor.
    expect([...doctors.referral, ...doctors.dispense].some((one) => one.key.includes("unnamed"))).toBe(false);
    // The lists' month and these make the HQ's month by way on the Home.
    const ways = (await (await get("rosa", "/api/team/ways")).json()) as OrderWays;
    const home = ways.people.find((one) => one.seatId === joy?.seat);
    const month = (list: HqDoctors["referral"]) => list.reduce((sum, one) => sum + one.month.value, 0);
    expect(home?.referral.value).toBeGreaterThanOrEqual(120000);
    expect(month(doctors.referral) + doctors.noDoctor.referral.month.value).toBe(home?.referral.value);
    expect(month(doctors.dispense) + doctors.noDoctor.dispense.month.value).toBe(home?.dispense.value);
  });

  it("counts two doctors of one name as two: a doctor is one record, his PRC number (29 Nov, walk-mr2 #1)", async () => {
    const [joy] = await rows<{ id: number; seat: number }>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat from person p join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        where p.email = 'joy@2mg.test' limit 1`,
    );
    const before = (await (await get("rosa", "/api/rx/business")).json()) as RxBusiness;
    const twin = async (city: string, prc: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, licence_no, added_by) values ('Dr. Hq Same Name', 'doctor', ${city}, ${prc}, ${joy?.id})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const manila = await twin("Manila", "1234511");
    const makati = await twin("Makati", "1234512");
    for (const [buyer, total] of [
      [manila, 4000],
      [makati, 6000],
    ] as const)
      await db.execute(
        sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, submitted_at)
          values (${buyer}, ${joy?.id}, ${joy?.id}, ${joy?.seat}, 'pending_approval', 'cod', ${total}, 'Doctor order', now())`,
      );
    // Two prescribing, two new: one each.
    const after = (await (await get("rosa", "/api/rx/business")).json()) as RxBusiness;
    expect(after.summary.prescribers - before.summary.prescribers).toBe(2);
    expect(after.summary.newPrescribers - before.summary.newPrescribers).toBe(2);
    const data = (await (await get("rosa", "/api/headquarters")).json()) as Headquarters;
    const twins = data.prescribers.filter((one) => one.name === "Dr. Hq Same Name");
    expect(twins.map((one) => one.key).sort()).toEqual([`cus:${makati}`, `cus:${manila}`].sort());
    expect(twins.find((one) => one.customerId === manila)).toMatchObject({ prc: "1234511", orders: 1, value: 4000, isNew: true });
    expect(data.prescribers.length).toBe(after.summary.prescribers);
    // Two rows on the HQ's dispense list, each with its PRC, and each one's own window.
    const lists = (await (await get("rosa", `/api/headquarters/${joy?.seat}/doctors`)).json()) as HqDoctors;
    const rowsOf = lists.dispense.filter((one) => one.name === "Dr. Hq Same Name");
    expect(rowsOf.map((one) => one.prc).sort()).toEqual(["1234511", "1234512"]);
    const window = (await (await get("rosa", `/api/headquarters/doctor?key=${encodeURIComponent(`cus:${makati}`)}`)).json()) as DoctorHistory;
    expect(window).toMatchObject({ customerId: makati, prc: "1234512", total: { orders: 1, value: 6000 } });
    // My prescriptions names them, the new ones marked: the same doctors the figures count.
    const mine = (await (await get("joy", "/api/rx/business")).json()) as RxBusiness;
    expect(mine.doctorsMonth?.length).toBe(mine.summary.prescribers);
    expect(mine.doctorsMonth?.filter((one) => one.isNew).length).toBe(mine.summary.newPrescribers);
    expect(mine.doctorsMonth?.filter((one) => one.name === "Dr. Hq Same Name").length).toBe(2);
  });
});

describe("the head's HQs (28 Nov, PLAN 264)", () => {
  const hqs = async () => ((await (await get("rosa", "/api/headquarters")).json()) as Headquarters).channels.flatMap((one) => one.hqs);
  const people = async () => ((await (await get("rosa", "/api/headquarters/people")).json()) as HqPeople).people;

  it("lets the head make an HQ, put someone in it, rename it, leave it empty and close it; a team lead only sees", async () => {
    const data = (await (await get("rosa", "/api/headquarters")).json()) as Headquarters;
    const dispensing = data.channels.find((one) => one.hqs.some((hq) => hq.person === "Joy"));
    expect(dispensing?.canChange).toBe(true);
    const unitId = dispensing?.unitId as number;
    // A team lead sees the HQs but doesn't change them; a seller doesn't either.
    const lara = (await (await get("lara", "/api/headquarters")).json()) as Headquarters;
    expect(lara.channels.every((one) => !one.canChange)).toBe(true);
    expect((await send("lara", "POST", "/api/headquarters", { unitId, name: "Makati" })).status).toBe(403);
    expect((await get("lara", "/api/headquarters/people")).status).toBe(403);
    expect((await send("joy", "POST", "/api/headquarters", { unitId, name: "Makati" })).status).toBe(403);
    // Whom the head can put in one: the people working the team's HQs; not another head's people.
    const kim = (await people()).find((one) => one.name === "Kim");
    expect(kim).toMatchObject({ hq: "Oncology", team: "MD Telesales" });
    expect((await people()).some((one) => one.name === "Mia")).toBe(false);
    const mia = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'mia@2mg.test'`);
    expect((await send("rosa", "POST", "/api/headquarters", { unitId, name: "Makati", personId: mia[0]?.id })).status).toBe(404);

    // Made like the box's other HQs, Kim moved into it: her own HQ is left empty, remembering her.
    const made = await send("rosa", "POST", "/api/headquarters", { unitId, name: "  makati ", personId: kim?.id });
    expect(made.status).toBe(201);
    const { seatId } = (await made.json()) as { seatId: number };
    let all = await hqs();
    const makati = all.find((one) => one.seatId === seatId);
    expect(makati).toMatchObject({ hq: "MAKATI", zoho: "RX | MAKATI", person: "Kim", title: "MedRep" });
    expect(makati?.login).toMatch(/^[a-z]+\d+$/);
    expect(all.find((one) => one.seatId === kim?.seatId)).toMatchObject({ hq: "Oncology", person: null, before: [{ name: "Kim" }] });
    // Kim's screens follow her HQ: its territory is hers now.
    const [kimNow] = await rows<{ area: string }>(
      db,
      sql`select a.name as area from person p join area a on a.id = p.area_id where p.id = ${kim?.id}`,
    );
    expect(kimNow?.area).toBe("RX | MAKATI");
    // One name, one HQ.
    expect((await send("rosa", "POST", "/api/headquarters", { unitId, name: "Makati" })).status).toBe(409);
    expect((await send("rosa", "PATCH", `/api/headquarters/${seatId}`, { name: "cebu" })).status).toBe(409);

    // Renamed: the same HQ, its person and customers with it.
    expect((await send("rosa", "PATCH", `/api/headquarters/${seatId}`, { name: "Makati City" })).status).toBe(200);
    // Closed only when nobody works it.
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/close`)).status).toBe(409);
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/person`, { personId: null })).status).toBe(200);
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/person`, { personId: null })).status).toBe(409);
    all = await hqs();
    expect(all.find((one) => one.seatId === seatId)).toMatchObject({ hq: "MAKATI CITY", person: null });
    // Kim, with no HQ now, is among those the head can put in one: back to her own.
    expect((await people()).find((one) => one.id === kim?.id)).toMatchObject({ seatId: null, hq: null });
    expect((await send("rosa", "POST", `/api/headquarters/${kim?.seatId}/person`, { personId: kim?.id })).status).toBe(200);
    expect((await hqs()).find((one) => one.seatId === kim?.seatId)?.person).toBe("Kim");
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/close`)).status).toBe(200);
    expect((await hqs()).some((one) => one.seatId === seatId)).toBe(false);
    // Making it again opens the same HQ again (Codex's review, 28 Nov): its seat, with its orders,
    // targets and sign-in ID, and its territory, with its customers.
    const again = await send("rosa", "POST", "/api/headquarters", { unitId, name: "Makati City" });
    expect(again.status).toBe(201);
    expect(((await again.json()) as { seatId: number }).seatId).toBe(seatId);
    expect((await hqs()).find((one) => one.seatId === seatId)).toMatchObject({ hq: "MAKATI CITY", login: makati?.login });
    const [areas] = await rows<{ n: number }>(db, sql`select count(*)::int as n from area where name = 'RX | MAKATI CITY'`);
    expect(areas?.n).toBe(1);
    // Closed again, and its sign-in ID given to another HQ meanwhile: it opens with the next free one.
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/close`)).status).toBe(200);
    const pasig = await send("rosa", "POST", "/api/headquarters", { unitId, name: "Pasig" });
    const pasigSeat = ((await pasig.json()) as { seatId: number }).seatId;
    await db.execute(sql`update seat set login = ${makati?.login} where id = ${pasigSeat}`);
    expect((await send("rosa", "POST", "/api/headquarters", { unitId, name: "Makati City" })).status).toBe(201);
    const reopened = (await hqs()).find((one) => one.seatId === seatId);
    expect(reopened?.login).toMatch(/^[a-z]+\d+$/);
    expect(reopened?.login).not.toBe(makati?.login);
  });

  it("keeps an on-site HQ ON SITE whoever works it, or nobody", async () => {
    const data = (await (await get("rosa", "/api/headquarters")).json()) as Headquarters;
    const telesales = data.channels.find((one) => one.hqs.some((hq) => hq.person === "Kim"));
    const unitId = telesales?.unitId as number;
    const kim = (await people()).find((one) => one.name === "Kim");
    const joy = (await people()).find((one) => one.name === "Joy");
    const made = await send("rosa", "POST", "/api/headquarters", { unitId, name: "On site", personId: kim?.id });
    expect(made.status).toBe(201);
    const { seatId } = (await made.json()) as { seatId: number };
    // Two on-site HQs in one channel.
    expect((await send("rosa", "POST", "/api/headquarters", { unitId, name: "ON SITE" })).status).toBe(201);
    // Its territory named after its person, as the old ones are ("B2C | Rachelle Upao").
    await db.execute(sql`update area set name = 'TS | Kim' where id = (select area_id from seat where id = ${seatId})`);
    expect((await hqs()).find((one) => one.seatId === seatId)).toMatchObject({ hq: "ON SITE", person: "Kim" });
    // Joy in Kim's place: still ON SITE; Kim's name leaves it.
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/person`, { personId: joy?.id })).status).toBe(200);
    expect((await hqs()).find((one) => one.seatId === seatId)).toMatchObject({ hq: "ON SITE", person: "Joy" });
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/person`, { personId: null })).status).toBe(200);
    expect((await hqs()).find((one) => one.seatId === seatId)).toMatchObject({ hq: "ON SITE", person: null });
    // Back as they were.
    expect((await send("rosa", "POST", `/api/headquarters/${joy?.seatId}/person`, { personId: joy?.id })).status).toBe(200);
    expect((await send("rosa", "POST", `/api/headquarters/${kim?.seatId}/person`, { personId: kim?.id })).status).toBe(200);
  });
  it("shows an Online desk HQ's cases, not doctors: where they came from and where they stand (28 Nov)", async () => {
    // Kim's HQ worked as an Online desk HQ for this test, as MD Telesales' ON SITE ones are.
    const kim = (await people()).find((one) => one.name === "Kim");
    const joy = (await people()).find((one) => one.name === "Joy");
    const seatId = kim?.seatId as number;
    const [was] = await rows<{ module: string; works: string | null }>(db, sql`select module, works from seat where id = ${seatId}`);
    await db.execute(sql`update seat set module = 'online', works = null where id = ${seatId}`);
    const all = await hqs();
    expect(all.find((one) => one.seatId === seatId)?.online).toBe(true);
    expect(all.find((one) => one.seatId === joy?.seatId)?.online).toBe(false);

    // An order made from one of them.
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, added_by) values ('Hq online patient', 'patient', ${kim?.id}) returning id::int as id`,
    );
    const [order] = await rows<{ id: number; code: string | null }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total)
        values (${patient?.id}, ${kim?.id}, ${kim?.id}, 'pending_approval', 'cod', 50000) returning id::int as id, code`,
    );
    const lead = async (who: number, source: string, more: { order?: number; lost?: boolean; waiting?: boolean; website?: boolean; daysAgo?: number } = {}) =>
      db.execute(
        sql`insert into lead (source, name, created_by, assigned_to, order_id, state, lost_reason, awaiting_reply, case_type, first_contact_at)
          values (${source}, ${`Hq online ${source}`}, ${who}, ${who}, ${more.order ?? null}, ${more.lost ? "lost" : "open"},
            ${more.lost ? "Test" : null}, ${Boolean(more.waiting)}, ${more.website ? "website_order" : "enquiry"},
            now() - make_interval(days => ${more.daysAgo ?? 0}))`,
      );
    await lead(kim?.id as number, "messenger", { waiting: true });
    await lead(kim?.id as number, "messenger", { order: order?.id });
    await lead(kim?.id as number, "website_2mg", { lost: true, website: true });
    // Not the month's, and not Kim's: left out.
    await lead(kim?.id as number, "facebook", { daysAgo: 70 });
    await lead(joy?.id as number, "phone");

    const response = await get("rosa", `/api/headquarters/${seatId}/online`);
    expect(response.status).toBe(200);
    const data = (await response.json()) as HqOnline;
    expect(data).toMatchObject({ cases: 3, ordered: 1, open: 1, lost: 1, waiting: 1 });
    expect(data.sources).toEqual([
      { source: "messenger", label: "Messenger", cases: 2, ordered: 1 },
      { source: "website_2mg", label: "2MG website", cases: 1, ordered: 0 },
    ]);
    expect(data.latest.find((one) => one.stands === "ordered")).toMatchObject({ orderId: order?.id, orderCode: order?.code });
    expect(data.latest.find((one) => one.stands === "lost")).toMatchObject({ websiteOrder: true, label: "2MG website" });
    // On the Home's Orders by person the Online desk HQ has no doctor's way: its order is the Online
    // desk's, by where it came from (28 Nov, PLAN 31).
    const ways = (await (await get("rosa", "/api/team/ways")).json()) as OrderWays;
    const line = ways.people.find((one) => one.seatId === seatId);
    expect(line).toMatchObject({ online: true, orders: 1, referral: { orders: 0 }, dispense: { orders: 0 }, others: { orders: 1 } });
    expect(line?.from).toEqual([{ label: "Messenger", orders: 1, value: 50000 }]);
    expect(ways.others.list.find((one) => one.source === "Online desk")).toMatchObject({ orders: 1 });
    // An Online desk HQ works from the office: no towns (28 Nov, PLAN 32).
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/towns`, { towns: ["Makati"] })).status).toBe(400);
    // Not the sellers', and not another team's HQ.
    expect((await get("joy", `/api/headquarters/${seatId}/online`)).status).toBe(404);
    expect((await get("daniel", `/api/headquarters/${seatId}/online`)).status).toBe(404);

    await db.execute(sql`delete from lead where name like 'Hq online %'`);
    await db.execute(sql`update sales_order set status = 'cancelled' where id = ${order?.id}`);
    await db.execute(sql`update seat set module = ${was?.module}, works = ${was?.works ?? null} where id = ${seatId}`);
  });
  it("lets the head set the towns an HQ covers; a team lead only sees them (28 Nov, PLAN 31)", async () => {
    const joy = (await people()).find((one) => one.name === "Joy");
    const seatId = joy?.seatId as number;
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/towns`, { towns: [" Manila ", "Pasay", "manila", ""] })).status).toBe(200);
    expect((await hqs()).find((one) => one.seatId === seatId)?.towns).toEqual(["Manila", "Pasay"]);
    expect((await send("lara", "POST", `/api/headquarters/${seatId}/towns`, { towns: ["Makati"] })).status).toBe(403);
    expect((await send("rosa", "POST", `/api/headquarters/${seatId}/towns`, { towns: [] })).status).toBe(200);
    expect((await hqs()).find((one) => one.seatId === seatId)?.towns).toEqual([]);
  });
});
