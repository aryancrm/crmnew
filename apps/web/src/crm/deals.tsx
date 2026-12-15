// The CRM's deals (PLAN 49, step 5, from ovio's deals, deal stages and deal targets): big sales on a
// board, one column per stage, each moved along to won or lost, with the month's target beside them.

import type { CustomerList, Deal, DealBoard } from "@2mg/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, count, dayLabel, Dialog, PageHead, peso } from "../ui";

const toCentavos = (text: string) => Math.round(Number(text.replace(/[^\d.]/g, "") || "0") * 100);
const pesoText = (centavos: number) => (centavos / 100).toFixed(2).replace(/\.00$/, "");

export function DealsPage() {
  const [owner, setOwner] = useState<number | "">("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Deal | null>(null);
  const [targets, setTargets] = useState(false);
  const board = useQuery({
    queryKey: ["crm", "deals", owner],
    queryFn: () => api<DealBoard>(`/api/crm/deals${owner ? `?owner=${owner}` : ""}`),
    placeholderData: (previous) => previous,
  });
  const data = board.data;
  const totals = data?.totals;
  const stageName = (id: number) => data?.stages.find((one) => one.id === id)?.name ?? "";

  return (
    <div className="mx-auto max-w-[88rem] space-y-4">
      <PageHead
        title="Deals"
        sub="Big sales, from first talk to won or lost."
        actions={
          <>
            {data && data.people.length > 1 && (
              <select className="field" aria-label="Whose deals" value={owner} onChange={(event) => setOwner(event.target.value ? Number(event.target.value) : "")}>
                <option value="">Everyone's</option>
                {data.people.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            )}
            {data?.canSetTargets && <Button onClick={() => setTargets(true)}>Targets</Button>}
            <Button variant="primary" onClick={() => setAdding(true)}>
              + New deal
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Open deals" value={peso(totals?.open ?? 0)} sub={`${count(data?.stages.reduce((sum, one) => sum + one.count, 0) ?? 0)} deals`} />
        <Figure label="Likely to come in" value={peso(totals?.weighted ?? 0)} sub="each stage's amount × its chance" />
        <Figure label="Won this month" value={peso(totals?.wonThisMonth ?? 0)} />
        <Figure
          label="Month's target"
          value={totals?.target != null ? peso(totals.target) : "Not set"}
          sub={totals?.target ? `${Math.round(((totals.wonThisMonth ?? 0) / totals.target) * 100)}% reached` : undefined}
        />
      </div>

      {board.isLoading ? (
        <p className="text-sm text-slate-500">Opening the deals…</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {data?.stages.map((stage) => (
            <section key={stage.id} className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-50">
              <header className="border-b border-slate-200 px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-slate-900">{stage.name}</h2>
                  <span className="text-[12px] text-slate-500">{stage.chance}% chance</span>
                </div>
                <div className="text-[12px] text-slate-600">
                  {count(stage.count)} · {peso(stage.amount)}
                </div>
              </header>
              <ul className="flex flex-col gap-2 p-2">
                {stage.deals.length === 0 && <li className="px-1 py-3 text-center text-[12px] text-slate-400">No deals here</li>}
                {stage.deals.map((deal) => (
                  <li key={deal.id}>
                    <button type="button" onClick={() => setOpen(deal)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:border-slate-400">
                      <div className="text-[13px] font-semibold text-slate-900">{deal.title}</div>
                      <div className="truncate text-[12px] text-slate-600">{deal.customer}</div>
                      <div className="mt-1 flex items-center justify-between text-[12px]">
                        <span className="font-medium text-slate-800">{peso(deal.amount)}</span>
                        {deal.expectedOn && (
                          <span className={deal.late ? "font-medium text-red-700" : "text-slate-500"}>
                            {deal.late ? "Was due " : "By "}
                            {dayLabel(deal.expectedOn)}
                          </span>
                        )}
                      </div>
                      {data.people.length > 1 && <div className="mt-0.5 text-[11px] text-slate-500">{deal.owner}</div>}
                    </button>
                  </li>
                ))}
                {stage.count > stage.deals.length && (
                  <li className="px-1 text-center text-[11px] text-slate-500">and {count(stage.count - stage.deals.length)} more (pick one seller to see them)</li>
                )}
              </ul>
            </section>
          ))}
        </div>
      )}

      {data && data.closed.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-2.5 text-[14px] font-semibold text-slate-900">Closed this month</h2>
          <ul className="divide-y divide-slate-100">
            {data.closed.map((deal) => (
              <li key={deal.id}>
                <button type="button" onClick={() => setOpen(deal)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
                  <span className={`w-12 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${deal.status === "won" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>
                    {deal.status === "won" ? "Won" : "Lost"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-slate-900">{deal.title}</span>
                    <span className="block truncate text-[12px] text-slate-500">
                      {deal.customer}
                      {deal.lostReason ? ` · ${deal.lostReason}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] font-medium text-slate-800">{peso(deal.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {adding && data && <DealForm board={data} onClose={() => setAdding(false)} />}
      {open && data && <DealForm board={data} deal={open} stageName={stageName(open.stageId)} onClose={() => setOpen(null)} />}
      {targets && data && <Targets board={data} onClose={() => setTargets(false)} />}
    </div>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="text-[12px] text-slate-500">{label}</div>
      <div className="text-[20px] font-semibold tracking-tight text-slate-900">{value}</div>
      {sub && <div className="text-[12px] text-slate-500">{sub}</div>}
    </div>
  );
}

/** A new deal, or an open one changed, moved, won or lost. */
function DealForm({ board, deal, stageName, onClose }: { board: DealBoard; deal?: Deal; stageName?: string; onClose: () => void }) {
  const queries = useQueryClient();
  const closed = deal && deal.status !== "open";
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(deal ? { id: deal.customerId, name: deal.customer } : null);
  const [find, setFind] = useState("");
  const [title, setTitle] = useState(deal?.title ?? "");
  const [amount, setAmount] = useState(deal ? pesoText(deal.amount) : "");
  const [expectedOn, setExpectedOn] = useState(deal?.expectedOn ?? "");
  const [stageId, setStageId] = useState<number>(deal?.stageId ?? board.stages[0]?.id ?? 0);
  const [note, setNote] = useState(deal?.note ?? "");
  const [losing, setLosing] = useState(false);
  const [reason, setReason] = useState("");
  const asked = find.trim();
  const found = useQuery({
    queryKey: ["customers", "find", asked],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(asked)}`),
    enabled: !deal && !customer && asked.length >= 2,
  });
  const done = () => {
    void queries.invalidateQueries({ queryKey: ["crm", "deals"] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => {
      const body = { title, amount: toCentavos(amount), expectedOn: expectedOn || null, stageId, note: note || null };
      return deal ? api(`/api/crm/deals/${deal.id}`, { body }) : api("/api/crm/deals", { body: { ...body, customerId: customer?.id } });
    },
    onSuccess: done,
  });
  const close = useMutation({
    mutationFn: (won: boolean) => api(`/api/crm/deals/${deal?.id}/close`, { body: { won, lostReason: won ? null : reason } }),
    onSuccess: done,
  });
  const reopen = useMutation({ mutationFn: () => api(`/api/crm/deals/${deal?.id}/reopen`, { body: {} }), onSuccess: done });
  const error = save.error ?? close.error ?? reopen.error;
  const busy = save.isPending || close.isPending || reopen.isPending;

  if (closed && deal)
    return (
      <Dialog title={deal.title} sub={`${deal.status === "won" ? "Won" : "Lost"}${deal.closedOn ? ` on ${dayLabel(deal.closedOn)}` : ""}`} onClose={onClose} busy={busy}>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-[13px]">
          <dt className="text-slate-500">Customer</dt>
          <dd>
            <Link to={`/customers/${deal.customerId}`} className="font-medium text-slate-900 hover:underline">
              {deal.customer}
            </Link>
          </dd>
          <dt className="text-slate-500">Amount</dt>
          <dd>{peso(deal.amount)}</dd>
          <dt className="text-slate-500">Seller</dt>
          <dd>{deal.owner}</dd>
          {deal.lostReason && (
            <>
              <dt className="text-slate-500">Why lost</dt>
              <dd>{deal.lostReason}</dd>
            </>
          )}
          {deal.orderCode && (
            <>
              <dt className="text-slate-500">Order</dt>
              <dd>
                <Link to={`/orders/${deal.orderId}`} className="hover:underline">
                  {deal.orderCode}
                </Link>
              </dd>
            </>
          )}
        </dl>
        {error && <p className="mt-3 text-[13px] text-red-700">{error.message}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => reopen.mutate()} disabled={busy}>
            Open it again
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );

  const ready = customer && title.trim().length >= 2;
  return (
    <Dialog title={deal ? deal.title : "New deal"} sub={deal ? `${stageName} · ${deal.owner}` : "A big sale to follow to won or lost."} onClose={onClose} busy={busy}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
          Customer
          {customer ? (
            <span className="flex h-10 items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 font-normal text-slate-900">
              {customer.name}
              {!deal && (
                <button type="button" className="text-[12px] text-slate-500 hover:text-slate-900" onClick={() => setCustomer(null)}>
                  Change
                </button>
              )}
            </span>
          ) : (
            <>
              <input className="field" type="search" placeholder="Find a customer by name or phone" value={find} onChange={(event) => setFind(event.target.value)} />
              {asked.length >= 2 && (
                <ul className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 font-normal">
                  {(found.data?.rows ?? []).slice(0, 8).map((one) => (
                    <li key={one.id}>
                      <button type="button" className="w-full px-3 py-2 text-left text-[13px] hover:bg-slate-50" onClick={() => setCustomer({ id: one.id, name: one.name })}>
                        {one.name}
                        <span className="text-slate-500">{one.city ? ` · ${one.city}` : ""}</span>
                      </button>
                    </li>
                  ))}
                  {found.data && found.data.rows.length === 0 && <li className="px-3 py-2 text-[13px] text-slate-500">No customers match.</li>}
                </ul>
              )}
            </>
          )}
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
          What is the deal
          <input className="field" placeholder="e.g. Listing on their formulary" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
            Amount (₱)
            <input className="field" inputMode="decimal" placeholder="0" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
            Expected by
            <input className="field" type="date" value={expectedOn} onChange={(event) => setExpectedOn(event.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
          Stage
          <select className="field" value={stageId} onChange={(event) => setStageId(Number(event.target.value))}>
            {board.stages.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name} ({one.chance}% chance)
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
          Note
          <textarea className="field min-h-16 py-2" value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} />
        </label>
        {losing && (
          <label className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
            Why was it lost?
            <input className="field" autoFocus placeholder="e.g. Went with a cheaper brand" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} />
          </label>
        )}
        {error && <p className="text-[13px] text-red-700">{error.message}</p>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {deal ? (
            losing ? (
              <div className="flex gap-2">
                <Button onClick={() => setLosing(false)} disabled={busy}>
                  Back
                </Button>
                <Button onClick={() => close.mutate(false)} disabled={busy || !reason.trim()}>
                  Mark lost
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button onClick={() => close.mutate(true)} disabled={busy}>
                  Won
                </Button>
                <Button onClick={() => setLosing(true)} disabled={busy}>
                  Lost
                </Button>
              </div>
            )
          ) : (
            <span />
          )}
          {!losing && (
            <Button variant="primary" onClick={() => save.mutate()} disabled={busy || !ready}>
              {save.isPending ? "Saving…" : deal ? "Save" : "Add deal"}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function Targets({ board, onClose }: { board: DealBoard; onClose: () => void }) {
  const queries = useQueryClient();
  const [typed, setTyped] = useState<Record<number, string>>({});
  const save = useMutation({
    mutationFn: async () => {
      for (const [personId, text] of Object.entries(typed)) {
        await api("/api/crm/deal-targets", { body: { personId: Number(personId), amount: toCentavos(text) } });
      }
    },
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ["crm", "deals"] });
      onClose();
    },
  });
  const [year, month] = board.totals.month.split("-");
  const monthName = new Date(Number(year), Number(month) - 1, 1).toLocaleString("en-PH", { month: "long", year: "numeric" });
  return (
    <Dialog title="Deal targets" sub={`What each seller should win in ${monthName}`} onClose={onClose} busy={save.isPending}>
      <ul className="divide-y divide-slate-100">
        {board.people.map((one) => (
          <li key={one.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-slate-900">{one.name}</span>
              <span className="block text-[12px] text-slate-500">Won {peso(one.won)} so far</span>
            </span>
            <input
              className="field w-36 text-right"
              inputMode="decimal"
              aria-label={`${one.name}'s target`}
              placeholder="₱ target"
              value={typed[one.id] ?? (one.target != null ? pesoText(one.target) : "")}
              onChange={(event) => setTyped((now) => ({ ...now, [one.id]: event.target.value }))}
            />
          </li>
        ))}
      </ul>
      {save.error && <p className="mt-2 text-[13px] text-red-700">{save.error.message}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending || Object.keys(typed).length === 0}>
          Save targets
        </Button>
      </div>
    </Dialog>
  );
}
