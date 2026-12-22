// Writing a business's quotation (docs/PLAN.md 38), made like Create New Order (15 Dec, the
// developer: "make it like the create new order, even the UX"): the same page, the same one white
// card and the same pieces. The customer first (the order form's search box and its picked card),
// then the medicines as the order form lists them (one line each: price, pieces with − and +, the
// amount; the search under the list), then how long the rates hold and the terms with what they
// mean, where it goes, and under "More details" what they asked for and our note. The total and
// Save sit at the bottom right, as Place order does; pressing Save with something left marks the
// field in red with one line under it, as the order form does.
// The same form writes a new quotation, changes a draft, and makes a new version after the
// customer has seen one (the version they saw is kept as it was).

import { DIVISION_BUYERS, divisionOf, PAYMENT_TERMS } from "@2mg/api/divisions";
import type { BuyerType, Catalogue, CatalogueRow, CustomerDetail, CustomerList, QuotationDetail } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { CustomerDialog } from "../customers/dialog";
import { VAT_WORDS } from "../inventory/vat";
import { medicineLabel } from "../inventory/names";
import { initials } from "../look";
import { Notice } from "../notice";
import { LESS } from "../orders/money";
import { MedicineFinder } from "../orders/medicine-finder";
import { PRICE_OF } from "../orders/lines-editor";
import { CustomerCombo } from "../orders/order-form/customer-pick";
import { BOX, FIELD, HELP, LINE_GRID, Label, SELECT } from "../orders/order-form/kit";
import { TermPreview } from "../orders/order-form/terms";
import { AddressInput } from "../places/address-input";
import { manilaToday } from "../team/range";
import { CARD, count, dayLabel, PageState, peso, useAction } from "../ui";

type Line = {
  key: number;
  medicineId: number;
  medicine: string;
  sku: string | null;
  priceKind: string;
  qty: string;
  price: string;
  listPrice: number;
  free: boolean;
  reason: string;
  /** Our own rate typed instead of a list's. */
  own: boolean;
};

const KIND_WORDS: Record<string, string> = {
  hospital: "Hospital",
  drugstore: "Drugstore",
  distributor: "Distributor",
  doctor: "Doctor",
  government: "Government",
};
/** How long the rates hold unless the seller picks another day. */
const VALID_DAYS = 15;
const HOLD_CHOICES = [7, 15, 30];

const typed = (text: string) => {
  const clean = text.replace(/[₱,\s]/g, "");
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : Number.NaN;
};
const plusDays = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};
/** The customer's own terms on file, in the order form's words. */
const termOf = (terms: string, days: number | null) =>
  terms === "cod" ? "COD" : terms === "advance" ? "Advanced Payment" : days ? `NET ${days}` : "";
/** The offer running for this kind of buyer on a medicine: one for their kind first, else every
 *  buyer's (the order form and the server pick the same). */
const offerFor = (row: CatalogueRow, buyer: string | null | undefined) =>
  (row.offers ?? []).find((one) => buyer && one.buyerKind === buyer) ?? (row.offers ?? []).find((one) => one.buyerKind === null) ?? null;
/** The order form's mark: a field left empty after Save gets data-missing with what to do (styles.css). */
const mark = (on: boolean, say: string) => (on ? say : undefined);

export function QuotationForm({ mode }: { mode: "new" | "edit" | "revise" }) {
  const id = Number(useParams().id) || null;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const today = manilaToday();
  const me = useMe().data;

  const existing = useQuery({
    queryKey: ["quotations", "one", id],
    queryFn: () => api<QuotationDetail>(`/api/quotations/${id}`),
    enabled: mode !== "new" && Boolean(id),
  });
  const catalogue = useQuery({
    queryKey: ["inventory", "medicines"],
    queryFn: () => api<Catalogue>("/api/inventory/medicines"),
    staleTime: 120_000,
  });

  const [customerId, setCustomerId] = useState<number | null>(mode === "new" ? Number(params.get("customer")) || null : null);
  const [findCustomer, setFindCustomer] = useState("");
  const [askedCustomer, setAskedCustomer] = useState("");
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAskedCustomer(findCustomer.trim()), 250);
    return () => clearTimeout(timer);
  }, [findCustomer]);
  const customers = useQuery({
    queryKey: ["customers", "pick", askedCustomer],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(askedCustomer)}`),
    enabled: mode === "new" && !customerId,
  });
  const customer = useQuery({
    queryKey: ["customers", "one", customerId],
    queryFn: () => api<CustomerDetail>(`/api/customers/${customerId}`),
    enabled: mode === "new" && Boolean(customerId),
  });

  const [lines, setLines] = useState<Line[]>([]);
  const [validUntil, setValidUntil] = useState(plusDays(today, VALID_DAYS));
  const [paymentTerm, setPaymentTerm] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState("");
  const [theirRef, setTheirRef] = useState("");
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // A draft or a new version starts from the newest version as it stands. The free pieces a
  // running offer gives (Buy 1 Take 1) aren't lines to type: they show under the paid line and the
  // server adds them again on saving.
  const filled = useRef(false);
  useEffect(() => {
    const data = existing.data;
    if (!data || !catalogue.data || filled.current) return;
    filled.current = true;
    const version = data.versions[0];
    if (!version) return;
    const gives = (medicineId: number) => {
      const row = catalogue.data.rows.find((one) => one.id === medicineId);
      return Boolean(row && offerFor(row, data.quotation.customerKind)?.take);
    };
    setLines(
      version.lines.filter((line) => !(line.free && gives(line.medicineId))).map((line, index) => ({
        key: index + 1,
        medicineId: line.medicineId,
        medicine: line.name,
        sku: null,
        priceKind: line.priceKind,
        qty: String(line.qty),
        price: (line.unitPrice / 100).toFixed(2),
        listPrice: line.listPrice,
        free: line.free,
        reason: line.reason ?? "",
        own: !line.free && line.unitPrice !== line.listPrice,
      })),
    );
    // A new version of one whose day has passed starts with a fresh day.
    setValidUntil(version.validUntil >= today ? version.validUntil : plusDays(today, VALID_DAYS));
    setPaymentTerm(version.paymentTerm ?? "");
    setDeliveryAddress(version.deliveryAddress ?? "");
    setNote(version.note ?? "");
    setAsked(data.quotation.asked ?? "");
    setTheirRef(data.quotation.theirRef ?? "");
    if (data.quotation.asked || data.quotation.theirRef || version.note) setMore(true);
  }, [existing.data, catalogue.data, today]);
  // A new quotation starts on the customer's own terms and their delivery address on file.
  const filledFor = useRef<number | null>(null);
  useEffect(() => {
    const picked = customer.data?.customer;
    if (!picked || filledFor.current === picked.id) return;
    filledFor.current = picked.id;
    setPaymentTerm((now) => now || termOf(picked.paymentTerms, picked.paymentDays));
    setDeliveryAddress((now) => now || picked.deliveryAddress || picked.address || "");
  }, [customer.data]);

  const buyerKind = mode === "new" ? customer.data?.customer.kind : existing.data?.quotation.customerKind;
  const kind: BuyerType = PRICE_OF[buyerKind ?? "hospital"] ?? "hospital";
  // The price lists this seller quotes from: their Division's (teams don't share prices) and the
  // customer's own kind; Management, the CEO and the Admin see every list.
  const ownKinds = useMemo(() => {
    if (!me || ["management", "admin", "ceo"].includes(me.role)) return null;
    const divisions = (me.divisions ?? (me.channel?.division ? [me.channel.division] : [])).map(divisionOf).filter((one): one is string => Boolean(one));
    const kinds = new Set(divisions.flatMap((one) => DIVISION_BUYERS[one] ?? []));
    return kinds.size ? kinds : null;
  }, [me]);
  const rowOf = (medicineId: number) => catalogue.data?.rows.find((row) => row.id === medicineId);
  const labelOf = (key: string) => catalogue.data?.buyerTypes.find((type) => type.key === key)?.label ?? key;
  const priceOf = (row: CatalogueRow) => row.prices[kind] ?? row.prices.hospital ?? 0;
  const listsOf = (row: CatalogueRow) =>
    Object.entries(row.prices).filter(([at]) => at === kind || !ownKinds || ownKinds.has(at)) as [string, number][];
  const keyOf = () => Math.max(0, ...lines.map((line) => line.key)) + 1;
  /** The offer that gives free pieces with a medicine, and how many for a paid line's pieces. */
  const offerOf = (medicineId: number) => {
    const row = rowOf(medicineId);
    const offer = row ? offerFor(row, buyerKind) : null;
    return offer && offer.take > 0 ? offer : null;
  };
  const offerFree = (line: Line) => {
    const offer = line.free ? null : offerOf(line.medicineId);
    return offer ? Math.floor((Number(line.qty) || 0) / offer.buy) * offer.take : 0;
  };
  const change = (key: number, changes: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  function add(row: CatalogueRow) {
    // A medicine goes on once: adding it again adds a piece to its line.
    const there = lines.find((line) => line.medicineId === row.id && !line.free);
    if (there) {
      change(there.key, { qty: String((Number(there.qty) || 0) + 1) });
      return;
    }
    const at = row.prices[kind] !== undefined ? kind : "hospital";
    const price = priceOf(row);
    setLines((all) => [
      ...all,
      {
        key: keyOf(),
        medicineId: row.id,
        medicine: medicineLabel(row.name, row.strength),
        sku: row.code,
        priceKind: at,
        qty: "1",
        price: (price / 100).toFixed(2),
        listPrice: price,
        free: false,
        reason: "",
        own: false,
      },
    ]);
  }
  function pickPrice(line: Line, at: string) {
    if (at === "own") {
      change(line.key, { own: true });
      return;
    }
    const price = rowOf(line.medicineId)?.prices[at as BuyerType];
    if (price === undefined) return;
    change(line.key, { priceKind: at, listPrice: price, price: (price / 100).toFixed(2), own: false, reason: "" });
  }
  const step = (line: Line, by: number) => change(line.key, { qty: String(Math.max(0, (Number(line.qty) || 0) + by)) });

  const amountOf = (line: Line) => {
    const price = line.free ? 0 : typed(line.price);
    return (Number(line.qty) || 0) * (Number.isFinite(price) ? price : 0);
  };
  const total = lines.reduce((sum, line) => sum + amountOf(line), 0);
  const listTotal = lines.reduce((sum, line) => sum + (line.free ? 0 : (Number(line.qty) || 0) * line.listPrice), 0);

  const data = existing.data;
  if (mode !== "new" && !data) return <PageState query={existing} what="this quotation" />;
  const picked = customer.data?.customer;
  const name = mode === "new" ? picked?.name : data?.quotation.customer;
  const nextVersion = (data?.quotation.version ?? 0) + 1;
  const title =
    mode === "new" ? "New quotation" : mode === "edit" ? `Change ${data?.quotation.code}` : `${data?.quotation.code}: version ${nextVersion}`;
  // Started from a customer's page: back and Cancel go there again.
  const fromCustomer = mode === "new" ? Number(params.get("customer")) || null : null;
  const back =
    mode !== "new"
      ? { list: data?.quotation.code ?? "The quotation", to: `/quotations/${id}` }
      : fromCustomer
        ? { list: fromCustomer === customerId && picked ? picked.name : "The customer", to: `/customers/${fromCustomer}` }
        : { list: "Quotations", to: "/quotations" };
  // Only a draft is changed as it is; only one the customer has seen gets a new version.
  const wrong =
    mode === "edit" && data && !data.can.edit
      ? `${data.quotation.code} has gone to the customer: make a new version to change it.`
      : mode === "revise" && data && !data.can.revise
        ? data.quotation.status === "draft"
          ? `Version ${data.quotation.version} hasn't gone to the customer yet: change it as it is.`
          : `${data.quotation.code} can't get a new version now.`
        : null;

  // What is left, marked on the form itself (the order form's way): nothing is sent until it's filled.
  const noCustomer = mode === "new" && !customerId;
  const noLines = lines.length === 0;
  const emptyQty = (line: Line) => !(Number(line.qty) > 0);
  const badRate = (line: Line) => line.own && !line.free && !Number.isFinite(typed(line.price));
  const left = (noCustomer ? 1 : 0) + (noLines ? 1 : 0) + lines.filter((line) => emptyQty(line) || badRate(line)).length + (validUntil ? 0 : 1);

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (left > 0) {
      setTried(true);
      requestAnimationFrame(() =>
        formRef.current?.querySelector("[data-missing]")?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      return;
    }
    const body = {
      items: lines.filter((line) => !(line.free && offerOf(line.medicineId))).map((line) => ({
        medicineId: line.medicineId,
        qty: Math.max(0, Math.floor(Number(line.qty) || 0)),
        priceKind: line.priceKind,
        unitPrice: line.free ? 0 : typed(line.price),
        reason: line.free ? line.reason.trim() || "Free item" : typed(line.price) !== line.listPrice ? line.reason.trim() || null : null,
        free: line.free,
      })),
      validUntil,
      paymentTerm: paymentTerm.trim() || null,
      deliveryAddress: deliveryAddress.trim() || null,
      note: note.trim() || null,
      asked: asked.trim() || null,
      theirRef: theirRef.trim() || null,
    };
    let to = id;
    const done = await action.run(async () => {
      if (mode === "new") to = (await api<{ id: number }>("/api/quotations", { body: { customerId, ...body } })).id;
      else await api(`/api/quotations/${id}/${mode === "edit" ? "save" : "revise"}`, { body });
    });
    if (!done) return;
    await queries.invalidateQueries({ queryKey: ["quotations"] });
    navigate(`/quotations/${to}`);
  }

  const lineProblem = action.problem?.field?.startsWith("items") ? action.problem.message : null;
  const customerRows = (customers.data?.rows ?? []).filter((row) => row.kind !== "patient");
  const terms = paymentTerm && !PAYMENT_TERMS.includes(paymentTerm) ? [paymentTerm, ...PAYMENT_TERMS] : PAYMENT_TERMS;
  const holdDays = Math.round((Date.parse(`${validUntil}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

  const sub =
    mode === "revise"
      ? `Version ${data?.quotation.version} stays as ${data?.quotation.customer} saw it.`
      : "The customer sees it, says yes, and it becomes the sales order: nothing is typed again.";
  const missingCount = left;

  return (
    <form ref={formRef} onSubmit={save} noValidate className="lofi mx-auto flex max-w-screen-2xl flex-col gap-4 pb-4">
      {/* The order form's head: the title and one line, no back arrow (the menu and the browser go back). */}
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-[24px]">{title}</h1>
        <p className="text-sm text-ink-2">{sub}</p>
      </div>
      {wrong ? (
        <Notice title={wrong} actions={<Link to={back.to} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">Back to the quotation</Link>} />
      ) : (
        <>
          <div className={`${CARD} flex flex-col gap-6 p-4 sm:p-6`}>
            {/* The customer: the order form's search box; picked, the order form's card with Change. */}
            <section aria-label="Customer" className="flex flex-col gap-3">
              {name ? (
                <div className={`${BOX} flex items-start gap-3`}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[13px] font-semibold text-white">
                    {initials(name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold tracking-tight text-slate-900">{name}</div>
                    <div className="text-[11px] text-slate-500">
                      {[
                        mode === "new" ? picked?.code : null,
                        KIND_WORDS[buyerKind ?? ""] ?? buyerKind,
                        mode === "new" ? picked?.city : data?.quotation.customerCity,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {labelOf(kind)} prices
                      </span>
                      {mode === "new" && picked && termOf(picked.paymentTerms, picked.paymentDays) && (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {termOf(picked.paymentTerms, picked.paymentDays)}
                        </span>
                      )}
                    </div>
                  </div>
                  {mode === "new" && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerId(null);
                        filledFor.current = null;
                        setLines([]);
                        setPaymentTerm("");
                        setDeliveryAddress("");
                      }}
                      className="h-9 px-1 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Change
                    </button>
                  )}
                </div>
              ) : (
                <div data-missing={mark(tried && noCustomer, "Pick a customer, or add a new one.")}>
                  <CustomerCombo
                    find={findCustomer}
                    onFind={setFindCustomer}
                    placeholder="Type the hospital's, drugstore's or distributor's name"
                    rows={customerRows.slice(0, 12)}
                    recentHeading="Your customers"
                    kindLabel={(one) => KIND_WORDS[one]}
                    loading={customers.isPending}
                    otherKinds={0}
                    onEveryKind={() => undefined}
                    canAdd={Boolean(customers.data?.can.add)}
                    error={action.at("customerId")}
                    onPick={(one) => setCustomerId(one)}
                    onAdd={() => setAdding(true)}
                  />
                </div>
              )}
            </section>

            {/* The medicines, as the order form lists them: the lines, then the search under them. */}
            <section aria-label="Medicines" className="flex flex-col gap-3">
              <div>
                <div aria-hidden="true" className={`hidden gap-x-3 border-b border-slate-200 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase sm:grid ${LINE_GRID}`}>
                  <span>Medicine</span>
                  <span>Price</span>
                  <span className="text-center">Qty</span>
                  <span className="text-right">Total</span>
                  <span />
                </div>
                <ul className="divide-y divide-slate-200 border-b border-slate-200">
                  {lines.length === 0 && (
                    <li className="py-4 text-[13px] text-slate-500">
                      {name ? "No medicines yet. Find one below to add it." : "Pick the customer first, then find the medicines below."}
                    </li>
                  )}
                  {lines.map((line) => {
                    const price = line.free ? 0 : typed(line.price);
                    const below = !line.free && Number.isFinite(price) && price < line.listPrice;
                    const row = rowOf(line.medicineId);
                    const withOffer = offerFree(line);
                    const short = Math.max(0, (Number(line.qty) || 0) + withOffer - (row?.free ?? 0));
                    const offer = line.free ? null : offerOf(line.medicineId);
                    return (
                      <li key={line.key} className="flex flex-col gap-2 py-3">
                        <div className={`grid items-center gap-x-3 gap-y-2 ${LINE_GRID}`}>
                          <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
                                {line.medicine}
                                {line.free && <span className="ml-1 text-emerald-700">(Free)</span>}
                              </span>
                              {row && (
                                <span className="group relative shrink-0">
                                  <button
                                    type="button"
                                    aria-label={`About ${line.medicine}`}
                                    className="grid size-5 place-items-center rounded-full border border-slate-300 text-[11px] leading-none font-semibold text-slate-500 italic hover:border-slate-500 hover:text-slate-800"
                                  >
                                    i
                                  </button>
                                  <span
                                    role="tooltip"
                                    className="pointer-events-none invisible absolute top-6 left-0 z-30 w-72 rounded-lg border border-slate-200 bg-white p-3 text-[12px] leading-snug text-slate-700 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
                                  >
                                    {row.code && <span className="block">Code: {row.code}</span>}
                                    {row.pack && <span className="block">Pack: {row.pack.toLowerCase()}</span>}
                                    <span className="block">{VAT_WORDS[row.vat] ?? row.vat}</span>
                                    <span className="block">{row.rx ? "Needs a prescription" : "Over the counter"}</span>
                                    <span className="block">List price {peso(line.listPrice)} each</span>
                                    {offer && (
                                      <span className="block">
                                        {offer.name}
                                        {withOffer > 0 ? `: ${count(withOffer)} free with it` : ""}
                                      </span>
                                    )}
                                  </span>
                                </span>
                              )}
                              {short > 0 && (
                                <span className="shrink-0 text-[11px] font-semibold text-rose-700">
                                  {(row?.free ?? 0) <= 0 ? "Out of stock" : "Not all in stock"}
                                </span>
                              )}
                            </div>
                            {row?.generic && <div className="truncate text-[11px] text-slate-500">{row.generic}</div>}
                          </div>
                          {line.free ? (
                            <span className="text-[13px] text-slate-500">Given free</span>
                          ) : (
                            <select
                              aria-label={`Price of ${line.medicine}`}
                              value={line.own ? "own" : line.priceKind}
                              onChange={(event) => pickPrice(line, event.target.value)}
                              className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[13px] tabular-nums"
                            >
                              {row &&
                                listsOf(row).map(([at, each]) => (
                                  <option key={at} value={at}>
                                    {labelOf(at)} · {peso(each)}
                                  </option>
                                ))}
                              <option value="own">Our own rate…</option>
                            </select>
                          )}
                          <div data-missing={mark(tried && emptyQty(line), "How many?")}>
                            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white">
                              <button
                                type="button"
                                aria-label={`One less ${line.medicine}`}
                                onClick={() => step(line, -1)}
                                className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                              >
                                <span aria-hidden="true" className="text-lg leading-none">−</span>
                              </button>
                              <input
                                aria-label={`How many of ${line.medicine}`}
                                inputMode="numeric"
                                value={line.qty}
                                onChange={(event) => change(line.key, { qty: event.target.value.replace(/\D/g, "") })}
                                className="w-14 border-0 bg-transparent text-center text-sm font-semibold text-slate-900 tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                aria-label={`One more ${line.medicine}`}
                                onClick={() => step(line, 1)}
                                className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                              >
                                <span aria-hidden="true" className="text-lg leading-none">+</span>
                              </button>
                            </div>
                          </div>
                          <span className="text-right text-sm font-semibold text-slate-900 tabular-nums">{peso(amountOf(line))}</span>
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              aria-label={`Remove ${line.medicine}${line.free ? " (free)" : ""}`}
                              onClick={() => setLines((all) => all.filter((other) => other.key !== line.key))}
                              className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              <span aria-hidden="true">×</span>
                            </button>
                          </div>
                        </div>
                        {/* Our own rate: the order form's "Other price" box under the line. */}
                        {line.own && !line.free && (
                          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-amber-900">Our own rate · the list price is {peso(line.listPrice)}</span>
                              <button
                                type="button"
                                onClick={() => pickPrice(line, line.priceKind)}
                                className="text-[11px] font-medium text-amber-800 hover:underline"
                              >
                                Use the list price
                              </button>
                            </div>
                            <label className="flex flex-col gap-1" data-missing={mark(tried && badRate(line), "Type our rate, e.g. 120.50")}>
                              <span className="text-[11px] text-amber-900">Our rate (₱ each)</span>
                              <input
                                inputMode="decimal"
                                value={line.price}
                                onChange={(event) => change(line.key, { price: event.target.value })}
                                className={FIELD}
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[11px] text-amber-900">Why</span>
                              <input
                                value={line.reason}
                                onChange={(event) => change(line.key, { reason: event.target.value })}
                                placeholder={below ? "Why below the list price (Management reads it)" : "e.g. Hospital asked to match their last order"}
                                className={FIELD}
                              />
                            </label>
                            {below && (
                              <div className="text-xs text-amber-900">
                                {peso(line.listPrice - price)} below the list price ({((100 * (line.listPrice - price)) / line.listPrice).toFixed(1)}%). Management sees it.
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {lineProblem && <div className="mt-1 text-xs text-rose-700">{lineProblem}</div>}
                <div className="mt-3" data-missing={mark(tried && noLines, "Add at least one medicine.")}>
                  {name && catalogue.data ? (
                    <MedicineFinder
                      id="quotation-medicine"
                      buyer={kind}
                      division={ownKinds ? { name: "Your Division", kinds: [...ownKinds] } : null}
                      catalogue={catalogue.data}
                      taken={lines.filter((line) => !line.free).map((line) => line.medicineId)}
                      takenWhy="Already on the quotation"
                      onPick={add}
                    />
                  ) : (
                    <input disabled aria-label="Find a medicine" placeholder="Pick the customer first" className={`${FIELD} disabled:bg-slate-50`} />
                  )}
                </div>
              </div>
            </section>

            {/* How long, the terms and where it goes: the order form's two columns under a line. */}
            <section aria-label="Terms and delivery" className="grid grid-cols-1 gap-x-3 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1" data-missing={mark(tried && !validUntil, "Pick how long the rates hold.")}>
                <Label text="Rates hold for" needed />
                <div role="radiogroup" aria-label="Rates hold for" className="grid h-11 grid-cols-3 overflow-hidden rounded-lg border border-slate-300">
                  {HOLD_CHOICES.map((days) => (
                    <button
                      key={days}
                      type="button"
                      role="radio"
                      aria-checked={holdDays === days}
                      onClick={() => setValidUntil(plusDays(today, days))}
                      className={`border-l border-slate-300 text-[13px] font-semibold first:border-l-0 ${holdDays === days ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
                    >
                      {days} days
                    </button>
                  ))}
                </div>
                {action.at("validUntil") && <div className="text-xs text-rose-700">{action.at("validUntil")}</div>}
              </div>
              <label className="flex flex-col gap-1">
                <Label text="Or until a day" />
                <input type="date" aria-label="Rates hold until" min={today} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className={FIELD} />
                <span className={HELP}>{validUntil ? `The rates hold until ${dayLabel(validUntil)}.` : ""}</span>
              </label>
              <div className="flex flex-col gap-1">
                <Label text="Payment terms" />
                <select aria-label="Payment terms" value={paymentTerm} onChange={(event) => setPaymentTerm(event.target.value)} className={SELECT}>
                  <option value="">Their usual terms</option>
                  {terms.map((term) => (
                    <option key={term} value={term}>
                      {term}
                    </option>
                  ))}
                </select>
                <TermPreview term={paymentTerm} total={total} delivery="" empty={lines.length === 0} />
                {action.at("paymentTerm") && <div className="text-xs text-rose-700">{action.at("paymentTerm")}</div>}
              </div>
              <div className="flex flex-col gap-1">
                <Label text="Deliver to" />
                <AddressInput label="" value={deliveryAddress} onChange={setDeliveryAddress} error={action.at("deliveryAddress")} />
              </div>
              <div className="flex flex-col gap-3 sm:col-span-2">
                <button
                  type="button"
                  aria-expanded={more}
                  onClick={() => setMore((now) => !now)}
                  className="self-start text-[13px] font-semibold text-slate-700 hover:text-slate-900"
                >
                  {more ? "− " : "+ "}More details <span className="font-normal text-slate-500">· what they asked for, their reference, our note</span>
                </button>
                {more && (
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
                    <label className="flex flex-col gap-1">
                      <Label text="What they asked for" />
                      <textarea
                        rows={2}
                        value={asked}
                        onChange={(event) => setAsked(event.target.value)}
                        placeholder="e.g. Their pharmacy's list for January, sent by email on 6 Dec"
                        className={`${FIELD} h-auto! min-h-16 py-2.5`}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <Label text="Their reference no." />
                      <input value={theirRef} onChange={(event) => setTheirRef(event.target.value)} placeholder="e.g. RFQ-2026-118" className={FIELD} />
                    </label>
                    <label className="flex flex-col gap-1 sm:col-span-2">
                      <Label text="Our note, printed on the quotation" />
                      <textarea
                        rows={2}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="e.g. Delivery within 5 working days of your purchase order."
                        className={`${FIELD} h-auto! min-h-16 py-2.5`}
                      />
                      {action.at("note") && <div className="text-xs text-rose-700">{action.at("note")}</div>}
                    </label>
                  </div>
                )}
              </div>
            </section>

            {/* Review, as the order form's foot: the sums, what is left, then Save alone at the right. */}
            <section aria-label="Review and save" className="flex flex-col gap-3">
              {lines.length > 0 && (
                <div className="flex flex-col gap-1.5 rounded-lg bg-slate-50 px-4 py-3 text-[13px]">
                  {listTotal !== total && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Subtotal at list prices, {lines.length} {lines.length === 1 ? "medicine" : "medicines"}
                        </span>
                        <span className="tabular-nums">{peso(listTotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">{total < listTotal ? "Our lower rates" : "Above the list"}</span>
                        <span className={`tabular-nums ${total < listTotal ? LESS : ""}`}>
                          {total < listTotal ? "−" : "+"}
                          {peso(Math.abs(listTotal - total))}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">VAT</span>
                    <span>Included in the prices</span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-slate-100 pt-2 font-semibold">
                    <span>Total</span>
                    <span className="text-base tabular-nums">{peso(total)}</span>
                  </div>
                </div>
              )}
              {action.problem && action.general(["customerId", "validUntil", "paymentTerm", "deliveryAddress", "note"]) && !lineProblem && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  {action.problem.message}
                </div>
              )}
              {tried && missingCount > 0 ? (
                <div role="alert" className="rounded-lg border border-bad/30 bg-bad-tint px-3 py-2 text-[13px] font-medium text-bad">
                  {missingCount === 1 ? "1 field still needs filling. It's marked in red above." : `${missingCount} fields still need filling. They're marked in red above.`}
                </div>
              ) : missingCount === 0 ? (
                <div className="text-[13px] text-good">Everything needed is filled.</div>
              ) : null}
            </section>
          </div>

          {/* The buttons alone at the bottom right, a normal size, as Place order. */}
          <div className="flex justify-end gap-2 pt-1">
            <Link to={back.to} className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Cancel
            </Link>
            <button
              type="submit"
              disabled={action.busy}
              className="h-10 rounded-lg bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
            >
              {action.busy ? "Saving…" : mode === "new" ? "Save quotation" : mode === "edit" ? "Save changes" : `Save version ${nextVersion}`}
            </button>
          </div>
        </>
      )}
      {adding && customers.data && (
        <CustomerDialog
          can={customers.data.can}
          kinds={customers.data.kinds.filter((one) => one.key !== "patient")}
          name={findCustomer.trim()}
          onClose={() => setAdding(false)}
          onSaved={(newId) => {
            setAdding(false);
            setCustomerId(newId);
          }}
          onPick={(pickedId) => {
            setAdding(false);
            setCustomerId(pickedId);
          }}
        />
      )}
    </form>
  );
}
