// The Philippines map, step 1 (Aryan, 30 Nov 2026: "the map is the base of the whole business; first
// the whole Philippines with its 18 regions marked; then zoom, see where each hospital is").
//
// A real map (MapLibre, a street map underneath from OpenFreeMap) with the PSA's own borders on top:
// the 18 regions, each its colour; a region pressed opens its provinces (Metro Manila's 4 districts
// stand there); a province pressed opens its cities and municipalities; a town pressed is picked.
// The trail (Philippines › Region › Province › Town), the list beside the map and the search all move
// the same map, and the address keeps where one is (?region=&province=&town=), so Back works and a
// place can be sent as a link. The places come from public/maps/geo (scripts/build-ph-geo.mjs).
//
// Step 2: who holds each place (the CEO gives, a business's head splits). Step 3 (30 Nov): every
// hospital in the Department of Health's registry, counted on the map at its province (at its town once
// a province is open), listed beside the map for the place one is in, and found by the search. The
// registry gives a hospital's town and barangay, not its exact spot: over the country and a region the
// hospitals are counted per province; inside an open province each hospital is its own dot at its
// barangay's middle (a small ring when several share one), filled when it is our customer. A dot or a
// row pressed opens the hospital: whether it is ours (joined by a person to our customer, never by
// its name), how it buys, which business and territory it falls under. Doctors and patients next.

import "maplibre-gl/dist/maplibre-gl.css";
import type { AreaModeState, CustomersOnMap, HospitalCard, SalesOfPlace, SalesOnMap, HospitalChoice, HospitalJoins, HospitalList, LivePeople, MyPlaces, PlaceHistoryRow, PlaceHolders, RegistryHospital } from "@2mg/api/types";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, Maximize2, MapPin, Minimize2, Minus, Plus, Search, X } from "lucide-react";
import polygonClipping, { type Geom } from "polygon-clipping";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addPeopleLayers, type PersonPlaces, showPeople } from "../field/people-map";
import { api } from "../api";
import { useMe } from "../auth";
import { CARD, count, dayLabel, manilaDay, PageHead, Problem, peso, useAction } from "../ui";

type Box = [number, number, number, number];
type Level = "region" | "province" | "city" | "municipality";
type Place = {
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
type Index = { about: string; credit: string; places: Place[] };
type Feature = { type: "Feature"; id?: number; properties: Record<string, unknown>; geometry: unknown };
type Collection = { type: "FeatureCollection"; features: Feature[] };
/** Our collections as MapLibre's source data. */
const asData = (data: Collection) => data as unknown as Parameters<GeoJSONSource["setData"]>[0];

/** The street map underneath (free, no key; its own credit shows on the map). */
const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
/** The whole country, west, south, east, north. */
const PHILIPPINES: Box = [116.9, 4.5, 126.7, 21.2];
const EMPTY: Collection = { type: "FeatureCollection", features: [] };

/** One colour per region, set apart from its neighbours. */
const REGION_COLOUR: Record<string, string> = {
  "0100000000": "#f59e0b", "0200000000": "#10b981", "0300000000": "#3b82f6", "0400000000": "#ef4444",
  "0500000000": "#8b5cf6", "0600000000": "#14b8a6", "0700000000": "#f97316", "0800000000": "#0ea5e9",
  "0900000000": "#84cc16", "1000000000": "#ec4899", "1100000000": "#22c55e", "1200000000": "#6366f1",
  "1300000000": "#dc2626", "1400000000": "#a855f7", "1600000000": "#06b6d4", "1700000000": "#eab308",
  "1800000000": "#d946ef", "1900000000": "#64748b",
};
const GROUPS = ["Luzon", "Visayas", "Mindanao"] as const;
/** One colour per business, in the order the CEO's list has them; grey for a place nobody holds. */
const BUSINESS_COLOURS = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2", "#ca8a04", "#dc2626"];
const NOBODY = "#cbd5e1";
/** A seller's own area, and a place part of which is theirs (a region or province holding it). */
const MINE = "#2563eb";
type Mode = "regions" | "holders" | "sales";
/** Each person's part of an area (1 Dec, revamp phase 1): a colour of its own. */
const PERSON_COLOURS = ["#8b5cf6", "#10b981", "#f97316", "#3b82f6", "#ec4899", "#eab308", "#14b8a6", "#ef4444", "#6366f1", "#84cc16", "#d946ef", "#0ea5e9"];
/** In the area, but nobody works it yet. */
const UNSPLIT = "#fbbf24";
/** Outside the area being looked at: faded. */
const FADED = "#ffffff";
const CLEAR = "rgba(0,0,0,0)";
/** One part of the area: a person's (a seat's) places, or over the country a business's. */
type Part = { key: string; name: string; sub: string; colour: string; codes: string[]; vacant: boolean };
type Paint = { fill: string; op?: number };
/** Sales on the map (30 Nov): light to dark green, less to more, against the most sold at that level. */
const SALES_GREENS = ["#dcfce7", "#86efac", "#4ade80", "#16a34a", "#14532d"];
type SalesSpan = "month" | "last" | "days30" | "year";
const SPAN_WORDS: Record<SalesSpan, string> = { month: "This month", last: "Last month", days30: "Last 30 days", year: "This year" };
/** The Manila day, and a period's first and last day. */
function spanOf(span: SalesSpan): { from: string; to: string } {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const [y, m] = today.split("-").map(Number) as [number, number];
  if (span === "year") return { from: `${y}-01-01`, to: today };
  if (span === "last") {
    const first = new Date(Date.UTC(y, m - 2, 1));
    const last = new Date(Date.UTC(y, m - 1, 0));
    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  }
  if (span === "days30") return { from: new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10), to: today };
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

/** "Region VII (Central Visayas)" → "Central Visayas" and "VII"; NCR, CAR, BARMM by their short name. */
export function regionWords(name: string): { short: string; tag: string | null } {
  const numbered = /^Region ([IVX]+(?:-[AB])?) \((.+)\)$/.exec(name);
  if (numbered) return { short: numbered[2] as string, tag: numbered[1] as string };
  const named = /^(.+?) \((NCR|CAR|NIR|BARMM)\)$/.exec(name);
  if (named) return { short: named[1] as string, tag: named[2] as string };
  if (/^Bangsamoro/.test(name)) return { short: "Bangsamoro (BARMM)", tag: "BARMM" };
  return { short: name.replace(/ Region$/, ""), tag: null };
}
/** "1 city", "53 cities". */
const words = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const LEVEL_WORD: Record<Level, string> = { region: "Region", province: "Province", city: "City", municipality: "Municipality" };

const fetchJson = async <T,>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Couldn't read ${path}`);
  return (await response.json()) as T;
};

export function PhilippinesMapPage() {
  const [params, setParams] = useSearchParams();
  const regionCode = params.get("region");
  const provinceCode = params.get("province");
  const townCode = params.get("town");
  const index = useQuery({ queryKey: ["geo", "index"], queryFn: () => fetchJson<Index>("/maps/geo/index.json"), staleTime: Number.POSITIVE_INFINITY });
  const regions = useQuery({ queryKey: ["geo", "regions"], queryFn: () => fetchJson<Collection>("/maps/geo/regions.json"), staleTime: Number.POSITIVE_INFINITY });
  const provinces = useQuery({
    queryKey: ["geo", "provinces", regionCode],
    queryFn: () => fetchJson<Collection>(`/maps/geo/provinces/${regionCode}.json`),
    enabled: Boolean(regionCode),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const towns = useQuery({
    queryKey: ["geo", "towns", provinceCode],
    queryFn: () => fetchJson<Collection>(`/maps/geo/towns/${provinceCode}.json`),
    enabled: Boolean(provinceCode),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const byCode = useMemo(() => new Map((index.data?.places ?? []).map((one) => [one.code, one])), [index.data]);
  const region = regionCode ? byCode.get(regionCode) : undefined;
  const province = provinceCode ? byCode.get(provinceCode) : undefined;
  const town = townCode ? byCode.get(townCode) : undefined;

  // ---- who holds each place (phase 2): the CEO gives, a business's head splits ----
  const me = useMe().data;
  const canRead = Boolean(me && ["ceo", "admin", "management", "team_lead", "manager"].includes(me.role));
  const holders = useQuery({
    queryKey: ["places", "holders"],
    queryFn: () => api<PlaceHolders>("/api/places/holders"),
    enabled: canRead,
  });
  const [mode, setMode] = useState<Mode>("holders");
  // The HQ switch (30 Nov): areas by their HQ, or by the places split on this map; the CEO switches.
  const areaModeQuery = useQuery({ queryKey: ["places", "area-mode"], queryFn: () => api<AreaModeState>("/api/places/area-mode"), enabled: Boolean(me) });
  const switchAction = useAction();
  const queriesForSwitch = useQueryClient();
  const switchAreas = (next: "hq" | "map") =>
    void switchAction.run(async () => {
      await api("/api/places/area-mode", { body: { mode: next } });
      // Every screen names its areas again: the CRM opens afresh.
      await queriesForSwitch.invalidateQueries();
      window.location.reload();
    });
  // ---- every hospital in the registry (phase 3) ----
  const hospitals = useQuery({
    queryKey: ["places", "hospitals"],
    queryFn: () => api<HospitalList>("/api/places/hospitals"),
    staleTime: Number.POSITIVE_INFINITY,
  });
  // The map opens on the area alone (1 Dec: "only his area marked; then he picks hospitals, patients").
  const [showHospitals, setShowHospitals] = useState(false);
  /** The key starts folded so it covers no land; one press shows it. */
  const [showKey, setShowKey] = useState(false);
  const joins = useQuery({
    queryKey: ["places", "hospital-joins"],
    queryFn: () => api<HospitalJoins>("/api/places/hospital-joins"),
    enabled: Boolean(me),
  });
  const oursCodes = useMemo(() => new Set((joins.data?.rows ?? []).map((one) => one.code)), [joins.data]);
  // Who sold each hospital the most in Zoho before this CRM (30 Nov: "mark which were Javed's").
  const [colourBefore, setColourBefore] = useState(false);
  // People today on the map (30 Nov): where each field person is now and their day's places, for
  // those who see where the team is (the leads, the heads, the CEO).
  const [showPeopleToday, setShowPeopleToday] = useState(false);
  // Doctors (each where he is) and patients (counted per town), 30 Nov: what the person may see.
  const [showDoctors, setShowDoctors] = useState(false);
  const [showPatients, setShowPatients] = useState(false);
  const onMap = useQuery({
    queryKey: ["places", "customers"],
    queryFn: () => api<CustomersOnMap>("/api/places/customers"),
    // Always: the area's doctors and patients are counted in "Your area" (1 Dec).
    enabled: Boolean(me),
    retry: false,
  });
  const [doctorId, setDoctorId] = useState<number | null>(null);
  const peopleNow = useQuery({
    queryKey: ["field", "live"],
    queryFn: () => api<LivePeople>("/api/field/where"),
    enabled: showPeopleToday,
    refetchInterval: 60_000,
    retry: false,
  });
  const peopleDay = useQuery({
    queryKey: ["mr", "map", null, null],
    queryFn: () => api<{ people: { id: number; points: { place: string }[] }[] }>("/api/mr/map"),
    enabled: showPeopleToday,
    refetchInterval: 60_000,
    retry: false,
  });
  const beforeOf = useMemo(() => new Map((joins.data?.before ?? []).map((one) => [one.code, one.business])), [joins.data]);
  /** A seller no longer on the chart; a hospital that never bought there. */
  const EARLIER = "#475569";
  /** The hospital opened in the list (from the search or pressed). */
  const [hospitalCode, setHospitalCode] = useState<string | null>(null);
  const shownMode: Mode = canRead && holders.data ? mode : "regions";
  const colourOf = useMemo(
    () => new Map((holders.data?.businesses ?? []).map((one, at) => [one.id, BUSINESS_COLOURS[at % BUSINESS_COLOURS.length] as string])),
    [holders.data],
  );
  /** A hospital's colour by who sold it the most in Zoho: that business's, an earlier seller's grey,
   *  white when it never bought there. */
  const beforeColour = (code: string): string => {
    if (!beforeOf.has(code)) return "#ffffff";
    const name = beforeOf.get(code);
    const business = holders.data?.businesses.find((one) => one.name === name);
    return business ? (colourOf.get(business.id) ?? EARLIER) : EARLIER;
  };
  /** A place's code and the codes above it, narrowest first. */
  const chainOf = (code: string): string[] => {
    const place = byCode.get(code);
    if (!place) return [code];
    if (place.level === "region") return [code];
    if (place.level === "province") return [code, place.region as string];
    return [code, place.province as string, place.region as string];
  };
  /** The business holding a place: its own grant, else its province's, else its region's. */
  const businessOf = (code: string) => {
    for (const one of chainOf(code)) {
      const grant = holders.data?.grants.find((g) => g.code === one);
      if (grant) return { grant, from: one };
    }
    return null;
  };
  /** The territory (seat) a place is split to within its business, the narrowest first. */
  const territoryOf = (code: string, unitId: number) => {
    for (const one of chainOf(code)) {
      const seat = holders.data?.seats.find((x) => x.code === one && x.unitId === unitId);
      if (seat) return { seat, from: one };
    }
    return null;
  };
  // ---- a seller's own area (30 Nov, phase A): the places split to their seats ----
  const seller = Boolean(me) && !canRead;
  const mine = useQuery({ queryKey: ["places", "mine"], queryFn: () => api<MyPlaces>("/api/places/mine"), enabled: seller });
  const myCodes = useMemo(() => (mine.data?.seats ?? []).flatMap((one) => one.places), [mine.data]);
  /** In the seller's area: the place itself, or its province or region, is theirs. */
  const inMine = (code: string) => chainOf(code).some((one) => myCodes.includes(one));
  /** A region or province holding some of the seller's places. */
  const myHq = (code: string) => (mine.data?.seats ?? []).find((one) => one.places.some((place) => chainOf(code).includes(place)))?.hq ?? null;
  // A seller lands on their own area: the province (or region) all their places are in, so their
  // towns show in their colour with each hospital (once, when the map opens with no place in it).
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || !seller || !mine.data || byCode.size === 0) return;
    landed.current = true;
    // No places yet: say so first, rather than the whole country's hospitals.
    if (regionCode || !myCodes.length) return;
    const chains = myCodes.map((code) => chainOf(code).slice().reverse());
    const shared = (chains[0] ?? []).filter((code, at) => chains.every((chain) => chain[at] === code));
    const deepest = shared.map((code) => byCode.get(code)).filter((one): one is Place => Boolean(one) && one?.level !== "city" && one?.level !== "municipality").pop();
    if (deepest) open(deepest);
  }, [seller, mine.data, byCode, myCodes, regionCode]);
  // ---- sales on the map (30 Nov, phase 4): each place's sales over a period, without VAT ----
  const [salesSpan, setSalesSpan] = useState<SalesSpan>("month");
  const salesPeriod = spanOf(salesSpan);
  const salesMap = useQuery({
    queryKey: ["places", "sales", salesPeriod.from, salesPeriod.to],
    queryFn: () => api<SalesOnMap>(`/api/places/sales?from=${salesPeriod.from}&to=${salesPeriod.to}`),
    // Always: the area's sales are in "Your area" (1 Dec), and the map's colours when asked.
    enabled: Boolean(me),
  });
  // ---- the area being looked at (1 Dec, revamp phase 1; Aryan: "Javed's area marked on the map
  // with a boundary, who works in it, how many hospitals"): a head's business, a lead's or MedRep's
  // own places; the CEO and the desks look at the whole country or pick a business ----
  const [lookPicked, setLookPicked] = useState<number | "all" | null>(null);
  const splitUnits = holders.data?.can.split ?? [];
  const lookUnit: number | null = seller || !holders.data ? null : lookPicked === "all" ? null : (lookPicked ?? splitUnits[0] ?? null);
  const lookBusiness = holders.data?.businesses.find((one) => one.id === lookUnit) ?? null;
  const areaCodes: string[] | null = seller
    ? myCodes
    : lookUnit !== null
      ? (holders.data?.grants ?? []).filter((one) => one.unitId === lookUnit).map((one) => one.code)
      : null;
  const areaKey = areaCodes ? areaCodes.join(",") : "all";
  const areaSet = useMemo(() => (areaCodes ? new Set(areaCodes) : null), [areaKey]);
  const parts: Part[] = useMemo(() => {
    if (seller)
      return (mine.data?.seats ?? []).map((one) => ({ key: `seat-${one.seatId}`, name: me?.name ?? "You", sub: `${one.hq}${one.acting ? " (acting)" : ""}`, colour: MINE, codes: one.places, vacant: false }));
    if (!holders.data) return [];
    const data = holders.data;
    if (lookUnit === null)
      return data.businesses.map((one) => ({
        key: `unit-${one.id}`,
        name: one.name,
        sub: one.head ?? "No head yet",
        colour: colourOf.get(one.id) ?? NOBODY,
        codes: data.grants.filter((grant) => grant.unitId === one.id).map((grant) => grant.code),
        vacant: false,
      }));
    const seats = new Map<number, Part>();
    for (const one of data.seats) {
      if (one.unitId !== lookUnit) continue;
      const part = seats.get(one.seatId) ?? {
        key: `seat-${one.seatId}`,
        name: one.holder ?? one.seat,
        sub: one.holder ? one.hq : "Vacant seat",
        colour: PERSON_COLOURS[seats.size % PERSON_COLOURS.length] as string,
        codes: [],
        vacant: !one.holder,
      };
      part.codes.push(one.code);
      seats.set(one.seatId, part);
    }
    return [...seats.values()];
  }, [seller, mine.data, holders.data, lookUnit, colourOf, me?.name]);
  const partCodes = useMemo(() => {
    const found = new Map<string, Part>();
    for (const part of parts) for (const code of part.codes) if (!found.has(code)) found.set(code, part);
    return found;
  }, [parts]);
  /** In the area: the place itself, its province or its region is (all, over the whole country). */
  const inArea = (code: string) => !areaSet || chainOf(code).some((one) => areaSet.has(one));
  /** In the area, or holding some of it. */
  const touchesArea = (code: string) => !areaSet || inArea(code) || [...areaSet].some((one) => chainOf(one).includes(code));
  /** Whose part a place is: the narrowest first. */
  const partOf = (code: string): Part | null => {
    for (const one of chainOf(code)) {
      const part = partCodes.get(one);
      if (part) return part;
    }
    return null;
  };
  /** The parts with land inside a place, not the whole of it. */
  const partsInside = (code: string) => parts.filter((part) => part.codes.some((one) => one !== code && chainOf(one).includes(code)));
  /** A place's colour when the map shows who works where. */
  const areaFill = (code: string): Paint => {
    const part = partOf(code);
    if (part) return { fill: part.colour, op: 0.55 };
    if (!touchesArea(code)) return { fill: FADED, op: 0.55 };
    const inside = partsInside(code);
    if (inside.length) return { fill: inside.length === 1 ? (inside[0] as Part).colour : "#94a3b8", op: 0.28 };
    return inArea(code) ? { fill: UNSPLIT, op: 0.4 } : { fill: FADED, op: 0.55 };
  };
  /** The area shown by its people: a head's, a seller's (over the country the businesses colour it). */
  const areaView = seller ? Boolean(mine.data) : lookUnit !== null && mode === "holders";
  // Over the country, the area's provinces are drawn, so each person's part shows without opening.
  const areaRegions = useMemo(
    () => [...new Set([...(areaSet ?? [])].map((code) => (byCode.get(code)?.level === "region" ? code : byCode.get(code)?.region)).filter((one): one is string => Boolean(one)))],
    [areaSet, byCode],
  );
  const areaTownFiles = useMemo(
    () => [...new Set([...(areaSet ?? [])].filter((code) => ["city", "municipality"].includes(byCode.get(code)?.level ?? "")).map((code) => byCode.get(code)?.province as string))],
    [areaSet, byCode],
  );
  const provinceFiles = useQueries({
    queries: areaRegions.map((code) => ({ queryKey: ["geo", "provinces", code], queryFn: () => fetchJson<Collection>(`/maps/geo/provinces/${code}.json`), staleTime: Number.POSITIVE_INFINITY })),
  });
  const townFiles = useQueries({
    queries: areaTownFiles.map((code) => ({ queryKey: ["geo", "towns", code], queryFn: () => fetchJson<Collection>(`/maps/geo/towns/${code}.json`), staleTime: Number.POSITIVE_INFINITY })),
  });
  const provinceFilesKey = provinceFiles.map((one) => one.dataUpdatedAt).join(",");
  const townFilesKey = townFiles.map((one) => one.dataUpdatedAt).join(",");
  const countryProvinces = useMemo((): Collection | null => {
    if (!provinceFiles.length || provinceFiles.some((one) => !one.data)) return null;
    return { type: "FeatureCollection", features: provinceFiles.flatMap((one) => one.data?.features ?? []) };
  }, [provinceFilesKey]);
  /** The area's one outline (its places joined, inner borders gone). */
  const outline = useMemo((): Collection => {
    if (!areaSet || !areaSet.size) return EMPTY;
    const shapes = new Map<string, unknown>();
    for (const feature of regions.data?.features ?? []) shapes.set(feature.properties.code as string, feature.geometry);
    for (const file of [...provinceFiles, ...townFiles]) for (const feature of file.data?.features ?? []) shapes.set(feature.properties.code as string, feature.geometry);
    const pieces = [...areaSet]
      .filter((code) => !chainOf(code).slice(1).some((above) => areaSet.has(above)))
      .map((code) => shapes.get(code) as { type: string; coordinates: Geom } | undefined)
      .filter((one): one is { type: string; coordinates: Geom } => Boolean(one));
    if (!pieces.length) return EMPTY;
    try {
      const [first, ...rest] = pieces.map((one) => one.coordinates);
      const joined = polygonClipping.union(first as Geom, ...rest);
      return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: joined } }] };
    } catch {
      return { type: "FeatureCollection", features: pieces.map((one) => ({ type: "Feature", properties: {}, geometry: one })) };
    }
  }, [areaSet, regions.data, provinceFilesKey, townFilesKey, byCode]);
  /** Some places in words: "2 regions · 3 provinces · 5 towns". */
  const placeWords = (codes: string[]): string => {
    const n = { region: 0, province: 0, town: 0 };
    for (const code of codes) {
      const level = byCode.get(code)?.level;
      if (level === "region") n.region++;
      else if (level === "province") n.province++;
      else if (level) n.town++;
    }
    return [n.region && words(n.region, "region", "regions"), n.province && words(n.province, "province", "provinces"), n.town && words(n.town, "town", "towns")].filter(Boolean).join(" · ") || "No places yet";
  };
  /** The box around some places. */
  const boxOf = (codes: string[]): Box | null => {
    const boxes = codes.map((code) => byCode.get(code)?.box).filter((one): one is Box => Boolean(one));
    if (!boxes.length) return null;
    return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  };
  /** The area's figures, and each part's: hospitals (the registry's), doctors, patients and sales
   *  (what this person sees), counted by the town each is in. */
  const tally = useMemo(() => {
    type Figures = { hospitals: number; doctors: number; patients: number; sales: number };
    const blank = (): Figures => ({ hospitals: 0, doctors: 0, patients: 0, sales: 0 });
    const rows = new Map<string, Figures>();
    const area = blank();
    const add = (town: string | null, field: keyof Figures, n: number) => {
      if (!town || !inArea(town)) return;
      const key = partOf(town)?.key ?? "nobody";
      area[field] += n;
      const row = rows.get(key) ?? blank();
      row[field] += n;
      rows.set(key, row);
    };
    for (const one of hospitals.data?.hospitals ?? []) add(one.town, "hospitals", 1);
    for (const one of onMap.data?.doctors ?? []) add(one.town, "doctors", 1);
    for (const one of onMap.data?.patients ?? []) add(one.town, "patients", one.count);
    for (const one of salesMap.data?.towns ?? []) add(one.town, "sales", one.net);
    return { rows, area };
  }, [hospitals.data, onMap.data, salesMap.data, areaSet, partCodes, byCode]);
  /** The area's places nobody works yet: provinces in a business's area, regions over the country. */
  const nobodyYet = useMemo(() => {
    if (seller || !holders.data) return [];
    const level = lookUnit === null ? "region" : "province";
    return (index.data?.places ?? []).filter((one) => one.level === level && inArea(one.code) && !partOf(one.code) && partsInside(one.code).length === 0);
  }, [seller, holders.data, lookUnit, index.data, areaSet, partCodes]);
  const partNameRef = useRef((_code: string): string | null => null);
  partNameRef.current = (code: string) => (seller || mode === "holders" ? (partOf(code)?.name ?? (inArea(code) && touchesArea(code) ? "nobody yet" : null)) : null);
  /** Each region's, province's and town's sales in the period. */
  const salesNet = useMemo(() => {
    const net = new Map<string, number>();
    for (const one of salesMap.data?.towns ?? [])
      for (const code of [one.town, one.province, one.region]) if (code) net.set(code, (net.get(code) ?? 0) + one.net);
    return net;
  }, [salesMap.data]);
  /** The most sold by one place at each level, for the shades. */
  const salesTop = useMemo(() => {
    const top = new Map<string, number>();
    for (const [code, net] of salesNet) {
      const level = byCode.get(code)?.level ?? "";
      const key = level === "city" || level === "municipality" ? "town" : level;
      top.set(key, Math.max(top.get(key) ?? 0, net));
    }
    return top;
  }, [salesNet, byCode]);
  const salesShade = (code: string): string => {
    const net = salesNet.get(code) ?? 0;
    if (net <= 0) return NOBODY;
    const level = byCode.get(code)?.level ?? "";
    const top = salesTop.get(level === "city" || level === "municipality" ? "town" : level) ?? net;
    const step = Math.min(SALES_GREENS.length - 1, Math.floor(Math.sqrt(net / top) * SALES_GREENS.length));
    return SALES_GREENS[step] as string;
  };
  const salesNetRef = useRef((code: string) => salesNet.get(code) ?? 0);
  salesNetRef.current = (code: string) => salesNet.get(code) ?? 0;
  const salesOnRef = useRef(false);
  salesOnRef.current = canRead && mode === "sales" && Boolean(salesMap.data);
  const fillOf = (code: string): Paint | undefined => {
    if (!seller && canRead && mode === "sales") return { fill: salesMap.data ? salesShade(code) : NOBODY };
    if (seller) return mine.data ? areaFill(code) : undefined;
    if (shownMode !== "holders") return undefined;
    // Who works where (1 Dec): each person's part (over the country, each business's), the area's
    // places nobody works yet, the rest faded.
    return areaFill(code);
  };

  /** Opens a place: its region, province and town in the address (Back goes back up). */
  const open = (place: Place | null) => {
    const next = new URLSearchParams();
    if (place) {
      if (place.level === "region") next.set("region", place.code);
      if (place.level === "province") {
        next.set("region", place.region as string);
        next.set("province", place.code);
      }
      if (place.level === "city" || place.level === "municipality") {
        next.set("region", place.region as string);
        next.set("province", place.province as string);
        next.set("town", place.code);
      }
    }
    setParams(next);
  };

  // ---- the map ----
  const holder = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // Full screen: the map covers the whole window (the menu and the column beside it go); where the
  // browser allows it, the browser's own full screen too. Esc, or the button, comes back.
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFull(false);
    };
    // The browser's own full screen left (its Esc): the map comes back to the page too.
    const left = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", left);
    };
  }, [full]);
  const toggleFull = async () => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      return;
    }
    setFull(true);
    await document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  // The map fits its new size at once.
  useEffect(() => {
    const id = window.setTimeout(() => mapRef.current?.resize(), 60);
    return () => window.clearTimeout(id);
  }, [full]);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ code: string; name: string; level: string; x: number; y: number } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const byCodeRef = useRef(byCode);
  byCodeRef.current = byCode;
  // "Your area" first (1 Dec): who works where and what is in it.
  // "Your area" first (1 Dec): who works where and what is in it.
  const [tab, setTab] = useState<"area" | "details" | "hospitals" | "places">("area");
  /** The side panel covers the map's right side on a wide screen: the map fits beside it. */
  const [panelOpen, setPanelOpen] = useState(true);
  const fitPadding = () => ({ top: 80, bottom: 40, left: 40, right: panelOpen ? 440 : 40 });
  /** Fits the map to some places (a part pressed in "Your area"). */
  const fitTo = (codes: string[]) => {
    const box = boxOf(codes);
    if (box) mapRef.current?.fitBounds(box as LngLatBoundsLike, { padding: fitPadding(), duration: 600, maxZoom: 11 });
  };
  const pickHospital = (code: string | null) => {
    setHospitalCode(code);
    if (code) {
      setDoctorId(null);
      setPanelOpen(true);
    }
  };
  const pickDoctor = (id: number | null) => {
    setDoctorId(id);
    if (id !== null) {
      setHospitalCode(null);
      setPanelOpen(true);
    }
  };
  const pickDoctorRef = useRef(pickDoctor);
  pickDoctorRef.current = pickDoctor;
  const pickHospitalRef = useRef(pickHospital);

  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: holder.current,
      style: BASEMAP,
      bounds: PHILIPPINES as LngLatBoundsLike,
      fitBoundsOptions: { padding: 20 },
      minZoom: 4,
      maxZoom: 17,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    map.on("load", () => {
      // The street map's own place names wait until one zooms in, so the regions' names show whole
      // over the country; its roads and towns stay for the close look.
      for (const layer of map.getStyle().layers ?? [])
        if (layer.type === "symbol" && (layer as { "source-layer"?: string })["source-layer"] === "place") map.setLayerZoomRange(layer.id, 8, 24);
      for (const id of ["regions", "provinces", "towns"]) {
        map.addSource(id, { type: "geojson", data: asData(EMPTY), promoteId: "code" });
        // Each place's one name, at the middle of its biggest piece of land.
        map.addSource(`${id}-names`, { type: "geojson", data: asData(EMPTY) });
      }
      const regionColour: maplibregl.ExpressionSpecification = [
        "match",
        ["get", "code"],
        ...Object.entries(REGION_COLOUR).flat(),
        "#94a3b8",
      ] as unknown as maplibregl.ExpressionSpecification;
      // Regions: their colour, lighter when one is open; outlined.
      map.addLayer({
        id: "region-fill",
        type: "fill",
        source: "regions",
        paint: {
          "fill-color": ["coalesce", ["get", "fill"], regionColour],
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "open"], false],
            0.06,
            ["boolean", ["feature-state", "hover"], false],
            ["min", 0.8, ["+", ["coalesce", ["get", "op"], 0.35], 0.2]],
            ["coalesce", ["get", "op"], 0.35],
          ],
        },
      });
      map.addLayer({ id: "region-line", type: "line", source: "regions", paint: { "line-color": "#334155", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 1] } });
      // A region's provinces.
      map.addLayer({
        id: "province-fill",
        type: "fill",
        source: "provinces",
        paint: {
          "fill-color": ["case", ["boolean", ["feature-state", "open"], false], "#0f172a", ["coalesce", ["get", "fill"], "#38bdf8"]],
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "open"], false],
            0.04,
            ["boolean", ["feature-state", "hover"], false],
            ["min", 0.8, ["+", ["coalesce", ["get", "op"], 0.18], 0.22]],
            ["coalesce", ["get", "op"], 0.18],
          ],
        },
      });
      map.addLayer({ id: "province-line", type: "line", source: "provinces", paint: { "line-color": "#0369a1", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 1.2] } });
      // A province's cities (deeper) and municipalities.
      map.addLayer({
        id: "town-fill",
        type: "fill",
        source: "towns",
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["feature-state", "open"], false],
            "#f97316",
            ["has", "fill"],
            ["get", "fill"],
            ["==", ["get", "level"], "city"],
            "#6366f1",
            "#a5b4fc",
          ],
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "open"], false],
            0.45,
            ["boolean", ["feature-state", "hover"], false],
            ["min", 0.8, ["+", ["coalesce", ["get", "op"], 0.22], 0.25]],
            ["coalesce", ["get", "op"], 0.22],
          ],
        },
      });
      map.addLayer({ id: "town-line", type: "line", source: "towns", paint: { "line-color": "#4338ca", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 0.8] } });
      // The area's one outline (1 Dec): a white edge under a strong blue line, over every border.
      map.addSource("area-outline", { type: "geojson", data: asData(EMPTY) });
      map.addLayer({ id: "area-outline-edge", type: "line", source: "area-outline", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 } });
      map.addLayer({ id: "area-outline", type: "line", source: "area-outline", paint: { "line-color": "#1d4ed8", "line-width": 3.2 } });
      // Names: the region's short name over the country; a province's and a town's when open.
      const label = (id: string, source: string, size: number, field: maplibregl.ExpressionSpecification) =>
        map.addLayer({
          id,
          type: "symbol",
          source,
          layout: {
            "text-field": field,
            "text-size": size,
            "text-font": ["Noto Sans Bold"],
            "text-max-width": 8,
            "symbol-placement": "point",
            "text-variable-anchor": ["center", "top", "bottom", "left", "right"],
            "text-radial-offset": 0.4,
          },
          paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
        });
      label("region-name", "regions-names", 12, ["get", "name"]);
      label("province-name", "provinces-names", 11.5, ["get", "name"]);
      label("town-name", "towns-names", 11, ["get", "name"]);
      // Hospitals: one circle per province (per town once a province is open), its size and number
      // the hospitals there.
      map.addSource("hospitals", { type: "geojson", data: asData(EMPTY) });
      map.addLayer({
        id: "hospital-dot",
        type: "circle",
        source: "hospitals",
        paint: {
          "circle-color": "#be123c",
          "circle-opacity": 0.85,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 8, 10, 12, 40, 17, 120, 23],
        },
      });
      // Inside an open province: each hospital its own dot, filled when it is our customer, bigger by
      // level; the opened one ringed.
      map.addSource("hospital-pins", { type: "geojson", data: asData(EMPTY) });
      map.addLayer({
        id: "hospital-pin",
        type: "circle",
        source: "hospital-pins",
        paint: {
          "circle-color": ["coalesce", ["get", "fill"], ["case", ["get", "ours"], "#be123c", "#ffffff"]],
          "circle-stroke-color": "#be123c",
          "circle-stroke-width": 2,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, ["+", 3, ["get", "level"]], 13, ["+", 6, ["*", 2, ["get", "level"]]]],
        },
      });
      map.addLayer({
        id: "hospital-pin-open",
        type: "circle",
        source: "hospital-pins",
        filter: ["==", ["get", "code"], ""],
        paint: { "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#0f172a", "circle-stroke-width": 3, "circle-radius": 14 },
      });
      map.addLayer({
        id: "hospital-pin-name",
        type: "symbol",
        source: "hospital-pins",
        minzoom: 12,
        layout: {
          "text-field": ["get", "name"],
          "text-size": 10.5,
          "text-font": ["Noto Sans Regular"],
          "text-max-width": 10,
          "text-variable-anchor": ["top", "bottom", "left", "right"],
          "text-radial-offset": 1,
        },
        paint: { "text-color": "#881337", "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
      });
      // Doctors (violet, named when close) and patients (teal counts per town or province).
      map.addSource("doctors", { type: "geojson", data: asData(EMPTY) });
      map.addSource("patients", { type: "geojson", data: asData(EMPTY) });
      map.addLayer({
        id: "patient-dot",
        type: "circle",
        source: "patients",
        paint: {
          "circle-color": "#0d9488",
          "circle-opacity": 0.85,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 9, 20, 14, 200, 22],
          // Beside the place's hospital count, not on it (both stand at the place's middle).
          "circle-translate": [18, -18],
        },
      });
      map.addLayer({
        id: "patient-count",
        type: "symbol",
        source: "patients",
        layout: { "text-field": ["to-string", ["get", "count"]], "text-size": 11, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
        paint: { "text-color": "#ffffff", "text-translate": [18, -18] },
      });
      map.addLayer({
        id: "doctor-dot",
        type: "circle",
        source: "doctors",
        paint: { "circle-color": "#7c3aed", "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 4, 13, 7], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5 },
      });
      map.addLayer({
        id: "doctor-name",
        type: "symbol",
        source: "doctors",
        minzoom: 12,
        layout: { "text-field": ["get", "name"], "text-size": 10.5, "text-font": ["Noto Sans Regular"], "text-offset": [0, 1], "text-anchor": "top" },
        paint: { "text-color": "#5b21b6", "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
      });
      // People today, above the places, below the hospitals' counts.
      addPeopleLayers(map);
      map.addLayer({
        id: "hospital-count",
        type: "symbol",
        source: "hospitals",
        layout: { "text-field": ["to-string", ["get", "count"]], "text-size": 11, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
        paint: { "text-color": "#ffffff" },
      });

      const layers: [string, string][] = [
        ["town-fill", "towns"],
        ["province-fill", "provinces"],
        ["region-fill", "regions"],
      ];
      let hovered: { source: string; id: string } | null = null;
      // A dot is pressed a few pixels around it too (a finger on a phone, a hand on a mouse).
      const near = (point: { x: number; y: number }): [[number, number], [number, number]] => [
        [point.x - 7, point.y - 7],
        [point.x + 7, point.y + 7],
      ];
      map.on("mousemove", (event) => {
        const doctor = map.queryRenderedFeatures(near(event.point), { layers: ["doctor-dot"] })[0];
        if (doctor) {
          if (hovered) map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
          setHover({ code: "", name: String(doctor.properties?.name ?? ""), level: "doctor", x: event.point.x, y: event.point.y });
          map.getCanvas().style.cursor = "pointer";
          return;
        }
        const counted = map.queryRenderedFeatures(event.point, { layers: ["patient-dot"] })[0];
        if (counted) {
          if (hovered) map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
          const n = Number(counted.properties?.count ?? 0);
          setHover({ code: "", name: `${n} ${n === 1 ? "patient" : "patients"}`, level: byCodeRef.current.get(String(counted.properties?.code))?.name ?? "", x: event.point.x, y: event.point.y });
          map.getCanvas().style.cursor = "pointer";
          return;
        }
        const pin = map.queryRenderedFeatures(near(event.point), { layers: ["hospital-pin"] })[0];
        if (pin) {
          if (hovered) map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
          setHover({ code: "", name: String(pin.properties?.name ?? ""), level: pin.properties?.ours ? "our customer" : "hospital", x: event.point.x, y: event.point.y });
          map.getCanvas().style.cursor = "pointer";
          return;
        }
        const dot = map.queryRenderedFeatures(event.point, { layers: ["hospital-dot"] })[0];
        if (dot) {
          if (hovered) map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
          const place = byCodeRef.current.get(dot.properties?.code as string);
          const n = Number(dot.properties?.count ?? 0);
          setHover({ code: place?.code ?? "", name: `${n} ${n === 1 ? "hospital" : "hospitals"}`, level: place?.name ?? "", x: event.point.x, y: event.point.y });
          map.getCanvas().style.cursor = "pointer";
          return;
        }
        const hit = map.queryRenderedFeatures(event.point, { layers: layers.map(([layer]) => layer) })[0];
        const source = hit?.source ?? null;
        const code = (hit?.properties?.code as string | undefined) ?? null;
        if (hovered && (hovered.source !== source || hovered.id !== code)) {
          map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
        }
        if (source && code) {
          map.setFeatureState({ source, id: code }, { hover: true });
          hovered = { source, id: code };
          const place = byCodeRef.current.get(code);
          setHover(
            place
              ? {
                  code,
                  name: place.level === "region" ? regionWords(place.name).short : place.name,
                  // Its sales in the period, when the map is coloured by them.
                  level: salesOnRef.current
                    ? `${LEVEL_WORD[place.level]} · ${peso(salesNetRef.current(code))} sold`
                    : `${LEVEL_WORD[place.level]}${partNameRef.current(code) ? ` · ${partNameRef.current(code)}` : ""}`,
                  x: event.point.x,
                  y: event.point.y,
                }
              : null,
          );
        } else setHover(null);
        map.getCanvas().style.cursor = code ? "pointer" : "";
      });
      map.on("mouseout", () => setHover(null));
      map.on("click", (event) => {
        const doctor = map.queryRenderedFeatures(near(event.point), { layers: ["doctor-dot"] })[0];
        if (doctor) {
          pickDoctorRef.current(Number(doctor.properties?.id));
          return;
        }
        const counted = map.queryRenderedFeatures(event.point, { layers: ["patient-dot"] })[0];
        if (counted) {
          const where = byCodeRef.current.get(String(counted.properties?.code));
          if (where) openRef.current(where);
          return;
        }
        const pin = map.queryRenderedFeatures(near(event.point), { layers: ["hospital-pin"] })[0];
        if (pin) {
          pickHospitalRef.current(String(pin.properties?.code));
          return;
        }
        const dot = map.queryRenderedFeatures(event.point, { layers: ["hospital-dot"] })[0];
        const hit = dot ?? map.queryRenderedFeatures(event.point, { layers: layers.map(([layer]) => layer) })[0];
        const code = hit?.properties?.code as string | undefined;
        const place = code ? byCodeRef.current.get(code) : undefined;
        if (place) openRef.current(place);
      });
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  /** A level's shapes, and one name point for each (a region by its short name). */
  const show = (map: MapLibre, id: string, data: Collection, short = false) => {
    const coloured: Collection = {
      ...data,
      features: data.features.map((one) => {
        const code = one.properties.code as string;
        // Over the country the area's provinces are drawn on its regions: those regions stay clear.
        const paint: Paint | undefined = id === "regions" && areaView && !regionCode && countryProvinces && touchesArea(code) ? { fill: CLEAR, op: 0 } : fillOf(code);
        return paint ? { ...one, properties: { ...one.properties, fill: paint.fill, ...(paint.op === undefined ? {} : { op: paint.op }) } } : one;
      }),
    };
    (map.getSource(id) as GeoJSONSource).setData(asData(coloured));
    const names: Collection = {
      type: "FeatureCollection",
      features: data.features.map((one) => ({
        type: "Feature",
        properties: { name: short ? regionWords(one.properties.name as string).short : one.properties.name },
        geometry: { type: "Point", coordinates: one.properties.at },
      })),
    };
    (map.getSource(`${id}-names`) as GeoJSONSource).setData(asData(names));
  };
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !regions.data) return;
    show(map, "regions", regions.data, true);
  }, [ready, regions.data, shownMode, holders.data, mine.data, mode, salesMap.data, regionCode, areaKey, parts, countryProvinces]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "provinces", regionCode && provinces.data ? provinces.data : !regionCode && areaView && countryProvinces ? countryProvinces : EMPTY);
  }, [ready, regionCode, provinces.data, shownMode, holders.data, mine.data, mode, salesMap.data, areaKey, parts, countryProvinces, areaView]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "towns", provinceCode && towns.data ? towns.data : EMPTY);
  }, [ready, provinceCode, towns.data, shownMode, holders.data, mine.data, mode, salesMap.data, areaKey, parts]);
  // The area's outline (1 Dec): one line round all of it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("area-outline") as GeoJSONSource | undefined)?.setData(asData(areaView || (seller && mine.data) ? outline : EMPTY));
  }, [ready, outline, areaView, seller, mine.data]);

  /** Each hospital's place: its town, province and region. */
  const hospitalPlace = (one: RegistryHospital) => {
    const where = byCode.get(one.town);
    return { town: one.town, province: where?.province ?? "", region: where?.region ?? "" };
  };
  // The circles: per province over the country and a region, per town inside an open province.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !hospitals.data || byCode.size === 0) return;
    const counts = new Map<string, number>();
    const pins: Feature[] = [];
    if (showHospitals)
      for (const one of hospitals.data.hospitals) {
        // A head's or seller's map counts their own area's hospitals only (1 Dec).
        if (areaCodes && !inArea(one.town)) continue;
        const at = hospitalPlace(one);
        if (provinceCode) {
          if (at.province === provinceCode)
            pins.push({
              type: "Feature",
              properties: {
                code: one.code,
                name: one.name,
                level: one.level ?? 1,
                ours: oursCodes.has(one.code),
                // Coloured by who sold it the most in Zoho before this CRM, when asked (30 Nov).
                ...(colourBefore ? { fill: beforeColour(one.code) } : {}),
              },
              geometry: { type: "Point", coordinates: one.at },
            });
          continue;
        }
        if (regionCode && at.region !== regionCode) continue;
        counts.set(at.province, (counts.get(at.province) ?? 0) + 1);
      }
    (map.getSource("hospital-pins") as GeoJSONSource).setData(asData({ type: "FeatureCollection", features: pins }));
    const points = hospitals.data.points;
    (map.getSource("hospitals") as GeoJSONSource).setData(
      asData({
        type: "FeatureCollection",
        features: [...counts]
          .filter(([code]) => points[code])
          .map(([code, n]) => ({ type: "Feature", properties: { code, count: n }, geometry: { type: "Point", coordinates: points[code] } })),
      }),
    );
  }, [ready, hospitals.data, byCode, showHospitals, regionCode, provinceCode, oursCodes, colourBefore, joins.data, holders.data, areaKey]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setFilter("hospital-pin-open", ["==", ["get", "code"], hospitalCode ?? ""]);
  }, [ready, hospitalCode]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const dayOf = new Map((peopleDay.data?.people ?? []).map((one) => [one.id, one.points.map((point) => point.place)]));
    const people: PersonPlaces[] = showPeopleToday
      ? (peopleNow.data?.people ?? []).map((one) => ({ id: one.personId, name: one.name, now: one.place, day: dayOf.get(one.personId) ?? [] }))
      : [];
    showPeople(map, people);
  }, [ready, showPeopleToday, peopleNow.data, peopleDay.data]);
  // Doctors where they are; patients counted per province, or per town inside an open province.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.getSource("doctors")) return;
    const data = onMap.data;
    (map.getSource("doctors") as GeoJSONSource).setData(
      asData({
        type: "FeatureCollection",
        features:
          showDoctors && data
            ? data.doctors.map((one) => ({ type: "Feature", properties: { id: one.id, name: one.name }, geometry: { type: "Point", coordinates: one.at } }))
            : [],
      }),
    );
    const counts = new Map<string, number>();
    if (showPatients && data)
      for (const one of data.patients) {
        if (provinceCode && one.province !== provinceCode) continue;
        const key = provinceCode ? one.town : (one.province ?? one.town);
        counts.set(key, (counts.get(key) ?? 0) + one.count);
      }
    (map.getSource("patients") as GeoJSONSource).setData(
      asData({
        type: "FeatureCollection",
        features: [...counts]
          .filter(([code]) => data?.points[code])
          .map(([code, count]) => ({ type: "Feature", properties: { code, count }, geometry: { type: "Point", coordinates: data?.points[code] } })),
      }),
    );
  }, [ready, onMap.data, showDoctors, showPatients, provinceCode]);
  const openedDoctor = doctorId !== null ? onMap.data?.doctors.find((one) => one.id === doctorId) : undefined;
  const openedHospital = hospitalCode ? hospitals.data?.hospitals.find((one) => one.code === hospitalCode) : undefined;

  // What is open is marked, its parents faded, and the map flies to it.
  const opened = useRef<{ source: string; id: string }[]>([]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !regions.data) return;
    for (const one of opened.current) if (map.getSource(one.source)) map.setFeatureState(one, { open: false });
    const now: { source: string; id: string }[] = [];
    if (regionCode) now.push({ source: "regions", id: regionCode });
    if (provinceCode && provinces.data) now.push({ source: "provinces", id: provinceCode });
    if (townCode && towns.data) now.push({ source: "towns", id: townCode });
    for (const one of now) map.setFeatureState(one, { open: true });
    opened.current = now;
    map.setLayoutProperty("region-name", "visibility", regionCode ? "none" : "visible");
    map.setLayoutProperty("province-name", "visibility", provinceCode ? "none" : "visible");
    // With nothing open, one lands on the area being looked at (a seller's, a head's, a business
    // picked), else the whole country; the floating panel kept clear.
    const box = (town ?? province ?? region)?.box ?? (areaCodes?.length ? boxOf(areaCodes) : null) ?? PHILIPPINES;
    map.fitBounds(box as LngLatBoundsLike, { padding: fitPadding(), duration: 700, maxZoom: town ? 13 : 12 });
  }, [ready, regions.data, provinces.data, towns.data, regionCode, provinceCode, townCode, region, province, town, areaKey, byCode]);

  // ---- the list beside the map ----
  const children = useMemo(() => {
    const all = index.data?.places ?? [];
    if (province) return all.filter((one) => one.province === province.code && (one.level === "city" || one.level === "municipality"));
    if (region) return all.filter((one) => one.level === "province" && one.region === region.code);
    return all.filter((one) => one.level === "region");
  }, [index.data, region, province]);
  const [typed, setTyped] = useState("");
  const found = useMemo(() => {
    const needle = typed.trim().toLowerCase();
    if (needle.length < 2) return [];
    const all = index.data?.places ?? [];
    return all
      .filter((one) => one.name.toLowerCase().includes(needle) || (one.level === "region" && regionWords(one.name).short.toLowerCase().includes(needle)))
      .sort((a, b) => Number(!a.name.toLowerCase().startsWith(needle)) - Number(!b.name.toLowerCase().startsWith(needle)) || a.name.localeCompare(b.name))
      .slice(0, 12);
  }, [typed, index.data]);
  const foundHospitals = useMemo(() => {
    const needle = typed.trim().toLowerCase();
    if (needle.length < 3) return [];
    return (hospitals.data?.hospitals ?? [])
      .filter((one) => one.code === needle || one.name.toLowerCase().includes(needle) || one.old.some((name) => name.toLowerCase().includes(needle)))
      .slice(0, 8);
  }, [typed, hospitals.data]);
  const parentWords = (one: Place) =>
    [one.province ? byCode.get(one.province)?.name : null, one.region ? regionWords(byCode.get(one.region)?.name ?? "").short : null].filter(Boolean).join(", ");

  const total = index.data?.places ?? [];
  const counts = {
    regions: total.filter((one) => one.level === "region").length,
    provinces: total.filter((one) => one.level === "province").length,
    cities: total.filter((one) => one.level === "city").length,
    municipalities: total.filter((one) => one.level === "municipality").length,
  };

  const openPlace = town ?? province ?? region ?? null;
  const placeCount = province ? (province.towns ?? 0) : region ? (region.provinces ?? 0) : 18;
  const hasDetails = Boolean(canRead && holders.data && openPlace) || (canRead && mode === "sales");
  const shownTab = tab === "details" && !hasDetails ? "area" : tab === "hospitals" && !(showHospitals && hospitals.data) ? "places" : tab;
  const areaTitle = seller ? "My area" : lookBusiness ? (splitUnits.includes(lookBusiness.id) ? "Your area" : lookBusiness.name) : "Whole country";
  /** The map and the column beside it fill the screen below the page's head (30 Nov: "give the map
   *  more of the screen; the data beside it without scrolling far"). */
  const TALL = "lg:h-[calc(100vh-11rem)] lg:min-h-[540px]";
  return (
    // The map is the page (1 Dec, as the CEO's Company tree: "its design was very good"): a white bar
    // on top, the map under it to the page's end, the tools floating on it, and the panel sliding
    // in at its right side, which hides.
    <div
      ref={card}
      className={
        full
          ? "fixed inset-0 z-[70] flex flex-col overflow-hidden bg-[#f6f7f9]"
          : "flex h-[calc(100vh-6.5rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#f6f7f9]"
      }
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">{seller ? "My territory" : "Territory Map"}</h1>
          {/* The trail: where one is, each step a way back up. */}
      <nav
        aria-label="Where on the map"
        className="mt-0.5 flex flex-wrap items-center gap-0.5 text-[13px]"
      >
        <button type="button" onClick={() => open(null)} className={`rounded px-1 py-0.5 font-semibold ${region ? "text-sky-700 hover:bg-sky-50" : "text-slate-900"}`}>
          Philippines
        </button>
        {region && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <button type="button" onClick={() => open(region)} className={`rounded px-1 py-0.5 font-semibold ${province ? "text-sky-700 hover:bg-sky-50" : "text-slate-900"}`}>
              {regionWords(region.name).short}
            </button>
          </>
        )}
        {province && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <button type="button" onClick={() => open(province)} className={`rounded px-1 py-0.5 font-semibold ${town ? "text-sky-700 hover:bg-sky-50" : "text-slate-900"}`}>
              {province.name}
            </button>
          </>
        )}
        {town && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <span className="rounded px-1 py-0.5 font-semibold text-slate-900">{town.name}</span>
          </>
        )}
        <span className="ml-2 text-[12.5px] text-slate-500">
          {counts.regions} regions · {counts.provinces} provinces · {count(counts.cities + counts.municipalities)} cities and towns
          {hospitals.data ? ` · ${count(hospitals.data.hospitals.length)} hospitals` : ""}
        </span>
      </nav>
        </div>
        {areaModeQuery.data && (me?.role === "ceo" || !seller) ? (
              <div className="flex flex-col items-end gap-0.5">
                {me?.role === "ceo" ? (
                  <fieldset className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[12.5px]">
                    <legend className="sr-only">Areas by</legend>
                    <span className="px-2 text-[11.5px] font-semibold text-slate-500">Areas by</span>
                    {(
                      [
                        ["hq", "HQs"],
                        ["map", "Map territories"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={areaModeQuery.data?.mode === key}
                        disabled={switchAction.busy}
                        onClick={() => areaModeQuery.data?.mode !== key && switchAreas(key)}
                        className={`rounded-md px-2.5 py-1 ${areaModeQuery.data?.mode === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </fieldset>
                ) : (
                  <span className="text-[12px] text-slate-500">Areas by {areaModeQuery.data.mode === "map" ? "the map's territories" : "HQs"}</span>
                )}
                {areaModeQuery.data.by && areaModeQuery.data.at ? (
                  <span className="text-[11px] text-slate-400">
                    set by {areaModeQuery.data.by}, {dayLabel(manilaDay(areaModeQuery.data.at))}
                  </span>
                ) : null}
                <Problem message={switchAction.problem?.message} />
              </div>
            ) : null}
      </header>
      <div className="relative min-h-0 flex-1">
          <div ref={holder} className="!absolute inset-0" aria-label="Map of the Philippines" />
          {/* Full screen (Aryan, 30 Nov: "an option so the side pane goes and only the map shows"):
              the map fills the screen, the trail and key stay on it, Esc or the button comes back. */}
          {/* On the map: where one is (top), what the colours and dots mean (bottom). */}
      {/* The tools on the map, as the Company tree's: zoom, fit, what is shown (each in its own
          colour, 1 Dec: "where the patients are, where the doctors are"), full screen, the panel. */}
      <div className={`pointer-events-none absolute top-4 left-4 z-10 flex flex-wrap items-center gap-2 [&>*]:pointer-events-auto ${panelOpen ? "right-[440px]" : "right-4"}`}>
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {(
          [
            [showHospitals, setShowHospitals, "#be123c", "Hospitals", hospitals.data ? (areaCodes ? tally.area.hospitals : hospitals.data.hospitals.length) : null, true],
            [showDoctors, setShowDoctors, "#7c3aed", "Doctors", onMap.data ? onMap.data.doctors.length : null, true],
            [showPatients, setShowPatients, "#0d9488", "Patients", onMap.data ? onMap.data.patients.reduce((sum, one) => sum + one.count, 0) : null, true],
            [showPeopleToday, setShowPeopleToday, "#0284c7", "People today", peopleNow.data ? peopleNow.data.people.filter((one) => one.place).length : null, canRead],
          ] as const
        )
          .filter((one) => one[5])
          .map(([on, set, colour, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => set(!on)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12px] ${on ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}
            >
              <span className="size-2.5 rounded-full border-2" style={{ borderColor: colour, background: on ? colour : "transparent" }} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void toggleFull()}
          aria-label={full ? "Exit full screen" : "Full screen"}
          title={full ? "Exit full screen" : "Full screen"}
          className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
        >
          {full ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
        </button>
        {!panelOpen && (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Show the panel
          </button>
        )}
      </div>
      <div className="absolute bottom-4 left-4 z-10 flex max-w-[min(26rem,calc(100%-2rem))] flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] shadow-sm">
        <button type="button" onClick={() => setShowKey((now) => !now)} className="self-end text-[11px] font-semibold text-sky-700 hover:underline">
          {showKey ? "Hide the key" : "Show the key"}
        </button>
        {showKey && showHospitals && (
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="size-3 rounded-full border-2 border-rose-700 bg-rose-700" aria-hidden="true" />
              Our customer ({count(oursCodes.size)})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-3 rounded-full border-2 border-rose-700 bg-white" aria-hidden="true" />
              Not ours yet
            </span>
            {!province && <span className="text-slate-400">· open a province: each hospital</span>}
          </span>
        )}
        {showKey && (showDoctors || showPatients) && onMap.data && (onMap.data.doctorsUnplaced > 0 || onMap.data.patientsUnplaced > 0) && (
          <span className="text-[11.5px] text-slate-500">
            Not on the map yet (no place picked): {words(onMap.data.doctorsUnplaced, "doctor", "doctors")}, {words(onMap.data.patientsUnplaced, "patient", "patients")}
          </span>
        )}
        {showKey && showPeopleToday && peopleNow.isError && <span className="text-[11.5px] text-slate-500">People today: not yours to see</span>}
        {showKey && showHospitals && canRead && (
          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-700">
            <input type="checkbox" checked={colourBefore} onChange={(event) => setColourBefore(event.target.checked)} className="size-3.5 accent-slate-700" />
            Colour hospitals by who sold them before (Zoho, to 16 Nov)
          </label>
        )}
        {showKey && showHospitals && canRead && colourBefore && holders.data && (
          <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600">
            {holders.data.businesses.map((one) => (
              <span key={one.id} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: colourOf.get(one.id) }} aria-hidden="true" />
                {one.name}
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full" style={{ background: EARLIER }} aria-hidden="true" />
              An earlier seller
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full border border-slate-400 bg-white" aria-hidden="true" />
              Never bought
            </span>
          </span>
        )}
      {showKey && seller && mine.data && <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-600">
                {areaCodes ? (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-[3px] w-4 rounded bg-blue-700" aria-hidden="true" />
                      {seller ? "Your area" : lookBusiness ? `${lookBusiness.name}'s area` : "The area"}
                    </span>
                    <span>each person in their colour (in the panel)</span>
                  </>
                ) : (
                  parts.map((one) => (
                    <span key={one.key} className="inline-flex items-center gap-1">
                      <span className="size-3 rounded-sm" style={{ background: one.colour }} aria-hidden="true" />
                      {one.name}
                    </span>
                  ))
                )}
                {!seller && (
                  <span className="inline-flex items-center gap-1">
                    <span className="size-3 rounded-sm" style={{ background: UNSPLIT }} aria-hidden="true" />
                    {areaCodes ? "Nobody works it yet" : "Given to no business"}
                  </span>
                )}
                {areaCodes && (
                  <span className="inline-flex items-center gap-1">
                    <span className="size-3 rounded-sm border border-slate-300" style={{ background: FADED }} aria-hidden="true" />
                    Outside
                  </span>
                )}
              </span>}
      {showKey && canRead && holders.data && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold text-slate-500">Colour by</span>
          <fieldset className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[12px]">
            <legend className="sr-only">Colour the map by</legend>
            {(
              [
                ["holders", "Who works where"],
                ["sales", "Sales"],
                ["regions", "Regions"],
              ] as const
            ).map(([key, words]) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
                className={`rounded-md px-3 py-1 ${mode === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
              >
                {words}
              </button>
            ))}
          </fieldset>
          {mode === "sales" && (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-600">
              <select
                aria-label="Sales of which days"
                value={salesSpan}
                onChange={(event) => setSalesSpan(event.target.value as SalesSpan)}
                className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[12px]"
              >
                {(Object.keys(SPAN_WORDS) as SalesSpan[]).map((key) => (
                  <option key={key} value={key}>
                    {SPAN_WORDS[key]}
                  </option>
                ))}
              </select>
              {salesMap.data ? (
                <>
                  <b className="font-semibold text-slate-800">{peso(salesMap.data.total)}</b> sold, without VAT
                  <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                    {SALES_GREENS.map((one) => (
                      <span key={one} className="size-3 rounded-sm" style={{ background: one }} />
                    ))}
                  </span>
                  less to more
                  <span className="inline-flex items-center gap-1">
                    <span className="size-3 rounded-sm" style={{ background: NOBODY }} aria-hidden="true" />
                    none
                  </span>
                  {salesMap.data.unplaced.net > 0 && (
                    <span className="text-slate-400">· {peso(salesMap.data.unplaced.net)} from customers with no town yet</span>
                  )}
                </>
              ) : (
                <span className="text-slate-400">{salesMap.isError ? "didn't load" : "loading…"}</span>
              )}
            </span>
          )}
          {shownMode === "holders" && <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-600">
              {areaCodes ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-[3px] w-4 rounded bg-blue-700" aria-hidden="true" />
                    {seller ? "Your area" : lookBusiness ? `${lookBusiness.name}'s area` : "The area"}
                  </span>
                  <span>each person in their colour (in the panel)</span>
                </>
              ) : (
                parts.map((one) => (
                  <span key={one.key} className="inline-flex items-center gap-1">
                    <span className="size-3 rounded-sm" style={{ background: one.colour }} aria-hidden="true" />
                    {one.name}
                  </span>
                ))
              )}
              {!seller && (
                <span className="inline-flex items-center gap-1">
                  <span className="size-3 rounded-sm" style={{ background: UNSPLIT }} aria-hidden="true" />
                  {areaCodes ? "Nobody works it yet" : "Given to no business"}
                </span>
              )}
              {areaCodes && (
                <span className="inline-flex items-center gap-1">
                  <span className="size-3 rounded-sm border border-slate-300" style={{ background: FADED }} aria-hidden="true" />
                  Outside
                </span>
              )}
            </span>}
        </div>
      )}
      </div>

          {hover && (
            <div className="pointer-events-none absolute z-10 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[12px] text-white shadow" style={{ left: hover.x + 12, top: hover.y + 12 }}>
              <b className="font-semibold">{hover.name}</b> <span className="text-white/70">· {hover.level}</span>
            </div>
          )}
          {(index.isError || regions.isError) && (
            <div className="absolute inset-x-0 top-0 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">The map's places didn't load. Reload the page.</div>
          )}
        {/* Beside the map, on its right side (1 Dec: "on the side looks good"), in full screen too:
            the search; a hospital or doctor pressed; else your area, the place, the hospitals, the
            places, one at a time, each scrolling inside itself. */}
        <aside
          aria-hidden={!panelOpen}
          className={`absolute top-4 right-4 bottom-4 z-20 flex w-[400px] max-w-[calc(100%-2rem)] flex-col gap-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-xl transition-transform duration-300 ${panelOpen ? "translate-x-0" : "pointer-events-none translate-x-[calc(100%+2rem)]"}`}
        >
          {/* Any place, by name: it opens on the map; the panel hides (the Hide stays, 1 Dec). */}
          <div>
            <div className="flex items-center gap-2">
            <label className="relative block flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="Find a place or a hospital"
                aria-label="Find a place or a hospital"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-8 pl-9 text-sm"
              />
              {typed && (
                <button type="button" aria-label="Clear" onClick={() => setTyped("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                  <X className="size-4" />
                </button>
              )}
            </label>
            <button type="button" onClick={() => setPanelOpen(false)} className="h-10 shrink-0 rounded-lg px-2.5 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              Hide
            </button>
            </div>
            {found.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {found.map((one) => (
                  <li key={one.code}>
                    <button
                      type="button"
                      onClick={() => {
                        open(one);
                        setTyped("");
                      }}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] hover:bg-slate-50"
                    >
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="min-w-0">
                        <b className="font-semibold text-slate-900">{one.level === "region" ? regionWords(one.name).short : one.name}</b>
                        <span className="block truncate text-[11.5px] text-slate-500">
                          {LEVEL_WORD[one.level]}
                          {parentWords(one) ? ` · ${parentWords(one)}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {foundHospitals.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Hospitals found">
                {foundHospitals.map((one) => {
                  const where = byCode.get(one.town);
                  return (
                    <li key={one.code}>
                      <button
                        type="button"
                        onClick={() => {
                          if (where) open(where);
                          pickHospital(one.code);
                          setShowHospitals(true);
                          setTyped("");
                        }}
                        className="flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] hover:bg-slate-50"
                      >
                        <Building2 className="mt-0.5 size-3.5 shrink-0 text-rose-700" aria-hidden="true" />
                        <span className="min-w-0">
                          <b className="font-semibold text-slate-900">{one.name}</b>
                          <span className="block truncate text-[11.5px] text-slate-500">
                            Hospital{one.level ? ` · Level ${one.level}` : ""} · {where ? `${where.name}, ${byCode.get(where.province as string)?.name ?? ""}` : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {typed.trim().length >= 2 && found.length === 0 && foundHospitals.length === 0 && (
              <p className="mt-2 text-[12.5px] text-slate-500">No place or hospital by that name.</p>
            )}
          </div>
          {openedDoctor || openedHospital ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl shadow-lg">
              {openedDoctor && <DoctorPanel doctor={openedDoctor} townName={(code) => byCode.get(code)?.name ?? null} onClose={() => pickDoctor(null)} />}
              {openedHospital && (
                <HospitalPanel
                  key={openedHospital.code}
                  hospital={openedHospital}
                  canRead={canRead || (seller && inMine(openedHospital.town))}
                  mineHq={seller ? myHq(openedHospital.town) : null}
                  place={(code) => byCode.get(code)}
                  holders={holders.data}
                  colourOf={colourOf}
                  businessOf={businessOf}
                  territoryOf={territoryOf}
                  onClose={() => pickHospital(null)}
                  hospitalName={(code) => hospitals.data?.hospitals.find((one) => one.code === code)?.name ?? `registry hospital ${code}`}
                />
              )}
            </div>
          ) : (
            <>
          <div role="tablist" aria-label="Beside the map" className="flex gap-0.5 rounded-lg bg-slate-100 p-1 text-[12.5px]">
            {(
              [
                ["area", areaTitle, true],
                ["details", openPlace ? (openPlace.level === "region" ? regionWords(openPlace.name).short : openPlace.name) : "Details", hasDetails],
                ["hospitals", "Hospitals", showHospitals && Boolean(hospitals.data)],
                ["places", province ? "Towns" : region ? (region.code === "1300000000" ? "Districts" : "Provinces") : "Regions", true],
              ] as const
            ).map(([key, label, on]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={shownTab === key}
                disabled={!on}
                onClick={() => setTab(key)}
                className={`min-w-0 flex-1 truncate rounded-md px-2 py-1 ${shownTab === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800 disabled:opacity-40"}`}
              >
                {label}
                {key === "places" ? <span className="text-slate-400"> {placeCount}</span> : null}
              </button>
            ))}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {shownTab === "area" && (
              <div className="flex flex-col gap-2">
                <AreaPanel
                  title={areaTitle}
                  sub={seller ? (mine.data?.seats.map((one) => one.hq).join(", ") ?? "") : lookBusiness ? `${lookBusiness.name}${lookBusiness.head ? ` · ${lookBusiness.head}` : ""}` : "Each business's places"}
                  businesses={!seller && holders.data && (me?.role !== "manager" || splitUnits.length !== 1) ? holders.data.businesses : null}
                  picked={lookUnit}
                  onPick={(id) => {
                    setLookPicked(id ?? "all");
                    if (id !== null) setMode("holders");
                    open(null);
                  }}
                  figures={tally.area}
                  people={seller ? 1 : new Set(parts.filter((one) => !one.vacant && lookUnit !== null).map((one) => one.name)).size || (lookUnit === null ? new Set((holders.data?.seats ?? []).map((one) => one.holder).filter(Boolean)).size : 0)}
                  peopleWord={lookUnit === null && !seller ? "People with places" : "People"}
                  span={SPAN_WORDS[salesSpan]}
                  loading={{ hospitals: !hospitals.data, doctors: !onMap.data, sales: !salesMap.data }}
                  parts={parts.map((one) => ({ ...one, figures: tally.rows.get(one.key) ?? { hospitals: 0, doctors: 0, patients: 0, sales: 0 }, places: placeWords(one.codes) }))}
                  partWord={lookUnit === null && !seller ? "Each business" : "Who works where"}
                  nobody={nobodyYet.map((one) => ({ code: one.code, name: one.level === "region" ? regionWords(one.name).short : one.name }))}
                  nobodyFigures={tally.rows.get("nobody") ?? null}
                  nobodyWord={lookUnit === null ? (nobodyYet.length === 1 ? "region given to no business" : "regions given to no business") : nobodyYet.length === 1 ? "province nobody works yet" : "provinces nobody works yet"}
                  onPart={(part) => {
                    if (lookUnit === null && !seller && part.key.startsWith("unit-")) {
                      setLookPicked(Number(part.key.slice(5)));
                      setMode("holders");
                      open(null);
                    } else fitTo(part.codes);
                  }}
                  onPlace={(code) => {
                    const one = byCode.get(code);
                    if (one) open(one);
                  }}
                  onHospitals={() => {
                    setShowHospitals(true);
                    setTab("hospitals");
                  }}
                  onDoctors={() => setShowDoctors(true)}
                  onPatients={() => setShowPatients(true)}
                  onSales={canRead ? () => setMode("sales") : undefined}
                />
                {seller && <MyAreaPanel mine={mine.data} loading={mine.isLoading} nameOf={(code) => byCode.get(code)} onOpen={open} />}
              </div>
            )}
            {shownTab === "details" && (
              <>
          {!openedHospital && !openedDoctor && canRead && mode === "sales" && (
            <SalesPanel code={(town ?? province ?? region)?.code ?? null} name={openPlace ? (openPlace.level === "region" ? regionWords(openPlace.name).short : openPlace.name) : "the Philippines"} period={salesPeriod} span={SPAN_WORDS[salesSpan]} total={salesMap.data} />
          )}
          {!openedHospital && !openedDoctor && canRead && holders.data && (town ?? province ?? region) && (
            <PlacePanel
              place={(town ?? province ?? region) as Place}
              holders={holders.data}
              colourOf={colourOf}
              businessOf={businessOf}
              territoryOf={territoryOf}
              nameOf={(code) => {
                const one = byCode.get(code);
                return one ? (one.level === "region" ? regionWords(one.name).short : one.name) : code;
              }}
            />
          )}
              </>
            )}
            {shownTab === "hospitals" && showHospitals && hospitals.data && (
            <HospitalsCard
              key={`${(town ?? province ?? region)?.code ?? "ph"}-${myCodes.length}`}
              place={town ?? province ?? region ?? null}
              where={!town && !province && !region && seller && myCodes.length ? "your area" : undefined}
              hospitals={hospitals.data.hospitals.filter((one) => {
                const at = hospitalPlace(one);
                if (town) return at.town === town.code;
                if (province) return at.province === province.code;
                if (region) return at.region === region.code;
                return seller && myCodes.length ? inMine(one.town) : true;
              })}
              townName={(code) => byCode.get(code)?.name ?? ""}
              provinceName={(code) => byCode.get(byCode.get(code)?.province ?? "")?.name ?? ""}
              opened={hospitalCode}
              onOpen={pickHospital}
              ours={oursCodes}
            />
            )}
            {shownTab === "places" && (
              <div className={`${CARD} min-h-0 flex-1 overflow-y-auto`}>
              {!region
                ? GROUPS.map((group) => (
                    <div key={group}>
                      <p className="bg-slate-50 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{group}</p>
                      <ul className="divide-y divide-slate-100">
                        {children
                          .filter((one) => one.group === group)
                          .map((one) => (
                            <li key={one.code}>
                              <button type="button" onClick={() => open(one)} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] hover:bg-slate-50">
                                <span className="size-3 shrink-0 rounded-sm" style={{ background: REGION_COLOUR[one.code] ?? "#94a3b8" }} aria-hidden="true" />
                                <span className="min-w-0 flex-1">
                                  <b className="font-semibold text-slate-900">{regionWords(one.name).short}</b>
                                  {regionWords(one.name).tag && <span className="text-slate-400"> · {regionWords(one.name).tag}</span>}
                                </span>
                                <span className="shrink-0 text-[11.5px] text-slate-500 tabular-nums">
                                  {words(one.provinces ?? 0, "province", "provinces")} · {count(one.towns ?? 0)} towns
                                </span>
                              </button>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ))
                : (
                    <ul className="divide-y divide-slate-100">
                      {children
                        .slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((one) => (
                          <li key={one.code}>
                            <button
                              type="button"
                              onClick={() => open(one)}
                              className={`flex w-full items-center gap-2 px-4 py-2 text-left text-[13px] hover:bg-slate-50 ${one.code === townCode ? "bg-orange-50" : ""}`}
                            >
                              <span className="min-w-0 flex-1 font-semibold text-slate-900">{one.name}</span>
                              <span className="shrink-0 text-[11.5px] text-slate-500 tabular-nums">
                                {one.level === "province"
                                  ? `${words(one.towns ?? 0, "city or town", "cities and towns")}${one.cities ? ` · ${words(one.cities, "city", "cities")}` : ""}`
                                  : LEVEL_WORD[one.level]}
                              </span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
              </div>
            )}
          </div>
            </>
          )}
          <p className="truncate px-1 text-[10.5px] text-slate-400" title={`${index.data?.credit ?? ""} ${hospitals.data?.credit ?? ""} Street map: OpenFreeMap, OpenStreetMap.`}>
            Sources: PSA (places, borders), Department of Health (hospitals), OpenStreetMap (streets)
          </p>
        </aside>
      </div>
    </div>
  );
}

/** The opened place: who holds it and from where (its own, its province's, its region's), its
 *  territory, and for the CEO "Give to", for its business's head "Split to"; each change kept. */
function PlacePanel({
  place,
  holders,
  colourOf,
  businessOf,
  territoryOf,
  nameOf,
}: {
  place: Place;
  holders: PlaceHolders;
  colourOf: Map<number, string>;
  businessOf: (code: string) => { grant: PlaceHolders["grants"][number]; from: string } | null;
  territoryOf: (code: string, unitId: number) => { seat: PlaceHolders["seats"][number]; from: string } | null;
  nameOf: (code: string) => string;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [showHistory, setShowHistory] = useState(false);
  const held = businessOf(place.code);
  const business = held ? holders.businesses.find((one) => one.id === held.grant.unitId) : null;
  const territory = held ? territoryOf(place.code, held.grant.unitId) : null;
  const ownGrant = held?.from === place.code ? held.grant : null;
  const ownSplit = territory?.from === place.code ? territory.seat : null;
  const splits = held && holders.can.split.includes(held.grant.unitId);
  const choices = held ? holders.seatChoices.filter((one) => one.unitId === held.grant.unitId) : [];
  const history = useQuery({
    queryKey: ["places", "history", place.code],
    queryFn: () => api<{ rows: PlaceHistoryRow[] }>(`/api/places/history?code=${place.code}`),
    enabled: showHistory,
  });
  const name = place.level === "region" ? regionWords(place.name).short : place.name;
  const word = place.level === "region" ? "region" : place.level === "province" ? "province" : place.level;
  const change = (path: string, body: Record<string, unknown>) =>
    void action.run(async () => {
      await api(path, { body: { code: place.code, ...body } });
      await queries.invalidateQueries({ queryKey: ["places"] });
    });
  const when = (at: string) => dayLabel(manilaDay(at));
  return (
    <div className={`${CARD} p-3`}>
      <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{LEVEL_WORD[place.level]}</p>
      <h2 className="text-base font-semibold text-slate-900">{name}</h2>
      <dl className="mt-2 space-y-1.5 text-[13px]">
        <div className="flex items-start gap-2">
          <dt className="w-20 shrink-0 text-slate-500">Business</dt>
          <dd className="min-w-0">
            {business ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className="size-2.5 rounded-sm" style={{ background: colourOf.get(business.id) }} aria-hidden="true" />
                  {business.name}
                </span>
                {business.head && <span className="text-slate-500"> · {business.head}</span>}
                <span className="block text-[11.5px] text-slate-500">
                  {held?.from === place.code ? `given ${when(held.grant.at)} by ${held.grant.by}` : `through ${nameOf(held?.from ?? "")}`}
                </span>
              </>
            ) : (
              <span className="text-slate-500">Not given to a business yet</span>
            )}
          </dd>
        </div>
        {held && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Territory</dt>
            <dd className="min-w-0">
              {territory ? (
                <>
                  <span className="font-semibold text-slate-900">{territory.seat.hq}</span>
                  <span className="text-slate-500"> · {territory.seat.holder ?? "vacant"}</span>
                  <span className="block text-[11.5px] text-slate-500">
                    {territory.from === place.code ? `split ${when(territory.seat.at)} by ${territory.seat.by}` : `through ${nameOf(territory.from)}`}
                  </span>
                </>
              ) : (
                <span className="text-slate-500">Not split to anyone yet</span>
              )}
            </dd>
          </div>
        )}
      </dl>

      {holders.can.give && (
        <label className="mt-3 block text-[12px]">
          <span className="font-semibold text-slate-600">Give this {word} to (CEO)</span>
          <select
            aria-label={`Give ${name} to a business`}
            value={ownGrant?.unitId ?? ""}
            disabled={action.busy}
            onChange={(event) => change("/api/places/give", { unitId: event.target.value ? Number(event.target.value) : null })}
            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[13px]"
          >
            <option value="">{ownGrant ? "Take it back" : held ? `As ${nameOf(held.from)} (${business?.name})` : "Nobody yet"}</option>
            {holders.businesses.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
                {one.head ? ` · ${one.head}` : ""}
              </option>
            ))}
          </select>
          {place.level !== "city" && place.level !== "municipality" && (
            <span className="mt-1 block text-[11px] text-slate-400">Everything inside comes with it, except a place given on its own.</span>
          )}
        </label>
      )}
      {splits && (
        <label className="mt-3 block text-[12px]">
          <span className="font-semibold text-slate-600">Split this {word} to (head of {business?.name})</span>
          <select
            aria-label={`Split ${name} to a territory`}
            value={ownSplit?.seatId ?? ""}
            disabled={action.busy}
            onChange={(event) => change("/api/places/split", { seatId: event.target.value ? Number(event.target.value) : null })}
            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[13px]"
          >
            <option value="">{ownSplit ? "Take it back" : territory ? `As ${nameOf(territory.from)} (${territory.seat.hq})` : "Nobody yet"}</option>
            {choices.map((one) => (
              <option key={one.seatId} value={one.seatId}>
                {one.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <Problem message={action.problem?.message} />

      <button type="button" onClick={() => setShowHistory((now) => !now)} className="mt-3 text-[12px] font-semibold text-sky-700 hover:underline">
        {showHistory ? "Hide history" : "History"}
      </button>
      {showHistory && (
        <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600">
          {(history.data?.rows ?? []).length === 0 ? (
            <li className="text-slate-400">{history.data ? "No change yet: nothing given or split here." : "Loading…"}</li>
          ) : (
            history.data?.rows.map((one) => (
              <li key={`${one.what}-${one.at}`}>
                {one.what === "business" ? "Given to" : "Split to"} <b className="font-semibold text-slate-800">{one.to}</b> by {one.by}, {when(one.at)}
                {one.endedAt ? ` · ended ${when(one.endedAt)}${one.endedBy ? ` by ${one.endedBy}` : ""}` : " · now"}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

const LEVEL_FIRST = (a: RegistryHospital, b: RegistryHospital) => (b.level ?? 0) - (a.level ?? 0) || (b.beds ?? 0) - (a.beds ?? 0) || a.name.localeCompare(b.name);
/** How many the list shows before "Show all". */
const FIRST = 40;

/** The hospitals in the place one is in (the whole country when none): how many at each level and
 *  owner, then each one, the biggest first; a row pressed anywhere opens its details. */
function HospitalsCard({
  place,
  where: whereWords,
  hospitals,
  townName,
  provinceName,
  opened,
  onOpen,
  ours,
}: {
  place: Place | null;
  /** Words for the whole list when no place is open ("your area"). */
  where?: string;
  hospitals: RegistryHospital[];
  townName: (code: string) => string;
  provinceName: (code: string) => string;
  opened: string | null;
  onOpen: (code: string | null) => void;
  ours: Set<string>;
}) {
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => hospitals.slice().sort(LEVEL_FIRST), [hospitals]);
  const openedAt = opened ? sorted.findIndex((one) => one.code === opened) : -1;
  const shown = all || openedAt >= FIRST ? sorted : sorted.slice(0, FIRST);
  const by = (test: (one: RegistryHospital) => boolean) => hospitals.filter(test).length;
  const where = place ? (place.level === "region" ? regionWords(place.name).short : place.name) : (whereWords ?? "the Philippines");
  const oursHere = hospitals.filter((one) => ours.has(one.code)).length;
  const inTown = place?.level === "city" || place?.level === "municipality";
  return (
    <div className={`${CARD} flex min-h-0 flex-1 flex-col overflow-hidden`}>
      <div className="border-b border-slate-100 px-4 py-2.5">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Building2 className="size-4 text-rose-700" aria-hidden="true" />
          {words(hospitals.length, "hospital", "hospitals")} in {where}
        </h2>
        {hospitals.length > 0 && (
          <p className="mt-0.5 text-[11.5px] text-slate-500">
            Level 3: {by((one) => one.level === 3)} · Level 2: {by((one) => one.level === 2)} · Level 1: {by((one) => one.level === 1)}
            {by((one) => one.level === null) ? ` · no level: ${by((one) => one.level === null)}` : ""} · Government {by((one) => one.owner === "Government")}, private{" "}
            {by((one) => one.owner === "Private")}
            {ours.size > 0 || oursHere > 0 ? ` · ours: ${oursHere}` : ""}
          </p>
        )}
      </div>
      {hospitals.length === 0 ? (
        <p className="px-4 py-3 text-[12.5px] text-slate-500">The Department of Health's registry has no hospital here.</p>
      ) : (
        <ul className="relative max-h-[60vh] min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto lg:max-h-none">
          {shown.map((one) => {
            const isOpen = one.code === opened;
            return (
              <li key={one.code} className={isOpen ? "bg-rose-50/60" : ""}>
                <button
                  type="button"
                  aria-pressed={isOpen}
                  onClick={() => onOpen(isOpen ? null : one.code)}
                  className="flex w-full items-start gap-2 px-4 py-2 text-left text-[12.5px] hover:bg-slate-50"
                  ref={(node) => {
                    // Only the list scrolls to the opened row, never the page under the map.
                    const list = node?.closest("ul");
                    const row = node?.parentElement;
                    if (!isOpen || !list || !row) return;
                    if (row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop - 8;
                  }}
                >
                  <span
                    className={`mt-0.5 w-6 shrink-0 rounded text-center text-[10.5px] font-bold ${one.level === 3 ? "bg-rose-700 text-white" : one.level === 2 ? "bg-rose-200 text-rose-900" : "bg-slate-100 text-slate-600"}`}
                    title={one.level ? `Level ${one.level}` : "No level in the registry"}
                  >
                    {one.level ? `L${one.level}` : "–"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="font-semibold text-slate-900">{one.name}</b>
                    <span className="block text-[11.5px] text-slate-500">
                      {one.beds ? `${count(one.beds)} beds · ` : ""}
                      {one.owner}
                      {inTown ? (one.barangay ? ` · ${one.barangay}` : "") : ` · ${townName(one.town)}${place?.level === "province" ? "" : `, ${provinceName(one.town)}`}`}
                      {one.licensed ? "" : " · without licence"}
                    </span>
                  </span>
                  {ours.has(one.code) && <span className="shrink-0 rounded-full bg-rose-700 px-2 py-0.5 text-[10.5px] font-semibold text-white">Ours</span>}
                </button>
              </li>
            );
          })}
          {shown.length < sorted.length && (
            <li>
              <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-2 text-left text-[12.5px] font-semibold text-sky-700 hover:bg-slate-50">
                Show all {count(sorted.length)}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** One hospital opened (a dot or a row pressed): the registry's facts; which business and territory
 *  its town falls under; whether it is our customer (joined by a person, never by its name) and how
 *  it buys; for the CEO, Management, the Admin and its business's head, joining it to our customer. */
function HospitalPanel({
  hospital,
  canRead,
  place,
  holders,
  colourOf,
  businessOf,
  territoryOf,
  onClose,
  hospitalName,
  mineHq,
}: {
  hospital: RegistryHospital;
  canRead: boolean;
  /** A seller's own territory when the hospital is in it. */
  mineHq?: string | null;
  place: (code: string) => Place | undefined;
  holders: PlaceHolders | undefined;
  colourOf: Map<number, string>;
  businessOf: (code: string) => { grant: PlaceHolders["grants"][number]; from: string } | null;
  territoryOf: (code: string, unitId: number) => { seat: PlaceHolders["seats"][number]; from: string } | null;
  onClose: () => void;
  hospitalName: (code: string) => string;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [typed, setTyped] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const card = useQuery({
    queryKey: ["places", "hospital", hospital.code],
    queryFn: () => api<HospitalCard>(`/api/places/hospital/${hospital.code}`),
    enabled: canRead,
  });
  const choices = useQuery({
    queryKey: ["places", "hospital", hospital.code, "choices", typed.trim()],
    queryFn: () => api<{ rows: HospitalChoice[] }>(`/api/places/hospital/${hospital.code}/choices?q=${encodeURIComponent(typed.trim())}`),
    enabled: Boolean(card.data?.can.join) && typed.trim().length >= 2,
  });
  const town = place(hospital.town);
  const province = town?.province ? place(town.province) : undefined;
  const held = holders ? businessOf(hospital.town) : null;
  const business = held && holders ? holders.businesses.find((one) => one.id === held.grant.unitId) : null;
  const territory = held ? territoryOf(hospital.town, held.grant.unitId) : null;
  const nameOf = (code: string) => {
    const one = place(code);
    return one ? (one.level === "region" ? regionWords(one.name).short : one.name) : code;
  };
  const join = (customerId: number | null) =>
    void action.run(async () => {
      await api(`/api/places/hospital/${hospital.code}/join`, { body: { customerId } });
      setTyped("");
      await queries.invalidateQueries({ queryKey: ["places", "hospital"] });
      await queries.invalidateQueries({ queryKey: ["places", "hospital-joins"] });
    });
  const ours = card.data?.ours ?? null;
  const when = (at: string) => dayLabel(manilaDay(at));
  return (
    <div className={`${CARD} p-3`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Hospital{hospital.level ? ` · Level ${hospital.level}` : ""}
            {hospital.beds ? ` · ${count(hospital.beds)} beds` : ""} · {hospital.owner}
          </p>
          <h2 className="text-base font-semibold text-slate-900">{hospital.name}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the hospital" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="size-4" />
        </button>
      </div>

      {/* Ours or not, first. */}
      {canRead && (
        <div className={`mt-2 rounded-lg px-3 py-2 text-[12.5px] ${ours ? "bg-rose-50 text-rose-950" : "bg-slate-50 text-slate-600"}`}>
          {card.isLoading ? (
            "Loading…"
          ) : ours ? (
            <>
              <p className="font-semibold">
                Our customer:{" "}
                <Link to={`/customers/${ours.customerId}`} className="text-sky-700 hover:underline">
                  {ours.name}
                </Link>
                {ours.customerCode ? <span className="font-normal text-slate-500"> · {ours.customerCode}</span> : null}
              </p>
              <dl className="mt-1 space-y-0.5">
                <div>
                  <dt className="inline text-slate-500">Our HQ: </dt>
                  <dd className="inline">{ours.hq ? `${ours.hq} · ${ours.holder ?? "vacant"}` : "none set"}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-500">12 months: </dt>
                  <dd className="inline">
                    {peso(ours.sold12)} without VAT · {words(ours.invoices12, "invoice", "invoices")}
                    {ours.lastInvoice ? ` · last ${dayLabel(ours.lastInvoice)}` : " · never bought yet"}
                  </dd>
                </div>
                {ours.owed > 0 && (
                  <div>
                    <dt className="inline text-slate-500">Not paid yet: </dt>
                    <dd className="inline font-semibold">{peso(ours.owed)}</dd>
                  </div>
                )}
                <div>
                  <dt className="inline text-slate-500">Doctors here: </dt>
                  <dd className="inline">{count(ours.doctors)} in our CRM</dd>
                </div>
              </dl>
              <p className="mt-1 text-[11px] text-slate-500">
                Joined by {ours.joinedBy}, {when(ours.joinedAt)}
              </p>
            </>
          ) : (
            <p className="font-semibold">Not our customer yet</p>
          )}
        </div>
      )}
      {/* Before this CRM (30 Nov: "mark which hospitals were Javed's, which MedRep's"). */}
      {canRead && card.data?.before && (
        <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-700">
          <p className="font-semibold text-slate-900">
            Before this CRM (Zoho): {peso(card.data.before.total)} · {words(card.data.before.invoices, "invoice", "invoices")}
          </p>
          <p className="text-[11px] text-slate-500">
            {card.data.before.first && card.data.before.last ? `${dayLabel(card.data.before.first)} to ${dayLabel(card.data.before.last)}` : ""}
            {card.data.before.names.length ? ` · as “${card.data.before.names.join("”, “")}”` : ""}
          </p>
          <ul className="mt-1 space-y-0.5">
            {card.data.before.sellers.map((one) => (
              <li key={one.seller ?? "none"} className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1">
                  <b className="font-semibold">{one.person ?? one.seller ?? "No seller named"}</b>
                  <span className="text-slate-500">
                    {one.person && one.seller ? ` · ${one.seller}` : ""}
                    {one.business ? ` · ${one.business}` : one.seller ? " · not on the chart today" : ""}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{peso(one.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <dl className="mt-2 space-y-1.5 text-[12.5px]">
        {!holders && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Territory</dt>
            <dd className="min-w-0">{mineHq ? <span className="font-semibold text-blue-700">{mineHq} · your area</span> : <span className="text-slate-500">Not your area</span>}</dd>
          </div>
        )}
        {canRead && holders && (
          <>
            <div className="flex items-start gap-2">
              <dt className="w-20 shrink-0 text-slate-500">Business</dt>
              <dd className="min-w-0">
                {business ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      <span className="size-2.5 rounded-sm" style={{ background: colourOf.get(business.id) }} aria-hidden="true" />
                      {business.name}
                    </span>
                    {business.head && <span className="text-slate-500"> · {business.head}</span>}
                    <span className="block text-[11px] text-slate-500">through {nameOf(held?.from ?? "")}</span>
                  </>
                ) : (
                  <span className="text-slate-500">Its town isn't given to a business yet</span>
                )}
              </dd>
            </div>
            {held && (
              <div className="flex items-start gap-2">
                <dt className="w-20 shrink-0 text-slate-500">Territory</dt>
                <dd className="min-w-0">
                  {territory ? (
                    <>
                      <span className="font-semibold text-slate-900">{territory.seat.hq}</span>
                      <span className="text-slate-500"> · {territory.seat.holder ?? "vacant"}</span>
                      <span className="block text-[11px] text-slate-500">through {nameOf(territory.from)}</span>
                    </>
                  ) : (
                    <span className="text-slate-500">Not split to anyone yet</span>
                  )}
                </dd>
              </div>
            )}
          </>
        )}
        <div className="flex items-start gap-2">
          <dt className="w-20 shrink-0 text-slate-500">Address</dt>
          <dd className="min-w-0">
            {[hospital.street, hospital.barangay, town?.name, province?.name].filter(Boolean).join(", ")}
            <span className="block text-[11px] text-slate-400">On the map at its barangay's middle: the registry has no exact spot.</span>
          </dd>
        </div>
        {hospital.phone && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Phone</dt>
            <dd>
              <a href={`tel:${hospital.phone.replace(/[^+\d]/g, "")}`} className="text-sky-700 hover:underline">
                {hospital.phone}
              </a>
            </dd>
          </div>
        )}
        {hospital.ownerKind && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Owner</dt>
            <dd>
              {hospital.owner} · {hospital.ownerKind}
            </dd>
          </div>
        )}
        {hospital.old.length > 0 && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Before</dt>
            <dd>{hospital.old.join("; ")}</dd>
          </div>
        )}
        <div className="flex items-start gap-2">
          <dt className="w-20 shrink-0 text-slate-500">Registry</dt>
          <dd>
            {hospital.code}
            {hospital.licensed ? (hospital.licenceTo ? ` · licence to ${dayLabel(hospital.licenceTo)}` : "") : " · without licence"}
          </dd>
        </div>
      </dl>

      {card.data?.can.join && (
        <div className="mt-3 border-t border-slate-100 pt-2.5">
          {ours ? (
            <button
              type="button"
              disabled={action.busy}
              onClick={() => {
                if (window.confirm(`Take ${ours.name} off ${hospital.name}? It stays in the history.`)) join(null);
              }}
              className="text-[12px] font-semibold text-rose-700 hover:underline"
            >
              Not this customer: take it off
            </button>
          ) : (
            <label className="block text-[12px]">
              <span className="font-semibold text-slate-600">Is it our customer? Find ours and join it</span>
              <input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="Our customer's name or code"
                aria-label="Find our hospital customer"
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[13px]"
              />
            </label>
          )}
          {!ours && typed.trim().length >= 2 && (
            <ul className="mt-1.5 divide-y divide-slate-100 rounded-lg border border-slate-200 text-[12.5px]">
              {(choices.data?.rows ?? []).length === 0 ? (
                <li className="px-3 py-2 text-slate-500">{choices.isLoading ? "Looking…" : "None of our hospital customers by that name."}</li>
              ) : (
                choices.data?.rows.map((one) => (
                  <li key={one.id}>
                    <button
                      type="button"
                      disabled={action.busy || Boolean(one.joinedTo)}
                      onClick={() => join(one.id)}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="min-w-0 flex-1">
                        <b className="font-semibold text-slate-900">{one.name}</b>
                        <span className="block text-[11px] text-slate-500">
                          {[one.code, one.city].filter(Boolean).join(" · ") || "no code or city"}
                          {one.joinedTo ? ` · already joined to ${hospitalName(one.joinedTo)}` : ""}
                        </span>
                      </span>
                      {!one.joinedTo && <span className="shrink-0 font-semibold text-sky-700">Join</span>}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
          <Problem message={action.problem?.message} />
        </div>
      )}

      {canRead && (
        <>
          <button type="button" onClick={() => setShowHistory((now) => !now)} className="mt-3 text-[12px] font-semibold text-sky-700 hover:underline">
            {showHistory ? "Hide history" : "History"}
          </button>
          {showHistory && (
            <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600">
              {(card.data?.history ?? []).length === 0 ? (
                <li className="text-slate-400">Never joined to our customer.</li>
              ) : (
                card.data?.history.map((one) => (
                  <li key={`${one.at}-${one.customer}`}>
                    Joined to <b className="font-semibold text-slate-800">{one.customer}</b> by {one.by}, {when(one.at)}
                    {one.endedAt ? ` · taken off ${when(one.endedAt)}${one.endedBy ? ` by ${one.endedBy}` : ""}` : " · now"}
                  </li>
                ))
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** A seller's own area: each seat they hold or act in, with the places its head split to it; a
 *  place pressed opens on the map. */
function MyAreaPanel({
  mine,
  loading,
  nameOf,
  onOpen,
}: {
  mine: MyPlaces | undefined;
  loading: boolean;
  nameOf: (code: string) => Place | undefined;
  onOpen: (place: Place) => void;
}) {
  const seats = mine?.seats ?? [];
  return (
    <div className={`${CARD} p-3`}>
      <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">My area</p>
      {loading ? (
        <p className="mt-1 text-[12.5px] text-slate-500">Loading…</p>
      ) : seats.length === 0 ? (
        <p className="mt-1 text-[12.5px] text-slate-500">You hold no seat with an area today.</p>
      ) : (
        seats.map((seat) => (
          <div key={seat.seatId} className="mt-1.5">
            <h2 className="text-base font-semibold text-slate-900">
              {seat.hq}
              {seat.acting ? <span className="text-[12px] font-normal text-slate-500"> · acting</span> : null}
            </h2>
            {seat.business && <p className="text-[12px] text-slate-500">{seat.business}</p>}
            {seat.places.length === 0 ? (
              <p className="mt-1 text-[12.5px] text-slate-500">
                No places on the map yet: your business head splits the places to each territory here.
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {seat.places.map((code) => {
                  const place = nameOf(code);
                  return (
                    <li key={code}>
                      <button
                        type="button"
                        disabled={!place}
                        onClick={() => place && onOpen(place)}
                        className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[12px] font-semibold text-blue-800 hover:bg-blue-100"
                      >
                        {place ? (place.level === "region" ? regionWords(place.name).short : place.name) : code}
                        {place ? <span className="font-normal text-blue-600/70"> · {LEVEL_WORD[place.level]}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))
      )}
    </div>
  );
}

/** A doctor pressed on the map: who he is, where he sits and how the map knows it, whose he is. */
function DoctorPanel({
  doctor,
  townName,
  onClose,
}: {
  doctor: CustomersOnMap["doctors"][number];
  townName: (code: string) => string | null;
  onClose: () => void;
}) {
  const HOW: Record<CustomersOnMap["doctors"][number]["how"], string> = {
    pin: "at his pin from a visit",
    hospital: "at his hospital",
    "hospital town": "in his hospital's town",
    town: "in his town",
  };
  return (
    <div className={`${CARD} p-3`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-wide text-violet-700 uppercase">Doctor{doctor.specialty ? ` · ${doctor.specialty}` : ""}</p>
          <h2 className="text-base font-semibold text-slate-900">{doctor.name}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the doctor" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="size-4" />
        </button>
      </div>
      <dl className="mt-2 space-y-1.5 text-[12.5px]">
        {doctor.hospital && (
          <div className="flex items-start gap-2">
            <dt className="w-20 shrink-0 text-slate-500">Works at</dt>
            <dd>{doctor.hospital}</dd>
          </div>
        )}
        <div className="flex items-start gap-2">
          <dt className="w-20 shrink-0 text-slate-500">Whose</dt>
          <dd>{doctor.hq ? (doctor.holder ? `${doctor.hq} · ${doctor.holder}` : doctor.hq) : "No HQ yet"}</dd>
        </div>
        <div className="flex items-start gap-2">
          <dt className="w-20 shrink-0 text-slate-500">On the map</dt>
          <dd>
            {HOW[doctor.how]}
            {doctor.town && townName(doctor.town) ? ` · ${townName(doctor.town)}` : ""}
          </dd>
        </div>
      </dl>
      <Link to={`/customers/${doctor.id}`} className="mt-3 inline-block text-[12.5px] font-semibold text-sky-700 hover:underline">
        Open the doctor →
      </Link>
    </div>
  );
}

/** A place's sales over the period (30 Nov): the total, invoices, customers, its best customers by
 *  name (each opens), patients summed and never named. With no place open, the whole country. */
function SalesPanel({
  code,
  name,
  period,
  span,
  total,
}: {
  code: string | null;
  name: string;
  period: { from: string; to: string };
  span: string;
  total: SalesOnMap | undefined;
}) {
  const place = useQuery({
    queryKey: ["places", "sales", code, period.from, period.to],
    queryFn: () => api<SalesOfPlace>(`/api/places/sales/${code}?from=${period.from}&to=${period.to}`),
    enabled: Boolean(code),
  });
  const data = code ? place.data : undefined;
  const net = code ? data?.net : total?.total;
  const invoices = code ? data?.invoices : (total ? total.towns.reduce((sum, one) => sum + one.invoices, 0) + total.unplaced.invoices : undefined);
  return (
    <div className={`${CARD} p-3`}>
      <p className="text-[11px] font-semibold tracking-wide text-emerald-700 uppercase">Sales · {span}</p>
      <h2 className="text-base font-semibold text-slate-900">{name}</h2>
      {net === undefined ? (
        <p className="mt-1 text-[12.5px] text-slate-500">Loading…</p>
      ) : (
        <>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{peso(net)}</p>
          <p className="text-[12px] text-slate-500">
            without VAT · {count(invoices ?? 0)} invoice{invoices === 1 ? "" : "s"}
            {data ? ` · ${count(data.customers)} customer${data.customers === 1 ? "" : "s"}` : ""}
          </p>
          {data && data.top.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 text-[12.5px]">
              {data.top.map((one) => (
                <li key={one.id}>
                  <Link to={`/customers/${one.id}`} className="flex items-baseline justify-between gap-2 py-1.5 hover:text-sky-700">
                    <span className="min-w-0 truncate">
                      <b className="font-semibold">{one.name}</b> <span className="text-slate-400">· {one.kind}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">{peso(one.net)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data && data.patients.count > 0 && (
            <p className="mt-1 text-[12px] text-slate-500">
              Patients: {count(data.patients.count)}, {peso(data.patients.net)} (not named on the map)
            </p>
          )}
          {!code && total && total.unplaced.net > 0 && (
            <p className="mt-1 text-[12px] text-slate-500">{peso(total.unplaced.net)} of it from customers with no town picked yet: not on the map.</p>
          )}
          {data && data.net === 0 && <p className="mt-1 text-[12px] text-slate-500">Nothing sold here in these days.</p>}
        </>
      )}
    </div>
  );
}

type Figures = { hospitals: number; doctors: number; patients: number; sales: number };
/** "Your area" (1 Dec, revamp phase 1; Aryan: "who works in that area, how many hospitals"): the
 *  area's people, hospitals, doctors, patients and sales; who works where, each in their map colour
 *  (a press shows their part on the map); what nobody works yet. The CEO and the desks pick a
 *  business here (or the whole country). Every figure is what this person sees in the CRM. */
function AreaPanel({
  title,
  sub,
  businesses,
  picked,
  onPick,
  figures,
  people,
  peopleWord,
  span,
  loading,
  parts,
  partWord,
  nobody,
  nobodyFigures,
  nobodyWord,
  onPart,
  onPlace,
  onHospitals,
  onDoctors,
  onPatients,
  onSales,
}: {
  title: string;
  sub: string;
  businesses: { id: number; name: string; head: string | null }[] | null;
  picked: number | null;
  onPick: (id: number | null) => void;
  figures: Figures;
  people: number;
  peopleWord: string;
  span: string;
  loading: { hospitals: boolean; doctors: boolean; sales: boolean };
  parts: (Part & { figures: Figures; places: string })[];
  partWord: string;
  nobody: { code: string; name: string }[];
  nobodyFigures: Figures | null;
  nobodyWord: string;
  onPart: (part: Part) => void;
  onPlace: (code: string) => void;
  onHospitals: () => void;
  onDoctors: () => void;
  onPatients: () => void;
  onSales?: () => void;
}) {
  const [allNobody, setAllNobody] = useState(false);
  const tile = (label: string, value: string, onPress?: () => void) => {
    const inner = (
      <>
        <span className="block text-[11px] text-slate-500">{label}</span>
        <span className="block text-[19px] leading-tight font-semibold text-slate-900 tabular-nums">{value}</span>
      </>
    );
    return onPress ? (
      <button type="button" onClick={onPress} className="rounded-lg bg-slate-50 px-2.5 py-2 text-left hover:bg-sky-50">
        {inner}
      </button>
    ) : (
      <div className="rounded-lg bg-slate-50 px-2.5 py-2">{inner}</div>
    );
  };
  const shownNobody = allNobody ? nobody : nobody.slice(0, 8);
  return (
    <div className="px-1 pt-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[20px] font-bold text-slate-900">{title}</h2>
          <p className="truncate text-[13px] text-slate-500">{sub}</p>
        </div>
        {businesses && (
          <select
            aria-label="Whose area"
            value={picked ?? "all"}
            onChange={(event) => onPick(event.target.value === "all" ? null : Number(event.target.value))}
            className="h-8 max-w-[11rem] shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-[12.5px]"
          >
            <option value="all">Whole country</option>
            {businesses.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {tile(peopleWord, count(people))}
        {tile("Hospitals", loading.hospitals ? "…" : count(figures.hospitals), onHospitals)}
        {tile("Doctors", loading.doctors ? "…" : count(figures.doctors), onDoctors)}
        {tile("Patients", loading.doctors ? "…" : count(figures.patients), onPatients)}
        {tile(`Sales · ${span}`, loading.sales ? "…" : peso(figures.sales), onSales)}
        <span />
      </div>
      <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{partWord}</p>
      {parts.length === 0 ? (
        <p className="text-[12.5px] text-slate-500">Nobody has places here yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {parts.map((one) => (
            <li key={one.key}>
              <button type="button" onClick={() => onPart(one)} className="flex w-full items-start gap-2.5 rounded-lg px-1.5 py-2 text-left hover:bg-slate-50">
                <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: one.colour }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <b className={`truncate text-[13px] font-semibold ${one.vacant ? "text-amber-700" : "text-slate-900"}`}>{one.name}</b>
                    <span className="shrink-0 text-[12px] text-slate-700 tabular-nums">{peso(one.figures.sales)}</span>
                  </span>
                  <span className="block truncate text-[11.5px] text-slate-500">
                    {one.sub} · {one.places}
                  </span>
                  <span className="block text-[11.5px] text-slate-500">
                    {words(one.figures.hospitals, "hospital", "hospitals")} · {words(one.figures.doctors, "doctor", "doctors")} · {words(one.figures.patients, "patient", "patients")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {nobody.length > 0 && (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2">
          <p className="flex items-center gap-2 text-[12.5px] font-semibold text-amber-900">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: UNSPLIT }} aria-hidden="true" />
            {count(nobody.length)} {nobodyWord}
          </p>
          {nobodyFigures && (
            <p className="text-[11.5px] text-amber-800">
              {words(nobodyFigures.hospitals, "hospital", "hospitals")} · {words(nobodyFigures.doctors, "doctor", "doctors")} there
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1">
            {shownNobody.map((one) => (
              <button key={one.code} type="button" onClick={() => onPlace(one.code)} className="rounded-full bg-white px-2 py-0.5 text-[11.5px] text-amber-900 hover:bg-amber-100">
                {one.name}
              </button>
            ))}
            {nobody.length > shownNobody.length && (
              <button type="button" onClick={() => setAllNobody(true)} className="px-1 text-[11.5px] font-semibold text-amber-900 hover:underline">
                +{nobody.length - shownNobody.length} more
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
