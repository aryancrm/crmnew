// Access governance (5 Dec 2026, phase D): groups (a role given to a group reaches its members),
// access policies (refuse a permission or a module to a role, a group or everyone, always or at some
// times; separation of duties: role pairs one person may not hold together) and access reviews (each
// role given on top is kept or removed; removed ends it). The Admin changes, the CEO reads; every
// change goes through admin.ts's change(): one transaction, its record, the rules' version.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { whereFrom } from "../audit/activity";
import { type Database, rows } from "../db/index";
import { type Env, idParam, lookingOnly, Refusal, readBody } from "../http";
import type { Role } from "../people/roles";
import type { AccessGroups, AccessPolicies, AccessReviewDetail, AccessReviewRow, Me } from "../types";
import { change, changer, notTopRole, readable, roleRow, type ScopeAsked, scopeRow, slug, tellCeoOfGrant, type Where } from "./admin";
import { ACCESS_ACTIONS, ACCESS_MODULES, ACTION_BY_CODE } from "./catalogue";
import { toBin } from "./remove";

const CHANGERS: Role[] = ["admin"];
const canChange = (me: Me) => CHANGERS.includes(me.role) && !lookingOnly(me);
const SCOPE_WORDS = sql`case s.kind when 'company' then 'Whole company' when 'channel' then 'Channel ' || (select code from channel where id = s.channel_id)
  when 'area' then 'Area ' || (select name from area where id = s.area_id) else 'Unit ' || (select name from org_unit where id = s.org_unit_id) end`;

// ------------------------------------------------------------------ groups

/** A conflicting pair a person would hold with these extra roles (their seat's, given ones and their
 *  groups' counted): its words, or null. */
async function clashFor(db: Database, personId: number, adding: string[]): Promise<string | null> {
  const [clash] = await rows<{ a: string; b: string; reason: string; name: string }>(
    db,
    sql`with held as (
          select p.role from person p where p.id = ${personId}
          union select role from authz.account_role where person_id = ${personId} and ended_at is null
          union select g.role from authz.group_role g join authz.group_member m on m.group_id = g.group_id and m.person_id = ${personId} where g.ended_at is null
          union select unnest(${`{${adding.join(",")}}`}::text[]))
        select ra.label as a, rb.label as b, c.reason, (select name from person where id = ${personId}) as name
        from authz.role_conflict c join authz.role ra on ra.code = c.role_a join authz.role rb on rb.code = c.role_b
        where c.role_a in (select role from held) and c.role_b in (select role from held) limit 1`,
  );
  return clash ? `${clash.name} would hold ${clash.a} and ${clash.b} together (separation of duties: ${clash.reason}).` : null;
}

export async function accessGroups(db: Database, me: Me): Promise<AccessGroups> {
  readable(me);
  const groups = await rows<{ id: number; code: string; label: string; description: string | null }>(
    db,
    sql`select id::int as id, code, label, description from authz.group where retired_at is null order by label`,
  );
  const members = await rows<{ group: number; personId: number; name: string; email: string | null }>(
    db,
    sql`select m.group_id::int as group, p.id::int as "personId", p.name, p.email from authz.group_member m join person p on p.id = m.person_id order by p.name`,
  );
  const roles = await rows<{ group: number; id: number; role: string; label: string; scope: string; reason: string | null }>(
    db,
    sql`select g.group_id::int as group, g.id::int as id, g.role, r.label, ${SCOPE_WORDS} as scope, g.reason
      from authz.group_role g join authz.role r on r.code = g.role join authz.scope s on s.id = g.scope_id where g.ended_at is null`,
  );
  return {
    groups: groups.map((one) => ({
      ...one,
      members: members.filter((m) => m.group === one.id).map(({ group: _g, ...m }) => m),
      roles: roles.filter((r) => r.group === one.id).map(({ group: _g, ...r }) => r),
    })),
    can: { change: canChange(me) },
  };
}

async function groupRow(db: Database, id: number) {
  const [group] = await rows<{ id: number; label: string }>(db, sql`select id::int as id, label from authz.group where id = ${id} and retired_at is null`);
  if (!group) throw new Refusal(404, "not_found", "No such group.");
  return group;
}

export async function makeGroup(db: Database, me: Me, input: { label: string; description?: string | null }, where: Where) {
  changer(me);
  const label = input.label.trim().replace(/\s+/g, " ");
  if (label.length < 2) throw new Refusal(400, "invalid", "Name the group.", "label");
  let code = slug(label);
  for (let n = 2; (await rows(db, sql`select 1 from authz.group where code = ${code}`)).length; n++) code = `${slug(label).slice(0, 36)}_${n}`;
  let id = 0;
  await change(db, me, where, `New group ${label}`, { group: code }, async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into authz.group (code, label, description, created_by) values (${code}, ${label}, ${input.description?.trim() || null}, ${me.viewedBy?.id ?? me.id})
        returning id::int as id`,
    );
    id = made?.id as number;
  });
  return { id };
}

/** Someone joins or leaves a group; nobody changes their own groups (their access with them). */
export async function setMember(db: Database, me: Me, groupId: number, personId: number, on: boolean, where: Where) {
  changer(me);
  if (personId === me.id || personId === me.viewedBy?.id) throw new Refusal(403, "not_allowed", "Nobody changes their own access: ask another Admin.");
  const group = await groupRow(db, groupId);
  const [person] = await rows<{ name: string }>(db, sql`select name from person where id = ${personId} and active`);
  if (!person) throw new Refusal(404, "not_found", "No such person working here.");
  if (on) {
    const roles = (await rows<{ role: string }>(db, sql`select role from authz.group_role where group_id = ${groupId} and ended_at is null`)).map((one) => one.role);
    const clash = await clashFor(db, personId, roles);
    if (clash) throw new Refusal(409, "conflict", clash);
  }
  await change(db, me, where, `${person.name} ${on ? "joins" : "leaves"} the group ${group.label}`, { group: groupId, person: personId, on }, async (tx) => {
    if (on)
      await tx.execute(
        sql`insert into authz.group_member (group_id, person_id, added_by) values (${groupId}, ${personId}, ${me.viewedBy?.id ?? me.id}) on conflict do nothing`,
      );
    else await tx.execute(sql`delete from authz.group_member where group_id = ${groupId} and person_id = ${personId}`);
  });
}

export async function giveGroupRole(db: Database, me: Me, groupId: number, input: { role: string; reason: string; scope?: ScopeAsked | null }, where: Where) {
  changer(me);
  const group = await groupRow(db, groupId);
  const role = await roleRow(db, input.role);
  notTopRole(role, "given");
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Refusal(400, "invalid", "Say why the group gets it.", "reason");
  const [self] = await rows(db, sql`select 1 from authz.group_member where group_id = ${groupId} and person_id = ${me.viewedBy?.id ?? me.id}`);
  if (self) throw new Refusal(403, "not_allowed", "You are in this group: another Admin gives it roles.");
  for (const member of await rows<{ id: number }>(db, sql`select person_id::int as id from authz.group_member where group_id = ${groupId}`)) {
    const clash = await clashFor(db, member.id, [role.code]);
    if (clash) throw new Refusal(409, "conflict", clash);
  }
  const scope = await scopeRow(db, input.scope);
  await change(db, me, where, `Group ${group.label} given ${role.label} over ${scope.words}: ${reason}`, { group: groupId, role: role.code, scope: scope.id }, async (tx) => {
    const [held] = await rows(tx, sql`select 1 from authz.group_role where group_id = ${groupId} and role = ${role.code} and scope_id = ${scope.id} and ended_at is null`);
    if (held) throw new Refusal(409, "taken", `The group has ${role.label} already over ${scope.words}.`);
    await tx.execute(
      sql`insert into authz.group_role (group_id, role, scope_id, reason, granted_by) values (${groupId}, ${role.code}, ${scope.id}, ${reason}, ${me.viewedBy?.id ?? me.id})`,
    );
    const [made] = await rows<{ id: number }>(tx, sql`select id::int as id from authz.group_role where group_id = ${groupId} and role = ${role.code} and scope_id = ${scope.id} and ended_at is null`);
    await tellCeoOfGrant(tx, me, `The group ${group.label} was given the role ${role.label} over ${scope.words}`, reason, `access-group-grant-${made?.id}`);
  });
}

export async function endGroupRole(db: Database, me: Me, id: number, input: { reason: string }, where: Where) {
  changer(me);
  const [grant] = await rows<{ label: string; group: string }>(
    db,
    sql`select r.label, gr.label as group from authz.group_role g join authz.role r on r.code = g.role join authz.group gr on gr.id = g.group_id
      where g.id = ${id} and g.ended_at is null`,
  );
  if (!grant) throw new Refusal(404, "not_found", "No such live grant.");
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Refusal(400, "invalid", "Say why it ends.", "reason");
  await change(db, me, where, `Group ${grant.group} no longer ${grant.label}: ${reason}`, { groupGrant: id, reason }, async (tx) => {
    await tx.execute(sql`update authz.group_role set ended_at = now(), ended_by = ${me.viewedBy?.id ?? me.id}, end_reason = ${reason} where id = ${id}`);
  });
}

// ------------------------------------------------------------------ policies and separation of duties

const CONDITION_WORDS = { always: "always", outside_hours: "outside working hours (before 7 am, from 7 pm)", weekend: "on weekends" } as const;

export async function accessPolicies(db: Database, me: Me): Promise<AccessPolicies> {
  readable(me);
  const policies = await rows<{ id: number; label: string; permission: string | null; module: string | null; role: string | null; roleLabel: string | null; groupLabel: string | null; condition: "always" | "outside_hours" | "weekend"; active: boolean }>(
    db,
    sql`select p.id::int as id, p.label, p.permission, p.module, p.role, r.label as "roleLabel", g.label as "groupLabel", p.condition, p.active
      from authz.policy p left join authz.role r on r.code = p.role left join authz.group g on g.id = p.group_id order by p.active desc, p.id`,
  );
  const conflicts = await rows<{ roleA: string; labelA: string; roleB: string; labelB: string; reason: string }>(
    db,
    sql`select c.role_a as "roleA", a.label as "labelA", c.role_b as "roleB", b.label as "labelB", c.reason
      from authz.role_conflict c join authz.role a on a.code = c.role_a join authz.role b on b.code = c.role_b order by a.label`,
  );
  // People who hold both roles of a pair today (seat role and roles given on top): to put right.
  const holders = await rows<{ roleA: string; roleB: string; name: string }>(
    db,
    sql`with held as (
          select p.id, p.name, p.role from person p where p.active
          union select p.id, p.name, a.role from authz.account_role a join person p on p.id = a.person_id and p.active where a.ended_at is null)
        select c.role_a as "roleA", c.role_b as "roleB", x.name from authz.role_conflict c
          join held x on x.role = c.role_a join held y on y.id = x.id and y.role = c.role_b`,
  );
  const roles = await rows<{ code: string; label: string }>(db, sql`select code, label from authz.role where retired_at is null order by sort, label`);
  const groups = await rows<{ id: number; label: string }>(db, sql`select id::int as id, label from authz.group where retired_at is null order by label`);
  return {
    policies: policies.map((one) => ({
      id: one.id,
      label: one.label,
      what: one.permission ? `${ACTION_BY_CODE.get(one.permission)?.label ?? one.permission}` : `All of ${one.module}`,
      who: one.roleLabel ?? (one.groupLabel ? `Group ${one.groupLabel}` : "Everyone"),
      condition: one.condition,
      active: one.active,
    })),
    conflicts: conflicts.map((one) => ({
      ...one,
      holders: holders.filter((h) => h.roleA === one.roleA && h.roleB === one.roleB).map((h) => h.name),
    })),
    roles,
    groups,
    modules: [...ACCESS_MODULES].filter((one) => one !== "Accounts & sign-in"),
    can: { change: canChange(me) },
  };
}

export async function makePolicy(
  db: Database,
  me: Me,
  input: { label: string; permission?: string | null; module?: string | null; role?: string | null; groupId?: number | null; condition: "always" | "outside_hours" | "weekend" },
  where: Where,
) {
  changer(me);
  const label = input.label.trim();
  if (label.length < 3) throw new Refusal(400, "invalid", "Name the policy (what it is for).", "label");
  if (Boolean(input.permission) === Boolean(input.module)) throw new Refusal(400, "invalid", "Pick one permission, or a whole module.", "permission");
  const action = input.permission ? ACTION_BY_CODE.get(input.permission) : null;
  if (input.permission && !action) throw new Refusal(404, "not_found", "No such permission.", "permission");
  const module = action?.module ?? input.module;
  if (!module || !(ACCESS_MODULES as readonly string[]).includes(module)) throw new Refusal(400, "invalid", "No such module.", "module");
  // The Admin's sign-in security is never refused: it is how access is put right.
  if (module === "Accounts & sign-in") throw new Refusal(400, "invalid", "Sign-in and access administration can't be refused by a policy.", "module");
  if (input.role) await roleRow(db, input.role);
  if (input.role && input.groupId) throw new Refusal(400, "invalid", "A role, a group, or everyone: one of them.", "role");
  const whom = input.role ?? (input.groupId ? `group ${input.groupId}` : "everyone");
  await change(db, me, where, `Policy "${label}": refuses ${action?.label ?? `all of ${module}`} to ${whom} ${CONDITION_WORDS[input.condition]}`, { ...input }, async (tx) => {
    await tx.execute(
      sql`insert into authz.policy (label, permission, module, role, group_id, condition, created_by)
        values (${label}, ${input.permission ?? null}, ${input.permission ? null : module}, ${input.role ?? null}, ${input.groupId ?? null}, ${input.condition}, ${me.viewedBy?.id ?? me.id})`,
    );
  });
}

/** What a policy would stop and for how many people working today, said before it is made or
 *  switched on (7 Dec, the review: one click on "all of Orders, everyone" stopped every MedRep
 *  placing orders, with no word of what it would do). */
export async function policyReach(
  db: Database,
  me: Me,
  input: { permission?: string | null; module?: string | null; role?: string | null; groupId?: number | null },
): Promise<{ stops: string[]; people: number; who: string }> {
  changer(me);
  const action = input.permission ? ACTION_BY_CODE.get(input.permission) : null;
  const stops = action ? [action.label] : ACCESS_ACTIONS.filter((one) => one.module === input.module && one.roles !== null).map((one) => one.label);
  const codes = action ? [action.code] : ACCESS_ACTIONS.filter((one) => one.module === input.module && one.roles !== null).map((one) => one.code);
  // The roles that hold any of it today: the policy changes nothing for anyone else.
  const held = (
    await rows<{ role: string }>(
      db,
      sql`select distinct l.role from authz.permission_set_item i join authz.role_permission_set l on l.set_id = i.set_id
          join authz.role r on r.code = l.role and r.retired_at is null
        where i.permission in (${sql.join(codes.length ? codes.map((code) => sql`${code}`) : [sql`''`], sql`, `)})`,
    )
  ).map((one) => one.role);
  const holding = held.length ? sql`(${sql.join(held.map((role) => sql`${role}`), sql`, `)})` : sql`('')`;
  const roleOf = sql`(p.role in ${holding} or exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role in ${holding})
      or exists (select 1 from authz.group_member m join authz.group_role g on g.group_id = m.group_id and g.ended_at is null
        join authz.group gr on gr.id = g.group_id and gr.retired_at is null where m.person_id = p.id and g.role in ${holding}))`;
  const aimed = input.role
    ? sql`(p.role = ${input.role} or exists (select 1 from authz.account_role a where a.person_id = p.id and a.ended_at is null and a.role = ${input.role})
        or exists (select 1 from authz.group_member m join authz.group_role g on g.group_id = m.group_id and g.ended_at is null where m.person_id = p.id and g.role = ${input.role}))`
    : input.groupId
      ? sql`exists (select 1 from authz.group_member m where m.person_id = p.id and m.group_id = ${input.groupId})`
      : sql`true`;
  const [count] = await rows<{ people: number }>(db, sql`select count(*)::int as people from person p where p.active and ${roleOf} and ${aimed}`);
  const who = input.role
    ? ((await rows<{ label: string }>(db, sql`select label from authz.role where code = ${input.role}`))[0]?.label ?? input.role)
    : input.groupId
      ? `the group ${(await rows<{ label: string }>(db, sql`select label from authz.group where id = ${input.groupId}`))[0]?.label ?? input.groupId}`
      : "everyone";
  return { stops, people: count?.people ?? 0, who };
}

export async function switchPolicy(db: Database, me: Me, id: number, active: boolean, where: Where) {
  changer(me);
  const [policy] = await rows<{ label: string }>(db, sql`select label from authz.policy where id = ${id}`);
  if (!policy) throw new Refusal(404, "not_found", "No such policy.");
  await change(db, me, where, `Policy "${policy.label}" ${active ? "switched on" : "switched off"}`, { policy: id, active }, async (tx) => {
    await tx.execute(sql`update authz.policy set active = ${active} where id = ${id}`);
  });
}

/** Two roles one person may not hold together (separation of duties), or no longer. */
export async function setConflict(db: Database, me: Me, input: { roleA: string; roleB: string; reason?: string; on: boolean }, where: Where) {
  changer(me);
  const a = await roleRow(db, input.roleA);
  const b = await roleRow(db, input.roleB);
  if (a.code === b.code) throw new Refusal(400, "invalid", "Pick two different roles.", "roleB");
  const [first, second] = a.code < b.code ? [a, b] : [b, a];
  const reason = input.reason?.trim() ?? "";
  if (input.on && reason.length < 3) throw new Refusal(400, "invalid", "Say why they don't go together.", "reason");
  await change(db, me, where, `${first.label} and ${second.label} ${input.on ? `may not be held together: ${reason}` : "may be held together again"}`, { ...input }, async (tx) => {
    if (input.on)
      await tx.execute(
        sql`insert into authz.role_conflict (role_a, role_b, reason) values (${first.code}, ${second.code}, ${reason}) on conflict (role_a, role_b) do update set reason = excluded.reason`,
      );
    else {
      // Into the Admin's recycle bin, with its reason, to restore.
      const [was] = await rows<{ reason: string }>(tx, sql`select reason from authz.role_conflict where role_a = ${first.code} and role_b = ${second.code}`);
      await tx.execute(sql`delete from authz.role_conflict where role_a = ${first.code} and role_b = ${second.code}`);
      if (was) await toBin(tx, me, "pair", `${first.code}|${second.code}`, `${first.label} and ${second.label}`, { roleA: first.code, roleB: second.code, reason: was.reason });
    }
    // Added again by hand: an old line for it in the bin is no longer waiting.
    if (input.on)
      await tx.execute(
        sql`update public.recycle_bin set restored_at = now(), restored_by = ${me.viewedBy?.id ?? me.id}
          where kind = 'pair' and ref = ${`${first.code}|${second.code}`} and restored_at is null and purged_at is null`,
      );
  });
}

// ------------------------------------------------------------------ access reviews

const REVIEW_ROW = sql`select v.id::int as id, v.title, v.started_at::text as "startedAt", p.name as "startedBy", v.closed_at::text as "closedAt",
    (select count(*)::int from authz.access_review_item i where i.review_id = v.id) as items,
    (select count(*)::int from authz.access_review_item i where i.review_id = v.id and i.decision is not null) as decided
  from authz.access_review v left join person p on p.id = v.started_by`;

export async function accessReviews(db: Database, me: Me): Promise<{ reviews: AccessReviewRow[]; can: { change: boolean } }> {
  readable(me);
  return { reviews: await rows<AccessReviewRow>(db, sql`${REVIEW_ROW} order by v.id desc`), can: { change: canChange(me) } };
}

/** A review of every role given on top today, to a person or a group. */
export async function startReview(db: Database, me: Me, input: { title: string }, where: Where) {
  changer(me);
  const title = input.title.trim();
  if (title.length < 3) throw new Refusal(400, "invalid", "Name the review (Q4 2026 access review).", "title");
  const [open] = await rows(db, sql`select 1 from authz.access_review where closed_at is null`);
  if (open) throw new Refusal(409, "open", "A review is still open: finish it first.");
  let id = 0;
  await change(db, me, where, `Access review "${title}" started`, { title }, async (tx) => {
    const [made] = await rows<{ id: number }>(tx, sql`insert into authz.access_review (title, started_by) values (${title}, ${me.viewedBy?.id ?? me.id}) returning id::int as id`);
    id = made?.id as number;
    await tx.execute(sql`insert into authz.access_review_item (review_id, grant_id) select ${id}, id from authz.account_role where ended_at is null`);
    // A retired group's roles reach nobody (rules.ts leaves them out): not for review.
    await tx.execute(
      sql`insert into authz.access_review_item (review_id, group_grant_id)
        select ${id}, g.id from authz.group_role g join authz.group gr on gr.id = g.group_id and gr.retired_at is null where g.ended_at is null`,
    );
  });
  return { id };
}

export async function accessReview(db: Database, me: Me, id: number): Promise<AccessReviewDetail> {
  readable(me);
  const [review] = await rows<AccessReviewRow>(db, sql`${REVIEW_ROW} where v.id = ${id}`);
  if (!review) throw new Refusal(404, "not_found", "No such review.");
  const items = await rows<AccessReviewDetail["items"][number]>(
    db,
    sql`select i.id::int as id, coalesce(p.name, 'Group ' || gr.label) as who, r.label as role, ${SCOPE_WORDS} as scope,
        coalesce(a.reason, g.reason) as reason, coalesce(a.granted_at, g.granted_at)::text as "grantedAt", i.decision, d.name as "decidedBy", i.note
      from authz.access_review_item i
      left join authz.account_role a on a.id = i.grant_id left join person p on p.id = a.person_id
      left join authz.group_role g on g.id = i.group_grant_id left join authz.group gr on gr.id = g.group_id
      join authz.role r on r.code = coalesce(a.role, g.role) join authz.scope s on s.id = coalesce(a.scope_id, g.scope_id)
      left join person d on d.id = i.decided_by
      where i.review_id = ${id} order by who, r.label`,
  );
  return { review, items, can: { change: canChange(me) && !review.closedAt } };
}

/** Keep, or remove (the grant ends now, with the review as its reason). */
export async function decideItem(db: Database, me: Me, itemId: number, input: { decision: "keep" | "remove"; note?: string | null }, where: Where) {
  changer(me);
  const [item] = await rows<{ review: number; title: string; closed: boolean; grant: number | null; groupGrant: number | null; decided: boolean; person: number | null }>(
    db,
    sql`select i.review_id::int as review, v.title, v.closed_at is not null as closed, i.grant_id::int as grant, i.group_grant_id::int as "groupGrant",
        i.decision is not null as decided, a.person_id::int as person
      from authz.access_review_item i join authz.access_review v on v.id = i.review_id left join authz.account_role a on a.id = i.grant_id where i.id = ${itemId}`,
  );
  if (!item) throw new Refusal(404, "not_found", "No such item.");
  if (item.closed) throw new Refusal(409, "closed", "This review is closed.");
  if (item.decided) throw new Refusal(409, "decided", "Decided already.");
  if (item.person && (item.person === me.id || item.person === me.viewedBy?.id))
    throw new Refusal(403, "not_allowed", "Nobody reviews their own access: another Admin decides this one.");
  const by = me.viewedBy?.id ?? me.id;
  const ending = `Removed in the access review "${item.title}"${input.note?.trim() ? `: ${input.note.trim()}` : ""}`;
  await change(db, me, where, `Access review "${item.title}": ${input.decision === "keep" ? "kept" : "removed"} grant ${item.grant ?? `group ${item.groupGrant}`}`, { item: itemId, ...input }, async (tx) => {
    await tx.execute(
      sql`update authz.access_review_item set decision = ${input.decision}, decided_by = ${by}, decided_at = now(), note = ${input.note?.trim() || null} where id = ${itemId}`,
    );
    if (input.decision === "remove" && item.grant)
      await tx.execute(sql`update authz.account_role set ended_at = now(), ended_by = ${by}, end_reason = ${ending} where id = ${item.grant} and ended_at is null`);
    if (input.decision === "remove" && item.groupGrant)
      await tx.execute(sql`update authz.group_role set ended_at = now(), ended_by = ${by}, end_reason = ${ending} where id = ${item.groupGrant} and ended_at is null`);
  });
}

export async function closeReview(db: Database, me: Me, id: number, where: Where) {
  changer(me);
  const [open] = await rows<{ title: string; left: number }>(
    db,
    sql`select v.title, (select count(*)::int from authz.access_review_item i where i.review_id = v.id and i.decision is null) as left
      from authz.access_review v where v.id = ${id} and v.closed_at is null`,
  );
  if (!open) throw new Refusal(404, "not_found", "No such open review.");
  if (open.left > 0) throw new Refusal(409, "undecided", `${open.left} still to decide.`);
  await change(db, me, where, `Access review "${open.title}" closed`, { review: id }, async (tx) => {
    await tx.execute(sql`update authz.access_review set closed_at = now() where id = ${id}`);
  });
}

// ------------------------------------------------------------------ routes

export function accessGovernanceRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  const reason = z.object({ reason: z.string().max(300) });
  const scope = z.object({ kind: z.enum(["company", "channel", "area", "org_unit"]), id: z.number().int().positive().nullish() }).nullish();
  app.get("/api/access/groups", signedIn, async (c) => c.json(await accessGroups(db, c.get("me"))));
  app.post("/api/access/groups", signedIn, async (c) =>
    c.json(await makeGroup(db, c.get("me"), await readBody(c, z.object({ label: z.string().max(80), description: z.string().max(500).nullish() })), whereFrom(c))),
  );
  app.post("/api/access/groups/:id/members", signedIn, async (c) => {
    const input = await readBody(c, z.object({ personId: z.number().int().positive(), on: z.boolean() }));
    await setMember(db, c.get("me"), idParam(c), input.personId, input.on, whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/groups/:id/roles", signedIn, async (c) => {
    await giveGroupRole(db, c.get("me"), idParam(c), await readBody(c, z.object({ role: z.string().max(60), reason: z.string().max(300), scope })), whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/group-grants/:id/end", signedIn, async (c) => {
    await endGroupRole(db, c.get("me"), idParam(c), await readBody(c, reason), whereFrom(c));
    return c.json({ ok: true });
  });
  app.get("/api/access/policies", signedIn, async (c) => c.json(await accessPolicies(db, c.get("me"))));
  app.post("/api/access/policies", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({
        label: z.string().max(120),
        permission: z.string().max(120).nullish(),
        module: z.string().max(80).nullish(),
        role: z.string().max(60).nullish(),
        groupId: z.number().int().positive().nullish(),
        condition: z.enum(["always", "outside_hours", "weekend"]),
      }),
    );
    await makePolicy(db, c.get("me"), input, whereFrom(c));
    return c.json({ ok: true });
  });
  // What a policy would stop, and for how many people: read before it is made or switched on.
  app.post("/api/access/policies/reach", signedIn, async (c) => {
    const input = await readBody(
      c,
      z.object({
        permission: z.string().max(120).nullish(),
        module: z.string().max(80).nullish(),
        role: z.string().max(60).nullish(),
        groupId: z.number().int().positive().nullish(),
      }),
    );
    return c.json(await policyReach(db, c.get("me"), input));
  });
  app.get("/api/access/policies/:id/reach", signedIn, async (c) => {
    const [policy] = await rows<{ permission: string | null; module: string | null; role: string | null; groupId: number | null }>(
      db,
      sql`select permission, module, role, group_id::int as "groupId" from authz.policy where id = ${idParam(c)}`,
    );
    if (!policy) throw new Refusal(404, "not_found", "No such policy.");
    return c.json(await policyReach(db, c.get("me"), policy));
  });
  app.post("/api/access/policies/:id/switch", signedIn, async (c) => {
    await switchPolicy(db, c.get("me"), idParam(c), (await readBody(c, z.object({ active: z.boolean() }))).active, whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/conflicts", signedIn, async (c) => {
    const input = await readBody(c, z.object({ roleA: z.string().min(1, "Pick a role.").max(60), roleB: z.string().min(1, "Pick a role.").max(60), reason: z.string().max(300).optional(), on: z.boolean() }));
    await setConflict(db, c.get("me"), input, whereFrom(c));
    return c.json({ ok: true });
  });
  app.get("/api/access/reviews", signedIn, async (c) => c.json(await accessReviews(db, c.get("me"))));
  app.post("/api/access/reviews", signedIn, async (c) => c.json(await startReview(db, c.get("me"), await readBody(c, z.object({ title: z.string().max(120) })), whereFrom(c))));
  app.get("/api/access/reviews/:id", signedIn, async (c) => c.json(await accessReview(db, c.get("me"), idParam(c))));
  app.post("/api/access/review-items/:id", signedIn, async (c) => {
    await decideItem(db, c.get("me"), idParam(c), await readBody(c, z.object({ decision: z.enum(["keep", "remove"]), note: z.string().max(300).nullish() })), whereFrom(c));
    return c.json({ ok: true });
  });
  app.post("/api/access/reviews/:id/close", signedIn, async (c) => {
    await closeReview(db, c.get("me"), idParam(c), whereFrom(c));
    return c.json({ ok: true });
  });
}
