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
import type { TeamBoard } from "@2mg/api/types";
import type { AreaModeState, CustomersOnMap, HospitalCard, SalesOfPlace, SalesOnMap, HospitalChoice, HospitalJoins, HospitalList, LivePeople, MyPlaces, PlaceHistoryRow, PlaceHolders, RegistryHospital } from "@2mg/api/types";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, Maximize2, MapPin, Minimize2, Minus, Plus, Search, X } from "lucide-react";
import polygonClipping, { type Geom } from "polygon-clipping";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addPeopleLayers, type PersonPlaces, showPeople } from "../field/people-map";
import { shortPeso } from "../ceo";
import { TONE, type Tone, toneOf } from "../team/pace";
import { CardHead, CustomerHistory } from "./map-cards";
import { addDotLayers, DOT_COLOUR, DOT_LAYERS, type Dot, type DotKind, showDots } from "./map-dots";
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
// Bright and far apart (1 Dec: "the map's colours must make it stand out"), none rose, violet or teal
// (the hospitals', doctors' and patients' pins).
const PERSON_COLOURS = ["#2563eb", "#f97316", "#16a34a", "#eab308", "#0ea5e9", "#65a30d", "#4f46e5", "#d97706", "#0891b2", "#b45309", "#1e40af", "#ca8a04"];
/** The classic design (1 Dec, Aryan's photo of the old CEO map: "make this design too, with a switch,
 *  so the boss sees both"): each place in the colour of how the person working it stands against
 *  their target, flat on a warm page; streets and names as one zooms in, a dark border on hover. */
type Design = "now" | "classic";
const CLASSIC: Record<Tone | "empty", string> = {
  on: "#1f9d62",
  none: "#5fbf8a",
  behind: "#f2c15b",
  far: "#ef8a8a",
  vacant: "#f6e3a3",
  empty: "#c5ccd6",
};
const CLASSIC_WORD: Record<Tone | "empty", string> = {
  on: "On pace to target",
  none: "Worked, no target set",
  behind: "Behind",
  far: "Far behind",
  vacant: "Seat vacant",
  empty: "Nobody's area",
};
const CLASSIC_PAGE = "#f4f2ec";
/** In the area, but nobody works it yet: grey, waiting for someone. */
const UNSPLIT = "#94a3b8";
/** Outside the area being looked at: faded. */
const FADED = "#ffffff";
const CLEAR = "rgba(0,0,0,0)";
/** One part of the area: a person's (a seat's) places, or over the country a business's. */
type Part = {
  key: string;
  name: string;
  sub: string;
  colour: string;
  codes: string[];
  vacant: boolean;
  /** A person's seat; where a press on the row goes (a business, a person). */
  seatId?: number;
  look?: Look;
};
/** Whose map is shown (1 Dec): the whole country, a business, one of its teams, a lead's team, one
 *  person (a seat), or one's own places. */
type Look =
  | { kind: "country" }
  | { kind: "business"; unitId: number }
  | { kind: "team"; unitId: number; team: string }
  | { kind: "under" }
  | { kind: "seat"; seatId: number }
  | { kind: "own" };
const lookValue = (look: Look): string =>
  look.kind === "business" ? `b:${look.unitId}` : look.kind === "team" ? `t:${look.unitId}:${look.team}` : look.kind === "seat" ? `s:${look.seatId}` : look.kind;
const lookOf = (value: string): Look => {
  const [kind, id, ...rest] = value.split(":");
  if (kind === "b") return { kind: "business", unitId: Number(id) };
  if (kind === "t") return { kind: "team", unitId: Number(id), team: rest.join(":") };
  if (kind === "s") return { kind: "seat", seatId: Number(id) };
  if (kind === "under" || kind === "own") return { kind };
  return { kind: "country" };
};
type Paint = { fill: string; op?: number; line?: string };
/** How the map knows where a doctor is. */
const DOCTOR_HOW: Record<"pin" | "hospital" | "hospital town" | "town", string> = {
  pin: "at his pin from a visit",
  hospital: "at his hospital",
  "hospital town": "in his hospital's town",
  town: "in his town",
};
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
  // ---- the design: today's, or the classic one (kept per browser) ----
  const [design, setDesignState] = useState<Design>(() => (localStorage.getItem("map-design") === "classic" ? "classic" : "now"));
  const setDesign = (next: Design) => {
    localStorage.setItem("map-design", next);
    setDesignState(next);
  };
  const classic = design === "classic";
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
  /** A doctor, a patient or our hospital not matched yet, pressed on the map (1 Dec): its history in
   *  the panel. A registry hospital is `hospitalCode`. */
  const [picked, setPicked] = useState<{ id: number; kind: DotKind } | null>(null);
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
  // ---- whose map it is (1 Dec; Aryan: "the CEO has a switcher; everyone else sees their own work,
  // highlighted apart"): the CEO, the Admin and Management start on the whole country (the CEO and
  // the Admin switch to any business, team or person); a head on their business, a team lead on
  // their team, a MedRep on their own places. A press on a business or a person goes down to it,
  // "Back" comes up again. The same map for all; only the person, and so the data, changes. ----
  const splitUnits = holders.data?.can.split ?? [];
  const under = holders.data?.under ?? [];
  const defaultLook: Look = seller
    ? { kind: "own" }
    : !holders.data || me?.role === "ceo" || me?.role === "admin" || me?.role === "management"
      ? { kind: "country" }
      : splitUnits[0] !== undefined
        ? { kind: "business", unitId: splitUnits[0] }
        : under.length
          ? { kind: "under" }
          : { kind: "country" };
  const [lookChosen, setLookChosen] = useState<Look | null>(null);
  const look: Look = seller ? { kind: "own" } : (lookChosen ?? defaultLook);
  const switcher = me?.role === "ceo" || me?.role === "admin";
  const people = holders.data?.people ?? [];
  const lookBusiness =
    look.kind === "business" || look.kind === "team"
      ? (holders.data?.businesses.find((one) => one.id === look.unitId) ?? null)
      : look.kind === "seat"
        ? (holders.data?.businesses.find((one) => one.id === people.find((person) => person.seatId === look.seatId)?.unitId) ?? null)
        : null;
  /** A person's colour, the same on every view: by their place in their business's list. */
  const seatColour = (seatId: number): string => {
    const own = people.find((one) => one.seatId === seatId);
    const list = people.filter((one) => one.unitId === own?.unitId);
    const at = Math.max(0, list.findIndex((one) => one.seatId === seatId));
    return PERSON_COLOURS[at % PERSON_COLOURS.length] as string;
  };
  const lookKey = lookValue(look);
  const parts: Part[] = useMemo(() => {
    if (look.kind === "own")
      return (mine.data?.seats ?? []).map((one) => ({ key: `seat-${one.seatId}`, name: me?.name ?? "You", sub: `${one.hq}${one.acting ? " (acting)" : ""}`, colour: MINE, codes: one.places, vacant: false }));
    if (!holders.data) return [];
    const data = holders.data;
    if (look.kind === "country")
      return data.businesses.map((one) => ({
        key: `unit-${one.id}`,
        name: one.name,
        sub: one.head ?? "No head yet",
        colour: colourOf.get(one.id) ?? NOBODY,
        codes: data.grants.filter((grant) => grant.unitId === one.id).map((grant) => grant.code),
        vacant: false,
        look: { kind: "business", unitId: one.id } as Look,
      }));
    const chosen = data.people.filter((one) =>
      look.kind === "business"
        ? one.unitId === look.unitId
        : look.kind === "team"
          ? one.unitId === look.unitId && one.team === look.team
          : look.kind === "seat"
            ? one.seatId === look.seatId
            : under.includes(one.seatId),
    );
    return chosen.map((one) => ({
      key: `seat-${one.seatId}`,
      name: one.holder ?? one.hq,
      sub: one.holder ? `${one.hq}${look.kind === "business" && one.team ? ` · ${one.team}` : ""}` : "Vacant seat",
      colour: seatColour(one.seatId),
      codes: data.seats.filter((seat) => seat.seatId === one.seatId).map((seat) => seat.code),
      vacant: !one.holder,
      seatId: one.seatId,
      look: { kind: "seat", seatId: one.seatId } as Look,
    }));
  }, [lookKey, mine.data, holders.data, colourOf, me?.name]);
  const areaCodes: string[] | null =
    look.kind === "country"
      ? null
      : look.kind === "business"
        ? (holders.data?.grants ?? []).filter((one) => one.unitId === look.unitId).map((one) => one.code)
        : [...new Set(parts.flatMap((one) => one.codes))];
  const areaKey = areaCodes ? `${look.kind}:${areaCodes.join(",")}` : "all";
  const areaSet = useMemo(() => (areaCodes ? new Set(areaCodes) : null), [areaKey]);
  const partCodes = useMemo(() => {
    const found = new Map<string, Part>();
    for (const part of parts) for (const code of part.codes) if (!found.has(code)) found.set(code, part);
    return found;
  }, [parts]);
  /** The places inside the area that are someone else's (the narrowest wins, 1 Dec: a town of
   *  Gienel's province split to Marwin is Marwin's): another business's place given inside the
   *  business's; on a person's or team's map, the business's other people's places inside theirs. */
  const holeCodes = useMemo(() => {
    if (!areaSet || !holders.data || look.kind === "country" || look.kind === "own") return [];
    const insideArea = (code: string) => !areaSet.has(code) && chainOf(code).slice(1).some((one) => areaSet.has(one));
    const unit = look.kind === "business" || look.kind === "team" ? look.unitId : null;
    const grants = holders.data.grants.filter((one) => insideArea(one.code) && (unit === null || one.unitId !== unit)).map((one) => one.code);
    const seats =
      look.kind === "business"
        ? []
        : holders.data.seats.filter((one) => insideArea(one.code) && !parts.some((part) => part.seatId === one.seatId)).map((one) => one.code);
    return [...new Set([...grants, ...seats])];
  }, [areaSet, holders.data, lookKey, parts]);
  const holeSet = useMemo(() => new Set(holeCodes), [holeCodes]);
  /** In the area: the narrowest of the place, its province, its region that is the area's or someone
   *  else's decides (all, over the whole country). */
  const inArea = (code: string) => {
    if (!areaSet) return true;
    for (const one of chainOf(code)) {
      if (areaSet.has(one)) return true;
      if (holeSet.has(one)) return false;
    }
    return false;
  };
  /** In the area, or holding some of it. */
  const touchesArea = (code: string) => !areaSet || inArea(code) || [...areaSet].some((one) => chainOf(one).includes(code));
  /** Whose part a place is: the narrowest first; a place inside given to someone else is not. */
  const partOf = (code: string): Part | null => {
    for (const one of chainOf(code)) {
      const part = partCodes.get(one);
      if (part) return part;
      if (holeSet.has(one)) return null;
    }
    return null;
  };
  /** The parts with land inside a place, not the whole of it. */
  const partsInside = (code: string) => parts.filter((part) => part.codes.some((one) => one !== code && chainOf(one).includes(code)));
  const dotsOn = showHospitals || showDoctors || showPatients;
  /** A place's colour when the map shows who works where. */
  const areaFill = (code: string): Paint => {
    const part = partOf(code);
    // Lighter while dots are shown, so the dots stand out on it.
    if (part) return { fill: part.colour, op: dotsOn ? 0.42 : 0.62, line: "#ffffff" };
    // A light wash outside (1 Dec: the strong one made the map look dull).
    if (!touchesArea(code)) return { fill: FADED, op: 0.3 };
    const inside = partsInside(code);
    if (inside.length) return { fill: inside.length === 1 ? (inside[0] as Part).colour : "#64748b", op: 0.3, line: "#ffffff" };
    return inArea(code) ? { fill: UNSPLIT, op: 0.35, line: "#ffffff" } : { fill: FADED, op: 0.3 };
  };
  /** The area shown by its people: a head's, a seller's (over the country the businesses colour it). */
  const areaView = seller ? Boolean(mine.data) : look.kind !== "country" && mode === "holders";
  // Over the country, the area's provinces are drawn, so each person's part shows without opening.
  const areaRegions = useMemo(
    () => [...new Set([...(areaSet ?? [])].map((code) => (byCode.get(code)?.level === "region" ? code : byCode.get(code)?.region)).filter((one): one is string => Boolean(one)))],
    [areaSet, byCode],
  );
  const areaTownFiles = useMemo(
    () => [...new Set([...(areaSet ?? []), ...holeCodes].filter((code) => ["city", "municipality"].includes(byCode.get(code)?.level ?? "")).map((code) => byCode.get(code)?.province as string))],
    [areaSet, holeCodes, byCode],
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
    // Someone else's places inside are cut out of the outline.
    const holes = holeCodes.map((code) => shapes.get(code) as { coordinates: Geom } | undefined).filter((one): one is { coordinates: Geom } => Boolean(one));
    try {
      const [first, ...rest] = pieces.map((one) => one.coordinates);
      const whole = polygonClipping.union(first as Geom, ...rest);
      const joined = holes.length ? polygonClipping.difference(whole, ...holes.map((one) => one.coordinates)) : whole;
      return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: joined } }] };
    } catch {
      return { type: "FeatureCollection", features: pieces.map((one) => ({ type: "Feature", properties: {}, geometry: one })) };
    }
  }, [areaSet, holeCodes, regions.data, provinceFilesKey, townFilesKey, byCode]);
  // ---- what one sees as one zooms (1 Dec: "I zoom into Tarlac and the towns inside aren't written;
  // only after a press"): past a region's size its provinces are drawn, past a province's its towns,
  // borders and names, coloured as the rest; nothing needs a press. ----
  const [view, setView] = useState<{ zoom: number; box: Box } | null>(null);
  const meets = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  const regionsInView = useMemo(
    () => (view && view.zoom >= 6.2 ? (index.data?.places ?? []).filter((one) => one.level === "region" && one.box && meets(one.box, view.box)).map((one) => one.code).slice(0, 8) : []),
    [view, index.data],
  );
  const provincesInView = useMemo(
    () => (view && view.zoom >= 8.2 ? (index.data?.places ?? []).filter((one) => one.level === "province" && one.box && meets(one.box, view.box)).map((one) => one.code).slice(0, 10) : []),
    [view, index.data],
  );
  const viewProvinceFiles = useQueries({
    queries: regionsInView.map((code) => ({ queryKey: ["geo", "provinces", code], queryFn: () => fetchJson<Collection>(`/maps/geo/provinces/${code}.json`), staleTime: Number.POSITIVE_INFINITY })),
  });
  const viewTownFiles = useQueries({
    queries: provincesInView.map((code) => ({ queryKey: ["geo", "towns", code], queryFn: () => fetchJson<Collection>(`/maps/geo/towns/${code}.json`), staleTime: Number.POSITIVE_INFINITY })),
  });
  const viewProvincesKey = viewProvinceFiles.map((one) => one.dataUpdatedAt).join(",");
  const viewTownsKey = viewTownFiles.map((one) => one.dataUpdatedAt).join(",");
  /** Several files' shapes as one, each place once. */
  const joinShapes = (files: (Collection | null | undefined)[]): Collection => {
    const seen = new Set<string>();
    const features: Feature[] = [];
    for (const file of files)
      for (const feature of file?.features ?? []) {
        const code = feature.properties.code as string;
        if (seen.has(code)) continue;
        seen.add(code);
        features.push(feature);
      }
    return { type: "FeatureCollection", features };
  };
  // The classic design draws every province over the country, as the old map did.
  const allProvinceFiles = useQueries({
    queries: (classic ? (index.data?.places ?? []).filter((one) => one.level === "region").map((one) => one.code) : []).map((code) => ({
      queryKey: ["geo", "provinces", code],
      queryFn: () => fetchJson<Collection>(`/maps/geo/provinces/${code}.json`),
      staleTime: Number.POSITIVE_INFINITY,
    })),
  });
  const allProvincesKey = allProvinceFiles.map((one) => one.dataUpdatedAt).join(",");
  const shownProvinces = useMemo(
    () =>
      joinShapes([
        ...allProvinceFiles.map((one) => one.data),
        regionCode ? provinces.data : null,
        areaView && !regionCode ? countryProvinces : null,
        ...viewProvinceFiles.map((one) => one.data),
      ]),
    [regionCode, provinces.data, areaView, countryProvinces, viewProvincesKey, allProvincesKey],
  );
  const shownTowns = useMemo(() => joinShapes([provinceCode ? towns.data : null, ...viewTownFiles.map((one) => one.data)]), [provinceCode, towns.data, viewTownsKey]);
  /** The regions and provinces whose finer places are drawn on them (those stay clear). */
  const drawnRegions = useMemo(() => new Set(shownProvinces.features.map((one) => byCode.get(one.properties.code as string)?.region).filter(Boolean) as string[]), [shownProvinces, byCode]);
  const drawnProvinces = useMemo(() => new Set(shownTowns.features.map((one) => byCode.get(one.properties.code as string)?.province).filter(Boolean) as string[]), [shownTowns, byCode]);
  const drawnRegionsKey = [...drawnRegions].sort().join(",");
  const drawnTownsKey = [...drawnProvinces].sort().join(",");
  /** A town and whose it is, in words: "Tarlac City · Gienel Carlos". */
  const placeWords2 = (town: string | null) => {
    const where = town ? byCode.get(town)?.name : null;
    const who = town ? partOf(town)?.name : null;
    return [where, who].filter(Boolean).join(" · ");
  };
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
    for (const one of onMap.data?.patients ?? []) add(one.town, "patients", 1);
    for (const one of onMap.data?.hospitals ?? []) add(one.town, "hospitals", 1);
    for (const one of salesMap.data?.towns ?? []) add(one.town, "sales", one.net);
    return { rows, area };
  }, [hospitals.data, onMap.data, salesMap.data, areaSet, partCodes, byCode]);
  /** The area's places nobody works yet: provinces in a business's area, regions over the country. */
  const nobodyYet = useMemo(() => {
    if (!holders.data || (look.kind !== "country" && look.kind !== "business")) return [];
    const level = look.kind === "country" ? "region" : "province";
    return (index.data?.places ?? []).filter((one) => one.level === level && inArea(one.code) && !partOf(one.code) && partsInside(one.code).length === 0);
  }, [holders.data, look.kind, index.data, areaSet, partCodes]);
  /** Who gave this area, the latest, and when (1 Dec: "where is it decided what area Javed gets"). */
  const given: { by: string; at: string } | null = (() => {
    const latest = (list: { by: string; at: string }[]) => list.slice().sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
    if (look.kind === "own") return latest((mine.data?.seats ?? []).flatMap((one) => (one.given ? [one.given] : [])));
    if (look.kind === "business") return latest((holders.data?.grants ?? []).filter((one) => one.unitId === look.unitId));
    if (look.kind === "seat") return latest((holders.data?.seats ?? []).filter((one) => one.seatId === look.seatId));
    return null;
  })();
  /** One level up from here, for those who may see it. */
  const lookUp: { label: string; look: Look } | null = (() => {
    const wide = switcher || me?.role === "management";
    if (look.kind === "team") return { label: `Back to ${lookBusiness?.name ?? "the business"}`, look: { kind: "business", unitId: look.unitId } };
    if (look.kind === "business") return wide ? { label: "Back to the whole country", look: { kind: "country" } } : null;
    if (look.kind === "seat") {
      const own = people.find((one) => one.seatId === look.seatId);
      if (under.includes(look.seatId) && !splitUnits.length && !wide) return { label: "Back to your team", look: { kind: "under" } };
      if (own) return { label: `Back to ${lookBusiness?.name ?? "the business"}`, look: { kind: "business", unitId: own.unitId } };
    }
    return null;
  })();
  // ---- giving places (1 Dec: "where is it decided what area Javed gets; where his MedReps' areas
  // show"): the CEO gives places to the businesses on the whole country's map; a head (and the CEO)
  // gives a business's places to its people on the business's map. Pick who, then press places on the
  // map: a press gives it, a second press takes it back; each change can be undone at once. ----
  const assignKind: "give" | "split" | null = !holders.data
    ? null
    : look.kind === "country" && holders.data.can.give
      ? "give"
      : look.kind === "business" && (holders.data.can.give || splitUnits.includes(look.unitId))
        ? "split"
        : null;
  const [assign, setAssign] = useState<{ to: number | null } | null>(null);
  const [assignNote, setAssignNote] = useState<{ text: string; undo: { code: string; to: number | null } | null } | null>(null);
  const assignAction = useAction();
  const assignTargets = parts.flatMap((one) =>
    assignKind === "give" && one.look?.kind === "business"
      ? [{ id: one.look.unitId, name: one.name, sub: one.sub, colour: one.colour }]
      : assignKind === "split" && one.seatId !== undefined
        ? [{ id: one.seatId, name: one.name, sub: one.sub, colour: one.colour }]
        : [],
  );
  const placeName = (code: string) => {
    const one = byCode.get(code);
    return one ? (one.level === "region" ? regionWords(one.name).short : one.name) : code;
  };
  const sendPlace = async (code: string, to: number | null) => {
    if (assignKind === "give") await api("/api/places/give", { body: { code, unitId: to } });
    else await api("/api/places/split", { body: { code, seatId: to } });
    await queriesForSwitch.invalidateQueries({ queryKey: ["places", "holders"] });
    await queriesForSwitch.invalidateQueries({ queryKey: ["places", "mine"] });
  };
  const assignPlace = (place: Place) => {
    if (!assign || !assignKind || !holders.data) return;
    if (assign.to === null) {
      setAssignNote({ text: "First pick who gets the places.", undo: null });
      return;
    }
    const before =
      assignKind === "give"
        ? (holders.data.grants.find((one) => one.code === place.code)?.unitId ?? null)
        : (holders.data.seats.find((one) => one.code === place.code)?.seatId ?? null);
    const next = before === assign.to ? null : assign.to;
    const target = assignTargets.find((one) => one.id === assign.to);
    void assignAction.run(async () => {
      await sendPlace(place.code, next);
      setAssignNote({
        text: next === null ? `${placeName(place.code)} taken back from ${target?.name ?? "them"}.` : `${placeName(place.code)} given to ${target?.name ?? "them"}.`,
        undo: { code: place.code, to: before },
      });
    });
  };
  const assignRef = useRef(false);
  assignRef.current = Boolean(assign);
  const assignPlaceRef = useRef(assignPlace);
  assignPlaceRef.current = assignPlace;
  /** Goes to another person's map (or back up): what was open closes, the map lands on the new area. */
  const goLook = (next: Look) => {
    setLookChosen(next);
    setAssign(null);
    setAssignNote(null);
    setPicked(null);
    setHospitalCode(null);
    if (next.kind !== "country") setMode("holders");
    setTab("area");
    open(null);
  };
  /** Whose a place is, as this map shows it: over the country its business; in an area its person's
   *  part, or nobody yet; else the business holding it. */
  const whoseOf = (code: string): { name: string; sub: string; colour: string } | null => {
    const part = partOf(code);
    if (part) return { name: part.name, sub: part.sub, colour: part.colour };
    const held = holders.data ? businessOf(code) : null;
    // Someone else's on this person's map: the one who works it (the narrowest wins).
    const seat = held && look.kind !== "country" ? territoryOf(code, held.grant.unitId) : null;
    if (seat) return { name: seat.seat.holder ?? seat.seat.hq, sub: seat.seat.hq, colour: seatColour(seat.seat.seatId) };
    if (areaSet && inArea(code)) return { name: "Nobody yet", sub: "in this area, given to no one", colour: UNSPLIT };
    const business = held ? holders.data?.businesses.find((one) => one.id === held.grant.unitId) : null;
    return business ? { name: business.name, sub: business.head ?? "", colour: colourOf.get(business.id) ?? NOBODY } : null;
  };
  /** In a place: the town is the place, or lies in it. */
  const inPlaceOf = (town: string | null | undefined, code: string) => Boolean(town) && chainOf(town as string).includes(code);
  /** The open place's hospitals, doctors, patients and sales (1 Dec: "press a municipality: who to
   *  give it to, its sales, its doctors"). */
  const placeFacts = useMemo(() => {
    const code = (town ?? province ?? region)?.code;
    if (!code) return null;
    const theirHospitals = (hospitals.data?.hospitals ?? [])
      .filter((one) => inPlaceOf(one.town, code))
      .sort((a, b) => Number(oursCodes.has(b.code)) - Number(oursCodes.has(a.code)) || (b.level ?? 0) - (a.level ?? 0) || (b.beds ?? 0) - (a.beds ?? 0));
    const ownUnmatched = (onMap.data?.hospitals ?? []).filter((one) => inPlaceOf(one.town, code));
    const doctors = (onMap.data?.doctors ?? []).filter((one) => inPlaceOf(one.town, code));
    const patients = (onMap.data?.patients ?? []).filter((one) => inPlaceOf(one.town, code));
    const sales = (salesMap.data?.towns ?? []).filter((one) => inPlaceOf(one.town, code)).reduce((sum, one) => sum + one.net, 0);
    return {
      hospitals: theirHospitals,
      doctors,
      patients,
      figures: {
        hospitals: theirHospitals.length + ownUnmatched.length,
        ours: theirHospitals.filter((one) => oursCodes.has(one.code)).length + ownUnmatched.length,
        doctors: doctors.length,
        patients: patients.length,
        sales,
      },
    };
  }, [town?.code, province?.code, region?.code, hospitals.data, onMap.data, salesMap.data, oursCodes, byCode]);
  /** The places inside the open one: a region's provinces, a province's towns. */
  const placeInside = useMemo(() => {
    const open = town ? null : (province ?? region);
    if (!open) return [];
    return (index.data?.places ?? [])
      .filter((one) => (open.level === "region" ? one.level === "province" && one.region === open.code : (one.level === "city" || one.level === "municipality") && one.province === open.code))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [town?.code, province?.code, region?.code, index.data]);
  /** The area's hospitals, ours first, then the biggest: a few by name in the panel. */
  const hospitalsHere = useMemo(() => {
    if (!areaCodes || !hospitals.data) return [];
    return hospitals.data.hospitals
      .filter((one) => inArea(one.town))
      .sort((a, b) => Number(oursCodes.has(b.code)) - Number(oursCodes.has(a.code)) || (b.level ?? 0) - (a.level ?? 0) || (b.beds ?? 0) - (a.beds ?? 0));
  }, [areaKey, hospitals.data, oursCodes, byCode]);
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
  // Each person's month against target (the team board, as Sales vs target counts it).
  const board = useQuery({ queryKey: ["team", "board", "", "map"], queryFn: () => api<TeamBoard>("/api/team/board"), enabled: classic && canRead, retry: false });
  const seatFigures = useMemo(() => {
    const out = new Map<number, { sold: number; target: number | null; title: string; under: string | null }>();
    const data = board.data;
    if (!data) return out;
    const leadOf = (unitId: number, own: number): string | null => {
      let unit = data.units.find((one) => one.id === unitId);
      for (let step = 0; unit && step < 8; step++) {
        const lead = unit.leadSeatId && unit.leadSeatId !== own ? data.seats.find((one) => one.seatId === unit?.leadSeatId) : null;
        if (lead?.person) return lead.person.name;
        unit = data.units.find((one) => one.id === unit?.parentId);
      }
      return null;
    };
    for (const one of data.seats) out.set(one.seatId, { sold: one.sold, target: one.target, title: one.title, under: leadOf(one.unitId, one.seatId) });
    return out;
  }, [board.data]);
  /** Who works a place, by the narrowest given (the business's seat), and how they stand. */
  const workerOf = (code: string) => {
    const held = holders.data ? businessOf(code) : null;
    const seat = held ? territoryOf(code, held.grant.unitId)?.seat : null;
    if (seat) {
      const figures = seatFigures.get(seat.seatId) ?? null;
      const tone: Tone = !seat.holder ? "vacant" : figures ? toneOf(figures.sold, figures.target, board.data?.pace ?? 1) : "none";
      const business = holders.data?.businesses.find((one) => one.id === held?.grant.unitId);
      return { seat, figures, tone, business };
    }
    // A MedRep's own places: theirs, no board to read.
    if (seller && inMine(code)) return { seat: null, figures: null, tone: "none" as Tone, business: null };
    return null;
  };
  const classicFill = (code: string): Paint => {
    if (areaSet && !inArea(code)) return { fill: CLASSIC.empty, op: 1, line: "#ffffff" };
    const worker = workerOf(code);
    return { fill: worker ? CLASSIC[worker.tone] : CLASSIC.empty, op: 1, line: "#ffffff" };
  };
  const fillOf = (code: string): Paint | undefined => {
    if (!seller && canRead && mode === "sales") return { fill: salesMap.data ? salesShade(code) : NOBODY };
    if (classic) return classicFill(code);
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
  // A place opened (pressed on the map, in a list, in the search): its card in the panel.
  useEffect(() => {
    if (townCode ?? provinceCode ?? regionCode) setTab("area");
  }, [townCode, provinceCode, regionCode]);
  /** A town pressed on the map: it opens where it is, the map stays. */
  const noFlyRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const byCodeRef = useRef(byCode);
  byCodeRef.current = byCode;
  // "Your area" first (1 Dec): who works where and what is in it.
  // "Your area" first (1 Dec): who works where and what is in it.
  const [tab, setTab] = useState<"area" | "details" | "hospitals" | "places">("area");
  /** The side panel covers the map's right side on a wide screen: the map fits beside it. */
  const [panelOpen, setPanelOpen] = useState(true);
  // Close on the area (1 Dec: "open on the person's own area, their colours filling the screen").
  const fitPadding = () => ({ top: 64, bottom: 16, left: 16, right: panelOpen ? 424 : 16 });
  /** Fits the map to some places (a part pressed in "Your area"). */
  const fitTo = (codes: string[]) => {
    const box = boxOf(codes);
    if (box) mapRef.current?.fitBounds(box as LngLatBoundsLike, { padding: fitPadding(), duration: 600, maxZoom: 11 });
  };
  const pickHospital = (code: string | null) => {
    setHospitalCode(code);
    if (code) {
      setPicked(null);
      setPanelOpen(true);
    }
  };
  const pickCustomer = (id: number | null, kind: DotKind = "doctor") => {
    setPicked(id === null ? null : { id, kind });
    if (id !== null) {
      setHospitalCode(null);
      setPanelOpen(true);
    }
  };
  /** A dot pressed: "h:<registry code>" a registry hospital, "c:<id>" a customer. */
  const pickDot2 = (key: string, kind: DotKind) => {
    if (key.startsWith("h:")) pickHospital(key.slice(2));
    else pickCustomer(Number(key.slice(2)), kind);
  };
  const pickDotRef = useRef(pickDot2);
  pickDotRef.current = pickDot2;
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
      map.addLayer({ id: "region-line", type: "line", source: "regions", paint: { "line-color": ["coalesce", ["get", "line"], "#334155"], "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 1] } });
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
      map.addLayer({
        id: "province-line",
        type: "line",
        source: "provinces",
        paint: { "line-color": ["coalesce", ["get", "line"], "#0369a1"], "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, ["has", "line"], 1.6, 1.2] },
      });
      // A province's cities (deeper) and municipalities.
      map.addLayer({
        id: "town-fill",
        type: "fill",
        source: "towns",
        paint: {
          "fill-color": [
            "case",
            // The opened town keeps its owner's colour, deeper, with a dark border (1 Dec).
            ["all", ["boolean", ["feature-state", "open"], false], ["!", ["has", "fill"]]],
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
            ["max", 0.45, ["min", 0.85, ["+", ["coalesce", ["get", "op"], 0.22], 0.25]]],
            ["boolean", ["feature-state", "hover"], false],
            ["min", 0.8, ["+", ["coalesce", ["get", "op"], 0.22], 0.25]],
            ["coalesce", ["get", "op"], 0.22],
          ],
        },
      });
      map.addLayer({
        id: "town-line",
        type: "line",
        source: "towns",
        paint: {
          "line-color": ["case", ["boolean", ["feature-state", "open"], false], "#0f172a", ["coalesce", ["get", "line"], "#4338ca"]],
          "line-width": ["case", ["boolean", ["feature-state", "open"], false], 3, ["has", "line"], 1.1, 0.8],
        },
      });
      // The area's one outline (1 Dec): a white edge under a strong blue line, over every border.
      map.addSource("area-outline", { type: "geojson", data: asData(EMPTY) });
      // A soft blue glow round the area, so it stands up off the map (1 Dec).
      // Dark navy and thin, a thin white edge, a faint glow: the people's colours stay the main thing.
      map.addLayer({ id: "area-outline-glow", type: "line", source: "area-outline", paint: { "line-color": "#1e3a8a", "line-width": 10, "line-blur": 6, "line-opacity": 0.2 } });
      map.addLayer({ id: "area-outline-edge", type: "line", source: "area-outline", paint: { "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.9 } });
      map.addLayer({ id: "area-outline", type: "line", source: "area-outline", paint: { "line-color": "#1e3a8a", "line-width": 2 } });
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
      // Names by the zoom: the regions' over the country, the provinces' closer, the towns' closer still.
      map.setLayerZoomRange("region-name", 0, 6.6);
      map.setLayerZoomRange("province-name", 5.4, 9);
      map.setLayerZoomRange("town-name", 8, 24);
      const seeView = () => {
        const bounds = map.getBounds();
        setView({ zoom: map.getZoom(), box: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()] });
      };
      map.on("moveend", seeView);
      seeView();
      // Hospitals, doctors and patients as pins, each kind its own colour (1 Dec); people today on top.
      addDotLayers(map);
      addPeopleLayers(map);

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
        // A dot first (a hospital, a doctor, a patient): its name, what it is, whose area.
        const dot = map.queryRenderedFeatures(near(event.point), { layers: DOT_LAYERS })[0];
        if (dot) {
          if (hovered) map.setFeatureState({ source: hovered.source, id: hovered.id }, { hover: false });
          hovered = null;
          setHover({ code: "", name: String(dot.properties?.name ?? ""), level: String(dot.properties?.sub ?? ""), x: event.point.x, y: event.point.y });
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
        // A dot opens its card in the panel (not while giving places: then a press gives the place).
        const dot = assignRef.current ? undefined : map.queryRenderedFeatures(near(event.point), { layers: DOT_LAYERS })[0];
        if (dot) {
          pickDotRef.current(String(dot.properties?.key), dot.properties?.kind as DotKind);
          return;
        }
        const hit = map.queryRenderedFeatures(event.point, { layers: layers.map(([layer]) => layer) })[0];
        const code = hit?.properties?.code as string | undefined;
        const place = code ? byCodeRef.current.get(code) : undefined;
        if (!place) return;
        if (assignRef.current) assignPlaceRef.current(place);
        else {
          // A town pressed opens in the panel where it is; a region or province is gone into.
          if (place.level === "city" || place.level === "municipality") noFlyRef.current = true;
          openRef.current(place);
        }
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
        // Where its finer places are drawn on it, a region or province stays clear: the colour is theirs.
        const paint: Paint | undefined = (id === "regions" && drawnRegions.has(code)) || (id === "provinces" && drawnProvinces.has(code)) ? { fill: CLEAR, op: 0 } : fillOf(code);
        return paint
          ? { ...one, properties: { ...one.properties, fill: paint.fill, ...(paint.op === undefined ? {} : { op: paint.op }), ...(paint.line && paint.op ? { line: paint.line } : {}) } }
          : one;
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
  }, [ready, regions.data, shownMode, holders.data, mine.data, mode, salesMap.data, areaKey, parts, dotsOn, drawnRegionsKey, design, seatFigures]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "provinces", shownProvinces);
  }, [ready, shownProvinces, shownMode, holders.data, mine.data, mode, salesMap.data, areaKey, parts, dotsOn, drawnTownsKey, design, seatFigures]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "towns", shownTowns);
  }, [ready, shownTowns, shownMode, holders.data, mine.data, mode, salesMap.data, areaKey, parts, dotsOn, design, seatFigures]);
  // The classic look on the map itself (1 Dec: "detailed in the design too: zoom, streets, a border on
  // hover"): a warm page for land and sea, the places solid over the country and see-through as one
  // zooms in so the streets show, thin white borders, a dark border on the place under the mouse.
  const savedLook = useRef<Map<string, unknown> | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const keep = (key: string, value: unknown) => {
      savedLook.current ??= new Map();
      if (!savedLook.current.has(key)) savedLook.current.set(key, value);
    };
    const set = (layer: string, kind: "paint" | "layout", prop: string, value: unknown) => {
      if (!map.getLayer(layer)) return;
      const now = kind === "paint" ? map.getPaintProperty(layer, prop) : map.getLayoutProperty(layer, prop);
      keep(`${kind}|${layer}|${prop}`, now);
      if (kind === "paint") map.setPaintProperty(layer, prop, value as never);
      else map.setLayoutProperty(layer, prop, value as never);
    };
    if (classic) {
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === "background") set(layer.id, "paint", "background-color", CLASSIC_PAGE);
        if (layer.type === "fill" && (layer as { "source-layer"?: string })["source-layer"] === "water") set(layer.id, "paint", "fill-color", CLASSIC_PAGE);
      }
      const solid = ["interpolate", ["linear"], ["zoom"], 7.6, ["*", 0.96, ["coalesce", ["get", "op"], 1]], 10.5, ["*", 0.45, ["coalesce", ["get", "op"], 1]]];
      for (const layer of ["region-fill", "province-fill", "town-fill"]) set(layer, "paint", "fill-opacity", solid);
      set("town-fill", "paint", "fill-color", ["coalesce", ["get", "fill"], "#a5b4fc"]);
      for (const layer of ["province-line", "town-line", "region-line"]) {
        set(layer, "paint", "line-color", ["case", ["boolean", ["feature-state", "hover"], false], "#0f172a", ["boolean", ["feature-state", "open"], false], "#0f172a", "#ffffff"]);
        set(layer, "paint", "line-width", ["case", ["boolean", ["feature-state", "hover"], false], 2.4, ["boolean", ["feature-state", "open"], false], 2.4, layer === "town-line" ? 0.6 : 0.9]);
      }
      for (const layer of ["area-outline", "area-outline-edge", "area-outline-glow"]) set(layer, "layout", "visibility", "none");
    } else if (savedLook.current) {
      for (const [key, value] of savedLook.current) {
        const [kind, layer, prop] = key.split("|") as [string, string, string];
        if (!map.getLayer(layer)) continue;
        if (kind === "paint") map.setPaintProperty(layer, prop, value as never);
        else map.setLayoutProperty(layer, prop, (value ?? (prop === "visibility" ? "visible" : undefined)) as never);
      }
      savedLook.current = null;
    }
  }, [ready, classic]);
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
  // The dots (1 Dec): the area's hospitals, doctors and patients, each kind its colour, growing in
  // from the area's middle when a kind is turned on or the area changes (not on every refresh).
  const lastDots = useRef<Record<DotKind, string>>({ hospital: "", doctor: "", patient: "" });
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || byCode.size === 0) return;
    // The ones in the area being looked at; a seller's own doctors and patients wherever they are.
    const inView = (town: string | null) => !areaCodes || (town !== null && inArea(town));
    const peopleInView = (town: string | null) => seller || inView(town);
    const box = areaCodes?.length ? boxOf(areaCodes) : null;
    const centre: [number, number] = box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [122, 12.5];
    const lists: Record<DotKind, Dot[]> = {
      hospital: showHospitals
        ? [
            ...(hospitals.data?.hospitals ?? [])
              .filter((one) => inView(one.town))
              .map((one) => ({
                key: `h:${one.code}`,
                kind: "hospital" as const,
                name: one.name,
                at: one.at,
                ours: oursCodes.has(one.code),
                level: one.level ?? 1,
                // Coloured by who sold it the most in Zoho before this CRM, when asked (30 Nov).
                ...(colourBefore ? { fill: beforeColour(one.code) } : {}),
                sub: [oursCodes.has(one.code) ? "Our customer" : "Hospital, not ours yet", placeWords2(one.town)].filter(Boolean).join(" · "),
              })),
            ...(onMap.data?.hospitals ?? [])
              .filter((one) => inView(one.town))
              .map((one) => ({ key: `c:${one.id}`, kind: "hospital" as const, name: one.name, at: one.at, ours: true, level: 1, sub: `Our customer, not matched to the ministry's list · ${placeWords2(one.town)}` })),
          ]
        : [],
      doctor: showDoctors
        ? (onMap.data?.doctors ?? [])
            .filter((one) => peopleInView(one.town))
            .map((one) => ({ key: `c:${one.id}`, kind: "doctor" as const, name: one.name, at: one.at, sub: ["Doctor", one.specialty, placeWords2(one.town)].filter(Boolean).join(" · ") }))
        : [],
      patient: showPatients
        ? (onMap.data?.patients ?? [])
            .filter((one) => peopleInView(one.town))
            .map((one) => ({ key: `c:${one.id}`, kind: "patient" as const, name: one.name, at: one.at, sub: `Patient · ${placeWords2(one.town)}` }))
        : [],
    };
    // The picked pin drawn larger with a dark ring.
    const pickedKey = hospitalCode ? `h:${hospitalCode}` : picked ? `c:${picked.id}` : null;
    for (const kind of ["hospital", "doctor", "patient"] as const) {
      const list = lists[kind];
      const sign = `${list.length ? "on" : "off"}|${areaKey}`;
      const animate = list.length > 0 && lastDots.current[kind] !== sign;
      lastDots.current[kind] = sign;
      showDots(map, kind, list, centre, animate, pickedKey);
    }
  }, [ready, byCode, hospitals.data, onMap.data, showHospitals, showDoctors, showPatients, areaKey, partCodes, oursCodes, colourBefore, joins.data, holders.data, seller, hospitalCode, picked]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const dayOf = new Map((peopleDay.data?.people ?? []).map((one) => [one.id, one.points.map((point) => point.place)]));
    const people: PersonPlaces[] = showPeopleToday
      ? (peopleNow.data?.people ?? []).map((one) => ({ id: one.personId, name: one.name, now: one.place, day: dayOf.get(one.personId) ?? [] }))
      : [];
    showPeople(map, people);
  }, [ready, showPeopleToday, peopleNow.data, peopleDay.data]);
  const openedDoctor = picked?.kind === "doctor" ? onMap.data?.doctors.find((one) => one.id === picked.id) : undefined;
  /** The pressed dot's name and town, whichever kind. */
  const pickedDot: { name: string; town: string | null } | undefined = picked
    ? (openedDoctor ?? onMap.data?.patients.find((one) => one.id === picked.id) ?? onMap.data?.hospitals.find((one) => one.id === picked.id))
    : undefined;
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
    if (noFlyRef.current) {
      noFlyRef.current = false;
      return;
    }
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
  const shownTab = tab === "details" ? "area" : tab === "hospitals" && !(showHospitals && hospitals.data) ? "places" : tab;
  const lookedSeat = look.kind === "seat" ? people.find((one) => one.seatId === look.seatId) : undefined;
  const areaTitle =
    look.kind === "own"
      ? "My area"
      : look.kind === "seat"
        ? (lookedSeat?.holder ?? lookedSeat?.hq ?? "A person's area")
        : look.kind === "under"
          ? "Your team"
          : look.kind === "team"
            ? look.team
            : look.kind === "business"
              ? splitUnits.includes(look.unitId) && !switcher
                ? "Your area"
                : (lookBusiness?.name ?? "A business")
              : "Whole country";
  const areaSub =
    look.kind === "own"
      ? (mine.data?.seats.map((one) => one.hq).join(", ") ?? "")
      : look.kind === "seat"
        ? `${lookedSeat?.hq ?? ""}${lookBusiness ? ` · ${lookBusiness.name}` : ""}`
        : look.kind === "under"
          ? `${count(parts.length)} people`
          : lookBusiness
            ? `${lookBusiness.name}${lookBusiness.head ? ` · ${lookBusiness.head}` : ""}`
            : "Each business's places";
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
        <div className="flex flex-wrap items-center gap-4">
        {/* Two designs side by side for now (1 Dec: "a switch, so I show the boss both; the one he likes
            stays"). */}
        <fieldset className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[12.5px]">
          <legend className="sr-only">Design</legend>
          <span className="px-2 text-[11.5px] font-semibold text-slate-500">Design</span>
          {(
            [
              ["now", "Today's"],
              ["classic", "Classic"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={design === key}
              onClick={() => setDesign(key)}
              className={`rounded-md px-2.5 py-1 ${design === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
            >
              {label}
            </button>
          ))}
        </fieldset>
        {/* The CEO's switcher (1 Dec: "the CEO has a switcher; everyone else sees their own"): the map
            as any business, team or person sees it. */}
        {switcher && holders.data && (
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-500">
            See the map as
            <select
              value={lookValue(look)}
              onChange={(event) => goLook(lookOf(event.target.value))}
              className="h-9 max-w-[17rem] rounded-lg border border-slate-200 bg-white px-2 text-[13px] font-normal text-slate-800"
            >
              <option value="country">The whole country</option>
              {holders.data.businesses.map((business) => {
                const theirs = people.filter((one) => one.unitId === business.id);
                const teams = [...new Set(theirs.map((one) => one.team).filter((one): one is string => Boolean(one)))];
                return (
                  <optgroup key={business.id} label={`${business.name}${business.head ? ` · ${business.head}` : ""}`}>
                    <option value={`b:${business.id}`}>{business.name}, the whole business</option>
                    {teams.length > 1 &&
                      teams.map((team) => (
                        <option key={team} value={`t:${business.id}:${team}`}>
                          Team · {team}
                        </option>
                      ))}
                    {theirs.map((one) => (
                      <option key={one.seatId} value={`s:${one.seatId}`}>
                        {one.holder ?? `${one.hq} (vacant)`} · {one.hq}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
        )}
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
        </div>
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
            [showPatients, setShowPatients, "#0d9488", "Patients", onMap.data ? onMap.data.patients.length : null, true],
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
      {showKey && classic && (
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-slate-600">
          {(["on", "none", "behind", "far", "vacant", "empty"] as const).map((one) => (
            <span key={one} className="inline-flex items-center gap-1">
              <span className="size-3 rounded-sm border border-slate-200" style={{ background: CLASSIC[one] }} aria-hidden="true" />
              {CLASSIC_WORD[one]}
            </span>
          ))}
        </span>
      )}
      {showKey && !classic && seller && mine.data && <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-600">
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
          {shownMode === "holders" && !classic && <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-600">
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

          {hover && classic && hover.code && byCode.get(hover.code) ? (
            <ClassicCard
              x={hover.x}
              y={hover.y}
              name={hover.name}
              within={(() => {
                const one = byCode.get(hover.code);
                const up = one?.level === "region" ? null : byCode.get(one?.region ?? "");
                return up ? up.name : one ? LEVEL_WORD[one.level] : "";
              })()}
              worker={workerOf(hover.code)}
              outside={Boolean(areaSet && !inArea(hover.code))}
              business={(() => {
                const held = holders.data ? businessOf(hover.code) : null;
                const one = held ? holders.data?.businesses.find((b) => b.id === held.grant.unitId) : null;
                return one ? `${one.name}${one.head ? ` · ${one.head}` : ""}` : null;
              })()}
              me={seller ? (me?.name ?? null) : null}
            />
          ) : hover ? (
            <div className="pointer-events-none absolute z-10 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[12px] text-white shadow" style={{ left: hover.x + 12, top: hover.y + 12 }}>
              <b className="font-semibold">{hover.name}</b> <span className="text-white/70">· {hover.level}</span>
            </div>
          ) : null}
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
          {picked || openedHospital ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {/* A doctor, patient or our unmatched hospital pressed: its history (1 Dec). */}
              {picked && (
                <div className="px-1 pt-1 pb-2">
                  <CardHead
                    kind={picked.kind}
                    name={pickedDot?.name ?? "…"}
                    sub={openedDoctor ? [openedDoctor.specialty, openedDoctor.hospital].filter(Boolean).join(" · ") : pickedDot?.town ? byCode.get(pickedDot.town)?.name : null}
                    onClose={() => pickCustomer(null)}
                  />
                  {openedDoctor && (
                    <p className="mt-1 text-[12px] text-slate-500">
                      Whose: {openedDoctor.hq ? (openedDoctor.holder ? `${openedDoctor.hq} · ${openedDoctor.holder}` : openedDoctor.hq) : "no HQ yet"} · on the map {DOCTOR_HOW[openedDoctor.how]}
                    </p>
                  )}
                  {picked.kind === "patient" && <p className="mt-1 text-[11.5px] text-slate-400">On the map round their town's middle, never where they live.</p>}
                  <CustomerHistory key={picked.id} id={picked.id} kind={picked.kind} />
                </div>
              )}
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
                ["area", openPlace ? placeName(openPlace.code) : areaTitle, true],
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
                {canRead && mode === "sales" && !assign && (
                  <SalesPanel code={openPlace?.code ?? null} name={openPlace ? placeName(openPlace.code) : "the Philippines"} period={salesPeriod} span={SPAN_WORDS[salesSpan]} total={salesMap.data} />
                )}
                {openPlace && !assign ? (
                  <PlaceCard
                    place={openPlace}
                    trail={[region, province, town].filter((one): one is Place => Boolean(one) && one?.code !== openPlace.code).map((one) => ({ code: one.code, name: placeName(one.code) }))}
                    whose={whoseOf(openPlace.code)}
                    figures={placeFacts?.figures ?? null}
                    span={SPAN_WORDS[salesSpan]}
                    hospitals={(placeFacts?.hospitals ?? []).slice(0, 6).map((one) => ({ code: one.code, name: one.name, ours: oursCodes.has(one.code), where: placeWords2(one.town) }))}
                    doctors={(placeFacts?.doctors ?? []).slice(0, 8).map((one) => ({ id: one.id, name: one.name, sub: one.specialty }))}
                    patients={(placeFacts?.patients ?? []).slice(0, 8).map((one) => ({ id: one.id, name: one.name, sub: placeName(one.town) }))}
                    inside={placeInside.map((one) => ({ code: one.code, name: placeName(one.code), whose: whoseOf(one.code) }))}
                    insideWord={openPlace.level === "region" ? (openPlace.code === "1300000000" ? "Districts" : "Provinces") : "Cities and towns"}
                    holder={
                      canRead && holders.data ? (
                        <PlacePanel
                          key={openPlace.code}
                          bare
                          place={openPlace}
                          holders={holders.data}
                          colourOf={colourOf}
                          businessOf={businessOf}
                          territoryOf={territoryOf}
                          nameOf={placeName}
                        />
                      ) : null
                    }
                    onClose={() => open(town ? (province ?? null) : province ? (region ?? null) : null)}
                    onOpen={(code) => {
                      const one = byCode.get(code);
                      open(one ?? null);
                    }}
                    onHospital={(code) => {
                      setShowHospitals(true);
                      pickHospital(code);
                    }}
                    onCustomer={(id, kind) => {
                      if (kind === "doctor") setShowDoctors(true);
                      else setShowPatients(true);
                      pickCustomer(id, kind);
                    }}
                    onAll={(kind) => {
                      if (kind === "hospital") {
                        setShowHospitals(true);
                        setTab("hospitals");
                      } else if (kind === "doctor") setShowDoctors(true);
                      else setShowPatients(true);
                    }}
                  />
                ) : assign && assignKind ? (
                  <AssignCard
                    kind={assignKind}
                    targets={assignTargets}
                    to={assign.to}
                    onPick={(id) => {
                      setAssign({ to: id });
                      setAssignNote(null);
                    }}
                    note={assignNote}
                    onUndo={() => {
                      const undo = assignNote?.undo;
                      if (!undo) return;
                      void assignAction.run(async () => {
                        await sendPlace(undo.code, undo.to);
                        setAssignNote({ text: `${placeName(undo.code)} is back as it was.`, undo: null });
                      });
                    }}
                    problem={assignAction.problem?.message}
                    busy={assignAction.busy}
                    onDone={() => {
                      setAssign(null);
                      setAssignNote(null);
                    }}
                  />
                ) : (
                  <AreaPanel
                    title={areaTitle}
                    sub={areaSub}
                    given={given}
                    back={lookUp ? { label: lookUp.label, onPress: () => goLook(lookUp.look) } : null}
                    figures={tally.area}
                    people={
                      look.kind === "own" || look.kind === "seat"
                        ? 1
                        : look.kind === "country"
                          ? new Set((holders.data?.people ?? []).map((one) => one.holder).filter(Boolean)).size
                          : new Set(parts.filter((one) => !one.vacant).map((one) => one.name)).size
                    }
                    peopleWord={look.kind === "seat" || look.kind === "own" ? "Person" : "People"}
                    span={SPAN_WORDS[salesSpan]}
                    loading={{ hospitals: !hospitals.data, doctors: !onMap.data, sales: !salesMap.data }}
                    parts={parts.map((one) => ({ ...one, figures: tally.rows.get(one.key) ?? { hospitals: 0, doctors: 0, patients: 0, sales: 0 }, places: placeWords(one.codes) }))}
                    partWord={look.kind === "country" ? "Each business" : "Who works where"}
                    showParts={look.kind !== "seat" && look.kind !== "own"}
                    places={look.kind === "seat" || look.kind === "own" ? (areaCodes ?? []).map((code) => ({ code, name: placeName(code) })) : null}
                    hospitals={hospitalsHere.slice(0, 6).map((one) => ({ code: one.code, name: one.name, ours: oursCodes.has(one.code), where: placeWords2(one.town) }))}
                    oursCount={hospitalsHere.filter((one) => oursCodes.has(one.code)).length}
                    nobody={nobodyYet.map((one) => ({ code: one.code, name: one.level === "region" ? regionWords(one.name).short : one.name }))}
                    nobodyFigures={tally.rows.get("nobody") ?? null}
                    nobodyWord={
                      look.kind === "country"
                        ? nobodyYet.length === 1
                          ? "region given to no business"
                          : "regions given to no business"
                        : nobodyYet.length === 1
                          ? "province nobody works yet"
                          : "provinces nobody works yet"
                    }
                    assignLabel={assignKind === "give" ? "Give places to the businesses" : assignKind === "split" ? "Give places to the people" : null}
                    onAssign={() => {
                      setAssign({ to: assignTargets[0]?.id ?? null });
                      setAssignNote(null);
                      setMode("holders");
                    }}
                    onPart={(part) => (part.look && look.kind !== "own" ? goLook(part.look) : fitTo(part.codes))}
                    onPlace={(code) => {
                      const one = byCode.get(code);
                      if (one) open(one);
                    }}
                    onHospital={(code) => {
                      setShowHospitals(true);
                      pickHospital(code);
                    }}
                    onHospitals={() => {
                      setShowHospitals(true);
                      setTab("hospitals");
                    }}
                    onDoctors={() => setShowDoctors(true)}
                    onPatients={() => setShowPatients(true)}
                    onSales={canRead ? () => setMode("sales") : undefined}
                  />
                )}
              </div>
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
  bare = false,
}: {
  /** Inside the place's card: no frame, no title of its own. */
  bare?: boolean;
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
    <div className={bare ? "" : `${CARD} p-3`}>
      {!bare && <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{LEVEL_WORD[place.level]}</p>}
      {!bare && <h2 className="text-base font-semibold text-slate-900">{name}</h2>}
      <dl className={`${bare ? "" : "mt-2"} space-y-1.5 text-[13px]`}>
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
      {/* Its history as our customer (1 Dec: "press the hospital and its whole history comes"). */}
      {canRead && ours && <CustomerHistory key={ours.customerId} id={ours.customerId} kind="hospital" />}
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
/** "Your area" (1 Dec; Aryan: "who works in that area, how many hospitals; where is it decided what
 *  area Javed gets; where his MedReps' areas show"): whose map it is and who gave it, its people,
 *  hospitals, doctors, patients and sales; who works where, each in their map colour (a press goes
 *  to that business or person); their places; its hospitals, ours first; what nobody works yet; and
 *  for those who give places, the button to give them. Every figure is what this person sees. */
function AreaPanel({
  title,
  sub,
  given,
  back,
  figures,
  people,
  peopleWord,
  span,
  loading,
  parts,
  partWord,
  showParts,
  places,
  hospitals,
  oursCount,
  nobody,
  nobodyFigures,
  nobodyWord,
  assignLabel,
  onAssign,
  onPart,
  onPlace,
  onHospital,
  onHospitals,
  onDoctors,
  onPatients,
  onSales,
}: {
  title: string;
  sub: string;
  given: { by: string; at: string } | null;
  back: { label: string; onPress: () => void } | null;
  figures: Figures;
  people: number;
  peopleWord: string;
  span: string;
  loading: { hospitals: boolean; doctors: boolean; sales: boolean };
  parts: (Part & { figures: Figures; places: string })[];
  partWord: string;
  showParts: boolean;
  places: { code: string; name: string }[] | null;
  hospitals: { code: string; name: string; ours: boolean; where: string }[];
  oursCount: number;
  nobody: { code: string; name: string }[];
  nobodyFigures: Figures | null;
  nobodyWord: string;
  assignLabel: string | null;
  onAssign: () => void;
  onPart: (part: Part) => void;
  onPlace: (code: string) => void;
  onHospital: (code: string) => void;
  onHospitals: () => void;
  onDoctors: () => void;
  onPatients: () => void;
  onSales?: () => void;
}) {
  const [allNobody, setAllNobody] = useState(false);
  const tile = (label: string, value: string, colour: string | null, onPress?: () => void) => {
    const inner = (
      <>
        <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] whitespace-nowrap text-slate-500">
          {colour && <span className="size-2 rounded-full" style={{ background: colour }} aria-hidden="true" />}
          {label}
        </span>
        <span className="block truncate text-[17px] leading-tight font-semibold text-slate-900 tabular-nums">{value}</span>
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
      {back && (
        <button type="button" onClick={back.onPress} className="mb-1 text-[12.5px] font-semibold text-sky-700 hover:underline">
          ← {back.label}
        </button>
      )}
      <h2 className="text-[20px] leading-tight font-bold text-slate-900">{title}</h2>
      <p className="truncate text-[13px] text-slate-500">{sub}</p>
      {given && (
        <p className="mt-0.5 text-[12px] text-slate-500">
          Places given by <b className="font-semibold text-slate-700">{given.by}</b>, {dayLabel(manilaDay(given.at))}
        </p>
      )}
      {assignLabel && (
        <button
          type="button"
          onClick={onAssign}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50"
        >
          {assignLabel}
        </button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {tile(peopleWord, count(people), null)}
        {tile("Hospitals", loading.hospitals ? "…" : count(figures.hospitals), DOT_COLOUR.hospital, onHospitals)}
        {tile("Doctors", loading.doctors ? "…" : count(figures.doctors), DOT_COLOUR.doctor, onDoctors)}
        {tile("Patients", loading.doctors ? "…" : count(figures.patients), DOT_COLOUR.patient, onPatients)}
        {tile(`Sales · ${span}`, loading.sales ? "…" : peso(figures.sales), null, onSales)}
      </div>
      {places && (
        <>
          <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Places</p>
          {places.length === 0 ? (
            <p className="text-[12.5px] text-amber-800">No places given yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {places.map((one) => (
                <button key={one.code} type="button" onClick={() => onPlace(one.code)} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] text-slate-700 hover:bg-sky-100">
                  {one.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {showParts && (
        <>
          <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{partWord}</p>
          {parts.length === 0 ? (
            <p className="text-[12.5px] text-slate-500">Nobody here yet.</p>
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
                        {one.sub} · <span className={one.codes.length ? "" : "text-amber-700"}>{one.places}</span>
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
        </>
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
      {hospitals.length > 0 && (
        <>
          <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Hospitals here · {count(oursCount)} ours of {count(figures.hospitals)}
          </p>
          <ul className="divide-y divide-slate-100">
            {hospitals.map((one) => (
              <li key={one.code}>
                <button type="button" onClick={() => onHospital(one.code)} className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-50">
                  <span
                    className="mt-1 size-2.5 shrink-0 rounded-full border-2"
                    style={{ borderColor: DOT_COLOUR.hospital, background: one.ours ? DOT_COLOUR.hospital : "#ffffff" }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <b className="block truncate text-[12.5px] font-semibold text-slate-900">{one.name}</b>
                    <span className="block truncate text-[11.5px] text-slate-500">
                      {one.ours ? "Our customer" : "Not ours yet"} · {one.where}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onHospitals} className="mt-1 px-1.5 text-[12px] font-semibold text-sky-700 hover:underline">
            All {count(figures.hospitals)} on the map →
          </button>
        </>
      )}
    </div>
  );
}

/** Giving places (1 Dec): pick who, then press places on the map; a second press takes one back;
 *  the last change can be undone. The CEO gives to the businesses, a head to their people. */
function AssignCard({
  kind,
  targets,
  to,
  onPick,
  note,
  onUndo,
  problem,
  busy,
  onDone,
}: {
  kind: "give" | "split";
  targets: { id: number; name: string; sub: string; colour: string }[];
  to: number | null;
  onPick: (id: number) => void;
  note: { text: string; undo: unknown } | null;
  onUndo: () => void;
  problem: string | undefined;
  busy: boolean;
  onDone: () => void;
}) {
  return (
    <div className="px-1 pt-1">
      <h2 className="text-[20px] leading-tight font-bold text-slate-900">{kind === "give" ? "Give places to the businesses" : "Give places to your people"}</h2>
      <p className="mt-1 text-[12.5px] text-slate-600">
        1. Pick who gets them. 2. Press a {kind === "give" ? "region" : "province"} on the map: it is theirs. Press it again to take it back.
      </p>
      <p className="text-[11.5px] text-slate-500">For one province or town, open the place above it first (from the search or the list), then press it.</p>
      <ul className="mt-2 grid gap-1">
        {targets.map((one) => (
          <li key={one.id}>
            <button
              type="button"
              aria-pressed={to === one.id}
              onClick={() => onPick(one.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${to === one.id ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-800 hover:bg-slate-100"}`}
            >
              <span className="size-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: one.colour }} aria-hidden="true" />
              <span className="min-w-0">
                <b className="block truncate text-[13px] font-semibold">{one.name}</b>
                <span className={`block truncate text-[11.5px] ${to === one.id ? "text-white/70" : "text-slate-500"}`}>{one.sub}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {busy && <p className="mt-2 text-[12.5px] text-slate-500">Saving…</p>}
      {note && (
        <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12.5px] text-emerald-900">
          {note.text}{" "}
          {note.undo ? (
            <button type="button" onClick={onUndo} className="font-semibold underline">
              Undo
            </button>
          ) : null}
        </p>
      )}
      <Problem message={problem} />
      <button type="button" onClick={onDone} className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-2 text-[13px] font-semibold text-white hover:bg-slate-800">
        Done
      </button>
    </div>
  );
}

/** A place pressed (1 Dec; Aryan: "press a municipality and it opens in the side panel: who to give
 *  it to, its sales, its doctors; and it goes by the hierarchy"): where it sits (each step opens),
 *  whose it is, who gave it and the give or split right here, its hospitals, doctors, patients and
 *  sales, a few of each by name (a press opens their history), and the places inside it with whose
 *  each is (a press goes down to it). */
function PlaceCard({
  place,
  trail,
  whose,
  figures,
  span,
  hospitals,
  doctors,
  patients,
  inside,
  insideWord,
  holder,
  onClose,
  onOpen,
  onHospital,
  onCustomer,
  onAll,
}: {
  place: Place;
  trail: { code: string; name: string }[];
  whose: { name: string; sub: string; colour: string } | null;
  figures: { hospitals: number; ours: number; doctors: number; patients: number; sales: number } | null;
  span: string;
  hospitals: { code: string; name: string; ours: boolean; where: string }[];
  doctors: { id: number; name: string; sub: string | null }[];
  patients: { id: number; name: string; sub: string }[];
  inside: { code: string; name: string; whose: { name: string; sub: string; colour: string } | null }[];
  insideWord: string;
  holder: ReactNode;
  onClose: () => void;
  onOpen: (code: string) => void;
  onHospital: (code: string) => void;
  onCustomer: (id: number, kind: DotKind) => void;
  onAll: (kind: DotKind) => void;
}) {
  const [allInside, setAllInside] = useState(false);
  const name = place.level === "region" ? regionWords(place.name).short : place.name;
  const shownInside = allInside ? inside : inside.slice(0, 12);
  const head = (label: string) => <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</p>;
  const tile = (label: string, value: string, colour: string | null, onPress?: () => void) => (
    <button type="button" onClick={onPress} disabled={!onPress} className="rounded-lg bg-slate-50 px-2.5 py-2 text-left enabled:hover:bg-sky-50">
      <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] whitespace-nowrap text-slate-500">
        {colour && <span className="size-2 rounded-full" style={{ background: colour }} aria-hidden="true" />}
        {label}
      </span>
      <span className="block truncate text-[17px] leading-tight font-semibold text-slate-900 tabular-nums">{value}</span>
    </button>
  );
  return (
    <div className="px-1 pt-1">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1 text-[12px] text-slate-500">
            <button type="button" onClick={() => onOpen("")} className="text-sky-700 hover:underline">
              Philippines
            </button>
            {trail.map((one) => (
              <span key={one.code} className="inline-flex items-center gap-1">
                <ChevronRight className="size-3 text-slate-400" aria-hidden="true" />
                <button type="button" onClick={() => onOpen(one.code)} className="text-sky-700 hover:underline">
                  {one.name}
                </button>
              </span>
            ))}
          </p>
          <h2 className="text-[20px] leading-tight font-bold text-slate-900">{name}</h2>
          <p className="text-[12.5px] text-slate-500">{LEVEL_WORD[place.level]}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the place" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="size-4" />
        </button>
      </div>
      {whose && (
        <p className="mt-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px]" style={{ background: `${whose.colour}1f` }}>
          <span className="size-3 shrink-0 rounded-full" style={{ background: whose.colour }} aria-hidden="true" />
          <span className="min-w-0">
            <b className="font-semibold text-slate-900">{whose.name}</b>
            {whose.sub ? <span className="text-slate-600"> · {whose.sub}</span> : null}
          </span>
        </p>
      )}
      {holder && <div className="mt-2">{holder}</div>}
      {figures && (
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {tile("Hospitals", `${count(figures.hospitals)} · ${count(figures.ours)} ours`, DOT_COLOUR.hospital, () => onAll("hospital"))}
          {tile("Doctors", count(figures.doctors), DOT_COLOUR.doctor, () => onAll("doctor"))}
          {tile("Patients", count(figures.patients), DOT_COLOUR.patient, () => onAll("patient"))}
          {tile(`Sales · ${span}`, peso(figures.sales), null)}
        </div>
      )}
      {hospitals.length > 0 && (
        <>
          {head("Hospitals here")}
          <ul className="divide-y divide-slate-100">
            {hospitals.map((one) => (
              <li key={one.code}>
                <button type="button" onClick={() => onHospital(one.code)} className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-50">
                  <span className="mt-1 size-2.5 shrink-0 rounded-full border-2" style={{ borderColor: DOT_COLOUR.hospital, background: one.ours ? DOT_COLOUR.hospital : "#ffffff" }} aria-hidden="true" />
                  <span className="min-w-0">
                    <b className="block truncate text-[12.5px] font-semibold text-slate-900">{one.name}</b>
                    <span className="block truncate text-[11.5px] text-slate-500">
                      {one.ours ? "Our customer" : "Not ours yet"} · {one.where}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {doctors.length > 0 && (
        <>
          {head("Doctors here")}
          <div className="flex flex-wrap gap-1">
            {doctors.map((one) => (
              <button key={one.id} type="button" onClick={() => onCustomer(one.id, "doctor")} className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[12px] text-violet-900 hover:bg-violet-100">
                {one.name}
                {one.sub ? <span className="text-violet-500"> · {one.sub}</span> : null}
              </button>
            ))}
          </div>
        </>
      )}
      {patients.length > 0 && (
        <>
          {head("Patients here")}
          <div className="flex flex-wrap gap-1">
            {patients.map((one) => (
              <button key={one.id} type="button" onClick={() => onCustomer(one.id, "patient")} className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[12px] text-teal-900 hover:bg-teal-100">
                {one.name}
              </button>
            ))}
          </div>
        </>
      )}
      {inside.length > 0 && (
        <>
          {head(`${insideWord} · ${count(inside.length)}`)}
          <ul className="divide-y divide-slate-100">
            {shownInside.map((one) => (
              <li key={one.code}>
                <button type="button" onClick={() => onOpen(one.code)} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-50">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: one.whose?.colour ?? "#e2e8f0" }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-slate-900">{one.name}</span>
                  <span className="max-w-[45%] shrink-0 truncate text-[11.5px] text-slate-500">{one.whose?.name ?? "—"}</span>
                </button>
              </li>
            ))}
          </ul>
          {inside.length > shownInside.length && (
            <button type="button" onClick={() => setAllInside(true)} className="mt-1 px-1.5 text-[12px] font-semibold text-sky-700 hover:underline">
              Show all {count(inside.length)}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** The classic hover card (1 Dec, the old CEO map's): the place, where it lies, who works it (their
 *  title, HQ and business), under whom, and their month against target. */
function ClassicCard({
  x,
  y,
  name,
  within,
  worker,
  outside,
  me,
  business,
}: {
  /** The business holding it, when no person works it yet. */
  business: string | null;
  x: number;
  y: number;
  name: string;
  within: string;
  worker: {
    seat: PlaceHolders["seats"][number] | null;
    figures: { sold: number; target: number | null; title: string; under: string | null } | null;
    tone: Tone;
    business: { name: string } | null | undefined;
  } | null;
  outside: boolean;
  me: string | null;
}) {
  const figures = worker?.figures ?? null;
  return (
    <div
      className="pointer-events-none absolute z-30 w-[22rem] max-w-[calc(100%-2rem)] rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-xl backdrop-blur"
      style={{ left: x + 16, top: y + 16 }}
    >
      <p className="text-[17px] leading-snug font-bold text-slate-900">{name}</p>
      <p className="text-[13px] text-slate-500">{within}</p>
      {outside && !worker ? (
        <p className="mt-2 text-[13px] text-slate-500">Outside this area.</p>
      ) : !worker ? (
        <p className="mt-2 text-[13px] text-slate-500">{business ? `${business} · not given to a person yet` : "Not given to a business yet."}</p>
      ) : (
        <div className="mt-2 text-[13.5px]">
          <p>
            <b className="font-semibold text-slate-900">{worker.seat ? (worker.seat.holder ?? "VACANT") : (me ?? "You")}</b>{" "}
            <span className="text-slate-500">
              {[figures?.title, worker.seat?.hq, worker.business?.name].filter(Boolean).join(" · ")}
            </span>
          </p>
          {figures?.under && <p className="text-slate-500">Under {figures.under}</p>}
          {figures && (
            <p className="mt-0.5 flex items-center gap-1.5 text-slate-700">
              <span className="size-2.5 rounded-full" style={{ background: CLASSIC[worker.tone] }} aria-hidden="true" />
              {figures.target
                ? `${shortPeso(figures.sold)} of ${shortPeso(figures.target)} (${Math.round((figures.sold / figures.target) * 100)}%)`
                : `${shortPeso(figures.sold)} sold · no target set`}
              <span className="text-slate-400">· {TONE[worker.tone].word}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

