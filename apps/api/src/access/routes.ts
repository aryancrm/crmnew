// The engine's middleware (5 Dec 2026): each company's rules are read before a request is answered,
// and again when they changed (access/rules.ts). The administration itself is access/admin.ts.

import type { MiddlewareHandler } from "hono";
import type { Database } from "../db/index";
import type { Env } from "../http";
import { loadAccessRules } from "./rules";

export const accessRulesLoaded =
  (db: Database): MiddlewareHandler<Env> =>
  async (_c, next) => {
    await loadAccessRules(db);
    await next();
  };
