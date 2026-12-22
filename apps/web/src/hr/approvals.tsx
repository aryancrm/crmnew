// Approvals (1 Dec 2026, docs/PLAN.md 34): where money moves, HR prepares and the CEO says yes.
// The CEO approves or sends back (with a reason) each salary change and each month's payroll HR
// sent; HR sees where each stands and can take one back before the answer. Everything else about
// people is HR's alone. The API is hr/approvals.ts.

import type { PayApprovals } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Undo2, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, CARD, Dialog, Field, PageHead, PageState, Problem, peso, Status, timeLabel, useAction } from "../ui";

const KEY = ["hr", "approvals"] as const;

const STATUS: Record<PayApprovals["changes"][number]["status"], ["good" | "bad" | "warn" | "plain", string]> = {
  waiting: ["warn", "Waiting for the CEO"],
  approved: ["good", "Approved"],
  sent_back: ["bad", "Sent back"],
  withdrawn: ["plain", "Taken back"],
};

const money = (value: number | null) => (value === null ? "None" : peso(value));
const monthName = (key: string) => {
  const [year = 2000, month = 1] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
};

export function ApprovalsPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => api<PayApprovals>("/api/hr/approvals") });
  const [answering, setAnswering] = useState<{ what: "change" | "release"; id: number; title: string } | null>(null);
  const queries = useQueryClient();
  const action = useAction();
  const data = query.data;
  if (!data) return <PageState query={query} what="the approvals" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["hr"] });
  const approve = (what: "change" | "release", id: number) =>
    action.run(async () => {
      await api(`/api/hr/approvals/${what}/${id}/decide`, { body: { approve: true } });
      await refresh();
      await queries.invalidateQueries({ queryKey: ["payroll"] });
    });
  const takeBack = (what: "change" | "release", id: number) =>
    action.run(async () => {
      await api(`/api/hr/approvals/${what}/${id}/withdraw`, { body: {} });
      await refresh();
    });
  const waiting = data.changes.filter((one) => one.status === "waiting").length + data.releases.filter((one) => one.status === "waiting").length;

  return (
    <div className="flex flex-col gap-5">
      <PageHead
        title="Pay Approvals"
        sub={
          data.can.decide
            ? "Salary changes and payrolls submitted by HR for your approval. No change takes effect until you approve it."
            : "What you sent to the CEO, and the answers. You can take one back until the CEO answers."
        }
      />
      <Problem message={action.problem?.message} />
      {waiting === 0 && (
        <p className={`${CARD} px-5 py-4 text-sm text-slate-600`}>Nothing is waiting for the CEO.</p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-semibold text-slate-900">Payroll</h2>
        {data.releases.length === 0 ? (
          <p className="text-sm text-slate-500">No payroll sent yet.</p>
        ) : (
          <ul className={`${CARD} divide-y divide-slate-100`}>
            {data.releases.map((one) => {
              const [tone, word] = STATUS[one.status];
              const moved = one.nowNet !== null && (one.nowNet !== one.net || one.nowPeople !== one.people);
              return (
                <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/hr/payroll?month=${one.month}`} className="font-semibold text-slate-900 hover:underline">
                        {monthName(one.month)}
                      </Link>
                      <Status tone={tone}>{word}</Status>
                    </div>
                    <div className="text-sm text-slate-600">
                      {one.people} people · {peso(one.net)} net
                      {moved && (
                        <span className="text-amber-700">
                          {" "}
                          · now {one.nowPeople} people · {peso(one.nowNet ?? 0)} (days put right since)
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Sent by {one.askedBy} {timeLabel(one.askedAt)}
                      {one.decidedBy && one.decidedAt ? ` · ${word.toLowerCase()} by ${one.decidedBy} ${timeLabel(one.decidedAt)}` : ""}
                      {one.answer ? ` · "${one.answer}"` : ""}
                    </div>
                  </div>
                  {one.status === "waiting" && (
                    <Actions
                      can={data.can}
                      busy={action.busy}
                      approveLabel="Approve and release"
                      onApprove={() => void approve("release", one.id)}
                      onSendBack={() => setAnswering({ what: "release", id: one.id, title: `Send ${monthName(one.month)} back to HR` })}
                      onTakeBack={() => void takeBack("release", one.id)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-semibold text-slate-900">Salary changes</h2>
        {data.changes.length === 0 ? (
          <p className="text-sm text-slate-500">No salary change sent yet.</p>
        ) : (
          <ul className={`${CARD} divide-y divide-slate-100`}>
            {data.changes.map((one) => {
              const [tone, word] = STATUS[one.status];
              return (
                <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/hr/people/${one.personId}`} className="font-semibold text-slate-900 hover:underline">
                        {one.name}
                      </Link>
                      <span className="text-sm text-slate-500">{[one.position, one.employeeCode].filter(Boolean).join(" · ")}</span>
                      <Status tone={tone}>{word}</Status>
                    </div>
                    <div className="text-sm text-slate-700">
                      {one.changesSalary && (
                        <span>
                          Salary {money(one.salaryFrom)} → <b>{money(one.salaryTo)}</b> a month
                        </span>
                      )}
                      {one.changesSalary && one.changesAllowance && " · "}
                      {one.changesAllowance && (
                        <span>
                          Allowance {money(one.allowanceFrom)} → <b>{money(one.allowanceTo)}</b>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {one.why ? `${one.why} · ` : ""}Sent by {one.askedBy} {timeLabel(one.askedAt)}
                      {one.decidedBy && one.decidedAt ? ` · ${word.toLowerCase()} by ${one.decidedBy} ${timeLabel(one.decidedAt)}` : ""}
                      {one.answer ? ` · "${one.answer}"` : ""}
                    </div>
                  </div>
                  {one.status === "waiting" && (
                    <Actions
                      can={data.can}
                      busy={action.busy}
                      approveLabel="Approve"
                      onApprove={() => void approve("change", one.id)}
                      onSendBack={() => setAnswering({ what: "change", id: one.id, title: `Send ${one.name}'s salary change back to HR` })}
                      onTakeBack={() => void takeBack("change", one.id)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {answering && <SendBack {...answering} onClose={() => setAnswering(null)} onDone={refresh} />}
    </div>
  );
}

function Actions({
  can,
  busy,
  approveLabel,
  onApprove,
  onSendBack,
  onTakeBack,
}: {
  can: PayApprovals["can"];
  busy: boolean;
  approveLabel: string;
  onApprove: () => void;
  onSendBack: () => void;
  onTakeBack: () => void;
}) {
  return (
    <div className="flex shrink-0 flex-wrap gap-2">
      {can.decide && (
        <>
          <Button small onClick={onSendBack} disabled={busy}>
            <X size={14} aria-hidden="true" /> Send back
          </Button>
          <Button small variant="primary" onClick={onApprove} disabled={busy}>
            <Check size={14} aria-hidden="true" /> {approveLabel}
          </Button>
        </>
      )}
      {can.withdraw && (
        <Button small onClick={onTakeBack} disabled={busy}>
          <Undo2 size={14} aria-hidden="true" /> Take back
        </Button>
      )}
    </div>
  );
}

function SendBack({
  what,
  id,
  title,
  onClose,
  onDone,
}: {
  what: "change" | "release";
  id: number;
  title: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [answer, setAnswer] = useState("");
  const action = useAction();
  return (
    <Dialog title={title} sub="HR is told why; nothing changes." onClose={onClose} busy={action.busy}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await action.run(async () => {
            await api(`/api/hr/approvals/${what}/${id}/decide`, { body: { approve: false, answer } });
            await onDone();
          });
          if (ok) onClose();
        }}
      >
        <Field label="Why *" error={action.at("answer")}>
          {(props) => <textarea {...props} autoFocus rows={3} value={answer} onChange={(event) => setAnswer(event.target.value)} className="field" />}
        </Field>
        <Problem message={action.general(["answer"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !answer.trim()}>
            Send back
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
