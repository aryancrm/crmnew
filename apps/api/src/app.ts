// The API. Every route answers JSON; every refusal is { error: { code, message, field? } }.

import { nudgeCatalog } from "./online/catalog";
import { marketingRoutes } from "./marketing/routes";
import { keepAreaNames } from "./places/area-names";
import { createMiddleware } from "hono/factory";
import { companyAppsOff, companyFeatures, companyNow, otherCompanies } from "./companies/context";
import { ORG_COOKIE } from "./companies/router";
import { decisionRoutes } from "./decisions/routes";
import { sampleRoutes } from "./samples/routes";
import { complaintRoutes } from "./complaints/routes";
import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { accountEvent } from "./account/events";
import { accountRoutes } from "./account/routes";
import { signUpRoutes } from "./account/sign-up-routes";
import { ACT_MAX_HOURS, logActivity, whereFrom } from "./audit/activity";
import { deviceCookie, deviceMark, passwordGuard } from "./auth/guard";
import { localOpenRoutes } from "./auth/local-open";
import { makeTicket, readTicket, spendTicket, twoStepOn, useCode } from "./auth/two-step";
import { hashPassword, passwordMatches, passwordProblem } from "./auth/password";
import { DOOR_KEYS, doorKey, ownWorkspace, type WorkspaceKey, workspaceByKey } from "./auth/workspaces";
import type { Role } from "./people/roles";
import {
  BACK_COOKIE,
  DAY_SESSION_ROLES,
  MAX_ACCOUNTS,
  MORE_COOKIE,
  endOfWorkingDay,
  endOtherSessions,
  endSession,
  SESSION_COOKIE,
  SESSION_DAYS,
  sessionOf,
  startSession,
  whoIs,
} from "./auth/sessions";
import { checkRoutes } from "./checks/routes";
import { crmRoutes } from "./crm/routes";
import { customerRoutes } from "./customers/routes";
import { countQueries, type Database, rows, uncounted } from "./db/index";
import { person, session } from "./db/schema";
import { dispatchRoutes } from "./dispatch/routes";
import { fieldRoutes } from "./field/routes";
import { financeRoutes } from "./finance/routes";
import { accessAdminRoutes } from "./access/admin";
import { authSourceHere } from "./iam/auth-source";
import { centralCheck, centralEvent, centralSessionAlive, linkCentralSession, revokeCentralSession } from "./iam/central-auth";
import { shadowCompare } from "./iam/shadow";
import { accessGovernanceRoutes } from "./access/governance";
import { recycleBinRoutes } from "./access/recycle-bin";
import { accessRemoveRoutes } from "./access/remove";
import { accessRulesLoaded } from "./access/routes";
import { markSeen, startOnSignIn } from "./hr/attendance";
import { hrRoutes } from "./hr/routes";
import { mrRoutes } from "./mr/routes";
import { allow, type Env, idParam, Refusal, readBody, signedInWith } from "./http";
import { inventoryRoutes } from "./inventory/routes";
import { messageRoutes } from "./messages/routes";
import { notifyRoutes } from "./notify/routes";
import { channelRoutes } from "./online/channel-routes";
import { onlineRoutes } from "./online/routes";
import { quotationRoutes } from "./quotations/routes";
import { reportRoutes } from "./reports/routes";
import { orderRoutes } from "./orders/routes";
import { orgRoutes } from "./org/routes";
import { companyChartRoutes } from "./org/company-chart";
import { pickedUnit, teamIds } from "./org/scope";
import { ledUnits, personOfSeatLogin } from "./org/service";
import { overviewRoutes } from "./overview/routes";
import { pointsRoutes } from "./points/routes";
import { purchaseRoutes } from "./purchases/routes";
import { returnRoutes } from "./returns/routes";
import { salesRoutes } from "./sales/routes";
import { speedRoutes } from "./speed/routes";
import { b2bRoutes } from "./b2b/routes";
import { b2cRoutes } from "./b2c/routes";
import { clidpRoutes } from "./clidp/routes";
import { mtRoutes } from "./mt/routes";
import { workLogRoutes } from "./worklog/routes";
import { regulatoryRoutes } from "./regulatory/routes";
import { bookRoutes } from "./books/routes";
import { birRoutes } from "./bir/routes";
import { ocrRoutes } from "./ocr/routes";
import { appSettingsRoutes } from "./app-settings/routes";
import { securityRoutes } from "./security/routes";
import { appAccessRoutes } from "./auth/app-access-routes";
import { opensApp } from "./auth/app-access";
import { hospitalRoutes } from "./hospitals/routes";
import { telesalesRoutes } from "./telesales/routes";
import { tenderFinderDoor, tenderRoutes } from "./tenders/routes";
import { rxRoutes } from "./rx/routes";
import { placeRoutes } from "./places/routes";
import { scoreRoutes } from "./scores/routes";
import { kpiRoutes } from "./kpis/routes";
import { sellerRoutes } from "./sellers/routes";
import { targetRoutes } from "./targets/routes";
import { teamRoutes } from "./team/routes";
import { DUTY_DESKS, type DutyDesk, deskPerson, deskReport, takeFinanceOrder } from "./desks/service";
import { portalDepartment } from "./portal/service";
import type { ApiError, Me } from "./types";
import { securityPolicy } from "./security/rules";
import { safeFileReplies } from "./files/safe-reply";

export type AppOptions = {
  /** The web app's address: allowed to call with the cookie; https makes the cookie Secure. */
  webUrl: string;
  /** A developer's own computer: the sign-in page's list of people to fill the login ID (auth/local-open.ts). */
  localOpen?: boolean;
  /** A one-time data step working as the people (demo/ceo-demo.ts): nobody is marked as in today. */
  quiet?: boolean;
};


const deskParam = (value: string): DutyDesk => {
  if (!DUTY_DESKS.includes(value as DutyDesk)) throw new Refusal(404, "not_found", "No such desk.");
  return value as DutyDesk;
};
// The proxy's own limit (nginx: 50 MB, for photos and papers) holds without the proxy too.
const MB = 1024 * 1024;
const atMost = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: (c) =>
      c.json({ error: { code: "too_large", message: "That is too large to send." } } satisfies ApiError, 413),
  });

/** A password nobody has: what an unknown login is checked against (the audit of 22 Dec 2026, M7). */
const NOBODY = hashPassword(randomUUID());

/** The calls one browser may make in a minute (the audit, M9): far more than any page needs, and it
 *  stops a program that runs wild with somebody's sign-in. Kept in memory: there is one API server. */
export const CALLS_A_MINUTE = 2400;

/** An answer slower than this (on the server) is noted for the Admin's Slow screens page. */
const SLOW_MS = 800;

export function createApp(db: Database, options: AppOptions) {
  const app = new Hono<Env>();
  // The company's own Roles & permissions, read before anything is checked (access/rules.ts).
  app.use("/api/*", accessRulesLoaded(db));
  const secure = options.webUrl.startsWith("https://");
  const passwordRight = passwordGuard(db);
  // A file somebody uploaded is never shown as a page of the CRM unless it is a photo or a PDF.
  app.use("*", safeFileReplies);

  // Time and query count on every response: how a slow screen is found.
  app.use("*", async (c, next) => {
    const started = performance.now();
    const { queries } = await countQueries(next, c.req.method === "GET");
    const ms = (performance.now() - started).toFixed(1);
    c.header("Server-Timing", `app;dur=${ms}, db;desc="${queries} queries"`);
    // A slow answer is noted (address by its pattern, never the ids in it), so the Admin's Slow
    // screens page shows what is slow online, where the database and the server are smaller than a
    // developer's computer. Never waited for; a failure to note is nothing.
    if (Number(ms) >= SLOW_MS && c.req.path.startsWith("/api/")) {
      const path = (c.req.routePath && c.req.routePath !== "/api/*" && c.req.routePath !== "*" ? c.req.routePath : c.req.path.replace(/\/\d+(?=\/|$)/g, "/:id")).slice(0, 200);
      const role = (c.get("me") as { role?: string } | undefined)?.role ?? null;
      void uncounted(async () => {
        await db.execute(sql`insert into slow_request (method, path, ms, queries, role) values (${c.req.method}, ${path}, ${Math.round(Number(ms))}, ${queries}, ${role})`);
        if (Math.random() < 0.02) await db.execute(sql`delete from slow_request where at < now() - interval '14 days'`);
      }).catch(() => {});
    }
  });

  // A change saved through the CRM reaches the company's website in seconds (online/catalog.ts:
  // only what changed is sent, gathered into one send; nothing on a server that doesn't send).
  app.use("/api/*", async (c, next) => {
    await next();
    if (c.req.method !== "GET" && c.res.status < 400 && !c.req.path.startsWith("/api/auth/")) nudgeCatalog(db);
  });

  app.use("*", secureHeaders());
  app.use("/api/*", cors({ origin: options.webUrl, credentials: true }));
  // A change is taken only from the web app's own address (the audit of 22 Dec 2026, H8): a page
  // on a sister address (another *.bishnoi.ai site) carries the person's cookie too, and a change
  // sent from it was accepted. A browser always names where a change comes from (Origin); a
  // server calling us (no Origin) is not a browser acting with somebody's cookie.
  const webOrigin = new URL(options.webUrl).origin;
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    if (!origin || ["GET", "HEAD", "OPTIONS"].includes(c.req.method)) return next();
    let from: URL | null = null;
    try {
      from = new URL(origin);
    } catch {
      from = null;
    }
    // The web app's address, or the very address this call came in on (the web app's proxy).
    const here = [c.req.header("x-forwarded-host"), c.req.header("host")].filter(Boolean).map((host) => (host as string).toLowerCase());
    if (from && (from.origin === webOrigin || here.includes(from.host.toLowerCase()))) return next();
    return c.json({ error: { code: "wrong_origin", message: "This change did not come from the CRM's own page." } } satisfies ApiError, 403);
  });
  const calls = new Map<string, number>();
  let minute = 0;
  app.use("/api/*", async (c, next) => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) {
      minute = now;
      calls.clear();
    }
    // Signed in: by the sign-in (an office's people share one address); else by the address.
    const token = getCookie(c, SESSION_COOKIE);
    const who = token ? `s:${createHash("sha256").update(token).digest("hex")}` : `a:${whereFrom(c).ip ?? "?"}`;
    const made = (calls.get(who) ?? 0) + 1;
    calls.set(who, made);
    if (made > CALLS_A_MINUTE)
      return c.json({ error: { code: "busy", message: "Too many requests at once. Wait a minute and try again." } } satisfies ApiError, 429);
    return next();
  });
  app.use("/api/auth/*", atMost(16 * 1024));
  app.use("/api/*", atMost(50 * MB));
  // A webhook is small, but for the tender papers the robot hands in (bid documents, tens of MB).
  const small = atMost(2 * MB);
  const paper = atMost(60 * MB);
  // (and the robot's own records: one Sync's lists and notices are several MB)
  const large = new Set(["/webhooks/tender-finder/papers/file", "/webhooks/tender-finder/store"]);
  app.use("/webhooks/*", (c, next) => (large.has(c.req.path) ? paper(c, next) : small(c, next)));

  app.onError((error, c) => {
    if (error instanceof Refusal) {
      const body: ApiError = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.field ? { field: error.field } : {}),
          ...(error.fields ? { fields: error.fields } : {}),
        },
      };
      return c.json(body, error.status);
    }
    // A number typed too large for where it is kept (the database's "out of range"): nothing was
    // saved, and the person is told so in plain words, not "Something went wrong" (the audit of
    // 22 Dec 2026, C1). Only for a change; a read that fails this way is still a fault of ours.
    const cause = (error as { cause?: { code?: string }; code?: string }).cause?.code ?? (error as { code?: string }).code;
    if (cause === "22003" && c.req.method !== "GET")
      return c.json({ error: { code: "too_large", message: "That number is too large. Check the amount and try again." } } satisfies ApiError, 400);
    // A day that isn't on the calendar (31 February), wherever it was typed: said plainly, in one
    // place for every form (the audit of 22 Dec 2026, M5). And a hidden character pasted into a
    // box, which the database can't keep (L4). Neither saved anything.
    if (cause === "22008" || cause === "22007")
      return c.json({ error: { code: "invalid", message: "One of the dates isn't a real date. Check the day and the month." } } satisfies ApiError, 400);
    if (cause === "22021" || cause === "22P05")
      return c.json({ error: { code: "invalid", message: "What you typed has a hidden character in it. Type it again instead of pasting it." } } satisfies ApiError, 400);
    const reference = randomUUID().slice(0, 8);
    console.error(`[error ${reference}]`, error);
    const body: ApiError = {
      error: {
        code: "internal",
        message: `Something went wrong on the server (reference ${reference}).`,
      },
    };
    return c.json(body, 500);
  });

  app.notFound((c) =>
    c.json({ error: { code: "not_found", message: "No such address." } } satisfies ApiError, 404),
  );

  // Every signed-in request notes who is working (their day starts with the first one).
  const signedInOnly = signedInWith(db, (me) => (options.quiet ? Promise.resolve() : markSeen(db, me)));
  // A lead's page reading one box of the team switch (?unit=): checked once here, then every
  // service's team is that box and what is under it (org/scope.ts).
  const signedIn = createMiddleware<Env>((c, next) =>
    signedInOnly(c, async () => {
      const me = c.get("me");
      // A session opened by a central sign-in lives while its central session does (phase E).
      if (!(await centralSessionAlive(me.sessionId, me.centralSessionId)))
        throw new Refusal(401, "sign_in_again", "Your sign-in has ended. Sign in again.");
      const asked = c.req.method === "GET" ? c.req.query("unit") : undefined;
      if (asked) c.set("me", { ...c.get("me"), unit: await pickedUnit(db, c.get("me"), asked) });
      await next();
    }),
  );

  // Which code is running, where the host says (Render and Coolify name the commit they built):
  // the tender finder's workflow waits for its own commit before a run that follows a change.
  const commit = (process.env.RENDER_GIT_COMMIT || process.env.SOURCE_COMMIT || "").slice(0, 40) || null;
  app.get("/api/health", (c) => c.json({ ok: true, commit }));
  // Management's and Finance's waiting orders, each given to one of the desk's people: after
  // anything that may have moved an order, the new ones are shared out; the team on the screen.
  // Areas named by their map places in map mode (the HQ switch, 30 Nov): this company's names in
  // memory before the request names any area.
  app.use("/api/*", async (_c, next) => {
    await keepAreaNames(db).catch((error) => console.error("[area names]", error));
    await next();
  });
  app.get("/api/desk/:desk/report", signedIn, async (c) =>
    c.json(
      await deskReport(db, c.get("me"), deskParam(c.req.param("desk")), {
        from: c.req.query("from"),
        to: c.req.query("to"),
      }),
    ),
  );
  app.get("/api/desk/:desk/people/:id", signedIn, async (c) =>
    c.json(
      await deskPerson(db, c.get("me"), deskParam(c.req.param("desk")), idParam(c), {
        from: c.req.query("from"),
        to: c.req.query("to"),
      }),
    ),
  );
  app.post("/api/finance/orders/:id/take", signedIn, async (c) => {
    const input = await readBody(c, z.object({ release: z.boolean().default(false) }));
    await takeFinanceOrder(db, c.get("me"), idParam(c), input.release);
    return c.json({ ok: true });
  });

  // The company this browser signs in to, when the server has several (companies/router.ts): its
  // name for the sign-in page and the frame. Null with one company, as before 26 Nov 2026.
  app.get("/api/company", (c) => {
    const company = companyNow();
    return c.json({
      company: company ? { orgId: company.orgId, name: company.name, code: company.code, loginDomain: company.loginDomain } : null,
      // This browser is inside this company (Aryan, 27 Nov: "signing out of Management should leave
      // that app, not the company"): it signed in here, so the company's systems show again after
      // signing out of one, without the company's sign-in. "Sign out of the company" ends it.
      inside: company ? getCookie(c, ORG_COOKIE) === company.orgId : true,
    });
  });

  // A department's page on the portal, before signing in: counts, times and the team's seats only.
  app.get("/api/portal/departments/:key", async (c) =>
    c.json(await portalDepartment(db, c.req.param("key"))),
  );


  /** This browser is one of theirs from now on (auth/guard.ts). */
  const rememberDevice = (c: Context<Env>, who: { id: number; passwordHash: string }) =>
    setCookie(c, deviceCookie(who.id), deviceMark(who), {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/api/auth",
      maxAge: 365 * 24 * 60 * 60,
    });

  // ---- More than one account on one browser (26 Nov: "like Google: add an account with its own
  // login, then switch"). The account in use is the session cookie; the others wait in MORE_COOKIE
  // (httpOnly, read only under /api/auth). Each was opened with its own login ID and password;
  // signing out signs every one of them out (a shared computer keeps nobody's). ----
  const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;
  // With several companies each kept session says whose it is ("<Org ID>~<token>", 27 Nov: an account
  // of another company added): it is asked about in that company's database (companies/context.ts).
  type Kept = { org: string | null; token: string };
  const ENTRY = /^(?:(\d{6})~)?([A-Za-z0-9_-]{20,100})$/;
  const myOrg = () => companyNow()?.orgId ?? null;
  const mine = (one: Kept) => one.org === myOrg();
  const moreOf = (c: Context<Env>): Kept[] =>
    (getCookie(c, MORE_COOKIE) ?? "")
      .split(",")
      .map((one) => ENTRY.exec(one))
      .filter((one): one is RegExpExecArray => Boolean(one))
      .map((one) => ({ org: one[1] ?? myOrg(), token: one[2] as string }));
  const keepMore = (c: Context<Env>, kept: Kept[]) =>
    kept.length
      ? setCookie(c, MORE_COOKIE, kept.map((one) => (one.org ? `${one.org}~${one.token}` : one.token)).join(","), {
          httpOnly: true,
          secure,
          sameSite: "Lax",
          path: "/api/auth",
          maxAge: SESSION_DAYS * 24 * 60 * 60,
        })
      : deleteCookie(c, MORE_COOKIE, { path: "/api/auth" });
  const useSession = (c: Context<Env>, token: string) =>
    setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60 });
  /** This browser becomes that company's (switching to an account of another company). */
  const useOrg = (c: Context<Env>, org: string | null) => {
    if (org) setCookie(c, ORG_COOKIE, org, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 365 * 24 * 60 * 60 });
  };
  const endKept = async (one: Kept) => {
    if (mine(one)) await endSession(db, one.token);
    else if (one.org) await otherCompanies()?.end(one.org, one.token);
  };
  const whoKept = async (one: Kept): Promise<Me | null> =>
    mine(one) ? whoIs(db, one.token) : one.org ? ((await otherCompanies()?.whoIs(one.org, one.token)) ?? null) : null;
  /** The session in use, and whose it is: a sign-in on this company may come from a browser whose
   *  account in use was another company's. */
  const currentKept = (c: Context<Env>): Kept | null => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token || !TOKEN.test(token)) return null;
    const remembered = getCookie(c, ORG_COOKIE) ?? null;
    return { org: myOrg() && remembered && /^\d{6}$/.test(remembered) ? remembered : myOrg(), token };
  };

  /** The end of every sign-in, with or without a code. `add`: kept beside the account in use. */
  async function letIn(
    c: Context<Env>,
    found: typeof person.$inferSelect,
    workspace: string | null,
    add = false,
    /** A central sign-in links its central session to the company one (iam/central-auth.ts). */
    link?: (sessionId: number) => Promise<void>,
  ) {
    // A password changed or a person switched off while this one was being checked: not signed in.
    const still = await db
      .update(person)
      .set({ lastSignInAt: new Date() })
      .where(
        and(
          eq(person.id, found.id),
          eq(person.passwordHash, found.passwordHash),
          eq(person.active, true),
          eq(person.passwordPending, false),
        ),
      )
      .returning({ id: person.id });
    if (!still.length) throw new Refusal(401, "wrong_login", "Wrong login ID or password.");
    return openFor(c, found, workspace, add, link);
  }

  /** The session itself, the accounts kept beside it when added, and the cookies: a sign-in's end. */
  async function openFor(
    c: Context<Env>,
    found: typeof person.$inferSelect,
    workspace: string | null,
    add = false,
    link?: (sessionId: number) => Promise<void>,
  ) {
    const role = found.role as Role;
    // The accounts already on this browser: kept beside the new one when it is added (each still
    // good, never twice), else signed out, so a plain sign-in starts this browser afresh.
    const current = currentKept(c);
    const earlier = [...(current ? [current] : []), ...moreOf(c)];
    const kept: Kept[] = [];
    for (const one of earlier) {
      const room = kept.length < MAX_ACCOUNTS - 1 && !kept.some((other) => other.token === one.token);
      // Another company's account: kept as it is (its own company tells whether it is still good).
      if (add && !mine(one)) {
        if (room) kept.push(one);
        else await endKept(one);
        continue;
      }
      const held = add ? await sessionOf(db, one.token) : null;
      if (held && !held.viewedBy && held.personId !== found.id && room) kept.push(one);
      else await endKept(one);
    }
    const policy = await securityPolicy(db);
    const until = policy.dayEndRoles.includes(role) ? endOfWorkingDay() : undefined;
    const token = await startSession(db, found.id, undefined, workspace ?? ownWorkspace(role)?.key ?? null, until ?? new Date(Date.now() + policy.sessionDays * 24 * 60 * 60 * 1000));
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      ...(until ? { expires: until } : { maxAge: policy.sessionDays * 24 * 60 * 60 }),
    });
    // An earlier "look as" of whoever used this browser before isn't this person's.
    deleteCookie(c, BACK_COOKIE, { path: "/" });
    keepMore(c, kept);
    rememberDevice(c, found);
    const me = await whoIs(db, token);
    if (me?.sessionId && link) await link(me.sessionId);
    // Signing in starts the working day (5 Dec 2026), in its hours.
    if (me && !options.quiet) await startOnSignIn(db, me);
    await logActivity(db, { kind: "sign_in", what: `Signed in as ${found.name}`, doerId: found.id, sessionId: me?.sessionId, ...whereFrom(c) });
    return c.json({ me });
  }

  /** A sign-in refused, written with the login typed (never the password). */
  const refusedSignIn = (c: Context<Env>, who: number | null, typed: string, why: string) =>
    logActivity(db, { kind: "sign_in_failed", what: `${why} (login "${typed.slice(0, 120)}")`, doerId: who, ...whereFrom(c) });

  // The desks' common password (27 Nov) was taken off on 7 Dec (the developer): one account per
  // person, so every desk action has a name on it. Management, Finance and Dispatch sign in with their
  // own login; their sign-in lasts the working day, and a shared computer switches between accounts.

  // The one way in: a person's own login ID and their own password (and, for whoever turned on
  // two-step sign-in, their code). It opens one session, theirs, good in every app their role has;
  // what they may do is checked on each call.
  app.post("/api/auth/login", async (c) => {
    const input = await readBody(
      c,
      z.object({
        email: z.string().trim().min(1, "Type your login ID.").max(200),
        password: z.string().min(1, "Type your password.").max(200),
        // The department page signed in at. The web app always sends it; without it the session
        // is opened for the login's own department.
        // An old seller door (MedReps, Team leads, Heads) is Sales Hub now (PLAN 47).
        workspace: z
          .enum(DOOR_KEYS, { error: "Pick the department." })
          .transform((key) => doorKey(key) as WorkspaceKey)
          .optional(),
        // Add another account: this browser keeps the one in use beside it, to switch between.
        add: z.boolean().optional(),
      }),
    );
    const wrong = new Refusal(401, "wrong_login", "Wrong login ID or password.");
    if (input.add && getCookie(c, BACK_COOKIE))
      throw new Refusal(400, "invalid", "Go back to your own screens before adding an account.");

    /** After the password: the department, two-step sign-in, then the session (both paths). */
    const afterPassword = async (found: typeof person.$inferSelect, link?: (sessionId: number) => Promise<void>) => {
      // Checked only after the password is right, so a wrong page never tells a stranger whose login
      // it is. A right password on the wrong department isn't a wrong try: it opens nothing.
      const role = found.role as Role;
      const own = ownWorkspace(role);
      // Another account added beside the one in use (the avatar menu's Add another account) opens in
      // its own department, whichever page it was typed on: the CEO adding an HR login on the CEO's
      // page was refused as "no access to CEO" (1 Dec).
      // Their own department (Bidding: its team), or an app the Admin gave them on top (PLAN 45).
      const opens = (key: WorkspaceKey) => opensApp(db, key, found.id, role);
      const workspace = input.add && input.workspace && !(await opens(input.workspace)) ? own?.key : input.workspace;
      if (workspace && !(await opens(workspace)))
        throw new Refusal(
          403,
          "wrong_department",
          `You can't sign in to ${workspaceByKey(workspace)?.label ?? "this app"}: this login has no access to it.`,
        );
      // Two-step sign-in: the password was right; the session waits for the code.
      if (await twoStepOn(db, found.id)) {
        const ticket = await makeTicket(db, found, workspace ?? null);
        c.header("cache-control", "no-store");
        return c.json({ twoStep: true, ticket });
      }
      return letIn(c, found, workspace ?? null, input.add ?? false, link);
    };

    // The central sign-in (phase E, iam/central-auth.ts), for a company switched to it: it decides
    // when sure, else this request goes the legacy way below (the bridge).
    const auth = await authSourceHere();
    if (auth.source === "central" && auth.companyId) {
      const companyId = auth.companyId;
      const central = await centralCheck(db, companyId, input.email, input.password);
      if (central.kind === "locked") throw new Refusal(429, "locked", "Too many wrong tries. Try again in 15 minutes.");
      if (central.kind === "wrong") {
        await refusedSignIn(c, null, input.email, "Wrong password");
        await centralEvent(companyId, "sign_in.failed", central.accountId);
        throw wrong;
      }
      if (central.kind === "ok") {
        const [found] = await db.select().from(person).where(eq(person.id, central.personId)).limit(1);
        if (found?.active) return afterPassword(found, (sessionId) => linkCentralSession(db, companyId, central, sessionId));
      }
      await centralEvent(companyId, "sign_in.legacy_bridge", central.kind === "bridge" ? (central.accountId ?? null) : null, {
        reason: central.kind === "bridge" ? central.reason : "person",
      });
    }
    // Shadow (phase E): the legacy answer decides; the central one is compared after it.
    const shadow = auth.source === "shadow" && auth.companyId ? auth.companyId : null;
    let legacyPerson: number | null = null;
    try {
      const answered = await legacySignIn();
      if (shadow) void shadowCompare(db, shadow, input.email, { personId: legacyPerson, outcome: "signed_in" });
      return answered;
    } catch (error) {
      if (shadow) {
        const code = error instanceof Refusal ? error.code : "";
        void shadowCompare(db, shadow, input.email, {
          personId: legacyPerson,
          outcome: code === "wrong_login" ? "wrong_login" : code === "password_pending" ? "password_pending" : "refused",
        });
      }
      throw error;
    }

    async function legacySignIn() {
    // A seat's login ID (hos1, tl2@2mginc.com) signs in whoever holds the seat today.
    const seatHolder = await personOfSeatLogin(db, input.email);
    const [found] = await db
      .select()
      .from(person)
      .where(
        seatHolder
          ? eq(person.id, seatHolder)
          : eq(sql`lower(${person.email})`, input.email.toLowerCase()),
      )
      .limit(1);
    if (!found?.active) {
      // As slow as a wrong password, so the wait doesn't say which logins exist (the audit, M7).
      await passwordMatches(input.password, await NOBODY);
      await refusedSignIn(c, null, input.email, "Unknown or closed login");
      throw wrong;
    }
    legacyPerson = found.id;
    // Said before any password is checked, so this is no way to test the company's old one.
    if (found.passwordPending)
      throw new Refusal(
        403,
        "password_pending",
        "This login has no password yet. Use the link in your acceptance email, or ask your administrator for a one-time password.",
        "email",
      );
    if (!(await passwordRight(found, input.password, getCookie(c, deviceCookie(found.id))))) {
      await refusedSignIn(c, found.id, input.email, "Wrong password");
      throw wrong;
    }

    return afterPassword(found);
    }
  });

  // The second step: the code from their app, or a recovery code, for the ticket the password got.
  app.post("/api/auth/login/code", async (c) => {
    const input = await readBody(
      c,
      z.object({
        ticket: z.string().min(20).max(100),
        code: z.string().trim().min(6, "Enter the code.").max(24),
        add: z.boolean().optional(),
      }),
    );
    const waiting = await readTicket(db, input.ticket);
    await useCode(db, waiting.personId, input.code);
    await spendTicket(db, input.ticket);
    const [found] = await db.select().from(person).where(eq(person.id, waiting.personId)).limit(1);
    const workspace = waiting.workspace as WorkspaceKey | null;
    // A new password or another role since the password step: start again.
    if (
      !found ||
      found.passwordHash !== waiting.passwordHash ||
      (workspace && !(await opensApp(db, workspace, found.id, found.role as Role)))
    )
      throw new Refusal(401, "sign_in_again", "Your account changed meanwhile. Sign in again.");
    return letIn(c, found, workspace, input.add ?? false);
  });

  // Signing out signs out every account on this browser.
  app.post("/api/auth/logout", async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    const leaving = token ? await whoIs(db, token) : null;
    if (leaving)
      await logActivity(db, {
        kind: "sign_out",
        what: leaving.viewedBy ? `Signed out while looking as ${leaving.name}` : "Signed out",
        doerId: leaving.viewedBy?.id ?? leaving.id,
        throughId: leaving.viewedBy ? leaving.id : null,
        sessionId: leaving.sessionId,
        ...whereFrom(c),
      });
    if (leaving) await revokeCentralSession(db, leaving.sessionId);
    if (token) await endSession(db, token);
    for (const one of moreOf(c)) await endKept(one);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    deleteCookie(c, MORE_COOKIE, { path: "/api/auth" });
    return c.json({ ok: true });
  });

  // Signing out of the company itself (27 Nov): every account on this browser, and the company it
  // remembers, so the next person starts at "Sign in to your company".
  app.post("/api/auth/leave-company", async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await endSession(db, token);
    for (const one of moreOf(c)) await endKept(one);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    deleteCookie(c, MORE_COOKIE, { path: "/api/auth" });
    deleteCookie(c, ORG_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  // The accounts on this browser: the one in use first, then the others still signed in, whichever
  // company each is (27 Nov). Each is known by its key: "<Org ID>:<person>" (a person's number is
  // only theirs inside their own company).
  const keyOf = (org: string | null, personId: number) => `${org ?? ""}:${personId}`;
  const accountsBody = z.object({ key: z.string().max(40).optional(), personId: z.number().int().positive().optional() });
  /** The key asked about: the key, else (the screen before 27 Nov) a person of this company. */
  const askedKey = (body: z.infer<typeof accountsBody>) => body.key ?? (body.personId ? keyOf(myOrg(), body.personId) : "");
  const keptWithWho = async (c: Context<Env>, me: Me) => {
    const out: { kept: Kept; who: Me }[] = [];
    for (const one of moreOf(c)) {
      const who = await whoKept(one);
      if (who && !who.viewedBy && !(mine(one) && who.id === me.id)) out.push({ kept: one, who });
    }
    return out;
  };

  app.get("/api/auth/accounts", signedIn, async (c) => {
    const me = c.get("me");
    const others = await keptWithWho(c, me);
    keepMore(c, others.map((one) => one.kept));
    // The login ID each signs in with (their seat's, hos1…), so Sign in on a remembered account fills it
    // (22 Dec 2026). This company's accounts only; another company's is filled with its email.
    const ids = [me, ...others.filter((one) => mine(one.kept)).map((one) => one.who)].map((one) => one.id);
    const logins = new Map(
      (
        await rows<{ id: number; login: string }>(
          db,
          sql`select distinct on (h.person_id) h.person_id::int as id, s.login
            from seat_holder h join seat s on s.id = h.seat_id and s.active and s.login is not null
            where h.person_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) and h.kind = 'holder'
              and h.starts_on <= (now() at time zone 'Asia/Manila')::date
              and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
            order by h.person_id, h.starts_on, h.id`,
        )
      ).map((one) => [one.id, one.login]),
    );
    const row = (who: Me, org: string | null, current: boolean) => ({
      key: keyOf(org, who.id),
      id: who.id,
      name: who.name,
      email: who.email,
      login: org === null || mine({ org, token: "" }) ? (logins.get(who.id) ?? null) : null,
      title: who.title,
      roleLabel: who.roleLabel,
      photo: who.photo ?? null,
      company: org ? (mine({ org, token: "" }) ? (companyNow()?.code ?? null) : (otherCompanies()?.code(org) ?? null)) : null,
      current,
    });
    return c.json({
      accounts: [row(me, myOrg(), true), ...others.map((one) => row(one.who, one.kept.org, false))],
      max: MAX_ACCOUNTS,
    });
  });

  // Remove one account from this browser (27 Nov: "be able to remove them also"): it is signed out
  // on the server too. Removing the one in use opens the next one kept here, else signs out.
  app.post("/api/auth/accounts/remove", signedIn, async (c) => {
    const me = c.get("me");
    if (me.viewedBy) throw new Refusal(400, "invalid", "Go back to your own screens first.");
    const key = askedKey(await readBody(c, accountsBody));
    const others = await keptWithWho(c, me);
    if (key === keyOf(myOrg(), me.id)) {
      await endSession(db, c.get("token"));
      const [next, ...rest] = others;
      if (next) {
        keepMore(c, rest.map((one) => one.kept));
        useSession(c, next.kept.token);
        useOrg(c, next.kept.org);
        return c.json({ me: next.who });
      }
      deleteCookie(c, SESSION_COOKIE, { path: "/" });
      keepMore(c, []);
      return c.json({ me: null });
    }
    const gone = others.find((one) => keyOf(one.kept.org, one.who.id) === key);
    if (!gone) throw new Refusal(404, "not_found", "That account isn't signed in on this browser.");
    await endKept(gone.kept);
    keepMore(c, others.filter((one) => one !== gone).map((one) => one.kept));
    return c.json({ me });
  });

  // Switch to another account on this browser, whichever company it is; the one in use waits beside it.
  app.post("/api/auth/switch", signedIn, async (c) => {
    const me = c.get("me");
    if (me.viewedBy) throw new Refusal(400, "invalid", "Go back to your own screens first.");
    const key = askedKey(await readBody(c, accountsBody));
    const others = await keptWithWho(c, me);
    const chosen = others.find((one) => keyOf(one.kept.org, one.who.id) === key);
    if (!chosen) throw new Refusal(404, "not_found", "That account isn't signed in on this browser any more. Add it again.");
    keepMore(c, [{ org: myOrg(), token: c.get("token") }, ...others.filter((one) => one !== chosen).map((one) => one.kept)]);
    useSession(c, chosen.kept.token);
    useOrg(c, chosen.kept.org);
    return c.json({ me: chosen.who });
  });

  // With the apps the Admin gave them on top of their own (PLAN 45): their tiles and menus.
  app.get("/api/me", signedIn, async (c) => {
    const me = c.get("me");
    // With the company's extras (our control panel's switches: PAP), so its screens show what it has.
    return c.json({ me: { ...me, features: companyFeatures(), appsOff: companyAppsOff() } });
  });

  // Opening another of their apps (PLAN 45): this session moves there; in an app that came with a
  // role given on top, it works in that role (auth/sessions.ts). Back in their own: their seat's.
  app.post("/api/auth/workspace", signedIn, async (c) => {
    const me = c.get("me");
    const { workspace } = await readBody(c, z.object({ workspace: z.enum(DOOR_KEYS).transform((key) => doorKey(key) as WorkspaceKey) }));
    if (!me.sessionId) throw new Refusal(400, "invalid", "This sign-in can't change app.");
    if (!(await opensApp(db, workspace, me.id, me.seatRole ?? me.role)))
      throw new Refusal(403, "wrong_department", `You have no access to ${workspaceByKey(workspace)?.label ?? "that app"}.`);
    await db.update(session).set({ workspace }).where(eq(session.id, me.sessionId));
    await logActivity(db, {
      kind: "sign_in",
      what: `Opened ${workspaceByKey(workspace)?.label ?? workspace}`,
      doerId: me.viewedBy?.id ?? me.id,
      throughId: me.viewedBy ? me.id : null,
      sessionId: me.sessionId,
      ...whereFrom(c),
    });
    return c.json({ ok: true });
  });

  // The CEO and the Admin look at the CRM as someone sees it: a read-only session of theirs, for
  // two hours at most; their own session waits in a second cookie for "Back".
  app.post("/api/auth/view/back", signedIn, async (c) => {
    const me = c.get("me");
    if (!me.viewedBy) throw new Refusal(400, "invalid", "You are already yourself.");
    await logActivity(db, {
      kind: me.acting ? "act_end" : "look_end",
      what: me.acting ? `Stopped acting through ${me.name}: went back` : `Stopped looking as ${me.name}`,
      doerId: me.viewedBy.id,
      throughId: me.id,
      sessionId: me.sessionId,
      ...whereFrom(c),
    });
    await endSession(db, c.get("token"));
    const back = getCookie(c, BACK_COOKIE);
    const mine = back ? await sessionOf(db, back) : null;
    deleteCookie(c, BACK_COOKIE, { path: "/" });
    if (!back || !mine || mine.personId !== me.viewedBy.id) {
      deleteCookie(c, SESSION_COOKIE, { path: "/" });
      return c.json({ me: null });
    }
    setCookie(c, SESSION_COOKIE, back, {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    });
    return c.json({ me: await whoIs(db, back) });
  });
  app.post("/api/auth/view/:id", signedIn, async (c) => {
    const me = c.get("me");
    // The CEO and the Admin look as anyone; a team lead or a head as the people under them (Aryan,
    // 19 Nov: "press a person and what they do opens, what they see"), read only as always.
    allow(me, ["ceo", "admin", "team_lead", "manager"], "look as someone else");
    if (me.viewedBy) throw new Refusal(400, "invalid", "Go back first.");
    const target = idParam(c);
    if (target === me.id) throw new Refusal(400, "invalid", "That's you.");
    const [found] = await db.select().from(person).where(eq(person.id, target)).limit(1);
    if (!found?.active) throw new Refusal(404, "not_found", "That person isn't working here.");
    if (me.role === "team_lead" || me.role === "manager") {
      const led = await ledUnits(db, me);
      const [under] = await rows<{ ok: boolean }>(
        db,
        sql`select (${target} in ${teamIds(me)} or exists (
            select 1 from seat_holder h join seat s on s.id = h.seat_id and s.active
            where h.person_id = ${target} and s.unit_id in (${led.length ? sql.join(led.map((id) => sql`${id}`), sql`, `) : sql`0`})
              and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))) as ok`,
      );
      if (!under?.ok) throw new Refusal(403, "not_allowed", "That person isn't in your team.");
    }
    const token = await startSession(db, found.id, me.id);
    setCookie(c, BACK_COOKIE, c.get("token"), {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: 3 * 60 * 60,
    });
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: 2 * 60 * 60,
    });
    const looking = await whoIs(db, token);
    await logActivity(db, {
      kind: "look_start",
      what: `Started looking as ${found.name}`,
      doerId: me.id,
      throughId: found.id,
      sessionId: looking?.sessionId,
      ...whereFrom(c),
    });
    return c.json({ me: looking });
  });

  // ---- Acting through an account (docs/PLAN.md 34, 29 Nov): the Admin, looking as an account, types
  // its own password again (and its two-step code when it has one on) and may then change things
  // through it, for a day at most, ended by 15 minutes without a press, a key or a scroll, by going
  // back or by signing out. The account's own password is never asked. Every change is written in
  // the activity log with both names: done by the Admin, through the account. ----
  app.post("/api/auth/act", signedIn, async (c) => {
    const me = c.get("me");
    const viewer = me.viewedBy;
    if (!viewer) throw new Refusal(400, "invalid", "Open the account's screen first.");
    if (viewer.role !== "admin")
      throw new Refusal(403, "not_allowed", "Only the Admin acts through an account; everyone else looks.");
    const input = await readBody(
      c,
      z.object({
        password: z.string().min(1, "Type your own password.").max(200),
        code: z.string().trim().max(24).optional(),
      }),
    );
    const [row] = await db.select().from(person).where(eq(person.id, viewer.id)).limit(1);
    if (!row?.active) throw new Refusal(401, "signed_out", "Sign in first.");
    const where = whereFrom(c);
    if (!(await passwordRight(row, input.password, getCookie(c, deviceCookie(row.id))))) {
      await logActivity(db, { kind: "act_refused", what: `Wrong password to act through ${me.name}`, doerId: viewer.id, throughId: me.id, sessionId: me.sessionId, ...where });
      throw new Refusal(400, "invalid", "That isn't your password.", "password");
    }
    if (await twoStepOn(db, row.id)) {
      if (!input.code) throw new Refusal(400, "invalid", "Enter the code from your authenticator app.", "code");
      await useCode(db, row.id, input.code);
    }
    const until = new Date(Date.now() + ACT_MAX_HOURS * 60 * 60 * 1000);
    await db.execute(
      sql`update session set acting_since = now(), acting_seen = now(), expires_at = ${until.toISOString()}::timestamptz where id = ${me.sessionId ?? 0}`,
    );
    // The two cookies last as long as the acting may.
    const back = getCookie(c, BACK_COOKIE);
    if (back) setCookie(c, BACK_COOKIE, back, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: ACT_MAX_HOURS * 60 * 60 });
    setCookie(c, SESSION_COOKIE, c.get("token"), { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: ACT_MAX_HOURS * 60 * 60 });
    await logActivity(db, { kind: "act_start", what: `Started acting through ${me.name} (${me.roleLabel})`, doerId: viewer.id, throughId: me.id, sessionId: me.sessionId, ...where });
    return c.json({ me: await whoIs(db, c.get("token")) });
  });

  /** A press, a key or a scroll while acting keeps it alive; one that came too late says it ended. */
  app.post("/api/auth/act/alive", signedIn, async (c) => {
    const me = c.get("me");
    if (!me.viewedBy || !me.sessionId) return c.json({ acting: null });
    if (me.acting) {
      await db.execute(sql`update session set acting_seen = now() where id = ${me.sessionId}`);
      return c.json({ acting: (await whoIs(db, c.get("token")))?.acting ?? null });
    }
    await endActing(c, me, "ended by itself: 15 minutes idle or a day passed");
    return c.json({ acting: null });
  });

  app.post("/api/auth/act/stop", signedIn, async (c) => {
    const me = c.get("me");
    if (!me.viewedBy) throw new Refusal(400, "invalid", "You are not looking as anyone.");
    await endActing(c, me, "stopped");
    return c.json({ me: await whoIs(db, c.get("token")) });
  });

  /** Back to looking only; written once, when there was acting to end. */
  async function endActing(c: Context<Env>, me: Me, why: string) {
    const ended = await rows<{ id: number }>(
      db,
      sql`update session set acting_since = null, acting_seen = null where id = ${me.sessionId ?? 0} and acting_since is not null returning id::int as id`,
    );
    if (ended.length && me.viewedBy)
      await logActivity(db, { kind: "act_end", what: `Stopped acting through ${me.name}: ${why}`, doerId: me.viewedBy.id, throughId: me.id, sessionId: me.sessionId, ...whereFrom(c) });
  }

  app.post("/api/auth/password", signedIn, async (c) => {
    const input = await readBody(c, z.object({ current: z.string().max(200), next: z.string() }));
    const me = c.get("me");
    const [row] = await db.select().from(person).where(eq(person.id, me.id)).limit(1);
    if (!row) throw new Refusal(401, "signed_out", "Sign in first.");
    if (!(await passwordRight(row, input.current, getCookie(c, deviceCookie(row.id)))))
      throw new Refusal(400, "invalid", "That isn't your current password.", "current");
    const problem = passwordProblem(input.next, await securityPolicy(db));
    if (problem) throw new Refusal(400, "invalid", problem, "next");
    if (input.next === input.current)
      throw new Refusal(
        400,
        "invalid",
        "Choose a password different from the current one.",
        "next",
      );
    const passwordHash = await hashPassword(input.next);
    // Only over the password just checked: one the administrator gave meanwhile stands.
    const changed = await db
      .update(person)
      .set({ passwordHash, mustChangePassword: false })
      .where(and(eq(person.id, me.id), eq(person.passwordHash, row.passwordHash)))
      .returning({ id: person.id });
    if (!changed.length) throw new Refusal(409, "not_now", "Your password was changed meanwhile. Sign in again.");
    await endOtherSessions(db, me.id, c.get("token"));
    await accountEvent(db, me.id, me.id, "password_changed");
    rememberDevice(c, { id: me.id, passwordHash });
    return c.json({ ok: true });
  });
  accountRoutes(app, db, signedIn, passwordRight);
  accessAdminRoutes(app, db, signedIn);
  accessGovernanceRoutes(app, db, signedIn);
  accessRemoveRoutes(app, db, signedIn);
  recycleBinRoutes(app, db, signedIn);
  signUpRoutes(app, db, signedIn, options.webUrl);
  if (options.localOpen) localOpenRoutes(app, db);

  inventoryRoutes(app, db, signedIn);
  notifyRoutes(app, db, signedIn);
  orgRoutes(app, db, signedIn);
  companyChartRoutes(app, db, signedIn);
  hrRoutes(app, db, signedIn);
  fieldRoutes(app, db, signedIn);
  messageRoutes(app, db, signedIn);
  teamRoutes(app, db, signedIn);
  speedRoutes(app, db, signedIn);
  purchaseRoutes(app, db, signedIn);
  customerRoutes(app, db, signedIn);
  crmRoutes(app, db, signedIn);
  overviewRoutes(app, db, signedIn);
  // Before the orders' own addresses: /api/orders/:id/returns is theirs.
  returnRoutes(app, db, signedIn);
  checkRoutes(app, db, signedIn);
  // Before the orders' own, as every address of theirs is /api/quotations.
  quotationRoutes(app, db, signedIn);
  marketingRoutes(app, db, signedIn);
  reportRoutes(app, db, signedIn);
  orderRoutes(app, db, signedIn);
  financeRoutes(app, db, signedIn);
  dispatchRoutes(app, db, signedIn);
  salesRoutes(app, db, signedIn);
  onlineRoutes(app, db, signedIn);
  channelRoutes(app, db, signedIn);
  pointsRoutes(app, db, signedIn);
  targetRoutes(app, db, signedIn);
  scoreRoutes(app, db, signedIn);
  kpiRoutes(app, db, signedIn);
  sellerRoutes(app, db, signedIn);
  rxRoutes(app, db, signedIn);
  placeRoutes(app, db, signedIn);
  b2cRoutes(app, db, signedIn);
  b2bRoutes(app, db, signedIn);
  clidpRoutes(app, db, signedIn);
  tenderRoutes(app, db, signedIn);
  tenderFinderDoor(app, db);
  hospitalRoutes(app, db, signedIn);
  telesalesRoutes(app, db, signedIn);
  mtRoutes(app, db, signedIn);
  workLogRoutes(app, db, signedIn);
  regulatoryRoutes(app, db, signedIn);
  birRoutes(app, db, signedIn);
  ocrRoutes(app, db, signedIn);
  appSettingsRoutes(app, db, signedIn);
  securityRoutes(app, db, signedIn);
  appAccessRoutes(app, db, signedIn);
  bookRoutes(app, db, signedIn);
  decisionRoutes(app, db, signedIn);
  sampleRoutes(app, db, signedIn);
  complaintRoutes(app, db, signedIn);
  mrRoutes(app, db, signedIn);

  return app;
}
