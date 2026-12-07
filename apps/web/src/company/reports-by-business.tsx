// All reports, by business (docs/PLAN.md 40, Aryan, 7 Dec: "the business under Javed, under
// Vanessa, it isn't clear; CRR, NBD, all of it should be in one chain; now it is scattered"). The
// company tree's selling businesses on the left, each with its head and its teams under it (Sales &
// Marketing › B2B Telesales › CRR, NBD), with the month's orders and sales; press one and its
// reports list on the right, each opening that page for that business or team alone. The same
// chain as Home's (company/chain.tsx), so a team reads the same here and there.

import type { OrgMenuUnit, TeamBoard } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, shortPeso } from "../ceo";
import { useBoard } from "../team/glance";
import { withUnit } from "../team/switch";
import { CARD, PageState } from "../ui";
import { chainOf, useNotTeams } from "./chain";
import { pagesFor } from "./report-list";

type Door = { to: string; name: string; about: string; field?: boolean };

/** The pages every business and team has, each turned to that box alone by the team switch. */
const FOR_EVERY: Door[] = [
  { to: "/my-team", name: "Team page", about: "Its people, and for each: orders, sales against target, customers, medicines. Any days." },
  { to: "/sales-performance", name: "Sales performance", about: "Its sales today and this month, by Division and by person." },
  { to: "/team-scores", name: "Scorecards", about: "Each of its sellers' score for the month." },
  { to: "/targets", name: "Targets", about: "Each of its seats' target for the month." },
  { to: "/collections", name: "Collections", about: "What its customers owe, by seller, and what came in." },
  { to: "/calls", name: "Calls", about: "Its people's calls: who called whom, how long, how it ended." },
  { to: "/field/report", name: "Visits report", about: "Its field people's visits, planned and made, by person and by day.", field: true },
  { to: "/hr/attendance", name: "Who's working", about: "Who of its people is in, late or away today." },
];
/** The pages a Division has of its own (the tree's Division of the box, or of a box under it):
 *  each shows that Division whole, whichever of its teams is picked. */
const OF_DIVISION: Record<string, string[]> = {
  "RX Business": ["/rx/field"],
  B2B: ["/b2b/team"],
  CLIDP: ["/clidp/team", "/clidp/road"],
  BID: ["/tenders", "/tenders/report", "/tenders/finder"],
};

type Line = { id: number; depth: number; name: string; sub: string; placed: number; sold: number; pct: number | null; people: number };

/** The chain's boxes, top down, without the people. */
export function businessLines(board: TeamBoard, notTeams: ReadonlySet<number> = new Set()): Line[] {
  const out: Line[] = [];
  const walk = (rows: ReturnType<typeof chainOf>) => {
    for (const row of rows) {
      if (row.seat) continue;
      out.push({
        id: Number(row.key.slice(1)),
        depth: row.depth,
        name: row.name,
        sub: row.sub,
        placed: row.sum.placed,
        sold: row.sum.sold,
        pct: row.sum.target > 0 ? Math.round((row.sum.sold / row.sum.target) * 100) : null,
        people: row.sum.who.size,
      });
      walk(row.children);
    }
  };
  walk(chainOf(board, notTeams));
  return out;
}

export function ReportsByBusiness({ role }: { role: string }) {
  const board = useBoard();
  const menu = useQuery({ queryKey: ["org", "menu"], queryFn: () => api<{ units: OrgMenuUnit[] }>("/api/org/menu"), staleTime: 5 * 60_000 });
  const [params, setParams] = useSearchParams();
  const notTeams = useNotTeams(board.data);
  if (!board.data || !notTeams) return <PageState query={board} what="the businesses" />;
  const lines = businessLines(board.data, notTeams);
  if (!lines.length) return <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-[13px] text-slate-500">No selling business is on the company tree yet.</p>;
  const picked = lines.find((line) => String(line.id) === params.get("unit")) ?? (lines[0] as Line);
  const pick = (id: number) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.set("unit", String(id));
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  // The Divisions of the box picked and of every box under it.
  const units = board.data.units;
  const under = (id: number): number[] => [id, ...units.filter((unit) => unit.parentId === id).flatMap((unit) => under(unit.id))];
  const divisions = new Set(under(picked.id).map((id) => units.find((unit) => unit.id === id)?.division ?? ""));
  const office = menu.data?.units.find((unit) => unit.id === picked.id)?.office ?? false;
  const mine = new Map(pagesFor(role).map((page) => [page.to, page]));
  const own = Object.entries(OF_DIVISION)
    .filter(([division]) => divisions.has(division))
    .flatMap(([, pages]) => pages)
    .flatMap((to) => {
      const page = mine.get(to);
      return page ? [{ to, name: page.name, about: page.about }] : [];
    });
  const doors = FOR_EVERY.filter((door) => !(door.field && office)).map((door) => ({ ...door, to: withUnit(door.to, String(picked.id)) }));
  const list = (rows: Door[]) => (
    <ul className={`${CARD} divide-y divide-slate-100 overflow-hidden`}>
      {rows.map((door) => (
        <li key={door.to}>
          <Link to={door.to} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-slate-900">{door.name}</span>
              <span className="block truncate text-[12.5px] text-slate-500">{door.about}</span>
            </span>
            <ChevronRight size={17} className="shrink-0 text-slate-300" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <nav aria-label="Businesses and their teams" className={`${CARD} min-w-0 overflow-hidden`}>
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Business · head · team — this month</div>
        <ul>
          {lines.map((line) => {
            const on = line.id === picked.id;
            return (
              <li key={line.id} className={line.depth === 0 ? "border-t border-slate-200 first:border-t-0" : "border-t border-slate-100"}>
                <button
                  type="button"
                  onClick={() => pick(line.id)}
                  aria-pressed={on}
                  className={`flex w-full items-center gap-2 py-2.5 pr-3 text-left ${on ? "bg-emerald-50" : "hover:bg-slate-50"}`}
                  style={{ paddingLeft: `${1 + line.depth * 1.1}rem` }}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-slate-900 ${line.depth === 0 ? "text-[15px] font-bold" : "text-[13.5px] font-semibold"}`}>{line.name}</span>
                    <span className="block truncate text-[12px] text-slate-500">{line.sub}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-semibold text-slate-900 tabular-nums" title={exactPeso(line.sold)}>
                      {shortPeso(line.sold)}
                    </span>
                    <span className="block text-[11.5px] text-slate-500 tabular-nums">
                      {counted(line.placed, "order")}
                      {line.pct !== null && ` · ${line.pct}%`}
                    </span>
                  </span>
                  <ChevronRight size={16} className={`shrink-0 ${on ? "text-emerald-700" : "text-slate-300"}`} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-slate-200 px-4 py-2 text-[11.5px] text-slate-500">
          Sold: invoiced this month, without VAT, and its share of the target.{" "}
          <Link to="/company/sales" className="font-semibold text-brand-dark hover:underline">
            Company tree →
          </Link>
        </p>
      </nav>
      <section aria-labelledby="business-reports" className="min-w-0">
        <h2 id="business-reports" className="px-1 text-[15px] font-semibold text-slate-900">
          Reports of {picked.name}
        </h2>
        <p className="mb-1.5 px-1 text-[12.5px] text-slate-500">
          {picked.sub} · {counted(picked.placed, "order")} and {shortPeso(picked.sold)} sold this month. Each report opens for {picked.name} alone.
        </p>
        {list(doors)}
        {own.length > 0 && (
          <>
            <h3 className="mt-4 mb-1.5 px-1 text-[13px] font-semibold text-slate-900">
              Its Division's own pages <span className="font-normal text-slate-500">· each shows the Division whole</span>
            </h3>
            {list(own)}
          </>
        )}
      </section>
    </div>
  );
}
