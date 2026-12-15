// The road from the rep to a stop (15 Dec 2026, "like Google Maps"): asked by the phone itself from
// an open road router (OSRM, OpenStreetMap's roads), so our server does no work for it. When the
// router can't be reached, the caller draws a straight line instead and still shows the place.

/** The open router. Its public server is for light use; ours can take its place later (one line). */
export const ROAD_ROUTER = "https://router.project-osrm.org/route/v1/driving";

export type Road = { line: [number, number][]; km: number; minutes: number; straight: boolean };

const kmBetween = ([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]) => {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
};

const cache = new Map<string, Road>();

/** The road from one place to another; a straight line (with a city-traffic guess) when no road comes back. */
export async function roadBetween(from: [number, number], to: [number, number], signal?: AbortSignal): Promise<Road> {
  const key = `${from.map((n) => n.toFixed(4)).join(",")};${to.map((n) => n.toFixed(4)).join(",")}`;
  const kept = cache.get(key);
  if (kept) return kept;
  try {
    const answer = await fetch(`${ROAD_ROUTER}/${from.join(",")};${to.join(",")}?overview=full&geometries=geojson`, { signal });
    if (!answer.ok) throw new Error(String(answer.status));
    const body = (await answer.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const best = body.routes?.[0];
    if (!best) throw new Error("no road");
    const road: Road = { line: best.geometry.coordinates, km: best.distance / 1000, minutes: Math.max(1, Math.round(best.duration / 60)), straight: false };
    cache.set(key, road);
    return road;
  } catch (error) {
    if (signal?.aborted) throw error;
    const km = kmBetween(from, to) * 1.3;
    return { line: [from, to], km, minutes: Math.max(1, Math.round((km / 20) * 60)), straight: true };
  }
}

/** "12 min · 4.2 km". */
export const roadWords = (road: Road) =>
  `${road.minutes < 60 ? `${road.minutes} min` : `${Math.floor(road.minutes / 60)} h ${road.minutes % 60} min`} · ${road.km < 1 ? `${Math.round(road.km * 1000)} m` : `${road.km.toFixed(1)} km`}`;
