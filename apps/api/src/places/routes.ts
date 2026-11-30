// Who holds each place: read, given by the CEO, split by a business's head, and each place's history;
// and every hospital in the Department of Health's registry.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import { givePlace, myPlaces, placeHistory, placeHolders, splitPlace } from "./holders";
import { hospitalCard, hospitalChoices, hospitalJoins, joinHospital } from "./hospital-joins";
import { hospitalList } from "./hospitals";

export function placeRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/places/*", signedIn);
  app.get("/api/places/holders", async (c) => c.json(await placeHolders(db, c.get("me"))));
  // Every hospital in the registry: public government data, for everyone signed in.
  // Not kept by the browser: a rebuilt list reaches everyone at once (the screen keeps it while open).
  app.get("/api/places/hospitals", (c) => {
    c.header("cache-control", "no-store");
    return c.json(hospitalList());
  });
  // Which registry hospitals are ours; one hospital's card; our customers to join to it; the join.
  app.get("/api/places/hospital-joins", async (c) => c.json(await hospitalJoins(db)));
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
