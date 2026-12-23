import { describe, expect, it } from "vitest";
import { prcLabel } from "./words";

describe("a doctor's PRC number on screen", () => {
  it("says PRC once, whether or not the number was saved with the word", () => {
    expect(prcLabel("9900102")).toBe("PRC 9900102");
    expect(prcLabel("PRC 9900102")).toBe("PRC 9900102");
    expect(prcLabel("PRC-0098123")).toBe("PRC 0098123");
    expect(prcLabel("prc no. 123456")).toBe("PRC 123456");
    expect(prcLabel("  ")).toBeNull();
    expect(prcLabel(null)).toBeNull();
  });
});
