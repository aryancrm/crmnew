// An app's settings, Zoho's way (PLAN 45): "Admins configure, the system enforces, users follow".
// Three parts: Fields (asked or not, shown or not), Dropdown lists, and Rules (layout rules that
// show, hide or ask fields; validation rules that refuse). The form reads the same settings and
// the server refuses what doesn't follow them. The Admin, or whom the Admin gives the app's
// "Change the … settings" permission, changes them; every change is on the Audit page.

import {
  APP_FIELDS,
  APP_LABEL,
  APP_LISTS,
  type AppRule,
  type Condition,
  type ConditionOp,
  CONDITION_OPS,
  type FieldDef,
  type FieldSetting,
  type LayoutActions,
  OP_LABEL,
  SETTING_APPS,
  type SettingApp,
  type ValidationActions,
} from "@2mg/api/app-settings";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api";
import { type AppConfigRead, appConfigKey, useAppConfig } from "../settings/app-config";
import { Button, Dialog, PageHead, PageState, Panel, Pill, Problem, Tabs, useAction } from "../ui";

type Part = "fields" | "lists" | "rules";

export function AppSettingsPage() {
  const raw = useParams().app ?? "orders";
  const app = ((SETTING_APPS as readonly string[]).includes(raw) ? raw : "orders") as SettingApp;
  const query = useAppConfig(app);
  const [part, setPart] = useState<Part>("fields");
  if (!query.data) return <PageState query={query} what={`the ${APP_LABEL[app]} settings`} />;
  const config = query.data;
  return (
    <div className="mx-auto max-w-screen-xl">
      <PageHead
        title={`${APP_LABEL[app]} settings`}
        sub="What the form asks and shows, its dropdown lists and its rules. The form follows them and the server refuses what doesn't."
      >
        <Tabs<Part>
          value={part}
          onChange={setPart}
          tabs={[
            { key: "fields", label: "Fields" },
            { key: "lists", label: "Dropdown lists", count: Object.keys(APP_LISTS[app]).length },
            { key: "rules", label: "Rules", count: config.rules.length },
          ]}
        />
      </PageHead>
      {!config.canManage && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
          You can read these settings. The Admin, or whom the Admin gives "Change the {APP_LABEL[app]} app's settings", changes them.
        </p>
      )}
      {part === "fields" && <FieldsPart app={app} config={config} />}
      {part === "lists" && <ListsPart app={app} config={config} />}
      {part === "rules" && <RulesPart app={app} config={config} />}
    </div>
  );
}

const useRefresh = (app: SettingApp) => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: appConfigKey(app) });
};

// ---- Fields

function FieldsPart({ app, config }: { app: SettingApp; config: AppConfigRead }) {
  const [draft, setDraft] = useState<Record<string, FieldSetting>>(config.fields);
  const action = useAction();
  const refresh = useRefresh(app);
  const changed = JSON.stringify(draft) !== JSON.stringify(config.fields);
  const set = (key: string, next: FieldSetting) =>
    setDraft((all) => {
      const copy = { ...all };
      const clean: FieldSetting = {};
      if (typeof next.required === "boolean") clean.required = next.required;
      if (next.hidden) clean.hidden = true;
      if (Object.keys(clean).length) copy[key] = clean;
      else delete copy[key];
      return copy;
    });
  return (
    <Panel
      title="Fields"
      actions={
        config.canManage && (
          <>
            {changed && (
              <Button small onClick={() => setDraft(config.fields)}>
                Undo changes
              </Button>
            )}
            <Button
              small
              variant="primary"
              disabled={!changed || action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api(`/api/app-settings/${app}/fields`, { body: draft });
                  await refresh();
                })
              }
            >
              Save fields
            </Button>
          </>
        )
      }
    >
      <div className="px-4 pt-3">
        <Problem message={action.problem?.message} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
              <th className="px-4 py-2">Field</th>
              <th className="px-4 py-2">Asked</th>
              <th className="px-4 py-2">Shown on the form</th>
            </tr>
          </thead>
          <tbody>
            {APP_FIELDS[app].map((def) => (
              <FieldRow key={def.key} def={def} setting={draft[def.key] ?? {}} disabled={!config.canManage} onChange={(next) => set(def.key, next)} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
        "As the system asks": asked on the form as it always was. Once you choose Asked, the server refuses an order without it too.
        Papers are checked on the form, and by Management's Documents check.
      </p>
    </Panel>
  );
}

function FieldRow({ def, setting, disabled, onChange }: { def: FieldDef; setting: FieldSetting; disabled: boolean; onChange: (next: FieldSetting) => void }) {
  const asked = setting.required === undefined ? "default" : setting.required ? "yes" : "no";
  return (
    <tr className="border-b border-slate-50 last:border-0">
      <td className="px-4 py-2 font-medium text-slate-900">
        {def.label}
        {def.formOnly && <span className="ml-2 text-xs font-normal text-slate-500">form only</span>}
      </td>
      <td className="px-4 py-2">
        {def.locked ? (
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Lock className="size-3.5" aria-hidden="true" /> Always: the system needs it
          </span>
        ) : (
          <select
            aria-label={`Is ${def.label} asked?`}
            className="field h-8 py-0"
            disabled={disabled || setting.hidden}
            value={asked}
            onChange={(event) =>
              onChange({ ...setting, required: event.target.value === "default" ? undefined : event.target.value === "yes" })
            }
          >
            <option value="default">
              {def.formOnly ? "As the order type asks it" : `As the system asks (${def.required ? "asked" : "not asked"})`}
            </option>
            <option value="yes">Asked</option>
            <option value="no">Not asked</option>
          </select>
        )}
      </td>
      <td className="px-4 py-2">
        {def.hideable && !def.locked ? (
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              disabled={disabled}
              checked={!setting.hidden}
              onChange={(event) => onChange(event.target.checked ? { ...setting, hidden: false } : { hidden: true })}
            />
            {setting.hidden ? "Hidden" : "Shown"}
          </label>
        ) : (
          <span className="text-slate-500">Always shown</span>
        )}
      </td>
    </tr>
  );
}

// ---- Dropdown lists

function ListsPart({ app, config }: { app: SettingApp; config: AppConfigRead }) {
  const lists = Object.entries(APP_LISTS[app]);
  const [list, setList] = useState(lists[0]?.[0] ?? "");
  const [adding, setAdding] = useState("");
  const action = useAction();
  const refresh = useRefresh(app);
  const values = config.options.filter((one) => one.list === list).sort((a, b) => a.sort - b.sort || a.value.localeCompare(b.value));
  const save = (body: { value: string; label?: string | null; sort?: number; active?: boolean }) =>
    action.run(async () => {
      await api(`/api/app-settings/${app}/options`, { body: { list, ...body } });
      await refresh();
    });
  const move = (index: number, by: -1 | 1) => {
    const other = values[index + by];
    const one = values[index];
    if (!other || !one) return;
    void action.run(async () => {
      await api(`/api/app-settings/${app}/options`, { body: { list, value: one.value, sort: other.sort } });
      await api(`/api/app-settings/${app}/options`, { body: { list, value: other.value, sort: one.sort } });
      await refresh();
    });
  };
  return (
    <Panel
      title="Dropdown lists"
      actions={
        <Tabs
          value={list}
          onChange={setList}
          tabs={lists.map(([key, label]) => ({ key, label, count: config.options.filter((one) => one.list === key && one.active).length }))}
        />
      }
    >
      <div className="px-4 pt-3">
        <Problem message={action.problem?.message} />
      </div>
      <ul className="divide-y divide-slate-50">
        {values.map((one, index) => (
          <li key={one.value} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[13px]">
            <span className={`min-w-40 flex-1 font-medium ${one.active ? "text-slate-900" : "text-slate-400 line-through"}`}>
              {one.value}
              {one.fixed && (
                <span className="ml-2">
                  <Pill tone="info">The system uses it</Pill>
                </span>
              )}
            </span>
            {config.canManage && (
              <>
                <input
                  aria-label={`What the form shows for ${one.value}`}
                  className="field h-8 w-56"
                  placeholder="Shown as (optional)"
                  defaultValue={one.label ?? ""}
                  onBlur={(event) => {
                    const label = event.target.value.trim() || null;
                    if (label !== (one.label ?? null)) void save({ value: one.value, label });
                  }}
                />
                <Button small disabled={index === 0 || action.busy} onClick={() => move(index, -1)} aria-label={`Move ${one.value} up`}>
                  ↑
                </Button>
                <Button small disabled={index === values.length - 1 || action.busy} onClick={() => move(index, 1)} aria-label={`Move ${one.value} down`}>
                  ↓
                </Button>
                <Button small disabled={action.busy} onClick={() => void save({ value: one.value, label: one.label, active: !one.active })}>
                  {one.active ? "Put out of use" : "Use again"}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      {config.canManage && (
        <form
          className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!adding.trim()) return;
            void save({ value: adding.trim() }).then((done) => done && setAdding(""));
          }}
        >
          <input
            aria-label="A new value"
            className="field h-8 min-w-56 flex-1"
            placeholder={`Add to ${APP_LISTS[app][list] ?? "the list"}`}
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
          />
          <Button small variant="primary" type="submit" disabled={!adding.trim() || action.busy}>
            <Plus className="size-4" aria-hidden="true" /> Add
          </Button>
          <span className="w-full text-xs text-slate-500">
            A value out of use is no longer offered; orders that carry it keep it. Nothing is deleted.
          </span>
        </form>
      )}
    </Panel>
  );
}

// ---- Rules

const fieldLabel = (app: SettingApp, key: string) => APP_FIELDS[app].find((one) => one.key === key)?.label ?? key;

function describeWhen(app: SettingApp, rule: Pick<AppRule, "conditions">) {
  return rule.conditions.conditions
    .map((one) => {
      const choices = APP_FIELDS[app].find((def) => def.key === one.field)?.choices ?? [];
      const shown = (raw: string) => choices.find((choice) => choice.value === raw)?.label ?? (raw === "true" ? "yes" : raw === "false" ? "no" : raw);
      const value = ["empty", "not_empty"].includes(one.op)
        ? ""
        : ` ${(Array.isArray(one.value) ? one.value : [String(one.value ?? "")]).map(shown).join(", ")}`;
      return `${fieldLabel(app, one.field)} ${OP_LABEL[one.op]}${value}`;
    })
    .join(rule.conditions.match === "all" ? " and " : " or ");
}

function describeThen(app: SettingApp, rule: Pick<AppRule, "kind" | "actions">) {
  if (rule.kind === "validation") return `Refuse: "${(rule.actions as ValidationActions).message}"`;
  const actions = rule.actions as LayoutActions;
  return [
    actions.require?.length ? `ask ${actions.require.map((key) => fieldLabel(app, key)).join(", ")}` : "",
    actions.show?.length ? `show ${actions.show.map((key) => fieldLabel(app, key)).join(", ")}` : "",
    actions.hide?.length ? `hide ${actions.hide.map((key) => fieldLabel(app, key)).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function RulesPart({ app, config }: { app: SettingApp; config: AppConfigRead }) {
  const [editing, setEditing] = useState<AppRule | "new" | null>(null);
  const action = useAction();
  const refresh = useRefresh(app);
  return (
    <Panel
      title="Rules"
      count={config.rules.length}
      actions={
        config.canManage && (
          <Button small variant="primary" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden="true" /> New rule
          </Button>
        )
      }
    >
      <div className="px-4 pt-3">
        <Problem message={action.problem?.message} />
      </div>
      {config.rules.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-slate-500">
          No rules yet. A layout rule shows, hides or asks fields when its conditions hold (for example: when the Division is RX
          Business, ask the doctor). A validation rule refuses the order with your words (for example: hospitals don't pay COD).
        </p>
      ) : (
        <ul className="divide-y divide-slate-50">
          {config.rules.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-start gap-3 px-4 py-3 text-[13px]">
              <div className="min-w-60 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  {rule.name}
                  <Pill tone={rule.kind === "validation" ? "warn" : "info"}>{rule.kind === "validation" ? "Validation" : "Layout"}</Pill>
                  {!rule.active && <Pill>Off</Pill>}
                </div>
                <div className="mt-0.5 text-slate-600">
                  When {describeWhen(app, rule)}: {describeThen(app, rule)}.
                </div>
              </div>
              {config.canManage && (
                <div className="flex gap-1">
                  <Button small onClick={() => setEditing(rule)}>
                    Change
                  </Button>
                  <Button
                    small
                    variant="danger"
                    disabled={action.busy}
                    aria-label={`Retire the rule ${rule.name}`}
                    onClick={() =>
                      void action.run(async () => {
                        await api(`/api/app-settings/${app}/rules/${rule.id}/retire`, { body: {} });
                        await refresh();
                      })
                    }
                  >
                    <Trash2 className="size-4" aria-hidden="true" /> Retire
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RuleDialog
          app={app}
          config={config}
          rule={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await refresh();
            setEditing(null);
          }}
        />
      )}
    </Panel>
  );
}

function ValueInput({ app, config, condition, onChange }: { app: SettingApp; config: AppConfigRead; condition: Condition; onChange: (value: string) => void }) {
  // Nothing to compare to: an empty cell keeps the row's columns.
  if (["empty", "not_empty"].includes(condition.op)) return <span />;
  const def = APP_FIELDS[app].find((one) => one.key === condition.field);
  const value = Array.isArray(condition.value) ? condition.value.join(", ") : String(condition.value ?? "");
  const choices = def?.choices ?? (def?.list ? config.options.filter((one) => one.list === def.list && one.active).map((one) => ({ value: one.value, label: one.label || one.value })) : null);
  if (choices && (condition.op === "is" || condition.op === "is_not"))
    return (
      <select aria-label="Compared to" className="field h-9" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Pick…</option>
        {choices.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </select>
    );
  if (def?.type === "flag" && (condition.op === "is" || condition.op === "is_not"))
    return (
      <select aria-label="Compared to" className="field h-9" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Pick…</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  return (
    <input
      aria-label="Compared to"
      className="field h-9"
      placeholder={condition.op === "in" || condition.op === "not_in" ? "Values, separated by commas" : "Value"}
      inputMode={def?.type === "number" || condition.op === "more_than" || condition.op === "less_than" ? "decimal" : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function RuleDialog({
  app,
  config,
  rule,
  onClose,
  onSaved,
}: {
  app: SettingApp;
  config: AppConfigRead;
  rule: AppRule | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const fields = APP_FIELDS[app];
  const [kind, setKind] = useState<AppRule["kind"]>(rule?.kind ?? "layout");
  const [name, setName] = useState(rule?.name ?? "");
  const [active, setActive] = useState(rule?.active ?? true);
  const [match, setMatch] = useState<"all" | "any">(rule?.conditions.match ?? "all");
  const [conditions, setConditions] = useState<Condition[]>(rule?.conditions.conditions ?? [{ field: fields[0]?.key ?? "", op: "is", value: "" }]);
  const layout = (rule?.kind === "layout" ? rule.actions : {}) as LayoutActions;
  const [require, setRequire] = useState<string[]>(layout.require ?? []);
  const [show, setShow] = useState<string[]>(layout.show ?? []);
  const [hide, setHide] = useState<string[]>(layout.hide ?? []);
  const [message, setMessage] = useState(rule?.kind === "validation" ? (rule.actions as ValidationActions).message : "");
  const action = useAction();
  const setCondition = (index: number, next: Partial<Condition>) =>
    setConditions((all) => all.map((one, at) => (at === index ? { ...one, ...next } : one)));
  const toggle = (list: string[], set: (next: string[]) => void, key: string) =>
    set(list.includes(key) ? list.filter((one) => one !== key) : [...list, key]);

  const submit = () =>
    action.run(async () => {
      const body = {
        kind,
        name,
        active,
        sort: rule?.sort ?? config.rules.length + 1,
        conditions: {
          match,
          conditions: conditions.map((one) => ({
            ...one,
            value: one.op === "in" || one.op === "not_in" ? String(one.value ?? "").split(",").map((part) => part.trim()).filter(Boolean) : one.value,
          })),
        },
        actions: kind === "validation" ? { message } : { require, show, hide },
      };
      if (rule) await api(`/api/app-settings/${app}/rules/${rule.id}`, { method: "PATCH", body });
      else await api(`/api/app-settings/${app}/rules`, { body });
      await onSaved();
    });

  return (
    <Dialog title={rule ? "Change the rule" : "New rule"} sub="When its conditions hold, the form and the server both follow it." onClose={onClose} busy={action.busy} wide>
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Name</span>
            <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Like: Hospitals give a receiver" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Kind</span>
            <select className="field" value={kind} onChange={(event) => setKind(event.target.value as AppRule["kind"])}>
              <option value="layout">Layout: show, hide or ask fields</option>
              <option value="validation">Validation: refuse the order</option>
            </select>
          </label>
        </div>

        <fieldset className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-xs font-semibold text-slate-600">
            When{" "}
            <select aria-label="All or any" className="field ml-1 inline h-7 w-auto py-0 text-xs" value={match} onChange={(event) => setMatch(event.target.value as "all" | "any")}>
              <option value="all">all of these hold</option>
              <option value="any">any of these holds</option>
            </select>
          </legend>
          {conditions.map((condition, index) => (
            <div
              key={`${index}-${condition.field}`}
              className="grid items-center gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_auto]"
            >
              <select
                aria-label="Field"
                className="field h-9"
                value={condition.field}
                onChange={(event) => setCondition(index, { field: event.target.value, value: "" })}
              >
                {fields.map((one) => (
                  <option key={one.key} value={one.key}>
                    {one.label}
                  </option>
                ))}
              </select>
              <select aria-label="How" className="field h-9" value={condition.op} onChange={(event) => setCondition(index, { op: event.target.value as ConditionOp })}>
                {CONDITION_OPS.map((op) => (
                  <option key={op} value={op}>
                    {OP_LABEL[op]}
                  </option>
                ))}
              </select>
              <ValueInput app={app} config={config} condition={condition} onChange={(value) => setCondition(index, { value })} />
              <Button small variant="danger" disabled={conditions.length === 1} onClick={() => setConditions((all) => all.filter((_, at) => at !== index))} aria-label="Remove this condition">
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button small className="self-start" disabled={conditions.length >= 10} onClick={() => setConditions((all) => [...all, { field: fields[0]?.key ?? "", op: "is", value: "" }])}>
            <Plus className="size-4" aria-hidden="true" /> Add a condition
          </Button>
        </fieldset>

        {kind === "validation" ? (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">What the person is told</span>
            <textarea className="field min-h-20" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Like: Hospitals don't pay COD: pick their terms." />
          </label>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["Ask", require, setRequire, () => true],
                ["Show", show, setShow, () => true],
                ["Hide", hide, setHide, (def: FieldDef) => Boolean(def.hideable) && !def.locked],
              ] as const
            ).map(([title, list, set, allowed]) => (
              <fieldset key={title} className="rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-xs font-semibold text-slate-600">Then {title.toLowerCase()}</legend>
                <div className="flex max-h-56 flex-col gap-1 overflow-y-auto text-[13px]">
                  {fields.filter((def) => allowed(def) && !def.locked).map((def) => (
                    <label key={def.key} className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={list.includes(def.key)} onChange={() => toggle(list, set, def.key)} />
                      {def.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        )}

        <label className="inline-flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> The rule is on
        </label>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={action.busy} onClick={() => void submit()}>
            Save the rule
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
