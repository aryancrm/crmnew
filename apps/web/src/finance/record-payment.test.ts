// What the Record payment window says of the amount typed before anything is saved (Aryan, 29 Nov:
// "I wrote a smaller amount than the invoice, and the software asked me nothing"): the whole; a part,
// said plainly, asking what happens to the rest (a guarantee letter may let it go, any other order
// keeps it owed); more than still owed, stopped with how much more.
import { describe, expect, it } from "vitest";
import { paymentSays } from "./parts";

describe("the Record payment window's words", () => {
  it("says a part payment plainly and asks what happens to the rest: a letter's two ways, any other's one", () => {
    expect(paymentSays(2587080, 200000, true)).toEqual({
      kind: "part",
      asks: true,
      left: 2387080,
      words: "₱2,000.00 of ₱25,870.80 still owed: a part payment.",
      choices: ["owed", "let_go"],
    });
    expect(paymentSays(2587080, 200000, false)).toMatchObject({ kind: "part", asks: true, left: 2387080, choices: ["owed"] });
  });

  it("stops more than still owed, saying how much more", () => {
    expect(paymentSays(100000, 125000, false)).toEqual({
      kind: "over",
      asks: false,
      more: 25000,
      words: "₱250.00 more than still owed: check the amount.",
    });
  });

  it("asks nothing of the whole amount, and lets only a letter's rest go with nothing received now", () => {
    expect(paymentSays(100000, 100000, true)).toEqual({ kind: "whole", asks: false });
    expect(paymentSays(100000, 0, false)).toEqual({ kind: "none", asks: false });
    expect(paymentSays(100000, 0, true)).toMatchObject({
      kind: "part",
      words: "Nothing received now: ₱1,000.00 still owed.",
      choices: ["let_go"],
    });
    expect(paymentSays(100000, Number.NaN, false)).toEqual({ kind: "none", asks: false });
  });
});
