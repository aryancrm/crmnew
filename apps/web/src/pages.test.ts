import { describe, expect, it } from "vitest";
import { pageNumbers } from "./ui";

describe("the page buttons under a long list", () => {
  it("shows every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 3)).toEqual([1, 2, 3]);
  });

  it("keeps the first, the last and the ones beside this one, with … between", () => {
    expect(pageNumbers(1, 7)).toEqual([1, 2, "…", 7]);
    expect(pageNumbers(4, 7)).toEqual([1, "…", 3, 4, 5, "…", 7]);
    expect(pageNumbers(7, 7)).toEqual([1, "…", 6, 7]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, "…", 7]);
  });
});
