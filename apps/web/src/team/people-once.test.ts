import type { TeamSeatCard } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import { agencyWords } from "./glance";
import { agoWords, oncePerPerson } from "./my-team";

// 29 Nov, the full check: Whole business said "15 people" beside Team performance's "Everyone (16)"
// (Honey's two seats twice); the company's 110 people beside 115 rows and 123 cards.

const seat = (over: Partial<TeamSeatCard> & { seatId: number }): TeamSeatCard =>
  ({
    login: null,
    unitId: 2,
    title: "MedRep",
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
    spark: [0, 0],
    stages: { management: 0, finance: 0, dispatch: 0, road: 0, held: 0, sentBack: 0 },
    oldest: null,
    owed: 0,
    overdue: 0,
    customers: 0,
    lastOrderAt: null,
    ...over,
  }) as TeamSeatCard;

const honey = { id: 604, name: "Honey Cordero", phone: null, email: null, since: "2026-11-01" };
const marwin = { id: 603, name: "Marwin Dy", phone: null, email: null, since: "2026-11-01" };

describe("each person once on Whole business", () => {
  it("adds a person's seats into one row and one card, every team named, the empty seats kept apart", () => {
    const seats = [
      seat({ seatId: 166, unitId: 9, lead: true, title: "Sales Coach", person: honey, sold: 100, today: 10, placed: 1, owed: 50, agencyOwed: 30, spark: [1, 2], stages: { management: 1, finance: 0, dispatch: 0, road: 0, held: 0, sentBack: 0 } }),
      seat({ seatId: 537, unitId: 302, area: { name: "RX | TAFT", cities: [] }, person: marwin, sold: 500, target: 1000, placed: 3 }),
      seat({ seatId: 628, unitId: 302, lead: true, title: "Sales Coach – RX Business", person: honey, sold: 66, placed: 2, owed: 5, spark: [3, 4], stages: { management: 0, finance: 2, dispatch: 0, road: 0, held: 1, sentBack: 0 } }),
      seat({ seatId: 700, unitId: 302, area: { name: "RX | NCL", cities: [] } }),
    ];
    const once = oncePerPerson(seats);
    expect(once.map((one) => one.seatId)).toEqual([166, 537, 700]);
    expect(once.filter((one) => one.person).length).toBe(2);
    const merged = once[0];
    expect(merged).toMatchObject({ seatIds: [166, 628], unitIds: [9, 302], sold: 166, today: 10, placed: 3, owed: 55, agencyOwed: 30, target: null, spark: [4, 6] });
    expect(merged?.stages).toEqual({ management: 1, finance: 2, dispatch: 0, road: 0, held: 1, sentBack: 0 });
    // A seat of one person alone, and an empty seat, are as they were.
    expect(once[1]).toMatchObject({ seatIds: [537], sold: 500, target: 1000 });
    expect(once[2]?.person).toBeNull();
  });

  it("shows a seller's HQ when one of their seats has one", () => {
    const lead = seat({ seatId: 1, lead: true, title: "District Sales Coach", person: marwin });
    const hq = seat({ seatId: 2, area: { name: "B2B | CLAIRE", cities: [] }, title: "CRR", person: marwin, target: 500 });
    const [one] = oncePerPerson([lead, hq]);
    expect(one).toMatchObject({ seatId: 1, area: { name: "B2B | CLAIRE" }, lead: false, title: "CRR", target: 500 });
  });
});

describe("words", () => {
  it("says a last order of a moment ago as just now (it said \"last order now ago\")", () => {
    expect(agoWords(new Date().toISOString())).toBe("just now");
    expect(agoWords(new Date(Date.now() - 40 * 60_000).toISOString())).toBe("40m ago");
  });

  it("says whose a guarantee letter's money is, as Collections does", () => {
    expect(agencyWords({ amount: 21600, agency: "PCSO" }, 21600)).toBe("The agency pays: PCSO's guarantee letter");
    expect(agencyWords({ amount: 21600, agency: "PCSO" }, 27600)).toBe("₱216 of it the agency pays: PCSO's guarantee letter");
    expect(agencyWords({ amount: 100, agency: null }, 100)).toBe("The agency pays: a guarantee letter");
  });
});
