// Look it up (docs/PLAN.md 43, Aryan, 9 Dec 2026: "I type a medicine's name, or a person's, and tick
// what I want: who sold it, to whom, how many, its expiry; every combination"). One box finds a
// medicine, a batch, a customer, a person or a supplier (several at once: "this medicine, sold by
// this person"). Then ticks say what to see, in the order ticked: who sold, to whom, which batch,
// the expiry, the city, month by month… up to four together. The answer is one table, each row
// opening the list behind its number; under it, more about what was picked (its stock batch by
// batch, its supplier, its returns; a person's visits and enquiries; a customer's invoices).
// Every table opens in Create a report, to change and keep, and goes out as Excel.

import type { ReportAsk, ReportCatalog, ReportFilter, ReportFindHit, ReportResult, ReportRow } from "@2mg/api/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Building2, Check, Download, FilePlus2, Layers, MapPin, Pill, Search, Sparkles, Stethoscope, Truck, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { EmptyState } from "../no-results";
import { CARD, count, PageHead, PageState, peso, useOpenOnPress } from "../ui";
import { cell, download, reportHref } from "./report-maker";

type Kind = ReportFindHit["kind"];
type Pick = { kind: Kind; id: number; label: string };

const KIND: Record<Kind, { label: string; icon: typeof Pill; tone: string }> = {
  medicine: { label: "Medicine", icon: Pill, tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  batch: { label: "Batch", icon: Layers, tone: "bg-amber-50 text-amber-800 border-amber-200" },
  customer: { label: "Customer", icon: Building2, tone: "bg-sky-50 text-sky-800 border-sky-200" },
  doctor: { label: "Doctor", icon: Stethoscope, tone: "bg-rose-50 text-rose-800 border-rose-200" },
  town: { label: "Town", icon: MapPin, tone: "bg-lime-50 text-lime-800 border-lime-200" },
  person: { label: "Person", icon: User, tone: "bg-violet-50 text-violet-800 border-violet-200" },
  supplier: { label: "Supplier", icon: Truck, tone: "bg-slate-50 text-slate-700 border-slate-300" },
};

/** What can be ticked for the sales table: each a way to split it. `batch`: known only once an
 *  order is packed, so it reads the packed batches. `date`: the source's own date, cut. */
const SEE: { key: string; label: string; group: string; batch?: boolean; date?: "month" | "day" | "year" }[] = [
  { key: "seller", label: "Who sold it", group: "seller" },
  { key: "customer", label: "To whom (customer)", group: "customer" },
  { key: "medicine", label: "Which medicine", group: "medicine" },
  { key: "batch", label: "Which batch", group: "batch", batch: true },
  { key: "expiry", label: "Its expiry date", group: "expires@day", batch: true },
  { key: "kind", label: "Kind of customer", group: "kind" },
  { key: "city", label: "Which city", group: "city" },
  { key: "doctor", label: "Which doctor", group: "doctor" },
  { key: "division", label: "Which Division", group: "division" },
  { key: "channel", label: "Which channel", group: "channel" },
  { key: "warehouse", label: "From which warehouse", group: "warehouse", batch: true },
  { key: "month", label: "Month by month", group: "", date: "month" },
  { key: "day", label: "Day by day", group: "", date: "day" },
  { key: "year", label: "Year by year", group: "", date: "year" },
];
const MOST = 4;

/** One press for the questions asked most, by what is picked: each sets the ticks at once. */
const QUESTIONS: { when: Kind | "none"; label: string; see: string[] }[] = [
  { when: "medicine", label: "Who sold it, to whom", see: ["seller", "customer"] },
  { when: "medicine", label: "Which batch went to whom, and its expiry", see: ["customer", "batch", "expiry"] },
  { when: "medicine", label: "Month by month, by seller", see: ["month", "seller"] },
  { when: "medicine", label: "In which towns", see: ["city", "customer"] },
  { when: "medicine", label: "Which doctors wrote it", see: ["doctor", "seller"] },
  { when: "batch", label: "Where this batch went", see: ["customer", "seller"] },
  { when: "customer", label: "What they bought", see: ["medicine"] },
  { when: "customer", label: "Which batches and expiry they got", see: ["medicine", "batch", "expiry"] },
  { when: "customer", label: "Who sold to them, month by month", see: ["seller", "month"] },
  { when: "doctor", label: "Which medicines the doctor wrote", see: ["medicine"] },
  { when: "doctor", label: "Where the patients bought", see: ["customer", "medicine"] },
  { when: "doctor", label: "Who sold on the prescriptions", see: ["seller", "medicine"] },
  { when: "town", label: "Who sold there", see: ["seller"] },
  { when: "town", label: "Which medicines sold there", see: ["medicine"] },
  { when: "town", label: "Which customers bought there", see: ["customer", "medicine"] },
  { when: "person", label: "What they sold", see: ["medicine"] },
  { when: "person", label: "To whom they sold", see: ["customer"] },
  { when: "person", label: "Month by month", see: ["month"] },
  { when: "person", label: "In which towns", see: ["city", "customer"] },
  { when: "none", label: "Who sold the most", see: ["seller"] },
  { when: "none", label: "Which medicines sold the most", see: ["medicine"] },
  { when: "none", label: "Which customers bought the most", see: ["customer"] },
  { when: "none", label: "Month by month, by Division", see: ["month", "division"] },
  { when: "none", label: "By channel and seller", see: ["channel", "seller"] },
];

const RANGES: { key: string; label: string }[] = [
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "quarter", label: "This quarter" },
  { key: "year", label: "This year" },
  { key: "last_year", label: "Last year" },
  { key: "last90", label: "Last 90 days" },
  { key: "all", label: "All time" },
];

const readPicks = (text: string | null): Pick[] => {
  try {
    const list = JSON.parse(text ?? "[]") as Pick[];
    return Array.isArray(list) ? list.filter((one) => one && KIND[one.kind] && Number.isFinite(one.id)) : [];
  } catch {
    return [];
  }
};

/** One table of the answer: its title, what it asks the report maker, a line under the title. */
type Block = { key: string; title: string; note?: string; ask: ReportAsk };

/** The tables for what was picked and ticked, over the sources this desk may report on. */
export function blocksFor(sources: string[], picks: Pick[], ticked: string[], range: string): Block[] {
  const has = (key: string) => sources.includes(key);
  const idOf = (kind: Kind) => picks.find((one) => one.kind === kind);
  const byId = (field: string, pick: Pick | undefined): ReportFilter[] => (pick ? [{ field, op: "id", value: String(pick.id) }] : []);
  const medicine = idOf("medicine");
  const batch = idOf("batch");
  const customer = idOf("customer");
  const doctor = idOf("doctor");
  const town = idOf("town");
  const person = idOf("person");
  const supplier = idOf("supplier");
  const blocks: Block[] = [];
  const names = picks.map((one) => one.label).join(" · ");

  // The sales: the packed batches when a batch is asked about (its expiry, its warehouse), else
  // every line sold (an order approved but not yet packed has no batch yet).
  const wantsBatch = Boolean(batch) || ticked.some((key) => SEE.find((one) => one.key === key)?.batch);
  const source = (wantsBatch && has("soldBatches")) || !has("lines") ? "soldBatches" : "lines";
  if (has(source) && !(supplier && picks.length === 1)) {
    const dateField = source === "soldBatches" ? "packed" : "ordered";
    const groupBy = ticked
      .map((key) => SEE.find((one) => one.key === key))
      .filter((one): one is (typeof SEE)[number] => Boolean(one) && (source === "soldBatches" || !one?.batch))
      .map((one) => (one.date ? `${dateField}@${one.date}` : one.group))
      .slice(0, MOST);
    const filters: ReportFilter[] = [
      ...(source === "soldBatches" ? [{ field: "kept", op: "yes" }, { field: "status", op: "not_in", value: ["cancelled"] }] : [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }]),
      ...byId("medicine", medicine),
      ...(source === "soldBatches" ? byId("batch", batch) : []),
      ...byId("customer", customer),
      ...byId("doctor", doctor),
      ...(town ? [{ field: "city", op: "is", value: town.label }] : []),
      ...byId("seller", person),
    ];
    const columns = groupBy.length
      ? ["qty", "amount"]
      : source === "soldBatches"
        ? ["medicine", "batch", "expires", "code", "packed", "customer", "seller", "qty", "amount"]
        : ["medicine", "code", "ordered", "customer", "seller", "qty", "amount"];
    blocks.push({
      key: "sales",
      title: `Sold${names ? `: ${names}` : ""}`,
      note:
        source === "soldBatches"
          ? "Counted by the batches packed into each order (a batch and its expiry are known once Dispatch packs it), by the day packed."
          : "Every medicine on every order sent in (not drafts, not cancelled), by the day ordered. Tick Which batch or Its expiry to see the batches packed.",
      ask: { source, range, dateField, groupBy, columns, filters },
    });
  }

  // More about each thing picked.
  if (medicine || batch) {
    const thing = byId("medicine", medicine).concat(byId("batch", batch));
    const what = batch ? batch.label : (medicine?.label ?? "");
    if (has("shelf"))
      blocks.push({ key: "shelf", title: `On the shelf now: ${what}`, note: "Batch by batch, the nearest expiry first.", ask: { source: "shelf", range: "all", columns: ["medicine", "batch", "warehouse", "expires", "daysLeft", "qty", "cost"], filters: [{ field: "qty", op: "gt", value: "0" }, ...thing], sort: { key: "expires", dir: "asc" } } });
    if (has("moves"))
      blocks.push({ key: "moves", title: `In and out of the shelf: ${what}`, note: "What happened to it in the days picked, with its pieces in and out.", ask: { source: "moves", range, groupBy: ["kind"], columns: ["qtyIn", "qtyOut"], filters: thing } });
    if (has("bought") && medicine && !batch)
      blocks.push({ key: "bought", title: `Bought from: ${what}`, note: "Its purchase orders by supplier, in the days picked.", ask: { source: "bought", range, groupBy: ["supplier"], columns: ["qty", "receivedQty", "goods"], filters: byId("medicine", medicine) } });
    if (has("returns"))
      blocks.push({ key: "returns", title: `Came back: ${what}`, note: "Its returns by why, in the days picked.", ask: { source: "returns", range, groupBy: ["reason"], columns: ["qty", "amount"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, ...thing] } });
  }
  if (customer) {
    if (has("invoices"))
      blocks.push({ key: "invoices", title: `${customer.label}: invoices`, note: "Every invoice in the days picked, with what is still to pay.", ask: { source: "invoices", range, columns: ["number", "issued", "seller", "status", "total", "paid", "balance"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, ...byId("customer", customer)] } });
    if (has("payments"))
      blocks.push({ key: "payments", title: `${customer.label}: money received`, ask: { source: "payments", range, columns: ["day", "method", "invoice", "amount"], filters: byId("customer", customer) } });
    if (has("returns"))
      blocks.push({ key: "creturns", title: `${customer.label}: returns`, ask: { source: "returns", range, groupBy: ["medicine"], columns: ["qty", "amount"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, ...byId("customer", customer)] } });
  }
  if (doctor && has("lines"))
    blocks.push({ key: "dbought", title: `${doctor.label}: bought as a customer`, note: "Orders where the doctor is the customer (for the clinic), not his patients'.", ask: { source: "lines", range, groupBy: ["medicine"], columns: ["qty", "amount"], filters: [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }, ...byId("customer", doctor)] } });
  if (town) {
    const there = [{ field: "city", op: "is", value: town.label }];
    if (has("invoices"))
      blocks.push({ key: "tinvoices", title: `${town.label}: money still owed`, note: "Invoices to customers in this town with something still to pay, by customer.", ask: { source: "invoices", range: "all", groupBy: ["customer"], columns: ["total", "balance"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, { field: "balance", op: "gt", value: "0" }, ...there] } });
    if (has("returns"))
      blocks.push({ key: "treturns", title: `${town.label}: returns`, ask: { source: "returns", range, groupBy: ["medicine"], columns: ["qty", "amount"], filters: [{ field: "status", op: "not_in", value: ["cancelled"] }, ...there] } });
  }
  if (person) {
    if (has("visits"))
      blocks.push({ key: "visits", title: `${person.label}: visits`, note: "Their visits in the days picked, by how each ended.", ask: { source: "visits", range, groupBy: ["outcome"], columns: ["chance"], filters: byId("person", person) } });
    if (has("enquiries"))
      blocks.push({ key: "enquiries", title: `${person.label}: enquiries given to them`, ask: { source: "enquiries", range, groupBy: ["state"], columns: ["orderTotal"], filters: byId("assigned", person) } });
    if (has("attendance"))
      blocks.push({ key: "attendance", title: `${person.label}: attendance`, ask: { source: "attendance", range, columns: ["day", "timeIn", "timeOut", "hours", "how"], filters: byId("person", person) } });
    if (has("people"))
      blocks.push({ key: "people", title: `${person.label}: HR's record`, ask: { source: "people", range: "all", columns: ["person", "position", "department", "seat", "team", "hired", "status"], filters: byId("person", person) } });
    if (has("deliveries"))
      blocks.push({ key: "packed", title: `${person.label}: orders they packed`, ask: { source: "deliveries", range, groupBy: ["packed@day"], columns: ["total"], filters: [{ field: "packed", op: "not_empty" }, ...byId("packedBy", person)] } });
  }
  if (supplier) {
    if (has("bought"))
      blocks.push({ key: "sbought", title: `Bought from ${supplier.label}`, note: "Medicine by medicine, in the days picked.", ask: { source: "bought", range, groupBy: ["medicine"], columns: ["qty", "receivedQty", "goods"], filters: byId("supplier", supplier) } });
    if (has("purchases"))
      blocks.push({ key: "purchases", title: `${supplier.label}: purchase orders`, ask: { source: "purchases", range, columns: ["code", "ordered", "state", "goods"], filters: byId("supplier", supplier) } });
  }
  return blocks;
}

export function LookUpPage() {
  const [params, setParams] = useSearchParams();
  const picks = readPicks(params.get("p"));
  const ticked = (params.get("see") ?? "").split(",").filter((key) => SEE.some((one) => one.key === key));
  const range = RANGES.some((one) => one.key === params.get("range")) ? (params.get("range") as string) : "month";
  const [typed, setTyped] = useState("");
  const [waited, setWaited] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(typed.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const catalog = useQuery({ queryKey: ["report-maker", "catalog"], queryFn: () => api<ReportCatalog>("/api/report-maker/catalog"), staleTime: 600_000 });
  const found = useQuery({ queryKey: ["report-maker", "find", waited], queryFn: () => api<ReportFindHit[]>(`/api/report-maker/find?q=${encodeURIComponent(waited)}`), enabled: waited.length >= 2 });

  if (!catalog.data) return <PageState query={catalog} what="Look it up" />;
  const sources = catalog.data.sources.map((one) => one.key);
  const sells = sources.includes("lines") || sources.includes("soldBatches");
  // Each change reads the address as it is now, so two quick presses both count.
  const set = (change: (now: { picks: Pick[]; ticked: string[]; range: string }) => { picks?: Pick[]; ticked?: string[]; range?: string }) =>
    setParams(
      () => {
        // The address as it is this moment (the page may not have drawn the last press yet).
        const now = new URLSearchParams(window.location.search);
        const was = {
          picks: readPicks(now.get("p")),
          ticked: (now.get("see") ?? "").split(",").filter((key) => SEE.some((one) => one.key === key)),
          range: RANGES.some((one) => one.key === now.get("range")) ? (now.get("range") as string) : "month",
        };
        const next = change(was);
        const out = new URLSearchParams(now);
        const p = next.picks ?? was.picks;
        const t = next.ticked ?? was.ticked;
        if (p.length) out.set("p", JSON.stringify(p.map(({ kind, id, label }) => ({ kind, id, label }))));
        else out.delete("p");
        if (t.length) out.set("see", t.join(","));
        else out.delete("see");
        out.set("range", next.range ?? was.range);
        return out;
      },
      { replace: true },
    );
  // One of each kind: a second medicine takes the first one's place.
  const pick = (hit: ReportFindHit) => {
    set((was) => ({ picks: [...was.picks.filter((one) => one.kind !== hit.kind), { kind: hit.kind, id: hit.id, label: hit.label }] }));
    setTyped("");
    setWaited("");
  };
  const tick = (key: string) =>
    set((was) => ({ ticked: was.ticked.includes(key) ? was.ticked.filter((one) => one !== key) : was.ticked.length >= MOST ? was.ticked : [...was.ticked, key] }));
  const blocks = blocksFor(sources, picks, ticked, range);
  const batchOk = sources.includes("soldBatches");
  // The ready questions for what is picked (all of them when two things are picked), never one
  // that needs a batch this desk cannot read.
  const pickedKinds = new Set<Kind | "none">(picks.length ? picks.map((one) => one.kind) : ["none"]);
  const questions = QUESTIONS.filter((one) => pickedKinds.has(one.when) && (batchOk || one.see.every((key) => !SEE.find((tick) => tick.key === key)?.batch)));
  const hits = found.data ?? [];

  return (
    <div className="mx-auto w-full max-w-screen-2xl space-y-4">
      <PageHead
        title="Look it up"
        sub="Type a medicine, a batch no., a customer, a doctor (or the PRC no.), a town, a person or a supplier. Pick one or more, tick what you want to see, and the report is made."
        actions={
          <Link to="/reports" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            All reports
          </Link>
        }
      />

      {/* 1. What to look up. */}
      <section className={`${CARD} space-y-3 p-4`}>
        <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">1 · What to look up</div>
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={typed}
            autoFocus
            onChange={(event) => setTyped(event.target.value)}
            placeholder="e.g. Biogesic, a batch no., a hospital, a doctor or PRC no., a town, a seller's name, a supplier"
            aria-label="Look up"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-[14px] outline-none placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
        </label>
        {waited.length >= 2 && (
          <div className="rounded-xl border border-slate-200">
            {found.isPending ? (
              <p className="px-3 py-2.5 text-[13px] text-slate-500">Looking…</p>
            ) : hits.length === 0 ? (
              <p className="px-3 py-2.5 text-[13px] text-slate-500">Nothing found for “{waited}”. Try fewer letters.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {hits.map((hit) => {
                  const kind = KIND[hit.kind];
                  const Icon = kind.icon;
                  return (
                    <li key={`${hit.kind}:${hit.id}`}>
                      <button type="button" onClick={() => pick(hit)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-emerald-50/60">
                        <span className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${kind.tone}`}>
                          <Icon className="size-3" aria-hidden="true" /> {kind.label}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold text-slate-900">{hit.label}</span>
                          {hit.sub && <span className="block truncate text-[12px] text-slate-500">{hit.sub}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {picks.length === 0 ? (
            <span className="text-[13px] text-slate-500">Nothing picked: the report covers the whole company.</span>
          ) : (
            picks.map((one) => {
              const kind = KIND[one.kind];
              const Icon = kind.icon;
              return (
                <span key={`${one.kind}:${one.id}`} className={`inline-flex items-center gap-1.5 rounded-full border py-1 pr-1 pl-2.5 text-[13px] font-semibold ${kind.tone}`}>
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span className="font-normal opacity-75">{kind.label}:</span> {one.label}
                  <button type="button" onClick={() => set((was) => ({ picks: was.picks.filter((other) => !(other.kind === one.kind && other.id === one.id)) }))} className="rounded-full p-0.5 hover:bg-black/10" aria-label={`Take ${one.label} off`}>
                    <X className="size-3.5" />
                  </button>
                </span>
              );
            })
          )}
          {picks.length > 1 && (
            <button type="button" onClick={() => set(() => ({ picks: [] }))} className="text-[12.5px] font-semibold text-slate-500 hover:text-slate-900">
              Take all off
            </button>
          )}
        </div>
      </section>

      {/* 2. What to see, 3. the days. */}
      {sells && (
        <section className={`${CARD} space-y-3 p-4`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">2 · What do you want to see? Tick up to {MOST}, in the order you want them</div>
            {ticked.length > 0 && (
              <button type="button" onClick={() => set(() => ({ ticked: [] }))} className="text-[12.5px] font-semibold text-slate-500 hover:text-slate-900">
                Untick all: show every line
              </button>
            )}
          </div>
          {questions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-500">
                <Sparkles className="size-3.5" aria-hidden="true" /> Ask in one press:
              </span>
              {questions.map((one) => {
                const on = one.see.join(",") === ticked.join(",");
                return (
                  <button
                    key={one.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set(() => ({ ticked: one.see }))}
                    className={`h-8 rounded-full border px-3 text-[13px] font-semibold ${on ? "border-brand bg-brand text-white" : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                  >
                    {one.label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {SEE.filter((one) => !one.batch || batchOk).map((one) => {
              const at = ticked.indexOf(one.key);
              const on = at >= 0;
              const full = !on && ticked.length >= MOST;
              return (
                <button
                  key={one.key}
                  type="button"
                  aria-pressed={on}
                  disabled={full}
                  onClick={() => tick(one.key)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13.5px] font-semibold transition-colors disabled:opacity-40 ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"}`}
                >
                  {on ? <span className="inline-flex size-4 items-center justify-center rounded-full bg-white text-[11px] text-emerald-700">{at + 1}</span> : <Check className="size-3.5 opacity-30" aria-hidden="true" />}
                  {one.label}
                </button>
              );
            })}
          </div>
          <p className="text-[12.5px] text-slate-500">
            {ticked.length === 0
              ? "Nothing ticked: every line sold is listed, one row each."
              : `Split by ${ticked.map((key) => SEE.find((one) => one.key === key)?.label.toLowerCase()).join(", then ")}. Each row says the pieces and the amount; press it for the orders behind it.`}
          </p>
        </section>
      )}
      <section className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{sells ? "3 · " : ""}The days</span>
        {RANGES.map((one) => (
          <button
            key={one.key}
            type="button"
            aria-pressed={range === one.key}
            onClick={() => set(() => ({ range: one.key }))}
            className={`h-8 rounded-lg border px-3 text-[13px] font-semibold ${range === one.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {one.label}
          </button>
        ))}
      </section>

      {blocks.length === 0 ? (
        <EmptyState title="Pick something to look up.">Type a name above and press it in the list.</EmptyState>
      ) : (
        blocks.map((block) => <ResultBlock key={`${block.key}:${JSON.stringify(block.ask)}`} block={block} />)
      )}
    </div>
  );
}

/** "1 line", "2 lines", "1 person": the count's word, said for one. */
const oneOrMany = (n: number, rows: string) => {
  const word = rows.toLowerCase();
  if (n !== 1) return word;
  return word === "people" ? "person" : word === "batches" ? "batch" : word === "enquiries" ? "enquiry" : word.replace(/s$/, "");
};

/** One table of the answer, run by the report maker: count and totals, the rows, each opening what is behind it. */
function ResultBlock({ block }: { block: Block }) {
  const location = useLocation();
  const here = `${location.pathname}${location.search}`;
  const open = useOpenOnPress();
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["report-maker", "run", block.ask],
    queryFn: () => api<ReportResult>("/api/report-maker/run", { body: block.ask }),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const rowTo = (row: ReportRow) => (row._drill ? reportHref(row._drill, `${block.title}: ${[row.g0, row.g1, row.g2, row.g3].filter((part) => part !== undefined && part !== null).join(" · ")}`) : (row._link ?? null));
  const sums = data?.columns.filter((column) => column.total && column.key !== "n") ?? [];
  return (
    <section className={`${CARD} overflow-hidden`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-slate-900">{block.title}</h2>
          {block.note && <p className="mt-0.5 text-[12.5px] text-slate-500">{block.note}</p>}
          {data && (
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-700">
              <span>
                <b className="tabular-nums">{count(data.grouped ? (data.totals.n ?? 0) : data.count)}</b> {oneOrMany(data.grouped ? (data.totals.n ?? 0) : data.count, data.rowsLabel)}
              </span>
              {sums.map((column) => (
                <span key={column.key}>
                  {column.label}: <b className="tabular-nums">{column.kind === "money" ? peso(data.totals[column.key] ?? 0) : count(data.totals[column.key] ?? 0)}</b>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Link to={reportHref(block.ask, block.title)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            <FilePlus2 className="size-3.5" aria-hidden="true" /> Change or keep it
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await download(block.ask, "xlsx", block.title);
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="size-3.5" aria-hidden="true" /> Excel
          </button>
        </div>
      </header>
      {!data ? (
        <div className="p-4">
          <PageState query={query} what="the report" />
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState title="Nothing in these days.">Pick other days, or take something off.</EmptyState>
      ) : (
        <div className={`max-h-[32rem] overflow-auto ${query.isPlaceholderData ? "opacity-60" : ""}`}>
          <table className="w-full border-collapse text-[13.5px]">
            <thead className="sticky top-0">
              <tr>
                {data.columns.map((column) => {
                  const right = column.kind === "money" || column.kind === "number" || column.kind === "percent";
                  return (
                    <th key={column.key} className={`border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase first:pl-4 last:pr-4 ${right ? "text-right" : "text-left"}`}>
                      {column.label}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, n) => {
                const to = rowTo(row);
                return (
                  <tr key={n} onClick={to ? open(to) : undefined} className={`border-b border-slate-100 last:border-b-0 ${to ? "cursor-pointer hover:bg-emerald-50/50" : ""}`}>
                    {data.columns.map((column, at) => {
                      const right = column.kind === "money" || column.kind === "number" || column.kind === "percent";
                      const words = cell(column, row[column.key]);
                      const link = row._links?.[column.key];
                      return (
                        <td key={column.key} className={`px-3 py-2 first:pl-4 last:pr-4 ${right ? "text-right whitespace-nowrap tabular-nums" : ""} ${at === 0 ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                          {link && words !== "—" ? (
                            <Link to={link} state={{ from: here }} className="text-emerald-800 hover:underline">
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
          </table>
          {data.count > data.rows.length && (
            <p className="border-t border-slate-100 px-4 py-2 text-[12.5px] text-slate-500">
              Showing the first {count(data.rows.length)} of {count(data.count)}. Excel holds all of them.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
