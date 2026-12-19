// Channels → Delivery options (19 Dec 2026, Aryan: "complete integration of the online website"):
// the list the website's checkout offers, kept by the Admin. Saving sends it to every website with
// a stock link; the website then offers these in place of its own one charge. An option taken out
// of the list is switched off, never deleted, so an order placed with it still reads right.

import type { DeliveryArea, DeliveryOptionsPage } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import { Button, INPUT, Pill, Problem, timeLabel, useAction } from "../ui";

const AREAS: { key: DeliveryArea; label: string }[] = [
  { key: "metro_manila", label: "Metro Manila" },
  { key: "outside_metro_manila", label: "Outside Metro Manila" },
];

type Row = {
  id: number | null;
  name: string;
  description: string;
  fee: string;
  freeAbove: string;
  areas: DeliveryArea[];
  active: boolean;
};

const pesosOf = (centavos: number | null) => (centavos == null ? "" : String(centavos / 100));
/** Pesos typed ("150", "1,500.50") to whole centavos; NaN when it isn't an amount. */
const centavosOf = (typed: string) => {
  const clean = typed.replace(/[₱,\s]/g, "");
  if (!clean) return Number.NaN;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
};

export function DeliveryOptions() {
  const query = useQuery({
    queryKey: ["delivery-options"],
    queryFn: () => api<DeliveryOptionsPage>("/api/delivery-options"),
    retry: false,
  });
  const queries = useQueryClient();
  const action = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const data = query.data;
  useEffect(() => {
    if (data && rows === null)
      setRows(
        data.options
          .filter((one) => one.active)
          .map((one) => ({
            id: one.id,
            name: one.name,
            description: one.description ?? "",
            fee: pesosOf(one.fee),
            freeAbove: pesosOf(one.freeAbove),
            areas: one.areas,
            active: one.active,
          })),
      );
  }, [data, rows]);
  // Only the Admin keeps them: anyone else sees nothing here.
  if (!data || rows === null) return null;
  const change = (index: number, patch: Partial<Row>) => {
    setSaid(null);
    setRows(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  };
  const bad = rows.some((row) => !row.name.trim() || Number.isNaN(centavosOf(row.fee)) || (row.freeAbove.trim() && Number.isNaN(centavosOf(row.freeAbove))));
  async function save() {
    let answer: DeliveryOptionsPage | null = null;
    const ok = await action.run(async () => {
      answer = await api<DeliveryOptionsPage>("/api/delivery-options", {
        body: {
          options: (rows ?? []).map((row) => ({
            id: row.id,
            name: row.name.trim(),
            description: row.description.trim() || null,
            fee: centavosOf(row.fee),
            freeAbove: row.freeAbove.trim() ? centavosOf(row.freeAbove) : null,
            areas: row.areas,
            active: row.active,
          })),
        },
      });
    });
    if (ok && answer) {
      queries.setQueryData(["delivery-options"], answer);
      setRows(null);
      const page = answer as DeliveryOptionsPage;
      const failed = page.websites.find((one) => one.error);
      setSaid(
        failed
          ? `Saved. ${failed.name} didn't take it: ${failed.error}`
          : page.websites.some((one) => one.linked)
            ? "Saved and sent to the website."
            : "Saved. It goes to a website once its stock link is on.",
      );
    }
  }
  return (
    <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="delivery-title">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="delivery-title" className="flex items-center gap-2 text-[15px] font-semibold">
          <Truck className="size-4 text-emerald-700" aria-hidden="true" /> Delivery options
        </h2>
        {data.websites.map((one) => (
          <span key={one.id} className="flex items-center gap-1.5 text-[12px] text-slate-600">
            {!one.linked ? (
              <Pill>{one.name}: stock link off</Pill>
            ) : one.error ? (
              <Pill tone="bad">{one.name}: not taken</Pill>
            ) : one.sentAt ? (
              <Pill tone="good">{one.name}: sent {timeLabel(one.sentAt)}</Pill>
            ) : (
              <Pill>{one.name}: not sent yet</Pill>
            )}
          </span>
        ))}
      </div>
      <p className="text-[12px] text-slate-600">
        What the website's checkout offers. The customer picks their area, then one of these; the
        one they chose shows on the website order's case. While none is on, the website keeps its
        own one charge.
      </p>
      {rows.length === 0 && <p className="text-[13px] text-slate-500">No delivery option yet.</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={row.id ?? `new-${index}`} className="grid gap-2 rounded-xl border border-slate-200 p-3 md:grid-cols-[1.4fr_1.6fr_0.7fr_0.8fr_auto]">
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              Name
              <input
                className={INPUT}
                value={row.name}
                placeholder="Standard delivery"
                aria-invalid={Boolean(action.at(`options.${index}.name`))}
                onChange={(event) => change(index, { name: event.target.value })}
              />
              {action.at(`options.${index}.name`) && <span className="font-normal text-rose-700">{action.at(`options.${index}.name`)}</span>}
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              What the customer reads (optional)
              <input
                className={INPUT}
                value={row.description}
                placeholder="2 to 3 working days"
                onChange={(event) => change(index, { description: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              Fee (₱)
              <input
                className={INPUT}
                inputMode="decimal"
                value={row.fee}
                placeholder="150"
                aria-invalid={Boolean(action.at(`options.${index}.fee`))}
                onChange={(event) => change(index, { fee: event.target.value })}
              />
              {action.at(`options.${index}.fee`) && <span className="font-normal text-rose-700">{action.at(`options.${index}.fee`)}</span>}
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-700">
              Free from (₱, optional)
              <input
                className={INPUT}
                inputMode="decimal"
                value={row.freeAbove}
                placeholder="Never free"
                onChange={(event) => change(index, { freeAbove: event.target.value })}
              />
              {action.at(`options.${index}.freeAbove`) && <span className="font-normal text-rose-700">{action.at(`options.${index}.freeAbove`)}</span>}
            </label>
            <div className="flex items-end">
              <Button small onClick={() => setRows(rows.filter((_, at) => at !== index))} aria-label={`Take ${row.name || "this option"} off the list`}>
                <Trash2 size={14} aria-hidden="true" />
              </Button>
            </div>
            <fieldset className="flex flex-wrap items-center gap-3 text-[12px] text-slate-700 md:col-span-5">
              <legend className="sr-only">Where it delivers</legend>
              <span className="font-semibold">Delivers to:</span>
              {AREAS.map((area) => (
                <label key={area.key} className="flex min-h-8 items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={row.areas.includes(area.key)}
                    onChange={(event) =>
                      change(index, {
                        areas: event.target.checked ? [...row.areas, area.key] : row.areas.filter((one) => one !== area.key),
                      })
                    }
                  />
                  {area.label}
                </label>
              ))}
              {action.at(`options.${index}.areas`) && <span className="text-rose-700">{action.at(`options.${index}.areas`)}</span>}
            </fieldset>
          </li>
        ))}
      </ul>
      {/* An error about one option shows under it; anything else here. */}
      <Problem message={action.problem?.field?.startsWith("options.") ? null : (action.problem?.message ?? null)} />
      {said && <div className="text-[12px] font-medium text-emerald-700">{said}</div>}
      <div className="flex flex-wrap gap-2">
        <Button
          small
          onClick={() => {
            setSaid(null);
            setRows([...rows, { id: null, name: "", description: "", fee: "", freeAbove: "", areas: ["metro_manila"], active: true }]);
          }}
        >
          <Plus size={14} aria-hidden="true" /> Add an option
        </Button>
        <Button small variant="primary" disabled={action.busy || bad} onClick={() => void save()}>
          {action.busy ? "Saving…" : "Save and send"}
        </Button>
      </div>
    </section>
  );
}
