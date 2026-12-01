// Each place's map point for the server (Aryan, 30 Nov: doctors and patients on the map): every
// region's, province's and city's or town's middle ("at", as the map draws its names), from the map's
// own files in public/maps/geo, by PSGC code, rounded to 4 decimals. The server places a doctor in
// his town and counts patients per town and province with it.
//
// Run after build-ph-geo.mjs: node apps/web/scripts/build-points.mjs

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const GEO = join(here, "../public/maps/geo");
const OUT = join(here, "../../api/src/places/place-points.json");
const points = {};
const take = (file) => {
  for (const feature of JSON.parse(readFileSync(file, "utf8")).features) {
    const at = feature.properties.at;
    if (feature.properties.code && Array.isArray(at)) points[feature.properties.code] = at.map((n) => Math.round(n * 10000) / 10000);
  }
};
take(join(GEO, "regions.json"));
for (const name of readdirSync(join(GEO, "provinces"))) take(join(GEO, "provinces", name));
for (const name of readdirSync(join(GEO, "towns"))) take(join(GEO, "towns", name));
writeFileSync(OUT, `${JSON.stringify(points)}\n`);
console.log(`${Object.keys(points).length} places → ${OUT}`);
