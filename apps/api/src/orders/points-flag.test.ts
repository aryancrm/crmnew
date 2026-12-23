import { describe, expect, it } from "vitest";
import { findingsOf } from "./reading";

/** Management is told when an order is paid with points (the audit of 22 Dec 2026, H1). */
describe("the 'paid with points' line on Management's check", () => {
  const customer = { review: "ok", licenceExpired: false, kind: "hospital", terms: "advance", papers: [] } as never;
  const words = (used: number, total: number) =>
    findingsOf([], customer, undefined, { used, total }).filter((one) => /points/i.test(JSON.stringify(one)));

  it("says nothing when no points are used", () => {
    expect(words(0, 150_000)).toEqual([]);
  });
  it("says so when part is paid with points, and when all of it is", () => {
    expect(JSON.stringify(words(500, 150_000))).toMatch(/Paid with points/);
    expect(JSON.stringify(words(1_500, 150_000))).toMatch(/Paid in full with points/);
  });
});
