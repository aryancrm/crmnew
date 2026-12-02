// Every barangay of the Philippines, for picking a place instead of typing it (Aryan, 30 Nov 2026:
// "people type the places themselves; use these places everywhere"; PLACES-PLAN.md phase B).
//
// From the PSA's barangay borders (faeldon/philippines-json-maps, one file per city or
// municipality): public/maps/geo/barangays/<town code>.json for the screens (each barangay's code and
// name, Manila's with its district: "Barangay 1 · Tondo I/II"), and apps/api/src/places/barangays.json
// for the server to check a picked barangay is in its town.
//
// Run: node apps/web/scripts/build-barangays.mjs ~/Projects/crm/philippines-json-maps-1.1.1

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const maps = process.argv[2];
if (!maps) throw new Error("Give the philippines-json-maps folder.");
const SOURCE = join(maps, "latest/geojson/municities/medres");
const OUT = join(here, "../public/maps/geo/barangays");
const SERVER = join(here, "../../api/src/places/barangays.json");
const index = JSON.parse(readFileSync(join(here, "../public/maps/geo/index.json"), "utf8"));
const towns = new Set(index.places.filter((one) => one.level === "city" || one.level === "municipality").map((one) => one.code));

mkdirSync(OUT, { recursive: true });
const server = {};
let count = 0;
const missing = [];
for (const file of readdirSync(SOURCE).filter((name) => name.startsWith("bgysubmuns-municity-"))) {
  const town = /municity-(\d+)\./.exec(file)?.[1]?.padStart(10, "0");
  if (!town || !towns.has(town)) {
    missing.push(file);
    continue;
  }
  const features = JSON.parse(readFileSync(join(SOURCE, file), "utf8")).features;
  const districts = new Map(
    features.filter((one) => one.properties.geo_level === "SubMun").map((one) => [String(one.properties.adm4_psgc).padStart(10, "0"), one.properties.adm4_en]),
  );
  const rows = features
    .filter((one) => one.properties.geo_level === "Bgy")
    .map((one) => {
      const code = String(one.properties.adm4_psgc).padStart(10, "0");
      const district = districts.get(`${code.slice(0, 7)}000`);
      return { code, name: one.properties.adm4_en, ...(district ? { district } : {}) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  writeFileSync(join(OUT, `${town}.json`), `${JSON.stringify(rows)}\n`);
  for (const one of rows) server[one.code] = [town, one.district ? `${one.name} · ${one.district}` : one.name];
  count += rows.length;
}
if (missing.length) throw new Error(`Files with no town on the map: ${missing.join(", ")}`);
writeFileSync(SERVER, `${JSON.stringify(server)}\n`);
console.log(`${count} barangays in ${towns.size} towns → ${OUT} and ${SERVER}`);
