// Customers: hospitals, doctors, patients and business buyers. The same screen serves
// Hospitals, Doctors, Patients, Customers and a MedRep's "My area"; the API decides which
// customers the person sees. Search and paging are done by the server.

import type { CustomerKind, CustomerList, CustomerRow, Me, MyArea } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Building2, Landmark, MapPin, Plus, Search, Stethoscope, Store, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { SavedLists } from "./saved-lists";
import { api } from "../api";
import { useMe } from "../auth";
import { allItems, headsMenuName, spaceFor } from "../menus";
import { EmptyState, NoResults } from "../no-results";
import { shortPeso } from "../ceo";
import { CustomerDialog } from "./dialog";
import { RepStrip } from "../rep-strip";
import { seatWords } from "../seat-words";
import { Button, count, dayLabel, PageState, manilaDay } from "../ui";
import { Figure } from "../home/figures";
import { initials } from "../look";
import { hqName, withHq } from "../team/hq-name";
import { prcLabel } from "../words";

/** What the person's own menu calls the customers page ("All patients", "Patients & doctors",
 *  "Doctors & patients"); none when their menu has no link to it. */
export const customersMenuName = (me: Me | null | undefined): string | undefined =>
  me
    ? (headsMenuName(me, "/customers") ??
      allItems(spaceFor(me, "/customers").groups.flatMap((group) => group.items)).find((item) => item.to === "/customers" && !item.children)?.label)
    : undefined;

/** A customers list's title, which the way back from a customer's page says too: a seller's own
 *  area in their words; else the kind picked ("Patients"), else what the person's menu calls the
 *  page, else a field seller's "All my customers" or plain "Customers". */
export function listTitle(me: Me | null | undefined, list: { mine?: boolean; kindPlural?: string }): string {
  if (list.mine) return seatWords(me).myCustomers === "My hospitals" || me?.channel?.code === "RX" ? "All my customers" : seatWords(me).myCustomers;
  // An Rx CHC's whole list is "All my customers", as his menu names it (29 Nov, the walk: his
  // All my customers' "Table" opened a second page titled "My doctors" listing every kind).
  const fieldSeller = me?.role === "medrep" && (me.channel?.code === "RX" || me.works === "field");
  return list.kindPlural ?? customersMenuName(me) ?? (fieldSeller ? "All my customers" : "Customers");
}

/** Management's check of the customers a seller added (?review=1), in its menu's words (Aryan, 29
 *  Nov: "the page says the menu's words"; "New customers" is a first order invoiced, decision 7). */
export const CHECK_TITLE = "Customers to check";

/** The pattern of the tiles' lines (heights in %): low ticks with a few tall lines, as the wave. */
const TILE_WAVE = [22, 22, 30, 22, 55, 30, 22, 22, 70, 40, 22, 30, 22, 85, 45, 22, 22, 35, 60, 22, 22, 30, 22, 22];

export function Customers({ kind, mine }: { kind?: CustomerKind; mine?: boolean }) {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [adding, setAdding] = useState(false);
  // A Hospital CHC's "My hospitals" opens on the hospitals; "all" shows every kind.
  const asked = params.get("kind");
  const hospitalsFirst = Boolean(mine) && me?.channel?.code === "HOSP" && me.role === "medrep";
  const picked =
    kind ?? (asked === "all" ? undefined : ((asked as CustomerKind | null) || (hospitalsFirst ? "hospital" : undefined)));
  const page = Number(params.get("page")) || 1;
  const review = params.get("review") === "1";
  const medrep = params.get("medrep") ?? "";
  const view = params.get("view") === "table" ? "table" : "cards";
  const [typed, setTyped] = useState(params.get("q") ?? "");

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  // The search goes to the server a moment after typing stops.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the typed text starts the timer
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed !== (params.get("q") ?? "")) set({ q: typed, page: "" });
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "";
  const owes = params.get("owes") ?? "";
  const rx = params.get("rx") === "yes" || params.get("rx") === "no" ? (params.get("rx") as string) : "";
  // The customers a tile counted (28 Nov, Aryan's "Yes, start"): "Ordered this month" and "No order
  // yet" open the very customers they count.
  // "quiet": who hasn't ordered in 60 days, as the Home's count says (29 Nov; its link says ?quiet=60).
  const ordered = ["month", "never", "quiet"].includes(params.get("ordered") ?? "")
    ? (params.get("ordered") as string)
    : params.get("quiet") === "60"
      ? "quiet"
      : "";
  const query = useQuery({
    queryKey: ["customers", "list", picked ?? "", q, page, review, medrep, sort, owes, ordered, rx],
    queryFn: () =>
      api<CustomerList>(
        `/api/customers?kind=${picked ?? ""}&q=${encodeURIComponent(q)}&page=${page}${review ? "&review=1" : ""}${medrep ? `&medrep=${medrep}` : ""}${sort ? `&sort=${sort}` : ""}${owes ? `&owes=${owes}` : ""}${ordered ? `&ordered=${ordered}` : ""}${rx ? `&rx=${rx}` : ""}`,
      ),
    placeholderData: (previous) => previous,
  });
  const area = useQuery({
    queryKey: ["customers", "area"],
    queryFn: () => api<MyArea>("/api/my/area"),
    enabled: Boolean(mine),
  });

  const data = query.data;
  if (!data) return <PageState query={query} what={mine ? `the ${seatWords(me).customers}` : "the customers"} />;
  const kindLabel = data.kinds.find((entry) => entry.key === picked);
  // A hospital seat's "My hospitals" is its board (accreditation, formulary, buying); this list
  // has every customer of the area, doctors and patients too, so it says so (22 Nov).
  // The list is named as the person's menu names it (Javed's "Doctors & patients", 28 Nov; 29 Nov,
  // the full check: the Online desk's "All patients" and Honey's "Patients & doctors" opened a
  // page titled "Customers").
  const title = listTitle(me, { mine, kindPlural: kindLabel?.plural });
  /** Where this list is: a customer opened from it comes back here (29 Nov). */
  const here = `${location.pathname}${location.search}`;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  /** The area's tiles: hospitals, doctors and patients always; a drugstore, distributor or
   *  government buyer when the area has one. */
  const areaTiles = (
    [
      ["hospital", Building2, "bg-[#1d9fda]"],
      ["doctor", Stethoscope, "bg-[#7c5cff]"],
      ["patient", UserRound, "bg-[#22b378]"],
      ["drugstore", Store, "bg-amber-600"],
      ["distributor", Store, "bg-violet-600"],
      ["government", Landmark, "bg-rose-600"],
    ] as const
  ).filter(([key], at) => at < 3 || (area.data?.counts[key] ?? 0) > 0);
  // The kinds the team has (a customer of the kind in view) as one-press tabs beside the search, with
  // their counts (28 Nov, Aryan's "Yes, start"); the other kinds stay in the box. The same ?kind= as
  // ever, so a link from Whole business's customers by kind lands on its tab. A MedRep's own area
  // keeps its coloured tiles and the box.
  // On Customers to check they count the customers to check, the list shown (29 Nov, the office
  // pages' check: "All 39" over a list of 12).
  const kindCounts = review && data.checkCounts ? data.checkCounts : data.counts;
  const teamKinds = data.kinds.filter((entry) => (kindCounts[entry.key] ?? 0) > 0);
  const otherKinds = data.kinds.filter((entry) => (kindCounts[entry.key] ?? 0) === 0);
  const kindTabs = !kind && !mine && teamKinds.length > 0;
  const label = (key: CustomerKind) => data.kinds.find((entry) => entry.key === key)?.label ?? key;
  const plural = (kindLabel?.plural ?? "Customers").toLowerCase();
  /** This list's address with some of its filters changed. */
  const hrefWith = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const text = next.toString();
    return text ? `?${text}` : "?";
  };

  return (
    <div className="mx-auto flex max-w-[88rem] flex-col gap-4">
      {/* The head (Aryan, 27 Nov): the title, the seller's area under it (its channel and cities),
          and the buttons on the right, level with the bottom of the words (Add in black). */}
      <section className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-4">
          <div className="min-w-0">
            <h1 className="text-[24px] sm:text-[24px] leading-tight font-semibold tracking-tight text-ink">
              {review && !mine ? CHECK_TITLE : title}
            </h1>
            {review ? (
              <p className="mt-0.5 max-w-2xl text-[13px] text-slate-500">
                {/* One true sentence (29 Nov, the office pages' check): every kind a seller adds waits
                    here, and their orders go through meanwhile. */}
                Customers a seller added, of every kind. Their orders go through meanwhile; check each one's details and mark it checked.
              </p>
            ) : mine && area.data?.area ? (
              // The area under the title (Aryan, 27 Nov): its name with a short line, then the
              // channel and the cities whose customers are theirs.
              <>
                <p className="mt-0.5 text-[13px] text-slate-500">
                  {/* The HQ, never the territory's whole name (28 Nov). */}
                  <span className="font-semibold text-slate-800">{hqName(area.data.area.name, me?.name ?? null)}</span> · your area: the customers
                  of these cities are yours
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {area.data.area.channel && (
                    <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11.5px] font-semibold text-white">
                      {area.data.area.channel} channel
                    </span>
                  )}
                  {area.data.area.cities.map((city, index) => (
                    <span
                      key={city}
                      className="flex items-center gap-1 rounded-full bg-[#1d9fda] px-2.5 py-0.5 text-[11.5px] font-semibold text-white"
                    >
                      {index === 0 && <MapPin size={12} aria-hidden="true" />}
                      {city}
                    </span>
                  ))}
                </div>
              </>
            ) : mine && area.data ? (
              <p className="mt-0.5 text-[13px] text-slate-500">You have no area yet. You see the customers you added.</p>
            ) : (
              <p className="mt-0.5 text-[13px] text-slate-500">
                {`${count(data.total)} ${(data.total === 1 ? (kindLabel?.label ?? "customer") : (kindLabel?.plural ?? "customers")).toLowerCase()}`}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {me?.role === "management" && (
            <Link to="/customers/import" className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Import from a sheet
            </Link>
          )}
          {data.can.add && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white transition-colors hover:bg-black"
            >
              <Plus size={15} aria-hidden="true" /> Add {kindLabel ? kindLabel.label.toLowerCase() : "customer"}
            </button>
          )}
        </div>
      </section>

      {me && <SavedLists personId={me.id} />}

      {/* The kind's customers at a glance (not narrowed by the search). */}
      {!mine && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure
            label={kindLabel?.plural ?? "Customers"}
            value={count(data.summary.all)}
            sub={
              picked
                ? !review && !q && !medrep && data.byRep.length
                  ? `looked after by ${count(data.byRep.length)}`
                  : undefined
                : // Every kind it counts, so they add up to it (29 Nov, the office pages' check: "39 = 2
                  // hospitals · 11 doctors · 25 patients" left out 1 drugstore).
                  data.kinds
                    .filter((entry) => data.counts[entry.key])
                    .map((entry) => {
                      // "1 hospital · 4 patients" (28 Nov, the walk: it said "1 hospitals").
                      const n = data.counts[entry.key] ?? 0;
                      return `${count(n)} ${(n === 1 ? entry.label : entry.plural).toLowerCase()}`;
                    })
                    .join(" · ")
            }
            to={hrefWith({ review: "", medrep: "", q: "", ordered: "", quiet: "" })}
          />
          <Figure
            label="New, Management to check"
            value={count(data.summary.toCheck)}
            sub={data.summary.toCheck ? "their papers, checked once" : "none waiting"}
            tone={data.summary.toCheck ? "warn" : undefined}
            to={data.can.manage ? hrefWith({ review: "1", ordered: "" }) : undefined}
          />
          {/* Each opens the customers it counts (28 Nov): the tiles count every customer of the
              kind in view, so the search, the person and "who owes" are cleared with it. */}
          <Figure
            label="Ordered this month"
            value={count(data.summary.orderedThisMonth)}
            // "of 1 customer" (29 Nov, the full check: it said "0 of 1 customers").
            sub={`of ${count(data.summary.all)} ${data.summary.all === 1 ? (kindLabel?.label ?? "customer").toLowerCase() : plural}`}
            to={hrefWith({ ordered: "month", quiet: "", review: "", medrep: "", q: "", owes: "" })}
          />
          <Figure
            label="No order yet"
            value={count(data.summary.neverOrdered)}
            sub={data.summary.neverOrdered ? "never ordered" : "everyone has ordered"}
            to={hrefWith({ ordered: "never", quiet: "", review: "", medrep: "", q: "", owes: "" })}
          />
        </div>
      )}
      {/* What a tile opened, and the way back to every customer (28 Nov). */}
      {ordered && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-900">
          <span>
            {ordered === "month" ? "Ordered this month" : ordered === "quiet" ? "No order in 60 days" : "No order yet"} · {count(data.total)}{" "}
            {data.total === 1 ? (kindLabel?.label ?? "customer").toLowerCase() : plural}
          </span>
          <button type="button" onClick={() => set({ ordered: "", quiet: "", page: "" })} className="font-semibold underline underline-offset-2">
            Show every customer
          </button>
        </div>
      )}

      {mine && area.data && (
        // The three counts as a strip (the area itself sits under the title, 27 Nov).
        <div className="flex flex-col gap-3">
          {/* The three counts as touching, square tiles in three colours, each with its icon in a
              glassy circle; the picked one carries a white inner line. */}
          {/* Every kind the area has, so the tiles add up to the list (29 Nov: a drugstore of his was
              in the list but on no tile, 13 against 14). */}
          <div className={`grid ${areaTiles.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
            {areaTiles.map(([key, Icon, tone]) => (
              <button
                key={key}
                type="button"
                aria-pressed={picked === key}
                onClick={() => set({ kind: picked === key ? (hospitalsFirst ? "all" : "") : key, page: "" })}
                className={`flex items-center gap-3 p-3.5 text-left text-white transition-[filter] hover:brightness-110 ${tone} ${picked === key ? "ring-[3px] ring-inset ring-white/80" : ""}`}
              >
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-white/20 ring-1 ring-white/40 backdrop-blur-sm">
                  <Icon className="size-5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-xl leading-tight font-semibold">{count(area.data.counts[key] ?? 0)}</span>
                  <span className="block truncate text-xs text-white/85">
                    {data.kinds.find((entry) => entry.key === key)?.plural}
                  </span>
                </span>
                {/* Thin white lines on the right, as the KPI card's wave (Aryan, 27 Nov). Only a
                    pattern: there is no day-by-day figure here, so it stands for none. */}
                <span aria-hidden="true" className="ml-auto hidden h-10 w-[45%] max-w-56 items-end gap-[3px] md:flex">
                  {TILE_WAVE.map((height, n) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pattern
                      key={n}
                      className={`min-w-0 flex-1 rounded-full ${height > 40 ? "bg-white/90" : "bg-white/35"}`}
                      style={{ height: `${height}%` }}
                    />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* The search and filters on one line, no box around them (Aryan, 27 Nov). */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            aria-label="Search"
            placeholder="Search by name, phone number, CUS number, a doctor's PRC number or city"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm transition-colors hover:border-slate-300"
          />
        </div>
        {kindTabs && (
          // As Business orders' tabs: a soft grey track, the picked one a raised white chip.
          <div
            role="tablist"
            aria-label="Kinds of customer"
            className="flex max-w-full shrink-0 gap-0.5 overflow-x-auto rounded-lg bg-slate-100 p-1 text-[13px] [scrollbar-width:none]"
          >
            {[
              { key: "", name: "All", n: teamKinds.reduce((sum, entry) => sum + (kindCounts[entry.key] ?? 0), 0) },
              ...teamKinds.map((entry) => ({ key: entry.key as string, name: entry.plural, n: kindCounts[entry.key] ?? 0 })),
            ].map((tab) => {
              const on = (picked ?? "") === tab.key;
              return (
                <button
                  key={tab.key || "all"}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => set({ kind: tab.key, page: "" })}
                  className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                    on ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.name}
                  <span
                    className={`inline-grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold text-slate-900 tabular-nums ${on ? "bg-slate-100" : "bg-white"}`}
                  >
                    {count(tab.n)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <select
          aria-label="Who owes"
          className="select-arrow h-10 w-36 shrink-0 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs font-medium text-slate-700"
          value={owes}
          onChange={(event) => set({ owes: event.target.value, page: "" })}
        >
          <option value="">Everyone</option>
          <option value="any">Owe us money</option>
          <option value="overdue">Past due</option>
        </select>
        {(picked === "patient" || !picked) && (data.counts.patient ?? 0) > 0 && (
          // The hub's "With prescription" (30 Nov): patients with one on file, or still without.
          <select
            aria-label="Prescription"
            className="select-arrow h-10 w-48 shrink-0 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs font-medium text-slate-700"
            value={rx}
            onChange={(event) => set({ rx: event.target.value, page: "" })}
          >
            <option value="">Any prescription</option>
            <option value="yes">Patients with prescription</option>
            <option value="no">Patients without one yet</option>
          </select>
        )}
        <select
          aria-label="Order by"
          className="select-arrow h-10 w-44 shrink-0 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs font-medium text-slate-700"
          value={sort}
          onChange={(event) => set({ sort: event.target.value, page: "" })}
        >
          <option value="">A to Z</option>
          <option value="owed">Owe most</option>
          <option value="overdue">Most past due</option>
          <option value="recent">Ordered lately</option>
          <option value="quiet">Longest without an order</option>
        </select>
        {kindTabs ? (
          // The kinds the team has none of yet, still a pick away.
          otherKinds.length > 0 && (
            <select
              aria-label="Other kinds of customer"
              className="select-arrow h-10 w-40 shrink-0 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs font-medium text-slate-700"
              value={otherKinds.some((entry) => entry.key === picked) ? picked : ""}
              onChange={(event) => set({ kind: event.target.value, page: "" })}
            >
              <option value="">Other kinds</option>
              {otherKinds.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.plural}
                </option>
              ))}
            </select>
          )
        ) : (
          !kind && (
            <select
              aria-label="Kind of customer"
              className="select-arrow h-10 w-44 shrink-0 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs font-medium text-slate-700"
              value={picked ?? ""}
              onChange={(event) => set({ kind: event.target.value || (hospitalsFirst ? "all" : ""), page: "" })}
            >
              <option value="">All kinds</option>
              {data.kinds.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.plural}
                  {kindCounts[entry.key] ? ` (${count(kindCounts[entry.key] as number)})` : ""}
                </option>
              ))}
            </select>
          )
        )}
        {data.can.manage && (
          <button
            type="button"
            aria-pressed={review}
            onClick={() => set({ review: review ? "" : "1", page: "" })}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              review
                ? "bg-amber-500 text-white shadow-sm"
                : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${review ? "bg-white" : "bg-amber-500"}`}
            />
            Not checked yet
          </button>
        )}
        <fieldset className="hidden shrink-0 gap-0.5 rounded-lg bg-slate-100 p-1 text-[13px] sm:inline-flex">
          <legend className="sr-only">View</legend>
          {(["cards", "table"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => set({ view: key === "cards" ? "" : key })}
              className={`rounded-md px-3.5 py-1.5 capitalize transition-colors ${view === key ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
            >
              {key}
            </button>
          ))}
        </fieldset>
        {!mine && (data.byRep.length > 1 || medrep) && (
          // Never wider than the screen (29 Nov, the full check: the chips row made the page 1,318 px
          // on a 375 phone, 1,581 px at 1366): the row scrolls inside its own box on a phone, and
          // wraps onto more lines on a wider screen.
          <div className="min-w-0 basis-full border-t border-slate-100 pt-2.5 sm:[&_fieldset>div]:flex-wrap">
            <RepStrip
              // Each person's HQ on hover, never the territory's whole name (28 Nov).
              reps={data.byRep.map((rep) => ({ ...rep, area: rep.area ? hqName(rep.area, rep.name) : null }))}
              picked={medrep}
              total={data.byRep.reduce((all, rep) => all + rep.count, data.unassigned)}
              noun="customer"
              onPick={(id) => set({ medrep: id, page: "" })}
            />
          </div>
        )}
      </div>

      {data.rows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          {review && !q && !medrep ? (
            <EmptyState title="Nothing to check: every customer a seller added has been checked. A new one waits here until Management looks at its details (name, address, licence) and marks it checked.">
              The next customer a seller adds shows here.
            </EmptyState>
          ) : medrep && !q && !review && !owes ? (
            // One person picked who has none of this kind: said by name (28 Nov, the walk: Mary
            // Jane with Doctors picked read "No customer matches").
            <NoResults title={`No ${plural} under ${data.byRep.find((rep) => String(rep.id) === medrep)?.name ?? "this seller"}.`}>
              Pick Every seller to see everyone's.
            </NoResults>
          ) : q || review || picked || medrep || ordered || rx || owes ? (
            <NoResults title="No customer matches.">Try other words, or clear the filters.</NoResults>
          ) : (
            <EmptyState title="No customers yet.">Customers show here once one is added.</EmptyState>
          )}
        </div>
      ) : view === "table" ? (
        <div
          className={`hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white sm:block ${query.isPlaceholderData ? "opacity-60" : ""}`}
        >
          <table className="w-full min-w-[960px] text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
              <tr className="text-left">
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Name
                </th>
                {!picked && (
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Kind
                  </th>
                )}
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Phone
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  City
                </th>
                {!mine && (
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Under
                  </th>
                )}
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  Orders
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Last order
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.map((row) => (
                <tr
                  key={row.id}
                  className={`cursor-pointer transition-colors hover:bg-slate-50 ${row.review === "to_review" ? "bg-amber-50/40" : ""}`}
                  onClick={() => navigate(`/customers/${row.id}`, { state: { from: here } })}
                >
                  <td className="px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="min-w-0">
                        <Link
                          to={`/customers/${row.id}`}
                          state={{ from: here }}
                          onClick={(event) => event.stopPropagation()}
                          className="block truncate text-[13px] font-semibold text-slate-900 hover:text-emerald-800"
                        >
                          {row.name}
                        </Link>
                        <div className="truncate text-[11px] text-slate-500">
                          {[row.code, prcLabel(row.prc), row.specialty, row.worksAt].filter(Boolean).join(" · ")}
                        </div>
                        {row.kind === "patient" && <PatientDoctor row={row} link />}
                      </div>
                    </div>
                  </td>
                  {!picked && <td className="px-3 py-2 text-slate-700">{label(row.kind)}</td>}
                  <td className="px-3 py-2 whitespace-nowrap text-slate-700">{row.phone ?? "—"}</td>
                  <td className="px-3 py-2 text-slate-700">{row.city ?? "—"}</td>
                  {!mine && (
                    <td className="px-3 py-2">
                      {/* The HQ first, then who holds it today (28 Nov): "TAFT · Marwin Dy". */}
                      {row.medrep ? (
                        <div className="font-medium text-slate-800">
                          {withHq(row.hq, row.medrep)}
                          {row.manager && (
                            <span className="font-normal text-slate-400"> › {row.manager}</span>
                          )}
                        </div>
                      ) : row.deskOwner ? (
                        <>
                          <div className="font-medium text-slate-800">{row.deskOwner}</div>
                          <div className="text-[11px] text-slate-500">Online desk</div>
                        </>
                      ) : row.ownLine ? (
                        // A lead's or head's own customer (no HQ, added by them): their own line.
                        <div className="font-medium text-slate-800">
                          {row.ownLine} <span className="font-normal text-slate-400">· own line</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">{withHq(row.hq, "Nobody yet")}</span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right font-semibold text-slate-800 tabular-nums">
                    {count(row.orders)}
                    {row.sent ? (
                      <div className="text-[11px] font-normal text-slate-500" title="Orders of patients he sent">
                        +{count(row.sent)} sent
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-slate-500">
                    {row.lastOrderAt ? dayLabel(manilaDay(row.lastOrderAt)) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {/* Management checks a new customer's papers once (Aryan, 19 Nov: "Checked: who
                        checks, why?"): said only while it waits, in those words. */}
                    {row.review === "to_review" ? (
                      <span
                        className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-900 ring-1 ring-amber-300"
                        title="A new customer: Management checks their papers (licence, BIR 2303) once"
                      >
                        New: Management checks it
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Active</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data.rows.length > 0 && (
        // The Leads desk's cards: who they are, under whom, their orders, checked or not.
        <div
          className={`grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 ${view === "table" ? "sm:hidden" : ""} ${query.isPlaceholderData ? "opacity-60" : ""}`}
        >
          {data.rows.map((row) => (
            <CustomerCard
              key={row.id}
              row={row}
              kind={!picked ? label(row.kind) : null}
              mine={Boolean(mine)}
              from={here}
            />
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-ink-2">
          Page {data.page} of {pages}
          <Button
            small
            disabled={data.page <= 1}
            onClick={() => set({ page: String(data.page - 1) })}
          >
            Previous
          </Button>
          <Button
            small
            disabled={data.page >= pages}
            onClick={() => set({ page: String(data.page + 1) })}
          >
            Next
          </Button>
        </div>
      )}

      {adding && (
        <CustomerDialog
          can={data.can}
          kinds={data.kinds}
          kind={picked}
          onClose={() => setAdding(false)}
          onSaved={(id) => navigate(`/customers/${id}`)}
        />
      )}
    </div>
  );
}

/** One customer as a card, laid out like the Leads desk's: the name, its number, kind and
 *  place, whom it is under, its orders, and whether Management has checked it. */
function CustomerCard({
  row,
  kind,
  mine,
  from,
}: {
  row: CustomerRow;
  /** The kind in words, when the list holds several kinds. */
  kind: string | null;
  mine: boolean;
  /** The list's address, for the customer page's way back. */
  from: string;
}) {
  const toCheck = row.review === "to_review";
  return (
    <Link
      to={`/customers/${row.id}`}
      state={{ from }}
      className={`group flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 transition-[border-color,box-shadow] ${
        toCheck
          ? "border-amber-200 bg-amber-50/40 hover:border-amber-300"
          : "border-slate-200/90 bg-white hover:border-[#7ccbee]"
      }`}
    >
      <div>
        {/* As the order cards (Aryan, 27 Nov): the initials in a black circle, the name, its code;
            the "new" pill under them so it never squeezes the name. */}
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[13px] font-bold text-white">
            {initials(row.name)}
          </span>
          <div className="min-w-0">
            <h3
              className="line-clamp-2 text-[15px] leading-snug font-semibold tracking-tight text-slate-900 group-hover:text-[#1784b5]"
              title={row.name}
            >
              {row.name}
            </h3>
            <div className="truncate text-[12.5px] font-medium text-slate-500">
              <span className="font-semibold text-slate-700">{row.code}</span>
              {/* A doctor is known by their PRC licence number (27-28 Nov). */}
              {row.prc ? ` · PRC ${row.prc}` : ""}
              {row.specialty ? ` · ${row.specialty}` : ""}
            </div>
          </div>
        </div>
        {toCheck && (
          <span
            className="mt-2 inline-flex w-fit items-center rounded-full bg-amber-500 px-2.5 py-0.5 text-[11.5px] font-semibold text-white"
            title="A new customer: Management checks their papers (licence, BIR 2303) once"
          >
            New: Management checks it
          </span>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
          {kind && (
            <span className={`rounded-full px-2.5 py-0.5 font-medium text-white ${KIND_SOLID[row.kind] ?? "bg-slate-700"}`}>
              {kind}
            </span>
          )}
          {row.city && (
            <span className="inline-flex max-w-[150px] items-center gap-0.5 truncate text-slate-500">
              <MapPin className="size-3 shrink-0 text-slate-400" />
              <span className="truncate">{row.city}</span>
            </span>
          )}
          {row.phone && <span className="text-slate-500 tabular-nums">{row.phone}</span>}
        </div>
        {row.worksAt && (
          <p className="mt-1.5 truncate text-[12.5px] text-slate-600">Works at {row.worksAt}</p>
        )}
        {row.kind === "patient" && <PatientDoctor row={row} />}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-100 pt-2.5 text-[12.5px]">
        {!mine ? (
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-slate-400">Under</div>
            {row.medrep ? (
              <div className="truncate font-semibold text-slate-800">
                {withHq(row.hq, row.medrep)}
                {row.manager && (
                  <span className="font-normal text-slate-400"> › {row.manager}</span>
                )}
              </div>
            ) : row.deskOwner ? (
              <div className="truncate font-semibold text-slate-800">
                {row.deskOwner} <span className="font-normal text-slate-400">· Online desk</span>
              </div>
            ) : row.ownLine ? (
              <div className="truncate font-semibold text-slate-800">
                {row.ownLine} <span className="font-normal text-slate-400">· own line</span>
              </div>
            ) : (
              <div className="text-slate-400">{withHq(row.hq, "Nobody yet")}</div>
            )}
          </div>
        ) : (
          <span />
        )}
        <div className="shrink-0 text-right">
          {/* Their own orders, here and in Zoho; a doctor's patients' orders beside them, and his
              last order counts both (Aryan's "count both", 28 Nov; 29 Nov on the list). */}
          <div className="font-semibold text-slate-900 tabular-nums">
            {count(row.orders)} {row.orders === 1 ? "order" : "orders"}
          </div>
          {row.sent ? (
            <div className="text-[11.5px] text-slate-500 tabular-nums">
              {/* Plain words (29 Nov, the office pages' check: "+1 by a patient he sent"): what it counts is
                  orders, of the patients he sent. */}
              +{count(row.sent)} {row.sent === 1 ? "order" : "orders"} from patients he sent
            </div>
          ) : null}
          <div
            className={`text-[11.5px] ${quietDays(row.lastOrderAt) > 45 ? "font-semibold text-amber-700" : "text-slate-500"}`}
          >
            {row.lastOrderAt
              ? `last ${dayLabel(manilaDay(row.lastOrderAt))} · ${quietDays(row.lastOrderAt)}d ago`
              : "no order yet"}
          </div>
        </div>
      </div>
      {row.owed > 0 && (
        // What they owe, past due in red; the bar is the credit limit used.
        <div className="mt-2.5 border-t border-slate-100 pt-2">
          <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="text-slate-500">
              Owes <b className="text-slate-900 tabular-nums">{shortPeso(row.owed)}</b>
            </span>
            {row.overdue > 0 ? (
              <span className="font-semibold text-rose-600 tabular-nums">
                {shortPeso(row.overdue)} past due
              </span>
            ) : (
              <span className="text-emerald-700">Nothing past due</span>
            )}
          </div>
          {row.creditLimit ? (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${row.owed > row.creditLimit ? "bg-rose-500" : row.owed > row.creditLimit * 0.8 ? "bg-amber-400" : "bg-emerald-500"}`}
                style={{ width: `${Math.min(100, (row.owed / row.creditLimit) * 100)}%` }}
                title={`Credit limit ${shortPeso(row.creditLimit)}`}
              />
            </div>
          ) : null}
        </div>
      )}
    </Link>
  );
}

/** A patient's doctor in words: who sent them or dispensed to them (their latest order through a
 *  doctor), or "No doctor yet" (Aryan, 30 Nov: the hub's one list of every patient; ours says each
 *  one's doctor). */
export function doctorLine(doctor: CustomerRow["doctor"]): string {
  if (!doctor) return "No doctor yet";
  const who = /^dr\.?\s/i.test(doctor.name) ? doctor.name : `Dr. ${doctor.name}`;
  return doctor.way === "referral" ? `Referred by ${who}` : doctor.way === "dispense" ? `Dispensed by ${who}` : who;
}

/** A patient's doctor and prescription, under their name on the card and the table. */
function PatientDoctor({ row, link = false }: { row: CustomerRow; link?: boolean }) {
  const words = doctorLine(row.doctor ?? null);
  return (
    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[12px]">
      {link && row.doctor?.id ? (
        <Link
          to={`/customers/${row.doctor.id}`}
          onClick={(event) => event.stopPropagation()}
          className="truncate font-medium text-indigo-700 hover:underline"
        >
          {words}
        </Link>
      ) : (
        <span className={`truncate ${row.doctor ? "font-medium text-indigo-700" : "text-slate-400"}`}>{words}</span>
      )}
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${row.rx ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"}`}
      >
        {row.rx ? "Prescription on file" : "No prescription yet"}
      </span>
      {/* The Directory's Patients (30 Nov): the refill as Patients' refills reads it, the 12 months'
          buying, the letter's agency. */}
      {row.refill && (
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${REFILL_TONE[row.refill]}`}>
          Refill {REFILL_WORD[row.refill]}
        </span>
      )}
      {row.agency && (
        <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
          {row.agency} letter
        </span>
      )}
      {row.year ? <span className="shrink-0 text-[11px] text-slate-500">{shortPeso(row.year)} in 12 months</span> : null}
    </div>
  );
}

const REFILL_WORD: Record<NonNullable<CustomerRow["refill"]>, string> = {
  ok: "on time",
  soon: "soon",
  due: "due now",
  late: "late",
  at_risk: "at risk",
  lost: "lost",
};
const REFILL_TONE: Record<NonNullable<CustomerRow["refill"]>, string> = {
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  soon: "bg-sky-50 text-sky-800 ring-sky-200",
  due: "bg-amber-50 text-amber-800 ring-amber-200",
  late: "bg-orange-50 text-orange-800 ring-orange-200",
  at_risk: "bg-rose-50 text-rose-700 ring-rose-200",
  lost: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** A customer kind's pill in a bold colour with white words, as the order cards (27 Nov). */
const KIND_SOLID: Record<string, string> = {
  hospital: "bg-[#1d9fda]",
  doctor: "bg-indigo-600",
  patient: "bg-teal-600",
  drugstore: "bg-amber-600",
  distributor: "bg-violet-600",
  government: "bg-rose-600",
};

/** Days since an order (0 when none). */
function quietDays(iso: string | null): number {
  return iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : 0;
}
