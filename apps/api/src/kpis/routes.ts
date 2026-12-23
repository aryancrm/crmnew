// My KPIs' address (the hub's /api/kpi/me): a person's month and, for a lead, their team's; the
// CEO's and the Admin's the company's. ?day= adds that day's sales. And the sales incentives that
// follow the KPI (20 Dec): the CEO's slabs, the month's list, HR's step onto the payroll.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, readBody } from "../http";
import { incentivesPage, sendIncentives, setIncentivePlan } from "./incentives";
import { myKpiPanel } from "./service";

export function kpiRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/kpis/*", signedIn);
  app.get("/api/kpis/me", async (c) =>
    c.json(await myKpiPanel(db, c.get("me"), { month: c.req.query("month"), day: c.req.query("day") })),
  );

  app.use("/api/incentives", signedIn);
  app.use("/api/incentives/*", signedIn);
  app.get("/api/incentives", async (c) => c.json(await incentivesPage(db, c.get("me"), c.req.query("month"))));
  app.post("/api/incentives/plan", async (c) => {
    const input = await readBody(
      c,
      z.object({
        startsOn: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick the month it starts."),
        slabs: z
          .array(
            z.object({
              fromPercent: z.number({ error: "Type the % of target." }).positive("Type the % of target, more than 0.").max(1000),
              salesBps: z.number().int().min(0).max(10_000),
              fixed: z.number().int().min(0).max(100_000_000),
            }),
          )
          .max(20, "Keep it to 20 slabs."),
      }),
    );
    await setIncentivePlan(db, c.get("me"), input);
    return c.json(await incentivesPage(db, c.get("me"), null));
  });
  app.post("/api/incentives/:month/send", async (c) =>
    c.json(await sendIncentives(db, c.get("me"), c.req.param("month"))),
  );
}
