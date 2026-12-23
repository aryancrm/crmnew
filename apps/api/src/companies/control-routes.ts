// Bishnoi One's control panel (/control on the website): the companies on the server, added,
// changed, paused and resumed, and their Admin given a new one-time password. Only for the people
// who run Bishnoi One, on logins of its own: a login ID (any, an email too) and their own password of
// 8 characters or more (Aryan, 26 Nov 2026: no phone code); five wrong tries lock it for 15 minutes.
// A panel login is not a login of any company: it never clashes with one, and it opens no
// company's data.
//
// The first panel login is made with the setup key the server writes in its log on start while
// there is none (whoever can read the server's log runs the server); after that, never again.
//
// More people run Bishnoi One (4 Dec 2026), each on a login of their own with one of two roles:
// - Super Admin: everything here, and the panel's logins (add, change role, new one-time
//   password, switch off, switch on again).
// - Platform Support: sees the companies and the activity, and gives a company's admin a new
//   one-time password; adds, changes, pauses or resumes nothing, and sees no panel logins.
// A new or reset login has a one-time password and must choose its own before anything else.
// Login IDs can change (one's own with the password; anyone's by a Super Admin); sessions stay.
// Nobody changes their own role or switches themselves off, and one Super Admin always stays.

import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { hashPassword, passwordMatches, passwordProblem } from "../auth/password";
import { type Database, rows } from "../db/index";
import { readBody, Refusal } from "../http";
import { freshPassword } from "../org/service";
import type { CompanyList } from "./registry";
import { FEATURE_KEYS, FEATURES, type FeatureKey } from "./context";
import { SWITCHABLE_APPS, type WorkspaceKey, workspaceByKey } from "../auth/workspaces";

export const CONTROL_COOKIE = "bo_control";
const SESSION_HOURS = 12;
const TRIES = 5;
const LOCK_MINUTES = 15;
// Anything without spaces, an email too (4 Dec 2026); kept in small letters.
const LOGIN_ID = /^\S{2,120}$/;

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

export type PanelRole = "super_admin" | "support";
export const PANEL_ROLES: Record<PanelRole, string> = { super_admin: "Super Admin", support: "Platform Support" };
type ControlEnv = { Variables: { controlId: number; controlRole: PanelRole; mustChange: boolean } };
type PanelPerson = {
  id: number;
  loginId: string;
  name: string;
  passwordHash: string;
  active: boolean;
  role: PanelRole;
  mustChange: boolean;
  failedTries: number;
  /** Locked for a while after too many wrong tries (worked out by the database's clock). */
  locked: boolean;
};

const PERSON = sql`id::int as id, login_id as "loginId", name, password_hash as "passwordHash",
  active, role, must_change_password as "mustChange", failed_tries as "failedTries",
  coalesce(locked_until > now(), false) as locked`;
const ME = sql`p.login_id as "loginId", p.name, p.role, p.must_change_password as "mustChange"`;
type PanelMe = { loginId: string; name: string; role: PanelRole; mustChange: boolean };

export function controlRoutes(control: Database, list: CompanyList, options: { secure: boolean }) {
  const app = new Hono<ControlEnv>();
  app.use("/api/control/*", secureHeaders());

  // ---- The first panel login: the setup key from the server's log ----
  let setupKey: string | null = null;
  let setupWrong = { tries: 0, until: 0 };

  async function anyActive(): Promise<boolean> {
    const [found] = await rows(control, sql`select 1 as one from control_person where active limit 1`);
    return !!found;
  }

  /** Written in the log while nobody can sign in to the panel (on start, and checked again here). */
  async function announceSetup(): Promise<string | null> {
    if (await anyActive()) {
      setupKey = null;
      return null;
    }
    setupKey ??= randomBytes(12).toString("base64url");
    console.log(
      `control panel: no panel login yet. Open /control on the website and use this setup key to make the first one: ${setupKey}`,
    );
    return setupKey;
  }

  async function startSession(c: Context<ControlEnv>, personId: number): Promise<void> {
    const token = randomBytes(32).toString("base64url");
    await control.execute(
      sql`insert into control_session (token_hash, person_id, expires_at)
        values (${sha(token)}, ${personId}, now() + make_interval(hours => ${SESSION_HOURS}))`,
    );
    await control.execute(
      sql`update control_person set last_sign_in_at = now(), failed_tries = 0, locked_until = null where id = ${personId}`,
    );
    setCookie(c, CONTROL_COOKIE, token, {
      httpOnly: true,
      secure: options.secure,
      sameSite: "Strict",
      path: "/api/control",
      maxAge: SESSION_HOURS * 60 * 60,
    });
  }

  const signedIn = async (c: Context<ControlEnv>, next: () => Promise<void>) => {
    const token = getCookie(c, CONTROL_COOKIE);
    const [found] = token
      ? await rows<{ id: number; role: PanelRole; mustChange: boolean }>(
          control,
          sql`select p.id::int as id, p.role, p.must_change_password as "mustChange"
            from control_session s join control_person p on p.id = s.person_id
            where s.token_hash = ${sha(token)} and s.expires_at > now() and p.active`,
        )
      : [];
    if (!found) throw new Refusal(401, "signed_out", "Sign in to the control panel.");
    // A one-time password opens nothing until its own password is chosen.
    if (found.mustChange && !c.req.path.endsWith("/api/control/password"))
      throw new Refusal(403, "must_change_password", "Choose your own password first.");
    c.set("controlId", found.id);
    c.set("controlRole", found.role);
    c.set("mustChange", found.mustChange);
    await next();
  };

  /** Only a Super Admin goes on. */
  const superAdmin = async (c: Context<ControlEnv>, next: () => Promise<void>) => {
    if (c.get("controlRole") !== "super_admin") throw new Refusal(403, "forbidden", "Only a Super Admin can do this.");
    await next();
  };

  app.onError((error, c) => {
    if (error instanceof Refusal)
      return c.json(
        { error: { code: error.code, message: error.message, ...(error.field ? { field: error.field } : {}), ...(error.fields ? { fields: error.fields } : {}) } },
        error.status,
      );
    console.error("[control]", error);
    return c.json({ error: { code: "internal", message: "Something went wrong on the server." } }, 500);
  });

  // ---- Who is here ----
  app.get("/api/control/me", async (c) => {
    c.header("cache-control", "no-store");
    const token = getCookie(c, CONTROL_COOKIE);
    const [me] = token
      ? await rows<PanelMe>(
          control,
          sql`select ${ME} from control_session s join control_person p on p.id = s.person_id
            where s.token_hash = ${sha(token)} and s.expires_at > now() and p.active`,
        )
      : [];
    return c.json({ me: me ?? null, setup: !(await anyActive()) });
  });

  // ---- The first panel login ----
  app.post("/api/control/setup", async (c) => {
    const input = await readBody(
      c,
      z.object({
        key: z.string().trim().min(1, "Type the setup key from the server's log.").max(100),
        loginId: z.string().trim().toLowerCase().regex(LOGIN_ID, "2 to 120 characters, no spaces."),
        name: z.string().trim().min(1, "Type your name.").max(80),
        // Aryan, 26 Nov: "the normal 6 or 8, not 12".
        password: z.string().min(8, "Use at least 8 characters.").max(200),
      }),
    );
    if (await anyActive()) throw new Refusal(409, "done", "The control panel is set up already: sign in.");
    if (Date.now() < setupWrong.until) throw new Refusal(429, "locked", "Too many wrong setup keys. Try again in 15 minutes.");
    if (!setupKey || input.key !== setupKey) {
      setupWrong = { tries: setupWrong.tries + 1, until: setupWrong.tries + 1 >= TRIES ? Date.now() + LOCK_MINUTES * 60_000 : 0 };
      if (setupWrong.until) setupWrong.tries = 0;
      throw new Refusal(400, "wrong_key", "That isn't the setup key in the server's log.", "key");
    }
    const problem = passwordProblem(input.password);
    if (problem) throw new Refusal(400, "invalid", problem, "password");
    // An earlier setup that never finished is replaced.
    await control.execute(sql`delete from control_person where not active and deactivated_at is null and login_id = ${input.loginId}`);
    const [made] = await rows<{ id: number }>(
      control,
      sql`insert into control_person (login_id, name, password_hash, active)
        values (${input.loginId}, ${input.name}, ${await hashPassword(input.password)}, true)
        returning id::int as id`,
    );
    setupKey = null;
    await list.event(made?.id as number, null, "panel_login_made", { loginId: input.loginId });
    await startSession(c, made?.id as number);
    c.header("cache-control", "no-store");
    return c.json({ me: { loginId: input.loginId, name: input.name, role: "super_admin", mustChange: false } });
  });

  // ---- Signing in: the login ID and the password (no phone code: Aryan, 26 Nov) ----
  app.post("/api/control/login", async (c) => {
    const input = await readBody(
      c,
      z.object({
        loginId: z.string().trim().toLowerCase().min(1, "Type your login ID.").max(120),
        password: z.string().min(1, "Type your password.").max(200),
      }),
    );
    const wrong = new Refusal(401, "wrong_login", "Wrong login ID or password.");
    const [person] = await rows<PanelPerson>(control, sql`select ${PERSON} from control_person where login_id = ${input.loginId}`);
    if (!person?.active) {
      // As long as a real check, so a wrong ID can't be told from a wrong password.
      await passwordMatches(input.password, "scrypt$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA").catch(() => false);
      throw wrong;
    }
    if (person.locked)
      throw new Refusal(429, "locked", `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes.`);
    // The try is counted before it is checked: tries sent together can't beat the lock.
    // A lock that has run out starts the count again: without that the sixth try, even with the
    // right password, was refused for good (the audit of 22 Dec 2026, C3).
    const [counted] = await rows<{ tries: number }>(
      control,
      sql`update control_person set
          failed_tries = case when locked_until is not null and locked_until <= now() then 1 else failed_tries + 1 end,
          locked_until = case when locked_until is not null and locked_until <= now() then null
            when failed_tries + 1 >= ${TRIES} then now() + make_interval(mins => ${LOCK_MINUTES}) else locked_until end
        where id = ${person.id} returning failed_tries as tries`,
    );
    if ((counted?.tries ?? 0) > TRIES) throw new Refusal(429, "locked", `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes.`);
    if (!(await passwordMatches(input.password, person.passwordHash))) throw wrong;
    await startSession(c, person.id);
    await list.event(person.id, null, "signed_in");
    return c.json({ me: { loginId: person.loginId, name: person.name, role: person.role, mustChange: person.mustChange } });
  });

  app.post("/api/control/logout", async (c) => {
    const token = getCookie(c, CONTROL_COOKIE);
    if (token) await control.execute(sql`delete from control_session where token_hash = ${sha(token)}`);
    deleteCookie(c, CONTROL_COOKIE, { path: "/api/control" });
    return c.json({ ok: true });
  });

  // ---- The companies ----
  app.get("/api/control/companies", signedIn, async (c) => {
    c.header("cache-control", "no-store");
    const all = await list.rows();
    const out = [];
    for (const row of all) {
      const one = list.byOrgId(row.orgId);
      let people: number | null = null;
      let loginId: string | null = null;
      if (one) {
        const [counted] = await rows<{ n: number }>(one.db, sql`select count(*)::int as n from person where active`);
        people = counted?.n ?? 0;
        loginId = (await list.adminOf(one))?.login ?? null;
      }
      out.push({
        orgId: row.orgId,
        name: row.name,
        code: row.code,
        loginDomain: row.loginDomain,
        home: row.database === null,
        pausedAt: row.pausedAt,
        pausedReason: row.pausedReason,
        createdAt: row.createdAt,
        running: !!one,
        problem: list.brokenWhy(row.orgId),
        features: row.features ?? [],
        appsOff: row.appsOff ?? [],
        people,
        loginId,
      });
    }
    return c.json({ companies: out });
  });

  app.post("/api/control/companies", signedIn, superAdmin, async (c) => {
    const input = await readBody(
      c,
      z.object({
        name: z.string().trim().min(1, "Give the company's name.").max(120),
        code: z.string().trim().toUpperCase().min(2, "2 to 8 capital letters or digits, like GM.").max(8, "2 to 8 capital letters or digits, like GM."),
        loginId: z.string().trim().toLowerCase().min(3, "Type its login ID: an email, like info@getmeds.ph.").max(120),
        copyStockFrom: z.string().trim().regex(/^[1-9][0-9]{5}$/).nullable().optional(),
        domain: z.string().trim().toLowerCase().max(120).nullable().optional(),
      }),
    );
    const made = await list.add(input, c.get("controlId"));
    c.header("cache-control", "no-store");
    return c.json({
      orgId: made.company.ref.orgId,
      name: made.company.ref.name,
      loginId: made.loginId,
      password: made.password,
      stock: made.stock,
    });
  });

  app.patch("/api/control/companies/:orgId", signedIn, superAdmin, async (c) => {
    const input = await readBody(
      c,
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        code: z.string().trim().toUpperCase().optional(),
        loginId: z.string().trim().toLowerCase().max(120).optional(),
        domain: z.string().trim().toLowerCase().max(120).nullable().optional(),
      }),
    );
    const one = await list.change((c.req.param("orgId") ?? ""), input, c.get("controlId"));
    return c.json({ orgId: one.ref.orgId, name: one.ref.name, code: one.ref.code, loginId: (await list.adminOf(one))?.login ?? null });
  });

  app.post("/api/control/companies/:orgId/pause", signedIn, superAdmin, async (c) => {
    const input = await readBody(c, z.object({ reason: z.string().trim().max(300).default("") }));
    await list.pause((c.req.param("orgId") ?? ""), input.reason, c.get("controlId"));
    return c.json({ ok: true });
  });

  app.post("/api/control/companies/:orgId/resume", signedIn, superAdmin, async (c) => {
    await list.resume((c.req.param("orgId") ?? ""), c.get("controlId"));
    return c.json({ ok: true });
  });

  // An extra switched on or off for a company (context.ts FEATURES): PAP is ours, not every company's.
  app.get("/api/control/features", signedIn, (c) => c.json({ features: FEATURES }));
  app.post("/api/control/companies/:orgId/features", signedIn, superAdmin, async (c) => {
    const input = await readBody(c, z.object({ key: z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]), on: z.boolean() }));
    const one = await list.setFeature(c.req.param("orgId") ?? "", input.key, input.on, c.get("controlId"));
    return c.json({ orgId: one.ref.orgId, features: one.ref.features ?? [] });
  });

  // An app switched on or off for a company (PLAN 51): a company has only the apps it pays for.
  app.get("/api/control/apps", signedIn, (c) =>
    c.json({ apps: SWITCHABLE_APPS.map((key) => ({ key, label: workspaceByKey(key)?.label ?? key })) }),
  );
  app.post("/api/control/companies/:orgId/apps", signedIn, superAdmin, async (c) => {
    const input = await readBody(c, z.object({ key: z.enum(SWITCHABLE_APPS as [WorkspaceKey, ...WorkspaceKey[]]), on: z.boolean() }));
    const one = await list.setApp(c.req.param("orgId") ?? "", input.key, input.on, c.get("controlId"));
    return c.json({ orgId: one.ref.orgId, appsOff: one.ref.appsOff ?? [] });
  });

  app.post("/api/control/companies/:orgId/admin-password", signedIn, async (c) => {
    const given = await list.newAdminPassword((c.req.param("orgId") ?? ""), c.get("controlId"));
    c.header("cache-control", "no-store");
    return c.json(given);
  });

  app.get("/api/control/events", signedIn, async (c) => {
    const orgId = c.req.query("company") ?? null;
    const found = await rows(
      control,
      sql`select e.id::int as id, e.at, e.what, e.detail, p.name as "by", co.name as company, co.org_id as "orgId"
        from control_event e left join control_person p on p.id = e.person_id left join company co on co.id = e.company_id
        where (${orgId}::text is null or co.org_id = ${orgId})
        order by e.at desc, e.id desc limit 100`,
    );
    return c.json({ events: found });
  });

  // ---- One's own password ----
  app.post("/api/control/password", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({
        current: z.string().min(1, "Type your current password.").max(200),
        password: z.string().min(8, "Use at least 8 characters.").max(200),
      }),
    );
    const id = c.get("controlId");
    const [person] = await rows<PanelPerson>(control, sql`select ${PERSON} from control_person where id = ${id}`);
    if (!person || !(await passwordMatches(input.current, person.passwordHash)))
      throw new Refusal(400, "wrong_password", "That isn't your current password.", "current");
    if (input.password === input.current) throw new Refusal(400, "invalid", "Choose a password different from the current one.", "password");
    const problem = passwordProblem(input.password);
    if (problem) throw new Refusal(400, "invalid", problem, "password");
    await control.execute(
      sql`update control_person set password_hash = ${await hashPassword(input.password)}, must_change_password = false where id = ${id}`,
    );
    // Every other sign-in of this login ends; this one stays.
    const token = getCookie(c, CONTROL_COOKIE) ?? "";
    await control.execute(sql`delete from control_session where person_id = ${id} and token_hash <> ${sha(token)}`);
    await list.event(id, null, "password_changed");
    return c.json({ ok: true });
  });

  /** A login ID nobody else has (a switched-off login keeps its ID). */
  async function freeLoginId(loginId: string, notId: number) {
    const [taken] = await rows(
      control,
      sql`select 1 as one from control_person where login_id = ${loginId} and id <> ${notId} and (active or deactivated_at is not null)`,
    );
    if (taken) throw new Refusal(409, "taken", "That login ID is already used.", "loginId");
    await control.execute(sql`delete from control_person where not active and deactivated_at is null and login_id = ${loginId}`);
  }

  // ---- One's own login ID (with the password, as a password change is) ----
  app.post("/api/control/login-id", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({ loginId: z.string().trim().toLowerCase().regex(LOGIN_ID, "2 to 120 characters, no spaces."), current: z.string().min(1, "Type your password.").max(200) }),
    );
    const id = c.get("controlId");
    const [person] = await rows<PanelPerson>(control, sql`select ${PERSON} from control_person where id = ${id}`);
    if (!person || !(await passwordMatches(input.current, person.passwordHash)))
      throw new Refusal(400, "wrong_password", "That isn't your password.", "current");
    if (input.loginId === person.loginId) return c.json({ loginId: person.loginId });
    await freeLoginId(input.loginId, id);
    await control.execute(sql`update control_person set login_id = ${input.loginId} where id = ${id}`);
    await list.event(id, null, "login_id_changed", { from: person.loginId, to: input.loginId });
    return c.json({ loginId: input.loginId });
  });

  // ---- The panel's logins (Super Admin only) ----
  const TEAM = sql`id::int as id, login_id as "loginId", name, role, active, must_change_password as "mustChange",
    coalesce(locked_until > now(), false) as locked, deactivated_at as "deactivatedAt", created_at as "createdAt",
    last_sign_in_at as "lastSignInAt"`;
  type Member = { id: number; loginId: string; name: string; role: PanelRole; active: boolean };
  const roleSchema = z.enum(["super_admin", "support"], { message: "Pick Super Admin or Platform Support." });

  async function memberOf(c: Context<ControlEnv>): Promise<Member> {
    const id = Number(c.req.param("id"));
    const [one] = Number.isInteger(id)
      ? await rows<Member>(control, sql`select ${TEAM} from control_person where id = ${id} and (active or deactivated_at is not null)`)
      : [];
    if (!one) throw new Refusal(404, "not_found", "There is no such login.");
    return one;
  }
  const notSelf = (c: Context<ControlEnv>, one: Member, what: string) => {
    if (one.id === c.get("controlId")) throw new Refusal(409, "self", `You can't ${what} yourself. Ask another Super Admin.`);
  };
  /** Never the last Super Admin: someone must always be able to run the panel. */
  async function keepsASuperAdmin(one: Member) {
    if (one.role !== "super_admin" || !one.active) return;
    const [left] = await rows<{ n: number }>(
      control,
      sql`select count(*)::int as n from control_person where active and role = 'super_admin' and id <> ${one.id}`,
    );
    if (!left?.n) throw new Refusal(409, "last_super_admin", "There must always be at least one Super Admin.");
  }

  app.get("/api/control/team", signedIn, superAdmin, async (c) => {
    c.header("cache-control", "no-store");
    const people = await rows(
      control,
      sql`select ${TEAM} from control_person where active or deactivated_at is not null order by active desc, name`,
    );
    return c.json({ team: people });
  });

  app.post("/api/control/team", signedIn, superAdmin, async (c) => {
    const input = await readBody(
      c,
      z.object({
        name: z.string().trim().min(1, "Type their name.").max(80),
        loginId: z.string().trim().toLowerCase().regex(LOGIN_ID, "2 to 120 characters, no spaces."),
        role: roleSchema,
      }),
    );
    await freeLoginId(input.loginId, 0);
    const password = freshPassword();
    const [made] = await rows<{ id: number }>(
      control,
      sql`insert into control_person (login_id, name, password_hash, active, role, must_change_password, made_by)
        values (${input.loginId}, ${input.name}, ${await hashPassword(password)}, true, ${input.role}, true, ${c.get("controlId")})
        returning id::int as id`,
    );
    await list.event(c.get("controlId"), null, "team_added", { loginId: input.loginId, name: input.name, role: input.role });
    c.header("cache-control", "no-store");
    return c.json({ id: made?.id, loginId: input.loginId, password });
  });

  app.patch("/api/control/team/:id", signedIn, superAdmin, async (c) => {
    const input = await readBody(
      c,
      z.object({
        name: z.string().trim().min(1, "Type their name.").max(80).optional(),
        loginId: z.string().trim().toLowerCase().regex(LOGIN_ID, "2 to 120 characters, no spaces.").optional(),
        role: roleSchema.optional(),
      }),
    );
    const one = await memberOf(c);
    const changed: Record<string, unknown> = {};
    if (input.role && input.role !== one.role) {
      notSelf(c, one, "change the role of");
      await keepsASuperAdmin(one);
      changed.role = input.role;
    }
    if (input.name && input.name !== one.name) changed.name = input.name;
    if (input.loginId && input.loginId !== one.loginId) {
      await freeLoginId(input.loginId, one.id);
      changed.loginId = input.loginId;
    }
    if (!Object.keys(changed).length) return c.json({ ok: true });
    await control.execute(
      sql`update control_person set name = ${input.name ?? one.name}, role = ${(changed.role as PanelRole) ?? one.role},
        login_id = ${(changed.loginId as string) ?? one.loginId} where id = ${one.id}`,
    );
    await list.event(c.get("controlId"), null, "team_changed", { of: one.loginId, ...changed });
    return c.json({ ok: true });
  });

  app.post("/api/control/team/:id/password", signedIn, superAdmin, async (c) => {
    const one = await memberOf(c);
    notSelf(c, one, "reset the password of");
    if (!one.active) throw new Refusal(409, "off", "Switch this login on first.");
    const password = freshPassword();
    await control.execute(
      sql`update control_person set password_hash = ${await hashPassword(password)}, must_change_password = true,
        failed_tries = 0, locked_until = null where id = ${one.id}`,
    );
    await control.execute(sql`delete from control_session where person_id = ${one.id}`);
    await list.event(c.get("controlId"), null, "team_password", { loginId: one.loginId });
    c.header("cache-control", "no-store");
    return c.json({ loginId: one.loginId, password });
  });

  app.post("/api/control/team/:id/deactivate", signedIn, superAdmin, async (c) => {
    const one = await memberOf(c);
    notSelf(c, one, "switch off");
    if (!one.active) return c.json({ ok: true });
    await keepsASuperAdmin(one);
    await control.execute(sql`update control_person set active = false, deactivated_at = now() where id = ${one.id}`);
    await control.execute(sql`delete from control_session where person_id = ${one.id}`);
    await list.event(c.get("controlId"), null, "team_deactivated", { loginId: one.loginId });
    return c.json({ ok: true });
  });

  app.post("/api/control/team/:id/reactivate", signedIn, superAdmin, async (c) => {
    const one = await memberOf(c);
    if (one.active) return c.json({ ok: true });
    // Back with a new one-time password: the old one may be known to whoever it was taken from.
    const password = freshPassword();
    await control.execute(
      sql`update control_person set active = true, deactivated_at = null, password_hash = ${await hashPassword(password)},
        must_change_password = true, failed_tries = 0, locked_until = null where id = ${one.id}`,
    );
    await list.event(c.get("controlId"), null, "team_reactivated", { loginId: one.loginId });
    c.header("cache-control", "no-store");
    return c.json({ loginId: one.loginId, password });
  });

  return { app, announceSetup };
}
