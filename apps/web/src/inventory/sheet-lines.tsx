// "Download template" and "Fill from Excel" on a form with lines (16 Dec, Aryan: a purchase order's
// medicines filled from an Excel file; the same on the adjustment and the transfer). The file is read
// and its lines put on the form, not saved: they are seen and changed there first.

import type { LineSheetKind, SheetLine } from "@2mg/api/types";
import { Download, FileSpreadsheet } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "../api";
import { Button } from "../ui";

export function SheetButtons({
  kind,
  warehouseId,
  onLines,
}: {
  kind: LineSheetKind;
  warehouseId?: number | null;
  onLines: (lines: SheetLine[]) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const needsPlace = kind !== "purchase";
  const href = `/api/inventory/sheets/${kind}/template.xlsx${needsPlace && warehouseId ? `?warehouseId=${warehouseId}` : ""}`;
  const read = async (picked: File) => {
    setBusy(true);
    setSaid(null);
    try {
      const form = new FormData();
      form.append("file", picked);
      if (warehouseId) form.append("warehouseId", String(warehouseId));
      const found = await api<{ lines: SheetLine[] }>(`/api/inventory/sheets/${kind}/read`, { body: form });
      onLines(found.lines);
      const wrong = found.lines.filter((one) => one.problem).length;
      setSaid({
        ok: !wrong,
        text: `${found.lines.length} ${found.lines.length === 1 ? "line" : "lines"} filled from ${picked.name}${wrong ? `; ${wrong} to put right (marked below)` : ""}. Check them, then save.`,
      });
    } catch (error) {
      setSaid({ ok: false, text: error instanceof Error ? error.message : "That file could not be read." });
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={href}
          download
          aria-disabled={needsPlace && !warehouseId}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 aria-disabled:pointer-events-none aria-disabled:opacity-50"
        >
          <Download className="size-4" aria-hidden="true" /> Download template
        </a>
        <Button disabled={busy || (needsPlace && !warehouseId)} onClick={() => file.current?.click()}>
          <FileSpreadsheet size={16} aria-hidden="true" /> {busy ? "Reading…" : "Fill from Excel"}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          aria-label="The filled template (.xlsx or .csv)"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) void read(picked);
          }}
        />
      </div>
      {said && <p className={`text-[12px] ${said.ok ? "text-emerald-700" : "text-rose-700"}`}>{said.text}</p>}
    </div>
  );
}
