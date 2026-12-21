// The CRM's clean-up (PLAN 49, step 4, from ovio's duplicates, transfer and bulk changes): customers
// that look like one, side by side, merged into the one kept (nothing deleted); and customers handed
// to another seller's HQ in one press.

import type { CleanUp, CustomerList } from "@2mg/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, dayLabel, PageHead } from "../ui";

type Tab = "same" | "hand";
const KIND_WORD: Record<string, string> = {
  patient: "Patient",
  doctor: "Doctor",
  hospital: "Hospital",
  drugstore: "Drugstore",
  distributor: "Distributor",
  government: "Government buyer",
};

export function CleanUpPage() {
  const [tab, setTab] = useState<Tab>("same");
  const data = useQuery({ queryKey: ["crm", "clean-up"], queryFn: () => api<CleanUp>("/api/crm/clean-up") });
  const canHand = data.data?.canHand ?? false;

  return (
    <div className="mx-auto max-w-screen-lg space-y-4">
      <PageHead title="Clean-up" sub="Keep the customer list clean: one entry per customer, each with the right seller." />
      {canHand && (
        <div role="tablist" aria-label="Clean-up" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
          {(
            [
              ["same", "Look like one"],
              ["hand", "Hand over"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`h-9 px-4 text-sm font-medium ${tab === key ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === "same" || !canHand ? <LookLikeOne data={data.data} loading={data.isLoading} /> : <HandOver />}
    </div>
  );
}

function LookLikeOne({ data, loading }: { data: CleanUp | undefined; loading: boolean }) {
  if (loading) return <p className="text-sm text-slate-500">Looking for customers that look like one…</p>;
  if (!data || data.groups.length === 0)
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">
        No customers look like one. The list is clean.
      </div>
    );
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {data.groups.length === 30 ? "The first 30 sets" : `${data.groups.length} ${data.groups.length === 1 ? "set" : "sets"}`} of customers
        with the same phone, or the same name, Customer Type and town.
        {data.canMerge ? " Pick the one to keep: the others' orders, calls, visits and papers move to it, and they are switched off (nothing is deleted)." : " A head, Management or the Admin merges them."}
      </p>
      {data.groups.map((group) => (
        <Group key={group.key} group={group} canMerge={data.canMerge} />
      ))}
    </div>
  );
}

function Group({ group, canMerge }: { group: CleanUp["groups"][number]; canMerge: boolean }) {
  const queries = useQueryClient();
  // The one kept starts as the one with the most orders (then the oldest).
  const first = [...group.customers].sort((a, b) => b.orders - a.orders)[0];
  const [keep, setKeep] = useState<number>(first?.id ?? 0);
  const [confirming, setConfirming] = useState(false);
  const merge = useMutation({
    mutationFn: () =>
      api<{ moved: number }>("/api/crm/merge", {
        body: { keepId: keep, others: group.customers.map((one) => one.id).filter((id) => id !== keep) },
      }),
    onSuccess: () => {
      setConfirming(false);
      void queries.invalidateQueries({ queryKey: ["crm", "clean-up"] });
      void queries.invalidateQueries({ queryKey: ["customers"] });
    },
  });
  const kept = group.customers.find((one) => one.id === keep);

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
        <span className="text-[13px] font-medium text-slate-700">
          {group.why === "phone" ? "Same phone number" : "Same name, Customer Type and town"}
        </span>
        {canMerge && !confirming && (
          <Button small variant="primary" onClick={() => setConfirming(true)}>
            Merge into the one kept
          </Button>
        )}
      </header>
      <ul className="divide-y divide-slate-100">
        {group.customers.map((one) => (
          <li key={one.id} className="flex items-center gap-3 px-4 py-2.5">
            {canMerge && (
              <input
                type="radio"
                name={`keep-${group.key}`}
                aria-label={`Keep ${one.name}`}
                checked={keep === one.id}
                onChange={() => setKeep(one.id)}
                className="size-4 accent-slate-900"
              />
            )}
            <div className="min-w-0 flex-1">
              <Link to={`/customers/${one.id}`} className="text-sm font-medium text-slate-900 hover:underline">
                {one.name}
              </Link>
              <div className="text-[12px] text-slate-500">
                {[KIND_WORD[one.kind] ?? one.kind, one.city, one.phone, `added ${dayLabel(one.addedOn)}`].filter(Boolean).join(" · ")}
              </div>
            </div>
            <span className="shrink-0 text-[12px] text-slate-600">
              {one.orders} {one.orders === 1 ? "order" : "orders"}
            </span>
            {canMerge && keep === one.id && <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">Kept</span>}
          </li>
        ))}
      </ul>
      {confirming && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3">
          <p className="text-[13px] text-slate-700">
            Keep <b>{kept?.name}</b> and move the other {group.customers.length - 1 === 1 ? "one" : group.customers.length - 1} into it?
          </p>
          <div className="flex gap-2">
            <Button small onClick={() => setConfirming(false)} disabled={merge.isPending}>
              Cancel
            </Button>
            <Button small variant="primary" onClick={() => merge.mutate()} disabled={merge.isPending}>
              {merge.isPending ? "Merging…" : "Merge"}
            </Button>
          </div>
        </div>
      )}
      {merge.error && <p className="border-t border-slate-100 px-4 py-2 text-[13px] text-red-700">{merge.error.message}</p>}
    </section>
  );
}

function HandOver() {
  const queries = useQueryClient();
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<Map<number, string>>(new Map());
  const [areaId, setAreaId] = useState<number | "">("");
  const [done, setDone] = useState<string | null>(null);
  const asked = find.trim();
  const found = useQuery({
    queryKey: ["customers", "find", asked],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(asked)}`),
    enabled: asked.length >= 2,
  });
  const hqs = useQuery({ queryKey: ["crm", "hqs"], queryFn: () => api<{ hqs: { areaId: number; hq: string }[] }>("/api/crm/hqs") });
  const hand = useMutation({
    mutationFn: () => api<{ handed: number }>("/api/crm/hand-over", { body: { ids: [...picked.keys()], areaId: Number(areaId) } }),
    onSuccess: (result) => {
      const hq = hqs.data?.hqs.find((one) => one.areaId === areaId)?.hq ?? "the HQ";
      setDone(result.handed === 0 ? `They were already with ${hq}.` : `${result.handed} handed to ${hq}.`);
      setPicked(new Map());
      void queries.invalidateQueries({ queryKey: ["customers"] });
    },
  });
  const toggle = (id: number, name: string) =>
    setPicked((now) => {
      const next = new Map(now);
      if (next.has(id)) next.delete(id);
      else next.set(id, name);
      return next;
    });
  const rows = (found.data?.rows ?? []).slice(0, 30);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-3">
          <input
            className="field w-full"
            type="search"
            placeholder="Find customers by name, phone or code"
            aria-label="Find customers"
            value={find}
            onChange={(event) => setFind(event.target.value)}
          />
        </div>
        {asked.length < 2 ? (
          <p className="px-4 py-6 text-sm text-slate-500">Type at least 2 letters to find customers.</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">{found.isLoading ? "Finding…" : "No customers match."}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((one) => (
              <li key={one.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                  <input type="checkbox" checked={picked.has(one.id)} onChange={() => toggle(one.id, one.name)} className="size-4 accent-slate-900" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900">{one.name}</span>
                    <span className="block text-[12px] text-slate-500">
                      {[KIND_WORD[one.kind] ?? one.kind, one.city, one.hq ? `now with ${one.hq}` : "no HQ yet"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-[15px] font-semibold text-slate-900">Hand to</h2>
        <select className="field w-full" aria-label="HQ" value={areaId} onChange={(event) => setAreaId(event.target.value ? Number(event.target.value) : "")}>
          <option value="">Pick an HQ</option>
          {(hqs.data?.hqs ?? []).map((one) => (
            <option key={one.areaId} value={one.areaId}>
              {one.hq}
            </option>
          ))}
        </select>
        <p className="text-[13px] text-slate-600">
          {picked.size === 0 ? "Tick the customers to hand over." : `${picked.size} picked: ${[...picked.values()].slice(0, 3).join(", ")}${picked.size > 3 ? "…" : ""}`}
        </p>
        <Button variant="primary" className="w-full" disabled={picked.size === 0 || areaId === "" || hand.isPending} onClick={() => hand.mutate()}>
          {hand.isPending ? "Handing over…" : `Hand over${picked.size ? ` ${picked.size}` : ""}`}
        </Button>
        <p className="text-[12px] text-slate-500">Each move is written down on the customer, with who moved them and when.</p>
        {done && <p className="text-[13px] text-emerald-700">{done}</p>}
        {hand.error && <p className="text-[13px] text-red-700">{hand.error.message}</p>}
      </aside>
    </div>
  );
}
