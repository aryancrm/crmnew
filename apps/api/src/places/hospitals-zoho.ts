// Each registry hospital's sales in Zoho before this CRM (Aryan, 30 Nov 2026: "from old Zoho match
// the hospitals to the new ones; mark which were under Javed, which MedRep's"). Built once from
// Zoho's invoices (the 16 Nov backup) and the CRM's own map of each Zoho seller to its seat, person
// and business (28 Nov); a hospital matched only by its exact name (old names too) when one registry
// hospital has that name or Zoho's town is the registry's. History only: nothing is fed from Zoho.

import { readFileSync } from "node:fs";
import type { HospitalBefore } from "../types";

let loaded: { hospitals: Record<string, HospitalBefore> } | null = null;

/** Who sold to a registry hospital in Zoho, and how much; null when it never bought there. */
export function hospitalBefore(code: string): HospitalBefore | null {
  loaded ??= JSON.parse(readFileSync(new URL("./hospitals-zoho.json", import.meta.url), "utf8")) as { hospitals: Record<string, HospitalBefore> };
  return loaded.hospitals[code] ?? null;
}

/** Each hospital that bought in Zoho, with the business that sold the most to it. */
export function hospitalsBefore(): { code: string; business: string | null }[] {
  hospitalBefore("");
  return Object.entries(loaded?.hospitals ?? {}).map(([code, one]) => ({ code, business: one.sellers[0]?.business ?? null }));
}
