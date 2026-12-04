// Government Bidding's positions from HR's sheet (4 Dec 2026): the titles and HR records change,
// the seats' work and everyone's rights stay; run again, nothing changes.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { seedBidding, seedBiddingTeam } from "../tenders/seed";
import { applyBiddingSheet } from "./bidding-sheet";

let db: Database;
beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  await seedBidding(db, "test-password-1");
  await seedBiddingTeam(db, "test-password-1");
  // The demo's people under the real names on the sheet.
  for (const [email, name] of [
    ["aljean@2mg.test", "Aljean Carno"],
    ["jimmy@2mg.test", "Jimmy Boy Saturinas"],
    ["hazel@2mg.test", "Hazel Marie Balano"],
  ])
    await db.execute(sql`update person set name = ${name} where email = ${email}`);
});

const person = async (email: string) =>
  (
    await rows<{ role: string; title: string; seatTitle: string; module: string; code: string | null; position: string | null; department: string | null }>(
      db,
      sql`select p.role, p.title, s.title as "seatTitle", s.module, e.employee_code as code, e.position, e.department
        from person p join seat_holder h on h.person_id = p.id and h.ends_on is null join seat s on s.id = h.seat_id
        left join employee e on e.person_id = p.id where p.email = ${email}`,
    )
  )[0];

describe("Government Bidding's positions from HR's sheet", () => {
  it("gives each their position, employee ID and department; their work stays", async () => {
    const before = await person("aljean@2mg.test");
    const said: string[] = [];
    await db.transaction((tx) => applyBiddingSheet(tx, (line) => said.push(line)));
    expect(await person("aljean@2mg.test")).toMatchObject({
      role: before?.role,
      module: before?.module,
      title: "Sales Admin Assistant",
      seatTitle: "Sales Admin Assistant",
      position: "Sales Admin Assistant",
      department: "Government Bidding",
    });
    expect(await person("jimmy@2mg.test")).toMatchObject({ title: "Government Bidding Admin Assistant", module: "team_lead" });
    expect(await person("hazel@2mg.test")).toMatchObject({ title: "Government Bidding Associate", module: "medrep" });
    // Angel isn't on the sheet: as she was.
    expect((await person("angel@2mg.test"))?.title).toBe("Government Bidding Coachee");
    expect(said.some((line) => line.startsWith("Aljean Carno: seat"))).toBe(true);
  });

  it("changes nothing the second time", async () => {
    const said: string[] = [];
    await db.transaction((tx) => applyBiddingSheet(tx, (line) => said.push(line)));
    expect(said).toEqual([]);
  });
});
