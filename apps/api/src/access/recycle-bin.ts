// The Admin's recycle bin (5 Dec 2026). What the Admin adds and removes in their app (a custom role,
// a permission set, a group, a policy, a pair of roles kept apart) waits here, to be restored or
// deleted for good. Only the Admin, in person (not while looking as someone), opens it.
//
// Deleting for good, one or many, asks the Admin's password again, and a typed confirmation: the
// thing's exact name for one, the number of things for several. Something past records point to
// (a role someone once held, a group that gave roles) is not erased: it stays retired for good,
// can't be restored, and leaves the bin; what nothing points to is deleted.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { logActivity, whereFrom } from "../audit/activity";
import { passwordMatches } from "../auth/password";
import { type Database, rows } from "../db/index";
import { allow, type Env, lookingOnly, Refusal, readBody } from "../http";
import type { Runner } from "../inventory/service";
import type { Me, RecycleBin, RecycleBinResult } from "../types";
import { change, type Where } from "./admin";
import { restoreGroup, restoreRole } from "./remove";

type Line = { id: number; kind: "role" | "set" | "group" | "policy" | "pair"; ref: string; label: string; detail: Record<string, unknown> };

const KIND_WORD = { role: "Role", set: "Permission set", group: "Group", policy: "Policy", pair: "Roles kept apart" } as const;

function adminOnly(me: Me) {
  allow(me, ["admin"], "use the recycle bin");
  if (me.viewedBy || lookingOnly(me)) throw new Refusal(403, "not_allowed", "Only the Admin, signed in as themselves, opens the recycle bin.");
}

export async function recycleBin(db: Database, me: Me): Promise<RecycleBin> {
  adminOnly(me);
  const items = await rows<{ id: number; kind: Line["kind"]; label: string; removedAt: string; removedBy: string | null; detail: Record<string, unknown> }>(
    db,
    sql`select b.id::int as id, b.kind, b.label, b.removed_at::text as "removedAt", p.name as "removedBy", b.detail
      from public.recycle_bin b left join person p on p.id = b.removed_by
      where b.restored_at is null and b.purged_at is null order by b.removed_at desc, b.id desc`,
  );
  return {
    items: items.map((one) => ({
      id: one.id,
      kind: one.kind,
      kindLabel: KIND_WORD[one.kind],
      label: one.label,
      removedAt: one.removedAt,
      removedBy: one.removedBy,
      note: noteOf(one.kind, one.detail),
    })),
  };
}

/** What restoring it does, in a line. */
function noteOf(kind: Line["kind"], detail: Record<string, unknown>): string {
  if (kind === "role") return detail.moved ? "Comes back with its sets; the people moved off it stay where they are." : "Comes back with its sets.";
  if (kind === "set") return (detail.roles as string[] | undefined)?.length ? "Goes back on the roles it was taken off." : "Comes back as it was.";
  if (kind === "group") return "Comes back with its members and roles.";
  if (kind === "policy") return "Refuses again as it did.";
  return "Kept apart again.";
}

async function linesOf(db: Database, ids: number[]): Promise<Line[]> {
  if (!ids.length) throw new Refusal(400, "invalid", "Pick something.");
  const found = await rows<Line>(
    db,
    sql`select id::int as id, kind, ref, label, detail from public.recycle_bin
      where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) and restored_at is null and purged_at is null order by id`,
  );
  if (found.length !== new Set(ids).size) throw new Refusal(404, "not_found", "Some of these aren't in the recycle bin any more: refresh.");
  return found;
}

const restoredLine = (me: Me, id: number) => async (tx: Runner) => {
  await tx.execute(sql`update public.recycle_bin set restored_at = now(), restored_by = ${me.id} where id = ${id}`);
};

async function restoreOne(db: Database, me: Me, line: Line, where: Where) {
  const done = restoredLine(me, line.id);
  if (line.kind === "role") return restoreRole(db, me, line.ref, where, done);
  if (line.kind === "group") return restoreGroup(db, me, Number(line.ref), where, done);
  if (line.kind === "set") {
    const roles = (line.detail.roles as string[] | undefined) ?? [];
    return change(db, me, where, `Set ${line.label} restored`, { set: Number(line.ref), roles }, async (tx) => {
      await tx.execute(sql`update authz.permission_set set retired_at = null where id = ${Number(line.ref)}`);
      for (const role of roles)
        await tx.execute(
          sql`insert into authz.role_permission_set (role, set_id) select code, ${Number(line.ref)} from authz.role where code = ${role} and retired_at is null
            on conflict do nothing`,
        );
      await done(tx);
    });
  }
  if (line.kind === "policy") {
    const was = line.detail as { label: string; permission: string | null; module: string | null; role: string | null; groupId: number | null; condition: string; active: boolean };
    if (was.role && !(await rows(db, sql`select 1 from authz.role where code = ${was.role} and retired_at is null`)).length)
      throw new Refusal(409, "conflict", "The role it refuses is in the recycle bin or gone: restore that first.");
    if (was.groupId && !(await rows(db, sql`select 1 from authz.group where id = ${was.groupId} and retired_at is null`)).length)
      throw new Refusal(409, "conflict", "The group it refuses is in the recycle bin or gone: restore that first.");
    return change(db, me, where, `Policy "${line.label}" restored`, { policy: was }, async (tx) => {
      await tx.execute(
        sql`insert into authz.policy (label, permission, module, role, group_id, condition, active, created_by)
          values (${was.label}, ${was.permission}, ${was.module}, ${was.role}, ${was.groupId}, ${was.condition}, ${was.active}, ${me.id})`,
      );
      await done(tx);
    });
  }
  const pair = line.detail as { roleA: string; roleB: string; reason: string };
  const live = await rows(db, sql`select 1 from authz.role where code in (${pair.roleA}, ${pair.roleB}) and retired_at is null`);
  if (live.length < 2) throw new Refusal(409, "conflict", "One of the two roles is in the recycle bin or gone: restore it first.");
  return change(db, me, where, `${line.label} kept apart again`, { pair }, async (tx) => {
    await tx.execute(
      sql`insert into authz.role_conflict (role_a, role_b, reason) values (${pair.roleA}, ${pair.roleB}, ${pair.reason}) on conflict (role_a, role_b) do nothing`,
    );
    await done(tx);
  });
}

export async function restoreFromBin(db: Database, me: Me, ids: number[], where: Where): Promise<RecycleBinResult> {
  adminOnly(me);
  const result: RecycleBinResult = { done: 0, failed: [] };
  for (const line of await linesOf(db, ids))
    try {
      await restoreOne(db, me, line, where);
      result.done++;
    } catch (error) {
      result.failed.push({ id: line.id, label: line.label, message: error instanceof Refusal ? error.message : "Couldn't restore it." });
    }
  return result;
}

/** The typed confirmation: the exact name for one thing, the number for several. */
export function confirmWord(lines: { label: string }[]): string {
  return lines.length === 1 ? (lines[0]?.label ?? "") : String(lines.length);
}

const norm = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export async function purgeFromBin(db: Database, me: Me, input: { ids: number[]; password: string; confirm: string }, where: Where): Promise<RecycleBinResult> {
  adminOnly(me);
  const lines = await linesOf(db, input.ids);
  const [mine] = await rows<{ hash: string | null }>(db, sql`select password_hash as hash from person where id = ${me.id}`);
  if (!mine?.hash || !(await passwordMatches(input.password, mine.hash))) {
    await logActivity(db, { kind: "change", what: "Recycle bin: delete for good refused (wrong password)", doerId: me.id, throughId: null, sessionId: me.sessionId, ...where });
    throw new Refusal(403, "wrong_password", "That isn't your password.", "password");
  }
  if (norm(input.confirm) !== norm(confirmWord(lines)))
    throw new Refusal(
      400,
      "invalid",
      lines.length === 1 ? `Type the name exactly: ${lines[0]?.label}.` : `Type the number of things: ${lines.length}.`,
      "confirm",
    );
  const result: RecycleBinResult = { done: 0, failed: [] };
  for (const line of lines)
    try {
      await purgeOne(db, me, line, where);
      result.done++;
    } catch (error) {
      result.failed.push({ id: line.id, label: line.label, message: error instanceof Refusal ? error.message : "Couldn't delete it." });
    }
  return result;
}

async function purgeOne(db: Database, me: Me, line: Line, where: Where) {
  // A built-in role stays restorable: a company may need that work again (HR's seats need it).
  if (line.kind === "role" && (await rows(db, sql`select 1 from authz.role where code = ${line.ref} and system`)).length)
    throw new Refusal(400, "invalid", "A built-in role stays in the bin: restore it when the company needs that work again.");
  const gone = async (tx: Runner) => {
    // The line leaves the bin; what restoring needed goes with it (the change log keeps the record).
    await tx.execute(sql`update public.recycle_bin set purged_at = now(), purged_by = ${me.id}, detail = '{}'::jsonb where id = ${line.id}`);
  };
  await change(db, me, where, `${KIND_WORD[line.kind]} ${line.label} deleted for good`, { bin: line.id, kind: line.kind, ref: line.ref }, async (tx) => {
    if (line.kind === "role") {
      const code = line.ref;
      // Past grants, groups, policies, pairs or seats name it, or the system ships it: it stays, retired for good.
      const [named] = await rows<{ n: number }>(
        tx,
        sql`select (select count(*) from authz.account_role where role = ${code}) + (select count(*) from authz.group_role where role = ${code})
            + (select count(*) from authz.policy where role = ${code}) + (select count(*) from authz.role_conflict where role_a = ${code} or role_b = ${code})
            + (select count(*) from person where role = ${code}) + (select count(*) from seat where module = ${code})
            + (select count(*) from authz.role where code = ${code} and system) as n`,
      );
      if (!Number(named?.n)) {
        const own = await rows<{ id: number }>(tx, sql`select id::int as id from authz.permission_set where code = ${`role:${code}`}`);
        await tx.execute(sql`delete from authz.role_permission_set where role = ${code}`);
        for (const set of own) {
          await tx.execute(sql`delete from authz.role_permission_set where set_id = ${set.id}`);
          await tx.execute(sql`delete from authz.permission_set_item where set_id = ${set.id}`);
          await tx.execute(sql`delete from authz.permission_set where id = ${set.id}`);
        }
        await tx.execute(sql`delete from authz.role where code = ${code}`);
      }
    } else if (line.kind === "set") {
      const id = Number(line.ref);
      await tx.execute(sql`delete from authz.role_permission_set where set_id = ${id}`);
      await tx.execute(sql`delete from authz.permission_set_item where set_id = ${id}`);
      await tx.execute(sql`delete from authz.permission_set where id = ${id} and retired_at is not null`);
    } else if (line.kind === "group") {
      const id = Number(line.ref);
      const [named] = await rows<{ n: number }>(
        tx,
        sql`select (select count(*) from authz.group_role where group_id = ${id}) + (select count(*) from authz.policy where group_id = ${id}) as n`,
      );
      if (!Number(named?.n)) {
        await tx.execute(sql`delete from authz.group_member where group_id = ${id}`);
        await tx.execute(sql`delete from authz.group where id = ${id} and retired_at is not null`);
      }
    }
    // A policy or a pair was already out of its table: only its line goes.
    await gone(tx);
  });
}

export function recycleBinRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  const ids = z.array(z.number().int().positive()).min(1).max(500);
  app.get("/api/admin/recycle-bin", signedIn, async (c) => c.json(await recycleBin(db, c.get("me"))));
  app.post("/api/admin/recycle-bin/restore", signedIn, async (c) => {
    const input = await readBody(c, z.object({ ids }));
    return c.json(await restoreFromBin(db, c.get("me"), input.ids, whereFrom(c)));
  });
  app.post("/api/admin/recycle-bin/purge", signedIn, async (c) => {
    const input = await readBody(c, z.object({ ids, password: z.string().min(1).max(200), confirm: z.string().max(200) }));
    return c.json(await purgeFromBin(db, c.get("me"), input, whereFrom(c)));
  });
}
