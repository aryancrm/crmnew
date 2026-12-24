// Where the Online desk's business came from (Aryan, 15 Dec 2026: "how much business came from the
// website, how much from which channel of which Messenger, how much he typed into a lead himself,
// meaning by a call, how much from which website"). Online reports → this page.
// Four ways in (Website, Messenger, Email, Typed in by the desk), each by its exact place; each agent
// split the same way; the orders behind every figure, one press away.

import type { BusinessWay, OnlineBusiness } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Card, count, PageHead, PageState, peso } from "../ui";

const WAYS: { way: BusinessWay; label: string; about: string; tone: string }[] = [
  { way: "website", label: "Website", about: "orders and enquiries from the websites", tone: "bg-sky-600" },
  { way: "messenger", label: "Messenger", about: "chats on the Facebook pages", tone: "bg-indigo-600" },
  { way: "email", label: "Email", about: "the desk's mailbox", tone: "bg-amber-600" },
  { way: "typed", label: "Typed in by the desk", about: "calls, walk-ins, referrals the agent typed in", tone: "bg-emerald-700" },
];
const wayLabel = (way: BusinessWay) => WAYS.find((one) => one.way === way)?.label ?? way;

/** Manila's today, "YYYY-MM-DD". */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
const shift = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
function presets(): { key: string; label: string; from: string; to: string }[] {
  const now = today();
  const monthStart = `${now.slice(0, 8)}01`;
  const lastMonthEnd = shift(monthStart, -1);
  return [
    { key: "today", label: "Today", from: now, to: now },
    { key: "7", label: "Last 7 days", from: shift(now, -6), to: now },
    { key: "month", label: "This month", from: monthStart, to: now },
    { key: "last", label: "Last month", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
    { key: "year", label: "This year", from: `${now.slice(0, 4)}-01-01`, to: now },
  ];
}
const many = (value: number, one: string, more: string) => `${count(value)} ${value === 1 ? one : more}`;
const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part * 100) / whole)}%` : "—");
const dayLabel = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" });

export function OnlineBusinessPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const all = presets();
  const month = all.find((one) => one.key === "month") as { from: string; to: string };
  const from = params.get("from") ?? month.from;
  const to = params.get("to") ?? month.to;
  const way = (params.get("way") ?? "") as BusinessWay | "";
  const place = params.get("place") ?? "";
  const person = params.get("person") ?? "";
  const query = useQuery({
    queryKey: ["online", "business", from, to],
    queryFn: () => api<OnlineBusiness>(`/api/online/business?from=${from}&to=${to}`),
  });
  const set = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) value ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: true });
  };

  if (!query.data) return <PageState query={query} what="where the business came from" />;
  const data = query.data;
  const shown = data.orders.filter(
    (one) => (!way || one.way === way) && (!place || one.place === place) && (!person || one.person === person),
  );
  const head = "border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase";
  const cell = "px-3 py-2.5";
  const picked = [way && wayLabel(way), place, person].filter(Boolean).join(" · ");
  // Email shows only when something came by it.
  const ways = WAYS.filter((one) => one.way !== "email" || data.ways.some((row) => row.way === "email" && (row.enquiries || row.orders)));

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <PageHead
        title="Where the business came from"
        sub="Each website, each Messenger page, and what the desk typed in itself: enquiries, orders and sales (cancelled orders left out, VAT in)"
      />

      <Card className="flex flex-wrap items-center gap-2 px-4 py-3">
        {all.map((one) => {
          const on = one.from === from && one.to === to;
          return (
            <button
              key={one.key}
              type="button"
              aria-pressed={on}
              onClick={() => set({ from: one.from, to: one.to })}
              className={`h-8 rounded-full px-3 text-[13px] font-semibold ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"}`}
            >
              {one.label}
            </button>
          );
        })}
        <span className="ml-auto flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
          <label className="flex items-center gap-1.5">
            From
            <input type="date" className="field h-8 w-40" value={from} max={to} onChange={(event) => event.target.value && set({ from: event.target.value })} />
          </label>
          <label className="flex items-center gap-1.5">
            to
            <input type="date" className="field h-8 w-40" value={to} min={from} onChange={(event) => event.target.value && set({ to: event.target.value })} />
          </label>
        </span>
      </Card>

      <section className={`grid gap-3 sm:grid-cols-2 ${ways.length === 4 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        <button
          type="button"
          onClick={() => set({ way: "", place: "", person: "" })}
          className={`rounded-2xl p-4 text-left ring-1 ${!way && !place && !person ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-200 hover:bg-slate-50"}`}
        >
          <div className="text-[12px] font-semibold tracking-wide uppercase opacity-70">All the desk</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums">{peso(data.totals.sales)}</div>
          <div className="text-[13px] opacity-80">
            {many(data.totals.orders, "order", "orders")} · {many(data.totals.enquiries, "enquiry", "enquiries")} · {share(data.totals.becameOrders, data.totals.enquiries)} ordered
          </div>
        </button>
        {ways.map((one) => {
          const row = data.ways.find((item) => item.way === one.way);
          const on = way === one.way && !place;
          return (
            <button
              key={one.way}
              type="button"
              onClick={() => set({ way: on ? "" : one.way, place: "", person: "" })}
              className={`rounded-2xl p-4 text-left ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-200 hover:bg-slate-50"}`}
            >
              <div className="flex items-center gap-2 text-[12px] font-semibold tracking-wide uppercase opacity-70">
                <span className={`size-2.5 rounded-full ${one.tone}`} aria-hidden="true" />
                {one.label}
              </div>
              <div className="mt-1 text-[24px] font-bold tabular-nums">{peso(row?.sales ?? 0)}</div>
              <div className="text-[13px] opacity-80">
                {many(row?.orders ?? 0, "order", "orders")} · {many(row?.enquiries ?? 0, "enquiry", "enquiries")} · {share(row?.sales ?? 0, data.totals.sales)} of sales
              </div>
            </button>
          );
        })}
      </section>

      <Card className="overflow-x-auto p-0">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-[15px] font-semibold text-slate-900">By website, page and how it was typed in</h2>
          <p className="text-[13px] text-slate-500">Press a line to see its orders below.</p>
        </div>
        {data.places.length === 0 ? (
          <p className="px-4 py-6 text-[13.5px] text-slate-500">No enquiry and no order in these days.</p>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left">
                <th className={head}>Came in by</th>
                <th className={head}>Website, page, or what it came by</th>
                <th className={`${head} text-right`}>Enquiries</th>
                <th className={`${head} text-right`}>Became orders</th>
                <th className={`${head} text-right`}>Orders</th>
                <th className={`${head} text-right`}>Sales</th>
              </tr>
            </thead>
            <tbody>
              {data.places.map((row) => {
                const on = place === row.place && way === row.way;
                return (
                  <tr
                    key={`${row.way}-${row.place}`}
                    onClick={() => set({ way: on ? "" : row.way, place: on ? "" : row.place, person: "" })}
                    className={`cursor-pointer border-b border-slate-100 ${on ? "bg-emerald-50" : "hover:bg-slate-50"}`}
                  >
                    <td className={`${cell} text-slate-600`}>{wayLabel(row.way)}</td>
                    <td className={`${cell} font-semibold text-slate-900`}>{row.place}</td>
                    <td className={`${cell} text-right tabular-nums`}>{count(row.enquiries)}</td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {count(row.becameOrders)} <span className="text-slate-400">({share(row.becameOrders, row.enquiries)})</span>
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>{count(row.orders)}</td>
                    <td className={`${cell} text-right font-semibold tabular-nums`}>{peso(row.sales)}</td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold">
                <td className={cell} colSpan={2}>
                  All
                </td>
                <td className={`${cell} text-right tabular-nums`}>{count(data.totals.enquiries)}</td>
                <td className={`${cell} text-right tabular-nums`}>
                  {count(data.totals.becameOrders)} <span className="text-slate-400">({share(data.totals.becameOrders, data.totals.enquiries)})</span>
                </td>
                <td className={`${cell} text-right tabular-nums`}>{count(data.totals.orders)}</td>
                <td className={`${cell} text-right tabular-nums`}>{peso(data.totals.sales)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-[15px] font-semibold text-slate-900">By agent</h2>
          <p className="text-[13px] text-slate-500">
            The enquiries each one looks after, how many they typed in themselves, and their sales by how they came in. Press a name to see their orders.
          </p>
        </div>
        {data.people.length === 0 ? (
          <p className="px-4 py-6 text-[13.5px] text-slate-500">Nobody had an enquiry or an order in these days.</p>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left">
                <th className={head}>Agent</th>
                <th className={`${head} text-right`}>Enquiries</th>
                <th className={`${head} text-right`}>Typed in themselves</th>
                <th className={`${head} text-right`}>Orders</th>
                {ways.map((one) => (
                  <th key={one.way} className={`${head} text-right`}>
                    {one.label}
                  </th>
                ))}
                <th className={`${head} text-right`}>Sales</th>
              </tr>
            </thead>
            <tbody>
              {data.people.map((row) => {
                const on = person === row.name;
                return (
                  <tr
                    key={row.personId ?? "none"}
                    onClick={() => set({ person: on ? "" : row.name, way: "", place: "" })}
                    className={`cursor-pointer border-b border-slate-100 ${on ? "bg-emerald-50" : "hover:bg-slate-50"}`}
                  >
                    <td className={`${cell} font-semibold text-slate-900`}>{row.name}</td>
                    <td className={`${cell} text-right tabular-nums`}>{count(row.enquiries)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{count(row.typedByThem)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{count(row.orders)}</td>
                    {ways.map((one) => (
                      <td key={one.way} className={`${cell} text-right tabular-nums`}>
                        {row.byWay[one.way] ? peso(row.byWay[one.way]) : "—"}
                      </td>
                    ))}
                    <td className={`${cell} text-right font-semibold tabular-nums`}>{peso(row.sales)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-3">
          <h2 className="text-[15px] font-semibold text-slate-900">
            Orders {picked ? `· ${picked}` : ""} <span className="font-normal text-slate-500">({count(shown.length)})</span>
          </h2>
          {picked && (
            <button type="button" onClick={() => set({ way: "", place: "", person: "" })} className="text-[13px] font-semibold text-emerald-700 hover:underline">
              Show all orders
            </button>
          )}
          <span className="ml-auto text-[13px] font-semibold tabular-nums">{peso(shown.reduce((sum, one) => sum + one.total, 0))}</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-6 text-[13.5px] text-slate-500">No order here in these days.</p>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left">
                <th className={head}>Order</th>
                <th className={head}>Placed</th>
                <th className={head}>Customer</th>
                <th className={head}>Came in by</th>
                <th className={head}>Enquiry</th>
                <th className={head}>Agent</th>
                <th className={`${head} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.orderId} onClick={() => navigate(`/orders/${row.orderId}`)} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50">
                  <td className={`${cell} font-semibold text-emerald-800`}>
                    <Link to={`/orders/${row.orderId}`} onClick={(event) => event.stopPropagation()}>
                      {row.code ?? `#${row.orderId}`}
                    </Link>
                  </td>
                  <td className={`${cell} whitespace-nowrap text-slate-600`}>{dayLabel(row.day)}</td>
                  <td className={cell}>{row.customer}</td>
                  <td className={cell}>
                    {wayLabel(row.way)} <span className="text-slate-500">· {row.place}</span>
                  </td>
                  <td className={cell}>
                    {row.leadId ? (
                      <Link to={`/leads/${row.leadId}`} onClick={(event) => event.stopPropagation()} className="font-semibold text-emerald-800 hover:underline">
                        {row.leadCode ?? `#${row.leadId}`}
                      </Link>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                    {row.typedBy && <div className="text-[12px] text-slate-500">typed in by {row.typedBy}</div>}
                  </td>
                  <td className={cell}>{row.person}</td>
                  <td className={`${cell} text-right font-semibold tabular-nums`}>{peso(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
