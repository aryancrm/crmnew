// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { Notice } from "../../notice";
import { AGENCIES } from "../../online/parts";
import { dayLabel, peso, timeLabel } from "../../ui";
import { OrderChecksBox } from "../parts";
import { PAPERS, centavos } from "./kit";
import { HandToPapConfirm } from "./pap";
import type { OrderForm } from "./state";
import { FileText, Info, Pencil, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";

/** Create order, the top: handing to PAP, the title, the draft, the quotation and fix notices. */
export function OrderTop({ f }: { f: OrderForm }) {
  const { address, answer, byId, cashAdded, changing, checkReasons, customer, customerId, discardDraft, division, doctor, draftNote, expectedOn, fixId, fulfilment, glAgency, glAmount, glDate, glNumber, glSenior, handing, handsToPap, lines, management, me, medicines, navigate, note, orderType, papPatient, papers, paymentTerm, picked, pickedDivision, place, quotationId, quoted, receiver, receiverPhone, relief, sentBack, sentBackFor, setHanding, setToFinance, setToManagement, source, switches, toFinance, toManagement, visitId, withRelief } = f;
  return (
    <>
      {/* A guarantee letter is handed to PAP in one path (29 Nov, the walk: the full form stayed, with
          a second, greyed "Hand to PAP" at its foot): the hand-over card under the customer. */}
      {handing && (
        <HandToPapConfirm
          rows={[
            ["Patient", picked?.name ?? ""],
            ["Agency", AGENCIES.find((one) => one.key === glAgency)?.label ?? ""],
            ["GL #", glNumber],
            ["GL date", glDate ? dayLabel(glDate) : ""],
            ["GL amount", glAmount ? peso(centavos(glAmount)) : ""],
            ["Cash added", cashAdded.trim() ? peso(centavos(cashAdded)) : "None"],
            ["Pick up or deliver", fulfilment === "pickup" ? "Picks it up" : fulfilment === "deliver" ? `Delivered to ${address}` : ""],
            ["Medicines", lines.map((line) => `${byId.get(line.medicineId)?.name ?? "A medicine"} × ${line.qty}`).join(", ")],
            ...(doctor ? ([["Doctor", doctor.name]] as [string, string][]) : []),
          ]}
          payload={{
            name: picked?.name ?? "",
            phone: picked?.phone ?? null,
            agency: glAgency,
            city: picked?.city ?? null,
            address: fulfilment === "deliver" ? address : (picked?.address ?? null),
            doctorId: me?.role === "online" ? null : (doctor?.id ?? null),
            customerId: customerId,
            glNumber: glNumber.trim(),
            glDate,
            glAmount: centavos(glAmount),
            cashAdded: cashAdded.trim() ? centavos(cashAdded) : null,
            fulfilment: fulfilment || null,
            items: lines.filter((line) => !line.free).map((line) => ({ medicineId: line.medicineId, qty: line.qty })),
            handoff: {
              orderType: glSenior ? "senior_pwd" : "patient",
              relief: withRelief && relief ? relief : null,
              division: pickedDivision || null,
              deliveryAddress: fulfilment === "deliver" ? address : null,
              receiver: fulfilment === "deliver" ? receiver : null,
              receiverPhone: fulfilment === "deliver" ? receiverPhone : null,
              expectedOn: expectedOn || null,
              paymentTerm: paymentTerm || null,
              source: source || null,
              note: note || null,
            },
          }}
          papers={papers}
          onClose={() => setHanding(false)}
          // The case opens in the form's place, so its Back goes where the form was opened from.
          onDone={(id) => navigate(`/leads/${id}`, { replace: true })}
        />
      )}
      {papPatient && !fixId && (
        <Notice
          icon={Info}
          title="A patient on a guarantee letter starts as a PAP case."
          actions={
            <Link to="/pap?new=1" className="text-[13px] font-semibold text-emerald-700 hover:underline">
              Start a PAP case
            </Link>
          }
        />
      )}
      {/* No back arrow beside the title (Aryan, 1 Dec): the menu and the browser go back. */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-ink">
            {sentBack
              ? `Fix order ${sentBack.code}`
              : changing
                ? `Change order ${changing.code}`
                : "Create New Order"}
          </h1>
          <p className="text-sm text-ink-2">
            {changing
              ? "Change the medicines or details before you approve it."
              : handsToPap
                ? "A guarantee letter goes to PAP: fill the whole form and the letter's details, then hand it to PAP."
                : visitId
                ? "Placed at your visit: it joins the call. Management approves it, then Finance and Dispatch take it on."
                : "Management approves it, then Finance and Dispatch take it on."}
          </p>
        </div>

      </div>
      {draftNote && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
          <span>{draftNote}</span>
          <button
            type="button"
            onClick={discardDraft}
            className="font-semibold text-rose-700 hover:underline"
          >
            Discard draft
          </button>
        </div>
      )}

      {quotationId && quoted.data && (
        <Notice
          icon={FileText}
          title={`From quotation ${quoted.data.quotation.code} (version ${quoted.data.quotation.version})`}
          actions={
            <Link to={`/quotations/${quotationId}`} className="text-xs font-semibold text-emerald-800 hover:underline">
              Back to the quotation
            </Link>
          }
        >
          The medicines, pieces and rates below are the ones {quoted.data.quotation.customer} accepted: nothing is typed again.
          {quoted.data.files.length > 0
            ? ` Their ${quoted.data.files.length === 1 ? "paper" : `${quoted.data.files.length} papers`} on the quotation ${quoted.data.files.length === 1 ? "goes" : "go"} onto the order by ${quoted.data.files.length === 1 ? "itself" : "themselves"}.`
            : ""}{" "}
          Fill in the rest (date needed, source, remarks) and place it. A line changed here is told to Management as different from the quotation.
        </Notice>
      )}
      {quotationId && quoted.isError && (
        <Notice icon={TriangleAlert} title="That quotation couldn't be opened">
          It may not be yours, or it no longer waits for an order. Open it from Quotations and press Make the sales order again.
        </Notice>
      )}

      {sentBack && (
        <Notice
          icon={TriangleAlert}
          title={
            <>
              {sentBack.sentBackBy ?? "Management"} sent it back
              {sentBack.sentBackAt ? ` · ${timeLabel(sentBack.sentBackAt)}` : ""}
            </>
          }
        >
          <div>{sentBack.sentBackReason ?? sentBack.flagReason}</div>
          <div className="mt-1.5 text-xs">
            Change what is needed below, write your answer at the bottom, and send it to
            Management again.
            {/* The paper it was sent back for, one press away (29 Nov, the walk's flow ideas). */}
            {sentBackFor.length > 0 && (
              <button
                type="button"
                onClick={() => document.getElementById("part-4")?.scrollIntoView({ block: "start" })}
                className="mt-2 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
              >
                Add the{" "}
                {sentBackFor
                  .map((kind) => PAPERS.find((paper) => paper.kind === kind)?.label ?? kind)
                  // "Patient's ID" reads "patient's ID"; "BIR 2303" stays as it is.
                  .map((label) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)))
                  .join(" and ")}{" "}
                under Attachments
              </button>
            )}
          </div>
        </Notice>
      )}

      {changing && (
        <Notice icon={Pencil} title={<>You're changing {changing.medrep}'s order before approving it.</>}>
          Write why at the bottom: they are told what changed. It stays with you to approve.
        </Notice>
      )}

      {/* Who checks the order is the office's call: the field and the Online desk only place it,
          so only the Admin, whose switch the API reads, sees it. */}
      {switches && !changing && (
        <OrderChecksBox
          reasons={checkReasons}
          management={toManagement}
          onManagement={setToManagement}
          finance={toFinance}
          onFinance={setToFinance}
        />
      )}
    </>
  );
}
