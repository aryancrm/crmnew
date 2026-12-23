// Customer points. 1 point = ₱1. A patient earns (10% by default) of what they actually paid for
// the medicines once the order is delivered and the money is in: never on the delivery fee, never
// on what they paid with points; on a guarantee letter only the agency's money counts. Business
// buyers never earn. Points never expire. A customer's account is their phone number.
//
// What an order has earned is kept (`points_settlement`), so each later receipt, refund or
// correction earns (or takes back) only the difference, once: every entry carries its origin.

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { phoneKey as phoneKeyOf } from "../customers/service";
import { type Database, rows } from "../db/index";
import { allow, allowedTo, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { notify, peopleIn } from "../notify/service";
import { pointsProgram, SETTING_ROLES } from "../settings/service";
import type {
  PointsRequestRow,
  Me,
  PointsAccountDetail,
  PointsAccountRow,
  PointsEntryRow,
  PointsList,
} from "../types";
import { bindAfterEarning } from "./website";

/** Who adds, takes off and opens a customer's points: the Online desk, whose customers earn them
 *  (PLAN 35: no longer the Admin as itself; it acts through the desk's account). The program's rates
 *  stay a company setting. */
export const POINTS_WRITE_ROLES = ["online"] as const;
/** Who reads points (to tell a customer their balance). */
export const POINTS_READ_ROLES = ["online", "admin", "ceo", "management", "finance"] as const;

/** Points for an amount in centavos at a rate in basis points, rounded down. */
export function pointsFor(centavos: number, rateBps: number): number {
  if (!Number.isFinite(centavos) || centavos <= 0 || !Number.isFinite(rateBps) || rateBps <= 0)
    return 0;
  return Math.floor((Math.round(centavos) * Math.round(rateBps)) / 1_000_000);
}

/** One point is one peso. */
export const POINT_CENTAVOS = 100;

const KIND_WORDS: Record<string, string> = {
  earn: "Earned",
  spend: "Used",
  release: "Given back",
  adjust: "Adjusted",
};

export async function lockAccount(tx: Runner, id: number) {
  await tx.execute(sql`select id from points_account where id = ${id} for update`);
}

/** The account of a phone, made the first time it is needed. */
export async function accountFor(
  tx: Runner,
  phoneKey: string,
  customer: { id: number | null; name: string },
): Promise<number> {
  const [found] = await rows<{ id: number }>(
    tx,
    sql`insert into points_account (phone_key, customer_id, name) values (${phoneKey}, ${customer.id}, ${customer.name})
      on conflict (phone_key) do update set customer_id = coalesce(points_account.customer_id, excluded.customer_id)
      returning id::int as id`,
  );
  return found?.id as number;
}

export async function refreshTotals(tx: Runner, accountId: number) {
  await tx.execute(
    sql`update points_account set
        balance = coalesce((select sum(points) from points_entry where account_id = ${accountId}), 0),
        earned = coalesce((select sum(points) from points_entry where account_id = ${accountId} and kind = 'earn'), 0),
        spent = coalesce((select -sum(points) from points_entry where account_id = ${accountId} and kind in ('spend', 'release')), 0)
      where id = ${accountId}`,
  );
}

export async function addEntry(
  tx: Runner,
  entry: {
    accountId: number;
    kind: "earn" | "spend" | "release" | "adjust";
    points: number;
    orderId?: number | null;
    reference?: string | null;
    note?: string | null;
    origin: string;
    by?: number | null;
  },
): Promise<boolean> {
  const made = await rows<{ id: number }>(
    tx,
    sql`insert into points_entry (account_id, kind, points, order_id, reference, note, origin, by_person)
      values (${entry.accountId}, ${entry.kind}, ${entry.points}, ${entry.orderId ?? null}, ${entry.reference ?? null}, ${entry.note ?? null}, ${entry.origin}, ${entry.by ?? null})
      on conflict (origin) do nothing returning id::int as id`,
  );
  if (made.length) await refreshTotals(tx, entry.accountId);
  return made.length > 0;
}

/**
 * Brings an order's points to what its money now earns. Called whenever its delivery, its
 * receipts or its refunds change; does nothing when nothing changed.
 */
export async function settleOrderPoints(tx: Runner, orderId: number): Promise<void> {
  const [order] = await rows<{
    code: string;
    status: string;
    total: number;
    fee: number;
    pointsUsed: number;
    kind: string;
    phoneKey: string | null;
    customerId: number;
    name: string;
    gl: boolean;
  }>(
    tx,
    sql`select o.code, o.status, o.total::float8 as total, o.delivery_fee::float8 as fee, o.points_used::float8 as "pointsUsed", c.kind,
        c.phone_key as "phoneKey", c.id::int as "customerId", c.name, coalesce(l.road = 'gl', false) as gl
      from sales_order o join customer c on c.id = o.customer_id left join lead l on l.id = o.lead_id where o.id = ${orderId}`,
  );
  if (!order || order.status !== "completed") return;
  const program = await pointsProgram(tx);
  const [prior] = await rows<{
    accountId: number;
    rateBps: number;
    credited: number;
    paid: number;
    revision: number;
  }>(
    tx,
    sql`select account_id::int as "accountId", rate_bps as "rateBps", credited, paid, revision from points_settlement where order_id = ${orderId} for update`,
  );
  // Business buyers never earn; an order that earned before is brought back to zero.
  const business = order.kind !== "patient";
  if (!prior && (!program.enabled || business || !order.phoneKey)) return;
  const accountId =
    prior?.accountId ??
    (await accountFor(tx, order.phoneKey as string, { id: order.customerId, name: order.name }));
  await lockAccount(tx, accountId);
  const rateBps = prior?.rateBps ?? program.rateBps;
  if (!prior)
    await tx.execute(
      sql`insert into points_settlement (order_id, account_id, rate_bps) values (${orderId}, ${accountId}, ${rateBps}) on conflict do nothing`,
    );

  const [money] = await rows<{ invoiceTotal: number | null; received: number; refunded: number }>(
    tx,
    sql`select i.total::float8 as "invoiceTotal",
        coalesce((select sum(p.amount) from payment p where p.invoice_id = i.id and p.active and p.method <> 'points'
          and p.payer = ${order.gl ? "agency" : "customer"}), 0)::float8 as received,
        coalesce((select sum(r.amount) from refund r where r.invoice_id = i.id), 0)::float8 as refunded
      from invoice i where i.order_id = ${orderId} and i.status <> 'cancelled'`,
  );
  const fee = order.gl ? 0 : order.fee;
  const goods = Math.max(0, order.total - fee - order.pointsUsed * POINT_CENTAVOS);
  const paid =
    business || !money?.invoiceTotal
      ? 0
      : Math.min(
          goods,
          Math.max(0, Math.min(money.invoiceTotal, money.received - money.refunded) - fee),
        );
  let target = pointsFor(paid, rateBps);
  // Switched off: corrections may take points back, but nothing new is earned.
  if (!program.enabled) target = Math.min(target, prior?.credited ?? 0);
  const credited = prior?.credited ?? 0;
  const delta = target - credited;
  if (!delta) return;
  const revision = (prior?.revision ?? 0) + 1;
  await addEntry(tx, {
    accountId,
    kind: "earn",
    points: delta,
    orderId,
    reference: order.code,
    note:
      delta > 0
        ? order.gl
          ? "Agency money received"
          : "Paid for the medicines"
        : "Money given back",
    origin: `earn:${orderId}:${revision}`,
  });
  await tx.execute(
    sql`update points_settlement set credited = ${target}, paid = ${paid}, revision = ${revision} where order_id = ${orderId}`,
  );
  // A website member's order that earned: their website account now reads these points.
  if (target > 0) await bindAfterEarning(tx, orderId);
}

/** The points a patient uses on their order: taken from their balance now. */
export async function spendOnOrder(
  tx: Runner,
  me: Me,
  orderId: number,
  points: number,
): Promise<void> {
  if (!points) return;
  const [order] = await rows<{
    code: string;
    total: number;
    fee: number;
    phoneKey: string | null;
    customerId: number;
    name: string;
    kind: string;
  }>(
    tx,
    sql`select o.code, o.total::float8 as total, o.delivery_fee::float8 as fee, c.phone_key as "phoneKey", c.id::int as "customerId", c.name, c.kind
      from sales_order o join customer c on c.id = o.customer_id where o.id = ${orderId}`,
  );
  if (!order?.phoneKey || order.kind !== "patient")
    throw new Refusal(400, "invalid", "Only a patient with a phone number uses points.", "points");
  const goods = order.total - order.fee;
  if (points * POINT_CENTAVOS > goods)
    throw new Refusal(
      400,
      "invalid",
      `Points pay for the medicines only: at most ${Math.floor(goods / POINT_CENTAVOS).toLocaleString("en-PH")} points here.`,
      "points",
    );
  const accountId = await accountFor(tx, order.phoneKey, {
    id: order.customerId,
    name: order.name,
  });
  await lockAccount(tx, accountId);
  const [account] = await rows<{ balance: number }>(
    tx,
    sql`select balance from points_account where id = ${accountId}`,
  );
  if ((account?.balance ?? 0) < points)
    throw new Refusal(
      400,
      "invalid",
      `They have ${(account?.balance ?? 0).toLocaleString("en-PH")} points: not enough for ${points.toLocaleString("en-PH")}.`,
      "points",
    );
  await addEntry(tx, {
    accountId,
    kind: "spend",
    points: -points,
    orderId,
    reference: order.code,
    note: "Used on the order",
    origin: `spend:${orderId}`,
    by: me.id,
  });
  await tx.execute(sql`update sales_order set points_used = ${points} where id = ${orderId}`);
}

/** An order cancelled: the points it used go back to the customer, once. */
export async function releaseOrderPoints(tx: Runner, me: Me, orderId: number): Promise<number> {
  const [spent] = await rows<{ accountId: number; points: number; reference: string | null }>(
    tx,
    sql`select account_id::int as "accountId", -points as points, reference from points_entry where origin = ${`spend:${orderId}`}`,
  );
  if (!spent) return 0;
  await lockAccount(tx, spent.accountId);
  const given = await addEntry(tx, {
    accountId: spent.accountId,
    kind: "release",
    points: spent.points,
    orderId,
    reference: spent.reference,
    note: "The order was cancelled",
    origin: `release:${orderId}`,
    by: me.id,
  });
  return given ? spent.points : 0;
}

// ---------------------------------------------------------------- reads and adjustments

const accountColumns = sql`a.id::int as id, a.name, a.phone_key as "phoneKey", a.customer_id::int as "customerId", a.balance, a.earned, a.spent,
  to_char((select max(at) from points_entry e where e.account_id = a.id) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "lastAt"`;

const masked = (key: string) => `${"•".repeat(Math.max(0, key.length - 4))}${key.slice(-4)}`;

export async function pointsList(db: Database, me: Me, query: { q?: string }): Promise<PointsList> {
  allow(me, POINTS_READ_ROLES, "see customers' points");
  const words = (query.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
  const where = words.map((word) => {
    const digits = word.replace(/\D/g, "");
    return digits.length >= 4
      ? sql`a.phone_key like ${`%${digits.slice(-10)}%`}`
      : sql`lower(a.name) like ${`%${word.replace(/[%_\\]/g, "\\$&")}%`}`;
  });
  const [accounts, [totals], program] = await Promise.all([
    rows<PointsAccountRow>(
      db,
      sql`select ${accountColumns} from points_account a ${where.length ? sql`where ${sql.join(where, sql` and `)}` : sql``} order by a.balance desc, a.id desc limit 200`,
    ),
    rows<{ accounts: number; balance: number; earned: number }>(
      db,
      sql`select count(*)::int as accounts, coalesce(sum(balance), 0)::bigint::float8 as balance, coalesce(sum(earned), 0)::bigint::float8 as earned from points_account`,
    ),
    pointsProgram(db),
  ]);
  return {
    program,
    accounts: accounts.map((account) => ({ ...account, phone: masked(account.phoneKey) })),
    totals: totals ?? { accounts: 0, balance: 0, earned: 0 },
    waiting: await pointsRequests(db),
    handLimit: HAND_LIMIT,
    can: {
      adjust: (POINTS_WRITE_ROLES as readonly string[]).includes(me.role),
      program: (SETTING_ROLES as readonly string[]).includes(me.role),
      decide: allowedTo(me, POINTS_DECIDE_ROLES, "decide on points"),
    },
  };
}

export async function pointsAccount(
  db: Database,
  me: Me,
  id: number,
): Promise<PointsAccountDetail> {
  allow(me, POINTS_READ_ROLES, "see a customer's points");
  const [account] = await rows<PointsAccountRow>(
    db,
    sql`select ${accountColumns} from points_account a where a.id = ${id}`,
  );
  if (!account) throw new Refusal(404, "not_found", "No such points account.");
  const entries = await rows<PointsEntryRow>(
    db,
    sql`select e.id::int as id, e.kind, e.points, e.reference, e.note, e.order_id::int as "orderId", p.name as by,
        to_char(e.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at
      from points_entry e left join person p on p.id = e.by_person where e.account_id = ${id} order by e.at desc, e.id desc limit 200`,
  );
  return {
    account: { ...account, phone: masked(account.phoneKey) },
    entries: entries.map((entry) => ({
      ...entry,
      kindLabel: KIND_WORDS[entry.kind] ?? entry.kind,
    })),
    requests: await pointsRequests(db, id),
    can: {
      adjust: (POINTS_WRITE_ROLES as readonly string[]).includes(me.role),
      decide: allowedTo(me, POINTS_DECIDE_ROLES, "decide on points"),
    },
  };
}

/** A customer's points by their phone (for the case and the customer's page). */
export async function pointsByPhone(
  db: Runner,
  phoneKey: string | null,
): Promise<{ accountId: number | null; balance: number }> {
  if (!phoneKey) return { accountId: null, balance: 0 };
  const [found] = await rows<{ id: number; balance: number }>(
    db,
    sql`select id::int as id, balance from points_account where phone_key = ${phoneKey}`,
  );
  return { accountId: found?.id ?? null, balance: found?.balance ?? 0 };
}

/** The team adds or takes off points by hand, with why; a balance never goes below zero. */
export async function adjustPoints(
  db: Database,
  me: Me,
  accountId: number,
  input: { points: number; reason: string },
): Promise<{ waiting: boolean }> {
  allow(me, POINTS_WRITE_ROLES, "adjust a customer's points");
  let waiting = false;
  if (!Number.isInteger(input.points) || input.points === 0)
    throw new Refusal(
      400,
      "invalid",
      "Type how many points to add (or take off, with a minus).",
      "points",
    );
  const reason = input.reason.trim();
  if (!reason) throw new Refusal(400, "invalid", "Say why.", "reason");
  await db.transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const [account] = await rows<{ balance: number }>(
      tx,
      sql`select balance from points_account where id = ${accountId}`,
    );
    if (!account) throw new Refusal(404, "not_found", "No such points account.");
    if (account.balance + input.points < 0)
      throw new Refusal(
        400,
        "invalid",
        `They have ${account.balance.toLocaleString("en-PH")} points: that would go below zero.`,
        "points",
      );
    if (input.points > 0 && (await overHandLimit(tx, me, input.points))) {
      await askForPoints(tx, me, accountId, input.points, reason);
      waiting = true;
      return;
    }
    await addEntry(tx, {
      accountId,
      kind: "adjust",
      points: input.points,
      note: reason,
      origin: `adjust:${randomUUID()}`,
      by: me.id,
    });
  });
  return { waiting };
}

/** Adds points to a customer by their mobile number (Aryan, 19 Nov: "an Add points option: we
 *  type the number of points and they are theirs"): their points account is opened if they have
 *  none (tied to the patient with that number, if there is one). One point is one peso. */
export async function addPointsByPhone(
  db: Database,
  me: Me,
  input: { phone: string; name?: string | null; points: number; reason?: string | null },
): Promise<{ id: number; balance: number; waiting: boolean }> {
  allow(me, POINTS_WRITE_ROLES, "add points");
  const key = phoneKeyOf(input.phone);
  if (!key) throw new Refusal(400, "invalid", "Type their mobile number.", "phone");
  if (!Number.isInteger(input.points) || input.points <= 0 || input.points > 1_000_000)
    throw new Refusal(400, "invalid", "Type how many points to add.", "points");
  const reason = input.reason?.trim();
  if (!reason) throw new Refusal(400, "invalid", "Say why.", "reason");
  const [patient] = await rows<{ id: number; name: string }>(
    db,
    sql`select id::int as id, name from customer where phone_key = ${key} and kind = 'patient' and active order by id limit 1`,
  );
  const name = patient?.name ?? (input.name?.trim() || "Customer");
  return db.transaction(async (tx) => {
    const accountId = await accountFor(tx, key, { id: patient?.id ?? null, name });
    await lockAccount(tx, accountId);
    const waiting = await overHandLimit(tx, me, input.points);
    if (waiting) await askForPoints(tx, me, accountId, input.points, reason);
    else
      await addEntry(tx, {
        accountId,
        kind: "adjust",
        points: input.points,
        note: reason,
        origin: `adjust:${randomUUID()}`,
        by: me.id,
      });
    const [account] = await rows<{ balance: number }>(
      tx,
      sql`select balance from points_account where id = ${accountId}`,
    );
    return { id: accountId, balance: account?.balance ?? 0, waiting };
  });
}

/** What one person adds by hand in a day without the CEO: 5,000 points, ₱5,000 (Aryan, 22 Dec
 *  2026). A larger add, or one that takes their day past it, waits for the CEO's yes: without the
 *  day's count the limit was only a matter of adding 5,000 many times. */
export const HAND_LIMIT = 5_000;
export const POINTS_DECIDE_ROLES = ["ceo"] as const;

async function overHandLimit(tx: Runner, me: Me, points: number): Promise<boolean> {
  if (points > HAND_LIMIT) return true;
  // One person's adds are counted one after another.
  await tx.execute(sql`select id from person where id = ${me.id} for update`);
  const [today] = await rows<{ added: number }>(
    tx,
    sql`select coalesce(sum(points), 0)::int as added from points_entry
      where kind = 'adjust' and points > 0 and by_person = ${me.id} and origin like 'adjust:%'
        and (at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date`,
  );
  return (today?.added ?? 0) + points > HAND_LIMIT;
}

async function askForPoints(tx: Runner, me: Me, accountId: number, points: number, reason: string): Promise<void> {
  const [made] = await rows<{ id: number; name: string }>(
    tx,
    sql`with made as (insert into points_request (account_id, points, reason, asked_by) values (${accountId}, ${points}, ${reason}, ${me.id}) returning id, account_id)
      select made.id::int as id, a.name from made join points_account a on a.id = made.account_id`,
  );
  await notify(tx, {
    to: await peopleIn(tx, [...POINTS_DECIDE_ROLES]),
    kind: "points",
    title: `${points.toLocaleString("en-PH")} points for ${made?.name ?? "a customer"}: your yes is needed`,
    body: `${me.name} asks to add them. Why: ${reason}`,
    link: "/points",
    key: `points-request:${made?.id}`,
  });
}

const requestColumns = sql`r.id::int as id, r.account_id::int as "accountId", a.name, a.phone_key as "phoneKey", r.points, r.reason, r.status,
  p.name as "askedBy", to_char(r.asked_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "askedAt",
  d.name as "decidedBy", r.decided_note as "decidedNote"`;

/** The adds waiting for the CEO (all of them, or one customer's), oldest first. */
async function pointsRequests(db: Runner, accountId?: number): Promise<PointsRequestRow[]> {
  const found = await rows<Omit<PointsRequestRow, "phone"> & { phoneKey: string }>(
    db,
    sql`select ${requestColumns} from points_request r join points_account a on a.id = r.account_id
        join person p on p.id = r.asked_by left join person d on d.id = r.decided_by
      where ${accountId ? sql`r.account_id = ${accountId}` : sql`r.status = 'waiting'`} order by r.asked_at, r.id limit 200`,
  );
  return found.map(({ phoneKey, ...row }) => ({ ...row, phone: masked(phoneKey) }));
}

/** The CEO says yes (the points are added, once) or no (with why) to an add that waited. */
export async function decidePointsRequest(
  db: Database,
  me: Me,
  id: number,
  input: { approve: boolean; note?: string | null },
): Promise<void> {
  allow(me, POINTS_DECIDE_ROLES, "decide on points");
  const note = input.note?.trim() || null;
  if (!input.approve && !note) throw new Refusal(400, "invalid", "Say why not.", "note");
  await db.transaction(async (tx) => {
    const [request] = await rows<{ accountId: number; points: number; reason: string; status: string; askedBy: number; asker: string; name: string }>(
      tx,
      sql`select r.account_id::int as "accountId", r.points, r.reason, r.status, r.asked_by::int as "askedBy", p.name as asker, a.name
        from points_request r join person p on p.id = r.asked_by join points_account a on a.id = r.account_id where r.id = ${id} for update of r`,
    );
    if (!request) throw new Refusal(404, "not_found", "No such request.");
    if (request.status !== "waiting") throw new Refusal(409, "not_now", "That one is already decided.");
    await tx.execute(
      sql`update points_request set status = ${input.approve ? "approved" : "refused"}, decided_by = ${me.id}, decided_at = now(), decided_note = ${note} where id = ${id}`,
    );
    if (input.approve) {
      await lockAccount(tx, request.accountId);
      await addEntry(tx, {
        accountId: request.accountId,
        kind: "adjust",
        points: request.points,
        note: `${request.reason} (asked by ${request.asker}, approved by ${me.name})`,
        // Its own origin: an approved add is not counted in the asker's day.
        origin: `request:${id}`,
        by: request.askedBy,
      });
    }
    await notify(tx, {
      to: [request.askedBy],
      kind: "points",
      title: `${request.points.toLocaleString("en-PH")} points for ${request.name}: ${input.approve ? "approved" : "not approved"}`,
      body: input.approve ? `${me.name} approved them: they are the customer's now.` : `${me.name}: ${note}`,
      link: `/points/${request.accountId}`,
      key: `points-decided:${id}`,
    });
  });
}

/** Opens an account for a customer by their phone (to give them points by hand). */
export async function openAccountFor(
  db: Database,
  me: Me,
  customerId: number,
): Promise<{ id: number }> {
  allow(me, POINTS_WRITE_ROLES, "open a points account");
  const [customer] = await rows<{ phoneKey: string | null; name: string; kind: string }>(
    db,
    sql`select phone_key as "phoneKey", name, kind from customer where id = ${customerId}`,
  );
  if (!customer) throw new Refusal(404, "not_found", "No such customer.");
  if (customer.kind !== "patient") throw new Refusal(409, "not_now", "Only patients earn points.");
  if (!customer.phoneKey)
    throw new Refusal(409, "not_now", "Add their phone number first: their points are kept by it.");
  return { id: await accountFor(db, customer.phoneKey, { id: customerId, name: customer.name }) };
}
