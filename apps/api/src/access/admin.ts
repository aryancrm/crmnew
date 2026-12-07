// Access administration (5 Dec 2026, phase B): roles (system and custom, started from a preset or a
// copy), permission sets (the matrix lives here), roles given to people on top of their seat's, and
// "why may this person…?". Only the company's Admin changes it; the CEO reads.
//
// Guardrails, on every change, in one transaction:
//   - no permission is left to nobody (checked inside the transaction, before it commits);
//   - the Admin's own set keeps sign-in security;
//   - presets are read-only (a copy is made to change one); a system role keeps its own set;
//   - nobody changes their own access (no self-escalation), and a desk screen or someone only
//     looking changes nothing;
//   - each change: one line in authz.change_log, the activity log, the rules' version up.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { logActivity, whereFrom } from "../audit/activity";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { allow, type Env, idParam, lookingOnly, Refusal, readBody } from "../http";
import { ROLE_LABEL, type Role } from "../people/roles";
import type { AccessExplain, AccessPeople, AccessRoleRow, AccessRoles, AccessSetDetail, AccessSetRow, Me } from "../types";
import { ACCESS_ACTIONS, ACCESS_MODULES, ACTION_BY_CODE } from "./catalogue";
import { extraRolesOf, holdersOf, loadAccessRules, policyRefusal, scopedRolesOf, shadowMode } from "./rules";
import { notify, peopleIn } from "../notify/service";
import { systemSetCode } from "./sync";

const READERS: Role[] = ["admin", "ceo"];
const CHANGERS: Role[] = ["admin"];
export type Where = { ip: string | null; device: string | null };

/** The Admin's own set always keeps these (sign-in security, this administration). */
const LOCKED_FOR_ADMIN = ACCESS_ACTIONS.filter((one) => one.module === "Accounts & sign-in" && one.roles?.includes("admin")).map(
  (one) => one.code,
);

export const readable = (me: Me) => allow(me, READERS, "see roles and permissions");
export function changer(me: Me) {
  allow(me, CHANGERS, "change roles and permissions");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
}

/** Every role a person holds: their seat's and each one given on top, to them or to a group of
 *  theirs, over the whole company or a part. */
export function rolesHeldBy(me: Me): Set<string> {
  return new Set<string>([me.role, ...extraRolesOf(me.id), ...scopedRolesOf(me.id)]);
}

/** Nobody adds to their own access (7 Dec, the review: the Admin ticked HR's permissions into its
 *  own role's set and opened Payroll). A set used by a role the changer holds gains nothing from
 *  them, and their own role takes on no further set; taking away stays allowed. */
async function notOwnRole(db: Runner, me: Me, roles: string[]) {
  const mine = rolesHeldBy(me);
  const own = roles.find((code) => mine.has(code));
  if (!own) return;
  const [role] = await rows<{ label: string }>(db, sql`select label from authz.role where code = ${own}`);
  throw new Refusal(403, "not_allowed", `Nobody adds to their own access: ${role?.label ?? own} is your own role.`);
}

/** The Admin's and the CEO's roles come with their own logins and are never handed on top of a
 *  seat, to a person or a group, nor copied into a new role (7 Dec, the review: a MedRep given
 *  "CEO" opened Payroll, HR and the audit log). */
export const TOP_ROLES: readonly string[] = ["admin", "ceo"];
export function notTopRole(role: { code: string; label: string }, how: "given" | "copied") {
  if (TOP_ROLES.includes(role.code))
    throw new Refusal(
      400,
      "invalid",
      how === "given"
        ? `${role.label} is never given on top of a seat: it comes with the ${role.label}'s own login.`
        : `${role.label} is never copied: build the new role from a preset or from the permissions it needs.`,
      how === "given" ? "role" : "copyRole",
    );
}

/** The CEO is told each time a role is given on top (to a person or a group), with the reason. */
export async function tellCeoOfGrant(db: Runner, me: Me, words: string, reason: string, key: string) {
  const ceos = (await peopleIn(db, ["ceo"])).filter((id) => id !== me.id && id !== me.viewedBy?.id);
  await notify(db, { to: ceos, kind: "access", title: words, body: `Reason: ${reason}`, link: "/admin/assignments", key });
}

// ------------------------------------------------------------------ reading

async function setRows(db: Runner): Promise<AccessSetRow[]> {
  const sets = await rows<{ id: number; code: string; label: string; description: string | null; system: boolean; preset: boolean; permissions: number }>(
    db,
    sql`select s.id::int as id, s.code, s.label, s.description, s.system, s.preset,
        (select count(*)::int from authz.permission_set_item i join authz.permission p on p.code = i.permission and p.retired_at is null
          where i.set_id = s.id) as permissions
      from authz.permission_set s where s.retired_at is null order by s.preset, s.system desc, s.label`,
  );
  const links = await rows<{ set: number; code: string; label: string }>(
    db,
    sql`select l.set_id::int as set, r.code, r.label from authz.role_permission_set l join authz.role r on r.code = l.role and r.retired_at is null`,
  );
  return sets.map((one) => ({
    ...one,
    ownRole: one.code.startsWith("role:") ? one.code.slice(5) : null,
    roles: links.filter((link) => link.set === one.id).map(({ code, label }) => ({ code, label })),
  }));
}

export async function accessRoles(db: Database, me: Me): Promise<AccessRoles> {
  readable(me);
  await loadAccessRules(db);
  const roles = await rows<{ code: string; label: string; description: string | null; system: boolean; adminOnly: boolean; seat: number; given: number; permissions: number }>(
    db,
    sql`select r.code, r.label, r.description, r.system, r.admin_only as "adminOnly",
        (select count(*)::int from person p where p.active and p.role = r.code) as seat,
        (select count(distinct a.person_id)::int from authz.account_role a where a.role = r.code and a.ended_at is null) as given,
        (select count(distinct i.permission)::int from authz.role_permission_set l join authz.permission_set_item i on i.set_id = l.set_id
          join authz.permission p on p.code = i.permission and p.retired_at is null where l.role = r.code) as permissions
      from authz.role r where r.retired_at is null order by r.system desc, r.sort, r.label`,
  );
  const sets = await setRows(db);
  const out: AccessRoleRow[] = roles.map((role) => ({
    code: role.code,
    label: role.label,
    description: role.description,
    system: role.system,
    adminOnly: role.adminOnly,
    sets: sets
      .filter((set) => set.roles.some((one) => one.code === role.code))
      .map((set) => ({ id: set.id, code: set.code, label: set.label, preset: set.preset, own: set.ownRole === role.code })),
    people: { seat: role.seat, given: role.given },
    permissions: role.permissions,
  }));
  return { roles: out, sets, can: { change: CHANGERS.includes(me.role) && !lookingOnly(me) } };
}

export async function accessSet(db: Database, me: Me, setId: number): Promise<AccessSetDetail> {
  readable(me);
  const set = (await setRows(db)).find((one) => one.id === setId);
  if (!set) throw new Refusal(404, "not_found", "No such permission set.");
  const items = (await rows<{ permission: string }>(db, sql`select permission from authz.permission_set_item where set_id = ${setId}`)).map(
    (one) => one.permission,
  );
  return {
    set,
    modules: [...ACCESS_MODULES],
    permissions: ACCESS_ACTIONS.map((one) => ({ code: one.code, label: one.label, module: one.module, kind: one.kind, fixed: one.roles === null })),
    items,
    locked: set.code === systemSetCode("admin") ? LOCKED_FOR_ADMIN : [],
    editable: !set.preset,
  };
}

export async function accessPeople(db: Database, me: Me, asked: { q?: string | null }): Promise<AccessPeople> {
  readable(me);
  const words = asked.q?.trim().toLowerCase() || null;
  const people = await rows<{ personId: number; name: string; email: string | null; active: boolean; seatRole: string; title: string | null }>(
    db,
    sql`select p.id::int as "personId", p.name, p.email, p.active, p.role as "seatRole", p.title
      from person p where (${words}::text is null or lower(p.name || ' ' || coalesce(p.email, '')) like '%' || ${words} || '%')
      order by p.active desc, p.name limit 300`,
  );
  const grants = await rows<{ id: number; person: number; role: string; label: string; reason: string | null; grantedAt: string; grantedBy: string | null; scope: string }>(
    db,
    sql`select a.id::int as id, a.person_id::int as person, a.role, r.label, a.reason, a.granted_at::text as "grantedAt", g.name as "grantedBy",
        case s.kind when 'company' then 'Whole company' when 'channel' then 'Channel ' || c.code when 'area' then 'Area ' || ar.name
          else 'Unit ' || u.name end as scope
      from authz.account_role a join authz.role r on r.code = a.role join authz.scope s on s.id = a.scope_id
      left join person g on g.id = a.granted_by left join channel c on c.id = s.channel_id left join area ar on ar.id = s.area_id
      left join org_unit u on u.id = s.org_unit_id
      where a.ended_at is null order by a.granted_at`,
  );
  const roles = await rows<{ code: string; label: string; system: boolean }>(
    db,
    sql`select code, label, system from authz.role where retired_at is null order by system desc, sort, label`,
  );
  return {
    people: people.map((one) => ({
      ...one,
      seatRoleLabel: ROLE_LABEL[one.seatRole as Role] ?? one.seatRole,
      given: grants.filter((grant) => grant.person === one.personId).map(({ person: _person, ...grant }) => grant),
    })),
    roles,
    can: { change: CHANGERS.includes(me.role) && !lookingOnly(me) },
  };
}

/** Why a person may, or may not, do a permission: their roles, and the sets that give it. */
export async function explainAccess(db: Database, me: Me, personId: number, code: string): Promise<AccessExplain> {
  readable(me);
  const action = ACTION_BY_CODE.get(code);
  if (!action) throw new Refusal(404, "not_found", "No such permission.");
  const [person] = await rows<{ id: number; name: string; role: string; active: boolean }>(
    db,
    sql`select id::int as id, name, role, active from person where id = ${personId}`,
  );
  if (!person) throw new Refusal(404, "not_found", "No such person.");
  const out: AccessExplain = { person: { id: person.id, name: person.name }, permission: { code, label: action.label, module: action.module }, allowed: false, reasons: [] };
  if (!person.active) {
    out.reasons.push(`${person.name} has left or their login is switched off: they can't sign in at all.`);
    return out;
  }
  if (action.roles === null) {
    out.reasons.push("This one is decided by the system's rules as it runs (per report, per team), not by roles.");
    out.allowed = true;
    return out;
  }
  const held = await rows<{ role: string; label: string; from: string; set: string }>(
    db,
    sql`with mine as (
          select ${person.role}::text as role, 'their seat' as source
          union select a.role, case s.kind when 'company' then 'given on top' else 'given on top, only over ' ||
              case s.kind when 'channel' then 'the ' || (select code from channel where id = s.channel_id) || ' channel'
                when 'area' then 'the area ' || (select name from area where id = s.area_id)
                else (select name from org_unit where id = s.org_unit_id) || ' and below' end end
            from authz.account_role a join authz.scope s on s.id = a.scope_id where a.person_id = ${person.id} and a.ended_at is null
          union select g.role, 'through the group ' || gr.label
            from authz.group_role g join authz.group_member m on m.group_id = g.group_id and m.person_id = ${person.id}
            join authz.group gr on gr.id = g.group_id and gr.retired_at is null where g.ended_at is null)
        select m.role, r.label, m.source as from, s.label as set
        from mine m join authz.role r on r.code = m.role and r.retired_at is null
        join authz.role_permission_set l on l.role = m.role join authz.permission_set s on s.id = l.set_id
        join authz.permission_set_item i on i.set_id = s.id and i.permission = ${code}`,
  );
  if (held.length) {
    out.allowed = true;
    for (const one of held) out.reasons.push(`Allowed: as ${one.label} (${one.from}), through the set "${one.set}".`);
  } else {
    const mine = await rows<{ label: string }>(
      db,
      sql`select r.label from authz.role r where r.code = ${person.role}
        or r.code in (select role from authz.account_role where person_id = ${person.id} and ended_at is null)`,
    );
    const holders = await rows<{ label: string }>(
      db,
      sql`select distinct r.label from authz.role r join authz.role_permission_set l on l.role = r.code
        join authz.permission_set_item i on i.set_id = l.set_id and i.permission = ${code} where r.retired_at is null`,
    );
    out.reasons.push(`Denied: none of ${person.name}'s roles (${mine.map((one) => one.label).join(", ")}) holds it.`);
    out.reasons.push(holders.length ? `Roles that do: ${holders.map((one) => one.label).join(", ")}.` : "No role holds it.");
  }
  const blocked = policyRefusal({ id: person.id, role: person.role as Role }, action.key.replace(/-/g, " "));
  if (blocked) {
    out.allowed = false;
    out.reasons.unshift(`Refused now by the policy "${blocked}" (a policy wins over every role).`);
  }
  if (shadowMode()) out.reasons.push("This server runs in shadow mode: the code's own roles still decide.");
  return out;
}

// ------------------------------------------------------------------ changing

/** Permissions nobody would hold (not counting those decided as the code runs). */
async function uncovered(tx: Runner): Promise<string[]> {
  const rowsFound = await rows<{ label: string }>(
    tx,
    sql`select p.label from authz.permission p where p.retired_at is null and not p.fixed and not exists (
          select 1 from authz.permission_set_item i join authz.role_permission_set l on l.set_id = i.set_id
          join authz.role r on r.code = l.role and r.retired_at is null where i.permission = p.code)`,
  );
  return rowsFound.map((one) => one.label);
}

/** One change: its work, then the guardrails, the record, the version, all or nothing. */
export async function change(db: Database, me: Me, where: Where, what: string, detail: object, work: (tx: Runner) => Promise<void>) {
  const before = new Set(await uncovered(db));
  await db.transaction(async (tx) => {
    await work(tx);
    const lost = (await uncovered(tx)).filter((one) => !before.has(one));
    if (lost.length)
      throw new Refusal(
        400,
        "invalid",
        `Nobody could do this any more: ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? ` and ${lost.length - 3} more` : ""}. Give it to another role first.`,
      );
    const [admin] = await rows<{ missing: number }>(
      tx,
      sql`select count(*)::int as missing from unnest(${`{${LOCKED_FOR_ADMIN.join(",")}}`}::text[]) need(code)
        where not exists (select 1 from authz.permission_set_item i join authz.permission_set s on s.id = i.set_id
          where s.code = ${systemSetCode("admin")} and i.permission = need.code)`,
    );
    if ((admin?.missing ?? 0) > 0) throw new Refusal(400, "invalid", "The Admin always keeps sign-in security.");
    await tx.execute(
      sql`insert into authz.change_log (by_person, through, what, detail)
        values (${me.viewedBy?.id ?? me.id}, ${me.viewedBy ? me.id : null}, ${what}, ${JSON.stringify(detail)}::jsonb)`,
    );
    await tx.execute(sql`update authz.state set version = version + 1`);
  });
  await loadAccessRules(db, true);
  await logActivity(db, {
    kind: "change",
    what: `Roles & permissions: ${what}`,
    doerId: me.viewedBy?.id ?? me.id,
    throughId: me.viewedBy ? me.id : null,
    sessionId: me.sessionId,
    ...where,
  });
}

export const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "r_$1")
    .slice(0, 40) || "role";

export async function roleRow(db: Runner, code: string) {
  const [role] = await rows<{ code: string; label: string; system: boolean }>(
    db,
    sql`select code, label, system from authz.role where code = ${code} and retired_at is null`,
  );
  if (!role) throw new Refusal(404, "not_found", "No such role.");
  return role;
}

async function setRow(db: Runner, id: number) {
  const [set] = await rows<{ id: number; code: string; label: string; preset: boolean; system: boolean }>(
    db,
    sql`select id::int as id, code, label, preset, system from authz.permission_set where id = ${id} and retired_at is null`,
  );
  if (!set) throw new Refusal(404, "not_found", "No such permission set.");
  return set;
}

/** A new custom role, from a preset (it uses the preset's set), a role (its sets), or empty; with its
 *  own set beside, for what it adds. */
export async function makeRole(
  db: Database,
  me: Me,
  input: { label: string; description?: string | null; presetSetId?: number | null; copyRole?: string | null },
  where: Where,
): Promise<{ code: string }> {
  changer(me);
  const label = input.label.trim().replace(/\s+/g, " ");
  if (label.length < 2) throw new Refusal(400, "invalid", "Name the role.", "label");
  const [clash] = await rows(db, sql`select 1 from authz.role where lower(label) = lower(${label}) and retired_at is null`);
  if (clash) throw new Refusal(409, "taken", "A role has that name already.", "label");
  let code = slug(label);
  for (let n = 2; (await rows(db, sql`select 1 from authz.role where code = ${code}`)).length; n++) code = `${slug(label).slice(0, 36)}_${n}`;
  const preset = input.presetSetId ? await setRow(db, input.presetSetId) : null;
  if (preset && !preset.preset) throw new Refusal(400, "invalid", "Pick one of the presets.", "presetSetId");
  const copy = input.copyRole ? await roleRow(db, input.copyRole) : null;
  if (copy) notTopRole(copy, "copied");
  await change(db, me, where, `New role ${label}${preset ? ` from the preset ${preset.label}` : copy ? ` as a copy of ${copy.label}` : ""}`, { code, preset: preset?.code, copy: copy?.code }, async (tx) => {
    await tx.execute(
      sql`insert into authz.role (code, label, description, system, sort, created_by)
        values (${code}, ${label}, ${input.description?.trim() || null}, false, 500, ${me.viewedBy?.id ?? me.id})`,
    );
    const [own] = await rows<{ id: number }>(
      tx,
      sql`insert into authz.permission_set (code, label, description, created_by)
        values (${`role:${code}`}, ${`${label}: own permissions`}, 'What this role adds to its other sets.', ${me.viewedBy?.id ?? me.id})
        returning id::int as id`,
    );
    await tx.execute(sql`insert into authz.role_permission_set (role, set_id) values (${code}, ${own?.id})`);
    if (preset) await tx.execute(sql`insert into authz.role_permission_set (role, set_id) values (${code}, ${preset.id})`);
    if (copy)
      await tx.execute(
        sql`insert into authz.role_permission_set (role, set_id)
          select ${code}, l.set_id from authz.role_permission_set l join authz.permission_set s on s.id = l.set_id
          where l.role = ${copy.code} and s.code <> ${`role:${copy.code}`}
          on conflict do nothing`,
      );
    // A copy also gets what the copied role's own set holds, in the new role's own set.
    if (copy)
      await tx.execute(
        sql`insert into authz.permission_set_item (set_id, permission)
          select ${own?.id}, i.permission from authz.permission_set_item i join authz.permission_set s on s.id = i.set_id
          where s.code = ${`role:${copy.code}`} on conflict do nothing`,
      );
  });
  return { code };
}

export async function changeRole(db: Database, me: Me, code: string, input: { label?: string; description?: string | null }, where: Where) {
  changer(me);
  const role = await roleRow(db, code);
  const label = input.label?.trim().replace(/\s+/g, " ");
  if (label !== undefined && label.length < 2) throw new Refusal(400, "invalid", "Name the role.", "label");
  await change(db, me, where, `Role ${role.label} renamed or described`, { code, label, description: input.description }, async (tx) => {
    if (label) await tx.execute(sql`update authz.role set label = ${label} where code = ${code}`);
    if (input.description !== undefined) await tx.execute(sql`update authz.role set description = ${input.description?.trim() || null} where code = ${code}`);
  });
}

/** A set used by a role, or no longer (a system role keeps its own). */
export async function linkSet(db: Database, me: Me, code: string, setId: number, on: boolean, where: Where) {
  changer(me);
  const role = await roleRow(db, code);
  const set = await setRow(db, setId);
  if (!on && set.code === `role:${code}`) throw new Refusal(400, "invalid", "A role keeps its own set.");
  if (on) await notOwnRole(db, me, [code]);
  await change(db, me, where, `${role.label} ${on ? "now uses" : "no longer uses"} the set ${set.label}`, { role: code, set: set.code, on }, async (tx) => {
    if (on) await tx.execute(sql`insert into authz.role_permission_set (role, set_id) values (${code}, ${setId}) on conflict do nothing`);
    else await tx.execute(sql`delete from authz.role_permission_set where role = ${code} and set_id = ${setId}`);
  });
}

export async function makeSet(db: Database, me: Me, input: { label: string; description?: string | null; copyFrom?: number | null }, where: Where) {
  changer(me);
  const label = input.label.trim().replace(/\s+/g, " ");
  if (label.length < 2) throw new Refusal(400, "invalid", "Name the set.", "label");
  const from = input.copyFrom ? await setRow(db, input.copyFrom) : null;
  let code = `set:${slug(label)}`;
  for (let n = 2; (await rows(db, sql`select 1 from authz.permission_set where code = ${code}`)).length; n++) code = `set:${slug(label).slice(0, 36)}_${n}`;
  let id = 0;
  await change(db, me, where, `New permission set ${label}${from ? ` as a copy of ${from.label}` : ""}`, { code, from: from?.code }, async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into authz.permission_set (code, label, description, created_by)
        values (${code}, ${label}, ${input.description?.trim() || null}, ${me.viewedBy?.id ?? me.id}) returning id::int as id`,
    );
    id = made?.id as number;
    if (from)
      await tx.execute(
        sql`insert into authz.permission_set_item (set_id, permission) select ${id}, permission from authz.permission_set_item where set_id = ${from.id}`,
      );
  });
  return { id };
}

/** A set's name, description and permissions (all it holds from now on). */
export async function changeSet(
  db: Database,
  me: Me,
  setId: number,
  input: { label?: string; description?: string | null; grant?: string[] },
  where: Where,
) {
  changer(me);
  const set = await setRow(db, setId);
  if (set.preset) throw new Refusal(400, "invalid", "A preset stays as it is: copy it to change it.");
  const unknown = input.grant?.filter((code) => !ACTION_BY_CODE.has(code)) ?? [];
  if (unknown.length) throw new Refusal(400, "invalid", `No such permission: ${unknown[0]}.`);
  const have = (await rows<{ permission: string }>(db, sql`select permission from authz.permission_set_item where set_id = ${setId}`)).map(
    (one) => one.permission,
  );
  const gains = input.grant ? input.grant.filter((code) => !have.includes(code) && ACTION_BY_CODE.get(code)?.roles !== null) : [];
  const loses = input.grant ? have.filter((code) => !input.grant?.includes(code)) : [];
  if (gains.length)
    await notOwnRole(
      db,
      me,
      (await rows<{ role: string }>(db, sql`select l.role from authz.role_permission_set l join authz.role r on r.code = l.role and r.retired_at is null where l.set_id = ${setId}`)).map(
        (one) => one.role,
      ),
    );
  const words = [
    gains.length ? `gains: ${gains.map((code) => ACTION_BY_CODE.get(code)?.label).join(", ")}` : "",
    loses.length ? `loses: ${loses.map((code) => ACTION_BY_CODE.get(code)?.label ?? code).join(", ")}` : "",
    input.label && input.label !== set.label ? `renamed ${input.label}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  if (!words && input.description === undefined) return;
  await change(db, me, where, `Set ${set.label} ${words || "described"}`, { set: set.code, gains, loses }, async (tx) => {
    for (const code of gains) await tx.execute(sql`insert into authz.permission_set_item (set_id, permission) values (${setId}, ${code}) on conflict do nothing`);
    for (const code of loses) await tx.execute(sql`delete from authz.permission_set_item where set_id = ${setId} and permission = ${code}`);
    if (input.label?.trim()) await tx.execute(sql`update authz.permission_set set label = ${input.label.trim()} where id = ${setId}`);
    if (input.description !== undefined)
      await tx.execute(sql`update authz.permission_set set description = ${input.description?.trim() || null} where id = ${setId}`);
  });
}

export type ScopeAsked = { kind: "company" | "channel" | "area" | "org_unit"; id?: number | null };

/** The scope's row (made the first time it's used) and its words. */
export async function scopeRow(db: Runner, asked: ScopeAsked | null | undefined): Promise<{ id: number; words: string }> {
  const kind = asked?.kind ?? "company";
  if (kind === "company") {
    const [one] = await rows<{ id: number }>(db, sql`select id::int as id from authz.scope where kind = 'company'`);
    return { id: one?.id as number, words: "the whole company" };
  }
  const id = asked?.id;
  if (!id) throw new Refusal(400, "invalid", "Pick which part of the company.", "scope");
  const table = { channel: sql`select code || ' (' || name || ')' as name from channel where id = ${id}`, area: sql`select name from area where id = ${id}`, org_unit: sql`select name from org_unit where id = ${id} and active` }[kind];
  const [named] = await rows<{ name: string }>(db, table);
  if (!named) throw new Refusal(404, "not_found", "No such part of the company.", "scope");
  const column = { channel: sql`channel_id`, area: sql`area_id`, org_unit: sql`org_unit_id` }[kind];
  await db.execute(sql`insert into authz.scope (kind, ${column}) values (${kind}, ${id}) on conflict do nothing`);
  const [one] = await rows<{ id: number }>(db, sql`select id::int as id from authz.scope where kind = ${kind} and ${column} = ${id}`);
  const words = { channel: `the ${named.name} channel`, area: `the area ${named.name}`, org_unit: `${named.name} and below` }[kind];
  return { id: one?.id as number, words };
}

/** The parts of the company a role can be given over (phase C). */
export async function accessScopes(db: Database, me: Me) {
  readable(me);
  const channels = await rows<{ id: number; label: string }>(db, sql`select id::int as id, code || ' · ' || name as label from channel where active order by sort`);
  const areas = await rows<{ id: number; label: string }>(db, sql`select id::int as id, name as label from area order by name`);
  const units = await rows<{ id: number; label: string; parent: number | null }>(
    db,
    sql`select id::int as id, name as label, parent_id::int as parent from org_unit where active order by sort, name`,
  );
  return { channels, areas, units };
}

/** A role given to a person on top of their seat's: over the whole company, or over a channel, an
 *  area, or a unit and all under it (phase C: lists that know the scope show that part; elsewhere a
 *  role over part of the company opens nothing). */
export async function giveRole(
  db: Database,
  me: Me,
  personId: number,
  input: { role: string; reason: string; scope?: ScopeAsked | null },
  where: Where,
) {
  changer(me);
  if (personId === me.id || personId === me.viewedBy?.id) throw new Refusal(403, "not_allowed", "Nobody changes their own access: ask another Admin.");
  const role = await roleRow(db, input.role);
  notTopRole(role, "given");
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Refusal(400, "invalid", "Say why they get it.", "reason");
  const [person] = await rows<{ name: string; role: string; active: boolean }>(db, sql`select name, role, active from person where id = ${personId}`);
  if (!person?.active) throw new Refusal(404, "not_found", "No such person working here.");
  if (person.role === role.code) throw new Refusal(409, "taken", `${person.name} has it already from their seat.`);
  const scope = await scopeRow(db, input.scope);
  const [held] = await rows(
    db,
    sql`select 1 from authz.account_role where person_id = ${personId} and role = ${role.code} and scope_id = ${scope.id} and ended_at is null`,
  );
  if (held) throw new Refusal(409, "taken", `${person.name} has it already over ${scope.words}.`);
  // Separation of duties against every role they hold, their seat's too (the table's own guard
  // sees only the roles given on top).
  const [clash] = await rows<{ label: string; reason: string }>(
    db,
    sql`select r.label, c.reason from authz.role_conflict c join authz.role r on r.code = case when c.role_a = ${role.code} then c.role_b else c.role_a end
      where (c.role_a = ${role.code} or c.role_b = ${role.code})
        and r.code in (select ${person.role}::text union select role from authz.account_role where person_id = ${personId} and ended_at is null)`,
  );
  if (clash)
    throw new Refusal(409, "conflict", `${role.label} can't be held together with ${clash.label} (separation of duties: ${clash.reason}).`);
  await change(db, me, where, `${person.name} given ${role.label} over ${scope.words}: ${reason}`, { person: personId, role: role.code, scope: scope.id, reason }, async (tx) => {
    try {
      await tx.execute(
        sql`insert into authz.account_role (person_id, role, scope_id, source, granted_by, reason)
          values (${personId}, ${role.code}, ${scope.id}, 'admin', ${me.viewedBy?.id ?? me.id}, ${reason})`,
      );
    } catch (error) {
      if (String((error as { cause?: { message?: string } }).cause?.message ?? error).includes("conflicts with role"))
        throw new Refusal(409, "conflict", `${role.label} can't be held together with one of ${person.name}'s roles (separation of duties).`);
      throw error;
    }
    const [made] = await rows<{ id: number }>(
      tx,
      sql`select id::int as id from authz.account_role where person_id = ${personId} and role = ${role.code} and scope_id = ${scope.id} and ended_at is null`,
    );
    await tellCeoOfGrant(tx, me, `${person.name} was given the role ${role.label} over ${scope.words}`, reason, `access-grant-${made?.id}`);
  });
}

export async function endGrant(db: Database, me: Me, grantId: number, input: { reason: string }, where: Where) {
  changer(me);
  const [grant] = await rows<{ person: number; name: string; label: string }>(
    db,
    sql`select a.person_id::int as person, p.name, r.label from authz.account_role a join person p on p.id = a.person_id
      join authz.role r on r.code = a.role where a.id = ${grantId} and a.ended_at is null`,
  );
  if (!grant) throw new Refusal(404, "not_found", "No such live grant.");
  if (grant.person === me.id || grant.person === me.viewedBy?.id) throw new Refusal(403, "not_allowed", "Nobody changes their own access: ask another Admin.");
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Refusal(400, "invalid", "Say why it ends.", "reason");
  await change(db, me, where, `${grant.name} no longer ${grant.label}: ${reason}`, { grant: grantId, reason }, async (tx) => {
    await tx.execute(
      sql`update authz.account_role set ended_at = now(), ended_by = ${me.viewedBy?.id ?? me.id}, end_reason = ${reason} where id = ${grantId}`,
    );
  });
}

// ------------------------------------------------------------------ routes

export function accessAdminRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  const label = z.string().max(80);
  const text = z.string().max(500).nullish();
  app.get("/api/access/roles", signedIn, async (c) => c.json(await accessRoles(db, c.get("me"))));
  app.post("/api/access/roles", signedIn, async (c) => {
    const input = await readBody(c, z.object({ label, description: text, presetSetId: z.number().int().positive().nullish(), copyRole: z.string().max(60).nullish() }));
    return c.json(await makeRole(db, c.get("me"), input, whereFrom(c)));
  });
  app.patch("/api/access/roles/:code", signedIn, async (c) => {
    const input = await readBody(c, z.object({ label: label.optional(), description: text }));
    await changeRole(db, c.get("me"), c.req.param("code"), input, whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/roles/:code/sets", signedIn, async (c) => {
    const input = await readBody(c, z.object({ setId: z.number().int().positive(), on: z.boolean() }));
    await linkSet(db, c.get("me"), c.req.param("code"), input.setId, input.on, whereFrom(c));
    return c.json({ ok: true });
  });
  app.get("/api/access/sets/:id", signedIn, async (c) => c.json(await accessSet(db, c.get("me"), idParam(c))));
  app.post("/api/access/sets", signedIn, async (c) => {
    const input = await readBody(c, z.object({ label, description: text, copyFrom: z.number().int().positive().nullish() }));
    return c.json(await makeSet(db, c.get("me"), input, whereFrom(c)));
  });
  app.post("/api/access/sets/:id", signedIn, async (c) => {
    const input = await readBody(c, z.object({ label: label.optional(), description: text, grant: z.array(z.string().max(120)).max(1000).optional() }));
    await changeSet(db, c.get("me"), idParam(c), input, whereFrom(c));
    return c.json(await accessSet(db, c.get("me"), idParam(c)));
  });
  app.get("/api/access/people", signedIn, async (c) => c.json(await accessPeople(db, c.get("me"), { q: c.req.query("q") })));
  app.post("/api/access/people/:id/roles", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({
        role: z.string().max(60),
        reason: z.string().max(300),
        scope: z.object({ kind: z.enum(["company", "channel", "area", "org_unit"]), id: z.number().int().positive().nullish() }).nullish(),
      }),
    );
    await giveRole(db, c.get("me"), idParam(c), input, whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/grants/:id/end", signedIn, async (c) => {
    const input = await readBody(c, z.object({ reason: z.string().max(300) }));
    await endGrant(db, c.get("me"), idParam(c), input, whereFrom(c));
    return c.json({ ok: true });
  });
  // What the signed-in person holds (menus follow it, phase D): whole, or only over part of the company.
  app.get("/api/me/permissions", signedIn, async (c) => {
    const me = c.get("me");
    await loadAccessRules(db);
    const whole = new Set<string>([me.role, ...extraRolesOf(me.id)]);
    const part = scopedRolesOf(me.id);
    const all: string[] = [];
    const scoped: string[] = [];
    // What only a role given on top brings (their seat's role doesn't hold it): the menu lists the
    // apps these open under "Given to you" (7 Dec, the review: such a role had no link anywhere).
    const onTop: string[] = [];
    for (const action of ACCESS_ACTIONS) {
      const holders = holdersOf(action.code);
      if (action.roles === null) continue;
      if ([...holders].some((role) => whole.has(role))) all.push(action.code);
      else if ([...holders].some((role) => part.has(role))) scoped.push(action.code);
      else continue;
      if (!holders.has(me.role)) onTop.push(action.code);
    }
    return c.json({ all, scoped, onTop: shadowMode() ? [] : onTop });
  });
  app.get("/api/access/scopes", signedIn, async (c) => c.json(await accessScopes(db, c.get("me"))));
  app.get("/api/access/permissions", signedIn, async (c) => {
    readable(c.get("me"));
    return c.json({
      modules: [...ACCESS_MODULES],
      permissions: ACCESS_ACTIONS.map((one) => ({ code: one.code, label: one.label, module: one.module, kind: one.kind, fixed: one.roles === null })),
    });
  });
  app.get("/api/access/explain", signedIn, async (c) =>
    c.json(await explainAccess(db, c.get("me"), Number(c.req.query("person")) || 0, c.req.query("permission") ?? "")),
  );
}
