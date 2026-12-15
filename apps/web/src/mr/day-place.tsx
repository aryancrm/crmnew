// Where one works on a day (15 Dec, one form for both): the kind of day as one dropdown, the town or
// towns in the search box, and who works with them in the same box. Start working (today) and the Tour
// plan's day (ahead) both ask it with this form.

import type { WorkType } from "@2mg/api/mr";
import { WORK_HINTS, WORK_TYPES, WORK_WORDS } from "@2mg/api/mr";
import { type ReactNode, useState } from "react";
import { ComboPick } from "../combo-pick";
import { FIELD, Label } from "./parts";
import { TownPicker } from "./towns";

export type DayPlace = { workType: WorkType | null; note: string; cities: string[]; withWhom: number[] };

/** Whether the answers are enough to save: a town unless travelling; what it is when "something else". */
export function dayPlaceReady(place: DayPlace, askNote: boolean): boolean {
  if (!place.workType) return false;
  if (place.workType !== "transit" && place.cities.length === 0) return false;
  return !(askNote && place.workType === "other" && place.note.trim() === "");
}

export function DayPlaceFields({
  value,
  onChange,
  towns,
  partners,
  askNote = false,
  errors = {},
}: {
  value: DayPlace;
  onChange: (next: DayPlace) => void;
  /** Towns to offer first (the tour plan's, the customers'). */
  towns: string[];
  /** Who may work with them; empty hides the question. */
  partners: { id: number; name: string; hq?: string | null }[];
  askNote?: boolean;
  errors?: { workType?: string | null; workNote?: string | null; cities?: string | null };
}) {
  const [findWho, setFindWho] = useState("");
  const set = (part: Partial<DayPlace>) => onChange({ ...value, ...part });
  const needsTown = value.workType !== null && value.workType !== "transit";
  const nameOf = (one: { name: string; hq?: string | null }) => (one.hq ? `${one.hq} · ${one.name}` : one.name);
  const typed = findWho.trim().toLowerCase();
  const whoRows = partners
    .filter((one) => !typed || nameOf(one).toLowerCase().includes(typed))
    .slice(0, 30)
    .map((one) => ({ key: String(one.id), label: one.name, title: one.name, sub: one.hq ?? undefined }));
  return (
    <div className="flex flex-col gap-4">
      <Label text="Where do you work?" error={errors.workType ?? undefined}>
        <select className={FIELD} value={value.workType ?? ""} onChange={(event) => set({ workType: (event.target.value || null) as WorkType | null })}>
          <option value="">Pick one</option>
          {WORK_TYPES.map((one) => (
            <option key={one} value={one}>
              {WORK_HINTS[one]} ({WORK_WORDS[one]})
            </option>
          ))}
        </select>
      </Label>
      {askNote && value.workType === "other" && (
        <Label text="What is it?" error={errors.workNote ?? undefined}>
          <input className={FIELD} value={value.note} onChange={(event) => set({ note: event.target.value })} placeholder="Office meeting, product training…" />
        </Label>
      )}
      {needsTown && (
        <Part text="Which town or city?" error={errors.cities}>
          <TownPicker value={value.cities} onChange={(cities) => set({ cities })} suggested={towns} />
        </Part>
      )}
      {value.workType !== null && partners.length > 0 && (
        <Part text="Working with (skip if alone)">
          <ComboPick
            rows={whoRows}
            query={findWho}
            onQuery={setFindWho}
            picked={value.withWhom.map((id) => ({ key: String(id), label: partners.find((one) => one.id === id)?.name ?? "Someone" }))}
            onToggle={(row) => {
              const id = Number(row.key);
              set({ withWhom: value.withWhom.includes(id) ? value.withWhom.filter((one) => one !== id) : [...value.withWhom, id] });
            }}
            label="Search who works with you"
            placeholder="Search a name"
          />
        </Part>
      )}
    </div>
  );
}

/** A question over a search box (not a <label>: the box has its own buttons, tags with x). */
function Part({ text, error, children }: { text: string; error?: string | null; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">{text}</span>
      {children}
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </div>
  );
}
