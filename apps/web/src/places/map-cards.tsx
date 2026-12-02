// A customer's history in the Territory Map's side panel (Aryan, 1 Dec: "press the hospital and its
// whole history comes; press a patient, the patient's history"). It reads the customer page's own
// data (/api/customers/:id/page), so its figures are the customer page's and its check is the same:
// one sees only a customer one may open anywhere in the CRM. A short view: who looks after them, what
// they bought, their latest orders, and by kind: a hospital's doctors, a doctor's two ways and his
// visits, a patient's doctor and next refill. "Open the full page" goes on to everything.

import type { CustomerPage } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { count, dayLabel, peso } from "../ui";
import { DOT_COLOUR, type DotKind } from "./map-dots";
import { plainCase } from "../look";

const KIND_WORD: Record<DotKind, string> = { hospital: "Hospital", doctor: "Doctor", patient: "Patient" };

const day = (iso: string | null | undefined) => (iso ? dayLabel(iso.slice(0, 10)) : "—");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-3">
      <h3 className="mb-1 text-[12px] font-semibold text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
      <span className="block text-[11px] text-slate-500">{label}</span>
      <span className="block text-[15px] font-semibold text-slate-900 tabular-nums">{value}</span>
    </div>
  );
}

/** The head of a dot's card: its kind in its colour, its name, the close. */
export function CardHead({ kind, name, sub, onClose }: { kind: DotKind; name: string; sub?: string | null; onClose: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: DOT_COLOUR[kind] }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold" style={{ color: DOT_COLOUR[kind] }}>
          {KIND_WORD[kind]}
          {sub ? ` · ${sub}` : ""}
        </p>
        <h2 className="text-[18px] leading-snug font-semibold text-slate-900">{plainCase(name)}</h2>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
        <X className="size-4" />
      </button>
    </div>
  );
}

/** A customer's history, read from their page. */
export function CustomerHistory({ id, kind }: { id: number; kind: DotKind }) {
  const page = useQuery({ queryKey: ["customers", id, "page"], queryFn: () => api<CustomerPage>(`/api/customers/${id}/page`), retry: false });
  if (page.isLoading) return <p className="mt-3 text-[12.5px] text-slate-500">Loading the history…</p>;
  if (page.isError || !page.data)
    return <p className="mt-3 text-[12.5px] text-slate-500">{page.error instanceof Error ? page.error.message : "The history didn't load."}</p>;
  const data = page.data;
  const who = data.line.find((one) => one.role === "medrep" || one.role === "online") ?? data.line[0];
  const doctor = data.doctor ?? null;
  return (
    <div>
      <p className="mt-1 text-[12.5px] text-slate-600">
        {data.customer.city ?? "No town picked yet"}
        {data.customer.hq ? ` · ${data.customer.hq}` : ""}
        {who ? ` · looked after by ${who.name}` : ""}
      </p>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <Figure label="Orders" value={count(data.totals.orders)} />
        <Figure label="Bought" value={peso(data.totals.bought)} />
        <Figure label="Owes" value={peso(data.totals.owed)} />
      </div>
      <p className="mt-1.5 text-[11.5px] text-slate-500">
        {data.totals.firstOrderAt ? `First order ${day(data.totals.firstOrderAt)} · last ${day(data.totals.lastOrderAt)}` : "No order yet"}
      </p>

      {kind === "patient" && (
        <Section title="Their doctor and refill">
          <p className="text-[12.5px] text-slate-700">
            {data.sentBy ? (
              <>
                Sent by{" "}
                <Link to={`/customers/${data.sentBy.id}`} className="font-semibold text-violet-700 hover:underline">
                  {data.sentBy.name}
                </Link>
              </>
            ) : (
              "No doctor named on their orders yet"
            )}
          </p>
          <p className="text-[12.5px] text-slate-700">
            {data.refill.nextOn ? `Next refill ${day(data.refill.nextOn)}${data.refill.setBy ? ` (set by ${data.refill.setBy})` : " (from their usual gap)"}` : "No refill day yet"}
          </p>
        </Section>
      )}

      {doctor && (
        <Section title="His two ways, last 12 months">
          <div className="grid grid-cols-2 gap-1.5">
            <Figure label={`His clinic buys · ${count(doctor.year.dispense.orders)}`} value={peso(doctor.year.dispense.value)} />
            <Figure label={`Patients he sent · ${count(doctor.year.referral.patients)}`} value={peso(doctor.year.referral.value)} />
          </div>
          {doctor.visits && (
            <p className="mt-1.5 text-[12px] text-slate-600">
              Last visit {day(doctor.visits.last)}
              {doctor.visits.next ? ` · next ${day(doctor.visits.next.day)} by ${doctor.visits.next.person}` : ""}
              {doctor.visits.lists[0] ? ` · on ${doctor.visits.lists[0].person ?? "a"}'s list, ${doctor.visits.lists[0].visits} a month` : ""}
            </p>
          )}
        </Section>
      )}

      {doctor?.visits && doctor.visits.rows.length > 0 && (
        <Section title="Latest visits">
          <ul className="divide-y divide-slate-100 text-[12.5px]">
            {doctor.visits.rows.slice(0, 4).map((one) => (
              <li key={one.id} className="py-1.5">
                <span className="font-semibold text-slate-800">{day(one.day)}</span> · {one.person} · {one.status}
                {one.outcome ? <span className="block truncate text-slate-500">{one.outcome}</span> : null}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {kind === "hospital" && data.doctors.length > 0 && (
        <Section title={`Its doctors (${count(data.doctors.length)})`}>
          <ul className="flex flex-wrap gap-1">
            {data.doctors.slice(0, 12).map((one) => (
              <li key={one.id}>
                <Link to={`/customers/${one.id}`} className="inline-block rounded-full bg-violet-50 px-2 py-0.5 text-[11.5px] text-violet-800 hover:bg-violet-100">
                  {one.name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Latest orders">
        {doctor ? (
          doctor.orders.length === 0 ? (
            <p className="text-[12.5px] text-slate-500">No order through him in the 12 months.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-[12.5px]">
              {doctor.orders.slice(0, 6).map((one) => (
                <li key={`${one.code}-${one.day}`} className="py-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold text-slate-800">{day(one.day)}</span> · {one.way === "dispense" ? "his clinic" : one.patient ? one.patient : one.way}
                    </span>
                    <span className="shrink-0 tabular-nums">{peso(one.value)}</span>
                  </div>
                  {one.medicines && <span className="block truncate text-slate-500">{one.medicines}</span>}
                </li>
              ))}
            </ul>
          )
        ) : data.orders.length === 0 ? (
          <p className="text-[12.5px] text-slate-500">No order yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-[12.5px]">
            {data.orders.slice(0, 6).map((one) => (
              <li key={one.id} className="py-1.5">
                <Link to={`/orders/${one.id}`} className="block hover:text-sky-700">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold text-slate-800">{day(one.at)}</span> · {one.code} · {one.statusLabel}
                    </span>
                    <span className="shrink-0 tabular-nums">{peso(one.total)}</span>
                  </span>
                  {one.medicines && <span className="block truncate text-slate-500">{one.medicines}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {data.medicines.length > 0 && (
        <Section title="What they buy most">
          <ul className="text-[12.5px] text-slate-700">
            {data.medicines
              .slice()
              .sort((a, b) => b.amount - a.amount)
              .slice(0, 4)
              .map((one) => (
                <li key={one.id} className="flex items-baseline justify-between gap-2 py-0.5">
                  <span className="min-w-0 truncate">
                    {one.label ?? one.name} · {count(one.times)}×
                  </span>
                  <span className="shrink-0 tabular-nums">{peso(one.amount)}</span>
                </li>
              ))}
          </ul>
        </Section>
      )}

      <Link to={`/customers/${id}`} className="mt-3 inline-block text-[12.5px] font-semibold text-sky-700 hover:underline">
        Open the full page →
      </Link>
    </div>
  );
}
