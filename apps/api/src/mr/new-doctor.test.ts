// A new doctor from the visit picker, end to end (Aryan, 29 Nov: as a MedRep he typed a doctor who
// wasn't on his list, and "Pick whom to visit" could go no further; "new doctors are visited all
// the time"). The picker's short form saves him by the CRM's own Add customer (its checks: a doctor
// comes with his PRC number, one doctor one entry), so he is the MedRep's own at once, in his HQ and
// waiting for Management's check as every new customer; the picker finds him (by name or PRC), and
// he is visited the same day like any doctor of his.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoTeam } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { CustomerList, Me, RxDay } from "../types";
import type { ClientList, MrHome, VisitPage } from "./words";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, Me> = {};

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => {
  const response = await get(who, path);
  expect(response.status, `${who} GET ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await post(who, path, body);
  const text = await response.text();
  expect(response.status, `${who} POST ${path}: ${text}`).toBe(200);
  return JSON.parse(text) as Record<string, unknown>;
};
const pick = (who: string, q: string) =>
  read<ClientList["rows"]>(who, `/api/mr/clients/pick?${new URLSearchParams({ kind: "doctor", cities: "", q })}`);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["joy", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me;
  }
  // Joy is an Rx CHC in the field (the demo's doctors of Cebu); Sarla is Management.
  expect(people.joy?.channel?.code).toBe("RX");
  expect(people.sarla?.role).toBe("management");
});

describe("a new doctor from the visit picker (29 Nov)", () => {
  it("is added on the CRM's own form, ticked and visited the same day; Management checks him", async () => {
    const joy = people.joy as Me;
    // Not on her list: the picker finds nobody by that name.
    expect(await pick("joy", "Santos")).toEqual([]);

    // The CRM's own rule for a doctor: his PRC licence number comes with him (it can't be left blank).
    const bare = await post("joy", "/api/customers", { kind: "doctor", name: "Dr. Juan Santos", city: "Cebu City", address: "Santos Clinic, Osmeña Blvd" });
    expect(bare.status).toBe(400);
    expect(((await bare.json()) as { error: { field?: string } }).error.field).toBe("licenceNo");

    // The short form: the name, the PRC number, the clinic (his address) and the town.
    const made = await ok("joy", "/api/customers", {
      kind: "doctor",
      name: "Dr. Juan Santos",
      licenceNo: "0991234",
      city: "Cebu City",
      address: "Santos Clinic, Osmeña Blvd",
      worksAt: null,
    });
    const id = made.id as number;
    const [saved] = await rows<{ kind: string; area: number | null; addedBy: number; review: string; address: string; city: string; code: string }>(
      db,
      sql`select kind, area_id::int as area, added_by::int as "addedBy", review, address, city, code from customer where id = ${id}`,
    );
    // Hers at once, in her HQ; Management checks him as every new customer.
    expect(saved).toEqual({
      kind: "doctor",
      area: joy.area?.id ?? null,
      addedBy: joy.id,
      review: "to_review",
      address: "Santos Clinic, Osmeña Blvd",
      city: "Cebu City",
      code: expect.stringMatching(/^CUS-\d{5}$/),
    });
    const toCheck = await read<CustomerList>("sarla", `/api/customers?review=1&q=${encodeURIComponent("Juan Santos")}`);
    expect(toCheck.rows.map((one) => one.id)).toContain(id);

    // The picker finds him now, by his name and by his PRC number (with or without the zero).
    expect((await pick("joy", "Santos")).map((one) => one.id)).toEqual([id]);
    expect((await pick("joy", "0991234")).map((one) => one.id)).toEqual([id]);
    expect((await pick("joy", "991234")).map((one) => one.id)).toEqual([id]);
    // One doctor, one entry: the same PRC number again is refused, named.
    const twin = await post("joy", "/api/customers", { kind: "doctor", name: "Dr. J. Santos", licenceNo: "991234", city: "Mandaue" });
    expect(twin.status).toBe(409);
    expect(((await twin.json()) as { error: { field?: string; message: string } }).error).toMatchObject({
      field: "licenceNo",
      message: expect.stringContaining("Dr. Juan Santos"),
    });

    // Visited the same day: today's visit (the day not started yet, no reason asked), then Start
    // working, the objective, I'm here, and the visit closed.
    const today = todayManila();
    const planned = await ok("joy", "/api/mr/visits", { day: today, customerIds: [id] });
    const visitId = (planned.ids as number[])[0] as number;
    await ok("joy", "/api/mr/day/start", { workType: "hq", cities: ["Cebu City"], place: "10.3157,123.8854" });
    const home = await read<MrHome>("joy", "/api/mr/home");
    expect(home.visits.map((one) => one.client.id)).toContain(id);
    await ok("joy", `/api/mr/visits/${visitId}/plan`, { objectives: ["new_product"] });
    await ok("joy", `/api/mr/visits/${visitId}/check-in`, { place: "10.3158,123.8855" });
    await ok("joy", `/api/mr/visits/${visitId}/close`, {
      meeting: "met",
      objectives: ["new_product"],
      products: [],
      nature: "promotional",
      outcome: "none",
      productive: "yes",
      place: "10.3158,123.8855",
    });
    const visit = await read<VisitPage>("joy", `/api/mr/visits/${visitId}`);
    expect(visit.visit.status).toBe("done");
    expect(visit.visit.client.id).toBe(id);

    // Her doctors count the visit (not on her tier list yet: she puts him in a tier on My doctors).
    const day = await read<RxDay>("joy", "/api/rx/day");
    expect(day.doctors.find((one) => one.customerId === id)).toMatchObject({ tier: null, visits: 1, prc: "0991234" });
    // The picker says the month's visit beside him.
    expect((await pick("joy", "Santos"))[0]?.visitsThisMonth).toBe(1);
  });
});
