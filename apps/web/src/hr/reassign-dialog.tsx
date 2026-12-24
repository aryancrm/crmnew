// Reassign designation (PLAN 52, UI guide, 23 Dec 2026), HR's: the employee in a designation is
// separated (the reason, their last day) and a successor takes it from the next day, with its
// territory, customers, open orders and target. Its work email goes to the Administrator to
// transfer (a pending action on the Admin Console's Dashboard). Three steps: outgoing employee,
// successor, review. The API is hr/reassign.ts.
import type { HrPeople, HrPerson, ReassignResult } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { api } from "../api";
import { FIELD } from "../org/dialogs";
import { Button, Dialog, Problem, useAction } from "../ui";

const REASONS = ["Resignation", "End of contract", "Termination", "Retirement"];
const manilaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
const nextDay = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};
const longDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" });

export function ReassignDialog({ person, onClose }: { person: HrPerson; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [step, setStep] = useState(0);
  const [reason, setReason] = useState(REASONS[0] as string);
  const [lastDay, setLastDay] = useState(manilaToday());
  const [successorId, setSuccessorId] = useState<number | null | undefined>(undefined);
  const [done, setDone] = useState<ReassignResult | null>(null);
  const [find, setFind] = useState("");
  const list = useQuery({ queryKey: ["hr", "people", "all"], queryFn: () => api<HrPeople>("/api/hr/people") });
  const seat = person.seat;
  const candidates = (list.data?.rows ?? [])
    .filter((one) => one.personId !== person.personId && one.stage !== "left")
    // Who can take it first (an Employee ID is needed), then those without a designation.
    .sort((a, b) => Number(!a.employeeCode) - Number(!b.employeeCode) || Number(Boolean(a.team)) - Number(Boolean(b.team)) || a.name.localeCompare(b.name));
  const asked = find.trim().toLowerCase();
  const shown = asked ? candidates.filter((one) => `${one.name} ${one.employeeCode ?? ""} ${one.team ?? ""}`.toLowerCase().includes(asked)) : candidates;
  const withoutId = candidates.filter((one) => !one.employeeCode).length;
  const successor = candidates.find((one) => one.personId === successorId) ?? null;
  const steps = ["Outgoing employee", "Successor", "Review"];

  async function confirm() {
    await action.run(async () => {
      setDone(await api<ReassignResult>(`/api/hr/people/${person.personId}/reassign`, { body: { reason, lastDay, successorId: successorId ?? null } }));
      await queries.invalidateQueries({ queryKey: ["hr"] });
    });
  }

  if (done)
    return (
      <Dialog title="Designation reassigned" sub={done.seat} onClose={onClose}>
        <div className="grid gap-4 text-sm">
          <p>
            {person.name} is separated as of {longDay(lastDay)}.{" "}
            {done.successor ? `${done.successor} takes ${done.seat} from ${longDay(nextDay(lastDay))}.` : `${done.seat} is vacant; its work waits with ${seat?.boss ?? "the team lead"}.`}
          </p>
          {done.pendingActionId && (
            <p className="rounded-xl bg-brand-tint px-3.5 py-2.5 text-brand-dark">
              The Administrator has a pending action: transfer the work email to {done.successor}.
            </p>
          )}
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>
    );

  return (
    <Dialog title="Reassign designation" sub={`${steps[step]} · step ${step + 1} of 3`} onClose={onClose} busy={action.busy} wide>
      <div className="grid gap-4">
        <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((name, n) => (
            <span key={name} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-brand" : "bg-slate-200"}`} />
          ))}
        </div>
        <div className="rounded-xl bg-head px-3.5 py-2.5 text-[13px]">
          <b className="font-semibold text-slate-900">{seat?.title ?? "No designation"}</b>
          {seat && (
            <span className="text-slate-500">
              {" "}
              · {[seat.area, seat.team].filter(Boolean).join(" · ")}
              {seat.boss ? ` · reports to ${seat.boss}` : ""}
            </span>
          )}
        </div>

        {step === 0 && (
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            <Field label="Current incumbent">
              <input className={FIELD} value={`${person.name}${person.record.employeeCode ? ` (${person.record.employeeCode})` : ""}`} disabled />
            </Field>
            <Field label="Work email">
              <input className={FIELD} value={person.loginId ?? "None"} disabled />
            </Field>
            <Field label="Reason" required error={action.at("reason")}>
              <select className={FIELD} value={reason} onChange={(event) => setReason(event.target.value)}>
                {REASONS.map((one) => (
                  <option key={one}>{one}</option>
                ))}
              </select>
            </Field>
            <Field label="Last day" required error={action.at("lastDay")} note="Today or earlier. The successor starts the next day.">
              <input type="date" className={FIELD} value={lastDay} max={manilaToday()} onChange={(event) => setLastDay(event.target.value)} />
            </Field>
            <p className="text-[12.5px] text-slate-500 sm:col-span-2">For a transfer or promotion within the company, use Move instead.</p>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-2">
            <input type="search" aria-label="Find an employee" placeholder="Find by name, Employee ID or team" className={FIELD} value={find} onChange={(event) => setFind(event.target.value)} />
            {withoutId > 0 && (
              <p className="text-[12.5px] text-slate-500">
                {withoutId} {withoutId === 1 ? "employee has" : "employees have"} no Employee ID yet: add it on their record first.
              </p>
            )}
          </div>
        )}
        {step === 1 && (
          <div className="grid max-h-[42vh] gap-2 overflow-y-auto pr-1">
            {!list.data && <p className="text-slate-500">Loading employees…</p>}
            {list.data && asked && !shown.length && <p className="text-[13px] text-slate-500">Nobody found.</p>}
            {shown.map((one) => {
              const ok = Boolean(one.employeeCode);
              return (
                <label
                  key={one.personId}
                  className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 ${successorId === one.personId ? "border-brand bg-brand-tint" : "border-slate-200"} ${ok ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-55"}`}
                >
                  <input type="radio" name="successor" disabled={!ok} checked={successorId === one.personId} onChange={() => setSuccessorId(one.personId)} className="mt-1 accent-[#1d9fda]" />
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{one.name}</span>
                    {one.employeeCode && <span className="ml-2 font-mono text-[12px] text-slate-500">{one.employeeCode}</span>}
                    <span className="block text-[12.5px] text-slate-500">
                      {!ok ? "No Employee ID: can't hold a designation" : one.team ? `Now in ${one.team}: moves here, leaving that designation` : one.stage === "joining" ? "New hire · no designation yet" : "No designation yet"}
                    </span>
                  </span>
                </label>
              );
            })}
            <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 ${successorId === null ? "border-brand bg-brand-tint" : "border-slate-200"}`}>
              <input type="radio" name="successor" checked={successorId === null} onChange={() => setSuccessorId(null)} className="mt-1 accent-[#1d9fda]" />
              <span>
                <span className="font-medium text-slate-900">Keep the designation vacant</span>
                <span className="block text-[12.5px] text-slate-500">Its work waits with {seat?.boss ?? "the team lead"}, who may assign coverage. Flagged after 7 days.</span>
              </span>
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-[13px]">
              <thead className="bg-head text-left text-[11.5px] tracking-wide text-[#6c718a] uppercase">
                <tr>
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="px-3 py-2 font-medium">From {longDay(nextDay(lastDay))}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <Row a={`Designation ${seat?.title ?? ""}`} b={successor ? successor.name : `Vacant, with ${seat?.boss ?? "the team lead"}`} />
                <Row a="Territory, customers, open orders, target" b={successor ? successor.name : "Stay with the designation"} />
                <Row a={`Work email ${person.loginId ?? ""}`} b={successor && person.loginId ? `${successor.name}, transferred by the Administrator` : "Stays with the designation"} />
                <Row a={`${person.name}'s sales and records`} b={`Kept under ${person.record.employeeCode ?? "their record"}`} />
                <Row a={person.name} b={`${reason}; last day ${longDay(lastDay)}; signed out for good`} />
              </tbody>
            </table>
          </div>
        )}

        <Problem message={action.general(["reason", "lastDay"])} />
        <div className="flex justify-between gap-2 border-t border-slate-100 pt-4">
          <Button onClick={() => (step ? setStep(step - 1) : onClose())} disabled={action.busy}>
            {step ? "Back" : "Cancel"}
          </Button>
          {step < 2 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)} disabled={step === 1 && successorId === undefined}>
              Continue
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void confirm()} disabled={action.busy}>
              {action.busy ? "Saving…" : "Confirm"}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function Row({ a, b }: { a: string; b: string }) {
  return (
    <tr>
      <td className="px-3 py-2 text-slate-600">{a}</td>
      <td className="px-3 py-2 font-medium text-slate-900">{b}</td>
    </tr>
  );
}

/** One field: label, control, then its note or error. Starts at the top of its row so the field
 *  beside it stays level (UI guide). */
function Field({ label, required, error, note, children }: { label: string; required?: boolean; error?: string; note?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <span className="text-[13px] font-medium text-slate-900">
        {label}
        {required && <span className="text-rose-600"> *</span>}
      </span>
      {children}
      <p className={`min-h-[20px] text-[12.5px] ${error ? "text-rose-700" : "text-slate-500"}`}>{error ?? note ?? ""}</p>
    </div>
  );
}
