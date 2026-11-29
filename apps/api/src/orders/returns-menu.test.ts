// Management's return work counted on its menu as its page's tabs say it (29 Nov, R6: the returns
// Dispatch had checked, waiting for Management's credit, had no count; only To decide's "Returns to
// credit 2" said them): "Returns to approve" = "Waiting for Management", "Returns to credit" =
// "Checked: to credit", for those who read every return; nothing for a MedRep.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { OrderDashboard, ReturnList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["naresh", "sarla", "ryan"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("Management's menu counts its return work (29 Nov, R6)", () => {
  it("Returns to credit counts the checked returns, as the page's Checked: to credit lists them", async () => {
    const customer = (await (
      await app.request("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookies.sarla as string },
        body: JSON.stringify({ kind: "hospital", name: "Returns Menu Hospital", city: "Pasay" }),
      })
    ).json()) as { id: number };
    const [medicine] = await rows<{ id: number }>(
      db,
      sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
    );
    const placed = await app.request("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookies.ryan as string },
      body: JSON.stringify({ customerId: customer.id, items: [{ medicineId: medicine?.id, qty: 3, priceKind: "hospital" }] }),
    });
    expect(placed.status).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    const [ryan] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'ryan@2mg.test'`);
    // One return waiting for Management's word, two whose goods Dispatch has checked.
    for (const status of ["requested", "checked", "checked"])
      await db.execute(sql`insert into sales_return (order_id, status, reason, requested_by) values (${orderId}, ${status}, 'expired', ${ryan?.id})`);

    const menu = async (who: string) => (await read<OrderDashboard>(who, "/api/orders/dashboard")).attention;
    const page = await read<ReturnList>("sarla", "/api/returns");
    const tab = (status: string) => page.rows.filter((row) => row.status === status).length;
    expect(await menu("sarla")).toMatchObject({ returnsToApprove: tab("requested"), returnsToCredit: tab("checked") });
    expect((await menu("sarla")).returnsToCredit).toBe(2);
    // The CEO's Orders app, the same counts; a MedRep's menu none.
    expect((await menu("naresh")).returnsToCredit).toBe(2);
    expect((await menu("ryan")).returnsToCredit).toBe(0);
  });
});
