// Writing the books, drawn as Zoho Books draws its forms (docs/BOOKS-PLAN.md A and B): Record Expense
// (with Zoho's Cost Centre, Type, PIC, Department, Voucher, OR Number), New Journal (debits and
// credits, Difference, Save as Draft / Save and Publish, Reverse Journal Date), Transfer Fund,
// Deposit, New Credit Note, a refund, Transaction Locking and a new account.

import type { BookDoc, BookLocks, LedgerChoices, LockModule } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, BookOpen, Calendar, Lock, LockOpen, Plus, Receipt, Scale, Tag, Trash2, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { Problem as Refused, useAction } from "../ui";
import { Plain, Primary, ZIN, ZPage } from "./forms";
import { FAREA, FIN, FormCanvas, FormCard, FormField, MoneyInput, Segmented } from "./form-kit";
import { LEDGER_ROLES, zDate, zMoney } from "./kinds";
import { BirBillTaxSection, useBirTaxDraft } from "./bir/tax-fields";
import { OcrScanBar, OcrSplitLayout, uploadBookAttachment, useOcrScan } from "../ocr/scan-panel";
import { VendorPicker } from "./vendor-picker";

export const useLedgerChoices = () =>
  useQuery({ queryKey: ["books", "ledger-choices"], queryFn: () => api<LedgerChoices>("/api/books-ledger-choices"), staleTime: 60_000 });
export const useMayLedger = () => LEDGER_ROLES.includes(useMe().data?.role ?? "");
/** Who writes the books: Finance alone (PLAN 35); the CEO and the Admin read them. */
export const useMayWriteLedger = () => useMe().data?.role === "finance";

/** "1,234.50" typed → centavos (0 when blank or not a number). */
const cents = (text: string) => {
  const value = Number(text.replace(/,/g, ""));
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
};
const Problem = ({ message }: { message?: string | null }) => (
  <Refused message={message} className="scroll-my-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-medium text-rose-800" />
);

function Select({ value, onChange, options, placeholder }: { value: string; onChange: (value: string) => void; options: string[]; placeholder: string }) {
  return (
    <select className={ZIN} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

/** Accounts grouped by type, as Zoho's account picker groups them. */
function AccountSelect({ choices, value, onChange, money, placeholder = "Select an account" }: { choices: LedgerChoices; value: string; onChange: (value: string) => void; money?: boolean; placeholder?: string }) {
  const list = money ? choices.accounts.filter((a) => choices.moneyAccounts.some((m) => m.name === a.name)) : choices.accounts;
  const groups = new Map<string, string[]>();
  for (const account of list) groups.set(account.type, [...(groups.get(account.type) ?? []), account.name]);
  return (
    <select className={ZIN} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {[...groups].map(([type, names]) => (
        <optgroup key={type} label={type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}>
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function useDone(list: string) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  return async (id: number) => {
    await queries.invalidateQueries({ queryKey: ["books"] });
    navigate(`/books/${list}/${id}`);
  };
}

function Loading({ children }: { children?: ReactNode }) {
  return <p className="p-6 text-slate-500">{children ?? "Loading…"}</p>;
}

// ------------------------------------------------------------------ Record Expense

export function NewExpensePage() {
  const navigate = useNavigate();
  const action = useAction();
  const done = useDone("expenses");
  const choices = useLedgerChoices().data;
  const [itemize, setItemize] = useState(false);
  const [rows, setRows] = useState([{ account: "", amount: "", description: "", taxId: "" }]);
  const [form, setForm] = useState({
    date: "",
    paidThrough: "",
    taxInclusive: true,
    reference: "",
    notes: "",
    costCentre: "",
    voucher: "",
    orNumber: "",
    type: "Goods",
    pic: "",
    department: "",
    supplierId: "",
  });
  const pickedSupplier = choices?.vendors.find((v) => String(v.id) === form.supplierId);
  const birTax = useBirTaxDraft("services", pickedSupplier?.name ?? null, pickedSupplier);
  const scan = useOcrScan("expense", (res) => {
    const isVoucher = /\b(?:PETTY\s*CASH\s*VOUCHER|PCV|VOUCHER)\b/i.test(res.rawText);
    setForm((prev) => ({
      ...prev,
      date: res.docDate ?? prev.date,
      voucher: isVoucher && res.docNumber ? res.docNumber : prev.voucher,
      orNumber: !isVoucher && res.docNumber ? res.docNumber : prev.orNumber,
      reference: res.reference ?? prev.reference,
      paidThrough: res.moneyAccountGuess ?? prev.paidThrough,
      supplierId: res.party.id ? String(res.party.id) : prev.supplierId,
      notes: prev.notes || (res.party.name && !res.party.id ? `Payee / Vendor: ${res.party.name}` : prev.notes),
    }));
    if (res.lines.length > 1) {
      setItemize(true);
      setRows(
        res.lines.map((l) => {
          const rowCentavos =
            form.taxInclusive && res.vatKind === "vat" && !res.isPartialVat && l.taxPct > 0
              ? Math.round((l.amountCentavos * (100 + l.taxPct)) / 100)
              : l.amountCentavos;
          const matchedTax =
            l.taxPct > 0
              ? choices?.taxes.find((t) => Math.abs(t.pct - l.taxPct) < 0.01)
              : null;
          return {
            account: l.accountGuess ?? "",
            amount: rowCentavos > 0 ? (rowCentavos / 100).toFixed(2) : "",
            description: l.description ?? "",
            taxId: matchedTax ? String(matchedTax.id) : "",
          };
        }),
      );
    } else {
      const amt = res.totalCentavos ?? res.lines[0]?.amountCentavos;
      if (amt || res.lines[0]?.accountGuess) {
        setRows((prev) => [
          {
            account: res.lines[0]?.accountGuess ?? prev[0]?.account ?? "",
            amount: amt ? (amt / 100).toFixed(2) : (prev[0]?.amount ?? ""),
            description: res.lines[0]?.description ?? (prev[0]?.description ?? ""),
            taxId: res.vatKind === "vat" && !res.isPartialVat ? String(choices?.taxes.find((t) => t.pct === 12)?.id ?? "") : (prev[0]?.taxId ?? ""),
          },
          ...prev.slice(1),
        ]);
      }
    }
    birTax.setDraft((prev) => ({
      ...prev,
      supplierOrigin: res.supplierOrigin,
      originTouched: false,
      vatKind: res.vatKind ?? prev.vatKind,
      manualVat: res.isPartialVat && res.vatCentavos ? (res.vatCentavos / 100).toFixed(2) : prev.manualVat,
      purchaseType: res.purchaseType ?? prev.purchaseType,
      atcCode: res.atcCode ?? prev.atcCode,
    }));
  });
  if (!choices) return <Loading />;
  const shown = itemize ? rows : rows.slice(0, 1);
  const subTotal = shown.reduce((sum, row) => {
    const amount = cents(row.amount);
    const tax = choices.taxes.find((t) => String(t.id) === row.taxId);
    const taxAmt = tax ? Math.round(form.taxInclusive ? (amount * tax.pct) / (100 + tax.pct) : (amount * tax.pct) / 100) : 0;
    return sum + amount - (form.taxInclusive ? taxAmt : 0);
  }, 0);
  const total = shown.reduce((sum, row) => {
    const amount = cents(row.amount);
    const tax = choices.taxes.find((t) => String(t.id) === row.taxId);
    return sum + amount + (tax && !form.taxInclusive ? Math.round((amount * tax.pct) / 100) : 0);
  }, 0);
  const set = (key: keyof typeof form, value: string | boolean) => setForm({ ...form, [key]: value });
  const setRow = (at: number, key: string, value: string) => setRows(rows.map((row, i) => (i === at ? { ...row, [key]: value } : row)));
  return (
    <ZPage
      title="Record Expense"
      onClose={() => navigate("/books/expenses")}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>("/api/books/expense/new", {
                  body: {
                    date: form.date || choices.today,
                    lines: shown.map((row) => ({ account: row.account, amount: cents(row.amount), description: row.description || null, taxId: row.taxId ? Number(row.taxId) : null })),
                    taxInclusive: form.taxInclusive,
                    paidThrough: form.paidThrough,
                    supplierId: form.supplierId ? Number(form.supplierId) : null,
                    reference: form.reference || null,
                    notes: form.notes || null,
                    costCentre: form.costCentre,
                    type: form.type,
                    department: form.department,
                    pic: form.pic,
                    voucher: form.voucher || null,
                    orNumber: form.orNumber || null,
                    birTax: birTax.toPayload(subTotal, total),
                  },
                });
                if (scan.file) await uploadBookAttachment("expense", made.id, scan.file).catch(() => {});
                await done(made.id);
              })
            }
          >
            Save
          </Primary>
          <Plain onClick={() => navigate("/books/expenses")}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">Expense# {choices.next.expense}</span>
        </>
      }
    >
      <OcrSplitLayout scan={scan}>
        <FormCanvas size="wide">
          <OcrScanBar scan={scan} flush />
          <Problem message={action.problem?.message} />

          <FormCard title="Payment & Vendor" subtitle="Date, paid-through bank or cash account, and tax treatment" icon={<Receipt size={15} />}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Date" required error={action.at("date")}>
                <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => set("date", event.target.value)} />
              </FormField>
              <FormField label="Paid Through" required error={action.at("paidThrough")}>
                <AccountSelect choices={choices} money value={form.paidThrough} onChange={(value) => set("paidThrough", value)} />
              </FormField>
              <FormField label="Amount Tax Mode">
                <Segmented
                  value={form.taxInclusive}
                  onChange={(v) => set("taxInclusive", v)}
                  options={[
                    { value: true, label: "Tax Inclusive" },
                    { value: false, label: "Tax Exclusive" },
                  ]}
                />
              </FormField>
              <FormField label="Vendor" error={action.at("supplierId")} className="sm:col-span-2">
                <VendorPicker
                  vendors={choices.vendors}
                  value={form.supplierId ? Number(form.supplierId) : null}
                  onChange={(id) => {
                    set("supplierId", id ? String(id) : "");
                    const defAcct = id ? choices.vendors.find((v) => v.id === id)?.defaultAccount : null;
                    if (defAcct) {
                      setRows((prev) => prev.map((r, i) => (i === 0 && !r.account.trim() ? { ...r, account: defAcct } : r)));
                    }
                  }}
                  ocrParty={scan.result?.party}
                  inputClassName={FIN}
                  placeholder="Select or add vendor"
                />
              </FormField>
              <FormField label="Reference#">
                <input className={FIN} placeholder="Ref, plate, or slip #" value={form.reference} onChange={(event) => set("reference", event.target.value)} />
              </FormField>
            </div>
          </FormCard>

          <FormCard
            title="Expense Amount & Line Items"
            subtitle={itemize ? "Assign each receipt/voucher line to its own expense account" : "Record one account & amount, or switch to Itemized Rows for mixed receipts"}
            icon={<Tag size={15} />}
            aside={
              <div className="flex items-center gap-2">
                <Segmented
                  value={itemize}
                  onChange={(v) => setItemize(v)}
                  options={[
                    { value: false, label: "Single Entry" },
                    { value: true, label: `Itemized (${rows.length})` },
                  ]}
                />
              </div>
            }
          >
            {!itemize ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Expense Account" required error={action.at("lines.0.account")}>
                  <AccountSelect choices={choices} value={rows[0]?.account ?? ""} onChange={(value) => setRow(0, "account", value)} />
                </FormField>
                <FormField label="Amount" required error={action.at("lines.0.amount")}>
                  <MoneyInput value={rows[0]?.amount ?? ""} onChange={(val) => setRow(0, "amount", val)} />
                </FormField>
                <FormField label="VAT / Tax" error={action.at("lines.0.taxId")}>
                  <select className={FIN} value={rows[0]?.taxId ?? ""} onChange={(event) => setRow(0, "taxId", event.target.value)}>
                    <option value="">No tax</option>
                    {choices.taxes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} [{t.pct}%]
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[660px] text-[13px]">
                    <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase">
                      <tr>
                        <th className="w-[230px] px-3 py-2 text-left font-medium">Expense Account</th>
                        <th className="px-2 py-2 text-left font-medium">Particulars / Notes</th>
                        <th className="w-[155px] px-2 py-2 text-left font-medium">Tax</th>
                        <th className="w-[145px] px-3 py-2 text-right font-medium">Amount (₱)</th>
                        <th className="w-9" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row, at) => (
                        <tr key={at} className="hover:bg-slate-50/60">
                          <td className="p-2">
                            <AccountSelect choices={choices} value={row.account} onChange={(value) => setRow(at, "account", value)} />
                          </td>
                          <td className="p-2">
                            <input className={FIN} placeholder="Item description" value={row.description} onChange={(event) => setRow(at, "description", event.target.value)} />
                          </td>
                          <td className="p-2">
                            <select className={FIN} value={row.taxId} onChange={(event) => setRow(at, "taxId", event.target.value)}>
                              <option value="">No tax</option>
                              {choices.taxes.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name} [{t.pct}%]
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <input className={`${FIN} text-right tabular-nums`} placeholder="0.00" inputMode="decimal" value={row.amount} onChange={(event) => setRow(at, "amount", event.target.value)} />
                          </td>
                          <td className="p-2 text-center">
                            {rows.length > 1 && (
                              <button type="button" aria-label="Remove line" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setRows(rows.filter((_, i) => i !== at))}>
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4">
                  <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-brand-dark hover:bg-slate-50" onClick={() => setRows([...rows, { account: "", amount: "", description: "", taxId: "" }])}>
                    <Plus size={14} /> Add New Row
                  </button>
                  <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13px] tabular-nums">
                    <span className="text-slate-600">Sub Total: <b className="text-slate-900">{zMoney(subTotal)}</b></span>
                    <span className="font-semibold text-slate-900">Total: {zMoney(total)}</span>
                  </div>
                </div>
              </>
            )}
          </FormCard>

          <BirBillTaxSection draft={birTax.draft} setDraft={birTax.setDraft} subTotalCentavos={subTotal} totalCentavos={total} />

          <FormCard
            title="Internal Tracking & Voucher Metadata"
            subtitle="Required cost-centre, department, and person-in-charge tags"
            icon={<Users size={15} />}
            aside={<span className="rounded-md bg-slate-100 px-2.5 py-1 text-[13px] font-semibold text-slate-900 tabular-nums">Total: {zMoney(total)}</span>}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Cost Centre" required error={action.at("costCentre")}>
                <Select value={form.costCentre} onChange={(value) => set("costCentre", value)} options={choices.options["Cost Centre"] ?? []} placeholder="Select" />
              </FormField>
              <FormField label="Department" required error={action.at("department")}>
                <Select value={form.department} onChange={(value) => set("department", value)} options={choices.options.Department ?? []} placeholder="Select" />
              </FormField>
              <FormField label="Type" required error={action.at("type")}>
                <Select value={form.type} onChange={(value) => set("type", value)} options={choices.options.Type ?? []} placeholder="Select" />
              </FormField>
              <FormField label="PIC" required error={action.at("pic")}>
                <input className={FIN} list="pic-people" placeholder="Who is in charge" value={form.pic} onChange={(event) => set("pic", event.target.value)} />
                <datalist id="pic-people">
                  {choices.people.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </FormField>
              <FormField label="Voucher#">
                <input className={FIN} placeholder="PCV / voucher #" value={form.voucher} onChange={(event) => set("voucher", event.target.value)} />
              </FormField>
              <FormField label="OR Number">
                <input className={FIN} placeholder="Official Receipt / SI#" value={form.orNumber} onChange={(event) => set("orNumber", event.target.value)} />
              </FormField>
              <FormField label="Notes" className="sm:col-span-2 lg:col-span-3">
                <textarea className={`${FAREA} h-16`} placeholder="Additional expense notes or payee context" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
              </FormField>
            </div>
          </FormCard>
        </FormCanvas>
      </OcrSplitLayout>
    </ZPage>
  );
}

// ------------------------------------------------------------------ New Journal

export function NewJournalPage() {
  const navigate = useNavigate();
  const action = useAction();
  const done = useDone("journals");
  const choices = useLedgerChoices().data;
  const blank = { account: "", description: "", contact: "", debit: "", credit: "" };
  const [rows, setRows] = useState([blank, blank]);
  const [form, setForm] = useState({ date: "", reverseOn: "", number: "", reference: "", notes: "", department: "", company: "", pic: "" });
  if (!choices) return <Loading />;
  const debit = rows.reduce((sum, row) => sum + cents(row.debit), 0);
  const credit = rows.reduce((sum, row) => sum + cents(row.credit), 0);
  const diff = Math.abs(debit - credit);
  const balanced = debit === credit;
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const setRow = (at: number, key: string, value: string) => setRows(rows.map((row, i) => (i === at ? { ...row, [key]: value } : row)));
  const save = (publish: boolean) =>
    void action.run(async () => {
      const made = await api<{ id: number }>("/api/books/journal/new", {
        body: {
          date: form.date || choices.today,
          number: form.number || null,
          reference: form.reference || null,
          notes: form.notes,
          department: form.department,
          company: form.company,
          pic: form.pic || null,
          reverseOn: form.reverseOn || null,
          publish,
          lines: rows.map((row) => ({ account: row.account, description: row.description || null, contact: row.contact || null, debit: cents(row.debit), credit: cents(row.credit) })),
        },
      });
      await done(made.id);
    });
  return (
    <ZPage
      title="Manual Journal"
      onClose={() => navigate("/books/journals")}
      footer={
        <>
          <Primary disabled={action.busy} onClick={() => save(true)}>
            Save and Publish
          </Primary>
          <Plain disabled={action.busy} onClick={() => save(false)}>
            Save as Draft
          </Plain>
          <Plain onClick={() => navigate("/books/journals")}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">
            Journal# {form.number || choices.next.journal}
          </span>
        </>
      }
    >
      <FormCanvas size="wide">
        <Problem message={action.problem?.message} />
        <FormCard title="Journal Header" subtitle="Accounting period, company, and audit notes" icon={<BookOpen size={15} />}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label="Date" required error={action.at("date")}>
              <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => set("date", event.target.value)} />
            </FormField>
            <FormField label="Journal#" error={action.at("number")}>
              <input className={FIN} placeholder={choices.next.journal} value={form.number} onChange={(event) => set("number", event.target.value)} />
            </FormField>
            <FormField label="Reference#">
              <input className={FIN} placeholder="Optional ref" value={form.reference} onChange={(event) => set("reference", event.target.value)} />
            </FormField>
            <FormField label="Auto-Reverse Date" error={action.at("reverseOn")}>
              <input type="date" className={FIN} value={form.reverseOn} onChange={(event) => set("reverseOn", event.target.value)} />
            </FormField>
            <FormField label="Department" required error={action.at("department")}>
              <Select value={form.department} onChange={(value) => set("department", value)} options={choices.options.Department ?? []} placeholder="Select" />
            </FormField>
            <FormField label="Company" required error={action.at("company")}>
              <Select value={form.company} onChange={(value) => set("company", value)} options={choices.options.Company ?? []} placeholder="Select" />
            </FormField>
            <FormField label="PIC" className="sm:col-span-2">
              <input className={FIN} placeholder="Prepared / reviewed by" value={form.pic} onChange={(event) => set("pic", event.target.value)} />
            </FormField>
            <FormField label="Notes" required error={action.at("notes")} className="sm:col-span-2 lg:col-span-4">
              <textarea className={`${FAREA} h-16`} placeholder="Explain the reason for this journal adjustment" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
            </FormField>
          </div>
        </FormCard>

        <FormCard
          title="Journal Lines (Debits & Credits)"
          subtitle="Total debits must match total credits before publishing"
          icon={<Scale size={15} />}
          aside={
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums ${
                balanced ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
              }`}
            >
              {balanced ? `✓ Balanced · ${zMoney(debit)}` : `Out of balance by ${zMoney(diff)}`}
            </span>
          }
        >
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Account</th>
                  <th className="px-3 py-2 text-left font-medium">Description</th>
                  <th className="px-3 py-2 text-left font-medium">Contact</th>
                  <th className="px-3 py-2 text-right font-medium">Debit (₱)</th>
                  <th className="px-3 py-2 text-right font-medium">Credit (₱)</th>
                  <th className="w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, at) => (
                  <tr key={at} className="hover:bg-slate-50/60">
                    <td className="w-[260px] p-2">
                      <AccountSelect choices={choices} value={row.account} onChange={(value) => setRow(at, "account", value)} />
                    </td>
                    <td className="p-2">
                      <input className={FIN} placeholder="Line memo" value={row.description} onChange={(event) => setRow(at, "description", event.target.value)} />
                    </td>
                    <td className="w-[170px] p-2">
                      <input className={FIN} placeholder="Optional" value={row.contact} onChange={(event) => setRow(at, "contact", event.target.value)} />
                    </td>
                    <td className="w-[140px] p-2">
                      <input className={`${FIN} text-right tabular-nums`} placeholder="0.00" inputMode="decimal" value={row.debit} disabled={!!row.credit} onChange={(event) => setRow(at, "debit", event.target.value)} />
                    </td>
                    <td className="w-[140px] p-2">
                      <input className={`${FIN} text-right tabular-nums`} placeholder="0.00" inputMode="decimal" value={row.credit} disabled={!!row.debit} onChange={(event) => setRow(at, "credit", event.target.value)} />
                    </td>
                    <td className="p-2 text-center">
                      {rows.length > 2 && (
                        <button type="button" aria-label="Remove line" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setRows(rows.filter((_, i) => i !== at))}>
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
            <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-brand-dark hover:bg-slate-50" onClick={() => setRows([...rows, blank])}>
              <Plus size={14} /> Add New Row
            </button>
            <div className="grid w-full max-w-sm grid-cols-[1fr_auto_auto] gap-x-6 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-right text-[13px] tabular-nums">
              <span className="text-left font-medium text-slate-600">Sub Total (PHP)</span>
              <span className="font-medium text-slate-900">{zMoney(debit, "")}</span>
              <span className="font-medium text-slate-900">{zMoney(credit, "")}</span>
              <span className={`text-left font-semibold ${balanced ? "text-emerald-700" : "text-rose-700"}`}>Difference</span>
              <span className={`col-span-2 font-semibold ${balanced ? "text-emerald-700" : "text-rose-700"}`}>{zMoney(diff, "")}</span>
            </div>
          </div>
        </FormCard>
      </FormCanvas>
    </ZPage>
  );
}

// ------------------------------------------------------------------ Transfer Fund and Deposit

export function NewMovePage({ kind }: { kind: "transfer_fund" | "deposit" }) {
  const navigate = useNavigate();
  const action = useAction();
  const list = kind === "transfer_fund" ? "transfers" : "deposits";
  const done = useDone(list);
  const choices = useLedgerChoices().data;
  const [form, setForm] = useState({ date: "", from: "", to: "", amount: "", reference: "", notes: "", payer: "" });
  const scan = useOcrScan("payment_slip", (res) => {
    setForm((prev) => ({
      ...prev,
      date: res.docDate ?? prev.date,
      amount: res.totalCentavos ? (res.totalCentavos / 100).toFixed(2) : prev.amount,
      reference: res.reference ?? res.docNumber ?? prev.reference,
      to: res.moneyAccountGuess && !prev.to ? res.moneyAccountGuess : prev.to,
    }));
  });
  if (!choices) return <Loading />;
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const transfer = kind === "transfer_fund";
  const amountCentavos = cents(form.amount);
  const shownDate = form.date || choices.today;
  return (
    <ZPage
      title={transfer ? "Transfer Fund" : "Record Deposit"}
      onClose={() => navigate(`/books/${list}`)}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>(`/api/books/${kind}/new`, {
                  body: { date: form.date || choices.today, from: form.from, to: form.to, amount: cents(form.amount), reference: form.reference || null, notes: form.notes || null, payer: form.payer || null },
                });
                if (scan.file) await uploadBookAttachment(kind, made.id, scan.file).catch(() => {});
                await done(made.id);
              })
            }
          >
            {transfer ? "Record Transfer" : "Save Deposit"}
          </Primary>
          <Plain onClick={() => navigate(`/books/${list}`)}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">
            {transfer ? choices.next.transfer : choices.next.deposit}
          </span>
        </>
      }
    >
      <OcrSplitLayout scan={scan}>
        <FormCanvas size="compact">
          <OcrScanBar scan={scan} title={transfer ? "Smart Scan Transfer Slip (Optional)" : "Smart Scan Deposit Slip (Optional)"} compact />
          <Problem message={action.problem?.message} />

          <FormCard
            title={transfer ? "Account Movement" : "Deposit Accounts"}
            subtitle={transfer ? "Move money cleanly between two bank, wallet, or cash accounts" : "Select the income/equity source and the receiving bank or cash account"}
            icon={<ArrowLeftRight size={15} />}
          >
            <div className={transfer ? "grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]" : "grid gap-4 sm:grid-cols-2"}>
              <FormField
                label={transfer ? "From Account" : "Received From (Source Account)"}
                required
                error={action.at("from")}
                hint={!transfer ? "Other income, interest income, or owner's equity." : undefined}
              >
                <AccountSelect choices={choices} money={transfer} value={form.from} onChange={(value) => set("from", value)} />
              </FormField>

              {transfer && (
                <button
                  type="button"
                  title="Swap From & To accounts"
                  onClick={() => setForm((p) => ({ ...p, from: p.to, to: p.from }))}
                  className="mb-0.5 inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <ArrowLeftRight size={14} /> Swap
                </button>
              )}

              <FormField label={transfer ? "To Account" : "Deposit To"} required error={action.at("to")}>
                <AccountSelect choices={choices} money value={form.to} onChange={(value) => set("to", value)} />
              </FormField>
            </div>

            {(form.from || form.to || amountCentavos > 0) && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-lg border border-brand/20 bg-brand-tint/45 px-3 py-2 text-[12.5px] text-slate-700">
                <span className="font-semibold text-brand-dark">{amountCentavos > 0 ? zMoney(amountCentavos) : "₱0.00"}</span>
                <span>from</span>
                <span className="font-medium text-slate-900">{form.from || "Source account"}</span>
                <span>→</span>
                <span className="font-medium text-slate-900">{form.to || "Destination account"}</span>
                <span className="ml-auto text-[11.5px] text-slate-500">{zDate(shownDate)}</span>
              </div>
            )}
          </FormCard>

          <FormCard title="Transaction Details" subtitle="Amount, transfer date, and audit memo" icon={<Calendar size={15} />}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Amount" required error={action.at("amount")}>
                <MoneyInput value={form.amount} onChange={(value) => set("amount", value)} />
              </FormField>
              <FormField label="Date" required error={action.at("date")}>
                <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => set("date", event.target.value)} />
              </FormField>
              <FormField label="Reference#">
                <input className={FIN} placeholder="InstaPay, PESONet, check, or slip #" value={form.reference} onChange={(event) => set("reference", event.target.value)} />
              </FormField>
              {!transfer && (
                <FormField label="Received From (Payer)">
                  <input className={FIN} placeholder="Who sent the deposit" value={form.payer} onChange={(event) => set("payer", event.target.value)} />
                </FormField>
              )}
              <FormField label="Description / Memo" className="sm:col-span-2">
                <textarea className={`${FAREA} h-20`} placeholder="Optional internal memo for reconciliation" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
              </FormField>
            </div>
          </FormCard>
        </FormCanvas>
      </OcrSplitLayout>
    </ZPage>
  );
}
export const NewTransferPage = () => <NewMovePage kind="transfer_fund" />;
export const NewDepositPage = () => <NewMovePage kind="deposit" />;

// ------------------------------------------------------------------ New Credit Note

export function NewCreditNotePage() {
  const navigate = useNavigate();
  const action = useAction();
  const done = useDone("creditnotes");
  const choices = useLedgerChoices().data;
  const [customer, setCustomer] = useState<{ id: number; name: string } | null>(null);
  const [text, setText] = useState("");
  const blank = { itemName: "", account: "Sales", qty: "1", rate: "", taxId: "" };
  const [rows, setRows] = useState([blank]);
  const [form, setForm] = useState({ date: "", reference: "", reason: "", notes: "", taxInclusive: true });
  const found = useQuery({
    queryKey: ["books", "customers", "pick", text],
    enabled: text.trim().length >= 2 && text !== customer?.name,
    queryFn: () => api<{ rows: { id: number; name: string; kind: string }[] }>(`/api/books/customers?q=${encodeURIComponent(text.trim())}&perPage=10`),
  }).data;
  const scan = useOcrScan("credit_note", (res) => {
    if (res.party.id && res.party.name) {
      setCustomer({ id: res.party.id, name: res.party.name });
      setText(res.party.name);
    }
    setForm((prev) => ({
      ...prev,
      date: res.docDate ?? prev.date,
      reference: res.docNumber ?? res.reference ?? prev.reference,
    }));
    if (res.lines.length > 0) {
      const vatTaxId = String(choices?.taxes.find((t) => t.pct === 12)?.id ?? "");
      setRows(
        res.lines.map((l) => ({
          itemName: l.description,
          account: "Sales",
          qty: String(l.qty || 1),
          rate: (l.rateCentavos / 100).toFixed(2),
          taxId: l.taxPct === 12 ? vatTaxId : "",
        })),
      );
    }
  });
  if (!choices) return <Loading />;
  const lineParts = (row: typeof blank) => {
    const amount = Math.round(Number(row.qty || 0) * cents(row.rate));
    const tax = choices.taxes.find((t) => String(t.id) === row.taxId);
    const taxAmount = tax ? Math.round(form.taxInclusive ? (amount * tax.pct) / (100 + tax.pct) : (amount * tax.pct) / 100) : 0;
    return {
      net: form.taxInclusive ? amount - taxAmount : amount,
      taxAmount,
      total: form.taxInclusive ? amount : amount + taxAmount,
    };
  };
  const lineTotal = (row: typeof blank) => lineParts(row).total;
  const subTotal = rows.reduce((sum, row) => sum + lineParts(row).net, 0);
  const totalTax = rows.reduce((sum, row) => sum + lineParts(row).taxAmount, 0);
  const total = subTotal + totalTax;
  const setRow = (at: number, key: string, value: string) => setRows(rows.map((row, i) => (i === at ? { ...row, [key]: value } : row)));
  return (
    <ZPage
      title="New Credit Note"
      onClose={() => navigate("/books/creditnotes")}
      footer={
        <>
          <Primary
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>("/api/books/credit_note/new", {
                  body: {
                    customerId: customer?.id ?? 0,
                    date: form.date || choices.today,
                    reference: form.reference || null,
                    reason: form.reason,
                    notes: form.notes || null,
                    taxInclusive: form.taxInclusive,
                    lines: rows.map((row) => ({ itemName: row.itemName || null, account: row.account || null, qty: Number(row.qty || 0), rate: Number(row.rate.replace(/,/g, "") || 0), taxId: row.taxId ? Number(row.taxId) : null })),
                  },
                });
                if (scan.file) await uploadBookAttachment("credit_note", made.id, scan.file).catch(() => {});
                await done(made.id);
              })
            }
          >
            Save as Open
          </Primary>
          <Plain onClick={() => navigate("/books/creditnotes")}>Cancel</Plain>
          <span className="ml-auto rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-600">Credit Note# {choices.next.creditNote}</span>
        </>
      }
    >
      <OcrSplitLayout scan={scan}>
        <FormCanvas size="wide">
          <OcrScanBar scan={scan} flush />
          <Problem message={action.problem?.message} />

          <FormCard title="Customer & Credit Details" subtitle="Select the customer and state why credit is issued" icon={<Users size={15} />}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Customer Name" required error={action.at("customerId")} className="sm:col-span-2">
                <div className="relative">
                  <input
                    className={FIN}
                    placeholder="Type the customer's name"
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setCustomer(null);
                    }}
                  />
                  {found && text !== customer?.name && found.rows.length > 0 && (
                    <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
                      {found.rows.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-brand hover:text-white"
                            onClick={() => {
                              setText(c.name);
                              setCustomer({ id: c.id, name: c.name });
                            }}
                          >
                            <span className="truncate font-medium">{c.name}</span>
                            <span className="text-[11px] opacity-70">{c.kind}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </FormField>
              <FormField label="Credit Note Date" required error={action.at("date")}>
                <input type="date" className={FIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </FormField>
              <FormField label="Reason" required error={action.at("reason")} className="sm:col-span-2">
                <input className={FIN} placeholder="Price corrected, goods returned, damaged shipment…" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
              </FormField>
              <FormField label="Reference#">
                <input className={FIN} placeholder="Invoice or return #" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </FormField>
              <FormField label="Tax Pricing">
                <Segmented
                  value={form.taxInclusive}
                  onChange={(v) => setForm({ ...form, taxInclusive: v })}
                  options={[
                    { value: true, label: "Tax Inclusive" },
                    { value: false, label: "Tax Exclusive" },
                  ]}
                />
              </FormField>
            </div>
          </FormCard>

          <FormCard
            title="Credited Items"
            icon={<Receipt size={15} />}
            aside={<span className="rounded-md bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-800 tabular-nums">Total: {zMoney(total)}</span>}
          >
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Item Details</th>
                    <th className="w-[200px] px-2 py-2 text-left font-medium">Account</th>
                    <th className="w-[90px] px-2 py-2 text-right font-medium">Quantity</th>
                    <th className="w-[125px] px-2 py-2 text-right font-medium">Rate</th>
                    <th className="w-[155px] px-2 py-2 text-left font-medium">Tax</th>
                    <th className="w-[110px] px-3 py-2 text-right font-medium">Amount</th>
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, at) => (
                    <tr key={at} className="hover:bg-slate-50/60">
                      <td className="p-2">
                        <input className={FIN} placeholder="What is credited" value={row.itemName} onChange={(event) => setRow(at, "itemName", event.target.value)} />
                      </td>
                      <td className="p-2">
                        <AccountSelect choices={choices} value={row.account} onChange={(value) => setRow(at, "account", value)} />
                      </td>
                      <td className="p-2">
                        <input className={`${FIN} text-right tabular-nums`} inputMode="decimal" value={row.qty} onChange={(event) => setRow(at, "qty", event.target.value)} />
                      </td>
                      <td className="p-2">
                        <input className={`${FIN} text-right tabular-nums`} placeholder="0.00" inputMode="decimal" value={row.rate} onChange={(event) => setRow(at, "rate", event.target.value)} />
                      </td>
                      <td className="p-2">
                        <select className={FIN} value={row.taxId} onChange={(event) => setRow(at, "taxId", event.target.value)}>
                          <option value="">No tax</option>
                          {choices.taxes.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} [{t.pct}%]
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-slate-900 tabular-nums">{zMoney(lineTotal(row), "")}</td>
                      <td className="p-2 text-center">
                        {rows.length > 1 && (
                          <button type="button" aria-label="Remove line" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setRows(rows.filter((_, i) => i !== at))}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-[1fr_300px]">
              <div>
                <button type="button" className="mb-3 inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-brand-dark hover:bg-slate-50" onClick={() => setRows([...rows, blank])}>
                  <Plus size={14} /> Add New Row
                </button>
                <FormField label="Customer Notes">
                  <textarea className={`${FAREA} h-20`} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
                </FormField>
              </div>
              <div className="self-start rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-right text-[14.5px] font-semibold text-slate-900 tabular-nums">
                Total (PHP): {zMoney(total, "")}
              </div>
            </div>
          </FormCard>
        </FormCanvas>
      </OcrSplitLayout>
    </ZPage>
  );
}

// ------------------------------------------------------------------ on a document: refund, publish

export function RefundBox({ doc, onDone }: { doc: BookDoc; onDone: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const choices = useLedgerChoices().data;
  const [form, setForm] = useState({ date: "", amount: (doc.balance / 100).toFixed(2), from: "", mode: "", reference: "" });
  if (!choices) return <Loading />;
  return (
    <div className="mx-auto max-w-[820px] rounded-md border border-brand p-4">
      <div className="mb-2 font-medium">Refund from {doc.number} (left: {zMoney(doc.balance)})</div>
      {action.problem && <div className="mb-2 text-bad">{action.problem.message}</div>}
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          Date
          <input type="date" className={ZIN} value={form.date || choices.today} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </label>
        <label>
          Amount
          <input className={ZIN} inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
        </label>
        <label>
          Paid Through
          <AccountSelect choices={choices} money value={form.from} onChange={(value) => setForm({ ...form, from: value })} />
        </label>
        <label>
          Mode
          <input className={ZIN} placeholder="Bank Transfer, GCash, Cash" value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })} />
        </label>
        <label className="sm:col-span-2">
          Reference#
          <input className={ZIN} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <Primary
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api(`/api/books/${doc.kind}/${doc.id}/refund`, {
                body: { date: form.date || choices.today, amount: cents(form.amount), from: form.from, mode: form.mode || null, reference: form.reference || null },
              });
              await queries.invalidateQueries({ queryKey: ["books"] });
              onDone();
            })
          }
        >
          Save Refund
        </Primary>
        <Plain onClick={onDone}>Cancel</Plain>
      </div>
    </div>
  );
}

export function PublishButton({ doc, className }: { doc: BookDoc; className: string }) {
  const queries = useQueryClient();
  const action = useAction();
  return (
    <button
      type="button"
      disabled={action.busy}
      className={className}
      title={action.problem?.message}
      onClick={() =>
        void action.run(async () => {
          await api(`/api/books/journal/${doc.id}/publish`, { body: {} });
          await queries.invalidateQueries({ queryKey: ["books"] });
        })
      }
    >
      {action.problem ? `⚠ ${action.problem.message}` : "Publish"}
    </button>
  );
}

// ------------------------------------------------------------------ Transaction Locking

const MODULES: { key: LockModule; label: string; what: string }[] = [
  { key: "sales", label: "Sales", what: "Invoices, payments received, credit notes, refunds" },
  { key: "purchases", label: "Purchases", what: "Bills, payments made, vendor credits, expenses" },
  { key: "banking", label: "Banking", what: "Transfers and deposits" },
  { key: "accountant", label: "Accountant", what: "Manual journals" },
  { key: "all", label: "All Transactions", what: "Every module at once" },
];

export function LockingPage() {
  const queries = useQueryClient();
  const action = useAction();
  const data = useQuery({ queryKey: ["books", "locks"], queryFn: () => api<BookLocks>("/api/books-locks") }).data;
  const [editing, setEditing] = useState<{ module: LockModule; unlock: boolean } | null>(null);
  // Finance locks and unlocks; the CEO and the Admin read the locks (PLAN 35).
  const mayLock = useMayWriteLedger();
  const [form, setForm] = useState({ lockDate: "", reason: "" });
  const save = () =>
    void action.run(async () => {
      if (!editing) return;
      await api(`/api/books-locks/${editing.module}${editing.unlock ? "/unlock" : ""}`, { body: editing.unlock ? { reason: form.reason } : { lockDate: form.lockDate, reason: form.reason || null } });
      await queries.invalidateQueries({ queryKey: ["books"] });
      setEditing(null);
      setForm({ lockDate: "", reason: "" });
    });
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[60px] shrink-0 items-center border-b border-slate-200 px-5">
        <h1 className="text-[20px] font-medium text-slate-900">Transaction Locking</h1>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <p className="max-w-2xl text-slate-700">
          Locking stops anyone from making, changing or voiding a module's transactions dated on or before the lock day. Unlocking needs a reason, and every lock and unlock is kept below.
        </p>
        {action.problem && <div className="mt-3 max-w-2xl rounded-md border border-red-200 bg-bad-tint px-3 py-2 text-bad">{action.problem.message}</div>}
        <div className="mt-4 grid max-w-3xl gap-3">
          {MODULES.map((m) => {
            const lock = data?.locks.find((l) => l.module === m.key);
            const open = editing?.module === m.key;
            return (
              <div key={m.key} className="rounded-md border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      {lock ? <Lock size={15} className="text-warn" /> : <LockOpen size={15} className="text-slate-500" />} {m.label}
                    </div>
                    <div className="text-[12px] text-slate-500">{m.what}</div>
                    <div className="mt-1 text-[13px]">
                      {lock ? `Locked up to ${zDate(lock.lockDate)}${lock.reason ? ` · ${lock.reason}` : ""}${lock.by ? ` · by ${lock.by}` : ""}` : "You have not locked the transactions in this module."}
                    </div>
                  </div>
                  {mayLock && <div className="flex gap-2">
                    <button type="button" className="h-[32px] rounded-lg border border-slate-300 px-3" onClick={() => setEditing({ module: m.key, unlock: false })}>
                      {lock ? "Edit Lock" : "Lock"}
                    </button>
                    {lock && (
                      <button type="button" className="h-[32px] rounded-lg border border-slate-300 px-3" onClick={() => setEditing({ module: m.key, unlock: true })}>
                        Unlock
                      </button>
                    )}
                  </div>}
                </div>
                {open && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-end">
                    {!editing?.unlock && (
                      <label>
                        Lock Date
                        <input type="date" className={ZIN} value={form.lockDate} onChange={(event) => setForm({ ...form, lockDate: event.target.value })} />
                      </label>
                    )}
                    <label className={editing?.unlock ? "sm:col-span-2" : ""}>
                      Reason{editing?.unlock ? "*" : ""}
                      <input className={ZIN} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
                    </label>
                    <div className="flex gap-2">
                      <Primary disabled={action.busy} onClick={save}>
                        {editing?.unlock ? "Unlock" : "Lock"}
                      </Primary>
                      <Plain onClick={() => setEditing(null)}>Cancel</Plain>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!!data?.log.length && (
          <div className="mt-6 max-w-3xl">
            <h2 className="mb-2 font-semibold">History</h2>
            <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
              {data.log.map((entry, at) => (
                <li key={at} className="px-3 py-2 text-[13px]">
                  {entry.at.slice(0, 16).replace("T", " ")} · {entry.by ?? "—"} {entry.action === "lock" ? `locked ${entry.module} up to ${zDate(entry.lockDate)}` : `unlocked ${entry.module}`}
                  {entry.reason ? ` · ${entry.reason}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ New Account

const TYPES: [string, string][] = [
  ["bank", "Bank"], ["cash", "Cash"], ["credit_card", "Credit Card"], ["other_current_asset", "Other Current Asset"], ["fixed_asset", "Fixed Asset"], ["other_asset", "Other Asset"],
  ["stock", "Stock"], ["other_current_liability", "Other Current Liability"], ["long_term_liability", "Long Term Liability"], ["other_liability", "Other Liability"],
  ["equity", "Equity"], ["income", "Income"], ["other_income", "Other Income"], ["expense", "Expense"], ["other_expense", "Other Expense"], ["cost_of_goods_sold", "Cost Of Goods Sold"],
];

export function NewAccountBox({ onDone }: { onDone: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const choices = useLedgerChoices().data;
  const [form, setForm] = useState({ name: "", code: "", type: "expense", parentId: "", description: "" });
  const parents = choices?.accounts.filter((a) => a.type === form.type) ?? [];
  return (
    <div className="m-5 max-w-[640px] rounded-md border border-brand p-4">
      <div className="mb-2 font-medium">New Account</div>
      {action.problem && <div className="mb-2 text-bad">{action.problem.message}</div>}
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          Account Type*
          <select className={ZIN} value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value, parentId: "" })}>
            {TYPES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Account Name*
          <input className={ZIN} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </label>
        <label>
          Account Code
          <input className={ZIN} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
        </label>
        <label>
          Sub-account of
          <select className={ZIN} value={form.parentId} onChange={(event) => setForm({ ...form, parentId: event.target.value })}>
            <option value="">None</option>
            {parents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Description
          <input className={ZIN} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <Primary
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api("/api/books/accounts", {
                body: { name: form.name, code: form.code || null, type: form.type, parentId: form.parentId ? Number(form.parentId) : null, description: form.description || null },
              });
              await queries.invalidateQueries({ queryKey: ["books"] });
              onDone();
            })
          }
        >
          Save
        </Primary>
        <Plain onClick={onDone}>Cancel</Plain>
      </div>
    </div>
  );
}

export function AccountActiveButton({ id, active }: { id: number; active: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  return (
    <button
      type="button"
      disabled={action.busy}
      className="h-[32px] rounded-lg border border-slate-300 px-3 text-[13px]"
      title={action.problem?.message}
      onClick={() =>
        void action.run(async () => {
          await api(`/api/books/accounts/${id}`, { body: { active: !active } });
          await queries.invalidateQueries({ queryKey: ["books"] });
        })
      }
    >
      {active ? "Mark as Inactive" : "Mark as Active"}
    </button>
  );
}

// ------------------------------------------------------------------ a recurring profile

/** On a recurring expense or bill: run it here from a day (stop it in Zoho the same day), stop or
 *  start it, and what it made here. */
export function RecurringPanel({ doc }: { doc: BookDoc }) {
  const queries = useQueryClient();
  const action = useAction();
  // Running or stopping a profile writes the books: Finance's (PLAN 35).
  const mayLedger = useMayWriteLedger();
  const [from, setFrom] = useState("");
  const made = useQuery({
    queryKey: ["books", "recurring", doc.id],
    queryFn: () => api<{ id: number; number: string; date: string; total: number; status: string }[]>(`/api/books-recurring/${doc.id}/made`),
    enabled: mayLedger,
  }).data;
  if (!mayLedger) return null;
  const crmFrom = (doc.fields["CRM From"] as string | undefined) ?? null;
  const active = doc.status.toLowerCase() === "active";
  const list = doc.kind === "recurring_expense" ? "expenses" : "bills";
  return (
    <div className="mx-auto max-w-[820px] rounded-md border border-slate-200 p-4">
      <div className="font-medium">Made here</div>
      <p className="text-[13px] text-slate-500">
        {crmFrom
          ? `This profile's ${list} are made here from ${zDate(crmFrom)} (each day once).`
          : "The old system still makes this profile's documents. Pick the day this CRM takes over, and stop the profile there on the same day."}
      </p>
      {action.problem && <div className="mt-2 text-bad">{action.problem.message}</div>}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {!crmFrom && active && (
          <>
            <label>
              From
              <input type="date" className={ZIN} value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <Primary
              disabled={action.busy || !from}
              onClick={() =>
                void action.run(async () => {
                  await api(`/api/books/${doc.kind}/${doc.id}/take-over`, { body: { from } });
                  await queries.invalidateQueries({ queryKey: ["books"] });
                })
              }
            >
              Run it here
            </Primary>
          </>
        )}
        <Plain
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api(`/api/books/${doc.kind}/${doc.id}/recurring`, { body: { active: !active } });
              await queries.invalidateQueries({ queryKey: ["books"] });
            })
          }
        >
          {active ? "Stop" : "Resume"}
        </Plain>
      </div>
      {!!made?.length && (
        <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
          {made.map((one) => (
            <li key={one.id} className="flex justify-between px-3 py-1.5 text-[13px]">
              <a className="text-brand-dark" href={`/books/${list}/${one.id}`}>
                {one.number}
              </a>
              <span>{zDate(one.date)}</span>
              <span>{zMoney(one.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
