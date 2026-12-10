// Each app's settings, Zoho's way (PLAN 45, 9 Dec 2026): "Admins configure, the system enforces,
// users follow". What an app's fields are, what the Admin may set on them, and the one reading of
// the layout and validation rules, used by the form (to show, hide and ask) and by the server (to
// refuse) alike, so the two never disagree. No database here: the web app imports it too.

/** The apps with their own settings. One at a time (PLAN 45): Orders first. */
export const SETTING_APPS = ["orders"] as const;
export type SettingApp = (typeof SETTING_APPS)[number];

export const APP_LABEL: Record<SettingApp, string> = { orders: "Orders" };

export type FieldType = "text" | "choice" | "date" | "number" | "flag";

/** One field of an app's record, as its settings and rules know it. */
export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  /** Its choices: an app's dropdown list (`app_option`), or fixed ones. */
  list?: string;
  choices?: readonly { value: string; label: string }[];
  /** Asked always by the system (the law, the order line): never hidden nor made optional. */
  locked?: boolean;
  /** Asked by default on the form; the Admin may change it. */
  required?: boolean;
  /** May the Admin hide it? (A field the work needs is never hidden.) */
  hideable?: boolean;
  /** Only the form knows it (a paper is attached after the order is placed): the server cannot
   *  check it, so rules on it ask on the form and Management's Documents check reads it. */
  formOnly?: boolean;
};

/** The Admin's own settings of a field: asked or not, shown or not. Unset: the field's default. */
export type FieldSetting = { required?: boolean; hidden?: boolean };

export const CONDITION_OPS = ["is", "is_not", "in", "not_in", "empty", "not_empty", "more_than", "less_than"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];
export const OP_LABEL: Record<ConditionOp, string> = {
  is: "is",
  is_not: "is not",
  in: "is one of",
  not_in: "is none of",
  empty: "is empty",
  not_empty: "is filled",
  more_than: "is more than",
  less_than: "is less than",
};

export type Condition = { field: string; op: ConditionOp; value?: string | number | string[] | null };
export type RuleWhen = { match: "all" | "any"; conditions: Condition[] };
export type LayoutActions = { show?: string[]; hide?: string[]; require?: string[] };
export type ValidationActions = { message: string };

export type AppRule = {
  id: number;
  kind: "layout" | "validation";
  name: string;
  active: boolean;
  sort: number;
  conditions: RuleWhen;
  actions: LayoutActions | ValidationActions;
};

export type AppOption = { list: string; value: string; label: string | null; sort: number; active: boolean; fixed: boolean };

/** Everything an app's screens and its server read: lists, field settings, rules. */
export type AppConfig = {
  app: SettingApp;
  fields: Record<string, FieldSetting>;
  options: AppOption[];
  rules: AppRule[];
};

export type Facts = Record<string, string | number | boolean | null | undefined>;

// ---------------------------------------------------------------------------------------------
// The Orders app's fields: what an order says, as the form and the server both know it.

export const ORDER_TYPE_CHOICES = [
  { value: "patient", label: "Patient" },
  { value: "senior_pwd", label: "Senior / PWD" },
  { value: "gl", label: "Guarantee letter" },
  { value: "po", label: "With their PO" },
  { value: "no_po", label: "No PO" },
] as const;

export const CUSTOMER_KIND_CHOICES = [
  { value: "hospital", label: "Hospital" },
  { value: "doctor", label: "Doctor" },
  { value: "patient", label: "Patient" },
  { value: "drugstore", label: "Drugstore" },
  { value: "distributor", label: "Distributor" },
  { value: "government", label: "Government buyer" },
] as const;

/** The Orders app's lists the Admin keeps (`app_option`, app "orders"). */
export const ORDER_LISTS: Record<string, string> = {
  source: "Source",
  payment_term: "Payment terms",
  pap_program: "Guarantee letter programmes",
};

export const ORDER_FIELDS: readonly FieldDef[] = [
  { key: "customerKind", label: "Customer kind", type: "choice", choices: CUSTOMER_KIND_CHOICES, locked: true },
  { key: "orderType", label: "Order type", type: "choice", choices: ORDER_TYPE_CHOICES, locked: true },
  { key: "division", label: "Division", type: "text", locked: true },
  { key: "subDivision", label: "Sub-division", type: "text" },
  { key: "source", label: "Source", type: "choice", list: "source", required: true },
  { key: "paymentTerm", label: "Payment terms", type: "choice", list: "payment_term", hideable: true },
  { key: "deliveryAddress", label: "Delivery address", type: "text", required: true },
  { key: "receiver", label: "Receiver", type: "text", hideable: true },
  { key: "receiverPhone", label: "Receiver's phone", type: "text", hideable: true },
  { key: "note", label: "Customer remarks", type: "text", required: true, hideable: true },
  { key: "expectedOn", label: "Date needed", type: "date", required: true, hideable: true },
  { key: "customerPo", label: "Their PO number", type: "text" },
  { key: "doctor", label: "Doctor", type: "flag" },
  { key: "patientName", label: "Patient's name", type: "text" },
  { key: "program", label: "Guarantee letter programme", type: "choice", list: "pap_program" },
  { key: "glNumber", label: "Letter number", type: "text" },
  { key: "glAmount", label: "Amount on the letter (₱)", type: "number" },
  { key: "nextRefill", label: "Next refill", type: "date", hideable: true },
  { key: "paper.prescription", label: "Prescription (paper)", type: "flag", formOnly: true },
  { key: "paper.valid_id", label: "Patient's ID (paper)", type: "flag", formOnly: true },
  { key: "paper.senior_id", label: "Senior citizen / PWD ID (paper)", type: "flag", formOnly: true },
  { key: "paper.gl", label: "Guarantee letter (paper)", type: "flag", formOnly: true },
  { key: "paper.po", label: "Customer's PO (paper)", type: "flag", formOnly: true },
  { key: "paper.payment_proof", label: "Proof of payment (paper)", type: "flag", formOnly: true },
];

export const APP_FIELDS: Record<SettingApp, readonly FieldDef[]> = { orders: ORDER_FIELDS };
export const APP_LISTS: Record<SettingApp, Record<string, string>> = { orders: ORDER_LISTS };

export const fieldOf = (app: SettingApp, key: string) => APP_FIELDS[app].find((field) => field.key === key);

// ---------------------------------------------------------------------------------------------
// Reading the rules.

const blank = (value: Facts[string]) =>
  value === null || value === undefined || value === false || (typeof value === "string" && !value.trim());

const same = (a: Facts[string], b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

const asList = (value: Condition["value"]) =>
  Array.isArray(value) ? value : String(value ?? "").split(",").map((one) => one.trim()).filter(Boolean);

export function conditionHolds(condition: Condition, facts: Facts): boolean {
  const value = facts[condition.field];
  switch (condition.op) {
    case "empty":
      return blank(value);
    case "not_empty":
      return !blank(value);
    case "is":
      return same(value, condition.value);
    case "is_not":
      return !same(value, condition.value);
    case "in":
      return asList(condition.value).some((one) => same(value, one));
    case "not_in":
      return !asList(condition.value).some((one) => same(value, one));
    case "more_than":
      return !blank(value) && Number(value) > Number(condition.value);
    case "less_than":
      return !blank(value) && Number(value) < Number(condition.value);
  }
}

export const ruleHolds = (when: RuleWhen, facts: Facts) =>
  when.conditions.length > 0 &&
  (when.match === "any" ? when.conditions.some((one) => conditionHolds(one, facts)) : when.conditions.every((one) => conditionHolds(one, facts)));

export type Verdict = {
  /** Fields not shown on the form. */
  hidden: Set<string>;
  /** Fields asked, beyond the system's own checks. */
  required: Set<string>;
  /** The asked fields still empty, with their labels, in the fields' order. */
  missing: { key: string; label: string }[];
  /** What a validation rule refuses, in the Admin's words. */
  blocks: string[];
};

/**
 * The app's settings read against a record: what is hidden, what is asked, what is missing and
 * what is refused. `side`: the server leaves the fields only the form knows (papers) to the form.
 * The server asks a field the Admin made required (a saved setting) or a rule requires; a field
 * asked only by its default stays the form's until the Admin saves it (PLAN 45).
 */
export function readRules(app: SettingApp, config: Pick<AppConfig, "fields" | "rules">, facts: Facts, side: "form" | "server"): Verdict {
  const defs = APP_FIELDS[app];
  const hidden = new Set<string>();
  const required = new Set<string>();
  for (const def of defs) {
    if (def.locked) continue;
    const set = config.fields[def.key];
    if (set?.hidden && def.hideable) hidden.add(def.key);
    const asked = set?.required ?? (side === "form" ? def.required : false);
    if (asked) required.add(def.key);
  }
  const blocks: string[] = [];
  for (const rule of [...config.rules].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
    if (!rule.active || !ruleHolds(rule.conditions, facts)) continue;
    if (rule.kind === "validation") {
      const { message } = rule.actions as ValidationActions;
      blocks.push(message || rule.name);
      continue;
    }
    const actions = rule.actions as LayoutActions;
    for (const key of actions.hide ?? []) if (fieldOf(app, key)?.hideable) hidden.add(key);
    for (const key of actions.show ?? []) hidden.delete(key);
    for (const key of actions.require ?? []) {
      required.add(key);
      hidden.delete(key);
    }
  }
  const missing = defs
    .filter((def) => required.has(def.key) && !hidden.has(def.key) && !(side === "server" && def.formOnly) && blank(facts[def.key]))
    .map((def) => ({ key: def.key, label: def.label }));
  return { hidden, required, missing, blocks };
}

/** A list's values in use, in their order, with what the screen shows. */
export const listOf = (options: readonly AppOption[], list: string) =>
  options
    .filter((one) => one.list === list && one.active)
    .sort((a, b) => a.sort - b.sort || a.value.localeCompare(b.value))
    .map((one) => ({ value: one.value, label: one.label || one.value }));
