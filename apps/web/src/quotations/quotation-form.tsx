// Writing a business's quotation (docs/PLAN.md 38): the customer, what they asked for, each
// medicine with its pieces and our rate (the order form's own prices: a list price, or another
// rate with its reason), the last day the rates hold, and the terms. The same form writes a new
// quotation, changes a draft before it goes out, and makes a new version after the customer has
// seen one (the version they saw is kept as it was).

import { PAYMENT_TERMS } from "@2mg/api/divisions";
import type { BuyerType, Catalogue, CatalogueRow, CustomerDetail, CustomerList, QuotationDetail } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Gift, Search, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { medicineLabel } from "../inventory/names";
import { Notice } from "../notice";
import { PRICE_OF } from "../orders/lines-editor";
import { Crumbs } from "../record";
import { manilaToday } from "../team/range";
import { Button, Card, count, dayLabel, Field, INPUT, PageHead, PageState, Problem, peso, useAction } from "../ui";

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
const FIELD =
  "h-9 rounded-lg border border-slate-200 bg-white px-2 text-[13px] tabular-nums focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none";

export function QuotationForm({ mode }: { mode: "new" | "edit" | "revise" }) {
  const id = Number(useParams().id) || null;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const today = manilaToday();
  const termsList = useId();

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
  const [search, setSearch] = useState("");
  const [validUntil, setValidUntil] = useState(plusDays(today, VALID_DAYS));
  const [paymentTerm, setPaymentTerm] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState("");
  const [theirRef, setTheirRef] = useState("");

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
      })),
    );
    // A new version of one whose day has passed starts with a fresh day.
    setValidUntil(version.validUntil >= today ? version.validUntil : plusDays(today, VALID_DAYS));
    setPaymentTerm(version.paymentTerm ?? "");
    setDeliveryAddress(version.deliveryAddress ?? "");
    setNote(version.note ?? "");
    setAsked(data.quotation.asked ?? "");
    setTheirRef(data.quotation.theirRef ?? "");
  }, [existing.data, catalogue.data, today]);
  // A new quotation starts on the customer's own terms on file.
  const termed = useRef(false);
  useEffect(() => {
    const picked = customer.data?.customer;
    if (!picked || termed.current) return;
    termed.current = true;
    setPaymentTerm((now) => now || termOf(picked.paymentTerms, picked.paymentDays));
  }, [customer.data]);

  const buyerKind = mode === "new" ? customer.data?.customer.kind : existing.data?.quotation.customerKind;
  const kind: BuyerType = PRICE_OF[buyerKind ?? "hospital"] ?? "hospital";
  const rowOf = (medicineId: number) => catalogue.data?.rows.find((row) => row.id === medicineId);
  const labelOf = (key: string) => catalogue.data?.buyerTypes.find((type) => type.key === key)?.label ?? key;
  const priceOf = (row: CatalogueRow) => row.prices[kind] ?? row.prices.hospital ?? 0;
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

  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return (catalogue.data?.rows ?? [])
      .filter((row) => {
        const text = [row.name, row.strength, row.code, row.sku, row.generic].filter(Boolean).join(" ").toLowerCase();
        return words.every((word) => text.includes(word));
      })
      .slice(0, 8);
  }, [search, catalogue.data]);

  function add(row: CatalogueRow) {
    // A medicine goes on once: adding it again goes to its line.
    if (lines.some((line) => line.medicineId === row.id && !line.free)) {
      setSearch("");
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
        qty: "",
        price: (price / 100).toFixed(2),
        listPrice: price,
        free: false,
        reason: "",
      },
    ]);
    setSearch("");
  }
  function priceKindOf(line: Line, at: string) {
    const price = rowOf(line.medicineId)?.prices[at as BuyerType];
    if (price === undefined) return;
    change(line.key, { priceKind: at, listPrice: price, price: (price / 100).toFixed(2) });
  }
  function addFree(line: Line) {
    if (lines.some((other) => other.medicineId === line.medicineId && other.free)) return;
    setLines((all) => [...all, { ...line, key: keyOf(), qty: "", price: "0.00", free: true, reason: "Free item" }]);
  }

  const amountOf = (line: Line) => {
    const price = line.free ? 0 : typed(line.price);
    return (Number(line.qty) || 0) * (Number.isFinite(price) ? price : 0);
  };
  const total = lines.reduce((sum, line) => sum + amountOf(line), 0);
  const listTotal = lines.reduce((sum, line) => sum + (line.free ? 0 : (Number(line.qty) || 0) * line.listPrice), 0);
  const under = lines.some((line) => !line.free && Number.isFinite(typed(line.price)) && typed(line.price) < line.listPrice);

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

  async function save() {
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
  const ready = Boolean(mode !== "new" || customerId) && lines.length > 0 && lines.every((line) => Number(line.qty) > 0) && Boolean(validUntil);

  return (
    <div className="mx-auto flex max-w-screen-xl flex-col gap-4">
      <Crumbs list={back.list} to={back.to} />
      <PageHead
        title={title}
        sub={
          mode === "revise"
            ? `Version ${data?.quotation.version} stays as ${data?.quotation.customer} saw it. This one is sent when you are ready.`
            : "What they asked for, our rate for each medicine, and the last day the rates hold."
        }
      />
      {wrong ? (
        <Notice title={wrong} actions={<Link to={back.to} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">Back to the quotation</Link>} />
      ) : (
        <>
          <Card className="flex flex-col gap-4 p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">1. The customer</h2>
            {name ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                    <Building2 className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{name}</div>
                    <div className="text-xs text-slate-500">
                      {KIND_WORDS[buyerKind ?? ""] ?? buyerKind}
                      {mode === "new" && picked?.city ? ` · ${picked.city}` : ""}
                      {mode !== "new" && data?.quotation.customerCity ? ` · ${data.quotation.customerCity}` : ""} · priced from the {labelOf(kind).toLowerCase()} list
                    </div>
                  </div>
                </div>
                {mode === "new" && (
                  <Button
                    small
                    onClick={() => {
                      setCustomerId(null);
                      termed.current = false;
                      setLines([]);
                    }}
                  >
                    Pick another
                  </Button>
                )}
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
                  <input
                    type="search"
                    aria-label="Find the customer"
                    value={findCustomer}
                    onChange={(event) => setFindCustomer(event.target.value)}
                    placeholder="Type the hospital's, drugstore's or distributor's name…"
                    className={`${FIELD} h-10 w-full pl-9`}
                  />
                </div>
                <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {(customers.data?.rows ?? [])
                    .filter((row) => row.kind !== "patient")
                    .slice(0, 30)
                    .map((row) => (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => setCustomerId(row.id)}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold text-slate-900">{row.name}</span>
                            <span className="block text-[11px] text-slate-500">
                              {row.code} · {KIND_WORDS[row.kind] ?? row.kind}
                              {row.city ? ` · ${row.city}` : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  {customers.data && customers.data.rows.filter((row) => row.kind !== "patient").length === 0 && (
                    <li className="px-3 py-4 text-center text-[13px] text-slate-500">
                      No hospital, drugstore, distributor or doctor by that name. A patient's quotation is written on their enquiry.
                    </li>
                  )}
                </ul>
                {action.at("customerId") && <div className="mt-1 text-[13px] text-bad">{action.at("customerId")}</div>}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Field label="What they asked for (their words, or where it came from)">
                {(props) => (
                  <textarea
                    {...props}
                    rows={2}
                    value={asked}
                    onChange={(event) => setAsked(event.target.value)}
                    placeholder="e.g. Their pharmacy's list for January, sent by email on 6 Dec"
                    className={`${INPUT} min-h-16 w-full`}
                  />
                )}
              </Field>
              <div className="w-full sm:w-64">
                <Field label="Their reference number, if any">
                  {(props) => (
                    <input {...props} value={theirRef} onChange={(event) => setTheirRef(event.target.value)} placeholder="e.g. RFQ-2026-118" className={`${INPUT} w-full`} />
                  )}
                </Field>
              </div>
            </div>
          </Card>

          <Card className="flex flex-col gap-3 p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">2. The medicines and our rates</h2>
            <div className="relative">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search a medicine to add"
                value={search}
                disabled={!name}
                onChange={(event) => setSearch(event.target.value)}
                // Enter adds the first one found, so a list is typed without the mouse.
                onKeyDown={(event) => {
                  const first = found[0];
                  if (event.key !== "Enter" || !first) return;
                  event.preventDefault();
                  add(first);
                }}
                placeholder={name ? "Type a medicine's name or code to add it…" : "Pick the customer first"}
                className={`${FIELD} h-10 w-full pl-9 disabled:bg-slate-50`}
              />
              {found.length > 0 && (
                <ul className="absolute right-0 left-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                  {found.map((row) => (
                    <li key={row.id}>
                      <button type="button" onClick={() => add(row)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50">
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-slate-900">{medicineLabel(row.name, row.strength)}</span>
                          <span className="block text-[11px] text-slate-500">
                            {row.code}
                            {row.generic ? ` · ${row.generic}` : ""}
                            {row.form ? ` · ${row.form}` : ""} · {count(row.free)} free to sell
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[13px] font-semibold text-emerald-700 tabular-nums">{peso(priceOf(row))}</span>
                          <span className="block text-[10px] text-slate-400">{labelOf(kind)} price</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                No medicine yet. Add each one they asked for, with how many pieces.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[46rem] text-[13px]">
                  <thead className="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2 text-left">Medicine</th>
                      <th className="px-2 py-2 text-right">Pieces</th>
                      <th className="px-2 py-2 text-right">List price</th>
                      <th className="px-2 py-2 text-right">Our rate</th>
                      <th className="px-2 py-2 text-right">Free to sell</th>
                      <th className="px-2 py-2 text-right">Amount</th>
                      <th className="w-20" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.map((line) => {
                      const price = line.free ? 0 : typed(line.price);
                      const differs = !line.free && Number.isFinite(price) && price !== line.listPrice;
                      const row = rowOf(line.medicineId);
                      const free = row?.free ?? 0;
                      const withOffer = offerFree(line);
                      const short = Math.max(0, (Number(line.qty) || 0) + withOffer - free);
                      return (
                        <tr key={line.key} className="align-top">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">
                              {line.medicine}
                              {line.free && <span className="ml-1 text-emerald-700">(Free)</span>}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              {(line.sku ?? row?.code) ? `${line.sku ?? row?.code} ·` : ""}
                              {!line.free && row ? (
                                <select
                                  aria-label={`Price list for ${line.medicine}`}
                                  value={line.priceKind}
                                  onChange={(event) => priceKindOf(line, event.target.value)}
                                  className="h-6 rounded border border-slate-200 bg-white px-1 text-[11px]"
                                >
                                  {Object.entries(row.prices).map(([at, each]) => (
                                    <option key={at} value={at}>
                                      {labelOf(at)} {peso(each as number)}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span>{line.free ? "given free" : `list ${peso(line.listPrice)}`}</span>
                              )}
                              {row && <span>· VAT {row.vat === "vat12" ? "12% inside" : row.vat === "zero" ? "zero-rated" : "exempt"}</span>}
                            </div>
                            {!line.free && offerOf(line.medicineId) && (
                              <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                                {offerOf(line.medicineId)?.name}
                                {withOffer > 0 ? `: ${count(withOffer)} free ${withOffer === 1 ? "piece comes" : "pieces come"} with it, by itself` : ""}
                              </div>
                            )}
                            {(line.free || differs) && (
                              <input
                                aria-label={`Reason for ${line.medicine}`}
                                value={line.reason}
                                onChange={(event) => change(line.key, { reason: event.target.value })}
                                placeholder={line.free ? "Free item" : price < line.listPrice ? "Why below the list price (Management reads it)" : "Why above the list price"}
                                className={`${FIELD} mt-1 w-full text-[12px]`}
                              />
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              aria-label={`Pieces of ${line.medicine}`}
                              inputMode="numeric"
                              value={line.qty}
                              onChange={(event) => change(line.key, { qty: event.target.value.replace(/\D/g, "") })}
                              placeholder="0"
                              className={`${FIELD} w-24 text-right`}
                            />
                          </td>
                          <td className="px-2 py-2 pt-4 text-right text-slate-600 tabular-nums">{line.free ? "—" : peso(line.listPrice)}</td>
                          <td className="px-2 py-2 text-right">
                            <input
                              aria-label={`Our rate for ${line.medicine}`}
                              inputMode="decimal"
                              disabled={line.free}
                              value={line.free ? "0.00" : line.price}
                              onChange={(event) => change(line.key, { price: event.target.value })}
                              className={`${FIELD} w-28 text-right disabled:bg-slate-50 ${differs && price < line.listPrice ? "text-rose-700" : ""}`}
                            />
                          </td>
                          <td className={`px-2 py-2 pt-4 text-right tabular-nums ${short > 0 ? "text-rose-700" : "text-slate-600"}`}>
                            {count(free)}
                            {short > 0 && <div className="text-[11px]">short by {count(short)}</div>}
                          </td>
                          <td className="px-2 py-2 pt-4 text-right font-semibold tabular-nums">{peso(amountOf(line))}</td>
                          <td className="px-2 py-2">
                            <span className="flex justify-end gap-1">
                              {!line.free && !offerOf(line.medicineId) && (
                                <button
                                  type="button"
                                  title="Give some free (₱0)"
                                  aria-label={`Give ${line.medicine} free`}
                                  onClick={() => addFree(line)}
                                  className="grid size-8 place-items-center rounded-lg text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Gift className="size-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Take this line off"
                                aria-label={`Take ${line.medicine}${line.free ? " (free)" : ""} off`}
                                onClick={() => setLines((all) => all.filter((other) => other.key !== line.key))}
                                className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-700"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="text-[13px]">
                    {listTotal !== total && (
                      <tr className="border-t border-slate-200">
                        <td colSpan={5} className="px-3 pt-2 text-right text-slate-600">
                          At the list price
                        </td>
                        <td className="px-2 pt-2 text-right text-slate-600 tabular-nums">{peso(listTotal)}</td>
                        <td />
                      </tr>
                    )}
                    {listTotal !== total && (
                      <tr>
                        <td colSpan={5} className="px-3 text-right text-slate-600">
                          {total < listTotal ? "Our discount" : "Above the list"}
                        </td>
                        <td className={`px-2 text-right tabular-nums ${total < listTotal ? "text-rose-600" : "text-green-700"}`}>
                          {total < listTotal ? "−" : "+"}
                          {peso(Math.abs(listTotal - total))}
                        </td>
                        <td />
                      </tr>
                    )}
                    <tr className={listTotal !== total ? "" : "border-t border-slate-200"}>
                      <td colSpan={5} className="px-3 py-2 text-right font-semibold text-slate-600">
                        Our quotation (VAT inside)
                      </td>
                      <td className="px-2 py-2 text-right text-[15px] font-bold tabular-nums">{peso(total)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {lineProblem && <Problem message={lineProblem} />}
            {under && (
              <p className="text-[12px] text-slate-500">
                A rate under the list price needs its reason. Management decides on it when the quotation becomes an order, as on every order.
              </p>
            )}
          </Card>

          <Card className="flex flex-col gap-4 p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">3. How long, and the terms</h2>
            <div className="flex flex-wrap gap-3">
              <div className="w-full sm:w-56">
                <Field label="Rates hold until" error={action.at("validUntil")}>
                  {(props) => (
                    <input {...props} type="date" min={today} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className={`${INPUT} w-full`} />
                  )}
                </Field>
                {validUntil && <div className="mt-1 text-[11px] text-slate-500">{dayLabel(validUntil)}</div>}
              </div>
              <div className="w-full sm:w-64">
                <Field label="Payment terms" error={action.at("paymentTerm")}>
                  {(props) => (
                    <input
                      {...props}
                      list={termsList}
                      value={paymentTerm}
                      onChange={(event) => setPaymentTerm(event.target.value)}
                      placeholder="e.g. NET 30"
                      className={`${INPUT} w-full`}
                    />
                  )}
                </Field>
                <datalist id={termsList}>
                  {PAYMENT_TERMS.map((term) => (
                    <option key={term} value={term} />
                  ))}
                </datalist>
              </div>
              <Field label="Deliver to (left empty: the customer's own address)" error={action.at("deliveryAddress")}>
                {(props) => (
                  <input {...props} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} className={`${INPUT} w-full`} />
                )}
              </Field>
            </div>
            <Field label="Our note to the customer (printed on the quotation)" error={action.at("note")}>
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="e.g. Delivery within 5 working days of your purchase order."
                  className={`${INPUT} min-h-16 w-full`}
                />
              )}
            </Field>
          </Card>

          <Problem message={action.general(["customerId", "validUntil", "paymentTerm", "deliveryAddress", "note"]) && !lineProblem ? action.problem?.message : null} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link to={back.to} className="inline-flex h-10 items-center rounded-[10px] px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Cancel
            </Link>
            <Button variant="primary" onClick={save} disabled={action.busy || !ready}>
              {action.busy ? "Saving…" : mode === "new" ? "Save the quotation" : mode === "edit" ? "Save the changes" : `Save version ${nextVersion}`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
