// "Fill it from their PO" at the top of the order form (PLAN 44): the MedRep takes a photo of the
// customer's PO, drops its file or pastes a screenshot, and the document reader fills the PO
// number, the PO is attached under Documents and the order becomes "With their PO". What it fills
// stays a field the MedRep checks and changes.

import { AlertTriangle, Camera, CheckCircle2, Loader2, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
