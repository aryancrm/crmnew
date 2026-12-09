// The report maker (docs/PLAN.md 39, Aryan, 7 Dec: "see how a custom report is made in Zoho,
// build it better in ours"). One page: what to report on, the days and which date they count by,
// what to compare with, what to group by, the columns, the filters. The report is under the
// choices, always fresh: its count and totals, a chart when grouped, the table. Every row opens
// the record behind it; a grouped row opens the list behind its number; a name opens that
// customer, medicine or person. It is kept under a name, shared, and taken out as Excel or CSV.

import type { ReportAsk, ReportCatalog, ReportColumn, ReportFilter, ReportResult, ReportRow, SavedReport } from "@2mg/api/types";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Columns3, Download, Filter, Plus, Printer, Save, Star, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { shortPeso } from "../ceo";
import { EmptyState } from "../no-results";
import { Bars } from "../team/charts";
import { Button, count, dayLabel, Dialog, PageState, peso, Problem, useOpenOnPress } from "../ui";

const SELECT = "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[13.5px] text-slate-800";
const LABEL = "text-[11px] font-semibold tracking-wide text-slate-500 uppercase";

/** The address that opens a report as asked (a ready-made one, or the list behind a number). */
export const reportHref = (ask: ReportAsk, title?: string) =>
  `/reports/new?a=${encodeURIComponent(JSON.stringify(ask))}${title ? `&t=${encodeURIComponent(title)}` : ""}`;

function readAsk(text: string | null): ReportAsk | null {
  if (!text) return null;
  try {
    const ask = JSON.parse(text) as ReportAsk;
    return ask && typeof ask === "object" && typeof ask.source === "string" ? ask : null;
  } catch {
    return null;
  }
}

export function cell(column: ReportColumn, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (column.kind === "money") return peso(Number(value));
  if (column.kind === "number") return count(Number(value));
  if (column.kind === "percent") return `${Number(value) > 0 ? "+" : ""}${Number(value).toFixed(1)}%`;
  if (column.kind === "date") return /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? dayLabel(String(value)) : String(value);
  return String(value);
}
const change = (now: number, before: number) => (before > 0 ? `${now >= before ? "+" : "−"}${Math.abs(Math.round(((now - before) / before) * 1000) / 10)}%` : null);

export async function download(ask: ReportAsk, format: "xlsx" | "csv", name: string) {
  const response = await fetch("/api/report-maker/file", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ask, format, name }),
  });
  if (!response.ok) throw new Error("Couldn't make the file. Try again.");
  const file = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? `report.${format}`;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportMakerPage() {
  const id = Number(useParams().id) || 0;
  const [params] = useSearchParams();
  const catalog = useQuery({ queryKey: ["report-maker", "catalog"], queryFn: () => api<ReportCatalog>("/api/report-maker/catalog"), staleTime: 600_000 });
  const saved = useQuery({ queryKey: ["report-maker", "saved", id], queryFn: () => api<SavedReport>(`/api/report-maker/saved/${id}`), enabled: id > 0 });
  if (!catalog.data) return <PageState query={catalog} what="the report maker" />;
  if (id > 0 && !saved.data) return <PageState query={saved} what="the report" />;
  const asked = readAsk(params.get("a"));
  // The choices as they stand are in the address, so Back from an opened row brings the report
  // back as it was. A kept report starts from its own choices.
  return <Maker key={id} catalog={catalog.data} saved={saved.data ?? null} start={asked ?? saved.data?.ask ?? null} title={params.get("t")} />;
}

function Maker({ catalog, saved, start, title }: { catalog: ReportCatalog; saved: SavedReport | null; start: ReportAsk | null; title: string | null }) {
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const open = useOpenOnPress();
  const first = catalog.sources.find((one) => one.key === start?.source) ?? catalog.sources[0];
  const [params, setParams] = useSearchParams();
  const urlAsk = params.get("a");
  const written = useRef(urlAsk);
  const [ask, setAsk] = useState<ReportAsk>(() => start ?? { source: first?.key ?? "orders" });
  const [picking, setPicking] = useState<"columns" | "filters" | "save" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = Boolean(saved && urlAsk);
  // Another report opened on this same page (the list behind a number, or Back to the one before):
  // its choices are in the address, and it starts at the top.
  useEffect(() => {
    if (urlAsk === written.current) return;
    written.current = urlAsk;
    setAsk(readAsk(urlAsk) ?? saved?.ask ?? { source: first?.key ?? "orders" });
    window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlAsk]);
  const write = (next: ReportAsk) => {
    const text = JSON.stringify(next);
    written.current = text;
    setAsk(next);
    setParams(
      (before) => {
        const after = new URLSearchParams(before);
        after.set("a", text);
        return after;
      },
      { replace: true, state: location.state },
    );
  };
  const source = catalog.sources.find((one) => one.key === ask.source) ?? first;
  const here = `${location.pathname}${location.search}`;

  const query = useQuery({
    queryKey: ["report-maker", "run", ask],
    queryFn: () => api<ReportResult>("/api/report-maker/run", { body: ask }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const data = query.data;
  // What the server understood (the defaults filled in) is what the pickers show.
  const now = data && data.source === ask.source ? data.ask : ask;
  const set = (next: Partial<ReportAsk>) => write({ ...now, ...next });
  const stars = useQuery({ queryKey: ["report-maker", "stars"], queryFn: () => api<string[]>("/api/report-maker/stars") });
  const starKey = saved ? `saved:${saved.id}` : null;
  const starred = Boolean(starKey && stars.data?.includes(starKey));

  if (!source) return <EmptyState title="Nothing to report on for your desk." />;
  const fieldOf = (key: string) => source.fields.find((one) => one.key === key);
  const groupable = source.fields.filter((one) => one.kind !== "money" && one.kind !== "number");
  const groups = now.groupBy ?? [];
  const groupValue = (at: number) => groups[at] ?? "";
  const setGroup = (at: number, value: string) => {
    const next = [...groups];
    if (value) next[at] = value;
    else next.splice(at, 1);
    set({ groupBy: next.filter(Boolean), sort: null });
  };
  const filters = now.filters ?? [];
  const name = saved?.name ?? title ?? `New report: ${source.label}`;
  const hasDays = source.dates.length > 0;
  const sortBy = (column: ReportColumn) => {
    const on = now.sort?.key === column.key;
    set({ sort: { key: column.key, dir: on ? (now.sort?.dir === "asc" ? "desc" : "asc") : column.kind === "text" || column.kind === "date" ? "asc" : "desc" } });
  };
  const file = async (format: "xlsx" | "csv") => {
    setBusy(true);
    setProblem(null);
    try {
      await download(now, format, saved?.name ?? title ?? source.label);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const star = async () => {
    if (!starKey) return;
    await api("/api/report-maker/stars", { body: { key: starKey, on: !starred } });
    await client.invalidateQueries({ queryKey: ["report-maker", "stars"] });
  };
  const firstSum = data?.columns.find((column) => column.total && column.kind === "money") ?? data?.columns.find((column) => column.key === "n");

  return (
    <div className="mx-auto flex w-full max-w-[100rem] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-[21px] leading-tight font-semibold tracking-tight text-slate-900">
              {name}
              {saved && changed ? <span className="ml-2 text-[12px] font-medium text-amber-700">changed, not saved</span> : null}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saved && (
            <Button onClick={star} title={starred ? "Take the star off" : "Star it: it shows at the top of Reports"}>
              <Star size={16} className={starred ? "fill-amber-400 text-amber-500" : ""} aria-hidden="true" /> {starred ? "Starred" : "Star"}
            </Button>
          )}
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Print
          </Button>
          <Button onClick={() => file("csv")} disabled={busy || !data}>
            <Download size={16} aria-hidden="true" /> CSV
          </Button>
          <Button onClick={() => file("xlsx")} disabled={busy || !data}>
            <Download size={16} aria-hidden="true" /> Excel
          </Button>
          <Button variant="primary" onClick={() => setPicking("save")} disabled={!data}>
            <Save size={16} aria-hidden="true" /> {saved ? "Save" : "Save report"}
          </Button>
        </div>
      </div>
      {saved?.about && <p className="text-[13px] text-slate-600">{saved.about}</p>}

      {/* The choices. */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 print:hidden">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="flex flex-col gap-1">
            <span className={LABEL}>Report on</span>
            <select
              className={`${SELECT} min-w-52 font-semibold`}
              value={source.key}
              onChange={(event) => write({ source: event.target.value })}
            >
              {catalog.sources.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.label}
                </option>
              ))}
            </select>
          </label>
          {hasDays && (
            <>
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Days</span>
                <select className={SELECT} value={now.range ?? source.range} onChange={(event) => set({ range: event.target.value, ...(event.target.value === "custom" && data?.days ? { from: data.days.from, to: data.days.to } : {}) })}>
                  {catalog.ranges.map((one) => (
                    <option key={one.key} value={one.key}>
                      {one.label}
                    </option>
                  ))}
                </select>
              </label>
              {now.range === "custom" && (
                <div className="flex items-end gap-1.5">
                  <label className="flex flex-col gap-1">
                    <span className={LABEL}>From</span>
                    <input type="date" className={SELECT} value={now.from ?? data?.days?.from ?? ""} max={now.to ?? undefined} onChange={(event) => event.target.value && set({ from: event.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={LABEL}>To</span>
                    <input type="date" className={SELECT} value={now.to ?? data?.days?.to ?? ""} min={now.from ?? undefined} onChange={(event) => event.target.value && set({ to: event.target.value })} />
                  </label>
                </div>
              )}
              {source.dates.length > 1 && (
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>Count by</span>
                  <select className={SELECT} value={now.dateField ?? source.dates[0]} onChange={(event) => set({ dateField: event.target.value })}>
                    {source.dates.map((key) => (
                      <option key={key} value={key}>
                        {fieldOf(key)?.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Compare with</span>
                <select className={SELECT} value={now.range === "all" ? "none" : (now.compare ?? "none")} disabled={now.range === "all"} onChange={(event) => set({ compare: event.target.value as ReportAsk["compare"] })}>
                  <option value="none">Nothing</option>
                  <option value="period">The days before</option>
                  <option value="year">The same days last year</option>
                </select>
              </label>
            </>
          )}
          <label className="flex flex-col gap-1">
            <span className={LABEL}>Group by</span>
            <GroupSelect value={groupValue(0)} onChange={(value) => setGroup(0, value)} fields={groupable} buckets={catalog.buckets} none="Nothing: every row" />
          </label>
          {/* Up to four, one after the other: who sold → to whom → which batch → expiry (PLAN 43). */}
          {[1, 2, 3]
            .filter((at) => groups.length >= at)
            .map((at) => (
              <label key={at} className="flex flex-col gap-1">
                <span className={LABEL}>Then by</span>
                <GroupSelect value={groupValue(at)} onChange={(value) => setGroup(at, value)} fields={groupable} buckets={catalog.buckets} none="Nothing" />
              </label>
            ))}
          <div className="ml-auto flex items-end gap-2">
            <Button onClick={() => setPicking("columns")}>
              <Columns3 size={16} aria-hidden="true" /> Columns <span className="rounded-md bg-slate-100 px-1.5 text-[12px] text-slate-600">{(now.columns ?? source.columns).length}</span>
            </Button>
            <Button onClick={() => setPicking("filters")}>
              <Filter size={16} aria-hidden="true" /> Filters <span className="rounded-md bg-slate-100 px-1.5 text-[12px] text-slate-600">{filters.length}</span>
            </Button>
          </div>
        </div>
        {filters.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <span className="text-[12px] text-slate-500">Only where {filters.length > 1 ? (now.match === "any" ? "any of:" : "all of:") : ""}</span>
            {filters.map((filter, at) => (
              <span key={`${filter.field}-${at}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 py-1 pr-1 pl-2.5 text-[12.5px] text-emerald-900">
                <button type="button" className="hover:underline" onClick={() => setPicking("filters")}>
                  {filterWords(catalog, source, filter)}
                </button>
                <button type="button" aria-label="Take this filter off" className="grid size-5 place-items-center rounded-full hover:bg-emerald-100" onClick={() => set({ filters: filters.filter((_, n) => n !== at) })}>
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      <Problem message={problem ?? (query.isError ? (query.error as Error).message : null)} />

      {data && (
        <>
          {/* What it adds up to. */}
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Tile label={data.rowsLabel} value={count(data.grouped ? (data.totals.n ?? 0) : data.count)} before={data.totalsBefore?.n === undefined ? null : { now: data.grouped ? (data.totals.n ?? 0) : data.count, then: data.totalsBefore.n, show: count }} />
            {data.columns
              .filter((column) => column.total && column.key !== "n" && !/^b\d+$/.test(column.key))
              .slice(0, 4)
              .map((column) => {
                const beforeKey = data.grouped ? column.key : column.key;
                const then = data.totalsBefore?.[beforeKey];
                const show = column.kind === "money" ? peso : count;
                return <Tile key={column.key} label={column.label} value={show(data.totals[column.key] ?? 0)} before={then === undefined ? null : { now: data.totals[column.key] ?? 0, then, show }} />;
              })}
          </section>
          <p className="text-[12.5px] text-slate-500">
            {data.sourceLabel}
            {data.days ? ` · ${dayLabel(data.days.from)} to ${dayLabel(data.days.to)}, by ${data.dateLabel?.toLowerCase()}` : " · all time"}
            {data.before ? ` · compared with ${dayLabel(data.before.from)} to ${dayLabel(data.before.to)}` : ""}
            {data.grouped ? ` · ${count(data.count)} ${data.count === 1 ? "group" : "groups"}` : ""}. Press a row to open what is behind it.
          </p>

          {data.grouped && data.rows.length > 1 && firstSum && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 print:hidden">
              <h2 className="mb-3 text-[13px] font-semibold text-slate-700">
                {firstSum.label} by {data.columns[0]?.label.toLowerCase()}
                {data.rows.length > 12 ? " · the first 12" : ""}
              </h2>
              <Bars
                rows={data.rows.slice(0, 12).map((row, at) => ({
                  key: at,
                  label: [row.g0, row.g1, row.g2, row.g3].filter((part) => part !== undefined && part !== null).join(" · "),
                  value: Number(row[firstSum.key] ?? 0),
                  to: row._drill ? reportHref(row._drill, `${name.replace(/^New report: /, "")}: ${String(row.g0)}`) : undefined,
                }))}
                format={firstSum.kind === "money" ? shortPeso : count}
              />
            </section>
          )}

          <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-white ${query.isPlaceholderData ? "opacity-60" : ""}`}>
            {data.rows.length === 0 ? (
              <EmptyState title="Nothing matches.">Pick other days, or take a filter off.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[13.5px]">
                  <thead>
                    <tr>
                      {data.columns.map((column) => {
                        const right = column.kind === "money" || column.kind === "number" || column.kind === "percent";
                        const on = now.sort?.key === column.key;
                        return (
                          <th key={column.key} className={`border-b border-slate-200 bg-slate-50/80 px-3 py-2.5 text-[11px] font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase first:pl-4 last:pr-4 ${right ? "text-right" : "text-left"}`}>
                            <button type="button" onClick={() => sortBy(column)} className={`inline-flex items-center gap-1 uppercase hover:text-slate-900 ${on ? "text-slate-900" : ""}`}>
                              {column.label}
                              {on && (now.sort?.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row, n) => {
                      const to = rowTo(row, name);
                      return (
                        <tr key={n} onClick={to ? open(to) : undefined} className={`border-b border-slate-100 last:border-b-0 ${to ? "cursor-pointer hover:bg-emerald-50/50" : ""}`}>
                          {data.columns.map((column, at) => {
                            const right = column.kind === "money" || column.kind === "number" || column.kind === "percent";
                            const words = cell(column, row[column.key]);
                            const link = row._links?.[column.key];
                            const tone = column.kind === "percent" && row[column.key] !== null ? (Number(row[column.key]) >= 0 ? "text-emerald-700" : "text-rose-700") : "";
                            return (
                              <td key={column.key} className={`px-3 py-2.5 first:pl-4 last:pr-4 ${right ? "text-right whitespace-nowrap tabular-nums" : ""} ${at === 0 ? "font-semibold text-slate-900" : "text-slate-700"} ${tone}`}>
                                {link && words !== "—" ? (
                                  <Link to={link} state={{ from: here }} className="text-emerald-800 hover:underline" title={`Open ${words}`}>
                                    {words}
                                  </Link>
                                ) : (
                                  words
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      {data.columns.map((column, at) => (
                        <td key={column.key} className={`border-t-2 border-slate-200 px-3 py-2.5 first:pl-4 last:pr-4 ${at === 0 ? "" : "text-right whitespace-nowrap tabular-nums"}`}>
                          {at === 0
                            ? `Total · ${count(data.grouped ? (data.totals.n ?? 0) : data.count)} ${data.rowsLabel.toLowerCase()}`
                            : column.total && data.totals[column.key] !== undefined
                              ? cell(column, data.totals[column.key])
                              : ""}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {data.count > data.rows.length && (
              <p className="border-t border-slate-100 px-4 py-2.5 text-[12.5px] text-slate-500 print:hidden">
                Showing the first {count(data.rows.length)} of {count(data.count)}. The totals count all of them; Excel and CSV hold all of them.
              </p>
            )}
          </section>
        </>
      )}
      {!data && !query.isError && <PageState query={query} what="the report" />}

      {picking === "columns" && <ColumnsDialog source={source} picked={now.columns ?? source.columns} onClose={() => setPicking(null)} onSave={(columns) => { set({ columns, sort: null }); setPicking(null); }} />}
      {picking === "filters" && (
        <FiltersDialog
          catalog={catalog}
          source={source}
          filters={filters}
          match={now.match ?? "all"}
          onClose={() => setPicking(null)}
          onSave={(next, match) => {
            set({ filters: next, match });
            setPicking(null);
          }}
        />
      )}
      {picking === "save" && (
        <SaveDialog
          catalog={catalog}
          saved={saved}
          ask={now}
          suggested={title ?? ""}
          ceo={me.data?.role === "ceo"}
          onClose={() => setPicking(null)}
          onSaved={async (made) => {
            setPicking(null);
            client.setQueryData(["report-maker", "saved", made.id], made);
            await client.invalidateQueries({ queryKey: ["report-maker", "saved"], exact: true });
            written.current = null;
            setAsk(made.ask);
            navigate(`/reports/saved/${made.id}`, { replace: true, state: location.state });
          }}
          onRemoved={async () => {
            // Forgotten here too, so its old address says it is gone and never shows the copy kept in memory.
            if (saved) client.removeQueries({ queryKey: ["report-maker", "saved", saved.id] });
            await client.invalidateQueries({ queryKey: ["report-maker"] });
            navigate("/reports");
          }}
        />
      )}
    </div>
  );
}

/** Where a row leads: the record's own page, or for a grouped row the list behind its number. */
function rowTo(row: ReportRow, name: string): string | null {
  if (row._drill) return reportHref(row._drill, `${name.replace(/^New report: /, "")}: ${[row.g0, row.g1, row.g2, row.g3].filter((part) => part !== undefined && part !== null).join(" · ")}`);
  return row._link ?? null;
}

function Tile({ label, value, before }: { label: string; value: string; before: { now: number; then: number; show: (value: number) => string } | null }) {
  const moved = before ? change(before.now, before.then) : null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <div className="truncate text-[12px] font-semibold text-slate-500">{label}</div>
      <div className="mt-1 text-[20px] font-bold text-slate-900 tabular-nums">{value}</div>
      {before && (
        <div className="mt-0.5 text-[12px] text-slate-500">
          before: {before.show(before.then)}
          {moved && <span className={`ml-1.5 font-semibold ${before.now >= before.then ? "text-emerald-700" : "text-rose-700"}`}>{moved}</span>}
        </div>
      )}
    </div>
  );
}

function GroupSelect({
  value,
  onChange,
  fields,
  buckets,
  none,
}: {
  value: string;
  onChange: (value: string) => void;
  fields: ReportCatalog["sources"][number]["fields"];
  buckets: ReportCatalog["buckets"];
  none: string;
}) {
  const headings = [...new Set(fields.map((field) => field.group))];
  return (
    <select className={SELECT} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{none}</option>
      {headings.map((heading) => (
        <optgroup key={heading} label={heading}>
          {fields
            .filter((field) => field.group === heading)
            .flatMap((field) =>
              field.kind === "date"
                ? buckets.map((bucket) => (
                    <option key={`${field.key}@${bucket.key}`} value={`${field.key}@${bucket.key}`}>
                      {field.label}, {bucket.label}
                    </option>
                  ))
                : [
                    <option key={field.key} value={field.key}>
                      {field.label}
                    </option>,
                  ],
            )}
        </optgroup>
      ))}
    </select>
  );
}

/** A stored value in plain words: "ready_for_invoice" reads "Ready for invoice". */
const plain = (value: string) => value.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

function filterWords(catalog: ReportCatalog, source: ReportCatalog["sources"][number], filter: ReportFilter): string {
  const field = source.fields.find((one) => one.key === filter.field);
  if (!field) return "A filter";
  if (filter.op === "id") return `${field.label}: this one only`;
  const op = catalog.ops[field.kind].find((one) => one.key === filter.op);
  const show = (value: unknown) => (field.kind === "date" && typeof value === "string" ? dayLabel(value) : field.kind === "money" ? `₱${Number(value).toLocaleString("en-PH")}` : String(value ?? ""));
  const value = Array.isArray(filter.value) ? filter.value.map(plain).join(", ") : op?.needs === 0 ? "" : show(filter.value);
  return `${field.label} ${op?.label ?? filter.op} ${value}${op?.needs === 2 ? ` and ${show(filter.value2)}` : ""}`.trim();
}

/** The columns: on the left every field under its heading with a search, on the right the ones
 *  picked, in the order they show. */
function ColumnsDialog({ source, picked, onClose, onSave }: { source: ReportCatalog["sources"][number]; picked: string[]; onClose: () => void; onSave: (columns: string[]) => void }) {
  const [list, setList] = useState(picked);
  const [q, setQ] = useState("");
  const text = q.trim().toLowerCase();
  const headings = [...new Set(source.fields.map((field) => field.group))];
  const move = (at: number, by: number) => {
    const next = [...list];
    const [one] = next.splice(at, 1);
    if (one) next.splice(at + by, 0, one);
    setList(next);
  };
  return (
    <Dialog title="Columns" sub="Tick what to show. On the right, the order they show in." onClose={onClose} wide>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search a column" className={`${SELECT} mb-2 w-full`} />
          <div className="max-h-[22rem] overflow-y-auto rounded-xl border border-slate-200 p-2">
            {headings.map((heading) => {
              const fields = source.fields.filter((field) => field.group === heading && (!text || field.label.toLowerCase().includes(text)));
              if (!fields.length) return null;
              return (
                <div key={heading} className="mb-2 last:mb-0">
                  <div className={`${LABEL} px-1.5 py-1`}>{heading}</div>
                  {fields.map((field) => (
                    <label key={field.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-[13.5px] hover:bg-slate-50">
                      <input
                        type="checkbox"
                        className="size-4 accent-emerald-600"
                        checked={list.includes(field.key)}
                        onChange={() => setList(list.includes(field.key) ? list.filter((key) => key !== field.key) : [...list, field.key])}
                      />
                      {field.label}
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <div className={`${LABEL} mb-2 flex h-9 items-center`}>Showing {list.length}, in this order</div>
          <ol className="max-h-[22rem] overflow-y-auto rounded-xl border border-slate-200 p-2">
            {list.map((key, at) => (
              <li key={key} className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[13.5px] hover:bg-slate-50">
                <span className="w-5 text-right text-[12px] text-slate-400 tabular-nums">{at + 1}</span>
                <span className="min-w-0 flex-1 truncate pl-1">{source.fields.find((field) => field.key === key)?.label ?? key}</span>
                <button type="button" aria-label="Move up" disabled={at === 0} onClick={() => move(at, -1)} className="grid size-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" aria-label="Move down" disabled={at === list.length - 1} onClick={() => move(at, 1)} className="grid size-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowDown className="size-3.5" />
                </button>
                <button type="button" aria-label="Take it off" onClick={() => setList(list.filter((one) => one !== key))} className="grid size-7 place-items-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700">
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
            {!list.length && <li className="px-2 py-6 text-center text-[13px] text-slate-500">Tick at least one column.</li>}
          </ol>
        </div>
      </div>
      <div className="mt-4 flex justify-between gap-2">
        <Button onClick={() => setList(source.columns)}>The usual columns</Button>
        <span className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!list.length} onClick={() => onSave(list)}>
            Show these
          </Button>
        </span>
      </div>
    </Dialog>
  );
}

/** The filters: a field, how to compare, a value; all of them or any of them. */
function FiltersDialog({
  catalog,
  source,
  filters,
  match,
  onClose,
  onSave,
}: {
  catalog: ReportCatalog;
  source: ReportCatalog["sources"][number];
  filters: ReportFilter[];
  match: "all" | "any";
  onClose: () => void;
  onSave: (filters: ReportFilter[], match: "all" | "any") => void;
}) {
  const [list, setList] = useState<ReportFilter[]>(filters.length ? filters : [{ field: source.fields[0]?.key ?? "", op: catalog.ops[source.fields[0]?.kind ?? "text"][0]?.key ?? "contains", value: "" }]);
  const [how, setHow] = useState(match);
  const [problem, setProblem] = useState<string | null>(null);
  const headings = [...new Set(source.fields.map((field) => field.group))];
  const change = (at: number, next: Partial<ReportFilter>) => setList(list.map((one, n) => (n === at ? { ...one, ...next } : one)));
  const apply = () => {
    for (const one of list) {
      const field = source.fields.find((field) => field.key === one.field);
      const op = field && catalog.ops[field.kind].find((item) => item.key === one.op);
      if (!field || (!op && one.op !== "id")) return setProblem("Pick a field and how to compare on every line.");
      if (op?.needs === "list" && !(Array.isArray(one.value) && one.value.length)) return setProblem(`${field.label}: tick at least one.`);
      if ((op?.needs === 1 || op?.needs === 2) && !String(one.value ?? "").trim()) return setProblem(`${field.label}: write what to compare with.`);
      if (op?.needs === 2 && !String(one.value2 ?? "").trim()) return setProblem(`${field.label}: write both ends.`);
    }
    onSave(list, how);
  };
  return (
    <Dialog title="Filters" sub="Only the rows that pass show in the report and count in its totals." onClose={onClose} wide>
      {list.length > 1 && (
        <div className="mb-3 flex items-center gap-2 text-[13.5px]">
          Show a row when
          <select className={SELECT} value={how} onChange={(event) => setHow(event.target.value as "all" | "any")}>
            <option value="all">all of these are true</option>
            <option value="any">any of these is true</option>
          </select>
        </div>
      )}
      <ol className="flex flex-col gap-2">
        {list.map((filter, at) => {
          const field = source.fields.find((one) => one.key === filter.field);
          const ops = field ? catalog.ops[field.kind] : [];
          const op = ops.find((one) => one.key === filter.op);
          return (
            <li key={at} className="flex flex-wrap items-start gap-2 rounded-xl border border-slate-200 p-2">
              <span className="grid h-9 w-7 place-items-center text-[12px] font-semibold text-slate-400">{at + 1}</span>
              <select
                className={`${SELECT} min-w-44`}
                aria-label="Field"
                value={filter.field}
                onChange={(event) => {
                  const next = source.fields.find((one) => one.key === event.target.value);
                  change(at, { field: event.target.value, op: next ? (catalog.ops[next.kind][0]?.key ?? "") : "", value: next?.kind === "choice" ? [] : "", value2: null });
                }}
              >
                {headings.map((heading) => (
                  <optgroup key={heading} label={heading}>
                    {source.fields
                      .filter((one) => one.group === heading)
                      .map((one) => (
                        <option key={one.key} value={one.key}>
                          {one.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              {filter.op === "id" ? (
                <span className="flex h-9 items-center text-[13px] text-slate-600">this one only (from the row you opened)</span>
              ) : (
                <>
                  <select className={SELECT} aria-label="How to compare" value={filter.op} onChange={(event) => change(at, { op: event.target.value })}>
                    {ops.map((one) => (
                      <option key={one.key} value={one.key}>
                        {one.label}
                      </option>
                    ))}
                  </select>
                  {field && op?.needs === "list" && <ChoicePicker source={source.key} field={field.key} picked={Array.isArray(filter.value) ? filter.value : []} onChange={(value) => change(at, { value })} />}
                  {field && (op?.needs === 1 || op?.needs === 2) && (
                    <input
                      className={`${SELECT} min-w-40 flex-1`}
                      aria-label="Value"
                      type={field.kind === "date" ? "date" : field.kind === "money" || field.kind === "number" ? "number" : "text"}
                      placeholder={field.kind === "money" ? "Pesos" : field.kind === "number" ? "A number" : "Write here"}
                      value={typeof filter.value === "string" ? filter.value : ""}
                      onChange={(event) => change(at, { value: event.target.value })}
                    />
                  )}
                  {field && op?.needs === 2 && (
                    <>
                      <span className="flex h-9 items-center text-[13px] text-slate-500">and</span>
                      <input
                        className={`${SELECT} min-w-40 flex-1`}
                        aria-label="Second value"
                        type={field.kind === "date" ? "date" : "number"}
                        value={filter.value2 ?? ""}
                        onChange={(event) => change(at, { value2: event.target.value })}
                      />
                    </>
                  )}
                </>
              )}
              <button type="button" aria-label="Take this filter off" onClick={() => setList(list.filter((_, n) => n !== at))} className="ml-auto grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700">
                <Trash2 className="size-4" />
              </button>
            </li>
          );
        })}
      </ol>
      {!list.length && <p className="rounded-xl border border-dashed border-slate-300 px-3 py-5 text-center text-[13px] text-slate-500">No filter: every row shows.</p>}
      <button
        type="button"
        className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-emerald-700 hover:underline"
        onClick={() => setList([...list, { field: source.fields[0]?.key ?? "", op: catalog.ops[source.fields[0]?.kind ?? "text"][0]?.key ?? "contains", value: "" }])}
      >
        <Plus className="size-4" /> Add a filter
      </button>
      <Problem message={problem} />
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={apply}>
          Show the report
        </Button>
      </div>
    </Dialog>
  );
}

/** A field's values as they are in the data now, each with how many rows have it. */
function ChoicePicker({ source, field, picked, onChange }: { source: string; field: string; picked: string[]; onChange: (value: string[]) => void }) {
  const query = useQuery({
    queryKey: ["report-maker", "choices", source, field],
    queryFn: () => api<{ value: string; label: string; count: number }[]>(`/api/report-maker/choices?source=${source}&field=${field}`),
    staleTime: 60_000,
  });
  const all = useMemo(() => {
    const found = query.data ?? [];
    const known = new Set(found.map((one) => one.value));
    // A value picked before that no row has today still shows, ticked.
    return [...found, ...picked.filter((value) => !known.has(value)).map((value) => ({ value, label: plain(value), count: 0 }))];
  }, [query.data, picked]);
  if (!query.data) return <span className="flex h-9 items-center text-[13px] text-slate-500">{query.isError ? "Couldn't read the values." : "Reading…"}</span>;
  return (
    <div className="flex min-w-40 flex-1 flex-wrap gap-x-3 gap-y-1 py-1.5">
      {all.map((one) => (
        <label key={one.value} className="flex cursor-pointer items-center gap-1.5 text-[13.5px]">
          <input type="checkbox" className="size-4 accent-emerald-600" checked={picked.includes(one.value)} onChange={() => onChange(picked.includes(one.value) ? picked.filter((value) => value !== one.value) : [...picked, one.value])} />
          {one.label} <span className="text-[12px] text-slate-400">{count(one.count)}</span>
        </label>
      ))}
    </div>
  );
}

/** Keeping a report: its name, a line about it, who else opens it. */
function SaveDialog({
  catalog,
  saved,
  ask,
  suggested,
  ceo,
  onClose,
  onSaved,
  onRemoved,
}: {
  catalog: ReportCatalog;
  saved: SavedReport | null;
  ask: ReportAsk;
  suggested: string;
  ceo: boolean;
  onClose: () => void;
  onSaved: (made: SavedReport) => void;
  onRemoved: () => void;
}) {
  const [name, setName] = useState(saved?.name ?? suggested);
  const [about, setAbout] = useState(saved?.about ?? "");
  const [share, setShare] = useState<SavedReport["share"]>(saved?.share ?? "me");
  const [roles, setRoles] = useState<string[]>(saved?.roles ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const canChange = !saved || saved.canChange;
  const send = async (asNew: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await api<SavedReport>(saved && !asNew ? `/api/report-maker/saved/${saved.id}` : "/api/report-maker/saved", { body: { name, about, share, roles, ask } }));
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      await api(`/api/report-maker/saved/${saved.id}/remove`, { method: "POST", body: {} });
      onRemoved();
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title={saved ? "Save the report" : "Save this report"} sub="It keeps the choices, not the figures: opened later, it shows that day's figures." onClose={onClose} busy={busy}>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Name</span>
        <input className={`${SELECT} w-full`} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Sales by seller, this month" autoFocus />
      </label>
      <label className="mt-3 flex flex-col gap-1">
        <span className={LABEL}>What it is for (not needed)</span>
        <textarea className="min-h-16 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13.5px]" value={about} onChange={(event) => setAbout(event.target.value)} />
      </label>
      <fieldset className="mt-3">
        <legend className={LABEL}>Who opens it</legend>
        <div className="mt-1.5 flex flex-col gap-1.5 text-[13.5px]">
          {(
            [
              ["me", "Only me"],
              ["roles", "The desks I tick"],
              ["everyone", "Everyone who can open the report maker (CEO, Admin, Management, Finance)"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="share" className="size-4 accent-emerald-600" checked={share === key} onChange={() => setShare(key)} />
              {label}
            </label>
          ))}
          {share === "roles" && (
            <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
              {catalog.roles.map((role) => (
                <label key={role.key} className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" className="size-4 accent-emerald-600" checked={roles.includes(role.key)} onChange={() => setRoles(roles.includes(role.key) ? roles.filter((one) => one !== role.key) : [...roles, role.key])} />
                  {role.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </fieldset>
      {saved && !canChange && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">This report is {saved.by}'s. Save yours as a new one{ceo ? "" : "; only they or the CEO change this one"}.</p>}
      <Problem message={problem} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {saved && canChange ? (
          sure ? (
            <span className="flex items-center gap-2 text-[13px] text-slate-600">
              Take it off the lists?
              <Button small variant="danger" onClick={remove} disabled={busy}>
                Yes, remove
              </Button>
              <Button small onClick={() => setSure(false)}>
                No
              </Button>
            </span>
          ) : (
            <Button onClick={() => setSure(true)}>
              <Trash2 size={15} aria-hidden="true" /> Remove
            </Button>
          )
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          {saved && (
            <Button onClick={() => send(true)} disabled={busy || !name.trim() || name.trim() === saved.name}>
              Save as a new one
            </Button>
          )}
          {canChange && (
            <Button variant="primary" onClick={() => send(false)} disabled={busy || !name.trim()}>
              {saved ? "Save the changes" : "Save"}
            </Button>
          )}
        </span>
      </div>
    </Dialog>
  );
}
