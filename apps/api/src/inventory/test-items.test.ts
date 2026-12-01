// Aryan, 29 Nov, decision 15 (migration 0175): the test items are archived, never deleted (off every
// list, their history kept), and the non-medicines are never given as a sample (still sold, still a
// gift). Each is known by its code (Zoho's SKU's first word) with its name: another product with the
// same code or the same name is left as it is.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Catalogue } from "../types";
import { seedFixture } from "./fixture";

const PASSWORD = "test-password-1";
const MIGRATION = fileURLToPath(new URL("../../migrations/0175_test_items_samples_mentor_head.sql", import.meta.url));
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
  for (const name of ["ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

/** The migration's statements, run again on the items added here (each may run again). */
async function runMigration() {
  const statements = readFileSync(MIGRATION, "utf8")
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter((part) => part.replace(/^--.*$/gm, "").trim() !== "");
  for (const statement of statements) await db.execute(sql.raw(statement));
}

describe("test items archived, non-medicines never a sample (29 Nov, decision 15)", () => {
  it("matches each by its code and name, archives without deleting, and keeps samples off the non-medicines", async () => {
    const add = async (name: string, strength: string | null, sku: string | null) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into medicine (name, strength, sku, rx) values (${name}, ${strength}, ${sku}, false) returning id::int as id`,
        )
      )[0]?.id as number;
    const junk = [
      await add("afdsfsdftest", "sdsd", "GM-2660 ( SDSD ) ( TABLET )"),
      await add("Testtrigya", "asddaf", "SDDS23"),
      await add("Trigya Item Test", "200ml", "3232"),
      await add("Trigya Test 12", "asdasd", "GM-2696 ( ASDASD ) ( SYRUP )"),
    ];
    const goods = [
      await add("Advan Ice Bag", "Size 6", "GM-4193 ( SIZE 6 ) ( PIECE )"),
      await add("Cake Roll w/ Cover", "0", "GM-2239 ( 0 )"),
      await add("Packaging : Cake Roll with Cover-Styro", "1's", "GM-4353"),
      await add("Babyflo Plastic Breast Pump 1's", "1's", "GM-1117 (1'S) ( UNIT )"),
    ];
    // Left as they are: the same code on another product, the same name under another code.
    const sameCode = await add("Real Product", "10 mg", "GM-2660 ( OTHER )");
    const sameName = await add("Trigya Test 12", "real", "GM-7777");
    const noCode = await add("testtrigya", "no code", null);

    await runMigration();
    await runMigration(); // again: nothing more changes

    const state = async (ids: number[]) =>
      rows<{ id: number; active: boolean; noSamples: boolean }>(
        db,
        sql`select id::int as id, active, no_samples as "noSamples" from medicine where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) order by id`,
      );
    expect((await state(junk)).map((one) => one.active)).toEqual([false, false, false, false]);
    expect((await state([noCode]))[0]?.active).toBe(false);
    expect((await state(goods)).map((one) => [one.active, one.noSamples])).toEqual([
      [true, true],
      [true, true],
      [true, true],
      [true, true],
    ]);
    expect(await state([sameCode, sameName])).toEqual([
      { id: sameCode, active: true, noSamples: false },
      { id: sameName, active: true, noSamples: false },
    ]);

    // Archived is off the list, not deleted; a non-medicine stays on it, marked.
    const list = (await (await app.request("/api/inventory/medicines", { headers: { cookie: cookies.ryan as string } })).json()) as Catalogue;
    const listed = new Set(list.rows.map((row) => row.id));
    for (const id of [...junk, noCode]) expect(listed.has(id)).toBe(false);
    for (const id of goods) expect(list.rows.find((row) => row.id === id)?.noSamples).toBe(true);
    expect((await state(junk)).length).toBe(4);

    // Asked as a sample, a non-medicine is refused; as a gift it may still go.
    const sample = await post("ryan", "/api/samples/requests", { kind: "samples", lines: [{ medicineId: goods[0], qty: 2 }] });
    expect(sample.status).toBe(400);
    expect(await sample.text()).toContain("never given as a sample");
    const gift = await post("ryan", "/api/samples/requests", { kind: "gifts", lines: [{ medicineId: goods[0], qty: 2 }] });
    expect(gift.status, await gift.clone().text()).toBe(200);
    // An archived item is refused in any request, samples or gifts (29 Nov: not only hidden).
    for (const kind of ["samples", "gifts"]) {
      const archived = await post("ryan", "/api/samples/requests", { kind, lines: [{ medicineId: junk[0], qty: 1 }] });
      expect(archived.status).toBe(400);
      expect(await archived.text()).toContain("archived");
    }
  });
});
