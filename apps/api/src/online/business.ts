// Where the Online desk's business came from (Aryan, 15 Dec 2026: "how much business came from the
// website, how much from which channel of which Messenger, how much he typed into a lead himself,
// meaning it came by a call, how much from which website"). One page in Online reports.
//
// Every enquiry and every order of the desk is put in one of four ways it came in, and under the
// exact place: the website by its name, the Messenger page by its name, the mailbox, or, for what
// an agent typed in by hand, what they wrote it came by (a call, a walk-in, a referral…).
//   - Enquiries: those that came in the days chosen (the desk's, and those it handed to PAP).
//   - Orders and sales: the orders placed in the days chosen, cancelled ones and drafts left out;
//     sales are the orders' totals, VAT in, as every order list shows them. An order the desk
//     placed with no enquiry behind it is "typed in", as "Order with no enquiry".
// Each agent's row is the enquiries and orders they look after, split by the same four ways, and
// how many of them they typed in themselves.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { LEAD_READ_ROLES, SOURCE_LABEL } from "./rules";
import type { LeadSource, Me } from "../types";

export type BusinessWay = "website" | "messenger" | "email" | "typed";

export const WAY_LABEL: Record<BusinessWay, string> = {
  website: "Website",
  messenger: "Messenger",
  email: "Email",
  typed: "Typed in by the desk",
};

export type BusinessPlace = {
  way: BusinessWay;
  /** The website or the page by its name; for what was typed in, what it came by. */
  place: string;
  enquiries: number;
  /** Of these enquiries, how many became an order (at any time). */
  becameOrders: number;
  orders: number;
  /** Centavos, VAT in. */
  sales: number;
};

export type BusinessPerson = {
  personId: number | null;
  name: string;
  enquiries: number;
  /** Enquiries this person typed in themselves (calls, walk-ins…). */
  typedByThem: number;
  orders: number;
  sales: number;
  /** Sales by the way they came in. */
  byWay: Record<BusinessWay, number>;
};

export type BusinessOrder = {
  orderId: number;
  code: string | null;
  day: string;
  customer: string;
  total: number;
  way: BusinessWay;
  place: string;
  leadId: number | null;
  leadCode: string | null;
  person: string;
  typedBy: string | null;
};

export type OnlineBusiness = {
  from: string;
  to: string;
  totals: { enquiries: number; becameOrders: number; orders: number; sales: number };
  ways: { way: BusinessWay; label: string; enquiries: number; orders: number; sales: number }[];
  places: BusinessPlace[];
  people: BusinessPerson[];
  orders: BusinessOrder[];
};

/** How a case came in, from what the case keeps. */
export function wayOf(lead: {
  source: string | null;
  chatChannel: string | null;
  caseType: string | null;
  siteName: string | null;
  chatName: string | null;
}): { way: BusinessWay; place: string } {
  const source = lead.source ?? "other";
  const label = SOURCE_LABEL[source as LeadSource] ?? source;
  if (lead.siteName || source.startsWith("website") || lead.caseType === "website_order")
    return { way: "website", place: lead.siteName ?? (source.startsWith("website") ? label : "Website") };
  if (lead.chatChannel === "messenger" || ["messenger", "facebook", "instagram"].includes(source))
    return { way: "messenger", place: lead.chatChannel === "messenger" && lead.chatName ? lead.chatName : `${label} (page not recorded)` };
  if (lead.chatChannel === "email") return { way: "email", place: lead.chatName ?? "Email" };
  return { way: "typed", place: label };
}

/** wayOf in SQL, for the reports that group in the database (the report maker, Online cases): `l` the lead, `site`
 *  and `chat` its website and its Messenger page or mailbox. */
const SOURCE_NAME = `(case l.source ${Object.entries(SOURCE_LABEL)
  .map(([key, label]) => `when '${key}' then '${label.replace(/'/g, "''")}'`)
  .join(" ")} else coalesce(l.source, 'Other') end)`;
const IS_WEBSITE = "(site.id is not null or l.source like 'website%' or l.case_type = 'website_order')";
const IS_MESSENGER = "(l.chat_channel = 'messenger' or l.source in ('messenger', 'facebook', 'instagram'))";
export const CAME_IN_SQL = `(case when ${IS_WEBSITE} then 'Website' when ${IS_MESSENGER} then 'Messenger' when l.chat_channel = 'email' then 'Email' else 'Typed in by the desk' end)`;
export const PLACE_SQL = `(case when ${IS_WEBSITE} then coalesce(site.name, case when l.source like 'website%' then ${SOURCE_NAME} else 'Website' end)
  when ${IS_MESSENGER} then coalesce(case when l.chat_channel = 'messenger' then chat.name end, ${SOURCE_NAME} || ' (page not recorded)')
  when l.chat_channel = 'email' then coalesce(chat.name, 'Email') else ${SOURCE_NAME} end)`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function onlineBusiness(db: Database, me: Me, input: { from?: string; to?: string }): Promise<OnlineBusiness> {
  allow(me, LEAD_READ_ROLES, "see where the Online business came from");
  const today = todayManila();
  const from = input.from && DAY.test(input.from) ? input.from : `${today.slice(0, 8)}01`;
  const to = input.to && DAY.test(input.to) ? input.to : today;
  if (from > to) throw new Refusal(400, "invalid", "The first day is after the last.", "from");
  if (addDays(from, 400) < to) throw new Refusal(400, "invalid", "Pick at most a year and a month.", "from");

  // What a case keeps about how it came in; the website and the page by their names.
  const caseColumns = sql`l.source, l.chat_channel as "chatChannel", l.case_type as "caseType",
    site.name as "siteName", case when chat.kind in ('messenger', 'email') then chat.name end as "chatName"`;
  const caseJoins = sql`left join channel_account site on site.id = l.site_account_id
    left join channel_account chat on chat.id = l.chat_account_id`;
  const theDesks = sql`(l.desk = 'online' or l.from_desk)`;

  const [leads, orders] = await Promise.all([
    rows<{
      id: number;
      source: string | null;
      chatChannel: string | null;
      caseType: string | null;
      siteName: string | null;
      chatName: string | null;
      personId: number | null;
      person: string | null;
      typedById: number | null;
      ordered: boolean;
    }>(
      db,
      // Nobody assigned (a website's case): whoever placed its order, as the order counts it.
      sql`select l.id::int as id, ${caseColumns}, ap.id::int as "personId", ap.name as person,
          l.created_by::int as "typedById",
          exists (select 1 from sales_order o where o.lead_id = l.id and o.status not in ('draft', 'cancelled')) as ordered
        from lead l ${caseJoins}
          left join person ap on ap.id = coalesce(l.assigned_to,
            (select o.raised_by from sales_order o where o.lead_id = l.id and o.status not in ('draft', 'cancelled') order by o.id limit 1))
        where ${theDesks} and (l.created_at at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date`,
    ),
    rows<{
      orderId: number;
      code: string | null;
      day: string;
      customer: string;
      total: number;
      website: boolean;
      leadId: number | null;
      leadCode: string | null;
      source: string | null;
      chatChannel: string | null;
      caseType: string | null;
      siteName: string | null;
      chatName: string | null;
      personId: number | null;
      person: string | null;
      typedById: number | null;
      typedBy: string | null;
    }>(
      db,
      sql`select o.id::int as "orderId", o.code, to_char((coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as day,
          c.name as customer, o.total::bigint::float8 as total, coalesce(o.website, false) as website,
          l.id::int as "leadId", l.code as "leadCode", ${caseColumns},
          coalesce(l.assigned_to, o.raised_by)::int as "personId", coalesce(ap.name, rp.name) as person,
          l.created_by::int as "typedById", tp.name as "typedBy"
        from sales_order o join customer c on c.id = o.customer_id
          left join lead l on l.id = o.lead_id ${caseJoins}
          left join person ap on ap.id = l.assigned_to left join person rp on rp.id = o.raised_by
          left join person tp on tp.id = l.created_by
        where o.status not in ('draft', 'cancelled')
          and (coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date between ${from}::date and ${to}::date
          and ((l.id is not null and ${theDesks})
            or (o.lead_id is null and o.channel_id = (select ch.id from channel ch where ch.code = 'ONLINE')))
        order by coalesce(o.submitted_at, o.created_at) desc, o.id desc`,
    ),
  ]);

  const places = new Map<string, BusinessPlace>();
  const placeOf = (way: BusinessWay, place: string) => {
    const key = `${way}\u0000${place}`;
    let one = places.get(key);
    if (!one) {
      one = { way, place, enquiries: 0, becameOrders: 0, orders: 0, sales: 0 };
      places.set(key, one);
    }
    return one;
  };
  const people = new Map<string, BusinessPerson>();
  const personOf = (id: number | null, name: string | null) => {
    const key = String(id ?? "none");
    let one = people.get(key);
    if (!one) {
      one = { personId: id, name: name ?? "Nobody yet", enquiries: 0, typedByThem: 0, orders: 0, sales: 0, byWay: { website: 0, messenger: 0, email: 0, typed: 0 } };
      people.set(key, one);
    }
    return one;
  };

  for (const lead of leads) {
    const { way, place } = wayOf(lead);
    const row = placeOf(way, place);
    row.enquiries += 1;
    if (lead.ordered) row.becameOrders += 1;
    const person = personOf(lead.personId, lead.person);
    person.enquiries += 1;
    if (lead.typedById !== null && lead.typedById === lead.personId) person.typedByThem += 1;
  }
  const listed: BusinessOrder[] = [];
  for (const order of orders) {
    const { way, place } = order.leadId
      ? wayOf(order)
      : order.website
        ? { way: "website" as const, place: "Website" }
        : { way: "typed" as const, place: "Order with no enquiry" };
    const total = Number(order.total);
    const row = placeOf(way, place);
    row.orders += 1;
    row.sales += total;
    const person = personOf(order.personId, order.person);
    person.orders += 1;
    person.sales += total;
    person.byWay[way] += total;
    listed.push({
      orderId: order.orderId,
      code: order.code,
      day: order.day,
      customer: order.customer,
      total,
      way,
      place,
      leadId: order.leadId,
      leadCode: order.leadCode,
      person: order.person ?? "Nobody yet",
      typedBy: order.typedBy,
    });
  }

  const ORDER: BusinessWay[] = ["website", "messenger", "email", "typed"];
  const placeList = [...places.values()].sort(
    (a, b) => ORDER.indexOf(a.way) - ORDER.indexOf(b.way) || b.sales - a.sales || b.enquiries - a.enquiries || a.place.localeCompare(b.place),
  );
  const ways = ORDER.map((way) => {
    const mine = placeList.filter((one) => one.way === way);
    return {
      way,
      label: WAY_LABEL[way],
      enquiries: mine.reduce((sum, one) => sum + one.enquiries, 0),
      orders: mine.reduce((sum, one) => sum + one.orders, 0),
      sales: mine.reduce((sum, one) => sum + one.sales, 0),
    };
  });
  return {
    from,
    to,
    totals: {
      enquiries: leads.length,
      becameOrders: leads.filter((one) => one.ordered).length,
      orders: listed.length,
      sales: listed.reduce((sum, one) => sum + one.total, 0),
    },
    ways,
    places: placeList,
    people: [...people.values()].sort((a, b) => b.sales - a.sales || b.enquiries - a.enquiries || a.name.localeCompare(b.name)),
    orders: listed,
  };
}
