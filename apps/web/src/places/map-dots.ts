// The Territory Map's pins (Aryan, 1 Dec: "press Hospitals and the hospitals come up in their own
// colour; then the doctors, then the patients … by a dot I mean a pin: a stick below, a lollipop head
// on top; with an animation; hover or press one and its things open in the side panel").
//
// Three kinds, each its own colour, so one tells them apart at a glance: hospitals rose (the head
// filled when it is our customer, white with a rose ring when not yet), doctors violet, patients
// teal. When a kind is turned on (or the area changes) its pins grow in from the area's middle
// outwards, each a little after the one before, with a small bounce. The picked pin is drawn larger
// with a dark ring. Each pin's picture is drawn once, the first time the map asks for it.

import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";

export type DotKind = "hospital" | "doctor" | "patient";

export const DOT_COLOUR: Record<DotKind, string> = { hospital: "#e11d48", doctor: "#7c3aed", patient: "#0d9488" };

/** One pin: `key` names it on the map ("h:123" a registry hospital, "c:45" a customer). */
export type Dot = {
  key: string;
  kind: DotKind;
  name: string;
  at: [number, number];
  /** A hospital that is our customer (filled head). */
  ours?: boolean;
  /** A registry hospital's level (1 to 3): a little bigger the higher. */
  level?: number;
  /** A colour of its own in place of its kind's (a hospital coloured by who sold it before). */
  fill?: string;
  /** What the hover says under its name. */
  sub?: string;
};

type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: unknown };
const asData = (features: Feature[]) => ({ type: "FeatureCollection", features }) as unknown as Parameters<GeoJSONSource["setData"]>[0];

const LAYER: Record<DotKind, string> = { hospital: "dot-hospital", doctor: "dot-doctor", patient: "dot-patient" };
export const DOT_LAYERS = [LAYER.hospital, LAYER.doctor, LAYER.patient];

/** A pin's picture: "pin|<head colour>|<ring colour>|<big>". */
const pinId = (head: string, ring: string, big: boolean) => `pin|${head}|${ring}|${big ? 1 : 0}`;

/** Draws a lollipop pin: a dark stick, a round head with a ring and a soft shadow under it. */
function drawPin(head: string, ring: string, big: boolean): { width: number; height: number; data: Uint8ClampedArray } {
  const ratio = 2;
  const r = big ? 11 : 8;
  const stick = big ? 16 : 12;
  const width = (r * 2 + 6) * ratio;
  const height = (r * 2 + stick + 6) * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
  pen.scale(ratio, ratio);
  const cx = r + 3;
  const cy = r + 3;
  // The shadow on the ground, the stick, then the head on top.
  pen.fillStyle = "rgba(15,23,42,0.25)";
  pen.beginPath();
  pen.ellipse(cx, r * 2 + stick + 3, 3.2, 1.3, 0, 0, Math.PI * 2);
  pen.fill();
  pen.strokeStyle = "#334155";
  pen.lineWidth = big ? 2.4 : 2;
  pen.lineCap = "round";
  pen.beginPath();
  pen.moveTo(cx, cy + r - 1);
  pen.lineTo(cx, r * 2 + stick + 2);
  pen.stroke();
  pen.fillStyle = head;
  pen.strokeStyle = ring;
  pen.lineWidth = big ? 3.4 : 2.6;
  pen.beginPath();
  pen.arc(cx, cy, r, 0, Math.PI * 2);
  pen.fill();
  pen.stroke();
  // A small shine on the head.
  pen.fillStyle = "rgba(255,255,255,0.45)";
  pen.beginPath();
  pen.arc(cx - r * 0.35, cy - r * 0.35, r * 0.28, 0, Math.PI * 2);
  pen.fill();
  return { width, height, data: pen.getImageData(0, 0, width, height).data };
}

/** How far a pin has grown (0 to 1) at the animation's moment `p`: each starts at its delay `d`. */
const grown = (p: number): unknown => ["min", 1, ["max", 0, ["/", ["-", p, ["get", "d"]], 0.4]]];
/** The grown share with a small bounce past full size before it settles. */
const bounce = (p: number): unknown => ["+", grown(p), ["*", 0.35, ["sin", ["*", ["pi"], grown(p)]]]];

function size(kind: DotKind, p: number): unknown {
  const base = kind === "hospital" ? ["+", 0.8, ["*", 0.1, ["coalesce", ["get", "level"], 1]]] : kind === "doctor" ? 0.88 : 0.78;
  return ["interpolate", ["linear"], ["zoom"], 5, ["*", ["*", base, 0.65], bounce(p)], 10, ["*", base, bounce(p)], 14, ["*", ["*", base, 1.25], bounce(p)]];
}

/** Adds the three kinds' sources and layers to the map (once): patients under doctors under hospitals. */
export function addDotLayers(map: MapLibre): void {
  if (map.getSource("dots-hospital")) return;
  // A pin's picture is drawn the first time the map asks for it.
  map.on("styleimagemissing", (event: { id: string }) => {
    const [kind, head, ring, big] = event.id.split("|");
    if (kind !== "pin" || !head || !ring || map.hasImage(event.id)) return;
    map.addImage(event.id, drawPin(head, ring, big === "1"), { pixelRatio: 2 });
  });
  for (const kind of ["patient", "doctor", "hospital"] as const) {
    map.addSource(`dots-${kind}`, { type: "geojson", data: asData([]) });
    map.addLayer({
      id: LAYER[kind],
      type: "symbol",
      source: `dots-${kind}`,
      layout: {
        "icon-image": ["get", "icon"],
        "icon-anchor": "bottom",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": size(kind, 1.5) as never,
        // The picked one, and ours, drawn over the others.
        "symbol-sort-key": ["+", ["case", ["get", "picked"], 100, 0], ["case", ["get", "ours"], 10, 0], ["get", "y"]] as never,
      },
      paint: { "icon-opacity": grown(1.5) as never },
    });
    map.addLayer({
      id: `${LAYER[kind]}-name`,
      type: "symbol",
      source: `dots-${kind}`,
      minzoom: kind === "hospital" ? 11 : 12,
      layout: {
        "text-field": ["get", "name"],
        "text-size": 10.5,
        "text-font": ["Noto Sans Regular"],
        "text-max-width": 10,
        "text-anchor": "top",
        "text-offset": [0, 0.3],
      },
      paint: { "text-color": kind === "hospital" ? "#881337" : kind === "doctor" ? "#5b21b6" : "#115e59", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
    });
  }
}

const running = new Map<DotKind, number>();

/** Puts one kind's pins on the map; grows them in from `centre` outwards when `animate`. */
export function showDots(map: MapLibre, kind: DotKind, dots: Dot[], centre: [number, number] | null, animate: boolean, picked: string | null): void {
  const source = map.getSource(`dots-${kind}`) as GeoJSONSource | undefined;
  if (!source) return;
  const far = centre ? Math.max(0.0001, ...dots.map((one) => Math.hypot(one.at[0] - centre[0], one.at[1] - centre[1]))) : 1;
  source.setData(
    asData(
      dots.map((one) => {
        const isPicked = one.key === picked;
        const head = one.fill ?? (kind === "hospital" ? (one.ours ? DOT_COLOUR.hospital : "#ffffff") : DOT_COLOUR[kind]);
        const ring = isPicked ? "#0f172a" : kind === "hospital" ? DOT_COLOUR.hospital : "#ffffff";
        return {
          type: "Feature",
          properties: {
            key: one.key,
            kind: one.kind,
            name: one.name,
            sub: one.sub ?? "",
            ours: Boolean(one.ours),
            picked: isPicked,
            level: one.level ?? 1,
            icon: pinId(head, ring, isPicked),
            // The lower on the map, the more in front (pins stand on the ground).
            y: -one.at[1],
            // When it starts growing: the near ones first, the far ones last (a ripple outwards).
            d: centre && animate ? (Math.hypot(one.at[0] - centre[0], one.at[1] - centre[1]) / far) * 0.9 : 0,
          },
          geometry: { type: "Point", coordinates: one.at },
        };
      }),
    ),
  );
  const stop = running.get(kind);
  if (stop) cancelAnimationFrame(stop);
  const layer = LAYER[kind];
  if (!animate || !dots.length) {
    if (!stop) setMoment(map, kind, layer, 1.5);
    else setMoment(map, kind, layer, 1.5);
    running.delete(kind);
    return;
  }
  const started = performance.now();
  const step = () => {
    const p = Math.min(1.5, ((performance.now() - started) / 1200) * 1.5);
    setMoment(map, kind, layer, p);
    if (p < 1.5) running.set(kind, requestAnimationFrame(step));
    else running.delete(kind);
  };
  setMoment(map, kind, layer, 0);
  running.set(kind, requestAnimationFrame(step));
}

function setMoment(map: MapLibre, kind: DotKind, layer: string, p: number): void {
  if (!map.getLayer(layer)) return;
  map.setLayoutProperty(layer, "icon-size", size(kind, p) as never);
  map.setPaintProperty(layer, "icon-opacity", grown(p) as never);
}
