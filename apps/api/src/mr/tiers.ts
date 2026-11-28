// An Rx CHC's doctor list decides how often each doctor on it is to be seen (Aryan, 29 Nov, decision
// 10: "a doctor's tier decides how his visits count on the score for an Rx CHC: Tier 1 four a month,
// Tier 2 twice, Tier 3 once, as My doctors already says"), so one doctor reads the same on My doctors,
// the tour plan by customer ("A month"), his own page ("Visits a month"), My score's Field work card
// and the Visits report's "seen as often as asked". Everyone else keeps their visit class (A four,
// B twice, C and D once): hospitals, drugstores, and a doctor on no list.
//
// The list is a seat's (rx/service.ts setTier): for a person and a month, the lists of the seats
// they held in it, each doctor once with his tier as it stood on the day counted to, as the Rx CHC
// card's coverage gate (scores/service.ts) counts the list.

import { type SQL, sql } from "drizzle-orm";

/** Visits a month by tier, the Rx CHC Play Book's (My doctors' TIER_VISITS, rx/service.ts). */
export const TIER_VISITS: Record<1 | 2 | 3, number> = { 1: 4, 2: 2, 3: 1 };

/** A tier's visits a month in SQL (null for no tier). */
export const tierAsks = (tier: SQL): SQL => sql`(case ${tier} when 1 then 4 when 2 then 2 when 3 then 1 end)`;

/** A visit class's visits a month in SQL (A 4, B 2, C and D 1; no class: once, as the tour plan
 *  plans it). */
export const classAsks = (visitClass: SQL): SQL => sql`(case ${visitClass} when 'A' then 4 when 'B' then 2 else 1 end)`;

/** The doctors on a person's lists in a month (the seats they held between `first` and `upTo`),
 *  each once with his tier on `upTo`. Rows: customer_id, tier. */
export const listedDoctors = (person: SQL, first: string, upTo: string): SQL =>
  sql`(select distinct on (l.customer_id) l.customer_id, l.tier::int as tier
    from doctor_list l join seat_holder h on h.seat_id = l.seat_id and h.person_id = ${person}
      and h.starts_on <= ${upTo}::date and (h.ends_on is null or h.ends_on >= ${first}::date)
    where l.set_at::date <= ${upTo}::date and (l.ended_at is null or l.ended_at::date > ${upTo}::date)
    order by l.customer_id, l.set_at desc, l.id desc)`;

/** One customer's tier on a person's lists in a month (null when on none). */
export const tierOf = (person: SQL, customer: SQL, first: string, upTo: string): SQL =>
  sql`(select t.tier from ${listedDoctors(person, first, upTo)} t where t.customer_id = ${customer})`;
