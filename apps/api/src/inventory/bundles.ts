// Finance's promos and bundles (12 Dec 2026, the developer: "in Finance, promos and bundles assigned to
// each Division, like ovio"). A promo is an offer on a medicine (inventory/offers.ts) of one kind, for
// the Divisions it is given to; a bundle is medicines sold together at one price for the set. Orders
// take them by themselves (orders/service.ts checkedLines), only in their Divisions.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { DIVISIONS } from "../orders/divisions";
import type { CatalogueBundle, Me, OfferInput, PromoBoard } from "../types";
import { addOffer, offerBuyerLabel, textArray } from "./offers";
import { addDays, todayManila } from "./rules";
import { day, type Runner } from "./service";

/** Who sets and ends promos and bundles: Finance, and those who set prices (Management, the CEO). */
export const PROMO_ROLES = ["finance", "management", "ceo"] as const;

/** May they set promos and bundles, by the company's access rules (allow(), without refusing)? */
const mayEdit = (me: Me) => {
  try {
    allow(me, PROMO_ROLES, "set promos and bundles");
    return true;
  } catch {
    return false;
  }
};

/** The bundles running today, each with its medicines (for the catalogue the order form reads). */
export async function runningBundles(db: Runner, today: string): Promise<CatalogueBundle[]> {
  const found = await rows<Omit<CatalogueBundle, "items">>(
    db,
    sql`select id::int as id, name, price::bigint::float8 as price, divisions, ${day("ends_on")} as "endsOn"
      from bundle where ended_at is null and starts_on <= ${today}::date and (ends_on is null or ends_on >= ${today}::date)
      order by lower(name), id`,
  );
  if (!found.length) return [];
  const items = await rows<{ bundleId: number; medicineId: number; qty: number }>(
    db,
    sql`select bundle_id::int as "bundleId", medicine_id::int as "medicineId", qty::int as qty from bundle_item
      where bundle_id in (${sql.join(found.map((one) => sql`${one.id}`), sql`, `)}) order by bundle_id, medicine_id`,
  );
  return found.map((one) => ({
    ...one,
    items: items.filter((item) => item.bundleId === one.id).map(({ medicineId, qty }) => ({ medicineId, qty })),
  }));
}

/** Finance's page: every promo and bundle running, coming, or ended in the last 90 days. */
export async function promoBoard(db: Runner, me: Me): Promise<PromoBoard> {
  const today = todayManila();
  const since = addDays(today, -90);
  const promos = await rows<PromoBoard["promos"][number] & { ended: boolean }>(
    db,
    sql`select o.id::int as id, o.medicine_id::int as "medicineId", m.name || coalesce(' ' || m.strength, '') as medicine,
        o.buyer_kind as "buyerKind", o.buy::int as buy, o.take::int as take, o.price::bigint::float8 as price,
        o.kind, o.percent_bp::int as "percentBp", o.amount_off::bigint::float8 as "amountOff", o.divisions,
        o.name, o.note, ${day("o.starts_on")} as "startsOn", ${day("o.ends_on")} as "endsOn", p.name as by,
        (o.ended_at is not null or coalesce(o.ends_on >= ${today}::date, true) = false) as ended
      from offer o join medicine m on m.id = o.medicine_id join person p on p.id = o.created_by
      where coalesce(o.ended_at::date, o.ends_on, ${today}::date) >= ${since}::date
      order by (o.ended_at is not null or coalesce(o.ends_on >= ${today}::date, true) = false), o.starts_on desc, o.id desc`,
  );
  const bundles = await rows<Omit<PromoBoard["bundles"][number], "state" | "items"> & { ended: boolean }>(
    db,
    sql`select b.id::int as id, b.name, b.price::bigint::float8 as price, b.divisions, b.note, ${day("b.starts_on")} as "startsOn",
        ${day("b.ends_on")} as "endsOn", p.name as by,
        (b.ended_at is not null or coalesce(b.ends_on >= ${today}::date, true) = false) as ended
      from bundle b join person p on p.id = b.created_by
      where coalesce(b.ended_at::date, b.ends_on, ${today}::date) >= ${since}::date
      order by (b.ended_at is not null or coalesce(b.ends_on >= ${today}::date, true) = false), b.starts_on desc, b.id desc`,
  );
  const items = bundles.length
    ? await rows<{ bundleId: number; medicineId: number; qty: number; medicine: string }>(
        db,
        sql`select i.bundle_id::int as "bundleId", i.medicine_id::int as "medicineId", i.qty::int as qty,
            m.name || coalesce(' ' || m.strength, '') as medicine
          from bundle_item i join medicine m on m.id = i.medicine_id
          where i.bundle_id in (${sql.join(bundles.map((one) => sql`${one.id}`), sql`, `)}) order by lower(m.name)`,
      )
    : [];
  const state = (ended: boolean, startsOn: string) => (ended ? "ended" : startsOn > today ? "later" : "now") as "now" | "later" | "ended";
  return {
    can: { edit: mayEdit(me) },
    today,
    divisions: [...DIVISIONS],
    promos: promos.map(({ ended, ...one }) => ({ ...one, buyerLabel: offerBuyerLabel(one.buyerKind), state: state(ended, one.startsOn) })),
    bundles: bundles.map(({ ended, ...one }) => ({
      ...one,
      state: state(ended, one.startsOn),
      items: items.filter((item) => item.bundleId === one.id).map(({ medicineId, qty, medicine }) => ({ medicineId, qty, medicine })),
    })),
  };
}

const cleanDivisions = (list: string[] | undefined) => {
  const out = [...new Set((list ?? []).map((one) => one.trim()).filter(Boolean))];
  const unknown = out.find((one) => !(DIVISIONS as readonly string[]).includes(one));
  if (unknown) throw new Refusal(400, "invalid", `"${unknown}" isn't a Division.`, "divisions");
  return out;
};

/** A promo on one or more medicines: one offer for each, all with the same terms. */
export async function addPromos(db: Database, me: Me, medicineIds: number[], input: OfferInput): Promise<number[]> {
  const ids = [...new Set(medicineIds)];
  if (!ids.length) throw new Refusal(400, "invalid", "Pick at least one medicine.", "medicineIds");
  const divisions = cleanDivisions(input.divisions);
  const made: number[] = [];
  for (const id of ids) made.push(await addOffer(db, me, id, { ...input, divisions }));
  return made;
}

export type BundleInput = {
  name: string;
  price: number;
  divisions?: string[];
  note?: string | null;
  startsOn: string;
  endsOn?: string | null;
  items: { medicineId: number; qty: number }[];
};

/** A bundle: two or more medicines at one price for the set, for its Divisions. */
export async function addBundle(db: Database, me: Me, input: BundleInput): Promise<number> {
  const items = input.items.filter((item) => item.qty > 0);
  if (new Set(items.map((item) => item.medicineId)).size !== items.length)
    throw new Refusal(400, "invalid", "A medicine is in the bundle twice: put it once with its quantity.", "items");
  if (items.length < 2) throw new Refusal(400, "invalid", "A bundle has at least two medicines.", "items");
  if (input.endsOn && input.endsOn < input.startsOn) throw new Refusal(400, "invalid", "The bundle can't end before it starts.", "endsOn");
  if (input.endsOn && input.endsOn < todayManila()) throw new Refusal(400, "invalid", "That end date has already passed.", "endsOn");
  const divisions = cleanDivisions(input.divisions);
  return db.transaction(async (tx) => {
    const known = await rows<{ id: number }>(
      tx,
      sql`select id::int as id from medicine where active and id in (${sql.join(items.map((item) => sql`${item.medicineId}`), sql`, `)})`,
    );
    if (known.length !== items.length) throw new Refusal(400, "invalid", "A medicine in the bundle isn't in the list any more.", "items");
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into bundle (name, price, divisions, note, starts_on, ends_on, created_by)
        values (${input.name.trim()}, ${input.price}, ${textArray(divisions)}, ${input.note?.trim() || null},
          ${input.startsOn}::date, ${input.endsOn ?? null}::date, ${me.id})
        returning id::int as id`,
    );
    const id = made?.id as number;
    for (const item of items)
      await tx.execute(sql`insert into bundle_item (bundle_id, medicine_id, qty) values (${id}, ${item.medicineId}, ${item.qty})`);
    return id;
  });
}

/** Ends a bundle now: orders placed from now on can't take it; those placed keep it. */
export async function endBundle(db: Database, me: Me, id: number): Promise<void> {
  const [one] = await rows<{ ended: boolean }>(db, sql`select ended_at is not null as ended from bundle where id = ${id}`);
  if (!one) throw new Refusal(404, "not_found", "No such bundle.");
  if (one.ended) return;
  await db.execute(sql`update bundle set ended_at = now(), ended_by = ${me.id} where id = ${id}`);
}
