// A transfer or an adjustment of several medicines at once, as Zoho files them (14 Dec: the page
// had a list of 248 medicines to pick one from, and each one was its own move). The lines are
// saved together: all of them, or none, and a refused one says which line it is.

import type { InventoryList, MedicineDetail } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiFailure } from "../api";
import { count, dayLabel, Field, INPUT } from "../ui";
import { PickOne } from "../combo-pick";
import { Form, useSave } from "./dialogs";
import { SheetButtons } from "./sheet-lines";
import { medicineLabel } from "./names";

type Kind = "adjust" | "transfer";
type Line = { key: number; name: string; batchId: string; qty: string; problem?: string | null };

const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.replace(/,/g, "")));

/** Where a warehouse is, under its name in the pickers. */
const PLACE_KIND: Record<string, string> = { consignment: "At a pharmacy (consignment)", held: "Not for sale" };

export function ManyLinesDialog({
  kind,
  onClose,
  startFrom,
  startTo,
}: {
  kind: Kind;
  onClose: () => void;
  /** Opened from a pharmacy: send stock to it (startTo) or take it back (startFrom). */
  startFrom?: number;
  startTo?: number;
}) {
  const list = useQuery({ queryKey: ["inventory", "list"], queryFn: () => api<InventoryList>("/api/inventory") });
  const action = useSave(onClose);
  const warehouses = list.data?.warehouses ?? [];
  const [from, setFrom] = useState(startFrom ? String(startFrom) : "");
  const [to, setTo] = useState(startTo ? String(startTo) : "");
  const [why, setWhy] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 1, name: "", batchId: "", qty: "" }]);
  const fromId = Number(from || warehouses[0]?.id || 0);
  const others = warehouses.filter((one) => one.id !== fromId);
  const toId = Number(to && Number(to) !== fromId ? to : (others[0]?.id ?? 0));
  // A transfer moves what is there: only the medicines with stock in that warehouse to pick from.
  const medicines = (list.data?.medicines ?? []).filter((row) => kind === "adjust" || (row.stock[fromId] ?? 0) > 0);
  const idOf = (name: string) => medicines.find((row) => medicineLabel(row.name, row.strength) === name)?.id ?? null;
  const change = (key: number, next: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...next } : line)));
  const ready = lines.filter((line) => line.batchId && line.qty.trim() !== "");

  return (
    <Form
      wide
      title={kind === "adjust" ? "New adjustment: count the shelf" : "New transfer"}
      action={action}
      fields={kind === "adjust" ? ["warehouseId", "reason"] : ["fromWarehouseId", "toWarehouseId", "note"]}
      submit={kind === "adjust" ? "Save the count" : "Move"}
      onClose={onClose}
      onSubmit={action.save(() =>
        // A line the file got wrong is put right or taken off first, never dropped quietly.
        lines.some((line) => line.problem)
          ? Promise.reject(new ApiFailure(422, "invalid", "A line is marked to put right: fix it or take it off, then save."))
          : kind === "adjust"
          ? api("/api/inventory/count-many", {
              body: {
                warehouseId: fromId,
                reason: why.trim() || null,
                lines: ready.map((line) => ({ batchId: Number(line.batchId), counted: number(line.qty) })),
              },
            })
          : api("/api/inventory/move-many", {
              body: {
                fromWarehouseId: fromId,
                toWarehouseId: toId,
                note: why.trim() || null,
                lines: ready.map((line) => ({ batchId: Number(line.batchId), qty: number(line.qty) })),
              },
            }),
      )}
    >
      <div className="flex flex-wrap gap-3">
        <Field label={kind === "adjust" ? "Warehouse counted" : "From"} error={action.at(kind === "adjust" ? "warehouseId" : "fromWarehouseId")}>
          {() => (
            <PickOne
              label={kind === "adjust" ? "Warehouse counted" : "From"}
              placeholder="Pick the warehouse"
              rows={warehouses.map((one) => ({ key: String(one.id), label: one.name, sub: PLACE_KIND[one.kind ?? "own"] }))}
              value={fromId ? String(fromId) : null}
              onPick={(row) => {
                if (!row) return;
                setFrom(row.key);
                // Batches are the warehouse's own: a new warehouse starts the lines again.
                setLines([{ key: Date.now(), name: "", batchId: "", qty: "" }]);
              }}
            />
          )}
        </Field>
        {kind === "transfer" && (
          <Field label="To" error={action.at("toWarehouseId")}>
            {() => (
              <PickOne
                label="To"
                placeholder="Pick the warehouse"
                rows={others.map((one) => ({ key: String(one.id), label: one.name, sub: PLACE_KIND[one.kind ?? "own"] }))}
                value={toId ? String(toId) : null}
                onPick={(row) => row && setTo(row.key)}
              />
            )}
          </Field>
        )}
      </div>

      <SheetButtons
        kind={kind === "adjust" ? "count" : "transfer"}
        warehouseId={fromId || null}
        onLines={(found) => {
          const label = (id: number | null) => {
            const row = (list.data?.medicines ?? []).find((one) => one.id === id);
            return row ? medicineLabel(row.name, row.strength) : "";
          };
          const typed = lines.filter((line) => line.name.trim());
          setLines([
            ...typed,
            ...found.map((one, at) => ({
              key: Date.now() + at,
              name: label(one.medicineId) || one.name,
              batchId: one.batchId ? String(one.batchId) : "",
              qty: one.qty === null ? "" : String(one.qty),
              problem: one.problem ? `Row ${one.row} of the file: ${one.problem}` : null,
            })),
          ]);
        }}
      />
      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="w-full text-[13px]">
          <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th className="px-3 py-2">Medicine</th>
              <th className="px-3 py-2">Batch</th>
              <th className="px-3 py-2 text-right">{kind === "adjust" ? "Counted" : "Pieces"}</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, at) => (
              <LineRow
                key={line.key}
                kind={kind}
                line={line}
                at={at}
                medicines={medicines.map((row) => ({ key: String(row.id), label: medicineLabel(row.name, row.strength), words: row.sku ?? "" }))}
                medicineId={idOf(line.name)}
                warehouseId={fromId}
                onChange={(next) => change(line.key, next)}
                onRemove={lines.length > 1 ? () => setLines((all) => all.filter((one) => one.key !== line.key)) : undefined}
              />
            ))}
          </tbody>
        </table>
        <button
          type="button"
          onClick={() => setLines((all) => [...all, { key: Date.now(), name: "", batchId: "", qty: "" }])}
          className="flex w-full items-center gap-1.5 border-t border-slate-100 px-3 py-2.5 text-[13px] font-semibold text-brand-dark hover:bg-slate-50"
        >
          <Plus size={15} aria-hidden="true" /> Add a line
        </button>
      </div>

      <Field label={kind === "adjust" ? "Why it differs (needed when a count differs)" : "Why (optional)"} error={action.at(kind === "adjust" ? "reason" : "note")}>
        {(field) => (
          <input
            {...field}
            className={INPUT}
            value={why}
            placeholder={kind === "adjust" ? "Monthly count; 2 boxes damaged…" : "e.g. Cebu is running low"}
            onChange={(event) => setWhy(event.target.value)}
          />
        )}
      </Field>
    </Form>
  );
}

function LineRow(props: {
  kind: Kind;
  line: Line;
  at: number;
  medicines: { key: string; label: string; words: string }[];
  medicineId: number | null;
  warehouseId: number;
  onChange: (next: Partial<Line>) => void;
  onRemove?: () => void;
}) {
  const { kind, line, medicineId, warehouseId } = props;
  const detail = useQuery({
    queryKey: ["inventory", "medicine", medicineId],
    queryFn: () => api<MedicineDetail>(`/api/inventory/medicines/${medicineId}`),
    enabled: medicineId !== null,
  });
  const batches = (detail.data?.batches ?? [])
    .filter((one) => one.warehouseId === warehouseId && one.qty > 0)
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  const picked = batches.find((one) => String(one.batchId) === line.batchId);
  // The batch that expires first is picked by itself (first expiry, first out); another can be picked.
  // Not on a line the file got wrong: its batch is for the person to pick, never guessed.
  const only = !line.batchId && !line.problem ? batches[0]?.batchId : undefined;
  const { onChange } = props;
  useEffect(() => {
    if (only) onChange({ batchId: String(only) });
  }, [only, onChange]);

  return (
    <tr className="border-t border-slate-100 align-top">
      <td className="px-3 py-2">
        <PickOne
          className="min-w-[16rem]"
          label={`Line ${props.at + 1}: medicine`}
          placeholder="Type a medicine"
          rows={props.medicines}
          value={medicineId ? String(medicineId) : null}
          text={line.name}
          onPick={(row) => row && props.onChange({ name: row.label, batchId: "", problem: null })}
        />
        {line.problem && <div className="mt-1 text-[12px] text-amber-700">{line.problem}</div>}
        {line.name && medicineId === null && (
          <div className="mt-1 text-[12px] text-bad">
            {kind === "transfer" ? "Not in this warehouse: pick one from the list." : "Pick a medicine from the list."}
          </div>
        )}
      </td>
      <td className="px-3 py-2">
        {medicineId === null ? (
          <div className="flex h-11 items-center px-1 text-slate-400">—</div>
        ) : (
          <PickOne
            className="min-w-[14rem]"
            label={`Line ${props.at + 1}: batch`}
            placeholder={batches.length ? "Pick a batch" : "No batch in this warehouse"}
            rows={batches.map((one) => ({ key: String(one.batchId), label: one.batchNo, sub: `${count(one.qty)} there · expires ${dayLabel(one.expiresOn)}` }))}
            value={line.batchId || null}
            onPick={(row) => row && props.onChange({ batchId: row.key, problem: null })}
          />
        )}
      </td>
      <td className="px-3 py-2 text-right">
        <input
          aria-label={`Line ${props.at + 1}: ${kind === "adjust" ? "counted" : "pieces"}`}
          inputMode="numeric"
          className={`${INPUT} w-28 text-right`}
          value={line.qty}
          onChange={(event) => props.onChange({ qty: event.target.value })}
        />
        {picked && (
          <div className="mt-1 text-[12px] text-ink-2">
            {kind === "adjust" ? (
              <>
                System has {count(picked.qty)}
                {line.qty.trim() !== "" && Number.isFinite(number(line.qty)) && number(line.qty) !== picked.qty && (
                  <b className={number(line.qty) > picked.qty ? "text-good" : "text-bad"}>
                    {" "}
                    ({number(line.qty) > picked.qty ? "+" : "−"}
                    {count(Math.abs(number(line.qty) - picked.qty))})
                  </b>
                )}
              </>
            ) : (
              <>of {count(picked.qty)}</>
            )}
          </div>
        )}
      </td>
      <td className="py-2 pr-2">
        {props.onRemove && (
          <button type="button" aria-label={`Remove line ${props.at + 1}`} onClick={props.onRemove} className="mt-2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-bad">
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
}
