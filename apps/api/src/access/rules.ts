// Who may do an action, for the company the request is in (5 Dec 2026): its own rule when it changed
// one on Admin > Roles & permissions (table access_rule), else the code's roles. allow() asks here,
// so every check the server makes follows the page: one system, no second list.
//
// The rules are read once per company and kept in memory (a check must answer at once); a change
// on the page reads them again. In the tests, an action missing from the catalogue, or whose roles
// there differ from the code's, is an error: the catalogue never drifts from the code.

import { sql } from "drizzle-orm";
import { companyNow } from "../companies/context";
import { type Database, rows } from "../db/index";
import type { Role } from "../types";
import { ACTION_BY_KEY, actionKey } from "./catalogue";

const RULES = new Map<string, Map<string, readonly Role[]>>();
const companyKey = () => companyNow()?.orgId ?? "home";
const testing = Boolean(process.env.VITEST);

/** Reads the company's rules (once; again with `again`). */
export async function loadAccessRules(db: Database, again = false): Promise<void> {
  const key = companyKey();
  if (!again && RULES.has(key)) return;
  const list = await rows<{ action: string; roles: string[] }>(db, sql`select action, roles from access_rule`);
  RULES.set(key, new Map(list.map((one) => [one.action, one.roles as Role[]])));
}

/** The company's own rules now: action → roles. */
export const companyRules = (): ReadonlyMap<string, readonly Role[]> => RULES.get(companyKey()) ?? new Map();

const same = (a: readonly string[], b: readonly string[]) => a.length === new Set(b).size && a.every((one) => b.includes(one));

/** The roles that may do `what` here: the company's rule, else the code's. */
export function rolesFor(what: string, codeRoles: readonly Role[]): readonly Role[] {
  const key = actionKey(what);
  const action = ACTION_BY_KEY.get(key);
  if (testing) {
    if (!action) throw new Error(`Access catalogue: "${what}" is missing from src/access/catalogue.ts`);
    if (action.roles && !same([...new Set(codeRoles)], action.roles))
      throw new Error(`Access catalogue: "${what}" has ${action.roles.join(", ")} there but ${codeRoles.join(", ")} in the code`);
  }
  if (!action || action.roles === null) return codeRoles;
  return RULES.get(companyKey())?.get(key) ?? codeRoles;
}
