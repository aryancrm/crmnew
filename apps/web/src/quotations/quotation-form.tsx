// Writing a business's quotation (docs/PLAN.md 38), made short (15 Dec, the developer: "easier,
// direct, fewer clicks", the order form's way): one form, no numbered parts. The customer first, in
// the same search box as the order form (their customers show before anything is typed); then the
// medicines: search on top, one line each (price from the customer's list, pieces with − and +, the
// amount); then how long the rates hold (7, 15 or 30 days in one tap), the terms and where it goes,
// filled from the customer; what they asked for and our note wait under "More details". Save sits
// at the bottom right with the total; pressing it with something left marks that field in red.
// The same form writes a new quotation, changes a draft, and makes a new version after the
// customer has seen one (the version they saw is kept as it was).

import { DIVISION_BUYERS, divisionOf, PAYMENT_TERMS } from "@2mg/api/divisions";
import type { BuyerType, Catalogue, CatalogueRow, CustomerDetail, CustomerList, QuotationDetail } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Info, Minus, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { CustomerDialog } from "../customers/dialog";
import { medicineLabel } from "../inventory/names";
import { Notice } from "../notice";
import { PRICE_OF } from "../orders/lines-editor";
import { CustomerCombo } from "../orders/order-form/customer-pick";
import { FIELD, Label, SELECT } from "../orders/order-form/kit";
import { AddressInput } from "../places/address-input";
import { Crumbs } from "../record";
import { manilaToday } from "../team/range";
import { Button, count, dayLabel, PageHead, PageState, Problem, peso, useAction } from "../ui";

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
/** A field left empty after Save was pressed: its box in red, with what to do under it. */
const RED = "border-rose-500! ring-2 ring-rose-500/15";
const Need = ({ say }: { say: string }) => <div className="text-xs font-medium text-rose-700">{say}</div>;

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
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [validUntil, setValidUntil] = useState(plusDays(today, VALID_DAYS));
  const [paymentTerm, setPaymentTerm] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState("");
  const [theirRef, setTheirRef] = useState("");
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const [info, setInfo] = useState<number | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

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
    setSearch("");
    setActive(0);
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

  async function save() {
    if (left > 0) {
      setTried(true);
      requestAnimationFrame(() =>
        formRef.current?.querySelector("[data-left]")?.scrollIntoView({ behavior: "smooth", block: "center" }),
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

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 pb-24">
      <Crumbs list={back.list} to={back.to} />
      <PageHead
        title={title}
        sub={mode === "revise" ? `Version ${data?.quotation.version} stays as ${data?.quotation.customer} saw it.` : undefined}
      />
      {wrong ? (
        <Notice title={wrong} actions={<Link to={back.to} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">Back to the quotation</Link>} />
      ) : (
        <>
          <div ref={formRef} className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
            {/* The customer: the order form's own search box; picked, one line with Change. */}
            {name ? (
              <div className="flex flex-col gap-1">
                <Label text="Customer" />
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-slate-900">{name}</div>
                    <div className="truncate text-xs text-slate-500">
                      {[
                        KIND_WORDS[buyerKind ?? ""] ?? buyerKind,
                        mode === "new" ? picked?.city : data?.quotation.customerCity,
                        `${labelOf(kind)} prices`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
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
                      className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-brand hover:bg-white"
                    >
                      Change
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div data-left={tried && noCustomer ? "" : undefined} className={tried && noCustomer ? "[&_input]:border-rose-500" : ""}>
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
                  onPick={(picked) => setCustomerId(picked)}
                  onAdd={() => setAdding(true)}
                />
                {tried && noCustomer && <Need say="Pick the customer, or add a new one." />}
              </div>
            )}

            {/* The medicines: search on top, one line each under it. */}
            <div className="flex flex-col gap-2">
              <Label text="Medicines" needed />
              <div className="relative" data-left={tried && noLines ? "" : undefined}>
                <Search className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-slate-400" />
                <input
                  role="combobox"
                  aria-expanded={searching && found.length > 0}
                  aria-label="Search a medicine to add"
                  autoComplete="off"
                  value={search}
                  disabled={!name}
                  onFocus={() => setSearching(true)}
                  onBlur={() => setTimeout(() => setSearching(false), 150)}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setActive(0);
                    setSearching(true);
                  }}
                  // Enter adds the one marked, so a list is typed without the mouse.
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setActive((at) => Math.min(at + 1, found.length - 1));
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setActive((at) => Math.max(at - 1, 0));
                    } else if (event.key === "Enter" && found[active]) {
                      event.preventDefault();
                      add(found[active]);
                    } else if (event.key === "Escape") setSearch("");
                  }}
                  placeholder={name ? "Type a medicine's name or code, then Enter" : "Pick the customer first"}
                  className={`${FIELD} pl-10 disabled:bg-slate-50 ${tried && noLines ? RED : ""}`}
                />
                {searching && found.length > 0 && (
                  <ul role="listbox" className="absolute right-0 left-0 z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-lg">
                    {found.map((row, at) => (
                      <li
                        key={row.id}
                        role="option"
                        aria-selected={at === active}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActive(at)}
                        onClick={() => add(row)}
                        className={`flex cursor-pointer items-center justify-between gap-3 border-b border-slate-100 px-3.5 py-2 ${at === active ? "bg-slate-100" : ""}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-slate-900">{medicineLabel(row.name, row.strength)}</span>
                          <span className="block truncate text-[11px] text-slate-500">
                            {[row.code, row.generic, `${count(row.free)} free to sell`].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-semibold text-slate-900 tabular-nums">{peso(priceOf(row))}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {tried && noLines && <Need say="Add at least one medicine." />}

              {lines.length > 0 && (
                <div className="flex flex-col">
                  <div className="hidden grid-cols-[minmax(0,1fr)_12rem_8.5rem_6.5rem_2rem] gap-3 border-b border-slate-200 pb-1.5 text-[11px] font-semibold text-slate-500 sm:grid">
                    <span>Medicine</span>
                    <span>Price</span>
                    <span>Pieces</span>
                    <span className="text-right">Amount</span>
                    <span />
                  </div>
                  {lines.map((line) => {
                    const price = line.free ? 0 : typed(line.price);
                    const below = !line.free && Number.isFinite(price) && price < line.listPrice;
                    const row = rowOf(line.medicineId);
                    const withOffer = offerFree(line);
                    const short = Math.max(0, (Number(line.qty) || 0) + withOffer - (row?.free ?? 0));
                    const offer = line.free ? null : offerOf(line.medicineId);
                    const qtyLeft = tried && emptyQty(line);
                    const rateLeft = tried && badRate(line);
                    return (
                      <div key={line.key} className="border-b border-slate-100 py-2.5" data-left={qtyLeft || rateLeft ? "" : undefined}>
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_12rem_8.5rem_6.5rem_2rem]">
                          <div className="col-span-2 min-w-0 sm:col-span-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[14px] font-semibold text-slate-900">
                                {line.medicine}
                                {line.free && <span className="ml-1 text-emerald-700">(Free)</span>}
                              </span>
                              {row && (
                                <button
                                  type="button"
                                  aria-label={`About ${line.medicine}`}
                                  onClick={() => setInfo((now) => (now === line.key ? null : line.key))}
                                  className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
                                >
                                  <Info className="size-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="truncate text-[11.5px] text-slate-500">
                              {[row?.generic, offer ? `${offer.name}${withOffer > 0 ? `: ${count(withOffer)} free with it` : ""}` : null].filter(Boolean).join(" · ")}
                              {short > 0 && <span className="font-medium text-rose-700">{row?.generic || offer ? " · " : ""}short by {count(short)}</span>}
                            </div>
                          </div>
                          {/* The price: this customer's list first; "Our own rate" opens a box under the line. */}
                          {line.free ? (
                            <span className="text-[13px] text-slate-500">Given free</span>
                          ) : (
                            <select
                              aria-label={`Price of ${line.medicine}`}
                              value={line.own ? "own" : line.priceKind}
                              onChange={(event) => pickPrice(line, event.target.value)}
                              className={`${SELECT} h-10! text-[13px]!`}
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
                          <div className={`flex h-10 items-center rounded-xl border bg-white ${qtyLeft ? "border-rose-500" : "border-slate-300"}`}>
                            <button type="button" aria-label={`One less ${line.medicine}`} onClick={() => step(line, -1)} className="grid h-full w-9 place-items-center text-slate-600 hover:text-slate-900">
                              <Minus className="size-3.5" />
                            </button>
                            <input
                              aria-label={`Pieces of ${line.medicine}`}
                              inputMode="numeric"
                              value={line.qty}
                              onChange={(event) => change(line.key, { qty: event.target.value.replace(/\D/g, "") })}
                              placeholder="0"
                              className="h-full w-full min-w-0 border-0 bg-transparent text-center text-[14px] tabular-nums focus:outline-none"
                            />
                            <button type="button" aria-label={`One more ${line.medicine}`} onClick={() => step(line, 1)} className="grid h-full w-9 place-items-center text-slate-600 hover:text-slate-900">
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                          <div className="text-right text-[14px] font-semibold text-slate-900 tabular-nums">{peso(amountOf(line))}</div>
                          <button
                            type="button"
                            aria-label={`Take ${line.medicine}${line.free ? " (free)" : ""} off`}
                            onClick={() => setLines((all) => all.filter((other) => other.key !== line.key))}
                            className="grid size-8 place-items-center justify-self-end rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-700"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                        {qtyLeft && <Need say="How many pieces?" />}
                        {info === line.key && row && (
                          <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
                            {[row.code, row.form, `VAT ${row.vat === "vat12" ? "12% inside" : row.vat === "zero" ? "zero-rated" : "exempt"}`, `${count(row.free)} free to sell`, `list ${peso(line.listPrice)} each`]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        )}
                        {line.own && !line.free && (
                          <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
                            <input
                              aria-label={`Our rate for ${line.medicine}`}
                              inputMode="decimal"
                              value={line.price}
                              onChange={(event) => change(line.key, { price: event.target.value })}
                              placeholder="₱ each"
                              className={`${FIELD} h-10! text-right tabular-nums ${rateLeft ? RED : below ? "text-rose-700" : ""}`}
                            />
                            <input
                              aria-label={`Reason for ${line.medicine}`}
                              value={line.reason}
                              onChange={(event) => change(line.key, { reason: event.target.value })}
                              placeholder={below ? "Why below the list price (Management reads it)" : "Why this rate"}
                              className={`${FIELD} h-10!`}
                            />
                          </div>
                        )}
                        {rateLeft && <Need say="Type our rate, e.g. 120.50" />}
                      </div>
                    );
                  })}
                  {lineProblem && <Problem message={lineProblem} />}
                </div>
              )}
            </div>

            {/* How long, the terms, where it goes: filled from the customer, changed only if needed. */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1" data-left={tried && !validUntil ? "" : undefined}>
                <Label text="Rates hold for" needed />
                <div className="flex gap-2">
                  <div role="radiogroup" aria-label="Rates hold for" className="flex shrink-0 overflow-hidden rounded-xl border border-slate-300">
                    {HOLD_CHOICES.map((days) => (
                      <button
                        key={days}
                        type="button"
                        role="radio"
                        aria-checked={holdDays === days}
                        onClick={() => setValidUntil(plusDays(today, days))}
                        className={`h-11 px-3 text-[13px] font-semibold transition-colors ${holdDays === days ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"} border-r border-slate-300 last:border-r-0`}
                      >
                        {days} days
                      </button>
                    ))}
                  </div>
                  <input
                    type="date"
                    aria-label="Rates hold until"
                    min={today}
                    value={validUntil}
                    onChange={(event) => setValidUntil(event.target.value)}
                    className={`${FIELD} min-w-0 ${tried && !validUntil ? RED : ""}`}
                  />
                </div>
                <div className="text-[11.5px] text-slate-500">{validUntil ? `Until ${dayLabel(validUntil)}` : ""}</div>
                {action.at("validUntil") && <Need say={action.at("validUntil") ?? ""} />}
              </div>
              <label className="flex flex-col gap-1">
                <Label text="Payment terms" />
                <select value={paymentTerm} onChange={(event) => setPaymentTerm(event.target.value)} className={SELECT}>
                  <option value="">Their usual terms</option>
                  {terms.map((term) => (
                    <option key={term} value={term}>
                      {term}
                    </option>
                  ))}
                </select>
                {action.at("paymentTerm") && <Need say={action.at("paymentTerm") ?? ""} />}
              </label>
            </div>
            <AddressInput label="Deliver to" value={deliveryAddress} onChange={setDeliveryAddress} error={action.at("deliveryAddress")} />

            {/* What they asked for, their reference and our printed note: under More details. */}
            <div className="flex flex-col gap-3">
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((now) => !now)}
                className="flex items-center gap-1.5 self-start text-[13px] font-semibold text-slate-700 hover:text-slate-900"
              >
                <ChevronDown className={`size-4 transition-transform ${more ? "rotate-180" : ""}`} />
                More details <span className="font-normal text-slate-500">· what they asked for, their reference, our note</span>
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
                    {action.at("note") && <Need say={action.at("note") ?? ""} />}
                  </label>
                </div>
              )}
            </div>
          </div>

          <Problem message={action.general(["customerId", "validUntil", "paymentTerm", "deliveryAddress", "note"]) && !lineProblem ? action.problem?.message : null} />

          {/* The total and Save, always in reach at the bottom right. */}
          <div className="sticky bottom-[var(--bottom-nav,0px)] z-10 -mx-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
            <div className="mr-auto text-[13px] text-slate-600">
              {tried && left > 0 ? (
                <span className="font-medium text-rose-700">
                  {left === 1 ? "1 thing still needs filling." : `${left} things still need filling.`} Marked in red above.
                </span>
              ) : listTotal !== total && lines.length > 0 ? (
                <span>
                  List {peso(listTotal)} · {total < listTotal ? "our discount" : "above the list"} {peso(Math.abs(listTotal - total))}
                </span>
              ) : null}
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500">Total, VAT inside</div>
              <div className="text-[17px] font-bold text-slate-900 tabular-nums">{peso(total)}</div>
            </div>
            <Link to={back.to} className="inline-flex h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Cancel
            </Link>
            <Button variant="primary" onClick={save} disabled={action.busy}>
              {action.busy ? "Saving…" : mode === "new" ? "Save quotation" : mode === "edit" ? "Save changes" : `Save version ${nextVersion}`}
            </Button>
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
    </div>
  );
}
