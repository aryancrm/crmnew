import type { OrderWays, TeamBoard, TeamSeatCard } from "@2mg/api/types";
import { describe, expect, it } from "vitest";
import {
  dailyNeed,
  fieldDue,
  fieldVisits,
  dayOfMonth,
  fieldWaits,
  homeAddress,
  listWords,
  MY_KPIS_AT,
  monthDays,
  ordersNowLine,
  tabOf,
  targetStanding,
  teamWords,
} from "./head-home";
import { TONE, toneOf } from "./pace";

// Javed's Home as the designer drew it (28 Nov): "Needs you today", then the five numbers and the
// team as tabs. Its pure parts: the tab in the address, the boxes' counts and lines.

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
    spark: [],
    stages: { management: 0, finance: 0, dispatch: 0, road: 0, held: 0, sentBack: 0 },
    oldest: null,
    owed: 0,
    overdue: 0,
    customers: 0,
    lastOrderAt: null,
    ...over,
  }) as TeamSeatCard;

const part = { orders: 0, value: 0 };
const person = (seatId: number, hq: string, name: string | null, more: { online?: boolean; own?: boolean } = {}): OrderWays["people"][number] => ({
  ...part,
  seatId,
  hq,
  person: name,
  personId: seatId + 100,
  online: Boolean(more.online),
  own: more.own,
  referral: part,
  dispense: part,
  others: part,
  from: [],
});

describe("the Home's tab in the address", () => {
  it("is Sales unless the address names another of its six", () => {
    expect(tabOf(null)).toBe("sales");
    expect(tabOf("team")).toBe("team");
    expect(tabOf("online")).toBe("online");
    expect(tabOf("whatever")).toBe("sales");
  });

  it("stays as the month arrows move, and this month's Sales is the plain Home", () => {
    expect(homeAddress("/", null, null)).toBe("/");
    expect(homeAddress("/", "2026-10", null)).toBe("/?month=2026-10");
    expect(homeAddress("/", null, "team")).toBe("/?tab=team");
    expect(homeAddress("/", "2026-10", "money")).toBe("/?month=2026-10&tab=money");
    expect(homeAddress("/", null, "sales")).toBe("/");
    expect(homeAddress("/", "2026-10", "nonsense")).toBe("/?month=2026-10");
  });

  it("puts My KPIs in the Sales tab, as Aryan picked on 28 Nov", () => {
    expect(MY_KPIS_AT).toBe("sales-tab");
  });
});

describe("the month's days", () => {
  it("are the 1st to the month's last day", () => {
    expect(monthDays("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthDays("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthDays("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthDays("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("count the pace's day as the team tree's legend does", () => {
    expect(dayOfMonth({ today: "2026-11-29", from: "2026-11-01", days: 30 })).toBe(29);
    expect(dayOfMonth({ today: "2026-11-01", from: "2026-11-01", days: 30 })).toBe(1);
    expect(dayOfMonth({ today: "2026-12-05", from: "2026-11-01", days: 30 })).toBe(30);
  });
});

describe("Orders right now", () => {
  // The oldest open order's wait as Speed counts it (29 Nov): the board's, in office hours at a desk
  // (it was the plain clock's "oldest 12h" for an order left overnight), on the clock on the road.
  it("says what waits for a decision, the oldest in office hours and the late ones", () => {
    const board = {
      stagesNow: { management: 8, finance: 3, dispatch: 1, road: 0, held: 0, sentBack: 0 },
      oldestOpen: { status: "pending_approval" as const, since: "2026-11-27T22:00:00Z", minutes: 200 },
      needs: [{ kind: "late" }, { kind: "overdue" }] as TeamBoard["needs"],
    };
    expect(ordersNowLine(board)).toEqual({ line: "11 waiting for a decision · oldest 3h 20m in office hours · 1 late", late: 1, decide: 11 });
  });

  it("says the road's wait on the clock", () => {
    const board = {
      stagesNow: { management: 0, finance: 0, dispatch: 0, road: 2, held: 0, sentBack: 0 },
      oldestOpen: { status: "shipped" as const, since: "2026-11-26T08:00:00Z", minutes: 52 * 60 },
      needs: [],
    };
    expect(ordersNowLine(board).line).toBe("Nothing waiting for a decision · oldest 2d 4h on the road");
  });

  it("says so when nothing waits", () => {
    const board = { stagesNow: { management: 0, finance: 0, dispatch: 2, road: 0, held: 0, sentBack: 0 }, oldestOpen: null, needs: [] };
    expect(ordersNowLine(board).line).toBe("Nothing waiting for a decision");
    // A wait under a minute of office hours (an order placed at night) says "<1m", as Speed and the
    // CEO's Home do (29 Nov, the re-check).
    expect(ordersNowLine({ ...board, oldestOpen: { status: "pending_approval", since: "2026-11-28T14:00:00Z", minutes: 0 } }).line).toBe(
      "Nothing waiting for a decision · oldest <1m in office hours",
    );
  });

  it("names the desks with nothing in one line", () => {
    expect(listWords([])).toBe("");
    expect(listWords(["on the road"])).toBe("on the road");
    expect(listWords(["on the road", "on hold"])).toBe("on the road or on hold");
    expect(listWords(["on the road", "on hold", "sent back"])).toBe("on the road, on hold or sent back");
  });
});

describe("Behind on target", () => {
  // Day 29 of 30: the pace is 97%, far behind is under half of it.
  const pace = 29 / 30;
  const people = [
    person(1, "TAFT", "Marwin Dy"),
    person(2, "NCL", "Gienel Carlos"),
    person(3, "KALAW", "Angelica Mae Saludes"),
    person(4, "EAST AVE", "Merry Joyce Sebastian"),
    person(9, "Own work", "Javed Shaikh", { own: true }),
    person(7, "ON SITE", "Mary Jane Viñas", { online: true }),
    person(8, "DAVAO", null),
  ];
  const board = {
    pace,
    seats: [
      seat({ seatId: 1, target: 190_000_000, sold: 31_100 }),
      seat({ seatId: 2, target: 210_000_000, sold: 0 }),
      seat({ seatId: 3, target: 60_000_000, sold: 59_000_000 }), // on pace
      seat({ seatId: 4, target: 150_000_000, sold: 100_000_000 }), // behind: 67%
      seat({ seatId: 9, target: null, sold: 16_660, lead: true }), // own work: no target, no bar
      seat({ seatId: 7, target: 50_000_000, sold: 21_559 }),
      // DAVAO has no seat on the board: Orders by person shows no bar for it either.
    ],
  };

  it("counts the HQs whose bar on Orders by person is red, by the one pace rule", () => {
    const standing = targetStanding(people, board);
    expect(standing.rows.map((row) => row.hq)).toEqual(["TAFT", "NCL", "KALAW", "EAST AVE", "ON SITE"]);
    expect(standing.far.map((row) => row.hq)).toEqual(["TAFT", "NCL", "ON SITE"]);
    expect(standing.behind.map((row) => row.hq)).toEqual(["EAST AVE"]);
    expect(standing.on.map((row) => row.hq)).toEqual(["KALAW"]);
    // The same count as the red bars Orders by person draws for these rows.
    const red = people.filter((one) => {
      const card = board.seats.find((s) => s.seatId === one.seatId);
      return card?.target ? TONE[toneOf(card.sold, card.target, pace)].bar === "bg-rose-500" : false;
    });
    expect(standing.far.length).toBe(red.length);
  });

  it("lists those not on pace by what they still have to sell, most first", () => {
    const { mostToGo } = targetStanding(people, board);
    expect(mostToGo.map((row) => [row.hq, row.gap])).toEqual([
      ["NCL", 210_000_000],
      ["TAFT", 190_000_000 - 31_100],
      ["EAST AVE", 50_000_000],
      ["ON SITE", 50_000_000 - 21_559],
    ]);
  });

  it("puts the field's HQs first, then a lead's own work, then the Online desk's, as Orders by person does", () => {
    const mixed = [person(7, "ON SITE", "Mary Jane Viñas", { online: true }), person(2, "NCL", "Gienel Carlos")];
    expect(targetStanding(mixed, board).rows.map((row) => row.hq)).toEqual(["NCL", "ON SITE"]);
  });
});

describe("the field today", () => {
  it("lists only what waits, each opening its list", () => {
    expect(fieldWaits({ reports: 0, judge: 0, plans: 0, plansMonth: null, deviations: 0, expenses: 0 })).toEqual([]);
    expect(fieldWaits({ reports: 2, judge: 0, plans: 1, plansMonth: "2026-12", deviations: 0, expenses: 3 })).toEqual([
      { n: 2, label: "Day reports to see", to: "/field/reports?view=day-reports" },
      { n: 1, label: "Tour plans to approve", to: "/field/plan?view=team&month=2026-12" },
      { n: 3, label: "Expenses to approve", to: "/visits/expenses?waiting=1" },
    ]);
  });
});

describe("the Sales tab's number", () => {
  const target = (sold: number, goal: number | null, daysGone: number) => ({
    daysInMonth: 30,
    daysGone,
    total: { target: goal, sold, today: 0 },
  });
  it("is what a day is needed to reach the target, as the five numbers said it", () => {
    expect(dailyNeed(target(69_288, 1_265_052_700, 29))).toMatchObject({
      value: "₱12.6M",
      unit: "a day",
      sub: "to reach the target · ₱12.6M to go in 1 day",
    });
    expect(dailyNeed(target(0, 300_000_000, 20))).toMatchObject({ value: "₱300K", sub: "to reach the target · ₱3M to go in 10 days" });
  });
  it("says a dash while reading, and when there is no target or it is reached", () => {
    expect(dailyNeed(undefined).value).toBe("—");
    expect(dailyNeed(target(5, null, 3)).value).toBe("No target");
    expect(dailyNeed(target(500, 400, 3)).value).toBe("Reached");
    expect(dailyNeed(target(100, 400, 30))).toMatchObject({ value: "₱3", unit: null, sub: "to go, the last day" });
  });
});

describe("the Team tab's heading", () => {
  it("counts the people and the teams right under him, as Whole business does", () => {
    const board = {
      rootIds: [1],
      units: [
        { id: 1, name: "Prescription Business", kind: "team", parentId: null, leadSeatId: 10, division: null },
        { id: 2, name: "RX Business", kind: "team", parentId: 1, leadSeatId: 11, division: "RX Business" },
        { id: 3, name: "MD Telesales", kind: "team", parentId: 1, leadSeatId: 12, division: "MD Telesales" },
        { id: 4, name: "Empty box", kind: "team", parentId: 1, leadSeatId: null, division: null },
      ] as TeamBoard["units"],
      seats: [seat({ seatId: 10, unitId: 1 }), seat({ seatId: 11, unitId: 2 }), seat({ seatId: 12, unitId: 3 })],
      totals: { people: 15 } as TeamBoard["totals"],
    };
    expect(teamWords(board)).toBe("15 people in 2 teams");
  });
});

describe("the field today's box", () => {
  // 29 Nov, the full check: "5 of 5 visits closed" while the day had 6 (one added on the day).
  const field = (visits: number[], totals: Record<string, number> = {}) =>
    ({
      people: visits.map((count, at) => ({ id: at + 1, visits: count })),
      totals: { people: visits.length, started: 0, planned: 5, done: 5, missed: 0, bookedAmount: 0, reportsToSee: 0, ...totals },
    }) as unknown as Parameters<typeof fieldVisits>[0];
  it("counts all the day's visits, the tour plan's and those added on the day, as Team today does", () => {
    expect(fieldVisits(field([3, 2, 1]))).toBe(6);
    expect(fieldVisits(field([]))).toBe(0);
  });
  it("takes Team today's own total of them when it gives one", () => {
    expect(fieldVisits(field([3, 2], { visits: 6 }))).toBe(6);
  });
  // 29 Nov, the re-check: "3 of 11 started the field day" on the rest day beside Team today's "3 of 3
  // at work · 8 on a rest day".
  it("counts those due at work, and says who is off in Team today's words", () => {
    const people = [
      ...Array.from({ length: 3 }, (_, at) => ({ id: at + 1, started: "2026-11-29T00:00:00Z", off: null })),
      ...Array.from({ length: 7 }, (_, at) => ({ id: at + 10, started: null, off: "rest" })),
      { id: 30, started: null, off: "leave" },
    ];
    const today = { people, totals: { people: 11, off: 8 } } as unknown as Parameters<typeof fieldDue>[0];
    expect(fieldDue(today)).toEqual({ due: 3, off: "7 on a rest day · 1 on leave" });
    const none = { people: people.slice(0, 3), totals: { people: 3, off: 0 } } as unknown as Parameters<typeof fieldDue>[0];
    expect(fieldDue(none)).toEqual({ due: 3, off: "" });
  });
  // Aryan, 29 Nov: "someone working from home isn't absent": approved work from home or official
  // business is said so and not counted due, as on Team today.
  it("says who works from home or is on official business, never as absent", () => {
    const people = [
      { id: 1, started: "2026-11-30T00:00:00Z", off: null },
      { id: 2, started: null, off: null },
      { id: 3, started: null, off: "wfh" },
      { id: 4, started: null, off: "ob" },
      { id: 5, started: null, off: "wfh" },
    ];
    const today = { people, totals: { people: 5, off: 3 } } as unknown as Parameters<typeof fieldDue>[0];
    expect(fieldDue(today)).toEqual({ due: 2, off: "2 working from home · 1 on official business" });
  });
});
