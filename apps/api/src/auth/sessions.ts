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
import { securityPolicy } from "../security/rules";
import { onBiddingTeam } from "../tenders/service";
import { appsFrom, doorKey, SELLER_APPS, type WorkspaceKey, workspaceAllows, workspaceByKey } from "./workspaces";

/** The seller roles, lowest first. */
const SELLER_RANKS = ["medrep", "team_lead", "manager"];

/** The Government Bidding team has Bidding on top of their own app, as if given (the sign-in lets
 *  them in by the same team rule, auth/app-access.ts opensApp). */
const withBidding = (given: { apps: WorkspaceKey[]; roleApps: WorkspaceKey[] }, team: boolean) =>
  team && !given.apps.includes("bidding") ? { ...given, apps: [...given.apps, "bidding" as WorkspaceKey] } : given;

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


export const DAY_SESSION_ROLES: readonly string[] = ["management", "finance", "dispatch"];

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(
  db: Database,
  personId: number,
  viewedBy?: number,
  workspace?: string | null,
  /** When it ends, if not the usual (Management, Finance, Dispatch: the end of the working day). */
  until?: Date,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(session).values({
    tokenHash: hashOf(token),
    personId,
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
 *  a press, a key or a scroll end it (docs/PLAN.md 34). Only the Admin acts; others look. */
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
      // The central sign-in's session this one was opened by (phase E), read in the same query.
      centralSessionId: sql<string | null>`(select l.central_session_id::text from authz.session_link l where l.session_id = ${session.id})`,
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
      // The roles given on top of their seat, to them or to a group of theirs (authz): a session
      // opened in such a role's own app works in that role (PLAN 45, 9 Dec).
      heldOnTop: sql<string[] | null>`(select array_agg(distinct x.role) from (
          select r.role from authz.account_role r where r.person_id = ${person.id} and r.ended_at is null
          union select g.role from authz.group_role g
            join authz.group_member m on m.group_id = g.group_id
            join authz.group a on a.id = g.group_id and a.retired_at is null
          where m.person_id = ${person.id} and g.ended_at is null) x)`,
      // The apps given by name to their seat's role, to them or to a group of theirs (App access).
      granted: sql<string[] | null>`(select array_agg(distinct g.app) from app_grant g
          where g.ended_at is null and (g.role = ${person.role} or g.person_id = ${person.id}
            or g.group_id in (select m.group_id from authz.group_member m join authz.group a on a.id = m.group_id
              where m.person_id = ${person.id} and a.retired_at is null)))`,
      // On the Government Bidding team (tenders/service.ts onBiddingTeam): Bidding is theirs too,
      // on their portal and in the apps menu, without being given (the bidding team, 10 Dec 2026).
      onBidding: sql<boolean>`${onBiddingTeam(sql`${person.id}`)}`,
      photo: sql<number | null>`(select ph.id::int from person_photo ph where ph.person_id = ${person.id} and ph.archived_at is null)`,
      twoStep: sql<boolean>`exists (select 1 from person_two_step ts where ts.person_id = ${person.id} and ts.on_at is not null)`,
      // Their sign-in email has no mailbox yet and they have added no other email (migration 0206).
      needsEmail: sql<boolean>`(${person.mailbox} is not null and not exists (select 1 from person_email pe where pe.person_id = ${person.id} and pe.removed_at is null))`,
      // The business box their seat sits in (by its channel), so a seat's desk follows the chart.
      // Of two seats, the one that decides their screens (org/service.ts projectOrg): a lead seat
      // over one that leads nothing, else the first given.
      businessCode: sql<string | null>`(select seat_business_channel(h.seat_id) from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = ${person.id} and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id limit 1)`,
      // Office or field (docs/PLAN.md 29): their main seat's, else their channel's.
      works: sql<SeatWorks | null>`person_works(${person.id})`,
      field: sql<boolean>`coalesce(in_field_team(${person.id}), false)`,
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
        // own and still works here. A desk's shared screen (the desks' common password, taken off
        // 7 Dec) signs nobody in any more.
        sql`${session.desk} is null`,
        sql`coalesce(${viewer.passwordPending}, ${person.passwordPending}) = false`,
        sql`coalesce(${viewer.active}, true)`,
      ),
    )
    .limit(1);
  if (!row || !isRole(row.role)) return null;
  // Working in a role given on top (PLAN 45, the user, 9 Dec): a session opened in an app whose
  // roles their seat doesn't hold, but a role given on top does (Heads for a MedRep given Head),
  // works in that role there; every check then reads it. Their own app: their seat's role again.
  const desk = row.workspace ? workspaceByKey(row.workspace) : undefined;
  // In the seller apps (Sales Hub, CRM, PAP: PLAN 47) one person works in the highest seller role
  // they hold, at their seat or on top: a MedRep given Head is a Head there, with My team.
  const sellerRank = (one: string) => SELLER_RANKS.indexOf(one);
  const seller =
    desk && SELLER_APPS.includes(desk.key) && sellerRank(row.role) >= 0
      ? [row.role, ...(row.heldOnTop ?? [])].filter((one) => sellerRank(one) >= 0).sort((a, b) => sellerRank(b) - sellerRank(a))[0]
      : undefined;
  const inRole =
    seller ??
    (desk && !desk.team && !desk.roles.includes(row.role) ? desk.roles.find((one) => (row.heldOnTop ?? []).includes(one)) : undefined);
  const role = inRole && isRole(inRole) ? inRole : row.role;

  // Keep a session in use alive, its end moved at most once a day.
  // A shared computer's session ends with the working day: never kept alive past it.
  // Its last use is noted at most once a minute: the Admin's Home counts who is online now (30 Nov).
  // How long, and whose end with the day: the company's security policy (PLAN 45).
  const policy = await securityPolicy(db);
  const sharedComputer = policy.dayEndRoles.includes(row.role);
  const extend =
    !row.viewerId && !sharedComputer && row.expiresAt.getTime() - Date.now() < (policy.sessionDays - 1) * DAY;
  if (extend)
    await db
      .update(session)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + policy.sessionDays * DAY) })
      .where(eq(session.id, row.sessionId));
  else if (!row.viewerId && Date.now() - row.lastSeenAt.getTime() > MINUTE)
    await db.update(session).set({ lastSeenAt: new Date() }).where(eq(session.id, row.sessionId));

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    title: row.title,
    role,
    roleLabel: ROLE_LABEL[role],
    // Their seat's own role, when this session works in another given on top.
    seatRole: role !== row.role ? row.role : undefined,
    // The apps on top of their own, read in this same query (the Employee portal, the apps menu).
    ...withBidding(appsFrom(row.role, row.heldOnTop ?? [], row.granted ?? []), row.onBidding && workspaceAllows("bidding", row.role)),
    business: row.businessCode ?? null,
    works: row.works ?? null,
    field: row.field === true,
    divisions: divisionsOf(row.seatDivisions, row.channelDivision ?? CHANNEL_DIVISION[row.channelCode ?? ""] ?? null),
    // An old seller door's session reads as Sales Hub (PLAN 47).
    workspace: row.workspace ? doorKey(row.workspace) : null,
    photo: row.photo ?? null,
    twoStep: row.viewerId ? undefined : row.twoStep,
    // The policy asks their role to use two-step and it isn't on: nothing else opens until it is.
    twoStepRequired: row.viewerId ? undefined : !row.twoStep && policy.twoStepRoles.includes(row.role) ? true : undefined,
    idleMinutes: sharedComputer ? policy.idleMinutes : null,
    needsEmail: row.viewerId ? undefined : row.needsEmail || undefined,
    // Someone looking as this person isn't asked to change their password.
    mustChangePassword: row.viewerId ? false : row.mustChangePassword,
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
    centralSessionId: row.centralSessionId ?? null,
  };
}

/** The end of today's working day in Manila (11 pm), or of tomorrow's if that has passed. */
export function endOfWorkingDay(now = new Date()): Date {
  const manila = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const end = Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth(), manila.getUTCDate(), 23) - 8 * 60 * 60 * 1000;
  return new Date(end > now.getTime() ? end : end + DAY);
}
