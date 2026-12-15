// The day's town, picked not typed (Aryan, 23 Nov): every city and municipality of the Philippines
// with its province (public/places/ph-towns.json, from the PSGC), searched as one types two
// letters. The towns the MedRep's own customers are in, and the tour plan's, come first as one-tap
// pills. A place not on the list can still be kept as typed, so nobody is ever stuck.

import { townKey } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useMemo, useState } from "react";
import { ComboPick, type PickRow, PickNote } from "../combo-pick";

export type Town = [name: string, province: string, city: 0 | 1];

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function useTowns() {
  return useQuery({
    queryKey: ["ph-towns"],
    queryFn: async () => {
      const got = await fetch("/places/ph-towns.json");
      if (!got.ok) throw new Error("The list of towns didn't load.");
      return ((await got.json()) as { towns: Town[] }).towns;
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function TownPicker({
  value,
  onChange,
  suggested = [],
  many = true,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  /** Towns to offer first (the tour plan's, the customers'). */
  suggested?: string[];
  many?: boolean;
}) {
  const towns = useTowns();
  const [typed, setTyped] = useState("");
  // A name in several provinces (San Jose, San Fernando…) is kept with its province.
  const repeated = useMemo(() => {
    const seen = new Map<string, number>();
    for (const [name] of towns.data ?? []) seen.set(name, (seen.get(name) ?? 0) + 1);
    return seen;
  }, [towns.data]);
  const kept = (town: Town) => ((repeated.get(town[0]) ?? 0) > 1 ? `${town[0]}, ${town[1]}` : town[0]);
  const has = (name: string) => value.some((one) => townKey(one) === townKey(name) && (one.includes(",") ? one === name : true));
  const add = (name: string) => {
    setTyped("");
    if (has(name)) return;
    onChange(many ? [...value, name] : [name]);
  };
  const find = plain(typed);
  const found = useMemo(() => {
    if (find.length < 2) return [];
    const starts: Town[] = [];
    const within: Town[] = [];
    const inProvince: Town[] = [];
    for (const town of towns.data ?? []) {
      const name = plain(town[0]);
      if (name.startsWith(find)) starts.push(town);
      else if (name.includes(find)) within.push(town);
      else if (plain(town[1]).startsWith(find)) inProvince.push(town);
    }
    // Among towns of one name, the city first (San Fernando City before the five San Fernandos).
    starts.sort((a, b) => b[2] - a[2]);
    return [...starts, ...within, ...inProvince].slice(0, 8);
  }, [find, towns.data]);
  // Nothing typed: the towns to offer first (the plan's, the customers'); typed: the towns found.
  const offer = [...new Set(suggested)].filter((one) => !has(one)).slice(0, 10);
  const rows: PickRow[] =
    find.length >= 2
      ? found.map((town) => ({ key: kept(town), label: kept(town), title: town[0], sub: town[1] }))
      : offer.map((one) => ({ key: one, label: one, title: one, sub: "Suggested" }));
  const keepTyped = typed.trim();
  return (
    <ComboPick
      rows={rows}
      query={typed}
      onQuery={setTyped}
      picked={value.map((one) => ({ key: one, label: one }))}
      onToggle={(row) => (value.includes(row.key) ? onChange(value.filter((one) => one !== row.key)) : add(row.key))}
      many={many}
      label="Search a town or city"
      placeholder={value.length && many ? "Add another town" : "Search any town or city"}
      tagIcon={<MapPin size={13} className="shrink-0" />}
      footer={
        find.length >= 2 && (towns.isError || (towns.isSuccess && found.length === 0)) ? (
          <PickNote>
            <span>{towns.isError ? "The list didn't load." : "Not on the list."}</span>
            <button type="button" className="font-semibold text-sky-700" onClick={() => add(keepTyped)}>
              Keep "{keepTyped}" as typed
            </button>
          </PickNote>
        ) : find.length > 0 && find.length < 2 ? (
          <PickNote>Type two letters to search.</PickNote>
        ) : null
      }
    />
  );
}
