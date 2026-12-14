// Create order, a part of the form. It reads the whole form from f (state.tsx).
import { hqName } from "../../team/hq-name";
import { AssignmentPicker, assignmentKey } from "../assignment-picker";
import { FIELD, FIXED, HELP, Label, Part, SELECT } from "./kit";
import type { OrderForm } from "./state";
import { DIVISIONS, PAP_DIVISIONS, SUB_DIVISIONS } from "@2mg/api/divisions";

/** Create order, whose order, the Division and the HQ. */
export function GeneralPart({ f }: { f: OrderForm }) {
  const { accountSub, assignments, division, divisionPicked, doctorHqShown, fixId, forRep, forWhom, lockedDivisions, me, medrepId, noSub, orderType, ownChips, ownDivisions, ownHq, pickedAssignment, pickedDivision, pickedSubDivision, rule, rxDivision, sentSub, setDivision, setHeadquarter, setMedrepId, setMedrepTouched, setOrderType, setSubDivision, shownHq, subDivision } = f;
  return (
    <>
      <Part
        number={1}
        title="General"
      >
        {/* Whose order it is, first (28 Nov, Aryan's "Yes, start"): a lead or head sets the person
            before anything else and the Division and HQ below follow at once; it was asked in
            part 2 only once a customer was picked, so he scrolled down for it and back up. Left
            alone it still becomes the customer's own MedRep once the customer is picked, as before;
            from a person's page (?for=) it starts as theirs. A MedRep's starts as their own and can be a
            colleague's they cover (9 Dec, as the old hub). */}
        {/* One row: whose order, the Division, its Sub-division and the HQ (9 Dec: no field alone on
            a whole row); what "whose" means under the row, so the fields stay level. */}
        {/* The order's Division: the sales tracker's eight channels (Aryan, 19 Nov: "we have 8
            channels"), their own marked, any other one pick away; the sub-division, the order
            types, the customer list and the papers follow it. */}
        <div
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
            [
              "",
              "",
              "lg:grid-cols-2",
              "lg:grid-cols-3",
              "lg:grid-cols-4",
            ][(forWhom.data?.can && !fixId ? 1 : 0) + 2 + (noSub ? 0 : 1)]
          }`}
        >
          {forWhom.data?.can && !fixId && (
            <label className="flex flex-col gap-1">
              <Label text="Whose order is it?" />
            <select
              aria-label="Whose order is it?"
              value={medrepId ?? ""}
              onChange={(event) => {
                setMedrepTouched(true);
                setMedrepId(event.target.value ? Number(event.target.value) : null);
              }}
              className={SELECT}
            >
              <option value="">{me?.role === "medrep" ? "Mine" : "Mine (no MedRep: an empty seat's customer)"}</option>
              {forWhom.data.medreps.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                  {rep.login ? ` · ${rep.login}` : ""}
                  {/* Their HQ as the map names it, as the part's header does (never the Zoho-era "RX | TAFT"). */}
                  {rep.area ? ` · ${hqName(rep.area, rep.name)}` : ""}
                  {rep.id === forWhom.data?.suggested ? " (this customer's MedRep)" : ""}
                </option>
              ))}
            </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            <Label text="Division" needed />
            {pickedAssignment && assignments.length > 1 ? (
              // Several held: only those, searchable; the Sub-division follows the pick.
              <AssignmentPicker
                options={assignments}
                value={assignmentKey(pickedAssignment)}
                className={FIELD}
                onPick={(one) => {
                  setDivision(one.division);
                  setSubDivision(one.subDivision);
                  setHeadquarter(null);
                  if (orderType === "gl" && !PAP_DIVISIONS.includes(one.division)) setOrderType(null);
                }}
              />
            ) : lockedDivisions && (assignments.length === 1 || ownDivisions.length === 1) ? (
              // The account's own, as it is: another Division's order comes from that Division's account.
              <div className={FIXED} title="Your account's Division. For another Division, switch to an account of that Division.">
                {pickedDivision}
                {fixId ? "" : forRep ? " · theirs" : " · yours"}
              </div>
            ) : (
              <select
                aria-label="Division"
                value={pickedDivision}
                disabled={Boolean(fixId)}
                onChange={(event) => event.target.value && divisionPicked(event.target.value)}
                className={SELECT}
              >
                {!pickedDivision && <option value="">-- Pick the Division --</option>}
                {(lockedDivisions ? ownDivisions : DIVISIONS).map((name) => (
                  <option key={name} value={name}>
                    {name}
                    {ownChips.includes(name) ? (forRep ? " · theirs" : " · yours") : ""}
                  </option>
                ))}
              </select>
            )}
          </label>
            {!noSub && (
            <label className="flex flex-col gap-1">
              <Label text="Sub-division" />
              {rule?.sub ? (
                // Fixed by the Division (the hub's rule).
                <div className={FIXED}>{rule.sub}</div>
              ) : accountSub ? (
                // The account's own.
                <div className={FIXED} title="Your account's Sub-division.">
                  {accountSub}
                </div>
              ) : rule?.subOptions ? (
                <select value={sentSub} onChange={(event) => setSubDivision(event.target.value)} className={SELECT}>
                  <option value="">-- Not set --</option>
                  {rule.subOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (SUB_DIVISIONS[pickedDivision] ?? []).length > 0 ? (
                <select
                  value={pickedSubDivision}
                  onChange={(event) => setSubDivision(event.target.value)}
                  className={SELECT}
                >
                  <option value="">-- Not set --</option>
                  {[
                    ...(pickedSubDivision &&
                    !(SUB_DIVISIONS[pickedDivision] ?? []).includes(pickedSubDivision)
                      ? [pickedSubDivision]
                      : []),
                    ...(SUB_DIVISIONS[pickedDivision] ?? []),
                  ].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={pickedSubDivision}
                  onChange={(event) => setSubDivision(event.target.value.toUpperCase())}
                  className={FIELD}
                  placeholder="The area within the Division"
                />
              )}
            </label>
            )}
            <label className="flex flex-col gap-1">
              <Label text="Headquarter" />
              {doctorHqShown ? (
                // An order through a doctor counts for his HQ's person, whoever takes it (30 Nov):
                // the box says so, as the server records it (4 Dec, the team's feedback: the box
                // offered every place, or a blank to type in).
                <div className={FIXED} title="The doctor's HQ: the order counts for its person.">
                  {doctorHqShown}
                </div>
              ) : ownHq ? (
                // The MedRep's own HQ: it follows where the head puts them (Headquarters).
                <div className={FIXED} title={forRep ? "Their HQ: the order counts for it." : "Your HQ: the order counts for it."}>
                  {ownHq}
                  {forRep ? " · theirs" : " · yours"}
                </div>
              ) : rule?.hqOptions ? (
                <select value={shownHq} onChange={(event) => setHeadquarter(event.target.value)} className={SELECT}>
                  <option value="">-- Pick the location --</option>
                  {[...(shownHq && !rule.hqOptions.includes(shownHq) ? [shownHq] : []), ...rule.hqOptions].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : rxDivision ? (
                // A prescription Division's HQ is a seat's, never typed (4 Dec, the team's feedback:
                // "exclusive to the MedRep's area"): a lead picks whose order it is above and their
                // HQ follows; a seat with none yet waits for its head to give it one.
                <div className={`${FIXED} text-slate-500`}>
                  {forWhom.data?.can ? "Pick whose order it is: their HQ follows" : "Your seat has no HQ yet"}
                </div>
              ) : (
                <input
                  value={shownHq}
                  onChange={(event) => setHeadquarter(event.target.value.toUpperCase())}
                  className={FIELD}
                  placeholder="Optional"
                />
              )}
            </label>
        </div>
        {forWhom.data?.can && !fixId && (
          <span className={HELP}>
              {medrepId
                ? "For a colleague: it counts for their sales and target. You stay on it as who raised it, and you both see it."
                : me?.role === "medrep"
                  ? "Covering a colleague? Pick them: the order becomes theirs."
                  : "The order counts for this MedRep's sales and target, and they follow it like their own."}
          </span>
        )}
        {!pickedDivision && (
          <span className="text-[12px] text-amber-700">Pick the Division this order counts for.</span>
        )}
        {pickedDivision && ownChips.length > 0 && !ownChips.includes(pickedDivision) && (
          <span className={HELP}>
            Another Division's order: its fields and papers are {pickedDivision}'s; it still counts for{" "}
            {forRep ? "them" : "you"} and goes to {forRep ? "their" : "your"} own team lead and head.
          </span>
        )}
      </Part>
    </>
  );
}
