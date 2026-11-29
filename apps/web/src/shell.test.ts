// The way back over a page says where the page sits, never the page's own title a second time (29
// Nov, the office pages' check: "Speed" over Speed, "Calls" over Calls, "Shipments" over Shipments).
import { describe, expect, it } from "vitest";
import { trailShown } from "./shell";

describe("the way back's trail", () => {
  it("leaves out its last part when the page's title says the same", () => {
    expect(trailShown(["Speed"], "Speed")).toEqual([]);
    expect(trailShown(["Shipments"], "  Shipments ")).toEqual([]);
    expect(trailShown(["Messages", "To decide"], "To decide")).toEqual(["Messages"]);
    expect(trailShown(["Stopped orders", "On hold"], "on hold")).toEqual(["Stopped orders"]);
  });

  it("keeps it when the title says something else, or before the page has drawn its title", () => {
    expect(trailShown(["Medicines & stock"], "AbiraGet 250 mg")).toEqual(["Medicines & stock"]);
    expect(trailShown(["Confirmations by this login"], "My confirmations")).toEqual(["Confirmations by this login"]);
    expect(trailShown(["Calls"], null)).toEqual(["Calls"]);
    expect(trailShown([], "Speed")).toEqual([]);
  });
});
