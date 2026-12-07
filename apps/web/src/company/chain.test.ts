// The CEO Home's sales chain (docs/PLAN.md 40): built from the company tree as the Admin drew it,
// each line the sum of the lines under it, nothing empty in between.

import type { TeamBoard, TeamSeatCard } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { nameAreasAs, seatPlace } from "../team/hq-name";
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
    // A team's assistant: no target, no order.
    seat(16, 4, "Jomari", { title: "Customer Happiness Coachee" }),
    seat(14, 5, "Fhaye"),
    seat(15, 6, "Irene", { placed: 0 }),
  ],
} as unknown as TeamBoard;

describe("the sales chain", () => {
  const rows = chainOf(board);

  it("starts at the selling businesses, each with its head, its people and its vacant seats", () => {
    expect(rows.map((row) => row.name)).toEqual(["Hospital Division"]);
    expect(rows[0]?.sub).toBe("Head: Vanessa · 5 people · 1 empty seat");
    expect(rows[0]?.to).toBe("/my-team?unit=2");
  });

  it("keeps a line that only groups teams as a level of its own, saying whose it is", () => {
    const line = rows[0]?.children[0];
    expect(line?.name).toBe("HOSP");
    expect(line?.depth).toBe(1);
    expect(line?.sub).toBe("1 team: NCR 1 · under Vanessa · 3 people · 1 empty seat");
    const team = line?.children[0];
    expect(team?.name).toBe("NCR 1");
    expect(team?.depth).toBe(2);
    expect(team?.sub).toBe("Team lead: Daniel · 3 people · 1 empty seat");
  });

  it("adds up: a line's orders, value and sales are its lines' together", () => {
    const top = rows[0];
    expect(top?.sum.placed).toBe(3);
    expect(top?.sum.placedValue).toBe(400);
    expect(top?.sum.sold).toBe(250);
    expect(top?.children.reduce((sum, row) => sum + row.sum.placed, 0)).toBe(3);
    const line = top?.children[0];
    expect(line?.children.reduce((sum, row) => sum + row.sum.placed, 0)).toBe(line?.sum.placed);
    const team = line?.children[0];
    expect(team?.children.reduce((sum, row) => sum + row.sum.placed, 0)).toBe(team?.sum.placed);
  });

  it("shows a head's own orders as a line, and a lead with none not at all; the empty seat last", () => {
    expect(rows[0]?.children.map((row) => row.name)).toEqual(["HOSP", "Vanessa"]);
    expect(rows[0]?.children[1]?.sub).toContain("their own orders");
    expect(rows[0]?.children[0]?.children[0]?.children.map((row) => row.name)).toEqual(["Ryan", "Empty seat"]);
  });

  it("says a box with no target and no order in one quiet line, not as a row of zeros", () => {
    expect(rows[0]?.quiet).toEqual([{ name: "Letters desk", to: "/my-team?unit=5", note: "1 person" }]);
    expect(rows[0]?.children.some((row) => row.name === "Letters desk")).toBe(false);
  });

  it("names a person with no target and no order in the quiet line of their team", () => {
    const team = rows[0]?.children[0]?.children[0];
    expect(team?.quiet).toEqual([{ name: "Jomari", to: "/my-team/seat/16", note: "Customer Happiness Coachee" }]);
    expect(team?.children.some((row) => row.name === "Jomari")).toBe(false);
  });

  it("makes no line of a box the tree's own pages leave out: its person stays in the business's whole", () => {
    const top = chainOf(board, new Set([5]))[0];
    expect(top?.quiet).toEqual([{ name: "Fhaye", to: "/my-team/seat/14", note: "Hospital CHC" }]);
    expect(top?.sub).toBe("Head: Vanessa · 5 people · 1 empty seat");
    expect(top?.sum.placed).toBe(3);
  });

  it("is the same chain on All reports, by business: the boxes top down, without the people", () => {
    expect(businessLines(board).map((line) => [line.id, line.depth, line.placed, line.pct])).toEqual([
      [2, 0, 3, 17],
      [3, 1, 2, 13],
      [4, 2, 2, 13],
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
  it("says an office seat by its desk, the same whoever sits there, never by the name of who sat there", () => {
    nameAreasAs({ mode: "hq", names: {}, desks: { "B2B | LONIE": "Desk b2b5" } });
    const area = { name: "B2B | LONIE", cities: [] };
    expect(placeOf(seat(1, 1, "Lonie Ann Neri", { area }))).toBe("Desk b2b5");
    // She left; the seat is empty, then someone new sits: the place keeps its name.
    expect(placeOf(seat(1, 1, null, { area }))).toBe("Desk b2b5");
    expect(placeOf(seat(1, 1, "Somebody New", { area }))).toBe("Desk b2b5");
    expect(seatPlace({ title: "NBD", area }, "Somebody New")).toBe("Desk b2b5");
    nameAreasAs(null);
  });
  it("says nothing for a seat with no place of its own, and a lead's seat by its job", () => {
    expect(placeOf(seat(1, 1, "Ryan Aninon"))).toBeNull();
    expect(placeOf(seat(1, 1, "Rachelle Upao", { area: { name: "B2C | Rachelle Upao", cities: [] } }))).toBeNull();
    expect(seatPlace({ title: "District Sales Coach", lead: true, area: { name: "HOS | PASAY" } }, "Daniel Cruz")).toBe("District Sales Coach");
    expect(seatPlace({ title: "Finance Coachee", area: null }, "Aubrey Laurista")).toBe("Finance Coachee");
  });
});
