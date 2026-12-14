// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { CustomerFill } from "./customer-pick";
import { FIELD, PAPERS, Part, paperRank } from "./kit";
import type { OrderForm } from "./state";

/** Create order, the documents: proof of payment, the prescription, the customer's papers. */
export function DocumentsPart({ f }: { f: OrderForm }) {
  const { fill, fillPapers, fixId, forPatient, lacks, management, morePapers, noRxReason, onFile, orderType, paperAsked, papers, patientName, patientOrder, renderPaper, rxDivision, seniorOrder, setFill, setFillPapers, setMorePapers, setNoRxReason, setPatientName, theyLack, withRelief } = f;
  return (
    <>
      {/* 4 · Documents: proof of payment or why not, the prescription, the customer's papers */}
      <Part number={4} title="Documents">
        {!fixId && !management && lacks.length > 0 && (
          <CustomerFill lacks={lacks} fill={fill} onFill={setFill} papers={fillPapers} onPaper={setFillPapers} />
        )}
        {/* For one patient through a hospital or a doctor: a patient's type for that customer
            (19 Nov), so only the patient's name is asked. */}
        {patientOrder && (
          <div data-need="The patient's name" className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <span className="text-[13px] font-semibold text-slate-900">For one patient</span>
            <input
              aria-label="The patient's name"
              value={patientName}
              onChange={(event) => setPatientName(event.target.value)}
              placeholder="The patient's name"
              className={`${FIELD} min-w-48 flex-1`}
            />
            <span className="w-full text-[11px] text-slate-500">
              Add the prescription and the patient's ID below: Management checks them.
            </span>
          </div>
        )}
        {/* No prescription yet on a prescription Division's order: why (the hub's "No prescription?
            Say why"); Management reads it with the papers. */}
        {rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && (
          <label className="flex flex-col gap-1 rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3">
            <span className="text-[13px] font-semibold text-amber-900">No prescription? Say why</span>
            <textarea
              value={noRxReason}
              onChange={(event) => setNoRxReason(event.target.value)}
              rows={2}
              className={FIELD}
              placeholder="e.g. The doctor sends it before delivery / The clinic keeps stock for its patients"
            />
          </label>
        )}
        {!morePapers && (
          <button type="button" onClick={() => setMorePapers(true)} className="self-start text-[13px] font-semibold text-emerald-700 hover:underline">
            + Another paper (their PO, licence, prescription…)
          </button>
        )}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white empty:hidden">
          {[...PAPERS]
            .sort((a, b) => paperRank(a.kind, forPatient) - paperRank(b.kind, forPatient))
            .filter((paper) =>
              forPatient
                ? // A hospital's or doctor's PO may come with one patient's order; the SC/PWD ID
                  // and the guarantee letter with their own types (19 Nov).
                  (!paper.business || (paper.kind === "po" && patientOrder)) &&
                  (paper.kind !== "senior_id" || seniorOrder || withRelief) &&
                  (paper.kind !== "gl" || orderType === "gl" || !orderType)
                : !paper.patient ||
                  paper.kind === "prescription" ||
                  // The SC/PWD ID, on any order given their price.
                  (paper.kind === "senior_id" && withRelief),
            )
            // Only the papers this order asks for, and those already attached; the others one
            // press away (Aryan, 23 Nov: a short form).
            // A business's paper missing from its file is asked in "The customer's licence and papers"
            // above and kept on its file (12 Dec): not twice.
            .filter((paper) => fixId || management || !theyLack(paper))
            // The proof of payment sits under Payment terms, asked only when the terms pay first.
            .filter((paper) => paper.kind !== "payment_proof")
            .filter(
              (paper) =>
                morePapers ||
                paperAsked(paper.kind) ||
                theyLack(paper) ||
                Boolean(papers[paper.kind]) ||
                onFile.has(paper.kind),
            )
            .map(renderPaper)}
        </div>
      </Part>
    </>
  );
}
