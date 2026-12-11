// What a promo makes a piece cost, and how a bundle's price is shared out over its medicines: one
// rule for the order form and the server, so the two never disagree (12 Dec 2026, the developer:
// Finance's promos and bundles, each for its Divisions, as ovio has them).

export type PromoKind = "free_goods" | "special_price" | "percent" | "amount_off";

export const PROMO_KINDS: { key: PromoKind; label: string }[] = [
  { key: "percent", label: "% off" },
  { key: "amount_off", label: "₱ off each piece" },
  { key: "special_price", label: "Special price" },
  { key: "free_goods", label: "Buy X Take Y" },
];

type PromoLike = {
  kind?: PromoKind | null;
  take: number;
  price: number | null;
  percentBp?: number | null;
  amountOff?: number | null;
};

/** The kind of a promo kept before kinds were named: Buy X Take Y when it gives pieces, else its price. */
export const promoKindOf = (promo: PromoLike): PromoKind => promo.kind ?? (promo.take > 0 ? "free_goods" : "special_price");

/** Centavos one piece costs with the promo, from the buyer's own price (`base`); null when the promo
 *  sets no price of its own (Buy X Take Y without one: the buyer's price, plus the free pieces). */
export function promoPrice(promo: PromoLike, base: number | null | undefined): number | null {
  switch (promoKindOf(promo)) {
    case "special_price":
      return promo.price;
    case "percent":
      return base == null || !promo.percentBp ? null : Math.round((base * (10000 - promo.percentBp)) / 10000);
    case "amount_off":
      return base == null || !promo.amountOff ? null : Math.max(0, base - promo.amountOff);
    default:
      return promo.price;
  }
}

/** What a promo is, in a few words: "10% off", "₱5.00 off", "Buy 2 Take 1", "Special price". */
export function promoWords(promo: PromoLike & { buy: number }): string {
  switch (promoKindOf(promo)) {
    case "percent":
      return `${((promo.percentBp ?? 0) / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 })}% off`;
    case "amount_off":
      return `₱${((promo.amountOff ?? 0) / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} off`;
    case "free_goods":
      return `Buy ${promo.buy} Take ${promo.take}`;
    default:
      return "Special price";
  }
}

/** For the Divisions it was given to; none given: every Division. */
export const forDivision = (divisions: readonly string[] | null | undefined, division: string | null | undefined) =>
  !divisions || divisions.length === 0 || (division != null && divisions.includes(division));

/**
 * A bundle's price for one set shared over its medicines by what each would cost at the buyer's own
 * price (`weights`: centavos for that medicine's pieces in one set), in whole centavos that add up to
 * the set's price exactly. Returns each medicine's share for one set.
 */
export function bundleShares(price: number, weights: number[]): number[] {
  const total = weights.reduce((sum, one) => sum + Math.max(0, one), 0);
  const raw = weights.map((one) => (total > 0 ? (price * Math.max(0, one)) / total : price / weights.length));
  const shares = raw.map(Math.floor);
  let left = price - shares.reduce((sum, one) => sum + one, 0);
  const order = raw.map((one, at) => ({ at, rest: one - Math.floor(one) })).sort((a, b) => b.rest - a.rest);
  for (const { at } of order) {
    if (left <= 0) break;
    shares[at] = (shares[at] ?? 0) + 1;
    left -= 1;
  }
  return shares;
}
