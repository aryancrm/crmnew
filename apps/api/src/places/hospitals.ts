// Every hospital in the Philippines (Aryan, 30 Nov 2026; PLACES-PLAN.md phase 3): the Department of
// Health's National Health Facility Registry is the base list, each hospital known by its registry
// code, at its city or municipality. Built by scripts/build-hospitals.mjs from the registry's export;
// the same file here and on the live server. Our own hospitals (the field app's, Zoho's) are joined
// to it later, one by one, by a person: never by their names.

import { readFileSync } from "node:fs";
import type { HospitalList } from "../types";

let loaded: HospitalList | null = null;

/** The registry's hospitals and a map point for each town and province that has one. */
export function hospitalList(): HospitalList {
  loaded ??= JSON.parse(readFileSync(new URL("./hospitals-nhfr.json", import.meta.url), "utf8")) as HospitalList;
  return loaded;
}

/** One hospital by its registry code. */
export function hospitalByCode(code: string) {
  return hospitalList().hospitals.find((one) => one.code === code) ?? null;
}
