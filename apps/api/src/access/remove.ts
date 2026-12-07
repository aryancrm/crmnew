// Taking access setup back (5 Dec): a company trying the system out makes a role, a set, a group or a
// policy, and must be able to take it away again without breaking anyone's access. Each removal
// first shows what it touches (the impact), then asks what happens to whoever depends on it:
//   - a role: its holders are moved to another role (the same part of the company), or their grant
//     ends (they keep their seat's role); its groups likewise; policies refusing it are switched off.
//     Retired, not deleted: Restore brings it back with its sets (the people moved stay moved).
//   - a set: taken off the roles using it, then deleted (the change log keeps what it held).
//   - a group: retired; its roles stop reaching its members while it is; Restore brings it all back.
//   - a policy: deleted (switching it off keeps it); a pair of roles: no longer kept apart.
// Since 5 Dec each removal also puts a line in the Admin's recycle bin (recycle-bin.ts): restored
// from there, or deleted for good after the Admin's password.
// Every step goes through change(): one transaction, the change log, and the check that some role
// can still do every action (so a removal never leaves an action nobody can do).

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { whereFrom } from "../audit/activity";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { type Env, idParam, Refusal, readBody } from "../http";
import type { AccessImpact, Me } from "../types";
import { change, changer, readable, roleRow, type Where } from "./admin";

/** A line in the recycle bin, in the removal's own transaction. */
export async function toBin(tx: Runner, me: Me, kind: "role" | "set" | "group" | "policy" | "pair", ref: string, label: string, detail: object = {}) {
  // Something put back by hand (a pair added again) leaves its old line: it is no longer waiting.
  await tx.execute(
    sql`update public.recycle_bin set restored_at = now(), restored_by = ${me.viewedBy?.id ?? me.id}
      where kind = ${kind} and ref = ${ref} and restored_at is null and purged_at is null`,
  );
  await tx.execute(
    sql`insert into public.recycle_bin (kind, ref, label, detail, removed_by)
      values (${kind}, ${ref}, ${label}, ${JSON.stringify(detail)}::jsonb, ${me.viewedBy?.id ?? me.id})`,
  );
}

/** Built-in roles that never go: the Admin's (sign-in security) and the CEO's (the top). */
export const KEPT_ROLES = ["admin", "ceo"];

const SCOPE_WORDS = sql`case s.kind when 'company' then 'the whole company'
    when 'channel' then (select 'the ' || c.code || ' channel' from channel c where c.id = s.channel_id)
    when 'area' then (select 'the area ' || a.name from area a where a.id = s.area_id)
    else (select u.name || ' and below' from org_unit u where u.id = s.org_unit_id) end`;

async function roleAny(db: Database, code: string) {
  const [role] = await rows<{ code: string; label: string; system: boolean; retired: boolean }>(
    db,
    sql`select code, label, system, retired_at is not null as retired from authz.role where code = ${code}`,
  );
  if (!role) throw new Refusal(404, "not_found", "No such role.");
  return role;
}

export async function roleImpact(db: Database, me: Me, code: string): Promise<AccessImpact> {
  readable(me);
  const role = await roleAny(db, code);
  const holders = await rows<{ grantId: number; personId: number; name: string; scope: string }>(
    db,
    sql`select a.id::int as "grantId", p.id::int as "personId", p.name, ${SCOPE_WORDS} as scope
      from authz.account_role a join person p on p.id = a.person_id join authz.scope s on s.id = a.scope_id
      where a.role = ${code} and a.ended_at is null order by p.name`,
  );
  const groups = await rows<{ id: number; label: string; members: number }>(
    db,
    sql`select g.id::int as id, g.label, (select count(*)::int from authz.group_member m where m.group_id = g.id) as members
      from authz.group_role r join authz.group g on g.id = r.group_id where r.role = ${code} and r.ended_at is null order by g.label`,
  );
  const policies = await rows<{ id: number; label: string }>(db, sql`select id::int as id, label from authz.policy where role = ${code} and active order by id`);
  const pairs = await rows<{ label: string }>(
    db,
    sql`select r.label from authz.role_conflict c join authz.role r on r.code = case when c.role_a = ${code} then c.role_b else c.role_a end
      where c.role_a = ${code} or c.role_b = ${code} order by r.label`,
  );
  const [seat] = await rows<{ n: number }>(db, sql`select count(*)::int as n from person where active and role = ${code}`);
  const [seats] = await rows<{ n: number }>(db, sql`select count(*)::int as n from seat where active and module = ${code}`);
  return {
    kind: "role",
    label: role.label,
    // The Admin's and the CEO's roles are always kept: sign-in security, and the top of the company.
    system: KEPT_ROLES.includes(code),
    builtIn: role.system,
    seats: seats?.n ?? 0,
    retired: role.retired,
    seatHolders: seat?.n ?? 0,
    holders,
    groups,
    policies,
    pairs: pairs.map((one) => one.label),
    roles: [],
  };
}

/** A custom role retired; whoever holds it moved to another role, or their grant ended. */
export async function retireRole(
  db: Database,
  me: Me,
  code: string,
  input: { holders?: "move" | "end" | null; moveTo?: string | null; reason?: string | null },
  where: Where,
) {
  changer(me);
  const role = await roleRow(db, code);
  const impact = await roleImpact(db, me, code);
  if (impact.system) throw new Refusal(400, "invalid", `${role.label} is always kept.`);
  // A built-in role goes only when no seat does that work: seats are HR's to change.
  if (impact.seatHolders || impact.seats)
    throw new Refusal(
      409,
      "in_use",
      `${impact.seats} seats do ${role.label} work (${impact.seatHolders} filled): change or close them in Teams & people first.`,
    );
  const held = impact.holders.length + impact.groups.length;
  if (held && !input.holders)
    throw new Refusal(
      409,
      "in_use",
      `${impact.holders.length} people and ${impact.groups.length} groups hold it: move them to another role, or end their grants.`,
    );
  const target = input.holders === "move" ? await roleRow(db, input.moveTo ?? "") : null;
  if (input.holders === "move" && target?.code === code) throw new Refusal(400, "invalid", "Pick another role to move them to.", "moveTo");
  const reason = input.reason?.trim() || `${role.label} retired`;
  const doer = me.viewedBy?.id ?? me.id;
  const ending = target ? `${role.label} retired; moved to ${target.label}` : `${role.label} retired`;
  await change(
    db,
    me,
    where,
    `Role ${role.label} retired${held ? (target ? `; ${held} moved to ${target.label}` : `; ${held} grants ended`) : ""}`,
    { role: code, holders: input.holders ?? null, moveTo: target?.code ?? null, reason },
    async (tx) => {
      for (const one of impact.holders) {
        const [grant] = await rows<{ scope: number }>(tx, sql`select scope_id::int as scope from authz.account_role where id = ${one.grantId}`);
        await tx.execute(sql`update authz.account_role set ended_at = now(), ended_by = ${doer}, end_reason = ${ending} where id = ${one.grantId}`);
        if (!target) continue;
        // Already theirs over the same part (or their seat's role): nothing to add.
        const [has] = await rows(
          tx,
          sql`select 1 from authz.account_role where person_id = ${one.personId} and role = ${target.code} and scope_id = ${grant?.scope} and ended_at is null
            union all select 1 from person where id = ${one.personId} and role = ${target.code}`,
        );
        if (!has)
          try {
            await tx.execute(
              sql`insert into authz.account_role (person_id, role, scope_id, source, granted_by, reason)
                values (${one.personId}, ${target.code}, ${grant?.scope}, 'admin', ${doer}, ${`moved from ${role.label}: ${reason}`})`,
            );
          } catch (error) {
            if (String((error as { cause?: { message?: string } }).cause?.message ?? error).includes("conflicts with role"))
              throw new Refusal(409, "conflict", `${one.name} can't hold ${target.label} with their other roles (separation of duties): pick another role.`, "moveTo");
            throw error;
          }
      }
      for (const group of impact.groups) {
        const live = await rows<{ id: number; scope: number }>(
          tx,
          sql`select id::int as id, scope_id::int as scope from authz.group_role where group_id = ${group.id} and role = ${code} and ended_at is null`,
        );
        for (const one of live) {
          await tx.execute(sql`update authz.group_role set ended_at = now(), ended_by = ${doer}, end_reason = ${ending} where id = ${one.id}`);
          if (target)
            await tx.execute(
              sql`insert into authz.group_role (group_id, role, scope_id, reason, granted_by)
                values (${group.id}, ${target.code}, ${one.scope}, ${`moved from ${role.label}`}, ${doer}) on conflict do nothing`,
            );
        }
      }
      // Refusals of a role nobody can hold any more: off, kept (back on with it, by hand).
      await tx.execute(sql`update authz.policy set active = false where role = ${code} and active`);
      await tx.execute(sql`update authz.role set retired_at = now() where code = ${code}`);
      await toBin(tx, me, "role", code, role.label, { holders: input.holders ?? null, moveTo: target?.code ?? null, moved: held });
    },
  );
}

/** A retired role back, with the sets it used (whoever was moved stays moved). From the bin. */
export async function restoreRole(db: Database, me: Me, code: string, where: Where, also?: (tx: Runner) => Promise<void>) {
  changer(me);
  const role = await roleAny(db, code);
  if (!role.retired) throw new Refusal(409, "taken", "It is in use already.");
  const [clash] = await rows(db, sql`select 1 from authz.role where lower(label) = lower(${role.label}) and retired_at is null`);
  if (clash) throw new Refusal(409, "taken", "Another role has that name now: rename that one first.");
  await change(db, me, where, `Role ${role.label} restored`, { role: code }, async (tx) => {
    await tx.execute(sql`update authz.role set retired_at = null where code = ${code}`);
    await also?.(tx);
  });
}

export async function setImpact(db: Database, me: Me, setId: number): Promise<AccessImpact> {
  readable(me);
  const [set] = await rows<{ label: string; system: boolean; own: boolean }>(
    db,
    sql`select label, system, code like 'role:%' as own from authz.permission_set where id = ${setId}`,
  );
  if (!set) throw new Refusal(404, "not_found", "No such permission set.");
  const roles = await rows<{ code: string; label: string }>(
    db,
    sql`select r.code, r.label from authz.role_permission_set l join authz.role r on r.code = l.role
      where l.set_id = ${setId} and r.retired_at is null order by r.label`,
  );
  return { kind: "set", label: set.label, system: set.system || set.own, builtIn: set.system, seats: 0, retired: false, seatHolders: 0, holders: [], groups: [], policies: [], pairs: [], roles };
}

/** A set to the bin; with `detach`, taken off the roles using it first (they lose what only it gave;
 *  restoring puts it back on them). */
export async function deleteSet(db: Database, me: Me, setId: number, input: { detach?: boolean }, where: Where) {
  changer(me);
  const impact = await setImpact(db, me, setId);
  if (impact.system) throw new Refusal(400, "invalid", "The system's sets and a role's own set stay.");
  if (impact.roles.length && !input.detach)
    throw new Refusal(409, "in_use", `${impact.roles.length} roles use this set: take it off them first.`);
  await change(
    db,
    me,
    where,
    `Set ${impact.label} put in the recycle bin${impact.roles.length ? `; taken off ${impact.roles.map((one) => one.label).join(", ")}` : ""}`,
    { set: setId, roles: impact.roles.map((one) => one.code) },
    async (tx) => {
      await tx.execute(sql`delete from authz.role_permission_set where set_id = ${setId}`);
      await tx.execute(sql`update authz.permission_set set retired_at = now() where id = ${setId}`);
      await toBin(tx, me, "set", String(setId), impact.label, { roles: impact.roles.map((one) => one.code) });
    },
  );
}

export async function groupImpact(db: Database, me: Me, groupId: number): Promise<AccessImpact> {
  readable(me);
  const [group] = await rows<{ label: string; retired: boolean }>(db, sql`select label, retired_at is not null as retired from authz.group where id = ${groupId}`);
  if (!group) throw new Refusal(404, "not_found", "No such group.");
  const members = await rows<{ personId: number; name: string }>(
    db,
    sql`select p.id::int as "personId", p.name from authz.group_member m join person p on p.id = m.person_id where m.group_id = ${groupId} order by p.name`,
  );
  const roles = await rows<{ code: string; label: string }>(
    db,
    sql`select distinct r.code, r.label from authz.group_role g join authz.role r on r.code = g.role where g.group_id = ${groupId} and g.ended_at is null order by r.label`,
  );
  const policies = await rows<{ id: number; label: string }>(db, sql`select id::int as id, label from authz.policy where group_id = ${groupId} and active order by id`);
  return {
    kind: "group",
    label: group.label,
    system: false,
    builtIn: false,
    seats: 0,
    retired: group.retired,
    seatHolders: 0,
    holders: members.map((one) => ({ grantId: 0, personId: one.personId, name: one.name, scope: "" })),
    groups: [],
    policies,
    pairs: [],
    roles,
  };
}

/** A group retired: its roles stop reaching its members while it is (kept, for Restore). */
export async function retireGroup(db: Database, me: Me, groupId: number, input: { confirm?: boolean }, where: Where) {
  changer(me);
  const impact = await groupImpact(db, me, groupId);
  if (impact.retired) throw new Refusal(404, "not_found", "No such group.");
  if (impact.roles.length && !input.confirm)
    throw new Refusal(
      409,
      "in_use",
      `It holds ${impact.roles.map((one) => one.label).join(", ")}${impact.holders.length ? `: its ${impact.holders.length} members lose it` : ""}. Confirm first.`,
    );
  await change(db, me, where, `Group ${impact.label} retired`, { group: groupId, members: impact.holders.length, roles: impact.roles.map((one) => one.code) }, async (tx) => {
    await tx.execute(sql`update authz.group set retired_at = now() where id = ${groupId}`);
    await toBin(tx, me, "group", String(groupId), impact.label, { members: impact.holders.length, roles: impact.roles.map((one) => one.code) });
  });
}

export async function restoreGroup(db: Database, me: Me, groupId: number, where: Where, also?: (tx: Runner) => Promise<void>) {
  changer(me);
  const impact = await groupImpact(db, me, groupId);
  if (!impact.retired) throw new Refusal(409, "taken", "It is in use already.");
  await change(db, me, where, `Group ${impact.label} restored`, { group: groupId }, async (tx) => {
    await tx.execute(sql`update authz.group set retired_at = null where id = ${groupId}`);
    await also?.(tx);
  });
}

/** A policy to the bin (its row kept there, to restore). Switching it off keeps it in place instead. */
export async function removePolicy(db: Database, me: Me, id: number, where: Where) {
  changer(me);
  const [policy] = await rows<{ label: string; permission: string | null; module: string | null; role: string | null; groupId: number | null; condition: string }>(
    db,
    sql`select label, permission, module, role, group_id::int as "groupId", condition from authz.policy where id = ${id}`,
  );
  if (!policy) throw new Refusal(404, "not_found", "No such policy.");
  const [active] = await rows<{ active: boolean }>(db, sql`select active from authz.policy where id = ${id}`);
  await change(db, me, where, `Policy "${policy.label}" removed`, { policy: id, was: policy }, async (tx) => {
    await tx.execute(sql`delete from authz.policy where id = ${id}`);
    await toBin(tx, me, "policy", String(id), policy.label, { ...policy, active: active?.active ?? true });
  });
}

export function accessRemoveRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.get("/api/access/roles/:code/impact", signedIn, async (c) => c.json(await roleImpact(db, c.get("me"), c.req.param("code"))));
  app.post("/api/access/roles/:code/retire", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({ holders: z.enum(["move", "end"]).nullish(), moveTo: z.string().max(60).nullish(), reason: z.string().max(300).nullish() }),
    );
    await retireRole(db, c.get("me"), c.req.param("code"), input, whereFrom(c));
    return c.json({ ok: true });
  });
  app.get("/api/access/sets/:id/impact", signedIn, async (c) => c.json(await setImpact(db, c.get("me"), idParam(c))));
  app.post("/api/access/sets/:id/delete", signedIn, async (c) => {
    await deleteSet(db, c.get("me"), idParam(c), await readBody(c, z.object({ detach: z.boolean().optional() })), whereFrom(c));
    return c.json({ ok: true });
  });
  app.get("/api/access/groups/:id/impact", signedIn, async (c) => c.json(await groupImpact(db, c.get("me"), idParam(c))));
  app.post("/api/access/groups/:id/retire", signedIn, async (c) => {
    await retireGroup(db, c.get("me"), idParam(c), await readBody(c, z.object({ confirm: z.boolean().optional() })), whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/policies/:id/remove", signedIn, async (c) => {
    await removePolicy(db, c.get("me"), idParam(c), whereFrom(c));
    return c.json({ ok: true });
  });
}
