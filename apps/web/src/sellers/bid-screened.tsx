// Government Bidding's Screened Tenders (the bidding team, 3 Dec 2026), as the team's old system had
// the page: the tenders added to Screened on PhilGEPS and PS-PhilGEPS, the counts on top, search,
// portal, filters and sort, grouped by the day they were screened; Remove, View details, and the
// Excel export (one row per line of our molecules).

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Link2, PhilippinePeso, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, CARD, dayLabel, PageHead, PageState, Pill, Problem, peso, Tile, count, useAction } from "../ui";
import { makeZip } from "../zip";

type Line = { description: string; abcTotal: number | null; toCheck: boolean };
type Screened = {
  id: number;
  source: "philgeps" | "ps";
  refNo: string;
  type: string;
  agency: string | null;
  title: string;
  molecules: string[];
  lines: Line[];
  abc: number | null;
  publishedOn: string | null;
  closingAt: string | null;
  screenedAt: string;
  screenedBy: string | null;
  tenderId: number | null;
  tenderCode: string | null;
  files: { id: number; name: string }[];
};

const PORTAL = { philgeps: "PhilGEPS", ps: "PS-PhilGEPS" } as const;
const SORTS = [
  ["added", "Recently added"],
  ["published", "Recently published"],
  ["closing", "Closing soonest"],
  ["budget", "Biggest budget"],
] as const;
type Sort = (typeof SORTS)[number][0];
const RANGES = [
  ["any", "Any"],
  ["today", "Today"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
] as const;
type Range = (typeof RANGES)[number][0];

/** A moment's day in Manila, YYYY-MM-DD. */
const manilaDay = (at: string | Date) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const manilaTime = (at: string) =>
  new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const WEEKDAY = (day: string) => new Date(`${day}T00:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "short" });
/** Our molecule lines of a tender: the lines read, else the molecules named on the notice. */
const linesOf = (one: Screened): Line[] =>
  one.lines.length ? one.lines : one.molecules.map((name) => ({ description: name, abcTotal: null, toCheck: false }));

/** The Excel export: one row per line of our molecules, as the old system's Opportunity sheet. */
function exportExcel(list: Screened[]) {
  const head = ["Source", "Reference", "Type", "Procuring agency", "Title", "Our molecule line", "Line ABC (PHP)", "Published", "Closing", "Added by", "Added on"];
  const body = list.flatMap((one) =>
    linesOf(one).map((line) => [
      PORTAL[one.source],
      one.refNo,
      one.type,
      one.agency ?? "",
      one.title,
      line.description,
      line.abcTotal === null ? "" : (line.abcTotal / 100).toFixed(2),
      one.publishedOn ?? "",
      one.closingAt ? manilaTime(one.closingAt) : "",
      one.screenedBy ?? "",
      manilaTime(one.screenedAt),
    ]),
  );
  const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const csv = `﻿${[head, ...body].map((row) => row.map(cell).join(",")).join("\r\n")}`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `screened-tenders-${manilaDay(new Date())}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// Characters Windows doesn't allow in a file or folder name are dropped (as the old system did).
const safeName = (text: string | null) =>
  String(text ?? "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
/** Two files of one name are kept as "name (2).pdf". */
function uniqueName(name: string, used: Set<string>): string {
  const clean = safeName(name) || "file";
  let candidate = clean;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = clean.replace(/(\.[^.]*)?$/, ` (${n})$1`);
  used.add(candidate.toLowerCase());
  return candidate;
}

/** Download documents (as the old system): the papers of the tenders listed, in one ZIP; each
 *  tender a folder "<reference>-<hospital>". Says how far it is while it works. */
async function downloadDocuments(list: Screened[], say: (text: string) => void): Promise<{ tenders: number; files: number; none: string[] }> {
  const entries: { name: string; bytes: Uint8Array }[] = [];
  const folders = new Set<string>();
  const none: string[] = [];
  let tenders = 0;
  for (const [at, one] of list.entries()) {
    if (!one.files.length) {
      none.push(one.refNo);
      continue;
    }
    say(`Tender ${at + 1} of ${list.length}…`);
    const folder = uniqueName([safeName(one.refNo), safeName(one.agency)].filter(Boolean).join("-").slice(0, 150) || "Documents", folders);
    const used = new Set<string>();
    for (const file of one.files) {
      const response = await fetch(`/api/tenders/found/files/${file.id}`, { credentials: "include" });
      if (!response.ok) throw new Error(`${one.refNo}, ${file.name}: it could not be fetched (${response.status}).`);
      entries.push({ name: `${folder}/${uniqueName(file.name, used)}`, bytes: new Uint8Array(await response.arrayBuffer()) });
    }
    tenders += 1;
  }
  if (entries.length) {
    say("Zipping…");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(makeZip(entries));
    link.download = `SCREENED DOCUMENTS ${manilaDay(new Date())}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return { tenders, files: entries.length, none };
}

function Filter<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <select
      aria-label={label}
      className="h-9 rounded-full border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50"
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {label}: {text}
        </option>
      ))}
    </select>
  );
}

export function BidScreenedPage() {
  const queries = useQueryClient();
  const action = useAction();
  const query = useQuery({ queryKey: ["tenders", "screened-list"], queryFn: () => api<Screened[]>("/api/bidding/screened") });
  const [find, setFind] = useState("");
  const [portal, setPortal] = useState<"all" | "philgeps" | "ps">("all");
  const [product, setProduct] = useState("all");
  const [type, setType] = useState("all");
  const [agency, setAgency] = useState("all");
  const [by, setBy] = useState("all");
  const [sort, setSort] = useState<Sort>("added");
  const [range, setRange] = useState<Range>("any");
  const all = query.data ?? [];

  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const today = manilaDay(new Date());
  const since = range === "any" ? null : range === "today" ? today : manilaDay(new Date(Date.now() - (Number(range) - 1) * 86_400_000));
  const filtered = all.filter(
    (one) =>
      (product === "all" || one.molecules.includes(product)) &&
      (type === "all" || one.type === type) &&
      (agency === "all" || one.agency === agency) &&
      (by === "all" || one.screenedBy === by) &&
      (!since || manilaDay(one.screenedAt) >= since) &&
      words.every((word) =>
        [one.refNo, one.title, one.agency ?? "", ...one.molecules, ...one.lines.map((line) => line.description)].some((text) => text.toLowerCase().includes(word)),
      ),
  );
  const shown = filtered.filter((one) => portal === "all" || one.source === portal);
  const sorted = [...shown].sort((a, b) =>
    sort === "published"
      ? (b.publishedOn ?? "").localeCompare(a.publishedOn ?? "")
      : sort === "closing"
        ? (a.closingAt ?? "9999").localeCompare(b.closingAt ?? "9999")
        : sort === "budget"
          ? (b.abc ?? 0) - (a.abc ?? 0)
          : b.screenedAt.localeCompare(a.screenedAt),
  );
  // Grouped by the day screened when sorted by it, as the old page; one list otherwise.
  const groups: [string | null, Screened[]][] = [];
  for (const one of sorted) {
    const key = sort === "added" ? manilaDay(one.screenedAt) : null;
    const last = groups.at(-1);
    if (last && last[0] === key) last[1].push(one);
    else groups.push([key, [one]]);
  }

  const lines = shown.flatMap(linesOf);
  const lineAbc = lines.reduce((sum, line) => sum + (line.abcTotal ?? 0), 0);
  const distinct = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b));
  const products = distinct(all.flatMap((one) => one.molecules));
  const types = distinct(all.map((one) => one.type));
  const agencies = distinct(all.map((one) => one.agency));
  const people = distinct(all.map((one) => one.screenedBy));
  const filtering = product !== "all" || type !== "all" || agency !== "all" || by !== "all" || range !== "any";

  const [downloading, setDownloading] = useState("");
  const [said, setSaid] = useState<{ good: boolean; text: string } | null>(null);
  const download = async () => {
    setSaid(null);
    setDownloading("Starting…");
    try {
      const { tenders, files, none } = await downloadDocuments(shown, setDownloading);
      const noFiles = none.length ? ` No documents yet: ${none.join(", ")}.` : "";
      setSaid(
        files
          ? { good: true, text: `Downloaded ${count(files)} ${files === 1 ? "document" : "documents"} of ${count(tenders)} screened ${tenders === 1 ? "tender" : "tenders"}, one folder each.${noFiles}` }
          : { good: false, text: `No documents to download.${noFiles}` },
      );
    } catch (error) {
      setSaid({ good: false, text: `Download failed: ${error instanceof Error ? error.message : String(error)}` });
    }
    setDownloading("");
  };

  const remove = (one: Screened) =>
    void action.run(async () => {
      await api(`/api/tenders/found/${one.id}/screen`, { method: "POST", body: { on: false } });
      await queries.invalidateQueries({ queryKey: ["tenders"] });
    });

  return (
    <div className="mx-auto max-w-screen-xl space-y-4">
      <PageHead
        title="Screened Tenders"
        sub="Tenders added with “Add to Screened” in View details on PhilGEPS and PS-PhilGEPS"
        actions={
          all.length > 0 && (
            <span className="flex flex-wrap items-center gap-2">
              <Button onClick={() => exportExcel(shown)} disabled={shown.length === 0}>
                <Download className="size-4" /> Export Excel ({count(shown.length)})
              </Button>
              <Button variant="primary" onClick={() => void download()} disabled={!!downloading || shown.length === 0}>
                <Download className="size-4" /> {downloading || `Download documents (${count(shown.length)})`}
              </Button>
            </span>
          )
        }
      />
      {said && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-[13px] ${said.good ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
          {said.text}
        </p>
      )}
      {!query.data ? (
        <PageState query={query} what="the screened tenders" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile
              label="Screened tenders"
              icon={FileText}
              value={count(shown.length)}
              sub={`${count(shown.filter((one) => one.source === "philgeps").length)} PhilGEPS · ${count(shown.filter((one) => one.source === "ps").length)} PS-PhilGEPS`}
            />
            <Tile label="With our molecules" tone="good" icon={Link2} value={count(lines.length)} sub="molecule lines for the Excel export" />
            <Tile label="Total ABC value" tone="info" icon={PhilippinePeso} value={peso(lineAbc)} sub="ABC totals of our molecule lines" />
          </div>
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className="field h-10 w-full pl-9"
              placeholder="Search reference no., title, agency name or molecule…"
              aria-label="Search the screened tenders"
              value={find}
              onChange={(event) => setFind(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Portal">
            {(
              [
                ["all", "All", filtered.length],
                ["philgeps", "PhilGEPS", filtered.filter((one) => one.source === "philgeps").length],
                ["ps", "PS-PhilGEPS", filtered.filter((one) => one.source === "ps").length],
              ] as const
            ).map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                aria-pressed={portal === key}
                onClick={() => setPortal(key)}
                className={`h-9 rounded-full border px-4 text-[13px] ${portal === key ? "border-sky-300 bg-sky-50 font-semibold text-sky-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                {label} <span className="text-slate-400">({count(n)})</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Filter label="Our product" value={product} options={[["all", "All"], ...products.map((name) => [name, name] as const)]} onChange={setProduct} />
            <Filter label="Type" value={type} options={[["all", "All"], ...types.map((name) => [name, name] as const)]} onChange={setType} />
            <Filter label="Procuring Agency" value={agency} options={[["all", "All"], ...agencies.map((name) => [name, name] as const)]} onChange={setAgency} />
            <Filter label="Added by" value={by} options={[["all", "All"], ...people.map((name) => [name, name] as const)]} onChange={setBy} />
            <Filter label="Sort" value={sort} options={SORTS} onChange={setSort} />
            <Filter label="Date range" value={range} options={RANGES} onChange={setRange} />
            {filtering && (
              <button
                type="button"
                className="text-[12.5px] font-semibold text-slate-600 underline"
                onClick={() => {
                  setProduct("all");
                  setType("all");
                  setAgency("all");
                  setBy("all");
                  setRange("any");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
          <Problem message={action.problem?.message} />
          {sorted.length === 0 ? (
            <section className={`${CARD} px-4 py-8 text-center text-[13px] text-slate-500`}>
              {all.length === 0 ? "Nothing screened yet. Add a tender worth bidding on from Bid Match." : "No screened tender matches the search and filters."}
            </section>
          ) : (
            groups.map(([day, list]) => (
              <section key={day ?? "all"} className="space-y-2">
                {day && (
                  <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    Screened {day === today ? "today" : WEEKDAY(day)} · {dayLabel(day)}
                    <span className="text-[12.5px] font-normal text-slate-500">
                      · {count(list.length)} {list.length === 1 ? "tender" : "tenders"}
                    </span>
                  </h2>
                )}
                <div className={`${CARD} overflow-x-auto`}>
                  <table className="w-full min-w-[980px] text-left text-[13px]">
                    <thead className="border-b border-slate-100 text-[12px] text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Source</th>
                        <th className="px-3 py-2.5 font-medium">Reference</th>
                        <th className="px-3 py-2.5 font-medium">Type</th>
                        <th className="px-3 py-2.5 font-medium">Procuring Agency</th>
                        <th className="px-3 py-2.5 font-medium">Molecules</th>
                        <th className="px-3 py-2.5 font-medium">Published</th>
                        <th className="px-3 py-2.5 font-medium">Added</th>
                        <th className="px-4 py-2.5 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {list.map((one) => {
                        const ours = linesOf(one);
                        const toCheck = one.lines.filter((line) => line.toCheck).length;
                        return (
                          <tr key={one.id} className="align-top">
                            <td className="px-4 py-3">
                              <Pill tone="info">{PORTAL[one.source]}</Pill>
                            </td>
                            <td className="px-3 py-3 font-mono text-[12.5px] text-slate-800">
                              {one.refNo}
                              {toCheck > 0 && (
                                <span className="mt-1 block" title="Lines for our molecules where our medicine is not settled yet: pick it in View details">
                                  <Pill tone="warn">⚠ {count(toCheck)} to check</Pill>
                                </span>
                              )}
                              {one.tenderId && (
                                <Link to={`/tenders/${one.tenderId}`} className="mt-1 block font-sans text-[12px] font-semibold text-emerald-700 hover:underline">
                                  Tender {one.tenderCode}
                                </Link>
                              )}
                            </td>
                            <td className="px-3 py-3">{one.type ? <Pill tone="info">{one.type}</Pill> : "—"}</td>
                            <td className="max-w-64 px-3 py-3">
                              <div className="font-medium text-slate-900 uppercase">{one.agency ?? "Agency not read"}</div>
                              <div className="mt-0.5 line-clamp-4 text-[12px] text-slate-500">{one.title}</div>
                            </td>
                            <td className="max-w-60 px-3 py-3 text-[12.5px] text-emerald-800">
                              {ours.slice(0, 3).map((line, at) => (
                                <div key={at}>{line.description}</div>
                              ))}
                              {ours.length > 3 && <div className="text-slate-500">+{count(ours.length - 3)} more</div>}
                              {ours.length === 0 && <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-slate-700">{one.publishedOn ? dayLabel(one.publishedOn) : "—"}</td>
                            <td className="px-3 py-3 text-slate-700">
                              {one.screenedBy ?? "—"}
                              <div className="text-[12px] text-slate-500">{manilaTime(one.screenedAt)}</div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-3">
                                {!one.tenderId && (
                                  <Button small onClick={() => remove(one)} disabled={action.busy}>
                                    Remove
                                  </Button>
                                )}
                                <Link to={`/tenders/finder/${one.id}`} className="text-[12.5px] font-semibold text-sky-700 hover:underline">
                                  View details →
                                </Link>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
