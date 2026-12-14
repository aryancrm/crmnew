// The CRM's clean-up (PLAN 49, step 4, from ovio's duplicates, transfer and bulk): the customer list
// kept clean. Customers that look like one (the same phone, or the same name, Customer Type and
// town) are shown side by side; a head, Management or the Admin merges them: everything of the
// others moves to the one kept, and the others are switched off and point at it (nothing is
// deleted). Customers are handed to another seller's HQ in bulk, each move written down.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, Refusal } from "../http";
import { seen, team } from "../customers/service";
import type { CleanUp, Me, Role } from "../types";
import { CRM_ROLES } from "./today";

/** Who merges customers and hands them to another HQ: the heads and leads for their team's,
 *  Management and the Admin for everyone's. */
export const MERGE_ROLES: readonly Role[] = ["manager", "management", "admin"];
export const HAND_ROLES: readonly Role[] = ["team_lead", "manager", "management", "admin"];
const GROUPS = 30;
/** At most this many customers merged into one, or handed over, in one press. */
export const MERGE_MAX = 5;
export const HAND_MAX = 200;

/** A name as two of the same are compared: no title, no punctuation, no capitals. */
const nameKey = sql`regexp_replace(lower(regexp_replace(c.name, '^(dr|dra|mr|ms|mrs)\\.?\\s+', '', 'i')), '[^a-z0-9]', '', 'g')`;

export async function cleanUp(db: Database, me: Me): Promise<CleanUp> {
  allow(me, [...CRM_ROLES, "management", "admin"], "see the customers that look like one");
  // Each customer's two keys (its phone; its name, type and town); a key shared by two or more is a group.
  const found = await rows<{ key: string; why: "phone" | "name"; customers: CleanUp["groups"][number]["customers"] }>(
    db,
    sql`${team(me)}, mine as (
        select c.id, c.name, c.kind, c.city, c.phone, c.phone_key, c.created_at, ${nameKey} as name_key
        from customer c where c.active and c.merged_into is null and ${seen(me)}
      ), keyed as (
        select id, 'phone:' || phone_key as key, 'phone' as why from mine where phone_key is not null and length(phone_key) >= 7
        union all
        select id, 'name:' || kind || ':' || name_key || ':' || lower(coalesce(city, '')), 'name' from mine where length(name_key) >= 4
      ), shared as (
        select key, min(why) as why from keyed group by key having count(*) > 1 order by key limit ${GROUPS}
      )
      select s.key, s.why,
        json_agg(json_build_object(
          'id', m.id::int, 'name', m.name, 'kind', m.kind, 'city', m.city, 'phone', m.phone,
          'addedOn', to_char((m.created_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD'),
          'orders', (select count(*)::int from sales_order o where o.customer_id = m.id and o.status <> 'draft')
        ) order by m.created_at) as customers
      from shared s join keyed k on k.key = s.key join mine m on m.id = k.id
      group by s.key, s.why order by s.key`,
  );
  return {
    canMerge: allowedTo(me, MERGE_ROLES, "merge customers"),
    canHand: allowedTo(me, HAND_ROLES, "hand customers to another HQ"),
    groups: found.map((one) => ({ key: one.key, why: one.why, customers: one.customers })),
  };
}

/** The tables and columns that point at a customer, read from the database itself, so a table
 *  added later is moved too. */
async function customerColumns(db: Database | Parameters<Parameters<Database["transaction"]>[0]>[0]) {
  return rows<{ table: string; column: string }>(
    db,
    sql`select kcu.table_name as "table", kcu.column_name as "column"
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.constraint_type = 'FOREIGN KEY' and ccu.table_name = 'customer' and ccu.column_name = 'id'
        and tc.table_schema = current_schema()
        and not (kcu.table_name = 'customer' and kcu.column_name = 'merged_into')`,
  );
}

/** Whether this person sees each of these customers (and they are still on). */
async function seesAll(db: Database, me: Me, ids: number[]): Promise<{ id: number; kind: string; area: number | null }[]> {
  const found = await rows<{ id: number; kind: string; area: number | null }>(
    db,
    sql`${team(me)} select c.id::int as id, c.kind, c.area_id::int as area from customer c
      where c.id in ${sql.raw(`(${ids.map((one) => Number(one)).join(",")})`)} and c.active and c.merged_into is null and ${seen(me)}`,
  );
  if (found.length !== new Set(ids).size) throw new Refusal(404, "not_found", "One of those customers isn't yours to change, or was already merged.");
  return found;
}

export async function mergeCustomers(db: Database, me: Me, keepId: number, others: number[]): Promise<{ moved: number }> {
  allow(me, MERGE_ROLES, "merge customers");
  const merge = [...new Set(others)].filter((one) => one !== keepId);
  if (merge.length === 0) throw new Refusal(400, "invalid", "Pick the customers to merge into the one kept.", "others");
  if (merge.length > MERGE_MAX) throw new Refusal(400, "invalid", `Merge at most ${MERGE_MAX} at a time.`, "others");
  const all = await seesAll(db, me, [keepId, ...merge]);
  const kept = all.find((one) => one.id === keepId);
  if (all.some((one) => one.kind !== kept?.kind)) throw new Refusal(400, "invalid", "Only customers of the same Customer Type are merged.", "others");

  return db.transaction(async (tx) => {
    const columns = await customerColumns(tx);
    let moved = 0;
    for (const dup of merge) {
      for (const { table, column } of columns) {
        // Each table in its own savepoint: a row the kept customer already has (one per customer)
        // stays on the merged one, as its history, rather than stopping the merge.
        await tx.execute(sql`savepoint merge_step`);
        try {
          const done = await rows<{ n: number }>(
            tx,
            sql`with changed as (update ${sql.identifier(table)} set ${sql.identifier(column)} = ${keepId}
                where ${sql.identifier(column)} = ${dup} returning 1) select count(*)::int as n from changed`,
          );
          moved += done[0]?.n ?? 0;
          await tx.execute(sql`release savepoint merge_step`);
        } catch {
          await tx.execute(sql`rollback to savepoint merge_step`);
        }
      }
      await tx.execute(sql`update customer set active = false, merged_into = ${keepId} where id = ${dup}`);
      await tx.execute(
        sql`insert into customer_move (customer_id, from_area, to_area, why, by_person)
          select ${dup}, area_id, ${kept?.area ?? null}, 'merge', ${me.id} from customer where id = ${dup}`,
      );
    }
    return { moved };
  });
}

export async function handCustomers(db: Database, me: Me, ids: number[], areaId: number): Promise<{ handed: number }> {
  allow(me, HAND_ROLES, "hand customers to another HQ");
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Refusal(400, "invalid", "Pick the customers to hand over.", "ids");
  if (unique.length > HAND_MAX) throw new Refusal(400, "invalid", `Hand over at most ${HAND_MAX} at a time.`, "ids");
  const [area] = await rows<{ id: number }>(db, sql`select id::int as id from area where id = ${areaId}`);
  if (!area) throw new Refusal(400, "invalid", "Pick the HQ to hand them to.", "areaId");
  const all = await seesAll(db, me, unique);
  const moving = all.filter((one) => one.area !== areaId);
  if (moving.length === 0) return { handed: 0 };
  return db.transaction(async (tx) => {
    const list = sql.raw(`(${moving.map((one) => one.id).join(",")})`);
    await tx.execute(
      sql`insert into customer_move (customer_id, from_area, to_area, why, by_person)
        select id, area_id, ${areaId}, 'hand', ${me.id} from customer where id in ${list}`,
    );
    await tx.execute(sql`update customer set area_id = ${areaId} where id in ${list}`);
    return { handed: moving.length };
  });
}
