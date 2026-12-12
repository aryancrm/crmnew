import { describe, expect, it } from "vitest";
import { COUNTRIES, readPhone, writePhone } from "./phone-input";

const ph = COUNTRIES.find((c) => c.code === "PH")!;
const sg = COUNTRIES.find((c) => c.code === "SG")!;

describe("phone with its country", () => {
  it("keeps a Philippine number the way it was stored", () => {
    expect(writePhone(ph, "9171234567")).toBe("0917 123 4567");
    expect(writePhone(ph, "09171234567")).toBe("0917 123 4567");
    expect(writePhone(ph, "288255236")).toBe("(02) 8825 5236");
    expect(readPhone("0917 123 4567")).toMatchObject({ country: { code: "PH" }, digits: "9171234567" });
    expect(readPhone("+63 917 123 4567")).toMatchObject({ country: { code: "PH" }, digits: "9171234567" });
  });
  it("writes another country's with its code", () => {
    expect(writePhone(sg, "81234567")).toBe("+65 8123 4567");
    expect(readPhone("+65 8123 4567")).toMatchObject({ country: { code: "SG" }, digits: "81234567" });
    expect(readPhone("+852 5123 4567").country.code).toBe("HK");
    expect(readPhone("+1 604 555 0123").country.code).toBe("US");
    expect(writePhone(sg, "")).toBe("");
  });
});
