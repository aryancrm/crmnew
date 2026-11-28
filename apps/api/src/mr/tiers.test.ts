// An Rx CHC's doctor tier decides how his visits count (Aryan, 29 Nov, decision 10: Tier 1 four a
// month, Tier 2 twice, Tier 3 once, as My doctors says), so one doctor reads the same on My doctors,
// the tour plan by customer, his own page, My score's Field work card and the Visits report. A
// customer on no list keeps the visit class (A four, B twice, C and D once).

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { FieldReport, MyScore, RxDay, VisitPlanPage } from "../types";
import type { ClientPage } from "./words";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const get = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}: ${await response.clone().text()}`).toBe(200);
  return (await response.json()) as T;
};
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
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("an Rx CHC's doctor tiers decide how visits count (29 Nov, decision 10)", () => {
  it("read the same on My doctors, the tour plan, the doctor's page, the Field work card and the Visits report", async () => {
    const [joy] = await rows<{ id: number; area: number }>(
      db,
      sql`select p.id::int as id, s.area_id::int as area from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.ends_on is null join seat s on s.id = h.seat_id
        where p.email = 'joy@2mg.test' order by h.starts_on desc limit 1`,
    );
    const today = todayManila();
    const add = async (name: string, kind: string, visitClass: string | null) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into customer (name, kind, city, area_id, added_by, visit_class) values (${name}, ${kind}, 'Cebu City', ${joy?.area}, ${joy?.id}, ${visitClass})
            returning id::int as id`,
        )
      )[0]?.id as number;
    // Each seen once today (a visit is one a day): the tier, not the class, says if once is enough.
    const one = await add("Dr. Tier One", "doctor", "C"); // class C asks once; Tier 1 asks four
    const three = await add("Dr. Tier Three", "doctor", "A"); // class A asks four; Tier 3 asks once
    const two = await add("Dr. Tier Two", "doctor", null); // not seen yet
    const classed = await add("Dr. Class A", "doctor", "A"); // on no list: class A asks four
    const hospital = await add("Tier Test Hospital", "hospital", "B"); // class B asks twice
    const later = await add("Dr. Listed Later", "doctor", "C");
    // No tier, no class: nobody asked how often to see him, so he is counted nowhere (29 Nov, the
    // full check: the Visits report counted every customer looked after, the card only these).
    const unclassed = await add("Dr. Unclassed", "doctor", null);
    for (const [doctor, tier] of [
      [one, 1],
      [two, 2],
      [three, 3],
    ] as const)
      expect((await post("joy", "/api/rx/doctors", { customerId: doctor, tier })).status).toBe(200);
    await db.execute(sql`insert into field_day (person_id, day, work_type, cities) values (${joy?.id}, ${today}::date, 'hq', '{Cebu City}')
      on conflict (person_id, day) do nothing`);
    for (const customer of [one, three, classed, hospital, later, unclassed])
      await db.execute(
        sql`insert into visit (person_id, customer_id, day, status, checked_in_at, done_at, made_by)
          values (${joy?.id}, ${customer}, ${today}::date, 'done', now(), now(), ${joy?.id})`,
      );

    // My doctors: the tiers' visits.
    const day = await get<RxDay>("joy", "/api/rx/day");
    expect(day.doctors.find((doctor) => doctor.customerId === one)).toMatchObject({ tier: 1, due: 4, visits: 1 });
    expect(day.doctors.find((doctor) => doctor.customerId === three)).toMatchObject({ tier: 3, due: 1, visits: 1 });

    // The tour plan by customer: the listed doctors first, each asked as his tier says.
    const plan = await get<VisitPlanPage>("joy", "/api/field/plan");
    const asked = (id: number) => plan.customers.find((customer) => customer.id === id);
    expect(asked(one)).toMatchObject({ tier: 1, needed: 4, done: 1 });
    expect(asked(two)).toMatchObject({ tier: 2, needed: 2, done: 0 });
    expect(asked(three)).toMatchObject({ tier: 3, needed: 1, done: 1 });
    expect(asked(classed)).toMatchObject({ tier: null, needed: 4, done: 1 });
    expect(asked(hospital)).toMatchObject({ tier: null, needed: 2, done: 1 });
    expect(plan.customers.slice(0, 3).map((customer) => customer.id)).toEqual([one, two, three]);

    // His own page: his tier's visits a month, with what was done this month.
    const page = await get<ClientPage>("joy", `/api/mr/clients/${one}`);
    expect(page.tiers).toEqual([expect.objectContaining({ tier: 1, visits: 4, done: 1, mine: true })]);
    expect((await get<ClientPage>("joy", `/api/mr/clients/${classed}`)).tiers).toEqual([]);

    // My score's Field work card: the three listed doctors by tier and the classed customers on
    // her lists (Class A, the hospital, Listed Later; any the demo classed in her area too).
    const extra = (
      await rows<{ n: number }>(
        db,
        sql`select count(*)::int as n from customer c where c.active and c.kind in ('doctor', 'hospital', 'drugstore', 'distributor')
          and c.area_id = ${joy?.area} and c.visit_class is not null
          and c.id not in (${one}, ${two}, ${three}, ${classed}, ${hospital}, ${later}, ${unclassed})`,
      )
    )[0]?.n as number;
    const score = await get<MyScore>("joy", "/api/scores");
    const kpi = (key: string) => score.field?.kpis.find((k) => k.key === key);
    const counted = 6 + extra;
    // Seen: One, Three, Class A, the hospital, Listed Later. As often as asked: Three (Tier 3, once)
    // and Listed Later (class C, once); One's single visit is short of Tier 1's four.
    expect(kpi("coverage")?.value).toBe(Math.round((5 / counted) * 1000) / 10);
    expect(kpi("frequency")?.value).toBe(Math.round((2 / counted) * 1000) / 10);
    expect(kpi("coverage")?.note).toContain(`the 3 doctors on my list by tier and ${3 + extra} classed customers`);
    // The Rx card's coverage gate counts the same list.
    expect(score.card?.kpis.find((k) => k.key === "ccf")?.note).toContain("of the 3 doctors on my list");

    // The Visits report (the lead's and the head's Field this month, Javed's Field tab) counts by
    // the very rule of the card (29 Nov, the full check: it said Marwin 0 of 10 beside his card's 0
    // of 4): the same customers asked to be seen, the same seen as often as asked.
    const report = await get<FieldReport>("admin", "/api/field/report");
    const row = report.people.find((person) => person.personId === joy?.id);
    expect(row?.customers).toBe(counted);
    expect(row?.seenEnough).toBe(2);
    expect(report.totals.customers).toBe(report.people.reduce((sum, person) => sum + person.customers, 0));
    expect(report.totals.seenEnough).toBe(report.people.reduce((sum, person) => sum + person.seenEnough, 0));
    // The month's days picked on the report's range say the same for her.
    expect(
      (await get<FieldReport>("admin", `/api/field/report?from=${today.slice(0, 7)}-01&to=${today}`)).people.find(
        (person) => person.personId === joy?.id,
      ),
    ).toMatchObject({ customers: counted, seenEnough: 2 });

    // Put on the list in Tier 1, Listed Later's one visit is no longer enough (class C said once).
    const enough = async () =>
      (await get<FieldReport>("admin", "/api/field/report")).people.find((person) => person.personId === joy?.id)?.seenEnough ?? -1;
    const before = await enough();
    expect((await post("joy", "/api/rx/doctors", { customerId: later, tier: 1 })).status).toBe(200);
    expect(await enough()).toBe(before - 1);
    // And the Field work card follows: Listed Later now counts by his tier.
    const after = await get<MyScore>("joy", "/api/scores");
    expect(after.field?.kpis.find((k) => k.key === "frequency")?.value).toBe(Math.round((1 / counted) * 1000) / 10);
  });
});
