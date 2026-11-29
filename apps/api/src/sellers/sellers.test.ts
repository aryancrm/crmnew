import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Collections, District, Huddle, MyScore, Pulse, SeatOwed, TeamBoard, TeamHuddle, TeamLetters } from "../types";
import { seedHospitalBoxes } from "./seed";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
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
  expect(await seedHospitalBoxes(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "ryan", "daniel", "vanessa", "sarla", "ana", "rey"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("a Hospital CHC's day", () => {
  it("today's pulse: four lights, a seller's only", async () => {
    const response = await get("ryan", "/api/my/pulse");
    expect(response.status).toBe(200);
    const pulse = (await response.json()) as Pulse;
    expect(pulse.tiles.map((tile) => tile.key)).toEqual(["sales", "dso", "reorder", "invoice"]);
    expect(pulse.lastDay < pulse.today).toBe(true);
    expect((await get("daniel", "/api/my/pulse")).status).toBe(403);
  });

  it("collections: each customer's oldest unpaid invoice with its age flag", async () => {
    const mine = (await (await get("ryan", "/api/my/collections")).json()) as Collections;
    expect(mine.scope).toBe("My customers");
    for (const row of mine.rows) expect(row.flag).toBe(row.age >= 90 ? "d90" : row.age >= 75 ? "d75" : row.age >= 60 ? "d60" : "ok");
    expect(mine.buckets.reduce((sum, one) => sum + one.amount, 0)).toBe(mine.total);
    expect((await get("sarla", "/api/my/collections")).status).toBe(403);
    // A lead sees each customer's HQ, then who sold it (Aryan's phase 5, PLAN 266): Ryan's is Pasay
    // (his territory "HOS | Pasay"), never the territory's whole name.
    // A customer of Ryan's territory still owes on an invoice from Zoho's time.
    const [owing] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, area_id, added_by)
        select 'Hq Test Clinic', 'hospital', s.area_id, p.id from seat s join seat_holder h on h.seat_id = s.id and h.ends_on is null
          join person p on p.id = h.person_id where p.email = 'ryan@2mg.test' limit 1
        returning id::int as id`,
    );
    await db.execute(
      sql`insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance)
        values ('invoice', 'z-hq-test', 'INV-HQ-TEST', current_date - 20, current_date - 5, 'overdue', ${owing?.id}, 500000, 500000)`,
    );
    const team = (await (await get("daniel", "/api/my/collections")).json()) as Collections;
    const ryans = team.rows.filter((one) => one.seller === "Ryan");
    expect(ryans.length).toBeGreaterThan(0);
    for (const row of ryans) expect(row.hq).toBe("Pasay");
  });

  it("the 7 PM huddle: prefilled, a blocker when no invoice, and the coach reads it", async () => {
    const before = (await (await get("ryan", "/api/huddle")).json()) as Huddle;
    expect(before.declared).toBeNull();
    const noBlocker = await post("ryan", "/api/huddle", { ...before.actual, invoiced: false, blocker: "" });
    expect(noBlocker.status).toBe(400);
    const ok = await post("ryan", "/api/huddle", { ...before.actual, invoiced: false, blocker: "PO not signed at the hospital", tomorrow: "Pasay General" });
    expect(ok.status).toBe(200);
    const after = (await (await get("ryan", "/api/huddle")).json()) as Huddle;
    expect(after.declared?.blocker).toBe("PO not signed at the hospital");
    expect((await post("daniel", "/api/huddle", { ...before.actual, invoiced: true })).status).toBe(403);
    const team = (await (await get("daniel", "/api/huddle/team")).json()) as TeamHuddle;
    const ryan = team.rows.find((row) => row.name === "Ryan");
    expect(ryan?.declared?.tomorrow).toBe("Pasay General");
    expect(team.declared).toBeGreaterThanOrEqual(1);
    expect((await get("ryan", "/api/huddle/team")).status).toBe(403);
    const [count] = await rows<{ n: number }>(db, sql`select count(*)::int as n from huddle`);
    expect(count?.n).toBe(1);
  });

  it("the coach's district now: each CHC's month, worst first, and who needs the coach", async () => {
    const response = await get("daniel", "/api/team/district");
    expect(response.status).toBe(200);
    const district = (await response.json()) as District;
    expect(district.rows.some((row) => row.name === "Ryan")).toBe(true);
    for (let n = 1; n < district.rows.length; n++)
      expect((district.rows[n - 1] as District["rows"][number]).weight).toBeGreaterThanOrEqual((district.rows[n] as District["rows"][number]).weight);
    const ryan = district.rows.find((row) => row.name === "Ryan");
    expect(ryan?.huddle?.declared).toBe(true);
    expect((await get("ryan", "/api/team/district")).status).toBe(403);
    // Up the line: the head of the division sees the same CHCs with their coach, and the huddle.
    const division = (await (await get("vanessa", "/api/team/district")).json()) as District;
    const seen = division.rows.find((row) => row.name === "Ryan");
    expect(seen?.coach).toBe("Daniel");
    expect(seen?.huddle?.declared).toBe(true);
    const evening = (await (await get("vanessa", "/api/huddle/team")).json()) as TeamHuddle;
    expect(evening.rows.find((row) => row.name === "Ryan")?.declared?.blocker).toBe("PO not signed at the hospital");
  });

  it("each Hospital box gets its own work: anesthesia telesales sell to hospitals, the bidding coachee works tenders", async () => {
    // Anesthesia telesales (TS inside the Hospital Division): the hospital pulse, no care groups,
    // the Hospital CHC card; counted with the division, not as Rx telesales.
    const pulse = (await (await get("ana", "/api/my/pulse")).json()) as Pulse;
    expect(pulse.tiles.map((tile) => tile.key)).toEqual(["sales", "dso", "reorder", "invoice"]);
    expect((await get("ana", "/api/care-groups")).status).toBe(403);
    expect((await get("ana", "/api/huddle")).status).toBe(403);
    const division = (await (await get("vanessa", "/api/team/district")).json()) as District;
    expect(division.rows.map((row) => row.name)).toContain("Ana");
    // The government bidding coachee: no CHC card, no huddle, not counted as a CHC.
    expect(division.rows.map((row) => row.name)).not.toContain("Rey");
    expect((await get("rey", "/api/huddle")).status).toBe(403);
    const rey = (await (await get("rey", "/api/scores")).json()) as MyScore;
    expect(rey.card).toBeNull();
    const evening = (await (await get("vanessa", "/api/huddle/team")).json()) as TeamHuddle;
    expect(evening.rows.map((row) => row.name)).not.toContain("Ana");
    expect(evening.rows.map((row) => row.name)).not.toContain("Rey");
  });
});

describe("a guarantee letter's money and the age boxes on Collections (29 Nov)", () => {
  it("says the agency pays a letter's money, keeps it in the total, and each box lists its own", async () => {
    // The walk: Javed's "Biggest owers" listed a GL patient's ₱216 as his debt, while the patient's
    // own page says he owes nothing (the agency's money, 26 Nov).
    const [ryan] = await rows<{ id: number; area: number }>(
      db,
      sql`select p.id::int as id, s.area_id::int as area from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
        join seat s on s.id = h.seat_id where p.email = 'ryan@2mg.test' limit 1`,
    );
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, area_id, added_by) values ('GL Words Patient', 'patient', ${ryan?.area}, ${ryan?.id}) returning id::int as id`,
    );
    // Delivered, so Finance has checked it (29 Nov: advance pay Finance hasn't checked isn't owed yet).
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, status, payment_terms, total, order_type, source, submitted_at, finance_checked_at)
        values (${patient?.id}, ${ryan?.id}, ${ryan?.id}, 'completed', 'advance', 21559, 'gl', 'PCSO', now(), now()) returning id::int as id`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('INV-GL-WORDS', ${order?.id}, ${patient?.id}, '2mg', 'advance', current_date - 3, current_date - 1, 21559, 'open', ${ryan?.id})`,
    );
    const mine = (await (await get("ryan", "/api/my/collections?all=1")).json()) as Collections;
    const row = mine.rows.find((one) => one.customer === "GL Words Patient");
    expect(row).toMatchObject({ owed: 21559, glOwed: 21559, glAgency: "PCSO" });
    expect(row?.note).toBe("The agency pays: PCSO's guarantee letter");
    // Still the company's to collect: in the total and the boxes.
    expect(mine.buckets.reduce((sum, one) => sum + one.amount, 0)).toBe(mine.total);
    expect(mine.rows.reduce((sum, one) => sum + one.owed, 0)).toBe(mine.total);
    // A customer who owes their own money has no such words.
    for (const other of mine.rows.filter((one) => !one.glOwed)) expect(other.note).toBeNull();

    // Each age box lists the customers it counts; the total and the boxes still count everyone.
    for (const box of mine.buckets) {
      const picked = (await (await get("ryan", `/api/my/collections?all=1&age=${box.key}`)).json()) as Collections;
      expect(picked.age).toBe(box.key);
      expect(picked.rows.every((one) => one.flag === box.key)).toBe(true);
      expect(picked.rows.reduce((sum, one) => sum + one.owed, 0)).toBe(box.amount);
      expect(picked.listed).toBe(mine.rows.filter((one) => one.flag === box.key).length);
      expect(picked.total).toBe(mine.total);
    }
    // A box that isn't one lists everyone.
    expect(((await (await get("ryan", "/api/my/collections?all=1&age=x")).json()) as Collections).rows.length).toBe(mine.rows.length);
  });
});

describe("one owed rule: Collections, the team board, a head's letters card (29 Nov, the full check)", () => {
  it("keeps advance pay Finance hasn't checked out of what is owed, says it apart, and counts it once checked", async () => {
    // The check: Collections counted a paid-in-advance order as owed from Management's approval, the
    // CEO's card only once Finance confirmed the slip (₱3,233 beside ₱276). dues.ts: not owed till then.
    const [ryan] = await rows<{ id: number; seat: number; area: number }>(
      db,
      sql`select p.id::int as id, s.id::int as seat, s.area_id::int as area from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
        join seat s on s.id = h.seat_id where p.email = 'ryan@2mg.test' limit 1`,
    );
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, area_id, added_by) values ('Advance Slip Patient', 'patient', ${ryan?.area}, ${ryan?.id}) returning id::int as id`,
    );
    const mine = async () => (await (await get("ryan", "/api/my/collections?all=1")).json()) as Collections;
    const board = async () => ((await (await get("daniel", "/api/team/board")).json()) as TeamBoard).totals.owed;
    const before = await mine();
    const boardBefore = await board();
    // Management approved it (its invoice is made then): with Finance for the money check.
    const [order] = await rows<{ id: number }>(
      db,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, submitted_at)
        values (${patient?.id}, ${ryan?.id}, ${ryan?.id}, ${ryan?.seat}, 'finance_check', 'advance', 295764, now()) returning id::int as id`,
    );
    await db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
        values ('INV-ADV-SLIP', ${order?.id}, ${patient?.id}, '2mg', 'advance', current_date - 2, current_date - 2, 295764, 'open', ${ryan?.id})`,
    );
    const waiting = await mine();
    expect(waiting.total).toBe(before.total);
    expect(waiting.rows.find((one) => one.customer === "Advance Slip Patient")).toBeUndefined();
    expect(waiting.awaitingCheck).toEqual({
      amount: (before.awaitingCheck?.amount ?? 0) + 295764,
      orders: (before.awaitingCheck?.orders ?? 0) + 1,
    });
    // The board (Whole business, a head's Money tab) says the same: not owed, not late.
    expect(await board()).toBe(boardBefore);

    // Finance checks the money and lets it go: owed now, until it is recorded as paid.
    await db.execute(sql`update sales_order set finance_checked_at = now(), status = 'ready_for_dispatch' where id = ${order?.id}`);
    const checked = await mine();
    expect(checked.total).toBe(before.total + 295764);
    expect(checked.rows.find((one) => one.customer === "Advance Slip Patient")?.owed).toBe(295764);
    expect(checked.awaitingCheck?.amount ?? 0).toBe(before.awaitingCheck?.amount ?? 0);
    expect(await board()).toBe(boardBefore + 295764);
  });

  it("lists the agencies' money alone (?gl=1), the very figure of the head's Guarantee letters card", async () => {
    // The check: "₱216 still due from the agencies" opened all of Collections (₱276, a patient's own
    // ₱60 among them).
    const [ryan] = await rows<{ id: number; seat: number; area: number }>(
      db,
      sql`select p.id::int as id, s.id::int as seat, s.area_id::int as area from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
        join seat s on s.id = h.seat_id where p.email = 'ryan@2mg.test' limit 1`,
    );
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, area_id, added_by) values ('Agency Only Patient', 'patient', ${ryan?.area}, ${ryan?.id}) returning id::int as id`,
    );
    // A delivered letter's order the agency hasn't paid (₱216) and the patient's own order (₱60).
    for (const [type, total, code] of [
      ["gl", 21600, "INV-AGENCY-ONLY"],
      [null, 6000, "INV-OWN-SIXTY"],
    ] as const) {
      const [order] = await rows<{ id: number }>(
        db,
        sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, order_type, source, submitted_at, finance_checked_at, delivered_on)
          values (${patient?.id}, ${ryan?.id}, ${ryan?.id}, ${ryan?.seat}, 'completed', 'days', ${total}, ${type}, ${type ? "PCSO" : null}, now(), now(), current_date)
          returning id::int as id`,
      );
      await db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, status, by_person)
          values (${code}, ${order?.id}, ${patient?.id}, '2mg', 'days', current_date - 1, current_date + 59, ${total}, 'open', ${ryan?.id})`,
      );
    }
    const every = (await (await get("daniel", "/api/my/collections?all=1")).json()) as Collections;
    const letters = (await (await get("daniel", "/api/my/collections?all=1&gl=1")).json()) as Collections;
    expect(letters.gl).toBe(true);
    // Only the patients with a letter's money, each with that part; the total of their parts is the
    // agencies' figure, which the whole list's header says too.
    expect(letters.rows.length).toBeGreaterThan(0);
    expect(letters.rows.every((one) => (one.glOwed ?? 0) > 0)).toBe(true);
    expect(letters.rows.reduce((sum, one) => sum + (one.glOwed ?? 0), 0)).toBe(letters.agency?.amount);
    expect(letters.agency).toEqual(every.agency);
    expect(letters.listed).toBe(letters.rows.length);
    const ours = letters.rows.find((one) => one.customer === "Agency Only Patient");
    expect(ours).toMatchObject({ owed: 27600, glOwed: 21600 });
    expect(ours?.note).toBe("₱216 of it the agency pays: PCSO's guarantee letter");
    // The head's Guarantee letters card says the same figure (team/health.ts).
    const card = (await (await get("daniel", "/api/team/letters")).json()) as TeamLetters;
    expect(card.due).toBe(letters.agency?.amount);
    // A seller's own list the same way, and the whole list still counts everyone.
    const ryans = (await (await get("ryan", "/api/my/collections?all=1&gl=1")).json()) as Collections;
    expect(ryans.rows.map((one) => one.customer)).toContain("Agency Only Patient");
    expect(every.rows.length).toBeGreaterThan(letters.rows.length);
    // A person's page names the agencies' part of what their customers owe (29 Nov, the re-check:
    // Rachelle's "₱25.9K owed by their customers" was all PCSO's letter money): the board's card and
    // its "They owe" list, patient by patient.
    const team = (await (await get("daniel", "/api/team/board")).json()) as TeamBoard;
    const seat = team.seats.find((one) => one.seatId === ryan?.seat);
    expect(seat?.agencyOwed).toBeGreaterThanOrEqual(21600);
    expect(team.totals.agencyOwed).toBe(team.seats.reduce((sum, one) => sum + (one.agencyOwed ?? 0), 0));
    const owing = (await (await get("daniel", `/api/team/seat/${ryan?.seat}/owed`)).json()) as SeatOwed;
    expect(owing.rows.find((one) => one.name === "Agency Only Patient")).toMatchObject({ owed: 27600, agencyOwed: 21600, agency: "PCSO" });
    expect(owing.agencyOwed).toBe(seat?.agencyOwed);
  });
});

// Run last: it adds 301 owing customers to Ryan's territory.
describe("collections counts every customer who owes (28 Nov, PLAN 267)", () => {
  it("lists the 300 oldest, every one when asked, and the total and the boxes always count them all", async () => {
    await db.execute(
      sql`with ryan as (select p.id, s.area_id from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
            join seat s on s.id = h.seat_id where p.email = 'ryan@2mg.test' limit 1),
        made as (insert into customer (name, kind, area_id, added_by)
          select 'Owing Patient ' || n, 'patient', ryan.area_id, ryan.id from ryan, generate_series(1, 301) n returning id)
        insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance)
        select 'invoice', 'z-owing-' || id, 'INV-OWING-' || id, current_date - 3, current_date + 27, 'sent', id, 10000, 10000 from made`,
    );
    const listed = (await (await get("ryan", "/api/my/collections")).json()) as Collections;
    expect(listed.customers).toBeGreaterThan(300);
    expect(listed.rows.length).toBe(300);
    const every = (await (await get("ryan", "/api/my/collections?all=1")).json()) as Collections;
    expect(every.rows.length).toBe(every.customers);
    expect(every.total).toBe(listed.total);
    expect(every.rows.reduce((sum, one) => sum + one.owed, 0)).toBe(listed.total);
    expect(listed.buckets.reduce((sum, one) => sum + one.amount, 0)).toBe(listed.total);
    // The newest are in the total even when the list stops before them.
    expect(listed.buckets.find((one) => one.key === "ok")?.amount).toBeGreaterThanOrEqual(301 * 10000);
  });

  it("says how much is past due: invoices past their due date, every customer's, listed or not", async () => {
    const before = (await (await get("ryan", "/api/my/collections")).json()) as Collections;
    // The 301 invoices above aren't due yet: they are owed, not past due.
    expect(before.total - before.pastDue).toBeGreaterThanOrEqual(301 * 10000);
    // A Zoho invoice of Ryan's territory 5 days past its due date (the HQ test above) is.
    expect(before.pastDue).toBeGreaterThanOrEqual(500000);
    // The newest customer owes on an invoice due yesterday: past the 300 listed, still past due.
    await db.execute(
      sql`with ryan as (select p.id, s.area_id from person p join seat_holder h on h.person_id = p.id and h.ends_on is null
            join seat s on s.id = h.seat_id where p.email = 'ryan@2mg.test' limit 1),
        made as (insert into customer (name, kind, area_id, added_by)
          select 'Late Newest Patient', 'patient', ryan.area_id, ryan.id from ryan returning id)
        insert into book_doc (kind, zoho_id, number, doc_date, due_date, status, customer_id, total, balance)
        select 'invoice', 'z-late-newest', 'INV-LATE-NEWEST', current_date, current_date - 1, 'overdue', id, 7700, 7700 from made`,
    );
    const listed = (await (await get("ryan", "/api/my/collections")).json()) as Collections;
    expect(listed.rows.some((one) => one.customer === "Late Newest Patient")).toBe(false);
    expect(listed.pastDue).toBe(before.pastDue + 7700);
    const every = (await (await get("ryan", "/api/my/collections?all=1")).json()) as Collections;
    expect(every.rows.some((one) => one.customer === "Late Newest Patient")).toBe(true);
    expect(every.pastDue).toBe(listed.pastDue);
  });
});
