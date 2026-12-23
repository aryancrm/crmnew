// Prescription sales (Aryan, 19 Nov; renamed 27 Nov, PLAN 250; built on the two doctor ways and the
// HQs 28 Nov, PLAN 262: "Prescription Sales counts both doctor ways"; "a guarantee letter is only a
// process of an order: don't treat it apart"; "no Zoho on a screen"). This month's sales through
// doctors: Doctor referral (the patients they sent, a guarantee letter's among them) and Doctor
// dispense (what they bought), how many doctors wrote and how many for the first time; each HQ with
// who works it; the doctors bringing the most, by way, through which HQ (a press opens all their
// orders). A CHC sees their own ("My prescriptions"); a lead their team.
//
// 29 Nov (the designer's My prescriptions, the walks): the month at the top says what was placed and
// what is invoiced side by side, with what still waits for approval (one said the other's figure);
// the two ways said as placed; the doctors behind "Doctors prescribing" and "New doctors" named, the
// new ones marked (a figure named nobody); the HQ's doctor lists with names whole on a phone, "not
// paid yet" for what is invoiced and unpaid, a doctor's window on the way pressed.
//
// 29 Nov, later (Aryan: "My doctors and My prescriptions: why two separate pages?"): an Rx CHC's own
// is the Prescriptions part of My doctors (MyPrescriptions, the same figures); /rx/business opens it
// there. A lead's or head's Prescription sales stays here.
//
// 29 Nov, night (the doctor master): the Prescriptions part keeps its month report; its two doctor
// lists are My doctors' bars now (each doctor's month by way, 12 months and not paid yet on his
// bar), and a doctor's name opens his page.

import type { KpiPanel, MyHqDoctors, RxBusiness } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { exactPeso, shortPeso } from "../ceo";
import { History, TopDoctors } from "../team/headquarters";
import { withUnit } from "../team/switch";
import { CARD, PageHead, PageState, peso, useOpenOnPress } from "../ui";
import { EmptyState } from "../no-results";
import { prcLabel } from "../words";

const day = (value: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", timeZone: "UTC" }) : "—";
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}`;

function useRx(unit: number | null = null, enabled = true) {
  return useQuery({
    queryKey: ["rx", "business", unit ?? ""],
    queryFn: () => api<RxBusiness>(withUnit("/api/rx/business", unit ? String(unit) : null)),
    enabled,
  });
}

/** An Rx CHC's prescriptions, the Prescriptions part of My doctors: what My prescriptions showed, the
 *  very same figures (the month placed · invoiced, the two ways, the doctors who wrote, his HQ's two
 *  doctor lists with "not paid yet", a doctor's window by the way pressed). */
export function MyPrescriptions() {
  const query = useRx();
  if (!query.data) return <PageState query={query} what="your prescriptions" />;
  return (
    <>
      {query.data.summary.lastOrderOn && (
        <p className="mb-2 text-right text-[12px] text-slate-500">Orders counted up to {day(query.data.summary.lastOrderOn)}</p>
      )}
      <Business data={query.data} own />
    </>
  );
}

/** An Rx CHC's prescriptions are a part of My doctors (29 Nov, Aryan: "why two separate pages?"):
 *  this address opens it there. A lead's or head's Prescription sales stays here. */
export const MY_PRESCRIPTIONS = "/rx/doctors?view=prescriptions";

export function RxBusinessPage() {
  const me = useMe().data;
  const rxChc = me?.role === "medrep" && me.channel?.code === "RX";
  const query = useRx(null, !rxChc);
  if (rxChc) return <Navigate to={MY_PRESCRIPTIONS} replace />;
  if (!query.data) return <PageState query={query} what="the prescription sales" />;
  const own = me?.role === "medrep";
  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-4">
      <PageHead
        title={own ? "My prescriptions" : "Prescription sales"}
        sub={
          own
            ? "This month's sales through your doctors: the patients they sent (referral) and what they bought (dispense)."
            : "This month's sales through doctors: the patients they sent (referral, guarantee letters too) and what they bought (dispense), HQ by HQ."
        }
        actions={query.data.summary.lastOrderOn ? <span className="text-[12px] text-slate-500">Orders counted up to {day(query.data.summary.lastOrderOn)}</span> : undefined}
      />
      <Business data={query.data} own={own} />
    </div>
  );
}

/** On a Home: a CHC's own, or the head's RX channel for one box. */
export function RxBusinessCard({ unit = null }: { unit?: number | null }) {
  const query = useRx(unit);
  if (!query.data || (query.data.ways.orders === 0 && query.data.doctors.length === 0)) return null;
  return <Business data={query.data} compact />;
}

/** An Rx CHC's Home: the month's two doctor ways in one line (Aryan, 28 Nov, PLAN 31: the Home's
 *  card repeated My prescriptions); pressed anywhere, My doctors opens on its Prescriptions part
 *  with the whole of it (one page since 29 Nov). `bare`: no card of its own (the Home's card holds
 *  it with the PAP line, 29 Nov). The orders are as placed (not invoiced yet among them): it says so. */
export function RxWaysLine({ bare = false }: { bare?: boolean }) {
  const query = useRx();
  const open = useOpenOnPress();
  const w = query.data?.ways;
  if (!w) return null;
  return (
    <section
      aria-label="My prescriptions this month"
      onClick={open(MY_PRESCRIPTIONS)}
      className={`${bare ? "" : CARD} flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 hover:bg-slate-50`}
    >
      <span className="text-sm font-bold text-slate-900">My prescriptions · placed this month</span>
      <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-700">
        <span className="size-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
        Doctor referral <b className="text-slate-900 tabular-nums" title={exactPeso(w.referral.value)}>{shortPeso(w.referral.value)}</b>
        <span className="text-slate-500">· {count(w.referral.orders, "order")}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-700">
        <span className="size-2.5 rounded-full bg-teal-600" aria-hidden="true" />
        Doctor dispense <b className="text-slate-900 tabular-nums" title={exactPeso(w.dispense.value)}>{shortPeso(w.dispense.value)}</b>
        <span className="text-slate-500">· {count(w.dispense.orders, "order")}</span>
      </span>
      <Link to={MY_PRESCRIPTIONS} className="ml-auto text-xs font-semibold text-emerald-700 hover:underline">
        Open
      </Link>
    </section>
  );
}

function Business({ data, compact, own }: { data: RxBusiness; compact?: boolean; own?: boolean }) {
  const w = data.ways;
  const s = data.summary;
  return (
    <div className="space-y-3">
      {!compact && <PlacedInvoiced data={data} own={own} />}
      <section aria-label="This month at a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          colour="bg-emerald-600"
          label="Doctor referral"
          value={`${shortPeso(w.referral.value)}`}
          unit="placed"
          title={exactPeso(w.referral.value)}
          hint={`${count(w.referral.orders, "order")} · ${count(w.referral.patients, "patient")}${w.referral.roads.gl.value ? ` · ${shortPeso(w.referral.roads.gl.value)} by guarantee letter` : ""}`}
        />
        <Tile
          colour="bg-teal-600"
          label="Doctor dispense"
          value={shortPeso(w.dispense.value)}
          unit="placed"
          title={exactPeso(w.dispense.value)}
          hint={`${count(w.dispense.orders, "order")} · ${count(w.dispense.doctors, "doctor")} bought`}
        />
        <Tile label="Doctors prescribing" value={s.prescribers.toLocaleString("en-PH")} hint="wrote for us at least once this month" />
        <Tile label="New doctors" value={s.newPrescribers.toLocaleString("en-PH")} hint="their first order with us, this month" />
      </section>
      {/* The doctors those two figures count, by name, the new ones marked (29 Nov). */}
      {!compact && (data.doctorsMonth ?? []).length > 0 && <DoctorsThisMonth data={data} own={own} />}

      {w.people.length > 1 && <EachHq data={data} />}

      {/* A MedRep's own page: their HQ's two doctor lists are My doctors' bars now (the doctor
          master, 29 Nov), each doctor's month by way on his bar; what neither list held, the orders
          of a doctor's way with no doctor named, is said here. A lead's keeps the top doctors of all HQs. */}
      {own ? <NoDoctorNamed /> : <TopDoctors data={data} compact={compact} />}
    </div>
  );
}

/** The month at the top (29 Nov, the designer's My prescriptions): what was placed (the orders by
 *  way, as below) beside what is invoiced (My KPIs' sales without VAT, the same figure as the Home),
 *  and what still waits for approval: placed counts it, invoiced doesn't. A lead's page has the
 *  same, for the team. */
function PlacedInvoiced({ data, own }: { data: RxBusiness; own?: boolean }) {
  const month = data.today.slice(0, 7);
  // The Home's My KPIs read on "This month": one cache, one figure.
  const kpis = useQuery({ queryKey: ["kpis", "me", month, "month"], queryFn: () => api<KpiPanel>(`/api/kpis/me?month=${month}`) }).data;
  const k = own ? kpis?.own : (kpis?.team ?? kpis?.own);
  const w = data.ways;
  const name = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
  return (
    <section aria-label={`${name} so far`} className={`${CARD} px-4 py-3`}>
      <p className="text-[12.5px] font-semibold text-slate-600">{name} so far</p>
      <div className="mt-1 grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] text-slate-500">placed</p>
          <p className="text-[22px] leading-tight font-semibold tracking-tight text-slate-900 tabular-nums">{peso(w.value)}</p>
          <p className="text-[11.5px] text-slate-500">{count(w.orders, "order")}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[11.5px] text-slate-500">invoiced</p>
          <p className="text-[22px] leading-tight font-semibold tracking-tight text-slate-900 tabular-nums">{k ? peso(k.sales) : "—"}</p>
          <p className="text-[11.5px] text-slate-500">{k ? `${count(k.ordersInvoiced, "order")}, without VAT` : "Reading…"}</p>
        </div>
      </div>
      {k && k.waitingOrders > 0 && (
        <p className="mt-2 rounded-lg bg-sky-50 px-3 py-1.5 text-[12px] text-sky-900">
          {count(k.waitingOrders, "order")} ({peso(k.waitingSales)}) {k.waitingOrders === 1 ? "is" : "are"} waiting for approval, not invoiced yet: placed counts{" "}
          {k.waitingOrders === 1 ? "it" : "them"}, invoiced doesn't.
        </p>
      )}
      {w.others.orders > 0 && (
        <p className="mt-1.5 text-[11.5px] text-slate-500">
          Placed holds {count(w.others.orders, "order")} ({shortPeso(w.others.value)}) through no doctor:{" "}
          {w.others.list.map((one) => `${one.source} ${one.orders}`).join(", ")}.
        </p>
      )}
    </section>
  );
}

/** The doctors "Doctors prescribing" and "New doctors" count, by name (29 Nov: "New doctors 4" named
 *  nobody), the new ones marked; a name pressed opens all their orders. On a MedRep's own, a doctor
 *  on file opens his page, the doctor master (29 Nov); a name typed on an older order, his orders. */
function DoctorsThisMonth({ data, own }: { data: RxBusiness; own?: boolean }) {
  const [doctor, setDoctor] = useState<{ key: string; name: string } | null>(null);
  const navigate = useNavigate();
  const list = data.doctorsMonth ?? [];
  const fresh = list.filter((one) => one.isNew).length;
  return (
    <section aria-label="The doctors this month" className={`${CARD} px-4 py-3`}>
      <p className="text-[12.5px] font-semibold text-slate-600">
        {count(list.length, "doctor")} wrote this month, {fresh} new
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {list.map((one) => (
          <li key={one.key}>
            <button
              type="button"
              onClick={() =>
                own && one.customerId ? navigate(`/customers/${one.customerId}`, { state: { from: MY_PRESCRIPTIONS } }) : setDoctor({ key: one.key, name: one.name })
              }
              title={`${one.prc ? `${prcLabel(one.prc)} · ` : ""}${count(one.orders, "order")} · ${exactPeso(one.value)}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-left text-[12.5px] font-medium text-slate-800 hover:bg-slate-50"
            >
              {one.name}
              {list.filter((other) => other.name === one.name).length > 1 && one.prc && (
                <span className="text-[11px] font-normal text-slate-500">{prcLabel(one.prc)}</span>
              )}
              {one.isNew && (
                <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">New</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {doctor && <History doctor={{ ...doctor, hospital: null }} onClose={() => setDoctor(null)} mine={own} />}
    </section>
  );
}

/** A MedRep's HQ's orders of a doctor's way with no doctor named (in no doctor's bar on My doctors,
 *  yet in the way's figures above), as his head's HQ lists say them at their foot; nothing when
 *  every such order names its doctor. */
function NoDoctorNamed() {
  const query = useQuery({ queryKey: ["headquarters", "mine", "doctors"], queryFn: () => api<MyHqDoctors>("/api/headquarters/mine/doctors") });
  const none = query.data?.noDoctor;
  if (!none || (none.referral.orders === 0 && none.dispense.orders === 0)) return null;
  const line = (label: string, part: MyHqDoctors["noDoctor"]["referral"]) =>
    part.orders > 0 ? `${label}: ${count(part.orders, "order")} (${shortPeso(part.value)}) in 12 months, ${part.month.orders ? `${shortPeso(part.month.value)} this month` : "none this month"}` : null;
  return (
    <p className={`${CARD} px-4 py-3 text-[12.5px] text-slate-600`}>
      With no doctor named, so on no doctor's bar:{" "}
      {[line("Doctor referral", none.referral), line("Doctor dispense", none.dispense)].filter(Boolean).join(" · ")}.
    </p>
  );
}

function Tile({ label, value, hint, title, colour, unit }: { label: string; value: string; hint: string; title?: string; colour?: string; unit?: string }) {
  return (
    <div className={`${CARD} px-4 py-3`}>
      <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600">
        {colour && <span className={`size-2.5 rounded-full ${colour}`} aria-hidden="true" />}
        {label}
      </p>
      <p className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums" title={title}>
        {value}
        {unit && <span className="ml-1 text-[12px] font-medium text-slate-500">{unit}</span>}
      </p>
      <p className="text-[11.5px] leading-snug text-slate-500">{hint}</p>
    </div>
  );
}

/** A section's head: what it is, and one line saying what it shows. */
function Head({ title, line }: { title: string; line: string }) {
  return (
    <header className="border-b border-slate-100 px-4 py-3">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-0.5 text-[12px] text-slate-500">{line}</p>
    </header>
  );
}

const TH = "px-3 py-2 text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase";

/** Each HQ this month: who works it, what came by referral and by dispense, its doctors. */
function EachHq({ data }: { data: RxBusiness }) {
  const doctorsOf = new Map(data.people.map((one) => [one.seatId, one]));
  const rows = [...data.ways.people].sort(
    (a, b) => b.referral.value + b.dispense.value - (a.referral.value + a.dispense.value) || a.hq.localeCompare(b.hq),
  );
  const top = Math.max(1, ...rows.map((one) => one.referral.value + one.dispense.value));
  const money = (part: { orders: number; value: number }) =>
    part.orders ? (
      <>
        <span className="font-semibold text-slate-900" title={exactPeso(part.value)}>
          {shortPeso(part.value)}
        </span>
        <span className="block text-[11px] text-slate-500">{count(part.orders, "order")}</span>
      </>
    ) : (
      <span className="text-slate-300">—</span>
    );
  return (
    <section className={`${CARD} min-w-0 overflow-x-auto`}>
      <Head title="Each HQ this month" line="Who works it, what came by referral and by dispense, its doctors. Highest first." />
      <table className="w-full min-w-[720px] text-[13px]">
        <thead>
          <tr className="text-left">
            <th className={`${TH} pl-4`}>HQ</th>
            <th className={`${TH} w-[22%]`} aria-label="Share" />
            <th className={`${TH} text-right`}>Doctor referral</th>
            <th className={`${TH} text-right`}>Doctor dispense</th>
            <th className={`${TH} text-right`}>Doctors</th>
            <th className={`${TH} pr-4 text-right`}>New doctors</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((one) => {
            const whole = one.referral.value + one.dispense.value;
            const doctors = doctorsOf.get(one.seatId);
            return (
              <tr key={one.seatId} className={whole ? "" : "text-slate-400"}>
                <td className="px-4 py-2.5">
                  <span className="block font-bold text-slate-900">{one.hq}</span>
                  <span className="block text-[11.5px] text-slate-500">{one.person ?? "Empty"}</span>
                </td>
                <td className="px-3 py-2.5">
                  {/* Referral then dispense, against the HQ bringing the most. */}
                  <span className="flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                    <span className="bg-emerald-600" style={{ width: `${(one.referral.value / top) * 100}%` }} />
                    <span className="bg-teal-600" style={{ width: `${(one.dispense.value / top) * 100}%` }} />
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(one.referral)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(one.dispense)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{doctors?.prescribers || "—"}</td>
                <td className="px-3 py-2.5 pr-4 text-right tabular-nums">{doctors?.newPrescribers || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
