// The one place picker (Aryan, 30 Nov 2026: "people type the places themselves; use these places
// everywhere"; PLACES-PLAN.md phase B). A city or town is found by what is typed ("tarlac", "sta
// rosa", "qc"), picked from the PSA's list, then one of its barangays. What was typed before stays
// shown beside it; when it reads as one town by the CRM's one reading rule, the picker offers that
// town and a person confirms it with one press. Nothing is picked by itself.

import type { PlaceFound } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { MapPin, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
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
  const [open, setOpen] = useState(false);
  const words = useTownWords(value.town);
  const search = useQuery({
    queryKey: ["places", "search", typed.trim().toLowerCase()],
    queryFn: () => api<{ rows: PlaceFound[] }>(`/api/places/search?q=${encodeURIComponent(typed.trim())}`),
    enabled: !value.town && typed.trim().length >= 2,
    staleTime: 60_000,
  });
  const reading = useQuery({
    queryKey: ["places", "read", typedBefore ?? ""],
    queryFn: () => api<{ place: PlaceFound | null }>(`/api/places/read?text=${encodeURIComponent(typedBefore ?? "")}`),
    enabled: !value.town && Boolean(typedBefore?.trim()),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const barangays = useQuery({
    queryKey: ["geo", "barangays", value.town],
    queryFn: () => fetchJson<Barangay[]>(`/maps/geo/barangays/${value.town}.json`),
    enabled: Boolean(value.town),
    staleTime: Number.POSITIVE_INFINITY,
  });
  useEffect(() => {
    if (value.town) setTyped("");
  }, [value.town]);
  const pick = (one: PlaceFound) => {
    onChange({ town: one.code, barangay: null });
    setOpen(false);
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={label} error={townError}>
        {(field) =>
          value.town ? (
            <div className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[13px]">
              <MapPin className="size-3.5 shrink-0 text-sky-700" aria-hidden="true" />
              <span id={field.id} className="min-w-0 flex-1 truncate font-semibold text-slate-900">
                {words ?? "…"}
              </span>
              <button
                type="button"
                aria-label="Change the city or town"
                onClick={() => onChange({ town: null, barangay: null })}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <input
                {...field}
                className={INPUT}
                value={typed}
                // The browser's own saved addresses must not cover our list (12 Dec, the developer:
                // Brave showed "Lasam, Cagayan" over it): a search box that is our own list, named so
                // no browser or password keeper reads it as an address field.
                type="search"
                name="place-search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open && typed.trim().length >= 2}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                data-1p-ignore="true"
                data-lpignore="true"
                data-form-type="other"
                placeholder="Type the city or town, then pick it"
                onChange={(event) => {
                  setTyped(event.target.value);
                  setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => window.setTimeout(() => setOpen(false), 150)}
              />
              {open && typed.trim().length >= 2 && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                  {(search.data?.rows ?? []).length === 0 ? (
                    <li className="px-3 py-2 text-[12.5px] text-slate-500">{search.isLoading ? "Looking…" : "No city or town by that name."}</li>
                  ) : (
                    search.data?.rows.map((one) => (
                      <li key={one.code}>
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => pick(one)}
                          className="flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] hover:bg-slate-50"
                        >
                          <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          <span className="min-w-0">
                            <b className="font-semibold text-slate-900">{one.name}</b>
                            <span className="block truncate text-[11.5px] text-slate-500">{one.within}</span>
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
              {typedBefore?.trim() && (
                <p className="mt-1 text-[11.5px] text-slate-500">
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
            </div>
          )
        }
      </Field>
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
