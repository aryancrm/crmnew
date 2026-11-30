// A signed-in browser holds a random token in a cookie its scripts can't read. The database
// keeps only the token's hash, so a copy of the database signs nobody in.

import { CHANNEL_DIVISION, divisionsOf } from "../orders/divisions";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db/index";
import { area, channel, person, session } from "../db/schema";
import { isRole, ROLE_LABEL } from "../people/roles";
import { ACT_IDLE_MINUTES, ACT_MAX_HOURS } from "../audit/activity";
import type { Me, SeatWorks } from "../types";

export const SESSION_COOKIE = "sid";
/** Holds the CEO's (or Admin's) own session while they look as someone else. */
export const BACK_COOKIE = "sid_back";
/** The other accounts signed in on this browser (26 Nov: "like Google, add an account, then switch"):
 *  their session tokens, comma between, newest first. Each was opened with its own login. */
export const MORE_COOKIE = "sid_more";
/** At most this many accounts on one browser, the one in use among them. */
export const MAX_ACCOUNTS = 5;
export const SESSION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
/** They work on shared computers: their session ends with the working day, never kept alive. */
/** A desk's shared screen, as its name reads (the desks' common password opens it). */
const DESK_SCREEN_WORDS = { management: "Management", finance: "Finance", dispatch: "Dispatch" } as const;

/** Set only by server.ts on a developer's own computer (auth/local-open.ts): no password asked. */
let anyoneLocally = false;
export const letAnyoneInLocally = () => {
  anyoneLocally = true;
};

export const DAY_SESSION_ROLES: readonly string[] = ["management", "finance", "dispatch"];

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(
  db: Database,
  personId: number,
  viewedBy?: number,
  workspace?: string | null,
  /** When it ends, if not the usual (Management, Finance, Dispatch: the end of the working day). */
  until?: Date,
  /** A desk's shared screen, opened with the desks' common password (app.ts, /api/auth/desk). */
  desk?: "management" | "finance" | "dispatch",
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(session).values({
    tokenHash: hashOf(token),
    personId,
    desk: desk ?? null,
    workspace: workspace ?? null,
    // Looking as someone else lasts two hours at most.
    expiresAt: until ?? new Date(Date.now() + (viewedBy ? 2 * 60 * 60 * 1000 : SESSION_DAYS * DAY)),
    viewedBy: viewedBy ?? null,
  });
  return token;
}

/** The session behind a token: who it is, and who is looking as them on it. */
export async function sessionOf(db: Database, token: string) {
  const [row] = await db
    .select({ personId: session.personId, viewedBy: session.viewedBy })
    .from(session)
    .where(and(eq(session.tokenHash, hashOf(token)), gt(session.expiresAt, sql`now()`)))
    .limit(1);
  return row ?? null;
}

export async function endSession(db: Database, token: string): Promise<void> {
  await db.delete(session).where(eq(session.tokenHash, hashOf(token)));
}

/** Ends every session of a person, those looking as someone else too, except the one given. */
export async function endOtherSessions(
  db: Database,
  personId: number,
  keep: string,
): Promise<void> {
  await db
    .delete(session)
    .where(and(or(eq(session.personId, personId), eq(session.viewedBy, personId)), ne(session.tokenHash, hashOf(keep))));
}

/** How many other browsers they are signed in on. */
export async function otherSessionCount(db: Database, personId: number, keep: string): Promise<number> {
  const [found] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(session)
    .where(
      and(
        eq(session.personId, personId),
        isNull(session.viewedBy),
        isNull(session.desk),
        gt(session.expiresAt, sql`now()`),
        ne(session.tokenHash, hashOf(keep)),
      ),
    );
  return found?.n ?? 0;
}

/** The Admin's acting through an account, while it lasts: a day at most, and 15 minutes without
 *  a press, a key or a scroll end it (docs/PLAN.md 33). Only the Admin acts; others look. */
function actingOf(row: {
  viewerId: number | null;
  viewerRole: string | null;
  actingSince: Date | null;
  actingSeen: Date | null;
}): Me["acting"] {
  if (!row.viewerId || row.viewerRole !== "admin" || !row.actingSince || !row.actingSeen) return null;
  const now = Date.now();
  const endsBy = row.actingSince.getTime() + ACT_MAX_HOURS * 60 * 60 * 1000;
  if (now >= endsBy || now - row.actingSeen.getTime() >= ACT_IDLE_MINUTES * 60 * 1000) return null;
  return { since: row.actingSince.toISOString(), endsBy: new Date(endsBy).toISOString(), idleMinutes: ACT_IDLE_MINUTES };
}

/** Who is asking, in one query. Null when the token is unknown, expired or the person is off. */
export async function whoIs(db: Database, token: string): Promise<Me | null> {
  const boss = alias(person, "boss");
  const viewer = alias(person, "viewer");
  const [row] = await db
    .select({
      sessionId: session.id,
      lastSeenAt: session.lastSeenAt,
      expiresAt: session.expiresAt,
      id: person.id,
      name: person.name,
      email: person.email,
      title: person.title,
      role: person.role,
      mustChangePassword: person.mustChangePassword,
      channelCode: channel.code,
      channelName: channel.name,
      channelDivision: channel.division,
      areaId: area.id,
      areaName: area.name,
      areaCities: area.cities,
      bossName: boss.name,
      bossTitle: boss.title,
      viewerId: viewer.id,
      viewerName: viewer.name,
      viewerRole: viewer.role,
      actingSince: session.actingSince,
      actingSeen: session.actingSeen,
      workspace: session.workspace,
      desk: session.desk,
      photo: sql<number | null>`(select ph.id::int from person_photo ph where ph.person_id = ${person.id} and ph.archived_at is null)`,
      twoStep: sql<boolean>`exists (select 1 from person_two_step ts where ts.person_id = ${person.id} and ts.on_at is not null)`,
      // The business box their seat sits in (by its channel), so a seat's desk follows the chart.
      // Of two seats, the one that decides their screens (org/service.ts projectOrg): a lead seat
      // over one that leads nothing, else the first given.
      businessCode: sql<string | null>`(select seat_business_channel(h.seat_id) from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = ${person.id} and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id limit 1)`,
      // Office or field (docs/PLAN.md 29): their main seat's, else their channel's.
      works: sql<SeatWorks | null>`person_works(${person.id})`,
      // The Divisions their orders carry: their seats' own (migration 0114), the main seat's first.
      seatDivisions: sql<string[] | null>`(select array_agg(seat_division(h.seat_id) order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id)
        from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = ${person.id} and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date))`,
    })
    .from(session)
    .innerJoin(person, eq(person.id, session.personId))
    .leftJoin(channel, eq(channel.id, person.channelId))
    .leftJoin(area, eq(area.id, person.areaId))
    .leftJoin(boss, eq(boss.id, person.reportsTo))
    .leftJoin(viewer, eq(viewer.id, session.viewedBy))
    .where(
      and(
        eq(session.tokenHash, hashOf(token)),
        gt(session.expiresAt, sql`now()`),
        eq(person.active, true),
        // Whoever is at the keyboard (the viewer, when looking as someone) has a password of their
        // own and still works here; a desk's shared screen was opened with the desks' password.
        // On a developer's own computer anyone opens without a password (auth/local-open.ts).
        anyoneLocally ? undefined : sql`(${session.desk} is not null or coalesce(${viewer.passwordPending}, ${person.passwordPending}) = false)`,
        sql`coalesce(${viewer.active}, true)`,
        // A desk's screen stays a desk's: its seat's holder still works at that desk.
        sql`(${session.desk} is null or ${person.role} = ${session.desk})`,
      ),
    )
    .limit(1);
  if (!row || !isRole(row.role)) return null;

  // Keep a session in use alive, its end moved at most once a day.
  // A shared computer's session ends with the working day: never kept alive past it.
  // Its last use is noted at most once a minute: the Admin's Home counts who is online now (30 Nov).
  const extend =
    !row.viewerId && !DAY_SESSION_ROLES.includes(row.role) && row.expiresAt.getTime() - Date.now() < (SESSION_DAYS - 1) * DAY;
  if (extend)
    await db
      .update(session)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) })
      .where(eq(session.id, row.sessionId));
  else if (!row.viewerId && Date.now() - row.lastSeenAt.getTime() > MINUTE)
    await db.update(session).set({ lastSeenAt: new Date() }).where(eq(session.id, row.sessionId));

  // A desk's shared screen is the desk's, nobody's own (Aryan, 18-19 Nov): its name, not the name of
  // the seat it was opened on; no picture, no own password or two-step to manage.
  const desk = row.desk === "management" || row.desk === "finance" || row.desk === "dispatch" ? row.desk : null;
  if (desk)
    return {
      id: row.id,
      name: `${DESK_SCREEN_WORDS[desk]} desk`,
      email: null,
      title: null,
      role: row.role,
      roleLabel: ROLE_LABEL[row.role],
      business: row.businessCode ?? null,
      works: null,
      divisions: divisionsOf(row.seatDivisions, row.channelDivision ?? CHANNEL_DIVISION[row.channelCode ?? ""] ?? null),
      workspace: row.workspace ?? desk,
      photo: null,
      mustChangePassword: false,
      channel: null,
      area: null,
      reportsTo: null,
      viewedBy: null,
      deskScreen: desk,
    };

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    title: row.title,
    role: row.role,
    roleLabel: ROLE_LABEL[row.role],
    business: row.businessCode ?? null,
    works: row.works ?? null,
    divisions: divisionsOf(row.seatDivisions, row.channelDivision ?? CHANNEL_DIVISION[row.channelCode ?? ""] ?? null),
    workspace: row.workspace ?? null,
    photo: row.photo ?? null,
    twoStep: row.viewerId ? undefined : row.twoStep,
    // Someone looking as this person isn't asked to change their password.
    mustChangePassword: row.viewerId || anyoneLocally ? false : row.mustChangePassword,
    channel:
      row.channelCode && row.channelName
        ? { code: row.channelCode, name: row.channelName, division: row.channelDivision ?? null }
        : null,
    area:
      row.areaId && row.areaName
        ? { id: row.areaId, name: row.areaName, cities: row.areaCities ?? [] }
        : null,
    reportsTo: row.bossName ? { name: row.bossName, title: row.bossTitle } : null,
    viewedBy: row.viewerId ? { id: row.viewerId, name: row.viewerName ?? "", role: row.viewerRole ?? "" } : null,
    acting: actingOf(row),
    sessionId: row.sessionId,
  };
}

/** The end of today's working day in Manila (11 pm), or of tomorrow's if that has passed. */
export function endOfWorkingDay(now = new Date()): Date {
  const manila = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const end = Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth(), manila.getUTCDate(), 23) - 8 * 60 * 60 * 1000;
  return new Date(end > now.getTime() ? end : end + DAY);
}
