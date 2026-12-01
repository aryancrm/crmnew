// Team figures, titled as the menu names the page, and Dispatch's packing and shipping in two
// columns (29 Nov, the office pages' check: "Packed or shipped 66" was 33 orders counted twice).
import { describe, expect, it } from "vitest";
import { doneColumns, figuresTitle } from "./report";

const figures = { done: 66, packed: 33, shipped: 33 };

describe("Team figures", () => {
  it("is titled as the menu names it", () => {
    expect(figuresTitle("dispatch", true)).toBe("Team figures");
    expect(figuresTitle("management", false)).toBe("Management team figures");
  });

  it("says Dispatch's packed and shipped apart, and the other desks' one step as before", () => {
    expect(doneColumns("dispatch").map((one) => [one.word, one.of(figures)])).toEqual([
      ["Packed", 33],
      ["Shipped", 33],
    ]);
    expect(doneColumns("management").map((one) => [one.word, one.of(figures)])).toEqual([["Approved", 66]]);
    expect(doneColumns("finance").map((one) => [one.word, one.of(figures)])).toEqual([["Let go to Dispatch", 66]]);
  });
});
