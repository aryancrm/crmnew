// The company's security policy (PLAN 45): read and changed by the Admin.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import { ROLES } from "../people/roles";
import { readSecurityPolicy, saveSecurityPolicy } from "./policy";

const role = z.enum(ROLES);
const policyInput = z.object({
  minLength: z.number().int(),
  needsMix: z.boolean(),
  maxTries: z.number().int(),
  lockMinutes: z.number().int(),
  sessionDays: z.number().int(),
  dayEndRoles: z.array(role).max(ROLES.length),
  twoStepRoles: z.array(role).max(ROLES.length),
  idleMinutes: z.number().int(),
});

export function securityRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.use("/api/admin/security", signedIn);
  app.get("/api/admin/security", async (c) => c.json(await readSecurityPolicy(db, c.get("me"))));
  app.post("/api/admin/security", async (c) => {
    await saveSecurityPolicy(db, c.get("me"), await readBody(c, policyInput));
    return c.json({ ok: true });
  });
}
