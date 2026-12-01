// The order form's own work (29 Nov, the walk's flow ideas): the next delivery day, + and − by a pack,
// and the papers a sent-back order was sent back for.
import { DEFAULT_SCHEDULE } from "@2mg/api/work-time";
import { describe, expect, it } from "vitest";
import { nextDeliveryDay, packStep, papersAskedIn } from "./form-helps";

describe("the next delivery day", () => {
  it("is tomorrow on a working day, Monday after a Saturday, and skips a holiday", () => {
    // 28 Nov 2026 is a Saturday; 29 Nov a Sunday.
    expect(nextDeliveryDay("2026-11-26", DEFAULT_SCHEDULE, new Set())).toBe("2026-11-27");
    expect(nextDeliveryDay("2026-11-28", DEFAULT_SCHEDULE, new Set())).toBe("2026-11-30");
    expect(nextDeliveryDay("2026-11-29", DEFAULT_SCHEDULE, new Set())).toBe("2026-11-30");
    expect(nextDeliveryDay("2026-11-29", DEFAULT_SCHEDULE, new Set(["2026-11-30"]))).toBe("2026-12-01");
  });
});

describe("+ and − on a medicine", () => {
  it("move by a whole box of 30, and by one piece below a box", () => {
    expect(packStep(30, 30, true)).toBe(60);
    expect(packStep(60, 30, false)).toBe(30);
    expect(packStep(30, 30, false)).toBe(29);
    expect(packStep(45, 30, true)).toBe(60);
    expect(packStep(45, 30, false)).toBe(30);
    expect(packStep(10, 30, true)).toBe(30);
    expect(packStep(1, 30, false)).toBe(1);
  });
  it("move by one when the pack is one piece", () => {
    expect(packStep(3, 1, true)).toBe(4);
    expect(packStep(1, 1, false)).toBe(1);
  });
});

describe("the papers a sent-back order was sent back for", () => {
  it("reads them in Management's words", () => {
    expect(papersAskedIn("Please add the patient's ID, then place it again.")).toEqual(["valid_id"]);
    expect(papersAskedIn("mr1 walk test: please add the patient's ID")).toEqual(["valid_id"]);
    expect(papersAskedIn("Attach the PO photo")).toEqual(["po"]);
    expect(papersAskedIn("No prescription and no proof of payment")).toEqual(["prescription", "payment_proof"]);
    expect(papersAskedIn("Their senior citizen ID is missing")).toEqual(["senior_id"]);
    expect(papersAskedIn("Wrong delivery address")).toEqual([]);
    expect(papersAskedIn(null)).toEqual([]);
  });
});
