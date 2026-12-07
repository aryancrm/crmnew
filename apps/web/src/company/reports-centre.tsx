// The Reports page (docs/PLAN.md 39, Aryan, 7 Dec: "the reports are not easy to reach, I can't
// tell what is where"): every report this person opens, in one place, with a search over all of
// them. Four ways to look, each said in plain words (PLAN 40, 7 Dec, later: "All, Starred, Kept
// reports: what is written here? Javed's business, Vanessa's, it isn't clear"): by business (the
// CEO: each business and its teams in their chain, and its reports), by subject (sales, customers,
// money…), my favourites (the starred ones), and the reports made with Create a report.

import type { ReportCatalog, SavedReport } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Building2, ChevronRight, FilePlus2, FileText, Star } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { reportsFor } from "../books/reports";
import { SearchBox } from "../buying/shared";
import { EmptyState } from "../no-results";
import { CARD, count, dayLabel, PageHead, Tabs } from "../ui";
import { BOOKS_GROUP, MAKER_ROLES, pagesFor, readyFor, REPORT_GROUPS, type ReportEntry, searchWords } from "./report-list";
import { ReportsByBusiness } from "./reports-by-business";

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
  // By business is the CEO's: the tree's teams, each with its own pages. It is where he starts.
  const byBusiness = role === "ceo";
  const home = byBusiness ? "business" : "all";
  const asked = params.get("show") ?? home;
  const tab = asked === "business" && !byBusiness ? home : asked;
  const set = (key: string, value: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value && !(key === "show" && value === home)) next.set(key, value);
        else next.delete(key);
        if (key === "show") next.delete("unit");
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
  // The four ways to look, each with what it is in a few words.
  const subject = tab === "all" || groups.some((one) => one.group === tab);
  const ways = [
    ...(byBusiness ? [{ key: "business", label: "By business", about: "Each business and its teams, with its reports", icon: Building2, on: tab === "business" }] : []),
    { key: "all", label: "By subject", about: `Sales, customers, money, stock: all ${count(all.length)}`, icon: BookOpen, on: subject },
    ...(maker
      ? [
          { key: "starred", label: "My favourites", about: starredRows.length ? `The ${count(starredRows.length)} you starred` : "Press a report's star to keep it here", icon: Star, on: tab === "starred" },
          { key: "kept", label: "Reports I made", about: kept.length ? `${count(kept.length)} made with Create a report` : "Made with Create a report, yours or shared with you", icon: FileText, on: tab === "kept" },
        ]
      : []),
  ];
  const subjects = [{ key: "all", label: "All subjects", count: all.length }, ...groups.map((one) => ({ key: one.group, label: one.group, count: one.rows.length }))];
  const shown: { title: string; rows: Row[]; empty?: string }[] =
    tab === "starred"
      ? [{ title: "My favourites", rows: starredRows, empty: "No favourite yet. Press the star beside any report and it is kept here." }]
      : tab === "kept"
        ? [{ title: "Reports I made", rows: kept, empty: "No report made yet. Press Create a report, pick what you want, press Save, and it is listed here." }]
        : tab !== "all" && tab !== "business"
          ? groups.filter((one) => one.group === tab).map((one) => ({ title: one.group, rows: one.rows }))
          : // By subject; a search looks through the reports made here too.
            [...(text && kept.length ? [{ title: "Reports I made", rows: kept }] : []), ...groups.map((one) => ({ title: one.group, rows: one.rows }))];
  // How near a report's name is to what was typed: every word in the name first, the shorter name before the longer.
  const near = (row: Row) => (needed.every((word) => row.name.toLowerCase().includes(word.replace(/s$/, ""))) ? 0 : 1000) + row.name.length;
  const sifted = shown.map((one) => ({ ...one, rows: one.rows.filter(passes) })).filter((one) => one.rows.length || (!text && one.empty));
  const hits = [...new Map(sifted.flatMap((one) => one.rows).map((row) => [row.key, row])).values()].sort((a, b) => near(a) - near(b));
  // A search looks through every report, whichever way of looking is open.
  const everywhere = tab === "all" || tab === "business";
  const found = text && everywhere ? (hits.length ? [{ title: "Found", rows: hits }] : []) : sifted;
  const business = tab === "business" && !text;
  const star = async (key: string) => {
    await api("/api/report-maker/stars", { body: { key, on: !starred.has(key) } });
    await client.invalidateQueries({ queryKey: ["report-maker", "stars"] });
  };

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3">
      <PageHead
        // The menu's own words, so the line above the title doesn't say it a second time.
        title="All reports"
        sub={`${count(all.length + kept.length)} reports, all here. Pick a business or a subject, or search. In a report, press a row to open what is behind it.`}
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
      {ways.length > 1 && (
        <div role="tablist" aria-label="How to look at the reports" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {ways.map((way) => (
            <button
              key={way.key}
              type="button"
              role="tab"
              aria-selected={way.on}
              onClick={() => set("show", way.key)}
              className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors ${way.on ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-emerald-300"}`}
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${way.on ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                <way.icon size={17} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-slate-900">{way.label}</span>
                <span className="block text-[12px] leading-snug text-slate-500">{way.about}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {subject && !text && <Tabs tabs={subjects} value={subjects.some((one) => one.key === tab) ? tab : "all"} onChange={(key) => set("show", key)} wrap />}
      {business && <ReportsByBusiness role={role} />}
      {!business && found.length === 0 &&
        (text ? (
          <EmptyState title={`No report is named like “${q}”.`}>{maker ? "Create it: pick what to report on, the days, the columns and the filters." : "Try another word."}</EmptyState>
        ) : (
          <EmptyState title="No report here for your desk.">Your own figures are on your Home and in your menu.</EmptyState>
        ))}
      {(business ? [] : found).map((part) => (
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
                    {(part.title === "My favourites" || part.title === "Found") && row.group !== part.title && <span className="hidden shrink-0 text-[12px] text-slate-400 md:block">{row.group === "Kept reports" ? "Reports I made" : row.group}</span>}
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
