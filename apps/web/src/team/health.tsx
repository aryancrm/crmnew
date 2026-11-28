// A head's business at a glance, beyond the month's orders (Aryan, 28 Nov: "see how the data we
// already have can look better, what more we can show, and well: Javed's screen first"). His plan's
// points for Javed's Home:
// 1. one row of five numbers, each opening its page: what a day is needed to reach the target,
//    doctors prescribing, field visits, enquiries, money owed (My KPIs above has sold and orders);
// 6. the last six months by the doctor's two ways and the Online desk;
// 7. the doctors: this month and last, new, came back, and who ordered last month and not yet this;
// 8. the field this month, each person: visits, a day, seen as their class asks, the tour plan;
// 9. the Online desk's month: enquiries, first replies in 15 minutes, orders, lost and why;
// 10. the guarantee letters of the team's patients and what the agencies still owe;
// 11. the patients' refills by HQ: late, at risk, lost.

import type {
  FieldReport,
  Reorders,
  RxBusiness,
  SalesVsTarget,
  TeamBoard,
  TeamDoctorsMonth,
  TeamLetters,
  TeamMonths,
  TeamOnlineMonth,
} from "@2mg/api/types";
import type { TeamToday } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, monthShort, shortPeso } from "../ceo";
import { CARD, count, dayLabel, useOpenOnPress } from "../ui";
import { hqName, useHqNames } from "./hq-name";

const LINK = "text-[12px] font-semibold text-brand hover:underline";

/** A number in a box that opens its page, as the CEO's Home figures. */
function Tile({ to, label, value, title, children }: { to: string; label: string; value: string; title?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`${CARD} block min-w-0 px-4 py-3 hover:bg-slate-50`}>
      <span className="block text-[12px] font-medium text-slate-500">{label}</span>
      <span className="mt-1 block truncate text-[22px] font-semibold tracking-tight text-slate-900 tabular-nums" title={title}>
        {value}
      </span>
      <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">{children}</span>
    </Link>
  );
}

/** Point 1: the month at a glance under My KPIs, without what My KPIs says (sold, orders). */
export function HeadGlance({ board }: { board: TeamBoard | undefined }) {
  const target = useQuery({ queryKey: ["team", "sales-vs-target", ""], queryFn: () => api<SalesVsTarget>("/api/team/sales-vs-target") });
  const rx = useQuery({ queryKey: ["rx", "business", ""], queryFn: () => api<RxBusiness>("/api/rx/business") });
  const field = useQuery({ queryKey: ["mr", "team", "today"], queryFn: () => api<TeamToday>("/api/mr/team") });
  const online = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") });
  const t = target.data;
  const left = t ? Math.max(0, t.daysInMonth - t.daysGone) : 0;
  const toDo = t?.total.target ? Math.max(0, t.total.target - t.total.sold) : null;
  return (
    <section aria-label="The month at a glance" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Tile
        to="/sales-vs-target"
        label="To reach the target"
        value={toDo === null ? "No target" : toDo === 0 ? "Reached" : left ? `${shortPeso(toDo / left)} a day` : shortPeso(toDo)}
        title={toDo === null ? undefined : exactPeso(toDo)}
      >
        {t && toDo !== null && toDo > 0 ? (left ? `for ${counted(left, "day")} · ${shortPeso(toDo)} to go` : "to go, the last day") : "Sales vs target"}
      </Tile>
      <Tile to="/headquarters" label="Doctors prescribing" value={rx.data ? count(rx.data.summary.prescribers) : "—"}>
        {rx.data ? `${count(rx.data.summary.newPrescribers)} new this month` : "this month"}
      </Tile>
      <Tile to="/field/report" label="Field visits" value={field.data ? count(field.data.closed.month) : "—"}>
        {field.data ? `this month · ${count(field.data.closed.today)} today` : "this month"}
      </Tile>
      <Tile to="/headquarters" label="Online desk enquiries" value={online.data ? count(online.data.enquiries) : "—"}>
        {online.data ? `${count(online.data.ordered)} became orders · ${count(online.data.waiting)} waiting now` : "this month"}
      </Tile>
      <Tile
        to="/collections"
        label="Money owed"
        value={board ? shortPeso(board.totals.owed) : "—"}
        title={board ? exactPeso(board.totals.owed) : undefined}
      >
        {board ? (board.totals.overdue ? `${shortPeso(board.totals.overdue)} past due` : "Nothing past due") : "by the team's customers"}
      </Tile>
    </section>
  );
}

const WAYS = [
  { key: "referral", colour: "bg-emerald-600", name: "Doctor referral" },
  { key: "dispense", colour: "bg-teal-600", name: "Doctor dispense" },
  { key: "online", colour: "bg-violet-400", name: "Online desk" },
  { key: "others", colour: "bg-slate-300", name: "Others" },
] as const;

/** Point 6: the last six months, by way (orders placed, as "How the month's orders came"). */
export function MonthsCard() {
  const query = useQuery({ queryKey: ["team", "months"], queryFn: () => api<TeamMonths>("/api/team/months") });
  const months = query.data?.months ?? [];
  if (!months.some((one) => one.value > 0)) return null;
  const top = Math.max(...months.map((one) => one.value), 1);
  return (
    <section aria-labelledby="six-months" className={`${CARD} min-w-0 px-4 py-4 sm:px-5`}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="six-months" className="text-base font-semibold text-slate-900">
            The last six months
          </h2>
          <p className="text-[12px] text-slate-500">Orders each month by way; this month so far last</p>
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-slate-600">
          {WAYS.map((way) => (
            <li key={way.key} className="inline-flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${way.colour}`} aria-hidden="true" />
              {way.name}
            </li>
          ))}
        </ul>
      </header>
      <div className="mt-4 grid grid-cols-6 items-end gap-2 sm:gap-4">
        {months.map((one) => (
          <div key={one.month} className="flex min-w-0 flex-col items-center gap-1.5">
            <span className="text-[11.5px] font-semibold text-slate-900 tabular-nums" title={exactPeso(one.value)}>
              {one.value ? shortPeso(one.value) : "—"}
            </span>
            <div className="flex h-32 w-full max-w-14 flex-col-reverse overflow-hidden rounded-md bg-slate-50" title={`${counted(one.orders, "order")}`}>
              {WAYS.map((way) => {
                const value = one[way.key];
                return value > 0 ? (
                  <span
                    key={way.key}
                    className={`block w-full ${way.colour}`}
                    style={{ height: `${(value / top) * 100}%` }}
                    title={`${way.name}: ${exactPeso(value)}`}
                  />
                ) : null;
              })}
            </div>
            <span className="text-[11.5px] text-slate-500">{monthShort(one.month)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** A small figure in a card's row. */
function Small({ label, value, tone = "text-slate-900" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <span className={`block text-lg font-semibold tabular-nums ${tone}`}>{value}</span>
      <span className="block text-[11px] leading-tight text-slate-500">{label}</span>
    </div>
  );
}

function Card({ id, title, link, children }: { id: string; title: string; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${CARD} min-w-0 p-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={id} className="text-sm font-semibold text-slate-900">
          {title}
        </h2>
        {link && (
          <Link to={link.to} className={LINK}>
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Point 7: the doctors this month and last, and who ordered last month and not yet this month. */
export function DoctorsCard() {
  const query = useQuery({ queryKey: ["team", "doctors-month"], queryFn: () => api<TeamDoctorsMonth>("/api/team/doctors-month") });
  const data = query.data;
  if (!data) return null;
  return (
    <Card id="doctors-month" title="Doctors" link={{ to: "/headquarters", label: "Headquarters" }}>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label={`prescribing (last month ${count(data.lastMonth)})`} value={count(data.thisMonth)} />
        <Small label="new this month" value={count(data.newDoctors)} />
        <Small label="came back" value={count(data.cameBack)} />
        <Small label="not yet this month" value={count(data.stopped.length)} tone={data.stopped.length ? "text-amber-700" : "text-slate-900"} />
      </div>
      {data.stopped.length > 0 ? (
        <>
          <p className="mt-3 text-[11.5px] font-semibold tracking-wide text-slate-400 uppercase">Ordered last month, not yet this month</p>
          <ul className="mt-1 divide-y divide-slate-100">
            {data.stopped.map((one) => (
              <li key={`${one.name}-${one.lastOn}`} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-slate-900">{one.name}</span>
                  <span className="text-[11.5px] text-slate-500">
                    {one.hq ? ` · ${one.hq}` : ""} · last {dayLabel(one.lastOn)}
                  </span>
                </span>
                <span className="shrink-0 text-slate-600 tabular-nums" title={exactPeso(one.value)}>
                  {shortPeso(one.value)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-[12px] text-slate-500">Every doctor who ordered last month has ordered again this month.</p>
      )}
    </Card>
  );
}

const PLAN_WORD: Record<string, string> = { draft: "Draft", sent: "Sent", approved: "Approved", returned: "Sent back" };

/** Point 8: the field this month, each person (the Visits report's month, in short). */
export function FieldMonthCard() {
  const query = useQuery({ queryKey: ["field", "report", "month"], queryFn: () => api<FieldReport>("/api/field/report") });
  const { named } = useHqNames();
  const open = useOpenOnPress();
  const data = query.data;
  if (!data || data.people.length === 0) return null;
  const people = [...data.people].sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));
  return (
    <Card id="field-month" title="Field this month" link={{ to: "/field/report", label: "Visits report" }}>
      <p className="mt-0.5 text-[11.5px] text-slate-500">
        {counted(data.totals.done, "visit")} done · {count(data.totals.seenEnough)} of {count(data.totals.customers)} customers seen as their class asks
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[420px] text-[12.5px]">
          <thead>
            <tr className="text-left text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase">
              <th className="py-1.5 pr-2">Person</th>
              <th className="px-2 py-1.5 text-right">Visits</th>
              <th className="px-2 py-1.5 text-right">A day</th>
              <th className="px-2 py-1.5 text-right">Seen enough</th>
              <th className="py-1.5 pl-2">Tour plan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {people.slice(0, 12).map((one) => (
              <tr key={one.personId} onClick={open(`/field/report`)} className="cursor-pointer hover:bg-slate-50">
                <td className="max-w-[12rem] truncate py-1.5 pr-2 font-semibold text-slate-900">{named(one.personId, one.name)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{count(one.done)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{one.perDay || "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {one.customers ? `${count(one.seenEnough)}/${count(one.customers)}` : "—"}
                </td>
                <td className={`py-1.5 pl-2 ${one.plan === "approved" ? "text-emerald-700" : one.plan ? "text-slate-700" : "text-rose-600"}`}>
                  {one.plan ? (PLAN_WORD[one.plan] ?? one.plan) : "Not made"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Point 9: the Online desk's month. */
export function OnlineMonthCard() {
  const query = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") });
  const data = query.data;
  if (!data || data.enquiries === 0) return null;
  const inTime = data.firstReplies ? Math.round((data.inTime / data.firstReplies) * 100) : null;
  return (
    <Card id="online-month" title="Online desk this month" link={{ to: "/headquarters", label: "Headquarters" }}>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label="enquiries" value={count(data.enquiries)} />
        <Small
          label="first replies in 15 min"
          value={inTime === null ? "—" : `${inTime}%`}
          tone={inTime !== null && inTime < 80 ? "text-amber-700" : "text-slate-900"}
        />
        <Small label="became orders" value={count(data.ordered)} />
        <Small label="waiting for a reply" value={count(data.waiting)} tone={data.waiting ? "text-rose-700" : "text-slate-900"} />
      </div>
      <p className="mt-2 text-[12px] text-slate-600">
        {count(data.open)} still open · {count(data.lost)} lost
        {data.lostWhy.length > 0 && <> · {data.lostWhy.map((one) => `${one.reason} ${one.count}`).join(" · ")}</>}
      </p>
    </Card>
  );
}

/** Point 10: the team's guarantee-letter patients and the agencies' money. */
export function LettersCard() {
  const query = useQuery({ queryKey: ["team", "letters"], queryFn: () => api<TeamLetters>("/api/team/letters") });
  const data = query.data;
  if (!data || data.preparing + data.applied + data.letterIn + data.ordered === 0) return null;
  return (
    <Card id="letters" title="Guarantee letters">
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label="papers being readied" value={count(data.preparing)} />
        <Small label="waiting for the letter" value={count(data.applied)} />
        <Small label="letter in, to order" value={count(data.letterIn)} tone={data.letterIn ? "text-amber-700" : "text-slate-900"} />
        <Small label="ordered" value={count(data.ordered)} />
      </div>
      <p className="mt-2 text-[12px] text-slate-600">
        {counted(data.orders, "letter order")} billed {shortPeso(data.billed)} ·{" "}
        <span className={data.due ? "font-semibold text-amber-800" : ""}>{shortPeso(data.due)} still due from the agencies</span>
        {data.claimed ? ` · ${counted(data.claimed, "claim")} sent` : ""}
      </p>
    </Card>
  );
}

/** Point 11: the patients' refills by HQ: late, at risk, lost (the Refills due page's areas). */
export function RefillsCard() {
  const query = useQuery({ queryKey: ["reorders", "late", "home"], queryFn: () => api<Reorders>("/api/my/reorders?state=late") });
  const data = query.data;
  if (!data) return null;
  const of = (state: string) => data.counts.find((one) => one.state === state)?.customers ?? 0;
  const areas = data.areas.filter((one) => one.late + one.atRisk + one.lost > 0).sort((a, b) => b.late + b.atRisk + b.lost - (a.late + a.atRisk + a.lost));
  return (
    <Card id="refills" title="Patients' refills" link={{ to: "/to-call", label: "Refills due" }}>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label="on time" value={count(of("ok"))} />
        <Small label="late" value={count(of("late"))} tone={of("late") ? "text-amber-700" : "text-slate-900"} />
        <Small label="at risk" value={count(of("at_risk"))} tone={of("at_risk") ? "text-orange-700" : "text-slate-900"} />
        <Small label="lost" value={count(of("lost"))} tone={of("lost") ? "text-rose-700" : "text-slate-900"} />
      </div>
      {areas.length > 0 ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {areas.slice(0, 6).map((one) => (
            <li key={one.areaId ?? one.area} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
              <span className="min-w-0 truncate">
                <span className="font-semibold text-slate-900">{one.area.includes("|") ? hqName(one.area, one.seller) : one.area}</span>
                {one.seller && <span className="text-[11.5px] text-slate-500"> · {one.seller}</span>}
              </span>
              <span className="shrink-0 text-[12px] text-slate-600 tabular-nums">
                {one.late} late · {one.atRisk} at risk · {one.lost} lost
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[12px] text-slate-500">No patient is late for a refill.</p>
      )}
    </Card>
  );
}
