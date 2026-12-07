// Writes the code's catalogue into the company's `authz` (5 Dec 2026, phase A), once a server start:
//   - each action becomes a permission (application.resource.action); one gone from the code is
//     retired, given to nobody;
//   - each of the 13 system roles gets its own permission set ("role:finance") holding the code's
//     defaults the first time; a permission new in the code joins the sets of the roles the code
//     gives it, so a deploy changes nothing anyone may do unless the code says so;
//   - today's earlier page (public.access_rule) is carried over once.
// One transaction; the rules' version goes up when anything changed.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { ROLE_LABEL, ROLES, type Role } from "../people/roles";
import { ACCESS_ACTIONS } from "./catalogue";
import { PRESETS, presetPermissions, presetSetCode } from "./presets";

export const systemSetCode = (role: Role) => `role:${role}`;

export async function syncAuthz(db: Database): Promise<{ changed: boolean }> {
  return db.transaction(async (tx) => {
    let changed = false;
    // The permissions, from the catalogue.
    const known = new Map(
      (await rows<{ code: string; retired: boolean }>(tx, sql`select code, retired_at is not null as retired from authz.permission`)).map((one) => [
        one.code,
        one.retired,
      ]),
    );
    // A permission gone from the code is retired first, and gives up its action name, so a renamed
    // permission (same action, new code) can take it (7 Dec 2026: hr.logins.update -> hr.logins.change).
    const inCode = new Set(ACCESS_ACTIONS.map((one) => one.code));
    const gone = [...known.keys()].filter((code) => !inCode.has(code) && !known.get(code));
    for (const code of gone) await tx.execute(sql`update authz.permission set retired_at = now() where code = ${code}`);
    const outOfCode = [...known.keys()].filter((code) => !inCode.has(code));
    for (const code of outOfCode)
      await tx.execute(sql`update authz.permission set action_key = ${`retired:${code}`} where code = ${code} and action_key <> ${`retired:${code}`}`);
    const fresh: string[] = [];
    for (const action of ACCESS_ACTIONS) {
      const had = known.has(action.code);
      await tx.execute(
        sql`insert into authz.permission (code, label, module, kind, action_key, fixed)
          values (${action.code}, ${action.label}, ${action.module}, ${action.kind}, ${action.key}, ${action.roles === null})
          on conflict (code) do update set label = excluded.label, module = excluded.module, kind = excluded.kind,
            action_key = excluded.action_key, fixed = excluded.fixed, retired_at = null`,
      );
      if (!had) fresh.push(action.code);
      if (known.get(action.code)) changed = true;
    }
    if (gone.length || fresh.length) changed = true;

    // Each system role's own set; a new set gets every default, an old one only the new permissions.
    for (const role of ROLES) {
      const code = systemSetCode(role);
      const [existing] = await rows<{ id: number }>(tx, sql`select id::int as id from authz.permission_set where code = ${code}`);
      let setId = existing?.id;
      if (!setId) {
        const [made] = await rows<{ id: number }>(
          tx,
          sql`insert into authz.permission_set (code, label, description, system)
            values (${code}, ${`${ROLE_LABEL[role]}: own permissions`}, 'What this role may do; made from the system''s defaults.', true)
            returning id::int as id`,
        );
        setId = made?.id as number;
        await tx.execute(sql`insert into authz.role_permission_set (role, set_id) values (${role}, ${setId}) on conflict do nothing`);
        changed = true;
      }
      const give = ACCESS_ACTIONS.filter((one) => one.roles?.includes(role) && (!existing || fresh.includes(one.code))).map((one) => one.code);
      for (const permission of give)
        await tx.execute(sql`insert into authz.permission_set_item (set_id, permission) values (${setId}, ${permission}) on conflict do nothing`);
    }

    // The presets: read-only sets, made again from the catalogue each start (presets.ts).
    for (const preset of PRESETS) {
      const code = presetSetCode(preset.code);
      const [existing] = await rows<{ id: number }>(tx, sql`select id::int as id from authz.permission_set where code = ${code}`);
      let setId = existing?.id;
      if (!setId) {
        const [made] = await rows<{ id: number }>(
          tx,
          sql`insert into authz.permission_set (code, label, description, system, preset)
            values (${code}, ${preset.label}, ${preset.description}, true, true) returning id::int as id`,
        );
        setId = made?.id as number;
        changed = true;
      } else await tx.execute(sql`update authz.permission_set set label = ${preset.label}, description = ${preset.description} where id = ${setId}`);
      const want = presetPermissions(preset, ACCESS_ACTIONS);
      const have = (await rows<{ permission: string }>(tx, sql`select permission from authz.permission_set_item where set_id = ${setId}`)).map((one) => one.permission);
      const add = want.filter((one) => !have.includes(one));
      const drop = have.filter((one) => !want.includes(one));
      for (const permission of add)
        await tx.execute(sql`insert into authz.permission_set_item (set_id, permission) values (${setId}, ${permission}) on conflict do nothing`);
      for (const permission of drop) await tx.execute(sql`delete from authz.permission_set_item where set_id = ${setId} and permission = ${permission}`);
      if (add.length || drop.length) changed = true;
    }

    // The 5 Dec page's changes (public.access_rule), carried over once.
    const [state] = await rows<{ folded: boolean }>(tx, sql`select folded_access_rule as folded from authz.state`);
    if (!state?.folded) {
      await foldAccessRules(tx);
      await tx.execute(sql`update authz.state set folded_access_rule = true`);
      changed = true;
    }
    if (changed) await tx.execute(sql`update authz.state set version = version + 1, synced_at = now()`);
    else await tx.execute(sql`update authz.state set synced_at = now()`);
    return { changed };
  });
}

/** Each earlier rule ("these roles may do it") applied to the roles' own sets. */
async function foldAccessRules(tx: Runner): Promise<void> {
  const [table] = await rows(tx, sql`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'access_rule'`);
  if (!table) return;
  const ruled = await rows<{ action: string; roles: string[] }>(tx, sql`select action, roles from public.access_rule`);
  for (const rule of ruled) {
    const action = ACCESS_ACTIONS.find((one) => one.key === rule.action);
    if (!action || action.roles === null) continue;
    for (const role of ROLES) {
      const [set] = await rows<{ id: number }>(tx, sql`select id::int as id from authz.permission_set where code = ${systemSetCode(role)}`);
      if (!set) continue;
      if (rule.roles.includes(role))
        await tx.execute(sql`insert into authz.permission_set_item (set_id, permission) values (${set.id}, ${action.code}) on conflict do nothing`);
      else await tx.execute(sql`delete from authz.permission_set_item where set_id = ${set.id} and permission = ${action.code}`);
    }
    await tx.execute(
      sql`insert into authz.change_log (what, detail) values (${`Carried over from the earlier page: ${action.label} for ${rule.roles.join(", ")}`},
        ${JSON.stringify({ permission: action.code, roles: rule.roles })}::jsonb)`,
    );
  }
}
