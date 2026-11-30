// Who holds each place: read, given by the CEO, split by a business's head, and each place's history.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import { givePlace, placeHistory, placeHolders, splitPlace } from "./holders";

export function placeRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/places/*", signedIn);
  app.get("/api/places/holders", async (c) => c.json(await placeHolders(db, c.get("me"))));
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
