// Each app's settings (PLAN 45): read by its screens, changed by the Admin or the app's admin.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, idParam, readBody, Refusal } from "../http";
import { CONDITION_OPS, SETTING_APPS, type SettingApp } from "./model";
import { appConfig, canManage, retireRule, saveFieldSettings, saveOption, saveRule } from "./service";

const appOf = (raw: string): SettingApp => {
  if (!(SETTING_APPS as readonly string[]).includes(raw)) throw new Refusal(404, "not_found", "That app has no settings here yet.");
  return raw as SettingApp;
};

const fieldsInput = z.record(z.string(), z.object({ required: z.boolean().optional(), hidden: z.boolean().optional() }));

const optionInput = z.object({
  list: z.string().min(1).max(40),
  value: z.string().max(80),
  label: z.string().max(80).nullish(),
  sort: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().optional(),
});

const ruleInput = z.object({
  kind: z.enum(["layout", "validation"]),
  name: z.string().max(120),
  active: z.boolean(),
  sort: z.number().int().min(0).max(10_000),
  conditions: z.object({
    match: z.enum(["all", "any"]),
    conditions: z
      .array(
        z.object({
          field: z.string().min(1).max(60),
          op: z.enum(CONDITION_OPS),
          value: z.union([z.string().max(300), z.number(), z.array(z.string().max(120)).max(50)]).nullish(),
        }),
      )
      .max(10, "Ten conditions at most."),
  }),
  actions: z.union([
    z.object({ message: z.string().max(300) }),
    z.object({
      show: z.array(z.string().max(60)).max(30).optional(),
      hide: z.array(z.string().max(60)).max(30).optional(),
      require: z.array(z.string().max(60)).max(30).optional(),
    }),
  ]),
});

export function appSettingsRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.use("/api/app-settings/*", signedIn);

  app.get("/api/app-settings/:app", async (c) => {
    const which = appOf(c.req.param("app"));
    return c.json({ ...(await appConfig(db, which)), canManage: canManage(c.get("me"), which) });
  });

  app.post("/api/app-settings/:app/fields", async (c) => {
    await saveFieldSettings(db, c.get("me"), appOf(c.req.param("app")), await readBody(c, fieldsInput));
    return c.json({ ok: true });
  });

  app.post("/api/app-settings/:app/options", async (c) => {
    await saveOption(db, c.get("me"), appOf(c.req.param("app")), await readBody(c, optionInput));
    return c.json({ ok: true });
  });

  app.post("/api/app-settings/:app/rules", async (c) => {
    const id = await saveRule(db, c.get("me"), appOf(c.req.param("app")), await readBody(c, ruleInput));
    return c.json({ id });
  });

  app.patch("/api/app-settings/:app/rules/:id", async (c) => {
    const id = await saveRule(db, c.get("me"), appOf(c.req.param("app")), { ...(await readBody(c, ruleInput)), id: idParam(c) });
    return c.json({ id });
  });

  app.post("/api/app-settings/:app/rules/:id/retire", async (c) => {
    await retireRule(db, c.get("me"), appOf(c.req.param("app")), idParam(c));
    return c.json({ ok: true });
  });
}
