// The CRM's Today (PLAN 49, step 3, from ovio's attention, retention and win-back): one page of who
// needs this seller today. First the customers who stopped ordering, each against their own usual
// gap (the "customers to call" list), with a "win them back" call logged right there; then the
// follow-ups due, the calls promised back and the quotations sent with no answer.

import type { CrmToday, Reorders } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { greeting, todayWords } from "../home/home";
import { LogCall } from "../sellers/calls";
import { count, dayLabel, Dialog, PageHead } from "../ui";

type Slipping = "due" | "late" | "at_risk" | "lost";
const SLIPPING: { key: Slipping; label: string; hint: string }[] = [
  { key: "due", label: "Due now", hint: "Past their usual gap: a call now keeps them" },
  { key: "late", label: "Late", hint: "Well past their usual gap" },
  { key: "at_risk", label: "At risk", hint: "Long past it: they may be buying elsewhere" },
  { key: "lost", label: "Lost", hint: "No order for a long time: win them back" },
];

export function CrmTodayPage() {
  const queries = useQueryClient();
  const [state, setState] = useState<Slipping>("due");
  const [calling, setCalling] = useState<{ id: number; name: string } | null>(null);
  const today = useQuery({ queryKey: ["crm", "today"], queryFn: () => api<CrmToday>("/api/crm/today") });
  const slipping = useQuery({
    queryKey: ["customers", "reorders", state],
    queryFn: () => api<Reorders>(`/api/my/reorders?state=${state}`),
  });
  const counts = slipping.data?.counts ?? [];
  const countOf = (key: Slipping) => counts.find((one) => one.state === key)?.customers ?? 0;
  const t = today.data;
  const asOf = t?.today ?? "";

  return (
    <div className="mx-auto max-w-screen-xl space-y-5">
      <PageHead title={`${greeting()}`} sub={`${todayWords()} · who needs you today`} />

      {/* The four counts, each opening its part below. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Count label="Stopped ordering" value={SLIPPING.reduce((sum, one) => sum + countOf(one.key), 0)} href="#win-back" />
        <Count label="Follow-ups due" value={t?.followUps.count ?? 0} href="#follow-ups" />
        <Count label="Calls to make back" value={t?.callsBack.count ?? 0} href="#calls-back" />
        <Count label="Quotations with no answer" value={t?.quotations.count ?? 0} href="#quotations" />
      </div>

      <section id="win-back" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">Win them back</h2>
            <p className="text-[12px] text-slate-500">Customers past their own usual gap between orders. Call, then log what came of it.</p>
          </div>
          <div role="tablist" aria-label="How late" className="flex overflow-hidden rounded-lg border border-slate-300">
            {SLIPPING.map((one) => (
              <button
                key={one.key}
                type="button"
                role="tab"
                aria-selected={state === one.key}
                title={one.hint}
                onClick={() => setState(one.key)}
                className={`h-9 border-l border-slate-300 px-3 text-[13px] font-semibold first:border-l-0 ${
                  state === one.key ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {one.label} <span className="tabular-nums opacity-70">{count(countOf(one.key))}</span>
              </button>
            ))}
          </div>
        </header>
        {slipping.isPending ? (
          <p className="px-4 py-6 text-[13px] text-slate-500">Loading…</p>
        ) : (slipping.data?.rows.length ?? 0) === 0 ? (
          <p className="px-4 py-6 text-[13px] text-slate-500">Nobody here. Good work.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {slipping.data?.rows.slice(0, 12).map((row) => (
              <li key={row.customerId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={`/customers/${row.customerId}`} className="text-[14px] font-semibold text-slate-900 hover:underline">
                    {row.name}
                  </Link>
                  <div className="text-[12px] text-slate-500">
                    Last order {dayLabel(row.lastOn, slipping.data?.today)} · usually every {row.usual} days · {row.since} days since
                    {row.lastItems ? ` · ${row.lastItems}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {row.phone && (
                    <a href={`tel:${row.phone}`} className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] leading-9 font-semibold text-slate-800 hover:bg-slate-50">
                      Call
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setCalling({ id: row.customerId, name: row.name })}
                    className="h-9 rounded-lg bg-slate-900 px-3 text-[13px] font-semibold text-white hover:bg-slate-700"
                  >
                    Log the call
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {(slipping.data?.rows.length ?? 0) > 12 && (
          <div className="border-t border-slate-100 px-4 py-2.5 text-right">
            <Link to="/to-call" className="text-[13px] font-semibold text-slate-700 hover:underline">
              See all {count(countOf(state))}
            </Link>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <Part id="follow-ups" title="Follow-ups due" total={t?.followUps.count ?? 0} empty="No follow-up due." more={{ to: "/field/follow-ups", label: "All follow-ups" }}>
          {t?.followUps.rows.map((one) => (
            <Line key={one.id} to={`/customers/${one.customerId}`} name={one.customer} sub={one.what} when={one.dueOn < asOf ? `Late · was ${dayLabel(one.dueOn, asOf)}` : "Today"} late={one.dueOn < asOf} />
          ))}
        </Part>
        <Part id="calls-back" title="Calls to make back" total={t?.callsBack.count ?? 0} empty="No call promised for today.">
          {t?.callsBack.rows.map((one) => (
            <Line
              key={one.id}
              to={`/customers/${one.customerId}`}
              name={one.customer}
              sub={one.note ?? "Call them back"}
              when={one.dueOn < asOf ? `Late · was ${dayLabel(one.dueOn, asOf)}` : "Today"}
              late={one.dueOn < asOf}
              onCall={() => setCalling({ id: one.customerId, name: one.customer })}
            />
          ))}
        </Part>
        <Part id="quotations" title="Quotations with no answer" total={t?.quotations.count ?? 0} empty="No quotation waiting on them." more={{ to: "/quotations", label: "All quotations" }}>
          {t?.quotations.rows.map((one) => (
            <Line key={one.id} to={`/quotations/${one.id}`} name={one.customer} sub={one.code ?? "Quotation"} when={`Sent ${dayLabel(one.sentOn, asOf)}`} />
          ))}
        </Part>
      </div>

      {calling && (
        <Dialog title={`Log the call: ${calling.name}`} onClose={() => setCalling(null)}>
          <div className="p-5">
            <LogCall
              customer={calling}
              onSaved={() => {
                setCalling(null);
                void queries.invalidateQueries({ queryKey: ["crm"] });
                void queries.invalidateQueries({ queryKey: ["customers"] });
              }}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Count({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <a href={href} className="rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-slate-300">
      <div className="text-[12px] font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{count(value)}</div>
    </a>
  );
}

function Part({
  id,
  title,
  total,
  empty,
  more,
  children,
}: {
  id: string;
  title: string;
  total: number;
  empty: string;
  more?: { to: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 className="text-[14px] font-semibold text-slate-900">{title}</h2>
        <span className="text-[13px] tabular-nums text-slate-500">{count(total)}</span>
      </header>
      {total === 0 ? <p className="px-4 py-5 text-[13px] text-slate-500">{empty}</p> : <ul className="divide-y divide-slate-100">{children}</ul>}
      {more && total > 0 && (
        <div className="border-t border-slate-100 px-4 py-2.5 text-right">
          <Link to={more.to} className="text-[13px] font-semibold text-slate-700 hover:underline">
            {more.label}
          </Link>
        </div>
      )}
    </section>
  );
}

function Line({ to, name, sub, when, late, onCall }: { to: string; name: string; sub: string; when: string; late?: boolean; onCall?: () => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <Link to={to} className="text-[13px] font-semibold text-slate-900 hover:underline">
          {name}
        </Link>
        <div className="truncate text-[12px] text-slate-600">{sub}</div>
        <div className={`text-[11.5px] ${late ? "font-medium text-rose-700" : "text-slate-400"}`}>{when}</div>
      </div>
      {onCall && (
        <button type="button" onClick={onCall} className="h-8 shrink-0 rounded-lg border border-slate-300 px-2.5 text-[12px] font-semibold text-slate-800 hover:bg-slate-50">
          Log the call
        </button>
      )}
    </li>
  );
}
