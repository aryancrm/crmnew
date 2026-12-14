// Create order, picking the customer and the doctor, and filling the papers a customer lacks.
import { PAPER_ACCEPT } from "../../photo";
import { FIELD, Label, SELECT } from "./kit";
import type { DoctorHq } from "@2mg/api/types";
import { useState } from "react";

/** Whose sale an order through a doctor is (Aryan, 30 Nov: the HQ is the base): his HQ's person,
 *  whoever takes it. When he sits in more than one HQ, where he saw the patient decides. */
export function DoctorHqPick({ hqs, picked, onPick }: { hqs: DoctorHq[]; picked: number | null; onPick: (areaId: number | null) => void }) {
  if (hqs.length === 0) return null;
  const words = (one: DoctorHq) => `${one.hq} · ${one.holder ?? "vacant"}`;
  if (hqs.length === 1)
    return (
      <span className="text-xs text-slate-500">
        Counts for the doctor's HQ: <b className="font-semibold text-slate-700">{words(hqs[0] as DoctorHq)}</b>
      </span>
    );
  return (
    <label className="mt-1 flex flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">Where he saw the patient (he sits in {hqs.length} HQs)</span>
      <select
        aria-label="Where he saw the patient"
        value={picked ?? ""}
        onChange={(event) => onPick(event.target.value ? Number(event.target.value) : null)}
        className={FIELD}
      >
        <option value="">Your HQ when it is one of his, else his own</option>
        {hqs.map((one) => (
          <option key={one.areaId} value={one.areaId}>
            {words(one)}
            {one.own ? " (his own)" : ""}
          </option>
        ))}
      </select>
      <span className="text-xs text-slate-500">The order counts for that HQ's person.</span>
    </label>
  );
}

/** The customer box (12 Dec, the developer: "merge it in one, a search box combo box with a
 *  dropdown"): one box to type in; the list drops under it (the latest ones before anything is
 *  typed), and its last line adds what was typed as a new customer. The new-customer window opens
 *  with the name filled in and shows anyone already on file with a name close to it, so a typo
 *  isn't added twice. Arrows move, Enter picks, Esc closes. */
export type FillKey = "tin" | "licenceOwner" | "licenceNo" | "ltoType" | "licenceIssued" | "licenceExpires";
export type FillPaper = "bir_2303" | "lto_permit" | "business_permit";
export const EMPTY_FILL: Record<FillKey, string> = {
  tin: "",
  licenceOwner: "",
  licenceNo: "",
  ltoType: "",
  licenceIssued: "",
  licenceExpires: "",
};
/** The customer's file's missing words (customers/service.ts missingOf), and what fills each. */
export const FILLS = [
  { label: "TIN", key: "tin", paper: false },
  { label: "licence owner", key: "licenceOwner", paper: false },
  { label: "LTO number", key: "licenceNo", paper: false },
  { label: "LTO type", key: "ltoType", paper: false },
  { label: "licence issue date", key: "licenceIssued", paper: false, date: true },
  { label: "licence expiry", key: "licenceExpires", paper: false, date: true },
  { label: "BIR 2303", key: "bir_2303", paper: true },
  { label: "LTO permit", key: "lto_permit", paper: true },
  { label: "Business permit", key: "business_permit", paper: true },
] as const;
export const LTO_TYPES = [
  "Hospital",
  "Drugstore",
  "Drug Wholesaler",
  "Drug Distributor-Wholesaler",
  "Drug Importer/Wholesaler",
  "Drug Importer/Exporter/Wholesaler",
  "Drug Importer",
  "Medical Device Distributor-Wholesaler",
];

/** The customer's licence and papers still missing, asked on the order and kept on their file. */
export function CustomerFill(props: {
  lacks: (typeof FILLS)[number][];
  fill: Record<FillKey, string>;
  onFill: (next: Record<FillKey, string>) => void;
  papers: Partial<Record<FillPaper, File>>;
  onPaper: (next: Partial<Record<FillPaper, File>>) => void;
}) {
  const typed = props.lacks.filter((one) => !one.paper);
  const files = props.lacks.filter((one) => one.paper);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-300 px-4 py-3">
      <div className="text-[13px] font-semibold text-slate-900">
        The customer's licence and papers
        <span className="font-normal text-slate-500"> · not on their file yet: they are kept there for their next orders</span>
      </div>
      {typed.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {typed.map((one) => (
            <label key={one.key} className="flex flex-col gap-1">
              <Label text={one.label.charAt(0).toUpperCase() + one.label.slice(1)} needed />
              {one.key === "ltoType" ? (
                <select
                  value={props.fill.ltoType}
                  onChange={(event) => props.onFill({ ...props.fill, ltoType: event.target.value })}
                  className={SELECT}
                >
                  <option value="">-- Pick --</option>
                  {LTO_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={"date" in one ? "date" : "text"}
                  value={props.fill[one.key as FillKey]}
                  onChange={(event) => props.onFill({ ...props.fill, [one.key]: event.target.value })}
                  className={FIELD}
                />
              )}
            </label>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-100">
          {files.map((one) => {
            const file = props.papers[one.key as FillPaper];
            return (
              <li key={one.key} data-need={one.label} data-need-row="" className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="text-slate-900">
                  {one.label}
                  {file && <span className="text-slate-500"> · {file.name}</span>}
                </span>
                <label className="cursor-pointer text-xs font-semibold text-slate-900 underline-offset-2 hover:underline">
                  {file ? "Change" : "Attach"}
                  <input
                    type="file"
                    accept={PAPER_ACCEPT}
                    className="sr-only"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0];
                      if (chosen) props.onPaper({ ...props.papers, [one.key]: chosen });
                      event.target.value = "";
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function CustomerCombo(props: {
  /** What it picks (12 Dec): "customer" by default, or "doctor" for the order's doctor. */
  noun?: string;
  label?: string;
  needed?: boolean;
  placeholder?: string;
  recentHeading?: string;
  line?: (row: { id: number; name: string; kind?: string; code?: string | null; city?: string | null; phone?: string | null }) => string;
  find: string;
  onFind: (text: string) => void;
  rows: { id: number; name: string; kind?: string; code?: string | null; city?: string | null; phone?: string | null }[];
  kindLabel: (kind: string) => string | undefined;
  loading: boolean;
  otherKinds: number;
  onEveryKind: () => void;
  canAdd: boolean;
  error?: string;
  onPick: (id: number) => void;
  onAdd: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = props.find.trim();
  const noun = props.noun ?? "customer";
  const id = `${noun}-option`;
  const options = props.rows.length + (props.canAdd ? 1 : 0);
  const choose = (at: number) => {
    const row = props.rows[at];
    setOpen(false);
    if (row) props.onPick(row.id);
    else if (props.canAdd) props.onAdd();
  };
  return (
    <div className="relative flex flex-col gap-1">
      <Label text={props.label ?? "Customer"} needed={props.needed ?? true} />
      <input
        role="combobox"
        aria-label={props.label ?? "Customer"}
        aria-expanded={open}
        aria-controls={`${id}s`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={props.placeholder ?? "Type a name, phone number or city"}
        value={props.find}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(event) => {
          props.onFind(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((at) => Math.min(at + 1, options - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((at) => Math.max(at - 1, 0));
          } else if (event.key === "Enter" && open && options > 0) {
            event.preventDefault();
            choose(active);
          } else if (event.key === "Escape") setOpen(false);
        }}
        className={FIELD}
      />
      {props.error && <div className="text-xs text-rose-700">{props.error}</div>}
      {open && (
        <ul
          id={`${id}s`}
          role="listbox"
          className="absolute top-full right-0 left-0 z-20 mt-1 flex max-h-80 flex-col overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-lg"
        >
          {!typed && props.rows.length > 0 && (
            <li className="px-3.5 pt-2 pb-1 text-[11px] font-semibold text-slate-500">{props.recentHeading ?? "Ordered for lately"}</li>
          )}
          {props.rows.map((row, at) => (
            <li
              key={row.id}
              id={`${id}-${at}`}
              role="option"
              aria-selected={active === at}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(at)}
              onClick={() => choose(at)}
              className={`cursor-pointer border-b border-slate-100 px-3.5 py-2 ${active === at ? "bg-slate-100" : ""}`}
            >
              <span className="block truncate text-[13px] font-semibold text-slate-900">{row.name}</span>
              <span className="block truncate text-[11px] text-slate-500">
                {props.line
                  ? props.line(row)
                  : [row.kind !== "patient" ? row.code : null, props.kindLabel(row.kind ?? ""), row.city, row.phone]
                      .filter(Boolean)
                      .join(" · ")}
              </span>
            </li>
          ))}
          {props.loading && <li className="px-3.5 py-2 text-xs text-slate-500">Searching…</li>}
          {!props.loading && typed && props.rows.length === 0 && (
            <li className="px-3.5 py-2 text-xs text-slate-500">No {noun} by that name.</li>
          )}
          {props.otherKinds > 0 && (typed || props.rows.length === 0) && (
            <li className="px-3.5 py-2">
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={props.onEveryKind}
                className="text-xs font-semibold text-slate-900 underline-offset-2 hover:underline"
              >
                {props.otherKinds} more of other kinds: show every customer
              </button>
            </li>
          )}
          {props.canAdd && (
            <li
              id={`${id}-${props.rows.length}`}
              role="option"
              aria-selected={active === props.rows.length}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(props.rows.length)}
              onClick={() => choose(props.rows.length)}
              className={`cursor-pointer px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 ${
                active === props.rows.length ? "bg-slate-100" : ""
              }`}
            >
              {typed ? `+ Add "${typed}" as a new ${noun}` : `+ New ${noun}`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
