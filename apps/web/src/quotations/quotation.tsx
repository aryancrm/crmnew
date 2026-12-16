// One quotation (docs/PLAN.md 38): whose move it is and its buttons, the newest version line by
// line with the list price beside our rate and the shelf, the versions before it as the customer
// saw them, the customer's papers (what they asked for, their purchase order), and what happened.
// The seller (or their lead) works it; Management, the CEO and the Admin read it.

import type { QuotationAnswer, QuotationDetail, QuotationStatus, QuotationVersion, QuotationVia } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, ClipboardList, FileText, History, Paperclip, PencilLine, Printer, Send, ShoppingCart, Trash2, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api } from "../api";
import { Notice } from "../notice";
import { PRIMARY_SM, QUIET_SM } from "../look";
import { CodeChip, Crumbs, Nothing, SectionPanel, SideCard, SideRows } from "../record";
import { Button, count, dayLabel, Dialog, Field, INPUT, PageState, Pill, Problem, peso, timeLabel, type Tone, useAction } from "../ui";

export const QUOTATION_TONE: Record<QuotationStatus, Tone> = {
  draft: "plain",
  sent: "info",
  revise: "warn",
  accepted: "good",
  ordered: "good",
  refused: "bad",
  cancelled: "plain",
};

const VIA: [QuotationVia, string][] = [
  ["email", "Email"],
  ["viber", "Viber"],
  ["whatsapp", "WhatsApp"],
  ["messenger", "Messenger"],
  ["sms", "SMS"],
  ["printed", "Printed and handed over"],
  ["by_hand", "Told in person or by phone"],
];
const VIA_WORDS = Object.fromEntries(VIA) as Record<QuotationVia, string>;
const ANSWER_WORDS: Record<QuotationAnswer, string> = {
  accepted: "They accepted",
  asked: "They asked for another rate",
  refused: "They refused",
};

/** The VAT inside VAT-inclusive amounts. */
const vatInside = (version: QuotationVersion) =>
  Math.round((version.lines.filter((line) => line.vat === "vat12").reduce((sum, line) => sum + line.qty * line.unitPrice, 0) * 12) / 112);

function Lines({ version, stock }: { version: QuotationVersion; stock?: QuotationDetail["stock"] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-[13px]">
        <thead className="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th className="px-4 py-2 text-left sm:px-5">Medicine</th>
            <th className="px-2 py-2 text-right">Pieces</th>
            <th className="px-2 py-2 text-right">List price</th>
            <th className="px-2 py-2 text-right">Our rate</th>
            {stock && <th className="px-2 py-2 text-right">Physically available</th>}
            <th className="px-4 py-2 text-right sm:px-5">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {version.lines.map((line) => {
            const shelf = stock?.find((one) => one.medicineId === line.medicineId);
            const off = line.listPrice - line.unitPrice;
            return (
              <tr key={`${line.medicineId}-${line.free ? "free" : "paid"}`} className="align-top">
                <td className="px-4 py-2.5 sm:px-5">
                  <div className="font-semibold text-slate-900">
                    {line.name}
                    {line.free && <span className="ml-1 text-emerald-700">(Free)</span>}
                  </div>
                  {line.reason && <div className="text-[11px] text-slate-500">{line.reason}</div>}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{count(line.qty)}</td>
                <td className="px-2 py-2.5 text-right text-slate-600 tabular-nums">{line.free ? "—" : peso(line.listPrice)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  <span className={!line.free && off > 0 ? "font-semibold text-rose-700" : !line.free && off < 0 ? "font-semibold text-green-700" : ""}>
                    {peso(line.unitPrice)}
                  </span>
                  {!line.free && off !== 0 && (
                    <div className="text-[11px] text-slate-500">
                      {off > 0 ? `${peso(off)} under` : `${peso(-off)} over`}
                    </div>
                  )}
                </td>
                {stock && (
                  <td className={`px-2 py-2.5 text-right tabular-nums ${shelf && shelf.short > 0 ? "text-rose-700" : "text-slate-600"}`}>
                    {shelf ? count(shelf.free) : "—"}
                    {shelf && shelf.short > 0 && <div className="text-[11px]">short by {count(shelf.short)}</div>}
                  </td>
                )}
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums sm:px-5">{peso(line.qty * line.unitPrice)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What happened to a version, in one line. */
const storyOf = (version: QuotationVersion) =>
  [
    version.sentAt ? `sent ${timeLabel(version.sentAt)}${version.sentVia ? ` · ${VIA_WORDS[version.sentVia]}` : ""}` : "not sent",
    version.answer ? `${ANSWER_WORDS[version.answer]}${version.answerNote ? `: ${version.answerNote}` : ""}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

export function QuotationPage() {
  const id = Number(useParams().id);
  const from = (useLocation().state as { from?: string } | null)?.from ?? null;
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["quotations", "one", id], queryFn: () => api<QuotationDetail>(`/api/quotations/${id}`) });
  const [open, setOpen] = useState<null | "send" | "answer" | "cancel" | "po">(null);
  const upload = useAction();
  const fileKind = useRef<"request" | "po">("request");
  const picker = useRef<HTMLInputElement>(null);

  const data = query.data;
  if (!data) return <PageState query={query} what="this quotation" />;
  const { quotation, versions, can, files, events, order, stock } = data;
  const current = versions[0];
  if (!current) return null;
  const earlier = versions.slice(1);
  const refresh = () => queries.invalidateQueries({ queryKey: ["quotations"] });
  const done = async () => {
    setOpen(null);
    await refresh();
  };
  const short = stock.filter((one) => one.short > 0).length;
  const discount = current.listTotal - current.total;

  async function attach(file: File) {
    const body = new FormData();
    body.set("kind", fileKind.current);
    body.set("file", file);
    if (await upload.run(async () => void (await api(`/api/quotations/${id}/files`, { body })))) await refresh();
  }
  async function takeOff(fileId: number) {
    if (await upload.run(async () => void (await api(`/api/quotation-files/${fileId}/remove`, { method: "POST" })))) await refresh();
  }
  const pick = (kind: "request" | "po") => {
    fileKind.current = kind;
    picker.current?.click();
  };

  // The one main button for where it stands; the others sit beside it, smaller.
  const main: ReactNode =
    can.order ? (
      <Link to={`/orders/new?quotation=${quotation.id}`} className={PRIMARY_SM}>
        <ShoppingCart className="size-4" /> Make the sales order
      </Link>
    ) : can.answer && !quotation.expired ? (
      <button type="button" onClick={() => setOpen("answer")} className={PRIMARY_SM}>
        <Check className="size-4" /> Record their answer
      </button>
    ) : can.send && quotation.status === "draft" ? (
      <button type="button" onClick={() => setOpen("send")} className={PRIMARY_SM}>
        <Send className="size-4" /> Mark as sent
      </button>
    ) : can.revise && (quotation.status === "revise" || quotation.expired || quotation.status === "refused") ? (
      <Link to={`/quotations/${quotation.id}/revise`} className={PRIMARY_SM}>
        <PencilLine className="size-4" /> Make a new version
      </Link>
    ) : order ? (
      <Link to={`/orders/${order.id}`} state={{ from: `/quotations/${quotation.id}` }} className={PRIMARY_SM}>
        <ClipboardList className="size-4" /> Open sales order {order.code}
      </Link>
    ) : null;

  return (
    <div className="mx-auto flex max-w-screen-2xl flex-col gap-4">
      <Crumbs list={from?.startsWith("/customers/") ? quotation.customer : from?.startsWith("/orders/") ? "The order" : "Quotations"} to={from ?? "/quotations"} />

      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-slate-900">Quotation {quotation.code}</h1>
              <CodeChip>Version {quotation.version}</CodeChip>
              <Pill tone={quotation.expired ? "warn" : QUOTATION_TONE[quotation.status]}>{quotation.statusLabel}</Pill>
              {quotation.belowList && <Pill tone="warn">A rate under the list</Pill>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
              <Link to={`/customers/${quotation.customerId}`} state={{ from: `/quotations/${quotation.id}` }} className="font-semibold text-emerald-800 hover:underline">
                {quotation.customer}
              </Link>
              {quotation.customerCode && <span>{quotation.customerCode}</span>}
              {quotation.customerCity && <span>{quotation.customerCity}</span>}
              <span>Seller: {quotation.seller}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/quotations/${quotation.id}/print`} className={QUIET_SM}>
              <Printer className="size-4" /> Print / PDF
            </Link>
            {can.edit && (
              <Link to={`/quotations/${quotation.id}/edit`} className={QUIET_SM}>
                <PencilLine className="size-4" /> Change it
              </Link>
            )}
            {can.send && quotation.status === "sent" && !quotation.expired && (
              <button type="button" onClick={() => setOpen("send")} className={QUIET_SM}>
                <Send className="size-4" /> Sent again
              </button>
            )}
            {can.revise && !(quotation.status === "revise" || quotation.expired || quotation.status === "refused") && (
              <Link to={`/quotations/${quotation.id}/revise`} className={QUIET_SM}>
                <PencilLine className="size-4" /> Make a new version
              </Link>
            )}
            {can.cancel && (
              <button type="button" onClick={() => setOpen("cancel")} className={`${QUIET_SM} text-rose-700`}>
                <Ban className="size-4" /> Cancel it
              </button>
            )}
          </div>
        </div>
        <Notice className="mt-4" icon={ClipboardList} title={quotation.next} actions={main}>
          {quotation.status === "draft"
            ? "Print it or send it yourself, then mark how it went. Once sent, this version is kept as the customer saw it."
            : quotation.status === "sent" && !quotation.expired
              ? "When they reply, write here what they said: yes, another rate, or no."
              : quotation.status === "accepted"
                ? "The order form opens filled from this quotation: nothing is typed again. Their PO goes onto the order by itself."
                : quotation.status === "ordered" && order
                  ? order.same
                    ? "The order's medicines, pieces and rates are this quotation's."
                    : "The order was changed after it was made: it is no longer the same as this quotation."
                  : null}
        </Notice>
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_34rem] flex-col gap-4">
          <SectionPanel
            icon={FileText}
            title={`Version ${current.n} · ${count(current.lines.filter((line) => !line.free).length)} ${current.lines.filter((line) => !line.free).length === 1 ? "medicine" : "medicines"}`}
            flush
            footer={
              <dl className="ml-auto flex w-full max-w-sm flex-col gap-1 text-sm">
                {discount !== 0 && (
                  <>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">At the list price</dt>
                      <dd className="tabular-nums">{peso(current.listTotal)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">{discount > 0 ? "Our discount" : "Above the list"}</dt>
                      <dd className={`tabular-nums ${discount > 0 ? "text-rose-600" : "text-green-700"}`}>
                        {discount > 0 ? "−" : "+"}
                        {peso(Math.abs(discount))}
                      </dd>
                    </div>
                  </>
                )}
                <div className="flex justify-between gap-3 border-t border-slate-100 pt-1.5 font-semibold">
                  <dt>Our quotation</dt>
                  <dd className="text-[15px] tabular-nums">{peso(current.total)}</dd>
                </div>
                <div className="flex justify-between gap-3 text-xs text-slate-500">
                  <dt>VAT inside it</dt>
                  <dd className="tabular-nums">{peso(vatInside(current))}</dd>
                </div>
              </dl>
            }
          >
            <Lines version={current} stock={["ordered", "refused", "cancelled"].includes(quotation.status) ? undefined : stock} />
            {short > 0 && !["ordered", "refused", "cancelled"].includes(quotation.status) && (
              <div className="border-t border-slate-100 bg-amber-50/60 px-4 py-2.5 text-[13px] text-amber-900 sm:px-5">
                {count(short)} {short === 1 ? "medicine isn't" : "medicines aren't"} all on the shelf today. A quotation holds no stock: the pieces are held when it becomes an order. Tell Inventory early if they are to be bought.
              </div>
            )}
          </SectionPanel>

          {earlier.length > 0 && (
            <SectionPanel icon={History} title={`Versions before it · ${count(earlier.length)}`} flush>
              <ul className="divide-y divide-slate-100">
                {earlier.map((version) => (
                  <li key={version.n}>
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50 sm:px-5">
                        <span className="w-24 shrink-0 text-sm font-semibold text-slate-900">Version {version.n}</span>
                        <span className="min-w-0 flex-1 text-[13px] text-slate-600">{storyOf(version)}</span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{peso(version.total)}</span>
                      </summary>
                      <div className="border-t border-slate-100 bg-slate-50/40">
                        <Lines version={version} />
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-slate-500 sm:px-5">
                          <span>
                            Written by {version.madeBy}, {timeLabel(version.madeAt)} · rates held until {dayLabel(version.validUntil)}
                            {version.paymentTerm ? ` · ${version.paymentTerm}` : ""}
                          </span>
                          <Link to={`/quotations/${quotation.id}/print?v=${version.n}`} className="font-semibold text-emerald-800 hover:underline">
                            Open it as printed
                          </Link>
                        </div>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </SectionPanel>
          )}

          <SectionPanel icon={History} title="What happened">
            {events.length === 0 ? (
              <Nothing>Nothing yet.</Nothing>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {events.map((event, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a timeline's lines have no other identity
                  <li key={index} className="flex gap-3 text-[13px]">
                    <span className="w-32 shrink-0 text-slate-500">{timeLabel(event.at)}</span>
                    <span className="min-w-0 text-slate-800">{event.message}</span>
                  </li>
                ))}
              </ol>
            )}
          </SectionPanel>
        </div>

        <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-4">
          <SideCard title="This version">
            <SideRows
              rows={[
                ["Rates hold until", dayLabel(current.validUntil), quotation.expired ? "bad" : undefined],
                ["Payment terms", current.paymentTerm ?? "The customer's own"],
                ["Deliver to", current.deliveryAddress ?? "The customer's address"],
                ["Written by", `${current.madeBy}, ${timeLabel(current.madeAt)}`],
                ["Sent", current.sentAt ? `${timeLabel(current.sentAt)}${current.sentVia ? ` · ${VIA_WORDS[current.sentVia]}` : ""}` : "Not yet"],
                ...(current.answer
                  ? ([["Their answer", `${ANSWER_WORDS[current.answer]}${current.answeredAt ? `, ${timeLabel(current.answeredAt)}` : ""}`]] as [ReactNode, ReactNode][])
                  : []),
              ]}
            />
            {current.answerNote && <p className="rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-700">“{current.answerNote}”</p>}
            {current.note && (
              <div>
                <div className="text-xs font-semibold text-slate-500">Our note on it</div>
                <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-700">{current.note}</p>
              </div>
            )}
          </SideCard>

          <SideCard title="From the customer">
            <SideRows
              rows={[
                ["Their reference", quotation.theirRef ?? "—"],
                [
                  "Their PO number",
                  quotation.customerPo ? (
                    <span className="font-semibold">{quotation.customerPo}</span>
                  ) : quotation.status === "accepted" ? (
                    "Not typed yet"
                  ) : (
                    "Once they accept"
                  ),
                ],
              ]}
            />
            {quotation.asked && (
              <div>
                <div className="text-xs font-semibold text-slate-500">What they asked for</div>
                <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-700">{quotation.asked}</p>
              </div>
            )}
            {can.files && quotation.status === "accepted" && (
              <button type="button" onClick={() => setOpen("po")} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {quotation.customerPo ? "Change their PO number" : "Type their PO number"}
              </button>
            )}
            <div className="border-t border-slate-100 pt-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Paperclip className="size-3.5" /> Their papers · {count(files.length)}
              </div>
              {files.length === 0 ? (
                <p className="text-[13px] text-slate-500">None yet: what they sent asking for rates, and their purchase order once they accept.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {files.map((file) => (
                    <li key={file.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5">
                      <a href={`/api/quotation-files/${file.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 hover:underline">
                        <span className="block truncate text-[13px] font-semibold text-slate-900">{file.name}</span>
                        <span className="block text-[11px] text-slate-500">
                          {file.kind === "po" ? "Their purchase order" : "What they asked for"} · {file.by}, {timeLabel(file.at)}
                        </span>
                      </a>
                      {can.files && quotation.status !== "ordered" && (
                        <button
                          type="button"
                          title="Take it off (it is kept, not shown)"
                          aria-label={`Take ${file.name} off`}
                          disabled={upload.busy}
                          onClick={() => takeOff(file.id)}
                          className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-700"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {can.files && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={upload.busy} onClick={() => pick("request")} className={QUIET_SM}>
                    <Upload className="size-3.5" /> What they asked for
                  </button>
                  {["accepted", "ordered"].includes(quotation.status) && (
                    <button type="button" disabled={upload.busy} onClick={() => pick("po")} className={QUIET_SM}>
                      <Upload className="size-3.5" /> Their purchase order
                    </button>
                  )}
                  <input
                    ref={picker}
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void attach(file);
                    }}
                  />
                </div>
              )}
              <div className="mt-2">
                <Problem message={upload.problem?.message} />
              </div>
            </div>
          </SideCard>

          {order && (
            <SideCard title="Its sales order">
              <SideRows
                rows={[
                  ["Sales order", <Link key="o" to={`/orders/${order.id}`} state={{ from: `/quotations/${quotation.id}` }} className="font-semibold text-emerald-800 hover:underline">{order.code}</Link>],
                  ["Where it stands", order.statusLabel],
                  ...(order.status === "cancelled"
                    ? []
                    : ([["Same as this quotation", order.same ? "Yes" : "No: changed on the order", order.same ? undefined : "bad"]] as [ReactNode, ReactNode, ("bad" | undefined)?][])),
                ]}
              />
              {order.status === "cancelled" && can.order && (
                <p className="text-[13px] text-slate-600">That order was cancelled. A new one can be made from this quotation.</p>
              )}
            </SideCard>
          )}
          {quotation.closedReason && (
            <SideCard title={quotation.status === "cancelled" ? "Why it was cancelled" : "Why they refused"}>
              <p className="text-[13px] text-slate-700">{quotation.closedReason}</p>
            </SideCard>
          )}
        </div>
      </div>

      {open === "send" && <SendDialog id={quotation.id} code={quotation.code} again={quotation.status === "sent"} onClose={() => setOpen(null)} onDone={done} />}
      {open === "answer" && (
        <AnswerDialog id={quotation.id} customer={quotation.customer} version={quotation.version} total={current.total} onClose={() => setOpen(null)} onDone={done} />
      )}
      {open === "cancel" && <CancelDialog id={quotation.id} code={quotation.code} onClose={() => setOpen(null)} onDone={done} />}
      {open === "po" && <PoDialog id={quotation.id} now={quotation.customerPo} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  );
}

const CHOICE = (on: boolean) =>
  `flex-1 rounded-xl border px-3 py-2.5 text-left text-[13px] font-semibold transition-colors ${
    on ? "border-brand bg-brand/5 text-slate-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"
  }`;

function SendDialog({ id, code, again, onClose, onDone }: { id: number; code: string; again: boolean; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [via, setVia] = useState<QuotationVia | null>(null);
  return (
    <Dialog
      title={again ? `${code} sent again` : `Mark ${code} as sent`}
      sub={again ? "Another way it went to them: it is written on the quotation." : "Print it or send the PDF yourself first; then say how it went. After this, this version can't be changed."}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {VIA.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={via === key} onClick={() => setVia(key)} className={CHOICE(via === key)}>
              {label}
            </button>
          ))}
        </div>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Not now
          </Button>
          <Button
            variant="primary"
            disabled={!via || action.busy}
            onClick={async () => {
              if (await action.run(async () => void (await api(`/api/quotations/${id}/send`, { body: { via } })))) onDone();
            }}
          >
            {action.busy ? "Saving…" : again ? "Write it down" : "Mark as sent"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function AnswerDialog({
  id,
  customer,
  version,
  total,
  onClose,
  onDone,
}: {
  id: number;
  customer: string;
  version: number;
  total: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const action = useAction();
  const [answer, setAnswer] = useState<QuotationAnswer | null>(null);
  const [note, setNote] = useState("");
  const [customerPo, setCustomerPo] = useState("");
  return (
    <Dialog title={`What did ${customer} say?`} sub={`To version ${version}, ${peso(total)}.`} onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          {(["accepted", "asked", "refused"] as QuotationAnswer[]).map((key) => (
            <button key={key} type="button" aria-pressed={answer === key} onClick={() => setAnswer(key)} className={CHOICE(answer === key)}>
              {ANSWER_WORDS[key]}
            </button>
          ))}
        </div>
        {answer === "accepted" && (
          <>
            <Field label="Their purchase order number (can be typed later)" error={action.at("customerPo")}>
              {(props) => <input {...props} value={customerPo} onChange={(event) => setCustomerPo(event.target.value)} placeholder="e.g. PO-7781" className={`${INPUT} w-full`} />}
            </Field>
            <Field label="Who said yes, and how (optional)" error={action.at("note")}>
              {(props) => <input {...props} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Dr. Reyes, by email" className={`${INPUT} w-full`} />}
            </Field>
            <p className="text-[13px] text-slate-500">Next: attach their purchase order's file on the quotation, then Make the sales order.</p>
          </>
        )}
        {answer === "asked" && (
          <>
            <Field label="What rate did they ask for?" error={action.at("note")}>
              {(props) => (
                <textarea {...props} rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. ₱2 less a piece on VancoGet, or they go to another supplier" className={`${INPUT} min-h-16 w-full`} />
              )}
            </Field>
            <p className="text-[13px] text-slate-500">Next: Make a new version with the new rates. This version stays as they saw it.</p>
          </>
        )}
        {answer === "refused" && (
          <Field label="Why, in a few words" error={action.at("note")}>
            {(props) => <textarea {...props} rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Bought from their old supplier" className={`${INPUT} min-h-16 w-full`} />}
          </Field>
        )}
        <Problem message={action.general(["note", "customerPo"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Not now
          </Button>
          <Button
            variant="primary"
            disabled={!answer || action.busy}
            onClick={async () => {
              const body = { answer, note: note.trim() || null, customerPo: answer === "accepted" ? customerPo.trim() || null : null };
              if (await action.run(async () => void (await api(`/api/quotations/${id}/answer`, { body })))) onDone();
            }}
          >
            {action.busy ? "Saving…" : "Save their answer"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function CancelDialog({ id, code, onClose, onDone }: { id: number; code: string; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [reason, setReason] = useState("");
  return (
    <Dialog title={`Cancel ${code}?`} sub="It is kept with every version, marked cancelled. Nothing more can be done on it." onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-4">
        <Field label="Why" error={action.at("reason")}>
          {(props) => <input {...props} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. The hospital's budget was pulled" className={`${INPUT} w-full`} />}
        </Field>
        <Problem message={action.general(["reason"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Keep it
          </Button>
          <Button
            variant="danger"
            disabled={action.busy}
            onClick={async () => {
              if (await action.run(async () => void (await api(`/api/quotations/${id}/cancel`, { body: { reason } })))) onDone();
            }}
          >
            {action.busy ? "Cancelling…" : "Cancel the quotation"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function PoDialog({ id, now, onClose, onDone }: { id: number; now: string | null; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [customerPo, setCustomerPo] = useState(now ?? "");
  return (
    <Dialog title="Their purchase order number" sub="As printed on the paper they sent. It goes onto the sales order and the invoice." onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-4">
        <Field label="PO number" error={action.at("customerPo")}>
          {(props) => <input {...props} value={customerPo} onChange={(event) => setCustomerPo(event.target.value)} placeholder="e.g. PO-7781" className={`${INPUT} w-full`} />}
        </Field>
        <Problem message={action.general(["customerPo"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Not now
          </Button>
          <Button
            variant="primary"
            disabled={action.busy}
            onClick={async () => {
              if (await action.run(async () => void (await api(`/api/quotations/${id}/po`, { body: { customerPo: customerPo.trim() || null } })))) onDone();
            }}
          >
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
