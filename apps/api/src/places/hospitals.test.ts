// Every hospital in the Philippines (30 Nov, PLACES-PLAN.md phase 3): the Department of Health's
// registry, each hospital by its own code, at a town on the map; open to everyone signed in.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { HospitalList } from "../types";
import { hospitalByCode, hospitalList } from "./hospitals";
import { placeByCode } from "./psgc";

describe("the registry's hospitals", () => {
  const list = hospitalList();

  it("has every hospital once, by its own code, each in a city or municipality on the map", () => {
    expect(list.hospitals.length).toBeGreaterThan(1300);
    expect(new Set(list.hospitals.map((one) => one.code)).size).toBe(list.hospitals.length);
    for (const one of list.hospitals) {
      const town = placeByCode(one.town);
      expect(town?.level, `${one.code} ${one.name}`).toMatch(/^(city|municipality)$/);
      expect(list.points[one.town], `${one.name}'s town point`).toHaveLength(2);
      expect(list.points[town?.province as string], `${one.name}'s province point`).toHaveLength(2);
      expect([1, 2, 3, null]).toContain(one.level);
      // At its barangay, inside its town.
      expect(one.spot).toBe("barangay");
      expect(one.at).toHaveLength(2);
    }
  });

  it("puts Manila's districts in the City of Manila and Sulu's towns in Region IX", () => {
    const manila = list.hospitals.filter((one) => one.town === "1380600000");
    expect(manila.length).toBeGreaterThanOrEqual(27);
    expect(list.hospitals.some((one) => one.town.startsWith("13806") && one.town !== "1380600000")).toBe(false);
    expect(list.hospitals.some((one) => one.town.startsWith("19066"))).toBe(false);
    expect(list.hospitals.some((one) => one.town === "0906609000")).toBe(true);
  });

  it("finds a hospital by its code", () => {
    expect(hospitalByCode("467")).toMatchObject({ name: "A. DE LA CRUZ MATERNITY HOSPITAL", town: "0402105000", level: 1 });
    expect(hospitalByCode("nope")).toBeNull();
  });
});

describe("the hospital list on the server", () => {
  let app: ReturnType<typeof createApp>;
  beforeAll(async () => {
    const db = openDatabase({ dir: "memory" });
    await migrate(db);
    await seedDemo(db, "test-password-1");
    app = createApp(db, { webUrl: "http://localhost:5180" });
  });

  it("is read by anyone signed in, a seller too, and by nobody signed out", async () => {
    expect((await app.request("/api/places/hospitals")).status).toBe(401);
    const login = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ryan@2mg.test", password: "test-password-1" }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] as string;
    const response = await app.request("/api/places/hospitals", { headers: { cookie } });
    expect(response.status).toBe(200);
    expect(((await response.json()) as HospitalList).hospitals.length).toBe(hospitalList().hospitals.length);
  });
});
