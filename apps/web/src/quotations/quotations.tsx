// A business's quotations (docs/PLAN.md 38): the seller's list, the lead's for the team, and
// Management's to read. It opens on "To do": what waits on us (a draft not sent, a new rate they
// asked for, an accepted one with no sales order yet, one whose rates ran out with no answer).
// Each tab's count is the number of rows it opens. The same rows, for one customer, sit on the
// customer's page (CustomerQuotations).

import type { QuotationList, QuotationRow, QuotationTab } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { FileText, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { PRIMARY_SM, QUIET_SM } from "../look";
import { EmptyState } from "../no-results";
import { Nothing, SectionPanel } from "../record";
import { CARD, count, dayLabel, INPUT, PageHead, PageState, Pill, peso, Tabs, useOpenOnPress } from "../ui";
import { QUOTATION_TONE } from "./quotation";

const EMPTY: Record<QuotationTab, [string, string]> = {
  todo: ["Nothing waits on you", "A quotation shows here when it is a draft, when the customer asks for another rate, when they accept, or when its rates run out with no answer."],
  sent: ["None is with a customer", "A quotation marked as sent waits here for the customer's answer."],
  ordered: ["No sales order made from a quotation yet", "An accepted quotation becomes a sales order from its own page."],
  closed: ["None refused or cancelled", "A quotation the customer refused, or one we cancelled, is kept here."],
  all: ["No quotation yet", "A hospital, clinic or pharmacy asks for rates: write them a quotation here, then make the sales order from it once they accept."],
  draft: ["No draft", ""],
  revise: ["None to revise", ""],
  accepted: ["None accepted", ""],
};

function Row({ row, withCustomer, from }: { row: QuotationRow; withCustomer: boolean; from: string }) {
  const open = useOpenOnPress();
  return (
    <tr onClick={open(`/quotations/${row.id}`)} className="cursor-pointer align-top hover:bg-slate-50">
      <td className="px-4 py-3 sm:px-5">
        <Link to={`/quotations/${row.id}`} state={{ from }} className="font-semibold text-emerald-800 hover:underline">
          {row.code}
        </Link>
        <div className="text-[11px] text-slate-500">Version {row.version}</div>
      </td>
      {withCustomer && (
        <td className="px-2 py-3">
          <div className="font-semibold text-slate-900">{row.customer}</div>
          <div className="text-[11px] text-slate-500">{row.seller}</div>
        </td>
      )}
      <td className="max-w-[22rem] px-2 py-3 text-slate-700">
        <div className="line-clamp-2">{row.medicines}</div>
      </td>
      <td className="px-2 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
        {peso(row.total)}
        {row.belowList && <div className="text-[11px] font-normal text-amber-700">a rate under the list</div>}
      </td>
      <td className={`px-2 py-3 whitespace-nowrap ${row.expired ? "text-rose-700" : "text-slate-600"}`}>{dayLabel(row.validUntil)}</td>
      <td className="px-4 py-3 sm:px-5">
        <Pill tone={row.expired ? "warn" : QUOTATION_TONE[row.status]}>{row.statusLabel}</Pill>
        <div className="mt-1 text-[11px] text-slate-500">
          {row.status === "ordered" && row.orderId && row.orderCode ? (
            <Link to={`/orders/${row.orderId}`} state={{ from }} className="font-semibold text-emerald-800 hover:underline">
              Sales order {row.orderCode}
            </Link>
          ) : (
            row.next
          )}
        </div>
      </td>
    </tr>
  );
}

function Table({ rows, withCustomer }: { rows: QuotationRow[]; withCustomer: boolean }) {
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-[13px]">
        <thead className="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th className="px-4 py-2 text-left sm:px-5">Quotation</th>
            {withCustomer && <th className="px-2 py-2 text-left">Customer · seller</th>}
            <th className="px-2 py-2 text-left">Medicines</th>
            <th className="px-2 py-2 text-right">Our quotation</th>
            <th className="px-2 py-2 text-left">Rates hold until</th>
            <th className="px-4 py-2 text-left sm:px-5">Where it stands</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <Row key={row.id} row={row} withCustomer={withCustomer} from={from} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QuotationsPage() {
  const [params, setParams] = useSearchParams();
  // No tab in the address: the server's own first tab (a seller's To do, a reader's All).
  const tab = params.get("tab") ?? "";
  const q = params.get("q") ?? "";
  const [typed, setTyped] = useState(q);
  // The list follows the typing after a short pause; the address keeps the search, for the way back.
  useEffect(() => {
    if (typed.trim() === q) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (typed.trim()) next.set("q", typed.trim());
      else next.delete("q");
      setParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [typed, q, params, setParams]);

  const query = useQuery({
    queryKey: ["quotations", "list", tab, q],
    queryFn: () => api<QuotationList>(`/api/quotations?tab=${encodeURIComponent(tab)}${q ? `&q=${encodeURIComponent(q)}` : ""}`),
    placeholderData: (before) => before,
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="the quotations" />;
  const [title, line] = EMPTY[data.tab] ?? EMPTY.all;

  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHead
        title="Quotations"
        sub="Our rates for a business that asked: sent, answered, and made into a sales order once they accept."
        actions={
          <>
            <label className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="Customer, number or their PO"
                aria-label="Search the quotations"
                className={`${INPUT} w-64 pl-8`}
              />
            </label>
            {data.can.make && (
              <Link to="/quotations/new" className={PRIMARY_SM}>
                <Plus className="size-4" /> New quotation
              </Link>
            )}
          </>
        }
      >
        <Tabs
          tabs={data.tabs}
          value={data.tab}
          onChange={(key) => {
            const next = new URLSearchParams(params);
            next.set("tab", key);
            setParams(next);
          }}
        />
      </PageHead>

      <div className={`${CARD} overflow-hidden`}>
        {data.rows.length === 0 ? (
          <EmptyState title={q ? `Nothing matches “${q}” here` : title}>{q ? "Try the customer's name, the quotation's number or their PO number, or look under All." : line}</EmptyState>
        ) : (
          <Table rows={data.rows} withCustomer />
        )}
      </div>
      {data.rows.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">
          {count(data.rows.length)} {data.rows.length === 1 ? "quotation" : "quotations"}
        </p>
      )}
    </div>
  );
}

/** A business customer's quotations, on the customer's page. Nothing is drawn for a customer with
 *  none when the reader can't write one, nor (`quiet`) on a doctor's page, where an empty block on
 *  every doctor would only be in the way: his first quotation is started from Quotations. */
export function CustomerQuotations({ customerId, quiet = false }: { customerId: number; quiet?: boolean }) {
  const query = useQuery({
    queryKey: ["quotations", "customer", customerId],
    queryFn: () => api<QuotationList>(`/api/quotations?tab=all&customer=${customerId}`),
  });
  const data = query.data;
  if (!data) return null;
  if (data.rows.length === 0 && (quiet || !data.can.make)) return null;
  return (
    <SectionPanel
      icon={FileText}
      title={`Quotations · ${count(data.rows.length)}`}
      flush={data.rows.length > 0}
      actions={
        data.can.make ? (
          <Link to={`/quotations/new?customer=${customerId}`} className={QUIET_SM}>
            <Plus className="size-3.5" /> New quotation
          </Link>
        ) : undefined
      }
    >
      {data.rows.length === 0 ? (
        <Nothing>No quotation for this customer yet. When they ask for rates, write one here; it becomes a sales order once they accept.</Nothing>
      ) : (
        <Table rows={data.rows} withCustomer={false} />
      )}
    </SectionPanel>
  );
}
