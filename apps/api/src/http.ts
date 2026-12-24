// What every route shares: the refusal, reading a body, who is asking, who may.

import { extraRolesOf, policyRefusal, roleLabelOf, rolesFor, scopedRolesOf, shadowMode } from "./access/rules";
import { sql } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { z } from "zod";
import { logActivity, whereFrom } from "./audit/activity";
import { SESSION_COOKIE, whoIs } from "./auth/sessions";
import { type Database, uncounted } from "./db/index";
import { ROLE_LABEL, type Role } from "./people/roles";
import type { Me } from "./types";

/** A "no" the person can act on. The message is shown as it is; `field` names the input. */
export class Refusal extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429,
    readonly code: string,
    message: string,
    readonly field?: string,
    /** Every wrong input and its message, when several are wrong at once. */
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export type Env = { Variables: { me: Me; token: string } };

/** Reads a JSON body against a schema; the refusal names the field. */
/** What a check with no words of its own says: the library's ("Too small: expected array to have >=1
 *  items") was shown to whoever saved a purchase order with no line (25 Dec 2026). */
export function plainIssue(issue: { code?: string; origin?: string; minimum?: unknown; maximum?: unknown; message: string; path: PropertyKey[] }): string {
  if (!/^(Invalid|Too small|Too big|Unrecognized)\b/.test(issue.message)) return issue.message;
  const named = [...issue.path].reverse().find((part) => typeof part === "string");
  const what = named ? String(named).replace(/Id$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^qty$/, "quantity") : "form";
  if (typeof named === "string" && /Id$/.test(named)) return `Pick the ${what}.`;
  if (issue.code === "too_small") {
    if (issue.origin === "array") return Number(issue.minimum) > 1 ? `Add at least ${issue.minimum} ${what}.` : what === "lines" || what === "items" ? "Add at least one line." : `Pick at least one of ${what}.`;
    if (issue.origin === "string") return `Fill in the ${what}.`;
    return Number(issue.minimum) === 0 ? `The ${what} must be more than zero.` : `Check the ${what}: ${issue.minimum} or more.`;
  }
  if (issue.code === "too_big") {
    if (issue.origin === "string") return `The ${what} is too long: ${issue.maximum} characters at most.`;
    if (issue.origin === "array") return `Too many in ${what}: ${issue.maximum} at most.`;
    return `Check the ${what}: ${issue.maximum} at most.`;
  }
  return /received (undefined|null)/.test(issue.message) ? `Fill in the ${what}.` : `Check the ${what}.`;
}

export async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  // Every wrong input is named, so a form can mark them all at once.
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const name = issue.path.join(".");
    if (name && !(name in fields)) fields[name] = plainIssue(issue);
  }
  const issue = parsed.error.issues[0];
  const field = issue?.path.join(".") || undefined;
  throw new Refusal(400, "invalid", issue ? plainIssue(issue) : "The request isn't right.", field, fields);
}

/** A whole number from the address (`/things/:id`). */
export function idParam(c: Context, name = "id"): number {
  const value = Number(c.req.param(name));
  if (!Number.isInteger(value) || value <= 0)
    throw new Refusal(404, "not_found", "No such record.");
  return value;
}

/** Routes behind this need a signed-in person; `c.get("me")` is who. */
/** The signed-in check. `onSeen` hears each signed-in request (attendance notes who is working);
 *  it never holds the request up or fails it. */
export function signedInWith(
  db: Database,
  onSeen?: (me: Me) => Promise<void>,
) {
  return createMiddleware<Env>(async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    const me = token ? await whoIs(db, token) : null;
    if (!token || !me) throw new Refusal(401, "signed_out", "Sign in first.");
    // Looking as someone else is reading only: nothing is changed in their name, unless the Admin
    // typed its own password again to act through the account (docs/PLAN.md 34).
    const reading = c.req.method === "GET" || c.req.method === "HEAD";
    const leaving = ["/api/auth/view/back", "/api/auth/logout"].includes(c.req.path);
    const acting = c.req.path.startsWith("/api/auth/act");
    if (me.viewedBy && !reading && !leaving && !acting && !me.acting)
      throw new Refusal(
        403,
        "viewing",
        me.viewedBy.role === "admin"
          ? `Nothing was changed: you are viewing as ${me.name}. Confirm with your own password to make changes as them.`
          : `You are looking as ${me.name}: nothing can be changed. Go back to ${me.viewedBy.name} first.`,
      );
    // A change while acting keeps the acting alive (a press is a press).
    if (me.viewedBy && me.acting && !reading && !acting && me.sessionId)
      await db.execute(sql`update session set acting_seen = now() where id = ${me.sessionId}`);
    // A one-time password opens one thing: choosing their own. (A hidden screen isn't the guard.)
    if (me.mustChangePassword && !["/api/me", "/api/auth/password"].includes(c.req.path))
      throw new Refusal(403, "password_change", "Choose your own password first.");
    // The security policy asks their role to use two-step sign-in (PLAN 45): turning it on, signing
    // out and reading who they are open; nothing else does until it is on.
    if (
      me.twoStepRequired &&
      !["/api/me", "/api/auth/two-step/start", "/api/auth/two-step/confirm", "/api/auth/logout"].includes(c.req.path)
    )
      throw new Refusal(403, "two_step_required", "Your company asks you to turn on two-step sign-in first.");
    c.set("me", me);
    c.set("token", token);
    if (onSeen && !me.viewedBy)
      void uncounted(() => onSeen(me)).catch((error) =>
        console.error("attendance: couldn't note", error),
      );
    await next();
    // Every change, written with who was at the keyboard and through which account. The acting
    // endpoints and the sign-ins write their own lines; a keep-alive is no change.
    if (!reading && !acting && !leaving && c.req.path !== "/api/auth/logout") {
      const status = c.res.status;
      if (status < 400 || status === 403)
        await logActivity(db, {
          kind: "change",
          what: `${status < 400 ? "" : "Refused: "}${c.req.method} ${c.req.path}`,
          doerId: me.viewedBy?.id ?? me.id,
          throughId: me.viewedBy ? me.id : null,
          sessionId: me.sessionId ?? null,
          method: c.req.method,
          path: c.req.path,
          status,
          ...whereFrom(c),
        });
    }
  });
}

/** The Online channel's MedRep works in the office: a MedRep (orders go up the usual line) who
 *  also works the Online desk (leads, Inbox, email, patients). */
export const officeMedrep = (me: Me) => me.role === "medrep" && me.channel?.code === "ONLINE";
/** Works the Online desk: its own desk role, or the Online channel's MedRep. */
export const onlineDesk = (me: Me) => me.role === "online" || officeMedrep(me);
export const may = (me: Me, roles: readonly Role[]) =>
  roles.includes(me.role) || (roles.includes("online") && officeMedrep(me));

/** Looking as someone else, and not acting through their account (docs/PLAN.md 34): nothing is
 *  changed. The Admin acting after its own password again changes things as the account. */
export const lookingOnly = (me: Me): boolean => Boolean(me.viewedBy) && !me.acting;

/** Pay and personal records stay shut to anyone only looking as someone, except the Admin, who sees
 *  everything it views (the backend developer, 1 Dec 2026: "I'm admin, I'm able to see it all").
 *  Changing still asks for the Admin's own password first. */
export const privateShut = (me: Me): boolean => lookingOnly(me) && me.viewedBy?.role !== "admin";

/** Whether allow() would let the person do it (for a page's "can" flags), without refusing. */
export function allowedTo(me: Me, code: readonly Role[], what: string): boolean {
  try {
    allow(me, code, what);
    return true;
  } catch {
    return false;
  }
}

/** Refuses unless the person has one of the roles; says who can. */
/** `scoped`: the caller filters what it returns by the person's scope (access/scope.ts), so a role
 *  given over part of the company counts here too; elsewhere only roles over the whole company do. */
export function allow(me: Me, code: readonly Role[], what: string, options: { scoped?: boolean } = {}): void {
  // A policy refusing it now wins over every grant (access/rules.ts, phase D).
  const blocked = shadowMode() ? null : policyRefusal(me, what);
  if (blocked) throw new Refusal(403, "not_allowed", `Not allowed now: ${blocked}.`);
  // The company's own rule for this action, else the code's roles (access/rules.ts, 5 Dec 2026).
  const roles = rolesFor(what, code);
  if (may(me, roles)) return;
  // A role given on top of the seat's (authz.account_role): its permissions add up.
  if (!shadowMode() && [...extraRolesOf(me.id)].some((role) => roles.includes(role))) return;
  if (options.scoped && !shadowMode() && [...scopedRolesOf(me.id)].some((role) => roles.includes(role))) return;
  const who = [...new Set(roles.map((role) => ROLE_LABEL[role] ?? roleLabelOf(role) ?? role))].join(", ") || "nobody";
  throw new Refusal(403, "not_allowed", `Only ${who} can ${what}.`);
}
