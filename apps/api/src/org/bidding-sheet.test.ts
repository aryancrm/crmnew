// Government Bidding's positions from HR's sheet (4 Dec 2026): the titles and HR records change,
// the seats' work and everyone's rights stay; run again, nothing changes.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import { seedBidding, seedBiddingTeam } from "../tenders/seed";
import { runsBiddingSql } from "../tenders/service";
import { applyBiddingSheet, biddingSeatsOffManagement } from "./bidding-sheet";
import { projectOrg } from "./service";

let db: Database;
beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  await seedBidding(db, "test-password-1");
  await seedBiddingTeam(db, "test-password-1");
  // As the real company has her: Aljean's seat at the Management desk, inside Government Bidding.
  await db.execute(sql`update seat set module = 'management', works = null, title = 'Sales Admin'
    where id = (select h.seat_id from seat_holder h join person p on p.id = h.person_id where p.email = 'aljean@2mg.test' and h.ends_on is null)`);
  await projectOrg(db);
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
    const said: string[] = [];
    await db.transaction((tx) => applyBiddingSheet(tx, (line) => said.push(line)));
    expect(await person("aljean@2mg.test")).toMatchObject({
      role: "management",
      module: "management",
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

  it("leaves her on the Management desk while nobody else holds a Management seat (6 Dec)", async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`update seat set active = false where module = 'management' and unit_division(unit_id) is distinct from 'BID'`);
        await biddingSeatsOffManagement(tx, () => {});
      }),
    ).rejects.toThrow(/Nobody else holds a Management seat/);
    expect((await person("aljean@2mg.test"))?.module).toBe("management");
  });

  it("takes Aljean off the Management desk: an office seat of the team, her login and bidding work stay", async () => {
    const said: string[] = [];
    await db.transaction((tx) => biddingSeatsOffManagement(tx, (line) => said.push(line)));
    expect(await person("aljean@2mg.test")).toMatchObject({ role: "medrep", module: "medrep", title: "Sales Admin Assistant" });
    expect(said).toEqual(['Aljean Carno: seat "Sales Admin Assistant" is now a Government Bidding office seat, no longer the Management desk.']);
    const [runs] = await rows<{ aljean: boolean; jimmy: boolean; hazel: boolean }>(
      db,
      sql`select ${runsBiddingSql(sql`(select id from person where email = 'aljean@2mg.test')`)} as aljean,
        ${runsBiddingSql(sql`(select id from person where email = 'jimmy@2mg.test')`)} as jimmy,
        ${runsBiddingSql(sql`(select id from person where email = 'hazel@2mg.test')`)} as hazel`,
    );
    expect(runs).toEqual({ aljean: true, jimmy: true, hazel: false });
    const again: string[] = [];
    await db.transaction((tx) => biddingSeatsOffManagement(tx, (line) => again.push(line)));
    expect(again).toEqual(["No Management seat in the Government Bidding team: nothing done."]);
  });
});
