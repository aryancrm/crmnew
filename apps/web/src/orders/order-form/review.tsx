// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { Notice } from "../../notice";
import { count, peso } from "../../ui";
import { LESS } from "../money";
import { FIELD, Part } from "./kit";
import type { OrderForm } from "./state";
import { Check, TriangleAlert } from "lucide-react";

/** Create order, review and place. */
export function ReviewPart({ f }: { f: OrderForm }) {
  const { action, answer, filled, fixId, handsToPap, lines, listTotal, management, marked, missing, papPatient, picked, setAnswer, total, tried, unplaced, warnings } = f;
  return (
    <>
      {/* 5 · Review and place: what is missing, then the hub's Confirm window */}
      <Part number={5} title="Review and place">
      {lines.length > 0 && listTotal > total && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-slate-50 px-4 py-3 text-[13px]">
          <div className="flex justify-between">
            <span className="text-slate-500">
              Subtotal, {lines.length} {lines.length === 1 ? "medicine" : "medicines"}
            </span>
            <span className="tabular-nums">{peso(listTotal)}</span>
          </div>
          {listTotal > total && (
            <div className="flex justify-between">
              <span className="text-slate-500">Lower price given</span>
              <span className={`tabular-nums ${LESS}`}>−{peso(listTotal - total)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-500">VAT</span>
            <span>Included in the prices</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-slate-100 pt-2 font-semibold">
            <span>Total</span>
            <span className="text-base tabular-nums">{peso(total)}</span>
          </div>
        </div>
      )}

      {picked && lines.length > 0 && warnings.length > 0 && (
        <Notice
          icon={TriangleAlert}
          title={warnings.map((warning) => (
            <span key={warning} className="block">
              {warning}. Management sees this.
            </span>
          ))}
        />
      )}

      {fixId && (
        <section data-need="Your answer to Management" className="flex flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-4">
          <label htmlFor="answer" className="text-sm font-semibold text-slate-900">
            {management ? "Why you changed it (the MedRep is told)" : "Your answer to Management"}
          </label>
          <textarea
            id="answer"
            required
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            placeholder={
              management
                ? "Only 20 in stock; price as agreed with the hospital"
                : "What you changed, or why it is right as it is"
            }
            className={`${FIELD} min-h-20 py-2`}
            aria-invalid={Boolean(action.at("answer"))}
          />
          {action.at("answer") && (
            <span className="text-xs font-medium text-rose-700">{action.at("answer")}</span>
          )}
        </section>
      )}

      {action.problem && !action.problem.field && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
        >
          {action.problem.message}
        </div>
      )}
      {/* Once placing was tried: how many fields are marked, and only what has no field to mark (a
          rule, or a field not on the screen) is named. */}
      {(() => {
        const named = tried ? unplaced : missing.filter((item) => item.startsWith("Rule: "));
        const count = tried && missing.length ? marked : 0;
        if (!count && !named.length) return null;
        return (
          <div role="alert" className="rounded-lg border border-bad/30 bg-bad-tint px-3 py-2 text-[13px] text-bad">
            {count > 0 && (
              <div className="font-medium">
                {count === 1
                  ? "1 field still needs filling. It's marked in red above."
                  : `${count} fields still need filling. They're marked in red above.`}
              </div>
            )}
            {named.length > 0 && <div>{named.map((item) => item.replace(/^Rule: /, "")).join(" · ")}</div>}
          </div>
        );
      })()}
      {missing.length === 0 && (
        !management && (
          <div className="flex items-center gap-2 text-[13px] text-good">
            <Check className="size-4" aria-hidden="true" /> Everything needed is filled. Place it to
            see the summary first.
          </div>
        )
      )}
      </Part>

      {/* The button alone at the bottom right, a normal size (11 Dec, the developer): no total and
          no count beside it; each part's heading says what is left. */}
      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={action.busy}
          className="h-10 rounded-lg bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {action.busy
            ? fixId
              ? "Saving…"
              : "Placing…"
            : management
              ? "Save the changes"
              : fixId
                ? "Send to Management"
                : papPatient
                  ? "Start a PAP case"
                  : handsToPap
                    ? "Hand to PAP"
                    : "Place order"}
        </button>
      </div>
    </>
  );
}
