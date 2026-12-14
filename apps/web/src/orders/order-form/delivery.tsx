// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { PhoneInput } from "../../phone-input";
import { dayLabel } from "../../ui";
import { CustomerCombo, DoctorHqPick } from "./customer-pick";
import { AGENCY_OF_SOURCE, DOCTOR_WAYS, FIELD, HELP, Label, SELECT, SubHead, codeOf, manilaToday } from "./kit";
import { PapHandoffFields } from "./pap";
import type { OrderForm } from "./state";
import { TermPreview } from "./terms";
import { REFERRAL_SOURCE } from "@2mg/api/divisions";
import { CalendarClock, Stethoscope, Truck } from "lucide-react";

/** Create order, delivery, the receiver and payment. */
export function DeliverySection({ f }: { f: OrderForm }) {
  const { action, address, asked, canAddDoctor, cashAdded, customer, division, doctor, doctorAreaId, doctorHqs, doctors, expectedOn, filledFrom, findDoctor, fulfilment, glAgency, glAmount, glDate, glNumber, glSources, handsToPap, kindLabel, letterPatient, lines, management, me, note, onFile, otherKinds, otherSources, pap, papers, paymentTerm, paysFirst, pickSource, picked, pickedDivision, proofPaper, receiver, receiverPhone, renderPaper, rule, setAddingDoctor, setAddress, setCashAdded, setDoctor, setDoctorAreaId, setExpectedOn, setFindDoctor, setFulfilment, setGlAgency, setGlAmount, setGlDate, setGlNumber, setNote, setPaymentTerm, setReceiver, setReceiverPhone, setTermMode, shown, shownHq, source, termChoices, termMode, terms, total, townOnlyAddress, usual, usualTerms } = f;
  return (
    <>
        <div className="grid grid-cols-1 gap-x-3 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          {/* Handed to PAP and picked up: no delivery part; payment, the doctor and the remarks stay. */}
          {(!handsToPap || fulfilment === "deliver") && (
          <>
          <SubHead icon={Truck}>Delivery</SubHead>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <Label text="Delivery address" needed={asked("deliveryAddress")} />
            <textarea
              rows={2}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={`${FIELD} h-auto py-2`}
              placeholder="Filled from the customer: change it if it goes elsewhere"
            />
            {townOnlyAddress && (
              <span className="text-[12px] text-amber-800">Only the town: add the house number, street and barangay, so the courier finds them.</span>
            )}
          </label>
          {shown("receiver") && (
          <label className="flex flex-col gap-1">
            <Label text="Receiver name" needed={asked("receiver")} />
            <input
              value={receiver}
              onChange={(event) => setReceiver(event.target.value)}
              className={FIELD}
            />
          </label>
          )}
          {shown("receiverPhone") && (
          <label className="flex flex-col gap-1">
            <Label text="Receiver contact no." needed={asked("receiverPhone")} />
            <PhoneInput aria-label="Receiver contact no." value={receiverPhone} onValue={setReceiverPhone} className={FIELD} />
          </label>
          )}
          </>
          )}
          <SubHead icon={CalendarClock}>Payment and timing</SubHead>
          <div className="flex flex-col gap-1" hidden={!shown("paymentTerm")}>
            <Label text="Payment terms" needed={asked("paymentTerm")} />
            {/* Any terms the customer agreed (Aryan, 18 Nov: "30, 45, 60 days, three months, a
                date"): the usual list, any number of days, or a particular date. */}
            <select
              aria-label="Payment terms"
              value={termMode === "list" ? paymentTerm : termMode}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "__days" || value === "__date") {
                  setTermMode(value);
                  setPaymentTerm("");
                } else {
                  setTermMode("list");
                  setPaymentTerm(value);
                }
              }}
              className={SELECT}
            >
              {/* Left empty, the order goes on the customer's file's terms: said as theirs (29 Nov,
                  the walk: "Usual: Pays in advance" read as his usual, while his last order was COD). */}
              <option value="">
                {picked ? (letterPatient ? `${terms}: their own order, not the letter's` : `As on their file: ${terms}`) : "-- Not set --"}
              </option>
              {/* His few usual terms first (29 Nov, the walk's flow ideas: a long scroll each time):
                  the customer's last order's and the ones he uses most; then every term. */}
              {usualTerms.length > 0 && (
                <optgroup label="Your usual">
                  {usualTerms.map((name) => (
                    <option key={`usual-${name}`} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={usualTerms.length > 0 ? "Every term" : "Terms"}>
                {termChoices.filter((name) => !usualTerms.includes(name)).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </optgroup>
              {termMode === "list" &&
                paymentTerm &&
                !termChoices.includes(paymentTerm) &&
                !usualTerms.includes(paymentTerm) && <option value={paymentTerm}>{paymentTerm}</option>}
              <option value="__days">Other: number of days…</option>
              <option value="__date">By a date…</option>
            </select>
            {termMode === "__days" && (
              <label className="flex items-center gap-2 text-[13px] text-slate-600">
                <input
                  aria-label="Days to pay"
                  inputMode="numeric"
                  value={paymentTerm.replace(/\D/g, "")}
                  onChange={(event) => {
                    const n = event.target.value.replace(/\D/g, "").slice(0, 3);
                    setPaymentTerm(n ? `${n} days` : "");
                  }}
                  placeholder="e.g. 75"
                  className={`${FIELD} w-24`}
                />
                days after delivery
              </label>
            )}
            {termMode === "__date" && (
              <label className="flex items-center gap-2 text-[13px] text-slate-600">
                Pays by
                <input
                  aria-label="Pays by"
                  type="date"
                  min={manilaToday()}
                  value={paymentTerm.startsWith("Pays by ") ? paymentTerm.slice(8) : ""}
                  onChange={(event) => setPaymentTerm(event.target.value ? `Pays by ${event.target.value}` : "")}
                  className={`${FIELD} w-44`}
                />
              </label>
            )}
            <TermPreview
              term={paymentTerm || (picked ? terms : "")}
              total={total}
              delivery={expectedOn}
              empty={lines.length === 0}
            />
            {/* Paid before delivery: its proof right here, under the terms that ask for it. */}
            {(paysFirst || Boolean(papers.payment_proof) || onFile.has("payment_proof")) && !management && (
              <div className="mt-1 flex flex-col rounded-xl border border-slate-200 bg-white">{renderPaper(proofPaper)}</div>
            )}
            {filledFrom && (
              <span className={HELP}>
                Filled from their last order, {filledFrom.code} ({dayLabel(filledFrom.on)}): {filledFrom.what.join(", ")}.
                Change any.
              </span>
            )}
          </div>
          <label className="flex flex-col gap-1">
            <Label text="Source" needed={asked("source")} />
            <select
              value={source}
              onChange={(event) => pickSource(event.target.value)}
              className={SELECT}
            >
              <option value="">-- Pick the source --</option>
              {glSources.length > 0 && (
                <optgroup label="Guarantee letter: an agency pays">
                  {glSources.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              {pickedDivision === "RX Business" ? (
                // The doctor's two ways first, in the words of Javed's screens (28 Nov, PLAN 31); every
                // other source still one pick away.
                <>
                  <optgroup label="The doctor's two ways">
                    {DOCTOR_WAYS.map(([name, words]) => (
                      <option key={name} value={name}>
                        {words}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other sources">
                    {otherSources.filter((name) => !DOCTOR_WAYS.some(([way]) => way === name)).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : glSources.length > 0 ? (
                <optgroup label="Other sources">
                  {otherSources.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ) : (
                otherSources.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))
              )}
            </select>
            {action.at("source") && <span className="text-xs text-rose-700">{action.at("source")}</span>}
          </label>
          {/* A guarantee letter's order (its agency is the Source above): the Sub-division and
              Headquarter become Telesales, and the letter's number and amount when it is in. */}
          {pap && !handsToPap && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-slate-300 px-4 py-3 sm:col-span-2">
            <div className="text-[13px] font-semibold text-slate-900">Guarantee letter</div>
            <span className={HELP}>
              {/* Its HQ as the order shows it (PLAN 293: the seller's own, TAFT), not "Telesales". */}
              Sub-division {rule?.sub ?? "Telesales"} · Headquarter {shownHq || "Telesales"}; attach the guarantee letter under Documents.
            </span>
            {/* The agency writes on the letter what it pays for our quotation (Aryan, 19 Nov): typed
                here when the letter is already in, else on the order when it comes. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <Label text="Letter number (when it is in)" />
                <input value={glNumber} onChange={(event) => setGlNumber(event.target.value)} className={FIELD} />
              </label>
              <label className="flex flex-col gap-1">
                <Label text="Amount on the letter, ₱ (when it is in)" />
                <input
                  inputMode="decimal"
                  value={glAmount}
                  onChange={(event) => setGlAmount(event.target.value)}
                  className={FIELD}
                  placeholder="What the agency approves"
                />
              </label>
            </div>
          </div>
        )}
          {handsToPap && (
          <div className="sm:col-span-2">
        <PapHandoffFields
          showAgency={!AGENCY_OF_SOURCE[source]}
          agency={glAgency}
          onAgency={setGlAgency}
          number={glNumber}
          onNumber={setGlNumber}
          date={glDate}
          onDate={setGlDate}
          amount={glAmount}
          onAmount={setGlAmount}
          cash={cashAdded}
          onCash={setCashAdded}
          fulfilment={fulfilment}
          onFulfilment={setFulfilment}
        />
          </div>
          )}
          {shown("expectedOn") && (
          <label className="flex flex-col gap-1">
            <Label text="Date needed" needed={asked("expectedOn")} />
            <input
              type="date"
              value={expectedOn}
              min={manilaToday()}
              onChange={(event) => setExpectedOn(event.target.value)}
              className={FIELD}
            />
            {action.at("expectedOn") && (
              <span className="text-xs text-rose-700">{action.at("expectedOn")}</span>
            )}
          </label>
          )}
          <SubHead icon={Stethoscope}>Doctor and remarks</SubHead>
          <div className="sm:col-span-2 flex flex-col gap-1">
            {doctor && <Label text={source === REFERRAL_SOURCE ? "Doctor who sent them" : "Doctor (if any)"} needed={source === REFERRAL_SOURCE} />}
            {doctor ? (
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
                <span className="font-medium text-slate-900">{doctor.name}</span>
                <button
                  type="button"
                  aria-label="Take the doctor off"
                  onClick={() => setDoctor(null)}
                  className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ) : (
              // One box like the customer's (12 Dec, the developer): the doctors at a hospital or the
              // matches drop down, and the last line adds the name typed as a new doctor.
              <CustomerCombo
                noun="doctor"
                label={source === REFERRAL_SOURCE ? "Doctor who sent them" : "Doctor (if any)"}
                needed={source === REFERRAL_SOURCE}
                placeholder="Type the doctor's name or PRC number"
                recentHeading="Doctors at this hospital"
                find={findDoctor}
                onFind={setFindDoctor}
                rows={(findDoctor.trim() ? (doctors.data?.rows ?? []) : (customer.data?.doctors ?? [])).slice(0, 8)}
                line={(row) => [(row as { specialty?: string | null }).specialty, codeOf(row)].filter(Boolean).join(" · ")}
                kindLabel={() => undefined}
                loading={doctors.isFetching}
                otherKinds={0}
                onEveryKind={() => {}}
                canAdd={canAddDoctor}
                onPick={(id) => {
                  const row = [...(doctors.data?.rows ?? []), ...(customer.data?.doctors ?? [])].find((one) => one.id === id);
                  if (row) setDoctor({ id: row.id, name: row.name });
                  setFindDoctor("");
                }}
                onAdd={() => setAddingDoctor(true)}
              />
            )}
            {action.at("doctorId") && (
              <span className="text-xs text-rose-700">{action.at("doctorId")}</span>
            )}
            {doctor && me?.role !== "online" && <DoctorHqPick hqs={doctorHqs.data?.hqs ?? []} picked={doctorAreaId} onPick={setDoctorAreaId} />}
            {/* A referral names its doctor (Aryan, 28 Nov, PLAN 31): it counts on the HQ's doctor list. */}
            {source === REFERRAL_SOURCE && !doctor && !action.at("doctorId") && (
              <span className="text-xs text-amber-700">A referral order names the doctor who sent them.</span>
            )}
          </div>
          {shown("note") && (
          <label className="sm:col-span-2 flex flex-col gap-1">
            <Label text="Customer remarks" needed={asked("note")} />
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={`${FIELD} h-auto py-2`}
              placeholder="What the customer asked, anything Management should know"
            />
          </label>
          )}
        </div>
    </>
  );
}
