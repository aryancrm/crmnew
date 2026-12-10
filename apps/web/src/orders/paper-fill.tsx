// "Fill it from their PO" at the top of the order form (PLAN 44): the MedRep takes a photo of the
// customer's PO, drops its file or pastes a screenshot, and the document reader fills the PO
// number, the PO is attached under Documents and the order becomes "With their PO". What it fills
// stays a field the MedRep checks and changes.

import { Accessibility, AlertTriangle, Camera, CheckCircle2, ClipboardPlus, IdCard, Loader2, ScanLine, ScrollText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReadFile } from "../ocr/read";
import { PAPER_ACCEPT } from "../photo";

const READABLE = /^(image\/|application\/pdf$)/;

export function PaperFill({
  busy,
  error,
  found,
  typed,
  fileName,
  onFile,
  onUse,
}: {
  busy: boolean;
  error: string | null;
  /** What the read found: the number, and whether it was put in the empty field. */
  found: { number: string | null; filled: boolean } | null;
  /** The PO number in the field now. */
  typed: string;
  fileName: string | null;
  onFile: (file: File) => void;
  onUse: (number: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // A screenshot pasted anywhere on the form, not into a field, is read as their PO.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      const file = [...(event.clipboardData?.files ?? [])].find((one) => READABLE.test(one.type));
      if (!file) return;
      event.preventDefault();
      onFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onFile]);

  const status = busy ? (
    <span className="flex items-center gap-1.5 text-slate-700">
      <Loader2 className="size-3.5 shrink-0 animate-spin text-brand" aria-hidden="true" />
      <span className="truncate">
        Reading {fileName ?? "their PO"}… keep filling the form meanwhile.
      </span>
    </span>
  ) : error ? (
    <span className="flex items-start gap-1.5 text-amber-800">
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>
        {error} The PO is attached; type its number in part 2.
      </span>
    </span>
  ) : found?.filled ? (
    <span className="flex items-start gap-1.5 text-emerald-800">
      <CheckCircle2 className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>
        PO number <b className="font-semibold tabular-nums">{found.number}</b> filled in and the PO attached under
        Documents. Check it against the paper.
      </span>
    </span>
  ) : found?.number && found.number !== typed.trim() ? (
    <span className="flex flex-wrap items-center gap-x-1.5 text-slate-700">
      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      Their PO reads <b className="font-semibold tabular-nums">{found.number}</b>, you typed another.
      <button type="button" onClick={() => onUse(found.number ?? "")} className="font-semibold text-brand underline underline-offset-2">
        Use theirs
      </button>
    </span>
  ) : found ? (
    <span className="flex items-start gap-1.5 text-amber-800">
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>Attached under Documents. No PO number found on it: type it in part 2.</span>
    </span>
  ) : null;

  return (
    <section
      aria-label="Fill it from their PO"
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = [...event.dataTransfer.files].find((one) => READABLE.test(one.type));
        if (file) onFile(file);
      }}
      className={`rounded-2xl border border-dashed px-4 py-3.5 transition-colors duration-150 sm:px-5 ${
        over ? "border-brand bg-brand/[0.07]" : "border-brand/35 bg-brand/[0.03]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-[0_2px_6px_-2px_rgb(29_159_218/0.45)]">
          <ScanLine className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-[14rem] flex-1">
          <h2 className="text-[14.5px] font-semibold tracking-tight text-ink">Fill it from their PO</h2>
          <p className="text-[12.5px] leading-snug text-slate-600">
            Take a photo, drop the file here or paste a screenshot: the PO number fills in and the PO is attached.
          </p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-[13px] font-semibold text-brand ring-1 ring-brand/40 transition hover:bg-brand hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          {fileName ? "Read another PO" : "Take a photo or pick a file"}
        </button>
        <input
          ref={input}
          type="file"
          accept={PAPER_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
      </div>
      <div aria-live="polite" className={status ? "mt-2.5 border-t border-brand/15 pt-2.5 text-[12.5px] leading-snug" : "sr-only"}>
        {status}
      </div>
    </section>
  );
}

/** A patient's paper the form reads for its fields (PLAN 44, 9 Dec). */
export type PatientPaperKind = "prescription" | "valid_id" | "senior_id" | "gl";

const PATIENT_LOOK: Record<PatientPaperKind, { icon: typeof Camera; tone: string; fills: string }> = {
  prescription: { icon: ClipboardPlus, tone: "bg-sky-50 text-sky-700", fills: "Patient and doctor" },
  valid_id: { icon: IdCard, tone: "bg-slate-100 text-slate-700", fills: "Patient's name" },
  senior_id: { icon: Accessibility, tone: "bg-violet-50 text-violet-700", fills: "ID number and name" },
  gl: { icon: ScrollText, tone: "bg-amber-50 text-amber-700", fills: "Programme, number, amount" },
};

/** "Fill it from their papers" on a patient's order: one tile per paper the order type asks for.
 *  A paper added here or under Documents is attached and read; what it fills is said on its tile. */
export function PatientPaperFill({
  papers,
  onFile,
  onText,
}: {
  papers: { kind: PatientPaperKind; label: string; file: File | null }[];
  onFile: (kind: PatientPaperKind, file: File) => void;
  /** Fills the empty fields from the paper's text; returns what it filled. */
  onText: (kind: PatientPaperKind, text: string) => string[];
}) {
  if (!papers.length) return null;
  return (
    <section aria-label="Fill it from their papers" className="rounded-2xl border border-dashed border-brand/35 bg-brand/[0.03] px-4 py-3.5 sm:px-5">
      <div className="flex items-center gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-[0_2px_6px_-2px_rgb(29_159_218/0.45)]">
          <ScanLine className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14.5px] font-semibold tracking-tight text-ink">Fill it from their papers</h2>
          <p className="text-[12.5px] leading-snug text-slate-600">
            Take a photo of each paper or drop its file on it: it is attached under Documents and fills what it can. Check what it filled.
          </p>
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {papers.map((paper) => (
          <PaperTile key={paper.kind} {...paper} onFile={onFile} onText={onText} />
        ))}
      </div>
    </section>
  );
}

function PaperTile({
  kind,
  label,
  file,
  onFile,
  onText,
}: {
  kind: PatientPaperKind;
  label: string;
  file: File | null;
  onFile: (kind: PatientPaperKind, file: File) => void;
  onText: (kind: PatientPaperKind, text: string) => string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const reader = useReadFile({ purpose: `orders.${kind}` });
  const readOf = useRef<File | null>(null);
  const [filled, setFilled] = useState<string[] | null>(null);
  // The latest fill, so a read that ends later fills from the form as it is then.
  const fill = useRef(onText);
  fill.current = onText;
  const look = PATIENT_LOOK[kind];
  const Icon = look.icon;

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new file is read
  useEffect(() => {
    if (!file) {
      readOf.current = null;
      reader.clear();
      setFilled(null);
      return;
    }
    if (file === readOf.current || !READABLE.test(file.type)) return;
    readOf.current = file;
    setFilled(null);
    void reader.read(file).then((job) => {
      if (job && readOf.current === file) setFilled(fill.current(kind, job.text ?? ""));
    });
  }, [file]);

  const status = reader.busy ? (
    <span className="flex items-center gap-1.5 text-slate-600">
      <Loader2 className="size-3.5 shrink-0 animate-spin text-brand" aria-hidden="true" />
      Reading…
    </span>
  ) : reader.error ? (
    <span className="flex items-start gap-1.5 text-amber-800">
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      Attached; it couldn't be read. Type it in.
    </span>
  ) : filled?.length ? (
    <span className="flex items-start gap-1.5 text-emerald-800">
      <CheckCircle2 className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>Filled: {filled.join(", ")}.</span>
    </span>
  ) : filled ? (
    <span className="flex items-start gap-1.5 text-slate-600">
      <CheckCircle2 className="mt-px size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      Attached; nothing new to fill.
    </span>
  ) : file ? (
    <span className="flex items-center gap-1.5 text-slate-600">
      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      Attached
    </span>
  ) : (
    <span className="text-slate-500">Fills: {look.fills}</span>
  );

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const dropped = [...event.dataTransfer.files].find((one) => READABLE.test(one.type));
        if (dropped) onFile(kind, dropped);
      }}
      className={`flex items-center gap-3 rounded-xl border bg-white px-3 py-2.5 transition-colors duration-150 ${
        over ? "border-brand ring-2 ring-brand/30" : file ? "border-emerald-200" : "border-slate-200"
      }`}
    >
      <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${look.tone}`}>
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold text-ink">{label}</div>
        <div aria-live="polite" className="text-[12px] leading-snug">
          {status}
        </div>
      </div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={reader.busy}
        aria-label={`${file ? "Change" : "Add"} the ${label.toLowerCase()}`}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-brand ring-1 ring-brand/40 transition hover:bg-brand hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-wait disabled:opacity-70"
      >
        <Camera className="size-4" aria-hidden="true" />
        {file ? "Change" : "Add"}
      </button>
      <input
        ref={input}
        type="file"
        accept={PAPER_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) onFile(kind, chosen);
        }}
      />
    </div>
  );
}
