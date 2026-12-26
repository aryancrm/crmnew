// People today on a real map (Aryan, 30 Nov: "People today on the map, and its own page too, so the
// places can be seen properly"): each field person's last place now (a large dot with their name)
// and the day's places (start, I'm here, close, stop) as small dots joined in the day's order. The
// places come from the phone ("latitude,longitude"); nothing is typed for the map.

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { drawMap } from "../places/draw-map";
import { useEffect, useRef } from "react";

export type PersonPlaces = {
  id: number;
  name: string;
  /** Where they are now ("lat,lng"), when their working day runs. */
  now: string | null;
  /** The day's places in order ("lat,lng"). */
  day: string[];
};

// The full-colour street map (14 Dec, the developer: "it doesn't look like a real map"): roads in
// their colours, parks, water, buildings, and the names of shops, clinics and hospitals. Positron,
// the grey one, stays under the Territory Map, where the regions are coloured on top.
const BASEMAP = "https://tiles.openfreemap.org/styles/liberty";
const PHILIPPINES: [number, number, number, number] = [116.9, 4.5, 126.7, 21.2];

/** "14.5995,120.9842" as [longitude, latitude]; null when it isn't a place. */
export function lngLat(place: string | null | undefined): [number, number] | null {
  const [lat, lng] = String(place ?? "").split(",").map(Number);
  if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lng, lat];
}

type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: unknown };
type Collection = { type: "FeatureCollection"; features: Feature[] };
const asData = (data: Collection) => data as unknown as Parameters<GeoJSONSource["setData"]>[0];

/** A visit of the day on the map: at its customer's pin, by how it stands. */
export type VisitSpot = { id: number; client: string; person: string; pin: string | null; state: "done" | "open" | "missed" };

/** The people's places as the map's shapes: their day's line, the day's dots, where they are now;
 *  and the day's visits at their customers' pins. */
export function peopleShapes(people: PersonPlaces[], visits: VisitSpot[] = []): Collection {
  const features: Feature[] = [];
  for (const visit of visits) {
    const at = lngLat(visit.pin);
    if (at) features.push({ type: "Feature", properties: { kind: "visit", state: visit.state, name: visit.client, person: visit.person }, geometry: { type: "Point", coordinates: at } });
  }
  for (const one of people) {
    const day = one.day.map(lngLat).filter((at): at is [number, number] => at !== null);
    if (day.length > 1) features.push({ type: "Feature", properties: { kind: "line", name: one.name }, geometry: { type: "LineString", coordinates: day } });
    for (const at of day) features.push({ type: "Feature", properties: { kind: "day", name: one.name }, geometry: { type: "Point", coordinates: at } });
    const now = lngLat(one.now) ?? day[day.length - 1] ?? null;
    if (now) features.push({ type: "Feature", properties: { kind: "now", name: one.name, live: Boolean(lngLat(one.now)) }, geometry: { type: "Point", coordinates: now } });
  }
  return { type: "FeatureCollection", features };
}

/** Adds the people's layers to a map (once): a line per person's day, small dots, a named dot now. */
export function addPeopleLayers(map: MapLibre, source = "people"): void {
  if (map.getSource(source)) return;
  map.addSource(source, { type: "geojson", data: asData({ type: "FeatureCollection", features: [] }) });
  map.addLayer({ id: `${source}-line`, type: "line", source, filter: ["==", ["get", "kind"], "line"], paint: { "line-color": "#0369a1", "line-width": 2, "line-opacity": 0.6, "line-dasharray": [2, 1.5] } });
  map.addLayer({ id: `${source}-day`, type: "circle", source, filter: ["==", ["get", "kind"], "day"], paint: { "circle-color": "#0369a1", "circle-radius": 3.5, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1 } });
  map.addLayer({
    id: `${source}-visit`,
    type: "circle",
    source,
    filter: ["==", ["get", "kind"], "visit"],
    paint: {
      // Blue still to do (amber was lost among the colour map's roads), green done, red missed.
      "circle-color": ["match", ["get", "state"], "done", "#16a34a", "missed", "#dc2626", "#2563eb"],
      "circle-radius": 7,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
    },
  });
  map.addLayer({
    id: `${source}-visit-name`,
    type: "symbol",
    source,
    minzoom: 12,
    filter: ["==", ["get", "kind"], "visit"],
    layout: { "text-field": ["get", "name"], "text-size": 10, "text-font": ["Noto Sans Regular"], "text-offset": [0, 0.9], "text-anchor": "top" },
    paint: { "text-color": "#334155", "text-halo-color": "#ffffff", "text-halo-width": 1.3 },
  });
  map.addLayer({
    id: `${source}-now`,
    type: "circle",
    source,
    filter: ["==", ["get", "kind"], "now"],
    paint: { "circle-color": ["case", ["get", "live"], "#0284c7", "#64748b"], "circle-radius": 7, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: `${source}-name`,
    type: "symbol",
    source,
    filter: ["==", ["get", "kind"], "now"],
    layout: { "text-field": ["get", "name"], "text-size": 11, "text-font": ["Noto Sans Bold"], "text-offset": [0, 1.2], "text-anchor": "top" },
    paint: { "text-color": "#0c4a6e", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
  });
}

/** Puts the people on the map's people layers. */
export function showPeople(map: MapLibre, people: PersonPlaces[], source = "people", visits: VisitSpot[] = []): void {
  (map.getSource(source) as GeoJSONSource | undefined)?.setData(asData(peopleShapes(people, visits)));
}

/** A map of the people today, fitted to where they are (the whole country when nobody shared a place). */
export function PeopleMap({
  people,
  visits = [],
  className = "h-[45vh] min-h-[320px]",
}: {
  people: PersonPlaces[];
  /** The day's visits at their customers' pins (the Home's People today, 30 Nov). */
  visits?: VisitSpot[];
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const ready = useRef(false);
  const latest = useRef(people);
  latest.current = people;
  const latestVisits = useRef(visits);
  latestVisits.current = visits;
  const fit = (map: MapLibre) => {
    const points = peopleShapes(latest.current, latestVisits.current).features.filter((one) => one.properties.kind !== "line").map((one) => (one.geometry as { coordinates: [number, number] }).coordinates);
    if (!points.length) return map.fitBounds(PHILIPPINES as LngLatBoundsLike, { padding: 20, duration: 0 });
    const box: LngLatBoundsLike = [
      [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
      [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
    ];
    map.fitBounds(box, { padding: 60, maxZoom: 14, duration: 500 });
  };
  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const map = drawMap({ container: holder.current, style: BASEMAP, bounds: PHILIPPINES as LngLatBoundsLike, fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true } });
    if (!map) return;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      addPeopleLayers(map);
      showPeople(map, latest.current, "people", latestVisits.current);
      fit(map);
      ready.current = true;
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      ready.current = false;
    };
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    showPeople(map, people, "people", visits);
    fit(map);
  }, [people, visits]);
  return <div ref={holder} className={`w-full overflow-hidden rounded-xl ${className}`} aria-label="Map of the people today" />;
}
