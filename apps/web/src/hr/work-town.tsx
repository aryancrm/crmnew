// A person's work town on their HR record, picked from the CRM's town list (with its province):
// their local holidays follow it (docs/HR-PLAN.md step 4).

import { MapPin } from "lucide-react";
import { useMemo, useState } from "react";
import { type Town, useTowns } from "../mr/towns";
import { ComboPick, type PickRow, PickNote } from "../combo-pick";

export type WorkTown = { town: string; province: string } | null;

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function WorkTownPicker({
  value,
  onChange,
}: {
  value: WorkTown;
  onChange: (next: WorkTown) => void;
}) {
  const towns = useTowns();
  const [typed, setTyped] = useState("");
  const find = plain(typed);
  const found = useMemo(() => {
    if (find.length < 2) return [];
    const starts: Town[] = [];
    const within: Town[] = [];
    for (const town of towns.data ?? []) {
      const name = plain(town[0]);
      if (name.startsWith(find)) starts.push(town);
      else if (name.includes(find) || plain(town[1]).startsWith(find)) within.push(town);
    }
    starts.sort((a, b) => b[2] - a[2]);
    return [...starts, ...within].slice(0, 8);
  }, [find, towns.data]);
  const rows: PickRow[] = found.map((town) => ({ key: `${town[0]}|${town[1]}`, label: `${town[0]}, ${town[1]}`, title: town[0], sub: town[1] }));
  return (
    <ComboPick
      many={false}
      rows={rows}
      query={typed}
      onQuery={setTyped}
      picked={value ? [{ key: `${value.town}|${value.province}`, label: `${value.town}, ${value.province}` }] : []}
      onToggle={(row) => {
        const [town = "", province = ""] = row.key.split("|");
        onChange(value && value.town === town && value.province === province ? null : { town, province });
      }}
      label="Search the work town"
      placeholder={value ? "Change the work town" : "Search a town or city"}
      tagIcon={<MapPin size={13} className="shrink-0" />}
      footer={
        towns.isError ? (
          <PickNote>The list of towns didn't load.</PickNote>
        ) : find.length >= 2 && towns.isSuccess && found.length === 0 ? (
          <PickNote>No town by that name.</PickNote>
        ) : find.length > 0 && find.length < 2 ? (
          <PickNote>Type two letters to search.</PickNote>
        ) : null
      }
    />
  );
}
