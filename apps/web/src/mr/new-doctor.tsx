// A new doctor, added right where a MedRep picks whom to visit (Aryan, 29 Nov: he typed a doctor who
// wasn't on his list and the visit could go no further; "new doctors are visited all the time").
// A short form: the name, the PRC licence number (every doctor is known by it; the CRM's customer
// form refuses a doctor without it, so it isn't left blank here either), the clinic or hospital,
// and the town. It is saved by the CRM's own Add customer (POST /api/customers: its checks, one
// doctor one entry; Management checks him as every new customer), so he is the MedRep's own
// customer at once, and the picker ticks him for the visit.

import type { CustomerList, CustomerMatch } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { api } from "../api";
import { Button, Problem, useAction } from "../ui";
import { FIELD, Label } from "./parts";
import { TownPicker } from "./towns";

/** The value, a moment after it stops changing (the check isn't asked at every letter). */
function useSettled<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Typed digits only (a PRC number typed in the picker's search): they go in the PRC field. */
export const looksLikePrc = (typed: string) => /\d{4}/.test(typed) && !/[a-z]/i.test(typed);

/** A part of the form whose control holds buttons (a list to pick from): a heading, not a label. */
function Part({ text, error, children }: { text: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">{text}</span>
      {children}
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </div>
  );
}

export function NewDoctorForm({
  typed,
  town: firstTown = "",
  towns = [],
  onAdded,
  onBack,
}: {
  /** What was typed in the picker's search: the name, or a PRC number. */
  typed: string;
  /** The town to start with (the one the picker is narrowed to, or the day's). */
  town?: string;
  /** Towns to offer first (the day's, the MedRep's customers'). */
  towns?: string[];
  /** Saved (or one already on file picked): the picker ticks them. */
  onAdded: (doctor: { id: number; name: string }) => void;
  onBack: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const prcTyped = looksLikePrc(typed.trim());
  const [name, setName] = useState(prcTyped ? "" : typed.trim());
  const [prc, setPrc] = useState(prcTyped ? typed.trim() : "");
  // Where they are seen: a hospital on file (picked: he works there) or a clinic as typed (his address).
  const [place, setPlace] = useState("");
  const [hospital, setHospital] = useState<{ id: number; name: string } | null>(null);
  const [town, setTown] = useState(firstTown);
  const settled = useSettled({ name: name.trim(), prc: prc.trim() });
  // Already on file? The CRM's own check, across every customer, by the name or the PRC number.
  const check = useQuery({
    queryKey: ["customers", "check", { name: settled.name, phone: "", kind: "doctor", licence: settled.prc }],
    queryFn: async () =>
      (
        await api<{ matches: CustomerMatch[] }>(
          `/api/customers/check?kind=doctor&name=${encodeURIComponent(settled.name)}&phone=&licence=${encodeURIComponent(settled.prc)}`,
        )
      ).matches,
    enabled: settled.name.length >= 3 || settled.prc.replace(/\D/g, "").length >= 4,
  });
  const matches = (check.data ?? []).filter((one) => one.kind === "doctor");
  const findHospital = place.trim();
  const hospitals = useQuery({
    queryKey: ["customers", "list", "hospital", findHospital, "works-at"],
    queryFn: () => api<CustomerList>(`/api/customers?kind=hospital&q=${encodeURIComponent(findHospital)}`),
    enabled: !hospital && findHospital.length >= 2,
  });
  const save = () =>
    void action.run(async () => {
      const made = await api<{ id: number }>("/api/customers", {
        body: {
          kind: "doctor",
          name: name.trim(),
          licenceNo: prc.trim(),
          city: town.trim() || null,
          worksAt: hospital?.id ?? null,
          address: hospital ? null : findHospital || null,
        },
      });
      await Promise.all([
        queries.invalidateQueries({ queryKey: ["customers"] }),
        queries.invalidateQueries({ queryKey: ["mr"] }),
        queries.invalidateQueries({ queryKey: ["rx"] }),
      ]);
      onAdded({ id: made.id, name: name.trim() });
    });
  return (
    <section aria-label="New doctor" className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
      <div>
        <h4 className="text-sm font-bold text-slate-900">New doctor</h4>
        <p className="text-xs leading-snug text-slate-600">
          Saved as your new customer and picked for this visit. Management checks the doctor, as every new customer.
        </p>
      </div>
      <Label text="Name *" error={action.at("name")}>
        <input className={FIELD} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Dr. Juan Santos" aria-label="The doctor's name" />
      </Label>
      <Label text="PRC licence no. *" error={action.at("licenceNo")}>
        <input
          className={`${FIELD} font-mono`}
          inputMode="numeric"
          value={prc}
          onChange={(event) => setPrc(event.target.value)}
          placeholder="e.g. 0123456"
          aria-label="PRC licence no."
        />
      </Label>
      <p className="-mt-2 text-[11.5px] leading-snug text-slate-500">
        On the doctor's prescription. Every doctor is known by it (no two doctors have the same number), so it can't be left blank.
      </p>
      {matches.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
          <div className="font-semibold">Already on file? Check before adding again.</div>
          {matches.map((match) => (
            <div key={match.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{match.name}</span>
              <span>
                {[match.city, match.medrep ? `looked after by ${match.medrep}` : null, match.why === "licence" ? "same PRC number" : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {match.mine && (
                <button type="button" onClick={() => onAdded({ id: match.id, name: match.name })} className="font-semibold text-sky-700 hover:underline">
                  Pick this one
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <Part text="Clinic or hospital" error={action.at("worksAt")}>
        {hospital ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <span className="font-medium text-slate-900">{hospital.name}</span>
            <button
              type="button"
              aria-label="Take the hospital off"
              onClick={() => setHospital(null)}
              className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <>
            <input
              className={FIELD}
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              placeholder="Type the hospital or the clinic"
              aria-label="Clinic or hospital"
            />
            {(hospitals.data?.rows ?? []).length > 0 && (
              <ul className="flex max-h-40 flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white">
                {(hospitals.data?.rows ?? []).slice(0, 6).map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setHospital({ id: row.id, name: row.name });
                        setPlace("");
                        if (!town && row.city) setTown(row.city);
                      }}
                      className="w-full px-3 py-2 text-left text-[13px] hover:bg-sky-50"
                    >
                      <span className="font-semibold text-slate-900">{row.name}</span>
                      {row.city && <span className="text-slate-500"> · {row.city}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <span className="text-[11.5px] leading-snug text-slate-500">Pick the hospital if it is listed; a clinic is kept as typed, as the doctor's address.</span>
          </>
        )}
      </Part>
      <Part text="Town" error={action.at("city")}>
        <TownPicker value={town ? [town] : []} onChange={(next) => setTown(next[next.length - 1] ?? "")} suggested={towns} many={false} />
      </Part>
      <Problem message={action.general(["name", "licenceNo", "worksAt", "city"])} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={action.busy || name.trim().length < 2 || !prc.trim()} onClick={save}>
          {action.busy ? "Adding…" : "Add the doctor"}
        </Button>
        <Button disabled={action.busy} onClick={onBack}>
          Back to the list
        </Button>
      </div>
    </section>
  );
}
