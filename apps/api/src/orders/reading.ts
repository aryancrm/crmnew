// Orders, reading orders: lists, the dashboard, findings, the approval queue. Re-exported by ./service.ts.
import { type Database, rows } from "../db/index";
import { dispatchCounts } from "../dispatch/service";
import { financeCounts, moneyOf } from "../finance/service";
import { buyerLabel, OWN_SHELF } from "../inventory/rules";
import type { Runner } from "../inventory/service";
import { marketingToDo } from "../marketing/service";
import { reliefPrice } from "../online/rules";
import { quotationsToDo } from "../quotations/link";
import type { Me, OrderChecks, OrderDashboard, OrderDetail, OrderFinding, OrderList, OrderRow, OrderStatus, PaperKind } from "../types";
import { approverSql, caseColumns } from "./board";
import { stuckNow } from "./clock";
import { peso } from "./events";
import { NEVER_STUCK, ORDER_MANAGE_ROLES, STATUSES, STATUS_GROUPS, STATUS_LABEL, orderCan } from "./rules";
import { PAGE, inApprovalScopeSql, labelled, list, rowColumns, rowJoins, seen, team } from "./scope-sql";
import { aheadOf } from "./stock-wait";
import { type SQL, sql } from "drizzle-orm";

// ---------------------------------------------------------------- reading

export type OrderFilter = {
  status?: string;
  /** One of the dashboard's tile groups, or "flagged" (on hold and exception). */
  group?: string;
  q?: string;
  medrep?: number;
  from?: string;
  to?: string;
  stuck?: boolean;
  page?: number;
};

export function filterOf(me: Me, filter: OrderFilter): SQL {
  const conditions: SQL[] = [seen(me)];
  if (filter.status && STATUSES.includes(filter.status as OrderStatus))
    conditions.push(sql`o.status = ${filter.status}`);
  const group =
    filter.group === "flagged"
      ? ["on_hold", "exception"]
      : STATUS_GROUPS[filter.group as keyof typeof STATUS_GROUPS];
  if (group) conditions.push(sql`o.status in (${list(group)})`);
  if (filter.stuck) conditions.push(sql`o.status not in (${list(NEVER_STUCK)}) and ${stuckNow()}`);
  if (filter.medrep) conditions.push(sql`o.medrep_id = ${filter.medrep}`);
  if (filter.from)
    conditions.push(sql`(o.created_at at time zone 'Asia/Manila')::date >= ${filter.from}::date`);
  if (filter.to)
    conditions.push(sql`(o.created_at at time zone 'Asia/Manila')::date <= ${filter.to}::date`);
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(
      sql`(lower(o.code) like ${like} or lower(c.name) like ${like} or lower(rep.name) like ${like})`,
    );
  }
  return sql.join(conditions, sql` and `);
}

export async function listOrders(db: Database, me: Me, filter: OrderFilter): Promise<OrderList> {
  const page = Math.max(1, Math.floor(filter.page ?? 1) || 1);
  const where = filterOf(me, filter);
  const [found, counted, medreps] = await Promise.all([
    rows<Omit<OrderRow, "statusLabel">>(
      db,
      sql`${team(me)} select ${rowColumns} from sales_order o ${rowJoins}
        where ${where} order by o.created_at desc, o.id desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    ),
    rows<{ total: number; value: number }>(
      db,
      sql`${team(me)} select count(*)::int as total, coalesce(sum(o.total), 0)::float8 as value
        from sales_order o ${rowJoins} where ${where}`,
    ),
    // The sellers to pick from: whoever sold the orders, the Admin left out (an order he placed while
    // setting things up is no one's sale to filter by; 29 Nov, the review).
    rows<{ id: number; name: string }>(
      db,
      sql`${team(me)} select distinct rep.id::int as id, rep.name from sales_order o ${rowJoins}
        where ${seen(me)} and rep.role <> 'admin' order by rep.name`,
    ),
  ]);
  return {
    rows: found.map(labelled),
    total: counted[0]?.total ?? 0,
    totalValue: counted[0]?.value ?? 0,
    page,
    pageSize: PAGE,
    medreps,
    statuses: STATUSES.map((key) => ({ key, label: STATUS_LABEL[key] })),
    can: orderCan(me),
  };
}

export async function orderDashboard(db: Database, me: Me): Promise<OrderDashboard> {
  const [counts, figures, unchecked, money, dispatch, requests, returnsAsked, samples] = await Promise.all([
    rows<{ status: OrderStatus; n: number }>(
      db,
      sql`${team(me)} select o.status, count(*)::int as n from sales_order o where ${seen(me)} group by o.status`,
    ),
    rows<{ today: number; week: number; stuck: number; minutes: number | null }>(
      db,
      sql`${team(me)} select
          count(*) filter (where (o.created_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date)::int as today,
          count(*) filter (where o.created_at >= now() - interval '7 days')::int as week,
          count(*) filter (where o.status not in (${list(NEVER_STUCK)}) and ${stuckNow()})::int as stuck,
          (percentile_cont(0.5) within group (order by extract(epoch from (o.updated_at - o.submitted_at)) / 60.0)
            filter (where o.status in ('shipped', 'completed') and o.submitted_at is not null))::float8 as minutes
        from sales_order o where ${seen(me)}`,
    ),
    orderCan(me).manage
      ? rows<{ n: number }>(
          db,
          sql`select count(*)::int as n from customer where active and review = 'to_review'`,
        )
      : Promise.resolve([]),
    financeCounts(db, me),
    dispatchCounts(db, me),
    ["inventory", "admin", "ceo"].includes(me.role)
      ? rows<{ n: number }>(
          db,
          sql`select count(*)::int as n from medicine_request where status = 'open'`,
        )
      : Promise.resolve([]),
    // Returns waiting for Management's word: the menu's "Returns to approve", as its page's "Waiting
    // for Management" counts them (29 Nov, R5: Dispatch's "Returns to check" had no count while one
    // waited; Management's link was the same). Read by those who read every return. And the ones
    // whose goods Dispatch has checked, for Management to credit: the menu's "Returns to credit", as
    // the page's "Checked: to credit" (29 Nov, R6: only To decide counted them).
    ORDER_MANAGE_ROLES.includes(me.role) || me.role === "ceo"
      ? rows<{ n: number; checked: number }>(
          db,
          sql`select count(*) filter (where status = 'requested')::int as n, count(*) filter (where status = 'checked')::int as checked from sales_return`,
        )
      : Promise.resolve([]),
    // Sample and gift requests a lead approved, waiting for the stock desk to send them: the menu's
    // "Samples to reps" (6 Dec: an approved request sat on the page with no count beside the link).
    // For a team lead (and Management, who decides when the lead can't): the requests of their own
    // people waiting for their answer, beside "Team samples & gifts" (7 Dec: only a notification said so).
    ["inventory", "admin"].includes(me.role)
      ? rows<{ n: number; waiting: number }>(db, sql`select count(*)::int as n, 0 as waiting from sample_request where status = 'approved'`)
      : me.role === "management" && !me.viewedBy
        ? rows<{ n: number; waiting: number }>(db, sql`select 0 as n, count(*)::int as waiting from sample_request where status = 'submitted'`)
        : ["team_lead", "manager"].includes(me.role) && !me.viewedBy
          ? rows<{ n: number; waiting: number }>(
              db,
              sql`with recursive team as (select id from person where id = ${me.id}
                    union all select q.id from person q join team t on q.reports_to = t.id)
                  select 0 as n, count(*)::int as waiting from sample_request r
                  where r.status = 'submitted' and r.person_id <> ${me.id} and r.person_id in (select id from team)`,
            )
          : Promise.resolve([]),
  ]);
  const of = (...statuses: OrderStatus[]) =>
    counts.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row.n, 0);
  const figure = figures[0];
  return {
    can: orderCan(me),
    attention: {
      awaiting: of("pending_approval"),
      flagged: of("on_hold", "exception"),
      stuck: figure?.stuck ?? 0,
      customers: unchecked[0]?.n ?? 0,
      sentBack: of("draft"),
      // Quotations waiting on our side (docs/PLAN.md 38): the count beside the menu's link.
      quotations: await quotationsToDo(db, me),
      // Marketing activities waiting on this person (their approvals, Finance's queue, their own).
      marketing: await marketingToDo(db, me),
      requests: requests[0]?.n ?? 0,
      samplesToIssue: samples[0]?.n ?? 0,
      samplesToDecide: samples[0]?.waiting ?? 0,
      returnsToApprove: returnsAsked[0]?.n ?? 0,
      returnsToCredit: returnsAsked[0]?.checked ?? 0,
      ...money,
      ...dispatch,
    },
    tiles: {
      today: figure?.today ?? 0,
      week: figure?.week ?? 0,
      pendingPayment: of(...STATUS_GROUPS.pendingPayment),
      readyForDispatch: of(...STATUS_GROUPS.readyForDispatch),
      inTransit: of(...STATUS_GROUPS.inTransit),
      exceptions: of(...STATUS_GROUPS.exceptions),
      processingMinutes: figure?.minutes == null ? null : Math.round(figure.minutes),
    },
    groups: STATUS_GROUPS,
    byStatus: STATUSES.map((key) => ({ key, label: STATUS_LABEL[key], count: of(key) }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count),
    flaggedCounts: {
      onHold: of("on_hold"),
      exception: of("exception"),
      cancelled: of("cancelled"),
    },
  };
}

export type ItemRow = OrderDetail["items"][number] & {
  orderId: number;
  /** The price the customer's own kind pays (a hospital's hospital price), if the list has one. */
  ownPrice: number | null;
  ownKind: string;
};

/** The lines of some orders, with what is sellable now. */
export const itemsOf = (db: Runner, orderIds: number[]) =>
  orderIds.length === 0
    ? Promise.resolve([] as ItemRow[])
    : rows<ItemRow>(
        db,
        sql`select i.id::int as id, i.order_id::int as "orderId", i.medicine_id::int as "medicineId",
            medicine_label(m.name, m.strength) as medicine, m.sku, m.unit, m.pack_size::int as "packSize",
            i.qty::int as qty, i.price_kind as "priceKind", i.list_price::bigint::float8 as "listPrice",
            i.unit_price::float8 as "unitPrice", i.price_reason as reason, i.amount::bigint::float8 as amount, i.relief, m.vat, i.free, m.rx,
            i.offer_id::int as "offerId", i.bundle_id::int as "bundleId", m.cold_chain as cold, m.cold_box as "coldBox",
            -- Free for this order: sellable on the shelf, less what the orders ahead of it (placed
            -- before it, or approved already) are promised and not packed yet: first placed, first served.
            -- Our own shelves only, as Approve counts them (stock-wait.ts): stock at a pharmacy or not for
            -- sale isn't free (19 Dec walk: the order said 43,032 free, the shelf held 21,000); a
            -- pharmacy's report counts that pharmacy's.
            greatest(0, coalesce((select sum(s.qty) from stock s join batch b on b.id = s.batch_id
              where b.medicine_id = i.medicine_id and b.expires_on >= (now() at time zone 'Asia/Manila')::date
                and (case when so.consignment_warehouse_id is null then ${OWN_SHELF} else s.warehouse_id = so.consignment_warehouse_id end)), 0)
              - case when so.status in ('packing', 'shipped', 'completed', 'cancelled', 'draft') then 0 else coalesce((select sum(oi.qty) from order_item oi join sales_order o on o.id = oi.order_id
                  where oi.medicine_id = i.medicine_id and ${aheadOf(sql`i.order_id`)}), 0) end)::int as "inStock",
            (select mp.amount::bigint::float8 from medicine_price mp where mp.medicine_id = i.medicine_id and mp.buyer_type = case when c.kind = 'government' then 'hospital' else c.kind end) as "ownPrice",
            case when c.kind = 'government' then 'hospital' else c.kind end as "ownKind",
            (select oi.unit_price::float8 from order_item oi join sales_order o2 on o2.id = oi.order_id
              where o2.customer_id = so.customer_id and oi.medicine_id = i.medicine_id and not oi.free
                and o2.id < i.order_id and o2.status not in ('draft', 'cancelled')
              order by o2.id desc, oi.id desc limit 1) as "lastPrice"
          from order_item i join medicine m on m.id = i.medicine_id
            join sales_order so on so.id = i.order_id join customer c on c.id = so.customer_id
          where i.order_id in (${sql.join(
            orderIds.map((id) => sql`${id}`),
            sql`, `,
          )})
          order by i.id`,
      ).then((found) =>
        found.map((item) => ({
          ...item,
          priceLabel:
            item.priceKind === "promo"
              ? "Promo"
              : item.priceKind === "offer"
                ? "Offer"
                : buyerLabel(item.priceKind),
        })),
      );

/** The kinds of papers on file for some orders. */
export async function papersOf(db: Runner, orderIds: number[]): Promise<Map<number, PaperKind[]>> {
  if (orderIds.length === 0) return new Map();
  const found = await rows<{ orderId: number; kind: PaperKind }>(
    db,
    sql`select distinct order_id::int as "orderId", kind from order_file
      where active and hold_event_id is null and order_id in (${sql.join(
        orderIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
  );
  const byOrder = new Map<number, PaperKind[]>();
  for (const row of found)
    byOrder.set(row.orderId, [...(byOrder.get(row.orderId) ?? []), row.kind]);
  return byOrder;
}

export type Money = { owed: number; overdue: number; days: number };

/** What the system found on an order: lower prices, short stock, a customer to look at, money
 *  the customer owes. `money` is left out once the order has its own invoice. */
export function findingsOf(
  items: ItemRow[],
  customer: {
    review: string;
    licenceExpired: boolean;
    kind: string;
    terms: string;
    papers: PaperKind[];
    /** An order for one patient through a hospital or a doctor. */
    patientOrder?: boolean;
    /** A plain order that came from a website (13 Dec; no discount, no guarantee letter): the
     *  website took what it sells with (a prescription for a prescription medicine), so nothing
     *  more is asked here. A senior citizen's, PWD's or letter's order keeps its papers. */
    website?: boolean;
    /** The customer bought before (an earlier order, or Zoho's history): not a new customer. */
    returning?: boolean;
    /** An earlier order of theirs under the same PO number. */
    samePo?: string | null;
  },
  money?: { owes: Money | undefined; creditLimit: number | null; total: number },
  /** Points the customer pays part of it with, and the order's total. */
  points?: { used: number; total: number },
): OrderFinding[] {
  const found: OrderFinding[] = [];
  // Points are money the company gives: Management sees every order they pay for, and how much
  // of it (the audit of 22 Dec 2026, H1: an order paid in full with points raised nothing).
  if (points && points.used > 0)
    found.push({
      kind: "price",
      short: points.used * 100 >= points.total ? "Paid in full with points" : "Paid with points",
      decide: `${peso(points.used * 100)} of ${peso(points.total)} is paid with points, the customer pays ${peso(Math.max(0, points.total - points.used * 100))}`,
      text: `Paid with points: ${points.used.toLocaleString("en-PH")} points (${peso(points.used * 100)}) of the ${peso(points.total)} total. The customer pays ${peso(Math.max(0, points.total - points.used * 100))}. Open the customer's points to see who added them and why.`,
    });
  // The same customer's same PO number on an earlier order: placed twice by mistake, or a second
  // delivery of it. Management decides (the audit of 22 Dec 2026, M1).
  if (customer.samePo)
    found.push({
      kind: "customer",
      short: "Same PO twice",
      decide: `the same PO number as ${customer.samePo}`,
      text: `${customer.samePo} is under the same PO number: check it isn't the same order placed twice`,
    });
  // The order form's "Customer remarks" (needed on every order: what the customer asked, anything
  // Management should know) is no finding (29 Nov, R5: every MedRep order read "MedRep's note" on
  // Medicines & price, so none was ever "nothing found"): the cards and the order's page show the
  // remarks as they are. The form has no other note to Management; its answer to a send-back is the
  // order's reply, said on the card ("Sent again: …").
  // Stock is counted per medicine: a paid line and its free line come off the same shelf.
  const wanted = new Map<number, number>();
  for (const item of items) wanted.set(item.medicineId, (wanted.get(item.medicineId) ?? 0) + item.qty);
  const stockSaid = new Set<number>();
  // A patient's order (their own, or for them through a hospital): a prescription is required
  // whenever a patient buys (Aryan, 17 Nov), and Management checks it with the patient's ID.
  if (customer.kind === "patient" || customer.patientOrder) {
    // A website's order of over-the-counter medicines alone carries no prescription (13 Dec).
    if (!customer.papers.includes("prescription") && !(customer.website && !items.some((item) => item.rx)))
      found.push({
        kind: "rx",
        short: "No prescription",
        decide: "a patient's order, no prescription attached",
        text: "A patient buys on it and no prescription is attached: it can't be approved without one",
      });
    // A website's order: the website asks for no ID on a plain order, so none is missing (13 Dec).
    if (!customer.website && !customer.papers.includes("valid_id") && !customer.papers.includes("senior_id"))
      found.push({
        kind: "rx",
        short: "No patient ID",
        decide: "the patient's ID isn't attached",
        text: "The patient's ID isn't attached",
      });
  }
  // The senior citizen's or PWD's price needs their ID on file (the law's condition), on any order.
  if (items.some((item) => item.relief) && !customer.papers.includes("senior_id"))
    found.push({
      kind: "rx",
      short: "No SC/PWD ID",
      decide: "sold at the senior citizen / PWD price, their ID isn't attached",
      text: "Sold at the senior citizen / PWD price (20% off, no VAT) and their senior citizen or PWD ID isn't attached",
    });
  // The same price on an order that is no patient's own (through a hospital or a doctor): shown, so
  // Management checks it is really for that patient (the audit of 22 Dec 2026, M2).
  if (customer.kind !== "patient" && items.some((item) => item.relief))
    found.push({
      kind: "price",
      short: "SC/PWD price, not a patient's account",
      decide: "the senior citizen / PWD price on an order of a customer that isn't a patient",
      text: "Sold at the senior citizen / PWD price (20% off, no VAT), and the customer isn't a patient: check it is for the patient whose ID is on it",
    });
  for (const item of items) {
    // Free goods typed on the order (a sample) are Management's to agree to; an offer's free
    // pieces are the offer's (worked out by the system).
    if (item.free && !item.offerId)
      found.push({
        kind: "price",
        short: "Free goods",
        decide: `${item.medicine} × ${item.qty.toLocaleString("en-PH")} given free`,
        text: `Free: ${item.medicine} × ${item.qty.toLocaleString("en-PH")}${item.reason && item.reason !== "Free" ? ` (${item.reason})` : ""}`,
      });
    // A cold-chain box is priced by Management on each order (Aryan): no list to compare with.
    // A bundle's line is its share of the set's price, set by Finance: no list to compare with (12 Dec).
    const priced = !item.free && !item.coldBox && item.priceKind !== "bundle";
    // A senior citizen's or PWD's line is below the list by law; only lower than that is a finding.
    const floor = item.relief ? reliefPrice(item.listPrice, item.vat) : item.listPrice;
    if (priced && item.unitPrice < floor)
      found.push({
        kind: "price",
        short: `Below ${item.priceLabel.toLowerCase()} price`,
        decide: `${item.medicine} given at ${peso(item.unitPrice)}, ${item.priceLabel.toLowerCase()} price is ${peso(item.listPrice)}`,
        text: `${item.medicine}: given at ${peso(item.unitPrice)}, ${item.priceLabel} price is ${peso(item.listPrice)} (${peso((item.listPrice - item.unitPrice) * item.qty)} less in all)${item.reason ? `. Reason: ${item.reason}` : ""}`,
      });
    // Above the list: not wrong in itself, but Management sees every price that isn't the list's.
    if (priced && !item.relief && item.unitPrice > item.listPrice)
      found.push({
        kind: "price",
        short: `Above ${item.priceLabel.toLowerCase()} price`,
        decide: `${item.medicine} given at ${peso(item.unitPrice)}, ${item.priceLabel.toLowerCase()} price is ${peso(item.listPrice)}`,
        text: `${item.medicine}: given at ${peso(item.unitPrice)}, above the ${item.priceLabel} price of ${peso(item.listPrice)}${item.reason ? `. Reason: ${item.reason}` : ""}`,
      });
    // Priced as another kind of buyer, cheaper than this customer's own (a distributor's price
    // given to a hospital): Management sees it, whatever the reason typed.
    if (
      priced &&
      !item.relief &&
      item.priceKind !== "promo" &&
      // An offer's price was set in Inventory by those who set prices: not a question here.
      item.priceKind !== "offer" &&
      item.priceKind !== item.ownKind &&
      // A website order at the Website list's price: set in Inventory by those who set prices,
      // the price every customer of the website sees (13 Dec).
      item.priceKind !== "website" &&
      item.ownPrice != null &&
      item.unitPrice < item.ownPrice
    )
      found.push({
        kind: "price",
        short: `${item.priceLabel} price to a ${buyerLabel(item.ownKind).toLowerCase()}`,
        decide: `${item.medicine} priced as ${item.priceLabel.toLowerCase()} (${peso(item.unitPrice)}); a ${buyerLabel(item.ownKind).toLowerCase()} pays ${peso(item.ownPrice)}`,
        text: `${item.medicine}: the ${item.priceLabel.toLowerCase()} price (${peso(item.unitPrice)}) given to a ${buyerLabel(item.ownKind).toLowerCase()}, whose price is ${peso(item.ownPrice)} (${peso((item.ownPrice - item.unitPrice) * item.qty)} less in all)`,
      });
    // Priced as another kind of buyer, dearer than this customer's own (a hospital charged the
    // patient price): nothing said it, the price being "at list" of the list picked (23 Nov).
    if (
      priced &&
      !item.relief &&
      item.priceKind !== "promo" &&
      item.priceKind !== "offer" &&
      item.priceKind !== item.ownKind &&
      // A website order at the Website list's price: set in Inventory by those who set prices,
      // the price every customer of the website sees (13 Dec).
      item.priceKind !== "website" &&
      item.ownPrice != null &&
      item.unitPrice > item.ownPrice
    )
      found.push({
        kind: "price",
        short: `${item.priceLabel} price to a ${buyerLabel(item.ownKind).toLowerCase()}`,
        decide: `${item.medicine} priced as ${item.priceLabel.toLowerCase()} (${peso(item.unitPrice)}); a ${buyerLabel(item.ownKind).toLowerCase()} pays ${peso(item.ownPrice)}`,
        text: `${item.medicine}: the ${item.priceLabel.toLowerCase()} price (${peso(item.unitPrice)}) charged to a ${buyerLabel(item.ownKind).toLowerCase()}, whose price is ${peso(item.ownPrice)} (${peso((item.unitPrice - item.ownPrice) * item.qty)} more in all)${item.reason ? `. Reason: ${item.reason}` : ""}`,
      });
    // Priced as another kind of buyer because Inventory has no price for this customer's own kind
    // (a drugstore given the hospital price): nothing to compare with, so Management looks (22 Nov).
    if (
      priced &&
      !item.relief &&
      item.priceKind !== "promo" &&
      item.priceKind !== "offer" &&
      item.priceKind !== item.ownKind &&
      // A website order at the Website list's price: set in Inventory by those who set prices,
      // the price every customer of the website sees (13 Dec).
      item.priceKind !== "website" &&
      item.ownPrice == null
    )
      found.push({
        kind: "price",
        short: `No ${buyerLabel(item.ownKind).toLowerCase()} price set`,
        decide: `${item.medicine} has no ${buyerLabel(item.ownKind).toLowerCase()} price in Inventory; the ${item.priceLabel.toLowerCase()} price (${peso(item.unitPrice)}) was used`,
        text: `${item.medicine}: Inventory has no ${buyerLabel(item.ownKind).toLowerCase()} price, so the ${item.priceLabel.toLowerCase()} price (${peso(item.unitPrice)}) was given. Check it is right, or set the price in Inventory.`,
      });
    const need = wanted.get(item.medicineId) ?? item.qty;
    if (item.inStock < need && !stockSaid.has(item.medicineId)) {
      stockSaid.add(item.medicineId);
      found.push({
        kind: "stock",
        short: "Stock short",
        decide: `${item.medicine}: ${need.toLocaleString("en-PH")} ordered, ${item.inStock.toLocaleString("en-PH")} free (after earlier orders)`,
        text: `${item.medicine}: ${need.toLocaleString("en-PH")} ordered${need !== item.qty ? " (with the free ones)" : ""}, ${item.inStock.toLocaleString("en-PH")} free on the shelf after the orders placed before it`,
      });
    }
  }
  // A cold medicine goes in a styro box, which Management adds and prices (Aryan, 17 Nov).
  const cold = [...new Set(items.filter((item) => item.cold).map((item) => item.medicine))];
  if (cold.length > 0 && !items.some((item) => item.coldBox))
    found.push({
      kind: "stock",
      short: "No cold box",
      decide: `${cold.join(", ")} kept cold: add the styro box and its price`,
      text: `${cold.join(", ")} must be kept cold: no styro box on the order yet. Add the box and what the cold chain costs.`,
    });
  // What it means is "not checked yet" (29 Nov, the full check: a returning patient's order read
  // "New customer", while "New customers" counts a first invoiced order, decision 7): said so;
  // only a customer who never bought before is also called new.
  if (customer.review === "to_review")
    found.push({
      kind: "customer",
      // Says whose check it is (1 Dec, the order walk: "Prescription · ID · Not checked yet" read
      // as if the papers were waiting after they were checked).
      short: "Customer not checked",
      decide: customer.returning
        ? "the customer's details, not checked yet"
        : "a new customer, details not checked yet",
      text: customer.returning
        ? "Not checked yet: Management hasn't checked this customer's details"
        : "New customer: Management hasn't checked its details yet",
    });
  if (customer.licenceExpired)
    found.push({
      kind: "licence",
      short: "Licence expired",
      decide: "the customer's licence has expired",
      text: "The customer's licence has expired",
    });
  if (customer.terms === "advance" && !customer.papers.includes("payment_proof"))
    found.push({
      kind: "papers",
      short: "No payment proof",
      decide: "pays in advance, no proof of payment yet",
      text: "Pays in advance, and no proof of payment is attached yet",
    });
  const owes = money?.owes;
  if (owes && owes.overdue > 0)
    found.push({
      kind: "owes",
      short: `Overdue ${owes.days} ${owes.days === 1 ? "day" : "days"}`,
      decide: `the customer has ${peso(owes.overdue)} overdue (${owes.days} days)`,
      text: `The customer owes ${peso(owes.owed)}, ${peso(owes.overdue)} of it overdue (the oldest by ${owes.days} days)`,
    });
  if (money && money.creditLimit !== null && (owes?.owed ?? 0) + money.total > money.creditLimit) {
    const after = (owes?.owed ?? 0) + money.total;
    found.push({
      kind: "credit",
      short: "Over credit limit",
      decide: `over the credit limit by ${peso(after - money.creditLimit)}`,
      text: `With this order the customer would owe ${peso(after)}, over the ${peso(money.creditLimit)} credit limit`,
    });
  }
  return found;
}

/** The kinds of finding Finance weighs: money, not prices or stock (Management decided those). */
export const MONEY_FINDINGS: OrderFinding["kind"][] = ["owes", "credit", "papers"];

/** Everything the system finds on one order, and the facts the order line decides by. */
export async function findingsOfOrder(db: Runner, orderId: number) {
  const [order] = await rows<{
    customerId: number;
    review: string;
    kind: string;
    terms: string;
    creditLimit: number | null;
    licenceExpired: boolean;
    total: number;
    gl: boolean;
    leadId: number | null;
    patientOrder: boolean;
    website: boolean;
    pointsUsed: number;
  }>(
    db,
    sql`select o.customer_id::int as "customerId", c.review, c.kind, o.payment_terms as terms, c.credit_limit::bigint::float8 as "creditLimit", o.patient_order as "patientOrder", (o.website and o.order_type = 'patient') as website,
        coalesce(c.licence_expires < (now() at time zone 'Asia/Manila')::date, false) as "licenceExpired", o.total::bigint::float8 as total, coalesce(o.points_used, 0)::float8 as "pointsUsed",
        coalesce(l.road = 'gl', false) as gl, o.lead_id::int as "leadId"
      from sales_order o join customer c on c.id = o.customer_id left join lead l on l.id = o.lead_id where o.id = ${orderId}`,
  );
  if (!order) return null;
  const [items, papers, money] = await Promise.all([
    itemsOf(db, [orderId]),
    papersOf(db, [orderId]),
    moneyOf(db, [order.customerId]),
  ]);
  const found = findingsOf(
    items,
    {
      review: order.review,
      licenceExpired: order.licenceExpired,
      kind: order.kind,
      terms: order.terms,
      papers: papers.get(orderId) ?? [],
      patientOrder: order.patientOrder,
      website: order.website,
    },
    { owes: money.get(order.customerId), creditLimit: order.creditLimit, total: order.total },
    { used: order.pointsUsed, total: order.total },
  );
  return { order, found };
}

/** What Management sees on an Online case's order (it approves every one, then Finance checks it). */
export async function caseOrderChecks(db: Runner, orderId: number): Promise<OrderFinding[]> {
  const read = await findingsOfOrder(db, orderId);
  return read ? read.found : [];
}

/**
 * Sends a just-placed order on along the order line. Every order placed by anyone but Management
 * goes to Management, then Finance (Management may switch Finance off on approving). The
 * Admin's own order too (Aryan, 22 Nov: nothing skips Management); its form's switch only says
 * whether Finance checks it. An Online case's order goes Management → Finance → Dispatch like
 * every other (Aryan, 18 Nov).
 */
export async function routeOrder(
  tx: Runner,
  me: Me,
  orderId: number,
  choice?: OrderChecks,
): Promise<"management" | "finance" | "dispatch"> {
  const read = await findingsOfOrder(tx, orderId);
  if (!read) return "management";
  const { order } = read;
  const fromCase = Boolean(order.leadId);
  const manager = ORDER_MANAGE_ROLES.includes(me.role);
  // Who checks an order is Management's call (Aryan, 17 Nov: MedRep → Management → Finance →
  // Dispatch). Anyone else's switch is not read: the API, not only the form, keeps the line.
  const allowed = manager || fromCase ? choice : undefined;
  const [kept] = await rows<{ finance: boolean }>(
    tx,
    sql`select finance_check as finance from sales_order where id = ${orderId}`,
  );
  // Every order goes to Finance after Management, an Online case's too (Aryan, 18 Nov: the Online
  // desk's work goes to Management and to Finance); only Management's own switch can leave it out.
  const financeStep = allowed && !fromCase ? allowed.finance : (kept?.finance ?? true);
  await tx.execute(
    sql`update sales_order set finance_check = ${financeStep} where id = ${orderId}`,
  );
  // Management approves every order that comes in, of every channel and of every placer, the
  // Admin's own too (Aryan, 22 Nov: "nothing skips Management").
  return "management";
}

/** The orders waiting for Management, the longest wait first, each with what the system found. */
export async function approvalQueue(db: Database, me: Me): Promise<OrderRow[]> {
  const waiting = await rows<
    Omit<OrderRow, "statusLabel"> & {
      review: string;
      licenceExpired: boolean;
      kind: string;
      terms: string;
      creditLimit: number | null;
      leadId: number | null;
      gl: boolean;
    }
  >(
    db,
    sql`${team(me)} select ${rowColumns}, c.review, c.kind, o.payment_terms as terms, c.credit_limit::bigint::float8 as "creditLimit",
        coalesce(c.licence_expires < (now() at time zone 'Asia/Manila')::date, false) as "licenceExpired", ${caseColumns}
      from sales_order o ${rowJoins}
      where ${seen(me)} and o.status = 'pending_approval' and ${inApprovalScopeSql(me)}
        and (${approverSql} is null or ${approverSql} = ${me.id} or ${me.role} = 'admin')
      order by o.submitted_at, o.id limit 100`,
  );
  const ids = waiting.map((row) => row.id);
  const [items, papers, money] = await Promise.all([
    itemsOf(db, ids),
    papersOf(db, ids),
    moneyOf(
      db,
      waiting.map((row) => row.customerId),
    ),
  ]);
  return waiting.map(({ review, licenceExpired, kind, terms, creditLimit, leadId, gl, ...row }) => {
    const own = items.filter((item) => item.orderId === row.id);
    const found = findingsOf(
      own,
      {
        review,
        licenceExpired,
        kind,
        terms,
        papers: papers.get(row.id) ?? [],
        patientOrder: row.patientOrder,
        website: row.website && row.orderType === "patient",
        samePo: row.samePo,
      },
      { owes: money.get(row.customerId), creditLimit, total: row.total },
      { used: row.pointsUsed ?? 0, total: row.total },
    );
    return {
      ...labelled(row),
      lines: own
        .map(
          (item) =>
            `${item.medicine} × ${item.qty.toLocaleString("en-PH")}${item.free ? " (free)" : ""}`,
        )
        .join(", "),
      findings: found,
    };
  });
}
