// The Administrator's Pending actions and Accounts requiring attention (PLAN 52, UI guide, 23 Dec
// 2026), on the Admin Console's Dashboard. A pending action is work HR's change left for the Admin:
// when HR reassigns a designation, its work email is to be transferred to the successor. The Admin
// changes the mailbox password in the mail console, confirms it here, and gives the successor the
// temporary password shown once. The API is hr/reassign.ts.
import type { Attention, AttentionRow, PendingAction } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, UserRoundX } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, Dialog, Panel, Problem, useAction } from "../ui";

const when = (at: string) => new Date(at).toLocaleString("en-PH", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function AdminActions() {
  const actions = useQuery({ queryKey: ["admin", "pending-actions"], queryFn: () => api<PendingAction[]>("/api/admin/pending-actions") });
  const attention = useQuery({ queryKey: ["admin", "attention"], queryFn: () => api<Attention>("/api/admin/attention") });
  const [open, setOpen] = useState<PendingAction | null>(null);
  const waiting = (actions.data ?? []).filter((one) => !one.doneAt);
  const done = (actions.data ?? []).filter((one) => one.doneAt).slice(0, 3);
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Panel className="xl:col-span-3" title="Pending actions" count={waiting.length}>
        <div className="divide-y divide-slate-100">
          {!actions.data && <p className="px-4 py-4 text-sm text-slate-500">Loading…</p>}
          {actions.data && waiting.length === 0 && (
            <p className="px-4 py-4 text-sm text-slate-500">No pending actions. When HR reassigns a designation, its work email transfer appears here.</p>
          )}
          {[...waiting, ...done].map((one) => (
            <div key={one.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${one.doneAt ? "opacity-60" : ""}`}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-dark">
                <Mail size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  Transfer {one.email} to {one.to.name}
                </p>
                <p className="text-[12.5px] text-slate-500">
                  {one.seat ? `${one.seat} · ` : ""}
                  {one.reason ? `${one.reason} of ${one.from?.name ?? "the previous employee"} · ` : ""}
                  {one.doneAt ? `Completed by ${one.doneBy} ${when(one.doneAt)}` : `Requested by ${one.requestedBy} ${when(one.requestedAt)}`}
                </p>
              </div>
              {one.doneAt ? (
                <span className="rounded-full bg-good-tint px-2 py-0.5 text-[11.5px] font-semibold text-good">Completed</span>
              ) : (
                <Button variant="primary" small onClick={() => setOpen(one)}>
                  Transfer
                </Button>
              )}
            </div>
          ))}
        </div>
      </Panel>
      <Panel
        className="xl:col-span-2"
        title="Accounts requiring attention"
        count={attention.data ? attention.data.noEmployeeId.length + attention.data.noAccount.length + attention.data.sameEmail.length : undefined}
      >
        <div className="divide-y divide-slate-100">
          {!attention.data && <p className="px-4 py-4 text-sm text-slate-500">Loading…</p>}
          {attention.data && (
            <>
              <AttentionGroup title="No Employee ID" note="An employee to complete in HR, or a non-employee account." list={attention.data.noEmployeeId} />
              <AttentionGroup title="No user account" note="Create one, or separate them if they have left." list={attention.data.noAccount} />
              <AttentionGroup title="Same email on two accounts" note="Change one of them." list={attention.data.sameEmail} />
            </>
          )}
        </div>
      </Panel>
      {open && <TransferEmail action={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AttentionGroup({ title, note, list }: { title: string; note: string; list: AttentionRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 5);
  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-900">{title}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${list.length ? "bg-bad-tint text-bad" : "bg-good-tint text-good"}`}>{list.length}</span>
      </div>
      {list.length === 0 ? (
        <p className="mt-0.5 text-[12.5px] text-slate-500">None.</p>
      ) : (
        <>
          <p className="mt-0.5 text-[12.5px] text-slate-500">{note}</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {shown.map((one) => (
              <li key={one.id}>
                <Link to={`/hr/people/${one.id}`} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[12.5px] text-slate-700 hover:border-brand hover:text-brand-dark">
                  <UserRoundX size={12} aria-hidden="true" />
                  {one.name}
                </Link>
              </li>
            ))}
            {list.length > 5 && !all && (
              <li>
                <button type="button" onClick={() => setAll(true)} className="px-1 text-[12.5px] font-semibold text-brand-dark hover:underline">
                  +{list.length - 5} more
                </button>
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

function TransferEmail({ action, onClose }: { action: PendingAction; onClose: () => void }) {
  const queryClient = useQueryClient();
  const run = useAction();
  const [changed, setChanged] = useState(false);
  const [given, setGiven] = useState<{ email: string; to: string; password: string } | null>(null);
  const finish = () =>
    run.run(async () => {
      setGiven(await api<{ email: string; to: string; password: string }>(`/api/admin/pending-actions/${action.id}/complete`, { body: { mailboxChanged: changed } }));
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    });
  return (
    <Dialog title="Transfer work email" sub={`${action.email} to ${action.to.name}`} onClose={onClose} busy={run.busy}>
      {given ? (
        <div className="grid gap-4">
          <p>
            {given.email} now belongs to <b className="font-semibold">{given.to}</b>. Give them this temporary password; it is shown once and must be changed at first sign-in.
          </p>
          <div className="rounded-lg bg-head px-3 py-2.5 font-mono text-[15px] tracking-wider select-all">{given.password}</div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4">
          <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 ${changed ? "border-brand bg-brand-tint" : "border-slate-200"}`}>
            <input type="checkbox" checked={changed} onChange={(event) => setChanged(event.target.checked)} className="mt-1 accent-[#1d9fda]" />
            <span>
              <span className="font-medium text-slate-900">Mailbox password changed in Zoho Mail</span>
              <span className="block text-[12.5px] text-slate-500">Done in the mail admin console, so {action.from?.name ?? "the previous employee"} can no longer read the mailbox.</span>
            </span>
          </label>
          <Problem message={run.problem?.message} />
          <div className="flex justify-end gap-2">
            <Button onClick={onClose} disabled={run.busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void finish()} disabled={!changed || run.busy}>
              Complete transfer
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
