// Sales incentives (20 Dec 2026, Aryan: "yes, make that, but it is according to their KPIs"). The
// CEO sets the slabs (from a % of target: a % of the month's sales without VAT and/or a fixed
// amount), from this month or a later one; the highest slab reached counts for the whole month.
// Each seller's month is read here as My KPIs counts it. Once a month has ended, HR adds it to the
// next payroll, whose release the CEO approves as always. The CEO and HR open this page.

import type {
  IncentiveRow,
  IncentiveSlab,
  IncentivesPage,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgePercent,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import {
  Button,
  CARD,
  INPUT,
  PageHead,
  PageState,
  Pill,
  Problem,
  peso,
  useAction,
} from "../ui";

const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
/** One slab in words: "1% of the month's sales + ₱2,000". */
export const slabWords = (slab: IncentiveSlab) =>
  [
    slab.salesBps ? `${slab.salesBps / 100}% of the month's sales` : null,
    slab.fixed ? peso(slab.fixed) : null,
  ]
    .filter(Boolean)
    .join(" + ");

type Row = { from: string; percent: string; fixed: string };
const rowOf = (slab: IncentiveSlab): Row => ({
  from: String(slab.fromPercent),
  percent: slab.salesBps ? String(slab.salesBps / 100) : "",
  fixed: slab.fixed ? String(slab.fixed / 100) : "",
});
const numberOf = (typed: string) => {
  const clean = typed.replace(/[₱,%\s]/g, "");
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) ? n : Number.NaN;
};

export function IncentivesPage() {
  const [params, setParams] = useSearchParams();
  const month = params.get("month");
  const query = useQuery({
    queryKey: ["incentives", month ?? "now"],
    queryFn: () =>
      api<IncentivesPage>(`/api/incentives${month ? `?month=${month}` : ""}`),
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="the sales incentives" />;
  const go = (to: string | null) => setParams(to ? { month: to } : {});
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Sales incentives"
        sub="By My KPIs: each seller's sales without VAT against their target"
        actions={
          <div className="flex items-center gap-1 text-sm">
            <button
              type="button"
              aria-label="Month before"
              onClick={() => go(data.before)}
              className="rounded-md p-1.5 hover:bg-slate-100"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-32 text-center font-semibold">
              {monthLabel(data.month)}
            </span>
            <button
              type="button"
              aria-label="Month after"
              disabled={!data.after}
              onClick={() =>
                go(data.after === data.today.slice(0, 7) ? null : data.after)
              }
              className="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        }
      />
      <Slabs data={data} />
      <Month data={data} />
    </div>
  );
}

/** The slabs counting for the month; the CEO changes them for this month or a later one. */
function Slabs({ data }: { data: IncentivesPage }) {
  const [editing, setEditing] = useState(false);
  const plan = data.plan;
  return (
    <section
      className={`${CARD} flex flex-col gap-3 p-4`}
      aria-labelledby="slabs-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="slabs-title"
          className="flex items-center gap-2 text-[15px] font-semibold"
        >
          <BadgePercent
            className="size-4 text-emerald-700"
            aria-hidden="true"
          />{" "}
          The slabs
          {plan && (
            <span className="text-[12px] font-normal text-slate-500">
              since {monthLabel(plan.startsOn)}
            </span>
          )}
        </h2>
        {data.can.setPlan && !editing && (
          <Button small onClick={() => setEditing(true)}>
            {plan ? "Change the slabs" : "Set the slabs"}
          </Button>
        )}
      </div>
      {editing ? (
        <SlabForm data={data} onDone={() => setEditing(false)} />
      ) : plan && plan.slabs.length ? (
        <>
          <ul className="flex flex-col divide-y divide-slate-100 rounded-xl border border-slate-200">
            {plan.slabs.map((slab) => (
              <li
                key={slab.fromPercent}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="font-semibold tabular-nums">
                  From {slab.fromPercent}% of target
                </span>
                <span className="text-slate-700">{slabWords(slab)}</span>
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-slate-500">
            The highest slab a seller reaches counts for the whole month's
            sales. No target, no incentive.
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-500">
          {plan
            ? "No incentive from " + monthLabel(plan.startsOn) + "."
            : "No slabs yet: nobody is shown an incentive."}
          {data.can.setPlan ? "" : " The CEO sets them."}
        </p>
      )}
      {data.coming && !editing && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          From {monthLabel(data.coming.startsOn)}:{" "}
          {data.coming.slabs.length
            ? data.coming.slabs
                .map((slab) => `${slab.fromPercent}% → ${slabWords(slab)}`)
                .join("; ")
            : "no incentive"}
          .
        </p>
      )}
    </section>
  );
}

function SlabForm({
  data,
  onDone,
}: {
  data: IncentivesPage;
  onDone: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const thisMonth = data.today.slice(0, 7);
  const [startsOn, setStartsOn] = useState(thisMonth);
  const [rows, setRows] = useState<Row[]>([]);
  // The form opens on the slabs that would count for the month picked.
  useEffect(() => {
    const base =
      data.coming && startsOn >= data.coming.startsOn ? data.coming : data.plan;
    setRows(
      base?.slabs.length
        ? base.slabs.map(rowOf)
        : [{ from: "100", percent: "", fixed: "" }],
    );
  }, [startsOn, data.coming, data.plan]);
  const months = [0, 1, 2, 3].map((by) => shiftMonth(thisMonth, by));
  const slabs = rows.map((row) => ({
    fromPercent: numberOf(row.from),
    salesBps: Math.round(numberOf(row.percent) * 100),
    fixed: Math.round(numberOf(row.fixed) * 100),
  }));
  const bad = slabs.some(
    (one) =>
      !(one.fromPercent > 0) ||
      Number.isNaN(one.salesBps) ||
      Number.isNaN(one.fixed) ||
      (!one.salesBps && !one.fixed),
  );
  const change = (index: number, patch: Partial<Row>) =>
    setRows(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  async function save() {
    const ok = await action.run(async () => {
      await api("/api/incentives/plan", {
        body: {
          startsOn,
          slabs: [...slabs].sort((a, b) => a.fromPercent - b.fromPercent),
        },
      });
    });
    if (ok) {
      await queries.invalidateQueries({ queryKey: ["incentives"] });
      onDone();
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <label className="flex max-w-xs flex-col gap-1 text-[12px] font-semibold text-slate-700">
        Counts from
        <select
          className={INPUT}
          value={startsOn}
          onChange={(event) => setStartsOn(event.target.value)}
        >
          {months.map((one) => (
            <option key={one} value={one}>
              {monthLabel(one)}
              {one === thisMonth ? " (this month)" : ""}
            </option>
          ))}
        </select>
      </label>
      <ul className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li
            key={index}
            className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
          >
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              From % of target
              <input
                className={INPUT}
                inputMode="decimal"
                value={row.from}
                placeholder="100"
                onChange={(event) =>
                  change(index, { from: event.target.value })
                }
              />
              {action.at(`slabs.${index}.fromPercent`) && (
                <span className="font-normal text-rose-700">
                  {action.at(`slabs.${index}.fromPercent`)}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              % of the month's sales
              <input
                className={INPUT}
                inputMode="decimal"
                value={row.percent}
                placeholder="0"
                onChange={(event) =>
                  change(index, { percent: event.target.value })
                }
              />
              {action.at(`slabs.${index}.salesBps`) && (
                <span className="font-normal text-rose-700">
                  {action.at(`slabs.${index}.salesBps`)}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              And/or a fixed ₱
              <input
                className={INPUT}
                inputMode="decimal"
                value={row.fixed}
                placeholder="0"
                onChange={(event) =>
                  change(index, { fixed: event.target.value })
                }
              />
              {action.at(`slabs.${index}.fixed`) && (
                <span className="font-normal text-rose-700">
                  {action.at(`slabs.${index}.fixed`)}
                </span>
              )}
            </label>
            <div className="col-span-2 flex items-end justify-end sm:col-span-1">
              <Button
                small
                onClick={() => setRows(rows.filter((_, at) => at !== index))}
                aria-label={`Take the slab from ${row.from || "?"}% off`}
              >
                <Trash2 size={14} aria-hidden="true" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {rows.length === 0 && (
        <p className="text-[13px] text-slate-500">
          No slabs: no incentive from {monthLabel(startsOn)}.
        </p>
      )}
      <Problem
        message={
          action.problem?.field?.startsWith("slabs.")
            ? null
            : (action.problem?.message ?? null)
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button
          small
          onClick={() =>
            setRows([...rows, { from: "", percent: "", fixed: "" }])
          }
        >
          <Plus size={14} aria-hidden="true" /> Add a slab
        </Button>
        <Button
          small
          variant="primary"
          disabled={action.busy || bad}
          onClick={() => void save()}
        >
          {action.busy ? "Saving…" : "Save the slabs"}
        </Button>
        <Button small onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** The month's sellers: sales, % of target, slab reached, incentive; HR's step onto the payroll. */
function Month({ data }: { data: IncentivesPage }) {
  const queries = useQueryClient();
  const action = useAction();
  const [said, setSaid] = useState<string | null>(null);
  const payMonth = shiftMonth(data.month, 1);
  async function send() {
    let answer: { people: number; total: number } | null = null;
    const ok = await action.run(async () => {
      answer = await api<{ people: number; total: number }>(
        `/api/incentives/${data.month}/send`,
        { body: {} },
      );
    });
    if (ok && answer) {
      const done = answer as { people: number; total: number };
      setSaid(
        `Added: ${done.people} ${done.people === 1 ? "person" : "people"}, ${peso(done.total)} on ${monthLabel(payMonth)}'s payroll.`,
      );
      await queries.invalidateQueries({ queryKey: ["incentives"] });
    }
  }
  const earners = data.rows.filter((one) => one.amount > 0).length;
  return (
    <section
      className={`${CARD} overflow-hidden`}
      aria-labelledby="month-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 id="month-title" className="text-[15px] font-semibold">
            {monthLabel(data.month)}
            {data.running ? " so far" : ""}
          </h2>
          <p className="text-[12px] text-slate-500">
            {data.rows.length} with a target · {earners} reached a slab ·{" "}
            <b className="text-slate-800">{peso(data.total)}</b>
            {data.noTarget ? ` · ${data.noTarget} with no target` : ""}
          </p>
        </div>
        {data.sent ? (
          <Pill tone="good">
            On {monthLabel(data.sent.payMonth)}'s payroll · by {data.sent.by}
          </Pill>
        ) : data.can.send ? (
          <Button
            small
            variant="primary"
            disabled={action.busy}
            onClick={() => void send()}
          >
            {action.busy
              ? "Adding…"
              : `Add to ${monthLabel(payMonth)}'s payroll`}
          </Button>
        ) : data.whyNotSend ? (
          <span className="text-[12px] text-slate-500">{data.whyNotSend}</span>
        ) : null}
      </div>
      <Problem message={action.problem?.message ?? null} />
      {said && (
        <p className="px-4 pt-3 text-[12px] font-medium text-emerald-700">
          {said}{" "}
          <Link
            to={`/hr/payroll/${payMonth}`}
            className="underline underline-offset-2"
          >
            Open the payroll
          </Link>
        </p>
      )}
      {data.rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">
          Nobody has a target this month. Targets are set on Targets.
        </p>
      ) : (
        <>
          {/* A phone: one block per person, the incentive on the right. */}
          <ul className="divide-y divide-slate-100 sm:hidden">
            {data.rows.map((one) => (
              <li
                key={one.personId}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  {one.seat && (
                    <div className="text-[12px] font-semibold text-slate-500">
                      {one.seat}
                    </div>
                  )}
                  <div className="font-semibold text-slate-900">{one.name}</div>
                  <div className="text-[12px] text-slate-600 tabular-nums">
                    {peso(one.sales)} of {peso(one.target)} ·{" "}
                    <b>{one.percent}%</b>
                    {one.reached !== null ? ` · slab ${one.reached}%+` : ""}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <span
                    className={
                      one.amount
                        ? "font-semibold text-emerald-700"
                        : "text-slate-400"
                    }
                  >
                    {peso(one.amount)}
                  </span>
                  <PaidNote paid={one.paid} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm [&_td]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-2">Seat · person</th>
                  <th className="px-3 py-2 text-right">
                    Sales without VAT · target
                  </th>
                  <th className="px-3 py-2 text-right">% of target</th>
                  <th className="px-3 py-2">Slab</th>
                  <th className="px-4 py-2 text-right">Incentive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((one) => (
                  <tr key={one.personId}>
                    <td className="px-4 py-2.5 !whitespace-normal">
                      {one.seat && (
                        <div className="text-[12px] font-semibold text-slate-500">
                          {one.seat}
                        </div>
                      )}
                      <div className="font-semibold text-slate-900">
                        {one.name}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <div>{peso(one.sales)}</div>
                      <div className="text-[12px] text-slate-500">
                        of {peso(one.target)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {one.percent}%
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {one.reached !== null ? `${one.reached}%+` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums !whitespace-normal">
                      <span
                        className={
                          one.amount
                            ? "font-semibold text-emerald-700"
                            : "text-slate-400"
                        }
                      >
                        {peso(one.amount)}
                      </span>
                      <PaidNote paid={one.paid} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** Why a sent incentive isn't plainly on a payslip. */
function PaidNote({ paid }: { paid: IncentiveRow["paid"] }) {
  const note =
    paid === "not_employed"
      ? "Not on the payroll (left)"
      : paid === "removed"
        ? "Taken off the payslip by HR"
        : paid === "no_salary"
          ? "No payslip until their salary is on record"
          : null;
  return note ? (
    <div
      className={`ml-auto max-w-40 text-[11px] ${paid === "removed" ? "text-rose-700" : "text-amber-700"}`}
    >
      {note}
    </div>
  ) : null;
}
