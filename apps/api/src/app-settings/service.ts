// Each app's settings, kept and read (PLAN 45): the field settings in `setting` (key `<app>.fields`),
// the dropdown lists in `app_option`, the layout and validation rules in `app_rule`; every change
// written to `setup_change` with what it was before and after. Each company's own database: one
// company's settings never reach another's. The Admin changes them, or whom the Admin gives the
// app's "Change the … settings" permission (an app admin, as Zoho's).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import type { Me } from "../types";
import {
  APP_FIELDS,
  APP_LISTS,
  type AppConfig,
  type AppOption,
  type AppRule,
  CONDITION_OPS,
  type Facts,
  type FieldSetting,
  fieldOf,
  type LayoutActions,
  readRules,
  type SettingApp,
  type ValidationActions,
} from "./model";

/** Who may change an app's settings: the Admin, and whom the Admin gives the permission. */
const MANAGE: Record<SettingApp, string> = { orders: "change the orders settings" };
const manage = (me: Me, app: SettingApp) => allow(me, ["admin"], MANAGE[app]);

/** The app's settings as its screens and its server read them. Anyone signed in may read them: they
 *  say how the form behaves, nothing private. */
export async function appConfig(db: Runner, app: SettingApp): Promise<AppConfig> {
  const [fields, options, rules] = await Promise.all([
    rows<{ value: Record<string, FieldSetting> }>(db, sql`select value from setting where key = ${`${app}.fields`}`),
    rows<AppOption>(
      db,
      sql`select list, value, label, sort, active, fixed from app_option where app = ${app} order by list, sort, value`,
    ),
    rows<AppRule & { id: string | number }>(
      db,
      sql`select id, kind, name, active, sort, conditions, actions from app_rule
        where app = ${app} and retired_at is null order by sort, id`,
    ),
  ]);
  return {
    app,
    fields: fields[0]?.value ?? {},
    options,
    rules: rules.map((rule) => ({ ...rule, id: Number(rule.id) })),
  };
}

/** What the server refuses on a record of the app: the fields the Admin made required that are
 *  empty, and what a validation rule says. The form says the same before it is sent. */
export async function enforceAppRules(db: Runner, app: SettingApp, facts: Facts): Promise<void> {
  const verdict = readRules(app, await appConfig(db, app), facts, "server");
  const said = [
    ...(verdict.missing.length ? [`Fill in: ${verdict.missing.map((one) => one.label).join(", ")}.`] : []),
    ...verdict.blocks,
  ];
  if (said.length) throw new Refusal(400, "invalid", said.join(" "), verdict.missing[0]?.key);
}

/** A value of a list that the screens may offer: in use, or one the record already carries. */
export async function inList(db: Runner, app: SettingApp, list: string, value: string): Promise<boolean> {
  const [found] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from app_option where app = ${app} and list = ${list} and value = ${value} and active`,
  );
  return (found?.n ?? 0) > 0;
}

async function logChange(db: Runner, me: Me, app: SettingApp, what: string, before: unknown, after: unknown) {
  await db.execute(
    sql`insert into setup_change (by_person, app, what, before, after)
      values (${me.id}, ${app}, ${what}, ${before === undefined ? null : JSON.stringify(before)}::jsonb,
        ${after === undefined ? null : JSON.stringify(after)}::jsonb)`,
  );
}

// ---- Fields: asked or not, shown or not.

export async function saveFieldSettings(db: Database, me: Me, app: SettingApp, input: Record<string, FieldSetting>) {
  manage(me, app);
  const clean: Record<string, FieldSetting> = {};
  for (const [key, setting] of Object.entries(input)) {
    const def = fieldOf(app, key);
    if (!def) throw new Refusal(400, "invalid", `There is no field "${key}".`, key);
    if (def.locked) throw new Refusal(400, "invalid", `${def.label} is always asked: the system needs it.`, key);
    if (setting.hidden && !def.hideable) throw new Refusal(400, "invalid", `${def.label} can't be hidden: the work needs it.`, key);
    if (setting.hidden && setting.required) throw new Refusal(400, "invalid", `${def.label} can't be both hidden and required.`, key);
    const one: FieldSetting = {};
    if (typeof setting.required === "boolean") one.required = setting.required;
    if (setting.hidden) one.hidden = true;
    if (Object.keys(one).length) clean[key] = one;
  }
  await db.transaction(async (tx) => {
    const before = (await appConfig(tx, app)).fields;
    await tx.execute(
      sql`insert into setting (key, value, updated_by) values (${`${app}.fields`}, ${JSON.stringify(clean)}::jsonb, ${me.id})
        on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    );
    await logChange(tx, me, app, "Fields: asked and shown", before, clean);
  });
}

// ---- Dropdown lists.

export type OptionInput = { list: string; value: string; label?: string | null; sort?: number; active?: boolean };

export async function saveOption(db: Database, me: Me, app: SettingApp, input: OptionInput) {
  manage(me, app);
  if (!APP_LISTS[app][input.list]) throw new Refusal(400, "invalid", "Pick one of the app's lists.", "list");
  const value = input.value.trim();
  if (!value) throw new Refusal(400, "invalid", "Type the value.", "value");
  if (value.length > 80) throw new Refusal(400, "invalid", "Keep it to 80 characters.", "value");
  const label = input.label?.trim() || null;
  await db.transaction(async (tx) => {
    const [before] = await rows<AppOption>(
      tx,
      sql`select list, value, label, sort, active, fixed from app_option where app = ${app} and list = ${input.list} and value = ${value}`,
    );
    const [last] = await rows<{ n: number }>(tx, sql`select coalesce(max(sort), 0)::int as n from app_option where app = ${app} and list = ${input.list}`);
    const sort = input.sort ?? before?.sort ?? (last?.n ?? 0) + 1;
    const active = input.active ?? before?.active ?? true;
    await tx.execute(
      sql`insert into app_option (app, list, value, label, sort, active) values (${app}, ${input.list}, ${value}, ${label}, ${sort}, ${active})
        on conflict (app, list, value) do update set label = excluded.label, sort = excluded.sort, active = excluded.active`,
    );
    const listName = APP_LISTS[app][input.list];
    await logChange(
      tx,
      me,
      app,
      before ? `${listName}: "${value}" changed` : `${listName}: "${value}" added`,
      before ?? undefined,
      { value, label, sort, active },
    );
  });
}

// ---- Layout and validation rules.

export type RuleInput = Omit<AppRule, "id"> & { id?: number };

function checkRule(app: SettingApp, rule: RuleInput): RuleInput {
  const name = rule.name.trim();
  if (!name) throw new Refusal(400, "invalid", "Name the rule.", "name");
  if (!rule.conditions.conditions.length) throw new Refusal(400, "invalid", "Add at least one condition.", "conditions");
  for (const condition of rule.conditions.conditions) {
    if (!fieldOf(app, condition.field)) throw new Refusal(400, "invalid", `There is no field "${condition.field}".`, "conditions");
    if (!CONDITION_OPS.includes(condition.op)) throw new Refusal(400, "invalid", "Pick how the field is compared.", "conditions");
    if (!["empty", "not_empty"].includes(condition.op) && (condition.value === undefined || condition.value === null || condition.value === ""))
      throw new Refusal(400, "invalid", `Say what ${fieldOf(app, condition.field)?.label} is compared to.`, "conditions");
  }
  if (rule.kind === "validation") {
    const message = (rule.actions as ValidationActions).message?.trim();
    if (!message) throw new Refusal(400, "invalid", "Write what the person is told when it is refused.", "message");
    return { ...rule, name, actions: { message } };
  }
  const actions = rule.actions as LayoutActions;
  const keys = [...(actions.show ?? []), ...(actions.hide ?? []), ...(actions.require ?? [])];
  if (!keys.length) throw new Refusal(400, "invalid", "Say which fields to show, hide or ask.", "actions");
  for (const key of keys) if (!fieldOf(app, key)) throw new Refusal(400, "invalid", `There is no field "${key}".`, "actions");
  for (const key of actions.hide ?? []) {
    const def = fieldOf(app, key);
    if (!def?.hideable) throw new Refusal(400, "invalid", `${def?.label ?? key} can't be hidden: the work needs it.`, "actions");
  }
  return { ...rule, name, actions: { show: actions.show ?? [], hide: actions.hide ?? [], require: actions.require ?? [] } };
}

export async function saveRule(db: Database, me: Me, app: SettingApp, input: RuleInput): Promise<number> {
  manage(me, app);
  const rule = checkRule(app, input);
  return db.transaction(async (tx) => {
    if (rule.id) {
      const [before] = await rows<AppRule>(
        tx,
        sql`select id, kind, name, active, sort, conditions, actions from app_rule where id = ${rule.id} and app = ${app} and retired_at is null`,
      );
      if (!before) throw new Refusal(404, "not_found", "That rule is no longer there.");
      await tx.execute(
        sql`update app_rule set kind = ${rule.kind}, name = ${rule.name}, active = ${rule.active}, sort = ${rule.sort},
            conditions = ${JSON.stringify(rule.conditions)}::jsonb, actions = ${JSON.stringify(rule.actions)}::jsonb,
            updated_by = ${me.id}, updated_at = now()
          where id = ${rule.id}`,
      );
      await logChange(tx, me, app, `Rule "${rule.name}" changed`, before, rule);
      return rule.id;
    }
    const [made] = await rows<{ id: string }>(
      tx,
      sql`insert into app_rule (app, kind, name, active, sort, conditions, actions, created_by, updated_by)
        values (${app}, ${rule.kind}, ${rule.name}, ${rule.active}, ${rule.sort},
          ${JSON.stringify(rule.conditions)}::jsonb, ${JSON.stringify(rule.actions)}::jsonb, ${me.id}, ${me.id})
        returning id`,
    );
    await logChange(tx, me, app, `Rule "${rule.name}" added`, undefined, rule);
    return Number(made?.id);
  });
}

/** A rule no longer wanted is retired, never deleted: its history stays. */
export async function retireRule(db: Database, me: Me, app: SettingApp, id: number) {
  manage(me, app);
  await db.transaction(async (tx) => {
    const [before] = await rows<AppRule>(
      tx,
      sql`select id, kind, name, active, sort, conditions, actions from app_rule where id = ${id} and app = ${app} and retired_at is null`,
    );
    if (!before) throw new Refusal(404, "not_found", "That rule is no longer there.");
    await tx.execute(sql`update app_rule set retired_at = now(), updated_by = ${me.id}, updated_at = now() where id = ${id}`);
    await logChange(tx, me, app, `Rule "${before.name}" retired`, before, undefined);
  });
}

/** For the settings page: may this person change the app's settings? */
export function canManage(me: Me, app: SettingApp): boolean {
  try {
    manage(me, app);
    return true;
  } catch {
    return false;
  }
}

export { APP_FIELDS };
