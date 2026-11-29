// An Online desk HQ on Headquarters (Aryan, 28 Nov: "Javed has two teams: one goes to the hospitals,
// the other sits in the office at the computer and processes the orders from Facebook Messenger and
// the website. MD Telesales' Mary Jane and Rachelle do the Online desk's work: no doctor dispense, no
// doctor referral"). Pressing such an HQ shows the month's cases its person took (enquiries and
// website orders), each counted for whoever worked the HQ on the day it came in, as an HQ's sales
// are; where they came from; how many became orders, are still open or were lost; what waits for a
// reply now; and the latest cases, an ordered one opening its order. An enquiry its person handed to
// PAP is still its case, and a case typed by hand left at New waits for a reply too (Aryan, 29 Nov:
// one rule for the desk, online/desk.ts).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { todayManila } from "../inventory/rules";
import { deskAgentSql, deskEnquirySql, waitsForAnswerSql } from "../online/desk";
import { SOURCE_LABEL } from "../online/rules";
import { inForce } from "../org/service";
import type { HqOnline, LeadSource, Me, OrderStatus } from "../types";
import { seatsInView } from "./headquarters";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function hqOnline(db: Database, me: Me, seatId: number, asked: { month?: string | null }): Promise<HqOnline> {
  const seatIds = await seatsInView(db, me);
  if (!seatIds.includes(seatId)) throw new Refusal(404, "not_found", "That HQ isn't in your team.");
  const today = todayManila();
  const month = asked.month && MONTH.test(asked.month) && asked.month <= today.slice(0, 7) ? asked.month : today.slice(0, 7);
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  const day = today < last ? today : last;
  const came = sql`(l.first_contact_at at time zone 'Asia/Manila')::date`;
  const [cases, waiting] = await Promise.all([
    rows<{
      id: number;
      name: string;
      source: LeadSource;
      websiteOrder: boolean;
      on: string;
      lost: boolean;
      orderId: number | null;
      orderCode: string | null;
      orderStatus: OrderStatus | null;
      value: number | null;
    }>(
      db,
      sql`select l.id::int as id, l.name, l.source, l.case_type = 'website_order' as "websiteOrder", to_char(${came}, 'YYYY-MM-DD') as on,
          l.state = 'lost' as lost, o.id::int as "orderId", o.code as "orderCode", o.status as "orderStatus", o.total::float8 as value
        from lead l
          join seat_holder h on h.person_id = ${deskAgentSql("l")} and h.seat_id = ${seatId} and h.kind = 'holder'
            and h.starts_on <= ${came} and (h.ends_on is null or h.ends_on >= ${came})
          left join sales_order o on o.id = l.order_id
        where ${deskEnquirySql("l")} and ${came} between ${first}::date and ${day}::date
        order by l.first_contact_at desc, l.id desc`,
    ),
    rows<{ n: number }>(
      db,
      sql`select count(*)::int as n from lead l
        join seat_holder h on h.person_id = l.assigned_to and h.seat_id = ${seatId} and h.kind = 'holder' and ${inForce("h", today)}
        where l.desk = 'online' and ${waitsForAnswerSql("l")}`,
    ),
  ]);
  // Where a case stands: lost; an order (not cancelled) made from it; else still open.
  const standsOf = (one: (typeof cases)[number]): "open" | "ordered" | "lost" =>
    one.lost ? "lost" : one.orderId !== null && one.orderStatus !== "cancelled" && one.orderStatus !== "draft" ? "ordered" : "open";
  const sources = new Map<LeadSource, { cases: number; ordered: number }>();
  const tally = { ordered: 0, open: 0, lost: 0 };
  for (const one of cases) {
    const stands = standsOf(one);
    tally[stands] += 1;
    const source = sources.get(one.source) ?? { cases: 0, ordered: 0 };
    source.cases += 1;
    if (stands === "ordered") source.ordered += 1;
    sources.set(one.source, source);
  }
  return {
    seatId,
    month,
    day,
    cases: cases.length,
    ...tally,
    waiting: waiting[0]?.n ?? 0,
    sources: [...sources]
      .map(([source, figures]) => ({ source, label: SOURCE_LABEL[source] ?? source, ...figures }))
      .sort((a, b) => b.cases - a.cases || a.label.localeCompare(b.label)),
    latest: cases.slice(0, 50).map((one) => ({
      id: one.id,
      name: one.name,
      source: one.source,
      label: SOURCE_LABEL[one.source] ?? one.source,
      websiteOrder: one.websiteOrder,
      on: one.on,
      stands: standsOf(one),
      orderId: one.orderId,
      orderCode: one.orderCode,
      orderStatus: one.orderStatus,
      value: one.value,
    })),
  };
}
