// The customers list's counts say what the list shows (29 Nov, the office pages' check): on
// Customers to check the kind tabs count the customers still to check ("All 39" stood over a list
// of 12), and the Admin is no seller, so no customer is "under" him on the sellers' strip.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { CustomerList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const read = async <T>(who: string, path: string) =>
  (await (await app.request(path, { headers: { cookie: cookies[who] as string } })).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const idOf = async (name: string) =>
  (await rows<{ id: number }>(db, sql`select id::int as id from person where name = ${name}`))[0]?.id as number;
const add = async (who: string, body: object) => {
  const response = await post(who, "/api/customers", body);
  const answer = (await response.json()) as { id: number };
  expect(response.status, JSON.stringify(answer)).toBe(200);
  return answer.id;
};
const sum = (counts: Partial<Record<string, number>> | undefined) =>
  Object.values(counts ?? {}).reduce<number>((all, one) => all + (one ?? 0), 0);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("Customers to check", () => {
  it("counts the customers still to check by kind, the list it shows, and every customer apart", async () => {
    // A MedRep adds two (they wait for Management's check); Management adds one (checked at once).
    await add("ryan", { kind: "patient", name: "Check Kinds Patient", city: "Pasay", phone: "0917 771 2001" });
    await add("ryan", { kind: "doctor", name: "Dr. Check Kinds", city: "Pasay", licenceNo: "7712345", phone: "0917 771 2002" });
    await add("sarla", { kind: "patient", name: "Checked Kinds Patient", city: "Pasay", phone: "0917 771 2003" });

    const check = await read<CustomerList>("sarla", "/api/customers?review=1");
    expect(check.checkCounts).toBeDefined();
    // The tabs add up to the list, to its tile and to every row's "to check".
    expect(sum(check.checkCounts)).toBe(check.total);
    expect(sum(check.checkCounts)).toBe(check.summary.toCheck);
    expect(check.checkCounts?.patient ?? 0).toBeGreaterThanOrEqual(1);
    expect(check.checkCounts?.doctor ?? 0).toBeGreaterThanOrEqual(1);
    // Every customer stays counted apart, for the Customers tile: more than those to check.
    expect(sum(check.counts)).toBe(check.summary.all);
    expect(sum(check.counts)).toBeGreaterThan(sum(check.checkCounts));

    // The plain list has no such counts: its tabs count every customer, as before.
    const all = await read<CustomerList>("sarla", "/api/customers");
    expect(all.checkCounts).toBeUndefined();
    expect(all.counts).toEqual(check.counts);
  });
});

describe("the sellers' strip", () => {
  it("never puts a customer under the Admin, but under the seller who works his enquiry", async () => {
    const admin = await idOf("Admin");
    const jane = await idOf("Jane");
    const withAdmin = await add("sarla", { kind: "patient", name: "Strip Admin Patient" });
    const withJane = await add("sarla", { kind: "patient", name: "Strip Jane Patient" });
    for (const [customer, owner] of [
      [withAdmin, admin],
      [withJane, jane],
    ] as const)
      await db.execute(
        sql`insert into lead (source, name, customer_id, assigned_to, created_by) values ('phone', 'Strip enquiry', ${customer}, ${owner}, ${owner})`,
      );
    const list = await read<CustomerList>("sarla", `/api/customers?q=${encodeURIComponent("Strip")}`);
    expect(list.byRep.map((one) => one.name)).toContain("Jane");
    expect(list.byRep.map((one) => one.name)).not.toContain("Admin");
    expect(list.rows.find((one) => one.id === withJane)?.deskOwner).toBe("Jane");
    expect(list.rows.find((one) => one.id === withAdmin)?.deskOwner ?? null).toBeNull();
    // Picking the Admin finds nobody under him.
    expect((await read<CustomerList>("sarla", `/api/customers?medrep=${admin}`)).total).toBe(0);
  });
});
