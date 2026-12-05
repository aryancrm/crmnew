// The authorization engine (5 Dec 2026, phase A): who may do an action, for the company the request
// is in, from its `authz` (roles → permission sets → permissions; a person's seat role plus the
// roles given on top). allow() asks here, so every check the server makes follows the company's
// rules: one system.
//
// Default deny: an action no role holds is refused. The rules are read once per company and kept in
// memory (a check answers at once); a change raises authz.state.version in its transaction, and a
// server reads again when its copy is older (checked at most every few seconds).
// AUTHZ_MODE=shadow keeps the code's own roles deciding and only notes where the company's rules
// would answer differently (authz.shadow_note): for a first start on a live company.
// In the tests, an action missing from the catalogue, or whose roles there differ from the code's, is
// an error: the catalogue never drifts from the code.

import { sql } from "drizzle-orm";
import { companyNow } from "../companies/context";
import { type Database, rows } from "../db/index";
import type { Role } from "../types";
import { ACTION_BY_KEY, actionKey } from "./catalogue";
import { syncAuthz } from "./sync";

/** Part of the company a grant covers: its channels, areas and org units (a unit with all under it). */
export type Limit = { channels: number[]; areas: number[]; units: number[] };

type Policy = { label: string; permission: string | null; module: string | null; role: string | null; group: number | null; condition: string };

type Rules = {
  /** The database they were read from: another one under the same company (a test's fresh one, a
   *  restored copy) is read anew. */
  db: Database;
  version: number;
  /** permission code → the roles holding it through their sets */
  holders: Map<string, Set<Role>>;
  /** person → the roles given on top of their seat's over the whole company */
  extra: Map<number, Set<Role>>;
  /** person → the roles given on top over part of the company (phase C), each with its scope */
  scoped: Map<number, { role: Role; limit: Limit }[]>;
  /** role code → its name (custom roles' too) */
  labels: Map<string, string>;
  /** person → the groups they are in (phase D) */
  groups: Map<number, Set<number>>;
  /** active policies: a refusal wins over every grant */
  policies: Policy[];
  checkedAt: number;
};

const RULES = new Map<string, Rules>();
/** company → the database the catalogue was last written into */
const SYNCED = new Map<string, Database>();
const LOADING = new Map<string, Promise<void>>();
const RECHECK_MS = 5_000;
const companyKey = () => companyNow()?.orgId ?? "home";
const testing = Boolean(process.env.VITEST);
export const shadowMode = () => process.env.AUTHZ_MODE === "shadow";

async function read(db: Database): Promise<Rules> {
  const [state] = await rows<{ version: number }>(db, sql`select version::int as version from authz.state`);
  const held = await rows<{ permission: string; role: Role }>(
    db,
    sql`select i.permission, l.role from authz.permission_set_item i
      join authz.role_permission_set l on l.set_id = i.set_id
      join authz.role r on r.code = l.role and r.retired_at is null
      join authz.permission p on p.code = i.permission and p.retired_at is null`,
  );
  const holders = new Map<string, Set<Role>>();
  for (const one of held) (holders.get(one.permission) ?? holders.set(one.permission, new Set()).get(one.permission))?.add(one.role);
  // Roles given to a person, and (phase D) to a group they are in, each over its scope.
  const given = await rows<{ person: number; role: Role; kind: string; channel: number | null; area: number | null; unit: number | null }>(
    db,
    sql`select a.person_id::int as person, a.role, s.kind, s.channel_id::int as channel, s.area_id::int as area, s.org_unit_id::int as unit
        from authz.account_role a join authz.scope s on s.id = a.scope_id where a.ended_at is null
      union all
      select m.person_id::int, g.role, s.kind, s.channel_id::int, s.area_id::int, s.org_unit_id::int
        from authz.group_role g join authz.group_member m on m.group_id = g.group_id join authz.group gr on gr.id = g.group_id and gr.retired_at is null
        join authz.scope s on s.id = g.scope_id where g.ended_at is null`,
  );
  const memberships = await rows<{ person: number; group: number }>(
    db,
    sql`select m.person_id::int as person, m.group_id::int as group from authz.group_member m join authz.group g on g.id = m.group_id and g.retired_at is null`,
  );
  const groups = new Map<number, Set<number>>();
  for (const one of memberships) (groups.get(one.person) ?? groups.set(one.person, new Set()).get(one.person))?.add(one.group);
  const policies = await rows<Policy>(
    db,
    sql`select label, permission, module, role, group_id::int as group, condition from authz.policy where active`,
  );
  // A unit's scope is the unit and every unit under it.
  const units = await rows<{ id: number; parent: number | null }>(db, sql`select id::int as id, parent_id::int as parent from org_unit`);
  const under = (id: number): number[] => [id, ...units.filter((one) => one.parent === id).flatMap((one) => under(one.id))];
  const extra = new Map<number, Set<Role>>();
  const scoped = new Map<number, { role: Role; limit: Limit }[]>();
  for (const one of given) {
    if (one.kind === "company") (extra.get(one.person) ?? extra.set(one.person, new Set()).get(one.person))?.add(one.role);
    else {
      const limit: Limit = {
        channels: one.channel ? [one.channel] : [],
        areas: one.area ? [one.area] : [],
        units: one.unit ? under(one.unit) : [],
      };
      (scoped.get(one.person) ?? scoped.set(one.person, []).get(one.person))?.push({ role: one.role, limit });
    }
  }
  const labels = new Map(
    (await rows<{ code: string; label: string }>(db, sql`select code, label from authz.role`)).map((one) => [one.code, one.label]),
  );
  return { db, version: state?.version ?? 0, holders, extra, scoped, labels, groups, policies, checkedAt: Date.now() };
}

/** Reads the company's rules: the first time (after writing the catalogue in), when `again`, or when
 *  another server changed them since (its version is newer). */
export async function loadAccessRules(db: Database, again = false): Promise<void> {
  const key = companyKey();
  const kept = RULES.get(key)?.db === db ? RULES.get(key) : undefined;
  if (kept && !again && Date.now() - kept.checkedAt < RECHECK_MS) return;
  const running = LOADING.get(key);
  if (running) return running;
  const work = (async () => {
    if (SYNCED.get(key) !== db) {
      await syncAuthz(db);
      SYNCED.set(key, db);
    }
    if (kept && !again) {
      const [state] = await rows<{ version: number }>(db, sql`select version::int as version from authz.state`);
      if (state?.version === kept.version) {
        kept.checkedAt = Date.now();
        return;
      }
    }
    RULES.set(key, await read(db));
  })().finally(() => LOADING.delete(key));
  LOADING.set(key, work);
  return work;
}

/** The company's rules as kept now (for the page). */
export const companyRules = (): Rules | undefined => RULES.get(companyKey());

/** The roles holding a permission here (empty: nobody). */
export const holdersOf = (code: string): ReadonlySet<Role> => RULES.get(companyKey())?.holders.get(code) ?? new Set();

/** A role's name here (a custom role's too). */
export const roleLabelOf = (code: string): string | undefined => RULES.get(companyKey())?.labels.get(code);

/** Now, in Manila: outside working hours (before 7 in the morning or from 7 in the evening), and the weekend. */
function conditionHolds(condition: string): boolean {
  if (condition === "always") return true;
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" }));
  if (condition === "weekend") return now.getDay() === 0 || now.getDay() === 6;
  if (condition === "outside_hours") return now.getHours() < 7 || now.getHours() >= 19;
  return false;
}

/** The policy that refuses `what` to this person now, if one does (phase D: a refusal wins). */
export function policyRefusal(me: { id: number; role: Role }, what: string): string | null {
  const rules = RULES.get(companyKey());
  const action = ACTION_BY_KEY.get(actionKey(what));
  if (!rules?.policies.length || !action) return null;
  const roles = new Set<string>([me.role, ...(rules.extra.get(me.id) ?? []), ...(rules.scoped.get(me.id) ?? []).map((one) => one.role)]);
  const groups = rules.groups.get(me.id) ?? new Set<number>();
  for (const policy of rules.policies) {
    if (policy.permission ? policy.permission !== action.code : policy.module !== action.module) continue;
    if (policy.role && !roles.has(policy.role)) continue;
    if (policy.group && !groups.has(policy.group)) continue;
    if (conditionHolds(policy.condition)) return policy.label;
  }
  return null;
}

/** The roles a person holds on top over part of the company. */
export const scopedRolesOf = (personId: number): ReadonlySet<Role> =>
  new Set((RULES.get(companyKey())?.scoped.get(personId) ?? []).map((one) => one.role));

/** Which records of a permission a person reaches (phase C): null, all of them (their seat's role,
 *  or a role given over the whole company, holds it); else the parts of the company their scoped
 *  roles cover (empty: none). A list that opts in with allow(…, { scoped: true }) filters by it. */
export function scopeOf(me: { id: number; role: Role; channel?: { code: string } | null }, code: string): Limit | null {
  const rules = RULES.get(companyKey());
  const held = rules?.holders.get(code);
  if (!rules || !held) return null;
  const officeMedrep = me.role === "medrep" && me.channel?.code === "ONLINE" && held.has("online");
  if (held.has(me.role) || officeMedrep || [...(rules.extra.get(me.id) ?? [])].some((role) => held.has(role))) return null;
  const limit: Limit = { channels: [], areas: [], units: [] };
  for (const one of rules.scoped.get(me.id) ?? [])
    if (held.has(one.role)) {
      limit.channels.push(...one.limit.channels);
      limit.areas.push(...one.limit.areas);
      limit.units.push(...one.limit.units);
    }
  return limit;
}

/** The roles a person holds on top of their seat's. */
export const extraRolesOf = (personId: number): ReadonlySet<Role> => RULES.get(companyKey())?.extra.get(personId) ?? new Set();

const same = (a: readonly string[], b: readonly string[]) => a.length === new Set(b).size && a.every((one) => b.includes(one));

/** The roles that may do `what` here: the company's rules (default deny), or in shadow mode the
 *  code's, noting a difference. */
export function rolesFor(what: string, codeRoles: readonly Role[]): readonly Role[] {
  const key = actionKey(what);
  const action = ACTION_BY_KEY.get(key);
  if (testing) {
    if (!action) throw new Error(`Access catalogue: "${what}" is missing from src/access/catalogue.ts`);
    if (action.roles && !same([...new Set(codeRoles)], action.roles))
      throw new Error(`Access catalogue: "${what}" has ${action.roles.join(", ")} there but ${codeRoles.join(", ")} in the code`);
  }
  // Decided by the code as it runs, or not known to the catalogue: the code's roles.
  if (!action || action.roles === null) return codeRoles;
  const rules = RULES.get(companyKey());
  if (!rules) return codeRoles;
  // In the code's order first (its refusals read as before), then any role the company added.
  const held = rules.holders.get(action.code) ?? new Set<Role>();
  const company = [...codeRoles.filter((role) => held.has(role)), ...[...held].filter((role) => !codeRoles.includes(role))];
  if (shadowMode()) {
    if (!same([...new Set(codeRoles)], company)) noteShadow(action.code, codeRoles, company);
    return codeRoles;
  }
  return company;
}

// Shadow mode's notes: one line per company and permission, in the server's log and kept here.
const NOTED = new Map<string, { code: readonly Role[]; company: Role[] }>();
function noteShadow(code: string, codeRoles: readonly Role[], company: Role[]) {
  const key = `${companyKey()}:${code}`;
  if (NOTED.has(key)) return;
  NOTED.set(key, { code: codeRoles, company });
  console.warn(`[authz shadow] ${key}: the code gives ${codeRoles.join(", ") || "nobody"}, the company's rules ${company.join(", ") || "nobody"}`);
}
/** The differences shadow mode noted for this company. */
export const shadowNotes = () =>
  [...NOTED].filter(([key]) => key.startsWith(`${companyKey()}:`)).map(([key, one]) => ({ permission: key.split(":")[1] as string, ...one }));

/** For the tests: forget what is kept, so the next request reads (and writes the catalogue in) again. */
export const forgetAccessRules = () => {
  RULES.clear();
  SYNCED.clear();
};
