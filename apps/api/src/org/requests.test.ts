import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { Me, NotificationList, OrgLogin, OrgTree } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const tree = () => read<OrgTree>("naresh", "/api/org");

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "admin", "daniel", "ryan", "vanessa", "sarla"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("areas", () => {
  it("are added and changed by HR, and take the customers of their cities", async () => {
    const hosp = (await tree()).channels.find((channel) => channel.code === "HOSP");
    expect(
      (
        await send("sarla", "/api/customers", {
          kind: "hospital",
          name: "Manila Doctors Hospital",
          city: "Manila",
        })
      ).ok,
    ).toBe(true);
    const made = await send("helen", "/api/org/areas", {
      channelId: hosp?.id,
      name: "HOS | Manila",
      cities: ["Manila"],
    });
    expect(made.status).toBe(201);
    const area = (await tree()).areas.find((one) => one.name === "HOS | Manila");
    expect(area).toMatchObject({ cities: ["Manila"], seatId: null, customers: 1 });
    expect(
      (
        await send("helen", "/api/org/areas", {
          channelId: hosp?.id,
          name: "hos | manila",
          cities: [],
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send(
          "helen",
          `/api/org/areas/${area?.id}`,
          { cities: ["Manila", "Malabon"] },
          "PATCH",
        )
      ).status,
    ).toBe(200);
    expect((await tree()).areas.find((one) => one.id === area?.id)?.cities).toEqual([
      "Manila",
      "Malabon",
    ]);
    expect(
      (await send("daniel", "/api/org/areas", { channelId: hosp?.id, name: "Mine", cities: [] }))
        .status,
    ).toBe(403);
  });
});

describe("looking as someone", () => {
  it("lets the CEO see a person's screens, read only, then go back", async () => {
    const daniel = (await read<{ me: Me }>("daniel", "/api/me")).me;
    const vanessa = (await read<{ me: Me }>("vanessa", "/api/me")).me;
    // Since 19 Nov a lead looks as the people under them (Vanessa as her team lead Daniel), never
    // the other way (auth/look.test.ts); the CEO as anyone.
    expect((await send("daniel", `/api/auth/view/${vanessa.id}`)).status).toBe(403);
    const view = await send("naresh", `/api/auth/view/${daniel.id}`);
    expect(view.status).toBe(200);
    const cookieLines = view.headers.getSetCookie();
    const as = cookieLines.find((line) => line.startsWith("sid="))?.split(";")[0] as string;
    const back = cookieLines.find((line) => line.startsWith("sid_back="))?.split(";")[0] as string;
    const both = `${as}; ${back}`;
    const seen = (
      (await (await app.request("/api/me", { headers: { cookie: both } })).json()) as { me: Me }
    ).me;
    expect(seen).toMatchObject({ name: "Daniel", viewedBy: { name: "Naresh" } });
    expect((await app.request("/api/team/board", { headers: { cookie: both } })).status).toBe(200);
    // Nothing can be changed while looking.
    const write = await app.request("/api/messages", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: both },
      body: JSON.stringify({ to: { kind: "everyone" }, body: "x" }),
    });
    expect(write.status).toBe(403);
    const returned = await app.request("/api/auth/view/back", {
      method: "POST",
      headers: { cookie: both },
    });
    expect(((await returned.json()) as { me: Me }).me.name).toBe("Naresh");
    // The looking session is over.
    expect((await app.request("/api/me", { headers: { cookie: as } })).status).toBe(401);
  });
});
