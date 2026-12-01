// The activity log (docs/PLAN.md 34, 29 Nov: "Logs is very important, time date, who interacts, what
// they did"): every change made in the CRM and every sign-in, with who really did it and through
// which account (the Admin acting through HR's, say). Written once, never changed (migration 0187).
// The orders', money's and stock's own logs say what happened in words; this says who was at the
// keyboard, through whose account, from where, in which session.

import type { Context } from "hono";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";

/** Acting through an account ends after this long without a press, a key or a scroll. */
export const ACT_IDLE_MINUTES = 15;
/** …and after a day at most. */
export const ACT_MAX_HOURS = 24;

export const ACTIVITY_KIND = {
  sign_in: "Signed in",
  sign_in_failed: "Sign-in refused",
  sign_out: "Signed out",
  look_start: "Started looking as an account",
  look_end: "Stopped looking",
  act_start: "Started acting through an account",
  act_end: "Stopped acting",
  act_refused: "Acting refused",
  change: "Change",
} as const;
export type ActivityKind = keyof typeof ACTIVITY_KIND;

export type ActivityEntry = {
  kind: ActivityKind;
  what: string;
  doerId: number | null;
  throughId?: number | null;
  sessionId?: number | null;
  method?: string | null;
  path?: string | null;
  status?: number | null;
  ip?: string | null;
  device?: string | null;
};

/** Where a request came from: its address (the proxy's forwarded one first) and its browser. */
export function whereFrom(c: Context): { ip: string | null; device: string | null } {
  const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: (forwarded || c.req.header("x-real-ip") || null)?.slice(0, 64) ?? null,
    device: c.req.header("user-agent")?.slice(0, 300) ?? null,
  };
}

/** Writes one line. A line that can't be written never fails the work it is about. */
export async function logActivity(db: Runner | Database, entry: ActivityEntry): Promise<void> {
  try {
    await rows(
      db,
      sql`insert into activity_log (doer_id, through_id, session_id, kind, what, method, path, status, ip, device)
        values (${entry.doerId}, ${entry.throughId ?? null}, ${entry.sessionId ?? null}, ${entry.kind}, ${entry.what.slice(0, 500)},
          ${entry.method ?? null}, ${entry.path?.slice(0, 300) ?? null}, ${entry.status ?? null}, ${entry.ip ?? null}, ${entry.device ?? null})
        returning id`,
    );
  } catch (error) {
    console.error("activity log: couldn't write", error);
  }
}
