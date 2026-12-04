// Admin > Roles & permissions (5 Dec 2026): who may do each action, per role, changed by the
// company's Admin. Since phase A it reads and writes `authz`: a role's permissions are its own
// permission set ("role:finance"). Guardrails: the Admin keeps sign-in security; no action is left
// to nobody; only the Admin changes it; every change is one transaction with its line in
// authz.change_log and the activity log, and the rules' version goes up.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { logActivity, whereFrom } from "../audit/activity";
import { type Database, rows } from "../db/index";
import { allow, type Env, lookingOnly, Refusal, readBody } from "../http";
import { isRole, ROLE_LABEL, ROLES, type Role } from "../people/roles";
import type { AccessPage, Me } from "../types";
import { ACCESS_ACTIONS, ACCESS_MODULES, type AccessAction } from "./catalogue";
import { holdersOf, loadAccessRules } from "./rules";
import { systemSetCode } from "./sync";

const READERS: Role[] = ["admin", "ceo"];
const CHANGERS: Role[] = ["admin"];

/** The Admin always keeps sign-in security and this page itself. */
const lockedOf = (action: AccessAction): Role[] =>
  action.module === "Accounts & sign-in" && action.roles?.includes("admin") ? ["admin"] : [];

const holders = (action: AccessAction): Role[] | null =>
  action.roles === null ? null : ROLES.filter((role) => holdersOf(action.code).has(role));

export async function accessPage(db: Database, me: Me): Promise<AccessPage> {
  allow(me, READERS, "see roles and permissions");
  await loadAccessRules(db);
  return {
    roles: ROLES.map((key) => ({ key, label: ROLE_LABEL[key] })),
    modules: [...ACCESS_MODULES],
    actions: ACCESS_ACTIONS.map((one) => ({
      key: one.key,
      code: one.code,
      label: one.label,
      module: one.module,
      kind: one.kind,
      defaults: one.roles ? [...one.roles] : null,
      roles: holders(one),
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
  await loadAccessRules(db, true);
  const asked = grant === "defaults" ? null : new Set(grant);
  const gains: AccessAction[] = [];
  const loses: AccessAction[] = [];
  const kept: string[] = [];
  const empty: string[] = [];
  for (const action of ACCESS_ACTIONS) {
    if (action.roles === null) continue;
    const before = holders(action) as Role[];
    const had = before.includes(role);
    const wants = asked ? asked.has(action.key) : action.roles.includes(role);
    if (had === wants) continue;
    if (!wants && lockedOf(action).includes(role)) {
      kept.push(action.label);
      continue;
    }
    if (!wants && before.length === 1) {
      empty.push(action.label);
      continue;
    }
    (wants ? gains : loses).push(action);
  }
  if (kept.length)
    throw new Refusal(400, "invalid", `The Admin always keeps sign-in security: ${kept.slice(0, 3).join(", ")}${kept.length > 3 ? "…" : ""}.`);
  if (empty.length)
    throw new Refusal(
      400,
      "invalid",
      `Nobody could do this any more: ${empty.slice(0, 3).join(", ")}${empty.length > 3 ? ` and ${empty.length - 3} more` : ""}. Give it to another role first.`,
    );
  if (gains.length || loses.length) {
    const words = [
      gains.length ? `gains: ${gains.map((one) => one.label).join(", ")}` : "",
      loses.length ? `loses: ${loses.map((one) => one.label).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    const by = me.viewedBy?.id ?? me.id;
    const through = me.viewedBy ? me.id : null;
    await db.transaction(async (tx) => {
      const [set] = await rows<{ id: number }>(tx, sql`select id::int as id from authz.permission_set where code = ${systemSetCode(role)}`);
      if (!set) throw new Refusal(409, "not_ready", "This role's permissions aren't set up yet. Try again.");
      for (const one of gains)
        await tx.execute(sql`insert into authz.permission_set_item (set_id, permission) values (${set.id}, ${one.code}) on conflict do nothing`);
      for (const one of loses) await tx.execute(sql`delete from authz.permission_set_item where set_id = ${set.id} and permission = ${one.code}`);
      await tx.execute(
        sql`insert into authz.change_log (by_person, through, what, detail)
          values (${by}, ${through}, ${`${ROLE_LABEL[role]} ${words}`},
            ${JSON.stringify({ role, set: systemSetCode(role), gains: gains.map((one) => one.code), loses: loses.map((one) => one.code) })}::jsonb)`,
      );
      await tx.execute(sql`update authz.state set version = version + 1`);
    });
    await loadAccessRules(db, true);
    await logActivity(db, {
      kind: "change",
      what: `Roles & permissions: ${ROLE_LABEL[role]} ${words}`,
      doerId: by,
      throughId: through,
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

/** Reads the company's rules before any request is answered (and again when they changed). */
export const accessRulesLoaded =
  (db: Database): MiddlewareHandler<Env> =>
  async (_c, next) => {
    await loadAccessRules(db);
    await next();
  };
