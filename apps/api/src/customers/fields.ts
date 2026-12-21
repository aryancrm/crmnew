// Each Customer Type's own questions (12 Dec, the developer, from ovio's forms): a doctor's
// department and top molecules, a hospital's oncology profile, B2B's trade profile, BID's PhilGEPS.
// The list is the Admin's (Admin panel → Customer form): rename, hide, require, add one, without new
// programming. Answers live in customer.profile by the field's key; a hidden field keeps its answers.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { allow, Refusal } from "../http";
import type { CustomerField, CustomerFieldInput, CustomerFieldList, CustomerKind, Me, ProfileValue } from "../types";

export const FIELD_ROLES = ["admin", "ceo"] as const;
export const FIELD_TYPES = ["text", "long_text", "number", "money", "date", "phone", "choice", "multi_choice"] as const;

function mayEdit(me: Me): boolean {
  try {
    allow(me, FIELD_ROLES, "set the customer form");
    return true;
  } catch {
    return false;
  }
}

const select = sql`select id::int as id, key, label, type, section, options, kinds, divisions, required, hidden, help, sort::int as sort, standard
  from customer_question`;

export async function customerFields(db: Database, me: Me): Promise<CustomerFieldList> {
  const fields = await rows<CustomerField>(db, sql`${select} order by sort, id`);
  return { can: { edit: mayEdit(me) }, fields };
}

/** The fields a customer of this type is asked (shown ones), for the people of these Divisions. */
export function fieldsFor(fields: CustomerField[], kind: string, divisions: string[] | null): CustomerField[] {
  return fields.filter(
    (field) =>
      !field.hidden &&
      (field.kinds.length === 0 || field.kinds.includes(kind)) &&
      (field.divisions.length === 0 || !divisions || field.divisions.some((one) => divisions.includes(one))),
  );
}

/** The answers kept for a customer: only the fields asked of its type, each in its own shape. A
 *  required one left empty is refused, naming the field (profile.<key>). Answers to fields not sent
 *  (a hidden one, another Division's) stay as they were. */
export async function checkedProfile(
  db: Runner,
  kind: CustomerKind,
  sent: Record<string, ProfileValue> | undefined,
  before: Record<string, ProfileValue>,
  divisions: string[] | null,
  adding: boolean,
): Promise<Record<string, ProfileValue>> {
  if (sent === undefined && !adding) return before;
  const all = await rows<CustomerField>(db, sql`${select} order by sort, id`);
  const asked = fieldsFor(all, kind, divisions);
  const kept: Record<string, ProfileValue> = { ...before };
  for (const field of asked) {
    const value = sent?.[field.key];
    const where = `profile.${field.key}`;
    const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
    if (empty) {
      // Needed only from the customer form (it sends the answers); a customer made elsewhere (the
      // Online desk's patient, an import) isn't stopped by a question it never showed.
      if (field.required && sent !== undefined) throw new Refusal(400, "invalid", `Fill in ${field.label}.`, where);
      if (sent && field.key in sent) delete kept[field.key];
      continue;
    }
    if (field.type === "number" || field.type === "money") {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n) || n < 0) throw new Refusal(400, "invalid", `${field.label}: use a number, zero or more.`, where);
      kept[field.key] = field.type === "money" ? Math.round(n) : n;
    } else if (field.type === "date") {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Refusal(400, "invalid", `${field.label}: pick a date.`, where);
      kept[field.key] = value;
    } else if (field.type === "choice") {
      if (typeof value !== "string" || !field.options.includes(value)) throw new Refusal(400, "invalid", `${field.label}: pick one from the list.`, where);
      kept[field.key] = value;
    } else if (field.type === "multi_choice") {
      const list = Array.isArray(value) ? value : [value];
      if (list.some((one) => typeof one !== "string" || !field.options.includes(one)))
        throw new Refusal(400, "invalid", `${field.label}: pick from the list.`, where);
      kept[field.key] = [...new Set(list as string[])];
    } else {
      const text = String(value).trim();
      const max = field.type === "long_text" ? 1000 : 160;
      if (text.length > max) throw new Refusal(400, "invalid", `${field.label}: keep it under ${max} characters.`, where);
      kept[field.key] = text;
    }
  }
  return kept;
}

function keyOf(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "field"
  );
}

function checkedInput(input: CustomerFieldInput) {
  const label = input.label.trim();
  if (label.length < 2) throw new Refusal(400, "invalid", "Name the field.", "label");
  const options = [...new Set((input.options ?? []).map((one) => one.trim()).filter(Boolean))];
  if ((input.type === "choice" || input.type === "multi_choice") && options.length < 2)
    throw new Refusal(400, "invalid", "A pick list needs two choices or more.", "options");
  return {
    label,
    section: input.section?.trim() || "More about them",
    options: input.type === "choice" || input.type === "multi_choice" ? options : [],
    kinds: [...new Set(input.kinds ?? [])],
    divisions: [...new Set(input.divisions ?? [])],
    required: Boolean(input.required),
    hidden: Boolean(input.hidden),
    help: input.help?.trim() || null,
  };
}

const textArray = (list: string[]) =>
  list.length ? sql`array[${sql.join(list.map((one) => sql`${one}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

export async function addCustomerField(db: Database, me: Me, input: CustomerFieldInput): Promise<number> {
  allow(me, FIELD_ROLES, "set the customer form");
  const field = checkedInput(input);
  let key = keyOf(field.label);
  const taken = await rows<{ key: string }>(db, sql`select key from customer_question where key like ${`${key}%`}`);
  if (taken.some((one) => one.key === key)) {
    let n = 2;
    while (taken.some((one) => one.key === `${key}_${n}`)) n++;
    key = `${key}_${n}`;
  }
  const [last] = await rows<{ sort: number }>(db, sql`select coalesce(max(sort), 0)::int as sort from customer_question`);
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into customer_question (key, label, type, section, options, kinds, divisions, required, hidden, help, sort, changed_by)
        values (${key}, ${field.label}, ${input.type}, ${field.section}, ${textArray(field.options)}, ${textArray(field.kinds)},
          ${textArray(field.divisions)}, ${field.required}, ${field.hidden}, ${field.help}, ${(last?.sort ?? 0) + 10}, ${me.id})
        returning id::int as id`,
  );
  return made?.id as number;
}

/** Changes a field: its words, choices, whom it's asked of, required or hidden. Its key and kind of
 *  answer stay (the answers already kept are in that shape). */
export async function saveCustomerField(db: Database, me: Me, id: number, input: CustomerFieldInput): Promise<void> {
  allow(me, FIELD_ROLES, "set the customer form");
  const [now] = await rows<{ type: string }>(db, sql`select type from customer_question where id = ${id}`);
  if (!now) throw new Refusal(404, "not_found", "That field isn't there any more.");
  const field = checkedInput({ ...input, type: now.type as CustomerFieldInput["type"] });
  await db.execute(
    sql`update customer_question set label = ${field.label}, section = ${field.section}, options = ${textArray(field.options)},
          kinds = ${textArray(field.kinds)}, divisions = ${textArray(field.divisions)}, required = ${field.required},
          hidden = ${field.hidden}, help = ${field.help}, changed_by = ${me.id}
        where id = ${id}`,
  );
}
