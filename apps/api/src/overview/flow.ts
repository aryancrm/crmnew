// The company's flow, live (Aryan, 8 Dec: "our whole company as one chart in that look, the
// people, the orders, PAP, HR, stock coming in, Messenger and the websites, returns, all in one
// place"): every box of the chart with its figures, each figure opening the list it counts.
//
// Each figure is read from the very function its list reads (the orders' board, the Online desk's
// and PAP's lists, the returns, the refunds, what customers owe, the purchases, the stock, HR's
// overview, the org chart's seats), so a box never says a number its list does not show. A part
// this person may not read is left out (`seen: false`), never guessed.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { owedGlance, refundsOwed } from "../finance/service";
import { allow, Refusal } from "../http";
import { peopleOverview } from "../hr/overview";
import { hrPeople } from "../hr/people";
import { listInventory } from "../inventory/service";
import { todayManila } from "../inventory/rules";
import { deskEnquirySql } from "../online/desk";
import { SOURCE_LABEL } from "../online/rules";
import { leadDesk } from "../online/service";
import { orderBoard } from "../orders/service";
import { orgTree } from "../org/service";
import { purchaseBoard } from "../purchases/board";
import { listReturns } from "../returns/service";
import type { CompanyFlow, FlowLine, FlowNode, FlowPlace, LeadSource, Me, OrgSeat, Role } from "../types";

/** The lead sources of each box on the left of the chart. */
export const FLOW_SOURCES: Record<"chat" | "web" | "other", LeadSource[]> = {
  chat: ["messenger", "facebook", "instagram"],
  web: ["website", "website_2mg", "website_capsandpills"],
  other: ["phone", "email", "walk_in", "referral", "other"],
};

/** A part this person may not read is null; anything else that goes wrong is a real error. */
const part = <T>(read: Promise<T>): Promise<T | null> =>
  read.catch((error: unknown) => {
    if (error instanceof Refusal && (error.status === 403 || error.status === 404)) return null;
    throw error;
  });

const node = (count: number | null, sub: string, lines: FlowLine[], seen = true): FlowNode => ({ count, sub, lines, seen });
const hidden = (): FlowNode => ({ count: null, sub: "Not yours to see", lines: [], seen: false });

export async function companyFlow(db: Database, me: Me): Promise<CompanyFlow> {
  allow(me, ["ceo", "admin"], "see the company's flow");
  const [board, desk, pap, sources, handed, returns, refunds, owed, buying, stock, people, staff, tree] = await Promise.all([
    // All orders, as the CEO's All orders reads them (Management's board, every tab).
    part(orderBoard(db, me, { desk: "management", tab: "all" })),
    part(leadDesk(db, me, { desk: "online", queue: "all" })),
    part(leadDesk(db, me, { desk: "pap", queue: "all" })),
    // The Online desk's enquiries by where they came from: the desk's list with ?source= counts
    // the same (its own rule, deskEnquirySql, with l.source).
    rows<{ source: LeadSource; count: number }>(
      db,
      sql`select l.source, count(*)::int as count from lead l where ${deskEnquirySql("l")} group by 1`,
    ),
    // What went on from the desk: the enquiries handed to PAP, and the ones that became an order.
    rows<{ pap: number; ordered: number }>(
      db,
      sql`select count(*) filter (where l.desk = 'pap')::int as pap,
          count(*) filter (where exists (select 1 from sales_order o where o.id = l.order_id and o.status not in ('draft', 'cancelled')))::int as ordered
        from lead l where ${deskEnquirySql("l")}`,
    ),
    part(listReturns(db, me, {})),
    part(refundsOwed(db, me)),
    part(owedGlance(db, me)),
    part(purchaseBoard(db, me)),
    part(listInventory(db, me)),
    part(peopleOverview(db, me)),
    // HR's people list, whose own counts its links open (8 Dec: the overview's headcount left the
    // CEO out and its list did not, 39 beside 40).
    part(hrPeople(db, me)),
    part(orgTree(db, me)),
  ]);

  const nodes: Record<string, FlowNode> = {};

  // ---- Where the enquiries come from, and the desks that take them ----
  const bySource = new Map(sources.map((one) => [one.source, one.count]));
  for (const [key, list] of Object.entries(FLOW_SOURCES)) {
    const lines = list.map((source) => ({
      label: SOURCE_LABEL[source],
      count: bySource.get(source) ?? 0,
      to: `/leads?queue=all&source=${source}`,
    }));
    const n = lines.reduce((sum, one) => sum + one.count, 0);
    nodes[key] = desk
      ? node(n, n === 1 ? "enquiry in all" : "enquiries in all", lines)
      : hidden();
  }

  // Every seat of a kind on the org chart: how many, how many someone sits in, how many are empty.
  const seats = tree ? tree.units.flatMap((unit) => unit.seats) : [];
  // `short`: a desk's box says only its seats and the empty ones (the people boxes say all three).
  const seatLines = (job: Role, short = false): FlowLine[] => {
    const of = seats.filter((seat) => seat.module === job);
    const base = `/people?tab=seats&job=${job}`;
    if (!tree) return [];
    const empty: FlowLine = { label: short ? "Empty seats" : "Empty", count: of.filter((seat) => !seat.holder).length, to: `${base}&only=empty`, tone: "warn" };
    return short
      ? [{ label: "Seats here", count: of.length, to: base }, empty]
      : [
          { label: "Seats", count: of.length, to: base },
          { label: "Someone sits there", count: of.filter((seat) => seat.holder).length, to: `${base}&only=filled` },
          empty,
        ];
  };

  if (desk) {
    const c = desk.counts;
    nodes.desk = node(c.active, c.active === 1 ? "enquiry being worked" : "enquiries being worked", [
      { label: "Being worked", count: c.active, to: "/leads?queue=active" },
      { label: "Waiting for the desk's word", count: c.attention, to: "/leads?queue=attention", tone: "warn" },
      { label: "To deliver", count: c.deliver, to: "/leads?queue=deliver" },
      { label: "Payment to come", count: c.payment, to: "/leads?queue=payment" },
      { label: "Completed", count: c.done, to: "/leads?queue=done", tone: "good" },
      { label: "Lost", count: c.lost, to: "/leads?queue=lost", tone: "bad" },
      { label: "Every enquiry", count: c.all, to: "/leads?queue=all" },
      ...seatLines("online", true),
    ]);
  } else nodes.desk = hidden();

  if (pap) {
    const c = pap.counts;
    nodes.pap = node(c.active, c.active === 1 ? "guarantee-letter case open" : "guarantee-letter cases open", [
      { label: "Open cases", count: c.active, to: "/pap?queue=active" },
      { label: "Waiting for PAP's word", count: c.attention, to: "/pap?queue=attention", tone: "warn" },
      { label: "To deliver", count: c.deliver, to: "/pap?queue=deliver" },
      { label: "Payment to come", count: c.payment, to: "/pap?queue=payment" },
      { label: "Completed", count: c.done, to: "/pap?queue=done", tone: "good" },
      { label: "Every case", count: c.all, to: "/pap?queue=all" },
    ]);
  } else nodes.pap = hidden();

  // ---- The people: the CEO, the heads, the team leads, the sellers; HR fills the seats ----
  nodes.ceo = node(null, "sets targets, approves money", [
    { label: "Company tree", count: null, to: "/company/sales" },
    { label: "Target sheet", count: null, to: "/key-reports/target-sheet" },
    { label: "Who approves what", count: null, to: "/approvers" },
  ]);
  nodes.seats = tree
    ? node(seats.filter((seat) => seat.holder).length, "seats someone sits in", [
        { label: "Every seat", count: seats.length, to: "/people?tab=seats" },
        { label: "Someone sits there", count: seats.filter((seat) => seat.holder).length, to: "/people?tab=seats&only=filled" },
        { label: "Empty", count: seats.filter((seat) => !seat.holder).length, to: "/people?tab=seats&only=empty", tone: "warn" },
      ])
    : hidden();
  nodes.hr =
    people && staff
      ? node(staff.counts.active, staff.counts.active === 1 ? "person working" : "people working", [
          { label: "Working now", count: staff.counts.active, to: "/hr/people" },
          { label: "Joining soon", count: staff.counts.joining, to: "/hr/people?stage=joining", tone: "good" },
          { label: "Have left", count: staff.counts.left, to: "/hr/people?stage=left" },
          { label: "Details missing", count: staff.counts.missing, to: "/hr/people?stage=missing", tone: "warn" },
          { label: "In today", count: people.today.in, to: "/hr/attendance" },
          { label: "On leave today", count: people.today.onLeave, to: "/hr/attendance" },
          { label: "Vacant seats", count: people.vacant, to: "/vacant-seats", tone: "warn" },
          ...seatLines("hr", true),
        ])
      : hidden();

  // ---- The order line: placed → Management → Finance → Dispatch → delivered ----
  if (board) {
    const by = board.byStatus;
    const n = (status: keyof typeof by) => by[status] ?? 0;
    const c = board.counts;
    nodes.placed = node(c.all ?? 0, c.all === 1 ? "order in all" : "orders in all", [
      { label: "Open right now", count: c.open ?? 0, to: "/orders?stage=open" },
      { label: "Sent back to the seller", count: c.sent ?? 0, to: "/orders?tab=sent", tone: "warn" },
      { label: "Every order", count: c.all ?? 0, to: "/orders?tab=all" },
    ]);
    nodes.mgmt = node(n("pending_approval"), "waiting for approval", [
      { label: "Waiting for approval", count: n("pending_approval"), to: "/orders?status=pending_approval" },
      ...seatLines("management", true),
    ]);
    nodes.finance = node(n("finance_check") + n("ready_for_invoice"), "at Finance", [
      { label: "Payment to check", count: n("finance_check"), to: "/orders?status=finance_check" },
      { label: "Credit to check, invoice to make", count: n("ready_for_invoice"), to: "/orders?status=ready_for_invoice" },
      ...seatLines("finance", true),
    ]);
    nodes.pack = node(n("ready_for_dispatch"), "to pack", [
      { label: "To pack", count: n("ready_for_dispatch"), to: "/orders?status=ready_for_dispatch" },
      ...seatLines("dispatch", true),
    ]);
    nodes.packed = node(n("packing"), "packed, to ship", [
      { label: "Packed, to ship", count: n("packing"), to: "/orders?status=packing" },
    ]);
    nodes.road = node(n("shipped"), "on the way", [{ label: "On the way", count: n("shipped"), to: "/orders?status=shipped" }]);
    nodes.delivered = node(n("completed"), "delivered", [
      { label: "Delivered", count: n("completed"), to: "/orders?status=completed", tone: "good" },
    ]);
    nodes.stopped = node((c.hold ?? 0) + (c.sent ?? 0), "held or sent back", [
      { label: "On hold", count: c.hold ?? 0, to: "/orders?tab=hold", tone: "warn" },
      { label: "Sent back to the seller", count: c.sent ?? 0, to: "/orders?tab=sent", tone: "warn" },
      { label: "Stuck over 2 days", count: c.stuck ?? 0, to: "/orders?tab=stuck", tone: "bad" },
      { label: "Cancelled", count: c.cancelled ?? 0, to: "/orders?tab=cancelled" },
    ]);
  } else for (const key of ["placed", "mgmt", "finance", "pack", "packed", "road", "delivered", "stopped"]) nodes[key] = hidden();

  // ---- The money, the returns, the stock ----
  nodes.money = owed
    ? node(owed.totals.owed, "customers owe us", [
        { label: "Owed to us", count: owed.totals.owed, to: "/finance/collect", money: true },
        { label: "Past due", count: owed.totals.overdue, to: "/finance/collect?tab=late", money: true, tone: "bad" },
        { label: "Customers who owe", count: owed.totals.customers, to: "/finance/collect?view=customer" },
        ...(refunds ? [{ label: "Refunds to give back", count: refunds.owed.length, to: "/returns?status=refunds", tone: "warn" as const }] : []),
      ])
    : hidden();
  // The money box's figure is pesos (in centavos), not a count.
  if (nodes.money.seen) nodes.money.money = true;

  if (returns) {
    const of = (status: string) => returns.rows.filter((row) => row.status === status).length;
    const open = of("requested") + of("approved") + of("checked");
    nodes.returns = node(open, open === 1 ? "return on its way back" : "returns on their way back", [
      { label: "Waiting for Management", count: of("requested"), to: "/returns?status=requested", tone: "warn" },
      { label: "Goods to check", count: of("approved"), to: "/returns?status=approved" },
      { label: "Checked: to credit", count: of("checked"), to: "/returns?status=checked" },
      ...(refunds ? [{ label: "Money to give back", count: refunds.owed.length, to: "/returns?status=refunds", tone: "warn" as const }] : []),
    ]);
  } else nodes.returns = hidden();

  nodes.buying = buying
    ? node(
        buying.toReceive.orders,
        // Late is said beside, as the Purchases board says it: no list opens only the late ones.
        `${buying.toReceive.orders === 1 ? "purchase order to receive" : "purchase orders to receive"}${buying.toReceive.late ? ` · ${buying.toReceive.late} late` : ""}`,
        [
          {
            label: "To receive",
            count: buying.toReceive.orders,
            to: buying.toReceive.old > 0 && buying.toReceive.old === buying.toReceive.orders ? "/purchases/old?view=ordered" : "/purchases/orders?stage=to_receive",
          },
          { label: "Received, to bill", count: buying.toBill.orders, to: "/purchases/orders?stage=to_bill" },
          { label: "Bills open", count: buying.bills.open, to: "/purchases/bills?view=open" },
        ],
      )
    : hidden();

  nodes.stock = stock
    ? node(stock.summary.medicines, stock.summary.medicines === 1 ? "medicine we keep" : "medicines we keep", [
        { label: "Medicines we keep", count: stock.summary.medicines, to: "/inventory" },
        { label: "Out of stock", count: stock.summary.out, to: "/inventory?show=out", tone: "bad" },
        { label: "Running low", count: stock.summary.low, to: "/inventory?show=low", tone: "warn" },
        { label: "Expiring in 90 days", count: stock.summary.expiring, to: "/inventory?show=expiring", tone: "warn" },
        ...seatLines("inventory", true),
      ])
    : hidden();

  // ---- Every place of the company tree, by its name (Aryan, 8 Dec: "RX Business, not Javed, and
  // the MedReps behind it; not one thing of the company missed"): each business, line, team and
  // department with its seats, read from the tree itself, so a new team shows by itself.
  const places: FlowPlace[] = [];
  if (tree) {
    const company = tree.units.find((unit) => unit.kind === "company");
    const kids = new Map<number, typeof tree.units>();
    for (const unit of tree.units) if (unit.parentId !== null) kids.set(unit.parentId, [...(kids.get(unit.parentId) ?? []), unit]);
    for (const list of kids.values()) list.sort((a, b) => a.sort - b.sort || a.id - b.id);
    const under = (unit: (typeof tree.units)[number]): OrgSeat[] => [...unit.seats, ...(kids.get(unit.id) ?? []).flatMap(under)];
    const walk = (unit: (typeof tree.units)[number], top: number, depth: number) => {
      const all = under(unit);
      const base = `/people?tab=seats&in=${unit.id}`;
      const of = (job: Role) => all.filter((seat) => seat.module === job).length;
      const sitting = all.filter((seat) => seat.holder).length;
      const jobLine = (job: Role, label: string): FlowLine[] => (of(job) ? [{ label, count: of(job), to: `${base}&job=${job}` }] : []);
      places.push({
        id: unit.id,
        name: unit.name,
        kind: unit.kind,
        channel: unit.channel?.code ?? null,
        parentId: depth === 0 ? null : (unit.parentId as number),
        top,
        depth,
        jobs: [...new Set(all.map((seat) => seat.module))],
        seen: true,
        count: sitting,
        sub: `${sitting} of ${all.length} seats filled`,
        lines: [
          { label: "Seats", count: all.length, to: base },
          { label: "Someone sits there", count: sitting, to: `${base}&only=filled` },
          { label: "Empty", count: all.length - sitting, to: `${base}&only=empty`, tone: "warn" },
          ...jobLine("manager", "Head seats"),
          ...jobLine("team_lead", "Team lead seats"),
          ...jobLine("medrep", "MedRep seats"),
          ...jobLine("online", "Online desk seats"),
        ],
      });
      for (const kid of kids.get(unit.id) ?? []) walk(kid, top, depth + 1);
    };
    for (const unit of company ? (kids.get(company.id) ?? []) : []) walk(unit, unit.id, 0);
  }

  return {
    today: todayManila(),
    places,
    at: new Date().toISOString(),
    nodes,
    // What each line of the chart carries, said on the line.
    edges: {
      deskToPap: handed[0]?.pap ?? 0,
      deskToOrders: handed[0]?.ordered ?? 0,
    },
  };
}
