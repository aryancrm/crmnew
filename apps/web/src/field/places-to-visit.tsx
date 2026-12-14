// Places to visit (PLAN 50, 14 Dec 2026, the developer: "they must put a list of what they need to
// visit in there; otherwise their leader can, like a pin on the map"): on Field's Dashboard, the
// planned visits two weeks ahead at their customers' pins, the ones not seen yet this month beside
// them, and a short form to add one. A lead adds one for any of their field people; the person
// visits it and sees who planned it.

import type { FieldDashboard, FieldForm } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPinned, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Card, Empty } from "../crm/dashboard";
import { dayLabel } from "../ui";
import { PeopleMap, type VisitSpot } from "./people-map";

const todayIso = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export function PlacesToVisit({ data, me }: { data: FieldDashboard; me: { id: number; name: string } }) {
  const [adding, setAdding] = useState(false);
  const spots: VisitSpot[] = useMemo(
    () => [
      ...data.toVisit.map((one) => ({ id: one.id, client: `${one.customer} · ${dayLabel(one.day)}`, person: one.person, pin: one.pin, state: "open" as const })),
      ...data.notSeen.customers.map((one) => ({ id: -one.id, client: `${one.name} · not seen yet`, person: "", pin: one.pin, state: "missed" as const })),
    ],
    [data],
  );
  const withoutPin = data.toVisit.filter((one) => !one.pin).length;
  const days = [...new Set(data.toVisit.map((one) => one.day))];
  const team = data.team ?? [];

  return (
    <Card title="Places to visit" icon={MapPinned} link={{ to: "/field/plan", label: "Tour plan" }}>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <PeopleMap people={[]} visits={spots} className="h-[340px]" />
          <p className="mt-2 text-[12px] text-slate-500">
            Orange: planned visits. Red: on your list, not seen yet this month.
            {withoutPin ? ` ${withoutPin} planned place${withoutPin === 1 ? " has" : "s have"} no pin yet: pin it at the first check-in.` : ""}
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
          {adding ? (
            <AddPlace team={team} me={me} onDone={() => setAdding(false)} />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-dark"
            >
              <Plus size={15} aria-hidden="true" /> {team.length ? "Add a place to visit (you or your team)" : "Add a place to visit"}
            </button>
          )}
          {data.toVisit.length === 0 ? (
            <Empty>Nothing planned for the next two weeks. Add the places you need to visit.</Empty>
          ) : (
            <div className="max-h-[300px] overflow-y-auto pr-1">
              {days.map((day) => (
                <div key={day} className="mb-2">
                  <div className="sticky top-0 bg-white py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{dayLabel(day)}</div>
                  <ul className="divide-y divide-slate-100">
                    {data.toVisit
                      .filter((one) => one.day === day)
                      .map((one) => (
                        <li key={one.id} className="py-1.5">
                          <Link to={`/customers/${one.customerId}`} className="block truncate text-[13px] font-medium text-slate-900 hover:underline">
                            {one.customer}
                          </Link>
                          <div className="truncate text-[11px] text-slate-500">
                            {[one.city, one.personId !== me.id ? one.person : null, one.plannedBy ? `added by ${one.plannedBy}` : null, one.pin ? null : "no pin"]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function AddPlace({ team, me, onDone }: { team: NonNullable<FieldDashboard["team"]>; me: { id: number; name: string }; onDone: () => void }) {
  const queries = useQueryClient();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [customer, setCustomer] = useState<FieldForm["customers"][number] | null>(null);
  const [day, setDay] = useState(todayIso());
  const [person, setPerson] = useState<number>(me.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const found = useQuery({
    queryKey: ["field", "form", q],
    queryFn: () => api<FieldForm>(`/api/field/form?${new URLSearchParams({ q })}`),
    enabled: q.length >= 2 && !customer,
  });
  const save = async () => {
    if (!customer) return setError("Pick whom to visit.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/field/visits", { body: { customerId: customer.id, day, personId: person === me.id ? null : person } });
      await queries.invalidateQueries({ queryKey: ["field", "dashboard"] });
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "It couldn't be added.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      {team.length > 0 && (
        <label className="block text-[12px] font-semibold text-slate-600">
          Who visits
          <select className="field mt-1 w-full" value={person} onChange={(event) => setPerson(Number(event.target.value))}>
            <option value={me.id}>Me</option>
            {team.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-[12px] font-semibold text-slate-600">
        Doctor, hospital or store
        {customer ? (
          <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[13px] font-normal text-slate-900">
            <span className="truncate">
              {customer.name}
              {customer.city ? ` · ${customer.city}` : ""}
            </span>
            <button type="button" className="text-[12px] text-slate-600 hover:underline" onClick={() => setCustomer(null)}>
              Change
            </button>
          </div>
        ) : (
          <input className="field mt-1 w-full" placeholder="Type a name or a city" value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus />
        )}
      </label>
      {!customer && q.length >= 2 && (
        <ul className="max-h-40 overflow-y-auto rounded-lg border border-slate-100">
          {(found.data?.customers ?? []).slice(0, 12).map((one) => (
            <li key={one.id}>
              <button type="button" className="block w-full truncate px-2 py-1.5 text-left text-[13px] hover:bg-slate-50" onClick={() => setCustomer(one)}>
                {one.name}
                <span className="text-slate-500">{[one.specialty, one.city].filter(Boolean).map((word) => ` · ${word}`).join("")}</span>
              </button>
            </li>
          ))}
          {found.data && found.data.customers.length === 0 && <li className="px-2 py-1.5 text-[12px] text-slate-500">No one by that name you look after.</li>}
        </ul>
      )}
      <label className="block text-[12px] font-semibold text-slate-600">
        Day
        <input type="date" className="field mt-1 w-full" value={day} min={todayIso()} onChange={(event) => setDay(event.target.value)} />
      </label>
      {error && <p className="text-[12px] text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="h-8 rounded-lg px-3 text-[13px] text-slate-700 hover:bg-slate-100" onClick={onDone}>
          Cancel
        </button>
        <button type="button" disabled={busy} className="h-8 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60" onClick={() => void save()}>
          {busy ? "Adding…" : "Add"}
        </button>
      </div>
    </div>
  );
}
