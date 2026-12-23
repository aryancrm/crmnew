import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { PointsAccountDetail, PointsList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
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
  for (const name of ["admin", "sarla", "ryan", "jane", "naresh"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("adding points by a customer's mobile number (Aryan, 19 Nov)", () => {
  it("opens the number's points account and adds the points typed; only the Online desk (PLAN 35)", async () => {
    // The Admin no longer adds points as itself: it acts through the desk's account.
    expect((await post("admin", "/api/points/add", { phone: "0917 555 0101", points: 500 })).status).toBe(403);
    expect((await post("ryan", "/api/points/add", { phone: "0917 555 0101", points: 500 })).status).toBe(403);
    expect((await post("sarla", "/api/points/add", { phone: "0917 555 0101", points: 500 })).status).toBe(403);
    expect((await post("jane", "/api/points/add", { phone: "0917 555 0101", points: 0 })).status).toBe(400);
    expect((await post("jane", "/api/points/add", { phone: "", points: 5 })).status).toBe(400);
    // A reason is always asked (the audit of 22 Dec 2026).
    const bare = await post("jane", "/api/points/add", { phone: "0917 555 0101", points: 500, name: "Nena Cruz" });
    expect(bare.status).toBe(400);
    expect(((await bare.json()) as { error: { field: string } }).error.field).toBe("reason");
    const first = await post("jane", "/api/points/add", { phone: "0917 555 0101", points: 500, name: "Nena Cruz", reason: "Welcome gift" });
    expect(first.status).toBe(200);
    const made = (await first.json()) as { id: number; balance: number };
    expect(made.balance).toBe(500);
    // The same number again: the same account, more points.
    const again = (await (await post("jane", "/api/points/add", { phone: "+63 917 555 0101", points: 100, reason: "Birthday" })).json()) as {
      id: number;
      balance: number;
    };
    expect(again).toEqual({ id: made.id, balance: 600, waiting: false });
    const detail = (await (
      await app.request(`/api/points/${made.id}`, { headers: { cookie: cookies.jane as string } })
    ).json()) as PointsAccountDetail;
    expect(detail.account.name).toBe("Nena Cruz");
  });

  it("adds up to 5,000 points a day by hand; more waits for the CEO's yes (Aryan, 22 Dec 2026)", async () => {
    const get = async <T>(who: string, path: string) =>
      (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
    const add = async (points: number, reason = "Goodwill") =>
      (await (await post("jane", "/api/points/add", { phone: "0917 555 0202", points, name: "Lita Ramos", reason })).json()) as {
        id: number;
        balance: number;
        waiting: boolean;
      };
    // 600 were added above today: 4,400 more is the day's 5,000.
    const within = await add(4_400);
    expect(within).toMatchObject({ balance: 4_400, waiting: false });
    // One more point is past the day: nothing is added, it waits.
    const past = await add(1, "One more");
    expect(past).toMatchObject({ id: within.id, balance: 4_400, waiting: true });
    // A large add waits whatever the day's count, and so does a large one on the account's page.
    const large = await add(1_000_000, "Big gift");
    expect(large).toMatchObject({ balance: 4_400, waiting: true });
    const byPage = await post("jane", `/api/points/${within.id}/adjust`, { points: 6_000, reason: "Page gift" });
    expect(await byPage.json()).toEqual({ ok: true, waiting: true });
    // Taking points off needs nobody's yes.
    expect(await (await post("jane", `/api/points/${within.id}/adjust`, { points: -400, reason: "Typed too many" })).json()).toEqual({ ok: true, waiting: false });

    const list = await get<PointsList>("naresh", "/api/points");
    expect(list.can.decide).toBe(true);
    expect(list.handLimit).toBe(5_000);
    expect(list.waiting.map((row) => [row.points, row.reason, row.askedBy])).toEqual([
      [1, "One more", "Jane"],
      [1_000_000, "Big gift", "Jane"],
      [6_000, "Page gift", "Jane"],
    ]);
    expect((await get<PointsList>("jane", "/api/points")).can.decide).toBe(false);
    const [one, big, page] = list.waiting.map((row) => row.id);
    // The CEO was told; nobody else decides.
    const [told] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification where kind = 'points' and key = ${`points-request:${big}`}`);
    expect(told?.n).toBeGreaterThan(0);
    for (const who of ["jane", "sarla", "admin"])
      expect((await post(who, `/api/points/requests/${big}/decide`, { approve: true })).status, who).toBe(403);
    // No without why is refused; no with why adds nothing.
    expect((await post("naresh", `/api/points/requests/${big}/decide`, { approve: false })).status).toBe(400);
    expect((await post("naresh", `/api/points/requests/${big}/decide`, { approve: false, note: "Too many" })).status).toBe(200);
    expect((await post("naresh", `/api/points/requests/${big}/decide`, { approve: true })).status).toBe(409);
    // Yes adds them once, with who asked and who approved.
    expect((await post("naresh", `/api/points/requests/${page}/decide`, { approve: true })).status).toBe(200);
    expect((await post("naresh", `/api/points/requests/${page}/decide`, { approve: true })).status).toBe(409);
    const detail = await get<PointsAccountDetail>("jane", `/api/points/${within.id}`);
    expect(detail.account.balance).toBe(4_400 - 400 + 6_000);
    expect(detail.entries[0]).toMatchObject({ points: 6_000, by: "Jane" });
    expect(detail.entries[0]?.note).toContain("approved by");
    expect(detail.requests.map((row) => row.status).sort()).toEqual(["approved", "refused", "waiting"]);
    // Jane is told of each decision; the approved add is not counted in her day.
    const [answers] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification where kind = 'points' and key like 'points-decided:%'`);
    expect(answers?.n).toBe(2);
    expect((await get<PointsList>("naresh", "/api/points")).waiting.map((row) => row.id)).toEqual([one]);
  });
});
