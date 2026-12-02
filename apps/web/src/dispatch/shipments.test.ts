// Shipments' tabs and Status column only where they say something (29 Nov, the office pages'
// check: "All 34" beside "Delivered 34", and a Status column saying "Delivered" on every row).
import { describe, expect, it } from "vitest";
import { shipmentTabs, statusColumn } from "./shipments";

describe("Shipments", () => {
  it("shows All only when it holds more than another tab does, or is the one open", () => {
    expect(shipmentTabs({ road: 0, delivered: 34, all: 34 }, "road")).toEqual(["road", "delivered"]);
    expect(shipmentTabs({ road: 3, delivered: 0, all: 3 }, "road")).toEqual(["road", "delivered"]);
    expect(shipmentTabs({ road: 2, delivered: 34, all: 36 }, "road")).toEqual(["road", "delivered", "all"]);
    // Opened from an address, it stays.
    expect(shipmentTabs({ road: 0, delivered: 34, all: 34 }, "all")).toEqual(["road", "delivered", "all"]);
  });

  it("has a Status column only on All when it holds parcels of more than one kind", () => {
    expect(statusColumn({ road: 2, delivered: 34, all: 36 }, "road")).toBe(false);
    expect(statusColumn({ road: 2, delivered: 34, all: 36 }, "delivered")).toBe(false);
    expect(statusColumn({ road: 2, delivered: 34, all: 36 }, "all")).toBe(true);
    expect(statusColumn({ road: 0, delivered: 34, all: 34 }, "all")).toBe(false);
  });
});
