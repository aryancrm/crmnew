import { describe, expect, it } from "vitest";
import { termSteps } from "./term-preview";

const day = (d: string) => d;

describe("termSteps", () => {
  it("counts days from the delivery", () => {
    expect(termSteps("PDC 15", 100000, "2026-12-14", day)).toEqual([
      { when: "2026-12-29", amount: 100000, note: "post-dated cheque given on delivery, dated 15 days after" },
    ]);
    expect(termSteps("NET 30", 5000, "2026-12-14", day)?.[0]?.when).toBe("By 2027-01-13");
    expect(termSteps("90 Day", 5000, "2026-12-14", day)?.[0]?.when).toBe("By 2027-03-14");
    expect(termSteps("75 days", 5000, "", day)?.[0]?.when).toBe("By 75 days after delivery");
  });
  it("month ends, splits and the rest", () => {
    expect(termSteps("Due end of next month", 1, "2026-12-14", day)?.[0]?.when).toBe("By 2027-01-31");
    expect(termSteps("60% DP 40% UPON DEL", 10001, "2026-12-14", day)?.map((s) => s.amount)).toEqual([6001, 4000]);
    expect(termSteps("COD", 7, "2026-12-14", day)).toEqual([{ when: "On delivery, 2026-12-14", amount: 7 }]);
    expect(termSteps("Something else", 7, "", day)).toBeNull();
  });
});
