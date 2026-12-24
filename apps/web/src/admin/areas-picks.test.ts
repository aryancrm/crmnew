import { describe, expect, it } from "vitest";
import type { Place } from "../places/geo";
import { holderOf, insideOthers, toggle } from "./areas-picks";

const place = (code: string, level: Place["level"], region?: string, province?: string): Place => ({ code, name: code, level, region, province, box: [0, 0, 1, 1] });
const places = new Map(
  [place("R", "region"), place("P1", "province", "R"), place("P2", "province", "R"), place("T1", "city", "R", "P1"), place("T2", "municipality", "R", "P1"), place("T3", "municipality", "R", "P2")].map((one) => [one.code, one]),
);

describe("picking places", () => {
  it("adds, takes out, and swallows what is inside", () => {
    expect(toggle(places, [], "T1")).toEqual(["T1"]);
    expect(toggle(places, ["T1"], "T1")).toEqual([]);
    expect(toggle(places, ["T1", "T3"], "P1")).toEqual(["T3", "P1"]);
  });
  it("takes one place out of a wider pick, leaving the rest", () => {
    expect(toggle(places, ["R"], "P1")).toEqual(["P2"]);
    expect(toggle(places, ["R"], "T1").sort()).toEqual(["P2", "T2"]);
  });
});

describe("who holds a place", () => {
  const map = { divisions: [{ code: "R", unitId: 1 }, { code: "T1", unitId: 2 }], hqs: [{ code: "P1", seatId: 10 }, { code: "T1", seatId: 20 }] };
  const unitOf = (seat: number) => (seat === 10 ? 1 : 2);
  it("goes by the narrowest", () => {
    const holder = holderOf(places, map, unitOf);
    expect(holder("T1")).toEqual({ unitId: 2, seatId: 20 });
    expect(holder("T2")).toEqual({ unitId: 1, seatId: 10 });
    expect(holder("T3")).toEqual({ unitId: 1, seatId: null });
    // A town another division holds on its own isn't the province's headquarter's.
    expect(holderOf(places, { ...map, hqs: [{ code: "P1", seatId: 10 }] }, unitOf)("T1")).toEqual({ unitId: 2, seatId: null });
  });
  it("says what others hold inside a pick", () => {
    expect(insideOthers(places, map, ["P1"], 10, 1, unitOf)).toEqual([{ code: "T1", seatId: 20, unitId: 2 }]);
    expect(insideOthers(places, map, ["P1", "T1"], 10, 1, unitOf)).toEqual([]);
  });
});
