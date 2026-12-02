// The customer in Management's "Customer & papers" check (orders/steps/management.tsx): their
// history said once on the order's page (Aryan, 29 Nov: the "Orders on …" bar and the "Bought before"
// card both said it, with different counts, 6 orders and 3 cancelled against 4), in the customer's
// page's own figures (its orders, what they bought, what they owe now), their recent orders a press
// away. Everyone else reads the bar under the order's head.

import type { CustomerPage, CustomerPrices } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { avatarTone, initials } from "../../look";
import { count, dayLabel, manilaDay, peso } from "../../ui";
import { CustomerOrders } from "../order-head";

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">{label}</div>
      <div className="truncate text-[13px] font-bold text-slate-900 tabular-nums">{children}</div>
    </div>
  );
}

export function CustomerSummary({
  customerId,
  orderId,
  name,
  back,
}: {
  customerId: number;
  orderId: number;
  name: string;
  /** Where the pages it opens come back to (this order). */
  back: { from: string; label: string };
}) {
  // The very figures their page shows, from the same place (and kept for it: opening their page
  // after this is instant): this CRM's orders and what Zoho had before it.
  const page = useQuery({
    queryKey: ["customers", "one", customerId, "page"],
    queryFn: () => api<CustomerPage>(`/api/customers/${customerId}/page`),
  });
  const before = useQuery({
    queryKey: ["customers", "prices", customerId],
    queryFn: () => api<CustomerPrices>(`/api/customers/${customerId}/prices`),
  }).data?.past;
  const [open, setOpen] = useState(false);
  // Their page isn't open to this reader: the order's own list of their orders instead.
  if (page.isError) return <CustomerOrders orderId={orderId} back={back} />;
  const data = page.data;
  if (!data) return null;
  const { totals } = data;
  const orders = totals.orders + (before?.orders ?? 0);
  const bought = totals.bought + (before?.bought ?? 0);
  // Their orders but this one (a cancelled one isn't a purchase): none means a first order.
  const others = data.orders.filter((row) => row.id !== orderId && row.status !== "cancelled").length + (before?.orders ?? 0);
  // Their other orders, this one left out (29 Nov, round 3: a list holding only the order being read).
  const otherOrders = data.orders.filter((row) => row.id !== orderId);
  const recent = otherOrders.slice(0, 8);
  const since = [totals.firstOrderAt ? manilaDay(totals.firstOrderAt) : null, before?.firstOn ?? null]
    .filter((day): day is string => Boolean(day))
    .sort()[0];
  const owes =
    totals.owed > 0 ? (
      <span className={totals.overdue > 0 ? "text-rose-700" : undefined}>
        {peso(totals.owed)}
        {totals.overdue > 0 ? ` · ${peso(totals.overdue)} overdue` : ""}
      </span>
    ) : (
      "Nothing"
    );
  return (
    <section aria-label="The customer" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 bg-linear-to-r from-slate-50 to-white px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold ${avatarTone(name)}`}>
            {initials(name)}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
              {others === 0 ? "First order" : "The customer"}
            </div>
            <Link
              to={`/customers/${customerId}`}
              state={back}
              className="block truncate text-sm font-bold text-slate-900 hover:text-emerald-700"
            >
              {name}
            </Link>
          </div>
        </div>
        {others === 0 ? (
          <p className="min-w-[14rem] flex-1 text-[13px] text-slate-700">
            Has not bought from us before (now or before), so there is no earlier price.
            {totals.owed > 0 && <> Owes {owes}.</>}
          </p>
        ) : (
          <div className="ml-auto flex flex-wrap gap-x-7 gap-y-2 whitespace-nowrap">
            {/* As their page counts them: orders not cancelled, the old system's added. */}
            <Figure label="Orders">
              {count(orders)}
              {before?.orders ? <span className="font-medium text-slate-500"> · {count(before.orders)} in the old system</span> : null}
            </Figure>
            <Figure label="Bought">{peso(bought)}</Figure>
            <Figure label="Owes now">{owes}</Figure>
            <Figure label="Buying since">{since ? dayLabel(since) : "—"}</Figure>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-2 text-[12px]">
        {recent.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 pointer-coarse:min-h-11"
          >
            <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
            Their other orders ({count(recent.length)}
            {otherOrders.length > recent.length ? ` of ${count(otherOrders.length)}` : ""})
          </button>
        ) : (
          <span className="text-slate-500">No other orders</span>
        )}
        <Link to={`/customers/${customerId}`} state={back} className="font-semibold text-emerald-700 hover:underline">
          Whole history →
        </Link>
      </div>
      {open && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {recent.map((row) => {
            const current = row.id === orderId;
            return (
              <li key={row.id}>
                <Link
                  to={`/orders/${row.id}`}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2 text-xs hover:bg-slate-50 ${current ? "bg-emerald-50/60" : ""}`}
                >
                  <span className={`shrink-0 font-semibold ${row.status === "cancelled" ? "text-slate-400" : "text-slate-900"}`}>
                    {row.code}
                  </span>
                  <span className="w-20 shrink-0 text-slate-500">{dayLabel(manilaDay(row.at))}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{row.medicines ?? ""}</span>
                  <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{peso(row.total)}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      row.status === "completed"
                        ? "bg-emerald-50 text-emerald-700"
                        : row.status === "cancelled"
                          ? "bg-slate-100 text-slate-500"
                          : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {row.statusLabel}
                  </span>
                  {current && <span className="text-[10px] font-semibold text-emerald-700">this order</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
