// The one place picker (Aryan, 30 Nov 2026: "people type the places themselves; use these places
// everywhere"; PLACES-PLAN.md phase B). A city or town is found by what is typed ("tarlac", "sta
// rosa", "qc"), picked from the PSA's list, then one of its barangays. What was typed before stays
// shown beside it; when it reads as one town by the CRM's one reading rule, the picker offers that
// town and a person confirms it with one press. Nothing is picked by itself.

import type { PlaceFound } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { ComboPick, type PickRow, PickNote } from "../combo-pick";
import { Field, INPUT } from "../ui";

export type PickedPlace = { town: string | null; barangay: string | null };
type Barangay = { code: string; name: string; district?: string };
type IndexPlace = { code: string; name: string; level: string; province?: string; region?: string };

const fetchJson = async <T,>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Couldn't read ${path}`);
  return (await response.json()) as T;
};

/** A town's words as the picker shows it: "City of Tarlac · Tarlac". */
export function useTownWords(code: string | null): string | null {
  const index = useQuery({
    queryKey: ["geo", "index"],
    queryFn: () => fetchJson<{ places: IndexPlace[] }>("/maps/geo/index.json"),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: Boolean(code),
  });
  if (!code) return null;
  const places = index.data?.places ?? [];
  const town = places.find((one) => one.code === code);
  if (!town) return null;
  // Metro Manila's cities by "Metro Manila", not their district's long name.
  if (town.region === "1300000000") return `${town.name} · Metro Manila`;
  const province = places.find((one) => one.code === town.province);
  return province && province.code !== town.code ? `${town.name} · ${province.name}` : town.name;
}

/** A town's barangays (one small file a town, kept once read). */
export function useBarangays(town: string | null) {
  return useQuery({
    queryKey: ["geo", "barangays", town],
    queryFn: () => fetchJson<Barangay[]>(`/maps/geo/barangays/${town}.json`),
    enabled: Boolean(town),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function PlacePicker({
  value,
  onChange,
  typedBefore,
  townError,
  barangayError,
  label = "City or town",
}: {
  value: PickedPlace;
  onChange: (next: PickedPlace) => void;
  /** The town typed before places were picked, shown until one is picked. */
  typedBefore?: string | null;
  townError?: string;
  barangayError?: string;
  label?: string;
}) {
  const [typed, setTyped] = useState("");
  const words = useTownWords(value.town);
  const search = useQuery({
    queryKey: ["places", "search", typed.trim().toLowerCase()],
    queryFn: () => api<{ rows: PlaceFound[] }>(`/api/places/search?q=${encodeURIComponent(typed.trim())}`),
    enabled: typed.trim().length >= 2,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const reading = useQuery({
    queryKey: ["places", "read", typedBefore ?? ""],
    queryFn: () => api<{ place: PlaceFound | null }>(`/api/places/read?text=${encodeURIComponent(typedBefore ?? "")}`),
    enabled: !value.town && Boolean(typedBefore?.trim()),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const barangays = useBarangays(value.town);
  const found = typed.trim().length >= 2 ? (search.data?.rows ?? []) : [];
  const rows: PickRow[] = found.map((one) => ({ key: one.code, label: `${one.name}, ${one.within}`, title: one.name, sub: one.within }));
  const pick = (one: PlaceFound) => onChange({ town: one.code, barangay: null });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-xs font-semibold text-slate-600">{label}</span>
        <ComboPick
          many={false}
          rows={rows}
          query={typed}
          onQuery={setTyped}
          picked={value.town ? [{ key: value.town, label: words ?? "…" }] : []}
          onToggle={(row) => (row.key === value.town ? onChange({ town: null, barangay: null }) : onChange({ town: row.key, barangay: null }))}
          label={label}
          placeholder={value.town ? "Change the city or town" : "Type the city or town, then pick it"}
          tagIcon={<MapPin className="size-3.5 shrink-0" aria-hidden="true" />}
          footer={
            typed.trim().length >= 2 && found.length === 0 ? (
              <PickNote>{search.isFetching ? "Looking…" : "No city or town by that name."}</PickNote>
            ) : typed.trim().length > 0 && typed.trim().length < 2 ? (
              <PickNote>Type two letters to search.</PickNote>
            ) : null
          }
        />
        {!value.town && typedBefore?.trim() && (
          <p className="text-[11.5px] text-slate-500">
            Typed before: “{typedBefore}”
            {reading.data?.place && (
              <>
                {" "}
                · is it <b className="font-semibold text-slate-700">{reading.data.place.name}</b>, {reading.data.place.within}?{" "}
                <button type="button" onClick={() => reading.data?.place && pick(reading.data.place)} className="font-semibold text-sky-700 hover:underline">
                  Yes, this one
                </button>
              </>
            )}
          </p>
        )}
        {townError && <span className="text-[13px] text-bad">{townError}</span>}
      </div>
      <Field label="Barangay" error={barangayError}>
        {(field) => (
          <select
            {...field}
            className={INPUT}
            disabled={!value.town || !barangays.data}
            value={value.barangay ?? ""}
            onChange={(event) => onChange({ town: value.town, barangay: event.target.value || null })}
          >
            <option value="">{!value.town ? "Pick the city or town first" : barangays.isLoading ? "Loading…" : "Not known"}</option>
            {(barangays.data ?? []).map((one) => (
              <option key={one.code} value={one.code}>
                {one.name}
                {one.district ? ` · ${one.district}` : ""}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}
