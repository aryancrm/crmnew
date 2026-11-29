// An Rx CHC's doctors (Rx CHC Play Book): their doctor list in three tiers (as long as their work) with the month's
// visits done against due, each doctor's light, and the doctors of the area not on the list yet
// (put one in a tier with a click). The Home shows the PAP applications (PapLine, PapSheet); today's
// route is My day's (sellers/rx-route.tsx).
//
// 29 Nov (the designer's My doctors, Aryan's "count both", the walks): "To chase" at the top, the
// doctors who ordered last month and not yet this month (Javed's Doctors card's list, for his HQ);
// each doctor's referral and dispense money this month, the very figures of My prescriptions'
// lists (joined by the doctor's record); a tier tile opens that tier (?tier=, the Home's tier links
// too); the light says what it is about, orders ("On track" stood beside "never visited" and read
// like visits); a doctor's last order and refill count the patients he sent (/api/rx/day).
//
// 29 Nov, later (Aryan: "My doctors and My prescriptions: why two separate pages?"): one page. An
// Rx CHC switches between Doctors (all of the above) and Prescriptions (what My prescriptions
// showed, the same figures); on each doctor's row his month by way says what is not paid yet, and a
// way pressed opens his orders on it (the patients he sent among them).

import type { HqDoctor, MyHqDoctors, RxChase, RxDay, RxField } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, HeartHandshake, Phone } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { exactPeso, shortPeso } from "../ceo";
import { EmptyState } from "../no-results";
import { type DoctorWay, History } from "../team/headquarters";
import { CARD, count, Dialog, dayLabel, PageHead, PageState, Problem, peso, Tabs, useAction, useOpenOnPress } from "../ui";
import { MyPrescriptions } from "./rx-business";
// Today's route and /api/rx/day's one cache are My day's shared file (one route for My day and the
// Home, 29 Nov).
import { useRxDay } from "./rx-route";

type Doctor = RxDay["doctors"][number];

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}`;
const monthWord = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
const lastMonthOf = (today: string) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);

/** The light's words: it is about orders, never visits (29 Nov, walk-mr2 #16: "On track" beside
 *  "never visited" read like visits). Red: a refill due within two days or late; yellow: ordered
 *  last month, not yet this month; green: ordering on time, or no order yet. Today's route and My
 *  day's picker read the same words (export). */
export function orderLight(doctor: Pick<Doctor, "light" | "lastOrder">): { dot: string; word: string } {
  if (doctor.light === "red") return { dot: "bg-rose-500", word: "Refill due" };
  if (doctor.light === "yellow") return { dot: "bg-amber-400", word: "No order this month" };
  return doctor.lastOrder ? { dot: "bg-emerald-500", word: "Orders on time" } : { dot: "bg-slate-300", word: "No order yet" };
}

function Light({ doctor }: { doctor: Pick<Doctor, "light" | "lastOrder"> }) {
  const light = orderLight(doctor);
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
      <span className={`size-2 rounded-full ${light.dot}`} aria-hidden="true" /> {light.word}
    </span>
  );
}

/** The guarantee-letter patients in one line on the Home (29 Nov, the designer's Home; walk-mr2 #13:
 *  "PAP applications · 3 approved" opened nothing): pressed anywhere, the sheet of each case. */
export function PapLine() {
  const query = useRxDay();
  const [open, setOpen] = useState(false);
  const pap = query.data?.pap;
  if (!pap) return null;
  const owed = pap.owed ?? 0;
  return (
    <>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the Open button inside is the keyboard's way. */}
      <div onClick={() => setOpen(true)} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600" aria-hidden="true">
          <HeartHandshake className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900">PAP applications</span>
          <span className="block text-[13px] text-slate-600">
            <b className="text-slate-900 tabular-nums">{pap.approved}</b> approved this month · <b className="text-slate-900 tabular-nums">{pap.pending}</b>{" "}
            without a letter yet{owed > 0 ? " · agencies owe " : ""}
            {owed > 0 && (
              <b className="text-slate-900 tabular-nums" title={peso(owed)}>
                {peso(owed)}
              </b>
            )}
          </span>
        </span>
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 text-xs font-semibold text-emerald-700 hover:underline">
          Open
        </button>
      </div>
      {open && <PapSheet pap={pap} onClose={() => setOpen(false)} />}
    </>
  );
}

const AGENCY: Record<string, string> = { dswd: "DSWD", pcso: "PCSO", ovp: "OVP", op: "OP" };

/** Each guarantee-letter patient he handed to PAP (29 Nov, the designer's sheet): applied, the
 *  letter, the order and where it is, what is invoiced and paid, what the agency still owes and
 *  by when. A case pressed opens its page (/leads/{id}); all of them on My patients with PAP. */
export function PapSheet({ pap, onClose }: { pap: RxDay["pap"]; onClose: () => void }) {
  const open = useOpenOnPress();
  const day = (value: string | null | undefined) => (value ? dayLabel(value) : "not yet");
  return (
    <Dialog title="My guarantee-letter patients" sub={`Handed to PAP, who works each case · ${plural(pap.rows.length, "patient")}`} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        <Fact label="Approved this month" value={String(pap.approved)} />
        <Fact label="No letter yet" value={String(pap.pending)} />
        <Fact label="Agencies owe" value={peso(pap.owed ?? 0)} warn={(pap.owed ?? 0) > 0} />
      </div>
      {pap.rows.length === 0 ? (
        <EmptyState title="No guarantee-letter patient yet.">
          A patient you hand to PAP from New order (Guarantee letter) shows here with their letter and order.
        </EmptyState>
      ) : (
        <ul className="mt-3 space-y-2">
          {pap.rows.map((row) => (
            <li
              key={row.leadId}
              onClick={open(`/leads/${row.leadId}`)}
              className="cursor-pointer rounded-xl border border-slate-200 px-3 py-2.5 hover:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <Link to={`/leads/${row.leadId}`} className="min-w-0 text-[14px] font-semibold break-words text-slate-900 hover:underline">
                  {row.patient}
                </Link>
                <span className="flex shrink-0 items-center gap-1">
                  {row.state === "lost" && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500">Closed</span>}
                  {row.agency && (
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">{AGENCY[row.agency] ?? row.agency}</span>
                  )}
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12.5px]">
                <dt className="text-slate-500">Applied</dt>
                <dd className="text-slate-800">{day(row.appliedOn)}</dd>
                <dt className="text-slate-500">Letter in</dt>
                <dd className="text-slate-800">
                  {day(row.letterOn)}
                  {row.letterOn && row.letterAmount ? ` · ${peso(row.letterAmount)}` : ""}
                </dd>
                <dt className="text-slate-500">Ordered</dt>
                <dd className="text-slate-800">
                  {row.orderId ? (
                    <>
                      <Link to={`/orders/${row.orderId}`} className="font-medium text-emerald-700 hover:underline">
                        {row.orderCode}
                      </Link>
                      {row.orderTotal !== null && row.orderTotal !== undefined ? ` · ${peso(row.orderTotal)}` : ""}
                      {row.orderStep ? ` · ${row.orderStep}` : ""}
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
                <dt className="text-slate-500">Paid</dt>
                <dd className="text-slate-800">
                  {!row.orderId
                    ? "—"
                    : row.invoiceCode
                      ? `${peso(row.paid ?? 0)} of ${peso(row.invoiced ?? 0)} invoiced (${row.invoiceCode})`
                      : "not invoiced yet (waiting for approval)"}
                </dd>
                {(row.owed ?? 0) > 0 && (
                  <>
                    <dt className="text-slate-500">Agency owes</dt>
                    <dd className="font-semibold text-amber-700">
                      {peso(row.owed ?? 0)}
                      {row.dueOn ? ` · due ${dayLabel(row.dueOn)}` : ""}
                    </dd>
                  </>
                )}
              </dl>
            </li>
          ))}
        </ul>
      )}
      <Link to="/pap" className="mt-3 block text-center text-[13px] font-semibold text-emerald-700 hover:underline">
        All my patients with PAP →
      </Link>
    </Dialog>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-[17px] font-semibold tabular-nums ${warn ? "text-amber-700" : "text-slate-900"}`}>{value}</p>
    </div>
  );
}

/** The doctors to chase, at the top of My doctors (29 Nov): ordered last month, not yet this month,
 *  through his HQ, the most first. A row opens the doctor's orders (the Prescriptions part's
 *  window); Visit opens today's visit to them on My day. */
function ToChase({ chase, today, onDoctor }: { chase: RxChase[]; today: string; onDoctor: (one: RxChase) => void }) {
  const last = monthWord(lastMonthOf(today));
  const now = monthWord(today.slice(0, 7));
  return (
    <section aria-label="To chase" className={`${CARD} mb-3 min-w-0`}>
      <header className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <span className="min-w-0">
          <h2 className="text-[15px] font-semibold text-slate-900">To chase</h2>
          <p className="text-[12px] text-slate-500">
            Ordered in {last}, not yet in {now}, the most last month first
          </p>
        </span>
        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-800 tabular-nums">{chase.length}</span>
      </header>
      {chase.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-slate-500">
          No one to chase: no doctor who ordered in {last} is still without a {now} order.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {chase.map((one) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the name inside is a button for the keyboard.
            <li key={one.key} onClick={() => onDoctor(one)} className="flex cursor-pointer items-center gap-3 bg-amber-50/40 px-4 py-2.5 hover:bg-amber-50">
              <span className="min-w-0 flex-1">
                <button type="button" onClick={() => onDoctor(one)} className="block text-left text-[14px] font-semibold break-words text-slate-900 hover:underline">
                  {one.name}
                </button>
                <span className="block text-[11.5px] text-slate-500">{[one.prc ? `PRC ${one.prc}` : null, one.city].filter(Boolean).join(" · ")}</span>
                <span className="block text-[12px] text-slate-600">
                  Ordered <b className="text-slate-900" title={exactPeso(one.value)}>{shortPeso(one.value)}</b> in {last} · {plural(one.orders, "order")} · last order{" "}
                  {dayLabel(one.lastOn, today)}
                </span>
              </span>
              {one.phone && one.phone.replace(/\D/g, "").length >= 7 && (
                <a
                  href={`tel:${one.phone.replace(/\s/g, "")}`}
                  aria-label={`Call ${one.name}`}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-slate-700 ring-1 ring-slate-200 hover:bg-white"
                >
                  <Phone className="size-3.5" />
                </a>
              )}
              {/* Today's visit to them on My day, as the route's Visit (a phone call is logged on the
                  doctor's own page). */}
              {one.customerId !== null && (
                <Link to={`/field?call=${one.customerId}`} className="shrink-0 rounded-lg bg-brand px-2 py-1 text-[12px] font-semibold text-white">
                  Visit
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A doctor on each of the HQ's two lists (the Prescriptions part's, the same figures): the patients
 *  he sent (referral) and what he bought (dispense), the month's, and what is not paid yet. */
type Ways = { referral: HqDoctor | null; dispense: HqDoctor | null };

/** A doctor's month by way on his row, and what is still not paid on that way's orders (as the
 *  Prescriptions part says it); a way pressed opens his orders on it, the patients he sent among
 *  them (29 Nov: My prescriptions and My doctors one page). */
function WaysBox({ ways, month, onWay }: { ways: Ways; month: string; onWay: (doctor: HqDoctor, way: DoctorWay) => void }) {
  const part = (way: DoctorWay, label: string, colour: string, doctor: HqDoctor | null) => {
    const value = doctor?.month;
    const inner = (
      <>
        <span className="flex items-center gap-1 text-[11px] text-slate-500">
          <span className={`size-2 rounded-full ${colour}`} aria-hidden="true" />
          {label} · {month}
          {/* It opens his orders on this way: said by the arrow. */}
          {doctor && <ChevronRight className="ml-auto size-3.5 shrink-0 text-slate-400" aria-hidden="true" />}
        </span>
        <span className="block text-[12.5px] text-slate-700 tabular-nums">
          {value && value.orders > 0 ? (
            <>
              <b className="text-slate-900" title={exactPeso(value.value)}>
                {shortPeso(value.value)}
              </b>{" "}
              · {plural(value.orders, "order")}
            </>
          ) : (
            "—"
          )}
        </span>
        {doctor && doctor.pending >= 100 && (
          <span className="block text-[11.5px] font-semibold text-amber-700 tabular-nums" title={exactPeso(doctor.pending)}>
            {shortPeso(doctor.pending)} not paid yet
          </span>
        )}
      </>
    );
    // A way with orders opens them (the 12 months' too); one with none has nothing to open.
    return doctor ? (
      <button
        type="button"
        onClick={() => onWay(doctor, way)}
        className="flex min-w-0 flex-col justify-start px-2.5 py-1.5 text-left hover:bg-slate-50"
        title={`${label}: all the orders`}
      >
        {inner}
      </button>
    ) : (
      <span className="min-w-0 px-2.5 py-1.5">{inner}</span>
    );
  };
  return (
    <span className="mt-1.5 grid grid-cols-2 divide-x divide-slate-200 rounded-lg border border-slate-200">
      {part("referral", "Referral", "bg-emerald-600", ways.referral)}
      {part("dispense", "Dispense", "bg-teal-600", ways.dispense)}
    </span>
  );
}

type Part = "doctors" | "prescriptions";

/** My doctors, one page (Aryan, 29 Nov: "My doctors and My prescriptions: why two separate
 *  pages?"): an Rx CHC switches between his doctors (to chase, tiers, visits, each doctor's month by
 *  way) and his prescriptions (what My prescriptions showed, the same figures: placed · invoiced,
 *  the two ways, the doctors who wrote, the HQ's doctor lists with "not paid yet"). The
 *  prescriptions part has its own address (?view=prescriptions; /rx/business opens it too). A
 *  lead or head reading his own day has the doctors only, as before. */
export function RxDoctorsPage() {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const rxChc = me?.role === "medrep" && me.channel?.code === "RX";
  const part: Part = rxChc && params.get("view") === "prescriptions" ? "prescriptions" : "doctors";
  const pick = (next: Part) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        out.delete("tier");
        if (next === "prescriptions") out.set("view", "prescriptions");
        else out.delete("view");
        return out;
      },
      { replace: true },
    );
  const switcher = rxChc ? (
    <Tabs
      tabs={[
        { key: "doctors", label: "Doctors" },
        { key: "prescriptions", label: "Prescriptions" },
      ]}
      value={part}
      onChange={pick}
    />
  ) : null;
  return part === "prescriptions" ? <PrescriptionsPart switcher={switcher} /> : <DoctorsPart switcher={switcher} />;
}

/** The prescriptions part: My prescriptions as it was (sellers/rx-business.tsx, the same figures). */
function PrescriptionsPart({ switcher }: { switcher: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead title="My doctors" sub="This month's sales through your doctors: the patients they sent (referral) and what they bought (dispense).">
        {switcher}
      </PageHead>
      <MyPrescriptions />
    </div>
  );
}

function DoctorsPart({ switcher }: { switcher: ReactNode }) {
  const queries = useQueryClient();
  const query = useRxDay();
  // My prescriptions' two lists, for each doctor's month by way (one figure on both pages).
  const hq = useQuery({ queryKey: ["headquarters", "mine", "doctors"], queryFn: () => api<MyHqDoctors>("/api/headquarters/mine/doctors") });
  const action = useAction();
  const openRow = useOpenOnPress();
  const { pathname, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const [picked, setShow] = useState<"listed" | "others" | null>(null);
  // A doctor's orders window: from To chase (all of them), or a way pressed on his row (that way's).
  const [window, setWindow] = useState<{ key: string; name: string; hospital: string | null; way: DoctorWay | null } | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="your doctors" />;
  const asked = Number(params.get("tier"));
  const tier = asked === 1 || asked === 2 || asked === 3 ? asked : null;
  const pickTier = (next: 1 | 2 | 3 | null) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        if (next === null) out.delete("tier");
        else out.set("tier", String(next));
        return out;
      },
      { replace: true },
    );
  const listed = data.doctors.filter((doctor) => doctor.tier);
  const others = data.doctors.filter((doctor) => !doctor.tier);
  // An empty list opens on the doctors of the area, to pick from; a tier picked, on the list.
  const show = tier ? "listed" : (picked ?? (listed.length ? "listed" : "others"));
  const shown = show === "listed" ? listed.filter((doctor) => !tier || doctor.tier === tier) : others;
  const money = new Map<number, Ways>();
  for (const [way, list] of [
    ["referral", hq.data?.referral ?? []],
    ["dispense", hq.data?.dispense ?? []],
  ] as const)
    for (const one of list)
      if (one.customerId) money.set(one.customerId, { ...(money.get(one.customerId) ?? { referral: null, dispense: null }), [way]: one });
  const openWay = (doctor: HqDoctor, way: DoctorWay) => setWindow({ key: doctor.key, name: doctor.name, hospital: doctor.hospital, way });
  const month = new Date(`${(hq.data?.month ?? data.today.slice(0, 7))}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
  const waysOf = (doctor: Doctor): Ways => money.get(doctor.customerId) ?? { referral: null, dispense: null };
  // A doctor's tier: 1, 2 or 3, or off the list (the table's and the phone's). Only an Rx CHC keeps
  // the list: a lead or head reading his own day sees the tier, no buttons that would be refused.
  const tierButtons = (doctor: Doctor) =>
    !data.keepsList ? (
      <span className="text-[12px] font-semibold text-slate-600 tabular-nums">{doctor.tier ?? "—"}</span>
    ) : (
      <div className="inline-flex gap-1">
        {([1, 2, 3] as const).map((one) => (
          <button
            key={one}
            type="button"
            disabled={action.busy}
            onClick={() => doctor.tier !== one && setTier(doctor.customerId, one)}
            title={doctor.tier === one ? `In Tier ${one}` : `Put in Tier ${one}`}
            className={`size-7 rounded-md text-[12px] font-bold ring-1 ${doctor.tier === one ? "bg-brand text-white ring-brand" : "text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
          >
            {one}
          </button>
        ))}
        {doctor.tier && (
          <button
            type="button"
            disabled={action.busy}
            onClick={() => setTier(doctor.customerId, null)}
            title="Take off my list"
            className="ml-1 rounded-md px-2 text-[11.5px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700"
          >
            Remove
          </button>
        )}
      </div>
    );
  const visitsWord = (doctor: Doctor) =>
    doctor.nextVisit ? `next ${dayLabel(doctor.nextVisit, data.today)}` : doctor.lastVisit ? `last ${dayLabel(doctor.lastVisit, data.today)}` : "never visited";
  const orderWords = (doctor: Doctor) =>
    doctor.lastOrder
      ? `Last order ${dayLabel(doctor.lastOrder, data.today)}${doctor.lastSent ? " (a patient sent)" : ""}${
          doctor.refillOn ? ` · refill ${dayLabel(doctor.refillOn, data.today)}${doctor.refillSet ? " (set by hand)" : ""}` : ""
        }`
      : "No order yet";
  const sub = (doctor: Doctor) => [doctor.prc ? `PRC ${doctor.prc}` : null, doctor.specialty, doctor.city].filter(Boolean).join(" · ");
  const setTier = (customerId: number, next: 1 | 2 | 3 | null) =>
    void action.run(async () => {
      await api("/api/rx/doctors", { method: "POST", body: { customerId, tier: next } });
      await queries.invalidateQueries({ queryKey: ["rx"] });
    });
  const from = `${pathname}${search}`;
  const empty =
    show === "listed" ? (
      tier ? (
        <EmptyState title={`No doctor in Tier ${tier} yet.`}>Put a doctor in Tier {tier} from your list or the doctors of your area.</EmptyState>
      ) : (
        <EmptyState title="No doctor on the list yet">Pick them from the doctors of your area.</EmptyState>
      )
    ) : (
      <EmptyState title="Every doctor of your area is on the list.">Doctors of your area not on the list yet show here.</EmptyState>
    );
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead
        title="My doctors"
        sub={`${plural(listed.length, "doctor")} on my list · Tier 1 seen four times a month, Tier 2 twice, Tier 3 once · the list stays with the seat`}
      >
        {switcher}
      </PageHead>
      <ToChase chase={data.chase ?? []} today={data.today} onDoctor={(one) => setWindow({ key: one.key, name: one.name, hospital: null, way: null })} />
      {/* A tier tile shows that tier's doctors; pressed again, every tier (29 Nov, ?tier=). */}
      <div className="mb-3 grid grid-cols-3 gap-2 sm:gap-3">
        {data.tiers.map((one) => {
          const on = tier === one.tier;
          return (
            <button
              key={one.tier}
              type="button"
              aria-pressed={on}
              onClick={() => pickTier(on ? null : one.tier)}
              className={`${CARD} px-3 py-2.5 text-left sm:px-4 sm:py-3 ${on ? "ring-2 ring-brand" : "hover:bg-slate-50"}`}
            >
              <div className="text-[11px] font-semibold text-slate-500">Tier {one.tier}</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">{one.doctors}</div>
              <div className="text-[11px] text-slate-500">
                {one.visitsDone} of {plural(one.visitsDue, "visit")} done
              </div>
            </button>
          );
        })}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        {(
          [
            ["listed", `On my list (${count(listed.length)})`],
            ["others", `Doctors of my area not listed (${count(others.length)})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setShow(key);
              if (key === "others") pickTier(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${show === key ? "bg-brand text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {label}
          </button>
        ))}
        {tier && (
          <span className="ml-1 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs text-emerald-900">
            Tier {tier} · {plural(shown.length, "doctor")}
            <button type="button" onClick={() => pickTier(null)} className="font-semibold underline underline-offset-2">
              Show every tier
            </button>
          </span>
        )}
      </div>
      <Problem message={action.problem?.message} />
      {/* On a phone, one card a doctor with its tier buttons in reach; the table pushed them off
          the screen and broke the names over three lines (28 Nov, phone check). */}
      <ul className={`${CARD} divide-y divide-slate-100 sm:hidden`}>
        {shown.length === 0 && <li>{empty}</li>}
        {shown.map((doctor) => (
          <li key={doctor.customerId} onClick={openRow(`/customers/${doctor.customerId}`)} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                <Link to={`/customers/${doctor.customerId}`} state={{ from }} className="block text-[14px] font-semibold break-words text-slate-900 hover:underline">
                  {doctor.name}
                </Link>
                <span className="block text-[11.5px] text-slate-500">{sub(doctor)}</span>
              </span>
              <Light doctor={doctor} />
            </div>
            <div className="mt-1 text-[12px] text-slate-600">
              Visits {doctor.tier ? `${doctor.visits}/${doctor.due}` : doctor.visits} · {visitsWord(doctor)}
            </div>
            <WaysBox ways={waysOf(doctor)} month={month} onWay={openWay} />
            <div className="mt-1.5 text-[12px] text-slate-600">{orderWords(doctor)}</div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">Tier</span>
              {tierButtons(doctor)}
            </div>
          </li>
        ))}
      </ul>
      <div className={`${CARD} hidden overflow-x-auto sm:block`}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-2.5">Doctor</th>
              <th className="px-3 py-2.5">Orders</th>
              <th className="px-3 py-2.5 text-right">Visits</th>
              <th className="px-3 py-2.5">{month}: referral · dispense</th>
              <th className="px-3 py-2.5">Last order · refill</th>
              <th className="px-4 py-2.5">Tier</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <tr>
                <td colSpan={6}>{empty}</td>
              </tr>
            )}
            {shown.map((doctor) => {
              const ways = waysOf(doctor);
              // A way's month, and what is not paid yet on it; pressed, his orders on that way.
              const cell = (one: HqDoctor | null, way: DoctorWay) => {
                const value = one?.month;
                const words =
                  value && value.orders > 0 ? (
                    <span title={exactPeso(value.value)}>
                      <b className="text-slate-900">{shortPeso(value.value)}</b> · {plural(value.orders, "order")}
                    </span>
                  ) : (
                    <span className="text-slate-300">—</span>
                  );
                return one ? (
                  <button type="button" onClick={() => openWay(one, way)} className="text-left hover:underline">
                    {words}
                    {one.pending >= 100 && (
                      <span className="font-semibold text-amber-700" title={exactPeso(one.pending)}>
                        {" "}
                        · {shortPeso(one.pending)} not paid yet
                      </span>
                    )}
                  </button>
                ) : (
                  words
                );
              };
              return (
                // The whole row opens the doctor (28 Nov, review); the tier buttons keep their own job.
                <tr key={doctor.customerId} onClick={openRow(`/customers/${doctor.customerId}`)} className="cursor-pointer hover:bg-slate-50/60">
                  <td className="px-4 py-2.5">
                    <Link to={`/customers/${doctor.customerId}`} state={{ from }} className="font-semibold text-slate-900 hover:underline">
                      {doctor.name}
                    </Link>
                    <div className="text-[11.5px] text-slate-500">{sub(doctor)}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <Light doctor={doctor} />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {doctor.tier ? `${doctor.visits}/${doctor.due}` : doctor.visits}
                    <div className="text-[11px] text-slate-400">{visitsWord(doctor)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-[12px] text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-emerald-600" aria-hidden="true" />
                      {cell(ways.referral, "referral")}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-teal-600" aria-hidden="true" />
                      {cell(ways.dispense, "dispense")}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {doctor.lastOrder ? dayLabel(doctor.lastOrder, data.today) : "No order yet"}
                    {doctor.lastOrder && doctor.lastSent && <div className="text-[11px] text-slate-400">a patient sent</div>}
                    {doctor.refillOn && (
                      <div className="text-[11px] text-slate-400">
                        refill {dayLabel(doctor.refillOn, data.today)}
                        {doctor.refillSet ? " (set by hand)" : ""}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5">{tierButtons(doctor)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {window && <History doctor={{ key: window.key, name: window.name, hospital: window.hospital }} way={window.way} onClose={() => setWindow(null)} mine />}
    </div>
  );
}

/** The Country Mentor's field team: each Rx CHC's month so far, lowest coverage first. */
export function RxFieldTable({ data }: { data: RxField }) {
  return (
    <section className={`${CARD} min-w-0 overflow-x-auto`}>
      <header className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
        <h2 className="text-sm font-semibold text-slate-900">Field team (Rx CHCs)</h2>
        <span className="text-xs text-slate-500">This month so far, lowest coverage first · no sales target in the field</span>
      </header>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-2 sm:px-5">Rx CHC</th>
            <th className="px-3 py-2 text-right">Doctors listed</th>
            <th className="px-3 py-2 text-right">Coverage</th>
            <th className="px-3 py-2 text-right">Visits</th>
            <th className="px-3 py-2 text-right">New doctors</th>
            <th className="px-3 py-2 text-right">PAP letters</th>
            <th className="px-4 py-2 text-right">Groups</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.length === 0 && (
            <tr>
              <td colSpan={7}>
                <EmptyState title="No Rx CHC under you yet.">Each Rx CHC under you shows here with their doctors, visits and groups.</EmptyState>
              </td>
            </tr>
          )}
          {data.rows.map((row) => (
            <tr key={row.personId} className="hover:bg-slate-50/60">
              <td className="px-4 py-2.5 sm:px-5">
                <Link to={`/my/score?person=${row.personId}`} className="font-semibold text-slate-900 hover:underline">
                  {row.name}
                </Link>
                <div className="text-[11.5px] text-slate-500">{row.area ?? row.seat}</div>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.listed}</td>
              <td
                className={`px-3 py-2.5 text-right font-semibold tabular-nums ${row.coverage === null ? "text-slate-400" : row.coverage >= 80 ? "text-emerald-700" : "text-rose-700"}`}
              >
                {row.coverage === null ? "No list" : `${row.coverage}%`}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {row.visitsDone}/{row.visitsDue}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.newDoctors}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.papApproved}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">
                {row.groupsEnrolled}
                {row.groupsQuiet > 0 && <div className="text-[11px] text-amber-700">{row.groupsQuiet} quiet</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function RxFieldPage() {
  const query = useQuery({ queryKey: ["rx", "field"], queryFn: () => api<RxField>("/api/rx/field") });
  if (!query.data) return <PageState query={query} what="the field team" />;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHead title="Field team" sub="The Rx CHCs: doctors on their lists, coverage against the 80% gate, visits, new prescribing doctors, PAP letters, care groups" />
      <RxFieldTable data={query.data} />
    </div>
  );
}
