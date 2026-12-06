// Guarantee letters' money (Aryan, 26 Nov): the medicine goes to the patient first; the agency pays
// after the claim, often months later and often less than its letter, and the patient may pay the
// rest. The PAP person follows each one up and marks what came in, with its proof; Finance confirms
// each mark against the bank (only then is it a payment) or refuses it, saying why, and alone lets
// the rest go. One page for both, the CEO and the Admin: every letter by where its money stands,
// the tabs in the order a letter goes through, opening on the work waiting (else All) and keeping
// the tab picked in the address, so coming back from an order shows it again (29 Nov, the
// structure check: it opened on "Waiting for the agency · 1" beside "Claim to send · 3").
// Only the letters' own work (29 Nov, Finance rebuilt, Aryan: "Yes, build it"): claims to send
// (marked sent from the row), sent, paid; no money total of its own (a letter's money is in Money to
// collect like any other way of paying). The Invoices page's look: the tabs with their counts, one
// line, the search, the table at once (a card a letter on a phone), a column only where it says
// something.

import type { GlMark, GlMoneyList, GlMoneyRow, GlStage, PaymentMethod } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Button, CARD, Dialog, Field, INPUT, PageHead, PageState, Problem, peso, Tabs, useAction, useOpenOnPress } from "../ui";
import { HowFields, todayManila, useMoneyAccount } from "./parts";
import { OcrScanBar, useOcrScan } from "../ocr/scan-panel";

type Tab = GlStage | "confirm" | "all";

/** In the order a letter goes through: billed at Management's approval, delivered, its claim sent,
 *  the agency paying (PAP marks the money, Finance confirms it), short or done. */
const TABS: { key: Tab; label: string; hint: string }[] = [
  // Not billed yet (29 Nov, the full check: an order waiting for Management was counted "Still owed"
  // and "on its way"): no invoice, so nothing is owed on it until Management approves it.
  { key: "approve", label: "Not billed yet", hint: "Waiting for Management's approval: no invoice yet, so nothing is owed on it till then." },
  { key: "deliver", label: "Not delivered yet", hint: "The medicine is on its way: the claim goes after the delivery." },
  { key: "claim", label: "Claim to send", hint: "Delivered: the claim goes to the agency (PAP or Finance marks it sent)." },
  { key: "agency", label: "Waiting for the agency", hint: "Claim sent, nothing paid yet. Agencies take weeks, often months." },
  { key: "confirm", label: "To confirm", hint: "Money PAP marked as received: check it in the bank, then confirm it, or say why not." },
  { key: "short", label: "Paid short", hint: "The agency paid less than the bill: the patient pays the rest, or Finance lets it go." },
  { key: "done", label: "Done", hint: "Nothing owed." },
  { key: "all", label: "All", hint: "Every guarantee letter." },
];
/** What waits on someone now, the first with any opening the page: money to confirm, a claim to
 *  send, the rest of a short payment. Nothing waiting: All. */
const WORK: (GlStage | "confirm")[] = ["confirm", "claim", "short"];
const AGENCY: Record<string, string> = { dswd: "DSWD", pcso: "PCSO", ovp: "OVP", op: "OP" };
const dayWords = (day: string | null) =>
  day
    ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : "—";

export function GlMoneyPage() {
  const query = useQuery({ queryKey: ["finance", "gl"], queryFn: () => api<GlMoneyList>("/api/finance/gl") });
  const [params, setParams] = useSearchParams();
  const picked = TABS.find((one) => one.key === params.get("tab"))?.key ?? null;
  const setPicked = (key: Tab) => {
    const next = new URLSearchParams(params);
    next.set("tab", key);
    setParams(next, { replace: true });
  };
  const [typed, setTyped] = useState("");
  const [marking, setMarking] = useState<GlMoneyRow | null>(null);
  const [claiming, setClaiming] = useState<GlMoneyRow | null>(null);
  const [confirming, setConfirming] = useState<{ row: GlMoneyRow; mark: GlMark } | null>(null);
  const [refusing, setRefusing] = useState<GlMark | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the guarantee letters" />;
  const tab: Tab = picked ?? WORK.find((key) => data.counts[key] > 0) ?? "all";
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = data.rows.filter(
    (row) =>
      (tab === "all" ? true : tab === "confirm" ? row.marks.some((mark) => mark.state === "waiting") : row.stage === tab) &&
      words.every((word) =>
        [row.orderCode, row.patient, row.agency ? AGENCY[row.agency] : "", row.letterNo, row.claimRef, row.seller, row.papBy]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
  );
  // A column only where some letter has something in it: no column saying "—" (or "Paid", or "Not
  // billed yet") on every row (29 Nov, the look: each thing once). Its money is Money to collect's,
  // like any other way of paying: no total of its own here.
  const owedKinds = new Set(shown.map((row) => (row.stage === "approve" ? "approve" : row.owed > 0 ? "owed" : "paid")));
  const columns = {
    delivered: shown.some((row) => row.deliveredOn || row.claimSentOn),
    letter: shown.some((row) => row.letterAmount != null),
    agency: shown.some((row) => row.agencyPaid > 0),
    patient: shown.some((row) => row.patientPaid > 0),
    letGo: shown.some((row) => row.letGo > 0),
    owed: owedKinds.has("owed") || owedKinds.size > 1,
  };
  const acts = {
    claim: (row: GlMoneyRow) => (data.can.confirm || data.can.mark) && row.stage === "claim" && row.leadId !== null,
    mark: (row: GlMoneyRow) => data.can.mark && row.stage !== "deliver" && row.stage !== "approve" && row.owed > 0,
  };
  const hint = TABS.find((one) => one.key === tab)?.hint ?? "";
  return (
    <div className="mx-auto max-w-[88rem]">
      <PageHead
        title="Guarantee letters"
        sub="The medicine goes first; the agency's money comes later, often months later and often less than its letter. PAP marks what comes in, Finance confirms it against the bank."
      >
        {/* The letter's road as the Invoices page's tabs: each step with its count. */}
        <Tabs wrap value={tab} onChange={setPicked} tabs={TABS.map((one) => ({ key: one.key, label: one.label, count: one.key === "all" ? data.rows.length : data.counts[one.key] }))} />
      </PageHead>
      <div className={`${CARD} mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
          <input
            type="search"
            aria-label="Search guarantee letters"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Order, patient, agency or letter"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/10 focus:outline-none"
          />
        </div>
        {/* One line: how many, and what the step means. */}
        <p role="status" className="min-w-0 flex-1 text-[13px] text-slate-600 sm:text-right">
          <span className="font-semibold text-slate-900">
            {shown.length} {shown.length === 1 ? "letter" : "letters"}
          </span>
          {words.length > 0 ? ` matching “${typed.trim()}”` : ""} · {hint}
        </p>
      </div>
      {shown.length === 0 ? (
        <div className={`${CARD} px-4 py-6 text-center text-sm text-slate-500`}>{words.length ? "No letter matches." : "Nothing here."}</div>
      ) : (
        <>
          {/* A phone: a card a letter, nothing sideways. */}
          <ul className={`${CARD} divide-y divide-slate-100 lg:hidden`}>
            {shown.map((row) => (
              <LetterCard
                key={row.orderId}
                row={row}
                can={data.can}
                claim={acts.claim(row)}
                mark={acts.mark(row)}
                onClaim={() => setClaiming(row)}
                onMark={() => setMarking(row)}
                onConfirm={(mark) => setConfirming({ row, mark })}
                onRefuse={setRefusing}
              />
            ))}
          </ul>
          <div className={`${CARD} hidden overflow-x-auto lg:block`}>
            <table className="w-full text-[13px]">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2">Order · patient</th>
                  <th className="px-3 py-2">Agency · letter</th>
                  {columns.delivered && <th className="px-3 py-2">Delivered · claim</th>}
                  {columns.letter && <th className="px-3 py-2 text-right">On the letter</th>}
                  {columns.agency && <th className="px-3 py-2 text-right">Agency paid</th>}
                  {columns.patient && <th className="px-3 py-2 text-right">Patient paid</th>}
                  {columns.letGo && <th className="px-3 py-2 text-right">Let go</th>}
                  {columns.owed && <th className="px-3 py-2 text-right">Still owed</th>}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <Row
                    key={row.orderId}
                    row={row}
                    can={data.can}
                    columns={columns}
                    claim={acts.claim(row)}
                    mark={acts.mark(row)}
                    onClaim={() => setClaiming(row)}
                    onMark={() => setMarking(row)}
                    onConfirm={(mark) => setConfirming({ row, mark })}
                    onRefuse={setRefusing}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {marking && <MarkDialog row={marking} onClose={() => setMarking(null)} />}
      {claiming && <ClaimDialog row={claiming} onClose={() => setClaiming(null)} />}
      {confirming && <ConfirmDialog row={confirming.row} mark={confirming.mark} onClose={() => setConfirming(null)} />}
      {refusing && <RefuseDialog mark={refusing} onClose={() => setRefusing(null)} />}
    </div>
  );
}

type Columns = { delivered: boolean; letter: boolean; agency: boolean; patient: boolean; letGo: boolean; owed: boolean };
type RowProps = {
  row: GlMoneyRow;
  can: GlMoneyList["can"];
  /** Its claim may be marked sent here (Finance, or the PAP person on her own case). */
  claim: boolean;
  /** The PAP person may mark money that came in on it. */
  mark: boolean;
  onClaim: () => void;
  onMark: () => void;
  onConfirm: (mark: GlMark) => void;
  onRefuse: (mark: GlMark) => void;
};

/** Where its money stands, in words: still owed, paid, settled (its rest let go: never "Paid", 29
 *  Nov, R5), or not billed yet. */
const owedWords = (row: GlMoneyRow) =>
  row.stage === "approve" ? (
    <span className="font-normal text-slate-500">Not billed yet</span>
  ) : row.owed > 0 ? (
    peso(row.owed)
  ) : row.letGo > 0 ? (
    <span className="text-good">Settled</span>
  ) : (
    <span className="text-good">Paid</span>
  );

/** The day it was delivered, the claim, and how long the agency's money has waited. */
function DeliveredClaim({ row }: { row: GlMoneyRow }) {
  return (
    <>
      <div>{row.deliveredOn ? `Delivered ${dayWords(row.deliveredOn)}` : "Not delivered yet"}</div>
      <div className="text-[11px] text-slate-500">
        {row.claimSentOn ? `Claim sent ${dayWords(row.claimSentOn)}${row.claimRef ? ` · ${row.claimRef}` : ""}` : row.deliveredOn ? "Claim not sent" : ""}
      </div>
      {row.waitingDays !== null && (
        <div className={`text-[11px] font-semibold ${row.waitingDays > 60 ? "text-bad" : "text-amber-700"}`}>
          Waiting {row.waitingDays} {row.waitingDays === 1 ? "day" : "days"}
        </div>
      )}
    </>
  );
}

/** Its buttons: the claim sent, money received (PAP); for Finance on a letter paid short, the way
 *  to its order's Paid step, where the rest is recorded or let go (6 Dec: the row had no button). */
function RowActions({ claim, mark, rest, onClaim, onMark }: Pick<RowProps, "claim" | "mark" | "onClaim" | "onMark"> & { rest?: string | null }) {
  const go = useNavigate();
  if (!claim && !mark && !rest) return null;
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      {rest && (
        <Button small variant="primary" onClick={() => go(rest)}>
          Record the rest
        </Button>
      )}
      {claim && (
        <Button small variant="primary" onClick={onClaim}>
          Claim sent
        </Button>
      )}
      {mark && (
        <Button small onClick={onMark}>
          Money received
        </Button>
      )}
    </span>
  );
}

/** A mark PAP made (waiting for Finance, or refused with why), with Finance's two buttons. */
function MarkLine({ mark, can, onConfirm, onRefuse }: { mark: GlMark; can: GlMoneyList["can"]; onConfirm: (mark: GlMark) => void; onRefuse: (mark: GlMark) => void }) {
  return (
    <>
      <span className="font-semibold">
        {mark.payer === "agency" ? "The agency" : "The patient"} paid {peso(mark.amount)} on {dayWords(mark.paidOn)}
      </span>
      {mark.reference ? ` · ${mark.reference}` : ""}
      {mark.proofId ? (
        <>
          {" · "}
          <a href={`/api/papers/${mark.proofId}`} target="_blank" rel="noreferrer" className="text-brand hover:underline">
            proof
          </a>
        </>
      ) : (
        " · no proof"
      )}
      {mark.note ? ` · ${mark.note}` : ""}
      <span className="text-slate-500"> · marked by {mark.by}</span>
      {mark.state === "waiting" ? (
        <span className="ml-2 font-semibold text-amber-800">Waiting for Finance</span>
      ) : (
        <span className="ml-2 font-semibold text-bad">
          Not confirmed by {mark.decidedBy}: {mark.reason}
        </span>
      )}
      {can.confirm && mark.state === "waiting" && (
        <span className="mt-1.5 flex gap-1 lg:mt-0 lg:ml-2 lg:inline-flex">
          <Button small variant="primary" onClick={() => onConfirm(mark)}>
            Confirm
          </Button>
          <Button small onClick={() => onRefuse(mark)}>
            Not in the bank
          </Button>
        </span>
      )}
    </>
  );
}

/** Who works it: the PAP person and whose sale it is. The order and the letter say which it is: no
 *  case number beside them (29 Nov). */
const whoWorks = (row: GlMoneyRow) => `${row.papBy ? `PAP: ${row.papBy}` : "PAP"}${row.seller ? ` · sale: ${row.seller}` : ""}`;

function Row({ row, can, columns, claim, mark, onClaim, onMark, onConfirm, onRefuse }: RowProps & { columns: Columns }) {
  const marks = [...row.marks.filter((one) => one.state === "waiting"), ...row.marks.filter((one) => one.state === "refused")];
  const span = 3 + Object.values(columns).filter(Boolean).length;
  // The whole row opens its order (28 Nov: a block opens wherever it is pressed); its buttons do their own.
  const open = useOpenOnPress();
  return (
    <>
      <tr onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50/70">
        <td className="px-3 py-2">
          <Link to={`/orders/${row.orderId}`} className="font-semibold text-brand hover:underline">
            {row.orderCode}
          </Link>
          <div className="font-medium text-slate-900">{row.patient}</div>
          <div className="text-[11px] text-slate-500">{whoWorks(row)}</div>
        </td>
        <td className="px-3 py-2">
          <div className="font-medium">{row.agency ? AGENCY[row.agency] : "Agency"}</div>
          <div className="text-[11px] text-slate-500">{row.letterNo ? `Letter ${row.letterNo}` : "No letter number"}</div>
        </td>
        {columns.delivered && (
          <td className="px-3 py-2">
            <DeliveredClaim row={row} />
          </td>
        )}
        {columns.letter && <td className="px-3 py-2 text-right tabular-nums">{row.letterAmount != null ? peso(row.letterAmount) : "—"}</td>}
        {columns.agency && <td className="px-3 py-2 text-right tabular-nums">{row.agencyPaid ? peso(row.agencyPaid) : "—"}</td>}
        {columns.patient && <td className="px-3 py-2 text-right tabular-nums">{row.patientPaid ? peso(row.patientPaid) : "—"}</td>}
        {columns.letGo && <td className="px-3 py-2 text-right tabular-nums">{row.letGo ? peso(row.letGo) : "—"}</td>}
        {columns.owed && <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{owedWords(row)}</td>}
        <td className="px-3 py-2 text-right">
          <RowActions claim={claim} mark={mark} rest={can.confirm && row.stage === "short" && row.owed > 0 && !row.marks.some((one) => one.state === "waiting") ? `/orders/${row.orderId}` : null} onClaim={onClaim} onMark={onMark} />
        </td>
      </tr>
      {marks.map((one) => (
        <tr key={one.id} className="bg-amber-50/60 text-[12px]">
          <td className="px-3 py-1.5" colSpan={span}>
            <MarkLine mark={one} can={can} onConfirm={onConfirm} onRefuse={onRefuse} />
          </td>
        </tr>
      ))}
    </>
  );
}

/** A letter on a phone: its order, patient and letter, where it stands, its money where there is
 *  any, its buttons and PAP's marks. */
function LetterCard({ row, can, claim, mark, onClaim, onMark, onConfirm, onRefuse }: RowProps) {
  const paid = [
    row.agencyPaid > 0 ? `Agency paid ${peso(row.agencyPaid)}` : null,
    row.patientPaid > 0 ? `Patient paid ${peso(row.patientPaid)}` : null,
    row.letGo > 0 ? `Let go ${peso(row.letGo)}` : null,
  ].filter(Boolean);
  const marks = [...row.marks.filter((one) => one.state === "waiting"), ...row.marks.filter((one) => one.state === "refused")];
  const open = useOpenOnPress();
  return (
    <li onClick={open(`/orders/${row.orderId}`)} className="cursor-pointer px-4 py-3 text-[13px] hover:bg-slate-50/60">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/orders/${row.orderId}`} className="font-semibold text-brand hover:underline">
            {row.orderCode}
          </Link>
          <div className="font-medium text-slate-900">{row.patient}</div>
          <div className="text-[11px] text-slate-500">{whoWorks(row)}</div>
        </div>
        <div className="shrink-0 text-right font-semibold tabular-nums text-slate-900">{owedWords(row)}</div>
      </div>
      <div className="mt-1 text-[12px] text-slate-700">
        {row.agency ? AGENCY[row.agency] : "Agency"} · {row.letterNo ? `Letter ${row.letterNo}` : "No letter number"}
        {row.letterAmount != null ? ` · ${peso(row.letterAmount)} on the letter` : ""}
      </div>
      <div className="mt-0.5 text-[12px] text-slate-600">
        <DeliveredClaim row={row} />
      </div>
      {paid.length > 0 && <div className="mt-0.5 text-[12px] text-slate-600">{paid.join(" · ")}</div>}
      {(claim || mark) && (
        <div className="mt-2 flex justify-end">
          <RowActions claim={claim} mark={mark} rest={can.confirm && row.stage === "short" && row.owed > 0 && !row.marks.some((one) => one.state === "waiting") ? `/orders/${row.orderId}` : null} onClaim={onClaim} onMark={onMark} />
        </div>
      )}
      {marks.map((one) => (
        <div key={one.id} className="mt-2 rounded-lg bg-amber-50/80 px-2.5 py-1.5 text-[12px]">
          <MarkLine mark={one} can={can} onConfirm={onConfirm} onRefuse={onRefuse} />
        </div>
      ))}
    </li>
  );
}

/** The claim went to the agency (after the delivery): the day and its reference, as the order's
 *  Paid step marks it. Finance, or the PAP person on her own case. */
function ClaimDialog({ row, onClose }: { row: GlMoneyRow; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [sentOn, setSentOn] = useState(todayManila());
  const [ref, setRef] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/finance/orders/${row.orderId}/gl-claim`, { body: { sentOn, ref: ref.trim() || null } });
    });
    if (!ok) return;
    await Promise.all([queries.invalidateQueries({ queryKey: ["finance"] }), queries.invalidateQueries({ queryKey: ["orders"] })]);
    onClose();
  }
  return (
    <Dialog
      title={`Claim sent · ${row.orderCode}`}
      sub={`${row.patient}: the claim to ${row.agency ? AGENCY[row.agency] : "the agency"}${row.letterNo ? ` on letter ${row.letterNo}` : ""}. It then waits for the agency's money.`}
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Field label="Sent to the agency on" error={action.at("sentOn")}>
            {(field) => <input {...field} type="date" max={todayManila()} className={INPUT} value={sentOn} onChange={(event) => setSentOn(event.target.value)} />}
          </Field>
          <Field label="Claim reference (optional)" error={action.at("ref")}>
            {(field) => <input {...field} className={INPUT} value={ref} onChange={(event) => setRef(event.target.value)} />}
          </Field>
        </div>
        <Problem message={action.general(["sentOn", "ref"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !sentOn}>
            {action.busy ? "Saving…" : "Claim sent"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const centavos = (text: string) => Math.round(Number(text.replace(/,/g, "")) * 100);

/** The PAP person marks money that came in, the agency's or the patient's, with its proof. */
function MarkDialog({ row, onClose }: { row: GlMoneyRow; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const waiting = row.marks.filter((mark) => mark.state === "waiting").reduce((sum, mark) => sum + mark.amount, 0);
  const [payer, setPayer] = useState<"agency" | "patient">(row.agencyPaid > 0 ? "patient" : "agency");
  const [amount, setAmount] = useState(((row.owed - waiting) / 100).toFixed(2));
  const [paidOn, setPaidOn] = useState(todayManila());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const slipScan = useOcrScan("payment_slip", (res, file) => {
    setProof(file);
    if (res.totalCentavos) setAmount((res.totalCentavos / 100).toFixed(2));
    if (res.docDate) setPaidOn(res.docDate);
    if (res.reference ?? res.docNumber) setReference(res.reference ?? res.docNumber ?? "");
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      let proofId: number | null = null;
      if (proof) {
        const form = new FormData();
        form.set("kind", "payment_proof");
        form.set("file", proof);
        proofId = (await api<{ id: number }>(`/api/orders/${row.orderId}/papers`, { method: "POST", body: form })).id;
      }
      await api(`/api/finance/gl/${row.orderId}/mark`, {
        body: { payer, amount: centavos(amount) || 0, paidOn, reference: reference.trim() || null, note: note.trim() || null, proofId },
      });
    });
    if (!ok) return;
    await queries.invalidateQueries({ queryKey: ["finance", "gl"] });
    onClose();
  }
  return (
    <Dialog
      title={`Money received · ${row.orderCode}`}
      sub={`${row.patient}: ${peso(row.owed)} still owed${waiting ? `, ${peso(waiting)} of it waiting for Finance` : ""}. Finance confirms it against the bank.`}
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <OcrScanBar scan={slipScan} title="Smart Scan Check / Transfer Slip" compact />
        <Field label="Who paid" error={action.at("payer")}>
          {(field) => (
            <select {...field} className={INPUT} value={payer} onChange={(event) => setPayer(event.target.value as "agency" | "patient")}>
              <option value="agency">The agency ({row.agency ? AGENCY[row.agency] : "its letter"})</option>
              <option value="patient">The patient (the rest)</option>
            </select>
          )}
        </Field>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Field label="Amount (₱)" error={action.at("amount")}>
            {(field) => <input {...field} inputMode="decimal" className={`${INPUT} tabular-nums`} value={amount} onChange={(event) => setAmount(event.target.value)} />}
          </Field>
          <Field label="Paid on" error={action.at("paidOn")}>
            {(field) => <input {...field} type="date" max={todayManila()} className={INPUT} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />}
          </Field>
        </div>
        <Field label="Check number or bank reference" error={action.at("reference")}>
          {(field) => <input {...field} className={INPUT} value={reference} onChange={(event) => setReference(event.target.value)} />}
        </Field>
        <Field label="Proof (a photo of the check or the deposit slip)" error={action.at("file") ?? action.at("proofId")}>
          {(field) => (
            <input {...field} type="file" accept="image/*,application/pdf" className="text-sm" onChange={(event) => setProof(event.target.files?.[0] ?? null)} />
          )}
        </Field>
        <Field label="Note (optional)" error={action.at("note")}>
          {(field) => <input {...field} className={INPUT} value={note} onChange={(event) => setNote(event.target.value)} />}
        </Field>
        <Problem message={action.general(["payer", "amount", "paidOn", "reference", "file", "proofId", "note"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Sending…" : "Send to Finance"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Finance confirms a mark: it is recorded as the payment, the agency's or the patient's. */
function ConfirmDialog({ row, mark, onClose }: { row: GlMoneyRow; mark: GlMark; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [method, setMethod] = useState<PaymentMethod>(mark.payer === "agency" ? "check" : "cash");
  const [day, setDay] = useState(mark.paidOn);
  const [reference, setReference] = useState(mark.reference ?? "");
  const account = useMoneyAccount(method);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!account.ready()) return;
    const ok = await action.run(async () => {
      await api(`/api/finance/gl/marks/${mark.id}/confirm`, {
        body: { method, moneyAccount: account.value || null, paidOn: day, reference: reference.trim() || null },
      });
    });
    if (!ok) return;
    await queries.invalidateQueries({ queryKey: ["finance"] });
    await queries.invalidateQueries({ queryKey: ["orders"] });
    onClose();
  }
  return (
    <Dialog
      title={`Confirm ${peso(mark.amount)} · ${row.orderCode}`}
      sub={`${mark.payer === "agency" ? "The agency" : "The patient"} paid it, marked by ${mark.by}. Confirm it once it is in the bank: it is recorded as the payment.`}
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <HowFields
          method={method}
          setMethod={setMethod}
          reference={reference}
          setReference={setReference}
          day={day}
          setDay={setDay}
          dayLabel="Paid on"
          at={action.at}
          account={account}
        />
        <Problem message={action.general(["method", "moneyAccount", "paidOn", "reference"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Recording…" : "Confirm and record"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RefuseDialog({ mark, onClose }: { mark: GlMark; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [reason, setReason] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/finance/gl/marks/${mark.id}/refuse`, { body: { reason } });
    });
    if (!ok) return;
    await queries.invalidateQueries({ queryKey: ["finance", "gl"] });
    onClose();
  }
  return (
    <Dialog title={`Not confirmed: ${peso(mark.amount)}`} sub={`${mark.by} reads why, on this page and on the order.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Why (not in the bank yet, a different amount…)" error={action.at("reason")}>
          {(field) => <input {...field} className={INPUT} value={reason} onChange={(event) => setReason(event.target.value)} />}
        </Field>
        <Problem message={action.general(["reason"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !reason.trim()}>
            Send
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
