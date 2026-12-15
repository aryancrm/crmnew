// Field's Dashboard (PLAN 50, 14 Dec 2026): the field's four KPIs this month (calls a field day,
// coverage and frequency, tour plan kept, sales from their area), today's route, who on their list
// isn't seen yet, the samples in hand; a lead's or head's field people side by side.

import type { FieldDashboard, FieldKpi } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, Gauge, Gift, MapPin, Route, Target, Users, UserX } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Card, Empty, Stat } from "../crm/dashboard";
import { greeting, todayWords } from "../home/home";
import { useMe } from "../auth";
import { PageHead } from "../ui";
import { PlacesToVisit } from "./places-to-visit";

const FOUR = ["calls", "coverage", "tour", "area"] as const;
const ICON = { calls: CalendarCheck, coverage: Users, tour: Route, area: Target } as const;
const STOP_WORD = { planned: "Planned", done: "Done", skipped: "Skipped" } as const;
const STOP_TONE = { planned: "bg-slate-100 text-slate-700", done: "bg-emerald-50 text-emerald-700", skipped: "bg-amber-50 text-amber-700" } as const;

const shown = (kpi: Pick<FieldKpi, "value" | "unit"> | undefined) =>
  kpi?.value === null || kpi?.value === undefined ? "—" : kpi.unit === "%" ? `${Math.round(kpi.value)}%` : kpi.value.toFixed(1);
const cell = (value: number | null, unit: "%" | "count") => (value === null ? "—" : unit === "%" ? `${Math.round(value)}%` : value.toFixed(1));

export function FieldDashboardPage() {
  const dash = useQuery({ queryKey: ["field", "dashboard"], queryFn: () => api<FieldDashboard>("/api/field/dashboard") });
  const d = dash.data;
  const me = useMe().data;
  const kpi = (key: string) => d?.mine?.kpis.find((one) => one.key === key);
  const frequency = kpi("frequency");

  return (
    <div className="mx-auto max-w-screen-xl space-y-4">
      <PageHead title={greeting()} sub={`${todayWords()} · your field work this month`} />

      {d?.mine && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {FOUR.map((key) => {
            const one = kpi(key);
            const bar = one?.value === null || one?.value === undefined ? undefined : one.unit === "%" ? Math.min(100, one.value) : Math.min(100, (one.value / 8) * 100);
            return (
              <Stat
                key={key}
                icon={ICON[key]}
                label={one?.label.split(" · ")[0] ?? key}
                value={shown(one)}
                bar={bar}
                note={key === "coverage" && frequency ? `${one?.note ?? ""} · seen as often as asked ${shown(frequency)}` : (one?.note ?? "")}
                to={key === "area" ? "/my/score" : key === "tour" ? "/field/plan" : "/visits"}
              />
            );
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Today's route" icon={MapPin} link={{ to: "/field", label: "My day" }} className="lg:col-span-2">
          {!d ? (
            <Empty>Loading…</Empty>
          ) : d.today.stops.length === 0 ? (
            <Empty>No visit planned today. Plan your stops in the tour plan.</Empty>
          ) : (
            <>
              <p className="mb-2 text-[12px] text-slate-500">
                {d.today.done} done · {d.today.planned} left{d.today.skipped ? ` · ${d.today.skipped} skipped` : ""}
              </p>
              <ul className="divide-y divide-slate-100">
                {d.today.stops.map((stop) => (
                  <li key={stop.id} className="flex items-center justify-between gap-3 py-2">
                    <Link to={`/customers/${stop.customerId}`} className="truncate text-[13px] font-medium text-slate-900 hover:underline">
                      {stop.customer}
                    </Link>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STOP_TONE[stop.status]}`}>{STOP_WORD[stop.status]}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Field score" icon={Gauge} link={{ to: "/my/score", label: "My score" }}>
            {d?.mine ? (
              <>
                <div className="text-[28px] font-semibold tracking-tight text-slate-900 tabular-nums">
                  {d.mine.total}
                  <span className="text-[14px] font-normal text-slate-500"> of {d.mine.max}</span>
                </div>
                <ul className="mt-2 space-y-1 text-[12px] text-slate-600">
                  {d.mine.kpis.map((one) => (
                    <li key={one.key} className="flex justify-between gap-2">
                      <span className="truncate">{one.label.split(" · ")[0]}</span>
                      <span className="shrink-0 tabular-nums">
                        {shown(one)} · {one.weight ? `${one.points ?? 0}/${one.weight}` : "not weighed"}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Empty>No field days of your own this month.</Empty>
            )}
          </Card>
          <Card title="Samples & gifts in hand" icon={Gift} link={{ to: "/me/samples", label: "Open" }}>
            <p className="text-[13px] text-slate-700">
              {d ? `${d.samples.pieces} piece${d.samples.pieces === 1 ? "" : "s"} of ${d.samples.medicines} medicine${d.samples.medicines === 1 ? "" : "s"}` : "…"}
            </p>
          </Card>
        </div>
      </div>

      {d && me && <PlacesToVisit data={d} me={{ id: me.id, name: me.name }} />}

      <Card title="Not seen yet this month" icon={UserX} link={{ to: "/field/plan", label: "Tour plan" }}>
        {!d ? (
          <Empty>Loading…</Empty>
        ) : d.notSeen.count === 0 ? (
          <Empty>Everyone on your list has been seen this month.</Empty>
        ) : (
          <>
            <p className="mb-2 text-[12px] text-slate-500">
              {d.notSeen.count} on your list not seen yet{d.notSeen.count > d.notSeen.customers.length ? `; the ${d.notSeen.customers.length} asked most often first` : ""}
            </p>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {d.notSeen.customers.map((one) => (
                <li key={one.id} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5">
                  <Link to={`/customers/${one.id}`} className="truncate text-[13px] text-slate-900 hover:underline">
                    {one.name}
                  </Link>
                  <span className="shrink-0 text-[11px] text-slate-500">{one.asks}× a month</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {d?.team && (
        <Card title="My team in the field" icon={Users} link={{ to: "/field/team", label: "Team today" }}>
          {d.team.length === 0 ? (
            <Empty>No field people under you.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] font-medium text-slate-500">
                    <th className="py-2 pr-3">Person</th>
                    <th className="py-2 pr-3 text-right">Calls a field day</th>
                    <th className="py-2 pr-3 text-right">Coverage</th>
                    <th className="py-2 pr-3 text-right">Frequency</th>
                    <th className="py-2 pr-3 text-right">Tour plan kept</th>
                    <th className="py-2 pr-3 text-right">Sales from their area</th>
                    <th className="py-2 text-right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {d.team.map((one) => (
                    <tr key={one.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3">
                        <Link to={`/visits?person=${one.id}`} className="font-medium text-slate-900 hover:underline">
                          {one.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{cell(one.calls, "count")}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{cell(one.coverage, "%")}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{cell(one.frequency, "%")}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{cell(one.tour, "%")}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{cell(one.area, "%")}</td>
                      <td className="py-2 text-right tabular-nums">
                        {one.total}/{one.max}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.teamMore > 0 && <p className="mt-2 text-[12px] text-slate-500">And {d.teamMore} more: see Visit reports.</p>}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
