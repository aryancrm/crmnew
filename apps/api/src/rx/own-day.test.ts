// A head's own day (29 Nov, the full check: Javed opened "My own day" from Team today and
// /api/rx/day refused him, so its route was empty and the MY DOCTORS tile had no number). Anyone in
// the prescription business reads his own day there, only his own; keeping the doctor list stays
// the Rx CHC's.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { Me, RxDay } from "../types";
import { seedRxTeam } from "./seed";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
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
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "joy", "kim", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    const me = ((await response.json()) as { me: Me }).me;
    ids[name] = me.id;
    if (name === "rosa") {
      // Rosa sits in the RX head seat (the demo's Javed): a head of the prescription business.
      expect(me.channel?.code).toBe("RX");
      expect(me.role).not.toBe("medrep");
    }
  }
});

describe("a head's own day in the prescription business", () => {
  it("is his to read, only his own, and the doctor list stays the Rx CHC's to keep", async () => {
    // A doctor of his own, and one on Joy's list (an Rx CHC's).
    const [own] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Dr. Head Own', 'doctor', 'Manila', ${ids.rosa}) returning id::int as id`,
    );
    const [joys] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, area_id, added_by)
        values ('Dr. Joy Listed', 'doctor', 'Cebu City', (select area_id from person where id = ${ids.joy}), ${ids.joy}) returning id::int as id`,
    );
    expect((await post("joy", "/api/rx/doctors", { customerId: joys?.id, tier: 1 })).status).toBe(200);

    const response = await get("rosa", "/api/rx/day");
    expect(response.status, await response.clone().text()).toBe(200);
    const day = (await response.json()) as RxDay;
    // His own doctors, never another's list.
    expect(day.doctors.map((one) => one.customerId)).toContain(own?.id);
    expect(day.doctors.map((one) => one.customerId)).not.toContain(joys?.id);
    // The MY DOCTORS tile's number is what My doctors leads with: the doctors on his own list.
    expect(day.doctors.filter((one) => one.tier).length).toBe(day.tiers.reduce((sum, one) => sum + one.doctors, 0));
    expect(day.keepsList).toBe(false);
    // Keeping the list stays the Rx CHC's: a head is refused, Joy keeps hers.
    expect((await post("rosa", "/api/rx/doctors", { customerId: own?.id, tier: 1 })).status).toBe(403);
    const joy = (await (await get("joy", "/api/rx/day")).json()) as RxDay;
    expect(joy.keepsList).toBe(true);
    expect(joy.doctors.find((one) => one.customerId === joys?.id)?.tier).toBe(1);
    expect(joy.doctors.map((one) => one.customerId)).not.toContain(own?.id);

    // Outside the prescription business: still not theirs (a hospital MedRep, MD Telesales).
    expect((await get("ryan", "/api/rx/day")).status).toBe(403);
    expect((await get("kim", "/api/rx/day")).status).toBe(403);
  });
});
