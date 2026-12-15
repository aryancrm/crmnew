// One timeline per customer (PLAN 49, step 2, from ovio's activities): everything with them in one
// list, newest first: their orders' steps, payments, quotations, calls, visits, samples, follow-ups
// and papers. A page at a time ("Show older"); a filter by kind for a long history.

import type { Timeline as TimelineData, TimelineItem, TimelineKind } from "@2mg/api/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  CalendarCheck,
  ClipboardList,
  FileText,
  Gift,
  History,
  ListChecks,
  type LucideIcon,
  PhoneCall,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { EmptyState } from "../no-results";
import { SectionPanel } from "../record";
import { peso, timeLabel } from "../ui";

const LOOK: Record<TimelineKind, { icon: LucideIcon; label: string }> = {
  order: { icon: ClipboardList, label: "Orders" },
  payment: { icon: Wallet, label: "Payments" },
  quotation: { icon: ReceiptText, label: "Quotations" },
  call: { icon: PhoneCall, label: "Calls" },
  visit: { icon: CalendarCheck, label: "Visits" },
  sample: { icon: Gift, label: "Samples" },
  follow_up: { icon: ListChecks, label: "Follow-ups" },
  paper: { icon: FileText, label: "Papers" },
};

export function CustomerTimeline({ customerId }: { customerId: number }) {
  const [only, setOnly] = useState<TimelineKind | null>(null);
  const query = useInfiniteQuery({
    queryKey: ["customers", "one", customerId, "timeline"],
    queryFn: ({ pageParam }) =>
      api<TimelineData>(`/api/customers/${customerId}/timeline${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const all = query.data?.pages.flatMap((page) => page.items) ?? [];
  const kinds = (Object.keys(LOOK) as TimelineKind[]).filter((kind) => all.some((one) => one.kind === kind));
  const shown = only ? all.filter((one) => one.kind === only) : all;

  return (
    <SectionPanel icon={History} title="Timeline">
      {query.isPending ? (
        <p className="text-[13px] text-slate-500">Loading…</p>
      ) : query.isError ? (
        <p className="text-[13px] text-rose-700">The timeline didn't load. Try again.</p>
      ) : all.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200">
          <EmptyState small title="Nothing yet.">Their orders, calls, visits and payments show here as they happen.</EmptyState>
        </div>
      ) : (
        <>
          {kinds.length > 1 && (
            <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
              {[null, ...kinds].map((kind) => (
                <button
                  key={kind ?? "all"}
                  type="button"
                  aria-pressed={only === kind}
                  onClick={() => setOnly(kind)}
                  className={`h-7 rounded-md border px-2.5 text-[12px] font-semibold ${
                    only === kind ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {kind ? LOOK[kind].label : "All"}
                </button>
              ))}
            </div>
          )}
          <ol className="relative flex flex-col">
            {shown.map((item, at) => (
              <Row key={item.key} item={item} last={at === shown.length - 1} />
            ))}
          </ol>
          {only && shown.length === 0 && <p className="text-[13px] text-slate-500">None among the ones shown. Show older to look further back.</p>}
          {query.hasNextPage && (
            <button
              type="button"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              className="h-9 w-full rounded-lg border border-slate-200 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {query.isFetchingNextPage ? "Loading…" : "Show older"}
            </button>
          )}
        </>
      )}
    </SectionPanel>
  );
}

function Row({ item, last }: { item: TimelineItem; last: boolean }) {
  const look = LOOK[item.kind];
  const Icon = look.icon;
  const text = item.to ? (
    <Link to={item.to} className="font-semibold text-slate-900 hover:underline">
      {item.text}
    </Link>
  ) : (
    <span className="font-semibold text-slate-900">{item.text}</span>
  );
  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[15px] w-px bg-slate-200" />}
      <span className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-1 text-[13px] leading-snug">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <div className="min-w-0">{text}</div>
          {item.amount !== null && <span className="shrink-0 font-semibold tabular-nums text-slate-900">{peso(item.amount)}</span>}
        </div>
        {item.note && <div className="mt-0.5 text-slate-600">{item.note}</div>}
        <div className="mt-0.5 text-[11.5px] text-slate-400">
          {[item.by, timeLabel(item.at)].filter(Boolean).join(" · ")}
        </div>
      </div>
    </li>
  );
}
