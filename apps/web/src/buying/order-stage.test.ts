// Where a purchase order stands, in one word, the same on its page, the lists, the vendor's page
// and Purchases' "Latest" (7 Dec): received and billed in full, it says what is left to pay, and
// "Paid" only once every bill on it is.
import { describe, expect, it } from "vitest";
import { orderStage } from "./shared";

const row = (over: Partial<Parameters<typeof orderStage>[0]>) =>
  ({ status: "issued", received: "none", billed: "none", dueDate: null, paid: null, ...over }) as Parameters<typeof orderStage>[0];
const word = (over: Partial<Parameters<typeof orderStage>[0]>) => orderStage(row(over), "2026-12-07").word;

describe("a purchase order's stage", () => {
  it("follows the goods first, then the bill, then the money", () => {
    expect(word({ status: "draft" })).toBe("Draft");
    expect(word({})).toBe("Ordered");
    expect(word({ dueDate: "2026-12-01" })).toBe("Late");
    expect(word({ received: "partial" })).toBe("Part received");
    expect(word({ received: "full" })).toBe("To bill");
    expect(word({ received: "full", billed: "full", paid: "none" })).toBe("Billed · to pay");
    expect(word({ received: "full", billed: "full", paid: "partial" })).toBe("Billed · part paid");
    expect(word({ received: "full", billed: "full", paid: "full" })).toBe("Paid");
  });

  it("an old order whose bills were never tied to it says Billed, and a cancelled one Cancelled", () => {
    expect(word({ received: "full", billed: "full", paid: null })).toBe("Billed");
    expect(word({ status: "cancelled", received: "full", billed: "full", paid: "full" })).toBe("Cancelled");
  });
});
