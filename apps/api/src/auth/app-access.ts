// App access (PLAN 45, the One Admin Panel, 9 Dec 2026): each role keeps its own department; the
// Admin gives extra apps on top, to a role, a group or one person, and takes them back. A grant
// opens the door only: signing in on that app's page, its tile and its menu. What the person may
// do inside still comes from their roles and permissions, checked on every call. Bidding keeps its
// team rule (the Government Bidding team opens it); a grant adds people on top of the team.
// Grants end, never deleted; every change is on the Activity log (setup_change, app "apps").

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { companyHasApp, keepCompanyApps } from "../companies/context";
import { allow, Refusal } from "../http";
import { ROLE_LABEL, ROLES } from "../people/roles";
import { inBiddingTeam } from "../tenders/service";
import type { AppAccess, Me, Role } from "../types";
import { appsFrom, GIVABLE_APPS, ownWorkspace, type WorkspaceKey, workspaceAllows, workspaceByKey } from "./workspaces";

/** The apps given to this person on top of their own seat's: to their role, a group they are in,
 *  or them (App access); and the app of each role given on top of their seat, to them or to a group
 *  of theirs (Dispatch brings Dispatch, Head brings Heads: the user, 9 Dec, "the name of the app it
 *  is"). A role never brings an app of another name. `roleApps`: the ones that come with a role
 *  (a session opened there works in that role, auth/sessions.ts). The Admin panel is never given. */
export async function appsGiven(db: Database, personId: number, seatRole: Role): Promise<{ apps: WorkspaceKey[]; roleApps: WorkspaceKey[] }> {
  const found = await rows<{ app: string }>(
    db,
    sql`select distinct g.app from app_grant g
      where g.ended_at is null and (
        g.role = ${seatRole} or g.person_id = ${personId}
        or g.group_id in (select m.group_id from authz.group_member m join authz.group a on a.id = m.group_id
          where m.person_id = ${personId} and a.retired_at is null))`,
  );
  const roles = await rows<{ role: string }>(
    db,
    sql`select r.role from authz.account_role r where r.person_id = ${personId} and r.ended_at is null
      union
      select g.role from authz.group_role g
        join authz.group_member m on m.group_id = g.group_id
        join authz.group a on a.id = g.group_id and a.retired_at is null
      where m.person_id = ${personId} and g.ended_at is null`,
  );
  return keepCompanyApps(
    appsFrom(
      seatRole,
      roles.map((one) => one.role),
      found.map((one) => one.app),
    ),
  );
}

export async function givenApps(db: Database, personId: number, seatRole: Role): Promise<WorkspaceKey[]> {
  return (await appsGiven(db, personId, seatRole)).apps;
}

/** May this person sign in at this department: their role's own (Bidding: its team too), or given. */
export async function opensApp(db: Database, key: WorkspaceKey, personId: number, role: Role): Promise<boolean> {
  // An app this company doesn't have opens for nobody (PLAN 51).
  if (!companyHasApp(key)) return false;
  const team = workspaceByKey(key)?.team;
  if (
    workspaceAllows(key, role) &&
    (team === "bidding" ? await inBiddingTeam(db, personId) : team === "field" ? await inFieldTeam(db, personId) : true)
  )
    return true;
  return (await givenApps(db, personId, role)).includes(key);
}

/** Whether a person opens Field (PLAN 50): a field MedRep, or a lead or head with field people. */
export async function inFieldTeam(db: Database, personId: number): Promise<boolean> {
  const [found] = await rows<{ ok: boolean }>(db, sql`select coalesce(in_field_team(${personId}), false) as ok`);
  return found?.ok === true;
}

export async function readAppAccess(db: Database, me: Me): Promise<AppAccess> {
  allow(me, ["admin"], "see app access");
  const found = await rows<{
    id: number;
    app: string;
    role: string | null;
    group_id: number | null;
    group_label: string | null;
    person_id: number | null;
    person_name: string | null;
    by_name: string | null;
    granted_at: string;
  }>(
    db,
    sql`select g.id::int, g.app, g.role, g.group_id::int, a.label as group_label, g.person_id::int, p.name as person_name,
        b.name as by_name, g.granted_at::text
      from app_grant g
      left join authz.group a on a.id = g.group_id
      left join person p on p.id = g.person_id
      left join person b on b.id = g.granted_by
      where g.ended_at is null
      order by g.app, g.granted_at`,
  );
  let change = true;
  try {
    allow(me, ["admin"], "change app access");
  } catch {
    change = false;
  }
  return {
    grants: found.map((one) => ({
      id: one.id,
      app: one.app,
      appLabel: workspaceByKey(one.app)?.label ?? one.app,
      to: one.role
        ? { kind: "role", id: one.role, label: ROLE_LABEL[one.role as Role] ?? one.role }
        : one.group_id
          ? { kind: "group", id: String(one.group_id), label: one.group_label ?? "A group" }
          : { kind: "person", id: String(one.person_id), label: one.person_name ?? "Someone" },
      grantedBy: one.by_name,
      grantedAt: one.granted_at,
    })),
    apps: GIVABLE_APPS.filter(companyHasApp).map((key) => {
      const app = workspaceByKey(key);
      return { key, label: app?.label ?? key, roles: [...(app?.roles ?? [])], team: Boolean(app?.team) };
    }),
    can: { change },
  };
}

export type AppGrantInput = { app: string; role?: string | null; groupId?: number | null; personId?: number | null };

export async function giveApp(db: Database, me: Me, input: AppGrantInput): Promise<{ id: number }> {
  allow(me, ["admin"], "change app access");
  const key = input.app as WorkspaceKey;
  const app = workspaceByKey(key);
  if (!app || !GIVABLE_APPS.includes(key)) throw new Refusal(400, "invalid", "That app can't be given.", "app");
  if (!companyHasApp(key)) throw new Refusal(400, "invalid", `The company doesn't have ${app.label}: ask us to switch it on.`, "app");
  const targets = [input.role, input.groupId, input.personId].filter((one) => one !== null && one !== undefined);
  if (targets.length !== 1) throw new Refusal(400, "invalid", "Pick a role, a group or a person.", "to");
  let toLabel = "";
  if (input.role) {
    const role = input.role as Role;
    if (!(ROLES as readonly string[]).includes(role)) throw new Refusal(400, "invalid", "There is no such role.", "role");
    // Already theirs (Bidding aside: its role holders open it only inside the team).
    if (app.roles.includes(role) && !app.team)
      throw new Refusal(400, "invalid", `${ROLE_LABEL[role]} already opens ${app.label}: it is their own.`, "role");
    toLabel = ROLE_LABEL[role];
  } else if (input.groupId) {
    const [group] = await rows<{ label: string }>(db, sql`select label from authz.group where id = ${input.groupId} and retired_at is null`);
    if (!group) throw new Refusal(404, "not_found", "That group isn't there.", "groupId");
    toLabel = `the group ${group.label}`;
  } else if (input.personId) {
    const [person] = await rows<{ name: string; role: string; active: boolean }>(
      db,
      sql`select name, role, active from person where id = ${input.personId}`,
    );
    if (!person) throw new Refusal(404, "not_found", "That person isn't there.", "personId");
    if (!person.active) throw new Refusal(400, "invalid", `${person.name}'s account is off.`, "personId");
    if (input.personId === me.id) throw new Refusal(403, "forbidden", "You can't give apps to yourself.", "personId");
    if (app.roles.includes(person.role as Role) && !app.team)
      throw new Refusal(400, "invalid", `${person.name} already opens ${app.label}: it is their own.`, "personId");
    toLabel = person.name;
  }
  return db.transaction(async (tx) => {
    const [same] = await rows<{ id: number }>(
      tx,
      sql`select id::int from app_grant where ended_at is null and app = ${key}
        and role is not distinct from ${input.role ?? null}
        and group_id is not distinct from ${input.groupId ?? null}::bigint
        and person_id is not distinct from ${input.personId ?? null}::bigint`,
    );
    if (same) throw new Refusal(409, "conflict", `${app.label} is already given to ${toLabel}.`);
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into app_grant (app, role, group_id, person_id, granted_by)
        values (${key}, ${input.role ?? null}, ${input.groupId ?? null}, ${input.personId ?? null}, ${me.id})
        returning id::int`,
    );
    const after = { app: key, role: input.role ?? null, groupId: input.groupId ?? null, personId: input.personId ?? null };
    await tx.execute(
      sql`insert into setup_change (by_person, app, what, before, after)
        values (${me.id}, 'apps', ${`${app.label} given to ${toLabel}`}, null, ${JSON.stringify(after)}::jsonb)`,
    );
    return { id: made?.id ?? 0 };
  });
}

export async function takeAppBack(db: Database, me: Me, id: number, reason: string): Promise<void> {
  allow(me, ["admin"], "change app access");
  const why = reason.trim();
  if (why.length < 3) throw new Refusal(400, "invalid", "Say why, in a few words.", "reason");
  const access = await readAppAccess(db, me);
  const grant = access.grants.find((one) => one.id === id);
  if (!grant) throw new Refusal(404, "not_found", "That app grant isn't there, or was already taken back.");
  await db.transaction(async (tx) => {
    await tx.execute(sql`update app_grant set ended_at = now(), ended_by = ${me.id}, end_reason = ${why} where id = ${id} and ended_at is null`);
    await tx.execute(
      sql`insert into setup_change (by_person, app, what, before, after)
        values (${me.id}, 'apps', ${`${grant.appLabel} taken back from ${grant.to.label}: ${why}`}, ${JSON.stringify(grant)}::jsonb, null)`,
    );
  });
}
