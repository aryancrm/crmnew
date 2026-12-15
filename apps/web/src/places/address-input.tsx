// The one address box (15 Dec, "kapag address usapan, isahan na lang"): wherever the app asks an
// address, it is asked the same way, with our place library: the house, building and street typed,
// then the city or town found and picked (PlacePicker), then its barangay from the list. What is
// kept is the address in words ("12 Rizal St., Brgy. San Roque, City of Tarlac, Tarlac"), so every
// place that stored an address as words still does: nothing changes on the server.
//
// An address already saved shows as it is, with "Change": it is never rewritten unless someone
// changes it.

import { MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { INPUT } from "../ui";
import { type PickedPlace, PlacePicker, useBarangays, useTownWords } from "./place-picker";

/** The address in words: the street part, the barangay, the town and its province. */
export function addressWords(street: string, barangay: string | null, town: string | null): string {
  return [street.trim(), barangay ? `Brgy. ${barangay}` : "", town ? town.replace(" · ", ", ") : ""].filter(Boolean).join(", ");
}

export function AddressInput({
  value,
  onChange,
  label = "Address",
  error,
  streetHint = "House no., building, street",
}: {
  /** The address in words, as stored. */
  value: string;
  onChange: (address: string) => void;
  label?: string;
  error?: string | null;
  streetHint?: string;
}) {
  const id = useId();
  // A saved address shows as it is until "Change"; an empty one is asked at once.
  const [editing, setEditing] = useState(!value.trim());
  const [street, setStreet] = useState("");
  const [place, setPlace] = useState<PickedPlace>({ town: null, barangay: null });
  const townWords = useTownWords(place.town);
  const barangays = useBarangays(place.town);
  const barangayName = barangays.data?.find((one) => one.code === place.barangay)?.name ?? null;
  const saved = useRef(value);

  // While asking, what is typed and picked is the address (in words) the form keeps.
  useEffect(() => {
    if (!editing) return;
    if (!street.trim() && !place.town) return;
    const words = addressWords(street, barangayName, place.town ? (townWords ?? null) : null);
    if (words !== value) onChange(words);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, street, place.town, barangayName, townWords]);

  // An address put in from outside (the customer's, on picking them): shown as saved.
  useEffect(() => {
    if (editing && value && value !== addressWords(street, barangayName, place.town ? (townWords ?? null) : null)) {
      saved.current = value;
      setEditing(false);
    }
    if (!editing) saved.current = value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const onlyTown = editing && place.town !== null && !street.trim();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <span id={id} className="text-xs font-semibold text-slate-600">
          {label}
        </span>
      )}
      {!editing ? (
        <div className="flex min-h-10 items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]" aria-labelledby={id}>
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-sky-700" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-slate-900">{value || "No address yet"}</span>
          <button
            type="button"
            className="shrink-0 font-semibold text-sky-700 hover:underline"
            onClick={() => {
              saved.current = value;
              setStreet("");
              setPlace({ town: null, barangay: null });
              setEditing(true);
            }}
          >
            Change
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3" role="group" aria-labelledby={id}>
          <input
            className={INPUT}
            value={street}
            onChange={(event) => setStreet(event.target.value)}
            placeholder={streetHint}
            aria-label={`${label}: ${streetHint}`}
            autoComplete="off"
          />
          <PlacePicker value={place} onChange={setPlace} />
          {onlyTown && <span className="text-[12px] text-amber-800">Add the house no. and street, so the courier finds them.</span>}
          {value && (
            <p className="text-[12px] text-slate-500">
              <b className="font-semibold text-slate-700">Kept as:</b> {value}
            </p>
          )}
          {saved.current && saved.current !== value && (
            <button
              type="button"
              className="self-start text-[12px] font-semibold text-sky-700 hover:underline"
              onClick={() => {
                onChange(saved.current);
                setEditing(false);
              }}
            >
              Keep the address before
            </button>
          )}
        </div>
      )}
      {error && <span className="text-[13px] text-bad">{error}</span>}
    </div>
  );
}
