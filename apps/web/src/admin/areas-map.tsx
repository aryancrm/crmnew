// The map of the Company chart's areas (docs/PLAN.md 54): every province in the colour of whoever
// holds it, towns given on their own over it, what is being picked in dark. A press picks at the
// level chosen (a region, a province, a town); the page beside it decides what the pick does.

import "maplibre-gl/dist/maplibre-gl.css";
import { useQueries, useQuery } from "@tanstack/react-query";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { drawMap } from "../places/draw-map";
import { useEffect, useMemo, useRef, useState } from "react";
import { asData, BASEMAP, type Box, type Collection, EMPTY, type Feature, fetchJson, PHILIPPINES, type Place, placeWord } from "../places/geo";

export type PickLevel = "region" | "province" | "town";
export type Paint = { fill: string; op: number };
const PICKED = "#0f172a";
const rank = (place: Place) => (place.level === "region" ? 0 : place.level === "province" ? 1 : 2);
const RANK: Record<PickLevel, number> = { region: 0, province: 1, town: 2 };
const isTown = (place: Place | undefined) => Boolean(place && rank(place) === 2);
const meets = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const forever = Number.POSITIVE_INFINITY;

export function AreasMap({
  places,
  level,
  paintOf,
  given,
  picked,
  tip,
  onPress,
  go,
}: {
  places: Map<string, Place>;
  level: PickLevel;
  paintOf: (code: string) => Paint;
  /** The cities and towns given on their own: drawn over their province at every level. */
  given: string[];
  picked: string[];
  /** Whose a place is, in words, for the mouse. */
  tip: (code: string) => string;
  onPress: (place: Place) => void;
  /** A place to bring into view; a new `n` asks again. */
  go: { box: Box; n: number } | null;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<{ zoom: number; box: Box } | null>(null);
  const [hover, setHover] = useState<{ name: string; tip: string; x: number; y: number } | null>(null);

  const regionCodes = useMemo(() => [...places.values()].filter((one) => one.level === "region").map((one) => one.code), [places]);
  const regions = useQuery({ queryKey: ["geo", "regions"], queryFn: () => fetchJson<Collection>("/maps/geo/regions.json"), staleTime: forever });
  const provinceFiles = useQueries({
    queries: regionCodes.map((code) => ({ queryKey: ["geo", "provinces", code], queryFn: () => fetchJson<Collection>(`/maps/geo/provinces/${code}.json`), staleTime: forever })),
  });
  // A province's towns are read when they are needed: picking towns up close, or one is given or picked.
  const close = useMemo(
    () => (view && level === "town" && view.zoom >= 7.4 ? [...places.values()].filter((one) => one.level === "province" && meets(one.box, view.box)).map((one) => one.code).slice(0, 12) : []),
    [view, level, places],
  );
  const single = [...given, ...picked].filter((code) => isTown(places.get(code)));
  const townFilesOf = [...new Set([...close, ...single.map((code) => places.get(code)?.province as string)])].filter(Boolean).sort();
  const townFiles = useQueries({
    queries: townFilesOf.map((code) => ({ queryKey: ["geo", "towns", code], queryFn: () => fetchJson<Collection>(`/maps/geo/towns/${code}.json`), staleTime: forever })),
  });
  const provinces = provinceFiles.flatMap((file) => file.data?.features ?? []);
  const towns = townFiles.flatMap((file) => file.data?.features ?? []);
  const loaded = `${provinces.length}:${towns.length}:${regions.dataUpdatedAt}`;

  const now = useRef({ places, level, tip, onPress, close });
  now.current = { places, level, tip, onPress, close };

  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const map = drawMap({
      container: holder.current,
      style: BASEMAP,
      bounds: PHILIPPINES as LngLatBoundsLike,
      fitBoundsOptions: { padding: 16 },
      minZoom: 4,
      maxZoom: 14,
      attributionControl: { compact: true },
    });
    if (!map) return;
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      for (const layer of map.getStyle().layers ?? [])
        if (layer.type === "symbol" && (layer as { "source-layer"?: string })["source-layer"] === "place") map.setLayerZoomRange(layer.id, 9, 24);
      for (const id of ["provinces", "towns", "regions", "picked"]) map.addSource(id, { type: "geojson", data: asData(EMPTY), promoteId: "code" });
      map.addSource("names", { type: "geojson", data: asData(EMPTY) });
      const op = ["get", "op"] as unknown as maplibregl.ExpressionSpecification;
      for (const id of ["provinces", "towns"]) {
        map.addLayer({ id: `${id}-fill`, type: "fill", source: id, paint: { "fill-color": ["get", "fill"], "fill-opacity": op } });
        map.addLayer({ id: `${id}-line`, type: "line", source: id, paint: { "line-color": "#ffffff", "line-width": id === "towns" ? 0.8 : 1.2 } });
      }
      map.addLayer({ id: "regions-line", type: "line", source: "regions", paint: { "line-color": "#334155", "line-width": 1.2 } });
      map.addLayer({ id: "picked-fill", type: "fill", source: "picked", paint: { "fill-color": PICKED, "fill-opacity": 0.62 } });
      map.addLayer({ id: "picked-line", type: "line", source: "picked", paint: { "line-color": PICKED, "line-width": 2.5 } });
      map.addLayer({
        id: "names",
        type: "symbol",
        source: "names",
        layout: { "text-field": ["get", "name"], "text-size": 11.5, "text-font": ["Noto Sans Bold"], "text-max-width": 8, "text-variable-anchor": ["center", "top", "bottom"], "text-radial-offset": 0.3 },
        paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      const seen = () => {
        const bounds = map.getBounds();
        setView({ zoom: map.getZoom(), box: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()] });
      };
      map.on("moveend", seen);
      seen();
      /** The place under the mouse or finger, at the level being picked; the province when its towns aren't drawn yet. */
      const at = (point: maplibregl.Point): Place | null => {
        const { places: all, level: want } = now.current;
        const hit = map.queryRenderedFeatures(point, { layers: ["towns-fill", "provinces-fill"] })[0];
        let place = all.get(String(hit?.properties?.code ?? "")) ?? null;
        while (place && rank(place) > RANK[want]) place = all.get((rank(place) === 2 ? place.province : place.region) ?? "") ?? null;
        return place;
      };
      map.on("mousemove", (event) => {
        const place = at(event.point);
        map.getCanvas().style.cursor = place ? "pointer" : "";
        setHover(place ? { name: placeWord(place), tip: now.current.tip(place.code), x: event.point.x, y: event.point.y } : null);
      });
      map.on("mouseout", () => setHover(null));
      map.on("click", (event) => {
        const place = at(event.point);
        if (!place) return;
        // Its towns aren't drawn from this far: go into the province first.
        if (now.current.level === "town" && rank(place) < 2) map.fitBounds(place.box as LngLatBoundsLike, { padding: 24, duration: 500, minZoom: 7.6 });
        else now.current.onPress(place);
      });
      setReady(true);
    });
    const watch = new ResizeObserver(() => map.resize());
    watch.observe(holder.current);
    return () => {
      watch.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready && go) mapRef.current?.fitBounds(go.box as LngLatBoundsLike, { padding: 40, duration: 600, maxZoom: 10 });
  }, [ready, go]);

  // Each time who holds what, what is picked, or what is in view changes: drawn again.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const put = (id: string, features: Feature[]) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(asData({ type: "FeatureCollection", features }));
    const code = (feature: Feature) => feature.properties.code as string;
    const painted = (feature: Feature): Feature => ({ ...feature, properties: { ...feature.properties, ...paintOf(code(feature)) } });
    const near = new Set(close);
    const alone = new Set(given);
    const shownTowns = towns.filter((one) => near.has(places.get(code(one))?.province ?? "") || alone.has(code(one)));
    put("regions", regions.data?.features ?? []);
    put("provinces", provinces.map((one) => (near.has(code(one)) ? { ...one, properties: { ...one.properties, fill: "#ffffff", op: 0 } } : painted(one))));
    put("towns", shownTowns.map(painted));
    const chosen = new Set(picked);
    put("picked", [...(regions.data?.features ?? []), ...provinces, ...towns].filter((one) => chosen.has(code(one))));
    const zoom = view?.zoom ?? 5;
    const named = zoom < 6.2 && level !== "town" ? (regions.data?.features ?? []) : [...provinces.filter((one) => !near.has(code(one))), ...shownTowns.filter((one) => near.has(places.get(code(one))?.province ?? ""))];
    put(
      "names",
      named.flatMap((one) => {
        const place = places.get(code(one));
        return place ? [{ type: "Feature" as const, properties: { name: placeWord(place) }, geometry: { type: "Point", coordinates: one.properties.at } }] : [];
      }),
    );
  }, [ready, loaded, places, paintOf, given.join(), picked.join(), close.join(), level, (view?.zoom ?? 5) < 6.2]);

  return (
    <div className="relative size-full overflow-hidden rounded-xl">
      <div ref={holder} className="!absolute inset-0" role="application" aria-label="Map of the Philippines: press a place to pick it" />
      {hover && (
        <div className="pointer-events-none absolute z-10 max-w-64 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs text-white shadow" style={{ left: hover.x + 12, top: hover.y + 12 }}>
          <b className="block font-semibold">{hover.name}</b>
          <span className="text-white/75">{hover.tip}</span>
        </div>
      )}
      {(regions.isError || provinceFiles.some((one) => one.isError)) && <p className="absolute inset-x-0 top-0 bg-rose-50 px-3 py-2 text-sm text-rose-800">The map's places didn't load. Reload the page.</p>}
    </div>
  );
}
