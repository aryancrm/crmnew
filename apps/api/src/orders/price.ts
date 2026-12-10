// An order line's price keeps up to 6 decimals of a peso (8 Dec 2026, the user: "keep that", as the old
// Getmeds hub since 4 Dec): 240 × ₱158.33333 is ₱38,000.00, where 240 × ₱158.33 was ₱37,999.20 (Zoho
// SO-70707 keeps the rate as typed and rounds only the line). So a price is centavos with up to 4
// decimals (15833.3333), and each line's amount is rounded to a whole centavo once; every total, invoice
// and the books add those whole-centavo line amounts (order_item.amount, sales_return_line.amount).

/** Decimal places a price keeps, in centavos (4 = 6 of a peso). */
export const PRICE_PLACES = 4;
const SCALE = 10 ** PRICE_PLACES;

/** A price in centavos kept to its 4 decimals (no float dust: 15833.333300000001 → 15833.3333). */
export const exactPrice = (centavos: number) => Math.round(centavos * SCALE) / SCALE;

/** A line's amount in whole centavos: quantity × price, rounded once (half away from zero, as Postgres). */
export function lineAmount(qty: number, unitPrice: number): number {
  const exact = Math.round(qty * unitPrice * SCALE) / SCALE;
  return Math.sign(exact) * Math.round(Math.abs(exact));
}

/** A typed peso price ("158.33333", "₱1,250.5") in centavos, or NaN when it is no price or has more than 6 decimals. */
export function typedPrice(text: string): number {
  const clean = text.replace(/[₱,\s]/g, "");
  if (!/^\d+(\.\d{0,6})?$/.test(clean)) return Number.NaN;
  const [whole = "0", fraction = ""] = clean.split(".");
  // Digit by digit, so 158.33333 is exactly 15833.333 centavos.
  return exactPrice(Number(whole) * 100 + Number((fraction + "000000").slice(0, 6)) / 10_000);
}

/** A price in centavos as the peso text a price box shows: 2 decimals at least, up to 6 ("158.33333"). */
export function priceText(centavos: number): string {
  const pesos = exactPrice(centavos) / 100;
  const text = pesos.toFixed(6).replace(/0+$/, "");
  const [whole = "0", fraction = ""] = text.split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}
