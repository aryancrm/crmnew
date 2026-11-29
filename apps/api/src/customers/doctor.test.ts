// A doctor's master (29 Nov, the doctor master Aryan saw): his page's figures are Headquarters'
// for the same HQs (My prescriptions' rows for an Rx CHC: this month's dispense and referral, what
// is not paid yet), each order once in one list whose way switch adds up, his buying by month and
// how he buys now from the same rows, the guarantee-letter cases naming him, and, for the field,
// his visits a month on the Rx CHC's own list and the samples given him. What he bought and the
// patients he sent stay apart (decision 8); a cancelled order and a name typed on a Zoho order are
// in no figure.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { CustomerDoctor, CustomerPage, MyHqDoctors } from "../types";
import { linesWords } from "./doctor";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const masterOf = async (who: string, id: number) => (await get<CustomerPage>(who, `/api/customers/${id}/page`)).doctor as CustomerDoctor;

type Rep = { id: number; seat: number; area: number };
const repOf = async (email: string) =>
  (
    await rows<Rep>(
      db,
      sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = ${email} order by h.starts_on desc limit 1`,
    )
  )[0] as Rep;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "admin", "fiona"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("an order's lines in a few words", () => {
  it("says each medicine once, the free pieces after it", () => {
    expect(
      linesWords([
        { name: "AnnaGet 1mg", qty: 1, free: false },
        { name: "AnnaGet 1mg", qty: 1, free: true },
        { name: "AmloGet 10 mg", qty: 30, free: true },
      ]),
    ).toBe("AnnaGet 1mg ×1 +1 free, AmloGet 10 mg ×30 free");
    expect(linesWords([])).toBeNull();
  });
});

describe("a doctor's master (29 Nov)", () => {
  it("counts his clinic's and his patients' orders as Headquarters does, each once, the way switch adding up", async () => {
    const joy = await repOf("joy@2mg.test");
    const mia = await repOf("mia@2mg.test");
    const today = todayManila();
    const first = `${today.slice(0, 7)}-01`;
    const lastMonth = addDays(first, -10);
    const add = async (name: string, kind: string) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by, licence_no) values (${name}, ${kind}, 'Cebu City', ${joy.area}, ${joy.id},
            ${kind === "doctor" ? "7654321" : null}) returning id::int as id`,
        )
      )[0]?.id as number;
    const doctor = await add("Dr. Master Test", "doctor");
    const one = await add("Master Patient One", "patient");
    const two = await add("Master Patient Two", "patient");
    const order = async (
      code: string,
      buyer: number,
      source: string,
      total: number,
      extra: { status?: string; type?: string; doctor?: number | null; at?: string; terms?: string; rep?: Rep } = {},
    ) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
            values (${code}, ${buyer}, ${(extra.rep ?? joy).id}, ${(extra.rep ?? joy).id}, ${(extra.rep ?? joy).seat}, ${extra.status ?? "pending_approval"},
              ${extra.terms ?? "cod"}, ${total}, ${source}, ${extra.doctor === undefined ? doctor : extra.doctor}, ${extra.type ?? "patient"},
              ${extra.at ?? sql`now()`}::timestamptz)
            returning id::int as id`,
        )
      )[0]?.id as number;
    const invoice = async (code: string, orderId: number, buyer: number, total: number, paid: number, terms = "cod") =>
      db.execute(
        sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, status, by_person)
          values (${code}, ${orderId}, ${buyer}, '2mg', ${terms}, ${today}::date, ${addDays(today, 60)}::date, ${total}, ${paid},
            ${paid >= total ? "paid" : "open"}, ${joy.id})`,
      );
    // His clinic: bought this month naming himself (one order, never two), and paid; paid in advance
    // and with Finance; and last month's.
    const own = await order("2MG-DM-OWN", doctor, "Doctor order", 50000, { status: "completed", type: "no_po" });
    await invoice("2MG-SI-DM-OWN", own, doctor, 50000, 50000);
    const advance = await order("2MG-DM-ADV", doctor, "Doctor order", 10563, { status: "finance_check", type: "no_po", doctor: null, terms: "advance" });
    await invoice("2MG-SI-DM-ADV", advance, doctor, 10563, 0, "advance");
    await order("2MG-DM-OCT", doctor, "Doctor order", 20000, { status: "completed", type: "no_po", doctor: null, at: `${lastMonth}T10:00:00+08:00` });
    // The patients he sent: one waiting for approval, one with a guarantee letter the agency owes
    // on (its case names him), one delivered and not paid yet.
    await order("2MG-DM-REF", one, "Patient order referred by doctor", 7500);
    const letter = await order("2MG-DM-GL", two, "DSWD", 21559, { status: "ready_for_invoice", type: "gl" });
    await invoice("2MG-SI-DM-GL", letter, two, 21559, 559);
    const unpaid = await order("2MG-DM-COD", one, "Patient order referred by doctor", 3000, { status: "completed" });
    await invoice("2MG-SI-DM-COD", unpaid, one, 3000, 0);
    // His guarantee-letter cases, counted as My doctors' list counts them: this one (its order on
    // Joy's HQ) and one with no order yet; not one closed as lost, nor one from 13 months ago.
    const letterCase = (patient: string, extra: { order?: number; state?: string; at?: string } = {}) =>
      db.execute(
        sql`insert into lead (source, name, patient_name, customer_id, road, agency, desk, doctor_id, order_id, origin_person_id, gl_applied_on,
            state, lost_reason, created_by, created_at)
          values ('referral', ${patient}, ${patient}, ${patient === "Master Patient Two" ? two : null}, 'gl', 'dswd', 'pap', ${doctor},
            ${extra.order ?? null}, ${joy.id}, ${today}::date, ${extra.state ?? "open"}, ${extra.state === "lost" ? "Test: no letter came" : null},
            ${joy.id}, ${extra.at ?? sql`now()`}::timestamptz)`,
      );
    await letterCase("Master Patient Two", { order: letter });
    await letterCase("Master Letter Waiting");
    await letterCase("Master Letter Lost", { state: "lost" });
    await letterCase("Master Letter Old", { at: `${addDays(today, -400)}T10:00:00+08:00` });
    // His clinic's order of another Source: in the list (its own switch), in no figure.
    const walkIn = await order("2MG-DM-WALKIN", doctor, "Walk-in", 1000, { status: "completed", type: "no_po", doctor: null });
    await invoice("2MG-SI-DM-WALKIN", walkIn, doctor, 1000, 0);
    // In no figure: a cancelled referral (listed apart), one 13 months ago (said apart), a Zoho order
    // whose typed doctor is his name.
    await order("2MG-DM-CANCELLED", one, "Patient order referred by doctor", 9900, { status: "cancelled" });
    await order("2MG-DM-OLD", one, "Patient order referred by doctor", 4000, { status: "completed", at: `${addDays(today, -400)}T10:00:00+08:00` });
    await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | MASTER TEST', ${joy.seat})`);
    await db.execute(
      sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source, doctor)
        values ('SO-DM-Z', 'SO-DM-Z', ${two}, ${today}::date, 'confirmed', 80000, 'RX | MASTER TEST', 'Patient order referred by doctor', 'Dr. Master Test')`,
    );

    const master = await masterOf("joy", doctor);
    // This month's figures are My prescriptions' (Headquarters' rows for her HQ), by his record.
    const mine = await get<MyHqDoctors>("joy", "/api/headquarters/mine/doctors");
    const dispense = mine.dispense.find((row) => row.key === `cus:${doctor}`);
    const referral = mine.referral.find((row) => row.key === `cus:${doctor}`);
    expect(master.thisMonth.dispense).toEqual({ orders: dispense?.month.orders, value: dispense?.month.value });
    expect(master.thisMonth.dispense).toEqual({ orders: 2, value: 60563 });
    expect(master.thisMonth.referral).toEqual({ orders: referral?.month.orders, value: referral?.month.value, patients: 2 });
    expect(master.thisMonth.referral).toMatchObject({ orders: 3, value: 32059 });
    // Not paid yet is theirs too, what is with Finance said apart.
    expect(master.money.notPaid + master.money.withFinance).toBe((dispense?.pending ?? 0) + (referral?.pending ?? 0));
    expect(master.money).toEqual({ notPaid: 24000, agencies: 21000, letters: 1, patients: 3000, clinic: 0, withFinance: 10563 });

    // Each order once (his own order naming himself too), the switch's counts the lists'.
    const codes = master.orders.map((row) => row.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter((code) => code === "2MG-DM-OWN")).toHaveLength(1);
    expect(codes).not.toContain("2MG-DM-CANCELLED");
    expect(codes).not.toContain("2MG-DM-OLD");
    expect(codes).not.toContain("SO-DM-Z");
    const by = (way: string) => master.orders.filter((row) => row.way === way).length;
    expect([by("dispense"), by("referral"), by("other")]).toEqual([3, 3, 1]);
    expect(by("dispense") + by("referral") + by("other")).toBe(master.orders.length);
    expect(master.orders.find((row) => row.code === "2MG-DM-WALKIN")).toMatchObject({ way: "other", source: "Walk-in", pending: 1000 });
    expect(by("dispense")).toBe(master.year.dispense.orders);
    expect(by("referral")).toBe(master.year.referral.orders);
    expect(master.orders.find((row) => row.code === "2MG-DM-ADV")).toMatchObject({ withFinance: true, pending: 10563, step: "With Finance" });
    expect(master.orders.find((row) => row.code === "2MG-DM-GL")).toMatchObject({ letter: true, agency: "DSWD", pending: 21000, patient: "Master Patient Two" });
    expect(master.orders.find((row) => row.code === "2MG-DM-REF")).toMatchObject({ invoiced: false, patientId: one });
    // The cancelled one apart, the old one said apart.
    expect(master.cancelled.map((row) => [row.code, row.way, row.patient])).toEqual([["2MG-DM-CANCELLED", "referral", "Master Patient One"]]);
    expect(master.older).toEqual({ orders: 1, value: 4000 });

    // His buying by month: this month's row is the boxes' figures, last month's his clinic's alone;
    // he bought one way last month and both this month.
    expect(master.months).toHaveLength(12);
    expect(master.months.at(-1)).toMatchObject({ dispense: 60563, referral: 32059, dispenseOrders: 2, referralOrders: 3 });
    expect(master.months.at(-2)).toMatchObject({ dispense: 20000, referral: 0 });
    expect(master.buys).toEqual({ now: "both", before: "dispense" });
    // His first order with us is the one 13 months ago: not new.
    expect(master.firstOn).toBe(addDays(today, -400));
    expect(master.isNew).toBe(false);
    // The 12 months: the chart's rows added up.
    expect(master.year.dispense.value + master.year.referral.value).toBe(
      master.months.reduce((sum, row) => sum + row.dispense + row.referral, 0),
    );

    // The guarantee-letter cases naming him, as My doctors counts his PAP patients, with what the
    // agency owes.
    expect(master.pap.map((one) => [one.patient, one.orderId, one.owed])).toEqual([
      ["Master Letter Waiting", null, 0],
      ["Master Patient Two", letter, 21000],
    ]);
    expect(master.pap[1]).toMatchObject({ patientId: two, agency: "DSWD", opens: true });

    // The typed name stays its own row on My prescriptions, never his.
    expect(mine.referral.find((row) => row.key === "dr. master test")).toMatchObject({ customerId: null, value: 80000 });

    // A patient he sent through another MedRep's HQ: in none of Joy's figures (she reads her own HQ),
    // on the Admin's page with its own HQ.
    // A letter case whose order is on Mia's HQ counts there, not on Joy's.
    const viaMia = await order("2MG-DM-MIA", one, "Patient order referred by doctor", 3300, { rep: mia });
    await letterCase("Master Mia Patient", { order: viaMia });
    const again = await masterOf("joy", doctor);
    expect(again.year).toEqual(master.year);
    expect(again.pap).toHaveLength(2);
    const whole = await masterOf("admin", doctor);
    expect(whole.year.referral).toMatchObject({ orders: 4, value: 35359 });
    expect(whole.pap).toHaveLength(3);
    expect(whole.hqs.map((row) => [row.seatId, row.value])).toEqual([
      [joy.seat, master.orders.reduce((sum, row) => sum + row.value, 0)],
      [mia.seat, 3300],
    ]);

    // A patient's page has no such part; a doctor new this month says so.
    expect((await get<CustomerPage>("joy", `/api/customers/${one}/page`)).doctor).toBeNull();
    const fresh = await add("Dr. Master New", "doctor");
    await order("2MG-DM-NEW", fresh, "Doctor order", 3510, { type: "no_po", doctor: null });
    expect(await masterOf("joy", fresh)).toMatchObject({ isNew: true, buys: { now: "dispense", before: "none" } });
  });

  it("gives an Rx CHC his visits a month on her own list, the month's visits and the samples given him; the office no field", async () => {
    const joy = await repOf("joy@2mg.test");
    const mia = await repOf("mia@2mg.test");
    const today = todayManila();
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, area_id, added_by) values ('Dr. Visits Test', 'doctor', 'Cebu City', ${joy.area}, ${joy.id})
        returning id::int as id`,
    );
    const id = doctor?.id as number;
    expect((await masterOf("joy", id)).visits).toMatchObject({ canSet: true, lists: [], month: [], next: null, last: null });
    expect((await post("joy", "/api/rx/doctors", { customerId: id, tier: 2 })).status).toBe(200);
    const visit = async (rep: Rep, day: string, status: "done" | "planned") =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into visit (person_id, seat_id, customer_id, day, status, checked_in_at, done_at, made_by, meeting, outcome, objectives, feedback)
            values (${rep.id}, ${rep.seat}, ${id}, ${day}::date, ${status},
              ${status === "done" ? sql`now()` : null}, ${status === "done" ? sql`now()` : null}, ${rep.id},
              ${status === "done" ? "met" : null}, ${status === "done" ? "follow_up" : null}, ${status === "done" ? sql`array['promotion']` : sql`'{}'::text[]`},
              ${status === "done" ? "with Honey, follow-up" : null})
            returning id::int as id`,
        )
      )[0]?.id as number;
    const mine = await visit(joy, today, "done");
    await visit(mia, today, "done");
    await visit(joy, addDays(today, 2), "planned");
    const [medicine] = await rows<{ id: number }>(
      db,
      sql`insert into medicine (name, strength, sku, rx) values ('Master Test Pill', '5 mg', 'DM-TEST-1', false) returning id::int as id`,
    );
    await db.execute(
      sql`insert into sample_move (person_id, kind, medicine_id, qty, what, visit_id, customer_id, by_person)
        values (${joy.id}, 'samples', ${medicine?.id}, -2, 'given', ${mine}, ${id}, ${joy.id})`,
    );

    const visits = (await masterOf("joy", id)).visits;
    expect(visits?.lists).toEqual([expect.objectContaining({ seatId: joy.seat, tier: 2, visits: 2, personId: joy.id, done: 1, mine: true })]);
    expect(visits?.month.map((one) => one.personId).sort()).toEqual([joy.id, mia.id].sort());
    expect(visits?.next).toMatchObject({ day: addDays(today, 2), personId: joy.id });
    expect(visits?.last).toBe(today);
    expect(visits?.rows[0]).toMatchObject({ status: "planned", personId: joy.id });
    expect(visits?.rows.find((row) => row.id === mine)).toMatchObject({ meeting: "met", outcome: "follow_up", objectives: ["promotion"], note: "with Honey, follow-up" });
    expect(visits?.samples).toEqual([expect.objectContaining({ kind: "samples", qty: 2, visitId: mine })]);

    // Finance reads his orders and money, not the field's visits.
    expect((await masterOf("fiona", id)).visits).toBeNull();
  });
});
