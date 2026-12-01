// Headquarters (Aryan, 27-28 Nov, PLAN 257 and 261): "RX Business, and inside it the main thing, the
// HQs: write them across the top (NCL, SL NORTH, SL SOUTH, CEBU NORTH, CEBU SOUTH, DAVAO, TAFT, EAST
// AVE, RODRIGUEZ, KALAW, ORTIGAS/TMC), a line under each to the person working it. Press the person:
// the doctor referral's and the doctor dispense's data, the doctor's name on top and the hospital they
// work at a little under it. Press the doctor: all their past data, how many orders came from them,
// what happened, how much they took, how much money is pending." Each channel a row of its HQs, as
// the team's sheet has them; no Zoho names on the screen ("we are ending Zoho"). The head makes,
// renames and closes HQs and decides who works each, here (phase 4, PLAN 264, hq-change.tsx).

import type { DoctorHistory, Headquarters, HqDoctor, HqDoctors, HqOnline, RxBusiness } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { exactPeso, monthName, shiftMonth, shortPeso } from "../ceo";
import { useMe } from "../auth";
import { EmptyState } from "../no-results";
import { CARD, Dialog, PageHead, PageState, peso, useOpenOnPress } from "../ui";
import { ON_SITE, useAreasByMap, withHq } from "./hq-name";
import { TONE, toneOf } from "./pace";

const day = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}`;

type Hq = Headquarters["channels"][number]["hqs"][number];
const LEADS = ["team_lead", "manager", "ceo", "admin"];
const TH = "px-3 py-2 text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase";
/** A section's head: what it is, and one line saying what it shows. */
function Head({ title, line }: { title: string; line: string }) {
  return (
    <header className="border-b border-slate-100 px-4 py-3">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-0.5 text-[12px] text-slate-500">{line}</p>
    </header>
  );
}

export function HeadquartersPage() {
  const areasByMap = useAreasByMap();
  const [params, setParams] = useSearchParams();
  const asked = params.get("month") ?? "";
  const query = useQuery({
    queryKey: ["headquarters", asked],
    queryFn: () => api<Headquarters>(`/api/headquarters${asked ? `?month=${asked}` : ""}`),
    placeholderData: (previous) => previous,
  });
  // The HQ open is kept in the address (?hq=), so coming back from an order or a person's page
  // opens it again (28 Nov).
  const picked = Number(params.get("hq")) || null;
  const setPicked = (seatId: number | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (seatId === null) next.delete("hq");
        else next.set("hq", String(seatId));
        return next;
      },
      { replace: true },
    );
  // The doctor whose orders are open: from an HQ's lists (on the way pressed, 29 Nov), or from this
  // month's list under the figures (both ways).
  const [doctor, setDoctor] = useState<{ key: string; name: string; hospital: string | null; way?: DoctorWay | null } | null>(null);
  // Prescription sales' own parts, merged here (Aryan, 28 Nov, PLAN 263): how many doctors wrote this
  // month and how many for the first time, the team's and each HQ's; the top doctors of all HQs.
  const rx = useQuery({ queryKey: ["rx", "business", ""], queryFn: () => api<RxBusiness>("/api/rx/business") });
  const { search } = useLocation();
  const data = query.data;
  if (!data) return <PageState query={query} what="the headquarters" />;
  // A person's page opened from here walks the HQs in this page's order, then the own work, with
  // its Previous / Next, and its way back says "Headquarters" (28 Nov: from Own work it said
  // "Whole business").
  const walk = [...data.channels.flatMap((one) => one.hqs.map((hq) => hq.seatId)), ...(data.own ?? []).map((one) => one.seatId)];
  const current = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 7);
  // Another month keeps the HQ open.
  const goTo = (month: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (month >= current) next.delete("month");
        else next.set("month", month);
        return next;
      },
      { replace: true },
    );
  const arrow = "grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent";
  const count_ = data.channels.reduce((sum, one) => sum + one.hqs.length, 0);
  const byMap = areasByMap;
  // A month gone by is said by its name ("sold in October"); null for this month.
  const monthWord = data.month < current ? (monthName(data.month).split(" ")[0] as string) : null;
  // The month's pace for the HQs' bars: the share of its days gone (a month gone by, all of them).
  const daysIn = new Date(Date.UTC(Number(data.month.slice(0, 4)), Number(data.month.slice(5, 7)), 0)).getUTCDate();
  const pace = Number(data.day.slice(8, 10)) / daysIn;

  return (
    <div className={`mx-auto w-full max-w-6xl space-y-4 ${query.isPlaceholderData ? "opacity-60" : ""}`}>
      <PageHead
        title={byMap ? "Territories" : "Headquarters"}
        sub={
          byMap
            ? "Each person's places on the Territory Map. Press a person for their doctors, or for the Online desk's enquiries (MD Telesales)."
            : "Each HQ and who works it. Press a person for their doctors, or for the Online desk's enquiries (MD Telesales)."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
          {/* Changing the HQs is apart, on its own page (Aryan, 28 Nov, PLAN 31): this page only shows. */}
          {/* In map mode the Territory Map decides the areas (the HQ switch, 30 Nov). */}
          {byMap && (
            <Link to="/places" className={`${CARD} inline-flex h-10 items-center px-3 text-sm font-semibold text-sky-700 hover:bg-slate-50`}>
              Areas are on the Territory Map →
            </Link>
          )}
          {!byMap && data.channels.some((one) => one.canChange) && (
            <Link to="/headquarters/edit" className={`${CARD} inline-flex h-10 items-center px-3 text-sm font-semibold text-emerald-700 hover:bg-slate-50`}>
              Edit HQs
            </Link>
          )}
          <nav aria-label="Month" className={`${CARD} flex items-center p-0.5`}>
            <button type="button" aria-label="Month before" onClick={() => goTo(shiftMonth(data.month, -1))} className={arrow}>
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-32 px-1 text-center text-sm font-semibold text-slate-900">{monthName(data.month)}</span>
            <button type="button" aria-label="Month after" disabled={data.month >= current} onClick={() => goTo(shiftMonth(data.month, 1))} className={arrow}>
              <ChevronRight className="size-4" />
            </button>
          </nav>
          </div>
        }
      />

      {/* The month's doctors: counted for the running month only. */}
      {rx.data && data.month === current && (
        <section aria-label="This month's doctors" className="grid grid-cols-2 gap-3 sm:max-w-md">
          <div className={`${CARD} px-4 py-3`}>
            <p className="text-[12.5px] font-medium text-slate-600">Doctors prescribing</p>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{rx.data.summary.prescribers.toLocaleString("en-PH")}</p>
            <p className="text-[11.5px] text-slate-500">wrote for us this month</p>
          </div>
          <div className={`${CARD} px-4 py-3`}>
            <p className="text-[12.5px] font-medium text-slate-600">New doctors</p>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{rx.data.summary.newPrescribers.toLocaleString("en-PH")}</p>
            <p className="text-[11.5px] text-slate-500">their first order with us this month</p>
          </div>
        </section>
      )}
      {/* Who those doctors are, by name and HQ, one press from the figures (28 Nov, the flow: it took
          up to 11 presses, HQ by HQ). The same doctors the two figures count. */}
      {data.month === current && (data.prescribers ?? []).length > 0 && (
        <Prescribers list={data.prescribers} onDoctor={(one) => setDoctor({ key: one.key, name: one.name, hospital: null })} />
      )}

      {count_ === 0 ? (
        <section className={`${CARD} px-5 py-8 text-center text-sm text-slate-500`}>No headquarters in your team yet.</section>
      ) : (
        data.channels.map((channel) => {
          const chosen = channel.hqs.find((one) => one.seatId === picked) ?? null;
          return (
            <section key={channel.unitId} className={`${CARD} min-w-0`}>
              <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
                <h2 className="text-[17px] font-semibold text-slate-900">
                  {channel.name}
                  {channel.manager && <span className="text-[13px] font-normal text-slate-500"> · Manager: {channel.manager}</span>}
                </h2>
                <span className="text-[12.5px] text-slate-500">
                  {count(channel.hqs.length, "HQ")} · {shortPeso(channel.sold)} sold in {monthName(data.month).split(" ")[0]}
                </span>
              </header>

              <Row hqs={channel.hqs} picked={picked} pace={pace} walk={walk} onPick={(seatId) => setPicked(picked === seatId ? null : seatId)} />

              {chosen?.online ? (
                // MD Telesales' ON SITE people work the Online desk, not doctors (Aryan, 28 Nov).
                <OnlineWork hq={chosen} month={asked} monthWord={monthWord} walk={walk} />
              ) : chosen ? (
                <Doctors
                  hq={chosen}
                  walk={walk}
                  month={asked}
                  monthWord={monthWord}
                  onDoctor={(one, way) => setDoctor({ key: one.key, name: one.name, hospital: one.hospital, way })}
                  // An HQ with no row has no doctor's order this month: 0 (an online seat, 28 Nov).
                  counts={
                    data.month === current && rx.data
                      ? (rx.data.people.find((one) => one.seatId === chosen.seatId) ?? { prescribers: 0, newPrescribers: 0 })
                      : null
                  }
                />
              ) : (
                <p className="border-t border-slate-100 px-5 py-3 text-[12.5px] text-slate-500">
                  {channel.hqs.every((hq) => hq.online) ? "Press a person to see their enquiries." : "Press a person to see their doctors."}
                </p>
              )}
            </section>
          );
        })
      )}

      {/* A lead's own work (Aryan, 28 Nov: "His own line"): what Javed sold himself, no HQ; in the
          page's total as on his Home. */}
      {(data.own ?? []).length > 0 && (
        <section className={`${CARD} min-w-0`}>
          <header className="border-b border-slate-100 px-4 py-3 sm:px-5">
            <h2 className="text-[17px] font-semibold text-slate-900">
              Own work <span className="text-[13px] font-normal text-slate-500">· orders a lead took themselves, no HQ</span>
            </h2>
          </header>
          <ul className="divide-y divide-slate-100">
            {data.own.map((one) => (
              <li key={one.seatId}>
                <Link
                  to={`/my-team/seat/${one.seatId}`}
                  state={{ from: `/headquarters${search}`, walk }}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5"
                >
                  <span className="font-semibold text-slate-900">{one.person ?? "—"}</span>
                  <span className="text-[13px] text-slate-600 tabular-nums" title={exactPeso(one.sold)}>
                    {shortPeso(one.sold)} sold {monthWord ? `in ${monthWord}` : "this month"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rx.data && rx.data.doctors.length > 0 && <TopDoctors data={rx.data} title="Top doctors · all HQs" />}

      {doctor && <History doctor={doctor} way={doctor.way ?? null} onClose={() => setDoctor(null)} />}
    </div>
  );
}

/** A doctor's way with us: the patients they sent (referral) or what they bought (dispense). */
export type DoctorWay = "referral" | "dispense";

/** An HQ's name that may break after a slash ("ORTIGAS/" then "TMC"), never inside a word. */
const slashBreaks = (name: string) =>
  name.split("/").map((part, n, all) => (
    <Fragment key={`${n}-${part}`}>
      {part}
      {n < all.length - 1 && (
        <>
          /<wbr />
        </>
      )}
    </Fragment>
  ));

/** The channel's HQs across, a line from each down to the person working it; under the person, their
 *  page in one press (28 Nov, the flow: it took two, the HQ and then their name). */
function Row({ hqs, picked, onPick, pace, walk }: { hqs: Hq[]; picked: number | null; onPick: (seatId: number) => void; pace: number; walk: number[] }) {
  const half = `${50 / Math.max(1, hqs.length)}%`;
  // The person's page knows its way back here (this HQ and month as they are) and walks the HQs.
  const { search } = useLocation();
  return (
    <div className="overflow-x-auto px-4 pt-5 pb-4 sm:px-5">
      {/* Each column at least as wide as its longest word, so an HQ's name never breaks inside a
          word ("RODRIGUE / Z", "ORTIGAS/T / MC" at 1366, 28 Nov); a name with a slash may break
          after it; a row too wide for the screen slides. */}
      <div className="relative grid gap-2" style={{ gridTemplateColumns: `repeat(${hqs.length}, minmax(min-content, 1fr))` }}>
        {/* The line joining the HQs, from the first one's middle to the last one's. */}
        {hqs.length > 1 && <span className="absolute top-0 h-px bg-slate-300" style={{ left: half, right: half }} aria-hidden="true" />}
        {hqs.map((hq) => {
          const on = picked === hq.seatId;
          return (
            <div key={hq.seatId} className="flex min-w-[84px] flex-col items-center">
              <span className="h-3 w-px bg-slate-300" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onPick(hq.seatId)}
                className={`w-full rounded-xl border px-2 py-2 text-center transition-colors ${on ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                aria-pressed={on}
              >
                <span className="block text-[12.5px] leading-tight font-bold tracking-tight text-slate-900">{slashBreaks(hq.hq)}</span>
                <span className="block text-[11px] text-slate-500 tabular-nums" title={exactPeso(hq.sold)}>
                  {hq.sold ? shortPeso(hq.sold) : "—"}
                </span>
                {/* Its month against its target, in the pace's colour, and the doctors who wrote this
                    month (28 Nov, his plan's point 5). */}
                {hq.target ? (
                  <span className="mt-1 block" title={`${Math.round((hq.sold / hq.target) * 100)}% of ${exactPeso(hq.target)}`}>
                    <span className="block h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                      <span
                        className={`block h-full rounded-full ${TONE[toneOf(hq.sold, hq.target, pace)].bar}`}
                        style={{ width: `${Math.min(100, (hq.sold / hq.target) * 100)}%` }}
                      />
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-slate-500 tabular-nums">{Math.round((hq.sold / hq.target) * 100)}% of target</span>
                  </span>
                ) : null}
                {!hq.online && (
                  <span className="block text-[10.5px] text-slate-500 tabular-nums">
                    {hq.doctorsMonth} doctor{hq.doctorsMonth === 1 ? "" : "s"}
                  </span>
                )}
              </button>
              <span className="h-4 w-px bg-slate-300" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onPick(hq.seatId)}
                className={`w-full rounded-lg px-1.5 py-1.5 text-center text-[12.5px] leading-snug transition-colors ${on ? "bg-emerald-600 font-semibold text-white" : hq.person ? "bg-slate-100 font-medium text-slate-800 hover:bg-slate-200" : "bg-rose-50 font-semibold text-rose-600"}`}
                aria-pressed={on}
              >
                {hq.person ?? "Empty"}
              </button>
              {hq.person && (
                <Link
                  to={`/my-team/seat/${hq.seatId}`}
                  state={{ from: `/headquarters${search}`, walk }}
                  title={`${hq.person}'s page`}
                  className="mt-1 rounded px-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  Page →
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** This month's prescribing doctors by name, each with their HQ (28 Nov, the flow): the very doctors
 *  the two figures above count, the biggest first; a press opens all their orders. */
function Prescribers({ list, onDoctor }: { list: Headquarters["prescribers"]; onDoctor: (one: Headquarters["prescribers"][number]) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 12);
  const fresh = list.filter((one) => one.isNew).length;
  return (
    <section aria-label="Doctors who wrote this month" className={`${CARD} min-w-0`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-slate-100 px-4 py-2.5">
        <h2 className="text-[14px] font-semibold text-slate-900">
          Who wrote this month{" "}
          <span className="font-normal text-slate-500">
            · {count(list.length, "doctor")}, {fresh} new
          </span>
        </h2>
        <p className="text-[12px] text-slate-500">Press a doctor for all their orders</p>
      </header>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((one) => (
          <li key={one.key} className="min-w-0">
            <button type="button" onClick={() => onDoctor(one)} className="flex w-full items-start gap-3 px-4 py-2 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  {/* The name whole (29 Nov, phone: "Dr. Walk T…"); two doctors of one name told
                      apart by their PRC. */}
                  <span className="min-w-0 text-[13px] font-semibold break-words text-slate-900">{one.name}</span>
                  {one.isNew && (
                    <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      New
                    </span>
                  )}
                </span>
                <span className="block text-[11.5px] text-slate-500">{[one.prc ? `PRC ${one.prc}` : null, ...one.hqs].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="shrink-0 text-right text-[12px] tabular-nums">
                <span className="block font-semibold text-slate-900" title={exactPeso(one.value)}>
                  {shortPeso(one.value)}
                </span>
                <span className="block text-slate-500">{count(one.orders, "order")}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-slate-100 px-4 py-2 text-[12.5px] font-semibold text-emerald-700 hover:bg-slate-50">
          Show all {list.length}
        </button>
      )}
    </section>
  );
}

/** The person's doctors: who sent patients (referral) and who bought (dispense). */
function Doctors({
  hq,
  walk,
  month,
  monthWord,
  onDoctor,
  counts,
}: {
  hq: Hq;
  /** The page's HQs in order, for the person's page's Previous / Next. */
  walk: number[];
  month: string;
  /** The month's name for a month gone by; null for this month. */
  monthWord: string | null;
  onDoctor: (doctor: HqDoctor, way: DoctorWay) => void;
  /** This month's doctors of the HQ (the running month only). */
  counts: { prescribers: number; newPrescribers: number } | null;
}) {
  const query = useQuery({
    queryKey: ["headquarters", hq.seatId, "doctors", month],
    queryFn: () => api<HqDoctors>(`/api/headquarters/${hq.seatId}/doctors${month ? `?month=${month}` : ""}`),
  });
  const data = query.data;
  return (
    <div className="border-t border-slate-100 px-4 py-4 sm:px-5">
      <HqHeader
        hq={hq}
        walk={walk}
        monthWord={monthWord}
        more={`${hq.hospitals > 0 ? ` · ${count(hq.hospitals, "hospital")}` : ""}${
          counts ? ` · ${count(counts.prescribers, "doctor")} wrote this month, ${counts.newPrescribers} new` : ""
        }`}
      />
      {!data ? (
        <p className="mt-3 text-[13px] text-slate-500">{query.isError ? "Their doctors couldn't be read." : "Reading their doctors…"}</p>
      ) : (
        <DoctorWays data={data} monthWord={monthWord} onDoctor={onDoctor} />
      )}
    </div>
  );
}

/** An HQ's doctors by the two ways (Doctor referral, Doctor dispense), as Headquarters shows them;
 *  a MedRep's My prescriptions shows the very same for their own HQ (28 Nov, PLAN 31). */
export function DoctorWays({
  data,
  monthWord,
  onDoctor,
}: {
  data: HqDoctors;
  monthWord: string | null;
  /** The doctor pressed, and the way of the list pressed: their window opens on it (29 Nov). */
  onDoctor: (doctor: HqDoctor, way: DoctorWay) => void;
}) {
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <DoctorList
        title="Doctor referral"
        line="Doctors who sent patients to us"
        doctors={data.referral}
        none={data.noDoctor.referral}
        month={data.month}
        monthWord={monthWord}
        onDoctor={(one) => onDoctor(one, "referral")}
      />
      <DoctorList
        title="Doctor dispense"
        line="Doctors who bought from us"
        doctors={data.dispense}
        none={data.noDoctor.dispense}
        month={data.month}
        monthWord={monthWord}
        onDoctor={(one) => onDoctor(one, "dispense")}
      />
    </div>
  );
}

/** A pressed HQ's head: who works it (their page, with its way back here), since when, who did
 *  before, what it sold; `more` adds the panel's own figures. */
function HqHeader({ hq, walk, monthWord, more = "" }: { hq: Hq; walk: number[]; monthWord: string | null; more?: string }) {
  // The person's page, with its way back here (this HQ open, the month in view).
  const { search } = useLocation();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-[15px] font-semibold text-slate-900">
        {hq.hq} ·{" "}
        {hq.person ? (
          <Link to={`/my-team/seat/${hq.seatId}`} state={{ from: `/headquarters${search}`, walk }} className="text-emerald-700 hover:underline">
            {hq.person}
          </Link>
        ) : (
          "Empty"
        )}
      </h3>
      <p className="text-[12px] text-slate-500">
        {hq.person && hq.since ? `Since ${day(hq.since)}` : ""}
        {hq.before.length ? ` · before: ${hq.before.map((one) => one.name).join(", ")}` : ""}
        {` · ${shortPeso(hq.sold)} sold ${monthWord ? `in ${monthWord}` : "this month"}`}
        {more}
      </p>
    </div>
  );
}

const STANDS: Record<HqOnline["latest"][number]["stands"], { word: string; tone: string }> = {
  ordered: { word: "Became an order", tone: "bg-emerald-50 text-emerald-700" },
  open: { word: "Open", tone: "bg-sky-50 text-sky-700" },
  lost: { word: "Lost", tone: "bg-slate-100 text-slate-500" },
};

/** An Online desk HQ (Aryan, 28 Nov: "Javed has two teams: one goes to the hospitals, the other
 *  sits in the office and processes the orders from Facebook Messenger and the website; Mary Jane
 *  and Rachelle do the Online desk's work, no doctor dispense, no doctor referral"): the month's
 *  enquiries and website orders its person took, where they came from, where they stand, the
 *  latest; one that became an order opens it. */
function OnlineWork({ hq, walk, month, monthWord }: { hq: Hq; walk: number[]; month: string; monthWord: string | null }) {
  const query = useQuery({
    queryKey: ["headquarters", hq.seatId, "online", month],
    queryFn: () => api<HqOnline>(`/api/headquarters/${hq.seatId}/online${month ? `?month=${month}` : ""}`),
  });
  const data = query.data;
  const open = useOpenOnPress();
  const when = monthWord ? `in ${monthWord}` : "this month";
  return (
    <div className="border-t border-slate-100 px-4 py-4 sm:px-5">
      {/* The month's enquiries are counted once, in the Online desk box below (28 Nov, review). */}
      <HqHeader hq={hq} walk={walk} monthWord={monthWord} />
      
      {!data ? (
        <p className="mt-3 text-[13px] text-slate-500">{query.isError ? "Their enquiries couldn't be read." : "Reading their enquiries…"}</p>
      ) : (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200">
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="text-[14px] font-semibold text-slate-900">
                Online desk <span className="font-normal text-slate-500">· {count(data.cases, "enquiry", "enquiries")}</span>
              </p>
              <p className="text-[11.5px] text-slate-500">Enquiries and website orders from Messenger, the websites and calls, {when}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 px-3 py-3 sm:grid-cols-4 lg:grid-cols-2">
              <Fact label="Became orders" value={data.ordered.toLocaleString("en-PH")} />
              <Fact label="Still open" value={data.open.toLocaleString("en-PH")} />
              <Fact label="Lost" value={data.lost.toLocaleString("en-PH")} />
              <Fact label="Waiting for a reply now" value={data.waiting.toLocaleString("en-PH")} warn={data.waiting > 0} />
            </div>
            {/* An empty month is said once, under Latest enquiries (28 Nov: it said "No enquiry this
                month" here and "None this month" there). */}
            {data.sources.length > 0 && (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {data.sources.map((one) => (
                  <li key={one.source} className="flex items-baseline justify-between gap-3 px-3 py-2 text-[13px]">
                    <span className="font-medium text-slate-800">{one.label}</span>
                    <span className="text-[12px] text-slate-600 tabular-nums">
                      {count(one.cases, "enquiry", "enquiries")} · {count(one.ordered, "order")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-slate-200">
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="text-[14px] font-semibold text-slate-900">Latest enquiries</p>
              <p className="text-[11.5px] text-slate-500">The newest first; one that became an order opens it</p>
            </div>
            {data.latest.length === 0 ? (
              <p className="px-3 py-3 text-[12.5px] text-slate-500">No enquiry {when}.</p>
            ) : (
              <ul className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
                {data.latest.map((one) => (
                  <li
                    key={one.id}
                    onClick={one.orderId ? open(`/orders/${one.orderId}`) : undefined}
                    className={`flex items-start gap-3 px-3 py-2 ${one.orderId ? "cursor-pointer hover:bg-slate-50" : ""}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900">{one.name}</span>
                      <span className="block truncate text-[11.5px] text-slate-500">
                        {one.label}
                        {one.websiteOrder ? " · website order" : ""} · {day(one.on)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[12px]">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${STANDS[one.stands].tone}`}>
                        {STANDS[one.stands].word}
                      </span>
                      {one.orderId && (
                        <span className="mt-0.5 block text-slate-500 tabular-nums" title={one.value !== null ? exactPeso(one.value) : undefined}>
                          {one.orderCode ?? "Order"}
                          {one.value !== null ? ` · ${shortPeso(one.value)}` : ""}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DoctorList({
  title,
  line,
  doctors,
  none,
  month,
  monthWord,
  onDoctor,
}: {
  title: string;
  line: string;
  doctors: HqDoctor[];
  /** The way's orders with no doctor named: in no row, said at the foot. */
  none: HqDoctors["noDoctor"]["referral"];
  /** The month shown ("2026-11"): its short name before each doctor's month (29 Nov: "Nov ₱491"). */
  month: string;
  monthWord: string | null;
  onDoctor: (doctor: HqDoctor) => void;
}) {
  const short = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
  const [all, setAll] = useState(false);
  const shown = all ? doctors : doctors.slice(0, 10);
  return (
    <div className="rounded-xl border border-slate-200">
      <div className="border-b border-slate-100 px-3 py-2">
        <p className="text-[14px] font-semibold text-slate-900">
          {title} <span className="font-normal text-slate-500">· {count(doctors.length, "doctor")}</span>
        </p>
        <p className="text-[11.5px] text-slate-500">
          {line}, the last 12 months; {monthWord ?? "this month"} on the right
        </p>
      </div>
      {doctors.length === 0 ? (
        <p className="px-3 py-3 text-[12.5px] text-slate-500">None in the last 12 months.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((one) => (
            <li key={one.key}>
              <button type="button" onClick={() => onDoctor(one)} className="flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50">
                {/* The name whole, never cut (29 Nov, phone: "Dr. Walk T…"); the PRC beside it: two
                    doctors of one name are two (one record each). */}
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold break-words text-slate-900">{one.name}</span>
                  {(one.prc || one.hospital) && (
                    <span className="block text-[11.5px] text-slate-500">{[one.prc ? `PRC ${one.prc}` : null, one.hospital].filter(Boolean).join(" · ")}</span>
                  )}
                </span>
                <span className="max-w-[45%] shrink-0 text-right text-[12px] tabular-nums">
                  <span className="block font-semibold text-slate-900" title={exactPeso(one.month.value)}>
                    {one.month.orders ? (
                      <>
                        <span className="font-normal text-slate-500">{short} </span>
                        {shortPeso(one.month.value)} · {count(one.month.orders, "order")}
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                  <span className="block text-slate-500">
                    {shortPeso(one.value)} in 12 months
                    {/* Invoiced and not paid yet (29 Nov, walk-mr2 #6: "pending" read as owed while the
                        doctor's page said nothing owed). */}
                    {/* On a line of its own, so a phone keeps the doctor's name whole (29 Nov: "Dr. / Wal / k"). */}
                    {one.pending >= 100 && <span className="block font-semibold text-amber-700">{shortPeso(one.pending)} not paid yet</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {doctors.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-slate-100 px-3 py-2 text-[12.5px] font-semibold text-emerald-700 hover:bg-slate-50">
          Show all {doctors.length}
        </button>
      )}
      {/* The orders with no doctor named: in no row above, yet in the way's total on the Home. */}
      {none.orders > 0 && (
        <p className="flex items-baseline justify-between gap-3 border-t border-slate-100 px-3 py-2 text-[12px] text-slate-500">
          <span>
            {count(none.orders, "order")} ({shortPeso(none.value)}) with no doctor named
          </span>
          <span className="shrink-0 tabular-nums" title={exactPeso(none.month.value)}>
            {none.month.orders ? `${shortPeso(none.month.value)} · ${count(none.month.orders, "order")}` : "—"}
          </span>
        </p>
      )}
    </div>
  );
}

/** A doctor's whole history in the team: how many orders came from them, what happened to each,
 *  how much they took, and what is still not paid. 29 Nov: it opens on the way pressed (walk-mr2 #7:
 *  the referral row opened both ways' figures), with the other way and both one press away; the
 *  words say what each sum is ("Ordered", "Not paid yet": invoiced and unpaid; what waits for
 *  approval isn't invoiced yet, walk-mr2 #6); on a phone one card an order (the table pushed Value,
 *  What happened and Not paid yet off the screen); a MedRep's every order is his HQ's, said once at
 *  the top, while the head's keeps the HQ on each order. */
export function History({
  doctor,
  onClose,
  mine = false,
  way = null,
}: {
  doctor: { key: string; name: string; hospital: string | null };
  onClose: () => void;
  /** A MedRep's own: the orders through their HQ only. */
  mine?: boolean;
  /** The way of the list pressed: the window opens on it; null opens on all their orders. */
  way?: DoctorWay | null;
}) {
  const query = useQuery({
    queryKey: ["headquarters", "doctor", doctor.key],
    queryFn: () => api<DoctorHistory>(`/api/headquarters/doctor?key=${encodeURIComponent(doctor.key)}`),
  });
  const data = query.data;
  const open = useOpenOnPress();
  const [shown, setShown] = useState<DoctorWay | "all">(way ?? "all");
  const WAY: Record<DoctorHistory["orders"][number]["way"], string> = { dispense: "Dispense", referral: "Referral", other: "Other" };
  // The hospital the list knew, else the one the answer knows (Top doctors doesn't say).
  const hospital = doctor.hospital ?? data?.hospital ?? null;
  const sub = query.isPending
    ? undefined
    : [data?.prc ? `PRC ${data.prc}` : null, hospital ?? "Hospital not known"].filter(Boolean).join(" · ");
  const orders = data ? (shown === "all" ? data.orders : data.orders.filter((one) => one.way === shown)) : [];
  // The orders come newest first: the last is their first order.
  const firstOn = data?.orders[data.orders.length - 1]?.day ?? null;
  // A MedRep's orders are all his HQ's: named once (29 Nov).
  const hqWord = mine ? (data?.orders.find((one) => one.hq)?.hq ?? "your HQ") : "every HQ";
  const value = orders.reduce((sum, one) => sum + one.value, 0);
  const unpaid = orders.reduce((sum, one) => sum + (one.pending >= 100 ? one.pending : 0), 0);
  // This CRM's orders not invoiced yet wait for Management's approval (Zoho's history is history).
  const waiting = orders.filter((one) => one.orderId !== null && one.invoiced === false).reduce((sum, one) => sum + one.value, 0);
  const tabs = data
    ? (
        [
          ["referral", data.referral.orders],
          ["dispense", data.dispense.orders],
          ["all", data.total.orders],
        ] as const
      ).filter(([key, n]) => key === "all" || n > 0 || key === shown)
    : [];
  const hqOf = (order: DoctorHistory["orders"][number]) => (order.hq === ON_SITE && order.person ? withHq(order.hq, order.person) : (order.hq ?? "—"));
  // A card's own amounts to the centavo (29 Nov, the design: "₱215.59 not paid yet").
  const state = (order: DoctorHistory["orders"][number]) =>
    order.orderId !== null && order.invoiced === false
      ? "not invoiced yet"
      : order.pending >= 100
        ? `${peso(order.pending)} not paid yet`
        : order.orderId !== null
          ? "paid"
          : null;
  return (
    <Dialog title={doctor.name} sub={sub} onClose={onClose} wide>
      {!data ? (
        <p className="text-[13px] text-slate-500">{query.isError ? "Their orders couldn't be read." : "Reading their orders…"}</p>
      ) : (
        <div className="space-y-3">
          {firstOn && (
            <p className="text-[12px] text-slate-500">
              All their orders, through {hqWord}, since {day(firstOn)}
              {data.customerId ? (
                <>
                  {" · "}
                  <Link to={`/customers/${data.customerId}`} className="font-semibold text-emerald-700 hover:underline">
                    Their page
                  </Link>
                </>
              ) : null}
            </p>
          )}
          {tabs.length > 1 && (
            <div role="tablist" aria-label="Which orders" className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-1">
              {tabs.map(([key, n]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={shown === key}
                  onClick={() => setShown(key)}
                  className={`rounded-md px-3 py-1 text-[12.5px] ${shown === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {key === "all" ? "All" : WAY[key]} · {n}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Fact label="Orders from them" value={orders.length.toLocaleString("en-PH")} />
            <Fact label="Ordered" value={shortPeso(value)} title={exactPeso(value)} />
            <Fact label="Not paid yet" value={shortPeso(unpaid)} title={exactPeso(unpaid)} warn={unpaid >= 100} />
          </div>
          {(waiting > 0 || unpaid >= 100) && (
            <p className="text-[12.5px] text-slate-600">
              {waiting > 0 && <>{shortPeso(waiting)} of it isn't invoiced yet (waiting for approval)</>}
              {waiting > 0 && unpaid >= 100 && "; "}
              {unpaid >= 100 && <>the {shortPeso(unpaid)} invoiced isn't paid yet</>}.
            </p>
          )}
          <p className="text-[12.5px] text-slate-600">
            Dispense: {count(data.dispense.orders, "order")} · {shortPeso(data.dispense.value)} — Referral: {count(data.referral.orders, "order")} ·{" "}
            {shortPeso(data.referral.value)}
            {data.other.orders > 0 && ` — Other: ${count(data.other.orders, "order")} · ${shortPeso(data.other.value)}`}
          </p>
          {/* On a phone, one card an order with its value and state in sight; each opens its order. */}
          <ul className="max-h-[55dvh] space-y-2 overflow-y-auto sm:hidden">
            {orders.map((order) => (
              <li
                key={`${order.code}-${order.day}`}
                onClick={order.orderId ? open(`/orders/${order.orderId}`) : undefined}
                className={`rounded-lg border border-slate-200 px-3 py-2 ${order.orderId ? "cursor-pointer hover:bg-slate-50" : ""}`}
              >
                <p className="text-[11.5px] text-slate-500">
                  {day(order.day)} ·{" "}
                  {order.orderId ? (
                    <Link to={`/orders/${order.orderId}`} className="font-medium text-emerald-700 hover:underline">
                      {order.code}
                    </Link>
                  ) : (
                    order.code
                  )}{" "}
                  · {WAY[order.way]}
                  {!mine && ` · ${hqOf(order)}`}
                </p>
                <p className="mt-0.5 flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-[13px] font-semibold break-words text-slate-900">{order.buyer ?? "—"}</span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">{peso(order.value)}</span>
                </p>
                <p className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="text-slate-600">{order.status}</span>
                  {state(order) && (
                    <span className={`shrink-0 ${order.pending >= 100 ? "font-semibold text-amber-700" : "text-slate-500"}`}>{state(order)}</span>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <div className="hidden max-h-[55dvh] overflow-auto rounded-lg border border-slate-200 sm:block">
            <table className="w-full text-[12.5px]">
              <thead className="sticky top-0 bg-slate-50 text-left text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Order</th>
                  <th className="px-2 py-2">Bought by</th>
                  {!mine && <th className="px-2 py-2">HQ</th>}
                  <th className="px-2 py-2 text-right">Value</th>
                  <th className="px-2 py-2">What happened</th>
                  <th className="px-2 py-2 text-right">Not paid yet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  // This CRM's order opens when its row is pressed anywhere.
                  <tr
                    key={`${order.code}-${order.day}`}
                    onClick={order.orderId ? open(`/orders/${order.orderId}`) : undefined}
                    className={order.orderId ? "cursor-pointer hover:bg-slate-50" : undefined}
                  >
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-600">{day(order.day)}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {order.orderId ? (
                        <Link to={`/orders/${order.orderId}`} className="font-medium text-emerald-700 hover:underline">
                          {order.code}
                        </Link>
                      ) : (
                        <span className="font-medium">{order.code}</span>
                      )}
                      <span className="block text-[11px] text-slate-500">{WAY[order.way]}</span>
                    </td>
                    <td className="max-w-[11rem] px-2 py-1.5 break-words text-slate-700">{order.buyer ?? "—"}</td>
                    {!mine && <td className="px-2 py-1.5 whitespace-nowrap text-slate-600">{hqOf(order)}</td>}
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{shortPeso(order.value)}</td>
                    <td className="px-2 py-1.5">
                      {order.status}
                      {order.orderId !== null && order.invoiced === false && <span className="block text-[11px] text-slate-500">not invoiced yet</span>}
                    </td>
                    <td className={`px-2 py-1.5 text-right tabular-nums ${order.pending >= 100 ? "font-semibold text-amber-700" : "text-slate-400"}`}>
                      {order.pending >= 100 ? shortPeso(order.pending) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Fact({ label, value, title, warn }: { label: string; value: string; title?: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-[18px] font-semibold tabular-nums ${warn ? "text-amber-700" : "text-slate-900"}`} title={title}>
        {value}
      </p>
    </div>
  );
}

/** The doctors bringing the most in the last 90 days, by way, through which HQ; a press opens all
 *  their orders (a lead's view). Shared with the Rx CHC's own page (My prescriptions). */
export function TopDoctors({ data, compact, title = "Top doctors" }: { data: RxBusiness; compact?: boolean; title?: string }) {
  const me = useMe().data;
  const canOpen = Boolean(me && LEADS.includes(me.role));
  const [all, setAll] = useState(!compact);
  const [open, setOpen] = useState<RxBusiness["doctors"][number] | null>(null);
  const doctors = all ? data.doctors : data.doctors.slice(0, 8);
  return (
    <section className={`${CARD} min-w-0 overflow-x-auto`}>
      <Head
        title={title}
        line={`The doctors bringing the most in the last 90 days: the patients they sent and what they bought.${canOpen ? " Press one for all their orders." : ""}`}
      />
      {data.doctors.length === 0 ? (
        <EmptyState title="No order through a doctor in 90 days.">The doctors bringing the most show here.</EmptyState>
      ) : (
        <table className="w-full min-w-[680px] text-[13px]">
          <thead>
            <tr className="text-left">
              <th className={`${TH} pl-4`}>Doctor</th>
              <th className={TH}>HQ</th>
              <th className={`${TH} text-right`}>Doctor referral</th>
              <th className={`${TH} text-right`}>Doctor dispense</th>
              <th className={`${TH} pr-4`}>Last order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {doctors.map((one) => (
              <tr
                key={one.key}
                className={canOpen ? "cursor-pointer hover:bg-slate-50" : ""}
                onClick={canOpen ? () => setOpen(one) : undefined}
              >
                <td className="px-4 py-2.5">
                  <span className="block font-semibold text-slate-900">{one.name}</span>
                  {(one.specialty || one.city) && (
                    <span className="block text-[11.5px] text-slate-500">{[one.specialty, one.city].filter(Boolean).join(" · ")}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className="block font-medium text-slate-800">{one.hq ?? "—"}</span>
                  {one.seller && <span className="block text-[11.5px] text-slate-500">{one.seller}</span>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums" title={exactPeso(one.referral)}>
                  {one.referral ? <span className="font-semibold text-slate-900">{shortPeso(one.referral)}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums" title={exactPeso(one.dispense)}>
                  {one.dispense ? <span className="font-semibold text-slate-900">{shortPeso(one.dispense)}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-3 py-2.5 pr-4 whitespace-nowrap">{day(one.lastOn)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data.doctors.length > doctors.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-slate-100 px-4 py-2.5 text-[12.5px] font-semibold text-emerald-700 hover:bg-slate-50">
          Show all {data.doctors.length}
        </button>
      )}
      {compact && (
        <Link to="/rx/business" className="block border-t border-slate-100 px-4 py-2.5 text-[12.5px] font-semibold text-emerald-700 hover:bg-slate-50">
          Open prescription sales
        </Link>
      )}
      {open && <History doctor={{ key: open.key, name: open.name, hospital: null }} onClose={() => setOpen(null)} />}
    </section>
  );
}
