// Marketing activities: the list (the old system's MKTG list). People see what they filed and what
// they approve; Finance, Management and the Admin see all. Tabs: All, Waiting for my approval, My
// requests, Finance queue.

import type { MaList, MaListRow } from "@2mg/api/marketing";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Clock, Landmark, Megaphone, Plus, Settings, Undo2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { CARD, dayLabel, PageHead, PageState, peso, Tabs, Tile, useOpenOnPress } from "../ui";
import { MaStatusPill } from "./parts";

type View = "all" | "approve" | "mine" | "finance";

export function MarketingList() {
  const query = useQuery({ queryKey: ["marketing"], queryFn: () => api<MaList>("/api/marketing") });
  const [view, setView] = useState<View | null>(null);
  const [q, setQ] = useState("");
  const open = useOpenOnPress();
  const data = query.data;
  if (!data) return <PageState query={query} what="marketing activities" />;
  const picked: View = view ?? (data.counts.toApprove ? "approve" : data.can.finance ? "finance" : "all");
  const shown = data.rows.filter((row) => {
    if (picked === "approve" && !row.mineToApprove) return false;
    if (picked === "mine" && !row.mine) return false;
    if (picked === "finance" && !["for_finance", "liquidation_submitted"].includes(row.status)) return false;
    const words = q.trim().toLowerCase();
    return !words || `${row.code} ${row.title} ${row.requester} ${row.department}`.toLowerCase().includes(words);
  });
  const tabs: { key: View; label: string; count?: number }[] = [
    { key: "all", label: "All", count: data.rows.length },
    { key: "approve", label: "Waiting for my approval", count: data.counts.toApprove },
    ...(data.can.file ? [{ key: "mine" as const, label: "My requests", count: data.rows.filter((row) => row.mine).length }] : []),
    ...(data.can.finance ? [{ key: "finance" as const, label: "Finance queue", count: data.counts.finance }] : []),
  ];
  const due = data.rows.filter((row) => row.liquidationDue).length;
  return (
    <div>
      <PageHead
        title="Marketing activities"
        sub="Funds for breakfasts, dine outs and sponsorships: approved up the line, released by Finance, then liquidated."
        actions={
          <>
            {data.can.settings && (
              <Link to="/marketing/settings" className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:bg-slate-100">
                <Settings size={15} aria-hidden="true" /> Settings
              </Link>
            )}
            {data.can.file && (
              <Link to="/marketing/new" className="inline-flex items-center gap-1.5 bg-brand font-semibold text-white hover:bg-brand-dark">
                <Plus size={15} aria-hidden="true" /> New request
              </Link>
            )}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Waiting for approval" value={data.counts.waiting} icon={Clock} tone={data.counts.waiting ? "warn" : "plain"} />
        <Tile label="Returned" value={data.counts.returned} icon={Undo2} tone={data.counts.returned ? "violet" : "plain"} />
        <Tile label="With Finance" value={data.counts.finance} icon={Landmark} tone={data.counts.finance ? "info" : "plain"} />
        <Tile
          label="To liquidate"
          value={data.counts.liquidation}
          icon={Megaphone}
          tone={due ? "bad" : "plain"}
          sub={due ? `${due} past the end date` : undefined}
        />
        <Tile label="Closed" value={data.counts.closed} icon={CircleCheck} tone="good" />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs tabs={tabs} value={picked} onChange={setView} />
        <input
          type="search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search MKTG #, title, requester"
          aria-label="Search marketing activities"
          className="field h-9 w-full max-w-xs"
        />
      </div>
      <div className={`overflow-hidden ${CARD}`}>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            {picked === "approve" ? "Nothing waits for your approval." : data.can.file ? "No marketing activity here yet. Start one with New request." : "No marketing activity here."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">MKTG #</th>
                  <th scope="col" className="px-4 py-3">Activity</th>
                  <th scope="col" className="px-4 py-3">Requester</th>
                  <th scope="col" className="px-4 py-3">Dates</th>
                  <th scope="col" className="px-4 py-3 text-right">Fund</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((row) => (
                  <Row key={row.id} row={row} onOpen={open(`/marketing/${row.id}`)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ row, onOpen }: { row: MaListRow; onOpen: (event: React.MouseEvent) => void }) {
  return (
    <tr onClick={onOpen} className="cursor-pointer hover:bg-slate-50">
      <td className="px-4 py-3 font-semibold whitespace-nowrap text-slate-900 tabular-nums">
        <Link to={`/marketing/${row.id}`} className="hover:underline" onClick={(event) => event.stopPropagation()}>
          {row.code}
        </Link>
      </td>
      <td className="px-4 py-3">
        <div className="font-medium text-slate-900">{row.title}</div>
        <div className="text-xs text-slate-500">{row.department}</div>
      </td>
      <td className="px-4 py-3 text-slate-700">{row.requester}</td>
      <td className="px-4 py-3 whitespace-nowrap text-slate-700">
        {row.startDate === row.endDate ? dayLabel(row.startDate) : `${dayLabel(row.startDate)} – ${dayLabel(row.endDate)}`}
      </td>
      <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-slate-900 tabular-nums">{peso(row.fund)}</td>
      <td className="px-4 py-3">
        <MaStatusPill status={row.status} />
        {row.waitingOn && <div className="mt-1 text-xs text-slate-500">Waiting on {row.waitingOn}</div>}
        {row.liquidationDue && <div className="mt-1 text-xs font-semibold text-bad">Liquidation due</div>}
        {row.mineToApprove && <div className="mt-1 text-xs font-semibold text-warn">Yours to approve</div>}
      </td>
    </tr>
  );
}
