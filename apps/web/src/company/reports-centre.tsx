// The Reports page (docs/PLAN.md 39, Aryan, 7 Dec: "the reports are not easy to reach, I can't
// tell what is where"): every report this person opens, in one list. A search over all of them,
// the starred ones first, the reports kept from the report maker, then each group. One press
// opens a report; the star keeps it at the top.

import type { ReportCatalog, SavedReport } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FilePlus2, Star } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { reportsFor } from "../books/reports";
import { SearchBox } from "../buying/shared";
import { EmptyState } from "../no-results";
import { CARD, count, dayLabel, PageHead, Tabs } from "../ui";
import { BOOKS_GROUP, MAKER_ROLES, pagesFor, readyFor, REPORT_GROUPS, type ReportEntry, searchWords } from "./report-list";

type Row = ReportEntry & { tag?: string };

/** Two of the money reports are the same figures as a page of their own. */
const SAME_AS_PAGE: Record<string, string> = { customers: "/key-reports/customers", channels: "/key-reports/channels" };

export function Reports() {
  const me = useMe();
  const client = useQueryClient();
  const role = me.data?.role ?? "";
  const maker = MAKER_ROLES.includes(role);
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const tab = params.get("show") ?? "all";
  const set = (key: string, value: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value && value !== "all") next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const catalog = useQuery({ queryKey: ["report-maker", "catalog"], queryFn: () => api<ReportCatalog>("/api/report-maker/catalog"), enabled: maker, staleTime: 600_000 });
  const saved = useQuery({ queryKey: ["report-maker", "saved"], queryFn: () => api<SavedReport[]>("/api/report-maker/saved"), enabled: maker });
  const stars = useQuery({ queryKey: ["report-maker", "stars"], queryFn: () => api<string[]>("/api/report-maker/stars"), enabled: maker });
  const starred = useMemo(() => new Set(stars.data ?? []), [stars.data]);

  const kept: Row[] = (saved.data ?? []).map((one) => ({
    key: `saved:${one.id}`,
    name: one.name,
    about: [one.about, `${one.sourceLabel} · ${one.mine ? "yours" : `by ${one.by}`} · changed ${dayLabel(one.updatedAt.slice(0, 10))}`].filter(Boolean).join(" · "),
    to: `/reports/saved/${one.id}`,
    group: "Kept reports",
    tag: one.mine ? (one.share === "me" ? "Only you" : "Shared by you") : "Shared with you",
  }));
  const sources = (catalog.data?.sources ?? []).map((one) => one.key);
  const pages = pagesFor(role);
  const all: Row[] = useMemo(
    () => [
      ...pages,
      ...reportsFor(role)
        // The same report as one of the pages above is listed once, as that page.
        .filter((one) => !pages.some((page) => page.to === SAME_AS_PAGE[one.key]))
        .map((one) => ({ key: `books:${one.key}`, name: one.title, about: one.about, to: `/books/reports/${one.key}`, group: BOOKS_GROUP[one.group] ?? "Taxes & accounts" })),
      ...readyFor(sources).map((one) => ({ ...one, tag: "Can be changed" })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, sources.join(",")],
  );
  const text = q.trim().toLowerCase();
  const needed = searchWords(text);
  const passes = (row: Row) => {
    if (!text) return true;
    const hay = `${row.name} ${row.about} ${row.group}`.toLowerCase();
    return needed.every((word) => hay.includes(word) || (word.length > 3 && word.endsWith("s") && hay.includes(word.slice(0, -1))));
  };
  const groups = REPORT_GROUPS.map((group) => ({ group, rows: all.filter((row) => row.group === group) })).filter((one) => one.rows.length);
  const starredRows = [...kept, ...all].filter((row) => starred.has(row.key));
  const tabs = [
    { key: "all", label: "All", count: all.length + kept.length },
    ...(maker ? [{ key: "starred", label: "Starred", count: starredRows.length }, { key: "kept", label: "Kept reports", count: kept.length }] : []),
    ...groups.map((one) => ({ key: one.group, label: one.group, count: one.rows.length })),
  ];
  const shown: { title: string; rows: Row[]; empty?: string }[] =
    tab === "starred"
      ? [{ title: "Starred", rows: starredRows, empty: "No star yet. Press the star beside a report and it stays at the top." }]
      : tab === "kept"
        ? [{ title: "Kept reports", rows: kept, empty: "No report kept yet. Create one, press Save, and it is listed here." }]
        : tab !== "all"
          ? groups.filter((one) => one.group === tab).map((one) => ({ title: one.group, rows: one.rows }))
          : [
              ...(starredRows.length ? [{ title: "Starred", rows: starredRows }] : []),
              ...(kept.length ? [{ title: "Kept reports", rows: kept }] : []),
              ...groups.map((one) => ({ title: one.group, rows: one.rows })),
            ];
  // How near a report's name is to what was typed: every word in the name first, the shorter name before the longer.
  const near = (row: Row) => (needed.every((word) => row.name.toLowerCase().includes(word.replace(/s$/, ""))) ? 0 : 1000) + row.name.length;
  const sifted = shown.map((one) => ({ ...one, rows: one.rows.filter(passes) })).filter((one) => one.rows.length || (!text && one.empty));
  const hits = [...new Map(sifted.flatMap((one) => one.rows).map((row) => [row.key, row])).values()].sort((a, b) => near(a) - near(b));
  const found = text && tab === "all" ? (hits.length ? [{ title: "Found", rows: hits }] : []) : sifted;
  const star = async (key: string) => {
    await api("/api/report-maker/stars", { body: { key, on: !starred.has(key) } });
    await client.invalidateQueries({ queryKey: ["report-maker", "stars"] });
  };

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3">
      <PageHead
        // The menu's own words, so the line above the title doesn't say it a second time.
        title="All reports"
        sub={`${count(all.length + kept.length)} reports, all here. Press one to open it; in a report, press a row to open what is behind it.`}
        actions={
          maker && (
            <Link to="/reports/new" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-[14px] font-semibold text-white hover:bg-brand-dark">
              <FilePlus2 size={17} aria-hidden="true" /> Create a report
            </Link>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={(value) => set("q", value)} placeholder="Search every report: sales by customer, VAT, stock, visits…" />
      </div>
      <Tabs tabs={tabs} value={tabs.some((one) => one.key === tab) ? tab : "all"} onChange={(key) => set("show", key)} wrap />
      {found.length === 0 &&
        (text ? (
          <EmptyState title={`No report is named like “${q}”.`}>{maker ? "Create it: pick what to report on, the days, the columns and the filters." : "Try another word."}</EmptyState>
        ) : (
          <EmptyState title="No report here for your desk.">Your own figures are on your Home and in your menu.</EmptyState>
        ))}
      {found.map((part) => (
        <section key={part.title}>
          <h2 className="mb-1.5 flex items-baseline gap-2 px-1 text-[13px] font-semibold text-slate-900">
            {part.title} <span className="text-[12px] font-normal text-slate-500">{part.rows.length}</span>
          </h2>
          {part.rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-[13px] text-slate-500">{part.empty}</p>
          ) : (
            <ul className={`${CARD} divide-y divide-slate-100 overflow-hidden`}>
              {part.rows.map((row) => (
                <li key={`${part.title}-${row.key}`} className="flex items-stretch hover:bg-slate-50">
                  {maker && (
                    <button
                      type="button"
                      onClick={() => star(row.key)}
                      aria-pressed={starred.has(row.key)}
                      aria-label={starred.has(row.key) ? `Take the star off ${row.name}` : `Star ${row.name}`}
                      title={starred.has(row.key) ? "Take the star off" : "Star it: it stays at the top"}
                      className="grid w-11 shrink-0 place-items-center text-slate-300 hover:text-amber-500"
                    >
                      <Star size={17} className={starred.has(row.key) ? "fill-amber-400 text-amber-500" : ""} aria-hidden="true" />
                    </button>
                  )}
                  <Link to={row.to} state={{ from: "/reports" }} className={`flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 ${maker ? "" : "pl-4"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-slate-900">{row.name}</span>
                      <span className="block truncate text-[12.5px] text-slate-500">{row.about}</span>
                    </span>
                    {row.tag && <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-600 sm:block">{row.tag}</span>}
                    {tab === "all" && (part.title === "Starred" || part.title === "Found") && row.group !== part.title && <span className="hidden shrink-0 text-[12px] text-slate-400 md:block">{row.group}</span>}
                    <ChevronRight size={17} className="shrink-0 text-slate-300" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
