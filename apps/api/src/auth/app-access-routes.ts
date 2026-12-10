// App access (PLAN 45): who is given which apps on top of their own. The Admin's.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import { giveApp, readAppAccess, takeAppBack } from "./app-access";

const grantInput = z.object({
  app: z.string().max(40),
  role: z.string().max(40).nullish(),
  groupId: z.number().int().positive().nullish(),
  personId: z.number().int().positive().nullish(),
});

export function appAccessRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.use("/api/admin/apps", signedIn);
  app.use("/api/admin/apps/*", signedIn);
  app.get("/api/admin/apps", async (c) => c.json(await readAppAccess(db, c.get("me"))));
  app.post("/api/admin/apps", async (c) => c.json(await giveApp(db, c.get("me"), await readBody(c, grantInput))));
  app.post("/api/admin/apps/:id/end", async (c) => {
    const { reason } = await readBody(c, z.object({ reason: z.string().max(300) }));
    await takeAppBack(db, c.get("me"), Number(c.req.param("id")), reason);
    return c.json({ ok: true });
  });
}
