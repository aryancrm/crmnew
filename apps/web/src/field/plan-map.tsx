// The Tour plan's map (15 Dec): a day's stops as numbered pins on the street map, and the pin picker
// ("like Lalamove"): the map moves under a fixed pin in the middle, and "Use this place" keeps where
// the pin stands as the customer's place. Places are "lat,lng" strings, as everywhere in the field.

import type { VisitCard } from "@2mg/api/mr";
import { useQueryClient } from "@tanstack/react-query";
import { LocateFixed, MapPin } from "lucide-react";
import maplibregl, { type LngLatBoundsLike, type Map as MapLibre } from "maplibre-gl";
import { drawMap } from "../places/draw-map";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Button, Dialog, Problem, useAction } from "../ui";
import { lngLat } from "./people-map";

const BASEMAP = "https://tiles.openfreemap.org/styles/liberty";
const PHILIPPINES: [number, number, number, number] = [116.9, 4.5, 126.7, 21.2];
const TICK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';

/** The day's stops, numbered in the plan's order; the one picked in the list is the big one. */
export function DayMap({ visits, focusId, onPick }: { visits: VisitCard[]; focusId: number | null; onPick: (id: number) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const ready = useRef(false);
  const latest = useRef({ visits, focusId, onPick });
  latest.current = { visits, focusId, onPick };
  const shownFor = useRef("");

  const draw = (map: MapLibre) => {
    const { visits: stops, focusId: focus } = latest.current;
    for (const one of markers.current) one.remove();
    markers.current = [];
    const points: [number, number][] = [];
    stops.forEach((visit, at) => {
      const where = lngLat(visit.client.pin);
      if (!where) return;
      points.push(where);
      const done = visit.status === "done";
      const skipped = visit.status === "skipped" || visit.status === "missed";
      const big = visit.id === focus;
      const el = document.createElement("button");
      el.type = "button";
      el.className = [
        "grid cursor-pointer place-items-center rounded-full font-semibold shadow-md transition-transform duration-150",
        big ? "size-9 border-2 border-white bg-sky-600 text-[14px] text-white ring-[6px] ring-sky-500/25" : "size-7 border-[2.5px] text-[12px]",
        !big && done ? "border-emerald-700 bg-emerald-700 text-white" : "",
        !big && skipped ? "border-slate-400 bg-white text-slate-400" : "",
        !big && !done && !skipped ? "border-slate-900 bg-white text-slate-900" : "",
      ].join(" ");
      if (done && !big) el.innerHTML = TICK;
      else el.textContent = String(at + 1);
      el.setAttribute("aria-label", `${at + 1}. ${visit.client.name}`);
      el.addEventListener("click", () => latest.current.onPick(visit.id));
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat(where).addTo(map));
    });
    const line = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: points } };
    const source = map.getSource("plan-route") as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(line);
    else {
      map.addSource("plan-route", { type: "geojson", data: line });
      map.addLayer({ id: "plan-route-halo", type: "line", source: "plan-route", paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 } });
      map.addLayer({ id: "plan-route", type: "line", source: "plan-route", paint: { "line-color": "#0d2230", "line-width": 3, "line-dasharray": [1.5, 1.2] } });
    }
    // The picked stop: fly to it. A new day (another set of stops): fit them all.
    const focusAt = lngLat(stops.find((one) => one.id === focus)?.client.pin);
    const key = stops.map((one) => `${one.id}:${one.client.pin ?? ""}`).join("|");
    if (focusAt && shownFor.current === key) {
      map.easeTo({ center: focusAt, zoom: Math.max(map.getZoom(), 14), duration: 450 });
      return;
    }
    shownFor.current = key;
    if (points.length > 0) {
      const box: LngLatBoundsLike = [
        [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
        [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
      ];
      map.fitBounds(box, { padding: 70, maxZoom: 15, duration: 450 });
    }
  };

  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const map = drawMap({ container: holder.current, style: BASEMAP, bounds: PHILIPPINES as LngLatBoundsLike, attributionControl: { compact: true } });
    if (!map) return;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 14 } }), "top-right");
    map.on("load", () => {
      ready.current = true;
      draw(map);
    });
    mapRef.current = map;
    // The box changes size (a phone turned, the page laid out again): fit the day's stops again.
    let resized = 0;
    const watch = new ResizeObserver(() => {
      window.clearTimeout(resized);
      resized = window.setTimeout(() => {
        map.resize();
        if (ready.current) {
          shownFor.current = "";
          draw(map);
        }
      }, 150);
    });
    watch.observe(holder.current);
    return () => {
      watch.disconnect();
      window.clearTimeout(resized);
      map.remove();
      mapRef.current = null;
      ready.current = false;
    };
  }, []);
  useEffect(() => {
    if (mapRef.current && ready.current) draw(mapRef.current);
  }, [visits, focusId]);
  return <div ref={holder} className="h-full w-full" aria-label="Map of the day's stops" />;
}

/** Pin a customer's place: move the map under the pin, then "Use this place". Starts on a place
 *  given (another stop of the day), else where the phone is, else Metro Manila. */
export function PinPicker({
  customerId,
  name,
  near,
  onClose,
}: {
  customerId: number;
  name: string;
  near: string | null;
  onClose: (pinned: boolean) => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [moving, setMoving] = useState(false);
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [finding, setFinding] = useState(false);

  const findMe = () => {
    if (!navigator.geolocation) return;
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (spot) => {
        setFinding(false);
        mapRef.current?.flyTo({ center: [spot.coords.longitude, spot.coords.latitude], zoom: 17, duration: 600 });
      },
      () => setFinding(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const start = lngLat(near);
    const map = drawMap({
      container: holder.current,
      style: BASEMAP,
      center: start ?? [121.03, 14.58],
      zoom: start ? 15 : 11,
      attributionControl: { compact: true },
    });
    if (!map) return;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("movestart", () => setMoving(true));
    map.on("moveend", () => {
      setMoving(false);
      const at = map.getCenter();
      setCenter([at.lng, at.lat]);
    });
    map.on("load", () => {
      const at = map.getCenter();
      setCenter([at.lng, at.lat]);
      if (!start) findMe();
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomedIn = (mapRef.current?.getZoom() ?? 0) >= 14;
  const save = () =>
    action.run(async () => {
      if (!center) return;
      await api(`/api/mr/clients/${customerId}/pin`, { body: { place: `${center[1].toFixed(6)},${center[0].toFixed(6)}` } });
      await queries.invalidateQueries({ queryKey: ["mr"] });
      onClose(true);
    });

  return (
    <Dialog title={`Pin ${name}`} sub="Move the map so the pin sits on their door." onClose={() => onClose(false)} busy={action.busy}>
      <div className="flex flex-col gap-3">
        <div className="relative h-[min(60vh,460px)] overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <div ref={holder} className="h-full w-full" aria-label="Map to place the pin" />
          {/* The pin stays in the middle; it lifts while the map moves, and drops when it stops. */}
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className={`-mt-10 flex flex-col items-center transition-transform duration-150 ${moving ? "-translate-y-2" : ""}`}>
              <MapPin size={40} className="fill-sky-600 text-white drop-shadow-md" strokeWidth={1.5} />
            </div>
            <span className={`absolute size-2 rounded-full bg-slate-900/40 transition-all duration-150 ${moving ? "scale-150 opacity-40" : ""}`} />
          </div>
          <button
            type="button"
            onClick={findMe}
            className="absolute bottom-3 left-3 flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-semibold text-slate-800 shadow-md ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <LocateFixed size={16} className={finding ? "animate-pulse text-sky-600" : ""} /> Where I am
          </button>
        </div>
        <p className="text-xs text-slate-500">
          {zoomedIn ? "Zoomed in close enough. Check the pin is on the building." : "Zoom in close to the building before you pin it."}
        </p>
        <Problem message={action.problem?.message} />
        <Button variant="primary" disabled={action.busy || !center || moving || !zoomedIn} onClick={save}>
          {action.busy ? "Saving…" : "Use this place"}
        </Button>
      </div>
    </Dialog>
  );
}
