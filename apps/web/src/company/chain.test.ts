// The CEO Home's sales chain (docs/PLAN.md 40): built from the company tree as the Admin drew it,
// each line the sum of the lines under it, nothing empty in between.

import type { TeamBoard, TeamSeatCard } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { chainOf, placeOf } from "./chain";
import { businessLines } from "./reports-by-business";

const seat = (seatId: number, unitId: number, name: string | null, more: Partial<TeamSeatCard> = {}): TeamSeatCard =>
  ({
    seatId,
    unitId,
    title: "Hospital CHC",
    person: name ? { id: seatId + 100, name } : null,
    acting: null,
    area: null,
    target: 0,
    sold: 0,
    placed: 0,
    placedValue: 0,
    customers: 0,
    owed: 0,
    ...more,
  }) as TeamSeatCard;

const board = {
  rootIds: [1],
  pace: 0.5,
  units: [
    { id: 1, name: "The company", kind: "company", parentId: null, leadSeatId: null, division: null },
    { id: 2, name: "Hospital Division", kind: "business", parentId: 1, leadSeatId: 10, division: "HOSP" },
    // A line that only groups teams: no lead, no seat of its own.
    { id: 3, name: "HOSP", kind: "line", parentId: 2, leadSeatId: null, division: "HOSP" },
    { id: 4, name: "NCR 1", kind: "team", parentId: 3, leadSeatId: 11, division: "HOSP" },
    // A desk with a person, no target, no order.
    { id: 5, name: "Letters desk", kind: "team", parentId: 2, leadSeatId: null, division: "HOSP" },
    // Not a selling business: never in the chain.
    { id: 6, name: "Finance", kind: "department", parentId: 1, leadSeatId: null, division: null },
  ],
  seats: [
    seat(10, 2, "Vanessa", { placed: 1, placedValue: 100, sold: 50 }),
    seat(11, 4, "Daniel"),
    seat(12, 4, "Ryan", { placed: 2, placedValue: 300, sold: 200, target: 1000, customers: 4, owed: 30, area: { name: "HOS | PASAY", cities: ["Pasay", "Manila"] } }),
    seat(13, 4, null, { target: 500, area: { name: "HOS | MAKATI", cities: [] } }),
    seat(14, 5, "Fhaye"),
    seat(15, 6, "Irene", { placed: 0 }),
  ],
} as unknown as TeamBoard;

describe("the sales chain", () => {
  const rows = chainOf(board);

  it("starts at the selling businesses, each with its head, its people and its vacant seats", () => {
    expect(rows.map((row) => row.name)).toEqual(["Hospital Division"]);
    expect(rows[0]?.sub).toBe("Head: Vanessa · 4 people · 1 vacant");
    expect(rows[0]?.to).toBe("/my-team?unit=2");
  });

  it("leaves out a line that only groups teams: its teams move up one step", () => {
    const team = rows[0]?.children[0];
    expect(team?.name).toBe("NCR 1");
    expect(team?.depth).toBe(1);
    expect(team?.sub).toBe("Team lead: Daniel · 2 people · 1 vacant");
  });

  it("adds up: a line's orders, value and sales are its lines' together", () => {
    const top = rows[0];
    expect(top?.sum.placed).toBe(3);
    expect(top?.sum.placedValue).toBe(400);
    expect(top?.sum.sold).toBe(250);
    expect(top?.children.reduce((sum, row) => sum + row.sum.placed, 0)).toBe(3);
    const team = top?.children[0];
    expect(team?.children.reduce((sum, row) => sum + row.sum.placed, 0)).toBe(team?.sum.placed);
  });

  it("shows a head's own orders as a line, and a lead with none not at all; the vacant seat last", () => {
    expect(rows[0]?.children.map((row) => row.name)).toEqual(["NCR 1", "Vanessa"]);
    expect(rows[0]?.children[1]?.sub).toContain("their own orders");
    expect(rows[0]?.children[0]?.children.map((row) => row.name)).toEqual(["Ryan", "Vacant"]);
  });

  it("says a box with no target and no order in one quiet line, not as a row of zeros", () => {
    expect(rows[0]?.quiet).toEqual([{ name: "Letters desk", to: "/my-team?unit=5", people: 1 }]);
    expect(rows[0]?.children.some((row) => row.name === "Letters desk")).toBe(false);
  });

  it("is the same chain on All reports, by business: the boxes top down, without the people", () => {
    expect(businessLines(board).map((line) => [line.id, line.depth, line.placed, line.pct])).toEqual([
      [2, 0, 3, 17],
      [4, 1, 2, 13],
    ]);
  });
});

describe("where a seat works, in a few words", () => {
  it("says its towns", () => {
    expect(placeOf(board.seats[2] as TeamSeatCard)).toBe("Pasay, Manila");
  });
  it("says the place's own name when it has no towns", () => {
    expect(placeOf(seat(1, 1, "Ryan Aninon", { area: { name: "RX | KALAW", cities: [] } }))).toBe("KALAW");
  });
  it("says nothing when the place is only named after the person in it", () => {
    expect(placeOf(seat(1, 1, "Lonie Ann Neri", { area: { name: "B2B | LONIE", cities: [] } }))).toBeNull();
    expect(placeOf(seat(1, 1, "Ryan Aninon"))).toBeNull();
  });
  it("says a vacant seat's place as it is written, so it can be told apart", () => {
    expect(placeOf(seat(1, 1, null, { area: { name: "B2B | DHON", cities: [] } }))).toBe("B2B | DHON");
  });
});
