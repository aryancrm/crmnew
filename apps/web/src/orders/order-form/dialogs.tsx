// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { CustomerDialog } from "../../customers/dialog";
import { NO_PROOF_REASONS } from "../../finance/no-proof";
import { Dialog, count, dayLabel, peso } from "../../ui";
import { DOCTOR_WAYS, FIELD, PAPERS } from "./kit";
import type { OrderForm } from "./state";
import { REFERRAL_SOURCE } from "@2mg/api/divisions";
import { lineAmount } from "@2mg/api/price";
import type { CustomerKind } from "@2mg/api/types";
import { Fragment } from "react";

/** Create order, the repeat-last-order and confirm windows. */
export function OrderDialogs({ f }: { f: OrderForm }) {
  const { action, address, asking, byId, change, confirming, customer, doctor, eachOf, expectedOn, fixId, forPatient, kindLabel, lines, medicines, noRxReason, offerFree, offerTakes, onFile, papers, paymentTerm, paysOnDelivery, picked, pickedDivision, pickedSubDivision, place, proofMissing, proofReason, receiver, refillAsked, refillNote, refillOn, repeatLast, rxDivision, setAsking, setConfirming, setCustomerId, setStockReason, shortLines, source, stockReason, terms, total, usual } = f;
  return (
    <>
      {asking !== null && picked && asking === picked.id && (
        <Dialog title={picked.name} sub={usual.data?.last ? `Ordered before · last ${usual.data.last.code}, ${dayLabel(usual.data.last.placedOn)}` : undefined} onClose={() => setAsking(null)} small>
          <div className="flex flex-col gap-3 text-[13px] text-slate-800">
            {picked.owed > 0 && (
              <div className="rounded-lg border border-slate-900 px-3 py-2">
                <div className="font-semibold text-slate-900">They have unpaid orders: {peso(picked.owed)} owed</div>
                {picked.overdue > 0 && (
                  <div>
                    {peso(picked.overdue)} past due, the oldest {picked.overdueDays} {picked.overdueDays === 1 ? "day" : "days"} late.
                  </div>
                )}
                <div className="text-slate-600">Management sees it before approving: collect first if you can.</div>
              </div>
            )}
            {usual.data?.last && usual.data.last.items.length > 0 && lines.length === 0 && (
              <div>
                <div className="font-semibold text-slate-900">Same as their last order?</div>
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {usual.data.last.items.slice(0, 5).map((item) => (
                    <li key={item.medicineId} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="min-w-0 truncate text-slate-900">{item.name}</span>
                      <span className="shrink-0 tabular-nums text-slate-600">× {count(item.qty)}</span>
                    </li>
                  ))}
                  {usual.data.last.items.length > 5 && (
                    <li className="px-3 py-2 text-slate-500">and {usual.data.last.items.length - 5} more</li>
                  )}
                </ul>
                <div className="mt-2 text-[12px] text-slate-500">
                  Repeating fills in its medicines, address, receiver and terms. You can change anything after.
                </div>
              </div>
            )}
            {/* The two choices side by side, the way back under them: it all fits the small window. */}
            <div className="mt-1 flex flex-col gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
              {usual.data?.last && usual.data.last.items.length > 0 && lines.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAsking(null)}
                    className="h-10 flex-1 whitespace-nowrap rounded-lg border border-slate-300 px-3.5 text-[13px] font-semibold text-slate-900 hover:bg-slate-50"
                  >
                    New order
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      repeatLast();
                      setAsking(null);
                    }}
                    className="h-10 flex-1 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-[13px] font-semibold text-white hover:bg-slate-700"
                  >
                    Repeat last order
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setAsking(null)}
                  className="h-10 flex-1 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-[13px] font-semibold text-white hover:bg-slate-700"
                >
                  Go on with the order
                </button>
              )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setAsking(null);
                  setCustomerId(null);
                }}
                className="mx-auto whitespace-nowrap text-[13px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Pick another customer
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {confirming && (
        // The hub's Confirm window: what goes, before it goes. A medicine short on the shelf asks
        // "why are you proceeding?" (Management and Dispatch read the answer).
        <Dialog
          title={fixId ? "Send it to Management again?" : "Place this order?"}
          sub={picked?.name}
          onClose={() => setConfirming(false)}
          busy={action.busy}
        >
          <div className="flex flex-col gap-3 text-[13px]">
            <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1">
              {(
                [
                  ["Customer", picked ? `${picked.name}${kindLabel ? ` · ${kindLabel}` : ""}` : ""],
                  ...(picked && picked.owed > 0
                    ? ([["Unpaid", `${peso(picked.owed)} owed${picked.overdue > 0 ? `, ${peso(picked.overdue)} past due` : ""}`]] as const)
                    : []),
                  ["Division", [pickedDivision, pickedSubDivision].filter(Boolean).join(" · ")],
                  ["Pays", paymentTerm || terms],
                  // In the form's own words (29 Nov, the walk: the form said "Doctor referral", the
                  // window "Patient order referred by doctor").
                  ["Source", DOCTOR_WAYS.find(([way]) => way === source)?.[1] ?? source],
                  // The doctor who sent them, or who is named on it (28 Nov: the window left it out).
                  ...(doctor ? ([[source === REFERRAL_SOURCE ? "Sent by" : "Doctor", doctor.name]] as const) : []),
                  ["Date needed", expectedOn ? dayLabel(expectedOn) : ""],
                  ...(refillAsked && refillOn
                    ? ([["Next refill", `${dayLabel(refillOn)}${refillNote.trim() ? ` · ${refillNote.trim()}` : ""}`]] as const)
                    : []),
                  ["Deliver to", address],
                  [
                    "Documents",
                    [
                      ...Object.entries(papers)
                        .filter(([, file]) => file)
                        .map(([kind]) => PAPERS.find((paper) => paper.kind === kind)?.label ?? kind),
                      // A fixed order's papers already on it (20 Dec, the practical walk: the window
                      // said "None" over the prescription and ID attached at the first fix).
                      ...[...onFile]
                        .filter((kind) => !papers[kind as keyof typeof papers])
                        .map((kind) => `${PAPERS.find((paper) => paper.kind === kind)?.label ?? kind} (on the order)`),
                      ...(rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && noRxReason.trim()
                        ? [`no prescription: ${noRxReason.trim()}`]
                        : []),
                      ...(proofMissing && proofReason && !papers.payment_proof
                        ? [
                            paysOnDelivery
                              ? "no proof needed: pays on delivery"
                              : `no proof: ${NO_PROOF_REASONS.find((one) => one.value === proofReason)?.label}`,
                          ]
                        : []),
                    ].join(", ") || "None",
                  ],
                ] as const
              ).map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="text-ink">{value || "—"}</dd>
                </Fragment>
              ))}
            </dl>
            <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200">
              {lines.filter((line) => !(line.free && offerTakes(line.medicineId))).map((line) => {
                const row = byId.get(line.medicineId);
                return (
                  <li key={line.key} className="flex flex-wrap justify-between gap-x-3 px-3 py-1.5">
                    <span className="min-w-0 truncate">
                      {[row?.name, row?.strength].filter(Boolean).join(" ")} × {count(line.qty)}
                      {line.free ? " (free)" : ""}
                    </span>
                    <span className="shrink-0 tabular-nums">{peso(lineAmount(line.qty, eachOf(line)))}</span>
                    {offerFree(line) > 0 && (
                      <span className="basis-full text-xs text-good">
                        + {count(offerFree(line))} free ({offerTakes(line.medicineId)?.name})
                      </span>
                    )}
                  </li>
                );
              })}
              <li className="flex justify-between px-3 py-1.5 font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{peso(total)}</span>
              </li>
            </ul>
            {shortLines.length > 0 && (
              <label className="flex flex-col gap-1 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <span className="font-semibold text-amber-900">
                  Short on the shelf:{" "}
                  {shortLines
                    .map((line) => [byId.get(line.medicineId)?.name, byId.get(line.medicineId)?.strength].filter(Boolean).join(" "))
                    .join(", ")}
                  . Why are you proceeding?
                </span>
                <textarea
                  rows={2}
                  value={stockReason}
                  onChange={(event) => setStockReason(event.target.value)}
                  className={`${FIELD} h-auto py-2`}
                  placeholder="e.g. The hospital waits for the next delivery"
                  autoFocus
                />
                <span className="text-[11px] text-amber-800">Management and Dispatch read it.</span>
              </label>
            )}
            <div className="text-ink-2">
              Management checks it first, then Finance and Dispatch. You are told at each step.
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={action.busy}
                className="h-10 rounded-lg px-4 text-sm font-semibold text-ink-2 hover:bg-slate-100"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={() => void place()}
                disabled={action.busy || (shortLines.length > 0 && !stockReason.trim())}
                className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {action.busy ? "Placing…" : fixId ? "Send to Management" : "Confirm and place"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
/** Create order, the new customer and new doctor windows. */
export function CustomerDialogs({ f }: { f: OrderForm }) {
  const { adding, addingDoctor, customers, division, divisionKinds, doctorBook, findCustomer, findDoctor, pickedDivision, setAdding, setAddingDoctor, setCustomerId, setDoctor, setFindDoctor } = f;
  return (
    <>
      {/* Outside the order's own form: a form inside a form sent the page away when "Add doctor"
          was pressed, and the customer was never saved (found walking TeleSales, 23 Nov). */}
      {adding && customers.data && (
        <CustomerDialog
          can={customers.data.can}
          kinds={customers.data.kinds}
          // A new customer starts as the Division's usual buyer (a hospital for HOS, a drugstore for B2B).
          kind={(divisionKinds?.[0] as CustomerKind | undefined) ?? undefined}
          division={pickedDivision || null}
          name={findCustomer.trim()}
          onClose={() => setAdding(false)}
          onSaved={(id) => setCustomerId(id)}
          onPick={(id) => setCustomerId(id)}
        />
      )}
      {addingDoctor && doctorBook.data && (
        <CustomerDialog
          can={doctorBook.data.can}
          kinds={doctorBook.data.kinds}
          kind="doctor"
          onlyKind
          name={findDoctor.trim()}
          onClose={() => setAddingDoctor(false)}
          onSaved={(id, name) => {
            setDoctor({ id, name });
            setFindDoctor("");
          }}
          onPick={(id, name) => {
            setDoctor({ id, name });
            setFindDoctor("");
          }}
        />
      )}
    </>
  );
}
