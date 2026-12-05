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

type Rules = {
  /** The database they were read from: another one under the same company (a test's fresh one, a
   *  restored copy) is read anew. */
  db: Database;
  version: number;
  /** permission code → the roles holding it through their sets */
  holders: Map<string, Set<Role>>;
  /** person → the roles given on top of their seat's */
  extra: Map<number, Set<Role>>;
  /** role code → its name (custom roles' too) */
  labels: Map<string, string>;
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
  const given = await rows<{ person: number; role: Role }>(
    db,
    sql`select person_id::int as person, role from authz.account_role where ended_at is null`,
  );
  const extra = new Map<number, Set<Role>>();
  for (const one of given) (extra.get(one.person) ?? extra.set(one.person, new Set()).get(one.person))?.add(one.role);
  const labels = new Map(
    (await rows<{ code: string; label: string }>(db, sql`select code, label from authz.role`)).map((one) => [one.code, one.label]),
  );
  return { db, version: state?.version ?? 0, holders, extra, labels, checkedAt: Date.now() };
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
