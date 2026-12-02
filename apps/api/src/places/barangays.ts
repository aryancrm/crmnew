// Every barangay of the Philippines by its PSGC code, with its town (Aryan, 30 Nov 2026,
// PLACES-PLAN.md phase B: places picked, never typed). Built by apps/web/scripts/build-barangays.mjs
// from the PSA's barangay borders; Manila's with its district ("Barangay 1 · Tondo I/II").

import { readFileSync } from "node:fs";

let loaded: Record<string, [string, string]> | null = null;

/** One barangay: its town's code and its name; undefined when the code is no barangay. */
export function barangayByCode(code: string | null | undefined): { code: string; town: string; name: string } | undefined {
  if (!code) return undefined;
  loaded ??= JSON.parse(readFileSync(new URL("./barangays.json", import.meta.url), "utf8")) as Record<string, [string, string]>;
  const found = loaded[code];
  return found ? { code, town: found[0], name: found[1] } : undefined;
}
