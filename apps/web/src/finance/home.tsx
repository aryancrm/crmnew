// Finance Living Overview (modeled on NABHI_FINANCE's Living Overview):
// 1 lead "Needs Finance's action today" card + up to 5 customizable widgets in a zero-gap 4-column
// Bento grid, area tabs (Overview · Receivables · Payables · Cash · Tax), and an "Edit my overview"
// modal persisted per user in localStorage. Every number comes from live CRM, Books, and BIR APIs.

import { OWN } from "@2mg/api/companies";
import type { BooksDashboard, OrderDashboard, OwedGlance } from "@2mg/api/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Landmark,
  Pencil,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { zMoney } from "../books/kinds";
import { useOwnCompanyName } from "../companies";
import { greeting, todayWords } from "../home/home";

export const MAX_WIDGETS = 5;

export type AreaKey = "overview" | "receivables" | "payables" | "cash" | "tax";
export type WidgetKey =
  | "ar"
  | "od"
  | "ap"
  | "cash"
  | "inout"
  | "banks"
  | "went"
  | "ops"
  | "bir_ready"
  | "bir_dl";

export type WidgetMeta = {
  key: WidgetKey;
  label: string;
  area: Exclude<AreaKey, "overview">;
  areaLabel: string;
  wide: boolean;
  description: string;
};

export const WIDGETS: WidgetMeta[] = [
  { key: "ar", label: "Owed by customers (AR)", area: "receivables", areaLabel: "Receivables", wide: false, description: "Current vs overdue receivables and aging buckets" },
  { key: "od", label: "Most overdue customers", area: "receivables", areaLabel: "Receivables", wide: false, description: "Top overdue customer accounts by days late" },
  { key: "ap", label: "Owed to suppliers (AP)", area: "payables", areaLabel: "Payables", wide: false, description: "Current vs overdue vendor bills" },
  { key: "cash", label: "Cash flow", area: "cash", areaLabel: "Cash", wide: true, description: "Month-end closing cash trend with inflow and outflow totals" },
  { key: "inout", label: "Money in vs out", area: "cash", areaLabel: "Cash", wide: true, description: "Monthly income vs operating expense comparison" },
  { key: "banks", label: "Bank & cash balances", area: "cash", areaLabel: "Cash", wide: false, description: "Account balances and unmatched bank statement lines" },
  { key: "went", label: "Where money went", area: "payables", areaLabel: "Payables", wide: false, description: "Top expense categories breakdown" },
  { key: "ops", label: "Reimbursements & Payroll GL", area: "payables", areaLabel: "Payables", wide: false, description: "Open MedRep claims and unposted payroll months" },
  { key: "bir_ready", label: "BIR readiness & TAMP", area: "tax", areaLabel: "Tax", wide: false, description: "Quarter VAT/EWT summary and TAMP withholding audit" },
  { key: "bir_dl", label: "Upcoming BIR deadlines", area: "tax", areaLabel: "Tax", wide: false, description: "Next PH BIR statutory filing dates (0619-E, 1601-C, 1601-EQ, 2550Q)" },
];

export const DEFAULT_PICKS: WidgetKey[] = ["ar", "ap", "cash", "banks", "bir_ready"];
const ALLOWED_KEYS = WIDGETS.map((w) => w.key);
const WIDGET_BY_KEY = Object.fromEntries(WIDGETS.map((w) => [w.key, w])) as Record<WidgetKey, WidgetMeta>;

/** 4-column Bento grid spans (lead card + 0..5 widgets), matching NABHI_FINANCE so there is never an empty hole. */
const LAYOUT: Record<number, ("c1" | "c2" | "c4")[]> = {
  0: ["c4"],
  1: ["c2", "c2"],
  2: ["c2", "c2", "c4"],
  3: ["c2", "c2", "c2", "c2"],
  4: ["c2", "c1", "c1", "c2", "c2"],
  5: ["c2", "c1", "c1", "c2", "c1", "c1"],
};

const SPAN_CLASS: Record<"c1" | "c2" | "c4", string> = {
  c1: "",
  c2: "lg:col-span-2",
  c4: "lg:col-span-2 xl:col-span-4",
};

export function placeWidgets(keys: WidgetKey[]): { lead: "c1" | "c2" | "c4"; items: { key: WidgetKey; span: "c1" | "c2" | "c4" }[] } {
  const limited = keys.slice(0, MAX_WIDGETS);
  const layout = LAYOUT[limited.length] ?? LAYOUT[5]!;
  const spans = layout.slice(1);
  const slots: (WidgetKey | null)[] = new Array(limited.length).fill(null);
  const wideFree = spans.flatMap((sp, idx) => (sp === "c1" ? [] : [idx]));
  const rest: WidgetKey[] = [];
  for (const key of limited) {
    if (WIDGET_BY_KEY[key]?.wide && wideFree.length) slots[wideFree.shift()!] = key;
    else rest.push(key);
  }
  for (let i = 0; i < slots.length; i++) if (!slots[i]) slots[i] = rest.shift()!;
  return {
    lead: layout[0]!,
    items: slots.map((key, idx) => ({ key: key!, span: spans[idx]! })),
  };
}

export const picksKey = (userId: number | string) => `finance-overview-picks:${userId}`;

export function cleanPicks(saved: unknown): WidgetKey[] | null {
  if (!Array.isArray(saved)) return null;
  return saved.filter((k): k is WidgetKey => ALLOWED_KEYS.includes(k as WidgetKey)).slice(0, MAX_WIDGETS);
}

export function readPicks(userId: number | string): WidgetKey[] | null {
  try {
    const raw = window.localStorage.getItem(picksKey(userId));
    return raw ? cleanPicks(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writePicks(userId: number | string, picks: WidgetKey[] | null): void {
  try {
    if (picks) window.localStorage.setItem(picksKey(userId), JSON.stringify(picks));
    else window.localStorage.removeItem(picksKey(userId));
  } catch {
    // Works without storage: preference stays for the open session.
  }
}

type ReadinessLite = {
  from: string;
  to: string;
  taxListsSummary: { outputVatCentavos: number; inputVatCentavos: number; ewtWithheldCentavos: number; cwtWithheldCentavos: number };
  alerts: { key: string; severity: "warn" | "info"; title: string; count: number; detail: string }[];
  missingWithholdingDocs: { id: number }[];
  tampAudit: { status: "ok" | "review"; unwithheldCount: number; unwithheldTotalCentavos: number };
};

type ReimbLite = { rows: { id: number; amount: number }[] };
type PayrollLite = { runs: { month: string; net: number; journalDocId: number | null }[] };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RING = ["#61a644", "#f76831", "#1d9fda", "#f5a524", "#8b5cf6", "#5bc0de"];

const shortPeso = (centavos: number) => {
  const p = Math.abs(centavos) / 100;
  const sign = centavos < 0 ? "-" : "";
  if (p >= 1e9) return `${sign}₱${(p / 1e9).toFixed(1)}B`;
  if (p >= 1e6) return `${sign}₱${(p / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (p >= 1e3) return `${sign}₱${Math.round(p / 1e3)}K`;
  return `${sign}₱${Math.round(p)}`;
};

const todayManila = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());

function upcomingBirDeadlines(todayIso: string): { form: string; label: string; due: string; daysLeft: number }[] {
  const [yStr, mStr, dStr] = todayIso.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const todayMs = Date.UTC(year, month - 1, day);
  const nextOf = (mOffset: number, dueDay: number) => {
    const dt = new Date(Date.UTC(year, month - 1 + mOffset, dueDay));
    return {
      iso: dt.toISOString().slice(0, 10),
      daysLeft: Math.round((dt.getTime() - todayMs) / 86_400_000),
    };
  };
  const nextMonthly = (dueDay: number) => {
    const cur = nextOf(0, dueDay);
    return cur.daysLeft >= 0 ? cur : nextOf(1, dueDay);
  };
  const nextQuarterly = (months: number[], dueDay: number) => {
    for (let y = year; y <= year + 1; y++) {
      for (const m of months) {
        const dt = new Date(Date.UTC(y, m - 1, dueDay));
        const diff = Math.round((dt.getTime() - todayMs) / 86_400_000);
        if (diff >= 0) return { iso: dt.toISOString().slice(0, 10), daysLeft: diff };
      }
    }
    return nextOf(1, dueDay);
  };

  const items = [
    { form: "0619-E", label: "Monthly EWT Remittance", ...nextMonthly(10) },
    { form: "1601-C", label: "Withholding on Compensation", ...nextMonthly(10) },
    { form: "2550Q", label: "Quarterly VAT Return (SLP/SLS)", ...nextQuarterly([1, 4, 7, 10], 25) },
    { form: "1601-EQ", label: "Quarterly EWT Return (QAP)", ...nextQuarterly([1, 4, 7, 10], 30) },
    { form: "1702Q", label: "Quarterly Income Tax (SAWT)", ...nextQuarterly([2, 5, 8, 11], 29) },
  ];
  return items
    .map((i) => ({ form: i.form, label: i.label, due: i.iso, daysLeft: i.daysLeft }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

function BentoCard({
  title,
  subtitle,
  right,
  span,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  span: "c1" | "c2" | "c4";
  children: ReactNode;
}) {
  return (
    <section className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card ${SPAN_CLASS[span]}`}>
      <div className="flex min-h-[46px] items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-[14px] font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="truncate text-[11.5px] text-slate-500">{subtitle}</p>}
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      <div className="flex-1 p-4">{children}</div>
    </section>
  );
}

function EditOverviewModal({
  chosen,
  onSave,
  onReset,
  onClose,
}: {
  chosen: WidgetKey[];
  onSave: (next: WidgetKey[]) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<WidgetKey[]>(chosen);
  const full = draft.length >= MAX_WIDGETS;
  const toggle = (key: WidgetKey) =>
    setDraft((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key].slice(0, MAX_WIDGETS)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-overview-title">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 id="edit-overview-title" className="text-[16px] font-semibold text-slate-900">Edit my overview</h2>
            <p className="text-[12px] text-slate-500">
              Pick up to {MAX_WIDGETS} widgets so your dashboard stays clean on one screen. Everything else stays in the area tabs.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>

        <fieldset className="max-h-[55vh] space-y-1.5 overflow-y-auto px-5 py-3.5" aria-label="Widgets you may show">
          {WIDGETS.map((w) => {
            const on = draft.includes(w.key);
            const disabled = !on && full;
            return (
              <label
                key={w.key}
                className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                  on
                    ? "border-brand/40 bg-brand-tint/40"
                    : disabled
                      ? "cursor-not-allowed border-slate-100 bg-slate-50/70 opacity-55"
                      : "cursor-pointer border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={disabled}
                  onChange={() => toggle(w.key)}
                  className="mt-0.5 size-4 rounded border-slate-300 accent-brand"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-slate-900">{w.label}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">{w.areaLabel}</span>
                  </span>
                  <span className="mt-0.5 block text-[11.5px] text-slate-500">{w.description}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3">
          <p className={`mb-2.5 text-[12px] ${full ? "font-medium text-warn" : "text-slate-600"}`} aria-live="polite">
            {draft.length} of {MAX_WIDGETS} picked.{full ? " That's the limit so it stays uncluttered — untick one to swap." : ""}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onReset();
                onClose();
              }}
              className="text-[12.5px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
            >
              Reset to suggested
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave(draft);
                  onClose();
                }}
                className="h-9 rounded-lg bg-brand px-4 text-[13px] font-medium text-white hover:bg-brand-dark"
              >
                Save overview
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FinanceHome() {
  const me = useMe().data;
  const ownName = useOwnCompanyName();
  const today = todayManila();
  const thisYear = Number(today.slice(0, 4));
  const qStart = `${today.slice(0, 4)}-${String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;

  const [tab, setTab] = useState<AreaKey>("overview");
  const [year, setYear] = useState<number>(thisYear);
  const [editing, setEditing] = useState(false);
  const [picks, setPicksState] = useState<WidgetKey[] | null>(null);

  useEffect(() => {
    if (!me?.id) return;
    setPicksState(readPicks(me.id));
  }, [me?.id]);

  const savePicks = (next: WidgetKey[] | null) => {
    if (me?.id) writePicks(me.id, next);
    setPicksState(next);
  };

  const dash = useQuery({
    queryKey: ["books", "home", year],
    queryFn: () => api<BooksDashboard>(`/api/books/dashboard?year=${year}`),
    placeholderData: keepPreviousData,
  });
  const orders = useQuery({
    queryKey: ["orders", "dashboard"],
    queryFn: () => api<OrderDashboard>("/api/orders/dashboard"),
  });
  const owed = useQuery({
    queryKey: ["finance", "owed", "glance"],
    queryFn: () => api<OwedGlance>("/api/finance/owed/glance"),
  });
  const reimb = useQuery({
    queryKey: ["finance", "reimbursements", "open"],
    queryFn: () => api<ReimbLite>("/api/finance/reimbursements?view=open"),
  });
  const payroll = useQuery({
    queryKey: ["finance", "payroll-gl"],
    queryFn: () => api<PayrollLite>("/api/finance/payroll-gl"),
  });
  const bir = useQuery({
    queryKey: ["books", "bir", "readiness", OWN, qStart, today],
    queryFn: () => api<ReadinessLite>(`/api/books/bir/readiness?company=${OWN}&from=${qStart}&to=${today}`),
  });

  const toConfirm = orders.data?.attention.toConfirm ?? 0;
  const toInvoice = orders.data?.attention.toInvoice ?? 0;
  const ordersWaiting = toConfirm + toInvoice;
  const lateCount = orders.data?.attention.latePayments ?? 0;
  const refundCount = orders.data?.attention.refunds ?? 0;
  const unmatchedBank = useMemo(
    () => (dash.data?.banks ?? []).reduce((sum, b) => sum + (b.uncategorized || 0), 0),
    [dash.data?.banks],
  );
  const openReimb = reimb.data?.rows.length ?? 0;
  const openReimbTotal = useMemo(() => (reimb.data?.rows ?? []).reduce((s, r) => s + r.amount, 0), [reimb.data?.rows]);
  const unpostedPayroll = useMemo(
    () => (payroll.data?.runs ?? []).filter((r) => !r.journalDocId).length,
    [payroll.data?.runs],
  );
  const birAlerts = (bir.data?.missingWithholdingDocs.length ?? 0) + (bir.data?.tampAudit.unwithheldCount ?? 0);

  const areaCounts: Record<AreaKey, number> = {
    overview: ordersWaiting + unmatchedBank + openReimb,
    receivables: ordersWaiting + lateCount + refundCount,
    payables: openReimb + unpostedPayroll,
    cash: unmatchedBank,
    tax: birAlerts,
  };

  const activeKeys: WidgetKey[] =
    tab === "overview"
      ? (picks ?? DEFAULT_PICKS)
      : WIDGETS.filter((w) => w.area === tab).map((w) => w.key);

  const placed = useMemo(() => placeWidgets(activeKeys), [activeKeys]);
  const deadlines = useMemo(() => upcomingBirDeadlines(today), [today]);
  const firstName = me?.name?.split(" ")[0] ?? "Finance";
  const years = [thisYear, thisYear - 1, thisYear - 2];

  const renderWidget = (key: WidgetKey, span: "c1" | "c2" | "c4") => {
    switch (key) {
      case "ar": {
        const cur = dash.data?.receivables.current ?? 0;
        const ov = dash.data?.receivables.overdue ?? 0;
        const total = cur + ov;
        const pct = total ? (cur / total) * 100 : 0;
        const ages = owed.data?.ages;
        return (
          <BentoCard
            key={key}
            title="Owed by customers (AR)"
            subtitle="Unpaid sales invoices"
            span={span}
            right={<Link to="/finance/collect" className="text-[12px] font-medium text-brand-dark hover:underline">Collect</Link>}
          >
            <div className="text-[22px] font-semibold tracking-tight text-slate-900">{zMoney(total)}</div>
            <div className={`mt-2.5 flex h-2 overflow-hidden rounded-full ${total ? "bg-warn" : "bg-slate-200"}`}>
              <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" /> Current: <b className="text-slate-900">{shortPeso(cur)}</b></span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-warn" /> Overdue: <b className="text-warn">{shortPeso(ov)}</b></span>
            </div>
            {ages && (
              <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                <div><div className="text-slate-400">1–30d</div><div className="font-medium text-slate-700">{shortPeso(ages.d30)}</div></div>
                <div><div className="text-slate-400">31–60d</div><div className="font-medium text-slate-700">{shortPeso(ages.d60)}</div></div>
                <div><div className="text-slate-400">60+d</div><div className="font-medium text-bad">{shortPeso(ages.older)}</div></div>
              </div>
            )}
          </BentoCard>
        );
      }

      case "od": {
        const list = (owed.data?.customers ?? []).filter((c) => c.late > 0).slice(0, 5);
        return (
          <BentoCard
            key={key}
            title="Most overdue customers"
            subtitle="Oldest unpaid balances"
            span={span}
            right={<Link to="/finance/collect" className="text-[12px] font-medium text-brand-dark hover:underline">All AR</Link>}
          >
            {list.length === 0 ? (
              <p className="py-4 text-[12.5px] text-slate-500">No overdue customer invoices right now.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-[12.5px]">
                {list.map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                    <Link to={`/customers/${c.id}`} className="min-w-0 truncate font-medium text-slate-800 hover:text-brand-dark hover:underline">
                      {c.name}
                    </Link>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="font-semibold text-bad">{shortPeso(c.late)}</span>
                      <span className="ml-1.5 text-[11px] text-slate-400">{c.oldest}d</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </BentoCard>
        );
      }

      case "ap": {
        const cur = dash.data?.payables.current ?? 0;
        const ov = dash.data?.payables.overdue ?? 0;
        const total = cur + ov;
        const pct = total ? (cur / total) * 100 : 0;
        return (
          <BentoCard
            key={key}
            title="Owed to suppliers (AP)"
            subtitle="Open vendor bills"
            span={span}
            right={
              <Link to="/books/bills/new" className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-dark hover:underline">
                <Plus size={12} /> New bill
              </Link>
            }
          >
            <div className="text-[22px] font-semibold tracking-tight text-slate-900">{zMoney(total)}</div>
            <div className={`mt-2.5 flex h-2 overflow-hidden rounded-full ${total ? "bg-warn" : "bg-slate-200"}`}>
              <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" /> Current: <b className="text-slate-900">{shortPeso(cur)}</b></span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-warn" /> Overdue: <b className="text-warn">{shortPeso(ov)}</b></span>
            </div>
            <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-2.5 text-[12px]">
              <Link to="/books/bills" className="font-medium text-brand-dark hover:underline">All bills & EWT</Link>
              <Link to="/books/paymentsmade" className="text-slate-500 hover:text-slate-800 hover:underline">Payments made</Link>
            </div>
          </BentoCard>
        );
      }

      case "cash": {
        const flow = dash.data?.cashFlow;
        const points = flow
          ? [{ closing: flow.opening, label: "" }, ...flow.months.map((m) => ({ closing: m.closing, label: MONTHS[Number(m.month.slice(5)) - 1] ?? "" }))]
          : [];
        const W = 440;
        const H = 155;
        const pad = { l: 58, r: 10, t: 12, b: 22 };
        const vals = points.map((p) => p.closing);
        const max = Math.max(...vals, 0);
        const min = Math.min(...vals, 0);
        const spanV = max - min || 1;
        const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(points.length - 1, 1);
        const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / spanV;
        const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.closing).toFixed(1)}`).join(" ");
        return (
          <BentoCard
            key={key}
            title={`Cash flow (${year})`}
            subtitle="Month-end bank & cash balance"
            span={span}
            right={<Link to="/books/banking" className="text-[12px] font-medium text-brand-dark hover:underline">Banking</Link>}
          >
            {flow ? (
              <div className="grid gap-3 sm:grid-cols-[1fr_155px]">
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Cash flow ${year}`}>
                  {[0, 0.5, 1].map((k) => {
                    const v = min + spanV * k;
                    return (
                      <g key={k}>
                        <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
                        <text x={pad.l - 5} y={y(v) + 3} textAnchor="end" fontSize="9.5" fill="#64748b">{shortPeso(v)}</text>
                      </g>
                    );
                  })}
                  {points.length > 1 && (
                    <>
                      <path d={`${line} L${x(points.length - 1)},${y(min)} L${x(0)},${y(min)} Z`} fill="#1d9fda" fillOpacity="0.1" />
                      <path d={line} fill="none" stroke="#1d9fda" strokeWidth="1.8" />
                    </>
                  )}
                  {points.map((p, i) => (
                    <g key={i}>
                      <circle cx={x(i)} cy={y(p.closing)} r="2.6" fill="#1d9fda">
                        <title>{`${p.label || "Start"}: ${zMoney(p.closing)}`}</title>
                      </circle>
                      {p.label && i % 2 === 1 && (
                        <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="9.5" fill="#64748b">{p.label}</text>
                      )}
                    </g>
                  ))}
                </svg>
                <div className="flex flex-col justify-center space-y-2 text-right text-[12px]">
                  <div><div className="text-slate-400">Opening</div><div className="font-medium text-slate-700">{shortPeso(flow.opening)}</div></div>
                  <div><div className="text-good">Incoming</div><div className="font-semibold text-good">+{shortPeso(flow.incoming)}</div></div>
                  <div><div className="text-bad">Outgoing</div><div className="font-semibold text-bad">-{shortPeso(flow.outgoing)}</div></div>
                  <div className="border-t border-slate-100 pt-1.5"><div className="text-slate-500">Closing</div><div className="text-[14px] font-semibold text-slate-900">{shortPeso(flow.closing)}</div></div>
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-[12.5px] text-slate-400">Loading cash flow…</p>
            )}
          </BentoCard>
        );
      }

      case "inout": {
        const rows = dash.data?.incomeExpense ?? [];
        const totalIn = rows.reduce((s, r) => s + r.income, 0);
        const totalOut = rows.reduce((s, r) => s + r.expense, 0);
        const max = Math.max(...rows.flatMap((r) => [r.income, r.expense]), 1);
        const W = 440;
        const H = 145;
        const pad = { l: 46, r: 8, t: 8, b: 22 };
        const step = (W - pad.l - pad.r) / Math.max(rows.length, 1);
        const bw = Math.max(4, step * 0.32);
        const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / max;
        return (
          <BentoCard
            key={key}
            title={`Money in vs out (${year})`}
            subtitle="Monthly income vs expense"
            span={span}
            right={<Link to="/books/reports" className="text-[12px] font-medium text-brand-dark hover:underline">P&amp;L</Link>}
          >
            <div className="mb-2 flex flex-wrap gap-4 text-[12px]">
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-good-fill" /> Income: <b className="text-slate-900">{shortPeso(totalIn)}</b></span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-bad-fill" /> Expense: <b className="text-slate-900">{shortPeso(totalOut)}</b></span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Income and expense ${year}`}>
              {[0, 0.5, 1].map((k) => (
                <g key={k}>
                  <line x1={pad.l} x2={W - pad.r} y1={y(max * k)} y2={y(max * k)} stroke="#e2e8f0" />
                  <text x={pad.l - 5} y={y(max * k) + 3} textAnchor="end" fontSize="9.5" fill="#64748b">{shortPeso(max * k)}</text>
                </g>
              ))}
              {rows.map((d, i) => {
                const x0 = pad.l + i * step + (step - bw * 2 - 2) / 2;
                const m = MONTHS[Number(d.month.slice(5)) - 1] ?? "";
                return (
                  <g key={d.month}>
                    <rect x={x0} y={y(d.income)} width={bw} height={H - pad.b - y(d.income)} rx="1.5" fill="#61a644"><title>{`${m} Income: ${zMoney(d.income)}`}</title></rect>
                    <rect x={x0 + bw + 2} y={y(d.expense)} width={bw} height={H - pad.b - y(d.expense)} rx="1.5" fill="#ef4444"><title>{`${m} Expense: ${zMoney(d.expense)}`}</title></rect>
                    <text x={x0 + bw} y={H - 6} textAnchor="middle" fontSize="9" fill="#64748b">{m}</text>
                  </g>
                );
              })}
            </svg>
          </BentoCard>
        );
      }

      case "banks": {
        const banks = (dash.data?.banks ?? []).slice(0, 5);
        return (
          <BentoCard
            key={key}
            title="Bank & cash balances"
            subtitle="Live ledger + statement queue"
            span={span}
            right={<Link to="/books/bankstatement" className="text-[12px] font-medium text-brand-dark hover:underline">Match</Link>}
          >
            {banks.length === 0 ? (
              <p className="py-4 text-[12.5px] text-slate-500">No bank or cash accounts configured yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-[12.5px]">
                {banks.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link to={`/books/accounts/${b.id}`} className="block truncate font-medium text-slate-800 hover:text-brand-dark hover:underline">
                        {b.name}
                      </Link>
                      {b.uncategorized > 0 && (
                        <Link to={`/books/bankstatement?account=${encodeURIComponent(b.name)}`} className="text-[11px] font-medium text-warn hover:underline">
                          {b.uncategorized} unmatched line{b.uncategorized === 1 ? "" : "s"}
                        </Link>
                      )}
                    </div>
                    <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{shortPeso(b.balance)}</span>
                  </li>
                ))}
              </ul>
            )}
          </BentoCard>
        );
      }

      case "went": {
        const top = dash.data?.topExpenses;
        const accounts = top?.accounts.slice(0, 5) ?? [];
        const total = top?.total ?? 0;
        const R = 36;
        const C = 2 * Math.PI * R;
        let offset = 0;
        return (
          <BentoCard
            key={key}
            title="Where money went"
            subtitle={`Top expenses (${year})`}
            span={span}
            right={<Link to="/books/expenses" className="text-[12px] font-medium text-brand-dark hover:underline">Expenses</Link>}
          >
            {!accounts.length ? (
              <p className="py-4 text-[12.5px] text-slate-500">No expenses recorded in {year} yet.</p>
            ) : (
              <div className="flex items-center gap-3">
                <svg viewBox="0 0 96 96" className="size-24 shrink-0" role="img" aria-label="Top expenses">
                  {accounts.map((a, i) => {
                    const part = total ? (a.amount / total) * C : 0;
                    const at = offset;
                    offset += part;
                    return (
                      <circle
                        key={a.account}
                        cx="48"
                        cy="48"
                        r={R}
                        fill="none"
                        stroke={RING[i % RING.length]}
                        strokeWidth="12"
                        strokeDasharray={`${part} ${C - part}`}
                        strokeDashoffset={-at}
                        transform="rotate(-90 48 48)"
                      />
                    );
                  })}
                  <text x="48" y="51" textAnchor="middle" fontSize="10" fontWeight="600" fill="#1e293b">{shortPeso(total)}</text>
                </svg>
                <ul className="min-w-0 flex-1 space-y-1 text-[11.5px]">
                  {accounts.map((a, i) => (
                    <li key={a.account} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: RING[i % RING.length] }} />
                        <span className="truncate text-slate-700">{a.account}</span>
                      </span>
                      <span className="shrink-0 font-medium text-slate-900 tabular-nums">{shortPeso(a.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </BentoCard>
        );
      }

      case "ops":
        return (
          <BentoCard
            key={key}
            title="Reimbursements & Payroll GL"
            subtitle="Internal payouts & postings"
            span={span}
          >
            <div className="space-y-2.5 text-[12.5px]">
              <Link to="/finance/reimbursements" className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-brand/40 hover:bg-brand-tint/30">
                <div>
                  <div className="font-medium text-slate-800">MedRep reimbursements</div>
                  <div className="text-[11px] text-slate-500">{openReimb} open claim{openReimb === 1 ? "" : "s"}</div>
                </div>
                <span className={`font-semibold tabular-nums ${openReimb > 0 ? "text-warn" : "text-good"}`}>
                  {openReimb > 0 ? shortPeso(openReimbTotal) : "Clear"}
                </span>
              </Link>
              <Link to="/finance/payroll" className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-brand/40 hover:bg-brand-tint/30">
                <div>
                  <div className="font-medium text-slate-800">Payroll to Books GL</div>
                  <div className="text-[11px] text-slate-500">Released payroll journals</div>
                </div>
                <span className={`font-semibold tabular-nums ${unpostedPayroll > 0 ? "text-warn" : "text-good"}`}>
                  {unpostedPayroll > 0 ? `${unpostedPayroll} to post` : "Posted"}
                </span>
              </Link>
            </div>
          </BentoCard>
        );

      case "bir_ready": {
        const sum = bir.data?.taxListsSummary;
        const ok = bir.data && birAlerts === 0;
        return (
          <BentoCard
            key={key}
            title="BIR readiness & TAMP"
            subtitle={`Current quarter · ${ownName}`}
            span={span}
            right={<Link to="/books/bir/readiness" className="text-[12px] font-medium text-brand-dark hover:underline">Open</Link>}
          >
            <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-medium ${ok ? "bg-good-tint text-good" : "bg-warn-tint text-warn"}`}>
              {ok ? <ShieldCheck size={16} /> : <AlertTriangle size={16} />}
              <span>
                {ok
                  ? "TAMP EWT & tax checks clear"
                  : `${birAlerts} item${birAlerts === 1 ? "" : "s"} need EWT / tax review`}
              </span>
            </div>
            {sum && (
              <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <dt className="text-[11px] text-slate-500">Output VAT</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">{shortPeso(sum.outputVatCentavos)}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <dt className="text-[11px] text-slate-500">EWT Withheld</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">{shortPeso(sum.ewtWithheldCentavos)}</dd>
                </div>
              </dl>
            )}
          </BentoCard>
        );
      }

      case "bir_dl":
        return (
          <BentoCard
            key={key}
            title="Upcoming BIR deadlines"
            subtitle="PH statutory filing calendar"
            span={span}
            right={<Link to="/books/bir/returns" className="text-[12px] font-medium text-brand-dark hover:underline">Returns</Link>}
          >
            <ul className="divide-y divide-slate-100 text-[12px]">
              {deadlines.slice(0, 4).map((d) => (
                <li key={`${d.form}-${d.due}`} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">{d.form}</span>
                    <span className="ml-1.5 truncate text-slate-500">{d.label}</span>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${d.daysLeft <= 7 ? "bg-bad-tint text-bad" : d.daysLeft <= 15 ? "bg-warn-tint text-warn" : "bg-slate-100 text-slate-600"}`}>
                    {d.daysLeft === 0 ? "Today" : `${d.daysLeft}d`}
                  </span>
                </li>
              ))}
            </ul>
          </BentoCard>
        );
    }
  };

  return (
    <div className="mx-auto max-w-screen-2xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium text-slate-500">{todayWords()} · {ownName}</p>
          <h1 className="mt-0.5 text-[24px] font-semibold tracking-tight text-slate-900">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-0.5 text-[13px] text-slate-500">What needs Finance&apos;s action today.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Dashboard year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-700 outline-none focus:border-brand"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 shadow-xs hover:border-brand/50 hover:bg-brand-tint/30 hover:text-brand-dark"
          >
            <Pencil size={14} aria-hidden="true" />
            Edit my overview
          </button>
        </div>
      </div>

      <nav className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3" aria-label="Finance areas">
        {(
          [
            ["overview", "Overview"],
            ["receivables", "Receivables"],
            ["payables", "Payables"],
            ["cash", "Cash & Banking"],
            ["tax", "Tax & BIR"],
          ] as [AreaKey, string][]
        ).map(([key, label]) => {
          const active = tab === key;
          const badge = areaCounts[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                active
                  ? "bg-brand text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <span>{label}</span>
              {badge > 0 && (
                <span className={`rounded-full px-1.5 py-0.2 text-[11px] font-semibold tabular-nums ${active ? "bg-white/20 text-white" : "bg-warn-tint text-warn"}`}>
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        {/* Lead Card — Always visible so nothing critical gets buried */}
        <section className={`flex flex-col justify-between overflow-hidden rounded-xl border border-brand/25 bg-gradient-to-br from-brand-tint/60 via-white to-white p-5 shadow-card ${SPAN_CLASS[placed.lead]}`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-lg bg-brand text-white">
                  <Landmark size={17} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">Needs attention today</h2>
                  <p className="text-[12px] text-slate-500">Live queues across CRM, Books &amp; BIR</p>
                </div>
              </div>
              {tab === "overview" && (
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
                  {activeKeys.length}/{MAX_WIDGETS} widgets
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { label: "Orders to check", value: ordersWaiting, to: "/finance", warn: ordersWaiting > 0 },
                { label: "Overdue AR", value: lateCount, to: "/finance/collect", warn: lateCount > 0 },
                { label: "Refunds owed", value: refundCount, to: "/returns", warn: refundCount > 0 },
                { label: "Unmatched bank", value: unmatchedBank, to: "/books/bankstatement", warn: unmatchedBank > 0 },
                { label: "Reimbursements", value: openReimb, to: "/finance/reimbursements", warn: openReimb > 0 },
                { label: "BIR EWT review", value: birAlerts, to: "/books/bir/readiness", warn: birAlerts > 0 },
              ].map((kpi) => (
                <Link
                  key={kpi.label}
                  to={kpi.to}
                  className="group rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2 transition-colors hover:border-brand/50 hover:bg-white"
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span className={`text-[19px] font-semibold tabular-nums ${kpi.warn ? "text-slate-900" : "text-good"}`}>
                      {kpi.value}
                    </span>
                    {!kpi.warn && <CheckCircle2 size={13} className="text-good" aria-hidden="true" />}
                  </div>
                  <div className="mt-0.5 truncate text-[11.5px] text-slate-500 group-hover:text-brand-dark">{kpi.label}</div>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3.5">
            <Link to="/finance" className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-3 text-[12.5px] font-medium text-white hover:bg-brand-dark">
              Review orders <ArrowRight size={13} />
            </Link>
            <Link to="/books/bills/new" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-brand/40 hover:text-brand-dark">
              <Plus size={13} /> New bill
            </Link>
            <Link to="/books/paymentsreceived/new" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-brand/40 hover:text-brand-dark">
              Record receipt
            </Link>
            <Link to="/books/bir/returns" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:border-brand/40 hover:text-brand-dark">
              <CalendarClock size={13} /> BIR returns
            </Link>
          </div>
        </section>

        {placed.items.map(({ key, span }) => renderWidget(key, span))}
      </div>

      {editing && (
        <EditOverviewModal
          chosen={picks ?? DEFAULT_PICKS}
          onSave={(next) => savePicks(next)}
          onReset={() => savePicks(null)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
