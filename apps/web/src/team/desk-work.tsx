// A team that doesn't sell (Supply Chain, Ops & Finance; Management) is shown by its desk work, not
// by sales it never makes: how many orders each person moved on in the days picked, how long they
// took against the step's limit, and how many were late. From the Speed report, narrowed to the
// people sitting in the team.

import type { SpeedReport } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { took } from "../desk/speed";
import { Ring } from "./charts";
import { EmptyState } from "../no-results";

const CARD = "rounded-2xl border border-slate-200 bg-white";
const STEP_WORD: Record<string, string> = {
  management: "Management approval",
  finance: "Finance check & invoice",
  dispatch: "Packing & shipping",
  fix: "Fixing sent-back orders",
  road: "On the road",
};

export function DeskWork({ personIds }: { personIds: number[] }) {
  const [params] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const query = useQuery({
    queryKey: ["speed", from, to],
    queryFn: () => api<SpeedReport>(`/api/speed${from && to ? `?from=${from}&to=${to}` : ""}`),
  });
  const data = query.data;
  if (!data)
    return (
      <div className={`${CARD} p-5 text-sm text-slate-500`}>
        {query.isError ? "Couldn't read the desk work." : "Reading the desk work…"}
      </div>
    );
  const mine = new Set(personIds);
  // The report has a line per person per step; one person working two steps (approving, then
  // packing) is still one person here, with each step inside their card.
  const lines = data.people.filter((person) => mine.has(person.personId));
  const byPerson = new Map<number, typeof lines>();
  for (const line of lines) byPerson.set(line.personId, [...(byPerson.get(line.personId) ?? []), line]);
  const people = [...byPerson.values()]
    .map((steps) => {
      const orders = steps.reduce((sum, step) => sum + step.orders, 0);
      return {
        id: steps[0]!.personId,
        name: steps[0]!.name,
        orders,
        late: steps.reduce((sum, step) => sum + step.late, 0),
        steps: [...steps].sort((a, b) => b.orders - a.orders),
      };
    })
    .sort((a, b) => b.orders - a.orders);
  const limitOf = (step: string) =>
    data.steps.find((one) => one.step === step)?.lateAfterMinutes ?? 60;
  const orders = people.reduce((sum, person) => sum + person.orders, 0);
  const late = people.reduce((sum, person) => sum + person.late, 0);
  const average = orders
    ? lines.reduce((sum, line) => sum + line.avgMinutes * line.orders, 0) / orders
    : 0;

  return (
    <section aria-label="Desk work" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          // Each person's own orders added up, as Speed counts them (29 Nov): an order two of them
          // moved on counts for each.
          ["Orders moved on", String(orders), "each person's own, added up"],
          ["Average time", orders ? took(average) : "—", "an order waited with them"],
          ["Late", String(late), late ? "past the step's limit" : "none past the limit"],
          ["People at a desk", String(people.length), people.length === 1 ? "moved an order on" : "who moved an order on"],
        ].map(([label, value, note]) => (
          <div key={label} className={`${CARD} p-4`}>
            <div className="text-[11px] text-slate-500">{label}</div>
            <div
              className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${label === "Late" && late ? "text-rose-600" : "text-slate-900"}`}
            >
              {value}
            </div>
            <div className="text-[11px] text-slate-400">{note}</div>
          </div>
        ))}
      </div>
      {people.length === 0 ? (
        <div className={CARD}>
          <EmptyState title="Nobody in this team moved an order on in these days.">
            It doesn't sell, so it has no sales figures; its people's work shows here once they act on
            orders.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((person) => {
            const lateShare = person.orders ? person.late / person.orders : 0;
            return (
              <article key={person.id} className={`${CARD} flex flex-col gap-3 p-4`}>
                <header className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900">{person.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {person.orders} order{person.orders === 1 ? "" : "s"} moved on
                      {person.steps.length > 1 ? ` · ${person.steps.length} steps` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div className={`text-xs font-semibold tabular-nums ${person.late ? "text-rose-600" : "text-emerald-700"}`}>
                        {person.late} late
                      </div>
                      <div className="text-[10px] text-slate-400">past the limit</div>
                    </div>
                    <Ring share={lateShare} color={person.late ? "#f43f5e" : "#10b981"} size={44} thickness={6}>
                      <span className="text-[10px] font-semibold text-slate-700">{Math.round(lateShare * 100)}%</span>
                    </Ring>
                  </div>
                </header>
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {person.steps.map((step) => {
                    const limit = limitOf(step.step);
                    const over = step.avgMinutes > limit;
                    return (
                      <li key={step.step}>
                        <Link
                          to={`/speed?step=${step.step}`}
                          className="-mx-2 block rounded-lg px-2 py-2.5 hover:bg-slate-50"
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="truncate text-xs font-medium text-slate-700">
                              {STEP_WORD[step.step] ?? step.step}
                            </span>
                            <span className={`text-base font-semibold tabular-nums ${over ? "text-amber-700" : "text-emerald-700"}`}>
                              {took(step.avgMinutes)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${over ? "bg-amber-400" : "bg-emerald-500"}`}
                              style={{ width: `${Math.min(100, (step.avgMinutes / limit) * 100)}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between text-[10px] text-slate-500 tabular-nums">
                            <span>
                              {step.orders} order{step.orders === 1 ? "" : "s"} · half within {took(step.medianMinutes)}
                              {step.late ? <span className="text-rose-600"> · {step.late} late</span> : null}
                            </span>
                            <span>average of limit {took(limit)}</span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
