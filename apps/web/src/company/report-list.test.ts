// The Reports page's list (docs/PLAN.md 39): each report said once, and the search finds a report
// by the words people say, not only by its exact name.

import { describe, expect, it } from "vitest";
import { pagesFor, readyFor, searchWords } from "./report-list";

describe("the Reports page's list", () => {
  it("says each report once: no two with one name, one address or one star", () => {
    const all = [...pagesFor("ceo"), ...readyFor(["orders", "lines", "invoices", "payments", "customers", "medicines", "visits", "enquiries", "purchases"])];
    for (const part of ["name", "to", "key"] as const) {
      const said = all.map((one) => one[part].toLowerCase());
      expect(said.filter((one, at) => said.indexOf(one) !== at), part).toEqual([]);
    }
  });

  it("shows a desk only the ready-made reports its sources allow", () => {
    const some = readyFor(["orders"]);
    expect(some.length).toBeGreaterThan(0);
    expect(some.length).toBeLessThan(readyFor(["orders", "customers"]).length);
    expect(readyFor([])).toEqual([]);
  });

  it("searches by the words that matter: 'Top customers this month' looks for customers", () => {
    expect(searchWords("Top customers this month")).toEqual(["customers"]);
    expect(searchWords("sales by sellers")).toEqual(["sales", "by", "sellers"]);
    expect(searchWords("VAT")).toEqual(["vat"]);
    // Only filler typed: it is looked for as it is, never as nothing.
    expect(searchWords("top")).toEqual(["top"]);
    expect(searchWords("  ")).toEqual([]);
  });
});
