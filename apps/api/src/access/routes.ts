// Admin > Roles & permissions (5 Dec 2026): who may do each action, per role, changed by the
// company's Admin. Guardrails: the Admin keeps sign-in security; no action is left to nobody;
// every change is logged in words ("Finance loses: Write the books").

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { logActivity, whereFrom } from "../audit/activity";
import type { Database } from "../db/index";
import { allow, type Env, lookingOnly, Refusal, readBody } from "../http";
import { isRole, ROLE_LABEL, ROLES, type Role } from "../people/roles";
import type { AccessPage, Me } from "../types";
import { ACCESS_ACTIONS, ACCESS_MODULES, type AccessAction } from "./catalogue";
import { companyRules, loadAccessRules } from "./rules";

const READERS: Role[] = ["admin", "ceo"];
const CHANGERS: Role[] = ["admin"];

/** The Admin always keeps sign-in security and this page itself. */
const lockedOf = (action: AccessAction): Role[] =>
  action.module === "Accounts & sign-in" && action.roles?.includes("admin") ? ["admin"] : [];

const now = (action: AccessAction): Role[] | null =>
  action.roles === null ? null : [...(companyRules().get(action.key) ?? action.roles)];

export async function accessPage(db: Database, me: Me): Promise<AccessPage> {
  allow(me, READERS, "see roles and permissions");
  await loadAccessRules(db);
  return {
    roles: ROLES.map((key) => ({ key, label: ROLE_LABEL[key] })),
    modules: [...ACCESS_MODULES],
    actions: ACCESS_ACTIONS.map((one) => ({
      key: one.key,
      label: one.label,
      module: one.module,
      kind: one.kind,
      defaults: one.roles ? [...one.roles] : null,
      roles: now(one),
      locked: lockedOf(one),
    })),
    can: { change: CHANGERS.includes(me.role) && !lookingOnly(me) },
  };
}

/** A role's actions set at once: `grant` holds every action key it may do from now on. */
export async function setRoleAccess(
  db: Database,
  me: Me,
  role: string,
  grant: string[] | "defaults",
  where: { ip: string | null; device: string | null },
): Promise<AccessPage> {
  allow(me, CHANGERS, "change roles and permissions");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  if (!isRole(role)) throw new Refusal(404, "not_found", "No such role.");
  await loadAccessRules(db);
  const asked = grant === "defaults" ? null : new Set(grant);
  const gains: string[] = [];
  const loses: string[] = [];
  const kept: string[] = [];
  const empty: string[] = [];
  const next = new Map<string, Role[] | null>();
  for (const action of ACCESS_ACTIONS) {
    if (action.roles === null) continue;
    const before = now(action) as Role[];
    const had = before.includes(role);
    const wants = asked ? asked.has(action.key) : action.roles.includes(role);
    if (had === wants) continue;
    if (!wants && lockedOf(action).includes(role)) {
      kept.push(action.label);
      continue;
    }
    const after = wants ? [...before, role] : before.filter((one) => one !== role);
    if (!after.length) {
      empty.push(action.label);
      continue;
    }
    (wants ? gains : loses).push(action.label);
    // Back to the code's roles: the rule goes.
    const isDefault = after.length === action.roles.length && after.every((one) => action.roles?.includes(one));
    next.set(action.key, isDefault ? null : after);
  }
  if (kept.length)
    throw new Refusal(400, "invalid", `The Admin always keeps sign-in security: ${kept.slice(0, 3).join(", ")}${kept.length > 3 ? "…" : ""}.`);
  if (empty.length)
    throw new Refusal(
      400,
      "invalid",
      `Nobody could do this any more: ${empty.slice(0, 3).join(", ")}${empty.length > 3 ? ` and ${empty.length - 3} more` : ""}. Give it to another role first.`,
    );
  if (next.size) {
    await db.transaction(async (tx) => {
      for (const [action, roles] of next)
        if (roles === null) await tx.execute(sql`delete from access_rule where action = ${action}`);
        else
          await tx.execute(
            sql`insert into access_rule (action, roles, changed_by) values (${action}, ${`{${roles.join(",")}}`}::text[], ${me.viewedBy?.id ?? me.id})
              on conflict (action) do update set roles = excluded.roles, changed_by = excluded.changed_by, changed_at = now()`,
          );
    });
    await loadAccessRules(db, true);
    const words = [gains.length ? `gains: ${gains.join(", ")}` : "", loses.length ? `loses: ${loses.join(", ")}` : ""].filter(Boolean).join("; ");
    await logActivity(db, {
      kind: "change",
      what: `Roles & permissions: ${ROLE_LABEL[role]} ${words}`,
      doerId: me.viewedBy?.id ?? me.id,
      throughId: me.viewedBy ? me.id : null,
      sessionId: me.sessionId,
      ...where,
    });
  }
  return accessPage(db, me);
}

export function accessRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.get("/api/admin/access", signedIn, async (c) => c.json(await accessPage(db, c.get("me"))));
  app.post("/api/admin/access/:role", signedIn, async (c) => {
    const input = await readBody(c, z.object({ grant: z.array(z.string().max(120)).max(1000) }));
    return c.json(await setRoleAccess(db, c.get("me"), c.req.param("role"), input.grant, whereFrom(c)));
  });
  app.post("/api/admin/access/:role/defaults", signedIn, async (c) =>
    c.json(await setRoleAccess(db, c.get("me"), c.req.param("role"), "defaults", whereFrom(c))),
  );
}

/** Reads the company's rules before any request is answered (once a company). */
export const accessRulesLoaded =
  (db: Database): MiddlewareHandler<Env> =>
  async (_c, next) => {
    await loadAccessRules(db);
    await next();
  };

/** For checks and tests: a role's actions now. */
export const roleActions = (role: Role): string[] =>
  ACCESS_ACTIONS.filter((one) => (now(one) ?? []).includes(role)).map((one) => one.key);
