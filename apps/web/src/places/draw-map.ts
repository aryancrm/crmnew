// Every map of the CRM starts here. A computer whose browser has no 3D graphics (an old office PC,
// or graphics turned off) can't draw one: only the map's own box says so, and the page with its
// figures and lists stays. It used to take the whole page down, the CEO's Home too (found 25 Dec
// 2026, the whole check).

import maplibregl, { type Map as MapLibre, type MapOptions } from "maplibre-gl";

export function drawMap(options: MapOptions & { container: HTMLElement }): MapLibre | null {
  try {
    return new maplibregl.Map(options);
  } catch (error) {
    console.warn("This browser can't draw the map", error);
    const note = document.createElement("p");
    note.className = "grid h-full place-items-center p-6 text-center text-sm text-muted-foreground";
    note.textContent = "This browser can't draw the map. The rest of the page works. To see the map, turn on graphics acceleration in the browser's settings, or open it on another device.";
    options.container.replaceChildren(note);
    return null;
  }
}
