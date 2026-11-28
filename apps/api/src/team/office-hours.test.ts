// How long orders have waited, on the team pages, counts as Speed counts (Aryan, 29 Nov: "as Speed
// does", one rule on both): a desk's time in working hours (Mon–Sat 7 AM–4 PM, holidays out, the
// hours that mark an order late), the road's on the clock. The Home's "Time at each desk" equals
// Speed's average for the same orders, and its "oldest" equals Speed's oldest waiting.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoTeam } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { Me, SpeedReport, TeamBoard } from "../types";
import { took } from "./service";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, number> = {};
let joySeat = 0;

const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

/** An order from Joy's seat, with the steps it passed (Manila times). */
const orderWith = async (status: string, since: string, steps: [string, string, string][]) => {
  const [customer] = await rows<{ id: number }>(
    db,
    sql`insert into customer (name, kind, city, added_by) values (${`Office Hours ${status} ${since}`}, 'doctor', 'Cebu City', ${people.joy}) returning id::int as id`,
  );
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into sales_order (customer_id, medrep_id, raised_by, seat_id, status, payment_terms, total)
      values (${customer?.id}, ${people.joy}, ${people.joy}, ${joySeat}, ${status}, 'cod', 100000) returning id::int as id`,
  );
  const id = made?.id as number;
  await db.execute(sql`update sales_order set status_since = ${since}::timestamptz where id = ${id}`);
  for (const [step, entered, left] of steps)
    await db.execute(sql`insert into order_step (order_id, status, entered_at, left_at) values (${id}, ${step}, ${entered}::timestamptz, ${left}::timestamptz)`);
  return id;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "joy"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me.id;
  }
  const [seat] = await rows<{ id: number }>(db, sql`select seat_id::int as id from seat_holder where person_id = ${people.joy} and kind = 'holder' and ends_on is null limit 1`);
  joySeat = seat?.id as number;
});

describe("the team pages' order clocks are Speed's", () => {
  it("counts Time at each desk in working hours, each order once, as Speed", async () => {
    // A June week with no holiday: at Management from Friday 3 PM to Monday 8 AM (an hour on Friday,
    // Saturday's nine, an hour on Monday: 660 working minutes; 3,900 on the clock), sent back and
    // approved again on Tuesday (one more working hour: the order's time there is 720); on the road
    // a whole day (the road runs on the clock: 1,440).
    await orderWith("completed", "2026-06-10T10:00:00+08:00", [
      ["pending_approval", "2026-06-05T15:00:00+08:00", "2026-06-08T08:00:00+08:00"],
      ["pending_approval", "2026-06-09T09:00:00+08:00", "2026-06-09T10:00:00+08:00"],
      ["shipped", "2026-06-08T10:00:00+08:00", "2026-06-09T10:00:00+08:00"],
    ]);
    // Another order: an hour and a half at Management on a Wednesday morning.
    await orderWith("completed", "2026-06-10T12:00:00+08:00", [["pending_approval", "2026-06-10T08:00:00+08:00", "2026-06-10T09:30:00+08:00"]]);

    const june = "from=2026-06-01&to=2026-06-30";
    const board = await read<TeamBoard>("rosa", `/api/team/board?${june}`);
    expect(board.seats.some((seat) => seat.seatId === joySeat)).toBe(true);
    const step = (name: string) => board.stepTimes.find((one) => one.step === name);
    // Management: (720 + 90) / 2 orders; the road a day on the clock.
    expect(step("management")).toEqual({ step: "management", minutes: 405, orders: 2 });
    expect(step("road")).toEqual({ step: "road", minutes: 1440, orders: 1 });
    // The same as Speed's, for the same orders.
    const speed = await read<SpeedReport>("rosa", `/api/speed?${june}`);
    for (const name of ["management", "road"]) {
      const theirs = speed.steps.find((one) => one.step === name);
      expect(theirs?.orders).toBe(step(name)?.orders);
      expect(theirs?.avgMinutes).toBeCloseTo(step(name)?.minutes ?? -1, 6);
    }
  });

  it("says the oldest open order's wait as Speed does, at the seat and on the Home", async () => {
    // Waiting at Management since a Friday afternoon in June: months of working hours, far fewer
    // than the clock's.
    const since = "2026-06-12T15:00:00+08:00";
    await orderWith("pending_approval", since, []);
    const board = await read<TeamBoard>("rosa", "/api/team/board");
    const seat = board.seats.find((one) => one.seatId === joySeat);
    const clock = (Date.now() - Date.parse(since)) / 60_000;
    expect(seat?.oldest?.status).toBe("pending_approval");
    expect(seat?.oldest?.minutes).toBeGreaterThan(0);
    expect(seat?.oldest?.minutes).toBeLessThan(clock / 2);
    // The team's oldest open order is that one, in the same minutes.
    expect(board.oldestOpen?.since).toBe(seat?.oldest?.since);
    expect(Math.abs((board.oldestOpen?.minutes ?? 0) - (seat?.oldest?.minutes ?? 0))).toBeLessThanOrEqual(1);
    // Speed's oldest waiting at Management is the same wait.
    const speed = await read<SpeedReport>("rosa", "/api/speed");
    const management = speed.waitingNow.find((one) => one.step === "management");
    expect(Math.abs((management?.oldestMinutes ?? 0) - (board.oldestOpen?.minutes ?? 0))).toBeLessThanOrEqual(1);
    // It is late at Management: the late list says how long in office hours, Speed's way.
    const late = board.needs.find((need) => need.kind === "late" && need.seatId === joySeat && need.since === seat?.oldest?.since);
    expect(late?.minutes).toBeGreaterThan(0);
    expect(late?.why).toBe(`At Management for ${took(late?.minutes ?? 0)} in office hours`);
  });

  it("words minutes as Speed's page does", () => {
    expect(took(0.4)).toBe("<1m");
    expect(took(45)).toBe("45m");
    expect(took(200)).toBe("3h 20m");
    expect(took(180)).toBe("3h");
    expect(took(52 * 60)).toBe("2d 4h");
  });
});
