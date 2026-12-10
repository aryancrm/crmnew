import { describe, expect, it } from "vitest";
import { exactPrice, lineAmount, priceText, typedPrice } from "./price";

describe("an order line's price, up to 6 decimals (8 Dec 2026, as the old hub)", () => {
  it("rounds only the line: 240 × ₱158.33333 is ₱38,000.00, not ₱37,999.20", () => {
    expect(typedPrice("158.33333")).toBe(15833.333);
    expect(lineAmount(240, typedPrice("158.33333"))).toBe(3_800_000);
    expect(lineAmount(240, typedPrice("158.33"))).toBe(3_799_920);
    // SO-70707: 120 at the same rate is 19,000.00.
    expect(lineAmount(120, 15833.333)).toBe(1_900_000);
    expect(lineAmount(3, 1050.5)).toBe(3152); // half a centavo goes up, as Postgres rounds
    expect(lineAmount(0, 15833.333)).toBe(0);
  });

  it("reads a typed price and refuses a 7th decimal", () => {
    expect(typedPrice("₱1,250.5")).toBe(125050);
    expect(typedPrice("0.000001")).toBe(0.0001);
    expect(typedPrice("12")).toBe(1200);
    expect(Number.isNaN(typedPrice("1.1234567"))).toBe(true);
    expect(Number.isNaN(typedPrice("abc"))).toBe(true);
  });

  it("shows a price with 2 decimals at least, up to 6", () => {
    expect(priceText(15833.333)).toBe("158.33333");
    expect(priceText(125050)).toBe("1250.50");
    expect(priceText(1200)).toBe("12.00");
    expect(exactPrice(15833.333300000001)).toBe(15833.3333);
  });
});
