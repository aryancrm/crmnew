// Calls say their days and times in plain words (29 Nov, the office pages' check: "11-29" over a
// day's count, "next 2026-12-03" beside a call).
import { describe, expect, it } from "vitest";
import { callWhen } from "./calls";

describe("a call's time", () => {
  it("is its time of day on one day's list, its day and time over more days", () => {
    expect(callWhen("2026-11-29 06:13", true, "2026-11-29")).toBe("6:13 AM");
    expect(callWhen("2026-11-29 12:00", true, "2026-11-29")).toBe("12:00 PM");
    expect(callWhen("2026-11-28 14:05", false, "2026-11-29")).toBe("28 Nov, 2:05 PM");
    expect(callWhen("2025-12-31 00:05", false, "2026-11-29")).toBe("31 Dec 2025, 12:05 AM");
  });
});
