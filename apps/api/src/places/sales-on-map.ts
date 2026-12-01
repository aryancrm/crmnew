// Sales on the Territory Map (Aryan, 30 Nov: "yes, sales"; PLACES-PLAN.md phase 4): what was sold in
// each place over a period, without VAT, as every sales figure in the CRM counts it (sale_invoice's
// net; cancelled invoices out). A sale stands in its customer's town; a customer with no town picked
// yet is counted apart, never placed by a guess. Each person sees the sales of the customers they see
// anywhere in the CRM (the customer lists' rule). A place's own: its total, invoices, customers, and
// its best customers by name (patients only summed: never named on the map).

import { sql } from "drizzle-orm";
import { seen, team } from "../customers/service";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import type { Me, SalesOnMap, SalesOfPlace } from "../types";
import { chainOf } from "./holders";
import { placeByCode } from "./psgc";

const ROLES = ["ceo", "admin", "management", "team_lead", "manager", "medrep", "online"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The period asked, this month so far when none is. */
function period(from?: string | null, to?: string | null): { from: string; to: string } {
  const today = todayManila();
  if (from && to && DAY.test(from) && DAY.test(to)) {
    if (from > to) throw new Refusal(400, "invalid", "The period starts after it ends.", "from");
    return { from, to };
  }
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export async function salesOnMap(db: Database, me: Me, asked: { from?: string | null; to?: string | null }): Promise<SalesOnMap> {
  allow(me, ROLES, "see the sales on the map");
  const { from, to } = period(asked.from, asked.to);
  const found = await rows<{ town: string | null; net: number; invoices: number; customers: number }>(
    db,
    sql`${team(me)}
      select c.town_code as town, coalesce(sum(v.net), 0)::float8 as net, count(*)::int as invoices, count(distinct c.id)::int as customers
      from sale_invoice v join customer c on c.id = v.customer_id
      where v.status <> 'cancelled' and v.issued_on between ${from}::date and ${to}::date and ${seen(me)}
      group by c.town_code`,
  );
  const placed = found.filter((one) => one.town && placeByCode(one.town));
  const unplaced = found.filter((one) => !one.town || !placeByCode(one.town));
  return {
    from,
    to,
    towns: placed.map((one) => {
      const [town, province, region] = chainOf(one.town as string);
      return { town: town as string, province: province ?? null, region: region ?? null, net: one.net, invoices: one.invoices, customers: one.customers };
    }),
    unplaced: {
      net: unplaced.reduce((sum, one) => sum + one.net, 0),
      invoices: unplaced.reduce((sum, one) => sum + one.invoices, 0),
      customers: unplaced.reduce((sum, one) => sum + one.customers, 0),
    },
    total: found.reduce((sum, one) => sum + one.net, 0),
  };
}

/** One place's sales over the period: its best customers by name (patients summed, never named). */
export async function salesOfPlace(db: Database, me: Me, code: string, asked: { from?: string | null; to?: string | null }): Promise<SalesOfPlace> {
  allow(me, ROLES, "see the sales on the map");
  const place = placeByCode(code);
  if (!place) throw new Refusal(400, "invalid", "That isn't a place on the PSA's list.", "code");
  const { from, to } = period(asked.from, asked.to);
  // The towns inside the place (itself when it is a town).
  // A region's or province's towns by the PSA's chain below (not by the code's digits: the Negros
  // Island Region's towns kept their old region's codes).
  const inside = place.level === "city" || place.level === "municipality" ? sql`c.town_code = ${place.code}` : sql`c.town_code is not null`;
  const found = await rows<{ id: number; name: string; kind: string; town: string; net: number; invoices: number }>(
    db,
    sql`${team(me)}
      select c.id::int as id, c.name, c.kind, c.town_code as town, coalesce(sum(v.net), 0)::float8 as net, count(*)::int as invoices
      from sale_invoice v join customer c on c.id = v.customer_id
      where v.status <> 'cancelled' and v.issued_on between ${from}::date and ${to}::date and ${seen(me)} and ${inside}
      group by c.id, c.name, c.kind, c.town_code`,
  );
  // A province or district: its own towns (the PSGC prefix doesn't say a district's, the chain does).
  const mine = found.filter((one) => chainOf(one.town).includes(place.code));
  const patients = mine.filter((one) => one.kind === "patient");
  const others = mine.filter((one) => one.kind !== "patient").sort((a, b) => b.net - a.net);
  return {
    code: place.code,
    from,
    to,
    net: mine.reduce((sum, one) => sum + one.net, 0),
    invoices: mine.reduce((sum, one) => sum + one.invoices, 0),
    customers: mine.length,
    top: others.slice(0, 8).map(({ town: _town, ...one }) => one),
    patients: { count: patients.length, net: patients.reduce((sum, one) => sum + one.net, 0) },
  };
}

