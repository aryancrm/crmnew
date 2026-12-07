// On a developer's own computer only: the sign-in page's list of the company's people, to fill the
// login ID (the password is typed, as anywhere). It opens nobody: the no-password opening Aryan asked
// for on 27 Nov is gone (1 Dec: "this button is for autofill, not auto login... remove it
// completely"). server.ts turns the list on only when every one of these holds: no DATABASE_URL (the
// local PGlite copy) or one on this computer, the web app at http://localhost, NODE_ENV not production, and LOCAL_OPEN not
// "off". Each call is also refused unless it came to localhost.

import { sql } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { rows, type Database } from "../db/index";
import { type Env, Refusal } from "../http";

const THIS_COMPUTER = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const onThisComputerDb = (url: string): boolean => {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

/** The guards server.ts checks before turning it on. */
export const localOpenAllowed = (env: NodeJS.ProcessEnv, webUrl: string): boolean =>
  // The local PGlite copy, or a Postgres on this computer (the practice copy, 4 Dec 2026).
  (!env.DATABASE_URL || onThisComputerDb(env.DATABASE_URL)) &&
  env.NODE_ENV !== "production" &&
  env.LOCAL_OPEN !== "off" &&
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(webUrl);

const onThisComputer = (c: Context<Env>) => {
  if (!THIS_COMPUTER.test(c.req.header("host") ?? "")) throw new Refusal(404, "not_found", "Not here.");
};

export function localOpenRoutes(app: Hono<Env>, db: Database) {
  app.get("/api/local/people", async (c) => {
    onThisComputer(c);
    const people = await rows<{ id: number; name: string; email: string | null; role: string; title: string | null; login: string | null }>(
      db,
      sql`select p.id::int as id, p.name, p.email, p.role, coalesce(s.title, p.title) as title, s.login
        from person p
        left join lateral (
          select s.title, s.login from seat_holder h join seat s on s.id = h.seat_id and s.active
          where h.person_id = p.id and h.starts_on <= (now() at time zone 'Asia/Manila')::date
            and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id limit 1) s on true
        where p.active order by p.name`,
    );
    c.header("cache-control", "no-store");
    return c.json({ people });
  });
}
