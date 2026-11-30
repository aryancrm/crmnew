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
// Next steps (docs/PLACES-PLAN.md): who holds each place (Javed's, Vanessa's), then the dots: every
// hospital, doctor and patient at its place.

import "maplibre-gl/dist/maplibre-gl.css";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Search, X } from "lucide-react";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CARD, count, PageHead } from "../ui";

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
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ code: string; name: string; level: string; x: number; y: number } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const byCodeRef = useRef(byCode);
  byCodeRef.current = byCode;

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
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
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
          "fill-color": regionColour,
          "fill-opacity": ["case", ["boolean", ["feature-state", "open"], false], 0.06, ["boolean", ["feature-state", "hover"], false], 0.55, 0.35],
        },
      });
      map.addLayer({ id: "region-line", type: "line", source: "regions", paint: { "line-color": "#334155", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 1] } });
      // A region's provinces.
      map.addLayer({
        id: "province-fill",
        type: "fill",
        source: "provinces",
        paint: {
          "fill-color": ["case", ["boolean", ["feature-state", "open"], false], "#0f172a", "#38bdf8"],
          "fill-opacity": ["case", ["boolean", ["feature-state", "open"], false], 0.04, ["boolean", ["feature-state", "hover"], false], 0.45, 0.18],
        },
      });
      map.addLayer({ id: "province-line", type: "line", source: "provinces", paint: { "line-color": "#0369a1", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 1.2] } });
      // A province's cities (deeper) and municipalities.
      map.addLayer({
        id: "town-fill",
        type: "fill",
        source: "towns",
        paint: {
          "fill-color": ["case", ["boolean", ["feature-state", "open"], false], "#f97316", ["==", ["get", "level"], "city"], "#6366f1", "#a5b4fc"],
          "fill-opacity": ["case", ["boolean", ["feature-state", "open"], false], 0.45, ["boolean", ["feature-state", "hover"], false], 0.5, 0.22],
        },
      });
      map.addLayer({ id: "town-line", type: "line", source: "towns", paint: { "line-color": "#4338ca", "line-width": ["case", ["boolean", ["feature-state", "open"], false], 2.5, 0.8] } });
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

      const layers: [string, string][] = [
        ["town-fill", "towns"],
        ["province-fill", "provinces"],
        ["region-fill", "regions"],
      ];
      let hovered: { source: string; id: string } | null = null;
      map.on("mousemove", (event) => {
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
          setHover(place ? { code, name: place.level === "region" ? regionWords(place.name).short : place.name, level: LEVEL_WORD[place.level], x: event.point.x, y: event.point.y } : null);
        } else setHover(null);
        map.getCanvas().style.cursor = code ? "pointer" : "";
      });
      map.on("mouseout", () => setHover(null));
      map.on("click", (event) => {
        const hit = map.queryRenderedFeatures(event.point, { layers: layers.map(([layer]) => layer) })[0];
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
    (map.getSource(id) as GeoJSONSource).setData(asData(data));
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
  }, [ready, regions.data]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "provinces", regionCode && provinces.data ? provinces.data : EMPTY);
  }, [ready, regionCode, provinces.data]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    show(map, "towns", provinceCode && towns.data ? towns.data : EMPTY);
  }, [ready, provinceCode, towns.data]);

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
    const box = (town ?? province ?? region)?.box ?? PHILIPPINES;
    map.fitBounds(box as LngLatBoundsLike, { padding: 40, duration: 700, maxZoom: town ? 13 : 12 });
  }, [ready, regions.data, provinces.data, towns.data, regionCode, provinceCode, townCode, region, province, town]);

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
  const parentWords = (one: Place) =>
    [one.province ? byCode.get(one.province)?.name : null, one.region ? regionWords(byCode.get(one.region)?.name ?? "").short : null].filter(Boolean).join(", ");

  const total = index.data?.places ?? [];
  const counts = {
    regions: total.filter((one) => one.level === "region").length,
    provinces: total.filter((one) => one.level === "province").length,
    cities: total.filter((one) => one.level === "city").length,
    municipalities: total.filter((one) => one.level === "municipality").length,
  };

  return (
    <div className="mx-auto max-w-[96rem]">
      <PageHead
        title="Philippines map"
        sub={`${counts.regions} regions · ${counts.provinces} provinces and Metro Manila's districts · ${count(counts.cities)} cities · ${count(counts.municipalities)} municipalities (PSA's PSGC)`}
      />
      {/* The trail: where one is, each step a way back up. */}
      <nav aria-label="Where on the map" className="mb-3 flex flex-wrap items-center gap-1 text-[13px]">
        <button type="button" onClick={() => open(null)} className={`rounded-md px-2 py-1 font-semibold ${region ? "text-sky-700 hover:bg-sky-50" : "bg-slate-900 text-white"}`}>
          Philippines
        </button>
        {region && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <button type="button" onClick={() => open(region)} className={`rounded-md px-2 py-1 font-semibold ${province ? "text-sky-700 hover:bg-sky-50" : "bg-slate-900 text-white"}`}>
              {regionWords(region.name).short}
            </button>
          </>
        )}
        {province && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <button type="button" onClick={() => open(province)} className={`rounded-md px-2 py-1 font-semibold ${town ? "text-sky-700 hover:bg-sky-50" : "bg-slate-900 text-white"}`}>
              {province.name}
            </button>
          </>
        )}
        {town && (
          <>
            <ChevronRight className="size-3.5 text-slate-400" aria-hidden="true" />
            <span className="rounded-md bg-slate-900 px-2 py-1 font-semibold text-white">{town.name}</span>
          </>
        )}
      </nav>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className={`${CARD} relative overflow-hidden`}>
          <div ref={holder} className="h-[70vh] min-h-[420px] w-full" aria-label="Map of the Philippines" />
          {hover && (
            <div className="pointer-events-none absolute z-10 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[12px] text-white shadow" style={{ left: hover.x + 12, top: hover.y + 12 }}>
              <b className="font-semibold">{hover.name}</b> <span className="text-white/70">· {hover.level}</span>
            </div>
          )}
          {(index.isError || regions.isError) && (
            <div className="absolute inset-x-0 top-0 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">The map's places didn't load. Reload the page.</div>
          )}
        </div>

        <aside className="flex min-h-0 flex-col gap-3">
          {/* Any place, by name: it opens on the map. */}
          <div className={`${CARD} p-3`}>
            <label className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="Find a region, province, city or town"
                aria-label="Find a place"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-8 pl-9 text-sm"
              />
              {typed && (
                <button type="button" aria-label="Clear" onClick={() => setTyped("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                  <X className="size-4" />
                </button>
              )}
            </label>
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
            {typed.trim().length >= 2 && found.length === 0 && <p className="mt-2 text-[12.5px] text-slate-500">No place by that name.</p>}
          </div>

          {/* What the map shows now, each a press away. */}
          <div className={`${CARD} min-h-0 flex-1 overflow-hidden`}>
            <h2 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900">
              {province ? `${province.name}: ${count(province.towns ?? 0)} cities and municipalities` : region
                  ? `${regionWords(region.name).short}: ${region.code === "1300000000" ? words(region.provinces ?? 0, "district", "districts") : words(region.provinces ?? 0, "province", "provinces")}`
                  : "18 regions"}
            </h2>
            <div className="max-h-[56vh] overflow-y-auto">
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
          </div>
          <p className="px-1 text-[11px] leading-snug text-slate-400">{index.data?.credit} Street map: OpenFreeMap, OpenStreetMap.</p>
        </aside>
      </div>
    </div>
  );
}
