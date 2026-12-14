// What Finance's screens share: an invoice's state as a pill, typing an amount in pesos, and
// the dialogs that move money: confirm an advance payment, record a payment, give money back,
// take a mistaken payment off.

import type {
  CustomerCredit,
  InvoiceDetail,
  MoneyAccounts,
  InvoiceState,
  OrderDetail,
  OrderPaper,
  PaymentMethod,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, FileText } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { PAPER_ACCEPT, uploadPaper } from "../photo";
import { sayNext } from "../toast";
import { Button, Dialog, Field, INPUT, Problem, peso, Status, useAction } from "../ui";
import { Notice } from "../notice";
import { agencyShort, letterWay } from "@2mg/api/divisions";
import { noProofWords } from "./no-proof";
import { rememberConfirm } from "./undo";
import { OcrScanBar, useOcrScan } from "../ocr/scan-panel";

export const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "bank", label: "Bank transfer" },
  { key: "cash", label: "Cash" },
  { key: "check", label: "Check" },
  { key: "ewallet", label: "GCash / Maya" },
  { key: "other", label: "Other" },
];

/** Today in Manila, as YYYY-MM-DD. */
export const todayManila = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());

export function InvoiceStatus({ state }: { state: InvoiceState }) {
  return <Status tone={state.tone === "plain" ? "plain" : state.tone}>{state.word}</Status>;
}

/** An invoice's state beside its own "Balance due" figure: what is left is that figure, so a part
 *  payment reads "Part paid" there, not the same amount twice ("Part paid · ₱X left" elsewhere; 29 Nov). */
export const besideBalance = (state: InvoiceState): InvoiceState => ({
  ...state,
  word: (state.word ?? "").replace(/^Part paid · ₱[\d,.]+ left/, "Part paid"),
});

/** Centavos as the pesos typed in a box: 150000 → "1500.00". */
export const asTyped = (centavos: number) => (centavos / 100).toFixed(2);
/** What was typed, in centavos; NaN when it isn't an amount. */
export const centavos = (typed: string) => {
  const clean = typed.replace(/[₱,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : Number.NaN;
};

/** Runs one of Finance's writes and re-reads the order and money screens. */
export function useMoney() {
  const queries = useQueryClient();
  const action = useAction();
  async function run(path: string, body: unknown) {
    const done = await action.run(async () => {
      await api(path, { body });
    });
    await Promise.all([
      queries.invalidateQueries({ queryKey: ["orders"] }),
      queries.invalidateQueries({ queryKey: ["finance"] }),
    ]);
    return done;
  }
  return { ...action, send: run };
}

export function AmountField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <Field label={label} error={error}>
      {(field) => (
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-400">
            ₱
          </span>
          <input
            {...field}
            inputMode="decimal"
            className={`${INPUT} pl-7 tabular-nums`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      )}
    </Field>
  );
}

/** The bank, cash or e-wallet account the money went through (the books' Banking accounts): picked
 *  on every payment and refund, remembered per way of paying on this computer. */
export function useMoneyAccount(method: PaymentMethod) {
  const key = `crm:money-account:${method}`;
  const read = () => {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  };
  const [value, setValue] = useState(read);
  const [missing, setMissing] = useState(false);
  // The books' bank, cash and e-wallet accounts (the form's list reads the same answer).
  const accounts = useQuery({
    queryKey: ["finance", "money-accounts"],
    queryFn: () => api<MoneyAccounts>("/api/finance/money-accounts"),
    staleTime: 10 * 60_000,
  });
  // Books with no bank or cash account yet (a new database): there is nothing to pick, so the
  // money is recorded without one instead of the form stopping for ever.
  const none = accounts.data?.accounts.length === 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new way of paying brings its own last account
  useEffect(() => setValue(read()), [key]);
  return {
    value: none ? "" : value,
    missing,
    none,
    set(next: string) {
      setValue(next);
      setMissing(false);
      try {
        if (next) localStorage.setItem(key, next);
      } catch {}
    },
    /** True when one is picked; else the form says so. */
    ready() {
      if (none) return true;
      setMissing(!value);
      return Boolean(value);
    },
  };
}

export function HowFields({
  method,
  setMethod,
  reference,
  setReference,
  day,
  setDay,
  dayLabel,
  at,
  account,
  accountLabel = "Into account",
}: {
  method: PaymentMethod;
  setMethod: (value: PaymentMethod) => void;
  reference: string;
  setReference: (value: string) => void;
  day: string;
  setDay: (value: string) => void;
  dayLabel: string;
  at: (field: string) => string | undefined;
  account: ReturnType<typeof useMoneyAccount>;
  accountLabel?: string;
}) {
  const accounts = useQuery({
    queryKey: ["finance", "money-accounts"],
    queryFn: () => api<MoneyAccounts>("/api/finance/money-accounts"),
    staleTime: 10 * 60_000,
  });
  const list = accounts.data?.accounts ?? [];
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Field label="How" error={at("method")}>
          {(field) => (
            <select
              {...field}
              className={INPUT}
              value={method}
              onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            >
              {METHODS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={dayLabel} error={at("paidOn") ?? at("refundedOn")}>
          {(field) => (
            <input
              {...field}
              type="date"
              max={todayManila()}
              className={INPUT}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field
        label={accountLabel}
        error={account.missing ? "Pick the account the money went through." : at("moneyAccount")}
      >
        {(field) => (
          <select
            {...field}
            className={INPUT}
            value={account.value}
            onChange={(event) => account.set(event.target.value)}
          >
            <option value="">Pick the bank, cash or e-wallet account…</option>
            {account.value && !list.some((one) => one.name === account.value) && (
              <option value={account.value}>{account.value}</option>
            )}
            {(["bank", "cash", "payment_clearing", "credit_card"] as const).map((type) => {
              const here = list.filter((one) => one.type === type);
              return here.length ? (
                <optgroup key={type} label={{ bank: "Banks and e-wallets", cash: "Cash", payment_clearing: "Clearing", credit_card: "Cards" }[type]}>
                  {here.map((one) => (
                    <option key={one.name} value={one.name}>
                      {one.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        )}
      </Field>
      {account.none && (
        <p className="-mt-2 text-xs text-slate-500">
          Books has no bank, cash or e-wallet account yet (Books → Chart of accounts): it is recorded
          without one.
        </p>
      )}
      {/^advances to /i.test(account.value) && (
        <p className="-mt-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
          <b>Cross-company collection:</b> Money entered the sister company&apos;s account and is tracked under <b>{account.value}</b> until settled.
        </p>
      )}
      <Field
        label={method === "check" ? "Check number and bank" : "Reference (bank or GCash reference)"}
        error={at("reference")}
      >
        {(field) => (
          <input
            {...field}
            className={INPUT}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        )}
      </Field>
    </>
  );
}

function ProofThumb({ paper }: { paper: OrderPaper }) {
  return (
    <a
      href={`/api/papers/${paper.id}`}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2.5 rounded-xl border border-line-soft bg-hover px-2.5 py-2 hover:border-emerald-300"
    >
      {paper.mime.startsWith("image/") ? (
        <img
          src={`/api/papers/${paper.id}`}
          alt={paper.name}
          className="size-12 rounded-lg object-cover"
          loading="lazy"
        />
      ) : (
        <span className="grid size-12 place-items-center rounded-lg bg-white text-slate-500">
          <FileText size={20} aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold">{paper.name}</span>
        <span className="text-xs text-ink-2">Added by {paper.by} · open it</span>
      </span>
    </a>
  );
}

/** An advance order: look at the slip, say what came in, tick, confirm. The order then gets its
 *  invoice and goes to Dispatch. */
export function ConfirmPaymentDialog({
  orderId,
  code,
  customer,
  total,
  onClose,
}: {
  orderId: number;
  code: string;
  customer: string;
  total: number;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["orders", "one", orderId],
    queryFn: () => api<OrderDetail>(`/api/orders/${orderId}`),
  });
  const money = useMoney();
  const [amount, setAmount] = useState(asTyped(total));
  const [method, setMethod] = useState<PaymentMethod>("bank");
  const account = useMoneyAccount(method);
  const [reference, setReference] = useState("");
  const [day, setDay] = useState(todayManila());
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const proofs = (detail.data?.papers ?? []).filter((paper) => paper.kind === "payment_proof");
  // What the invoice (made when Management approved) still lacks: points, or money received
  // before (an order brought back after a cancel), are on it already.
  const bill = detail.data?.money.invoice;
  const due = bill && bill.status !== "cancelled" ? Math.max(0, bill.total - bill.paid) : total;
  const paidBefore = bill && bill.status !== "cancelled" ? bill.paid : 0;
  const [typedByHand, setTypedByHand] = useState(false);
  useEffect(() => {
    if (!typedByHand) setAmount(asTyped(due));
  }, [due, typedByHand]);
  const typed = centavos(amount);
  const short = Number.isFinite(typed) && typed > 0 && typed < due ? due - typed : 0;
  // As Record payment (29 Nov, R5): more than still owed is said while typing and nothing is saved.
  const said = paymentSays(due, typed, false);
  // The amount the last press was made with: a message from it goes once the amount is changed.
  const [triedWith, setTriedWith] = useState<string | null>(null);
  const fresh = triedWith === null || triedWith === amount;
  const path = `/api/finance/orders/${orderId}/confirm-payment`;
  const slipScan = useOcrScan("payment_slip", (res) => {
    if (res.totalCentavos) {
      setTypedByHand(true);
      setAmount(asTyped(res.totalCentavos));
    }
    if (res.paymentMethod) setMethod(res.paymentMethod);
    if (res.moneyAccountGuess) account.set(res.moneyAccountGuess);
    if (res.reference) setReference(res.reference);
    if (res.docDate) setDay(res.docDate);
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (said.kind === "over") return;
    if (typed > 0 && !account.ready()) return;
    if (slipScan.file && proofs.length === 0) {
      await uploadPaper(orderId, "payment_proof", slipScan.file).catch(() => {});
    }
    setTriedWith(amount);
    // A part is no confirmed payment: the message says what came in and what is still to come.
    sayNext(path, short > 0 ? `${peso(typed)} received · ${peso(short)} still to come` : null);
    const done = await money.send(path, {
      amount: typed,
      method,
      moneyAccount: account.value || null,
      reference,
      paidOn: day,
      checked,
      note,
    });
    sayNext(path, null);
    if (done) {
      // Only a whole payment sends it on (and offers Undo); a part stays with Finance.
      if (short === 0) rememberConfirm(orderId, code);
      onClose();
    }
  }
  const order = detail.data?.order;
  const why = order ? noProofWords(order.noProofReason, order.noProofNote) : null;

  return (
    <Dialog title={`Confirm payment · ${code}`} onClose={onClose} busy={money.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line-soft bg-hover px-4 py-3">
          <div className="min-w-0">
            <div className="truncate font-semibold">{customer}</div>
            <div className="text-xs text-ink-2">
              Pays in advance
              {paidBefore > 0 ? ` · ${peso(paidBefore)} on the invoice already` : ""}
            </div>
          </div>
          <div className="text-lg font-bold tabular-nums">{peso(due)}</div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-medium text-slate-600">Proof of payment</div>
          {detail.isPending ? (
            <div className="text-[13px] text-ink-2">Reading the papers…</div>
          ) : proofs.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {proofs.map((paper) => (
                <ProofThumb key={paper.id} paper={paper} />
              ))}
            </div>
          ) : (
            <div className="flex gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-700">
              <span
                className="mt-1.5 size-2 shrink-0 rounded-full bg-amber-400"
                aria-hidden="true"
              />
              <span>
                {why ? (
                  <>
                    <b>No slip.</b> {order?.medrep ?? "The MedRep"} says: {why}
                  </>
                ) : (
                  <>
                    <b>No slip on the order.</b> Type the bank reference you checked, or hold it
                    until {order?.medrep ?? "the seller"} adds the proof.
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        <AmountField
          label="Amount received"
          value={amount}
          onChange={(value) => {
            setTypedByHand(true);
            setAmount(value);
          }}
          error={fresh ? money.at("amount") : undefined}
        />
        <OcrScanBar scan={slipScan} title="Smart Scan Transfer Slip (or Ctrl+V)" compact />
        {/* More than still owed: said with how much more, and nothing is saved (the server refuses
            it too), as in Record payment. */}
        {said.kind === "over" && (
          <div role="alert" className="-mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-800">
            {said.words}
          </div>
        )}
        {due === 0 && said.kind !== "over" && (
          <div className="-mt-2 text-[13px] text-good">
            Paid already: confirm with ₱0.00 and it goes to Dispatch.
          </div>
        )}
        {short > 0 && (
          <div className="-mt-2 text-[13px] text-amber-800">
            {peso(short)} less than the order. It is paid first, so this part is put on the invoice
            and the order stays here: it goes to Dispatch once the whole amount is in.
          </div>
        )}
        <HowFields
          method={method}
          setMethod={setMethod}
          reference={reference}
          setReference={setReference}
          day={day}
          setDay={setDay}
          dayLabel="Paid on"
          at={money.at}
          account={account}
        />
        <Field label="Note (optional)" error={money.at("note")}>
          {(field) => (
            <input
              {...field}
              className={INPUT}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-soft px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-emerald-700"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span className="text-[13px]">
            I have checked the proof, and this money is in our account.
          </span>
        </label>
        {fresh && money.at("checked") && (
          <div className="-mt-2 text-[13px] text-bad">{money.at("checked")}</div>
        )}
        <Problem
          message={fresh ? money.general(["amount", "method", "reference", "paidOn", "note", "moneyAccount", "checked"]) : null}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={money.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={money.busy || !checked || said.kind === "over"}>
            {money.busy ? "Confirming…" : short > 0 ? "Record this part" : "Confirm payment"}
          </Button>
        </div>
        <div className="-mt-1 text-right text-xs text-ink-2">
          {short > 0
            ? `The money goes on ${bill?.code ?? "its invoice"}; the order waits here for the other ${peso(short)}.`
            : `The money goes on ${bill?.code ?? "its invoice"} and the order goes to Dispatch.`}
        </div>
      </form>
    </Dialog>
  );
}

/** Pesos with their centavos always, as the order's timeline writes them: "₱2,000.00". */
const pesoCents = (centavos: number) =>
  `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * What a payment typed in Record payment does to what is still owed (29 Nov, Aryan: "I wrote a
 * smaller amount than the invoice, and the software asked me nothing, it just took it. This is the
 * main thing of the whole business"): the whole of it; a part, which is said plainly and asks what
 * happens to the rest before anything is saved (it stays owed; a guarantee letter's may be let go,
 * the agency having paid less); or more than still owed, which is refused. A letter with nothing
 * received now may still have its rest let go (the agency's money recorded before).
 */
export function paymentSays(
  owed: number,
  settles: number,
  letter: boolean,
):
  | { kind: "none" | "whole"; asks: false }
  | { kind: "part"; asks: true; left: number; words: string; choices: ("owed" | "let_go")[] }
  | { kind: "over"; asks: false; more: number; words: string } {
  if (!Number.isFinite(settles) || settles < 0) return { kind: "none", asks: false };
  if (settles > owed)
    return { kind: "over", asks: false, more: settles - owed, words: `${pesoCents(settles - owed)} more than still owed: check the amount.` };
  if (settles === owed) return { kind: "whole", asks: false };
  if (settles === 0 && !letter) return { kind: "none", asks: false };
  return {
    kind: "part",
    asks: true,
    left: owed - settles,
    words:
      settles > 0
        ? `${pesoCents(settles)} of ${pesoCents(owed)} still owed: a part payment.`
        : `Nothing received now: ${pesoCents(owed)} still owed.`,
    // Any order's rest stays owed; only a guarantee letter's may be let go (no write-off otherwise).
    choices: settles > 0 ? (letter ? ["owed", "let_go"] : ["owed"]) : ["let_go"],
  };
}

/** Money received against an invoice, with an optional slip. */
export function RecordPaymentDialog({
  invoiceId,
  code,
  balance,
  orderId,
  proofs,
  onClose,
}: {
  invoiceId: number;
  code: string;
  balance: number;
  orderId: number;
  proofs: OrderPaper[];
  onClose: () => void;
}) {
  const money = useMoney();
  const queries = useQueryClient();
  const [amount, setAmount] = useState(asTyped(balance));
  const [method, setMethod] = useState<PaymentMethod>("bank");
  const account = useMoneyAccount(method);
  const [reference, setReference] = useState("");
  const [day, setDay] = useState(todayManila());
  const [note, setNote] = useState("");
  const [proofId, setProofId] = useState("");
  const [added, setAdded] = useState<{ id: number; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProblem, setUploadProblem] = useState<string | null>(null);
  // Tax the customer withheld (EWT) with its BIR Form 2307: it settles the invoice too.
  const [withheld, setWithheld] = useState("");
  const [form2307, setForm2307] = useState("");
  const [taxAtc, setTaxAtc] = useState("");
  // 1% hospital / government retention security deposit (Retention Receivable).
  const [retention, setRetention] = useState("");
  const [retentionRef, setRetentionRef] = useState("");
  // Bank fee deducted from deposit + shared slip batch ID for multi-invoice transfers.
  const [bankCharges, setBankCharges] = useState("");
  const [paymentGroupId, setPaymentGroupId] = useState("");
  // What the customer deducted (a chain's near-expiry return kept, a listing fee…), why, and their memo.
  const [deducted, setDeducted] = useState("");
  const [deductionKind, setDeductionKind] = useState("");
  const [deductionRef, setDeductionRef] = useState("");
  // A guarantee letter's order (Aryan, 22 Nov): the agency often pays less than its letter; the
  // patient pays the rest, or it is let go. Finance says who paid each part.
  const about = useQuery({
    queryKey: ["orders", "kind", orderId],
    queryFn: () =>
      api<{
        order: Pick<OrderDetail["order"], "code" | "type" | "customerKind" | "paymentTerms" | "paymentDays" | "source" | "glClaim">;
        money: Pick<OrderDetail["money"], "payments">;
      }>(`/api/orders/${orderId}`),
  });
  const invDetail = useQuery({
    queryKey: ["finance", "invoice-tax-base", invoiceId],
    queryFn: () => api<InvoiceDetail>(`/api/invoices/${invoiceId}`),
  });
  const inv = invDetail.data?.invoice;
  const customerCredit = useQuery({
    queryKey: ["finance", "credit", inv?.customerId],
    enabled: Boolean(inv?.customerId),
    queryFn: () => api<CustomerCredit>(`/api/customers/${inv!.customerId}/credit`),
  });
  const availableCredit = customerCredit.data?.total ?? 0;
  const deliveryNet = inv ? inv.deliveryFee - Math.round((inv.deliveryFee * 12) / 112) : 0;
  const goodsNetBase = inv ? Math.max(0, inv.total - inv.vat - deliveryNet) : Math.round(balance / 1.12);
  const serviceNetBase = inv ? Math.max(0, inv.total - inv.vat) : Math.round(balance / 1.12);
  const grossInv = inv?.total ?? balance;

  const gl = about.data?.order.type === "gl";
  // A patient pays in money (29 Nov, the full check: a patient's cash offered BIR 2307 codes,
  // retention and deductions): those are a business's, so not shown; a letter's shortfall may
  // still be let go. The server refuses them for a patient too.
  const patient = about.data?.order.customerKind === "patient";
  // How it pays, in the words every screen uses: a guarantee letter is one way among the others (29 Nov).
  const theOrder = about.data?.order;
  const way = !theOrder
    ? null
    : gl
      ? letterWay(agencyShort(theOrder.glClaim?.agency ?? theOrder.source))
      : theOrder.paymentTerms === "cod"
        ? "Cash on delivery"
        : theOrder.paymentTerms === "advance"
          ? "Paid in advance"
          : `${theOrder.paymentDays ?? 30} days`;
  const [payer, setPayer] = useState<"agency" | "patient">("agency");
  // Once the agency has paid, what is left is the patient's (6 Dec: the rest of a letter paid short
  // opened on "The agency" again). Set once, when the order is read; Finance can still change it.
  const agencyPaid = Boolean(
    about.data?.money.payments.some((one) => one.active && one.method !== "deduction" && one.payer === "agency"),
  );
  const payerSet = useRef(false);
  useEffect(() => {
    if (!about.data || payerSet.current) return;
    payerSet.current = true;
    if (agencyPaid) setPayer("patient");
    // Cash on delivery comes in as cash (13 Dec: the form opened on "Bank transfer" for an order
    // Dispatch had just marked "cash collected"). Set once; Finance can still change it.
    if (about.data.order.type !== "gl" && about.data.order.paymentTerms === "cod") setMethod("cash");
  }, [about.data, agencyPaid]);
  const typed = amount.trim() ? centavos(amount) : 0;
  const withheldTyped = withheld.trim() ? centavos(withheld) : 0;
  const retentionTyped = retention.trim() ? centavos(retention) : 0;
  const deductedTyped = deducted.trim() ? centavos(deducted) : 0;
  const bankChargesTyped = bankCharges.trim() ? centavos(bankCharges) : 0;
  // What this settles of what is still owed (the money, and tax withheld, retention or a deduction
  // when typed), and what it leaves (29 Nov, Aryan: a smaller amount was taken without a word).
  const settles = [typed, withheldTyped, retentionTyped, deductedTyped].every(Number.isFinite)
    ? typed + withheldTyped + retentionTyped + deductedTyped
    : Number.NaN;
  const said = paymentSays(balance, settles, gl);
  // The rest's choice, made for these very figures (typing another amount asks again).
  const [rest, setRest] = useState<{ choice: "owed" | "let_go"; for: number } | null>(null);
  const restChosen = rest && rest.for === settles ? rest.choice : null;
  const slipScan = useOcrScan("payment_slip", async (res, pickedFile) => {
    if (res.ewtCentavos && res.atcCode) {
      setTaxAtc(res.atcCode);
      setWithheld(asTyped(res.ewtCentavos));
      if (res.reference) setForm2307(res.reference);
      applyQuickSettlement(res.ewtCentavos, Number.isFinite(retentionTyped) ? retentionTyped : 0);
    } else if (res.totalCentavos) {
      setAmount(asTyped(res.totalCentavos));
    }
    if (res.paymentMethod) setMethod(res.paymentMethod);
    if (res.moneyAccountGuess) account.set(res.moneyAccountGuess);
    if (res.reference && !res.ewtCentavos) setReference(res.reference);
    if (res.docDate) setDay(res.docDate);
    if (!added) {
      try {
        const upId = await uploadPaper(orderId, "payment_proof", pickedFile);
        setAdded({ id: upId, name: pickedFile.name });
        setProofId(String(upId));
      } catch {}
    }
  });

  function applyQuickSettlement(nextWithheld: number, nextRetention: number) {
    const ded = Number.isFinite(deductedTyped) ? deductedTyped : 0;
    const cashLeft = Math.max(0, balance - nextWithheld - nextRetention - ded);
    setAmount(asTyped(cashLeft));
  }

  function pickAtc(codeKey: string, bp: number, baseCents: number) {
    if (taxAtc === codeKey) {
      setTaxAtc("");
      setWithheld("");
      applyQuickSettlement(0, Number.isFinite(retentionTyped) ? retentionTyped : 0);
      return;
    }
    const computed = Math.floor((baseCents * bp + 5_000) / 10_000);
    setTaxAtc(codeKey);
    setWithheld(asTyped(computed));
    applyQuickSettlement(computed, Number.isFinite(retentionTyped) ? retentionTyped : 0);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // More than still owed, or a part payment not answered yet: nothing is saved.
    if (said.kind === "over" || (said.asks && !restChosen)) return;
    // Nothing in cash (a shortfall let go, tax withheld only) went through no account.
    if (typed > 0 && !account.ready()) return;
    const done = await money.send(`/api/invoices/${invoiceId}/payments`, {
      amount: typed,
      payer: gl ? payer : null,
      rest: said.asks ? restChosen : null,
      method,
      moneyAccount: account.value,
      reference,
      paidOn: day,
      note,
      proofId: proofId ? Number(proofId) : null,
      withheld: Number.isFinite(withheldTyped) && withheldTyped > 0 ? withheldTyped : null,
      form2307: form2307.trim() || null,
      taxAtc: taxAtc || null,
      retention: Number.isFinite(retentionTyped) && retentionTyped > 0 ? retentionTyped : null,
      retentionRef: retentionRef.trim() || null,
      bankCharges: Number.isFinite(bankChargesTyped) && bankChargesTyped > 0 ? bankChargesTyped : null,
      paymentGroupId: paymentGroupId.trim() || null,
      deducted: Number.isFinite(deductedTyped) && deductedTyped > 0 ? deductedTyped : null,
      deductionKind: deductionKind || null,
      deductionRef: deductionRef.trim() || null,
    });
    if (done) onClose();
  }

  // The order's own number, the one every list shows (29 Nov, Aryan: "order and invoice numbers both
  // create trouble"); the invoice's until the order is read.
  const title = `Record payment · ${about.data?.order.code ?? code}`;
  return (
    <Dialog title={title} onClose={onClose} busy={money.busy || uploading}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between rounded-xl border border-line-soft bg-hover px-4 py-3 text-[13px]">
          <span>
            Still owed{way && <span className="text-ink-2"> · {way}</span>}
          </span>
          <span className="text-lg font-bold tabular-nums">{peso(balance)}</span>
        </div>
        {gl && (
          <div className="flex flex-col gap-2 text-[13px]">
            <label className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Who paid this</span>
              <select className={INPUT} style={{ width: "auto" }} value={payer} onChange={(event) => setPayer(event.target.value as "agency" | "patient")}>
                <option value="agency">The agency</option>
                <option value="patient">The patient</option>
              </select>
            </label>
          </div>
        )}
        <AmountField
          label="Amount received"
          value={amount}
          onChange={setAmount}
          error={money.at("amount")}
        />
        <OcrScanBar scan={slipScan} title="Smart Scan Slip or Form 2307 (Ctrl+V)" compact />
        {availableCredit > 0 && (
          <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand-tint/50 px-3.5 py-2 text-[12.5px] text-slate-800">
            <span>
              <b>Customer credit available:</b> {peso(availableCredit)} unused on file.
            </span>
            <Link
              to={`/invoices/${invoiceId}`}
              onClick={onClose}
              className="font-semibold text-brand-dark hover:underline"
            >
              Open invoice to apply credit →
            </Link>
          </div>
        )}
        {/* More than still owed: said with how much more, and nothing is saved (the server refuses
            it too). */}
        {said.kind === "over" && (
          <div role="alert" className="-mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-800">
            {said.words}
          </div>
        )}
        {/* Less than still owed: a part payment, said plainly, and what happens to the rest is
            answered before saving (29 Nov). */}
        {said.kind === "part" && (
          <fieldset className="-mt-1 rounded-xl border border-amber-300 bg-amber-50/80 px-3.5 py-3 text-[13px] text-amber-950">
            <legend className="sr-only">What happens to the rest</legend>
            <p className="font-semibold">
              {said.words}{" "}
              {restChosen === "let_go"
                ? `${pesoCents(said.left)} let go by the company: the invoice is settled.`
                : said.left < balance
                  ? `${pesoCents(said.left)} stays owed.`
                  : ""}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {said.choices.map((choice) => (
                <label key={choice} className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-white/70 px-2.5 py-2 ring-1 ring-amber-200">
                  <input
                    type="radio"
                    name="rest"
                    className="mt-0.5 size-4 accent-emerald-700"
                    checked={restChosen === choice}
                    onChange={() => setRest({ choice, for: settles })}
                  />
                  <span>
                    <b>{choice === "owed" ? "The rest stays owed" : "The agency paid less: let the rest go"}</b>
                    <span className="block text-[12px] text-amber-900/80">
                      {choice === "owed"
                        ? `${gl ? "The patient or the agency" : "The customer"} still owes ${pesoCents(said.left)}; it stays on Money to collect.`
                        : `${pesoCents(said.left)} let go by the company (Guarantee letter shortfall let go); nothing more is collected.`}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {!restChosen && <p className="mt-2 text-[12px] font-semibold text-amber-900">Pick what happens to the rest to record it.</p>}
            {money.at("rest") && <p className="mt-2 text-[12px] font-semibold text-rose-700">{money.at("rest")}</p>}
          </fieldset>
        )}
        {!patient && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Applicable BIR Tax Code (ATC — Form 2307)</span>
            <span>Goods base (net of VAT &amp; delivery): {peso(goodsNetBase)}</span>
          </div>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {[
              { code: "WC158", label: "WC158 · 1% Goods", bp: 100, base: goodsNetBase },
              { code: "WC160", label: "WC160 · 2% Services", bp: 200, base: serviceNetBase },
              { code: "WC640", label: "WC640 · 1% Gov't Goods", bp: 100, base: goodsNetBase },
              { code: "WV010", label: "WV010 · 5% Gov't VAT (2550Q)", bp: 500, base: goodsNetBase },
            ].map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => pickAtc(opt.code, opt.bp, opt.base)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  taxAtc === opt.code
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-emerald-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tax withheld, 2307 (optional)" error={money.at("withheld")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  inputMode="decimal"
                  placeholder="₱0.00"
                  value={withheld}
                  onChange={(event) => setWithheld(event.target.value)}
                />
              )}
            </Field>
            <Field label="Form 2307 number" error={money.at("form2307")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  disabled={!withheld.trim()}
                  value={form2307}
                  onChange={(event) => setForm2307(event.target.value)}
                />
              )}
            </Field>
          </div>
        </div>
        )}
        {!patient && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Contract retention held (optional — Retention Receivable)" error={money.at("retention")}>
            {(field) => (
              <div className="flex gap-2">
                <input
                  {...field}
                  className={`${INPUT} flex-1`}
                  inputMode="decimal"
                  placeholder="₱0.00"
                  value={retention}
                  onChange={(event) => setRetention(event.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    const onePct = Math.round(grossInv * 0.01);
                    setRetention(asTyped(onePct));
                    applyQuickSettlement(Number.isFinite(withheldTyped) ? withheldTyped : 0, onePct);
                  }}
                  className="shrink-0 rounded-[10px] border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  1% Gross
                </button>
              </div>
            )}
          </Field>
          <Field label="Retention memo / voucher #" error={money.at("retentionRef")}>
            {(field) => (
              <input
                {...field}
                className={INPUT}
                disabled={!retention.trim()}
                value={retentionRef}
                onChange={(event) => setRetentionRef(event.target.value)}
              />
            )}
          </Field>
        </div>
        )}
        {/* What a business deducted (a chain's near-expiry goods kept, a listing fee…). A guarantee
            letter's shortfall is let go by the choice above, never typed here (29 Nov). */}
        {!patient && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Deducted by them (optional)" error={money.at("deducted")}>
            {(field) => (
              <input
                {...field}
                className={INPUT}
                inputMode="decimal"
                placeholder="₱0.00"
                value={deducted}
                onChange={(event) => setDeducted(event.target.value)}
              />
            )}
          </Field>
          <Field label="Why" error={money.at("deductionKind")}>
            {(field) => (
              <select {...field} className={INPUT} disabled={!deducted.trim()} value={deductionKind} onChange={(event) => setDeductionKind(event.target.value)}>
                <option value="">Pick…</option>
                <option value="penalty">Penalty (late delivery, etc.)</option>
                <option value="near_expiry">Near-expiry goods kept</option>
                <option value="listing_fee">Listing fee</option>
                <option value="promo">Promo / rebate</option>
                <option value="other">Other</option>
              </select>
            )}
          </Field>
          <Field label="Their debit memo #" error={money.at("deductionRef")}>
            {(field) => (
              <input {...field} className={INPUT} disabled={!deducted.trim()} value={deductionRef} onChange={(event) => setDeductionRef(event.target.value)} />
            )}
          </Field>
        </div>
        )}
        {(withheldTyped > 0 || retentionTyped > 0 || deductedTyped > 0) &&
          Number.isFinite(withheldTyped) &&
          Number.isFinite(retentionTyped) &&
          Number.isFinite(deductedTyped) &&
          Number.isFinite(typed) && (
            <div className="-mt-2 text-[13px] text-ink-2">
              Settles {peso(typed + withheldTyped + retentionTyped + deductedTyped)} of the {peso(balance)} owed (money
              {withheldTyped > 0 ? ", Form 2307 tax withheld" : ""}
              {retentionTyped > 0 ? ", 1% retention receivable" : ""}
              {deductedTyped > 0 ? ", customer deduction/penalty" : ""}).
            </div>
          )}
        <HowFields
          method={method}
          setMethod={setMethod}
          reference={reference}
          setReference={setReference}
          day={day}
          setDay={setDay}
          dayLabel="Paid on"
          at={money.at}
          account={account}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {(method === "bank" || method === "ewallet") && (
            <Field label="Bank fee deducted from deposit (optional)" error={money.at("bankCharges")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  inputMode="decimal"
                  placeholder="₱0.00 (net hits bank)"
                  value={bankCharges}
                  onChange={(event) => setBankCharges(event.target.value)}
                />
              )}
            </Field>
          )}
          {/* A bulk transfer for many invoices is a business's way of paying, not a patient's. */}
          {!patient && (
            <Field label="Shared slip / batch ID (bulk transfer, optional)" error={money.at("paymentGroupId")}>
              {(field) => (
                <input
                  {...field}
                  className={INPUT}
                  placeholder="e.g. BDO-BATCH-1127"
                  value={paymentGroupId}
                  onChange={(event) => setPaymentGroupId(event.target.value)}
                />
              )}
            </Field>
          )}
        </div>
        <Field label="Slip (optional)" error={money.at("proofId")}>
          {(field) => (
            <div className="flex flex-wrap items-center gap-2">
              <select
                {...field}
                className={`${INPUT} min-w-0 flex-1`}
                value={proofId}
                onChange={(event) => setProofId(event.target.value)}
              >
                <option value="">No slip</option>
                {[
                  ...proofs,
                  ...(added && !proofs.some((paper) => paper.id === added.id)
                    ? [{ id: added.id, name: added.name }]
                    : []),
                ].map((paper) => (
                  <option key={paper.id} value={paper.id}>
                    {paper.name}
                  </option>
                ))}
              </select>
              <label
                className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line bg-white px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 ${uploading ? "pointer-events-none opacity-50" : ""}`}
              >
                <Camera size={15} aria-hidden="true" /> {uploading ? "Adding…" : "Add photo"}
                <input
                  type="file"
                  accept={PAPER_ACCEPT}
                  className="sr-only"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    setUploading(true);
                    setUploadProblem(null);
                    try {
                      const id = await uploadPaper(orderId, "payment_proof", file);
                      setAdded({ id, name: file.name });
                      setProofId(String(id));
                      await queries.invalidateQueries({ queryKey: ["finance"] });
                    } catch (error) {
                      setUploadProblem(
                        error instanceof Error
                          ? error.message
                          : "That photo didn't upload. Try again.",
                      );
                    } finally {
                      setUploading(false);
                    }
                  }}
                />
              </label>
            </div>
          )}
        </Field>
        {uploadProblem && <Problem message={uploadProblem} />}
        <Field label="Note (optional)" error={money.at("note")}>
          {(field) => (
            <input
              {...field}
              className={INPUT}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <Problem
          message={money.general([
            "amount",
            "method",
            "reference",
            "paidOn",
            "note",
            "moneyAccount",
            "proofId",
            "withheld",
            "form2307",
            "taxAtc",
            "retention",
            "retentionRef",
            "bankCharges",
            "paymentGroupId",
            "deducted",
            "deductionKind",
            "deductionRef",
            "rest",
          ])}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={money.busy}>
            Close
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={money.busy || uploading || said.kind === "over" || (said.asks && !restChosen)}
          >
            {money.busy
              ? "Saving…"
              : said.kind === "part"
                ? restChosen === "let_go"
                  ? typed > 0
                    ? "Record and let the rest go"
                    : "Let the rest go"
                  : "Record part payment"
                : "Record payment"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Money given back for a cancelled order. */
export function RefundDialog({
  invoiceId,
  code,
  owed,
  onClose,
}: {
  invoiceId: number;
  code: string;
  owed: number;
  onClose: () => void;
}) {
  const money = useMoney();
  const [amount, setAmount] = useState(asTyped(owed));
  const [method, setMethod] = useState<PaymentMethod>("bank");
  // Finance gives it back, or keeps it as the customer's credit for their next invoice (as Zoho's
  // open credit notes did).
  const [keep, setKeep] = useState(false);
  const account = useMoneyAccount(method);
  const [reference, setReference] = useState("");
  const [day, setDay] = useState(todayManila());
  const [note, setNote] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!keep && !account.ready()) return;
    if (
      await money.send(`/api/invoices/${invoiceId}/refunds`, {
        amount: centavos(amount),
        method: keep ? "credit" : method,
        moneyAccount: keep ? null : account.value,
        reference: keep ? null : reference,
        refundedOn: day,
        note,
      })
    )
      onClose();
  }
  const choice = (value: boolean, label: string) => (
    <label
      className={`flex flex-1 cursor-pointer items-center justify-center rounded-[10px] border px-3 py-2 text-center text-sm font-semibold ${keep === value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-line text-slate-600 hover:bg-hover"}`}
    >
      <input
        type="radio"
        name="keep"
        className="sr-only"
        checked={keep === value}
        onChange={() => setKeep(value)}
      />
      {label}
    </label>
  );
  return (
    <Dialog title={`Money owed back · ${code}`} onClose={onClose} busy={money.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between rounded-xl border border-line-soft bg-hover px-4 py-3 text-[13px]">
          <span>Owed back to the customer</span>
          <span className="text-lg font-bold tabular-nums">{peso(owed)}</span>
        </div>
        <div className="flex gap-2">
          {choice(false, "Give the money back")}
          {choice(true, "Keep as their credit")}
        </div>
        <AmountField
          label={keep ? "Amount kept as credit" : "Amount given back"}
          value={amount}
          onChange={setAmount}
          error={money.at("amount")}
        />
        {keep ? (
          <div className="text-[13px] text-ink-2">
            No money goes out: it is the customer's credit, used on their next invoice.
          </div>
        ) : (
          <HowFields
            method={method}
            setMethod={setMethod}
            reference={reference}
            setReference={setReference}
            day={day}
            setDay={setDay}
            dayLabel="Given back on"
            at={money.at}
            account={account}
            accountLabel="Out of account"
          />
        )}
        <Field label="Note (optional)" error={money.at("note")}>
          {(field) => (
            <input
              {...field}
              className={INPUT}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <Problem message={money.general(["amount", "method", "reference", "refundedOn", "note", "moneyAccount"])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={money.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={money.busy}>
            {money.busy ? "Saving…" : keep ? "Keep as credit" : "Record refund"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Finance uses the customer's credit (a Zoho credit note, or money kept from a bill) on an invoice. */
export function UseCreditDialog({
  invoiceId,
  code,
  owed,
  customerId,
  onClose,
}: {
  invoiceId: number;
  code: string;
  owed: number;
  customerId: number;
  onClose: () => void;
}) {
  const money = useMoney();
  const query = useQuery({
    queryKey: ["finance", "credit", customerId],
    queryFn: () => api<CustomerCredit>(`/api/customers/${customerId}/credit`),
  });
  const sources = query.data?.sources ?? [];
  const [picked, setPicked] = useState("");
  const source = sources.find((one) => `${one.kind}:${one.id}` === picked) ?? sources[0];
  const [amount, setAmount] = useState("");
  useEffect(() => {
    if (source) setAmount(asTyped(Math.min(source.left, owed)));
  }, [source, owed]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!source) return;
    if (
      await money.send(`/api/invoices/${invoiceId}/credit`, {
        kind: source.kind,
        sourceId: source.id,
        amount: centavos(amount),
      })
    )
      onClose();
  }
  return (
    <Dialog title={`Use the customer's credit · ${code}`} onClose={onClose} busy={money.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between rounded-xl border border-line-soft bg-hover px-4 py-3 text-[13px]">
          <span>Still owed on {code}</span>
          <span className="text-lg font-bold tabular-nums">{peso(owed)}</span>
        </div>
        {!query.data ? (
          <div className="text-[13px] text-ink-2">Reading their credit…</div>
        ) : sources.length === 0 ? (
          <div className="text-[13px] text-ink-2">No credit left for this customer.</div>
        ) : (
          <>
            <Field label="From" error={money.at("sourceId")}>
              {(field) => (
                <select
                  {...field}
                  className={INPUT}
                  value={source ? `${source.kind}:${source.id}` : ""}
                  onChange={(event) => setPicked(event.target.value)}
                >
                  {sources.map((one) => (
                    <option key={`${one.kind}:${one.id}`} value={`${one.kind}:${one.id}`}>
                      {one.kind === "zoho" ? `Credit note ${one.number}` : `Kept from ${one.number}`} ·{" "}
                      {peso(one.left)} left
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <AmountField
              label="Amount to use"
              value={amount}
              onChange={setAmount}
              error={money.at("amount")}
            />
          </>
        )}
        <Problem message={money.general(["sourceId", "amount"])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={money.busy}>
            Close
          </Button>
          <Button type="submit" variant="primary" disabled={money.busy || !source}>
            {money.busy ? "Saving…" : "Use the credit"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A payment recorded by mistake: taken off with why, kept in the history. */
export function RemovePaymentDialog({
  paymentId,
  what,
  groupCount = 1,
  groupTotal = 0,
  onClose,
}: {
  paymentId: number;
  what: string;
  groupCount?: number;
  groupTotal?: number;
  onClose: () => void;
}) {
  const money = useMoney();
  const [reason, setReason] = useState("");
  const [wholeSlip, setWholeSlip] = useState(groupCount > 1);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await money.send(`/api/payments/${paymentId}/remove`, { reason, group: groupCount > 1 ? wholeSlip : false })) onClose();
  }
  return (
    <Dialog title="Take off this payment" onClose={onClose} busy={money.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="text-[13px] text-ink-2">
          {what}. It stays in the history, marked taken off, and the invoice is owed again.
        </div>
        {groupCount > 1 && (
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[12.5px] text-amber-950">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={wholeSlip}
              onChange={(e) => setWholeSlip(e.target.checked)}
            />
            <span>
              Void entire collection slip ({groupCount} linked entries totaling <b>{peso(groupTotal)}</b>, including tax withheld / retention / deductions)
            </span>
          </label>
        )}
        <Field label="Why" error={money.at("reason")}>
          {(field) => (
            <textarea
              {...field}
              className={`${INPUT} min-h-20`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </Field>
        <Problem message={money.general(["reason"])} />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={money.busy}>
            Close
          </Button>
          <Button type="submit" variant="danger" disabled={money.busy}>
            {money.busy ? "Saving…" : "Take it off"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
