// An HQ's name in a word (Aryan, 27-28 Nov, PLAN 257 and 264), on its own so every screen's code can
// name an HQ the same way: the territory's last part that isn't the person's own name.

import { deskNameOf, mapNameOf, NO_PLACES } from "../places/area-names";

export const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/** An HQ with no territory of its own: the on-site sellers'. */
export const ON_SITE = "ON SITE";

/** The HQ in a word: the territory's last part that isn't the person's own name ("RX | NCL" → NCL;
 *  "B2C | Rachelle Upao" → ON SITE; "B2C | ON SITE | 2", a second on-site HQ → ON SITE). */
export function hqOf(area: string | null, person: string | null): string {
  // In map mode (the HQ switch, 30 Nov): the places the seat holds on the Territory Map; an on-site
  // seat (no towns: the Online desk) stays ON SITE.
  const mapped = area ? mapNameOf(area) : undefined;
  if (mapped !== undefined && !(mapped === NO_PLACES && hqOfName(area, person) === ON_SITE)) return mapped;
  // An office seat's place is its desk ("Desk b2b5"), never the name of whoever sat there (7 Dec).
  return (area ? deskNameOf(area) : undefined) ?? hqOfName(area, person);
}

/** The HQ in a word by its name alone (HQ mode): what an order placed before the Territory Map named
 *  its HQ ("SL NORTH"), read back to today's name (orders/detail.ts). */
export function hqOfName(area: string | null, person: string | null): string {
  const own = person ? plain(person) : null;
  const parts = (area ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && plain(part) !== own);
  if (parts.some((part) => plain(part) === "on site")) return ON_SITE;
  return parts.length > 1 ? (parts[parts.length - 1] as string) : ON_SITE;
}
