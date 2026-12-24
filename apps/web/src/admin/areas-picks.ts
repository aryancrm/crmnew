// Picking places for the Company chart's areas (docs/PLAN.md 54), apart from the screen: what a press
// adds or takes out, who holds a place, and what a save would take from others.

import type { ChartMap } from "@2mg/api/types";
import { chainOf, type Place } from "../places/geo";

export type Places = Map<string, Place>;

/** A press on a place: in, or out again. Out of a wider pick (a town of a picked province), the rest
 *  of it stays picked. */
export function toggle(places: Places, picked: string[], code: string): string[] {
  if (picked.includes(code)) return picked.filter((one) => one !== code);
  const chain = chainOf(places, code);
  const wide = chain.slice(1).find((above) => picked.includes(above));
  if (!wide) return [...picked.filter((one) => !chainOf(places, one).includes(code)), code];
  const next = picked.filter((one) => one !== wide);
  // Down from the wide place to this one: at each step, everything beside the way down stays.
  for (let at = chain.indexOf(wide); at > 0; at -= 1) {
    const above = places.get(chain[at] as string) as Place;
    for (const one of places.values()) if (one.code !== chain[at - 1] && (above.level === "region" ? one.level === "province" && one.region === above.code : one.province === above.code)) next.push(one.code);
  }
  return next;
}

export type Holding = { unitId: number | null; seatId: number | null };
/** Whose a place is: its own row, else the nearest wider one's. A headquarter's place counts while its
 *  division holds it: a town another division holds on its own is out of the province around it. */
export function holderOf(places: Places, map: ChartMap, unitOf: (seatId: number) => number | null): (code: string) => Holding {
  const divisions = new Map(map.divisions.map((one) => [one.code, one.unitId]));
  const hqs = new Map(map.hqs.map((one) => [one.code, one.seatId]));
  return (code) => {
    const chain = chainOf(places, code);
    const unitId = chain.map((one) => divisions.get(one)).find((one) => one !== undefined) ?? null;
    const seatId = chain.map((one) => hqs.get(one)).find((one) => one !== undefined) ?? null;
    return { unitId, seatId: seatId !== null && unitOf(seatId) === unitId ? seatId : null };
  };
}

/** Places inside the picked ones that somebody else holds on their own. */
export function insideOthers(places: Places, map: ChartMap, picked: string[], seatId: number | null, unitId: number | null, unitOf: (seatId: number) => number | null): { code: string; seatId: number | null; unitId: number | null }[] {
  const inside = (code: string) => !picked.includes(code) && chainOf(places, code).slice(1).some((above) => picked.includes(above));
  const hqs = map.hqs.filter((one) => inside(one.code) && one.seatId !== seatId && (seatId !== null || unitOf(one.seatId) !== unitId));
  const boxes = map.divisions.filter((one) => inside(one.code) && one.unitId !== unitId && !hqs.some((hq) => hq.code === one.code));
  return [...hqs.map((one) => ({ code: one.code, seatId: one.seatId, unitId: unitOf(one.seatId) })), ...boxes.map((one) => ({ code: one.code, seatId: null, unitId: one.unitId }))];
}
