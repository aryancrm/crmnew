// Reusable searchable vendor picker with inline Quick-Add Vendor and double-entry duplicate guard.
// Used across Bills, Purchase Orders, Vendor Credits, and Expenses; integrates directly with OCR
// suggestions so newly encountered merchants can be added cleanly without creating duplicate entries.

import type { OcrResult } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Plus, ShieldAlert, UserPlus, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { api } from "../api";

export type VendorPickerOption = {
  id: number;
  name: string;
  currency?: string;
  paymentTerms?: string | null;
};

type DuplicateHit = {
  id: number;
  name: string;
  company: string | null;
  tin: string | null;
  currency: string;
  reason: "exact_name" | "same_tin" | "similar_name";
  strong: boolean;
};

const normCore = (s: string) =>
  s
    .toUpperCase()
    .replace(/\b(INC|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|PHILS|PHILIPPINES|PHIL|TRADING|ENTERPRISES)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

export function VendorPicker({
  vendors,
  value,
  onChange,
  ocrParty,
  placeholder = "Select or type a vendor",
  inputClassName = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50",
}: {
  vendors: VendorPickerOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  ocrParty?: OcrResult["party"] | null;
  placeholder?: string;
  inputClassName?: string;
}) {
  const listId = useId();
  const queries = useQueryClient();
  const current = vendors.find((v) => v.id === value);
  const [text, setText] = useState(current?.name ?? "");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTin, setNewTin] = useState("");
  const [newCurrency, setNewCurrency] = useState("PHP");
  const [forceCreate, setForceCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [serverDups, setServerDups] = useState<DuplicateHit[]>([]);

  useEffect(() => {
    if (current?.name) setText(current.name);
    else if (value === null) setText("");
  }, [value, current?.name]);

  // Client-side instant similarity check against already-loaded choices
  const localDups = useMemo<DuplicateHit[]>(() => {
    const trimmed = newName.trim();
    if (!adding || trimmed.length < 2) return [];
    const targetCore = normCore(trimmed);
    const out: DuplicateHit[] = [];
    for (const v of vendors) {
      if (v.name.toLowerCase() === trimmed.toLowerCase()) {
        out.push({ id: v.id, name: v.name, company: null, tin: null, currency: v.currency ?? "PHP", reason: "exact_name", strong: true });
      } else {
        const vCore = normCore(v.name);
        if (targetCore.length >= 4 && vCore.length >= 4 && (vCore === targetCore || vCore.includes(targetCore) || targetCore.includes(vCore))) {
          out.push({
            id: v.id,
            name: v.name,
            company: null,
            tin: null,
            currency: v.currency ?? "PHP",
            reason: "similar_name",
            strong: vCore === targetCore,
          });
        }
      }
    }
    return out;
  }, [adding, newName, vendors]);

  // Server-side authoritative check (covers TIN & company_name too)
  useEffect(() => {
    if (!adding) return;
    const n = newName.trim();
    const t = newTin.trim();
    if (n.length < 2 && t.replace(/\D/g, "").length < 9) {
      setServerDups([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ name: n });
      if (t) qs.set("tin", t);
      api<DuplicateHit[]>(`/api/books/vendors/duplicates?${qs.toString()}`)
        .then(setServerDups)
        .catch(() => setServerDups([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [adding, newName, newTin]);

  const duplicates = useMemo(() => {
    const byId = new Map<number, DuplicateHit>();
    for (const d of [...serverDups, ...localDups]) {
      const prev = byId.get(d.id);
      if (!prev || d.strong) byId.set(d.id, d);
    }
    return [...byId.values()];
  }, [serverDups, localDups]);

  const hasExactName = duplicates.some((d) => d.reason === "exact_name");
  const hasStrongDup = duplicates.some((d) => d.strong && d.reason !== "exact_name");

  function openQuickAdd(prefillName = "", prefillTin = "") {
    setNewName(prefillName);
    setNewTin(prefillTin);
    setNewCurrency("PHP");
    setForceCreate(false);
    setSaveErr(null);
    setAdding(true);
  }

  async function handleCreate() {
    const trimmed = newName.trim();
    if (!trimmed || hasExactName) return;
    if (hasStrongDup && !forceCreate) return;
    setSaving(true);
    setSaveErr(null);
    try {
      const made = await api<{ id: number }>("/api/books/vendors", {
        body: {
          name: trimmed,
          company: trimmed,
          tin: newTin.trim() || null,
          currency: newCurrency.trim() || "PHP",
          paymentTerms: "Due on Receipt",
          force: forceCreate || undefined,
        },
      });
      await queries.invalidateQueries({ queryKey: ["books"] });
      onChange(made.id);
      setText(trimmed);
      setAdding(false);
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Could not add vendor.");
    } finally {
      setSaving(false);
    }
  }

  const unmatchedOcrVendor = !value && ocrParty && !ocrParty.id && ocrParty.name;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <input
          className={inputClassName}
          list={listId}
          placeholder={placeholder}
          value={text}
          onChange={(event) => {
            const val = event.target.value;
            setText(val);
            const found = vendors.find((v) => v.name.toLowerCase() === val.trim().toLowerCase());
            onChange(found?.id ?? null);
          }}
        />
        <button
          type="button"
          onClick={() => (adding ? setAdding(false) : openQuickAdd(text.trim() || (ocrParty && !ocrParty.id ? ocrParty.name ?? "" : ""), ocrParty?.tin ?? ""))}
          title="Add a new vendor"
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
        >
          <UserPlus size={13} className="text-brand" />
          <span className="hidden sm:inline">New</span>
        </button>
      </div>
      <datalist id={listId}>
        {vendors.map((v) => (
          <option key={v.id} value={v.name} />
        ))}
      </datalist>

      {unmatchedOcrVendor && !adding && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11.5px] text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Scanned vendor <b>{ocrParty.name}</b>
              {ocrParty.tin ? ` (TIN ${ocrParty.tin})` : ""} is not selected yet.
            </span>
            <button
              type="button"
              onClick={() => openQuickAdd(ocrParty.name ?? "", ocrParty.tin ?? "")}
              className="inline-flex items-center gap-1 rounded-md bg-brand px-2 py-1 text-[11px] font-medium text-white hover:bg-brand-dark"
            >
              <Plus size={12} /> Add vendor (with duplicate check)
            </button>
          </div>
          {ocrParty.suggestedMatches && ocrParty.suggestedMatches.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-slate-600">Possible existing:</span>
              {ocrParty.suggestedMatches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onChange(m.id);
                    setText(m.name);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-amber-100"
                >
                  <Check size={11} className="text-good" /> Use {m.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {adding && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12px] shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-slate-900">Quick-add new vendor</span>
            <button type="button" onClick={() => setAdding(false)} aria-label="Close" className="rounded p-0.5 text-slate-500 hover:bg-slate-200">
              <X size={14} />
            </button>
          </div>
          <div className="space-y-2">
            <input
              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand"
              placeholder="Vendor name*"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setForceCreate(false);
              }}
            />
            <div className="grid grid-cols-[1fr_88px] gap-2">
              <input
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand"
                placeholder="TIN (optional)"
                value={newTin}
                onChange={(e) => {
                  setNewTin(e.target.value);
                  setForceCreate(false);
                }}
              />
              <select
                className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] outline-none focus:border-brand"
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value)}
              >
                <option value="PHP">PHP</option>
                <option value="USD">USD</option>
                <option value="SGD">SGD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>

          {duplicates.length > 0 && (
            <div className={`mt-2 rounded-lg border p-2 ${hasExactName || hasStrongDup ? "border-rose-200 bg-rose-50 text-rose-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert size={14} />
                {hasExactName
                  ? "Duplicate guard: this vendor already exists."
                  : "Double-entry guard: similar vendor already in directory"}
              </div>
              <ul className="mt-1 space-y-1">
                {duplicates.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2 py-1">
                    <span>
                      <b>{d.name}</b>
                      {d.tin ? ` · TIN ${d.tin}` : ""}
                      <span className="ml-1.5 text-[10.5px] uppercase text-slate-500">
                        ({d.reason === "exact_name" ? "exact match" : d.reason === "same_tin" ? "same TIN" : "similar name"})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(d.id);
                        setText(d.name);
                        setAdding(false);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-brand px-2 py-0.5 text-[11px] font-medium text-white hover:bg-brand-dark"
                    >
                      <Check size={11} /> Use existing
                    </button>
                  </li>
                ))}
              </ul>
              {!hasExactName && hasStrongDup && (
                <label className="mt-2 flex items-center gap-1.5 text-[11.5px]">
                  <input type="checkbox" checked={forceCreate} onChange={(e) => setForceCreate(e.target.checked)} />
                  <span>I verified this is a separate vendor entity (not a duplicate).</span>
                </label>
              )}
            </div>
          )}

          {saveErr && (
            <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-rose-700">
              <AlertTriangle size={13} /> {saveErr}
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-100">
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !newName.trim() || hasExactName || (hasStrongDup && !forceCreate)}
              onClick={() => void handleCreate()}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-dark disabled:opacity-50"
            >
              <Plus size={13} /> {saving ? "Saving…" : "Save & select vendor"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
