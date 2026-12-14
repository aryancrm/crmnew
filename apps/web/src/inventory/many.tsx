// A transfer or an adjustment of several medicines at once, as Zoho files them (14 Dec: the page
// had a list of 248 medicines to pick one from, and each one was its own move). The lines are
// saved together: all of them, or none, and a refused one says which line it is.

import type { InventoryList, MedicineDetail } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { count, dayLabel, Field, INPUT } from "../ui";
import { Form, useSave } from "./dialogs";
import { medicineLabel } from "./names";

type Kind = "adjust" | "transfer";
type Line = { key: number; name: string; batchId: string; qty: string };

const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.replace(/,/g, "")));

export function ManyLinesDialog({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const list = useQuery({ queryKey: ["inventory", "list"], queryFn: () => api<InventoryList>("/api/inventory") });
  const action = useSave(onClose);
  const warehouses = list.data?.warehouses ?? [];
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [why, setWhy] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 1, name: "", batchId: "", qty: "" }]);
  const listId = useId();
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
        kind === "adjust"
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
          {(field) => (
            <select
              {...field}
              className={INPUT}
              value={fromId || ""}
              onChange={(event) => {
                setFrom(event.target.value);
                // Batches are the warehouse's own: a new warehouse starts the lines again.
                setLines([{ key: Date.now(), name: "", batchId: "", qty: "" }]);
              }}
            >
              {warehouses.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {kind === "transfer" && (
          <Field label="To" error={action.at("toWarehouseId")}>
            {(field) => (
              <select {...field} className={INPUT} value={toId || ""} onChange={(event) => setTo(event.target.value)}>
                {others.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>

      <datalist id={listId}>
        {medicines.map((row) => (
          <option key={row.id} value={medicineLabel(row.name, row.strength)} />
        ))}
      </datalist>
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
                listId={listId}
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
  listId: string;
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
  const only = !line.batchId ? batches[0]?.batchId : undefined;
  const { onChange } = props;
  useEffect(() => {
    if (only) onChange({ batchId: String(only) });
  }, [only, onChange]);

  return (
    <tr className="border-t border-slate-100 align-top">
      <td className="px-3 py-2">
        <input
          aria-label={`Line ${props.at + 1}: medicine`}
          list={props.listId}
          className={`${INPUT} min-w-[16rem]`}
          placeholder="Type a medicine"
          value={line.name}
          onChange={(event) => props.onChange({ name: event.target.value, batchId: "" })}
        />
        {line.name && medicineId === null && (
          <div className="mt-1 text-[12px] text-bad">
            {kind === "transfer" ? "Not in this warehouse: pick one from the list." : "Pick a medicine from the list."}
          </div>
        )}
      </td>
      <td className="px-3 py-2">
        <select
          aria-label={`Line ${props.at + 1}: batch`}
          className={`${INPUT} min-w-[14rem]`}
          value={line.batchId}
          disabled={medicineId === null}
          onChange={(event) => props.onChange({ batchId: event.target.value })}
        >
          <option value="">{medicineId === null ? "—" : batches.length ? "Pick a batch" : "No batch in this warehouse"}</option>
          {batches.map((one) => (
            <option key={one.batchId} value={one.batchId}>
              {one.batchNo} · {count(one.qty)} · expires {dayLabel(one.expiresOn)}
            </option>
          ))}
        </select>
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
