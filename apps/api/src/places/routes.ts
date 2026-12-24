// Who holds each place: read, given by the CEO, split by a business's head, and each place's history;
// and every hospital in the Department of Health's registry.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import type { PlaceFound } from "../types";
import { givePlace, myPlaces, placeHistory, placeHolders, splitPlace } from "./holders";
import { areaModeState, setAreaMode } from "./area-mode";
import { areaNames } from "./area-names";
import { customersOnMap } from "./customers-on-map";
import { salesOfPlace, salesOnMap } from "./sales-on-map";
import { hospitalCard, hospitalChoices, hospitalJoins, joinHospital } from "./hospital-joins";
import { hospitalList } from "./hospitals";
import { type Place, placeByCode, placeFromText, searchPlaces } from "./psgc";

/** A city or town as the picker shows it: its name and what it is within ("Tarlac, Central Luzon";
 *  Metro Manila's cities "Metro Manila"; CAR, NIR, BARMM by their short names). */
function placeFound(place: Place): PlaceFound {
  if (place.region === "1300000000") return { code: place.code, name: place.name, within: "Metro Manila" };
  const province = place.province ? placeByCode(place.province) : undefined;
  const region = placeByCode(place.region)?.name ?? "";
  const short = /^Region [IVX]+(?:-[AB])? \((.+)\)$/.exec(region)?.[1] ?? /\((CAR|NIR|BARMM)\)$/.exec(region)?.[1] ?? region;
  const within = [province && province.code !== place.code && province.level === "province" ? province.name : null, short].filter(Boolean).join(", ");
  return { code: place.code, name: place.name, within };
}

export function placeRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/places/*", signedIn);
  app.get("/api/places/holders", async (c) => c.json(await placeHolders(db, c.get("me"))));
  // Every hospital in the registry: public government data, for everyone signed in.
  // Not kept by the browser: a rebuilt list reaches everyone at once (the screen keeps it while open).
  app.get("/api/places/hospitals", (c) => {
    c.header("cache-control", "no-store");
    return c.json(hospitalList());
  });
  // Sales on the map: each town's over a period, and one place's best customers.
  app.get("/api/places/sales", async (c) => c.json(await salesOnMap(db, c.get("me"), { from: c.req.query("from"), to: c.req.query("to") })));
  app.get("/api/places/sales/:code", async (c) =>
    c.json(await salesOfPlace(db, c.get("me"), c.req.param("code"), { from: c.req.query("from"), to: c.req.query("to") })),
  );
  // Doctors (where each is) and patients (counted per town) the person may see.
  app.get("/api/places/customers", async (c) => c.json(await customersOnMap(db, c.get("me"))));
  // In map mode, each area named by its places, for the screens' own naming.
  app.get("/api/places/area-names", async (c) => c.json(await areaNames(db)));
  // The HQ switch (30 Nov): read by everyone signed in, changed by the CEO.
  app.get("/api/places/area-mode", async (c) => c.json(await areaModeState(db)));
  app.post("/api/places/area-mode", async (c) => {
    const body = await readBody(c, z.object({ mode: z.enum(["hq", "map"]) }));
    await setAreaMode(db, c.get("me"), body.mode);
    return c.json({ ok: true });
  });
  // The place picker (phase B): cities and towns by what is typed, and what an old typed town reads
  // as (the CRM's one reading rule; a person confirms it).
  app.get("/api/places/search", (c) => {
    // "Lasam, Cagayan": the town before the comma, the province after it puts the right one first.
    const [town = "", ...rest] = (c.req.query("q") ?? "").split(",");
    const within = rest.join(" ").trim().toLowerCase();
    const found = searchPlaces(town, within ? 60 : 12).map(placeFound);
    const rows = within
      ? [...found.filter((one) => one.within.toLowerCase().includes(within)), ...found.filter((one) => !one.within.toLowerCase().includes(within))].slice(0, 12)
      : found;
    return c.json({ rows });
  });
  app.get("/api/places/read", (c) => {
    const place = placeFromText(c.req.query("text") ?? "", null);
    return c.json({ place: place && (place.level === "city" || place.level === "municipality") ? placeFound(place) : null });
  });
  // Which registry hospitals are ours; one hospital's card; our customers to join to it; the join.
  app.get("/api/places/hospital-joins", async (c) => c.json(await hospitalJoins(db, c.get("me"))));
  // The places the signed-in person works (each seat's places split on the map).
  app.get("/api/places/mine", async (c) => c.json(await myPlaces(db, c.get("me"))));
  app.get("/api/places/hospital/:code", async (c) => c.json(await hospitalCard(db, c.get("me"), c.req.param("code"))));
  app.get("/api/places/hospital/:code/choices", async (c) =>
    c.json({ rows: await hospitalChoices(db, c.get("me"), c.req.param("code"), c.req.query("q") ?? "") }),
  );
  app.post("/api/places/hospital/:code/join", async (c) => {
    const body = await readBody(c, z.object({ customerId: z.number().int().positive().nullable() }));
    await joinHospital(db, c.get("me"), c.req.param("code"), body.customerId);
    return c.json({ ok: true });
  });
  app.get("/api/places/history", async (c) => c.json({ rows: await placeHistory(db, c.get("me"), c.req.query("code") ?? "") }));
  app.post("/api/places/give", async (c) => {
    const body = await readBody(c, z.object({ code: z.string().regex(/^\d{10}$/), unitId: z.number().int().positive().nullable() }));
    await givePlace(db, c.get("me"), body.code, body.unitId);
    return c.json({ ok: true });
  });
  app.post("/api/places/split", async (c) => {
    const body = await readBody(c, z.object({ code: z.string().regex(/^\d{10}$/), seatId: z.number().int().positive().nullable() }));
    await splitPlace(db, c.get("me"), body.code, body.seatId);
    return c.json({ ok: true });
  });
}
