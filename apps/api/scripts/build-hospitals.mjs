// Every hospital in the Philippines, from the Department of Health's National Health Facility
// Registry (Aryan, 30 Nov 2026, PLACES-PLAN.md phase 3: "the ministry's list is the base").
//
// Input: the registry's Facility List with Health Facility Type = Hospital, exported as CSV from
// nhfr.doh.gov.ph (the site opens only from the Philippines). Output: src/places/hospitals-nhfr.json,
// one row per hospital, known by its registry code (never by its name), with its level, beds, owner,
// and its town as our map's PSGC code; plus a map point for each town and province with hospitals
// (the middle of its biggest piece of land, from the map's own files). The registry has no exact
// spot for a hospital, so each hospital stands at the middle of its barangay (the PSA's barangay
// borders, faeldon/philippines-json-maps); hospitals sharing a barangay stand in a small ring around
// it, so each can be pressed (`spot: "barangay"`; an exact spot set by a person comes later).
//
// Run: node apps/api/scripts/build-hospitals.mjs <the registry's csv> <philippines-json-maps folder>

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const GEO = join(here, "../../web/public/maps/geo");
const OUT = join(here, "../src/places/hospitals-nhfr.json");
const source = process.argv[2];
const maps = process.argv[3];
if (!source || !maps) throw new Error("Give the registry's CSV file and the philippines-json-maps folder.");

/** A CSV with quoted fields (quotes doubled inside), as the registry writes it. */
function parseCsv(text) {
  const out = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const ch = text[at];
    if (quoted) {
      if (ch === '"' && text[at + 1] === '"') {
        field += '"';
        at++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[at + 1] === "\n") at++;
      row.push(field);
      if (row.some((one) => one !== "")) out.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    out.push(row);
  }
  const [head, ...rest] = out;
  return rest.map((one) => Object.fromEntries(head.map((name, at) => [name.replace(/^﻿/, ""), (one[at] ?? "").trim()])));
}

const index = JSON.parse(readFileSync(join(GEO, "index.json"), "utf8"));
const places = new Map(index.places.map((one) => [one.code, one]));

/** The registry's town code as our map's: Manila's districts (Sampaloc, Tondo…) are the City of
 *  Manila; Sulu's towns kept their BARMM codes in the registry, the map has Sulu back in Region IX. */
function townOf(code) {
  if (places.has(code)) return code;
  if (code.startsWith("13806")) return "1380600000";
  if (code.startsWith("19066")) {
    const moved = `09${code.slice(2)}`;
    if (places.has(moved)) return moved;
  }
  return null;
}

/** The middle of a shape's biggest piece of land (its outer ring's centroid), as [lon, lat]. */
function middleOf(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  for (const polygon of polygons) {
    const ring = polygon[0];
    let area = 0;
    let x = 0;
    let y = 0;
    for (let at = 0; at < ring.length - 1; at++) {
      const [x0, y0] = ring[at];
      const [x1, y1] = ring[at + 1];
      const cross = x0 * y1 - x1 * y0;
      area += cross;
      x += (x0 + x1) * cross;
      y += (y0 + y1) * cross;
    }
    if (area === 0) continue;
    const point = [x / (3 * area), y / (3 * area)];
    if (!best || Math.abs(area) > best.area) best = { area: Math.abs(area), point };
  }
  return best ? best.point : null;
}
/** Each barangay's middle, by its PSGC code (the PSA's borders, one file per town). */
const barangays = new Map();
const BGY = join(maps, "latest/geojson/municities/medres");
for (const file of readdirSync(BGY).filter((name) => name.startsWith("bgysubmuns-municity-"))) {
  for (const feature of JSON.parse(readFileSync(join(BGY, file), "utf8")).features) {
    const middle = middleOf(feature.geometry);
    if (middle) barangays.set(String(feature.properties.adm4_psgc).padStart(10, "0"), middle);
  }
}
const barangayOf = (code) => (barangays.has(code) ? code : code.startsWith("19066") && barangays.has(`09${code.slice(2)}`) ? `09${code.slice(2)}` : null);

const blank = (text) => (!text || /^(n\/?a|none|-|0)$/i.test(text) ? null : text);
const rows = parseCsv(readFileSync(source, "utf8"));
const problems = [];
const hospitals = rows.map((one) => {
  const town = townOf(one["City/Municipality PSGC"]);
  if (!town) problems.push(`${one["Health Facility Code Short"]} ${one["Facility Name"]}: no town for ${one["City/Municipality PSGC"]}`);
  if (one["Health Facility Type"] !== "Hospital") problems.push(`${one["Facility Name"]}: not a hospital (${one["Health Facility Type"]})`);
  const level = /^Level ([123])$/.exec(one["Service Capability"]);
  const beds = Number.parseInt(one["Bed Capacity"], 10);
  const [month, day, year] = one["License Validity Date"].split("/");
  return {
    code: one["Health Facility Code Short"],
    name: one["Facility Name"],
    old: [one["Old Health Facility Name 1"], one["Old Health Facility Name 2"], one["Old Health Facility Name 3"]].filter(Boolean),
    level: level ? Number(level[1]) : null,
    beds: Number.isFinite(beds) && beds > 0 ? beds : null,
    owner: one["Ownership Major Classification"] === "Government" ? "Government" : "Private",
    ownerKind: blank(one["Ownership Sub-Classification for Government facilities"]) ?? blank(one["Ownership Sub-Classification for private facilities"]),
    town,
    barangay: blank(one["Barangay Name"]),
    barangayCode: barangayOf(one["Barangay PSGC"]),
    street: [blank(one["Street Name and #"]), blank(one["Building name and #"])].filter(Boolean).join(", ") || null,
    phone: blank(one["Landline Number"]),
    licensed: /With License/.test(one["Licensing Status"]),
    licenceTo: year ? `${year}-${month}-${day}` : null,
  };
});
const codes = new Set(hospitals.map((one) => one.code));
if (codes.size !== hospitals.length) problems.push("The registry codes aren't all different.");
const noBarangay = hospitals.filter((one) => !one.barangayCode);
if (noBarangay.length) problems.push(...noBarangay.map((one) => `${one.code} ${one.name}: no barangay border`));
if (problems.length) throw new Error(`The registry's file didn't read cleanly:\n${problems.join("\n")}`);

// A point for each town and province with hospitals: its `at`, from the map's own files.
const points = {};
const wantTowns = new Set(hospitals.map((one) => one.town));
const wantProvinces = new Set([...wantTowns].map((code) => places.get(code).province));
for (const province of wantProvinces) {
  const towns = JSON.parse(readFileSync(join(GEO, "towns", `${province}.json`), "utf8"));
  for (const feature of towns.features) if (wantTowns.has(feature.properties.code)) points[feature.properties.code] = feature.properties.at;
}
for (const region of new Set([...wantProvinces].map((code) => places.get(code).region))) {
  const provinces = JSON.parse(readFileSync(join(GEO, "provinces", `${region}.json`), "utf8"));
  for (const feature of provinces.features) if (wantProvinces.has(feature.properties.code)) points[feature.properties.code] = feature.properties.at;
}
const missing = [...wantTowns, ...wantProvinces].filter((code) => !points[code]);
if (missing.length) throw new Error(`No map point for ${missing.join(", ")}`);

// Each hospital at its barangay's middle; several in one barangay in a ring about 120 m wide.
const round = (n) => Math.round(n * 100000) / 100000;
const sharing = new Map();
for (const one of hospitals) sharing.set(one.barangayCode, [...(sharing.get(one.barangayCode) ?? []), one]);
for (const group of sharing.values()) {
  const [lon, lat] = barangays.get(group[0].barangayCode);
  group.sort((a, b) => a.code.localeCompare(b.code));
  group.forEach((one, at) => {
    const angle = (2 * Math.PI * at) / group.length;
    const reach = group.length > 1 ? 0.0011 : 0;
    one.at = [round(lon + reach * Math.cos(angle)), round(lat + reach * Math.sin(angle))];
    one.spot = "barangay";
  });
}
for (const one of hospitals) delete one.barangayCode;

hospitals.sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
writeFileSync(
  OUT,
  `${JSON.stringify({
    about: "Every hospital in the Philippines, as the Department of Health's National Health Facility Registry lists it, each at the middle of its barangay.",
    credit: "Hospitals: Department of Health, National Health Facility Registry (nhfr.doh.gov.ph), read 30 Nov 2026; barangays: PSA via faeldon/philippines-json-maps.",
    read: "2026-11-30",
    hospitals,
    points,
  })}\n`,
);
console.log(`${hospitals.length} hospitals in ${wantTowns.size} towns and ${wantProvinces.size} provinces → ${OUT}`);
