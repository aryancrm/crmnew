// One person's orders on the team's order list (28 Nov, the walk: Team today → Marwin → his orders
// opened all eight orders of the business): ?person= reads only the orders that person sold, its
// counts and its Divisions too, and never more than the reader may see. And an order's timeline
// names the guarantee-letter desk PAP, not "MedRep" (the walk: "Fhaye Norella (MedRep)").

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import { seedPapRep } from "./seed-team";
import type { Me, MyOrders, OrderDetail } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
let medicine = 0;

const read = async <T>(who: string, path: string) => {
  const response = await app.request(path, { headers: { cookie: cookies[who] as string } });
  expect(response.status, `${who} GET ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const added = async (who: string, body: Record<string, string>) => {
  const response = await post(who, "/api/customers", body);
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};
const placed = async (who: string, customerId: number) => {
  const response = await post(who, "/api/orders", {
    customerId,
    items: [{ medicineId: medicine, qty: 1, priceKind: "hospital" }],
  });
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "sarla", "paula"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  const [found] = await rows<{ id: number }>(
    db,
    sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
  );
  medicine = found?.id as number;
});

describe("one person's orders on the team's list", () => {
  it("reads only the orders that person sold, with their counts and Divisions; within what the reader sees", async () => {
    // Ryan's customer (his area, Pasay), and the team lead's own (his own line: no area).
    const ryans = await added("sarla", { kind: "hospital", name: "Person Test Hospital", city: "Pasay" });
    const daniels = await added("daniel", {
      kind: "hospital",
      name: "Lead Own Hospital",
      city: "Makati",
      phone: "0918 777 3434",
      tin: "123-456-789-001",
      licenceOwner: "Dr. Lea Santos",
      licenceNo: "LTO-3000-002",
      ltoType: "Hospital",
      licenceIssued: "2025-01-10",
      licenceExpires: "2028-01-10",
    });
    const ryanOrder = await placed("ryan", ryans);
    const danielOrder = await placed("daniel", daniels);
    expect((await read<OrderDetail>("daniel", `/api/orders/${danielOrder}`)).order.medrep).toBe("Daniel");

    const all = await read<MyOrders>("daniel", "/api/orders/mine");
    expect(all.cards.map((card) => card.id)).toEqual(expect.arrayContaining([ryanOrder, danielOrder]));

    const ryan = await read<MyOrders>("daniel", `/api/orders/mine?person=${ids.ryan}`);
    expect(ryan.cards.map((card) => card.id)).toEqual([ryanOrder]);
    expect(ryan.counts.all).toBe(1);
    expect(ryan.total).toBe(1);
    expect(ryan.byDivision.reduce((sum, one) => sum + one.orders, 0)).toBe(1);
    // A tab keeps the person: Ryan's order waits for Management.
    expect((await read<MyOrders>("daniel", `/api/orders/mine?person=${ids.ryan}&stage=management`)).cards.map((card) => card.id)).toEqual([ryanOrder]);

    const daniel = await read<MyOrders>("daniel", `/api/orders/mine?person=${ids.daniel}`);
    expect(daniel.cards.map((card) => card.id)).toEqual([danielOrder]);

    // A MedRep asking for the lead's orders still reads only their own: none of the lead's.
    const asked = await read<MyOrders>("ryan", `/api/orders/mine?person=${ids.daniel}`);
    expect(asked.counts.all).toBe(0);
  });
});

describe("a Home's statuses on the team's list", () => {
  it("counts what the list holds, not the whole tab (28 Nov, the Home's Orders right now)", async () => {
    const all = await read<MyOrders>("daniel", "/api/orders/mine");
    const waiting = await read<MyOrders>("daniel", "/api/orders/mine?statuses=pending_approval");
    expect(waiting.cards.length).toBeGreaterThan(0);
    expect(waiting.cards.every((card) => card.status === "pending_approval")).toBe(true);
    expect(waiting.total).toBe(waiting.cards.length);
    // The tabs keep their own counts.
    expect(waiting.counts.all).toBe(all.counts.all);
    const none = await read<MyOrders>("daniel", "/api/orders/mine?statuses=packing");
    expect(none.total).toBe(0);
    expect(none.cards).toEqual([]);
  });
});

describe("an order's timeline", () => {
  it("names the guarantee-letter desk PAP, a MedRep a MedRep", async () => {
    const [desk] = await rows<{ code: string | null }>(
      db,
      sql`select ch.code from person p left join channel ch on ch.id = p.channel_id where p.id = ${ids.paula}`,
    );
    expect(desk?.code).toBe("PAP");
    const customerId = await added("sarla", { kind: "hospital", name: "Timeline Test Hospital", city: "Pasay" });
    const orderId = await placed("ryan", customerId);
    await db.execute(
      sql`insert into order_event (order_id, kind, message, by_person) values (${orderId}, 'note', 'The letter is in.', ${ids.paula})`,
    );
    const detail = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    expect(detail.events.find((event) => event.by === "Paula")?.byRole).toBe("PAP");
    expect(detail.events.find((event) => event.by === "Ryan")?.byRole).toBe("MedRep");
    expect(detail.versions[0]?.byRole).toBe("MedRep");
  });
});
