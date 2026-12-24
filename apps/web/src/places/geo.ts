// The Philippines' places as the maps draw them: the PSA's regions, provinces, cities and towns
// (public/maps/geo, scripts/build-ph-geo.mjs), shared by the Territory Map and the Company chart's
// areas (docs/PLAN.md 54).

import type { GeoJSONSource } from "maplibre-gl";

export type Box = [number, number, number, number];
export type Level = "region" | "province" | "city" | "municipality";
export type Place = {
  code: string;
  name: string;
  level: Level;
  region?: string;
  province?: string;
  group?: string;
  box: Box;
  provinces?: number;
  towns?: number;
  cities?: number;
};
export type Index = { about: string; credit: string; places: Place[] };
export type Feature = { type: "Feature"; id?: number; properties: Record<string, unknown>; geometry: unknown };
export type Collection = { type: "FeatureCollection"; features: Feature[] };
/** Our collections as MapLibre's source data. */
export const asData = (data: Collection) => data as unknown as Parameters<GeoJSONSource["setData"]>[0];
export const EMPTY: Collection = { type: "FeatureCollection", features: [] };

/** The street map underneath (free, no key; its own credit shows on the map): the full-colour
 *  style, as Field's maps (15 Dec, the developer: "make them color both"). */
export const BASEMAP = "https://tiles.openfreemap.org/styles/liberty";
/** The whole country, west, south, east, north. */
export const PHILIPPINES: Box = [116.9, 4.5, 126.7, 21.2];

export const LEVEL_WORD: Record<Level, string> = { region: "Region", province: "Province", city: "City", municipality: "Municipality" };

/** A region's short name and its number or mark: "Central Visayas" and "VII". */
export function regionWords(name: string): { short: string; tag: string | null } {
  const numbered = /^Region ([IVX]+(?:-[AB])?) \((.+)\)$/.exec(name);
  if (numbered) return { short: numbered[2] as string, tag: numbered[1] as string };
  const named = /^(.+?) \((NCR|CAR|NIR|BARMM)\)$/.exec(name);
  if (named) return { short: named[1] as string, tag: named[2] as string };
  if (/^Bangsamoro/.test(name)) return { short: "Bangsamoro (BARMM)", tag: "BARMM" };
  return { short: name.replace(/ Region$/, ""), tag: null };
}
/** A place as people say it: "Central Visayas"; "Cebu City", apart from Cebu, its province. */
export const placeWord = (place: Place): string => (place.level === "region" ? regionWords(place.name).short : place.name.replace(/^City of (.+)$/, "$1 City"));

/** A place's code and those above it, narrowest first. */
export function chainOf(places: Map<string, Place>, code: string): string[] {
  const place = places.get(code);
  if (!place || place.level === "region") return [code];
  return [code, ...(place.level === "province" ? [] : [place.province]), place.region].filter((one): one is string => Boolean(one));
}

export const fetchJson = async <T,>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Couldn't read ${path}`);
  return (await response.json()) as T;
};
