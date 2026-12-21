// The CRM's deals (PLAN 49, step 5, from ovio's deals, deal stages and deal targets): a big sale
// followed through the company's stages to won or lost, with its amount and expected day, and a
// target a month per seller. A seller sees their own deals; a head or lead their team's; Management,
// the CEO and the Admin everyone's. The board reads each stage's first 50 open deals by its index,
// with each stage's count and sum beside them, so it stays quick with many deals.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { customerDetail, team } from "../customers/service";
import type { Deal, DealBoard, Me, Role } from "../types";
import { CRM_ROLES } from "./today";

export const DEAL_ROLES: readonly Role[] = [...CRM_ROLES, "management", "admin", "ceo"];
export const TARGET_ROLES: readonly Role[] = ["team_lead", "manager", "management", "admin"];
const PER_STAGE = 50;
const CLOSED_SHOWN = 20;

/** Whose deals each role sees: a seller their own, a head or lead their team's, the rest everyone's. */
const SCOPE: Partial<Record<Role, "own" | "team">> = { medrep: "own", online: "own", team_lead: "team", manager: "team" };
const scopeOf = (me: Me): "own" | "team" | "all" => SCOPE[me.role] ?? "all";

/** Whose deals this person sees, as a test on a person id column. Needs `team` in front. */
export function owners(me: Me, column: SQL): SQL {
  const scope = scopeOf(me);
  if (scope === "own") return sql`${column} = ${me.id}`;
  if (scope === "team") return sql`${column} in (select id from team)`;
  return sql`true`;
}

const monthOf = (today: string) => `${today.slice(0, 7)}-01`;

const DEAL_COLUMNS = sql`d.id::int as id, d.title, d.customer_id::int as "customerId", c.name as customer,
  d.owner_id::int as "ownerId", p.name as owner, d.amount::float8 as amount,
  to_char(d.expected_on, 'YYYY-MM-DD') as "expectedOn", d.stage_id::int as "stageId", d.status,
  d.lost_reason as "lostReason", d.order_id::int as "orderId", o.code as "orderCode", d.note,
  to_char((d.closed_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as "closedOn",
  to_char((d.updated_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as "updatedOn"`;
const DEAL_FROM = sql`deal d join customer c on c.id = d.customer_id join person p on p.id = d.owner_id
  left join sales_order o on o.id = d.order_id`;

export async function dealBoard(db: Database, me: Me, ownerId?: number): Promise<DealBoard> {
  allow(me, DEAL_ROLES, "open the deals");
  const today = todayManila();
  const month = monthOf(today);
  const only = ownerId ? sql`and d.owner_id = ${ownerId}` : sql``;
  const [stages, open, closed, people] = await Promise.all([
    rows<{ id: number; name: string; chance: number }>(db, sql`select id::int as id, name, chance from deal_stage where active order by position, id`),
    rows<Omit<Deal, "late"> & { total: number; sum: number }>(
      db,
      sql`${team(me)} select * from (
          select ${DEAL_COLUMNS}, count(*) over (partition by d.stage_id)::int as total,
            sum(d.amount) over (partition by d.stage_id)::float8 as sum,
            row_number() over (partition by d.stage_id order by d.expected_on nulls last, d.id) as n
          from ${DEAL_FROM} where d.status = 'open' and ${owners(me, sql`d.owner_id`)} ${only}
        ) x where n <= ${PER_STAGE}`,
    ),
    rows<Omit<Deal, "late">>(
      db,
      sql`${team(me)} select ${DEAL_COLUMNS} from ${DEAL_FROM}
        where d.status <> 'open' and d.closed_at >= ${month}::date and ${owners(me, sql`d.owner_id`)} ${only}
        order by d.closed_at desc limit ${CLOSED_SHOWN}`,
    ),
    // The sellers shown: a seller themself; a lead's team; for Management, whoever has a deal open
    // or closed this month or a target this month.
    rows<{ id: number; name: string; target: number | null; won: number }>(
      db,
      sql`${team(me)}, shown as (
          ${
            scopeOf(me) === "own"
              ? sql`select ${me.id}::bigint as id`
              : scopeOf(me) === "team"
                ? sql`select t.id from team t join person pp on pp.id = t.id where pp.active`
                : sql`select owner_id as id from deal where status = 'open' or closed_at >= ${month}::date
                    union select person_id from deal_target where month = ${month}::date`
          }
        )
        select p.id::int as id, p.name, t.amount::float8 as target,
          coalesce((select sum(d.amount) from deal d where d.owner_id = p.id and d.status = 'won' and d.closed_at >= ${month}::date), 0)::float8 as won
        from (select distinct id from shown) s join person p on p.id = s.id
        left join deal_target t on t.person_id = p.id and t.month = ${month}::date
        order by p.name limit 200`,
    ),
  ]);
  const late = (one: Omit<Deal, "late">): Deal => ({ ...one, late: one.status === "open" && one.expectedOn !== null && one.expectedOn < today });
  const board = stages.map((stage) => {
    const mine = open.filter((one) => one.stageId === stage.id);
    return {
      ...stage,
      count: mine[0]?.total ?? 0,
      amount: mine[0]?.sum ?? 0,
      deals: mine.map(({ total: _t, sum: _s, ...one }) => late(one)),
    };
  });
  const shownPeople = ownerId ? people.filter((one) => one.id === ownerId) : people;
  const targets = shownPeople.filter((one) => one.target !== null);
  return {
    canSetTargets: allowedTo(me, TARGET_ROLES, "set a seller's deal target"),
    stages: board,
    closed: closed.map(late),
    totals: {
      open: board.reduce((sum, stage) => sum + stage.amount, 0),
      weighted: Math.round(board.reduce((sum, stage) => sum + (stage.amount * stage.chance) / 100, 0)),
      wonThisMonth: shownPeople.reduce((sum, one) => sum + one.won, 0),
      target: targets.length ? targets.reduce((sum, one) => sum + (one.target ?? 0), 0) : null,
      month,
    },
    people,
  };
}

/** Whether this person may give a deal to that seller: themself, or someone they see. */
async function canOwn(db: Database, me: Me, ownerId: number): Promise<void> {
  if (ownerId === me.id) return;
  const [ok] = await rows<{ ok: boolean }>(db, sql`${team(me)} select ${owners(me, sql`${ownerId}::bigint`)} as ok`);
  if (!ok?.ok) throw new Refusal(403, "forbidden", "You can give a deal only to yourself or someone on your team.", "ownerId");
}

/** The deal, if this person sees it. */
async function dealOf(db: Database, me: Me, id: number): Promise<{ id: number; customerId: number; status: string }> {
  const [found] = await rows<{ id: number; customerId: number; status: string }>(
    db,
    sql`${team(me)} select d.id::int as id, d.customer_id::int as "customerId", d.status from deal d
      where d.id = ${id} and ${owners(me, sql`d.owner_id`)}`,
  );
  if (!found) throw new Refusal(404, "not_found", "That deal isn't there, or isn't yours.");
  return found;
}

async function stageOk(db: Database, stageId: number): Promise<void> {
  const [found] = await rows<{ id: number }>(db, sql`select id::int as id from deal_stage where id = ${stageId} and active`);
  if (!found) throw new Refusal(400, "invalid", "Pick one of the stages.", "stageId");
}

export type DealInput = {
  customerId: number;
  title: string;
  amount: number;
  expectedOn?: string | null;
  stageId?: number;
  ownerId?: number;
  note?: string | null;
};

export async function addDeal(db: Database, me: Me, input: DealInput): Promise<{ id: number }> {
  allow(me, DEAL_ROLES, "add a deal");
  await customerDetail(db, me, input.customerId);
  const ownerId = input.ownerId ?? me.id;
  await canOwn(db, me, ownerId);
  let stageId = input.stageId;
  if (stageId) await stageOk(db, stageId);
  else {
    const [first] = await rows<{ id: number }>(db, sql`select id::int as id from deal_stage where active order by position, id limit 1`);
    stageId = first?.id;
  }
  if (!stageId) throw new Refusal(400, "invalid", "The Admin has no deal stages set.", "stageId");
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into deal (customer_id, owner_id, title, amount, expected_on, stage_id, note, created_by)
      values (${input.customerId}, ${ownerId}, ${input.title.trim()}, ${input.amount}, ${input.expectedOn ?? null}, ${stageId},
        ${input.note?.trim() || null}, ${me.id}) returning id::int as id`,
  );
  return { id: made?.id as number };
}

export async function changeDeal(db: Database, me: Me, id: number, input: Partial<Omit<DealInput, "customerId">>): Promise<{ ok: true }> {
  allow(me, DEAL_ROLES, "change a deal");
  const deal = await dealOf(db, me, id);
  if (deal.status !== "open") throw new Refusal(409, "closed", "That deal is closed. Open it again to change it.");
  if (input.stageId !== undefined) await stageOk(db, input.stageId);
  if (input.ownerId !== undefined) await canOwn(db, me, input.ownerId);
  const sets: SQL[] = [sql`updated_at = now()`];
  if (input.title !== undefined) sets.push(sql`title = ${input.title.trim()}`);
  if (input.amount !== undefined) sets.push(sql`amount = ${input.amount}`);
  if (input.expectedOn !== undefined) sets.push(sql`expected_on = ${input.expectedOn}`);
  if (input.stageId !== undefined) sets.push(sql`stage_id = ${input.stageId}`);
  if (input.ownerId !== undefined) sets.push(sql`owner_id = ${input.ownerId}`);
  if (input.note !== undefined) sets.push(sql`note = ${input.note?.trim() || null}`);
  await db.execute(sql`update deal set ${sql.join(sets, sql`, `)} where id = ${id}`);
  return { ok: true };
}

export async function closeDeal(
  db: Database,
  me: Me,
  id: number,
  input: { won: boolean; lostReason?: string | null; orderId?: number | null },
): Promise<{ ok: true }> {
  allow(me, DEAL_ROLES, "close a deal");
  const deal = await dealOf(db, me, id);
  if (deal.status !== "open") throw new Refusal(409, "closed", "That deal is already closed.");
  if (!input.won && !input.lostReason?.trim()) throw new Refusal(400, "invalid", "Say why it was lost.", "lostReason");
  if (input.won && input.orderId) {
    const [order] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from sales_order where id = ${input.orderId} and customer_id = ${deal.customerId} and status <> 'draft'`,
    );
    if (!order) throw new Refusal(400, "invalid", "That order isn't this customer's.", "orderId");
  }
  await db.execute(
    sql`update deal set status = ${input.won ? "won" : "lost"}, lost_reason = ${input.won ? null : (input.lostReason?.trim() ?? null)},
      order_id = ${input.won ? (input.orderId ?? null) : null}, closed_at = now(), updated_at = now() where id = ${id}`,
  );
  return { ok: true };
}

export async function reopenDeal(db: Database, me: Me, id: number): Promise<{ ok: true }> {
  allow(me, DEAL_ROLES, "change a deal");
  const deal = await dealOf(db, me, id);
  if (deal.status === "open") return { ok: true };
  await db.execute(sql`update deal set status = 'open', lost_reason = null, closed_at = null, updated_at = now() where id = ${id}`);
  return { ok: true };
}

export async function setDealTarget(db: Database, me: Me, personId: number, amount: number): Promise<{ ok: true }> {
  allow(me, TARGET_ROLES, "set a seller's deal target");
  await canOwn(db, me, personId);
  const month = monthOf(todayManila());
  await db.execute(
    sql`insert into deal_target (person_id, month, amount, set_by) values (${personId}, ${month}::date, ${amount}, ${me.id})
      on conflict (person_id, month) do update set amount = excluded.amount, set_by = excluded.set_by, set_at = now()`,
  );
  return { ok: true };
}
