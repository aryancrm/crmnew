import { describe, expect, it } from "vitest";
import { byMonthAndWay, howHeBuys, monthsUpTo } from "./doctor-months";

describe("a doctor's buying by month and way", () => {
  it("counts each month apart, his clinic's and his patients' apart, as Headquarters names the ways", () => {
    const months = monthsUpTo("2026-11-29", 6);
    expect(months).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    const rows = byMonthAndWay(
      [
        { dkey: "cus:1", day: "2026-10-04", total: 50000, way: "Doctor order" },
        { dkey: "cus:1", day: "2026-11-02", total: 7500, way: "Patient order referred by doctor" },
        { dkey: "cus:1", day: "2026-11-20", total: 1000, way: "PCSO" },
        { dkey: "cus:1", day: "2026-11-21", total: 999, way: "Walk-in" },
        { dkey: "cus:1", day: "2025-01-01", total: 5, way: "Doctor order" },
      ],
      months,
    ).get("cus:1");
    expect(rows?.[4]).toMatchObject({ month: "2026-10", dispense: 50000, dispenseOrders: 1, referral: 0 });
    expect(rows?.[5]).toMatchObject({ month: "2026-11", dispense: 0, referral: 8500, referralOrders: 2 });
    expect(howHeBuys(rows)).toEqual({ now: "referral", before: "dispense" });
    expect(howHeBuys(undefined)).toEqual({ now: "none", before: "none" });
  });
});
