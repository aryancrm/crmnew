// The one-time data steps (29 Nov): each runs once on a database, a failed one is kept with why and
// tried again, and the old chart's removal finds nothing to do where there is none of it.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "../seed";
import { runDataSteps } from "./data-steps";
import { type Database, openDatabase, rows } from "./index";
import { migrate } from "./migrate";

let db: Database;
beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
});

const outcome = async (name: string) =>
  (await rows<{ outcome: string }>(db, sql`select outcome from data_step where name = ${name}`))[0]?.outcome ?? null;

describe("one-time data steps", () => {
  it("runs a step once, keeps a failed one with why and tries it again at the next start", async () => {
    let runs = 0;
    let fail = true;
    const said: string[] = [];
    const steps = [
      { name: "test once", run: async () => void runs++ },
      {
        name: "test fails first",
        run: async () => {
          if (fail) throw new Error("not yet");
        },
      },
    ];
    await runDataSteps(db, (line) => said.push(line), steps);
    await runDataSteps(db, (line) => said.push(line), steps);
    expect(runs).toBe(1);
    expect(await outcome("test once")).toBe("done");
    expect(await outcome("test fails first")).toBe("failed: not yet");
    fail = false;
    await runDataSteps(db, (line) => said.push(line), steps);
    expect(await outcome("test fails first")).toBe("done");
    expect(said.some((line) => line.includes("test fails first: failed: not yet"))).toBe(true);
  });

  it("the old chart's removal changes nothing where there is none of it", async () => {
    const before = await rows<{ n: number }>(db, sql`select (select count(*) from org_unit) + (select count(*) from person) + (select count(*) from seat) as n`);
    await runDataSteps(db, () => {});
    expect(await outcome("2026-11-28 hq-phase1")).toBe("done");
    const after = await rows<{ n: number }>(db, sql`select (select count(*) from org_unit) + (select count(*) from person) + (select count(*) from seat) as n`);
    expect(after[0]?.n).toBe(before[0]?.n);
  });
});
