// The CRM's own addresses (PLAN 49): Today, the deals and the clean-up.

import type { Hono, MiddlewareHandler } from "hono";
import type { Database } from "../db/index";
import { allow, type Env, readBody } from "../http";
import { z } from "zod";
import { cleanUp, HAND_ROLES, handCustomers, mergeCustomers } from "./cleanup";
import { hqChoices } from "../customers/doctor-hqs";
import { addDeal, changeDeal, closeDeal, dealBoard, reopenDeal, setDealTarget } from "./deals";
import { crmDashboard } from "./dashboard";
import { crmToday } from "./today";

export function crmRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/crm/*", signedIn);
  app.get("/api/crm/dashboard", async (c) => c.json(await crmDashboard(db, c.get("me"))));
  app.get("/api/crm/today", async (c) => c.json(await crmToday(db, c.get("me"))));
  app.get("/api/crm/clean-up", async (c) => c.json(await cleanUp(db, c.get("me"))));
  app.post("/api/crm/merge", async (c) => {
    const body = await readBody(c, z.object({ keepId: z.number().int().positive(), others: z.array(z.number().int().positive()).min(1).max(20) }));
    return c.json(await mergeCustomers(db, c.get("me"), body.keepId, body.others));
  });
  app.get("/api/crm/hqs", async (c) => {
    allow(c.get("me"), HAND_ROLES, "hand customers to another HQ");
    return c.json({ hqs: await hqChoices(db) });
  });
  app.post("/api/crm/hand-over", async (c) => {
    const body = await readBody(c, z.object({ ids: z.array(z.number().int().positive()).min(1).max(500), areaId: z.number().int().positive() }));
    return c.json(await handCustomers(db, c.get("me"), body.ids, body.areaId));
  });

  const money = z.number().int().min(0).max(100_000_000_000);
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  app.get("/api/crm/deals", async (c) => {
    const owner = Number(c.req.query("owner")) || undefined;
    return c.json(await dealBoard(db, c.get("me"), owner));
  });
  app.post("/api/crm/deals", async (c) => {
    const body = await readBody(
      c,
      z.object({
        customerId: z.number().int().positive(),
        title: z.string().trim().min(2).max(120),
        amount: money,
        expectedOn: day.nullable().optional(),
        stageId: z.number().int().positive().optional(),
        ownerId: z.number().int().positive().optional(),
        note: z.string().max(1000).nullable().optional(),
      }),
    );
    return c.json(await addDeal(db, c.get("me"), body));
  });
  app.post("/api/crm/deals/:id", async (c) => {
    const body = await readBody(
      c,
      z.object({
        title: z.string().trim().min(2).max(120).optional(),
        amount: money.optional(),
        expectedOn: day.nullable().optional(),
        stageId: z.number().int().positive().optional(),
        ownerId: z.number().int().positive().optional(),
        note: z.string().max(1000).nullable().optional(),
      }),
    );
    return c.json(await changeDeal(db, c.get("me"), Number(c.req.param("id")), body));
  });
  app.post("/api/crm/deals/:id/close", async (c) => {
    const body = await readBody(
      c,
      z.object({ won: z.boolean(), lostReason: z.string().max(300).nullable().optional(), orderId: z.number().int().positive().nullable().optional() }),
    );
    return c.json(await closeDeal(db, c.get("me"), Number(c.req.param("id")), body));
  });
  app.post("/api/crm/deals/:id/reopen", async (c) => c.json(await reopenDeal(db, c.get("me"), Number(c.req.param("id")))));
  app.post("/api/crm/deal-targets", async (c) => {
    const body = await readBody(c, z.object({ personId: z.number().int().positive(), amount: money }));
    return c.json(await setDealTarget(db, c.get("me"), body.personId, body.amount));
  });
}
