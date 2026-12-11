// Marketing activities: one request's page. What was asked, the approval line and its history, and
// the next move for whoever is looking: the approver decides (the Head may approve another amount),
// Finance returns or releases it with a journal, the requester liquidates, Finance posts the
// liquidation.

import { LEVELS, type MaDetail, REQUEST_TYPES, STEP_KINDS } from "@2mg/api/marketing";
import type { LedgerChoices } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleDashed, CircleSlash, Clock, Mail, Paperclip, Plus, Trash2, Undo2, X } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { Button, Dialog, dayLabel, Facts, Field, PageHead, PageState, Panel, peso, Problem, timeLabel, useAction } from "../ui";
import { centavosOf, EVENT_WORDS, FILE_WORDS, MaStatusPill, pesosText } from "./parts";

export function MarketingDetail() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ["marketing", Number(id)], queryFn: () => api<MaDetail>(`/api/marketing/${id}`) });
  const data = query.data;
  if (!data) return <PageState query={query} what="the marketing activity" />;
  return <Page data={data} />;
}

function Page({ data }: { data: MaDetail }) {
  const queryClient = useQueryClient();
  const { busy, run, problem } = useAction();
  const [open, setOpen] = useState<null | "financeReturn" | "release" | "liquidate" | "liqReturn" | "liqPost" | "withdraw">(null);
  const done = async () => {
    setOpen(null);
    await queryClient.invalidateQueries({ queryKey: ["marketing"] });
  };
  const post = (path: string, body?: unknown) =>
    run(async () => {
      await api(`/api/marketing/${data.id}/${path}`, { method: "POST", body: body ?? {} });
      await done();
    });
  const approved = data.fundApproved ?? data.fundRequested;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead
        title={
          <>
            {data.code} <span className="font-normal text-slate-500">·</span> {data.title}
          </>
        }
        tags={<MaStatusPill status={data.status} />}
        sub={`${data.requester.name} (${LEVELS[data.level]}) · ${data.department.name}${data.round > 1 ? ` · round ${data.round}` : ""}`}
        actions={
          <>
            <Link to="/marketing" className="font-semibold text-slate-700 hover:bg-slate-100">
              All requests
            </Link>
            {data.can.resend && (
              <Button onClick={() => void post("resend")} disabled={busy}>
                <Mail size={15} aria-hidden="true" /> Send the link again
              </Button>
            )}
            {data.can.withdraw && (
              <Button variant="danger" onClick={() => setOpen("withdraw")}>
                Withdraw
              </Button>
            )}
            {data.can.resubmit && (
              <Link to={`/marketing/${data.id}/resubmit`} className="inline-flex items-center bg-brand font-semibold text-white hover:bg-brand-dark">
                Revise and resubmit
              </Link>
            )}
          </>
        }
      />
      {problem && !open && (
        <div className="mb-3">
          <Problem message={problem.message} />
        </div>
      )}

      {data.can.decide && <DecidePanel data={data} path={`/api/marketing/${data.id}/decide`} onDone={done} />}
      {(data.can.release || data.can.financeReturn) && (
        <NextStep
          tone="info"
          text={`Approved for ${peso(approved)}. Release it with its journal, or return it to the requester.`}
          actions={
            <>
              {data.can.financeReturn && (
                <Button onClick={() => setOpen("financeReturn")}>
                  <Undo2 size={15} aria-hidden="true" /> Return
                </Button>
              )}
              {data.can.release && (
                <Button variant="primary" onClick={() => setOpen("release")}>
                  Release {peso(approved)}
                </Button>
              )}
            </>
          }
        />
      )}
      {data.can.liquidate && (
        <NextStep
          tone="brand"
          text={
            data.liquidation?.status === "returned"
              ? `Finance returned the liquidation: ${data.liquidation.returnedNote ?? ""}`
              : `Released ${peso(data.released?.amount ?? approved)}. After the activity, file the liquidation with the receipts.`
          }
          actions={
            <Button variant="primary" onClick={() => setOpen("liquidate")}>
              File the liquidation
            </Button>
          }
        />
      )}
      {data.can.liquidationDecide && data.liquidation && (
        <NextStep
          tone="info"
          text={`Liquidation ${data.liqCode}: ${peso(data.liquidation.spent)} spent of ${peso(data.released?.amount ?? approved)}.`}
          actions={
            <>
              <Button onClick={() => setOpen("liqReturn")}>
                <Undo2 size={15} aria-hidden="true" /> Return
              </Button>
              <Button variant="primary" onClick={() => setOpen("liqPost")}>
                Post the liquidation
              </Button>
            </>
          }
        />
      )}
      {data.can.addReceipt && <AddReceipt data={data} onDone={done} />}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <RequestBody data={data} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Steps data={data} />
          <Files data={data} />
          <History data={data} />
        </div>
      </div>

      {open === "withdraw" && (
        <Dialog small title={`Withdraw ${data.code}?`} onClose={() => setOpen(null)} busy={busy}>
          <p className="mb-4 text-slate-600">It stops here: nobody can approve it after this.</p>
          <Problem message={problem?.message} />
          <div className="mt-3 flex justify-end gap-2">
            <Button onClick={() => setOpen(null)}>Keep it</Button>
            <Button variant="primary" className="bg-rose-700 hover:bg-rose-800" disabled={busy} onClick={() => void post("withdraw")}>
              Withdraw
            </Button>
          </div>
        </Dialog>
      )}
      {(open === "financeReturn" || open === "liqReturn") && (
        <NoteDialog
          title={open === "financeReturn" ? `Return ${data.code}` : `Return the liquidation ${data.liqCode}`}
          label="What to fix"
          busy={busy}
          problem={problem?.message}
          onClose={() => setOpen(null)}
          onSend={(note) => void post(open === "financeReturn" ? "finance-return" : "liquidation/return", { note })}
        />
      )}
      {(open === "release" || open === "liqPost") && (
        <JournalDialog
          title={open === "release" ? `Release ${data.code}` : `Post the liquidation ${data.liqCode}`}
          sub={
            open === "release"
              ? `The debits must add up to ${peso(approved)}. Reference ${data.code}.`
              : `Reference ${data.liqCode}: ${peso(data.liquidation?.spent ?? 0)} spent of ${peso(data.released?.amount ?? approved)}.`
          }
          amount={open === "release" ? approved : (data.liquidation?.spent ?? 0)}
          pic={data.requester.name}
          busy={busy}
          problem={problem?.message}
          onClose={() => setOpen(null)}
          onSend={(journal) => void post(open === "release" ? "release" : "liquidation/post", journal)}
        />
      )}
      {open === "liquidate" && <LiquidateDialog data={data} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  );
}

const TONES = {
  info: "border-sky-200 bg-sky-50 text-sky-950",
  brand: "border-brand/30 bg-brand/5 text-slate-900",
  warn: "border-amber-200 bg-amber-50 text-amber-950",
};

function NextStep({ tone, text, actions }: { tone: keyof typeof TONES; text: string; actions: React.ReactNode }) {
  return (
    <div className={`mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${TONES[tone]}`}>
      <p className="text-sm font-medium">{text}</p>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

/** The approver's three choices; the Head (or the last step without one) may approve another amount.
 *  Shared by the request's page and the emailed link's page. */
export function DecidePanel({
  data,
  path,
  otherAmount = data.can.otherAmount,
  onDone,
}: {
  data: MaDetail;
  path: string;
  otherAmount?: boolean;
  onDone: () => Promise<void> | void;
}) {
  const { busy, run, problem, at } = useAction();
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [asked, setAsked] = useState<null | "approve" | "return" | "reject">(null);
  const send = (decision: "approve" | "return" | "reject") =>
    run(async () => {
      const typed = amount.trim() ? centavosOf(amount) : null;
      await api(path, { method: "POST", body: { decision, note: note || null, amount: decision === "approve" && typed !== data.fundRequested ? typed : null } });
      setAsked(null);
      await onDone();
    });
  const step = data.steps.find((one) => one.round === data.round && one.status === "pending");
  return (
    <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-amber-950">Yours to approve{step ? `: ${step.label}` : ""}</h2>
        <span className="text-sm text-amber-900">
          Asked: <span className="font-semibold tabular-nums">{peso(data.fundRequested)}</span>
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Field label={otherAmount ? "Note (needed to return, reject or change the amount)" : "Note (needed to return or reject)"} error={at("note")}>
          {(props) => <textarea {...props} className="field min-h-16 bg-white" value={note} onChange={(event) => setNote(event.target.value)} />}
        </Field>
        {otherAmount && (
          <Field label="Approve another amount (₱, optional)" error={at("amount")}>
            {(props) => (
              <input
                {...props}
                className="field bg-white text-right tabular-nums"
                inputMode="decimal"
                placeholder={pesosText(data.fundRequested)}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            )}
          </Field>
        )}
      </div>
      {problem && !problem.field && (
        <div className="mt-2">
          <Problem message={problem.message} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {asked && asked !== "approve" ? (
          <>
            <span className="self-center text-sm text-amber-950">{asked === "reject" ? "Reject it for good?" : "Send it back to the requester?"}</span>
            <Button onClick={() => setAsked(null)}>No</Button>
            <Button variant="primary" className={asked === "reject" ? "bg-rose-700 hover:bg-rose-800" : ""} disabled={busy} onClick={() => void send(asked)}>
              Yes, {asked}
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" onClick={() => setAsked("reject")} disabled={busy}>
              <CircleSlash size={15} aria-hidden="true" /> Reject
            </Button>
            <Button onClick={() => setAsked("return")} disabled={busy}>
              <Undo2 size={15} aria-hidden="true" /> Return for revision
            </Button>
            <Button variant="primary" onClick={() => void send("approve")} disabled={busy}>
              <Check size={15} aria-hidden="true" />{" "}
              {amount.trim() && centavosOf(amount) !== data.fundRequested && !Number.isNaN(centavosOf(amount)) ? `Approve ${peso(centavosOf(amount))}` : "Approve"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** What was asked: read by the requester, the approvers (here and on the emailed link) and Finance. */
export function RequestBody({ data }: { data: MaDetail }) {
  return (
    <>
      <Facts
        rows={[
          ["Fund requested", peso(data.fundRequested)],
          ["Fund approved", data.fundApproved !== null && data.fundApproved !== data.fundRequested ? peso(data.fundApproved) : null],
          ["For", REQUEST_TYPES[data.requestType]],
          ["Dates", data.startDate === data.endDate ? dayLabel(data.startDate) : `${dayLabel(data.startDate)} – ${dayLabel(data.endDate)}`],
          ["Needed by", data.dateNeeded ? dayLabel(data.dateNeeded) : null],
          ["Attendees", String(data.attendees)],
          ["Released", data.released ? `${peso(data.released.amount)} on ${dayLabel(data.released.at.slice(0, 10))}` : null],
        ]}
      />
      {data.fundReason && <p className="-mt-2 px-1 text-sm text-slate-600">Another amount: {data.fundReason}</p>}
      <Panel title="The activity">
        <dl className="grid gap-x-6 gap-y-3 px-4 py-4 text-sm sm:grid-cols-2">
          <Item label="Type">{data.types.join(", ")}</Item>
          <Item label="Area">{data.area}</Item>
          <Item label="Target client">{data.targetClient}</Item>
          <Item label="Target location">{data.targetLocation}</Item>
          <Item label="Purpose" wide>
            {data.purpose}
          </Item>
          <Item label="Description" wide>
            {data.description}
          </Item>
          <Item label="Personnel included" wide>
            {data.personnelIncluded}
          </Item>
          {(data.bank.accountName || data.bank.accountNumber) && (
            <Item label="Bank" wide>
              {[data.bank.accountName, data.bank.accountNumber, data.bank.bankName].filter(Boolean).join(" · ")}
            </Item>
          )}
        </dl>
      </Panel>
      <Panel title="Clients and their sales targets" count={data.clients.length}>
        {data.clients.length === 0 ? (
          <p className="px-4 py-4 text-sm text-slate-500">No client tagged.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs font-semibold text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2">Client</th>
                <th scope="col" className="px-4 py-2">Commitment by</th>
                <th scope="col" className="px-4 py-2 text-right">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.clients.map((one) => (
                <tr key={one.customerId}>
                  <td className="px-4 py-2 font-medium text-slate-900">{one.name}</td>
                  <td className="px-4 py-2 text-slate-600">{dayLabel(one.commitmentDate)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{peso(one.target)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 font-semibold">
              <tr>
                <td className="px-4 py-2" colSpan={2}>
                  Expected return (fund × 10)
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{peso(data.romi.expectedReturn)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </Panel>
      {data.products.length > 0 && (
        <Panel title="Products expected to sell" count={data.products.length}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2">Product</th>
                  <th scope="col" className="px-4 py-2 text-right">Price</th>
                  <th scope="col" className="px-4 py-2 text-right">Discount</th>
                  <th scope="col" className="px-4 py-2 text-right">Qty</th>
                  {data.can.seeCost && <th scope="col" className="px-4 py-2 text-right">Unit cost</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.products.map((one, index) => (
                  <tr key={`${one.name}-${index}`}>
                    <td className="px-4 py-2 text-slate-900">{one.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{peso(one.price)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{one.discountPct}%</td>
                    <td className="px-4 py-2 text-right tabular-nums">{one.qty}</td>
                    {data.can.seeCost && <td className="px-4 py-2 text-right tabular-nums">{one.unitCost === null ? "—" : peso(one.unitCost)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="grid grid-cols-2 gap-3 border-t border-slate-100 px-4 py-3 text-sm sm:grid-cols-4">
            <Item label="Goods expected back">{`${data.returnsPct}%`}</Item>
            <Item label="Expected net sales">{peso(data.romi.revenue)}</Item>
            <Item label="Sales ÷ fund">{data.romi.roas === null ? "—" : `${data.romi.roas}×`}</Item>
            {data.can.seeCost && <Item label="ROMI">{data.romi.romiPct === null ? `— (${data.romi.missing.join(", ") || "no cost"})` : `${data.romi.romiPct}%`}</Item>}
            {data.can.seeCost && data.romi.grossProfit !== null && <Item label="Gross profit">{peso(data.romi.grossProfit)}</Item>}
            {data.can.seeCost && data.romi.netContribution !== null && <Item label="Net contribution">{peso(data.romi.netContribution)}</Item>}
          </dl>
          {data.roiRemarks && <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-700">{data.roiRemarks}</p>}
        </Panel>
      )}
      {data.liquidation && (
        <Panel title={`Liquidation ${data.liqCode}`}>
          <dl className="grid grid-cols-2 gap-3 px-4 py-4 text-sm sm:grid-cols-3">
            <Item label="Status">{data.liquidation.status === "posted" ? "Posted" : data.liquidation.status === "returned" ? "Returned" : "With Finance"}</Item>
            <Item label="Spent">{peso(data.liquidation.spent)}</Item>
            <Item label="Filed">{dayLabel(data.liquidation.submittedAt.slice(0, 10))}</Item>
            <Item label="Remarks" wide>
              {data.liquidation.remarks}
            </Item>
            <Item label="Returned for" wide>
              {data.liquidation.returnedNote}
            </Item>
          </dl>
        </Panel>
      )}
    </>
  );
}

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">{children}</dd>
    </div>
  );
}

const STEP_LOOK = {
  approved: { icon: Check, className: "bg-emerald-100 text-emerald-700" },
  pending: { icon: Clock, className: "bg-amber-100 text-amber-700" },
  waiting: { icon: CircleDashed, className: "bg-slate-100 text-slate-400" },
  returned: { icon: Undo2, className: "bg-violet-100 text-violet-700" },
  rejected: { icon: X, className: "bg-rose-100 text-rose-700" },
  skipped: { icon: CircleDashed, className: "bg-slate-100 text-slate-400" },
  cancelled: { icon: CircleSlash, className: "bg-slate-100 text-slate-400" },
} as const;

function Steps({ data }: { data: MaDetail }) {
  const steps = data.steps.filter((one) => one.round === data.round);
  return (
    <Panel title="Approval line">
      <ol className="flex flex-col gap-3 px-4 py-4">
        {steps.map((one) => {
          const look = STEP_LOOK[one.status];
          const Icon = look.icon;
          return (
            <li key={one.id} className="flex gap-3">
              <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${look.className}`}>
                <Icon size={13} strokeWidth={2.5} aria-hidden="true" />
              </span>
              <div className="min-w-0 text-sm">
                <div className="font-semibold text-slate-900">{one.label}</div>
                <div className="text-xs text-slate-500">
                  {one.person ?? STEP_KINDS[one.kind]}
                  {one.status === "skipped" && one.skipReason ? ` · skipped: ${one.skipReason}` : ""}
                  {one.status === "pending" ? " · waiting" : ""}
                  {one.decidedAt ? ` · ${one.status} ${dayLabel(one.decidedAt.slice(0, 10))}${one.via === "email" ? " by email link" : ""}` : ""}
                </div>
                {one.note && <div className="mt-1 text-[13px] text-slate-700">“{one.note}”</div>}
              </div>
            </li>
          );
        })}
        <li className="flex gap-3">
          <span
            className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${data.released ? STEP_LOOK.approved.className : data.status === "for_finance" ? STEP_LOOK.pending.className : STEP_LOOK.waiting.className}`}
          >
            {data.released ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <CircleDashed size={13} aria-hidden="true" />}
          </span>
          <div className="text-sm">
            <div className="font-semibold text-slate-900">Finance releases</div>
            {data.released && <div className="text-xs text-slate-500">{`${peso(data.released.amount)} · ${data.released.journal ?? ""}`}</div>}
          </div>
        </li>
      </ol>
    </Panel>
  );
}

function Files({ data }: { data: MaDetail }) {
  return (
    <Panel title="Files" count={data.files.length}>
      {data.files.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500">No file.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.files.map((one) => (
            <li key={one.id}>
              <a
                href={`/api/marketing/${data.id}/files/${one.id}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"
              >
                <Paperclip size={14} aria-hidden="true" className="shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-slate-900">{one.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{FILE_WORDS[one.kind]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function History({ data }: { data: MaDetail }) {
  return (
    <Panel title="History">
      <ol className="flex flex-col gap-2.5 px-4 py-4">
        {[...data.events].reverse().map((one) => (
          <li key={one.id} className="text-sm">
            <div className="text-slate-900">
              <span className="font-semibold">{EVENT_WORDS[one.action] ?? one.action}</span>
              {one.by ? ` · ${one.by}` : ""}
              {one.via === "email" ? " (email link)" : ""}
            </div>
            <div className="text-xs text-slate-500">{timeLabel(one.at)}</div>
            {one.note && <div className="mt-0.5 text-[13px] text-slate-700">{one.note}</div>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function NoteDialog({
  title,
  label,
  busy,
  problem,
  onClose,
  onSend,
}: {
  title: string;
  label: string;
  busy: boolean;
  problem?: string;
  onClose: () => void;
  onSend: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      <Field label={label}>{(props) => <textarea {...props} className="field min-h-24" value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
      <div className="mt-3">
        <Problem message={problem} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || !note.trim()} onClick={() => onSend(note.trim())}>
          Return it
        </Button>
      </div>
    </Dialog>
  );
}

type JournalLine = { key: number; account: string; description: string; debit: string; credit: string };

/** Finance's journal for the release (or the liquidation): the date, company, department, the person
 *  in charge, and the lines; the debits and the credits must match. */
function JournalDialog({
  title,
  sub,
  amount,
  pic,
  busy,
  problem,
  onClose,
  onSend,
}: {
  title: string;
  sub: string;
  amount: number;
  pic: string;
  busy: boolean;
  problem?: string;
  onClose: () => void;
  onSend: (journal: unknown) => void;
}) {
  const choices = useQuery({
    queryKey: ["books", "ledger-choices"],
    queryFn: () => api<LedgerChoices>("/api/books-ledger-choices"),
    staleTime: 60_000,
  });
  const [date, setDate] = useState(() => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10));
  const [company, setCompany] = useState("");
  const [department, setDepartment] = useState("Finance");
  const [person, setPerson] = useState(pic);
  const [lines, setLines] = useState<JournalLine[]>([
    { key: 1, account: "", description: "", debit: pesosText(amount), credit: "" },
    { key: 2, account: "", description: "", debit: "", credit: pesosText(amount) },
  ]);
  const debits = lines.reduce((sum, one) => sum + (centavosOf(one.debit) || 0), 0);
  const credits = lines.reduce((sum, one) => sum + (centavosOf(one.credit) || 0), 0);
  const change = (key: number, patch: Partial<JournalLine>) => setLines((now) => now.map((one) => (one.key === key ? { ...one, ...patch } : one)));
  const options = choices.data?.options ?? {};
  return (
    <Dialog wide title={title} sub={sub} onClose={onClose} busy={busy}>
      <datalist id="ma-accounts">
        {(choices.data?.accounts ?? []).map((one) => (
          <option key={one.id} value={one.name} />
        ))}
      </datalist>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Date">{(props) => <input {...props} type="date" className="field" value={date} onChange={(event) => setDate(event.target.value)} />}</Field>
        <Field label="Company">
          {(props) => (
            <select {...props} className="field" value={company} onChange={(event) => setCompany(event.target.value)}>
              <option value="">Choose…</option>
              {(options.Company ?? []).map((one) => (
                <option key={one}>{one}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Department">
          {(props) => (
            <select {...props} className="field" value={department} onChange={(event) => setDepartment(event.target.value)}>
              <option value="">Choose…</option>
              {(options.Department ?? []).map((one) => (
                <option key={one}>{one}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Person in charge">{(props) => <input {...props} className="field" value={person} onChange={(event) => setPerson(event.target.value)} />}</Field>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {lines.map((one) => (
          <div key={one.key} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_7rem_7rem_2.5rem]">
            <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
              <span className="text-xs font-semibold text-slate-600">Account</span>
              <input className="field" list="ma-accounts" value={one.account} onChange={(event) => change(one.key, { account: event.target.value })} />
            </label>
            <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
              <span className="text-xs font-semibold text-slate-600">Description</span>
              <input className="field" value={one.description} onChange={(event) => change(one.key, { description: event.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Debit</span>
              <input className="field text-right tabular-nums" inputMode="decimal" value={one.debit} onChange={(event) => change(one.key, { debit: event.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600">Credit</span>
              <input className="field text-right tabular-nums" inputMode="decimal" value={one.credit} onChange={(event) => change(one.key, { credit: event.target.value })} />
            </label>
            <button
              type="button"
              aria-label="Remove the line"
              disabled={lines.length <= 2}
              className="grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30"
              onClick={() => setLines((now) => now.filter((line) => line.key !== one.key))}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            small
            onClick={() => setLines((now) => [...now, { key: Math.max(...now.map((line) => line.key)) + 1, account: "", description: "", debit: "", credit: "" }])}
          >
            <Plus size={15} aria-hidden="true" /> Add a line
          </Button>
          <span className={`text-sm tabular-nums ${debits !== credits ? "font-semibold text-bad" : "text-slate-600"}`}>
            Debits {peso(debits)} · Credits {peso(credits)}
          </span>
        </div>
      </div>
      <div className="mt-3">
        <Problem message={problem} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={busy || debits !== credits || !company}
          onClick={() =>
            onSend({
              date,
              company,
              department,
              pic: person || null,
              lines: lines.map((one) => ({ account: one.account, description: one.description || null, debit: centavosOf(one.debit) || 0, credit: centavosOf(one.credit) || 0 })),
            })
          }
        >
          {busy ? "Posting…" : "Post the journal"}
        </Button>
      </div>
    </Dialog>
  );
}

function LiquidateDialog({ data, onClose, onDone }: { data: MaDetail; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, run, problem } = useAction();
  const [spent, setSpent] = useState(data.liquidation ? pesosText(data.liquidation.spent) : "");
  const [remarks, setRemarks] = useState(data.liquidation?.remarks ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const released = data.released?.amount ?? data.fundApproved ?? data.fundRequested;
  const typed = centavosOf(spent);
  return (
    <Dialog title={`Liquidation ${data.liqCode}`} sub={`Released ${peso(released)}. Attach every receipt.`} onClose={onClose} busy={busy}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount spent (₱)">
          {(props) => <input {...props} className="field text-right tabular-nums" inputMode="decimal" value={spent} onChange={(event) => setSpent(event.target.value)} />}
        </Field>
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-slate-600">{!Number.isNaN(typed) && typed > released ? "Over the release by" : "To return"}</div>
          <div className="flex h-10 items-center font-semibold tabular-nums">{Number.isNaN(typed) ? "—" : peso(Math.abs(released - typed))}</div>
        </div>
      </div>
      <div className="mt-3">
        <Field label="Remarks (optional)">{(props) => <textarea {...props} className="field min-h-16" value={remarks} onChange={(event) => setRemarks(event.target.value)} />}</Field>
      </div>
      <label className="mt-3 inline-flex w-fit cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-brand hover:text-brand">
        <Paperclip size={15} aria-hidden="true" /> Add receipts
        <input
          type="file"
          className="sr-only"
          multiple
          accept="image/*,application/pdf"
          onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            setFiles((now) => [...now, ...picked]);
            event.target.value = "";
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-sm text-slate-700">
          {files.map((one, index) => (
            <li key={`${one.name}-${index}`} className="flex items-center gap-2">
              <Paperclip size={13} aria-hidden="true" className="text-slate-400" />
              <span className="min-w-0 flex-1 truncate">{one.name}</span>
              <button type="button" className="text-xs font-semibold text-rose-700 hover:underline" onClick={() => setFiles((now) => now.filter((_, at) => at !== index))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Problem message={problem?.message} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={busy || Number.isNaN(typed) || files.length === 0}
          onClick={() =>
            void run(async () => {
              const form = new FormData();
              form.append("data", JSON.stringify({ spent: typed, remarks: remarks || null }));
              for (const one of files) form.append("liquidation", one);
              await api(`/api/marketing/${data.id}/liquidation`, { body: form });
              await onDone();
            })
          }
        >
          {busy ? "Sending…" : "Send to Finance"}
        </Button>
      </div>
    </Dialog>
  );
}

function AddReceipt({ data, onDone }: { data: MaDetail; onDone: () => Promise<void> }) {
  const { busy, run, problem } = useAction();
  return (
    <NextStep
      tone="warn"
      text={problem?.message ?? `Released to the organiser's bank. Add the official receipt to close ${data.code}.`}
      actions={
        <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark ${busy ? "opacity-50" : ""}`}>
          <Paperclip size={15} aria-hidden="true" /> {busy ? "Sending…" : "Add the receipt"}
          <input
            type="file"
            className="sr-only"
            accept="image/*,application/pdf"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void run(async () => {
                const form = new FormData();
                form.append("receipt", file);
                await api(`/api/marketing/${data.id}/files`, { body: form });
                await onDone();
              });
            }}
          />
        </label>
      }
    />
  );
}
