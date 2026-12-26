// Customers: every hospital, doctor, patient and business buyer, each kept once. A MedRep sees
// the customers of their own area (and any they added); a team lead or manager those of the
// people under them; everyone else, all of them.

import { type SQL, sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { duesSql } from "../finance/dues";
import { allow, may, onlineDesk, Refusal, lookingOnly } from "../http";
import { addDays, EXPIRING_DAYS, todayManila } from "../inventory/rules";
import { clean, day, iso, type Runner } from "../inventory/service";
import { inForce } from "../org/service";
import { AGENCY_SHORT } from "../online/journey";
import { countBothOrders, GL_SOURCES } from "../rx/doctors";
import { careGroupDoctors } from "../rx/groups";
import { barangayByCode } from "../places/barangays";
import { areaOnMap, followMap } from "../places/follow";
import { describePlace, pickedPlace, placeByCode, placeNamed, readPlaces } from "../places/psgc";
import { hqOf } from "../team/hq-name";
import { wayOfSource } from "../team/headquarters";
import type { Role } from "../people/roles";
import { bytesOf, keepFile } from "../files/store";
import { formatPhone } from "../phone";
import { checkedProfile } from "./fields";
import { divisionOf } from "../orders/divisions";
import type {
  CustomerCan,
  CustomerDetail,
  CustomerInput,
  CustomerKind,
  CustomerPaperKind,
  CustomerList,
  CustomerMatch,
  CustomerRow,
  Me,
  MyArea,
  PaymentTerms,
  ToCollect,
  ProfileValue,
} from "../types";

export const CUSTOMER_KINDS: CustomerList["kinds"] = [
  { key: "hospital", label: "Hospital", plural: "Hospitals" },
  { key: "doctor", label: "Doctor", plural: "Doctors" },
  { key: "patient", label: "Patient", plural: "Patients" },
  { key: "drugstore", label: "Drugstore", plural: "Drugstores" },
  { key: "distributor", label: "Distributor", plural: "Distributors" },
  { key: "government", label: "Government buyer", plural: "Government buyers" },
];

/** A customer's files: a business's papers, as the hub asked for them, a patient's prescription and
 *  valid ID, and any other (26 Nov). */
export const CUSTOMER_PAPER_LABEL: Record<CustomerPaperKind, string> = {
  bir_2303: "BIR 2303",
  lto_permit: "LTO permit",
  business_permit: "Business permit",
  prescription: "Prescription",
  valid_id: "Valid ID",
  senior_id: "Senior citizen / PWD ID",
  other: "Other file",
};
export const CUSTOMER_PAPER_KINDS = Object.keys(CUSTOMER_PAPER_LABEL) as CustomerPaperKind[];
/** The three a licensed business must have (missingOf). */
export const BUSINESS_PAPER_KINDS: CustomerPaperKind[] = ["bir_2303", "lto_permit", "business_permit"];
/** The kinds that buy as a business with a licence to operate: their licence and papers are
 *  asked for (a hospital's before it is added from the field; the others may follow). */
export const LICENSED_KINDS: readonly CustomerKind[] = ["hospital", "distributor", "drugstore"];

/** What of the hub's list a licensed customer doesn't have yet: the licence's details, the TIN,
 *  the three papers. */
export function missingOf(
  customer: {
    kind: CustomerKind;
    tin: string | null;
    licenceOwner: string | null;
    licenceNo: string | null;
    ltoType: string | null;
    licenceIssued: string | null;
    licenceExpires: string | null;
  },
  papers: CustomerPaperKind[],
): string[] {
  if (!LICENSED_KINDS.includes(customer.kind)) return [];
  return [
    ...(customer.tin ? [] : ["TIN"]),
    ...(customer.licenceOwner ? [] : ["licence owner"]),
    ...(customer.licenceNo ? [] : ["LTO number"]),
    ...(customer.ltoType ? [] : ["LTO type"]),
    ...(customer.licenceIssued ? [] : ["licence issue date"]),
    ...(customer.licenceExpires ? [] : ["licence expiry"]),
    ...BUSINESS_PAPER_KINDS.filter((kind) => !papers.includes(kind)).map(
      (kind) => CUSTOMER_PAPER_LABEL[kind],
    ),
  ];
}

/** Who adds a customer and keeps its contact details right. */
export const CUSTOMER_ADD_ROLES: readonly Role[] = [
  "medrep",
  "team_lead",
  "manager",
  "management",
  "online",
  "admin",
];
/** Who sets the area, the payment terms and the credit limit, and reviews new customers. */
export const CUSTOMER_MANAGE_ROLES: readonly Role[] = ["management"];

/** Who sets a customer's payment terms and credit limit: Management, and Finance who collects. */
export const CUSTOMER_CREDIT_ROLES: readonly Role[] = ["management", "finance"];

export const customerCan = (me: Me): CustomerCan => ({
  add: CUSTOMER_ADD_ROLES.includes(me.role),
  manage: CUSTOMER_MANAGE_ROLES.includes(me.role),
  credit: CUSTOMER_CREDIT_ROLES.includes(me.role),
  money: seesCustomerMoney(me),
});

export const PAGE_SIZE = 50;

/** The phone's last ten digits: 0917 555 0142, +63 917 555 0142 and 639175550142 are one number. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  return digits.slice(-10);
}

/** A search typed as a phone number the way the screens show one ("0917 000 4411", "0917-000-4411",
 *  "+63 917 000 4411", "(02) 8123 4567"): its digits as one, when the search has nothing else and at
 *  least seven of them (29 Nov, the full check: the groups were looked for one by one, and "000"
 *  alone matched names only, so a number typed with spaces found nobody). Null for any other search. */
export function typedPhone(q: string): string | null {
  const text = q.trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

/** What a typed phone's digits are looked for in a customer's phone key (the number's last ten
 *  digits): all ten of a whole number; of part of one, what was typed without the 0 or the +63 in
 *  front, which the key leaves out ("0917 000" finds 0917 000 4411). */
export const phoneSearchKey = (digits: string) => (digits.length >= 10 ? digits.slice(-10) : digits.replace(/^(63|0)/, ""));

const maskPhone = (phone: string | null) => {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : null;
};

/** The person and everyone under them, down the reporting line. Used by `seen`. */
export const team = (me: Me): SQL => sql`
  with recursive team as (
    select id from person where id = ${me.id}
    union all
    select p.id from person p join team t on p.reports_to = t.id
  )`;

/** Whose dealings with a customer a seller sees (15 Dec, the developer): a customer may be served by
 *  two or more teams, and each team sees only its own history. A MedRep sees their whole team's (their
 *  team lead and the MedReps under them); a team lead their team; a head every team under them.
 *  Everyone else (Management, Finance, the Admin, the CEO, the desks) sees all of it. Null: no limit. */
export function historyCircle(me: Me): SQL | null {
  if (!["medrep", "team_lead", "manager"].includes(me.role)) return null;
  const top =
    me.role === "medrep"
      ? sql`coalesce((select r.id from person m join person r on r.id = m.reports_to where m.id = ${me.id} and r.role = 'team_lead'), ${me.id})`
      : sql`${me.id}`;
  // Typed: a bare number sent alone reads as text, and "bigint = text" fails for a lead or a head.
  return sql`(with recursive hist as (select (${top})::bigint as id union all select p.id from person p join hist h on p.reports_to = h.id) select id from hist)`;
}
/** A person column (who did it) inside the circle; `true` when there's no limit. */
export const byCircle = (me: Me, column: SQL): SQL => {
  const circle = historyCircle(me);
  return circle ? sql`${column} in ${circle}` : sql`true`;
};
/** An order (its alias) the team's: placed by or for someone in the circle. */
export const orderInCircle = (me: Me, order: SQL): SQL => {
  const circle = historyCircle(me);
  return circle ? sql`(${order}.medrep_id in ${circle} or ${order}.raised_by in ${circle})` : sql`true`;
};

/** The areas of the seats a person sits in or covers today. */
const seatAreasOf = (
  me: Me,
): SQL => sql`(select s.area_id from seat s join seat_holder h on h.seat_id = s.id
  where h.person_id = ${me.id} and s.active and s.area_id is not null and ${inForce("h", todayManila())})`;

/** Every area of a seat under the team, an empty seat's too: its customers wait with the lead. */
const teamSeatAreas = sql`(select s.area_id from seat s
  where s.active and s.area_id is not null and s.boss_id in (select id from team))`;

/** Seats outside the sales line see no customer at all (the audit of 22 Dec 2026, H3; Aryan the
 *  same day: "close for all four"): HR, Regulatory and the office staff (Digital Marketing, IT) read
 *  every customer and patient before, with phone, address and what they owe. */
const NO_CUSTOMERS: ReadonlySet<Role> = new Set<Role>(["hr", "regulatory", "staff"]);
/** Inventory finds a business by name for where its stock goes (a pharmacy holding our stock, a
 *  stock request's customer): never a patient or a doctor, never a customer's own page. */
const BUSINESS_NAMES_ONLY: ReadonlySet<Role> = new Set<Role>(["inventory"]);
/** Dispatch keeps the customers it delivers to, without their money: no statement, no prices. */
const NO_CUSTOMER_MONEY: ReadonlySet<Role> = new Set<Role>(["dispatch", "inventory", "hr", "regulatory", "staff"]);

/** Refuses a customer's own page to a seat that only finds customers by name. */
export function customerPageOpen(me: Me): void {
  if (BUSINESS_NAMES_ONLY.has(me.role) || NO_CUSTOMERS.has(me.role))
    throw new Refusal(403, "not_allowed", "Customers' pages are for the sales line, Management and Finance.");
}
/** Refuses a customer's money (statement of account, the prices given) to Dispatch and the seats above. */
export function customerMoneyOpen(me: Me): void {
  if (NO_CUSTOMER_MONEY.has(me.role))
    throw new Refusal(403, "not_allowed", "A customer's statement and prices are for the sales line, Management and Finance.");
}
/** Whether this seat sees customers at all: HR's pages of the sales teams keep the figures, without
 *  whose they are (25 Dec 2026: a seller's page still named them to HR). */
export const seesCustomers = (me: Me): boolean => !NO_CUSTOMERS.has(me.role);
/** Whether this seat is shown what a customer owes and their phone in a list. */
export const seesCustomerMoney = (me: Me): boolean => !NO_CUSTOMER_MONEY.has(me.role);

/** Which customers (alias `c`) this person may see. Needs `team` in front of the query. */
export function seen(me: Me): SQL {
  if (NO_CUSTOMERS.has(me.role)) return sql`false`;
  if (BUSINESS_NAMES_ONLY.has(me.role)) return sql`(c.kind not in ('patient', 'doctor'))`;
  if (me.role === "medrep")
    return sql`(c.added_by = ${me.id} ${me.area ? sql`or c.area_id = ${me.area.id}` : sql``}
      or c.area_id in ${seatAreasOf(me)}
      or exists (select 1 from lead l where l.customer_id = c.id and l.desk = 'pap' and l.assigned_to = ${me.id})
      or exists (select 1 from b2b_account ba where ba.customer_id = c.id and (ba.nbd_id = ${me.id} or ba.crr_id = ${me.id}))
      -- The customers of orders that are theirs: an office desk's, and since the doctor's HQ owns his
      -- sales (30 Nov) a field MedRep's too: another MedRep's patient sent by their doctor is their
      -- order, sent back to them to fix (20 Dec, the practical walk: Marwin's fix form couldn't load
      -- the patient).
      or exists (select 1 from sales_order so where so.customer_id = c.id and so.medrep_id = ${me.id})
      ${careGroupDoctors(me) ? sql`or ${careGroupDoctors(me)}` : sql``})`;
  if (me.role === "team_lead" || me.role === "manager")
    return sql`(c.added_by in (select id from team)
      or c.area_id in (select area_id from person where id in (select id from team) and area_id is not null)
      or c.area_id in ${teamSeatAreas}
      -- The customers of their team's orders, as orders/scope-sql.ts reads them: a lead opened the
      -- order, and its customer answered "isn't one of yours" (25 Dec 2026, the whole check).
      or exists (select 1 from sales_order so where so.customer_id = c.id and (so.medrep_id in (select id from team)
        or so.seat_id in (select s.id from seat s where s.boss_id in (select id from team))))
      ${careGroupDoctors(me) ? sql`or ${careGroupDoctors(me)}` : sql``})`;
  // The Online desk: patients, and the customers of its own enquiries and orders; not every
  // hospital's money.
  if (onlineDesk(me))
    return sql`(c.kind = 'patient' or c.added_by = ${me.id}
      or exists (select 1 from lead l where l.customer_id = c.id)
      or exists (select 1 from sales_order o where o.customer_id = c.id and (o.lead_id is not null or o.medrep_id = ${me.id} or o.raised_by = ${me.id})))`;
  return sql`true`;
}

/** What a customer (alias `c`) owes: every open invoice, cash on delivery once delivered; past
 *  due by its due day (credit counts from delivery). Zoho's unpaid invoices and opening balances
 *  with this CRM's. A guarantee letter's order is owed like any other, in the one figure (Aryan,
 *  29 Nov: "it is just one way"; as Collections counts it), but never past due on a fixed day while
 *  the agency hasn't paid (it pays when it pays: dues.ts `gl_waiting`). */
export const owedOf = (today: string) =>
  sql`(select coalesce(sum(dd.balance), 0)::float8 from ${duesSql(today)} dd where dd.customer_id = c.id and not dd.cod_waiting)`;
const overdueOf = (today: string) =>
  sql`(select coalesce(sum(dd.balance), 0)::float8 from ${duesSql(today)} dd where dd.customer_id = c.id and not dd.on_delivery and dd.late > 0 and not dd.gl_waiting)`;

/** A guarantee letter as a way of paying, in words (Aryan, 29 Nov: "it is just one way", like cash
 *  on delivery): "Guarantee letter · PCSO", the agency named as Collections names it, or
 *  "Guarantee letter" alone when no agency is known. */
export const letterWay = (agency: string | null | undefined): string =>
  agency ? `Guarantee letter · ${AGENCY_SHORT[agency.toLowerCase()] ?? agency}` : "Guarantee letter";

/** How an order or a customer pays, in words, a guarantee letter's (`letter`, from letterWay) one of
 *  them: "Cash on delivery", "In advance", "60 days", "Guarantee letter · PCSO". */
export const wayWords = (terms: PaymentTerms, days: number | null, letter: string | null = null): string =>
  letter ?? (terms === "cod" ? "Cash on delivery" : terms === "advance" ? "In advance" : days ? `${days} days` : "On credit");

/** A guarantee-letter patient (alias `c`, 29 Nov): a patient a letter case was filed for (not one
 *  lost before any order), or with a letter order (its type, or a letter case's order). The letter's
 *  agency: the latest case's, else the latest letter order's (its source when an agency); '' when
 *  none is known; null for anyone else. */
const letterAgencySql = sql`case when c.kind = 'patient' and (
    exists (select 1 from lead gl where gl.customer_id = c.id and gl.road = 'gl' and (gl.state <> 'lost' or gl.order_id is not null))
    or exists (select 1 from sales_order gso where gso.customer_id = c.id and gso.status not in ('draft', 'cancelled')
      and (gso.order_type = 'gl' or exists (select 1 from lead gc where gc.order_id = gso.id and gc.road = 'gl'))))
  then coalesce(
    (select gl.agency from lead gl where gl.customer_id = c.id and gl.road = 'gl' and gl.agency is not null
      and (gl.state <> 'lost' or gl.order_id is not null) order by gl.first_contact_at desc, gl.id desc limit 1),
    (select gso.source from sales_order gso where gso.customer_id = c.id and gso.status not in ('draft', 'cancelled')
      and gso.order_type = 'gl' and gso.source in (${sql.join(
        GL_SOURCES.map((one) => sql`${one}`),
        sql`, `,
      )}) order by coalesce(gso.submitted_at, gso.created_at) desc, gso.id desc limit 1),
    '') end`;

/** How a list of customers is ordered: by name, who owes most, the latest order, or the longest
 *  without one (never ordered first). The latest order is the list's own (`ob.last_at`, below):
 *  Zoho's history and, for a doctor, the patients he sent count (29 Nov). */
const byName = () => sql`lower(c.name), c.id`;
const SORTS: Record<string, (today: string) => SQL> = {
  name: byName,
  owed: (today) => sql`${owedOf(today)} desc, lower(c.name), c.id`,
  overdue: (today) => sql`${overdueOf(today)} desc, ${owedOf(today)} desc, lower(c.name), c.id`,
  recent: () => sql`ob.last_at desc nulls last, lower(c.name), c.id`,
  quiet: () => sql`ob.last_at asc nulls first, lower(c.name), c.id`,
};

/** The orders of the list that read what customers owe. */
const MONEY_SORTS: ReadonlySet<string> = new Set(["owed", "overdue"]);

/** Each customer's orders as the list counts them (29 Nov, the walk: a doctor with only Zoho's
 *  October order read "0 orders · no order yet" on the list, the table, /doctors and Javed's view,
 *  but "1 order" on his own page and My doctors): their own orders here and in Zoho (`own`), the
 *  orders of patients a doctor sent (`sent`), and the last of all of them (`last_at`), by Aryan's
 *  "count both" rule (28 Nov: a doctor's referrals count for his last order). Read through B's one
 *  helper (rx/doctors.ts countBothOrders), so a doctor's last order is one day on every screen.
 *  Worked out once for the customers `ids` gives, then joined (alias `ob`, keyed by `cid`). */
const orderCounts = (ids: SQL) => sql`(select x.cid, count(*) filter (where not x.sent)::int as own,
    count(*) filter (where x.sent)::int as sent, max(x.at) as last_at
  from ${countBothOrders(ids)} x group by x.cid)`;

/** A holding (alias) in force today in Manila. */
const heldToday = (alias: string) =>
  sql.raw(`${alias}.starts_on <= (now() at time zone 'Asia/Manila')::date
    and (${alias}.ends_on is null or ${alias}.ends_on >= (now() at time zone 'Asia/Manila')::date)`);

/** The seat that holds a customer's (alias `c`) area (one seat holds an area), and who sits in it
 *  today: on a handover day the one who starts, as an order's seat counts. */
const areaSeat = sql`(select s.id from seat s where s.area_id = c.area_id and s.active limit 1)`;
const areaSeatHolder = sql`(select h.person_id from seat_holder h join person hp on hp.id = h.person_id and hp.active
  where h.seat_id = ${areaSeat} and h.kind = 'holder' and ${heldToday("h")}
  order by h.starts_on desc, h.id desc limit 1)`;

/** Who looks after a customer today: whoever holds the seat of their area, their HQ's person, as
 *  Collections names the seller (Aryan, 28 Nov; nobody while the seat is empty). Only an area no
 *  seat holds goes by the MedReps given that area, as before. */
const holder = sql`(case when ${areaSeat} is not null
  then (select p.name from person p where p.id = ${areaSeatHolder})
  else (select string_agg(p.name, ', ' order by p.name) from person p
    where p.area_id = c.area_id and p.role = 'medrep' and p.active) end)`;

/** Whom that person reports to: the customer is "under" them too. */
const holderBoss = sql`(case when ${areaSeat} is not null
  then (select m.name from person p join person m on m.id = p.reports_to where p.id = ${areaSeatHolder})
  else (select m.name from person p join person m on m.id = p.reports_to
    where p.area_id = c.area_id and p.role = 'medrep' and p.active order by p.name limit 1) end)`;

/** Whether a lead's own seat holds the customer's area: a lead's seat is no HQ (a lead shows by
 *  name, as Collections and the order cards do). */
const leadArea = sql`exists (select 1 from seat s where s.area_id = c.area_id and s.active and s.lead)`;

/** The HQ a customer belongs to: their territory's (TAFT, ON SITE), never its whole name. */
const hqOfCustomer = (row: { area: string | null; medrep: string | null; leadArea: boolean }) =>
  row.area && !row.leadArea ? hqOf(row.area, row.medrep) : null;

/** Who looks after each customer (alias `c`): their area's MedRep (`u`), else, for a patient
 * with no area, whoever works their latest enquiry (`d`). `under` is that person's id. */
/** The channel a person shows (alias `p`, their first channel `ch`): the target sheet's channel
 *  of their main seat (its Division: CLIDP, MD Telesales, RX Business…), PAP as PAP, else the code. */
const shownChannel = (person: SQL, code: SQL): SQL => sql`(case when ${code} = 'PAP' then ${code} else coalesce((select seat_division(dh.seat_id)
    from seat_holder dh join seat ds on ds.id = dh.seat_id and ds.active
    where dh.person_id = ${person} and dh.starts_on <= (now() at time zone 'Asia/Manila')::date
      and (dh.ends_on is null or dh.ends_on >= (now() at time zone 'Asia/Manila')::date)
    order by (dh.kind = 'holder') desc, ds.lead desc, dh.starts_on, dh.id limit 1), ${code}) end)`;

const lookedAfter = sql`
  -- Each area's keeper worked out once: whoever holds its seat today (28 Nov, as "holder"), or, for
  -- an area no seat holds, its MedRep (the first by name, as before); and each customer's latest
  -- enquiry with an owner worked out once, then both matched to the customers; the enquiry's owner
  -- counts only for a customer with no MedRep. The same answer as asking both for every one of
  -- 90,000 customers, one at a time (22 Nov).
  left join (select distinct on (k.area_id) k.area_id, k.id, k.name, k.channel, k.area from (
      select s.area_id, p.id, p.name, ch.code as channel, pa.name as area, 0 as rank, h.starts_on, h.id as holding
        from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${heldToday("h")}
          join person p on p.id = h.person_id and p.active
          left join channel ch on ch.id = p.channel_id left join area pa on pa.id = s.area_id
        where s.active and s.area_id is not null
      union all
      select p.area_id, p.id, p.name, ch.code, pa.name, 1, null::date, null::bigint from person p
          left join channel ch on ch.id = p.channel_id left join area pa on pa.id = p.area_id
        where p.area_id is not null and p.role = 'medrep' and p.active
          and not exists (select 1 from seat s where s.area_id = p.area_id and s.active)
    ) k order by k.area_id, k.rank, k.starts_on desc nulls last, k.holding desc nulls last, k.name) u on u.area_id = c.area_id
  -- The Admin is no seller (29 Nov, the office pages' check): an enquiry left with the Admin makes
  -- no one "under" him, as the Admin owns no enquiry now (W1).
  left join (select distinct on (l.customer_id) l.customer_id, p.id, p.name, ch.code as channel from lead l
      join person p on p.id = l.assigned_to and p.role <> 'admin'
      left join channel ch on ch.id = p.channel_id
    where l.customer_id is not null order by l.customer_id, l.first_contact_at desc) d on d.customer_id = c.id and u.id is null
  -- A lead's or a head's own customer (no HQ, added by them: their own line, 28 Nov) is under them
  -- (29 Nov, the full check: Javed's two read "Under: Nobody yet" and were on no chip of the pick).
  left join (select p.id, p.name, ch.code as channel from person p left join channel ch on ch.id = p.channel_id
      where p.active and p.role in ('team_lead', 'manager')) ol on ol.id = c.added_by and c.area_id is null and u.id is null and d.id is null`;
const under = sql`coalesce(u.id, d.id, ol.id)`;

/** The lead or head whose own line a customer (alias `c`) is on: added by them, in no HQ (28 Nov). */
const ownLineOf = sql`(case when c.area_id is null then (select p.name from person p
  where p.id = c.added_by and p.active and p.role in ('team_lead', 'manager')) end)`;

// ---------------------------------------------------------------- reading

/** Whom the list's tiles "Ordered this month" and "No order yet" count (alias `c`): one rule for the
 *  tile and for the list it opens (28 Nov, Aryan's "Yes, start": each tile opens what it counts). */
// The same orders as the cards count (countBothOrders, 29 Nov): their own here and in Zoho, and for a
// doctor the patients he sent, by the day each was placed in Manila. Asked as sets, not customer by
// customer, so the tiles stay quick on the whole company's list.
const placedMonth = sql`date_trunc('month', coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')`;
const ORDERED_THIS_MONTH = sql`(c.id in (select o.customer_id from sales_order o where o.status not in ('draft', 'cancelled') and ${placedMonth})
            or c.id in (select o.doctor_id from sales_order o where o.doctor_id is not null and o.status not in ('draft', 'cancelled') and ${placedMonth})
            or c.id in (select p.customer_id from past_order p where p.customer_id is not null and p.status <> 'void'
              and date_trunc('month', p.ordered_on) = date_trunc('month', now() at time zone 'Asia/Manila')))`;
/** Who hasn't ordered in 60 days (29 Nov): every kind but patients, by the same orders (their own
 *  here and in Zoho, and for a doctor the patients he sent). The Home's "N haven't ordered in 60
 *  days" (myArea.quiet) and the list it opens (?ordered=quiet) count it alike. */
const QUIET_60 = sql`(c.kind <> 'patient' and c.id not in (
    select o.customer_id from sales_order o where o.status not in ('draft', 'cancelled') and coalesce(o.submitted_at, o.created_at) >= now() - interval '60 days'
    union select o.doctor_id from sales_order o where o.doctor_id is not null and o.status not in ('draft', 'cancelled')
      and coalesce(o.submitted_at, o.created_at) >= now() - interval '60 days'
    union select p.customer_id from past_order p where p.customer_id is not null and p.status <> 'void'
      and p.ordered_on >= (now() at time zone 'Asia/Manila')::date - 60))`;
const NEVER_ORDERED = sql`(c.id not in (select o.customer_id from sales_order o where o.status not in ('draft', 'cancelled'))
            and c.id not in (select o.doctor_id from sales_order o where o.doctor_id is not null and o.status not in ('draft', 'cancelled'))
            and c.id not in (select p.customer_id from past_order p where p.customer_id is not null and p.status <> 'void'))`;

/** A patient (alias `c`) has a prescription on file: among their own papers, or attached to one of
 *  their orders. */
const RX_ON_FILE = sql`(exists (select 1 from customer_file f where f.customer_id = c.id and f.active and f.kind = 'prescription')
  or exists (select 1 from order_file f join sales_order o on o.id = f.order_id
    where o.customer_id = c.id and f.active and f.kind = 'prescription'))`;

/** A patient's (alias `c`) doctor: of their latest order through a doctor here, else of Zoho's
 *  history (the name as Zoho kept it), with the order's Source (the way: referral or dispense). */
const PATIENT_DOCTOR = sql`(case when c.kind = 'patient' then coalesce(
    (select json_build_object('id', o.doctor_id, 'name', d.name, 'source', o.source)::text
      from sales_order o join customer d on d.id = o.doctor_id
      where o.customer_id = c.id and o.doctor_id <> c.id and o.status not in ('draft', 'cancelled')
      order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit 1),
    (select json_build_object('id', null, 'name', trim(p.doctor), 'source', p.source)::text
      from past_order p where p.customer_id = c.id and p.status <> 'void' and nullif(trim(p.doctor), '') is not null
      order by p.ordered_on desc, p.id desc limit 1)) end)`;

/** A page's patients' refill state, 12 months' buying and letter agency (the Directory, 30 Nov). */
async function patientExtras(
  db: Database,
  patientIds: number[],
  today: string,
): Promise<{ id: number; refill: CustomerRow["refill"]; year: number; agency: string | null }[]> {
  if (patientIds.length === 0) return [];
  const list = sql.join(patientIds.map((id) => sql`${id}`), sql`, `);
  const yearAgo = addDays(today, -364);
  // Patients' refills' own rule (reorders.ts reads this file, so it is loaded here, when asked).
  const { refillCtes } = await import("./reorders");
  const [states, bought] = await Promise.all([
    rows<{ id: number; state: string }>(
      db,
      sql`with ${refillCtes(sql`select c.id from customer c where c.id in (${list})`, today)} select cid::int as id, state from st`,
    ),
    rows<{ id: number; year: number; agency: string | null }>(
      db,
      sql`select c.id::int as id,
          (coalesce((select sum(o.total) from sales_order o where o.customer_id = c.id and o.status not in ('draft', 'cancelled')
              and (coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date >= ${yearAgo}::date), 0)
            + coalesce((select sum(p.total) from past_order p where p.customer_id = c.id and p.status <> 'void'
              and p.ordered_on >= ${yearAgo}::date), 0))::float8 as year,
          coalesce(
            (select o.source from sales_order o where o.customer_id = c.id and o.order_type = 'gl' and o.status not in ('draft', 'cancelled')
              order by coalesce(o.submitted_at, o.created_at) desc limit 1),
            (select p.source from past_order p where p.customer_id = c.id and p.status <> 'void'
              and p.source in (${sql.join(GL_SOURCES.map((one) => sql`${one}`), sql`, `)}) order by p.ordered_on desc limit 1)) as agency
        from customer c where c.id in (${list})`,
    ),
  ]);
  const stateOf = new Map(states.map((one) => [one.id, one.state as NonNullable<CustomerRow["refill"]>]));
  return bought.map((one) => ({
    id: one.id,
    refill: stateOf.get(one.id) ?? null,
    year: one.year,
    agency: one.agency ? (AGENCY_SHORT[one.agency.toLowerCase()] ?? one.agency) : null,
  }));
}

/** PATIENT_DOCTOR's answer as the row says it. */
function patientDoctor(json: string | null): CustomerRow["doctor"] {
  if (!json) return null;
  const found = JSON.parse(json) as { id: number | null; name: string | null; source: string | null };
  if (!found.name) return null;
  return { id: found.id === null ? null : Number(found.id), name: found.name, way: wayOfSource(found.source) };
}

export async function listCustomers(
  db: Database,
  me: Me,
  filter: {
    kind?: CustomerKind;
    q?: string;
    page?: number;
    review?: boolean;
    medrep?: number;
    seat?: number;
    sort?: string;
    /** Only those who owe money (past due, when "overdue"). */
    owes?: "any" | "overdue";
    /** Only those the tiles count (28 Nov): who ordered this month, or who never ordered; or who
     *  hasn't ordered in 60 days (the Home's count, 29 Nov). */
    ordered?: "month" | "never" | "quiet";
    /** Patients with a prescription on file ("yes"), or without one yet ("no"): the hub's "With
     *  prescription" (30 Nov). */
    rx?: "yes" | "no";
  },
): Promise<CustomerList> {
  const today = todayManila();
  const page = Math.max(1, filter.page ?? 1);
  // A phone number typed with spaces is one number, every digit of it (typedPhone); any other
  // search is its words, each found somewhere.
  const phone = typedPhone(filter.q ?? "");
  const words = phone ? [phone] : (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const conditions: SQL[] = [sql`c.active`, seen(me)];
  if (filter.kind) conditions.push(sql`c.kind = ${filter.kind}`);
  if (filter.review) conditions.push(sql`c.review = 'to_review'`);
  // A seat that is not shown what customers owe can neither filter nor order the list by it: the
  // list itself would say who owes (22 Dec 2026).
  if (!seesCustomerMoney(me)) filter = { ...filter, owes: undefined, sort: MONEY_SORTS.has(filter.sort ?? "") ? "name" : filter.sort };
  if (filter.owes === "any") conditions.push(sql`${owedOf(today)} > 0`);
  if (filter.owes === "overdue") conditions.push(sql`${overdueOf(today)} > 0`);
  if (filter.ordered === "month") conditions.push(ORDERED_THIS_MONTH);
  if (filter.ordered === "never") conditions.push(NEVER_ORDERED);
  if (filter.ordered === "quiet") conditions.push(QUIET_60);
  if (filter.rx === "yes") conditions.push(sql`c.kind = 'patient' and ${RX_ON_FILE}`);
  if (filter.rx === "no") conditions.push(sql`c.kind = 'patient' and not ${RX_ON_FILE}`);
  // One seat's customers: those of its area (a lead's person page, an empty seat's too).
  if (filter.seat)
    conditions.push(sql`c.area_id = (select s.area_id from seat s where s.id = ${filter.seat})`);
  for (const word of words) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    const digits = word.replace(/\D/g, "");
    // A doctor is found by their PRC licence number too, typed with or without the zeros in front.
    const prc = prcKey(word);
    conditions.push(
      digits.length >= 4
        ? sql`(lower(c.name) like ${like} or c.phone_key like ${`%${phone ? phoneSearchKey(digits) : digits.slice(-10)}%`} or lower(c.code) like ${like}
               ${prc ? sql`or (c.kind = 'doctor' and ${prcOf(sql`c.licence_no`)} like ${`%${prc}%`})` : sql``})`
        : sql`(lower(c.name) like ${like} or lower(coalesce(c.city, '')) like ${like} or lower(c.code) like ${like}
               or lower(coalesce(c.specialty, '')) like ${like})`,
    );
  }
  // The MedRep strip counts everyone in the other filters, so a MedRep can be picked from it.
  const everyRep = sql.join(conditions, sql` and `);
  if (filter.medrep) conditions.push(sql`${under} = ${filter.medrep}`);
  const where = sql.join(conditions, sql` and `);
  const kindScope = filter.kind
    ? sql`c.active and ${seen(me)} and c.kind = ${filter.kind}`
    : sql`c.active and ${seen(me)}`;
  const [list, counted, byKind, byRep, summary] = await Promise.all([
    rows<Omit<CustomerRow, "hq" | "doctor"> & { leadArea: boolean; doctorJson: string | null }>(
      db,
      sql`${team(me)}
          select c.id::int as id, c.code, c.kind, c.name, c.phone, c.city, a.name as area, ${holder} as medrep,
            ${leadArea} as "leadArea", case when c.kind = 'doctor' then c.licence_no end as prc,
            c.specialty, h.name as "worksAt", c.review,
            -- Whom the person looking after them reports to: the customer is "under" them too.
            ${holderBoss} as manager,
            -- A patient with no area is looked after by whoever works their latest enquiry (never the
            -- Admin, who is no seller: 29 Nov, as the strip's "under" counts them).
            (select a2.name from lead l join person a2 on a2.id = l.assigned_to and a2.role <> 'admin'
              where l.customer_id = c.id order by l.first_contact_at desc limit 1) as "deskOwner",
            ${ownLineOf} as "ownLine",
            coalesce(ob.own, 0)::int as orders, coalesce(ob.sent, 0)::int as sent, ${iso("ob.last_at")} as "lastOrderAt",
            ${owedOf(today)} as owed, ${overdueOf(today)} as overdue, c.credit_limit::bigint::float8 as "creditLimit",
            ${PATIENT_DOCTOR} as "doctorJson", case when c.kind = 'patient' then ${RX_ON_FILE} end as rx
          from customer c
          left join area a on a.id = c.area_id
          left join customer h on h.id = c.works_at
          -- Every customer this person sees, worked out once (the inner \`c\` is the subquery's own).
          left join ${orderCounts(sql`select c.id from customer c where c.active and ${seen(me)}`)} ob on ob.cid = c.id
          ${filter.medrep ? lookedAfter : sql``}
          where ${where}
          order by ${(SORTS[filter.sort ?? "name"] ?? byName)(today)}
          limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    ),
    rows<{ count: number }>(
      db,
      sql`${team(me)} select count(*)::int as count from customer c ${filter.medrep ? lookedAfter : sql``} where ${where}`,
    ),
    rows<{ kind: CustomerKind; count: number; toCheck: number }>(
      db,
      // Each kind's customers, and of them those still to check (Customers to check's kind tabs).
      sql`${team(me)} select c.kind, count(*)::int as count, count(*) filter (where c.review = 'to_review')::int as "toCheck"
        from customer c where c.active and ${seen(me)} group by c.kind`,
    ),
    rows<CustomerList["byRep"][number] & { none: boolean }>(
      db,
      // Counted first by who looks after them, then each of those few people gets their channel's
      // name: the same rows as naming the channel on every customer, which worked it out 90,000
      // times (22 Nov).
      sql`${team(me)} select x.id, x.name, ${shownChannel(sql`x.id`, sql`x.code`)} as channel, x.area, x.count, x.none from (
          select ${under}::int as id, coalesce(u.name, d.name, ol.name) as name,
            coalesce(u.channel, d.channel, ol.channel) as code, u.area, count(*)::int as count,
            (${under} is null) as none
          from customer c ${lookedAfter} where ${everyRep}
          group by ${under}, coalesce(u.name, d.name, ol.name), coalesce(u.channel, d.channel, ol.channel), u.area) x
        order by x.count desc, x.name`,
    ),
    rows<CustomerList["summary"]>(
      db,
      sql`${team(me)} select count(*)::int as "all",
          count(*) filter (where c.review = 'to_review')::int as "toCheck",
          count(*) filter (where ${ORDERED_THIS_MONTH})::int as "orderedThisMonth",
          count(*) filter (where ${NEVER_ORDERED})::int as "neverOrdered"
        from customer c where ${kindScope}`,
    ),
  ]);
  // A MedRep picked who has none of these customers (Mary Jane has no doctors) is still named on the
  // strip, at 0, so the pick says whose list it is and can be undone (28 Nov, the walk: her chip
  // became a nameless "M · MedRep · 0").
  const pickedRep =
    filter.medrep && !byRep.some((row) => row.id === filter.medrep)
      ? await rows<CustomerList["byRep"][number] & { none: boolean }>(
          db,
          sql`select p.id::int as id, p.name, ${shownChannel(sql`p.id`, sql`ch.code`)} as channel,
              (select a.name from seat_holder h join seat s on s.id = h.seat_id and s.active join area a on a.id = s.area_id
                where h.person_id = p.id and h.kind = 'holder' and ${heldToday("h")} order by h.starts_on desc limit 1) as area,
              0 as count, false as none
            from person p left join channel ch on ch.id = p.channel_id where p.id = ${filter.medrep}`,
        )
      : [];

  // The Directory's Patients (30 Nov): each patient's refill (Patients' refills' own rule), what
  // they bought in the 12 months and their letter's agency, for the page's patients only.
  const patientIds = list.filter((row) => row.kind === "patient").map((row) => row.id);
  const extras = new Map((await patientExtras(db, patientIds, today)).map((one) => [one.id, one]));
  return {
    can: customerCan(me),
    kinds: CUSTOMER_KINDS,
    counts: Object.fromEntries(byKind.map((row) => [row.kind, row.count])),
    // On Customers to check its kind tabs count the list shown: those still to check (29 Nov).
    ...(filter.review
      ? { checkCounts: Object.fromEntries(byKind.filter((row) => row.toCheck > 0).map((row) => [row.kind, row.toCheck])) }
      : {}),
    total: counted[0]?.count ?? 0,
    page,
    pageSize: PAGE_SIZE,
    rows: list.map(({ leadArea: lead, doctorJson, rx, ...row }) => ({
      ...row,
      // Dispatch and Inventory find a customer; what it owes is not theirs to read (22 Dec 2026).
      ...(seesCustomerMoney(me) ? {} : { owed: 0, overdue: 0, creditLimit: null }),
      ...(BUSINESS_NAMES_ONLY.has(me.role) ? { phone: null } : {}),
      hq: hqOfCustomer({ ...row, leadArea: lead }),
      ...(row.kind === "patient"
        ? {
            doctor: patientDoctor(doctorJson),
            rx: Boolean(rx),
            refill: extras.get(row.id)?.refill ?? null,
            year: extras.get(row.id)?.year ?? 0,
            agency: extras.get(row.id)?.agency ?? null,
          }
        : {}),
    })),
    byRep: [...byRep, ...pickedRep].filter((row) => !row.none).map(({ none: _none, ...row }) => row),
    unassigned: byRep.find((row) => row.none)?.count ?? 0,
    summary: summary[0] ?? { all: 0, toCheck: 0, orderedThisMonth: 0, neverOrdered: 0 },
  };
}

/** One customer, as its page shows it. A switched-off one is read only when `reading` (its page,
 *  timeline, files, prices: 15 Dec); everything that acts on a customer refuses it as before. */
export async function customerDetail(db: Database, me: Me, id: number, reading = false): Promise<CustomerDetail> {
  const today = todayManila();
  const [found, doctors, areas, papers] = await Promise.all([
    rows<Omit<CustomerDetail["customer"], "hq" | "letter" | "barangay"> & { licenceExpires: string | null; leadArea: boolean; letterAgency: string | null }>(
      db,
      sql`${team(me)}
          select c.id::int as id, c.code, c.active, c.kind, c.name, c.phone, c.email, c.address, c.city, ${leadArea} as "leadArea",
            c.town_code as "townCode", c.barangay_code as "barangayCode", c.map_seat_id is not null as "byMap",
            c.specialty, c.works_at::int as "worksAtId", h.name as "worksAt",
            c.licence_no as "licenceNo", ${day("c.licence_expires")} as "licenceExpires", c.tin, c.note,
            c.licence_owner as "licenceOwner", c.lto_type as "ltoType", ${day("c.licence_issued")} as "licenceIssued",
            c.title, c.first_name as "firstName", c.last_name as "lastName", c.delivery_address as "deliveryAddress",
            c.contact_name as "contactName", c.contact_role as "contactRole", c.contact_phone as "contactPhone", c.profile,
            c.area_id::int as "areaId", a.name as area,
            -- The sheet's channel of the seat that has the customer's area; PAP as PAP; else the area's code.
            (case when ch.code = 'PAP' then ch.code else coalesce((select seat_division(ds.id) from seat ds
              where ds.area_id = c.area_id and ds.active order by ds.id limit 1), ch.code) end) as channel, ${holder} as medrep,
            c.payment_terms as "paymentTerms", c.payment_days::int as "paymentDays", c.credit_limit::bigint::float8 as "creditLimit",
            c.review, r.name as "reviewedBy", p.name as "addedBy", ${iso("c.created_at")} as "addedAt",
            -- The last order anywhere: the CRM's own, or the old invoices kept from Zoho (a customer of
            -- years must not read "no order yet" on the order form).
            to_char(greatest(
              (select max(o.created_at at time zone 'Asia/Manila')::date from sales_order o
                where o.customer_id = c.id and o.status <> 'cancelled'),
              (select max(v.issued_on) from sale_invoice v where v.customer_id = c.id and v.status <> 'cancelled')),
              'YYYY-MM-DD') as "lastOrderOn",
            -- A MedRep's own: their area's, and the accounts given to them by name (B2B's NBD and CRR, PAP cases).
            ${me.role === "medrep" ? sql`coalesce((${seen(me)}), false)` : sql`coalesce(c.area_id = ${me.area?.id ?? null}, false)`} as "inMyArea",
            ${owedOf(today)} as owed, ${overdueOf(today)} as overdue,
            coalesce((select max(dd.late)::int from ${duesSql(today)} dd
              where dd.customer_id = c.id and not dd.on_delivery and dd.late > 0 and not dd.gl_waiting), 0) as "overdueDays",
            -- A guarantee-letter patient pays by the letter, one way among the others (29 Nov).
            ${letterAgencySql} as "letterAgency"
          from customer c
          left join area a on a.id = c.area_id
          left join channel ch on ch.id = a.channel_id
          left join customer h on h.id = c.works_at
          left join person r on r.id = c.reviewed_by
          join person p on p.id = c.added_by
          where c.id = ${id} and c.merged_into is null and ${reading ? sql`true` : sql`c.active`} and ${seen(me)}`,
    ),
    rows<CustomerDetail["doctors"][number]>(
      db,
      sql`select id::int as id, name, specialty from customer where works_at = ${id} and active order by lower(name) limit 100`,
    ),
    rows<CustomerDetail["areas"][number]>(
      db,
      sql`select a.id::int as id, a.name, ch.code as channel from area a join channel ch on ch.id = a.channel_id order by a.name`,
    ),
    rows<Omit<CustomerDetail["papers"][number], "kindLabel">>(
      db,
      sql`select f.id::int as id, f.kind, f.name, p.name as by, ${iso("f.at")} as at
        from customer_file f join person p on p.id = f.by_person
        where f.customer_id = ${id} and f.active order by f.at, f.id`,
    ),
  ]);
  const [row] = found;
  if (!row) {
    // Merged into another by Clean-up (15 Dec): the screen goes to the one kept (its id rides in
    // the answer's field). A switched-off one is read above, to read only.
    const [off] = await rows<{ name: string; keptId: number | null; kept: string | null }>(
      db,
      sql`${team(me)} select c.name, k.id::int as "keptId", k.name as kept
        from customer c join customer k on k.id = c.merged_into
        where c.id = ${id} and ${seen(me)}`,
    );
    if (off?.keptId) throw new Refusal(404, "merged", `${off.name} was merged into ${off.kept}.`, String(off.keptId));
    throw new Refusal(404, "not_found", "No such customer, or it isn't one of yours.");
  }
  const { leadArea: lead, letterAgency, ...customer } = row;
  const standing = await standingOf(db, id, customer.kind);
  const expires = customer.licenceExpires;
  const licenceState = !customer.licenceNo
    ? "none"
    : expires && expires < today
      ? "expired"
      : expires && expires <= addDays(today, EXPIRING_DAYS)
        ? "soon"
        : "ok";
  return {
    can: customerCan(me),
    today,
    kinds: CUSTOMER_KINDS,
    areas,
    // The HQ it belongs to, shown in place of the territory's whole name (28 Nov).
    customer: {
      ...customer,
      ...(seesCustomerMoney(me) ? {} : { owed: 0, overdue: 0, overdueDays: 0, creditLimit: null }),
      barangay: barangayByCode(customer.barangayCode)?.name ?? null,
      licenceState,
      hq: hqOfCustomer({ ...customer, leadArea: lead }),
      letter: letterAgency === null ? null : letterWay(letterAgency),
    },
    doctors,
    standing,
    papers: papers.map((paper) => ({ ...paper, kindLabel: CUSTOMER_PAPER_LABEL[paper.kind] })),
    missing: missingOf(
      customer,
      papers.map((paper) => paper.kind),
    ),
  };
}

/** What a business customer's channel keeps on it: a hospital's accreditation and formulary, the
 *  tenders it awarded us not yet delivered by an order, a pharmacy's agreed CLIDP prices, a chain's
 *  listings (each the latest line kept). A patient's or a doctor's is empty. */
async function standingOf(db: Database, id: number, kind: string): Promise<CustomerDetail["standing"]> {
  const none: CustomerDetail["standing"] = { accreditation: null, formulary: { approved: 0, requested: 0 }, awards: [], clidpRates: [], listed: 0 };
  if (!["hospital", "government", "drugstore", "distributor"].includes(kind)) return none;
  const [accreditation, formulary, awards, clidpRates, listed] = await Promise.all([
    rows<NonNullable<CustomerDetail["standing"]["accreditation"]>>(
      db,
      sql`select status, ${day("on_day")} as "onDay", ${day("valid_until")} as "validUntil"
        from hospital_accreditation where customer_id = ${id} order by id desc limit 1`,
    ),
    rows<{ approved: number; requested: number }>(
      db,
      sql`select count(*) filter (where status = 'approved')::int as approved, count(*) filter (where status = 'requested')::int as requested
        from (select distinct on (medicine_id) status from hospital_formulary where customer_id = ${id} order by medicine_id, id desc) f`,
    ),
    rows<CustomerDetail["standing"]["awards"][number]>(
      db,
      // With the bid's own lines: the award's order is placed at the prices that won it (Aryan, 23 Nov).
      sql`select t.id::int as id, t.code, t.title, t.step, ${day("t.deliver_by")} as "deliverBy",
          coalesce((select json_agg(json_build_object('medicineId', l.medicine_id::int, 'qty', l.qty::int, 'unitPrice', l.unit_price::bigint::float8) order by l.id)
            from tender_line l where l.tender_id = t.id), '[]'::json) as lines
        from tender t
        where t.agency_id = ${id} and t.order_id is null and t.step in ('won', 'contract') order by t.noa_on desc nulls last, t.id desc`,
    ),
    rows<CustomerDetail["standing"]["clidpRates"][number]>(
      db,
      sql`select r.medicine_id::int as "medicineId", medicine_label(m.name, m.strength) as medicine, r.unit_price::bigint::float8 as "unitPrice",
          r.moq, ${day("r.agreed_on")} as "agreedOn"
        from clidp_rate r join medicine m on m.id = r.medicine_id
        where r.customer_id = ${id} and r.replaced_at is null order by m.name`,
    ),
    rows<{ count: number }>(
      db,
      sql`select count(*)::int as count from (select distinct on (medicine_id) listed from mt_listing where customer_id = ${id}
          order by medicine_id, id desc) l where l.listed`,
    ),
  ]);
  return {
    accreditation: accreditation[0] ?? null,
    formulary: formulary[0] ?? none.formulary,
    awards,
    clidpRates,
    listed: listed[0]?.count ?? 0,
  };
}

const PAPER_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
const PAPER_MAX_BYTES = 10 * 1024 * 1024;

/** Adds a business customer's paper (BIR 2303, LTO permit, business permit): whoever may see the
 *  customer and adds customers. A newer one is shown first; the older stays. */
export async function addCustomerPaper(
  db: Database,
  me: Me,
  customerId: number,
  paper: { kind: string; name: string; mime: string; bytes: Uint8Array },
): Promise<number> {
  allow(me, CUSTOMER_ADD_ROLES, "add a customer's papers");
  if (!CUSTOMER_PAPER_KINDS.includes(paper.kind as CustomerPaperKind))
    throw new Refusal(400, "invalid", "Say which paper it is.", "kind");
  if (!PAPER_TYPES.includes(paper.mime))
    throw new Refusal(400, "invalid", "Attach a photo or a PDF.", "file");
  if (paper.bytes.byteLength === 0) throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (paper.bytes.byteLength > PAPER_MAX_BYTES)
    throw new Refusal(400, "invalid", "That file is over 10 MB. Take the photo again.", "file");
  const [seenIt] = await rows<{ id: number }>(
    db,
    sql`${team(me)} select c.id::int as id from customer c where c.id = ${customerId} and c.active and ${seen(me)}`,
  );
  if (!seenIt) throw new Refusal(404, "not_found", "No such customer, or it isn't one of yours.");
  const kept = await keepFile("customers", {
    name: paper.name.trim().slice(0, 120) || "paper",
    mime: paper.mime,
    bytes: paper.bytes,
  });
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into customer_file (customer_id, kind, name, mime, size, data, store_key, by_person)
      values (${customerId}, ${paper.kind}, ${kept.name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key}, ${me.id})
      returning id::int as id`,
  );
  return made?.id as number;
}

/** A customer's paper, for whoever may see the customer. */
export async function readCustomerPaper(
  db: Database,
  me: Me,
  paperId: number,
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const [paper] = await rows<{
    customerId: number;
    name: string;
    mime: string;
    data: Uint8Array | null;
    key: string | null;
  }>(
    db,
    sql`select customer_id::int as "customerId", name, mime, data, store_key as key from customer_file where id = ${paperId} and active`,
  );
  if (!paper) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  const [seenIt] = await rows<{ id: number }>(
    db,
    sql`${team(me)} select c.id::int as id from customer c where c.id = ${paper.customerId} and ${seen(me)}`,
  );
  if (!seenIt) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  return { name: paper.name, mime: paper.mime, bytes: await bytesOf(paper) };
}

/** A name without the title in front (Dr., Dra., Mr., Ms., Mrs.). */
function withoutTitle(name: string): string {
  return name.replace(/^(dr|dra|mr|ms|mrs)\.?\s+/i, "");
}

/** A name's letters and digits alone, lower case: "Dela Cruz, Juan" and "dela cruz juan" match. */
function lettersOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** How many letters differ between two names (added, dropped or changed): "Jonh" is 2 from "John". */
export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 12) return 99;
  let before = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(before[j]! + 1, now[j - 1]! + 1, before[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    before = now;
  }
  return before[b.length]!;
}

/**
 * Is this someone we already know? Looks at EVERY customer, whoever looks after it, by the
 * phone number or the name, and answers just enough to recognise them.
 */
export async function checkCustomer(
  db: Database,
  me: Me,
  input: { name?: string; phone?: string; kind?: CustomerKind; licence?: string },
): Promise<CustomerMatch[]> {
  const key = phoneKey(input.phone);
  // A title isn't part of who they are: "Dr. Ana Lim" is checked as "ana lim" (12 Dec: "Dr." alone
  // matched every doctor on file).
  const name = withoutTitle((input.name ?? "").trim().toLowerCase());
  // A doctor's PRC licence number: the doctor already on file shows as soon as it is typed.
  const prc = input.kind === "doctor" ? prcKey(input.licence) : null;
  if (!key && !prc && name.length < 3) return [];
  const esc = (text: string) => text.replace(/[%_\\]/g, "\\$&");
  const like = `%${esc(name)}%`;
  const byPhone = key ? sql`c.phone_key = ${key}` : sql`false`;
  const byLicence = prc ? sql`(c.kind = 'doctor' and ${prcOf(sql`c.licence_no`)} = ${prc})` : sql`false`;
  // A name spelled a little differently is caught too (12 Dec, the developer: "maybe it's just a
  // typo"): any name sharing the first three letters of a typed word comes back, then only those
  // close enough in spelling are kept below.
  const starts = [...new Set(name.split(/[^a-z0-9]+/).filter((word) => word.length >= 3).map((word) => word.slice(0, 3)))];
  const byName =
    name.length >= 3
      ? sql`(lower(c.name) like ${like} or ${sql.join(
          starts.length ? starts.map((start) => sql`lower(c.name) like ${`%${esc(start)}%`}`) : [sql`false`],
          sql` or `,
        )})`
      : sql`false`;
  const found = await rows<Omit<CustomerMatch, "why"> & { phoneHit: boolean; licenceHit: boolean }>(
    db,
    sql`${team(me)}
        select c.id::int as id, c.kind, c.name, c.city, c.phone, ${holder} as medrep,
          coalesce((${seen(me)}), false) as mine, (${byPhone}) as "phoneHit", (${byLicence}) as "licenceHit"
        from customer c
        where c.active and (${byPhone} or ${byLicence} or ${byName})
        order by "licenceHit" desc, "phoneHit" desc, (c.kind = ${input.kind ?? ""}::text) desc, lower(c.name)
        limit 300`,
  );
  // Only the same customer, or one a typo away (12 Dec, the developer: "a notice that this one is
  // there, not a list"): the whole name, or most of it typed, a few letters off at most. Too short a
  // name says nothing; the phone or PRC number still finds them at once.
  const typed = lettersOf(name);
  const allowed = typed.length < 5 ? -1 : Math.max(1, Math.floor(typed.length * 0.2));
  const near = (other: string) => {
    const them = lettersOf(withoutTitle(other.toLowerCase()));
    if (typed === them) return 0;
    const whole = editDistance(typed, them);
    // Most of their name typed: "Davao Doctors Hosp" is Davao Doctors Hospital.
    const start = typed.length >= them.length * 0.75 ? editDistance(typed, them.slice(0, typed.length)) : 99;
    return Math.min(whole, start);
  };
  const kept = found
    .map((row) => ({ row, distance: row.phoneHit || row.licenceHit ? -1 : near(row.name) }))
    .filter(({ distance }) => distance <= allowed)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
    .map(({ row }) => row);
  return kept.map(({ phoneHit, licenceHit, phone, ...match }) => ({
    ...match,
    phone: maskPhone(phone),
    why: licenceHit ? "licence" : phoneHit ? "phone" : "name",
  }));
}

export async function myArea(db: Database, me: Me): Promise<MyArea> {
  const [byKind, review, quiet, line] = await Promise.all([
    rows<{ kind: CustomerKind; count: number }>(
      db,
      sql`${team(me)} select c.kind, count(*)::int as count from customer c where c.active and ${seen(me)} group by c.kind`,
    ),
    rows<{ count: number }>(
      db,
      sql`${team(me)} select count(*)::int as count from customer c where c.active and c.review = 'to_review' and ${seen(me)}`,
    ),
    // The list ?ordered=quiet opens counts the same (29 Nov, the walk: the Home's "N haven't ordered in
    // 60 days" opened every customer, and left Zoho's orders and a doctor's patients out).
    rows<{ count: number }>(
      db,
      sql`${team(me)} select count(*)::int as count from customer c where c.active and ${seen(me)} and ${QUIET_60}`,
    ),
    rows<{ name: string; title: string | null }>(
      db,
      sql`with recursive up as (
          select p.reports_to as id, 1 as depth from person p where p.id = ${me.id}
          union all
          select p.reports_to, up.depth + 1 from person p join up on p.id = up.id where up.depth < 6
        )
        select p.name, p.title from up join person p on p.id = up.id where p.role not in ('ceo', 'admin') order by up.depth`,
    ),
  ]);
  return {
    area: me.area ? { ...me.area, channel: me.channel?.code ?? null } : null,
    counts: Object.fromEntries(byKind.map((row) => [row.kind, row.count])),
    toReview: review[0]?.count ?? 0,
    quiet: quiet[0]?.count ?? 0,
    line: line.map((person) => (person.title ? `${person.name}, ${person.title}` : person.name)),
  };
}

// ---------------------------------------------------------------- writing

async function hospitalOrNull(
  tx: Runner,
  id: number | null | undefined,
  self?: number,
): Promise<number | null> {
  if (!id) return null;
  const [found] = await rows<{ kind: string }>(
    tx,
    sql`select kind from customer where id = ${id} and active`,
  );
  if (!found || found.kind !== "hospital" || id === self)
    throw new Refusal(400, "invalid", "Pick a hospital.", "worksAt");
  return id;
}

/** The area a new customer falls in: the adder's own, else the one area that names its city. */
export async function areaFor(tx: Runner, me: Me, city: string | null, townCode: string | null = null): Promise<number | null> {
  // A new customer joins the HQ of whoever adds it (Aryan, 27 Nov, PLAN 258): a MedRep's, and the
  // online desk's (its people's HQ is ON SITE).
  if ((me.role === "medrep" || me.role === "online") && me.area) return me.area.id;
  // A lead's or a head's own customer stays theirs (their own line, Aryan, 28 Nov: "His own line"),
  // not the HQ of whichever team names its town (Javed's hospital fell in the Hospital team's).
  if (me.role === "team_lead" || me.role === "manager") return null;
  // A picked town: the one HQ whose towns, read as places, hold it (the town itself first, then
  // its province); else the typed words as before.
  if (townCode) return (await areaOfTown(tx, townCode)) ?? areaOfCity(tx, city);
  return areaOfCity(tx, city);
}

/** The one area whose towns (read by the CRM's one reading rule) name this town, else the one
 *  naming its province; none when none or several do. */
export async function areaOfTown(tx: Runner, townCode: string): Promise<number | null> {
  // The Territory Map says it first (25 Dec); an HQ's typed towns only for one not on the map.
  const drawn = await areaOnMap(tx, townCode);
  if (drawn !== null) return drawn;
  const areas = await rows<{ id: number; cities: string[] }>(
    tx,
    sql`select a.id::int as id, a.cities from area a where cardinality(a.cities) > 0
      and not exists (select 1 from seat s join place_seat ps on ps.seat_id = s.id and ps.ended_at is null where s.area_id = a.id and s.active)`,
  );
  const read = areas.map((one) => ({ id: one.id, codes: readPlaces(one.cities).places.map((place) => place.code) }));
  const town = placeByCode(townCode);
  for (const code of [townCode, town?.province ?? null]) {
    if (!code) continue;
    const hits = read.filter((one) => one.codes.includes(code));
    if (hits.length === 1) return hits[0]?.id ?? null;
    if (hits.length > 1) return null;
  }
  return null;
}

/** The one area whose towns name this city (none when no area or several do). */
export async function areaOfCity(tx: Runner, city: string | null): Promise<number | null> {
  if (!city) return null;
  const named = placeNamed(city).place;
  const drawn = named ? await areaOnMap(tx, named.code) : null;
  if (drawn !== null) return drawn;
  const found = await rows<{ id: number }>(
    tx,
    sql`select id::int as id from area where exists (select 1 from unnest(cities) as place where lower(place) = ${city.toLowerCase()})`,
  );
  return found.length === 1 ? (found[0]?.id as number) : null;
}

function termsOf(input: CustomerInput): { terms: string; days: number | null } {
  const terms = input.paymentTerms ?? "advance";
  if (terms !== "days") return { terms, days: null };
  if (!input.paymentDays)
    throw new Refusal(400, "invalid", "Say how many days they have to pay.", "paymentDays");
  return { terms, days: input.paymentDays };
}

/** A doctor's PRC licence number as it is compared: its digits, without zeros in front ("PRC
 *  0123456" and "123456" are one). Null when it has too few digits to be one. */
export const prcKey = (licence: string | null | undefined): string | null => {
  const digits = (licence ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 4 ? digits : null;
};
const prcOf = (column: SQL) => sql`ltrim(regexp_replace(coalesce(${column}, ''), '[^0-9]', '', 'g'), '0')`;

/** A doctor's name as it is compared for a second copy: "Dr." or "Dra." in front is a title, not
 *  part of the name ("Dr. Marco Reyes" and "Marco Reyes" in one city are one doctor). */
const nameOf = (kind: CustomerKind, name: string) =>
  kind === "doctor" ? name.trim().toLowerCase().replace(/^(dra|dr|doc)\.?\s+/, "") : name.trim().toLowerCase();
const nameColumn = (kind: CustomerKind) =>
  kind === "doctor" ? sql`regexp_replace(lower(trim(c.name)), '^(dra|dr|doc)\\.?\\s+', '')` : sql`lower(c.name)`;

/**
 * One doctor, one entry (Aryan, 27 Nov: "a doctor has one name, it must not repeat; give them a
 * unique number; think what is right"): a doctor is known by their PRC licence number, which is on
 * every prescription. A second doctor with the same number is refused, as a patient's phone is.
 * Two people adding the same number at the same moment are put one after the other by a lock.
 */
async function samePrcRefused(tx: Runner, key: string | null, except: number | null): Promise<void> {
  if (!key) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`doctor-prc:${key}`}, 0))`);
  const [twin] = await rows<{ name: string; code: string; medrep: string | null }>(
    tx,
    sql`select c.name, c.code, ${holder} as medrep from customer c
        where c.active and c.kind = 'doctor' and ${prcOf(sql`c.licence_no`)} = ${key} and c.id <> ${except ?? 0}
        order by c.id limit 1`,
  );
  if (twin)
    throw new Refusal(
      409,
      "duplicate",
      `That PRC licence number is already ${twin.name} (${twin.code})${twin.medrep ? `, looked after by ${twin.medrep}` : ""}. Open them instead of adding them again.`,
      "licenceNo",
    );
}

/**
 * A customer is known by their phone number (and then by their CUS number): the same number
 * can't be a second customer of the same kind. Two people adding the same number at the same
 * moment are put one after the other by a lock on the number, so only the first gets in.
 */
async function samePhoneRefused(
  tx: Runner,
  kind: CustomerKind,
  key: string | null,
  except: number | null,
): Promise<void> {
  if (!key) return;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`customer-phone:${kind}:${key}`}, 0))`,
  );
  const [twin] = await rows<{ name: string; code: string; medrep: string | null }>(
    tx,
    sql`select c.name, c.code, ${holder} as medrep from customer c
        where c.active and c.kind = ${kind} and c.phone_key = ${key} and c.id <> ${except ?? 0}
        order by c.id limit 1`,
  );
  if (twin)
    throw new Refusal(
      409,
      "duplicate",
      `That number is already ${twin.name} (${twin.code})${twin.medrep ? `, looked after by ${twin.medrep}` : ""}. Open them instead of adding them again.`,
      "phone",
    );
}

/** Adds a customer. A hospital, doctor or business is listed once per city. */
export async function addCustomer(
  db: Database,
  me: Me,
  input: CustomerInput,
  /** prospect: a business B2B Telesales starts to work (its papers make its stage, later). */
  options: { prospect?: boolean } = {},
): Promise<number> {
  const can = customerCan(me);
  const name = input.name.trim();
  const picked = pickedPlace(input.townCode, input.barangayCode);
  const city = picked ? describePlace(picked.town) : clean(input.city);
  return db.transaction(async (tx) => {
    await samePhoneRefused(tx, input.kind, phoneKey(input.phone), null);
    if (input.kind === "doctor") {
      const prc = prcKey(input.licenceNo);
      if (!prc)
        throw new Refusal(
          400,
          "invalid",
          "Type the doctor's PRC licence number. It is on their prescription, and it tells one doctor from another.",
          "licenceNo",
        );
      await samePrcRefused(tx, prc, null);
    }
    if (input.kind !== "patient") {
      const twin = await rows<{ medrep: string | null }>(
        tx,
        sql`select ${holder} as medrep from customer c
            where c.kind = ${input.kind} and ${nameColumn(input.kind)} = ${nameOf(input.kind, name)} and lower(coalesce(c.city, '')) = ${(city ?? "").toLowerCase()}`,
      );
      if (twin.length)
        throw new Refusal(
          409,
          "duplicate",
          `${name}${city ? ` in ${city}` : ""} is already a customer${twin[0]?.medrep ? `, looked after by ${twin[0].medrep}` : ""}.`,
          "name",
        );
    }
    // A customer is added with what is known (12 Dec, the developer): its licence and papers are
    // asked on its first order (completeCustomer, placeOrder), never typed twice.
    const worksAt = input.kind === "doctor" ? await hospitalOrNull(tx, input.worksAt) : null;
    const areaId =
      can.manage && input.areaId !== undefined ? input.areaId : await areaFor(tx, me, city, picked?.town.code ?? null);
    const { terms, days } = can.manage ? termsOf(input) : { terms: "advance", days: null };

    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into customer (kind, name, phone, phone_key, email, address, city, town_code, barangay_code, area_id, specialty, works_at,
            licence_no, licence_expires, tin, licence_owner, lto_type, licence_issued,
            payment_terms, payment_days, credit_limit, note, review, added_by,
            title, first_name, last_name, delivery_address, contact_name, contact_role, contact_phone, profile)
          values (${input.kind}, ${name}, ${formatPhone(input.phone)}, ${phoneKey(input.phone)}, ${clean(input.email)},
            ${clean(input.address)}, ${city}, ${picked?.town.code ?? null}, ${picked?.barangay?.code ?? null}, ${areaId}, ${clean(input.specialty)}, ${worksAt},
            ${clean(input.licenceNo)}, ${clean(input.licenceExpires)}::date, ${clean(input.tin)},
            ${clean(input.licenceOwner)}, ${clean(input.ltoType)}, ${clean(input.licenceIssued)}::date,
            ${terms}, ${days}, ${can.manage ? (input.creditLimit ?? null) : null}, ${clean(input.note)},
            ${can.manage ? "ok" : "to_review"}, ${me.id},
            ${clean(input.title)}, ${clean(input.firstName)}, ${clean(input.lastName)}, ${clean(input.deliveryAddress)},
            ${clean(input.contactName)}, ${clean(input.contactRole)}, ${formatPhone(input.contactPhone)},
            ${JSON.stringify(await checkedProfile(tx, input.kind, input.profile, {}, divisionsAsked(me), true))}::jsonb)
          returning id::int as id`,
    );
    const id = made?.id as number;
    await tx.execute(
      sql`update customer set code = 'CUS-' || lpad(id::text, 5, '0') where id = ${id}`,
    );
    // A doctor or hospital whose town lies in a territory is that territory's (30 Nov, the map).
    await followMap(tx, me.id, { customerId: id, why: "town", added: true });
    return id;
  });
}

/** Whose Division's questions a person answers: a seller's own Divisions; Management, the CEO and
 *  the Admin every Division's (null). */
function divisionsAsked(me: Me): string[] | null {
  if (may(me, ["management", "admin", "ceo"])) return null;
  const own = (me.divisions ?? (me.channel?.division ? [me.channel.division] : []))
    .map(divisionOf)
    .filter((one): one is string => Boolean(one));
  return own.length ? own : null;
}

/** Changes a customer the person can see. Area, terms and credit only by those who manage customers. */
export async function saveCustomer(
  db: Database,
  me: Me,
  id: number,
  input: CustomerInput,
): Promise<void> {
  const can = customerCan(me);
  const name = input.name.trim();
  const picked = pickedPlace(input.townCode, input.barangayCode);
  const city = picked ? describePlace(picked.town) : clean(input.city);
  await db.transaction(async (tx) => {
    const [now] = await rows<{ kind: CustomerKind; profile: Record<string, ProfileValue> }>(
      tx,
      sql`${team(me)} select c.kind, c.profile from customer c where c.id = ${id} and c.active and ${seen(me)} for update of c`,
    );
    if (!now) throw new Refusal(404, "not_found", "No such customer, or it isn't one of yours.");
    await samePhoneRefused(tx, now.kind, phoneKey(input.phone), id);
    // A doctor on file from before may still have no PRC number; one typed must be theirs alone.
    if (now.kind === "doctor") await samePrcRefused(tx, prcKey(input.licenceNo), id);
    if (now.kind !== "patient") {
      const twin = await rows(
        tx,
        sql`select 1 from customer c where c.kind = ${now.kind} and ${nameColumn(now.kind)} = ${nameOf(now.kind, name)}
              and lower(coalesce(c.city, '')) = ${(city ?? "").toLowerCase()} and c.id <> ${id}`,
      );
      if (twin.length)
        throw new Refusal(
          409,
          "duplicate",
          `${name}${city ? ` in ${city}` : ""} is already a customer.`,
          "name",
        );
    }
    const worksAt = now.kind === "doctor" ? await hospitalOrNull(tx, input.worksAt, id) : null;
    await tx.execute(
      sql`update customer set name = ${name}, phone = ${formatPhone(input.phone)}, phone_key = ${phoneKey(input.phone)},
            email = ${clean(input.email)}, address = ${clean(input.address)}, city = ${city},
            specialty = ${clean(input.specialty)}, works_at = ${worksAt},
            licence_no = ${clean(input.licenceNo)}, licence_expires = ${clean(input.licenceExpires)}::date,
            tin = ${clean(input.tin)}, note = ${clean(input.note)},
            licence_owner = ${clean(input.licenceOwner)}, lto_type = ${clean(input.ltoType)},
            licence_issued = ${clean(input.licenceIssued)}::date
          where id = ${id}`,
    );
    // The name's parts, the delivery address, the contact person and the answers, when the form sends
    // them (an older caller sending only the name leaves them as they were).
    if (input.firstName !== undefined || input.lastName !== undefined || input.title !== undefined)
      await tx.execute(
        sql`update customer set title = ${clean(input.title)}, first_name = ${clean(input.firstName)}, last_name = ${clean(input.lastName)} where id = ${id}`,
      );
    if (input.deliveryAddress !== undefined)
      await tx.execute(sql`update customer set delivery_address = ${clean(input.deliveryAddress)} where id = ${id}`);
    if (input.contactName !== undefined || input.contactRole !== undefined || input.contactPhone !== undefined)
      await tx.execute(
        sql`update customer set contact_name = ${clean(input.contactName)}, contact_role = ${clean(input.contactRole)},
              contact_phone = ${formatPhone(input.contactPhone)} where id = ${id}`,
      );
    if (input.profile !== undefined) {
      const profile = await checkedProfile(tx, now.kind, input.profile, now.profile ?? {}, divisionsAsked(me), false);
      await tx.execute(sql`update customer set profile = ${JSON.stringify(profile)}::jsonb where id = ${id}`);
    }
    // The town and barangay, when the form sends them (a picked town, or taken off with null).
    if (input.townCode !== undefined)
      await tx.execute(
        sql`update customer set town_code = ${picked?.town.code ?? null}, barangay_code = ${picked?.barangay?.code ?? null} where id = ${id}`,
      );
    if (can.manage) {
      const { terms, days } = termsOf(input);
      await tx.execute(
        sql`update customer set area_id = case when map_seat_id is null then ${input.areaId ?? null} else area_id end,
              payment_terms = ${terms}, payment_days = ${days},
              credit_limit = ${input.creditLimit ?? null}
            where id = ${id}`,
      );
    }
    // A doctor or hospital whose town lies in a territory is that territory's (30 Nov, the map): the
    // map's HQ stands over one picked by hand.
    await followMap(tx, me.id, { customerId: id, why: "town" });
  });
}

/**
 * Fills what a customer's file still lacks, from the order form (12 Dec, the developer: "the
 * customer is one record with two ways to fill it", its own form or an order). Only what is sent
 * and not blank is written; nothing already on file is wiped.
 */
export async function completeCustomer(
  db: Database,
  me: Me,
  id: number,
  input: {
    tin?: string | null;
    licenceOwner?: string | null;
    licenceNo?: string | null;
    ltoType?: string | null;
    licenceIssued?: string | null;
    licenceExpires?: string | null;
    address?: string | null;
  },
): Promise<void> {
  allow(me, CUSTOMER_ADD_ROLES, "add a customer's papers");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Looking at someone's screens changes nothing.");
  const day = /^\d{4}-\d{2}-\d{2}$/;
  for (const key of ["licenceIssued", "licenceExpires"] as const) {
    const value = clean(input[key]);
    if (value && !day.test(value)) throw new Refusal(400, "invalid", "Pick a day.", key);
  }
  await db.transaction(async (tx) => {
    const [now] = await rows<{ id: number }>(
      tx,
      sql`${team(me)} select c.id from customer c where c.id = ${id} and c.active and ${seen(me)} for update of c`,
    );
    if (!now) throw new Refusal(404, "not_found", "No such customer, or it isn't one of yours.");
    await tx.execute(
      sql`update customer set
            tin = coalesce(${clean(input.tin)}::text, tin),
            licence_owner = coalesce(${clean(input.licenceOwner)}::text, licence_owner),
            licence_no = coalesce(${clean(input.licenceNo)}::text, licence_no),
            lto_type = coalesce(${clean(input.ltoType)}::text, lto_type),
            licence_issued = coalesce(${clean(input.licenceIssued)}::date, licence_issued),
            licence_expires = coalesce(${clean(input.licenceExpires)}::date, licence_expires),
            address = coalesce(nullif(address, ''), ${clean(input.address)}::text)
          where id = ${id}`,
    );
  });
}

/** Where a doctor works (29 Nov, the walk: no screen tied a doctor to his hospital, so every
 *  doctor read "Hospital not known" and a hospital "Doctors here · 0" with no way to add one): set
 *  from the hospital's page ("Add a doctor here") or taken off again (`hospitalId` null). Anyone who
 *  adds customers, for a doctor they see; the hospital is any hospital on file (a doctor of this
 *  area may work at a big hospital elsewhere), as the edit window's "Works at" allows. */
export async function setWorksAt(db: Database, me: Me, doctorId: number, hospitalId: number | null): Promise<void> {
  allow(me, CUSTOMER_ADD_ROLES, "say where a doctor works");
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Looking at someone's screens changes nothing.");
  await db.transaction(async (tx) => {
    const [doctor] = await rows<{ kind: CustomerKind }>(
      tx,
      sql`${team(me)} select c.kind from customer c where c.id = ${doctorId} and c.active and ${seen(me)} for update of c`,
    );
    if (!doctor) throw new Refusal(404, "not_found", "No such doctor, or he isn't one of yours.", "doctorId");
    if (doctor.kind !== "doctor") throw new Refusal(400, "invalid", "Pick a doctor.", "doctorId");
    const worksAt = await hospitalOrNull(tx, hospitalId, doctorId);
    await tx.execute(sql`update customer set works_at = ${worksAt} where id = ${doctorId}`);
  });
}

export async function reviewCustomer(db: Database, me: Me, id: number): Promise<void> {
  const done = await rows(
    db,
    sql`update customer set review = 'ok', reviewed_by = ${me.id}, reviewed_at = now()
        where id = ${id} and active and review = 'to_review' returning id`,
  );
  if (!done.length) throw new Refusal(409, "reviewed", "This customer was already reviewed.");
}

/** The MedRep's money to collect: open invoices on his orders (cash on delivery once delivered),
 *  by how late, oldest first. A lead sees his team's. */
export async function toCollect(db: Database, me: Me): Promise<ToCollect> {
  const today = todayManila();
  const whose =
    me.role === "team_lead" || me.role === "manager"
      ? sql`(o.medrep_id in (select id from team) or o.raised_by in (select id from team))`
      : sql`(o.medrep_id = ${me.id} or o.raised_by = ${me.id})`;
  const found = await rows<ToCollect["rows"][number]>(
    db,
    sql`${team(me)} select i.id::int as "invoiceId", i.code as "invoiceCode", o.id::int as "orderId", o.code as "orderCode",
        c.id::int as "customerId", c.name as customer, (i.total - i.paid)::bigint::float8 as balance, ${day("i.due_on")} as "dueOn",
        coalesce(${today}::date - i.due_on, 0)::int as "daysLate"
      from invoice i join sales_order o on o.id = i.order_id join customer c on c.id = i.customer_id
      where i.status = 'open' and i.total > i.paid and not (i.terms = 'cod' and o.status <> 'completed') and ${whose}
      order by i.due_on nulls last, i.id limit 200`,
  );
  const bucket = (
    key: ToCollect["buckets"][number]["key"],
    label: string,
    test: (d: number) => boolean,
  ) => {
    const inIt = found.filter((row) => test(row.daysLate));
    return {
      key,
      label,
      amount: inIt.reduce((sum, row) => sum + row.balance, 0),
      invoices: inIt.length,
    };
  };
  return {
    total: found.reduce((sum, row) => sum + row.balance, 0),
    buckets: [
      bucket("not_due", "Not due yet", (d) => d <= 0),
      bucket("d30", "1–30 days late", (d) => d > 0 && d <= 30),
      bucket("d60", "31–60 days late", (d) => d > 30 && d <= 60),
      bucket("older", "Over 60 days", (d) => d > 60),
    ],
    rows: found,
  };
}

/** Finance (or Management) changes how a customer pays: the terms, their days, the credit limit.
 *  Orders already placed keep theirs; new orders take these. */
export async function saveCustomerCredit(
  db: Database,
  me: Me,
  id: number,
  input: Pick<CustomerInput, "paymentTerms" | "paymentDays" | "creditLimit">,
): Promise<void> {
  allow(me, CUSTOMER_CREDIT_ROLES, "change a customer's terms or credit limit");
  await customerDetail(db, me, id);
  const { terms, days } = termsOf(input as CustomerInput);
  if (input.creditLimit != null && input.creditLimit < 0)
    throw new Refusal(400, "invalid", "The credit limit can't be below zero.", "creditLimit");
  await db.execute(
    sql`update customer set payment_terms = ${terms}, payment_days = ${days}, credit_limit = ${input.creditLimit ?? null}
      where id = ${id}`,
  );
}
