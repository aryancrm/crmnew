// Sales performance (18 Nov 2026, the B2B team's end-of-day Excel, made here from the ERP's own
// invoices and calls): any day or days; the revenue against target (VAT-exclusive), TLB (different
// SKUs), billing efficiency (different customers), the calls, the channels ranked with their share,
// and the daily sales by salesperson and by channel. Weeks are fixed (1st–7th, 8th–14th, …). One
// press downloads it as their Excel file. A MedRep sees their own row, a lead their team, the CEO,
// Management and the Admin everyone (and can narrow it to one channel).

import type { SalesPerformance } from "@2mg/api/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, TrendingUp } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { counted } from "../ceo";
import { EmptyState } from "../no-results";
import { TeamSwitch, useTeamUnit, useTeamUnitName, withUnit } from "../team/switch";
import { useHqNames } from "../team/hq-name";
import { CARD, PageHead, PageState } from "../ui";
import { STRIP } from "../home/figures";

const todayIn = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const peso = (centavos: number | null) => (centavos === null ? "—" : `₱${Math.round(centavos / 100).toLocaleString("en-PH")}`);
const count = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-PH"));
const dayHead = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  return date.toLocaleDateString("en-PH", { day: "numeric", month: "short", timeZone: "UTC" });
};

function Pct({ value }: { value: number | null }) {
  if (value === null) return <span className="text-slate-400">—</span>;
  const tone = value >= 75 ? "bg-emerald-100 text-emerald-800" : value >= 50 ? "bg-yellow-100 text-yellow-800" : value >= 25 ? "bg-orange-100 text-orange-800" : "bg-rose-100 text-rose-800";
  return <span className={`inline-block min-w-16 rounded-md px-2 py-0.5 text-center font-semibold tabular-nums ${tone}`}>{value.toFixed(2)}%</span>;
}

function Bar({ value }: { value: number | null }) {
  const width = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-brand" style={{ width: `${width}%` }} />
    </div>
  );
}

/** A table with Zoho-like headings, a person per row and the Grand Total in red at the foot. A row
 *  with `opens` opens its page pressed anywhere (28 Nov). */
function Table({
  title,
  head,
  rows,
  foot,
  blueHead = false,
  opens,
}: {
  title: string;
  head: string[];
  rows: React.ReactNode[][];
  /** The Grand Total's row; none on a seller's own report, where it would repeat his one row (29 Nov). */
  foot: React.ReactNode[] | null;
  opens?: (((event: React.MouseEvent) => void) | null)[];
  /** The header in the portal's blue with white words (the daily tables, Aryan 27 Nov). */
  blueHead?: boolean;
}) {
  return (
    <section className={`${CARD} mb-5 overflow-hidden`}>
      <h2 className="border-b border-slate-100 px-4 py-2.5 text-[15px] font-medium text-slate-900">{title}</h2>
      <div className="overflow-x-auto [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]">
        <table className={`w-full min-w-[640px] text-[13px] ${blueHead ? "blue-head" : ""}`}>
          <thead className="text-[12px] text-slate-400">
            <tr>
              {head.map((h, at) => (
                <th key={h + at} className={`px-3 py-2 font-semibold whitespace-nowrap ${at === 0 ? "text-left" : "text-right"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, r) => (
              <tr
                key={r}
                onClick={opens?.[r] ?? undefined}
                className={`border-t border-slate-100 hover:bg-slate-50/60 ${opens?.[r] ? "cursor-pointer" : ""}`}
              >
                {cells.map((cell, c) => (
                  <td key={c} className={`px-3 py-2 tabular-nums ${c === 0 ? "font-medium text-slate-900" : "text-right"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={head.length}>
                  <EmptyState title="Nothing in these days.">Pick other days to see the figures for them.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
          {foot && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-lime-50/60 font-medium text-red-700">
                {foot.map((cell, c) => (
                  <td key={c} className={`px-3 py-2 tabular-nums ${c === 0 ? "" : "text-right"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}

const PRESETS = (today: string) => {
  // "This week" runs from Monday (29 Nov, the walk: on Sunday the 29th it showed that one day, while
  // Team today and the Visits report counted Mon 23 – Sun 29): a week is Monday to Sunday everywhere.
  // The tables' W1–W5 stay the B2B sheet's fixed weeks (1st–7th…, Aryan, 18 Nov).
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const weekStart = shift(today, -((weekday + 6) % 7));
  const lastMonthEnd = shift(`${today.slice(0, 7)}-01`, -1);
  return [
    { key: "today", label: "Today", from: today, to: today },
    { key: "yesterday", label: "Yesterday", from: shift(today, -1), to: shift(today, -1) },
    { key: "week", label: "This week", from: weekStart, to: today },
    { key: "month", label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { key: "last", label: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
  ];
};
const LINES = ["B2B", "RX", "HOSP", "BID", "CLIDP", "TELESALES", "B2C", "MT"];

export function SalesPerformancePage() {
  const today = todayIn();
  const [params, setParams] = useSearchParams();
  const from = params.get("from") ?? `${today.slice(0, 7)}-01`;
  const to = params.get("to") ?? today;
  const channel = params.get("channel") ?? "";
  const tab = params.get("tab") ?? "values";
  const unit = useTeamUnit();
  // The team picked on the switch, in the page's first line (it said "the whole company" on HOSP's).
  const unitName = useTeamUnitName();
  const qs = new URLSearchParams({ from, to, ...(channel ? { channel } : {}), ...(unit ? { unit } : {}) });
  const query = useQuery({
    queryKey: ["sales-performance", qs.toString()],
    queryFn: () => api<SalesPerformance>(`/api/sales-performance?${qs}`),
    placeholderData: keepPreviousData,
  });
  const r = query.data;
  // Each seller by their HQ first ("TAFT · Marwin Dy", 28 Nov, PLAN 31), never the hub's "RX | Marwin
  // Dy"; one tied to no HQ keeps the hub's words.
  const { hqOf } = useHqNames();
  const seller = (row: { key: string; name: string; channel: string }) => {
    const hq = row.key.startsWith("P") ? hqOf(Number(row.key.slice(1))) : null;
    return hq ? `${hq} · ${row.name}` : `${row.channel} | ${row.name}`;
  };
  const set = (next: Record<string, string | null>) => {
    const out = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? out.set(k, v) : out.delete(k);
    setParams(out);
  };
  // A person's row opens their page (28 Nov, Aryan's "Yes, start"), as Sales vs target's rows do:
  // pressed anywhere, knowing its way back here, its Previous / Next walking these rows in their
  // order. In the Sales calls tab a person's row opens Calls for them and these days. A seller's own
  // report (no team page behind it) stays as it was.
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const here = `${pathname}${search}`;
  const opensRows = Boolean(r && r.scope !== "self");
  const me = useMe().data;
  const pressed = (to: string, state?: { from: string; walk: number[] }) => (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, label")) return;
    if (window.getSelection()?.toString()) return;
    navigate(to, state ? { state } : undefined);
  };
  // A person's page (/my-team/seat) is the CEO's, the Admin's, HR's and their own lead's or head's;
  // Management reads everyone's row here but not that page (20 Dec walk: its 67 names opened blank).
  const opensSeat = opensRows && !!me && ["ceo", "admin", "hr", "team_lead", "manager"].includes(me.role);
  const seatOf = (key: string) => (opensSeat ? r?.seatOf[key] : undefined);
  /** A table's person rows: the name a link to their page, and each row's press. */
  const personRows = (list: { key: string; name: string; channel: string }[]) => {
    const walk = [...new Set(list.flatMap((x) => (seatOf(x.key) ? [seatOf(x.key) as number] : [])))];
    return {
      name: (x: { key: string; name: string; channel: string }) => {
        const seat = seatOf(x.key);
        return seat ? (
          <Link to={`/my-team/seat/${seat}`} state={{ from: here, walk }} className="hover:underline">
            {seller(x)}
          </Link>
        ) : (
          seller(x)
        );
      },
      opens: list.map((x) => {
        const seat = seatOf(x.key);
        return seat ? pressed(`/my-team/seat/${seat}`, { from: here, walk }) : null;
      }),
    };
  };
  const callsOf = (key: string) =>
    opensRows && key.startsWith("P") ? withUnit(`/calls?${new URLSearchParams({ person: key.slice(1), from, to })}`, unit) : null;
  const weekHeads = r?.weeks.map((w) => w.label) ?? [];
  // A seller's own report (29 Nov, the walk: for one MedRep the Channels, Daily and Grand Total only
  // repeated his one row): no Grand Total, no Channels (his one channel), Daily his days alone, and
  // TLB and Billing efficiency list what is behind them, his medicines and the customers billed.
  const own = r?.scope === "self";
  const foot = (cells: React.ReactNode[]) => (own ? null : cells);
  const tabs: [string, string][] = [
    ["values", "Revenue"],
    ["tlb", own ? "TLB · my medicines" : "TLB"],
    ["billing", own ? "Billing efficiency · my customers" : "Billing efficiency"],
    ["calls", "Sales calls"],
    ...(own ? [] : ([["channels", "Channels"]] as [string, string][])),
    ["daily", "Daily"],
  ];
  return (
    <div>
      <PageHead
        title={
          <span className="flex items-center gap-2">
            <TrendingUp className="size-6 text-brand" /> Sales performance
          </span>
        }
        sub={r ? `${from === to ? dayHead(from) : `${dayHead(from)} – ${dayHead(to)}`} · before VAT · ${unitName ?? (r.scope === "company" ? (r.channel ? r.channel : "the whole company") : r.scope === "team" ? "your team" : "you")}` : undefined}
      >
        {/* The periods in our tabs, the dates after them, on one line (Aryan, 27 Nov); it scrolls
            sideways on a narrow screen rather than wrapping. */}
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto [scrollbar-width:none]">
          <div role="tablist" aria-label="Period" className="inline-flex shrink-0 gap-0.5 rounded-lg bg-slate-100 p-1 text-[13px]">
            {PRESETS(today).map((p) => (
              <button
                key={p.key}
                type="button"
                role="tab"
                aria-selected={from === p.from && to === p.to}
                onClick={() => set({ from: p.from, to: p.to })}
                className={`rounded-md px-3.5 py-1.5 whitespace-nowrap transition-colors ${from === p.from && to === p.to ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input type="date" className="field !w-40 shrink-0" value={from} max={to} onChange={(event) => set({ from: event.target.value })} aria-label="From" />
          <span className="shrink-0 text-slate-400">to</span>
          <input type="date" className="field !w-40 shrink-0" value={to} min={from} max={today} onChange={(event) => set({ to: event.target.value })} aria-label="To" />
          {r?.scope === "company" && (
            <select className="field !w-44 shrink-0" value={channel} onChange={(event) => set({ channel: event.target.value || null })} aria-label="Channel">
              <option value="">All channels</option>
              {LINES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          {/* Excel on the same line, after the dates (Aryan, 27 Nov). */}
          <a
            href={`/api/sales-performance/xlsx?${qs}`}
            className="ml-auto inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-black"
          >
            <Download className="size-4" /> Excel
          </a>
        </div>
      </PageHead>
      <TeamSwitch />
      <PageState query={query} what="the sales performance" />
      {r && (
        <>
          {/* The four figures as My Hospitals' strip (Aryan, 27 Nov): touching, square, one colour each. */}
          <div className="mb-5 grid sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Revenue", value: peso(r.revenue.total.total), pct: r.revenue.total.pct, sub: r.revenue.total.target !== null ? `of ${peso(r.revenue.total.target)}` : "no target set" },
              { label: "TLB (different SKUs)", value: count(r.tlb.total.total), pct: r.tlb.total.pct, sub: r.tlb.total.target !== null ? `of ${count(r.tlb.total.target)}` : "no target set" },
              { label: "Billing efficiency (customers)", value: count(r.billing.total.total), pct: r.billing.total.pct, sub: r.billing.total.target !== null ? `of ${count(r.billing.total.target)}` : "no target set" },
              // "1 person called" (28 Nov: it said "1 people").
              { label: "Sales calls", value: count(r.calls.total.total), pct: null, sub: `${counted(r.calls.rows.filter((x) => x.total > 0).length, "person", "people")} called` },
            ].map((k, n) => (
              <div key={k.label} className={`p-4 ${STRIP[n % STRIP.length]}`}>
                <div className="text-[12px] font-medium opacity-85">{k.label}</div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-semibold tabular-nums">{k.value}</span>
                  {k.pct !== null && <span className="rounded-md bg-white/20 px-2 py-0.5 text-[12px] font-semibold tabular-nums">{k.pct.toFixed(2)}%</span>}
                </div>
                <div className="text-[12px] opacity-85">{k.sub}</div>
                {k.pct !== null && (
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/30">
                    <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(0, Math.min(100, k.pct))}%` }} />
                  </div>
                )}
              </div>
            ))}
          </div>
          {/* Our tabs (Aryan, 27 Nov). */}
          <div role="tablist" aria-label="View" className="mb-4 inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-slate-100 p-1 text-[13px] [scrollbar-width:none]">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => set({ tab: key === "values" ? null : key })}
                className={`shrink-0 rounded-md px-3.5 py-1.5 whitespace-nowrap transition-colors ${tab === key ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "values" &&
            (() => {
              const people = personRows(r.revenue.rows);
              return (
                <Table
                  title="Values"
                  head={["Sales person", "Target", "110%", ...weekHeads, "Total ach", "%age", "BTD"]}
                  rows={r.revenue.rows.map((x) => [people.name(x), peso(x.target), peso(x.target110), ...x.weeks.map(peso), <b key="t">{peso(x.total)}</b>, <Pct key="p" value={x.pct} />, peso(x.btd)])}
                  opens={people.opens}
                  foot={foot(["Grand Total", peso(r.revenue.total.target), peso(r.revenue.total.target110), ...r.revenue.total.weeks.map(peso), peso(r.revenue.total.total), r.revenue.total.pct === null ? "—" : `${r.revenue.total.pct.toFixed(2)}%`, peso(r.revenue.total.btd)])}
                />
              );
            })()}
          {(tab === "tlb" || tab === "billing") &&
            (() => {
              const list = (tab === "tlb" ? r.tlb : r.billing).rows;
              const people = personRows(list);
              return (
                <>
                  <Table
                    title={tab === "tlb" ? "TLB · different SKUs sold" : "Billing efficiency · different customers billed"}
                    head={["Sales person", "Target", ...weekHeads, "Total ach", "%age"]}
                    rows={list.map((x) => [people.name(x), count(x.target), ...x.weeks.map(count), <b key="t">{count(x.total)}</b>, <Pct key="p" value={x.pct} />])}
                    opens={people.opens}
                    foot={foot(
                      (() => {
                        const t = (tab === "tlb" ? r.tlb : r.billing).total;
                        return ["Grand Total", count(t.target), ...t.weeks.map(count), count(t.total), t.pct === null ? "—" : `${t.pct.toFixed(2)}%`];
                      })(),
                    )}
                  />
                  {own && r.mine && (tab === "tlb" ? <MyMedicines rows={r.mine.medicines} /> : <MyCustomers rows={r.mine.customers} />)}
                </>
              );
            })()}
          {tab === "calls" && (
            <Table
              title="Sales calls"
              head={["Sales person", ...(r.days.length ? r.days.map(dayHead) : weekHeads), "Grand total"]}
              rows={r.calls.rows.map((x) => {
                const calls = callsOf(x.key);
                return [
                  // Each person by their HQ, as the other tabs ("TAFT · Marwin Dy", 29 Nov).
                  calls ? (
                    <Link key="n" to={calls} className="hover:underline">
                      {seller(x)}
                    </Link>
                  ) : (
                    seller(x)
                  ),
                  ...(r.days.length ? x.days : x.weeks).map((n) => (n ? n : "")),
                  <b key="t">{x.total}</b>,
                ];
              })}
              opens={r.calls.rows.map((x) => {
                const calls = callsOf(x.key);
                return calls ? pressed(calls) : null;
              })}
              foot={foot(["Grand Total", ...(r.days.length ? r.calls.total.days : r.calls.total.weeks), r.calls.total.total])}
            />
          )}
          {tab === "channels" && !own && (
            <>
              <section className="mb-5">
                <h2 className="mb-3 text-[15px] font-medium text-slate-900">Channel ranking and contribution</h2>
                <ul className="space-y-2.5">
                  {r.channels.rows.map((c) => (
                    <li key={c.channel} className="grid grid-cols-[2rem_6rem_1fr_auto] items-center gap-3 text-sm">
                      <span className="grid size-7 place-items-center rounded-full bg-slate-900 text-[12px] font-bold text-white">{c.rank}</span>
                      <span className="font-semibold text-slate-900">{c.channel}</span>
                      <span className="h-3 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${c.share}%` }} />
                      </span>
                      <span className="text-right tabular-nums">
                        {peso(c.total)} <span className="ml-2 inline-block w-14 font-semibold">{c.share.toFixed(0)}%</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <Table
                title="Channels by week"
                head={["Channel", ...weekHeads, "Grand total", "Cont"]}
                rows={r.channels.rows.map((c) => [c.channel, ...c.weeks.map((w) => (w ? peso(w) : "")), <b key="t">{peso(c.total)}</b>, `${c.share.toFixed(0)}%`])}
                foot={["Grand Total", ...r.channels.total.weeks.map(peso), peso(r.channels.total.total), "100%"]}
              />
            </>
          )}
          {tab === "daily" &&
            (r.days.length ? (
              <>
                {(() => {
                  const people = personRows(r.daily.people);
                  return (
                    <Table
                      blueHead
                      title={own ? "My sales, day by day" : "Daily sales by salesperson (CHC)"}
                      head={["Sales person", ...r.days.map(dayHead), own ? "Total" : "Grand total"]}
                      rows={r.daily.people.map((x) => [people.name(x), ...x.days.map((n) => (n ? peso(n) : "")), <b key="t">{peso(x.total)}</b>])}
                      opens={people.opens}
                      foot={foot(["Grand Total", ...r.days.map((_, at) => peso(r.daily.people.reduce((s, x) => s + (x.days[at] ?? 0), 0))), peso(r.daily.people.reduce((s, x) => s + x.total, 0))])}
                    />
                  );
                })()}
                {!own && (
                  <Table
                    blueHead
                    title="Daily sales by channel"
                    head={["Channel", ...r.days.map(dayHead), "Grand total"]}
                    rows={r.channels.rows.map((c) => [c.channel, ...c.days.map((n) => (n ? peso(n) : "")), <b key="t">{peso(c.total)}</b>])}
                    foot={["Grand Total", ...r.channels.total.days.map(peso), peso(r.channels.total.total)]}
                  />
                )}
              </>
            ) : (
              <p className={`${CARD} p-6 text-center text-sm text-slate-500`}>Pick 31 days or fewer to see each day.</p>
            ))}
        </>
      )}
    </div>
  );
}

/** A seller's own TLB, behind the count (29 Nov): each medicine he sold in the days once, what it
 *  brought before VAT and to how many customers; the count above is how many rows this has. */
function MyMedicines({ rows }: { rows: NonNullable<SalesPerformance["mine"]>["medicines"] }) {
  return (
    <section className={`${CARD} mb-5 overflow-hidden`}>
      <h2 className="border-b border-slate-100 bg-head px-4 py-2 text-[13px] font-bold tracking-wide text-slate-800 uppercase">
        My medicines sold · {count(rows.length)}
      </h2>
      {rows.length === 0 ? (
        <EmptyState title="Nothing sold in these days.">Pick other days to see the medicines you sold.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((one) => (
            <li key={one.sku} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[13px]">
              <span className="min-w-0">
                <span className="block font-semibold break-words text-slate-900">{one.name}</span>
                <span className="text-[11.5px] text-slate-500">
                  {one.sku} · {one.customers === 1 ? "1 customer" : `${count(one.customers)} customers`}
                </span>
              </span>
              <b className="shrink-0 tabular-nums">{peso(one.amount)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A seller's own billing efficiency, behind the count (29 Nov): each customer billed in the days
 *  once, what they were billed before VAT, how many medicines; a customer of this CRM opens. */
function MyCustomers({ rows }: { rows: NonNullable<SalesPerformance["mine"]>["customers"] }) {
  return (
    <section className={`${CARD} mb-5 overflow-hidden`}>
      <h2 className="border-b border-slate-100 bg-head px-4 py-2 text-[13px] font-bold tracking-wide text-slate-800 uppercase">
        My customers billed · {count(rows.length)}
      </h2>
      {rows.length === 0 ? (
        <EmptyState title="Nobody billed in these days.">Pick other days to see the customers you billed.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((one) => (
            <li key={one.key}>
              {one.customerId ? (
                <Link to={`/customers/${one.customerId}`} state={{ from: `${window.location.pathname}${window.location.search}` }} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[13px] hover:bg-slate-50">
                  <MyCustomerLine one={one} />
                </Link>
              ) : (
                <div className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <MyCustomerLine one={one} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MyCustomerLine({ one }: { one: NonNullable<SalesPerformance["mine"]>["customers"][number] }) {
  return (
    <>
      <span className="min-w-0">
        <span className="block font-semibold break-words text-slate-900">{one.name}</span>
        <span className="text-[11.5px] text-slate-500">
          {one.medicines === 1 ? "1 medicine" : `${count(one.medicines)} medicines`} · billed on {one.days === 1 ? "1 day" : `${count(one.days)} days`}
        </span>
      </span>
      <b className="shrink-0 tabular-nums">{peso(one.amount)}</b>
    </>
  );
}
