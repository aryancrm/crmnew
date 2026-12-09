// The report maker's addresses (docs/PLAN.md 39): what can be reported on, a report run, its
// file, the kept reports and the stars. Every call checks the role again in reports/builder.ts.

import type { Hono, MiddlewareHandler } from "hono";
import type { Database } from "../db/index";
import type { Env } from "../http";
import { Refusal } from "../http";
import { removeReport, reportCatalog, reportFind, reportChoices, reportFile, reportStars, runReport, savedReport, savedReports, saveReport, setReportStar } from "./builder";

const idOf = (value: string) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new Refusal(404, "not_found", "No such report.");
  return id;
};

export function reportRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/report-maker/*", signedIn);
  app.get("/api/report-maker/catalog", (c) => c.json(reportCatalog(c.get("me"))));
  app.get("/api/report-maker/find", async (c) => c.json(await reportFind(db, c.get("me"), c.req.query("q"))));
  app.get("/api/report-maker/choices", async (c) => c.json(await reportChoices(db, c.get("me"), { source: c.req.query("source"), field: c.req.query("field") })));
  app.post("/api/report-maker/run", async (c) => c.json(await runReport(db, c.get("me"), await c.req.json().catch(() => ({})))));
  app.post("/api/report-maker/file", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { ask?: unknown; format?: unknown; name?: unknown };
    const made = await reportFile(db, c.get("me"), body.ask, body.format === "csv" ? "csv" : "xlsx", String(body.name ?? ""));
    return c.body((typeof made.body === "string" ? made.body : new Uint8Array(made.body)) as never, 200, { "content-type": made.type, "content-disposition": `attachment; filename="${made.file}"` });
  });
  app.get("/api/report-maker/saved", async (c) => c.json(await savedReports(db, c.get("me"))));
  app.post("/api/report-maker/saved", async (c) => c.json(await saveReport(db, c.get("me"), await c.req.json().catch(() => ({}))), 201));
  app.get("/api/report-maker/saved/:id", async (c) => c.json(await savedReport(db, c.get("me"), idOf(c.req.param("id")))));
  app.post("/api/report-maker/saved/:id", async (c) => c.json(await saveReport(db, c.get("me"), await c.req.json().catch(() => ({})), idOf(c.req.param("id")))));
  app.post("/api/report-maker/saved/:id/remove", async (c) => c.json(await removeReport(db, c.get("me"), idOf(c.req.param("id")))));
  app.get("/api/report-maker/stars", async (c) => c.json(await reportStars(db, c.get("me"))));
  app.post("/api/report-maker/stars", async (c) => c.json(await setReportStar(db, c.get("me"), await c.req.json().catch(() => ({})))));
}
