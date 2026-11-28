import type { TeamBoard, TeamSeatCard } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { build } from "./sales-tree";

// The tree's people and HQs (28 Nov, the walk: "Prescription Business · 16 people" beside the 15 of
// every other page, Honey's two seats counted twice; "Territories" counted as HQs).
const seat = (one: Partial<TeamSeatCard> & { seatId: number; unitId: number }): TeamSeatCard =>
  ({
    login: null,
    title: "",
    moduleLabel: "MedRep",
    lead: false,
    area: null,
    person: null,
    acting: null,
    target: null,
    sold: 0,
    today: 0,
    collected: 0,
    placed: 0,
    placedValue: 0,
    delivered: 0,
    newCustomers: 0,
    spark: [],
    stages: { management: 0, finance: 0, dispatch: 0, road: 0, held: 0, sentBack: 0 },
    oldest: null,
    owed: 0,
    overdue: 0,
    customers: 0,
    lastOrderAt: null,
    ...one,
  }) as TeamSeatCard;
const person = (id: number, name: string) => ({ id, name, phone: null, email: null, since: "2026-01-01" });

const board = (javedSold: number) =>
  ({
    lead: { name: "Javed Shaikh", title: "PH Country Mentor" },
    units: [
      { id: 6, name: "Prescription Business", kind: "business", parentId: 1, leadSeatId: 7, division: null, sheetName: null },
      { id: 302, name: "RX Business", kind: "line", parentId: 6, leadSeatId: 628, division: null, sheetName: null },
      { id: 9, name: "MD Telesales", kind: "line", parentId: 6, leadSeatId: 166, division: null, sheetName: null },
    ],
    seats: [
      seat({ seatId: 7, unitId: 6, lead: true, moduleLabel: "Head", person: person(563, "Javed Shaikh"), sold: javedSold }),
      // Honey leads both teams; her MD Telesales seat carries a territory named after her.
      seat({ seatId: 166, unitId: 9, lead: true, moduleLabel: "Team lead", area: { name: "Honey Cordero", cities: [] }, person: person(604, "Honey Cordero"), sold: 100 }),
      seat({ seatId: 628, unitId: 302, lead: true, moduleLabel: "Team lead", person: person(604, "Honey Cordero") }),
      seat({ seatId: 537, unitId: 302, area: { name: "RX | TAFT", cities: [] }, person: person(603, "Marwin Dy"), target: 1000, sold: 300 }),
      seat({ seatId: 543, unitId: 9, moduleLabel: "Online desk", area: { name: "B2C | Mary Jane Vinas", cities: [] }, person: person(610, "Mary Jane Viñas"), target: 500, sold: 200 }),
      seat({ seatId: 544, unitId: 9, moduleLabel: "Online desk", area: { name: "B2C | ON SITE | 2", cities: [] } }),
    ],
  }) as unknown as TeamBoard;

describe("the tree's people and HQs", () => {
  it("counts each person once, the head too, whether he sold or not", () => {
    for (const sold of [16660, 0]) {
      const top = build(board(sold), false);
      expect(top.figures.people).toBe(4);
      expect(top.figures.vacant).toBe(1);
      // Honey's two teams: each counts her once.
      const teams = top.children.map((one) => [one.name, one.figures.people]);
      expect(teams).toEqual(expect.arrayContaining([["RX Business", 2], ["MD Telesales", 2]]));
    }
  });

  it("counts the HQs, never a lead's seat, territory or not", () => {
    const top = build(board(16660), false);
    expect(top.figures.territories).toBe(3);
    expect(top.figures.sold).toBe(16660 + 100 + 300 + 200);
  });
});
