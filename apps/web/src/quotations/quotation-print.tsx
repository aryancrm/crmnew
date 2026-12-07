// A quotation as it goes to the customer (docs/PLAN.md 38): the sales order's own paper, headed
// "Quotation", with the last day the rates hold. The newest version, or ?v= an older one as the
// customer saw it. Printed or saved as a PDF from the browser, then sent by the seller.

import type { QuotationDoc } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { CompanyBlock, DocLines, MetaRows, MoreInformation, php, plain, RecordBar, ShipTo, TotalRow, taxRows, ZohoPaper } from "../orders/sales-order";
import { dayLabel, PageState } from "../ui";

export function QuotationPrintPage() {
  const id = Number(useParams().id);
  const v = Number(useSearchParams()[0].get("v")) || null;
  const query = useQuery({
    queryKey: ["quotations", "doc", id, v],
    queryFn: () => api<QuotationDoc>(`/api/quotations/${id}/doc${v ? `?v=${v}` : ""}`),
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="this quotation" />;
  const { quotation, company, items } = data;
  const subTotal = items.reduce((sum, line) => sum + line.amount, 0);
  const meta: [string, ReactNode][] = [
    ["Quotation Date", dayLabel(quotation.date)],
    ["Rates Valid Until", dayLabel(quotation.validUntil)],
    ...(quotation.terms ? ([["Terms", quotation.terms]] as [string, ReactNode][]) : []),
    ...(quotation.theirRef ? ([["Your Ref#", quotation.theirRef]] as [string, ReactNode][]) : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <RecordBar title={`${quotation.code} · version ${quotation.version}`} back={{ to: `/quotations/${quotation.id}`, label: "Back to the quotation" }} />

      <ZohoPaper ribbon={quotation.ribbon}>
        <div className="flex flex-col justify-between gap-6 sm:flex-row">
          <CompanyBlock company={company} own label={company.name} />
          <div className="text-left sm:text-right">
            <div className="text-[32px] leading-none font-light tracking-wide text-black uppercase">Quotation</div>
            <div className="mt-2 text-[12px] font-semibold text-black">
              Quotation# {quotation.code}
              {quotation.version > 1 ? ` (version ${quotation.version})` : ""}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <ShipTo label="Quotation For" name={quotation.customer} lines={quotation.billTo} />
          <MetaRows rows={meta} />
        </div>

        <DocLines lines={items} />

        <table className="mt-2 ml-auto w-full max-w-[360px] border-collapse text-[12px]">
          <tbody>
            <TotalRow label="Sub Total" note="(Tax Inclusive)" value={plain(subTotal)} />
            {taxRows(data.tax)}
            <TotalRow label="Total" value={php(quotation.total)} strong shaded />
          </tbody>
        </table>

        <div className="mt-10">
          <div className="text-black">Notes</div>
          <div className="mt-1 text-[11px]">
            These rates hold until {dayLabel(quotation.validUntil)}. To order, send us your purchase order quoting {quotation.code}.
          </div>
          {quotation.notes.map((note) => (
            <div key={note} className="mt-1 text-[11px] whitespace-pre-line">
              {note}
            </div>
          ))}
        </div>
      </ZohoPaper>

      <MoreInformation salesperson={quotation.salesperson} fields={[]} />
    </div>
  );
}
