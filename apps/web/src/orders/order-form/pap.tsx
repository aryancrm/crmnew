// Create order, handing a guarantee letter to PAP: its fields and the confirm window.
import { api } from "../../api";
import { AGENCIES } from "../../online/parts";
import { smaller } from "../../photo";
import { Dialog, useAction } from "../../ui";
import { FIELD, Label, SELECT } from "./kit";
import { Fragment } from "react";

/** The letter's own details, asked before a guarantee-letter patient is handed to PAP (12 Dec). */
export function PapHandoffFields(props: {
  showAgency: boolean;
  agency: string;
  onAgency: (value: string) => void;
  number: string;
  onNumber: (value: string) => void;
  date: string;
  onDate: (value: string) => void;
  amount: string;
  onAmount: (value: string) => void;
  cash: string;
  onCash: (value: string) => void;
  fulfilment: "" | "pickup" | "deliver";
  onFulfilment: (value: "pickup" | "deliver") => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-300 px-4 py-3">
      <div className="text-[13px] font-semibold text-slate-900">
        Guarantee letter
        <span className="font-normal text-slate-500"> · PAP works the case; the sale stays yours</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {/* The agency is the Source; asked here only when the Source doesn't name one (IAPF). */}
        {props.showAgency && (
        <label className="flex flex-col gap-1">
          <Label text="Agency" needed />
          <select value={props.agency} onChange={(event) => props.onAgency(event.target.value)} className={SELECT}>
            <option value="">-- Pick --</option>
            {AGENCIES.map((one) => (
              <option key={one.key} value={one.key}>
                {one.label}
              </option>
            ))}
          </select>
        </label>
        )}
        <label className="flex flex-col gap-1">
          <Label text="GL #" needed />
          <input value={props.number} onChange={(event) => props.onNumber(event.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="GL date" needed />
          <input type="date" value={props.date} onChange={(event) => props.onDate(event.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="GL amount, ₱" needed />
          <input inputMode="decimal" value={props.amount} onChange={(event) => props.onAmount(event.target.value)} className={FIELD} placeholder="What the agency approves" />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="Add cash, ₱" />
          <input inputMode="decimal" value={props.cash} onChange={(event) => props.onCash(event.target.value)} className={FIELD} placeholder="What the patient pays over the letter" />
        </label>
        <div className="flex flex-col gap-1">
          <Label text="Pick up or deliver" needed />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pick up or deliver">
            {(
              [
                ["pickup", "Pick up"],
                ["deliver", "Deliver"],
              ] as const
            ).map(([key, word]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={props.fulfilment === key}
                onClick={() => props.onFulfilment(key)}
                className={`h-10 rounded-lg border text-[13px] font-semibold ${
                  props.fulfilment === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-900"
                }`}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The papers the form carries, as a PAP case keeps them. */
export const LEAD_PAPER: Partial<Record<string, string>> = {
  prescription: "rx",
  valid_id: "valid_id",
  senior_id: "osca_id",
  gl: "gl_letter",
  other: "other",
};

/** "Hand to PAP?": what goes, then the case is made with the whole form and its papers. */
export function HandToPapConfirm(props: {
  rows: [string, string][];
  payload: Record<string, unknown>;
  papers: Partial<Record<string, File>>;
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const action = useAction();
  return (
    <Dialog title="Hand to PAP?" sub="PAP gets the quotations and works the letter. The sale stays yours." onClose={props.onClose} busy={action.busy}>
      <div className="flex flex-col gap-3 text-[13px]">
        <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
          {props.rows.map(([term, value]) => (
            <Fragment key={term}>
              <dt className="text-slate-500">{term}</dt>
              <dd className="text-slate-900">{value || "—"}</dd>
            </Fragment>
          ))}
        </dl>
        {action.problem && <p className="text-sm text-rose-700">{action.problem.message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onClose} disabled={action.busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
            Back to the form
          </button>
          <button
            type="button"
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>("/api/leads/hand-to-pap", { body: props.payload });
                // Its papers onto the case; one that fails can be added on the case.
                for (const [kind, file] of Object.entries(props.papers)) {
                  const as = LEAD_PAPER[kind];
                  if (!file || !as) continue;
                  const form = new FormData();
                  form.set("kind", as);
                  form.set("file", await smaller(file));
                  await api(`/api/leads/${made.id}/files`, { body: form }).catch(() => undefined);
                }
                props.onDone(made.id);
              })
            }
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {action.busy ? "Handing over…" : "Hand to PAP"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
