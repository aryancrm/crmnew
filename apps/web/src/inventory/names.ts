// A medicine's name with its strength, said once (29 Nov, the walk: "AnnaGet 1mg 1mg", "AzaGet 200
// 200mg", "zinacef 500mg 500mg": some names already carry the strength). The same rule as the API's
// medicineLabel (apps/api/src/inventory/rules.ts); the data stays as Inventory typed it.

/** "AmloGet" + "5 mg" → "AmloGet 5 mg"; "AnnaGet 1mg" + "1mg" → "AnnaGet 1mg"; "AzaGet 200" +
 *  "200mg" → "AzaGet 200mg"; "AnnaGet 1mg tablet" + "1mg" → "AnnaGet 1mg tablet" (the full check,
 *  29 Nov: the strength as its own words anywhere in the name; never part of another number). */
export function medicineLabel(name: string, strength: string | null | undefined): string {
  const named = name.trim();
  const strong = (strength ?? "").trim();
  if (!strong) return named;
  const flat = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  if (flat(named).endsWith(flat(strong))) return named;
  const target = flat(strong);
  const words = named.toLowerCase().split(/\s+/);
  for (let first = 0; first < words.length; first++) {
    let run = "";
    for (let next = first; next < words.length && run.length < target.length; next++) run += words[next];
    if (run === target) return named;
  }
  const lead = /^\d+(?:[.,]\d+)?/.exec(strong)?.[0];
  if (lead && (named === lead || named.endsWith(` ${lead}`))) return `${named.slice(0, named.length - lead.length).trimEnd()} ${strong}`.trim();
  return `${named} ${strong}`;
}
