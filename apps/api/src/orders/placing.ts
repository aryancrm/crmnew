// Orders, placing an order: lines, prices, relief, assignments. Re-exported by ./service.ts.
import { ownCompanyCode } from "../companies/context";
import { OWN } from "../companies";
import { doctorHqs, orderDoctorHq } from "../customers/doctor-hqs";
import { checkRefillDay, keepRefill } from "../customers/reorders";
import { customerDetail } from "../customers/service";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import { buyerLabel, todayManila } from "../inventory/rules";
import { type Runner, clean, day } from "../inventory/service";
import { reliefPrice } from "../online/rules";
import { inForce } from "../org/service";
import { quotationForOrder, tieQuotationToOrder } from "../quotations/link";
import { hqOf } from "../team/hq-name";
import type { CustomerKind, Me, OrderAssignment, OrderForList, OrderInput, OrderItemInput, OrderRelief, OrderStatus, OrderType, OrderUsual, OrderVersion, PaymentTerms, Vat } from "../types";
import { CHANNEL_DIVISION, NO_SUB_DIVISION, REFERRAL_SOURCE, divisionOf, divisionRule, divisionsOf, isPatientType, subDivisionOfArea, termsOfLabel } from "./divisions";
import { logEvent, peso } from "./events";
import { activeOffers, withOfferLines } from "./offers";
import { lineAmount } from "./price";
import { bundleShares, forDivision, promoPrice } from "./promo-price";
import { routeOrder } from "./reading";
import { ORDER_ALL_ROLES, afterApproval, holder } from "./rules";
import { list, seen, team } from "./scope-sql";
import { type SQL, sql } from "drizzle-orm";

// ---------------------------------------------------------------- writing

/** One opening of the order form places one order: pressed twice (a slow phone), the second press
 *  gets the first one's order, never a second (the audit of 22 Dec 2026, M1). The form names itself
 *  with a key of its own; kept in memory for ten minutes, as there is one API server. */
const presses = new WeakMap<object, Map<string, { at: number; order: Promise<number> }>>();
export function placeOnce(db: Database, me: Me, key: string | null | undefined, place: () => Promise<number>): Promise<number> {
  if (!key) return place();
  const all = presses.get(db) ?? new Map<string, { at: number; order: Promise<number> }>();
  presses.set(db, all);
  const now = Date.now();
  for (const [one, press] of all) if (now - press.at > 600_000) all.delete(one);
  const mine = `${me.id}:${key}`;
  const before = all.get(mine);
  if (before) return before.order;
  const order = place();
  all.set(mine, { at: now, order });
  // Refused: nothing was placed, so the next press is a new try.
  order.catch(() => all.delete(mine));
  return order;
}

/** What only the system passes when it places an order (the Online desk's case): the payment
 *  terms when they aren't the customer's (a guarantee letter: the agency pays later), the
 *  statutory relief on its lines, the case it came from, and work done inside the same
 *  transaction. */
export type PlaceOptions = {
  terms?: { terms: PaymentTerms; days: number | null };
  /** An Online or PAP case's order: a senior's or PWD's ID is on the case's papers, not typed. */
  reliefFromCase?: boolean;
  /** The order of a website order's case: the Website price list and the website's offers. */
  website?: boolean;
  leadId?: number;
  /** What the customer pays for delivery (a website order's fee), on top of the medicines. */
  deliveryFee?: number;
  inside?: (tx: Runner, orderId: number) => Promise<void>;
  /** An Online case's order: the agent asks Management to check it although nothing is wrong. */
  toManagement?: boolean;
  /** A PAP case's order (Aryan, 22 Nov: PAP is a process, the sale counts where the patient came
   *  from): the person the case came from is its MedRep; the PAP person only raised it. */
  creditTo?: number;
};

/**
 * Each bundle on the order checked and shared out (12 Dec, Finance's bundles): running today, given
 * to this Division (or every Division), and the order holding the whole set, each medicine in the
 * same number of sets. Its price for one set is shared over its medicines by what each would cost at
 * the buyer's own price (orders/promo-price.ts bundleShares); a line's price is its share for one
 * set over its pieces in one set (up to 4 decimals of a centavo). Keyed "bundleId:medicineId".
 */
export async function bundleSharesOf(
  db: Runner,
  items: OrderItemInput[],
  today: string,
  division: string | null,
  ownPrice: (medicineId: number) => number | undefined,
): Promise<{ share: Map<string, number>; name: Map<number, string> }> {
  const share = new Map<string, number>();
  const name = new Map<number, string>();
  const ids = [...new Set(items.filter((item) => item.priceKind === "bundle" && item.bundleId).map((item) => item.bundleId as number))];
  if (!ids.length) return { share, name };
  const bundles = await rows<{ id: number; name: string; price: number; divisions: string[] }>(
    db,
    sql`select id::int as id, name, price::bigint::float8 as price, divisions from bundle
      where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) and ended_at is null
        and starts_on <= ${today}::date and (ends_on is null or ends_on >= ${today}::date)`,
  );
  const parts = await rows<{ bundleId: number; medicineId: number; qty: number }>(
    db,
    sql`select bundle_id::int as "bundleId", medicine_id::int as "medicineId", qty::int as qty from bundle_item
      where bundle_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) order by bundle_id, medicine_id`,
  );
  for (const bundle of bundles) {
    if (!forDivision(bundle.divisions, division)) continue;
    const mine = parts.filter((part) => part.bundleId === bundle.id);
    const lines = mine.map((part) => items.find((item) => item.priceKind === "bundle" && item.bundleId === bundle.id && item.medicineId === part.medicineId && !item.free));
    const sets = lines.map((line, at) => (line ? line.qty / (mine[at]?.qty ?? 1) : 0));
    const count = sets[0] ?? 0;
    if (!mine.length || !Number.isInteger(count) || count < 1 || sets.some((one) => one !== count)) continue;
    const shares = bundleShares(bundle.price, mine.map((part) => (ownPrice(part.medicineId) ?? 0) * part.qty));
    mine.forEach((part, at) => share.set(`${bundle.id}:${part.medicineId}`, Math.round(((shares[at] ?? 0) / part.qty) * 10_000) / 10_000));
    name.set(bundle.id, `Bundle: ${bundle.name}`);
  }
  return { share, name };
}

export type KeptRelief = { unitPrice: number; priceKind: string; listPrice: number; reason: string | null };

/** The order's lines checked and priced, the same for a new order and a fixed one: each
 *  medicine on it once (a second line only as free goods), something paid for, a price of the
 *  kind picked, and a reason for any price given other than it (below or above: Management sees
 *  both). A senior citizen's or PWD's order (relief) gets, on every paid line, the lowest of: the
 *  price of its kind less VAT and 20% (the law), a running promo less VAT, or a lower price given
 *  (with its reason) less VAT; never a promo and the 20% together. */
export async function checkedLines(
  db: Runner,
  input: OrderInput,
  today: string,
  relief?: OrderRelief | null,
  /** A case's quote: on a relief order its lower quoted price (with VAT) is one of the choices.
   *  Anywhere else a relief order's prices are worked out here, never taken as typed (a changed
   *  order sends its relief prices back, and they must not lose their VAT twice). */
  quoted = false,
  /** A changed order's SC/PWD lines as they were, by medicine: one sent back at the same price
   *  keeps it (already without VAT). */
  keptRelief?: Map<number, KeptRelief>,
  /** The buyer's kind: the offers running for it (Buy X Take Y, a special price) apply. */
  buyer: CustomerKind | null = null,
  /** A patient buys (their own order, or one for one patient through a hospital or a doctor): a
   *  line is the patient's price, or another price with its reason (29 Nov, decision 11). */
  patient = false,
  /** The order's Division: Finance's promos and bundles run only in the Divisions given (12 Dec). */
  division: string | null = null,
  /** The order came from a website (Aryan, 13 Dec): its lines are read against the Website price
   *  list where the medicine has one, and it takes only the offers made for the website. */
  website = false,
) {
  if (input.items.length === 0)
    throw new Refusal(400, "invalid", "Add at least one medicine.", "items");
  const ids = [...new Set(input.items.map((item) => item.medicineId))];
  // A medicine may be on the order twice only as one paid line and one free line (a Buy 1 Take 1,
  // a sample), and an order needs something paid for.
  for (const id of ids) {
    const paid = input.items.filter((item) => item.medicineId === id && !item.free).length;
    const free = input.items.filter((item) => item.medicineId === id && item.free).length;
    if (paid > 1 || free > 1)
      throw new Refusal(
        400,
        "invalid",
        "A medicine is on the order twice. Put it on one line, or make the second one free.",
        "items",
      );
  }
  if (input.items.every((item) => item.free))
    throw new Refusal(400, "invalid", "Add at least one medicine that is paid for.", "items");
  const inIds = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
  const [medicines, prices, promos] = await Promise.all([
    rows<{ id: number; name: string; vat: Vat; coldBox: boolean }>(
      db,
      sql`select id::int as id, name || coalesce(' ' || strength, '') as name, vat, cold_box as "coldBox" from medicine where active and id in (${inIds})`,
    ),
    rows<{ medicineId: number; kind: string; amount: number }>(
      db,
      sql`select medicine_id::int as "medicineId", buyer_type as kind, amount::bigint::float8 as amount from medicine_price where medicine_id in (${inIds})`,
    ),
    rows<{ medicineId: number; amount: number }>(
      db,
      sql`select distinct on (medicine_id) medicine_id::int as "medicineId", amount::bigint::float8 as amount from promo
        where medicine_id in (${inIds}) and starts_on <= ${today}::date and ends_on >= ${today}::date
        order by medicine_id, amount`,
    ),
  ]);
  const offers = await activeOffers(db, ids, website ? "website" : buyer, today, division);
  // The buyer's own price of each medicine: what a % or ₱ off promo, and a bundle's share, start from.
  const ownKind = buyer === "government" ? "hospital" : (buyer ?? "patient");
  const ownPrice = (medicineId: number) =>
    prices.find((row) => row.medicineId === medicineId && row.kind === ownKind)?.amount ??
    prices.find((row) => row.medicineId === medicineId && row.kind === "patient")?.amount;
  const { share: bundleShare, name: bundleName } = await bundleSharesOf(db, input.items, today, division, ownPrice);
  const law = relief
    ? relief.kind === "senior"
      ? "Senior citizen: patient price, no VAT, 20% off (RA 9994)"
      : "PWD: patient price, no VAT, 20% off (RA 10754)"
    : "";

  const lines = input.items.map((item, index) => {
    const medicine = medicines.find((row) => row.id === item.medicineId);
    if (!medicine)
      throw new Refusal(
        400,
        "invalid",
        "That medicine isn't in the list any more.",
        `items.${index}.medicineId`,
      );
    const promo = promos.find((row) => row.medicineId === item.medicineId)?.amount;
    const offer = offers.get(item.medicineId);
    const found =
      item.priceKind === "promo"
        ? promo
        : item.priceKind === "offer"
          ? ((offer ? promoPrice(offer, ownPrice(item.medicineId)) : null) ?? undefined)
          : item.priceKind === "bundle"
            ? bundleShare.get(`${item.bundleId ?? 0}:${item.medicineId}`)
            : prices.find((row) => row.medicineId === item.medicineId && row.kind === item.priceKind)
              ?.amount;
    // A free line is given at no charge whatever its price.
    if (item.free)
      return {
        ...item,
        listPrice: found ?? 0,
        unitPrice: 0,
        reason: clean(item.reason) ?? "Free",
        free: true,
        relief: false,
      };
    // A cold-chain box: whatever price is typed on the order (Management's), its list or none.
    if (medicine.coldBox)
      return {
        ...item,
        listPrice: found ?? 0,
        unitPrice: Math.max(0, item.unitPrice ?? found ?? 0),
        reason: clean(item.reason) ?? "Cold-chain packaging",
        free: false,
        relief: false,
      };
    const listPrice = found;
    if (listPrice === undefined)
      throw new Refusal(
        400,
        "invalid",
        item.priceKind === "bundle"
          ? `${medicine.name}: that bundle isn't running for this Division, or the order doesn't hold the whole set. Add the bundle again.`
          : `${medicine.name} has no ${item.priceKind === "promo" ? "promo" : item.priceKind === "offer" ? "offer" : buyerLabel(item.priceKind)} price${item.priceKind === "offer" ? " running for this buyer" : ""}. Pick another price.`,
        `items.${index}.priceKind`,
      );
    const reason = clean(item.reason);
    if (relief) {
      // The lowest the law and the offers allow, worked out here, not typed. The law's price is
      // the patient price less VAT and 20% (Aryan, 17 Nov), whoever the buyer; the price picked
      // only when the medicine has no patient price.
      const patientPrice = prices.find(
        (row) => row.medicineId === item.medicineId && row.kind === "patient",
      )?.amount;
      const base = patientPrice ?? listPrice;
      const candidates: { price: number; kind: string; list: number; why: string }[] = [
        {
          price: reliefPrice(base, medicine.vat),
          kind: patientPrice !== undefined ? "patient" : item.priceKind,
          list: base,
          why: law,
        },
      ];
      if (promo !== undefined)
        candidates.push({ price: exVat(promo, medicine.vat), kind: "promo", list: promo, why: `Promo, no VAT (the law: not both)` });
      if (quoted && item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice < listPrice) {
        if (!reason)
          throw new Refusal(
            400,
            "invalid",
            `Say why ${medicine.name} is given below the ${buyerLabel(item.priceKind)} price.`,
            `items.${index}.reason`,
          );
        candidates.push({ price: exVat(item.unitPrice, medicine.vat), kind: item.priceKind, list: listPrice, why: `No VAT · ${reason}` });
      }
      const was = keptRelief?.get(item.medicineId);
      if (was && item.unitPrice === was.unitPrice)
        candidates.push({ price: was.unitPrice, kind: was.priceKind, list: was.listPrice, why: was.reason ?? law });
      const best = candidates.reduce((low, one) => (one.price < low.price ? one : low));
      return {
        ...item,
        priceKind: best.kind,
        listPrice: best.list,
        unitPrice: best.price,
        reason: best.why,
        free: false,
        relief: true,
      };
    }
    // A patient's order takes the patient's price, or another price with its reason (Aryan, 29 Nov,
    // decision 11: "why say the distributor price separately? We give the patient some other price:
    // it goes in Other price, and only there a reason must be written"). The Distributor, Doctor,
    // Hospital and Drugstore lists aren't a patient's: a line sent at one of them is read against
    // the patient's price, as an other price, and needs its reason. A running promo or offer
    // carries its own reason, as before.
    if (patient && !["patient", "promo", "offer", "bundle", ...(website ? ["website"] : [])].includes(item.priceKind)) {
      const patientList = prices.find((row) => row.medicineId === item.medicineId && row.kind === "patient")?.amount;
      const given = item.unitPrice ?? listPrice;
      const other = patientList === undefined || given !== patientList;
      if (other && !reason)
        throw new Refusal(
          400,
          "invalid",
          patientList === undefined
            ? `${medicine.name} has no patient price: say why it is given at ${peso(given)} (Other price).`
            : `${medicine.name}: a patient pays the patient's price, ${peso(patientList)}. For ${peso(given)}, use Other price and say why.`,
          `items.${index}.reason`,
        );
      return {
        ...item,
        priceKind: patientList === undefined ? item.priceKind : "patient",
        listPrice: patientList ?? listPrice,
        unitPrice: given,
        reason: other ? reason : null,
        free: false,
        relief: false,
      };
    }
    // Sold in a bundle: its share of the set's price, worked out here (never typed).
    if (item.priceKind === "bundle")
      return {
        ...item,
        listPrice: Math.round(ownPrice(item.medicineId) ?? listPrice),
        unitPrice: listPrice,
        reason: bundleName.get(item.bundleId ?? 0) ?? "Bundle",
        free: false,
        relief: false,
        bundleId: item.bundleId ?? null,
      };
    const unitPrice = item.unitPrice ?? listPrice;
    // A website's line at the price of the offer running for the website: the offer is the reason.
    if (website && item.priceKind === "website" && offer && unitPrice !== listPrice && unitPrice === promoPrice(offer, listPrice))
      return {
        ...item,
        listPrice,
        unitPrice,
        reason: offer.name,
        free: false,
        relief: false,
        offerId: offer.id,
      };
    // Bought at an offer's price: the offer is the reason.
    if (item.priceKind === "offer" && offer && unitPrice === listPrice)
      return {
        ...item,
        listPrice,
        unitPrice,
        reason: offer.name,
        free: false,
        relief: false,
        offerId: offer.id,
      };
    if (unitPrice !== listPrice && !reason)
      throw new Refusal(
        400,
        "invalid",
        `Say why ${medicine.name} is given ${unitPrice < listPrice ? "below" : "above"} the ${buyerLabel(item.priceKind)} price.`,
        `items.${index}.reason`,
      );
    return {
      ...item,
      listPrice,
      unitPrice,
      reason: unitPrice !== listPrice ? reason : null,
      free: false,
      relief: false,
    };
  });
  // The offers' free pieces, worked out here (never typed); not with an SC/PWD price (the law:
  // the discount or a promo, never both).
  const priced = lines.map((line) => ({
    ...line,
    offerId: ("offerId" in line ? line.offerId : null) as number | null,
    bundleId: (line.priceKind === "bundle" ? (line.bundleId ?? null) : null) as number | null,
  }));
  return relief ? priced : withOfferLines(priced, offers);
}

/** A quotation's lines (docs/PLAN.md 38), priced by the order's own rules so a quotation and the
 *  order made from it can never disagree: each medicine at one of its list prices, or another rate
 *  with its reason; a running offer's free pieces by themselves. No senior / PWD relief: a
 *  quotation is a business's. */
/** How the company's order numbers start: its own short code ("2MG-500123", "GM-500001"). Every
 *  company's said "2MG-" before (the audit of 22 Dec 2026, H4); ours are unchanged. */
export const orderPrefix = (): string => `${ownCompanyCode().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "2MG"}-`;

export const quotedLines = (db: Runner, items: OrderItemInput[], today: string, buyer: CustomerKind) =>
  checkedLines(db, { customerId: 0, items }, today, null, false, undefined, buyer, false);

/** A price with its VAT taken out (a 12% medicine); a VAT-exempt one as it is. */
export const exVat = (price: number, vat: Vat) => (vat === "vat12" ? Math.round(price / 1.12) : price);

/** An order's SC/PWD relief: on any order whose buyer shows a senior citizen's or PWD's ID
 *  (Aryan, 17 Nov), with its number (and the name on it) for the invoice. */
export async function checkedRelief(
  input: { relief?: OrderRelief | null },
  needId: boolean,
): Promise<OrderRelief | null> {
  const relief = input.relief;
  if (!relief) return null;
  const idNo = clean(relief.idNo);
  if (needId && !idNo)
    throw new Refusal(
      400,
      "invalid",
      relief.kind === "senior" ? "Type their OSCA ID number." : "Type their PWD ID number.",
      "relief.idNo",
    );
  return { kind: relief.kind, idNo, name: clean(relief.name) };
}

/** Places an order. A MedRep's waits for Management; Management's own goes straight on. */
/** The MedReps a team lead (any of theirs) or Management (anyone) places orders for. */
/** Whose order an account may raise (the old Getmeds hub's rule, kept 9 Dec 2026): a MedRep for any
 *  colleague, a MedRep or a team lead (covering one on leave, out on call, sharing a territory); a
 *  team lead or head for the people under them; Management and the Admin for anyone. Never anonymous:
 *  the order keeps who raised it (`raised_by`), and both see it and follow it. */
export const forWhom = (me: Me): SQL =>
  me.role === "medrep"
    ? sql`p.id <> ${me.id}`
    : me.role === "team_lead" || me.role === "manager"
    ? sql`p.id in (with recursive team as (select id from person where id = ${me.id}
        union all select q.id from person q join team t on q.reports_to = t.id) select id from team)`
    : ORDER_ALL_ROLES.includes(me.role)
      ? sql`true`
      : sql`false`;

/** The Division a form sends: one of the sales tracker's channels (a hub word is read as its
 *  channel, for a page still open from before); anything else is refused. */
export function divisionPicked(typed: string | null | undefined): string | null {
  const said = clean(typed);
  if (!said) return null;
  const division = divisionOf(said);
  if (!division) throw new Refusal(400, "invalid", "Pick the Division from the list.", "division");
  return division;
}

/** A person's seats' Divisions (migration 0114), the main seat's first: `who` is their id. */
/**
 * The Divisions and Sub-divisions an account orders in (27 Nov: from the tree in the Admin): one per
 * seat it holds today (its own seats first; a cover of a vacant MedRep seat too, never a lead seat's
 * cover), each seat's Division with the Division's fixed Sub-division, else the seat's team or place
 * (a CRR's "CRR", "HOS | Pasay"'s "PASAY"). With no seat: their channel's Division, area and title.
 */
export async function assignmentsOf(db: Runner, personId: number, today = todayManila()): Promise<OrderAssignment[]> {
  let found = await rows<{ division: string | null; area: string | null; seat: string | null; team: string | null }>(
    db,
    sql`select seat_division(s.id) as division, a.name as area, s.title as seat, u.name as team
      from seat_holder h join seat s on s.id = h.seat_id and s.active join org_unit u on u.id = s.unit_id
      left join area a on a.id = s.area_id
      where h.person_id = ${personId} and ${inForce("h", today)} and (h.kind = 'holder' or not s.lead)
      order by (h.kind = 'holder') desc, s.lead desc, h.starts_on, h.id`,
  );
  if (!found.length)
    found = await rows(
      db,
      sql`select ch.division, a.name as area, p.title as seat, null::text as team
        from person p left join channel ch on ch.id = p.channel_id left join area a on a.id = p.area_id where p.id = ${personId}`,
    );
  const out: OrderAssignment[] = [];
  for (const one of found) {
    const division = divisionOf(one.division);
    if (!division) continue;
    const subDivision = divisionRule(division, false)?.sub || subDivisionOfArea(division, one.area, one.seat);
    if (out.some((had) => had.division === division && had.subDivision === subDivision)) continue;
    out.push({ division, subDivision, area: one.area, seat: one.seat, team: one.team });
  }
  return out;
}

/** What the order form's General part offers: the account's (or, for a lead, their MedRep's). */
export async function orderAssignments(db: Database, me: Me, medrepId: number | null): Promise<{ assignments: OrderAssignment[] }> {
  if (medrepId && medrepId !== me.id) await pickedMedrep(db, me, medrepId);
  return { assignments: await assignmentsOf(db, medrepId || me.id) };
}

export const seatDivisionsSql = (who: SQL, today: string) => sql`(select array_agg(seat_division(dh.seat_id)
    order by (dh.kind = 'holder') desc, ds.lead desc, dh.starts_on, dh.id)
  from seat_holder dh join seat ds on ds.id = dh.seat_id and ds.active
  where dh.person_id = ${who} and ${inForce("dh", today)})`;

export async function pickedMedrep(db: Database, me: Me, medrepId: number) {
  const [found] = await rows<{ id: number; channelId: number | null }>(
    db,
    sql`select p.id::int as id, p.channel_id::int as "channelId" from person p
      where p.id = ${medrepId} and p.active and p.role in ('medrep', 'team_lead') and ${forWhom(me)}`,
  );
  if (!found) throw new Refusal(400, "invalid", "Pick a MedRep or team lead from the list.", "medrepId");
  return found;
}

/** Whom this person may place an order for, and the MedRep who looks after the customer. */
export async function orderForList(
  db: Database,
  me: Me,
  customerId: number | null,
): Promise<OrderForList> {
  // The Online desk raises its own orders only (as the hub).
  if (me.role === "online") return { can: false, medreps: [], suggested: null };
  const today = todayManila();
  const found = await rows<Omit<OrderForList["medreps"][number], "divisions"> & { seatDivisions: string[] | null }>(
    db,
    sql`select p.id::int as id, p.name, a.name as area, ch.code as channel, ch.division, seat.login, seat.team,
        ${seatDivisionsSql(sql`p.id`, today)} as "seatDivisions" from person p
      left join area a on a.id = p.area_id left join channel ch on ch.id = p.channel_id
      left join lateral (select s.login, u.name as team from seat_holder h join seat s on s.id = h.seat_id and s.active
        join org_unit u on u.id = s.unit_id where h.person_id = p.id and h.kind = 'holder' and ${inForce("h", today)}
        order by h.starts_on, h.id limit 1) seat on true
      where p.active and p.role in ('medrep', 'team_lead') and p.id <> ${me.id} and ${forWhom(me)} order by seat.team nulls last, p.name`,
  );
  // Each MedRep's own Divisions: the order picked for them carries one of theirs.
  const medreps = found.map(({ seatDivisions, ...rep }) => ({
    ...rep,
    divisions: divisionsOf(seatDivisions, rep.division),
    division: divisionsOf(seatDivisions, rep.division)[0] ?? null,
  }));
  // A MedRep's own order stays theirs: the customer's MedRep is never put in for them.
  const [suggested] = customerId && me.role !== "medrep"
    ? await rows<{ id: number }>(
        db,
        sql`select p.id::int as id from customer c join person p on p.area_id = c.area_id and p.role = 'medrep' and p.active
          where c.id = ${customerId} limit 1`,
      )
    : [];
  return {
    can: medreps.length > 0,
    medreps,
    suggested: suggested && medreps.some((rep) => rep.id === suggested.id) ? suggested.id : null,
  };
}

/** What a new order for a customer starts with (29 Nov, the walk's flow ideas: the form asked again
 *  what the last order said, about six presses, and its "Usual" terms read the customer's file while
 *  the last order said cash on delivery): the customer's last order this person may see (its payment
 *  terms, source, doctor and type), and the payment terms this person uses most, for the top of the
 *  list. Only read: every one of them can be changed on the form. */
export async function orderUsual(db: Database, me: Me, customerId: number | null): Promise<OrderUsual> {
  const [last] = customerId
    ? await rows<{
        code: string;
        placedOn: string;
        paymentTerm: string | null;
        terms: "advance" | "cod" | "days";
        source: string | null;
        type: OrderType | null;
        doctorId: number | null;
        doctorName: string | null;
        id: number;
        deliveryAddress: string | null;
        receiver: string | null;
        receiverPhone: string | null;
        note: string | null;
      }>(
        db,
        sql`${team(me)} select o.id::int as id, o.delivery_address as "deliveryAddress", o.receiver,
            o.receiver_phone as "receiverPhone", o.note, o.code, to_char(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila', 'YYYY-MM-DD') as "placedOn",
            o.payment_term as "paymentTerm", o.payment_terms as terms, o.source, o.order_type as type,
            d.id::int as "doctorId", d.name as "doctorName"
          from sales_order o left join customer d on d.id = o.doctor_id and d.kind = 'doctor' and d.active
          where o.customer_id = ${customerId} and o.status not in ('draft', 'cancelled') and ${seen(me)}
          order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit 1`,
      )
    : [];
  const mine = await rows<{ term: string }>(
    db,
    sql`select o.payment_term as term from sales_order o
      where (o.medrep_id = ${me.id} or o.raised_by = ${me.id}) and coalesce(o.payment_term, '') <> ''
        and o.status not in ('draft', 'cancelled') and o.created_at > now() - interval '180 days'
      group by o.payment_term order by count(*) desc, max(o.created_at) desc limit 4`,
  );
  // The senior citizen's or PWD's ID on their last such order (4 Dec, the team's feedback: "so that we
  // won't ask an existing client their ID every time they order"): the form fills it again. Read
  // only where the order itself may be seen, as the ID number is on it.
  const [relief] = customerId
    ? await rows<{ kind: "senior" | "pwd"; idNo: string; name: string | null; code: string }>(
        db,
        sql`${team(me)} select o.relief_kind as kind, o.relief_id_no as "idNo", o.relief_name as name, o.code
          from sales_order o
          where o.customer_id = ${customerId} and o.relief_kind is not null and coalesce(o.relief_id_no, '') <> ''
            and o.status not in ('draft', 'cancelled') and ${seen(me)}
          order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit 1`,
      )
    : [];
  // Read only by someone who may see the customer (anyone else: nothing to say).
  const letter = customerId
    ? await customerDetail(db, me, customerId).then(
        ({ customer }) => letterTermsOnFile(customer),
        () => null,
      )
    : null;
  // Its medicines, for "Repeat their last order" (12 Dec, the developer): the paid lines, as many
  // pieces and the same kind of price; a free line comes again by its promo, not copied.
  const items = last
    ? await rows<{ medicineId: number; qty: number; priceKind: string; name: string }>(
        db,
        sql`select i.medicine_id::int as "medicineId", i.qty, i.price_kind as "priceKind", m.name
          from order_item i join medicine m on m.id = i.medicine_id
          where i.order_id = ${last.id} and not i.free and i.bundle_id is null and m.active
          order by i.id`,
      )
    : [];
  return {
    last: last
      ? {
          items,
          deliveryAddress: last.deliveryAddress,
          receiver: last.receiver,
          receiverPhone: last.receiverPhone,
          note: last.note,
          code: last.code,
          placedOn: last.placedOn,
          paymentTerm: last.paymentTerm,
          terms: last.terms,
          source: last.source,
          type: last.type,
          doctor: last.doctorId && last.doctorName ? { id: last.doctorId, name: last.doctorName } : null,
        }
      : null,
    myTerms: mine.map((row) => row.term),
    letter,
    relief: relief ? { kind: relief.kind, idNo: relief.idNo, name: relief.name ?? "", from: relief.code } : null,
  };
}

/** A guarantee-letter patient whose file carries his letter's terms (some days, as a PAP case files
 *  him; the customer's `letter`, customers/service.ts): his own plain order starts on cash on
 *  delivery, not on the letter's terms (29 Nov, Aryan's answers). His way's words, or null. */
export const letterTermsOnFile = (customer: { paymentTerms: PaymentTerms; letter?: string | null }): string | null =>
  customer.paymentTerms === "days" ? (customer.letter ?? null) : null;

/** Keeps the order's lines as they stand now as its next version (1 = as placed). */
export const VERSION_LABEL: Record<OrderVersion["kind"], string> = {
  placed: "Placed",
  fixed: "Fixed by the MedRep",
  changed: "Changed by Management",
};

export async function saveVersion(
  tx: Runner,
  orderId: number,
  kind: "placed" | "fixed" | "changed",
  me: Me,
  why: string | null,
): Promise<void> {
  await tx.execute(
    sql`insert into order_version (order_id, n, kind, by_person, why, lines, total)
      select ${orderId}, coalesce((select max(n) from order_version where order_id = ${orderId}), 0) + 1, ${kind}, ${me.id}, ${why},
        coalesce((select jsonb_agg(jsonb_build_object(
            'medicineId', i.medicine_id, 'name', medicine_label(m.name, m.strength), 'qty', i.qty,
            'priceKind', i.price_kind, 'listPrice', i.list_price, 'unitPrice', i.unit_price::float8, 'reason', i.price_reason,
            'free', i.free, 'relief', i.relief) order by i.id)
          from order_item i join medicine m on m.id = i.medicine_id where i.order_id = ${orderId}), '[]'::jsonb),
        (select total from sales_order where id = ${orderId})`,
  );
}

/** A referral without its doctor (28 Nov, PLAN 31). */
export const NAME_THE_DOCTOR = "Name the doctor who sent them: a referral order always names its doctor.";

export async function placeOrder(
  db: Database,
  me: Me,
  input: OrderInput,
  options: PlaceOptions = {},
): Promise<number> {
  const { customer } = await customerDetail(db, me, input.customerId);
  const today = todayManila();
  if (input.expectedOn && input.expectedOn < today)
    throw new Refusal(400, "invalid", "The delivery date has passed.", "expectedOn");
  if (input.doctorId) {
    const [doctor] = await rows<{ kind: string }>(
      db,
      sql`select kind from customer where id = ${input.doctorId} and active`,
    );
    if (doctor?.kind !== "doctor")
      throw new Refusal(400, "invalid", "Pick a doctor from your doctors.", "doctorId");
  }
  if (input.source === REFERRAL_SOURCE && !input.doctorId) throw new Refusal(400, "invalid", NAME_THE_DOCTOR, "doctorId");

  // "Next refill" (29 Nov, decision 17): optional; a day from today, within a year, checked first.
  const nextRefill = input.nextRefill?.on
    ? { on: input.nextRefill.on, note: clean(input.nextRefill.note)?.slice(0, 200) ?? null }
    : null;
  if (nextRefill) checkRefillDay(nextRefill.on, "nextRefill.on");
  // A senior's or PWD's own order: its ID is typed on the form (a case's is on its papers).
  const relief = await checkedRelief(input, !options.reliefFromCase);
  // A patient buys (their own order, or one for one patient through a hospital or a doctor): the
  // patient's price, or another with its reason; the patients' offers (29 Nov, decision 11).
  const patientPrices =
    customer.kind === "patient" || (input.type ? isPatientType(input.type) : Boolean(input.patientOrder));
  const lines = await checkedLines(
    db,
    input,
    today,
    relief,
    Boolean(options.reliefFromCase),
    undefined,
    patientPrices ? "patient" : customer.kind,
    patientPrices,
    divisionPicked(input.division),
    Boolean(options.website),
  );
  // Made from an accepted quotation (docs/PLAN.md 38): checked before anything is written.
  const quotation = input.quotationId ? await quotationForOrder(db, me, input.quotationId, customer.id) : null;
  const division = divisionPicked(input.division);
  const deliveryFee = Math.max(0, Math.round(options.deliveryFee ?? 0));
  const total = lines.reduce((sum, line) => sum + lineAmount(line.qty, line.unitPrice), 0) + deliveryFee;

  // Management's own order is approved as it is placed, but a patient's waits for its
  // prescription (Aryan, 17 Nov: Rx whenever a patient buys): Management approves it once on file.
  // The order's type, picked first (Aryan, 19 Nov): a business's type is never a patient's own
  // order; Senior / PWD carries their ID; a patient's type for a hospital or a doctor is an order
  // for one patient.
  const type = input.type ?? null;
  if (type && !isPatientType(type) && customer.kind === "patient")
    throw new Refusal(400, "invalid", "A patient's order is Patient, Senior / PWD or Guarantee letter.", "type");
  // A guarantee letter is PAP's work (Aryan, 22 Nov): a seller hands the patient to PAP, who gets
  // the quotations and the letter and places the case's order (the sale stays the seller's). The
  // order form said so; the server refuses it too, so the form isn't the only guard.
  if (
    type === "gl" &&
    !options.leadId &&
    !options.creditTo &&
    ["medrep", "team_lead", "manager", "online"].includes(me.role) &&
    me.channel?.code !== "PAP"
  )
    throw new Refusal(
      403,
      "forbidden",
      "A guarantee letter is PAP's work: hand the patient to PAP (Hand to PAP on the order form). The sale stays yours.",
      "type",
    );
  if (type === "po" && !clean(input.customerPo))
    throw new Refusal(400, "invalid", "Type their PO number: it goes on the invoice.", "customerPo");
  if (type === "senior_pwd" && !relief)
    throw new Refusal(400, "invalid", "Say senior citizen or PWD, with their ID number.", "relief");
  if (type && type !== "senior_pwd" && relief && !options.reliefFromCase)
    throw new Refusal(400, "invalid", "The 20% off is for a Senior / PWD order: pick that type.", "type");
  const patientOrder =
    customer.kind !== "patient" && (type ? isPatientType(type) : Boolean(input.patientOrder));
  const patientBuys = customer.kind === "patient" || patientOrder;
  // Nothing skips Management (Aryan, 22 Nov): the Admin's own order waits for approval too.
  const manages = false as boolean;
  // Whose order it is: the MedRep who placed it; for one a team lead or Management places, the
  // MedRep they pick (one of the lead's own people), else the MedRep of the customer's area.
  const picked = input.medrepId && input.medrepId !== me.id ? await pickedMedrep(db, me, input.medrepId) : null;
  const [credited] = options.creditTo
    ? await rows<{ id: number; channelId: number | null }>(
        db,
        sql`select id::int as id, channel_id::int as "channelId" from person where id = ${options.creditTo} and active`,
      )
    : [];
  const [holder] = credited
    ? [credited]
    : picked
    ? [picked]
    : // A MedRep's and the Online desk's own orders are theirs; the agent is the Online channel's MedRep.
      me.role === "medrep" || me.role === "online" || !customer.areaId
      ? []
      : await rows<{ id: number; channelId: number | null }>(
          db,
          sql`select id::int as id, channel_id::int as "channelId" from person
            where area_id = ${customer.areaId} and role = 'medrep' and active order by id limit 1`,
        );
  const [own] = await rows<{ channelId: number | null }>(
    db,
    sql`select channel_id::int as "channelId" from person where id = ${me.id}`,
  );
  // Management's own order skips the queue, so it ships from the default warehouse.
  const [shipsFrom] = manages
    ? await rows<{ id: number }>(
        db,
        sql`select id::int as id from warehouse where active and kind = 'own' order by is_default desc, id limit 1`,
      )
    : [];
  // The Payment Terms the MedRep agreed with the customer ("PDC 30"), else the customer's own. A
  // guarantee-letter patient's file carries his letter's terms (the agency pays, on its claim): his
  // own plain order starts on cash on delivery (29 Nov, Aryan's answers), never on the letter's days.
  const paymentTerm = clean(input.paymentTerm);
  const letterPatient =
    !options.terms &&
    !paymentTerm &&
    type !== "gl" &&
    letterTermsOnFile(customer) !== null;
  const terms =
    options.terms ??
    (paymentTerm
      ? termsOfLabel(paymentTerm)
      : letterPatient
        ? { terms: "cod" as PaymentTerms, days: null }
        : { terms: customer.paymentTerms, days: customer.paymentDays });
  const personOf = async (personId: number) =>
    (
      await rows<{
        name: string;
        division: string | null;
        channelCode: string | null;
        channelId: number | null;
        area: string | null;
        areaId: number | null;
        role: string;
        title: string | null;
        seatDivisions: string[] | null;
      }>(
        db,
        // The division and area are the MedRep's whose order it is (a team lead ordering for Ryan
        // books it under Ryan's channel and area), else the placer's own.
        sql`select p.name, ch.division, ch.code as "channelCode", p.channel_id::int as "channelId", a.name as area,
            p.area_id::int as "areaId", p.role, p.title, ${seatDivisionsSql(sql`p.id`, today)} as "seatDivisions"
          from person p left join channel ch on ch.id = p.channel_id left join area a on a.id = p.area_id where p.id = ${personId}`,
      )
    )[0];
  const taker = await personOf(holder?.id ?? me.id);
  // The doctor's HQ (Aryan, 30 Nov: the HQ is the base): an order through a doctor counts for the
  // person who holds the HQ he sat in (one of his; the placer's when it is one of his, else his own),
  // whichever MedRep takes it; the Online desk keeps its own sales. The database's order_seat() gives
  // the order that HQ's seat.
  const doctorFor = input.doctorId ?? (customer.kind === "doctor" ? customer.id : null);
  const doctorArea =
    doctorFor && taker?.role !== "online" ? await orderDoctorHq(db, doctorFor, input.doctorAreaId, taker?.areaId ?? null) : null;
  const doctorHq = doctorArea && doctorFor ? ((await doctorHqs(db, doctorFor)).find((one) => one.areaId === doctorArea) ?? null) : null;
  // The order is the HQ person's (whose order it is); whoever took it stays as who placed it. An HQ
  // nobody holds keeps the taker, and the sale goes to the lead above the seat (order_seat()).
  const whoseId = doctorHq?.holderId ?? holder?.id ?? me.id;
  const placer = whoseId === (holder?.id ?? me.id) ? taker : await personOf(whoseId);
  const whoseChannel = doctorHq?.holderId ? (placer?.channelId ?? null) : (holder?.channelId ?? own?.channelId ?? null);
  // The order's Division starts as its person's own and may be any (Aryan, 19 Nov, evening: "the
  // MedRep's screen universal, as the hub's: a hospital MedRep who gets a prescription order
  // picks that Division and its fields follow"). Whatever its Division, the order counts for its
  // MedRep: their own lead and head, their channel, their target.
  // The doctors' channel (RX) names no Division: it is RX Business, as the sign-in reads it (28 Nov).
  const ownDivisions = divisionsOf(placer?.seatDivisions ?? null, placer?.division ?? CHANNEL_DIVISION[placer?.channelCode ?? ""] ?? null);
  // The order counts for the account it is placed from (26 Nov, the backend developer: "the General
  // part is the account's"; it replaces Aryan's 19 Nov "any other Division a pick away"): a seller,
  // or a lead for one of their people, orders in that account's Divisions; another Division's order
  // is placed from an account of that Division (Add another account, then switch). Management, the
  // Admin and the CEO still pick any.
  // An order through a doctor is his HQ person's, in their Division (30 Nov), whatever account took it.
  const hqPerson = Boolean(doctorHq?.holderId) && whoseId !== (holder?.id ?? me.id);
  if (!hqPerson && division && ownDivisions.length && !["management", "admin", "ceo"].includes(me.role) && !ownDivisions.includes(division))
    throw new Refusal(
      400,
      "invalid",
      `This account's orders count for ${ownDivisions.join(" or ")}. For ${division}, switch to an account of that Division.`,
      "division",
    );
  const orderDivision = hqPerson ? (ownDivisions[0] ?? division ?? null) : (division ?? ownDivisions[0] ?? null);
  // The Sub-division and Headquarter as the form sent them (the hub's rule, 19 Nov), else: their
  // own Division's from where they sit, as before; another Division's by the hub's rule (never the
  // person's own place on another Division's order, the hub's slip).
  const rule = divisionRule(orderDivision, type === "gl");
  // A seller's Sub-division is the account's, like the Division (27 Nov, the backend developer: "he is
  // a CRR already, it should be recorded"; "an account may handle several"): one of the account's
  // assignments for the order's Division (assignmentsOf), the one sent when it is among them, else
  // its first; a guarantee letter's fixed one. A place-less account's pick, and Management's, the
  // Admin's and the CEO's, stay as sent.
  const seller = !["management", "admin", "ceo"].includes(me.role) && orderDivision !== null && ownDivisions.includes(orderDivision);
  const mine = seller ? (await assignmentsOf(db, whoseId, today)).filter((one) => one.division === orderDivision) : [];
  const asked = clean(input.subDivision);
  const accountSub = !seller
    ? ""
    : type === "gl" && rule?.sub
      ? rule.sub
      : (mine.find((one) => one.subDivision && one.subDivision === asked)?.subDivision ??
        mine.find((one) => one.subDivision)?.subDivision ??
        rule?.sub ??
        "");
  // RX Business has no Sub-division; its Headquarter is the MedRep's own HQ (28 Nov, PLAN 31): the
  // order's MedRep's ("RX | TAFT" is TAFT), whatever the form sent, when RX Business is their own
  // Division; another Division's MedRep (an order the Admin books across) keeps what was sent.
  const subDivision = NO_SUB_DIVISION.includes(orderDivision ?? "")
    ? null
    : accountSub ||
      (clean(input.subDivision) ??
        (orderDivision && orderDivision === ownDivisions[0] && (placer?.area || placer?.title)
          ? subDivisionOfArea(orderDivision, placer?.area, placer?.title)
          : (rule?.sub ?? null)));
  const ownHq = rule?.ownHq && placer?.area && orderDivision !== null && ownDivisions.includes(orderDivision);
  // An order through a doctor names his HQ, whose person it counts for (30 Nov).
  const headquarter = doctorHq
    ? hqOf(doctorHq.area, doctorHq.holder)
    : ownHq && placer?.area
      ? hqOf(placer.area, placer.name)
      : (clean(input.headquarter) ?? (rule?.hq || null));
  const status: OrderStatus = manages ? afterApproval(terms.terms) : "pending_approval";

  return db.transaction(async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into sales_order (customer_id, medrep_id, raised_by, channel_id, status, payment_terms, payment_days, pay_by,
          delivery_address, receiver, receiver_phone, note, expected_on, customer_po, invoice_from, doctor_id, total, submitted_at,
          approved_at, approved_by, warehouse_id, lead_id, delivery_fee, division, sub_division, payment_term,
          no_proof_reason, no_proof_note, patient_order, patient_name, relief_kind, relief_id_no, relief_name,
          source, stock_reason, order_type, headquarter, no_rx_reason, gl_number, gl_amount, gl_set_by, gl_set_at, doctor_area_id, website)
        values (${customer.id}, ${whoseId}, ${me.id}, ${whoseChannel}, ${status},
          ${terms.terms}, ${terms.days}, ${("payBy" in terms ? terms.payBy : null) ?? null},
          ${clean(input.deliveryAddress) ?? withCity(customer.address, customer.city)},
          ${clean(input.receiver)}, ${clean(input.receiverPhone)}, ${clean(input.note)}, ${input.expectedOn || null}, ${clean(input.customerPo)}, ${OWN}, ${input.doctorId ?? null}, ${total}, now(),
          ${manages ? sql`now()` : null}, ${manages ? me.id : null}, ${shipsFrom?.id ?? null}, ${options.leadId ?? null}, ${deliveryFee},
          ${orderDivision}, ${subDivision || null}, ${paymentTerm},
          ${input.noProofReason ?? null}, ${clean(input.noProofNote)}, ${patientOrder},
          ${patientOrder ? clean(input.patientName) : null},
          ${relief?.kind ?? null}, ${relief?.idNo ?? null}, ${relief?.name ?? null},
          ${input.source ?? null}, ${clean(input.stockReason)}, ${type}, ${headquarter}, ${clean(input.noRxReason)},
          ${clean(input.glNumber)}, ${input.glAmount ?? null},
          ${clean(input.glNumber) || input.glAmount != null ? me.id : null}, ${clean(input.glNumber) || input.glAmount != null ? sql`now()` : null},
          ${doctorArea}, ${Boolean(options.website)})
        returning id::int as id`,
    );
    const id = made?.id as number;
    await tx.execute(
      sql`with next as (update counter set value = value + 1 where name = 'order' returning value)
        update sales_order set code = ${orderPrefix()} || (500000 + next.value)::text from next where sales_order.id = ${id}`,
    );
    for (const line of lines)
      await tx.execute(
        sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price, price_reason, relief, free, offer_id, bundle_id)
          values (${id}, ${line.medicineId}, ${line.qty}, ${line.priceKind}, ${line.listPrice}, ${line.unitPrice}, ${line.reason}, ${line.relief}, ${line.free}, ${line.offerId ?? null}, ${line.bundleId ?? null})`,
      );
    // The order as it was placed: its first version, kept whatever is changed after.
    await saveVersion(tx, id, "placed", me, null);
    await logEvent(
      tx,
      id,
      me,
      "status",
      manages
        ? `${me.name} placed this order. It skips the approval queue.`
        : options.leadId
          ? `${me.name} placed this order from the Online case.`
          : `${me.name} placed this order. It waits for Management's approval.`,
      "created",
    );
    if (manages) await logEvent(tx, id, me, "status", "Approved when placed.", "approved");
    // "Next refill" typed on the form (Aryan, 29 Nov, decision 17): the customer's refill, set by
    // hand by the one who placed it (never suggested); it shows on their page, My doctors, the route
    // and the seller's refills (decision 9: whoever sold the last order).
    if (nextRefill) {
      await keepRefill(tx, me, customer.id, nextRefill, "nextRefill.on");
      await logEvent(
        tx,
        id,
        me,
        "note",
        `Next refill: ${new Date(`${nextRefill.on}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}${nextRefill.note ? ` (${nextRefill.note})` : ""}, set by ${me.name}.`,
      );
    }
    // A bidding order may say which award it delivers (19 Nov): the tender keeps it as its order.
    if (input.tenderId) {
      const [linked] = await rows<{ step: string; code: string }>(
        tx,
        sql`update tender set order_id = ${id}, updated_at = now()
          where id = ${input.tenderId} and agency_id = ${customer.id} and order_id is null and step in ('won', 'contract')
          returning step, code`,
      );
      if (!linked) throw new Refusal(400, "invalid", "That award isn't this customer's, or it already has its order.", "tenderId");
      const [placedCode] = await rows<{ code: string }>(tx, sql`select code from sales_order where id = ${id}`);
      await tx.execute(
        sql`insert into tender_event (tender_id, step, note, by_person)
          values (${input.tenderId}, ${linked.step}, ${`Order ${placedCode?.code ?? ""} placed for this award`}, ${me.id})`,
      );
      await logEvent(tx, id, me, "note", `Delivers the award of tender ${linked.code}.`);
    }
    if (options.inside) await options.inside(tx, id);
    // The quotation becomes "ordered" and its papers (their PO) go onto the order, in this same step.
    if (quotation) await tieQuotationToOrder(tx, me, id, quotation);
    // On along the line, by the switch at the top of the order form.
    await routeOrder(
      tx,
      me,
      id,
      options.leadId ? { management: options.toManagement ?? false, finance: true } : input.checks,
    );
    return id;
  });
}

/** A customer's address with their city after it, unless the address already ends with it
 *  ("2772 Roxas Blvd, Pasay" stays as it is). */
export function withCity(address: string | null, city: string | null): string | null {
  if (!address) return city || null;
  if (!city || address.toLowerCase().trimEnd().endsWith(city.toLowerCase())) return address;
  return `${address}, ${city}`;
}
