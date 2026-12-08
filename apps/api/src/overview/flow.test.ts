// The company's flow (8 Dec): every figure of every box is the count of the list its link opens,
// and only the CEO and the Admin read it.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedDemo } from "../seed";
import type { CompanyFlow, HrPeople, LeadDesk, OrderBoard, OrgTree, ReturnList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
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
  for (const name of ["naresh", "admin", "jane", "ryan", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  // Enquiries from three places, so the boxes on the left have something to count.
  for (const [source, name] of [
    ["messenger", "Chat Patient"],
    ["messenger", "Second Chat"],
    ["website_2mg", "Web Patient"],
    ["phone", "Caller Patient"],
  ] as const) {
    expect((await post("jane", "/api/leads", { source, name })).status).toBeLessThan(300);
  }
});

/** The count the list behind a link shows, read from the API that list reads. */
async function listCount(to: string): Promise<number | null> {
  const [path, query = ""] = to.split("?");
  const q = new URLSearchParams(query);
  if (path === "/orders") {
    const status = q.get("status");
    const tab = q.get("stage") === "open" ? "open" : (q.get("tab") ?? "all");
    const board = await read<OrderBoard>("naresh", `/api/orders/board?desk=management&tab=${tab}${status ? `&status=${status}` : ""}`);
    return status ? (board.byStatus[status as keyof OrderBoard["byStatus"]] ?? 0) : (board.counts[tab as keyof OrderBoard["counts"]] ?? 0);
  }
  if (path === "/leads" || path === "/pap") {
    const desk = path === "/pap" ? "pap" : "online";
    return (await read<LeadDesk>("naresh", `/api/leads?desk=${desk}&${query}`)).total;
  }
  if (path === "/returns" && q.get("status") !== "refunds") {
    return (await read<ReturnList>("naresh", "/api/returns")).rows.filter((row) => row.status === q.get("status")).length;
  }
  if (path === "/hr/people") {
    const stage = q.get("stage");
    return (await read<HrPeople>("naresh", `/api/hr/people${stage ? `?stage=${stage}` : ""}`)).rows.length;
  }
  if (path === "/people" && q.get("tab") === "seats") {
    const tree = await read<OrgTree>("naresh", "/api/org");
    const only = q.get("only");
    const parent = new Map(tree.units.map((unit) => [unit.id, unit.parentId]));
    const inside = (top: number, id: number | null): boolean => id !== null && (id === top || inside(top, parent.get(id) ?? null));
    return tree.units
      .flatMap((unit) => unit.seats)
      .filter(
        (seat) =>
          (!q.get("in") || inside(Number(q.get("in")), seat.unitId)) &&
          (!q.get("job") || seat.module === q.get("job")) &&
          (!q.get("works") || seat.works === q.get("works")) &&
          (only === "empty" ? !seat.holder : only === "filled" ? Boolean(seat.holder) : true),
      ).length;
  }
  return null;
}

describe("the company's flow", () => {
  it("is the CEO's and the Admin's only", async () => {
    expect((await get("naresh", "/api/company/flow")).status).toBe(200);
    expect((await get("admin", "/api/company/flow")).status).toBe(200);
    for (const who of ["ryan", "jane", "sarla"]) expect((await get(who, "/api/company/flow")).status).toBe(403);
  });

  it("says on every box what its list shows", async () => {
    const flow = await read<CompanyFlow>("naresh", "/api/company/flow");
    // The boxes a CEO reads are all there and seen.
    for (const key of ["chat", "web", "other", "desk", "pap", "seats", "hr", "placed", "mgmt", "finance", "pack", "packed", "road", "delivered", "stopped", "money", "returns", "buying", "stock"])
      expect(flow.nodes[key]?.seen, key).toBe(true);
    expect(flow.nodes.chat?.count).toBe(2);
    expect(flow.nodes.web?.count).toBe(1);
    expect(flow.nodes.other?.count).toBe(1);
    // Every place under the company is on the flow, once.
    const tree = await read<OrgTree>("naresh", "/api/org");
    expect(flow.places.map((one) => one.id).sort()).toEqual(tree.units.filter((unit) => unit.kind !== "company").map((unit) => unit.id).sort());
    let checked = 0;
    for (const place of flow.places)
      for (const line of place.lines) {
        expect(line.count, `${place.name} · ${line.label}`).toBe(await listCount(line.to));
        checked += 1;
      }
    for (const [key, one] of Object.entries(flow.nodes)) {
      for (const line of one.lines) {
        if (line.count === null || line.money) continue;
        const listed = await listCount(line.to);
        if (listed === null) continue;
        expect(line.count, `${key} · ${line.label} · ${line.to}`).toBe(listed);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("leaves out what the Admin may not read, and guesses nothing", async () => {
    const flow = await read<CompanyFlow>("admin", "/api/company/flow");
    // HR's overview is HR's and the CEO's (hr/people.ts HR_ROLES).
    expect(flow.nodes.hr?.seen).toBe(false);
    expect(flow.nodes.hr?.lines).toEqual([]);
    expect(flow.nodes.placed?.seen).toBe(true);
  });
});
