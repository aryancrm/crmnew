// The books' forms, drawn as Zoho Inventory draws its own (docs/PLAN.md 17): "New Purchase Order"
// with ✕, a label column on the left (red when it must be filled), 34px fields, the item table
// (ITEM DETAILS, ACCOUNT, QUANTITY, RATE, TAX, AMOUNT, + Add New Row), Sub Total and Total on the
// right, Terms & Conditions, and the buttons in a bar along the bottom. Receive, Convert to Bill,
// a bill on its own, Record Payment, a vendor credit, putting credits on bills, and a new vendor.

import type { BookChoices, BookDoc, BookList, OcrResult } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ClipboardList, CreditCard, FileText, MapPin, Package, Phone, Plus, Receipt, ShieldAlert, ShoppingBag, Trash2, Users, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { EmptyState, NoInvoicesArt } from "../no-results";
import { useAction } from "../ui";
import { OcrScanBar, OcrSplitLayout, uploadBookAttachment, useOcrScan } from "../ocr/scan-panel";
import { VendorPicker } from "./vendor-picker";
import { FAREA, FIN, FormCanvas, FormCard, FormField, MoneyInput, Segmented } from "./form-kit";
import { zDate, zMoney, zQty } from "./kinds";
import { BirBillTaxSection, useBirTaxDraft } from "./bir/tax-fields";

export const BOOK_ROLES = {
  order: ["inventory"],
  bill: ["inventory", "finance"],
  pay: ["finance"],
} as const;
export function useMay() {
  const role = useMe().data?.role ?? "";
  return {
    order: (BOOK_ROLES.order as readonly string[]).includes(role),
    bill: (BOOK_ROLES.bill as readonly string[]).includes(role),
    pay: (BOOK_ROLES.pay as readonly string[]).includes(role),
  };
}

export const useChoices = () => useQuery({ queryKey: ["books", "choices"], queryFn: () => api<BookChoices>("/api/books-choices"), staleTime: 60_000 });

export const ZIN = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50";
const ZBTN = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition-colors";

export function ZPage({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50/60 px-5">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <ShoppingBag size={18} className="text-brand" aria-hidden="true" /> {title}
        </h1>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          <X size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-2px_6px_rgba(0,0,0,0.03)]">{footer}</div>
    </div>
  );
}

export function ZRow({ label, required, children, error, wide }: { label: string; required?: boolean; children: ReactNode; error?: string; wide?: boolean }) {
  return (
    <div className="grid grid-cols-1 items-start gap-1 py-2 sm:grid-cols-[180px_1fr] sm:gap-4">
      <label className={`pt-2 text-xs font-medium ${required ? "text-rose-700" : "text-slate-700"}`}>
        {label}
        {required ? "*" : ""}
      </label>
      <div className={wide ? "max-w-[760px]" : "max-w-[380px]"}>
        {children}
        {error && <div className="mt-1 text-xs text-rose-700">{error}</div>}
      </div>
    </div>
  );
}

export const Primary = ({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick} className={`${ZBTN} bg-brand text-white hover:bg-brand-dark disabled:opacity-50`}>
    {children}
  </button>
);
export const Plain = ({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick} className={`${ZBTN} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50`}>
    {children}
  </button>
);
const Problem = ({ message }: { message?: string | null }) =>
  message ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-medium text-rose-800">{message}</div> : null;

/** A vendor picked by typing its name (or quick-added inline with duplicate guard). */
function VendorPick({
  choices,
  value,
  onChange,
  ocrParty,
}: {
  choices: BookChoices;
  value: number | null;
  onChange: (id: number | null) => void;
  ocrParty?: OcrResult["party"] | null;
}) {
  return <VendorPicker vendors={choices.vendors} value={value} onChange={onChange} ocrParty={ocrParty} inputClassName={ZIN} placeholder="Select a Vendor" />;
}

// ------------------------------------------------------------------ the item table

export type ItemRow = { medicineId: number | null; itemName: string; account: string; description: string; qty: string; rate: string; taxPct: string };
const emptyRow = (): ItemRow => ({ medicineId: null, itemName: "", account: "", description: "", qty: "1.00", rate: "0.00", taxPct: "" });
const rowAmount = (row: ItemRow) => Math.round((Number(row.qty) || 0) * (Number(row.rate) || 0) * 100);
const rowTax = (row: ItemRow, inclusive = true) => {
  const amt = rowAmount(row);
  const pct = Number(row.taxPct) || 0;
  return pct ? Math.round(inclusive ? (amt * pct) / (100 + pct) : (amt * pct) / 100) : 0;
};
const toLines = (rows: ItemRow[]) =>
  rows
    .filter((row) => row.medicineId || row.itemName.trim() || row.account.trim())
    .map((row) => ({
      medicineId: row.medicineId,
      itemName: row.medicineId ? null : row.itemName.trim() || null,
      account: row.account.trim() || null,
      description: row.description.trim() || null,
      qty: Number(row.qty) || 0,
      rate: Number(row.rate) || 0,
      taxPct: row.taxPct ? Number(row.taxPct) : null,
    }));

function ItemTable({
  rows,
  setRows,
  choices,
  currency,
  taxInclusive = true,
  onTaxInclusiveChange,
}: {
  rows: ItemRow[];
  setRows: (rows: ItemRow[]) => void;
  choices: BookChoices;
  currency: string;
  taxInclusive?: boolean;
  onTaxInclusiveChange?: (v: boolean) => void;
}) {
  const set = (at: number, change: Partial<ItemRow>) => setRows(rows.map((row, i) => (i === at ? { ...row, ...change } : row)));
  const rawSum = rows.reduce((sum, row) => sum + rowAmount(row), 0);
  const tax = rows.reduce((sum, row) => sum + rowTax(row, taxInclusive), 0);
  const total = taxInclusive ? rawSum : rawSum + tax;
  const subTotal = total - tax;
  return (
    <FormCard
      title="Line Items & Amounts"
      subtitle={`Prices in ${currency} (${taxInclusive ? "tax inclusive — VAT inside entered rate" : "tax exclusive — tax added on top"})`}
      icon={<Package size={15} />}
      aside={
        <div className="flex flex-wrap items-center gap-2">
          {onTaxInclusiveChange && (
            <Segmented
              value={taxInclusive}
              onChange={onTaxInclusiveChange}
              options={[
                { value: true, label: "Tax Inclusive" },
                { value: false, label: "Tax Exclusive" },
              ]}
            />
          )}
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-800 tabular-nums">Total: {zMoney(total, currency)}</span>
        </div>
      }
    >
      <datalist id="book-items">
        {choices.medicines.map((m) => (
          <option key={m.id} value={m.name}>
            {m.sku ?? ""}
          </option>
        ))}
      </datalist>
      <datalist id="book-accounts">
        {choices.accounts.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[780px] text-[13px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-500 uppercase">
              <th className="px-3 py-2 font-medium">Item Details</th>
              <th className="w-52 px-2 py-2 font-medium">Account</th>
              <th className="w-24 px-2 py-2 text-right font-medium">Quantity</th>
              <th className="w-28 px-2 py-2 text-right font-medium">Rate</th>
              <th className="w-20 px-2 py-2 text-right font-medium">Tax %</th>
              <th className="w-28 px-3 py-2 text-right font-medium">Amount</th>
              <th className="w-9" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, at) => (
              <tr key={at} className="align-top hover:bg-slate-50/60">
                <td className="px-3 py-2">
                  <input
                    className={FIN}
                    list="book-items"
                    placeholder="Type or click to select an item."
                    value={row.itemName}
                    onChange={(event) => {
                      const found = choices.medicines.find((m) => m.name.toLowerCase() === event.target.value.trim().toLowerCase());
                      set(at, { itemName: event.target.value, medicineId: found?.id ?? null });
                    }}
                  />
                  <textarea
                    className="mt-1.5 w-full resize-y rounded-md border border-slate-200/70 bg-slate-50/40 px-2.5 py-1 text-[12px] text-slate-700 outline-none focus:border-brand focus:bg-white"
                    rows={1}
                    placeholder="Add a description or memo"
                    value={row.description}
                    onChange={(event) => set(at, { description: event.target.value })}
                  />
                  {row.itemName && !row.medicineId && <div className="mt-0.5 text-[11px] text-slate-500">Not a tracked medicine: no stock moves for it.</div>}
                </td>
                <td className="px-2 py-2">
                  <input className={FIN} list="book-accounts" placeholder="Select an account" value={row.account} onChange={(event) => set(at, { account: event.target.value })} />
                </td>
                <td className="px-2 py-2">
                  <input className={`${FIN} text-right tabular-nums`} inputMode="decimal" value={row.qty} onChange={(event) => set(at, { qty: event.target.value })} />
                </td>
                <td className="px-2 py-2">
                  <input className={`${FIN} text-right tabular-nums`} inputMode="decimal" value={row.rate} onChange={(event) => set(at, { rate: event.target.value })} />
                </td>
                <td className="px-2 py-2">
                  <input className={`${FIN} text-right tabular-nums`} inputMode="decimal" placeholder="0" value={row.taxPct} onChange={(event) => set(at, { taxPct: event.target.value })} />
                </td>
                <td className="px-3 py-3 text-right font-medium text-slate-900 tabular-nums">{zMoney(rowAmount(row), "")}</td>
                <td className="py-2.5 text-center">
                  {rows.length > 1 && (
                    <button type="button" aria-label="Remove this row" onClick={() => setRows(rows.filter((_, i) => i !== at))} className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <button type="button" onClick={() => setRows([...rows, emptyRow()])} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-brand-dark hover:bg-slate-50">
          <Plus size={14} /> Add New Row
        </button>
        <div className="w-full max-w-xs space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-[13px] tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span>{taxInclusive ? "Net (Excl. Tax)" : "Sub Total"}</span>
            <span className="font-medium text-slate-900">{zMoney(subTotal, "")}</span>
          </div>
          {tax > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>{taxInclusive ? "Included Tax" : "Tax"}</span>
              <span className="font-medium text-slate-900">{zMoney(tax, "")}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-[14.5px] font-semibold text-slate-900">
            <span>Total ({currency})</span>
            <span>{zMoney(total, "")}</span>
          </div>
        </div>
      </div>
    </FormCard>
  );
}

const Grey = ({ children }: { children: ReactNode }) => <div className="border-t border-slate-200 bg-slate-50 px-5 py-3">{children}</div>;

// ------------------------------------------------------------------ New Purchase Order

export function NewPurchaseOrderPage() {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choicesQuery = useChoices();
  const choices = choicesQuery.data;
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [form, setForm] = useState({ reference: "", date: "", deliveryDate: "", paymentTerms: "", warehouseId: "", fxRate: "", notes: "", terms: "", taxInclusive: true });
  const [rows, setRows] = useState<ItemRow[]>([emptyRow()]);
  if (!choices) return <p className="p-6 text-slate-500">Loading…</p>;
  const vendor = choices.vendors.find((v) => v.id === vendorId);
  const currency = vendor?.currency ?? "PHP";
  const warehouseId = form.warehouseId || String(choices.warehouses[0]?.id ?? "");
  const save = (issue: boolean) =>
    void action.run(async () => {
      const made = await api<{ id: number }>("/api/books/purchase_order/new", {
        body: {
          supplierId: vendorId ?? 0,
          reference: form.reference || null,
          date: form.date || choices.today,
          deliveryDate: form.deliveryDate || null,
          paymentTerms: form.paymentTerms || vendor?.paymentTerms || null,
          warehouseId: Number(warehouseId),
          fxRate: form.fxRate ? Number(form.fxRate) : null,
          notes: form.notes || null,
          terms: form.terms || null,
          taxInclusive: form.taxInclusive,
          issue,
          lines: toLines(rows),
        },
      });
      await queries.invalidateQueries({ queryKey: ["books"] });
      navigate(`/books/purchaseorders/${made.id}`);
    });
  return (
    <ZPage
      title="New Purchase Order"
      onClose={() => navigate("/books/purchaseorders")}
      footer={
        <>
          <Plain disabled={action.busy} onClick={() => save(false)}>
            Save as Draft
          </Plain>
          <Primary disabled={action.busy} onClick={() => save(true)}>
            Save and Issue
          </Primary>
          <Plain onClick={() => navigate("/books/purchaseorders")}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">{choices.next.purchaseOrder}</span>
        </>
      }
    >
      <FormCanvas size="wide">
        <Problem message={action.problem?.message} />
        <FormCard title="Supplier & Delivery Details" subtitle="Choose a vendor, receiving warehouse, and order dates" icon={<ClipboardList size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField
              label="Vendor Name"
              required
              error={action.at("supplierId")}
              hint={vendor && vendor.currency !== "PHP" ? `Bills in ${vendor.currency}.` : undefined}
              className="sm:col-span-2"
            >
              <VendorPick choices={choices} value={vendorId} onChange={setVendorId} />
            </FormField>
            <FormField label="Purchase Order#" required>
              <input className={FIN} disabled value={choices.next.purchaseOrder} />
            </FormField>
            <FormField label="Delivery Address (Warehouse)" required error={action.at("warehouseId")}>
              <select className={FIN} value={warehouseId} onChange={(event) => setForm({ ...form, warehouseId: event.target.value })}>
                {choices.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Date" error={action.at("date")}>
              <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
            </FormField>
            <FormField label="Delivery Date" error={action.at("deliveryDate")}>
              <input type="date" className={FIN} value={form.deliveryDate} onChange={(event) => setForm({ ...form, deliveryDate: event.target.value })} />
            </FormField>
            <FormField label="Reference#">
              <input className={FIN} placeholder="Optional PR / ref#" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
            </FormField>
            <FormField label="Payment Terms">
              <input className={FIN} placeholder={vendor?.paymentTerms ?? "Net 30"} value={form.paymentTerms} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })} />
            </FormField>
            {currency !== "PHP" && (
              <FormField label={`Exchange Rate (1 ${currency})`} required error={action.at("fxRate")}>
                <MoneyInput currency="₱" placeholder="58.00" value={form.fxRate} onChange={(val) => setForm({ ...form, fxRate: val })} />
              </FormField>
            )}
          </div>
        </FormCard>

        <ItemTable rows={rows} setRows={setRows} choices={choices} currency={currency} taxInclusive={form.taxInclusive} onTaxInclusiveChange={(v) => setForm({ ...form, taxInclusive: v })} />

        <FormCard title="Notes & Terms" icon={<FileText size={15} />}>
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Notes">
              <textarea className={`${FAREA} h-20`} placeholder="Will be displayed on purchase order" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </FormField>
            <FormField label="Terms & Conditions">
              <textarea className={`${FAREA} h-20`} placeholder="Business terms displayed on your purchase order" value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} />
            </FormField>
          </div>
        </FormCard>
      </FormCanvas>
    </ZPage>
  );
}

// ------------------------------------------------------------------ Receive

const useDoc = (kind: string, id: number) => useQuery({ queryKey: ["books", kind, "doc", id], queryFn: () => api<BookDoc>(`/api/books/${kind}/${id}`) });

export function ReceivePage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const order = useDoc("purchase_order", id).data;
  const [date, setDate] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [entries, setEntries] = useState<Record<number, { qty: string; batchNo: string; expiresOn: string }>>({});
  if (!order || !choices) return <p className="p-6 text-slate-500">Loading…</p>;
  const left = (line: BookDoc["lines"][number]) => (line.qty ?? 0) - (line.qtyDone.cancelled ?? 0) - (line.qtyDone.received ?? 0);
  const entry = (lineId: number) => entries[lineId] ?? { qty: "", batchNo: "", expiresOn: "" };
  const close = () => navigate(`/books/purchaseorders/${id}`);
  return (
    <ZPage
      title={`New Purchase Receive · ${order.number}`}
      onClose={close}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>(`/api/books/purchase_order/${id}/receive`, {
                  body: {
                    date: date || choices.today,
                    notes: notes || null,
                    warehouseId: warehouseId ? Number(warehouseId) : null,
                    lines: order.lines.map((line) => ({ lineId: line.id, qty: Number(entry(line.id).qty) || 0, batchNo: entry(line.id).batchNo || null, expiresOn: entry(line.id).expiresOn || null })),
                  },
                });
                await queries.invalidateQueries({ queryKey: ["books"] });
                navigate(`/books/purchasereceives/${made.id}`);
              })
            }
          >
            Save as Received
          </Primary>
          <Plain onClick={close}>Cancel</Plain>
        </>
      }
    >
      <Problem message={action.problem?.message} />
      <div className="px-5 py-3">
        <ZRow label="Vendor Name">
          <input className={ZIN} disabled value={order.party ?? ""} />
        </ZRow>
        <ZRow label="Purchase Order#">
          <input className={ZIN} disabled value={order.number} />
        </ZRow>
        <ZRow label="Purchase Receive#" required>
          <input className={ZIN} disabled value={choices.next.receive} />
        </ZRow>
        <ZRow label="Received Date" required error={action.at("date")}>
          <input type="date" className={ZIN} value={date || choices.today} onChange={(event) => setDate(event.target.value)} />
        </ZRow>
        {!order.fields["Warehouse Name"] && (
          <ZRow label="Warehouse" required error={action.at("warehouseId")}>
            <select className={ZIN} value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
              <option value="">Pick</option>
              {choices.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </ZRow>
        )}
      </div>
      <div className="px-5 pb-4">
        <table className="w-full border border-slate-200">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-500 uppercase">
              <th className="px-3 py-2 font-normal">Items &amp; Description</th>
              <th className="px-2 py-2 text-right font-normal">Ordered</th>
              <th className="px-2 py-2 text-right font-normal">Received</th>
              <th className="px-2 py-2 text-right font-normal">In Transit</th>
              <th className="w-28 px-2 py-2 text-right font-normal">Quantity to Receive</th>
              <th className="w-36 px-2 py-2 font-normal">Batch#</th>
              <th className="w-40 px-2 py-2 font-normal">Expiry Date</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line, at) => (
              <tr key={line.id} className="border-b border-slate-200 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{line.itemName ?? line.account}</div>
                  {line.sku && <div className="text-[11.5px] text-slate-500">SKU: {line.sku}</div>}
                  {!line.medicineId && <div className="text-[11px] text-slate-500">Not a medicine on the list: no stock moves</div>}
                </td>
                <td className="px-2 py-2 text-right">{zQty(line.qty)}</td>
                <td className="px-2 py-2 text-right">{zQty(line.qtyDone.received ?? 0)}</td>
                <td className="px-2 py-2 text-right">0.00</td>
                <td className="px-2 py-2">
                  <input
                    className={`${ZIN} text-right`}
                    inputMode="decimal"
                    placeholder={zQty(Math.max(0, left(line)))}
                    value={entry(line.id).qty}
                    disabled={left(line) <= 0}
                    onChange={(event) => setEntries({ ...entries, [line.id]: { ...entry(line.id), qty: event.target.value } })}
                  />
                  {action.at(`lines.${at}.qty`) && <div className="text-[11px] text-bad">{action.at(`lines.${at}.qty`)}</div>}
                </td>
                <td className="px-2 py-2">
                  {line.medicineId && (
                    <input className={ZIN} value={entry(line.id).batchNo} onChange={(event) => setEntries({ ...entries, [line.id]: { ...entry(line.id), batchNo: event.target.value } })} />
                  )}
                  {action.at(`lines.${at}.batchNo`) && <div className="text-[11px] text-bad">{action.at(`lines.${at}.batchNo`)}</div>}
                </td>
                <td className="px-2 py-2">
                  {line.medicineId && (
                    <input type="date" className={ZIN} value={entry(line.id).expiresOn} onChange={(event) => setEntries({ ...entries, [line.id]: { ...entry(line.id), expiresOn: event.target.value } })} />
                  )}
                  {action.at(`lines.${at}.expiresOn`) && <div className="text-[11px] text-bad">{action.at(`lines.${at}.expiresOn`)}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="mt-4 block max-w-xl">
          <span>Notes (For Internal Use)</span>
          <textarea className={`${ZIN} mt-1 h-16 py-2`} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
    </ZPage>
  );
}

// ------------------------------------------------------------------ Bills

export function BillFromOrderPage() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const receiveId = Number(params.get("receive")) || null;
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const order = useDoc("purchase_order", id).data;
  const receive = useQuery({ queryKey: ["books", "purchase_receive", "doc", receiveId], enabled: Boolean(receiveId), queryFn: () => api<BookDoc>(`/api/books/purchase_receive/${receiveId}`) }).data;
  const [form, setForm] = useState({ number: "", date: "", dueDate: "", notes: "" });
  const [taxInclusiveOverride, setTaxInclusiveOverride] = useState<boolean | null>(null);
  const [allowUnreceived, setAllowUnreceived] = useState(false);
  const [entries, setEntries] = useState<Record<number, { qty: string; rate: string }>>({});
  const birTax = useBirTaxDraft("other_goods", order?.party ?? null);
  if (!order || !choices || (receiveId && !receive)) return <p className="p-6 text-slate-500">Loading…</p>;
  const taxInclusive = taxInclusiveOverride ?? (order.fields?.["Is Inclusive Tax"] === "false" ? false : true);
  const left = (line: BookDoc["lines"][number]) => (line.qty ?? 0) - (line.qtyDone.cancelled ?? 0) - (line.qtyDone.billed ?? 0);
  const receivedLeft = (line: BookDoc["lines"][number]) => Math.max(0, (line.qtyDone.received ?? 0) - (line.qtyDone.billed ?? 0));
  const fromReceive = (line: BookDoc["lines"][number]) => receive?.lines.filter((r) => r.fromLine === line.id).reduce((sum, r) => sum + (r.qty ?? 0), 0) ?? null;
  const defaultQty = (line: BookDoc["lines"][number]) => {
    const rec = fromReceive(line);
    if (rec !== null) return Math.max(0, Math.min(left(line), rec));
    // Medicine items default to what Pharmacy actually received into stock, never blind PO qty.
    return line.medicineId ? Math.max(0, Math.min(left(line), receivedLeft(line))) : Math.max(0, left(line));
  };
  const entry = (line: BookDoc["lines"][number]) =>
    entries[line.id] ?? { qty: String(defaultQty(line)), rate: String(line.rate ?? 0) };
  const rawTotal = order.lines.reduce((sum, line) => sum + Math.round((Number(entry(line).qty) || 0) * (Number(entry(line).rate) || 0) * 100), 0);
  const taxSum = order.lines.reduce((sum, line) => {
    const amt = Math.round((Number(entry(line).qty) || 0) * (Number(entry(line).rate) || 0) * 100);
    const pct = line.taxPct ?? 0;
    return sum + (pct ? Math.round(taxInclusive ? (amt * pct) / (100 + pct) : (amt * pct) / 100) : 0);
  }, 0);
  const total = taxInclusive ? rawTotal : rawTotal + taxSum;
  const subTotal = total - taxSum;
  // PO vs Pharmacy Receive discrepancy calculation across stock lines.
  const orderedStockValue = order.lines.filter((l) => l.medicineId).reduce((sum, l) => sum + Math.round(((l.qty ?? 0) - (l.qtyDone.cancelled ?? 0)) * (l.rate ?? 0) * 100), 0);
  const receivedStockValue = order.lines.filter((l) => l.medicineId).reduce((sum, l) => sum + Math.round((l.qtyDone.received ?? 0) * (l.rate ?? 0) * 100), 0);
  const varianceValue = orderedStockValue - receivedStockValue;
  const close = () => navigate(`/books/purchaseorders/${id}`);
  return (
    <ZPage
      title={`New Bill · ${order.number}`}
      onClose={close}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const fx = order.fxRate || 1;
                const made = await api<{ id: number }>(`/api/books/purchase_order/${id}/bill`, {
                  body: {
                    number: form.number,
                    date: form.date || choices.today,
                    dueDate: form.dueDate || null,
                    notes: form.notes || null,
                    receiveId,
                    taxInclusive,
                    allowUnreceived,
                    orderLines: order.lines.map((line) => ({ lineId: line.id, qty: Number(entry(line).qty) || 0, rate: Number(entry(line).rate) || 0 })),
                    birTax: birTax.toPayload(Math.round(subTotal * fx), Math.round(total * fx)),
                  },
                });
                await queries.invalidateQueries({ queryKey: ["books"] });
                navigate(`/books/bills/${made.id}`);
              })
            }
          >
            Save as Open
          </Primary>
          <Plain onClick={close}>Cancel</Plain>
        </>
      }
    >
      <Problem message={action.problem?.message} />
      {varianceValue > 0 && (
        <div className="mx-5 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          <div className="font-semibold">PO vs. Pharmacy Receive Discrepancy ({zMoney(varianceValue, order.currency)})</div>
          <div>
            PO ordered {zMoney(orderedStockValue, order.currency)} of stock, while Pharmacy has received {zMoney(receivedStockValue, order.currency)} into inventory. Quantities default to what Pharmacy received so Accounts Payable matches verified stock.
          </div>
        </div>
      )}
      <div className="px-5 py-3">
        <ZRow label="Vendor Name">
          <input className={ZIN} disabled value={order.party ?? ""} />
        </ZRow>
        <ZRow label="Bill#" required error={action.at("number")}>
          <input className={ZIN} placeholder="The number on the vendor's invoice" value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} />
        </ZRow>
        <ZRow label="Order Number">
          <input className={ZIN} disabled value={order.number} />
        </ZRow>
        <ZRow label="Bill Date" required error={action.at("date")}>
          <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </ZRow>
        <ZRow label="Due Date" error={action.at("dueDate")}>
          <input type="date" className={ZIN} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
        </ZRow>
        <ZRow label="Tax Pricing">
          <Segmented
            value={taxInclusive}
            onChange={setTaxInclusiveOverride}
            options={[
              { value: true, label: "Tax Inclusive" },
              { value: false, label: "Tax Exclusive" },
            ]}
          />
        </ZRow>
      </div>
      <div className="px-5 pb-4">
        <table className="w-full border border-slate-200">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-500 uppercase">
              <th className="px-3 py-2 font-normal">Item Details</th>
              <th className="px-2 py-2 text-right font-normal">Ordered</th>
              <th className="px-2 py-2 text-right font-normal">Received (Pharmacy)</th>
              <th className="px-2 py-2 text-right font-normal">Already Billed</th>
              <th className="w-28 px-2 py-2 text-right font-normal">To Bill</th>
              <th className="w-28 px-2 py-2 text-right font-normal">Rate</th>
              <th className="w-32 px-2 py-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line, at) => {
              const short = line.medicineId ? Math.max(0, (line.qty ?? 0) - (line.qtyDone.cancelled ?? 0) - (line.qtyDone.received ?? 0)) : 0;
              return (
                <tr key={line.id} className="border-b border-slate-200">
                  <td className="px-3 py-2">
                    <div className="font-medium">{line.itemName ?? line.account}</div>
                    {line.account && <div className="text-[11.5px] text-slate-500">{line.account}</div>}
                    {short > 0 && <div className="text-[11px] text-amber-700">Shortage vs PO: {zQty(short)} not yet received</div>}
                  </td>
                  <td className="px-2 py-2 text-right">{zQty(Math.max(0, (line.qty ?? 0) - (line.qtyDone.cancelled ?? 0)))}</td>
                  <td className="px-2 py-2 text-right font-medium text-slate-700">{line.medicineId ? zQty(line.qtyDone.received ?? 0) : "Service"}</td>
                  <td className="px-2 py-2 text-right">{zQty(line.qtyDone.billed ?? 0)}</td>
                  <td className="px-2 py-2">
                    <input className={`${ZIN} text-right`} disabled={left(line) <= 0} value={entry(line).qty} onChange={(event) => setEntries({ ...entries, [line.id]: { ...entry(line), qty: event.target.value } })} />
                    {action.at(`orderLines.${at}.qty`) && <div className="text-[11px] text-bad">{action.at(`orderLines.${at}.qty`)}</div>}
                  </td>
                  <td className="px-2 py-2">
                    <input className={`${ZIN} text-right`} disabled={left(line) <= 0} value={entry(line).rate} onChange={(event) => setEntries({ ...entries, [line.id]: { ...entry(line), rate: event.target.value } })} />
                  </td>
                  <td className="px-2 py-2 text-right">{zMoney(Math.round((Number(entry(line).qty) || 0) * (Number(entry(line).rate) || 0) * 100), "")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <label className="flex items-center gap-2 text-[12.5px] text-slate-600">
            <input type="checkbox" checked={allowUnreceived} onChange={(e) => setAllowUnreceived(e.target.checked)} />
            Allow billing stock not yet received by Pharmacy
          </label>
          <div className="ml-auto w-full max-w-sm space-y-1 rounded-md bg-slate-50 p-4 text-[13.5px]">
            <div className="flex justify-between text-slate-600">
              <span>{taxInclusive ? "Net (Excl. Tax)" : "Sub Total"}</span>
              <span>{zMoney(Math.round(subTotal), "")}</span>
            </div>
            {taxSum > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>{taxInclusive ? "Included VAT" : "VAT"}</span>
                <span>{zMoney(Math.round(taxSum), "")}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-[15px] font-semibold">
              <span>Total ( {order.currency} )</span>
              <span>{zMoney(Math.round(total), "")}</span>
            </div>
          </div>
        </div>
      </div>
      <BirBillTaxSection
        draft={birTax.draft}
        setDraft={birTax.setDraft}
        subTotalCentavos={Math.round(subTotal * (order.fxRate || 1))}
        totalCentavos={Math.round(total * (order.fxRate || 1))}
      />
    </ZPage>
  );
}

/** A bill on its own (rent, a utility, freight) or a vendor credit: vendor, number, dates, items. */
function StandalonePage({ kind }: { kind: "bill" | "vendor_credit" }) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [form, setForm] = useState({ number: "", reference: "", date: "", dueDate: "", paymentTerms: "", fxRate: "", notes: "", taxInclusive: true });
  const [rows, setRows] = useState<ItemRow[]>([emptyRow()]);
  const [landedOn, setLandedOn] = useState("");
  const bill = kind === "bill";
  const list = bill ? "bills" : "vendorcredits";
  const pickedVendor = choices?.vendors.find((v) => v.id === vendorId);
  const birTax = useBirTaxDraft("services", pickedVendor?.name ?? null, pickedVendor);
  const scan = useOcrScan(bill ? "bill" : "vendor_credit", (res) => {
    if (res.party.id) setVendorId(res.party.id);
    setForm((prev) => ({
      ...prev,
      number: res.docNumber ?? prev.number,
      reference: res.reference ?? prev.reference,
      date: res.docDate ?? prev.date,
      dueDate: res.dueDate ?? prev.dueDate,
      paymentTerms: res.party.paymentTerms ?? prev.paymentTerms,
    }));
    if (res.lines.length > 0) {
      setRows(
        res.lines.map((l) => ({
          medicineId: null,
          itemName: l.description,
          account: l.accountGuess ?? "",
          description: l.description,
          qty: String(l.qty || 1),
          rate: (l.rateCentavos / 100).toFixed(2),
          taxPct: String(l.taxPct ?? 0),
        })),
      );
    }
    if (bill) {
      birTax.setDraft((prev) => ({
        ...prev,
        supplierOrigin: res.supplierOrigin,
        originTouched: false,
        vatKind: res.vatKind ?? prev.vatKind,
        manualVat: res.isPartialVat && res.vatCentavos ? (res.vatCentavos / 100).toFixed(2) : prev.manualVat,
        purchaseType: res.purchaseType ?? prev.purchaseType,
        atcCode: res.atcCode ?? prev.atcCode,
      }));
    }
  });
  if (!choices) return <p className="p-6 text-slate-500">Loading…</p>;
  const vendor = pickedVendor;
  const currency = vendor?.currency ?? "PHP";
  const fxNum = currency === "PHP" ? 1 : Number(form.fxRate) || 1;
  const rawCents = rows.reduce((sum, r) => sum + rowAmount(r), 0);
  const taxCents = rows.reduce((sum, r) => sum + rowTax(r, form.taxInclusive), 0);
  const totalCents = form.taxInclusive ? rawCents : rawCents + taxCents;
  const subTotalCents = totalCents - taxCents;
  return (
    <ZPage
      title={bill ? "New Bill" : "New Vendor Credits"}
      onClose={() => navigate(`/books/${list}`)}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>(`/api/books/${kind}/new`, {
                  body: {
                    supplierId: vendorId ?? 0,
                    ...(bill
                      ? {
                          number: form.number,
                          dueDate: form.dueDate || null,
                          paymentTerms: form.paymentTerms || null,
                          birTax: birTax.toPayload(Math.round(subTotalCents * fxNum), Math.round(totalCents * fxNum)),
                        }
                      : {}),
                    reference: form.reference || null,
                    date: form.date || choices.today,
                    fxRate: form.fxRate ? Number(form.fxRate) : null,
                    notes: form.notes || null,
                    taxInclusive: form.taxInclusive,
                    lines: toLines(rows),
                    ...(bill && landedOn ? { landedOn: Number(landedOn) } : {}),
                  },
                });
                if (scan.file) await uploadBookAttachment(kind, made.id, scan.file).catch(() => {});
                await queries.invalidateQueries({ queryKey: ["books"] });
                await queries.invalidateQueries({ queryKey: ["inventory"] });
                navigate(`/books/${list}/${made.id}`);
              })
            }
          >
            Save as Open
          </Primary>
          <Plain onClick={() => navigate(`/books/${list}`)}>Cancel</Plain>
          {!bill && <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">{choices.next.vendorCredit}</span>}
        </>
      }
    >
      <OcrSplitLayout scan={scan}>
        <FormCanvas size="wide">
          <OcrScanBar scan={scan} flush />
          <Problem message={action.problem?.message} />

          <FormCard
            title={bill ? "Supplier & Bill Details" : "Supplier & Credit Details"}
            subtitle={bill ? "Identify the vendor, invoice number, billing dates, and landed-cost link" : "Match the vendor and credit reference details"}
            icon={<Receipt size={15} />}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Vendor Name" required error={action.at("supplierId")} className="sm:col-span-2">
                <VendorPick
                  choices={choices}
                  value={vendorId}
                  onChange={(id) => {
                    setVendorId(id);
                    const defAcct = id ? choices.vendors.find((v) => v.id === id)?.defaultAccount : null;
                    if (defAcct) {
                      setRows((prev) => prev.map((r, i) => (i === 0 && !r.account.trim() ? { ...r, account: defAcct } : r)));
                    }
                  }}
                  ocrParty={scan.result?.party}
                />
              </FormField>
              {bill ? (
                <FormField label="Bill#" required error={action.at("number")}>
                  <input className={FIN} placeholder="Supplier invoice / SI#" value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} />
                </FormField>
              ) : (
                <FormField label="Credit Note#" required>
                  <input className={FIN} disabled value={choices.next.vendorCredit} />
                </FormField>
              )}
              <FormField label={bill ? "Bill Date" : "Vendor Credit Date"} required error={action.at("date")}>
                <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </FormField>
              {bill && (
                <FormField label="Due Date" error={action.at("dueDate")}>
                  <input type="date" className={FIN} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
                </FormField>
              )}
              <FormField label={bill ? "Order Number" : "Order Number / Reference"}>
                <input className={FIN} placeholder="PO or tracking ref" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </FormField>
              {bill && (
                <FormField label="Payment Terms">
                  <input className={FIN} placeholder={vendor?.paymentTerms ?? "Due on Receipt"} value={form.paymentTerms} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })} />
                </FormField>
              )}
              {currency !== "PHP" && (
                <FormField label={`Exchange Rate (1 ${currency})`} required error={action.at("fxRate")}>
                  <MoneyInput currency="₱" value={form.fxRate} onChange={(val) => setForm({ ...form, fxRate: val })} />
                </FormField>
              )}
              {bill && (
                <FormField
                  label="Landed Cost"
                  error={action.at("landedOn")}
                  className={currency !== "PHP" ? "sm:col-span-1" : "sm:col-span-2"}
                  hint={
                    landedOn
                      ? "Freight, customs, insurance or packaging for that order: allocated across stock goods until sold."
                      : undefined
                  }
                >
                  <select className={FIN} value={landedOn} onChange={(event) => setLandedOn(event.target.value)}>
                    <option value="">No: a bill of its own (rent, a utility, a service)</option>
                    {choices.receivedOrders.map((order) => (
                      <option key={order.id} value={order.id}>
                        Part of goods cost on {order.number} · {order.party} · {order.date}
                      </option>
                    ))}
                  </select>
                </FormField>
              )}
            </div>
          </FormCard>

          <ItemTable rows={rows} setRows={setRows} choices={choices} currency={currency} taxInclusive={form.taxInclusive} onTaxInclusiveChange={(v) => setForm({ ...form, taxInclusive: v })} />

          {bill && (
            <BirBillTaxSection
              draft={birTax.draft}
              setDraft={birTax.setDraft}
              subTotalCentavos={Math.round(subTotalCents * fxNum)}
              totalCentavos={Math.round(totalCents * fxNum)}
            />
          )}

          <FormCard title="Internal Notes" icon={<FileText size={15} />}>
            <FormField label="Notes">
              <textarea className={`${FAREA} h-20`} placeholder="Optional internal remarks about this bill" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </FormField>
          </FormCard>
        </FormCanvas>
      </OcrSplitLayout>
    </ZPage>
  );
}
export const NewBillPage = () => <StandalonePage kind="bill" />;
export const NewVendorCreditPage = () => <StandalonePage kind="vendor_credit" />;

// ------------------------------------------------------------------ Payments Made

/** The vendor's bills with money owed, oldest first. */
function useOpenBills(partyId: number | null, kind: "bill" | "invoice" = "bill") {
  return useQuery({
    queryKey: ["books", kind, "open", partyId],
    enabled: Boolean(partyId),
    queryFn: async () => {
      const list = await api<BookList>(`/api/books/${kind}?party=${partyId}&perPage=200&sort=date&dir=asc`);
      // The CRM's own invoices (ids below zero) take payments on the order line.
      return list.rows.filter((row) => row.id > 0 && row.balance > 0 && !["void", "draft", "pending_approval"].includes(row.status));
    },
  });
}

function BillsTable({ bills, amounts, setAmounts, error, sales }: { bills: BookList["rows"]; amounts: Record<number, string>; setAmounts: (next: Record<number, string>) => void; error?: (at: number) => string | undefined; sales?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[680px] text-[13px]">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-500 uppercase">
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-2 py-2 font-medium">{sales ? "Invoice Number" : "Bill#"}</th>
            <th className="px-2 py-2 font-medium">{sales ? "Order Number" : "PO#"}</th>
            <th className="px-2 py-2 text-right font-medium">{sales ? "Invoice Amount" : "Bill Amount"}</th>
            <th className="px-2 py-2 text-right font-medium">Amount Due</th>
            <th className="w-44 px-3 py-2 text-right font-medium">Payment</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {bills.map((bill, at) => (
            <tr key={bill.id} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5">
                <div>{zDate(bill.date)}</div>
                {bill.dueDate && <div className="text-[11px] text-slate-500">Due {zDate(bill.dueDate)}</div>}
              </td>
              <td className="px-2 py-2.5 font-medium text-slate-900">{bill.number}</td>
              <td className="px-2 py-2.5 text-slate-600">{(sales ? bill.linked : bill.reference) ?? ""}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{zMoney(bill.total, bill.currency)}</td>
              <td className="px-2 py-2.5 text-right font-medium text-slate-900 tabular-nums">{zMoney(bill.balance, "")}</td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <input className={`${FIN} text-right tabular-nums`} placeholder="0.00" inputMode="decimal" value={amounts[bill.id] ?? ""} onChange={(event) => setAmounts({ ...amounts, [bill.id]: event.target.value })} />
                  <button
                    type="button"
                    onClick={() => setAmounts({ ...amounts, [bill.id]: (bill.balance / 100).toFixed(2) })}
                    className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-brand-dark hover:bg-brand-tint"
                  >
                    Full
                  </button>
                </div>
                {error?.(at) && <div className="mt-1 text-[11px] text-rose-700">{error(at)}</div>}
              </td>
            </tr>
          ))}
          {!bills.length && (
            <tr>
              <td colSpan={6}>
                {sales ? (
                  <EmptyState art={<NoInvoicesArt size={72} />} title="There are no earlier unpaid invoices for this customer.">
                    Their invoices with money still owed show here, oldest first.
                  </EmptyState>
                ) : (
                  <EmptyState art={<NoInvoicesArt size={72} />} title="There are no unpaid bills for this vendor.">
                    Their bills with money still owed show here, oldest first.
                  </EmptyState>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function NewPaymentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const [vendorId, setVendorId] = useState<number | null>(Number(params.get("vendor")) || null);
  const [form, setForm] = useState({ amount: "", bankCharges: "", date: "", mode: "", paidThrough: "", reference: "", notes: "" });
  const forBill = Number(params.get("bill")) || null;
  const bills = useOpenBills(vendorId).data ?? [];
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const scan = useOcrScan("payment_slip", (res) => {
    if (res.party.id) setVendorId(res.party.id);
    setForm((prev) => ({
      ...prev,
      amount: res.totalCentavos ? (res.totalCentavos / 100).toFixed(2) : prev.amount,
      date: res.docDate ?? prev.date,
      mode: res.paymentMethod === "ewallet" ? "GCash" : res.paymentMethod === "bank" ? "Bank Transfer" : res.paymentMethod === "check" ? "Check" : res.paymentMethod === "cash" ? "Cash" : prev.mode,
      paidThrough: res.moneyAccountGuess ?? prev.paidThrough,
      reference: res.reference ?? prev.reference,
    }));
  });
  const picked = useMemo(() => {
    const out = { ...amounts };
    const bill = bills.find((b) => b.id === forBill);
    if (bill && out[bill.id] === undefined) out[bill.id] = (bill.balance / 100).toFixed(2);
    return out;
  }, [amounts, bills, forBill]);
  if (!choices) return <p className="p-6 text-slate-500">Loading…</p>;
  const used = bills.reduce((sum, bill) => sum + Math.round((Number(picked[bill.id]) || 0) * 100), 0);
  const paid = form.amount ? Math.round(Number(form.amount) * 100) : used;
  return (
    <ZPage
      title="Bill Payment"
      onClose={() => navigate("/books/paymentsmade")}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const shown = bills.filter((bill) => Number(picked[bill.id]) > 0);
                const made = await api<{ id: number }>("/api/books/vendor_payment/new", {
                  body: {
                    supplierId: vendorId ?? 0,
                    date: form.date || choices.today,
                    amount: paid,
                    bankCharges: form.bankCharges ? Math.round(Number(form.bankCharges) * 100) : 0,
                    mode: form.mode || null,
                    paidThrough: form.paidThrough || null,
                    reference: form.reference || null,
                    notes: form.notes || null,
                    bills: shown.map((bill) => ({ billId: bill.id, amount: Math.round(Number(picked[bill.id]) * 100) })),
                  },
                });
                if (scan.file) await uploadBookAttachment("vendor_payment", made.id, scan.file).catch(() => {});
                await queries.invalidateQueries({ queryKey: ["books"] });
                navigate(`/books/paymentsmade/${made.id}`);
              })
            }
          >
            Save as Paid
          </Primary>
          <Plain onClick={() => navigate("/books/paymentsmade")}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">{choices.next.payment}</span>
        </>
      }
    >
      <OcrSplitLayout scan={scan}>
        <FormCanvas size="wide">
          <OcrScanBar scan={scan} title="Smart Scan Bank Transfer / Check Voucher" flush />
          <Problem message={action.problem?.message} />

          <FormCard title="Payment Details" subtitle="Vendor, payment source, mode, and deposit reference" icon={<CreditCard size={15} />}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Vendor Name" required error={action.at("supplierId")} className="sm:col-span-2">
                <VendorPick choices={choices} value={vendorId} onChange={setVendorId} ocrParty={scan.result?.party} />
              </FormField>
              <FormField label="Payment #" required>
                <input className={FIN} disabled value={choices.next.payment} />
              </FormField>
              <FormField label="Payment Made" required error={action.at("amount")}>
                <MoneyInput placeholder={(used / 100).toFixed(2)} value={form.amount} onChange={(val) => setForm({ ...form, amount: val })} />
              </FormField>
              <FormField label="Bank Charges (optional)">
                <MoneyInput placeholder="0.00" value={form.bankCharges} onChange={(val) => setForm({ ...form, bankCharges: val })} />
              </FormField>
              <FormField label="Payment Date" required error={action.at("date")}>
                <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </FormField>
              <FormField label="Payment Mode">
                <input className={FIN} list="book-modes" placeholder="Bank Transfer" value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })} />
                <datalist id="book-modes">
                  {choices.modes.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </FormField>
              <FormField label="Paid Through">
                <input className={FIN} list="book-paid-through" placeholder="Select bank or cash account" value={form.paidThrough} onChange={(event) => setForm({ ...form, paidThrough: event.target.value })} />
                <datalist id="book-paid-through">
                  {choices.paidThrough.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </FormField>
              <FormField label="Reference#" className="sm:col-span-2">
                <input className={FIN} placeholder="Check #, InstaPay, or bank slip reference" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </FormField>
            </div>
          </FormCard>

          <FormCard title="Apply to Unpaid Bills" subtitle="Allocate how much of this payment settles each open bill" icon={<FileText size={15} />}>
            <BillsTable bills={bills} amounts={picked} setAmounts={setAmounts} error={(at) => action.at(`bills.${at}.amount`)} />
            <div className="mt-4 grid gap-4 md:grid-cols-[1fr_320px]">
              <FormField label="Notes (Internal use, not visible to vendor)">
                <textarea className={`${FAREA} h-20`} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
              </FormField>
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-[13px] tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Amount Paid</span>
                  <span className="font-medium text-slate-900">{zMoney(paid, "")}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Applied to Bills</span>
                  <span className="font-medium text-slate-900">{zMoney(used, "")}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <span>Amount in Excess</span>
                  <span>{zMoney(Math.max(0, paid - used), "")}</span>
                </div>
              </div>
            </div>
          </FormCard>
        </FormCanvas>
      </OcrSplitLayout>
    </ZPage>
  );
}

/** "Apply to Bills": a vendor credit's or a payment's unused amount put on the vendor's bills. */
export function ApplyToBills({ doc, onDone }: { doc: BookDoc; onDone: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const sales = doc.kind === "credit_note" || doc.kind === "customer_payment";
  const bills = useOpenBills(sales ? doc.partyId : (doc.vendor?.id ?? null), sales ? "invoice" : "bill").data ?? [];
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const used = bills.reduce((sum, bill) => sum + Math.round((Number(amounts[bill.id]) || 0) * 100), 0);
  return (
    <div className="mx-auto max-w-[820px] rounded-md border border-brand p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">Apply credits to {sales ? "invoices" : "bills"} · {zMoney(doc.unused ?? doc.balance, doc.currency)} available</span>
        <button type="button" aria-label="Close" onClick={onDone} className="text-slate-500">
          <X size={16} />
        </button>
      </div>
      {action.problem && <div className="mb-2 text-bad">{action.problem.message}</div>}
      <BillsTable bills={bills} amounts={amounts} setAmounts={setAmounts} sales={sales} />
      <div className="mt-3 flex items-center justify-end gap-3">
        <span>Amount to credit: {zMoney(used, "")}</span>
        <Primary
          disabled={action.busy || !used}
          onClick={() =>
            void action.run(async () => {
              await api(`/api/books/${doc.kind}/${doc.id}/apply`, {
                body: { date: choices?.today, bills: bills.filter((b) => Number(amounts[b.id]) > 0).map((b) => ({ billId: b.id, amount: Math.round(Number(amounts[b.id]) * 100) })) },
              });
              await queries.invalidateQueries({ queryKey: ["books"] });
              onDone();
            })
          }
        >
          Save
        </Primary>
      </div>
    </div>
  );
}

/** Void: the document stays, its money stops counting; the reason is kept. */
export function VoidBox({ doc, onDone }: { doc: BookDoc; onDone: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [reason, setReason] = useState("");
  return (
    <div className="mx-auto max-w-[820px] rounded-md border border-warn p-4">
      <div className="mb-2 font-medium">
        Void {doc.number}? It stays in the books, marked void{doc.kind !== "bill" ? `; what it put on ${doc.kind === "customer_payment" || doc.kind === "credit_note" ? "invoices" : "bills"} goes back onto them` : ""}.
      </div>
      <input className={ZIN} placeholder="Why" value={reason} onChange={(event) => setReason(event.target.value)} />
      {action.problem && <div className="mt-2 text-bad">{action.problem.message}</div>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={action.busy || !reason.trim()}
          onClick={() =>
            void action.run(async () => {
              await api(`/api/books/${doc.kind}/${doc.id}/void`, { body: { reason } });
              await queries.invalidateQueries({ queryKey: ["books"] });
              onDone();
            })
          }
          className={`${ZBTN} bg-warn text-white disabled:opacity-50`}
        >
          Void
        </button>
        <Plain onClick={onDone}>Cancel</Plain>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ New Vendor

type VendorDup = { id: number; name: string; company: string | null; tin: string | null; reason: string; strong: boolean };

export type VendorFormValues = {
  name: string;
  company: string;
  email: string;
  phone: string;
  mobile: string;
  website: string;
  currency: string;
  paymentTerms: string;
  tin: string;
  country: string;
  billingAddress: string;
  shippingAddress: string;
};

const EMPTY_VENDOR: VendorFormValues = {
  name: "",
  company: "",
  email: "",
  phone: "",
  mobile: "",
  website: "",
  currency: "PHP",
  paymentTerms: "Due on Receipt",
  tin: "",
  country: "Philippines",
  billingAddress: "",
  shippingAddress: "",
};

export function VendorForm({
  vendorId = null,
  initial,
  title = "New Vendor",
  onCancel,
  onSaved,
}: {
  vendorId?: number | null;
  initial?: Partial<VendorFormValues>;
  title?: string;
  onCancel: () => void;
  onSaved: (id: number) => void | Promise<void>;
}) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState<VendorFormValues>({ ...EMPTY_VENDOR, ...initial });
  const [dups, setDups] = useState<VendorDup[]>([]);
  const [force, setForce] = useState(false);

  useEffect(() => {
    const n = form.name.trim();
    const t = form.tin.trim();
    if (n.length < 2 && t.replace(/\D/g, "").length < 9) {
      setDups([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ name: n });
      if (t) qs.set("tin", t);
      if (vendorId) qs.set("excludeId", String(vendorId));
      api<VendorDup[]>(`/api/books/vendors/duplicates?${qs.toString()}`).then(setDups).catch(() => setDups([]));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [form.name, form.tin, vendorId]);

  const hasExact = dups.some((d) => d.reason === "exact_name");
  const hasStrong = dups.some((d) => d.strong && d.reason !== "exact_name");

  return (
    <ZPage
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Primary
            disabled={action.busy || hasExact || (hasStrong && !force)}
            onClick={() =>
              void action.run(async () => {
                const body = { ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v || null])), ...(force ? { force: true } : {}) };
                const path = vendorId ? `/api/books/vendors/${vendorId}` : "/api/books/vendors";
                const made = await api<{ id: number }>(path, { body });
                await queries.invalidateQueries({ queryKey: ["books"] });
                await onSaved(made.id);
              })
            }
          >
            {vendorId ? "Save Changes" : "Save Vendor"}
          </Primary>
          <Plain onClick={onCancel}>Cancel</Plain>
        </>
      }
    >
      <FormCanvas size="compact">
        <Problem message={action.problem?.message} />
        <FormCard title="Vendor Identity & BIR TIN" subtitle="Checked live against existing suppliers to prevent double entries" icon={<Building2 size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Vendor Display Name" required error={action.at("name")} className="sm:col-span-2">
              <input className={FIN} placeholder="e.g. DHL Express (Philippines) Corp." value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setForce(false); }} />
            </FormField>
            <FormField label="Legal / Company Name" error={action.at("company")}>
              <input className={FIN} placeholder="Registered BIR name" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            </FormField>
            <FormField label="BIR TIN" error={action.at("tin")}>
              <input className={FIN} placeholder="000-000-000-000" value={form.tin} onChange={(e) => { setForm({ ...form, tin: e.target.value }); setForce(false); }} />
            </FormField>
            <FormField label="Currency" error={action.at("currency")}>
              <select className={FIN} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="PHP">PHP — Philippine Peso</option>
                <option value="USD">USD — US Dollar</option>
                <option value="SGD">SGD — Singapore Dollar</option>
                <option value="EUR">EUR — Euro</option>
              </select>
            </FormField>
            <FormField label="Payment Terms" error={action.at("paymentTerms")}>
              <input className={FIN} placeholder="Due on Receipt, Net 30…" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
            </FormField>
          </div>

          {dups.length > 0 && (
            <div className={`mt-4 rounded-xl border p-3 text-[12.5px] ${hasExact || hasStrong ? "border-rose-200 bg-rose-50 text-rose-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert size={15} />
                {hasExact ? "This vendor name already exists in your directory." : "Double-entry guard: similar existing vendor found"}
              </div>
              <ul className="mt-2 space-y-1.5">
                {dups.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/90 px-3 py-1.5">
                    <span>
                      <b>{d.name}</b>
                      {d.tin ? ` · TIN ${d.tin}` : ""}
                      <span className="ml-1.5 text-[11px] uppercase text-slate-500">({d.reason.replace("_", " ")})</span>
                    </span>
                    <button type="button" onClick={() => navigate(`/books/vendors/${d.id}`)} className="text-[12px] font-medium text-brand-dark hover:underline">
                      Open existing →
                    </button>
                  </li>
                ))}
              </ul>
              {!hasExact && hasStrong && (
                <label className="mt-2.5 flex items-center gap-2 text-[12px]">
                  <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                  <span>Confirmed: this is a separate vendor entity, not a double entry.</span>
                </label>
              )}
            </div>
          )}
        </FormCard>

        <FormCard title="Contact Information" subtitle="Primary email and phone numbers for AP coordination" icon={<Phone size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Vendor Email" error={action.at("email")}>
              <input type="email" className={FIN} placeholder="billing@vendor.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Work Phone" error={action.at("phone")}>
              <input className={FIN} placeholder="(02) 8xxx-xxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </FormField>
            <FormField label="Mobile" error={action.at("mobile")}>
              <input className={FIN} placeholder="+63 9xx xxx xxxx" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
            </FormField>
            <FormField label="Website" error={action.at("website")}>
              <input className={FIN} placeholder="https://" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </FormField>
          </div>
        </FormCard>

        <FormCard title="Addresses" subtitle="Registered business & shipping addresses" icon={<MapPin size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Country" className="sm:col-span-2" error={action.at("country")}>
              <input className={FIN} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </FormField>
            <FormField label="Billing Address">
              <textarea className={`${FAREA} h-20`} value={form.billingAddress} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} />
            </FormField>
            <FormField label="Shipping Address">
              <textarea className={`${FAREA} h-20`} value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} />
            </FormField>
          </div>
        </FormCard>
      </FormCanvas>
    </ZPage>
  );
}

export function NewVendorPage() {
  const navigate = useNavigate();
  return (
    <VendorForm
      title="New Vendor"
      onCancel={() => navigate("/books/vendors")}
      onSaved={(id) => navigate(`/books/vendors/${id}`)}
    />
  );
}

// ------------------------------------------------------------------ Payments Received (on Zoho's invoices)

/** A customer found by typing (there are tens of thousands). */
function CustomerPick({ value, onChange }: { value: { id: number; name: string } | null; onChange: (customer: { id: number; name: string } | null) => void }) {
  const [text, setText] = useState(value?.name ?? "");
  const found = useQuery({
    queryKey: ["books", "customers", "pick", text],
    enabled: text.trim().length >= 2 && text !== value?.name,
    queryFn: () => api<{ rows: { id: number; name: string; kind: string; receivables: number }[] }>(`/api/books/customers?q=${encodeURIComponent(text.trim())}&perPage=10`),
  }).data;
  return (
    <div className="relative">
      <input
        className={ZIN}
        placeholder="Type the customer's name"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(null);
        }}
      />
      {found && text !== value?.name && found.rows.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {found.rows.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="flex w-full justify-between px-3 py-1.5 text-left hover:bg-brand hover:text-white"
                onClick={() => {
                  setText(c.name);
                  onChange({ id: c.id, name: c.name });
                }}
              >
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 pl-2 text-[11px] opacity-70">{c.kind} · {zMoney(c.receivables)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NewReceiptPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const choices = useChoices().data;
  const forInvoice = Number(params.get("invoice")) || null;
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(params.get("customer") ? { id: Number(params.get("customer")), name: params.get("name") ?? "" } : null);
  const [form, setForm] = useState({ amount: "", date: "", mode: "", depositTo: "", reference: "", notes: "" });
  const invoices = useOpenBills(customer?.id ?? null, "invoice").data ?? [];
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const picked = useMemo(() => {
    const out = { ...amounts };
    const invoice = invoices.find((b) => b.id === forInvoice);
    if (invoice && out[invoice.id] === undefined) out[invoice.id] = (invoice.balance / 100).toFixed(2);
    return out;
  }, [amounts, invoices, forInvoice]);
  if (!choices) return <p className="p-6 text-slate-500">Loading…</p>;
  const used = invoices.reduce((sum, bill) => sum + Math.round((Number(picked[bill.id]) || 0) * 100), 0);
  const paid = form.amount ? Math.round(Number(form.amount) * 100) : used;
  return (
    <ZPage
      title="Record Payment"
      onClose={() => navigate("/books/paymentsreceived")}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>("/api/books/customer_payment/new", {
                  body: {
                    customerId: customer?.id ?? 0,
                    date: form.date || choices.today,
                    amount: paid,
                    mode: form.mode || null,
                    depositTo: form.depositTo || null,
                    reference: form.reference || null,
                    notes: form.notes || null,
                    invoices: invoices.filter((b) => Number(picked[b.id]) > 0).map((b) => ({ billId: b.id, amount: Math.round(Number(picked[b.id]) * 100) })),
                  },
                });
                await queries.invalidateQueries({ queryKey: ["books"] });
                navigate(`/books/paymentsreceived/${made.id}`);
              })
            }
          >
            Save as Paid
          </Primary>
          <Plain onClick={() => navigate("/books/paymentsreceived")}>Cancel</Plain>
        </>
      }
    >
      <FormCanvas size="wide">
        <Problem message={action.problem?.message} />
        <FormCard title="Customer & Payment Details" subtitle="Record an invoice collection from a customer on the books" icon={<CreditCard size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField label="Customer Name" required error={action.at("customerId")} className="sm:col-span-2">
              <CustomerPick value={customer} onChange={setCustomer} />
            </FormField>
            <FormField label="Amount Received" required error={action.at("amount")}>
              <MoneyInput placeholder={(used / 100).toFixed(2)} value={form.amount} onChange={(val) => setForm({ ...form, amount: val })} />
            </FormField>
            <FormField label="Payment Date" required error={action.at("date")}>
              <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
            </FormField>
            <FormField label="Payment Mode">
              <input className={FIN} list="book-modes-in" placeholder="Bank Transfer" value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })} />
              <datalist id="book-modes-in">
                {["Bank Transfer", "Bank Remittance", "Cash", "Check", "GCash", "Credit Card"].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </FormField>
            <FormField label="Deposit To">
              <input className={FIN} list="book-deposit-to" placeholder="Bank or cash account" value={form.depositTo} onChange={(event) => setForm({ ...form, depositTo: event.target.value })} />
              <datalist id="book-deposit-to">
                {choices.paidThrough.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </FormField>
            <FormField label="Reference#" className="sm:col-span-2 lg:col-span-3">
              <input className={FIN} placeholder="InstaPay, PESONet, check, or slip #" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
            </FormField>
          </div>
        </FormCard>

        <FormCard
          title="Apply to Open Invoices"
          subtitle="Invoices made on the CRM's order line take payments there (Finance → the invoice)."
          icon={<FileText size={15} />}
        >
          <BillsTable bills={invoices} amounts={picked} setAmounts={setAmounts} sales error={(at) => action.at(`bills.${at}.amount`)} />
          <div className="mt-4 grid gap-4 md:grid-cols-[1fr_320px]">
            <FormField label="Notes (Internal remarks)">
              <textarea className={`${FAREA} h-20`} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </FormField>
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-[13px] tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Amount Received</span>
                <span className="font-medium text-slate-900">{zMoney(paid, "")}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Applied to Invoices</span>
                <span className="font-medium text-slate-900">{zMoney(used, "")}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                <span>Amount in Excess</span>
                <span>{zMoney(Math.max(0, paid - used), "")}</span>
              </div>
            </div>
          </div>
        </FormCard>
      </FormCanvas>
    </ZPage>
  );
}
