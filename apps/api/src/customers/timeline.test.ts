import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { customerTimeline } from "./timeline";

let db: Database;
const admin = { id: 0, role: "admin" } as unknown as Me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, "test-password-1");
  const [who] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'admin@2mg.test'`);
  admin.id = who?.id as number;
});

describe("one timeline per customer (PLAN 49)", () => {
  it("lists their calls, follow-ups and papers newest first, a page at a time, none twice", async () => {
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Timeline Drugstore', 'drugstore', 'Pasig', ${admin.id}) returning id::int as id`,
    );
    const id = made?.id as number;
    // 34 calls an hour apart, then a follow-up and a paper, newest last.
    for (let n = 0; n < 34; n++)
      await db.execute(
        sql`insert into account_call (customer_id, by_person, at, outcome, note)
          values (${id}, ${admin.id}, now() - make_interval(hours => ${40 - n}), ${n % 2 ? "reached" : "no_answer"}, ${`call ${n}`})`,
      );
    await db.execute(
      sql`insert into field_follow_up (person_id, customer_id, due_on, kind, what, made_at)
        values (${admin.id}, ${id}, current_date + 3, 'order', 'Ask for the PO', now() - interval '2 hours')`,
    );
    await db.execute(
      sql`insert into customer_file (customer_id, kind, name, mime, size, data, by_person, at)
        values (${id}, 'bir_2303', '2303.pdf', 'application/pdf', 3, '\\x010203'::bytea, ${admin.id}, now() - interval '1 hour')`,
    );

    const first = await customerTimeline(db, admin, id);
    expect(first.items).toHaveLength(30);
    expect(first.items[0]).toMatchObject({ kind: "paper", text: "Paper added: BIR 2303" });
    expect(first.items[1]).toMatchObject({ kind: "follow_up", note: "Ask for the PO" });
    expect(first.items[1]?.text).toMatch(/^Follow-up set for /);
    expect(first.items[2]).toMatchObject({ kind: "call", text: "Call: Reached", note: "call 33" });
    expect(first.next).not.toBeNull();

    const second = await customerTimeline(db, admin, id, first.next ?? undefined);
    expect(second.items).toHaveLength(6);
    expect(second.next).toBeNull();
    const keys = [...first.items, ...second.items].map((one) => one.key);
    expect(new Set(keys).size).toBe(36);
    expect(second.items.at(-1)).toMatchObject({ kind: "call", note: "call 0" });
  });
});
