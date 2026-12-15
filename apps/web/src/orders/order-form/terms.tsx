// Create order, the payment terms preview.
import { dayLabel, peso } from "../../ui";
import { termSteps } from "../term-preview";

/** What the payment term means for this order (12 Dec): each payment, how much and by when. */
export function TermPreview(props: { term: string; total: number; delivery: string; empty: boolean }) {
  const steps = termSteps(props.term, props.total, props.delivery, (day) => dayLabel(day));
  if (!steps) return null;
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2 text-[12px] text-slate-700" aria-label="What the term means">
      <div className="mb-1 font-semibold text-slate-900">{props.term}</div>
      <ul className="flex flex-col gap-0.5">
        {steps.map((step, at) => (
          <li key={at} className="flex items-baseline justify-between gap-3">
            <span>
              {step.when}
              {step.note && <span className="text-slate-500"> · {step.note}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">
              {step.amount === null ? "" : props.empty ? "—" : peso(step.amount)}
            </span>
          </li>
        ))}
      </ul>
      {props.empty && <div className="mt-1 text-slate-500">The amounts show once medicines are added.</div>}
    </div>
  );
}
