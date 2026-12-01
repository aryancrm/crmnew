// The Philippines map's places (Aryan, 30 Nov 2026: "the map is the base of the whole business").
// Reads faeldon/philippines-json-maps (PSGC 3Q 2026, WGS84 longitude/latitude; MIT; boundaries by
// NAMRIA and PSA via OCHA COD-AB, CC BY 3.0 IGO) and writes the CRM's own files, light enough for a
// phone, under public/maps/geo/:
//   regions.json                 the 18 regions
//   provinces/<region code>.json  a region's provinces (Metro Manila's 4 districts stand there)
//   towns/<province code>.json    a province's cities and municipalities
//   index.json                   every region, province, city and municipality: code, name, level,
//                                parents, its box (to fly to) and its counts, for the search and lists
// Codes are the PSA's 10-digit PSGC. Coordinates are rounded to 4 decimals (about 11 m).
//
//   node apps/web/scripts/build-ph-geo.mjs <path to philippines-json-maps-1.1.1>
// The country's regions at low resolution (seen whole), a region's provinces and a province's towns
// at medium (seen close up, their borders sharp).

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
const res = "lowres";
const close = "medres";
if (!source) throw new Error("Say where philippines-json-maps is.");
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "public", "maps", "geo");
const psgc = JSON.parse(readFileSync(join(here, "..", "..", "api", "src", "places", "psgc-2026q3.json"), "utf8"));
const levelOf = new Map(psgc.places.map((one) => [one.code, one.level]));

const code10 = (n) => String(n).padStart(10, "0");
const round = (value) => (Array.isArray(value[0]) ? value.map(round) : value.map((x) => Math.round(x * 1e4) / 1e4));
const read = (path) => JSON.parse(readFileSync(join(source, "latest", "geojson", path), "utf8"));
const simplification = "0.001";
const closeSimplification = "0.01";

/** A geometry's box: [west, south, east, north]. */
function boxOf(geometry) {
  let [w, s, e, n] = [180, 90, -180, -90];
  const walk = (value) => {
    if (typeof value[0] === "number") {
      w = Math.min(w, value[0]);
      e = Math.max(e, value[0]);
      s = Math.min(s, value[1]);
      n = Math.max(n, value[1]);
    } else for (const part of value) walk(part);
  };
  walk(geometry.coordinates);
  return [w, s, e, n].map((x) => Math.round(x * 1e4) / 1e4);
}

/** Where a place's one name goes: the middle of its biggest piece of land (an island region's names
 *  once, not on every island), by the shoelace centroid of that piece's outer ring. */
function labelOf(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  let bestArea = -1;
  for (const polygon of polygons) {
    const ring = polygon[0];
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x0, y0] = ring[j];
      const [x1, y1] = ring[i];
      const f = x0 * y1 - x1 * y0;
      area += f;
      cx += (x0 + x1) * f;
      cy += (y0 + y1) * f;
    }
    if (Math.abs(area) > bestArea && area !== 0) {
      bestArea = Math.abs(area);
      best = [Math.round((cx / (3 * area)) * 1e4) / 1e4, Math.round((cy / (3 * area)) * 1e4) / 1e4];
    }
  }
  return best ?? [0, 0];
}

// Luzon, the Visayas, Mindanao, by the region's first two digits.
const GROUP = {
  "01": "Luzon", "02": "Luzon", "03": "Luzon", "04": "Luzon", "05": "Luzon", "13": "Luzon", "14": "Luzon", "17": "Luzon",
  "06": "Visayas", "07": "Visayas", "08": "Visayas", "18": "Visayas",
  "09": "Mindanao", "10": "Mindanao", "11": "Mindanao", "12": "Mindanao", "16": "Mindanao", "19": "Mindanao",
};
/** The province's name as people say it: Metro Manila's districts by their cities' common name. */
const provinceName = (name) =>
  name
    .replace(/^NCR, City of Manila, First District \(Not a Province\)$/, "Manila (NCR First District)")
    .replace(/^NCR, (\w+) District \(Not a Province\)$/, "NCR $1 District")
    .replace(/ \(Not a Province\)$/, "");

const index = [];
mkdirSync(join(out, "provinces"), { recursive: true });
mkdirSync(join(out, "towns"), { recursive: true });

const country = read(`country/${res}/country.${simplification}.json`);
const regions = [];
for (const feature of country.features) {
  const code = code10(feature.properties.adm1_psgc);
  const region = { code, name: feature.properties.adm1_en, group: GROUP[code.slice(0, 2)], box: boxOf(feature.geometry), provinces: 0, towns: 0, cities: 0 };
  const provinces = read(`regions/${close}/provdists-region-${feature.properties.adm1_psgc}.${closeSimplification}.json`);
  const provinceFeatures = [];
  for (const one of provinces.features) {
    const pcode = code10(one.properties.adm2_psgc);
    const province = { code: pcode, name: provinceName(one.properties.adm2_en), region: code, box: boxOf(one.geometry), towns: 0, cities: 0 };
    const towns = read(`provdists/${close}/municities-provdist-${one.properties.adm2_psgc}.${closeSimplification}.json`);
    const townFeatures = towns.features.map((t) => {
      const tcode = code10(t.properties.adm3_psgc);
      const level = levelOf.get(tcode) ?? (/^City of |City$/.test(t.properties.adm3_en) ? "city" : "municipality");
      const town = { code: tcode, name: t.properties.adm3_en, level, province: pcode, region: code, box: boxOf(t.geometry) };
      index.push({ ...town, level });
      province.towns += 1;
      if (level === "city") province.cities += 1;
      return { type: "Feature", id: Number(tcode), properties: { code: tcode, name: town.name, level, at: labelOf(t.geometry) }, geometry: { ...t.geometry, coordinates: round(t.geometry.coordinates) } };
    });
    writeFileSync(join(out, "towns", `${pcode}.json`), JSON.stringify({ type: "FeatureCollection", features: townFeatures }));
    region.provinces += 1;
    region.towns += province.towns;
    region.cities += province.cities;
    index.push({ ...province, level: "province" });
    provinceFeatures.push({ type: "Feature", id: Number(pcode), properties: { code: pcode, name: province.name, towns: province.towns, cities: province.cities, at: labelOf(one.geometry) }, geometry: { ...one.geometry, coordinates: round(one.geometry.coordinates) } });
  }
  writeFileSync(join(out, "provinces", `${code}.json`), JSON.stringify({ type: "FeatureCollection", features: provinceFeatures }));
  index.push({ ...region, level: "region" });
  regions.push({ type: "Feature", id: Number(code), properties: { code, name: region.name, group: region.group, provinces: region.provinces, towns: region.towns, cities: region.cities, at: labelOf(feature.geometry) }, geometry: { ...feature.geometry, coordinates: round(feature.geometry.coordinates) } });
}
writeFileSync(join(out, "regions.json"), JSON.stringify({ type: "FeatureCollection", features: regions }));
writeFileSync(
  join(out, "index.json"),
  JSON.stringify({
    about: `The Philippines by PSGC 3Q 2026 (regions ${res}, provinces and towns ${close}): ${regions.length} regions, ${index.filter((one) => one.level === "province").length} provinces and NCR districts, ${index.filter((one) => one.level === "city").length} cities, ${index.filter((one) => one.level === "municipality").length} municipalities. Built by apps/web/scripts/build-ph-geo.mjs.`,
    credit: "Boundaries: NAMRIA and PSA, via OCHA COD-AB (CC BY 3.0 IGO); PSGC 3Q 2026 by faeldon/philippines-json-maps (MIT). Simplified.",
    places: index,
  }),
);
console.log(`regions ${regions.length}, provinces ${index.filter((one) => one.level === "province").length}, cities ${index.filter((one) => one.level === "city").length}, municipalities ${index.filter((one) => one.level === "municipality").length}`);
