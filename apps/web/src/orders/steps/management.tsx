// Management's step on an order's page (orders/order.tsx): its checks one at a time (the customer
// and their papers, medicines and price, stock and warehouse), what each found, and Approve, Send
// back; the warehouse it ships from; the order's details.

import { DIVISIONS, divisionOf, NO_SUB_DIVISION, PAYMENT_TERMS, SUB_DIVISIONS, termsOfLabel, tidyReason } from "@2mg/api/divisions";
import type { OrderAction, OrderDetail } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleX, FileText, PencilLine, ShieldCheck, TriangleAlert, Undo2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../../api";
import { readsQuotations, useMe } from "../../auth";
import { CustomerSummary } from "./customer";
import { ApproveDialog, shipsFromOf } from "../approve-dialog";
import { checksOf, customerWordsOf, paperWordsOf, priceWordsOf } from "../checks";
import { LinesEditor } from "../lines-editor";
import { useOrderAction } from "../parts";
import { manilaToday } from "../../team/range";
import { Notice } from "../../notice";
import { Button, count, dayLabel, INPUT, Problem, peso, useAction } from "../../ui";
import { Fact, NextButton, short, StepPanel } from "./frame";
import { Lines } from "./lines";
import { Documents, PaperChips } from "./papers";

// ---------------------------------------------------------------- Management's checks

/** What Management goes through on an order, one step each (Aryan): each opens the part to look
 *  at; each is approved in its own row, and the last approval approves the order (19 Nov: no
 *  Approve of its own at the end). The customer and their papers are one check, first (Aryan,
 *  29 Nov: "Customer & licence is at the bottom of the checks and Documents at the top: they belong
 *  together"); its one Approve approves both of the API's checks (papers and customer). */
export const CHECKS = [
  { key: "papers", label: "Customer & papers" },
  { key: "price", label: "Medicines & price" },
  { key: "stock", label: "Stock & warehouse" },
] as const;
export const checkLabel = (key: CheckKey) => CHECKS.find((item) => item.key === key)?.label ?? key;
export type CheckKey = (typeof CHECKS)[number]["key"];
/** The check an address asks for: the older "customer" (a card's chip, an old link) is the same
 *  check as the papers now. */
export function checkOf(asked: string | null): CheckKey | null {
  if (asked === "customer") return "papers";
  return CHECKS.some((item) => item.key === asked) ? (asked as CheckKey) : null;
}
/** What the system finds on the customer (new and not checked, licence expired, owing, over the
 *  credit limit): the customer's half of "Customer & papers". */
export const CUSTOMER_FINDINGS = ["customer", "licence", "owes", "credit"] as const;

/** Where an order ships from when nobody has picked: the default warehouse, unless only another
 *  can fill every line (blank: the default). */
export function firstPick(fill: NonNullable<OrderDetail["warehouseFill"]>): string {
  const main = fill.find((place) => place.isDefault);
  const fills = fill.find((place) => place.short.length === 0);
  return main && main.short.length > 0 && fills ? String(fills.id) : "";
}

/** What the reason window starts from when it opens from a check. */
export type AskFrom = { initial?: string; presets?: string[] };
/** A patient's order (their own, or one for a patient through a hospital or a doctor): checked by
 *  the patient's papers, never by a licence (Aryan, 29 Nov: "a customer doesn't have a licence"). */
const forPatient = (data: OrderDetail) => data.order.customerKind === "patient" || data.order.patientOrder;
/** What each check sends back for, said for the MedRep: Customer & papers has both halves' reasons. */
function sendBackWords(data: OrderDetail, key: CheckKey): string[] {
  if (key === "price") return ["a price below the list or changed from last time: give the reason or correct it"];
  if (key === "stock") return ["not enough in stock to send: change the quantity or the day it is needed"];
  return forPatient(data)
    ? [
        "attach what is missing (the prescription, the patient's ID) or a copy that can be read",
        "what the customer owes: collect it first",
      ]
    : [
        "attach what is missing (the prescription, the PO) or a copy that can be read",
        data.order.customerKind === "doctor"
          ? "the PRC licence or what the customer owes: send it, or collect first"
          : "the licence or what the customer owes: send the papers, or collect first",
      ];
}
const CHECK_FINDINGS: Record<CheckKey, string[]> = {
  papers: ["rx", ...CUSTOMER_FINDINGS],
  price: ["price", "note"],
  stock: ["stock"],
};
/** Sending back from a check (Aryan, 19 Nov: "a price problem goes back as a price problem"): its
 *  name first, so the MedRep reads what to fix; what the system found on it, to pick with a press. */
export function sendBackFrom(data: OrderDetail, key: CheckKey): AskFrom {
  const label = checkLabel(key);
  const found = data.findings.filter((finding) => CHECK_FINDINGS[key].includes(finding.kind));
  return {
    initial: `${label}: `,
    presets: [
      ...found.map((finding) => `${label}: ${finding.text}`),
      ...sendBackWords(data, key).map((words) => `${label}: ${words}`),
    ],
  };
}

/** How each check stands on this order: fine, or what needs a look. */
export function checkStates(data: OrderDetail): Record<CheckKey, { ok: boolean; note: string }> {
  const list = checksOf({
    findings: data.findings,
    papers: data.papers.map((paper) => paper.kind),
    customerKind: data.order.customerKind,
    patientOrder: data.order.patientOrder,
    orderType: data.order.type,
    items: data.items,
    manual: true,
    papersCheckedAt: data.order.papersCheckedAt,
    papersCheckedBy: data.order.papersCheckedBy,
  });
  const of = (key: string) => list.find((one) => one.key === key);
  const state = (keys: string[], fine: string) => {
    const warn = keys.map(of).find((one) => one?.tone === "warn");
    return warn ? { ok: false, note: warn.label } : { ok: true, note: fine };
  };
  // What each check says when it is fine: the main facts, as Finance's do (Aryan, 19 Nov), in the
  // words the board's cards use too (checks.tsx).
  const { order, dues } = data;
  const fill = data.warehouseFill ?? [];
  const from = fill.find((one) => String(one.id) === shipsFromOf(fill, firstPick(fill)))?.name ?? order.warehouse;
  // Customer & papers says what is checked for who the customer is (Aryan, 29 Nov): a patient's
  // papers ("Prescription · ID · owes nothing"), a doctor's PRC licence, a business's licence and BIR
  // papers; never a licence for a patient. What needs a look takes its half's place, in amber.
  const customerWords = customerWordsOf({
    patient: forPatient(data),
    kind: order.customerKind,
    licenceNo: order.licenceNo,
    licenceExpires: order.licenceExpires,
    bir: data.paperList.some((row) => row.kind === "bir_2303" && row.onFile),
    owed: dues.owed,
  });
  // The papers this buyer is expected to send, read from what is on file.
  const missing = data.paperList.filter(
    (row) => row.needed && !row.onFile && row.kind !== "payment_proof" && row.kind !== "dr",
  );
  const paper = of("paper");
  const papers = missing.length
    ? { ok: false, note: `No ${missing.map((row) => row.label).join(", ")}` }
    : // On file but not read by a person yet: to check, never fine by itself (Aryan, 19 Nov).
      paper?.tone === "warn"
      ? { ok: false, note: paper.label }
      : { ok: true, note: paperWordsOf(data.paperList.filter((row) => row.needed)) };
  // The cards' customer check (checksOf) covers every customer finding (CUSTOMER_FINDINGS).
  const customer = state(["customer"], customerWords);
  return {
    papers: {
      ok: papers.ok && customer.ok,
      note: [papers.note, customer.note].filter(Boolean).join(" · "),
    },
    price: state(["price", "note"], priceWordsOf(data.items, order.total)),
    stock: state(["stock"], `In stock${from ? ` · ships from ${from}` : ""}`),
  };
}

/** What the MedRep sent, in one line, with the form to complete it folded until it is wanted. */
function DetailsLine({ data }: { data: OrderDetail }) {
  const { order } = data;
  const [open, setOpen] = useState(false);
  const facts = [
    // Each word once (29 Nov, the full check: "MD Telesales · MD Telesales").
    order.division ? [...new Set([order.division, order.subDivision].filter(Boolean))].join(" · ") : null,
    order.paymentTerm,
    order.deliveryAddress,
    order.expectedOn ? `wanted ${dayLabel(order.expectedOn)}` : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="min-w-0 text-slate-700">
          <span className="font-semibold text-slate-600">Details</span>{" "}
          {facts.length ? facts.join(" · ") : "Division, payment terms and delivery not filled yet"}
        </span>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="shrink-0 font-semibold text-emerald-700 hover:underline"
        >
          {open ? "Close" : "Edit details"}
        </button>
      </div>
      {open && <CompleteDetails data={data} />}
    </div>
  );
}

/** Where the order ships from, as Management picks it: each warehouse with whether it can fill
 *  every line, else what it is short of (as the hub's approve-and-check-stock did). */
function ShipsFrom({
  fill,
  value,
  onChange,
}: {
  fill: NonNullable<OrderDetail["warehouseFill"]>;
  value: string;
  onChange: (value: string) => void;
}) {
  const picked = value || String(fill.find((place) => place.isDefault)?.id ?? fill[0]?.id ?? "");
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-xs font-semibold text-slate-600">Ships from</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {fill.map((place) => {
          const chosen = String(place.id) === picked;
          const fills = place.short.length === 0;
          return (
            <label
              key={place.id}
              className={`flex cursor-pointer gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${
                chosen
                  ? "border-emerald-400 bg-emerald-50/60 ring-1 ring-emerald-300"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <input
                type="radio"
                name="ships-from"
                checked={chosen}
                onChange={() => onChange(place.isDefault ? "" : String(place.id))}
                className="mt-0.5 accent-emerald-600"
              />
              <span className="min-w-0">
                <span className="font-semibold text-slate-900">
                  {place.name}
                  {place.isDefault && (
                    <span className="ml-1.5 text-xs font-medium text-slate-500">main</span>
                  )}
                </span>
                <span className={`block text-xs ${fills ? "text-emerald-700" : "text-amber-800"}`}>
                  {fills
                    ? "Can fill every line"
                    : place.short
                        .map(
                          (one) =>
                            `${one.medicine}: needs ${count(one.need)}, has ${count(one.have)}`,
                        )
                        .join(" · ")}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The buyer's licence (a hospital's or drugstore's LTO, a doctor's PRC), its expiry and TIN, with
 *  what is missing in amber and a way to fill it on the customer. A patient needs none. */
function LicenceFacts({ order }: { order: OrderDetail["order"] }) {
  if (order.customerKind === "patient") return null;
  const name = order.customerKind === "doctor" ? "PRC licence" : "LTO number";
  const today = manilaToday();
  const expired = Boolean(order.licenceExpires && order.licenceExpires < today);
  // A hospital, distributor or drugstore: the hub's whole list (licence and the three papers).
  const missing = ["hospital", "distributor", "drugstore"].includes(order.customerKind)
    ? order.customerMissing
    : [
        order.licenceNo ? null : name,
        order.customerKind !== "doctor" && !order.licenceExpires ? "licence expiry" : null,
        order.tin ? null : "TIN",
      ].filter(Boolean);
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm ${
        expired || missing.length
          ? "border-transparent bg-slate-50 text-slate-800"
          : "border-slate-200 text-slate-700"
      }`}
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span>
          <span className="text-slate-500">{name}:</span> <b>{order.licenceNo ?? "—"}</b>
        </span>
        {order.customerKind !== "doctor" && (
          <span>
            <span className="text-slate-500">Expires:</span>{" "}
            <b className={expired ? "text-rose-700" : ""}>
              {order.licenceExpires ? dayLabel(order.licenceExpires) : "—"}
              {expired ? " (expired)" : ""}
            </b>
          </span>
        )}
        <span>
          <span className="text-slate-500">TIN:</span> <b>{order.tin ?? "—"}</b>
        </span>
      </div>
      {missing.length > 0 && (
        <Link
          to={`/customers/${order.customerId}`}
          className="text-xs font-semibold text-amber-700 underline"
        >
          Missing {missing.join(", ")}: fill it on the customer
        </Link>
      )}
    </div>
  );
}

export function ManagementStep({
  data,
  act,
  onAsk,
  next,
  check,
  onCheck,
  states,
  warehouse,
  onWarehouse,
}: {
  data: OrderDetail;
  act: ReturnType<typeof useOrderAction>;
  onAsk: (action: OrderAction) => void;
  next: () => void;
  /** The check being gone through (Management, while it waits); none = everything at once. */
  check?: CheckKey;
  onCheck?: (key: CheckKey) => void;
  states?: Record<CheckKey, { ok: boolean; note: string }>;
  /** The warehouse it ships from, as picked on the stock check (the page keeps it, 19 Nov: the
   *  Approve in the column ships from it). */
  warehouse: string;
  onWarehouse: (value: string) => void;
}) {
  const { order, can } = data;
  const me = useMe().data;
  // A page opened from here (the customer's) comes back here.
  const location = useLocation();
  const back = { from: `${location.pathname}${location.search}`, label: order.code };
  const shows = (key: CheckKey) => !check || check === key;
  const at = check ? CHECKS.findIndex((item) => item.key === check) : -1;
  const after = at >= 0 ? CHECKS[at + 1] : undefined;
  // What the system found on this check (Customer & papers: the papers' and the customer's).
  const shownFindings = !check
    ? data.findings
    : data.findings.filter((finding) => CHECK_FINDINGS[check].includes(finding.kind));
  const [editing, setEditing] = useState(false);
  const waiting = order.status === "pending_approval";
  // Management completes what the MedRep sent before approving it.
  const completes = can.approve || (can.resume && order.heldRole === "management");
  return (
    <StepPanel
      number={check ? at + 1 : 2}
      title={check ? checkLabel(check) : "Management check"}
      footer={
        order.approvedAt ? (
          <NextButton label="Next: Finance check" onClick={next} />
        ) : check && after && onCheck ? (
          <NextButton label={`Next: ${after.label}`} onClick={() => onCheck(after.key)} />
        ) : undefined
      }
    >
      {check && states ? (
        <Fact shape={states[check].ok ? "done" : "now"}>
          <b>{states[check].note}</b>
        </Fact>
      ) : order.approvedAt ? (
        order.approvedBy ? (
          <Fact shape="done" note={short(order.approvedAt)}>
            <b>Approved</b> by {order.approvedBy}
            {order.warehouse ? ` · ships from ${order.warehouse}` : ""}
          </Fact>
        ) : (
          <Fact shape="skipped" note="no discount, no credit">
            <b>Not needed</b> · it went straight on
          </Fact>
        )
      ) : waiting ? (
        <Fact shape="now">
          <b>
            Waiting for {order.approverName ?? "Management"}
          </b>
        </Fact>
      ) : order.status === "draft" ? (
        <Fact shape="stopped">
          <b>Sent back</b> · {order.flagReason ? tidyReason(order.flagReason) : "fix it and place it again"}
        </Fact>
      ) : null}
      {shownFindings.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-800">
          {shownFindings.map((finding) => (
            <li key={finding.text} className="flex gap-2">
              <TriangleAlert
                size={15}
                className="mt-0.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>{finding.text}</span>
            </li>
          ))}
        </ul>
      )}
      {editing && check === "price" ? (
        <LinesEditor data={data} onDone={() => setEditing(false)} />
      ) : (
        (shows("price") || shows("stock")) && (
          <>
            {/* An Online order's prices are the case's quotation: one click to it as the agent made it. */}
            {order.via && order.leadId && check === "price" && (
              <Notice
                icon={FileText}
                title={<>Priced as quoted on the Online case {order.via.code} ({order.via.source}).</>}
                actions={
                  <Link to={`/leads/${order.leadId}?step=quote`} className="text-sm font-semibold underline">
                    Open the quotation
                  </Link>
                }
              />
            )}
            {/* A business's order made from its quotation (PLAN 38): the rates are the ones the customer
                accepted, or it says plainly that the order was changed after. */}
            {data.quotation && check === "price" && (
              <Notice
                icon={FileText}
                title={
                  data.quotation.same
                    ? <>Priced as the customer accepted on quotation {data.quotation.code} (version {data.quotation.version}).</>
                    : <>Made from quotation {data.quotation.code}, but the medicines, pieces or rates are not the same as the customer accepted.</>
                }
                actions={
                  // Only for whoever reads quotations: Finance and Dispatch see the line, not the page.
                  readsQuotations(me) ? (
                    <Link to={`/quotations/${data.quotation.id}`} state={{ from: `/orders/${order.id}` }} className="text-sm font-semibold underline">
                      Open the quotation
                    </Link>
                  ) : undefined
                }
              />
            )}
            <Lines data={data} compare={shows("price")} stock={shows("stock")} />
            {can.approve && check === "price" && (
              <div>
                <Button small onClick={() => setEditing(true)}>
                  <PencilLine size={14} aria-hidden="true" /> Edit medicines · add, free, price
                </Button>
              </div>
            )}
          </>
        )
      )}
      {/* Customer & papers (29 Nov, one check): who the customer is (what they owe, their whole
          history, a doctor's PRC or a business's licence and TIN), then the papers read by hand. */}
      {/* A new customer is checked by its own details (Aryan, 23 Nov: the check said "New customer"
          and showed nothing of who it is): phone, city, who added it and when, and its page. */}
      {shows("papers") && order.customerReview === "to_review" && (
        <Notice
          icon={ShieldCheck}
          title={
            <>
              {order.customer}
              {[order.customerPhone, order.customerCity, order.customerAddedBy ? `added by ${order.customerAddedBy}${order.customerAddedOn ? ` on ${dayLabel(order.customerAddedOn)}` : ""}` : null]
                .filter(Boolean)
                .map((fact) => ` · ${fact}`)
                .join("")}
            </>
          }
          actions={
            <Link to={`/customers/${order.customerId}`} className="shrink-0 text-sm font-semibold text-emerald-700 hover:underline">
              Open the customer
            </Link>
          }
        />
      )}
      {shows("papers") && (
        <CustomerSummary customerId={order.customerId} orderId={order.id} name={order.customer} back={back} />
      )}
      {shows("papers") && <LicenceFacts order={order} />}
      {check === "papers" ? (
        <Documents data={data} />
      ) : (
        !check && <PaperChips data={data} kinds={["po", "prescription", "gl", "payment_proof"]} />
      )}
      {shows("papers") && completes && <DetailsLine data={data} />}
      {shows("stock") &&
        can.approve &&
        data.warehouseFill &&
        data.warehouseFill.length > 0 && (
          <ShipsFrom fill={data.warehouseFill} value={warehouse} onChange={onWarehouse} />
        )}
    </StepPanel>
  );
}

/** What a Payment Term means for the money: paid first, on delivery, or credit for some days. */
function termWords(label: string): string {
  const { terms, days } = termsOfLabel(label);
  return terms === "advance"
    ? "Paid before it goes out"
    : terms === "cod"
      ? "Cash on delivery"
      : `Credit: paid ${days} days after delivery`;
}

/** What the MedRep sent, for Management to complete before approving: the Division and
 *  Sub-division, the Payment Terms, who receives it and where, the day, the PO, the company that
 *  bills it and the remarks. */
function CompleteDetails({ data }: { data: OrderDetail }) {
  const { order } = data;
  const queries = useQueryClient();
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const [value, setValue] = useState({
    division: divisionOf(order.division) ?? "",
    subDivision: order.subDivision ?? "",
    paymentTerm: order.paymentTerm ?? "",
    receiver: order.receiver ?? "",
    receiverPhone: order.receiverPhone ?? "",
    deliveryAddress: order.deliveryAddress ?? "",
    expectedOn: order.expectedOn ?? "",
    customerPo: order.customerPo ?? "",
    invoiceFrom: order.invoiceFrom as string,
    note: order.note ?? "",
  });
  const set = (key: keyof typeof value, to: string) => {
    setSaved(false);
    setValue({ ...value, [key]: to });
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (await action.run(async () => api(`/api/orders/${order.id}/details`, { body: value }))) {
      setSaved(true);
      await queries.invalidateQueries({ queryKey: ["orders"] });
    }
  }
  const input = (
    key: keyof typeof value,
    label: string,
    more: { list?: string; type?: string; wide?: boolean; placeholder?: string } = {},
  ) => (
    <label className={`flex flex-col gap-1 ${more.wide ? "sm:col-span-2" : ""}`}>
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      <input
        type={more.type ?? "text"}
        list={more.list}
        value={value[key]}
        placeholder={more.placeholder}
        onChange={(event) => set(key, event.target.value)}
        className={INPUT}
      />
      {action.at(key) && <span className="text-xs text-rose-700">{action.at(key)}</span>}
    </label>
  );
  return (
    <form
      onSubmit={save}
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
    >
      <div className="text-sm font-semibold text-ink">Complete the order</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Division</span>
          <select
            value={value.division}
            onChange={(event) =>
              setValue({ ...value, division: event.target.value, subDivision: "" })
            }
            className={INPUT}
          >
            <option value="">-- Not set --</option>
            {DIVISIONS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {/* RX Business has none: its orders go by their MedRep's HQ (28 Nov, PLAN 31). */}
        {NO_SUB_DIVISION.includes(value.division) ? null : (SUB_DIVISIONS[value.division] ?? []).length > 0 ? (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Sub-division</span>
            <select
              value={value.subDivision}
              onChange={(event) => set("subDivision", event.target.value)}
              className={INPUT}
            >
              <option value="">-- Not set --</option>
              {[
                ...(value.subDivision &&
                !(SUB_DIVISIONS[value.division] ?? []).includes(value.subDivision)
                  ? [value.subDivision]
                  : []),
                ...(SUB_DIVISIONS[value.division] ?? []),
              ].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          input("subDivision", "Sub-division", { placeholder: "The area within the Division" })
        )}
        <p className="-mt-1 text-xs text-slate-500 sm:col-span-2">
          Division: the sales tracker's channel the order counts for (RX Business and MD Telesales,
          Javed's; B2B, BID and CLIDP, Subir's; TeleSales and HOSP, Vanessa's; MT, Mhalou's).
          Sub-division: the area within it (none for RX Business: its orders go by the MedRep's HQ).
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Payment terms</span>
          <select
            value={value.paymentTerm}
            onChange={(event) => set("paymentTerm", event.target.value)}
            className={INPUT}
          >
            <option value="">-- Not set --</option>
            {[
              ...(value.paymentTerm && !PAYMENT_TERMS.includes(value.paymentTerm as never)
                ? [value.paymentTerm]
                : []),
              ...PAYMENT_TERMS,
            ].map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {value.paymentTerm && (
            <span className="text-xs text-slate-500">{termWords(value.paymentTerm)}</span>
          )}
          {action.at("paymentTerm") && (
            <span className="text-xs text-rose-700">{action.at("paymentTerm")}</span>
          )}
        </label>
        {input("expectedOn", "Expected shipment date", { type: "date" })}
        {input("receiver", "Receiver")}
        {input("receiverPhone", "Receiver's contact")}
        {input("deliveryAddress", "Delivery address", { wide: true })}
        {input("customerPo", "Customer's PO")}
        {input("note", "Customer remarks", { wide: true })}
      </div>
      <Problem message={action.general(Object.keys(value))} />
      <div className="flex items-center gap-3">
        <Button type="submit" small disabled={action.busy}>
          {action.busy ? "Saving…" : "Save the details"}
        </Button>
        {saved && <span className="text-sm font-medium text-emerald-700">Saved.</span>}
      </div>
    </form>
  );
}
