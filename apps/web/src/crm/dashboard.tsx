// The CRM's dashboard (14 Dec, the developer: "can't we have a dashboard?"; from ovio's seller home):
// four figures (won against the month's target, the open deals, quoted this month, customers kept),
// then the orders of the last twelve months, what to do, the customers' health, the deals by stage,
// the deals closing soon and the latest quotations. Each card opens its own page.

import type { CrmDashboard, DealBoard, Reorders } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { BellRing, FileText, Handshake, type LucideIcon, Target, TrendingUp, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { greeting, todayWords } from "../home/home";
import { count, dayLabel, PageHead, peso } from "../ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthWord = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
/** ₱1.2M, ₱350K: a chart's short money. */
const short = (centavos: number) => {
  const pesos = centavos / 100;
  if (pesos >= 1_000_000) return `₱${(pesos / 1_000_000).toFixed(pesos >= 10_000_000 ? 0 : 1)}M`;
  if (pesos >= 1_000) return `₱${Math.round(pesos / 1_000)}K`;
  return `₱${Math.round(pesos)}`;
};
const STATUS_WORD: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  revise: "To revise",
  accepted: "Accepted",
  ordered: "Ordered",
  refused: "Refused",
};

export function CrmDashboardPage() {
  const dash = useQuery({ queryKey: ["crm", "dashboard"], queryFn: () => api<CrmDashboard>("/api/crm/dashboard") });
  const deals = useQuery({ queryKey: ["crm", "deals", ""], queryFn: () => api<DealBoard>("/api/crm/deals") });
  const health = useQuery({ queryKey: ["customers", "reorders", "due"], queryFn: () => api<Reorders>("/api/my/reorders?state=due") });
  const d = dash.data;
  const b = deals.data;
  const countOf = (state: string) => health.data?.counts.find((one) => one.state === state)?.customers ?? 0;
  const healthy = countOf("ok") + countOf("soon");
  const slipping = countOf("due") + countOf("late");
  const atRisk = countOf("at_risk");
  const lost = countOf("lost");
  const all = healthy + slipping + atRisk + lost;
  const keptPct = all ? Math.round((healthy / all) * 100) : null;
  const won = b?.totals.wonThisMonth ?? 0;
  const target = b?.totals.target ?? null;
  const openCount = b?.stages.reduce((sum, one) => sum + one.count, 0) ?? 0;
  const quoted = d?.quotedThisMonth.amount ?? 0;
  const quotedBefore = d?.quotedLastMonth.amount ?? 0;
  const soon = (b?.stages.flatMap((one) => one.deals.map((deal) => ({ ...deal, stage: one.name }))) ?? [])
    .filter((deal) => deal.expectedOn)
    .sort((x, y) => (x.expectedOn ?? "").localeCompare(y.expectedOn ?? ""))
    .slice(0, 5);

  return (
    <div className="mx-auto max-w-screen-xl space-y-4">
      <PageHead title={greeting()} sub={`${todayWords()} · your customers at a glance`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          icon={Target}
          label="Won this month"
          value={peso(won)}
          note={target ? `${Math.round((won / target) * 100)}% of ${peso(target)} target` : "No target set yet"}
          bar={target ? Math.min(100, Math.round((won / target) * 100)) : undefined}
          to="/crm/deals"
        />
        <Stat icon={Handshake} label="Open deals" value={peso(b?.totals.open ?? 0)} note={`${count(openCount)} deals · ${peso(b?.totals.weighted ?? 0)} likely`} to="/crm/deals" />
        <Stat
          icon={FileText}
          label="Quoted this month"
          value={peso(quoted)}
          note={`${count(d?.quotedThisMonth.count ?? 0)} quotations · ${quotedBefore ? `${quoted >= quotedBefore ? "up" : "down"} from ${short(quotedBefore)} last month` : "none last month"}`}
          to="/quotations"
        />
        <Stat
          icon={Users}
          label="Customers kept"
          value={keptPct === null ? "–" : `${keptPct}%`}
          note={`${count(healthy)} of ${count(all)} ordering as usual`}
          to="/crm/today#win-back"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Orders, last 12 months" icon={TrendingUp} className="lg:col-span-2">
          <MonthBars months={d?.months ?? []} />
        </Card>
        <ToDo data={d} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="My customers" icon={Users} link={{ to: "/crm/today#win-back", label: "Win them back" }}>
          <div className="flex items-center gap-5">
            <Ring pct={keptPct} />
            <div className="flex-1 space-y-2">
              <Bar label="Ordering as usual" value={healthy} of={all} tone="bg-emerald-500" />
              <Bar label="Due or late" value={slipping} of={all} tone="bg-amber-500" />
              <Bar label="At risk" value={atRisk} of={all} tone="bg-orange-500" />
              <Bar label="Lost" value={lost} of={all} tone="bg-red-500" />
            </div>
          </div>
        </Card>
        <Card title="Deals by stage" icon={Handshake} link={{ to: "/crm/deals", label: "All deals" }}>
          {b && openCount > 0 ? (
            <div className="space-y-2.5">
              {b.stages.map((stage) => (
                <Bar key={stage.id} label={stage.name} value={stage.count} of={Math.max(...b.stages.map((one) => one.count), 1)} tone="bg-sky-500" note={peso(stage.amount)} />
              ))}
            </div>
          ) : (
            <Empty>No open deals. Add one on Deals.</Empty>
          )}
        </Card>
        <Card title="Deals closing soon" icon={Target} link={{ to: "/crm/deals", label: "All deals" }}>
          {soon.length ? (
            <ul className="divide-y divide-slate-100">
              {soon.map((deal) => (
                <li key={deal.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-slate-900">{deal.title}</span>
                    <span className="block truncate text-[12px] text-slate-500">
                      {deal.customer} · {deal.stage}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-medium text-slate-900">{short(deal.amount)}</span>
                    <span className={`block text-[11px] ${deal.late ? "font-medium text-red-700" : "text-slate-500"}`}>
                      {deal.late ? "Was due " : "By "}
                      {dayLabel(deal.expectedOn ?? "")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No deals with a day set.</Empty>
          )}
        </Card>
      </div>

      <Card title="My quotations" icon={FileText} link={{ to: "/quotations", label: "All quotations" }}>
        {d && d.quotes.length ? (
          <ul className="divide-y divide-slate-100">
            {d.quotes.map((quote) => (
              <li key={quote.id}>
                <Link to={`/quotations/${quote.id}`} className="flex items-center gap-3 py-2 hover:bg-slate-50">
                  <span className="w-28 shrink-0 text-[12px] text-slate-500">{quote.code ?? "Draft"}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-900">{quote.customer}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">{STATUS_WORD[quote.status] ?? quote.status}</span>
                  <span className="w-24 shrink-0 text-right text-[13px] text-slate-900">{peso(quote.total)}</span>
                  <span className="hidden w-16 shrink-0 text-right text-[12px] text-slate-500 sm:block">{dayLabel(quote.updatedOn, d.today)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No quotations yet.</Empty>
        )}
      </Card>
    </div>
  );
}

export function Stat({ icon: Icon, label, value, note, bar, to }: { icon: LucideIcon; label: string; value: string; note: string; bar?: number; to: string }) {
  return (
    <Link to={to} className="rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-slate-400">
      <div className="flex items-center gap-2 text-[12px] font-medium text-slate-500">
        <Icon size={14} aria-hidden="true" /> {label}
      </div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight text-slate-900 tabular-nums">{value}</div>
      {bar !== undefined && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${bar}%` }} />
        </div>
      )}
      <div className="mt-1 text-[12px] text-slate-500">{note}</div>
    </Link>
  );
}

export function Card({ title, icon: Icon, link, className = "", children }: { title: string; icon: LucideIcon; link?: { to: string; label: string }; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-200 bg-white p-4 ${className}`}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
          <Icon size={15} className="text-slate-500" aria-hidden="true" /> {title}
        </h2>
        {link && (
          <Link to={link.to} className="text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:underline">
            {link.label}
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-slate-500">{children}</p>;
}

function MonthBars({ months }: { months: CrmDashboard["months"] }) {
  const top = Math.max(...months.map((one) => one.amount), 1);
  const total = months.reduce((sum, one) => sum + one.amount, 0);
  if (!months.length) return <Empty>Loading…</Empty>;
  return (
    <div>
      <div className="flex h-44 items-end gap-1.5">
        {months.map((one, at) => {
          const now = at === months.length - 1;
          return (
            <div key={one.month} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${monthWord(one.month)}: ${peso(one.amount)} · ${one.orders} orders`}>
              <span className="text-[10px] text-slate-500 opacity-0 group-hover:opacity-100">{short(one.amount)}</span>
              <div
                className={`w-full rounded-t ${now ? "bg-emerald-600" : "bg-emerald-300"}`}
                style={{ height: `${Math.max(one.amount ? 4 : 1, (one.amount / top) * 100)}%` }}
              />
              <span className={`text-[10px] ${now ? "font-semibold text-slate-800" : "text-slate-500"}`}>{monthWord(one.month)}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-slate-600">
        {peso(total)} in the last 12 months · {count(months.reduce((sum, one) => sum + one.orders, 0))} orders, the old system's included.
      </p>
    </div>
  );
}

function ToDo({ data }: { data: CrmDashboard | undefined }) {
  const [tab, setTab] = useState<"due" | "coming">("due");
  const part = data ? data[tab] : undefined;
  return (
    <Card title="To do" icon={BellRing} link={{ to: "/crm/today", label: "Today" }}>
      <div role="tablist" className="mb-2 inline-flex overflow-hidden rounded-lg border border-slate-300 text-[12px]">
        {(
          [
            ["due", "Due now", data?.due.count ?? 0],
            ["coming", "Next 2 weeks", data?.coming.count ?? 0],
          ] as const
        ).map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`h-7 px-2.5 font-medium ${tab === key ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {label} · {n}
          </button>
        ))}
      </div>
      {part && part.rows.length ? (
        <ul className="divide-y divide-slate-100">
          {part.rows.map((one) => (
            <li key={one.id} className="py-2">
              <Link to={`/customers/${one.customerId}`} className="block hover:underline">
                <span className="block truncate text-[13px] font-medium text-slate-900">{one.what}</span>
              </Link>
              <span className="block truncate text-[12px] text-slate-500">
                {one.customer} · {data && one.dueOn < data.today ? <span className="font-medium text-red-700">was due {dayLabel(one.dueOn)}</span> : dayLabel(one.dueOn)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{tab === "due" ? "Nothing due. Good work." : "Nothing planned for the next 2 weeks."}</Empty>
      )}
    </Card>
  );
}

function Ring({ pct }: { pct: number | null }) {
  const filled = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <figure className="relative size-28 shrink-0" aria-label={pct === null ? "No customers yet" : `${pct}% kept`}>
      <svg viewBox="0 0 44 44" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="22" cy="22" r="18" fill="none" stroke="#e2e8f0" strokeWidth="4" />
        {filled > 0 && <circle cx="22" cy="22" r="18" fill="none" stroke="#10b981" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(filled / 100) * 113.1} 113.1`} />}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span className="text-[22px] font-semibold text-slate-900 tabular-nums">{pct === null ? "–" : `${pct}%`}</span>
        <span className="text-[11px] text-slate-500">kept</span>
      </figcaption>
    </figure>
  );
}

function Bar({ label, value, of, tone, note }: { label: string; value: number; of: number; tone: string; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-slate-700">{label}</span>
        <span className="text-slate-500">
          <b className="font-semibold text-slate-900">{count(value)}</b>
          {note ? ` · ${note}` : ""}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${of ? Math.round((value / of) * 100) : 0}%` }} />
      </div>
    </div>
  );
}
