// Each of Management's (or Finance's, or Dispatch's) people over some days (Aryan, 18 Nov: "every
// person's data, all of it"): hours taking orders on the common screen, orders given and taken over,
// what they did with the ones they moved on, how long each took them from when it was theirs, late,
// open now. Titled as the menu names it (29 Nov, the office pages' check): the desk's own people's
// "Team figures"; the CEO's and the Admin's "Management team figures" and the like.

import type { DeskReport } from "@2mg/api/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { CARD, PageHead, PageState } from "../ui";

const manila = (offsetDays = 0) => {
  const day = new Date(Date.now() + offsetDays * 86_400_000);
  return day.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
};
/** Working minutes as "1h 20m" / "35m". */
const took = (minutes: number | null) => {
  if (minutes === null) return "—";
  const m = Math.round(minutes);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim() : `${m}m`;
};

type Desk = DeskReport["desk"];
type Done = Pick<DeskReport["people"][number], "done" | "packed" | "shipped">;
const DESK_WORDS: Record<Desk, string> = { management: "Management", finance: "Finance", dispatch: "Dispatch" };
/** An order each desk moves on twice, in two of its columns. */
const MOVED_TWICE: Record<Desk, string> = {
  management: "an order held, then approved, is in Held and in Approved",
  finance: "an order held, then let go, is in Held and in Let go to Dispatch",
  dispatch: "an order packed, then shipped, is in Packed and in Shipped",
};

/** The page's title, as the person's menu names it: their own desk's "Team figures"; another
 *  desk's (the CEO, the Admin) "Management team figures". */
export const figuresTitle = (desk: Desk, own: boolean) => (own ? "Team figures" : `${DESK_WORDS[desk]} team figures`);

/** What the desk's people do with an order, each its own column: Management approves, Finance lets
 *  it go to Dispatch, Dispatch packs it and then ships it (two steps, each order once in each: 29
 *  Nov, "Packed or shipped 66" was 33 orders counted twice). */
export const doneColumns = (desk: Desk): { word: string; of: (one: Done) => number }[] =>
  desk === "dispatch"
    ? [
        { word: "Packed", of: (one) => one.packed },
        { word: "Shipped", of: (one) => one.shipped },
      ]
    : [{ word: desk === "management" ? "Approved" : "Let go to Dispatch", of: (one) => one.done }];

export function DeskReportPage() {
  const me = useMe().data;
  const [deskParams] = useSearchParams();
  // The desk's own people see their desk; the CEO and the Admin pick it (?desk=finance).
  const own = me?.role === "management" || me?.role === "finance" || me?.role === "dispatch" ? me.role : null;
  const asked = deskParams.get("desk");
  const desk: "management" | "finance" | "dispatch" = own ?? (asked === "finance" || asked === "dispatch" ? asked : "management");
  const [params, setParams] = useSearchParams();
  const today = manila();
  const monday = (() => {
    const now = new Date(`${today}T00:00:00Z`);
    return manila(-((now.getUTCDay() + 6) % 7));
  })();
  const ranges = [
    { key: "today", label: "Today", from: today, to: today },
    { key: "week", label: "This week", from: monday, to: today },
    { key: "month", label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
  ];
  const range = ranges.find((one) => one.key === params.get("range")) ?? (ranges[0] as (typeof ranges)[number]);
  const query = useQuery({
    queryKey: ["desk", desk, "report", range.from, range.to],
    queryFn: () => api<DeskReport>(`/api/desk/${desk}/report?from=${range.from}&to=${range.to}`),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const columns = doneColumns(desk);
  const totals = data?.people.reduce(
    (sum, one) => ({
      hours: sum.hours + one.hours,
      given: sum.given + one.given,
      took: sum.took + one.took,
      done: sum.done + one.done,
      packed: sum.packed + one.packed,
      shipped: sum.shipped + one.shipped,
      sentBack: sum.sentBack + one.sentBack,
      held: sum.held + one.held,
      rejected: sum.rejected + one.rejected,
      late: sum.late + one.late,
      open: sum.open + one.open,
    }),
    { hours: 0, given: 0, took: 0, done: 0, packed: 0, shipped: 0, sentBack: 0, held: 0, rejected: 0, late: 0, open: 0 },
  );

  return (
    <div>
      <PageHead
        title={figuresTitle(desk, own !== null)}
        // What they did counts each time, so an order moved on twice is in two columns; Speed counts
        // each person's orders once (29 Nov, R6: "43 let go to Dispatch, 7 held" read as Speed's 44).
        sub={`Each person: hours taking orders, orders given, what they did, how long each took (from when it was theirs, working time). Late: over ${desk === "management" ? "4 working hours" : "a working day"}. What they did counts each time: ${MOVED_TWICE[desk]}.`}
        actions={
          <span className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[13px] font-semibold">
            {ranges.map((one) => (
              <button
                key={one.key}
                type="button"
                aria-pressed={one.key === range.key}
                onClick={() => setParams({ range: one.key, ...(deskParams.get("desk") ? { desk: deskParams.get("desk") as string } : {}) }, { replace: true })}
                className={`rounded-md px-3 py-1 ${one.key === range.key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {one.label}
              </button>
            ))}
          </span>
        }
      />
      <PageState query={query} what="the team's figures" />
      {data && totals && (
        <section className={`${CARD} overflow-x-auto p-0`}>
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-head text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Person</th>
                <th className="px-3 py-2.5 text-right font-semibold">Hours taking orders</th>
                <th className="px-3 py-2.5 text-right font-semibold">Given</th>
                <th className="px-3 py-2.5 text-right font-semibold">Took over</th>
                {columns.map((column) => (
                  <th key={column.word} className="px-3 py-2.5 text-right font-semibold">
                    {column.word}
                  </th>
                ))}
                {desk === "management" && <th className="px-3 py-2.5 text-right font-semibold">Sent back</th>}
                <th className="px-3 py-2.5 text-right font-semibold">Held</th>
                <th className="px-3 py-2.5 text-right font-semibold">Cancelled</th>
                <th className="px-3 py-2.5 text-right font-semibold">Time per order</th>
                <th className="px-3 py-2.5 text-right font-semibold">Late</th>
                <th className="px-4 py-2.5 text-right font-semibold">Open now</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {data.people.map((one) => (
                <tr key={one.id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5 font-semibold">
                    <Link to={`/desk/person/${one.id}?range=${range.key}&desk=${desk}`} className="text-slate-900 hover:text-brand hover:underline">
                      {one.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right">{one.hours ? one.hours.toFixed(1) : "—"}</td>
                  <td className="px-3 py-2.5 text-right">{one.given}</td>
                  <td className="px-3 py-2.5 text-right">{one.took}</td>
                  {columns.map((column) => (
                    <td key={column.word} className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                      {column.of(one)}
                    </td>
                  ))}
                  {desk === "management" && <td className="px-3 py-2.5 text-right">{one.sentBack}</td>}
                  <td className="px-3 py-2.5 text-right">{one.held}</td>
                  <td className="px-3 py-2.5 text-right">{one.rejected}</td>
                  <td className="px-3 py-2.5 text-right">{took(one.medianMinutes)}</td>
                  <td className={`px-3 py-2.5 text-right ${one.late ? "font-semibold text-rose-700" : ""}`}>{one.late}</td>
                  <td className="px-4 py-2.5 text-right">{one.open}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                <td className="px-4 py-2.5">All</td>
                <td className="px-3 py-2.5 text-right">{totals.hours ? totals.hours.toFixed(1) : "—"}</td>
                <td className="px-3 py-2.5 text-right">{totals.given}</td>
                <td className="px-3 py-2.5 text-right">{totals.took}</td>
                {columns.map((column) => (
                  <td key={column.word} className="px-3 py-2.5 text-right text-emerald-700">
                    {column.of(totals)}
                  </td>
                ))}
                {desk === "management" && <td className="px-3 py-2.5 text-right">{totals.sentBack}</td>}
                <td className="px-3 py-2.5 text-right">{totals.held}</td>
                <td className="px-3 py-2.5 text-right">{totals.rejected}</td>
                <td className="px-3 py-2.5 text-right">—</td>
                <td className="px-3 py-2.5 text-right">{totals.late}</td>
                <td className="px-4 py-2.5 text-right">{totals.open}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
