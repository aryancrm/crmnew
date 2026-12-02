// My doctors, the list (the doctor master, 29 Nov): one API for its bars, refused to whoever may
// not read /api/rx/day. Each part's count is its list; each doctor's month and 12 months are
// Headquarters' for the same seat; two doctors of one name are two bars, told apart by their PRC.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { MyHqDoctors, RxDay, RxDoctorBar, RxDoctorChip, RxDoctorList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = async <T>(who: string, path: string) => (await app.request(path, { headers: { cookie: cookies[who] as string } })).json() as Promise<T>;
const post = (who: string, path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });

const today = todayManila();
const first = `${today.slice(0, 7)}-01`;
const lastMonth = addDays(first, -10);
let joy: { id: number; seat: number; area: number };
const doctor: Record<"sameA" | "sameB" | "listed" | "far" | "quiet", number> = { sameA: 0, sameB: 0, listed: 0, far: 0, quiet: 0 };

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  [joy] = (await rows<{ id: number; seat: number; area: number }>(
    db,
    sql`select p.id::int as id, h.seat_id::int as seat, s.area_id::int as area from person p
      join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
      where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
  )) as [typeof joy];
  const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
  const add = async (name: string, kind: string, prc: string | null, city: string, mine = true) =>
    (
      await rows<{ id: number }>(
        db,
        sql`insert into customer (name, kind, licence_no, city, area_id, added_by)
          values (${name}, ${kind}, ${prc}, ${city}, ${mine ? joy.area : null}, ${mine ? joy.id : ryan?.id}) returning id::int as id`,
      )
    )[0]?.id as number;
  doctor.sameA = await add("Dr. Same Name", "doctor", "1111111", "Cebu City");
  doctor.sameB = await add("Dr. Same Name", "doctor", "2222222", "Mandaue");
  doctor.listed = await add("Dr. Listed Both", "doctor", "3333333", "Cebu City");
  // Not his, not of his area: on the list only because a patient he sent bought through Joy's HQ.
  doctor.far = await add("Dr. Far Away", "doctor", "4444444", "Davao City", false);
  doctor.quiet = await add("Dr. Gone Quiet", "doctor", "5555555", "Cebu City");
  const p1 = await add("List Patient One", "patient", null, "Cebu City");
  const p2 = await add("List Patient Two", "patient", null, "Cebu City");
  expect((await post("joy", "/api/rx/doctors", { customerId: doctor.listed, tier: 1 })).status).toBe(200);

  const order = async (
    code: string,
    buyer: number,
    named: number | null,
    source: string | null,
    total: number,
    extra: { status?: string; type?: string; terms?: string } = {},
  ) =>
    (
      await rows<{ id: number }>(
        db,
        sql`insert into sales_order (code, customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total, source, doctor_id, order_type, submitted_at)
          values (${code}, ${buyer}, ${joy.id}, ${joy.id}, ${joy.seat}, ${extra.status ?? "completed"}, ${extra.terms ?? "cod"}, ${total}, ${source},
            ${named}, ${extra.type ?? "patient"}, now()) returning id::int as id`,
      )
    )[0]?.id as number;
  const invoice = async (code: string, orderId: number, buyer: number, terms: string, total: number, paid: number) =>
    db.execute(
      sql`insert into invoice (code, order_id, customer_id, invoice_from, terms, issued_on, due_on, total, paid, by_person)
        values (${code}, ${orderId}, ${buyer}, '2mg', ${terms}, ${today}::date, ${addDays(today, 30)}::date, ${total}, ${paid}, ${joy.id})`,
    );
  // Two doctors of one name, each his own clinic's order.
  await order("2MG-DL-A", doctor.sameA, null, "Doctor order", 3500);
  await order("2MG-DL-B", doctor.sameB, null, "Doctor order", 4200);
  // The listed doctor: his clinic bought last month (Zoho's history) and this month, paid in advance
  // and with Finance; one patient sent twice; another with a PCSO letter the agency still owes.
  await db.execute(sql`insert into zoho_seller (name, seat_id) values ('RX | DOCTOR LIST JOY', ${joy.seat})`);
  await db.execute(
    sql`insert into past_order (zoho_id, code, customer_id, ordered_on, status, total, seller, source)
      values ('SO-DL-1', 'SO-DL-1', ${doctor.listed}, ${lastMonth}::date, 'confirmed', 50000, 'RX | DOCTOR LIST JOY', 'Doctor order'),
        ('SO-DL-2', 'SO-DL-2', ${doctor.quiet}, ${lastMonth}::date, 'confirmed', 100000, 'RX | DOCTOR LIST JOY', 'Doctor order')`,
  );
  const advance = await order("2MG-DL-ADV", doctor.listed, null, "Doctor order", 10563, { status: "finance_check", terms: "advance", type: "no_po" });
  await invoice("2MG-SI-DL-ADV", advance, doctor.listed, "advance", 10563, 0);
  const sent1 = await order("2MG-DL-S1", p1, doctor.listed, "Patient order referred by doctor", 6000);
  await invoice("2MG-SI-DL-S1", sent1, p1, "cod", 6000, 1000);
  await order("2MG-DL-S2", p1, doctor.listed, "Patient order referred by doctor", 6000);
  const letter = await order("2MG-DL-GL", p2, doctor.listed, "PCSO", 25870, { type: "gl" });
  await invoice("2MG-SI-DL-GL", letter, p2, "days", 25870, 0);
  await db.execute(
    sql`insert into lead (source, name, road, agency, desk, state, order_id, doctor_id, assigned_to, origin_person_id, created_by)
      values ('referral', 'List Patient Two', 'gl', 'pcso', 'pap', 'open', ${letter}, ${doctor.listed}, ${joy.id}, ${joy.id}, ${joy.id})`,
  );
  // A cancelled order counts for nothing.
  await order("2MG-DL-X", p2, doctor.listed, "Patient order referred by doctor", 99900, { status: "cancelled" });
  // The doctor from elsewhere: a patient he sent bought through Joy's HQ.
  await order("2MG-DL-FAR", p2, doctor.far, "Patient order referred by doctor", 7700);
});

const bar = (list: RxDoctorList, id: number) => list.doctors.find((one) => one.customerId === id) as RxDoctorBar;

describe("My doctors' list (the doctor master, 29 Nov)", () => {
  it("is the prescription business's own, as /api/rx/day", async () => {
    expect((await app.request("/api/rx/doctors/list", { headers: { cookie: cookies.ryan as string } })).status).toBe(403);
    expect((await app.request("/api/rx/doctors/list", { headers: { cookie: cookies.joy as string } })).status).toBe(200);
  });

  it("holds every doctor of his day and those bought through his HQ, each part's count its list", async () => {
    const list = await get<RxDoctorList>("joy", "/api/rx/doctors/list");
    const day = await get<RxDay>("joy", "/api/rx/day");
    // His day's doctors all have a bar, and the doctor from elsewhere joins them.
    for (const one of day.doctors) expect(list.doctors.some((bar) => bar.customerId === one.customerId)).toBe(true);
    expect(day.doctors.some((one) => one.customerId === doctor.far)).toBe(false);
    expect(bar(list, doctor.far)).toMatchObject({ perMonth: null, month: { referral: { value: 7700, orders: 1, patients: 1 } } });
    // Each count is the bars it names, and the parts mean what they say.
    for (const chip of Object.keys(list.counts) as RxDoctorChip[])
      expect(list.counts[chip]).toBe(list.doctors.filter((one) => one.in.includes(chip)).length);
    expect(list.counts.all).toBe(list.doctors.length);
    expect(list.counts.notListed).toBe(list.doctors.filter((one) => one.perMonth === null).length);
    expect(list.counts.toSee).toBe(list.doctors.filter((one) => one.perMonth !== null && one.visits < one.perMonth).length);
    expect(list.counts.refillDue).toBe(day.doctors.filter((one) => one.light === "red").length);
    // Buying dropped is To chase's list.
    expect(list.doctors.filter((one) => one.in.includes("dropped")).map((one) => one.key).sort()).toEqual((day.chase ?? []).map((one) => one.key).sort());
    expect(bar(list, doctor.quiet)).toMatchObject({ dropped: { value: 100000, orders: 1 }, buys: { now: "none", before: "dispense", last: "dispense" } });
    // The listed doctor: 4 a month, behind; both ways, a shift from last month's dispense.
    const listed = bar(list, doctor.listed);
    expect(listed).toMatchObject({ tier: 1, perMonth: 4, visits: 0, ways: "both", buys: { now: "both", before: "dispense" }, pap: 1, isNew: false });
    expect(listed.in).toEqual(expect.arrayContaining(["all", "toSee", "notPaid"]));
    expect(list.summary.visits).toMatchObject({ four: 1, due: 4, done: 0 });
    // The ways: the 12 months' counts are the bars'.
    for (const way of ["dispense", "referral", "both"] as const) expect(list.ways[way]).toBe(list.doctors.filter((one) => one.ways === way).length);
  });

  it("says each doctor's month and 12 months as Headquarters does for the same seat", async () => {
    const list = await get<RxDoctorList>("joy", "/api/rx/doctors/list");
    const hq = await get<MyHqDoctors>("joy", "/api/headquarters/mine/doctors");
    expect(hq.referral.length + hq.dispense.length).toBeGreaterThan(0);
    for (const way of ["referral", "dispense"] as const)
      for (const one of hq[way]) {
        const mine = list.doctors.find((bar) => bar.key === one.key) as RxDoctorBar;
        expect(mine.month[way].value).toBe(one.month.value);
        expect(mine.month[way].orders).toBe(one.month.orders);
      }
    for (const mine of list.doctors) {
      const ways = [hq.referral.find((one) => one.key === mine.key), hq.dispense.find((one) => one.key === mine.key)];
      expect(mine.year).toBe(ways.reduce((sum, one) => sum + (one?.value ?? 0), 0));
      // What is still owed: not paid yet and with Finance together are Headquarters' pending.
      expect(mine.notPaid + mine.withFinance).toBe(ways.reduce((sum, one) => sum + (one?.pending ?? 0), 0));
    }
    // The summary adds the bars up, as the Prescriptions part's lists do.
    const add = (way: "referral" | "dispense") => hq[way].reduce((sum, one) => sum + one.month.value, 0);
    expect(list.summary.dispense.value).toBe(add("dispense"));
    expect(list.summary.referral.value).toBe(add("referral"));
    // The listed doctor: his clinic's order this month (with Finance, not "not paid"), his two
    // patients' three orders (one patient twice), the agency's ₱258.70 by letter and still owed.
    const listed = bar(list, doctor.listed);
    expect(listed.month).toEqual({ dispense: { value: 10563, orders: 1 }, referral: { value: 37870, orders: 3, patients: 2 } });
    expect(listed).toMatchObject({ withFinance: 10563, notPaid: 5000 + 25870, agencies: 25870, year: 50000 + 10563 + 37870 });
    expect(list.summary.referral.byLetter).toBe(25870);
    expect(listed.months.at(-1)).toEqual({ month: today.slice(0, 7), dispense: 10563, referral: 37870 });
    expect(listed.months.at(-2)).toEqual({ month: lastMonth.slice(0, 7), dispense: 50000, referral: 0 });
  });

  it("keeps two doctors of one name apart, by their PRC", async () => {
    const list = await get<RxDoctorList>("joy", "/api/rx/doctors/list");
    const same = list.doctors.filter((one) => one.name === "Dr. Same Name");
    expect(same.map((one) => [one.prc, one.city, one.month.dispense.value]).sort()).toEqual([
      ["1111111", "Cebu City", 3500],
      ["2222222", "Mandaue", 4200],
    ]);
    expect(new Set(same.map((one) => one.key)).size).toBe(2);
    // Each is New (his first order with us this month), on his own bar.
    expect(same.every((one) => one.isNew && one.ways === "dispense" && one.buys.now === "dispense")).toBe(true);
  });
});
