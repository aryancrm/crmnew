// Reusable Smart Document Scanner & Side-by-Side Preview for Finance & Books forms.
// Supports click upload, drag & drop, Ctrl+V paste, zoom/rotate side-by-side review,
// confidence/duplicate/TAMP warnings, and automatic attachment upload when the doc is saved.

import type { OcrDocKind, OcrResult } from "@2mg/api/types";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  RotateCw,
  ScanLine,
  Sparkles,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";

export async function uploadBookAttachment(kind: string, id: number, file: File): Promise<void> {
  const form = new FormData();
  form.set("file", file);
  await fetch(`/api/books/${kind}/${id}/files`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
}

export function useOcrScan(kind: OcrDocKind, onResult: (res: OcrResult, file: File) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const scanFile = useCallback(
    async (picked: File) => {
      setBusy(true);
      setError(null);
      const url = URL.createObjectURL(picked);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setFile(picked);
      setShowPreview(true);
      try {
        const form = new FormData();
        form.set("kind", kind);
        form.set("file", picked);
        const data = await api<OcrResult>("/api/ocr/extract", { method: "POST", body: form });
        setResult(data);
        onResult(data, picked);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that document.");
      } finally {
        setBusy(false);
      }
    },
    [kind, onResult],
  );

  const clear = useCallback(() => {
    setResult(null);
    setFile(null);
    setError(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  return { busy, error, result, file, previewUrl, showPreview, setShowPreview, scanFile, clear };
}

export function OcrScanBar({
  scan,
  title = "Smart Scan & Auto-Fill (Receipt / Invoice / PDF)",
  subtitle = "Drop, browse, or press Ctrl+V to paste a screenshot or PDF. Matched fields auto-fill below and attach on save.",
  compact = false,
  flush = false,
  enablePaste = true,
}: {
  scan: ReturnType<typeof useOcrScan>;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  flush?: boolean;
  enablePaste?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const scanFile = scan.scanFile;
  useEffect(() => {
    if (!enablePaste) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = [...(e.clipboardData?.items ?? [])];
      const imgItem = items.find((i) => i.type.startsWith("image/") || i.type === "application/pdf");
      const pasted = imgItem?.getAsFile();
      if (pasted) {
        e.preventDefault();
        void scanFile(pasted);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [enablePaste, scanFile]);

  const badgeText = scan.result
    ? scan.result.aiConfigured
      ? `AI Vision (${scan.result.provider})`
      : `Free Local OCR (${scan.result.provider.replace("local_", "").toUpperCase()})`
    : "Free Local OCR · AI-Ready";

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void scan.scanFile(f);
      }}
      className={`${compact ? "rounded-xl p-3" : flush ? "rounded-xl p-3.5" : "mx-5 mt-3 rounded-xl p-3.5"} border transition-colors ${
        dragOver
          ? "border-brand bg-brand-tint/60"
          : scan.result?.duplicate
            ? "border-bad/40 bg-bad-tint/40"
            : scan.result
              ? "border-emerald-200 bg-emerald-50/40"
              : "border-dashed border-slate-300 bg-slate-50/70"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) void scan.scanFile(picked);
          e.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand text-white">
            {scan.busy ? <Loader2 size={16} className="animate-spin" /> : <ScanLine size={16} />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold text-slate-900">{title}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600 ring-1 ring-slate-200">
                <Sparkles size={10} className="text-brand" /> {badgeText}
              </span>
              {scan.result && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize ${
                    scan.result.confidence === "high"
                      ? "bg-good-tint text-good"
                      : scan.result.confidence === "medium"
                        ? "bg-warn-tint text-warn"
                        : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {scan.result.confidence} match
                </span>
              )}
            </div>
            {!compact && <p className="text-[11.5px] text-slate-500">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {scan.file && scan.previewUrl && (
            <button
              type="button"
              onClick={() => scan.setShowPreview(!scan.showPreview)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {scan.showPreview ? <EyeOff size={13} /> : <Eye size={13} />}
              {scan.showPreview ? "Hide preview" : "Show preview"}
            </button>
          )}
          <button
            type="button"
            disabled={scan.busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[12.5px] font-medium text-white hover:bg-brand-dark disabled:opacity-60"
          >
            <Upload size={13} />
            {scan.busy ? "Reading…" : scan.file ? "Scan another" : "Scan photo / PDF"}
          </button>
          {scan.file && (
            <button
              type="button"
              onClick={scan.clear}
              aria-label="Clear scan"
              className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {scan.error && (
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-bad">
          <AlertTriangle size={14} /> {scan.error}
        </div>
      )}

      {scan.result && (
        <div className="mt-2.5 space-y-1.5 text-[12px]">
          {scan.result.duplicate && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-bad-tint px-3 py-1.5 font-medium text-bad">
              <AlertTriangle size={14} />
              <span>
                Duplicate warning: <b>{scan.result.duplicate.number}</b> already recorded on {scan.result.duplicate.date}.
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-slate-700">
            <CheckCircle2 size={14} className="text-good" />
            <span>
              File <b>{scan.file?.name}</b> ready (will auto-attach on Save).
            </span>
            {scan.result.party.name && (
              <span className="rounded bg-white px-2 py-0.5 text-[11.5px] ring-1 ring-slate-200">
                Party: <b>{scan.result.party.name}</b> ({scan.result.party.matchBy})
              </span>
            )}
            {scan.result.isPartialVat && (
              <span className="rounded bg-brand-tint px-2 py-0.5 text-[11.5px] font-medium text-brand-dark">
                Partial VAT detected
              </span>
            )}
          </div>
          {scan.result.warnings.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-[11.5px] text-warn">
              {scan.result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Wraps a form alongside a collapsible zoomed/rotatable preview of the scanned receipt or PDF. */
export function OcrSplitLayout({
  scan,
  children,
}: {
  scan: ReturnType<typeof useOcrScan>;
  children: ReactNode;
}) {
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [showRaw, setShowRaw] = useState(false);

  const visible = Boolean(scan.previewUrl && scan.showPreview);
  if (!visible) return <>{children}</>;

  const isPdf = scan.file?.type === "application/pdf" || scan.file?.name.toLowerCase().endsWith(".pdf");

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_420px] xl:grid-cols-[1fr_480px]">
      <div className="min-w-0">{children}</div>
      <aside className="flex h-[calc(100vh-190px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-card lg:sticky lg:top-4">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2 text-[12px]">
          <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
            <FileText size={14} className="shrink-0 text-brand" />
            <span className="truncate">{scan.file?.name}</span>
          </span>
          <div className="flex items-center gap-1">
            {!isPdf && (
              <>
                <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} className="rounded p-1 hover:bg-slate-100" title="Zoom out">
                  <ZoomOut size={14} />
                </button>
                <button type="button" onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))} className="rounded p-1 hover:bg-slate-100" title="Zoom in">
                  <ZoomIn size={14} />
                </button>
                <button type="button" onClick={() => setRot((r) => (r + 90) % 360)} className="rounded p-1 hover:bg-slate-100" title="Rotate 90°">
                  <RotateCw size={14} />
                </button>
              </>
            )}
            {scan.result?.rawText && (
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${showRaw ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {showRaw ? "Image" : "Text"}
              </button>
            )}
          </div>
        </div>
        {(scan.busy || scan.error || scan.result) && (
          <div
            className={`border-b px-3 py-2 text-[11.5px] ${
              scan.error
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : scan.busy
                  ? "border-slate-200 bg-brand-tint/40 text-brand-dark"
                  : scan.result?.confidence === "low"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            {scan.busy ? (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Loader2 size={13} className="animate-spin" /> Reading document fields…
              </span>
            ) : scan.error ? (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <AlertTriangle size={13} /> OCR failed: {scan.error}
              </span>
            ) : scan.result ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold capitalize">{scan.result.confidence} match</span>
                {scan.result.docNumber && <span>· #{scan.result.docNumber}</span>}
                {scan.result.totalCentavos != null && <span>· Total ₱{(scan.result.totalCentavos / 100).toFixed(2)}</span>}
                {scan.result.vatCentavos != null && <span>· VAT ₱{(scan.result.vatCentavos / 100).toFixed(2)}</span>}
                {scan.result.lines.length > 1 && <span>· {scan.result.lines.length} lines itemized</span>}
                {scan.result.confidence === "low" && !scan.result.totalCentavos && (
                  <span>· Text unclear in photo (fill manually or enable AI Vision key)</span>
                )}
              </div>
            ) : null}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {showRaw && scan.result?.rawText ? (
            <pre className="whitespace-pre-wrap rounded-lg bg-white p-3 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
              {scan.result.rawText}
            </pre>
          ) : isPdf ? (
            <iframe title="Scanned PDF" src={scan.previewUrl!} className="h-full w-full rounded-lg border border-slate-200 bg-white" />
          ) : (
            <div className="grid min-h-full place-items-center overflow-auto">
              <img
                src={scan.previewUrl!}
                alt={scan.file?.name ?? "Scanned document"}
                style={{ transform: `scale(${zoom}) rotate(${rot}deg)`, transformOrigin: "center center" }}
                className="max-w-full rounded-lg shadow-sm transition-transform"
              />
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
