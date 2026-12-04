// An HQ's name in a word (Aryan, 27-28 Nov: "the main thing is the Headquarter"; PLAN 257, 264-265),
// as the server names it (apps/api/src/team/hq-name.ts): the territory's last part that isn't the
// person's own name ("RX | TAFT" → TAFT), ON SITE when there is none. Never the territory's whole
// name ("RX | TAFT" is the Zoho-era name: "we are ending Zoho").

import type { AreaNames, TeamHqs } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "../api";

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export const ON_SITE = "ON SITE";

/** In map mode (the HQ switch, 30 Nov): each area by its places on the Territory Map, as the server
 *  names them; read once when the CRM opens (useAreaNames in the page frame). */
let mapped: AreaNames | null = null;
const NO_PLACES = "no places yet";

/** Reads the area names once for the whole CRM (the switch reloads the CRM); true once they are
 *  read (or couldn't be: HQ names then), so no page draws an area before them. */
export function useAreaNames(enabled: boolean): boolean {
  const query = useQuery({ queryKey: ["places", "area-names"], queryFn: () => api<AreaNames>("/api/places/area-names"), enabled, staleTime: 60_000 });
  mapped = query.data ?? mapped;
  return !enabled || query.isSuccess || query.isError;
}

/** Whether areas are named and decided by the Territory Map now (the CEO's switch). */
export function useAreasByMap(): boolean {
  const query = useQuery({ queryKey: ["places", "area-names"], queryFn: () => api<AreaNames>("/api/places/area-names"), staleTime: 60_000 });
  return query.data?.mode === "map";
}

export function hqName(area: string | null, person: string | null): string {
  // A seat with no places on the map yet keeps its HQ's name (2 Dec, phase 3: "the old HQs kept").
  const byPlaces = mapped?.mode === "map" && area ? mapped.names[area] : undefined;
  if (byPlaces !== undefined && !(byPlaces === NO_PLACES && hqByName(area, person) === ON_SITE)) return byPlaces;
  return hqByName(area, person);
}

/** The HQ in a word by its name alone (HQ mode). */
function hqByName(area: string | null, person: string | null): string {
  const own = person ? plain(person) : null;
  const parts = (area ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && plain(part) !== own);
  if (parts.some((part) => plain(part) === "on site")) return ON_SITE;
  return parts.length > 1 ? (parts[parts.length - 1] as string) : ON_SITE;
}

/** A seat's HQ: a selling seat's, from its territory; none for a lead's seat or a seat with no
 *  territory (those show their person). */
export function hqOfSeat(seat: { lead?: boolean; area: { name: string } | null; person: { name: string } | null }): string | null {
  if (seat.lead || !seat.area) return null;
  return hqName(seat.area.name, seat.person?.name ?? null);
}

/** "TAFT · Marwin Dy": a person's name after their HQ, or the name alone. */
export const withHq = (hq: string | null | undefined, name: string) => (hq ? `${hq} · ${name}` : name);

/** Each person's HQ in the team in view, read once (PLAN 269): `named(id, name)` gives
 *  "TAFT · Marwin Dy", the name alone for someone with no HQ (a lead). */
export function useHqNames(): { hqOf: (personId: number | null | undefined) => string | null; named: (personId: number | null | undefined, name: string) => string } {
  const query = useQuery({ queryKey: ["team", "hqs"], queryFn: () => api<TeamHqs>("/api/team/hqs"), staleTime: 5 * 60_000 });
  return useMemo(() => {
    const byPerson = new Map((query.data?.people ?? []).map((one) => [one.personId, one.hq]));
    const hqOf = (personId: number | null | undefined) => (personId ? (byPerson.get(personId) ?? null) : null);
    return { hqOf, named: (personId, name) => withHq(hqOf(personId), name) };
  }, [query.data]);
}
